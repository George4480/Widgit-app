// Row 16: keyboard shortcuts. One window keydown handler (index.tsx 1133)
// serves the whole app: Delete and Backspace in the Define view; [ ] Space Enter
// and the arrows in the Sync view; Ctrl+Z / Ctrl+Y (or ⌘) everywhere. It does
// nothing while an <input> or <textarea> has the focus. Two more handlers: the
// nav-strip tiles take Enter and Space (index.tsx 4217), and a showConfirm
// dialog closes on Escape (index.tsx 7822).
//
// Covered elsewhere: Delete and Backspace removing tiles (c05), [ and ]
// (c07), Space and Enter as taps and the arrows in fine-tuning (c08), Enter and
// Space on nav-strip tiles (c09), Escape in the Clear-page and Reset Recording
// confirmations (c05, c08), and the Undo and Redo keys in the Order view (c13).

import { test, expect } from '../support/test';
import { hook, undoInfo } from '../support/app';
import {
    SONG8_TIMINGS, confirmModal, freshProject, modeButton, openOrder, settleSync, songPlaying, stagesSwitch, syncState,
    tapAt, tapTiles, timedProject, untimedSync,
} from './c06-09-helpers';
import { clickCanvas, clickTile, gradedBoard, startKaraoke } from './upload-define-helpers';
import { editableState, openSaved } from './c12-16-helpers';

type Page = import('@playwright/test').Page;
const tileCount = async (page: Page) => (await hook(page, 'getPages'))[0].tiles.length;
const activeTag = (page: Page) => page.evaluate(() => document.activeElement?.tagName.toLowerCase());

test.describe('@C16 Ctrl+Z and Ctrl+Y in each view', () => {
    test('Define view: the keys undo and redo a sensitivity change', async ({ page }) => {
        // Rows of dark, mid and pale tiles: 3 found at 200, 6 at 230.
        await startKaraoke(page, { board: [gradedBoard()] });
        const slider = page.locator('#grid-sensitivity');
        await slider.fill('200');
        await slider.fill('230');
        expect(await tileCount(page)).toBe(6);
        // Known defect: see known-defects/project-undo-settings.spec.ts (the keys
        // do nothing while the slider keeps the focus it took).
        await clickCanvas(page, { x: 20, y: 20 });
        expect(await activeTag(page)).toBe('body');
        await page.keyboard.press('Control+z');
        await expect.poll(() => tileCount(page)).toBe(3);
        await page.keyboard.press('Control+y');
        await expect.poll(() => tileCount(page)).toBe(6);
    });

    test('Sync view: the keys undo and redo a stage edit; Result view: a mask mode', async ({ page }) => {
        await untimedSync(page);
        await stagesSwitch(page).check();
        await page.locator('#scaffold-add-level').click();
        const levels = async () => (await hook(page, 'getStages')).config.levelCount;
        expect(await levels()).toBe(4);
        await page.keyboard.press('Control+z');
        await expect.poll(levels).toBe(3);
        await page.keyboard.press('Control+y');
        await expect.poll(levels).toBe(4);

        await openSaved(page, 'micro', { uploads: false });
        const modes = async () => (await hook(page, 'getStages')).config.levelModes.slice(0, 3);
        expect(await modes()).toEqual(['symbol', 'word', 'blank']);
        await modeButton(page, 'Alternate', '#scaffold-result-mode-buttons').click();
        expect(await modes()).toEqual(['alternate', 'word', 'blank']);
        await page.keyboard.press('Control+z');
        await expect.poll(modes).toEqual(['symbol', 'word', 'blank']);
        await page.keyboard.press('Meta+y');
        await expect.poll(modes).toEqual(['alternate', 'word', 'blank']);
    });
});

test.describe('@C16 the Sync view keys', () => {
    test('Space starts a recording; while it runs the arrows, Ctrl+Z and Ctrl+Y are ignored', async ({ page }) => {
        await untimedSync(page);
        const before = await undoInfo(page);
        expect(before.depth).toBeGreaterThan(1);
        const ui = async () => {
            const u = await hook(page, 'getUi');
            return { recording: u.isRecordingSync, current: u.currentSyncIndex, selected: u.selectedSyncIndex };
        };
        expect(await ui()).toEqual({ recording: false, current: -1, selected: -1 });

        await page.keyboard.press('Space');
        await songPlaying(page);
        expect(await ui()).toEqual({ recording: true, current: -1, selected: -1 });
        for (const key of ['ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'Shift+ArrowRight', 'Control+z', 'Control+y']) {
            await page.keyboard.press(key);
        }
        expect(await ui()).toEqual({ recording: true, current: -1, selected: -1 });
        expect(await undoInfo(page)).toEqual(before);
        expect((await hook(page, 'getOrder')).steps).toHaveLength(4);

        // Enter takes the first tap.
        await tapAt(page, 1.15, 'Enter');
        expect(await ui()).toMatchObject({ recording: true, current: 0 });
        expect((await hook(page, 'getTimings'))[0].start).toBeCloseTo(1, 5);
    });
});

test.describe('@C16 keys outside their views', () => {
    test('in the Order view, Delete, Backspace, [, ], Space, Enter and the arrows change nothing', async ({ page }) => {
        await freshProject(page);
        // A tile selected in the Define view stays selected behind the Order view.
        await clickTile(page, 0);
        expect((await hook(page, 'getUi')).selected).toEqual([0]);
        await openOrder(page);
        await tapTiles(page, [0, 1]);
        const before = { state: await editableState(page), undo: await undoInfo(page), ui: await hook(page, 'getUi') };
        expect(await activeTag(page)).toBe('body');
        for (const key of ['Delete', 'Backspace', '[', ']', 'Space', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
            await page.keyboard.press(key);
        }
        expect({ state: await editableState(page), undo: await undoInfo(page), ui: await hook(page, 'getUi') }).toEqual(before);
        expect(await tileCount(page)).toBe(16);
        expect((await hook(page, 'getView')).view).toBe('order-view');
    });
});

test.describe('@C16 typing and focused controls', () => {
    test('in the Sync view\'s direction field, keys type: no taps, no nudges, no loop marks, no undo', async ({ page }) => {
        await timedProject(page);
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 1 @ 1.00s');
        const field = page.locator('#input-sync-direction');
        const before = { undo: await undoInfo(page), round: await hook(page, 'getRound'), order: (await hook(page, 'getOrder')).steps };
        await field.click();
        await field.pressSequentially('Soft [1] x');
        for (const key of ['ArrowLeft', 'ArrowRight', 'Shift+ArrowLeft', 'ArrowUp', 'ArrowDown', 'Enter', 'End']) await page.keyboard.press(key);
        await expect(field).toHaveValue('Soft [1] x');
        expect(await syncState(page)).toEqual({ recording: false, timings: SONG8_TIMINGS });
        expect((await hook(page, 'getTimings'))[0].direction).toBe('Soft [1] x');
        expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(0);
        // Enter commits the new direction, as one undo step (KD70); the loop and the order are as they were.
        const typed = { undo: await undoInfo(page), round: await hook(page, 'getRound'), order: (await hook(page, 'getOrder')).steps };
        expect({ depth: typed.undo.depth, round: typed.round, order: typed.order })
            .toEqual({ depth: before.undo.depth + 1, round: before.round, order: before.order });
        // Ctrl+Z here is the field's own undo, not the app's.
        await page.keyboard.press('Control+z');
        await page.keyboard.press('Control+y');
        expect({ undo: await undoInfo(page), round: await hook(page, 'getRound'), order: (await hook(page, 'getOrder')).steps }).toEqual(typed);
        expect((await hook(page, 'getUi')).isRecordingSync).toBe(false);
    });

    test('Space on a focused checkbox in the Sync view toggles it and taps nothing; a focused button does not block Delete', async ({ page }) => {
        await timedProject(page);
        // The handler skips every <input>, so the checkbox keeps its own Space.
        await stagesSwitch(page).focus();
        await page.keyboard.press('Space');
        await settleSync(page);
        expect(await syncState(page)).toEqual({ recording: false, timings: SONG8_TIMINGS });
        await expect(stagesSwitch(page)).toBeChecked();
        expect((await hook(page, 'getStages')).config.enabled).toBe(true);
        // With a slider or a checkbox focused, Ctrl+Z and Ctrl+Y undo and redo (KD50, fixed in B3), and Delete and
        // the other keys stay the control's own.

        // A button of the Refine Grid view itself passes Delete on to the tiles: it is part of the editing surface. A
        // control outside that view does not (KD136, in known-defects/upload-define.spec.ts).
        await startKaraoke(page);
        await clickTile(page, 0);
        await page.locator('#btn-zoom-in').focus();
        await page.keyboard.press('Delete');
        await expect.poll(() => tileCount(page)).toBe(15);
        await clickTile(page, 0);
        await page.locator('#btn-global-help').focus();
        await page.keyboard.press('Delete');
        await page.keyboard.press('Backspace');
        expect(await tileCount(page)).toBe(15);
    });
});

test.describe('@C16 dialogs', () => {
    test('Start over: Escape cancels, and Enter presses the focused Cancel', async ({ page }) => {
        await openSaved(page, 'micro');
        const modal = confirmModal(page);
        const before = await editableState(page);
        for (const key of ['Escape', 'Enter']) {
            await page.locator('#reset-button').click();
            await expect(modal.button('Cancel')).toBeFocused();
            await page.keyboard.press(key);
            await expect(modal.overlay, key).toHaveCount(0);
            expect(await editableState(page), key).toEqual(before);
            expect((await hook(page, 'getView')).view, key).toBe('result-view');
        }
    });
    // Known defect: see known-defects/project-undo-settings.spec.ts (the
    // sync-issues warning neither takes the focus nor closes on Escape).
});
