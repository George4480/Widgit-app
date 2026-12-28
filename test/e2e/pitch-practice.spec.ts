// Practise the pitch (Notation's Create): a tune's pitches in a row, without its rhythm, over the stave it is written on.
// The brief's phase 3: "Notation → Practise the pitch using the same melodic sequence", with written note names and,
// where a tonic is defined, movable do; its gate, "One known-key phrase gives correct written names and scale degrees".
//
// Since 28 December 2026 the panel has one Practise tile (the owner's logo for it is one picture of rhythm and pitch
// together). It opens the tune's rhythm, and at the top of either view, in the two sections' own logos, is the way to
// the other: how the two are joined is tested here, at the end of the file.
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { bell, mixHits, organ, SAMPLE_RATE, type Hit, type Voice } from '../../src/audio/synth';
import { clamp } from '../../src/exercises/sound';
import type { PitchDefinition } from '../../src/music/pitch';
import { hook, saveProject } from './support/app';
import { setAudio } from './support/audio';
import { contrastRatio, parseColour } from './support/colour';
import { holdFileRead } from './support/hold';
import { heard, observeAudio, soundPlays, tape } from './support/practice-audio';
import { makeVideo, noteLength, pitchKey, startMaking, writeTheFixture } from './support/stave';
import { expect, test } from './support/test';

const trigger = (page: Page) => page.getByRole('button', { name: 'Practise the tune' });
const view = (page: Page) => page.getByRole('dialog', { name: 'Practise the pitch' });
const rhythmView = (page: Page) => page.getByRole('dialog', { name: 'Practise the rhythm' });
/** The two ways to practise, at the top of whichever view is on show. */
const way = (page: Page, to: 'Rhythm' | 'Pitch') => page.locator('dialog[open]').getByRole('group', { name: 'Practise' }).getByRole('button', { name: to, exact: true });
/** Open the view as a teacher does: Practise, then Pitch. */
async function openPitch(page: Page, by: 'click' | 'tap' = 'click') {
    await trigger(page)[by]();
    await expect(rhythmView(page)).toBeVisible();
    await way(page, 'Pitch')[by]();
    await expect(view(page)).toBeVisible();
}
const cells = (page: Page) => view(page).getByRole('listitem');
const play = (page: Page) => view(page).getByRole('button', { name: 'Play pitches' });
const playDo = (page: Page) => view(page).getByRole('button', { name: 'Play do' });
const back = (page: Page) => view(page).getByRole('button', { name: 'Back to the tune' });
const status = (page: Page) => view(page).getByRole('status');
const source = async (page: Page) => (await hook(page, 'getSources')).origin.resources;
/** The bells in the row, by their cards' ids, and the pitch written under each. */
const bells = (page: Page) => cells(page).evaluateAll((items) => items.map((li) => (li as HTMLElement).dataset.bell));
const written = (page: Page) => view(page).locator('.practice-pitch').allTextContents();
/** Every bell's picture has loaded, at its file's own size. */
const picturesIn = async (page: Page) => {
    await expect.poll(() => cells(page).locator('img').evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
};

/**
 * A row as Practise the pitch should sound it, built here from its notes' MIDI numbers alone, not by the app's code: one
 * sound a note at equal temperament (A above middle C at 440 Hz), a beat apart, each at 0.55 (a bell heard by itself),
 * and a second and a half for the last to ring. A bell unless another voice is given; a held voice lasts 0.88 of a beat.
 */
function expectedRow(midis: readonly number[], bpm: number, voice: (hz: number, seconds: number) => Voice = (hz) => bell(hz)): Float32Array {
    const beat = 60 / bpm;
    const hits: Hit[] = midis.map((m, i) => ({ at: i * beat, voice: voice(440 * 2 ** ((m - 69) / 12), beat * 0.88), gain: 0.55 }));
    return clamp(mixHits(hits, (midis.length - 1) * beat + 1.5));
}

/** The page's `index`th sound is that row, sample for sample. */
async function expectRow(page: Page, index: number, midis: readonly number[], bpm: number, voice?: (hz: number, seconds: number) => Voice) {
    const { rate, samples } = await heard(page, index);
    expect(rate).toBe(SAMPLE_RATE);
    const want = expectedRow(midis, bpm, voice);
    expect(samples.length).toBe(want.length);
    let worst = 0;
    let where = 0;
    for (let i = 0; i < want.length; i++) {
        const d = Math.abs(samples[i] - want[i]);
        if (d > worst) { worst = d; where = i; }
    }
    expect(worst, `each note at its own pitch (the largest difference is at ${(where / SAMPLE_RATE).toFixed(3)} s)`).toBeLessThan(1e-6);
}

/** Where each bell stands on the screen: its top, in CSS pixels. */
const tops = (page: Page) => cells(page).evaluateAll((items) => items.map((li) => li.getBoundingClientRect().top));

test('the brief\'s tune in G: its four pitches in a row, each with its bell, its written pitch and its place; opened, played and closed by the keyboard, with the tune as it was @smoke', async ({ page, browserName }) => {
    await observeAudio(page);
    await startMaking(page);
    await writeTheFixture(page);
    const stave = page.locator('#stave-board');
    const before = await source(page);
    // The tune has a rest and two notes held over more than a beat: five events, of which four sound.
    expect((before[0].definition as PitchDefinition).events.map((e) => [e.degree, e.beats])).toEqual([[1, 1], [2, 2], [7, 2], [null, 1], [1, 2]]);
    const cursor = await stave.getAttribute('aria-label');
    const address = page.url();

    await trigger(page).focus();
    await page.keyboard.press('Enter');
    // The rhythm's view, with the way to this one a Tab back from its title: the same tune, its other way.
    await expect(rhythmView(page).getByRole('heading', { level: 2 })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(way(page, 'Pitch')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(view(page).getByRole('heading', { level: 2 })).toBeFocused();
    // The gate: a phrase in a known key gives the written names and the scale points. G major: do, re, ti, do.
    await expect(view(page).getByRole('list', { name: 'The tune\'s pitches, in order' })).toBeVisible();
    await expect(cells(page)).toHaveCount(4);
    expect(await bells(page)).toEqual(['do', 're', 'ti', 'do']);
    await expect(cells(page).getByRole('img')).toHaveCount(4);
    expect(await cells(page).locator('img').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).alt))).toEqual(['Do', 'Re', 'Ti', 'Do']);
    expect(await written(page)).toEqual(['G', 'A', 'F♯', 'G']);
    // For a reader: the bell by its picture's name, the pitch as it is said, and how far it is from the one before.
    await expect(cells(page).locator('.vh')).toHaveText(['G, the first pitch', 'A, 1 step higher', 'F sharp, 2 steps lower', 'G, 1 step higher']);
    await expect(cells(page).locator('.practice-pitch').first()).toHaveAttribute('aria-hidden', 'true');
    await picturesIn(page);
    // Each bell is the Pitch section's own card, as its Create page shows it.
    expect(await cells(page).locator('img').evaluateAll((imgs) => imgs.map((i) => /\/assets\/(do|re|ti)-[\w-]+\.jpg$/.exec((i as HTMLImageElement).src)?.[1]))).toEqual(['do', 're', 'ti', 'do']);
    // The tune's shape: the A a step above the Gs, the F sharp a step below, the two Gs level; a step is the same rise each time.
    const [g1, a, f, g2] = await tops(page);
    expect(Math.abs(g1 - g2)).toBeLessThan(0.5);
    expect(g1 - a).toBeGreaterThan(4);
    expect(Math.abs((g1 - a) - (f - g1))).toBeLessThan(0.5);
    // The row is as tall as the tune is in pitch, from its F sharp to its A, and no taller.
    const rowBox = (await view(page).locator('#pitch-practice-notes').boundingBox())!;
    const cellBox = (await cells(page).first().boundingBox())!;
    expect(Math.abs(rowBox.height - (cellBox.height + (f - a)))).toBeLessThan(1.5);
    // What is hidden is said, and nothing is put in its place: the tune's own key and tempo.
    const says = '4 notes, with do on G. One beat each, at 80 beats a minute, with no rests.';
    await expect(view(page).locator('#pitch-practice-summary')).toHaveText(says);
    await expect(view(page)).toHaveAccessibleDescription(says);
    expect(page.url()).toBe(address);
    expect((await tape(page)).starts).toBe(0);
    // Undo's keys in the view do not reach the tune.
    await page.keyboard.press('Control+z');
    expect(await source(page)).toEqual(before);

    await page.keyboard.press('Tab');
    await expect(play(page)).toBeFocused();
    expect(await play(page).evaluate((b) => { const s = getComputedStyle(b); return [s.outlineStyle, parseFloat(s.outlineWidth) >= 3]; })).toEqual(['solid', true]);
    await page.keyboard.press('Space');
    await expect(status(page)).toHaveText('Playing the pitches.');
    await expect(view(page).getByRole('button', { name: 'Stop pitches' })).toBeVisible();
    await expect(cells(page).first()).toHaveAttribute('aria-current', 'step');
    // The pitch being heard is ringed, a shape and not a colour alone; no other is.
    const rings = await cells(page).evaluateAll((items) => items.map((li) => {
        const s = getComputedStyle(li);
        return li.hasAttribute('aria-current') ? `heard: ${s.outlineStyle} ${s.outlineWidth}` : s.outlineStyle;
    }));
    expect(rings.filter((ring) => ring.startsWith('heard'))).toEqual(['heard: solid 4px']);
    expect(rings.filter((ring) => !ring.startsWith('heard'))).toEqual(Array(3).fill('none'));
    // Its sound, wherever this browser can play one: G, A, F sharp and G above middle C, a bell each, a beat apart.
    const sound = await soundPlays(page, browserName);
    if (sound) await expectRow(page, 0, [67, 69, 66, 67], 80);
    await expect(status(page)).toHaveText('Pitches finished.', { timeout: 15_000 });
    await expect(view(page).locator('[aria-current]')).toHaveCount(0);
    await expect(play(page)).toBeVisible();

    // Do, by itself: the G above middle C in this key.
    await playDo(page).click();
    await expect(status(page)).toHaveText('Do is G.');
    if (sound) {
        await expect.poll(async () => (await tape(page)).starts).toBe(2);
        await expectRow(page, 1, [67], 80);
    }
    await expect(view(page).locator('[aria-current]')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(view(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    expect(await tape(page)).toMatchObject(sound ? { active: 0, max: 1, starts: 2 } : { active: 0, max: 0, starts: 0 });
    // The tune, its cursor and its undo are as they were.
    expect(await source(page)).toEqual(before);
    await expect(stave).toHaveAttribute('aria-label', cursor!);
    await page.locator('#btn-global-undo').click();
    await expect(page.locator('#stave-said')).toContainText('Undone');
    expect(await source(page)).not.toEqual(before);
    await page.locator('#btn-global-redo').click();
    expect(await source(page)).toEqual(before);
});

test('each pitch lights as it is heard, a beat after the one before, and the last goes out a beat after it starts', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    await writeTheFixture(page);
    await openPitch(page);
    await page.evaluate(() => {
        const list = document.querySelector('#pitch-practice-notes')!;
        const lights: { t: number; lit: number }[] = [];
        Object.assign(window, { practiceLights: lights });
        new MutationObserver(() => {
            const lit = [...list.querySelectorAll('li')].findIndex((cell) => cell.hasAttribute('aria-current'));
            if (lights.length === 0 || lights[lights.length - 1].lit !== lit) lights.push({ t: performance.now(), lit });
        }).observe(list, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    });
    await play(page).click();
    await expect(status(page)).toHaveText('Pitches finished.', { timeout: 15_000 });
    const { heardAt, lights } = await page.evaluate(() => ({
        heardAt: (window as any).practiceAudio.starts[0].heardAt as number,
        lights: (window as any).practiceLights as { t: number; lit: number }[],
    }));
    // Each of the four in turn, then none. The rest and the held beats of the tune take no time here.
    expect(lights.map(({ lit }) => lit)).toEqual([0, 1, 2, 3, -1]);
    // At 80 beats a minute a beat is 0.75 s: pitch k lights 0.75 k s after the sound is first heard, never before it, and
    // within a few frames; the last goes out at 3 s, a beat after it started.
    const late = lights.map(({ t }, k) => t - heardAt - k * 750);
    for (const [k, ms] of late.entries()) {
        const what = k < 4 ? `pitch ${k + 1}` : 'the light going out';
        expect(ms, `${what}: ${ms.toFixed(1)} ms after it is heard`).toBeGreaterThanOrEqual(-1);
        expect(ms, `${what}: ${ms.toFixed(1)} ms after it is heard`).toBeLessThan(100);
    }
    test.info().annotations.push({ type: 'lit after heard (ms)', description: late.map((ms) => ms.toFixed(1)).join(', ') });
});

test('one sound at a time: Stop stops the pitches, Play do takes their place, and Play starts them again from the first', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    await writeTheFixture(page);
    await openPitch(page);
    await play(page).click();
    await expect.poll(async () => (await tape(page)).active).toBe(1);
    await view(page).getByRole('button', { name: 'Stop pitches' }).click();
    await expect(status(page)).toHaveText('Playback stopped.');
    await expect(view(page).locator('[aria-current]')).toHaveCount(0);
    expect(await tape(page)).toMatchObject({ active: 0, starts: 1, stops: 1 });

    await play(page).click();
    await expect(cells(page).first()).toHaveAttribute('aria-current', 'step');
    await playDo(page).click();
    // Do sounds alone: the pitches have stopped, none is lit, and the button offers to play them again.
    await expect(status(page)).toHaveText('Do is G.');
    await expect(view(page).locator('[aria-current]')).toHaveCount(0);
    await expect(play(page)).toBeVisible();
    await expect.poll(async () => (await tape(page)).starts).toBe(3);
    expect(await tape(page)).toMatchObject({ active: 1, max: 1, stops: 2 });
    await expectRow(page, 2, [67], 80);

    await play(page).click();
    await expect(cells(page).first()).toHaveAttribute('aria-current', 'step');
    await expect.poll(async () => (await tape(page)).starts).toBe(4);
    expect(await tape(page)).toMatchObject({ active: 1, max: 1 });
    await expectRow(page, 3, [67, 69, 66, 67], 80);
    await back(page).click();
    await expect(view(page)).toHaveCount(0);
    expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 4 });
});

test('do is the key\'s own: in C the two Cs are do and the crowned high do; in B flat the pitches are spelt with its flats, and Play do sounds B flat', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    // C major, the key a new tune starts in: middle C, the C above it, and the E between.
    await pitchKey(page, 'C').click();
    await pitchKey(page, 'High C').click();
    await pitchKey(page, 'E').click();
    await openPitch(page);
    expect(await bells(page)).toEqual(['do', 'do-high', 'mi']);
    expect(await cells(page).locator('img').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).alt))).toEqual(['Do', 'High do', 'Mi']);
    expect(await written(page)).toEqual(['C', 'C', 'E']);
    await expect(cells(page).locator('.vh')).toHaveText(['C, the first pitch', 'C, 7 steps higher', 'E, 5 steps lower']);
    await expect(view(page).locator('#pitch-practice-summary')).toContainText('3 notes, with do on C.');
    // An octave is seven steps of the same rise: the row is as tall as the tune is, and no taller.
    const [low, high, mi] = await tops(page);
    expect((low - high) / (low - mi)).toBeCloseTo(7 / 2, 1);
    const list = (await view(page).locator('#pitch-practice-notes').boundingBox())!;
    const cell = (await cells(page).first().boundingBox())!;
    expect(Math.abs(list.height - (cell.height + (low - high)))).toBeLessThan(1.5);
    await playDo(page).click();
    await expect(status(page)).toHaveText('Do is C.');
    await expect.poll(async () => (await tape(page)).starts).toBe(1);
    await expectRow(page, 0, [60], 80);
    await play(page).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(2);
    await expectRow(page, 1, [60, 72, 64], 80);
    await back(page).click();

    // The same three notes in B flat: the lines and spaces are the same, the key moves two of them.
    await page.locator('#stave-key').selectOption({ label: 'B♭' });
    await openPitch(page);
    expect(await written(page)).toEqual(['C', 'C', 'E♭']);
    await expect(cells(page).locator('.vh')).toHaveText(['C, the first pitch', 'C, 7 steps higher', 'E flat, 5 steps lower']);
    // Scale points 2 and 4 of B flat major: re twice, an octave apart, and fa. One bell names both res; their places differ.
    expect(await bells(page)).toEqual(['re', 're', 'fa']);
    await expect(view(page).locator('#pitch-practice-summary')).toContainText('with do on B flat.');
    await playDo(page).click();
    await expect(status(page)).toHaveText('Do is B flat.');
    await expect.poll(async () => (await tape(page)).starts).toBe(3);
    // The B flat on the stave, above middle C.
    await expectRow(page, 2, [70], 80);
    await play(page).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(4);
    await expectRow(page, 3, [60, 72, 63], 80);
});

test('the pitches sound as the tune\'s video does: its own pitched sound and its tempo, taken from its Audio and never written back', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    await pitchKey(page, 'D').click();
    await noteLength(page, 3).click();
    await pitchKey(page, 'G').click();
    await page.locator('#btn-stave-video').click();
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
    await setAudio(page, { tempo: 120, sound: 'organ' });
    await page.locator('#back-to-sync-from-result').click();
    const before = await source(page);
    expect(before[0].sound.sound).toBe('organ');
    await openPitch(page);
    await expect(view(page).locator('#pitch-practice-summary')).toHaveText('2 notes, with do on C. One beat each, at 120 beats a minute, with no rests.');
    await play(page).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(1);
    // A held sound, each note for 0.88 of its beat, so the second is heard to start; the dotted minim is no longer than the crotchet.
    await expectRow(page, 0, [62, 67], 120, (hz, seconds) => organ(hz, seconds));
    await back(page).click();
    expect(await source(page)).toEqual(before);
});

test('an empty stave, or one of rests alone, is explained and opens no view', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    await trigger(page).click();
    await expect(page.locator('#stave-said')).toHaveText('Write a note on the stave first.');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await trigger(page).click();
    await expect(page.locator('#stave-said')).toHaveText('Write a note on the stave first.');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(await page.evaluate(() => history.state?.pitchPractice === true || history.state?.rhythmPractice === true)).toBe(false);
    expect((await tape(page)).starts).toBe(0);
});

test('no key pressed while the view is up reaches the tune, wherever the focus is', async ({ page }) => {
    await startMaking(page);
    await writeTheFixture(page);
    const stave = page.locator('#stave-board');
    // The stave was the last thing used, so Delete from nowhere would take a note out of it.
    await stave.focus();
    const before = await source(page);
    const cursor = await stave.getAttribute('aria-label');
    const length = () => page.getByRole('radiogroup', { name: 'Note length' }).getByRole('radio', { checked: true }).getAttribute('aria-label');
    const chosen = await length();
    await openPitch(page);
    const KEYS = ['c', 'd', 'Shift+C', 'r', '1', '3', 'Delete', 'Backspace', 'ArrowLeft', 'ArrowUp', 'Home', 'Control+z'];
    // With the focus in the view, on its title.
    for (const key of KEYS) await page.keyboard.press(key);
    // With the focus nowhere: fallen out of the view to the page under it.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    for (const key of KEYS) await page.keyboard.press(key);
    await expect(view(page)).toBeVisible();
    expect(await source(page)).toEqual(before);
    await back(page).click();
    await expect(view(page)).toHaveCount(0);
    expect(await source(page)).toEqual(before);
    await expect(stave).toHaveAttribute('aria-label', cursor!);
    expect(await length()).toBe(chosen);
    // The keys are the stave's again once the view has gone: a pitch key writes a note, from the stave and from nowhere.
    await stave.focus();
    await page.keyboard.press('c');
    const one = await source(page);
    expect(one).not.toEqual(before);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('d');
    expect(await source(page)).not.toEqual(one);
});

for (const [device, viewport] of [['phone', { width: 390, height: 800 }], ['tablet', { width: 768, height: 1024 }]] as const) {
    test.describe(`by touch on a ${device}`, () => {
        test.use({ hasTouch: true, isMobile: true, viewport });
        test(`the brief's tune, written by taps, opens in a view that fits, with controls of at least 44 px; it plays, sounds do and closes by taps (${viewport.width}x${viewport.height})`, async ({ page }) => {
            await observeAudio(page);
            await startMaking(page);
            await writeTheFixture(page, 'tap');
            const before = await source(page);
            await openPitch(page, 'tap');
            await expect(view(page)).toBeVisible();
            await expect(cells(page)).toHaveCount(4);
            await picturesIn(page);
            // The view is on the screen, with no sideways scrolling, and every pitch of the tune is in it.
            const box = (await view(page).boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
            expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
            expect(await view(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
            for (const item of await cells(page).all()) {
                const b = (await item.boundingBox())!;
                expect(b.x).toBeGreaterThanOrEqual(box.x);
                expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
            }
            for (const [name, target] of [['Practise', trigger(page)], ['the way to the rhythm', way(page, 'Rhythm')], ['the way on show', way(page, 'Pitch')], ['Play pitches', play(page)], ['Play do', playDo(page)], ['Back to the tune', back(page)]] as const) {
                const size = (await target.boundingBox())!;
                expect(Math.min(size.width, size.height), `${name}: ${size.width} x ${size.height} px`).toBeGreaterThanOrEqual(44);
            }
            await play(page).tap();
            await expect.poll(async () => (await tape(page)).active).toBe(1);
            await playDo(page).tap();
            await expect(status(page)).toHaveText('Do is G.');
            await expect.poll(async () => (await tape(page)).starts).toBe(2);
            await back(page).tap();
            await expect(view(page)).toHaveCount(0);
            await expect(trigger(page)).toBeFocused();
            expect(await source(page)).toEqual(before);
            expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 2 });
        });
    });
}

test.describe('a double press on Close', () => {
    test.use({ hasTouch: true });
    // By a mouse on the stave, by a finger on a tablet's keys, and by a finger on a phone's note lengths: `over` is the
    // views whose Close has something of the stave under it at that size.
    for (const { by, width, height, over } of [
        { by: 'mouse', width: 1440, height: 900, over: ['Rhythm', 'Pitch'] },
        { by: 'finger', width: 1024, height: 768, over: ['Rhythm', 'Pitch'] },
        { by: 'finger', width: 390, height: 844, over: ['Pitch'] },
    ] as const) {
        test(`closes the view and does no more: its second half presses nothing of the stave under it (a ${by}, ${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await startMaking(page);
            for (const name of ['C', 'E', 'G']) await pitchKey(page, name).click();
            const tune = async () => [await page.locator('#stave-said').textContent(), await page.locator('#stave-board').getAttribute('aria-label'), await page.locator('#stave-lengths input:checked').getAttribute('value')];
            const before = await tune();
            const press = (x: number, y: number, nth: number) => (by === 'finger' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y, { clickCount: nth }));
            for (const to of ['Rhythm', 'Pitch'] as const) {
                await trigger(page).click();
                if (to === 'Pitch') await way(page, 'Pitch').click();
                const box = (await page.locator('dialog[open]').getByRole('button', { name: 'Back to the tune' }).boundingBox())!;
                const x = box.x + box.width / 2, y = box.y + box.height / 2;
                await press(x, y, 1);
                await expect(page.locator('dialog[open]')).toHaveCount(0);
                if ((over as readonly string[]).includes(to)) expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#stave-board, #stave-keys, #stave-lengths'), [x, y]), `${to}: there is something of the stave to press there`).toBe(true);
                await press(x, y, 2);
                await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
                expect(await tune(), `${to}: the tune, the blue box and the note's length are as they were`).toEqual(before);
                await expect(trigger(page), `${to}: the focus is on the tile the view was opened with`).toBeFocused();
            }
            // It is the rest of one press that is let go, and no more: a press there a moment later does what it is for.
            const box = (await page.locator('#stave-keys').getByRole('button', { name: 'C', exact: true }).boundingBox())!;
            await page.waitForTimeout(550);
            await press(box.x + box.width / 2, box.y + box.height / 2, 1);
            await expect(page.locator('#stave-said')).toHaveText('C in bar 1, beat 4.');
        });
    }
});

test.describe('leaving the view', () => {
    /** The history entry the page is on is this view's own, or the rhythm view's. */
    const onEntry = (page: Page, mark: 'pitchPractice' | 'rhythmPractice' = 'pitchPractice') => page.evaluate((m) => history.state?.[m] === true, mark);

    test('browser Back closes the view and stops its sound; the page, its address and the tune stay; closed another way, it takes its history entry with it', async ({ page }) => {
        await observeAudio(page);
        await startMaking(page);
        await pitchKey(page, 'G').click();
        await pitchKey(page, 'A').click();
        const before = await source(page);
        const address = page.url();
        // A mark on this page: were Back to leave it, or load it again, the mark would be gone.
        await page.evaluate(() => { (window as any).practiseMark = true; });
        await openPitch(page);
        await expect.poll(() => onEntry(page)).toBe(true);
        await play(page).click();
        await expect.poll(async () => (await tape(page)).active).toBe(1);

        await page.goBack();
        await expect(view(page)).toHaveCount(0);
        expect(await tape(page)).toMatchObject({ active: 0, starts: 1, stops: 1 });
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
        expect(await onEntry(page)).toBe(false);
        expect(await source(page)).toEqual(before);
        // The view is emptied as it closes.
        await expect(page.locator('#pitch-practice-notes li')).toHaveCount(0);

        await openPitch(page);
        await expect.poll(() => onEntry(page)).toBe(true);
        await page.keyboard.press('Escape');
        await expect(view(page)).toHaveCount(0);
        await expect.poll(() => onEntry(page)).toBe(false);
        await openPitch(page);
        await back(page).click();
        await expect(view(page)).toHaveCount(0);
        await expect.poll(() => onEntry(page)).toBe(false);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
    });

    test('from one view to the other and out: each has a history entry of its own and never two, so Back closes the view on show and leaves the page', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const address = page.url();
        await page.evaluate(() => { (window as any).practiseMark = true; });
        const entries = () => page.evaluate(() => history.length);
        await trigger(page).click();
        await expect(rhythmView(page)).toBeVisible();
        expect(await onEntry(page, 'rhythmPractice')).toBe(true);
        const one = await entries();
        // The rhythm closed and the pitches opened in one go, before the browser has stepped back for the rhythm.
        await way(page, 'Pitch').click();
        await expect.poll(() => onEntry(page)).toBe(true);
        await expect(view(page)).toBeVisible();
        await expect(rhythmView(page)).toHaveCount(0);
        expect(await onEntry(page, 'rhythmPractice')).toBe(false);
        // And the other way round.
        await way(page, 'Rhythm').click();
        await expect.poll(() => onEntry(page, 'rhythmPractice')).toBe(true);
        await expect(rhythmView(page)).toBeVisible();
        await expect(view(page)).toHaveCount(0);
        expect(await onEntry(page)).toBe(false);
        expect(await entries(), 'one entry, however often the view changes').toBe(one);
        await page.goBack();
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        expect(await onEntry(page, 'rhythmPractice')).toBe(false);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
        // Out of the second view by Back too.
        await openPitch(page);
        await expect.poll(() => onEntry(page)).toBe(true);
        await page.goBack();
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        expect(await onEntry(page)).toBe(false);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
        await expect(trigger(page)).toBeVisible();
    });

    test('hiding the page stops the sound and keeps the view (simulated)', async ({ page }) => {
        // Simulated, as for the rhythm: headless Chromium never hides a page, so the page is told it is hidden.
        await observeAudio(page);
        await startMaking(page);
        await writeTheFixture(page);
        await openPitch(page);
        await play(page).click();
        await expect.poll(async () => (await tape(page)).active).toBe(1);
        await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
            document.dispatchEvent(new Event('visibilitychange'));
        });
        // Stopped there and then, not left to finish: this row would end by itself 3.75 s after Play.
        await expect.poll(async () => (await tape(page)).active, { timeout: 1000 }).toBe(0);
        expect((await tape(page)).stops).toBe(1);
        await expect(view(page)).toBeVisible();
        await expect(view(page).locator('[aria-current]')).toHaveCount(0);
        await expect(play(page)).toBeVisible();
    });

    test('a file dropped on the open view is refused: it is not taken as the board, and nothing changes', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'E').click();
        // A made video gives the page a project, whose board a dropped file would otherwise be offered as.
        await page.locator('#btn-stave-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await page.locator('#back-to-sync-from-result').click();
        const alerts: string[] = [];
        page.on('dialog', (d) => { alerts.push(d.message()); void d.dismiss(); });
        const before = await source(page);
        await openPitch(page);
        const outcome = await page.evaluate(() => {
            const data = new DataTransfer();
            data.items.add(new File(['not a board'], 'notes.txt', { type: 'text/plain' }));
            const target = document.querySelector('#pitch-practice-notes')!;
            const out: Record<string, boolean | string> = {};
            for (const type of ['dragenter', 'dragover', 'drop']) {
                const event = new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true });
                target.dispatchEvent(event);
                out[type] = event.defaultPrevented;
                if (type === 'dragover') out.effect = data.dropEffect;
            }
            return out;
        });
        expect(outcome).toMatchObject({ dragover: true, effect: 'none', drop: true });
        await page.waitForTimeout(300);
        expect(alerts).toEqual([]);
        await expect(page.locator('.warning-modal-overlay:visible')).toHaveCount(0);
        await expect(view(page)).toBeVisible();
        expect(await source(page)).toEqual(before);
    });
});

test.describe('one Practise, two ways: the tune\'s rhythm and its pitches, a press apart', () => {
    /** The two ways as they are drawn, in the view on show: where, how marked, and with which picture. */
    const waysNow = (page: Page) => page.locator('dialog[open] .practice-ways button').evaluateAll(async (all) => {
        await Promise.all(all.map((b) => b.querySelector('img')!.decode().catch(() => undefined)));
        return all.map((b) => {
            const r = b.getBoundingClientRect(), img = b.querySelector('img')!, s = getComputedStyle(b);
            return {
                word: b.textContent!.trim(), pressed: b.getAttribute('aria-pressed'), picture: /\/(rhythm|pitch)[^/]*\.png$/.exec(new URL(img.src).pathname)?.[1], alt: img.getAttribute('alt'),
                drawn: img.complete && img.naturalWidth > 0, box: [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 2) / 2), ink: s.color, ground: s.backgroundColor,
                ring: s.boxShadow.includes('rgb(255, 228, 92)'), outline: s.outlineStyle,
            };
        });
    });

    for (const viewport of [{ width: 1280, height: 720 }, { width: 768, height: 1024 }, { width: 390, height: 800 }, { width: 320, height: 640 }]) {
        test(`in the two sections' own logos, one word each, the one on show ringed; they do not move from under the finger as the view changes (${viewport.width} x ${viewport.height})`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await startMaking(page);
            // A tune of many bars, whose rhythm is far taller than its row of pitches: two views of one height would prove
            // nothing of where the buttons go. In a small window each view is longer than it, and scrolls inside it.
            for (const name of ['C', 'E', 'G', 'E', 'C', 'E', 'G', 'E', 'C', 'E', 'G', 'E'] as const) await pitchKey(page, name).click();
            await trigger(page).click();
            await expect(rhythmView(page)).toBeVisible();
            const rhythmBox = (await rhythmView(page).boundingBox())!;
            const inRhythm = await waysNow(page);
            await way(page, 'Pitch').click();
            await expect(view(page)).toBeVisible();
            await picturesIn(page);
            const pitchBox = (await view(page).boundingBox())!;
            if (viewport.width >= 700) expect(Math.abs(pitchBox.height - rhythmBox.height), 'the two views are not of one height').toBeGreaterThan(20);
            for (const [name, box] of [['rhythm', rhythmBox], ['pitch', pitchBox]] as const) {
                expect(box.y, `the ${name}'s view starts in the window`).toBeGreaterThanOrEqual(8);
                expect(box.y + box.height, `the ${name}'s view ends in the window`).toBeLessThanOrEqual(viewport.height - 8);
            }
            const inPitch = await waysNow(page);
            const shape = (ways: typeof inPitch) => ways.map(({ word, pressed, picture, alt, drawn, ring }) => ({ word, pressed, picture, alt, drawn, ring }));
            expect(shape(inRhythm)).toEqual([
                { word: 'Rhythm', pressed: 'true', picture: 'rhythm', alt: '', drawn: true, ring: true },
                { word: 'Pitch', pressed: 'false', picture: 'pitch', alt: '', drawn: true, ring: false },
            ]);
            expect(shape(inPitch)).toEqual([
                { word: 'Rhythm', pressed: 'false', picture: 'rhythm', alt: '', drawn: true, ring: false },
                { word: 'Pitch', pressed: 'true', picture: 'pitch', alt: '', drawn: true, ring: true },
            ]);
            expect(inPitch.map((w) => w.box), 'where each is, in both views').toEqual(inRhythm.map((w) => w.box));
            for (const w of inPitch) {
                expect(Math.min(w.box[2], w.box[3]), `${w.word}: a full touch target`).toBeGreaterThanOrEqual(44);
                expect(contrastRatio(parseColour(w.ink), parseColour(w.ground)), `${w.word}: its word can be read`).toBeGreaterThanOrEqual(4.5);
            }
            // The one on show is a statement and not a way anywhere: pressed again, as by the second half of a double press, it does nothing.
            await way(page, 'Rhythm').dblclick();
            await expect(rhythmView(page)).toBeVisible();
            await way(page, 'Rhythm').click();
            await expect(rhythmView(page)).toBeVisible();
            await expect(view(page)).toHaveCount(0);
        });
    }

    test('in the system\'s own colours, where no shadow is drawn, every tile has an edge and what is on a thick one, in a card of the same size; the outline is the focus\'s alone', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        /** Each tile of the view on show: its edge, its outline and its size; the steady beat by its own box, which is what is on or off. */
        const edges = () => page.locator('dialog[open] :is(.practice-ways, .practice-tools) .practice-tile').evaluateAll((all) => Object.fromEntries(all.map((t) => {
            const s = getComputedStyle(t.querySelector('input') ?? t), r = t.getBoundingClientRect();
            return [t.querySelector('span')!.textContent, { edge: `${s.borderTopStyle} ${s.borderTopWidth}`, outline: s.outlineStyle, size: `${Math.round(r.width)} x ${Math.round(r.height)}` }];
        })));
        await page.emulateMedia({ forcedColors: 'active' });
        await trigger(page).click();
        await expect(rhythmView(page).getByRole('heading', { level: 2 })).toBeFocused();
        // The pictures of the tempo and the count-in are drawn in a dark ink: they keep their light ground, on a dark page too.
        expect(await rhythmView(page).locator('.practice-facts .pi').evaluateAll((all) => all.map((pic) => getComputedStyle(pic).backgroundColor))).toEqual(['rgb(199, 195, 255)', 'rgb(199, 195, 255)']);
        const inRhythm = await edges();
        expect(inRhythm).toMatchObject({ Rhythm: { edge: 'solid 5px', outline: 'none' }, Pitch: { edge: 'solid 2px', outline: 'none' }, Play: { edge: 'solid 2px', outline: 'none' }, Steady: { edge: 'solid 5px', outline: 'none' }, Close: { edge: 'solid 2px', outline: 'none' } });
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        expect((await edges()).Steady, 'on, and with the focus').toMatchObject({ edge: 'solid 5px', outline: 'solid' });
        await page.keyboard.press('Space');
        expect((await edges()).Steady, 'off, and with the focus: no thick edge').toMatchObject({ outline: 'solid', edge: expect.not.stringContaining('5px') });
        await way(page, 'Pitch').click();
        await expect(view(page)).toBeVisible();
        const inPitch = await edges();
        expect(inPitch).toMatchObject({ Rhythm: { edge: 'solid 2px' }, Pitch: { edge: 'solid 5px' } });
        expect([inPitch.Rhythm.size, inPitch.Pitch.size], 'on or not, a card is one size').toEqual([inRhythm.Rhythm.size, inRhythm.Pitch.size]);
    });

    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 800 }, { width: 320, height: 640 }]) {
        test(`pictures before words: every control a picture and one word in one card, its whole name for a reader and under the pointer; the tempo and the count-in a picture and a number (${viewport.width} x ${viewport.height})`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await startMaking(page);
            await writeTheFixture(page);
            const metronome = (await readFile('src/ensemble/pictures/tempo.png')).toString('base64');
            /** The view on show as it is drawn: its tools, its facts, and every word of it outside the tune. */
            const drawn = () => page.locator('dialog[open]').evaluate(async (view) => {
                await Promise.all([...view.querySelectorAll('img')].map((i) => i.decode().catch(() => undefined)));
                const frame = view.getBoundingClientRect();
                const shown = (pic: Element) => (pic instanceof HTMLImageElement ? pic.complete && pic.naturalWidth > 0 : !!document.querySelector(pic.querySelector('use')!.getAttribute('href')!));
                const from = (pic: Element) => (pic instanceof HTMLImageElement ? new URL(pic.src).pathname.replace(/^.*\/([a-z]+)-[^/]*(\.\w+)$/, '$1$2') : pic.querySelector('use')!.getAttribute('href')!);
                const base64 = async (img: HTMLImageElement) => { const bytes = new Uint8Array(await (await fetch(img.src)).arrayBuffer()); let text = ''; for (const b of bytes) text += String.fromCharCode(b); return btoa(text); };
                const copy = view.cloneNode(true) as HTMLElement;
                for (const gone of copy.querySelectorAll('.vh, [hidden], [role="status"], #rhythm-practice-bars, #pitch-practice-notes')) gone.remove();
                return {
                    words: copy.textContent!.split(/\s+/).filter(Boolean),
                    tools: [...view.querySelectorAll<HTMLElement>('.practice-tools > *')].map((tool) => {
                        const control = tool instanceof HTMLLabelElement ? tool.control! : tool, pic = tool.querySelector('.pi')!, word = tool.querySelector('span')!;
                        const r = tool.getBoundingClientRect(), p = pic.getBoundingClientRect(), w = word.getBoundingClientRect(), hit = control.getBoundingClientRect(), s = getComputedStyle(tool);
                        return {
                            says: { word: word.textContent, name: control.getAttribute('aria-label'), title: tool.title, picture: from(pic) },
                            drawn: shown(pic), readOut: !(pic.getAttribute('aria-hidden') === 'true' || pic.getAttribute('alt') === ''),
                            width: r.width, height: r.height, picture: Math.min(p.width, p.height), ink: s.color, ground: s.backgroundColor,
                            whole: hit.width >= r.width - 1 && hit.height >= r.height - 1,
                            inCard: [p, w].every((b) => b.left >= r.left && b.right <= r.right && b.top >= r.top && b.bottom <= r.bottom) && p.bottom <= w.top + 1,
                            inView: r.left >= frame.left && r.right <= frame.right,
                        };
                    }),
                    line: new Set([...view.querySelectorAll('.practice-tools > *')].map((t) => Math.round(t.getBoundingClientRect().top))).size,
                    closeToEnd: view.querySelector('.practice-tools')!.getBoundingClientRect().right - view.querySelector('.practice-tools > :last-child')!.getBoundingClientRect().right,
                    facts: await Promise.all([...view.querySelectorAll<HTMLElement>('.practice-facts > [data-fact]')].map(async (f) => {
                        const pic = f.querySelector('.pi')!;
                        return { fact: f.dataset.fact, value: f.querySelector('b')!.textContent, title: f.title, seen: f.checkVisibility(), drawn: shown(pic), picture: pic instanceof HTMLImageElement ? await base64(pic) : from(pic) };
                    })),
                    factsReadOut: view.querySelector('.practice-facts')!.getAttribute('aria-hidden') !== 'true',
                    title: view.querySelector('h2')!.getBoundingClientRect().width,
                };
            });
            const check = (seen: Awaited<ReturnType<typeof drawn>>, where: string) => {
                for (const t of seen.tools) {
                    const what = `${where}, ${t.says.word}`;
                    expect(t, what).toMatchObject({ drawn: true, readOut: false, whole: true, inCard: true, inView: true });
                    expect(Math.min(t.width, t.height), `${what}: a full touch target`).toBeGreaterThanOrEqual(44);
                    expect(t.picture, `${what}: its picture`).toBeGreaterThanOrEqual(32);
                    expect(contrastRatio(parseColour(t.ink), parseColour(t.ground)), `${what}: its word can be read`).toBeGreaterThanOrEqual(4.5);
                }
                expect(seen.line, `${where}: its tools on one line`).toBe(1);
                const widths = seen.tools.map((t) => t.width);
                expect(Math.max(...widths) - Math.min(...widths), `${where}: its cards of one size: ${widths.join(', ')}`).toBeLessThanOrEqual(3);
                expect(Math.abs(seen.closeToEnd), `${where}: Close by itself, at the line's end`).toBeLessThanOrEqual(1);
                expect(seen.title, `${where}: its name is read and not drawn`).toBeLessThanOrEqual(1);
                expect(seen.factsReadOut, `${where}: a reader has the facts once, in the summary`).toBe(false);
            };

            await trigger(page).click();
            await expect(rhythmView(page)).toBeVisible();
            const rhythm = await drawn();
            check(rhythm, 'the rhythm');
            expect(rhythm.tools.map((t) => t.says)).toEqual([
                { word: 'Play', name: 'Play rhythm', title: 'Play rhythm', picture: '#pi-play' },
                { word: 'Steady', name: 'Play the steady beat', title: 'Play the steady beat', picture: '#pi-steady' },
                { word: 'Close', name: 'Close: back to the tune', title: 'Close: back to the tune', picture: '#pi-clear' },
            ]);
            expect(rhythm.facts).toEqual([
                { fact: 'tempo', value: '80', title: '80 beats a minute', seen: true, drawn: true, picture: metronome },
                { fact: 'count-in', value: '4', title: 'After a count-in of 4 beats', seen: true, drawn: true, picture: '#pi-steps-order' },
            ]);
            expect(rhythm.words, 'every word of the view, the tune\'s beats apart').toEqual(['Rhythm', 'Pitch', '80', '4', 'Play', 'Steady', 'Close']);
            // Each beat of the tune: its number and one word; a reader has "Beat 1".
            await expect(rhythmView(page).locator('li[data-kind]').first()).toHaveText('Beat 1Strike');
            expect(await rhythmView(page).locator('li[data-kind] .vh').evaluateAll((all) => all.map((s) => s.textContent))).toEqual(Array(8).fill('Beat '));

            // Play is Stop while it sounds, its picture with it, and Play again once it is stopped.
            const played = () => rhythmView(page).locator('#rhythm-practice-play').evaluate((b) => [b.querySelector('use')!.getAttribute('href'), b.querySelector('span')!.textContent, b.getAttribute('aria-label'), (b as HTMLElement).title]);
            await rhythmView(page).getByRole('button', { name: 'Play rhythm' }).click();
            expect(await played()).toEqual(['#pi-stop', 'Stop', 'Stop rhythm', 'Stop rhythm']);
            await rhythmView(page).getByRole('button', { name: 'Stop rhythm' }).click();
            expect(await played()).toEqual(['#pi-play', 'Play', 'Play rhythm', 'Play rhythm']);

            // The steady beat is on where its card is ringed. A press anywhere on the card is a press on it.
            const steady = rhythmView(page).getByRole('switch', { name: 'Play the steady beat' });
            const ringed = () => steady.evaluate((box) => getComputedStyle(box).boxShadow.includes('rgb(255, 228, 92)'));
            await expect(steady).toBeChecked();
            expect(await ringed()).toBe(true);
            const card = (await rhythmView(page).locator('label[for="rhythm-practice-beat"]').boundingBox())!;
            await page.mouse.click(card.x + card.width / 2, card.y + card.height * 0.3);
            await expect(steady, 'pressed on its picture').not.toBeChecked();
            expect(await ringed()).toBe(false);
            await page.mouse.click(card.x + card.width / 2, card.y + card.height * 0.8);
            await expect(steady, 'pressed on its word').toBeChecked();

            await way(page, 'Pitch').click();
            await expect(view(page)).toBeVisible();
            const pitch = await drawn();
            check(pitch, 'the pitch');
            expect(pitch.tools.map((t) => t.says)).toEqual([
                { word: 'Play', name: 'Play pitches', title: 'Play pitches', picture: '#pi-play' },
                { word: 'Do: G', name: 'Play do: G', title: 'Play do: G', picture: 'do.jpg' },
                { word: 'Close', name: 'Close: back to the tune', title: 'Close: back to the tune', picture: '#pi-clear' },
            ]);
            expect(pitch.facts).toEqual([{ fact: 'tempo', value: '80', title: '80 beats a minute', seen: true, drawn: true, picture: metronome }]);
            // That each pitch is given one beat, and not its own length, is said: it is not the tune's.
            expect(pitch.words).toEqual(['Rhythm', 'Pitch', '80', '1', 'beat', 'each,', 'no', 'rests', 'Play', 'Do:', 'G', 'Close']);
        });
    }

    for (const width of [320, 390]) {
        test(`in larger text the cards and the facts go on to another line: none is past the view's side (${width} wide)`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await startMaking(page);
            await writeTheFixture(page);
            await trigger(page).click();
            for (const word of ['Rhythm', 'Pitch'] as const) {
                await way(page, word).click();
                // The browser's own setting for the size of text, half as large again and twice as large.
                for (const size of ['150%', '200%']) {
                    await page.evaluate((to) => { document.documentElement.style.fontSize = to; }, size);
                    const past = await page.locator('dialog[open]').evaluate((view) => {
                        const side = view.getBoundingClientRect().left + view.clientLeft + view.clientWidth;
                        return [...view.querySelectorAll('.practice-tile, .practice-facts > *')].filter((card) => card.checkVisibility() && card.getBoundingClientRect().right > side).map((card) => card.textContent);
                    });
                    expect(past, `${word}, text at ${size}: past the side`).toEqual([]);
                }
                await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
            }
        });
    }

    test('the facts are the tune\'s own: with no count-in there is none to show, and a flat do is written with its flat and said as one', async ({ page }) => {
        await startMaking(page);
        await page.locator('#stave-key').selectOption({ label: 'B♭' });
        await pitchKey(page, 'G').click();
        await page.locator('#btn-stave-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 100, countIn: 0 });
        await page.locator('#back-to-sync-from-result').click();
        await trigger(page).click();
        await expect(rhythmView(page).locator('[data-fact="tempo"]')).toHaveText('100');
        await expect(rhythmView(page).locator('[data-fact="count-in"]')).toBeHidden();
        await expect(rhythmView(page)).toHaveAccessibleDescription('1 bar of 4/4 at 100 beats a minute, with no count-in.');
        await way(page, 'Pitch').click();
        await expect(view(page).locator('#pitch-practice-do')).toHaveText('Do: B♭');
        await expect(view(page).locator('#pitch-practice-do')).toHaveAccessibleName('Play do: B flat');
    });

    test('the view left behind stops as the other opens, and nothing plays until it is asked for', async ({ page }) => {
        await observeAudio(page);
        await startMaking(page);
        await writeTheFixture(page);
        const before = await source(page);
        await trigger(page).click();
        await rhythmView(page).getByRole('button', { name: 'Play rhythm' }).click();
        await expect.poll(async () => (await tape(page)).active).toBe(1);
        await way(page, 'Pitch').click();
        await expect(cells(page)).toHaveCount(4);
        await expect.poll(async () => tape(page)).toMatchObject({ active: 0, starts: 1, stops: 1 });
        await expect(status(page)).toHaveText('');
        await play(page).click();
        await expect.poll(async () => (await tape(page)).active).toBe(1);
        await way(page, 'Rhythm').click();
        await expect(rhythmView(page).locator('li[data-kind]')).toHaveCount(8);
        await expect.poll(async () => tape(page)).toMatchObject({ active: 0, starts: 2, stops: 2, max: 1 });
        await expect(rhythmView(page).getByRole('status')).toHaveText('');
        expect(await source(page)).toEqual(before);
        // The view emptied behind it leaves no bell of the tune in the page.
        await expect(page.locator('#pitch-practice-notes li')).toHaveCount(0);
    });

    test('the steady beat is as it was left when the rhythm is come back to, and as the tune has it when Practise is pressed again', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const steady = rhythmView(page).getByRole('switch', { name: 'Play the steady beat' });
        await trigger(page).click();
        await expect(steady).toBeChecked();
        await steady.click();
        await expect(steady).not.toBeChecked();
        await way(page, 'Pitch').click();
        await way(page, 'Rhythm').click();
        await expect(rhythmView(page)).toBeVisible();
        await expect(steady, 'as it was left').not.toBeChecked();
        await steady.click();
        await way(page, 'Pitch').click();
        await way(page, 'Rhythm').click();
        await expect(steady, 'and turned on again, on').toBeChecked();
        await steady.click();
        await page.keyboard.press('Escape');
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        await trigger(page).click();
        await expect(steady, 'as the tune\'s Audio has it').toBeChecked();
        // And so when the view was left by way of the pitches, with the beat turned off as it went.
        await steady.click();
        await way(page, 'Pitch').click();
        await expect(view(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        await trigger(page).click();
        await expect(steady, 'as the tune\'s Audio has it, and not as it was left').toBeChecked();
        expect(await page.locator('#audio-beat').evaluate((box) => (box as HTMLInputElement).checked)).toBe(true);
    });

    for (const to of ['Rhythm', 'Pitch'] as const) {
        test(`the view goes with the tune it shows: a project chosen before it, and ready while ${to} is on show, opens with no view over it`, async ({ page }) => {
            await startMaking(page);
            await pitchKey(page, 'A').click();
            await makeVideo(page);
            const saved = await saveProject(page);
            await startMaking(page);
            await pitchKey(page, 'C').click();
            // Held as it is read, as a slow tablet would hold it: Practise is pressed meanwhile.
            const reading = await holdFileRead(page, 'another.json', 0, 'text');
            await page.locator('#input-global-load').setInputFiles({ name: 'another.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved.json)) });
            await reading.reached();
            await trigger(page).click();
            if (to === 'Pitch') await way(page, 'Pitch').click();
            await expect(to === 'Pitch' ? view(page) : rhythmView(page)).toBeVisible();
            await reading.release();
            await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
            await expect(page.locator('dialog[open]')).toHaveCount(0);
            await expect.poll(() => page.evaluate(() => history.state), 'and its history entry with it').toBe(null);
        });
    }
});
