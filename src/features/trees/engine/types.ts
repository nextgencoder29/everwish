/**
 * Tree customization engine: shared types.
 *
 * Everything about a particular tree design lives in data (the catalog row and its
 * geometry), never in code. Coordinates are percentages (0–100) of the tree
 * illustration's box, so they survive any rendering size.
 */

export type Point = [x: number, y: number];

/** Where decorations may go on ONE tree illustration (computed from the artwork). */
export type TreeGeometry = {
  /** width / height of the illustration */
  aspect: number;
  /** polygon of the foliage where ornaments may hang */
  area: Point[];
  /** default positions for starter decorations, filled top → bottom */
  slots: Point[];
  /** fairy-light positions */
  lights: Point[];
  /** where a topper (e.g. a star) sits */
  topper: Point;
};

export type DecorationKind = "ornament" | "topper";
export type Layer = "back" | "front";
export type LightStyle = "warm" | "golden" | "multicolor" | "icy";

export type TreeDesign = {
  id: string;
  name: string;
  image: string;
  category: "classic" | "themed";
  geometry: TreeGeometry;
};

export type DecorationAsset = {
  id: string;
  name: string;
  image: string;
  kind: DecorationKind;
  defaultScale: number;
};

export type BackgroundAsset = { id: string; name: string; image: string };

/** One decoration placed on a tree. */
export type Placement = {
  decorationId: string;
  x: number;
  y: number;
  /** 1 = default size */
  scale: number;
  /** degrees */
  rotation: number;
  /** behind or in front of the tree illustration */
  layer: Layer;
  /** stacking order within the layer (higher = closer) */
  z: number;
};

/** A tree's complete look, stored in Postgres and rendered anywhere. */
export type TreeConfig = {
  templateId: string;
  backgroundId: string;
  musicTrackId: string | null;
  lightsEnabled: boolean;
  lightStyle: LightStyle;
  snowfall: boolean;
  decorations: Placement[];
};
