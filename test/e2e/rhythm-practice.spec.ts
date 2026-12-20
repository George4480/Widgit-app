import type { Page } from '@playwright/test';
import { clap, click, mixHits, organ, woodblock, SAMPLE_RATE, type Hit } from '../../src/audio/synth';
import { clamp } from '../../src/exercises/sound';
import { hook } from './support/app';
import { setAudio } from './support/audio';
import { expect, test } from './support/test';

const trigger = (page: Page) => page.getByRole('button', { name: 'Practise the rhythm' });
const view = (page: Page) => page.getByRole('dialog', { name: 'Practise the rhythm' });
const key = (page: Page, name: string) => page.locator('#stave-keys').getByRole('button', { name, exact: true });
const source = async (page: Page) => (await hook(page, 'getSources')).origin.resources;
const steadyBeat = (page: Page) => view(page).getByRole('switch', { name: 'Play the steady beat' });

async function open(page: Page) {
    await page.goto('/resource-creator-notation/');
    await expect(trigger(page)).toBeVisible();
}

// Observe the sample data submitted to the actual audio node and its lifecycle.
// The native start/stop still run; no clock, scheduler or audio is stubbed.
async function observeAudio(page: Page) {
    await page.addInitScript(() => {
        const proto = AudioBufferSourceNode.prototype;
        const start = proto.start;
        const stop = proto.stop;
        const live = new Set<AudioBufferSourceNode>();
        const tape = { active: 0, max: 0, starts: [] as { rate: number; samples: Float32Array }[], stops: 0 };
        Object.assign(window, { practiceAudio: tape });
        const remove = (node: AudioBufferSourceNode) => { live.delete(node); tape.active = live.size; };
        proto.start = function (...args) {
            start.apply(this, args);
            if (!this.buffer) return;
            tape.starts.push({ rate: this.buffer.sampleRate, samples: this.buffer.getChannelData(0).slice() });
            live.add(this);
            tape.active = live.size;
            tape.max = Math.max(tape.max, tape.active);
            this.addEventListener('ended', () => remove(this), { once: true });
        };
        proto.stop = function (...args) { stop.apply(this, args); remove(this); tape.stops++; };
    });
}
const tape = (page: Page) => page.evaluate(() => {
    const state = (window as any).practiceAudio;
    return { active: state.active, max: state.max, starts: state.starts.length, stops: state.stops };
});

/** A phrase as the brief writes it: beats a minute, beats in a bar, the count-in, how many beats it lasts, and each note's first beat and length. */
interface Phrase {
    readonly bpm: number;
    readonly metre: number;
    readonly countIn: number;
    readonly beats: number;
    readonly notes: readonly (readonly [at: number, beats: number])[];
}

/**
 * The track Rhythm's sounds make of `phrase`, built here from its numbers alone, not by the app's code: the count-in
 * (clicks at 0.35, the first beat of a bar accented; a woodblock's knocks at 0.5 where the phrase is shorter than the
 * count-in), a click on each of the phrase's beats with the beat clicks on, then one sound a note, at its first beat:
 * hummed at 392 Hz for 0.88 of its length (at 0.45) where any note lasts more than a beat, clapped (at 0.6) otherwise.
 * A rest has no sound, and a note held over a barline sounds once.
 */
function expected(p: Phrase, beatClicks: boolean): Float32Array {
    const beat = 60 / p.bpm;
    const accent = (b: number) => (b - p.countIn) % p.metre === 0;
    const knocks = p.beats < p.countIn;
    const hits: Hit[] = [];
    for (let b = 0; b < p.countIn; b++) hits.push(knocks ? { at: b * beat, voice: woodblock(), gain: 0.5 } : { at: b * beat, voice: click(accent(b)), gain: 0.35 });
    if (beatClicks) for (let b = p.countIn; b < p.countIn + p.beats; b++) hits.push({ at: b * beat, voice: click(accent(b)), gain: 0.35 });
    const hum = p.notes.some(([, n]) => n > 1);
    p.notes.forEach(([at, n], k) => hits.push(hum
        ? { at: (p.countIn + at) * beat, voice: organ(392, n * beat * 0.88), gain: 0.45 }
        : { at: (p.countIn + at) * beat, voice: clap(k + 1), gain: 0.6 }));
    return clamp(mixHits(hits, (p.countIn + p.beats) * beat + 0.6));
}

/** The samples given to the audio node for its `index`th sound, exactly (sent across as their bytes). */
async function heard(page: Page, index: number): Promise<{ rate: number; samples: Float32Array }> {
    const { rate, data } = await page.evaluate((i) => {
        const { rate, samples } = (window as any).practiceAudio.starts[i] as { rate: number; samples: Float32Array };
        const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
        let text = '';
        for (let k = 0; k < bytes.length; k += 0x8000) text += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
        return { rate, data: btoa(text) };
    }, index);
    return { rate, samples: new Float32Array(new Uint8Array(Buffer.from(data, 'base64')).buffer) };
}

/**
 * The page's `index`th sound is `phrase` as Rhythm sounds it, sample for sample; and, read beat by beat as a class hears
 * it, each note's first beat starts a sound, each held beat is still sounding as it starts, and each rest is silent (a
 * click alone, with the beat clicks on).
 */
async function expectTrack(page: Page, index: number, phrase: Phrase, beatClicks: boolean) {
    const { rate, samples } = await heard(page, index);
    expect(rate).toBe(SAMPLE_RATE);
    const want = expected(phrase, beatClicks);
    expect(samples.length / SAMPLE_RATE).toBeCloseTo((phrase.countIn + phrase.beats) * 60 / phrase.bpm + 0.6, 4);
    expect(samples.length).toBe(want.length);
    let worst = 0;
    let where = 0;
    for (let i = 0; i < want.length; i++) {
        const d = Math.abs(samples[i] - want[i]);
        if (d > worst) { worst = d; where = i; }
    }
    expect(worst, `the sound as Rhythm makes it (the largest difference is at ${(where / SAMPLE_RATE).toFixed(3)} s)`).toBeLessThan(1e-6);

    const beat = 60 / phrase.bpm;
    const from = (b: number, s = 0) => Math.round(((phrase.countIn + b) * beat + s) * SAMPLE_RATE);
    const peak = (a: number, z: number) => { let p = 0; for (let i = a; i < z; i++) p = Math.max(p, Math.abs(samples[i])); return p; };
    for (let b = 0; b < phrase.beats; b++) {
        const struck = phrase.notes.some(([at]) => at === b);
        const held = phrase.notes.some(([at, n]) => at < b && b < at + n);
        if (struck) expect(peak(from(b), from(b, 0.04)), `beat ${b}: a note starts`).toBeGreaterThan(0.1);
        else if (held) expect(peak(from(b), from(b, 0.04)), `beat ${b}: the note is held`).toBeGreaterThan(0.1);
        else {
            const tick = click(b % phrase.metre === 0);
            let off = 0;
            for (let i = from(b); i < from(b + 1); i++) off = Math.max(off, Math.abs(samples[i] - (beatClicks ? 0.35 * tick.at((i - from(b)) / SAMPLE_RATE) : 0)));
            expect(off, `beat ${b}: a rest, ${beatClicks ? 'a click alone' : 'silent'}`).toBeLessThan(1e-6);
        }
    }
}

test('authored G-major phrase keeps its cross-bar hold, silence, cursor, spelling and undo; A cannot play over B', async ({ page }) => {
    await observeAudio(page);
    await open(page);
    await page.locator('#stave-key').selectOption({ label: 'G' });
    await key(page, 'G').click();
    await page.locator('#stave-hold').selectOption('2');
    await key(page, 'A').click();
    await key(page, 'F sharp').click();
    await page.locator('#stave-hold').selectOption('1');
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.locator('#stave-hold').selectOption('2');
    await key(page, 'G').click();
    const stave = page.locator('#stave-board');
    const before = await source(page);
    expect(before[0].definition.events.map((e: { beats: number }) => e.beats)).toEqual([1, 2, 2, 1, 2]);
    const cursor = await stave.getAttribute('aria-label');
    const originalUrl = page.url();
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(view(page).getByRole('heading', { level: 2 })).toBeFocused();
    await expect(view(page).getByRole('list', { name: 'Bar 1' }).locator('strong')).toHaveText(['Strike', 'Strike', 'Hold', 'Strike']);
    await expect(view(page).getByRole('list', { name: 'Bar 2' }).locator('strong')).toHaveText(['Hold', 'Rest', 'Strike', 'Hold']);
    // The F sharp held over the barline says where it was struck; each bar is named once, by its heading.
    await expect(view(page).getByRole('list', { name: 'Bar 2' }).getByRole('listitem').first()).toHaveText('Beat 1Holdfrom bar 1');
    await expect(view(page).locator('ol[aria-label]')).toHaveCount(0);
    await expect(view(page).getByRole('heading', { level: 3 })).toHaveText(['Bar 1', 'Bar 2']);
    // The tune's own metre, tempo, count-in and steady beat: nothing put in their place.
    await expect(view(page).locator('#rhythm-practice-summary')).toHaveText("Your tune's rhythm, without its pitches: 2 bars of 4/4 at 80 beats a minute, after a count-in of 4 beats.");
    await expect(steadyBeat(page)).toBeChecked();
    expect(page.url()).toBe(originalUrl);
    expect((await tape(page)).starts).toBe(0);
    await page.keyboard.press('Control+z');
    expect(await source(page)).toEqual(before);
    await page.keyboard.press('Tab');
    await expect(view(page).getByRole('button', { name: 'Play rhythm' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect.poll(async () => (await tape(page)).active).toBe(1);
    // The brief's attacks, after the count-in: 0, 0.75, 2.25 and 4.5 s (beats 0, 1, 3 and 6 at 80 beats a minute).
    await expectTrack(page, 0, { bpm: 80, metre: 4, countIn: 4, beats: 8, notes: [[0, 1], [1, 2], [3, 2], [6, 2]] }, true);
    await expect(view(page).getByRole('list', { name: 'Bar 1' }).locator('[aria-current=step]')).toContainText('Beat 1');
    await page.keyboard.press('Escape');
    await expect(view(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    expect(await tape(page)).toMatchObject({ active: 0, starts: 1, stops: 1 });
    expect(await source(page)).toEqual(before);
    await expect(stave).toHaveAttribute('aria-label', cursor!);
    await page.locator('#btn-global-undo').click();
    await expect(page.locator('#stave-said')).toContainText('Undone');
    await page.locator('#btn-global-redo').click();
    expect(await source(page)).toEqual(before);
    await stave.focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(stave).toHaveAttribute('aria-label', /F sharp.*2 beats/i);

    // New draft B: overwrite the first two beats with a rest, choose 3/4,
    // and set tempo/pulse from the existing video audio controls.
    await page.keyboard.press('Home');
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.locator('#stave-hold').selectOption('1');
    await key(page, 'G').click();
    await page.locator('#stave-time').selectOption('3');
    await page.locator('#btn-stave-video').click();
    await expect(page.locator('#result-view')).toBeVisible();
    await setAudio(page, { tempo: 100, beat: false });
    await page.locator('#back-to-sync-from-result').click();
    await trigger(page).click();
    await expect(view(page).locator('#rhythm-practice-summary')).toHaveText("Your tune's rhythm, without its pitches: 3 bars of 3/4 at 100 beats a minute, after a count-in of 3 beats.");
    await expect(steadyBeat(page)).not.toBeChecked();
    const parts = await view(page).locator('li[data-kind]').evaluateAll((cells) => cells.map((cell) => (cell as HTMLElement).dataset.kind));
    expect(parts).toEqual(['rest', 'rest', 'strike', 'strike', 'hold', 'rest', 'strike', 'hold']);
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(2);
    await expectTrack(page, 1, { bpm: 100, metre: 3, countIn: 3, beats: 8, notes: [[2, 1], [3, 2], [6, 2]] }, false);
    await view(page).getByRole('button', { name: 'Back to the tune' }).click();
    expect(await tape(page)).toEqual({ active: 0, max: 1, starts: 2, stops: 2 });
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.');
    expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 3 });
});

test('a completed phrase does not supply the audio for the next handoff', async ({ page }) => {
    await observeAudio(page);
    await open(page);
    await key(page, 'C').click();
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.');
    expect(await tape(page)).toMatchObject({ active: 0, starts: 1 });
    await view(page).getByRole('button', { name: 'Back to the tune' }).click();
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await key(page, 'E').click();
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(2);
    // Three beats, shorter than the count-in: counted in by knocks, and every note a beat, so clapped.
    await expectTrack(page, 1, { bpm: 80, metre: 4, countIn: 4, beats: 3, notes: [[0, 1], [2, 1]] }, true);
    await view(page).getByRole('button', { name: 'Back to the tune' }).click();
    expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 2 });
});

test.describe('touch and empty input', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });
    test('empty stave is explained, then a short phrase fits and returns without autoplay', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await trigger(page).tap();
        await expect(page.locator('#stave-said')).toHaveText('Write a note on the stave first.');
        await expect(view(page)).toHaveCount(0);
        await page.getByRole('button', { name: 'Rest', exact: true }).tap();
        await trigger(page).tap();
        await expect(view(page)).toHaveCount(0);
        await key(page, 'G').tap();
        await trigger(page).tap();
        await expect(view(page).locator('strong')).toHaveText(['Rest', 'Strike']);
        expect(await view(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        expect((await tape(page)).starts).toBe(0);
        await view(page).getByRole('button', { name: 'Back to the tune' }).tap();
        await expect(trigger(page)).toBeFocused();
    });
});

test.describe('the steady beat and the bars', () => {
    test('the steady beat starts as the tune has it, is for this view\'s playing only, and changing it while playing stops the sound', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await page.locator('#stave-hold').selectOption('2');
        await key(page, 'C').click();
        await page.locator('#stave-hold').selectOption('1');
        await page.getByRole('button', { name: 'Rest', exact: true }).click();
        await key(page, 'E').click();
        const before = await source(page);
        const tuneBeat = before[0].sound.beat;
        expect(tuneBeat).toBe(true);
        await trigger(page).click();
        await expect(steadyBeat(page)).toBeChecked();
        // Off, by the keyboard, then played: the rest is silent.
        await steadyBeat(page).focus();
        await page.keyboard.press('Space');
        await expect(steadyBeat(page)).not.toBeChecked();
        await view(page).getByRole('button', { name: 'Play rhythm' }).click();
        await expect.poll(async () => (await tape(page)).starts).toBe(1);
        const phrase = { bpm: 80, metre: 4, countIn: 4, beats: 4, notes: [[0, 2], [3, 1]] } as const;
        await expectTrack(page, 0, phrase, false);
        // On again while it plays: the sound stops, and says why; played again, every beat clicks.
        await steadyBeat(page).click();
        await expect.poll(async () => (await tape(page)).active).toBe(0);
        await expect(view(page).getByRole('status')).toHaveText('Stopped. Play again to hear the change.');
        await expect(view(page).getByRole('button', { name: 'Play rhythm' })).toBeVisible();
        await view(page).getByRole('button', { name: 'Play rhythm' }).click();
        await expect.poll(async () => (await tape(page)).starts).toBe(2);
        await expectTrack(page, 1, phrase, true);
        await view(page).getByRole('button', { name: 'Back to the tune' }).click();
        // Nothing was written back: not the tune's music, not its Audio setting.
        expect(await source(page)).toEqual(before);
        expect(await page.locator('#audio-beat').evaluate((box) => (box as HTMLInputElement).checked)).toBe(true);
        // Turned off in the view and closed, it opens again as the tune has it.
        await trigger(page).click();
        await steadyBeat(page).click();
        await page.keyboard.press('Escape');
        await trigger(page).click();
        await expect(steadyBeat(page)).toBeChecked();
        expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 2 });
    });

    test('a short last bar keeps the width of its beats, and every beat is named in words as well as drawn', async ({ page }) => {
        await open(page);
        await page.locator('#stave-hold').selectOption('4');
        await key(page, 'C').click();
        await page.locator('#stave-hold').selectOption('1');
        await key(page, 'D').click();
        await page.getByRole('button', { name: 'Rest', exact: true }).click();
        await trigger(page).click();
        const one = view(page).getByRole('list', { name: 'Bar 1' }).getByRole('listitem');
        const two = view(page).getByRole('list', { name: 'Bar 2' }).getByRole('listitem');
        await expect(one.locator('strong')).toHaveText(['Strike', 'Hold', 'Hold', 'Hold']);
        await expect(two.locator('strong')).toHaveText(['Strike', 'Rest']);
        const width = async (cell: ReturnType<typeof one.nth>) => (await cell.boundingBox())!.width;
        for (const i of [0, 1]) expect(Math.abs(await width(two.nth(i)) - await width(one.nth(i))), `bar 2, beat ${i + 1}`).toBeLessThanOrEqual(1);
        // Not by colour alone: a held beat's border is dashed, a rest's ground differs, and each says what it is.
        const look = (cell: ReturnType<typeof one.nth>) => cell.evaluate((li) => { const s = getComputedStyle(li); return [s.borderTopStyle, s.backgroundColor]; });
        const [strike, hold, rest] = [await look(one.nth(0)), await look(one.nth(1)), await look(two.nth(1))];
        expect(strike[0]).toBe('solid');
        expect(hold[0]).toBe('dashed');
        expect(rest[1]).not.toBe(strike[1]);
    });
});

test.describe('leaving the view', () => {
    /** The history entry the page is on is the view's own. */
    const onEntry = (page: Page) => page.evaluate(() => history.state?.rhythmPractice === true);

    test('browser Back closes the view and stops its sound; the page, its address, the tune and its undo stay', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await key(page, 'G').click();
        await page.locator('#stave-hold').selectOption('2');
        await key(page, 'A').click();
        const before = await source(page);
        const address = page.url();
        // A mark on this page: were Back to leave it, or load it again, the mark would be gone.
        await page.evaluate(() => { (window as any).practiseMark = true; });
        await trigger(page).click();
        await expect(view(page)).toBeVisible();
        expect(await onEntry(page)).toBe(true);
        await view(page).getByRole('button', { name: 'Play rhythm' }).click();
        await expect.poll(async () => (await tape(page)).active).toBe(1);

        await page.goBack();
        await expect(view(page)).toHaveCount(0);
        expect(await tape(page)).toMatchObject({ active: 0, starts: 1, stops: 1 });
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
        expect(await onEntry(page)).toBe(false);
        expect(await source(page)).toEqual(before);
        await page.locator('#btn-global-undo').click();
        await expect(page.locator('#stave-said')).toContainText('Undone');
        expect(await source(page)).not.toEqual(before);
        await page.locator('#btn-global-redo').click();
        expect(await source(page)).toEqual(before);

        // Closed any other way, the view takes its entry back off the history: Back after it is the page's own Back again.
        await trigger(page).click();
        expect(await onEntry(page)).toBe(true);
        await page.keyboard.press('Escape');
        await expect(view(page)).toHaveCount(0);
        await expect.poll(() => onEntry(page)).toBe(false);
        await trigger(page).click();
        await view(page).getByRole('button', { name: 'Back to the tune' }).click();
        await expect(view(page)).toHaveCount(0);
        await expect.poll(() => onEntry(page)).toBe(false);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
    });

    test('a view opened again before the last one\'s step back lands keeps its own entry, and Back still closes it', async ({ page }) => {
        await open(page);
        await key(page, 'C').click();
        await trigger(page).click();
        // Close and open again in one go, before the browser has stepped back.
        await page.evaluate(() => {
            (document.querySelector('#rhythm-practice-back') as HTMLButtonElement).click();
            (document.querySelector('#btn-stave-practise') as HTMLButtonElement).click();
        });
        await expect.poll(() => onEntry(page)).toBe(true);
        await expect(view(page)).toBeVisible();
        await page.goBack();
        await expect(view(page)).toHaveCount(0);
        expect(await onEntry(page)).toBe(false);
        await expect(trigger(page)).toBeVisible();
    });

    test('a file dropped on the open view is refused: it is not taken as the board, and nothing changes', async ({ page }) => {
        await open(page);
        await key(page, 'E').click();
        // A made video gives the page a project, whose board a dropped file would otherwise be offered as.
        await page.locator('#btn-stave-video').click();
        await expect(page.locator('#result-view')).toBeVisible();
        await page.locator('#back-to-sync-from-result').click();
        const alerts: string[] = [];
        page.on('dialog', (d) => { alerts.push(d.message()); void d.dismiss(); });
        const before = await source(page);
        await trigger(page).click();
        const outcome = await page.evaluate(() => {
            const data = new DataTransfer();
            data.items.add(new File(['not a board'], 'notes.txt', { type: 'text/plain' }));
            const target = document.querySelector('#rhythm-practice-bars')!;
            const out: Record<string, boolean | string> = {};
            for (const type of ['dragenter', 'dragover', 'drop']) {
                const event = new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true });
                target.dispatchEvent(event);
                out[type] = event.defaultPrevented;
                if (type === 'dragover') out.effect = data.dropEffect;
            }
            return out;
        });
        // Cancelled, so the browser does not open the file, with the "not allowed" cursor: refused, not taken.
        expect(outcome).toMatchObject({ dragover: true, effect: 'none', drop: true });
        await page.waitForTimeout(300);
        expect(alerts).toEqual([]);
        await expect(page.locator('.warning-modal-overlay:visible')).toHaveCount(0);
        await expect(view(page)).toBeVisible();
        expect(await source(page)).toEqual(before);
    });
});
