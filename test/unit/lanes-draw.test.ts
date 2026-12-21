// Drawing a lanes frame (src/lanes/draw.ts), on a context that records what is drawn: in every lane the card or box of the
// beat sounding, ringed or lit; the cards either side faded; a tie under two cards that are one note; a bell's length on
// it but not on a rest; a stage's masks over the beats it hides; and nothing left changed on the context.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INK, LANE_HUES, WASH, drawLanes, washOf, wrap, type LanesFrame, type LanesStage, type LanesStave, type Picture } from '../../src/lanes/draw';
import { LANES_STYLES, NOW_COLUMN, RING, cardRect, lanesGeometry, type LaneName, type LanesStyle, type Rect } from '../../src/lanes/layout';
import { paintLitBox } from '../../src/notation/stave-page';
import { drawContentMask } from '../../src/scaffold';
import { REST_CARD, itemAt, type LaneItem, type Lanes } from '../../src/teach/lanes';
import { drawNoteBadge } from '../../src/teach/note-badge';

// The badge and the masks are drawn for real, and watched, so a test can say which were asked for and where.
vi.mock('../../src/teach/note-badge', async (real) => {
    const m = await real<typeof import('../../src/teach/note-badge')>();
    return { ...m, drawNoteBadge: vi.fn(m.drawNoteBadge) };
});
vi.mock('../../src/scaffold', async (real) => {
    const m = await real<typeof import('../../src/scaffold')>();
    return { ...m, drawContentMask: vi.fn(m.drawContentMask) };
});

beforeEach(() => {
    vi.mocked(drawNoteBadge).mockClear();
    vi.mocked(drawContentMask).mockClear();
});

// ---- A context that records ----

interface PathOp { readonly op: string; readonly args: readonly number[] }
interface Call { readonly name: string; readonly args: readonly unknown[]; readonly state: Readonly<Record<string, unknown>>; readonly path: readonly PathOp[] }
const PATH_OPS = new Set(['moveTo', 'lineTo', 'rect', 'roundRect', 'arc', 'ellipse', 'quadraticCurveTo', 'closePath']);
const START: Readonly<Record<string, unknown>> = {
    fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
    font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', lineDash: [],
};

/** A 2D context that records each call with the state it was made in and the path drawn so far; text is 0.55 of its font size a letter. */
function recorder(canvas: unknown = { name: 'frame' }) {
    const calls: Call[] = [];
    let state: Record<string, unknown> = { ...START };
    const stack: Record<string, unknown>[] = [];
    let path: PathOp[] = [];
    let unmatched = 0;
    const fontPx = () => Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 10);
    const ctx = new Proxy({}, {
        get(_, name: string) {
            if (name in state) return state[name];
            if (name === 'canvas') return canvas;
            if (name === 'measureText') return (text: string) => ({ width: text.length * fontPx() * 0.55 });
            return (...args: unknown[]) => {
                if (name === 'save') stack.push({ ...state });
                else if (name === 'restore') {
                    const s = stack.pop();
                    if (s) state = s;
                    else unmatched++;
                } else if (name === 'beginPath') path = [];
                else if (name === 'setLineDash') state.lineDash = [...(args[0] as number[])];
                else if (PATH_OPS.has(name)) path.push({ op: name, args: args as number[] });
                calls.push({ name, args, state: { ...state }, path: [...path] });
            };
        },
        set(_, name: string, value) {
            state[name] = value;
            return true;
        },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, open: () => stack.length, unmatched: () => unmatched, state: () => state };
}

// ---- The tune ----

const item = (card: string, at: number, beats: number, tied = false): LaneItem => ({ card, at, beats, tied });
/** The brief's fixture (G major, 4/4: G4 1, A4 2, F♯4 2, a rest, G4 2), as src/teach/lanes.ts reads it (test/unit/lanes.test.ts). */
const LANES: Lanes = {
    rhythm: [item('ta', 0, 1), item('ta-a', 1, 2), item('ta', 3, 1), item('ta', 4, 1, true), item(REST_CARD, 5, 1), item('ta-a', 6, 2)],
    bells: [item('do', 0, 1), item('re', 1, 2), item('ti', 3, 2), item(REST_CARD, 5, 1), item('do', 6, 2)],
    beats: 8,
};
const BEATS = [-1, 0, 1, 2, 3, 4, 5, 6, 7];

const pic = (name: string, width = 100, height = 100): Picture => ({ image: { name } as unknown as CanvasImageSource, width, height });
const nameOf = (image: unknown): string => (image as { name?: string })?.name ?? '';

/** A line of stave, in page pixels, as a Notation page's line picture is (lineBandOf). */
const LINE = { width: 730, height: 176 };
/** Where beat b's box is in its line: two lines of four boxes. */
const BOX = (b: number): Rect => ({ x: 120 + (b % 4) * 150, y: 50, width: 64, height: 80 });
function stave(over: Partial<LanesStave> = {}, pictures = true): LanesStave {
    return {
        boxOf: (b) => (b >= 0 && b < 8 ? { line: Math.floor(b / 4), rect: BOX(b) } : undefined),
        line: (n) => (n === 0 || n === 1 ? { ...LINE, ...(pictures ? { picture: pic(`line:${n}`, LINE.width * 2, LINE.height * 2) } : {}) } : undefined),
        colours: false,
        ...over,
    };
}

function frame(over: Partial<LanesFrame> = {}): LanesFrame {
    return {
        style: 'lanes', lanes: LANES, beat: 0, background: '#fdf8ee',
        card: (id) => pic(`card:${id}`), icon: (lane) => pic(`icon:${lane}`, 64, 64),
        stave: stave(), about: { title: 'Fixture', time: '4/4', key: 'G major' },
        ...over,
    };
}

function drawn(f: LanesFrame, w = 1280, h = 720) {
    const r = recorder();
    drawLanes(r.ctx, w, h, f);
    return r;
}

// ---- Reading what was drawn ----

const SIZES = [[640, 360], [1280, 720]] as const;
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const within = (x: number, y: number, r: Rect) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
const laneAt = (style: LanesStyle, w: number, h: number, x: number, y: number): LaneName | undefined =>
    lanesGeometry(style, w, h).areas.find((a) => within(x, y, a.rect))?.lane;

/** The cards drawn: which, the lane, the middle and size of its picture, and how opaque. */
function cardsDrawn(calls: readonly Call[], style: LanesStyle, w: number, h: number) {
    return calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:')).map((c) => {
        const [x, y, dw, dh] = c.args.slice(1) as number[];
        return { lane: laneAt(style, w, h, x + dw / 2, y + dh / 2), card: nameOf(c.args[0]).slice(5), cx: x + dw / 2, cy: y + dh / 2, side: dw, alpha: c.state.globalAlpha as number };
    });
}

/** The cards there should be: each slot of each card lane, from the card sounding, as the layout places them. */
function cardsMeant(f: LanesFrame, w: number, h: number) {
    const before = f.beat < 0;
    return lanesGeometry(f.style, w, h).areas.flatMap((a) => {
        if (!a.cards) return [];
        const items = a.lane === 'rhythm' ? f.lanes.rhythm : f.lanes.bells;
        const now = before ? 0 : itemAt(items, f.beat);
        const faded = a.cards.find((s) => s.offset === 1)!.opacity;
        return a.cards.filter((s) => items[now + s.offset]).map((s) => ({
            lane: a.lane, slot: s, item: items[now + s.offset], lit: s.offset === 0 && !before,
            alpha: s.offset === 0 && before ? faded : s.opacity,
        }));
    });
}

/** The rings: a stroke in ink, the ring's width, round a card's white back. */
const ringsDrawn = (calls: readonly Call[], k: number) =>
    calls.filter((c) => c.name === 'stroke' && c.state.strokeStyle === INK && close(c.state.lineWidth as number, RING * k)).map((c) => c.path);

/** The lit box: the yellow multiplied onto the page (paintLitBox). */
const litDrawn = (calls: readonly Call[]) =>
    calls.filter((c) => c.name === 'fill' && c.state.globalCompositeOperation === 'multiply').map((c) => {
        const [x, y, width, height] = c.path[0].args;
        return { x, y, width, height };
    });

/** The stave's lines drawn: which, and where. */
const linesDrawn = (calls: readonly Call[]) =>
    calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('line:')).map((c) => {
        const [x, y, width, height] = c.args.slice(1) as number[];
        return { line: Number(nameOf(c.args[0]).slice(5)), x, y, width, height };
    });

/** The ties: a filled curve. */
const tiesDrawn = (calls: readonly Call[]) => calls.filter((c) => c.name === 'fill' && c.path.some((p) => p.op === 'quadraticCurveTo'));

const texts = (calls: readonly Call[]) => calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string);

// ---- The cards ----

describe('the cards of each lane, beat by beat', () => {
    // The fixture beat by beat, in the rows: the card before, the card now, and the two after (a dash where there is none).
    const RHYTHM = [
        ['-1', '-', 'ta', 'ta-a', 'ta'], ['0', '-', 'ta', 'ta-a', 'ta'], ['1', 'ta', 'ta-a', 'ta', 'ta'], ['2', 'ta', 'ta-a', 'ta', 'ta'],
        ['3', 'ta-a', 'ta', 'ta', REST_CARD], ['4', 'ta', 'ta', REST_CARD, 'ta-a'], ['5', 'ta', REST_CARD, 'ta-a', '-'],
        ['6', REST_CARD, 'ta-a', '-', '-'], ['7', REST_CARD, 'ta-a', '-', '-'],
    ];
    const BELLS = [
        ['-1', '-', 'do', 're', 'ti'], ['0', '-', 'do', 're', 'ti'], ['1', 'do', 're', 'ti', REST_CARD], ['2', 'do', 're', 'ti', REST_CARD],
        ['3', 're', 'ti', REST_CARD, 'do'], ['4', 're', 'ti', REST_CARD, 'do'], ['5', 'ti', REST_CARD, 'do', '-'],
        ['6', REST_CARD, 'do', '-', '-'], ['7', REST_CARD, 'do', '-', '-'],
    ];

    it.each(LANES_STYLES)('%s: are the cards before, now and after the beat sounding, the fixture as the table says', (style) => {
        const [w, h] = [1280, 720];
        const g = lanesGeometry(style, w, h);
        for (const [lane, table] of [['rhythm', RHYTHM], ['pitch', BELLS]] as const) {
            const slots = g.areas.find((a) => a.lane === lane)!.cards!;
            for (const [beat, ...cards] of table) {
                const got = cardsDrawn(drawn(frame({ style, beat: Number(beat) })).calls, style, w, h).filter((c) => c.lane === lane);
                const at = (offset: number) => got.find((c) => close(c.cx, slots.find((s) => s.offset === offset)!.cx))?.card ?? '-';
                const offsets = slots.map((s) => s.offset);
                expect(offsets.map(at), `${lane} at beat ${beat}`).toEqual(offsets.map((o) => cards[o + 1]));
            }
        }
    });

    it.each(LANES_STYLES.flatMap((style) => SIZES.map(([w, h]) => [style, w, h] as const)))('%s at %i x %i: each card is in its place, its size and fade, the card now ringed', (style, w, h) => {
        const k = h / 360;
        for (const beat of BEATS) {
            const f = frame({ style, beat });
            const { calls } = drawn(f, w, h);
            const meant = cardsMeant(f, w, h);
            const got = cardsDrawn(calls, style, w, h);
            const key = (c: { lane?: string; cx: number }) => `${c.lane} ${c.cx.toFixed(6)}`;
            expect(got.map(key).sort(), `beat ${beat}`).toEqual(meant.map((m) => key({ lane: m.lane, cx: m.slot.cx })).sort());
            for (const m of meant) {
                const c = got.find((g) => g.lane === m.lane && close(g.cx, m.slot.cx))!;
                expect([c.card, c.alpha], `beat ${beat}`).toEqual([m.item.card, m.alpha]);
                expect(c.cy).toBeCloseTo(m.slot.cy, 9);
                expect(c.side).toBeCloseTo(m.slot.side, 9);
            }
            // One ring a card lane, round the card now's white back; none before the first beat.
            const lit = meant.filter((m) => m.lit);
            expect(lit).toHaveLength(beat < 0 ? 0 : 2);
            expect(ringsDrawn(calls, k)).toEqual(lit.map((m) => {
                const r = cardRect(m.slot);
                return [{ op: 'roundRect', args: [r.x, r.y, r.width, r.height, m.slot.corner] }];
            }));
        }
    });

    it('draws the farthest cards first, so the card now is over its neighbours', () => {
        const f = frame({ beat: 3 });
        const order = cardsDrawn(drawn(f).calls, 'lanes', 1280, 720).filter((c) => c.lane === 'rhythm');
        const offsetOf = (cx: number) => lanesGeometry('lanes', 1280, 720).areas[0].cards!.find((s) => close(s.cx, cx))!.offset;
        const distances = order.map((c) => Math.abs(offsetOf(c.cx)));
        expect(distances).toEqual([...distances].sort((a, b) => b - a));
        expect(distances.at(-1)).toBe(0);
    });

    it('fits a picture that is not square inside its card, its middle the card\'s, its shape kept', () => {
        const f = frame({ beat: 0, card: (id) => pic(`card:${id}`, 200, 100) });
        const slot = lanesGeometry('lanes', 1280, 720).areas[0].cards!.find((s) => s.offset === 0)!;
        const now = drawn(f).calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]) === 'card:ta').map((c) => c.args.slice(1) as number[])
            .find(([x, , dw]) => close(x + dw / 2, slot.cx))!;
        const [x, y, dw, dh] = now;
        expect(dw).toBeCloseTo(slot.side, 9);
        expect(dh).toBeCloseTo(slot.side / 2, 9);
        expect(x + dw / 2).toBeCloseTo(slot.cx, 9);
        expect(y + dh / 2).toBeCloseTo(slot.cy, 9);
    });

    it('draws a card whose picture has not come as its white back, still ringed', () => {
        const { calls } = drawn(frame({ beat: 1, card: () => undefined }));
        expect(calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:'))).toEqual([]);
        const backs = calls.filter((c) => c.name === 'fill' && c.state.fillStyle === '#ffffff' && c.path.length === 1 && c.path[0].op === 'roundRect');
        for (const m of cardsMeant(frame({ beat: 1 }), 1280, 720)) {
            const r = cardRect(m.slot);
            expect(backs.filter((b) => b.path[0].args.every((v, i) => close(v, [r.x, r.y, r.width, r.height, m.slot.corner][i]))), `${m.lane} ${m.item.card}`).toHaveLength(1);
        }
        expect(ringsDrawn(calls, 2)).toHaveLength(2);
    });

    it('draws a card whose picture has no size as its white back, and every other card as ever', () => {
        // An image of no size draws nothing, and a canvas of no size makes drawImage throw, which would end the frame.
        for (const [width, height] of [[0, 100], [100, 0], [0, 0]]) {
            const f = frame({ beat: 0, card: (id) => (id === 'ta' ? pic('card:ta', width, height) : pic(`card:${id}`)) });
            const { calls } = drawn(f);
            const got = cardsDrawn(calls, 'lanes', 1280, 720);
            expect(got.filter((c) => c.card === 'ta'), `${width}×${height}`).toEqual([]);
            expect(got.map((c) => c.card).sort(), `${width}×${height}`).toEqual(cardsMeant(f, 1280, 720).map((m) => m.item.card).filter((c) => c !== 'ta').sort());
            expect(ringsDrawn(calls, 2)).toHaveLength(2);
        }
    });
});

describe('a bell says how long it is held; a rest does not', () => {
    it.each(LANES_STYLES)('%s: a badge on every bell drawn, with its length, and none on a Shh or in the rhythm lane', (style) => {
        for (const beat of BEATS) {
            const f = frame({ style, beat });
            drawn(f);
            const bells = cardsMeant(f, 1280, 720).filter((m) => m.lane === 'pitch' && m.item.card !== REST_CARD);
            const got = vi.mocked(drawNoteBadge).mock.calls.map(([, beats, x, y, w, hh]) => [beats, x, y, w, hh]);
            expect(got.sort(), `beat ${beat}`).toEqual(bells.map(({ slot: s, item: i }) => {
                const x = s.cx - s.side / 2, y = s.cy - s.side / 2;
                return [i.beats, x + s.side * 0.115, y + s.side * 0.115, s.side * 0.2, s.side * 0.2];
            }).sort());
            vi.mocked(drawNoteBadge).mockClear();
        }
    });

    it('draws no badge where every beat is a rest', () => {
        const rests = Array.from({ length: 4 }, (_, b) => item(REST_CARD, b, 1));
        drawn(frame({ lanes: { rhythm: rests, bells: rests, beats: 4 }, beat: 1 }));
        expect(drawNoteBadge).not.toHaveBeenCalled();
    });
});

describe('a tie joins two cards that are one note', () => {
    // The fixture's F♯ crosses the bar line: ta at beat 3 tied to ta at beat 4.
    it.each([
        // style, beat, ties drawn, how opaque
        ['lanes', 0, []], ['lanes', 1, [0.7 * 0.8]], ['lanes', 3, [0.7]], ['lanes', 4, [1]], ['lanes', 5, []], ['lanes', 6, []],
        ['lanesGrid', 1, []], ['lanesGrid', 3, [0.7]], ['lanesGrid', 4, [1]], ['lanesGrid', 5, []],
    ] as const)('%s at beat %i: %j', (style, beat, alphas) => {
        const { calls } = drawn(frame({ style, beat }));
        const ties = tiesDrawn(calls);
        expect(ties.map((t) => t.state.globalAlpha as number).map((a) => Number(a.toFixed(9)))).toEqual(alphas.map((a) => Number(a.toFixed(9))));
        for (const t of ties) expect(t.state.fillStyle).toBe(INK);
    });

    it('runs from under the first card to under the second, below both', () => {
        const g = lanesGeometry('lanes', 1280, 720);
        const slots = g.areas[0].cards!;
        const [a, b] = [slots.find((s) => s.offset === 0)!, slots.find((s) => s.offset === 1)!];
        const tie = tiesDrawn(drawn(frame({ beat: 3 })).calls)[0];
        const xs = tie.path.flatMap((p) => (p.op === 'moveTo' ? [p.args[0]] : p.op === 'quadraticCurveTo' ? [p.args[2]] : []));
        expect(Math.min(...xs)).toBeGreaterThan(a.cx);
        expect(Math.max(...xs)).toBeLessThan(b.cx);
        const low = Math.max(...tie.path.filter((p) => p.op === 'quadraticCurveTo').map((p) => p.args[1]));
        expect(low).toBeGreaterThan(Math.max(cardRect(a).y + cardRect(a).height, cardRect(b).y + cardRect(b).height));
    });

    it('is not drawn between two cards of different notes', () => {
        const untied = { ...LANES, rhythm: LANES.rhythm.map((i) => ({ ...i, tied: false })) };
        for (const beat of BEATS) expect(tiesDrawn(drawn(frame({ lanes: untied, beat })).calls), `beat ${beat}`).toEqual([]);
    });
});

// ---- The stave ----

describe('the stave', () => {
    it.each(SIZES)('in the rows at %i x %i: slides so the box lit is in the "now" column, at the lane\'s stave height', (w, h) => {
        const g = lanesGeometry('lanes', w, h);
        const st = g.areas[1].stave!, band = g.areas[1].rect;
        const scale = st.height / LINE.height;
        for (const beat of BEATS.filter((b) => b >= 0)) {
            const { calls } = drawn(frame({ beat }), w, h);
            const [lit] = litDrawn(calls);
            expect(litDrawn(calls), `beat ${beat}`).toHaveLength(1);
            expect(lit.x + lit.width / 2).toBeCloseTo(w * NOW_COLUMN, 9);
            expect([lit.width, lit.height]).toEqual([BOX(beat).width * scale, BOX(beat).height * scale]);
            // The lines drawn follow on from each other, at the lane's height, and reach both ends of the lane.
            const lines = linesDrawn(calls);
            const own = lines.find((l) => l.line === Math.floor(beat / 4))!;
            expect(lit.y - own.y).toBeCloseTo(BOX(beat).y * scale, 9);
            expect(lit.x - own.x).toBeCloseTo(BOX(beat).x * scale, 9);
            for (const l of lines) {
                expect([l.width, l.height]).toEqual([LINE.width * scale, LINE.height * scale]);
                expect(l.y + l.height / 2).toBeCloseTo(st.cy, 9);
                expect(l.x).toBeCloseTo(own.x + (l.line - own.line) * LINE.width * scale, 9);
                expect(l.x < band.x + band.width && l.x + l.width > band.x).toBe(true);
            }
            const first = Math.min(...lines.map((l) => l.line)), last = Math.max(...lines.map((l) => l.line));
            expect(lines.map((l) => l.line)).toEqual(Array.from({ length: last - first + 1 }, (_, i) => first + i));
            // A line not drawn would not show: the one before would end at or before the lane's left, the one after start at or past its right.
            if (first > 0) expect(own.x + (first - 1 - own.line) * LINE.width * scale + LINE.width * scale).toBeLessThanOrEqual(band.x + 1e-9);
            if (last < 1) expect(own.x + (last + 1 - own.line) * LINE.width * scale).toBeGreaterThanOrEqual(band.x + band.width - 1e-9);
        }
    });

    it('in the rows: shows the line before as the tune moves on to the next line', () => {
        expect(linesDrawn(drawn(frame({ beat: 4 })).calls).map((l) => l.line)).toEqual([0, 1]);
        expect(linesDrawn(drawn(frame({ beat: 0 })).calls).map((l) => l.line)).toEqual([0]);
    });

    it.each(SIZES)('in the grid at %i x %i: shows the box\'s whole line, in the middle of its square, the box lit inside it', (w, h) => {
        const g = lanesGeometry('lanesGrid', w, h);
        const st = g.areas[1].stave!, cell = g.areas[1].rect;
        const scale = Math.min(st.height / LINE.height, st.maxWidth / LINE.width);
        for (const beat of BEATS.filter((b) => b >= 0)) {
            const { calls } = drawn(frame({ style: 'lanesGrid', beat }), w, h);
            const lines = linesDrawn(calls);
            expect(lines.map((l) => l.line), `beat ${beat}`).toEqual([Math.floor(beat / 4)]);
            const [l] = lines;
            expect(l.width).toBeLessThanOrEqual(st.maxWidth + 1e-9);
            expect([l.width, l.height]).toEqual([LINE.width * scale, LINE.height * scale]);
            expect(l.x + l.width / 2).toBeCloseTo(st.cx, 9);
            expect(l.y + l.height / 2).toBeCloseTo(st.cy, 9);
            const [lit] = litDrawn(calls);
            expect(lit.x - l.x).toBeCloseTo(BOX(beat).x * scale, 9);
            expect(lit.y - l.y).toBeCloseTo(BOX(beat).y * scale, 9);
            expect(within(lit.x, lit.y, cell) && within(lit.x + lit.width, lit.y + lit.height, cell)).toBe(true);
        }
    });

    it.each(LANES_STYLES)('%s: lights no box before the first beat, and waits on the first', (style) => {
        const { calls } = drawn(frame({ style, beat: -1 }));
        expect(litDrawn(calls)).toEqual([]);
        expect(linesDrawn(calls).map((l) => l.line)).toContain(0);
        if (style === 'lanes') {
            // The first box waits in the "now" column, as the card that will be ringed does.
            const scale = lanesGeometry('lanes', 1280, 720).areas[1].stave!.height / LINE.height;
            const own = linesDrawn(calls).find((l) => l.line === 0)!;
            expect(own.x + (BOX(0).x + BOX(0).width / 2) * scale).toBeCloseTo(1280 * NOW_COLUMN, 9);
        }
    });

    it.each([false, true])('lights the box as the sheet does, the notes in colour %s', (colours) => {
        const { calls } = drawn(frame({ beat: 2, stave: stave({ colours }) }));
        const [lit] = litDrawn(calls);
        const scale = lanesGeometry('lanes', 1280, 720).areas[1].stave!.height / LINE.height;
        const sheet = recorder();
        paintLitBox(sheet.ctx, lit, colours, scale);
        const pick = (cs: readonly Call[]) => cs.filter((c) => c.name === 'fill' || c.name === 'stroke').map((c) => ({
            name: c.name, path: c.path, fill: c.state.fillStyle, stroke: c.state.strokeStyle, width: c.state.lineWidth, mode: c.state.globalCompositeOperation,
        }));
        const i = calls.findIndex((c) => c.name === 'fill' && c.state.globalCompositeOperation === 'multiply');
        expect(pick(calls.slice(i, i + 2))).toEqual(pick(sheet.calls));
    });

    it('still lights the box where a line\'s picture is missing', () => {
        const { calls } = drawn(frame({ beat: 2, stave: stave({}, false) }));
        expect(linesDrawn(calls)).toEqual([]);
        expect(litDrawn(calls)).toHaveLength(1);
    });

    it('draws nothing in the stave lane where the beat has no box', () => {
        const { calls } = drawn(frame({ beat: 2, stave: stave({ boxOf: () => undefined }) }));
        expect(linesDrawn(calls)).toEqual([]);
        expect(litDrawn(calls)).toEqual([]);
        expect(cardsDrawn(calls, 'lanes', 1280, 720).length).toBeGreaterThan(0);
    });

    it.each(LANES_STYLES)('%s: draws nothing in the stave lane where the line has no size, not even a lit box', (style) => {
        // A line of no width would leave its box lit over nothing; one of no height has no scale to draw it at.
        for (const size of [{ width: 0, height: LINE.height }, { width: LINE.width, height: 0 }]) {
            const line = (n: number) => (n === 0 || n === 1 ? { ...size, picture: pic(`line:${n}`, LINE.width, LINE.height) } : undefined);
            const { calls } = drawn(frame({ style, beat: 2, stave: stave({ line }) }));
            expect(linesDrawn(calls), `${size.width}×${size.height}`).toEqual([]);
            expect(litDrawn(calls), `${size.width}×${size.height}`).toEqual([]);
            expect(cardsDrawn(calls, style, 1280, 720).length).toBeGreaterThan(0);
        }
    });
});

// ---- A stage of the scaffold ----

describe('a stage hides the beats it hides, in every lane', () => {
    /** The layers the stage was asked for, each a recording context of its own, in the order asked for. */
    let layers: { r: ReturnType<typeof recorder>; width: number; height: number }[] = [];
    beforeEach(() => {
        layers = [];
    });
    /** Every other beat hidden; beat 3 keeps its picture, hiding the word strip. */
    const STAGE: LanesStage = {
        hidden: (b) => b % 2 === 1,
        mode: (b) => (b === 3 ? 'symbol' : 'blank'),
        wordBand: 0.3,
        boxColour: (b) => `box-${b}`,
        cardColour: (id) => `card-${id}`,
        layer: (width, height) => {
            const r = recorder({ name: `layer:${layers.length}` });
            layers.push({ r, width, height });
            return r.ctx;
        },
    };
    const masks = () => vi.mocked(drawContentMask).mock.calls.map(([ctx, colour, x, y, w, h, mode, band, k]) => ({ ctx, colour, x, y, w, h, mode, band, k }));
    /** Where a layer was laid on the frame: the drawImage of its canvas. */
    const laidOf = (calls: readonly Call[], layer: (typeof layers)[number]) => calls.filter((c) => c.name === 'drawImage' && c.args[0] === layer.r.ctx.canvas);

    it.each(LANES_STYLES)('%s: masks each hidden box on the lines drawn, where the box would be lit, under the lit box', (style) => {
        for (const beat of BEATS.filter((b) => b >= 0)) {
            vi.mocked(drawContentMask).mockClear();
            const { calls, ctx } = drawn(frame({ style, beat, stage: STAGE }));
            const lines = linesDrawn(calls);
            const own = lines.find((l) => l.line === Math.floor(beat / 4))!;
            const scale = own.width / LINE.width;
            const meant = Array.from({ length: 8 }, (_, b) => b).filter((b) => STAGE.hidden(b) && lines.some((l) => l.line === Math.floor(b / 4))).map((b) => {
                const l = lines.find((x) => x.line === Math.floor(b / 4))!;
                return { colour: `box-${b}`, x: l.x + BOX(b).x * scale, y: l.y + BOX(b).y * scale, w: BOX(b).width * scale, h: BOX(b).height * scale, mode: STAGE.mode(b), band: 0.3, k: 2 };
            });
            const got = masks().filter((m) => String(m.colour).startsWith('box-'));
            expect(got.map((m) => m.colour), `beat ${beat}`).toEqual(meant.map((m) => m.colour));
            got.forEach((m, i) => {
                // A box is not faded, so it is masked on the frame itself.
                expect(m.ctx).toBe(ctx);
                for (const p of ['x', 'y', 'w', 'h'] as const) expect(m[p]).toBeCloseTo(meant[i][p], 9);
                expect([m.mode, m.band, m.k]).toEqual([meant[i].mode, 0.3, 2]);
            });
            // The lit box is drawn over the masks, so a hidden beat's box is still seen to be the one now.
            const maskFills = calls.flatMap((c, i) => (c.name === 'fill' && String(c.state.fillStyle).startsWith('box-') ? [i] : []));
            const lit = calls.findIndex((c) => c.name === 'fill' && c.state.globalCompositeOperation === 'multiply');
            expect(maskFills).toHaveLength(meant.length);
            for (const i of maskFills) expect(lit).toBeGreaterThan(i);
        }
    });

    it.each(LANES_STYLES)('%s: masks each card that starts on a hidden beat, over its picture, in its own colour', (style) => {
        for (const beat of BEATS) {
            vi.mocked(drawContentMask).mockClear();
            layers = [];
            const f = frame({ style, beat, stage: STAGE });
            const { calls } = drawn(f);
            const meant = cardsMeant(f, 1280, 720).filter((m) => STAGE.hidden(m.item.at)).map(({ slot: s, item: i }) => (
                { colour: `card-${i.card}`, x: s.cx - s.side / 2, y: s.cy - s.side / 2, w: s.side, h: s.side, mode: STAGE.mode(i.at), band: 0.3, k: 2 }
            ));
            // Each card's mask is on its layer, which is laid on the frame from its top-left: so on the frame, it is there.
            const got = masks().filter((m) => String(m.colour).startsWith('card-')).map(({ ctx, ...m }) => {
                const layer = layers.find((l) => l.r.ctx === ctx)!;
                const [dx, dy] = laidOf(calls, layer)[0].args.slice(5) as number[];
                return { ...m, x: dx + m.x, y: dy + m.y };
            });
            const key = (m: { colour: unknown; x: number; y: number }) => `${m.colour} ${m.x.toFixed(6)} ${m.y.toFixed(6)}`;
            expect(got.map(key).sort(), `beat ${beat}`).toEqual(meant.map(key).sort());
            for (const m of got) {
                const want = meant.find((x) => key(x) === key(m))!;
                for (const p of ['x', 'y', 'w', 'h'] as const) expect(m[p]).toBeCloseTo(want[p], 9);
                expect([m.colour, m.mode, m.band, m.k]).toEqual([want.colour, want.mode, want.band, want.k]);
            }
        }
    });

    it.each(LANES_STYLES)('%s: puts a hidden card together on a layer of its own, then lays it on the frame at the card\'s fade, so its mask hides all the picture it covers', (style) => {
        for (const beat of BEATS) {
            layers = [];
            const f = frame({ style, beat, stage: STAGE });
            const { calls } = drawn(f);
            const all = cardsMeant(f, 1280, 720);
            const hidden = all.filter((m) => STAGE.hidden(m.item.at));
            expect(layers, `beat ${beat}: one layer for each hidden card`).toHaveLength(hidden.length);
            // Only the cards shown are drawn on the frame itself.
            expect(cardsDrawn(calls, style, 1280, 720).map((c) => c.card).sort(), `beat ${beat}`)
                .toEqual(all.filter((m) => !STAGE.hidden(m.item.at)).map((m) => m.item.card).sort());
            for (const layer of layers) {
                const lc = layer.r.calls;
                const at = (name: string, test: (c: Call) => boolean = () => true) => lc.findIndex((c) => c.name === name && test(c));
                const reset = at('setTransform', (c) => c.args.join() === '1,0,0,1,0,0');
                const clear = at('clearRect');
                const picture = at('drawImage');
                const mask = at('fill', (c) => String(c.state.fillStyle).startsWith('card-'));
                // On a clean layer, as a frame is: then the picture, then the mask over it, neither faded.
                expect(reset, `beat ${beat}`).toBeGreaterThanOrEqual(0);
                expect([reset < clear, clear < picture, picture < mask]).toEqual([true, true, true]);
                expect(lc[clear].args).toEqual([0, 0, layer.width, layer.height]);
                for (const i of [picture, mask]) expect([lc[i].state.globalAlpha, lc[i].state.globalCompositeOperation]).toEqual([1, 'source-over']);
                // Laid on the frame once, pixel for pixel on whole pixels, at the fade of the card it is.
                const laid = laidOf(calls, layer);
                expect(laid).toHaveLength(1);
                const [sx, sy, sw, sh, dx, dy, dw, dh] = laid[0].args.slice(1) as number[];
                expect([sx, sy, sw, sh, dw, dh]).toEqual([0, 0, layer.width, layer.height, layer.width, layer.height]);
                expect([Number.isInteger(dx), Number.isInteger(dy)]).toEqual([true, true]);
                const [px, py, pw, ph] = lc[picture].args.slice(1) as number[];
                const m = hidden.find((h) => nameOf(lc[picture].args[0]) === `card:${h.item.card}` && close(dx + px + pw / 2, h.slot.cx) && close(dy + py + ph / 2, h.slot.cy))!;
                expect(m, `beat ${beat}: the picture on the layer is a hidden card's, where that card is`).toBeDefined();
                expect(laid[0].state.globalAlpha).toBe(m.alpha);
                // The layer holds all of the card's square, and less than a pixel more each way.
                const x = m.slot.cx - m.slot.side / 2, y = m.slot.cy - m.slot.side / 2;
                expect([dx <= x, dy <= y, dx + layer.width >= x + m.slot.side, dy + layer.height >= y + m.slot.side]).toEqual([true, true, true, true]);
                expect([layer.width - m.slot.side < 2, layer.height - m.slot.side < 2]).toEqual([true, true]);
                // And is left as it was found.
                expect([layer.r.open(), layer.r.unmatched()]).toEqual([0, 0]);
                expect(layer.r.state()).toEqual(START);
            }
        }
    });

    it('draws on a layer handed in faded, multiplied and moved as on a clean one, and hands it back as it came', () => {
        // The host's layer is a canvas kept between frames; whatever state it comes in, the card is put together unfaded.
        const handed = { globalAlpha: 0.3, globalCompositeOperation: 'multiply' };
        const stage: LanesStage = {
            ...STAGE,
            layer: (width, height) => {
                const r = recorder({ name: `layer:${layers.length}` });
                Object.assign(r.ctx, handed);
                r.ctx.setTransform(2, 0, 0, 2, 7, 7);
                layers.push({ r, width, height });
                return r.ctx;
            },
        };
        drawn(frame({ beat: 1, stage }));
        expect(layers.length).toBeGreaterThan(0);
        for (const layer of layers) {
            const lc = layer.r.calls;
            const reset = lc.findIndex((c) => c.name === 'setTransform' && c.args.join() === '1,0,0,1,0,0');
            const drawing = lc.filter((c) => c.name === 'drawImage' || c.name === 'fill' || c.name === 'clearRect');
            expect(drawing.length).toBeGreaterThan(0);
            expect(reset).toBeGreaterThan(0);
            expect(lc.indexOf(drawing[0])).toBeGreaterThan(reset);
            for (const c of drawing) expect([c.name, c.state.globalAlpha, c.state.globalCompositeOperation]).toEqual([c.name, 1, 'source-over']);
            expect([layer.r.open(), layer.r.unmatched()]).toEqual([0, 0]);
            expect(layer.r.state()).toEqual({ ...START, ...handed });
        }
    });

    it('without a layer, a hidden card is masked on the frame itself, at its fade', () => {
        vi.mocked(drawContentMask).mockClear();
        const f = frame({ beat: 0, stage: { ...STAGE, layer: () => null } });
        const { calls, ctx } = drawn(f);
        const hidden = cardsMeant(f, 1280, 720).filter((m) => STAGE.hidden(m.item.at));
        expect(hidden.length).toBeGreaterThan(0);
        const cardMasks = masks().filter((m) => String(m.colour).startsWith('card-'));
        expect(cardMasks).toHaveLength(hidden.length);
        expect(cardMasks.every((m) => m.ctx === ctx)).toBe(true);
        expect(cardsDrawn(calls, 'lanes', 1280, 720)).toHaveLength(cardsMeant(f, 1280, 720).length);
    });

    it('masks nothing without a stage', () => {
        for (const style of LANES_STYLES) for (const beat of BEATS) drawn(frame({ style, beat }));
        expect(drawContentMask).not.toHaveBeenCalled();
    });

    it('masks nothing, and asks for no layer, at a stage that hides no beat', () => {
        drawn(frame({ beat: 3, stage: { ...STAGE, hidden: () => false } }));
        expect(drawContentMask).not.toHaveBeenCalled();
        expect(layers).toEqual([]);
    });
});

// ---- Labels, the about square, the colours ----

describe('the labels, the about square and the colours', () => {
    it.each(LANES_STYLES)('%s: names each lane once, with its section\'s picture', (style) => {
        const { calls } = drawn(frame({ style }));
        for (const name of ['Rhythm', 'Notation', 'Pitch']) expect(texts(calls).filter((t) => t === name)).toHaveLength(1);
        expect(calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('icon:')).map((c) => nameOf(c.args[0])).sort())
            .toEqual(['icon:notation', 'icon:pitch', 'icon:rhythm']);
        const none = drawn(frame({ style, icon: () => undefined })).calls;
        expect(none.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('icon:'))).toEqual([]);
        expect(texts(none).filter((t) => ['Rhythm', 'Notation', 'Pitch'].includes(t))).toHaveLength(3);
    });

    it('in the grid, the fourth square names the tune, its time and its key; the rows have no such square', () => {
        expect(texts(drawn(frame({ style: 'lanesGrid' })).calls)).toEqual(expect.arrayContaining(['Fixture', '4/4  ·  G major']));
        const rows = texts(drawn(frame({ style: 'lanes' })).calls);
        expect(rows.filter((t) => !['Rhythm', 'Notation', 'Pitch'].includes(t))).toEqual([]);
    });

    it('in the grid, a long title takes two lines inside its square, cut short with an ellipsis; no title is "My tune"', () => {
        const [w, h] = [1280, 720];
        const about = lanesGeometry('lanesGrid', w, h).about!;
        const title = 'The grand old Duke of York, he had ten thousand men, he marched them up to the top of the hill';
        const { calls } = drawn(frame({ style: 'lanesGrid', about: { title, time: '4/4', key: 'G major' } }), w, h);
        const lines = calls.filter((c) => c.name === 'fillText' && String(c.state.font).startsWith('700 44px'));
        expect(lines).toHaveLength(2);
        expect(String(lines[1].args[0]).endsWith('…')).toBe(true);
        for (const l of lines) {
            const width = String(l.args[0]).length * 44 * 0.55;
            expect(width).toBeLessThanOrEqual(about.width - 64);
            expect(l.args[1]).toBe(about.x + about.width / 2);
            expect(within(l.args[1] as number, l.args[2] as number, about)).toBe(true);
        }
        expect(texts(drawn(frame({ style: 'lanesGrid', about: { title: '   ', time: '3/4', key: 'F major' } })).calls))
            .toEqual(expect.arrayContaining(['My tune', '3/4  ·  F major']));
    });

    it.each(LANES_STYLES)('%s: fills the frame with the background, each lane a little of its own colour', (style) => {
        const [w, h] = [1280, 720];
        const g = lanesGeometry(style, w, h);
        const fills = drawn(frame({ style, background: '#fdf8ee' }), w, h).calls.filter((c) => c.name === 'fillRect');
        expect(fills[0].args).toEqual([0, 0, w, h]);
        expect(fills[0].state.fillStyle).toBe('#fdf8ee');
        const washes = [...g.areas.map((a) => ({ r: a.rect, hue: LANE_HUES[a.lane] })), ...(g.about ? [{ r: g.about, hue: LANE_HUES.about }] : [])];
        expect(fills.slice(1).map((c) => [c.args, c.state.fillStyle])).toEqual(washes.map(({ r, hue }) => [[r.x, r.y, r.width, r.height], washOf('#fdf8ee', hue)]));
    });

    it.each(LANES_STYLES)('%s: draws each line between the lanes dashed, end to end, over everything in the lanes', (style) => {
        for (const [w, h] of SIZES) {
            const { calls } = drawn(frame({ style, beat: 2 }), w, h);
            const dashed = calls.flatMap((c, i) => (c.name === 'stroke' && (c.state.lineDash as number[]).length > 0 ? [{ c, i }] : []));
            const meant = lanesGeometry(style, w, h).dividers;
            expect(dashed.map(({ c }) => c.path), `${w}×${h}`).toEqual(meant.map((d) => [{ op: 'moveTo', args: [d.x0, d.y0] }, { op: 'lineTo', args: [d.x1, d.y1] }]));
            const lastInALane = calls.reduce((last, c, i) => (c.name === 'drawImage' || c.name === 'fillText' ? i : last), -1);
            for (const { i } of dashed) expect(i).toBeGreaterThan(lastInALane);
        }
    });

    it('gives each lane a colour of its own', () => {
        expect(new Set(Object.values(LANE_HUES)).size).toBe(4);
    });

    it.each(LANES_STYLES)('%s: leaves the context as it found it, every save restored', (style) => {
        for (const beat of BEATS) {
            const r = drawn(frame({ style, beat, stage: { hidden: () => true, mode: () => 'blank', wordBand: 0.3, boxColour: () => '#eee', cardColour: () => '#eee', layer: () => null } }));
            expect([r.open(), r.unmatched()], `beat ${beat}`).toEqual([0, 0]);
            expect(r.state()).toEqual(START);
        }
    });
});

describe('washOf', () => {
    it('mixes a little of a colour into the background', () => {
        expect(washOf('#ffffff', '#000000')).toBe('rgb(230, 230, 230)');
        expect(WASH).toBe(0.1);
        expect(washOf('#FFF', '#000', 0.5)).toBe('rgb(128, 128, 128)');
        expect(washOf('#102030', '#102030')).toBe('rgb(16, 32, 48)');
        expect(washOf('#102030', '#ffffff', 0)).toBe('rgb(16, 32, 48)');
        expect(washOf('#102030', '#ffffff', 1)).toBe('rgb(255, 255, 255)');
    });

    it('reads a background it cannot read as white', () => {
        expect(washOf('tomato', '#000000')).toBe(washOf('#ffffff', '#000000'));
        expect(washOf(' #ffffff ', '#000000')).toBe('rgb(230, 230, 230)');
    });
});

describe('wrap', () => {
    const tenEach = { measureText: (t: string) => ({ width: t.length * 10 }) as TextMetrics };
    it('puts as many words on a line as fit', () => {
        expect(wrap(tenEach, 'one two three', 70, 2)).toEqual(['one two', 'three']);
        expect(wrap(tenEach, '  one   two ', 70, 2)).toEqual(['one two']);
        expect(wrap(tenEach, '', 70, 2)).toEqual([]);
    });

    it('cuts the last line short with an ellipsis where the words do not all fit', () => {
        expect(wrap(tenEach, 'one two three four five', 70, 2)).toEqual(['one two', 'three…']);
        expect(wrap(tenEach, 'one two three four five', 70, 1)).toEqual(['one…']);
    });

    it('cuts a word wider than the line', () => {
        expect(wrap(tenEach, 'Supercalifragilistic', 70, 2)).toEqual(['Superc…']);
        for (const l of wrap(tenEach, 'Supercalifragilistic expialidocious', 70, 2)) expect(l.length * 10).toBeLessThanOrEqual(70);
    });
});
