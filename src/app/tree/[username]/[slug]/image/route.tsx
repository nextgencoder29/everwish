import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { qrSvg } from "@/features/sharing/qr";
import { shareFileName } from "@/features/sharing/share-text";
import { Backdrop, INK, loadSceneImages, SCENE_ASPECT, ShareBrand, shareFonts, TreeScene } from "@/features/sharing/tree-image";
import { getCatalog } from "@/features/trees/catalog";
import { indexCatalog } from "@/features/trees/engine/catalog-index";
import { getPublicTree, resolveTree } from "@/features/trees/public-tree";
import { treePath } from "@/features/trees/urls";

/**
 * PUBLIC: a picture of one tree, from its saved configuration.
 *   ?format=og        1200×630 link preview (WhatsApp, iMessage, social sites …)
 *   ?format=portrait  1080×1350 card to save or post, with a QR code to the tree
 *   &size=small       half size (the share panel's preview; not run through next/image,
 *                     which on Vercel can't use a dynamic route as its source)
 *   &download=1       sent as a file download
 * Shows only what the public page shows (title, owner, decorations, wish count).
 */
const FORMATS = { og: { width: 1200, height: 630 }, portrait: { width: 1080, height: 1350 } } as const;

export async function GET(request: NextRequest, { params }: RouteContext<"/tree/[username]/[slug]/image">) {
  const { username, slug } = await params;
  const search = request.nextUrl.searchParams;
  const format = search.get("format") === "portrait" ? "portrait" : "og";
  const download = search.get("download") === "1";
  const scale = search.get("size") === "small" ? 0.5 : 1;

  const found = await resolveTree(decodeURIComponent(username), slug);
  const tree = found?.username ? await getPublicTree(found.slug) : null;
  if (!found?.username || !tree) return new Response("Tree not found", { status: 404 });

  const catalog = indexCatalog(await getCatalog(true));
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}${treePath(found.username, found.slug)}`;
  const displayUrl = url.replace(/^https?:\/\//, "");
  const [images, fonts] = await Promise.all([loadSceneImages(tree.config, catalog), shareFonts()]);
  const scene = (width: number) => (
    <TreeScene config={tree.config} catalog={catalog} images={images} title={tree.title} username={found.username} width={width} />
  );
  const wishes = `${tree.wishCount.toLocaleString("en-US")} ${tree.wishCount === 1 ? "wish" : "wishes"}`;
  const { width, height } = FORMATS[format];
  const k = format === "og" ? scale : 1; // the panel preview is drawn natively at half size
  const W = width * k, H = height * k;

  const eyebrow = { display: "flex", fontFamily: "DM Mono", letterSpacing: 3, textTransform: "uppercase", color: INK.fog } as const;

  let body;
  if (format === "og") {
    const sceneW = Math.round((height - 60) * k * SCENE_ASPECT);
    body = (
      <Backdrop width={W} height={H}>
        <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", padding: `${30 * k}px ${64 * k}px ${30 * k}px ${72 * k}px`, gap: 64 * k }}>
          {scene(sceneW)}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <ShareBrand size={50 * k} />
            <div style={{ ...eyebrow, letterSpacing: 3 * k, marginTop: 44 * k, fontSize: 22 * k }}>A wish tree for</div>
            <div style={{ display: "flex", marginTop: 6 * k, fontSize: 68 * k, fontWeight: 700, letterSpacing: -1.5 * k, lineHeight: 1.05 }}>{tree.ownerName}</div>
            <div style={{ display: "flex", marginTop: 12 * k, fontSize: 32 * k, color: INK.mist, lineHeight: 1.2 }}>{tree.title}</div>
            <div style={{ display: "flex", marginTop: 36 * k, alignItems: "center", gap: 20 * k }}>
              <div style={{ display: "flex", padding: `${14 * k}px ${32 * k}px`, borderRadius: 999, fontSize: 28 * k, fontWeight: 600, color: "#ffffff", background: INK.red, boxShadow: `0 ${10 * k}px ${24 * k}px -${6 * k}px rgba(200,32,44,0.45)` }}>
                Leave a wish →
              </div>
              <div style={{ ...eyebrow, letterSpacing: 3 * k, fontSize: 22 * k, color: INK.red }}>{wishes}</div>
            </div>
            <div style={{ ...eyebrow, marginTop: 32 * k, fontSize: 18 * k, letterSpacing: 0.5 * k, textTransform: "none" }}>{displayUrl}</div>
          </div>
        </div>
      </Backdrop>
    );
  } else {
    const qr = `data:image/svg+xml;base64,${Buffer.from(await qrSvg(url)).toString("base64")}`;
    const sceneW = 580;
    body = (
      <Backdrop width={width} height={height}>
        <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", alignItems: "center", padding: "40px 70px 46px" }}>
          <ShareBrand size={50} />
          <div style={{ display: "flex", marginTop: 24 }}>{scene(sceneW)}</div>
          <div style={{ display: "flex", width: "100%", marginTop: 32, alignItems: "center", gap: 30, padding: 22, borderRadius: 32, border: `2px solid ${INK.line}`, background: "#ffffff", boxShadow: "0 16px 36px -18px rgba(60,30,20,0.35)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="" width={168} height={168} style={{ width: 168, height: 168, borderRadius: 16 }} />
            <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
              <div style={{ ...eyebrow, fontSize: 20, color: INK.red }}>Scan to leave a wish</div>
              <div style={{ display: "flex", marginTop: 4, fontSize: 48, fontWeight: 700, letterSpacing: -1, lineHeight: 1.1 }}>{tree.ownerName}</div>
              <div style={{ display: "flex", marginTop: 6, fontSize: 26, color: INK.mist }}>{wishes} so far</div>
              <div style={{ ...eyebrow, marginTop: 10, fontSize: 18, letterSpacing: 0.5, textTransform: "none" }}>{displayUrl}</div>
            </div>
          </div>
        </div>
      </Backdrop>
    );
  }

  const headers: Record<string, string> = {
    // Changes when the owner edits the tree or a wish arrives: short browser cache, longer shared cache.
    "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=86400",
  };
  if (download) headers["Content-Disposition"] = `attachment; filename="${shareFileName(tree.title, format === "og" ? "preview" : "")}"`;

  return new ImageResponse(body, { width: W, height: H, fonts, headers });
}
