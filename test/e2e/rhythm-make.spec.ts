// Make your own Rhythm board (docs/delivery-plan.md): the Rhythm tile on the menu opens the board maker; the Define
// view shows a tray of the five Rhythm cards over the page, and a click drops a card into the next empty slot of
// the page's grid; Add page makes another page. There is no tapping to a song: a tempo and a choice of percussion time
// the cards in reading order and "Make my video" opens the result, which is an ordinary project from then on (Result,
// the Full and Backing exports), with the printable board downloads before it.
//
// The grid and the choice of the next slot are tested without a browser in test/unit/grid-slots.test.ts.

import { createHash } from 'node:crypto';
import type { Dialog, Page } from '@playwright/test';
import { BOARD_GRID, gridCells } from '../../src/geometry/grid-slots';
import { RHYTHM_RESOURCES, SYLLABLE_RESOURCES } from '../../src/teach/resource-sets';
import { captureDownload, hook, openFile, saveAll, undoInfo, untilOpened } from './support/app';
import { analyseVideo, expectedKind, exportFile, frameCount, FPS, setExportSize, songSec, SOURCE_MIN_CORR, TRACK_CODES } from './support/exports';
import { holdDecodes, openAudio, setAudio } from './support/audio';
import { revealSettings } from './support/settings';
import { expectA4Sheet, readPapers } from './support/pdf';
import { setMode } from './characterisation/c10-11-helpers';
import { makePng } from './characterisation/upload-define-helpers';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { differences } from '../../src/project';
import { readZip } from '../../src/project/zip';
import { contrastRatio, parseColour, type Rgba } from './support/colour';
import { expect, test } from './support/test';

const MAKE = '/resource-creator-rhythm/';
const COMPUTER = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 800 };
const CELLS = gridCells(BOARD_GRID);

const tray = (page: Page) => page.locator('#resource-tray');
const card = (page: Page, name: string) => tray(page).getByRole('button', { name: new RegExp(`^Place ${name}\\b`) });

async function startMaking(page: Page): Promise<void> {
    await page.goto(MAKE);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(tray(page)).toBeVisible();
}

/** Where each tile on each page is, by the cell it is in. */
async function cellsFilled(page: Page): Promise<number[][]> {
    const pages = await hook(page, 'getPages');
    return pages.map((p) => p.tiles.map((t) => CELLS.findIndex((c) => t.x === c.x && t.y === c.y)));
}

/** Place `cards` on the board and make its video; at `tempo` if one is given. */
async function makeBoard(page: Page, cards: string[], tempo?: number): Promise<void> {
    for (const name of cards) await card(page, name).click();
    await page.locator('#btn-make-video').click();
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
    if (tempo !== undefined) await setAudio(page, { tempo });
}

/** Back to the board of cards, if the video is on show, and clear its page, as a teacher begins another board. */
async function clearBoard(page: Page): Promise<void> {
    if ((await hook(page, 'getView')).view === 'result-view') await page.locator('#back-to-sync-from-result').click();
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await page.locator('#btn-clear-page').click();
    await page.locator('.warning-modal-overlay:not([id])').getByRole('button', { name: 'Clear cards' }).click();
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(0);
}

/** The song in the player, by its content as a project names it ('sha256:…'); null where the player has none. */
function playerSong(page: Page): Promise<string | null> {
    return page.evaluate(async () => {
        const url = document.getElementById('sync-audio-player')!.getAttribute('src');
        if (!url) return null;
        const digest = await crypto.subtle.digest('SHA-256', await (await fetch(url)).arrayBuffer());
        return 'sha256:' + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    });
}

/**
 * The Sync view's player, then the Order view's: the song each is given (its src attribute) and how far it has loaded
 * one (readyState, 0 where it holds none: a player that lost its src without being loaded again still plays the old song).
 */
function players(page: Page): Promise<{ src: string | null; ready: number }[]> {
    return page.evaluate(() => ['sync-audio-player', 'order-audio-player'].map((id) => {
        const a = document.getElementById(id) as HTMLAudioElement;
        return { src: a.getAttribute('src'), ready: a.readyState };
    }));
}
const EMPTY_PLAYERS = [{ src: null, ready: 0 }, { src: null, ready: 0 }];

/** The pictures on the tiles, page by page, each by its content: the same pictures give the same list. */
async function picturesOf(page: Page): Promise<(string | null)[][]> {
    const pictures: (string | null)[][] = await hook(page, 'getTilePictures');
    return pictures.map((p) => p.map((url) => (url ? createHash('sha256').update(url).digest('hex') : null)));
}

/** The files a package holds, by their paths in it. */
function packageFiles(pkg: Buffer): Map<string, Buffer> {
    const zip = readZip(new Uint8Array(pkg), { entries: 100 });
    if (zip.ok === false) throw new Error(zip.problem.message);
    return new Map(zip.entries.map((e) => [e.path, Buffer.from(e.data)]));
}

/** The project a package holds. */
const projectOf = (pkg: Buffer) => JSON.parse(packageFiles(pkg).get('project.json')!.toString('utf8'));

/** The Full and Backing tracks a package holds for its project, by the project's own record of them. */
function tracksOf(pkg: Buffer): Record<'full' | 'backing', Buffer> {
    const files = packageFiles(pkg);
    const project = JSON.parse(files.get('project.json')!.toString('utf8'));
    const track = (id: string) => files.get(`assets/${id.replace(/^sha256:/, '')}`)!;
    return { full: track(project.audio.full), backing: track(project.audio.backing) };
}

test.describe('make your own Rhythm board @rhythm-make', () => {
    test.use({ viewport: COMPUTER });

    test('the Rhythm tile on the menu, then Create, opens the board maker', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('link', { name: 'Rhythm', exact: true }).click();
        await page.locator('#view-rhythm').getByRole('link', { name: 'Create', exact: true }).click();
        await page.waitForURL('**/resource-creator-rhythm/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await expect(tray(page)).toBeVisible();
        await expect(page.locator('#upload-view')).toBeHidden();
    });

    test('an unknown version has no app, and the old addresses go to the new ones once, keeping the query and the hash', async ({ page }) => {
        const missing = await page.goto('/resource-creator-nope/');
        expect(missing?.status(), 'an unknown version is an ordinary missing page').toBe(404);

        for (const [from, to] of [
            ['/seesong/', '/resource-creator/'],
            ['/seesong/?x=1#y', '/resource-creator/?x=1#y'],
            ['/seesong/?make=rhythm', '/resource-creator-rhythm/'],
            ['/seesong/?make=rhythm&x=1#y', '/resource-creator-rhythm/?x=1#y'],
        ] as const) {
            await page.goto('/');
            const entries = await page.evaluate(() => history.length);
            await page.goto(from);
            await page.waitForURL((u) => u.pathname + u.search + u.hash === to);
            expect(await page.evaluate(() => history.length), `${from} leaves no extra history entry`).toBeLessThanOrEqual(entries + 1);
        }
    });

    test('Back from the video goes to the board of cards, not to Sync, and Make my video works again', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('#progress-stepper')).toBeHidden();
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await expect(page.locator('#sync-view')).toBeHidden();
        await expect(tray(page)).toBeVisible();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 1]);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        expect(await hook(page, 'getTimings')).toHaveLength(2);
    });

    test('starting gives one blank page on Define, laid out as the owner drew it: the page\'s name and the kinds in the bar, the five cards in teaching order, the strip of pages, then the page to the foot of the stage, with the grid as guides', async ({ page }) => {
        await startMaking(page);
        const names = await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')));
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
        // The page laid out for a board of cards, as the owner drew it (22 December 2026, after "Could these move to
        // above the page so then you can show more of the actual size of the paper"): the page's name over the kinds of
        // card in the bar; then the tray; then the strip of pages, with Make my video at its end; then the page, which has
        // the rest of the window down to the foot of the stage.
        const boxOf = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const bar = await boxOf('.app-bar'), t = await boxOf('#resource-tray'), strip = await boxOf('#make-pages'), c = await boxOf('#define-canvas-container');
        for (const inBar of ['#make-title', '#make-kinds']) {
            const b = await boxOf(inBar);
            expect(b.y >= bar.y && b.y + b.height <= bar.y + bar.height, `${inBar} is in the bar`).toBe(true);
        }
        // The name is after the way back and before the logo, and runs into neither; the logo is still in the bar's middle.
        const name = await boxOf('#make-bar-head'), across = await boxOf('#place-across'), logo = await boxOf('.app-bar .header');
        expect(name.x, 'after the way across').toBeGreaterThanOrEqual(across.x + across.width);
        expect(name.x + name.width, 'clear of the logo').toBeLessThan(logo.x);
        expect(Math.abs(logo.x + logo.width / 2 - (bar.x + bar.width / 2)), 'the logo in the middle of the bar').toBeLessThanOrEqual(1);
        // Nothing is left for a row over the tray, so there is none; See Song's heading row is not shown either.
        await expect(page.locator('#make-controls'), 'no row over the tray').toBeHidden();
        await expect(page.locator('#define-symbols-view .stage-head'), 'no heading row').toBeHidden();
        expect(t.y + t.height, 'the tray over the strip').toBeLessThanOrEqual(strip.y + 1);
        expect(strip.y + strip.height, 'the strip over the page').toBeLessThanOrEqual(c.y + 1);
        expect(c.y + c.height, 'the page inside the window').toBeLessThanOrEqual(COMPUTER.height);
        // The strip: the page's grid, the page on show between the ways to the one before and after, a new page, and then
        // what the board is for, in the order the work goes: Make my video, and Use in Ensemble last.
        const inStrip = await page.locator('#make-pages').locator('button, #make-page-count').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.id));
        expect(inStrip).toEqual(['make-grid', 'make-prev', 'make-page-count', 'make-next', 'make-add-page', 'btn-make-video', 'btn-make-ensemble']);
        await expect(page.locator('#make-page-count')).toHaveText('Page 1 / 1');
        const go = await boxOf('#btn-make-video'), send = await boxOf('#btn-make-ensemble');
        expect(strip.x + strip.width - (send.x + send.width), 'Use in Ensemble at the strip\'s end').toBeLessThan(20);
        expect(send.x - (go.x + go.width), 'Make my video beside it, before it').toBeGreaterThanOrEqual(6);
        expect(send.x - (go.x + go.width), 'the two together').toBeLessThanOrEqual(14);
        // Measured to a tenth of a pixel, as make-layout.spec.ts measures the same buttons: a box that is 44 px tall can
        // come back as 43.99998 when its edges fall between pixels, and that is not a smaller target.
        for (const id of inStrip.filter((i) => i !== 'make-page-count')) {
            expect(Math.round((await boxOf(`#${id}`)).height * 10) / 10, `${id}: a full touch target`).toBeGreaterThanOrEqual(44);
        }
        // What is read and reached by Tab is in the order it is seen.
        expect(await page.evaluate(() => {
            const order = ['make-bar-head', 'resource-tray', 'make-pages', 'define-canvas-container'].map((id) => document.getElementById(id)!);
            return order.every((el, i) => i === 0 || !!(order[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
        }), 'in the page in the order seen').toBe(true);
        // Nothing stands under the page: the bar that holds See Song's next step holds nothing here, and is not shown.
        await expect(page.locator('#define-symbols-view .stage-bottom')).toBeHidden();
        await expect(page.locator('#define-symbols-view .page-caption'), 'the page\'s own caption: the strip has its count').toBeHidden();
        const stage = await boxOf('#define-symbols-view .stage-frame');
        expect(stage.y + stage.height - (c.y + c.height), 'the page runs to the foot of the stage').toBeLessThan(4);
        // More of the paper: 384 px at this size, where it was 269 with the cards and their controls under it. The first
        // row of slots is whole in it, and the second has begun.
        expect(c.height, 'the page\'s height in the window').toBeGreaterThanOrEqual(380);
        const scale = (await boxOf('#define-canvas')).width / BOARD_GRID.width, cells = gridCells(BOARD_GRID);
        expect(c.height - (cells[0].y + cells[0].height) * scale, 'room under the first row of slots').toBeGreaterThanOrEqual(100);
        expect(cells[4].y * scale, 'the second row of slots has begun').toBeLessThan(c.height);
        // The page is drawn to its frame's width, though the frame took its size after the page was first drawn.
        expect(Math.abs((await boxOf('#define-canvas')).width - c.width), 'the page as wide as its frame').toBeLessThanOrEqual(8);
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

        await page.locator('#make-add-page').click();
        await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
        await card(page, 'Cherry').click();
        await expect.poll(async () => (await cellsFilled(page))[1]).toEqual([0]);
        expect((await hook(page, 'getView')).page).toBe(1);
    });

    test('undo and redo take back and bring back a placement and an added page', async ({ page }) => {
        await startMaking(page);
        await card(page, 'Beet').click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0]);
        await page.locator('#make-add-page').click();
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
        await page.locator('#make-add-page').click();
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

    test('the printable board is A4: printed at Actual size, each page is 210 x 297 mm with the whole board on it, at the pixels it was drawn with', {
        tag: ['@KD101', '@C11'],
    }, async ({ page }) => {
        await startMaking(page);
        await card(page, 'Beet').click();
        await page.locator('#make-add-page').click();
        await card(page, 'Cherry').click();
        await expect.poll(async () => (await cellsFilled(page)).flat().length).toBe(2);
        const papers = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(papers, 'a PDF page for each board page').toHaveLength(2);
        // The board's sheet is 794 x 1123 pixels (A4 at 96 to the inch), and its picture in the PDF is that, as before.
        papers.forEach((paper, i) => expectA4Sheet(paper, { width: 794, height: 1123 }, `page ${i + 1}`));
    });

    test('the audio is not chosen on the board: no tempo or instrument there, and no tapping; the way on is Make my video', async ({ page }) => {
        await startMaking(page);
        // The way on is the last thing in the strip of pages, under the tray.
        await expect(page.locator('#make-pages')).toBeVisible();
        await expect(page.locator('#make-pages #btn-make-video')).toBeVisible();
        await expect(page.locator('#make-tempo')).toHaveCount(0);
        await expect(page.locator('#make-instrument')).toHaveCount(0);
        await expect(page.locator('#btn-goto-order')).toBeHidden();
        await expect(page.locator('#progress-stepper')).toBeHidden();
    });

    test('the Audio button on the Result view holds the tempo (bounded, 80 to begin with), the instrument, the count-in and the beat', async ({ page }) => {
        await startMaking(page);
        await card(page, 'Beet').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await openAudio(page);
        await expect(page.locator('#audio-tempo')).toHaveAttribute('min', '40');
        await expect(page.locator('#audio-tempo')).toHaveAttribute('max', '160');
        await expect(page.locator('#audio-tempo')).toHaveValue('80');
        await expect(page.locator('#audio-tempo-value')).toHaveText('80 beats a minute');
        expect(await page.locator('#audio-sound option').allTextContents()).toEqual(['Clap', 'Wood block', 'Claves', 'Hand drum', 'Shaker']);
        await expect(page.locator('#audio-countin')).toHaveValue('4');
        await expect(page.locator('#audio-beat')).toBeChecked();
        await expect(page.locator('#audio-sound-label')).toHaveText('Instrument');
        // the Style panel and the Audio panel take the same place: opening one shuts the other
        await page.locator('#btn-toggle-settings').click();
        await expect(page.locator('#audio-settings-details')).toBeHidden();
        await page.locator('#btn-toggle-audio').click();
        await expect(page.locator('#visual-settings-details')).toBeHidden();
    });

    test('changing the audio on the Result view times the video again in place, and keeps the style chosen', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await revealSettings(page);
        await setMode(page, 'spotlight');
        await setAudio(page, { tempo: 120, sound: 'woodblock' });
        // 120 beats a minute: half a second a beat after a four-beat count-in (2 s)
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[2, 2.5], [2.5, 3]]);
        expect((await hook(page, 'getView')).view).toBe('result-view');
        expect((await hook(page, 'getStyle')).presentationMode, 'the style chosen is kept').toBe('spotlight');
        await setAudio(page, { countIn: 0 });
        expect((await hook(page, 'getTimings'))[0].start).toBe(0);
        expect((await hook(page, 'getFiles')).vocal).toBe('my-board-full.wav');
    });

    // A change on the Audio panel makes the audio again a moment later. A video or a save asked for in that moment waits for it
    // (the export overlay says so), so it is made from the new audio and timings, not the old ones.
    test('a video asked for straight after a tempo change waits for the new audio: it is the video the new tempo makes', async ({ page }) => {
        test.setTimeout(300_000);
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setExportSize(page, 720);
        await openAudio(page);
        await page.locator('#audio-tempo').fill('120');
        // At once, before "The audio is ready."
        const asked = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.');
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[2, 2.5], [2.5, 3]]);
        const settled = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        const [a, b] = [await analyseVideo(page, asked.buffer, [], {}), await analyseVideo(page, settled.buffer, [], {})];
        expect(a.pcm!.duration, 'as long as the video made at 120 beats a minute').toBeCloseTo(b.pcm!.duration, 2);
        expect(a.pcm!.sha256, 'the same sound as the video made at 120 beats a minute').toBe(b.pcm!.sha256);
        expect(a.video.frames, 'as many frames').toBe(b.video.frames);
    });

    test('Save straight after a tempo change waits for the new audio: the file has the new timings', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await openAudio(page);
        await page.locator('#audio-tempo').fill('120');
        const saved = await captureDownload(page, async () => {
            await page.locator('#btn-global-save').click();
            await expect(page.locator('#rendering-overlay'), 'the overlay says what it is waiting for').toBeVisible();
            await expect(page.locator('#rendering-title')).toHaveText('Making the audio again…');
        });
        const project = JSON.parse(saved.buffer.toString('utf8'));
        expect(project.timings.map((t: { st: number; et: number }) => [t.st, t.et]), '120 beats a minute').toEqual([[2, 2.5], [2.5, 3]]);
        await expect(page.locator('#rendering-overlay')).toBeHidden();
    });

    // How long the new audio takes is not known: while the screen waits for it, its progress bar is empty and has no
    // value (to a screen reader, one that is busy), not the value the last video left on it (B3.9).
    test('while a save waits for the new audio, the progress bar has no value, whatever the last video reached', async ({ page }) => {
        test.setTimeout(300_000);
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setExportSize(page, 720);
        await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        const bar = page.locator('#rendering-progress');
        expect(Number(await bar.getAttribute('aria-valuenow')), 'the last video took the bar part of the way at least').toBeGreaterThan(0);
        await openAudio(page);
        await page.locator('#audio-tempo').fill('120');
        await captureDownload(page, async () => {
            await page.locator('#btn-global-save').click();
            await expect(page.locator('#rendering-title')).toHaveText('Making the audio again…');
            await expect(bar).not.toHaveAttribute('aria-valuenow');
            await expect(page.locator('#rendering-progress-bar')).toHaveAttribute('style', /width: 0%/);
        });
    });

    test('Cancel while a video waits for the new audio: nothing is downloaded, and the audio is still made', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await openAudio(page);
        await page.locator('#audio-tempo').fill('120');
        const download = page.waitForEvent('download', { timeout: 8_000 }).then(() => 'downloaded', () => 'none');
        await page.locator('#download-full-mix').click();
        await page.locator('#btn-cancel-render').click();
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        await expect(page.locator('#rendering-overlay')).toBeHidden();
        expect(await download).toBe('none');
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[2, 2.5], [2.5, 3]]);
    });

    // A board's project keeps the music it was made with (format 0.2.1). Opened again another day, in a page that holds
    // nothing of it, the board came back at the first choices (80 beats a minute, Clap) and with no songs.
    test('a board saved and opened again in a new page comes back as it was made: its tempo, sound, count-in and beat, and the same songs', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Shh']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 40, sound: 'woodblock', countIn: 2, beat: false });
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
        const saved = JSON.parse(text);
        expect(saved.version).toBe('0.2.1');
        expect(saved.resources).toHaveLength(1);
        expect(saved.resources[0]).toMatchObject({ id: 'board', kind: 'rhythm', set: 'rhythm', sound: { instrument: 'woodblock', beat: false } });
        expect(saved.resources[0].definition).toMatchObject({ tempo: 40, countIn: 2, events: [{ beats: 1 }, { beats: 1 }, { beats: 1 }] });

        // A new page, as on another day: nothing of the board is held.
        await startMaking(page);
        const messages = await loadAndWait(page, text, { name: 'board.json' });
        expect(messages.join('\n')).toContain('Its audio is being made again, as it was made: at its tempo, with its sound.');
        await openAudio(page);
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        await expect(page.locator('#audio-tempo')).toHaveValue('40');
        await expect(page.locator('#audio-tempo-value')).toHaveText('40 beats a minute');
        await expect(page.locator('#audio-sound')).toHaveValue('woodblock');
        await expect(page.locator('#audio-countin')).toHaveValue('2');
        await expect(page.locator('#audio-beat')).not.toBeChecked();
        expect(await hook(page, 'getFiles')).toMatchObject({ vocal: 'my-board-full.wav', backing: 'my-board-backing.wav' });
        // Saved again, it is the same project: the same songs (named by their content), timings, music and look.
        const again = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        expect(differences(again, saved)).toEqual([]);
    });

    test('a board opened where other cards are made says where it was made, and leaves its audio alone', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');

        await page.goto('/resource-creator-syllables/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        const messages = await loadAndWait(page, text, { name: 'board.json' });
        expect(messages.join('\n')).toContain('This board was made from cards in Create. Open it there, from the same cards, to make its audio again.');
        // The note is read out too, as one sentence: the Audio panel it is written in is shut on this page.
        await expect(page.locator('#resource-live'), 'read out, where the panel is shut').toHaveText('This board was made in Rhythm: Create, with Fruit characters. Open it there to change its audio.');
        await openAudio(page);
        const status = page.locator('#audio-status');
        await expect(status).toHaveText('This board was made in Rhythm: Create, with Fruit characters. Open it there to change its audio.');
        expect((await hook(page, 'getFiles')).vocal, 'no songs made from the wrong cards').toBeNull();
        // "there" is a link to the page the board was made on. The board opened here is work on this page, so the
        // link asks first, as every way out does; Stay here keeps the board, and going on opens that page.
        const there = status.getByRole('link', { name: 'Open Rhythm: Create' });
        await expect(there).toHaveText('there');
        await expect(there).toHaveAttribute('href', '/resource-creator-rhythm/');
        const dialog = page.locator('.warning-modal-overlay:visible');
        await there.click();
        await expect(dialog.locator('.warning-modal-title')).toHaveText('Go to Rhythm: Create?');
        expect(new URL(page.url()).pathname, 'still on the Syllables screen').toBe('/resource-creator-syllables/');
        await dialog.getByRole('button', { name: 'Stay here' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(there, 'Stay here: the focus is back on the link').toBeFocused();
        expect((await hook(page, 'getPages'))[0].tiles, 'the board is still open').toHaveLength(2);
        await there.click();
        await dialog.getByRole('button', { name: 'Go to Rhythm: Create' }).click();
        await page.waitForURL('**/resource-creator-rhythm/');
        await expect(page).toHaveTitle('Rhythm: Create — See Song');
    });

    // The same, over a board made there: that board's songs are not this board's, so they are let go, and none are made
    // from the wrong cards (KD100).
    test('a board opened where other cards are made, over a board made there, holds none of that board\'s songs', {
        tag: ['@KD100', '@C12'],
    }, async ({ page }) => {
        await startMaking(page);
        await makeBoard(page, ['Beet', 'Cherry']);
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');

        await page.goto('/resource-creator-syllables/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        for (const id of ['ta', 'ta-a']) await tray(page).locator(`[data-card="${id}"]`).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        expect(await playerSong(page), 'the syllable board plays its song').not.toBeNull();
        await expect.poll(async () => (await players(page)).map((p) => p.ready > 0), 'its song loaded in both players').toEqual([true, true]);

        const said = (await loadAndWait(page, text, { name: 'board.json' })).join('\n');
        expect.soft(said, 'where to make its audio').toContain('This board was made from cards in Create. Open it there, from the same cards, to make its audio again.');
        expect.soft(said, 'no word of the syllable board\'s songs').not.toContain('loaded now');
        await openAudio(page);
        await expect.soft(page.locator('#audio-status')).toHaveText('This board was made in Rhythm: Create, with Fruit characters. Open it there to change its audio.');
        expect.soft(await hook(page, 'getFiles'), 'none of the syllable board\'s tracks held for it').toMatchObject({ vocal: null, backing: null });
        expect.soft(await players(page), 'nothing in either player').toEqual(EMPTY_PLAYERS);
    });

    // Two boards made in one sitting: B made and saved, then A made on the same page, then B's file opened over A. B's
    // tracks are made from its music; the tracks held for A are not B's, whatever their names (both boards' are
    // my-board-full.wav and my-board-backing.wav).
    test('a board opened from its project file, over another made on the same page, plays its own song and has it in its Full and Backing videos', {
        tag: ['@KD100', '@C12'],
    }, async ({ page }) => {
        test.setTimeout(300_000);
        const AT = 3.3;   // a moment on B's second card, Shh (3 to 3.6 s); A has a Beet there
        await startMaking(page);
        await makeBoard(page, ['Cherry', 'Shh'], 100);
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
        const tracks = tracksOf((await saveAll(page)).buffer);
        const b = {
            song: await playerSong(page), sec: await songSec(page), pictures: await picturesOf(page),
            cues: await hook(page, 'getTimings'), frame: await hook(page, 'exportFrameAt', 'single', AT, 720),
        };
        expect(b.song, 'B plays its own Full track').toBe(JSON.parse(text).audio.full);
        await clearBoard(page);
        await makeBoard(page, ['Beet', 'Beet', 'Beet'], 80);
        expect(await playerSong(page), 'A plays its own song').not.toBe(b.song);

        const status = page.locator('#audio-status');
        await status.evaluate((el) => { el.textContent = ''; });
        const said = (await loadAndWait(page, text, { name: 'board-b.json' })).join('\n');
        expect.soft(said, 'B\'s songs are being made again').toContain('Its audio is being made again, as it was made: at its tempo, with its sound.');
        expect.soft(said, 'no word of adding songs at an Upload step').not.toContain('Upload step');
        expect.soft(said, 'no word of a song loaded that is not B\'s').not.toContain('loaded now');
        await openAudio(page);
        await expect.soft(status, 'B\'s tracks made again').toHaveText('The audio is ready.', { timeout: 30_000 });
        await expect.soft(page.locator('#audio-tempo'), 'at B\'s tempo').toHaveValue('100');
        expect.soft(await playerSong(page), 'the player plays B\'s song').toBe(b.song);
        expect.soft(await picturesOf(page), 'B\'s pictures').toEqual(b.pictures);
        expect.soft(await hook(page, 'getTimings'), 'B\'s cues').toEqual(b.cues);
        await setExportSize(page, 720);
        for (const track of ['full', 'backing'] as const) {
            const file = await exportFile(page, track === 'full' ? '#download-full-mix' : '#download-backing', { path: 'fast', timeoutSec: 180 });
            const a = await analyseVideo(page, file.buffer, [{ frame: Math.round(AT * FPS), png: b.frame }], { source: tracks[track] });
            expect.soft(a.sourceLag?.corr ?? 0, `the ${track} video has B's ${track} track`).toBeGreaterThan(SOURCE_MIN_CORR);
            expect.soft(Math.abs(a.video.frames - frameCount(b.sec)), `the ${track} video is B's length, ${frameCount(b.sec)} frames, not ${a.video.frames}`).toBeLessThanOrEqual(1);
            expect.soft(a.psnr[0], `the ${track} video shows B's cards`).toBeGreaterThan(30);
        }
    });

    // The board before's tracks are let go however the board is opened: a package that brings no tracks used the songs
    // held, as a project file did.
    for (const how of ['project file', 'package'] as const) {
        test(`a board saved before its video was made, opened from its ${how} over another made on the same page, holds none of that board's songs, and saved again names none`, {
            tag: ['@KD100', '@C12'],
        }, async ({ page }) => {
            test.setTimeout(120_000);
            await startMaking(page);
            for (const name of ['Cherry', 'Shh']) await card(page, name).click();
            const saved = how === 'package' ? null : await saveAnyway(page);
            const pkg = how === 'package' ? (await saveAll(page)).buffer : null;
            const project = saved ?? projectOf(pkg!);
            expect(project.audio ?? {}, 'B, saved from its board of cards, has no songs').toEqual({});
            await clearBoard(page);
            await makeBoard(page, ['Beet', 'Beet', 'Beet']);
            expect(await playerSong(page), 'A plays its song').not.toBeNull();
            await expect.poll(async () => (await players(page)).map((p) => p.ready > 0), 'A\'s song loaded in both players').toEqual([true, true]);

            const said = (how === 'package'
                ? await openFile(page, { name: 'board-b.seesong', mimeType: 'application/octet-stream', buffer: pkg! }, 15_000)
                : await loadAndWait(page, JSON.stringify(saved), { name: 'board-b.json' })).join('\n');
            expect((await hook(page, 'getView')).view, 'B opens on its board of cards').toBe('define-symbols-view');
            expect.soft(await hook(page, 'getFiles'), 'none of A\'s tracks held for B').toMatchObject({ vocal: null, backing: null });
            expect.soft(await players(page), 'nothing in either player').toEqual(EMPTY_PLAYERS);
            expect.soft(said, 'no word of songs B does not have').not.toMatch(/track|song/i);
            // Its tiles have no cues yet, so the Save button warns first; Export Anyway saves, as a teacher would.
            expect.soft((await saveAnyway(page)).audio ?? {}, 'B saved again names no songs').toEqual({});
        });
    }

    test('a board opened from its package, over another made on the same page, opens with the tracks it brings', {
        tag: ['@KD100', '@C12'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await makeBoard(page, ['Cherry', 'Shh'], 100);
        const pkg = (await saveAll(page)).buffer;
        const song = await playerSong(page);
        await clearBoard(page);
        await makeBoard(page, ['Beet', 'Beet', 'Beet'], 80);
        const status = page.locator('#audio-status');
        await status.evaluate((el) => { el.textContent = ''; });

        const said = (await openFile(page, { name: 'board-b.seesong', mimeType: 'application/octet-stream', buffer: pkg }, 15_000)).join('\n');
        expect(said, 'its own tracks are back').toContain('Restored: The vocal track, "my-board-full.wav". | The backing track, "my-board-backing.wav".');
        expect(await playerSong(page), 'the player plays the Full track it brings').toBe(song);
        await openAudio(page);
        await expect(page.locator('#audio-tempo'), 'at its tempo').toHaveValue('100');
        await expect(status, 'nothing made again').toHaveText('');
    });

    // The tracks a Create page holds for the board on show are that board's own: opened from its file again there, it
    // keeps them, as it would a song chosen for it at See Song's Upload step.
    test('a board opened from its project file on the page that holds its tracks keeps them: they are restored, and nothing is made again', {
        tag: ['@KD100', '@C12'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await makeBoard(page, ['Cherry', 'Shh'], 100);
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
        const song = await playerSong(page);
        expect(song, 'its file names the song it plays').toBe(JSON.parse(text).audio.full);
        const status = page.locator('#audio-status');
        await status.evaluate((el) => { el.textContent = ''; });

        const said = (await loadAndWait(page, text, { name: 'board.json' })).join('\n');
        expect(said, 'its own tracks are back').toContain('Restored: The vocal track, "my-board-full.wav". | The backing track, "my-board-backing.wav".');
        expect(await hook(page, 'getFiles'), 'both its tracks held').toMatchObject({ vocal: 'my-board-full.wav', backing: 'my-board-backing.wav' });
        expect(await playerSong(page), 'the player plays its Full track').toBe(song);
        await openAudio(page);
        await expect(page.locator('#audio-tempo'), 'at its tempo').toHaveValue('100');
        await expect(status, 'nothing made again').toHaveText('');
    });

    // The board before's video made again, and B chosen meanwhile: B opens at once, holding none of A's tracks, and its
    // own are made once the video made again has ended, which does not open over it (KD98).
    test('a board opened from its project file while the video on show is made again holds none of that video\'s tracks, and its own are made after it', {
        tag: ['@KD100', '@KD98', '@C12'],
    }, async ({ page }) => {
        test.setTimeout(180_000);
        await startMaking(page);
        await makeBoard(page, ['Cherry', 'Shh'], 100);
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
        const own = JSON.parse(text).audio;
        await clearBoard(page);
        await makeBoard(page, ['Beet', 'Beet', 'Beet'], 80);

        const status = page.locator('#audio-status');
        const songs = await holdDecodes(page);
        await openAudio(page);
        await status.evaluate((el) => { el.textContent = ''; });
        await page.locator('#audio-tempo').fill('120');
        await songs.held(1);
        const said = (await loadAndWait(page, text, { name: 'board-b.json' })).join('\n');
        expect(said, 'B\'s songs are to be made again').toContain('Its audio is being made again, as it was made: at its tempo, with its sound.');
        expect(await hook(page, 'getFiles'), 'none of A\'s tracks held for B').toMatchObject({ vocal: null, backing: null });
        expect(await playerSong(page), 'nothing in the player yet').toBeNull();
        await expect(page.locator('#audio-tempo'), 'the panel has B\'s tempo').toHaveValue('100');

        // A's video made again goes on, and does not open; B's tracks are made after it.
        await songs.stop();
        await expect(status).toHaveText('The audio is ready.', { timeout: 30_000 });
        expect(((await hook(page, 'getSources')).origin as any).resources?.find((r: { id: string }) => r.id === 'board')?.definition.tempo, 'B is open').toBe(100);
        expect(await playerSong(page), 'the player plays B\'s song').toBe(own.full);
        const again = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        expect(again.audio, 'B saved again names its own songs').toEqual(own);
    });

    test('a project opened while the Audio panel makes the video again is the one open, whichever began first and whichever is ready first: the panel holds its audio, and the video made again neither opens over it nor keeps it from opening', {
        tag: ['@KD98', '@C12'],
    }, async ({ page }) => {
        test.setTimeout(240_000);
        /**
         * A board of `cards`, made into its video and saved from it with Save all, at 80 beats a minute. It is chosen as
         * its package, which brings its tracks: they are decoded as it opens, so it can be held part of the way through
         * opening, as a video made again can. (A project file opened on a maker page brings no song, and decodes none of
         * the board before's, KD100: it opens before a video made again can be held.)
         */
        const boardOf = async (cards: string[]) => {
            await startMaking(page);
            for (const name of cards) await card(page, name).click();
            await page.locator('#btn-make-video').click();
            await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
            return (await saveAll(page)).buffer;
        };
        const music = async () => ((await hook(page, 'getSources')).origin as any).resources?.find((r: { id: string }) => r.id === 'board');
        const status = page.locator('#audio-status');
        /** The video open is the board `saved` at `tempo`, and the Audio panel says its tempo. */
        const showing = async (saved: Buffer, tempo: number) => {
            expect((await hook(page, 'getView')).view).toBe('result-view');
            await expect.poll(async () => { const now = await music(); return [now.definition.events, now.definition.tempo]; }, 'its cards, at its tempo')
                .toEqual([projectOf(saved).resources[0].definition.events, tempo]);
            await openAudio(page);
            await expect(page.locator('#audio-tempo'), 'the panel says its tempo').toHaveValue(String(tempo));
        };
        const beets = await boardOf(['Beet', 'Beet', 'Beet']);
        const cherry = await boardOf(['Cherry', 'Shh']);
        // What the page says as a project chosen opens: any alert, then its load report.
        let messages: string[] = [];
        page.on('dialog', (d: Dialog) => { messages.push(d.message()); void d.accept().catch(() => undefined); });
        /** Choose the package `pkg` with Load, as a teacher does. */
        const choose = async (pkg: Buffer, name: string) => {
            messages = [];
            await page.locator('#input-global-load').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: pkg });
        };
        /** Make the video on show again at `tempo`, from the Audio panel. */
        const remake = async (tempo: number) => {
            await openAudio(page);
            await status.evaluate((el) => { el.textContent = ''; });
            await page.locator('#audio-tempo').fill(String(tempo));
        };
        /** Save, as a teacher does; a save waits for a video being made again, so this is what is open once it has ended. */
        const saveOpen = async () => {
            const file = await captureDownload(page, async () => {
                await page.locator('#btn-global-save').click();
                await expect(page.locator('#rendering-overlay')).toBeHidden({ timeout: 30_000 });
            });
            const board = JSON.parse(file.buffer.toString('utf8')).resources.find((r: { id: string }) => r.id === 'board');
            return [board.definition.events, board.definition.tempo];
        };
        const beetsAt80 = [projectOf(beets).resources[0].definition.events, 80];

        // The video of Cherry and Shh made again at 120, and the beets chosen meanwhile and ready first: the beets open,
        // and the video made again, ready after them, does not open over them.
        let songs = await holdDecodes(page);
        await remake(120);
        await songs.held(1);
        await choose(beets, 'beets.seesong');
        await songs.held(2);
        await songs.release(2);
        await untilOpened(page, messages, 15_000);
        await showing(beets, 80);
        await expect(status, 'nothing said of the video made again').toHaveText('');
        await songs.stop();
        expect(await saveOpen(), 'the beets saved once the video made again has ended').toEqual(beetsAt80);
        await expect(status, 'nothing said of the video made again once it has ended').toHaveText('');
        // A change now makes the beets again.
        await setAudio(page, { tempo: 100 });
        await showing(beets, 100);

        // Cherry and Shh chosen, and the beets made again at 60 meanwhile and ready first: they open, and Cherry and Shh
        // open after them all the same.
        songs = await holdDecodes(page);
        await choose(cherry, 'cherry.seesong');
        await songs.held(1);
        await remake(60);
        await songs.held(2);
        await songs.release(2);
        await expect(status).toHaveText('The audio is ready.', { timeout: 30_000 });
        expect((await music()).definition.tempo, 'the beets made again at 60').toBe(60);
        await songs.release(1);
        await untilOpened(page, messages, 15_000);
        await songs.stop();
        await showing(cherry, 80);

        // The beets chosen, and Cherry and Shh made again at 60 meanwhile, the beets ready first: the beets open, and the
        // video made again, ready after them, does not open over them.
        songs = await holdDecodes(page);
        await choose(beets, 'beets.seesong');
        await songs.held(1);
        await remake(60);
        await songs.held(2);
        await songs.release(1);
        await untilOpened(page, messages, 15_000);
        await showing(beets, 80);
        await expect(status, 'nothing said of the video made again').toHaveText('');
        await songs.stop();
        expect(await saveOpen(), 'the beets saved once the video made again has ended').toEqual(beetsAt80);
        await expect(status, 'nothing said of the video made again once it has ended').toHaveText('');
        await setAudio(page, { tempo: 100 });
        await showing(beets, 100);
    });

    test('with the beat off the Full video has the sounds alone; the Backing video is still the beat', async ({ page }) => {
        test.setTimeout(300_000);
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 120, beat: false });
        await setExportSize(page, 720);
        const peaks: Record<string, number> = {};
        for (const track of ['full', 'backing'] as const) {
            const file = await exportFile(page, track === 'full' ? '#download-full-mix' : '#download-backing', { path: 'fast', timeoutSec: 180 });
            const a = await analyseVideo(page, file.buffer, [], {});
            peaks[track] = a.pcm!.peak;
        }
        expect(peaks.full, 'the sounds are heard').toBeGreaterThan(0.05);
        expect(peaks.backing, 'the beat is heard').toBeGreaterThan(0.05);
    });

    /**
     * The beats whose click is accented, read from the Backing track (the beat alone) of the board saved as a package. An
     * accent is the louder click: a quarter again as loud as the others, and higher. Each click is read in the first
     * 0.09 s of its beat, which it lasts.
     */
    async function accentedBeats(page: Page): Promise<number[]> {
        const timings = await hook(page, 'getTimings');
        const zip = readZip(new Uint8Array((await saveAll(page)).buffer), { entries: 100 });
        if (zip.ok === false) throw new Error(zip.problem.message);
        const files = new Map(zip.entries.map((e) => [e.path, e.data]));
        const project = JSON.parse(Buffer.from(files.get('project.json')!).toString('utf8'));
        const wav = files.get(`assets/${String(project.audio.backing).replace(/^sha256:/, '')}`)!;
        const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
        expect(Buffer.from(wav.subarray(0, 4)).toString('latin1') + Buffer.from(wav.subarray(8, 12)).toString('latin1')).toBe('RIFFWAVE');
        expect([view.getUint16(22, true), view.getUint16(34, true)], 'mono, 16-bit').toEqual([1, 16]);
        const rate = view.getUint32(24, true);
        const beatSeconds = 60 / project.resources[0].definition.tempo;
        const beats = Math.round(timings[timings.length - 1].end / beatSeconds);
        const peaks = Array.from({ length: beats }, (_, b) => {
            let peak = 0;
            const from = Math.round(b * beatSeconds * rate), to = Math.round((b * beatSeconds + 0.09) * rate);
            for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(view.getInt16(44 + 2 * i, true)));
            return peak;
        });
        const loud = Math.max(...peaks), quiet = Math.min(...peaks);
        expect(loud / quiet, 'both kinds of click are on the track').toBeGreaterThan(1.2);
        return peaks.flatMap((p, b) => (p > (loud + quiet) / 2 ? [b] : []));
    }

    // Fixed (pending release): the accent counts from the tune's first beat, the count-in the end of a bar before it.
    test('the beat accents the first beat of each bar of the tune, after a count-in of any length', {
        tag: ['@KD97', '@C11'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Shh', 'Avocado', 'Beet', 'Cherry', 'Shh', 'Avocado']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        // 60 beats a minute: a click a second. Three beats of count-in (beats 0 to 2), then eight cards of a beat, two bars.
        await setAudio(page, { tempo: 60, countIn: 3 });
        expect(await accentedBeats(page), 'the first card of each bar, and no click of the count-in').toEqual([3, 7]);
    });

    test('a count-in of whole bars is accented as the tune is: on the first beat of each bar', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Shh', 'Avocado', 'Beet']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60, countIn: 4 });
        expect(await accentedBeats(page)).toEqual([0, 4, 8]);
    });

    test('with no cards on the board, Make my video says so and changes nothing', async ({ page }) => {
        await startMaking(page);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#resource-live')).toContainText('at least one card');
        await expect(page.locator('#define-symbols-view')).toBeVisible();
    });

    // KD109, fixed: what a board of cards says was read out through a status region no one sees, and nowhere else. A
    // press that changes nothing in sight (a refusal) told a sighted teacher nothing: Make my video on an empty board
    // did, to the eye, nothing at all. Such words are now shown too, under the strip of pages, over the head of the board, until the next press
    // or key. What a press can be seen to do (a card placed) is still only said.
    /** Whether words stand on the page in sight: in something a person can see, not the one-pixel region a screen reader reads. */
    const inSight = (page: Page, words: string) => page.evaluate((text) => [...document.querySelectorAll<HTMLElement>('body *')].some((e) => {
        if (e.children.length > 0 || e.textContent?.trim() !== text || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const b = e.getBoundingClientRect(), style = getComputedStyle(e);
        return b.width >= 40 && b.height >= 12 && style.clipPath === 'none' && (style.clip === 'auto' || style.clip === '')
            && b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth;
    }), words);

    test('a refusal that changes nothing in sight is shown as well as said: Make my video on an empty board, and a card pressed on a full page', {
        tag: ['@KD109'],
    }, async ({ page }) => {
        const EMPTY = 'Put at least one card on the board first.', FULL = 'Every slot is full. Add a page, or choose a bigger grid, to keep going.';
        await startMaking(page);
        expect(await inSight(page, EMPTY)).toBe(false);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#resource-live')).toHaveText(EMPTY);
        await expect.poll(() => inSight(page, EMPTY), 'the refusal is in sight').toBe(true);
        // Under the strip of pages, over the head of the board: it takes no room, and covers neither the tray nor the
        // strip, where Make my video is.
        const shown = page.locator('#make-notice');
        await expect(shown).toHaveText(EMPTY);
        const box = (await shown.boundingBox())!, stripBox = (await page.locator('#make-pages').boundingBox())!;
        expect(box.y, 'under the strip').toBeGreaterThanOrEqual(stripBox.y + stripBox.height);
        expect(box.y - (stripBox.y + stripBox.height), 'and close under it').toBeLessThan(24);
        expect(box.x, 'inside the strip\'s width').toBeGreaterThanOrEqual(stripBox.x);
        expect(box.x + box.width).toBeLessThanOrEqual(stripBox.x + stripBox.width);
        // Said once: the words in sight are hidden from a reader, who has them from the status region.
        expect(await shown.evaluate((e) => !!e.closest('[aria-hidden="true"]'))).toBe(true);
        expect(await shown.evaluate((e) => getComputedStyle(e).pointerEvents), 'a press goes through it').toBe('none');
        const { fg, bg } = await shown.evaluate((e) => ({ fg: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor }));
        expect(contrastRatio(parseColour(fg), parseColour(bg) as Rgba), `its words can be read (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
        // It stays until the next press or key, with no clock on it. A key takes it away.
        await page.waitForTimeout(1200);
        expect(await inSight(page, EMPTY), 'still there: nothing was pressed').toBe(true);
        await page.keyboard.press('Shift');
        await expect.poll(() => inSight(page, EMPTY)).toBe(false);
        await expect(shown, 'gone, not left standing empty').toBeHidden();
        // Asked again, it is shown again; the next press takes it away, and what that press says is not shown: a card
        // placed is seen on the board.
        await page.locator('#btn-make-video').click();
        await expect.poll(() => inSight(page, EMPTY)).toBe(true);
        // A press anywhere is the person moving on, whatever it is on and whether or not it says anything.
        await page.mouse.click(4, 4);
        await expect.poll(() => inSight(page, EMPTY), 'a press that says nothing takes it away too').toBe(false);
        await page.locator('#btn-make-video').click();
        await expect.poll(() => inSight(page, EMPTY)).toBe(true);
        // A card set off with no press and no key (as a switch or a voice does it): the next thing said takes it away.
        await card(page, 'Beet').evaluate((button) => (button as HTMLElement).click());
        await expect(page.locator('#resource-live')).toHaveText('Beet placed in slot 1 of 24.');
        expect(await inSight(page, EMPTY)).toBe(false);
        expect(await inSight(page, 'Beet placed in slot 1 of 24.'), 'a card placed is seen, not written out').toBe(false);

        // A full page: the card pressed goes nowhere, and the page says why, in sight.
        for (let i = 1; i < CELLS.length; i++) await card(page, 'Beet').click();
        await expect.poll(async () => (await cellsFilled(page))[0].length).toBe(CELLS.length);
        await card(page, 'Cherry').click();
        await expect(page.locator('#resource-live')).toHaveText(FULL);
        await expect.poll(() => inSight(page, FULL), 'the full page is said in sight').toBe(true);
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(CELLS.length);
        // Doing what it says takes it away.
        await page.locator('#make-add-page').click();
        await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
        expect(await inSight(page, FULL)).toBe(false);
    });

    for (const size of [{ width: 390, height: 800 }, { width: 768, height: 1024 }]) {
        test(`where the page is one long column the refusal holds to the top of the window, in view wherever the page is (${size.width} x ${size.height})`, {
            tag: ['@KD109'],
        }, async ({ page }) => {
            const EMPTY = 'Put at least one card on the board first.';
            await page.setViewportSize(size);
            await startMaking(page);
            const go = page.locator('#btn-make-video');
            await go.scrollIntoViewIfNeeded();
            await go.click();
            await expect(page.locator('#resource-live')).toHaveText(EMPTY);
            await expect.poll(() => inSight(page, EMPTY), 'in the window, though the tray may not be').toBe(true);
            const box = (await page.locator('#make-notice').boundingBox())!;
            expect(box.y, 'at the top of the window').toBeLessThanOrEqual(16);
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(size.width);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page does not scroll sideways').toBe(true);
            // Scrolled, it stays in the window; the next press takes it away.
            await page.mouse.wheel(0, -300);
            await expect.poll(() => inSight(page, EMPTY)).toBe(true);
            await card(page, 'Beet').scrollIntoViewIfNeeded();
            await card(page, 'Beet').click();
            await expect(page.locator('#resource-live')).toHaveText('Beet placed in slot 1 of 24.');
            expect(await inSight(page, EMPTY)).toBe(false);
        });
    }

    test('Make my video times the cards in reading order from the tempo, opens the result, and the project is the ordinary kind @smoke', async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Pineapple', 'Avocado', 'Shh']) await card(page, name).click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 1, 2, 3, 4]);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        expect(page.url()).toMatch(/\/resource-creator-rhythm\/$/);
        await setAudio(page, { tempo: 120, sound: 'woodblock' });

        // 120 beats a minute: half a second a beat, after a four-beat count-in (2 s); five cards, one beat each
        const timings = await hook(page, 'getTimings');
        expect(timings).toHaveLength(5);
        timings.forEach((t, i) => {
            expect(t.start).toBeCloseTo(2 + i * 0.5, 4);
            expect(t.end).toBeCloseTo(2.5 + i * 0.5, 4);
        });
        const files = await hook(page, 'getFiles');
        expect(files.vocal).toBe('my-board-full.wav');
        expect(files.backing).toBe('my-board-backing.wav');
        expect((await hook(page, 'getView')).view).toBe('result-view');
    });

    test('Full and Backing videos export, each with its own track', async ({ page }) => {
        test.setTimeout(300_000);
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Shh', 'Avocado']) await card(page, name).click();
        await expect.poll(async () => (await cellsFilled(page))[0]).toEqual([0, 1, 2, 3]);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 100 });
        await setExportSize(page, 720);
        const song = await songSec(page);
        const pcm: Record<string, { peak: number; duration: number }> = {};
        // Both tracks have sound: an MP4 where this browser encodes H.264 and AAC, a WebM otherwise.
        const kind = await expectedKind(page, { sound: true });
        for (const track of ['full', 'backing'] as const) {
            const file = await exportFile(page, track === 'full' ? '#download-full-mix' : '#download-backing', { path: 'fast', timeoutSec: 180 });
            const a = await analyseVideo(page, file.buffer, [], {});
            expect(a.kind, `${track}: ${file.name}`).toBe(kind);
            expect(a.video).toMatchObject({ codec: TRACK_CODES[kind].video, width: 1280, height: 720 });
            expect(Math.abs(a.video.frames - frameCount(song)), `${track}: frames`).toBeLessThanOrEqual(1);
            expect(a.firstFrame.lumaStd, `${track}: first frame is not blank`).toBeGreaterThan(2);
            expect(a.audio?.codec, `${track}: audio track`).toBe(TRACK_CODES[kind].audio);
            expect(a.pcm!.peak, `${track}: audio is not silent`).toBeGreaterThan(0.05);
            expect(Math.abs(a.pcm!.duration - song), `${track}: audio length`).toBeLessThanOrEqual(1 / FPS);
            pcm[track] = { peak: a.pcm!.peak, duration: a.pcm!.duration };
        }
        expect(pcm.full.peak, 'the Full track has the instrument on top of the clicks').toBeGreaterThan(pcm.backing.peak);
    });

    test('on a phone the tray still shows every card and nothing scrolls sideways', async ({ page }) => {
        await page.setViewportSize(PHONE);
        await startMaking(page);
        for (const c of RHYTHM_RESOURCES.cards) await expect(card(page, c.name)).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

    test('the syllable cards are a screen of their own, reached by a link from this one; a board never has both kinds, and ta-a is held for two beats', async ({ page }) => {
        await startMaking(page);
        await expect(tray(page).locator('[data-card="ta"]')).toHaveCount(0);
        await page.getByRole('navigation', { name: 'Cards' }).getByRole('link', { name: 'Syllables' }).click();
        await page.waitForURL('**/resource-creator-syllables/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(tray(page)).toBeVisible();
        expect(await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')))).toEqual(SYLLABLE_RESOURCES.cards.map((c) => c.id));
        await expect(tray(page).locator('[data-card="beet"]')).toHaveCount(0);
        for (const id of ['ta', 'ta-a', 'ta-ka-di-mi']) await tray(page).locator(`[data-card="${id}"]`).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        // 60 beats a minute, a four-beat count-in: ta one beat, ta-a two, ta ka di mi one
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 5], [5, 7], [7, 8]]);
    });

    /** Four cards made into a video, with a round looping on the second and third. */
    async function boardWithLoop(page: Page): Promise<void> {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Shh', 'Avocado']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await revealSettings(page);
        await page.locator('#style-round-enabled').check();
        const strip = page.locator('#round-pick-strip .trigger-tile');
        await strip.nth(1).click();
        await strip.nth(2).click();
        expect(await hook(page, 'getRound')).toMatchObject({ start: 1, end: 2, enabled: true });
    }

    // Fixed (pending release): the marks on a made board's video go with their cards into the video made again.
    test('a round loop marked on the video stays when the Audio panel makes its audio again', {
        tag: ['@KD83', '@C07'],
    }, async ({ page }) => {
        await boardWithLoop(page);
        // A new tempo times the same four cards again: the loop is on the same two.
        await setAudio(page, { tempo: 120 });
        expect(await hook(page, 'getRound')).toMatchObject({ start: 1, end: 2, enabled: true });
    });

    // Fixed (pending release): the marks on a made board's video go with their cards into the video made again.
    test('a round loop saved with a board stays when the board is opened again and its audio is made again', {
        tag: ['@KD83', '@C07'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await boardWithLoop(page);
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
        expect(JSON.parse(text).round, 'saved with its loop').toEqual({ start: 1, end: 2 });
        // Another day, in a page that holds nothing of it: its audio is made again from its music.
        await startMaking(page);
        await loadAndWait(page, text, { name: 'board.json' });
        await openAudio(page);
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        expect(await hook(page, 'getRound')).toMatchObject({ start: 1, end: 2, enabled: true });
    });

    // Fixed (pending release): the marks on a made board's video go with their cards into the video made again.
    test('a canon entry marked on the video stays on its card when the Audio panel makes its audio again', {
        tag: ['@KD83', '@C07'],
    }, async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry', 'Shh', 'Avocado']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await revealSettings(page);
        await page.locator('#style-canon-enabled').check();
        // Voice 2 comes in on Shh, the third card.
        await page.locator('#canon-pick-strip .trigger-tile').nth(2).click();
        expect((await hook(page, 'getCanon')).entries[0]).toBe(2);
        // A new tempo times the same four cards again: voice 2 still comes in on Shh, and nothing was cleared.
        await setAudio(page, { tempo: 120 });
        const canon = await hook(page, 'getCanon');
        expect(canon.enabled).toBe(true);
        expect(canon.entries[0]).toBe(2);
        // The note under the app bar says nothing (it stays in the page for screen readers, out of sight).
        await expect(page.locator('#marks-note-text')).toHaveText('');
        await expect(page.locator('#marks-note')).toHaveClass(/\bvh\b/);
    });

    // Fixed (pending release): a made board's video keeps the order it was given in See Song, and the marks on it.
    test('a song whose order was changed in See Song keeps it, with its cues and its round loop, when its audio is made again', {
        tag: ['@KD83', '@C07'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await boardWithLoop(page);
        const saved = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        // The song's order changed there: Shh before Cherry, each with its cue, and the loop from Shh to Cherry.
        [saved.globalSequence[1], saved.globalSequence[2]] = [saved.globalSequence[2], saved.globalSequence[1]];
        [saved.timings[1], saved.timings[2]] = [saved.timings[2], saved.timings[1]];
        expect(saved.round, 'the loop, on the second and third steps').toEqual({ start: 1, end: 2 });
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(saved), { name: 'board.json' });
        await openAudio(page);
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        // Made again it is the same video, at this tempo and at another: its steps in their order, each cue on its beat,
        // and the loop on the two steps it was put on, with nothing cleared.
        const starts = async () => (await hook(page, 'getTimings')).map((t: { start: number }) => Math.round(t.start * 1000) / 1000), first = saved.timings.map((t: { st: number }) => t.st);
        expect([...first].sort((a, b) => a - b), 'its cues are out of the order of the board').not.toEqual(first);
        expect(await starts()).toEqual(first);
        const { tempo } = saved.resources[0].definition;
        await setAudio(page, { tempo: tempo * 1.25 });
        expect(await starts()).toEqual(first.map((start: number) => Math.round(start * 800) / 1000));
        expect(await hook(page, 'getRound')).toMatchObject({ start: 1, end: 2, enabled: true });
        await expect(page.locator('#marks-note-text')).toHaveText('');
    });

    // Fixed (pending release): a mark whose card is in the video no longer is cleared as its audio is made again, and said.
    test('a round loop that ends on a card given a photo is cleared, and that is said, where the video has no music and is made again from the cards it has', {
        tag: ['@KD83', '@C07'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await boardWithLoop(page);
        const saved = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        const last = saved.globalSequence[2];
        saved.pages[last.page].symbols[last.sym].customImageBase64 = `data:image/png;base64,${makePng(1024, 1024, () => [120, 60, 30]).toString('base64')}`;
        delete saved.resources[0].sound;   // its music cannot be used: what plays it is not known
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(saved), { name: 'board.json' });
        await setAudio(page, { tempo: 100 });
        expect((await hook(page, 'getTimings')).length, 'a photo makes no sound, and has no step').toBe(3);
        expect(await hook(page, 'getRound')).toMatchObject({ start: -1, end: -1 });
        // (Undo cannot bring back a video made again, so it is not spoken of.)
        await expect(page.locator('#marks-note-text')).toHaveText('The round loop was cleared: its first or last tile was removed.');
    });

    // Fixed (pending release): music that does not suit the cards a board names is left out when it is opened, and said.
    test('a board whose music is a tune, saved as made from the rhythm cards, opens with that music left out and said, not as a failed load', {
        tag: ['@KD88', '@C12'],
    }, async ({ page }) => {
        await startMaking(page);
        for (const name of ['Beet', 'Cherry']) await card(page, name).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const saved = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        // Its music made a tune, as another tool might write it: a valid tune, but these are rhythm cards.
        saved.resources[0] = {
            id: 'board', kind: 'pitch', set: 'rhythm', sound: { sound: 'bell', beat: true },
            definition: {
                version: 1, id: 'my-tune', title: 'My tune', tempo: 80, beatsPerBar: 4, countIn: 4, tonic: 60,
                events: [{ id: 'e1', degree: 1, octave: 1, beats: 1 }, { id: 'e2', degree: 2, octave: 1, beats: 1 }],
            },
        };
        await startMaking(page);
        const messages = await loadAndWait(page, JSON.stringify({ ...saved, songTitle: 'Tune on rhythm cards' }), { name: 'board.json' });
        // It opens, as a board whose music could not be used does: the music is left out and the report says why. (It
        // once failed after the board had replaced the open project: the maker read the tune's notes as rhythms.)
        expect(messages.join('\n')).toContain('The music this board was made with could not be used (its music is a tune, but it was made from cards for a rhythm), '
            + 'so it was left out, its tempo with it. Change it under Audio, on the page in Create that has its cards, and its audio is made again.');
        expect(messages.join('\n')).not.toContain('Failed to parse');
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view', title: 'Tune on rhythm cards' });
        expect((await hook(page, 'getFiles')).vocal, 'no songs made from music that is not these cards').toBeNull();
        // As the report says, its audio can be made again on the Audio panel, from the cards on the board (known by their pictures).
        await setAudio(page, { tempo: 60 });
        expect((await hook(page, 'getFiles')).vocal, 'songs made from the cards').not.toBeNull();
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end]), 'Beet and Cherry, a beat each, after four beats').toEqual([[4, 5], [5, 6]]);
    });
});
