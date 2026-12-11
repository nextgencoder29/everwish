#!/usr/bin/env python3
"""
Derives the placement geometry of every tree illustration from its transparency,
so new tree designs need no code: drop the PNG in public/assets/, add a catalog
row, run this script, apply the SQL it writes.

For each tree it computes (all coordinates are % of the illustration's box):
  aspect   width / height of the artwork
  area     polygon of the foliage (trunk excluded, inset a little) where
           decorations may hang
  slots    default positions for starter decorations, filled top → bottom
  lights   fairy-light points spread inside the area
  topper   where a topper (e.g. a star) sits

Usage:
  python3 scripts/compute-tree-geometry.py                 # every design in the migrations
  python3 scripts/compute-tree-geometry.py --only my-tree --sql supabase/migrations/<ts>_my_tree_geometry.sql
  python3 scripts/compute-tree-geometry.py --sql OUT.sql   # write UPDATE statements
  python3 scripts/compute-tree-geometry.py --preview DIR   # overlay images for checking
"""
import argparse
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
MIGRATIONS = ROOT / "supabase/migrations"
PUBLIC = ROOT / "public"

ALPHA_MIN = 64          # pixel counts as "tree" above this opacity
INSET = 0.10            # shrink the silhouette by 10 % of its row width
SLOT_COUNT = 12
LIGHT_ROWS = 7


ROW = re.compile(r"\('([a-z0-9-]+)',\s*'(?:[^']|'')*',\s*'(?:classic|themed)',\s*'(/assets/[^']+)'")


UPDATE_ROW = re.compile(r"\('([a-z0-9-]+)',\s*'(?:[^']|'')*',\s*'(/assets/[^']+)'")


def templates_from_migrations():
    """(id, image_path) of every tree design inserted by any migration, in order.
    Rows use the column order (id, name, category, image_path, ...)."""
    found = {}
    for f in sorted(MIGRATIONS.glob("*.sql")):
        sql = f.read_text()
        for m in re.finditer(r"insert into public\.tree_templates[^;]*;", sql, re.S):
            for tid, image in ROW.findall(m.group(0)):
                found[tid] = image
        # Later migrations can point an existing design at new art: update ... from (values ('id', 'Name', '/assets/...', ...)).
        for m in re.finditer(r"update public\.tree_templates[^;]*?image_path[^;]*;", sql, re.S):
            for tid, image in UPDATE_ROW.findall(m.group(0)):
                if tid in found:
                    found[tid] = image
        # ... or one design at a time: update ... set image_path = '/assets/...' where id = '...'
        for image, tid in re.findall(r"update public\.tree_templates\s+set image_path = '(/assets/[^']+)'\s+where id = '([a-z0-9-]+)'", sql):
            if tid in found:
                found[tid] = image
    return list(found.items())


def tree_mask(img):
    """
    Opaque pixels of the tree only: small holes closed (airy designs such as sakura),
    then the largest connected shape kept (drops stray art from neighbouring sheet cells).
    """
    alpha = img.split()[-1].point(lambda a: 255 if a >= ALPHA_MIN else 0)
    closed = alpha.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    w, h = img.size
    px = closed.load()
    seen, best = set(), []
    for y in range(h):
        for x in range(w):
            if px[x, y] and (x, y) not in seen:
                comp, stack = [], [(x, y)]
                seen.add((x, y))
                while stack:
                    cx, cy = stack.pop()
                    comp.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < w and 0 <= ny < h and px[nx, ny] and (nx, ny) not in seen:
                            seen.add((nx, ny))
                            stack.append((nx, ny))
                if len(comp) > len(best):
                    best = comp
    return set(best)


def convex_hull(points):
    pts = sorted(set(points))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def polygon_span(poly, y):
    """Left/right x where a horizontal line at y crosses a convex polygon."""
    xs = []
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 <= y <= y2 or y2 <= y <= y1) and y1 != y2:
            xs.append(x1 + (y - y1) * (x2 - x1) / (y2 - y1))
    return (min(xs), max(xs)) if xs else None


def geometry(path):
    img = Image.open(path).convert("RGBA")
    w, h = img.size
    mask = tree_mask(img)
    rows = {}
    for x, y in mask:
        lo, hi = rows.get(y, (x, x))
        rows[y] = (min(lo, x), max(hi, x))
    top, bottom = min(rows), max(rows)
    widest = max(hi - lo for lo, hi in rows.values())

    # Foliage ends where the silhouette narrows to the trunk near the bottom.
    foliage_bottom = bottom
    for y in range(bottom, (top + bottom) // 2, -1):
        if y in rows and rows[y][1] - rows[y][0] > widest * 0.35:
            foliage_bottom = y
            break
    tip = top + (foliage_bottom - top) * 0.12  # skip the star at the very top

    # Convex hull of the foliage, shrunk towards its centre so ornaments stay on branches.
    edge = [(lo, y) for y, (lo, hi) in rows.items() if tip <= y <= foliage_bottom] + \
           [(hi, y) for y, (lo, hi) in rows.items() if tip <= y <= foliage_bottom]
    hull = convex_hull(edge)
    cx = sum(p[0] for p in hull) / len(hull)
    cy = sum(p[1] for p in hull) / len(hull)
    k = 1 - INSET
    area_px = [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in hull]

    pct = lambda x, y: [round(100 * x / w, 1), round(100 * y / h, 1)]
    a_top = min(p[1] for p in area_px)
    a_bottom = max(p[1] for p in area_px)

    def span_at(fy, margin=0.08):
        y = a_top + (a_bottom - a_top) * fy
        lo, hi = polygon_span(area_px, y)
        m = (hi - lo) * margin
        return lo + m, hi - m, y

    # Default slots: rows of 1, 2, 3, 3, 3 ornaments (top → bottom).
    slots = []
    for fy, n in [(0.14, 1), (0.36, 2), (0.57, 3), (0.76, 3), (0.94, 3)]:
        lo, hi, y = span_at(fy)
        for i in range(n):
            x = (lo + hi) / 2 if n == 1 else lo + (hi - lo) * i / (n - 1)
            slots.append(pct(x, y))
    slots = slots[:SLOT_COUNT]

    # Lights: staggered rows, more per row towards the base.
    lights = []
    for i in range(LIGHT_ROWS):
        lo, hi, y = span_at(0.04 + 0.92 * i / (LIGHT_ROWS - 1), margin=0.04)
        n = 2 + i
        for j in range(n):
            t = (j + (0.75 if i % 2 else 0.35)) / (n + 0.1)
            lights.append(pct(lo + (hi - lo) * min(t, 1), y))

    top_lo, top_hi = rows[top + 1] if top + 1 in rows else rows[top]
    topper = pct((top_lo + top_hi) / 2, top + (foliage_bottom - top) * 0.06)
    area = [pct(x, y) for x, y in area_px]
    return {"aspect": round(w / h, 3), "area": area, "slots": slots, "lights": lights, "topper": topper}


def draw_preview(path, geo, out):
    img = Image.open(path).convert("RGBA")
    scale = max(1, round(540 / img.height))  # small sheet crops are blown up to be readable
    img = img.resize((img.width * scale, img.height * scale), Image.NEAREST)
    d = ImageDraw.Draw(img)
    to_px = lambda p: (p[0] * img.width / 100, p[1] * img.height / 100)
    d.polygon([to_px(p) for p in geo["area"]], outline=(0, 255, 255, 255), width=3)
    for p in geo["slots"]:
        x, y = to_px(p)
        d.ellipse([x - 9, y - 9, x + 9, y + 9], outline=(255, 0, 0, 255), width=3)
    for p in geo["lights"]:
        x, y = to_px(p)
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(255, 255, 160, 255))
    x, y = to_px(geo["topper"])
    d.rectangle([x - 8, y - 8, x + 8, y + 8], outline=(255, 0, 255, 255), width=3)
    img.save(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sql", help="write UPDATE statements to this file")
    ap.add_argument("--preview", help="write overlay images to this folder")
    ap.add_argument("--only", nargs="+", metavar="ID", help="only these design ids (e.g. a newly added design)")
    args = ap.parse_args()

    designs = templates_from_migrations()
    if args.only:
        missing = set(args.only) - {tid for tid, _ in designs}
        if missing:
            sys.exit(f"not found in any migration: {', '.join(sorted(missing))}")
        designs = [d for d in designs if d[0] in args.only]

    lines = []
    for tid, image in designs:
        if not (PUBLIC / image.lstrip("/")).exists():
            print(f"{tid:18} skipped: {image} is not in public/ (a removed design)", file=sys.stderr)
            continue
        geo = geometry(PUBLIC / image.lstrip("/"))
        lines.append(f"update public.tree_templates set geometry = '{json.dumps(geo, separators=(',', ':'))}'::jsonb where id = '{tid}';")
        if args.preview:
            Path(args.preview).mkdir(parents=True, exist_ok=True)
            draw_preview(PUBLIC / image.lstrip("/"), geo, Path(args.preview) / f"{tid}.png")
        print(f"{tid:18} aspect {geo['aspect']}  area {len(geo['area'])} pts  slots {len(geo['slots'])}  lights {len(geo['lights'])}", file=sys.stderr)

    if args.sql:
        header = (
            "-- =============================================================================\n"
            "-- Tree geometry data (GENERATED by scripts/compute-tree-geometry.py)\n"
            "-- Placement area, default slots, light points and topper anchor per tree design,\n"
            "-- derived from each illustration's transparency. Re-run the script after adding\n"
            "-- or replacing tree artwork.\n"
            "-- =============================================================================\n\n"
        )
        Path(args.sql).write_text(header + "\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
