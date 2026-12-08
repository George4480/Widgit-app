// Row 13: undo and redo. The history is a stack of whole-project snapshots
// (saveHistoryState, index.tsx 8143): an edit that calls it pushes a snapshot if
// anything changed, drops the oldest past 50 and clears Redo. Undo moves the
// newest snapshot to Redo and applies the one under it (historyUndo, 8211);
// Redo applies the newest Redo snapshot again (8221). Undo is enabled with two
// or more snapshots, Redo with one or more (updateUndoRedoUI, 8203).
//
// Only some edits take a snapshot: Order taps, moves, removals, inserts, Auto,
// Clear (page), the Order view's loop marks and Clear Loop; the stage controls
// (not the preview buttons); the sensitivity slider and Fill; a load; and a
// project made from a video (c03). These are covered here, except Fill (c04):
// every edit that changes what Fill finds takes no snapshot. Edits that take
// none (Start Project, the Define tools, Finish, recording and fine-tuning
// timings, round marks in Sync and Result, the latency, style, round and canon
// settings) are lost by the next Undo with the edit before them: known defect,
// see known-defects/project-undo-settings.spec.ts.

import { test, expect } from '../support/test';
import { hook, openApp, undoInfo } from '../support/app';
import {
    confirmModal, freshProject, levelButton, modeButton, navItems, openOrder, orderReady, orderRefs, stagesSwitch,
    stripButton, stripItems, tapTile, tapTiles, untimedSync,
} from './c06-09-helpers';
import { gradedBoard, startKaraoke } from './upload-define-helpers';
import { expectOneUndoStep, openSaved, redoButton, saveButton, stepButton, undoButton } from './c12-16-helpers';

const MICRO_ORDER = ['1:1', '1:2', '1:3', '1:4'];

/** Open a loaded `micro` project's Order view: four steps, and one snapshot in the history. */
async function microOrder(page: import('@playwright/test').Page): Promise<void> {
    await openSaved(page, 'micro', { uploads: false });
    await stepButton(page, 'order-view').click();
    await orderReady(page);
    expect(await orderRefs(page)).toEqual(MICRO_ORDER);
    expect(await undoInfo(page)).toMatchObject({ depth: 1, redoDepth: 0 });
}

test.describe('@C13 Undo and Redo', () => {
    test('both start disabled, with their labels; a load starts the history with one snapshot', async ({ page }) => {
        await openApp(page);
        await expect(undoButton(page)).toBeDisabled();
        await expect(undoButton(page)).toHaveAttribute('title', 'Undo last change (Ctrl+Z)');
        await expect(undoButton(page)).toHaveAccessibleName('Undo last action');
        await expect(redoButton(page)).toBeDisabled();
        await expect(redoButton(page)).toHaveAttribute('title', 'Redo change (Ctrl+Y)');
        await expect(redoButton(page)).toHaveAccessibleName('Redo last undone action');
        expect(await undoInfo(page)).toEqual({ depth: 0, redoDepth: 0, sizes: [] });
        // With nothing to undo, the keys do nothing.
        await page.keyboard.press('Control+z');
        await page.keyboard.press('Control+y');
        expect(await hook(page, 'getView')).toMatchObject({ view: 'upload-view' });

        await openSaved(page, 'micro', { uploads: false });
        expect((await undoInfo(page)).depth).toBe(1);
        await expect(undoButton(page)).toBeDisabled();
        await expect(redoButton(page)).toBeDisabled();
        await expect(saveButton(page)).toBeEnabled();
    });

    test('each Order tap is one snapshot: Undo steps back a tap at a time to the loaded state, Redo steps forward, a new edit clears Redo', async ({ page }) => {
        await microOrder(page);
        for (const [i, tile] of [4, 5, 6].entries()) {
            await tapTile(page, tile);
            await expect.poll(() => orderRefs(page)).toHaveLength(5 + i);
            expect(await undoInfo(page)).toMatchObject({ depth: 2 + i, redoDepth: 0 });
            await expect(undoButton(page)).toBeEnabled();
            await expect(redoButton(page)).toBeDisabled();
        }
        const seven = [...MICRO_ORDER, '1:5', '1:6', '1:7'];
        expect(await orderRefs(page)).toEqual(seven);

        for (const n of [6, 5, 4]) {
            await undoButton(page).click();
            await expect.poll(() => orderRefs(page)).toEqual(seven.slice(0, n));
            await expect(redoButton(page)).toBeEnabled();
        }
        // Back at the loaded state: nothing left to undo.
        expect(await undoInfo(page)).toMatchObject({ depth: 1, redoDepth: 3 });
        await expect(undoButton(page)).toBeDisabled();

        for (const n of [5, 6]) {
            await redoButton(page).click();
            await expect.poll(() => orderRefs(page)).toEqual(seven.slice(0, n));
        }
        expect(await undoInfo(page)).toMatchObject({ depth: 3, redoDepth: 1 });
        await expect(undoButton(page)).toBeEnabled();
        await expect(redoButton(page)).toBeEnabled();

        // A new edit drops what was left to redo.
        await tapTile(page, 9);
        await expect.poll(() => orderRefs(page)).toEqual([...seven.slice(0, 6), '1:10']);
        expect(await undoInfo(page)).toMatchObject({ depth: 4, redoDepth: 0 });
        await expect(redoButton(page)).toBeDisabled();
    });

    test('Ctrl+Z and Ctrl+Y, or with ⌘, do what the buttons do; Ctrl+Shift+Z undoes', async ({ page }) => {
        await microOrder(page);
        await tapTile(page, 4);
        await tapTile(page, 5);
        await expect.poll(() => orderRefs(page)).toHaveLength(6);
        const steps = async () => (await orderRefs(page)).length;
        const presses: [string, number][] = [
            ['Control+z', 5], ['Control+y', 6],
            // Recorded as it is: Shift is not checked, so Ctrl+Shift+Z undoes (and Ctrl+Shift+Y redoes).
            ['Control+Shift+z', 5], ['Control+Shift+y', 6],
            ['Meta+z', 5], ['Meta+z', 4], ['Meta+y', 5],
        ];
        for (const [key, n] of presses) {
            await page.keyboard.press(key);
            await expect.poll(steps, { message: key }).toBe(n);
        }
        expect(await undoInfo(page)).toMatchObject({ depth: 2, redoDepth: 1 });
    });
});

test.describe('@C13 what one Undo puts back', () => {
    test('Order view: a tap, › and ‹, ×, Auto, Clear (page), a loop mark, Clear Loop and an insert', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3]);
        expect(await orderRefs(page)).toEqual(['1:1', '1:2', '1:3', '1:4']);

        await expectOneUndoStep(page, 'a tap', () => tapTile(page, 4));
        await expectOneUndoStep(page, '›', () => stripButton(stripItems(page).nth(0), '›').click());
        await expectOneUndoStep(page, '‹', () => stripButton(stripItems(page).nth(3), '‹').click());
        await expectOneUndoStep(page, '×', () => stripButton(stripItems(page).nth(1), '×').click());
        await expectOneUndoStep(page, 'Auto', () => page.locator('#btn-auto-order').click());
        await expectOneUndoStep(page, 'Clear (page)', async () => {
            await page.locator('#btn-reset-order').click();
            await confirmModal(page).button('Clear this page').click();
        });

        // Round loop marks: the start, then the end, then Clear Loop, each one snapshot.
        await page.locator('#btn-order-loop-toggle').click();
        await expectOneUndoStep(page, 'loop start', () => stripItems(page).nth(1).click());
        await stripItems(page).nth(1).click();
        await expectOneUndoStep(page, 'loop end', () => stripItems(page).nth(3).click());
        await stripItems(page).nth(3).click();
        expect(await hook(page, 'getRound')).toMatchObject({ start: 1, end: 3 });
        await expectOneUndoStep(page, 'Clear Loop', () => page.locator('#btn-order-loop-clear').click());
        await page.locator('#btn-order-loop-toggle').click();

        // ＋ arms an insert at that slot; the tap that follows is the edit.
        await expectOneUndoStep(page, '＋ then a tap', async () => {
            await stripButton(stripItems(page).nth(1), '＋').click();
            await tapTile(page, 9);
        });
    });

    test('stages: switching off, + Add stage, assigning a tile, a mask mode, a word-strip step, Clear all and Clear selected stage', async ({ page }) => {
        await untimedSync(page);
        // Finish built the tile list without a snapshot, so the first snapshot
        // taken here (switching stages on) is the base the Undos below return to.
        // Known defect: see known-defects/project-undo-settings.spec.ts (an Undo
        // to a snapshot from before Finish empties the tile list).
        await stagesSwitch(page).check();
        await expectOneUndoStep(page, 'stages off', () => stagesSwitch(page).uncheck());
        await expectOneUndoStep(page, '+ Add stage', () => page.locator('#scaffold-add-level').click());

        // Arming a stage takes no snapshot; the tap that assigns does.
        await levelButton(page, 1).click();
        await expect(levelButton(page, 1)).toHaveAttribute('aria-pressed', 'true');
        await expectOneUndoStep(page, 'assign', () => navItems(page).nth(1).click());
        // Recorded as it is: every Undo and Redo disarms the armed stage (normalizeScaffold).
        await expect(levelButton(page, 1)).toHaveAttribute('aria-pressed', 'false');

        await expectOneUndoStep(page, 'mask mode', () => modeButton(page, 'Alternate').click());
        const band = page.locator('#scaffold-word-band');
        await band.focus();
        await expectOneUndoStep(page, 'word strip', () => page.keyboard.press('ArrowRight'));

        await levelButton(page, 1).click();
        await navItems(page).nth(1).click();
        await navItems(page).nth(2).click();
        expect((await hook(page, 'getStages')).tiles).toEqual([0, 1, 1, 0]);
        await expectOneUndoStep(page, 'Clear all', () => page.locator('#scaffold-clear-all').click());
        await levelButton(page, 1).click();
        await expectOneUndoStep(page, 'Clear selected stage', () => page.locator('#scaffold-clear-level').click());
    });

    test('Result view: the stages switch and a mask mode', async ({ page }) => {
        await openSaved(page, 'micro', { uploads: false });
        await expectOneUndoStep(page, 'stages off', () => page.locator('#scaffold-result-enabled').uncheck());
        await expectOneUndoStep(page, 'mask mode', () => modeButton(page, 'Alternate', '#scaffold-result-mode-buttons').click());
    });

    test('Define view: a sensitivity change; Undo puts back the tiles found before it', async ({ page }) => {
        // Rows of dark, mid and pale tiles: 3 found at 200, 6 at 230.
        await startKaraoke(page, { board: [gradedBoard()] });
        const slider = page.locator('#grid-sensitivity');
        await slider.fill('200');
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(3);
        await expectOneUndoStep(page, 'sensitivity', () => slider.fill('230'));
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(3);
        // Known defect: see known-defects/project-undo-settings.spec.ts (the slider
        // and its label keep showing 230 after the Undo).
    });
});

test.describe('@C13 the 50-snapshot limit', () => {
    test('the history keeps the newest 50 snapshots; older edits can no longer be undone', async ({ page }) => {
        await untimedSync(page);
        await stagesSwitch(page).check();
        const band = page.locator('#scaffold-word-band');
        await band.focus();
        // 55 slider steps, each one snapshot: 31 ... 50, then 49 ... 15.
        for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
        for (let i = 0; i < 35; i++) await page.keyboard.press('ArrowLeft');
        const wordBand = async () => Math.round((await hook(page, 'getStages')).config.wordBand * 100);
        expect(await wordBand()).toBe(15);
        const full = await undoInfo(page);
        expect(full.depth).toBe(50);
        expect(full.sizes).toHaveLength(50);
        expect(full.redoDepth).toBe(0);

        for (let i = 0; i < 49; i++) await undoButton(page).click();
        await expect(undoButton(page)).toBeDisabled();
        expect(await undoInfo(page)).toMatchObject({ depth: 1, redoDepth: 49 });
        // The oldest snapshot left is the sixth step (36 %); the steps before it,
        // the stages switch and the order taps have dropped out.
        await expect.poll(wordBand).toBe(36);
        await expect(band).toHaveValue('36');
        expect((await hook(page, 'getStages')).config.enabled).toBe(true);
        expect(await orderRefs(page)).toEqual(['1:1', '1:2', '1:3', '1:4']);

        await redoButton(page).click();
        await expect.poll(wordBand).toBe(37);
    });
});
