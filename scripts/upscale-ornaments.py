"""
Builds public/assets/ornaments-hd/ from the small sheet cut-outs in
public/assets/ornaments/: fills holes the dark-background keying left, trims
the dark rim, upscales 4x with Real-ESRGAN (x4plus, run in plain NumPy) and
gives baubles a smooth round edge.

Needs numpy, scipy and Pillow, and the model weights:
  curl -L -o /tmp/RealESRGAN_x4plus.pth \
    https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth
Usage: python3 scripts/upscale-ornaments.py /tmp/RealESRGAN_x4plus.pth
"""
import sys, os, numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from scipy.spatial import ConvexHull
from scipy.ndimage import distance_transform_edt, binary_fill_holes, binary_erosion, gaussian_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import esrgan_numpy as esrgan

esrgan.init(sys.argv[1])
ROOT = Path(__file__).resolve().parent.parent
SRC = f"{ROOT}/public/assets/ornaments/"; DST = f"{ROOT}/public/assets/ornaments-hd/"
os.makedirs(DST, exist_ok=True)
NO_FILL = {'snowflake-white.png', 'snowflake-gold.png'}
for f in sorted(os.listdir(SRC)):
    a = np.asarray(Image.open(SRC+f).convert('RGBA')).astype(np.float32)/255
    rgb, al = a[..., :3], a[..., 3].copy()
    solid = al > 0.5
    if f not in NO_FILL:
        filled = binary_fill_holes(solid)
        al[filled & ~solid] = 1.0; solid = filled
    if f.startswith('bauble-'):
        widths = solid.sum(1); cap_end = int(np.argmax(widths > 0.6*widths.max()))
        ys, xs = np.nonzero(solid[cap_end:]); pts = np.c_[xs, ys+cap_end]
        hull = pts[ConvexHull(pts).vertices]
        m = Image.new('L', solid.shape[::-1], 0); ImageDraw.Draw(m).polygon([tuple(p) for p in hull], fill=1)
        ball = np.asarray(m).astype(bool) & binary_erosion(np.asarray(m).astype(bool), iterations=1)
        al[ball & ~solid] = 1.0; solid = solid | ball
        S = 16; H0, W0 = solid.shape
        big = Image.new('L', (W0*S, H0*S), 0)
        hp = hull.astype(float) + 0.5
        A = np.c_[2*hp[:, 0], 2*hp[:, 1], np.ones(len(hp))]
        cx, cy, c = np.linalg.lstsq(A, (hp**2).sum(1), rcond=None)[0]
        d = np.hypot(hp[:, 0]-cx, hp[:, 1]-cy); r = np.percentile(d, 70)
        ImageDraw.Draw(big).ellipse([(cx-r)*S, (cy-r)*S, (cx+r)*S, (cy+r)*S], fill=255)
        hull_hr = np.asarray(big.resize((W0*4, H0*4), Image.LANCZOS)).astype(np.float32)/255
    else:
        hull_hr = None; cap_end = 0
    core = binary_erosion(solid, iterations=1)          # drop the dark keyed rim
    _, (iy, ix) = distance_transform_edt(~core, return_indices=True)
    rgb = np.where(core[..., None], rgb, rgb[iy, ix])   # rim takes the colour just inside it
    al = np.where(solid & ~core, np.maximum(al, 0.85), al)
    pad = 6
    o = esrgan.net(np.pad(rgb, ((pad,pad),(pad,pad),(0,0)), mode='edge'))[pad*4:-pad*4, pad*4:-pad*4]
    oa = esrgan.net(np.repeat(np.pad(al, pad)[..., None], 3, 2)).mean(2)[pad*4:-pad*4, pad*4:-pad*4]
    oa = gaussian_filter(oa, 0.8)
    t = np.clip((oa - 0.3) / 0.4, 0, 1); oa = t*t*(3-2*t)       # crisp but anti-aliased edge
    if hull_hr is not None:
        h = gaussian_filter(hull_hr, 0.6)
        cut = (cap_end+2)*4
        oa = np.where(np.arange(oa.shape[0])[:, None] < cut, np.maximum(oa, h), h)
    out = np.dstack([o, oa])
    Image.fromarray((out*255+0.5).clip(0,255).astype(np.uint8), 'RGBA').save(DST+f, optimize=True)
    print(f, out.shape[:2], flush=True)
