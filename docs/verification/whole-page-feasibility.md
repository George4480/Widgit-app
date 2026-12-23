# Whole PDF pages: the feasibility check (slice B2, commit 0)

The question (`docs/delivery-plan.md`, B2 commit 0): can the app draw a PDF's whole sheet (its MediaBox), so that
artwork the page area cuts off comes back (KD55), without moving anything inside the page area? Checked on
18 December 2026 with pdf.js 6.5.438, on the page-area fixtures (`test/fixtures/generate.mjs`), by
`test/e2e/pdf-whole-sheet.spec.ts` through the module harness (`wholeSheet`). No app code changed.

## How the sheet is drawn

Through the page's own viewport (the one the app draws the page area with, at twice the size in points), with one
extra shift (`render`'s `transform`) that moves the MediaBox's corner to the canvas's corner, on a canvas the
MediaBox's size. The page area then sits at a whole-pixel offset inside the sheet.

## Results

| Fixture | /Rotate | Page area | Ink outside the page area | Page-area pixels drawn differently |
|---|---|---|---|---|
| crop-hides-art | 0 | a CropBox inset 60 × 120 pt | 45,116 px | 310 (0.03%), on cut shapes' edges |
| crop-offset | 0 | the same, MediaBox not at 0, 0 | 45,116 px | 310 (0.03%) |
| crop-offset-rot90 | 90 | the same, turned | 45,333 px | 851 (0.07%) |
| crop-offset-rot180 | 180 | the same, turned | 44,342 px | 182 (0.02%) |
| crop-offset-rot270 | 270 | the same, turned | 45,087 px | 1,021 (0.09%) |
| rot90, rot180, rot270 | 90 to 270 | no CropBox | 0 | 0 |
| origin-offset | 0 | no CropBox, MediaBox not at 0, 0 | 0 | 0 |

- **The artwork comes back.** Every fixture whose CropBox cuts the artwork shows it on the sheet.
- **Nothing in the page area moves.** Where there is no CropBox, the sheet and today's drawing are the same, pixel for
  pixel, at every rotation and origin. Where a CropBox cuts the artwork, the only pixels that differ lie on the soft
  edges of the shapes the page area's border cuts: a shape cut at the canvas's edge is drawn as part of a path, the
  whole shape as all of it. They differ by up to 56 of 255 in a channel, and are never more than 0.1% of the page
  area. A map of them on `crop-hides-art` showed only the edges of the sun, the boat and the tree, which the top edge
  cuts.

So the go/no-go of the plan passes for every rotation and offset case: the drawing preserves coordinates.

## What stands in the way

**pdf.js does not say what the MediaBox is.** Its worker reads it, and sends the main page only the page area clipped
to it (`PDFPageProxy.view`); there is no public field or option for the MediaBox, and the viewport class is not
exported. These tests take the MediaBox from the fixtures' manifest, which the app cannot do. To find the sheet of
a teacher's PDF the app would have to:

1. **look for artwork just beyond the page area**: draw a margin around it (as above, with the margin in place of
   the MediaBox), and offer the whole page when ink is found there. Only pdf.js's public drawing is used, and the
   preview shows what was found, printer's marks included; or
2. **read the MediaBox from the file itself**, with a PDF object reader of the app's own (cross-reference tables and
   streams, compressed object streams, boxes inherited from parent nodes). Exact, but it is new code that takes apart
   files from anywhere; or
3. **reach into pdf.js's internals**, which change between versions without notice. Not recommended.

The choice was put to the owner on 18 December (recommended: 1). B2's other commits do not depend on it.

## What was built (22 December 2026)

The owner chose the first way on 22 December: "choose option 1 using reliable PDF page geometry. Offer recovery beyond
the displayed crop where the source contains recoverable artwork. Preserve the original and report limitations
honestly." It is built as that way describes, with pdf.js's public drawing only.

**Looking** (`src/runtime/pdf-sheet.ts`). Each page of a PDF chosen as the board is drawn once at one pixel to a point
(less for a big page: never more than six million pixels), with a margin as wide as the page's longer side, and the
margin is read for ink: any pixel darker than 240 of 255 in a colour, outside a ring two pixels wide round the page
area, where a shape that stops at the page's own edge leaves its soft edge. Fewer than 24 inked pixels at that scale
(a mark about 1.7 mm square) is a speck and not artwork. Where there is ink, the page can be read wider by a **page
box**: on each side with ink, as far as the ink goes, rounded up to a whole point, and 6 points of clear paper.

**Reading wider** (`src/runtime/pdf.ts`). The wider page is drawn through the same viewport with pdf.js's own offsets
(`getViewport({ scale, offsetX, offsetY })`) on a canvas that much larger. A page with no page box is drawn by the
same call as before, so no existing project's page changes by a pixel.

**Asking** (`src/ui/sheet-offer.ts`). The Songboard card says what was found, every time, in a few words: "Nothing
is cut off." or "Part is cut off." Where part is, Start Project asks which to use, with both pages drawn side by
side, and the answer for the whole sheet is saved on each page it applies to (`pages[].source.pageBox`, format 0.2.4;
`docs/project-format.md`, section 2.11). The PDF is only ever read.

Measured on the page-area fixtures and three ordinary boards (`test/e2e/pdf-whole-sheet.spec.ts`), on this
machine's Chromium:

| Fixture | Found: points more on the left, top, right, bottom | The wider page | Page-area pixels that differ from the page as shown | Time to look |
|---|---|---|---|---|
| crop-hides-art | 44, 59, 43, 59 | 1124 x 1439 px, nine whole tiles | 310 (0.03%), by up to 40 of 255 | 79 ms |
| crop-offset | 44, 59, 43, 59 | 1124 x 1439, nine | 310 (0.03%), up to 40 | 41 ms |
| crop-offset-rot90 | 59, 44, 59, 43 | 1439 x 1124, nine | 851 (0.07%), up to 56 | 52 ms |
| crop-offset-rot180 | 44, 59, 43, 59 | 1124 x 1439, nine | 182 (0.02%), up to 34 | 54 ms |
| crop-offset-rot270 | 59, 44, 59, 43 | 1439 x 1124, nine | 1,413 (0.12%), up to 118 | 40 ms |
| crop-top-only (artwork above only) | 1, 59, 1, 0 | 1194 x 1561, nine | 310 (0.02%), up to 40 | 85 ms |
| crop-second-page | page 1: nothing; page 2: 44, 59, 43, 59 | page 2: 1124 x 1439, nine | 310 (0.03%), up to 40 | 66 and 44 ms |
| crop-deep (artwork past where it is looked for) | 300 on every side, "there may be more" | 1800 x 1800 | 0 | 31 ms |
| crop-large (a 1,500-point page) | more found, but 4736 x 4736 px is too large to draw | not offered | | 160 ms |
| rot90, rot180, rot270, origin-offset | nothing | | | 69 to 87 ms |
| a4p-4x4, two-page, slide-16x9 | nothing | | | 61 to 79 ms |

- **Every tile comes back whole**, at every rotation and with the page not starting at the sheet's corner.
- **The page area inside the wider page is the page as shown, to its edges.** The pixels that differ are the soft
  edges of shapes the page's border used to cut, as the check above found. On the two pages turned a quarter there
  are also edges that fall exactly between two pixels and are drawn a pixel to one side or the other: the offset is
  added in the turned direction, and the sums round differently. No shape moves or changes size; the test allows
  0.2% of the page area.
- **A part of a wider page drawn on its own** (a tile drawn again at a video's size) is that part of the page, within
  what a part of any page differs by.

**What it cannot do, said where it applies.**

1. **It does not know the sheet's size.** pdf.js still does not say, so a sheet with blank paper round its artwork
   is offered as far as the artwork and 6 points. The page box is not the MediaBox.
2. **It reads what the file draws out there, whatever that is.** A printer's marks, a bleed and a background that runs
   past the page are ink like a tile. That is why both pages are drawn before one is chosen, with the page area
   outlined on the wider one.
3. **It looks only so far.** Artwork that goes on to the edge of what was searched may go on beyond it, and the
   question says so ("there may be more of it still").
4. **A wider page of more than 16 million pixels is not offered.** Start Project then says "The whole sheet is too
   large to use", with the page as the PDF shows it as the one way on.
5. **One answer for the whole PDF.** Every page with more is read wider, or none is.
6. **The looking is done in the background.** A project started before it has finished is made from the pages as
   the PDF shows them, without the question. On these fixtures it takes under a tenth of a second a page.
7. **A project already made keeps its page.** Its tiles are placed on it. To use the whole sheet, the project is
   started again from the PDF.
8. **Chromium only.** No other browser has run the looking; pdf.js draws the same way in each, but that is not a
   measurement.

**Older builds.** The build of 22 December 2026 (`cd007cd`), given a whole-sheet project with its PDF, as a file with
the PDF held and as a package, opens the project, says "The pictures for page 1, which could not be drawn from the
file offered: its size differs from the project's", and shows no picture. For that to hold on a sheet whose artwork
runs only above or below the page, a page box is always at least a point wider on each side: without it that build
said "Restored: The pictures" for a page 118 pixels taller than the PDF's, with every tile's picture cut from the
wrong place. Both were run. If such a build saves the project again, it drops the page box (`test/compat-refs.json`
lists it), and the pictures cannot then be put back from the PDF.
