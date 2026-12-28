// Pictures of one's own, several at once (the owner, 23 December 2026: "when adding own image, allow bulk upload").
//
// Two tools add a picture of the person's own, and each took one file at a time: See Song's Upload Image, in the panel
// over its page ("Add your own image as a tile"), and the Picture tool beside a Create page's board of cards, which
// pressed See Song's. Both now take as many as are chosen.
//
// On a Create page the tool is the board's own now (addOwnPictures in index.tsx), because building on See Song's showed
// what it did there (KD112). See Song's tool changes the picture of a tile that is selected, and the card last placed
// on a board is always selected: so a picture "added" took that card's place without a word, a second picture took the
// first one's, and on an empty board the picture stood off the page's slots, larger than a card. Now every picture is
// a new tile in the next empty slot, as a card from the tray is, and what the board has no room for goes on new pages.
//
// On See Song's own page one picture with one tile selected still replaces that tile's picture, as it always did
// (c05-define.spec.ts). Several at once are always added, in even rows.

import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import { hook, undoInfo } from './support/app';
import { BELLS, HAND_SIGNS, makeCardsVideo, startCards, trayCard, WRITTEN_NOTES } from './support/bells';
import { canvasPosition, clickCanvas, clickTile, makePng, startBoard, startKaraoke, tileCentre } from './characterisation/upload-define-helpers';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { expect, test } from './support/test';

interface Chosen { name: string; mimeType: string; buffer: Buffer; shape: number }
/** A picture file of one colour with a dark edge, `w` by `h`: no two of these have the same shape, so a tile's box says which it holds. */
const picture = (name: string, w: number, h: number, colour: [number, number, number]): Chosen => ({
    name, mimeType: 'image/png', shape: w / h,
    buffer: makePng(w, h, (x, y) => (x < 4 || y < 4 || x >= w - 4 || y >= h - 4 ? [30, 30, 30] : colour)),
});
const SQUARE = picture('square.png', 240, 240, [220, 40, 40]);
const WIDE = picture('wide.png', 300, 100, [40, 170, 70]);
const TALL = picture('tall.png', 100, 300, [240, 200, 40]);
const BROAD = picture('broad.png', 300, 150, [40, 80, 220]);
const NARROW = picture('narrow.png', 150, 300, [150, 60, 200]);
const NOT_A_PICTURE = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('These are words, not a picture.') };

interface Box { x: number; y: number; width: number; height: number }
/** A box of the given shape, as large as fits in `slot` and centred in it: how a picture stands in its slot. */
function fitted(slot: Box, shape: number): Box {
    const width = Math.min(slot.width, slot.height * shape), height = width / shape;
    return { x: slot.x + (slot.width - width) / 2, y: slot.y + (slot.height - height) / 2, width, height };
}
/** Slot `n` (from 1) of a Create page's board: four across and six down, 153 px squares 24 px apart, from 55, 43. */
const slot = (n: number): Box => ({ x: 55 + ((n - 1) % 4) * 177, y: 43 + Math.floor((n - 1) / 4) * 177, width: 153, height: 153 });

const boxes = async (page: Page, of = 0): Promise<Box[]> => (await hook(page, 'getPages'))[of].tiles.map(({ x, y, width, height }) => ({ x, y, width, height }));
const selected = async (page: Page) => (await hook(page, 'getUi')).selected;
const shownPage = async (page: Page) => (await hook(page, 'getUi')).currentPageIndex;
const sha = (bytes: Buffer | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
/** The SHA-256 of each tile's own picture as the page holds it, read back from the page. */
async function pictureHashes(page: Page, of = 0): Promise<string[]> {
    const srcs = (await hook(page, 'getTilePictures'))[of];
    const bytes = await page.evaluate(async (list) => Promise.all(list.map(async (src) => (src ? Array.from(new Uint8Array(await (await fetch(src)).arrayBuffer())) : []))), srcs);
    return bytes.map((b) => sha(Uint8Array.from(b)));
}
/** Whether two boxes share any area. */
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const asFile = ({ name, mimeType, buffer }: Chosen) => ({ name, mimeType, buffer });
/**
 * Press on tile `index` of the board and move it a little, leaving the pointer down; returns a way to move it further
 * (by client pixels from where it was pressed). For what happens to a drag when pictures land under it.
 */
async function pressAndDrag(page: Page, index: number): Promise<(dx: number, dy: number) => Promise<void>> {
    const canvas = page.locator('#define-canvas');
    // A quarter of the way into the tile: over its middle is the Keep picture shape button of a selected picture.
    const tile = (await boxes(page))[index], centre = await tileCentre(page, index);
    const at = await canvasPosition(page, { x: centre.x - tile.width / 4, y: centre.y - tile.height / 4 });
    await canvas.hover({ position: at });
    const box = (await canvas.boundingBox())!;
    const from = { x: Math.round(box.x + at.x), y: Math.round(box.y + at.y) };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const move = (dx: number, dy: number) => page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
    await move(30, 20);
    return move;
}
/**
 * Undo and Redo put a snapshot back a picture at a time, as the browser decodes each (index.tsx, applyHistorySnapshot),
 * so the pages are as the snapshot has them a moment after the press, not at it. What follows a press is waited for.
 * Read once, straight after, it was a board part of the way back on a slow machine: one page of two, in a check that
 * failed on that alone.
 */
const settles = (check: () => Promise<void>): Promise<void> => expect(check).toPass({ timeout: 15_000 });
const near = (got: Box[], want: Box[]) => {
    expect(got.length, 'how many tiles').toBe(want.length);
    got.forEach((g, i) => {
        for (const side of ['x', 'y', 'width', 'height'] as const) expect(g[side], `tile ${i}'s ${side}`).toBeCloseTo(want[i][side], 6);
    });
};

test.describe('pictures of one\'s own, several at once @own-pictures-many', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test.describe('beside a Create page\'s board of cards', () => {
        /** Press Picture and choose these files; resolves once the board has said what became of them. */
        async function choose(page: Page, files: readonly (Chosen | typeof NOT_A_PICTURE)[]): Promise<void> {
            const chooser = page.waitForEvent('filechooser');
            await page.locator('#make-own-picture').click();
            const about = await page.locator('#resource-live').textContent();
            await (await chooser).setFiles(files.map(({ name, mimeType, buffer }) => ({ name, mimeType, buffer })));
            await expect(page.locator('#resource-live'), 'the board says what became of them').not.toHaveText(about ?? '');
            await expect(page.locator('#resource-live')).not.toHaveText(/^Adding /);
        }
        const said = (page: Page) => page.locator('#resource-live');
        const notice = (page: Page) => page.locator('#make-notice');

        test('a picture is added in the next empty slot and takes no card\'s place, whatever is selected', { tag: '@KD112' }, async ({ page }) => {
            await startCards(page);
            await trayCard(page, 'Do').click();
            await trayCard(page, 'Re').click();
            await expect.poll(async () => (await boxes(page)).length).toBe(2);
            // The card last placed is selected: it is the one a picture took the place of.
            expect(await selected(page)).toEqual([1]);
            const cards = (await hook(page, 'getTilePictures'))[0];

            await choose(page, [SQUARE]);
            near(await boxes(page), [slot(1), slot(2), slot(3)]);
            const after = (await hook(page, 'getTilePictures'))[0];
            expect(after.slice(0, 2), 'both cards are the cards they were').toEqual(cards);
            expect(await pictureHashes(page)).toHaveLength(3);
            expect((await pictureHashes(page))[2], 'the third tile is the picture').toBe(sha(SQUARE.buffer));
            expect(await selected(page)).toEqual([2]);
            await expect(said(page)).toHaveText('Picture placed in slot 3 of 24.');
            // What the tool says of itself when pressed does not stay over the board once the picture is on it.
            await expect(notice(page)).toBeHidden();

            // A second picture straight after: the first is selected now, and it is not replaced either.
            await choose(page, [BROAD]);
            near(await boxes(page), [slot(1), slot(2), slot(3), fitted(slot(4), BROAD.shape)]);
            expect((await pictureHashes(page)).slice(2)).toEqual([sha(SQUARE.buffer), sha(BROAD.buffer)]);
            await expect(said(page)).toHaveText('Picture placed in slot 4 of 24.');

            // The video is made of the two cards, as before: a picture of one's own is on the board, and is not a card.
            await makeCardsVideo(page);
            expect(await hook(page, 'getTimings')).toHaveLength(2);
        });

        test('on an empty board a picture goes in the first slot, in its own shape', async ({ page }) => {
            await startCards(page);
            await choose(page, [WIDE]);
            near(await boxes(page), [fitted(slot(1), 3)]);
            await choose(page, [TALL]);
            near(await boxes(page), [fitted(slot(1), 3), fitted(slot(2), 1 / 3)]);
            // A wide picture is a wide, short box in the middle of its slot: nothing is stretched, and nothing is 220 px.
            expect(await boxes(page)).toEqual([{ x: 55, y: 94, width: 153, height: 51 }, { x: 283, y: 43, width: 51, height: 153 }]);
        });

        test('several at once: each in the next empty slot in the order chosen, all selected, and one Undo for the lot', async ({ page }) => {
            await startCards(page);
            for (const name of ['Do', 'Re', 'Mi']) await trayCard(page, name).click();
            await expect.poll(async () => (await boxes(page)).length).toBe(3);
            // The middle card is taken off: slot 2 is empty, with a card either side of it.
            await clickTile(page, 1);
            await page.locator('#btn-delete-symbol').click();
            near(await boxes(page), [slot(1), slot(3)]);
            const before = (await undoInfo(page)).depth;

            // What the notice over the board says while they are read, kept as it changes.
            await page.evaluate(() => {
                const seen: string[] = [];
                (window as any).__noticeSeen = seen;
                const el = document.getElementById('make-notice')!;
                new MutationObserver(() => { if (!el.hidden && el.textContent) seen.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true, attributes: true });
            });
            const chosen = [SQUARE, WIDE, TALL, BROAD];
            await choose(page, chosen);
            near(await boxes(page), [slot(1), slot(3), fitted(slot(2), 1), fitted(slot(4), 3), fitted(slot(5), 1 / 3), fitted(slot(6), 2)]);
            expect((await pictureHashes(page)).slice(2), 'each tile holds the file chosen at its place in the order').toEqual(chosen.map((c) => sha(c.buffer)));
            expect(await selected(page)).toEqual([2, 3, 4, 5]);
            await expect(said(page)).toHaveText('4 pictures placed.');
            await expect(notice(page), 'they are all on the page on show: nothing more to put in sight').toBeHidden();
            expect(await page.evaluate(() => (window as any).__noticeSeen as string[]), 'while they were read').toContain('Adding 4 pictures…');
            expect((await undoInfo(page)).depth, 'one step').toBe(before + 1);

            await page.locator('#btn-global-undo').click();
            await settles(async () => near(await boxes(page), [slot(1), slot(3)]));
            await page.locator('#btn-global-redo').click();
            await settles(async () => {
                expect(await boxes(page)).toHaveLength(6);
                expect((await pictureHashes(page)).slice(2)).toEqual(chosen.map((c) => sha(c.buffer)));
            });
        });

        test('more than the page holds: the rest go on a new page, which is said in sight, and Undo takes the page away with them', async ({ page }) => {
            await startCards(page);
            for (let i = 1; i <= 22; i++) {
                await trayCard(page, 'Do').click();
                await expect.poll(async () => (await boxes(page)).length).toBe(i);
            }
            const chosen = [SQUARE, WIDE, TALL, BROAD, NARROW];
            await choose(page, chosen);
            const pages = await hook(page, 'getPages');
            expect(pages.map((p) => [p.width, p.height, p.tiles.length])).toEqual([[794, 1123, 24], [794, 1123, 3]]);
            near((await boxes(page, 0)).slice(22), [fitted(slot(23), 1), fitted(slot(24), 3)]);
            near(await boxes(page, 1), [fitted(slot(1), 1 / 3), fitted(slot(2), 2), fitted(slot(3), 0.5)]);
            expect([...(await pictureHashes(page, 0)).slice(22), ...(await pictureHashes(page, 1))]).toEqual(chosen.map((c) => sha(c.buffer)));
            // The page the first of them went to stays on show, with its two selected; the rest are said, where it can be seen.
            expect(await shownPage(page)).toBe(0);
            expect(await selected(page)).toEqual([22, 23]);
            await expect(notice(page)).toBeVisible();
            await expect(notice(page)).toHaveText('5 pictures placed: 2 on page 1 and 3 on new page 2.');
            await expect(said(page)).toHaveText('5 pictures placed: 2 on page 1 and 3 on new page 2.');
            await expect(page.locator('#make-page-count')).toHaveText('Page 1 / 2');

            await page.locator('#btn-global-undo').click();
            await settles(async () => expect((await hook(page, 'getPages')).map((p) => p.tiles.length), 'one Undo: the page and all five are gone').toEqual([22]));
            await expect(page.locator('#make-page-count')).toHaveText('Page 1 / 1');
            await page.locator('#btn-global-redo').click();
            await settles(async () => expect((await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([24, 3]));
            await settles(async () => expect(await pictureHashes(page, 1)).toEqual(chosen.slice(2).map((c) => sha(c.buffer))));

            // One more, from a page that is full: it goes to the page that has room, which is then the one on show.
            await choose(page, [SQUARE]);
            expect((await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([24, 4]);
            expect(await shownPage(page)).toBe(1);
            expect(await selected(page)).toEqual([3]);
            await expect(said(page)).toHaveText('Picture placed in slot 4 of 24, page 2.');
        });

        test('a file that is not a picture is left out and named in sight, and the pictures chosen with it are added', async ({ page }) => {
            await startCards(page);
            await choose(page, [SQUARE, NOT_A_PICTURE, WIDE]);
            near(await boxes(page), [fitted(slot(1), 1), fitted(slot(2), 3)]);
            await expect(notice(page)).toBeVisible();
            await expect(notice(page)).toHaveText('2 pictures placed. notes.txt could not be read as a picture.');

            // Nothing that could be read: the board is as it was, no step is taken, and it is said why.
            const { depth } = await undoInfo(page);
            await choose(page, [{ ...NOT_A_PICTURE, name: 'words.txt' }]);
            expect(await boxes(page)).toHaveLength(2);
            await expect(notice(page)).toHaveText('words.txt could not be read as a picture.');
            expect((await undoInfo(page)).depth).toBe(depth);
        });

        test('the tool\'s chooser takes several, and pictures only', async ({ page }) => {
            await startCards(page);
            const input = page.locator('#make-own-picture-files');
            await expect(input).toHaveAttribute('accept', 'image/*');
            await expect(input).toHaveAttribute('multiple', '');
            await expect(input).toBeHidden();
            const chooser = page.waitForEvent('filechooser');
            await page.locator('#make-own-picture').click();
            const opened = await chooser;
            expect(opened.isMultiple()).toBe(true);
            // It is the board's own chooser now, and not See Song's, whose one picture replaces a selected tile's.
            expect(await opened.element().getAttribute('id')).toBe('make-own-picture-files');
            await opened.setFiles([]);
            expect(await boxes(page)).toHaveLength(0);
            // The same picture can be chosen twice running: the chooser is emptied once it has given its files.
            await choose(page, [SQUARE]);
            await choose(page, [SQUARE]);
            near(await boxes(page), [slot(1), slot(2)]);
        });

        test('a card being dragged when pictures land is left where the drag had brought it, and the pictures do not follow the pointer', async ({ page }) => {
            // Found by a review of this work before it was merged (23 December 2026): the pictures became the selection
            // while the drag went on, so the card stopped and they moved instead, off their slots.
            await startCards(page, BELLS);
            await trayCard(page, 'Do').click();
            await expect.poll(async () => (await boxes(page)).length).toBe(1);
            const move = await pressAndDrag(page, 0);
            const dragged = (await boxes(page))[0];
            expect(dragged, 'the drag moved the card').not.toEqual(slot(1));
            // Chosen while the pointer is still down, as when many are being read and a card is picked up meanwhile.
            await page.locator('#make-own-picture-files').setInputFiles([asFile(WIDE), asFile(TALL)]);
            await expect.poll(async () => (await boxes(page)).length, 'the two pictures landed').toBe(3);
            const landed = await boxes(page);
            await move(110, 80);
            await page.mouse.up();
            expect(await boxes(page), 'nothing moved once the pictures had landed').toEqual(landed);
            expect(landed[0], 'the card is where the drag had brought it').toEqual(dragged);
            expect(await selected(page), 'the pictures are selected').toEqual([1, 2]);
            // One step for the pictures: Undo takes them off and leaves the card where it was dropped.
            await page.locator('#btn-global-undo').click();
            await settles(async () => expect(await boxes(page)).toEqual([dragged]));
        });

        for (const [kind, path, card] of [['Rhythm\'s fruit', '/resource-creator-rhythm/', 'Cherry'], ['Rhythm\'s syllables', '/resource-creator-syllables/', 'Ta'],
            ['Pitch\'s bells', BELLS, 'Do'], ['Pitch\'s hand signs', HAND_SIGNS, 'Do'], ['Pitch\'s written note cards', WRITTEN_NOTES, 'C']] as const) {
            test(`${kind}: two pictures at once go in the two slots after the card`, async ({ page }) => {
                await startCards(page, path);
                await page.locator('#resource-tray').getByRole('button', { name: new RegExp(`^Place ${card}\\b`) }).first().click();
                await expect.poll(async () => (await boxes(page)).length).toBe(1);
                await choose(page, [WIDE, TALL]);
                expect((await boxes(page)).slice(1)).toEqual([{ x: 232, y: 94, width: 153, height: 51 }, { x: 460, y: 43, width: 51, height: 153 }]);
                await expect(said(page)).toHaveText('2 pictures placed.');
            });
        }
    });

    test.describe('on See Song\'s own page, with Upload Image', () => {
        /** Open the panel if it is shut, press Upload Image and choose these files; resolves once they have been dealt with. */
        async function upload(page: Page, files: readonly (Chosen | typeof NOT_A_PICTURE)[]): Promise<void> {
            const button = page.locator('#btn-upload-symbol');
            if (!(await button.isVisible())) await page.locator('#define-symbols-view summary').filter({ hasText: 'Add your own image as a tile' }).click();
            const chooser = page.waitForEvent('filechooser');
            await button.click();
            const opened = await chooser;
            expect(opened.isMultiple(), 'the chooser takes several').toBe(true);
            await opened.setFiles(files.map(({ name, mimeType, buffer }) => ({ name, mimeType, buffer })));
            // The handler empties the chooser as the last thing it does.
            await page.waitForFunction(() => (document.getElementById('input-upload-symbol') as HTMLInputElement).value === '');
        }

        test('a board made of pictures: several at once stand in even rows across the page, in the order chosen, all selected; one Undo for the lot', async ({ page }) => {
            await startBoard(page);
            await expect(page.locator('#define-symbols-view .head-details-body p')).toContainText('You can choose several pictures at once.');
            const before = (await undoInfo(page)).depth;
            const chosen = [SQUARE, WIDE, BROAD, TALL, NARROW];
            await upload(page, chosen);
            // Slots of 220 px, 26 px apart, three to a row between margins of 40 px; the next row 33 px under. One at a
            // time they stand in one column (c05-define.spec.ts): a lone tile counts as a full row.
            const cell = (col: number, row: number): Box => ({ x: 40 + col * 246, y: 56 + row * 253, width: 220, height: 220 });
            near(await boxes(page), [fitted(cell(0, 0), 1), fitted(cell(1, 0), 3), fitted(cell(2, 0), 2), fitted(cell(0, 1), 1 / 3), fitted(cell(1, 1), 0.5)]);
            expect(await pictureHashes(page)).toEqual(chosen.map((c) => sha(c.buffer)));
            expect(await selected(page)).toEqual([0, 1, 2, 3, 4]);
            const [pg] = await hook(page, 'getPages');
            expect([pg.width, pg.height], 'five fit on the page: it is not grown').toEqual([794, 1123]);
            await expect(page.locator('#saved-said')).toHaveText('5 pictures added as tiles.');
            expect((await undoInfo(page)).depth, 'one step').toBe(before + 1);

            await page.locator('#btn-global-undo').click();
            await settles(async () => expect(await boxes(page)).toHaveLength(0));
            await page.locator('#btn-global-redo').click();
            await settles(async () => expect(await pictureHashes(page)).toEqual(chosen.map((c) => sha(c.buffer))));

            // Two more together carry on where the five stopped: the third slot of the second row, then a third row.
            await upload(page, [BROAD, SQUARE]);
            near((await boxes(page)).slice(5), [fitted(cell(2, 1), 2), fitted(cell(0, 2), 1)]);
            expect(await selected(page)).toEqual([5, 6]);
        });

        test('two side by side do not make every row two: pictures added together fill the row across the page', async ({ page }) => {
            await startBoard(page);
            const cell = (col: number, row: number): Box => ({ x: 40 + col * 246, y: 56 + row * 253, width: 220, height: 220 });
            await upload(page, [SQUARE, BROAD]);
            near(await boxes(page), [fitted(cell(0, 0), 1), fitted(cell(1, 0), 2)]);
            // One at a time a row is as long as the longest row so far, which is two. Together they take the third slot.
            await upload(page, [TALL, WIDE]);
            near((await boxes(page)).slice(2), [fitted(cell(2, 0), 1 / 3), fitted(cell(0, 1), 3)]);
        });

        test('a second lot stands clear of every picture already there: under the tallest of a row of mixed shapes, not on it', async ({ page }) => {
            // Found by a review of this work before it was merged (23 December 2026). After a square, a wide and a broad
            // picture in one row, the slots are read as broad ones (the middle height of the three), half as tall as
            // the square: the next row began 17 px under those slots, 38 px inside the square.
            await startBoard(page);
            const cell = (col: number, row: number): Box => ({ x: 40 + col * 246, y: 56 + row * 253, width: 220, height: 220 });
            await upload(page, [SQUARE, WIDE, BROAD]);
            const first = await boxes(page);
            near(first, [fitted(cell(0, 0), 1), fitted(cell(1, 0), 3), fitted(cell(2, 0), 2)]);
            await upload(page, [BROAD, SQUARE]);
            const added = (await boxes(page)).slice(3);
            // The new row is the usual 17 px under the square, which reaches lowest: where a picture added on its own
            // went. Its slots are as tall as a broad picture, so the square in it is that tall too.
            const under = (col: number): Box => ({ x: 40 + col * 246, y: 293, width: 220, height: 110 });
            near(added, [fitted(under(0), 2), fitted(under(1), 1)]);
            for (const [i, a] of added.entries()) for (const [j, b] of first.entries()) expect(overlap(a, b), `new picture ${i + 1} lies on picture ${j + 1}`).toBe(false);
        });

        test('one more picture added on its own after several joins their rows, in line with their columns', async ({ page }) => {
            await startBoard(page);
            const cell = (col: number, row: number): Box => ({ x: 40 + col * 246, y: 56 + row * 253, width: 220, height: 220 });
            await upload(page, [SQUARE, WIDE, TALL, BROAD]);
            near(await boxes(page), [fitted(cell(0, 0), 1), fitted(cell(1, 0), 3), fitted(cell(2, 0), 1 / 3), fitted(cell(0, 1), 2)]);
            // The four are selected, not one, so the one picture is added and replaces nothing. It takes the slot after
            // the broad picture's. Read from the pictures' own boxes, as a picture on its own is on any other page, it
            // stood 26 px after the broad picture's box and at its height, on no column and half the size.
            await upload(page, [NARROW]);
            near((await boxes(page)).slice(4), [fitted(cell(1, 1), 0.5)]);
            expect(await selected(page)).toEqual([4]);
            // And from an empty board, one at a time, they still stand in one column: a lone tile is a full row
            // (c05-define.spec.ts has the rest of that).
            await startBoard(page);
            await upload(page, [SQUARE]);
            await clickCanvas(page, { x: 600, y: 900 });
            expect(await selected(page), 'nothing selected').toEqual([]);
            await upload(page, [SQUARE]);
            near(await boxes(page), [cell(0, 0), cell(0, 1)]);
        });

        test('a picture never runs off the page\'s right edge: where the row it would join has no room left on the page, it starts the next row', async ({ page }) => {
            // A sheet four across whose last row has lost its first three tiles. By count the row has room for three
            // more, and the next slot along it ends beyond the page: one at a time, a picture went there.
            await startKaraoke(page);
            await clickTile(page, 12);
            await clickTile(page, 13, ['Shift']);
            await clickTile(page, 14, ['Shift']);
            await page.keyboard.press('Delete');
            const sheet = await boxes(page);
            expect(sheet).toHaveLength(13);
            const [pg] = await hook(page, 'getPages');
            expect(sheet[12].x + sheet[12].width + 22 + 246, 'the next slot along the row would end beyond the page').toBeGreaterThan(pg.width);
            await clickCanvas(page, { x: 20, y: 20 });
            expect(await selected(page)).toEqual([]);
            // One on its own goes to the start of a fifth row; two more together carry that row on.
            const fifth = (col: number): Box => ({ x: 69 + col * 268, y: 1535, width: 246, height: 319 });
            await upload(page, [SQUARE]);
            near((await boxes(page)).slice(13), [fitted(fifth(0), 1)]);
            await upload(page, [WIDE, TALL]);
            near((await boxes(page)).slice(14), [fitted(fifth(1), 3), fitted(fifth(2), 1 / 3)]);
            for (const [i, b] of (await boxes(page)).entries()) expect(b.x + b.width, `tile ${i} is on the page`).toBeLessThanOrEqual(pg.width);
        });

        test('a tile being dragged when pictures land is left where the drag had brought it, and the pictures do not follow the pointer', async ({ page }) => {
            await startBoard(page);
            await upload(page, [SQUARE]);
            const move = await pressAndDrag(page, 0);
            const dragged = (await boxes(page))[0];
            expect(dragged.x, 'the drag moved the tile').toBeGreaterThan(40);
            await page.locator('#input-upload-symbol').setInputFiles([asFile(WIDE), asFile(TALL)]);
            await expect.poll(async () => (await boxes(page)).length, 'the two pictures landed').toBe(3);
            const landed = await boxes(page);
            await move(110, 80);
            await page.mouse.up();
            expect(await boxes(page), 'nothing moved once the pictures had landed').toEqual(landed);
            expect(landed[0], 'the tile is where the drag had brought it').toEqual(dragged);
            expect(await selected(page)).toEqual([1, 2]);
        });

        test('pictures chosen for a board that is replaced before they are read are dropped, and the chooser is emptied for the new board', async ({ page }) => {
            await startBoard(page);
            await upload(page, [SQUARE]);
            const saved = JSON.stringify(await saveAnyway(page));
            // A picture is read too quickly to step in between, so the next picture's loading is held until released.
            await page.evaluate(() => {
                const proto = HTMLImageElement.prototype, own = Object.getOwnPropertyDescriptor(proto, 'src')!;
                let release!: () => void;
                const held = new Promise<void>((done) => { release = done; });
                let armed = true;
                Object.defineProperty(proto, 'src', {
                    configurable: true,
                    get(this: HTMLImageElement) { return own.get!.call(this); },
                    set(this: HTMLImageElement, value: string) {
                        if (!armed) { own.set!.call(this, value); return; }
                        armed = false;
                        void held.then(() => own.set!.call(this, value));
                    },
                });
                (window as unknown as { releasePicture: () => void }).releasePicture = () => { Object.defineProperty(proto, 'src', own); release(); };
            });
            const chooser = page.locator('#input-upload-symbol');
            await chooser.setInputFiles([asFile(WIDE)]);
            // The saved board is opened while that picture is still being read: it is another project now.
            await loadAndWait(page, saved);
            const opened = await boxes(page);
            expect(opened, 'the board as it was saved').toHaveLength(1);
            await page.evaluate(() => (window as unknown as { releasePicture: () => void }).releasePicture());
            // The chooser kept its files here, so the same ones chosen again for the new board did nothing, without a word.
            await expect.poll(() => chooser.evaluate((input: HTMLInputElement) => input.value), 'the chooser is emptied').toBe('');
            expect(await boxes(page), 'the picture chosen for the board before is not on this one').toEqual(opened);
        });

        test('a sheet with a song: several at once carry on its grid in rows as long as its own, and the page is grown once to hold them', async ({ page }) => {
            await startKaraoke(page);
            const sheet = await boxes(page);
            expect(sheet).toHaveLength(16);
            await clickCanvas(page, { x: 20, y: 20 });
            expect(await selected(page)).toEqual([]);
            const chosen = [SQUARE, WIDE, BROAD, TALL, NARROW];
            await upload(page, chosen);
            // The sheet is four across, 246 x 319 with 22 px between, and four is what its page holds: a fifth row under
            // its last, as far under it as its rows are from each other, and the fifth picture begins a sixth.
            const between = sheet[4].y - (sheet[0].y + sheet[0].height);
            expect(Math.max(...sheet.map((b) => b.y + b.height)) + between, 'where a fifth row begins').toBe(1535);
            const cell = (col: number, row: number): Box => ({ x: 69 + col * 268, y: 1535 + row * (319 + between), width: 246, height: 319 });
            const added = (await boxes(page)).slice(16);
            near(added, [fitted(cell(0, 0), 1), fitted(cell(1, 0), 3), fitted(cell(2, 0), 2), fitted(cell(3, 0), 1 / 3), fitted(cell(0, 1), 0.5)]);
            expect((await boxes(page)).slice(0, 16), 'the sheet\'s own tiles are where they were').toEqual(sheet);
            expect((await pictureHashes(page)).slice(16)).toEqual(chosen.map((c) => sha(c.buffer)));
            expect(await selected(page)).toEqual([16, 17, 18, 19, 20]);
            // The page holds the lowest of them.
            const [pg] = await hook(page, 'getPages');
            const lowest = Math.max(...added.map((b) => b.y + b.height));
            expect(pg.height).toBeGreaterThanOrEqual(Math.ceil(lowest));
            expect(pg.width).toBe(1190);

            await page.locator('#btn-global-undo').click();
            await settles(async () => expect(await boxes(page), 'one Undo takes all five off').toEqual(sheet));
        });

        test('one picture with one tile selected still replaces that tile\'s picture; several chosen with a tile selected are all added, and replace nothing', async ({ page }) => {
            await startKaraoke(page);
            const sheet = await boxes(page);
            await clickTile(page, 2);
            await upload(page, [SQUARE]);
            expect(await boxes(page), 'no tile added').toEqual(sheet);
            expect((await hook(page, 'getPages'))[0].tiles.map((t) => t.custom)).toEqual(sheet.map((_, i) => i === 2));
            expect(await selected(page)).toEqual([2]);

            await clickTile(page, 3);
            await upload(page, [WIDE, TALL]);
            const tiles = (await hook(page, 'getPages'))[0].tiles;
            expect(tiles).toHaveLength(18);
            expect(tiles[3].custom, 'the selected tile keeps the picture it had').toBe(false);
            expect((await pictureHashes(page)).slice(16)).toEqual([sha(WIDE.buffer), sha(TALL.buffer)]);
            expect(await selected(page)).toEqual([16, 17]);
        });

        test('a file that is not a picture is left out and named in a note; the pictures chosen with it are added', async ({ page }) => {
            await startBoard(page);
            await upload(page, [SQUARE, NOT_A_PICTURE, WIDE]);
            expect(await boxes(page)).toHaveLength(2);
            const note = page.locator('#save-note');
            await expect(note).toBeVisible();
            await expect(note.locator('p')).toHaveText('2 pictures added as tiles. notes.txt could not be read as a picture.');
            await expect(page.locator('#saved-said')).toHaveText('2 pictures added as tiles. notes.txt could not be read as a picture.');

            // By itself it adds nothing, takes no step, and is still said: it used to do nothing at all, and leave the
            // chooser holding it, so that choosing it again did not even try.
            const { depth } = await undoInfo(page);
            await upload(page, [{ ...NOT_A_PICTURE, name: 'words.txt' }]);
            expect(await boxes(page)).toHaveLength(2);
            await expect(note.locator('p')).toHaveText('words.txt could not be read as a picture.');
            expect((await undoInfo(page)).depth).toBe(depth);
        });
    });
});
