// The ready-made activities (/resources/, an area's Resources card). A round shows its cards in step with the sound:
// the first card appears as it sounds, each card lights as it sounds, and no card can be answered before it is heard.
// A quicker right answer scores more; a wrong one shows the right cards and plays the pattern again with them (a tune
// on the stave keeps the pupil's notes too, see-through over the right ones, so the two shapes are seen together); each
// round is right without help, right after hearing it again, or not yet. The teacher's settings are separate switches.
// The rules and the sounds are tested without a browser in test/unit/exercises.test.ts; this tests the page.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { helpPicture, scalePicture } from '../../src/exercises/level-pictures';
import { ACTIVITIES, keysOf, levelsOf } from '../../src/exercises/model';
import { soundsOf } from '../../src/exercises/rhythm-time';
import { APP_PICTURES, appPicture, type AppPicture } from '../../src/hub/app-pictures';
import { LAYOUT, MIDI, PITCH_NAME, isStaveNote, noteY, type StaveNote } from '../../src/notation/stave';
import { frequencyOf, frequencyOfMidi } from '../../src/music/pitch';
import { CARD_NOTES } from '../../src/teach/resource-sets';
import { BELL_COLOURS } from '../../src/notation/stave-board';
import { SETTINGS_ON, SETTINGS_ON_DEEP } from '../../src/exercises/settings-pictures';
import { contrastRatio, parseColour } from './support/colour';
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
    // The level is open: on its start, with its first round made (four rounds of tapping, eight of anything else).
    await expect(page.locator('.progress .round')).toHaveText(/^Round 1 of [48]$/);
}
/** Wait until the last card of the round has sounded (the clock has started). */
async function heardAll(page: Page): Promise<Round> {
    await expect.poll(async () => (await round(page))?.clock, { timeout: 20_000 }).toBe(true);
    return (await round(page))!;
}
const choice = (page: Page, id: string) => page.locator(`.choice[data-card="${id}"]`);
/**
 * What each button and way back on show is: the app's picture on it, by its name in the app; its word; and its whole
 * name, which a screen reader says. In the order they stand. A picture is named only where it can be seen: 28 px at least
 * and about twice as large as its word is tall, and its outline told from its ground (3 to 1). A name that is more than the
 * word is given only where a pointer resting there is told it too, and a reader is told it once.
 */
async function faces(page: Page): Promise<string[][]> {
    const drawn = Object.fromEntries((Object.keys(APP_PICTURES) as AppPicture[]).map((name) => [name, appPicture(name)]));
    const seen = await page.evaluate((markups) => {
        const holder = document.createElement('template');
        const names = new Map(Object.entries(markups).map(([name, markup]) => { holder.innerHTML = markup; return [holder.content.firstElementChild!.outerHTML, name]; }));
        return [...document.querySelectorAll<HTMLElement>('.back, .actions button, .actions .button')].filter((b) => b.checkVisibility()).map((b) => ({
            word: b.innerText.trim(), letters: parseFloat(getComputedStyle(b).fontSize), name: b.getAttribute('aria-label') ?? '', told: b.title, after: b.getAttribute('aria-description'),
            pictures: [...b.querySelectorAll('svg, img')].map((p) => {
                const { width, height } = p.getBoundingClientRect(), outline = p.querySelector('g');
                return { name: names.get(p.outerHTML) ?? 'not one of the app\'s', shown: p.checkVisibility({ opacityProperty: true, visibilityProperty: true }), width, height, ground: getComputedStyle(p).backgroundColor, ink: outline ? getComputedStyle(outline).stroke : '' };
            }),
        }));
    }, drawn);
    return seen.map(({ word, letters, name, told, after, pictures }) => [
        pictures.map((p) => (!p.shown || p.width < 28 || p.width < 1.4 * letters || p.width > 2.6 * letters || Math.abs(p.width - p.height) > 1 ? `${p.name}, not seen: ${p.width} x ${p.height}`
            : contrastRatio(parseColour(p.ink), parseColour(p.ground)) < 3 ? `${p.name}, ${p.ink} on ${p.ground}` : p.name)).join(' and '),
        word,
        told !== name ? `${name || word}, but "${told}" under the pointer` : name && after !== '' ? `${name}, said twice` : name || word,
    ]);
}
const BACK = ['prev', 'Back', 'Back'], STOP = ['stop', 'Stop', 'Stop'], NEXT = ['next', 'Next', 'Next'];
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
/** What each activity's picture holds on an area's page, by its kind. */
const HOLDS: Record<string, string[]> = { pulse: ['dot', 'dot', 'dot', 'dot', 'tap-mark'], tap: ['card', 'tap-mark'], echo: ['q', 'tap-mark'], perception: ['card', 'q'], reading: ['card', 'q'], dictation: ['card', 'q', 'q'] };
type Thing = { what: string; left: number; top: number; width: number; height: number; font: number; edge: string; corner: number };
/** An area's activities as they are drawn: each one's tile, and each thing in its picture (a card, a place "q", a beat's dot, the pad to tap). */
const picturesOf = (page: Page) => page.locator('.kinds .door').evaluateAll((doors) => doors.map((door) => {
    const tile = door.querySelector('.preview')!;
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
    return {
        kind: door.getAttribute('data-kind')!, tile: box(tile), edge: getComputedStyle(tile).borderTopWidth,
        things: [...tile.children].map((c) => ({ what: c.tagName === 'IMG' ? 'card' : c.className, ...box(c), font: parseFloat(getComputedStyle(c).fontSize), edge: getComputedStyle(c).borderTopWidth, corner: parseFloat(getComputedStyle(c).borderTopLeftRadius) })),
    };
}));
const insideOf = (tile: { left: number; top: number; width: number; height: number }) => (t: Thing) =>
    t.left >= tile.left && t.top >= tile.top && t.left + t.width <= tile.left + tile.width && t.top + t.height <= tile.top + tile.height;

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

    test('an activity\'s picture, wider than a phone: its card and each place to find one are the same square, the question mark sized by its place; beside two places the card is nearly the size it has beside one', async ({ page }) => {
        // The owner, 23 December 2026, of the smallest of these pictures: "ugly". Measured at every size, the fault was
        // not the phone's alone. A place took its question mark's size from the window's height, so it was taller than
        // its card wherever the window was tall for its width (71 x 89 beside a 71 px card on a tablet held upright).
        // And beside two places the card kept its size while the places gave way to oblongs (47 x 64 beside 79).
        test.setTimeout(120_000);
        for (const [width, height] of [[1920, 950], [1280, 720], [1024, 768], [768, 1024]] as const) {
            await page.setViewportSize({ width, height });
            for (const area of ['rhythm', 'pitch', 'notation']) {
                await open(page, `#${area}`);
                const pictures = await picturesOf(page);
                const at = `${area} at ${width} x ${height}`;
                expect(pictures.map((p) => p.things.map((t) => t.what)), `${at}: what each picture holds`).toEqual(pictures.map((p) => HOLDS[p.kind]));
                const beside = pictures.find((p) => p.things.length === 2 && p.things[0].what === 'card')!.things[0].width;
                for (const p of pictures) {
                    const name = `${at}, ${p.kind}`;
                    expect(Math.abs(p.tile.width / p.tile.height - 16 / 9), `${name}: the tile is 16 to 9`).toBeLessThan(0.02);
                    for (const t of p.things) expect(insideOf(p.tile)(t), `${name}: the ${t.what} is inside the tile`).toBe(true);
                    for (let i = 1; i < p.things.length; i++) expect(p.things[i].left, `${name}: in a row, each clear of the one before`).toBeGreaterThan(p.things[i - 1].left + p.things[i - 1].width);
                    const squares = p.things.filter((t) => t.what === 'card' || t.what === 'q');
                    for (const s of squares) expect(Math.abs(s.width - s.height), `${name}: a ${s.what} is a square (${s.width} x ${s.height})`).toBeLessThanOrEqual(0.5);
                    for (const s of squares) expect(s.corner / s.width, `${name}: a ${s.what} keeps a square's corners (${s.corner} px on ${s.width})`).toBeLessThanOrEqual(0.3);
                    if (squares.length) expect(Math.max(...squares.map((s) => s.width)) - Math.min(...squares.map((s) => s.width)), `${name}: the card and each place are one size`).toBeLessThanOrEqual(0.5);
                    for (const q of squares.filter((t) => t.what === 'q')) {
                        expect(q.font / q.height, `${name}: the question mark is sized by its place (${q.font} px in ${q.height})`).toBeGreaterThanOrEqual(0.45);
                        expect(q.font / q.height, `${name}: the question mark is sized by its place (${q.font} px in ${q.height})`).toBeLessThanOrEqual(0.7);
                    }
                    if (squares.length === 3) expect(squares[0].width / beside, `${name}: beside two places the card is nearly the size it has beside one (${squares[0].width} to ${beside})`).toBeGreaterThanOrEqual(0.85);
                    else if (squares.length) expect(Math.abs(squares[0].width - beside), `${name}: one size of card down the page`).toBeLessThanOrEqual(0.5);
                }
            }
        }
    });

    test('an activity\'s picture on a phone: every tile one size, its card 60 px where it was 37; what goes with the card is a column of equal small squares; and the list is in view without scrolling', async ({ page }) => {
        // Before: a 37 px card, whose picture could not be read; a place beside it 37 x 71; tiles 63 or 91 px tall.
        test.setTimeout(120_000);
        const px = (n: number) => Math.round(n * 10) / 10;
        for (const [width, height] of [[320, 640], [360, 640], [390, 800], [412, 915]] as const) {
            await page.setViewportSize({ width, height });
            for (const area of ['rhythm', 'pitch', 'notation']) {
                await open(page, `#${area}`);
                const pictures = await picturesOf(page);
                const at = `${area} at ${width} x ${height}`;
                expect(pictures.map((p) => p.things.map((t) => t.what)), `${at}: what each picture holds`).toEqual(pictures.map((p) => HOLDS[p.kind]));
                expect(pictures.map((p) => [px(p.tile.width), px(p.tile.height)]), `${at}: every tile 112 x 80`).toEqual(pictures.map(() => [112, 80]));
                expect(new Set(pictures.map((p) => px(p.tile.left))).size, `${at}: the tiles in one column`).toBe(1);
                for (const p of pictures) {
                    const name = `${at}, ${p.kind}`;
                    for (const t of p.things) expect(insideOf(p.tile)(t), `${name}: the ${t.what} is inside the tile`).toBe(true);
                    expect([p.edge, ...p.things.filter((t) => t.what === 'q' || t.what === 'tap-mark').map((t) => t.edge)], `${name}: every edge 2 px at this size`).toEqual(Array(1 + p.things.filter((t) => t.what === 'q' || t.what === 'tap-mark').length).fill('2px'));
                    const middle = (ts: Thing[]) => (Math.min(...ts.map((t) => t.top)) + Math.max(...ts.map((t) => t.top + t.height))) / 2;
                    if (p.kind === 'pulse') {
                        expect(p.things.map((t) => [px(t.width), px(t.height)]), `${name}: four beats and the pad`).toEqual([[11, 11], [11, 11], [11, 11], [11, 11], [28, 28]]);
                        for (let i = 1; i < p.things.length; i++) expect(p.things[i].left, `${name}: in a row, each clear of the one before`).toBeGreaterThan(p.things[i - 1].left + p.things[i - 1].width);
                        for (const t of p.things) expect(Math.abs(middle([t]) - (p.tile.top + p.tile.height / 2)), `${name}: on the tile's middle line`).toBeLessThanOrEqual(0.5);
                        continue;
                    }
                    const [first, ...rest] = p.things;
                    expect([px(first.width), px(first.height)], `${name}: the ${first.what} is 60 px, where it was 37`).toEqual([60, 60]);
                    expect(rest.map((t) => [px(t.width), px(t.height)]), `${name}: what goes with it, each a 28 px square`).toEqual(rest.map(() => [28, 28]));
                    for (const s of p.things.filter((t) => t.what === 'card' || t.what === 'q')) expect(s.corner / s.width, `${name}: a ${s.what} keeps a square's corners (${s.corner} px on ${s.width})`).toBeLessThanOrEqual(0.3);
                    expect(new Set(rest.map((t) => px(t.left))).size, `${name}: in one column`).toBe(1);
                    expect(rest[0].left, `${name}: beside the ${first.what} and clear of it`).toBeGreaterThanOrEqual(first.left + first.width + 4);
                    for (let i = 1; i < rest.length; i++) expect(rest[i].top, `${name}: one over the other, apart`).toBeGreaterThanOrEqual(rest[i - 1].top + rest[i - 1].height + 4);
                    expect(Math.abs(middle(rest) - middle([first])), `${name}: the column is level with the ${first.what}'s middle`).toBeLessThanOrEqual(0.5);
                    expect(Math.abs((first.left + rest[0].left + rest[0].width) / 2 - (p.tile.left + p.tile.width / 2)), `${name}: the two together in the tile's middle`).toBeLessThanOrEqual(0.5);
                    expect(Math.abs(middle([first]) - (p.tile.top + p.tile.height / 2)), `${name}: on the tile's middle line`).toBeLessThanOrEqual(0.5);
                    for (const q of p.things.filter((t) => t.what === 'q')) {
                        expect(q.font / q.height, `${name}: the question mark is sized by its place (${q.font} px in ${q.height})`).toBeGreaterThanOrEqual(0.45);
                        expect(q.font / q.height, `${name}: the question mark is sized by its place (${q.font} px in ${q.height})`).toBeLessThanOrEqual(0.7);
                    }
                }
                const [page_, window_] = await page.evaluate(() => [document.documentElement.scrollHeight, innerHeight]);
                expect(page_, `${at}: the list is in view without scrolling`).toBeLessThanOrEqual(window_);
            }
        }
    });

    test('an activity\'s picture in the other looks: with more contrast a tile pointed at stays black and a beat still to sound is a white ring; in forced colours the beats are still there', async ({ page }) => {
        const beats = () => page.locator('.beat-preview .dot').evaluateAll((ds) => ds.map((d) => { const c = getComputedStyle(d); return { ground: c.backgroundColor, ring: `${c.borderTopWidth} ${c.borderTopStyle}`, edge: c.borderTopColor }; }));
        // More contrast. A tile pointed at turned the ordinary look's purple, under a place whose dashes are that look's
        // lilac; and three of the four beats were the page's own dark blue on black.
        await page.emulateMedia({ contrast: 'more' });
        await open(page, '#rhythm');
        const door = page.locator('.kinds .door[data-kind="perception"]');
        const ground = () => door.locator('.preview').evaluate((t) => getComputedStyle(t).backgroundColor);
        expect(await ground(), 'a tile: near black').toBe('rgb(18, 18, 18)');
        await door.hover();
        await expect.poll(ground, { message: 'pointed at: black' }).toBe('rgb(0, 0, 0)');
        const plain = await beats();
        expect(plain.map((b) => b.ring), 'each beat has an edge').toEqual(Array(4).fill('2px solid'));
        expect(plain.slice(1).map((b) => [b.ground, b.edge]), 'a beat still to sound: a white ring').toEqual(Array(3).fill(['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)']));
        expect(plain[0].ground, 'the first beat is filled, in its edge\'s colour').toBe(plain[0].edge);
        expect(contrastRatio(parseColour(plain[0].ground), parseColour('rgb(18, 18, 18)')), 'and stands out from the tile').toBeGreaterThanOrEqual(7);
        // Forced colours. A beat was a ground alone, which this look takes away: the picture was one ring in an empty tile.
        await page.emulateMedia({ contrast: 'no-preference', forcedColors: 'active' });
        await open(page, '#rhythm');
        const forced = await beats();
        expect(forced.map((b) => b.ring), 'each beat is a ring').toEqual(Array(4).fill('2px solid'));
        expect(forced[0].ground, 'the first beat is filled, in its ring\'s colour').toBe(forced[0].edge);
        for (const b of forced.slice(1)) expect(b.ground, 'a beat still to sound is not filled').not.toBe(b.edge);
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
        // The way back (it is "Back" until the level is begun) goes to the pentatonic levels, not to the whole scale's.
        await page.getByRole('link', { name: 'Back' }).click();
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
        await expect(page.getByRole('link', { name: 'All the levels' })).toHaveAttribute('href', '#pitch/perception/bells/pentatonic');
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

    test('aural perception: the first card appears as it sounds; right scores by speed, a replay makes it prompted, wrong shows and plays the right card; the score says which @smoke', async ({ page }) => {
        await enter(page, 'pitch', 'perception', 'bells', 2);
        await expect(page.locator('.slot.given.waiting')).toHaveCount(1);
        await expect(page.locator('.slot img')).toHaveCount(0);
        await expect(page.locator('.speed')).not.toHaveClass(/\bon\b/);
        // The level opens on its start (which has tests of its own): no card is on the page to be pressed before the sound.
        await expect(page.locator('.choices')).toBeHidden();

        // Start: the sound plays, and nothing is scored for hearing it.
        let r = (await round(page))!;
        await page.locator('button.play').click();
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
        await page.getByRole('link', { name: 'All the levels' }).click();
        await expect(page.locator('.levels [data-level="2"] .best')).toHaveText(`Best: ${final}`);
    });

    test('every button of an activity and every way back is the app\'s picture for what it does and one word, and keeps its whole name @smoke', async ({ page }) => {
        // Tapped from its levels to its end: four rounds.
        await open(page, '#rhythm/tap/characters');
        await expect.poll(() => faces(page), { message: 'the levels' }).toEqual([BACK]);
        await page.locator('.levels [data-level="1"]').click();
        await expect.poll(() => faces(page), { message: 'the start' }).toEqual([BACK, ['play', 'Start', 'Start']]);
        await page.locator('button.play').click();
        for (let n = 1; n <= 4; n++) {
            await expect.poll(() => faces(page), { message: `round ${n}, before it is tapped` }).toEqual([STOP]);
            await page.evaluate((taps) => (window as any).__seesongTest.exercises.tap(taps), soundsOf((await round(page))!.sequence).sounds.map((s) => ({ at: s.at, ...(s.held ? { up: s.at + s.length - 0.1 } : {}) })));
            const on = n < 4 ? NEXT : ['flag-end', 'Score', 'See my score'];
            await expect.poll(() => faces(page), { message: `round ${n}, tapped` }).toEqual([STOP, ['restart', 'Again', 'Try again'], on]);
            await page.getByRole('button', { name: on[2], exact: true }).click();
        }
        await expect.poll(() => faces(page), { message: 'the end' }).toEqual([BACK, ['next', 'Level 2', 'Try Level 2'], ['restart', 'Again', 'Play again'], ['prev', 'Levels', 'All the levels']]);
        await page.getByRole('link', { name: 'All the levels' }).click();
        await expect(page).toHaveURL(/#rhythm\/tap\/characters$/);

        // Heard and answered: the same card heard again, and then with the cards.
        await enter(page, 'pitch', 'perception', 'bells', 1);
        await page.locator('button.play').click();
        const r = await heardAll(page);
        await expect.poll(() => faces(page), { message: 'heard' }).toEqual([STOP, ['speaker', 'Again', 'Hear it again']]);
        await choice(page, r.sequence[1]).click();
        await expect.poll(() => faces(page), { message: 'answered' }).toEqual([STOP, ['speaker', 'Again', 'Hear it again with the cards'], NEXT]);

        // A tune written down: a card put in can be taken back.
        await enter(page, 'rhythm', 'dictation', 'characters', 2);
        await page.locator('button.play').click();
        const d = await heardAll(page);
        await choice(page, d.choices[0]).click();
        await expect.poll(() => faces(page), { message: 'a card put in' }).toEqual([STOP, ['speaker', 'Again', 'Hear it again'], ['undo', 'Undo', 'Undo']]);
    });

    test('what a page of levels chooses between is seen: each look by its own card, each scale by its bells, and each level of Keep the beat by the help it gives', async ({ page }) => {
        const drawn = (markup: string) => page.evaluate((m) => { const t = document.createElement('template'); t.innerHTML = m; return t.content.firstElementChild!.outerHTML; }, markup);
        await open(page, '#pitch/perception/bells');
        const looks = page.getByRole('radiogroup', { name: 'Cards' }).getByRole('radio'), scales = page.getByRole('radiogroup', { name: 'Scale' }).getByRole('radio');
        await expect(looks).toHaveText(['Bells', 'Hand signs']);
        const shown: string[] = [];
        for (const i of [0, 1]) {
            await looks.nth(i).click();
            await expect(looks.nth(i)).toHaveAttribute('aria-checked', 'true');
            const card = await page.locator('.levels .cards img').first().getAttribute('src');
            await expect(looks.nth(i).locator('img'), 'the look\'s picture is the first card of its levels').toHaveAttribute('src', card!);
            await expect(looks.nth(i).locator('img')).toHaveAttribute('alt', '');
            shown.push(card!);
        }
        expect(shown[0]).not.toBe(shown[1]);
        expect(await looks.locator('img').evaluateAll((all) => all.map((im) => im.getAttribute('src'))), 'whichever is chosen, each look is shown by its own').toEqual(shown);
        await expect(scales).toHaveText(['Whole scale', 'Pentatonic']);
        expect(await scales.locator('svg').evaluateAll((s) => s.map((e) => e.outerHTML))).toEqual([await drawn(scalePicture('whole')), await drawn(scalePicture('pentatonic'))]);

        await open(page, '#rhythm/pulse/beat');
        const levels = levelsOf('rhythm', 'pulse', 'beat');
        expect(levels.length).toBeGreaterThan(2);
        await expect(page.locator('.levels .level')).toHaveCount(levels.length);
        for (const [i, level] of levels.entries()) {
            const inside = page.locator('.levels .level').nth(i).locator('.cards');
            await expect(inside).toHaveAttribute('aria-hidden', 'true');
            expect(await inside.evaluate((c) => [...c.children].map((e) => e.outerHTML)), level.name).toEqual([await drawn(helpPicture(level))]);
            // The speaker is level with the clicks and the lamp with the lights: with the two changed about, each level
            // would promise the help that it does not give.
            const middles = await inside.evaluate((c) => ['.click-sign', '.click', '.lamp-sign', '.light'].map((what) => { const r = c.querySelector(what)!.getBoundingClientRect(); return (r.top + r.bottom) / 2; }));
            expect(Math.abs(middles[0] - middles[1]), `${level.name}: the speaker is beside the clicks`).toBeLessThan(4);
            expect(Math.abs(middles[2] - middles[3]), `${level.name}: the lamp is beside the lights`).toBeLessThan(4);
            expect(middles[3] - middles[1], `${level.name}: two rows, the clicks over the lights`).toBeGreaterThan(10);
        }
        // A beat that has it is filled, one that has not is an outline, and each is told from the tile (3 to 1).
        const second = page.locator('.levels .level').nth(1);                                  // the light alone
        const marks = await second.evaluate((l) => ({ tile: getComputedStyle(l).backgroundColor, on: getComputedStyle(l.querySelector('.on')!).fill, off: getComputedStyle(l.querySelector('.off')!).fill, ring: getComputedStyle(l.querySelector('.off')!).stroke }));
        expect(marks.off, 'a beat without it').toBe('none');
        for (const mark of [marks.on, marks.ring]) expect(contrastRatio(parseColour(mark), parseColour(marks.tile)), `${mark} on ${marks.tile}`).toBeGreaterThanOrEqual(3);
    });

    test('forced colours: a choice\'s word leaves its button\'s edge whole on a phone, and the help a level gives is drawn in the colour of its words, on a light page and on a dark one', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        for (const colorScheme of ['light', 'dark'] as const) {
            await page.emulateMedia({ forcedColors: 'active', colorScheme });
            await open(page, '#pitch/perception/bells');
            const buttons = page.locator('.looks button, .scales button');
            await expect(buttons).toHaveCount(4);
            for (let i = 0; i < 4; i++) {
                // This look paints a ground behind words, as tall as the letters can be. Of the six rows of pixels at the foot
                // of the button, between its round corners, two are its edge: one colour from end to end, and not the ground's.
                const { clip, word } = await buttons.nth(i).evaluate((b) => {
                    const box = b.getBoundingClientRect();
                    return { clip: { x: Math.ceil(box.left) + 12, y: Math.round(box.bottom) - 5, width: Math.floor(box.width) - 24, height: 6 }, word: (b as HTMLElement).innerText };
                });
                const png = (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
                const whole = await page.evaluate(async (data) => {
                    const im = new Image();
                    im.src = `data:image/png;base64,${data}`;
                    await im.decode();
                    const c = new OffscreenCanvas(im.width, im.height), ctx = c.getContext('2d')!;
                    ctx.drawImage(im, 0, 0);
                    const row = (y: number) => ctx.getImageData(0, y, im.width, 1).data, ground = row(0).slice(0, 3);
                    const far = (d: Uint8ClampedArray, k: number, from: Uint8ClampedArray) => Math.max(...[0, 1, 2].map((n) => Math.abs(d[k + n] - from[n])));
                    return Array.from({ length: im.height }, (_, y) => row(y)).filter((d) => {
                        for (let k = 0; k < d.length; k += 4) if (far(d, k, d) > 8) return false;
                        return far(d, 0, ground) > 60;
                    }).length;
                }, png);
                expect(whole, `${word}, ${colorScheme}: rows of its edge that are whole`).toBe(2);
            }
            await open(page, '#rhythm/pulse/beat');
            const seen = await page.locator('.levels .level').nth(1).evaluate((l) => {
                const all = (sel: string, what: 'fill' | 'stroke') => [...new Set([...l.querySelectorAll(sel)].map((e) => getComputedStyle(e)[what]))];
                return { words: [getComputedStyle(l.querySelector('.desc')!).color], drawn: [all('.on', 'fill'), all('.off', 'stroke'), all('.lamp-sign circle', 'fill'), all('.lamp-sign path', 'stroke')], empty: all('.off', 'fill'), page: getComputedStyle(document.body).backgroundColor };
            });
            expect(seen.page, 'the page asked for').toBe(colorScheme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
            expect(seen.drawn, `${colorScheme}: the beats, the outlines and the lamp`).toEqual([seen.words, seen.words, seen.words, seen.words]);
            expect(seen.empty).toEqual(['none']);
        }
    });

    test('with the pictures nothing is cut and nothing is wider than the window: at 320 px, there and on a phone with the text at twice its size', async ({ page }) => {
        const wide = () => page.evaluate(() => ({
            page: document.documentElement.scrollWidth - innerWidth,
            out: [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => e.checkVisibility() && !e.closest('svg') && e.getBoundingClientRect().width > 0)
                .filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 || e.getBoundingClientRect().left < -0.5).map((e) => e.className || e.tagName),
            // A word past the edge of the button it is on.
            cut: [...document.querySelectorAll<HTMLElement>('.back, .to-section, .open-settings, .actions button, .actions .button, .looks button, .scales button')].filter((b) => b.checkVisibility()).filter((b) => {
                const box = b.getBoundingClientRect(), word = b.querySelector('span')!.getBoundingClientRect();
                return word.left < box.left - 0.5 || word.right > box.right + 0.5 || word.bottom > box.bottom + 0.5 || box.height < 44;
            }).map((b) => b.innerText),
        }));
        const NOTHING = { page: 0, out: [], cut: [] };
        /** Whether the title is on a line of its own, under the settings. */
        const ownLine = () => page.evaluate(() => document.querySelector('.bar h1')!.getBoundingClientRect().top >= document.querySelector('.open-settings')!.getBoundingClientRect().bottom);
        // On a tablet held upright, in the browser's own larger text: the bar has an area's name in its middle, and gives it a
        // line of its own where the three do not fit on one.
        const browser = await page.context().newCDPSession(page);
        for (const standard of [24, 28, 32]) {
            await browser.send('Page.setFontSizes', { fontSizes: { standard } });
            for (const area of ['#notation', '#rhythm', '#pitch']) {
                await page.setViewportSize({ width: 768, height: 1024 });
                await open(page, area);
                for (const width of [701, 744, 768, 820]) {
                    await page.setViewportSize({ width, height: 1024 });
                    expect(await wide(), `${area}, the area's page, at ${width} px, the browser's text at ${standard} px`).toEqual(NOTHING);
                    // Where they do fit on one, they have one: what is under the bar begins no lower than it need.
                    if (standard === 24 || (standard === 28 && width > 701)) expect(await ownLine(), `${area}, the title by itself, at ${width} px, the browser's text at ${standard} px`).toBe(false);
                }
            }
            // The levels' bar has one way in it, and room for the title beside it in any of these.
            for (const levels of ['#rhythm/pulse/beat', '#pitch/perception/bells']) {
                await open(page, levels);
                for (const width of [701, 768]) {
                    await page.setViewportSize({ width, height: 1024 });
                    expect({ ...await wide(), ownLine: await ownLine() }, `${levels}, the levels, at ${width} px, the browser's text at ${standard} px`).toEqual({ ...NOTHING, ownLine: false });
                }
            }
        }
        await browser.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
        for (const [width, height, size] of [[320, 640, '100%'], [320, 640, '200%'], [390, 844, '200%']] as const) {
            await page.setViewportSize({ width, height });
            // The bar of an area's own page holds the most: its section's name beside the settings, Notation's the longest.
            // And under it are the names of its activities, Pitch's the longest.
            for (const area of ['#notation', '#rhythm', '#pitch']) {
                await open(page, area);
                await page.evaluate((s) => { document.documentElement.style.fontSize = s; }, size);
                expect(await wide(), `${area}, the area's page, at ${width} px and ${size}`).toEqual(NOTHING);
            }
            for (const hash of ['#pitch/perception/bells', '#rhythm/tap/characters', '#rhythm/pulse/beat', '#notation/reading/pitches']) {
                await open(page, hash);
                await page.evaluate((s) => { document.documentElement.style.fontSize = s; }, size);
                expect(await wide(), `${hash}, the levels, at ${width} px and ${size}`).toEqual(NOTHING);
                await page.locator('.levels [data-level="1"]').click();
                await expect(page.locator('button.play')).toBeVisible();
                expect(await wide(), `${hash}, the start, at ${width} px and ${size}`).toEqual(NOTHING);
                if (hash !== '#rhythm/tap/characters') continue;
                // On through a round, to the end: its row of three is the widest there is.
                await page.locator('button.play').click();
                for (let n = 1; n <= 4; n++) {
                    await expect.poll(async () => { const r = await round(page); return [r?.index, r?.answered]; }).toEqual([n - 1, false]);
                    expect(await wide(), `round ${n}, before it is tapped, at ${width} px and ${size}`).toEqual(NOTHING);
                    await page.evaluate((taps) => (window as any).__seesongTest.exercises.tap(taps), soundsOf((await round(page))!.sequence).sounds.map((s) => ({ at: s.at, ...(s.held ? { up: s.at + s.length - 0.1 } : {}) })));
                    await expect(page.locator('button.next')).toBeVisible();
                    expect(await wide(), `round ${n}, tapped, at ${width} px and ${size}`).toEqual(NOTHING);
                    await page.locator('button.next').click();
                }
                await expect(page.getByRole('heading', { level: 1 })).toHaveText('Well done!');
                await expect(page.locator('.actions .button, .actions button')).toHaveCount(3);
                expect(await wide(), `the end, at ${width} px and ${size}`).toEqual(NOTHING);
                // In high contrast the browser paints a ground behind the words of the score, as tall as its letters can be: it
                // reaches up over the title, whose letters are whole all the same.
                await page.emulateMedia({ forcedColors: 'active' });
                const title = await page.locator('h1').evaluate((h) => { scrollTo(0, 0); const r = document.createRange(); r.selectNodeContents(h); const b = r.getBoundingClientRect(); return { x: Math.floor(b.left), y: Math.floor(b.top), width: Math.ceil(b.width) + 1, height: Math.ceil(b.height) + 1 }; });
                const drawn = async () => (await page.screenshot({ clip: title, animations: 'disabled' })).toString('base64'), whole = await drawn();
                const score = page.locator('main .big');
                await expect(score).toHaveCount(1);
                await score.evaluate((e) => { (e as HTMLElement).style.visibility = 'hidden'; });
                const lost = await page.evaluate(async ([withScore, alone]) => {
                    const read = async (data: string) => { const im = new Image(); im.src = `data:image/png;base64,${data}`; await im.decode(); const c = new OffscreenCanvas(im.width, im.height), ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0); return ctx.getImageData(0, 0, im.width, im.height).data; };
                    const a = await read(alone), b = await read(withScore), far = (d: Uint8ClampedArray, k: number) => Math.abs(d[k] - a[0]) + Math.abs(d[k + 1] - a[1]) + Math.abs(d[k + 2] - a[2]) > 200;
                    let ink = 0, gone = 0;
                    for (let k = 0; k < a.length; k += 4) if (far(a, k)) { ink++; if (!far(b, k)) gone++; }
                    return { ink, gone };
                }, [whole, await drawn()]);
                expect(lost.ink, 'the title is drawn there').toBeGreaterThan(200);
                expect(lost.gone, `of the title's letters under the score's ground, at ${width} px and ${size}`).toBe(0);
                await page.emulateMedia({ forcedColors: null });
            }
        }
    });

    test('on a phone a row of choices is as wide as the page, its choices share it, and a look\'s word is beside its picture, on two lines where it is of two parts; the help is drawn smaller than on a computer', async ({ page }) => {
        const rows = () => page.evaluate(() => {
            const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height, bottom: r.bottom, top: r.top }; };
            return { page: box(document.querySelector('.levels')!), rows: [...document.querySelectorAll('.looks, .scales')].map((row) => ({ kind: row.classList.contains('looks') ? 'looks' : 'scales', box: box(row),
                choices: [...row.querySelectorAll('button')].map((b) => ({ button: box(b), picture: box(b.querySelector('img, .scale-pic')!), word: box(b.querySelector('span')!) })) })) };
        });
        for (const width of [360, 390, 412]) {
            await page.setViewportSize({ width, height: 844 });
            for (const [hash, kinds] of [['#rhythm/tap/characters', ['looks']], ['#pitch/perception/bells', ['looks', 'scales']]] as const) {
                await open(page, hash);
                const seen = await rows();
                expect(seen.rows.map((r) => r.kind)).toEqual(kinds);
                for (const { kind, box, choices } of seen.rows) {
                    const at = `${hash}, ${kind}, at ${width} px`;
                    expect([box.left, box.right], `${at}: as wide as the levels under it`).toEqual([seen.page.left, seen.page.right]);
                    expect(choices.length, at).toBe(2);
                    expect(Math.abs(choices[0].button.width - choices[1].button.width), `${at}: shared`).toBeLessThanOrEqual(1);
                    for (const { button, picture, word } of choices) {
                        expect(button.height, `${at}: no taller than its picture and what is round it`).toBeLessThanOrEqual(50);
                        if (kind === 'looks') {
                            expect(word.left, `${at}: the word after the picture`).toBeGreaterThanOrEqual(picture.right);
                            expect(word.top, `${at}: and beside it, not under it`).toBeLessThan(picture.bottom - 10);
                        } else expect(word.top, `${at}: the word under the notes`).toBeGreaterThanOrEqual(picture.bottom);
                    }
                }
            }
        }
        // From 520 px to 700 the two rows are one line, and each choice has the room its words ask for: none is on two
        // lines, or cut.
        for (const width of [520, 568, 640, 700]) {
            await page.setViewportSize({ width, height: 844 });
            await open(page, '#pitch/perception/bells/pentatonic');
            const words = await page.locator('.looks button, .scales button').evaluateAll((all) => all.map((b) => {
                const word = document.createRange(), edge = b.getBoundingClientRect();
                word.selectNodeContents(b.querySelector('span')!);
                const lines = [...word.getClientRects()];
                return { word: (b as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), lines: new Set(lines.map((l) => Math.round(l.top))).size, inside: lines.every((l) => l.left >= edge.left && l.right <= edge.right) };
            }));
            expect(words, `at ${width} px`).toEqual(['Bells', 'Hand signs', 'Whole scale', 'Pentatonic'].map((word) => ({ word, lines: 1, inside: true })));
            const [looks, scales] = (await rows()).rows;
            expect(Math.max(looks.box.top, scales.box.top), `at ${width} px: one line`).toBeLessThan(Math.min(looks.box.bottom, scales.box.bottom));
        }
        // A little narrower the two rows are one line still, with "Hand signs" on two: each whole on one, they would take a line
        // each, and the levels under them would begin lower.
        for (const width of [480, 500, 519]) {
            await page.setViewportSize({ width, height: 844 });
            await open(page, '#pitch/perception/bells/pentatonic');
            const [looks, scales] = (await rows()).rows;
            expect(Math.max(looks.box.top, scales.box.top), `at ${width} px: one line`).toBeLessThan(Math.min(looks.box.bottom, scales.box.bottom));
        }
        // "Fruit characters" on two lines at 390 px: each of its words whole on its own.
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, '#rhythm/tap/characters');
        const fruit = page.locator('.looks button').filter({ hasText: 'Fruit characters' }).locator('span');
        expect(await fruit.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; })).toBe(2);
        const help = async (width: number) => { await page.setViewportSize({ width, height: 844 }); await open(page, '#rhythm/pulse/beat'); return Math.round((await page.locator('.help-pic').first().boundingBox())!.width); };
        expect([await help(390), await help(1280)]).toEqual([212, 260]);
    });

    test('the pictures take no room from the levels: Keep the beat\'s four are all in view on a phone, upright and on its side, each with its help beside its name; and in a window up to 860 px wide the two rows of choices are one line', async ({ page }) => {
        for (const [width, height] of [[390, 664], [375, 667], [360, 640], [320, 568], [844, 390], [740, 360], [700, 480]] as const) {
            await page.setViewportSize({ width, height });
            await open(page, '#rhythm/pulse/beat');
            const seen = await page.evaluate(() => {
                const middle = (e: Element) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
                return { over: document.documentElement.scrollHeight - innerHeight, levels: [...document.querySelectorAll('.level')].map((l) => ({ beside: Math.abs(middle(l.querySelector('.help-pic')!) - middle(l.querySelector('.word')!)) < 6, large: l.querySelector('.help-pic')!.getBoundingClientRect().width >= 150 })) };
            });
            expect(seen.over, `nothing to scroll, at ${width} x ${height}`).toBeLessThanOrEqual(0);
            expect(seen.levels, `at ${width} x ${height}`).toEqual(Array(4).fill({ beside: true, large: true }));
        }
        // With a best score beside each level's name, and the browser's text larger, the help is drawn still, in a row of its
        // own room: it had what the two left of the row, which on a phone was nothing.
        const browser = await page.context().newCDPSession(page);
        await page.evaluate(() => { for (const level of [1, 2, 3, 4]) localStorage.setItem(`seesong.exercise.best.rhythm.pulse.beat.${level}`, '800'); });
        for (const standard of [16, 20, 24, 32]) {
            await browser.send('Page.setFontSizes', { fontSizes: { standard } });
            for (const [width, height] of [[320, 568], [360, 640], [390, 664], [430, 740], [844, 390]] as const) {
                await page.setViewportSize({ width, height });
                await open(page, '#rhythm/pulse/beat');
                const seen = await page.evaluate(() => {
                    const over = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
                    return {
                        best: [...document.querySelectorAll('.level .best')].map((b) => b.textContent),
                        small: [...document.querySelectorAll('.level .help-pic')].map((p) => Math.round(p.getBoundingClientRect().width)).filter((w) => w < 64),
                        wide: document.documentElement.scrollWidth - innerWidth,
                        over: [...document.querySelectorAll('.level')].filter((l) => { const parts = [...l.querySelectorAll('.word, .help-pic, .best, .desc')].map((p) => p.getBoundingClientRect()); return parts.some((a, i) => parts.slice(i + 1).some((b) => over(a, b))); }).length,
                        // The best score is at the end of the line, after the help, or on the next.
                        early: [...document.querySelectorAll('.level')].filter((l) => { const [best, help] = ['.best', '.help-pic'].map((p) => l.querySelector(p)!.getBoundingClientRect()); return best.left < help.right && best.top < help.bottom; }).length,
                    };
                });
                expect(seen, `best scores, ${width} x ${height}, the browser's text at ${standard} px`).toEqual({ best: Array(4).fill('Best: 800'), small: [], wide: 0, over: 0, early: 0 });
            }
        }
        await browser.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
        for (const width of [667, 701, 740, 768, 820, 860, 861]) {
            await page.setViewportSize({ width, height: 700 });
            await open(page, '#pitch/perception/bells');
            const rows = await page.locator('.looks, .scales').evaluateAll((all) => all.map((r) => Math.round(r.getBoundingClientRect().top)));
            expect(rows, `at ${width} px`).toEqual([rows[0], rows[0]]);
            // Their names are said still where they are not shown.
            for (const name of ['Cards', 'Scale']) await expect(page.getByRole('radiogroup', { name, exact: true }), `at ${width} px`).toBeVisible();
        }
    });

    test('dictation: a card cannot be answered before it is heard; each card lights as it sounds; Undo takes one back @smoke', async ({ page }) => {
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

    test('read the note: the note appears on the stave when asked, with no pitch written, and the clock starts then; the answer is its pitch @smoke', async ({ page }) => {
        await enter(page, 'notation', 'reading', 'pitches', 4);
        await expect(page.locator('button.play')).toHaveText('Start');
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

    test('read the note: a double click on Start shows the note once; it is not a second hearing, and not an answer, whatever has come to be under it', async ({ page }) => {
        await enter(page, 'notation', 'reading', 'pitches', 1);
        await page.locator('button.play').dblclick();
        await expect(page.locator('.slot.given img')).toHaveCount(1);
        expect((await round(page))!.replays, 'the second click of a double click is not "Hear it"').toBe(0);
        expect((await round(page))!.answered, 'nor an answer').toBe(false);
        // The cards to answer with come onto the page as Start is pressed, and one may be where the button was. A
        // fresh level: Start, and in the same moment a press of the right card. It is not an answer.
        await enter(page, 'notation', 'reading', 'pitches', 1, 7);
        const r = (await round(page))!;
        await page.evaluate((id) => {
            document.querySelector<HTMLButtonElement>('button.play')!.click();
            // The second click of a double click says that it is one, wherever it lands.
            document.querySelector(`.choice[data-card="${id}"]`)!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
        }, r.sequence[1]);
        await expect(page.locator('.slot.given img')).toHaveCount(1);
        expect((await round(page))!.answered, 'the rest of a double click on Start is not an answer').toBe(false);
        // A card pressed once is an answer at once, however soon after Start.
        await page.evaluate((id) => document.querySelector<HTMLButtonElement>(`.choice[data-card="${id}"]`)!.click(), r.sequence[1]);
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

    test('Pitch is heard in a new key each round (do is movable, the steps stay), or do is fixed in the key the teacher picks; Notation at its written pitches @smoke', async ({ page }) => {
        await enter(page, 'pitch', 'perception', 'bells', 1);
        const r = (await round(page))!;
        expect(r.tonic, 'the round\'s key, from the seed').toBe(keysOf(8, 42)[0]);
        const heard = await firstPitch(page);
        expect(Math.abs(heard / pitchOfCard(r.sequence[0], r.tonic) - 1), `${r.sequence[0]} in key ${r.tonic}: ${heard.toFixed(1)} Hz`).toBeLessThan(0.01);

        // Where do is: one choice of two. It moves until the teacher says it stays, and then it stays on C until another
        // key is pressed.
        await page.getByRole('link', { name: 'Back' }).click();
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const settings = page.getByRole('dialog', { name: 'Teaching settings' });
        const ways = settings.getByRole('radiogroup', { name: 'Pitch: where do is' });
        const moves = ways.getByRole('radio', { name: 'Movable: a new key each round (the steps between notes stay)' });
        const stays = ways.getByRole('radio', { name: 'Fixed: every round in the key you choose' });
        const keys = settings.getByRole('radiogroup', { name: 'Fixed in the key of' });
        const key = (name: string) => keys.getByRole('radio', { name, exact: true });
        expect(await ways.getByRole('radio').count(), 'two ways, and no third').toBe(2);
        await expect(moves).toBeChecked();
        await expect(stays).not.toBeChecked();
        expect(await keys.locator('.card').allTextContents(), 'each key a button of its own').toEqual(['B flat', 'B', 'C', 'D flat', 'D', 'E flat', 'E', 'F']);
        for (const one of await keys.getByRole('radio').all()) await expect(one, 'no key is ever out of use').toBeEnabled();
        // While do is movable no key is shown as chosen: a round may be in any of them.
        expect(await keys.getByRole('radio', { checked: true }).count(), 'no key chosen while do is movable').toBe(0);
        await stays.check();
        await expect(moves).not.toBeChecked();
        await expect(key('C'), 'on C, until another key is pressed').toBeChecked();
        expect(await keys.getByRole('radio', { checked: true }).count(), 'one key').toBe(1);
        await settings.getByRole('button', { name: 'Done' }).click();
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
        const inC = (await round(page))!;
        expect(inC.tonic, 'every round in C').toBe(60);
        expect(Math.abs((await firstPitch(page)) / pitchOfCard(inC.sequence[0]) - 1), 'in C').toBeLessThan(0.01);

        await page.getByRole('link', { name: 'Back' }).click();
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        await expect(stays, 'as it was left').toBeChecked();
        await key('D').check();
        await expect(key('C')).not.toBeChecked();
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

    test('the key do is fixed in can be chosen while do is movable: choosing it is the choice for do to be fixed; "Movable" chosen again, the key is kept for the next time @smoke', async ({ page, browserName }) => {
        // The key was a list, greyed while each round brought a new key, and read as a setting that could not be reached.
        const kept = () => page.evaluate(() => (window as any).__seesongTest.exercises.settings());
        await open(page, '#pitch/perception/bells');
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const settings = page.getByRole('dialog', { name: 'Teaching settings' });
        const moves = settings.getByRole('radio', { name: 'Movable: a new key each round (the steps between notes stay)' });
        const stays = settings.getByRole('radio', { name: 'Fixed: every round in the key you choose' });
        const keys = settings.getByRole('radiogroup', { name: 'Fixed in the key of' });
        const key = (name: string) => keys.getByRole('radio', { name, exact: true });
        await expect(moves).toBeChecked();
        // A person can press F where it stands while do is movable: it is not disabled, its card is not dimmed, and a press
        // on the card's middle is a press on it.
        expect(await key('F').evaluate((el: HTMLInputElement) => {
            const card = el.nextElementSibling as HTMLElement, r = card.getBoundingClientRect();
            return { reached: document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === el, opacity: getComputedStyle(card).opacity, disabled: el.disabled };
        })).toEqual({ reached: true, opacity: '1', disabled: false });
        // The drawing of "Fixed" has do over the step of the key chosen: the third of eight at first.
        const doIsOn = () => stays.evaluate((el) => [...el.nextElementSibling!.querySelectorAll('.pic rect')].map((r) => r.getAttribute('opacity') === null).indexOf(true) + 1);
        expect(await doIsOn(), 'on C, the third step').toBe(3);
        await key('F').check();
        await expect(stays, 'chosen by the key').toBeChecked();
        await expect(moves).not.toBeChecked();
        expect(await doIsOn(), 'on F, the eighth step').toBe(8);
        expect(await kept()).toMatchObject({ changeKey: false, key: 65 });
        await settings.getByRole('button', { name: 'Done' }).click();
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
        expect((await round(page))!.tonic, 'every round in F').toBe(65);

        // Movable again: by the keyboard, as a pair of radio buttons is moved through. The key is kept, and still shown.
        await page.getByRole('link', { name: 'Back' }).click();
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        await expect(stays).toBeChecked();
        // Reached as the keyboard reaches it: away from the pair and back by Tab, which stops on the one chosen. (Put
        // there by the test's own hand after a press of the pointer, WebKit showed no ring at the arrow that followed.
        // That is its own rule for when a ring is due, and a person at the keyboard does not arrive that way.)
        await stays.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await expect(stays).toBeFocused();
        await page.keyboard.press('ArrowLeft');
        await expect(moves).toBeChecked();
        await expect(moves).toBeFocused();
        expect(await moves.evaluate((el) => { const c = getComputedStyle(el.nextElementSibling!); return [c.outlineStyle, c.outlineWidth]; }), 'where the keyboard is, is ringed on the card').toEqual(['solid', '4px']);
        expect(await stays.evaluate((el) => getComputedStyle(el.nextElementSibling!).outlineStyle), 'and not the one the arrow left').toBe('none');
        // The key is kept, and no key is shown as chosen while do is movable; "Fixed" chosen again, it is F again.
        expect(await kept()).toMatchObject({ changeKey: true, key: 65 });
        expect(await keys.getByRole('radio', { checked: true }).count(), 'no key chosen while do is movable').toBe(0);
        await expect(key('F')).toBeEnabled();
        expect(await doIsOn(), 'the drawing keeps F').toBe(8);
        await stays.check();
        await expect(key('F'), 'the key was kept').toBeChecked();
        await moves.check();
        expect(await keys.getByRole('radio', { checked: true }).count()).toBe(0);
        // The keys by the keyboard too: from F the next key along is chosen, and do is fixed there.
        await key('F').focus();
        await page.keyboard.press('ArrowLeft');
        await expect(key('E')).toBeChecked();
        await expect(key('E')).toBeFocused();
        await expect(stays, 'chosen by the key').toBeChecked();
        expect(await kept()).toMatchObject({ changeKey: false, key: 64 });
        // Every group of a few choices is ringed where an arrow takes the keyboard, not the pair alone: a key, and a
        // tempo's card. (The ring was tried on "Movable" and nowhere else: a rule for that pair alone passed.)
        const ringOn = (choice: typeof moves) => choice.evaluate((el) => { const c = getComputedStyle(el.nextElementSibling!); return [c.outlineStyle, c.outlineWidth]; });
        expect(await ringOn(key('E')), 'a key reached by an arrow is ringed').toEqual(['solid', '4px']);
        expect(await key('F').evaluate((el) => getComputedStyle(el.nextElementSibling!).outlineStyle), 'and not the key the arrow left').toBe('none');
        const tempos = settings.locator('input[name="tempo"]');
        const was = await tempos.evaluateAll((all) => all.findIndex((t) => (t as HTMLInputElement).checked));
        await tempos.nth(was).focus();
        await page.keyboard.press('ArrowRight');
        const now = await tempos.evaluateAll((all) => all.findIndex((t) => (t as HTMLInputElement).checked));
        expect([was, now, now !== was], 'the arrow chose the next tempo').toEqual([was, (was + 1) % 3, true]);
        await expect(tempos.nth(now)).toBeFocused();
        expect(await ringOn(tempos.nth(now)), 'a tempo reached by an arrow is ringed').toEqual(['solid', '4px']);
        await page.keyboard.press('ArrowLeft');
        await expect(tempos.nth(was), 'and the tempo is put back').toBeChecked();
        await moves.check();
        // WebKit does not say that a ring is due on a choice reached by an arrow key, so the page keeps its own note of
        // the keyboard, and a choice with the focus is ringed while the note stands (src/exercises/keyboard-ring.ts). The
        // arrow above tries it in WebKit. Here it is tried alone, in the browser that can be made to say no ring is
        // due: a choice pressed with the pointer has the focus, no ring and no note; a key that the page hears and the
        // browser does not (the test makes it) brings the note, and with it the ring; a key that only shifts another
        // brings neither; the next press of the pointer takes both away.
        if (browserName === 'chromium') {
            const ringed = () => moves.evaluate((el) => [document.documentElement.hasAttribute('data-keys'), el === document.activeElement, el.matches(':focus-visible'), getComputedStyle(el.nextElementSibling!).outlineStyle]);
            const key = (name: string) => page.evaluate((k) => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }, name);
            expect(await ringed(), 'pressed with the pointer').toEqual([false, true, false, 'none']);
            await key('Shift');
            expect(await ringed(), 'a key that only shifts another').toEqual([false, true, false, 'none']);
            // Nor is a key pressed while Ctrl, Cmd or Alt is held: undo, zoom, copy. The browser gives no ring for
            // those, and the page's note does not either. (It did: a card pressed with the pointer was ringed at
            // Ctrl+Z.) Two real presses, and Cmd as the test makes it.
            await page.keyboard.press('Control+z');
            expect(await ringed(), 'a key under Ctrl').toEqual([false, true, false, 'none']);
            await page.keyboard.press('Alt+a');
            expect(await ringed(), 'a key under Alt').toEqual([false, true, false, 'none']);
            await page.evaluate(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: '=', metaKey: true, bubbles: true })); });
            expect(await ringed(), 'a key under Cmd').toEqual([false, true, false, 'none']);
            await key('ArrowDown');
            expect(await ringed(), 'a key: the note, and the ring by it alone').toEqual([true, true, false, 'solid']);
            // With more contrast asked for, that ring is the yellow every other ring is.
            const colour = () => moves.evaluate((el) => getComputedStyle(el.nextElementSibling!).outlineColor);
            const usual = await colour();
            await page.emulateMedia({ contrast: 'more' });
            expect([await colour(), usual === 'rgb(255, 255, 0)'], 'yellow with more contrast, and not otherwise').toEqual(['rgb(255, 255, 0)', false]);
            await page.emulateMedia({ contrast: 'no-preference' });
            await page.mouse.click(...await moves.evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as [number, number]; }));
            expect(await ringed(), 'the pointer again').toEqual([false, true, false, 'none']);
        }
        await settings.getByRole('button', { name: 'Done' }).click();
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
        expect((await round(page))!.tonic, 'a key from the seed again').toBe(keysOf(8, 42)[0]);

        // Kept on the device itself, and not only in the page: the record there has the way and the key, and a page
        // loaded again has them. (The checks above read what the page holds, which a reload would lose.)
        const stored = () => page.evaluate((name) => { const { changeKey, key } = JSON.parse(localStorage.getItem(name)!); return { changeKey, key }; }, SETTINGS);
        const loadedAgain = async () => { await page.reload(); await page.waitForFunction(() => !!(window as any).__seesongTest?.exercises); };
        expect(await stored(), 'movable, with E kept for the next time').toEqual({ changeKey: true, key: 64 });
        await page.getByRole('link', { name: 'Back' }).click();
        await loadedAgain();
        expect(await kept(), 'after the page is loaded again').toMatchObject({ changeKey: true, key: 64 });
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        await expect(moves, 'loaded again: movable').toBeChecked();
        expect(await keys.getByRole('radio', { checked: true }).count(), 'and no key is chosen').toBe(0);
        await key('D').check();
        expect(await stored(), 'a key pressed: do is fixed in it').toEqual({ changeKey: false, key: 62 });
        await loadedAgain();
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        await expect(stays, 'loaded again: fixed').toBeChecked();
        await expect(key('D'), 'on D').toBeChecked();
        expect(await doIsOn(), 'drawn on D, the fifth step').toBe(5);

        // Opened on a device that kept do fixed in E flat: the dialog says so.
        await keep(page, { changeKey: false, key: 63 });
        await open(page, '#pitch/perception/bells');
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        await expect(stays).toBeChecked();
        await expect(key('E flat')).toBeChecked();
        expect(await doIsOn(), 'drawn on E flat, the sixth step, as the dialog opens').toBe(6);
    });

    test('the teaching settings in the app\'s own look: each group a card of its own colour with its drawing, a switch for what is on or off, a card for each choice; and every setting is there by the name it had', async ({ page }) => {
        // The owner, 23 December 2026, of the dialog as three boxes of ticks: "bland". And of its first new look, of
        // sol's teal: "apply this colour in more places, its nice, i dont like the negative version tho". Read as: teal
        // wherever a thing is on or chosen, and no card turned dark-on-bright when it is chosen.
        const rgb = (hex: string) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
        const ON = rgb(SETTINGS_ON), ON_DEEP = rgb(SETTINGS_ON_DEEP), PALE = 'rgb(244, 243, 255)';
        expect(SETTINGS_ON, 'sol\'s teal').toBe(BELL_COLOURS[4]);
        const INK = 'rgb(20, 18, 46)';
        await open(page, '#pitch/perception/bells');
        // The button that opens them carries the picture that is on their dialog: one picture for one place.
        const opener = page.getByRole('button', { name: 'Teaching settings', exact: true });
        const onButton = await opener.locator('svg').evaluateAll((all) => all.map((svg) => ({ markup: svg.outerHTML, unread: svg.getAttribute('aria-hidden'), size: svg.getBoundingClientRect().width,
            beforeItsWords: svg.getBoundingClientRect().right <= svg.parentElement!.querySelector('span')!.getBoundingClientRect().left })));
        await expect(opener).toHaveText('Settings');
        await expect(opener).toHaveAttribute('title', 'Teaching settings');
        await expect(opener, 'its whole name is said once').toHaveAccessibleDescription('');
        await opener.click();
        const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
        expect(onButton, 'the button\'s picture').toEqual([{ markup: await dialog.locator('h2 .pic svg').evaluate((svg) => svg.outerHTML), unread: 'true', size: 28, beforeItsWords: true }]);

        // The four groups, in the order they are read: the first column from its top, then the second. Each has its
        // own colour, one of the bells', on its top edge and behind its drawing, which is not read out.
        const groups = await dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => {
            const summary = g.querySelector('summary')!, pic = summary.querySelector('.pic')!, r = g.getBoundingClientRect();
            return { title: summary.textContent, edge: getComputedStyle(g).borderTopColor, badge: getComputedStyle(pic).backgroundColor, ink: getComputedStyle(pic).color,
                unread: pic.getAttribute('aria-hidden'), drawings: pic.querySelectorAll('svg').length, x: Math.round(r.x), y: Math.round(r.y), bottom: Math.round(r.bottom), right: Math.round(r.right) };
        }));
        expect(groups.map((g) => g.title), 'Tempo: the owner\'s word for the group that was Time').toEqual(['What is seen', 'Tempo', 'What is heard', 'Pitch: where do is']);
        expect(groups.map((g) => g.edge), 'mi\'s yellow, re\'s orange, sol\'s teal, and do\'s red for where do is').toEqual([2, 1, 4, 0].map((bell) => rgb(BELL_COLOURS[bell])));
        for (const g of groups) expect([g.badge, g.ink, g.unread, g.drawings], g.title!).toEqual([g.edge, INK, 'true', 1]);
        const [seen, tempo, heard, pitch] = groups;
        expect([tempo.x, tempo.y > seen.bottom], 'Tempo under What is seen').toEqual([seen.x, true]);
        expect([heard.y, heard.x > seen.right], 'What is heard beside them').toEqual([seen.y, true]);
        expect([pitch.x, pitch.y > heard.bottom], 'where do is, under What is heard').toEqual([heard.x, true]);
        // A group is as tall as what is in it, and no taller: the next begins 8 px under it.
        expect([tempo.y - seen.bottom, pitch.y - heard.bottom], 'the gap under a group').toEqual([8, 8]);

        // Every setting is there by the name it had: eight that are on or off, three speeds, two ways for do and eight
        // keys. Each switch is in the group it belongs to: Reduce animation with what is seen (it was under the speed).
        expect(await dialog.locator('details.group').evaluateAll((gs) => Object.fromEntries(gs.map((g) => [g.querySelector('summary')!.textContent, [...g.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((c) => c.name)])))).toEqual({
            'What is seen': ['light', 'words', 'calm'], 'Tempo': ['countIn', 'bySpeed'], 'What is heard': ['hearAgain', 'replayAnswer', 'readingSound'], 'Pitch: where do is': [] });
        expect(await dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => [...g.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => r.name).filter((n, i, all) => all.indexOf(n) === i))), 'the speeds under Tempo; the two ways and the keys under where do is')
            .toEqual([[], ['tempo'], [], ['changeKey', 'key']]);
        expect(await dialog.getByRole('checkbox').evaluateAll((cs) => cs.map((c) => (c as HTMLInputElement).labels![0].querySelector(':scope > span')!.textContent))).toEqual([
            'Light each card as it sounds', 'Show the words on these cards', 'Reduce animation: nothing grows or slides (on this device, in See Song too)',
            'Count four beats in before a rhythm', 'Quicker answers score more (shows a speed bar)',
            'Let it be heard again before answering', 'After a wrong answer, play it again with the right cards', 'Read the note: play the note as it appears']);
        // Three have the app's own picture for what they are about, before their words: the count-in, the runner of the
        // quick speed, and the speaker of what is heard.
        const markups = Object.fromEntries((['count-in', 'runner', 'speaker'] as const).map((n) => [n, appPicture(n)]));
        expect(await dialog.locator('label.switch').evaluateAll((ls, drawings) => {
            const t = document.createElement('template');
            const names = new Map(Object.entries(drawings).map(([n, m]) => { t.innerHTML = m; return [t.content.firstElementChild!.outerHTML, n]; }));
            return ls.filter((l) => l.querySelector('svg, img')).map((l) => [l.querySelector('input')!.name, names.get(l.querySelector('svg, img')!.outerHTML)]);
        }, markups), 'and the cards\' words have the cards').toEqual([['words', undefined], ['countIn', 'count-in'], ['bySpeed', 'runner'], ['hearAgain', 'speaker']]);
        // The three are named by their group's own name, Tempo (to a screen reader the row was still "Speed").
        expect(await dialog.getByRole('radiogroup', { name: 'Tempo', exact: true }).getByRole('radio').evaluateAll((rs) => rs.map((r) => (r as HTMLInputElement).labels![0].textContent))).toEqual(['Slow', 'Steady', 'Quick']);
        await expect(dialog.getByRole('radiogroup', { name: 'Speed' })).toHaveCount(0);
        expect(await dialog.getByRole('radio').count()).toBe(13);
        expect(await dialog.locator('.pic').evaluateAll((ps) => ps.every((p) => p.getAttribute('aria-hidden') === 'true' && p.querySelectorAll('svg').length === 1)), 'every drawing is decoration').toBe(true);
        expect(await dialog.locator('.pic').count(), 'the dialog\'s, four groups\', three speeds\' and the two ways for do').toBe(10);

        // On or off is a switch: its knob on the right when it is on and on the left when it is off, so it is told by
        // its place as well as its colour. On, every switch is the one teal, whichever group it is in.
        const light = dialog.getByRole('checkbox', { name: 'Light each card as it sounds' });
        const knob = () => light.evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundPositionX, c.backgroundColor]; });
        expect(await knob(), 'on').toEqual(['100%', ON]);
        expect(await dialog.getByRole('checkbox', { checked: true }).evaluateAll((cs) => [...new Set(cs.map((c) => getComputedStyle(c).backgroundColor))]), 'every switch that is on, in every group').toEqual([ON]);
        expect(await dialog.getByRole('checkbox', { checked: true }).count(), 'seven are on as the app comes').toBe(7);
        // (The knob slides for a moment, so where it comes to rest is waited for.)
        await light.uncheck();
        await expect.poll(async () => (await knob())[0], { message: 'off' }).toBe('0%');
        const off = (await knob())[1];
        expect(off, 'off: not the teal').not.toBe(ON);
        // Off, the switch's own edge is told from the row it lies on by 3 to 1 or more, as its knob is (it was 2.3 to 1).
        const offEdge = await light.evaluate((el) => [getComputedStyle(el).borderTopColor, getComputedStyle(el.closest('.switch')!).backgroundColor]);
        expect(contrastRatio(parseColour(offEdge[0]), parseColour(offEdge[1])), `an off switch's edge, ${offEdge[0]} on ${offEdge[1]}`).toBeGreaterThanOrEqual(3);
        await light.press('Space');
        await expect.poll(knob, { message: 'on again, by the keyboard' }).toEqual(['100%', ON]);
        // Reached by the keyboard, the switch itself is ringed, and its words are not boxed as well.
        expect(await light.evaluate((el) => { const c = getComputedStyle(el), words = getComputedStyle(el.nextElementSibling!); return [c.outlineStyle, c.outlineWidth, words.outlineStyle]; }), 'the ring').toEqual(['solid', '4px', 'none']);

        // One of a few is a row of cards. The chosen one is the teal made deep, with a bright teal edge and a tick on
        // its corner, and its words and its drawing as pale as any other card's: it is not turned dark on bright.
        const look = (radio: ReturnType<typeof dialog.getByRole>) => radio.evaluate((el) => {
            const card = el.nextElementSibling!, c = getComputedStyle(card), disc = getComputedStyle(card, '::before'), tick = getComputedStyle(card, '::after'), pic = card.querySelector('.pic');
            return { ground: c.backgroundColor, words: c.color, drawing: pic ? getComputedStyle(pic).color : c.color, edge: c.borderTopColor, ring: c.boxShadow === 'none' ? 'none' : c.boxShadow.match(/rgb\([^)]+\)/)![0],
                disc: disc.content === 'none' || disc.display === 'none' ? 'none' : `${disc.backgroundColor} ${disc.width} ${disc.position}`,
                tick: tick.content === 'none' || tick.display === 'none' ? 'none' : tick.transform !== 'none' };
        });
        const CHOSEN = { ground: ON_DEEP, words: PALE, drawing: PALE, edge: ON, ring: ON, disc: `${ON} 22px absolute`, tick: true };
        const steady = await look(dialog.getByRole('radio', { name: 'Steady' })), slow = await look(dialog.getByRole('radio', { name: 'Slow' }));
        expect(steady, 'Steady, chosen').toEqual(CHOSEN);
        expect(slow, 'Slow, not chosen: its words as pale, and no teal, ring or tick').toEqual({ ground: slow.ground, words: PALE, drawing: PALE, edge: slow.edge, ring: 'none', disc: 'none', tick: 'none' });
        expect([slow.ground, slow.edge].filter((c) => c === ON || c === ON_DEEP)).toEqual([]);
        expect(await look(dialog.getByRole('radio', { name: 'Movable: a new key each round (the steps between notes stay)' })), 'Movable, chosen').toEqual(CHOSEN);
        // No key is filled while do is movable; where it is fixed, its key is.
        const keyCards = () => dialog.getByRole('radiogroup', { name: 'Fixed in the key of' }).locator('.card').evaluateAll((cs) => cs.map((c) => getComputedStyle(c).backgroundColor));
        expect((await keyCards()).filter((c) => c === ON_DEEP), 'no key filled while do is movable').toEqual([]);
        await dialog.getByRole('radio', { name: 'Fixed: every round in the key you choose' }).check();
        expect((await keyCards()).map((c) => c === ON_DEEP), 'C filled, the third of the eight').toEqual([false, false, true, false, false, false, false, false]);
        expect(await look(dialog.getByRole('radio', { name: 'C', exact: true })), 'C, chosen').toEqual(CHOSEN);
        // A press on the middle of a chosen card is still a press on its button (the card is not laid over it).
        expect(await dialog.getByRole('radio', { name: 'C', exact: true }).evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === el; })).toBe(true);

        // Every word against what it stands on, 4.5 to 1 or more: on a row, on a card chosen and not, a group's name,
        // and the notes.
        const pairs = await dialog.evaluate((d) => {
            const ground = (el: Element): string => { for (let e: Element | null = el; e; e = e.parentElement) { const bg = getComputedStyle(e).backgroundColor; if (!/rgba\(.*, 0\)$|transparent/.test(bg)) return bg; } return 'rgb(0, 0, 0)'; };
            return [...d.querySelectorAll<HTMLElement>('summary > span:not(.pic), .switch > span:not(.on-these), .card, .card .sub, .group-label, .note, .delay, .check-timing, h2 > span:not(.pic), .actions button')]
                .map((el) => ({ what: `${el.className || el.tagName} "${el.textContent!.trim().slice(0, 28)}"`, colour: getComputedStyle(el).color, on: ground(el) }));
        });
        expect(pairs.length, 'every piece of wording in the dialog').toBe(34);
        for (const p of pairs) expect(contrastRatio(parseColour(p.colour), parseColour(p.on)), `${p.what}: ${p.colour} on ${p.on}`).toBeGreaterThanOrEqual(4.5);

        // Every row and every card is a target of 44 px or more, and nothing in the dialog needs scrolling here.
        const low = await dialog.locator('label').evaluateAll((ls) => ls.map((l) => ({ says: l.textContent!.trim().slice(0, 24), h: l.getBoundingClientRect().height })).filter((l) => l.h < 44));
        expect(low, 'targets under 44 px').toEqual([]);
        // The tap delay and its check are words and a button on the group's own ground, no panel of their own: the
        // words start where a row's switch does, the button ends where the rows do, and the two are level, in a row
        // no taller than the button.
        const tapRow = () => dialog.locator('.tap-check').evaluate((row) => {
            // (The words themselves, not the box they are in, which may be as tall as the button.)
            const text = document.createRange();
            text.selectNodeContents(row.querySelector('.delay')!);
            const words = text.getBoundingClientRect(), button = row.querySelector('button')!.getBoundingClientRect();
            const above = row.closest('.fields')!.querySelector('.switch')!, itsSwitch = above.querySelector('input')!.getBoundingClientRect();
            const beside = words.bottom > button.top && words.top < button.bottom;
            return { tall: row.getBoundingClientRect().height, ground: getComputedStyle(row).backgroundColor, wordsStart: Math.round(words.left - itsSwitch.left),
                button: beside ? `beside the words, level with them (${Math.abs((words.top + words.bottom) / 2 - (button.top + button.bottom) / 2) <= 1}), ending ${Math.round(above.getBoundingClientRect().right - button.right)} px short of the rows' end`
                    : `under the words by ${Math.round(button.top - words.bottom)} px, starting ${Math.round(button.left - words.left)} px from where they start` };
        });
        expect(await tapRow(), 'the tap delay and its check, on a computer').toEqual({ tall: 44, ground: 'rgba(0, 0, 0, 0)', wordsStart: 0, button: 'beside the words, level with them (true), ending 0 px short of the rows\' end' });
        // All of it is in view with nothing to scroll in each of these windows: a computer's, a laptop's and a
        // projector's with the browser's own bars round the page (the dialog fitted a window 602 px tall before it was
        // restyled, and then needed one of 695), a tablet's on its side and upright, and one just wider than a phone.
        // Done is in the first row, level with the dialog's name and at the row's end, a target 44 px tall.
        const fit = () => dialog.evaluate((d) => {
            const cols = d.querySelector('.cols')!, done = d.querySelector('.actions button')!.getBoundingClientRect(), title = d.querySelector('h2')!.getBoundingClientRect(), box = d.getBoundingClientRect();
            return { dialogScrolls: d.scrollHeight - d.clientHeight, columnsScroll: cols.scrollHeight - cols.clientHeight, inWindow: box.top >= 0 && box.bottom <= innerHeight,
                doneLevel: Math.abs((done.top + done.bottom) / 2 - (title.top + title.bottom) / 2) <= 1, doneAtTheEnd: done.left > title.right && box.right - done.right <= 26, doneTall: done.height };
        });
        const FITS = { dialogScrolls: 0, columnsScroll: 0, inWindow: true, doneLevel: true, doneAtTheEnd: true, doneTall: 44 };
        // On a computer it is 568 px tall: 10 px less than before it was restyled (578), and 103 less than restyled
        // with Done as a foot (671). Every row, gap and edge in its taller column is in that figure.
        expect(Math.round(await dialog.evaluate((d) => d.getBoundingClientRect().height)), 'the dialog\'s height at 1280 x 720').toBe(568);
        for (const [width, height] of [[1280, 720], [1366, 602], [1280, 600], [1024, 700], [701, 800], [768, 1024]]) {
            await page.setViewportSize({ width, height });
            expect(await fit(), `all of it in view at ${width} x ${height}`).toEqual(FITS);
        }
        // In a window too short for the four groups it is the columns that scroll, under the row with Done in it,
        // which stays where it is. A setting reached by the keyboard is brought wholly into view with nothing over it.
        // (Done was a foot that stayed in view over the last settings: "Check the tap timing" lay under it, and
        // stayed there when Tab reached it.)
        await page.setViewportSize({ width: 900, height: 600 });
        const short = await fit();
        expect([short.dialogScrolls, short.columnsScroll > 0, short.inWindow, short.doneLevel, short.doneTall], 'at 900 x 600 the columns scroll and the dialog does not').toEqual([0, true, true, true, 44]);
        const doneAt = () => dialog.getByRole('button', { name: 'Done' }).evaluate((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.top), document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === b]; });
        const doneWas = await doneAt();
        expect(doneWas[1], 'Done can be pressed').toBe(true);
        // Every stop of the keyboard, forwards and then back, here and in a wider window that is shorter. Each setting
        // reached is in view whole: its row with its words, and 7 px round what has the focus, which is its ring,
        // inside the columns' edges; and nothing is over it. (Two settings were tried, each given the focus by the
        // test and each at the columns' own end. Tab from "Check the tap timing" on to the next column's first row
        // left that row's top 8 px, and its ring's top side, above the columns' edge.)
        const reached = () => page.evaluate(() => {
            const at = document.activeElement as HTMLElement, cols = document.querySelector('.settings .cols')!.getBoundingClientRect();
            if (!at.closest('.cols')) return { what: at.tagName === 'BUTTON' ? at.textContent! : at.tagName, whole: true, ringed: true, clear: true, box: false };
            const row = at.closest('label') ?? at, r = row.getBoundingClientRect(), own = at.getBoundingClientRect();
            return { what: (row.textContent ?? '').trim().slice(0, 24), whole: r.top >= cols.top - 0.5 && r.bottom <= cols.bottom + 0.5, ringed: own.top - 7 >= cols.top - 0.5 && own.bottom + 7 <= cols.bottom + 0.5,
                clear: document.elementFromPoint((r.left + r.right) / 2, r.bottom - 3)!.closest('label, button') === row, box: at.classList.contains('cols') };
        });
        for (const [width, height] of [[900, 600], [1280, 560]]) {
            await page.setViewportSize({ width, height });
            expect((await fit()).columnsScroll, `the columns scroll at ${width} x ${height}`).toBeGreaterThan(0);
            const doneBefore = await doneAt();
            await dialog.getByRole('checkbox').first().focus();
            const walk: Awaited<ReturnType<typeof reached>>[] = [];
            for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 26; i++) { await page.keyboard.press(key); walk.push(await reached()); }
            expect(walk.filter((s) => !s.whole || !s.ringed || !s.clear).map((s) => s.what), `${width} x ${height}: settings reached by Tab and left cut by the columns' edge, or under something`).toEqual([]);
            expect(walk.filter((s) => s.box).length, 'the scrolling box itself is no stop').toBe(0);
            expect(new Set(walk.map((s) => s.what)).size, 'the stops reached: the settings, the tap check and Done').toBeGreaterThanOrEqual(13);
            // (At 1280 x 560 this compared where Done is with where Done is, and could not fail.)
            expect([doneBefore[1], await doneAt()], `and Done has not moved, nor gone under anything, at ${width} x ${height}`).toEqual([true, doneBefore]);
            if (width === 900) expect(doneBefore, 'at 900 x 600 Done is where it was before the columns were scrolled').toEqual(doneWas);
        }
        await page.setViewportSize({ width: 900, height: 600 });
        expect(await doneAt(), 'Done is where it was at 900 x 600').toEqual(doneWas);
        // A wide window shorter still (a phone on its side, a laptop's window zoomed in): the columns scroll and the
        // dialog itself does not, so the row Done is in cannot be scrolled out of view. (The groups' names for a
        // screen reader, which are not seen, were placed by the dialog and not by the columns. They stayed where
        // they were as the columns scrolled, and the lowest of them made the dialog scroll too, by up to 51 px.)
        for (const [width, height] of [[800, 360], [720, 360], [731, 343], [1000, 336]]) {
            await page.setViewportSize({ width, height });
            const low = await fit();
            expect([low.dialogScrolls, low.columnsScroll > 0, low.inWindow, low.doneTall], `at ${width} x ${height} the columns scroll and the dialog does not`).toEqual([0, true, true, 44]);
            expect(await dialog.evaluate((d) => { d.scrollTop = 99; const moved = d.scrollTop; d.scrollTop = 0; return moved; }), `asked to scroll at ${width} x ${height}, the dialog stays`).toBe(0);
        }
        await page.setViewportSize({ width: 768, height: 1024 });
        expect(await dialog.locator('label').evaluateAll((ls) => ls.filter((l) => l.getBoundingClientRect().height < 44).length), 'targets on a tablet').toBe(0);
        // In a column too narrow for the tap delay's words and its button side by side, the button stands under them.
        expect(await tapRow(), 'the tap delay and its check, on a tablet held upright').toMatchObject({ wordsStart: 0, button: 'under the words by 6 px, starting 0 px from where they start' });
        // (A letter's own ink may stand a pixel or two outside its line; a word that does not fit stands out by far more.)
        const clipped = () => dialog.locator('.card, summary, .switch').evaluateAll((els) => els.filter((e) => {
            if (!e.checkVisibility()) return false;
            // What is in it (its words and its drawing, not the tick on a chosen card's corner) against its own box.
            const range = document.createRange();
            range.selectNodeContents(e);
            const inside = range.getBoundingClientRect(), box = e.getBoundingClientRect();
            return inside.left < box.left - 1 || inside.right > box.right + 1 || inside.top < box.top - 2 || inside.bottom > box.bottom + 2;
        }).map((e) => e.textContent!.trim().slice(0, 24)));
        expect(await clipped(), 'no words run out of their card, on a tablet').toEqual([]);
        expect(await dialog.getByRole('radio', { name: 'Steady' }).evaluate((el) => getComputedStyle(el.nextElementSibling!).flexDirection), 'a speed\'s chevrons over its word in a narrow column').toBe('column');
        await page.setViewportSize({ width: 1280, height: 720 });
        expect(await clipped(), 'nor on a computer').toEqual([]);
        expect(await dialog.getByRole('radio', { name: 'Steady' }).evaluate((el) => getComputedStyle(el.nextElementSibling!).flexDirection), 'beside it where there is room').toBe('row');
        // On a screen this wide a group's name opens nothing. The keyboard does not stop on it, a press on it does
        // nothing, and to a screen reader it is no button (the group is named by its legend, or by the name its choices
        // are labelled with). It was a stop for Tab that shut its group at Enter, and no pointer could open it again.
        const handles = dialog.locator('details.group > summary');
        expect(await handles.evaluateAll((ss) => ss.map((h) => [h.getAttribute('tabindex'), h.getAttribute('aria-hidden')])), 'a group\'s name: no stop, no button').toEqual(Array(4).fill(['-1', 'true']));
        expect(await dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => g.querySelector('legend')?.textContent ?? document.getElementById(g.querySelector('[role="radiogroup"]')!.getAttribute('aria-labelledby')!)!.textContent)),
            'each group still has its name for a screen reader').toEqual(['What is seen', 'Tempo', 'What is heard', 'Pitch: where do is']);
        await dialog.getByRole('checkbox').first().focus();
        const stops: string[] = [];
        for (let i = 0; i < 26; i++) { await page.keyboard.press('Tab'); stops.push(await page.evaluate(() => { const at = document.activeElement!; return at.tagName === 'BUTTON' ? `BUTTON ${at.textContent}` : at.tagName; })); }
        expect(stops.filter((tag) => tag === 'SUMMARY'), 'Tab goes round the whole dialog and never stops on a group\'s name').toEqual([]);
        expect([...new Set(stops.filter((tag) => tag.startsWith('BUTTON')))], 'and it does go round: the tap check and Done are reached, and are its only buttons').toEqual(['BUTTON Check the tap timing', 'BUTTON Done']);
        await handles.evaluateAll((ss) => ss.forEach((h) => (h as HTMLElement).click()));
        await page.evaluate(() => new Promise((done) => setTimeout(done, 150)));
        expect(await dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => (g as HTMLDetailsElement).open)), 'a press on a group\'s name shuts nothing').toEqual([true, true, true, true]);
    });

    test('the teaching settings on a phone: the groups are drawers, one open at a time; shut they are tiles two to a row; and each one open is all in view at 390 x 800, as it was', async ({ page }) => {
        // With a switch and a list for the key, each drawer open fit a 390 x 800 screen (460, 702 and 632 px of 776).
        // The two ways for do with their drawings and the eight keys are taller than a list, so where do is has a
        // drawer of its own, and the shut drawers stand two to a row.
        await page.setViewportSize({ width: 390, height: 800 });
        await open(page, '#pitch/perception/bells');
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
        const NAMES = ['What is seen', 'Tempo', 'What is heard', 'Pitch: where do is'];
        const groups = () => dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => {
            const r = g.getBoundingClientRect(), s = g.querySelector('summary')!.getBoundingClientRect();
            return { open: (g as HTMLDetailsElement).open, x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), handle: Math.round(s.height) };
        }));
        const inView = () => dialog.evaluate((d) => ({ scrolls: d.scrollHeight - d.clientHeight, bottom: d.getBoundingClientRect().bottom <= innerHeight,
            done: (() => { const b = d.querySelector('.actions button')!.getBoundingClientRect(); return b.bottom <= innerHeight && b.top >= 0; })() }));
        const clipped = () => dialog.locator('.card, summary, .switch').evaluateAll((els) => els.filter((e) => {
            if (!e.checkVisibility()) return false;
            // What is in it (its words and its drawing, not the tick on a chosen card's corner) against its own box.
            const range = document.createRange();
            range.selectNodeContents(e);
            const inside = range.getBoundingClientRect(), box = e.getBoundingClientRect();
            return inside.left < box.left - 1 || inside.right > box.right + 1 || inside.top < box.top - 2 || inside.bottom > box.bottom + 2;
        }).map((e) => e.textContent!.trim().slice(0, 24)));
        const low = () => dialog.locator('label, summary').evaluateAll((ls) => ls.filter((l) => l.checkVisibility() && l.getBoundingClientRect().height < 44).map((l) => l.textContent!.trim().slice(0, 24)));
        // Where each drawer stands with each one open: whole rows, or two to a row. The open one has the whole width,
        // and so has the other of its pair, so no tile stands beside a gap.
        const ROWS: Record<string, string[][]> = {
            'What is seen': [['What is seen'], ['Tempo'], ['What is heard', 'Pitch: where do is']],
            'Tempo': [['What is seen'], ['Tempo'], ['What is heard', 'Pitch: where do is']],
            'What is heard': [['What is seen', 'Tempo'], ['What is heard'], ['Pitch: where do is']],
            'Pitch: where do is': [['What is seen', 'Tempo'], ['What is heard'], ['Pitch: where do is']],
        };
        for (const name of NAMES) {
            const handle = dialog.locator('summary', { hasText: name });
            if (name !== 'What is seen') await handle.click();   // the first is open as the dialog opens
            // (The one that was open is shut as the page hears of the other's opening: a moment later.)
            await expect.poll(async () => (await groups()).map((g) => g.open), { message: `${name} open, and only it` }).toEqual(NAMES.map((n) => n === name));
            const now = await groups();
            const rows = [...new Set(now.map((g) => g.y))].sort((a, b) => a - b).map((y) => now.map((g, i) => ({ ...g, name: NAMES[i] })).filter((g) => g.y === y).sort((a, b) => a.x - b.x));
            expect(rows.map((row) => row.map((g) => g.name)), `${name} open: the rows`).toEqual(ROWS[name]);
            for (const row of rows) {
                expect(row[0].x, 'a row starts at the left').toBe(rows[0][0].x);
                expect(row[row.length - 1].right, 'and ends at the right: no tile beside a gap').toBe(rows[0][rows[0].length - 1].right);
            }
            expect(await inView(), `${name} open: all of it in view, nothing to scroll`).toEqual({ scrolls: 0, bottom: true, done: true });
            expect(await clipped(), `${name} open: no words run out of their card`).toEqual([]);
            expect(await low(), `${name} open: targets under 44 px`).toEqual([]);
        }
        // The foot Done is in has the dialog's own ground, so what scrolls under it does not show through, and Done is
        // at its right-hand end, 14 px in.
        expect(await dialog.evaluate((d) => {
            const foot = d.querySelector('form > .actions')!, done = foot.querySelector('button')!.getBoundingClientRect(), f = foot.getBoundingClientRect();
            return { ground: getComputedStyle(foot).backgroundColor === getComputedStyle(d).backgroundColor && !/rgba\(.*, 0\)$|transparent/.test(getComputedStyle(foot).backgroundColor), fromTheRight: Math.round(f.right - done.right), fromTheLeft: Math.round(done.left - f.left) > 100 };
        }), 'the foot on a phone').toEqual({ ground: true, fromTheRight: 14, fromTheLeft: true });
        // The three speeds have their chevrons over their words here: side by side they were wider than their card.
        await dialog.locator('summary', { hasText: 'Tempo' }).click();
        expect(await dialog.getByRole('radio', { name: 'Steady' }).evaluate((el) => getComputedStyle(el.nextElementSibling!).flexDirection)).toBe('column');
        // A drawer is opened and shut by the keyboard as by a press, and the settings in it are reached.
        const heard = dialog.locator('summary', { hasText: 'What is heard' });
        await heard.focus();
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await groups()).map((g) => g.open)).toEqual([false, false, true, false]);
        await page.keyboard.press('Tab');
        await expect(dialog.getByRole('checkbox', { name: 'Let it be heard again before answering' })).toBeFocused();
        // Two drawers opened one straight after the other, before the page has heard of either opening: the one opened
        // last is the one open, and it stays so once the page has heard of both. Each is opened by a press, or with
        // no press at all (as a browser's find-in-page opens one), in every pairing. (The others were shut when the
        // page heard of an opening, so an earlier drawer's news shut a later one. This pull request's own check did
        // it twice on a slow machine: with a press and a key, and with a press and an opening that was no press.
        // Here the two are done as two presses are, each finished before the next, and with nothing let in between
        // them: no timing in it. The last four pairs are done in one go, as only a page's own script can: there the
        // one opened last is still the one left open.)
        const PAIRS = [
            [1, 2, 'pp', 'apart'], [3, 0, 'pp', 'apart'], [1, 3, 'op', 'apart'], [0, 1, 'po', 'apart'], [2, 0, 'oo', 'apart'], [3, 2, 'po', 'apart'],
            [0, 1, 'oo', 'in one go'], [2, 3, 'pp', 'in one go'], [0, 2, 'po', 'in one go'], [1, 0, 'op', 'in one go'], [1, 3, 'pp', 'apart'],
        ] as const;
        for (const [first, second, how, when] of PAIRS) {
            // A press on an open drawer would shut it, and prove nothing here. Done in one go, the second is as the
            // first left it, so it has to be shut beforehand too.
            const before = (await groups()).map((g) => g.open);
            expect([before[first], when === 'in one go' && before[second]], `${NAMES[first]} is shut before it is opened${when === 'in one go' ? `, and ${NAMES[second]} too` : ''}`).toEqual([false, false]);
            await dialog.evaluate(async (d, [a, b, ways, apart]) => {
                const drawers = [...d.querySelectorAll<HTMLDetailsElement>('details.group')];
                const open = (i: number, way: string) => { if (way === 'p') drawers[i].querySelector('summary')!.click(); else drawers[i].open = true; };
                open(a, ways[0]);
                // What a page does at once after a press is done here (its small jobs); the news of the opening is not.
                if (apart) await Promise.resolve();
                open(b, ways[1]);
            }, [first, second, how, when === 'apart'] as const);
            const said = `${NAMES[first]} (${how[0] === 'p' ? 'pressed' : 'opened with no press'}) then ${NAMES[second]} (${how[1] === 'p' ? 'pressed' : 'opened with no press'}), ${when}`;
            expect((await groups()).map((g) => g.open), `${said}: the second is open, and only it`).toEqual(NAMES.map((_, i) => i === second));
            await page.evaluate(() => new Promise((done) => setTimeout(done, 150)));
            expect((await groups()).map((g) => g.open), `${said}: still so when the page has heard of both`).toEqual(NAMES.map((_, i) => i === second));
        }
        // The open drawer pressed shuts it, and none opens in its place.
        await dialog.locator('summary', { hasText: NAMES[3] }).click();
        await expect.poll(async () => (await groups()).map((g) => g.open), { message: 'the open one pressed: all four shut' }).toEqual([false, false, false, false]);
        // An opening that is no press (a browser's find-in-page opens a drawer on what it finds): the others are shut
        // by the time the opening is done, with nothing waited for. (This is the step that failed on a slow machine:
        // the press before it was still to be heard of, and its news shut the drawer opened here.)
        await dialog.locator('summary', { hasText: NAMES[0] }).click();
        await expect.poll(async () => (await groups()).map((g) => g.open), { message: 'a press: that drawer, and only it' }).toEqual([true, false, false, false]);
        await dialog.evaluate((d) => { d.querySelectorAll<HTMLDetailsElement>('details.group')[1].open = true; });
        expect((await groups()).map((g) => g.open), 'opened without a press: the others are shut').toEqual([false, true, false, false]);
        await page.evaluate(() => new Promise((done) => setTimeout(done, 150)));
        expect((await groups()).map((g) => g.open), 'and still so a moment later').toEqual([false, true, false, false]);
        // A change to a drawer that is no opening is no news of one. Here a mark is put on the open drawer in the turn
        // another is opened, and after it: the one opened is still the one left open.
        await dialog.evaluate((d) => { const drawers = d.querySelectorAll<HTMLDetailsElement>('details.group'); drawers[2].open = true; drawers[1].setAttribute('data-marked', ''); });
        expect((await groups()).map((g) => g.open), 'a drawer opened, then the one that was open changed in some other way: the one opened is open').toEqual([false, false, true, false]);
        await dialog.evaluate((d) => d.querySelectorAll('details.group')[1].removeAttribute('data-marked'));
        expect((await groups()).map((g) => g.open), 'and the mark taken off again changes nothing').toEqual([false, false, true, false]);
        // Made wide while it is open, all four are open; made narrow again (a window narrowed, or the page zoomed in),
        // the first only, and all of it is in view.
        const stopsOf = () => dialog.locator('details.group > summary').evaluateAll((ss) => ss.map((h) => [h.getAttribute('tabindex'), h.getAttribute('aria-hidden')]));
        expect(await stopsOf(), 'here a group\'s name is what opens it: a stop for the keyboard, and a button').toEqual(Array(4).fill([null, null]));
        await page.setViewportSize({ width: 1280, height: 720 });
        await expect.poll(async () => (await groups()).map((g) => g.open), { message: 'wide: all four' }).toEqual([true, true, true, true]);
        expect(await stopsOf(), 'wide: a group\'s name opens nothing, and is no stop').toEqual(Array(4).fill(['-1', 'true']));
        await page.setViewportSize({ width: 390, height: 800 });
        await expect.poll(async () => (await groups()).map((g) => g.open), { message: 'narrow again: the first only' }).toEqual([true, false, false, false]);
        expect(await stopsOf(), 'narrow again: stops and buttons once more').toEqual(Array(4).fill([null, null]));
        expect(await inView()).toEqual({ scrolls: 0, bottom: true, done: true });
        // Made wide and narrow again with the focus on a setting: the drawer that setting is in is the one left open,
        // and the focus is still on it. (The first drawer was left open whatever had the focus: a key that had it
        // was shut away, the focus was on nothing, and the next Tab went to Done.)
        const openOnes = () => expect.poll(async () => (await groups()).map((g) => g.open));
        await dialog.locator('summary', { hasText: NAMES[3] }).click();
        await openOnes().toEqual([false, false, false, true]);
        const keyF = dialog.getByRole('radio', { name: 'F', exact: true });
        await keyF.focus();
        await page.setViewportSize({ width: 1280, height: 720 });
        await openOnes().toEqual([true, true, true, true]);
        await expect(keyF, 'wide: the focus has not moved').toBeFocused();
        await page.setViewportSize({ width: 390, height: 800 });
        await openOnes().toEqual([false, false, false, true]);
        await expect(keyF, 'narrow again: where do is is open, and the focus is still on F').toBeFocused();
        // Made wide with the focus on a drawer's name, which is no stop there and hidden from a screen reader: the
        // focus goes on to the first setting under that name; of a few choices, to the one chosen, which is where
        // the keyboard stops among them. (It went to the first of the three speeds, Slow, with Steady chosen.)
        await dialog.locator('summary', { hasText: NAMES[1] }).click();
        await openOnes().toEqual([false, true, false, false]);
        await expect(dialog.locator('summary', { hasText: NAMES[1] })).toBeFocused();
        await page.setViewportSize({ width: 1280, height: 720 });
        await expect(dialog.getByRole('radio', { name: 'Steady' }), 'the first setting under Tempo: of its three speeds, the one chosen').toBeFocused();
        expect(await page.evaluate(() => document.activeElement!.closest('[aria-hidden="true"]')), 'the focus is on nothing hidden from a screen reader').toBeNull();
        await page.setViewportSize({ width: 390, height: 800 });
        await openOnes().toEqual([false, true, false, false]);

        // On the narrowest phone a drawer can be taller than the screen: the dialog scrolls, under the foot Done is
        // in. A setting reached by the keyboard is brought clear of the foot ("Check the tap timing" stopped 45 px
        // under it, and so does a setting in a browser zoomed in until the page is this narrow).
        await page.setViewportSize({ width: 320, height: 640 });
        expect(await dialog.evaluate((d) => d.scrollHeight - d.clientHeight), 'Tempo open at 320 x 640: more than the screen holds').toBeGreaterThan(40);
        await dialog.evaluate((d) => { d.scrollTop = 0; });
        expect((await inView()).done, 'before anything is scrolled Done is in view: it is a foot that stays').toBe(true);
        await dialog.getByRole('checkbox', { name: 'Quicker answers score more (shows a speed bar)' }).focus();
        await page.keyboard.press('Tab');
        const tapCheck = dialog.getByRole('button', { name: 'Check the tap timing' });
        await expect(tapCheck).toBeFocused();
        expect(await tapCheck.evaluate((b) => Math.round(b.closest('dialog')!.querySelector('form > .actions')!.getBoundingClientRect().top - b.getBoundingClientRect().bottom)), 'the tap check, reached by Tab: clear of the foot').toBeGreaterThanOrEqual(0);
        // Scrolled to its end, the foot is at the dialog's own foot still, with the last drawer above it.
        expect(await dialog.evaluate((d) => {
            d.scrollTop = d.scrollHeight;
            const foot = d.querySelector('form > .actions')!.getBoundingClientRect(), last = [...d.querySelectorAll('details.group')].at(-1)!.getBoundingClientRect();
            return [Math.round(d.getBoundingClientRect().bottom - foot.bottom), last.bottom <= foot.top + 0.5];
        }), 'scrolled to the end: the foot at the dialog\'s foot (inside its 3 px edge), the last drawer above it').toEqual([3, true]);
        // Here the form is as tall as what is in it, and it is the dialog that scrolls: the form is not held to the
        // screen's height as it is on a wide screen. (This browser keeps the foot in its place either way. The rule
        // is that a foot which stays is held inside the box it belongs to, and that box is then the whole form.)
        expect(await dialog.evaluate((d) => getComputedStyle(d.querySelector('form')!).maxHeight), 'the form\'s greatest height on a phone').toBe('none');

        // No rule of the page's styles names :has() in a list with a selector that does not. A browser that does not
        // know :has() drops every selector of such a list: the open drawer's whole width was in one, and it would
        // have been half the width there.
        expect(await page.evaluate(() => {
            const parts = (list: string) => { const out: string[] = []; let depth = 0, from = 0; [...list].forEach((ch, i) => { if (ch === '(') depth++; else if (ch === ')') depth--; else if (ch === ',' && depth === 0) { out.push(list.slice(from, i)); from = i + 1; } }); return [...out, list.slice(from)]; };
            const found: string[] = [], plain: string[] = [];
            let rules = 0;
            const walk = (list: CSSRuleList) => { for (const rule of list) {
                if (rule instanceof CSSStyleRule) {
                    rules++;
                    const each = parts(rule.selectorText);
                    if (each.some((s) => s.includes(':has(')) && !each.every((s) => s.includes(':has('))) found.push(rule.selectorText);
                    // The rule such a browser is left with: the open drawer alone, the whole width.
                    if (rule.selectorText === '.settings .group[open]') plain.push(rule.style.gridColumn);
                }
                if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
            } };
            for (const sheet of document.styleSheets) walk(sheet.cssRules);
            return { found, plain, looked: rules > 100, has: [...document.styleSheets].some((sheet) => [...sheet.cssRules].some((r) => r.cssText.includes(':has('))) };
        }), 'lists that mix :has() with plain selectors; and the open drawer\'s own rule').toEqual({ found: [], plain: ['1 / -1'], looked: true, has: true });
    });

    test('the teaching settings shut, opened and shut again before the page hears of the first shutting: the page is drawn again each time, and never under settings that are open', async ({ page }) => {
        // A browser tells a page that a dialog has shut with its next picture of the page, which is after any amount
        // of the page's own work. Here the settings are opened and shut inside one turn of the page, so the news of
        // one shutting has not come when the next is made. (The page kept a mark, "drawn", from one shutting until
        // that news: the second shutting found it up and drew nothing. A check on a machine that drew late met it.)
        await page.setViewportSize({ width: 1280, height: 720 });
        await open(page, '#pitch');
        expect(await page.evaluate(() => {
            const out: { shut: boolean; drawnAgain: boolean; focused: boolean }[] = [];
            for (let i = 0; i < 3; i++) {
                document.querySelector<HTMLElement>('.open-settings')!.click();
                const d = document.querySelector<HTMLDialogElement>('dialog.settings:not(.check)')!, old = document.querySelector('.open-settings')!;
                if (i === 1) d.dispatchEvent(new Event('cancel', { cancelable: true })); else d.querySelector<HTMLElement>('form > .actions button')!.click();
                const now = document.querySelector('.open-settings')!;
                out.push({ shut: !d.open, drawnAgain: now !== old && !old.isConnected, focused: document.activeElement === now });
            }
            return out;
        }), 'three shuttings in one turn: by Done, by Escape, by Done').toEqual(Array.from({ length: 3 }, () => ({ shut: true, drawnAgain: true, focused: true })));
        // The news of those three comes now, with nothing open: the page is not drawn a fourth time.
        expect(await page.evaluate(() => new Promise((done) => {
            const b = document.querySelector('.open-settings')!;
            requestAnimationFrame(() => setTimeout(() => done({ stillThePages: b.isConnected, focused: document.activeElement === b }), 30));
        })), 'not drawn again when the news comes').toEqual({ stillThePages: true, focused: true });

        // News of a shutting that comes while the settings are open again is of the earlier one. Nothing is drawn
        // under the open settings then; the page is drawn as these are shut. (Drawn under them, it would have been
        // counted as this opening's, and what was changed in it left undrawn.) The page's own listener hears the
        // news before this one, which was added after it.
        expect(await page.evaluate(() => new Promise((done) => {
            const press = () => document.querySelector<HTMLElement>('.open-settings')!.click();
            press();
            const d = document.querySelector<HTMLDialogElement>('dialog.settings:not(.check)')!;
            d.querySelector<HTMLElement>('form > .actions button')!.click();          // shut: its news is on the way
            press();                                                                    // and open again before it comes
            const mine = document.querySelector('.open-settings')!;
            d.addEventListener('close', () => {
                const atNews = document.querySelector('.open-settings')!;
                const openStill = d.open, drawnUnder = atNews !== mine;
                d.querySelector<HTMLElement>('form > .actions button')!.click();
                const now = document.querySelector('.open-settings')!;
                done({ openStill, drawnUnder, drawnAsTheyShut: now !== atNews && !atNews.isConnected, focused: document.activeElement === now });
            }, { once: true });
        })), 'news of an earlier shutting, heard with the settings open again').toEqual({ openStill: true, drawnUnder: false, drawnAsTheyShut: true, focused: true });
    });

    test('the teaching settings and the keyboard: they open on the first setting and shut back onto their button; on a small phone what Tab reaches is clear of the foot, its words too; a drawer\'s name has the page\'s ring @smoke', async ({ page }) => {
        const opener = page.getByRole('button', { name: 'Teaching settings', exact: true });
        const dialog = page.locator('dialog.settings:not(.check)'), check = page.locator('dialog.settings.check');
        const focused = () => page.evaluate(() => { const at = document.activeElement as HTMLElement; return { tag: at.tagName, name: (at.closest('label')?.textContent ?? at.textContent ?? '').trim().slice(0, 30), type: at.getAttribute('type'), hidden: at.getAttribute('aria-hidden'), stop: at.getAttribute('tabindex'), box: at.className }; });
        const openByKey = async () => { await opener.focus(); await page.keyboard.press('Enter'); await expect(dialog).toBeVisible(); };
        const ring = () => page.evaluate(() => { const c = getComputedStyle(document.activeElement!); return `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor} ${c.outlineOffset}`; });

        // A computer. The focus is on the first setting as the dialog opens. (Left to the browser it was on the first
        // group's name, which on a wide screen is no stop and is hidden from a screen reader.)
        await page.setViewportSize({ width: 1280, height: 720 });
        await open(page, '#pitch');
        await openByKey();
        expect(await focused(), 'opened: the focus is on the first setting').toEqual({ tag: 'INPUT', name: 'Light each card as it sounds', type: 'checkbox', hidden: null, stop: null, box: '' });
        expect(await ring(), 'ringed, as the keyboard opened it').toMatch(/^solid 4px /);
        // Shut, the focus is back on the button that opened them. (The page is drawn again when they shut, and the
        // focus was left on its title.)
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(opener, 'shut by Escape: the focus is back on the button').toBeFocused();
        await openByKey();
        await dialog.getByRole('button', { name: 'Done' }).click();
        await expect(opener, 'shut by Done: back on the button').toBeFocused();
        await page.keyboard.press('Tab');
        expect((await focused()).tag, 'and Tab goes on from there, to the first activity').toBe('A');
        // Both are done in the turn that shuts the dialog, not a moment later when the page hears that it has shut: in
        // between, the focus was on the old button of a page not yet drawn again, and a key pressed then was undone.
        // Shut here by a press on Done and by what Escape sends, each inside one turn of the page, and read at once.
        for (const how of ['Done', 'Escape'] as const) {
            await openByKey();
            expect(await page.evaluate((by) => {
                const d = document.querySelector<HTMLDialogElement>('dialog.settings:not(.check)')!, old = document.querySelector('.open-settings')!;
                if (by === 'Done') d.querySelector<HTMLElement>('form > .actions button')!.click(); else d.dispatchEvent(new Event('cancel', { cancelable: true }));
                const now = document.querySelector('.open-settings')!;
                (window as unknown as { settingsButton: Element }).settingsButton = now;
                return { shut: !d.open, drawnAgain: now !== old && !old.isConnected, focused: document.activeElement === now };
            }, how), `shut by ${how}, in the same turn`).toEqual({ shut: true, drawnAgain: true, focused: true });
            // And once only. When the page then hears that the dialog has shut, that button is still the page's, with
            // the focus: drawn a second time, it would be a new one, and a key pressed in between undone again.
            expect(await page.evaluate(() => new Promise((done) => setTimeout(() => { const b = (window as unknown as { settingsButton: Element }).settingsButton; done({ stillThePages: b.isConnected, focused: document.activeElement === b }); }, 60))),
                `shut by ${how}: not drawn a second time when the page hears of it`).toEqual({ stillThePages: true, focused: true });
        }
        // Shut in some other way (here by the page's own script), the page is drawn again when it hears of it, and
        // the focus is on its new button then.
        await openByKey();
        const old = await opener.elementHandle();
        await dialog.evaluate((d) => (d as HTMLDialogElement).close());
        await expect.poll(() => old!.evaluate((el) => el.isConnected), { message: 'shut by script: the page is drawn again, with a new button' }).toBe(false);
        await expect(opener, 'and the focus is on it').toBeFocused();

        // Enter held down is one press. A key held repeats. On Done it shut the settings and then, the focus being
        // back on their button, opened them, and shut them, for as long as it was held: nine key-downs opened them
        // four times. Held on the button it opened and shut them in turn. One held key here, nine key-downs, from each
        // of three places; the dialog is opened by the page at most once.
        await page.evaluate(() => {
            const real = HTMLDialogElement.prototype.showModal, w = window as unknown as { opened: number };
            w.opened = 0;
            HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { w.opened++; real.call(this); };
        });
        for (const from of ['Done', 'a setting', 'the button'] as const) {
            if (from === 'the button') await opener.focus();
            else { await openByKey(); await (from === 'Done' ? dialog.getByRole('button', { name: 'Done' }) : dialog.getByRole('checkbox').first()).focus(); }
            await page.evaluate(() => { (window as unknown as { opened: number }).opened = 0; });
            const seen: boolean[] = [];
            for (let i = 0; i < 9; i++) { await page.keyboard.down('Enter'); seen.push(await dialog.evaluate((d: HTMLDialogElement) => d.open)); }
            await page.keyboard.up('Enter');
            const opens = from === 'the button';
            expect([seen, await page.evaluate(() => (window as unknown as { opened: number }).opened)], `Enter held on ${from}: the settings are ${opens ? 'opened' : 'shut'} once and left so`).toEqual([Array(9).fill(opens), opens ? 1 : 0]);
            if (opens) await page.keyboard.press('Escape');
            await expect(opener).toBeFocused();
        }

        // A window whose columns scroll. (There the focus was on the scrolling box itself, which opened still scrolled
        // to where it was last left.)
        await page.setViewportSize({ width: 900, height: 600 });
        await openByKey();
        const cols = dialog.locator('.cols');
        await cols.evaluate((c) => { c.scrollTop = c.scrollHeight; });
        expect(await cols.evaluate((c) => c.scrollTop), 'the columns, scrolled to their end').toBeGreaterThan(30);
        await page.keyboard.press('Escape');
        await expect(opener).toBeFocused();
        await openByKey();
        expect([await cols.evaluate((c) => c.scrollTop), (await focused()).name], 'opened again: the columns at their top, the focus on the first setting').toEqual([0, 'Light each card as it sounds']);
        await page.keyboard.press('Escape');
        await expect(opener).toBeFocused();

        // A phone. The first drawer's name is a button there, and is where the dialog opens; it is ringed as Done is.
        // (It had the browser's own ring, 1 px, and not the page's.)
        await page.setViewportSize({ width: 390, height: 800 });
        await openByKey();
        expect(await focused(), 'on a phone: the first drawer\'s name').toMatchObject({ tag: 'SUMMARY', name: 'What is seen', hidden: null, stop: null });
        const nameRing = await ring();
        await dialog.getByRole('button', { name: 'Done' }).focus();
        expect([nameRing, /^solid 4px .* 3px$/.test(nameRing)], 'a drawer\'s name is ringed as Done is').toEqual([await ring(), true]);
        await page.keyboard.press('Escape');
        await expect(opener).toBeFocused();

        // A small phone, and a window zoomed in until it is as small. Every stop of the keyboard in the open drawer is
        // clear of the foot Done is in, and its row is too, with its words. (A switch was brought clear and its words
        // were not: at 320 x 480 "Reduce animation: nothing grows or slides..." kept its last two lines under the foot.)
        // And its ring is: the 7 px round what has the focus are clear of the foot and of the dialog's top edge. (A
        // drawer's name brought to the top, as Tab comes round from Done at 667 x 375, had the top side of its ring
        // cut: it stood 3 px from the edge.) The keyboard goes all the way round and round again, and then back the
        // same way, which is when a stop is brought in at the top.
        for (const [width, height] of [[320, 480], [320, 256], [667, 375]]) {
            await page.setViewportSize({ width, height });
            await openByKey();
            const stops: { what: string; under: number; over: number; ringUnder: number; ringOver: number }[] = [];
            for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 30; i++) {
                await page.keyboard.press(key);
                const at = await page.evaluate(() => {
                    const a = document.activeElement as HTMLElement, d = document.querySelector('dialog.settings:not(.check)')!;
                    if (!a.closest('details')) return null;
                    const row = (a.closest('label') ?? a).getBoundingClientRect(), own = a.getBoundingClientRect(), foot = d.querySelector('form > .actions')!.getBoundingClientRect();
                    // The top of what the dialog shows: inside its own edge, which cuts what is under it.
                    const top = d.getBoundingClientRect().top + d.clientTop;
                    return { what: ((a.closest('label') ?? a).textContent ?? '').trim().slice(0, 24), under: Math.round(row.bottom - foot.top), over: Math.round(top - row.top), ringUnder: Math.round(own.bottom + 7 - foot.top), ringOver: Math.round(top - (own.top - 7)) };
                });
                if (at) stops.push(at);
            }
            expect(stops.filter((s) => s.under > 0 || s.over > 0 || s.ringUnder > 0 || s.ringOver > 0), `at ${width} x ${height}: stops left under the foot or above the dialog's top, they or their ring`).toEqual([]);
            // And brought to the top by the browser itself, as find-in-page brings a thing, and as another browser may
            // bring what the keyboard reaches where this one centres it: a drawer's name has its ring's 7 px inside
            // the dialog's edge, and brought to the foot it has them over Done's.
            const edges = await dialog.evaluate((d) => {
                const top = d.getBoundingClientRect().top + d.clientTop, foot = () => d.querySelector('form > .actions')!.getBoundingClientRect().top;
                return [...d.querySelectorAll<HTMLElement>('details.group > summary')].map((name) => {
                    name.scrollIntoView({ block: 'start' });
                    const over = Math.round(name.getBoundingClientRect().top - top);
                    name.scrollIntoView({ block: 'end' });
                    return { over, under: Math.round(foot() - name.getBoundingClientRect().bottom) };
                });
            });
            expect(edges.filter((e) => e.over < 7 || e.under < 7), `at ${width} x ${height}: a drawer's name brought to the top and to the foot, and the room for its ring (${JSON.stringify(edges)})`).toEqual([]);
            expect(stops.map((s) => s.what), `at ${width} x ${height}: the stops tried`).toEqual(expect.arrayContaining(['Light each card as it so', 'Show the words on these ', 'Reduce animation: nothin']));
            await page.keyboard.press('Escape');
            await expect(opener).toBeFocused();
        }
        // A press is another matter. A switch that is partly under the foot, pressed on what shows of it, is turned,
        // and nothing moves: the press gives it the focus as the button goes down, and a row brought into view then
        // is gone from under the pointer before the button comes up, with the press lost. (Each press is made at a
        // place on the screen, button down and then up: asked to press a thing, the test's own tools scroll it into
        // view first.) Three rows, the second with its cards under its words, each with a part of it above the foot.
        for (const [width, height, row, shown] of [[320, 256, 0, 14], [320, 256, 0, 24], [320, 256, 1, 30], [360, 400, 2, 40]] as const) {
            await page.setViewportSize({ width, height });
            await opener.click();
            const at = await dialog.evaluate((d, [row, shown]) => {
                const label = d.querySelectorAll<HTMLElement>('details[open] .switch')[row], foot = d.querySelector('form > .actions')!;
                d.scrollTop += label.getBoundingClientRect().top + shown - foot.getBoundingClientRect().top;
                const r = label.getBoundingClientRect(), f = foot.getBoundingClientRect(), box = label.querySelector('input')!.getBoundingClientRect();
                const x = (box.left + box.right) / 2, y = f.top - 3;
                return { shown: Math.round(f.top - r.top), under: Math.round(r.bottom - f.top), x, y, onTheSwitch: document.elementFromPoint(x, y) === label.querySelector('input'), was: label.querySelector('input')!.checked, scrolledTo: d.scrollTop };
            }, [row, shown] as const);
            expect([at.shown, at.under > 0, at.onTheSwitch], `${width} x ${height}, row ${row}: ${shown} px of it above the foot, the rest under, and its switch at the place to be pressed`).toEqual([shown, true, true]);
            await page.mouse.move(at.x, at.y);
            await page.mouse.down();
            await page.mouse.up();
            const then = await dialog.evaluate((d, row) => { const input = d.querySelectorAll<HTMLElement>('details[open] .switch')[row].querySelector('input')!; return { turned: input.checked, focused: document.activeElement === input, moved: d.scrollTop }; }, row);
            expect([then.turned, then.focused, then.moved - at.scrolledTo], `${width} x ${height}, row ${row} with ${shown} px showing, its switch pressed: turned, with the focus, and nothing moved`).toEqual([!at.was, true, 0]);
            await dialog.evaluate((d, row) => d.querySelectorAll<HTMLElement>('details[open] .switch')[row].querySelector('input')!.click(), row);
            await page.keyboard.press('Escape');
            await expect(opener).toBeFocused();
        }

        // Narrowed while the tap-timing check is open over the settings. The drawer left open is Tempo's, where the
        // check's button is, and the focus comes back to that button when the check is shut. (The first drawer was
        // left open, the button was shut away in another, and the focus came back to nothing.)
        await page.setViewportSize({ width: 844, height: 600 });
        await openByKey();
        await dialog.getByRole('button', { name: 'Check the tap timing' }).click();
        await expect(check).toBeVisible();
        await page.setViewportSize({ width: 390, height: 800 });
        await expect.poll(() => dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => (g as HTMLDetailsElement).open)), { message: 'narrowed with the check open: Tempo\'s drawer, and only it' }).toEqual([false, true, false, false]);
        await check.getByRole('button', { name: 'Done' }).click();
        await expect(check).toBeHidden();
        await expect(dialog.getByRole('button', { name: 'Check the tap timing' }), 'the check shut: the focus is back on its button').toBeFocused();
    });

    test('on a small phone a choice reached by an arrow key is clear of the foot too, it and its ring @smoke', async ({ page }) => {
        // What Tab reaches is brought into view whole (the test above). A choice among a few is reached by an arrow
        // from the one beside it, and where a browser does not say that a ring is due there (WebKit), the page did not
        // bring it in either: the fifth key, at the start of the second row, was left partly under the foot Done is in.
        const opener = page.getByRole('button', { name: 'Teaching settings', exact: true });
        const dialog = page.locator('dialog.settings:not(.check)');
        const at = () => page.evaluate(() => {
            const a = document.activeElement as HTMLInputElement, d = document.querySelector('dialog.settings:not(.check)')!;
            const row = (a.closest('label') ?? a).getBoundingClientRect(), foot = d.querySelector('form > .actions')!.getBoundingClientRect();
            const top = d.getBoundingClientRect().top + d.clientTop;
            return {
                what: `${a.name} ${(a.closest('label')?.textContent ?? '').trim()}`, chosen: a.checked,
                under: Math.max(0, Math.round(row.bottom - foot.top)), over: Math.max(0, Math.round(top - row.top)),
                ringUnder: Math.max(0, Math.round(row.bottom + 7 - foot.top)), ringOver: Math.max(0, Math.round(top - (row.top - 7))),
            };
        });
        for (const [width, height] of [[320, 480], [360, 640]]) {
            await page.setViewportSize({ width, height });
            await open(page, '#pitch');
            await opener.focus();
            await page.keyboard.press('Enter');
            await expect(dialog).toBeVisible();
            // Pitch's drawer, opened by its name with the keyboard, and Tab on to the keys.
            const name = dialog.locator('details.group > summary').nth(3);
            await name.focus();
            await page.keyboard.press('Enter');
            await expect.poll(() => dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => (g as HTMLDetailsElement).open))).toEqual([false, false, false, true]);
            let on = '';
            for (let i = 0; i < 8 && !on.startsWith('key '); i++) { await page.keyboard.press('Tab'); on = (await at()).what; }
            expect(on, 'Tab reaches the keys').toMatch(/^key /);
            // Along the keys by the arrow: each is chosen as it is reached, and each is clear of the foot and of the
            // dialog's top, with the 7 px of its ring.
            const seen: Awaited<ReturnType<typeof at>>[] = [];
            for (let i = 0; i < 7; i++) { await page.keyboard.press('ArrowRight'); seen.push(await at()); }
            expect(new Set(seen.map((s) => s.what)).size, `${width} x ${height}: seven keys, one after another`).toBe(7);
            expect(seen.every((s) => s.what.startsWith('key ') && s.chosen), 'each a key, chosen as it is reached').toBe(true);
            expect(seen.filter((s) => s.under || s.over || s.ringUnder || s.ringOver), `${width} x ${height}: keys reached by an arrow and left under the foot or over the top, they or their ring`).toEqual([]);
            await page.keyboard.press('Escape');
            // The next size starts as this one did, with no key chosen, so that Tab reaches the first key and the arrow
            // goes along all eight. Left as it is, the last key is the one chosen: the arrow goes round from it to the
            // first in Chromium and Firefox, and stays on it in WebKit, where a group of choices has two ends.
            await page.evaluate(() => localStorage.clear());
        }
    });

    test('the teaching settings are fitted to the width the window has as they open and as it changes size, whether or not the browser has yet said that it changed', async ({ page }) => {
        // A browser tells a page that its width changed a moment after it did, and a query the page kept from before
        // is not brought up to date until then. WebKit opened the settings in that moment, straight after a window was
        // narrowed, as a wide screen's: on a group's name that was no button, with every group open. Here the page is
        // never told: a query answers with the width at the time it was asked, the test's, and no news follows it.
        await page.addInitScript(() => {
            const real = window.matchMedia.bind(window);
            (window as any).phone = false;
            window.matchMedia = (query: string) => {
                if (query !== '(max-width: 700px)') return real(query);
                const asked = (window as any).phone as boolean;
                return { media: query, matches: asked, addEventListener() { /* no news */ }, removeEventListener() { /* none to end */ } } as unknown as MediaQueryList;
            };
        });
        await open(page, '#pitch/perception/bells');
        const opener = page.getByRole('button', { name: 'Teaching settings', exact: true });
        const dialog = page.locator('dialog.settings:not(.check)');
        const state = () => dialog.evaluate((d) => {
            const at = document.activeElement as HTMLElement;
            return {
                open: [...d.querySelectorAll<HTMLDetailsElement>('details.group')].map((g) => g.open),
                names: [...d.querySelectorAll('details.group > summary')].map((n) => `${n.getAttribute('tabindex')} ${n.getAttribute('aria-hidden')}`),
                focus: `${at.tagName} ${(at.closest('label')?.textContent ?? at.textContent ?? '').trim().slice(0, 28)}`,
            };
        });
        const width = (phone: boolean, told: boolean) => page.evaluate(([p, t]) => { (window as any).phone = p; if (t) window.dispatchEvent(new Event('resize')); }, [phone, told]);
        const pressName = (i: number) => dialog.evaluate((d, n) => d.querySelectorAll<HTMLElement>('details.group > summary')[n].click(), i);
        const WIDE = { open: [true, true, true, true], names: Array(4).fill('-1 true'), focus: 'INPUT Light each card as it sounds' };
        const PHONE = { open: [true, false, false, false], names: Array(4).fill('null null') };

        await opener.click();
        expect(await state(), 'a wide screen: every group open, no name a button, the focus on the first setting').toEqual(WIDE);
        await page.keyboard.press('Escape');

        // The window is a phone's width now, and nothing has said so: the settings open as a phone's.
        await width(true, false);
        await opener.click();
        expect(await state(), 'opened at a phone\'s width: one drawer open, each name a button, the first of them where the dialog opens').toEqual({ ...PHONE, focus: 'SUMMARY What is seen' });
        // A name is a button there: pressed, its drawer opens and the other shuts.
        await pressName(1);
        await expect.poll(async () => (await state()).open, 'a press on a name opens its drawer and shuts the other').toEqual([false, true, false, false]);
        await page.keyboard.press('Escape');

        // And the other way: wide again, and nothing has said so. They open as a wide screen's. (Fitted at opening
        // only where the window was narrow, they opened as the phone's they were last: this was not tried.)
        await width(false, false);
        await opener.click();
        expect(await state(), 'opened at a wide screen\'s width after a phone\'s').toEqual(WIDE);
        await page.keyboard.press('Escape');
        await width(true, false);

        // Wide again while they are open, and the page told only that the window changed size.
        await opener.click();
        await width(false, true);
        expect(await state(), 'made wide while open').toEqual(WIDE);
        // A name is no button there: pressed, nothing shuts.
        await pressName(1);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
        expect((await state()).open, 'a press on a name does nothing on a wide screen').toEqual([true, true, true, true]);
        // And a phone's width again while open: the drawer left open is the one the focus is in.
        await width(true, true);
        expect(await state(), 'made narrow while open').toEqual({ ...PHONE, focus: WIDE.focus });
        // A change of size that leaves the width a phone's fits nothing again: the drawer a person opened stays open,
        // though the focus is in another. (Fitted again at every change of size, a phone turned or a keyboard coming
        // up shut the drawer that was open and opened the first: this was not tried.) Told of a change, and then a
        // real one, of the window's height alone.
        await pressName(3);
        await expect.poll(async () => (await state()).open, 'the last drawer opened by its name').toEqual([false, false, false, true]);
        await width(true, true);
        await page.setViewportSize({ width: 1280, height: 956 });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
        expect(await state(), 'the window changed size and is still a phone\'s width: the drawer opened stays open').toMatchObject({ ...PHONE, open: [false, false, false, true] });
    });

    test('the teaching settings with a tap delay measured: its longer words take two lines beside the button, and the dialog is no taller', async ({ page }) => {
        // "Tap delay: 120 ms, allowed for" is some 50 px longer than "Tap delay: not checked". In a window 1000 to 1027
        // px wide the button dropped under the words; the dialog was then taller than a window 600 px tall shows, and
        // its columns scrolled. (The six sizes the dialog is held to were tried with no delay measured.)
        const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
        for (const [delay, says] of [[0, 'Tap delay: not checked'], [120, 'Tap delay: 120 ms, allowed for'], [-150, 'Tap delay: -150 ms, allowed for']] as const) {
            await page.setViewportSize({ width: 1010, height: 600 });
            await open(page, '#pitch');
            await page.evaluate((d) => localStorage.setItem('seesong.exercise.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('seesong.exercise.settings') ?? '{}'), tapDelay: d })), delay);
            await open(page, '#pitch');
            await page.getByRole('button', { name: 'Teaching settings', exact: true }).click();
            for (const width of [1000, 1010, 1027, 1028, 1280]) {
                await page.setViewportSize({ width, height: 600 });
                const m = await dialog.evaluate((d) => {
                    const cols = d.querySelector('.cols')!, row = d.querySelector('.tap-check')!, button = row.querySelector('button')!.getBoundingClientRect(), words = document.createRange();
                    words.selectNodeContents(row.querySelector('.delay')!);
                    const w = words.getBoundingClientRect();
                    return { says: row.querySelector('.delay')!.textContent, tall: Math.round(d.getBoundingClientRect().height), scrolls: [d.scrollHeight - d.clientHeight, cols.scrollHeight - cols.clientHeight], row: Math.round(row.getBoundingClientRect().height),
                        button: w.bottom > button.top && w.top < button.bottom && w.right <= button.left ? 'beside the words' : 'not beside the words', wordsInTheRow: w.top >= row.getBoundingClientRect().top - 2 && w.bottom <= row.getBoundingClientRect().bottom + 2 };
                });
                expect(m, `a delay of ${delay} ms at ${width} x 600`).toEqual({ says, tall: 568, scrolls: [0, 0], row: 44, button: 'beside the words', wordsInTheRow: true });
            }
        }
    });

    test('the teaching settings in the browser\'s own larger text, on a tablet: what they are for is clear of Done, on a row of its own where the first has no room for it, and the settings have most of the dialog', async ({ page }) => {
        await page.setViewportSize({ width: 768, height: 1024 });
        await open(page, '#rhythm');
        await page.getByRole('button', { name: 'Teaching settings', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
        await expect(dialog).toBeVisible();
        const browser = await page.context().newCDPSession(page);
        for (const standard of [16, 20, 24, 28, 32]) {
            await browser.send('Page.setFontSizes', { fontSizes: { standard } });
            for (const [width, height] of [[701, 1000], [768, 1024], [820, 1180], [1024, 768], [1280, 720]] as const) {
                await page.setViewportSize({ width, height });
                const { under, firstRow, share } = await dialog.evaluate((d) => {
                    const at = (part: string) => d.querySelector(part)!.getBoundingClientRect(), of = document.createRange();
                    of.selectNodeContents(d.querySelector('form > .note')!);
                    const done = at('form > .actions button'), title = at('h2');
                    const lines = [...of.getClientRects()];
                    return {
                        under: lines.filter((l) => l.left < done.right && done.left < l.right && l.top < done.bottom && done.top < l.bottom).length,
                        firstRow: lines[0].top < title.bottom,
                        share: at('.cols').height / d.getBoundingClientRect().height,
                    };
                });
                const size = `${width} x ${height}, the browser's text at ${standard} px`;
                expect(under, `${size}: lines of it that lie under Done`).toBe(0);
                expect(share, `${size}: how much of the dialog the settings have`).toBeGreaterThan(0.65);
                if (standard === 16) expect(firstRow, `${size}: one row, as it was`).toBe(true);
            }
        }
    });

    test('the three tempos to choose from: each word is inside the edges of its own card at every size of the browser\'s text, and in ordinary text the three are side by side in every window', async ({ page }) => {
        const browser = await page.context().newCDPSession(page);
        for (const standard of [16, 20, 24, 28, 32]) {
            await browser.send('Page.setFontSizes', { fontSizes: { standard } });
            for (const [width, height] of [[320, 568], [360, 640], [390, 844], [600, 960], [768, 1024], [999, 700], [1000, 700], [1024, 768], [1280, 720]] as const) {
                await page.setViewportSize({ width, height });
                await open(page, '#rhythm');
                await page.getByRole('button', { name: 'Teaching settings', exact: true }).click();
                const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
                const group = dialog.locator('details.group').filter({ has: page.locator('.speeds') });
                if (!await group.evaluate((g: HTMLDetailsElement) => g.open)) await group.locator('summary').click();
                await expect(group.locator('.speeds .card').first()).toBeVisible();
                const cards = await group.locator('.speeds .card').evaluateAll((all) => all.map((card) => {
                    const box = card.getBoundingClientRect(), words = document.createRange(), edge = parseFloat(getComputedStyle(card).borderLeftWidth);
                    words.selectNodeContents([...card.childNodes].reverse().find((n) => n.textContent!.trim() !== '')!);
                    const word = words.getBoundingClientRect();
                    return { says: words.toString().trim(), top: Math.round(box.top), out: Math.max(box.left + edge - word.left, word.right - (box.right - edge)) };
                }));
                const size = `${width} x ${height}, the browser's text at ${standard} px`;
                expect(cards.map((c) => c.says), size).toEqual(['Slow', 'Steady', 'Quick']);
                expect(cards.filter((c) => c.out > 0.5), `${size}: words that come out of their card`).toEqual([]);
                if (standard === 16) expect(cards.map((c) => c.top), `${size}: side by side`).toEqual(Array(3).fill(cards[0].top));
            }
        }
    });

    // KD116, found by a third reading of this work and not mended. It is on the site as it stands, and was before
    // this work. Where the window is too short for the check's parts one over another and too narrow for the pad to
    // stand beside the words (a phone 320 px wide and under about 500 px tall; a small phone on its side), the words
    // that say what to do are squeezed into a box shorter than they are and their last line lies under the pad.
    test.fail('the tap-timing check in a window both small and narrow: the words that say what to do are clear of the pad', {
        tag: ['@known-defect', '@KD116', '@C17'],
        annotation: {
            type: 'known-defect',
            description: 'The check is a column that may not be taller than the window, and the one part of it that may shrink is the line that says what to do (.status, min-height 1.5em): its words overflow it, over the pad. Mended for a window 560 px wide or more by standing the pad beside the words; under that width there is no room beside them. The mend is a choice of what gives way (a scroll that cuts Start and Done, a foot that stays, or the note left out), which is the owner\'s.',
        },
    }, async ({ page }) => {
        for (const [width, height] of [[320, 480], [320, 400], [480, 320]] as const) {
            await page.setViewportSize({ width, height });
            await open(page, '#pitch');
            await page.getByRole('button', { name: 'Teaching settings', exact: true }).click();
            const settings = page.locator('dialog.settings:not(.check)');
            await settings.locator('summary', { hasText: 'Tempo' }).click();
            await settings.getByRole('button', { name: 'Check the tap timing' }).click();
            const check = page.locator('dialog.settings.check');
            await expect(check).toBeVisible();
            const under = await check.evaluate((d) => { const says = document.createRange(); says.selectNodeContents(d.querySelector('.status')!); return Math.round(says.getBoundingClientRect().bottom - d.querySelector('.pad')!.getBoundingClientRect().top); });
            expect(under, `${width} x ${height}: the words' last line, against the top of the pad`).toBeLessThanOrEqual(0);
        }
    });

    test('the tap-timing check: Start and Done side by side, as they were; in a window too short for its parts one over another, the pad stands beside the words', async ({ page }) => {
        const check = page.locator('dialog.settings.check');
        const openCheck = async (width: number, height: number) => {
            await page.setViewportSize({ width, height });
            await open(page, '#pitch');
            await page.getByRole('button', { name: 'Teaching settings', exact: true }).click();
            const settings = page.locator('dialog.settings:not(.check)');
            if (width <= 700) await settings.locator('summary', { hasText: 'Tempo' }).click();
            await settings.getByRole('button', { name: 'Check the tap timing' }).click();
            await expect(check).toBeVisible();
        };
        const look = () => check.evaluate((d) => {
            const box = d.getBoundingClientRect(), r = (e: Element | Range) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
            const says = document.createRange();
            says.selectNodeContents(d.querySelector('.status')!);
            const words = r(says), pad = r(d.querySelector('.pad')!), buttons = [...d.querySelectorAll('.actions button')].map(r), parts = [...d.children].map(r);
            const start = getComputedStyle(d.querySelector('.actions button')!);
            return {
                scrolls: d.scrollHeight - d.clientHeight, scrolledTo: d.scrollTop, inside: parts.every((p) => p.left >= box.left - 0.5 && p.right <= box.right + 0.5 && p.top >= box.top - 0.5 && p.bottom <= box.bottom + 0.5), inWindow: box.top >= 0 && box.bottom <= innerHeight,
                // The words that say what to do, against the pad: over each other anywhere, or not.
                wordsOverThePad: words.left < pad.right && words.right > pad.left && words.top < pad.bottom && words.bottom > pad.top,
                pad: words.right <= pad.left ? 'beside the words' : pad.top >= words.bottom ? 'under the words' : 'elsewhere', padWide: Math.round(pad.right - pad.left),
                buttons: buttons.length === 2 && Math.abs(buttons[0].top - buttons[1].top) < 1 && buttons[1].left > buttons[0].right ? 'side by side' : 'not side by side', button: [start.paddingLeft, start.fontSize, Math.round(buttons[0].bottom - buttons[0].top)],
                // The title's words, the words that say what to do and the two buttons, each against the middle of the
                // three; and the pad against the middle of the dialog's height, and against a circle.
                offCentre: (() => {
                    const name = document.createRange();
                    name.selectNodeContents(d.querySelector('h2')!);
                    const mids = [r(name), words, { left: buttons[0].left, right: buttons[1].right }].map((b) => (b.left + b.right) / 2);
                    return Math.round(Math.max(...mids) - Math.min(...mids));
                })(),
                padOffTheMiddle: Math.round(Math.abs((pad.top + pad.bottom) / 2 - (box.top + box.bottom) / 2)), padRound: Math.abs((pad.right - pad.left) - (pad.bottom - pad.top)) < 1,
            };
        });
        // One over another, as it was, where there is room: the pad under the words.
        for (const [width, height] of [[1280, 720], [768, 1024], [390, 800], [320, 640]] as const) {
            await openCheck(width, height);
            expect(await look(), `${width} x ${height}`).toMatchObject({ scrolls: 0, scrolledTo: 0, inside: true, inWindow: true, wordsOverThePad: false, pad: 'under the words', buttons: 'side by side', button: ['20px', '16px', 48] });
        }
        // A phone on its side, and a short window on a computer. (One over another there, the words that say what to
        // do were squeezed into a box shorter than they are, and their last line lay under the pad: by 10 px at
        // 844 x 390 and by 18 at 640 x 360.) Nothing scrolls, and the dialog opens where it starts: at 640 x 360 it
        // opened scrolled 5 px, by a rule meant for the foot of the settings, which it has not got.
        for (const [width, height] of [[844, 390], [800, 360], [667, 375], [640, 360], [1280, 400]] as const) {
            await openCheck(width, height);
            const m = await look();
            expect(m, `${width} x ${height}`).toMatchObject({ scrolls: 0, scrolledTo: 0, inside: true, inWindow: true, wordsOverThePad: false, pad: 'beside the words', buttons: 'side by side', button: ['20px', '16px', 48] });
            expect(m.padWide, `the pad is still a big target at ${width} x ${height}`).toBeGreaterThanOrEqual(100);
            // The words' column is centred as the whole dialog was: its title, its words and its buttons on one middle.
            // The pad is a circle, level with the middle of the dialog.
            expect([m.offCentre <= 2, m.padOffTheMiddle <= 2, m.padRound], `centred, ${width} x ${height}: the column's parts off one middle by ${m.offCentre} px, the pad off the dialog's by ${m.padOffTheMiddle} px`).toEqual([true, true, true]);
        }
        // Where the one gives way to the other: a window 480 px tall or less that is 560 px wide or more.
        for (const [width, height, pad] of [[560, 480, 'beside the words'], [559, 480, 'under the words'], [560, 481, 'under the words']] as const) {
            await openCheck(width, height);
            expect([(await look()).pad, (await look()).wordsOverThePad], `${width} x ${height}`).toEqual([pad, false]);
        }
        // A small upright window, where the check is taller than the screen: it opens with the pad, which has the
        // focus, brought into view and no further. (A rule that keeps the settings' rows clear of their foot took in
        // the check as well, which has no foot: what has the focus there was brought 76 px higher than it need be.)
        // Its words are not read here: in a window this small they lie under the pad, which is KD116, below.
        await openCheck(320, 400);
        const small = await check.evaluate((d) => { const box = d.getBoundingClientRect(), pad = d.querySelector('.pad')!.getBoundingClientRect(); return { scrolls: d.scrollHeight - d.clientHeight > 40, padHasTheFocus: document.activeElement === d.querySelector('.pad'), padInView: pad.top >= box.top && pad.bottom <= box.bottom, underThePad: Math.round(box.bottom - pad.bottom) }; });
        expect([small.scrolls, small.padHasTheFocus, small.padInView], 'at 320 x 400 the check scrolls, and opens on the pad, in view').toEqual([true, true, true]);
        expect(small.underThePad, 'with the pad at the foot of what is shown, not 76 px above it').toBeLessThan(40);
    });

    test('the teaching settings in the other looks: more contrast is black and white with the same colours; forced colours give the system\'s own tick box; with less motion a switch does not slide', async ({ page }) => {
        await open(page, '#pitch/perception/bells');
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
        const light = dialog.getByRole('checkbox', { name: 'Light each card as it sounds' });
        const steady = dialog.getByRole('radio', { name: 'Steady' });
        const card = () => steady.evaluate((el) => { const c = getComputedStyle(el.nextElementSibling!), disc = getComputedStyle(el.nextElementSibling!, '::before'); return [c.backgroundColor, c.color, c.borderTopColor, disc.content === 'none' ? 'none' : disc.backgroundColor]; });
        const slide = () => light.evaluate((el) => getComputedStyle(el).transitionDuration);
        // As it is: a switch slides, briefly.
        expect(await slide()).toMatch(/0\.12s/);

        await page.emulateMedia({ contrast: 'more' });
        // The colours are the ordinary look's, on black: every one of them stands out from black by 4.5 to 1 or more
        // (the teal by 7 or more), so a person who asks for more contrast keeps the colours that say what is what.
        const TEAL = `rgb(${[1, 3, 5].map((i) => parseInt(SETTINGS_ON.slice(i, i + 2), 16)).join(', ')})`;
        const chosen = await card();
        expect(chosen, 'chosen: white on black, with a teal edge and a teal tick').toEqual(['rgb(0, 0, 0)', 'rgb(255, 255, 255)', TEAL, TEAL]);
        expect(contrastRatio(parseColour(chosen[2]), parseColour(chosen[0])), 'the chosen card\'s teal edge on its own black, as the page shows them').toBeGreaterThanOrEqual(7);
        // Reached by the keyboard (switched off and on again), the switch's ring is yellow too.
        await light.press('Space');
        await light.press('Space');
        expect(await light.evaluate((el) => { const c = getComputedStyle(el); return [c.outlineStyle, c.outlineColor]; }), 'the ring').toEqual(['solid', 'rgb(255, 255, 0)']);
        await expect.poll(() => light.evaluate((el) => getComputedStyle(el).backgroundColor), { message: 'on: the teal' }).toBe(TEAL);
        const edges = await dialog.locator('details.group').evaluateAll((gs) => gs.map((g) => [getComputedStyle(g).backgroundColor, getComputedStyle(g).borderTopColor, getComputedStyle(g).borderLeftColor, getComputedStyle(g.querySelector('summary .pic')!).backgroundColor]));
        const OWN = [2, 1, 4, 0].map((bell) => `rgb(${[1, 3, 5].map((i) => parseInt(BELL_COLOURS[bell].slice(i, i + 2), 16)).join(', ')})`);
        expect(edges, 'each group black with a white edge, its top edge and its drawing\'s ground in its own colour').toEqual(OWN.map((own) => ['rgb(0, 0, 0)', own, 'rgb(255, 255, 255)', own]));
        for (const [ground, top] of edges) expect(contrastRatio(parseColour(top), parseColour(ground)), `a group's top edge, ${top}, on its ground, ${ground}, as the page shows them`).toBeGreaterThanOrEqual(4.5);
        // Pointed at, a row, a card that is not chosen and the tap check stay as they are (each turned the ordinary
        // look's purple), and a chosen card stays black.
        const groundOf = (el: ReturnType<typeof dialog.locator>) => el.evaluate((e) => getComputedStyle(e).backgroundColor);
        const slowCard = dialog.locator('.speeds .pick').filter({ hasText: 'Slow' }), steadyCard = dialog.locator('.speeds .pick').filter({ hasText: 'Steady' });
        for (const [what, pointAt, shown, ground] of [
            ['a row', dialog.locator('.switch').first(), dialog.locator('.switch').first(), 'rgb(18, 18, 18)'],
            ['a card not chosen', slowCard.locator('input'), slowCard.locator('.card'), 'rgb(18, 18, 18)'],
            ['the chosen card', steadyCard.locator('input'), steadyCard.locator('.card'), 'rgb(0, 0, 0)'],
            ['the tap check', dialog.locator('.check-timing'), dialog.locator('.check-timing'), 'rgb(18, 18, 18)'],
        ] as const) {
            await page.mouse.move(2, 2);
            expect(await groundOf(shown), `${what}, as it is`).toBe(ground);
            await pointAt.hover();
            expect(await pointAt.evaluate((el) => el.matches(':hover')), `${what} is pointed at`).toBe(true);
            expect(await groundOf(shown), `${what}, pointed at`).toBe(ground);
        }
        await page.mouse.move(2, 2);
        const pairs = await dialog.evaluate((d) => {
            const ground = (el: Element): string => { for (let e: Element | null = el; e; e = e.parentElement) { const bg = getComputedStyle(e).backgroundColor; if (!/rgba\(.*, 0\)$|transparent/.test(bg)) return bg; } return 'rgb(0, 0, 0)'; };
            return [...d.querySelectorAll<HTMLElement>('summary > span:not(.pic), .switch > span:not(.on-these), .card, .card .sub, .group-label, .note, .delay, .check-timing')].map((el) => ({ what: el.textContent!.trim().slice(0, 28), colour: getComputedStyle(el).color, on: ground(el) }));
        });
        for (const p of pairs) expect(contrastRatio(parseColour(p.colour), parseColour(p.on)), `more contrast, ${p.what}: ${p.colour} on ${p.on}`).toBeGreaterThanOrEqual(7);
        // On a phone Done is a foot that stays in view over what scrolls under it: it is the dialog's own black (it was
        // left the ordinary look's purple).
        await page.setViewportSize({ width: 390, height: 800 });
        expect(await dialog.evaluate((d) => { const foot = getComputedStyle(d.querySelector('form > .actions')!); return [getComputedStyle(d).backgroundColor, foot.position, foot.backgroundColor]; }), 'the foot, where Done is on a phone')
            .toEqual(['rgb(18, 18, 18)', 'sticky', 'rgb(18, 18, 18)']);
        // And a drawer's name, reached by the keyboard there, has the yellow ring every other stop has (it had the
        // browser's own, 1 px and grey).
        await dialog.locator('details.group > summary').nth(1).focus();
        expect(await page.evaluate(() => { const c = getComputedStyle(document.activeElement!); return [document.activeElement!.tagName, c.outlineStyle, c.outlineWidth, c.outlineColor]; }), 'a drawer\'s name in the focus, with more contrast').toEqual(['SUMMARY', 'solid', '4px', 'rgb(255, 255, 0)']);
        await page.setViewportSize({ width: 1280, height: 720 });
        await expect.poll(() => dialog.locator('details.group').evaluateAll((gs) => gs.every((g) => (g as HTMLDetailsElement).open))).toBe(true);
        await page.emulateMedia({ contrast: null });

        await page.emulateMedia({ forcedColors: 'active' });
        expect(await light.evaluate((el) => { const c = getComputedStyle(el); return [c.appearance, c.width, c.height]; }), 'the system\'s own tick box').toEqual(['auto', '22px', '22px']);
        expect(await steady.evaluate((el) => getComputedStyle(el.nextElementSibling!).borderTopWidth), 'a chosen card has a thicker edge').toBe('4px');
        expect((await card())[3], 'and no drawn tick, which the system could not colour').toBe('none');
        expect(await dialog.getByRole('radio', { name: 'Slow' }).evaluate((el) => getComputedStyle(el.nextElementSibling!).borderTopWidth)).toBe('2px');
        // This look paints a ground behind each line of words. A way's name and the words under it stand 6 px apart,
        // so the ground of the second is not over the tail of a letter in the first.
        expect(await dialog.locator('.do-ways .card').evaluateAll((cs) => cs.map((c) => Math.round(c.querySelector('.sub')!.getBoundingClientRect().top - c.querySelector('b')!.getBoundingClientRect().bottom))), 'the room under each way\'s name')
            .toEqual([6, 6]);
        // A row's edge is whole in this look, in a row of two lines too. Read from a picture of the row: of the six
        // rows of pixels at its top, two are dark all the way over the words, and so are two of the six at its foot.
        // (The ground this look paints behind the words lay over half the 2 px edge, once a row of two lines was made
        // 44 px tall: one row of pixels was left of each edge.) The row is the size it was.
        const twoLines = dialog.locator('.switch', { hasText: 'Reduce animation' });
        const row = await twoLines.evaluate((el) => {
            const b = el.getBoundingClientRect(), words = document.createRange();
            words.selectNodeContents(el.querySelector('span')!);
            const w = words.getBoundingClientRect(), x = Math.floor(b.left), y = Math.floor(b.top) - 1;
            return { clip: { x, y, width: Math.ceil(b.right) - x, height: Math.ceil(b.bottom) + 1 - y }, tall: b.height, from: Math.ceil(w.left) + 2 - x, to: Math.floor(w.right) - 2 - x, lines: new Set([...words.getClientRects()].map((c) => Math.round(c.top))).size };
        });
        expect([row.lines, row.tall], 'a row of two lines, 48 px tall with its edge').toEqual([2, 48]);
        const png = (await page.screenshot({ clip: row.clip })).toString('base64');
        const edge = await page.evaluate(async ([data, from, to]) => {
            const im = new Image();
            im.src = `data:image/png;base64,${data}`;
            await im.decode();
            const c = document.createElement('canvas');
            c.width = im.width; c.height = im.height;
            const ctx = c.getContext('2d')!;
            ctx.drawImage(im, 0, 0);
            // Of a row of pixels, between where the words start and end: whether every one of them is dark.
            const dark = (y: number) => { const d = ctx.getImageData(from, y, to - from, 1).data; for (let i = 0; i < d.length; i += 4) if ((d[i] + d[i + 1] + d[i + 2]) / 3 >= 96) return false; return true; };
            const six = (start: number) => Array.from({ length: 6 }, (_, i) => dark(start + i)).filter(Boolean).length;
            return { top: six(0), foot: six(im.height - 6), wide: to - from };
        }, [png, row.from, row.to] as const);
        expect(edge.wide, 'the words are this wide, at least').toBeGreaterThan(200);
        expect([edge.top, edge.foot], 'rows of pixels that are edge all the way over the words: at the top, and at the foot').toEqual([2, 2]);
        // Forced colours and more contrast at once, which is what the themes that force colours mostly are. A row is
        // the size it is in either alone, with one edge. (More contrast gives a row a border, and this look an edge
        // drawn over it: with both, a row of two lines was 52 px tall, and the dialog 8 px taller.)
        const rows = () => dialog.evaluate((d) => ({ tall: [...new Set([...d.querySelectorAll<HTMLElement>('.switch')].map((r) => Math.round(r.getBoundingClientRect().height)))].sort((a, b) => a - b), border: getComputedStyle(d.querySelector('.switch')!).borderTopWidth, edge: getComputedStyle(d.querySelector('.switch')!).outlineWidth, dialog: Math.round(d.getBoundingClientRect().height) }));
        const forcedAlone = await rows();
        await page.emulateMedia({ forcedColors: 'active', contrast: 'more' });
        expect(await rows(), 'forced colours with more contrast: a row as it is with forced colours alone').toEqual(forcedAlone);
        expect([forcedAlone.tall, forcedAlone.border, forcedAlone.edge], 'which is 44 px, or 48 for two lines, with one edge of 2 px').toEqual([[44, 48], '0px', '2px']);
        await page.emulateMedia({ forcedColors: null, contrast: null });

        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect(await slide(), 'the computer asks for less motion').toBe('0s');
        await page.emulateMedia({ reducedMotion: null });
        expect(await slide()).toMatch(/0\.12s/);
        // And with the app's own Reduce animation, switched on here.
        await dialog.getByRole('checkbox', { name: 'Reduce animation: nothing grows or slides (on this device, in See Song too)' }).check();
        expect(await slide(), 'Reduce animation').toBe('0s');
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
        // A record kept while the stave could be coloured, as if every tune were in C, still says so. It is not read: a bell's colour is
        // a scale point, and do is scale point 1 wherever the key puts it, so the notes on the stave stay black.
        await keep(page, { staveColour: true, light: false });
        await enter(page, 'notation', 'dictation', 'stave', 1);
        await expect(choice(page, 'g4').locator('img')).toHaveAttribute('src', await drawn('g4'));
        const kept = await page.evaluate(() => (window as any).__seesongTest.exercises.settings());
        expect(kept, 'the rest of the record is kept').toMatchObject({ light: false });
        expect(kept).not.toHaveProperty('staveColour');
    });

    test('write the tune, answered wrongly: each right note with the pupil\'s drawn over it, see-through, so both shapes are seen @smoke', async ({ page }) => {
        await enter(page, 'notation', 'dictation', 'stave', 1);
        await page.locator('button.play').click();
        const r = await heardAll(page);
        // Every note after the first a wrong one.
        const chosen = r.sequence.map((id, i) => (i === 0 ? id : r.choices.find((c) => c !== id)!));
        for (const id of chosen.slice(1)) await choice(page, id).click();
        await expect(page.locator('.status')).toContainText('The right notes are shown, and yours too, fainter.');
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
        await expect(page.locator('.status')).toHaveText(new RegExp(`^Not yet: it was .*; yours is shown too, fainter\\.`));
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
        await expect(page.locator('.status')).toContainText('The right notes are shown, and yours too, fainter.');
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

    test('teaching settings are separate switches, kept on the device: no speed score, no lights, no hearing again, no words, reduce animation @smoke', async ({ page }) => {
        await open(page, '#pitch');
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const dialog = page.getByRole('dialog', { name: 'Teaching settings' });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('checkbox', { name: /colou?r/i }), 'nothing colours the stave notes: do is not C').toHaveCount(0);
        for (const name of ['Quicker answers score more (shows a speed bar)', 'Light each card as it sounds', 'Let it be heard again before answering', 'Show the words on these cards: the fruit characters, the hand signs and the stave notes'])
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

    test('a level\'s cards are as large as their page has room for, one size on a page: no row takes two lines that took one, and every page that was all in view still is', async ({ page }) => {
        // They took their size from the window's height alone: 40 px in a window 720 px tall and 30 px on a phone, on
        // pages half empty. That size is still the least they are.
        test.setTimeout(300_000);
        const PAGES = (['rhythm', 'pitch', 'notation'] as const).flatMap((area) => ACTIVITIES[area].flatMap((activity) => (area === 'rhythm' ? [''] : ['', '/pentatonic']).map((scale) => `#${area}/${activity.kind}/${activity.looks[0]}${scale}`)));
        expect(PAGES, 'every activity\'s levels, and each scale\'s').toHaveLength(15);
        const was = (height: number) => Math.min(50, Math.max(36, 0.055 * height));
        let withCards = 0;
        // A computer's window, a laptop's and a projector's with the browser's bars (600 px tall), one a pixel shorter,
        // a narrower one, a tablet upright, a phone on its side, and four phones upright (one a folding phone's
        // narrow cover, where it is the row's room that sets the size). Where a page was taller than its window
        // before the cards grew (the last three and the phone on its side), only the cards are looked at.
        for (const [width, height, allInView] of [[1920, 950, true], [1280, 720, true], [1280, 600, true], [1280, 599, true], [900, 600, true], [768, 1024, true], [844, 390, false], [390, 800, true], [344, 882, false], [360, 800, false], [320, 640, false]] as const) {
            await page.setViewportSize({ width, height });
            for (const hash of PAGES) {
                await open(page, hash);
                const at = `${hash} at ${width} x ${height}`;
                const m = await page.evaluate(() => ({
                    over: document.documentElement.scrollHeight - innerHeight, sideways: document.documentElement.scrollWidth - innerWidth,
                    levels: [...document.querySelectorAll('.level')].map((level) => {
                        const row = level.querySelector<HTMLElement>('.cards'), box = level.getBoundingClientRect();
                        const cards = row ? [...row.querySelectorAll('img')].map((img) => img.getBoundingClientRect()) : [];
                        return { row: row ? row.clientWidth : 0, gap: row ? parseFloat(getComputedStyle(row).columnGap) : 0, sizes: cards.map((c) => [c.width, c.height]), lines: new Set(cards.map((c) => Math.round(c.top))).size,
                            inside: cards.every((c) => c.left >= box.left && c.right <= box.right + 0.5 && c.bottom <= box.bottom + 0.5) };
                    }),
                }));
                expect(m.sideways, `no sideways scroll, ${at}`).toBeLessThanOrEqual(0);
                // Every level is in view with nothing to scroll, wherever it was before the cards grew.
                if (allInView) expect(m.over, `all of the page in view, ${at}`).toBeLessThanOrEqual(0);
                // On a phone 360 px wide and 800 tall one page was 10 px taller than the screen, and every other was
                // all in view. It is so still: the cards are taller there by what the gaps between the levels gave up.
                if (width === 360 && height === 800) expect(m.over, `no taller than it was, ${at}`).toBeLessThanOrEqual(hash === '#pitch/perception/bells/pentatonic' ? 10 : 0);
                const most = Math.max(...m.levels.map((level) => level.sizes.length));
                if (most === 0) {           // Keep the beat's levels have no cards, and were all in view at every size
                    expect(m.over, `all of the page in view, ${at}`).toBeLessThanOrEqual(0);
                    continue;
                }
                withCards++;
                const sizes = m.levels.flatMap((level) => level.sizes);
                const size = sizes[0][0];
                expect(sizes.every(([w, h]) => Math.abs(w - size) < 0.05 && Math.abs(h - size) < 0.05), `one size on the page, and square, ${at}`).toBe(true);
                expect(m.levels.every((level) => level.inside), `every card inside its level, ${at}`).toBe(true);
                // What the row of the level with the most cards holds on one line.
                const { row, gap } = m.levels.find((level) => level.sizes.length === most)!;
                const room = (row - (most - 1) * gap) / most;
                expect(gap, `between a level's cards, ${at}`).toBe(width > 700 ? 6 : 4);
                const expected = width > 700
                    // As large as there is room for, up to 64 px, and never less than they were; in a window under 600 px tall, as they were.
                    ? (height >= 600 ? Math.max(was(height), Math.min(room, 64)) : was(height))
                    // On a phone up to 38 px where the screen is tall enough (30 px on one 640 px tall, as they were), and never wider than there is room for.
                    : Math.min(Math.min(38, Math.max(30, 0.0435 * height)), room);
                expect(Math.abs(size - expected), `the cards are ${size} px, ${at}: ${expected.toFixed(1)} expected`).toBeLessThan(0.2);
                // No row takes two lines that took one: a level whose cards were one line at the size they had is one line still.
                for (const level of m.levels) if (level.sizes.length * was(height) + (level.sizes.length - 1) * gap <= level.row + 0.5 || width <= 700) expect(level.lines, `a level's ${level.sizes.length} cards on one line, ${at}`).toBe(1);
            }
        }
        expect(withCards, 'the pages with cards, at eleven sizes').toBe(154);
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

test.describe('an activity opens on its start: what to do, and one button @resources', () => {
    /** Every activity, in a look of its own, with how many rounds it has. */
    const ALL = [
        ['rhythm', 'pulse', 'beat', 4], ['rhythm', 'tap', 'characters', 4], ['rhythm', 'echo', 'syllables', 4],
        ['rhythm', 'perception', 'characters', 8], ['rhythm', 'dictation', 'syllables', 8],
        ['pitch', 'perception', 'bells', 8], ['pitch', 'dictation', 'hands', 8],
        ['notation', 'reading', 'pitches', 8], ['notation', 'perception', 'stave', 8], ['notation', 'dictation', 'stave', 8],
    ] as const;
    const TAPPED: readonly string[] = ['pulse', 'tap', 'echo'];
    /** What is on the page, in order: each thing in `main` that is not put away, by its class. */
    const onPage = (page: Page) => page.evaluate(() => [...document.querySelectorAll('main > *')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.className));
    const take = (page: Page) => page.evaluate(() => (window as any).__seesongTest.exercises.take() as { taps: number; collecting: boolean } | null);
    const whole = (page: Page, selector: string) => page.locator(selector).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= document.documentElement.clientWidth && r.width > 0;
    });

    test('every activity: its name, what to do in the words of its list, what the level holds, how many rounds, and Start; nothing of the round until Start is pressed @smoke', async ({ page }) => {
        test.setTimeout(240_000);
        expect(ALL.map(([area, kind]) => `${area} ${kind}`).sort(), 'every activity there is').toEqual((['rhythm', 'pitch', 'notation'] as const).flatMap((area) => ACTIVITIES[area].map((a) => `${area} ${a.kind}`)).sort());
        for (const [area, kind, look, rounds] of ALL) {
            const at = `${area} ${kind}`;
            const activity = ACTIVITIES[area].find((a) => a.kind === kind)!;
            const level = levelsOf(area, kind, look)[0];
            await enter(page, area, kind, look, 1);
            // The start: the bar, what to do, one button, and how long it is. Nothing else.
            expect(await onPage(page), at).toEqual(['bar', 'intro', 'actions', 'note rounds']);
            await expect(page.locator('main'), at).toHaveAttribute('data-ready', '');
            expect(await page.locator('.intro .how').evaluate((el) => el.textContent), `${at}: the words as they are written, to the letter`).toBe(activity.about);
            await expect(page.locator('.intro .what'), at).toHaveText(level.about);
            // What to do is a sentence to a line: no line is broken in the middle of one sentence to start the next.
            const sentences = activity.about.split(/(?<=[.?!])\s+/);
            await expect(page.locator('.intro .how span'), at).toHaveText(sentences);
            const tops = await page.locator('.intro .how span').evaluateAll((spans) => spans.map((sp) => Math.round(sp.getBoundingClientRect().top)));
            expect(tops.every((top, i) => i === 0 || top > tops[i - 1]), `${at}: each sentence starts a line of its own (${tops.join(', ')})`).toBe(true);
            await expect(page.locator('.rounds'), at).toHaveText(`${rounds} rounds`);
            await expect(page.locator('main button:visible'), at).toHaveCount(1);
            await expect(page.locator('main button:visible'), at).toHaveText('Start');
            // Start is described by what to do, for someone who is read the page.
            await expect(page.getByRole('button', { name: 'Start' }), at).toHaveAccessibleDescription(`${activity.about} ${level.about}`);
            // Nothing has begun, so the way back is "Back", to the levels; and nothing is scored or sounding.
            await expect(page.locator('main a:visible'), at).toHaveCount(1);
            await expect(page.getByRole('link', { name: 'Back' }), at).toHaveAttribute('href', new RegExp(`^#${area}/${kind}/${look}`));
            for (const part of ['.progress', '.status', TAPPED.includes(kind) ? '.pad' : '.choices']) await expect(page.locator(part), `${at} ${part}`).toBeHidden();
            await expect(page.locator('.status'), at).toHaveText('');
            const before = (await round(page))!;
            expect([before.heard, before.clock, before.answered], at).toEqual([-1, false, false]);
            if (TAPPED.includes(kind)) expect((await take(page))!.collecting, at).toBe(false);
            // As on every screen the title has the focus when it opens, and Start is the next stop: Tab, and Enter starts.
            await expect(page.locator('h1'), at).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(page.getByRole('button', { name: 'Start' }), at).toBeFocused();
            await page.keyboard.press('Enter');
            // The round is on the page and has begun; the start is gone, and the way back is "Stop".
            await expect(page.locator('main'), at).not.toHaveAttribute('data-ready', '');
            await expect(page.locator('.intro, .rounds'), at).toHaveCount(0);
            await expect(page.getByRole('link', { name: 'Stop' }), at).toBeVisible();
            await expect(page.getByRole('link', { name: 'Back' }), at).toHaveCount(0);
            await expect(page.locator('.progress .round'), at).toBeVisible();
            await expect(page.locator('.progress .round'), at).toHaveText(`Round 1 of ${rounds}`);
            await expect(page.locator(TAPPED.includes(kind) ? '.pad' : '.choices'), at).toBeVisible();
            await expect(page.getByRole('button', { name: 'Start' }), at).toHaveCount(0);
            // The button that was Start is no longer described by a start that is gone.
            await expect(page.locator('button.play'), at).toHaveCount(1);
            expect(await page.locator('button.play').getAttribute('aria-describedby'), at).toBeNull();
            if (TAPPED.includes(kind)) expect((await take(page))!.collecting, at).toBe(true);
            else if (kind === 'reading') await expect(page.locator('.slot.given img'), at).toHaveCount(1);
            else await expect.poll(async () => (await round(page))!.heard, { message: at, timeout: 20_000 }).toBeGreaterThanOrEqual(0);
        }
    });

    test('only a level opened is a start: the next round, the same round again, the same level again and the next level begin at once; a level opened again is a start again', async ({ page }) => {
        test.setTimeout(180_000);
        const tap = (taps: { at: number; up?: number }[]) => page.evaluate((t) => (window as any).__seesongTest.exercises.tap(t), taps);
        const begunAtOnce = async (what: string) => {
            await expect(page.locator('main'), what).not.toHaveAttribute('data-ready', '');
            await expect(page.locator('.intro'), what).toHaveCount(0);
            await expect(page.getByRole('link', { name: 'Stop' }), what).toBeVisible();
            await expect.poll(async () => (await take(page))?.collecting, { message: what }).toBe(true);
        };
        await enter(page, 'rhythm', 'pulse', 'beat', 1);
        await page.getByRole('button', { name: 'Start' }).click();
        const beats = Array.from({ length: 8 }, (_, at) => ({ at }));
        // The same round again, and the next round.
        await tap([]);
        await page.locator('button.again').click();
        await begunAtOnce('Try again');
        for (let i = 0; i < 4; i++) {
            await tap(beats);
            await page.locator('button.next').click();
            if (i < 3) await begunAtOnce(`round ${i + 2}`);
        }
        // Every beat on time: the level is passed, and the next one is offered. The same level again begins at once...
        await expect(page.locator('h1')).toHaveText('Well done!');
        await page.getByRole('button', { name: 'Play again' }).click();
        await begunAtOnce('Play again');
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 4');
        for (let i = 0; i < 4; i++) { await tap(beats); await page.locator('button.next').click(); }
        // ...and so does the next level.
        await page.getByRole('button', { name: 'Try Level 2' }).click();
        await expect(page).toHaveURL(/#rhythm\/pulse\/beat\/2$/);
        await begunAtOnce('the next level');
        // The page loaded again in the middle of a level is that level's start; so is a level chosen from the levels.
        await page.reload();
        await page.waitForFunction(() => !!(window as any).__seesongTest?.exercises);
        await expect(page.locator('main')).toHaveAttribute('data-ready', '');
        await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
        await page.getByRole('link', { name: 'Back' }).click();
        // Back from a start leaves no start behind it: the levels are not a page that is waiting to begin.
        await expect(page.locator('.levels')).toBeVisible();
        expect(await page.locator('main').getAttribute('data-ready')).toBeNull();
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('main')).toHaveAttribute('data-ready', '');
        expect((await take(page))!.collecting).toBe(false);
    });

    test('a double click on Start begins a tapping round once; a press that lands on the pad in that moment is heard as a knock, and is not counted as a tap of the rhythm', async ({ page }) => {
        test.setTimeout(90_000);
        await enter(page, 'rhythm', 'pulse', 'beat', 1);
        await page.getByRole('button', { name: 'Start' }).dblclick();
        await expect(page.locator('.intro')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Start' })).toHaveCount(0);
        expect((await take(page))!.collecting).toBe(true);
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 4');

        // The pad comes onto the page as Start is pressed, and on a phone it is where the button was. A fresh level:
        // Start, and in the same moment a finger down and up on the pad, as the rest of a double tap is.
        await enter(page, 'rhythm', 'pulse', 'beat', 1, 5);
        await page.evaluate(() => {
            document.querySelector<HTMLButtonElement>('button.play')!.click();
            const pad = document.querySelector('.pad')!;
            pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7 }));
            pad.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7 }));
        });
        expect(await take(page), 'it is a press of the pad, and knocks as one').toEqual({ taps: 1, collecting: true });
        // The round then runs to its end with no beat tapped. That press was before the beats began: it is not an
        // extra tap, which would be said and would cost; it is not counted at all. (The taps the other tests give
        // through the test hook take the place of real ones, so only a round left to end by itself shows this.)
        await expect(page.locator('.status')).toHaveText(/^0 of 8 on time · 8 missed · \+0$/, { timeout: 60_000 });
        await expect(page.locator('main')).toHaveAttribute('data-result', 'wrong');
        expect((await round(page))!.results).toHaveLength(1);
    });

    for (const [name, width, height] of [['a small phone', 320, 480], ['a phone', 412, 785], ['a phone on its side', 740, 360], ['a computer', 1280, 800]] as const) {
        test(`on ${name} (${width} x ${height}) the start is all in the window: what to do in large words, and Start whole and large enough to press`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            for (const [area, kind, look] of [['rhythm', 'tap', 'syllables'], ['notation', 'reading', 'pitches'], ['pitch', 'perception', 'bells']] as const) {
                const at = `${area} ${kind}`;
                await enter(page, area, kind, look, 1);
                // Nothing is cut and nothing needs scrolling to: not across, and not down to Start.
                expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${at}: the page is no wider than the window`).toBeLessThanOrEqual(0);
                for (const part of ['h1', '.intro .how', '.intro .what', 'button.play', '.rounds']) expect(await whole(page, part), `${at}: ${part} is whole in the window`).toBe(true);
                const how = await page.locator('.intro .how').evaluate((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), scrolls: el.scrollWidth > el.clientWidth }));
                expect(how.size, `${at}: what to do is in large words`).toBeGreaterThanOrEqual(20);
                expect(await page.locator('.intro').evaluate((el) => getComputedStyle(el).textAlign), `${at}: set in the middle`).toBe('center');
                // The words keep to a column a sentence can be read in: 34 rem at most, however wide the window.
                expect((await page.locator('.intro').boundingBox())!.width, `${at}: the words' column`).toBeCloseTo(Math.min(544, width - 24), 0);
                expect(how.scrolls, `${at}: and none of them are cut`).toBe(false);
                const start = (await page.getByRole('button', { name: 'Start' }).boundingBox())!;
                expect(start.height, `${at}: Start is tall, in a short window too`).toBeGreaterThanOrEqual(70);
                expect(start.width, `${at}: and wide enough`).toBeGreaterThanOrEqual(Math.min(200, width - 60));
                // It is the largest thing to press on the page, and it stands under what to do, in the middle.
                const what = (await page.locator('.intro').boundingBox())!;
                expect(start.y, `${at}: Start is under what to do`).toBeGreaterThanOrEqual(what.y + what.height);
                expect(Math.abs(start.x + start.width / 2 - width / 2), `${at}: in the middle`).toBeLessThanOrEqual(2);
            }
        });
    }
});
