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
