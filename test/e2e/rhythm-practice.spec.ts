import type { Locator, Page } from '@playwright/test';
import { clap, click, mixHits, organ, woodblock, SAMPLE_RATE, type Hit } from '../../src/audio/synth';
import { clamp } from '../../src/exercises/sound';
import { hook } from './support/app';
import { setAudio } from './support/audio';
import { heard, observeAudio, soundPlays, tape } from './support/practice-audio';
import { expect, test } from './support/test';

/** The panel's one Practise tile, which opens the rhythm (the way on to the pitches is pitch-practice.spec.ts's). */
const trigger = (page: Page) => page.getByRole('button', { name: 'Practise the tune' });
const view = (page: Page) => page.getByRole('dialog', { name: 'Practise the rhythm' });
/** One of the two ways to practise, in the view on show: the one that is on, and the way to the other. */
const way = (page: Page, name: 'Rhythm' | 'Pitch') => page.locator('dialog[open]').getByRole('button', { name, exact: true });
const key = (page: Page, name: string) => page.locator('#stave-keys').getByRole('button', { name, exact: true });
/** The note of `beats` beats (1 to 4), chosen over the pitch keys before its pitch. */
const noteLength = (page: Page, beats: 1 | 2 | 3 | 4) => page.getByRole('radiogroup', { name: 'Note length' })
    .getByRole('radio', { name: ['Crotchet, 1 beat', 'Minim, 2 beats', 'Dotted minim, 3 beats', 'Semibreve, 4 beats'][beats - 1], exact: true });
const source = async (page: Page) => (await hook(page, 'getSources')).origin.resources;
const steadyBeat = (page: Page) => view(page).getByRole('switch', { name: 'Play the steady beat' });

async function open(page: Page) {
    await page.goto('/resource-creator-notation/');
    await expect(trigger(page)).toBeVisible();
}

/**
 * Write the brief's tune in G major, 4/4 at 80 beats a minute: G for a beat, A for 2, F sharp for 2 (over the barline),
 * a beat's rest, then G for 2. By pointer, or by touch.
 */
async function writeGateTune(page: Page, by: 'click' | 'tap' = 'click') {
    const press = (target: Locator) => (by === 'tap' ? target.tap() : target.click());
    await page.locator('#stave-key').selectOption({ label: 'G' });
    await press(key(page, 'G'));
    await press(noteLength(page, 2));
    await press(key(page, 'A'));
    await press(key(page, 'F sharp'));
    await press(noteLength(page, 1));
    await press(page.getByRole('button', { name: 'Rest', exact: true }));
    await press(noteLength(page, 2));
    await press(key(page, 'G'));
}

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
 * (clicks at 0.3, and the accented click of a bar's first beat at 0.4; a woodblock's knocks at 0.5 where the phrase is
 * shorter than the count-in), a click on each of the phrase's beats with the beat clicks on, then one sound a note, at
 * its first beat: hummed at 392 Hz for 0.88 of its length (at 0.45) where any note lasts more than a beat, clapped (at
 * 0.5) otherwise. A rest has no sound, and a note held over a barline sounds once. The beat and the clap are at the
 * levels of a video made in Create.
 */
function expected(p: Phrase, beatClicks: boolean): Float32Array {
    const beat = 60 / p.bpm;
    const accent = (b: number) => (b - p.countIn) % p.metre === 0;
    const level = (b: number) => (accent(b) ? 0.4 : 0.3);
    const knocks = p.beats < p.countIn;
    const hits: Hit[] = [];
    for (let b = 0; b < p.countIn; b++) hits.push(knocks ? { at: b * beat, voice: woodblock(), gain: 0.5 } : { at: b * beat, voice: click(accent(b)), gain: level(b) });
    if (beatClicks) for (let b = p.countIn; b < p.countIn + p.beats; b++) hits.push({ at: b * beat, voice: click(accent(b)), gain: level(b) });
    const hum = p.notes.some(([, n]) => n > 1);
    p.notes.forEach(([at, n], k) => hits.push(hum
        ? { at: (p.countIn + at) * beat, voice: organ(392, n * beat * 0.88), gain: 0.45 }
        : { at: (p.countIn + at) * beat, voice: clap(k + 1), gain: 0.5 }));
    return clamp(mixHits(hits, (p.countIn + p.beats) * beat + 0.6));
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
            const first = b % phrase.metre === 0;
            const tick = click(first);
            let off = 0;
            for (let i = from(b); i < from(b + 1); i++) off = Math.max(off, Math.abs(samples[i] - (beatClicks ? (first ? 0.4 : 0.3) * tick.at((i - from(b)) / SAMPLE_RATE) : 0)));
            expect(off, `beat ${b}: a rest, ${beatClicks ? 'a click alone' : 'silent'}`).toBeLessThan(1e-6);
        }
    }
}

test('authored G-major phrase keeps its cross-bar hold, silence, cursor, spelling and undo; A cannot play over B @smoke', async ({ page, browserName }) => {
    await observeAudio(page);
    await open(page);
    await writeGateTune(page);
    const stave = page.locator('#stave-board');
    const before = await source(page);
    expect(before[0].definition.events.map((e: { beats: number }) => e.beats)).toEqual([1, 2, 2, 1, 2]);
    const cursor = await stave.getAttribute('aria-label');
    const originalUrl = page.url();
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    // The focus is on the first thing in the view, the way that is on, where its ring can be seen.
    await expect(way(page, 'Rhythm')).toBeFocused();
    await expect(view(page).getByRole('list', { name: 'Bar 1' }).locator('strong')).toHaveText(['Strike', 'Strike', 'Hold', 'Strike']);
    await expect(view(page).getByRole('list', { name: 'Bar 2' }).locator('strong')).toHaveText(['Hold', 'Rest', 'Strike', 'Hold']);
    // The F sharp held over the barline says where it was struck; each bar is named once, by its heading.
    await expect(view(page).getByRole('list', { name: 'Bar 2' }).getByRole('listitem').first()).toHaveText('Beat 1Holdfrom bar 1');
    await expect(view(page).locator('ol[aria-label]')).toHaveCount(0);
    await expect(view(page).getByRole('heading', { level: 3 })).toHaveText(['Bar 1', 'Bar 2']);
    // The tune's own metre, tempo, count-in and steady beat: nothing put in their place.
    await expect(view(page).locator('#rhythm-practice-summary')).toHaveText('2 bars of 4/4 at 80 beats a minute, after a count-in of 4 beats.');
    // A screen reader hears that line as the view opens: it describes the view.
    await expect(view(page)).toHaveAccessibleDescription('2 bars of 4/4 at 80 beats a minute, after a count-in of 4 beats.');
    await expect(steadyBeat(page)).toBeChecked();
    expect(page.url()).toBe(originalUrl);
    expect((await tape(page)).starts).toBe(0);
    await page.keyboard.press('Control+z');
    expect(await source(page)).toEqual(before);
    // On past the way to the pitches, to Play.
    await page.keyboard.press('Tab');
    await expect(way(page, 'Pitch')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(view(page).getByRole('button', { name: 'Play rhythm' })).toBeFocused();
    // The focus can be seen: a ring around the button reached by the keyboard.
    expect(await view(page).getByRole('button', { name: 'Play rhythm' }).evaluate((b) => { const s = getComputedStyle(b); return [s.outlineStyle, parseFloat(s.outlineWidth) >= 3]; }))
        .toEqual(['solid', true]);
    await page.keyboard.press('Space');
    await expect(view(page).getByRole('status')).toHaveText('Count-in.');
    // The count-in's picture is ringed as a beat is, so the wait is seen as well as heard.
    const countIn = view(page).locator('[data-fact="count-in"]');
    await expect(countIn).toHaveAttribute('aria-current', 'step');
    expect(await countIn.locator('.pi').evaluate((pic) => { const s = getComputedStyle(pic); return `${s.outlineStyle} ${s.outlineWidth}`; })).toBe('solid 4px');
    await expect(view(page).getByRole('list', { name: 'Bar 1' }).locator('[aria-current=step]')).toContainText('Beat 1');
    await expect(countIn).not.toHaveAttribute('aria-current');
    await expect(view(page).getByRole('status')).toHaveText('Playing rhythm.');
    // The beat being heard is ringed, a shape and not a colour alone; no other beat is.
    const rings = await view(page).locator('li[data-kind]').evaluateAll((cells) => cells.map((li) => {
        const s = getComputedStyle(li);
        return li.hasAttribute('aria-current') ? `heard: ${s.outlineStyle} ${s.outlineWidth}` : s.outlineStyle;
    }));
    expect(rings.filter((ring) => ring.startsWith('heard'))).toEqual(['heard: solid 4px']);
    expect(rings.filter((ring) => !ring.startsWith('heard'))).toEqual(Array(7).fill('none'));
    // Its sound, wherever this browser can play one (soundPlays): the rest of the case checks it only there.
    const sound = await soundPlays(page, browserName);
    // The brief's attacks, after the count-in: 0, 0.75, 2.25 and 4.5 s (beats 0, 1, 3 and 6 at 80 beats a minute).
    if (sound) await expectTrack(page, 0, { bpm: 80, metre: 4, countIn: 4, beats: 8, notes: [[0, 1], [1, 2], [3, 2], [6, 2]] }, true);
    await page.keyboard.press('Escape');
    await expect(view(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    expect(await tape(page)).toMatchObject(sound ? { active: 0, starts: 1, stops: 1 } : { active: 0, starts: 0, stops: 0 });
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
    await noteLength(page, 1).click();
    await key(page, 'G').click();
    await page.locator('#stave-time').selectOption('3');
    await page.locator('#btn-stave-video').click();
    await expect(page.locator('#result-view')).toBeVisible();
    await setAudio(page, { tempo: 100, beat: false });
    await page.locator('#back-to-sync-from-result').click();
    await trigger(page).click();
    await expect(view(page).locator('#rhythm-practice-summary')).toHaveText('3 bars of 3/4 at 100 beats a minute, after a count-in of 3 beats.');
    await expect(steadyBeat(page)).not.toBeChecked();
    const parts = await view(page).locator('li[data-kind]').evaluateAll((cells) => cells.map((cell) => (cell as HTMLElement).dataset.kind));
    // Eight beats of 3/4 end on beat 2 of bar 3: a rest fills it.
    expect(parts).toEqual(['rest', 'rest', 'strike', 'strike', 'hold', 'rest', 'strike', 'hold', 'rest']);
    // A bar of three fills its row: its third beat ends where the row does, not three-quarters of the way along.
    const waltz = view(page).getByRole('list', { name: 'Bar 1' });
    const [row, third] = [(await waltz.boundingBox())!, (await waltz.getByRole('listitem').nth(2).boundingBox())!];
    expect(Math.abs(row.x + row.width - (third.x + third.width))).toBeLessThanOrEqual(1);
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    if (sound) {
        await expect.poll(async () => (await tape(page)).starts).toBe(2);
        await expectTrack(page, 1, { bpm: 100, metre: 3, countIn: 3, beats: 9, notes: [[2, 1], [3, 2], [6, 2]] }, false);
    } else {
        await expect(view(page).getByRole('status')).toHaveText('Count-in.');
        await expect(view(page).getByRole('status')).toHaveText('Playing rhythm.');
    }
    await view(page).getByRole('button', { name: 'Back to the tune' }).click();
    expect(await tape(page)).toEqual(sound ? { active: 0, max: 1, starts: 2, stops: 2 } : { active: 0, max: 0, starts: 0, stops: 0 });
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.');
    expect(await tape(page)).toMatchObject(sound ? { active: 0, max: 1, starts: 3 } : { active: 0, max: 0, starts: 0 });
});

test('a completed phrase does not supply the audio for the next handoff', async ({ page }) => {
    await observeAudio(page);
    await open(page);
    await key(page, 'C').click();
    await trigger(page).click();
    // Stop rhythm stops the sound at once and says so; Play then starts it again from the count-in, never a second sound.
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect.poll(async () => (await tape(page)).active).toBe(1);
    await view(page).getByRole('button', { name: 'Stop rhythm' }).click();
    await expect(view(page).getByRole('status')).toHaveText('Playback stopped.');
    expect(await tape(page)).toMatchObject({ active: 0, starts: 1 });
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.');
    expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 2 });
    await view(page).getByRole('button', { name: 'Back to the tune' }).click();
    // In 2/4 the count-in is two bars: C and E are one bar, shorter than it.
    await page.locator('#stave-time').selectOption('2');
    await key(page, 'E').click();
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(3);
    // Two beats, shorter than the count-in: counted in by knocks, and every note a beat, so clapped.
    await expectTrack(page, 2, { bpm: 80, metre: 2, countIn: 4, beats: 2, notes: [[0, 1], [1, 1]] }, true);
    await view(page).getByRole('button', { name: 'Back to the tune' }).click();
    expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 3 });
});

test.describe('touch and empty input', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });
    test('empty stave is explained, then a short phrase fits and returns without autoplay', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        const empty = await source(page);
        await trigger(page).tap();
        await expect(page.locator('#stave-refused')).toHaveText('Write a note on the stave first.');
        await expect(view(page)).toHaveCount(0);
        expect(await source(page)).toEqual(empty);
        // A rest alone has no rhythm to practise either: it is said, and the tune is left as it is.
        await page.getByRole('button', { name: 'Rest', exact: true }).tap();
        await expect(page.locator('#stave-refused')).toBeHidden();
        const rest = await source(page);
        await trigger(page).tap();
        await expect(page.locator('#stave-refused')).toHaveText('Write a note on the stave first.');
        await expect(view(page)).toHaveCount(0);
        expect(await source(page)).toEqual(rest);
        await key(page, 'G').tap();
        await trigger(page).tap();
        // The rest, G, and the two rests that fill their bar.
        await expect(view(page).locator('strong')).toHaveText(['Rest', 'Strike', 'Rest', 'Rest']);
        expect(await view(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        expect((await tape(page)).starts).toBe(0);
        await view(page).getByRole('button', { name: 'Back to the tune' }).tap();
        await expect(trigger(page)).toBeFocused();
    });
});

test.describe('the steady beat and the bars', () => {
    test('the steady beat starts as the tune has it, is for this view\'s playing only, and comes in or goes while the rhythm sounds, which goes on from where it is', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await noteLength(page, 2).click();
        await key(page, 'C').click();
        await noteLength(page, 1).click();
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
        // On again while it plays: nothing stops and nothing is begun again. The sound given is the rest of the same rhythm
        // with its clicks, from part of the way through; what lights goes on, each beat once; and Stop is still Stop.
        await expect(view(page).locator('li[aria-current]')).toHaveCount(1);
        await view(page).evaluate((dialog) => {
            const cells = [...dialog.querySelectorAll('li[data-kind]')], lit: number[] = [cells.indexOf(dialog.querySelector('li[aria-current]')!)];
            Object.assign(window, { litSince: lit });
            new MutationObserver((changes) => { for (const { target } of changes) if ((target as Element).hasAttribute('aria-current')) lit.push(cells.indexOf(target as Element)); })
                .observe(dialog, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
        });
        await steadyBeat(page).click();
        await expect.poll(async () => (await tape(page)).starts).toBe(2);
        await expect(view(page).getByRole('button', { name: 'Stop rhythm' })).toBeVisible();
        await expect(view(page).getByRole('status')).toHaveText('Playing rhythm.');
        const whole = expected(phrase, true), { samples: on } = await heard(page, 1), from = whole.length - on.length;
        expect(from / SAMPLE_RATE, 'past the count-in, and not past the end').toBeGreaterThan(4 * 0.75);
        expect(on.length / SAMPLE_RATE).toBeGreaterThan(0.6);
        let worst = 0;
        for (let i = 0; i < on.length; i++) worst = Math.max(worst, Math.abs(on[i] - whole[from + i]));
        expect(worst, 'the rest of the rhythm, with its clicks').toBeLessThan(1e-6);
        await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.', { timeout: 10_000 });
        const lit = await page.evaluate(() => (window as any).litSince as number[]);
        expect(lit, 'each beat after it lights once, in turn, to the last').toEqual([0, 1, 2, 3].slice(lit[0]));
        await view(page).getByRole('button', { name: 'Back to the tune' }).click();
        // Nothing was written back: not the tune's music, not its Audio setting.
        expect(await source(page)).toEqual(before);
        expect(await page.locator('#audio-beat').evaluate((box) => (box as HTMLInputElement).checked)).toBe(true);
        // Turned off in the view and closed, the tune's Audio setting is still on, and the view opens again as the tune has it.
        await trigger(page).click();
        await steadyBeat(page).click();
        await page.keyboard.press('Escape');
        await expect(view(page)).toHaveCount(0);
        expect(await page.locator('#audio-beat').evaluate((box) => (box as HTMLInputElement).checked)).toBe(true);
        expect(await source(page)).toEqual(before);
        await trigger(page).click();
        await expect(steadyBeat(page)).toBeChecked();
        expect(await tape(page)).toMatchObject({ active: 0, starts: 2 });
    });

    test('Beat pressed over and over in one playing: each time the rhythm goes on from where it is, in the count-in and after it; every beat lights once, in turn, and it is over when it would have been', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await noteLength(page, 4).click();
        for (const name of ['C', 'E']) await key(page, name).click();
        await trigger(page).click();
        await view(page).evaluate((dialog) => {
            const cells = [...dialog.querySelectorAll('li[data-kind]')], lit: number[] = [], ended = { at: 0 };
            Object.assign(window, { litSince: lit, rhythmEnded: ended });
            new MutationObserver((changes) => { for (const { target } of changes) if ((target as Element).hasAttribute('aria-current')) lit.push(cells.indexOf(target as Element)); })
                .observe(dialog, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
            new MutationObserver(() => { if (dialog.querySelector('[role=status]')!.textContent === 'Rhythm finished.') ended.at = performance.now(); }).observe(dialog, { subtree: true, childList: true, characterData: true });
        });
        // (The count-in is lit too, and is no beat of the tune: -1.)
        const lit = () => page.evaluate(() => (window as any).litSince as number[]);
        await view(page).getByRole('button', { name: 'Play rhythm' }).click();
        const phrase = { bpm: 80, metre: 4, countIn: 4, beats: 8, notes: [[0, 4], [4, 4]] } as const;
        const starts = () => page.evaluate(() => ((window as any).practiceAudio.starts as { heardAt: number }[]).map((s) => s.heardAt));
        let on = true;
        const went: number[] = [];
        for (const [n, at] of [-1, 1, 3, 5].entries()) {
            await expect.poll(async () => (await lit()).includes(at), { intervals: [30], timeout: 10_000 }).toBe(true);
            await steadyBeat(page).click();
            on = !on;
            await expect.poll(async () => (await tape(page)).starts, { intervals: [30] }).toBe(n + 2);
            const whole = expected(phrase, on), { samples } = await heard(page, n + 1), from = whole.length - samples.length;
            let worst = 0;
            for (let i = 0; i < samples.length; i++) worst = Math.max(worst, Math.abs(samples[i] - whole[from + i]));
            expect(worst, `press ${n + 1}: the rest of the rhythm, ${on ? 'with' : 'without'} its clicks`).toBeLessThan(1e-6);
            // As far into the rhythm as the time that has gone by since it began, a small part of a beat either way.
            const [first, ...later] = await starts();
            went.push(from / SAMPLE_RATE - (later[n] - first) / 1000);
            expect(Math.abs(went[n]), `press ${n + 1}: ${went[n].toFixed(3)} s from where it was`).toBeLessThan(0.15);
            expect((await tape(page)).active, 'one sound at a time').toBe(1);
        }
        await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.', { timeout: 10_000 });
        expect((await lit()).filter((beat) => beat >= 0), 'each beat once, in turn').toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        const took = await page.evaluate(() => ((window as any).rhythmEnded.at - (window as any).practiceAudio.starts[0].heardAt) / 1000);
        expect(Math.abs(took - expected(phrase, true).length / SAMPLE_RATE), `it took ${took.toFixed(2)} s`).toBeLessThan(0.3);
        // Played again it is played from its start, count-in and all.
        await view(page).getByRole('button', { name: 'Play rhythm' }).click();
        await expect.poll(async () => (await tape(page)).starts).toBe(6);
        await expectTrack(page, 5, phrase, true);
    });

    test('Stop is Stop while the beat is being put in: a press made before the new sound is ready stops the rhythm', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await noteLength(page, 4).click();
        for (const name of ['C', 'E', 'G']) await key(page, name).click();
        await trigger(page).click();
        await view(page).getByRole('button', { name: 'Play rhythm' }).click();
        await expect(view(page).getByRole('status')).toHaveText('Playing rhythm.', { timeout: 10_000 });
        // A slow machine is still making the sound with the beat in it, or without, as Stop is pressed: the press comes first.
        const name = await view(page).evaluate((dialog) => {
            const beat = dialog.querySelector<HTMLInputElement>('#rhythm-practice-beat')!, play = dialog.querySelector<HTMLElement>('#rhythm-practice-play')!;
            const press = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
            beat.click();
            play.dispatchEvent(press);
            return play.getAttribute('aria-label');
        });
        expect(name).toBe('Play rhythm');
        await expect(view(page).getByRole('status')).toHaveText('Playback stopped.');
        await expect.poll(async () => (await tape(page)).active).toBe(0);
    });

    test('the last bar is whole, as the stave draws it: the rests that fill it are its beats, as wide as the beats before, and every beat is named in words as well as drawn', async ({ page }) => {
        await open(page);
        await noteLength(page, 4).click();
        await key(page, 'C').click();
        await noteLength(page, 1).click();
        await key(page, 'D').click();
        await page.getByRole('button', { name: 'Rest', exact: true }).click();
        await trigger(page).click();
        const one = view(page).getByRole('list', { name: 'Bar 1' }).getByRole('listitem');
        const two = view(page).getByRole('list', { name: 'Bar 2' }).getByRole('listitem');
        await expect(one.locator('strong')).toHaveText(['Strike', 'Hold', 'Hold', 'Hold']);
        // D, the rest written after it, and the two rests that fill the bar.
        await expect(two.locator('strong')).toHaveText(['Strike', 'Rest', 'Rest', 'Rest']);
        await expect(view(page).getByRole('list', { name: 'Bar 3' })).toHaveCount(0);
        const width = async (cell: ReturnType<typeof one.nth>) => (await cell.boundingBox())!.width;
        for (const i of [0, 1, 2, 3]) expect(Math.abs(await width(two.nth(i)) - await width(one.nth(i))), `bar 2, beat ${i + 1}`).toBeLessThanOrEqual(1);
        // Not by colour alone: a held beat's border is dashed, a rest's ground differs, and each says what it is.
        const look = (cell: ReturnType<typeof one.nth>) => cell.evaluate((li) => { const s = getComputedStyle(li); return [s.borderTopStyle, s.backgroundColor]; });
        const [strike, hold, rest] = [await look(one.nth(0)), await look(one.nth(1)), await look(two.nth(1))];
        expect(strike[0]).toBe('solid');
        expect(hold[0]).toBe('dashed');
        expect(rest[1]).not.toBe(strike[1]);
    });
});

test.describe('in time with the sound', () => {
    /**
     * Record, on the page's clock, each change of what is lit in the view: a beat's place among all the beats, 'count-in'
     * for the count-in's picture at the top, or -1 for nothing. More than one thing lit at once is told as all of them.
     */
    const watchLights = (page: Page) => page.evaluate(() => {
        const dialog = document.querySelector('#rhythm-practice')!, cells = [...dialog.querySelectorAll('li[data-kind]')];
        const lights: { t: number; lit: number | string }[] = [];
        Object.assign(window, { practiceLights: lights });
        new MutationObserver(() => {
            const on = [...dialog.querySelectorAll<HTMLElement>('[aria-current]')].map((lit) => lit.dataset.fact ?? cells.indexOf(lit));
            const lit = on.length > 1 ? on.join(' and ') : on[0] ?? -1;
            if (lights.length === 0 || lights[lights.length - 1].lit !== lit) lights.push({ t: performance.now(), lit });
        }).observe(dialog, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    });

    test('the count-in\'s own picture is lit while it is counted, then each beat as it is heard, and the last goes out as the tune ends', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await writeGateTune(page);
        await trigger(page).click();
        await watchLights(page);
        await view(page).getByRole('button', { name: 'Play rhythm' }).click();
        await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.', { timeout: 20_000 });
        const { heardAt, lights, kinds } = await page.evaluate(() => ({
            heardAt: (window as any).practiceAudio.starts[0].heardAt as number,
            lights: (window as any).practiceLights as { t: number; lit: number | string }[],
            kinds: [...document.querySelectorAll<HTMLElement>('#rhythm-practice-bars li[data-kind]')].map((cell) => cell.dataset.kind),
        }));
        // The count-in, which no beat of the tune is lit for; each of the 8 beats in turn; then none.
        expect(lights.map(({ lit }) => lit)).toEqual(['count-in', 0, 1, 2, 3, 4, 5, 6, 7, -1]);
        // At 80 beats a minute a beat is 0.75 s and the count-in 3 s: beat b lights 3 + 0.75 b s after the sound is first
        // heard, never before, and within a few frames (0.1 s, past which a light would be seen to trail its sound); the
        // last goes out at 9 s, as the tune ends, not as its sound dies away.
        const late = lights.map(({ t }, k) => t - heardAt - (k ? 3 + k : 0) * 750);
        for (const [k, ms] of late.entries()) {
            const what = k === 0 ? 'the count-in' : k < 9 ? `beat ${k}` : 'the light going out';
            expect(ms, `${what}: ${ms.toFixed(1)} ms after it is heard`).toBeGreaterThanOrEqual(-1);
            expect(ms, `${what}: ${ms.toFixed(1)} ms after it is heard`).toBeLessThan(100);
        }
        // The brief's attacks after the count-in, at 0, 0.75, 2.25 and 4.5 s, are heard as struck beats light.
        const litAt = (s: number) => lights.find(({ t }) => Math.abs(t - heardAt - 3000 - s * 1000) < 100)!.lit;
        expect([0, 0.75, 2.25, 4.5].map((s) => kinds[litAt(s) as number])).toEqual(['strike', 'strike', 'strike', 'strike']);
        test.info().annotations.push({ type: 'lit after heard (ms)', description: late.map((ms) => ms.toFixed(1)).join(', ') });
    });

    for (const scheme of ['light', 'dark'] as const) {
        test(`forced colours (the ${scheme} page): the count-in is ringed in the text colour, as the beat being heard is`, async ({ page }) => {
            await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
            await open(page);
            await writeGateTune(page);
            await trigger(page).click();
            const ring = (what: Locator) => what.evaluate((el) => { const s = getComputedStyle(el); return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`; });
            const text = await view(page).evaluate((el) => getComputedStyle(el).color);
            await view(page).getByRole('button', { name: 'Play rhythm' }).click();
            // Its picture keeps its own colours, so its ring would keep the page's yellow, which cannot be seen on white.
            expect(await ring(view(page).locator('[data-fact="count-in"][aria-current] .pi')), 'the count-in').toBe(`solid 4px ${text}`);
            expect(await ring(view(page).locator('li[aria-current=step]').first()), 'a beat').toBe(`solid 4px ${text}`);
        });
    }
});

for (const [device, viewport] of [['phone', { width: 390, height: 800 }], ['tablet', { width: 768, height: 1024 }]] as const) {
    test.describe(`by touch on a ${device}`, () => {
        test.use({ hasTouch: true, isMobile: true, viewport });
        test(`the brief's tune, written by taps, opens in a view that fits, with controls of at least 44 px; it plays, stops and closes by taps (${viewport.width}x${viewport.height})`, async ({ page }) => {
            await observeAudio(page);
            await open(page);
            await writeGateTune(page, 'tap');
            const before = await source(page);
            await trigger(page).tap();
            await expect(view(page)).toBeVisible();
            await expect(view(page).locator('li[data-kind]')).toHaveCount(8);
            // The view is on the screen, with no sideways scrolling, and every beat of the tune is in it.
            const box = (await view(page).boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
            expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
            expect(await view(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
            const play = view(page).getByRole('button', { name: 'Play rhythm' });
            const beatSwitch = view(page).locator('label[for="rhythm-practice-beat"]');
            const back = view(page).getByRole('button', { name: 'Back to the tune' });
            for (const [name, target] of [['Practise', trigger(page)], ['Play rhythm', play], ['the steady beat switch', beatSwitch], ['Back to the tune', back]] as const) {
                const size = (await target.boundingBox())!;
                expect(Math.min(size.width, size.height), `${name}: ${size.width} x ${size.height} px`).toBeGreaterThanOrEqual(44);
            }
            await play.tap();
            await expect.poll(async () => (await tape(page)).active).toBe(1);
            await beatSwitch.tap();
            await expect(steadyBeat(page)).not.toBeChecked();
            // The rhythm goes on, without the beat, until Stop is pressed.
            await expect.poll(async () => (await tape(page)).starts).toBe(2);
            await expect.poll(async () => (await tape(page)).active).toBe(1);
            await view(page).getByRole('button', { name: 'Stop rhythm' }).tap();
            await expect.poll(async () => (await tape(page)).active).toBe(0);
            await back.tap();
            await expect(view(page)).toHaveCount(0);
            await expect(trigger(page)).toBeFocused();
            expect(await source(page)).toEqual(before);
            expect(await tape(page)).toMatchObject({ active: 0, starts: 2 });
        });
    });
}

test.describe('leaving the view', () => {
    /** The history entry the page is on is the view's own. */
    const onEntry = (page: Page) => page.evaluate(() => history.state?.rhythmPractice === true);

    test('browser Back closes the view and stops its sound; the page, its address, the tune and its undo stay', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await key(page, 'G').click();
        await noteLength(page, 2).click();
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
        // The view is emptied as it closes: no bar of the tune is left in a closed dialog.
        await expect(page.locator('#rhythm-practice-bars > *')).toHaveCount(0);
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

    test('hiding the page or leaving it stops the sound and keeps the view, so a page shown again comes back to it, and Back closes it (simulated)', async ({ page }) => {
        // Simulated: headless Chromium never hides a page or keeps one in its back-forward cache, so the page is told it is
        // hidden, then that it is being left and kept. A real tab, a locked tablet and the cache itself are not tested here.
        await observeAudio(page);
        await open(page);
        await key(page, 'C').click();
        await trigger(page).click();
        const play = view(page).getByRole('button', { name: 'Play rhythm' });
        await play.click();
        await expect.poll(async () => (await tape(page)).active).toBe(1);
        await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
            document.dispatchEvent(new Event('visibilitychange'));
        });
        // Stopped there and then, not left to finish: this tune would end by itself 4.35 s after Play.
        await expect.poll(async () => (await tape(page)).active, { timeout: 1000 }).toBe(0);
        expect((await tape(page)).stops).toBe(1);
        await expect(view(page)).toBeVisible();
        await page.evaluate(() => { delete (document as { hidden?: boolean }).hidden; });
        expect(await page.evaluate(() => document.hidden)).toBe(false);

        await play.click();
        await expect.poll(async () => (await tape(page)).active).toBe(1);
        await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
        await expect.poll(async () => (await tape(page)).active, { timeout: 1000 }).toBe(0);
        expect((await tape(page)).stops).toBe(2);
        // Kept as it was, on its own history entry: shown again, Back closes it rather than doing nothing.
        await expect(view(page)).toBeVisible();
        expect(await onEntry(page)).toBe(true);
        await page.goBack();
        await expect(view(page)).toHaveCount(0);
        expect(await onEntry(page)).toBe(false);
        expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 2, stops: 2 });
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
