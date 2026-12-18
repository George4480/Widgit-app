// Known defects in rows 12-16 (save and load, undo and redo, the stepper, the
// settings buttons and the keyboard), as expected-fail tests. Each drives the app through
// the UI and then asserts the correct behaviour, so it fails today because of the
// defect and passes once the defect is fixed. The steps before each final
// assertion are covered by normal tests in ../characterisation/c12-c16.

import { test, expect } from '../support/test';
import { hook, openApp, undoInfo } from '../support/app';
import { fixtureFile } from '../support/fixtures';
import {
    SONG8_TIMINGS, UNTIMED4, confirmModal, finishOrder, freshProject, openOrder, settleSync, startRecording, stagesSwitch,
    syncAudio, syncState, tapTiles, timedProject, timings, untimedSync,
} from '../characterisation/c06-09-helpers';
import {
    clickTile, deleteButton, dragCanvas, gradedBoard, startBoard, startKaraoke, tileCentre,
} from '../characterisation/upload-define-helpers';
import { appReloaded, openSaved, redoButton, saveButton, undoButton } from '../characterisation/c12-16-helpers';

const SONG30 = 'audio/song30-full-44k.wav';

// ---- Row 12: save and load ---------------------------------------------------

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('Save is enabled as soon as a karaoke project has been created', {
    tag: ['@KD01', '@C12'],
}, async ({ page }) => {
    await freshProject(page);
    expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(16);
    await expect(saveButton(page)).toBeEnabled({ timeout: 2_000 });
});

// ---- Row 13: undo and redo ---------------------------------------------------

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('one Undo after recording puts back the timings from before the recording, and Redo brings the recording back', {
    tag: ['@KD38', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    expect(await syncState(page)).toEqual({ recording: false, timings: SONG8_TIMINGS });
    await expect(redoButton(page)).toBeDisabled();
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    const afterUndo = { steps: (await hook(page, 'getOrder')).steps.length, timings: await timings(page) };
    await redoButton(page).click();
    await expect(redoButton(page)).toBeDisabled();
    const afterRedo = { steps: (await hook(page, 'getOrder')).steps.length, timings: await timings(page) };
    expect({ afterUndo, afterRedo }).toEqual({
        afterUndo: { steps: 4, timings: UNTIMED4 },
        afterRedo: { steps: 4, timings: SONG8_TIMINGS },
    });
});

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('after Finish, one Undo in the Sync view keeps the tile list', {
    tag: ['@KD38', '@C13'],
}, async ({ page }) => {
    await untimedSync(page);
    expect(await hook(page, 'getTimings')).toHaveLength(4);
    await stagesSwitch(page).check();
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    expect({ stages: (await hook(page, 'getStages')).config.enabled, tiles: (await hook(page, 'getTimings')).length })
        .toEqual({ stages: false, tiles: 4 });
});

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back', {
    tag: ['@KD38', '@C05'],
}, async ({ page }) => {
    const tiles = async () => (await hook(page, 'getPages'))[0].tiles;
    const count = async () => (await tiles()).length;
    const got: Record<string, { afterUndo: unknown; afterRedo: unknown }> = {};
    const want: typeof got = {};
    /**
     * Make one edit, then press Undo and then Redo, each if it is enabled, and read the page after
     * each press. A working history gives the reading from before the edit after Undo, and the
     * reading from after it after Redo. A press has finished when the Redo button changes state
     * (updateUndoRedoUI runs after the snapshot is applied).
     */
    async function undoRedo(name: string, read: () => Promise<unknown>, edit: () => Promise<unknown>): Promise<void> {
        const before = await read();
        await edit();
        const edited = await read();
        if (await undoButton(page).isEnabled()) {
            await undoButton(page).click();
            await expect(redoButton(page)).toBeEnabled();
        }
        const afterUndo = await read();
        if (await redoButton(page).isEnabled()) {
            await redoButton(page).click();
            await expect(redoButton(page)).toBeDisabled();
        }
        got[name] = { afterUndo, afterRedo: await read() };
        want[name] = { afterUndo: before, afterRedo: edited };
    }

    // Rows of dark, mid and pale tiles: 3 found at 200, 6 at 230; each slider change takes a snapshot.
    await startKaraoke(page, { board: [gradedBoard()] });
    await page.locator('#grid-sensitivity').fill('200');
    await page.locator('#grid-sensitivity').fill('230');
    expect(await count()).toBe(6);

    await undoRedo('delete', count, async () => {
        await clickTile(page, 5);
        await deleteButton(page).click();
    });
    await undoRedo('move', async () => { const t = (await tiles())[0]; return [t.x, t.y]; }, async () => {
        await clickTile(page, 0);
        const c = await tileCentre(page, 0);
        await dragCanvas(page, c, { x: c.x + 60, y: c.y + 40 });
    });
    await undoRedo('resize', async () => { const t = (await tiles())[0]; return [t.width, t.height]; }, async () => {
        await clickTile(page, 0);
        const t = (await tiles())[0];
        const corner = { x: t.x + t.width, y: t.y + t.height };
        await dragCanvas(page, corner, { x: corner.x - 50, y: corner.y - 30 });
    });
    // Tile 0 is still the only tile selected, so the upload replaces its picture.
    await undoRedo('custom picture', async () => (await tiles())[0].custom, async () => {
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
        await expect.poll(async () => (await tiles())[0].custom).toBe(true);
    });
    await undoRedo('clear page', count, async () => {
        await page.locator('#btn-clear-page').click();
        await confirmModal(page).button('Clear tiles').click();
    });

    // Board mode: the first Add Tile is set-up, the second the edit under test.
    await startBoard(page);
    await page.locator('#btn-add-tile').click();
    await undoRedo('board-mode Add Tile', count, () => page.locator('#btn-add-tile').click());

    expect(got, 'after Undo, each reading from before the edit; after Redo, from after it').toEqual(want);
});

test.fail('Undo moves the sensitivity slider and its label back with the tiles it restores', {
    tag: ['@known-defect', '@KD39', '@C13'],
    annotation: {
        type: 'known-defect',
        description: 'Undo restores the detection threshold (gridConfig) and the tiles found with it, but the Define view\'s slider and its label keep the value from before the Undo: applyHistorySnapshot (index.tsx 8229) redraws only the canvas and the delete button there (8340-8343). A later Fill then detects at a value the slider does not show. Found in Release 0.',
    },
}, async ({ page }) => {
    // Rows of dark, mid and pale tiles: 3 found at 200 ("Low"), 6 at 230 ("Medium").
    await startKaraoke(page, { board: [gradedBoard()] });
    const slider = page.locator('#grid-sensitivity');
    const label = page.locator('#grid-sensitivity-val');
    await slider.fill('200');
    await slider.fill('230');
    await expect(label).toHaveText('Medium');
    await undoButton(page).click();
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(3);
    expect({ slider: await slider.inputValue(), label: await label.textContent() }).toEqual({ slider: '200', label: 'Low' });
});

// The owner's live check (18 December): a box the detection found, deleted before the reading order was set, as the first
// edit of an imported board. Undo stayed disabled.
test('deleting a detected box as the first edit of a new project can be undone, and redone', {
    tag: ['@KD38', '@KD40', '@C05'],
}, async ({ page }) => {
    await freshProject(page);
    const count = async () => (await hook(page, 'getPages'))[0].tiles.length;
    expect(await count()).toBe(16);
    await clickTile(page, 5);
    await deleteButton(page).click();
    expect(await count()).toBe(15);
    await expect(undoButton(page), 'Undo is there for the first edit').toBeEnabled();
    await undoButton(page).click();
    await expect.poll(count).toBe(16);
    await expect(undoButton(page), 'and nothing before the project began').toBeDisabled();
    await redoButton(page).click();
    await expect.poll(count).toBe(15);
});

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('the first edit after creating a project can be undone', {
    tag: ['@KD40', '@C13'],
}, async ({ page }) => {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, [0]);
    const undoEnabled = await undoButton(page).isEnabled();
    await page.keyboard.press('Control+z');
    await expect.poll(async () => ({ undoEnabled, steps: (await hook(page, 'getOrder')).steps.length }), { timeout: 2_000 })
        .toEqual({ undoEnabled: true, steps: 0 });
});

test.fail('one drag of the word-strip slider adds one undo snapshot', {
    tag: ['@known-defect', '@KD41', '@C13'],
    annotation: {
        type: 'known-defect',
        description: 'The word-strip slider takes a snapshot on every input event (setScaffoldWordBand, index.tsx 4451-4453, wired at 930), so one drag adds one snapshot per position it passes and can push the whole history out of the 50-snapshot stack. Plan: known defect.',
    },
}, async ({ page }) => {
    await untimedSync(page);
    await stagesSwitch(page).check();
    const band = page.locator('#scaffold-word-band');
    await expect(band).toBeVisible();
    await band.scrollIntoViewIfNeeded();
    const box = (await band.boundingBox())!;
    // The thumb's centre runs from 8 px inside one end of the track to 8 px inside the other.
    const xAt = (v: number) => box.x + 8 + ((box.width - 16) * (v - 15)) / 35;
    const y = box.y + box.height / 2;
    const before = (await undoInfo(page)).depth;
    await page.mouse.move(xAt(30), y);
    await page.mouse.down();
    await page.mouse.move(xAt(50), y, { steps: 10 });
    await page.mouse.move(xAt(15), y, { steps: 20 });
    await page.mouse.move(xAt(40), y, { steps: 10 });
    await page.mouse.up();
    expect((await hook(page, 'getStages')).config.wordBand, 'the drag moved the slider').toBeGreaterThan(0.35);
    expect((await undoInfo(page)).depth - before).toBe(1);
});

test.fail('Undo during a recording is unavailable, or stops the song', {
    tag: ['@known-defect', '@KD42', '@C13'],
    annotation: {
        type: 'known-defect',
        description: 'The Undo button stays enabled while a recording runs (Ctrl+Z is ignored then, index.tsx 1154). Pressing it restores the previous snapshot and reopens the Sync view, which ends the recording (setupSyncView, 4133) but does not pause the song. Plan: known defect.',
    },
}, async ({ page }) => {
    await freshProject(page, 'a4p-4x4', SONG30);
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    await finishOrder(page);
    await startRecording(page);
    if (await undoButton(page).isEnabled()) {
        await undoButton(page).click();
        await expect(redoButton(page)).toBeEnabled();
    }
    // The 30 s song is still far from its end, so a song that plays here has not been stopped.
    const after = { recording: (await hook(page, 'getUi')).isRecordingSync, playing: !(await syncAudio(page)).paused };
    expect([{ recording: true, playing: true }, { recording: false, playing: false }]).toContainEqual(after);
});

// ---- Row 14: the stepper -----------------------------------------------------

test('the stepper tells screen readers which step is the current one', {
    tag: ['@KD43', '@C14'],
}, async ({ page }) => {
    const current = () => page.locator('#progress-stepper [aria-current="step"]')
        .evaluateAll((steps) => steps.map((s) => s.getAttribute('data-step-view')));
    await openApp(page);
    await expect(page.locator('#progress-stepper .stepper-step.active')).toHaveAttribute('data-step-view', 'upload-view');
    const onUpload = await current();
    await openSaved(page, 'micro', { uploads: false });
    await expect(page.locator('#progress-stepper .stepper-step.active')).toHaveAttribute('data-step-view', 'result-view');
    expect({ onUpload, onResult: await current() }).toEqual({ onUpload: ['upload-view'], onResult: ['result-view'] });
});

// ---- Row 15: the settings buttons --------------------------------------------

/** Whether the preview frames at two times are pixel for pixel the same. */
async function sameFrames(page: import('@playwright/test').Page, a: number, b: number): Promise<boolean> {
    return (await hook(page, 'frameAtSize', a, 360)) === (await hook(page, 'frameAtSize', b, 360));
}

test('the Motion button stills the beat pulse on the canvas, as the computer\'s reduced-motion setting does', {
    tag: ['@KD44', '@C15'],
}, async ({ page }) => {
    await openSaved(page, 'micro');
    await page.locator('#style-beat-pulse').check();
    // Tile 1 starts at 1.0 s; the pulse runs for its first 0.15 s.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await sameFrames(page, 1.02, 1.1), 'still with the computer\'s setting').toBe(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('#btn-toggle-reduced-motion').click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    expect(await sameFrames(page, 1.02, 1.1), 'still with the Motion button').toBe(true);
});

test('with the Motion button on, the pan buttons scroll at once', {
    tag: ['@KD44', '@C15'],
}, async ({ page }) => {
    await freshProject(page);
    const container = page.locator('#define-canvas-container');
    expect(await container.evaluate((el) => el.scrollHeight - el.clientHeight), 'room to scroll').toBeGreaterThan(100);
    await page.locator('#btn-toggle-reduced-motion').click();
    const firstScroll = await container.evaluateHandle((el) => ({
        top: new Promise<number>((resolve) => el.addEventListener('scroll', () => resolve(el.scrollTop), { once: true })),
    }));
    await page.locator('#btn-pan-down').click();
    expect(await firstScroll.evaluate((h) => h.top), 'the first scroll step lands on the new position').toBe(100);
});

test('the Motion setting is remembered after a reload', {
    tag: ['@KD45', '@C15'],
}, async ({ page }) => {
    await openApp(page);
    await page.locator('#btn-toggle-reduced-motion').click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    await page.reload();
    await appReloaded(page);
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/, { timeout: 2_000 });
});

test('the Motion button reports its state to screen readers', {
    tag: ['@KD46', '@C15'],
}, async ({ page }) => {
    await openApp(page);
    const button = page.locator('#btn-toggle-reduced-motion');
    const off = await button.getAttribute('aria-pressed');
    await button.click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    const on = await button.getAttribute('aria-pressed');
    expect({ off, on }).toEqual({ off: 'false', on: 'true' });
});

// KD47 (the Contrast choice is not remembered) and KD48 (the Contrast and theme buttons do not report their
// state) are retired: those two buttons were removed on 2026-12-14 (CHANGELOG), so there is nothing left to
// remember or to announce. The Motion button's own defects, KD45 and KD46, are above.

test('at phone width, the Motion button still shows only its icon after a click', {
    tag: ['@KD49', '@C15'],
}, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    const motion = page.locator('#btn-toggle-reduced-motion');
    // The words the button shows (innerText leaves out hidden text).
    const words = async () => (await motion.innerText()).replace(/[^A-Za-z]/g, '');
    expect(await words(), 'icon only before a click').toBe('');
    await motion.click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    expect(await words()).toBe('');
});

// ---- Row 16: keyboard --------------------------------------------------------

test.fail('Enter and Space on a focused button in the Sync view press that button', {
    tag: ['@known-defect', '@KD18', '@C16'],
    annotation: {
        type: 'known-defect',
        description: 'In the Sync view the window keydown handler takes Enter and Space for tapping whatever has the focus (index.tsx 1148-1152; it only skips text fields), and cancels them, so a focused button is never pressed: here the zoom buttons do nothing and a new recording starts that clears every timing. Found in Release 0.',
    },
}, async ({ page }) => {
    await timedProject(page);
    const zoom = async () => (await hook(page, 'getUi')).timelineZoom;
    const z = await zoom();
    await page.locator('#btn-sync-zoom-in').focus();
    await page.keyboard.press('Enter');
    await settleSync(page);
    const enter = { zoom: await zoom(), ...(await syncState(page)) };
    await page.locator('#btn-sync-zoom-out').focus();
    await page.keyboard.press('Space');
    await settleSync(page);
    const space = { zoom: await zoom(), ...(await syncState(page)) };
    expect({ enter, space }).toEqual({
        enter: { zoom: z + 20, recording: false, timings: SONG8_TIMINGS },
        space: { zoom: z, recording: false, timings: SONG8_TIMINGS },
    });
});

test.fail('Ctrl+Z undoes a sensitivity change while the slider still has the focus', {
    tag: ['@known-defect', '@KD50', '@C16'],
    annotation: {
        type: 'known-defect',
        description: 'The window keydown handler returns whenever an <input> has the focus (index.tsx 1134-1138), though its comment says this is for typing in a text field. A slider or checkbox keeps the focus after it is used, so Ctrl+Z, Ctrl+Y and Delete then do nothing until something else is clicked. Found in Release 0.',
    },
}, async ({ page }) => {
    // Rows of dark, mid and pale tiles: 3 found at 200, 6 at 230.
    await startKaraoke(page, { board: [gradedBoard()] });
    const slider = page.locator('#grid-sensitivity');
    const tiles = async () => (await hook(page, 'getPages'))[0].tiles.length;
    await slider.fill('200');
    await slider.fill('230');
    expect(await tiles()).toBe(6);
    await expect(slider).toBeFocused();
    await page.keyboard.press('Control+z');
    await expect.poll(tiles, { timeout: 2_000 }).toBe(3);
});

test.fail('the sync-issues warning takes the focus and closes on Escape, like the other confirmations', {
    tag: ['@known-defect', '@KD51', '@C16'],
    annotation: {
        type: 'known-defect',
        description: 'confirmExport (index.tsx 7699-7775) builds its warning without the keyboard handling showConfirm has (7817-7856): the focus stays on the Save or export button behind it, so Enter opens a second warning on top of the first, and Escape does nothing. Found in Release 0.',
    },
}, async ({ page }) => {
    await untimedSync(page);
    await page.locator('#btn-finish-sync').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
    const warnings = page.locator('body > .warning-modal-overlay');
    await saveButton(page).click();
    await expect(warnings).toHaveCount(1);
    await expect(warnings.locator('.warning-modal-title')).toHaveText('⚠️ Export Warning: Sync Issues Detected');
    const focusInside = await page.evaluate(() => !!document.activeElement?.closest('.warning-modal-overlay'));
    await page.keyboard.press('Escape');
    await expect.poll(async () => ({ focusInside, open: await warnings.count() }), { timeout: 2_000 })
        .toEqual({ focusInside: true, open: 0 });
});
