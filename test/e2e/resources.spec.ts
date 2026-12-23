// The ready-made activities (/resources/, an area's Resources card). A round shows its cards in step with the sound:
// the first card appears as it sounds, each card lights as it sounds, and no card can be answered before it is heard.
// A quicker right answer scores more; a wrong one shows the right cards and plays the pattern again with them (a tune
// on the stave keeps the pupil's notes too, see-through over the right ones, so the two shapes are seen together); each
// round is right without help, right after hearing it again, or not yet. The teacher's settings are separate switches.
// The rules and the sounds are tested without a browser in test/unit/exercises.test.ts; this tests the page.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { keysOf, levelsOf } from '../../src/exercises/model';
import { LAYOUT, MIDI, PITCH_NAME, isStaveNote, noteY, type StaveNote } from '../../src/notation/stave';
import { frequencyOf, frequencyOfMidi } from '../../src/music/pitch';
import { CARD_NOTES } from '../../src/teach/resource-sets';
import { ROOT } from './support/fixtures';
import { expect, test } from './support/test';

type Round = { sequence: string[]; choices: string[]; tonic?: number; index: number; heard: number; replays: number; answered: boolean; clock: boolean; points: number; results: { right: boolean; replays: number; points: number }[] };
const round = (page: Page) => page.evaluate(() => (window as any).__seesongTest.exercises.round() as Round | null);
const SETTINGS = 'seesong.exercise.settings';

/** Open a screen of the page, with the rounds made from a fixed seed (set before a level is entered). */
async function open(page: Page, hash: string, seed = 42): Promise<void> {
    await page.goto('about:blank');           // a fresh load each time, not a change of hash inside the page
    await page.goto(`/resources/${hash}`);
    await page.waitForFunction(() => !!(window as any).__seesongTest?.exercises);
    await page.evaluate((s) => (window as any).__seesongTest.exercises.seed(s), seed);
    await expect(page.locator('h1')).toBeVisible();
}
/** Enter a level from its activity's levels. */
async function enter(page: Page, area: string, kind: string, look: string, level: number, seed = 42): Promise<void> {
    await open(page, `#${area}/${kind}/${look}`, seed);
    await page.locator(`.levels [data-level="${level}"]`).click();
    await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
}
/** Wait until the last card of the round has sounded (the clock has started). */
async function heardAll(page: Page): Promise<Round> {
    await expect.poll(async () => (await round(page))?.clock, { timeout: 20_000 }).toBe(true);
    return (await round(page))!;
}
const choice = (page: Page, id: string) => page.locator(`.choice[data-card="${id}"]`);
/** A Pitch card's step from do: do 0 … ti 6, the high do 7. */
const stepOf = (id: string) => CARD_NOTES[id].degree - 1 + 7 * CARD_NOTES[id].octave;
/** How much of its colour a picture keeps under a computed CSS filter: 1 with none, 0 when grey (saturate and grayscale are read). */
const colourOf = (filter: string) => [...filter.matchAll(/(saturate|grayscale)\(([\d.]+)\)/g)].reduce((c, [, f, v]) => c * (f === 'saturate' ? Number(v) : 1 - Number(v)), 1);
/**
 * The staircase of a Pitch round: its foot (the lowest step among the cards to choose), the height of one step in pixels
 * (the slot's width × --lift ÷ the range of steps, as exercises.css sets it), and each slot's rise (its margin below).
 */
async function stairsOf(page: Page, r: Round) {
    const steps = r.choices.map(stepOf);
    const low = Math.min(...steps), range = Math.max(1, Math.max(...steps) - low);
    await expect(page.locator('.slots.stairs'), 'the slots stand on a staircase').toHaveCount(1);
    const { width, lift } = await page.locator('.slots.stairs').evaluate((s) => ({
        width: (s.querySelector('.slot') as HTMLElement).offsetWidth, lift: Number(getComputedStyle(s).getPropertyValue('--lift')),
    }));
    const unit = (width * lift) / range;
    const rises = () => page.locator('.slots.stairs .slot').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).marginBottom)));
    return { low, unit, rises };
}
/** The pitch of the first note the round plays, in hertz: its loudest pitch from 150 to 800 Hz (a coarse sweep, then a fine one). */
async function firstPitch(page: Page): Promise<number> {
    const { rate, head } = await page.evaluate(() => (window as any).__seesongTest.exercises.sound(0.45) as { rate: number; head: number[] });
    const strength = (hz: number) => {
        const coeff = 2 * Math.cos((2 * Math.PI * hz) / rate);
        let s1 = 0, s2 = 0;
        for (let i = Math.floor(0.05 * rate); i < head.length; i++) { const v = head[i] + coeff * s1 - s2; s2 = s1; s1 = v; }
        return s1 * s1 + s2 * s2 - coeff * s1 * s2;
    };
    const best = (lo: number, hi: number, step: number) => { let at = lo, most = -1; for (let f = lo; f <= hi; f += step) { const v = strength(f); if (v > most) { most = v; at = f; } } return at; };
    const rough = best(150, 800, 2);
    return best(rough - 3, rough + 3, 0.05);
}
/** The pitch a card should sound at: a scale point in a key (do's MIDI note); a stave note at its own pitch, in any key. */
const pitchOfCard = (id: string, tonic = 60) => (isStaveNote(id) ? frequencyOfMidi(MIDI[id]) : frequencyOf({ tonic }, CARD_NOTES[id])!);
/** Teaching settings kept on the device before the page loads (not on the blank page a test opens first, which has no storage). */
const keep = (page: Page, settings: object) => page.addInitScript(([key, value]) => { if (location.protocol.startsWith('http')) localStorage.setItem(key, value); }, [SETTINGS, JSON.stringify(settings)] as const);

test.describe('ready-made activities @resources', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('Notation on the menu, then Resources, opens its three activities; the way back is the Notation page @smoke', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('link', { name: 'Notation', exact: true }).click();
        await page.locator('#view-notation').getByRole('link', { name: 'Resources', exact: true }).click();
        await page.waitForURL('**/resources/#notation');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notation resources');
        await expect(page.locator('.kinds .door .word')).toHaveText(['Read the note', 'Hear and find', 'Write the tune']);
        await page.getByRole('link', { name: 'Back to Notation' }).click();
        await expect(page.locator('#view-notation')).toBeVisible();
    });

    test('an activity opens its levels in the look last used; a look is a choice, not a new page; Back and Forward step through the screens', async ({ page }) => {
        await open(page, '#pitch');
        await expect(page.locator('.kinds .door .word')).toHaveText(['Aural perception', 'Melodic dictation']);
        await page.locator('.kinds [data-kind="perception"]').click();
        await expect(page).toHaveURL(/#pitch\/perception\/bells$/);
        await expect(page.locator('.levels .level')).toHaveCount(levelsOf('pitch', 'perception', 'bells').length);
        await expect(page.locator('.levels .level').first().locator('.cards img')).toHaveCount(3);
        await page.getByRole('radio', { name: 'Hand signs' }).click();
        await expect(page).toHaveURL(/#pitch\/perception\/hands$/);
        await expect(page.getByRole('radio', { name: 'Hand signs' })).toHaveAttribute('aria-checked', 'true');
        await expect(page.locator('.levels .level').first().locator('.cards img').first()).toHaveAttribute('src', /hand-do/);
        await page.locator('.levels [data-level="1"]').click();
        await expect(page).toHaveURL(/#pitch\/perception\/hands\/1$/);
        await page.goBack();
        await expect(page.locator('.levels')).toBeVisible();
        await page.goBack();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pitch resources', { timeout: 10_000 });
        await page.goForward();
        await expect(page).toHaveURL(/#pitch\/perception\/hands$/);
        // The look is kept: the activity opens in it next time.
        await open(page, '#pitch');
        await page.locator('.kinds [data-kind="perception"]').click();
        await expect(page).toHaveURL(/#pitch\/perception\/hands$/);
    });

    test('the pentatonic scale: a Scale choice beside the cards, said in the address and kept for Pitch and Notation alike; no level of it has fa or ti', async ({ page }) => {
        await open(page, '#pitch');
        await page.locator('.kinds [data-kind="perception"]').click();
        await expect(page).toHaveURL(/#pitch\/perception\/bells$/);
        // The whole scale until the teacher chooses: every level as it was.
        const scale = page.getByRole('radiogroup', { name: 'Scale' });
        await expect(scale.getByRole('radio')).toHaveText(['Whole scale', 'Pentatonic']);
        await expect(scale.getByRole('radio', { name: 'Whole scale' })).toHaveAttribute('aria-checked', 'true');
        await expect(scale.getByRole('radio', { name: 'Pentatonic' })).toHaveAttribute('aria-checked', 'false');
        // Each choice is a full touch target, as the cards' choices beside it are.
        for (const radio of await page.getByRole('radio').all()) expect((await radio.boundingBox())!.height, await radio.textContent() ?? '').toBeGreaterThanOrEqual(44);
        await expect(page.locator('.levels .level .word')).toHaveText(['Level 1', 'Level 2', 'Level 3', 'Level 4']);
        const whole = levelsOf('pitch', 'perception', 'bells'), five = levelsOf('pitch', 'perception', 'bells', 'pentatonic');
        await expect(page.locator('.levels .level .desc')).toHaveText(whole.map((l) => l.about));
        const pictures = (level: number) => page.locator(`.levels [data-level="${level}"] .cards img`).evaluateAll((imgs) => imgs.map((img) => new URL((img as HTMLImageElement).src).pathname));
        expect((await pictures(3)).some((src) => /\/fa[.-]/.test(src)), 'the whole scale\'s level 3 has fa').toBe(true);

        await scale.getByRole('radio', { name: 'Pentatonic' }).click();
        await expect(page).toHaveURL(/#pitch\/perception\/bells\/pentatonic$/);
        await expect(page.getByRole('radio', { name: 'Pentatonic' })).toHaveAttribute('aria-checked', 'true');
        await expect(page.getByRole('radio', { name: 'Whole scale' })).toHaveAttribute('aria-checked', 'false');
        await expect(page.locator('.levels .level .word')).toHaveText(['Level 1', 'Level 2', 'Level 3, pentatonic', 'Level 4, pentatonic']);
        await expect(page.locator('.levels .level .desc')).toHaveText(five.map((l) => l.about));
        expect(five.map((l) => l.cards)).toEqual([['do', 'sol', 'do-high'], ['do', 'mi', 'sol', 'do-high'], ['do', 're', 'mi', 'sol', 'la'], ['do', 're', 'mi', 'sol', 'la', 'do-high']]);
        // Each level's cards, by their pictures: the five bells and the high do, never fa or ti.
        for (let i = 0; i < five.length; i++) {
            const srcs = await pictures(i + 1);
            expect(srcs.length, five[i].name).toBe(five[i].cards.length);
            five[i].cards.forEach((id, k) => expect(srcs[k], `${five[i].name}: ${id}`).toMatch(new RegExp(`/${id}[.-]`)));
            for (const src of srcs) expect(src, five[i].name).not.toMatch(/\/(fa|ti)[.-]/);
        }

        // A look is still a choice, on the same scale.
        await page.getByRole('radio', { name: 'Hand signs' }).click();
        await expect(page).toHaveURL(/#pitch\/perception\/hands\/pentatonic$/);
        await expect(page.getByRole('radio', { name: 'Pentatonic' })).toHaveAttribute('aria-checked', 'true');
        await expect(page.locator('.levels [data-level="3"] .cards img').first()).toHaveAttribute('src', /hand-do/);

        // A level of it says so wherever it stands alone, and offers the five notes to choose from.
        await page.locator('.levels [data-level="3"]').click();
        await expect(page).toHaveURL(/#pitch\/perception\/hands\/pentatonic\/3$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aural perception · Level 3, pentatonic');
        await expect(page).toHaveTitle('Aural perception, Level 3, pentatonic — See Song');
        expect((await round(page))!.choices).toEqual(['do', 're', 'mi', 'sol', 'la']);
        // Stop goes back to the pentatonic levels, not to the whole scale's.
        await page.getByRole('link', { name: 'Stop' }).click();
        await expect(page).toHaveURL(/#pitch\/perception\/hands\/pentatonic$/);
        // A level the two scales share is the one level: named plainly, with the whole scale's own cards.
        await page.locator('.levels [data-level="1"]').click();
        await expect(page).toHaveURL(/#pitch\/perception\/hands\/pentatonic\/1$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aural perception · Level 1');
        expect((await round(page))!.choices).toEqual(['do', 'sol', 'do-high']);

        // The scale is kept, for Pitch and Notation alike: another activity, and the other area, open on it.
        await open(page, '#pitch');
        await page.locator('.kinds [data-kind="dictation"]').click();
        await expect(page).toHaveURL(/#pitch\/dictation\/bells\/pentatonic$/);
        await expect(page.locator('.levels .level .word')).toHaveText(['Level 1', 'Level 2, pentatonic', 'Level 3, pentatonic']);
        await open(page, '#notation');
        await page.locator('.kinds [data-kind="reading"]').click();
        await expect(page).toHaveURL(/#notation\/reading\/pitches\/pentatonic$/);
        await expect(page.locator('.looks'), 'one look: only the scale to choose').toHaveCount(0);
        await expect(page.getByRole('radiogroup', { name: 'Scale' }).getByRole('radio', { name: 'Pentatonic' })).toHaveAttribute('aria-checked', 'true');
        await expect(page.locator('.levels .level .desc')).toHaveText(levelsOf('notation', 'reading', 'pitches', 'pentatonic').map((l) => l.about));
        await page.locator('.levels [data-level="4"]').click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Read the note · Level 4, pentatonic');
        expect((await round(page))!.choices, 'C, D, E, G, A and high C: no F and no B').toEqual(['c4', 'd4', 'e4', 'g4', 'a4', 'c5']);

        // An address that names no scale is the whole scale's, as every kept link is. It is then the scale kept.
        await enter(page, 'pitch', 'perception', 'bells', 3);
        await expect(page).toHaveURL(/#pitch\/perception\/bells\/3$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aural perception · Level 3');
        expect((await round(page))!.choices).toEqual(['do', 're', 'mi', 'fa', 'sol']);
        await open(page, '#pitch');
        await page.locator('.kinds [data-kind="dictation"]').click();
        await expect(page).toHaveURL(/#pitch\/dictation\/bells$/);

        // Rhythm has no notes, so no scale to choose; the word in its address is a level it cannot use.
        await open(page, '#rhythm/tap/syllables');
        await expect(page.getByRole('radiogroup', { name: 'Scale' })).toHaveCount(0);
        await expect(page.getByRole('radiogroup', { name: 'Cards' })).toHaveCount(1);
        await open(page, '#rhythm/tap/syllables/pentatonic/2');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tap the rhythm');
        await expect(page.locator('.levels .level')).toHaveCount(levelsOf('rhythm', 'tap', 'syllables').length);
    });

    test('a pentatonic level played to its end: its best score is its own, the next level is the pentatonic one, and a level the scales share keeps one best', async ({ page }) => {
        // Bests kept before: the whole scale's level 3, and level 1, which the two scales share.
        await open(page, '#pitch');
        await page.evaluate(() => {
            localStorage.setItem('seesong.exercise.best.pitch.perception.bells.3', '111');
            localStorage.setItem('seesong.exercise.best.pitch.perception.bells.1', '333');
        });
        await open(page, '#pitch/perception/bells/pentatonic');
        await expect(page.locator('.levels [data-level="1"] .best'), 'the shared level\'s one best').toHaveText('Best: 333');
        await expect(page.locator('.levels [data-level="3"] .best'), 'not the whole scale\'s level 3').toHaveText('');

        await page.locator('.levels [data-level="3"]').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
        await page.locator('button.play').click();
        for (let i = 0; i < 8; i++) {
            await expect.poll(async () => (await round(page))?.index).toBe(i);
            const r = await heardAll(page);
            expect(r.choices, `round ${i + 1}`).toEqual(['do', 're', 'mi', 'sol', 'la']);
            await choice(page, r.sequence[1]).click();
            await expect(page.locator('.status')).toHaveText(/^Yes!/);
            if (i < 7) await page.locator('button.next').click();
        }
        const final = (await round(page))!.points;
        await page.locator('button.next').click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Well done!');
        await expect(page.locator('.lead')).toHaveText('8 of 8 right · a new best!');
        expect(await page.evaluate(() => [localStorage.getItem('seesong.exercise.best.pitch.perception.bells.3.pentatonic'), localStorage.getItem('seesong.exercise.best.pitch.perception.bells.3')]))
            .toEqual([String(final), '111']);
        // Every way on from the score stays on the pentatonic scale: the levels, the way back, and the next level.
        await expect(page.getByRole('link', { name: 'Choose a level' })).toHaveAttribute('href', '#pitch/perception/bells/pentatonic');
        await expect(page.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '#pitch/perception/bells/pentatonic');
        await expect(page.getByRole('button', { name: 'Try Level 4, pentatonic' })).toBeFocused();
        await page.getByRole('button', { name: 'Try Level 4, pentatonic' }).click();
        await expect(page).toHaveURL(/#pitch\/perception\/bells\/pentatonic\/4$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aural perception · Level 4, pentatonic');
        await expect.poll(async () => (await round(page))?.choices).toEqual(['do', 're', 'mi', 'sol', 'la', 'do-high']);
        // Back among the levels: the level's best is on the pentatonic scale's level 3, and the whole scale's is its own.
        await page.getByRole('link', { name: 'Stop' }).click();
        await expect(page).toHaveURL(/#pitch\/perception\/bells\/pentatonic$/);
        await expect(page.locator('.levels [data-level="3"] .best')).toHaveText(`Best: ${final}`);
        await expect(page.locator('.levels [data-level="4"] .best')).toHaveText('');
        await page.getByRole('radio', { name: 'Whole scale' }).click();
        await expect(page).toHaveURL(/#pitch\/perception\/bells$/);
        await expect(page.locator('.levels [data-level="3"] .best'), 'the whole scale\'s level 3 keeps its own').toHaveText('Best: 111');
        await expect(page.locator('.levels [data-level="1"] .best')).toHaveText('Best: 333');
    });

    test('aural perception: the first card appears as it sounds; right scores by speed, a replay makes it prompted, wrong shows and plays the right card; the score says which', async ({ page }) => {
        await enter(page, 'pitch', 'perception', 'bells', 2);
        await expect(page.locator('.slot.given.waiting')).toHaveCount(1);
        await expect(page.locator('.slot img')).toHaveCount(0);
        await expect(page.locator('.speed')).not.toHaveClass(/\bon\b/);
        await expect(page.locator('.status')).toHaveText('Press Play to listen.');

        // A card pressed before the sound plays the sound, and counts for nothing.
        let r = (await round(page))!;
        await choice(page, r.sequence[1]).click();
        await expect(page.locator('.slot.given img')).toHaveCount(1, { timeout: 5_000 });      // shown as it sounds
        r = await heardAll(page);
        expect(r.points).toBe(0);
        await expect(page.locator('.slot').nth(1)).toHaveAttribute('aria-label', 'To find');
        await expect(page.locator('.speed')).toHaveClass(/\bon\b/);
        // Right, quickly: close to full marks.
        await choice(page, r.sequence[1]).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        r = (await round(page))!;
        expect(r.points).toBeGreaterThanOrEqual(80);
        await expect(page.locator('.slot').nth(1)).toHaveClass(/\bright\b/);
        await expect(page.locator('.choice').first()).toBeDisabled();
        await expect(page.locator('button.next')).toBeFocused();
        await expect(page.locator('button.again')).toBeVisible();

        // Wrong: nothing scored, the right card shown, and played again with it.
        const before = r.points;
        await page.locator('button.next').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 2 of 8');
        r = await heardAll(page);                                                              // Next plays the sound itself
        const wrong = r.choices.find((id) => id !== r.sequence[1])!;
        await choice(page, wrong).click();
        await expect(page.locator('.status')).toHaveText(/^Not yet: it was /);
        expect((await round(page))!.points).toBe(before);
        await expect(page.locator('.slot').nth(1)).toHaveClass(/\bwrong\b/);
        await expect(page.locator('.slot').nth(1).locator('img:not(.yours)')).toHaveAttribute('src', new RegExp(`/${r.sequence[1]}[.-]`));
        await expect(page.locator('.slot').nth(1).locator('img.yours'), 'and the pupil\'s card, see-through at its own step').toHaveAttribute('src', new RegExp(`/${wrong}[.-]`));
        await expect(page.locator('.status')).toContainText('Listen to how it goes.', { timeout: 5_000 });

        // Heard again before answering: right, but prompted.
        await page.locator('button.next').click();
        r = await heardAll(page);
        await page.locator('button.play').click();
        await expect.poll(async () => (await round(page))!.replays).toBe(1);
        await choice(page, r.sequence[1]).click();
        await expect(page.locator('.status')).toHaveText(/^Yes!/);

        for (let i = 3; i < 8; i++) {
            await page.locator('button.next').click();
            await expect.poll(async () => (await round(page))?.index).toBe(i);
            r = await heardAll(page);
            await choice(page, r.sequence[1]).click();
        }
        const final = (await round(page))!.points;
        await page.locator('button.next').click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Well done!');
        await expect(page.locator('.big')).toHaveText(String(final));
        await expect(page.locator('.lead')).toHaveText('7 of 8 right · a new best!');
        await expect(page.locator('.counts dd[data-outcome="independent"]')).toHaveText('6');
        await expect(page.locator('.counts dd[data-outcome="prompted"]')).toHaveText('1');
        await expect(page.locator('.counts dd[data-outcome="not-yet"]')).toHaveText('1');
        expect(await page.locator('.results li').evaluateAll((ls) => ls.map((l) => l.className))).toEqual(['independent', 'not-yet', 'prompted', 'independent', 'independent', 'independent', 'independent', 'independent']);
        await expect(page.locator('.results li').nth(2)).toHaveAttribute('aria-label', 'Round 3: right after hearing it again');
        await expect(page.getByRole('button', { name: 'Try Level 3' })).toBeFocused();
        await page.getByRole('link', { name: 'Choose a level' }).click();
        await expect(page.locator('.levels [data-level="2"] .best')).toHaveText(`Best: ${final}`);
    });

    test('dictation: a card cannot be answered before it is heard; each card lights as it sounds; Undo takes one back', async ({ page }) => {
        await enter(page, 'rhythm', 'dictation', 'characters', 2);
        await expect(page.locator('.beats li')).toHaveCount(4);                                // the count-in
        await page.locator('button.play').click();
        let r = (await round(page))!;
        await choice(page, r.choices[0]).click();                                             // during the count-in
        await expect(page.locator('.status')).toHaveText('Listen to that card first.');
        await expect(page.locator('.slot').nth(1)).toHaveAttribute('aria-label', 'To find');
        await expect(page.locator('.slot.lit')).toHaveCount(1, { timeout: 10_000 });          // a card lights as it sounds
        r = await heardAll(page);
        const wrong = r.choices.find((id) => id !== r.sequence[1])!;
        await choice(page, wrong).click();
        await page.locator('button.undo').click();
        await expect(page.locator('.slot').nth(1)).toHaveAttribute('aria-label', 'To find');
        for (const id of r.sequence.slice(1)) await choice(page, id).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        await expect(page.locator('.slot.right')).toHaveCount(3);
    });

    test('read the note: the note appears on the stave when asked, with no pitch written, and the clock starts then; the answer is its pitch', async ({ page }) => {
        await enter(page, 'notation', 'reading', 'pitches', 4);
        await expect(page.locator('button.play')).toHaveText('Show me');
        await expect(page.locator('.slot.given img')).toHaveCount(0);
        await page.locator('button.play').click();
        await expect(page.locator('.slot.given img')).toHaveCount(1);
        const r = (await round(page))!;
        expect(r.clock).toBe(true);
        const noPitch = await page.evaluate((note) => (window as any).__seesongTest.exercises.staveCard(note, false), r.sequence[0]);
        await expect(page.locator('.slot.given img')).toHaveAttribute('src', noPitch);
        await expect(page.locator('.status')).toHaveText('Which pitch is it?');
        // The answers are the pitches (a note on the stave is a fixed pitch; do moves with the key), drawn by the app.
        expect(await page.locator('.choice').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'High C']);
        const pitch = await page.evaluate((note) => (window as any).__seesongTest.exercises.pitchCard(note), r.sequence[1]);
        await expect(choice(page, r.sequence[1]).locator('img')).toHaveAttribute('src', pitch);
        const [low, high] = await page.evaluate(() => ['c4', 'c5'].map((n) => (window as any).__seesongTest.exercises.pitchCard(n) as string));
        expect(high, 'the C above middle C is drawn as its own card ("high" over its C)').not.toBe(low);
        await choice(page, r.sequence[1]).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        await page.locator('button.next').click();
        await expect(page.locator('.slot.given img')).toHaveCount(1);                         // the next note is shown at once
    });

    test('read the note: a kept link to it in the bells opens it in pitches; Notation never says "letter"', async ({ page }) => {
        await open(page, '#notation/reading/bells/2');
        await expect(page).toHaveURL(/#notation\/reading\/pitches$/);
        await expect(page.locator('.looks')).toHaveCount(0);                                   // one look: nothing to choose
        await expect(page.locator('.levels .level .desc').first()).toHaveText('C (below the stave), G (the second line) or high C (the third space)');
        // C, D, E … are called pitches, never letters: on every Notation screen, a round and the settings included.
        const said = async () => page.evaluate(() => document.body.innerText);
        expect(await said(), 'the levels').not.toMatch(/\bletters?\b/i);
        await open(page, '#notation');
        expect(await said(), 'the activities').not.toMatch(/\bletters?\b/i);
        await page.getByRole('button', { name: 'Teaching settings' }).click();          // offered beside the activities, not in a round
        await page.locator('dialog details.group').evaluateAll((ds) => ds.forEach((d) => d.setAttribute('open', '')));
        expect(await said(), 'the settings').not.toMatch(/\bletters?\b/i);
        await enter(page, 'notation', 'reading', 'pitches', 4);
        await page.locator('button.play').click();
        await expect(page.locator('.status')).toHaveText('Which pitch is it?');
        expect(await said(), 'a round').not.toMatch(/\bletters?\b/i);
    });

    test('read the note: a double click shows the note once; it is not a second hearing, and not an answer', async ({ page }) => {
        await enter(page, 'notation', 'reading', 'pitches', 1);
        await page.locator('button.play').dblclick();
        await expect(page.locator('.slot.given img')).toHaveCount(1);
        expect((await round(page))!.replays, 'the second click of a double click is not "Hear it"').toBe(0);
        // The next round shows its note at once; a double click on a card before that, in a fresh level, only shows it.
        await enter(page, 'notation', 'reading', 'pitches', 1, 7);
        const r = (await round(page))!;
        await choice(page, r.sequence[1]).dblclick();
        await expect(page.locator('.slot.given img')).toHaveCount(1);
        expect((await round(page))!.answered, 'the second click of a double click is not an answer').toBe(false);
        await page.waitForTimeout(450);
        await choice(page, r.sequence[1]).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
    });

    test('the speed bar shows what a card would score: in a dictation, by the time for each card, as the score counts it', async ({ page }) => {
        await enter(page, 'rhythm', 'dictation', 'characters', 1);
        await page.locator('button.play').click();
        await heardAll(page);
        await page.waitForTimeout(2600);                    // about 1 s a card of the three to find: still full marks
        const width = await page.locator('.speed .fill').evaluate((el) => el.getBoundingClientRect().width / el.parentElement!.getBoundingClientRect().width);
        expect(width).toBeGreaterThan(0.9);
    });

    test('Pitch is heard in a new key each round (do moves, the steps stay), or kept in the key the teacher picks; Notation at its written pitches', async ({ page }) => {
        await enter(page, 'pitch', 'perception', 'bells', 1);
        const r = (await round(page))!;
        expect(r.tonic, 'the round\'s key, from the seed').toBe(keysOf(8, 42)[0]);
        const heard = await firstPitch(page);
        expect(Math.abs(heard / pitchOfCard(r.sequence[0], r.tonic) - 1), `${r.sequence[0]} in key ${r.tonic}: ${heard.toFixed(1)} Hz`).toBeLessThan(0.01);

        // The teacher keeps one key: C at first, then D, chosen in the list, which counts only while the key stays.
        await page.getByRole('link', { name: 'Stop' }).click();
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const settings = page.getByRole('dialog', { name: 'Teaching settings' });
        const changeKey = settings.getByRole('checkbox', { name: 'Pitch: a new key each round (do moves; the steps between notes stay)' });
        const kept = settings.getByRole('combobox', { name: 'Pitch, when the key stays the same: every round in' });
        await expect(changeKey).toBeChecked();
        await expect(kept).toBeDisabled();
        await expect(kept).toHaveValue('60');
        expect(await kept.locator('option').allTextContents()).toEqual(['B flat', 'B', 'C', 'D flat', 'D', 'E flat', 'E', 'F']);
        await changeKey.uncheck();
        await expect(kept).toBeEnabled();
        await settings.getByRole('button', { name: 'Done' }).click();
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
        const inC = (await round(page))!;
        expect(inC.tonic, 'every round in C').toBe(60);
        expect(Math.abs((await firstPitch(page)) / pitchOfCard(inC.sequence[0]) - 1), 'in C').toBeLessThan(0.01);

        await page.getByRole('link', { name: 'Stop' }).click();
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        await kept.selectOption({ label: 'D' });
        await settings.getByRole('button', { name: 'Done' }).click();
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
        const inD = (await round(page))!;
        expect(inD.tonic, 'every round in D').toBe(62);
        expect(Math.abs((await firstPitch(page)) / pitchOfCard(inD.sequence[0], 62) - 1), `${inD.sequence[0]} in D`).toBeLessThan(0.01);
        expect(await page.evaluate(() => (window as any).__seesongTest.exercises.settings()), 'kept on the device').toMatchObject({ changeKey: false, key: 62 });

        // Notation is fixed pitch: heard at the pitches written, whatever key Pitch is in.
        for (const record of [{ changeKey: true }, { changeKey: false, key: 65 }]) {
            await keep(page, record);
            await enter(page, 'notation', 'dictation', 'stave', 1);
            const stave = (await round(page))!;
            expect(stave.tonic, JSON.stringify(record)).toBeUndefined();
            expect(isStaveNote(stave.sequence[0]), stave.sequence[0]).toBe(true);
            expect(Math.abs((await firstPitch(page)) / frequencyOfMidi(MIDI[stave.sequence[0] as StaveNote]) - 1), `${stave.sequence[0]} as written`).toBeLessThan(0.01);
        }
    });

    test('every card to choose has a name of its own, the high do too; a button that goes hands the focus to the cards', async ({ page }) => {
        await keep(page, { hearAgain: false });
        await enter(page, 'pitch', 'perception', 'bells', 4);
        const names = await page.locator('.choice').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
        expect(new Set(names).size, `${names}`).toBe(names.length);
        await expect(choice(page, 'do-high')).toHaveAttribute('aria-label', 'High do');
        await page.locator('button.play').focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('button.play')).toBeHidden();
        await expect(page.locator('.choice').first()).toBeFocused();
    });

    test('write the tune: built with the stave cards, each with its pitch and black, even where an old record chose the bells\' colours', async ({ page }) => {
        const drawn = (note: string) => page.evaluate((n) => (window as any).__seesongTest.exercises.staveCard(n, true) as string, note);
        await enter(page, 'notation', 'dictation', 'stave', 1);
        await page.locator('button.play').click();
        const r = await heardAll(page);
        await expect(choice(page, r.choices[0]).locator('img')).toHaveAttribute('src', await drawn(r.choices[0]));
        await expect(choice(page, 'c4')).toHaveAttribute('aria-label', 'C on the stave');
        for (const id of r.sequence.slice(1)) await choice(page, id).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        // A record kept while the stave could be coloured, with do on C, still says so. It is not read: a bell's colour is
        // a scale point, and do is scale point 1 wherever the key puts it, so the notes on the stave stay black.
        await keep(page, { staveColour: true, light: false });
        await enter(page, 'notation', 'dictation', 'stave', 1);
        await expect(choice(page, 'g4').locator('img')).toHaveAttribute('src', await drawn('g4'));
        const kept = await page.evaluate(() => (window as any).__seesongTest.exercises.settings());
        expect(kept, 'the rest of the record is kept').toMatchObject({ light: false });
        expect(kept).not.toHaveProperty('staveColour');
    });

    test('write the tune, answered wrongly: each right note with the pupil\'s drawn over it, see-through, so both shapes are seen', async ({ page }) => {
        await enter(page, 'notation', 'dictation', 'stave', 1);
        await page.locator('button.play').click();
        const r = await heardAll(page);
        // Every note after the first a wrong one.
        const chosen = r.sequence.map((id, i) => (i === 0 ? id : r.choices.find((c) => c !== id)!));
        for (const id of chosen.slice(1)) await choice(page, id).click();
        await expect(page.locator('.status')).toContainText('The right notes are shown, with yours over them.');
        const slots = page.locator('.slot');
        for (let i = 1; i < r.sequence.length; i++) {
            const want = await page.evaluate(([a, b]) => (window as any).__seesongTest.exercises.answerCard(a, b, true) as string, [r.sequence[i], chosen[i]] as const);
            await expect(slots.nth(i).locator('img'), `note ${i + 1}: the right one with yours over it`).toHaveAttribute('src', want);
            await expect(slots.nth(i)).toHaveClass(/\bwrong\b/);
            await expect(slots.nth(i)).toHaveAttribute('aria-label', `${PITCH_NAME[r.sequence[i] as StaveNote]}; you chose ${PITCH_NAME[chosen[i] as StaveNote]}`);
        }
        // Played again with the right cards lit, the pupil's notes stay.
        await expect(page.locator('.status')).toContainText('Listen to how it goes.', { timeout: 5_000 });
        await expect(slots.nth(1)).toHaveClass(/\blit\b/, { timeout: 10_000 });
        await expect(page.locator('.slot.lit')).toHaveCount(0, { timeout: 15_000 });
        for (let i = 1; i < r.sequence.length; i++) {
            const want = await page.evaluate(([a, b]) => (window as any).__seesongTest.exercises.answerCard(a, b, true) as string, [r.sequence[i], chosen[i]] as const);
            await expect(slots.nth(i).locator('img'), `note ${i + 1} after the replay`).toHaveAttribute('src', want);
            await expect(slots.nth(i)).toHaveAttribute('aria-label', `${PITCH_NAME[r.sequence[i] as StaveNote]}; you chose ${PITCH_NAME[chosen[i] as StaveNote]}`);
        }
        // The first note was given: shown as it is, nothing over it.
        expect(await slots.nth(0).locator('img').getAttribute('src')).toBe(await page.evaluate((a) => (window as any).__seesongTest.exercises.answerCard(a, null, true) as string, r.sequence[0]));
    });

    test('the pupil\'s note over the right one: the right note solid, the pupil\'s see-through, the stave showing through it', async ({ page }) => {
        await open(page, '#notation');
        // The right note C (on its ledger line), the pupil's G (on the second line up).
        const src = await page.evaluate(() => (window as any).__seesongTest.exercises.answerCard('c4', 'g4', true) as string);
        const k = 400 / LAYOUT.side;
        const at = (y: number) => [Math.round(LAYOUT.noteX * k), Math.round(y * k)] as const;
        const points = {
            right: at(noteY('c4')),
            yoursOnTheLine: at(noteY('g4')),
            yoursOffTheLine: at(noteY('g4') - 0.28 * LAYOUT.space),
            panel: at(noteY('g4') - 1.5 * LAYOUT.space),
        };
        const light = await page.evaluate(async ([s, pts]) => {
            const im = new Image(); im.src = s; await im.decode();
            const c = document.createElement('canvas'); c.width = c.height = 400;
            const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0);
            const out: Record<string, number> = {};
            // The darkest of the 3 x 3 pixels round each point (a stave line is under 3 px thick here).
            for (const [name, [x, y]] of Object.entries(pts)) {
                const d = ctx.getImageData(x - 1, y - 1, 3, 3).data;
                let min = 255;
                for (let i = 0; i < d.length; i += 4) min = Math.min(min, (d[i] + d[i + 1] + d[i + 2]) / 3);
                out[name] = min;
            }
            return out;
        }, [src, points] as const);
        expect(light.right, 'the right note, solid').toBeLessThan(80);
        expect(light.panel, 'the white panel').toBeGreaterThan(235);
        expect(light.yoursOffTheLine, 'the pupil\'s note: grey, not black, not white').toBeGreaterThan(110);
        expect(light.yoursOffTheLine).toBeLessThan(225);
        expect(light.yoursOnTheLine, 'the stave line shows through the pupil\'s note').toBeLessThan(light.yoursOffTheLine - 50);
    });

    test('write the tune, answered rightly: the notes alone; hear and find, answered wrongly: the right note with the pupil\'s over it', async ({ page }) => {
        await enter(page, 'notation', 'dictation', 'stave', 1);
        await page.locator('button.play').click();
        let r = await heardAll(page);
        for (const id of r.sequence.slice(1)) await choice(page, id).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        for (let i = 1; i < r.sequence.length; i++) {
            const alone = await page.evaluate((a) => (window as any).__seesongTest.exercises.answerCard(a, null, true) as string, r.sequence[i]);
            await expect(page.locator('.slot').nth(i).locator('img')).toHaveAttribute('src', alone);
        }

        await enter(page, 'notation', 'perception', 'stave', 1);
        await page.locator('button.play').click();
        r = await heardAll(page);
        const wrong = r.choices.find((id) => id !== r.sequence[1])!;
        await choice(page, wrong).click();
        await expect(page.locator('.status')).toHaveText(new RegExp(`^Not yet: it was .*; yours is shown over it\\.`));
        const want = await page.evaluate(([a, b]) => (window as any).__seesongTest.exercises.answerCard(a, b, true) as string, [r.sequence[1], wrong] as const);
        await expect(page.locator('.slot').nth(1).locator('img')).toHaveAttribute('src', want);
    });

    test('Pitch: each card stands on a staircase at its step from do; a slot still to find waits at the foot, so the shape is never given away', async ({ page }) => {
        await enter(page, 'pitch', 'dictation', 'bells', 3);
        await page.locator('button.play').click();
        const r = await heardAll(page);
        const { low, unit, rises } = await stairsOf(page, r);
        let m = await rises();
        expect(m[0], 'the given card at its step').toBeCloseTo((stepOf(r.sequence[0]) - low) * unit, 0);
        for (const [i, x] of m.slice(1).entries()) expect(x, `slot ${i + 2}, still to find, waits at the foot`).toBe(0);
        // Each card placed stands at its own step: the pupil builds the shape as they answer.
        const picks = r.sequence.slice(1).map((id) => r.choices.find((c) => c !== id && c !== 'do')!);
        for (const [i, id] of picks.slice(0, -1).entries()) {
            await choice(page, id).click();
            await expect.poll(async () => (await rises())[i + 1], { message: `${id} at its step` }).toBeCloseTo((stepOf(id) - low) * unit, 0);
        }
        m = await rises();
        expect(m[m.length - 1], 'the last slot still at the foot').toBe(0);
        // Undo takes the last card back, and its slot back to the foot.
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect.poll(async () => (await rises())[picks.length - 1]).toBe(0);
    });

    test('Pitch, answered wrongly: the right cards at their steps, and the pupil\'s see-through at theirs, so both shapes show; the further off, the fainter, grey beyond two steps; kept through the replay', async ({ page }) => {
        await enter(page, 'pitch', 'dictation', 'bells', 3);
        await page.locator('button.play').click();
        const r = await heardAll(page);
        const { low, unit, rises } = await stairsOf(page, r);
        // The first card a step off (above the right one where it can be), the next two steps off (below it where it can
        // be), the next as far off as the cards go, the last right.
        const off = (a: string, b: string) => Math.abs(stepOf(a) - stepOf(b));
        const picks = r.sequence.slice(1).map((id, k) => (k === 0 ? [...r.choices].reverse().find((c) => off(c, id) === 1)!
            : k === 1 ? r.choices.find((c) => off(c, id) === 2)!
            : k === 2 ? r.choices.reduce((a, c) => (off(c, id) > off(a, id) ? c : a))
            : id));
        // What these rounds must hold for the checks to mean anything: a card above the right one and one below it (the
        // label says which way, and the shade goes by the distance either way), and one more than three steps off (three
        // or more shade alike).
        expect(stepOf(picks[0]), 'the near card above the right one').toBeGreaterThan(stepOf(r.sequence[1]));
        expect(stepOf(picks[1]), 'the next below it').toBeLessThan(stepOf(r.sequence[2]));
        expect(off(picks[2], r.sequence[3]), 'the far card more than three steps off').toBeGreaterThan(3);
        for (const id of picks) await choice(page, id).click();
        await expect(page.locator('.status')).toContainText('The right notes are shown, with yours over them.');
        const check = async (when: string) => {
            const looks: { opacity: number; colour: number }[] = [];
            for (const [k, right] of r.sequence.slice(1).entries()) {
                const i = k + 1, yours = picks[k], slot = page.locator('.slot').nth(i);
                await expect.poll(async () => (await rises())[i], { message: `${when}: slot ${i + 1} at the right card's step` }).toBeCloseTo((stepOf(right) - low) * unit, 0);
                await expect(slot.locator('img:not(.yours)')).toHaveAttribute('src', new RegExp(`/${right}[.-]`));
                expect(await slot.locator('img:not(.yours)').evaluate((g) => ({ opacity: getComputedStyle(g).opacity, filter: getComputedStyle(g).filter })),
                    `${when}: the right card in full`).toEqual({ opacity: '1', filter: 'none' });
                if (yours === right) {
                    await expect(slot.locator('img.yours'), `${when}: no see-through card where it was right`).toHaveCount(0);
                    await expect(slot).toHaveAttribute('aria-label', /, as you chose$/);
                    continue;
                }
                const ghost = slot.locator('img.yours');
                await expect(ghost).toHaveAttribute('src', new RegExp(`/${yours}[.-]`));
                const { opacity, shift, filter } = await ghost.evaluate((g) => {
                    const s = getComputedStyle(g);
                    return { opacity: Number(s.opacity), shift: -new DOMMatrixReadOnly(s.transform).f, filter: s.filter };
                });
                const steps = stepOf(yours) - stepOf(right);
                expect(shift, `${when}: the pupil's card at its own step`).toBeCloseTo(steps * unit, 0);
                looks.push({ opacity, colour: colourOf(filter) });
                const away = `${Math.abs(steps)} ${Math.abs(steps) === 1 ? 'step' : 'steps'} ${steps > 0 ? 'higher' : 'lower'}`;
                await expect(slot, `${when}: the label says the card chosen, and how far off it is`).toHaveAttribute('aria-label', new RegExp(`; you chose [^;,]*\\b${yours.split('-')[0]}, ${away}$`, 'i'));
            }
            // The further off, the fainter: a step off, see-through in its colours a little muted, the right card showing
            // through it; two steps off, fainter and paler; more than two, fainter still and grey, but still seen.
            const [near, two, far] = looks;
            expect(near.opacity, `${when}: a step off, see-through`).toBeLessThan(0.5);
            expect(near.colour, `${when}: a step off, in its colours, a little muted`).toBeGreaterThan(0.4);
            expect(near.colour).toBeLessThan(1);
            expect(two.opacity, `${when}: two steps off, fainter`).toBeLessThan(near.opacity);
            expect(two.colour, `${when}: two steps off, paler`).toBeLessThan(near.colour);
            expect(two.colour, `${when}: two steps off, not yet grey`).toBeGreaterThan(0);
            expect(far.opacity, `${when}: more than two steps off, fainter still`).toBeLessThan(two.opacity);
            expect(far.opacity, `${when}: but still seen`).toBeGreaterThanOrEqual(0.2);
            expect(far.colour, `${when}: more than two steps off, grey`).toBe(0);
        };
        await check('answered');
        await expect(page.locator('.status')).toContainText('Listen to how it goes.', { timeout: 5_000 });
        await expect(page.locator('.slot.lit')).toHaveCount(1, { timeout: 10_000 });
        await expect(page.locator('.slot.lit')).toHaveCount(0, { timeout: 20_000 });
        await check('after the replay');
    });

    test('Pitch with the hand signs: the same staircase; answered rightly, the cards alone', async ({ page }) => {
        await enter(page, 'pitch', 'dictation', 'hands', 2);
        await page.locator('button.play').click();
        const r = await heardAll(page);
        const { low, unit, rises } = await stairsOf(page, r);
        await expect(page.locator('.slots.stairs')).toHaveCount(1);
        for (const id of r.sequence.slice(1)) await choice(page, id).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        // A placed card glides to its step (a quarter of a second): wait for each to settle.
        for (const [i, id] of r.sequence.entries()) await expect.poll(async () => (await rises())[i], { message: `${id} at its step` }).toBeCloseTo((stepOf(id) - low) * unit, 0);
        await expect(page.locator('.slot img.yours')).toHaveCount(0);
    });

    test('teaching settings are separate switches, kept on the device: no speed score, no lights, no hearing again, no words, reduce animation', async ({ page }) => {
        await open(page, '#pitch');
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('checkbox', { name: /colou?r/i }), 'nothing colours the stave notes: do is not C').toHaveCount(0);
        for (const name of ['Quicker answers score more (shows a speed bar)', 'Light each card as it sounds', 'Offer "Hear it again" before answering', 'Show the words on the hand signs and the pitches under the stave notes'])
            await dialog.getByRole('checkbox', { name }).uncheck();
        await dialog.getByRole('checkbox', { name: 'Reduce animation: nothing grows or slides (on this device, in See Song too)' }).check();
        await dialog.getByRole('radio', { name: 'Slow' }).check();
        await dialog.getByRole('button', { name: 'Done' }).click();
        await expect(dialog).toBeHidden();
        expect(await page.evaluate(() => document.documentElement.hasAttribute('data-calm'))).toBe(true);
        // Reduce animation is this device's setting, shared with See Song, not a part of the teaching settings' record.
        expect(await page.evaluate(() => [localStorage.getItem('seesong.reduceAnimation'), JSON.parse(localStorage.getItem('seesong.exercise.settings')!).calm])).toEqual(['on', undefined]);

        // Kept through a reload.
        await enter(page, 'pitch', 'perception', 'hands', 1);
        expect(await page.evaluate(() => (window as any).__seesongTest.exercises.settings())).toMatchObject({ bySpeed: false, light: false, hearAgain: false, words: false, calm: true, tempo: 60 });
        await expect(page.locator('.speed')).toHaveCount(0);
        await expect(choice(page, 'do').locator('img')).toHaveAttribute('src', /hand-do-bare/);
        await page.locator('button.play').click();
        await expect(page.locator('button.play')).toBeHidden();                                // no hearing it again
        const r = await heardAll(page);
        await expect(page.locator('.slot.lit')).toHaveCount(0);
        await page.waitForTimeout(2200);                                                       // slow, and still 100: not by speed
        await choice(page, r.sequence[1]).click();
        await expect(page.locator('.status')).toHaveText('Yes! +100');
    });

    test('the stave cards and pitch cards drawn on the page are the committed card files', async ({ page }) => {
        await open(page, '#notation');
        for (const [note, words, file] of [
            ['g4', true, 'staff-g4.jpg'], ['c5', true, 'staff-c5.jpg'], ['c4', false, 'staff-c4-bare.jpg'],
            // a pitch card: the same drawing the activities answer with
            ['c5', null, 'pitch-c5.jpg'], ['f4', null, 'pitch-f4.jpg'],
        ] as const) {
            const drawn = await page.evaluate(([n, w]) => (w === null ? (window as any).__seesongTest.exercises.pitchCard(n) : (window as any).__seesongTest.exercises.staveCard(n, w)), [note, words] as const);
            const saved = `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, 'src/teach/cards', file)).toString('base64')}`;
            const diff = await page.evaluate(async ([a, b]) => {
                const load = async (src: string) => {
                    const im = new Image(); im.src = src; await im.decode();
                    const c = document.createElement('canvas'); c.width = c.height = 400;
                    const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0, 400, 400);
                    return ctx.getImageData(0, 0, 400, 400).data;
                };
                const [pa, pb] = await Promise.all([load(a), load(b)]);
                let sum = 0;
                for (let i = 0; i < pa.length; i += 4) for (let k = 0; k < 3; k++) sum += Math.abs(pa[i + k] - pb[i + k]);
                // The worst 16 px square too: a small part drawn in another place hardly moves the mean of the whole card.
                let worst = 0;
                for (let by = 0; by < 400; by += 16) for (let bx = 0; bx < 400; bx += 16) {
                    let s = 0;
                    for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) for (let k = 0; k < 3; k++) { const i = (y * 400 + x) * 4 + k; s += Math.abs(pa[i] - pb[i]); }
                    worst = Math.max(worst, s / (16 * 16 * 3));
                }
                return { mean: sum / (pa.length * 0.75), worst };
            }, [drawn, saved]);
            // JPEG noise leaves the worst square near 15 at most; "high" drawn 10 units (of 1024) higher makes it 74.
            expect(diff.mean, `${file}: mean difference per channel`).toBeLessThan(4);
            expect(diff.worst, `${file}: the worst 16 px square`).toBeLessThan(30);
        }
    });

    for (const size of [{ width: 1280, height: 720 }, { width: 768, height: 1024 }, { width: 390, height: 800 }]) {
        test(`every screen fits without scrolling, ${size.width} x ${size.height}`, async ({ page }) => {
            await page.setViewportSize(size);
            const fits = async (label: string) => {
                const out = await page.evaluate(() => {
                    const w = innerWidth, h = innerHeight;
                    const controls = [...document.querySelectorAll<HTMLElement>('main a, main button, dialog[open] button')].filter((e) => e.checkVisibility());   // not inside a closed drawer, nor hidden
                    return { scrollW: document.documentElement.scrollWidth, w, controls: controls.map((e) => { const b = e.getBoundingClientRect(); return { t: e.textContent?.trim().slice(0, 20) || e.className, right: b.right, bottom: b.bottom }; }).filter((b) => b.right > w + 1 || b.bottom > h + 1) };
                });
                expect(out.scrollW, `${label}: no sideways scroll`).toBeLessThanOrEqual(out.w);
                expect(out.controls, `${label}: every control in view`).toEqual([]);
            };
            for (const area of ['rhythm', 'pitch', 'notation']) { await open(page, `#${area}`); await fits(`${area} activities`); }
            await open(page, '#pitch/perception/bells'); await fits('levels');
            await open(page, '#pitch/perception/bells/pentatonic'); await fits('pentatonic levels');
            await open(page, '#notation/reading/pitches/pentatonic'); await fits('Notation\'s pentatonic levels');
            await page.getByRole('button', { name: 'Teaching settings' }).click(); await fits('settings');
            for (const [area, kind, look, level] of [['pitch', 'perception', 'bells', 4], ['pitch', 'dictation', 'hands', 3], ['rhythm', 'dictation', 'syllables', 3], ['notation', 'reading', 'pitches', 4], ['notation', 'dictation', 'stave', 3],
                ['pitch', 'perception', 'bells/pentatonic', 4], ['pitch', 'dictation', 'hands/pentatonic', 3], ['notation', 'dictation', 'stave/pentatonic', 3]] as const) {
                await enter(page, area, kind, look, level);
                await fits(`${area} ${kind} level ${level}`);
            }
        });
    }
});
