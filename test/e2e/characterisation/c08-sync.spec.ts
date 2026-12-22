// Row 8: the Sync view. Tap recording (N + 2 presses for N tiles, each press
// storing the song's clock minus a reaction allowance of 0.15 s x speed), the
// playback speeds, fine-tuning a tile's start with the nudge buttons, the arrow
// keys and drags on the timeline, the timeline zoom, tile selection, the
// warning badges on the nav strip, and Reset Recording.
//
// Exact taps pause the song and set its clock before each press, so nothing
// depends on real-time playback (see recordTaps in support/project.ts).

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook } from '../support/app';
import {
    confirmModal, expectTimingsNear, finishOrder, navItems, orderReady, recordTaps, SONG8_TAPS, SONG8_TIMINGS,
    startRecording, stripButton, stripItems, syncAudio, syncReady, tapAt, timedProject, timelineDrag, timings,
    UNTIMED4, untimedSync, waitForView,
} from './c06-09-helpers';

const BASE = SONG8_TIMINGS;
const UNTIMED = UNTIMED4;
const NUDGES = ['#btn-tl-nudge-l-back', '#btn-tl-nudge-s-back', '#btn-tl-nudge-s-fwd', '#btn-tl-nudge-l-fwd'];

/** Where the recording cue's box starts, down the window. */
const cueTopOf = (page: Page) => page.locator('#sync-visual-cue').evaluate((el) => el.getBoundingClientRect().top);

test.describe('@C08 Sync: tap recording', () => {
    test('exact taps: N + 2 presses record N tiles, with the button and progress texts at each press', async ({ page }) => {
        await untimedSync(page);
        const button = page.locator('#record-tap-button');
        const progress = page.locator('#sync-progress-text');

        // Record mode: the cue is shown, the timeline and the nav strip are not.
        await expect(page.locator('#sync-visual-cue')).toBeVisible();
        await expect(page.locator('#sync-fine-tuning')).toBeHidden();
        await expect(page.locator('#symbol-nav-strip')).toBeHidden();
        await expect(button).toHaveText('START RECORDING (TAP)');
        // The cue's two boxes say just Now and Next, and the line over them nothing until the first tile (it said
        // "INTRO (Wait...)"), though it keeps its height: the cue doesn't move when the count comes in.
        await expect(page.locator('#sync-visual-cue .cue-label')).toHaveText(['Now', 'Next']);
        await expect(page.locator('#sync-img-current')).toHaveAttribute('alt', 'Now');
        await expect(page.locator('#sync-img-next')).toHaveAttribute('alt', 'Next');
        await expect(progress).toBeEmpty();
        const cueTop = await cueTopOf(page);
        expect(await hook(page, 'getUi')).toMatchObject({ isRecordingSync: false, currentSyncIndex: -1, selectedSyncIndex: -1 });
        expect(await timings(page)).toEqual(UNTIMED);

        // Press 1 plays the song from the start.
        await startRecording(page);
        expect(await hook(page, 'getUi')).toMatchObject({ isRecordingSync: true, currentSyncIndex: -1 });
        await expect(button).toHaveText('TAP TO START FIRST SYMBOL');
        await expect(button).toHaveClass(/\brecording\b/);
        await expect(progress).toBeEmpty();

        // Press 2 (Space here) starts tile 1 at the clock minus 0.15 s.
        await tapAt(page, 1.15, 'Space');
        expect(await timings(page)).toEqual([[1, 0], [0, 0], [0, 0], [0, 0]]);
        expect((await hook(page, 'getUi')).currentSyncIndex).toBe(0);
        await expect(button).toHaveText('TAP TO PLACE NEXT');
        await expect(progress).toHaveText('Symbol 1 / 4');
        expect(await cueTopOf(page)).toBe(cueTop);
        // Press 3 (Enter here) ends tile 1 and starts tile 2 at the same time.
        await tapAt(page, 2.65, 'Enter');
        expect(await timings(page)).toEqual([[1, 2.5], [2.5, 0], [0, 0], [0, 0]]);
        await expect(progress).toHaveText('Symbol 2 / 4');
        await tapAt(page, 4.15);
        await tapAt(page, 5.65);
        await expect(progress).toHaveText('Symbol 4 / 4');
        expect((await hook(page, 'getUi')).isRecordingSync).toBe(true);

        // Press 6 ends tile 4 and the recording.
        await tapAt(page, 7.15);
        expect(await timings(page)).toEqual(BASE);
        expect(await hook(page, 'getUi')).toMatchObject({ isRecordingSync: false, currentSyncIndex: 4, selectedSyncIndex: 0 });
        expect((await syncAudio(page)).paused).toBe(true);
        await expect(progress).toHaveText('Finished');
        await expect(button).toHaveText('RE-RECORD SYNC');
        await expect(button).not.toHaveClass(/\brecording\b/);
        // Fine-tune mode, with tile 1 selected.
        await expect(page.locator('#sync-visual-cue')).toBeHidden();
        await expect(page.locator('#sync-fine-tuning')).toBeVisible();
        await expect(navItems(page)).toHaveCount(4);
        await expect(page.locator('#symbol-nav-strip')).toBeVisible();
        expect(await navItems(page).locator('.number-badge').allTextContents()).toEqual(['1', '2', '3', '4']);
        await expect(page.locator('#symbol-nav-strip').locator('.warn-badge, .gap-badge')).toHaveCount(0);
        await expect(navItems(page).nth(0)).toHaveClass(/\bactive\b/);
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 1 @ 1.00s');
        // Known defect, see known-defects/order-sync-stages.spec.ts: "a press after a finished recording asks before wiping the timings".
    });

    test('speeds 0.5, 0.75 and 1: the song plays at that rate, and a tap stores the clock minus 0.15 s × speed', async ({ page }) => {
        await untimedSync(page);
        const speed = (s: string) => page.locator(`#sync-speed-panel .speed-group button[data-speed="${s}"]`);
        await expect(page.locator('#sync-speed-panel .speed-group button')).toHaveText(['0.5×', '0.75×', '1×']);
        await expect(speed('1')).toHaveClass(/\bactive\b/);
        expect((await hook(page, 'getUi')).syncPlaybackRate).toBe(1);

        const clocks = [2, 3, 4, 5, 6];
        const recordAt = async (at: number[]) => {
            await startRecording(page);
            for (const c of at) await tapAt(page, c);
            expect((await hook(page, 'getUi')).isRecordingSync).toBe(false);
        };
        // Each later recording starts after Reset Recording, not by pressing over the old one.
        const reset = async () => {
            await page.locator('#reset-sync-button').click();
            await confirmModal(page).button('Reset recording').click();
            expect(await timings(page)).toEqual(UNTIMED);
        };

        await speed('0.5').click();
        await expect(speed('0.5')).toHaveClass(/\bactive\b/);
        await expect(speed('1')).not.toHaveClass(/\bactive\b/);
        expect((await hook(page, 'getUi')).syncPlaybackRate).toBe(0.5);
        expect((await syncAudio(page)).rate).toBe(0.5);
        await recordAt(clocks);
        expect((await syncAudio(page)).rate).toBe(0.5);
        // At 0.5 a tap stores currentTime - 0.15 x 0.5 = currentTime - 0.075 s.
        expect(await timings(page)).toEqual([[1.925, 2.925], [2.925, 3.925], [3.925, 4.925], [4.925, 5.925]]);

        await speed('0.75').click();
        expect((await syncAudio(page)).rate).toBe(0.75);
        await reset();
        await recordAt(clocks);
        // currentTime - 0.1125 s.
        expect(await timings(page)).toEqual([[1.8875, 2.8875], [2.8875, 3.8875], [3.8875, 4.8875], [4.8875, 5.8875]]);

        await speed('1').click();
        expect((await syncAudio(page)).rate).toBe(1);
        await reset();
        await recordAt(clocks);
        expect(await timings(page)).toEqual([[1.85, 2.85], [2.85, 3.85], [3.85, 4.85], [4.85, 5.85]]);

        // A tap less than the allowance into the song stores 0.
        await reset();
        await recordAt([0.1, 3, 4, 5, 6]);
        expect(await timings(page)).toEqual([[0, 2.85], [2.85, 3.85], [3.85, 4.85], [4.85, 5.85]]);
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 1 @ 0.00s');
        // Known defect, see known-defects/order-sync-stages.spec.ts: "with every tile timed and tile 1 at 0 s, the record button does not say START RECORDING".

        // The Result preview always plays at speed 1; Sync puts the chosen speed back.
        await speed('0.5').click();
        await page.locator('#btn-finish-sync').click();
        await waitForView(page, 'result-view');
        expect((await syncAudio(page)).rate).toBe(1);
        await expect(page.locator('#round-pick-strip .trigger-tile')).toHaveCount(4);
        await page.locator('#back-to-sync-from-result').click();
        await syncReady(page);
        expect((await syncAudio(page)).rate).toBe(0.5);
        expect((await hook(page, 'getUi')).syncPlaybackRate).toBe(0.5);
        await expect(speed('0.5')).toHaveClass(/\bactive\b/);
    });

    // The song paused before its play() settles, as a tap at a set clock (tapAt) or leaving the view pauses it: play()'s
    // promise is then rejected (AbortError), which is not a failure. Left unhandled, it was an uncaught error in the
    // page, which fails any test (support/test.ts); CI met it in KD42's test in project-undo-settings.spec.ts.
    test('the song paused before it starts playing is not an error: the recording runs on and takes its taps', async ({ page }) => {
        await untimedSync(page);
        // Press 1 and the pause in one task, so the pause always comes first.
        const pending = await page.evaluate(() => {
            const audio = document.getElementById('sync-audio-player') as HTMLAudioElement;
            (document.getElementById('record-tap-button') as HTMLButtonElement).click();
            const notYetPlaying = audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
            audio.pause();
            return notYetPlaying;
        });
        expect(pending, 'play() had not settled when the song was paused').toBe(true);
        expect((await hook(page, 'getUi')).isRecordingSync).toBe(true);
        for (const clock of [1.15, 2.65, 4.15, 5.65, 7.15]) await tapAt(page, clock);
        expect(await timings(page)).toEqual(BASE);
        expect((await hook(page, 'getUi')).isRecordingSync).toBe(false);
    });
});

test.describe('@C08 Sync: fine-tuning', () => {
    test('nudges move the selected tile\'s start and the previous tile\'s end: the ±0.01 s and ±0.5 s buttons and the arrow keys', async ({ page }) => {
        await timedProject(page);
        const info = page.locator('#tl-selected-info');
        await expect(page.locator('#sync-fine-tuning .timeline-toolbar button')).toHaveText(['', '-0.5s', '-0.01s', '+0.01s', '+0.5s', '']);
        await page.keyboard.press('ArrowDown');
        await expect(info).toHaveText('Tile 2 @ 2.50s');

        // Only tile 2's start and tile 1's end move.
        await page.locator('#btn-tl-nudge-s-fwd').click();
        expect(await timings(page)).toEqual([[1, 2.51], [2.51, 4], [4, 5.5], [5.5, 7]]);
        await expect(info).toHaveText('Tile 2 @ 2.51s');
        await page.locator('#btn-tl-nudge-l-fwd').click();
        expect(await timings(page)).toEqual([[1, 3.01], [3.01, 4], [4, 5.5], [5.5, 7]]);
        await page.locator('#btn-tl-nudge-l-back').click();
        await page.locator('#btn-tl-nudge-s-back').click();
        expect(await timings(page)).toEqual(BASE);
        await expect(info).toHaveText('Tile 2 @ 2.50s');

        // → and ← nudge by 0.01 s; with Shift by 0.5 s.
        await page.keyboard.press('ArrowRight');
        expect(await timings(page)).toEqual([[1, 2.51], [2.51, 4], [4, 5.5], [5.5, 7]]);
        await page.keyboard.press('Shift+ArrowRight');
        expect(await timings(page)).toEqual([[1, 3.01], [3.01, 4], [4, 5.5], [5.5, 7]]);
        await page.keyboard.press('Shift+ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        expect(await timings(page)).toEqual(BASE);

        // A start stops 0.01 s after the previous tile's start.
        for (let i = 0; i < 4; i++) await page.locator('#btn-tl-nudge-l-back').click();
        expect(await timings(page)).toEqual([[1, 1.01], [1.01, 4], [4, 5.5], [5.5, 7]]);
        await expect(info).toHaveText('Tile 2 @ 1.01s');

        // Tile 1's start stops at 0.
        await page.keyboard.press('ArrowUp');
        for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
        expect(await timings(page)).toEqual([[0, 1.01], [1.01, 4], [4, 5.5], [5.5, 7]]);
        await expect(info).toHaveText('Tile 1 @ 0.00s');
    });

    test('selecting a tile: ⬅ ➡, ↑ ↓, the nav strip and the timeline; #tl-selected-info and the direction field follow', async ({ page }) => {
        await timedProject(page);
        // Opened again with timings, Sync starts in fine-tune mode with nothing selected.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await finishOrder(page);
        const info = page.locator('#tl-selected-info');
        const direction = page.locator('#input-sync-direction');
        await expect(page.locator('#sync-fine-tuning')).toBeVisible();
        // The line over the timeline says nothing, as before a recording (it said "INTRO (Wait...)").
        await expect(page.locator('#sync-progress-text')).toBeEmpty();
        await expect(info).toHaveText('Select a Tile');
        for (const id of NUDGES) await expect(page.locator(id)).toBeDisabled();
        await expect(page.locator('#sync-symbol-properties')).toBeHidden();
        expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(-1);

        // With nothing selected, ← selects tile 1 instead of nudging.
        await page.keyboard.press('ArrowLeft');
        await expect(info).toHaveText('Tile 1 @ 1.00s');
        expect(await timings(page)).toEqual(BASE);
        for (const id of NUDGES) await expect(page.locator(id)).toBeEnabled();
        await expect(page.locator('#sync-symbol-properties')).toBeVisible();
        await expect(direction).toHaveValue('');

        // ⬅ ➡ and ↑ ↓ step through the tiles and stop at the ends.
        await page.locator('#btn-tl-prev').click();
        await expect(info).toHaveText('Tile 1 @ 1.00s');
        await page.locator('#btn-tl-next').click();
        await expect(info).toHaveText('Tile 2 @ 2.50s');
        for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
        await expect(info).toHaveText('Tile 4 @ 5.50s');
        await page.locator('#btn-tl-next').click();
        await expect(info).toHaveText('Tile 4 @ 5.50s');
        await page.keyboard.press('ArrowUp');
        await expect(info).toHaveText('Tile 3 @ 4.00s');
        await expect(page.locator('#symbol-nav-strip .nav-symbol-item.active')).toHaveCount(1);
        await expect(navItems(page).nth(2)).toHaveClass(/\bactive\b/);
        // The selection's start is put in the middle of the timeline (not before 0).
        const width = await page.locator('#sync-timeline-container').evaluate((el) => el.clientWidth);
        expect((await hook(page, 'getUi')).syncScrollX).toBeCloseTo(Math.max(0, 4 - width / 100 / 2), 6);

        // The direction field edits the selected tile's direction.
        await direction.fill('Loud');
        expect((await hook(page, 'getTimings'))[2].direction).toBe('Loud');

        // A click on a nav-strip tile selects it, and the field shows its direction.
        await navItems(page).nth(0).click();
        await expect(info).toHaveText('Tile 1 @ 1.00s');
        await expect(direction).toHaveValue('');
        await navItems(page).nth(2).click();
        await expect(direction).toHaveValue('Loud');

        // A click inside a tile's bar on the timeline selects it, without scrolling.
        const ui = await hook(page, 'getUi');
        await page.locator('#sync-timeline-canvas').click({ position: { x: (6.2 - ui.syncScrollX) * ui.timelineZoom, y: 125 } });
        await expect(info).toHaveText('Tile 4 @ 5.50s');
        expect((await hook(page, 'getUi')).syncScrollX).toBe(ui.syncScrollX);
        expect(await timings(page)).toEqual(BASE);
    });

    test('dragging on the timeline: a tile\'s start edge moves it and the previous tile\'s end; the background pans', async ({ page }) => {
        await timedProject(page);
        expect(await hook(page, 'getUi')).toMatchObject({ timelineZoom: 100, syncScrollX: 0 });
        const tolerance = 0.011;   // one pixel at 100 px per second

        // Grab tile 3 just after its start (4.0 s) and drop it at 3.5 s.
        await timelineDrag(page, 4.05, 3.5);
        await expectTimingsNear(page, [[1, 2.5], [2.5, 3.5], [3.5, 5.5], [5.5, 7]], tolerance);
        expect(await hook(page, 'getUi')).toMatchObject({ selectedSyncIndex: 2, isDragging: false, dragAction: 'none' });
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 3 @ 3.50s');
        // And later again, still before its own end.
        await timelineDrag(page, 3.6, 4.2);
        await expectTimingsNear(page, [[1, 2.5], [2.5, 4.2], [4.2, 5.5], [5.5, 7]], tolerance);
        const dragged = await hook(page, 'getTimings');

        // Away from every tile, a drag pans: 100 px to the left shows 1 s later.
        await timelineDrag(page, 0.3, -0.7);
        expect((await hook(page, 'getUi')).syncScrollX).toBeCloseTo(1, 2);
        expect(await hook(page, 'getTimings')).toEqual(dragged);
        // Panning back stops at the start of the song.
        await timelineDrag(page, 8, 11);
        expect((await hook(page, 'getUi')).syncScrollX).toBe(0);
        expect(await hook(page, 'getUi')).toMatchObject({ isDragging: false, dragAction: 'none' });
        expect(await hook(page, 'getTimings')).toEqual(dragged);
    });

    test('timeline zoom: ± in steps of 20 px per second, never below 20, kept when Sync is opened again', async ({ page }) => {
        await timedProject(page);
        const zoom = async () => (await hook(page, 'getUi')).timelineZoom;
        expect(await zoom()).toBe(100);
        await page.locator('#btn-sync-zoom-in').click();
        await page.locator('#btn-sync-zoom-in').click();
        expect(await zoom()).toBe(140);
        for (let i = 0; i < 7; i++) await page.locator('#btn-sync-zoom-out').click();
        expect(await zoom()).toBe(20);
        await page.locator('#btn-sync-zoom-in').click();
        expect(await zoom()).toBe(40);
        expect((await hook(page, 'getUi')).syncScrollX).toBe(0);

        // At 40 px per second one pixel is 0.025 s. Tile 2, grabbed just after its start, gets its
        // start (and tile 1 its end) where the pointer is released (3 s), give or take one pixel.
        await timelineDrag(page, 2.55, 3);
        await expectTimingsNear(page, [[1, 3], [3, 4], [4, 5.5], [5.5, 7]], 0.026);

        // Sync opened again keeps the zoom.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await finishOrder(page);
        expect(await zoom()).toBe(40);
    });
});

test.describe('@C08 Sync: warnings and clearing', () => {
    test('warning badges: ⚠️ on untimed tiles, ⏱️ on a tile followed by a gap', async ({ page }) => {
        await untimedSync(page);
        // With stages switched on (row 9) the nav strip shows before anything is
        // recorded, and every tile is untimed.
        await page.locator('#scaffold-enabled').check();
        await expect(page.locator('#symbol-nav-strip')).toBeVisible();
        await expect(navItems(page)).toHaveCount(4);
        for (let i = 0; i < 4; i++) {
            await expect(navItems(page).nth(i)).toHaveClass(/\bwarning-unsynced\b/);
            const badge = navItems(page).nth(i).locator('.warn-badge');
            await expect(badge).toHaveText('⚠️');
            await expect(badge).toHaveAttribute('title', 'Tile is un-synced (missing timing)');
        }
        await recordTaps(page, SONG8_TAPS);
        await expect(page.locator('#symbol-nav-strip').locator('.warn-badge, .gap-badge, .warning-unsynced, .warning-gap')).toHaveCount(0);

        // × on step 2 in the Order view keeps the other tiles' times, which
        // leaves a gap after tile 1.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await stripButton(stripItems(page).nth(1), '×').click();
        await finishOrder(page);
        expect(await timings(page)).toEqual([[1, 2.5], [4, 5.5], [5.5, 7]]);
        await expect(navItems(page).nth(0)).toHaveClass(/\bwarning-gap\b/);
        const gap = navItems(page).nth(0).locator('.gap-badge');
        await expect(gap).toHaveText('⏱️');
        await expect(gap).toHaveAttribute('title', 'Gap exists after this tile');
        await expect(page.locator('#symbol-nav-strip .gap-badge')).toHaveCount(1);
        await expect(page.locator('#symbol-nav-strip .warn-badge')).toHaveCount(0);

        // Nudging tile 2 earlier moves tile 1's end with it, which closes the gap.
        await navItems(page).nth(1).click();
        await page.keyboard.press('Shift+ArrowLeft');
        expect(await timings(page)).toEqual([[1, 3.5], [3.5, 5.5], [5.5, 7]]);
        await expect(page.locator('#symbol-nav-strip').locator('.gap-badge, .warning-gap')).toHaveCount(0);
    });

    test('Reset Recording asks first when timings exist, then clears every timing and returns to record mode', async ({ page }) => {
        await timedProject(page);
        // A loop and a selection, to see what a reset keeps.
        await page.keyboard.press('[');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press(']');
        expect(await hook(page, 'getRound')).toMatchObject({ start: 0, end: 2 });
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 3 @ 4.00s');

        const modal = confirmModal(page);
        const reset = page.locator('#reset-sync-button');
        await expect(reset).toHaveText('Reset Recording');
        await reset.click();
        await expect(modal.title).toHaveText('⏱️ Reset all recorded timings?');
        await expect(modal.body).toHaveText('This erases every timing you\'ve recorded and fine-tuned for this song and returns you to the start of recording. Your tiles and their order are kept.');
        await expect(modal.buttons).toHaveText(['Cancel', 'Reset recording']);
        await expect(modal.button('Cancel')).toBeFocused();

        // Cancel, Escape and the backdrop keep everything.
        await modal.button('Cancel').click();
        await expect(modal.overlay).toHaveCount(0);
        await reset.click();
        await page.keyboard.press('Escape');
        await expect(modal.overlay).toHaveCount(0);
        await reset.click();
        await modal.overlay.click({ position: { x: 5, y: 5 } });
        await expect(modal.overlay).toHaveCount(0);
        expect(await timings(page)).toEqual(BASE);

        await reset.click();
        await modal.button('Reset recording').click();
        await expect(modal.overlay).toHaveCount(0);
        expect(await timings(page)).toEqual(UNTIMED);
        expect(await hook(page, 'getUi')).toMatchObject({ isRecordingSync: false, currentSyncIndex: -1, selectedSyncIndex: -1 });
        expect(await syncAudio(page)).toMatchObject({ paused: true, time: 0 });
        await expect(page.locator('#sync-visual-cue')).toBeVisible();
        await expect(page.locator('#sync-fine-tuning')).toBeHidden();
        await expect(page.locator('#symbol-nav-strip')).toBeHidden();
        await expect(page.locator('#record-tap-button')).toHaveText('START RECORDING (TAP)');
        await expect(page.locator('#sync-progress-text')).toBeEmpty();
        // The tiles, their order and the loop are kept.
        expect((await hook(page, 'getOrder')).count).toBe(4);
        expect(await hook(page, 'getRound')).toMatchObject({ start: 0, end: 2 });
        // Recorded as it is: the (now hidden) selection label still names the
        // tile that was selected before the reset.
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 3 @ 4.00s');

        // With nothing timed, Reset runs at once, with no dialog.
        await reset.click();
        await expect(modal.overlay).toHaveCount(0);
        expect(await timings(page)).toEqual(UNTIMED);
    });

    // Where the keyboard is after the question. Cancelled, it is back on Reset, which asked (KD105). Confirmed, the
    // recording starts over, so it is on what starts it: in this view a focused control keeps Space and Enter (KD18), so
    // with the focus given back to Reset the next Space pressed Reset again, to no effect, where it used to begin the
    // next recording. On Record it begins it, and Tab goes on from there.
    test('after Reset Recording is confirmed the focus is on Record, so Space begins the next recording; cancelled, it is back on Reset', async ({ page }) => {
        await timedProject(page);
        const modal = confirmModal(page);
        const reset = page.locator('#reset-sync-button');
        const record = page.locator('#record-tap-button');

        await reset.click();
        await modal.button('Cancel').click();
        await expect(modal.overlay).toHaveCount(0);
        await expect(reset, 'cancelled: the focus is back on Reset').toBeFocused();
        expect(await timings(page)).toEqual(BASE);

        // By the mouse, as a teacher at the board does it, then Space.
        await reset.click();
        await modal.button('Reset recording').click();
        await expect(modal.overlay).toHaveCount(0);
        expect(await timings(page)).toEqual(UNTIMED);
        await expect(record, 'confirmed: the focus is on Record').toBeFocused();
        expect(await hook(page, 'getUi')).toMatchObject({ isRecordingSync: false });
        await page.keyboard.press('Space');
        expect(await hook(page, 'getUi'), 'Space begins the next recording').toMatchObject({ isRecordingSync: true });
    });

    test('Reset Recording by the keyboard alone: Enter asks, Tab and Enter confirm, and Enter then begins the next recording', async ({ page }) => {
        await timedProject(page);
        const modal = confirmModal(page);
        await page.locator('#reset-sync-button').focus();
        await page.keyboard.press('Enter');
        await expect(modal.button('Cancel')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(modal.button('Reset recording')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(modal.overlay).toHaveCount(0);
        expect(await timings(page)).toEqual(UNTIMED);
        await expect(page.locator('#record-tap-button')).toBeFocused();
        await page.keyboard.press('Enter');
        expect(await hook(page, 'getUi')).toMatchObject({ isRecordingSync: true });
    });

    // A way out of the page asks first, and after Stay here the focus is on the card that asked, in the bar. In this view
    // a focused control keeps Space and Enter (KD18), so Space there asked the same question again and began nothing.
    // The next Tab from the card goes to the work, which in this view is Record (the owner, 22 December 2026: "The
    // next Tab should provide a predictable, accessible route back to the active editor").
    test('after Stay here on the way back, the next Tab is on Record and Space begins the recording', async ({ page }) => {
        await untimedSync(page);
        const modal = confirmModal(page);
        const wayBack = page.locator('#place-back'), record = page.locator('#record-tap-button');
        await wayBack.focus();
        await page.keyboard.press('Enter');
        await expect(modal.title).toHaveText('Go to the start menu?');
        await expect(modal.button('Stay here')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(modal.overlay).toHaveCount(0);
        await expect(wayBack, 'Stay here: the focus is back on the way back').toBeFocused();
        expect(await hook(page, 'getUi')).toMatchObject({ isRecordingSync: false });
        await page.keyboard.press('Tab');
        await expect(record, 'Tab goes to Record').toBeFocused();
        await page.keyboard.press('Space');
        expect(await hook(page, 'getUi'), 'Space begins the recording').toMatchObject({ isRecordingSync: true });
    });

    // Known defect, see known-defects/order-sync-stages.spec.ts: "Enter and Space in the Reset Recording confirmation leave the timings untouched".
});
