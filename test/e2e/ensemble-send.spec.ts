// A board sent from a Create page straight to the Ensemble page, as a part of a piece (src/workspace/send-board.ts on
// the Create page; src/teach/board-sent.ts for what waits on the device; src/ensemble/page.ts takes it as it opens).
//
// The owner, 28 December 2026: a board being made in Rhythm, Pitch or Notation is to go straight into a new or an
// existing piece as a copy, with nothing done to the board and nothing tied between the two afterwards; a saved board's
// file stays the way in for a board made on another device. The same day, of the buttons: pictures before words, in
// the order the work goes.
//
// What is proved here is done in a real browser on a built copy of the app, with two tabs of one browser: a tab opened
// by the press, as a teacher's is. Nothing here is heard by a person, and no tablet or phone is used.
import type { BrowserContext, Page } from '@playwright/test';
import { SENT_KEY, writeSent } from '../../src/teach/board-sent';
import { captureDownload, hook } from './support/app';
import { cardBoard, type SavedBoard } from './support/boards';
import { makePng } from './characterisation/upload-define-helpers';
import { expect, test } from './support/test';

const ENSEMBLE = '/ensemble/';
const KEPT = 'seesong.ensemble.piece', ASIDE = 'seesong.ensemble.aside';
const WHEN = '2026-12-28T12:00:00.000Z';
const FRUIT = cardBoard('fruit.json', 'rhythm', [['beet'], ['cherry'], ['shh']]);
const SENT_SAYS = 'Sent to Ensemble, as a part. This board is not changed.';

interface KeptPart { id: string; name: string; music: unknown; from: { set: string; title: string; digest: string; on?: string; file?: string } | null }
interface KeptPiece { title: string; parts: KeptPart[] }

async function create(page: Page, section: 'rhythm' | 'pitch' | 'notation'): Promise<void> {
    await page.goto(`/resource-creator-${section}/`);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
}
const card = (page: Page, name: string) => page.locator('#resource-tray').getByRole('button', { name: new RegExp(`^Place ${name}\\b`) });
const sendFromCards = (page: Page) => page.getByRole('button', { name: 'Use in Ensemble', exact: true });
/** The piece the Ensemble page keeps on the device, as it is written there; null where it keeps none. */
const kept = (page: Page): Promise<KeptPiece | null> => page.evaluate((key) => { const text = localStorage.getItem(key); return text === null ? null : JSON.parse(text).piece; }, KEPT);
const waiting = (page: Page) => page.evaluate((key) => localStorage.getItem(key), SENT_KEY);
const told = (page: Page) => page.locator('.ens-told:visible');
const heads = (page: Page) => page.locator('.ens-head');
const names = (page: Page) => page.locator('.ens-head-name').allTextContents();
const ready = (page: Page) => page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
/** Open the Ensemble page by hand, with what `before` leaves on the device first. */
async function ensemble(page: Page, before?: { sent?: string; boards?: readonly SavedBoard[] }): Promise<void> {
    await page.goto(ENSEMBLE);
    await ready(page);
    if (before?.boards) {
        await page.locator('#ens input[type=file][multiple]').setInputFiles(before.boards.map((b) => ({ name: b.name, mimeType: 'application/json', buffer: Buffer.from(b.text) })));
        await expect(heads(page)).toHaveCount(before.boards.length);
    }
    if (before?.sent !== undefined) {
        await page.evaluate(([key, text]) => localStorage.setItem(key, text), [SENT_KEY, before.sent] as const);
        await page.goto(ENSEMBLE);
        await ready(page);
    }
}
/**
 * The board on the Create page made into its video and saved with Save: its file, brought into the piece by hand, is a
 * part of the same music as the part that was sent (`sent`), and is known as the same board. So what is sent is what
 * a saved board would give, with nothing added and nothing left out.
 */
async function sameAsItsSavedFile(page: Page, tab: Page, sent: KeptPart, video: string): Promise<void> {
    const parts = (await kept(tab))!.parts.length;
    await page.locator(video).click();
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
    const file = await captureDownload(page, () => page.locator('#btn-global-save').click());
    await tab.locator('#ens input[type=file][multiple]').setInputFiles([{ name: file.name, mimeType: 'application/json', buffer: file.buffer }]);
    await expect(heads(tab)).toHaveCount(parts + 1);
    const all = (await kept(tab))!.parts, saved = all[parts];
    expect(all.find((p) => p.id === sent.id), 'the part that was sent is not changed by the other').toEqual(sent);
    expect(saved.music, 'the same music as the saved file\'s').toEqual(sent.music);
    expect(saved.from!.digest, 'and known as the same board').toBe(sent.from!.digest);
    expect(saved.from!.file).toBe(file.name);
}

/** Press, and take the tab the press opens. */
async function pressForTab(context: BrowserContext, press: () => Promise<unknown>): Promise<Page> {
    const [tab] = await Promise.all([context.waitForEvent('page'), press()]);
    await ready(tab);
    return tab;
}

test.describe('Use in Ensemble: a board goes straight from a Create page to a piece @ensemble-send', () => {
    test('a board of rhythm cards: one press opens the Ensemble page beside it with the board as the one part of a new piece; the board is as it was, and what was sent is the music its own saved file holds @smoke', async ({ page, context }) => {
        test.setTimeout(180_000);
        await create(page, 'rhythm');
        for (const name of ['Beet', 'Cherry', 'Shh']) await card(page, name).click();
        const board = JSON.stringify(await hook(page, 'getPages'));

        const tab = await pressForTab(context, () => sendFromCards(page).click());
        expect(new URL(tab.url()).pathname).toBe(ENSEMBLE);
        await expect(heads(tab)).toHaveCount(1);
        expect(await names(tab)).toEqual(['Fruit']);
        await expect(told(tab)).toHaveText('"Fruit" is added: a copy of your board.');
        // What waited on the device is taken off it, and the piece is kept as any piece is.
        expect(await waiting(tab), 'nothing left waiting').toBeNull();
        const sent = (await kept(tab))!.parts[0];
        expect(sent.from).toMatchObject({ set: 'rhythm' });
        expect(sent.from!.file, 'it came from no file').toBeUndefined();

        // The Create page: the same board, and it says what was done.
        await expect(page.locator('#make-notice')).toHaveText(SENT_SAYS);
        await expect(page.locator('#resource-live')).toContainText(SENT_SAYS);
        expect(JSON.stringify(await hook(page, 'getPages')), 'the board is not changed').toBe(board);
        await expect(page.locator('#define-symbols-view'), 'and is still the page on show').toBeVisible();
        expect(context.pages()).toHaveLength(2);

        await sameAsItsSavedFile(page, tab, sent, '#btn-make-video');
    });

    test('a second board is added to the piece on show, in the same tab, as one step that Undo takes back; and a press twice over sends once', async ({ page, context }) => {
        await create(page, 'rhythm');
        await card(page, 'Beet').click();
        const tab = await pressForTab(context, () => sendFromCards(page).click());
        await expect(heads(tab)).toHaveCount(1);

        // Another card, and the board is sent again with a double click: it is sent once, and the same tab is loaded
        // again with one more part. (The piece is kept on the device, so this page can read it too.)
        await card(page, 'Cherry').click();
        await page.evaluate((key) => {
            const set = Storage.prototype.setItem;
            (window as any).__sent = 0;
            Storage.prototype.setItem = function (this: Storage, k: string, v: string) { if (k === key) (window as any).__sent += 1; set.call(this, k, v); };
        }, SENT_KEY);
        await sendFromCards(page).dblclick();
        await expect.poll(async () => (await kept(page))?.parts.length, 'the piece has a second part').toBe(2);
        expect(await page.evaluate(() => (window as any).__sent), 'sent once for the two clicks').toBe(1);
        expect(context.pages(), 'in the tab that was open: no third').toHaveLength(2);
        await ready(tab);
        await expect(heads(tab)).toHaveCount(2);
        expect(await names(tab)).toEqual(['Fruit', 'Fruit 2']);
        await expect(told(tab)).toHaveText('"Fruit 2" is added: a copy of your board.');
        const [one, two] = (await kept(tab))!.parts;
        expect(two.from!.digest, 'a different board from the first').not.toBe(one.from!.digest);
        expect(await waiting(tab)).toBeNull();

        // It was one step: Undo takes the second part out and leaves the first.
        await expect(tab.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
        await tab.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect(heads(tab)).toHaveCount(1);
        expect((await kept(tab))!.parts).toEqual([one]);
        await tab.getByRole('button', { name: 'Redo', exact: true }).click();
        await expect(heads(tab)).toHaveCount(2);
        // And the page loaded again by hand adds nothing more: the board was taken once.
        await tab.reload();
        await ready(tab);
        await expect(heads(tab)).toHaveCount(2);
    });

    test('a board of bells goes with its key and its notes\' lengths, and a tune from Notation as a tune on the stave: each is the music its own saved file holds', async ({ page, context }) => {
        test.setTimeout(240_000);
        // In D, the key last chosen on this device: not the key a board is in when nothing says.
        await page.addInitScript(() => localStorage.setItem('seesong.make.key', '62'));
        await create(page, 'pitch');
        await card(page, 'Do').click();
        await page.locator('#make-beats').selectOption('2');
        await card(page, 'Sol').click();
        const bells = await pressForTab(context, () => sendFromCards(page).click());
        await expect(heads(bells)).toHaveCount(1);
        const part = (await kept(bells))!.parts[0];
        expect(part.from).toMatchObject({ set: 'pitch' });
        expect(JSON.stringify(part.music), 'two notes, of one beat and of two').toMatch(/"beats":1.*"beats":2/);
        expect(JSON.stringify(part.music), 'in the board\'s key, D').toContain('"tonic":62');
        expect(await bells.evaluate(() => (window as any).__seesongTest.ensemble.piece().parts[0].shown)).toEqual({ as: 'cards', set: 'pitch' });
        await sameAsItsSavedFile(page, bells, part, '#btn-make-video');

        // Notation, in the same browser: the tune is added to the piece that is there.
        await create(page, 'notation');
        for (const name of ['C', 'E', 'G']) await page.locator('#stave-keys').getByRole('button', { name, exact: true }).click();
        await page.getByRole('button', { name: 'Use in Ensemble', exact: true }).click();
        await expect.poll(async () => (await kept(page))?.parts.length, 'the tune is the piece\'s third part').toBe(3);
        await ready(bells);
        await expect(heads(bells)).toHaveCount(3);
        await expect(page.locator('#stave-said')).toHaveText(SENT_SAYS);
        const tune = (await kept(bells))!.parts[2];
        expect(tune.from).toMatchObject({ set: 'stave' });
        expect(await bells.evaluate(() => (window as any).__seesongTest.ensemble.piece().parts[2].shown.as), 'shown on the stave').toBe('stave');
        expect((await kept(bells))!.parts[0], 'the bells are as they were').toEqual(part);
        await sameAsItsSavedFile(page, bells, tune, '#btn-stave-video');
    });

    test('nothing to send, or nowhere to send it: an empty board and an empty stave say so and open nothing; a browser that stops the tab, or a device that keeps nothing, is said in words', async ({ page, context }) => {
        await create(page, 'rhythm');
        await sendFromCards(page).click();
        await expect(page.locator('#resource-live')).toContainText('at least one card');
        expect(await waiting(page)).toBeNull();
        expect(context.pages()).toHaveLength(1);

        await create(page, 'notation');
        await page.getByRole('button', { name: 'Use in Ensemble', exact: true }).click();
        await expect(page.locator('#stave-refused')).toHaveText('Write a note on the stave first.');
        await expect(page.locator('#stave-refused')).toBeInViewport({ ratio: 1 });
        expect(await waiting(page)).toBeNull();
        expect(context.pages()).toHaveLength(1);

        // The browser stops the tab: the board waits, and the Ensemble page opened by hand has it.
        await create(page, 'rhythm');
        await page.evaluate(() => { window.open = () => null; });
        await card(page, 'Beet').click();
        await sendFromCards(page).click();
        await expect(page.locator('#make-notice')).toHaveText('The browser stopped the Ensemble page from opening. Allow this site to open tabs, and press again.');
        expect(context.pages()).toHaveLength(1);
        expect(await waiting(page), 'the board waits').not.toBeNull();
        await page.goto(ENSEMBLE);
        await ready(page);
        await expect(heads(page)).toHaveCount(1);
        expect(await waiting(page)).toBeNull();
        // So has the page that was there before, which the browser's own Back may show as it was left, not loaded again.
        const board = writeSent({ resource: FRUIT.music, pictures: 0, sent: WHEN });
        await page.evaluate(([key, text]) => localStorage.setItem(key, text), [SENT_KEY, board] as const);
        await Promise.all([page.waitForEvent('load'), page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); })]);
        await ready(page);
        await expect(heads(page), 'one more part').toHaveCount(2);
        expect(await waiting(page)).toBeNull();

        // A device whose storage refuses: nothing is sent, and no tab is opened for nothing.
        await create(page, 'rhythm');
        await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
        await card(page, 'Beet').click();
        await sendFromCards(page).click();
        await expect(page.locator('#make-notice')).toHaveText('Not sent: this device\'s storage is full or switched off. Save the board, and add it on the Ensemble page.');
        expect(context.pages()).toHaveLength(1);
    });

    test('on the stave, why a tune did not go is said under the tile that was pressed, in sight on a phone: a tab the browser stops, and a device that keeps nothing', async ({ page, context }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        for (const { stop, says } of [
            { stop: () => { window.open = () => null; }, says: 'The browser stopped the Ensemble page from opening. Allow this site to open tabs, and press again.' },
            { stop: () => { Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; }, says: 'Not sent: this device\'s storage is full or switched off. Save the board, and add it on the Ensemble page.' },
        ]) {
            await create(page, 'notation');
            await page.locator('#stave-keys').getByRole('button', { name: 'C', exact: true }).click();
            await page.evaluate(stop);
            await page.getByRole('button', { name: 'Use in Ensemble', exact: true }).click();
            await expect(page.locator('#stave-refused')).toHaveText(says);
            await expect(page.locator('#stave-refused')).toBeInViewport({ ratio: 0.95 });
            await expect(page.locator('#resource-live')).toContainText(says);
            expect(context.pages()).toHaveLength(1);
        }
    });

    test('a teacher\'s own pictures on the board are counted and said: they are no part of its music, and do not go', async ({ page, context }) => {
        await create(page, 'rhythm');
        await card(page, 'Beet').click();
        const chooser = page.waitForEvent('filechooser');
        await page.locator('#make-own-picture').click();
        await (await chooser).setFiles([{ name: 'mine.png', mimeType: 'image/png', buffer: makePng(120, 120, () => [200, 60, 60]) }]);
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(2);
        const tab = await pressForTab(context, () => sendFromCards(page).click());
        await expect(told(tab)).toHaveText('"Fruit" is added: a copy of your board. A picture on it could not be read as a card, so it is not in the piece.');
        await expect(heads(tab)).toHaveCount(1);
    });
});

test.describe('the Ensemble page takes what was sent, once, and trusts none of it @ensemble-send', () => {
    const sentText = (pictures = 0, board: SavedBoard = FRUIT) => writeSent({ resource: board.music, pictures, sent: WHEN });

    test('what waits is taken off the device whether it can be used or not; text that is no board, or music that cannot be used, is refused in words and nothing is added', async ({ page }) => {
        for (const [text, why] of [
            ['hello', 'It is not a board sent from a Create page.'],
            [JSON.stringify({ ...JSON.parse(sentText()), format: 2 }), 'It was sent by a newer version of SeeSong than this page is. Load both pages again, and send the board once more.'],
            [JSON.stringify({ ...JSON.parse(sentText()), resource: { ...FRUIT.music, kind: 'song' } }), 'Its music cannot be used: it is neither a rhythm nor a tune.'],
        ] as const) {
            await ensemble(page, { sent: text });
            await expect(told(page), text.slice(0, 20)).toHaveText(`The board from Create was not added. ${why}`);
            await expect(page.getByRole('heading', { name: 'Start a piece' })).toBeVisible();
            expect(await waiting(page), 'taken off the device').toBeNull();
            expect(await kept(page), 'no piece is made of it').toBeNull();
            // And it is not said again the next time the page opens.
            await page.goto(ENSEMBLE);
            await ready(page);
            await expect(told(page)).toHaveCount(0);
        }
    });

    test('a piece that is full takes no more: the board is refused in words, the piece is as it was, and the board does not wait to be tried again', async ({ page }) => {
        const eight = Array.from({ length: 8 }, (_, i) => ({ ...FRUIT, name: `fruit-${i + 1}.json` }));
        await ensemble(page, { boards: eight });
        const before = await kept(page);
        await ensemble(page, { sent: sentText() });
        await expect(told(page)).toHaveText('The board from Create was not added: a piece has up to 8 parts. Take one out, and send it again.');
        await expect(heads(page)).toHaveCount(8);
        expect(await kept(page)).toEqual(before);
        expect(await waiting(page)).toBeNull();
    });

    test('a board sent to a device that keeps a piece this version cannot open: both are told, the piece first; the board begins a piece of its own, and the other is still on the device, whole', async ({ page }) => {
        const later = JSON.stringify({ file: 'seesong-piece', format: 7, saved: WHEN, piece: { title: 'Made by a newer version' } });
        const unopened = 'The piece kept on this device from last time could not be opened. It was saved by a newer version of SeeSong (a piece file of kind 7; this version reads kind 1). Nothing of it was opened. It is still on this device.';
        await page.goto(ENSEMBLE);
        await ready(page);
        await page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEPT, later] as const);
        // One that cannot be used either: both are told, and nothing on the device is changed but that the board is not waiting.
        await ensemble(page, { sent: 'hello' });
        await expect(told(page)).toHaveText(`${unopened} The board from Create was not added. It is not a board sent from a Create page.`);
        expect(await page.evaluate((key) => localStorage.getItem(key), KEPT)).toBe(later);
        await ensemble(page, { sent: sentText() });
        await expect(told(page)).toHaveText(`${unopened} "Fruit" is added: a copy of your board.`);
        await expect(told(page)).toHaveClass(/\brefused\b/);
        await expect(heads(page)).toHaveCount(1);
        expect((await kept(page))!.parts.map((p) => p.name)).toEqual(['Fruit']);
        expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ASIDE), 'and still there').toEqual([later]);
        // Told once: the page loaded again has the piece begun with the board, and nothing to say of the other.
        await page.reload();
        await ready(page);
        await expect(heads(page)).toHaveCount(1);
        await expect(told(page)).toHaveCount(0);
        expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), ASIDE)).toEqual([later]);
    });

    test('a board with pictures of the teacher\'s own says how many did not come; when it was sent is kept with the part', async ({ page }) => {
        await ensemble(page, { sent: sentText(2) });
        await expect(told(page)).toHaveText('"Fruit" is added: a copy of your board. 2 pictures on it could not be read as cards, so they are not in the piece.');
        expect((await kept(page))!.parts[0].from).toMatchObject({ set: 'rhythm', on: WHEN });
        // It was a step. Undone, the start's words for a teacher with no board yet point at the same button.
        await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect(page.locator('.ens-makers-says')).toHaveText('No board yet? Make one, and press');
        await expect(page.locator('.ens-makers-says').getByRole('img', { name: 'Ensemble' })).toBeVisible();
    });
});

test.describe('what a board is for, the same on every Create page: pictures, in the order the work goes @ensemble-send', () => {
    test('the cards\' pages: the video\'s picture and Ensemble\'s at the strip\'s end, one word each, with their whole names for a reader and under the pointer', async ({ page }) => {
        for (const section of ['rhythm', 'pitch'] as const) {
            await create(page, section);
            const group = page.locator('.make-pages-go');
            await expect(sendFromCards(page)).toBeVisible();
            expect(await group.getByRole('button').evaluateAll(async (all) => {
                await Promise.all(all.map((b) => b.querySelector('img')!.decode().catch(() => undefined)));
                return all.map((b) => {
                    const img = b.querySelector('img')!;
                    return {
                        id: b.id, name: b.getAttribute('aria-label'), title: (b as HTMLElement).title, word: b.querySelector('.tile-label')!.textContent, picture: /\/(\w+)[^/]*\.png$/.exec(new URL(img.src).pathname)?.[1],
                        alt: img.getAttribute('alt'), drawn: img.complete && img.naturalWidth > 0, large: Math.min(img.getBoundingClientRect().width, img.getBoundingClientRect().height) >= 32,
                    };
                });
            }), section).toEqual([
                { id: 'btn-make-video', name: 'Make my video', title: 'Make my video', word: 'Video', picture: 'video', alt: '', drawn: true, large: true },
                { id: 'btn-make-ensemble', name: 'Use in Ensemble', title: 'Use in Ensemble', word: 'Ensemble', picture: 'ensemble', alt: '', drawn: true, large: true },
            ]);
        }
    });
});
