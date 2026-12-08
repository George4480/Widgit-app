// Row 4: tile detection (detectTiles, with the legacy row scan as a fallback),
// the Grid sensitivity slider and the Fill button that re-detects.

import { test, expect } from '../support/test';
import { hook, undoInfo } from '../support/app';
import { manifest } from '../support/fixtures';
import {
    clickCanvas, clickTile, defineReady, deleteButton, dragCanvas, fixtureFile, gradedBoard, makePng,
    openOrder, startKaraoke, undoTop,
} from './upload-define-helpers';

const counts = async (page: import('@playwright/test').Page) => (await hook(page, 'getPages')).map((p) => p.tiles.length);
const depth = async (page: import('@playwright/test').Page) => (await undoInfo(page)).depth;
const slider = (page: import('@playwright/test').Page) => page.locator('#grid-sensitivity');
const label = (page: import('@playwright/test').Page) => page.locator('#grid-sensitivity-val');

type Box = { x: number; y: number; width: number; height: number };
/** Largest difference, in page pixels, between two lists of tiles matched by index. */
const maxShift = (a: Box[], b: Box[]) => Math.max(...a.map((t, i) =>
    Math.max(Math.abs(t.x - b[i].x), Math.abs(t.y - b[i].y), Math.abs(t.width - b[i].width), Math.abs(t.height - b[i].height))));

test.describe('@C04 tile detection', () => {
    test('detected tiles are whole-pixel boxes in reading order', async ({ page }) => {
        await startKaraoke(page);
        const [pg] = await hook(page, 'getPages');
        const drawn = manifest().boards['a4p-4x4'].pages[0].tiles;
        expect(pg.tiles).toHaveLength(drawn.length);
        pg.tiles.forEach((t, i) => {
            for (const v of [t.x, t.y, t.width, t.height]) expect(Number.isInteger(v), `tile ${i + 1} ${v}`).toBe(true);
            // Tile i sits on the generator's tile i (PDF points x 2).
            const cx = (t.x + t.width / 2) / 2, cy = (t.y + t.height / 2) / 2, d = drawn[i];
            expect(cx > d.x && cx < d.x + d.w && cy > d.y && cy < d.y + d.h, `tile ${i + 1} is "${d.word}"`).toBe(true);
            expect(t).toMatchObject({ direction: '', custom: false });
        });
        expect(pg.sequence).toEqual([]);
    });

    test('the legacy row scan is used only when detection finds nothing and it finds three or more boxes', async ({ page }) => {
        // Long thin bars fail the detector's shape test (aspect over 4.6), so
        // only the legacy scan can see them.
        const bars = (n: number) => makePng(800, 600, (x, y) => {
            for (let i = 0; i < n; i++) {
                const y0 = 80 + i * 150;
                if (y >= y0 && y < y0 + 30 && x >= 100 && x < 700) return [0, 0, 0];
            }
            return [255, 255, 255];
        });
        await startKaraoke(page, {
            board: [
                { name: 'p1.png', mimeType: 'image/png', buffer: bars(2) },
                { name: 'p2.png', mimeType: 'image/png', buffer: bars(3) },
                { name: 'p3.png', mimeType: 'image/png', buffer: makePng(400, 300, () => [255, 255, 255]) },
            ],
        });
        const pages = await hook(page, 'getPages');
        expect(pages.map((p) => p.tiles.length)).toEqual([0, 3, 0]);
        expect(pages[1].tiles.map((t) => [t.x, t.y, t.width, t.height])).toEqual([
            [100, 80, 600, 30], [100, 230, 600, 30], [100, 380, 600, 30],
        ]);
    });
});

test.describe('@C04 the sensitivity slider and Fill', () => {
    test('the slider shows 246 ("Very High") while detection runs at 245', async ({ page }) => {
        await startKaraoke(page);
        // Recorded as it is: the HTML value 245 is off the slider's step of 2
        // from 150, so the browser shows 246, while the app keeps 245.
        await expect(slider(page)).toHaveValue('246');
        await expect(label(page)).toHaveText('Very High');
        await page.locator('#btn-autocomplete-grid').click();
        expect((await undoTop(page)).gridConfig).toEqual({ contentThreshold: 245 });
    });

    test('on a board of graded tiles, the slider sets how faint a tile may be', async ({ page }) => {
        await startKaraoke(page, { board: [gradedBoard()] });
        // Rows of dark, mid and pale tiles; at 245 all nine are found.
        expect(await counts(page)).toEqual([9]);
        const steps: [number, number, string][] = [
            [150, 3, 'Low'], [200, 3, 'Low'], [216, 3, 'Medium'], [218, 6, 'Medium'], [230, 6, 'Medium'],
            [236, 6, 'High'], [238, 9, 'High'], [246, 9, 'Very High'], [254, 9, 'Very High'],
        ];
        for (const [value, tiles, text] of steps) {
            const before = await depth(page);
            await slider(page).fill(String(value));
            expect(await counts(page), `tiles at ${value}`).toEqual([tiles]);
            await expect(label(page)).toHaveText(text);
            // Each change of the slider takes one undo snapshot, with the new value.
            expect(await depth(page), `snapshot at ${value}`).toBe(before + 1);
            expect((await undoTop(page)).gridConfig.contentThreshold).toBe(value);
        }
        // The rows are found whole, darkest first.
        await slider(page).fill('230');
        expect((await hook(page, 'getPages'))[0].tiles.map((t) => [t.x, t.y, t.width, t.height])).toEqual([
            [90, 90, 200, 200], [350, 90, 200, 200], [610, 90, 200, 200],
            [90, 350, 200, 200], [350, 350, 200, 200], [610, 350, 200, 200],
        ]);
        // Fill re-detects at the slider's value.
        await page.locator('#btn-autocomplete-grid').click();
        expect(await counts(page)).toEqual([6]);
    });

    test('on a generated board the same 16 tiles are found at every slider value', async ({ page }) => {
        await startKaraoke(page);
        const initial = (await hook(page, 'getPages'))[0].tiles;
        expect(initial).toHaveLength(16);
        for (const value of [150, 200, 230, 254]) {
            await slider(page).fill(String(value));
            const tiles = (await hook(page, 'getPages'))[0].tiles;
            expect(tiles, `at ${value}`).toHaveLength(16);
            // Lower values let anti-aliased edges count as background, so a box
            // can lose a pixel or two.
            expect(maxShift(tiles, initial), `at ${value}`).toBeLessThanOrEqual(2);
        }
    });

    test('Fill replaces the page\'s tiles with a fresh detection, dropping edits and added pictures', async ({ page }) => {
        await startKaraoke(page);
        const detected = (await hook(page, 'getPages'))[0].tiles;

        await clickTile(page, 0);
        await page.keyboard.press('Delete');
        const t = (await hook(page, 'getPages'))[0].tiles[0];
        await dragCanvas(page, { x: t.x + 50, y: t.y + 50 }, { x: t.x + 90, y: t.y + 70 });
        await clickCanvas(page, { x: 20, y: 20 });
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.filter((x) => x.custom)).toHaveLength(1);
        expect((await hook(page, 'getPages'))[0].tiles).not.toEqual(detected);

        const before = await depth(page);
        await page.locator('#btn-autocomplete-grid').click();
        // Recorded as it is: the picture tile is lost, and the page keeps the
        // height it grew to for it (so the boxes can come out a pixel different).
        const after = (await hook(page, 'getPages'))[0];
        expect(after.tiles).toHaveLength(16);
        expect(after.tiles.filter((x) => x.custom)).toEqual([]);
        expect(maxShift(after.tiles, detected)).toBeLessThanOrEqual(1);
        expect(after.height).toBeGreaterThan(1683);
        expect(await depth(page)).toBe(before + 1);
        // A second Fill changes nothing, and an unchanged state is not snapshotted again.
        await page.locator('#btn-autocomplete-grid').click();
        expect(await depth(page)).toBe(before + 1);
    });

    test('Fill and the slider re-detect only the page on show', async ({ page }) => {
        await startKaraoke(page, { board: 'two-page' });
        expect(await counts(page)).toEqual([9, 9]);
        await clickTile(page, 0);
        await deleteButton(page).click();
        await page.locator('#btn-next-page').click();
        await defineReady(page);
        await clickTile(page, 0);
        await deleteButton(page).click();
        expect(await counts(page)).toEqual([8, 8]);

        await page.locator('#btn-autocomplete-grid').click();
        expect(await counts(page)).toEqual([8, 9]);
        await clickTile(page, 0);
        await deleteButton(page).click();
        expect(await counts(page)).toEqual([8, 8]);
        await slider(page).fill('200');
        expect(await counts(page)).toEqual([8, 9]);
    });

    test('Fill drops the shown page\'s steps from the reading order and keeps the other page\'s', async ({ page }) => {
        await startKaraoke(page, { board: 'two-page' });
        await openOrder(page);
        await page.locator('#btn-auto-order').click();
        await page.locator('#btn-order-next-page').click();
        await page.locator('#btn-auto-order').click();
        const steps = (await hook(page, 'getOrder')).steps;
        expect(steps.map((s) => s.page)).toEqual([...Array(9).fill(0), ...Array(9).fill(1)]);
        await page.locator('#btn-back-to-define').click();
        await defineReady(page);
        expect((await hook(page, 'getView')).page).toBe(1);
        await page.locator('#btn-autocomplete-grid').click();
        expect((await hook(page, 'getOrder')).steps).toEqual(steps.slice(0, 9));
        expect(await counts(page)).toEqual([9, 9]);
    });
});

test.describe('@C04 re-detection and the selection', () => {
    test('re-detecting with the last tile selected finds the new, smaller set of tiles', async ({ page }) => {
        await startKaraoke(page, { board: [gradedBoard()] });
        await clickTile(page, 8);
        expect((await hook(page, 'getUi')).selected).toEqual([8]);
        await expect(deleteButton(page)).toHaveText('Delete Selected (1)');
        await slider(page).fill('200');
        expect(await counts(page)).toEqual([3]);
        // Known defect: see known-defects/upload-define.spec.ts, "re-detection drops selected tiles that no longer exist, so the next canvas press does not throw".
    });
});
