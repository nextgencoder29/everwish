import { z } from "zod";
import type { DecorationAsset, LightStyle, Placement, TreeConfig, TreeDesign, TreeGeometry } from "./types";

/** Limits, identical to the database checks in save_tree_customization. */
export const LIMITS = {
  maxDecorations: 40,
  scale: { min: 0.5, max: 2 },
  rotation: { min: -180, max: 180 },
  z: { max: 999 },
} as const;

/** Rendered width of a decoration at scale 1, as % of the tree box width. */
export const BASE_DECORATION_SIZE = 14;

export const LIGHT_STYLES: { id: LightStyle; label: string; colors: string[] }[] = [
  { id: "warm", label: "Warm white", colors: ["#fff1c9"] },
  { id: "golden", label: "Golden", colors: ["#fed072"] },
  { id: "multicolor", label: "Multicolor", colors: ["#ff6b6b", "#7ee081", "#fed072", "#7cc7ff", "#f59bff"] },
  { id: "icy", label: "Icy blue", colors: ["#cfeaff"] },
];

const point = z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]);
const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60);

export const geometrySchema = z.object({
  aspect: z.number().min(0.4).max(2.5),
  area: z.array(point).min(3).max(64),
  slots: z.array(point).min(1).max(40),
  lights: z.array(point).max(120),
  topper: point,
});

export const placementSchema = z.object({
  decorationId: id,
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  scale: z.number().min(LIMITS.scale.min).max(LIMITS.scale.max),
  rotation: z.number().min(LIMITS.rotation.min).max(LIMITS.rotation.max),
  layer: z.enum(["back", "front"]),
  z: z.number().int().min(0).max(LIMITS.z.max),
});

export const treeConfigSchema = z.object({
  templateId: id,
  backgroundId: id,
  musicTrackId: id.nullable(),
  lightsEnabled: z.boolean(),
  lightStyle: z.enum(["warm", "golden", "multicolor", "icy"]),
  snowfall: z.boolean(),
  decorations: z.array(placementSchema).max(LIMITS.maxDecorations, `Up to ${LIMITS.maxDecorations} decorations`),
});

/** Generic cone, used only if a design somehow has no geometry. Mirrors the DB default. */
export const DEFAULT_GEOMETRY: TreeGeometry = {
  aspect: 0.9,
  area: [[50, 12], [86, 88], [14, 88]],
  slots: [[50, 30], [40, 45], [60, 45], [35, 60], [50, 60], [65, 60], [30, 72], [50, 72], [70, 72], [27, 84], [50, 84], [73, 84]],
  lights: [[50, 22], [45, 36], [55, 36], [40, 50], [52, 52], [62, 50], [34, 64], [46, 66], [58, 66], [68, 64], [28, 78], [40, 80], [52, 80], [64, 80], [74, 78]],
  topper: [50, 7],
};

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/** Canonical form: rounded like the database stores it, ordered back → front. */
export function normalizeConfig(config: TreeConfig): TreeConfig {
  const decorations = [...config.decorations]
    .sort((a, b) => (a.layer === b.layer ? a.z - b.z : a.layer === "back" ? -1 : 1))
    .map((p) => ({
      decorationId: p.decorationId,
      x: round(p.x),
      y: round(p.y),
      scale: round(p.scale),
      rotation: Math.round(p.rotation),
      layer: p.layer,
      z: Math.round(p.z),
    }));
  return { ...config, decorations };
}

/** Two configs describe the same look. */
export function sameConfig(a: TreeConfig, b: TreeConfig): boolean {
  return JSON.stringify(normalizeConfig(a)) === JSON.stringify(normalizeConfig(b));
}

/**
 * The config a freshly published tree gets: starter ornaments at the design's
 * default slots, a topper at its topper anchor (only one), each at its default
 * size. Same rule as publish_tree in the database; used for the wizard's preview.
 */
export function starterConfig(input: {
  template: TreeDesign | undefined;
  backgroundId: string;
  musicTrackId: string | null;
  lightsEnabled: boolean;
  starterDecorations: string[];
  decorations: Map<string, DecorationAsset>;
}): TreeConfig {
  const geometry = input.template?.geometry ?? DEFAULT_GEOMETRY;
  const placements: Placement[] = [];
  let ornaments = 0;
  let hasTopper = false;
  input.starterDecorations.forEach((decorationId, i) => {
    const asset = input.decorations.get(decorationId);
    if (!asset) return;
    let point: [number, number];
    if (asset.kind === "topper") {
      if (hasTopper) return; // one topper per tree
      hasTopper = true;
      point = geometry.topper;
    } else {
      point = geometry.slots[ornaments++ % geometry.slots.length];
    }
    placements.push({ decorationId, x: point[0], y: point[1], scale: asset.defaultScale, rotation: 0, layer: "front", z: i });
  });
  return {
    templateId: input.template?.id ?? "",
    backgroundId: input.backgroundId,
    musicTrackId: input.musicTrackId,
    lightsEnabled: input.lightsEnabled,
    lightStyle: "warm",
    snowfall: false,
    decorations: placements,
  };
}
