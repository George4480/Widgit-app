// Row 7: marking the round's loop phrase. Three places set the same pair of
// positions (getRound().start/end, 0-based): the Order view's loop toggle
// (canvas or strip clicks), the Sync view's [ and ] keys and buttons, and the
// Result view's round strip. A marked loop drives the round's entry gap, so the
// Result view disables the gap slider while one is marked.

import { test, expect } from '../support/test';
import { hook } from '../support/app';
import { revealSettings } from '../support/settings';
import {
    alertFrom, confirmModal, finishOrder, freshProject, loopBounds, loopClasses, navItems, openOrder, orderReady,
    orderRefs, startRecording, stripButton, stripItems, syncReady, tapAt, tapTile, tapTiles, timedProject, waitForView,
} from './c06-09-helpers';

const round = loopBounds;
const DEFAULT_HINT = 'For a musical round: turn this on, then click the tile the loop starts on and the tile it ends on.';

test.describe('@C07 round loop marking in the Order view', () => {
    test('the toggle marks a start and an end from the page or the strip, and Clear Loop removes it', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3, 1]);   // tile 2 is sung twice: steps 2 and 5
        const toggle = page.locator('#btn-order-loop-toggle');
        const clear = page.locator('#btn-order-loop-clear');
        const hint = page.locator('#order-loop-hint');
        const strip = page.locator('#order-sequence-strip');
        const items = stripItems(page);

        await expect(toggle).toHaveText('Mark round loop');
        await expect(clear).toBeHidden();
        await expect(hint).toHaveText(DEFAULT_HINT);
        expect(await round(page)).toEqual([-1, -1]);

        await toggle.click();
        await expect(toggle).toHaveText('Done marking');
        await expect(toggle).toHaveClass(/\bactive\b/);
        await expect(strip).toHaveClass(/\bloop-picking\b/);
        expect((await hook(page, 'getUi')).orderLoopMode).toBe(true);
        await expect(hint).toHaveText('Click the tile where the loop starts (on the page or in the strip below).');
        // The strip's ＋ ‹ × › controls are hidden while marking.
        await expect(stripButton(items.nth(0), '×')).toBeHidden();

        // A tap on the page picks the tile's first step as the start; it adds no step.
        await tapTile(page, 1);
        expect(await round(page)).toEqual([1, -1]);
        expect(await orderRefs(page)).toEqual(['1:1', '1:2', '1:3', '1:4', '1:2']);
        await expect(hint).toHaveText('Loop starts at tile 2 — now click the tile where it ends.');
        await expect(items.nth(1)).toHaveClass(/\bloop-start\b/);
        await expect(items.nth(1).locator('.loop-badge')).toHaveText('⟲ start');
        await expect(clear).toBeVisible();

        // For the end, the same tile's first step after the start: the repeat.
        await tapTile(page, 1);
        expect(await round(page)).toEqual([1, 4]);
        await expect(hint).toHaveText('Round loop: tile 2 → 5. Click another tile to re-set the start.');
        expect(await loopClasses(items)).toEqual(['', 'loop-start', 'loop-mid', 'loop-mid', 'loop-end']);
        expect(await strip.locator('.loop-badge').allTextContents()).toEqual(['⟲ start', 'end']);

        // A tile that is not in the order is ignored.
        await tapTile(page, 8);
        expect(await round(page)).toEqual([1, 4]);

        // Strip clicks pick exact steps: with a full loop a click starts again,
        // an earlier step becomes the start (the old start the end), and the
        // start itself is ignored.
        await items.nth(3).click();
        expect(await round(page)).toEqual([3, -1]);
        await items.nth(0).click();
        expect(await round(page)).toEqual([0, 3]);
        await items.nth(2).click();
        expect(await round(page)).toEqual([2, -1]);
        await items.nth(2).click();
        expect(await round(page)).toEqual([2, -1]);
        // A page tile with no step after the start falls back to its first step,
        // which here comes before the start, so the two swap.
        await tapTile(page, 0);
        expect(await round(page)).toEqual([0, 2]);
        await items.nth(4).click();
        await items.nth(1).click();
        expect(await round(page)).toEqual([1, 4]);

        await toggle.click();
        expect((await hook(page, 'getUi')).orderLoopMode).toBe(false);
        await expect(toggle).toHaveText('Edit round loop');
        await expect(toggle).not.toHaveClass(/\bactive\b/);
        await expect(strip).not.toHaveClass(/\bloop-picking\b/);
        await expect(stripButton(items.nth(0), '×')).toBeVisible();
        await expect(hint).toHaveText('Round loop set: tile 2 → 5. Following voices enter after this section.');
        // Marking a loop does not switch the round on.
        expect((await hook(page, 'getRound')).enabled).toBe(false);

        // Taps append again once marking is off.
        await tapTiles(page, [5]);
        expect((await orderRefs(page)).length).toBe(6);
        expect(await round(page)).toEqual([1, 4]);

        await clear.click();
        expect(await round(page)).toEqual([-1, -1]);
        await expect(clear).toBeHidden();
        await expect(toggle).toHaveText('Mark round loop');
        await expect(hint).toHaveText(DEFAULT_HINT);
        await expect(strip.locator('.loop-start, .loop-mid, .loop-end, .loop-badge')).toHaveCount(0);
    });

    test('marking turns insert mode off, Clear Loop works while marking, and marking stays on after leaving the view', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3]);
        const toggle = page.locator('#btn-order-loop-toggle');
        const items = stripItems(page);

        // Turning marking on disarms an armed insert caret.
        await stripButton(items.nth(1), '＋').click();
        expect((await hook(page, 'getUi')).orderInsertAt).toBe(1);
        await toggle.click();
        expect((await hook(page, 'getUi')).orderInsertAt).toBe(-1);
        await expect(page.locator('#order-insert-hint')).toBeHidden();
        await expect(page.locator('#order-sequence-strip .insert-caret')).toHaveCount(0);

        // Clear Loop while marking: the loop goes, marking stays on.
        await items.nth(0).click();
        expect(await round(page)).toEqual([0, -1]);
        await page.locator('#btn-order-loop-clear').click();
        expect(await round(page)).toEqual([-1, -1]);
        await expect(toggle).toHaveText('Done marking');
        await expect(page.locator('#order-loop-hint')).toHaveText('Click the tile where the loop starts (on the page or in the strip below).');

        // Recorded as it is: marking stays on after leaving the Order view and
        // coming back, so the first tap on the page then marks a loop instead
        // of adding a step.
        await page.locator('#btn-back-to-define').click();
        await waitForView(page, 'define-symbols-view');
        expect((await hook(page, 'getUi')).orderLoopMode).toBe(true);
        await openOrder(page);
        await expect(toggle).toHaveText('Done marking');
        await expect(page.locator('#order-sequence-strip')).toHaveClass(/\bloop-picking\b/);
        await tapTile(page, 2);
        expect(await round(page)).toEqual([2, -1]);
        expect((await orderRefs(page)).length).toBe(4);
        await toggle.click();
        await expect(toggle).toHaveText('Mark round loop');
    });

    test('the loop follows inserts, moves and removals in the strip; Auto and Clear still rebuild and empty the order', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3, 4, 5]);
        const toggle = page.locator('#btn-order-loop-toggle');
        const items = stripItems(page);
        const insertAt = async (i: number, tile: number) => {
            await stripButton(items.nth(i), '＋').click();
            await tapTiles(page, [tile]);
            await page.locator('#order-sequence-strip .insert-caret .seq-btn.insert-active').click();
        };
        await toggle.click();
        await items.nth(2).click();
        await items.nth(4).click();
        await toggle.click();
        expect(await round(page)).toEqual([2, 4]);   // tiles 3 to 5

        // Inserted before the loop, or at its first step: both bounds move on.
        await insertAt(1, 9);
        expect(await round(page)).toEqual([3, 5]);
        await insertAt(3, 10);
        expect(await orderRefs(page)).toEqual(['1:1', '1:10', '1:2', '1:11', '1:3', '1:4', '1:5', '1:6']);
        expect(await round(page)).toEqual([4, 6]);
        // Inserted inside the loop: the end moves on, so the loop grows.
        await insertAt(5, 11);
        expect(await round(page)).toEqual([4, 7]);
        expect(await loopClasses(items)).toEqual(['', '', '', '', 'loop-start', 'loop-mid', 'loop-mid', 'loop-end', '']);

        // ‹ › and drag: the bounds follow the steps they were on.
        await stripButton(items.nth(4), '›').click();
        expect(await orderRefs(page)).toEqual(['1:1', '1:10', '1:2', '1:11', '1:12', '1:3', '1:4', '1:5', '1:6']);
        expect(await round(page)).toEqual([5, 7]);
        await items.nth(0).dragTo(items.nth(8));
        expect(await orderRefs(page)).toEqual(['1:10', '1:2', '1:11', '1:12', '1:3', '1:4', '1:5', '1:6', '1:1']);
        expect(await round(page)).toEqual([4, 6]);

        // × before the loop shifts it back; × on a bound removes the loop.
        await stripButton(items.nth(0), '×').click();
        expect(await round(page)).toEqual([3, 5]);
        await stripButton(items.nth(5), '×').click();
        expect(await round(page)).toEqual([-1, -1]);
        await expect(toggle).toHaveText('Mark round loop');

        await toggle.click();
        await items.nth(1).click();
        await items.nth(3).click();
        await toggle.click();
        expect(await orderRefs(page)).toEqual(['1:2', '1:11', '1:12', '1:3', '1:4', '1:6', '1:1']);
        expect(await round(page)).toEqual([1, 3]);   // tiles 11, 12, 3

        // Auto replaces the page's steps with its 16 tiles in reading order.
        await page.locator('#btn-auto-order').click();
        expect(await orderRefs(page)).toEqual(Array.from({ length: 16 }, (_, i) => `1:${i + 1}`));
        // Known defect, see known-defects/order-sync-stages.spec.ts: "after Auto, the round loop stays inside the order".

        // Clear empties the order.
        await page.locator('#btn-reset-order').click();
        await confirmModal(page).button('Clear this page').click();
        expect(await orderRefs(page)).toEqual([]);
        // Known defect, see known-defects/order-sync-stages.spec.ts: "Clear (page) clears a round loop whose steps it removed".
    });
});

test.describe('@C07 round loop marking in the Sync view', () => {
    test('[ and ] mark the selected tile, or while tapping the tile being tapped; the label gives the entry gap', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3]);
        await finishOrder(page);
        const label = page.locator('#round-range-label');
        await expect(label).toHaveText('No loop set — tap a tile, then "Set loop start".');

        // Nothing selected yet.
        expect(await alertFrom(page, () => page.keyboard.press('[')))
            .toBe('alert: Select a tile on the timeline first, then set it as the loop start or end.');
        expect(await alertFrom(page, () => page.keyboard.press(']')))
            .toBe('alert: Select a tile on the timeline first, then set it as the loop start or end.');

        // Arrow keys select tiles before anything is recorded (→ selects tile 1).
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');
        expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(1);
        await page.keyboard.press('[');
        expect(await round(page)).toEqual([1, -1]);
        await expect(label).toHaveText('Loop start: Tile 2 — now set the loop end.');
        expect(await alertFrom(page, () => page.keyboard.press(']')))
            .toBe('alert: The loop end must be a tile after the loop start.');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press(']');
        expect(await round(page)).toEqual([1, 3]);
        // With no timings the gap falls back to the Result view's slider (4 s).
        await expect(label).toHaveText('Loop: Tile 2 → 4 (2nd voice enters 4.0s later) — turn on “Round” at the Preview step to use it.');

        // While recording, the keys mark the tile being tapped; before the
        // first tile is tapped there is none.
        await startRecording(page);
        expect(await alertFrom(page, () => page.keyboard.press('[')))
            .toBe('alert: Start tapping first — then mark the loop start/end on the tile you\'re on.');
        await tapAt(page, 1.15);                 // tile 1 starts at 1.0 s
        await page.keyboard.press('[');
        expect(await round(page)).toEqual([0, 3]);
        await tapAt(page, 2.65);                 // tile 2 starts at 2.5 s
        await page.keyboard.press(']');
        expect(await round(page)).toEqual([0, 1]);
        await expect(label).toHaveText('Loop: Tile 1 → 2 (2nd voice enters 1.5s later) — turn on “Round” at the Preview step to use it.');
        await tapAt(page, 4.15);
        await page.keyboard.press(']');
        await expect(label).toHaveText('Loop: Tile 1 → 3 (2nd voice enters 3.0s later) — turn on “Round” at the Preview step to use it.');
        await tapAt(page, 5.65);
        // A new start at or after the end clears the end.
        await page.keyboard.press('[');
        expect(await round(page)).toEqual([3, -1]);
        await expect(label).toHaveText('Loop start: Tile 4 — now set the loop end.');
        await tapAt(page, 7.15);                 // the last press ends the recording
        expect((await hook(page, 'getUi')).isRecordingSync).toBe(false);
        expect(await loopClasses(navItems(page))).toEqual(['', '', '', 'loop-start']);

        // Fine-tuning: the keys use the selected tile (tile 1 after recording).
        await page.keyboard.press('[');
        expect(await round(page)).toEqual([0, -1]);
        // Known defect, see known-defects/order-sync-stages.spec.ts: "the Sync nav-strip loop marks follow a start-only mark and Clear".
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press(']');
        expect(await round(page)).toEqual([0, 2]);
        await expect(label).toHaveText('Loop: Tile 1 → 3 (2nd voice enters 3.0s later) — turn on “Round” at the Preview step to use it.');
        expect(await loopClasses(navItems(page))).toEqual(['loop-start', 'loop-mid', 'loop-end', '']);
        await expect(navItems(page).nth(0).locator('.loop-badge')).toHaveText('⟲ start');
        await expect(navItems(page).nth(0).locator('.loop-badge')).toHaveAttribute('title', 'Round loop start');
        await expect(navItems(page).nth(2).locator('.loop-badge')).toHaveText('end');

        // The buttons do the same as the keys.
        await page.locator('#btn-round-set-start').click();
        expect(await round(page)).toEqual([2, -1]);
        await page.keyboard.press('ArrowDown');
        await page.locator('#btn-round-set-end').click();
        expect(await round(page)).toEqual([2, 3]);
        await expect(label).toHaveText('Loop: Tile 3 → 4 (2nd voice enters 1.5s later) — turn on “Round” at the Preview step to use it.');
        expect(await loopClasses(navItems(page))).toEqual(['', '', 'loop-start', 'loop-end']);
        expect((await hook(page, 'getRound')).enabled).toBe(false);

        // Clear removes the loop.
        await page.locator('#btn-round-clear').click();
        expect(await round(page)).toEqual([-1, -1]);
        await expect(label).toHaveText('No loop set — tap a tile, then "Set loop start".');
        // Known defect, see known-defects/order-sync-stages.spec.ts: "the Sync nav-strip loop marks follow a start-only mark and Clear".
        expect(await alertFrom(page, () => page.locator('#btn-round-set-end').click())).toBe('alert: Set the loop start first.');
    });
});

test.describe('@C07 round loop marking in the Result view', () => {
    test('the round strip marks the loop phrase, and a marked loop disables the gap slider', async ({ page }) => {
        // Tiles 1-4 start at 1, 2.5, 4 and 5.5 s.
        await timedProject(page);
        await page.locator('#btn-finish-sync').click();
        await waitForView(page, 'result-view');
        await revealSettings(page);
        const tiles = page.locator('#round-pick-strip .trigger-tile');
        await expect(tiles).toHaveCount(4);
        const roundOn = page.locator('#style-round-enabled');
        const gapSlider = page.locator('#style-round-gap');
        const status = page.locator('#round-status');
        const badges = async () => tiles.evaluateAll((els) => els.map((e) =>
            e.querySelector('.trigger-badge')?.textContent ?? (e.classList.contains('loop-in') ? 'in' : '')));

        // With the round off, the slider is disabled and the strip hidden.
        await expect(gapSlider).toBeDisabled();
        await expect(page.locator('#round-picker')).toBeHidden();
        await expect(status).toBeHidden();

        await roundOn.check();
        await expect(page.locator('#round-picker')).toBeVisible();
        await expect(gapSlider).toBeEnabled();
        await expect(status).toHaveText('⚠️ No loop phrase marked yet. Voices will enter every 4.0s (slider below) and simply hold their last note — they won\'t loop to a unison finish. Use “Mark / change the loop” to set the looping phrase on the Synchronize step.');

        await tiles.nth(1).click();
        expect(await round(page)).toEqual([1, -1]);
        expect(await badges()).toEqual(['', '⟲ start', '', '']);
        await expect(gapSlider).toBeEnabled();
        // Recorded as it is: an earlier tile starts the phrase again from there;
        // the Order view swaps the two instead.
        await tiles.nth(0).click();
        expect(await round(page)).toEqual([0, -1]);
        await tiles.nth(2).click();
        expect(await round(page)).toEqual([0, 2]);
        expect(await badges()).toEqual(['⟲ start', 'in', 'end', '']);
        await expect(tiles.nth(0)).toHaveClass(/\bpicked\b/);
        await expect(gapSlider).toBeDisabled();
        await expect(status).toHaveText('✅ Using your marked loop — tiles 1 → 3. Each voice enters 3.0s after the previous one, and finished voices repeat that phrase so the round ends together. (The timing slider below is ignored while a loop is marked.)');

        // With a full phrase, the next tap starts a new one.
        await tiles.nth(3).click();
        expect(await round(page)).toEqual([3, -1]);
        await expect(gapSlider).toBeEnabled();
        await tiles.nth(1).click();
        await tiles.nth(3).click();
        expect(await round(page)).toEqual([1, 3]);
        await expect(gapSlider).toBeDisabled();

        // Off disables the slider anyway; on again, the marked loop keeps it disabled.
        await roundOn.uncheck();
        await expect(gapSlider).toBeDisabled();
        await expect(page.locator('#round-picker')).toBeHidden();
        await roundOn.check();
        await expect(gapSlider).toBeDisabled();

        await page.locator('#btn-round-pick-clear').click();
        expect(await round(page)).toEqual([-1, -1]);
        await expect(gapSlider).toBeEnabled();
        expect(await badges()).toEqual(['', '', '', '']);

        // One loop, three views: marked here, it shows in Sync and Order.
        await tiles.nth(1).click();
        await tiles.nth(3).click();
        await page.locator('#back-to-sync-from-result').click();
        await syncReady(page);
        await expect(page.locator('#round-range-label')).toHaveText('Loop: Tile 2 → 4 (2nd voice enters 3.0s later) — turn on “Round” at the Preview step to use it.');
        expect(await loopClasses(navItems(page))).toEqual(['', 'loop-start', 'loop-mid', 'loop-end']);
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        expect(await loopClasses(stripItems(page))).toEqual(['', 'loop-start', 'loop-mid', 'loop-end']);
        await expect(page.locator('#btn-order-loop-toggle')).toHaveText('Edit round loop');
        await expect(page.locator('#order-loop-hint')).toHaveText('Round loop set: tile 2 → 4. Following voices enter after this section.');

        // Marked again in the Order view, it shows on the Result strip.
        await page.locator('#btn-order-loop-toggle').click();
        await stripItems(page).nth(0).click();
        await stripItems(page).nth(2).click();
        await page.locator('#btn-order-loop-toggle').click();
        await finishOrder(page);
        await expect(page.locator('#round-range-label')).toHaveText('Loop: Tile 1 → 3 (2nd voice enters 3.0s later) — turn on “Round” at the Preview step to use it.');
        await page.locator('#btn-finish-sync').click();
        await waitForView(page, 'result-view');
        await expect.poll(badges).toEqual(['⟲ start', 'in', 'end', '']);
        await expect(gapSlider).toBeDisabled();
        await expect(status).toContainText('✅ Using your marked loop — tiles 1 → 3.');
    });
});
