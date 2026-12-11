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

let fonts: Promise<Array<{ name: string; data: Buffer; weight: 400 | 600 | 700; style: "normal" }>> | null = null;

/** Barlow Semi Condensed (the app's typeface, SIL Open Font License), vendored as woff for next/og. */
export function shareFonts() {
  fonts ??= Promise.all(
    ([400, 600, 700] as const).map(async (weight) => ({
      name: "Barlow Semi Condensed",
      data: await readFile(path.join(FONT_DIR, `barlow-semi-condensed-latin-${weight}-normal.woff`)),
      weight,
      style: "normal" as const,
    })),
  );
  return fonts;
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
        borderRadius: 24 * unit,
        background: "#020b14",
        border: `${Math.max(1, unit)}px solid #1d2733`,
      }}
    >
      {images.background ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={images.background} alt="" width={width} height={height} style={{ position: "absolute", inset: 0, width, height, objectFit: "cover" }} />
      ) : null}
      <div style={{ position: "absolute", left: 0, top: 0, width, height: height / 3, display: "flex", backgroundImage: "linear-gradient(to bottom, rgba(0,7,15,0.8), rgba(0,7,15,0))" }} />
      <div style={{ position: "absolute", left: 0, bottom: 0, width, height: height / 4, display: "flex", backgroundImage: "linear-gradient(to top, rgba(0,7,15,0.7), rgba(0,7,15,0))" }} />

      <div style={{ position: "absolute", left: 0, top: 32 * unit, width, display: "flex", flexDirection: "column", alignItems: "center", padding: `0 ${20 * unit}px` }}>
        <div style={{ display: "flex", fontSize: 30 * unit, fontWeight: 600, color: "#fdfdfe", textAlign: "center", lineHeight: 1.15, textShadow: "0 2px 6px rgba(0,0,0,0.6)" }}>
          {title || "Your tree"}
        </div>
        {username ? <div style={{ display: "flex", marginTop: 4 * unit, fontSize: 14 * unit, color: "#c9cbd0" }}>by @{username}</div> : null}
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

/** Night backdrop with the sheet's soft gold glow, used behind both image formats. */
export function Backdrop({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        fontFamily: "Barlow Semi Condensed",
        color: "#fdfdfe",
        background: "#00070f",
        backgroundImage: "radial-gradient(circle at 30% 20%, rgba(248,183,78,0.16), rgba(0,7,15,0) 55%), radial-gradient(circle at 80% 90%, rgba(126,199,255,0.08), rgba(0,7,15,0) 50%)",
      }}
    >
      {children}
    </div>
  );
}
