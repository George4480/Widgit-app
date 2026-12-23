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
import { SHEET_CLEAR } from '../../src/runtime/pdf-sheet';
import { boardFiles, manifest, pageAreaFile } from './support/fixtures';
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
                expect(r.differing).toBe(0);
                // The sheet is drawn on whole pixels and the page is not a whole number of them: the last column and
                // row hold the page's last part of a pixel. On white paper that is nothing; on coloured paper it is
                // the colour, and no more than that one column and row.
                if (first.paper) expect(r.inkOutside, 'inked pixels in the sheet\'s last column and row').toBeLessThanOrEqual(r.sheet.width + r.sheet.height);
                else expect(r.inkOutside).toBe(0);
                return;
            }
            // About 45,000 where the page area is inset all round; 16,542 where only the top of the sheet is cut off.
            expect(r.inkOutside, 'inked pixels outside the page area').toBeGreaterThan(10_000);
            expect(Number.isInteger(Math.round(r.pageArea.x * 1000) / 1000), 'the page area sits on whole pixels').toBe(true);
            expect(r.differing / (r.pageArea.width * r.pageArea.height), 'share of the page area drawn differently').toBeLessThan(0.01);
        });
    }
});

// Whole PDF pages (KD55), as built: the app cannot ask a PDF how big its sheet is, so it looks round each page for
// artwork outside it (src/runtime/pdf-sheet.ts) and reads the page as much wider as what it finds. The module harness
// runs that on every page-area fixture and on the ordinary boards (test/harness/harness.ts, findSheets): what is
// found, the page drawn that wide, and the tiles on it. The app's own part is test/e2e/whole-sheet.spec.ts.
type Found = { kind: 'none' } | { kind: 'sheet'; pageBox: { left: number; top: number; right: number; bottom: number }; more: boolean } | { kind: 'too-large'; width: number; height: number };
type Looked = {
    name: string; page: number; found: Found; scale: number; ms: number; searched: [number, number];
    area: { x: number; y: number; width: number; height: number };
    today: { width: number; height: number; tiles: number[][] };
    wide?: { width: number; height: number; differing: number; largest: number; farthest: number; rimInk: number; partDiffers: number; tiles: number[][] };
};
/** The app's own sensitivity for finding tiles, as the Refine Grid view starts with it. */
const SENSITIVITY = 245;
const sheet = (left: number, top: number, right: number, bottom: number, more = false): Found => ({ kind: 'sheet', pageBox: { left, top, right, bottom }, more });
/** What looking round each page of each page-area fixture finds, page by page. */
const FOUND: Record<string, Found[]> = {
    'crop-hides-art': [sheet(44, 59, 43, 59)],
    'crop-offset': [sheet(44, 59, 43, 59)],
    'crop-offset-rot90': [sheet(59, 44, 59, 43)],
    'crop-offset-rot180': [sheet(44, 59, 43, 59)],
    'crop-offset-rot270': [sheet(59, 44, 59, 43)],
    // Artwork above the page and nowhere else: a point is added each side, so the page is never only taller.
    'crop-top-only': [sheet(1, 59, 1, 0)],
    'crop-second-page': [{ kind: 'none' }, sheet(44, 59, 43, 59)],
    // The artwork runs past where it is looked for (the page's own width on every side), and the answer says so.
    'crop-deep': [sheet(300, 300, 300, 300, true)],
    'crop-large': [{ kind: 'too-large', width: 4736, height: 4736 }],     // 3,000 pixels and 434 points more each side: over 22 million
    'rot90': [{ kind: 'none' }], 'rot180': [{ kind: 'none' }], 'rot270': [{ kind: 'none' }], 'origin-offset': [{ kind: 'none' }],
    // A coloured sheet. Colour to the page's edge is not artwork outside it, and neither is colour a hair past it (the
    // ring round the page that is not read). Colour that runs 9 points past it is: with the clear paper, 15 a side.
    'paper-full': [{ kind: 'none' }],
    'paper-hairline': [{ kind: 'none' }],
    // (14 on the right: the page is 595.28 points wide, and the colour's last 0.28 of a pixel there is too pale to be ink.)
    'paper-bleed': [sheet(15, 15, 14, 15)],
};

test.describe('looking round a PDF page for artwork outside it (KD55) @whole-sheet', () => {
    test('every page-area fixture is in the table of what is found', () => {
        expect(Object.keys(manifest().pageAreas).sort()).toEqual(Object.keys(FOUND).sort());
    });

    for (const [name, area] of Object.entries(manifest().pageAreas)) {
        test(`${name}: ${FOUND[name]?.map((f) => (f.kind === 'sheet' ? `more ${f.more ? 'and beyond' : 'found'}` : f.kind === 'none' ? 'nothing outside' : 'too large')).join('; ')}`, async ({ page }) => {
            await openHarness(page);
            const file = pageAreaFile(name);
            const rows: Looked[] = await page.evaluate(({ files, threshold }) => (window as any).__harness.findSheets(files, threshold),
                { files: [{ name: path.basename(file), b64: b64(file) }], threshold: SENSITIVITY });
            test.info().annotations.push({ type: 'looked', description: JSON.stringify(rows.map((r) => ({ page: r.page, found: r.found, scale: r.scale, ms: Math.round(r.ms), searched: r.searched, wide: r.wide && { ...r.wide, tiles: r.wide.tiles.length } }))) });
            expect(rows.map((r) => r.found)).toEqual(FOUND[name]);

            rows.forEach((r, i) => {
                const facts = area.pages[i];
                const turned = facts.rotate === 90 || facts.rotate === 270;
                if (r.found.kind !== 'sheet') { expect(r.wide, 'no wider page is drawn').toBeUndefined(); return; }
                const box = r.found.pageBox, wide = r.wide!;
                // The page read that wide: the page as it is today, and twice the box's points more each way.
                expect([wide.width, wide.height]).toEqual([r.today.width + (box.left + box.right) * 2, r.today.height + (box.top + box.bottom) * 2]);
                // Inside it the page's own area is where it was, pixel for pixel, but for the soft edges of the shapes
                // its border used to cut and, on a turned page, hard edges that fall exactly between two pixels.
                expect(wide.differing / (r.today.width * r.today.height), `${wide.differing} pixels of the page area differ, by up to ${wide.largest}`).toBeLessThan(0.002);
                // Nothing that was found touches the new edge, unless it runs on past what was searched.
                if (!r.found.more) expect(wide.rimInk, 'ink within four pixels of the new edge').toBe(0);
                // A part of the wider page drawn on its own (a tile's sharp picture) is that part of it, as nearly as a
                // part of any page is (test/e2e/pdf-reader.spec.ts allows the same share: soft edges, and a line of text).
                expect(wide.partDiffers / (300 * 220), 'a part drawn alone, against the same part of the page').toBeLessThan(0.005);

                if (r.found.more) return;       // the artwork is still cut, further out: its tiles are not whole
                if (facts.paper) {
                    // What was found is the paper's colour, not tiles: the box is as far as the colour runs (to the pixel
                    // it is still dark enough in) and SHEET_CLEAR points more. Every tile was whole already.
                    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
                        expect(Math.abs(box[side] - (facts.paper.bleed + SHEET_CLEAR)), `${side}: ${box[side]} points more`).toBeLessThanOrEqual(1);
                    }
                    return;
                }
                // Every tile is found, whole: today some are cut by the page's edge.
                const tiles = facts.tiles.filter((t) => t.word !== null);
                expect(wide.tiles).toHaveLength(tiles.length);
                const size = (b: number[]) => (turned ? [b[3], b[2]] : [b[2], b[3]]);
                // A tile as it is found: its box and the border drawn round it, 2.5 pt wide, at two pixels a point.
                const wideOf = (tiles[0].w + 2.5) * 2, tallOf = (tiles[0].h + 2.5) * 2;
                for (const found of wide.tiles) {
                    const [w, h] = size(found);
                    expect(Math.abs(w - wideOf), `a tile ${w} px wide, of ${wideOf}`).toBeLessThanOrEqual(3);
                    expect(Math.abs(h - tallOf), `a tile ${h} px tall, of ${tallOf}`).toBeLessThanOrEqual(3);
                }
                const whole = (list: number[][]) => list.filter((b) => Math.abs(size(b)[0] - wideOf) <= 3 && Math.abs(size(b)[1] - tallOf) <= 3).length;
                expect(whole(r.today.tiles), 'whole tiles on the page as the PDF shows it').toBeLessThan(tiles.length);

                if (facts.rotate !== 0) return;
                // Not turned, the board's own frame is the page's: the ink's edge is each outer tile's border (2.5 pt wide),
                // and the clear paper between it and the page's new edge is SHEET_CLEAR points, to a point.
                const [x0, y0, x1, y1] = facts.area;
                const ink = {
                    left: x0 - (Math.min(...tiles.map((t) => t.x)) - 1.25), top: y0 - (Math.min(...tiles.map((t) => t.y)) - 1.25),
                    right: Math.max(...tiles.map((t) => t.x + t.w)) + 1.25 - x1, bottom: Math.max(...tiles.map((t) => t.y + t.h)) + 1.25 - y1,
                };
                for (const side of ['left', 'top', 'right', 'bottom'] as const) {
                    if (ink[side] <= 0) continue;
                    const clear = box[side] - ink[side];
                    expect(clear, `clear paper on the ${side}: ${clear.toFixed(2)} pt`).toBeGreaterThanOrEqual(SHEET_CLEAR - 1);
                    expect(clear, `clear paper on the ${side}: ${clear.toFixed(2)} pt`).toBeLessThanOrEqual(SHEET_CLEAR + 1.01);
                }
            });
        });
    }

    test('no ordinary board has anything outside its pages, and a page is looked round in well under a second', async ({ page }) => {
        test.setTimeout(180_000);
        await openHarness(page);
        const names = Object.entries(manifest().boards).filter(([, b]) => b.kind === 'pdf').map(([name]) => name);
        expect(names.length).toBeGreaterThan(4);
        const files = names.flatMap((name) => boardFiles(name)).map((file) => ({ name: path.basename(file), b64: b64(file) }));
        const rows: Looked[] = await page.evaluate(({ files, threshold }) => (window as any).__harness.findSheets(files, threshold), { files, threshold: SENSITIVITY });
        expect(rows.length).toBeGreaterThanOrEqual(names.length);
        for (const r of rows) expect(r.found, `${r.name}, page ${r.page}`).toEqual({ kind: 'none' });
        const slowest = Math.max(...rows.map((r) => r.ms));
        test.info().annotations.push({ type: 'looked', description: JSON.stringify({ pages: rows.length, slowestMs: Math.round(slowest), meanMs: Math.round(rows.reduce((a, r) => a + r.ms, 0) / rows.length) }) });
        expect(slowest).toBeLessThan(1000);
    });
});
