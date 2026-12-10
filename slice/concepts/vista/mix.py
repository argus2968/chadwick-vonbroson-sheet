# Key frame of the moment between: paint arriving over the ink drawing, carried by the petals.
import numpy as np, sys
from PIL import Image, ImageFilter
rng = np.random.default_rng(7)
P = Image.open('paint.png').convert('RGB'); I = Image.open('ink.png').convert('RGB').resize(P.size, Image.LANCZOS)
W, H = P.size; p = np.asarray(P).astype(np.float32) / 255; k = np.asarray(I).astype(np.float32) / 255
def fbm(w, h, octs=(6, 12, 24, 48, 96)):
    out = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in octs:
        a = rng.random((max(2, h * o // w + 2), o + 2)).astype(np.float32)
        out += amp * np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255; tot += amp; amp *= 0.55
    return out / tot
front = float(sys.argv[1]) if len(sys.argv) > 1 else 0.5
x = np.linspace(0, 1, W, dtype=np.float32)[None, :].repeat(H, 0); y = np.linspace(0, 1, H, dtype=np.float32)[:, None].repeat(W, 1)
n = fbm(W, H); n2 = fbm(W, H, (30, 60, 120, 240))
# the wind runs left to right and a little downhill: the paint follows it
field = x + (y - 0.45) * 0.10 + (n - 0.5) * 0.55 + (n2 - 0.5) * 0.10
mask = (field < front).astype(np.float32)
# petals ahead of the front carry paint with them: colour blooms around each one
pink = ((p[..., 0] > 0.78) & (p[..., 1] < 0.62) & (p[..., 2] > 0.35) & (p[..., 2] < 0.85)).astype(np.float32)
bl = np.asarray(Image.fromarray((pink * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(46))).astype(np.float32) / 255
reach = np.clip(1 - (x - front) / 0.34, 0, 1)
bloom = ((bl * 9.0 * reach + (n2 - 0.5) * 0.5) > 0.42).astype(np.float32) * (x >= front - 0.05)
mask = np.maximum(mask, bloom)
soft = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))).astype(np.float32) / 255
edge = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(7))).astype(np.float32) / 255
wet = np.clip(1 - np.abs(edge - 0.5) * 2, 0, 1) ** 2.2          # a band along the boundary
out = k * (1 - soft[..., None]) + p * soft[..., None]
# the wet edge: paint pooled darker just inside, and a pale halo of bare wet paper just outside
out = out * (1 - 0.30 * wet[..., None] * soft[..., None]) + np.array([1.0, 0.93, 0.80], np.float32) * (0.16 * wet[..., None] * (1 - soft[..., None]))
Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).resize((1920, int(1920 * H / W)), Image.LANCZOS).save(sys.argv[2] if len(sys.argv) > 2 else '3-between.jpg', quality=90)
print('ok', front)
