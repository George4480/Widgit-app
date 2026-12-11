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
