#!/usr/bin/env python3
"""Three runs of the base build (b1, b2, b3) and one of the branch (x), per frame (mac-23): the branch counts as unchanged when it differs from b1 on the pixels
where b1 and b2 agree no more than a third base run (b3) does.
   python3 scripts/pngDiff3.py b1 b2 b3 x [--ext .png]"""
import sys, os
import numpy as np
from PIL import Image
args = [a for a in sys.argv[1:] if not a.startswith('--')]
ext = '.png'
if '--ext' in sys.argv: ext = sys.argv[sys.argv.index('--ext') + 1]; args = [a for a in args if a != ext]
b1, b2, b3, x = args[:4]
load = lambda d, f: np.asarray(Image.open(os.path.join(d, f)).convert('RGB')).astype(int)
for f in sorted(n for n in os.listdir(b1) if n.endswith(ext)):
    A, A2, A3, X = (load(d, f) for d in (b1, b2, b3, x))
    stable = np.abs(A - A2).max(axis=2) == 0
    dX = np.abs(A - X).max(axis=2); d3 = np.abs(A - A3).max(axis=2)
    n = stable.sum()
    r = lambda d: 100.0 * (d[stable] > 0).sum() / n
    big = lambda d: int((d[stable] > 2).sum())
    print(f'{f}: pixels where base runs 1 and 2 agree: {100.0 * stable.mean():.1f}%')
    print(f'    base3 vs base1 there: changed {r(d3):.3f}%, max {int(d3[stable].max())}, pixels over 2 levels {big(d3)}')
    print(f'    branch vs base1 there: changed {r(dX):.3f}%, max {int(dX[stable].max())}, pixels over 2 levels {big(dX)}')
    print(f'    whole frame: base2 vs base1 changed {100.0 * (np.abs(A - A2).max(axis=2) > 0).mean():.2f}% max {int(np.abs(A - A2).max())}; base3 vs base1 {100.0 * (d3 > 0).mean():.2f}% max {int(d3.max())}; branch vs base1 {100.0 * (dX > 0).mean():.2f}% max {int(dX.max())}')
