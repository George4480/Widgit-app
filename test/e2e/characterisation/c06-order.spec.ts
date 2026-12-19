// Row 6: the Order view. Taps on the page canvas append to one reading order
// that runs across pages (a repeat is another tap); the strip below edits it
// (＋ insert, ‹ › nudge, × remove, drag); Auto and Clear act on the shown page;
// and "Next: Sync Timing" builds the flat tile list, asking first when that
// would discard recorded timings.

import { test, expect } from '../support/test';
import { hook } from '../support/app';
import {
    alertFrom, backToDefine, colourDistance, confirmModal, CUSTOM1_PINK, defineDrag, finishOrder, freshProject, navItems, openOrder, orderOutline,
    orderReady, orderRefs, recordTaps, replacePicture, stripButton, stripItems, stripNumbers, stripThumbs, syncReady,
    tapTile, tapTiles, thumbCentre, timedProject, timings, waitForView,
} from './c06-09-helpers';

const INDIGO = [79, 70, 229];   // #4f46e5, the outline of an ordered tile
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const refs = (pageNo: number, tiles: number[]) => tiles.map((t) => `${pageNo}:${t}`);

test.describe('@C06 Order view: adding tiles', () => {
    test('taps append to the order, a second tap repeats a tile, and a tap between tiles adds nothing', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);

        await expect(page.locator('#order-page-indicator')).toHaveText('Page 1 / 1');
        await expect(page.locator('#order-sequence-strip > .seq-empty')).toHaveText(
            'Tap tiles on the page above in reading order. Switch pages any time — the order flows across pages and you can revisit a page to repeat tiles.');
        // The Preview Audio box shows because a song was uploaded.
        await expect(page.locator('#order-audio-player')).toBeVisible();
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 0 });

        await tapTiles(page, [2, 0, 2]);
        expect(await orderRefs(page)).toEqual(['1:3', '1:1', '1:3']);
        // The flat tile list (and so every timing) is only built at Finish.
        expect((await hook(page, 'getOrder')).count).toBe(0);
        expect(await hook(page, 'getTimings')).toEqual([]);

        // One strip item per step, numbered from 1, on the shown page (active),
        // with no page tag on a one-page board; the newest step pulses.
        const items = stripItems(page);
        await expect(items).toHaveCount(3);
        expect(await stripNumbers(page)).toEqual(['1', '2', '3']);
        await expect(items.locator('.page-tag')).toHaveCount(0);
        for (let i = 0; i < 3; i++) await expect(items.nth(i)).toHaveClass(/\bactive\b/);
        await expect(page.locator('#order-sequence-strip .just-added')).toHaveCount(1);
        await expect(items.nth(2)).toHaveClass(/\bjust-added\b/);

        // Ordered tiles get an indigo outline on the page; others don't.
        expect(await orderOutline(page, 0)).toEqual(INDIGO);
        expect(await orderOutline(page, 2)).toEqual(INDIGO);
        expect(await orderOutline(page, 1)).not.toEqual(INDIGO);

        // A tap on the page margin or in the gap between two tiles hits no tile.
        const pages = await hook(page, 'getPages');
        const box = (await page.locator('#order-canvas').boundingBox())!;
        const k = box.width / pages[0].width;
        await page.locator('#order-canvas').click({ position: { x: 10, y: 10 } });
        expect(await orderRefs(page)).toEqual(['1:3', '1:1', '1:3']);
        const [a, b] = pages[0].tiles;
        await page.locator('#order-canvas').click({ position: { x: ((a.x + a.width + b.x) / 2) * k, y: (a.y + a.height / 2) * k } });
        expect(await orderRefs(page)).toEqual(['1:3', '1:1', '1:3']);

        // Recorded as it is: every click event appends, so a double-click on a
        // tile adds it twice.
        const t = pages[0].tiles[3];
        await page.locator('#order-canvas').dblclick({ position: { x: (t.x + t.width / 2) * k, y: (t.y + t.height / 2) * k } });
        expect(await orderRefs(page)).toEqual(['1:3', '1:1', '1:3', '1:4', '1:4']);
    });

    test('each step shows its tile as a thumbnail, a custom picture included', async ({ page }) => {
        await freshProject(page);
        // Tile 2 gets a custom picture (a pink star) before the strip is first drawn.
        await replacePicture(page, 1, 'pictures/custom-1.png');
        await openOrder(page);
        await tapTiles(page, [0, 1, 0]);
        const thumbs = await stripThumbs(page);
        expect(thumbs.every((src) => src.startsWith('data:image/png')), 'thumbnails are PNG data URLs').toBe(true);
        expect(thumbs[0] === thumbs[2], 'a repeated tile shares its thumbnail').toBe(true);
        expect(colourDistance(await thumbCentre(stripItems(page).nth(1)), CUSTOM1_PINK)).toBeLessThanOrEqual(3);
        // Tile 1 is the board's own picture (an orange circle).
        expect(colourDistance(await thumbCentre(stripItems(page).nth(0)), CUSTOM1_PINK)).toBeGreaterThan(40);
        // Changes after the strip is drawn: known defects, see known-defects/order-sync-stages.spec.ts: "a picture replaced in the Define view reaches the Order thumbnail" and "a tile moved or resized in the Define view gets a fresh Order thumbnail".
    });

    test('page navigation: Prev and Next pages, page tags, jumping from the strip, Pan, and Back to Define', async ({ page }) => {
        await freshProject(page, 'two-page');
        await openOrder(page);
        const indicator = page.locator('#order-page-indicator');
        await expect(indicator).toHaveText('Page 1 / 2');

        // Prev on the first page and Next on the last page do nothing.
        await page.locator('#btn-order-prev-page').click();
        await expect(indicator).toHaveText('Page 1 / 2');
        expect((await hook(page, 'getView')).page).toBe(0);
        await tapTile(page, 0);
        await page.locator('#btn-order-next-page').click();
        await expect(indicator).toHaveText('Page 2 / 2');
        expect((await hook(page, 'getView')).page).toBe(1);
        await tapTile(page, 2);
        await page.locator('#btn-order-next-page').click();
        await expect(indicator).toHaveText('Page 2 / 2');
        await page.locator('#btn-order-prev-page').click();
        await expect(indicator).toHaveText('Page 1 / 2');
        await tapTile(page, 1);
        expect(await orderRefs(page)).toEqual(['1:1', '2:3', '1:2']);

        // With more than one page each strip item carries its page; items on the
        // shown page are marked active.
        const items = stripItems(page);
        expect(await items.locator('.page-tag').allTextContents()).toEqual(['P1', 'P2', 'P1']);
        const active = async () => items.evaluateAll((els) => els.map((e) => e.classList.contains('active')));
        expect(await active()).toEqual([true, false, true]);

        // Clicking an item on another page shows that page; one on the shown page does nothing.
        await items.nth(1).click();
        await expect(indicator).toHaveText('Page 2 / 2');
        expect((await hook(page, 'getView')).page).toBe(1);
        expect(await active()).toEqual([false, true, false]);
        await items.nth(1).click();
        expect((await hook(page, 'getView')).page).toBe(1);
        expect(await orderRefs(page)).toEqual(['1:1', '2:3', '1:2']);

        // Pan scrolls the canvas box by 100 px (smoothly).
        const container = page.locator('#order-canvas-container');
        const scrollTop = () => container.evaluate((el) => el.scrollTop);
        const top = await scrollTop();
        await page.locator('#btn-order-pan-down').click();
        await expect.poll(scrollTop).toBe(top + 100);
        await page.locator('#btn-order-pan-up').click();
        await expect.poll(scrollTop).toBe(top);

        // Back to Define and Next again: the order and the shown page are kept.
        await page.locator('#btn-back-to-define').click();
        await waitForView(page, 'define-symbols-view');
        await openOrder(page);
        await expect(indicator).toHaveText('Page 2 / 2');
        expect(await orderRefs(page)).toEqual(['1:1', '2:3', '1:2']);
        await expect(items).toHaveCount(3);
    });
});

test.describe('@C06 Order view: inserting missed tiles', () => {
    test('＋ arms a caret, taps are spliced in there, and nothing is timed before the first Finish', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3]);
        const items = stripItems(page);
        const hint = page.locator('#order-insert-hint');
        await expect(hint).toBeHidden();
        await expect(stripButton(items.nth(0), '＋')).toHaveAttribute('title',
            'Insert missed tile(s) here: the next tile you tap on the page becomes number 1 and everything after shifts down');

        await stripButton(items.nth(2), '＋').click();
        expect((await hook(page, 'getUi')).orderInsertAt).toBe(2);
        await expect(items.nth(2)).toHaveClass(/\binsert-caret\b/);
        await expect(items.nth(2).locator('.insert-badge')).toHaveText('➕ here');
        await expect(stripButton(items.nth(2), '＋')).toHaveClass(/\binsert-active\b/);
        await expect(stripButton(items.nth(2), '＋')).toHaveAttribute('title', 'Stop inserting');
        await expect(hint).toHaveText('➕ Insert mode: tap tiles on the page above — the next one becomes number 3 and every tile after shifts down. Switch pages if the missing tile is elsewhere. Tap the green ＋ again when you\'re done.');

        // Each tap lands at the caret, and the caret moves on past it.
        await tapTiles(page, [8]);
        expect(await orderRefs(page)).toEqual(['1:1', '1:2', '1:9', '1:3', '1:4']);
        await expect(hint.locator('strong').nth(1)).toHaveText('4');
        await expect(items.nth(3)).toHaveClass(/\binsert-caret\b/);
        await tapTiles(page, [9]);
        expect(await orderRefs(page)).toEqual(['1:1', '1:2', '1:9', '1:10', '1:3', '1:4']);
        await expect(page.locator('#order-sequence-strip .insert-caret')).toHaveCount(1);
        await expect(items.nth(4)).toHaveClass(/\binsert-caret\b/);

        // ＋ on another item moves the caret there.
        await stripButton(items.nth(0), '＋').click();
        await expect(hint.locator('strong').nth(1)).toHaveText('1');
        await tapTiles(page, [15]);
        expect(await orderRefs(page)).toEqual(['1:16', '1:1', '1:2', '1:9', '1:10', '1:3', '1:4']);

        // The green ＋ on the caret item stops inserting; taps append again.
        await page.locator('#order-sequence-strip .insert-caret .seq-btn.insert-active').click();
        expect((await hook(page, 'getUi')).orderInsertAt).toBe(-1);
        await expect(hint).toBeHidden();
        await expect(page.locator('#order-sequence-strip .insert-caret')).toHaveCount(0);
        await tapTiles(page, [4]);
        expect((await orderRefs(page)).at(-1)).toBe('1:5');

        // Before the first Finish there is no flat list, so no placeholder timings.
        expect((await hook(page, 'getOrder')).count).toBe(0);
        expect(await hook(page, 'getTimings')).toEqual([]);

        // Leaving the Order view disarms insert mode.
        await stripButton(items.nth(1), '＋').click();
        expect((await hook(page, 'getUi')).orderInsertAt).toBe(1);
        await page.locator('#btn-back-to-define').click();
        await waitForView(page, 'define-symbols-view');
        expect((await hook(page, 'getUi')).orderInsertAt).toBe(-1);
        await openOrder(page);
        await expect(hint).toBeHidden();
        await expect(page.locator('#order-sequence-strip .insert-caret')).toHaveCount(0);
    });

    test('after a Sync round trip, inserts get placeholder timings and strip edits keep the recorded ones', async ({ page }) => {
        // Tiles 1-4 timed at song8's onsets: [1, 2.5], [2.5, 4], [4, 5.5], [5.5, 7].
        await timedProject(page);
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        const items = stripItems(page);

        // Appended after a timed last tile: the 0.8 s after its end.
        await tapTiles(page, [4]);
        expect(await orderRefs(page)).toEqual(refs(1, [1, 2, 3, 4, 5]));
        expect((await hook(page, 'getOrder')).count).toBe(5);
        expect(await timings(page)).toEqual([[1, 2.5], [2.5, 4], [4, 5.5], [5.5, 7], [7, 7.8]]);

        // × drops the step and its timing; the others keep theirs, leaving a gap.
        await stripButton(items.nth(2), '×').click();
        expect(await orderRefs(page)).toEqual(refs(1, [1, 2, 4, 5]));
        expect(await timings(page)).toEqual([[1, 2.5], [2.5, 4], [5.5, 7], [7, 7.8]]);

        // Inserted where a silence gap follows the previous tile: it fills the gap.
        await stripButton(items.nth(2), '＋').click();
        await tapTiles(page, [2]);
        expect(await orderRefs(page)).toEqual(refs(1, [1, 2, 3, 4, 5]));
        expect(await timings(page)).toEqual([[1, 2.5], [2.5, 4], [4, 5.5], [5.5, 7], [7, 7.8]]);

        // Between two contiguous timed tiles: it takes the second half of the
        // previous tile's window, and a second tap at the caret halves it again.
        await stripButton(items.nth(1), '＋').click();
        await tapTiles(page, [5]);
        expect(await timings(page)).toEqual([[1, 1.75], [1.75, 2.5], [2.5, 4], [4, 5.5], [5.5, 7], [7, 7.8]]);
        await tapTiles(page, [6]);
        expect(await orderRefs(page)).toEqual(refs(1, [1, 6, 7, 2, 3, 4, 5]));
        expect(await timings(page)).toEqual([[1, 1.75], [1.75, 2.125], [2.125, 2.5], [2.5, 4], [4, 5.5], [5.5, 7], [7, 7.8]]);

        // At the very front: up to 0.8 s before the first tile.
        await stripButton(items.nth(0), '＋').click();
        await tapTiles(page, [7]);
        await page.locator('#order-sequence-strip .insert-caret .seq-btn.insert-active').click();
        expect(await orderRefs(page)).toEqual(refs(1, [8, 1, 6, 7, 2, 3, 4, 5]));
        const timed = [[0.2, 1], [1, 1.75], [1.75, 2.125], [2.125, 2.5], [2.5, 4], [4, 5.5], [5.5, 7], [7, 7.8]];
        expect(await timings(page)).toEqual(timed);

        // ‹ › and drag move tiles between slots; each slot keeps its time.
        await stripButton(items.nth(0), '›').click();
        expect(await orderRefs(page)).toEqual(refs(1, [1, 8, 6, 7, 2, 3, 4, 5]));
        await items.nth(7).dragTo(items.nth(0));
        expect(await orderRefs(page)).toEqual(refs(1, [5, 1, 8, 6, 7, 2, 3, 4]));
        expect(await timings(page)).toEqual(timed);

        // The order still matches the flat list, so Finish goes straight to
        // Sync, which opens in fine-tune mode with the timings kept.
        await finishOrder(page);
        await expect(page.locator('#sync-fine-tuning')).toBeVisible();
        await expect(page.locator('#sync-visual-cue')).toBeHidden();
        expect((await hook(page, 'getOrder')).count).toBe(8);
        expect(await timings(page)).toEqual(timed);
    });
});

test.describe('@C06 Order view: Auto and Clear', () => {
    test('Auto appends the shown page\'s tiles in reading order and drops that page\'s earlier steps', async ({ page }) => {
        await freshProject(page, 'two-page');
        await openOrder(page);
        await tapTiles(page, [4, 1]);
        await page.locator('#btn-order-next-page').click();
        await page.locator('#btn-auto-order').click();
        expect(await orderRefs(page)).toEqual([...refs(1, [5, 2]), ...refs(2, range(1, 9))]);
        // The whole block that was added pulses.
        await expect(page.locator('#order-sequence-strip .just-added')).toHaveCount(9);
        await expect(stripItems(page).nth(2)).toHaveClass(/\bjust-added\b/);

        // Recorded as it is: Auto on a page that already has steps moves all of
        // its tiles to the end of the song, dropping its earlier steps and
        // repeats, so the pages swap places here.
        await page.locator('#btn-order-prev-page').click();
        await page.locator('#btn-auto-order').click();
        expect(await orderRefs(page)).toEqual([...refs(2, range(1, 9)), ...refs(1, range(1, 9))]);
        await expect(confirmModal(page).overlay).toHaveCount(0);
        expect((await hook(page, 'getOrder')).count).toBe(0);
    });

    test('Clear asks first, removes only the shown page\'s steps, and rewinds the preview audio', async ({ page }) => {
        await freshProject(page, 'two-page');
        await openOrder(page);
        await tapTiles(page, [0, 1]);
        await page.locator('#btn-order-next-page').click();
        await tapTiles(page, [0]);
        await page.locator('#btn-order-prev-page').click();
        expect(await orderRefs(page)).toEqual(['1:1', '1:2', '2:1']);

        // The Order view's preview audio, left part-way through at 3 s.
        const audio = page.locator('#order-audio-player');
        await audio.evaluate((a: HTMLAudioElement) => new Promise<void>((resolve) => {
            if (a.readyState >= 1) resolve(); else a.addEventListener('loadedmetadata', () => resolve(), { once: true });
        }));
        await audio.evaluate((a: HTMLAudioElement) => { a.currentTime = 3; });

        const modal = confirmModal(page);
        await page.locator('#btn-reset-order').click();
        await expect(modal.title).toHaveText('↩️ Clear this page from the order?');
        await expect(modal.body).toHaveText('This removes only this page\'s tiles from the reading order. Steps on other pages and the tiles themselves are kept.');
        await expect(modal.buttons).toHaveText(['Cancel', 'Clear this page']);
        await expect(modal.button('Cancel')).toBeFocused();

        // Cancel, Escape and a click on the backdrop all keep the order.
        await modal.button('Cancel').click();
        await expect(modal.overlay).toHaveCount(0);
        await page.locator('#btn-reset-order').click();
        await page.keyboard.press('Escape');
        await expect(modal.overlay).toHaveCount(0);
        await page.locator('#btn-reset-order').click();
        await modal.overlay.click({ position: { x: 5, y: 5 } });
        await expect(modal.overlay).toHaveCount(0);
        expect(await orderRefs(page)).toEqual(['1:1', '1:2', '2:1']);
        expect(await audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBe(3);

        await page.locator('#btn-reset-order').click();
        await modal.button('Clear this page').click();
        await expect(modal.overlay).toHaveCount(0);
        expect(await orderRefs(page)).toEqual(['2:1']);
        await expect(stripItems(page)).toHaveCount(1);
        expect(await audio.evaluate((a: HTMLAudioElement) => ({ t: a.currentTime, paused: a.paused }))).toEqual({ t: 0, paused: true });
        // The tiles themselves stay on the page.
        expect((await hook(page, 'getPages'))[0].tiles.length).toBe(9);

        // With no steps on the shown page, Clear runs at once, with no dialog.
        await page.locator('#btn-reset-order').click();
        await expect(modal.overlay).toHaveCount(0);
        expect(await orderRefs(page)).toEqual(['2:1']);
    });
});

test.describe('@C06 Order view: reordering the strip', () => {
    test('‹ › nudge a step, drag moves it to the drop target, and × removes it at once', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3, 4]);
        const items = stripItems(page);
        expect(await orderRefs(page)).toEqual(refs(1, [1, 2, 3, 4, 5]));

        // On a device with no touch the controls are drawn only while the pointer
        // is over the item, but they are always there to click.
        await expect(page.locator('html')).toHaveClass(/\bpointer-mouse\b/);
        await page.mouse.move(0, 0);
        await expect(items.nth(1).locator('.seq-controls')).toHaveCSS('opacity', '0');
        await items.nth(1).hover();
        await expect(items.nth(1).locator('.seq-controls')).toHaveCSS('opacity', '1');
        await expect(items.nth(1).locator('.seq-btn')).toHaveText(['＋', '‹', '×', '›']);
        expect(await items.nth(1).locator('.seq-btn').evaluateAll((els) => els.slice(1).map((e) => e.getAttribute('title'))))
            .toEqual(['Move earlier', 'Remove from order', 'Move later']);

        await stripButton(items.nth(0), '›').click();
        expect(await orderRefs(page)).toEqual(refs(1, [2, 1, 3, 4, 5]));
        await stripButton(items.nth(4), '‹').click();
        expect(await orderRefs(page)).toEqual(refs(1, [2, 1, 3, 5, 4]));
        // ‹ on the first step and › on the last do nothing.
        await stripButton(items.nth(0), '‹').click();
        await stripButton(items.nth(4), '›').click();
        expect(await orderRefs(page)).toEqual(refs(1, [2, 1, 3, 5, 4]));

        // A dragged step is taken out and put back at the drop target's index.
        await items.nth(0).dragTo(items.nth(3));
        expect(await orderRefs(page)).toEqual(refs(1, [1, 3, 5, 2, 4]));
        await items.nth(4).dragTo(items.nth(1));
        expect(await orderRefs(page)).toEqual(refs(1, [1, 4, 3, 5, 2]));
        await items.nth(2).dragTo(items.nth(2));
        expect(await orderRefs(page)).toEqual(refs(1, [1, 4, 3, 5, 2]));

        // × asks nothing; removing every step brings back the empty-strip hint.
        await stripButton(items.nth(1), '×').click();
        expect(await orderRefs(page)).toEqual(refs(1, [1, 3, 5, 2]));
        await expect(confirmModal(page).overlay).toHaveCount(0);
        for (let n = 4; n > 0; n--) await stripButton(items.nth(0), '×').click();
        expect(await orderRefs(page)).toEqual([]);
        await expect(page.locator('#order-sequence-strip > .seq-empty')).toBeVisible();
        // The tiles stay on the page.
        expect((await hook(page, 'getPages'))[0].tiles.length).toBe(16);
    });
});

test.describe('@C06 Order view: Finish', () => {
    test('an empty order flattens every tile; with timings recorded, Finish after an order change asks before rebuilding', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        // Recorded as it is: Finish with nothing ordered does not ask for an
        // order; it flattens every tile of every page, and the reading order
        // itself stays empty.
        await finishOrder(page);
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 16 });
        await recordTaps(page, range(0, 16).map((k) => 0.4 + 0.4 * k));
        const recorded = await timings(page);
        expect(recorded.every(([s, e]) => e > s)).toBe(true);

        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await expect(page.locator('#order-sequence-strip > .seq-empty')).toBeVisible();
        // Finish with the order left as it was is the next test (KD13).

        // Two taps change the order; rebuilding would discard the timings, so Finish asks.
        await tapTiles(page, [0, 1]);
        const modal = confirmModal(page);
        await page.locator('#btn-finish-order').click();
        await expect(modal.title).toHaveText('⏱️ Rebuild tiles and discard recorded timings?');
        await expect(modal.body).toHaveText('You\'ve already recorded timings for this song. Continuing rebuilds the tile list from the current order and clears all recorded timings. Choose Cancel to keep your recording and return with the "Sync" step instead.');
        await expect(modal.buttons).toHaveText(['Cancel', 'Rebuild & discard timings']);
        await expect(modal.button('Cancel')).toBeFocused();
        await modal.button('Cancel').click();
        await expect(modal.overlay).toHaveCount(0);
        expect((await hook(page, 'getView')).view).toBe('order-view');
        expect(await timings(page)).toEqual(recorded);

        await page.locator('#btn-finish-order').click();
        await expect(modal.title).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(modal.overlay).toHaveCount(0);
        expect((await hook(page, 'getView')).view).toBe('order-view');
        expect(await timings(page)).toEqual(recorded);

        // Confirming rebuilds the flat list from the order, untimed, and opens
        // Sync in record mode.
        await page.locator('#btn-finish-order').click();
        await modal.button('Rebuild & discard timings').click();
        await syncReady(page);
        expect(await hook(page, 'getOrder')).toEqual({ steps: [{ page: 0, sym: 0 }, { page: 0, sym: 1 }], count: 2 });
        expect(await timings(page)).toEqual([[0, 0], [0, 0]]);
        await expect(page.locator('#sync-visual-cue')).toBeVisible();
        await expect(page.locator('#sync-fine-tuning')).toBeHidden();
    });

    test('Finish with the order left as it was neither asks nor discards the timings', {
        tag: ['@KD13', '@C06'],
    }, async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await finishOrder(page);                     // nothing ordered: every tile, in page order
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 16 });
        await recordTaps(page, range(0, 16).map((k) => 0.4 + 0.4 * k));
        const recorded = await timings(page);
        expect(recorded.every(([s, e]) => e > s)).toBe(true);

        // Back to Order and straight on again: nothing changed, so nothing is asked and nothing is lost.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await page.locator('#btn-finish-order').click();
        await syncReady(page);
        await expect(confirmModal(page).overlay).toHaveCount(0);
        expect(await timings(page)).toEqual(recorded);
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 16 });
        // Still timed: Sync opens in fine-tune mode, not at the start of a new recording.
        await expect(page.locator('#sync-fine-tuning')).toBeVisible();
        await expect(page.locator('#sync-visual-cue')).toBeHidden();
    });

    test('Finish still asks when a tile was moved since the timings were recorded', {
        tag: ['@KD13', '@C06'],
    }, async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await finishOrder(page);
        await recordTaps(page, range(0, 16).map((k) => 0.4 + 0.4 * k));
        const recorded = await timings(page);

        // The list was built from tiles where they were. Moving one makes it a different song.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await backToDefine(page);
        const [t1] = (await hook(page, 'getPages'))[0].tiles;
        await defineDrag(page, { x: t1.x + t1.width / 2, y: t1.y + t1.height / 2 }, { x: t1.x + t1.width, y: t1.y + t1.height / 2 });
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles[0].x).not.toBe(t1.x);
        await openOrder(page);

        const modal = confirmModal(page);
        await page.locator('#btn-finish-order').click();
        await expect(modal.title).toHaveText('⏱️ Rebuild tiles and discard recorded timings?');
        await modal.button('Cancel').click();
        await expect(modal.overlay).toHaveCount(0);
        expect((await hook(page, 'getView')).view).toBe('order-view');
        expect(await timings(page)).toEqual(recorded);
    });

    test('Finish with nothing ordered shows a tile\'s new picture in the Sync view', {
        tag: ['@KD13', '@C06'],
    }, async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await finishOrder(page);
        // A new picture on tile 1, then straight on again with the order untouched: the list still matches the order,
        // so it is kept, and the Sync view takes each tile's picture into it as it opens (refreshFlatPictures).
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await backToDefine(page);
        await replacePicture(page, 0, 'pictures/custom-1.png');
        await openOrder(page);
        await finishOrder(page);
        expect(colourDistance(await thumbCentre(navItems(page).nth(0)), CUSTOM1_PINK)).toBeLessThanOrEqual(3);
        expect(colourDistance(await thumbCentre(navItems(page).nth(1)), CUSTOM1_PINK), 'tile 2 is still the board\'s own picture').toBeGreaterThan(40);
    });

    // B3: with timings recorded the same holds, and the timings stay. Finish used to compare pictures too when nothing
    // was ordered, so a new picture made it offer to rebuild the list and discard the timings.
    test('Finish with nothing ordered keeps the timings when a tile has another picture, and shows the new picture', {
        tag: ['@KD13', '@C06'],
    }, async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await finishOrder(page);
        await recordTaps(page, range(0, 16).map((k) => 0.4 + 0.4 * k));
        const recorded = await timings(page);
        expect(recorded.every(([s, e]) => e > s)).toBe(true);
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await backToDefine(page);
        await replacePicture(page, 0, 'pictures/custom-1.png');
        await openOrder(page);
        await page.locator('#btn-finish-order').click();
        await syncReady(page);
        await expect(confirmModal(page).overlay, 'nothing to ask: the list still matches the order').toHaveCount(0);
        expect(await timings(page)).toEqual(recorded);
        await expect(page.locator('#sync-fine-tuning')).toBeVisible();
        expect(colourDistance(await thumbCentre(navItems(page).nth(0)), CUSTOM1_PINK)).toBeLessThanOrEqual(3);
    });

    test('with no tiles on any page, Finish alerts and stays in the Order view', async ({ page }) => {
        await freshProject(page);
        // Clear every tile from the page in the Define view.
        await page.locator('#btn-clear-page').click();
        await confirmModal(page).button('Clear tiles').click();
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(0);
        await openOrder(page);

        const message = await alertFrom(page, () => page.locator('#btn-finish-order').click());
        expect(message).toBe('alert: No tiles in the reading order yet! Tap tiles on the page in the order they should play.');
        expect((await hook(page, 'getView')).view).toBe('order-view');
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 0 });
    });
});
