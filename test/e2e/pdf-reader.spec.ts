// The PDF page reader (src/runtime/pdf.ts), on the module harness page. Every
// page it reads is compared, pixel for pixel, with how the app drew the same page
// before the reader existed (the oracle kept in test/harness/harness.ts), on every
// board and on the page-area fixtures: a page area that cuts the artwork, rotated
// pages, a MediaBox that doesn't start at the origin, and a page area that doesn't
// start where the MediaBox does.

import path from 'node:path';
import { manifest, pageAreaFile, boardFiles, shownSize } from './support/fixtures';
import { b64, openHarness } from './support/harness';
import { expect, test } from './support/test';

type Report = {
    name: string; pageCount: number; legacyPageCount: number; bytesKept: boolean;
    pages: { page: number; width: number; height: number; legacyWidth: number; legacyHeight: number; differing: number; nonWhite: number }[];
};

async function readerVsLegacy(page: import('@playwright/test').Page, file: string): Promise<Report> {
    await openHarness(page);
    const reports: Report[] = await page.evaluate(
        (files) => (window as any).__harness.readerVsLegacy(files),
        [{ name: path.basename(file), b64: b64(file) }],
    );
    expect(reports).toHaveLength(1);
    return reports[0];
}

/** Every page of the report equals the oracle's, and drew something. */
function expectSameAsLegacy(report: Report, sizes: { width: number; height: number }[]) {
    expect(report.pageCount).toBe(sizes.length);
    expect(report.legacyPageCount).toBe(sizes.length);
    expect(report.bytesKept, 'the reader leaves the caller\'s bytes whole').toBe(true);
    report.pages.forEach((p, i) => {
        expect({ w: p.width, h: p.height }, `page ${i + 1} size`).toEqual({ w: sizes[i].width, h: sizes[i].height });
        expect({ w: p.legacyWidth, h: p.legacyHeight }, `page ${i + 1} size, oracle`).toEqual({ w: sizes[i].width, h: sizes[i].height });
        expect(p.differing, `page ${i + 1}: pixels that differ from the oracle`).toBe(0);
        // Two blank canvases would agree too: something must have been drawn.
        expect(p.nonWhite, `page ${i + 1}: pixels drawn`).toBeGreaterThan(5_000);
    });
}

test.describe('PDF page reader @harness', () => {
    const boards = Object.entries(manifest().boards).filter(([, b]) => b.kind === 'pdf');
    for (const [name, board] of boards) {
        test(`reads ${name} as the app always has`, async ({ page }) => {
            const report = await readerVsLegacy(page, boardFiles(name)[0]);
            // A4 at 2 pixels a point: the page area is the whole sheet on these boards.
            expectSameAsLegacy(report, board.pages.map((p) => ({ width: Math.trunc(p.width * 2), height: Math.trunc(p.height * 2) })));
        });
    }

    for (const [name, area] of Object.entries(manifest().pageAreas)) {
        test(`reads ${name} as the app always has`, async ({ page }) => {
            const report = await readerVsLegacy(page, pageAreaFile(name));
            expectSameAsLegacy(report, area.pages.map((p) => shownSize(p)));
        });
    }
});

// Slice B2, sharper drawing: a tile is drawn again from the board's PDF at the size a video shows it, one tile of the
// page at a time (PdfReader.renderArea). Each must be exactly that part of the whole page at the same scale: the same
// pixels, at the app's scale and at 2.5 times it, on every board and on the turned and shifted page areas. A tile's part
// is its box grown into the gap around it, so nothing drawn crosses the part's edge (where a shape is cut, pdf.js draws
// its soft edge a little differently, as the whole-sheet check found). Where a line of text sits exactly between two
// pixels, pdf.js can put it on either: on the shifted page areas a tile's word comes out a pixel higher, the same word.
// pdf.js 6.5 also filled the shape after a wholly hidden even-odd one with the even-odd rule: the alternative board's
// plus sign came out with a hole in it, until the build fixed pdf.js (vite.config.ts, pdfjsEvenOddFix).
test.describe('PDF tile parts @harness', () => {
    type Box = { x: number; y: number; w: number; h: number };
    type Part = { page: number; step: number; area: { x: number; y: number; width: number; height: number }; size: number[]; differing: number; largest: number; unexplained: number; nonWhite: number };
    /** Points into the gap between tiles (14 pt on the boards, 12 on the page areas). */
    const PAD = 5;
    const grow = (t: Box): Box => ({ x: t.x - PAD, y: t.y - PAD, w: t.w + 2 * PAD, h: t.h + 2 * PAD });
    /** A tile of a page-area fixture, from the board's own frame (top left of the MediaBox, y down, unturned) to the page as shown. */
    function shownBox(t: Box, area: number[], rotate: number): Box {
        const aw = area[2] - area[0], ah = area[3] - area[1];
        const x = t.x - area[0], y = t.y - area[1];
        switch (rotate) {
            case 90: return { x: ah - (y + t.h), y: x, w: t.h, h: t.w };
            case 180: return { x: aw - (x + t.w), y: ah - (y + t.h), w: t.w, h: t.h };
            case 270: return { x: y, y: aw - (x + t.w), w: t.h, h: t.w };
            default: return { x, y, w: t.w, h: t.h };
        }
    }
    const cases: { file: string; pages: Box[][] }[] = [
        ...Object.entries(manifest().boards).filter(([, b]) => b.kind === 'pdf').map(([name, b]) => ({
            file: boardFiles(name)[0],
            pages: (b.pages as { tiles: Box[] }[]).map((p) => p.tiles.map(grow)),
        })),
        ...Object.entries(manifest().pageAreas).map(([name, a]) => ({
            file: pageAreaFile(name),
            pages: (a.pages as { area: number[]; rotate: number; tiles: (Box & { shown: string })[] }[])
                .map((p) => p.tiles.filter((t) => t.shown === 'all').map((t) => grow(shownBox(t, p.area, p.rotate)))),
        })),
    ];
    for (const c of cases) {
        test(`${path.basename(c.file)}: each tile drawn on its own is that part of the whole page`, async ({ page }) => {
            await openHarness(page);
            const parts: Part[] = await page.evaluate((f) => (window as any).__harness.tilePartsVsPage(f),
                [{ name: path.basename(c.file), b64: b64(c.file), pages: c.pages }]);
            expect(parts.length).toBe(c.pages.flat().length * 2);
            for (const p of parts) {
                const label = `page ${p.page} at step ${p.step}, ${JSON.stringify(p.area)}`;
                expect(p.size, `${label}: size`).toEqual([p.area.width, p.area.height]);
                // The same pixels, but for a line of text pdf.js may put a pixel higher or lower (see differences() in
                // the harness): never a shape missing, added or filled otherwise, and never much of the part.
                expect(p.unexplained, `${label}: pixels that differ from the whole page, and not by a pixel's shift`).toBe(0);
                expect(p.differing / (p.area.width * p.area.height), `${label}: share of pixels that differ`).toBeLessThan(0.005);
                expect(p.nonWhite, `${label}: pixels drawn`).toBeGreaterThan(500);
            }
        });
    }
});
