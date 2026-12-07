"""Reads grimoire-px-boxes.json and the frames; prints text boxes under 4.5:1 against the
commonest pixel colour in the box (quantised to 8 levels per channel)."""
import json, os, re
from collections import Counter
from PIL import Image
d = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'docs', 'design', 'shots', 'm3', 'proof', 'brief-3-4')
data = json.load(open(os.path.join(d, 'grimoire-px-boxes.json'), encoding='utf8'))
def lum(c):
    f = lambda v: (v / 255) / 12.92 if v / 255 <= 0.03928 else ((v / 255 + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
for file, boxes in data.items():
    im = Image.open(os.path.join(d, file)).convert('RGB')
    fails, n = [], 0
    for b in boxes:
        m = re.findall(r'[\d.]+', b['color'])
        fg = tuple(int(float(v)) for v in m[:3])
        crop = im.crop((int(b['x']), int(b['y']), int(b['x'] + b['w']), int(b['y'] + b['h'])))
        cnt = Counter((p[0] // 32, p[1] // 32, p[2] // 32) for p in crop.getdata())
        q = cnt.most_common(1)[0][0]
        px = [p for p in crop.getdata() if (p[0] // 32, p[1] // 32, p[2] // 32) == q]
        bg = tuple(sum(p[i] for p in px) // len(px) for i in range(3))
        hi, lo = sorted([lum(fg), lum(bg)], reverse=True)
        r = (hi + 0.05) / (lo + 0.05)
        n += 1
        if r < 4.5: fails.append(f"  {r:.2f}:1 .{b['cls']} \"{b['text']}\" {b['fs']}px fg{fg} bg{bg}")
    print(f'{file}: {n} boxes, {len(fails)} under 4.5:1')
    seen = set()
    for f in fails:
        k = f.split('"')[1]
        if k in seen: continue
        seen.add(k); print(f)
