"""Make the start menu's See Song picture from the logo master (not part of the build).

    python3 docs/brand/make-hub-mark.py docs/brand/seesong-logo.png src/hub/seesong-mark.png

Needs Pillow and NumPy. With Pillow 13.0.0 and NumPy 2.5.3 it reproduces the committed file byte for byte.

The picture is the logo's mark alone (the eyes and quavers in their framed square, without the "SeeSong"
wordmark), cut to its artwork, scaled to 560 px square and held to 256 colours, as make-app-logos.py does
for the app bar. It is shown up to about 220 px wide (inside a card up to about 265 px), so the file is more than twice that.
"""
import sys

import numpy as np
from PIL import Image

MASTER, OUT = sys.argv[1:3]
WORDMARK_FROM_ROW = 1050   # in the master the "SeeSong" wordmark is below this row and the mark above it (as in make-app-logos.py)
SIZE = 560

master = np.array(Image.open(MASTER).convert('RGBA'))
# The cut must fall in the clear gap between the mark and the wordmark, or a new master would be cut through its artwork.
assert not (master[WORDMARK_FROM_ROW - 8:WORDMARK_FROM_ROW + 8, :, 3] > 0).any(), 'the mark and the wordmark are not separated at WORDMARK_FROM_ROW'
mark = master[:WORDMARK_FROM_ROW]
ys, xs = np.nonzero(mark[..., 3] > 0)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
assert x1 - x0 == y1 - y0, 'the mark is a square'
img = Image.fromarray(mark[y0:y1, x0:x1]).resize((SIZE, SIZE), Image.LANCZOS)
# 256 colours keep the file small; no dithering, so the edges stay clean
img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(OUT, optimize=True)
