"""Make the two app-size logo pictures from the logo master (not part of the build).

    python3 docs/brand/make-app-logos.py docs/brand/seesong-logo.png \
        src/assets/brand/seesong-logo-light.png src/assets/brand/seesong-logo-dark.png

Needs Pillow and NumPy. With Pillow 13.0.0 and NumPy 2.5.3 it reproduces the committed files byte for byte.
"""
import sys

import numpy as np
from PIL import Image

MASTER, OUT_LIGHT, OUT_DARK = sys.argv[1:4]
MARGIN = 6                       # clear pixels kept round the artwork
SIZE = (320, 420)                # shown 76 to 120 px tall, so the file is at least twice that
WORDMARK_FROM_ROW = 1050         # in the master, the "SeeSong" wordmark is below this row and the mark above it
DARK_SEE, DARK_SONG = (239, 238, 255), (169, 156, 255)   # the app's dark text colour, and a lifted purple

master = np.array(Image.open(MASTER).convert('RGBA'))
ys, xs = np.nonzero(master[..., 3] > 0)
x0, x1, y0, y1 = xs.min() - MARGIN, xs.max() + MARGIN + 1, ys.min() - MARGIN, ys.max() + MARGIN + 1


def save(rgba, path):
    img = Image.fromarray(rgba[y0:y1, x0:x1]).resize(SIZE, Image.LANCZOS)
    # 256 colours keep each file near 16 KB (full colour is about 93 KB); no dithering, so the edges stay clean
    img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(path, optimize=True)


save(master, OUT_LIGHT)

# On a dark bar the navy "See" cannot be seen, so the wordmark's pixels take the app's own colours: "See" the text
# colour, and "Song" (the purple one, told apart by hue) a lighter purple. The mark is left as it is.
dark = master.copy()
word = np.zeros(master.shape[:2], bool)
word[WORDMARK_FROM_ROW:] = master[WORDMARK_FROM_ROW:, :, 3] > 0
purple = (master[..., 2].astype(int) - master[..., 0].astype(int)) > 60
dark[word & ~purple, :3] = DARK_SEE
dark[word & purple, :3] = DARK_SONG
save(dark, OUT_DARK)
