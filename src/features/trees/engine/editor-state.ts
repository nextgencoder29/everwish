import { DEFAULT_GEOMETRY, LIMITS, normalizeConfig } from "./config";
import { clampToArea, clampToBox, nextFreePoint, refitPoint } from "./geometry";
import type { DecorationAsset, Layer, Placement, Point, TreeConfig, TreeDesign, TreeGeometry } from "./types";

/**
 * The customization editor as a pure reducer: every rule (placement inside the
 * tree, one topper, layering, limits, undo/redo) lives here and is unit-tested,
 * independent of React and of any particular tree design.
 */

/** A placement with a stable id for selection and React keys (never stored). */
export type EditorPlacement = Placement & { uid: string };
export type EditorDoc = Omit<TreeConfig, "decorations"> & { decorations: EditorPlacement[] };

export type EditorState = {
  doc: EditorDoc;
  past: EditorDoc[];
  future: EditorDoc[];
  selected: string | null;
};

export type EditorCatalog = {
  designs: Map<string, TreeDesign>;
  decorations: Map<string, DecorationAsset>;
};

type Options = Partial<Pick<TreeConfig, "backgroundId" | "musicTrackId" | "lightsEnabled" | "lightStyle" | "snowfall">>;

export type EditorAction =
  | { type: "options"; options: Options }
  | { type: "design"; templateId: string }
  | { type: "add"; decorationId: string; at?: Point }
  | { type: "checkpoint" } // start of a drag: one undo step for the whole gesture
  | { type: "move"; uid: string; x: number; y: number; transient?: boolean }
  | { type: "nudge"; uid: string; dx: number; dy: number }
  | { type: "scale"; uid: string; scale: number; transient?: boolean }
  | { type: "rotate"; uid: string; rotation: number; transient?: boolean }
  | { type: "layer"; uid: string; layer: Layer }
  | { type: "order"; uid: string; to: "forward" | "backward" | "front" | "back" }
  | { type: "duplicate"; uid: string }
  | { type: "remove"; uid: string }
  | { type: "clear" }
  | { type: "select"; uid: string | null }
  | { type: "replace"; config: TreeConfig } // restore saved / a previous version (undoable)
  | { type: "undo" }
  | { type: "redo" };

const HISTORY_LIMIT = 100;
let uidCounter = 0;
const newUid = () => `p${++uidCounter}-${Math.random().toString(36).slice(2, 7)}`;

export function toEditorDoc(config: TreeConfig): EditorDoc {
  return { ...config, decorations: config.decorations.map((p) => ({ ...p, uid: newUid() })) };
}

export function initEditor(config: TreeConfig): EditorState {
  return { doc: toEditorDoc(normalizeConfig(config)), past: [], future: [], selected: null };
}

/** What gets saved: no editor-only ids, canonical rounding and order. */
export function toConfig(doc: EditorDoc): TreeConfig {
  const strip = (p: EditorPlacement): Placement => {
    const { uid, ...rest } = p;
    void uid;
    return rest;
  };
  return normalizeConfig({ ...doc, decorations: doc.decorations.map(strip) });
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Renumbers z within each layer to 0..n-1, keeping the current order. */
function compactZ(list: EditorPlacement[]): EditorPlacement[] {
  const out = list.map((p) => ({ ...p }));
  for (const layer of ["back", "front"] as const) {
    out
      .filter((p) => p.layer === layer)
      .sort((a, b) => a.z - b.z)
      .forEach((p, i) => (p.z = i));
  }
  return out;
}

const topZ = (list: EditorPlacement[], layer: Layer) =>
  list.filter((p) => p.layer === layer).reduce((m, p) => Math.max(m, p.z), -1) + 1;

export function createEditorReducer(catalog: EditorCatalog) {
  const geometryOf = (templateId: string): TreeGeometry => catalog.designs.get(templateId)?.geometry ?? DEFAULT_GEOMETRY;
  const kindOf = (decorationId: string) => catalog.decorations.get(decorationId)?.kind ?? "ornament";

  /** Keeps a placement where it is allowed to be on the given design. */
  function constrain(p: EditorPlacement, geometry: TreeGeometry): EditorPlacement {
    const [x, y] = kindOf(p.decorationId) === "topper" ? clampToBox([p.x, p.y]) : clampToArea([p.x, p.y], geometry.area);
    return { ...p, x, y };
  }

  function commit(state: EditorState, doc: EditorDoc, selected = state.selected): EditorState {
    return { doc, past: [...state.past, state.doc].slice(-HISTORY_LIMIT), future: [], selected };
  }

  function update(state: EditorState, uid: string, fn: (p: EditorPlacement) => EditorPlacement, transient = false): EditorState {
    if (!state.doc.decorations.some((p) => p.uid === uid)) return state;
    const doc = { ...state.doc, decorations: state.doc.decorations.map((p) => (p.uid === uid ? fn(p) : p)) };
    return transient ? { ...state, doc } : commit(state, doc);
  }

  return function reducer(state: EditorState, action: EditorAction): EditorState {
    const { doc } = state;
    const geometry = geometryOf(doc.templateId);

    switch (action.type) {
      case "options":
        return commit(state, { ...doc, ...action.options });

      case "design": {
        if (action.templateId === doc.templateId || !catalog.designs.has(action.templateId)) return state;
        const to = geometryOf(action.templateId);
        const decorations = doc.decorations.map((p) => {
          if (kindOf(p.decorationId) === "topper") return { ...p, x: to.topper[0], y: to.topper[1] };
          const [x, y] = refitPoint([p.x, p.y], geometry, to);
          return { ...p, x, y };
        });
        return commit(state, { ...doc, templateId: action.templateId, decorations });
      }

      case "add": {
        const asset = catalog.decorations.get(action.decorationId);
        if (!asset) return state;
        if (asset.kind === "topper") {
          // One topper per tree: adding another swaps it.
          const existing = doc.decorations.find((p) => kindOf(p.decorationId) === "topper");
          if (existing) {
            const decorations = doc.decorations.map((p) => (p === existing ? { ...p, decorationId: asset.id, scale: asset.defaultScale } : p));
            return commit(state, { ...doc, decorations }, existing.uid);
          }
        }
        if (doc.decorations.length >= LIMITS.maxDecorations) return state;
        const [x, y] =
          asset.kind === "topper"
            ? geometry.topper
            : action.at
              ? clampToArea(action.at, geometry.area)
              : nextFreePoint(geometry, doc.decorations.filter((p) => kindOf(p.decorationId) !== "topper"));
        const placement: EditorPlacement = {
          uid: newUid(),
          decorationId: asset.id,
          x,
          y,
          scale: asset.defaultScale,
          rotation: 0,
          layer: "front",
          z: topZ(doc.decorations, "front"),
        };
        return commit(state, { ...doc, decorations: [...doc.decorations, placement] }, placement.uid);
      }

      case "checkpoint":
        return { ...state, past: [...state.past, doc].slice(-HISTORY_LIMIT), future: [] };

      case "move":
        return update(state, action.uid, (p) => constrain({ ...p, x: action.x, y: action.y }, geometry), action.transient);

      case "nudge":
        return update(state, action.uid, (p) => constrain({ ...p, x: p.x + action.dx, y: p.y + action.dy }, geometry));

      case "scale":
        return update(
          state,
          action.uid,
          (p) => ({ ...p, scale: clamp(action.scale, LIMITS.scale.min, LIMITS.scale.max) }),
          action.transient,
        );

      case "rotate":
        return update(
          state,
          action.uid,
          (p) => ({ ...p, rotation: clamp(Math.round(action.rotation), LIMITS.rotation.min, LIMITS.rotation.max) }),
          action.transient,
        );

      case "layer": {
        const target = doc.decorations.find((p) => p.uid === action.uid);
        if (!target || target.layer === action.layer) return state;
        const moved = doc.decorations.map((p) =>
          p.uid === action.uid ? { ...p, layer: action.layer, z: topZ(doc.decorations, action.layer) } : p,
        );
        return commit(state, { ...doc, decorations: compactZ(moved) });
      }

      case "order": {
        const target = doc.decorations.find((p) => p.uid === action.uid);
        if (!target) return state;
        const same = doc.decorations.filter((p) => p.layer === target.layer).sort((a, b) => a.z - b.z);
        const idx = same.findIndex((p) => p.uid === target.uid);
        const next = [...same];
        next.splice(idx, 1);
        const at = { forward: Math.min(idx + 1, same.length - 1), backward: Math.max(idx - 1, 0), front: same.length - 1, back: 0 }[action.to];
        if (at === idx) return state;
        next.splice(at, 0, target);
        const zOf = new Map(next.map((p, i) => [p.uid, i]));
        return commit(state, {
          ...doc,
          decorations: doc.decorations.map((p) => (zOf.has(p.uid) ? { ...p, z: zOf.get(p.uid)! } : p)),
        });
      }

      case "duplicate": {
        const src = doc.decorations.find((p) => p.uid === action.uid);
        if (!src || kindOf(src.decorationId) === "topper" || doc.decorations.length >= LIMITS.maxDecorations) return state;
        const copy = constrain({ ...src, uid: newUid(), x: src.x + 6, y: src.y + 4, z: topZ(doc.decorations, src.layer) }, geometry);
        return commit(state, { ...doc, decorations: [...doc.decorations, copy] }, copy.uid);
      }

      case "remove": {
        if (!doc.decorations.some((p) => p.uid === action.uid)) return state;
        const decorations = compactZ(doc.decorations.filter((p) => p.uid !== action.uid));
        return commit(state, { ...doc, decorations }, state.selected === action.uid ? null : state.selected);
      }

      case "clear":
        return doc.decorations.length ? commit(state, { ...doc, decorations: [] }, null) : state;

      case "select":
        return { ...state, selected: action.uid };

      case "replace":
        return commit(state, toEditorDoc(normalizeConfig(action.config)), null);

      case "undo": {
        const prev = state.past.at(-1);
        if (!prev) return state;
        return { doc: prev, past: state.past.slice(0, -1), future: [doc, ...state.future], selected: keep(state.selected, prev) };
      }

      case "redo": {
        const next = state.future[0];
        if (!next) return state;
        return { doc: next, past: [...state.past, doc], future: state.future.slice(1), selected: keep(state.selected, next) };
      }
    }
  };
}

const keep = (uid: string | null, doc: EditorDoc) => (uid && doc.decorations.some((p) => p.uid === uid) ? uid : null);
