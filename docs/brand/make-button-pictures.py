"""Make the app's pictures from the eight the owner supplied on 28 December 2026 (not part of the build).

    python3 docs/brand/make-button-pictures.py <folder of the supplied files> src

Reads 1000103347.png to 1000103354.png from the first folder, under the names they were supplied with, and writes
the eight pictures below under the second. Needs Pillow and NumPy. With Pillow 13.0.0 and NumPy 2.5.3 it reproduces
the committed files byte for byte. The supplied files (2048 px square, about 4 MB each, 34 MB in all) are the
owner's and are not in the repository; their SHA-256 are here, and the script stops if a file is not the one it was
written for. A file that is not in the folder is passed over and said, and its picture is left as it is: so one of the
eight can be changed with the new file alone, put there under the old one's name with its SHA-256 written here.

They are of two kinds, and each is cut for where it stands:

- A LOGO: a white rounded square with a dark outline over four colour blocks, as the Rhythm, Pitch and Notation logos
  are (make-hub-icons.py). The frame alone is kept, its corners clear, 560 px square and held to 256 colours, as
  those three are, so the six are one set. What little of a shadow the supplied file has round the frame is cleared.
- A TILE: a drawing on a lavender rounded square, which is the app's own picture tile. The app draws that tile
  itself, and changes its colour as it is pointed at, pressed and switched off, so the drawing is lifted off its
  ground: every pixel of the ground is clear, those along the drawing's outline are as clear as they are ground, and
  the rest are as supplied. The drawing is then set in the middle of a square with a little room round it, 256 px,
  so that each is as large in its tile as the app's other pictures are in theirs.

Nothing is redrawn. The script stops, rather than give a picture that is not what was supplied, where a ground is not
one even colour, a drawing touches its frame, or a cut does not come out as these did.
"""
import hashlib
import os
import sys

import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1:3]
LOGO, TILE = 560, 256
PICTURES = {
    # supplied file: (its SHA-256, what it is, where it goes)
    '1000103347': ('3aeed562d177836791e6dffb5fb921ad0bf3412b69be8a4f58e8a7d63e906444', 'logo', 'hub/icons/ensemble.png'),
    '1000103348': ('3136a745c15f40d8858d9417a98c37c2ca37e2d3bbed2b7e399f846c8c28f01c', 'logo', 'hub/icons/practise.png'),
    '1000103349': ('d2fc5ac86b86c5defd19359003c24fc3d4f9164d2306214d0424fcd9354e35b5', 'logo', 'hub/icons/video.png'),
    '1000103350': ('08a5fdde8bfe55e3127b6285f514104a2aefdb0e2d936b174c9d00c397ddf36d', 'tile', 'ensemble/pictures/everyone.png'),
    '1000103351': ('1fcf1abb04a24456f52544d30daa30c7afe1b958b6a3c7873f68eaafad3eabf4', 'tile', 'ensemble/pictures/tempo.png'),
    '1000103352': ('e294889e2598f87ff8a9fa61ef3ebdeb2e4fb8fd4ec0000e44d126fa47ba1bed', 'tile', 'ensemble/pictures/beats.png'),
    '1000103353': ('38df8211a86be2a5ba8b637c7798ba42583c85b634f0fd2121c5aec013563751', 'tile', 'ensemble/pictures/settings.png'),
    '1000103354': ('2656b81f08ddb074f235f1bd6e088287079aaad5308a7db051f729773ce945f1', 'tile', 'ensemble/pictures/repeat.png'),
}
SHADOW = 32        # alpha below this is what is left of the supplied file's shadow
EVEN = 10          # how far a channel of the ground may be from the ground's own colour and still be ground
EDGE = 7           # pixels from the ground within which a pixel can be a mixture of it and the outline
FRAME = 552 / 560  # how much of its square a logo's frame fills: as much as the first three logos' do
ROOM = 57 / 64     # how much of its square a drawing fills, along its longer side: the app's other pictures fill about as much


def grow(mask, steps):
    """The pixels within `steps` of `mask`, up, down and across."""
    for _ in range(steps):
        grown = mask.copy()
        grown[1:, :] |= mask[:-1, :]
        grown[:-1, :] |= mask[1:, :]
        grown[:, 1:] |= mask[:, :-1]
        grown[:, :-1] |= mask[:, 1:]
        mask = grown
    return mask


def outside(clear):
    """The clear pixels reached from the picture's edge: everything outside its frame."""
    reached = np.zeros_like(clear)
    reached[0, :], reached[-1, :], reached[:, 0], reached[:, -1] = clear[0, :], clear[-1, :], clear[:, 0], clear[:, -1]
    while True:
        grown = grow(reached, 1) & clear
        if (grown == reached).all():
            return reached
        reached = grown


def box_of(mask):
    ys, xs = np.nonzero(mask)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def in_a_square(rgba, side):
    """The picture in the middle of a clear square of `side` pixels."""
    h, w = rgba.shape[:2]
    square = np.zeros((side, side, 4), dtype=rgba.dtype)
    top, left = (side - h) // 2, (side - w) // 2
    square[top:top + h, left:left + w] = rgba
    return square


def logo(rgba, name):
    alpha = rgba[..., 3]
    x0, y0, x1, y1 = box_of(alpha >= SHADOW)
    cut = rgba[y0:y1, x0:x1].copy()
    a = cut[..., 3]
    a[a < SHADOW] = 0
    # Inside the frame everything is there: a pixel or two of the supplied file is a shade off full.
    a[~grow(outside(a < 200), 3)] = 255
    square = in_a_square(cut, int(round(max(cut.shape[:2]) / FRAME)))
    a = square[..., 3]
    share = 1 - np.count_nonzero(a) / a.size
    assert abs((x1 - x0) - (y1 - y0)) <= 8, f'{name}: its frame is not square: {x1 - x0} x {y1 - y0}'
    assert not (a[0, 0] or a[0, -1] or a[-1, 0] or a[-1, -1]), f'{name}: a corner of the cut is not clear'
    assert 0.03 < share < 0.07, f'{name}: {share:.1%} of the cut is clear; these pictures give about 4.6%'
    # The frame is round at its corners: this far in, on the diagonal, is outside it, and nothing is there.
    in_ = a.shape[0] // 32
    assert not (a[:in_, :in_].any() or a[:in_, -in_:].any() or a[-in_:, :in_].any() or a[-in_:, -in_:].any()), f'{name}: something is left outside a corner'
    edge = square[a.shape[0] // 2, (a.shape[0] - cut.shape[1]) // 2 + 6, :3]
    assert edge.max() < 60, f'{name}: its edge is not the dark outline: {edge}'
    return square, LOGO


def tile(rgba, name):
    alpha = rgba[..., 3]
    x0, y0, x1, y1 = box_of(alpha >= 128)
    card = rgba[y0:y1, x0:x1].astype(np.float32)
    there = card[..., 3] >= 250
    rgb = card[..., :3]
    # The ground: one colour, taken where every one of these cards has nothing drawn, a tenth of the way in at mid-height.
    side = card.shape[0]
    patch = rgb[side // 2 - 40:side // 2 + 40, side // 30:side // 15].reshape(-1, 3)
    ground = np.median(patch, axis=0)
    assert patch.std(axis=0).max() < 3, f'{name}: its ground is not one even colour'
    is_ground = (np.abs(rgb - ground).max(axis=2) <= EVEN) & there
    dark = np.median(rgb[there & (rgb.max(axis=2) < 60)], axis=0)
    # Along the outline: how much of each pixel is outline, from where its colour lies between the ground's and the outline's.
    line = ground - dark
    part = ((ground - rgb) @ line) / (line @ line)
    off = np.abs((ground - rgb) - part[..., None] * line).max(axis=2)
    near = grow(is_ground, EDGE) & ~is_ground & there
    mixed = near & (off < 26) & (part < 0.985)
    out_a = np.where(there, 1.0, 0.0)
    out_a[is_ground] = 0
    out_a[mixed] = np.clip(part[mixed], 0, 1)
    out_rgb = rgb.copy()
    out_rgb[mixed] = dark
    # The card's own rounded edge is ground too: what is left of it past the ground is no part of the drawing.
    rim = grow(~there, 14)
    assert not (rim & (out_a > 0) & (rgb.max(axis=2) < 90)).any(), f'{name}: the drawing touches the edge of its card'
    out_a[rim] = 0
    x0, y0, x1, y1 = box_of(out_a > 0.5)
    w, h = x1 - x0, y1 - y0
    pad = 4
    drawing = np.dstack([out_rgb, out_a * 255])[y0 - pad:y1 + pad, x0 - pad:x1 + pad]
    square = in_a_square(np.rint(drawing).astype(np.uint8), int(round(max(w, h) / ROOM)))
    a = square[..., 3]
    assert not a[0].any() and not a[-1].any() and not a[:, 0].any() and not a[:, -1].any(), f'{name}: the drawing runs off its square'
    # Nothing lavender is left: no pixel that is there is the ground's colour.
    left = (np.abs(square[..., :3].astype(np.float32) - ground).max(axis=2) <= EVEN) & (a > 128)
    assert left.sum() == 0, f'{name}: {left.sum()} pixels of the ground are left'
    return square, TILE


assert any(os.path.exists(f'{SRC}/{supplied}.png') for supplied in PICTURES), f'none of the eight supplied files is in {SRC}'
for supplied, (sha, kind, where) in PICTURES.items():
    file = f'{SRC}/{supplied}.png'
    if not os.path.exists(file):
        print(f'{supplied}: not in {SRC}, so {where} is left as it is')
        continue
    data = open(file, 'rb').read()
    assert hashlib.sha256(data).hexdigest() == sha, f'{file} is not the file this script was written for'
    rgba = np.array(Image.open(file).convert('RGBA'))
    square, size = logo(rgba, supplied) if kind == 'logo' else tile(rgba, supplied)
    # (Pillow weighs each pixel's colour by how much of it is there, so no colour of a clear pixel is mixed in.)
    img = Image.fromarray(square).resize((size, size), Image.LANCZOS)
    os.makedirs(os.path.dirname(f'{OUT}/{where}'), exist_ok=True)
    # 256 colours keep the file small; no dithering, so the edges stay clean
    img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(f'{OUT}/{where}', optimize=True)
    print(f'{supplied} ({kind}) -> {OUT}/{where}, {os.path.getsize(f"{OUT}/{where}")} bytes')
