"""Make the Rhythm cards' pictures for the app from the cards the owner supplied (not part of the build).

    python3 docs/brand/make-card-art.py docs/brand/rhythm-cards src/teach/cards

Reads beet.jpg, cherry.jpg, pineapple.jpg, avocado.jpg and shh.jpg from the first folder and writes the same names
to the second. Needs Pillow. With Pillow 13.0.0 it reproduces the committed files byte for byte.

Each supplied card is a 2048 px square: a white rounded frame holding the character, its note shape and its
syllables, on a lavender plate. The app draws the whole card, so nothing is cut away (the word is part of what a
child learns from); the card is only scaled down to 1024 px square. That is about what the biggest draws need: at
720p the Conveyor draws the active card about 480 px wide and the Spotlight about 650, and a 1080p export draws them
about 730 and 990, so a 1024 px copy is never stretched by more than a few per cent (a 640 px copy was a little soft
in the 1080p Spotlight). The picture is saved as JPEG at quality 88 with full-resolution colour (no chroma
subsampling, so the purple syllables stay crisp against white).

The supplied files carry signed content credentials, an EXIF block and an XMP packet. The scaled copies carry none
of them: Pillow writes only what it is given, and this script checks that nothing but the picture's own segments
came out. The credentials stay in the originals, which are kept exactly as supplied.

The script stops, rather than write a wrong picture, if a card is not a 2048 px square in RGB.
"""
import struct
import sys

from PIL import Image

SRC, OUT = sys.argv[1:3]
NAMES = ('beet', 'cherry', 'pineapple', 'avocado', 'shh')
SIDE = 2048
SIZE = 1024
QUALITY = 88
# The segments a JPEG with only its picture has: start, JFIF header, tables, frame, scan. Nothing else is metadata.
PICTURE_ONLY = {0xD8, 0xE0, 0xDB, 0xC0, 0xC4, 0xDA, 0xD9}


def segments(path):
    """The marker of each segment before the scan data, in order."""
    data = open(path, 'rb').read()
    assert data[:2] == b'\xff\xd8', f'{path}: not a JPEG'
    found, at = [0xD8], 2
    while at < len(data):
        assert data[at] == 0xFF, f'{path}: damaged segment at {at}'
        marker = data[at + 1]
        found.append(marker)
        if marker == 0xDA:
            break
        at += 2 + struct.unpack('>H', data[at + 2:at + 4])[0]
    return found


for name in NAMES:
    img = Image.open(f'{SRC}/{name}.jpg')
    assert img.size == (SIDE, SIDE), f'{name}: expected a {SIDE} px square, got {img.size}'
    assert img.mode == 'RGB', f'{name}: expected RGB, got {img.mode}'
    small = img.resize((SIZE, SIZE), Image.LANCZOS)
    path = f'{OUT}/{name}.jpg'
    small.save(path, 'JPEG', quality=QUALITY, subsampling=0, optimize=False, progressive=False)
    extra = [hex(m) for m in segments(path) if m not in PICTURE_ONLY]
    assert not extra, f'{name}: the copy carries more than its picture: {extra}'
    print(f'{name}: {SIDE} -> {SIZE} px, {len(open(path, "rb").read())} bytes -> {path}')
