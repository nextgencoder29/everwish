import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ReactNode } from "react";
import type { CatalogIndex } from "@/features/trees/engine/catalog-index";
import { BASE_DECORATION_SIZE, DEFAULT_GEOMETRY, LIGHT_STYLES } from "@/features/trees/engine/config";
import type { TreeConfig } from "@/features/trees/engine/types";

/**
 * Draws a tree as a picture (for link previews and the "Download image" button)
 * with the same layout rules as the on-page TreeCanvas: a 9:14 scene, the
 * background covering it, the title on top, and the tree stage 74% wide, 6%
 * from the bottom, with decorations and lights at their saved positions. Only
 * the tree's own artwork is used.
 *
 * Rendered by next/og (Satori): inline styles, flexbox and absolute positions only.
 */

export const SCENE_ASPECT = 9 / 14;

const PUBLIC_DIR = path.join(process.cwd(), "public");
const FONT_DIR = path.join(process.cwd(), "assets", "fonts");

const assetCache = new Map<string, Promise<string | null>>();

/** A public image as a data URL (Satori can't fetch relative URLs). null if it's missing. */
export function assetDataUrl(publicPath: string): Promise<string | null> {
  let hit = assetCache.get(publicPath);
  if (!hit) {
    const file = path.join(PUBLIC_DIR, path.normalize(publicPath).replace(/^([/\\])+/, ""));
    const type = /\.jpe?g$/i.test(file) ? "image/jpeg" : /\.svg$/i.test(file) ? "image/svg+xml" : "image/png";
    hit = file.startsWith(PUBLIC_DIR + path.sep)
      ? readFile(file).then((b) => `data:${type};base64,${b.toString("base64")}`, () => null)
      : Promise.resolve(null);
    assetCache.set(publicPath, hit);
  }
  return hit;
}

type ShareFont = { name: string; data: Buffer; weight: 400 | 600 | 700; style: "normal" };
let fonts: Promise<ShareFont[]> | null = null;

/** Outfit and DM Mono (the app's typefaces, SIL Open Font License), vendored as woff for next/og. */
export function shareFonts() {
  const load = (name: string, file: string, weight: ShareFont["weight"]) =>
    readFile(path.join(FONT_DIR, file)).then((data) => ({ name, data, weight, style: "normal" as const }));
  fonts ??= Promise.all([
    load("Outfit", "outfit-latin-400-normal.woff", 400),
    load("Outfit", "outfit-latin-600-normal.woff", 600),
    load("Outfit", "outfit-latin-700-normal.woff", 700),
    load("DM Mono", "dm-mono-latin-400-normal.woff", 400),
  ]);
  return fonts;
}

/** The template's palette, for the share images. */
export const INK = { text: "#1f1714", mist: "#5d514a", fog: "#8d8178", red: "#d22a35", line: "#e8dccb", holly: "#1f6b4e", cream: "#f6f0e6" } as const;

const TREE_PINE =
  "m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7z";

/** The Everwish mark: holly-green round badge with a white tree, then the name (as BrandMark in the app). */
export function ShareBrand({ size = 46 }: { size?: number }) {
  const icon = Math.round(size * 0.56);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.3 }}>
      <div style={{ display: "flex", width: size, height: size, borderRadius: size, alignItems: "center", justifyContent: "center", background: INK.holly, boxShadow: "0 6px 14px -4px rgba(31,107,78,0.55)" }}>
        <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <path d={TREE_PINE} />
          <path d="M12 22v-3" />
        </svg>
      </div>
      <div style={{ display: "flex", fontSize: size * 0.62, fontWeight: 600, letterSpacing: -0.5, color: INK.text }}>Everwish</div>
    </div>
  );
}

export type SceneImages = {
  background: string | null;
  tree: string | null;
  decorations: Map<string, string | null>;
};

/** Loads every image a tree needs. */
export async function loadSceneImages(config: TreeConfig, catalog: CatalogIndex): Promise<SceneImages> {
  const design = catalog.designs.get(config.templateId);
  const background = catalog.backgrounds.get(config.backgroundId);
  const ids = [...new Set(config.decorations.map((d) => d.decorationId))];
  const [bg, tree, ...decos] = await Promise.all([
    background ? assetDataUrl(background.image) : null,
    design ? assetDataUrl(design.image) : null,
    ...ids.map((id) => {
      const asset = catalog.decorations.get(id);
      return asset ? assetDataUrl(asset.image) : null;
    }),
  ]);
  return { background: bg, tree, decorations: new Map(ids.map((id, i) => [id, decos[i]])) };
}

/** The tree scene, `width` pixels wide (height follows the 9:14 scene). */
export function TreeScene({
  config,
  catalog,
  images,
  title,
  username,
  width,
}: {
  config: TreeConfig;
  catalog: CatalogIndex;
  images: SceneImages;
  title: string;
  username: string | null;
  width: number;
}) {
  const height = Math.round(width / SCENE_ASPECT);
  const geometry = catalog.designs.get(config.templateId)?.geometry ?? DEFAULT_GEOMETRY;
  const stageW = width * 0.74;
  const stageH = stageW / geometry.aspect;
  const stageLeft = (width - stageW) / 2;
  const stageTop = height - height * 0.06 - stageH;
  const unit = width / 400; // type scale relative to a ~400px-wide scene on the page

  const decorations = (layer: "back" | "front") =>
    config.decorations
      .filter((p) => p.layer === layer)
      .sort((a, b) => a.z - b.z)
      .map((p, i) => {
        const src = images.decorations.get(p.decorationId);
        if (!src) return null;
        const size = (BASE_DECORATION_SIZE * p.scale * stageW) / 100;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${layer}-${i}`}
            src={src}
            alt=""
            width={size}
            height={size}
            style={{
              position: "absolute",
              left: (p.x / 100) * stageW - size / 2,
              top: (p.y / 100) * stageH - size / 2,
              width: size,
              height: size,
              objectFit: "contain",
              transform: `rotate(${p.rotation}deg)`,
            }}
          />
        );
      });

  const colors = (LIGHT_STYLES.find((s) => s.id === config.lightStyle) ?? LIGHT_STYLES[0]).colors;
  const dot = stageW * 0.032;

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        width,
        height,
        overflow: "hidden",
        borderRadius: 28 * unit,
        background: "#14121a",
        boxShadow: "0 18px 40px -14px rgba(60,30,20,0.35)",
      }}
    >
      {images.background ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={images.background} alt="" width={width} height={height} style={{ position: "absolute", inset: 0, width, height, objectFit: "cover" }} />
      ) : null}
      <div style={{ position: "absolute", left: 0, top: 0, width, height: height / 3, display: "flex", backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0.55), rgba(0,0,0,0))" }} />
      <div style={{ position: "absolute", left: 0, bottom: 0, width, height: height / 4, display: "flex", backgroundImage: "linear-gradient(to top, rgba(0,0,0,0.45), rgba(0,0,0,0))" }} />

      <div style={{ position: "absolute", left: 0, top: 32 * unit, width, display: "flex", flexDirection: "column", alignItems: "center", padding: `0 ${20 * unit}px` }}>
        <div style={{ display: "flex", fontSize: 30 * unit, fontWeight: 600, color: "#fdfdfe", textAlign: "center", lineHeight: 1.15, textShadow: "0 2px 6px rgba(0,0,0,0.6)" }}>
          {title || "Your tree"}
        </div>
        {username ? <div style={{ display: "flex", marginTop: 4 * unit, fontSize: 14 * unit, color: "rgba(255,255,255,0.8)" }}>by @{username}</div> : null}
      </div>

      <div style={{ position: "absolute", left: stageLeft, top: stageTop, width: stageW, height: stageH, display: "flex" }}>
        {decorations("back")}
        {images.tree ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={images.tree} alt="" width={stageW} height={stageH} style={{ position: "absolute", left: 0, top: 0, width: stageW, height: stageH, objectFit: "contain" }} />
        ) : null}
        {config.lightsEnabled
          ? geometry.lights.map(([x, y], i) => {
              const color = colors[i % colors.length];
              return (
                <div
                  key={`light-${i}`}
                  style={{
                    position: "absolute",
                    left: (x / 100) * stageW - dot / 2,
                    top: (y / 100) * stageH - dot / 2,
                    width: dot,
                    height: dot,
                    borderRadius: dot,
                    background: color,
                    boxShadow: `0 0 ${dot * 0.8}px ${dot * 0.3}px ${color}cc`,
                  }}
                />
              );
            })
          : null}
        {decorations("front")}
      </div>
    </div>
  );
}

/** Cream backdrop with a soft red glow (the app's red-and-cream template), behind both image formats. */
export function Backdrop({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        fontFamily: "Outfit",
        color: INK.text,
        background: INK.cream,
        backgroundImage: "radial-gradient(circle at 18% 12%, rgba(210,42,53,0.10), rgba(246,240,230,0) 50%), radial-gradient(circle at 85% 95%, rgba(31,107,78,0.08), rgba(246,240,230,0) 45%)",
      }}
    >
      {children}
    </div>
  );
}
