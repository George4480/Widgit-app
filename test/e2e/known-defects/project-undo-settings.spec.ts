// Known defects in rows 12-16 (save and load, undo and redo, the stepper, the
// settings buttons and the keyboard), as expected-fail tests. Each drives the app through
// the UI and then asserts the correct behaviour, so it fails today because of the
// defect and passes once the defect is fixed. The steps before each final
// assertion are covered by normal tests in ../characterisation/c12-c16.

import fs from 'node:fs';
import { test, expect } from '../support/test';
import { hook, openApp, undoInfo } from '../support/app';
import { boardFiles, fixtureFile } from '../support/fixtures';
import { settle } from '../migration/helpers';
import {
    SONG8_TIMINGS, UNTIMED4, confirmModal, finishOrder, freshProject, openOrder, settleSync, startRecording, stagesSwitch,
    syncAudio, syncState, tapTiles, timedProject, timings, untimedSync,
} from '../characterisation/c06-09-helpers';
import {
    clickTile, deleteButton, dragCanvas, gradedBoard, startBoard, startKaraoke, tileCentre,
} from '../characterisation/upload-define-helpers';
import {
    appReloaded, boardTileColours, defineTileColours, meanDifference, openSaved, redoButton, saveButton, spread,
    stepButton, undoButton,
} from '../characterisation/c12-16-helpers';

const SONG30 = 'audio/song30-full-44k.wav';

// ---- Row 12: save and load ---------------------------------------------------

test.fail('a project reopened with its board uploaded first shows the board\'s pictures', {
    tag: ['@known-defect', '@KD36', '@C12'],
    annotation: {
        type: 'known-defect',
        description: 'A loaded project shows grey placeholder pages instead of the board, even with the board uploaded first: handleProjectLoadFile draws a grey placeholder for every page (index.tsx 7981-7999) and never reads the uploaded board, so every tile picture, the Order and nav thumbnails and the video show grey. Plan: known defect.',
    },
}, async ({ page }) => {
    const board = await boardTileColours(page, 0);
    expect(spread(board), 'tile 1 of the board has a picture').toBeGreaterThan(100);
    await openSaved(page, 'basic');
    await stepButton(page, 'define-symbols-view').click();
    await settle(page);
    await expect.poll(async () => meanDifference(await defineTileColours(page, 0), board), { timeout: 2_000 }).toBeLessThan(3);
});

test.fail('dropping the board on a reopened project\'s Define view brings its pictures back', {
    tag: ['@known-defect', '@KD36', '@C12'],
    annotation: {
        type: 'known-defect',
        description: 'The load message (index.tsx 8090) and the placeholder pages (7993-7994) say that dropping the board on the creator area restores the pictures, but only the Upload view\'s drop zone takes a drop (index.tsx 679), and that view cannot be reopened. A board dropped on the Define view is ignored. Plan: known defect.',
    },
}, async ({ page }) => {
    const board = await boardTileColours(page, 0);
    await openSaved(page, 'basic', { uploads: false });
    await stepButton(page, 'define-symbols-view').click();
    await settle(page);
    // A file drop as the browser delivers it: dragenter, dragover, drop.
    const pdf = fs.readFileSync(boardFiles('a4p-4x4')[0]).toString('base64');
    const files = await page.evaluateHandle((b64) => {
        const t = new DataTransfer();
        t.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'a4p-4x4.pdf', { type: 'application/pdf' }));
        return t;
    }, pdf);
    for (const type of ['dragenter', 'dragover', 'drop']) await page.locator('#define-canvas').dispatchEvent(type, { dataTransfer: files });
    await expect.poll(async () => meanDifference(await defineTileColours(page, 0), board), { timeout: 5_000 }).toBeLessThan(3);
});

test.fail('Save is enabled as soon as a karaoke project has been created', {
    tag: ['@known-defect', '@KD01', '@C12'],
    annotation: {
        type: 'known-defect',
        description: 'After Start Project the Save button stays disabled until the first edit that takes an undo snapshot (usually the first Order tap). Only updateUndoRedoUI (index.tsx 8203) enables it, and startProject (1577) takes no snapshot. Board mode has the same defect (known-defects/upload-define.spec.ts). Found in Release 0.',
    },
}, async ({ page }) => {
    await freshProject(page);
    expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(16);
    await expect(saveButton(page)).toBeEnabled({ timeout: 2_000 });
});

test.describe('a project loaded without its song', () => {
    // Pause rejects the play() that Play started on the empty player: an
    // uncaught AbortError ("The play() request was interrupted by a call to pause()").
    test.use({ allowPageErrors: true });

    test.fail('Play and Pause on the Result view raise no error', {
        tag: ['@known-defect', '@KD37', '@C12'],
        annotation: {
            type: 'known-defect',
            description: 'With no song uploaded before the load, Play (playPreview, index.tsx 6007) calls play() on a player with no source: the preview says it is playing but nothing moves, and Pause (pausePreview, 6013) then rejects that play() with an uncaught AbortError. Found in Release 0.',
        },
    }, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await openSaved(page, 'micro', { uploads: false });
        for (const id of ['#btn-play-preview', '#btn-pause-preview']) {
            const button = page.locator(id);
            if (await button.isEnabled()) await button.click();
        }
        // The rejection is reported from a later task; let one go by.
        await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
        expect(errors).toEqual([]);
    });
});

// ---- Row 13: undo and redo ---------------------------------------------------

test.fail('one Undo after recording puts back the timings from before the recording, and Redo brings the recording back', {
    tag: ['@known-defect', '@KD38', '@C13'],
    annotation: {
        type: 'known-defect',
        description: 'Recording timings takes no undo snapshot, and Undo restores the snapshot before the newest one (historyUndo, index.tsx 8211-8219). So one Undo after a recording drops the recording and also the last order tap, and Redo brings the tap back but not the recording. Plan: known defect.',
    },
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

test.fail('after Finish, one Undo in the Sync view keeps the tile list', {
    tag: ['@known-defect', '@KD38', '@C13'],
    annotation: {
        type: 'known-defect',
        description: 'Finish (finishOrderingSymbols, index.tsx 4113) builds the tile list the Sync view works on without taking a snapshot, so an Undo of the first edit made in Sync applies the last snapshot from the Order view, taken while that list was still empty: Sync is left with no tiles. Another case of the plan\'s known defect (an edit that took no snapshot is lost with the edit before it).',
    },
}, async ({ page }) => {
    await untimedSync(page);
    expect(await hook(page, 'getTimings')).toHaveLength(4);
    await stagesSwitch(page).check();
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    expect({ stages: (await hook(page, 'getStages')).config.enabled, tiles: (await hook(page, 'getTimings')).length })
        .toEqual({ stages: false, tiles: 4 });
});

test.fail('one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back', {
    tag: ['@known-defect', '@KD38', '@C05'],
    annotation: {
        type: 'known-defect',
        description: 'Define-view edits take no undo snapshot: Delete (deleteSelectedSymbols, index.tsx 2929), Clear '
            + '(clearCurrentPageSymbols, 2916), moves and resizes (handleDefineCanvasMove, 3215), custom pictures '
            + '(handleSymbolUpload, 2798) and Add Tile (addEmptyTile, 1486). historyUndo (8211-8219) applies the '
            + 'snapshot under the newest, so one Undo drops the edit and the one before it, and Redo brings back only '
            + 'the one before; in board mode, where no tool takes a snapshot, Undo stays disabled. Plan: known defect.',
    },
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

    // Board mode starts with no snapshot. The first Add Tile is set-up, so the result does not
    // depend on whether the first edit after creating a project can be undone (a separate defect).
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

test.fail('the first edit after creating a project can be undone', {
    tag: ['@known-defect', '@KD40', '@C13'],
    annotation: {
        type: 'known-defect',
        description: 'Start Project leaves the undo history empty (startProject, index.tsx 1577, takes no snapshot), so the first edit\'s snapshot is the oldest one and Undo stays disabled (updateUndoRedoUI, 8203; historyUndo needs two snapshots, 8212). Plan: known defect.',
    },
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

test.fail('the stepper tells screen readers which step is the current one', {
    tag: ['@known-defect', '@KD43', '@C14'],
    annotation: {
        type: 'known-defect',
        description: 'The current step is marked only by its "active" class and colours (index.html 2005; updateStepper, index.tsx 2781-2790) and is disabled like the steps after it, so a screen reader cannot tell it from the steps still to come: no step has aria-current. Found in Release 0.',
    },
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

test.fail('the Motion button stills the beat pulse on the canvas, as the computer\'s reduced-motion setting does', {
    tag: ['@known-defect', '@KD44', '@C15'],
    annotation: {
        type: 'known-defect',
        description: 'The Motion button only toggles the reduced-motion class, which reaches CSS (index.tsx 633-637); the canvas asks the computer\'s setting alone (matchMedia, index.tsx 6213 and 6510), so the conveyor\'s beat pulse (6225) and the phrase line\'s slide still animate. Plan: known defect.',
    },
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

test.fail('with the Motion button on, the pan buttons scroll at once', {
    tag: ['@known-defect', '@KD44', '@C15'],
    annotation: {
        type: 'known-defect',
        description: 'The pan buttons ask for smooth scrolling in script (scrollBy with behavior "smooth", index.tsx 820-821 and 864-865; the nav strip\'s scrollIntoView at 4271), which the reduced-motion CSS rule (scroll-behavior: auto) cannot override. Plan: known defect.',
    },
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

test.fail('the Motion setting is remembered after a reload', {
    tag: ['@known-defect', '@KD45', '@C15'],
    annotation: {
        type: 'known-defect',
        description: 'The Motion button\'s choice is kept only as a class on <body> (index.tsx 633-637), so a reload brings the animations back; the theme, by contrast, is saved in localStorage and applied before the first paint. Plan: known defect.',
    },
}, async ({ page }) => {
    await openApp(page);
    await page.locator('#btn-toggle-reduced-motion').click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    await page.reload();
    await appReloaded(page);
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/, { timeout: 2_000 });
});

test.fail('the Motion button reports its state to screen readers', {
    tag: ['@known-defect', '@KD46', '@C15'],
    annotation: {
        type: 'known-defect',
        description: 'The Motion button has no aria-pressed: screen readers hear only its fixed label "Toggle Reduced Motion Mode", while the visible text switches between "Motion" and "Normal" (index.tsx 633-637; index.html 1998). Plan: known defect.',
    },
}, async ({ page }) => {
    await openApp(page);
    const button = page.locator('#btn-toggle-reduced-motion');
    const off = await button.getAttribute('aria-pressed');
    await button.click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    const on = await button.getAttribute('aria-pressed');
    expect({ off, on }).toEqual({ off: 'false', on: 'true' });
});

test.fail('the Contrast setting is remembered after a reload', {
    tag: ['@known-defect', '@KD47', '@C15'],
    annotation: {
        type: 'known-defect',
        description: 'Like the Motion button\'s, the Contrast button\'s choice is kept only as a class on <body> (index.tsx 627-631), so a reload drops high contrast; only the theme is saved (localStorage, 604-625). Found in Release 0 (the same defect as the Motion button\'s, which the plan lists).',
    },
}, async ({ page }) => {
    await openApp(page);
    await page.locator('#btn-toggle-high-contrast').click();
    await expect(page.locator('body')).toHaveClass(/\bhigh-contrast\b/);
    await page.reload();
    await appReloaded(page);
    await expect(page.locator('body')).toHaveClass(/\bhigh-contrast\b/, { timeout: 2_000 });
});

test.fail('the Contrast and theme buttons report their state to screen readers', {
    tag: ['@known-defect', '@KD48', '@C15'],
    annotation: {
        type: 'known-defect',
        description: 'Like the Motion button, the Contrast and theme buttons have no aria-pressed: screen readers hear only their fixed labels ("Toggle High Contrast Mode", "Toggle dark mode"; index.html 1996-1997), whatever the state (index.tsx 604-631). Found in Release 0 (the same defect as the Motion button\'s, which the plan lists).',
    },
}, async ({ page }) => {
    await openApp(page);
    const contrast = page.locator('#btn-toggle-high-contrast');
    const theme = page.locator('#btn-toggle-theme');
    const off = { contrast: await contrast.getAttribute('aria-pressed'), theme: await theme.getAttribute('aria-pressed') };
    await contrast.click();
    await theme.click();
    await expect(page.locator('body')).toHaveClass(/\bhigh-contrast\b/);
    await expect(page.locator('html')).toHaveClass(/\bdark-mode\b/);
    const on = { contrast: await contrast.getAttribute('aria-pressed'), theme: await theme.getAttribute('aria-pressed') };
    expect({ off, on }).toEqual({ off: { contrast: 'false', theme: 'false' }, on: { contrast: 'true', theme: 'true' } });
});

test.fail('at phone width, the Contrast and Motion buttons still show only their icons after a click', {
    tag: ['@known-defect', '@KD49', '@C15'],
    annotation: {
        type: 'known-defect',
        description: 'At 600 px wide or less the global bar hides the buttons\' words and shows their icons only (index.html 1945-1950). The Contrast and Motion handlers set textContent (index.tsx 627-637), which drops the .ctl-label span, so after one click these two buttons show their words for good; the theme button keeps the span (610-616). Found in Release 0.',
    },
}, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    const contrast = page.locator('#btn-toggle-high-contrast');
    const motion = page.locator('#btn-toggle-reduced-motion');
    // The words each button shows (innerText leaves out hidden text).
    const words = async () => ({
        contrast: (await contrast.innerText()).replace(/[^A-Za-z]/g, ''),
        motion: (await motion.innerText()).replace(/[^A-Za-z]/g, ''),
    });
    expect(await words(), 'icons only before a click').toEqual({ contrast: '', motion: '' });
    await contrast.click();
    await motion.click();
    await expect(page.locator('body')).toHaveClass(/\bhigh-contrast\b/);
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    expect(await words()).toEqual({ contrast: '', motion: '' });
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
