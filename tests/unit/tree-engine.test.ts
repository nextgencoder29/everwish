import { describe, expect, it } from "vitest";
import { DEFAULT_GEOMETRY, LIMITS, normalizeConfig, sameConfig, starterConfig, treeConfigSchema } from "@/features/trees/engine/config";
import { centroid, clampToArea, nextFreePoint, pointInPolygon, refitPoint } from "@/features/trees/engine/geometry";
import { createEditorReducer, initEditor, toConfig, type EditorState } from "@/features/trees/engine/editor-state";
import type { DecorationAsset, Point, TreeConfig, TreeDesign, TreeGeometry } from "@/features/trees/engine/types";

// Two designs with deliberately different shapes: the engine must not assume one tree.
const cone: TreeGeometry = DEFAULT_GEOMETRY;
const wide: TreeGeometry = {
  aspect: 1.1,
  area: [[30, 20], [70, 20], [95, 90], [5, 90]],
  slots: [[50, 30], [35, 55], [65, 55]],
  lights: [[50, 40]],
  topper: [50, 10],
};
const designs = new Map<string, TreeDesign>([
  ["cone", { id: "cone", name: "Cone", image: "/assets/trees/a.png", category: "classic", geometry: cone }],
  ["wide", { id: "wide", name: "Wide", image: "/assets/trees/b.png", category: "themed", geometry: wide }],
]);
const deco = (id: string, kind: DecorationAsset["kind"] = "ornament", defaultScale = 1): DecorationAsset => ({
  id, name: id, image: `/assets/ornaments-hd/${id}.png`, kind, defaultScale,
});
const decorations = new Map(
  [deco("red"), deco("gold"), deco("star", "topper", 1.3), deco("silver-star", "topper", 1.3)].map((d) => [d.id, d]),
);
const reducer = createEditorReducer({ designs, decorations });

const base: TreeConfig = {
  templateId: "cone", backgroundId: "starry-forest", musicTrackId: null,
  lightsEnabled: true, lightStyle: "warm", snowfall: false, decorations: [],
};
const run = (state: EditorState, ...actions: Parameters<typeof reducer>[1][]) => actions.reduce(reducer, state);
const last = (s: EditorState) => s.doc.decorations.at(-1)!;

describe("geometry", () => {
  it("point in polygon", () => {
    expect(pointInPolygon([50, 60], cone.area)).toBe(true);
    expect(pointInPolygon([5, 20], cone.area)).toBe(false);
  });

  it("clampToArea keeps inside points and pulls outside points just inside", () => {
    expect(clampToArea([50, 60], cone.area)).toEqual([50, 60]);
    const p = clampToArea([2, 50], cone.area);
    expect(pointInPolygon(p, cone.area)).toBe(true);
  });

  it("nextFreePoint fills default slots in order, then finds open space inside", () => {
    expect(nextFreePoint(cone, [])).toEqual(cone.slots[0]);
    expect(nextFreePoint(cone, [{ x: 50, y: 30 }])).toEqual(cone.slots[1]);
    const all = cone.slots.map(([x, y]) => ({ x, y }));
    const extra = nextFreePoint(cone, all);
    expect(pointInPolygon(extra, cone.area)).toBe(true);
    expect(cone.slots).not.toContainEqual(extra);
  });

  it("refitPoint keeps relative position and lands inside the new design", () => {
    const p = refitPoint(centroid(cone.area), cone, wide);
    expect(pointInPolygon(p, wide.area)).toBe(true);
    for (const s of cone.slots) expect(pointInPolygon(refitPoint(s as Point, cone, wide), wide.area)).toBe(true);
  });
});

describe("config schema", () => {
  it("accepts a valid config and enforces the database limits", () => {
    const ok = { ...base, decorations: [{ decorationId: "red", x: 50, y: 50, scale: 1, rotation: 0, layer: "front", z: 0 }] };
    expect(treeConfigSchema.safeParse(ok).success).toBe(true);
    const bad = (patch: object) =>
      treeConfigSchema.safeParse({ ...ok, decorations: [{ ...ok.decorations[0], ...patch }] }).success;
    expect(bad({ x: 101 })).toBe(false);
    expect(bad({ scale: 2.5 })).toBe(false);
    expect(bad({ rotation: 200 })).toBe(false);
    expect(bad({ layer: "middle" })).toBe(false);
    expect(treeConfigSchema.safeParse({ ...ok, lightStyle: "disco" }).success).toBe(false);
    const tooMany = Array.from({ length: LIMITS.maxDecorations + 1 }, () => ok.decorations[0]);
    expect(treeConfigSchema.safeParse({ ...ok, decorations: tooMany }).success).toBe(false);
  });

  it("normalizes like the database (rounding, back → front order)", () => {
    const c = normalizeConfig({
      ...base,
      decorations: [
        { decorationId: "red", x: 10.123, y: 20.456, scale: 1.234, rotation: 12.6, layer: "front", z: 0 },
        { decorationId: "gold", x: 1, y: 2, scale: 1, rotation: 0, layer: "back", z: 0 },
      ],
    });
    expect(c.decorations.map((d) => d.decorationId)).toEqual(["gold", "red"]);
    expect(c.decorations[1]).toMatchObject({ x: 10.12, y: 20.46, scale: 1.23, rotation: 13 });
  });
});

describe("starterConfig (wizard preview = publish_tree rule)", () => {
  it("puts ornaments at the design's slots, one topper at its anchor, default sizes", () => {
    const c = starterConfig({
      template: designs.get("wide"), backgroundId: "b", musicTrackId: null, lightsEnabled: true,
      starterDecorations: ["red", "star", "gold", "silver-star", "unknown"], decorations,
    });
    expect(c.decorations).toEqual([
      { decorationId: "red", x: 50, y: 30, scale: 1, rotation: 0, layer: "front", z: 0 },
      { decorationId: "star", x: 50, y: 10, scale: 1.3, rotation: 0, layer: "front", z: 1 },
      { decorationId: "gold", x: 35, y: 55, scale: 1, rotation: 0, layer: "front", z: 2 },
    ]);
  });
});

describe("editor reducer", () => {
  it("adds ornaments to free slots and selects them; toppers go to the anchor", () => {
    const s = run(initEditor(base), { type: "add", decorationId: "red" }, { type: "add", decorationId: "gold" });
    expect(s.doc.decorations.map((p) => [p.x, p.y])).toEqual([cone.slots[0], cone.slots[1]]);
    expect(s.selected).toBe(last(s).uid);
    const t = run(s, { type: "add", decorationId: "star" });
    expect(last(t)).toMatchObject({ decorationId: "star", x: cone.topper[0], y: cone.topper[1], scale: 1.3 });
  });

  it("allows only one topper: adding another swaps it", () => {
    const s = run(initEditor(base), { type: "add", decorationId: "star" }, { type: "add", decorationId: "silver-star" });
    expect(s.doc.decorations.map((p) => p.decorationId)).toEqual(["silver-star"]);
  });

  it("keeps dragged ornaments on the tree", () => {
    let s = run(initEditor(base), { type: "add", decorationId: "red" });
    s = run(s, { type: "move", uid: last(s).uid, x: 1, y: 1 });
    expect(pointInPolygon([last(s).x, last(s).y], cone.area)).toBe(true);
    s = run(s, { type: "nudge", uid: last(s).uid, dx: 200, dy: 0 });
    expect(pointInPolygon([last(s).x, last(s).y], cone.area)).toBe(true);
  });

  it("layers and stacking order", () => {
    let s = run(initEditor(base), { type: "add", decorationId: "red" }, { type: "add", decorationId: "gold" }, { type: "add", decorationId: "red" });
    const [a, b, c] = s.doc.decorations.map((p) => p.uid);
    expect(s.doc.decorations.map((p) => p.z)).toEqual([0, 1, 2]);
    s = run(s, { type: "order", uid: a, to: "front" });
    expect(Object.fromEntries(s.doc.decorations.map((p) => [p.uid, p.z]))).toEqual({ [a]: 2, [b]: 0, [c]: 1 });
    s = run(s, { type: "order", uid: a, to: "backward" });
    expect(s.doc.decorations.find((p) => p.uid === a)!.z).toBe(1);
    s = run(s, { type: "layer", uid: b, layer: "back" });
    const byUid = Object.fromEntries(s.doc.decorations.map((p) => [p.uid, p]));
    expect(byUid[b]).toMatchObject({ layer: "back", z: 0 });
    expect([byUid[a].z, byUid[c].z].sort()).toEqual([0, 1]); // front layer re-compacted
  });

  it("clamps scale and rotation to the limits", () => {
    let s = run(initEditor(base), { type: "add", decorationId: "red" });
    s = run(s, { type: "scale", uid: last(s).uid, scale: 9 }, { type: "rotate", uid: last(s).uid, rotation: -999 });
    expect(last(s)).toMatchObject({ scale: LIMITS.scale.max, rotation: LIMITS.rotation.min });
  });

  it("duplicate, remove, clear, and the decoration limit", () => {
    let s = run(initEditor(base), { type: "add", decorationId: "red" });
    s = run(s, { type: "duplicate", uid: last(s).uid });
    expect(s.doc.decorations).toHaveLength(2);
    s = run(s, { type: "remove", uid: last(s).uid });
    expect(s.doc.decorations).toHaveLength(1);
    s = run(s, { type: "clear" });
    expect(s.doc.decorations).toHaveLength(0);
    for (let i = 0; i < LIMITS.maxDecorations + 5; i++) s = reducer(s, { type: "add", decorationId: "red" });
    expect(s.doc.decorations).toHaveLength(LIMITS.maxDecorations);
  });

  it("switching design re-fits ornaments into the new area and moves the topper", () => {
    let s = run(initEditor(base), { type: "add", decorationId: "red" }, { type: "add", decorationId: "gold" }, { type: "add", decorationId: "star" });
    s = run(s, { type: "design", templateId: "wide" });
    expect(s.doc.templateId).toBe("wide");
    for (const p of s.doc.decorations.filter((d) => d.decorationId !== "star")) {
      expect(pointInPolygon([p.x, p.y], wide.area)).toBe(true);
    }
    expect(s.doc.decorations.find((p) => p.decorationId === "star")).toMatchObject({ x: 50, y: 10 });
    expect(run(s, { type: "design", templateId: "no-such-design" })).toBe(s);
  });

  it("undo / redo, with a whole drag as one step", () => {
    let s = run(initEditor(base), { type: "add", decorationId: "red" });
    const uid = last(s).uid;
    const start = { x: last(s).x, y: last(s).y };
    s = run(s, { type: "checkpoint" }, ...[1, 2, 3, 4].map((i) => ({ type: "move" as const, uid, x: 50, y: 50 + i, transient: true })));
    expect(last(s).y).toBe(54);
    s = run(s, { type: "undo" });
    expect(last(s)).toMatchObject(start);
    s = run(s, { type: "redo" });
    expect(last(s).y).toBe(54);
    s = run(s, { type: "undo" }, { type: "undo" });
    expect(s.doc.decorations).toHaveLength(0);
    expect(s.selected).toBeNull();
  });

  it("options, replace (restore) and toConfig round-trip", () => {
    let s = run(initEditor(base), { type: "add", decorationId: "red" }, { type: "options", options: { lightStyle: "icy", snowfall: true } });
    expect(s.doc).toMatchObject({ lightStyle: "icy", snowfall: true });
    const saved = toConfig(s.doc);
    expect(saved.decorations[0]).not.toHaveProperty("uid");
    expect(treeConfigSchema.safeParse(saved).success).toBe(true);
    s = run(s, { type: "clear" }, { type: "replace", config: saved });
    expect(sameConfig(toConfig(s.doc), saved)).toBe(true);
    s = run(s, { type: "undo" });
    expect(s.doc.decorations).toHaveLength(0); // restoring is undoable
  });
});
