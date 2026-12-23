// Whole PDF pages in the app (KD55; the owner's decision of 22 December 2026: look for artwork outside the page a
// PDF shows, offer it where there is some, keep the original, and say plainly where there is none).
//
// A PDF chosen as the board is looked round, page by page (src/runtime/pdf-sheet.ts; what the looking finds on every
// fixture is in pdf-whole-sheet.spec.ts). Here, in the built app:
//   - the Songboard card says what was found, in a few words on its own line, and nothing on the Upload view moves;
//   - a PDF with nothing outside its pages starts a project as it always did, with no question;
//   - a PDF with more is asked about when the project is started, with both pages drawn: the page as the PDF shows
//     it makes the project it always made; the whole sheet makes its pages that much wider, with every tile whole;
//   - shutting the question starts nothing;
//   - the choice is kept with the project: saved as 0.2.4, and opened again from a package, or from its file with
//     the PDF offered, the page is the same picture;
//   - the PDF itself is never changed;
//   - turned pages, a page that does not start at the sheet's corner, and a PDF of which only one page has more;
//   - what cannot be had is said: a sheet too large to draw (Start says so, and offers the page as the PDF shows
//     it), artwork that runs on past where it was looked for, and a PDF that cannot be read;
//   - a tile of a wider page is drawn again from the PDF at the size a video shows it, and it is the same tile.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import type { PictureDraw } from '../../src/testing/hooks';
import { SHEET_KEPT } from '../../src/runtime/pdf-sheet';
import { confirmDialog, dropFiles, hook, openApp, openFile, saveAll, saveProject } from './support/app';
import { assetIdOfFile, boardFiles, createProject, fixtureFile, manifest, pageAreaFile, uploadFiles } from './support/fixtures';
import { saveAnyway } from './migration/helpers';
import { buildProject, loadSpec } from './support/project';
import { expect, test } from './support/test';

const SONG = fixtureFile('audio/song8-full-44k.wav');
const CROP = pageAreaFile('crop-hides-art');
const PDF = 'application/pdf';
const BOX = { left: 44, top: 59, right: 43, bottom: 59 };
/** crop-hides-art as the PDF shows it, and read as wide as BOX: pixels at two a point. */
const AS_SHOWN = { width: 950, height: 1203 };
const WHOLE = { width: 950 + (BOX.left + BOX.right) * 2, height: 1203 + (BOX.top + BOX.bottom) * 2 };

const offer = async (page: Page) => (await hook(page, 'getSheetOffer'))!;
/** Wait until the PDF held has been looked round, and give what that came to. */
async function looked(page: Page, phase: string) {
    await expect.poll(async () => (await offer(page)).phase, { timeout: 30_000 }).toBe(phase);
    return offer(page);
}
const card = (page: Page) => page.locator('#status-songboard');
const question = (page: Page) => page.locator('#sheet-panel');
const start = (page: Page) => page.locator('#generate-button');
const view = async (page: Page) => (await hook(page, 'getView')).view;
const pages = async (page: Page) => (await hook(page, 'getPages')).map((p) => ({ width: p.width, height: p.height, tiles: p.tiles.length }));
const sources = async (page: Page) => (await hook(page, 'getSources')).pages;

/** The tiles of a page-area fixture's page, as the app should find them on that page read as wide as `box`: pixels. */
function tilesOn(name: string, pageIndex: number, box: typeof BOX) {
    const facts = manifest().pageAreas[name].pages[pageIndex];
    // The board's own frame is the sheet's; the page begins `area` in from it, and the wider page `box` out from that.
    return facts.tiles.map((t) => ({
        x: (t.x - facts.area[0] + box.left) * 2, y: (t.y - facts.area[1] + box.top) * 2, width: t.w * 2, height: t.h * 2,
    }));
}
/**
 * How far a found tile is from where the fixture draws it: the most of its four sides, in pixels. A tile is found with
 * the outer half of its border (2.5 pt wide, so 2.5 pixels a side) and a pixel of soft edge, on a whole pixel: within
 * NEAR. A tile the page's edge cuts is tens of pixels short.
 */
const NEAR = 5;
const off = (found: { x: number; y: number; width: number; height: number }, drawn: { x: number; y: number; width: number; height: number }) => Math.max(
    Math.abs(found.x - drawn.x), Math.abs(found.y - drawn.y),
    Math.abs(found.x + found.width - drawn.x - drawn.width), Math.abs(found.y + found.height - drawn.y - drawn.height),
);

test.describe('@whole-sheet what the Upload view says of a PDF, and what Start then does', () => {
    test('an ordinary PDF: the card says that nothing is hidden, Start asks nothing, and the project is as it always was', async ({ page }) => {
        await openApp(page);
        // Before any file, and with pictures as the board, nothing is said: only a PDF has a page to be read wider than.
        expect((await offer(page)).phase).toBe('none');
        await uploadFiles(page, boardFiles('image-3page'));
        await expect(card(page)).toHaveText('3 images loaded');
        expect(await offer(page)).toMatchObject({ phase: 'none', name: null, said: '' });

        await uploadFiles(page, [...boardFiles('a4p-4x4'), SONG]);
        expect(await looked(page, 'nothing')).toMatchObject({ name: 'a4p-4x4.pdf', pages: [{ kind: 'none' }], asking: false });
        await expect(card(page)).toHaveText('PDF Loaded. Nothing is cut off.');
        await expect(page.locator('#sheet-said')).toHaveAttribute('role', 'status');
        // More files chosen: the card's line is written afresh by the page, and still says it. The PDF is not looked at twice.
        await uploadFiles(page, [fixtureFile('audio/song8-backing-44k.wav')]);
        await expect(card(page)).toHaveText('PDF Loaded. Nothing is cut off.');
        await expect(page.locator('#sheet-said')).toHaveCount(1);
        expect((await offer(page)).looks, 'PDFs looked round').toBe(1);

        await start(page).click();
        await expect.poll(() => view(page), { timeout: 60_000 }).toBe('define-symbols-view');
        expect(await question(page).isVisible()).toBe(false);
        expect(await pages(page)).toEqual([{ width: 1190, height: 1683, tiles: 16 }]);
        expect(await sources(page)).toEqual([{ asset: assetIdOfFile(boardFiles('a4p-4x4')[0]), page: 1 }]);
        expect(await hook(page, 'getPageBoxes')).toEqual([null]);
        expect((await saveProject(page)).json.version).toBe('0.2.1');
    });

    test('a PDF of several pages is looked round page by page; another PDF is looked at afresh; with the PDF gone, nothing is said', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, boardFiles('two-page'));
        expect(await looked(page, 'nothing')).toMatchObject({ name: 'two-page.pdf', pages: [{ kind: 'none' }, { kind: 'none' }] });
        await expect(card(page)).toHaveText('PDF Loaded. Nothing is cut off.');

        await uploadFiles(page, [CROP]);
        expect(await looked(page, 'found')).toMatchObject({ name: 'crop-hides-art.pdf', pages: [{ kind: 'sheet', pageBox: BOX, more: false }], previewOf: 1 });
        await expect(card(page)).toHaveText('PDF Loaded. Part is cut off.');

        await page.locator('#list-songboard .remove-btn').click();
        await expect(card(page)).toHaveText('No images loaded');
        expect(await offer(page)).toMatchObject({ phase: 'none', name: null, pages: [], previewOf: null, said: '' });
        await expect(page.locator('#sheet-said')).toHaveCount(0);
    });

    test('a PDF chosen while another is still being looked at: what is said is of the PDF now held', async ({ page }) => {
        await openApp(page);
        // Two PDFs dropped one straight after the other, in one step of the page: three pages to look round, then one.
        // The second is done first, and the first must then tell nobody.
        const files = [boardFiles('three-page-40')[0], CROP].map((file) => ({ name: path.basename(file), base64: fs.readFileSync(file).toString('base64') }));
        await page.evaluate((dropped) => {
            const zone = document.getElementById('unified-drop-zone')!;
            for (const f of dropped) {
                const data = new DataTransfer();
                data.items.add(new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.name, { type: 'application/pdf' }));
                zone.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
            }
        }, files);
        const held = { name: 'crop-hides-art.pdf', pages: [{ kind: 'sheet', pageBox: BOX, more: false }], previewOf: 1 };
        expect(await looked(page, 'found')).toMatchObject({ ...held, looks: 2 });
        // And it stays so once the first PDF's looking has ended.
        await page.waitForTimeout(1_500);
        expect(await offer(page)).toMatchObject({ phase: 'found', ...held });
        await expect(card(page)).toHaveText('PDF Loaded. Part is cut off.');
    });

    // The card's line is one line, and stays one. A second line there takes its room from the file's own row, with the
    // file's name and the button that removes it: so what the card says is a few words, whatever was found.
    for (const [width, height] of [[1024, 768], [1280, 720], [1366, 768]] as const) {
        test(`nothing on the Upload view moves for what the card says, whatever was found, in a window ${width} by ${height}`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await openApp(page);
            const where = () => page.evaluate(() => Object.fromEntries(['#card-songboard', '#status-songboard', '#list-songboard', '#list-songboard .remove-btn', '#card-vocal', '#generate-button', '#generate-button .tile-label'].map((sel) => {
                const r = document.querySelector(sel)!.getBoundingClientRect();
                return [sel, [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]];
            })));
            const unreadable = { name: 'not-a-pdf.pdf', mimeType: PDF, buffer: Buffer.from('this is not a PDF at all') };
            for (const [file, phase, words] of [
                [boardFiles('a4p-4x4')[0], 'nothing', 'Nothing is cut off.'],
                [CROP, 'found', 'Part is cut off.'],
                [pageAreaFile('crop-large'), 'too-large', 'Part is cut off.'],
                [unreadable, 'failed', 'Edges not checked.'],
            ] as const) {
                const chooser = page.waitForEvent('filechooser');
                await page.locator('#upload-view .browse-btn').click();
                await (await chooser).setFiles(typeof file === 'string' ? [file, SONG] : [file]);
                await looked(page, phase);
                await expect(card(page)).toHaveText(`PDF Loaded. ${words}`);
                const said = await where();
                await page.evaluate(() => { document.getElementById('sheet-said')!.style.display = 'none'; });
                const unsaid = await where();
                await page.evaluate(() => { document.getElementById('sheet-said')!.style.display = ''; });
                // The line itself is longer, and centred, so its own left and width differ: it is no taller, and no lower.
                for (const at of [said, unsaid]) at['#status-songboard'] = [at['#status-songboard'][1], at['#status-songboard'][3]];
                expect(said, `${phase}: with the words, and with them taken out of sight`).toEqual(unsaid);
                // The file's row is whole (as tall as the song's row beside it, 30 pixels, with its button's middle in it); the
                // line is inside the card; and the action tiles' words end inside the window.
                const row = said['#list-songboard'], button = said['#list-songboard .remove-btn'];
                expect(row[3], `${phase}: the height of the file's row`).toBeGreaterThanOrEqual(30);
                const middle = button[1] + button[3] / 2;
                expect(middle > row[1] && middle < row[1] + row[3], `${phase}: the file's remove button is in its row`).toBe(true);
                const inside = await page.evaluate(() => {
                    const line = document.getElementById('sheet-said')!.getBoundingClientRect();
                    const box = document.getElementById('card-songboard')!.getBoundingClientRect();
                    return line.left >= box.left && line.right <= box.right;
                });
                expect(inside, `${phase}: the words are inside the card`).toBe(true);
                const label = said['#generate-button .tile-label'];
                expect(label[1] + label[3], `${phase}: Start Project's own words are in the window`).toBeLessThanOrEqual(height);
            }
        });
    }
});

test.describe('@whole-sheet a PDF that keeps artwork outside its page', () => {
    test('Start asks which to use, with both pages drawn; shut without an answer, nothing is started', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, [CROP, SONG]);
        await looked(page, 'found');
        await expect(card(page)).toHaveText('PDF Loaded. Part is cut off.');
        await expect(question(page)).toBeHidden();

        await start(page).click();
        await expect(question(page)).toBeVisible();
        expect(await offer(page)).toMatchObject({ asking: true });
        expect(await view(page), 'nothing is started while it asks').toBe('upload-view');
        await expect(question(page)).toHaveAccessibleName('Which should the project use?');
        await expect(question(page)).toHaveAccessibleDescription('This PDF keeps artwork outside the edge of its page.');
        await expect(page.locator('#btn-sheet-page')).toHaveAccessibleName('The page as the PDF shows it');
        await expect(page.locator('#btn-sheet-whole')).toHaveAccessibleName('The whole sheet 16 mm more on the left, 21 mm above, 15 mm on the right and 21 mm below');
        await expect(page.locator('#sheet-panel-kept')).toHaveText(SHEET_KEPT);
        // The answer that changes nothing is the one a key press gives.
        await expect(page.locator('#btn-sheet-page')).toBeFocused();

        // Both pages are drawn: the page in its own shape, the sheet in the wider one.
        const pictures = await page.evaluate(() => ['sheet-preview-page', 'sheet-preview-whole'].map((id) => {
            const c = document.getElementById(id) as HTMLCanvasElement;
            const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
            let ink = 0, atEdge = 0, outline = 0;
            for (let i = 0; i < d.length; i += 4) {
                const x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width);
                if (d[i] === 0x1a && d[i + 1] === 0x1a && d[i + 2] === 0x2e) outline++;
                if (d[i] >= 200 && d[i + 1] >= 200 && d[i + 2] >= 200) continue;
                ink++;
                if (x === 0 || y === 0 || x === c.width - 1 || y === c.height - 1) atEdge++;
            }
            const box = c.getBoundingClientRect();
            return { shape: c.width / c.height, shown: [Math.round(box.width), Math.round(box.height)], ink: ink / (d.length / 4), atEdge, outline };
        }));
        expect(pictures[0].shape).toBeCloseTo(476 / 602, 2);
        expect(pictures[1].shape).toBeCloseTo((476 + 87) / (602 + 118), 2);
        for (const p of pictures) {
            expect(Math.max(...p.shown), 'the longer side of a picture, in CSS pixels').toBeGreaterThanOrEqual(200);
            expect(p.ink, 'the share of a picture that is drawn on').toBeGreaterThan(0.05);
        }
        // The page's picture is cut where the page is: its tiles run off its edge. The sheet's is not: there is clear
        // paper all round what was found, and the page's own area is marked on it with a broken line.
        expect(pictures[0].atEdge, 'inked pixels on the very edge of the page\'s picture').toBeGreaterThan(20);
        expect(pictures[1].atEdge, 'inked pixels on the very edge of the whole sheet\'s picture').toBe(0);
        expect(pictures[0].outline, 'pixels of the outline\'s colour on the page\'s picture').toBe(0);
        expect(pictures[1].outline, 'pixels of the outline\'s colour on the whole sheet\'s picture').toBeGreaterThan(200);

        // "Not now", Escape, and the press of Start again: no answer is no project, and the question comes back.
        await page.locator('#btn-sheet-cancel').click();
        await expect(question(page)).toBeHidden();
        await expect(start(page)).toBeFocused();
        expect([await view(page), (await pages(page)).length, (await offer(page)).asking]).toEqual(['upload-view', 0, false]);
        await start(page).click();
        await expect(question(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(question(page)).toBeHidden();
        await expect.poll(async () => (await offer(page)).asking).toBe(false);
        expect([await view(page), (await pages(page)).length]).toEqual(['upload-view', 0]);
        await expect(card(page)).toHaveText('PDF Loaded. Part is cut off.');
    });

    test('the page as the PDF shows it: the project it always made, saved as it always was', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, [CROP, SONG]);
        await createProject(page, 'page');
        await expect(question(page)).toBeHidden();
        expect(await pages(page)).toEqual([{ ...AS_SHOWN, tiles: 9 }]);
        expect(await sources(page)).toEqual([{ asset: assetIdOfFile(CROP), page: 1 }]);
        expect(await hook(page, 'getPageBoxes')).toEqual([null]);
        const saved = (await saveProject(page)).json;
        expect(saved.version).toBe('0.2.1');
        expect('pageBox' in saved.pages[0].source).toBe(false);
        // Its outer tiles are cut by the page's edge, as they always were: only the middle one is whole.
        const drawn = tilesOn('crop-hides-art', 0, { left: 0, top: 0, right: 0, bottom: 0 });
        const found = (await hook(page, 'getPages'))[0].tiles;
        expect(found.filter((t) => drawn.some((d) => off(t, d) <= NEAR)), 'tiles found whole').toHaveLength(1);
    });

    test('the whole sheet: the page is that much wider, every tile is whole, and the project says how it was read', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, [CROP, SONG]);
        await createProject(page, 'whole');
        await expect(question(page)).toBeHidden();
        expect(await pages(page)).toEqual([{ ...WHOLE, tiles: 9 }]);
        expect([WHOLE.width, WHOLE.height]).toEqual([1124, 1439]);
        expect(await sources(page)).toEqual([{ asset: assetIdOfFile(CROP), page: 1, pageBox: BOX }]);
        expect(await hook(page, 'getPageBoxes')).toEqual([BOX]);
        // Every tile the fixture draws is found, where it draws it, to its border's width.
        const drawn = tilesOn('crop-hides-art', 0, BOX);
        const found = (await hook(page, 'getPages'))[0].tiles;
        for (const d of drawn) expect(Math.min(...found.map((t) => off(t, d))), `a tile at ${d.x}, ${d.y}`).toBeLessThanOrEqual(NEAR);
        // The PDF is as it was given: what the app holds of it still has the bytes it was named by.
        expect((await hook(page, 'verifyAssets')).every((a) => a.ok)).toBe(true);

        // An edit and its Undo leave the page read as wide: the record is the page's, not the moment's.
        await page.locator('#btn-clear-page').click();
        await confirmDialog(page).confirm.click();
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(0);
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(9);
        expect(await pages(page)).toEqual([{ ...WHOLE, tiles: 9 }]);
        expect(await hook(page, 'getPageBoxes')).toEqual([BOX]);
        expect((await saveProject(page)).json.pages[0].source).toEqual({ asset: assetIdOfFile(CROP), page: 1, pageBox: BOX });
    });

    test('kept through save and reopen: the file says 0.2.4, the package opens to the same page, and so does the file with the PDF offered again', async ({ page }) => {
        test.setTimeout(180_000);
        await openApp(page);
        await uploadFiles(page, [CROP, SONG]);
        await createProject(page, 'whole');
        const made = await hook(page, 'pageHashes');
        expect(made).toMatchObject([WHOLE]);
        const tiles = (await hook(page, 'getPages'))[0].tiles;

        const saved = await saveProject(page);
        expect(saved.json.version).toBe('0.2.4');
        expect(saved.json.pages[0]).toMatchObject({ ...WHOLE, source: { asset: assetIdOfFile(CROP), page: 1, pageBox: BOX } });
        const pkg = await saveAll(page);
        // The package holds the PDF itself, byte for byte: nothing was cut from it or added to it.
        expect(pkg.buffer.includes(fs.readFileSync(CROP)), 'the original PDF is in the package as it was given').toBe(true);

        // The package, in a page of its own: the same page, the same picture, the same tiles, and it still says how it was read.
        await openApp(page);
        await openFile(page, { name: 'whole.seesong', mimeType: 'application/octet-stream', buffer: pkg.buffer });
        await expect.poll(() => view(page)).toBe('define-symbols-view');
        expect(await hook(page, 'pageHashes')).toEqual(made);
        expect((await hook(page, 'getPages'))[0].tiles).toEqual(tiles);
        expect(await hook(page, 'getPageBoxes')).toEqual([BOX]);
        // Opened again before its tiles have times, a project is warned of that when it is saved: saved all the same.
        const again = await saveAnyway(page);
        expect([again.version, again.pages[0].source]).toEqual(['0.2.4', { asset: assetIdOfFile(CROP), page: 1, pageBox: BOX }]);
        expect((await hook(page, 'verifyAssets')).every((a) => a.ok)).toBe(true);

        // The file alone, in a page of its own: the page is there with no picture; the PDF dropped on it puts back the same one.
        await openApp(page);
        await openFile(page, { name: 'whole.json', mimeType: 'application/json', buffer: saved.buffer });
        await expect.poll(() => view(page)).toBe('define-symbols-view');
        expect(await hook(page, 'getPageBoxes')).toEqual([BOX]);
        expect((await hook(page, 'pageHashes'))[0].sha256, 'without the PDF the page has no picture of it').not.toBe(made[0].sha256);
        expect(await dropFiles(page, '#define-symbols-view', [{ path: CROP, name: 'crop-hides-art.pdf', mimeType: PDF }]), 'the app takes the drop').toBe(true);
        await expect.poll(() => hook(page, 'pageHashes'), { timeout: 20_000 }).toEqual(made);
        expect(await sources(page)).toEqual([{ asset: assetIdOfFile(CROP), page: 1, pageBox: BOX }]);
    });

    test('opened with the PDF already held in the Upload view, a saved project takes its wider page from it', async ({ page }) => {
        test.setTimeout(120_000);
        await openApp(page);
        await uploadFiles(page, [CROP, SONG]);
        await createProject(page, 'whole');
        const made = await hook(page, 'pageHashes');
        const saved = await saveProject(page);

        await openApp(page);
        await uploadFiles(page, [CROP]);
        await looked(page, 'found');
        await openFile(page, { name: 'whole.json', mimeType: 'application/json', buffer: saved.buffer });
        await expect.poll(() => view(page)).toBe('define-symbols-view');
        // The project says how wide its page is read: nothing is asked, and nothing is looked for again.
        await expect(question(page)).toBeHidden();
        await expect.poll(() => hook(page, 'pageHashes'), { timeout: 20_000 }).toEqual(made);
    });
});

test.describe('@whole-sheet turned pages, pages that begin elsewhere, and PDFs of several pages', () => {
    for (const [name, box, size] of [
        ['crop-offset', BOX, [1124, 1439]],
        ['crop-offset-rot90', { left: 59, top: 44, right: 59, bottom: 43 }, [1439, 1124]],
        ['crop-offset-rot180', BOX, [1124, 1439]],
        ['crop-offset-rot270', { left: 59, top: 44, right: 59, bottom: 43 }, [1439, 1124]],
    ] as const) {
        test(`${name}: the whole sheet is the page as shown and the artwork round it, with all nine tiles whole`, async ({ page }) => {
            await openApp(page);
            await uploadFiles(page, [pageAreaFile(name), SONG]);
            await createProject(page, 'whole');
            expect(await pages(page)).toEqual([{ width: size[0], height: size[1], tiles: 9 }]);
            expect(await hook(page, 'getPageBoxes')).toEqual([box]);
            // Whole tiles: each the fixture's size (and its border), the long side along the page's as it is shown.
            const facts = manifest().pageAreas[name].pages[0];
            const turned = facts.rotate === 90 || facts.rotate === 270;
            const want = [(facts.tiles[0].w + 2.5) * 2, (facts.tiles[0].h + 2.5) * 2];
            for (const t of (await hook(page, 'getPages'))[0].tiles) {
                const got = turned ? [t.height, t.width] : [t.width, t.height];
                expect(Math.abs(got[0] - want[0]), `a tile ${got[0]} wide, of ${want[0]}`).toBeLessThanOrEqual(3);
                expect(Math.abs(got[1] - want[1]), `a tile ${got[1]} tall, of ${want[1]}`).toBeLessThanOrEqual(3);
            }
        });
    }

    test('artwork above the page only: the whole sheet is a point wider each side too, so that it is never only taller', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, [pageAreaFile('crop-top-only'), SONG]);
        await createProject(page, 'whole');
        const box = { left: 1, top: 59, right: 1, bottom: 0 };
        expect(await hook(page, 'getPageBoxes')).toEqual([box]);
        // As the PDF shows it: 1190 by 1443 (the top 120 pt cut off).
        expect(await pages(page)).toEqual([{ width: 1190 + 4, height: 1443 + 118, tiles: 9 }]);
        const drawn = tilesOn('crop-top-only', 0, box);
        const found = (await hook(page, 'getPages'))[0].tiles;
        for (const d of drawn) expect(Math.min(...found.map((t) => off(t, d))), `a tile at ${d.x}, ${d.y}`).toBeLessThanOrEqual(NEAR);
    });

    test('two pages, one of them cut: the question says which, the pictures are of that page, and only that page is read wider', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, [pageAreaFile('crop-second-page'), SONG]);
        expect(await looked(page, 'found')).toMatchObject({ pages: [{ kind: 'none' }, { kind: 'sheet', pageBox: BOX }], previewOf: 2 });
        await expect(card(page)).toHaveText('PDF Loaded. Part is cut off.');
        await start(page).click();
        await expect(question(page)).toHaveAccessibleDescription('This PDF keeps artwork outside the edges of 1 of its 2 pages (page 2).');
        await expect(page.locator('#sheet-whole-words')).toHaveText('16 mm more on the left, 21 mm above, 15 mm on the right and 21 mm below (page 2)');
        await expect(page.locator('#sheet-page-words')).toHaveText('(page 2)');
        await page.locator('#btn-sheet-whole').click();
        await expect.poll(() => view(page), { timeout: 60_000 }).toBe('define-symbols-view');
        expect(await pages(page)).toEqual([{ width: 1190, height: 1683, tiles: 9 }, { ...WHOLE, tiles: 9 }]);
        expect(await hook(page, 'getPageBoxes')).toEqual([null, BOX]);
        const file = pageAreaFile('crop-second-page');
        const saved = (await saveProject(page)).json;
        expect(saved.version).toBe('0.2.4');
        expect(saved.pages.map((p: { source: unknown }) => p.source)).toEqual([
            { asset: assetIdOfFile(file), page: 1 },
            { asset: assetIdOfFile(file), page: 2, pageBox: BOX },
        ]);
    });
});

test.describe('@whole-sheet what cannot be had, said', () => {
    test('a sheet too large to draw: Start says so and offers the page as the PDF shows it, which makes the project it always made', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, [pageAreaFile('crop-large'), SONG]);
        expect(await looked(page, 'too-large')).toMatchObject({ pages: [{ kind: 'too-large', width: 4736, height: 4736 }], previewOf: 1 });
        await expect(card(page)).toHaveText('PDF Loaded. Part is cut off.');

        await start(page).click();
        await expect(question(page)).toBeVisible();
        expect(await view(page), 'nothing is started while it says so').toBe('upload-view');
        await expect(question(page)).toHaveAccessibleName('The whole sheet is too large to use');
        await expect(question(page)).toHaveAccessibleDescription('This PDF keeps artwork outside the edge of its page, but the sheet that would hold it is too large to use. The project can use the page as the PDF shows it.');
        // One way on, and the way out: the whole sheet is not on offer, and nothing is said of a choice being kept.
        await expect(page.locator('#btn-sheet-whole')).toBeHidden();
        await expect(page.locator('#sheet-panel-kept')).toBeHidden();
        await expect(page.locator('#btn-sheet-page')).toBeFocused();
        await expect(page.locator('#btn-sheet-page')).toHaveAccessibleName('The page as the PDF shows it');
        const drawn = await page.evaluate(() => {
            const c = document.getElementById('sheet-preview-page') as HTMLCanvasElement;
            const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
            let ink = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255 && (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200)) ink++;
            const box = c.getBoundingClientRect();
            return { shape: c.width / c.height, shown: [Math.round(box.width), Math.round(box.height)], ink: ink / (d.length / 4) };
        });
        // The page is pictured, at the size the question's pictures are: a canvas nothing was drawn on is one pixel square.
        expect(Math.max(...drawn.shown), 'the longer side of the page\'s picture, in CSS pixels').toBeGreaterThanOrEqual(200);
        expect(drawn.shape, 'the page\'s picture is the page\'s shape: square').toBeCloseTo(1, 2);
        expect(drawn.ink, 'the share of the page\'s picture that is drawn on').toBeGreaterThan(0.05);
        // The one way on is in the middle of the panel, not left where the first of two would be.
        const off = await page.evaluate(() => {
            const option = document.getElementById('btn-sheet-page')!.getBoundingClientRect(), panel = document.getElementById('sheet-panel')!.getBoundingClientRect();
            return Math.abs((option.left + option.right) / 2 - (panel.left + panel.right) / 2);
        });
        expect(off, 'how far the one option\'s middle is from the panel\'s, in pixels').toBeLessThanOrEqual(2);
        await expect(page.locator('#sheet-page-words')).toBeHidden();

        // "Not now" starts nothing; the page as the PDF shows it is the project as it always was.
        await page.locator('#btn-sheet-cancel').click();
        await expect(question(page)).toBeHidden();
        expect([await view(page), (await pages(page)).length]).toEqual(['upload-view', 0]);
        await start(page).click();
        await page.locator('#btn-sheet-page').click();
        await expect.poll(() => view(page), { timeout: 60_000 }).toBe('define-symbols-view');
        expect(await pages(page)).toMatchObject([{ width: 3000, height: 3000 }]);
        expect(await hook(page, 'getPageBoxes')).toEqual([null]);
        expect((await saveProject(page)).json.version).toBe('0.2.1');

        // A question asked of another PDF afterwards is a question again, with its second answer back.
        await openApp(page);
        await uploadFiles(page, [CROP, SONG]);
        await looked(page, 'found');
        await start(page).click();
        await expect(question(page)).toHaveAccessibleName('Which should the project use?');
        await expect(page.locator('#btn-sheet-whole')).toBeVisible();
        await expect(page.locator('#sheet-panel-kept')).toHaveText(SHEET_KEPT);
    });

    test('artwork that runs on past where it was looked for: the question says there may be more, and the sheet is as far as was looked', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, [pageAreaFile('crop-deep'), SONG]);
        const deep = { left: 300, top: 300, right: 300, bottom: 300 };
        expect(await looked(page, 'found')).toMatchObject({ pages: [{ kind: 'sheet', pageBox: deep, more: true }] });
        await start(page).click();
        await expect(question(page)).toHaveAccessibleDescription('This PDF keeps artwork outside the edge of its page. It runs as far as was looked, so there may be more of it still.');
        await page.locator('#btn-sheet-whole').click();
        await expect.poll(() => view(page), { timeout: 60_000 }).toBe('define-symbols-view');
        // The page was 300 pt square (600 pixels), and is three times that each way.
        expect(await pages(page)).toMatchObject([{ width: 1800, height: 1800 }]);
        expect(await hook(page, 'getPageBoxes')).toEqual([deep]);
    });

    test('a PDF that cannot be read: the card says its edges were not checked, and Start fails as it always did', async ({ page }) => {
        await openApp(page);
        const chooser = page.waitForEvent('filechooser');
        await page.locator('#upload-view .browse-btn').click();
        await (await chooser).setFiles([{ name: 'not-a-pdf.pdf', mimeType: PDF, buffer: Buffer.from('this is not a PDF at all') }, { name: path.basename(SONG), mimeType: 'audio/wav', buffer: fs.readFileSync(SONG) }]);
        await looked(page, 'failed');
        await expect(card(page)).toHaveText('PDF Loaded. Edges not checked.');
        await start(page).click();
        await expect(page.locator('#error-box')).toBeVisible({ timeout: 30_000 });
        expect(await view(page)).toBe('upload-view');
        expect(await question(page).isVisible()).toBe(false);
    });
});

test.describe('@whole-sheet a wider page in a video', () => {
    /** Mean absolute difference of 8 x 8 averages inside `r` between frame `small` and frame `big` drawn at `small`'s size (0-255). */
    function apart(page: Page, small: string, big: string, r: { x: number; y: number; w: number; h: number }): Promise<number> {
        return page.evaluate(async ({ small, big, r }) => {
            const decode = async (src: string) => { const im = new Image(); im.src = src; await im.decode(); return im; };
            const a = await decode(small), b = await decode(big);
            const read = (im: HTMLImageElement) => {
                const c = new OffscreenCanvas(a.naturalWidth, a.naturalHeight);
                const ctx = c.getContext('2d')!;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(im, 0, 0, c.width, c.height);
                return ctx.getImageData(r.x, r.y, r.w, r.h).data;
            };
            const p = read(a), q = read(b);
            let sum = 0, n = 0;
            for (let y = 0; y + 8 <= r.h; y += 8) for (let x = 0; x + 8 <= r.w; x += 8) {
                for (let ch = 0; ch < 3; ch++) {
                    let s = 0, t = 0;
                    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const at = ((y + j) * r.w + x + i) * 4 + ch; s += p[at]; t += q[at]; }
                    sum += Math.abs(s - t) / 64; n++;
                }
            }
            return sum / n;
        }, { small, big, r });
    }
    async function drawsOf(page: Page, height: number, draw: () => Promise<unknown>): Promise<PictureDraw[]> {
        await hook(page, 'logTileDraws', true);
        let notes: PictureDraw[] = [];
        try { await draw(); } finally { notes = await hook(page, 'logTileDraws', false); }
        return notes.filter((d) => d.frame[1] === height);
    }

    test('the tile being sung is drawn again from the PDF at the size the video shows it, and is the tile the page shows', async ({ page }) => {
        test.setTimeout(240_000);
        const micro = loadSpec('micro');
        await buildProject(page, { ...micro, board: undefined, boardFiles: ['pagearea/crop-hides-art.pdf'], sheet: 'whole' });
        expect(await hook(page, 'getPageBoxes')).toEqual([BOX]);
        const steps = await hook(page, 'getTimings');
        const t = Math.round(((steps[1].start + steps[1].end) / 2) * 30) / 30;

        let small = '', big = '';
        const atSmall = await drawsOf(page, 360, async () => { small = await hook(page, 'frameAtSize', t, 360); });
        const atBig = await drawsOf(page, 1080, async () => { big = await hook(page, 'frameAtSize', t, 1080); });
        const sung = (draws: PictureDraw[]) => draws.filter((d) => d.tile === 1).sort((a, b) => b.drawn[0] * b.drawn[1] - a.drawn[0] * a.drawn[1])[0];
        const drawnBig = sung(atBig), drawnSmall = sung(atSmall);
        expect(drawnBig, 'the tile being sung is drawn').toBeTruthy();
        // At 1080 pixels the tile is bigger than its piece of the page: it is drawn again from the PDF, at that size or near it.
        expect(drawnBig.from, 'what the tile is drawn from at 1080 pixels').toBe('pdf');
        expect(Math.min(drawnBig.source[0] / drawnBig.drawn[0], drawnBig.source[1] / drawnBig.drawn[1])).toBeGreaterThanOrEqual(0.95);
        expect((await hook(page, 'getSharpPictures')).downsized).toBe(0);
        // And it is the same tile, where the small frame has it: the two frames agree inside it, fine detail aside.
        const r = { x: Math.ceil(drawnSmall.at[0]) + 2, y: Math.ceil(drawnSmall.at[1]) + 2, w: Math.floor(drawnSmall.drawn[0]) - 4, h: Math.floor(drawnSmall.drawn[1]) - 4 };
        const far = await apart(page, small, big, r);
        test.info().annotations.push({ type: 'sharp tile', description: `drawn ${drawnBig.drawn.map(Math.round).join(' x ')} from ${drawnBig.from} ${drawnBig.source.map(Math.round).join(' x ')}; ${far.toFixed(2)} apart from the 360-pixel frame in 8 x 8 averages` });
        expect(far, 'the mean difference between the two frames inside the tile, in 8 x 8 averages').toBeLessThan(4);
    });
});
