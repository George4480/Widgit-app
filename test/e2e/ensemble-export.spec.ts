// The files made of a piece, by Export on the Ensemble page (src/ensemble/export-sheet.ts is the sheet;
// src/teach/arrangement-resources.ts says which files a piece has; src/ensemble/make-video.ts makes one, of the pictures
// that src/ensemble/film.ts draws and the piece's own sound).
//
// A file is made here as a teacher makes it, with a press, and then read back: how large its picture is, how many frames
// it has, which beat each frame shows, and where its sound lies against the sound it was made from. What a frame should
// show and what should be heard are asked of the page itself, which paints and mixes them without making a file.
//
// What is proved here is done in a real browser on a built copy of the app. No file here is watched or heard by a person,
// and none is played on a tablet, a phone or a classroom's screen.
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { analyseVideo, containerOf, expectedKind, frameCount, SOURCE_LAG_MAX, SOURCE_MIN_CORR, trackCounts, type VideoAnalysis } from './support/exports';
import { expect, test } from './support/test';

type Hear = { only: string } | { without: string } | null;

/** The example piece: 80 beats a minute, four beats counted in, eight beats long. */
const TEMPO = 80, COUNT_IN = 4, BEATS = 8, FPS = 30;
/** The frames of one beat: 22.5 of them. */
const PER_BEAT = (FPS * 60) / TEMPO;
/**
 * The beat a frame shows, written out here and not taken from the app: the one sounding in the middle of the frame's time,
 * and the beat before where that middle falls just between two. Below 0 is the count-in, and BEATS the piece's end.
 */
const beatOf = (frame: number): number => Math.min(Math.ceil((frame + 0.5) / PER_BEAT) - 1 - COUNT_IN, BEATS);
/**
 * By how much a frame is to be nearer the picture of its own beat than that of the beat next to it, in decibels. Measured
 * in Chromium: 38 to 45 against its own and 18 to 21 against the other, so 19 to 25 between them.
 */
const NEARER = 10;
/** Longer than a browser takes two presses in one place for a pair (half a second): the next press is one of its own. */
const PAUSE = 700;
/** The last frame that shows the beat before `beat`, and the first that shows `beat`. */
const turnTo = (beat: number): [number, number] => {
    const first = Math.ceil((beat + COUNT_IN) * PER_BEAT - 0.5 + 1e-9);
    return [first - 1, first];
};

const heads = (page: Page) => page.locator('.ens-head');
const told = (page: Page) => page.locator('.ens-told:visible');
const exportTile = (page: Page) => page.getByRole('button', { name: 'Export: videos to save' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Export' });
const row = (page: Page, whose: string) => sheet(page).getByRole('group', { name: whose, exact: true });
const offer = (page: Page, whose: string, word: 'Video' | 'Alone' | 'Without') => row(page, whose).getByRole('button', { name: new RegExp(`^${word}: `) });

/** The Ensemble page with the example piece of four parts on it. */
async function example(page: Page): Promise<void> {
    await page.goto('/ensemble/');
    await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
    await page.evaluate(() => (window as any).__seesongTest.ensemble.fixture?.());
    await page.getByRole('button', { name: /^Example/ }).click();
    await expect(heads(page)).toHaveCount(4);
}
async function openSheet(page: Page): Promise<void> {
    await exportTile(page).click();
    await expect(sheet(page)).toBeVisible();
}
/**
 * What writes a video's file does not come until it is let go, so that what is pressed meanwhile waits behind the first
 * however quick the machine is. (With the sheet open it is the one script still to come.)
 */
async function makerHeld(page: Page): Promise<() => void> {
    let letGo!: () => void;
    const held = new Promise<void>((resolve) => { letGo = resolve; });
    await page.route('**/assets/*.js', async (route) => { await held; await route.continue(); });
    return letGo;
}
/** Press a file's tile, and take the file the device is given. */
async function made(page: Page, whose: string, word: 'Video' | 'Alone' | 'Without'): Promise<{ name: string; bytes: Buffer }> {
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), offer(page, whose, word).click()]);
    return { name: download.suggestedFilename(), bytes: await readFile((await download.path())!) };
}
/** What a video of the piece on the page should show at each of `beats`, and the sound it should be made from. */
async function wanted(page: Page, hear: Hear, beats: readonly number[]): Promise<{ pictures: string[]; seconds: number; wav: Buffer }> {
    const { pictures, seconds, wav } = await page.evaluate(({ hear, beats }) => (window as any).__seesongTest.ensemble.film(hear, beats), { hear, beats });
    return { pictures, seconds, wav: Buffer.from(wav, 'base64') };
}
const partId = (page: Page, name: string): Promise<string> => page.evaluate((n) => (window as any).__seesongTest.ensemble.piece().parts.find((p: { name: string }) => p.name === n).id, name);

/** How loud a WAV file of one channel and 16 bits is in each tenth of a second, as the analysis says it of a video's sound. */
function envelopeOf(wav: Buffer, rate = 44100): number[] {
    const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) >> 1);
    const win = Math.round(rate / 10), out: number[] = [];
    for (let s = 0; s < samples.length; s += win) {
        const e = Math.min(samples.length, s + win);
        let sq = 0;
        for (let i = s; i < e; i++) sq += (samples[i] / 32768) ** 2;
        out.push(Math.sqrt(sq / (e - s)));
    }
    return out;
}
/** How far two such lists are from one another, a window with a window, on average. */
const apart = (a: readonly number[], b: readonly number[]): number => {
    const n = Math.min(a.length, b.length);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i]);
    return sum / n;
};

/**
 * Put a made video beside what it should be: at each turn of the beat that is named, the last frame of the beat before
 * and the first of the beat itself, each against the picture of both. A frame is nearer its own beat's picture.
 */
async function readBack(page: Page, bytes: Buffer, hear: Hear, turns: readonly number[]): Promise<{ a: VideoAnalysis; want: Awaited<ReturnType<typeof wanted>>; nearer: number[] }> {
    const frames = turns.flatMap((beat) => turnTo(beat));
    const beats = [...new Set(frames.map(beatOf))];
    const want = await wanted(page, hear, beats);
    const picture = (beat: number): string => want.pictures[beats.indexOf(beat)];
    /** The beat next to a frame's own, on the other side of the turn it stands at. */
    const other = (frame: number, i: number): number => beatOf(frames[i % 2 === 0 ? i + 1 : i - 1]);
    const a = await analyseVideo(page, bytes, frames.flatMap((frame, i) => [{ frame, png: picture(beatOf(frame)) }, { frame, png: picture(other(frame, i)) }]), { source: want.wav });
    return { a, want, nearer: frames.map((_, i) => a.psnr[2 * i] - a.psnr[2 * i + 1]) };
}

test.describe('a piece\'s videos, made and read back @ensemble-export', () => {
    test.beforeEach(({ context }) => { context.setDefaultTimeout(30_000); });

    test('the whole band: the picture\'s size, how long it is, the beat each frame shows, and its sound where the piece\'s is', async ({ page }) => {
        await example(page);
        await openSheet(page);
        const { name, bytes } = await made(page, 'All the parts', 'Video');
        const kind = await expectedKind(page, { sound: true });
        expect(containerOf(bytes)).toBe(kind);
        expect(name).toBe(`Example piece.${kind}`);

        // The turns of the beat: into the piece, into beat five (the bells come in), into beat six, and out of the piece.
        const { a, want, nearer } = await readBack(page, bytes, null, [0, 4, 5, BEATS]);
        expect([a.video.width, a.video.height]).toEqual([1280, 720]);
        expect(a.video.frames).toBe(frameCount(want.seconds));
        expect(a.video.first).toBe(0);
        // It is as long as the piece with its count-in, and what rings after it.
        expect(want.seconds).toBeGreaterThan(((COUNT_IN + BEATS) * 60) / TEMPO);
        expect(want.seconds).toBeLessThan(((COUNT_IN + BEATS) * 60) / TEMPO + 4);
        for (const [i, by] of nearer.entries()) expect(by, `frame ${i} is nearer the picture of its own beat than of the beat next to it`).toBeGreaterThan(NEARER);
        expect(Math.abs(a.sourceLag!.sec), 'the sound is where the piece\'s is').toBeLessThanOrEqual(SOURCE_LAG_MAX);
        expect(a.sourceLag!.corr).toBeGreaterThanOrEqual(SOURCE_MIN_CORR);
        expect(Math.abs(a.pcm!.duration - want.seconds), 'the sound is as long as the picture').toBeLessThan(0.1);
    });

    test('what Play gives to be heard is what a video is made from: as long, every beat at its time, and as loud in each', async ({ page }) => {
        await example(page);
        const play = page.locator('.ens-play');
        await play.click();
        await expect.poll(() => page.evaluate(() => (window as any).__seesongTest.ensemble.played()?.nth ?? 0)).toBe(1);
        const played: { from: number; hear: Hear; seconds: number; beats: { beat: number; at: number; peak: number }[] } = await page.evaluate(() => (window as any).__seesongTest.ensemble.played());
        await play.click();
        const { wav, seconds } = await wanted(page, null, []);
        const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) >> 1);
        expect(played.hear).toBe(null);
        expect(played.seconds).toBeCloseTo(seconds, 4);
        expect(samples.length).toBe(Math.round(seconds * 44100));
        // The count-in's four beats and the piece's eight, three quarters of a second apart from the very start.
        expect(played.beats.map((b) => b.beat)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7]);
        for (const [i, b] of played.beats.entries()) expect(b.at, `beat ${b.beat} of what Play gives`).toBeCloseTo((i * 60) / TEMPO, 6);
        // As loud in each beat as the video's sound is there. The file here holds 16 bits of each sample, and a full sample as
        // 32767 of 32768: so to within two steps of those.
        const peak = (from: number, to: number): number => {
            let most = 0;
            for (let i = Math.round(from * 44100); i < Math.min(samples.length, Math.round(to * 44100)); i++) most = Math.max(most, Math.abs(samples[i]) / 32768);
            return most;
        };
        for (const [i, b] of played.beats.entries()) {
            const to = i + 1 < played.beats.length ? played.beats[i + 1].at : seconds;
            expect(Math.abs(b.peak - peak(b.at, to)), `how loud beat ${b.beat} is`).toBeLessThan(2 / 32768);
            expect(b.peak, `beat ${b.beat} is heard`).toBeGreaterThan(0.05);
        }
    });

    for (const [word, hearOf, said] of [
        ['Alone', (id: string): Hear => ({ only: id }), 'by itself'],
        ['Without', (id: string): Hear => ({ without: id }), 'left out'],
    ] as const) {
        test(`the bells ${said}: as long as the whole piece and in time with it, and what is heard is that`, async ({ page }) => {
            await example(page);
            const bells = await partId(page, 'Bells'), hear = hearOf(bells);
            await openSheet(page);
            const { name, bytes } = await made(page, 'Bells', word);
            const kind = await expectedKind(page, { sound: true });
            expect(name).toBe(word === 'Alone' ? `Example piece - Bells alone.${kind}` : `Example piece - without Bells.${kind}`);

            const { a, want, nearer } = await readBack(page, bytes, hear, [0, 4, BEATS]);
            const whole = await wanted(page, null, []);
            expect(want.seconds, 'as long as the whole piece').toBe(whole.seconds);
            expect(a.video.frames).toBe(frameCount(whole.seconds));
            for (const [i, by] of nearer.entries()) expect(by, `frame ${i} is nearer the picture of its own beat than of the beat next to it`).toBeGreaterThan(NEARER);
            expect(Math.abs(a.sourceLag!.sec)).toBeLessThanOrEqual(SOURCE_LAG_MAX);
            expect(a.sourceLag!.corr).toBeGreaterThanOrEqual(SOURCE_MIN_CORR);
            // What is heard is this file's own sound, and not the whole band's: it is ten times nearer the one than the other.
            // (Measured in Chromium: 400 times for the bells alone, and 40 with them left out, which changes least.)
            const own = envelopeOf(want.wav), all = envelopeOf(whole.wav);
            expect(apart(a.pcm!.envelope, own) * 10, 'its sound is its own, and not the whole band\'s').toBeLessThan(apart(a.pcm!.envelope, all));
        });
    }
});

test.describe('Export in every browser @ensemble-export', () => {
    test('the sheet opens, and the whole band\'s video is made or the sheet says that this browser cannot make one', { tag: '@smoke' }, async ({ page }) => {
        test.setTimeout(120_000);
        await example(page);
        await openSheet(page);
        await expect(sheet(page).getByRole('group')).toHaveCount(5);
        // In every browser the focus is on the sheet's name, and not on Close: a key still held from opening it shuts nothing.
        await expect(sheet(page).getByRole('heading', { name: 'Export', exact: true })).toBeFocused();
        const whole = offer(page, 'All the parts', 'Video'), foot = sheet(page).locator('.ens-told');
        // Whether it can is known a moment after the sheet opens: then the tile is on, or off with the reason at the foot.
        const can = await page.evaluate(() => typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined');
        if (!can) {
            await expect(foot).toHaveText('This browser cannot make a video with sound. Press Save, and open the piece in Chrome or Edge on a computer.');
            await expect(whole).toHaveAttribute('aria-disabled', 'true');
            return;
        }
        const told = foot.filter({ hasText: 'cannot make a video' });
        const download = page.waitForEvent('download', { timeout: 100_000 }).then((d) => d, () => null);
        await page.waitForTimeout(1000);
        if (await told.count() > 0) {
            // It has the encoders, and none of them takes this picture and sound: that is said too.
            await expect(whole).toHaveAttribute('aria-disabled', 'true');
            return;
        }
        await whole.click();
        const file = await download;
        expect(file, 'a file was given to the device').not.toBeNull();
        const bytes = await readFile((await file!.path())!);
        const { kind, frames, sound } = trackCounts(bytes);
        expect(file!.suggestedFilename()).toBe(`Example piece.${kind}`);
        expect(frames, 'it has every frame of nine and six tenths of a second').toBe(288);
        expect(sound, 'and sound').toBeGreaterThan(0);
    });
});

test.describe('the Export sheet @ensemble-export', () => {
    test.beforeEach(({ context }) => { context.setDefaultTimeout(30_000); });

    const close = (page: Page) => sheet(page).getByRole('button', { name: 'Close', exact: true });
    const stop = (page: Page) => sheet(page).getByRole('button', { name: 'Stop: make no more' });
    const foot = (page: Page) => sheet(page).locator('.ens-told');
    const status = (page: Page) => sheet(page).getByRole('status');
    const tilesOf = (page: Page, whose: string) => row(page, whose).getByRole('button').evaluateAll((all) => all.map((b) => `${b.querySelector('.ens-word')!.textContent} | ${b.getAttribute('aria-label')} | ${(b as HTMLElement).dataset.file}`));
    const playing = (page: Page): Promise<boolean> => page.evaluate(() => (window as any).__seesongTest.ensemble.playing().playing);
    /** The names of the files the device is given, in the order they come. */
    function downloads(page: Page): string[] {
        const names: string[] = [];
        page.on('download', (d) => names.push(d.suggestedFilename()));
        return names;
    }
    /**
     * The browser takes the sound of the next file and gives nothing back until it is let go, as a slow one may for seconds.
     * The renderer waits for it there, and sees nothing of a stop meanwhile. The file after that one is made as ever.
     */
    async function holdSound(page: Page): Promise<{ readonly taken: () => Promise<unknown>; readonly letGo: () => Promise<void> }> {
        await page.evaluate(() => {
            const flush = AudioEncoder.prototype.flush;
            AudioEncoder.prototype.flush = function (this: AudioEncoder) {
                AudioEncoder.prototype.flush = flush;
                return new Promise<void>((give) => { (window as any).__letGo = give; }).then(() => flush.call(this));
            };
        });
        return { taken: () => page.waitForFunction(() => !!(window as any).__letGo), letGo: () => page.evaluate(() => (window as any).__letGo()) };
    }
    /** Put the piece on the page changed: a piece that no press here makes in one step. */
    const change = (page: Page, how: string): Promise<void> => page.evaluate((body) => {
        const hook = (window as any).__seesongTest.ensemble, arr = hook.piece();
        // eslint-disable-next-line @typescript-eslint/no-implied-eval
        hook.put(new Function('arr', body)(arr));
    }, how);

    test('it opens over the page with a row for all the parts and a row for each, and each tile says what its file is', async ({ page }) => {
        await example(page);
        await exportTile(page).focus();
        await page.keyboard.press('Enter');
        await expect(sheet(page)).toBeVisible();
        await expect(sheet(page).getByRole('heading', { name: 'Export', exact: true })).toBeFocused();
        expect(await sheet(page).getByRole('group').evaluateAll((all) => all.map((g) => g.getAttribute('aria-label')))).toEqual(['All the parts', 'Drum', 'Tune', 'Bells', 'Fruit']);
        expect(await tilesOf(page, 'All the parts')).toEqual(['Video | Video: the whole piece, with all the parts | Example piece']);
        for (const name of ['Drum', 'Tune', 'Bells', 'Fruit']) {
            expect(await tilesOf(page, name)).toEqual([
                `Alone | Alone: a video of "${name}" by itself, in time with the piece | Example piece - ${name} alone`,
                `Without | Without: a video of the whole piece, without the sound of "${name}" | Example piece - without ${name}`,
            ]);
        }
        // Nothing is being made, so nothing is said of that, and no tile is off.
        await expect(stop(page)).toBeHidden();
        await expect(foot(page)).toBeHidden();
        await expect(sheet(page).locator('button[aria-disabled="true"]')).toHaveCount(0);

        // The page under it does nothing by its keys: Space plays nothing.
        await page.keyboard.press('Space');
        expect(await playing(page)).toBe(false);
        // Close shuts it, and the focus is on Export again; and so does Escape.
        await close(page).click();
        await expect(sheet(page)).toHaveCount(0);
        await expect(exportTile(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(sheet(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toHaveCount(0);
        await expect(exportTile(page)).toBeFocused();
    });

    test('a piece that is playing stops as Export is pressed', async ({ page }) => {
        await example(page);
        await page.locator('.ens-play').click();
        await expect.poll(() => playing(page)).toBe(true);
        await openSheet(page);
        expect(await playing(page)).toBe(false);
    });

    test('a piece of one part has one row, that part\'s, and one file', async ({ page }) => {
        await example(page);
        await change(page, 'return { ...arr, parts: arr.parts.slice(0, 1) };');
        await expect(heads(page)).toHaveCount(1);
        await openSheet(page);
        expect(await sheet(page).getByRole('group').evaluateAll((all) => all.map((g) => g.getAttribute('aria-label')))).toEqual(['Drum']);
        expect(await tilesOf(page, 'Drum')).toEqual(['Video | Video: the whole piece | Example piece']);
    });

    test('a file that would hold nothing it is for is off, and a press on it says why and makes nothing', async ({ page }) => {
        await example(page);
        // The drum is as quiet as a file can say (no setting here makes it so: a part that is silenced keeps its level, and is
        // heard by itself all the same). Of the others only the tune is heard.
        await change(page, 'return { ...arr, parts: arr.parts.map((p, i) => ({ ...p, sound: { ...p.sound, volume: i === 0 ? 0 : p.sound.volume, muted: i !== 1 } })) };');
        const got = downloads(page);
        await openSheet(page);
        await expect(offer(page, 'Drum', 'Alone')).toHaveAttribute('aria-disabled', 'true');
        await expect(offer(page, 'Tune', 'Without')).toHaveAttribute('aria-disabled', 'true');
        await expect(offer(page, 'Tune', 'Alone')).toHaveAttribute('aria-disabled', 'false');
        // A tile that is off is still pressed, as a teacher would press it: the browser does not hold it back.
        await offer(page, 'Drum', 'Alone').click({ force: true });
        await expect(foot(page)).toHaveText('"Drum" makes no sound. Choose how loud it is, in its settings.');
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        await offer(page, 'Tune', 'Without').click({ force: true });
        await expect(foot(page)).toHaveText('No part is heard with "Tune" left out.');
        await expect(stop(page)).toBeHidden();
        await page.waitForTimeout(1500);
        expect(got).toEqual([]);
    });

    test('several pressed are made one at a time in the order they were pressed; one that waits is taken out by a second press', async ({ page }) => {
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const kind = await expectedKind(page, { sound: true });
        const whole = offer(page, 'All the parts', 'Video'), alone = offer(page, 'Drum', 'Alone'), without = offer(page, 'Drum', 'Without');
        const letGo = await makerHeld(page);
        await whole.click();
        await alone.click();
        await without.click();
        await expect(whole).toHaveAttribute('aria-description', 'Being made');
        await expect(alone).toHaveAttribute('aria-description', 'Waiting. Pressed again, it is taken out.');
        await expect(without).toHaveAttribute('aria-description', 'Waiting. Pressed again, it is taken out.');
        await expect(status(page)).toHaveText(/^"Example piece - without Drum" waits its turn\./);
        // What is being made is named at the foot, with how far it has got, and Stop beside it.
        await expect(sheet(page).locator('.ens-export-name')).toHaveText('Example piece');
        await expect(sheet(page).getByRole('progressbar', { name: 'Making "Example piece"' })).toBeVisible();
        await expect(stop(page)).toBeVisible();
        // A press on what is being made stops nothing, and says so; a press on one that waits takes it out.
        await whole.click();
        await expect(status(page)).toHaveText(/^"Example piece" is being made\./);
        await without.click();
        await expect(status(page)).toHaveText(/^"Example piece - without Drum" is taken out\./);
        await expect(without).toHaveAttribute('aria-description', '');
        letGo();

        // How far it has got is shown as it goes. (Read from the bar itself, in sight or not: it is put away between two files.)
        await expect.poll(() => page.evaluate(() => (document.querySelector('dialog.ens-export progress') as HTMLProgressElement).value), { timeout: 30_000 }).toBeGreaterThan(0);

        // The first is saved, and what kind of file it is is said with it, once: a WebM is not what most players open.
        await expect.poll(() => got, { timeout: 90_000 }).toContain(`Example piece.${kind}`);
        const NOTE = kind === 'webm' ? ' Saved as a WebM video, because this browser can\'t make this video as MP4.' : '';
        if (got.length === 1) await expect(foot(page)).toContainText(`Saved in this device's downloads as "Example piece.${kind}".${NOTE}`);
        await expect.poll(() => got, { timeout: 90_000 }).toEqual([`Example piece.${kind}`, `Example piece - Drum alone.${kind}`]);
        await expect(foot(page)).toHaveText(`Saved in this device's downloads as "Example piece - Drum alone.${kind}".`);
        await expect(whole).toHaveAttribute('aria-description', 'Saved');
        await expect(alone).toHaveAttribute('aria-description', 'Saved');
        await expect(whole).toHaveClass(/\bsaved\b/);
        await expect(without).not.toHaveClass(/\bsaved\b|\bwaiting\b/);
        await expect(stop(page)).toBeHidden();
        await page.waitForTimeout(1500);
        expect(got, 'and no file more').toHaveLength(2);
    });

    test('Stop makes no more: nothing is saved, what waited is let go, and the focus is on what was pressed for it', async ({ page }) => {
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const whole = offer(page, 'All the parts', 'Video'), alone = offer(page, 'Drum', 'Alone');
        await whole.click();
        await alone.click();
        await expect(stop(page)).toBeVisible();
        await stop(page).click();
        await expect(foot(page)).toHaveText('Stopped: "Example piece" was not saved.');
        await expect(stop(page)).toBeHidden();
        await expect(whole).toBeFocused();
        for (const tile of [whole, alone]) {
            await expect(tile).toHaveAttribute('aria-description', '');
            await expect(tile).not.toHaveClass(/\bsaved\b|\bwaiting\b/);
        }
        await page.waitForTimeout(3000);
        expect(got).toEqual([]);
        // It can be made after that as before.
        const kind = await expectedKind(page, { sound: true });
        await alone.click();
        await expect.poll(() => got, { timeout: 90_000 }).toEqual([`Example piece - Drum alone.${kind}`]);
    });

    test('Stop is answered at once, whatever the browser is in the middle of; what is pressed next is made meanwhile, and nothing comes of what was stopped', async ({ page }) => {
        await example(page);
        const got = downloads(page), sound = await holdSound(page), kind = await expectedKind(page, { sound: true });
        await openSheet(page);
        await offer(page, 'All the parts', 'Video').click();
        await sound.taken();
        await stop(page).click();
        await expect(foot(page)).toHaveText('Stopped: "Example piece" was not saved.');
        await expect(stop(page)).toBeHidden();
        // The browser has the first one's sound still. The next does not wait for it, and is not let go with it.
        await offer(page, 'Drum', 'Alone').click();
        await expect.poll(() => got, { timeout: 90_000 }).toEqual([`Example piece - Drum alone.${kind}`]);
        const saved = new RegExp(`^Saved in this device's downloads as "Example piece - Drum alone\\.${kind}"\\.`);
        await expect(foot(page)).toHaveText(saved);
        await sound.letGo();
        await page.waitForTimeout(1500);
        expect(got).toHaveLength(1);
        await expect(foot(page)).toHaveText(saved);
        await expect(offer(page, 'All the parts', 'Video')).not.toHaveClass(/\bsaved\b|\bwaiting\b/);
    });

    test('Close and Escape stop a file that is being made, and shut the sheet only at the next press', async ({ page }) => {
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const whole = offer(page, 'All the parts', 'Video');
        for (const shut of [() => close(page).click(), () => page.keyboard.press('Escape')]) {
            await whole.click();
            await expect(stop(page)).toBeVisible();
            await shut();
            await expect(foot(page)).toHaveText('Stopped: "Example piece" was not saved.');
            await expect(sheet(page)).toBeVisible();
        }
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toHaveCount(0);
        await expect(exportTile(page)).toBeFocused();
        await page.waitForTimeout(1500);
        expect(got).toEqual([]);
    });

    test('the page is not left with a file half made unasked: the browser asks', async ({ page }) => {
        await example(page);
        await openSheet(page);
        const asked: string[] = [];
        page.on('dialog', (dialog) => { asked.push(dialog.type()); void dialog.dismiss(); });
        // With nothing being made, nothing is asked. (The piece is kept, so the page comes back with it.)
        await offer(page, 'All the parts', 'Video').click();
        await expect(stop(page)).toBeVisible();
        await page.evaluate(() => { location.reload(); });
        await expect.poll(() => asked).toEqual(['beforeunload']);
        await expect(sheet(page)).toBeVisible();
    });

    for (const [which, lacking] of [
        ['has no encoder for pictures', () => { delete (window as any).VideoEncoder; }],
        ['has one that takes no picture of this size', () => { (window as any).VideoEncoder.isConfigSupported = async () => ({ supported: false }); }],
        ['fails at being asked', () => { (window as any).VideoEncoder.isConfigSupported = () => Promise.reject(new Error('asked, and failed')); }],
    ] as const) {
      test(`a browser that ${which} says, as the sheet opens, that it cannot make a video with sound; and no tile makes one`, async ({ page }) => {
        await page.addInitScript(lacking);
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const NO_WAY = 'This browser cannot make a video with sound. Press Save, and open the piece in Chrome or Edge on a computer.';
        await expect(foot(page)).toHaveText(NO_WAY);
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        await expect(sheet(page).locator('button[data-file][aria-disabled="true"]')).toHaveCount(9);
        await offer(page, 'Bells', 'Alone').click({ force: true });
        await expect(status(page)).toHaveText(new RegExp(`^${NO_WAY.replace(/\./g, '\\.')}`));
        await expect(stop(page)).toBeHidden();
        await page.waitForTimeout(1500);
        expect(got).toEqual([]);
      });
    }

    test('whatever goes wrong as a video is made is told, and the tile can be pressed again', async ({ page }) => {
        const warned: string[] = [];
        page.on('console', (message) => { if (message.type() === 'warning') warned.push(message.text()); });
        // The browser gives no room for the sound, say: a fault that nothing here expects.
        await page.addInitScript(() => { (window as any).AudioBuffer = class { constructor() { throw new Error('no room'); } }; });
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const whole = offer(page, 'All the parts', 'Video'), alone = offer(page, 'Drum', 'Alone');
        // The first goes wrong as soon as it is begun: it is held until the second is seen to wait behind it.
        const letGo = await makerHeld(page);
        await whole.click();
        await alone.click();
        await expect(alone).toHaveAttribute('aria-description', 'Waiting. Pressed again, it is taken out.');
        letGo();
        await expect(foot(page)).toHaveText('The video could not be made, so nothing was saved. Press Save, load this page again, and try once more.');
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        await expect(stop(page)).toBeHidden();
        // What waited is let go with it: what stopped the one would stop the other.
        for (const tile of [whole, alone]) {
            await expect(tile).toHaveAttribute('aria-description', '');
            await expect(tile).not.toHaveClass(/\bsaved\b|\bwaiting\b/);
            await expect(tile).toHaveAttribute('aria-disabled', 'false');
        }
        await page.waitForTimeout(1500);
        expect(got).toEqual([]);
        // One was tried, and the one that waited was not: it would have gone wrong the same way.
        expect(warned.filter((text) => text.startsWith('[ensemble]')).map((text) => text.slice(0, 39))).toEqual(['[ensemble] a video could not be made: E']);
    });

    test('nothing of Export is fetched until it is pressed, and what writes a video not until one is asked for', async ({ page }) => {
        const scripts: string[] = [];
        page.on('request', (request) => { if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname.split('/').pop()!); });
        const ofExport = (): string[] => scripts.filter((name) => /^(export-sheet|make-video|film|render|mediabunny)[-.]/.test(name));
        await example(page);
        await page.waitForLoadState('networkidle');
        expect(ofExport(), 'before Export is pressed').toEqual([]);
        await openSheet(page);
        expect(ofExport().some((name) => name.startsWith('export-sheet-')), `the sheet came with the press: ${ofExport().join(', ')}`).toBe(true);
        const before = scripts.length;
        const [download] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), offer(page, 'Fruit', 'Alone').click()]);
        expect(download.suggestedFilename()).toMatch(/^Example piece - Fruit alone\./);
        expect(scripts.length, 'what writes the file came when a file was asked for').toBeGreaterThan(before);
    });

    test('a double press on a file asks for it once: the second of the pair does not take it out again', async ({ page }) => {
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const kind = await expectedKind(page, { sound: true });
        const whole = offer(page, 'All the parts', 'Video'), alone = offer(page, 'Drum', 'Alone');
        await whole.dblclick();
        await alone.dblclick();
        // It waits its turn, or is being made or saved by now: it has not been taken out.
        await expect(alone).toHaveAttribute('aria-description', /^(Waiting\. Pressed again, it is taken out\.|Being made|Saved)$/);
        await expect.poll(() => got, { timeout: 90_000 }).toEqual([`Example piece.${kind}`, `Example piece - Drum alone.${kind}`]);
    });

    test('the screen is kept awake while files are made, is asked for again when the page is back in sight, and is let go once the last is done', async ({ page }) => {
        await page.addInitScript(() => {
            const log: string[] = [];
            (window as any).__awake = log;
            Object.defineProperty(navigator, 'wakeLock', {
                configurable: true,
                value: { request: async (kind: string) => { log.push(`asked: ${kind}`); return { release: async () => { log.push('let go'); } }; } },
            });
        });
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        const awake = (): Promise<string[]> => page.evaluate(() => (window as any).__awake);
        expect(await awake(), 'nothing is asked of the screen before anything is made').toEqual([]);
        await offer(page, 'All the parts', 'Video').click();
        await offer(page, 'Drum', 'Alone').click();
        // Once, for the two of them.
        await expect.poll(awake).toEqual(['asked: screen']);
        // A device lets go of it by itself while the page is out of sight. Back in sight, it is asked for again.
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await expect.poll(awake).toEqual(['asked: screen', 'asked: screen']);
        await expect.poll(() => got.length, { timeout: 90_000 }).toBe(2);
        await expect.poll(awake).toEqual(['asked: screen', 'asked: screen', 'let go']);
        // And not asked for again, with nothing being made.
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await page.waitForTimeout(300);
        expect(await awake()).toEqual(['asked: screen', 'asked: screen', 'let go']);
    });

    test('Export that comes at once says nothing of fetching, then or after', async ({ page }) => {
        await example(page);
        await openSheet(page);
        // (Longer than the page waits before it says that Export is being fetched.)
        await page.waitForTimeout(1000);
        await close(page).click();
        await expect(sheet(page)).toHaveCount(0);
        await expect(told(page)).toHaveCount(0);
        await expect(page.locator('#ens-said')).not.toHaveText(/Fetching/);
    });

    test('a file that the device will not take is told as well, and its tile is not marked as saved', async ({ page }) => {
        const warned: string[] = [];
        page.on('console', (message) => { if (message.type() === 'warning') warned.push(message.text()); });
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        // The video is made, and then the device has no room to be given it.
        await page.evaluate(() => { URL.createObjectURL = () => { throw new Error('no room'); }; });
        const whole = offer(page, 'All the parts', 'Video');
        await whole.click();
        await expect(foot(page)).toHaveText('The video could not be made, so nothing was saved. Press Save, load this page again, and try once more.', { timeout: 90_000 });
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        await expect(stop(page)).toBeHidden();
        await expect(whole).toHaveAttribute('aria-description', '');
        await expect(whole).not.toHaveClass(/\bsaved\b|\bwaiting\b/);
        expect(warned.filter((text) => text.startsWith('[ensemble]')).map((text) => text.slice(0, 35)), 'it was made, and not saved').toEqual(['[ensemble] a video was not saved: E']);
        await page.waitForTimeout(1000);
        expect(got).toEqual([]);
    });

    test('gone on with in another tab while Export is open, this tab is left with its sheet and what that makes; shut, it is loaded again and shows what the other did', async ({ page }) => {
        const tempo = (of: Page) => of.getByLabel('Tempo', { exact: true });
        /** A tab is come back to: the browser says that it is in sight again, and has the focus. */
        const comeBackTo = (of: Page) => of.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
        await example(page);
        await openSheet(page);
        // Another tab has the piece too, and goes on with it.
        const other = await page.context().newPage();
        await other.goto('/ensemble/');
        await other.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(heads(other)).toHaveCount(4);
        await tempo(other).fill('96');
        await tempo(other).press('Enter');
        await expect.poll(() => other.evaluate(() => JSON.parse(localStorage.getItem('seesong.ensemble.piece')!).piece.tempo)).toBe(96);

        // Come back to, this tab is behind. With its sheet open it is left as it is.
        await page.bringToFront();
        await page.evaluate(() => { (window as any).same = true; });
        await comeBackTo(page);
        await page.waitForTimeout(900);
        expect(await page.evaluate(() => (window as any).same), 'the same page still').toBe(true);
        await expect(sheet(page)).toBeVisible();
        // What the sheet makes is of the piece as this tab has it: at 80 a minute (9.6 seconds with its last sound), and not at 96 (8.1).
        const { bytes } = await made(page, 'All the parts', 'Video');
        expect(trackCounts(bytes).frames).toBe(frameCount((await wanted(page, null, [])).seconds));
        expect(trackCounts(bytes).frames).toBe(288);

        // Shut, the tab is loaded again, and shows what the other did.
        await Promise.all([page.waitForEvent('load'), close(page).click()]);
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(tempo(page)).toHaveValue('96');
        await expect(sheet(page)).toHaveCount(0);
    });

    test('a sheet shut in a tab that is not behind loads nothing again', async ({ page }) => {
        await example(page);
        await openSheet(page);
        await page.evaluate(() => { (window as any).same = true; });
        await close(page).click();
        await expect(sheet(page)).toHaveCount(0);
        await page.waitForTimeout(900);
        expect(await page.evaluate(() => (window as any).same), 'the same page still').toBe(true);
        await expect(exportTile(page)).toBeFocused();
    });

    test('a picture that could not be fetched is not left out of a video without a word: none is made, and why is said', async ({ page }) => {
        // The fruit's cards do not come, on the page or after.
        await page.route(/\/(beet|cherry|shh|avocado)(-[a-z]+)*-[\w-]{8}\.jpg$/, (route) => route.abort());
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        await offer(page, 'All the parts', 'Video').click();
        await expect(foot(page)).toHaveText('A picture could not be fetched, so no video was made. Check the connection and try again.');
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        // A part whose own cards are there is made by itself all the same.
        const kind = await expectedKind(page, { sound: true });
        await offer(page, 'Bells', 'Alone').click();
        await expect.poll(() => got, { timeout: 90_000 }).toEqual([`Example piece - Bells alone.${kind}`]);
        // Once the pictures can come, the same press makes the file, as the words say: they are asked for again.
        await page.unroute(/\/(beet|cherry|shh|avocado)(-[a-z]+)*-[\w-]{8}\.jpg$/);
        await page.waitForTimeout(PAUSE);
        await offer(page, 'All the parts', 'Video').click();
        await expect.poll(() => got, { timeout: 90_000 }).toEqual([`Example piece - Bells alone.${kind}`, `Example piece.${kind}`]);
    });

    test('where what writes the file cannot be fetched that is said; the next press is answered too, and the file is made once the page is loaded again', async ({ page }) => {
        const NO_MAKER = 'What makes a video could not be fetched. Check the connection. If it still cannot, press Save and load this page again.';
        await example(page);
        const got = downloads(page);
        await openSheet(page);
        // With the sheet open, the one script still to come is what writes a video's file.
        await page.route('**/assets/*.js', (route) => route.abort());
        const whole = offer(page, 'All the parts', 'Video');
        await whole.click();
        await expect(foot(page)).toHaveText(NO_MAKER);
        await expect(foot(page)).toHaveClass(/\brefused\b/);
        await expect(stop(page)).toBeHidden();
        await page.unroute('**/assets/*.js');
        const kind = await expectedKind(page, { sound: true });

        // A browser may ask again for a script that did not come, or never again on that page (Chromium did not, until
        // lately). Either way the next press is answered: by the file, or by the same words after "Making".
        await page.evaluate(() => {
            const status = document.querySelector('dialog.ens-export [role=status]')!;
            (window as any).__said = [];
            new MutationObserver(() => (window as any).__said.push(status.textContent)).observe(status, { childList: true, characterData: true, subtree: true });
        });
        // (After a pause, as a teacher reads what is said: pressed at once it could be the second of a double press.)
        await page.waitForTimeout(PAUSE);
        await whole.click();
        await expect.poll(async () => {
            const said: string[] = await page.evaluate(() => (window as any).__said);
            const from = said.indexOf('Making "Example piece".');
            return from >= 0 && said.slice(from + 1).some((text) => text === NO_MAKER || text.startsWith(`Saved in this device's downloads as "Example piece.${kind}".`));
        }, { timeout: 90_000 }).toBe(true);
        await expect(stop(page)).toBeHidden();

        // Loaded again, as the words say, the piece is there as it was and the file is made.
        const before = got.length;
        await page.reload();
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(heads(page)).toHaveCount(4);
        await openSheet(page);
        await offer(page, 'All the parts', 'Video').click();
        await expect.poll(() => got.slice(before), { timeout: 90_000 }).toEqual([`Example piece.${kind}`]);
    });

    test('a sheet that the browser shuts by itself leaves nothing being made unseen', async ({ page }) => {
        await example(page);
        const got = downloads(page), sound = await holdSound(page), kind = await expectedKind(page, { sound: true });
        await openSheet(page);
        await offer(page, 'All the parts', 'Video').click();
        await offer(page, 'Drum', 'Alone').click();
        // (The browser is in the middle of the first one's sound, and stays there until it is let go.)
        await sound.taken();
        await page.evaluate(() => (document.querySelector('dialog.ens-export') as HTMLDialogElement).close());
        await expect(page.locator('dialog.ens-export'), 'put away, once the page has been told that it is shut').toHaveCount(0);
        await expect(exportTile(page)).toBeFocused();
        // Were the first still being made, it would come before one that is asked for now; and the second would come after it.
        await sound.letGo();
        await openSheet(page);
        await offer(page, 'Bells', 'Alone').click();
        await expect.poll(() => got.length, { timeout: 90_000 }).toBeGreaterThan(0);
        expect(got).toEqual([`Example piece - Bells alone.${kind}`]);
    });

    // The browser tells the page that a sheet is shut with the next picture it draws. That is a moment here, and longer where
    // drawing is slow. In this test it is never told.
    test('once the browser has shut the sheet the page is left without being asked about, though the page has not been told of it yet', async ({ page }) => {
        await example(page);
        const got = downloads(page), sound = await holdSound(page);
        await openSheet(page);
        await offer(page, 'All the parts', 'Video').click();
        await sound.taken();
        await page.evaluate(() => {
            document.addEventListener('close', (e) => { e.stopImmediatePropagation(); }, true);
            (document.querySelector('dialog.ens-export') as HTMLDialogElement).close();
        });
        await expect(sheet(page)).toHaveCount(0);
        // (Asked, the answer here is to leave: the page is loaded again either way, and what was asked is looked at after.)
        const asked: string[] = [];
        page.on('dialog', (dialog) => { asked.push(dialog.type()); void dialog.accept(); });
        await page.reload();
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(heads(page)).toHaveCount(4);
        expect(asked).toEqual([]);
        expect(got).toEqual([]);
    });

    test('Export that is slow to come says so, and a press more while it is on its way makes no second sheet', async ({ page }) => {
        await example(page);
        let letGo = () => {};
        const held = new Promise<void>((resolve) => { letGo = resolve; });
        await page.route(/\/export-sheet-[\w-]+\.js$/, async (route) => { await held; await route.continue(); });
        await exportTile(page).click();
        await expect(told(page)).toHaveText('Fetching Export...');
        // Pressed again while it is on its way, it is the one sheet still.
        await exportTile(page).click();
        // Meanwhile the page is gone on with: the tempo's box is given the focus.
        await page.getByLabel('Tempo', { exact: true }).focus();
        letGo();
        await expect(sheet(page)).toBeVisible();
        await expect(page.locator('dialog.ens-export')).toHaveCount(1);
        await expect(told(page)).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toHaveCount(0);
        // Shut, the focus is on what opened it, and not on what had it as the sheet came.
        await expect(exportTile(page)).toBeFocused();
    });

    test('pressed again while it is on its way, Export that then does not come says so once', async ({ page }) => {
        const NOT_FETCHED = 'Export could not be fetched. Check the connection. If it still cannot, press Save and load this page again.';
        await example(page);
        let fail = () => {};
        const held = new Promise<void>((resolve) => { fail = resolve; });
        await page.route(/\/export-sheet-[\w-]+\.js$/, async (route) => { await held; await route.abort(); });
        await exportTile(page).click();
        await expect(told(page)).toHaveText('Fetching Export...');
        await page.waitForTimeout(PAUSE);
        await exportTile(page).click();
        // The press is not a second asking: what is told stays as it is.
        await expect(told(page)).toHaveText('Fetching Export...');
        fail();
        await expect(told(page)).toHaveText(NOT_FETCHED);
        await page.waitForTimeout(300);
        // (Said a second time, the same words would have a space after them, so that a reader says them again.)
        expect(await page.locator('#ens-said').textContent()).toBe(NOT_FETCHED);
    });

    test('Export that cannot be fetched says so; the next press is answered too, and it opens once the page is loaded again', async ({ page }) => {
        const NOT_FETCHED = 'Export could not be fetched. Check the connection. If it still cannot, press Save and load this page again.';
        await example(page);
        await page.route(/\/export-sheet-[\w-]+\.js$/, (route) => route.abort());
        await exportTile(page).click();
        await expect(told(page)).toHaveText(NOT_FETCHED);
        await expect(told(page)).toHaveClass(/\brefused\b/);
        await expect(page.locator('#ens-said')).toHaveText(NOT_FETCHED);
        await expect(page.locator('dialog.ens-export')).toHaveCount(0);
        await page.unroute(/\/export-sheet-[\w-]+\.js$/);

        // A browser may ask again for a script that did not come, or never again on that page (Chromium did not, until
        // lately). Either way the next press is answered: by the sheet, or by the same words said a second time.
        await page.waitForTimeout(PAUSE);
        await exportTile(page).click();
        await expect.poll(async () => (await page.locator('dialog.ens-export').count()) === 1 || (await page.locator('#ens-said').textContent()) === `${NOT_FETCHED}\u00a0`).toBe(true);

        // Loaded again, as the words say, the piece is there as it was and Export opens.
        await page.reload();
        await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
        await expect(heads(page)).toHaveCount(4);
        await openSheet(page);
        await expect(told(page)).toHaveCount(0);
    });

    for (const [name, size] of [['a phone', { width: 390, height: 780 }], ['a small phone', { width: 320, height: 640 }], ['a laptop', { width: 1280, height: 720 }]] as const) {
        test(`on ${name} the sheet is all in the window with eight parts, its rows go up and down inside it, and each tile is large enough for a finger`, async ({ page }) => {
            await page.setViewportSize(size);
            await example(page);
            await change(page, 'return { ...arr, parts: [...arr.parts, ...arr.parts.map((p, i) => ({ ...p, id: `more-${i}`, name: `${p.name} ${i + 5}` }))] };');
            await expect(heads(page)).toHaveCount(8);
            await openSheet(page);
            const box = (await sheet(page).boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.y).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(size.width);
            expect(box.y + box.height).toBeLessThanOrEqual(size.height);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page is no wider than its window').toBe(true);
            for (const b of await sheet(page).locator('button').evaluateAll((all) => all.filter((el) => (el as HTMLElement).offsetParent !== null).map((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, name: el.getAttribute('aria-label') ?? el.textContent }; }))) {
                expect(Math.min(b.w, b.h), `${b.name} is ${b.w} by ${b.h}`).toBeGreaterThanOrEqual(44);
            }
            // The last row is reached, with Close still in the window; and what is being made is named under the rows, with Stop.
            const last = offer(page, 'Fruit 8', 'Without');
            await last.scrollIntoViewIfNeeded();
            await expect(last).toBeInViewport({ ratio: 1 });
            await expect(close(page)).toBeInViewport({ ratio: 1 });
            await last.click();
            await expect(stop(page)).toBeInViewport({ ratio: 1 });
            await expect(sheet(page).locator('.ens-export-name')).toHaveText('Example piece - without Fruit 8');
            await stop(page).click();
            await expect(foot(page)).toHaveText('Stopped: "Example piece - without Fruit 8" was not saved.');
        });
    }
});

