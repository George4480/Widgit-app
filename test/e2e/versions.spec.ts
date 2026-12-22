// Named versions of one song, in the app (docs/delivery-plan.md, "named versions of the same song"; docs/plan.md,
// "Voice blend"): Full, Reduced vocal and Backing only. The same pictures and cue times, with the singing changed.
// Everything goes through the real page: projects are built or opened as a teacher would, the two tracks are
// compared in the check's Worker, and what a video plays is read from the exported file itself. What the app holds is
// read through the test hook (getVersions, getSongVersions, getVersionsHear, getReducedSound).
//
// The fixtures are generated (test/fixtures/generate.mjs): a song with a full and a backing track that line up, other
// backing tracks of the same song that start 350 ms late or lack 8 seconds, a short clip of it, and another song's.

import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { hook, openApp, openFile, saveAll, saveProject, undoInfo } from './support/app';
import { analyseVideo, expectedKind, exportFile, fileBase, FPS, setExportSize } from './support/exports';
import { fixtureFile } from './support/fixtures';
import { buildProject, loadSpec, type ProjectSpec } from './support/project';
import { near, quarterLevels, soundOf } from './support/sound';
import { BY_EAR_WORDS, refusalWords } from '../../src/audio/versions';
import { rms } from '../unit/align-songs';

const FULL30 = 'audio/song30-full-44k.wav';
const BACKING30 = 'audio/song30-backing-44k.wav';
const LATE30 = 'audio/song30-backing-late350-44k.wav';
const withBacking = (backing: string): ProjectSpec => ({ ...loadSpec('basic'), audio: { full: FULL30, backing } });
const PAIR = withBacking(BACKING30);
/** Cards of the Rhythm maker's tray, for a board made from cards. */
const MADE_CARDS = ['Beet', 'Cherry'];

const versions = (page: Page) => hook(page, 'getVersions');
const kept = (page: Page) => hook(page, 'getSongVersions');
const state = (page: Page) => page.locator('#versions-state');
const panel = (page: Page) => page.locator('#versions-panel');
const openButton = (page: Page) => page.locator('#btn-versions-open');
const make = (page: Page) => page.locator('#btn-versions-make');
const remove = (page: Page) => page.locator('#btn-versions-remove');
const video = (page: Page) => page.locator('#download-reduced');
const voice = (page: Page) => page.locator('#versions-voice');

async function openPanel(page: Page): Promise<void> {
    await openButton(page).click();
    await expect(panel(page)).toBeVisible();
}
async function closePanel(page: Page): Promise<void> {
    await page.locator('#btn-versions-close').click();
    await expect(panel(page)).toBeHidden();
}
/** Make the Reduced vocal and set its level, from the Result view; the panel is left shut. */
async function makeAt(page: Page, percent: number): Promise<void> {
    await openPanel(page);
    await make(page).click();
    if (percent !== 50) await voice(page).fill(String(percent));
    await closePanel(page);
}

/** The project as it is, saved whole and opened in a page of its own: a project that exists, with its board and both tracks. */
async function reopened(page: Page): Promise<void> {
    const pkg = await saveAll(page);
    await openApp(page);
    await openFile(page, { name: 'project.seesong', mimeType: 'application/octet-stream', buffer: pkg.buffer });
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
    await expect.poll(async () => (await hook(page, 'getAlignment')).phase, { message: 'the check has answered', timeout: 60_000 }).toBe('done');
}

/** How many samples a generated track has: one channel of 16 bits. */
const samplesIn = (name: string): number => fs.readFileSync(fixtureFile(name)).readUInt32LE(40) / 2;

/** `seconds` of a generated track from each of `from`, as the browser decodes the file at its own rate: what the app is given to mix. */
const track = (page: Page, name: string, from: number[], seconds = 3): Promise<Float32Array[]> =>
    soundOf(page, fs.readFileSync(fixtureFile(name)), from, seconds, 44100);

/** The two tracks may be mixed: with what gain, and from where. */
async function allowed(page: Page) {
    const { reduced } = await versions(page);
    if (reduced.ok === false) throw new Error(`the two tracks may not be mixed: ${reduced.why}`);
    return reduced;
}

/** The Reduced vocal's sound as the app makes it for an export, at the fixtures' own rate: `seconds` from each of `from`. */
async function madeSound(page: Page, from: number[], seconds = 3) {
    const sound = await hook(page, 'getReducedSound', 44100, from, seconds);
    if (sound.ok === false) throw new Error(`the app refused the Reduced vocal: ${sound.kind} (${sound.cause})`);
    return { ...sound, parts: sound.parts.map((p: string) => new Float32Array(new Uint8Array(Buffer.from(p, 'base64')).buffer)) };
}

/** The largest difference between what was made and voice × full + (1 − voice) × gain × backing. */
function worst(made: Float32Array, full: Float32Array, backing: Float32Array, v: number, gain: number): number {
    let w = 0;
    for (let i = 0; i < made.length; i++) w = Math.max(w, Math.abs(made[i] - (v * full[i] + (1 - v) * gain * backing[i])));
    return w;
}

/** The app holds its samples as 32-bit numbers: each is within a millionth of full scale of the sum the formula gives. */
const TOLERANCE = 1e-6;

test.describe('@versions a Reduced vocal is made by the teacher, and kept with the project', () => {
    test('two tracks that line up may be mixed, and nothing is made or kept until the teacher makes it', async ({ page }) => {
        await buildProject(page, PAIR);
        expect((await versions(page)).applies).toBe(true);
        expect(await kept(page)).toBeNull();
        // The two may be mixed: the gain is the check's level, and the backing track is read where the check measured it.
        const reduced = await allowed(page);
        expect(reduced).toMatchObject({ byEar: false, place: { driftPpm: 0 } });
        expect(Math.abs(reduced.gain - 1)).toBeLessThan(0.01);
        expect(Math.abs(reduced.place.offsetSec)).toBeLessThan(0.00002);   // under a sample: nothing is moved

        const steps = (await undoInfo(page)).depth;
        await expect(openButton(page)).toBeVisible();
        await expect(openButton(page)).toHaveText('Reduced vocal…');
        await openPanel(page);
        await expect(state(page)).toHaveText('No Reduced vocal has been made for this project yet.');
        await expect(page.locator('#versions-level')).toBeHidden();
        await expect(make(page)).toBeVisible();
        await expect(make(page)).toBeEnabled();
        await expect(remove(page)).toBeHidden();
        await expect(video(page)).toBeHidden();
        await expect(page.locator('#versions-caution')).toHaveJSProperty('hidden', true);   // not shown at all: an empty line still takes room

        // Looking is not making: shut by its button or by Escape, the project holds nothing and Undo has no new step.
        await closePanel(page);
        await openPanel(page);
        await page.keyboard.press('Escape');
        await expect(panel(page)).toBeHidden();
        expect(await kept(page)).toBeNull();
        expect((await undoInfo(page)).depth).toBe(steps);
        const saved = await saveProject(page);
        expect(saved.json.version).toBe('0.2.1');
        expect('versions' in saved.json).toBe(false);
        // And the app refuses to make the sound of a version that does not exist.
        expect(await hook(page, 'getReducedSound', 44100, [0], 1)).toEqual({ ok: false, kind: 'not-mixed', cause: 'not-made' });
    });

    test('making it, setting its level and removing it are each one step of Undo, and the panel says the level', async ({ page }) => {
        await buildProject(page, PAIR);
        const steps = (await undoInfo(page)).depth;
        await openPanel(page);

        // Made: it begins at one half, and says so.
        await make(page).click();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.5 } });
        expect((await undoInfo(page)).depth).toBe(steps + 1);
        await expect(state(page)).toHaveText('The singing is at 50% of its level.');
        await expect(page.locator('#versions-level')).toBeVisible();
        await expect(voice(page)).toHaveValue('50');
        await expect(voice(page)).toBeFocused();
        await expect(page.locator('#versions-voice-value')).toHaveText('50%');
        await expect(make(page)).toBeHidden();
        await expect(remove(page)).toBeVisible();
        await expect(video(page)).toBeVisible();
        await expect(video(page)).toBeEnabled();
        await expect(page.locator('#versions-caution')).toHaveJSProperty('hidden', true);

        // A level: one step. The same level again: none.
        await voice(page).fill('35');
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        expect((await undoInfo(page)).depth).toBe(steps + 2);
        await expect(state(page)).toHaveText('The singing is at 35% of its level.');
        await expect(page.locator('#versions-voice-value')).toHaveText('35%');
        await expect(voice(page)).toHaveAttribute('aria-valuetext', '35 percent of its level');
        await voice(page).fill('35');
        expect((await undoInfo(page)).depth).toBe(steps + 2);
        // By the keyboard, a twentieth at a time.
        await voice(page).press('ArrowRight');
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.4 } });
        await voice(page).press('ArrowLeft');
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        expect((await undoInfo(page)).depth).toBe(steps + 4);

        // The panel has the keys while it is open: Undo's key reaches nothing behind it.
        await page.locator('#btn-versions-close').focus();
        await page.keyboard.press('Control+z');
        await page.keyboard.press('Meta+z');
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        expect((await undoInfo(page)).depth).toBe(steps + 4);
        await closePanel(page);

        // Undo and Redo take the level back and put it again, a step at a time, down to no version at all.
        const undo = page.locator('#btn-global-undo'), redo = page.locator('#btn-global-redo');
        await undo.click();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.4 } });
        await undo.click();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        await undo.click();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.5 } });
        await undo.click();
        expect(await kept(page)).toBeNull();
        for (let i = 0; i < 2; i++) await redo.click();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        // Opened again, the panel is on what the project holds.
        await openPanel(page);
        await expect(state(page)).toHaveText('The singing is at 35% of its level.');
        await expect(voice(page)).toHaveValue('35');

        // Removed: one step, nothing kept, and the panel is back where it began.
        const before = (await undoInfo(page)).depth;
        await remove(page).click();
        expect(await kept(page)).toBeNull();
        expect((await undoInfo(page)).depth).toBe(before + 1);
        await expect(state(page)).toHaveText('No Reduced vocal has been made for this project yet.');
        await expect(make(page)).toBeFocused();
        await expect(video(page)).toBeHidden();
        // Made again, it begins at a half again, not where the slider was left.
        await make(page).click();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.5 } });
        await expect(voice(page)).toHaveValue('50');
        await closePanel(page);
        await undo.click();
        expect(await kept(page)).toBeNull();
        await undo.click();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
    });

    test('it is saved with the project as format 0.2.3, is there when the project is opened again, and is gone from the file once removed', async ({ page }) => {
        await buildProject(page, PAIR);
        await makeAt(page, 35);
        const saved = await saveProject(page);
        expect(saved.json.version).toBe('0.2.3');
        expect(saved.json.versions).toEqual({ reducedVocal: { voice: 0.35 } });

        await reopened(page);
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        expect((await versions(page)).reduced.ok).toBe(true);
        await openPanel(page);
        await expect(state(page)).toHaveText('The singing is at 35% of its level.');
        await expect(voice(page)).toHaveValue('35');
        await expect(page.locator('#versions-voice-value')).toHaveText('35%');
        expect((await hook(page, 'getVersionsHear'))!.voice, 'the level a loop would play').toBe(0.35);
        await expect(video(page)).toBeEnabled();

        await remove(page).click();
        await closePanel(page);
        const again = await saveProject(page);
        expect(again.json.version).toBe('0.2.1');
        expect('versions' in again.json).toBe(false);
    });
});

test.describe('@versions a Reduced vocal belongs to its project', () => {
    test('another project opened in the same page, with the panel open: the panel shuts, and each project has its own Reduced vocal or none', async ({ page }) => {
        await buildProject(page, PAIR);
        const without = await saveAll(page);
        await makeAt(page, 35);
        const withOne = await saveAll(page);

        // The project without one, opened over the one that has it, while its panel is open.
        const load = (buffer: Buffer) => page.locator('#input-global-load').setInputFiles({ name: 'project.seesong', mimeType: 'application/octet-stream', buffer });
        await openPanel(page);
        await load(without.buffer);
        await expect.poll(() => kept(page), { timeout: 30_000 }).toBeNull();
        await expect(panel(page)).toBeHidden();
        await page.locator('.load-report-overlay button').first().click().catch(() => undefined);
        await expect.poll(async () => (await hook(page, 'getAlignment')).phase, { timeout: 60_000 }).toBe('done');
        await openPanel(page);
        await expect(state(page)).toHaveText('No Reduced vocal has been made for this project yet.');
        await closePanel(page);

        // And the one that has it, opened over the one without.
        await load(withOne.buffer);
        await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual({ reducedVocal: { voice: 0.35 } });
    });
});

test.describe('@versions each version is a video of its own', () => {
    const CLEARLY = 3, MIN_PSNR = 30;

    test('Full, Reduced vocal and Backing only export by name, with the same pictures at the same times; Full and Backing sound as they did, and the Reduced vocal is the sum', async ({ page }) => {
        test.setTimeout(420_000);
        const spec = await buildProject(page, PAIR);
        await setExportSize(page, 720);
        const base = fileBase(spec.title);
        const kind = await expectedKind(page, { sound: true });
        const fast = { path: 'fast' as const, timeoutSec: 180 };

        // Before there is a Reduced vocal: the two videos as they have always been.
        const fullBefore = await exportFile(page, '#download-full-mix', fast);
        const backingBefore = await exportFile(page, '#download-backing', fast);

        await makeAt(page, 35);
        const { gain } = await allowed(page);

        // The pictures the videos should show: the middle of the third step, and either side of the change to the fourth.
        const timings = await hook(page, 'getTimings');
        const mid = Math.round(((timings[2].start + timings[2].end) / 2) * FPS);
        const change = Math.round(timings[3].start * FPS);
        const png = await hook(page, 'exportFrameAt', 'single', mid / FPS, 720);
        const before = await hook(page, 'exportFrameAt', 'single', (change - 1) / FPS, 720);
        const after = await hook(page, 'exportFrameAt', 'single', (change + 1) / FPS, 720);
        const compare = [
            { frame: mid, png }, { frame: change - 1, png: before }, { frame: change - 1, png: after },
            { frame: change + 1, png: after }, { frame: change + 1, png: before },
        ];

        const full = await exportFile(page, '#download-full-mix', fast);
        await openPanel(page);
        const reduced = await exportFile(page, '#download-reduced', fast);
        // The panel shut as the video began, and the button it was opened from has the focus again.
        await expect(panel(page)).toBeHidden();
        await expect(openButton(page)).toBeFocused();
        const backing = await exportFile(page, '#download-backing', fast);

        // Each file's name says which version it is, and the Reduced vocal's its level.
        expect([full.name, reduced.name, backing.name]).toEqual([`${base}_full.${kind}`, `${base}_reduced_vocal_35.${kind}`, `${base}_backing.${kind}`]);

        // The same pictures at the same times, in all three.
        const seen = [];
        for (const [what, file] of [['Full', full], ['Reduced vocal', reduced], ['Backing only', backing]] as const) {
            const a = await analyseVideo(page, file.buffer, compare);
            expect(a.kind, `${what}: the file is what its name says`).toBe(kind);
            expect(a.psnr[0], `${what}: the middle of step 3 is the picture the app draws there`).toBeGreaterThanOrEqual(MIN_PSNR);
            expect(a.psnr[1] - a.psnr[2], `${what}: step 3 shows until the change`).toBeGreaterThan(CLEARLY);
            expect(a.psnr[3] - a.psnr[4], `${what}: step 4 shows from the change`).toBeGreaterThan(CLEARLY);
            expect(a.audio, `${what}: has sound`).not.toBeNull();
            seen.push(a);
        }
        expect(seen.map((a) => a.video.frames), 'as many pictures in each').toEqual([seen[0].video.frames, seen[0].video.frames, seen[0].video.frames]);
        expect(seen.map((a) => [a.video.width, a.video.height, a.video.first, a.video.last])).toEqual(Array(3).fill([1280, 720, seen[0].video.first, seen[0].video.last]));
        expect(seen.map((a) => a.pcm!.duration), 'as long a sound in each').toEqual(Array(3).fill(seen[0].pcm!.duration));

        // Full and Backing only are, sample for sample, the videos made before there was a Reduced vocal.
        expect(seen[0].pcm!.sha256, 'Full: the full track, as before').toBe((await analyseVideo(page, fullBefore.buffer)).pcm!.sha256);
        expect(seen[2].pcm!.sha256, 'Backing only: the backing track, as before').toBe((await analyseVideo(page, backingBefore.buffer)).pcm!.sha256);
        expect(seen[1].pcm!.sha256).not.toBe(seen[0].pcm!.sha256);
        expect(seen[1].pcm!.sha256).not.toBe(seen[2].pcm!.sha256);

        // The Reduced vocal, as the app hands it to the encoder: 0.35 × full + 0.65 × gain × backing, at every sample.
        const places = [0, 10, 25];
        const f = await track(page, FULL30, places), b = await track(page, BACKING30, places);
        const made = await madeSound(page, places);
        expect(made).toMatchObject({ sampleRate: 44100, channels: 1, length: samplesIn(FULL30) });
        expect(made.peak).toBeGreaterThan(0.05);
        expect(made.peak).toBeLessThanOrEqual(1);
        made.parts.forEach((part: Float32Array, i: number) => {
            expect(part.length).toBe(3 * 44100);
            expect(worst(part, f[i], b[i], 0.35, gain), `from ${places[i]} s`).toBeLessThanOrEqual(TOLERANCE);
        });

        // And as it comes out of the video file. The encoder is not exact, so the three videos' own sounds are compared:
        // what is left of the Reduced vocal once 0.35 of the Full video's sound and 0.65 × gain of the Backing video's
        // are taken away is small beside it, and it is neither of the other two.
        const from = [2, 12, 22];
        const [sf, sr, sb] = [await soundOf(page, full.buffer, from), await soundOf(page, reduced.buffer, from), await soundOf(page, backing.buffer, from)];
        const left: number[] = [], notFull: number[] = [], notBacking: number[] = [];
        from.forEach((_, i) => {
            const rest = new Float32Array(sr[i].length), offFull = new Float32Array(sr[i].length), offBacking = new Float32Array(sr[i].length);
            for (let n = 0; n < rest.length; n++) {
                rest[n] = sr[i][n] - 0.35 * sf[i][n] - 0.65 * gain * sb[i][n];
                offFull[n] = sr[i][n] - sf[i][n];
                offBacking[n] = sr[i][n] - sb[i][n];
            }
            left.push(rms(rest) / rms(sr[i]));
            notFull.push(rms(offFull) / rms(sr[i]));
            notBacking.push(rms(offBacking) / rms(sr[i]));
        });
        await test.info().attach('reduced-vocal-in-the-file', { body: JSON.stringify({ left, notFull, notBacking }), contentType: 'application/json' });
        // Measured in Chromium (WebM, Opus): 1.2% to 1.4% of the Reduced vocal's own level is left; against the Full
        // video's sound alone 53% is, and against the Backing video's 28%. The limits leave room for another encoder.
        for (const share of left) expect(share, 'what is left of the Reduced vocal beside the sum of the other two').toBeLessThan(0.05);
        for (const share of [...notFull, ...notBacking]) expect(share, 'it is not one of the other two').toBeGreaterThan(0.15);
    });
});

test.describe('@versions two tracks that may not be mixed are refused, with the reason', () => {
    /** The panel when the two tracks may not be mixed and no Reduced vocal has been made: the reason, and nothing to press but Close. */
    async function refusedBeforeMade(page: Page, why: Parameters<typeof refusalWords>[0]) {
        expect((await versions(page)).reduced).toEqual({ ok: false, why });
        await openPanel(page);
        await expect(state(page)).toHaveText(refusalWords(why));
        await expect(state(page)).toHaveClass(/align-bad/);
        await expect(make(page)).toBeVisible();
        await expect(make(page)).toBeDisabled();
        await expect(page.locator('#versions-level')).toBeHidden();
        await expect(video(page)).toBeHidden();
        // A script can press a button a person cannot: nothing is made that way either.
        await make(page).evaluate((el: HTMLButtonElement) => { el.disabled = false; el.click(); });
        expect(await kept(page)).toBeNull();
        await closePanel(page);
        expect(await kept(page)).toBeNull();
    }

    test('a backing track with a part missing', async ({ page }) => {
        await buildProject(page, withBacking('audio/song30-backing-missing8-44k.wav'));
        await refusedBeforeMade(page, 'partial');
        expect(refusalWords('partial')).toBe('Part of the backing track does not match the full track, so the two cannot be mixed.');
    });

    test('another song\'s backing track', async ({ page }) => {
        await buildProject(page, withBacking('audio/other30-backing-44k.wav'));
        await refusedBeforeMade(page, 'incompatible');
        expect(refusalWords('incompatible')).toBe('The backing track does not sound like the same recording as the full track, so the two cannot be mixed.');
    });

    test('a backing track 350 ms late: refused until it is lined up, then mixed from where the check measured it; refused again once the correction is given up', async ({ page }) => {
        await buildProject(page, withBacking(LATE30));
        // A project just made has a sure correction applied by itself: taken back, the two tracks do not line up.
        await expect.poll(async () => (await hook(page, 'getAlignment')).held).toMatchObject({ offsetSec: 0.35 });
        await page.locator('#btn-align-undo').click();
        await refusedBeforeMade(page, 'not-lined-up');
        expect(refusalWords('not-lined-up')).toBe('The backing track does not line up with the full track yet. Line it up first, then make the Reduced vocal.');

        // Lined up: it may be made, and the backing track is read where the check measured it, to the sample.
        await page.locator('#btn-align-apply').click();
        const reduced = await allowed(page);
        expect(reduced).toMatchObject({ byEar: false, place: { driftPpm: 0 } });
        expect(Math.round(reduced.place.offsetSec * 44100)).toBe(15435);   // 350 ms at 44.1 kHz
        await makeAt(page, 35);
        const places = [0, 10, 25];
        // The late track, read 350 ms on: the same moments of the song as the full track's.
        const f = await track(page, FULL30, places), b = await track(page, LATE30, places.map((at) => at + 0.35));
        const made = await madeSound(page, places);
        made.parts.forEach((part: Float32Array, i: number) => expect(worst(part, f[i], b[i], 0.35, reduced.gain), `from ${places[i]} s`).toBeLessThanOrEqual(TOLERANCE));
        // And so the same sound as the pair that lines up gives, to the last bit or two of a 16-bit file.
        const inStep = await track(page, BACKING30, places);
        made.parts.forEach((part: Float32Array, i: number) => expect(worst(part, f[i], inStep[i], 0.35, reduced.gain), `from ${places[i]} s, against the track in step`).toBeLessThanOrEqual(2 / 32768));

        // Heard in the panel, the backing track is read at the same place: eight seconds of it in step with the full track's.
        await openPanel(page);
        await page.locator('#versions-from').fill('5');
        await page.locator('#btn-versions-hear').click();
        await expect.poll(async () => (await hook(page, 'getVersionsHear'))!.levels !== null, { timeout: 30_000 }).toBe(true);
        const heard = (await hook(page, 'getVersionsHear'))!;
        expect(heard.place).toEqual(reduced.place);
        expect(heard.levels!.backing).toHaveLength(32);
        expect(near(heard.levels!.full, quarterLevels('song30-full-44k', 5, 32)), 'the full track from 5 s').toBeLessThan(0.03);
        expect(near(heard.levels!.backing, quarterLevels('song30-backing-44k', 5, 32)), 'the backing track, in step, from 5 s').toBeLessThan(0.03);
        expect(near(heard.levels!.backing, quarterLevels('song30-backing-late350-44k', 5, 32)), 'not the late track as its file has it').toBeGreaterThan(0.05);
        await closePanel(page);

        // The correction given up with the version made: the project still has its Reduced vocal, and it cannot be made.
        await page.locator('#btn-align-open').click();
        await page.locator('#btn-align-zero').click();
        await page.locator('#btn-align-accept').click();
        await page.locator('#btn-align-close').click();
        expect((await hook(page, 'getAlignment')).held).toBeNull();
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        expect((await versions(page)).reduced).toEqual({ ok: false, why: 'not-lined-up' });
        await openPanel(page);
        await expect(state(page)).toHaveText('This project has a Reduced vocal, with the singing at 35% of its level, but it cannot be made now. '
            + 'The backing track does not line up with the full track yet. Line it up first, then make the Reduced vocal.');
        await expect(page.locator('#versions-level')).toBeHidden();
        await expect(video(page)).toBeVisible();
        await expect(video(page)).toBeDisabled();
        await expect(remove(page)).toBeEnabled();
        // Pressed by a script all the same, no video starts: the panel stays, and nothing is rendering.
        await video(page).evaluate((el: HTMLButtonElement) => { el.disabled = false; el.click(); });
        await expect(panel(page)).toBeVisible();
        await expect(page.locator('#rendering-overlay')).toBeHidden();
        await closePanel(page);
        // Asked of the app itself, it is not mixed.
        expect(await hook(page, 'getReducedSound', 44100, [0], 1)).toEqual({ ok: false, kind: 'not-mixed', cause: 'not-lined-up' });
    });

    test('a check that is not sure: lined up by ear, then listened to and marked, and then the mix says it rests on an ear', async ({ page }) => {
        // Eight seconds of backing track under thirty of song: the check finds a place for it and is not sure of it.
        await buildProject(page, withBacking('audio/song8-backing-44k.wav'));
        const check = (await hook(page, 'getAlignment')).check!;
        expect(['offset', 'drift']).toContain(check.status);
        expect(check.confidence).toBeLessThan(0.5);
        await refusedBeforeMade(page, 'not-lined-up');

        // The teacher sets a correction by ear: the tracks are lined up, and still nobody has said they are one recording.
        await page.locator('#btn-align-open').click();
        await page.locator('#align-panel [data-align-nudge="0.001"]').click();
        await page.locator('#btn-align-accept').click();
        await page.locator('#btn-align-close').click();
        await refusedBeforeMade(page, 'unsure');
        expect(refusalWords('unsure')).toBe('The check is not sure that these two tracks are the same recording. Listen to them together (Check by ear), and tick that they line up, before they are mixed.');

        // Listened to, and marked: the teacher's word. The mix is made where the teacher put the track, and says so.
        await page.locator('#btn-align-open').click();
        await page.locator('#align-checked').check();
        await page.locator('#btn-align-close').click();
        expect((await versions(page)).reduced).toMatchObject({ ok: true, byEar: true, place: { offsetSec: 0.001, driftPpm: 0 } });
        await openPanel(page);
        await make(page).click();
        await expect(state(page)).toHaveText('The singing is at 50% of its level.');
        await expect(page.locator('#versions-caution')).toBeVisible();
        await expect(page.locator('#versions-caution')).toHaveText(BY_EAR_WORDS);
    });

    test('a check still running, and one that could not be made', async ({ page }) => {
        await buildProject(page, PAIR);
        await makeAt(page, 35);
        // While the two tracks are compared again, they are not mixed on the last answer.
        const during = await page.evaluate(async () => {
            const hooks = (window as any).__seesongTest;
            const running = hooks.alignRecheck();
            const seen = { reduced: hooks.getVersions().reduced, sound: await hooks.getReducedSound(44100, [0], 1) };
            await running;
            return seen;
        });
        expect(during.reduced).toEqual({ ok: false, why: 'checking' });
        expect(during.sound).toEqual({ ok: false, kind: 'not-mixed', cause: 'checking' });
        expect(refusalWords('checking')).toBe('The two tracks are being compared. A Reduced vocal can be made once that is done.');
        expect((await versions(page)).reduced.ok).toBe(true);

        // With its panel open meanwhile: it says so, and says the level again once the check has answered.
        const said = await page.evaluate(async () => {
            const hooks = (window as any).__seesongTest;
            const running = hooks.alignRecheck();
            (document.getElementById('btn-versions-open') as HTMLElement).click();
            const during = document.getElementById('versions-state')!.textContent;
            const hidden = (document.getElementById('versions-level') as HTMLElement).hidden;
            await running;
            return { during, hidden };
        });
        expect(said).toEqual({
            during: `This project has a Reduced vocal, with the singing at 35% of its level, but it cannot be made now. ${refusalWords('checking')}`,
            hidden: true,
        });
        await expect(state(page)).toHaveText('The singing is at 35% of its level.');
        await expect(page.locator('#versions-level')).toBeVisible();
        await expect(video(page)).toBeEnabled();
        await closePanel(page);

        // A browser that will not start the check's Worker: the comparison cannot be made, and nothing is mixed without it.
        await page.evaluate(async () => {
            (window as any).Worker = class { constructor() { throw new Error('no Worker here'); } };
            await (window as any).__seesongTest.alignRecheck();
        });
        expect((await hook(page, 'getAlignment')).phase).toBe('failed');
        expect((await versions(page)).reduced).toEqual({ ok: false, why: 'unchecked' });
        await openPanel(page);
        await expect(state(page)).toHaveText(`This project has a Reduced vocal, with the singing at 35% of its level, but it cannot be made now. ${refusalWords('unchecked')}`);
        expect(refusalWords('unchecked')).toBe('The two tracks could not be compared, so they cannot be mixed.');
        await expect(video(page)).toBeDisabled();
        await closePanel(page);
        expect(await hook(page, 'getReducedSound', 44100, [0], 1)).toEqual({ ok: false, kind: 'not-mixed', cause: 'unchecked' });
    });

    test('a project with one track, and a board made from cards, are not offered one', async ({ page }) => {
        await buildProject(page, { ...loadSpec('basic'), audio: { full: FULL30 } });
        await expect(page.locator('#align-strip')).toBeHidden();
        await expect(openButton(page)).toBeHidden();
        expect(await versions(page)).toMatchObject({ applies: false, reduced: { ok: false, why: 'one-track' } });
        expect(refusalWords('one-track')).toBe('A Reduced vocal mixes the full track with the backing track, and this project has only one of them.');

        // A board made from cards has the two tracks the app makes for it: its Full and Backing videos, and no third.
        await page.goto('/resource-creator-rhythm/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        for (const name of MADE_CARDS) await page.locator('#resource-tray').getByRole('button', { name: new RegExp(`^Place ${name}\\b`) }).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('#download-full-mix')).toBeVisible();
        await expect(page.locator('#download-backing')).toBeVisible();
        await expect(page.locator('#align-strip')).toBeHidden();
        await expect(openButton(page)).toBeHidden();
        expect(await versions(page)).toMatchObject({ applies: false, reduced: { ok: false, why: 'one-track' } });
        expect(await kept(page)).toBeNull();
        const saved = await saveProject(page);
        expect('versions' in saved.json).toBe(false);
    });
});

test.describe('@versions hearing it before the video is made', () => {
    test('the two tracks at the mix\'s own gains, from where the preview is; the level moves while it plays; and the sound stops with the panel', async ({ page }) => {
        await buildProject(page, PAIR);
        const reduced = await allowed(page);
        const preview = () => page.evaluate(() => {
            const player = document.getElementById('sync-audio-player') as HTMLAudioElement;
            return { at: player.currentTime, paused: player.paused };
        });
        const previewSec = (await preview()).at;
        await openPanel(page);
        await make(page).click();

        // Eight seconds, from where the preview is, and anywhere that leaves them room.
        const from = page.locator('#versions-from');
        const start = Math.min(22, Math.floor(previewSec));
        await expect(from).toHaveAttribute('max', '22');
        await expect(from).toHaveValue(String(start));
        const hearing = async () => (await hook(page, 'getVersionsHear'))!;
        expect(await hearing()).toMatchObject({ playing: false, playedFrom: null, seconds: 8, voice: 0.5, levels: null });

        // The preview is playing: hearing the mix stops it, since two sounds at once tell nobody anything.
        await page.evaluate(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).play());
        expect((await preview()).paused).toBe(false);
        const hear = page.locator('#btn-versions-hear');
        await hear.click();
        await expect(hear).toHaveText('Stop');
        await expect(hear).toHaveAttribute('aria-pressed', 'true');
        expect((await preview()).paused).toBe(true);
        // Sound is running: the player's clock moves.
        await expect.poll(async () => (await hearing()).clock, { timeout: 20_000 }).toBeGreaterThan(0.2);
        let h = await hearing();
        expect(h).toMatchObject({ playing: true, playedFrom: start, place: reduced.place });
        expect(h.gains.full).toBeCloseTo(0.5, 6);
        expect(h.gains.backing).toBeCloseTo(0.5 * reduced.gain, 6);

        // The level moves under the sound: the gains follow at once, and the version follows when the slider is let go.
        await voice(page).fill('35');
        h = await hearing();
        expect(h).toMatchObject({ playing: true, voice: 0.35 });
        expect(h.gains.full).toBeCloseTo(0.35, 6);
        expect(h.gains.backing).toBeCloseTo(0.65 * reduced.gain, 6);
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });

        // While the slider is held (it has moved and is not let go): the level is said and heard, and the version waits.
        await voice(page).evaluate((el: HTMLInputElement) => { el.value = '60'; el.dispatchEvent(new Event('input', { bubbles: true })); });
        await expect(page.locator('#versions-voice-value')).toHaveText('60%');
        await expect(voice(page)).toHaveAttribute('aria-valuetext', '60 percent of its level');
        h = await hearing();
        expect(h.voice).toBe(0.6);
        expect(h.gains.full).toBeCloseTo(0.6, 6);
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.35 } });
        await voice(page).evaluate((el: HTMLInputElement) => el.dispatchEvent(new Event('change', { bubbles: true })));
        expect(await kept(page)).toEqual({ reducedVocal: { voice: 0.6 } });

        // Another place: it plays from there, those eight seconds of each track.
        await from.fill('5');
        await expect(page.locator('#versions-from-value')).toHaveText('0:05 to 0:13');
        await expect.poll(async () => (await hearing()).playedFrom).toBe(5);
        h = await hearing();
        expect(h.playing).toBe(true);
        expect(h.levels!.full).toHaveLength(32);
        expect(near(h.levels!.full, quarterLevels('song30-full-44k', 5, 32)), 'the full track from 5 s').toBeLessThan(0.03);
        expect(near(h.levels!.backing, quarterLevels('song30-backing-44k', 5, 32)), 'the backing track from 5 s').toBeLessThan(0.03);
        expect(near(h.levels!.full, quarterLevels('song30-full-44k', 5.5, 32)), 'and not from half a second on').toBeGreaterThan(0.2);

        // It goes round: past its eight seconds, neither track has run out.
        const began = h.clock;
        await expect.poll(async () => (await hearing()).clock - began, { timeout: 30_000 }).toBeGreaterThan(8.4);
        expect(await hearing()).toMatchObject({ playing: true, ended: 0 });

        // Stopped by its button; and, playing again, by the panel shutting, which lets the player go.
        await hear.click();
        await expect(hear).toHaveText('Hear it');
        expect(await hearing()).toMatchObject({ playing: false, playedFrom: null });
        await hear.click();
        await expect.poll(async () => (await hearing()).playing).toBe(true);
        expect((await hearing()).players).toBe(1);
        await page.keyboard.press('Escape');
        await expect(panel(page)).toBeHidden();
        // The browser tells the page that a dialog has shut a moment after shutting it, so the sound is waited for.
        await expect.poll(hearing, 'the sound stops as the panel shuts').toMatchObject({ playing: false, clock: 0, levels: null });
        await expect.poll(async () => (await hearing()).players, { message: 'the player is closed, not only forgotten' }).toBe(0);

        // Stopped, too, by removing the version it was the sound of.
        await openPanel(page);
        await hear.click();
        await expect.poll(async () => (await hearing()).playedFrom, { timeout: 20_000 }).not.toBeNull();
        await remove(page).click();
        expect((await hearing()).playing).toBe(false);
        await expect(hear).toBeHidden();

        // And by the view changing under the panel, as only a script can do it: the panel shuts and its sound with it.
        await make(page).click();
        await hear.click();
        await expect.poll(async () => (await hearing()).playedFrom, { timeout: 20_000 }).not.toBeNull();
        await page.evaluate(() => (document.getElementById('back-to-sync-from-result') as HTMLElement).click());
        await expect(panel(page)).toBeHidden();
        await expect.poll(hearing, 'the sound stops as the panel shuts').toMatchObject({ playing: false, clock: 0 });
    });
});
