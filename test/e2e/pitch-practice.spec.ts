// Practise the pitch (Notation's Create): a tune's pitches in a row, without its rhythm, over the stave it is written on.
// The brief's phase 3: "Notation → Practise the pitch using the same melodic sequence", with written note names and,
// where a tonic is defined, movable do; its gate, "One known-key phrase gives correct written names and scale degrees".
import type { Page } from '@playwright/test';
import { bell, mixHits, organ, SAMPLE_RATE, type Hit, type Voice } from '../../src/audio/synth';
import { clamp } from '../../src/exercises/sound';
import type { PitchDefinition } from '../../src/music/pitch';
import { hook } from './support/app';
import { setAudio } from './support/audio';
import { heard, observeAudio, soundPlays, tape } from './support/practice-audio';
import { noteLength, pitchKey, startMaking, writeTheFixture } from './support/stave';
import { expect, test } from './support/test';

const trigger = (page: Page) => page.getByRole('button', { name: 'Practise the pitch' });
const view = (page: Page) => page.getByRole('dialog', { name: 'Practise the pitch' });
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
    const says = "Your tune's pitches in order, without its rhythm: 4 notes, with do on G. Play sounds each for one beat at 80 beats a minute, and leaves out the rests.";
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
    await trigger(page).click();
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
    await trigger(page).click();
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
    await trigger(page).click();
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
    await trigger(page).click();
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
    await trigger(page).click();
    await expect(view(page).locator('#pitch-practice-summary')).toHaveText("Your tune's pitches in order, without its rhythm: 2 notes, with do on C. Play sounds each for one beat at 120 beats a minute, and leaves out the rests.");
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
    await expect(view(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await trigger(page).click();
    await expect(page.locator('#stave-said')).toHaveText('Write a note on the stave first.');
    await expect(view(page)).toHaveCount(0);
    expect(await page.evaluate(() => history.state?.pitchPractice === true)).toBe(false);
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
    await trigger(page).click();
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
            await trigger(page).tap();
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
            for (const [name, target] of [['Practise the pitch', trigger(page)], ['Play pitches', play(page)], ['Play do', playDo(page)], ['Back to the tune', back(page)]] as const) {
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

test.describe('leaving the view', () => {
    /** The history entry the page is on is this view's own, or the rhythm view's. */
    const onEntry = (page: Page, mark: 'pitchPractice' | 'rhythmPractice' = 'pitchPractice') => page.evaluate((m) => history.state?.[m] === true, mark);
    const rhythmTrigger = (page: Page) => page.getByRole('button', { name: 'Practise the rhythm' });
    const rhythmView = (page: Page) => page.getByRole('dialog', { name: 'Practise the rhythm' });

    test('browser Back closes the view and stops its sound; the page, its address and the tune stay; closed another way, it takes its history entry with it', async ({ page }) => {
        await observeAudio(page);
        await startMaking(page);
        await pitchKey(page, 'G').click();
        await pitchKey(page, 'A').click();
        const before = await source(page);
        const address = page.url();
        // A mark on this page: were Back to leave it, or load it again, the mark would be gone.
        await page.evaluate(() => { (window as any).practiseMark = true; });
        await trigger(page).click();
        await expect(view(page)).toBeVisible();
        expect(await onEntry(page)).toBe(true);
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

        await trigger(page).click();
        expect(await onEntry(page)).toBe(true);
        await page.keyboard.press('Escape');
        await expect(view(page)).toHaveCount(0);
        await expect.poll(() => onEntry(page)).toBe(false);
        await trigger(page).click();
        await back(page).click();
        await expect(view(page)).toHaveCount(0);
        await expect.poll(() => onEntry(page)).toBe(false);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
    });

    test('the two practice views share one way out: one opened before the other\'s step back lands keeps its own entry, and Back closes it and not the page', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const address = page.url();
        await page.evaluate(() => { (window as any).practiseMark = true; });
        // The rhythm closed and the pitch opened in one go, before the browser has stepped back for the rhythm.
        await rhythmTrigger(page).click();
        await expect(rhythmView(page)).toBeVisible();
        expect(await onEntry(page, 'rhythmPractice')).toBe(true);
        await page.evaluate(() => {
            (document.querySelector('#rhythm-practice-back') as HTMLButtonElement).click();
            (document.querySelector('#btn-stave-pitch') as HTMLButtonElement).click();
        });
        await expect.poll(() => onEntry(page)).toBe(true);
        await expect(view(page)).toBeVisible();
        await expect(rhythmView(page)).toHaveCount(0);
        expect(await onEntry(page, 'rhythmPractice')).toBe(false);
        await page.goBack();
        await expect(view(page)).toHaveCount(0);
        expect(await onEntry(page)).toBe(false);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);

        // And the other way round.
        await trigger(page).click();
        await expect(view(page)).toBeVisible();
        await page.evaluate(() => {
            (document.querySelector('#pitch-practice-back') as HTMLButtonElement).click();
            (document.querySelector('#btn-stave-practise') as HTMLButtonElement).click();
        });
        await expect.poll(() => onEntry(page, 'rhythmPractice')).toBe(true);
        await expect(rhythmView(page)).toBeVisible();
        await expect(view(page)).toHaveCount(0);
        await page.goBack();
        await expect(rhythmView(page)).toHaveCount(0);
        expect(await onEntry(page, 'rhythmPractice')).toBe(false);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => (window as any).practiseMark)).toBe(true);
        await expect(trigger(page)).toBeVisible();
    });

    test('hiding the page stops the sound and keeps the view (simulated)', async ({ page }) => {
        // Simulated, as for the rhythm: headless Chromium never hides a page, so the page is told it is hidden.
        await observeAudio(page);
        await startMaking(page);
        await writeTheFixture(page);
        await trigger(page).click();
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
        await trigger(page).click();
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
