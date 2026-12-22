// The backing track against the full track, in the app (docs/plan.md, "Alignment check"; Release 1b rows 1b.8 to
// 1b.10). Everything goes through the real page: projects are built or opened as a teacher would, the check runs in
// its Worker, and what a Backing video plays is read from the exported file itself. What the app holds is read
// through the test hook (getAlignment, getAlignLoop).
//
// The fixtures are generated (test/fixtures/generate.mjs): a song with a full and a backing track that line up, and
// other backing tracks of the same song that start 350 ms late, run 300 parts in a million slow, or lack 8 seconds.
//
// Two kinds of project matter here. One made in this page from its files is "just made": a result the check is sure
// of is applied by itself, and said. One opened from a file "exists": the check reports, and nothing changes until
// the teacher applies it. A package saved from the first and opened again is the second.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { hook, openApp, openFile, saveAll, saveProject, undoInfo } from './support/app';
import { analyseVideo, exportFile, matchPcm, SOURCE_LAG_MAX } from './support/exports';
import { fixtureFile, ROOT } from './support/fixtures';
import { loadAndWait, settle } from './migration/helpers';
import { buildProject, loadSpec, type ProjectSpec } from './support/project';
import { ANALYSIS_RATE, fineLag, toAnalysis } from '../../src/audio/align';
import { fixture, rms } from '../unit/align-songs';

const FULL30 = 'audio/song30-full-44k.wav';
const withBacking = (backing: string): ProjectSpec => ({ ...loadSpec('basic'), audio: { full: FULL30, backing } });
const LATE = withBacking('audio/song30-backing-late350-44k.wav');

const alignment = (page: Page) => hook(page, 'getAlignment');
const strip = (page: Page) => page.locator('#align-strip');
const said = (page: Page) => page.locator('#align-strip-text');

/** The check's answer for the two tracks held, once it has one. */
async function checked(page: Page) {
    await expect.poll(async () => (await alignment(page)).phase, { message: 'the check has answered', timeout: 60_000 }).toBe('done');
    return alignment(page);
}

/** The project as it is, saved whole and opened in a page of its own: a project that exists, with its board and both tracks. */
async function reopened(page: Page): Promise<void> {
    const pkg = await saveAll(page);
    await openApp(page);
    await openFile(page, { name: 'project.seesong', mimeType: 'application/octet-stream', buffer: pkg.buffer });
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
}

/** `seconds` of an exported video's sound from each of `from`, as one channel at 48 kHz, decoded by the page. */
async function soundOf(page: Page, video: Buffer, from: number[], seconds = 3): Promise<Float32Array[]> {
    const url = `/__alignment__/${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await page.route(`**${url}`, (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: video }));
    try {
        const parts = await page.evaluate(async ({ url, from, seconds }) => {
            const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(url)).arrayBuffer());
            return from.map((at) => {
                const start = Math.round(at * audio.sampleRate), count = Math.round(seconds * audio.sampleRate);
                const mix = new Float32Array(count);
                for (let c = 0; c < audio.numberOfChannels; c++) {
                    const d = audio.getChannelData(c);
                    for (let i = 0; i < count; i++) mix[i] += (d[start + i] ?? 0) / audio.numberOfChannels;
                }
                const bytes = new Uint8Array(mix.buffer);
                let text = '';
                for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                return btoa(text);
            });
        }, { url, from, seconds });
        return parts.map((p) => new Float32Array(new Uint8Array(Buffer.from(p, 'base64')).buffer));
    } finally {
        await page.unroute(`**${url}`);
    }
}

/**
 * How far the Backing video's sound is behind the Full video's at each of `from` seconds, in seconds: the two decoded
 * as a player decodes them, and compared over two seconds as the check compares a window. Both were written by the
 * same encoder, so anything it adds to the one it adds to the other.
 */
async function lagsBetween(page: Page, full: Buffer, backing: Buffer, from: number[]): Promise<number[]> {
    const a = await soundOf(page, full, from), b = await soundOf(page, backing, from);
    const heard = (samples: Float32Array) => toAnalysis({ sampleRate: 48000, channels: [samples] });
    return from.map((_, i) => fineLag(heard(a[i]), ANALYSIS_RATE / 2, heard(b[i]), ANALYSIS_RATE / 2).lag / ANALYSIS_RATE);
}

/** The loudness of each quarter second of four seconds of a fixture track from `from` seconds. */
function quarterLevels(name: string, from: number): number[] {
    const { sampleRate, channels } = fixture(name);
    const block = sampleRate / 4;
    return Array.from({ length: 16 }, (_, i) => rms(channels[0].subarray(Math.round(from * sampleRate + i * block), Math.round(from * sampleRate + (i + 1) * block))));
}
const near = (got: number[], want: number[]): number => Math.max(...want.map((w, i) => Math.abs((got[i] ?? 0) - w) / w));

test.describe('@alignment a project just made', () => {
    test('with a backing track 350 ms late: the check lines it up and says so, and Undo takes it back', async ({ page }) => {
        await buildProject(page, LATE);
        const a = await checked(page);
        expect(a.check).toMatchObject({ status: 'offset', advice: 'apply' });
        expect(Math.abs(a.check!.offsetSec - 0.35)).toBeLessThan(0.001);
        expect(a.check!.confidence).toBeGreaterThanOrEqual(0.8);
        // Applied by itself, as the check's own result, and said.
        expect(a.held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto', checked: false, status: 'offset' });
        expect(a.inForce).toEqual(a.held);
        expect(a.auto).toBe(true);
        await expect(strip(page)).toBeVisible();
        await expect(said(page)).toHaveText('The backing track did not line up with the full track, so in the Backing video it is moved 350 ms earlier.');
        await expect(page.locator('#btn-align-undo')).toBeVisible();
        await expect(page.locator('#btn-align-apply')).toBeHidden();

        // It was one step: Undo takes it back, the line then offers it, and Redo puts it back.
        const steps = (await undoInfo(page)).depth;
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await alignment(page)).held).toBeNull();
        expect((await alignment(page)).inForce).toBeNull();
        expect((await undoInfo(page)).depth).toBe(steps - 1);
        await expect(said(page)).toHaveText('The backing track is 350 ms behind the full track, all the way through. The Backing video plays it as it is until you line it up.');
        await expect(page.locator('#btn-align-apply')).toBeVisible();
        await expect(page.locator('#btn-align-undo')).toBeHidden();
        await page.locator('#btn-global-redo').click();
        await expect.poll(async () => (await alignment(page)).held?.offsetSec).toBe(0.35);
        // Put back by Redo it is the project's own, no longer news: the line says what the Backing video does.
        await expect(said(page)).toHaveText('Backing track: moved 350 ms earlier in the Backing video.');

        // The line's own Undo, pressed on the news, removes it as a step of its own.
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await alignment(page)).held).toBeNull();
        await page.locator('#btn-align-apply').click();
        expect((await alignment(page)).held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto' });
        expect((await undoInfo(page)).depth).toBe(steps);
        // Lined up at the teacher's word, it is no news: the line has no Undo of its own for it.
        await expect(said(page)).toHaveText('Backing track: moved 350 ms earlier in the Backing video.');
        await expect(page.locator('#btn-align-undo')).toBeHidden();
        await expect(page.locator('#btn-align-apply')).toBeHidden();
        // The teacher's own numbers are not written over when the pair is checked again (as a check that failed is,
        // the next time the view opens): the check applies its result only where the project holds none.
        await page.locator('#btn-align-open').click();
        await page.locator('#align-panel [data-align-nudge="0.01"]').click();
        await page.locator('#btn-align-accept').click();
        await page.locator('#btn-align-close').click();
        expect((await alignment(page)).held).toMatchObject({ offsetSec: 0.36, method: 'manual' });
        const withOwn = (await undoInfo(page)).depth;
        await hook(page, 'alignRecheck');
        const rechecked = await checked(page);
        expect(rechecked.check).toMatchObject({ status: 'offset', advice: 'apply' });
        expect(rechecked.held).toMatchObject({ offsetSec: 0.36, method: 'manual' });
        expect(rechecked.auto).toBe(false);
        expect((await undoInfo(page)).depth).toBe(withOwn);
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await alignment(page)).held).toMatchObject({ offsetSec: 0.35, method: 'auto' });

        // A result that arrives while the teacher is on another view waits for them: the pair is checked again with
        // nothing held, and the view left before the check can answer.
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await alignment(page)).held).toBeNull();
        const away = (await undoInfo(page)).depth;
        await page.evaluate(async () => {
            const running = (window as any).__seesongTest.alignRecheck();
            (document.getElementById('back-to-sync-from-result') as HTMLElement).click();
            await running;
        });
        expect((await hook(page, 'getView')).view).toBe('sync-view');
        let waited = await alignment(page);
        expect({ project: waited.project, phase: waited.phase, auto: waited.auto }).toEqual({ project: null, phase: 'done', auto: false });
        expect((await undoInfo(page)).depth, 'no step of Undo while the teacher is elsewhere').toBe(away);
        await page.locator('#btn-finish-sync').click();
        await expect.poll(async () => (await alignment(page)).held).toMatchObject({ offsetSec: 0.35, method: 'auto' });
        waited = await alignment(page);
        expect(waited.auto).toBe(true);
        expect((await undoInfo(page)).depth).toBe(away + 1);
        await expect(said(page)).toHaveText('The backing track did not line up with the full track, so in the Backing video it is moved 350 ms earlier.');
        // And only once: it does not come back when the view is opened again after Undo.
        await page.locator('#btn-align-undo').click();
        expect((await alignment(page)).held).toBeNull();
        await page.locator('#back-to-sync-from-result').click();
        await page.locator('#btn-finish-sync').click();
        await expect(page.locator('#btn-align-apply')).toBeVisible();
        expect((await alignment(page)).held).toBeNull();
        await page.locator('#btn-align-apply').click();

        // Leaving the view and coming back does not check again, and applies nothing again.
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await alignment(page)).held).toBeNull();
        const left = (await undoInfo(page)).depth;
        await page.locator('#back-to-sync-from-result').click();
        await page.locator('#btn-finish-sync').click();
        await expect(page.locator('#btn-align-apply')).toBeVisible();
        expect((await alignment(page)).held).toBeNull();
        expect((await undoInfo(page)).depth).toBe(left);
    });

    test('row 1b.8: a pair that lines up is left alone, and its Backing video sounds as recorded', async ({ page }) => {
        const spec = await buildProject(page, 'micro');
        const before = (await undoInfo(page)).depth;
        const a = await checked(page);
        expect(a.check).toMatchObject({ status: 'aligned', advice: 'none' });
        expect({ held: a.held, project: a.project, inForce: a.inForce, auto: a.auto }).toEqual({ held: null, project: null, inForce: null, auto: false });
        expect((await undoInfo(page)).depth, 'the check is no step of Undo').toBe(before);
        await expect(said(page)).toHaveText('Backing track: lines up with the full track.');
        await expect(page.locator('#btn-align-apply')).toBeHidden();
        await expect(page.locator('#btn-align-undo')).toBeHidden();

        const video = await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 120 });
        const heard = await analyseVideo(page, video.buffer, [], { source: fs.readFileSync(fixtureFile(spec.audio!.backing!)) });
        matchPcm('micro', 'backing', heard.pcm);
        // And a saved file says nothing of it: the format it had before.
        const saved = await saveProject(page);
        expect([saved.json.version, 'timing' in saved.json]).toEqual(['0.2.1', false]);
    });

    test('a backing track with a part missing, and another song\'s: said, and never applied', async ({ page }) => {
        await buildProject(page, withBacking('audio/song30-backing-missing8-44k.wav'));
        let a = await checked(page);
        expect(a.check).toMatchObject({ status: 'partial', advice: 'never' });
        expect(a.held).toBeNull();
        await expect(said(page)).toHaveText('Backing track: part of it does not match the full track.');
        await expect(page.locator('#btn-align-apply')).toBeHidden();
        await page.locator('#btn-align-open').click();
        await expect(page.locator('#align-result')).toHaveText('Part of the backing track does not match the full track, so it cannot be lined up all the way through.');
        // The eight seconds the generator took out, from 12 s.
        await expect(page.locator('#align-ranges')).toBeVisible();
        await expect(page.locator('#align-ranges li')).toHaveText(['From 0:12 to 0:20 of the song, the backing track has nothing: that part is missing from it.']);
        await expect(page.locator('#align-sure'), 'nothing is said of how sure, where there is no one result to be sure of').toBeHidden();
        await expect(page.locator('#align-working')).toHaveText('not moved');
        await page.locator('#btn-align-close').click();

        await buildProject(page, { ...loadSpec('basic'), audio: { full: FULL30, backing: 'audio/other30-backing-44k.wav' } });
        a = await checked(page);
        expect(a.check).toMatchObject({ status: 'incompatible', advice: 'never' });
        expect(a.held).toBeNull();
        await expect(said(page)).toHaveText('Backing track: it does not sound like the same recording as the full track.');
        await expect(page.locator('#btn-align-apply')).toBeHidden();
    });

    test('row 1b.9: a project with one track never shows it', async ({ page }) => {
        await buildProject(page, 'image-board');   // a full track and no backing track
        expect(await alignment(page)).toMatchObject({ applies: false, phase: 'none', check: null, held: null, inForce: null });
        await expect(strip(page)).toBeHidden();
        await hook(page, 'alignRefresh');
        expect((await alignment(page)).phase).toBe('none');
        await expect(strip(page)).toBeHidden();
    });
});

test.describe('@alignment a project that exists', () => {
    test('row 1b.8: the check reports and nothing changes until the teacher lines it up; then the Backing video is moved', async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, LATE);
        await checked(page);
        await page.locator('#btn-global-undo').click();   // saved without the correction the check gave it
        await expect.poll(async () => (await alignment(page)).held).toBeNull();
        await reopened(page);

        const a = await checked(page);
        expect(a.check).toMatchObject({ status: 'offset', advice: 'apply' });
        expect({ held: a.held, project: a.project, inForce: a.inForce, auto: a.auto }).toEqual({ held: null, project: null, inForce: null, auto: false });
        const steps = (await undoInfo(page)).depth;
        await expect(said(page)).toHaveText('The backing track is 350 ms behind the full track, all the way through. The Backing video plays it as it is until you line it up.');

        // As its file has it: the Backing video's sound sits where the late track's does.
        const late = fs.readFileSync(fixtureFile(LATE.audio!.backing!)), inStep = fs.readFileSync(fixtureFile('audio/song30-backing-44k.wav'));
        const full = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        const asItIs = await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 180 });
        const before = await analyseVideo(page, asItIs.buffer, [], { source: late });
        expect(Math.abs(before.sourceLag!.sec), 'against the late track').toBeLessThanOrEqual(SOURCE_LAG_MAX);
        // And nowhere near the full track's: the measure used below can tell.
        for (const lag of await lagsBetween(page, full.buffer, asItIs.buffer, [0, 10, 20, 26.5])) expect(Math.abs(lag)).toBeGreaterThan(0.01);

        // The teacher lines it up: one step, and the Backing video's sound is where the full track's is.
        await page.locator('#btn-align-apply').click();
        expect((await alignment(page)).held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto', checked: false });
        expect((await undoInfo(page)).depth).toBe(steps + 1);
        await expect(said(page)).toHaveText('Backing track: moved 350 ms earlier in the Backing video.');
        const moved = await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 180 });
        const after = await analyseVideo(page, moved.buffer, [], { source: inStep });
        expect(Math.abs(after.sourceLag!.sec), 'against the track that lines up').toBeLessThanOrEqual(SOURCE_LAG_MAX);
        for (const lag of await lagsBetween(page, full.buffer, moved.buffer, [0, 10, 20, 26.5])) expect(Math.abs(lag)).toBeLessThanOrEqual(0.001);
        // 350 ms of the late track went with the move, and no more.
        expect(before.pcm!.duration - after.pcm!.duration).toBeGreaterThan(0.3);
        expect(before.pcm!.duration - after.pcm!.duration).toBeLessThan(0.4);
        // The Full video is the same either way: it was made before, and made again it sounds the same.
        const fullAgain = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        expect((await analyseVideo(page, fullAgain.buffer)).pcm!.sha256).toBe((await analyseVideo(page, full.buffer)).pcm!.sha256);

        // Saved, the file is of the newer format and holds it; opened again it is still in force, and nothing asks again.
        const saved = await saveProject(page);
        expect(saved.json.version).toBe('0.2.2');
        expect(saved.json.timing.alignment).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto', checked: false, status: 'offset' });
        expect(saved.json.timing.alignment.checkedHashes).toEqual(saved.json.audio);
        await reopened(page);
        const again = await checked(page);
        expect(again.held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto' });
        expect(again.inForce).toEqual(again.held);
        await expect(said(page)).toHaveText('Backing track: moved 350 ms earlier in the Backing video.');
    });

    test('row 1b.10: nudges, a typed speed, one step of Undo for each change accepted, reset, and "checked" kept through save and load', async ({ page }) => {
        await buildProject(page, LATE);
        await checked(page);
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await alignment(page)).held).toBeNull();
        await reopened(page);
        await checked(page);
        const steps = (await undoInfo(page)).depth;
        const working = async () => (await alignment(page)).working;
        const shown = page.locator('#align-working');
        const nudge = (by: string) => page.locator(`#align-panel [data-align-nudge="${by}"]`).click();

        await page.locator('#btn-align-open').click();
        await expect(page.locator('#align-panel')).toBeVisible();
        await expect(page.locator('#align-result')).toHaveText('The backing track is 350 ms behind the full track, all the way through.');
        await expect(page.locator('#align-sure')).toHaveText(/^The check is sure of this \(\d+ in 100\)\.$/);
        await expect(page.locator('#align-ranges')).toBeHidden();
        // It opens on what the check found, which nothing has accepted yet.
        expect(await working()).toEqual({ offsetSec: 0.35, driftPpm: 0 });
        await expect(shown).toHaveText('moved 350 ms earlier');
        await expect(page.locator('#btn-align-accept')).toBeEnabled();

        // Each nudge changes the offset by exactly its amount.
        const moves: [string, number, string][] = [
            ['0.1', 0.45, 'moved 450 ms earlier'], ['0.01', 0.46, 'moved 460 ms earlier'], ['0.001', 0.461, 'moved 461 ms earlier'],
            ['-0.001', 0.46, 'moved 460 ms earlier'], ['-0.01', 0.45, 'moved 450 ms earlier'], ['-0.1', 0.35, 'moved 350 ms earlier'],
            ['-0.1', 0.25, 'moved 250 ms earlier'], ['-0.1', 0.15, 'moved 150 ms earlier'], ['-0.1', 0.05, 'moved 50 ms earlier'],
            ['-0.1', -0.05, 'moved 50 ms later'], ['-0.001', -0.051, 'moved 51 ms later'], ['0.01', -0.041, 'moved 41 ms later'],
        ];
        for (const [by, offset, words] of moves) {
            await nudge(by);
            expect((await working())!.offsetSec, `after ${by}`).toBe(offset);
            await expect(shown).toHaveText(words);
        }
        // Nothing is accepted by nudging: the project holds nothing, and Undo has no new step.
        expect((await alignment(page)).held).toBeNull();
        expect((await undoInfo(page)).depth).toBe(steps);

        // A typed speed is used as typed; one it cannot be is refused and said.
        const speed = page.locator('#align-drift');
        await speed.fill('250');
        expect(await working()).toEqual({ offsetSec: -0.041, driftPpm: 250 });
        await expect(shown).toHaveText('moved 41 ms later and played 0.025% faster');
        await speed.fill('-37.5');
        expect((await working())!.driftPpm).toBe(-37.5);
        await expect(shown).toHaveText('moved 41 ms later and played 37.5 parts in a million slower');
        await speed.fill('9000');
        await expect(speed).toHaveAttribute('aria-invalid', 'true');
        await expect(page.locator('#align-drift-note')).toBeVisible();
        expect((await working())!.driftPpm, 'a speed past half a percent is not used').toBe(-37.5);
        await speed.fill('5000');
        await expect(speed).not.toHaveAttribute('aria-invalid', 'true');
        expect((await working())!.driftPpm).toBe(5000);
        await speed.fill('120');

        // Accepted: one step, the teacher's own numbers, in force.
        await page.locator('#btn-align-accept').click();
        let a = await alignment(page);
        expect(a.held).toMatchObject({ offsetSec: -0.041, driftPpm: 120, method: 'manual', checked: false, status: 'offset' });
        expect(a.inForce).toEqual(a.held);
        expect((await undoInfo(page)).depth).toBe(steps + 1);
        await expect(page.locator('#btn-align-accept')).toBeDisabled();
        await expect(said(page)).toHaveText('Backing track: moved 41 ms later and played 0.012% faster in the Backing video.');
        // The panel has the keys while it is open, as the page's other dialogs have: Undo's key reaches nothing behind it.
        await page.locator('#btn-align-close').focus();
        await page.keyboard.press('Control+z');
        await page.keyboard.press('Meta+z');
        expect((await alignment(page)).held, 'still held').toMatchObject({ offsetSec: -0.041, driftPpm: 120 });
        expect((await undoInfo(page)).depth).toBe(steps + 1);
        // Shut and opened again, the panel is on what the project holds, not on what the check found.
        await page.locator('#btn-align-close').click();
        await page.locator('#btn-align-open').click();
        expect(await working()).toEqual({ offsetSec: -0.041, driftPpm: 120 });
        await expect(speed).toHaveValue('120');
        await expect(page.locator('#btn-align-accept')).toBeDisabled();

        // Reset restores the automatic result, in hand; accepted, it is the check's own again, and one more step.
        await page.locator('#btn-align-reset').click();
        expect(await working()).toEqual({ offsetSec: 0.35, driftPpm: 0 });
        await expect(speed).toHaveValue('0');
        await expect(page.locator('#btn-align-reset')).toBeDisabled();
        expect((await alignment(page)).held, 'not accepted yet').toMatchObject({ offsetSec: -0.041, driftPpm: 120 });
        await page.locator('#btn-align-accept').click();
        a = await alignment(page);
        expect(a.held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto', checked: false });
        expect((await undoInfo(page)).depth).toBe(steps + 2);

        // "I have listened" is a change accepted too: one step, on the numbers in hand.
        const tick = page.locator('#align-checked');
        await expect(tick).not.toBeChecked();
        await tick.check();
        a = await alignment(page);
        expect(a.held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto', checked: true });
        expect((await undoInfo(page)).depth).toBe(steps + 3);
        // A nudge after it is not what was listened to: the tick shows so, and comes back with the numbers.
        await nudge('0.001');
        await expect(tick).not.toBeChecked();
        await nudge('-0.001');
        await expect(tick).toBeChecked();
        await page.locator('#btn-align-close').click();
        await expect(page.locator('#align-panel')).toBeHidden();
        await expect(said(page)).toHaveText('Backing track: moved 350 ms earlier in the Backing video, and checked by ear.');

        // Each step undone in turn: the tick, the reset, the teacher's numbers, and then nothing held.
        const undo = page.locator('#btn-global-undo');
        await undo.click();
        await expect.poll(async () => (await alignment(page)).held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, checked: false });
        await undo.click();
        await expect.poll(async () => (await alignment(page)).held).toMatchObject({ offsetSec: -0.041, driftPpm: 120, method: 'manual' });
        await undo.click();
        await expect.poll(async () => (await alignment(page)).held).toBeNull();
        expect((await undoInfo(page)).depth).toBe(steps);
        for (let i = 0; i < 3; i++) await page.locator('#btn-global-redo').click();
        await expect.poll(async () => (await alignment(page)).held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, checked: true });

        // "Checked" survives save and load, in a project file and in a package.
        const saved = await saveProject(page);
        expect(saved.json.version).toBe('0.2.2');
        expect(saved.json.timing.alignment).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto', checked: true });
        await reopened(page);
        a = await checked(page);
        expect(a.held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto', checked: true });
        await expect(said(page)).toHaveText('Backing track: moved 350 ms earlier in the Backing video, and checked by ear.');
        await page.locator('#btn-align-open').click();
        await expect(page.locator('#align-checked')).toBeChecked();
        expect(await working()).toEqual({ offsetSec: 0.35, driftPpm: 0 });
        await expect(page.locator('#btn-align-accept')).toBeDisabled();

        // "Do not move it", accepted, holds nothing; ticked as it stands, it holds that the pair was listened to.
        await page.locator('#btn-align-zero').click();
        await expect(shown).toHaveText('not moved');
        await page.locator('#btn-align-accept').click();
        expect((await alignment(page)).held).toBeNull();
        await page.locator('#align-checked').check();
        expect((await alignment(page)).held).toMatchObject({ offsetSec: 0, driftPpm: 0, method: 'manual', checked: true });
        await page.locator('#btn-align-close').click();
        await expect(said(page)).toHaveText('Backing track: checked by ear, and left as it is.');
    });

    test('row 1b.10: the loop plays four seconds from the place chosen, the two tracks half and half, and A/B switches between them', async ({ page }) => {
        await buildProject(page, LATE);
        await checked(page);
        const loop = async () => (await hook(page, 'getAlignLoop'))!;
        await page.locator('#btn-align-open').click();
        expect(await loop()).toMatchObject({ playing: false, seconds: 4, hear: 'both' });

        // Placed at 10 s.
        await page.locator('#align-from').fill('10');
        await expect(page.locator('#align-from-value')).toHaveText('0:10 to 0:14');
        await page.locator('#btn-align-play').click();
        await expect.poll(async () => (await loop()).levels !== null, { timeout: 30_000 }).toBe(true);
        let l = await loop();
        expect(l).toMatchObject({ playing: true, fromSec: 10, seconds: 4, hear: 'both', gains: { full: 0.5, backing: 0.5 }, correction: { offsetSec: 0.35, driftPpm: 0 } });
        await expect(page.locator('#btn-align-play')).toHaveText('Stop');
        // The four seconds are the song's from 10 s: the full track as its file has it, and the backing track moved to
        // where the full track is, which is the backing track that lines up, quarter second by quarter second.
        expect(l.levels!.full).toHaveLength(16);
        expect(near(l.levels!.full, quarterLevels('song30-full-44k', 10)), 'the full track from 10 s').toBeLessThan(0.03);
        expect(near(l.levels!.backing, quarterLevels('song30-backing-44k', 10)), 'the backing track, moved, from 10 s').toBeLessThan(0.03);
        // And not the four seconds next to them.
        expect(near(l.levels!.full, quarterLevels('song30-full-44k', 10.5))).toBeGreaterThan(0.2);
        // Sound is running: the player's clock moves.
        const clock = l.clock;
        await expect.poll(async () => (await loop()).clock).toBeGreaterThan(clock + 0.2);

        // A/B: the full track alone, the backing track alone, and both again.
        await page.locator('[data-align-hear="full"]').click();
        expect(await loop()).toMatchObject({ playing: true, hear: 'full', gains: { full: 1, backing: 0 } });
        await expect(page.locator('[data-align-hear="full"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('[data-align-hear="both"]')).toHaveAttribute('aria-pressed', 'false');
        await page.locator('[data-align-hear="backing"]').click();
        expect(await loop()).toMatchObject({ playing: true, hear: 'backing', gains: { full: 0, backing: 1 } });
        await page.locator('[data-align-hear="both"]').click();
        expect(await loop()).toMatchObject({ playing: true, hear: 'both', gains: { full: 0.5, backing: 0.5 } });

        // It goes round: past its four seconds neither loop has run out, and it is still playing.
        const started = (await loop()).clock;
        await expect.poll(async () => (await loop()).clock, { timeout: 15_000 }).toBeGreaterThan(started + 4.4);
        expect(await loop()).toMatchObject({ playing: true, ended: 0 });

        // What is in hand is what is heard: not moved, the backing track's four seconds are the late track's own.
        await page.locator('#btn-align-zero').click();
        await expect.poll(async () => (await loop()).correction).toEqual({ offsetSec: 0, driftPpm: 0 });
        l = await loop();
        expect(l.playing).toBe(true);
        expect(near(l.levels!.backing, quarterLevels('song30-backing-late350-44k', 10)), 'the late track as it is').toBeLessThan(0.03);
        expect(near(l.levels!.backing, quarterLevels('song30-backing-44k', 10))).toBeGreaterThan(0.05);
        // Moved to another place, it plays from there.
        await page.locator('#align-from').fill('20.5');
        await expect(page.locator('#align-from-value')).toHaveText('0:20.5 to 0:24.5');
        await expect.poll(async () => (await loop()).fromSec).toBe(20.5);
        await expect.poll(async () => near((await loop()).levels!.full, quarterLevels('song30-full-44k', 20.5))).toBeLessThan(0.03);

        await page.locator('#btn-align-play').click();
        expect(await loop()).toMatchObject({ playing: false });
        await expect(page.locator('#btn-align-play')).toHaveText('Play');
        // Shut, the panel lets its sound go; none of the listening was a change to the project.
        await page.locator('#btn-align-play').click();
        await expect.poll(async () => (await loop()).playing).toBe(true);
        await page.keyboard.press('Escape');
        await expect(page.locator('#align-panel')).toBeHidden();
        expect(await loop()).toMatchObject({ playing: false, levels: null });
        expect((await alignment(page)).held).toMatchObject({ offsetSec: 0.35, driftPpm: 0, method: 'auto' });
    });

    test('another project opened in the same page begins without the last one\'s correction or its check', async ({ page }) => {
        await buildProject(page, LATE);
        expect((await checked(page)).held).toMatchObject({ offsetSec: 0.35 });
        // A project file that holds no correction, opened over it. The two songs held stay held, so there is a pair to
        // check; the project is one that exists, so nothing is applied to it.
        const other = fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.1/micro.json'), 'utf8');
        await loadAndWait(page, other, { name: 'micro.json' });
        await settle(page);
        expect((await hook(page, 'getView')).title).toBe('Micro');
        expect((await alignment(page)).project).toBeNull();
        const a = await checked(page);
        expect(a.check).toMatchObject({ status: 'offset', advice: 'apply' });
        expect({ held: a.held, project: a.project, inForce: a.inForce, auto: a.auto }).toEqual({ held: null, project: null, inForce: null, auto: false });
        await expect(page.locator('#btn-align-apply')).toBeVisible();
        // And the file with a correction for two other songs, opened over that: kept as the file's own, and not in
        // force, since the songs held are not the ones it names.
        const late = fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.2/basic-late.json'), 'utf8');
        await page.evaluate(() => {
            (document.getElementById('card-vocal') as HTMLElement).click();
            (document.getElementById('card-backing') as HTMLElement).click();
        });
        await loadAndWait(page, late, { name: 'basic-late.json' });
        await settle(page);
        const swapped = await alignment(page);
        expect(swapped.project).toMatchObject({ offsetSec: 0.35, method: 'auto' });
        expect(swapped.inForce, 'the two songs held are the other way round').toBeNull();
        const again = await checked(page);
        expect(again.held, 'and the line does not show it as held').toBeNull();
        expect(again.inForce).toBeNull();
    });

    test('row 1b.9: swapping the two tracks clears the correction', async ({ page }) => {
        await buildProject(page, LATE);
        const a = await checked(page);
        expect(a.held).toMatchObject({ offsetSec: 0.35 });
        expect(await hook(page, 'getFiles')).toMatchObject({ vocal: 'song30-full-44k.wav', backing: 'song30-backing-late350-44k.wav' });
        // The two cards are on the first view, which a project that is open has no way back to, so the swap is pressed
        // where the cards are: this shows the rule, not a road a teacher can take today.
        await page.evaluate(() => {
            (document.getElementById('card-vocal') as HTMLElement).click();
            (document.getElementById('card-backing') as HTMLElement).click();
        });
        expect(await hook(page, 'getFiles')).toMatchObject({ vocal: 'song30-backing-late350-44k.wav', backing: 'song30-full-44k.wav' });
        const swapped = await alignment(page);
        expect({ held: swapped.held, project: swapped.project, inForce: swapped.inForce, phase: swapped.phase }).toEqual({ held: null, project: null, inForce: null, phase: 'none' });
        await expect(strip(page)).toBeHidden();
        // Undo brings back what the step held, which was made for the tracks the other way round: it is not in force.
        const depth = (await undoInfo(page)).depth;
        expect(depth).toBeGreaterThan(1);
        await page.locator('#btn-global-undo').click();
        await page.locator('#btn-global-redo').click();
        expect((await alignment(page)).inForce).toBeNull();
        // A check still running when the cards are swapped is stopped, and what it would have found is applied to
        // nothing. The cards are put back as they were, the check begun on that pair (whose result it is sure of, in a
        // project just made), and the cards swapped again before it can answer.
        await page.evaluate(() => {
            (document.getElementById('card-vocal') as HTMLElement).click();
            (document.getElementById('card-backing') as HTMLElement).click();
        });
        expect(await hook(page, 'getFiles')).toMatchObject({ vocal: 'song30-full-44k.wav', backing: 'song30-backing-late350-44k.wav' });
        await page.evaluate(async () => {
            const running = (window as any).__seesongTest.alignRefresh();
            (document.getElementById('card-vocal') as HTMLElement).click();
            (document.getElementById('card-backing') as HTMLElement).click();
            await running;
        });
        expect(await hook(page, 'getFiles')).toMatchObject({ vocal: 'song30-backing-late350-44k.wav', backing: 'song30-full-44k.wav' });
        // Long enough for a check that was not stopped to have answered.
        await page.waitForTimeout(3000);
        const stopped = await alignment(page);
        expect({ project: stopped.project, held: stopped.held, phase: stopped.phase }).toEqual({ project: null, held: null, phase: 'none' });
        expect((await undoInfo(page)).depth, 'and no step of Undo was made for it').toBe(depth);

        // Checked again, the pair is measured as it now stands: the track that was late is now early.
        await hook(page, 'alignRefresh');
        const again = await checked(page);
        expect(again.check!.status).toBe('offset');
        expect(Math.abs(again.check!.offsetSec + 0.35)).toBeLessThan(0.001);
        expect(again.inForce === null || again.inForce.offsetSec < 0).toBe(true);
    });
});

test.describe('@alignment @slow in the exported videos', () => {
    test('row 1b.9: a three-minute backing track 300 parts in a million slow, lined up, is within a millisecond of the full track at 0, 60, 120 and 180 s', {
        tag: ['@slow'],
    }, async ({ page }) => {
        test.setTimeout(900_000);
        await buildProject(page, { ...loadSpec('long'), audio: { full: 'audio/song180-full-44k.wav', backing: 'audio/song180-backing-drift300-44k.wav' } });
        const a = await checked(page);
        expect(a.check).toMatchObject({ status: 'drift', advice: 'apply' });
        expect(Math.abs(a.check!.driftPpm - 300)).toBeLessThanOrEqual(5);
        expect(a.held).toMatchObject({ method: 'auto', status: 'drift' });
        await expect(said(page)).toHaveText(/^The backing track did not line up with the full track, so in the Backing video it is (moved [\d.]+ ms (earlier|later) and )?played 0\.03% faster\.$/);

        // The last three seconds stand for 180 s, where the song ends.
        const places = [0, 60, 120, 177];
        const full = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 420 });
        const backing = await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 420 });
        const lags = await lagsBetween(page, full.buffer, backing.buffer, places);
        // Kept with the run's results, for the record of what was measured.
        await test.info().attach('lags-ms', { body: JSON.stringify(Object.fromEntries(places.map((p, i) => [p, Number((lags[i] * 1000).toFixed(3))]))), contentType: 'application/json' });
        lags.forEach((lag, i) => expect(Math.abs(lag), `at ${places[i]} s: ${(lag * 1000).toFixed(3)} ms`).toBeLessThanOrEqual(0.001));

        // Without the correction the same video is 18, 36 and 53 ms out: the measure can tell.
        await page.locator('#btn-align-undo').click();
        expect((await alignment(page)).held).toBeNull();
        const asItIs = await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 420 });
        const out = await lagsBetween(page, full.buffer, asItIs.buffer, [60]);
        expect(Math.abs(out[0] - 61.5 * 300e-6)).toBeLessThan(0.002);
    });

    test('row 1b.9: recorded as it plays, the Backing video is moved the same', {
        tag: ['@slow'],
    }, async ({ page }) => {
        test.setTimeout(420_000);
        await buildProject(page, LATE);
        expect((await checked(page)).held).toMatchObject({ offsetSec: 0.35, driftPpm: 0 });
        const full = await exportFile(page, '#download-full-mix', { path: 'realtime', timeoutSec: 150 });
        const backing = await exportFile(page, '#download-backing', { path: 'realtime', timeoutSec: 150 });
        // A recording starts when the recorder does, which differs by a few milliseconds from one recording to the next:
        // each is placed against its own source, as the export tests place a recording.
        const a = await analyseVideo(page, full.buffer, [], { source: fs.readFileSync(fixtureFile(FULL30)) });
        const b = await analyseVideo(page, backing.buffer, [], { source: fs.readFileSync(fixtureFile('audio/song30-backing-44k.wav')) });
        expect(Math.abs(b.sourceLag!.sec - a.sourceLag!.sec), 'the backing track against the full track, in two recordings').toBeLessThanOrEqual(0.03);
        const late = await analyseVideo(page, backing.buffer, [], { source: fs.readFileSync(fixtureFile(LATE.audio!.backing!)) });
        expect(Math.abs(late.sourceLag!.sec - a.sourceLag!.sec), 'and not where the late track has it').toBeGreaterThan(0.15);
    });
});
