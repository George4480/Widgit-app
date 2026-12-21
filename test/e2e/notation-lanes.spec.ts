// See Song's lanes: a tune written on the stave in Notation's Create, shown three ways at once (docs/cohesion.md, stage
// A): its rhythm as syllable cards, its stave with each beat's box lit, and its pitch as bells. "Lanes" stacks them in
// rows, every lane's "now" in one column, so the card sounding, the box lit and the bell ringing line up; "Lanes grid"
// puts each in a square of a 2 x 2 grid, the fourth naming the tune.
//
// Which cards a tune is shown with is tested without a browser in test/unit/lanes.test.ts, where everything goes in
// test/unit/lanes-layout.test.ts, and what is drawn in test/unit/lanes-draw.test.ts. These tests are the page: the
// brief's tune written by its keys and by touch, the style chosen, each beat of the video as See Song draws it, the
// stages, saving and opening again, the video exported, and where the lanes are not offered and what is said.
//
// The tune is the brief's release fixture: G major, 4/4, 80 beats a minute; G 1 beat, A 2, F sharp 2, a rest, G 2. Its
// notes start on beats 0, 1, 3, 5 and 6 of 8; the F sharp is held over the bar line, so the rhythm lane ties two cards.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { hook, openApp, openFile, saveAll } from './support/app';
import { ROOT } from './support/fixtures';
import { revealSettings } from './support/settings';
import { analyseVideo, exportFile, FPS, setExportSize } from './support/exports';
import { contrastRatio, parseColour, type Rgba } from './support/colour';
import { loadAndWait, saveAnyway, settle } from './migration/helpers';
import { finishOrder, levelButton, modeButton, navItems, orderReady, previewButton, stagesSwitch } from './characterisation/c06-09-helpers';
import { clickTile } from './characterisation/upload-define-helpers';
import { BELL_COLOURS, STAVE_KEYS, boxOf, layoutOf, lineBandOf } from '../../src/notation/stave-board';
import { LIT_LOOK } from '../../src/notation/stave-page';
import { compileBoard } from '../../src/teach/compile-board';
import { NOW_COLUMN, RING, cardRect, lanesGeometry, type CardSlot, type LanesStyle, type Rect } from '../../src/lanes/layout';
import { expect, test } from './support/test';

const NOTATION = '/resource-creator-notation/';
const IN_G = layoutOf(4, STAVE_KEYS[1]);
/** The line of stave the fixture is on, as its picture is cut from the page: every box is placed against it. */
const LINE = lineBandOf(0);

// ---- The page ----

const keys = (page: Page) => page.locator('#stave-keys');
const pitchKey = (page: Page, name: string) => keys(page).getByRole('button', { name, exact: true });
const NOTE_LENGTHS = ['Crotchet, 1 beat', 'Minim, 2 beats', 'Dotted minim, 3 beats', 'Semibreve, 4 beats'] as const;
const noteLength = (page: Page, beats: number) =>
    page.getByRole('radiogroup', { name: 'Note length' }).getByRole('radio', { name: NOTE_LENGTHS[beats - 1], exact: true });
const styles = (page: Page) => page.locator('.seg-group[data-style="displayMode"] button');
const styleButton = (page: Page, style: LanesStyle) => page.locator(`.seg-group[data-style="displayMode"] button[data-value="${style === 'lanes' ? 6 : 7}"]`);
const STYLE_NAMES: Readonly<Record<LanesStyle, string>> = { lanes: 'Lanes', lanesGrid: 'Lanes grid' };
const presentation = async (page: Page) => (await hook(page, 'getStyle')).presentationMode;

async function startMaking(page: Page): Promise<void> {
    await page.goto(NOTATION);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#stave-maker')).toBeVisible();
    await expect(keys(page).getByRole('button')).toHaveCount(8);
}

/** The fixture, as a person writes it with the pitch keys and the notes over them: a note's length, then its pitch. */
const FIXTURE = [['G', 1], ['A', 2], ['F sharp', 2], ['Rest', 1], ['G', 2]] as const;

async function writeByClicks(page: Page): Promise<void> {
    await page.locator('#stave-key').selectOption('55');
    for (const [name, beats] of FIXTURE) {
        if (name === 'Rest') await page.getByRole('button', { name: 'Rest' }).click();
        else {
            await noteLength(page, beats).click();
            await pitchKey(page, name).click();
        }
    }
}

/** The board's music as the project keeps it: the fixture, in G at 80 beats a minute; F sharp is ti below do. */
async function expectTheFixture(page: Page): Promise<void> {
    const music = ((await hook(page, 'getSources')).origin as any).resources?.find((r: { id: string }) => r.id === 'board');
    expect(music.definition, 'G major, 4/4, 80 beats a minute').toMatchObject({ tonic: 55, beatsPerBar: 4, tempo: 80 });
    expect(music.definition.events.map((e: { degree: number | null; octave: number; beats: number }) => [e.degree, e.octave, e.beats]),
        'do 1 beat, re 2, ti (below do) 2, a rest, do 2').toEqual([[1, 1, 1], [2, 1, 2], [7, 0, 2], [null, 0, 1], [1, 1, 2]]);
}

async function makeVideo(page: Page, how: 'click' | 'tap' = 'click'): Promise<void> {
    const go = page.locator('#btn-stave-video');
    await (how === 'tap' ? go.tap() : go.click());
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
}

/** Choose a lanes style with its button, as a person does once the settings are open. */
async function chooseLanes(page: Page, style: LanesStyle, how: 'click' | 'tap' = 'click'): Promise<void> {
    await revealSettings(page);
    const b = styleButton(page, style);
    await expect(b.locator('.tile-label')).toHaveText(STYLE_NAMES[style]);
    await (how === 'tap' ? b.tap() : b.click());
    await expect.poll(() => presentation(page)).toBe(style);
    await expect(b).toHaveClass(/\bactive\b/);
}

// ---- The video's time: a four-beat count-in at 80 beats a minute (3 s), then a beat every 0.75 s ----

const BEATS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const startOf = (beat: number) => 3 + 0.75 * beat;
/** The middle of a beat, where nothing is changing. */
const midOf = (beat: number) => startOf(beat) + 0.375;
/** In the count-in, before the first beat. */
const BEFORE = 1.5;
/** Past the end of the music: the last beat stays lit. */
const AFTER = 9.6;

// ---- The fixture's cards (test/unit/lanes.test.ts), and which is sounding at a beat ----

type Item = readonly [card: string, at: number];
const RHYTHM: readonly Item[] = [['ta', 0], ['ta-a', 1], ['ta', 3], ['ta', 4], ['shh', 5], ['ta-a', 6]];
const BELLS: readonly Item[] = [['do', 0], ['re', 1], ['ti', 3], ['shh', 5], ['do', 6]];
const sounding = (items: readonly Item[], beat: number) => items.reduce((n, [, at], i) => (at <= beat ? i : n), -1);
/** Each lane's cards, by the lane's place in the frame (its area in lanesGeometry). */
const LANE_ITEMS: Readonly<Record<0 | 2, readonly Item[]>> = { 0: RHYTHM, 2: BELLS };

// ---- Pixels: decoded in the page (Node has no decoder for them), looked at here ----

interface Pixels { readonly x0: number; readonly y0: number; readonly w: number; readonly h: number; readonly data: Buffer }

/** A PNG's pixels, as a frame of `w` by `h` at 0, 0. */
async function pixelsOf(page: Page, png: string): Promise<Pixels> {
    const [w, h, rgba] = await page.evaluate(async (src) => {
        const im = new Image();
        im.src = src;
        await im.decode();
        const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
        const ctx = c.getContext('2d')!;
        ctx.drawImage(im, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let s = '';
        for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
        return [c.width, c.height, btoa(s)] as const;
    }, png);
    return { x0: 0, y0: 0, w, h, data: Buffer.from(rgba, 'base64') };
}

/** The video's frame at time t, as the preview draws it at that height. */
const frameAt = async (page: Page, t: number, height: 360 | 720) => pixelsOf(page, await hook(page, 'frameAtSize', t, height));

const rgbAt = (p: Pixels, x: number, y: number): [number, number, number] => {
    const i = ((y - p.y0) * p.w + (x - p.x0)) * 4;
    return [p.data[i], p.data[i + 1], p.data[i + 2]];
};

/** The whole pixels of a rectangle, clipped to the picture. */
function* pixelsIn(p: Pixels, r: Rect): Generator<{ x: number; y: number; c: [number, number, number] }> {
    const x0 = Math.max(p.x0, Math.ceil(r.x)), x1 = Math.min(p.x0 + p.w, Math.floor(r.x + r.width));
    const y0 = Math.max(p.y0, Math.ceil(r.y)), y1 = Math.min(p.y0 + p.h, Math.floor(r.y + r.height));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) yield { x, y, c: rgbAt(p, x, y) };
}

const near = (c: readonly number[], want: readonly number[], tol: number) => c.every((v, j) => Math.abs(v - want[j]) <= tol);
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The pixels of one colour in a part of a frame: how many, and the middle of them. */
function colourIn(p: Pixels, r: Rect, colour: readonly number[], tol = 4): { n: number; x: number; y: number } {
    let n = 0, sx = 0, sy = 0;
    for (const { x, y, c } of pixelsIn(p, r)) if (near(c, colour, tol)) { n++; sx += x; sy += y; }
    return { n, x: n ? sx / n : NaN, y: n ? sy / n : NaN };
}

/** How many pixels of a part of a frame are dark: the lanes' ink (#1b1740), not the washes, the cards or their shadows. */
const inkIn = (p: Pixels, r: Rect) => [...pixelsIn(p, r)].filter(({ c }) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 120).length;

/** The square a card's picture is fitted in. */
const squareOf = (s: CardSlot): Rect => ({ x: s.cx - s.side / 2, y: s.cy - s.side / 2, width: s.side, height: s.side });

/** The card files, as the lanes draw them (src/workspace/card-art.ts). */
const cardFile = (id: string) => `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, `src/teach/cards/${id}.jpg`)).toString('base64')}`;

/** A card's picture as a frame draws it in a slot (fitted in its square, smoothed as the lanes smooth it), over white. */
async function cardAsDrawn(page: Page, id: string, s: CardSlot): Promise<Pixels> {
    const [x0, y0, n, rgba] = await page.evaluate(async ([src, cx, cy, side]) => {
        const im = new Image();
        im.src = src;
        await im.decode();
        const x0 = Math.floor(cx - side / 2) - 1, y0 = Math.floor(cy - side / 2) - 1, n = Math.ceil(side) + 3;
        const c = new OffscreenCanvas(n, n);
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, n, n);
        const fit = Math.min(side / im.naturalWidth, side / im.naturalHeight);
        const dw = im.naturalWidth * fit, dh = im.naturalHeight * fit;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(im, cx - dw / 2 - x0, cy - dh / 2 - y0, dw, dh);
        const d = ctx.getImageData(0, 0, n, n).data;
        let s = '';
        for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
        return [x0, y0, n, btoa(s)] as const;
    }, [cardFile(id), s.cx, s.cy, s.side] as const);
    return { x0, y0, w: n, h: n, data: Buffer.from(rgba, 'base64') };
}

/**
 * How unlike a card a slot of a frame is: the mean difference of their pixels (0 to 255) over the card's square, but
 * for its top-left corner, where a bell's length is drawn over it.
 */
function unlike(frame: Pixels, s: CardSlot, card: Pixels): number {
    const sq = squareOf(s);
    let sum = 0, n = 0;
    for (const { x, y, c } of pixelsIn(frame, sq)) {
        if (x < sq.x + sq.width * 0.35 && y < sq.y + sq.height * 0.35) continue;
        const d = rgbAt(card, x, y);
        sum += Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]);
        n += 3;
    }
    return sum / n;
}

/** Which of `candidates` the card in a slot of a frame is, with how unlike it each is. */
function whichCard(frame: Pixels, s: CardSlot, candidates: ReadonlyMap<string, Pixels>): { card: string; scores: Record<string, number> } {
    const scores = Object.fromEntries([...candidates].map(([id, px]) => [id, Math.round(unlike(frame, s, px) * 10) / 10]));
    const card = Object.entries(scores).sort((a, b) => a[1] - b[1])[0][0];
    return { card, scores };
}

/** The cards a lane can show, each as drawn in one slot. */
async function candidatesFor(page: Page, items: readonly Item[], s: CardSlot): Promise<Map<string, Pixels>> {
    const out = new Map<string, Pixels>();
    for (const [id] of items) if (!out.has(id)) out.set(id, await cardAsDrawn(page, id, s));
    return out;
}

// ---- Where the stave's boxes are in a frame ----

/** A beat's box in its line's picture (page pixels, the line's top-left 0, 0), as the lanes find it. */
function boxInLine(beat: number): Rect {
    const r = boxOf(IN_G, beat).rect;
    return { x: r.x - LINE.x, y: r.y - LINE.y, width: r.width, height: r.height };
}

/** The rows: the stave slides, so the box of the beat sounding is in the "now" column. Where a box is drawn, and the paper's left end. */
function rowsStave(w: number, h: number, now: number): { scale: number; box: (beat: number) => Rect; paperLeft: number } {
    const st = lanesGeometry('lanes', w, h).areas[1].stave!;
    const scale = st.height / LINE.height, k = h / 360;
    const n = boxInLine(now);
    const x0 = st.cx - (n.x + n.width / 2) * scale, top = st.cy - (LINE.height * scale) / 2;
    const box = (beat: number) => {
        const b = boxInLine(beat);
        return { x: x0 + b.x * scale, y: top + b.y * scale, width: b.width * scale, height: b.height * scale };
    };
    return { scale, box, paperLeft: x0 - 6 * k };
}

/** The grid: the whole line in its square. Where a box is drawn. */
function gridBox(w: number, h: number, beat: number): Rect {
    const st = lanesGeometry('lanesGrid', w, h).areas[1].stave!;
    const scale = Math.min(st.height / LINE.height, st.maxWidth / LINE.width);
    const x0 = st.cx - (LINE.width * scale) / 2, top = st.cy - (LINE.height * scale) / 2;
    const b = boxInLine(beat);
    return { x: x0 + b.x * scale, y: top + b.y * scale, width: b.width * scale, height: b.height * scale };
}

/** The first pixel of a row of a frame, from the left, that is the stave's white paper (the washes are not white). */
function firstWhite(p: Pixels, y: number, from = 0): number {
    for (let x = from; x < p.w; x++) if (Math.min(...rgbAt(p, x, y)) >= 250) return x;
    return -1;
}

const PLAIN = rgbOf(LIT_LOOK.plain.fill);
const PALE = rgbOf(LIT_LOOK.colours.fill);
const GOLD = rgbOf(LIT_LOOK.colours.stroke);
const NOW_X = (w: number) => w * NOW_COLUMN;

test.describe('See Song\'s lanes: a tune written on the stave, three ways at once @lanes', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('written by its keys, the brief\'s tune in Lanes: at each beat its rhythm card, its box lit in the "now" column as the stave slides on a box, and its bell; a tie under the two cards of the note held over the bar line', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await page.locator('#stave-key').selectOption('55');
        await page.locator('#stave-board').focus();
        // 1 to 4 choose a note's length, the pitches' letters write it, R a rest.
        for (const key of ['1', 'g', '2', 'a', 'f', 'r', 'g']) await page.keyboard.press(key);
        await expectTheFixture(page);
        await makeVideo(page);
        expect(await presentation(page), 'a new video opens as its sheet').toBe('sheet');
        await chooseLanes(page, 'lanes');
        await expect(page.locator('#btn-global-undo'), 'the pick is an edit, as any style is').toBeEnabled();
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end]), 'one cue a beat, after the count-in')
            .toEqual(BEATS.map((b) => [startOf(b), startOf(b) + 0.75]));

        // What each frame is of: nothing before the first beat, then each beat, and the last held past the end.
        const notes = (await hook(page, 'frameFingerprints', [BEFORE, ...BEATS.map(midOf), AFTER])).map((f: { notes: string }) => f.notes);
        expect(notes).toEqual(['lanes before', ...BEATS.map((b) => `lanes ${b}`), 'lanes 7']);

        const W = 640, H = 360;
        const g = lanesGeometry('lanes', W, H);
        const stave = g.areas[1].rect;
        const now = (lane: 0 | 2) => g.areas[lane].cards!.find((s) => s.offset === 0)!;
        const candidates = { 0: await candidatesFor(page, RHYTHM, now(0)), 2: await candidatesFor(page, BELLS, now(2)) };

        const before = await frameAt(page, BEFORE, H);
        expect(colourIn(before, stave, PLAIN).n, 'no box lit in the count-in').toBeLessThan(10);
        for (const beat of BEATS) {
            const f = await frameAt(page, midOf(beat), H);
            const lit = colourIn(f, stave, PLAIN);
            const at = rowsStave(W, H, beat);
            const box = at.box(beat);
            expect(lit.n, `beat ${beat}: its box lit`).toBeGreaterThan(0.4 * box.width * box.height);
            expect(Math.abs(lit.x - NOW_X(W)), `beat ${beat}: the box lit is in the "now" column (${lit.x})`).toBeLessThanOrEqual(2);
            // The stave has slid on a box a beat: its paper starts where it does with this beat's box in the "now" column.
            const row = Math.round(g.areas[1].stave!.cy - 30);
            expect(Math.abs(firstWhite(f, row) - at.paperLeft), `beat ${beat}: the stave's paper starts at ${at.paperLeft}`).toBeLessThanOrEqual(1.5);
            for (const lane of [0, 2] as const) {
                const items = LANE_ITEMS[lane];
                const { card, scores } = whichCard(f, now(lane), candidates[lane]);
                expect(card, `beat ${beat}, ${lane === 0 ? 'rhythm' : 'bells'}: the card sounding (${JSON.stringify(scores)})`).toBe(items[sounding(items, beat)][0]);
                expect(scores[card], `beat ${beat}: the card as its file draws it`).toBeLessThan(4);
            }
        }

        // The ring: the card now has it, the card before has not.
        const f4 = await frameAt(page, midOf(4), 720);
        const g720 = lanesGeometry('lanes', 1280, 720);
        const slot = (lane: 0 | 2, offset: number) => g720.areas[lane].cards!.find((s) => s.offset === offset)!;
        const topMiddle = (s: CardSlot) => { const r = cardRect(s); return rgbAt(f4, Math.round(r.x + r.width / 2), Math.round(r.y + 1)); };
        for (const lane of [0, 2] as const) {
            expect(near(topMiddle(slot(lane, 0)), [27, 23, 64], 30), 'the card now is ringed').toBe(true);
            expect(Math.min(...topMiddle(slot(lane, -1))), 'the card before is not').toBeGreaterThan(150);
        }

        // The tie: under the card before and the card now at beat 4 (the F sharp's second beat, over the bar line), under
        // the card now and the next at beat 3; none where two cards are two notes. It is looked for between the two cards'
        // middles, from the bottom of the higher picture to below the lower card, but not on either picture (a card's
        // own ink) or on the ring.
        const tieUnder = async (beat: number, a: number, b: number) => {
            const f = beat === 4 ? f4 : await frameAt(page, midOf(beat), 720);
            const [sa, sb] = [slot(0, a), slot(0, b)];
            const onPicture = (s: CardSlot, x: number, y: number) => Math.abs(x - s.cx) <= s.side / 2 + 1 && Math.abs(y - s.cy) <= s.side / 2 + 1;
            // The ring follows the card's rounded corners: a pixel is on it within half its width (and a pixel's) of the outline.
            const now = slot(0, 0), ring = cardRect(now), band = (RING * g720.k) / 2 + 1.5;
            const onRing = (x: number, y: number) => {
                const qx = Math.abs(x + 0.5 - (ring.x + ring.width / 2)) - (ring.width / 2 - now.corner);
                const qy = Math.abs(y + 0.5 - (ring.y + ring.height / 2)) - (ring.height / 2 - now.corner);
                const outline = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - now.corner;
                return Math.abs(outline) <= band;
            };
            const top = Math.min(sa.cy + sa.side / 2, sb.cy + sb.side / 2);
            const bottom = Math.max(cardRect(sa).y + cardRect(sa).height, cardRect(sb).y + cardRect(sb).height) + 9 * g720.k;
            return [...pixelsIn(f, { x: sa.cx, y: top, width: sb.cx - sa.cx, height: bottom - top })]
                .filter(({ x, y, c }) => !onPicture(sa, x, y) && !onPicture(sb, x, y) && !onRing(x, y) && 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 120).length;
        };
        expect(await tieUnder(4, -1, 0), 'beat 4: ta tied to the ta before it').toBeGreaterThan(150);
        expect(await tieUnder(3, 0, 1), 'beat 3: ta tied to the ta after it').toBeGreaterThan(150);
        expect(await tieUnder(5, -1, 0), 'beat 5: Shh is not tied to the ta before it').toBe(0);
        expect(await tieUnder(0, 0, 1), 'beat 0: ta and ta-a are two notes').toBe(0);
        expect(await tieUnder(6, -1, 0), 'beat 6: ta-a after Shh').toBe(0);
    });

    test('Lanes grid: each lane in a square of its own and the tune named in the fourth; the whole line of stave, each beat\'s box lit in turn', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await writeByClicks(page);
        await expectTheFixture(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanesGrid');
        const notes = (await hook(page, 'frameFingerprints', [BEFORE, ...BEATS.map(midOf), AFTER])).map((f: { notes: string }) => f.notes);
        expect(notes).toEqual(['lanes before', ...BEATS.map((b) => `lanes ${b}`), 'lanes 7']);

        const W = 640, H = 360;
        const g = lanesGeometry('lanesGrid', W, H);
        const square = g.areas[1].rect;
        const now = (lane: 0 | 2) => g.areas[lane].cards!.find((s) => s.offset === 0)!;
        const candidates = { 0: await candidatesFor(page, RHYTHM, now(0)), 2: await candidatesFor(page, BELLS, now(2)) };
        expect(colourIn(await frameAt(page, BEFORE, H), square, PLAIN).n, 'no box lit in the count-in').toBeLessThan(10);
        for (const beat of BEATS) {
            const f = await frameAt(page, midOf(beat), H);
            const lit = colourIn(f, square, PLAIN);
            const box = gridBox(W, H, beat);
            expect(lit.n, `beat ${beat}: its box lit`).toBeGreaterThan(0.4 * box.width * box.height);
            expect(Math.abs(lit.x - (box.x + box.width / 2)), `beat ${beat}: the box lit is the beat's own (${lit.x})`).toBeLessThanOrEqual(1.5);
            for (const lane of [0, 2] as const) {
                const items = LANE_ITEMS[lane];
                const { card, scores } = whichCard(f, now(lane), candidates[lane]);
                expect(card, `beat ${beat}, ${lane === 0 ? 'rhythm' : 'bells'}: the card sounding (${JSON.stringify(scores)})`).toBe(items[sounding(items, beat)][0]);
            }
        }
        // The fourth square names the tune: words in ink on its wash.
        expect(inkIn(await frameAt(page, midOf(0), H), g.about!), 'the title, time and key').toBeGreaterThan(150);
    });

    test('with Bell colours, each bell is the colour of its note\'s head on the stave, in the box lit: do red, re orange, ti pink', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await page.getByRole('switch', { name: 'Bell colours' }).check();
        await writeByClicks(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        const W = 1280, H = 720;
        const g = lanesGeometry('lanes', W, H);
        const bell = squareOf(g.areas[2].cards!.find((s) => s.offset === 0)!);
        /** Which bell colour most of a part of a frame is, each as `seen` turns it, with how many pixels of each. */
        const mostly = (f: Pixels, r: Rect, seen: (c: number[]) => number[], tol: number) => {
            const counts = BELL_COLOURS.map((hex) => colourIn(f, r, seen(rgbOf(hex)), tol).n);
            return { point: counts.indexOf(Math.max(...counts)) + 1, counts };
        };
        // The lit box is its colour multiplied onto the page, so a head in it is its bell's colour multiplied by it.
        const inPale = (c: number[]) => c.map((v, j) => Math.round((v * PALE[j]) / 255));
        for (const [beat, point] of [[0, 1], [1, 2], [3, 7], [6, 1]] as const) {
            const f = await frameAt(page, midOf(beat), H);
            const box = rowsStave(W, H, beat).box(beat);
            expect(colourIn(f, box, PALE, 3).n, `beat ${beat}: a pale box`).toBeGreaterThan(0.3 * box.width * box.height);
            expect(colourIn(f, g.areas[1].rect, GOLD, 6).n, `beat ${beat}: in a gold frame`).toBeGreaterThan(40);
            const head = mostly(f, box, inPale, 12);
            const card = mostly(f, bell, (c) => c, 30);
            expect(head.point, `beat ${beat}: the head is scale point ${point}'s colour (${head.counts})`).toBe(point);
            expect(head.counts[point - 1], `beat ${beat}: a head's worth of it`).toBeGreaterThan(80);
            expect(card.point, `beat ${beat}: so is the bell (${card.counts})`).toBe(point);
            expect(card.counts[point - 1], `beat ${beat}: a bell's worth of it`).toBeGreaterThan(1500);
        }
    });

    test('a stage of the scaffold hides its beats\' boxes on the stave and the cards that start on them, and nothing else, in the stage\'s video as in its preview', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeByClicks(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        const saved = await saveAnyway(page);
        // Stages are given on the Sync view, in See Song: beats 1 and 4 hidden from stage 1.
        await openApp(page);
        await loadAndWait(page, JSON.stringify({ ...saved, currentView: 'sync-view' }), { name: 'lanes.json' });
        await stagesSwitch(page).check();
        await levelButton(page, 1).click();
        await navItems(page).nth(1).click();
        await navItems(page).nth(4).click();
        // Stage 1 shows a blank tile: all of it covered, so all of a hidden box or card goes (by default it covers only a
        // tile's word, the strip at its foot).
        await modeButton(page, 'Blank tile').click();
        const stages = await hook(page, 'getStages');
        expect(stages.steps).toEqual([0, 1, 0, 0, 1, 0, 0, 0]);
        expect(stages.config.levelModes[0]).toBe('blank');
        expect(await presentation(page), 'still in lanes').toBe('lanes');

        const W = 640, H = 360, k = H / 360;
        const g = lanesGeometry('lanes', W, H);
        const hidden = new Set([1, 4]);
        /** Where a mask covers a tile drawn in `r` (drawContentMask), less the corners it rounds and a pixel's edge. */
        const coveredOf = (r: Rect): Rect => {
            const margin = Math.max(3 * k, Math.min(14 * k, Math.min(r.width, r.height) * 0.1));
            const iw = r.width - 2 * margin, ih = r.height - 2 * margin;
            const cut = 0.35 * Math.min(10 * k, iw / 2, ih / 2) + 1;
            return { x: r.x + margin + cut, y: r.y + margin + cut, width: iw - 2 * cut, height: ih - 2 * cut };
        };
        /** How many pixels of `r` are more than `tol` from the colour most of them are: none, where all of it is one colour. */
        const unlikeMost = (p: Pixels, r: Rect, tol: number) => {
            const px = [...pixelsIn(p, r)].map(({ c }) => c);
            const counts = new Map<string, number>();
            for (const c of px) counts.set(c.join(), (counts.get(c.join()) ?? 0) + 1);
            const most = [...counts].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
            return px.filter((c) => !near(c, most, tol)).length;
        };
        for (const beat of [0, 4, 6]) {
            const t = midOf(beat);
            // Full support is stage 0. Not the preview: choosing how stage 1 looks shows stage 1 there.
            const full = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', t, H, { stage: 0 }));
            const stage = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', t, H, { stage: 1 }));
            // Where the stage hides: each hidden beat's box the lane shows, and each card in view that starts on one.
            const at = rowsStave(W, H, beat);
            const masked: { what: string; r: Rect }[] = [];
            for (const b of hidden) {
                const r = at.box(b);
                if (r.x + r.width > 0 && r.x < W) masked.push({ what: `box ${b}`, r });
            }
            for (const lane of [0, 2] as const) {
                const items = LANE_ITEMS[lane];
                for (const s of g.areas[lane].cards!) {
                    const item = items[sounding(items, beat) + s.offset];
                    if (item && hidden.has(item[1])) masked.push({ what: `${lane === 0 ? 'rhythm' : 'bell'} ${item[0]} at ${item[1]}`, r: squareOf(s) });
                }
            }
            const inside = (x: number, y: number) => masked.some(({ r }) => x >= r.x - 2 && x <= r.x + r.width + 2 && y >= r.y - 2 && y <= r.y + r.height + 2);
            let outside = 0;
            for (const { x, y, c } of pixelsIn(full, { x: 0, y: 0, width: W, height: H })) {
                const d = rgbAt(stage, x, y);
                if (c.some((v, j) => Math.abs(v - d[j]) > 6) && !inside(x, y)) outside++;
            }
            expect(outside, `beat ${beat}: the stage changes nothing but what it hides (${masked.map((m) => m.what)})`).toBe(0);
            // Under its mask, a hidden box or card is one plain colour: nothing of its lines or picture shows through, even
            // on a faded card, where the full video has some to hide.
            for (const m of masked) {
                const covered = coveredOf(m.r);
                expect(unlikeMost(full, covered, 24), `beat ${beat}: ${m.what} has lines or a picture to hide`).toBeGreaterThan(15);
                expect(unlikeMost(stage, covered, 6), `beat ${beat}: ${m.what} is hidden`).toBe(0);
            }
            expect(masked.map((m) => m.what), `beat ${beat}: what is hidden`).toEqual({
                0: ['box 1', 'box 4', 'rhythm ta-a at 1', 'bell re at 1'],
                4: ['box 1', 'box 4', 'rhythm ta at 4', 'bell re at 1'],
                6: ['box 1', 'box 4'],
            }[beat]);
        }
        // The preview at stage 1 draws what the stage's video does.
        await page.locator('#btn-finish-sync').click();
        await expect(page.locator('#result-view')).toBeVisible();
        await revealSettings(page);
        await previewButton(page, 'Stage 1', '#scaffold-result-preview-buttons').click();
        const preview = await hook(page, 'frameFingerprints', [midOf(0)]);
        const video = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', midOf(0), H, { stage: 1 }));
        const shown = await frameAt(page, midOf(0), H);
        expect(preview[0].notes).toBe('lanes 0');
        expect(shown.data.equals(video.data), 'the preview of stage 1 is its video\'s frame').toBe(true);
    });

    test('saved and opened again, as its project file and as its package, it is in lanes as it was: every frame the same', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeByClicks(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanesGrid');
        const TIMES = [BEFORE, ...BEATS.map(midOf), AFTER];
        const made = await hook(page, 'frameFingerprints', TIMES);
        const saved = await saveAnyway(page);
        expect(saved.styleConfig, 'saved in Lanes grid, with the sheet flag an older build reads').toMatchObject({ presentationMode: 'lanesGrid', sheetMode: true });
        const pkg = await saveAll(page);

        await startMaking(page);
        await loadAndWait(page, JSON.stringify(saved), { name: 'lanes.json' });
        expect((await hook(page, 'getView')).view).toBe('result-view');
        expect(await presentation(page)).toBe('lanesGrid');
        expect(await hook(page, 'frameFingerprints', TIMES), 'its project file').toEqual(made);
        await expect(page.locator('#btn-global-undo'), 'opened in lanes, not changed to them').toBeDisabled();

        await startMaking(page);
        const said = await openFile(page, { name: pkg.name, mimeType: 'application/octet-stream', buffer: pkg.buffer });
        expect(said.join('\n')).not.toMatch(/Lanes/);
        expect(await presentation(page)).toBe('lanesGrid');
        expect(await hook(page, 'frameFingerprints', TIMES), 'its package').toEqual(made);
    });

    test('the Full video exported is the preview, frame for frame: each beat\'s cards and box, not another beat\'s', async ({ page }) => {
        test.setTimeout(300_000);
        await startMaking(page);
        await writeByClicks(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        await setExportSize(page, 720);
        const frameOf = (beat: number) => Math.round(midOf(beat) * FPS);
        const shown = new Map<number, string>();
        for (const beat of [0, 4, 6]) shown.set(beat, await hook(page, 'frameAtSize', frameOf(beat) / FPS, 720));
        const file = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 240 });
        const a = await analyseVideo(page, file.buffer, [
            { frame: frameOf(0), png: shown.get(0)! }, { frame: frameOf(0), png: shown.get(4)! },
            { frame: frameOf(4), png: shown.get(4)! }, { frame: frameOf(4), png: shown.get(6)! },
            { frame: frameOf(6), png: shown.get(6)! }, { frame: frameOf(6), png: shown.get(0)! },
        ]);
        expect(a.video).toMatchObject({ width: 1280, height: 720 });
        for (const [i, beat] of [0, 4, 6].entries()) {
            expect(a.psnr[2 * i], `beat ${beat}: the video's frame is the preview's (${a.psnr[2 * i]} dB)`).toBeGreaterThanOrEqual(30);
            expect(a.psnr[2 * i] - a.psnr[2 * i + 1], `beat ${beat}: and clearly not another beat's`).toBeGreaterThan(3);
        }
    });

    test('a cue changed in See Song: the lanes are not offered and a note says why, the video is its sheet; Undo brings them back; saved so, it opens as its sheet and the report says why', async ({ page }) => {
        test.setTimeout(180_000);
        await startMaking(page);
        await writeByClicks(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        const saved = await saveAnyway(page);
        const notNow = page.locator('#lanes-not-now');
        const NOT_NOW = 'The lanes need the cues as Notation made them, one a beat in order. Undo the change, or make the video again in Notation\'s Create.';
        /** Whether each lanes button is offered, and what the video shows at a beat. */
        const offered = async () => [await styleButton(page, 'lanes').isEnabled(), await styleButton(page, 'lanesGrid').isEnabled()];
        const shows = async () => (await hook(page, 'frameFingerprints', [midOf(2)]))[0].notes;

        // The box of beat 1 taken out on the Define view: seven cues, the second is beat 2's box.
        await openApp(page);
        await loadAndWait(page, JSON.stringify({ ...saved, currentView: 'define-symbols-view' }), { name: 'lanes.json' });
        await settle(page);
        const beat1 = boxOf(IN_G, 1).rect;
        const isBeat1 = (t: Rect) => Math.abs(t.x - beat1.x) < 0.5 && Math.abs(t.y - beat1.y) < 0.5 && Math.abs(t.width - beat1.width) < 0.5;
        const tiles = async (): Promise<Rect[]> => (await hook(page, 'getPages'))[0].tiles;
        expect(await tiles(), 'the line and its eight boxes').toHaveLength(9);
        await clickTile(page, (await tiles()).findIndex(isBeat1));
        await page.keyboard.press('Delete');
        expect(await tiles(), 'the line and seven boxes').toHaveLength(8);
        expect((await tiles()).some(isBeat1), 'beat 1\'s box is the one taken out').toBe(false);
        // On to the video as a person goes: the order, the timing (each cue keeps its time), the preview.
        await page.locator('#btn-goto-order').click();
        await orderReady(page);
        await finishOrder(page);
        expect(await hook(page, 'getTimings'), 'seven cues, each at its beat').toHaveLength(7);
        await page.locator('#btn-finish-sync').click();
        await expect(page.locator('#result-view')).toBeVisible();
        await revealSettings(page);
        expect(await presentation(page), 'the style chosen is kept').toBe('lanes');
        await expect(notNow).toBeVisible();
        await expect(notNow).toHaveText(NOT_NOW);
        expect(await offered(), 'not offered').toEqual([false, false]);
        expect(await shows(), 'shown as its sheet').toMatch(/^sheet /);

        await page.locator('#btn-global-undo').click();
        await expect(notNow).toBeHidden();
        expect(await offered(), 'offered again').toEqual([true, true]);
        expect(await shows(), 'in lanes again').toBe('lanes 2');
        await page.locator('#btn-global-redo').click();
        await expect(notNow).toBeVisible();

        // Saved with its cue changed: it opens as its sheet, and the report says why.
        const changed = await saveAnyway(page);
        expect(changed.styleConfig.presentationMode, 'saved in the style chosen').toBe('lanes');
        await openApp(page);
        const said = await loadAndWait(page, JSON.stringify(changed), { name: 'changed.json' });
        expect(said.at(-1)).toContain('The video was saved in Lanes, which need its cues as Notation made them, one a beat in order, so it is shown in Follow the sheet.');
        expect(await presentation(page)).toBe('sheet');
        expect(await shows()).toMatch(/^sheet /);
    });

    test('a board of cards saved in lanes opens on the conveyor, and the report says the lanes show a tune written on the stave', async ({ page }) => {
        const card = (id: string) => `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, `src/teach/cards/${id}.jpg`)).toString('base64')}`;
        const made = compileBoard({
            title: 'My Notation board', area: 'pitch', set: 'notation', tempo: 60,
            pages: [{ width: 794, height: 1123, tiles: [
                { x: 40, y: 40, width: 150, height: 150, picture: card('staff-c4'), card: 'staff-c4', beats: 1 },
                { x: 220, y: 40, width: 150, height: 150, picture: card('staff-g4'), card: 'staff-g4', beats: 2 },
            ] }],
        });
        const inLanes = { ...made.project, styleConfig: { ...made.project.styleConfig, presentationMode: 'lanes', sheetMode: true } };
        await startMaking(page);
        const said = await loadAndWait(page, JSON.stringify(inLanes), { name: 'cards.json' });
        expect(said.at(-1)).toContain('The video was saved in Lanes, which show a tune written on the stave in Notation, so it is shown in Conveyor.');
        expect(await presentation(page)).toBe('conveyor');
        await revealSettings(page);
        await expect(styleButton(page, 'lanes'), 'not shown').toBeHidden();
        await expect(styleButton(page, 'lanesGrid')).toBeHidden();
    });

    test('the eight styles a tune written on the stave has are picture cards in the window, each named, at least 24 px, its name readable; the lanes\' pictures are not the sheet\'s', async ({ page }) => {
        await startMaking(page);
        await writeByClicks(page);
        await makeVideo(page);
        // The settings as a person opens them: the panel, and the presentation group alone.
        await page.evaluate(() => {
            const panel = document.getElementById('visual-settings-details') as HTMLDetailsElement;
            panel.open = true;
            panel.removeAttribute('data-picking');
            const group = document.querySelector('.seg-group[data-style="displayMode"]')!.closest('details.drawer') as HTMLDetailsElement;
            group.open = true;
        });
        const all = styles(page);
        await expect(all).toHaveCount(8);
        // The styles offered are the first row, in sight as the group opens, card and name, at each window size C17 walks (C17
        // walks a board of cards, which has no lanes). One not offered comes after them, and may need the panel scrolled.
        for (const [width, height] of [[1366, 650], [1280, 720], [1920, 950], [1024, 700]] as const) {
            await page.setViewportSize({ width, height });
            const out = await all.evaluateAll((bs) => {
                for (const el of document.querySelectorAll('*')) if (el.scrollTop > 0) el.scrollTop = 0;
                const seen = (el: Element) => {
                    const r = el.getBoundingClientRect();
                    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
                    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
                    const hit = document.elementFromPoint(x, y);
                    return !!hit && (hit === el || el.contains(hit));
                };
                return bs.filter((b) => !(b as HTMLButtonElement).disabled && !(seen(b) && seen(b.querySelector('.tile-label')!)))
                    .map((b) => b.querySelector('.tile-label')!.textContent);
            });
            expect(out, `${width} x ${height}: the styles offered are in sight`).toEqual([]);
        }
        await page.setViewportSize({ width: 1280, height: 720 });
        const looks: string[] = [];
        for (const b of await all.all()) {
            const name = (await b.locator('.tile-label').textContent())?.trim();
            await b.scrollIntoViewIfNeeded();
            const box = (await b.boundingBox())!;
            const pic = (await b.locator('svg').boundingBox())!;
            expect(Math.min(box.width, box.height), `${name}: at least 24 px each way`).toBeGreaterThanOrEqual(24);
            expect(box.x + box.width, `${name}: in the window`).toBeLessThanOrEqual(1280);
            expect(pic.width, `${name}: its picture inside its card`).toBeLessThanOrEqual(box.width);
            // The name hangs below its card, so what is behind it is what lies under its middle (as C17 reads it): the
            // backgrounds there, from the top one down to the first that is opaque.
            await b.locator('.tile-label').scrollIntoViewIfNeeded();
            const { fg, layers, onTop } = await b.locator('.tile-label').evaluate((e) => {
                const r = e.getBoundingClientRect();
                const stack = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                const layers: string[] = [];
                for (const s of stack) {
                    const c = getComputedStyle(s).backgroundColor;
                    if (/^rgba\(.*,\s*0\)$|^transparent$/.test(c)) continue;
                    layers.push(c);
                    if (!/^rgba/.test(c)) break;
                }
                return { fg: getComputedStyle(e).color, layers, onTop: stack[0] === e || e.contains(stack[0]) };
            });
            expect(onTop, `${name}: its name is not covered or cut off`).toBe(true);
            const ground = layers.reverse().map(parseColour).reduce<Rgba>((below, c) => ({
                r: c.r * c.a + below.r * (1 - c.a), g: c.g * c.a + below.g * (1 - c.a), b: c.b * c.a + below.b * (1 - c.a), a: 1,
            }), { r: 255, g: 255, b: 255, a: 1 });
            const bg = `rgb(${[ground.r, ground.g, ground.b].map(Math.round).join(', ')})`;
            const ratio = contrastRatio(parseColour(fg), ground);
            const offered = await b.isEnabled();
            looks.push(`${name}${offered ? '' : ' (not offered)'}: ${fg} on ${bg}, ${ratio.toFixed(2)}:1`);
            // A style not offered is an inactive control, which WCAG 1.4.3 leaves out; each one offered must be readable.
            if (offered) expect(ratio, `${name}: its name can be read (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
        }
        test.info().annotations.push({ type: 'style names', description: looks.join('; ') });
        expect(await all.evaluateAll((bs) => bs.filter((b) => !(b as HTMLButtonElement).disabled).map((b) => b.querySelector('.tile-label')?.textContent)),
            'the sheet and the two lanes are offered').toEqual(['Follow the sheet', 'Lanes', 'Lanes grid']);
        const symbols = await all.evaluateAll((bs) => bs.map((b) => b.querySelector('use')?.getAttribute('href')));
        expect(new Set(symbols).size, 'each its own picture').toBe(8);
    });
});

test.describe('See Song\'s lanes on a phone @lanes', () => {
    test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });

    test('written by touch, the brief\'s tune is offered in lanes, chosen with a tap, and each beat lights its box in the "now" column', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await page.locator('#stave-key').selectOption('55');
        for (const [name, beats] of FIXTURE) {
            if (name === 'Rest') await page.getByRole('button', { name: 'Rest' }).tap();
            else {
                await noteLength(page, beats).tap();
                await pitchKey(page, name).tap();
            }
        }
        await expectTheFixture(page);
        await makeVideo(page, 'tap');
        await chooseLanes(page, 'lanes', 'tap');
        for (const style of ['lanes', 'lanesGrid'] as const) {
            const box = (await styleButton(page, style).boundingBox())!;
            expect(Math.min(box.width, box.height), `${STYLE_NAMES[style]}: at least 44 px each way for a finger`).toBeGreaterThanOrEqual(44);
            expect(box.x + box.width, `${STYLE_NAMES[style]}: on the screen`).toBeLessThanOrEqual(390);
        }
        const notes = (await hook(page, 'frameFingerprints', BEATS.map(midOf))).map((f: { notes: string }) => f.notes);
        expect(notes).toEqual(BEATS.map((b) => `lanes ${b}`));
        const g = lanesGeometry('lanes', 640, 360);
        for (const beat of [0, 3, 7]) {
            const lit = colourIn(await frameAt(page, midOf(beat), 360), g.areas[1].rect, PLAIN);
            expect(lit.n, `beat ${beat}: its box lit`).toBeGreaterThan(300);
            expect(Math.abs(lit.x - NOW_X(640)), `beat ${beat}: in the "now" column`).toBeLessThanOrEqual(2);
        }
        expect(await page.evaluate(() => document.scrollingElement!.scrollWidth), 'no sideways scrolling').toBeLessThanOrEqual(390);
    });
});
