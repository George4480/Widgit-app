// Row 5: the Define (Refine Grid) view's tools. Each test checks the tool's
// effect through the hook (getPages, getUi, getView). The tools that change no
// tile (select, marquee, match colour, zoom, pan, change page) are checked to
// take no undo snapshot; Fill and the sensitivity slider, which take one, are in
// c04-detection.spec.ts. The edits (move, resize, delete, clear page, Add Tile,
// custom pictures) take none today, a known defect: see
// known-defects/project-undo-settings.spec.ts.

import { test, expect } from '../support/test';
import { hook, saveProject, undoInfo } from '../support/app';
import { contrastRatio, parseColour } from '../support/colour';
import {
    acceptDialog, canvasPosition, clickCanvas, clickTile, defineReady, defineTileColours, deleteButton, dragCanvas,
    fixtureFile, makePng, meanDifference, openOrder, pagePerClientPx, shownPage, startBoard, startKaraoke, tileCentre,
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
        await expect(deleteButton(page)).toHaveText('Delete 1 selected');
        expect(await hook(page, 'getUi')).toMatchObject({ dragAction: 'none', isDragging: false });

        await clickTile(page, 2, ['Shift']);
        expect(await selected(page)).toEqual([1, 2]);
        await expect(deleteButton(page)).toHaveText('Delete 2 selected');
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
        await expect(deleteButton(page)).toHaveText('Delete');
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
        await expect(deleteButton(page)).toHaveText('Delete 2 selected');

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
        await expect(deleteButton(page)).toHaveText('Delete');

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
        await expect(deleteButton(page)).toHaveText('Delete 3 selected');

        // It only adds, and it matches the tile selected first.
        await clickTile(page, 4);
        await clickTile(page, 0, ['Shift']);
        await page.locator('#btn-select-matching-color').click();
        expect(await selected(page)).toEqual([0, 4, 12]);
        expect(await depth(page)).toBe(d0);
    });

    // KD110 (found on a board of cards, where the first card placed is selected): the count used to be written as the
    // tool's whole content, "Delete Selected (1)", which took out its picture and its word and did not fit the card.
    test('the Delete tool stays a picture with its word under it whatever is selected; its name says how many', async ({ page }) => {
        await startKaraoke(page, { board: 'two-page' });
        const del = deleteButton(page);
        /** The tool as it is seen: its picture, its word and where the word is, its size, and anything wider than it. */
        const card = () => del.evaluate((b: HTMLElement) => {
            const box = b.getBoundingClientRect();
            const pic = b.querySelector<SVGElement>('.rail-ico svg');
            const word = b.querySelector<HTMLElement>('.rail-lbl');
            const count = b.querySelector<HTMLElement>('.rail-count')?.getBoundingClientRect();   // made when first needed
            const shown = (r: DOMRect) => r.width > 0 && r.height > 0;
            return {
                picture: pic ? pic.querySelector('use')!.getAttribute('href') : null,
                pictureInCard: !!pic && shown(pic.getBoundingClientRect()) && pic.getBoundingClientRect().top >= box.top && pic.getBoundingClientRect().bottom <= box.bottom,
                word: word ? word.textContent : null,
                wordUnderCard: !!word && shown(word.getBoundingClientRect()) && word.getBoundingClientRect().top >= box.bottom,
                wordCut: !!word && word.scrollWidth > word.clientWidth,
                size: [box.width, box.height],
                wider: b.scrollWidth > b.clientWidth,   // across only: the word hangs under the card by design
                countInSight: !!count && (count.width > 1 || count.height > 1),
                hint: b.title,
            };
        });
        const asDrawn = await card();
        expect(asDrawn).toEqual({
            picture: '#pi-bin', pictureInCard: true, word: 'Delete', wordUnderCard: true, wordCut: false,
            size: [asDrawn.size[0], asDrawn.size[0]], wider: false, countInSight: false, hint: 'Delete selected tile',
        });
        await expect(del).toHaveAccessibleName('Delete');

        // One tile, several, a colour's worth, none: the card is the same card each time.
        await clickTile(page, 1);
        expect(await card()).toEqual(asDrawn);
        await expect(del).toHaveAccessibleName('Delete 1 selected');
        await expect(del).toHaveText('Delete 1 selected');   // the tool's own text, read without its layout: the words do not run together
        await clickTile(page, 2, ['Shift']);
        expect(await card()).toEqual(asDrawn);
        await expect(del).toHaveAccessibleName('Delete 2 selected');
        await page.locator('#btn-select-matching-color').click();
        const matched = (await selected(page)).length;
        expect(matched).toBeGreaterThan(2);
        expect(await card()).toEqual(asDrawn);
        await expect(del).toHaveAccessibleName(`Delete ${matched} selected`);

        // Turning the page lets go of the selection, and the name says so.
        await page.locator('#btn-next-page').click();
        await defineReady(page);
        expect(await selected(page)).toEqual([]);
        expect(await card()).toEqual(asDrawn);
        await expect(del).toHaveAccessibleName('Delete');

        // Pressing it takes what was selected, and leaves the card as it was.
        await clickTile(page, 4);
        await clickTile(page, 5, ['Shift']);
        await expect(del).toHaveAccessibleName('Delete 2 selected');
        await del.click();
        expect((await hook(page, 'getPages'))[1].tiles).toHaveLength(7);
        expect(await card()).toEqual(asDrawn);
        await expect(del).toHaveAccessibleName('Delete');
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
        await expect(deleteButton(page)).toHaveText('Delete');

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
        await expect(deleteButton(page)).toHaveText('Delete 1 selected');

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
        // custom-2.png is square, so it is fitted inside the 246 x 319 slot, centred in it, instead of stretched to it.
        expect(pg.tiles[16]).toEqual({ x: 69, y: 1535 + (319 - 246) / 2, width: 246, height: 246, direction: '', custom: true });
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
        // Unselected, tile 16 looks like tile 2, which also shows custom-1. Tile 2 is portrait and custom-1 square, so
        // since slice B2 (KD52) the picture is fitted in the middle of tile 2, not stretched to it: compare where it is.
        await clickCanvas(page, EMPTY);
        expect(await selected(page)).toEqual([]);
        expect(meanDifference(await defineTileColours(page, 16, 1), await defineTileColours(page, 2, 1))).toBeLessThan(3);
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

// "Keep picture shape": a round toggle over the middle of the one selected tile that carries a picture of its own.
// On (the default), dragging the corner handle keeps the picture's shape; off, the box is resized freely.
test.describe('@C05 Define view: keep picture shape', () => {
    const picture = (name: string, w: number, h: number) => ({
        name, mimeType: 'image/png',
        buffer: makePng(w, h, (x, y) => [Math.floor((x * 255) / w), Math.floor((y * 255) / h), 90]),
    });
    const WIDE = () => picture('wide.png', 300, 100);   // three times as wide as tall
    const TALL = () => picture('tall.png', 100, 300);
    const toggle = (page: Page) => page.locator('#btn-keep-shape');
    // Undo and Redo empty the pages and put them back a picture at a time, so a read that polls for the result can land
    // in between: these answer "not yet" there instead of throwing.
    const keeps = async (page: Page, tile: number, pageIndex = 0) => (await hook(page, 'getKeepShape'))[pageIndex]?.[tile];
    const boxAt = async (page: Page, tile: number, pageIndex = 0) => (await hook(page, 'getPages'))[pageIndex]?.tiles[tile];
    const undo = (page: Page) => page.locator('#btn-global-undo');
    const redo = (page: Page) => page.locator('#btn-global-redo');
    const shape = (t: { width: number; height: number }) => t.width / t.height;

    /** Add a picture as a new tile (nothing selected, so the upload adds one); returns its index. */
    async function addPicture(page: Page, file: ReturnType<typeof picture>): Promise<number> {
        await clickCanvas(page, EMPTY);
        const n = (await tiles(page)).length;
        await page.locator('#input-upload-symbol').setInputFiles(file);
        await expect.poll(async () => (await tiles(page)).length).toBe(n + 1);
        await page.waitForFunction(() => (document.getElementById('input-upload-symbol') as HTMLInputElement).value === '');
        await expect(toggle(page)).toBeVisible();
        return n;
    }
    /** Drag the selected tile's corner handle by a page-pixel offset. */
    async function dragCorner(page: Page, tile: number, dx: number, dy: number) {
        const t = (await tiles(page))[tile];
        const from = { x: t.x + t.width, y: t.y + t.height };
        await dragCanvas(page, from, { x: from.x + dx, y: from.y + dy });
    }

    test('the toggle is there for one selected tile that carries its own picture, and for nothing else', async ({ page }) => {
        await startKaraoke(page);
        await expect(toggle(page)).toBeHidden();                      // nothing selected
        await clickTile(page, 1);
        await expect(toggle(page)).toBeHidden();                      // a tile cut from the board has no picture of its own
        const added = await addPicture(page, WIDE());
        await expect(toggle(page)).toBeVisible();
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
        await expect(toggle(page)).toHaveAccessibleName('Keep picture shape');
        await clickTile(page, 1, ['Shift']);
        expect(await selected(page)).toEqual([1, added]);
        await expect(toggle(page)).toBeHidden();                      // two selected
        await clickCanvas(page, EMPTY);
        await expect(toggle(page)).toBeHidden();                      // none selected again
        await clickTile(page, added);
        await expect(toggle(page)).toBeVisible();
    });

    test('adding a picture fits its own shape inside the grid slot, instead of stretching it to the slot', async ({ page }) => {
        await startKaraoke(page);
        // The next slot on this board is 246 x 319 px.
        const wide = await addPicture(page, WIDE());
        let t = (await tiles(page))[wide];
        expect(shape(t)).toBeCloseTo(3, 1);
        expect(t.width).toBeLessThanOrEqual(246.01);
        expect(t.height).toBeLessThanOrEqual(319.01);
        expect(t.width).toBeCloseTo(246, 1);                          // as large as the slot allows
        const tall = await addPicture(page, TALL());
        t = (await tiles(page))[tall];
        expect(shape(t)).toBeCloseTo(1 / 3, 2);
        expect(t.height).toBeCloseTo(319, 1);
        expect(t.width).toBeLessThanOrEqual(246.01);
    });

    test('on, dragging the handle keeps the picture\'s shape (within 1%, never under 10 px); off, width and height change on their own', async ({ page }) => {
        await startKaraoke(page);
        const idx = await addPicture(page, WIDE());
        const moves: [number, number][] = [[40, 5], [-30, 70], [12, -9], [-60, -4], [8, 30]];
        for (const [dx, dy] of moves) {
            await dragCorner(page, idx, dx, dy);
            const t = (await tiles(page))[idx];
            expect(Math.abs(shape(t) / 3 - 1), `after ${dx},${dy}: ${t.width} x ${t.height}`).toBeLessThan(0.01);
            expect(Math.min(t.width, t.height)).toBeGreaterThanOrEqual(10);
        }
        // Off: the same kind of drag changes the two sides independently.
        await toggle(page).click();
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
        expect(await keeps(page, idx)).toBe(false);
        const before = (await tiles(page))[idx];
        await dragCorner(page, idx, 30, 0);
        const after = (await tiles(page))[idx];
        expect(after.width).toBeGreaterThan(before.width + 10);
        expect(after.height).toBeCloseTo(before.height, 3);
    });

    test('pressing it neither moves nor deselects the tile, and Undo and Redo bring back the box and the toggle', async ({ page }) => {
        await startKaraoke(page);
        const idx = await addPicture(page, WIDE());
        const start = (await tiles(page))[idx];
        await toggle(page).click();                                   // off
        expect(await keeps(page, idx)).toBe(false);
        expect((await tiles(page))[idx]).toEqual(start);              // nothing moved
        expect(await selected(page)).toEqual([idx]);                  // still selected
        await expect(undo(page)).toBeEnabled();
        await undo(page).click();                                     // one Undo takes the press back
        await expect.poll(async () => keeps(page, idx)).toBe(true);
        expect((await tiles(page))[idx]).toEqual(start);
        await redo(page).click();
        await expect.poll(async () => keeps(page, idx)).toBe(false);
        // Free resize, then on again: the picture's shape is put back inside the box it has been given.
        await dragCorner(page, idx, 0, 60);
        const free = (await tiles(page))[idx];
        expect(shape(free)).toBeLessThan(2.9);
        await toggle(page).click();
        expect(await keeps(page, idx)).toBe(true);
        const fitted = (await tiles(page))[idx];
        expect(shape(fitted)).toBeCloseTo(3, 1);
        expect(fitted.width).toBeLessThanOrEqual(free.width + 0.01);
        expect(fitted.height).toBeLessThanOrEqual(free.height + 0.01);
        expect(await selected(page)).toEqual([idx]);
        await undo(page).click();                                     // back to the box before the press, with it off
        await expect.poll(async () => boxAt(page, idx)).toEqual(free);
        expect(await keeps(page, idx)).toBe(false);
        await redo(page).click();
        await expect.poll(async () => boxAt(page, idx)).toEqual(fitted);
        expect(await keeps(page, idx)).toBe(true);
    });

    test('keyboard: Tab reaches it, Space and Enter toggle it, and aria-pressed follows', async ({ page }) => {
        await startKaraoke(page);
        const idx = await addPicture(page, WIDE());
        await page.locator('#btn-prev-page').focus();
        let reached = false;
        for (let i = 0; i < 60 && !reached; i++) {
            await page.keyboard.press('Tab');
            reached = await page.evaluate(() => document.activeElement?.id === 'btn-keep-shape');
        }
        expect(reached, 'Tab reaches the toggle').toBe(true);
        await page.keyboard.press('Space');
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
        expect(await keeps(page, idx)).toBe(false);
        await page.keyboard.press('Enter');
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
        expect(await keeps(page, idx)).toBe(true);
        expect(await selected(page)).toEqual([idx]);
    });

    test('replacing a tile\'s picture keeps its box; the toggle starts on, so the first resize gives the box the picture\'s shape', async ({ page }) => {
        await startKaraoke(page);
        const before = (await tiles(page))[2];
        await clickTile(page, 2);
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));   // 240 x 240
        await expect.poll(async () => (await tiles(page))[2].custom).toBe(true);
        const replaced = (await tiles(page))[2];
        expect([replaced.x, replaced.y, replaced.width, replaced.height]).toEqual([before.x, before.y, before.width, before.height]);
        await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
        await dragCorner(page, 2, 6, 0);
        expect(shape((await tiles(page))[2])).toBeCloseTo(1, 1);
    });

    test('the button stays over the middle of the tile when the board is zoomed and panned, and on a phone', async ({ page }) => {
        const centreGap = async (idx: number) => {
            const t = (await tiles(page))[idx];
            const pg = await shownPage(page);
            const box = (await page.locator('#define-canvas').boundingBox())!;
            const want = { x: box.x + ((t.x + t.width / 2) * box.width) / pg.width, y: box.y + ((t.y + t.height / 2) * box.height) / pg.height };
            const b = (await toggle(page).boundingBox())!;
            return Math.hypot(b.x + b.width / 2 - want.x, b.y + b.height / 2 - want.y);
        };
        await startKaraoke(page);
        const idx = await addPicture(page, WIDE());
        expect(await centreGap(idx)).toBeLessThan(2);
        await page.locator('#btn-zoom-in').click();
        await page.locator('#btn-zoom-in').click();
        await expect.poll(() => centreGap(idx)).toBeLessThan(2);
        await page.locator('#define-canvas-container').evaluate((c) => { c.scrollTop = 40; c.scrollLeft = 30; });
        await expect.poll(() => centreGap(idx)).toBeLessThan(2);
        await page.setViewportSize({ width: 390, height: 800 });
        await expect.poll(() => centreGap(idx)).toBeLessThan(2);
        const b = (await toggle(page).boundingBox())!;
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    });

    test('its ring, halo and picture read against its face', async ({ page }) => {
        await startKaraoke(page);
        await addPicture(page, WIDE());
        const colours = () => toggle(page).evaluate((el) => {
            const cs = getComputedStyle(el);
            return { ring: cs.borderTopColor, face: cs.backgroundColor, halo: cs.boxShadow.match(/rgba?\([^)]*\)/)![0] };
        });
        for (const mode of ['the one theme']) {
            const c = await colours();
            // The ring is ink on the white halo, and the picture's ink strokes sit on the face: both are well over 3:1.
            expect(contrastRatio(parseColour(c.ring), parseColour(c.halo)), `${mode}: ring on halo`).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(parseColour(c.ring), parseColour(c.face)), `${mode}: picture and ring on face`).toBeGreaterThanOrEqual(3);
        }
    });

    test('it is not saved: a saved project carries no trace of it', async ({ page }) => {
        await startKaraoke(page);
        const idx = await addPicture(page, WIDE());
        await toggle(page).click();
        expect(await keeps(page, idx)).toBe(false);
        const saved = await saveProject(page);
        expect(saved.buffer.toString('utf8')).not.toMatch(/keepShape|keep-shape/i);
    });
});
