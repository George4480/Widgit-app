// Where everything in a lanes frame goes (src/lanes/layout.ts): every card in the column of its own beat, which is its
// note's box on the stave, in every lane; inside the frame, and nothing over anything else; at each size a video is drawn
// at, in each time and key a tune on the stave can be in.
import { describe, expect, it } from 'vitest';
import {
    BARS_PER_PAGE, CARD, LABEL_COLUMN, LANES_STYLES, LANE_NAMES, LINES_PER_PAGE, LIT_PAD, PILL, RING, STAVE_REACH, TIE_ROOM, barLinesIn, boxRectOf, cardRectOf, columnOf,
    isLanesStyle, labelWidth, lanesGeometry, lineSpan, nameRectOf, pageOf, pictureCorner, staveReach, type LaneArea, type LanesGeometry, type LanesStyle, type Rect,
} from '../../src/lanes/layout';
import { STAVE_KEYS, STAVE_PAGE, TIMES, boxOf, layoutOf, staveTop, type BeatsPerBar, type StaveKey } from '../../src/notation/stave-board';
import { TIE } from '../../src/notation/stave-page';

/** The sizes a video is drawn at: the preview, 720p and 1080p (16:9). */
const SIZES = [[640, 360], [1280, 720], [1920, 1080]] as const;
const S = STAVE_PAGE.space;
const EPS = 1e-6;

interface Case { readonly style: LanesStyle; readonly w: number; readonly h: number; readonly time: BeatsPerBar; readonly key: StaveKey }
const CASES: readonly Case[] = LANES_STYLES.flatMap((style) => SIZES.flatMap(([w, h]) => TIMES.flatMap((time) => STAVE_KEYS.map((key) => ({ style, w, h, time, key })))));
const nameOf = (c: Case) => `${c.style} at ${c.w} x ${c.h}, ${c.time}/4 in ${c.key.name}`;
const geometryOf = (c: Case) => lanesGeometry(c.style, c.w, c.h, c.time, c.key);
const G = STAVE_KEYS.find((k) => k.name === 'G')!;

const inside = (r: Rect, outer: Rect, slack = EPS) =>
    r.x >= outer.x - slack && r.y >= outer.y - slack && r.x + r.width <= outer.x + outer.width + slack && r.y + r.height <= outer.y + outer.height + slack;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;
const grow = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, width: r.width + 2 * by, height: r.height + 2 * by });
/** A card with its ring, as it is drawn when it is sounding. */
const ringed = (g: LanesGeometry, a: LaneArea, beat: number) => grow(cardRectOf(g, a, beat), (RING * g.k) / 2);
/** The lit box of a beat in a card lane: its column, as high as the card and a little more. */
const litOf = (g: LanesGeometry, a: LaneArea, beat: number): Rect => {
    const c = columnOf(g, a, beat), r = cardRectOf(g, a, beat), pad = LIT_PAD * g.k;
    return { x: c.x, y: r.y - pad, width: c.width, height: r.height + 2 * pad };
};
/** The widest a lane's name is drawn: every letter as wide as its font is high (wider than any letter of the font). */
const widestName = (font: number) => Math.max(...Object.values(LANE_NAMES).map((n) => n.length)) * font;
const labelRect = (a: LaneArea, k: number): Rect => ({ ...a.label.rect, width: labelWidth(a.label, Math.min(widestName(a.label.font), a.label.text.width), k) });
const areaOf = (g: LanesGeometry, lane: string) => g.areas.find((a) => a.lane === lane)!;
const cardAreas = (g: LanesGeometry) => g.areas.filter((a) => a.cards);
const beatsOfPage = (g: LanesGeometry) => Array.from({ length: g.layout.perPage }, (_, b) => b);

describe('the two lanes styles', () => {
    it('are the rows and the grid, and nothing else is one', () => {
        expect(LANES_STYLES).toEqual(['lanes', 'lanesGrid']);
        for (const s of LANES_STYLES) expect(isLanesStyle(s)).toBe(true);
        for (const s of ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical', 'Lanes', '', undefined, null, 3]) expect(isLanesStyle(s)).toBe(false);
    });
});

describe('in every style, size, time and key', () => {
    it('the three lanes fill the frame without overlapping, in the order Rhythm, Notation, Pitch; the stave in Notation, cards in the others', () => {
        for (const c of CASES) {
            const g = geometryOf(c);
            const frame = { x: 0, y: 0, width: c.w, height: c.h };
            expect(g.k, nameOf(c)).toBeCloseTo(c.h / 360, 9);
            expect(g.areas.map((a) => a.lane)).toEqual(['rhythm', 'notation', 'pitch']);
            const all = [...g.areas.map((a) => a.rect), ...(g.about ? [g.about] : [])];
            for (const r of all) expect(inside(r, frame), nameOf(c)).toBe(true);
            for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i], all[j]), nameOf(c)).toBe(false);
            expect(all.reduce((sum, r) => sum + r.width * r.height, 0)).toBeCloseTo(c.w * c.h, 6);
            for (const a of g.areas) expect([!!a.paper, !!a.cards], nameOf(c)).toEqual(a.lane === 'notation' ? [true, false] : [false, true]);
        }
    });

    it('a page is two bars (four of 2/4), in one line in the rows and two in the grid, in the tune\'s time and key', () => {
        expect(BARS_PER_PAGE).toEqual({ 4: 2, 3: 2, 2: 4 });
        expect(LINES_PER_PAGE).toEqual({ lanes: 1, lanesGrid: 2 });
        for (const c of CASES) {
            const L = geometryOf(c).layout;
            expect([L.time, L.key, L.lines, L.perPage, L.perLine * L.lines], nameOf(c))
                .toEqual([c.time, c.key, LINES_PER_PAGE[c.style], c.time * BARS_PER_PAGE[c.time], c.time * BARS_PER_PAGE[c.time]]);
            // Whole bars on a line, and the board's own room for its clef, key and time before the first box.
            expect(L.perLine % c.time).toBe(0);
            expect(L.firstBox).toBe(layoutOf(c.time, c.key).firstBox);
        }
    });

    it('every beat\'s column is its note\'s box on the stave, at the same place in every lane, and its card in the middle of it', () => {
        for (const c of CASES) {
            const g = geometryOf(c);
            const notation = areaOf(g, 'notation');
            for (const beat of beatsOfPage(g)) {
                const box = boxRectOf(g, notation, beat);
                const from = box.x - notation.rect.x;
                for (const a of cardAreas(g)) {
                    const col = columnOf(g, a, beat);
                    expect(col.x - a.rect.x, `${nameOf(c)}: ${a.lane} beat ${beat}`).toBeCloseTo(from, 9);
                    expect(col.width).toBeCloseTo(box.width, 9);
                    expect(col.line).toBe(boxOf(g.layout, beat).line);
                    const card = cardRectOf(g, a, beat);
                    expect(card.x + card.width / 2, `${nameOf(c)}: ${a.lane} beat ${beat}`).toBeCloseTo(col.x + col.width / 2, 9);
                    expect(card.width).toBeLessThan(col.width);
                    expect(card.height).toBe(card.width);
                    // The lit box in a card lane is as wide as the stave's.
                    expect(litOf(g, a, beat).width).toBeCloseTo(box.width, 9);
                }
                // In the rows the lanes are one under another, so a beat's column runs straight down all three.
                if (c.style === 'lanes') for (const a of cardAreas(g)) expect(columnOf(g, a, beat).x).toBeCloseTo(box.x, 9);
            }
        }
    });

    it('every card, ringed, and every lit box is inside its lane, and none is over another card or a label', () => {
        for (const c of CASES) {
            const g = geometryOf(c);
            for (const a of cardAreas(g)) {
                const label = labelRect(a, g.k);
                const beats = beatsOfPage(g);
                for (const b of beats) {
                    expect(inside(ringed(g, a, b), a.rect), `${nameOf(c)}: ${a.lane} card ${b}`).toBe(true);
                    expect(inside(litOf(g, a, b), a.rect), `${nameOf(c)}: ${a.lane} lit ${b}`).toBe(true);
                    expect(overlap(litOf(g, a, b), label), `${nameOf(c)}: ${a.lane} lit ${b} and its label`).toBe(false);
                    for (const o of beats.filter((x) => x > b)) {
                        expect(overlap(ringed(g, a, b), ringed(g, a, o)), `${nameOf(c)}: ${a.lane} cards ${b} and ${o}`).toBe(false);
                        expect(overlap(litOf(g, a, b), ringed(g, a, o)), `${nameOf(c)}: ${a.lane} lit ${b}, card ${o}`).toBe(false);
                        expect(overlap(litOf(g, a, o), ringed(g, a, b)), `${nameOf(c)}: ${a.lane} lit ${o}, card ${b}`).toBe(false);
                    }
                }
                expect(inside(label, a.rect), `${nameOf(c)}: ${a.lane} label`).toBe(true);
            }
        }
    });

    it('the stave\'s lines, its boxes, the pitches under them and a tie off a line\'s end are on its paper; the paper is inside its lane, clear of the label', () => {
        for (const c of CASES) {
            const g = geometryOf(c);
            const a = areaOf(g, 'notation'), paper = a.paper!, sc = g.scale;
            expect(inside(paper, a.rect), nameOf(c)).toBe(true);
            expect(overlap(paper, labelRect(a, g.k)), nameOf(c)).toBe(false);
            const reach: Rect = {
                x: a.origin.x + STAVE_PAGE.left * sc, y: a.origin.y + (staveTop(0) - STAVE_REACH.above * S) * sc,
                width: (g.layout.lineEnd + TIE.out * S - STAVE_PAGE.left) * sc, height: staveReach(g.layout.lines) * sc,
            };
            expect(inside(reach, paper), nameOf(c)).toBe(true);
            for (const b of beatsOfPage(g)) expect(inside(boxRectOf(g, a, b), paper), `${nameOf(c)}: box ${b}`).toBe(true);
            // The tie in from before a line's first box too.
            expect(a.origin.x + (g.layout.firstBox - TIE.in * S) * sc).toBeGreaterThan(paper.x);
            // Its lines half a space in from each end of the paper, as a board's page draws them in their band.
            const inset = STAVE_PAGE.band.side * S * sc;
            expect(reach.x - paper.x, `${nameOf(c)}: in from the paper's left`).toBeCloseTo(inset, 9);
            expect(paper.x + paper.width - (a.origin.x + g.layout.lineEnd * sc), `${nameOf(c)}: in from the paper's right`).toBeCloseTo(inset, 9);
        }
    });

    it('the cards are one size in both lanes, at least an eighth of the frame high, and the rhythm lane leaves room under each line of cards for a tie', () => {
        for (const c of CASES) {
            const g = geometryOf(c), k = g.k;
            const [rhythm, , pitch] = g.areas;
            expect(rhythm.cards!.side, nameOf(c)).toBe(pitch.cards!.side);
            expect(rhythm.cards!.side, nameOf(c)).toBeGreaterThanOrEqual(c.h / 8);
            // A tie hangs at most 7.5 of a 360-high frame's pixels under its cards (src/lanes/draw.ts), and reaches 4 past a line's ends.
            rhythm.cards!.rows.forEach((cy, line) => {
                const bottom = cy + rhythm.cards!.side / 2 + (RING * k) / 2;
                const next = rhythm.cards!.rows[line + 1];
                const below = next === undefined ? rhythm.rect.y + rhythm.rect.height : next - rhythm.cards!.side / 2 - (LIT_PAD + RING) * k;
                expect(bottom + 7.5 * k, `${nameOf(c)}: line ${line}`).toBeLessThanOrEqual(below + EPS);
            });
            const span = lineSpan(g, rhythm);
            expect(span.from - 4 * k).toBeGreaterThan(rhythm.rect.x);
            expect(span.to + 4 * k).toBeLessThan(rhythm.rect.x + rhythm.rect.width);
        }
    });

    it('each line of cards is level with its line of stave: the bells\' on its boxes\' middle, the syllables\' a little higher for the tie', () => {
        for (const c of CASES) {
            const g = geometryOf(c);
            const notation = areaOf(g, 'notation');
            for (const a of cardAreas(g)) {
                expect(a.cards!.rows, nameOf(c)).toHaveLength(g.layout.lines);
                a.cards!.rows.forEach((cy, line) => {
                    const box = boxRectOf(g, notation, line * g.layout.perLine);
                    const level = box.y + box.height / 2 - notation.rect.y;
                    const lift = a.lane === 'rhythm' ? (TIE_ROOM * g.k) / 2 : 0;
                    if (c.style === 'lanesGrid') expect(cy - a.rect.y, `${nameOf(c)}: ${a.lane} line ${line}`).toBeCloseTo(level - lift, 9);
                    else expect(cy - a.rect.y, `${nameOf(c)}: ${a.lane}`).toBeCloseTo(a.rect.height / 2 - lift, 9);
                });
            }
        }
    });
});

describe.each(LANES_STYLES)('%s', (style: LanesStyle) => {
    it('is drawn the same at every size, only larger, the stave\'s own page the same', () => {
        for (const time of TIMES) {
            const [g1, g2, g3] = SIZES.map(([w, h]) => lanesGeometry(style, w, h, time, G));
            const close = (x: unknown, y: unknown): boolean => typeof x === 'number' ? typeof y === 'number' && Math.abs(x - y) < 1e-9
                : Array.isArray(x) ? Array.isArray(y) && x.length === y.length && x.every((v, i) => close(v, y[i]))
                : typeof x === 'object' && x !== null ? typeof y === 'object' && y !== null && Object.keys(x).length === Object.keys(y).length
                    && Object.entries(x).every(([key, v]) => close(v, (y as Record<string, unknown>)[key]))
                : x === y;
            const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
            expect(close(plain(g2.layout), plain(g1.layout)), `${time}/4`).toBe(true);
            expect(close(plain(g3.layout), plain(g1.layout)), `${time}/4`).toBe(true);
            const lengths = (g: LanesGeometry, by: number): unknown => {
                const { layout: _layout, ...rest } = g;
                return JSON.parse(JSON.stringify(rest), (key, v) => (typeof v === 'number' ? v / by : v));
            };
            expect(close(lengths(g2, 2), lengths(g1, 1)), `${time}/4`).toBe(true);
            expect(close(lengths(g3, 3), lengths(g1, 1)), `${time}/4`).toBe(true);
            // And not the same as a frame of another shape.
            expect(close(lengths(lanesGeometry(style, 1280, 640, time, G), 640 / 360), lengths(g1, 1))).toBe(false);
        }
    });
});

describe('the rows', () => {
    it.each(SIZES)('at %i x %i: three bands one under another, a dashed line between each, a label at the left of each', (w, h) => {
        const g = lanesGeometry('lanes', w, h, 4, G), k = h / 360;
        g.areas.forEach((a, i) => {
            expect(a.rect).toEqual({ x: 0, y: (h / 3) * i, width: w, height: h / 3 });
            const l = a.label.rect;
            expect(l.x).toBeCloseTo(6 * k, 9);
            expect(l.y + l.height / 2).toBeCloseTo(a.rect.y + h / 6, 9);
        });
        expect(g.dividers).toEqual([{ x0: 0, y0: h / 3, x1: w, y1: h / 3 }, { x0: 0, y0: (2 * h) / 3, x1: w, y1: (2 * h) / 3 }]);
        expect(g.about).toBeUndefined();
        // The paper starts after the labels, and the first beat's column after the stave's clef, key and time; it is as far
        // inside its band, above and below, as the labels are from the frame's left.
        const notation = g.areas[1];
        expect(notation.paper!.y - notation.rect.y).toBeCloseTo(6 * k, 9);
        expect(notation.rect.y + notation.rect.height - (notation.paper!.y + notation.paper!.height)).toBeCloseTo(6 * k, 9);
        // The paper starts after the column of labels, as far from it as it is from the frame's left.
        const label = labelRect(notation, k);
        expect(notation.paper!.x - (label.x + label.width)).toBeCloseTo(label.x, 9);
        expect(columnOf(g, g.areas[0], 0).x).toBeCloseTo(notation.origin.x + g.layout.firstBox * g.scale, 9);
    });

    it.each(SIZES)('at %i x %i: each label is the grid\'s pill, across its band\'s middle, in a column the lanes start after', (w, h) => {
        const k = h / 360, rows = lanesGeometry('lanes', w, h, 4, G), grid = lanesGeometry('lanesGrid', w, h, 4, G);
        rows.areas.forEach((a, i) => {
            const l = a.label, p = grid.areas[i].label, middle = a.rect.y + a.rect.height / 2;
            // The grid's pill: as high, its picture as big and as far in, its name as far in and as big.
            const shape = (x: typeof l) => [x.rect.height, x.icon.size, x.icon.cx - x.rect.x, x.icon.cy - x.rect.y, x.text.x - x.rect.x, x.text.y - x.rect.y, x.font];
            shape(l).forEach((v, j) => expect(v, `${a.lane} ${j}`).toBeCloseTo(shape(p)[j], 9));
            expect(l.rect.height, a.lane).toBeCloseTo(PILL.height * k, 9);
            // Its picture and its name across the band's middle, where the stave's middle and the cards' are.
            for (const y of [l.rect.y + l.rect.height / 2, l.icon.cy, l.text.y]) expect(y, a.lane).toBeCloseTo(middle, 9);
            // Its name as wide as it may be fills the column, and no more; the lanes' first column is after it.
            expect(l.text.width, a.lane).toBeGreaterThan(0);
            expect(labelWidth(l, l.text.width, k), a.lane).toBeCloseTo(LABEL_COLUMN * k, 9);
            if (a.cards) expect(columnOf(rows, a, 0).x, a.lane).toBeGreaterThan(l.rect.x + LABEL_COLUMN * k);
        });
    });
});

describe('the grid', () => {
    it.each(SIZES)('at %i x %i: a pill\'s picture and name are across its middle', (w, h) => {
        for (const a of lanesGeometry('lanesGrid', w, h, 4, G).areas) {
            const l = a.label, middle = l.rect.y + l.rect.height / 2;
            expect([l.text.y, l.icon.cy], a.lane).toEqual([middle, middle]);
        }
    });

    it.each(SIZES)('at %i x %i: Rhythm and Notation above, Pitch and the square that names the tune below, each label over its lane', (w, h) => {
        const g = lanesGeometry('lanesGrid', w, h, 4, G);
        const [rhythm, notation, pitch] = g.areas;
        expect(rhythm.rect).toEqual({ x: 0, y: 0, width: w / 2, height: h / 2 });
        expect(notation.rect).toEqual({ x: w / 2, y: 0, width: w / 2, height: h / 2 });
        expect(pitch.rect).toEqual({ x: 0, y: h / 2, width: w / 2, height: h / 2 });
        expect(g.about).toEqual({ x: w / 2, y: h / 2, width: w / 2, height: h / 2 });
        expect(g.dividers).toEqual([{ x0: w / 2, y0: 0, x1: w / 2, y1: h }, { x0: 0, y0: h / 2, x1: w, y1: h / 2 }]);
        for (const a of g.areas) {
            const under = a.label.rect.y + a.label.rect.height;
            if (a.paper) expect(a.paper.y).toBeGreaterThan(under);
            for (const line of [0, 1]) if (a.cards) expect(litOf(g, a, line * g.layout.perLine).y).toBeGreaterThan(under);
        }
    });
});

describe('a card\'s picture: its white edge and its corners', () => {
    it('the corner is the card\'s own less the white edge, so the edge is as wide round a corner as along a side; it grows with the frame', () => {
        expect(CARD).toMatchObject({ corner: 6, edge: 0.06 });
        // A card 50 wide in a 360-pixel frame: its corner 6, its edge 3, its picture's corner 3.
        expect(pictureCorner(50, 1)).toBe(3);
        // The same card in a 720-pixel frame, twice the size each way: every part twice as large.
        expect(pictureCorner(100, 2)).toBe(6);
        expect(pictureCorner(150, 3)).toBe(9);
    });

    it('is never less than square: a card whose edge is as wide as its corner is round, or wider, has a square picture', () => {
        expect(pictureCorner(100, 1)).toBe(0);
        expect(pictureCorner(400, 1)).toBe(0);
    });

    it('every card of every frame a video is drawn at has round corners on its picture, at least a pixel and a half at 360', () => {
        for (const c of CASES) {
            const g = geometryOf(c);
            for (const a of cardAreas(g)) {
                const corner = pictureCorner(a.cards!.side, g.k);
                expect(corner, nameOf(c)).toBeGreaterThanOrEqual(1.5 * g.k);
                expect(corner, nameOf(c)).toBeLessThan(CARD.corner * g.k);
            }
        }
    });
});

describe('pages, columns and lines', () => {
    const g = lanesGeometry('lanesGrid', 1280, 720, 3, G);
    const rhythm = g.areas[0];

    it('a beat is on the page of its bars; before the first beat, the first page', () => {
        expect([-1, 0, 5, 6, 11, 12].map((b) => pageOf(g.layout, b))).toEqual([0, 0, 0, 1, 1, 2]);
        // A beat on a later page is in the same column as the beat as far into the first page.
        expect(columnOf(g, rhythm, 7)).toEqual(columnOf(g, rhythm, 1));
        expect(columnOf(g, rhythm, 4)).toMatchObject({ line: 1 });
    });

    it('a bar line in a card lane is between the last box of one bar and the first of the next', () => {
        for (const style of LANES_STYLES) {
            for (const time of TIMES) {
                const gg = lanesGeometry(style, 1280, 720, time, G);
                for (const a of cardAreas(gg)) {
                    const xs = barLinesIn(gg, a);
                    expect(xs).toHaveLength(gg.layout.perLine / time - 1);
                    xs.forEach((x, i) => {
                        const before = columnOf(gg, a, (i + 1) * time - 1), after = columnOf(gg, a, (i + 1) * time);
                        expect(x - (before.x + before.width)).toBeCloseTo(after.x - x, 9);
                        expect(x).toBeGreaterThan(before.x + before.width);
                    });
                }
            }
        }
    });

    it('the pitch under a beat\'s note is written under its box: as wide, from the box\'s foot to the end of the stave\'s reach, on the paper', () => {
        for (const c of CASES) {
            const gg = geometryOf(c);
            const notation = gg.areas.find((a) => a.lane === 'notation')!;
            for (let b = 0; b < gg.layout.perPage; b++) {
                const box = boxRectOf(gg, notation, b), name = nameRectOf(gg, notation, b), what = `${nameOf(c)}, beat ${b}`;
                expect([name.x, name.width], what).toEqual([box.x, box.width]);
                expect(name.y, what).toBeCloseTo(box.y + box.height, 9);
                // Where the pitch is written: its baseline, and the height of its letters above that, are inside it.
                const line = boxOf(gg.layout, b).line;
                const baseline = notation.origin.y + (staveTop(line) + STAVE_PAGE.name.y * S) * gg.scale;
                expect(baseline - STAVE_PAGE.name.size * S * gg.scale * 0.75, what).toBeGreaterThan(name.y);
                expect(baseline, what).toBeLessThan(name.y + name.height);
                expect(name.y + name.height, what).toBeCloseTo(notation.origin.y + (staveTop(line) + STAVE_REACH.below * S) * gg.scale, 9);
                expect(inside(name, notation.paper!), what).toBe(true);
                // Clear of the next line's boxes, in the grid.
                if (b + gg.layout.perLine < gg.layout.perPage) expect(name.y + name.height, what).toBeLessThan(boxRectOf(gg, notation, b + gg.layout.perLine).y);
            }
        }
    });

    it('a line runs from its first box\'s left to its last box\'s right', () => {
        const first = columnOf(g, rhythm, 0), last = columnOf(g, rhythm, g.layout.perLine - 1);
        expect(lineSpan(g, rhythm)).toEqual({ from: first.x, to: last.x + last.width });
    });

    it('a label is as wide as its picture, its name and its round end, in both styles; only the rows\' has a most it may be', () => {
        for (const style of LANES_STYLES) {
            const l = lanesGeometry(style, 1280, 720, 4, G).areas[0].label;
            expect(l.icon.cx - l.rect.x, style).toBeCloseTo((PILL.inset + PILL.icon / 2) * 2, 9);
            expect(l.icon.size, style).toBeCloseTo(PILL.icon * 2, 9);
            expect(l.text.x - l.rect.x, style).toBeCloseTo((PILL.inset + PILL.icon + PILL.gap) * 2, 9);
            expect(labelWidth(l, 100, 2), style).toBeCloseTo(l.text.x - l.rect.x + 100 + PILL.end * 2, 9);
            expect(l.text.width, style).toBe(style === 'lanes' ? (LABEL_COLUMN - PILL.inset - PILL.icon - PILL.gap - PILL.end) * 2 : Infinity);
        }
    });
});
