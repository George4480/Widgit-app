// The lanes of a piece of several parts (src/lanes/layout.ts, partsGeometry; src/lanes/draw.ts, drawParts): a lane for
// each part, every beat of the piece one column down them all.
//
// Where things go: cards over a stave over cards are placed as a tune's three lanes are; with no stave no room is kept
// for a clef; staves in different keys share their columns; more lanes are lower. A timeline is the same lanes with the
// whole piece on one line: a frame sized for a beat's column gives back that column, in every lane, at every zoom, and
// a place across it is the beat whose column it is in.
//
// What is drawn, on a context that records: the ruler's numbers and bars over the columns; one playhead down every
// lane; a line through the lanes at each bar line and a fainter one between beats; the piece's end. And a part's states,
// each as what it is (the owner, 28 December 2026): waiting is a muted ground with a count and a mark where it comes in,
// with no rest drawn in it; finished is a dimmed, empty ground, on a stave's paper too; starting again is a line with
// which time through it is; a rest of its own music is a rest, and nothing else is. The piece drawn is the example
// (src/teach/arrangement-demo.ts): a drum that repeats, a tune on the stave, bells that come in on beat five, and fruit
// that have finished after beat four.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardsOfPiece, frameOf } from '../../src/ensemble/frame';
import {
    INK, PART_HUES, PART_NAME_LEAST, RULER, STATES, countOn, drawParts, ordinal, partHue, partsGeometryOf, partsShapeOf, washOf, type PartsFrame, type Picture,
} from '../../src/lanes/draw';
import {
    BAND, CARD, LABEL_COLUMN, LIT_PAD, RING, TIE_ROOM, barLinesIn, beatAt, boundaryOf, boxRectOf, cardRectOf, columnOf, lanesGeometry, partsGeometry, partsPageBeats,
    partsSizeFor, type PartsFit, type PartsGeometry, type PartsShape, type Rect,
} from '../../src/lanes/layout';
import { lengthOf, type Arrangement } from '../../src/music/arrangement';
import { FREE, STAVE_KEYS, STAVE_PAGE, signsRoomOf, type StaveKey } from '../../src/notation/stave-board';
import { paintLitBox, paintScene, type Scene } from '../../src/notation/stave-page';
import type { BoardResource } from '../../src/project/resources';
import { lanesOfPiece, partAt } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { addPart, duplicatePart, setEntry, setShown, setWhenShorter, type Edit } from '../../src/teach/arrangement-edit';
import { REST_CARD } from '../../src/teach/lanes';
import { cardBoard } from '../e2e/support/boards';
import { contrastRatio, luminance, parseColour } from '../e2e/support/colour';
import { recorder, type Call } from './recording-context';

// The stave's own drawing is Notation's, tested with it (test/unit/stave-page.test.ts), and its shapes are Path2D, which
// node has not got: the scene it is asked to draw is recorded on the context, and the lit box is watched.
vi.mock('../../src/notation/stave-page', async (real) => {
    const m = await real<typeof import('../../src/notation/stave-page')>();
    return {
        ...m,
        paintScene: vi.fn((ctx: unknown, scene: unknown) => (ctx as { paintScene: (s: unknown) => void }).paintScene(scene)),
        paintLitBox: vi.fn(m.paintLitBox),
    };
});

beforeEach(() => {
    vi.mocked(paintScene).mockClear();
    vi.mocked(paintLitBox).mockClear();
});

const P = STAVE_PAGE;
const S = P.space;
const keyOf = (name: string): StaveKey => STAVE_KEYS.find((k) => k.name === name)!;
const cards = (ties: boolean) => ({ as: 'cards', ties }) as const;
const stave = (key: string) => ({ as: 'stave', key: keyOf(key) }) as const;
const close = (a: number, b: number, by = 1e-6) => Math.abs(a - b) < by;

// ---- Where things go ----

describe('a page of a piece: cards over a stave over cards are placed as a tune\'s three lanes are', () => {
    const SIZES = [[640, 360], [1280, 720], [1000, 563]] as const;
    for (const time of [4, 3, 2, null] as const) {
        for (const key of STAVE_KEYS) {
            it(`${time ?? 'no'} beats in a bar, in ${key.name}`, () => {
                for (const [w, h] of SIZES) {
                    const parts = partsGeometry(w, h, { time, lanes: [cards(true), { as: 'stave', key }, cards(false)] });
                    const tune = lanesGeometry('lanes', w, h, time ?? FREE, key);
                    expect(parts.k).toBeCloseTo(tune.k, 12);
                    expect(parts.scale).toBeCloseTo(tune.scale, 12);
                    expect(parts.layout.perLine).toBe(tune.layout.perLine);
                    expect(parts.layout.perPage).toBe(tune.layout.perPage);
                    expect(parts.layout.time).toBe(tune.layout.time);
                    expect(parts.layout.firstBox).toBeCloseTo(tune.layout.firstBox, 9);
                    expect(parts.layout.boxWidth).toBeCloseTo(tune.layout.boxWidth, 9);
                    expect(parts.layout.lineEnd).toBeCloseTo(tune.layout.lineEnd, 9);
                    parts.areas.forEach((area, i) => {
                        const was = tune.areas[i];
                        for (const side of ['x', 'y', 'width', 'height'] as const) expect(area.rect[side], `lane ${i}'s ${side}`).toBeCloseTo(was.rect[side], 9);
                        expect(area.origin.x).toBeCloseTo(was.origin.x, 9);
                        expect(area.origin.y).toBeCloseTo(was.origin.y, 9);
                        expect(area.label.rect.y).toBeCloseTo(was.label.rect.y, 9);
                        expect(area.label.text.x).toBeCloseTo(was.label.text.x, 9);
                        expect(area.cards === undefined).toBe(was.cards === undefined);
                        if (area.cards && was.cards) {
                            expect(area.cards.side).toBeCloseTo(was.cards.side, 9);
                            expect(area.cards.rows[0]).toBeCloseTo(was.cards.rows[0], 9);
                        }
                        expect(area.paper === undefined).toBe(was.paper === undefined);
                        if (area.paper && was.paper) for (const side of ['x', 'y', 'width', 'height'] as const) expect(area.paper[side]).toBeCloseTo(was.paper[side], 9);
                        // Every beat's column, and its card: where a tune's lanes put them.
                        for (let b = 0; b < parts.layout.perLine; b++) {
                            expect(columnOf(parts, area, b).x).toBeCloseTo(columnOf(tune, was, b).x, 9);
                            expect(cardRectOf(parts, area, b).y).toBeCloseTo(cardRectOf(tune, was, b).y, 9);
                        }
                    });
                    expect(parts.ruler).toBe(0);
                    expect(parts.time).toBe(time);
                }
            });
        }
    }
});

describe('a page of a piece: what differs follows from what the lanes are', () => {
    const W = 1280, H = 720;
    const x0 = (shape: PartsShape, fit?: PartsFit) => { const g = partsGeometry(W, H, shape, fit); return { g, x: columnOf(g, g.areas[0], 0).x }; };

    it('with no stave no room is kept for a clef: the columns start where the lanes do, half a space in', () => {
        const none = x0({ time: 4, lanes: [cards(true), cards(false), cards(false)] });
        const withStave = x0({ time: 4, lanes: [cards(true), stave('G'), cards(false)] });
        const g = none.g;
        // The lanes start after the column of labels, a margin from it; the first box half a space after that.
        const margin = 6 * g.k;
        expect(none.x).toBeCloseTo(margin + LABEL_COLUMN * g.k + margin + P.band.side * S * g.scale, 9);
        // A stave puts its clef, its key's signs and its time before the first box, and nothing else moves.
        expect(withStave.g.scale).toBeCloseTo(g.scale, 12);
        expect(withStave.x - none.x).toBeCloseTo((P.clef + signsRoomOf(keyOf('G')) + P.time) * S * g.scale, 9);
        // The room a clef would take is the columns': they are wider with none.
        expect(columnOf(g, g.areas[0], 0).width).toBeGreaterThan(columnOf(withStave.g, withStave.g.areas[0], 0).width);
    });

    it('a piece with no bars has the lead of a line with no time signature before a stave\'s first box', () => {
        const none = x0({ time: null, lanes: [cards(true)] });
        const one = x0({ time: null, lanes: [stave('C')] });
        expect(one.x - none.x).toBeCloseTo((P.clef + signsRoomOf(keyOf('C')) + P.lead) * S * one.g.scale, 9);
    });

    it('staves in different keys share their columns, which start after the widest key signature among them', () => {
        const widest = Math.max(signsRoomOf(keyOf('D')), signsRoomOf(keyOf('F')));
        expect(signsRoomOf(keyOf('D'))).not.toBe(signsRoomOf(keyOf('F')));
        const both = x0({ time: 3, lanes: [stave('F'), stave('D')] });
        const turned = x0({ time: 3, lanes: [stave('D'), stave('F')] });
        const none = x0({ time: 3, lanes: [cards(true), cards(true)] });
        expect(both.x - none.x).toBeCloseTo((P.clef + widest + P.time) * S * both.g.scale, 9);
        expect(turned.x).toBeCloseTo(both.x, 9);
        // One column for a beat, whichever stave it is on: the two staves' boxes are the same boxes.
        for (let b = 0; b < both.g.layout.perLine; b++) {
            const a = boxRectOf(both.g, both.g.areas[0], b), c = boxRectOf(both.g, both.g.areas[1], b);
            expect(a.x).toBe(c.x);
            expect(a.width).toBe(c.width);
        }
    });

    it('three lanes or fewer are each a third of the frame, in its middle; more are each lower, and fill it', () => {
        for (const n of [1, 2, 3]) {
            const g = partsGeometry(W, H, { time: 4, lanes: Array.from({ length: n }, () => cards(false)) });
            expect(g.areas.map((a) => a.rect.height)).toEqual(Array(n).fill(H / 3));
            expect(g.span.top).toBeCloseTo((H - n * (H / 3)) / 2, 9);
            expect(g.span.bottom).toBeCloseTo(g.span.top + n * (H / 3), 9);
            expect(g.areas[0].cards!.side).toBeCloseTo(partsGeometry(W, H, { time: 4, lanes: [cards(false), cards(false), cards(false)] }).areas[0].cards!.side, 9);
        }
        let last = Infinity;
        for (const n of [4, 5, 8]) {
            const g = partsGeometry(W, H, { time: 4, lanes: Array.from({ length: n }, () => cards(false)) });
            g.areas.forEach((a, i) => {
                expect(a.rect.height).toBeCloseTo(H / n, 9);
                expect(a.rect.y).toBeCloseTo((H / n) * i, 9);
            });
            expect(g.span).toEqual({ top: 0, bottom: expect.closeTo(H, 9) });
            expect(g.dividers).toHaveLength(n - 1);
            // Lower lanes have smaller cards.
            expect(g.areas[0].cards!.side).toBeLessThan(last);
            last = g.areas[0].cards!.side;
        }
    });

    it('a page holds whole bars, as many as come to eight beats or fewer, and one bar of a longer one', () => {
        expect([null, 2, 3, 4, 5, 6, 8, 9, 12].map(partsPageBeats)).toEqual([8, 8, 6, 8, 5, 6, 8, 9, 12]);
        for (const time of [null, 2, 3, 4, 5]) expect(partsGeometry(W, H, { time, lanes: [cards(true)] }).layout.perLine).toBe(partsPageBeats(time));
    });

    it('a lane of cards that are tied has room under its cards for the tie; one that is not has its cards in its middle', () => {
        const g = partsGeometry(W, H, { time: 4, lanes: [cards(true), cards(false)] });
        const [tied, plain] = g.areas;
        expect(plain.cards!.rows[0]).toBeCloseTo(plain.rect.y + plain.rect.height / 2, 9);
        expect(tied.cards!.rows[0]).toBeLessThan(tied.rect.y + tied.rect.height / 2);
        expect(tied.cards!.side).toBe(plain.cards!.side);
    });

    it('where a beat\'s column is wider than a lane is high, a card is as large as the lane leaves it: its ring, and a tie under it, stay in the lane', () => {
        for (const band of [96, 112, 150]) {
            // A timeline zoomed right in: columns 160 wide.
            const fit = { beats: 8, band, labels: false, ruler: 32 } as const;
            const shape: PartsShape = { time: 4, lanes: [cards(true), cards(false)] };
            const size = partsSizeFor(shape, fit, 160);
            const g = partsGeometry(size.width, size.height, shape, fit);
            const k = g.k, margin = 6 * k, ring = (LIT_PAD + RING) * k, tie = TIE_ROOM * k;
            const side = g.areas[0].cards!.side;
            // The lane sets the card's size here, not the column.
            expect(side).toBeLessThan(columnOf(g, g.areas[0], 0).width * CARD.share);
            expect(side).toBeCloseTo(band - 2 * margin - 2 * ring - tie, 9);
            g.areas.forEach((area, i) => {
                const r = cardRectOf(g, area, 3);
                expect(r.width).toBeCloseTo(side, 9);
                expect(r.y - ring, `lane ${i}, lanes ${band} high: the ring's top`).toBeGreaterThanOrEqual(area.rect.y + margin - 1e-9);
                // The first lane's cards are tied: the tie is drawn under them, in the room kept for it.
                expect(r.y + r.height + ring + (i === 0 ? tie : 0), `lane ${i}, lanes ${band} high: the ring's foot, and the tie's`).toBeLessThanOrEqual(area.rect.y + area.rect.height - margin + 1e-9);
            });
        }
    });
});

const SHAPES: Readonly<Record<string, PartsShape>> = {
    'the example: cards, a stave in G, cards, cards, in 4': { time: 4, lanes: [cards(true), stave('G'), cards(false), cards(true)] },
    'cards alone, no bars': { time: null, lanes: [cards(true), cards(false)] },
    'two staves, in F and in D, in 3': { time: 3, lanes: [stave('F'), stave('D')] },
    'a stave and cards, no bars': { time: null, lanes: [stave('C'), cards(false)] },
    'cards alone, in 5': { time: 5, lanes: [cards(true)] },
    'eight lanes in 2': { time: 2, lanes: [cards(true), stave('B♭'), cards(false), cards(true), cards(false), stave('C'), cards(true), cards(false)] },
};

describe('a timeline: the whole piece on one line, each beat a column of the width asked for', () => {
    const COLUMNS = [36, 57.5, 96, 160];
    const BANDS = [96, 112, 150];
    const wholeBars = (beats: number, time: number | null) => (time === null ? beats : Math.ceil(beats / time) * time);

    it('the key names used here are the stave\'s', () => {
        expect(Object.values(SHAPES).flatMap((s) => s.lanes).every((l) => l.as === 'cards' || l.key !== undefined)).toBe(true);
    });

    for (const [name, shape] of Object.entries(SHAPES)) {
        it(`${name}: a frame sized for a column gives that column back, in every lane`, () => {
            for (const beats of [1, 5, 8, 12, 33]) {
                for (const band of BANDS) {
                    for (const column of COLUMNS) {
                        const fit = { beats, band, labels: false, ruler: 30 } as const;
                        const size = partsSizeFor(shape, fit, column);
                        const g = partsGeometry(size.width, size.height, shape, fit);
                        const what = `${beats} beats, lanes ${band} high, columns ${column}`;
                        const perLine = wholeBars(beats, shape.time);
                        expect(g.layout.perLine, what).toBe(perLine);
                        expect(g.layout.lines, what).toBe(1);
                        const gap = P.gap * S * g.scale, barGap = P.barGap * S * g.scale;
                        const first = g.areas[0];
                        for (let b = 0; b < perLine; b++) {
                            const c = columnOf(g, first, b);
                            // A column is a box and the gap after it.
                            expect(c.width, `${what}: beat ${b}'s box`).toBeCloseTo(column - gap, 6);
                            if (b + 1 < perLine) {
                                const next = columnOf(g, first, b + 1).x - c.x;
                                const overBar = shape.time !== null && (b + 1) % shape.time === 0;
                                expect(next, `${what}: from beat ${b} to the next`).toBeCloseTo(overBar ? column - gap + barGap : column, 6);
                            }
                            // The same column in every lane: a card in its middle, and a stave's box the column itself.
                            for (const area of g.areas) {
                                expect(columnOf(g, area, b).x).toBe(c.x);
                                const box = boxRectOf(g, area, b);
                                expect(box.x).toBe(c.x);
                                expect(box.width).toBe(c.width);
                                if (area.cards) {
                                    const card = cardRectOf(g, area, b);
                                    expect(card.x + card.width / 2).toBeCloseTo(c.x + c.width / 2, 9);
                                    expect(card.width).toBeLessThanOrEqual(c.width);
                                    expect(card.y).toBeGreaterThanOrEqual(area.rect.y);
                                    expect(card.y + card.height).toBeLessThanOrEqual(area.rect.y + area.rect.height);
                                }
                            }
                        }
                        // The frame ends where its line does: the last box, the room a line keeps after it, and the frame's edge.
                        const last = columnOf(g, first, perLine - 1);
                        expect(size.width, what).toBeCloseTo(last.x + last.width + (P.endPad + 2 * P.band.side) * S * g.scale - P.band.side * S * g.scale + 8 * g.k, 6);
                        // The lanes are as high as asked, under the ruler, whatever their number.
                        expect(size.height, what).toBe(30 + shape.lanes.length * band);
                        expect(g.k, what).toBeCloseTo(band / BAND, 12);
                        expect(g.ruler).toBe(30);
                        expect(g.span).toEqual({ top: 30, bottom: 30 + shape.lanes.length * band });
                        g.areas.forEach((a, i) => expect(a.rect).toEqual({ x: 0, y: 30 + band * i, width: size.width, height: band }));
                    }
                }
            }
        });

        it(`${name}: a wider column makes a wider frame by a column for each beat, and nothing else`, () => {
            for (const beats of [5, 8, 12]) {
                const fit = { beats, band: 112, labels: false, ruler: 30 } as const;
                const perLine = wholeBars(beats, shape.time);
                const a = partsSizeFor(shape, fit, 40), b = partsSizeFor(shape, fit, 140);
                expect(b.width - a.width).toBeCloseTo(perLine * 100, 6);
                expect(b.height).toBe(a.height);
            }
        });
    }

    it('a timeline with no column of labels starts at the frame\'s edge; with one, after it', () => {
        const shape = SHAPES['cards alone, no bars'];
        const bare = { beats: 8, band: 120, labels: false } as const, labelled = { beats: 8, band: 120 } as const;
        const a = partsSizeFor(shape, bare, 80), b = partsSizeFor(shape, labelled, 80);
        expect(b.width - a.width).toBeCloseTo(LABEL_COLUMN + 6, 9);
        const g = partsGeometry(a.width, a.height, shape, bare);
        expect(columnOf(g, g.areas[0], 0).x).toBeCloseTo(6 + P.band.side * S * g.scale, 9);
        // With no ruler asked for, the lanes start at the top.
        expect(g.ruler).toBe(0);
        expect(g.areas[0].rect.y).toBe(0);
        expect(a.height).toBe(2 * 120);
    });
});

describe('where one beat ends and the next begins, and which beat a place across the frame is', () => {
    const cases = Object.entries(SHAPES).map(([name, shape]) => {
        const fit = { beats: 12, band: 112, labels: false, ruler: 30 } as const;
        const size = partsSizeFor(shape, fit, 72);
        return [name, shape, partsGeometry(size.width, size.height, shape, fit)] as const;
    });

    it.each(cases)('%s: a boundary is the middle of the gap between two columns', (_, shape, g) => {
        const area = g.areas[0];
        const { perLine } = g.layout;
        const gap = P.gap * S * g.scale;
        expect(boundaryOf(g, area, 0)).toBeCloseTo(columnOf(g, area, 0).x - gap / 2, 9);
        expect(boundaryOf(g, area, -3)).toBe(boundaryOf(g, area, 0));
        const last = columnOf(g, area, perLine - 1);
        expect(boundaryOf(g, area, perLine)).toBeCloseTo(last.x + last.width + gap / 2, 9);
        expect(boundaryOf(g, area, perLine + 4)).toBe(boundaryOf(g, area, perLine));
        for (let b = 1; b < perLine; b++) {
            const before = columnOf(g, area, b - 1), after = columnOf(g, area, b);
            expect(boundaryOf(g, area, b)).toBeCloseTo((before.x + before.width + after.x) / 2, 9);
            expect(boundaryOf(g, area, b)).toBeGreaterThan(boundaryOf(g, area, b - 1));
        }
        // Between two bars it is where the lanes' own bar line is drawn.
        const lines = shape.time === null ? [] : barLinesIn(g, area);
        expect(lines).toHaveLength(shape.time === null ? 0 : perLine / shape.time - 1);
        lines.forEach((x, i) => expect(boundaryOf(g, area, (i + 1) * shape.time!)).toBeCloseTo(x, 6));
    });

    it.each(cases)('%s: a place is the beat whose column it is in, or the nearest', (_, _shape, g) => {
        const area = g.areas[0];
        const { perLine } = g.layout;
        for (let b = 0; b < perLine; b++) {
            const c = columnOf(g, area, b);
            for (const x of [c.x, c.x + c.width / 2, c.x + c.width - 0.01]) expect(beatAt(g, area, x), `beat ${b} at ${x}`).toBe(b);
            // The gap before a column is shared: its first half is the beat before's.
            if (b > 0) {
                expect(beatAt(g, area, boundaryOf(g, area, b) - 0.01)).toBe(b - 1);
                expect(beatAt(g, area, boundaryOf(g, area, b))).toBe(b);
            }
        }
        expect(beatAt(g, area, -500)).toBe(0);
        expect(beatAt(g, area, 0)).toBe(0);
        expect(beatAt(g, area, 1e6)).toBe(perLine - 1);
    });
});

// ---- What is drawn ----

const pic = (name: string, width = 100, height = 100): Picture => ({ image: { name } as unknown as CanvasImageSource, width, height });
const nameOf = (image: unknown): string => (image as { name?: string })?.name ?? '';
const BACKGROUND = '#ffffff';
const LOOK = { background: BACKGROUND, card: (id: string) => pic(`card:${id}`), icon: (section: string) => pic(`icon:${section}`, 64, 64) };

const EXAMPLE = demoArrangement();
const done = (edit: Edit): Arrangement => { if (edit.ok === false) throw new Error(edit.why); return edit.arr; };

interface Drawn { readonly calls: readonly Call[]; readonly g: PartsGeometry; readonly frame: PartsFrame; readonly w: number; readonly h: number; readonly r: ReturnType<typeof recorder> }

/** The piece's timeline at `beat`, drawn: lanes `band` high, a ruler over them, each beat's column `column` wide, on a line of `beats` beats (the piece's own). */
function timeline(arr: Arrangement, beat: number, column = 96, band = 112, beats = lengthOf(arr)): Drawn {
    const fit = { beats, band, labels: false, ruler: 32 } as const;
    const frame = frameOf(arr, beat, LOOK, fit);
    const size = partsSizeFor(partsShapeOf(frame), fit, column);
    const r = recorder();
    drawParts(r.ctx, size.width, size.height, frame);
    return { calls: r.calls, g: partsGeometryOf(size.width, size.height, frame), frame, w: size.width, h: size.height, r };
}

/** A page of a video of the piece at `beat`, drawn: no fit. */
function page(arr: Arrangement, beat: number, w = 1280, h = 720): Drawn {
    const frame = frameOf(arr, beat, LOOK);
    const r = recorder();
    drawParts(r.ctx, w, h, frame);
    return { calls: r.calls, g: partsGeometryOf(w, h, frame), frame, w, h, r };
}

const rectOf = (c: Call): Rect => { const [x, y, width, height] = c.args as number[]; return { x, y, width, height }; };
const fillsOf = (d: Drawn, style: string, alpha = 1) => d.calls.filter((c) => c.name === 'fillRect' && c.state.fillStyle === style && close(c.state.globalAlpha as number, alpha)).map(rectOf);
const textsOf = (d: Drawn) => d.calls.filter((c) => c.name === 'fillText').map((c) => ({ text: c.args[0] as string, x: c.args[1] as number, y: c.args[2] as number, alpha: c.state.globalAlpha as number, font: String(c.state.font), align: c.state.textAlign as string, fill: c.state.fillStyle as string }));
const fontPx = (font: string): number => Number(/([\d.]+)px/.exec(font)![1]);
/** The lines stroked from the top of the lanes (or the ruler's foot) to their bottom, of a width and strength: where each is across the frame. */
const linesOf = (d: Drawn, width: number, alpha: number) => d.calls
    .filter((c) => c.name === 'stroke' && close(c.state.lineWidth as number, width * d.g.k) && close(c.state.globalAlpha as number, alpha) && c.path.length === 2 && c.path[0].op === 'moveTo' && c.path[1].op === 'lineTo' && c.path[0].args[0] === c.path[1].args[0])
    .map((c) => ({ x: c.path[0].args[0], top: c.path[0].args[1], bottom: c.path[1].args[1] }));
/** The cards drawn: which, the lane its middle is in, and the beat whose column its middle is in. */
const cardsOf = (d: Drawn) => d.calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:')).map((c) => {
    const [x, y, dw, dh] = c.args.slice(1) as number[];
    const cx = x + dw / 2, cy = y + dh / 2;
    const lane = d.g.areas.findIndex((a) => cy >= a.rect.y && cy < a.rect.y + a.rect.height);
    return { card: nameOf(c.args[0]).slice(5), lane, beat: beatAt(d.g, d.g.areas[0], cx), cx, side: dw, alpha: c.state.globalAlpha as number };
});
const bound = (d: Drawn, beat: number) => boundaryOf(d.g, d.g.areas[0], beat);
const mid = (d: Drawn, beat: number) => { const c = columnOf(d.g, d.g.areas[0], beat); return c.x + c.width / 2; };
const laneRect = (d: Drawn, lane: number) => d.g.areas[lane].rect;
/** The white paper a lane's stave was drawn on: where, and which call drew it. */
function paperOf(d: Drawn, lane: number): { readonly rect: Rect; readonly at: number } {
    const a = laneRect(d, lane);
    const at = d.calls.findIndex((c) => c.name === 'fill' && c.state.fillStyle === '#ffffff' && c.path[0]?.op === 'roundRect' && c.path[0].args[1] >= a.y && c.path[0].args[1] < a.y + a.height);
    if (at < 0) throw new Error(`lane ${lane} drew no paper`);
    const [x, y, width, height] = d.calls[at].path[0].args as number[];
    return { rect: { x, y, width, height }, at };
}
/** A colour's red, green and blue: #rrggbb as the drawing's own colours are written, or rgb() as a wash is. */
function rgbOf(colour: string) {
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour);
    return hex ? { r: parseInt(hex[1], 16), g: parseInt(hex[2], 16), b: parseInt(hex[3], 16), a: 1 } : parseColour(colour);
}
/** A colour laid over another at a strength, as one colour. */
function over(colour: string, on: string, alpha: number) {
    const a = rgbOf(colour), b = rgbOf(on);
    return { r: a.r * alpha + b.r * (1 - alpha), g: a.g * alpha + b.g * (1 - alpha), b: a.b * alpha + b.b * (1 - alpha), a: 1 };
}

const WAITING = washOf(BACKGROUND, STATES.grey, STATES.waiting);
const FINISHED = washOf(BACKGROUND, STATES.grey, STATES.finished);
const active = (lane: number) => washOf(BACKGROUND, partHue(lane));
const [DRUM, TUNE, BELLS, FRUIT] = [0, 1, 2, 3];

describe('the example on a timeline: the ruler, and what runs down every lane', () => {
    it('the example is eight beats in two bars of four, its four lanes cards, a stave, cards and cards', () => {
        const d = timeline(EXAMPLE, 0);
        expect(d.frame.beats).toBe(8);
        expect(d.frame.time).toBe(4);
        expect(d.frame.lanes.map((l) => l.content?.as)).toEqual(['cards', 'stave', 'cards', 'cards']);
        expect(d.g.layout.perLine).toBe(8);
        expect(d.frame.lanes.map((l) => [l.from, l.to, l.repeats])).toEqual([[0, 8, [4]], [0, 8, []], [4, 8, []], [0, 4, []]]);
        // The drum's and the fruit's cards are tied where a sound is held, and have room under them for the tie; the bells
        // say their lengths and are not tied; the stave is in the tune's own key.
        expect(partsShapeOf(d.frame)).toEqual({ time: 4, lanes: [cards(true), stave('G'), cards(false), cards(true)] });
        const middle = (lane: number) => laneRect(d, lane).y + laneRect(d, lane).height / 2;
        expect(d.g.areas[BELLS].cards!.rows[0]).toBeCloseTo(middle(BELLS), 9);
        for (const lane of [DRUM, FRUIT]) expect(d.g.areas[lane].cards!.rows[0]).toBeCloseTo(middle(lane) - (TIE_ROOM * d.g.k) / 2, 9);
    });

    it('a line longer than the piece numbers the piece\'s beats and no more, and draws no line between beats it has not got', () => {
        // Twelve beats of room for the example's eight.
        const d = timeline(EXAMPLE, 2, 60, 112, 12);
        expect(d.g.layout.perLine).toBe(12);
        const onRuler = textsOf(d).filter((t) => t.y < d.g.ruler);
        expect(onRuler.filter((t) => /^\d+$/.test(t.text)).map((t) => t.text)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
        expect(onRuler.filter((t) => t.text.startsWith('Bar')).map((t) => t.text)).toEqual(['Bar 1', 'Bar 2']);
        expect(linesOf(d, RULER.beatLine, RULER.beatLineAlpha).map((l) => l.x)).toEqual([1, 2, 3, 5, 6, 7].map((b) => bound(d, b)));
        expect(linesOf(d, RULER.line, RULER.lineAlpha).map((l) => l.x)).toEqual([bound(d, 4)]);
        expect(linesOf(d, RULER.end.thin, RULER.end.alpha).map((l) => l.x)).toEqual([bound(d, 8)]);
        // After the piece's end the frame is the page: no lane has a ground there.
        for (const lane of [DRUM, TUNE, BELLS]) for (const r of fillsOf(d, active(lane))) expect(r.x + r.width).toBeCloseTo(bound(d, 8), 9);
        expect(fillsOf(d, FINISHED).map((r) => r.x + r.width)).toEqual([bound(d, 8)]);
    });

    it.each([-1, 0, 3, 4, 5, 7, 8, 20])('at beat %i: every beat numbered over its own column and each bar named over its first beat', (beat) => {
        const d = timeline(EXAMPLE, beat);
        const k = d.g.k;
        expect(fillsOf(d, RULER.ground)).toEqual([{ x: 0, y: 0, width: d.w, height: 32 }]);
        const onRuler = textsOf(d).filter((t) => t.y < d.g.ruler);
        const numbers = onRuler.filter((t) => /^\d+$/.test(t.text));
        expect(numbers.map((t) => t.text)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
        numbers.forEach((t, b) => {
            expect(t.x, `beat ${b + 1}`).toBeCloseTo(mid(d, b), 9);
            expect(t.align).toBe('center');
            expect(fontPx(t.font)).toBeCloseTo(RULER.beat * k, 9);
        });
        const bars = onRuler.filter((t) => t.text.startsWith('Bar'));
        expect(bars.map((t) => t.text)).toEqual(['Bar 1', 'Bar 2']);
        expect(bars.map((t) => t.x)).toEqual([columnOf(d.g, d.g.areas[0], 0).x, columnOf(d.g, d.g.areas[0], 4).x]);
        expect(bars.every((t) => t.align === 'left' && t.y < numbers[0].y)).toBe(true);
        // The beat now is picked out on the ruler: at full strength, on the playhead's colour. After the end, the last beat still is.
        const now = beat < 0 ? -1 : Math.min(beat, 7);
        expect(numbers.map((t) => t.alpha === 1)).toEqual(numbers.map((_, b) => b === now));
        const heads = d.calls.filter((c) => c.name === 'fill' && c.state.fillStyle === RULER.head && c.path[0]?.op === 'roundRect');
        expect(heads).toHaveLength(now < 0 ? 0 : 1);
        if (now >= 0) {
            const [x, y, width, height] = heads[0].path[0].args;
            expect(x + width / 2).toBeCloseTo(mid(d, now), 9);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y + height).toBeLessThanOrEqual(d.g.ruler);
        }
    });

    it.each([-1, 0, 3, 4, 5, 7, 8, 20])('at beat %i: one playhead, the beat\'s column from under the ruler to the foot of the last lane', (beat) => {
        const d = timeline(EXAMPLE, beat);
        const now = beat < 0 ? -1 : Math.min(beat, 7);
        const heads = fillsOf(d, RULER.playhead);
        if (now < 0) { expect(heads).toEqual([]); return; }
        expect(heads).toHaveLength(1);
        expect(heads[0].x).toBeCloseTo(bound(d, now), 9);
        expect(heads[0].x + heads[0].width).toBeCloseTo(bound(d, now + 1), 9);
        expect(heads[0].y).toBe(d.g.ruler);
        expect(heads[0].y + heads[0].height).toBe(d.g.span.bottom);
        // It takes in the beat's whole column in every lane: its card, and its box on the stave.
        for (const area of d.g.areas) {
            const c = columnOf(d.g, area, now);
            expect(heads[0].x).toBeLessThan(c.x);
            expect(heads[0].x + heads[0].width).toBeGreaterThan(c.x + c.width);
        }
        // No lane of cards lights a box of its own as well: the playhead is the one light.
        expect(vi.mocked(paintLitBox).mock.calls.map((c) => c[1])).toEqual([boxRectOf(d.g, d.g.areas[TUNE], now)]);
    });

    it('a line at the bar line, fainter lines between the other beats, and a double line where the piece ends, through every lane', () => {
        const d = timeline(EXAMPLE, 2);
        const { ruler, span } = d.g;
        expect(linesOf(d, RULER.line, RULER.lineAlpha)).toEqual([{ x: bound(d, 4), top: ruler, bottom: span.bottom }]);
        expect(linesOf(d, RULER.beatLine, RULER.beatLineAlpha)).toEqual([1, 2, 3, 5, 6, 7].map((b) => ({ x: bound(d, b), top: ruler, bottom: span.bottom })));
        expect(RULER.lineAlpha).toBeGreaterThan(2 * RULER.beatLineAlpha);
        expect(RULER.line).toBeGreaterThan(RULER.beatLine);
        const thin = linesOf(d, RULER.end.thin, RULER.end.alpha), thick = linesOf(d, RULER.end.thick, RULER.end.alpha);
        expect(thin).toEqual([{ x: bound(d, 8), top: span.top, bottom: span.bottom }]);
        expect(thick).toEqual([{ x: bound(d, 8) + (RULER.end.gap + RULER.end.thick / 2) * d.g.k, top: span.top, bottom: span.bottom }]);
        // The bar line through the lanes is where the stave's own is, and where the lanes of cards draw theirs.
        expect(bound(d, 4)).toBeCloseTo(barLinesIn(d.g, d.g.areas[TUNE])[0], 6);
    });

    it('these lie under the music: the grounds first, then the ruler and the lines, then each lane\'s cards or stave', () => {
        const d = timeline(EXAMPLE, 5);
        const at = (find: (c: Call) => boolean) => d.calls.findIndex(find);
        const lastGround = d.calls.map((c, i) => (c.name === 'fillRect' && [active(0), active(1), active(2), active(3), WAITING, FINISHED].includes(c.state.fillStyle as string) && c.state.globalAlpha === 1 ? i : -1)).filter((i) => i >= 0).pop()!;
        const playhead = at((c) => c.name === 'fillRect' && c.state.fillStyle === RULER.playhead);
        const firstCard = at((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:'));
        const staveAt = at((c) => c.name === 'paintScene');
        expect(lastGround).toBeLessThan(playhead);
        expect(playhead).toBeLessThan(firstCard);
        expect(playhead).toBeLessThan(staveAt);
    });

    it('a piece with no bars has its beats numbered in the ruler\'s middle, no bar named, and a faint line between every two beats', () => {
        const free: Arrangement = { ...EXAMPLE, time: null, parts: EXAMPLE.parts.filter((p) => !p.music.bars) };
        const d = timeline(free, 1);
        expect(d.frame.time).toBe(null);
        const onRuler = textsOf(d).filter((t) => t.y < d.g.ruler);
        expect(onRuler.map((t) => t.text)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
        expect(onRuler.every((t) => t.y === d.g.ruler / 2)).toBe(true);
        expect(linesOf(d, RULER.line, RULER.lineAlpha)).toEqual([]);
        expect(linesOf(d, RULER.beatLine, RULER.beatLineAlpha).map((l) => l.x)).toEqual([1, 2, 3, 4, 5, 6, 7].map((b) => bound(d, b)));
    });

    it('the lanes\' names are not drawn on a timeline that has them beside it; nothing is left changed on the context', () => {
        const d = timeline(EXAMPLE, 5);
        const names = EXAMPLE.parts.map((p) => p.name);
        expect(textsOf(d).filter((t) => names.includes(t.text))).toEqual([]);
        expect(d.calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('icon:'))).toEqual([]);
        expect(d.r.open()).toBe(0);
        expect(d.r.unmatched()).toBe(0);
        expect(d.r.state()).toEqual(recorder().state());
    });
});

describe('the example on a timeline: each part\'s states, drawn as what they are', () => {
    it('the grounds: a lane\'s own colour where it plays, muted where it waits, dimmed where it has finished', () => {
        const d = timeline(EXAMPLE, 5);
        const x4 = bound(d, 4);
        const row = (lane: number) => ({ y: laneRect(d, lane).y, height: laneRect(d, lane).height });
        // The drum repeats to the end and the tune fills the piece: their lanes are theirs from end to end.
        expect(fillsOf(d, active(DRUM))).toEqual([{ x: 0, ...row(DRUM), width: d.w }]);
        expect(fillsOf(d, active(TUNE))).toEqual([{ x: 0, ...row(TUNE), width: d.w }]);
        // The bells wait four beats, then play to the end.
        expect(fillsOf(d, WAITING)).toEqual([{ x: 0, ...row(BELLS), width: x4 }]);
        expect(fillsOf(d, active(BELLS))).toEqual([{ x: x4, ...row(BELLS), width: d.w - x4 }]);
        // The fruit play four beats and have finished.
        expect(fillsOf(d, active(FRUIT))).toEqual([{ x: 0, ...row(FRUIT), width: x4 }]);
        expect(fillsOf(d, FINISHED)).toEqual([{ x: x4, ...row(FRUIT), width: d.w - x4 }]);
        // Three grounds that can be told apart, and from the page.
        expect(new Set([WAITING, FINISHED, active(BELLS), active(FRUIT), BACKGROUND]).size).toBe(5);
    });

    it('waiting: fine lines across the muted ground, and nowhere else', () => {
        const d = timeline(EXAMPLE, 5);
        const hatch = d.calls.filter((c) => c.name === 'stroke' && close(c.state.globalAlpha as number, STATES.hatch.alpha) && close(c.state.lineWidth as number, STATES.hatch.width * d.g.k));
        expect(hatch).toHaveLength(1);
        const clips = hatch[0].state.clips as readonly (readonly { op: string; args: readonly number[] }[])[];
        const lane = laneRect(d, BELLS);
        expect(clips[clips.length - 1]).toEqual([{ op: 'rect', args: [0, lane.y, bound(d, 4), lane.height] }]);
        expect(hatch[0].path.length).toBeGreaterThan(20);
        expect(hatch[0].path.every((p, i) => p.op === (i % 2 === 0 ? 'moveTo' : 'lineTo'))).toBe(true);
        // They cross the whole of it: evenly spaced from before its left edge to its right, each down to the right at a
        // slope of one, the lane's height.
        const starts = hatch[0].path.filter((p) => p.op === 'moveTo').map((p) => p.args[0]);
        const step = STATES.hatch.step * d.g.k;
        expect(Math.min(...starts)).toBeLessThanOrEqual(0);
        expect(Math.max(...starts)).toBeLessThan(bound(d, 4));
        expect(Math.max(...starts)).toBeGreaterThanOrEqual(bound(d, 4) - step - 1e-9);
        starts.slice(1).forEach((x, i) => expect(x - starts[i]).toBeCloseTo(step, 9));
        hatch[0].path.forEach((p, i) => {
            if (p.op !== 'lineTo') return;
            const from = hatch[0].path[i - 1].args;
            expect(p.args[0] - from[0]).toBeCloseTo(lane.height, 9);
            expect(p.args[1] - from[1]).toBeCloseTo(lane.height, 9);
        });
    });

    it('a part that comes in before a bar\'s beats have gone by is counted from the piece\'s first beat, and nothing is counted before it', () => {
        // The bells come in on beat three: two beats to wait, counted "1, 2", as the bar is.
        const soon = done(setEntry(EXAMPLE, 'part-3', 2));
        const d = timeline(soon, 0);
        const lane = laneRect(d, BELLS);
        const count = textsOf(d).filter((t) => close(fontPx(t.font), STATES.count.size * d.g.k));
        expect(count.map((t) => [t.text, t.x, t.alpha])).toEqual([['1', mid(d, 0), STATES.count.now], ['2', mid(d, 1), STATES.count.other]]);
        expect(count.every((t) => t.y === lane.y + lane.height / 2)).toBe(true);
        // On beat two the bells' last beat of waiting is the strong one; the mark is on beat three.
        expect(fillsOf(timeline(soon, 1), washOf(INK, partHue(BELLS), 0.55))[0].x).toBeCloseTo(bound(d, 2) - (STATES.entry.width * d.g.k) / 2, 9);
    });

    // The owner, 28 December 2026, on a picture of this lane counted "4 3 2 1": "never count down, its from the start to
    // the bar duration length". A wait is counted as its bar is: one on the bar's first beat, up to the bar's last.
    it.each([[-1, null], [0, 1], [1, 2], [2, 3], [3, 4], [4, null], [6, null]] as const)('waiting, at beat %i: the bar before it comes in is counted up from one, each beat under its own number, and the count on the beat now is the strong one', (beat, strong) => {
        const d = timeline(EXAMPLE, beat);
        const lane = laneRect(d, BELLS);
        const count = textsOf(d).filter((t) => close(fontPx(t.font), STATES.count.size * d.g.k) && t.y > lane.y && t.y < lane.y + lane.height);
        // Read from left to right across the lane: 1, 2, 3, 4, on the bar's four beats, and never the other way.
        expect([...count].sort((a, b) => a.x - b.x).map((t) => t.text)).toEqual(['1', '2', '3', '4']);
        for (const t of count) {
            const n = Number(t.text);
            expect(t.x, `the ${n}`).toBeCloseTo(mid(d, n - 1), 9);
            expect(t.y).toBe(lane.y + lane.height / 2);
            expect(t.alpha, `the ${n}`).toBe(n === strong ? STATES.count.now : STATES.count.other);
        }
        // The count on the beat now is the stronger, and the others can still be read: large print, three to one on the waiting ground.
        expect(STATES.count.now).toBeGreaterThan(STATES.count.other);
        expect(contrastRatio(over(INK, WAITING, STATES.count.other), rgbOf(WAITING))).toBeGreaterThanOrEqual(3);
        // No other lane counts: the fruit, which have finished, wait for nothing.
        expect(textsOf(d).filter((t) => close(fontPx(t.font), STATES.count.size * d.g.k))).toHaveLength(4);
    });

    it('waiting: the beat it comes in on is marked with a line and a flag, in its lane only', () => {
        const d = timeline(EXAMPLE, 5);
        const k = d.g.k, lane = laneRect(d, BELLS), x = bound(d, 4);
        const colour = washOf(INK, partHue(BELLS), 0.55);
        expect(fillsOf(d, colour)).toEqual([{ x: x - (STATES.entry.width * k) / 2, y: lane.y + 4 * k, width: STATES.entry.width * k, height: lane.height - 8 * k }]);
        const flags = d.calls.filter((c) => c.name === 'fill' && c.state.fillStyle === colour && c.path.some((p) => p.op === 'closePath'));
        expect(flags).toHaveLength(1);
        const flag = STATES.entry.flag * k;
        expect(flags[0].path).toEqual([
            { op: 'moveTo', args: [x, lane.y + 4 * k] }, { op: 'lineTo', args: [x + flag, lane.y + 4 * k + flag / 2] }, { op: 'lineTo', args: [x, lane.y + 4 * k + flag] }, { op: 'closePath', args: [] },
        ]);
        // A part that is there from the first beat has no such mark.
        for (const other of [DRUM, TUNE, FRUIT]) expect(fillsOf(d, washOf(INK, partHue(other), 0.55))).toEqual([]);
    });

    it('waiting is not resting: no card is drawn before a part comes in, and no rest', () => {
        for (const beat of [-1, 2, 5]) {
            const d = timeline(EXAMPLE, beat);
            const bells = cardsOf(d).filter((c) => c.lane === BELLS);
            expect(bells.map((c) => c.beat)).toEqual([4, 6]);
            expect(bells.some((c) => c.card === REST_CARD)).toBe(false);
            expect(cardsOf(d).some((c) => c.lane === BELLS && c.beat < 4)).toBe(false);
        }
    });

    it('finished: nothing is drawn after a part that played once, though a rest of its own music is its rest card', () => {
        const d = timeline(EXAMPLE, 6);
        const fruit = cardsOf(d).filter((c) => c.lane === FRUIT);
        expect(fruit.map((c) => c.beat)).toEqual([0, 1, 2, 3]);
        // The third card of the fruit's board is a Shh: a rest that is written in its music, and so is drawn.
        expect(fruit[2].card).toBe(REST_CARD);
        expect(fruit.filter((c) => c.card === REST_CARD)).toHaveLength(1);
    });

    it('starting again: a thick line and a thin one where the drum\'s second time through begins, and which time it is', () => {
        const d = timeline(EXAMPLE, 1);
        const k = d.g.k, lane = laneRect(d, DRUM), x = bound(d, 4), R = STATES.repeat;
        expect(fillsOf(d, INK, R.alpha)).toEqual([
            { x: x - (R.thick * k) / 2, y: lane.y + 6 * k, width: R.thick * k, height: lane.height - 12 * k },
            { x: x + (R.thick / 2 + R.gap) * k, y: lane.y + 6 * k, width: R.thin * k, height: lane.height - 12 * k },
        ]);
        const words = textsOf(d).filter((t) => /^\d+(st|nd|rd|th)$/.test(t.text));
        expect(words.map((t) => t.text)).toEqual(['2nd']);
        expect(words[0].x).toBeGreaterThan(x);
        expect(words[0].x).toBeLessThan(mid(d, 4));
        expect(words[0].y).toBeGreaterThan(lane.y);
        expect(words[0].y).toBeLessThan(lane.y + lane.height / 4);
        expect(words[0].fill).toBe('#ffffff');
        // Its cards are drawn each time through, on their own beats of the piece.
        const drum = cardsOf(d).filter((c) => c.lane === DRUM);
        expect(drum.map((c) => c.beat)).toEqual([0, 1, 2, 4, 5, 6]);
        expect(drum.slice(3).map((c) => c.card)).toEqual(drum.slice(0, 3).map((c) => c.card));
    });

    it('a part that repeats several times says which time each is', () => {
        // The drum, four beats long, under bells that come in on beat nine: sixteen beats, the drum four times through.
        const long = done(setEntry(EXAMPLE, 'part-3', 8));
        expect(lengthOf(long)).toBe(12);
        const longer = done(setEntry(long, 'part-3', 12));
        expect(lengthOf(longer)).toBe(16);
        const d = timeline(longer, 0);
        expect(d.frame.lanes[DRUM].repeats).toEqual([4, 8, 12]);
        const words = textsOf(d).filter((t) => /^\d+(st|nd|rd|th)$/.test(t.text));
        expect(words.map((t) => t.text)).toEqual(['2nd', '3rd', '4th']);
        words.forEach((t, i) => expect(t.x).toBeGreaterThan(bound(d, 4 * (i + 1))));
    });

    it('every card is in the column of its own beat of the piece, in its own lane', () => {
        const d = timeline(EXAMPLE, 3);
        const lanes = lanesOfPiece(EXAMPLE).lanes;
        const meant = lanes.flatMap((lane, i) => (lane.content?.as === 'cards' ? lane.content.items.map((item) => ({ lane: i, beat: item.at, card: item.card })) : []));
        const got = cardsOf(d).map(({ lane, beat, card }) => ({ lane, beat, card }));
        const order = (a: { lane: number; beat: number }, b: { lane: number; beat: number }) => a.lane - b.lane || a.beat - b.beat;
        expect([...got].sort(order)).toEqual([...meant].sort(order));
        for (const c of cardsOf(d)) expect(c.cx).toBeCloseTo(mid(d, c.beat), 6);
    });

    it('the stave is drawn once, in its own lane, with the tune as its part has it', () => {
        const d = timeline(EXAMPLE, 3);
        const scenes = d.calls.filter((c) => c.name === 'paintScene');
        expect(scenes).toHaveLength(1);
        const scene = scenes[0].args[0] as Scene;
        // Eight boxes, the columns of the piece's eight beats.
        expect(scene.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        // The F sharp held over the bar line is written as two notes tied: one tie, and a rest only on beat six.
        expect(scene.ties).toHaveLength(1);
        expect(scene.rests.map((r) => r.at)).toEqual([5]);
    });
});

describe('a stave whose part waits, or has finished', () => {
    // The tune comes in on beat five (the second bar) and plays once; the drum repeats under it: twelve beats.
    const LATE = done(setEntry(EXAMPLE, 'part-2', 4));
    // The bells come in after the tune has finished and play once, so the tune's eight beats are the first two bars of three.
    const EARLY = done(setEntry(EXAMPLE, 'part-3', 8));

    it('the pieces are what the tests take them to be', () => {
        expect(lengthOf(LATE)).toBe(12);
        expect(timeline(LATE, 0).frame.lanes[TUNE]).toMatchObject({ from: 4, to: 12 });
        expect(lengthOf(EARLY)).toBe(12);
        expect(timeline(EARLY, 0).frame.lanes[TUNE]).toMatchObject({ from: 0, to: 8, beats: 8 });
    });

    it('waiting: its paper is veiled up to the beat it comes in on, no rest is written there, and no box is lit', () => {
        const d = timeline(LATE, 2);
        const paper = paperOf(d, TUNE).rect;
        expect(fillsOf(d, WAITING, STATES.veil)).toEqual([{ x: paper.x, y: paper.y, width: bound(d, 4) - paper.x, height: paper.height }]);
        const scene = d.calls.find((c) => c.name === 'paintScene')!.args[0] as Scene;
        expect(scene.rests.filter((r) => r.at < 4)).toEqual([]);
        // Its own rest, on the sixth beat of its music, is the piece's tenth.
        expect(scene.rests.map((r) => r.at)).toEqual([9]);
        expect(vi.mocked(paintLitBox)).not.toHaveBeenCalled();
        // It is counted in, a bar's beats, and marked where it comes in.
        const lane = laneRect(d, TUNE);
        const count = textsOf(d).filter((t) => close(fontPx(t.font), STATES.count.size * d.g.k) && t.y > lane.y && t.y < lane.y + lane.height);
        // On the bar's third beat, the three is the strong one.
        expect(count.map((t) => [t.text, t.alpha])).toEqual([['1', STATES.count.other], ['2', STATES.count.other], ['3', STATES.count.now], ['4', STATES.count.other]]);
        expect(fillsOf(d, washOf(INK, partHue(TUNE), 0.55))).toHaveLength(1);
    });

    it('playing: its box on the beat now is lit', () => {
        timeline(LATE, 6);
        const g = timeline(LATE, 6).g;
        expect(vi.mocked(paintLitBox).mock.calls.at(-1)![1]).toEqual(boxRectOf(g, g.areas[TUNE], 6));
    });

    it('finished: the stave stops at the end of its music, its ground is dimmed after it, and no box is lit', () => {
        const d = timeline(EARLY, 9);
        const scene = d.calls.find((c) => c.name === 'paintScene')!.args[0] as Scene;
        expect(scene.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        const lane = laneRect(d, TUNE);
        expect(fillsOf(d, FINISHED)).toContainEqual({ x: bound(d, 8), y: lane.y, width: d.w - bound(d, 8), height: lane.height });
        expect(vi.mocked(paintLitBox)).not.toHaveBeenCalled();
        // The playhead still runs through its lane.
        expect(fillsOf(d, RULER.playhead)).toHaveLength(1);
    });

    it('a stave whose music ends part of the way through a bar is drawn to the bar line, and no box of it is lit once its music has ended', () => {
        // Three beats of bells (do for two, sol for one) on a stave of their own, under the example: a fifth lane.
        const three = cardBoard('three.json', 'pitch', [['do', 2], ['sol', 1]], { title: 'My Pitch board' }).music;
        const arr = done(setShown(done(addPart(EXAMPLE, three, { file: 'three.json' })), 'part-5', { as: 'stave', colours: false, names: true }));
        const THREE = 4;
        const at = (beat: number) => {
            vi.mocked(paintLitBox).mockClear();
            const d = timeline(arr, beat);
            return { d, lit: vi.mocked(paintLitBox).mock.calls.map((c) => c[1]) };
        };
        // On its third beat it is playing: the tune's box and its own are lit.
        const playing = at(2);
        expect(playing.d.frame.lanes[THREE]).toMatchObject({ from: 0, to: 3, beats: 4 });
        expect(playing.lit).toEqual([boxRectOf(playing.d.g, playing.d.g.areas[TUNE], 2), boxRectOf(playing.d.g, playing.d.g.areas[THREE], 2)]);
        // On the fourth beat it has finished. Its stave still has that beat's box, since a stave is drawn in whole bars, and
        // the box is empty: the bells' music has no rest there, so none is written (the owner, 28 December 2026: a part
        // that has finished is "dimmed empty space", and finishing "must not modify the source phrase"). It is not lit.
        const finished = at(3);
        expect(finished.lit).toEqual([boxRectOf(finished.d.g, finished.d.g.areas[TUNE], 3)]);
        const scenes = finished.d.calls.filter((c) => c.name === 'paintScene').map((c) => c.args[0] as Scene);
        expect(scenes).toHaveLength(2);
        expect(scenes[1].boxes.map((b) => b.index)).toEqual([0, 1, 2, 3]);
        expect(scenes[1].rests).toEqual([]);
        // The paper from there on is dimmed as the ground is, and the playhead, which the paper lies over, is drawn on it.
        const paper = paperOf(finished.d, THREE);
        const end = paper.rect.x + paper.rect.width;
        expect(fillsOf(finished.d, FINISHED, STATES.veilFinished)).toEqual([{ x: bound(finished.d, 3), y: paper.rect.y, width: end - bound(finished.d, 3), height: paper.rect.height }]);
        const heads = fillsOf(finished.d, RULER.playhead);
        expect(heads).toHaveLength(2);
        // (The paper goes a little past its last box; the playhead is the beat's column and no wider.)
        expect(bound(finished.d, 4)).toBeLessThan(end);
        expect(heads[1]).toEqual({ x: bound(finished.d, 3), y: paper.rect.y, width: bound(finished.d, 4) - bound(finished.d, 3), height: paper.rect.height });
        // The dimming is where in the piece it has finished, whatever the beat now: it was there while the part played.
        // The playhead over the paper was not: the stave's own box was lit.
        expect(fillsOf(playing.d, FINISHED, STATES.veilFinished)).toEqual(fillsOf(finished.d, FINISHED, STATES.veilFinished));
        expect(fillsOf(playing.d, RULER.playhead)).toHaveLength(1);
        // Its ground is its own for its three beats and dimmed from the fourth.
        const lane = laneRect(finished.d, THREE), x3 = bound(finished.d, 3);
        expect(fillsOf(finished.d, active(THREE))).toContainEqual({ x: 0, y: lane.y, width: x3, height: lane.height });
        expect(fillsOf(finished.d, FINISHED)).toContainEqual({ x: x3, y: lane.y, width: finished.d.w - x3, height: lane.height });
    });

    it('a part that plays once and then rests to the end is drawn with its rests, and its lane is its own to the end', () => {
        const resting = done(setWhenShorter(EXAMPLE, 'part-4', 'silent'));
        const d = timeline(resting, 6);
        const fruit = cardsOf(d).filter((c) => c.lane === FRUIT);
        expect(fruit.map((c) => c.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(fruit.slice(4).every((c) => c.card === REST_CARD)).toBe(true);
        expect(fillsOf(d, active(FRUIT))).toEqual([{ x: 0, y: laneRect(d, FRUIT).y, width: d.w, height: laneRect(d, FRUIT).height }]);
        expect(fillsOf(d, FINISHED)).toEqual([]);
        // Play once: the same four cards, and then nothing. The two are told apart by what is drawn after the music.
        expect(cardsOf(timeline(EXAMPLE, 6)).filter((c) => c.lane === FRUIT)).toHaveLength(4);
    });

    it('on the stave too, "it stops" and "it rests" are told apart: no rest is written after a part that has finished, and one in each beat of a part that rests', () => {
        // The bells (do for two, sol for two) on the stave from beat two: their music ends after beat five, part-way through bar two.
        const once = done(setEntry(done(setShown(EXAMPLE, 'part-3', { as: 'stave', colours: false, names: true })), 'part-3', 1));
        const lane = lanesOfPiece(once).lanes[BELLS];
        expect(lane.placement).toMatchObject({ from: 1, to: 5 });
        const sceneOf = (d: Drawn) => d.calls.filter((c) => c.name === 'paintScene').map((c) => c.args[0] as Scene)[1];
        const stops = sceneOf(timeline(once, 6));
        expect(stops.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(stops.rests).toEqual([]);
        expect(partAt(once, once.parts[BELLS], 6).words).toBe('has finished');
        // Resting to the end, the same beats each have a rest, written as printed music groups them.
        const resting = done(setWhenShorter(once, 'part-3', 'silent'));
        const rests = sceneOf(timeline(resting, 6));
        expect(rests.rests.map((r) => [r.at, r.kind])).toEqual([[5, 'crotchet'], [6, 'minim']]);
        expect(partAt(resting, resting.parts[BELLS], 6).words).toBe('rests to the end');
    });

    it('a rest of the part\'s own music is written where it is, however the part comes in: it is not taken for part of the wait', () => {
        // A board of bells that starts with a rest (a board file can; Create's bells offer none today), coming in on beat two.
        const bells = cardBoard('rest-first.json', 'pitch', [['do', 1], ['re', 1], ['mi', 1], ['fa', 1]], { title: 'My Pitch board' }).music;
        const first = bells.definition.events[0];
        const restFirst = { ...bells, definition: { ...bells.definition, events: [{ ...first, degree: null }, ...bells.definition.events.slice(1)] } } as BoardResource;
        let arr = done(addPart(EXAMPLE, restFirst, { file: 'rest-first.json' }));
        arr = done(setEntry(done(setShown(arr, 'part-5', { as: 'stave', colours: false, names: true })), 'part-5', 1));
        const rests = (timeline(arr, 0).calls.filter((c) => c.name === 'paintScene').map((c) => c.args[0] as Scene)[1]).rests;
        // Beat one is the wait, and has nothing; beat two is its rest, a crotchet's. They are not one minim rest from beat one.
        expect(rests.map((r) => [r.at, r.beats, r.kind])).toEqual([[1, 1, 'crotchet']]);
        expect(partAt(arr, arr.parts[4], 1).words).toBe('a rest');
        expect(partAt(arr, arr.parts[4], 0).words).toBe('waits to come in on beat 2');
    });

    it('the playhead is seen on a stave while its part waits: it is drawn again over the paper, after the veil', () => {
        const d = timeline(LATE, 1);
        const paper = paperOf(d, TUNE);
        const heads = d.calls.map((c, at) => ({ c, at })).filter(({ c }) => c.name === 'fillRect' && c.state.fillStyle === RULER.playhead);
        // One down every lane, under their music; and one over the tune's paper, the beat's column wide and the paper high.
        expect(heads.map(({ c }) => rectOf(c))).toEqual([
            { x: bound(d, 1), y: d.g.span.top, width: bound(d, 2) - bound(d, 1), height: d.g.span.bottom - d.g.span.top },
            { x: bound(d, 1), y: paper.rect.y, width: bound(d, 2) - bound(d, 1), height: paper.rect.height },
        ]);
        const veil = d.calls.findIndex((c) => c.name === 'fillRect' && c.state.fillStyle === WAITING && close(c.state.globalAlpha as number, STATES.veil));
        expect(heads[0].at).toBeLessThan(paper.at);
        expect(paper.at).toBeLessThan(veil);
        expect(veil).toBeLessThan(heads[1].at);
        expect(heads[1].c.state.globalAlpha).toBe(1);
        // Once it plays, its own box is lit and the playhead is not drawn twice.
        expect(fillsOf(timeline(LATE, 6), RULER.playhead)).toHaveLength(1);
    });
});

describe('a piece with no bars on a timeline: nothing is cut where a page of a video would end its line', () => {
    const long = cardBoard('long.json', 'pitch', [['do', 2], ['sol', 2], ['mi', 3], ['do', 2], ['sol', 1]], { title: 'My Pitch board' }).music;
    const arr = done(setShown(done(addPart(null, long, { file: 'long.json' })), 'part-1', { as: 'cards', set: 'syllables' }));
    const saidFrom7 = (d: Drawn) => {
        const lane = d.frame.lanes[0].content;
        if (lane?.as !== 'cards') throw new Error('not cards');
        return lane.items.filter((i) => i.at >= 7 && i.at < 9).map((i) => [i.at, i.beats, i.card, i.tied]);
    };

    it('a held note said in syllables is one card, as its bell and its note on the stave are; a page of a video cuts it at its line\'s end', () => {
        expect(arr.time).toBeNull();
        expect(lengthOf(arr)).toBe(10);
        // The do held two beats from beat eight.
        expect(saidFrom7(timeline(arr, 0))).toEqual([[7, 2, 'ta-a', false]]);
        expect(saidFrom7(page(arr, 0))).toEqual([[7, 1, 'ta', false], [8, 1, 'ta', true]]);
        // The words for whoever cannot see the lanes are the timeline's own, where they are asked for a timeline.
        expect(partAt(arr, arr.parts[0], 8, lengthOf(arr)).words).toBe('Ta-a, held 2 beats (beat 2 of 2)');
    });

    it('the pictures loaded for a timeline are the timeline\'s cards, which are not a video page\'s', () => {
        // A do held four beats from beat seven, over where a page of a video ends its line: one card of four beats on
        // the timeline, and two of two beats, tied, on a page of a video. No other note here is four beats long.
        const four = cardBoard('four.json', 'pitch', [['do', 2], ['sol', 2], ['mi', 2], ['do', 4], ['sol', 1]], { title: 'My Pitch board' }).music;
        const piece = done(setShown(done(addPart(null, four, { file: 'four.json' })), 'part-1', { as: 'cards', set: 'syllables' }));
        const fit = { beats: lengthOf(piece), band: 112, labels: false, ruler: 32 } as const;
        const drawn = new Set(cardsOf(timeline(piece, 0)).map((c) => c.card));
        expect(drawn.has('ta-a-a-a')).toBe(true);
        expect(new Set(cardsOfPiece(piece, fit))).toEqual(drawn);
        expect(cardsOfPiece(piece)).not.toContain('ta-a-a-a');
        expect(new Set(cardsOfPiece(piece))).toEqual(new Set(cardsOf(page(piece, 0)).concat(cardsOf(page(piece, 8))).map((c) => c.card)));
    });
});

describe('a held card\'s length is written in the corner its pictures leave free', () => {
    /** Where the length's frame starts across its card's picture, as a share of the picture's side, for each card of a lane. */
    const lengthsAt = (d: Drawn, lane: number) => {
        const out: number[] = [];
        d.calls.forEach((c, i) => {
            if (c.name !== 'drawImage' || !nameOf(c.args[0]).startsWith('card:')) return;
            const [x, y, side] = c.args.slice(1) as number[];
            if (d.g.areas.findIndex((a) => y + side / 2 >= a.rect.y && y + side / 2 < a.rect.y + a.rect.height) !== lane) return;
            // The length: a framed box a fifth of the picture's side, drawn after the picture and before the next card.
            const next = d.calls.findIndex((n, j) => j > i && n.name === 'drawImage');
            const frame = d.calls.slice(i, next < 0 ? undefined : next).find((n) => n.name === 'stroke' && n.path[0]?.op === 'roundRect' && close(n.path[0].args[2], side * 0.2));
            if (frame) out.push((frame.path[0].args[0] - x) / side);
        });
        return out;
    };

    it('stave cards: the top right, since the clef is at their left; bells: the top left', () => {
        const staves = done(setShown(EXAMPLE, 'part-3', { as: 'cards', set: 'notation' }));
        const onStaveCards = lengthsAt(timeline(staves, 0), BELLS);
        expect(onStaveCards).toHaveLength(2);
        for (const at of onStaveCards) expect(at).toBeCloseTo(1 - 0.115 - 0.2, 9);
        const onBells = lengthsAt(timeline(EXAMPLE, 0), BELLS);
        expect(onBells).toHaveLength(2);
        for (const at of onBells) expect(at).toBeCloseTo(0.115, 9);
    });
});

describe('zoom and size: the same piece, the same beats under the same numbers', () => {
    it.each([[36, 96], [60, 112], [96, 112], [160, 150]])('columns %i wide, lanes %i high', (column, band) => {
        const d = timeline(EXAMPLE, 5, column, band);
        const numbers = textsOf(d).filter((t) => t.y < d.g.ruler && /^\d+$/.test(t.text));
        const cardsDrawn = cardsOf(d);
        // The drum's three cards twice, the two bells and the fruit's four.
        expect(cardsDrawn).toHaveLength(12);
        for (const c of cardsDrawn) {
            // Under its beat's number, and inside the faint lines either side of its beat.
            expect(c.cx).toBeCloseTo(numbers[c.beat].x, 6);
            expect(c.cx - c.side / 2).toBeGreaterThan(bound(d, c.beat));
            expect(c.cx + c.side / 2).toBeLessThan(bound(d, c.beat + 1));
        }
        const scene = d.calls.find((c) => c.name === 'paintScene')!;
        const before = d.calls.slice(0, d.calls.indexOf(scene)).reverse();
        const t = before.find((c) => c.name === 'translate')!, s = before.find((c) => c.name === 'scale')!;
        for (const box of (scene.args[0] as Scene).boxes) {
            const x = (t.args[0] as number) + box.rect.x * (s.args[0] as number), width = box.rect.width * (s.args[0] as number);
            expect(x + width / 2, `the stave's box ${box.index}`).toBeCloseTo(numbers[box.index].x, 6);
        }
        expect(fillsOf(d, RULER.playhead)[0].x).toBeCloseTo(bound(d, 5), 9);
    });
});

describe('a page of a video of the piece: the same lanes, with their names and no ruler', () => {
    it('each lane has its part\'s name and its picture; no beat is numbered', () => {
        const d = page(EXAMPLE, 5);
        const texts = textsOf(d).map((t) => t.text);
        for (const part of EXAMPLE.parts) expect(texts).toContain(part.name);
        expect(d.calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('icon:')).map((c) => nameOf(c.args[0]))).toEqual(['icon:rhythm', 'icon:notation', 'icon:pitch', 'icon:rhythm']);
        expect(d.g.ruler).toBe(0);
        expect(texts.filter((t) => /^Bar /.test(t))).toEqual([]);
        expect(fillsOf(d, RULER.ground)).toEqual([]);
        // No faint lines between beats on a page: a bar line, and the end.
        expect(linesOf(d, RULER.beatLine, RULER.beatLineAlpha)).toEqual([]);
        expect(linesOf(d, RULER.line, RULER.lineAlpha)).toEqual([{ x: bound(d, 4), top: 0, bottom: d.g.span.bottom }]);
    });

    it('a name too long for its label is written no smaller than a name may be, and cut short with an ellipsis; a short one is whole', () => {
        const long = 'The very longest name that a teacher could possibly give to a part of a piece';
        const arr: Arrangement = { ...EXAMPLE, parts: EXAMPLE.parts.map((p, i) => (i === 0 ? { ...p, name: long } : p)) };
        const d = page(arr, 0);
        const labels = textsOf(d).filter((t) => t.align === 'left' && (t.text.endsWith('…') || EXAMPLE.parts.some((p) => p.name === t.text)));
        const cut = labels.find((t) => t.text.endsWith('…'))!;
        expect(cut, 'the long name\'s label').toBeDefined();
        expect(long.startsWith(cut.text.slice(0, -1).trimEnd())).toBe(true);
        expect(cut.text.length).toBeGreaterThan(3);
        expect(cut.text.length).toBeLessThan(long.length);
        // The others are whole, at the label's own size; the long one at the least a part's name is written.
        const whole = labels.filter((t) => !t.text.endsWith('…'));
        expect(whole.map((t) => t.text)).toEqual(EXAMPLE.parts.slice(1).map((p) => p.name));
        const size = fontPx(whole[0].font);
        expect(fontPx(cut.font)).toBeCloseTo(size * PART_NAME_LEAST, 6);
        // It is inside its label's room: no wider than the room the label keeps for a name.
        d.r.ctx.font = cut.font;
        expect(d.r.ctx.measureText(cut.text).width).toBeLessThanOrEqual(d.g.areas[0].label.text.width + 1e-6);
    });

    it('with fewer lanes than fill the frame, the playhead and the bar lines start where the lanes do, as the end line does', () => {
        for (const lanes of [1, 2]) {
            const few: Arrangement = { ...EXAMPLE, parts: EXAMPLE.parts.slice(0, lanes).map((p) => ({ ...p, entry: { at: 0, whenShorter: 'once' as const } })) };
            const d = page(few, 1);
            expect(d.g.span.top, `${lanes} lanes`).toBeGreaterThan(0);
            const [head] = fillsOf(d, RULER.playhead);
            expect(head.y).toBe(d.g.span.top);
            expect(head.height).toBe(d.g.span.bottom - d.g.span.top);
            for (const line of linesOf(d, RULER.line, RULER.lineAlpha)) expect(line).toMatchObject({ top: d.g.span.top, bottom: d.g.span.bottom });
            for (const line of [...linesOf(d, RULER.end.thin, RULER.end.alpha), ...linesOf(d, RULER.end.thick, RULER.end.alpha)]) expect(line).toMatchObject({ top: d.g.span.top, bottom: d.g.span.bottom });
        }
    });

    it('the states are drawn on a page as on a timeline: one playhead, the wait, the finish and the repeat', () => {
        const d = page(EXAMPLE, 5);
        expect(fillsOf(d, RULER.playhead)).toHaveLength(1);
        expect(fillsOf(d, WAITING)).toHaveLength(1);
        expect(fillsOf(d, FINISHED)).toHaveLength(1);
        expect(textsOf(d).filter((t) => t.text === '2nd')).toHaveLength(1);
        expect(cardsOf(d).filter((c) => c.lane === BELLS).map((c) => c.beat)).toEqual([4, 6]);
    });

    it('a longer piece is paged in whole bars: the page the beat is on, and the piece\'s end where it falls on it', () => {
        const long = done(setEntry(EXAMPLE, 'part-3', 8));
        const first = page(long, 3), second = page(long, 9);
        expect(first.g.layout.perPage).toBe(8);
        // The first page: the bells wait all of it, and the piece does not end on it.
        expect(fillsOf(first, WAITING)).toEqual([{ x: 0, y: laneRect(first, BELLS).y, width: first.w, height: laneRect(first, BELLS).height }]);
        expect(linesOf(first, RULER.end.thin, RULER.end.alpha)).toEqual([]);
        // The second page shows beats nine to twelve: the bells have come in, the tune has finished, and the piece ends half-way along.
        expect(cardsOf(second).filter((c) => c.lane === BELLS).map((c) => c.beat)).toEqual([0, 2]);
        expect(fillsOf(second, WAITING)).toEqual([]);
        expect(linesOf(second, RULER.end.thin, RULER.end.alpha).map((l) => l.x)).toEqual([bound(second, 4)]);
        expect(fillsOf(second, RULER.playhead)[0].x).toBeCloseTo(bound(second, 1), 9);
        // After the piece's end the page is the page: no lane's ground is drawn there.
        const end = bound(second, 4);
        for (const style of [active(DRUM), active(BELLS), FINISHED]) for (const r of fillsOf(second, style)) expect(r.x + r.width).toBeLessThanOrEqual(end + 1e-9);
    });

    it('a part that comes in, or starts again, on the first beat of a page is marked on that page, at its first column\'s own edge', () => {
        // Twelve beats: the bells come in on beat nine, where the second page begins, and the drum starts its third time through there.
        const long = done(setEntry(EXAMPLE, 'part-3', 8));
        const first = page(long, 3), second = page(long, 9);
        expect(second.frame.lanes[DRUM].repeats).toEqual([4, 8]);
        const k = second.g.k, x = bound(second, 0);
        // The frame's edge is not the place: the mark stands where the lanes' first column does, after the stave's clef.
        expect(x).toBeGreaterThan(second.g.areas[TUNE].paper!.x);
        const lane = laneRect(second, BELLS);
        expect(fillsOf(second, washOf(INK, partHue(BELLS), 0.55))).toEqual([{ x: x - (STATES.entry.width * k) / 2, y: lane.y + 4 * k, width: STATES.entry.width * k, height: lane.height - 8 * k }]);
        const ordinals = (d: Drawn) => textsOf(d).filter((t) => /^\d+(st|nd|rd|th)$/.test(t.text)).map((t) => t.text);
        expect(ordinals(second)).toEqual(['3rd']);
        const R = STATES.repeat, drum = laneRect(second, DRUM);
        expect(fillsOf(second, INK, R.alpha)).toEqual([
            { x: x - (R.thick * k) / 2, y: drum.y + 6 * k, width: R.thick * k, height: drum.height - 12 * k },
            { x: x + (R.thick / 2 + R.gap) * k, y: drum.y + 6 * k, width: R.thin * k, height: drum.height - 12 * k },
        ]);
        // The page before has neither: its own repeat is the second time through, and the bells wait through all of it,
        // both its bars counted from one.
        expect(ordinals(first)).toEqual(['2nd']);
        expect(fillsOf(first, washOf(INK, partHue(BELLS), 0.55))).toEqual([]);
        expect(textsOf(first).filter((t) => close(fontPx(t.font), STATES.count.size * first.g.k)).sort((a, b) => a.x - b.x).map((t) => t.text)).toEqual(['1', '2', '3', '4', '1', '2', '3', '4']);
        // On the page they come in on they wait for nothing: no count is written there.
        expect(textsOf(second).filter((t) => close(fontPx(t.font), STATES.count.size * second.g.k))).toEqual([]);
        // A part that is there from the piece's first beat is not marked as coming in, on any page.
        for (const d of [first, second]) for (const other of [DRUM, TUNE, FRUIT]) expect(fillsOf(d, washOf(INK, partHue(other), 0.55))).toEqual([]);
    });
});

describe('the lanes\' colours, and the lit box', () => {
    it('a finished lane is dimmer than any lane that is playing, and than one that is waiting: "dimmed" is seen, not only said', () => {
        const light = (colour: string) => luminance(rgbOf(colour));
        for (let lane = 0; lane < PART_HUES.length; lane++) {
            expect(light(FINISHED), `against lane ${lane}`).toBeLessThan(light(active(lane)));
            expect(contrastRatio(rgbOf(active(lane)), rgbOf(FINISHED)), `against lane ${lane}`).toBeGreaterThanOrEqual(1.2);
        }
        expect(light(FINISHED)).toBeLessThan(light(WAITING));
    });

    it('the four lane colours start again at the fifth lane: every lane of eight has a ground of its own colour', () => {
        expect(PART_HUES).toHaveLength(4);
        expect(new Set(PART_HUES).size).toBe(4);
        expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(partHue)).toEqual([...PART_HUES, ...PART_HUES, PART_HUES[0]]);
        // The example with each part copied: eight lanes.
        const eight = ['part-1', 'part-2', 'part-3', 'part-4'].reduce((arr, id) => done(duplicatePart(arr, id)), EXAMPLE);
        expect(eight.parts).toHaveLength(8);
        const d = timeline(eight, 5);
        d.g.areas.forEach((area, i) => {
            const own = fillsOf(d, washOf(BACKGROUND, PART_HUES[i % 4])).filter((r) => r.y === area.rect.y);
            expect(own.length, `lane ${i}`).toBeGreaterThan(0);
            expect(own.every((r) => r.height === area.rect.height)).toBe(true);
        });
    });

    it('the lit box is the sheet\'s over colours where a stave among the lanes has its notes in the scale\'s colours, and its plain one where none has', () => {
        timeline(EXAMPLE, 2);
        expect(vi.mocked(paintLitBox).mock.calls.map((c) => c[2])).toEqual([false]);
        vi.mocked(paintLitBox).mockClear();
        const coloured = done(setShown(EXAMPLE, 'part-2', { as: 'stave', colours: true, names: true }));
        timeline(coloured, 2);
        expect(vi.mocked(paintLitBox).mock.calls.map((c) => c[2])).toEqual([true]);
    });

    it('the pictures a piece needs are each of its cards, once', () => {
        const ids = cardsOfPiece(EXAMPLE);
        expect(new Set(ids).size).toBe(ids.length);
        const shown = lanesOfPiece(EXAMPLE).lanes.flatMap((l) => (l.content?.as === 'cards' ? l.content.items.map((i) => i.card) : []));
        expect([...ids].sort()).toEqual([...new Set(shown)].sort());
        // The drum's three, the two bells, the fruit's three and the rest: nothing for the stave, which is drawn.
        expect(ids).toHaveLength(9);
        expect(ids).toContain(REST_CARD);
    });
});

describe('words on the lanes', () => {
    it('which time through: 2nd, 3rd, 4th, and the teens', () => {
        expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th']);
    });

    /** The numbers written across a lane while its part waits, from left to right, each with the beat it is over. */
    const countAcross = (d: Drawn, lane: number): [string, number][] => {
        const rect = laneRect(d, lane);
        return textsOf(d).filter((t) => close(fontPx(t.font), STATES.count.size * d.g.k) && t.y > rect.y && t.y < rect.y + rect.height)
            .sort((a, b) => a.x - b.x).map((t) => [t.text, Math.round((t.x - mid(d, 0)) / (mid(d, 1) - mid(d, 0)))]);
    };
    const cardsOnly = (time: number | null, bellsAt: number): Arrangement => ({
        ...EXAMPLE, time, parts: EXAMPLE.parts.filter((p) => !p.music.bars).map((p) => (p.id === 'part-3' ? { ...p, entry: { ...p.entry, at: bellsAt } } : p)),
    });

    it('a wait is drawn as it is counted: a bar of three as 1, 2, 3; two bars as two bars; a bar and a beat as 1, 2, 3, 4, 1', () => {
        // A piece in three: the bells, coming in on beat four, are counted "1, 2, 3".
        expect(countAcross(timeline(cardsOnly(3, 3), 0), 1)).toEqual([['1', 0], ['2', 1], ['3', 2]]);
        // Two bars of four to wait: each is counted from one, and neither is left blank.
        expect(countAcross(timeline(cardsOnly(4, 8), 0), 1)).toEqual([['1', 0], ['2', 1], ['3', 2], ['4', 3], ['1', 4], ['2', 5], ['3', 6], ['4', 7]]);
        // In on the second beat of the second bar: the count starts where the bar does, "1 2 3 4, 1", and not on a two.
        expect(countAcross(timeline(cardsOnly(4, 5), 0), 1)).toEqual([['1', 0], ['2', 1], ['3', 2], ['4', 3], ['1', 4]]);
    });

    it('a piece with no bars has no bar to count, and none is made up: each beat of a wait has its number in the piece', () => {
        expect(countAcross(timeline(cardsOnly(null, 6), 0), 1)).toEqual([['1', 0], ['2', 1], ['3', 2], ['4', 3], ['5', 4], ['6', 5]]);
        // The same numbers as the ruler has over them.
        expect(countAcross(timeline(cardsOnly(null, 2), 0), 1)).toEqual([['1', 0], ['2', 1]]);
    });

    it('a wait is counted as its bar is counted: from one, on the bar\'s first beat, up to the bar\'s length, and never down to the entry', () => {
        const counts = (from: number, time: number | null) => Array.from({ length: from + 1 }, (_, beat) => countOn(beat, from, time));
        // A whole bar before an entry on a bar's first beat: one to the bar's length, in 4, in 3 and in 2.
        expect(counts(4, 4)).toEqual([1, 2, 3, 4, null]);
        expect(counts(3, 3)).toEqual([1, 2, 3, null]);
        expect(counts(2, 2)).toEqual([1, 2, null]);
        // More bars than one: every bar of the wait is counted, each from one. None is left blank.
        expect(counts(8, 4)).toEqual([1, 2, 3, 4, 1, 2, 3, 4, null]);
        expect(counts(6, 3)).toEqual([1, 2, 3, 1, 2, 3, null]);
        expect(counts(4, 2)).toEqual([1, 2, 1, 2, null]);
        // Coming in part-way through a bar: the count starts where the bar does, not part of the way through one. In on
        // the third beat of the second bar of four: "1 2 3 4, 1 2". (It was "3 4 1 2": the last four beats, wherever they fell.)
        expect(counts(6, 4)).toEqual([1, 2, 3, 4, 1, 2, null]);
        expect(counts(5, 4)).toEqual([1, 2, 3, 4, 1, null]);
        expect(counts(1, 4)).toEqual([1, null]);
        expect(counts(2, 4)).toEqual([1, 2, null]);
        // With no bars there is no bar's length to count to: each beat has its number in the piece, from its first.
        expect(counts(7, null)).toEqual([1, 2, 3, 4, 5, 6, 7, null]);
        expect(counts(2, null)).toEqual([1, 2, null]);
        // A part that is there from the first beat waits for nothing; and a beat that is none of the piece's is not counted.
        expect(counts(0, 4)).toEqual([null]);
        expect([-1, 0.5, 4, 5].map((beat) => countOn(beat, 4, 4))).toEqual([null, null, null, null]);
        // Whatever the entry and the time: every beat of the wait is counted; a count is one more than the one before it
        // or it is a one; a one is on a bar's first beat and nowhere else; and no count passes the bar's length.
        for (const time of [null, 2, 3, 4, 5, 6]) {
            for (let from = 1; from <= 20; from++) {
                const said = counts(from, time).slice(0, from) as number[];
                expect(said.every((n) => n !== null), `${time} beats in a bar, in on beat ${from + 1}: ${said.join(' ')}`).toBe(true);
                expect(said[0]).toBe(1);
                for (let i = 1; i < said.length; i++) expect(said[i] === said[i - 1] + 1 || said[i] === 1, `${time} beats in a bar, in on beat ${from + 1}: ${said.join(' ')}`).toBe(true);
                if (time !== null) {
                    said.forEach((n, beat) => expect(n === 1, `${time} beats in a bar, beat ${beat + 1}`).toBe(beat % time === 0));
                    expect(Math.max(...said)).toBeLessThanOrEqual(time);
                } else {
                    said.forEach((n, beat) => expect(n).toBe(beat + 1));
                }
                // The beat before it comes in is the last of its bar wherever the part comes in on a bar's first beat.
                if (time !== null && from % time === 0) expect(said[said.length - 1]).toBe(time);
            }
        }
    });
});
