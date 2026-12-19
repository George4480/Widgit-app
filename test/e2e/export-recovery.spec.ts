// An export that fails, or is stopped, leaves See Song as it found it (the plan's criterion B3.5).
//
// Each fault B3.5 names is made to happen where it happens in a browser (support/export-faults.ts): no encoder or
// recorder taking the video, a song that cannot be decoded, the browser not taking the finished file, a recording that
// stops partway, the videos not read back to be packed into one ZIP file, the frame-by-frame encoder failing at its
// tenth frame, See Song hidden while a video records, and Cancel half way; and one it does not, found with it (KD95):
// the frame-by-frame encoder stopping, making nothing more. After each:
//  - nothing is offered: no file, or, where another way still made the video, the whole video;
//  - the export's screen is gone and the page is the person's again: no export running, nothing left inert, no
//    picture held for it, no canvas capture or sound left open;
//  - See Song says what happened, that no video was saved, and what to try, in its own message (none after Cancel, and
//    none where another way still made the video), and once it is closed the focus is back on the button the export
//    was asked from;
//  - the project is as it was: saved before and after, the two are the same;
//  - the same export, asked for again, makes a whole video.

import JSZip from 'jszip';
import type { Page } from '@playwright/test';
import { differences } from '../../src/project';
import { ENCODER_STALL_MS } from '../../src/runtime/encoder-watch';
import { hook } from './support/app';
import {
    analyseVideo, expectedRecordingKind, exportFile, FPS, frameCount, readExportMessage, setExportSize, songSec,
} from './support/exports';
import { armFault, exportFaults, faultsFired, hidePage, letRead, type ExportFault } from './support/export-faults';
import { buildProject } from './support/project';
import { saveAnyway } from './migration/helpers';
import {
    collectDownloads, muxingApp, REALTIME_MUXER, recordingLeft, recordingMark, recordingProbe, renderUnderWay,
} from './characterisation/c10-11-helpers';
import { expect, test } from './support/test';

/** How far a video recorded as it plays may run from its length (as export.spec.ts allows it). */
const REALTIME_TOLERANCE = 0.2;

/** A whole video of `length` seconds: as long as that, with the song heard in it, and a picture at each end. */
async function expectWhole(page: Page, bytes: Buffer, length: number, what: string): Promise<void> {
    const a = await analyseVideo(page, bytes);
    const made = a.video.last + 1 / FPS - a.video.first;
    expect(Math.abs(made - length), `${what}: ${made.toFixed(3)} s of a ${length.toFixed(3)} s video`).toBeLessThanOrEqual(REALTIME_TOLERANCE);
    expect(a.audio, `${what}: a sound track`).not.toBeNull();
    expect(a.pcm!.peak, `${what}: the song is heard`).toBeGreaterThan(0.01);
    expect(a.firstFrame.lumaStd, `${what}: a first picture`).toBeGreaterThan(2);
    expect(a.lastFrame.lumaStd, `${what}: a last picture`).toBeGreaterThan(2);
}

/**
 * Micro, open, with the recording probe and the faults ready and its videos at 720p, as export.spec.ts makes them; and
 * the project as it is saved before anything is exported. Returns how long its Full video runs.
 */
async function ready(page: Page, browser: Parameters<typeof recordingProbe>[0] = {}): Promise<{ song: number; saved: unknown }> {
    await page.addInitScript(exportFaults());
    await page.addInitScript(recordingProbe(browser));
    await buildProject(page, 'micro');
    await setExportSize(page, 720);
    return { song: await songSec(page), saved: await saveAnyway(page) };
}

/** Practice videos: the first two stages ticked, so they come as one ZIP file. The ticks are the page's, not saved. */
async function tickTwoStages(page: Page): Promise<void> {
    const boxes = page.locator('#stage-export-picker input[type=checkbox]');
    const count = await boxes.count();
    for (let i = 0; i < count; i++) await boxes.nth(i).setChecked(i < 2);
}

/** Two whole practice videos of `song` seconds, in one ZIP file. */
async function expectTwoWhole(page: Page, zip: { name: string; buffer: Buffer }, song: number): Promise<void> {
    expect(zip.name, 'the practice videos, in one ZIP file').toMatch(/ - practice videos\.zip$/);
    const entries = Object.values((await JSZip.loadAsync(zip.buffer)).files);
    expect(entries.map((e) => e.name), 'two videos').toHaveLength(2);
    for (const entry of entries) await expectWhole(page, Buffer.from(await entry.async('uint8array')), song, entry.name);
}

/**
 * What an export leaves, however it ended: nothing running, its screen gone, nothing inert, no picture held for it, no
 * capture or sound left open, the focus on the button it was asked from, and the project as it was.
 */
async function leftAsItWas(page: Page, button: string, mark: Awaited<ReturnType<typeof recordingMark>>, saved: unknown): Promise<void> {
    await expect.poll(async () => (await hook(page, 'getUi')).exporting, { message: 'no export running' }).toBe(false);
    await expect(page.locator('#rendering-overlay'), 'its screen is gone').toBeHidden();
    expect(await page.evaluate(() => document.querySelectorAll('[inert]').length), 'nothing left inert').toBe(0);
    expect((await hook(page, 'getTileCache')).exporting, 'no picture held for it').toEqual([]);
    expect((await hook(page, 'getSharpPictures')).held, 'no sharp picture held for it').toEqual([]);
    await expect.poll(() => recordingLeft(page, mark), { message: 'what the export took' }).toEqual({ liveCaptures: 0, openContexts: 0 });
    await expect(page.locator(button), 'the focus is back on the button').toBeFocused();
    expect(differences(await saveAnyway(page), saved), 'the project is as it was').toEqual([]);
}

/** A fault on one export, and what See Song says of it. */
interface Case {
    what: string;
    fault: ExportFault;
    button: string;
    /** The way the export is pinned to take, if one is. */
    path?: 'realtime';
    /** The message's title. */
    says: string;
    /** Practice videos: the first two stages ticked, so they come as one ZIP file. */
    zip?: boolean;
}

const CASES: Case[] = [
    { what: 'no encoder or recorder takes the Full video', fault: 'unsupported', button: '#download-full-mix', says: 'This browser cannot make the video' },
    { what: 'the Full video\'s song cannot be decoded', fault: 'decode', button: '#download-full-mix', says: 'The song could not be read' },
    { what: 'the browser does not take the Full video', fault: 'handover', button: '#download-full-mix', says: 'The video was not saved' },
    { what: 'the Full video\'s recording stops partway', fault: 'recorder', button: '#download-full-mix', path: 'realtime', says: 'The video stopped partway' },
    { what: 'the practice videos cannot be read back to be packed', fault: 'storage', button: '#btn-export-stages', zip: true, says: 'The videos could not be put in one file' },
    { what: 'the browser does not take the practice videos', fault: 'handover', button: '#btn-export-stages', zip: true, says: 'The videos were not saved' },
    { what: 'the progressive video\'s recording stops partway', fault: 'recorder', button: '#btn-export-progressive', says: 'The video stopped partway' },
];

test.describe('an export that fails leaves See Song as it found it (B3.5)', () => {
    for (const c of CASES) {
        test(`${c.what}: nothing is offered, the page says "${c.says}", and the export then works`, { tag: ['@C11', '@export'] }, async ({ page }) => {
            test.setTimeout(300_000);
            const { song, saved } = await ready(page);
            if (c.zip) await tickTwoStages(page);
            if (c.path) await hook(page, 'forceExportPath', c.path);
            const downloads = collectDownloads(page);
            const mark = await recordingMark(page);
            await armFault(page, c.fault);
            await page.locator(c.button).click();
            const said = await readExportMessage(page, 150_000);
            expect(said.alert, 'what the page says').toBe(c.says);
            expect(said.text, 'that no video was saved').toMatch(/no video was saved|none was saved|it was not saved/);
            expect(await faultsFired(page), 'the fault went off').toContain(c.fault);
            if (c.fault === 'unsupported') await armFault(page, null);
            await page.waitForTimeout(500);
            expect(downloads.map((d) => d.name), 'nothing offered').toEqual([]);
            await leftAsItWas(page, c.button, mark, saved);

            // Asked for again, the same export makes its video.
            const again = await exportFile(page, c.button, { timeoutSec: 180 });
            if (c.zip) {
                await expectTwoWhole(page, again, song);
            } else if (c.button === '#btn-export-progressive') {
                expect(again.name, 'the progressive video').toMatch(/_progressive\.(webm|mp4)$/);
                await expectWhole(page, again.buffer, await hook(page, 'progressiveDurationSec'), again.name);
            } else {
                expect(again.name, 'the Full video').toMatch(/_full\.(webm|mp4)$/);
                await expectWhole(page, again.buffer, song, again.name);
            }
        });
    }

    test('the frame-by-frame encoder fails at its tenth frame: the video is recorded as it plays instead, whole, and nothing is said', { tag: ['@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page);
        await hook(page, 'forceExportPath', 'fast');
        const mark = await recordingMark(page);
        await armFault(page, 'encode');
        const file = await exportFile(page, '#download-full-mix', { timeoutSec: 150 });
        expect(await faultsFired(page), 'the encoder failed').toEqual(['encode']);
        if (await expectedRecordingKind(page) === 'webm') expect(muxingApp(file.buffer), 'recorded as it played').toBe(REALTIME_MUXER);
        await expectWhole(page, file.buffer, song, file.name);
        await expect(page.getByRole('alertdialog'), 'nothing to tell: the video was made').toHaveCount(0);
        await leftAsItWas(page, '#download-full-mix', mark, saved);

        const again = await exportFile(page, '#download-full-mix', { timeoutSec: 150 });
        await expectWhole(page, again.buffer, song, again.name);
    });

    test('the frame-by-frame encoder fails at its tenth frame where the browser cannot record either: no way is left, so the page says the video stopped partway, and the export then works frame by frame', { tag: ['@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page, { recorder: 'none' });
        await hook(page, 'forceExportPath', 'fast');
        const downloads = collectDownloads(page);
        const mark = await recordingMark(page);
        await armFault(page, 'encode');
        await page.locator('#download-full-mix').click();
        const said = await readExportMessage(page, 150_000);
        expect(said.alert, 'what stopped the video: the encoder, not that this browser cannot record').toBe('The video stopped partway');
        expect(said.text, 'that no video was saved').toMatch(/no video was saved|none was saved|it was not saved/);
        expect(await faultsFired(page), 'the encoder failed').toEqual(['encode']);
        await page.waitForTimeout(500);
        expect(downloads.map((d) => d.name), 'nothing offered').toEqual([]);
        await leftAsItWas(page, '#download-full-mix', mark, saved);

        const again = await exportFile(page, '#download-full-mix', { timeoutSec: 150 });
        await expectWhole(page, again.buffer, song, again.name);
    });

    // KD95, found with B3.5 and fixed (pending release): the export waited on an encoder that stopped making frames for
    // good, and Cancel did not end the wait.
    test('the frame-by-frame encoder stops making anything at its tenth frame: Cancel ends the export at once, nothing is offered or said, and the export then works', { tag: ['@KD95', '@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page);
        await hook(page, 'forceExportPath', 'fast');
        const downloads = collectDownloads(page);
        const mark = await recordingMark(page);
        await armFault(page, 'stall');
        await page.locator('#download-full-mix').click();
        await expect.poll(() => faultsFired(page), { message: 'the encoder stopped' }).toEqual(['stall']);
        await page.waitForTimeout(1000);
        await expect(page.locator('#rendering-overlay'), 'the export waits on the encoder').toBeVisible();
        await page.locator('#btn-cancel-render').click();
        await expect(page.locator('#rendering-overlay'), 'ended at once, not when the encoder is given up on')
            .toBeHidden({ timeout: ENCODER_STALL_MS / 2 });
        await page.waitForTimeout(500);
        await expect(page.getByRole('alertdialog'), 'nothing to tell').toHaveCount(0);
        expect(downloads.map((d) => d.name), 'nothing offered').toEqual([]);
        await leftAsItWas(page, '#download-full-mix', mark, saved);

        const again = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 150 });
        await expectWhole(page, again.buffer, song, again.name);
    });

    test('the frame-by-frame encoder stops making anything near the end: once it has made nothing for ten seconds, the video is recorded as it plays instead, whole, and nothing is said', { tag: ['@KD95', '@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page);
        await hook(page, 'forceExportPath', 'fast');
        const mark = await recordingMark(page);
        // The last three frames are held, so the export meets it as it waits for the encoder to finish.
        await armFault(page, 'stall', frameCount(song) - 2);
        const asked = Date.now();
        const file = await exportFile(page, '#download-full-mix', { timeoutSec: 150 });
        expect(await faultsFired(page), 'the encoder stopped').toEqual(['stall']);
        expect(Date.now() - asked, 'given its ten seconds first').toBeGreaterThan(ENCODER_STALL_MS);
        if (await expectedRecordingKind(page) === 'webm') expect(muxingApp(file.buffer), 'recorded as it played').toBe(REALTIME_MUXER);
        await expectWhole(page, file.buffer, song, file.name);
        await expect(page.getByRole('alertdialog'), 'nothing to tell: the video was made').toHaveCount(0);
        await leftAsItWas(page, '#download-full-mix', mark, saved);
    });

    test('the encoder stops making anything while See Song measures it, before its warm-up ends or after: Cancel ends the export at once, and the next export measures it again', { tag: ['@KD95', '@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page);
        // Not pinned to a way: the first video at this size measures the encoder before choosing how to make it.
        const measured: string[] = [];
        page.on('console', (m) => { if (/^\[render\] \d+x\d+ .+: [\d.]+ ms\/frame/.test(m.text())) measured.push(m.text()); });
        const downloads = collectDownloads(page);
        const mark = await recordingMark(page);
        // The measuring waits on the encoder twice: for its eight warm-up frames, then for the rest.
        for (const [n, atFrame] of [5, 10].entries()) {
            // leftAsItWas saves the project each time: only what this export offers counts.
            const before = downloads.length;
            await armFault(page, 'stall', atFrame);
            await page.locator('#download-full-mix').click();
            await expect.poll(() => faultsFired(page), { message: `the encoder stopped at frame ${atFrame} as it was measured` })
                .toEqual(Array(n + 1).fill('stall'));
            await page.waitForTimeout(1000);
            await expect(page.locator('#rendering-overlay'), 'the export waits on the encoder').toBeVisible();
            await page.locator('#btn-cancel-render').click();
            await expect(page.locator('#rendering-overlay'), `ended at once, not when the encoder is given up on (frame ${atFrame})`)
                .toBeHidden({ timeout: ENCODER_STALL_MS / 2 });
            await page.waitForTimeout(500);
            await expect(page.getByRole('alertdialog'), 'nothing to tell').toHaveCount(0);
            expect(downloads.slice(before).map((d) => d.name), 'nothing offered').toEqual([]);
            await leftAsItWas(page, '#download-full-mix', mark, saved);
            expect(measured, 'no measure taken from an export cancelled').toEqual([]);
        }

        const again = await exportFile(page, '#download-full-mix', { timeoutSec: 150 });
        await expectWhole(page, again.buffer, song, again.name);
        expect(measured, 'measured again, as nothing was learnt from the export cancelled').toHaveLength(1);
    });

    test('See Song hidden while the Full video records: the recording stops at once, nothing is offered, and the page says why', { tag: ['@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page);
        await hook(page, 'forceExportPath', 'realtime');
        const downloads = collectDownloads(page);
        const mark = await recordingMark(page);
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 10);
        await hidePage(page, 1500);
        const said = await readExportMessage(page);
        expect(said.alert).toBe('The video stopped when See Song was hidden');
        expect(said.text).toContain('no video was saved');
        await page.waitForTimeout(500);
        expect(downloads.map((d) => d.name), 'nothing offered').toEqual([]);
        await leftAsItWas(page, '#download-full-mix', mark, saved);

        const again = await exportFile(page, '#download-full-mix', { timeoutSec: 150 });
        await expectWhole(page, again.buffer, song, again.name);
    });

    test('Cancel half way: nothing is offered and nothing is said, and the export then works', { tag: ['@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page);
        await hook(page, 'forceExportPath', 'realtime');
        const downloads = collectDownloads(page);
        const mark = await recordingMark(page);
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 50);
        await page.locator('#btn-cancel-render').click();
        await expect(page.locator('#rendering-overlay')).toBeHidden();
        await page.waitForTimeout(500);
        await expect(page.getByRole('alertdialog'), 'nothing to tell').toHaveCount(0);
        expect(downloads.map((d) => d.name), 'nothing offered').toEqual([]);
        await leftAsItWas(page, '#download-full-mix', mark, saved);

        const again = await exportFile(page, '#download-full-mix', { timeoutSec: 150 });
        await expectWhole(page, again.buffer, song, again.name);
    });

    // KD96, found by mutation testing these tests and fixed (pending release): Cancel pressed while the practice videos
    // were packed into one file still saved the file, and said it was saved.
    test('Cancel while the practice videos are packed into one file: nothing is offered or said, whether the packing then ends or fails, and the export then works', { tag: ['@KD96', '@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const { song, saved } = await ready(page);
        await tickTwoStages(page);
        const downloads = collectDownloads(page);
        const mark = await recordingMark(page);
        // The packing reads the videos back; the first is read only when the test lets it, so Cancel comes as it packs.
        for (const [n, packed] of [true, false].entries()) {
            // leftAsItWas saves the project each time: only what this export offers counts.
            const before = downloads.length;
            await armFault(page, 'held-read');
            await page.locator('#btn-export-stages').click();
            await expect.poll(() => faultsFired(page), { message: 'the packing waits to read the first video', timeout: 150_000 })
                .toEqual(Array(n + 1).fill('held-read'));
            await expect(page.locator('#rendering-title')).toHaveText('Packaging the videos…');
            await page.locator('#btn-cancel-render').click();
            await expect(page.locator('#rendering-title')).toHaveText('Cancelling…');
            await letRead(page, packed);
            await expect(page.locator('#rendering-overlay'), packed ? 'packed, then let go' : 'failed, then let go').toBeHidden();
            await page.waitForTimeout(500);
            await expect(page.getByRole('alertdialog'), 'nothing to tell after Cancel').toHaveCount(0);
            expect(downloads.slice(before).map((d) => d.name), 'nothing offered after Cancel').toEqual([]);
            expect(await page.evaluate(() => document.getElementById('save-note')?.textContent ?? ''), 'no ZIP said to be saved')
                .not.toMatch(/ZIP holds/);
            await leftAsItWas(page, '#btn-export-stages', mark, saved);
        }

        await expectTwoWhole(page, await exportFile(page, '#btn-export-stages', { timeoutSec: 180 }), song);
    });
});
