// The synthetic boards must behave like real ones: pdf.js opens them, the app
// renders every page, and tile detection finds exactly the tiles the generator
// drew. If a board fails here, the generator is fixed, not the app.

import { test, expect } from './support/test';
import { openApp, hook } from './support/app';
import { boardFiles, cellCounts, createProject, detectedCounts, fixtureFile, manifest, uploadFiles } from './support/fixtures';

test.describe('@fixtures reference boards', () => {
    for (const name of Object.keys(manifest().boards)) {
        test(`${name}: renders and detects every tile`, async ({ page }) => {
            const board = manifest().boards[name];
            await openApp(page);
            await uploadFiles(page, [...boardFiles(name), fixtureFile('audio/song8-full-44k.wav')]);
            await createProject(page);

            const pages = await hook(page, 'getPages');
            expect(pages.length).toBe(board.pages.length);
            // PDFs are rendered at 2x (processPdf); image pages keep their own size.
            const scale = board.kind === 'pdf' ? 2 : 1;
            pages.forEach((p, i) => {
                expect(Math.abs(p.width - board.pages[i].width * scale)).toBeLessThanOrEqual(1);
                expect(Math.abs(p.height - board.pages[i].height * scale)).toBeLessThanOrEqual(1);
            });
            // Recorded behaviour: an empty frame is detected as a tile too, because
            // detection looks for bordered shapes, not for what is inside them.
            expect(await detectedCounts(page)).toEqual(cellCounts(name));

            // Every detected tile sits on one drawn frame (centre inside it).
            pages.forEach((p, i) => {
                const drawn = board.pages[i].tiles;
                const hits = p.tiles.map((t) => {
                    const cx = (t.x + t.width / 2) / scale, cy = (t.y + t.height / 2) / scale;
                    return drawn.findIndex((d) => cx > d.x && cx < d.x + d.w && cy > d.y && cy < d.y + d.h);
                });
                expect(hits.filter((h) => h < 0), `page ${i + 1}: detections outside any tile`).toEqual([]);
                expect(new Set(hits).size, `page ${i + 1}: tiles found twice`).toBe(hits.length);
            });
        });
    }
});
