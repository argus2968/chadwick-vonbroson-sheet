"""Share of a frame's pixels printed in each of the five inks (saturated pixels binned by hue),
the method of docs/design/COLOR.md "Measured area". Usage: python scripts/checks/inkshare.py a.png [b.png ...]
Optional crop: a.png@0,0,1280,1300 (x0,y0,x1,y1). Prints one line per frame."""
import colorsys, sys
from PIL import Image

# hue centres (degrees) of the paper inks; a pixel counts when saturated and not too dark
INKS = [('vermilion', 11, 14), ('ochre', 41, 12), ('emerald', 160, 22), ('cobalt', 224, 18), ('amethyst', 280, 22)]

def share(path):
    box = None
    if '@' in path:
        path, b = path.split('@')
        box = tuple(int(v) for v in b.split(','))
    im = Image.open(path).convert('RGB')
    if box: im = im.crop(box)
    im = im.resize((im.width // 2, im.height // 2))
    n = im.width * im.height
    counts = {k: 0 for k, _, _ in INKS}
    dark = 0
    for r, g, b in im.getdata():
        h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if v < 0.22: dark += 1
        if s < 0.42 or v < 0.28: continue
        hd = h * 360
        for k, c, w in INKS:
            d = min(abs(hd - c), 360 - abs(hd - c))
            if d <= w:
                counts[k] += 1
                break
    return {k: 100 * v / n for k, v in counts.items()}, 100 * dark / n

for p in sys.argv[1:]:
    s, d = share(p)
    print(__import__('os').path.basename(p), ' '.join(f'{k} {v:.1f}%' for k, v in s.items()), f'| charcoal {d:.1f}%')
