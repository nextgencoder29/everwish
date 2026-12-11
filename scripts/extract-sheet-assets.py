"""
INTERIM asset extraction from the owner's "Complete Asset Pack" overview sheet
(docs/design-intake/batch-01/asset-pack-overview.jpg).

The sheet is the only artwork delivered so far. This script crops each item into the
exact paths the database catalog uses, so the app shows the owner's real artwork now.
When the original PNG/SVG/JPG files arrive, they simply overwrite these outputs.

Usage: python3 -I scripts/extract-sheet-assets.py
"""
from pathlib import Path
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent
SHEET = ROOT / "docs/design-intake/batch-01/asset-pack-overview.jpg"
OUT = ROOT / "public/assets"
im = Image.open(SHEET).convert("RGB")


def bbox_of_content(box, threshold):
    """Tight bounding box of pixels brighter than `threshold` inside `box`."""
    region = im.crop(box)
    mx = region.split()
    bright = ImageChops.lighter(ImageChops.lighter(mx[0], mx[1]), mx[2]).point(lambda v: 255 if v > threshold else 0)
    bb = bright.getbbox()
    if not bb:
        raise ValueError(f"no content in {box}")
    x0, y0 = box[0], box[1]
    return (x0 + bb[0], y0 + bb[1], x0 + bb[2], y0 + bb[3])


def cutout(box, threshold=40, pad=3, soft=(20, 70)):
    """Crop to content and key the dark sheet background to transparency."""
    l, t, r, b = bbox_of_content(box, threshold)
    crop = im.crop((max(l - pad, 0), max(t - pad, 0), r + pad, b + pad)).convert("RGBA")
    lo, hi = soft
    px = crop.load()
    for y in range(crop.height):
        for x in range(crop.width):
            rr, gg, bb_, _ = px[x, y]
            m = max(rr, gg, bb_)
            a = 0 if m <= lo else 255 if m >= hi else int((m - lo) * 255 / (hi - lo))
            px[x, y] = (rr, gg, bb_, a)
    return crop


def save(img, rel):
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)
    return path


# ── Trees: 5 × 3 grid, artwork sits above each label ────────────────────────────
tree_ids = [
    ["classic-pine", "snowy-pine", "lavender-glow", "cherry-blossom", "peppermint"],
    ["golden-luxe", "velvet-red", "emerald-frost", "aurora-blue", "pastel-dream"],
    ["copper-glow", "starlit-white", "mint-evergreen", "sakura-pink", "royal-blue"],
]
tree_cols = [(28, 136), (138, 246), (246, 352), (352, 458), (458, 562)]
tree_rows = [(106, 204), (221, 306), (325, 404)]  # start below the label of the row above
for r, ids in enumerate(tree_ids):
    for c, tid in enumerate(ids):
        (x0, x1), (y0, y1) = tree_cols[c], tree_rows[r]
        save(cutout((x0, y0, x1, y1)), f"trees/{tid}.png")

# ── Themed variations: 4 × 2 ────────────────────────────────────────────────────
var_ids = [["classic-simple", "elegant", "luxury-gold", "romantic-pink"],
           ["ice-crystal", "candy-festive", "vintage-red", "rainbow-glow"]]
var_cols = [(598, 720), (720, 834), (837, 948), (956, 1092)]
var_rows = [(106, 242), (258, 392)]
for r, ids in enumerate(var_ids):
    for c, vid in enumerate(ids):
        (x0, x1), (y0, y1) = var_cols[c], var_rows[r]
        save(cutout((x0, y0, x1, y1)), f"variations/{vid}.png")

# ── Ornaments: 6 × 4 tiles ──────────────────────────────────────────────────────
orn_ids = [
    ["bauble-red", "bauble-gold", "bauble-silver", "bauble-rose-gold", "bauble-blue", "bauble-green"],
    ["bauble-frosted", "bauble-blush", "bauble-candy-swirl", "bauble-ruby", "bauble-amber", "bauble-pink"],
    ["snowflake-white", "snowflake-gold", "star-gold", "star-silver", "heart", "bell"],
    ["pinecone", "gift-red", "gift-white", "candy-cane", "stocking", "gingerbread"],
]
orn_cols = [(1124, 1190), (1191, 1257), (1258, 1324), (1325, 1391), (1392, 1458), (1459, 1525)]
orn_rows = [(114, 180), (180, 244), (244, 308), (308, 378)]
for r, ids in enumerate(orn_ids):
    for c, oid in enumerate(ids):
        (x0, x1), (y0, y1) = orn_cols[c], orn_rows[r]
        save(cutout((x0 + 3, y0 + 3, x1 - 3, y1 - 3), threshold=55, soft=(22, 58)), f"ornaments/{oid}.png")

# ── Backgrounds: 4 × 2 photos (opaque) ──────────────────────────────────────────
bg_ids = [["snowy-cabin-night", "snowy-forest", "mountain-night", "aurora-sky"],
          ["cozy-fireplace", "winter-village", "frosty-lake", "starry-forest"]]
bg_cols = [(16, 160), (163, 303), (306, 444), (448, 580)]
bg_rows = [(484, 574), (602, 696)]
for r, ids in enumerate(bg_ids):
    for c, bid in enumerate(ids):
        (x0, x1), (y0, y1) = bg_cols[c], bg_rows[r]
        l, t, rr, b = bbox_of_content((x0, y0, x1, y1), 25)
        photo = im.crop((l + 3, t + 3, rr - 3, b - 3))  # inset past the rounded corners
        save(photo, f"backgrounds/{bid}.jpg")

# ── Wish cards: the corner ornament of each card (the paper itself is drawn in CSS) ──
def paper_cutout(box, paper=(240, 240, 234), lo=14, hi=60):
    """Crop a corner ornament off the cream card paper, keying the paper to transparency."""
    crop = im.crop(box).convert("RGBA")
    px = crop.load()
    for y in range(crop.height):
        for x in range(crop.width):
            r, g, b, _ = px[x, y]
            d = max(abs(r - paper[0]), abs(g - paper[1]), abs(b - paper[2]))
            a = 0 if d <= lo else 255 if d >= hi else int((d - lo) * 255 / (hi - lo))
            if max(r, g, b) < 75 and max(r, g, b) - min(r, g, b) < 22:  # dark sheet outside the rounded corner
                a = 0
            px[x, y] = (r, g, b, a)
    return crop.crop(crop.getbbox())


for cid, box in {
    "holly": (1128, 482, 1162, 503),
    "snowflake": (1312, 482, 1340, 506),
    "cherry-blossom": (1473, 482, 1521, 528),
}.items():
    save(paper_cutout(box), f"wish-cards/{cid}.png")

# ── Logo ────────────────────────────────────────────────────────────────────────
save(cutout((40, 788, 225, 915), threshold=50), "brand/logo-lockup.png")
save(cutout((232, 788, 355, 870), threshold=50), "brand/logo-compact.png")
save(cutout((170, 5, 445, 62), threshold=60, soft=(30, 90)), "brand/logo-horizontal.png")
save(im.crop(bbox_of_content((232, 890, 312, 972), 40)), "brand/app-icon-dark.png")
save(im.crop(bbox_of_content((322, 890, 404, 972), 40)), "brand/app-icon-light.png")

print("done")
