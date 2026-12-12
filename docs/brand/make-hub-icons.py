"""Make the start menu's three area pictures from the pictures the owner supplied (not part of the build).

    python3 docs/brand/make-hub-icons.py docs/brand/start-menu-pictures src/hub/icons

Reads rhythm.jpg, pitch.jpg and notation.jpg from the first folder and writes rhythm.png, pitch.png and
notation.png to the second. Needs Pillow and NumPy. With Pillow 13.0.0 and NumPy 2.5.3 it reproduces the
committed files byte for byte.

Each supplied picture is the logo's own frame (a white rounded square with a dark outline over four colour
blocks) holding the area's drawing, on a lavender plate, with the area's name written beneath. The start menu
shows the frame alone, as it shows the See Song mark: the plate and the name are left out (the card writes its
own word, in text), the corners outside the frame are made clear so that the card's colour shows there, and the
picture is scaled to 560 px square and held to 256 colours. It is shown up to about 220 px wide (inside a card
up to about 265 px), so the file is more than twice that.

The cut follows the frame's outline, found from the picture itself. The script stops, rather than cut through
artwork, if the pictures are not laid out as these three are (a frame above a clear gap above the name, the same
frame in all three), and if a cut does not come out as these did: the four corners clear, the middle of the frame
untouched, and about 5% of the picture clear.
"""
import sys

import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1:3]
NAMES = ('rhythm', 'pitch', 'notation')
SIZE = 560
OUTLINE = 90       # luminance below this is the frame's dark outline (it is about 31; the lavender plate is about 208)
OPEN = 120         # luminance from this up is plate or paper, which the outside of the frame is made of
MARGIN = 6         # pixels of plate kept round the frame before the plate is cleared
FRINGE = 3         # pixels of the outline's anti-aliased edge cleared with the plate, so no plate colour is left on it


def rows_of_runs(mask, gap):
    """The runs of rows holding any True, merging runs closer than `gap` rows."""
    rows = np.nonzero(mask.any(axis=1))[0]
    assert len(rows), 'no dark outline found: the frame is not drawn in dark ink as in the pictures supplied'
    runs, start, prev = [], rows[0], rows[0]
    for r in rows[1:]:
        if r - prev > gap:
            runs.append((start, prev))
            start = r
        prev = r
    runs.append((start, prev))
    return runs


def outside_of_frame(open_px):
    """The pixels reached from the edge of the cut through plate or paper: everything outside the outline."""
    reached = np.zeros_like(open_px)
    reached[0, :], reached[-1, :], reached[:, 0], reached[:, -1] = open_px[0, :], open_px[-1, :], open_px[:, 0], open_px[:, -1]
    while True:
        grown = reached.copy()
        grown[1:, :] |= reached[:-1, :]
        grown[:-1, :] |= reached[1:, :]
        grown[:, 1:] |= reached[:, :-1]
        grown[:, :-1] |= reached[:, 1:]
        grown &= open_px
        if (grown == reached).all():
            return reached
        reached = grown


def grow(mask, steps):
    for _ in range(steps):
        grown = mask.copy()
        grown[1:, :] |= mask[:-1, :]
        grown[:-1, :] |= mask[1:, :]
        grown[:, 1:] |= mask[:, :-1]
        grown[:, :-1] |= mask[:, 1:]
        mask = grown
    return mask


frames = {}
for name in NAMES:
    rgb = np.array(Image.open(f'{SRC}/{name}.jpg').convert('RGB')).astype(np.float32)
    lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    runs = rows_of_runs(lum < OUTLINE, gap=40)
    assert len(runs) == 2, f'{name}: expected the frame and then the name, found {len(runs)} separate pieces of artwork'
    y0, y1 = runs[0]
    assert runs[1][0] - y1 > 150, f'{name}: the name is too close below the frame to cut between them'
    xs = np.nonzero((lum[y0:y1 + 1] < OUTLINE).any(axis=0))[0]
    x0, x1 = xs.min(), xs.max()
    frames[name] = (x0, x1, y0, y1)
    assert y0 >= MARGIN and x0 >= MARGIN and x1 + MARGIN < rgb.shape[1], f'{name}: no room round the frame'

# The same frame in all three, to within a few pixels, so the three pictures line up as one set.
reference = frames[NAMES[0]]
for name in NAMES:
    assert all(abs(a - b) <= 4 for a, b in zip(frames[name], reference)), f'{name}: its frame differs from the others: {frames[name]} against {reference}'

for name in NAMES:
    x0, x1, y0, y1 = frames[name]
    rgb = np.array(Image.open(f'{SRC}/{name}.jpg').convert('RGB'))
    lum = rgb.astype(np.float32) @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    cut_rgb = rgb[y0 - MARGIN:y1 + 1 + MARGIN, x0 - MARGIN:x1 + 1 + MARGIN]
    cut_lum = lum[y0 - MARGIN:y1 + 1 + MARGIN, x0 - MARGIN:x1 + 1 + MARGIN]
    clear = grow(outside_of_frame(cut_lum >= OPEN), FRINGE)
    rgba = np.dstack([cut_rgb, np.where(clear, 0, 255).astype(np.uint8)])
    # The frame is a little wider than it is tall; clear padding makes the picture square without squeezing it.
    h, w = rgba.shape[:2]
    side = max(h, w)
    square = np.zeros((side, side, 4), dtype=np.uint8)
    top, left = (side - h) // 2, (side - w) // 2
    square[top:top + h, left:left + w] = rgba
    # The cut must come out as these three did, or the flood fill has leaked or stopped short (for a picture whose
    # plate is darker or whose outline is lighter than these): the corners clear, the middle untouched, 3 to 9% clear.
    alpha = square[..., 3]
    middle = alpha[side // 2 - 180:side // 2 + 180, side // 2 - 180:side // 2 + 180]
    clear_share = 1 - np.count_nonzero(alpha) / alpha.size
    assert not (alpha[0, 0] or alpha[0, -1] or alpha[-1, 0] or alpha[-1, -1]), f'{name}: a corner of the cut is not clear'
    assert (middle == 255).all(), f'{name}: the middle of the cut is not fully opaque'
    assert 0.03 < clear_share < 0.09, f'{name}: {clear_share:.1%} of the cut is clear; these pictures give about 5.6%'
    img = Image.fromarray(square).resize((SIZE, SIZE), Image.LANCZOS)
    # 256 colours keep the file small; no dithering, so the edges stay clean
    img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(f'{OUT}/{name}.png', optimize=True)
    print(f'{name}: frame {x0}..{x1} x {y0}..{y1} -> {OUT}/{name}.png')
