#!/usr/bin/env python3
"""Pixel diff of two directories of images (mac-23): per file, max channel difference and the fraction of pixels that differ at all.
   python3 scripts/pngDiff.py dirA dirB [ext]"""
import sys, os
import numpy as np
from PIL import Image
a, b = sys.argv[1], sys.argv[2]
ext = sys.argv[3] if len(sys.argv) > 3 else '.png'
for f in sorted(x for x in os.listdir(a) if x.endswith(ext)):
    pb = os.path.join(b, f)
    if not os.path.exists(pb): print(f, 'missing'); continue
    A = np.asarray(Image.open(os.path.join(a, f)).convert('RGBA')).astype(int); B = np.asarray(Image.open(pb).convert('RGBA')).astype(int)
    if A.shape != B.shape: print(f, 'size differs'); continue
    d = np.abs(A - B).max(axis=2)
    print(f, 'maxChannelDiff', int(d.max()), 'changedPixels %.4f%%' % (100.0 * (d > 0).mean()), '(%d of %d)' % (int((d > 0).sum()), d.size))
