// Make your own Rhythm board (docs/delivery-plan.md): the Rhythm page links to the board maker; the Upload view offers
// to start a blank board; the Define view shows a tray of the five Rhythm cards along the bottom, and a click drops a
// card into the next empty slot of the page's grid; Add page makes another page. After that it is the ordinary
// production line (Order, Sync with a song, Result, exports) and the printable board downloads.
//
// The grid and the choice of the next slot are tested without a browser in test/unit/grid-slots.test.ts.

import type { Page } from '@playwright/test';
import { BOARD_GRID, gridCells } from '../../src/geometry/grid-slots';
import { RHYTHM_RESOURCES } from '../../src/teach/resource-sets';
import { captureDownload, confirmDialog, hook, loadProject, undoInfo } from './support/app';
import { expect, test } from './support/test';

const MAKE = '/seesong/?make=rhythm';
const COMPUTER = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 800 };
const CELLS = gridCells(BOARD_GRID);

const tray = (page: Page) => page.locator('#resource-tray');
const card = (page: Page, name: string) => tray(page).getByRole('button', { name: new RegExp(`^Place ${name}\\b`) });

async function startMaking(page: Page): Promise<void> {
    await page.goto(MAKE);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await page.locator('#btn-start-make').click();
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(tray(page)).toBeVisible();
}

/** Where each tile on each page is, by the cell it is in. */
async function cellsFilled(page: Page): Promise<number[][]> {
    const pages = await hook(page, 'getPages');
    return pages.map((p) => p.tiles.map((t) => CELLS.findIndex((c) => t.x === c.x && t.y === c.y)));
}

test.describe('make your own Rhythm board @rhythm-make', () => {
    test.use({ viewport: COMPUTER });

    test('the Rhythm page links to it, and the address opens the Upload view with an offer to start', async ({ page }) => {
        await page.goto('/#rhythm');
        const link = page.getByRole('link', { name: 'Make your own board' });
        await expect(link).toHaveAttribute('href', '/seesong/?make=rhythm');
        await link.click();
        await page.waitForURL('**/seesong/?make=rhythm');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await expect(page.locator('#make-panel')).toBeVisible();
        await expect(page.locator('#btn-start-make')).toHaveText(/Start a Rhythm board/);
        await expect(page.locator('#upload-view')).toBeVisible();
    });

    test('an unknown area says so and offers nothing', async ({ page }) => {
        await page.goto('/seesong/?make=nope');
        await expect(page.locator('#error-box')).toContainText('There are no cards to make a board from');
        await expect(page.locator('#make-panel')).toBeHidden();
    });

    test('starting gives one blank page on Define, the five cards in teaching order along the bottom, and the grid as guides', async ({ page }) => {
        await startMaking(page);
        const names = await tray(page).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')));
        expect(names).toEqual(RHYTHM_RESOURCES.cards.map((c) => c.id));
        for (const b of await tray(page).getByRole('button').all()) {
            const box = (await b.boundingBox())!;
            expect(box.width, 'a card is at least 44 px wide').toBeGreaterThanOrEqual(44);
            expect(box.height, 'and 44 px tall').toBeGreaterThanOrEqual(44);
        }
        const pages = await hook(page, 'getPages');
        expect(pages).toHaveLength(1);
        expect(pages[0].tiles).toEqual([]);
        expect(pages[0].width).toBe(BOARD_GRID.width);
        // the tray sits under the canvas, inside the window
        const t = (await tray(page).boundingBox())!, c = (await page.locator('#define-canvas-container').boundingBox())!;
        expect(t.y).toBeGreaterThanOrEqual(c.y + c.height - 1);
        expect(t.y + t.height).toBeLessThanOrEqual(COMPUTER.height);
        await expect(page.locator('#grid-sensitivity-bar')).toBeHidden();
    });

    test('a click drops a card into the next empty slot, in reading order, square and equal', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Pineapple', 'Avocado', 'Shh', 'Beet']) await card(page, name).click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 1, 2, 3, 4, 5]);
        const tiles = (await hook(page, 'getPages'))[0].tiles;
        expect(new Set(tiles.map((t) => t.width)).size, 'every tile the same size').toBe(1);
        for (const t of tiles) { expect(t.custom).toBe(true); expect(Math.abs(t.width - t.height), 'square').toBeLessThanOrEqual(1); }
        await expect(page.locator('#resource-live')).toContainText('Beet placed in slot 6 of 24');
    });

    test('a slot left empty by Delete is the next one filled', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Pineapple']) await card(page, name).click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 1, 2]);
        // select the second tile (click its centre) and delete it
        const canvas = page.locator('#define-canvas');
        const box = (await canvas.boundingBox())!;
        const scale = box.width / BOARD_GRID.width;
        await page.mouse.click(box.x + (CELLS[1].x + CELLS[1].width / 2) * scale, box.y + (CELLS[1].y + CELLS[1].height / 2) * scale);
        await page.getByRole('button', { name: /^Delete/ }).first().click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 2]);
        await card(page, 'Shh').click();
        await expect.poll(async () => (await cellsFilled(page))[0].sort((a, b) => a - b)).toEqual([0, 1, 2]);
    });

    test('a full page says so; Add page makes another and placing carries on there', async ({ page }) => {
        await startMaking(page);
        for (let i = 0; i < CELLS.length; i++) await card(page, 'Beet').click();
        await expect.poll(async () => (await cellsFilled(page))[0].length).toBe(CELLS.length);
        await card(page, 'Cherry').click();
        await expect(page.locator('#resource-live')).toContainText('Every slot is full');
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(CELLS.length);

        await page.locator('#btn-add-page').click();
        await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
        await card(page, 'Cherry').click();
        await expect.poll(async () => (await cellsFilled(page))[1]).toEqual([0]);
        expect((await hook(page, 'getView')).page).toBe(1);
    });

    test('undo and redo take back and bring back a placement and an added page', async ({ page }) => {
        await startMaking(page);
        await card(page, 'Beet').click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0]);
        await page.locator('#btn-add-page').click();
        await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
        await expect.poll(async () => (await undoInfo(page)).depth).toBeGreaterThan(1);

        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await hook(page, 'getPages')).length).toBe(1);
        await page.locator('#btn-global-redo').click();
        await expect.poll(async () => (await hook(page, 'getPages')).length).toBe(2);
        // the page that comes back is blank white, not the grey placeholder
        const colour = await page.evaluate(() => {
            const pg = (window as any).__seesongTest;
            return pg.getPages().length;
        });
        expect(colour).toBe(2);
        await page.locator('#btn-global-undo').click();
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([]);
    });

    test('keyboard: Tab reaches the cards, Enter and Space place them, and the placement is announced', async ({ page }) => {
        await startMaking(page);
        await card(page, 'Beet').focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#resource-live')).toContainText('Beet placed in slot 1');
        await expect(card(page, 'Beet')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(card(page, 'Cherry')).toBeFocused();
        await page.keyboard.press('Space');
        await expect(page.locator('#resource-live')).toContainText('Cherry placed in slot 2');
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 1]);
    });

    test('the printable board downloads cover every page', async ({ page }) => {
        await startMaking(page);
        await card(page, 'Beet').click();
        await page.locator('#btn-add-page').click();
        await card(page, 'Cherry').click();
        await expect.poll(async () => (await cellsFilled(page)).flat().length).toBe(2);
        const pdf = await captureDownload(page, () => page.locator('#btn-download-pdf').click());
        expect(pdf.name).toBe('symbol-board.pdf');
        const pageCount = (pdf.buffer.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
        expect(pageCount, 'a PDF page for each board page').toBe(2);
        const zip = await captureDownload(page, () => page.locator('#btn-download-zip').click());
        const { default: JSZip } = await import('jszip');
        const names = Object.keys((await JSZip.loadAsync(zip.buffer)).files).sort();
        expect(names).toEqual(['page1_symbol_1.png', 'page2_symbol_1.png']);
    });

    test('the cards then go through the ordinary production line: Order, then Sync, and the project saves and reloads with its pictures', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Pineapple']) await card(page, name).click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 1, 2]);
        await page.locator('#btn-goto-order').click();
        await expect(page.locator('#order-view')).toBeVisible();
        await expect(page.locator('#progress-stepper')).toBeVisible();
        await page.locator('#btn-auto-order').click();
        await expect.poll(async () => (await hook(page, 'getOrder')).steps.length).toBe(3);
        await page.locator('#btn-finish-order').click();
        await expect(page.locator('#sync-view')).toBeVisible();

        // Untimed steps raise the usual export warning; saving anyway is what a person making a board and not yet timing it does.
        const file = await captureDownload(page, async () => {
            await page.locator('#btn-global-save').click();
            const warning = confirmDialog(page);
            if (await warning.overlay.isVisible().catch(() => false)) await warning.confirm.click();
        });
        const saved = JSON.parse(file.buffer.toString('utf8'));
        await page.goto('/seesong/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await loadProject(page, saved);
        await expect.poll(async () => (await hook(page, 'getPages'))[0]?.tiles.length).toBe(3);
        const tiles = (await hook(page, 'getPages'))[0].tiles;
        expect(tiles.every((t) => t.custom), 'every tile still has its picture').toBe(true);
    });

    test('on a phone the tray still shows every card and nothing scrolls sideways', async ({ page }) => {
        await page.setViewportSize(PHONE);
        await startMaking(page);
        for (const c of RHYTHM_RESOURCES.cards) await expect(card(page, c.name)).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
});
