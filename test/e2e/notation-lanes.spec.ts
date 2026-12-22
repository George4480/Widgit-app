// See Song's lanes: a tune written on the stave in Notation's Create, shown three ways at once (docs/cohesion.md, stage
// A): its rhythm as syllable cards, its stave with each beat's box lit, and its pitch as bells. Every card is in the
// column of its own beat, under or over its note: the stave is drawn at the lanes' spacing, so its boxes are the columns.
// A page of whole bars is shown, and the beat now is lit in its column in every lane. "Lanes" stacks the lanes in rows,
// the columns running straight down all three; "Lanes grid" puts each in a square of a 2 x 2 grid, a bar a line, the
// fourth naming the tune.
//
// Which cards a tune is shown with is tested without a browser in test/unit/lanes.test.ts, where everything goes in
// test/unit/lanes-layout.test.ts, and what is drawn in test/unit/lanes-draw.test.ts. These tests are the page: the
// brief's tune written by its keys and by touch, the style chosen, each beat of the video as See Song draws it, the
// stages, saving and opening again, the video exported, and where the lanes are not offered and what is said.
//
// The tune is the brief's release fixture: G major, 4/4, 80 beats a minute; G 1 beat, A 2, F sharp 2, a rest, G 2. Its
// notes start on beats 0, 1, 3, 5 and 6 of 8, one page of two bars; the F sharp is held over the bar line, so the rhythm
// lane ties two cards (and in the grid, whose lines are a bar each, the bell is written again at the next line's start).
// A note is struck once: the card it is struck on is ringed for as long as it sounds, and a card that only goes on from
// it (the card tied on, the bell written again) is paler, its edge in dashes, never ringed. A card's picture has round
// corners, nested in the white card's own: its file is square, and is cut at the drawing.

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
import { BELL_COLOURS, STAVE_KEYS, boxOf, layoutOf } from '../../src/notation/stave-board';
import { LIT_LOOK } from '../../src/notation/stave-page';
import { compileBoard } from '../../src/teach/compile-board';
import {
    CARD, LABEL_COLUMN, LANE_NAMES, LIT_PAD, PILL, TIED, boxRectOf, cardRectOf, lanesGeometry, lineSpan, nameRectOf, type LaneName, type LanesGeometry, type LanesStyle, type Rect,
} from '../../src/lanes/layout';
import { STYLE_NAMES, chooseLanes, makeVideo, presentation, startMaking, styleButton, styles, writeTheFixture } from './support/stave';
import { expect, test } from './support/test';

const G_MAJOR = STAVE_KEYS[1];
/** The board's own page in G: where Notation's Create puts each beat's box (its tiles on See Song's Define view). */
const IN_G = layoutOf(4, G_MAJOR);

// ---- The page ----

/** The board's music as the project keeps it: the fixture, in G at 80 beats a minute; F sharp is ti below do. */
async function expectTheFixture(page: Page): Promise<void> {
    const music = ((await hook(page, 'getSources')).origin as any).resources?.find((r: { id: string }) => r.id === 'board');
    expect(music.definition, 'G major, 4/4, 80 beats a minute').toMatchObject({ tonic: 55, beatsPerBar: 4, tempo: 80 });
    expect(music.definition.events.map((e: { degree: number | null; octave: number; beats: number }) => [e.degree, e.octave, e.beats]),
        'do 1 beat, re 2, ti (below do) 2, a rest, do 2').toEqual([[1, 1, 1], [2, 1, 2], [7, 0, 2], [null, 0, 1], [1, 1, 2]]);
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

/** A card: which, the beat it starts on (its column), and how many beats it is held there. */
type Item = readonly [card: string, at: number, beats: number];
const RHYTHM: readonly Item[] = [['ta', 0, 1], ['ta-a', 1, 2], ['ta', 3, 1], ['ta', 4, 1], ['shh', 5, 1], ['ta-a', 6, 2]];
/** The bells in the rows, whose line is two bars: ti held over the bar line is one card. */
const BELLS: readonly Item[] = [['do', 0, 1], ['re', 1, 2], ['ti', 3, 2], ['shh', 5, 1], ['do', 6, 2]];
/** The bells in the grid, whose lines are a bar each: ti is written again at the next line's start, as the stave writes it. */
const BELLS_GRID: readonly Item[] = [['do', 0, 1], ['re', 1, 2], ['ti', 3, 1], ['ti', 4, 1], ['shh', 5, 1], ['do', 6, 2]];
const laneItems = (style: LanesStyle, lane: 'rhythm' | 'pitch') => (lane === 'rhythm' ? RHYTHM : style === 'lanes' ? BELLS : BELLS_GRID);
/** The fixture's notes and its rest, each from the beat it is struck on to its end: G, A, F sharp, the rest, G. */
const NOTES: readonly (readonly [from: number, to: number])[] = [[0, 1], [1, 3], [3, 5], [5, 6], [6, 8]];
const noteAt = (beat: number) => NOTES.find(([from, to]) => from <= beat && beat < to)!;
/**
 * Whether a card only goes on sounding a note struck before it: the card in the column of the F sharp's second beat,
 * which is the ta tied over the bar line, and in the grid the bell written again at the start of the next line.
 */
const goesOn = ([, at]: Item) => noteAt(at)[0] !== at;
/**
 * Whether a card has been sung, is sounding, or is to come at a beat. The card a note is struck on sounds through all of
 * the note; a card that only goes on from it is never the one sounding; all of a note's cards are sung together.
 */
const stateAt = (item: Item, beat: number) => (noteAt(item[1])[1] <= beat ? 'sung' : !goesOn(item) && item[1] <= beat ? 'sounding' : 'to come');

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

/** The pixels of a part of a frame that pass a test: how many, and the rectangle round them. */
function extentIn(p: Pixels, r: Rect, test: (c: readonly number[]) => boolean): { n: number; x0: number; x1: number; y0: number; y1: number } {
    let n = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const { x, y, c } of pixelsIn(p, r)) {
        if (!test(c)) continue;
        n++;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
    }
    return { n, x0, x1, y0, y1 };
}

/**
 * That what is lit in a frame reaches each edge of `r` and no further, to 2.5 pixels: a lit box's edge is drawn across
 * its outline, and the notes in a box, which leave its middle lopsided, cannot move its edges.
 */
function expectEdges(found: { x0: number; x1: number; y0: number; y1: number }, r: Rect, what: string): void {
    const got = [found.x0, found.x1, found.y0, found.y1], want = [r.x, r.x + r.width, r.y, r.y + r.height];
    expect(got.map((v, i) => Math.abs(v - want[i]) <= 2.5), `${what}: lit from ${got.map((v) => v.toFixed(1))}, its edges at ${want.map((v) => v.toFixed(1))}`).toEqual([true, true, true, true]);
}

/** How many pixels of a part of a frame are dark: the lanes' ink (#1b1740), not the washes, the cards or their shadows. */
const inkIn = (p: Pixels, r: Rect) => [...pixelsIn(p, r)].filter(({ c }) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 120).length;

// ---- Where a frame of the fixture puts things (src/lanes/layout.ts) ----

const geoOf = (style: LanesStyle, w: number, h: number): LanesGeometry => lanesGeometry(style, w, h, 4, G_MAJOR);
const areaOf = (g: LanesGeometry, lane: LaneName) => g.areas.find((a) => a.lane === lane)!;
/** A beat's box on the stave. */
const boxIn = (g: LanesGeometry, beat: number): Rect => boxRectOf(g, areaOf(g, 'notation'), beat);
/** A card: its white back, in its beat's column. */
const cardIn = (g: LanesGeometry, lane: LaneName, at: number): Rect => cardRectOf(g, areaOf(g, lane), at);
/** A square a card's picture is fitted in, and how round its corners are cut (0 for square). */
interface Square extends Rect { readonly corner: number }
/**
 * The square a card's picture is fitted in: the card less its white edge, 6% of it each side (src/lanes/draw.ts). Its
 * corners are round about the same middle as the card's own, 6 pixels of a 360-pixel frame: the card's corner less the edge.
 */
function pictureIn(g: LanesGeometry, lane: LaneName, at: number): Square {
    const r = cardIn(g, lane, at), inset = r.width * 0.06;
    return { x: r.x + inset, y: r.y + inset, width: r.width - 2 * inset, height: r.height - 2 * inset, corner: 6 * g.k - inset };
}
/** How much ink is in the corner of a bell's picture where its length is written (a badge with a note in it). */
const badgeInk = (f: Pixels, picture: Rect) => inkIn(f, { x: picture.x + picture.width * 0.08, y: picture.y + picture.height * 0.08, width: picture.width * 0.27, height: picture.height * 0.27 });
/** How far across its own lane a rectangle's middle is: a column is as far across every lane. */
const acrossIn = (g: LanesGeometry, lane: LaneName, r: { x: number; width: number }) => r.x + r.width / 2 - areaOf(g, lane).rect.x;

/** The card files, as the lanes draw them (src/workspace/card-art.ts). */
const cardFile = (id: string) => `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, `src/teach/cards/${id}.jpg`)).toString('base64')}`;

/**
 * A card's picture as a frame draws it in a square (fitted in it, smoothed as the lanes smooth it, and cut to the
 * square's round corners), over white, at a strength: 1, or paler for a card that only goes on from another (TIED.picture).
 */
async function cardAsDrawn(page: Page, id: string, sq: Square, strength = 1): Promise<Pixels> {
    const [x0, y0, n, rgba] = await page.evaluate(async ([src, cx, cy, side, alpha, corner]) => {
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
        ctx.beginPath();
        ctx.roundRect(cx - side / 2 - x0, cy - side / 2 - y0, side, side, corner);
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.globalAlpha = alpha;
        ctx.drawImage(im, cx - dw / 2 - x0, cy - dh / 2 - y0, dw, dh);
        const d = ctx.getImageData(0, 0, n, n).data;
        let s = '';
        for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
        return [x0, y0, n, btoa(s)] as const;
    }, [cardFile(id), sq.x + sq.width / 2, sq.y + sq.height / 2, sq.width, strength, sq.corner] as const);
    return { x0, y0, w: n, h: n, data: Buffer.from(rgba, 'base64') };
}

/**
 * How unlike a card a square of a frame is: the mean difference of their pixels (0 to 255) over the square, but for its
 * top-left corner, where a bell's length is drawn over it.
 */
function unlike(frame: Pixels, sq: Rect, card: Pixels): number {
    let sum = 0, n = 0;
    for (const { x, y, c } of pixelsIn(frame, sq)) {
        if (x < sq.x + sq.width * 0.35 && y < sq.y + sq.height * 0.35) continue;
        const d = rgbAt(card, x, y);
        sum += Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]);
        n += 3;
    }
    return sum / n;
}

/** Which of `candidates` the card in a square of a frame is, with how unlike it each is. */
function whichCard(frame: Pixels, sq: Rect, candidates: ReadonlyMap<string, Pixels>): { card: string; scores: Record<string, number> } {
    const scores = Object.fromEntries([...candidates].map(([id, px]) => [id, Math.round(unlike(frame, sq, px) * 10) / 10]));
    const card = Object.entries(scores).sort((a, b) => a[1] - b[1])[0][0];
    return { card, scores };
}

/** The cards a lane can show, each as drawn in one square at a strength. */
async function candidatesFor(page: Page, items: readonly Item[], sq: Square, strength = 1): Promise<Map<string, Pixels>> {
    const out = new Map<string, Pixels>();
    for (const [id] of items) if (!out.has(id)) out.set(id, await cardAsDrawn(page, id, sq, strength));
    return out;
}

/**
 * Each card a lane of a frame shows, read from its pixels in its own beat's column, as [card, beat] with how unlike its
 * file it is: the frame must have every card unfaded and none lit over (before the first beat). A card that only goes on
 * from another is read against the files drawn paler, as it is; `full` is how unlike its file at full strength it is, so
 * a test can say that it is paler and not a fresh card.
 */
async function cardsShown(page: Page, f: Pixels, g: LanesGeometry, lane: 'rhythm' | 'pitch', items: readonly Item[]) {
    const out: { card: string; at: number; score: number; full: number; scores: Record<string, number> }[] = [];
    for (const item of items) {
        const [id, at] = item;
        const sq = pictureIn(g, lane, at);
        const { card, scores } = whichCard(f, sq, await candidatesFor(page, items, sq, goesOn(item) ? TIED.picture : 1));
        out.push({ card, at, score: scores[card], full: Math.round(unlike(f, sq, await cardAsDrawn(page, id, sq)) * 10) / 10, scores });
    }
    return out;
}

/** The mean difference of two frames' pixels (0 to 255) over a rectangle. */
function differ(a: Pixels, b: Pixels, r: Rect): number {
    let sum = 0, n = 0;
    for (const { x, y, c } of pixelsIn(a, r)) {
        const d = rgbAt(b, x, y);
        sum += Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]);
        n += 3;
    }
    return sum / n;
}

const PLAIN = rgbOf(LIT_LOOK.plain.fill);
const PALE = rgbOf(LIT_LOOK.colours.fill);
const GOLD = rgbOf(LIT_LOOK.colours.stroke);

/** Whether a pixel is the lit column's yellow or its gold edge, as drawn or under the card sounding's shadow: not a lane's wash, ink or white. */
const litLike = ([r, g, b]: readonly number[]) => r > 150 && g > 110 && r - b > 100 && g - b > 60;

/**
 * Where a card lane of a frame is lit: its yellow and gold pixels, how many, and the rectangle round them.
 * Looked for round and between the lane's cards, on each line of cards from the first column to the last; the cards
 * themselves, whose pictures have colours of their own (an orange bell), are left out. The card sounding covers most of
 * its lit column, so what is seen of it is its edge, gold, and the yellow round the card.
 */
function litColumnIn(f: Pixels, g: LanesGeometry, lane: 'rhythm' | 'pitch', items: readonly Item[]) {
    const area = areaOf(g, lane), side = area.cards!.side, pad = LIT_PAD * g.k, span = lineSpan(g, area);
    const cards = items.map(([, at]) => cardIn(g, lane, at));
    let n = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const cy of area.cards!.rows) {
        for (const { x, y, c } of pixelsIn(f, { x: span.from - 4, y: cy - side / 2 - pad - 4, width: span.to - span.from + 8, height: side + 2 * pad + 8 })) {
            if (cards.some((r) => x + 1 > r.x && x < r.x + r.width && y + 1 > r.y && y < r.y + r.height)) continue;
            if (!litLike(c)) continue;
            n++;
            x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
        }
    }
    return { n, x0, x1, y0, y1 };
}

/**
 * How much of a card's top edge is dark, from 0 to 1: the share of the pixels along the edge of its white back, between
 * its round corners, that are ink in the darkest of the rows the edge is drawn over. A ring is drawn over the whole edge;
 * a card that goes on has a thin edge in dashes, dark for a part of its length; any other card has none.
 */
function edgeInk(f: Pixels, r: Rect): number {
    const x0 = Math.ceil(r.x + r.width * 0.15), x1 = Math.floor(r.x + r.width * 0.85);
    let most = 0;
    for (let y = Math.floor(r.y) - 1; y <= Math.floor(r.y) + 1; y++) {
        let dark = 0;
        for (let x = x0; x < x1; x++) {
            const c = rgbAt(f, x, y);
            if (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 150) dark++;
        }
        most = Math.max(most, dark / (x1 - x0));
    }
    return most;
}
/** Whether a card is ringed: ink all along the top edge of its white back (the ring is drawn over the edge). */
const ringed = (f: Pixels, r: Rect) => edgeInk(f, r) > 0.9;
/** Whether a card's edge is in dashes: ink along a part of it, and not all. */
const inDashes = (f: Pixels, r: Rect) => { const e = edgeInk(f, r); return e > 0.25 && e < 0.8; };

/** Where a mask covers a tile drawn in `r` (drawContentMask), less the corners it rounds and a pixel's edge. */
function coveredOf(r: Rect, k: number): Rect {
    const margin = Math.max(3 * k, Math.min(14 * k, Math.min(r.width, r.height) * 0.1));
    const iw = r.width - 2 * margin, ih = r.height - 2 * margin;
    const cut = 0.35 * Math.min(10 * k, iw / 2, ih / 2) + 1;
    return { x: r.x + margin + cut, y: r.y + margin + cut, width: iw - 2 * cut, height: ih - 2 * cut };
}

/**
 * Whether the middle of a box shows the stave's lines and no more: each row of it one colour from side to side. A note,
 * its stem, a rest, a tie or the bar along a held note's beats is not.
 */
function onlyLines(p: Pixels, r: Rect): boolean {
    const x0 = Math.ceil(r.x + r.width * 0.15), x1 = Math.floor(r.x + r.width * 0.85);
    for (let y = Math.ceil(r.y + r.height * 0.1); y < Math.floor(r.y + r.height * 0.9); y++) {
        const first = rgbAt(p, x0, y);
        for (let x = x0 + 1; x < x1; x++) if (!near(rgbAt(p, x, y), first, 10)) return false;
    }
    return true;
}

/** How many rows of the middle of a box have something drawn on them: a row is told by the pixel at its start, which is not the paper's white. */
function rowsDrawnIn(p: Pixels, r: Rect): number {
    const x = Math.ceil(r.x + r.width * 0.5);
    let rows = 0;
    for (let y = Math.ceil(r.y + r.height * 0.1); y < Math.floor(r.y + r.height * 0.9); y++) {
        const c = rgbAt(p, x, y);
        if (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 240) rows++;
    }
    return rows;
}

/** How many pixels of `r` are more than `tol` from the colour most of them are: none, where all of it is one colour. */
function unlikeMost(p: Pixels, r: Rect, tol: number): number {
    const px = [...pixelsIn(p, r)].map(({ c }) => c);
    const counts = new Map<string, number>();
    for (const c of px) counts.set(c.join(), (counts.get(c.join()) ?? 0) + 1);
    const most = [...counts].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    return px.filter((c) => !near(c, most, tol)).length;
}

/**
 * The fixture's frames in a style, at 640 x 360. Before the first beat: every card in its own beat's column, as its file
 * draws it (a card that only goes on from another paler, its edge in dashes), none ringed and nothing lit. Then at each
 * beat: its box lit on the stave and its column lit in both card lanes; the card the note was struck on ringed, through
 * every beat of the note, and no other; those sung faded, a note's cards together; and the rest as they were.
 */
async function expectTheBeats(page: Page, style: LanesStyle): Promise<void> {
    const H = 360;
    const g = geoOf(style, 640, H);
    const before = await frameAt(page, BEFORE, H);
    for (const lane of ['rhythm', 'pitch'] as const) {
        const items = laneItems(style, lane);
        const shown = await cardsShown(page, before, g, lane, items);
        expect(shown.map((c) => [c.card, c.at]), `${lane}: each card in its own beat's column (${JSON.stringify(shown.map((c) => c.scores))})`)
            .toEqual(items.map(([card, at]) => [card, at]));
        for (const c of shown) expect(c.score, `${lane} ${c.card} at ${c.at}: as its file draws it`).toBeLessThan(4);
        for (const item of items) {
            const [card, at] = item, what = `${lane} ${card} at ${at}`;
            expect(ringed(before, cardIn(g, lane, at)), `${what}: none ringed before the first beat`).toBe(false);
            // A card that goes on is not a fresh attack, and does not look like one: paler than its file, its edge in
            // dashes. Every other card is its file, with no edge.
            const full = shown.find((c) => c.at === at)!.full;
            if (goesOn(item)) {
                expect(full, `${what}: paler than its file`).toBeGreaterThan(8);
                expect(inDashes(before, cardIn(g, lane, at)), `${what}: its edge in dashes (${edgeInk(before, cardIn(g, lane, at)).toFixed(2)})`).toBe(true);
            } else {
                expect(full, `${what}: its file at full strength`).toBeLessThan(4);
                expect(edgeInk(before, cardIn(g, lane, at)), `${what}: no edge`).toBeLessThan(0.05);
            }
        }
        expect(litColumnIn(before, g, lane, items).n, `${lane}: nothing lit in the count-in`).toBe(0);
    }
    expect(colourIn(before, areaOf(g, 'notation').rect, PLAIN).n, 'notation: nothing lit in the count-in').toBeLessThan(10);

    for (const beat of BEATS) {
        const f = await frameAt(page, midOf(beat), H);
        const box = boxIn(g, beat);
        const lit = extentIn(f, areaOf(g, 'notation').rect, (c) => near(c, PLAIN, 4));
        expect(lit.n, `beat ${beat}: its box lit`).toBeGreaterThan(0.4 * box.width * box.height);
        expectEdges(lit, box, `beat ${beat}: the beat's own box, and nothing else on the stave`);
        for (const lane of ['rhythm', 'pitch'] as const) {
            // The column lit in a card lane is the box's: as far across its lane as the box is across the stave's, from
            // just over the beat's own card to just under it, and nothing else in the lane is lit.
            const column = litColumnIn(f, g, lane, laneItems(style, lane));
            const card = cardIn(g, lane, beat), pad = LIT_PAD * g.k;
            const x = areaOf(g, lane).rect.x + acrossIn(g, 'notation', box) - box.width / 2;
            expect(column.n, `beat ${beat}, ${lane}: its column lit`).toBeGreaterThan(80);
            expectEdges(column, { x, y: card.y - pad, width: box.width, height: card.height + 2 * pad }, `beat ${beat}, ${lane}: the box's column, and nothing else in the lane`);
            for (const item of laneItems(style, lane)) {
                const [card, at] = item;
                const state = stateAt(item, beat);
                const what = `beat ${beat}, ${lane} ${card} at ${at} (${state})`;
                expect(ringed(f, cardIn(g, lane, at)), `${what}: ringed while its note sounds, if the note was struck on it, and only then`).toBe(state === 'sounding');
                if (goesOn(item) && state !== 'sung') expect(inDashes(f, cardIn(g, lane, at)), `${what}: its edge in dashes still`).toBe(true);
                const d = differ(f, before, pictureIn(g, lane, at));
                if (state === 'sung') expect(d, `${what}: faded`).toBeGreaterThan(5);
                else expect(d, `${what}: as it was`).toBeLessThan(0.5);
            }
        }
    }
}

test.describe('See Song\'s lanes: a tune written on the stave, three ways at once @lanes', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('written by its keys, the brief\'s tune in Lanes: every card in its own beat\'s column, the beat now lit in its column in all three lanes, the card a note is struck on ringed while it sounds and those sung faded; a tie under the two cards of the note held over the bar line, the second paler and in dashes', async ({ page }) => {
        test.setTimeout(150_000);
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
        await expectTheBeats(page, 'lanes');

        // In the rows the columns run straight down all three lanes: a card's middle is its box's, across the frame.
        const g = geoOf('lanes', 640, 360);
        for (const [, at] of [...RHYTHM, ...BELLS]) {
            for (const lane of ['rhythm', 'pitch'] as const) {
                const card = cardIn(g, lane, at), box = boxIn(g, at);
                expect(Math.abs(card.x + card.width / 2 - (box.x + box.width / 2)), `${lane} at ${at}: under or over its box`).toBeLessThan(1e-6);
            }
        }

        // The tie: under ta at beat 3 and ta at beat 4, the F sharp held over the bar line; none under two cards that are
        // two notes. Looked for before the first beat, when every card and tie is unfaded and nothing is lit or ringed:
        // the dark pixels between two cards' middles, under both cards.
        const f = await frameAt(page, BEFORE, 720);
        const g720 = geoOf('lanes', 1280, 720);
        const tieUnder = (a: number, b: number) => {
            const [ra, rb] = [cardIn(g720, 'rhythm', a), cardIn(g720, 'rhythm', b)];
            const x0 = ra.x + ra.width / 2, x1 = rb.x + rb.width / 2;
            // From just under the cards: clear of the edge in dashes of a card that goes on, which is drawn over its foot.
            return inkIn(f, { x: x0, y: ra.y + ra.height + 1.5 * g720.k, width: x1 - x0, height: 10 * g720.k });
        };
        expect(tieUnder(3, 4), 'ta at beat 3 tied to ta at beat 4').toBeGreaterThan(150);
        for (const [a, b] of [[0, 1], [1, 3], [4, 5], [5, 6]]) expect(tieUnder(a, b), `beats ${a} and ${b}: two notes, no tie`).toBe(0);

        // On the F sharp's second beat the bell that was struck is still the one ringed, and it says a minim: the beat's
        // column is lit beside it, with no second bell in it ("One bell per sounding note"). In the rhythm lane the ring
        // is on the ta that was struck, and the ta tied on is in the lit column, paler and in dashes.
        const held = await frameAt(page, midOf(4), 720);
        expect([ringed(held, cardIn(g720, 'pitch', 3)), ringed(held, cardIn(g720, 'rhythm', 3)), ringed(held, cardIn(g720, 'rhythm', 4))], 'the rings on beat 4').toEqual([true, true, false]);
        expect(inDashes(held, cardIn(g720, 'rhythm', 4)), 'the ta tied on: in dashes').toBe(true);
        const column4 = pictureIn(g720, 'pitch', 4);
        expect(extentIn(held, column4, litLike).n, 'the bells\' column on beat 4: lit, with no card in it').toBeGreaterThan(0.6 * column4.width * column4.height);
        expect(badgeInk(held, pictureIn(g720, 'pitch', 3)), 'the bell struck says how long its note is').toBeGreaterThan(20);
    });

    test('a card\'s picture has round corners, nested in the card\'s own: in each corner of its square the card\'s white shows, where the picture\'s file has its own colour', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        const white = (p: Pixels, r: Rect) => [...pixelsIn(p, r)].filter(({ c }) => c.every((v) => v >= 250)).length;
        for (const style of ['lanes', 'lanesGrid'] as const) {
            await chooseLanes(page, style);
            for (const height of [360, 720] as const) {
                // Before the first beat: every card unfaded, none lit or ringed.
                const f = await frameAt(page, BEFORE, height);
                const g = geoOf(style, (height * 16) / 9, height);
                expect(CARD.corner, 'the card\'s own corner, which the picture\'s is nested in').toBe(6);
                for (const lane of ['rhythm', 'pitch'] as const) for (const item of laneItems(style, lane)) {
                    // A card at full strength: one that only goes on is paler, and is read with the others in the first test.
                    if (goesOn(item)) continue;
                    const [id, at] = item;
                    const sq = pictureIn(g, lane, at);
                    expect(sq.corner, `${style} at ${height}: round by more than a pixel`).toBeGreaterThan(1.4 * g.k);
                    const round = await cardAsDrawn(page, id, sq), square = await cardAsDrawn(page, id, { ...sq, corner: 0 });
                    // Each corner of the picture's square: a patch as wide and as high as the corner is round, and a pixel
                    // more outwards, into the card's white edge, so that the corner's outermost pixels are whole in it.
                    const patches = [0, 1].flatMap((right) => [0, 1].map((low): Rect => ({
                        x: sq.x + (right ? sq.width - sq.corner : -1), y: sq.y + (low ? sq.height - sq.corner : -1), width: sq.corner + 1, height: sq.corner + 1,
                    })));
                    // A frame is not its card's file pixel for pixel (the two are smoothed apart), so each corner is read
                    // against both: the file cut to round corners, and the file square.
                    const what = `${style} at ${height}, ${lane} ${id} at beat ${at}`;
                    const asRound = patches.map((patch) => differ(f, round, patch)), asSquare = patches.map((patch) => differ(f, square, patch));
                    const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
                    // Over its four corners the frame is nearer the round picture than the square one. At 360 a corner is
                    // under three pixels, most of them shared with the white edge; at 720, six, and it is plainer.
                    expect(sum(asRound) / sum(asSquare), `${what}: unlike the round picture ${asRound.map((v) => v.toFixed(1))}, the square ${asSquare.map((v) => v.toFixed(1))}`)
                        .toBeLessThan(height === 720 ? 0.5 : 0.8);
                    if (height === 720) {
                        patches.forEach((patch, n) => {
                            expect(asRound[n], `${what}, corner ${n}: nearer the round picture`).toBeLessThan(asSquare[n]);
                            expect(white(f, patch), `${what}, corner ${n}: more of the card's white shows in it than round the square picture, whose colour reaches its corner`)
                                .toBeGreaterThan(white(square, patch));
                        });
                    }
                    // Along its sides, half-way, the picture reaches the square's edge as its file does.
                    const mids: Rect[] = [
                        { x: sq.x + sq.width / 2 - 2, y: sq.y, width: 4, height: 2 }, { x: sq.x + sq.width / 2 - 2, y: sq.y + sq.height - 2, width: 4, height: 2 },
                        { x: sq.x, y: sq.y + sq.height / 2 - 2, width: 2, height: 4 }, { x: sq.x + sq.width - 2, y: sq.y + sq.height / 2 - 2, width: 2, height: 4 },
                    ];
                    for (const m of mids) {
                        expect(white(f, m), `${style} at ${height}, ${lane} ${id}: its sides are whole`).toBe(0);
                        expect(differ(f, square, m)).toBeLessThan(2);
                    }
                }
            }
        }
    });

    test('each lane\'s label shows its section\'s picture without the picture\'s dark frame', async ({ page }) => {
        // The owner, 22 December 2026: "Remove unwanted frames through presentation cropping or masking only. Preserve the
        // originals." The pictures (the menu's own) have a dark frame at their edge, and a thin arc of it showed at the
        // top, the foot and each side of every label's circle. The picture is now drawn larger than its circle, so the
        // frame falls outside: at the circle's rim, at each of those four places, the picture is its light ground. (With
        // the frame in sight the rim was 109 to 188 bright of 255 there; without it, 223 to 254.)
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        for (const style of ['lanes', 'lanesGrid'] as const) {
            await chooseLanes(page, style);
            for (const H of [360, 720] as const) {
                const f = await frameAt(page, BEFORE, H);
                const g = geoOf(style, (H * 16) / 9, H);
                for (const a of g.areas) {
                    const { cx, cy, size } = a.label.icon, r = size / 2 - g.k;
                    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                        // The outermost pixel of the circle the picture is cut to.
                        const [x, y] = [Math.floor(cx + dx * (r - 0.5)), Math.floor(cy + dy * (r - 0.5))];
                        const c = rgbAt(f, x, y);
                        expect(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], `${style} at ${H}, ${a.lane}: at ${dx}, ${dy} of its circle's rim (${c})`).toBeGreaterThan(210);
                    }
                }
            }
        }
        // The pictures' files are as they were: the frame is there, 4 to 20 pixels in, in each of them.
        const frames = await page.evaluate(async (files) => Promise.all(files.map(async (src) => {
            const im = new Image();
            im.src = src;
            await im.decode();
            const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
            const ctx = c.getContext('2d')!;
            ctx.drawImage(im, 0, 0);
            const d = ctx.getImageData(0, Math.floor(c.height / 2), 30, 1).data;
            return [im.naturalWidth, [...Array(30).keys()].filter((x) => d[x * 4 + 3] > 200 && d[x * 4] + d[x * 4 + 1] + d[x * 4 + 2] < 270).length];
        })), ['rhythm', 'notation', 'pitch'].map((n) => `data:image/png;base64,${fs.readFileSync(path.join(ROOT, `src/hub/icons/${n}.png`)).toString('base64')}`));
        for (const [width, dark] of frames) expect([width, dark >= 8], 'a 560-pixel picture with its frame').toEqual([560, true]);
    });

    test('each lane\'s name, in the app\'s font, fits the rows\' column of labels, so the rows draw it as big as the grid does', async ({ page }) => {
        await startMaking(page);
        // At a 360-high frame's size (k = 1): the label's font, and the room the rows' column leaves for a name.
        const room = LABEL_COLUMN - PILL.inset - PILL.icon - PILL.gap - PILL.end;
        const measured = await page.evaluate(async ({ names, size }) => {
            const font = `700 ${size}px Andika`;
            await document.fonts.load(font);
            const ctx = document.createElement('canvas').getContext('2d')!;
            ctx.font = `${font}, sans-serif`;
            return { loaded: document.fonts.check(font), widths: names.map((n) => ctx.measureText(n).width) };
        }, { names: Object.values(LANE_NAMES), size: PILL.font });
        expect(measured.loaded, 'measured in Andika, not a font in its place').toBe(true);
        Object.values(LANE_NAMES).forEach((name, i) => expect(measured.widths[i], name).toBeLessThanOrEqual(room));
    });

    test('Lanes grid: each lane in a square of its own and the tune named in the fourth; a bar a line, every card in its own beat\'s column, the beat now lit in its column in every square', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeTheFixture(page);
        await expectTheFixture(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanesGrid');
        const notes = (await hook(page, 'frameFingerprints', [BEFORE, ...BEATS.map(midOf), AFTER])).map((f: { notes: string }) => f.notes);
        expect(notes).toEqual(['lanes before', ...BEATS.map((b) => `lanes ${b}`), 'lanes 7']);
        await expectTheBeats(page, 'lanesGrid');
        // A line of cards is level with its line of stave: a bell's middle with its box's (the rhythm a little higher, for its ties).
        const g = geoOf('lanesGrid', 640, 360);
        for (const [, at] of BELLS_GRID) {
            const bell = cardIn(g, 'pitch', at), box = boxIn(g, at);
            const down = (r: Rect, lane: LaneName) => r.y + r.height / 2 - areaOf(g, lane).rect.y;
            expect(Math.abs(down(bell, 'pitch') - down(box, 'notation')), `the bell at ${at} level with its box`).toBeLessThan(1e-6);
        }
        // The fourth square names the tune: words in ink on its wash.
        expect(inkIn(await frameAt(page, midOf(0), 360), g.about!), 'the title, time and key').toBeGreaterThan(150);

        // The F sharp is held over the line's end. The bell struck, at the end of the first line, says its note's whole
        // length and keeps the ring on the second beat; the bell written again at the start of the next line says no
        // length (it is no new note), is paler and in dashes, and is in the lit column, not ringed.
        const g720 = geoOf('lanesGrid', 1280, 720);
        const held = await frameAt(page, midOf(4), 720);
        const [struck, again] = [cardIn(g720, 'pitch', 3), cardIn(g720, 'pitch', 4)];
        expect([ringed(held, struck), ringed(held, again), inDashes(held, again)], 'on beat 4: the bell struck ringed, the bell written again in dashes').toEqual([true, false, true]);
        expect(badgeInk(held, pictureIn(g720, 'pitch', 3)), 'the bell struck: its length').toBeGreaterThan(20);
        expect(badgeInk(held, pictureIn(g720, 'pitch', 4)), 'the bell written again: no length').toBe(0);
        const lit = litColumnIn(held, g720, 'pitch', BELLS_GRID);
        expect(lit.n, 'its column lit').toBeGreaterThan(300);
        expect([lit.x0 >= again.x - LIT_PAD * g720.k - 8, lit.y0 >= again.y - LIT_PAD * g720.k - 3], 'on the second line, round the bell written again').toEqual([true, true]);
        expect(lit.y0, 'and nothing lit on the first line').toBeGreaterThan(struck.y + struck.height);
    });

    test('with Bell colours, each bell is the colour of its note\'s head on the stave, in the box lit: do red, re orange, ti pink', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await page.getByRole('switch', { name: 'Bell colours' }).check();
        await writeTheFixture(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        const W = 1280, H = 720;
        const g = geoOf('lanes', W, H);
        /** Which bell colour most of a part of a frame is, each as `seen` turns it, with how many pixels of each. */
        const mostly = (f: Pixels, r: Rect, seen: (c: number[]) => number[], tol: number) => {
            const counts = BELL_COLOURS.map((hex) => colourIn(f, r, seen(rgbOf(hex)), tol).n);
            return { point: counts.indexOf(Math.max(...counts)) + 1, counts };
        };
        // The lit box is its colour multiplied onto the page, so a head in it is its bell's colour multiplied by it.
        const inPale = (c: number[]) => c.map((v, j) => Math.round((v * PALE[j]) / 255));
        for (const [beat, point] of [[0, 1], [1, 2], [3, 7], [6, 1]] as const) {
            const f = await frameAt(page, midOf(beat), H);
            // The bell starting on the beat, in its column, and the beat's box.
            const box = boxIn(g, beat), bell = pictureIn(g, 'pitch', beat);
            expect(colourIn(f, box, PALE, 3).n, `beat ${beat}: a pale box`).toBeGreaterThan(0.3 * box.width * box.height);
            expect(colourIn(f, areaOf(g, 'notation').rect, GOLD, 6).n, `beat ${beat}: in a gold frame`).toBeGreaterThan(40);
            const head = mostly(f, box, inPale, 12);
            const card = mostly(f, bell, (c) => c, 30);
            expect(head.point, `beat ${beat}: the head is scale point ${point}'s colour (${head.counts})`).toBe(point);
            expect(head.counts[point - 1], `beat ${beat}: a head's worth of it`).toBeGreaterThan(80);
            // The bell's body is about a twelfth of its picture's square; no other bell's colour is in it.
            const square = bell.width * bell.height;
            expect(card.point, `beat ${beat}: so is the bell (${card.counts})`).toBe(point);
            expect(card.counts[point - 1], `beat ${beat}: a bell's worth of it`).toBeGreaterThan(0.05 * square);
            for (const [i, n] of card.counts.entries()) if (i !== point - 1) expect(n, `beat ${beat}: no scale point ${i + 1}'s colour on the bell`).toBeLessThan(0.01 * square);
        }
    });

    // A stage hides a beat in every lane. With it goes what would give the beat away: the owner, 22 December 2026,
    // "suppress ties or fragments that would disclose information intentionally hidden from pupils". KD107: the pitch
    // written under a hidden box stayed in sight, as did the bar along a hidden note's held beats (at the note's height on
    // the stave), the ties, and all the rest of a note whose first beat was hidden.
    test('a stage of the scaffold puts a cover on each beat it hides, in every lane and nowhere else, and draws a note only up to its first hidden beat; in the stage\'s video as in its preview', {
        tag: ['@KD107'],
    }, async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        const saved = await saveAnyway(page);
        // Stages are given on the Sync view, in See Song: beats 1 and 4 hidden from stage 1. Beat 1 is the A, held through
        // beat 2; beat 4 is the second beat of the F sharp, struck on beat 3 and tied over the bar line.
        await openApp(page);
        await loadAndWait(page, JSON.stringify({ ...saved, currentView: 'sync-view' }), { name: 'lanes.json' });
        await stagesSwitch(page).check();
        await levelButton(page, 1).click();
        await navItems(page).nth(1).click();
        await navItems(page).nth(4).click();
        // Stage 1 shows a blank tile: picture and word both covered (by default it covers only the word).
        await modeButton(page, 'Blank tile').click();
        const stages = await hook(page, 'getStages');
        expect(stages.steps).toEqual([0, 1, 0, 0, 1, 0, 0, 0]);
        expect(stages.config.levelModes[0]).toBe('blank');
        expect(await presentation(page), 'still in lanes').toBe('lanes');

        const W = 640, H = 360, k = H / 360;
        const g = geoOf('lanes', W, H);
        const notation = areaOf(g, 'notation');
        for (const beat of [0, 3, 4, 6]) {
            const t = midOf(beat);
            // Full support is stage 0. Not the preview: choosing how stage 1 looks shows stage 1 there.
            const full = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', t, H, { stage: 0 }));
            const stage = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', t, H, { stage: 1 }));
            // The covers, whatever the beat (the page shows them all): one on each hidden beat in every lane. On the stave,
            // beat 1's box and beat 4's, and the pitch written under the A. In the card lanes, the card in each hidden
            // beat's column: the A's ta-a and re; the ta tied on, on beat 4; and a bell on beat 4, where the full video
            // has only the bar along ti: the bell is cut where the stave cuts its note, at the bar line.
            const masked: { what: string; r: Rect; within: Rect; drawn: boolean }[] = [];
            for (const b of [1, 4]) masked.push({ what: `box ${b}`, r: boxIn(g, b), within: boxIn(g, b), drawn: true });
            masked.push({ what: 'the pitch under 1', r: nameRectOf(g, notation, 1), within: nameRectOf(g, notation, 1), drawn: true });
            for (const [lane, card, at] of [['rhythm', 'ta-a', 1], ['rhythm', 'ta', 4], ['pitch', 're', 1], ['pitch', 'ti', 4]] as const) {
                masked.push({ what: `${lane === 'rhythm' ? 'rhythm' : 'bell'} ${card} at ${at}`, r: pictureIn(g, lane, at), within: cardIn(g, lane, at), drawn: !(lane === 'pitch' && at === 4) });
            }
            // What is left out with them, drawn in the full video and not in the stage's. Of the A, hidden where it is
            // struck: the bar along its two beats in each card lane, and on the stave in the box it is held through, which
            // no cover stands on (the stage did not hide it). Of the F sharp, cut at its hidden half: the tie under ta and
            // ta, the stave's tie, and the bar along ti; and its bell says a crotchet, which is all of it left in sight.
            const across = (lane: LaneName, x: number) => areaOf(g, lane).rect.x + (x - notation.rect.x);
            const barAlong = (lane: 'rhythm' | 'pitch', at: number, to: number): Rect => {
                const card = cardIn(g, lane, at), end = boxIn(g, to);
                return { x: card.x + card.width + 1, y: card.y + card.height / 2 - 6 * k, width: across(lane, end.x + end.width) - (card.x + card.width + 1), height: 12 * k };
            };
            const [ta3, ta4, ti3] = [cardIn(g, 'rhythm', 3), cardIn(g, 'rhythm', 4), pictureIn(g, 'pitch', 3)];
            const [box2, box3, box4] = [boxIn(g, 2), boxIn(g, 3), boxIn(g, 4)];
            const gone: { what: string; r: Rect; least: number }[] = [
                { what: 'rhythm: the bar along ta-a', r: barAlong('rhythm', 1, 2), least: 8 },
                { what: 'bells: the bar along re', r: barAlong('pitch', 1, 2), least: 8 },
                { what: 'the stave: the bar along the A, in the box it is held through', r: box2, least: 8 },
                { what: 'rhythm: the tie under ta and ta', r: { x: ta3.x + ta3.width / 2, y: ta3.y + ta3.height + 1, width: ta4.x + ta4.width / 2 - (ta3.x + ta3.width / 2), height: 12 * k }, least: 8 },
                { what: 'the stave: the tie from the F sharp', r: { x: box3.x + box3.width / 2, y: box3.y + box3.height / 2, width: box4.x - (box3.x + box3.width / 2), height: box3.height / 2 }, least: 8 },
                { what: 'bells: the bar along ti', r: barAlong('pitch', 3, 4), least: 8 },
                { what: 'bells: ti says a crotchet, not a minim', r: { x: ti3.x + ti3.width * 0.08, y: ti3.y + ti3.height * 0.08, width: ti3.width * 0.27, height: ti3.height * 0.27 }, least: 2 },
            ];
            // On the F sharp's second beat the full video keeps the ring on the two cards struck; the stage's has moved it
            // to the covers and the cards struck are sung, as a note that ended there. So then those four cards are not as
            // they were, nor the shadow round the card sounding, which is soft for 10 pixels and falls 2 lower.
            const struck = [cardIn(g, 'rhythm', 3), cardIn(g, 'pitch', 3)], covers = [cardIn(g, 'rhythm', 4), cardIn(g, 'pitch', 4)];
            const shadow = 13 * k;
            const moved = beat === 4 ? [...struck, ...covers].map((r) => ({ x: r.x - shadow, y: r.y - shadow, width: r.width + 2 * shadow, height: r.height + 2 * shadow })) : [];
            const inside = (x: number, y: number) => [...masked.map((m) => m.within), ...gone.map((m) => m.r), ...moved].some((r) => x >= r.x - 2 && x <= r.x + r.width + 2 && y >= r.y - 2 && y <= r.y + r.height + 2);
            let outside = 0;
            for (const { x, y, c } of pixelsIn(full, { x: 0, y: 0, width: W, height: H })) {
                const d = rgbAt(stage, x, y);
                if (c.some((v, j) => Math.abs(v - d[j]) > 6) && !inside(x, y)) outside++;
            }
            expect(outside, `beat ${beat}: the stage changes nothing but what it hides (${[...masked, ...gone].map((m) => m.what)})`).toBe(0);
            // Under its cover, a hidden box, pitch or card is one plain colour: nothing of its lines or picture shows
            // through, even on a faded card, where the full video has some to hide.
            for (const m of masked) {
                const covered = coveredOf(m.r, k);
                if (m.drawn) expect(unlikeMost(full, covered, 24), `beat ${beat}: ${m.what} has lines, letters or a picture to hide`).toBeGreaterThan(m.what.startsWith('the pitch') ? 6 : 15);
                expect(unlikeMost(stage, covered, 6), `beat ${beat}: ${m.what} is hidden`).toBe(0);
            }
            // And what went with them is gone: there, the two videos are not the same.
            for (const m of gone) {
                const changed = [...pixelsIn(full, m.r)].filter(({ x, y, c }) => c.some((v, j) => Math.abs(v - rgbAt(stage, x, y)[j]) > 12)).length;
                expect(changed, `beat ${beat}: ${m.what}`).toBeGreaterThan(m.least);
            }
            // No cover on the box the A is held through: its lines are in sight, with nothing on them. The bar the full
            // video has there runs from side to side as the lines do, so it is told by its rows: at least two more.
            expect(onlyLines(stage, box2), `beat ${beat}: box 2 shows the stave's lines and no more`).toBe(true);
            expect(rowsDrawnIn(full, box2) - rowsDrawnIn(stage, box2), `beat ${beat}: the rows of the A's bar, which the full video has`).toBeGreaterThanOrEqual(2);
            // The ring: on the cards struck while the F sharp's first beat sounds, on the covers on its second, where the
            // full video keeps it on the cards struck. Nothing says that beat 4 goes on from beat 3.
            if (beat === 3 || beat === 4) {
                expect(struck.map((r) => ringed(stage, r)), `beat ${beat}: the stage's ring on the cards struck`).toEqual([beat === 3, beat === 3]);
                expect(covers.map((r) => ringed(stage, r)), `beat ${beat}: the stage's ring on the covers`).toEqual([beat === 4, beat === 4]);
                expect(struck.map((r) => ringed(full, r)), `beat ${beat}: the full video's ring stays on the cards struck`).toEqual([true, true]);
            }
            expect(masked.map((m) => m.what), `beat ${beat}: what is hidden`)
                .toEqual(['box 1', 'box 4', 'the pitch under 1', 'rhythm ta-a at 1', 'rhythm ta at 4', 'bell re at 1', 'bell ti at 4']);
        }
        // Word only: a cover keeps its card's word, under its covered picture. The bell on beat 4 stands where the stave
        // writes the note again, so it is a card of its own with its word, as the ta tied on is in the rhythm.
        await modeButton(page, 'Word only').click();
        const words = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', BEFORE, H, { stage: 1 }));
        for (const lane of ['rhythm', 'pitch'] as const) {
            const picture = pictureIn(g, lane, 4), inner = coveredOf(picture, k);
            expect(unlikeMost(words, { ...inner, height: inner.height * 0.55 }, 6), `word only: ${lane} on beat 4, its picture covered`).toBe(0);
            // The word's strip, inside what a cover would cover: under a blank cover it would be one plain colour.
            expect(unlikeMost(words, { ...inner, y: picture.y + picture.height * 0.72, height: picture.height * 0.16 }, 24), `word only: ${lane} on beat 4, its word in sight`).toBeGreaterThan(3);
        }
        await modeButton(page, 'Blank tile').click();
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

    test('a stage that hides the beat a note is struck on: one cover there in every lane, and nothing of the note after it, in each of the stage\'s looks', {
        tag: ['@KD107'],
    }, async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        // The grid, whose lines are a bar each: the F sharp, struck on beat 3, is held over the line's end onto beat 4.
        await chooseLanes(page, 'lanesGrid');
        const saved = await saveAnyway(page);
        await openApp(page);
        await loadAndWait(page, JSON.stringify({ ...saved, currentView: 'sync-view' }), { name: 'lanes.json' });
        await stagesSwitch(page).check();
        await levelButton(page, 1).click();
        // Beat 3 alone is hidden. Beat 4 showed the same note three times over: on the stave, in the rhythm and as a bell.
        await navItems(page).nth(3).click();
        expect((await hook(page, 'getStages')).steps).toEqual([0, 0, 0, 1, 0, 0, 0, 0]);

        const W = 640, H = 360, k = H / 360;
        const g = geoOf('lanesGrid', W, H);
        const notation = areaOf(g, 'notation');
        const frames = async () => ({
            full: await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', BEFORE, H, { stage: 0 })),
            stage: await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', BEFORE, H, { stage: 1 })),
        });
        const plain = (f: Pixels, r: Rect) => unlikeMost(f, coveredOf(r, k), 6) === 0;
        const same = (a: Pixels, b: Pixels, r: Rect) => differ(a, b, r) < 0.5;
        /**
         * A card's picture above its word, and its word, clear of where the two covers meet: the word is the strip at a
         * tile's foot, 30% of what a cover covers, which is the tile less a margin (drawContentMask).
         */
        const pictureOf = (r: Rect): Rect => ({ ...r, height: r.height * 0.6 });
        const wordOf = (r: Rect): Rect => ({ ...r, y: r.y + r.height * 0.72, height: r.height * 0.16 });
        const lanes = ['rhythm', 'pitch'] as const;
        /** Nothing of the note on beat 4: the stave's box holds its lines alone, and no card stands in that column. */
        const nothingOnBeat4 = (f: { full: Pixels; stage: Pixels }, look: string) => {
            expect(onlyLines(f.stage, boxIn(g, 4)), `${look}: box 4 shows the stave's lines and no more`).toBe(true);
            expect(onlyLines(f.full, boxIn(g, 4)), `${look}: where the full video has the note written again`).toBe(false);
            for (const lane of lanes) {
                // A card, covered or not, has a white back round its picture: here there is the lane's own colour alone.
                expect(unlikeMost(f.stage, cardIn(g, lane, 4), 6), `${look}: no card in ${lane} on beat 4`).toBe(0);
                expect(unlikeMost(f.full, cardIn(g, lane, 4), 24), `${look}: where the full video has one`).toBeGreaterThan(15);
            }
            // The cover is on the beat the stage hides, and nowhere else: the next beats are as they were.
            for (const b of [1, 5, 6]) expect(same(f.full, f.stage, boxIn(g, b)), `${look}: box ${b} as it was`).toBe(true);
        };

        // Blank tile: beat 3's box, the pitch under it and its card in each lane covered.
        await modeButton(page, 'Blank tile').click();
        let f = await frames();
        expect(plain(f.stage, boxIn(g, 3)), 'blank: box 3 covered').toBe(true);
        expect(plain(f.stage, nameRectOf(g, notation, 3)), 'blank: the pitch under beat 3 covered').toBe(true);
        for (const lane of lanes) expect(plain(f.stage, pictureIn(g, lane, 3)), `blank: ${lane} on beat 3 covered`).toBe(true);
        nothingOnBeat4(f, 'blank');

        // Word only: the pictures covered (the box whole, each card above its word); the words in sight.
        await modeButton(page, 'Word only').click();
        f = await frames();
        expect(plain(f.stage, boxIn(g, 3)), 'word only: box 3 covered').toBe(true);
        expect(same(f.full, f.stage, nameRectOf(g, notation, 3)), 'word only: the pitch under beat 3 in sight').toBe(true);
        for (const lane of lanes) {
            expect(differ(f.full, f.stage, pictureOf(pictureIn(g, lane, 3))), `word only: ${lane} on beat 3, its picture covered`).toBeGreaterThan(3);
            expect(same(f.full, f.stage, wordOf(pictureIn(g, lane, 3))), `word only: ${lane} on beat 3, its word in sight`).toBe(true);
        }
        nothingOnBeat4(f, 'word only');

        // Picture only, the look a stage has until another is chosen: the words covered, the pictures in sight, and so
        // nothing is left out. On the stave the picture is the box, with its notes and its tie, low notes and all; the
        // word is the pitch under it. Beat 4 is not hidden: its cards are as they were, words and all.
        await modeButton(page, 'Picture only').click();
        f = await frames();
        for (const b of [3, 4]) expect(same(f.full, f.stage, boxIn(g, b)), `picture only: box ${b} as it was`).toBe(true);
        expect(plain(f.stage, nameRectOf(g, notation, 3)), 'picture only: the pitch under beat 3 covered').toBe(true);
        expect(unlikeMost(f.full, coveredOf(nameRectOf(g, notation, 3), k), 24), 'which the full video has to hide').toBeGreaterThan(6);
        for (const lane of lanes) {
            expect(same(f.full, f.stage, pictureOf(pictureIn(g, lane, 3))), `picture only: ${lane} on beat 3, its picture as it was`).toBe(true);
            expect(differ(f.full, f.stage, wordOf(pictureIn(g, lane, 3))), `picture only: ${lane} on beat 3, its word covered`).toBeGreaterThan(2);
            expect(same(f.full, f.stage, cardIn(g, lane, 4)), `picture only: ${lane} on beat 4 as it was`).toBe(true);
        }
    });

    // KD108: on the sheet, the style a tune written on the stave opens in, a stage leaves the same in sight as KD107
    // says of the lanes. The sheet's covers are See Song's own, over the tiles of the board's page, which are the beats'
    // boxes; the pitch under a note is drawn on that page outside its box.
    /** A stage 1 that hides `beats` behind a blank tile, on the Sync view of the video saved in `style`. */
    async function hideBeats(page: Page, style: 'sheet' | LanesStyle, beats: readonly number[]): Promise<void> {
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        if (style !== 'sheet') await chooseLanes(page, style);
        const saved = await saveAnyway(page);
        await openApp(page);
        await loadAndWait(page, JSON.stringify({ ...saved, currentView: 'sync-view' }), { name: 'tune.json' });
        await stagesSwitch(page).check();
        await levelButton(page, 1).click();
        for (const b of beats) await navItems(page).nth(b).click();
        await modeButton(page, 'Blank tile').click();
        expect((await hook(page, 'getStages')).steps).toEqual(BEATS.map((b) => (beats.includes(b) ? 1 : 0)));
    }
    /** Where the pitch under a beat's note is written: under its box and as wide, 1.9 stave spaces deep under a box of 7.3. */
    const pitchUnder = (box: Rect): Rect => ({ x: box.x, y: box.y + box.height, width: box.width, height: (box.height * 1.9) / 7.3 });
    const darkIn = (p: Pixels, r: Rect) => [...pixelsIn(p, r)].filter(({ c }) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 110).length;

    test.fail('on the sheet of a tune written on the stave, a stage that hides a note covers the pitch written under its box', {
        tag: ['@known-defect', '@KD108', '@C09'],
        annotation: {
            type: 'known-defect',
            description: 'On the sheet (drawSheetFrame, index.tsx) a stage covers a hidden cue\'s tile, which for a tune written on the stave is the beat\'s box (src/notation/stave-board.ts, beatBoxOf). The pitch under the note is drawn on the board\'s page outside the box, so it stays in sight under the cover; and a note held over a bar line is written again, tied, in the next box.',
        },
    }, async ({ page }) => {
        test.setTimeout(150_000);
        await hideBeats(page, 'sheet', [3]);
        expect(await presentation(page)).toBe('sheet');
        const H = 360;
        const full = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', BEFORE, H, { stage: 0 }));
        const stage = await pixelsOf(page, await hook(page, 'exportFrameAt', 'stage', BEFORE, H, { stage: 1 }));
        // Where the two videos differ is the cover over the F sharp's box. The pitch is written just under it.
        const cover = extentIn(full, { x: 0, y: 0, width: 640, height: H }, () => true);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
        for (const { x, y, c } of pixelsIn(full, { x: cover.x0, y: cover.y0, width: cover.x1 - cover.x0, height: cover.y1 - cover.y0 })) {
            if (!c.some((v, j) => Math.abs(v - rgbAt(stage, x, y)[j]) > 24)) continue;
            n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
        }
        expect(n, 'the stage covers the box').toBeGreaterThan(50);
        const under: Rect = { x: x0 - 4, y: y1 + 1, width: x1 - x0 + 8, height: (y1 - y0) * 0.45 };
        expect(darkIn(full, under), 'the full video writes F sharp under its note').toBeGreaterThan(8);
        expect(darkIn(stage, under), 'and the stage, which hides it, does not').toBe(0);
    });

    test('saved and opened again, as its project file and as its package, it is in lanes as it was: every frame the same', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await writeTheFixture(page);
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
        await writeTheFixture(page);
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

    test('a card\'s picture that could not be loaded is tried again before an export\'s first frame: the Full video shows it', async ({ page }) => {
        test.setTimeout(300_000);
        // The ta card's file (a hashed name, so not ta-a's or ta-a-a-a's) cannot be had until it is let through.
        let failing = true;
        const asked = { failed: 0, loaded: 0 };
        await page.route(/\/assets\/ta-[\w-]{8}\.jpg$/, (route) => {
            if (failing) { asked.failed++; return route.abort(); }
            asked.loaded++;
            return route.fallback();
        });
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        await setExportSize(page, 720);
        // Beat 3: the ta sounding and the ta tied to it after the bar line.
        const at = Math.round(midOf(3) * FPS);
        const without = await hook(page, 'frameAtSize', at / FPS, 720);
        expect(asked.failed, 'the ta card was asked for and could not be loaded').toBeGreaterThan(0);
        expect(asked.loaded).toBe(0);
        // It can be had now, and nothing is drawn before the export: only the export's own wait can load it in time.
        failing = false;
        const file = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 240 });
        const askedByExport = asked.loaded;
        const shown = await hook(page, 'frameAtSize', at / FPS, 720);
        expect(shown, 'the frame with the cards is not the frame without them').not.toBe(without);
        const a = await analyseVideo(page, file.buffer, [{ frame: at, png: shown }, { frame: at, png: without }]);
        expect(a.psnr[0], `beat 3: the video's frame has the ta cards (${a.psnr[0]} dB)`).toBeGreaterThanOrEqual(30);
        expect(a.psnr[0] - a.psnr[1], 'and is clearly not the frame drawn without them').toBeGreaterThan(3);
        expect(askedByExport, 'the export asked for the card again before its first frame').toBeGreaterThan(0);
    });

    test('a cue changed in See Song: the lanes are not offered and a note says why, the video is its sheet; Undo brings them back; saved so, it opens as its sheet and the report says why', async ({ page }) => {
        test.setTimeout(180_000);
        await startMaking(page);
        await writeTheFixture(page);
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

    test('the last beat\'s box taken out: seven cues, each still on its own beat\'s box and at its time, but the tune has eight beats, so the lanes are not offered and the video is its sheet', async ({ page }) => {
        // Beat 7 is the held half of the last note, so its box can look spare. Taken out, every cue left is where Notation
        // put it, so only the count says the cues are no longer the tune's beats: beat 7 would have no cue to light it.
        test.setTimeout(150_000);
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        const saved = await saveAnyway(page);
        await openApp(page);
        await loadAndWait(page, JSON.stringify({ ...saved, currentView: 'define-symbols-view' }), { name: 'lanes.json' });
        await settle(page);
        const sameRect = (t: Rect, r: Rect) => Math.abs(t.x - r.x) < 0.5 && Math.abs(t.y - r.y) < 0.5 && Math.abs(t.width - r.width) < 0.5 && Math.abs(t.height - r.height) < 0.5;
        const tiles = async (): Promise<Rect[]> => (await hook(page, 'getPages'))[0].tiles;
        const last = boxOf(IN_G, 7).rect;
        await clickTile(page, (await tiles()).findIndex((t) => sameRect(t, last)));
        await page.keyboard.press('Delete');
        const left = await tiles();
        expect(BEATS.filter((b) => left.some((t) => sameRect(t, boxOf(IN_G, b).rect))), 'the boxes of beats 0 to 6 left, each where it was').toEqual([0, 1, 2, 3, 4, 5, 6]);
        await page.locator('#btn-goto-order').click();
        await orderReady(page);
        await finishOrder(page);
        expect((await hook(page, 'getTimings')).map((t: { start: number }) => t.start), 'seven cues, each at its own beat\'s time').toEqual(BEATS.slice(0, 7).map(startOf));
        await page.locator('#btn-finish-sync').click();
        await expect(page.locator('#result-view')).toBeVisible();
        await revealSettings(page);
        await expect(page.locator('#lanes-not-now')).toBeVisible();
        expect([await styleButton(page, 'lanes').isEnabled(), await styleButton(page, 'lanesGrid').isEnabled()], 'not offered').toEqual([false, false]);
        expect((await hook(page, 'frameFingerprints', [midOf(2)]))[0].notes, 'shown as its sheet').toMatch(/^sheet /);
    });

    test('a project file with a cue off its beat\'s box: eight cues still, one a beat, but it opens as its sheet, the report says why, and the lanes are not offered', async ({ page }) => {
        // A cue's place says which beat it is: a stage hides a beat by its cue, so a cue off its box would hide another
        // beat's card. On the Define view a box moved even a little makes Order's Finish offer to make the cues again,
        // throwing their times away, so a cue off its box with its time kept comes only from a file (written by hand, or
        // by another build). Taking a box out (above) changes how many cues there are; moving one does not.
        test.setTimeout(120_000);
        await startMaking(page);
        await writeTheFixture(page);
        await makeVideo(page);
        await chooseLanes(page, 'lanes');
        const saved = await saveAnyway(page);
        const beat1 = boxOf(IN_G, 1).rect;
        const k = (saved.pages[0].symbols as Rect[]).findIndex((t) => Math.abs(t.x - beat1.x) < 0.5 && Math.abs(t.y - beat1.y) < 0.5 && Math.abs(t.width - beat1.width) < 0.5);
        expect(k, 'beat 1\'s box').toBeGreaterThanOrEqual(0);
        expect(saved.globalSequence.map((s: { page: number; sym: number }) => s.page === 0 && s.sym === k), 'the second cue is on it').toEqual([false, true, false, false, false, false, false, false]);
        const moved = structuredClone(saved);
        moved.pages[0].symbols[k].y += 20;

        await openApp(page);
        const said = await loadAndWait(page, JSON.stringify(moved), { name: 'moved.json' });
        expect(said.at(-1)).toContain('The video was saved in Lanes, which need its cues as Notation made them, one a beat in order, so it is shown in Follow the sheet.');
        expect(await hook(page, 'getTimings'), 'eight cues, each at its beat').toHaveLength(8);
        expect(await presentation(page)).toBe('sheet');
        expect((await hook(page, 'frameFingerprints', [midOf(2)]))[0].notes, 'shown as its sheet').toMatch(/^sheet /);
        await revealSettings(page);
        await expect(page.locator('#lanes-not-now')).toBeVisible();
        expect([await styleButton(page, 'lanes').isEnabled(), await styleButton(page, 'lanesGrid').isEnabled()], 'not offered').toEqual([false, false]);

        // The same file with the box where it was opens in lanes.
        await openApp(page);
        expect((await loadAndWait(page, JSON.stringify(saved), { name: 'lanes.json' })).join(' ')).not.toContain('shown in Follow the sheet');
        expect(await presentation(page)).toBe('lanes');
        expect((await hook(page, 'frameFingerprints', [midOf(2)]))[0].notes).toBe('lanes 2');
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
        await writeTheFixture(page);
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

    test('written by touch, the brief\'s tune is offered in lanes, chosen with a tap, and each beat lights its own box', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await writeTheFixture(page, 'tap');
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
        const g = geoOf('lanes', 640, 360);
        for (const beat of [0, 3, 7]) {
            const box = boxIn(g, beat);
            const lit = extentIn(await frameAt(page, midOf(beat), 360), areaOf(g, 'notation').rect, (c) => near(c, PLAIN, 4));
            expect(lit.n, `beat ${beat}: its box lit`).toBeGreaterThan(0.4 * box.width * box.height);
            expectEdges(lit, box, `beat ${beat}: the beat's own box`);
        }
        expect(await page.evaluate(() => document.scrollingElement!.scrollWidth), 'no sideways scrolling').toBeLessThanOrEqual(390);
    });
});
