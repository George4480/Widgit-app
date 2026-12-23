// Known defects in rows 10 and 11: the Result view and the exports. Each test is
// expected to fail: it runs the real steps, then asserts last what a fix must
// achieve. The steps before that are covered by normal tests in
// characterisation/c10-result.spec.ts and c11-exports-ui.spec.ts. A release's
// [fix] commit turns a test here into a normal test.

import { deflateSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import type { PictureDraw } from '../../../src/testing/hooks';
import { LANE_GAP, LANE_PAD, LANE_RING, RING_CONTRAST } from '../../../src/runtime/lane-cards';
import { test, expect } from '../support/test';
import { captureDownload, hook, undoInfo } from '../support/app';
import { analyseVideo, exportOutcome, FPS, readExportMessage, songSec } from '../support/exports';
import { buildProject, loadSpec } from '../support/project';
import { armFault, exportFaults, faultsFired, hidePage } from '../support/export-faults';
import { revealSettings } from '../support/settings';
import {
    backToDefine, colourDistance, CUSTOM1_PINK, defineClick, defineDrag, finishOrder, freshProject, levelButton, navItems,
    modeButton, openOrder, orderReady, previewButton, recordTaps, replacePicture, SONG8_TAPS, SONG8_TIMINGS, stagesOf, stagesSwitch,
    syncReady, tapTiles, timedProject, timings,
} from '../characterisation/c06-09-helpers';
import {
    ACCENT, collectDownloads, colourBox, colourBoxes, contrastOf, drawnRects, encoderCounts, encoderProbe, FAST_PATH_MUXER, frame,
    muxingApp, pixelAt, pixelsAt, recorderRefusals, recordingLeft, recordingMark, recordingProbe, renderUnderWay, resultReady, rgb,
    segButton, setMode, toResult, VOICE_COLOURS, type DrawnRect, type PresentationMode,
} from '../characterisation/c10-11-helpers';

const fmt = (n: number) => n.toFixed(1);

/**
 * Wait until every render the page started has finished: each video encoder made
 * (counted by encoderProbe) is closed, a file has arrived for each, and no
 * export is running.
 */
async function rendersSettled(page: Page, downloads: unknown[]): Promise<void> {
    await expect.poll(async () => {
        const c = await encoderCounts(page);
        return c.videoEncoders > 0 && c.videoClosed === c.videoEncoders && downloads.length >= c.videoEncoders
            && !(await hook(page, 'getUi')).exporting;
    }, { timeout: 45_000 }).toBe(true);
}

/** What an export of the project as it is draws at each frame (exportFrameAt, 720p). */
async function framesNow(page: Page, frames: number[], stage?: number): Promise<string[]> {
    const out: string[] = [];
    for (const f of frames) {
        out.push(await hook(page, 'exportFrameAt', stage === undefined ? 'single' : 'stage', f / FPS, 720, stage === undefined ? {} : { stage }));
    }
    return out;
}

/**
 * What is amiss with a video's frames: each must be the frame `right` holds (30 dB or more, as export.spec.ts judges a
 * frame) and clearly nearer it than what each of `wrong` would have drawn instead (by more than 3 dB). Empty when all
 * is as it should be; a wrong frame identical to the right one is amiss too, since it shows nothing.
 */
async function framesUnlike(page: Page, file: Buffer, frames: number[], right: string[], wrong: Record<string, string[]>): Promise<string[]> {
    const sets = [right, ...Object.values(wrong)];
    const { psnr } = await analyseVideo(page, file, sets.flatMap((pngs) => pngs.map((png, i) => ({ frame: frames[i], png }))));
    const amiss: string[] = [];
    frames.forEach((f, i) => {
        const r = psnr[i];
        if (!(r >= 30)) amiss.push(`frame ${f}: ${r.toFixed(1)} dB against what the export draws`);
        Object.keys(wrong).forEach((name, w) => {
            const o = psnr[(w + 1) * frames.length + i];
            if (!(r - o > 3)) amiss.push(`frame ${f}: ${r.toFixed(1)} dB against what the export draws, ${o.toFixed(1)} dB against ${name}`);
        });
    });
    return amiss;
}

// ---- Row 11: exports -----------------------------------------------------

// Fixed (pending release): while an export runs, the page behind its overlay is inert, the focus is on the overlay, and
// the app's keys are not taken.
test('Ctrl+Z during an export leaves the project as it was', {
    tag: ['@KD29', '@C11'],
}, async ({ page }) => {
    await timedProject(page);
    await toResult(page);
    await hook(page, 'forceExportPath', 'fast');
    const before = { undoDepth: (await undoInfo(page)).depth, timings: await timings(page) };
    await page.locator('#download-full-mix').click();
    await renderUnderWay(page, 5);
    await page.keyboard.press('Control+z');
    await expect(page.locator('#rendering-overlay')).toBeHidden({ timeout: 30_000 });
    expect({ undoDepth: (await undoInfo(page)).depth, timings: await timings(page) }, 'the project after Ctrl+Z during the export')
        .toEqual(before);
});

// Fixed (pending release): the focus leaves the export button for the overlay as the export starts, so Enter presses
// nothing, and an export asked for while one runs does not start.
test('Enter during an export does not start another render', {
    tag: ['@KD29', '@C11'],
}, async ({ page }) => {
    await page.addInitScript(encoderProbe());
    await timedProject(page);
    await toResult(page);
    await hook(page, 'forceExportPath', 'fast');
    const downloads = collectDownloads(page);
    await page.locator('#download-full-mix').click();
    await renderUnderWay(page, 5);
    await page.keyboard.press('Enter');
    await rendersSettled(page, downloads);
    expect((await encoderCounts(page)).videoEncoders, 'renders made (one video encoder each)').toBe(1);
});

// Fixed (pending release): one export at a time. Behind the overlay the page is inert, so neither the keyboard nor the
// mouse reaches another export button, and a click made on one by a script starts nothing while an export runs.
test('a second export asked for during the first does not start, and the first comes out right', {
    tag: ['@KD30', '@C11'],
}, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(encoderProbe());
    await timedProject(page);
    await toResult(page);
    await hook(page, 'forceExportPath', 'fast');
    // What the video's frames should be, as it is asked for.
    const FRAMES = [30, 120, 200, 254];
    const expected = [];
    for (const f of FRAMES) expected.push({ frame: f, png: await hook(page, 'exportFrameAt', 'single', f / 30, 720) });
    const downloads = collectDownloads(page);
    const backing = page.locator('#download-backing');
    const at = (await backing.boundingBox())!;
    await page.locator('#download-full-mix').click();
    // Half way, so that much of a second video would be drawn after the first ends.
    await renderUnderWay(page, 50);
    // The keyboard: Tab goes to the overlay's Cancel, not on to Backing (as it did, KD30).
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id), 'the focus after Tab').toBe('btn-cancel-render');
    // The mouse: a click where Backing is lands on the overlay.
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    // A script: a click on Backing itself.
    await backing.evaluate((b) => (b as HTMLElement).click());
    expect((await hook(page, 'getUi')).exporting, 'the first export is still running').toBe(true);
    await rendersSettled(page, downloads);
    expect((await encoderCounts(page)).videoEncoders, 'renders made (one video encoder each)').toBe(1);
    expect(downloads.map((d) => d.name), 'files made').toHaveLength(1);
    const a = await analyseVideo(page, downloads[0].buffer, expected);
    const wrong = a.psnr.flatMap((p, i) => (p < 40 ? [`frame ${FRAMES[i]}: ${p.toFixed(1)} dB`] : []));
    expect(wrong, 'frames unlike what the export draws (PSNR under 40 dB)').toEqual([]);
});

// Fixed (pending release): the stage previewed as an export starts is fixed then, for its name and for every frame it
// draws. A person cannot choose another stage meanwhile (the page is inert); a stage chosen some other way, here by a
// script's click, reaches neither.
test('a video\'s file name tags the stage that was previewed when its export started', {
    tag: ['@KD31', '@C11'],
}, async ({ page }) => {
    await buildProject(page, 'micro');
    await resultReady(page);
    const STAGES = '#scaffold-result-preview-buttons';
    await previewButton(page, 'Stage 1', STAGES).click();
    expect((await hook(page, 'getStages')).config.previewLevel).toBe(1);
    // Frames late in the song, where Stage 1 and Stage 2 draw differently.
    const FRAMES = [150, 180];
    const stage1 = await framesNow(page, FRAMES, 1);
    const stage2 = await framesNow(page, FRAMES, 2);
    await hook(page, 'forceExportPath', 'fast');
    const file = await captureDownload(page, async () => {
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 5);
        await previewButton(page, 'Stage 2', STAGES).focus();
        await page.keyboard.press('Enter');
        await previewButton(page, 'Stage 2', STAGES).evaluate((b) => (b as HTMLElement).click());
        expect((await hook(page, 'getUi')).exporting, 'the export is still running').toBe(true);
    });
    expect(file.name).toBe('Micro_stage1_full.webm');
    expect(await framesUnlike(page, file.buffer, FRAMES, stage1, { 'Stage 2': stage2 }), 'the video draws Stage 1 throughout').toEqual([]);
});

// B3.4: an export cannot be disturbed. Each key the criterion names is pressed as a person would, part of the way
// through, where it would otherwise do something: Ctrl+Z with an edit to undo, Ctrl+Y with one to redo, Enter and Space
// with the focus where it was when the export was asked for.
test('keys pressed during an export change nothing in it and start no other (B3.4)', {
    tag: ['@KD29', '@KD31', '@C11'],
}, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(encoderProbe());
    await buildProject(page, 'micro');
    await resultReady(page);
    await revealSettings(page);
    await previewButton(page, 'Stage 1', '#scaffold-result-preview-buttons').click();
    // An edit to undo and one to redo, and what the video would draw after each.
    const FRAMES = [30, 90, 150, 210];
    const undone = await framesNow(page, FRAMES);
    await setMode(page, 'sheet');
    const right = await framesNow(page, FRAMES);
    await setMode(page, 'spotlight');
    const redone = await framesNow(page, FRAMES);
    await page.keyboard.press('Control+z');
    const state = async () => ({ undo: await undoInfo(page), timings: await timings(page), style: await hook(page, 'getStyle') });
    const before = await state();
    expect(before.style.presentationMode, 'after one undo').toBe('sheet');
    expect(before.undo.redoDepth, 'an edit to redo').toBe(1);

    await hook(page, 'forceExportPath', 'fast');
    const downloads = collectDownloads(page);
    const full = page.locator('#download-full-mix');
    await full.click();
    await renderUnderWay(page, 5);
    // The page behind the overlay is inert, and the focus is on the overlay.
    expect(await page.evaluate(() => document.activeElement?.id), 'the focus during the export').toBe('rendering-overlay');
    expect(await full.evaluate((b) => b.closest('[inert]') !== null), 'the export button is inert').toBe(true);
    for (const key of ['Control+z', 'Control+y', 'Enter', 'Space']) {
        await page.keyboard.press(key);
        expect((await hook(page, 'getUi')).exporting, `the export is running after ${key}`).toBe(true);
        expect(await state(), `the project after ${key}`).toEqual(before);
    }
    await rendersSettled(page, downloads);

    expect((await encoderCounts(page)).videoEncoders, 'renders made (one video encoder each)').toBe(1);
    expect(downloads.map((d) => d.name), 'files made').toEqual(['Micro_stage1_full.webm']);
    expect(await framesUnlike(page, downloads[0].buffer, FRAMES, right, { 'the edit undone': undone, 'the edit redone': redone }),
        'the video draws the project as it was asked for').toEqual([]);
    expect(await state(), 'the project after the export').toEqual(before);
    // The page is the person's again, with the focus back where the export was asked from.
    expect(await full.evaluate((b) => b.closest('[inert]') === null), 'the export button is no longer inert').toBe(true);
    await expect(full).toBeFocused();
});

// ---- Row 11: the real-time recording ---------------------------------------
// The real-time export records the canvas and the song with MediaRecorder (renderJobRealtime and
// renderProgressiveVideo in index.tsx). Chromium's recorder accepts what the app asks for, so these tests make it
// behave as another browser's does (recordingProbe): the blocking suite then runs what the Firefox and WebKit smoke
// tests found on CI.

// KD63, fixed: the real-time export asked MediaRecorder for the first of "video/webm;codecs=vp9", "…vp8", "video/webm"
// and "video/mp4" that isTypeSupported accepted, and for "video/webm" when it accepted none. Firefox refuses at start()
// a list of codecs that names no sound codec when the stream has sound: an alert and no file. Found by the export smoke
// test on CI, 18 December 2026. A browser offering none of the four would have been asked for "video/webm" anyway, never
// for its own format; no browser seen does that, so the second test stands for one that might. The formats are now asked
// for with the sound's codec named, then the plain containers, then none at all, each until one starts
// (src/runtime/recorder.ts; test/unit/recorder.test.ts).
test('a real-time export keeps its sound in a browser that wants the sound\'s codec named, as Firefox does', {
    tag: ['@KD63', '@C11'],
}, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(recordingProbe({ recorder: 'names-sound' }));
    await buildProject(page, 'micro');
    const outcome = await exportOutcome(page, '#download-full-mix', { path: 'realtime', timeoutSec: 90 });
    expect(outcome.alert, 'no alert').toBeUndefined();
    expect(outcome.file?.name, 'a WebM file').toMatch(/_full\.webm$/);
    // Asked the way the browser wants, the first time: plain "video/webm" would get past the rule too, but in the
    // browser's default codec, not the best it offers.
    expect(await recorderRefusals(page), 'formats the recorder refused').toEqual([]);
    const a = await analyseVideo(page, outcome.file!.buffer);
    expect(a.video.codec, 'the best video codec this browser offers').toBe('V_VP9');
    expect(a.audio?.codec, 'a sound track').toBe('A_OPUS');
});

test('a real-time export records in the browser\'s own format when the browser offers none of the app\'s', {
    tag: ['@KD63', '@C11'],
}, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(recordingProbe({ recorder: 'own-format-only' }));
    await buildProject(page, 'micro');
    const outcome = await exportOutcome(page, '#download-full-mix', { path: 'realtime', timeoutSec: 90 });
    expect(outcome.alert, 'no alert').toBeUndefined();
    expect(outcome.file?.name, 'a WebM file, Chromium\'s own format').toMatch(/_full\.webm$/);
    const a = await analyseVideo(page, outcome.file!.buffer);
    expect(['V_VP9', 'V_VP8'], 'a video track').toContain(a.video.codec);
    expect(a.audio?.codec, 'a sound track').toBe('A_OPUS');
});

// KD64, fixed: when the recorder would not start, the progressive video's error escaped its async function (start()
// was outside the try), so there was no message and the "Rendering…" screen stayed up for good. The other exports said
// why but left their canvas capture running and their AudioContext open, and a progressive video that ended, made or
// cancelled, left its canvas capture running. The recorder now starts inside the try, and every way out lets go of the
// capture and the sound. (The other exports now go on frame by frame: KD66.)
test('a progressive video whose recording cannot start closes its screen and says why', {
    tag: ['@KD64', '@C11'],
}, async ({ page }) => {
    await page.addInitScript(recordingProbe({ recorder: 'never-starts' }));
    await buildProject(page, 'micro');
    const mark = await recordingMark(page);
    const outcome = await exportOutcome(page, '#btn-export-progressive', { timeoutSec: 20 });
    expect(await recorderRefusals(page), 'the recorder refused').not.toEqual([]);
    expect(outcome.alert, 'the page says it cannot record').toBe('This browser cannot record the video');
    expect(outcome.text, 'and offers the practice videos, which need no recorder').toContain('Use Export practice videos instead');
    await expect(page.locator('#rendering-overlay')).toBeHidden();
    expect((await hook(page, 'getUi')).exporting, 'no export running').toBe(false);
    await expect.poll(() => recordingLeft(page, mark), { message: 'what the export took' }).toEqual({ liveCaptures: 0, openContexts: 0 });
});

test('an export whose recording cannot start lets go of its canvas capture and its sound, and is made frame by frame', {
    tag: ['@KD64', '@KD66', '@C11'],
}, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(recordingProbe({ recorder: 'never-starts' }));
    await buildProject(page, 'micro');
    const mark = await recordingMark(page);
    const outcome = await exportOutcome(page, '#download-full-mix', { path: 'realtime', timeoutSec: 45 });
    expect(await recorderRefusals(page), 'the recorder refused').not.toEqual([]);
    expect(outcome.alert, 'no alert').toBeUndefined();
    expect(outcome.file?.name, 'a video').toMatch(/_full\.webm$/);
    expect(muxingApp(outcome.file!.buffer), 'encoded frame by frame instead (KD66)').toMatch(FAST_PATH_MUXER);
    await expect(page.locator('#rendering-overlay')).toBeHidden();
    await expect.poll(() => recordingLeft(page, mark), { message: 'what the export took' }).toEqual({ liveCaptures: 0, openContexts: 0 });
});

test('a progressive video, once ended, lets go of its canvas capture', {
    tag: ['@KD64', '@C11'],
}, async ({ page }) => {
    await page.addInitScript(recordingProbe());
    await buildProject(page, 'micro');
    const mark = await recordingMark(page);
    await page.locator('#btn-export-progressive').click();
    await renderUnderWay(page, 1);
    await page.locator('#btn-cancel-render').click();
    await expect(page.locator('#rendering-overlay')).toBeHidden();
    await expect.poll(() => recordingLeft(page, mark), { message: 'what the export took' }).toEqual({ liveCaptures: 0, openContexts: 0 });
});

// ---- Row 11: when the browser cannot record as it plays --------------------

// KD65, fixed: a recording is timed by its AudioContext's clock, and nothing checked that the clock ran. Firefox on CI
// kept the export's context suspended, its clock at 0 (18 December 2026); a browser that lets sound start only on a
// click can do the same. The recording then waited for good, "Rendering…" at 0% with no message. Now the context is
// asked to run, and a recording whose clock will not start within two seconds stops (soundRuns, src/runtime/recorder.ts).
// KD66, fixed: when the browser could not record as it plays (no MediaRecorder, as Playwright's WebKit on Linux has
// none; no format that starts; or no sound), a Full, Backing or stage video ended with no video, though the browser
// could encode it frame by frame. Now it does, more slowly, and later exports at that size go straight there
// (renderJob). The progressive video has no frame-by-frame way, so it says why it cannot be made.
test('a real-time export whose sound will not start does not wait for good: it makes the video frame by frame', {
    tag: ['@KD65', '@KD66', '@C11'],
}, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(recordingProbe({ sound: 'never-starts' }));
    await buildProject(page, 'micro');
    const mark = await recordingMark(page);
    const outcome = await exportOutcome(page, '#download-full-mix', { path: 'realtime', timeoutSec: 45 });
    expect(outcome.alert, 'no alert').toBeUndefined();
    expect(outcome.file?.name, 'a video').toMatch(/_full\.webm$/);
    expect(muxingApp(outcome.file!.buffer), 'encoded frame by frame').toMatch(FAST_PATH_MUXER);
    await expect.poll(() => recordingLeft(page, mark), { message: 'what the export took' }).toEqual({ liveCaptures: 0, openContexts: 0 });
    const a = await analyseVideo(page, outcome.file!.buffer);
    expect(a.audio?.codec, 'a sound track').toBe('A_OPUS');
});

test('a progressive video whose sound will not start says so and closes its screen', {
    tag: ['@KD65', '@C11'],
}, async ({ page }) => {
    await page.addInitScript(recordingProbe({ sound: 'never-starts' }));
    await buildProject(page, 'micro');
    const mark = await recordingMark(page);
    const outcome = await exportOutcome(page, '#btn-export-progressive', { timeoutSec: 30 });
    expect(outcome.alert, 'the page says why').toBe('The sound would not start');
    expect(outcome.text, 'that no video was saved').toContain('no video was saved');
    await expect(page.locator('#rendering-overlay')).toBeHidden();
    expect((await hook(page, 'getUi')).exporting, 'no export running').toBe(false);
    await expect.poll(() => recordingLeft(page, mark), { message: 'what the export took' }).toEqual({ liveCaptures: 0, openContexts: 0 });
});

test('a stage video made frame by frame because the sound will not start draws its own stage', {
    tag: ['@KD65', '@KD66', '@C11'],
}, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(recordingProbe({ sound: 'never-starts' }));
    const spec = await buildProject(page, 'micro');
    // As export.spec.ts's stage-video test: a step that stage 2 hides, at the middle of its time.
    const stage = 2;
    const step = (await hook(page, 'getStages')).steps.findIndex((l: number) => l > 0 && l <= stage);
    expect(step, `a step hidden at stage ${stage}`).toBeGreaterThanOrEqual(0);
    const t = (await hook(page, 'getTimings'))[step];
    const frameAt = Math.round(((t.start + t.end) / 2) * FPS);
    const atStage = await hook(page, 'exportFrameAt', 'stage', frameAt / FPS, 720, { stage });
    const atFull = await hook(page, 'exportFrameAt', 'stage', frameAt / FPS, 720, { stage: 0 });
    const boxes = page.locator('#stage-export-picker input[type=checkbox]');
    for (let i = 0; i <= spec.stages!.count; i++) await boxes.nth(i).setChecked(i === stage);
    const outcome = await exportOutcome(page, '#btn-export-stages', { path: 'realtime', timeoutSec: 45 });
    expect(outcome.alert, 'no alert').toBeUndefined();
    expect(outcome.file?.name, 'the stage video').toMatch(new RegExp(`Stage ${stage}\\.webm$`));
    expect(muxingApp(outcome.file!.buffer), 'encoded frame by frame').toMatch(FAST_PATH_MUXER);
    const a = await analyseVideo(page, outcome.file!.buffer, [{ frame: frameAt, png: atStage }, { frame: frameAt, png: atFull }]);
    expect(a.psnr[0] - a.psnr[1], `closer to stage ${stage} than to full support`).toBeGreaterThan(3);
});

test('in a browser with no MediaRecorder, a real-time export is made frame by frame, and later ones go straight there', {
    tag: ['@KD66', '@C11'],
}, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(recordingProbe({ recorder: 'none' }));
    await buildProject(page, 'micro');
    const first = await exportOutcome(page, '#download-full-mix', { path: 'realtime', timeoutSec: 45 });
    expect(first.alert, 'no alert').toBeUndefined();
    expect(first.file?.name, 'a video').toMatch(/_full\.webm$/);
    expect(muxingApp(first.file!.buffer), 'encoded frame by frame').toMatch(FAST_PATH_MUXER);
    expect((await analyseVideo(page, first.file!.buffer)).audio?.codec, 'a sound track').toBe('A_OPUS');
    // The next export does not try to record again: it makes no canvas capture.
    const mark = await recordingMark(page);
    const again = await exportOutcome(page, '#download-backing', { timeoutSec: 45 });
    expect(again.file?.name, 'the next video').toMatch(/_backing\.webm$/);
    expect((await recordingMark(page)).captures, 'canvas captures made by the next export').toBe(mark.captures);
});

// ---- Row 11: exports that fail or are interrupted -------------------------
// Found by trying each fault the plan's criterion B3.5 names on main (support/export-faults.ts): the encoder failing
// partway, no encoder or recorder taking the video, a song that cannot be decoded, the browser not taking the file, a
// video that cannot be read back, and the page hidden during a recording. The Full, Backing and stage videos recovered
// from each but the last; the progressive video, which ran outside their wrapper, did not. Every export now ends in
// one wrapper (runExport), which tells a failure in See Song's own message: export-recovery.spec.ts tries each fault
// on each way out.

/** Whether the export has ended, however it ended: the page holds no export, and its screen is gone. */
async function exportEnded(page: Page, timeout: number): Promise<void> {
    await expect.poll(async () => (await hook(page, 'getUi')).exporting, { timeout, message: 'the export has ended' }).toBe(false);
    await expect(page.locator('#rendering-overlay')).toBeHidden();
}

// Fixed (pending release): a recording stops at once when See Song is hidden, offers nothing, and says why.
test('a video recorded as it plays is not offered when See Song is hidden partway: the page says why', {
    tag: ['@KD90', '@C11'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(exportFaults());
    await buildProject(page, 'micro');
    await hook(page, 'forceExportPath', 'realtime');
    const downloads = collectDownloads(page);
    await page.locator('#download-full-mix').click();
    await renderUnderWay(page, 10);
    await hidePage(page, 2000);
    await exportEnded(page, 60_000);
    await page.waitForTimeout(500);
    expect(downloads.map((d) => d.name), 'no video is offered').toEqual([]);
    await expect(page.getByRole('alertdialog'), 'the page says why').toContainText(/hidden/i);
    const said = await readExportMessage(page);
    expect(said.alert).toBe('The video stopped when See Song was hidden');
    expect(said.text, 'what to do').toContain('keep See Song in front until it finishes');
    await expect(page.locator('#download-full-mix'), 'the focus is back on the button').toBeFocused();
});

// Fixed (pending release): the progressive video hands its file over in the same wrapper as the others, so a browser
// that does not take it ends the export, and the page says the video was not saved.
test('a progressive video whose file the browser does not take closes its screen and says so', {
    tag: ['@KD91', '@C11'],
}, async ({ page }) => {
    test.setTimeout(150_000);
    await page.addInitScript(exportFaults());
    await buildProject(page, 'micro');
    const downloads = collectDownloads(page);
    await armFault(page, 'handover');
    await page.locator('#btn-export-progressive').click();
    await expect.poll(() => faultsFired(page), { timeout: 90_000, message: 'the file was handed over' }).toEqual(['handover']);
    await exportEnded(page, 10_000);
    expect(downloads, 'no file').toEqual([]);
    await expect(page.getByRole('alertdialog'), 'the page says the file was not saved').toContainText(/not saved/i);
    expect((await hook(page, 'getTileCache')).exporting, 'the pictures are let go').toEqual([]);
    expect((await readExportMessage(page)).alert).toBe('The video was not saved');
    await expect(page.locator('#btn-export-progressive'), 'the focus is back on the button').toBeFocused();
});

// Fixed (pending release): a song that cannot be read stops the progressive video, as it stops the others.
test('a progressive video whose song cannot be read is not made silent: the page says why', {
    tag: ['@KD92', '@C11'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(exportFaults());
    await buildProject(page, 'micro');
    const downloads = collectDownloads(page);
    await armFault(page, 'decode');
    await page.locator('#btn-export-progressive').click();
    await exportEnded(page, 90_000);
    await page.waitForTimeout(500);
    expect(await faultsFired(page)).toEqual(['decode']);
    expect(downloads.map((d) => d.name), 'no silent video').toEqual([]);
    await expect(page.getByRole('alertdialog'), 'the page says the song could not be read').toContainText(/song/i);
    expect((await readExportMessage(page)).alert).toBe('The song could not be read');
});

// Fixed (pending release): the recording's sound is closed once, however the recording ends, and its failure is told.
test('a recording that stops partway lets go of its sound once, with no error', {
    tag: ['@KD93', '@C11'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(exportFaults());
    await page.addInitScript(recordingProbe());
    await buildProject(page, 'micro');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const downloads = collectDownloads(page);
    await hook(page, 'forceExportPath', 'realtime');
    const mark = await recordingMark(page);
    await armFault(page, 'recorder');
    await page.locator('#download-full-mix').click();
    await exportEnded(page, 60_000);
    await page.waitForTimeout(1_000);
    expect(await faultsFired(page)).toEqual(['recorder']);
    expect(downloads, 'no file').toEqual([]);
    expect(errors, 'errors in the page').toEqual([]);
    await expect.poll(() => recordingLeft(page, mark), { message: 'what the export took' }).toEqual({ liveCaptures: 0, openContexts: 0 });
    expect((await readExportMessage(page)).alert).toBe('The video stopped partway');
});

// ---- Row 10: the Result view ---------------------------------------------

// KD24, fixed (pending release): the slider's ends were marked the wrong way round. Its high end, marked "Later", drew
// every picture earlier than its tap. The value kept and what it does are as they were, so no project's video changes:
// the ends now say what they do (the high end Earlier), and the words beside the slider say how far and which way.
test('the timing slider\'s Earlier end shows every picture earlier than its tap, and its words say which way', {
    tag: ['@KD24', '@C10'],
}, async ({ page }) => {
    await timedProject(page);
    await toResult(page);
    // In Spotlight a tile's frame is the same all through its window.
    await setMode(page, 'spotlight');
    const tile1 = await frame(page, 1.75);
    const tile2 = await frame(page, 3.25);
    const slider = page.locator('#latency-slider');
    const words = page.locator('#latency-way');
    /** Which tile shows just before and after 2.0 s and 3.0 s: tile 2 is tapped at 2.5 s. */
    const around = async (): Promise<string> => {
        let out = '';
        for (const t of [1.95, 2.05, 2.95, 3.05]) {
            const f = await frame(page, t);
            out += f === tile1 ? '1' : f === tile2 ? '2' : '-';
        }
        return out;
    };
    await expect(page.locator('#result-view .latency-ends span'), 'the low end and the high end').toHaveText(['Later', 'Earlier']);
    await expect(page.locator('#result-view label[for="latency-slider"]')).toHaveText('Picture timing: 0.00 s (with the music)');
    expect(await around(), 'no correction: the change at 2.5 s').toBe('1122');

    await slider.fill('500');
    expect(await hook(page, 'getTiming')).toEqual({ latencyOffset: 0.5 });
    await expect(page.locator('#result-view label[for="latency-slider"]')).toHaveText('Picture timing: 0.50 s earlier than the music');
    await expect(slider).toHaveAttribute('aria-valuetext', '0.50 seconds earlier than the music');
    expect(await around(), 'half a second towards Earlier: the change at 2.0 s').toBe('1222');

    await slider.fill('-500');
    await expect(page.locator('#result-view label[for="latency-slider"]')).toHaveText('Picture timing: 0.50 s later than the music');
    await expect(slider).toHaveAttribute('aria-valuetext', '0.50 seconds later than the music');
    expect(await around(), 'half a second towards Later: the change at 3.0 s').toBe('1112');

    await slider.fill('0');
    await expect(words).toHaveText('(with the music)');
    await expect(slider).toHaveAttribute('aria-valuetext', 'with the music');
});

// KD25, fixed (pending release) by KD73's change: Undo put the timing correction back and left the slider and its number
// showing the value undone. Undo now sets all of the control. (When this was recorded the slider took no undo step of
// its own; it has since, so each move of it is undone by itself.)
test('after Undo restores the timing correction, the slider, its number and its words show it', {
    tag: ['@KD25', '@C10'],
}, async ({ page }) => {
    await timedProject(page);
    await toResult(page);
    const slider = page.locator('#latency-slider');
    const shown = async () => ({
        correction: (await hook(page, 'getTiming')).latencyOffset,
        slider: await slider.inputValue(),
        number: ((await page.locator('#latency-val').textContent()) ?? '').trim(),
        words: ((await page.locator('#latency-way').textContent()) ?? '').trim(),
        read: await slider.getAttribute('aria-valuetext'),
    });
    const stagesOn = page.locator('#scaffold-result-enabled');
    await slider.fill('250');
    await stagesOn.check();
    await slider.fill('-500');
    expect(await shown()).toEqual({ correction: -0.5, slider: '-500', number: '0.50', words: 'later than the music', read: '0.50 seconds later than the music' });
    await page.locator('#btn-global-undo').click();
    await expect.poll(shown, 'the move to -0.5 s undone').toEqual({ correction: 0.25, slider: '250', number: '0.25', words: 'earlier than the music', read: '0.25 seconds earlier than the music' });
    await page.locator('#btn-global-undo').click();
    await expect(stagesOn, 'the stages switch undone; the correction is as it was').not.toBeChecked();
    expect(await shown()).toMatchObject({ correction: 0.25, slider: '250', number: '0.25' });
    await page.locator('#btn-global-undo').click();
    await expect.poll(shown, 'the first move undone').toEqual({ correction: 0, slider: '0', number: '0.00', words: '(with the music)', read: 'with the music' });
});

// KD26, fixed (pending release): what a stage control had just done was written into one line, #scaffold-status, which is
// in the Sync view, so on the Result view nothing was read out. The Result view's practice section now has a line of
// its own (#scaffold-result-status), a polite live region: it says which stage the preview and the videos show, and each
// change made there.
test('a stage chosen on the Result view is announced in a polite live region there', {
    tag: ['@KD26', '@C10'],
}, async ({ page }) => {
    await timedProject(page);
    await toResult(page);
    await page.locator('#scaffold-result-enabled').check();
    await previewButton(page, 'Stage 1', '#scaffold-result-preview-buttons').click();
    expect((await hook(page, 'getStages')).config.previewLevel).toBe(1);
    const live = page.locator('#result-view').locator('[aria-live="polite"], [role="status"]').filter({ hasText: /stage 1/i });
    await expect(live.first(), 'a visible polite live region in the Result view that names stage 1').toBeVisible({ timeout: 2_000 });
    // It is the practice section's own line, and it says which stage the preview and the videos show.
    const said = page.locator('#scaffold-result-status');
    await expect(said).toHaveAttribute('role', 'status');
    await expect(said).toHaveAttribute('aria-live', 'polite');
    const assigned = (await hook(page, 'getStages')).tiles.filter(Boolean).length;
    await expect(said).toHaveText(`${assigned} tile(s) assigned. Previewing stage 1 — stripped tiles show the picture, with the word covered.`);
    // A change to the stage's look is said there too, and full support again.
    await modeButton(page, 'Word only', '#scaffold-result-mode-buttons').click();
    await expect(said).toHaveText('Stage 1 now shows the word, with the picture covered.');
    await previewButton(page, 'Full support', '#scaffold-result-preview-buttons').click();
    await expect(said).toHaveText(`${assigned} tile(s) assigned. Previewing full support.`);
    // With the stages switched off there is nothing to say.
    await page.locator('#scaffold-result-enabled').uncheck();
    await expect(said).toHaveText('');
});

// KD27, fixed (pending release): only the Conveyor draws a round or a canon, and a round or a canon set up in another
// presentation is warned of in its own group (roundCanonModeWarning), but every other presentation hid that group, so
// the warning was never seen. A round or a canon that is switched on now keeps its group, and its row in the drop-down,
// in every presentation (applyModeOptions); switched off, it is offered in the Conveyor alone, as before.
test('with a round on, a presentation mode that cannot show it says so where the round is set up', {
    tag: ['@KD27', '@C10'],
}, async ({ page }) => {
    await timedProject(page);
    await toResult(page);
    await page.locator('#style-round-enabled').check();
    await setMode(page, 'spotlight');
    const status = page.locator('#round-status');
    await expect(status).toContainText('The Spotlight presentation plays a single voice');
    await expect(status, 'the warning').toBeVisible({ timeout: 2_000 });
    // A group's row in the drop-down: the list item that holds the button naming the group, and carries its mark.
    const row = (group: string) => page.locator('#style-picker-list li').filter({ has: page.locator(`.style-picker-opt[data-drawer="drawer-${group}"]`) });
    await expect(row('round'), 'the round\'s row in the drop-down is kept with its group').not.toHaveAttribute('data-mode-off');
    // The canon is off, and the Spotlight has no use for its group: it is not offered, as before.
    await expect(page.locator('#drawer-canon'), 'the canon\'s group, with the canon off').toBeHidden();
    await expect(row('canon')).toHaveAttribute('data-mode-off');
    // Switched off where the warning stands, the round's group goes too.
    await page.locator('#style-round-enabled').uncheck();
    await expect(page.locator('#drawer-round'), 'the round\'s group, with the round off').toBeHidden();
    await expect(row('round')).toHaveAttribute('data-mode-off');
    // The same for a canon: set up in the Conveyor, then shown where it cannot be drawn.
    await setMode(page, 'conveyor');
    await page.locator('#style-canon-enabled').check();
    await setMode(page, 'spotlight');
    await expect(page.locator('#canon-status')).toContainText('The Spotlight presentation plays a single voice');
    await expect(page.locator('#canon-status'), 'the canon\'s warning').toBeVisible({ timeout: 2_000 });
    await expect(page.locator('#drawer-round'), 'the round\'s group, with the canon on').toBeHidden();
});

// KD14, fixed in slice B1: Finish keeps the song's list when it still matches the order (so its times survive), and the
// list's entries kept the pictures they were made with, so every mode but Follow the sheet drew the old picture. Each
// entry takes its tile's picture as it is now (refreshFlatPictures), and its picture is made from that.
test('a picture replaced in the Define view reaches the conveyor video', {
    tag: ['@KD14', '@C10'],
}, async ({ page }) => {
    await timedProject(page);
    await page.locator('#back-to-order-from-sync').click();
    await orderReady(page);
    await backToDefine(page);
    await replacePicture(page, 0, 'pictures/custom-1.png');
    await openOrder(page);
    await finishOrder(page);
    expect(await timings(page), 'the timings survive').toEqual(SONG8_TIMINGS);
    await toResult(page);
    const pink = async (t: number) => (await colourBox(page, await frame(page, t), CUSTOM1_PINK, 12))?.count ?? 0;
    await setMode(page, 'sheet');
    expect(await pink(1.75), 'pink pixels in Follow the sheet on tile 1').toBeGreaterThan(1000);
    await setMode(page, 'conveyor');
    expect(await pink(1.75), 'pink pixels in the conveyor on tile 1').toBeGreaterThan(1000);
});

// KD14, fixed in slice B1: a masked card's colour was cached by the tile's page and box (tileSourceKey), so a replaced
// picture kept the old picture's colour. It is cached by the picture's image key now.
test('after a picture is replaced, its masked card takes the new picture\'s colour', {
    tag: ['@KD14', '@C10'],
}, async ({ page }) => {
    const BLUE = [40, 90, 200];
    await timedProject(page);
    await stagesSwitch(page).check();
    await levelButton(page, 3).click();
    await navItems(page).nth(0).click();
    const stages = await hook(page, 'getStages');
    expect({ tiles: stages.tiles, stage3: stages.config.levelModes[2] }).toEqual({ tiles: [3, 0, 0, 0], stage3: 'blank' });
    await toResult(page);
    // Tile 1 (1-2.5 s) at stage 3. The first draw caches its mask colour.
    const stage3 = () => hook(page, 'exportFrameAt', 'stage', 1.75, 360, { stage: 3 });
    await stage3();

    await page.locator('#back-to-sync-from-result').click();
    await syncReady(page);
    await page.locator('#back-to-order-from-sync').click();
    await orderReady(page);
    await backToDefine(page);
    // One solid colour, so every point the mask colour is sampled from is BLUE.
    await uploadPicture(page, 0, solidPng(120, 120, BLUE, BLUE));
    await openOrder(page);
    await finishOrder(page);
    expect({ timings: await timings(page), stages: await stagesOf(page) }, 'the timings and stages survive')
        .toEqual({ timings: SONG8_TIMINGS, stages: [3, 0, 0, 0] });
    await toResult(page);
    // The conveyor centres the highlighted tile at 39% of the width (CONVEYOR_ANCHOR) and half the height.
    const centre = async () => pixelAt(page, await stage3(), Math.round(640 * 0.39), 180);
    await expect.poll(async () => colourDistance(await centre(), BLUE), {
        message: 'the centre of tile 1\'s masked card against the new picture\'s colour', timeout: 2_000,
    }).toBeLessThanOrEqual(6);
});

// ---- Row 10: a custom picture's shape --------------------------------------

/** CRC-32, as PNG chunks carry it. */
function crc32(bytes: Buffer): number {
    let c = ~0;
    for (const b of bytes) {
        c ^= b;
        for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
}

/** An RGB PNG filled with one colour inside a 1 px border of another. */
function solidPng(w: number, h: number, fill: number[], border: number[]): Buffer {
    const row = 1 + w * 3; // filter byte 0 (none), then the row's pixels
    const raw = Buffer.alloc(row * h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
            raw.set(edge ? border : fill, y * row + 1 + x * 3);
        }
    }
    const chunk = (type: string, data: Buffer) => {
        const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(w, 0);
    header.writeUInt32BE(h, 4);
    header[8] = 8; // bits per channel
    header[9] = 2; // RGB
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
    ]);
}

/** As replacePicture, with a picture made in the test. */
async function uploadPicture(page: Page, tile: number, png: Buffer): Promise<void> {
    const upload = page.locator('#btn-upload-symbol');
    if (!(await upload.isVisible())) {
        await page.locator('#define-symbols-view summary').filter({ hasText: 'Add your own image as a tile' }).click();
    }
    await expect(upload).toBeVisible();
    const { page: shown } = await hook(page, 'getView');
    const t = (await hook(page, 'getPages'))[shown].tiles[tile];
    await defineClick(page, t.x + t.width / 2, t.y + t.height / 2);
    const chooser = page.waitForEvent('filechooser');
    await upload.click();
    await (await chooser).setFiles({ name: 'wide.png', mimeType: 'image/png', buffer: png });
    await expect.poll(async () => (await hook(page, 'getPages'))[shown].tiles[tile].custom).toBe(true);
}

// KD52, fixed in slice B2: a custom picture was stretched to fill its tile's box, in the step's picture (and so every
// mode but Follow the sheet) and in Follow the sheet. It is drawn fitted, with its own shape, everywhere
// (drawPictureFitted); pictures-fit.spec.ts checks the other draw sites.
test('a custom picture keeps its own shape where it is drawn', {
    tag: ['@KD52', '@C10'],
}, async ({ page }) => {
    // Pure green: no blend of the fixtures' colours, the background or the
    // sheet's yellow glow comes within 60 of it.
    const GREEN = [0, 255, 0];
    await freshProject(page);
    // 300 x 100 on tile 1, whose box is portrait.
    await uploadPicture(page, 0, solidPng(300, 100, GREEN, [20, 20, 20]));
    const own = 298 / 98; // the green inside the border
    const box = (await hook(page, 'getPages'))[0].tiles[0];
    expect(own / (box.width / box.height), 'times wider than the tile, for its height').toBeGreaterThan(1.5);
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    await finishOrder(page);
    await recordTaps(page, SONG8_TAPS);
    await toResult(page);

    const missing: string[] = [];
    const problems: string[] = [];
    for (const [mode, name] of [['conveyor', 'Conveyor'], ['sheet', 'Follow the sheet']] as const) {
        await setMode(page, mode);
        // Mid-way through tile 1 (1-2.5 s), at 1280 x 720.
        const drawn = await colourBox(page, await hook(page, 'frameAtSize', 1.75, 720), GREEN, 60);
        if (!drawn || drawn.count < 1000) {
            missing.push(`${name}: ${drawn?.count ?? 0} green pixels`);
            continue;
        }
        const w = drawn.x1 - drawn.x0, h = drawn.y1 - drawn.y0, ratio = w / h;
        // 1% of the ratio, or 1 px of rounding on each side where that allows more.
        const allowed = Math.max(own * 0.01, (w + 2) / (h - 2) - ratio);
        if (Math.abs(ratio - own) > allowed) {
            problems.push(`${name}, 1280x720, 1.75 s: tile 1's picture is drawn ${w} x ${h} px, width/height `
                + `${ratio.toFixed(3)}; its own is ${own.toFixed(3)} (allowed ±${allowed.toFixed(3)})`);
        }
    }
    expect(missing, 'modes that do not show the picture').toEqual([]);
    expect(problems, 'modes that change the picture\'s shape').toEqual([]);
});

// ---- Row 10: card sizes ----------------------------------------------------
//
// Cards are measured from what the app draws: drawnRects records each rounded
// rectangle (its roundRect helper, index.tsx 3449) filled or stroked while the
// hook draws one frame. In round and canon lanes, a card is a fill in the voice's
// colour at alpha 0.22 (the highlighted tile) or 0.14 x its fade (a neighbour),
// the ring is a stroke in that colour, and the label pill a fill at alpha 1
// (drawVoiceConveyor, index.tsx 6955; drawRoundFrame, index.tsx 6751). Outside
// lanes the highlighted card is a fill in CONVEYOR_ACCENT at alpha 0.22 with a
// stroke ring (drawSym, index.tsx 6214; drawModeTile, index.tsx 6415). Each
// ring is checked against the ring's colour in the frame's pixels, so the
// measuring itself is tested.

interface CardReport {
    missing: string[]; measuring: string[]; problems: string[]; sizes: string[];
    /** A lane's row: a card cut by the frame or under the label, a ring that is not round the card in focus, a picture out of shape or outside its card. */
    rows: string[];
    /** The card in focus: a ring that does not stand out from its lane, or is not the voice's colour. */
    focus: string[];
    /** How far each lane's ring stands out from its lane, in the frame's own pixels (1 to 21). */
    rings: number[];
    /** The clear space between each two neighbouring cards, as a share of a card's width. */
    gaps: number[];
    /** Each lane's card, width over height. */
    shapes: number[];
    /** How many cards each lane shows. */
    counts: number[];
}
const cardReport = (): CardReport => ({ missing: [], measuring: [], problems: [], sizes: [], rows: [], focus: [], rings: [], gaps: [], shapes: [], counts: [] });

/** A rectangle with a stroke of `lw` around it, as pixels cover it. */
const outer = (r: DrawnRect) => ({ x0: r.x - r.lineWidth / 2, y0: r.y - r.lineWidth / 2, x1: r.x + r.w + r.lineWidth / 2, y1: r.y + r.h + r.lineWidth / 2 });

/** One lane as a frame drew it: its cards, the highlighted one, the ring and the label. */
interface LaneDrawn { v: number; lane: string; tint: string; cards: DrawnRect[]; ring: DrawnRect; pill: DrawnRect; hi: DrawnRect }

/**
 * Check every lane of one round or canon frame; `what` names the project and active size. Gives back the lanes it
 * found and every picture the frame drew.
 */
async function checkLanes(
    page: Page, report: CardReport, what: string, voices: number, t: number, height: number,
): Promise<{ lanes: LaneDrawn[]; pictures: PictureDraw[] }> {
    const width = Math.round((height * 16) / 9);
    // Every picture drawn in the same frame is noted too: where, how large, and the size of what it was drawn from.
    await hook(page, 'logTileDraws', true);
    let pictures: PictureDraw[] = [];
    let drawn: Awaited<ReturnType<typeof drawnRects>>;
    try {
        drawn = await drawnRects(page, t, height);
    } finally {
        pictures = (await hook(page, 'logTileDraws', false)).filter((d) => d.frame[0] === width && d.frame[1] === height);
    }
    const { png, rects } = drawn;
    const bandH = height / voices;
    const label = `${what}, ${voices} voices, ${width}x${height}, ${t} s`;
    const lanes: LaneDrawn[] = [];
    for (let v = 0; v < voices; v++) {
        const tint = VOICE_COLOURS[v];
        const here = (r: DrawnRect) => Math.floor((r.y + r.h / 2) / bandH) === v;
        const mine = (r: DrawnRect) => r.style === tint && here(r);
        const cards = rects.filter((r) => r.op === 'fill' && r.alpha < 0.5 && mine(r));
        // The ring is the voice's colour or a shade of it (KD28: made to stand out from its lane), so it is found by
        // its lane, not by its colour.
        const rings = rects.filter((r) => r.op === 'stroke' && here(r));
        const pill = rects.find((r) => r.op === 'fill' && r.alpha >= 0.5 && mine(r));
        const hi = cards.find((r) => Math.abs(r.alpha - 0.22) < 0.005);
        const lane = `${label}: lane ${v + 1}`;
        if (!hi || cards.length < 2 || rings.length !== 1 || !pill) {
            report.missing.push(`${lane}: ${cards.length} cards, ${hi ? 'one' : 'none'} highlighted, ${rings.length} rings`);
            continue;
        }
        lanes.push({ v, lane, tint, cards, ring: rings[0], pill, hi });
    }

    // The ring in the pixels: across the lane's middle row (right of the label)
    // for its sides, and down its middle column for its top and bottom edges,
    // from the lane's middle to just past the edge (pictures can hold the
    // tint). An edge outside the frame isn't checked, and lanes drawn later can
    // cover a ring's bottom, so the bottom is checked on the last lane only.
    const queries = lanes.flatMap(({ ring, pill }) => {
        const o = outer(ring), m = ring.lineWidth + 1;
        const cy = ring.y + ring.h / 2, cx = ring.x + ring.w / 2;
        const colour = rgb(ring.style);
        return [
            { colour, tolerance: 24, region: { x0: pill.x + pill.w + 2, y0: cy - 1, x1: width, y1: cy + 2 } },
            { colour, tolerance: 24, region: { x0: cx - 1, y0: Math.max(0, o.y0 - m), x1: cx + 2, y1: cy } },
            { colour, tolerance: 24, region: { x0: cx - 1, y0: cy, x1: cx + 2, y1: Math.min(height, o.y1 + m) } },
        ];
    });
    const boxes = await colourBoxes(page, png, queries);
    lanes.forEach(({ v, lane, ring }, i) => {
        const [row, upper, lower] = boxes.slice(3 * i, 3 * i + 3);
        const o = outer(ring);
        const top = o.y0 >= 0, bottom = v === voices - 1 && o.y1 <= height;
        const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) <= ring.lineWidth + 1;
        const ok = near(row?.x0, o.x0) && near(row?.x1, o.x1)
            && (!top || near(upper?.y0, o.y0)) && (!bottom || near(lower?.y1, o.y1));
        if (!ok) {
            report.measuring.push(`${lane}: ring drawn at x ${fmt(o.x0)}-${fmt(o.x1)}, y ${fmt(o.y0)}-${fmt(o.y1)}; `
                + `in the pixels x ${row?.x0}-${row?.x1}, top ${upper?.y0}, bottom ${lower?.y1}`
                + ` (edges checked: sides${top ? ', top' : ''}${bottom ? ', bottom' : ''})`);
        }
    });

    // The card in focus is plain to see: its ring stands out from its lane, measured in the frame's own pixels. The
    // lane's colour is read beside the frame's right edge, which every row keeps clear, in the middle of the lane; the
    // ring's is read on its left side, in the middle of its width.
    const seen = await pixelsAt(page, png, lanes.flatMap(({ v, ring }) => [
        { x: width - 2, y: Math.round(bandH * (v + 0.5)) },
        { x: Math.round(ring.x), y: Math.round(ring.y + ring.h / 2) },
    ]));
    lanes.forEach(({ lane, tint, ring }, i) => {
        const [laneColour, ringColour] = [seen[2 * i], seen[2 * i + 1]];
        const stands = contrastOf(ringColour, laneColour);
        report.rings.push(stands);
        if (stands < RING_CONTRAST) report.focus.push(`${lane}: its ring (${ringColour}) stands out ${stands.toFixed(2)} to 1 from its lane (${laneColour})`);
        if (Math.max(...ringColour.map((c, j) => Math.abs(c - rgb(ring.style)[j]))) > 2) {
            report.focus.push(`${lane}: the ring is drawn in ${ring.style}; the pixel on it is ${ringColour}`);
        }
        // As wide as the frame's scale makes it: 3 pixels in a frame 360 tall.
        if (Math.abs(ring.lineWidth - LANE_RING * height / 360) > 0.01) {
            report.focus.push(`${lane}: the ring is ${ring.lineWidth} px wide, not ${LANE_RING * height / 360}`);
        }
        // The voice's own colour, or a shade of it: no channel stronger than the voice's, each the same share of it.
        const [own, drawn] = [rgb(tint), rgb(ring.style)];
        const share = drawn[own.indexOf(Math.max(...own))] / Math.max(...own);
        if (share > 1 || share < 0.8 || own.some((c, j) => Math.abs(drawn[j] - c * share) > 1.5)) {
            report.focus.push(`${lane}: the ring is ${ring.style}, which is not the voice's ${tint} or a darker shade of it`);
        }
    });

    // One size of card in every lane of the frame, not only within each.
    for (const { lane, hi } of lanes.slice(1)) {
        const first = lanes[0].hi;
        if (Math.abs(hi.w - first.w) > 1 || Math.abs(hi.h - first.h) > 1) {
            report.rows.push(`${lane}: its cards are ${fmt(hi.w)} x ${fmt(hi.h)}, lane 1's ${fmt(first.w)} x ${fmt(first.h)}`);
        }
    }
    // No picture is stretched, and each is inside a card: drawn in the shape of what it was drawn from, to 1%.
    const allCards = lanes.flatMap((l) => l.cards);
    if (pictures.length < allCards.length) report.rows.push(`${label}: ${pictures.length} pictures drawn for ${allCards.length} cards`);
    for (const d of pictures) {
        const [x, y] = d.at, [w, h] = d.drawn;
        const own = d.source[0] / d.source[1], shown = w / h;
        if (Math.abs(shown / own - 1) > 0.01) {
            report.rows.push(`${label}: tile ${d.tile + 1} is drawn ${fmt(w)} x ${fmt(h)} (${shown.toFixed(3)}) from a picture ${d.source.join(' x ')} (${own.toFixed(3)})`);
        }
        const holds = (c: DrawnRect) => x >= c.x - 0.5 && y >= c.y - 0.5 && x + w <= c.x + c.w + 0.5 && y + h <= c.y + c.h + 0.5;
        if (!allCards.some(holds)) report.rows.push(`${label}: tile ${d.tile + 1}'s picture at ${fmt(x)}, ${fmt(y)}, ${fmt(w)} x ${fmt(h)}, is inside no card`);
    }

    for (const { v, lane, cards, ring, hi, pill } of lanes) {
        // The row: every card whole in the frame and clear of the lane's label, no two overlapping, and the clear space
        // between two a share of a card.
        const row = [...cards].sort((a, b) => a.x - b.x);
        for (const c of row) {
            if (c.x < pill.x + pill.w || c.x + c.w > width) {
                report.rows.push(`${lane}: a card spans x ${fmt(c.x)}-${fmt(c.x + c.w)}; the label ends at ${fmt(pill.x + pill.w)} and the frame at ${width}`);
            }
        }
        for (let i = 1; i < row.length; i++) report.gaps.push((row[i].x - row[i - 1].x - row[i - 1].w) / hi.w);
        report.shapes.push(hi.w / hi.h);
        report.counts.push(row.length);
        // The card in focus: the ring is round it and no other, and no other card is drawn as strongly.
        if ([ring.x - hi.x, ring.y - hi.y, ring.w - hi.w, ring.h - hi.h].some((d) => Math.abs(d) > 0.5)) {
            report.rows.push(`${lane}: the ring is at ${fmt(ring.x)}, ${fmt(ring.y)}, ${fmt(ring.w)} x ${fmt(ring.h)}, the highlighted card at ${fmt(hi.x)}, ${fmt(hi.y)}, ${fmt(hi.w)} x ${fmt(hi.h)}`);
        }
        // (0.14 at the style's own strength of 0.7 for a card after and 0.4 for one before: half the highlighted card's 0.22 at most.)
        if (cards.some((c) => c !== hi && c.alpha > 0.14 * 0.7 + 0.005)) report.focus.push(`${lane}: a card that is not in focus is drawn too strongly`);
        const top = bandH * v, bottom = bandH * (v + 1), clear = bandH * 0.04;
        const hx = hi.x + hi.w / 2;
        // Name each card by its place: the highlighted one, or the n-th next / previous.
        const next = cards.filter((c) => c.x + c.w / 2 > hx + 1).sort((a, b) => a.x - b.x);
        const prev = cards.filter((c) => c.x + c.w / 2 < hx - 1).sort((a, b) => b.x - a.x);
        const named: [string, DrawnRect][] = [
            ['the highlighted card', hi],
            ...next.map((c, i): [string, DrawnRect] => [`next card ${i + 1}`, c]),
            ...prev.map((c, i): [string, DrawnRect] => [`previous card ${i + 1}`, c]),
        ];
        for (const [name, c] of named.slice(1)) {
            if (Math.abs(c.w - hi.w) > 1 || Math.abs(c.h - hi.h) > 1) {
                report.sizes.push(`${lane}: ${name} is ${fmt(c.w)} x ${fmt(c.h)}, the highlighted card ${fmt(hi.w)} x ${fmt(hi.h)}`);
            }
        }
        const within = `the lane is y ${fmt(top)}-${fmt(bottom)}, so it must stay within ${fmt(top + clear)}-${fmt(bottom - clear)}`;
        for (const [name, c] of named) {
            if (c.y < top + clear || c.y + c.h > bottom - clear) {
                report.problems.push(`${lane}: ${name} spans y ${fmt(c.y)}-${fmt(c.y + c.h)}; ${within}`);
            }
        }
        const o = outer(ring);
        if (o.y0 < top + clear || o.y1 > bottom - clear) {
            report.problems.push(`${lane}: the ring (${ring.lineWidth} px) spans y ${fmt(o.y0)}-${fmt(o.y1)}; ${within}`);
        }
    }
    return { lanes, pictures };
}

/** Every lane of rounds and canons of 2, 3 and 4 voices, at two active sizes, at 360p and 720p. */
async function laneReport(page: Page): Promise<CardReport> {
    const report = cardReport();
    const activeSize = page.locator('#style-active-scale');
    // Times when every lane shows a highlighted tile and a neighbour.
    for (const [project, t, counts] of [['round', 16.5, [3, 2]], ['canon', 12.5, [3, 4, 2]]] as const) {
        await buildProject(page, project);
        await resultReady(page);
        for (const voices of counts) {
            await segButton(page, `${project}Voices`, voices).click();
            await expect.poll(async () => (await hook(page, 'getStyle'))[project === 'round' ? 'roundVoices' : 'canonVoices']).toBe(voices);
            for (const size of ['1.1', '2']) {
                await activeSize.fill(size);
                for (const height of [360, 720]) {
                    await checkLanes(page, report, `${project}, active size ${size}`, voices, t, height);
                }
            }
        }
    }
    return report;
}

// KD67 (split from KD28), fixed (pending release), as the owner found it in a live check (18 December): a four-voice
// canon's highlighted card crossed the lane dividers. drawVoiceConveyor now sizes each lane's row to the lane.
test('in round and canon lanes every card stays inside its own lane', {
    tag: ['@KD67', '@C10'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    const report = await laneReport(page);
    expect(report.missing, 'lanes without a highlighted card, a neighbour, a ring and a label').toEqual([]);
    expect(report.measuring, 'rings the pixels do not confirm').toEqual([]);
    expect(report.problems, 'cards that leave their lane').toEqual([]);
});

// KD28, fixed (pending release): a lane's cards were drawn at three sizes, the highlighted tile at the style's active
// size and its neighbours at the next and previous sizes, each card the shape of its own picture, the nearest ones
// partly under the highlighted card. The owner, 22 December: "consistent card sizing within round and canon lanes,
// proportionate spacing, clear focus emphasis and no image distortion." Every card in a lane is now one size
// (src/runtime/lane-cards.ts), and so in every lane of the frame.
test('in round and canon lanes every card is one size', {
    tag: ['@KD28', '@C10'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    const report = await laneReport(page);
    expect(report.missing, 'lanes without a highlighted card, a neighbour, a ring and a label').toEqual([]);
    expect(report.sizes, 'cards that differ in size').toEqual([]);
    // And the rest of the decision, on the same 100 lanes (rounds of two and three, canons of two, three and four, at
    // two of the style's sizes and two frame sizes): no card is cut by the frame or under the lane's label, one size
    // from lane to lane, the ring round the card in focus alone, and every picture in its own shape inside its card.
    expect(report.rows, 'rows that are not whole, rings that are not round the card in focus, pictures out of shape').toEqual([]);
    // Rounds of three and two groups, canons of three, four and two voices, each at two sizes and two frames.
    expect(report.shapes.length, 'lanes measured').toBe((3 + 2 + 3 + 4 + 2) * 2 * 2);
    // The card in focus is plain to see: every lane's ring stands out 3 to 1 or more from its lane in the frame's
    // pixels (the green's and the amber's own colours measure 2.9 and 2.8), and is the voice's colour or a shade of it.
    expect(report.focus, 'rings that do not stand out, or cards beside them drawn as strongly').toEqual([]);
    expect(report.rings.length, 'rings measured').toBe(report.shapes.length);
    expect(Math.min(...report.rings), 'the weakest ring against its lane').toBeGreaterThanOrEqual(RING_CONTRAST);
    // The clear space between two cards is one share of a card everywhere: the style's own gap, 12%.
    expect(report.gaps.length, 'gaps measured: two or more a lane, taken together').toBeGreaterThanOrEqual(2 * report.shapes.length);
    expect(Math.min(...report.gaps), 'the smallest gap, as a share of a card').toBeGreaterThan(LANE_GAP - 0.005);
    expect(Math.max(...report.gaps), 'the largest gap, as a share of a card').toBeLessThan(LANE_GAP + 0.005);
    // One shape of card throughout: the tiles' own, with the padding all round.
    expect(Math.max(...report.shapes) / Math.min(...report.shapes), 'the widest card\'s shape over the narrowest\'s').toBeLessThan(1.01);
});

test('in round and canon lanes the style\'s gap, its numbers of cards and its tile size change the row, and every card stays one size and whole', {
    tag: ['@KD28', '@C10'],
}, async ({ page }) => {
    test.setTimeout(180_000);
    const style = () => hook(page, 'getStyle');
    for (const [project, t, counts] of [['canon', 12.5, [3, 2, 4]], ['round', 16.5, [3, 2]]] as const) {
        await buildProject(page, project);
        await resultReady(page);
        const sizeAt = async (voices: number, height = 720) => {
            await segButton(page, `${project}Voices`, voices).click();
            await expect.poll(async () => (await style())[project === 'round' ? 'roundVoices' : 'canonVoices']).toBe(voices);
            const report = cardReport();
            const { lanes } = await checkLanes(page, report, `${project}, ${voices} voices`, voices, t, height);
            expect(report.missing, `${project}, ${voices} voices`).toEqual([]);
            expect([report.sizes, report.rows, report.problems, report.focus], `${project}, ${voices} voices: sizes, rows, lanes and focus`).toEqual([[], [], [], []]);
            return { ...report, card: lanes[0].hi };
        };
        // As the project comes: one card before and two after.
        const first = await sizeAt(3);
        expect(Math.max(...first.counts), `${project}: cards in the fullest lane`).toBe(4);

        // "Gap between tiles" at twice the style's own: the gaps are twice the share of a card, and the cards still fit.
        await page.locator('#style-spacing').fill('300');
        await expect.poll(async () => (await style()).spacing).toBe(300);
        const wide = await sizeAt(3);
        expect(Math.min(...wide.gaps), `${project}: the smallest gap at twice the spacing`).toBeGreaterThan(2 * LANE_GAP - 0.005);
        expect(Math.max(...wide.gaps), `${project}: the largest gap at twice the spacing`).toBeLessThan(2 * LANE_GAP + 0.005);
        await page.locator('#style-spacing').fill('150');
        await expect.poll(async () => (await style()).spacing).toBe(150);

        // The main tile's size ("Main tile", Size) at its smallest: with two lanes, where a lane allows more, every
        // card is the size of the conveyor's own main tile at that size (100 units and 12 of padding each side: 248
        // pixels at 720). With three lanes or more the lane is shorter than that, and decides.
        const two = await sizeAt(2);
        await page.locator('#style-active-scale').fill('0.5');
        await expect.poll(async () => (await style()).activeScale).toBe(0.5);
        const small = await sizeAt(2);
        expect(small.card.h, `${project}: a card's height at the smallest tile size`).toBeCloseTo(248, 0);
        expect(two.card.h, `${project}: and at the style's own`).toBeGreaterThan(260);
        await page.locator('#style-active-scale').fill('1.1');
        await expect.poll(async () => (await style()).activeScale).toBe(1.1);

        // More cards in the row, each smaller, none cut by the frame or under the label, at both frame sizes. Four
        // after and three before: the frame's right edge is the limit. One after and four before: the label is, in a
        // canon as in a round (with four after, a canon's shorter label never was, and its cards could have run
        // under it unseen).
        for (const [next, prev] of [[4, 3], [1, 4]]) {
            await segButton(page, 'nextCount', next).click();
            await segButton(page, 'prevCount', prev).click();
            await expect.poll(async () => { const c = await style(); return [c.nextCount, c.prevCount]; }).toEqual([next, prev]);
            for (const voices of counts) {
                for (const height of [720, 360]) {
                    const many = await sizeAt(voices, height);
                    const where = `${project}, ${voices} voices at ${height}, ${next} after and ${prev} before`;
                    expect(Math.max(...many.counts), `${where}: cards in the fullest lane`).toBeGreaterThanOrEqual(Math.min(next, prev) + 2);
                    expect(Math.max(...many.gaps), `${where}: the largest gap`).toBeLessThan(LANE_GAP + 0.005);
                    expect(Math.min(...many.gaps), `${where}: the smallest gap`).toBeGreaterThan(LANE_GAP - 0.005);
                }
            }
        }
        // None after and none before: the card in focus alone in each lane, as tall as the lane allows.
        await segButton(page, 'nextCount', 0).click();
        await segButton(page, 'prevCount', 0).click();
        await expect.poll(async () => { const c = await style(); return [c.nextCount, c.prevCount]; }).toEqual([0, 0]);
        const voices = counts[counts.length - 1];
        const { rects } = await drawnRects(page, t, 720);
        const alone = rects.filter((r) => r.op === 'fill' && Math.abs(r.alpha - 0.22) < 0.005);
        expect(alone.length, `${project}: highlighted cards, one a lane`).toBe(voices);
        // A lane less 6% above and below, less the ring (6 pixels at 720), unless the frame's width decides first.
        for (const c of alone) expect(c.h, `${project}: a card alone fills its lane but for its margins`).toBeCloseTo((720 / voices) * 0.88 - 6, 0);
        expect(rects.filter((r) => r.op === 'fill' && r.alpha < 0.2).length, `${project}: other cards`).toBe(0);
    }
});

test('in a lane a picture of another shape is drawn in its own shape inside a card the same size as the rest', {
    tag: ['@KD28', '@C10'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    // The round, on a board whose tiles are all taller than wide, with tile 2's box made half as tall (so its picture
    // is wider than tall) and tile 3's half as wide (so it is very narrow).
    await buildProject(page, { ...loadSpec('round'), resize: [{ tile: '1:2', height: 0.5 }, { tile: '1:3', width: 0.5 }] });
    await resultReady(page);
    const tiles = (await hook(page, 'getPages'))[0].tiles;
    const shapeOf = (i: number) => tiles[i].width / tiles[i].height;
    expect(shapeOf(1) / shapeOf(0), 'tile 2 is twice as wide for its height as tile 1').toBeCloseTo(2, 1);
    expect(shapeOf(2) / shapeOf(0), 'tile 3 is half as wide for its height').toBeCloseTo(0.5, 1);

    // At 16.5 s group 3 is on tile 1 with tiles 2 and 3 after it; one tile later it is on tile 2.
    const times = await timings(page);
    const second = 16.5 + (times[1][0] - times[0][0]);
    let inFocus = 0;
    for (const t of [16.5, second]) {
        for (const height of [360, 720]) {
            const report = cardReport();
            const { lanes, pictures } = await checkLanes(page, report, 'round with two tiles of other shapes', 3, t, height);
            const where = `at ${t.toFixed(2)} s, ${height}`;
            // Every card is still one size, and every picture is in the shape of what it was drawn from, inside a card.
            expect([report.missing, report.sizes, report.rows, report.problems, report.focus], `${where}: sizes, rows, lanes and focus`).toEqual([[], [], [], [], []]);
            const card = lanes[2].hi;
            const inside = { w: card.w - 2 * card.h * LANE_PAD, h: card.h - 2 * card.h * LANE_PAD };
            // The card is made for the board's other tiles, not for these two.
            expect(inside.w / inside.h, `${where}: the shape a card is made for`).toBeCloseTo(shapeOf(0), 2);
            for (const [i, shape, name] of [[1, shapeOf(1), 'tile 2 (wide)'], [2, shapeOf(2), 'tile 3 (narrow)']] as const) {
                const draws = pictures.filter((d) => d.tile === i);
                expect(draws.length, `${where}: draws of ${name}`).toBeGreaterThan(0);
                for (const d of draws) {
                    const [w, h] = d.drawn;
                    expect(w / h, `${where}: ${name} keeps its shape`).toBeCloseTo(shape, 2);
                    // As large as the card's inside allows: the wide one as wide as it, the narrow one as tall.
                    if (shape > shapeOf(0)) expect(w, `${where}: ${name} is as wide as a card's inside`).toBeCloseTo(inside.w, 0);
                    else expect(h, `${where}: ${name} is as tall as a card's inside`).toBeCloseTo(inside.h, 0);
                    // In the middle of its card.
                    const own = lanes.flatMap((l) => l.cards).find((c) => d.at[0] >= c.x && d.at[0] + w <= c.x + c.w && d.at[1] >= c.y && d.at[1] + h <= c.y + c.h);
                    expect(own, `${where}: ${name} is inside a card`).toBeTruthy();
                    expect(d.at[0] + w / 2, `${where}: ${name} is in the middle of its card, across`).toBeCloseTo(own!.x + own!.w / 2, 0);
                    expect(d.at[1] + h / 2, `${where}: ${name} is in the middle of its card, down`).toBeCloseTo(own!.y + own!.h / 2, 0);
                    if (lanes.some((l) => l.hi === own) && i === 1) inFocus++;
                }
            }
        }
    }
    // And one of those was the card in focus: at the second moment, at both frame sizes, in group 3's lane.
    expect(inFocus, 'frames where the wide picture is the card in focus').toBeGreaterThanOrEqual(2);
});

// KD131, found on 23 December while the lanes' rings were measured (KD28): a lane's label is white on its voice's colour.
test.fail('in a round\'s or a canon\'s video every lane\'s label reads on its colour at 4.5 to 1', {
    tag: ['@known-defect', '@KD131', '@C10'],
    annotation: {
        type: 'known-defect',
        description: 'drawRoundFrame and drawCanonFrame (index.tsx) write a lane\'s label in white on the voice\'s colour (VOICE_COLORS): 3.9 to 1 on the red, 3.3 on the green and 3.2 on the amber. The label is bold, 13 pixels in a frame 360 tall, so in the preview and in a small video it is text that needs 4.5 to 1; from a frame 540 tall it is large text, which needs 3, and all four pass. The app\'s own voice badges were given colours that read (KD54, src/ui/voice-colours.ts); the video\'s labels were left. A fix changes the look of every round and canon video, so it waits for the owner.',
    },
}, async ({ page }) => {
    test.setTimeout(90_000);
    await buildProject(page, 'canon');
    await resultReady(page);
    await segButton(page, 'canonVoices', 4).click();
    await expect.poll(async () => (await hook(page, 'getStyle')).canonVoices).toBe(4);
    // At 12.5 s all four lanes are drawn. The labels are the four fills at full strength, one in each voice's colour.
    const { png, rects } = await drawnRects(page, 12.5, 720);
    const labels = VOICE_COLOURS.map((tint) => rects.find((r) => r.op === 'fill' && r.alpha > 0.5 && r.style === tint));
    expect(labels.filter(Boolean).length, 'labels drawn, one a voice').toBe(4);
    // The text's own colour, read from the frame: inside each label, the pixel that stands out most from the label.
    const reads = await page.evaluate(async ({ png, boxes }) => {
        const im = new Image();
        im.src = png;
        await im.decode();
        const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(im, 0, 0);
        const lum = (r: number, g: number, b: number) => {
            const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        return boxes.map(({ x, y, w, h, colour }) => {
            const d = ctx.getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).data;
            const own = lum(colour[0], colour[1], colour[2]);
            let best = 1;
            for (let i = 0; i < d.length; i += 4) {
                const l = lum(d[i], d[i + 1], d[i + 2]);
                best = Math.max(best, (Math.max(l, own) + 0.05) / (Math.min(l, own) + 0.05));
            }
            return best;
        });
    }, { png, boxes: labels.map((r, v) => ({ x: r!.x, y: r!.y, w: r!.w, h: r!.h, colour: rgb(VOICE_COLOURS[v]) })) });
    // Voice 1's does read: white on the indigo.
    expect(reads[0], 'voice 1\'s label').toBeGreaterThanOrEqual(4.5);
    // What a fix must achieve: all four.
    expect(reads.map((r) => +r.toFixed(1)), 'each label\'s text against its colour').toEqual(reads.map((r) => Math.max(4.5, +r.toFixed(1))));
});

// KD132, numbered on 23 December with the canon's ending: a canon's voices are counted in a video's length, a round's
// are not. The characterisation checklist has recorded it since Release 0 (C10: "the following voices are cut off at
// the song's end").
test.fail('a round\'s video runs until its last voice has sung its line', {
    tag: ['@known-defect', '@KD132', '@C11'],
    annotation: {
        type: 'known-defect',
        description: 'tileTimelineDuration (index.tsx) runs a video to 1.5 s past the leader\'s last tile, or past the last of a canon\'s voices, or to the song\'s end, whichever is latest. A round\'s following voices sing the leader\'s line later, each by the round\'s gap (drawRoundFrame), and are not counted: the last of three ends two gaps after the leader. In the reference round that is 32 s, and the video stops with the 30 s song. The canon\'s rule would mend it (the owner, 22 December, of the canon: "Do not invent audio or silently truncate the performance"); it makes the reference round\'s video longer and changes eight of its golden frames and its expected sound, so it waits for the owner.',
    },
}, async ({ page }) => {
    test.setTimeout(90_000);
    await buildProject(page, 'round');
    await resultReady(page);
    const round = await hook(page, 'getRound');
    expect(round, 'three voices, with tiles 1 to 8 marked as the phrase').toMatchObject({ enabled: true, voices: 3, start: 0, end: 7 });
    const steps = await timings(page);
    // The gap between two voices is the marked phrase's length (roundGapSeconds), and each voice sings the leader's
    // line that much later than the one before.
    const gap = steps[round.end][0] - steps[round.start][0];
    const lastVoiceEnds = steps[steps.length - 1][1] + (round.voices - 1) * gap;
    expect(gap, 'the gap').toBeGreaterThan(1);
    expect(await songSec(page), 'the video, against when the last voice ends its line').toBeGreaterThanOrEqual(lastVoiceEnds);
});

// KD133, found on 23 December with the canon's ending: the preview is the song's player, and ends with the song.
test.fail('the preview can show the whole of a video whose pictures go on after the song', {
    tag: ['@known-defect', '@KD133', '@C10'],
    annotation: {
        type: 'known-defect',
        description: 'The preview draws the frame at the song player\'s time (animatePreviewFrame, index.tsx), and its slider runs to the song\'s end (updatePreviewTransport). Where a video\'s pictures go on after the song (a canon\'s last voices, the leader\'s ending loop, the second and a half after the last tile) that part is in the video and cannot be seen in the preview. The page says under the Quality buttons that the sound ends before the video does, and in those words\' tooltip that the preview stops there. A preview that plays on needs a clock of its own once the song has ended.',
    },
}, async ({ page }) => {
    test.setTimeout(90_000);
    await buildProject(page, 'canon');
    await resultReady(page);
    // The reference canon's voices end together with its 30 s song, and the video runs a second and a half longer.
    const length = await songSec(page);
    expect(length, 'the video is longer than the song').toBeGreaterThan(30.5);
    // The preview taken as far as it goes.
    const scrubber = page.locator('#preview-scrubber');
    await scrubber.fill((await scrubber.getAttribute('max')) ?? '1000');
    await expect.poll(async () => (await hook(page, 'getPreview')).time, { message: 'the preview has moved' }).toBeGreaterThan(29);
    expect((await hook(page, 'getPreview')).time, 'the preview at its far end, against the video\'s length').toBeGreaterThanOrEqual(length - 0.1);
});

// KD130, split from KD28 when its lanes were fixed: outside lanes the highlighted card still follows its picture's shape.
test.fail('the highlighted card is one size whatever the shape of the tile\'s picture, in every presentation mode', {
    tag: ['@known-defect', '@KD130', '@C10'],
    annotation: {
        type: 'known-defect',
        description: 'drawSym and drawModeTile (index.tsx) fit the picture into a box and draw the card around the fitted picture, not around the box, so the card follows the picture\'s shape: a tile with a picture of its own, or whose box was resized, has a card of another size. A round\'s and a canon\'s lanes were given one size of card on 22 December (KD28), by the owner\'s decision for lanes; the highlighted card in the other styles was not part of it and waits for the owner.',
    },
}, async ({ page }) => {
    test.setTimeout(90_000);
    // Tile 2 gets pictures/custom-1.png; tile 3's box is resized to half its height.
    await freshProject(page);
    await replacePicture(page, 1, 'pictures/custom-1.png');
    const box = (await hook(page, 'getPages'))[0].tiles[2];
    await defineClick(page, box.x + box.width / 2, box.y + box.height / 2);
    await defineDrag(page, { x: box.x + box.width, y: box.y + box.height }, { x: box.x + box.width, y: box.y + box.height / 2 });
    const resized = (await hook(page, 'getPages'))[0].tiles[2];
    expect(resized.height / box.height, 'tile 3 is half as tall').toBeCloseTo(0.5, 1);
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    await finishOrder(page);
    await recordTaps(page, SONG8_TAPS);
    await toResult(page);
    // The custom picture really is drawn at tile 2's time.
    expect((await colourBox(page, await frame(page, 3.25), CUSTOM1_PINK, 12))?.count ?? 0, 'pink pixels on tile 2').toBeGreaterThan(1000);
    await page.locator('#style-active-card').check();

    const TILES = [
        [1.75, 'tile 1 (board picture)'], [3.25, 'tile 2 (custom picture)'],
        [4.75, 'tile 3 (box resized to half height)'], [6.25, 'tile 4 (board picture)'],
    ] as const;
    const MODES: [PresentationMode, string][] = [
        ['conveyor', 'Conveyor with the active card'], ['spotlight', 'Spotlight'], ['phraseLine', 'Phrase line'],
        ['nowNext', 'Now / Next'], ['vertical', 'Vertical'],
    ];
    const report = cardReport();
    for (const [mode, modeName] of MODES) {
        await setMode(page, mode);
        for (const height of [360, 720]) {
            const width = Math.round((height * 16) / 9);
            const where = `${modeName}, ${width}x${height}`;
            const cards: { name: string; card: DrawnRect }[] = [];
            for (const [t, name] of TILES) {
                const { png, rects } = await drawnRects(page, t, height);
                const card = rects.filter((r) => r.op === 'fill' && r.style === ACCENT && Math.abs(r.alpha - 0.22) < 0.005);
                const ring = rects.filter((r) => r.op === 'stroke' && r.style === ACCENT);
                if (card.length !== 1 || ring.length !== 1) {
                    report.missing.push(`${where}, ${name}: ${card.length} cards, ${ring.length} rings`);
                    continue;
                }
                const px = await colourBox(page, png, rgb(ACCENT), 24);
                const o = outer(ring[0]);
                const want = { x0: Math.max(0, o.x0), y0: Math.max(0, o.y0), x1: Math.min(width, o.x1), y1: Math.min(height, o.y1) };
                const near = (a: number, b: number) => Math.abs(a - b) <= ring[0].lineWidth + 1;
                if (!px || !near(px.x0, want.x0) || !near(px.y0, want.y0) || !near(px.x1, want.x1) || !near(px.y1, want.y1)) {
                    report.measuring.push(`${where}, ${name}: ring drawn at ${fmt(want.x0)},${fmt(want.y0)}-${fmt(want.x1)},${fmt(want.y1)}; `
                        + `in the pixels ${px?.x0},${px?.y0}-${px?.x1},${px?.y1}`);
                }
                cards.push({ name, card: card[0] });
            }
            const [first, ...rest] = cards;
            for (const { name, card } of rest) {
                if (first && (Math.abs(card.w - first.card.w) > 1 || Math.abs(card.h - first.card.h) > 1)) {
                    report.problems.push(`${where}: ${name} has a ${fmt(card.w)} x ${fmt(card.h)} card, `
                        + `${first.name} ${fmt(first.card.w)} x ${fmt(first.card.h)}`);
                }
            }
        }
    }
    expect(report.missing, 'frames without one highlighted card and ring').toEqual([]);
    expect(report.measuring, 'rings the pixels do not confirm').toEqual([]);
    expect(report.problems, 'highlighted cards that differ in size').toEqual([]);
});

// ---- Row 17: the canon picker's colours -----------------------------------

/** Each element's own text colour against its own (opaque) background, as WCAG measures it. */
const textContrast = (locator: Locator) => locator.evaluateAll((els) => els.map((el) => {
    const rgbOf = (c: string) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const lum = (c: number[]) => {
        const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const cs = getComputedStyle(el);
    const [a, b] = [lum(rgbOf(cs.color)), lum(rgbOf(cs.backgroundColor))];
    return { text: (el.textContent || '').trim(), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
}));

test('the canon picker\'s pressed voice button and voice badges have text that can be read', {
    tag: ['@KD54', '@C17'],
}, async ({ page }) => {
    await buildProject(page, 'basic');
    await resultReady(page);
    await page.locator('#style-canon-enabled').check();
    await segButton(page, 'canonVoices', 4).click();
    // Each following voice's button pressed in turn, and the badges the picker puts on the entry strip.
    const read: string[] = [];
    const low: string[] = [];
    for (const n of [2, 3, 4]) {
        await page.locator('#canon-voice-buttons button').filter({ hasText: `Voice ${n}` }).click();
        for (const { text, ratio } of await textContrast(page.locator('#canon-voice-buttons button[aria-pressed="true"]'))) {
            read.push(text);
            if (ratio < 4.5) low.push(`"${text}" pressed: ${ratio.toFixed(2)}:1`);
        }
    }
    for (const { text, ratio } of await textContrast(page.locator('#canon-pick-strip .trigger-badge'))) {
        read.push(text);
        if (ratio < 4.5) low.push(`badge "${text}": ${ratio.toFixed(2)}:1`);
    }
    expect(read, 'the three pressed buttons and the three badges').toEqual(['Voice 2', 'Voice 3', 'Voice 4', 'V2', 'V3', 'V4']);
    expect(low, 'text under WCAG AA\'s 4.5:1').toEqual([]);
});
