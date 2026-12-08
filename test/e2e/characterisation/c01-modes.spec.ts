// Row 1: the two modes. Karaoke (Start Project) renders the uploaded board,
// detects its tiles and starts the five-step flow; board mode (Create Symbol
// Board) ignores the uploads and opens a blank page with its own tools and
// downloads.

import JSZip from 'jszip';
import { test, expect } from '../support/test';
import { captureDownload, hook, openApp } from '../support/app';
import { createProject } from '../support/fixtures';
import { acceptDialog, chooseFiles, defineReady, fixtureFile, startBoard } from './upload-define-helpers';

/** Each stepper button as [classes, disabled, dot text]. */
function stepper(page: import('@playwright/test').Page) {
    return page.locator('#progress-stepper .stepper-step').evaluateAll((els) =>
        els.map((e) => [e.className, (e as HTMLButtonElement).disabled, e.querySelector('.step-dot')!.textContent]));
}

/** Size of a PNG held in a buffer, read from its IHDR chunk. */
const pngSize = (b: Buffer) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });

test.describe('@C01 karaoke mode', () => {
    test('Start Project renders each PDF page at 2x, detects its tiles and opens the Define view with the karaoke tools', async ({ page }) => {
        await openApp(page);
        await page.locator('#input-song-title').fill('Karaoke');
        await chooseFiles(page, [fixtureFile('boards/two-page.pdf'), fixtureFile('audio/song8-full-44k.wav')]);
        await createProject(page);
        await defineReady(page);

        expect(await hook(page, 'getView')).toEqual({ view: 'define-symbols-view', mode: 'karaoke', page: 0, title: 'Karaoke' });
        const pages = await hook(page, 'getPages');
        // 595.28 x 841.89 pt at scale 2, truncated to whole pixels.
        expect(pages.map((p) => [p.width, p.height, p.tiles.length])).toEqual([[1190, 1683, 9], [1190, 1683, 9]]);
        // Recorded as it is: the loading message is left at its last value.
        await expect(page.locator('#loading-message')).toHaveText('Processed page 2 of 2');
        await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');

        await expect(page.locator('#karaoke-tools')).toBeVisible();
        await expect(page.locator('#board-tools')).toBeHidden();
        await expect(page.locator('#grid-sensitivity-bar')).toBeVisible();
        await expect(page.locator('#btn-goto-order')).toBeVisible();
        await expect(page.locator('#upload-view')).toBeHidden();

        // The page is fitted to the width of the canvas area.
        const fit = await page.locator('#define-symbols-view .stage-main').evaluate((el, w) => el.clientWidth / w, pages[0].width);
        expect((await hook(page, 'getUi')).defineScale).toBeCloseTo(fit, 10);

        // The song is wired to the players.
        await page.waitForFunction(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).readyState >= 1);
        expect(await page.evaluate(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).duration)).toBe(8);

        // Upload is done but can't be reopened; Refine Grid is the current step.
        expect(await stepper(page)).toEqual([
            ['stepper-step done', true, '✓'],
            ['stepper-step active', true, '2'],
            ['stepper-step', true, '3'],
            ['stepper-step', true, '4'],
            ['stepper-step', true, '5'],
        ]);
    });

    test('Next: Set Order moves on with no check, and the stepper leads back to Refine Grid', async ({ page }) => {
        await openApp(page);
        await chooseFiles(page, [fixtureFile('boards/a4p-4x4.pdf'), fixtureFile('audio/song8-full-44k.wav')]);
        await createProject(page);
        await page.locator('#btn-goto-order').click();
        await expect.poll(async () => (await hook(page, 'getView')).view).toBe('order-view');
        expect(await stepper(page)).toEqual([
            ['stepper-step done', true, '✓'],
            ['stepper-step done', false, '✓'],
            ['stepper-step active', true, '3'],
            ['stepper-step', true, '4'],
            ['stepper-step', true, '5'],
        ]);
        expect((await hook(page, 'getOrder')).steps).toEqual([]);

        await page.locator('#progress-stepper .stepper-step[data-step-view="define-symbols-view"]').click();
        await defineReady(page);
        expect((await hook(page, 'getView')).mode).toBe('karaoke');
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(16);
        await expect(page.locator('#karaoke-tools')).toBeVisible();
    });
});

test.describe('@C01 board mode', () => {
    test('Create Symbol Board opens a blank 794 x 1123 page with the board tools, ignoring the uploads', async ({ page }) => {
        await openApp(page);
        await page.locator('#input-song-title').fill('Board');
        await chooseFiles(page, [fixtureFile('boards/a4p-4x4.pdf'), fixtureFile('audio/song8-full-44k.wav')]);
        await page.locator('#btn-create-board').click();
        await defineReady(page);

        expect(await hook(page, 'getView')).toEqual({ view: 'define-symbols-view', mode: 'board', page: 0, title: 'Board' });
        expect(await hook(page, 'getPages')).toEqual([{ width: 794, height: 1123, sequence: [], tiles: [] }]);
        // The uploads stay where they were, unused.
        expect(await hook(page, 'getFiles')).toEqual({ pdf: 'a4p-4x4.pdf', images: [], vocal: 'song8-full-44k.wav', backing: null });

        await expect(page.locator('#board-tools')).toBeVisible();
        await expect(page.locator('#karaoke-tools')).toBeHidden();
        await expect(page.locator('#grid-sensitivity-bar')).toBeHidden();
        await expect(page.locator('#btn-goto-order')).toBeHidden();
        await expect(page.locator('#progress-stepper')).toBeHidden();
        await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 1');
        const fit = await page.locator('#define-symbols-view .stage-main').evaluate((el) => el.clientWidth / 794);
        expect((await hook(page, 'getUi')).defineScale).toBeCloseTo(fit, 10);
    });

    test('Create Symbol Board works with nothing uploaded', async ({ page }) => {
        await startBoard(page);
        await expect(page.locator('#generate-button')).toBeDisabled();
        expect(await hook(page, 'getView')).toMatchObject({ view: 'define-symbols-view', mode: 'board' });
        expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: null, backing: null });
    });

    test('the board downloads: a PDF of the page, and a ZIP of tile images that needs at least one tile', async ({ page }) => {
        await startBoard(page, 'My Board');
        // Recorded as it is: both downloads have fixed names; unlike the other
        // outputs they do not take the project name (projectFileBase).

        expect(await acceptDialog(page, () => page.locator('#btn-download-zip').click()))
            .toEqual({ type: 'alert', message: 'No symbols to download.' });

        // The PDF needs no tiles.
        const empty = await captureDownload(page, () => page.locator('#btn-download-pdf').click());
        expect(empty.name).toBe('symbol-board.pdf');
        expect(empty.buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');

        await page.locator('#btn-add-tile').click();
        await page.locator('#define-canvas').click({ position: { x: 4, y: 4 } });   // clears the selection
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(2);

        const zip = await captureDownload(page, () => page.locator('#btn-download-zip').click());
        expect(zip.name).toBe('symbol_images.zip');
        const entries = (await JSZip.loadAsync(zip.buffer)).files;
        expect(Object.keys(entries)).toEqual(['symbol_1.png', 'symbol_2.png']);
        // One image per tile, at the tile's size in page pixels.
        const sizes = await Promise.all(Object.values(entries).map(async (e) => pngSize(await e.async('nodebuffer'))));
        const tiles = (await hook(page, 'getPages'))[0].tiles;
        expect(sizes).toEqual(tiles.map((t) => ({ w: Math.trunc(t.width), h: Math.trunc(t.height) })));

        const pdf = await captureDownload(page, () => page.locator('#btn-download-pdf').click());
        expect(pdf.name).toBe('symbol-board.pdf');
    });
});
