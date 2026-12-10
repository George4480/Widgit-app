// Row 5: the Define (Refine Grid) view's tools. Each test checks the tool's
// effect through the hook (getPages, getUi, getView). The tools that change no
// tile (select, marquee, match colour, zoom, pan, change page) are checked to
// take no undo snapshot; Fill and the sensitivity slider, which take one, are in
// c04-detection.spec.ts. The edits (move, resize, delete, clear page, Add Tile,
// custom pictures) take none today, a known defect: see
// known-defects/project-undo-settings.spec.ts.

import { test, expect } from '../support/test';
import { hook, undoInfo } from '../support/app';
import {
    acceptDialog, canvasPosition, clickCanvas, clickTile, defineReady, defineTileColours, deleteButton, dragCanvas,
    fixtureFile, meanDifference, openOrder, pagePerClientPx, startBoard, startKaraoke, tileCentre,
} from './upload-define-helpers';

type Page = import('@playwright/test').Page;
const tiles = async (page: Page, index = 0) => (await hook(page, 'getPages'))[index].tiles;
const selected = async (page: Page) => (await hook(page, 'getUi')).selected;
const depth = async (page: Page) => (await undoInfo(page)).depth;
const EMPTY = { x: 20, y: 20 };   // page pixels above and left of every tile on the generated boards

test.describe('@C05 Define view: select, move, resize, marquee', () => {
    test('select: a click selects one tile, Shift+click toggles, a click on empty space clears', async ({ page }) => {
        await startKaraoke(page);
        const d0 = await depth(page);
        await expect(deleteButton(page)).toHaveText(/Delete/);

        await clickTile(page, 1);
        expect(await selected(page)).toEqual([1]);
        await expect(deleteButton(page)).toHaveText('Delete Selected (1)');
        expect(await hook(page, 'getUi')).toMatchObject({ dragAction: 'none', isDragging: false });

        await clickTile(page, 2, ['Shift']);
        expect(await selected(page)).toEqual([1, 2]);
        await expect(deleteButton(page)).toHaveText('Delete Selected (2)');
        await clickTile(page, 1, ['Shift']);
        expect(await selected(page)).toEqual([2]);
        await clickTile(page, 1, ['Shift']);
        expect(await selected(page)).toEqual([1, 2]);
        // A plain click on a tile that is already selected keeps the group.
        await clickTile(page, 2);
        expect(await selected(page)).toEqual([1, 2]);
        await clickTile(page, 3);
        expect(await selected(page)).toEqual([3]);

        await clickCanvas(page, EMPTY);
        expect(await selected(page)).toEqual([]);
        await expect(deleteButton(page)).toHaveText('Delete Selected');
        expect(await depth(page)).toBe(d0);
    });

    test('move: dragging a selected tile moves every selected tile by the pointer\'s travel, unclamped', async ({ page }) => {
        await startKaraoke(page);
        const before = await tiles(page);
        await clickTile(page, 0);
        await clickTile(page, 1, ['Shift']);
        const k = await pagePerClientPx(page);
        const c = await tileCentre(page, 0);
        const { dx, dy } = await dragCanvas(page, c, { x: c.x + 60, y: c.y + 40 });

        const after = await tiles(page);
        for (const i of [0, 1]) {
            expect(after[i].x).toBeCloseTo(before[i].x + dx * k.x, 6);
            expect(after[i].y).toBeCloseTo(before[i].y + dy * k.y, 6);
            expect([after[i].width, after[i].height]).toEqual([before[i].width, before[i].height]);
        }
        expect(Number.isInteger(after[0].x)).toBe(false);
        expect(after.slice(2)).toEqual(before.slice(2));
        expect(await selected(page)).toEqual([0, 1]);

        // Nothing keeps a tile on the page.
        const c2 = await tileCentre(page, 0);
        await dragCanvas(page, c2, { x: 40, y: c2.y });
        expect((await tiles(page))[0].x).toBeLessThan(0);
        expect(await hook(page, 'getUi')).toMatchObject({ dragAction: 'none', isDragging: false });
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });

    test('resize: the bottom-right handle resizes every selected tile, to no less than 10 px', async ({ page }) => {
        await startKaraoke(page);
        const before = await tiles(page);
        await clickTile(page, 0);
        await clickTile(page, 1, ['Shift']);
        const k = await pagePerClientPx(page);
        const t = before[0];
        const corner = { x: t.x + t.width, y: t.y + t.height };
        const { dx, dy } = await dragCanvas(page, corner, { x: corner.x - 50, y: corner.y - 30 });

        const after = await tiles(page);
        for (const i of [0, 1]) {
            expect([after[i].x, after[i].y]).toEqual([before[i].x, before[i].y]);
            expect(after[i].width).toBeCloseTo(before[i].width + dx * k.x, 6);
            expect(after[i].height).toBeCloseTo(before[i].height + dy * k.y, 6);
        }
        expect(await selected(page)).toEqual([0, 1]);

        const small = after[0];
        await dragCanvas(page, { x: small.x + small.width, y: small.y + small.height }, { x: small.x + 4, y: small.y + 4 });
        const min = await tiles(page);
        expect([min[0].width, min[0].height, min[1].width, min[1].height]).toEqual([10, 10, 10, 10]);
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });

    test('marquee: dragging from empty space selects every tile it touches; Shift adds to the selection', async ({ page }) => {
        await startKaraoke(page);
        const d0 = await depth(page);
        await clickTile(page, 5);
        expect(await selected(page)).toEqual([5]);

        // Tiles 1 and 2 start at x 338 and 606; touching a tile is enough.
        await dragCanvas(page, { x: 20, y: 60 }, { x: 400, y: 250 }, {
            beforeRelease: async () => {
                expect(await hook(page, 'getUi')).toMatchObject({ dragAction: 'marquee', isDragging: true, selected: [0, 1] });
            },
        });
        expect(await hook(page, 'getUi')).toMatchObject({ dragAction: 'none', isDragging: false, selected: [0, 1] });
        await expect(deleteButton(page)).toHaveText('Delete Selected (2)');

        await dragCanvas(page, { x: 1160, y: 100 }, { x: 850, y: 250 }, { shift: true });
        expect(await selected(page)).toEqual([0, 1, 2, 3]);

        // A marquee that touches nothing leaves nothing selected.
        await dragCanvas(page, { x: 20, y: 60 }, { x: 60, y: 120 });
        expect(await selected(page)).toEqual([]);
        expect((await tiles(page))).toHaveLength(16);
        expect(await depth(page)).toBe(d0);
    });
});

test.describe('@C05 Define view: delete, match colour, clear page', () => {
    test('delete: the button and the Delete and Backspace keys remove the selected tiles', async ({ page }) => {
        await startKaraoke(page);
        const before = await tiles(page);

        // Nothing selected: nothing happens.
        await deleteButton(page).click();
        expect(await tiles(page)).toHaveLength(16);

        await clickTile(page, 1);
        await clickTile(page, 2, ['Shift']);
        await deleteButton(page).click();
        expect(await tiles(page)).toEqual([before[0], ...before.slice(3)]);
        expect(await selected(page)).toEqual([]);
        await expect(deleteButton(page)).toHaveText('Delete Selected');

        await clickTile(page, 0);
        await page.keyboard.press('Delete');
        expect(await tiles(page)).toEqual(before.slice(3));
        await clickTile(page, 0);
        await page.keyboard.press('Backspace');
        expect(await tiles(page)).toEqual(before.slice(4));

        // The keys do nothing while any input or textarea has focus, the slider included.
        await clickTile(page, 0);
        await page.locator('#grid-sensitivity').focus();
        await page.keyboard.press('Delete');
        expect(await tiles(page)).toHaveLength(12);
        expect(await selected(page)).toEqual([0]);
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });

    test('match colour: adds every tile whose centre pixel is near the first selected tile\'s; alerts with none selected', async ({ page }) => {
        await startKaraoke(page);
        const d0 = await depth(page);
        expect(await acceptDialog(page, () => page.locator('#btn-select-matching-color').click()))
            .toEqual({ type: 'alert', message: 'Select a tile first to find matches.' });

        // A match is a board-image pixel at the tile's centre within RGB distance 50.
        // On a4p-4x4 that groups tiles 1, 3 and 9, and tiles 4 and 12.
        await clickTile(page, 1);
        await page.locator('#btn-select-matching-color').click();
        expect(await selected(page)).toEqual([1, 3, 9]);
        await expect(deleteButton(page)).toHaveText('Delete Selected (3)');

        // It only adds, and it matches the tile selected first.
        await clickTile(page, 4);
        await clickTile(page, 0, ['Shift']);
        await page.locator('#btn-select-matching-color').click();
        expect(await selected(page)).toEqual([0, 4, 12]);
        expect(await depth(page)).toBe(d0);
    });

    test('clear page: asks first; Cancel, Escape and the backdrop keep the tiles; an empty page clears without asking', async ({ page }) => {
        await startKaraoke(page, { board: 'two-page' });
        const modal = page.locator('.warning-modal-overlay:not([id])');
        const clear = page.locator('#btn-clear-page');

        await clear.click();
        await expect(modal.locator('.warning-modal-title')).toHaveText('🗑️ Clear all tiles on this page?');
        await expect(modal.locator('.warning-modal-body')).toHaveText(
            "This removes all 9 tile(s) defined on this page, along with their ordering. This can't be undone.");
        await expect(modal.locator('button')).toHaveText(['Cancel', 'Clear tiles']);
        await expect(modal.getByRole('button', { name: 'Cancel' })).toBeFocused();
        await modal.getByRole('button', { name: 'Cancel' }).click();
        await expect(modal).toHaveCount(0);
        await clear.click();
        await page.keyboard.press('Escape');
        await expect(modal).toHaveCount(0);
        await clear.click();
        await modal.click({ position: { x: 5, y: 5 } });
        await expect(modal).toHaveCount(0);
        expect((await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([9, 9]);

        await clickTile(page, 0);
        await clear.click();
        await modal.getByRole('button', { name: 'Clear tiles' }).click();
        await expect(modal).toHaveCount(0);
        // Only the page on show is cleared.
        expect((await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([0, 9]);
        expect(await selected(page)).toEqual([]);
        await expect(deleteButton(page)).toHaveText('Delete Selected');

        await clear.click();
        await expect(modal).toHaveCount(0);
        expect((await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([0, 9]);
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });
});

test.describe('@C05 Define view: delete and clear page in the reading order', () => {
    test('deleting a tile drops its steps and renumbers later ones; clearing a page drops that page\'s steps', async ({ page }) => {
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

        await clickTile(page, 2);
        await page.keyboard.press('Delete');
        expect((await hook(page, 'getOrder')).steps).toEqual([
            ...steps.slice(0, 9),
            ...steps.slice(9).filter((s) => s.sym !== 2).map((s) => ({ page: 1, sym: s.sym > 2 ? s.sym - 1 : s.sym })),
        ]);

        await page.locator('#btn-prev-page').click();
        await defineReady(page);
        await page.locator('#btn-clear-page').click();
        await page.locator('.warning-modal-overlay:not([id])').getByRole('button', { name: 'Clear tiles' }).click();
        expect((await hook(page, 'getOrder')).steps).toEqual(
            steps.slice(9).filter((s) => s.sym !== 2).map((s) => ({ page: 1, sym: s.sym > 2 ? s.sym - 1 : s.sym })));
        expect((await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([0, 8]);
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });
});

test.describe('@C05 Define view: zoom, pan, change page', () => {
    test('zoom: each click is ±0.1 between 0.5 and 3; it sets the canvas resolution, and clicks still find tiles', async ({ page }) => {
        await startKaraoke(page);
        const d0 = await depth(page);
        const canvas = page.locator('#define-canvas');
        const fit = (await hook(page, 'getUi')).defineScale;
        const size =() => canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height]);

        await page.locator('#btn-zoom-in').click();
        let ui = await hook(page, 'getUi');
        expect(ui.zoomLevel).toBeCloseTo(1.1, 10);
        expect(ui.defineScale).toBeCloseTo(fit * 1.1, 10);
        expect(await size()).toEqual([Math.trunc(1190 * ui.defineScale), Math.trunc(1683 * ui.defineScale)]);
        // Known defect: see known-defects/upload-define.spec.ts, "zooming in enlarges the board on screen at a 1280 px viewport".

        for (let i = 0; i < 25; i++) await page.locator('#btn-zoom-in').click();
        expect((await hook(page, 'getUi')).zoomLevel).toBe(3);

        for (let i = 0; i < 30; i++) await page.locator('#btn-zoom-out').click();
        ui = await hook(page, 'getUi');
        expect(ui.zoomLevel).toBe(0.5);
        expect(await size()).toEqual([Math.trunc(1190 * ui.defineScale), Math.trunc(1683 * ui.defineScale)]);
        // Zoomed out, the canvas shrinks on screen and sits in the middle.
        const box = (await canvas.boundingBox())!;
        const cont = (await page.locator('#define-canvas-container').boundingBox())!;
        expect(box.width).toBe((await size())[0]);
        expect(Math.abs(box.x + box.width / 2 - (cont.x + cont.width / 2))).toBeLessThanOrEqual(1);

        await clickTile(page, 6);
        expect(await selected(page)).toEqual([6]);
        expect(await depth(page)).toBe(d0);
    });

    test('pan: the arrows scroll the canvas container 100 px at a time and change no app state', async ({ page }) => {
        await startKaraoke(page);
        const d0 = await depth(page);
        const ui = await hook(page, 'getUi');
        const scrollTop = () => page.locator('#define-canvas-container').evaluate((el) => el.scrollTop);
        expect(await scrollTop()).toBe(0);
        await page.locator('#btn-pan-down').click();
        await expect.poll(scrollTop).toBe(100);
        await page.locator('#btn-pan-down').click();
        await expect.poll(scrollTop).toBe(200);
        await page.locator('#btn-pan-up').click();
        await expect.poll(scrollTop).toBe(100);
        expect(await hook(page, 'getUi')).toEqual(ui);
        expect((await hook(page, 'getView')).page).toBe(0);
        expect(await depth(page)).toBe(d0);
    });

    test('change page: Prev and Next move one page, clear the selection, keep the zoom, and stop at the ends', async ({ page }) => {
        await startKaraoke(page, { board: 'two-page' });
        const d0 = await depth(page);
        await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
        await clickTile(page, 0);
        await page.locator('#btn-zoom-in').click();

        await page.locator('#btn-next-page').click();
        expect(await hook(page, 'getView')).toMatchObject({ view: 'define-symbols-view', page: 1 });
        await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
        // The Order view's indicator is updated too.
        await expect(page.locator('#order-page-indicator')).toHaveText('Page 2 / 2');
        const ui = await hook(page, 'getUi');
        expect(ui).toMatchObject({ selected: [], currentPageIndex: 1 });
        expect(ui.zoomLevel).toBeCloseTo(1.1, 10);
        await defineReady(page);
        await clickTile(page, 4);
        expect(await selected(page)).toEqual([4]);

        await page.locator('#btn-next-page').click();
        expect((await hook(page, 'getView')).page).toBe(1);
        expect(await selected(page)).toEqual([4]);

        await page.locator('#btn-prev-page').click();
        expect((await hook(page, 'getView')).page).toBe(0);
        await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
        await page.locator('#btn-prev-page').click();
        expect((await hook(page, 'getView')).page).toBe(0);
        expect((await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([9, 9]);
        expect(await depth(page)).toBe(d0);
    });
});

test.describe('@C05 Define view: add tile and custom pictures', () => {
    test('add tile (board mode): a 150 px tile in the middle of the page, selected; more stack on top', async ({ page }) => {
        await startBoard(page);
        await page.locator('#btn-add-tile').click();
        expect(await tiles(page)).toEqual([{ x: 322, y: 486.5, width: 150, height: 150, direction: '', custom: false }]);
        expect(await selected(page)).toEqual([0]);
        await expect(deleteButton(page)).toHaveText('Delete Selected (1)');

        await page.locator('#btn-add-tile').click();
        expect((await tiles(page)).map((t) => [t.x, t.y])).toEqual([[322, 486.5], [322, 486.5]]);
        expect(await selected(page)).toEqual([1]);
        // Known defect: see known-defects/upload-define.spec.ts, "a press on stacked tiles picks the topmost (newest) tile".

        // Delete works in board mode too.
        await page.keyboard.press('Delete');
        expect(await tiles(page)).toEqual([{ x: 322, y: 486.5, width: 150, height: 150, direction: '', custom: false }]);
        expect(await selected(page)).toEqual([]);
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });

    test('custom picture: replaces the selected tile\'s picture; with no selection, adds a tile in the next grid slot', async ({ page }) => {
        await startKaraoke(page);
        const before = await tiles(page);

        await clickTile(page, 2);
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
        await expect.poll(async () => (await tiles(page))[2].custom).toBe(true);
        expect(await tiles(page)).toEqual(before.map((t, i) => (i === 2 ? { ...t, custom: true } : t)));
        expect(await selected(page)).toEqual([2]);

        // No selection: a tile of the median size, starting a new row under a full
        // last row, and the page grows to hold it.
        await clickCanvas(page, EMPTY);
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-2.png'));
        await expect.poll(async () => (await tiles(page)).length).toBe(17);
        const [pg] = await hook(page, 'getPages');
        expect(pg.tiles[16]).toEqual({ x: 69, y: 1535, width: 246, height: 319, direction: '', custom: true });
        expect([pg.width, pg.height]).toEqual([1190, 1888]);
        expect(await selected(page)).toEqual([16]);
        const s = (await hook(page, 'getUi')).defineScale;
        expect(await page.locator('#define-canvas').evaluate((c: HTMLCanvasElement) => c.height)).toBe(Math.trunc(1888 * s));

        // The new tile stays selected, so the next upload replaces its picture.
        const shown = await defineTileColours(page, 16);
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
        await page.waitForFunction(() => (document.getElementById('input-upload-symbol') as HTMLInputElement).value === '');
        expect(await tiles(page)).toEqual(pg.tiles);
        expect(await selected(page)).toEqual([16]);
        expect(meanDifference(await defineTileColours(page, 16), shown), 'tile 16 shows another picture').toBeGreaterThan(40);
        // Unselected, tile 16 looks like tile 2, which also shows custom-1.
        await clickCanvas(page, EMPTY);
        expect(await selected(page)).toEqual([]);
        expect(meanDifference(await defineTileColours(page, 16), await defineTileColours(page, 2))).toBeLessThan(3);
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });

    test('custom picture (board mode, through Upload Image): first tile 220 px at 5% in, the next under it', async ({ page }) => {
        await startBoard(page);
        const upload = async (file: string) => {
            const chooser = page.waitForEvent('filechooser');
            await page.locator('#btn-upload-symbol').click();
            await (await chooser).setFiles(fixtureFile(file));
        };
        await page.locator('#define-symbols-view details > summary').click();
        await upload('pictures/custom-1.png');
        await expect.poll(async () => (await tiles(page)).length).toBe(1);
        expect(await tiles(page)).toEqual([{ x: 40, y: 56, width: 220, height: 220, direction: '', custom: true }]);
        expect(await selected(page)).toEqual([0]);

        // Still selected: the second picture replaces the first.
        const shown = await defineTileColours(page, 0);
        await upload('pictures/custom-2.png');
        await page.waitForFunction(() => (document.getElementById('input-upload-symbol') as HTMLInputElement).value === '');
        expect(await tiles(page)).toEqual([{ x: 40, y: 56, width: 220, height: 220, direction: '', custom: true }]);
        expect(meanDifference(await defineTileColours(page, 0), shown), 'tile 0 shows another picture').toBeGreaterThan(40);

        // One tile counts as a full row, so the next starts a new row.
        await page.locator('#define-canvas').click({ position: await canvasPosition(page, { x: 600, y: 900 }) });
        await upload('pictures/custom-2.png');
        await expect.poll(async () => (await tiles(page)).length).toBe(2);
        expect((await tiles(page))[1]).toEqual({ x: 40, y: 309, width: 220, height: 220, direction: '', custom: true });
        expect(await hook(page, 'getPages')).toMatchObject([{ width: 794, height: 1123 }]);
        // Unselected, tile 0 looks like tile 1, which also shows custom-2. The two sit
        // at different sub-pixel positions of a canvas whose size follows the layout,
        // so a few single-pixel samples on the ring's edge differ: the mean difference
        // is 0.0 to 4.7 across window widths of 1000 to 1920 px, and which of those
        // 1280 px gives depends on the layout. Another picture differs by more than 40
        // (above), so 10 still tells them apart.
        await clickCanvas(page, EMPTY);
        expect(await selected(page)).toEqual([]);
        expect(meanDifference(await defineTileColours(page, 0), await defineTileColours(page, 1))).toBeLessThan(10);
        // Known defect: see known-defects/project-undo-settings.spec.ts, "one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back".
    });
});
