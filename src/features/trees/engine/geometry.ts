import type { Placement, Point, TreeGeometry } from "./types";

/** Ray casting. */
export function pointInPolygon([px, py]: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function centroid(poly: Point[]): Point {
  const sx = poly.reduce((s, p) => s + p[0], 0);
  const sy = poly.reduce((s, p) => s + p[1], 0);
  return [sx / poly.length, sy / poly.length];
}

function nearestOnSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): Point {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return [ax + t * dx, ay + t * dy];
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function nearestOnBoundary(p: Point, poly: Point[]): Point {
  let best: Point = poly[0];
  let bestD = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const q = nearestOnSegment(p, poly[j], poly[i]);
    const d = dist(p, q);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

/** Keeps a point on the tree: outside points move to the nearest spot just inside the area. */
export function clampToArea(p: Point, area: Point[], inset = 1.5): Point {
  if (pointInPolygon(p, area)) return p;
  const q = nearestOnBoundary(p, area);
  const c = centroid(area);
  const d = dist(q, c);
  if (d === 0) return q;
  const step = Math.min(inset, d);
  return [q[0] + ((c[0] - q[0]) * step) / d, q[1] + ((c[1] - q[1]) * step) / d];
}

/** Keeps a point inside the illustration box (used for toppers, which sit above the foliage). */
export function clampToBox([x, y]: Point): Point {
  return [Math.max(0, Math.min(100, x)), Math.max(0, Math.min(100, y))];
}

function bbox(poly: Point[]) {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/**
 * Re-fits a point from one design onto another: same relative spot within the
 * foliage's bounding box, then clamped into the new area. Keeps arrangements
 * recognisable when the owner switches tree design.
 */
export function refitPoint(p: Point, from: TreeGeometry, to: TreeGeometry): Point {
  const a = bbox(from.area);
  const b = bbox(to.area);
  const u = a.x1 === a.x0 ? 0.5 : (p[0] - a.x0) / (a.x1 - a.x0);
  const v = a.y1 === a.y0 ? 0.5 : (p[1] - a.y0) / (a.y1 - a.y0);
  return clampToArea([b.x0 + u * (b.x1 - b.x0), b.y0 + v * (b.y1 - b.y0)], to.area);
}

/**
 * Where a newly added ornament goes: the first default slot that is still free,
 * otherwise the spot inside the area farthest from every existing ornament.
 * Deterministic, so the same tree always fills the same way.
 */
export function nextFreePoint(geometry: TreeGeometry, placed: Pick<Placement, "x" | "y">[], minGap = 7): Point {
  const taken = placed.map((p) => [p.x, p.y] as Point);
  const free = geometry.slots.find((s) => taken.every((t) => dist(s, t) >= minGap));
  if (free) return free;

  const { x0, x1, y0, y1 } = bbox(geometry.area);
  let best: Point = centroid(geometry.area);
  let bestGap = -1;
  for (let y = y0 + 2; y <= y1 - 2; y += 3) {
    for (let x = x0 + 2; x <= x1 - 2; x += 3) {
      const c: Point = [x, y];
      if (!pointInPolygon(c, geometry.area)) continue;
      const gap = taken.length ? Math.min(...taken.map((t) => dist(c, t))) : Infinity;
      if (gap > bestGap) {
        bestGap = gap;
        best = c;
      }
    }
  }
  return best;
}

/** Small, stable pseudo-random number in [0, 1) for an integer (mulberry32 step). */
function hash01(n: number): number {
  let t = (n + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Where received wishes hang: `count` points inside the foliage, spread out and
 * clear of the owner's own decorations. Deterministic and incremental: the
 * points for n wishes are the first n points for n + 1, so a new wish never
 * moves the ones already hanging. Candidates are a jittered grid in a fixed
 * pseudo-random order; each pass accepts those far enough from everything
 * accepted so far, and later passes accept closer spacing when the tree fills.
 */
export function wishOrnamentPoints(
  geometry: Pick<TreeGeometry, "area">,
  count: number,
  avoid: Pick<Placement, "x" | "y">[] = [],
  step = 3,
): Point[] {
  if (count <= 0 || geometry.area.length < 3) return [];
  const { x0, x1, y0, y1 } = bbox(geometry.area);
  // Leave the very top (the topper) and a thin margin along the edges.
  const top = y0 + (y1 - y0) * 0.12;
  const candidates: { p: Point; key: number }[] = [];
  let n = 0;
  for (let y = top; y <= y1 - 2; y += step) {
    for (let x = x0 + 2; x <= x1 - 2; x += step) {
      n += 1;
      const p: Point = [x + (hash01(n * 3) - 0.5) * step * 0.8, y + (hash01(n * 3 + 1) - 0.5) * step * 0.8];
      if (pointInPolygon(p, geometry.area)) candidates.push({ p, key: hash01(n * 3 + 2) });
    }
  }
  candidates.sort((a, b) => a.key - b.key);
  if (candidates.length === 0) return Array.from({ length: count }, () => centroid(geometry.area));

  const out: Point[] = [];
  const blocked = avoid.map((a) => [a.x, a.y] as Point);
  const used = new Set<number>();
  for (const gap of [11, 9, 7.5, 6, 4.5, 3, 0]) {
    for (let i = 0; i < candidates.length && out.length < count; i += 1) {
      if (used.has(i)) continue;
      const p = candidates[i].p;
      if (out.every((q) => dist(p, q) >= gap) && blocked.every((q) => dist(p, q) >= gap * 0.8)) {
        out.push(p);
        used.add(i);
      }
    }
    if (out.length >= count) return out;
  }
  // More wishes than candidates: reuse spots, nudged, so every wish still hangs.
  for (let i = 0; out.length < count; i += 1) {
    const [x, y] = candidates[i % candidates.length].p;
    out.push(clampToArea([x + (hash01(i * 7) - 0.5) * 2, y + (hash01(i * 7 + 1) - 0.5) * 2], geometry.area));
  }
  return out;
}
