// Slice B2, commit 0: can the app draw a PDF's whole sheet (its MediaBox), and not only the page area (KD55)? The
// module harness draws page 1 of each page-area fixture both ways (test/harness/harness.ts, wholeSheet), and the
// record is docs/verification/whole-page-feasibility.md. No app code changes here.
//
// What holds, with pdf.js 6.5:
// - drawn through the page's own viewport, shifted to the MediaBox, the sheet shows the artwork the page area cuts off;
// - where the page area is the whole sheet (no CropBox: rotations 0 to 270, an origin away from 0, 0), the two drawings
//   of it are the same, pixel for pixel;
// - where a CropBox cuts the artwork, nothing in the page area moves: only the soft edges of the shapes the page
//   area's border cuts are drawn a little differently (a shape cut at the canvas edge is not the same path as the
//   whole shape), never more than 1% of the page area's pixels.
// What does not: pdf.js does not say what the MediaBox is (its worker knows it, and sends only the clipped page area),
// so these tests take it from the fixtures' manifest. How the app should find it is the owner's to decide.

import path from 'node:path';
import { manifest, pageAreaFile } from './support/fixtures';
import { b64, openHarness } from './support/harness';
import { expect, test } from './support/test';

type Sheet = {
    name: string; rotate: number; view: number[];
    pageArea: { width: number; height: number; x: number; y: number };
    sheet: { width: number; height: number };
    differing: number; largest: number; farthest: number; inkOutside: number;
};

test.describe('the whole sheet of a PDF page (B2 commit 0, KD55) @whole-sheet', () => {
    for (const [name, area] of Object.entries(manifest().pageAreas)) {
        const first = area.pages[0];
        const cropped = first.crop && first.crop.join() !== first.media.join();
        test(`${name}: ${cropped ? 'the sheet shows what the page area cuts off, and nothing in the page area moves' : 'the sheet is the page area, pixel for pixel'}`, async ({ page }) => {
            await openHarness(page);
            const file = pageAreaFile(name);
            const [r]: Sheet[] = await page.evaluate((files) => (window as any).__harness.wholeSheet(files),
                [{ name: path.basename(file), b64: b64(file), media: first.media }]);
            test.info().annotations.push({ type: 'whole sheet', description: JSON.stringify(r) });
            if (!cropped) {
                expect({ differing: r.differing, inkOutside: r.inkOutside }).toEqual({ differing: 0, inkOutside: 0 });
                return;
            }
            expect(r.inkOutside, 'inked pixels outside the page area').toBeGreaterThan(30_000);
            expect(Number.isInteger(Math.round(r.pageArea.x * 1000) / 1000), 'the page area sits on whole pixels').toBe(true);
            expect(r.differing / (r.pageArea.width * r.pageArea.height), 'share of the page area drawn differently').toBeLessThan(0.01);
        });
    }
});
