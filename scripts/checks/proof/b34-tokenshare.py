"""Proof, BRIEF-M3 section 3: share of a frame owned by each territory, by nearest territory token
colour of that theme (tokens read from the page by b34-colour.mjs into colour-report.json).
A pixel counts for a territory when it is within DIST (RGB distance) of one of that territory's
ink / hot / lit tokens and nearer to it than to the theme's paper and charcoal.
Usage: python scripts/checks/proof/b34-tokenshare.py [crop x0,y0,x1,y1]"""
import json, sys, os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__))
d = os.path.join(here, '..', '..', '..', 'docs', 'design', 'shots', 'm3', 'proof', 'brief-3-4')
rep = json.load(open(os.path.join(d, 'colour-report.json'), encoding='utf8'))
DIST = 48
hexc = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
names = {'offence': 'vermilion/crimson', 'defence': 'cobalt', 'signal': 'ochre/brass', 'heal': 'emerald', 'arcane': 'amethyst'}
for theme, r in rep.items():
    toks = [(k.split('-')[0], hexc(v)) for k, v in r['tokens'].items() if v.startswith('#')]
    neutral = {'paper': [(239, 229, 207), (25, 23, 21), (247, 239, 220)], 'dark': [(28, 26, 23), (243, 234, 214), (12, 11, 10)], 'grimoire': [(234, 220, 185), (36, 23, 16), (244, 232, 201)]}[theme]
    for frame in sys.argv[1:] or [f'{theme}-1280-rest.png']:
        fn = frame if os.path.isabs(frame) else os.path.join(d, frame.replace('THEME', theme))
        im = Image.open(fn).convert('RGB')
        im = im.resize((im.width // 2, im.height // 2), Image.NEAREST)
        n = im.width * im.height
        cnt = {k: 0 for k in names}
        for p in im.getdata():
            best, bd = None, 1e9
            for t, c in toks:
                dd = sum((a - b) ** 2 for a, b in zip(p, c))
                if dd < bd: best, bd = t, dd
            if bd > DIST * DIST: continue
            if min(sum((a - b) ** 2 for a, b in zip(p, c)) for c in neutral) < bd: continue
            cnt[best] += 1
        print(f'{theme:9s} {os.path.basename(fn):28s} ' + '  '.join(f'{names[k]} {100 * v / n:4.1f}%' for k, v in cnt.items()))
