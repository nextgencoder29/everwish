import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { qrSvg } from "@/features/sharing/qr";
import { shareFileName } from "@/features/sharing/share-text";
import { assetDataUrl, Backdrop, loadSceneImages, SCENE_ASPECT, shareFonts, TreeScene } from "@/features/sharing/tree-image";
import { getCatalog } from "@/features/trees/catalog";
import { indexCatalog } from "@/features/trees/engine/catalog-index";
import { getPublicTree, resolveTree } from "@/features/trees/public-tree";
import { treePath } from "@/features/trees/urls";

/**
 * PUBLIC: a picture of one tree, from its saved configuration.
 *   ?format=og        1200×630 link preview (WhatsApp, iMessage, social sites …)
 *   ?format=portrait  1080×1350 card to save or post, with a QR code to the tree
 *   &download=1       sent as a file download
 * Shows only what the public page shows (title, owner, decorations, wish count).
 */
const FORMATS = { og: { width: 1200, height: 630 }, portrait: { width: 1080, height: 1350 } } as const;

export async function GET(request: NextRequest, { params }: RouteContext<"/tree/[username]/[slug]/image">) {
  const { username, slug } = await params;
  const search = request.nextUrl.searchParams;
  const format = search.get("format") === "portrait" ? "portrait" : "og";
  const download = search.get("download") === "1";

  const found = await resolveTree(decodeURIComponent(username), slug);
  const tree = found?.username ? await getPublicTree(found.slug) : null;
  if (!found?.username || !tree) return new Response("Tree not found", { status: 404 });

  const catalog = indexCatalog(await getCatalog(true));
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}${treePath(found.username, found.slug)}`;
  const displayUrl = url.replace(/^https?:\/\//, "");
  const [images, logo, fonts] = await Promise.all([
    loadSceneImages(tree.config, catalog),
    assetDataUrl("/assets/brand/logo-horizontal.png"),
    shareFonts(),
  ]);
  const scene = (width: number) => (
    <TreeScene config={tree.config} catalog={catalog} images={images} title={tree.title} username={found.username} width={width} />
  );
  const wishes = `${tree.wishCount.toLocaleString("en-US")} ${tree.wishCount === 1 ? "wish" : "wishes"}`;
  const { width, height } = FORMATS[format];

  let body;
  if (format === "og") {
    const sceneW = Math.round((height - 60) * SCENE_ASPECT);
    body = (
      <Backdrop width={width} height={height}>
        <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", padding: "30px 64px 30px 72px", gap: 64 }}>
          {scene(sceneW)}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" width={226} height={48} style={{ width: 226, height: 48, objectFit: "contain", objectPosition: "left" }} />
            ) : null}
            <div style={{ display: "flex", marginTop: 40, fontSize: 26, letterSpacing: 2, color: "#f2d27c", textTransform: "uppercase" }}>A wish tree for</div>
            <div style={{ display: "flex", fontSize: 64, fontWeight: 700, lineHeight: 1.05 }}>{tree.ownerName}</div>
            <div style={{ display: "flex", marginTop: 14, fontSize: 34, color: "#c9cbd0", lineHeight: 1.2 }}>{tree.title}</div>
            <div style={{ display: "flex", marginTop: 36, alignItems: "center", gap: 14 }}>
              <div style={{ display: "flex", padding: "10px 26px", borderRadius: 999, fontSize: 28, fontWeight: 600, color: "#1f1606", backgroundImage: "linear-gradient(180deg, #f9e192, #f8b74e)" }}>
                Leave a wish
              </div>
              <div style={{ display: "flex", fontSize: 26, color: "#f2d27c" }}>{wishes}</div>
            </div>
            <div style={{ display: "flex", marginTop: 30, fontSize: 22, color: "#8b9099" }}>{displayUrl}</div>
          </div>
        </div>
      </Backdrop>
    );
  } else {
    const qr = `data:image/svg+xml;base64,${Buffer.from(await qrSvg(url)).toString("base64")}`;
    const sceneW = 580;
    body = (
      <Backdrop width={width} height={height}>
        <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", alignItems: "center", padding: "44px 70px 48px" }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" width={226} height={48} style={{ width: 226, height: 48, objectFit: "contain" }} />
          ) : null}
          <div style={{ display: "flex", marginTop: 26 }}>{scene(sceneW)}</div>
          <div style={{ display: "flex", width: "100%", marginTop: 34, alignItems: "center", gap: 30, padding: 22, borderRadius: 28, border: "2px solid #1d2733", background: "rgba(2,11,20,0.9)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="" width={168} height={168} style={{ width: 168, height: 168, borderRadius: 14 }} />
            <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", fontSize: 24, letterSpacing: 2, color: "#f2d27c", textTransform: "uppercase" }}>Scan to leave a wish</div>
              <div style={{ display: "flex", fontSize: 46, fontWeight: 700, lineHeight: 1.1 }}>{tree.ownerName}</div>
              <div style={{ display: "flex", marginTop: 6, fontSize: 26, color: "#c9cbd0" }}>{wishes} so far</div>
              <div style={{ display: "flex", marginTop: 10, fontSize: 22, color: "#8b9099" }}>{displayUrl}</div>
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

  return new ImageResponse(body, { width, height, fonts, headers });
}
