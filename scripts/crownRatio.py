"""
Shaded-to-lit luminance ratio of crown faces from rendered frames (conifer-24).
python3 scripts/crownRatio.py <dir> <tag> [boxes.json]
Each frame has hand-picked boxes around crown clusters (x0,y0,x1,y1). Inside a box only foliage pixels count
(green-dominant, not sky, not trunk); shaded = 8th percentile of their luminance, lit = 92nd; ratio = shaded / lit.
contrast = lit - shaded in sRGB luma (0..255): the facet readability. Also the mean of the box.
"""
import sys, json
import numpy as np
from PIL import Image
d, tag = sys.argv[1], sys.argv[2]
boxes = json.load(open(sys.argv[3] if len(sys.argv) > 3 else __file__.replace('crownRatio.py', 'crownBoxes.json')))
def lin(c): c = c / 255.0; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
rows = []
for frame, bl in boxes.items():
    im = np.asarray(Image.open(f'{d}/crown-{tag}-{frame}.jpg').convert('RGB')).astype(float)
    for kind, (x0, y0, x1, y1) in bl:
        c = im[y0:y1, x0:x1].reshape(-1, 3)
        r, g, b = c[:, 0], c[:, 1], c[:, 2]
        m = ((g > r * 1.02) & (g > b * 1.15) & (g > 12)) if kind == "broad" else ((b < g * 1.3) & (g > 6))
        if m.sum() < 200: rows.append((frame, kind, None)); continue
        c = c[m]
        L = (0.2126 * lin(c[:, 0]) + 0.7152 * lin(c[:, 1]) + 0.0722 * lin(c[:, 2]))
        lo, hi = np.percentile(L, 8), np.percentile(L, 92)
        s = lambda v: 255 * (12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)
        rows.append((frame, kind, (lo, hi, lo / hi, s(hi) - s(lo), int(m.sum()))))
print(f'{"frame":16}{"kind":8}{"shaded":>8}{"lit":>8}{"ratio":>7}{"contrast":>9}{"px":>7}')
rs = {'broad': [], 'conifer': []}
for f, k, v in rows:
    if v is None: print(f'{f:16}{k:8}  (too few foliage pixels)'); continue
    print(f'{f:16}{k:8}{v[0]:8.4f}{v[1]:8.4f}{v[2]:7.2f}{v[3]:9.1f}{v[4]:7d}'); rs[k].append(v)
for k, v in rs.items():
    if v: print(f'MEAN {k}: ratio {np.mean([x[2] for x in v]):.2f}  contrast {np.mean([x[3] for x in v]):.1f}  n={len(v)}')
