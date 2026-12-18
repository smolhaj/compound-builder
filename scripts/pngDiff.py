#!/usr/bin/env python3
"""Pixel diff of two directories of images (mac-23): per file, max channel difference and the fraction of pixels that differ at all.
   With a third directory (a second run of the same build as A) the diff is also taken over the pixels where the two A runs agree exactly
   (animation and wall-clock noise is excluded), and the A-vs-A noise itself is reported.
   python3 scripts/pngDiff.py dirA dirB [dirA2] [--ext .png]"""
import sys, os
import numpy as np
from PIL import Image
args = [a for a in sys.argv[1:] if not a.startswith('--')]
ext = '.png'
if '--ext' in sys.argv: ext = sys.argv[sys.argv.index('--ext') + 1]; args = [a for a in args if a != ext]
a, b = args[0], args[1]
a2 = args[2] if len(args) > 2 else None
load = lambda d, f: np.asarray(Image.open(os.path.join(d, f)).convert('RGBA')).astype(int)
for f in sorted(x for x in os.listdir(a) if x.endswith(ext)):
    if not os.path.exists(os.path.join(b, f)): print(f, 'missing'); continue
    A, B = load(a, f), load(b, f)
    if A.shape != B.shape: print(f, 'size differs'); continue
    d = np.abs(A - B).max(axis=2)
    line = f'{f}  all pixels: maxChannelDiff {int(d.max())}, changed {100.0 * (d > 0).mean():.4f}% ({int((d > 0).sum())} of {d.size})'
    if a2 and os.path.exists(os.path.join(a2, f)):
        A2 = load(a2, f); n = np.abs(A - A2).max(axis=2)
        stable = n == 0
        ds = d[stable]
        line += f'\n    A-vs-A2 noise: max {int(n.max())}, changed {100.0 * (n > 0).mean():.4f}%; stable pixels {100.0 * stable.mean():.2f}%'
        line += f'\n    B vs A on stable pixels: maxChannelDiff {int(ds.max()) if ds.size else 0}, changed {100.0 * (ds > 0).mean() if ds.size else 0:.4f}% ({int((ds > 0).sum())} of {ds.size})'
    print(line)
