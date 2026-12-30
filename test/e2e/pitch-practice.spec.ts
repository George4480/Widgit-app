// Practise the pitch (Notation's Create): a tune's pitches in a row, without its rhythm, over the stave it is written on.
// The brief's phase 3: "Notation → Practise the pitch using the same melodic sequence", with written note names and,
// where a tonic is defined, movable do; its gate, "One known-key phrase gives correct written names and scale degrees".
//
// Since 28 December 2026 the panel has one Practise tile (the owner's logo for it is one picture of rhythm and pitch
// together). It opens the tune's rhythm, and at the top of either view, in the two sections' own logos, is the way to
// the other: how the two are joined is tested here, at the end of the file.
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { bell, mixHits, organ, SAMPLE_RATE, type Hit, type Voice } from '../../src/audio/synth';
import { clamp } from '../../src/exercises/sound';
import type { PitchDefinition } from '../../src/music/pitch';
import { saveAnyway } from './migration/helpers';
import { hook, openFile, saveProject } from './support/app';
import { holdDecodes, openAudio, setAudio } from './support/audio';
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

/**
 * The ring round what has the keyboard's focus: that it is drawn, and that all of it is, clear of the view's own edges and
 * of everything else in the view that is seen. (A ring half under the next line, or cut by the view's edge, is hard to find.)
 * And that it is outside the ring that says its card is on, where there is one: drawn over that, neither can be told.
 */
const ringOf = (target: Locator) => target.evaluate((el) => {
    const s = getComputedStyle(el), out = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset), r = el.getBoundingClientRect();
    const ring = { left: r.left - out, top: r.top - out, right: r.right + out, bottom: r.bottom + out };
    const view = el.closest('dialog')!, v = view.getBoundingClientRect();
    const others = [...view.querySelectorAll<HTMLElement>('.practice-tile, .practice-facts > *, li')].filter((o) => o !== el && o.checkVisibility()).map((o) => o.getBoundingClientRect());
    // The rings a card has of its own are shadows with a spread and nothing else: "colour 0px 0px 0px 7px".
    const own = s.boxShadow.split(/,(?![^(]*\))/).map((one) => (one.match(/-?[\d.]+px/g) ?? []).map(parseFloat)).filter(([x, y, blur]) => x === 0 && y === 0 && blur === 0).map((n) => n[3]);
    return {
        style: s.outlineStyle,
        on: own.length > 0,
        apart: parseFloat(s.outlineOffset) >= Math.max(0, ...own),
        clear: ring.left >= v.left && ring.top >= v.top && ring.right <= v.right && others.every((o) => o.right <= ring.left || o.left >= ring.right || o.bottom <= ring.top || o.top >= ring.bottom),
    };
});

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
    // The rhythm's view, with the focus on the first thing in it, where it can be seen; and the way to this one the next
    // thing after it: the same tune, its other way.
    await expect(rhythmView(page)).toBeVisible();
    await expect(way(page, 'Rhythm')).toBeFocused();
    expect(await ringOf(way(page, 'Rhythm'))).toEqual({ style: 'solid', on: true, apart: true, clear: true });
    await page.keyboard.press('Tab');
    await expect(way(page, 'Pitch')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(view(page)).toBeVisible();
    await expect(way(page, 'Pitch')).toBeFocused();
    expect(await ringOf(way(page, 'Pitch'))).toEqual({ style: 'solid', on: true, apart: true, clear: true });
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
    const says = '4 notes, in the key of G. One beat each, at 80 beats a minute, with no rests.';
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
    await expect(status(page)).toHaveText('Do, in the key of G.');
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
    await expect(status(page)).toHaveText('Do, in the key of G.');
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
    await expect(view(page).locator('#pitch-practice-summary')).toContainText('3 notes, in the key of C.');
    // An octave is seven steps of the same rise: the row is as tall as the tune is, and no taller.
    const [low, high, mi] = await tops(page);
    expect((low - high) / (low - mi)).toBeCloseTo(7 / 2, 1);
    const list = (await view(page).locator('#pitch-practice-notes').boundingBox())!;
    const cell = (await cells(page).first().boundingBox())!;
    expect(Math.abs(list.height - (cell.height + (low - high)))).toBeLessThan(1.5);
    await playDo(page).click();
    await expect(status(page)).toHaveText('Do, in the key of C.');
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
    await expect(view(page).locator('#pitch-practice-summary')).toContainText('in the key of B flat.');
    await playDo(page).click();
    await expect(status(page)).toHaveText('Do, in the key of B flat.');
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
    await expect(view(page).locator('#pitch-practice-summary')).toHaveText('2 notes, in the key of C. One beat each, at 120 beats a minute, with no rests.');
    await play(page).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(1);
    // A held sound, each note for 0.88 of its beat, so the second is heard to start; the dotted minim is no longer than the crotchet.
    await expectRow(page, 0, [62, 67], 120, (hz, seconds) => organ(hz, seconds));
    await back(page).click();
    expect(await source(page)).toEqual(before);
});

test('why a tile did nothing is said until something is opened: "Write a note" goes as a saved tune comes in', async ({ page }) => {
    await startMaking(page);
    await writeTheFixture(page);
    await makeVideo(page);
    const { buffer } = await saveProject(page);
    await startMaking(page);
    await trigger(page).click();
    const why = page.locator('#stave-refused');
    await expect(why).toHaveText('Write a note on the stave first.');
    await expect(why).toBeVisible();
    await openFile(page, { name: 'tune.json', mimeType: 'application/json', buffer });
    await page.locator('#back-to-sync-from-result').click();
    await expect(page.locator('#stave-board')).toHaveAttribute('aria-label', /./);
    await expect(why).toBeHidden();
    await trigger(page).click();
    await expect(rhythmView(page)).toBeVisible();
});

test('an empty stave, or one of rests alone, is explained and opens no view', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    await trigger(page).click();
    await expect(page.locator('#stave-refused')).toHaveText('Write a note on the stave first.');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await expect(page.locator('#stave-refused')).toBeHidden();
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await trigger(page).click();
    await expect(page.locator('#stave-refused')).toHaveText('Write a note on the stave first.');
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
    // With the focus in the view, where it starts.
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
            await expect(status(page)).toHaveText('Do, in the key of G.');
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
    // By a mouse and by a finger over the stave itself, and by a finger over a phone's keys. The page is first scrolled so
    // that what is named will be under Close (on a computer the page is all in its window, and it is the board that is
    // scrolled in its own place, as it is in a tune of many bars). Just what of it lies there goes with the fonts of the
    // machine this runs on, so it is asked of the page itself: a moment later the same press in the same place has to do
    // something. Where it does nothing there was nothing there to press, the test has proved nothing, and it tries again a
    // little further on.
    // Its second half is told by when it begins: held down past the half second, by a slow hand, it is still the rest of it.
    for (const { by, width, height, over, held } of [
        { by: 'mouse', width: 1440, height: 900, over: '#stave-board', held: false },
        { by: 'finger', width: 820, height: 1180, over: '#stave-board', held: false },
        { by: 'finger', width: 390, height: 700, over: '#stave-keys', held: false },
        { by: 'mouse', width: 1440, height: 900, over: '#stave-board', held: true },
        { by: 'finger', width: 390, height: 700, over: '#stave-keys', held: true },
    ] as const) {
        test(`closes the view and does no more: its second half${held ? ', held down for longer than a double press takes,' : ''} presses nothing of the stave under it, and a press there a moment later does (a ${by} over ${over}, ${width} wide)`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await startMaking(page);
            for (const name of ['C', 'E', 'G']) await pitchKey(page, name).click();
            const tune = async () => [await page.locator('#stave-said').textContent(), await page.locator('#stave-board').getAttribute('aria-label'), await page.locator('#stave-lengths input:checked').getAttribute('value')];
            const press = (x: number, y: number, nth: number) => (by === 'finger' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y, { clickCount: nth }));
            const touch = await page.context().newCDPSession(page);
            /** The second half: as quick as the first, or held down for 650 ms. */
            const again = async (x: number, y: number) => {
                if (!held) return press(x, y, 2);
                if (by === 'finger') await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); else await page.mouse.down({ clickCount: 2 });
                await page.waitForTimeout(650);
                if (by === 'finger') await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); else await page.mouse.up({ clickCount: 2 });
            };
            const settled = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            for (const to of ['Rhythm', 'Pitch'] as const) {
                /** Open the view by the keyboard, so that the page is not scrolled to its tile, and see where its Close is. */
                const open = async () => {
                    await trigger(page).evaluate((tile: HTMLElement) => tile.focus({ preventScroll: true }));
                    await page.keyboard.press('Enter');
                    if (to === 'Pitch') await way(page, 'Pitch').click();
                    const box = (await page.locator('dialog[open]').getByRole('button', { name: 'Close: back to the tune' }).boundingBox())!;
                    return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)] as const;
                };
                const [x, y] = await open();
                await page.keyboard.press('Escape');
                await expect(page.locator('dialog[open]')).toHaveCount(0);
                let proved = false;
                for (let i = 0; i < 12 && !proved; i++) {
                    // A note more, so that the blue box is not where the last press left it.
                    await pitchKey(page, 'C').click();
                    // The middle of it, then 20 px before that, 20 px after, 40 before, and so on.
                    await page.evaluate(([y, over, shift, by]) => {
                        const what = document.querySelector(over)!, r = what.getBoundingClientRect();
                        if (by === 'mouse') what.scrollTop = 140 + shift; else window.scrollBy(0, (r.top + r.bottom) / 2 + shift - y);
                    }, [y, over, (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 20, by] as const);
                    expect(await open(), `${to}: Close is where it was`).toEqual([x, y]);
                    const before = await tune();
                    await press(x, y, 1);
                    await expect(page.locator('dialog[open]')).toHaveCount(0);
                    await again(x, y);
                    await settled();
                    expect(await tune(), `${to}: the tune, the blue box and the note's length are as they were`).toEqual(before);
                    await expect(trigger(page), `${to}: the focus is on the tile the view was opened with`).toBeFocused();
                    // It is the rest of one press that is let go, and no more.
                    await page.waitForTimeout(550);
                    const under = await page.evaluate(([x, y, over]) => !!document.elementFromPoint(x, y)?.closest(over), [x, y, over] as const);
                    await press(x, y, 1);
                    await settled();
                    proved = under && (await tune()).join() !== before.join();
                }
                expect(proved, `${to}: somewhere near the middle of ${over} there is something of it under Close to press`).toBe(true);
            }
        });
    }

    test('a key pressed after it is a press of its own: Enter on Practise, which has the focus, opens the view again', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await trigger(page).click();
        const box = (await rhythmView(page).getByRole('button', { name: 'Close: back to the tune' }).boundingBox())!;
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        await expect(trigger(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(rhythmView(page)).toBeVisible();
    });

    test('a view opened again at once can be closed at once, by a press in the same place: only the rest of the press that closed the last one is let go', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await trigger(page).click();
        await expect(rhythmView(page)).toBeVisible();
        // All in one go, so that it is well inside the half second in which the rest of a double press is let go.
        const open = await page.evaluate(() => {
            const view = document.querySelector<HTMLDialogElement>('#rhythm-practice')!, close = view.querySelector<HTMLElement>('[aria-label="Close: back to the tune"]')!;
            const r = close.getBoundingClientRect(), at = { bubbles: true, cancelable: true, detail: 1, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
            const press = () => { for (const type of ['mousedown', 'mouseup', 'click']) close.dispatchEvent(new MouseEvent(type, at)); };
            const seen = [view.open];
            press();
            seen.push(view.open);
            document.querySelector<HTMLElement>('#btn-stave-practise')!.click();
            seen.push(view.open);
            press();
            seen.push(view.open);
            return seen;
        });
        expect(open, 'open; closed; open again; and closed again').toEqual([true, false, true, false]);
    });

    test('Enter held on Close, which gives the focus back to Practise, does not open the view again', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await trigger(page).focus();
        await page.keyboard.press('Enter');
        await expect(rhythmView(page)).toBeVisible();
        await rhythmView(page).getByRole('button', { name: 'Close: back to the tune' }).focus();
        // The key goes down once and repeats, as a held key does; let go, it is a key like any other.
        for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        await expect(trigger(page)).toBeFocused();
        await page.keyboard.up('Enter');
        await page.keyboard.press('Enter');
        await expect(rhythmView(page)).toBeVisible();
    });
});

test('a key held down is one press: Enter held on Play plays, and on Play do sounds do once; let go and pressed again, it is another', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    await writeTheFixture(page);
    const starts = async () => (await tape(page)).starts;
    const hold = async (key: string) => { for (let i = 0; i < 8; i++) await page.keyboard.down(key); await page.keyboard.up(key); };
    await trigger(page).click();
    const rhythm = rhythmView(page).getByRole('button', { name: /^(Play|Stop) rhythm$/ });
    await rhythm.focus();
    await hold('Enter');
    await expect(rhythm).toHaveAccessibleName('Stop rhythm');
    await expect.poll(starts).toBe(1);
    await page.keyboard.press('Enter');
    await expect(rhythm).toHaveAccessibleName('Play rhythm');
    await way(page, 'Pitch').click();
    const pitches = view(page).getByRole('button', { name: /^(Play|Stop) pitches$/ });
    await pitches.focus();
    await hold('Enter');
    await expect(pitches).toHaveAccessibleName('Stop pitches');
    await expect.poll(starts).toBe(2);
    await playDo(page).focus();
    await hold('Enter');
    await expect.poll(starts).toBe(3);
    await page.keyboard.press('Enter');
    await expect.poll(starts).toBe(4);
});

test('a press made on Play while its sound was still being made is not a press on Stop; one made since is', async ({ page }) => {
    await observeAudio(page);
    await startMaking(page);
    await writeTheFixture(page);
    await trigger(page).click();
    for (const [word, sounds] of [['Rhythm', 'rhythm'], ['Pitch', 'pitches']] as const) {
        await way(page, word).click();
        // A slow machine answers the first press late, and the second, made meanwhile, straight after it.
        const names = await page.locator('dialog[open]').evaluate(async (dialog) => {
            const play = dialog.querySelector<HTMLElement>('.practice-tools > button')!, name = () => play.getAttribute('aria-label');
            const press = () => new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
            const first = press(), second = press(), names = [name()];
            play.dispatchEvent(first);
            names.push(name());
            play.dispatchEvent(second);
            names.push(name());
            await new Promise((r) => setTimeout(r, 50));
            play.dispatchEvent(press());
            names.push(name());
            return names;
        });
        expect(names).toEqual([`Play ${sounds}`, `Stop ${sounds}`, `Stop ${sounds}`, `Play ${sounds}`]);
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

    for (const to of ['Rhythm', 'Pitch'] as const) {
        test(`${to}: a video whose sound is being made again opens when it is ready, and takes the view over the stave with it, and its sound`, async ({ page }) => {
            await observeAudio(page);
            await startMaking(page);
            await writeTheFixture(page);
            await makeVideo(page);
            // Its tempo changed, and straight back to the stave while its song is still being read.
            const songs = await holdDecodes(page);
            await openAudio(page);
            await page.locator('#audio-tempo').fill('60');
            await songs.held(1);
            await page.locator('#back-to-sync-from-result').click();
            await trigger(page).click();
            await way(page, to).click();
            await page.locator('dialog[open] .practice-tools > button').first().click();
            await expect.poll(async () => (await tape(page)).active).toBe(1);
            await songs.stop();
            await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
            await expect(page.locator('dialog[open]')).toHaveCount(0);
            expect((await tape(page)).active, 'the tune does not go on sounding').toBe(0);
            // It took its history entry with it, as closing it does.
            expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain('Practice');
        });
    }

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
        await expect(way(page, 'Rhythm')).toBeFocused();
        // The pictures of the tempo and the count-in are drawn in a dark ink: they keep their light ground, on a dark page too.
        expect(await rhythmView(page).locator('.practice-facts .pi').evaluateAll((all) => all.map((pic) => getComputedStyle(pic).backgroundColor))).toEqual(['rgb(199, 195, 255)', 'rgb(199, 195, 255)']);
        const inRhythm = await edges();
        expect(inRhythm).toMatchObject({ Rhythm: { edge: 'solid 5px', outline: 'none' }, Pitch: { edge: 'solid 2px', outline: 'none' }, Play: { edge: 'solid 2px', outline: 'none' }, Beat: { edge: 'solid 5px', outline: 'none' }, Close: { edge: 'solid 2px', outline: 'none' } });
        for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
        expect((await edges()).Beat, 'on, and with the focus').toMatchObject({ edge: 'solid 5px', outline: 'solid' });
        await page.keyboard.press('Space');
        expect((await edges()).Beat, 'off, and with the focus: no thick edge').toMatchObject({ outline: 'solid', edge: expect.not.stringContaining('5px') });
        await way(page, 'Pitch').click();
        await expect(view(page)).toBeVisible();
        const inPitch = await edges();
        expect(inPitch).toMatchObject({ Rhythm: { edge: 'solid 2px' }, Pitch: { edge: 'solid 5px' } });
        expect([inPitch.Rhythm.size, inPitch.Pitch.size], 'on or not, a card is one size').toEqual([inRhythm.Rhythm.size, inRhythm.Pitch.size]);
        // So it is in much larger text on a phone, where the room round a card's word gives way.
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
        const large = await edges();
        await way(page, 'Rhythm').click();
        await expect(rhythmView(page)).toBeVisible();
        const other = await edges();
        expect([large.Rhythm.size, large.Pitch.size], 'on or not, a card is one size, on a phone with its text twice as large').toEqual([other.Rhythm.size, other.Pitch.size]);
    });

    test('a long tune goes out of sight under the view\'s head: none of it shows between the tiles', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await startMaking(page);
        await page.locator('#stave-board').focus();
        for (let i = 0; i < 8; i++) for (const letter of ['c', 'e', 'g', 'b']) await page.keyboard.press(letter);
        await trigger(page).click();
        // All of its head stays on this phone, and on the smallest only the row of its cards.
        for (const [width, height, stays] of [[390, 844, '.practice-head'], [320, 480, '.practice-tools']] as const) {
            await page.setViewportSize({ width, height });
            for (const [word, inside] of [['Rhythm', '#rhythm-practice-bars'], ['Pitch', '#pitch-practice-notes']] as const) {
                await way(page, word).click();
                const open = page.locator('dialog[open]'), head = open.locator(stays);
                const tune = open.locator(inside);
                await open.evaluate((dialog) => { dialog.scrollTop = 190; });
                // The tune is under the head: its top above the head's foot, and more of it below.
                const box = (await head.boundingBox())!, top = (await tune.boundingBox())!.y;
                expect(top, `${word}: the tune is scrolled under the head`).toBeLessThan(box.y + box.height - 40);
                // (Not the view's rounded corners, whose edge is a blend of whatever meets there.)
                const over = async () => (await page.screenshot({ clip: { x: box.x + 20, y: box.y, width: box.width - 40, height: Math.floor(box.height) }, animations: 'disabled' })).toString('base64');
                const drawn = await over();
                // (A browser may make of each beat's box, which its words are measured by, a layer of its own, and lay it over
                // whatever comes before it in the page.)
                const layers = await page.addStyleTag({ content: '.practice-bar li { contain: layout; }' });
                expect(await over() === drawn, `${word}, ${width} x ${height}: the head is the same where each beat's box is a layer of its own`).toBe(true);
                await layers.evaluate((style) => (style as HTMLStyleElement).remove());
                await tune.evaluate((e) => { e.style.visibility = 'hidden'; });
                expect(await over() === drawn, `${word}, ${width} x ${height}: the head is the same with the tune under it and without`).toBe(true);
                await tune.evaluate((e) => { e.style.visibility = ''; });
            }
        }
    });

    test('a tune that is all in view: its head is as it is drawn, however much of the view it takes, with the ring round the way on show whole', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await startMaking(page);
        await writeBars(page, 1);
        await trigger(page).click();
        for (const word of ['Rhythm', 'Pitch'] as const) {
            await way(page, word).click();
            const open = page.locator('dialog[open]');
            await expect(open, word).toHaveAttribute('id', `${word.toLowerCase()}-practice`);
            const { cards, room, more } = await open.evaluate((dialog) => ({ cards: dialog.querySelector('.practice-tools')!.getBoundingClientRect().bottom - dialog.getBoundingClientRect().top, room: dialog.clientHeight, more: dialog.scrollHeight - dialog.clientHeight }));
            expect(cards * 2, `${word}: its head is more than half of the view`).toBeGreaterThan(room);
            expect(more, `${word}: and there is nothing to scroll to`).toBeLessThanOrEqual(0);
            // The ring is 7 px outside the card, and none of it is under the row of Play and Close: it is the same without them.
            // (A point at the edge of a curve can be a shade lighter from one drawing to the next: that is not counted.)
            const card = (await way(page, word).boundingBox())!, row = open.locator('.practice-tools');
            const drawn = async () => (await page.screenshot({ clip: { x: card.x - 7, y: card.y - 7, width: card.width + 14, height: card.height + 14 }, animations: 'disabled' })).toString('base64');
            const asItIs = await drawn();
            await row.evaluate((e) => { (e as HTMLElement).style.visibility = 'hidden'; });
            const under = await page.evaluate(async (pictures) => {
                const [a, b] = await Promise.all(pictures.map(async (data) => {
                    const im = new Image();
                    im.src = `data:image/png;base64,${data}`;
                    await im.decode();
                    const ctx = new OffscreenCanvas(im.width, im.height).getContext('2d')!;
                    ctx.drawImage(im, 0, 0);
                    return ctx.getImageData(0, 0, im.width, im.height).data;
                }));
                let far = 0;
                for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 150) far++;
                return far;
            }, [asItIs, await drawn()]);
            expect(under, `${word}: points of its ring under the row of cards`).toBe(0);
            await row.evaluate((e) => { (e as HTMLElement).style.visibility = ''; });
        }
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
                // A picture is a file, a drawing of the page's own by its name, or a note drawn there. Its name is no proof
                // that there is anything to see: a drawing that is not in the page leaves its card empty.
                const use = (pic: Element) => pic.querySelector('use')?.getAttribute('href') ?? null;
                const shown = (pic: Element) => (pic instanceof HTMLImageElement ? pic.complete && pic.naturalWidth > 0 : (use(pic) ? document.querySelector(use(pic)!) : pic)?.querySelector('path, rect, circle, text') != null);
                const from = (pic: Element) => (pic instanceof HTMLImageElement ? new URL(pic.src).pathname.replace(/^.*\/([a-z]+)-[^/]*(\.\w+)$/, '$1$2') : use(pic) ?? `a ${(pic as SVGElement).dataset.kind}`);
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
                        return { fact: f.dataset.fact, value: f.textContent!.trim(), title: f.title, seen: f.checkVisibility(), drawn: shown(pic), picture: pic instanceof HTMLImageElement ? await base64(pic) : from(pic) };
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
                { word: 'Beat', name: 'Play the steady beat', title: 'Play the steady beat', picture: '#pi-steady' },
                { word: 'Close', name: 'Close: back to the tune', title: 'Close: back to the tune', picture: '#pi-clear' },
            ]);
            expect(rhythm.facts).toEqual([
                { fact: 'tempo', value: '80', title: '80 beats a minute', seen: true, drawn: true, picture: metronome },
                { fact: 'count-in', value: '4', title: 'After a count-in of 4 beats', seen: true, drawn: true, picture: '#pi-count-in' },
            ]);
            expect(rhythm.words, 'every word of the view, the tune\'s beats apart').toEqual(['Rhythm', 'Pitch', '80', '4', 'Play', 'Beat', 'Close']);
            // Each beat of the tune: its number and one word; a reader has "Beat 1".
            await expect(rhythmView(page).locator('li[data-kind]').first()).toHaveText('Beat 1Strike');
            expect(await rhythmView(page).locator('li[data-kind] .vh').evaluateAll((all) => all.map((s) => s.textContent))).toEqual(Array(8).fill('Beat '));

            // Play is Stop while it sounds, its picture with it, and Play again once it is stopped.
            const played = async () => { const seen = await drawn(); check(seen, 'the rhythm, played and stopped'); return seen.tools[0].says; };
            await rhythmView(page).getByRole('button', { name: 'Play rhythm' }).click();
            expect(await played()).toEqual({ word: 'Stop', name: 'Stop rhythm', title: 'Stop rhythm', picture: '#pi-stop' });
            await rhythmView(page).getByRole('button', { name: 'Stop rhythm' }).click();
            expect(await played()).toEqual({ word: 'Play', name: 'Play rhythm', title: 'Play rhythm', picture: '#pi-play' });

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
                { word: 'Do', name: 'Play do', title: 'Play do', picture: 'do.jpg' },
                { word: 'Close', name: 'Close: back to the tune', title: 'Close: back to the tune', picture: '#pi-clear' },
            ]);
            // That each pitch is given one beat, and not its own length, is shown by a crotchet: it is not the tune's.
            expect(pitch.facts).toEqual([
                { fact: 'tempo', value: '80', title: '80 beats a minute', seen: true, drawn: true, picture: metronome },
                { fact: 'each', value: 'each', title: '1 beat each, no rests', seen: true, drawn: true, picture: 'a crotchet' },
            ]);
            expect(pitch.words).toEqual(['Rhythm', 'Pitch', '80', 'each', 'Play', 'Do', 'Close']);
        });
    }

    /** Write `bars` bars of four crotchets, by the keys. */
    async function writeBars(page: Page, bars: number) {
        await page.locator('#stave-board').focus();
        for (let i = 0; i < bars; i++) for (const letter of ['c', 'e', 'g', 'b']) await page.keyboard.press(letter);
        await expect(page.locator('#stave-said')).toHaveText(`B in bar ${bars}, beat 4.`);
    }

    // (On a phone the pitches take more height than the rhythm: four bars of them are whole on few phones, and on this one
    // they are not.)
    for (const { width, height, ways } of [{ width: 1280, height: 720, ways: ['Rhythm', 'Pitch'] }, { width: 390, height: 844, ways: ['Rhythm'] }] as const) {
        test(`four bars of four beats are in sight whole, without a scroll: ${ways.join(' and ')} (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await startMaking(page);
            await writeBars(page, 4);
            await trigger(page).click();
            for (const word of ways) {
                if (word !== 'Rhythm') await way(page, word).click();
                const open = page.locator('dialog[open]');
                await expect(open, word).toHaveAttribute('id', `${word.toLowerCase()}-practice`);
                await expect(open.locator('li'), word).toHaveCount(16);
                const { foot, last, end } = await open.evaluate((dialog) => ({ foot: dialog.getBoundingClientRect().bottom, last: [...dialog.querySelectorAll('li')].pop()!.getBoundingClientRect().bottom, end: dialog.scrollHeight - dialog.clientHeight }));
                expect(last, `${word}: the last beat ends in the view`).toBeLessThanOrEqual(foot);
                expect(foot, `${word}: and the view in the window`).toBeLessThanOrEqual(height);
                expect(end, `${word}: nothing of it is below`).toBeLessThanOrEqual(0);
            }
        });
    }

    test.describe('a tune longer than its view', () => {
        /**
         * The page's clock, hurried, so that eight bars are over in seconds. What is tested here is where the view is as
         * each beat lights and not when it does, which is tested on the page's own clock. A press says when it was made by
         * the same clock.
         */
        const hurry = (page: Page) => page.addInitScript(() => {
            const real = performance.now.bind(performance), from = real(), hurried = (time: number) => from + (time - from) * 6;
            performance.now = () => hurried(real());
            const made = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp')!.get!;
            Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get(this: Event) { return hurried(made.call(this)); } });
        });
        /** The page's clock stands still and is gone on by hand, a beat at a time (`goOn`), however busy the machine is. */
        const byHand = (page: Page) => page.addInitScript(() => {
            let now = performance.now();
            performance.now = () => now;
            Object.assign(window, { goOn: (ms: number) => { now += ms; return new Promise<void>((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn()))); } });
        });
        /** Watch the view on show as it plays: at each beat, what of it is out of sight, and whether Stop can be pressed. */
        const watch = (page: Page) => page.locator('dialog[open]').evaluate((dialog) => {
            const stop = dialog.querySelector<HTMLElement>('.practice-tools > button')!;
            /** What stays in sight over the tune: the whole head, or the row in it that has Stop. */
            const staying = () => [...dialog.querySelectorAll<HTMLElement>('.practice-head, .practice-tools')].find((part) => getComputedStyle(part).position === 'sticky');
            const cells = [...dialog.querySelectorAll<HTMLElement>('li')];
            // What a beat is part of: in the rhythm its bar, with the bar's name; in the pitch its line, which a note stands
            // in as high as it does on the stave, with room over it. And what comes after that: the next bar, or the next line.
            const partOf = (cell: HTMLElement) => { const bar = cell.closest('section'); return bar ? bar.getBoundingClientRect().top : cell.getBoundingClientRect().top - parseFloat(getComputedStyle(cell).marginTop); };
            const after = (cell: HTMLElement) => { const bar = cell.closest('section'); return bar ? bar.nextElementSibling : cells.slice(cells.indexOf(cell) + 1).find((c) => c.offsetLeft <= cell.offsetLeft); };
            const seen = { lit: [] as number[], hidden: [] as string[], afterHidden: [] as string[], low: [] as string[], stopHidden: [] as string[], overHead: [] as string[], places: [dialog.scrollTop] };
            Object.assign(window, { practiceSeen: seen });
            let last: Element | null = null;
            new MutationObserver(() => {
                const cell = dialog.querySelector<HTMLElement>('li[aria-current]');
                if (!cell || cell === last) return;
                last = cell;
                const view = dialog.getBoundingClientRect(), i = cells.indexOf(cell) + 1, head = staying();
                const top = head ? head.getBoundingClientRect().bottom : view.top;
                // With its ring, 5 px outside it.
                const { top: from, bottom: to } = cell.getBoundingClientRect(), next = after(cell)?.getBoundingClientRect();
                seen.lit.push(i);
                if (from - 5 < top || to + 5 > view.bottom) seen.hidden.push(`beat ${i}`);
                if (next && next.bottom > view.bottom) {
                    seen.afterHidden.push(`after beat ${i}`);
                    // Then as much of it as there is room for: what is heard is as high as it goes, right under the head.
                    if (partOf(cell) - top > 9) seen.low.push(`beat ${i}, by ${Math.round(partOf(cell) - top)} px`);
                }
                // A head that stays is the first thing in the view: over it, the tune going by would show.
                const edge = view.top + dialog.clientTop + 2;
                if (head && ![0.1, 0.3, 0.5, 0.7, 0.9].every((x) => head.contains(document.elementFromPoint(view.left + view.width * x, edge)))) seen.overHead.push(`at beat ${i}`);
                const s = stop.getBoundingClientRect();
                if (!stop.contains(document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2))) seen.stopHidden.push(`at beat ${i}`);
                if (Math.abs(dialog.scrollTop - seen.places[seen.places.length - 1]) > 1) seen.places.push(Math.round(dialog.scrollTop));
            }).observe(dialog, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
        });
        interface Seen { lit: number[]; hidden: string[]; afterHidden: string[]; low: string[]; stopHidden: string[]; overHead: string[]; places: number[] }
        const seen = (page: Page): Promise<Seen> => page.evaluate(() => (window as any).practiceSeen);
        const scrolled = (page: Page) => page.locator('dialog[open]').evaluate((d) => d.scrollTop);

        /** Whether the first of the tune, with its bar's name, is in sight under what stays of the view's head. */
        const startInSight = (page: Page) => page.locator('dialog[open]').evaluate((dialog) => {
            const first = (dialog.querySelector('section') ?? dialog.querySelector('li')!).getBoundingClientRect(), view = dialog.getBoundingClientRect();
            const head = [...dialog.querySelectorAll('.practice-head, .practice-tools')].find((part) => getComputedStyle(part).position === 'sticky');
            return first.top >= (head ? head.getBoundingClientRect().bottom : view.top) && first.bottom <= view.bottom;
        });
        /** The browser's own setting for the size of text. */
        const textAt = (page: Page, size: string) => page.evaluate((to) => { document.documentElement.style.fontSize = to; }, size);

        // On a phone on its side the head is a third of the view, and on a small one held upright, its browser's bars on show,
        // nearly half. A bar and the next still have room under it; a line of the pitches is taller, and there is room for one
        // and most of the next. On the smallest, and on any phone with its text one step larger, the whole head would take more
        // than half: there only its row of cards stays, Stop among them.
        for (const { text, ...viewport } of [
            { width: 1280, height: 720, text: '100%' }, { width: 390, height: 844, text: '100%' }, { width: 844, height: 340, text: '100%' }, { width: 360, height: 512, text: '100%' },
            { width: 320, height: 480, text: '100%' }, { width: 390, height: 664, text: '125%' },
        ]) {
            for (const [word, sounds, finished] of [['Rhythm', 'rhythm', 'Rhythm finished.'], ['Pitch', 'pitches', 'Pitches finished.']] as const) {
                const roomForTwo = !(word === 'Pitch' && viewport.height < 600);
                test(`${word}: played from its foot it goes back to its start; each beat is in sight as it is heard, clear of the head, with ${roomForTwo ? 'what comes after it' : 'as much as there is room for of what comes after it'}; Stop can be pressed at every beat (${viewport.width} x ${viewport.height}${text === '100%' ? '' : `, text at ${text}`})`, async ({ page }) => {
                    await hurry(page);
                    await page.setViewportSize(viewport);
                    await startMaking(page);
                    // Longer than the view, whichever it is: a line of the pitches on a computer has twelve of them.
                    await writeBars(page, 12);
                    await textAt(page, text);
                    await trigger(page).click();
                    await way(page, word).click();
                    const dialog = page.locator('dialog[open]');
                    // Read to its end first, as a class would, so the start is out of sight.
                    await dialog.evaluate((d) => { d.scrollTop = d.scrollHeight; });
                    expect(await scrolled(page), 'the view is longer than its window').toBeGreaterThan(40);
                    expect(await startInSight(page)).toBe(false);
                    await watch(page);
                    await dialog.getByRole('button', { name: `Play ${sounds}` }).click();
                    expect(await startInSight(page), 'back at its start').toBe(true);
                    await expect(dialog.getByRole('status')).toHaveText(finished, { timeout: 20_000 });
                    const { lit, hidden, afterHidden, low, stopHidden, overHead, places } = await seen(page);
                    // A machine that is busy may miss a beat of a clock as fast as this one; not many, and never the end.
                    expect(lit.length, 'beats seen to light').toBeGreaterThan(36);
                    expect(lit[lit.length - 1], 'to the end').toBeGreaterThan(44);
                    expect(hidden, 'heard and not in sight').toEqual([]);
                    if (roomForTwo) expect(afterHidden, 'what comes next out of sight').toEqual([]);
                    expect(low, 'what comes next out of sight, with room over what is heard').toEqual([]);
                    expect(stopHidden, 'Stop not to be pressed').toEqual([]);
                    expect(overHead, 'something shows over the head').toEqual([]);
                    expect(places.length, `the view moved as it played: ${places.join(', ')}`).toBeGreaterThan(1);
                });
            }
        }

        // There the ways and the facts are over the row of cards until the view is moved, and it is moved at once.
        for (const [word, sounds, width, height, text] of [['Rhythm', 'rhythm', 412, 740, '200%'], ['Pitch', 'pitches', 320, 480, '100%']] as const) {
            test(`${word}: played as it opens, where only its row of cards stays, what comes after the first of it is in sight too (${width} x ${height}, text at ${text})`, async ({ page }) => {
                await hurry(page);
                await page.setViewportSize({ width, height });
                await startMaking(page);
                await writeBars(page, 8);
                await textAt(page, text);
                await trigger(page).click();
                await way(page, word).click();
                await expect(page.locator('dialog[open]')).toHaveAttribute('id', `${word.toLowerCase()}-practice`);
                expect(await scrolled(page), 'as it opens').toBe(0);
                await watch(page);
                await page.locator('dialog[open]').getByRole('button', { name: `Play ${sounds}` }).click();
                await expect.poll(async () => (await seen(page)).lit.length).toBeGreaterThan(0);
                const { lit, hidden, afterHidden } = await seen(page);
                expect(lit[0]).toBe(1);
                expect(hidden, 'heard and not in sight').not.toContain('beat 1');
                expect(afterHidden, 'what comes next out of sight').not.toContain('after beat 1');
            });
        }

        for (const [word, text] of [['Rhythm', '125%'], ['Pitch', '100%']] as const) {
            test(`${word}: where only its row of cards stays, the ring round the way on show is whole as it opens (a small phone on its side, text at ${text})`, async ({ page }) => {
                await page.setViewportSize({ width: 568, height: 320 });
                await startMaking(page);
                await writeBars(page, 8);
                await textAt(page, text);
                await trigger(page).click();
                await way(page, word).click();
                await expect(page.locator('dialog[open]')).toHaveAttribute('id', `${word.toLowerCase()}-practice`);
                // 5 px past the middle of each of the card's sides, in the ring: is the row of cards over it there?
                const over = () => way(page, word).evaluate((card) => {
                    const { left, right, top, bottom } = card.getBoundingClientRect(), x = (left + right) / 2, y = (top + bottom) / 2;
                    return Object.entries({ top: [x, top - 5], foot: [x, bottom + 5], left: [left - 5, y], right: [right + 5, y] }).filter(([, [a, b]]) => document.elementFromPoint(a, b)?.closest('.practice-tools')).map(([side]) => side);
                });
                await expect.poll(over, 'the sides of the ring under the row of cards').toEqual([]);
            });
        }

        for (const [word, sounds] of [['Rhythm', 'rhythm'], ['Pitch', 'pitches']] as const) {
            test(`${word}: opened again, it is at the tune's start, however far down it was left`, async ({ page }) => {
                await page.setViewportSize({ width: 1280, height: 720 });
                await startMaking(page);
                await writeBars(page, 12);
                await trigger(page).click();
                await way(page, word).click();
                const dialog = page.locator('dialog[open]'), down = () => dialog.evaluate((d) => { d.scrollTop = d.scrollHeight; });
                await down();
                expect(await startInSight(page)).toBe(false);
                // By way of the other view, and closed and opened.
                await way(page, word === 'Rhythm' ? 'Pitch' : 'Rhythm').click();
                await way(page, word).click();
                expect([await scrolled(page), await startInSight(page)]).toEqual([0, true]);
                await down();
                await page.keyboard.press('Escape');
                await trigger(page).click();
                await way(page, word).click();
                expect([await scrolled(page), await startInSight(page)]).toEqual([0, true]);
            });

            test(`${word}: scrolled by hand as it sounds, the view stays where it was put: until what is heard comes into sight there, and then it goes on with it`, async ({ page }) => {
                await hurry(page);
                await page.setViewportSize({ width: 1280, height: 720 });
                await startMaking(page);
                await writeBars(page, 16);
                await trigger(page).click();
                await way(page, word).click();
                const dialog = page.locator('dialog[open]');
                /** Where the view is as each beat lights, and whether that beat is in sight there: whole, and under the head. */
                await dialog.evaluate((d) => {
                    const beats: { beat: number; at: number; seen: boolean }[] = [], cells = [...d.querySelectorAll('li')], head = d.querySelector('.practice-head')!;
                    Object.assign(window, { beatsSeen: beats });
                    new MutationObserver(() => {
                        const lit = d.querySelector<HTMLLIElement>('li[aria-current]'), beat = lit ? cells.indexOf(lit) + 1 : 0;
                        if (!lit || beats[beats.length - 1]?.beat === beat) return;
                        const r = lit.getBoundingClientRect();
                        beats.push({ beat, at: d.scrollTop, seen: r.top >= head.getBoundingClientRect().bottom && r.bottom <= d.getBoundingClientRect().bottom });
                    }).observe(d, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
                });
                const beats = () => page.evaluate(() => (window as any).beatsSeen as { beat: number; at: number; seen: boolean }[]);
                const wheel = async (by: number) => {
                    const { x, y, width, height } = (await dialog.boundingBox())!, from = await scrolled(page);
                    await page.mouse.move(x + width / 2, y + height * 0.75);
                    await page.mouse.wheel(0, by);
                    await expect.poll(() => scrolled(page), 'the wheel moves the view').not.toBe(from);
                };
                // While its first beats sound, on to where it will be later.
                await dialog.getByRole('button', { name: `Play ${sounds}` }).click();
                await expect.poll(async () => (await beats()).length).toBeGreaterThan(1);
                await wheel(420);
                const put = await scrolled(page), from = (await beats()).length;
                await expect(dialog.getByRole('status')).toHaveText(/finished/, { timeout: 25_000 });
                const heard = (await beats()).slice(from), first = heard.findIndex(({ seen }) => seen);
                expect(first, 'it is out of sight at first').toBeGreaterThan(2);
                expect(heard.slice(0, first + 3).map(({ at }) => at), 'left where it was put, until the tune is there and after').toEqual(heard.slice(0, first + 3).map(() => put));
                expect(heard.slice(first).filter(({ seen }) => !seen), 'from there on every beat is in sight').toEqual([]);
                expect(heard[heard.length - 1].at, 'the view has gone on with it').toBeGreaterThan(put);
                // Played again it is followed from its start; and back up at its start while its middle sounds, it is left
                // there. (Not before what is heard is so far down that it cannot be seen from there: where it can, it is
                // followed as it goes out of sight.)
                await dialog.getByRole('button', { name: `Play ${sounds}` }).click();
                expect(await startInSight(page)).toBe(true);
                await expect.poll(() => dialog.evaluate((d) => {
                    const lit = d.querySelector<HTMLLIElement>('li[aria-current]'), bar = lit?.closest('section');
                    if (!lit) return -1;
                    const top = bar ? bar.getBoundingClientRect().top : lit.getBoundingClientRect().top - parseFloat(getComputedStyle(lit).marginTop);
                    return top + d.scrollTop - d.getBoundingClientRect().bottom;
                }), { message: 'what is heard is under the foot of the view at its start', timeout: 20_000, intervals: [50] }).toBeGreaterThan(0);
                await wheel(-5000);
                expect(await scrolled(page)).toBe(0);
                const back = (await beats()).length;
                await expect.poll(async () => (await beats()).length, { intervals: [50] }).toBeGreaterThan(back + 5);
                expect((await beats()).slice(back).map(({ at }) => at)).toEqual((await beats()).slice(back).map(() => 0));
                // Stopped, read on to its foot, and played once more: it is played from its start, and that is where the view goes.
                await dialog.getByRole('button', { name: `Stop ${sounds}` }).click();
                await expect(dialog.getByRole('status')).toHaveText('Playback stopped.');
                await wheel(5000);
                expect(await startInSight(page)).toBe(false);
                await dialog.getByRole('button', { name: `Play ${sounds}` }).click();
                expect(await startInSight(page), 'moved since it was last played, it goes back to its start all the same').toBe(true);
            });

            test(`${word}: a finger that rests on the view, or the mouse's button held down on it, keeps it where it is, beat after beat; let go, it goes with the tune again`, async ({ page }) => {
                await byHand(page);
                // Low enough for three hands to be tried within one tune: what is heard is soon out of sight under a view that stays.
                await page.setViewportSize({ width: 1280, height: 600 });
                await startMaking(page);
                await writeBars(page, 16);
                await trigger(page).click();
                await way(page, word).click();
                const dialog = page.locator('dialog[open]'), beat = () => page.evaluate(() => (window as any).goOn(60_000 / 80) as Promise<void>);
                /** Where the beat that is lit is; none is while it is counted in. */
                const heard = () => dialog.evaluate((d) => { const lit = d.querySelector('li[aria-current]'); return !lit ? 'counted in' : lit.getBoundingClientRect().bottom <= d.getBoundingClientRect().bottom ? 'in sight' : 'out of sight'; });
                const { x, y, width, height } = (await dialog.boundingBox())!, at = { x: x + width / 2, y: y + height * 0.75 };
                const touch = await page.context().newCDPSession(page), finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', by = 0) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at.x, y: at.y - by }] });
                const hands = [
                    // A finger that has drawn the view and rests: unlike a tap, lifted it is no press, and only the touch tells of it.
                    { hand: 'a finger', down: async () => { await finger('touchStart'); for (const by of [20, 40, 60]) await finger('touchMove', by); }, up: () => finger('touchEnd') },
                    // The mouse with its button down, as it chooses words: that it moves is not that it is let go.
                    { hand: 'the mouse', down: async () => { await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.mouse.move(at.x + 9, at.y); }, up: () => page.mouse.up() },
                    // Some browsers do not say that a scrollbar has been let go: the mouse moves, with no button down.
                    { hand: 'the scrollbar', down: () => dialog.dispatchEvent('mousedown', { buttons: 1 }), up: () => page.mouse.move(at.x + 9, at.y) },
                ];
                await dialog.getByRole('button', { name: `Play ${sounds}` }).click();
                await expect(dialog.getByRole('button', { name: `Stop ${sounds}` })).toBeVisible();
                for (const { hand, down, up } of hands) {
                    await down();
                    // Where the hand has put it, once it is there.
                    let put = -1;
                    await expect.poll(async () => { const was = put; put = await scrolled(page); return put === was; }, { intervals: [60] }).toBe(true);
                    // On until what is heard has gone out of sight under the hand, and two beats more.
                    let out = 0;
                    for (let i = 0; i < 44 && out < 3; i++) { await beat(); if (await heard() === 'out of sight') out++; }
                    expect(out, `${hand}: what is heard goes out of sight`).toBe(3);
                    expect(await scrolled(page), `${hand}: the view stays under it`).toBe(put);
                    await up();
                    await beat();
                    expect(await heard(), `${hand}, lifted: the view goes with the tune`).toBe('in sight');
                    expect(await scrolled(page)).toBeGreaterThan(put);
                }
                // A finger whose lifting was never told, as where what it was on has gone, does not hold the next playing.
                await dialog.getByRole('button', { name: `Stop ${sounds}` }).click();
                await dialog.dispatchEvent('touchstart');
                await page.keyboard.press('Enter');
                await expect(dialog.getByRole('button', { name: `Stop ${sounds}` })).toBeVisible();
                expect(await startInSight(page)).toBe(true);
                const from = await scrolled(page);
                for (let i = 0; i < 44 && await scrolled(page) === from; i++) { await beat(); expect(await heard()).not.toBe('out of sight'); }
                expect(await scrolled(page), 'played again, it is followed').toBeGreaterThan(from);
            });

            test(`${word}: while it is being moved by hand the view is not taken from the hand, though the tune goes on to a line that is out of sight there; on the beat after, it goes with it`, async ({ page }) => {
                await byHand(page);
                await page.setViewportSize({ width: 1280, height: 720 });
                await startMaking(page);
                await writeBars(page, 16);
                await trigger(page).click();
                await way(page, word).click();
                const dialog = page.locator('dialog[open]'), beat = () => page.evaluate(() => (window as any).goOn(60_000 / 80) as Promise<void>);
                /** The beat that is lit; whether the next is in another line (in the rhythm, another bar); and how far this line is over the view's foot. */
                const lit = () => dialog.evaluate((d) => {
                    const cells = [...d.querySelectorAll('li')], at = cells.findIndex((c) => c.hasAttribute('aria-current'));
                    if (at < 0) return { beat: 0, last: false, over: 0 };
                    const line = (c: HTMLLIElement) => { const bar = c.closest('section'), r = (bar ?? c).getBoundingClientRect(), s = getComputedStyle(c); return bar ? r : { top: r.top - parseFloat(s.marginTop), bottom: r.bottom + parseFloat(s.marginBottom) }; };
                    const now = line(cells[at]), next = line(cells[at + 1] ?? cells[at]);
                    return { beat: at + 1, last: next.top > now.bottom, over: d.getBoundingClientRect().bottom - now.bottom };
                });
                await dialog.getByRole('button', { name: `Play ${sounds}` }).click();
                // On to the last beat of a line that the view has moved for: so far that there is room to put that line at its foot.
                let now = await lit(), room = 0;
                for (let i = 0; i < 44 && !(now.last && room > now.over); i++) { await beat(); now = await lit(); room = await scrolled(page); }
                expect(now.last && room > now.over, 'the last beat of its line').toBe(true);
                expect(now.over, 'with the next line in sight under it').toBeGreaterThan(50);
                // By hand, so that this line is at the foot of the view (two pixels over it), and the next is under it.
                const { x, y, width, height } = (await dialog.boundingBox())!, from = await scrolled(page);
                await page.mouse.move(x + width / 2, y + height * 0.75);
                await page.mouse.wheel(0, 2 - Math.floor(now.over));
                await expect.poll(() => scrolled(page), 'the wheel moves the view').not.toBe(from);
                const put = await scrolled(page), sight = async () => { const { over, ...at } = await lit(); return { ...at, inSight: over >= 0 }; };
                expect(await sight(), 'what is heard is in sight there').toMatchObject({ beat: now.beat, inSight: true });
                await beat();
                expect({ ...await sight(), at: await scrolled(page) }, 'on to the next line, out of sight, and the view is left').toMatchObject({ beat: now.beat + 1, inSight: false, at: put });
                await beat();
                expect(await sight(), 'the beat after').toMatchObject({ beat: now.beat + 2, inSight: true });
            });
        }

        test('as much of the head stays as leaves the tune half of the view or more: all of it, or its row of cards, or nothing; and it is asked again as the window or the text changes size', async ({ page }) => {
            await startMaking(page);
            await writeBars(page, 12);
            await trigger(page).click();
            const stays = () => page.locator('dialog[open]').evaluate((d) => {
                const head = [...d.querySelectorAll<HTMLElement>('.practice-head, .practice-tools')].filter((part) => getComputedStyle(part).position === 'sticky');
                // Scrolled to its end, what stays is at the top of the view still.
                d.scrollTop = d.scrollHeight;
                const at = head.map((part) => Math.round(part.getBoundingClientRect().top - d.getBoundingClientRect().top - d.clientTop));
                d.scrollTop = 0;
                return { stays: head.map((part) => part.className), at, half: head.every((part) => part.offsetHeight * 2 <= d.clientHeight) };
            });
            /** The room over the ways and beside them, and beside Close: as much as the tune has beside it, whatever stays. */
            const room = () => page.locator('dialog[open]').evaluate((d) => {
                const box = (sel: string) => d.querySelector(sel)!.getBoundingClientRect(), view = d.getBoundingClientRect();
                const [first, last, tune] = [box('.practice-ways > button'), box('.practice-tools > :last-child'), box('#rhythm-practice-bars, #pitch-practice-notes')];
                return { head: [first.top - view.top, first.left - view.left, view.right - last.right].map(Math.round), tune: [tune.left - view.left, view.right - tune.right].map(Math.round) };
            });
            const ALL = ['practice-head'], CARDS = ['practice-tools'];
            for (const word of ['Rhythm', 'Pitch'] as const) {
                await way(page, word).click();
                for (const [width, height, text, what] of [
                    // (The pitches' head has more in it: which note is do, and the keys to hear them in.)
                    [1280, 720, '100%', ALL], [1280, 720, '200%', word === 'Rhythm' ? ALL : CARDS], [390, 664, '100%', ALL], [390, 664, '125%', CARDS], [390, 664, '150%', CARDS],
                    [412, 740, '200%', CARDS], [360, 512, '100%', ALL], [320, 480, '100%', CARDS], [360, 512, '200%', []], [390, 844, '100%', ALL],
                    // (A small phone, its browser's bars on show: there is less room round the cards, and it does not grow with the text.)
                    [360, 490, '100%', ALL], [360, 512, '175%', CARDS],
                ] as const) {
                    await page.setViewportSize({ width, height });
                    await textAt(page, text);
                    await expect.poll(stays, `${word}, ${width} x ${height}, text at ${text}`).toEqual({ stays: what, at: what.map(() => 0), half: true });
                    const { head, tune: [side, other] } = await room();
                    expect({ head, other }, `${word}, ${width} x ${height}, text at ${text}: the room round the head`).toEqual({ head: [side, side, side], other: side });
                }
            }
        });

        test('where not even its row of cards leaves half of the view, the head goes with the rest, and the view is not moved: whoever went back up to stop it is left there', async ({ page }) => {
            await hurry(page);
            await page.setViewportSize({ width: 360, height: 512 });
            await startMaking(page);
            await writeBars(page, 8);
            await textAt(page, '200%');
            await trigger(page).click();
            const dialog = page.locator('dialog[open]');
            const [cards, room] = await dialog.evaluate((d) => [d.querySelector<HTMLElement>('.practice-tools')!.offsetHeight, d.clientHeight]);
            expect(cards * 2, 'its cards take more than half').toBeGreaterThan(room);
            await dialog.locator('.practice-tools').scrollIntoViewIfNeeded();
            const from = await scrolled(page);
            await watch(page);
            await dialog.getByRole('button', { name: 'Play rhythm' }).click();
            await expect(dialog.getByRole('status')).toHaveText('Rhythm finished.', { timeout: 20_000 });
            const { lit, stopHidden, places } = await seen(page);
            expect(lit.length).toBeGreaterThan(24);
            expect(places, 'the view stays where it is').toEqual([from]);
            expect(stopHidden).toEqual([]);
        });
    });

    // The largest text in which a phone has the room for Play, the beat (or do) and Close on one line, and for the two ways.
    for (const { width, cards, ways } of [{ width: 320, cards: { Rhythm: 150, Pitch: 125 }, ways: 175 }, { width: 390, cards: { Rhythm: 200, Pitch: 175 }, ways: 200 }] as const) {
        test(`in larger text the cards and the facts go on to another line: none is past the view's side (${width} wide)`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await startMaking(page);
            await writeTheFixture(page);
            await trigger(page).click();
            for (const word of ['Rhythm', 'Pitch'] as const) {
                await way(page, word).click();
                /** How large each beat's words are. */
                const said = () => page.locator('dialog[open] .practice-bar li > :not(.practice-beat)').evaluateAll((all) => all.map((one) => parseFloat(getComputedStyle(one).fontSize)));
                const usual = await said();
                expect(usual.length > 0, word).toBe(word === 'Rhythm');
                // The browser's own setting for the size of text, a quarter as large again and on to twice as large.
                for (const large of [125, 150, 175, 200]) {
                    const size = `${large}%`;
                    await page.evaluate((to) => { document.documentElement.style.fontSize = to; }, size);
                    const past = await page.locator('dialog[open]').evaluate((view) => {
                        const side = view.getBoundingClientRect().left + view.clientLeft + view.clientWidth;
                        return [...view.querySelectorAll('.practice-tile, .practice-facts > *')].filter((card) => card.checkVisibility() && card.getBoundingClientRect().right > side).map((card) => card.textContent);
                    });
                    expect(past, `${word}, text at ${size}: past the side`).toEqual([]);
                    // Nor is the view wider than it is; and what each beat's box says is inside it, a tie's "from bar 1" too.
                    const boxes = await page.locator('dialog[open]').evaluate((view) => ({
                        wider: view.scrollWidth - view.clientWidth,
                        out: [...view.querySelectorAll('.practice-bar li')].flatMap((box) => {
                            const edge = box.getBoundingClientRect(), words = document.createRange();
                            return [...box.children].filter((said) => {
                                words.selectNodeContents(said.lastChild!);
                                return [...words.getClientRects()].some((line) => line.left < edge.left + 3 || line.right > edge.right - 3);
                            }).map((said) => said.textContent);
                        }),
                        ties: view.querySelectorAll('.practice-from').length,
                    }));
                    expect(boxes, `${word}, text at ${size}: the beats' boxes`).toEqual({ wider: 0, out: [], ties: word === 'Rhythm' ? expect.any(Number) : 0 });
                    if (word === 'Rhythm') expect(boxes.ties, 'a note held over a bar line is among them').toBeGreaterThan(0);
                    // Play, the beat (or do) and Close keep one line where a phone has the room, and so do the two ways: what is
                    // round their words gives way first, and the room round the view does not grow.
                    const tops = (row: string) => page.locator(`dialog[open] ${row} > .practice-tile`).evaluateAll((all) => all.map((card) => Math.round(card.getBoundingClientRect().top)));
                    const three = await tops('.practice-tools'), two = await tops('.practice-ways');
                    if (large <= cards[word]) expect(three, `${word}, text at ${size}: the three on one line`).toEqual([three[0], three[0], three[0]]);
                    if (large <= ways) expect(two, `${word}, text at ${size}: the two ways on one line`).toEqual([two[0], two[0]]);
                    // Nor does larger text make what a beat says smaller, for want of room in its box (half a pixel less is not
                    // seen); and "from bar 1" is the smaller of the two there still.
                    const now = await said();
                    expect(now.filter((one, i) => one < usual[i] - 0.5), `${word}, text at ${size}: a beat's words smaller than in the usual size of text`).toEqual([]);
                    const both = await page.locator('dialog[open] .practice-from').evaluateAll((all) => all.map((from) => [from, from.previousElementSibling!].map((one) => parseFloat(getComputedStyle(one).fontSize))));
                    expect(both.filter(([from, hold]) => from >= hold), `${word}, text at ${size}: "from bar 1" as large as the word over it`).toEqual([]);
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
        await expect(view(page).locator('#pitch-practice-do')).toHaveText('Do');
        await expect(view(page).locator('#pitch-practice-do')).toHaveAccessibleName('Play do');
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

    // Saved after its video was made, it opens on the video's page; saved before, on the stave, which never leaves the page.
    for (const [to, made] of [['Rhythm', true], ['Pitch', true], ['Rhythm', false], ['Pitch', false]] as const) {
        test(`the view goes with the tune it shows: a project chosen before it, and ready while ${to} is on show, opens with no view over it (saved ${made ? 'after' : 'before'} its video was made)`, async ({ page }) => {
            await startMaking(page);
            await pitchKey(page, 'A').click();
            await pitchKey(page, 'G').click();
            if (made) await makeVideo(page);
            const saved = made ? (await saveProject(page)).json : await saveAnyway(page);
            await startMaking(page);
            await pitchKey(page, 'C').click();
            const stave = page.locator('#stave-board'), mine = (await stave.getAttribute('aria-label'))!;
            // Held as it is read, as a slow tablet would hold it: Practise is pressed meanwhile.
            const reading = await holdFileRead(page, 'another.json', 0, 'text');
            await page.locator('#input-global-load').setInputFiles({ name: 'another.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) });
            await reading.reached();
            await trigger(page).click();
            if (to === 'Pitch') await way(page, 'Pitch').click();
            await expect(to === 'Pitch' ? view(page) : rhythmView(page)).toBeVisible();
            await reading.release();
            if (made) await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
            else await expect(stave, 'the project\'s tune, of two notes, is on the stave').toHaveAttribute('aria-label', mine.replace('beat 2', 'beat 3'), { timeout: 30_000 });
            await expect(page.locator('dialog[open]')).toHaveCount(0);
            await expect.poll(() => page.evaluate(() => history.state), 'and its history entry with it').toBe(null);
        });
    }
});
