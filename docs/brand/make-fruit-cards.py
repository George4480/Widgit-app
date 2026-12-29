"""Make the fruit cards' pictures for the app from the cards the owner supplied (not part of the build).

    python3 docs/brand/make-fruit-cards.py docs/brand/rhythm-cards src/teach/cards

A supplied fruit card is a 2048 px square with four things one under another in its white frame: the fruit's name (Beet,
Cher-ry, Pine-ap-ple, A-vo-ca-do), its note shape, the character, and its rhythm syllables. The name is left off every
card (the owner's word, 29 December 2026): with it there were two lines of words on a tile that is a few centimetres
wide. The syllables are the teacher's to show or not, so two pictures of each card are written, 1024 px square:

    beet, cherry, pineapple, avocado             the note, the character and the syllables
    beet-bare, …, avocado-bare, shh-bare         the note and the character: no word at all
    earlier/beet, …, earlier/avocado             the whole supplied card, 128 px square

The last are what the app drew until 29 December 2026, name and all, small: a board saved before then has the card as it
was, and the app knows it by putting it beside these (src/workspace/card-pictures.ts). They are never shown. Each of their
points is the plain mean of the 16 by 16 it stands for, which is how the app makes a tile small to put beside them, and they
are written at a higher quality than the cards: the nearer they are to what a board has, the smaller a mark of the teacher's
own on such a card can be and still be seen to be one.

Shh has no name on it, so shh.jpg is the supplied card scaled down as every other card is (make-card-art.py), and only
its picture without the word is made here. Needs Pillow. With Pillow 13.0.0 it reproduces the committed files byte for byte.

Nothing is drawn. Each thing is cut from the supplied card with the white round it and put down again on that card's own
plate and frame, a little larger, in the room the name leaves: the note most, since it stands where the name stood and
is what a tile a finger wide has to show. A character and its syllables are always scaled by the same amount, so that
"ta ki da" still stands one under each pineapple. The three stand between the same two lines on every card, so the notes
of a row of cards begin at one height and their syllables end at one height: the one they were supplied at, which is
where Shh's word ends.

The script stops, rather than write a wrong picture, if a card is not a 2048 px square in RGB, or if the edge of any cut
is not plain white paper: a cut through a note, a leaf or a letter.
"""
import os
import struct
import sys

from PIL import Image, ImageChops, ImageDraw

SRC, OUT = sys.argv[1:3]
SIDE, SIZE, SMALL, QUALITY, SMALL_QUALITY = 2048, 1024, 128, 88, 95
# The white inside the frame, on a supplied card: its first and last column and row, and how far in from them its rounded corners reach.
LEFT, TOP, RIGHT, BOTTOM, CORNER = 198, 203, 1849, 1849, 60
# Where each thing stands on the supplied card (left, top, right, bottom), with nothing else inside the cut.
NOTE, FRUIT, SAYS = 'note', 'fruit', 'says'
CARDS = {
    'beet': {NOTE: (981, 516, 1066, 744), FRUIT: (788, 783, 1311, 1541), SAYS: (898, 1597, 1141, 1775)},
    'cherry': {NOTE: (920, 516, 1127, 744), FRUIT: (659, 811, 1388, 1532), SAYS: (720, 1580, 1319, 1775)},
    'pineapple': {NOTE: (812, 533, 1235, 850), FRUIT: (480, 898, 1566, 1573), SAYS: (528, 1617, 1524, 1775)},
    'avocado': {NOTE: (718, 537, 1329, 795), FRUIT: (331, 866, 1716, 1544), SAYS: (381, 1608, 1659, 1776)},
    'shh': {FRUIT: (596, 365, 1451, 1507), SAYS: (810, 1582, 1233, 1777)},
}
# The white kept round a cut thing: its edge is soft.
ROUND = 12
# With the syllables: how much larger the note, and the character with its syllables, than they were supplied; the white
# over the first; and the row the last ends on, as supplied. The rest of the white is shared between them.
WITH = {'note': 1.3, 'fruit': 1.05, 'margin': 105, 'foot': 1776}
# Without them there is more room: the largest a character may be made, and the widest (the four avocados fill the card).
BARE = {'note': 1.5, 'fruit': 1.22, 'widest': 1500, 'gap': 110}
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


def cut(name, card, thing):
    """One thing of a supplied card with the white round it, and the box it was cut from."""
    left, top, right, bottom = CARDS[name][thing]
    box = (left - ROUND, top - ROUND, right + 1 + ROUND, bottom + 1 + ROUND)
    piece = card.crop(box)
    w, h = piece.size
    for edge in ((0, 0, w, 1), (0, h - 1, w, h), (0, 0, 1, h), (w - 1, 0, w, h)):
        darkest = min(low for low, _ in piece.crop(edge).getextrema())
        assert darkest > 235, f'{name}: the cut round its {thing} goes through something ({darkest})'
    return piece, box


def lay(name, card, places):
    """The card with only these things in its frame: (thing, scale, the row of the supplied card its top now stands on)."""
    out = card.resize((SIZE, SIZE), Image.LANCZOS)
    white = card.getpixel(((LEFT + RIGHT) // 2, TOP + 30))
    ImageDraw.Draw(out).rectangle(((LEFT + 14) // 2, (TOP + CORNER) // 2, (RIGHT - 14) // 2, (BOTTOM - CORNER) // 2), fill=white)
    middle = (LEFT + RIGHT) / 2
    for thing, scale, top in places:
        piece, box = cut(name, card, thing)
        k = scale * SIZE / SIDE
        piece = piece.resize((round(piece.width * k), round(piece.height * k)), Image.LANCZOS)
        at = (round((middle + (box[0] - middle) * scale) * SIZE / SIDE), round((top - ROUND * scale) * SIZE / SIDE))
        # The darker of the two, so the white round it never covers what stands beside it.
        out.paste(ImageChops.darker(out.crop((*at, at[0] + piece.width, at[1] + piece.height)), piece), at)
    return out


def tall(name, thing):
    return CARDS[name][thing][3] - CARDS[name][thing][1] + 1


def with_syllables(name):
    note, fruit, says = tall(name, NOTE) * WITH['note'], tall(name, FRUIT) * WITH['fruit'], tall(name, SAYS) * WITH['fruit']
    first, last = TOP + WITH['margin'], WITH['foot']
    gap = (last - first - note - fruit - says) / 2
    return [(NOTE, WITH['note'], first), (FRUIT, WITH['fruit'], first + note + gap), (SAYS, WITH['fruit'], last - says)]


def bare(name):
    left, _, right, _ = CARDS[name][FRUIT]
    scale = min(BARE['fruit'], BARE['widest'] / (right - left + 1))
    fruit = tall(name, FRUIT) * scale
    note = tall(name, NOTE) * BARE['note'] + BARE['gap'] if NOTE in CARDS[name] else 0
    first = (TOP + BOTTOM + 1 - note - fruit) / 2
    return ([(NOTE, BARE['note'], first)] if note else []) + [(FRUIT, scale, first + note)]


for name in CARDS:
    card = Image.open(f'{SRC}/{name}.jpg')
    assert card.size == (SIDE, SIDE), f'{name}: expected a {SIDE} px square, got {card.size}'
    assert card.mode == 'RGB', f'{name}: expected RGB, got {card.mode}'
    pictures = {f'{name}-bare': lay(name, card, bare(name))}
    if name != 'shh':
        pictures[name] = lay(name, card, with_syllables(name))
        pictures[f'earlier/{name}'] = card.resize((SMALL, SMALL), Image.BOX)
    for file, picture in pictures.items():
        path = f'{OUT}/{file}.jpg'
        os.makedirs(os.path.dirname(path), exist_ok=True)
        picture.save(path, 'JPEG', quality=SMALL_QUALITY if picture.width == SMALL else QUALITY, subsampling=0, optimize=False, progressive=False)
        extra = [hex(m) for m in segments(path) if m not in PICTURE_ONLY]
        assert not extra, f'{file}: the copy carries more than its picture: {extra}'
        data = open(path, 'rb').read()
        assert data.endswith(b'\xff\xd9'), f'{file}: the file does not end where its picture does'
        print(f'{file}: {len(data)} bytes -> {path}')
