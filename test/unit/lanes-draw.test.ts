// Drawing a lanes frame (src/lanes/draw.ts) from tunes written on the stave, on a context that records what is drawn:
// every card in the column of its own beat, under or over the box the stave draws for that beat; the beat now lit in its
// column in every lane; the card sounding ringed and those sung faded; a held card's length; a tie under the cards that
// are one note; a bell's length on it but not on a rest; the page of whole bars the beat is on; a stage's masks; and
// nothing left changed on the context.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    INK, LANE_HUES, WASH, drawLanes, laneScene, placedOn, shownPage, washOf, wrap, type LanesFrame, type LanesStage, type Picture, type Placed,
} from '../../src/lanes/draw';
import {
    CARD, LABEL_COLUMN, LANES_STYLES, LANE_NAMES, LIT_PAD, PAST_OPACITY, RING, STAVE_REACH, TIE_ROOM, barLinesIn, labelWidth, lanesGeometry, lineSpan,
    type LaneArea, type LaneName, type LanesGeometry, type LanesStyle, type Rect,
} from '../../src/lanes/layout';
import { parsePitch } from '../../src/music/pitch';
import { NEW_TUNE, STAVE_KEYS, STAVE_PAGE, boxLeft, keyOfTune, tuneOf, write, type StaveTune } from '../../src/notation/stave-board';
import { HOLD, paintLitBox, paintScene, staveScene, type Scene } from '../../src/notation/stave-page';
import { drawContentMask } from '../../src/scaffold';
import { REST_CARD, lanesOf, type LaneItem } from '../../src/teach/lanes';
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
// The stave's own drawing is Notation's, tested with it (test/unit/stave-page.test.ts), and its shapes are Path2D, which
// node has not got: here the scene it is asked to draw is recorded on the context, in its place among the other calls.
vi.mock('../../src/notation/stave-page', async (real) => {
    const m = await real<typeof import('../../src/notation/stave-page')>();
    return { ...m, paintScene: vi.fn((ctx: unknown, scene: unknown) => (ctx as { paintScene: (s: unknown) => void }).paintScene(scene)) };
});

beforeEach(() => {
    vi.mocked(drawNoteBadge).mockClear();
    vi.mocked(drawContentMask).mockClear();
    vi.mocked(paintScene).mockClear();
});

// ---- A context that records ----

interface PathOp { readonly op: string; readonly args: readonly number[] }
interface Call { readonly name: string; readonly args: readonly unknown[]; readonly state: Readonly<Record<string, unknown>>; readonly path: readonly PathOp[] }
const PATH_OPS = new Set(['moveTo', 'lineTo', 'rect', 'roundRect', 'arc', 'ellipse', 'quadraticCurveTo', 'closePath']);
const START: Readonly<Record<string, unknown>> = {
    fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
    font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', lineDash: [],
};

/** How far a word's letters stand above the context's baseline, as a share of its font size, as the recorder measures them. */
const ASCENT: Readonly<Record<string, number>> = { alphabetic: 0.7, middle: 0.35, top: 0 };

/**
 * A 2D context that records each call with the state it was made in and the path drawn so far, starting from START and
 * `from`; text is `letter` of its font size a letter, and its letters stand ASCENT of it above the baseline the context has.
 */
function recorder(canvas: unknown = { name: 'frame' }, from: Readonly<Record<string, unknown>> = {}, letter = 0.55) {
    const calls: Call[] = [];
    let state: Record<string, unknown> = { ...START, ...from };
    const stack: Record<string, unknown>[] = [];
    let path: PathOp[] = [];
    let unmatched = 0;
    const fontPx = () => Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 10);
    const ctx = new Proxy({}, {
        get(_, name: string) {
            if (name in state) return state[name];
            if (name === 'canvas') return canvas;
            if (name === 'measureText') return (text: string) => ({ width: text.length * fontPx() * letter, actualBoundingBoxAscent: fontPx() * ASCENT[String(state.textBaseline)] });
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

// ---- The tunes ----

/** The brief's release fixture (G major, 4/4: G4 1, A4 2, F♯4 2, a rest, G4 2), as a board's music keeps it (test/unit/lanes.test.ts). */
const FIXTURE: StaveTune = tuneOf(parsePitch({
    version: 1, id: 'fixture', title: 'Fixture', tempo: 80, beatsPerBar: 4, countIn: 4, tonic: 55,
    events: [
        { id: 'a', degree: 1, octave: 1, beats: 1 },
        { id: 'b', degree: 2, octave: 1, beats: 2 },
        { id: 'c', degree: 7, octave: 0, beats: 2 },
        { id: 'd', degree: null, octave: 0, beats: 1 },
        { id: 'e', degree: 1, octave: 1, beats: 2 },
    ],
}))!;

const tonicOf = (name: string): number => STAVE_KEYS.find((k) => k.name === name)!.tonic;
/** A tune from [step, beats] pairs (null for a rest), written box after box, as the stave editor writes it. */
function tuneFrom(pairs: readonly (readonly [number | null, number])[], over: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of pairs) {
        t = write(t, at, step, beats);
        at += step === null ? 1 : beats;
    }
    return t;
}

const TUNES: Readonly<Record<string, StaveTune>> = {
    fixture: FIXTURE,
    /** 3/4 in F: a dotted minim filling bar 2 (said ta-a tied to ta), a rest, a minim: three bars, a page and a bar in the rows. */
    waltz: tuneFrom([[1, 1], [2, 2], [3, 3], [null, 1], [1, 2]], { time: 3, tonic: tonicOf('F') }),
    /** 2/4 in D: three bars, one page, its second line in the grid half a line long. */
    march: tuneFrom([[0, 1], [1, 1], [2, 2], [3, 1], [null, 1]], { time: 2, tonic: tonicOf('D') }),
    /** Four bars of 4/4 in C, a minim held over the end of the first page (beats 7 and 8). */
    long: tuneFrom([[0, 1], [1, 1], [2, 1], [3, 1], [2, 1], [1, 1], [0, 1], [-2, 2], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 2]]),
};

/** Every beat of a tune: before the first, each one, and one after the end. */
const beatsOf = (tune: StaveTune): number[] => Array.from({ length: lanesOf(tune).beats + 2 }, (_, i) => i - 1);

const pic = (name: string, width = 100, height = 100): Picture => ({ image: { name } as unknown as CanvasImageSource, width, height });
const nameOf = (image: unknown): string => (image as { name?: string })?.name ?? '';

function frame(over: Partial<LanesFrame> = {}): LanesFrame {
    const tune = over.tune ?? FIXTURE;
    return {
        style: 'lanes', tune, lanes: lanesOf(tune), beat: 0, background: '#fdf8ee',
        card: (id) => pic(`card:${id}`), icon: (lane) => pic(`icon:${lane}`, 64, 64),
        about: { title: 'Fixture', time: '4/4', key: 'G major' },
        ...over,
    };
}

const geo = (f: LanesFrame, w = 1280, h = 720): LanesGeometry => lanesGeometry(f.style, w, h, f.tune.time, keyOfTune(f.tune));
const areaOf = (g: LanesGeometry, lane: LaneName): LaneArea => g.areas.find((a) => a.lane === lane)!;

function drawn(f: LanesFrame, w = 1280, h = 720) {
    const r = recorder();
    drawLanes(r.ctx, w, h, f);
    return r;
}

const SIZES = [[640, 360], [1280, 720]] as const;
const CASES = LANES_STYLES.flatMap((style) => Object.keys(TUNES).flatMap((tune) => SIZES.map(([w, h]) => [style, tune, w, h] as const)));

// ---- Reading what was drawn ----

const close = (a: number, b: number, by = 1e-6) => Math.abs(a - b) < by;
/** The font size a call was made at. */
const fontPx = (c: Call): number => Number(/([\d.]+)px/.exec(String(c.state.font))![1]);
const within = (x: number, y: number, r: Rect) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
/** The picture inside a card's white edge: 6% of the card in from each side. */
const INSET = 0.06;

/** The stave drawn: the scene it was asked to draw, and where its page's (0, 0) is in the frame and at what scale. */
function staveDrawn(calls: readonly Call[]) {
    const at = calls.findIndex((c) => c.name === 'paintScene');
    if (at < 0) return undefined;
    const before = calls.slice(0, at).reverse();
    const t = before.find((c) => c.name === 'translate')!, s = before.find((c) => c.name === 'scale')!;
    return { scene: calls[at].args[0] as Scene, x: t.args[0] as number, y: t.args[1] as number, scale: s.args[0] as number, at };
}
type Stave = NonNullable<ReturnType<typeof staveDrawn>>;

/** Beat `index`'s box as the stave draws it, in the frame. */
function boxDrawn(st: Stave, index: number): Rect {
    const b = st.scene.boxes.find((x) => x.index === index)!.rect;
    return { x: st.x + b.x * st.scale, y: st.y + b.y * st.scale, width: b.width * st.scale, height: b.height * st.scale };
}

/** The cards drawn on the frame: which, the lane its middle is in, its picture's middle and size, and how opaque. */
function cardsDrawn(calls: readonly Call[], g: LanesGeometry) {
    return calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:')).map((c) => {
        const [x, y, dw, dh] = c.args.slice(1) as number[];
        const cx = x + dw / 2, cy = y + dh / 2;
        return { lane: g.areas.find((a) => within(cx, cy, a.rect))?.lane, card: nameOf(c.args[0]).slice(5), cx, cy, side: dw, alpha: c.state.globalAlpha as number };
    });
}

interface Meant { readonly area: LaneArea; readonly p: Placed; readonly now: boolean; readonly alpha: number }

/** The cards a frame should show: each card of each card lane on the beat's page, sounding, sung or to come. */
function cardsMeant(f: LanesFrame, g: LanesGeometry): Meant[] {
    const page = shownPage(g, f.beat, f.lanes.beats);
    const beat = f.beat < 0 ? -1 : Math.min(f.beat, f.lanes.beats - 1);
    return g.areas.filter((a) => a.cards).flatMap((a) =>
        placedOn(a.lane === 'rhythm' ? f.lanes.rhythm : f.lanes.bells, g.layout.perLine, g.layout.perPage, page).map((p) => ({
            area: a, p,
            now: beat >= 0 && p.from <= beat && beat < p.from + p.beats,
            alpha: beat >= 0 && p.from + p.beats <= beat ? PAST_OPACITY : 1,
        })));
}

/**
 * Where a card should be, from the box the stave draws for its beat: across, as far into its lane as the box is into the
 * stave's; down, in the middle of its band in the rows, and level with the box's middle in the grid. The rhythm lane's
 * cards are a little higher, for a tie under them.
 */
function cardRect(m: Meant, st: Stave, g: LanesGeometry, notation: LaneArea): Rect {
    const box = boxDrawn(st, m.p.from), a = m.area, side = a.cards!.side;
    const cx = a.rect.x + (box.x + box.width / 2 - notation.rect.x);
    const lift = a.lane === 'rhythm' ? (TIE_ROOM * g.k) / 2 : 0;
    const cy = (g.style === 'lanes' ? a.rect.y + a.rect.height / 2 : a.rect.y + (box.y + box.height / 2 - notation.rect.y)) - lift;
    return { x: cx - side / 2, y: cy - side / 2, width: side, height: side };
}

/** The rings: a stroke in ink, the ring's width, round a card's white back. */
const ringsDrawn = (calls: readonly Call[], k: number) =>
    calls.filter((c) => c.name === 'stroke' && c.state.strokeStyle === INK && close(c.state.lineWidth as number, RING * k) && c.path.length === 1 && c.path[0].op === 'roundRect')
        .map((c) => c.path[0].args);

/** The lit boxes: the yellow multiplied onto what is under it (paintLitBox), in the order drawn. */
const litDrawn = (calls: readonly Call[]) =>
    calls.flatMap((c, i) => (c.name === 'fill' && c.state.globalCompositeOperation === 'multiply' ? [{ i, rect: rectOf(c.path[0].args), radius: c.path[0].args[4] }] : []));
const rectOf = (a: readonly number[]): Rect => ({ x: a[0], y: a[1], width: a[2], height: a[3] });

/** A held card's length: an ink bar 9k high. */
const holdsDrawn = (calls: readonly Call[], k: number) =>
    calls.filter((c) => c.name === 'fill' && c.state.fillStyle === INK && c.path.length === 1 && c.path[0].op === 'roundRect' && close(c.path[0].args[3], 9 * k))
        .map((c) => ({ rect: rectOf(c.path[0].args), radius: c.path[0].args[4], alpha: c.state.globalAlpha as number }));

/** The ties: an ink curve, from its start along its two sides and back. */
const tiesDrawn = (calls: readonly Call[]) =>
    calls.filter((c) => c.name === 'fill' && c.state.fillStyle === INK && c.path.some((p) => p.op === 'quadraticCurveTo')).map((c) => ({
        x0: c.path[0].args[0], x1: c.path[1].args[2], y: c.path[0].args[1], low: c.path[1].args[1], alpha: c.state.globalAlpha as number, path: c.path,
    }));

/** The faint bar lines of the card lanes: ink strokes at 0.22. */
const barsDrawn = (calls: readonly Call[]) =>
    calls.filter((c) => c.name === 'stroke' && c.state.strokeStyle === INK && c.state.globalAlpha === 0.22).map((c) => c.path);

const texts = (calls: readonly Call[]) => calls.filter((c) => c.name === 'fillText').map((c) => c.args[0] as string);

/** Two lists of rectangles equal, each side within 1e-6. */
function expectRects(got: readonly Rect[], want: readonly Rect[], what: string) {
    expect(got.length, what).toBe(want.length);
    got.forEach((r, i) => {
        for (const p of ['x', 'y', 'width', 'height'] as const) expect(close(r[p], want[i][p]), `${what}: ${i} ${p} ${r[p]} against ${want[i][p]}`).toBe(true);
    });
}

/** A lane's cards as [card, from, beats] rows, so a failure shows the whole lane. */
const shown = (placed: readonly Placed[]) => placed.map((p) => [p.item.card, p.from, p.beats]);

// ---- Each card on its own beat ----

describe('every card sits in the column of its own beat, under or over the box the stave draws for it', () => {
    it.each(CASES)('%s, %s at %i x %i', (style, name, w, h) => {
        const tune = TUNES[name];
        for (const beat of beatsOf(tune)) {
            const f = frame({ style, tune, beat });
            const g = geo(f, w, h);
            const { calls } = drawn(f, w, h);
            const st = staveDrawn(calls)!;
            const notation = areaOf(g, 'notation');
            const meant = cardsMeant(f, g).map((m) => {
                const r = cardRect(m, st, g, notation);
                return { lane: m.area.lane, card: m.p.item.card, cx: r.x + r.width / 2, cy: r.y + r.height / 2, side: r.width * (1 - 2 * INSET), alpha: m.alpha };
            });
            const got = cardsDrawn(calls, g);
            const order = <T extends { lane?: string; cx: number }>(xs: T[]) => [...xs].sort((a, b) => `${a.lane}`.localeCompare(`${b.lane}`) || a.cx - b.cx);
            const [mo, go] = [order(meant), order(got)];
            expect(go.map((c) => [c.lane, c.card]), `beat ${beat}`).toEqual(mo.map((c) => [c.lane, c.card]));
            go.forEach((c, i) => {
                for (const p of ['cx', 'cy', 'side'] as const) expect(close(c[p], mo[i][p]), `beat ${beat}, ${c.lane} ${c.card}: ${p} ${c[p]} against ${mo[i][p]}`).toBe(true);
                expect(c.alpha, `beat ${beat}, ${c.lane} ${c.card}`).toBe(mo[i].alpha);
            });
        }
    });

    it('in the rows, a card\'s middle is straight over or under its box\'s middle across the frame', () => {
        // The owner's correction: the cards were spaced by their own width and the stave by its beats, so only the beat now
        // lined up. Now every beat's card is in its box's column, whatever beat is sounding.
        for (const beat of [0, 4, 7]) {
            const f = frame({ beat });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            for (const m of cardsMeant(f, g)) {
                const box = boxDrawn(st, m.p.from);
                const card = cardsDrawn(calls, g).find((c) => c.lane === m.area.lane && within(c.cx, c.cy, { ...box, y: m.area.rect.y, height: m.area.rect.height }));
                expect(card?.card, `beat ${beat}, ${m.area.lane} at ${m.p.from}`).toBe(m.p.item.card);
                expect(card!.cx).toBeCloseTo(box.x + box.width / 2, 9);
            }
        }
    });

    it.each(LANES_STYLES)('%s: shows the fixture\'s cards as its notes are, page by page', (style) => {
        const f = frame({ style });
        const g = geo(f);
        const lane = (l: LaneName) => cardsMeant(f, g).filter((m) => m.area.lane === l).map((m) => m.p);
        // The rhythm: ta, ta-a, ta tied over the bar line to ta, Shh, ta-a.
        expect(shown(lane('rhythm'))).toEqual([['ta', 0, 1], ['ta-a', 1, 2], ['ta', 3, 1], ['ta', 4, 1], [REST_CARD, 5, 1], ['ta-a', 6, 2]]);
        // The bells: do, re, ti, Shh, do; ti held over the bar line, which is a line's end in the grid, where it is drawn
        // again at the next line's start, as the stave writes a note held over a line's end.
        expect(shown(lane('pitch'))).toEqual(style === 'lanes'
            ? [['do', 0, 1], ['re', 1, 2], ['ti', 3, 2], [REST_CARD, 5, 1], ['do', 6, 2]]
            : [['do', 0, 1], ['re', 1, 2], ['ti', 3, 1], ['ti', 4, 1], [REST_CARD, 5, 1], ['do', 6, 2]]);
        expect(cardsDrawn(drawn(f).calls, g)).toHaveLength(style === 'lanes' ? 11 : 12);
    });

    it('fits a picture that is not square inside its card, its middle the card\'s, its shape kept', () => {
        const f = frame({ beat: 0, card: (id) => pic(`card:${id}`, 200, 100) });
        const g = geo(f);
        const { calls } = drawn(f);
        const st = staveDrawn(calls)!;
        const m = cardsMeant(f, g)[0];
        const r = cardRect(m, st, g, areaOf(g, 'notation'));
        const side = r.width * (1 - 2 * INSET);
        const [x, y, dw, dh] = calls.find((c) => c.name === 'drawImage' && nameOf(c.args[0]) === 'card:ta')!.args.slice(1) as number[];
        expect([dw, dh].map((v) => Number(v.toFixed(9)))).toEqual([side, side / 2].map((v) => Number(v.toFixed(9))));
        expect(x + dw / 2).toBeCloseTo(r.x + r.width / 2, 9);
        expect(y + dh / 2).toBeCloseTo(r.y + r.height / 2, 9);
    });

    it('draws a card whose picture has not come as its white back, still ringed', () => {
        const f = frame({ beat: 1, card: () => undefined });
        const g = geo(f);
        const { calls } = drawn(f);
        const st = staveDrawn(calls)!;
        expect(calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:'))).toEqual([]);
        const backs = calls.filter((c) => c.name === 'fill' && c.state.fillStyle === '#ffffff' && c.path.length === 1 && c.path[0].op === 'roundRect' && close(c.path[0].args[4], CARD.corner * g.k));
        const meant = cardsMeant(f, g).map((m) => cardRect(m, st, g, areaOf(g, 'notation')));
        expectRects(backs.map((b) => rectOf(b.path[0].args)), meant, 'the white backs');
        expect(ringsDrawn(calls, g.k)).toHaveLength(2);
    });

    it('draws a card whose picture has no size as its white back, and every other card as ever', () => {
        // An image of no size draws nothing, and a canvas of no size makes drawImage throw, which would end the frame.
        for (const [width, height] of [[0, 100], [100, 0], [0, 0]]) {
            const f = frame({ beat: 0, card: (id) => (id === 'ta' ? pic('card:ta', width, height) : pic(`card:${id}`)) });
            const g = geo(f);
            const { calls } = drawn(f);
            const got = cardsDrawn(calls, g);
            expect(got.filter((c) => c.card === 'ta'), `${width}×${height}`).toEqual([]);
            expect(got.map((c) => c.card).sort(), `${width}×${height}`).toEqual(cardsMeant(f, g).map((m) => m.p.item.card).filter((c) => c !== 'ta').sort());
            expect(ringsDrawn(calls, g.k)).toHaveLength(2);
        }
    });
});

// ---- The beat now ----

describe('the beat now: lit in its column in every lane, its card ringed, the cards sung faded', () => {
    it.each(CASES)('%s, %s at %i x %i', (style, name, w, h) => {
        const tune = TUNES[name];
        for (const beat of beatsOf(tune)) {
            const f = frame({ style, tune, beat });
            const g = geo(f, w, h);
            const { calls } = drawn(f, w, h);
            const st = staveDrawn(calls)!;
            const notation = areaOf(g, 'notation');
            const lit = litDrawn(calls);
            const rings = ringsDrawn(calls, g.k);
            if (beat < 0) {
                // Before the first beat nothing is lit or ringed: the lanes wait on the first page, every card to come.
                expect([lit, rings], 'before the first beat').toEqual([[], []]);
                expect(shownPage(g, beat, f.lanes.beats)).toBe(0);
                continue;
            }
            // After the end the last beat stays lit, as the lanes rest on how the tune ends.
            const b = Math.min(beat, f.lanes.beats - 1);
            expect(lit.map((l) => g.areas.find((a) => within(l.rect.x + l.rect.width / 2, l.rect.y + l.rect.height / 2, a.rect))?.lane), `beat ${beat}`)
                .toEqual(['rhythm', 'notation', 'pitch']);
            const [rhythm, box, pitch] = lit;
            // The stave's box, as the stave draws it, and over the stave.
            expectRects([box.rect], [boxDrawn(st, b)], `beat ${beat}: the stave's lit box`);
            expect(box.i).toBeGreaterThan(st.at);
            // The card lanes' column: the box's, from just over its card to just under it, rounded as the box is.
            for (const l of [rhythm, pitch]) {
                const a = g.areas.find((x) => within(l.rect.x + 1, l.rect.y + 1, x.rect))!;
                const line = Math.floor((b % g.layout.perPage) / g.layout.perLine);
                const row = a.cards!.rows[line], pad = LIT_PAD * g.k, side = a.cards!.side;
                expectRects([l.rect], [{ x: a.rect.x + (box.rect.x - notation.rect.x), y: row - side / 2 - pad, width: box.rect.width, height: side + 2 * pad }], `beat ${beat}: ${a.lane}'s lit column`);
                expect(l.radius).toBeCloseTo(box.radius, 9);
                // On white, as the stave's paper is, so the two are the same yellow.
                const base = calls.slice(0, l.i).reverse().find((c) => c.name === 'fill')!;
                expect(base.state.fillStyle).toBe('#ffffff');
                expectRects([rectOf(base.path[0].args)], [l.rect], `beat ${beat}: ${a.lane}'s white under its lit column`);
                expect(base.path[0].args[4], `beat ${beat}: ${a.lane}'s white rounded as its lit column is`).toBeCloseTo(l.radius, 9);
                // Under the lane's cards.
                const firstCard = calls.findIndex((c, i) => i > l.i && c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:'));
                expect(firstCard).toBeGreaterThan(l.i);
            }
            // One card ringed in each card lane: the one sounding, which is the one held through a held beat.
            const meant = cardsMeant(f, g).filter((m) => m.now);
            expect(meant.map((m) => m.area.lane), `beat ${beat}`).toEqual(['rhythm', 'pitch']);
            expectRects(rings.map(rectOf), meant.map((m) => cardRect(m, st, g, notation)), `beat ${beat}: the rings`);
            for (const r of rings) expect(r[4]).toBeCloseTo(CARD.corner * g.k, 9);
        }
    });

    it.each([false, true])('lights a column as the sheet lights a box, the notes in colour %s', (colours) => {
        const f = frame({ beat: 2, tune: { ...FIXTURE, colours } });
        const g = geo(f);
        const { calls } = drawn(f);
        const pick = (cs: readonly Call[]) => cs.filter((c) => c.name === 'fill' || c.name === 'stroke').map((c) => ({
            name: c.name, path: c.path, fill: c.state.fillStyle, stroke: c.state.strokeStyle, width: c.state.lineWidth, mode: c.state.globalCompositeOperation,
        }));
        for (const l of litDrawn(calls)) {
            const sheet = recorder();
            paintLitBox(sheet.ctx, l.rect, colours, g.scale);
            expect(pick(calls.slice(l.i, l.i + 2))).toEqual(pick(sheet.calls));
        }
    });

    it('fades the cards sung, and only those', () => {
        // Beat 4 of the fixture in the rows: ta, ta-a and ta (beats 0 to 3) are sung; ta (tied) sounds; Shh and ta-a are to come.
        const f = frame({ beat: 4 });
        const g = geo(f);
        const rhythm = cardsDrawn(drawn(f).calls, g).filter((c) => c.lane === 'rhythm').sort((a, b) => a.cx - b.cx);
        expect(rhythm.map((c) => [c.card, c.alpha])).toEqual([['ta', PAST_OPACITY], ['ta-a', PAST_OPACITY], ['ta', PAST_OPACITY], ['ta', 1], [REST_CARD, 1], ['ta-a', 1]]);
        expect(PAST_OPACITY).toBe(0.4);
    });
});

// ---- Lengths and ties ----

describe('a held card\'s length, and a tie under two cards that are one note', () => {
    it.each(CASES)('%s, %s at %i x %i: a bar from each held card along the beats it is held', (style, name, w, h) => {
        const tune = TUNES[name];
        for (const beat of beatsOf(tune)) {
            const f = frame({ style, tune, beat });
            const g = geo(f, w, h);
            const { calls } = drawn(f, w, h);
            const st = staveDrawn(calls)!;
            const notation = areaOf(g, 'notation');
            const k = g.k;
            const meant = cardsMeant(f, g).filter((m) => m.p.beats > 1).map((m) => {
                const card = cardRect(m, st, g, notation);
                const last = boxDrawn(st, m.p.from + m.p.beats - 1);
                const x0 = card.x + card.width + 3 * k, x1 = m.area.rect.x + (last.x + last.width - notation.rect.x) - 6 * k;
                return { rect: { x: x0, y: card.y + card.height / 2 - 4.5 * k, width: x1 - x0, height: 9 * k }, alpha: m.alpha * HOLD.alpha * 1.6 };
            });
            const got = holdsDrawn(calls, k);
            expectRects(got.map((x) => x.rect), meant.map((x) => x.rect), `beat ${beat}: the holds`);
            got.forEach((x, i) => {
                expect(x.radius).toBeCloseTo(4.5 * k, 9);
                expect(x.alpha).toBeCloseTo(meant[i].alpha, 12);
                // Inside its lane, and reaching into the column of the held card's last beat.
                expect(within(x.rect.x + x.rect.width, x.rect.y + x.rect.height, g.areas.find((a) => within(x.rect.x, x.rect.y, a.rect))!.rect)).toBe(true);
                expect(x.rect.width).toBeGreaterThan(0);
            });
        }
    });

    it('the fixture\'s held cards: ta-a twice, and re, ti and do; ti in two halves in the grid', () => {
        const count = (style: LanesStyle) => holdsDrawn(drawn(frame({ style, beat: 0 })).calls, 2).length;
        expect([count('lanes'), count('lanesGrid')]).toEqual([5, 4]);
    });

    it('in the rows, draws the fixture\'s tie whole, from under ta at beat 3 to under ta at beat 4', () => {
        for (const beat of [-1, 3, 4, 5]) {
            const f = frame({ beat });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const notation = areaOf(g, 'notation');
            const [a, b] = cardsMeant(f, g).filter((m) => m.area.lane === 'rhythm' && (m.p.from === 3 || m.p.from === 4));
            const [ra, rb] = [a, b].map((m) => cardRect(m, st, g, notation));
            const ties = tiesDrawn(calls);
            expect(ties, `beat ${beat}`).toHaveLength(1);
            const [t] = ties;
            expect(t.x0).toBeCloseTo(ra.x + ra.width * 0.62, 9);
            expect(t.x1).toBeCloseTo(rb.x + rb.width * 0.38, 9);
            expect(t.y).toBeCloseTo(ra.y + ra.height + 2 * g.k, 9);
            // Under both cards, bulging down, and faded with the card it ties on.
            expect(t.low).toBeGreaterThan(t.y);
            expect(t.alpha).toBe(b.alpha);
            expect(t.path.map((p) => p.op)).toEqual(['moveTo', 'quadraticCurveTo', 'quadraticCurveTo', 'closePath']);
        }
    });

    it('in the grid, draws each tie over the bar line in two halves, out to the end of one line and in from the start of the next', () => {
        const f = frame({ style: 'lanesGrid', beat: 4 });
        const g = geo(f);
        const { calls } = drawn(f);
        const st = staveDrawn(calls)!;
        const notation = areaOf(g, 'notation');
        const k = g.k;
        const meant = (['rhythm', 'pitch'] as const).flatMap((lane) => {
            const area = areaOf(g, lane);
            const span = lineSpan(g, area);
            const ms = cardsMeant(f, g).filter((m) => m.area.lane === lane);
            const out = cardRect(ms.find((m) => m.p.from === 3)!, st, g, notation);
            const into = cardRect(ms.find((m) => m.p.from === 4)!, st, g, notation);
            return [
                { x0: out.x + out.width * 0.62, x1: span.to + 4 * k, y: out.y + out.height + 2 * k, alpha: PAST_OPACITY },
                { x0: span.from - 4 * k, x1: into.x + into.width * 0.38, y: into.y + into.height + 2 * k, alpha: 1 },
            ];
        });
        const ties = tiesDrawn(calls).sort((a, b) => a.y - b.y || a.x0 - b.x0);
        const want = meant.sort((a, b) => a.y - b.y || a.x0 - b.x0);
        expect(ties).toHaveLength(4);
        ties.forEach((t, i) => {
            for (const p of ['x0', 'x1', 'y'] as const) expect(t[p]).toBeCloseTo(want[i][p], 9);
            expect(t.alpha).toBe(want[i].alpha);
        });
        // The half ties stop at the stave's own line's ends: its first box's left, its last box's right.
        const first = boxDrawn(st, 4), last = boxDrawn(st, 3);
        expect(lineSpan(g, notation).from).toBeCloseTo(first.x, 9);
        expect(lineSpan(g, notation).to).toBeCloseTo(last.x + last.width, 9);
    });

    it('draws no tie between cards of different notes', () => {
        const untied = { ...lanesOf(FIXTURE), rhythm: lanesOf(FIXTURE).rhythm.map((i) => ({ ...i, tied: false })) };
        for (const beat of beatsOf(FIXTURE)) {
            // In the grid ti is still held over the line's end, so its two halves stay.
            expect(tiesDrawn(drawn(frame({ lanes: untied, beat })).calls), `rows, beat ${beat}`).toEqual([]);
            expect(tiesDrawn(drawn(frame({ style: 'lanesGrid', lanes: untied, beat })).calls), `grid, beat ${beat}`).toHaveLength(2);
        }
    });

    it.each(LANES_STYLES)('%s: a note held over the page\'s end is drawn again on the next page, tied in, and is the card sounding there', (style) => {
        // The long tune's minim C at beat 7, held to beat 8, the first beat of the second page.
        const tune = TUNES.long;
        const at = (beat: number) => {
            vi.mocked(drawNoteBadge).mockClear();
            const f = frame({ style, tune, beat });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const bells = cardsMeant(f, g).filter((m) => m.area.lane === 'pitch');
            const badges = vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats);
            return { f, g, calls, st, bells, badges, span: lineSpan(g, areaOf(g, 'pitch')) };
        };
        const before = at(7), after = at(8);
        expect([shownPage(before.g, 7, 16), shownPage(after.g, 8, 16)]).toEqual([0, 1]);
        const end = before.bells.at(-1)!, start = after.bells[0];
        expect([end.p.item, end.p.from, end.p.beats, end.p.head, end.p.tieOut]).toEqual([start.p.item, 7, 1, true, true]);
        expect([start.p.from, start.p.beats, start.p.head, start.p.tieIn, start.now]).toEqual([8, 1, false, true, true]);
        const k = before.g.k;
        const tieOut = tiesDrawn(before.calls).find((t) => close(t.x1, before.span.to + 4 * k));
        const tieIn = tiesDrawn(after.calls).find((t) => close(t.x0, after.span.from - 4 * k));
        expect(tieOut && tieIn).toBeTruthy();
        // The stave on the second page starts at the bar, and the lit column is its first box.
        expect(after.st.scene.page).toBe(1);
        expectRects([litDrawn(after.calls)[1].rect], [boxDrawn(after.st, 8)], 'the second page\'s first box lit');
        // Each half says the length it is held on its page, a crotchet and a crotchet, not the minim's two beats.
        expect([before.badges.at(-1), after.badges[0]]).toEqual([1, 1]);
        expect([before.badges.length, after.badges.length]).toEqual([before.bells.length, after.bells.length]);
    });
});

// ---- A bell's length ----

describe('a bell says how long it is held; a rest does not', () => {
    it.each(CASES)('%s, %s at %i x %i: a badge on every bell drawn, with its length on its line, and none on a Shh or in the rhythm lane', (style, name, w, h) => {
        const tune = TUNES[name];
        for (const beat of beatsOf(tune)) {
            vi.mocked(drawNoteBadge).mockClear();
            const f = frame({ style, tune, beat });
            const g = geo(f, w, h);
            const { calls } = drawn(f, w, h);
            const st = staveDrawn(calls)!;
            const bells = cardsMeant(f, g).filter((m) => m.area.lane === 'pitch' && m.p.item.card !== REST_CARD);
            const got = vi.mocked(drawNoteBadge).mock.calls.map(([, beats, x, y, bw, bh]) => [beats, x, y, bw, bh].map((v) => Number(v.toFixed(6))));
            expect(got, `beat ${beat}`).toEqual(bells.map((m) => {
                const r = cardRect(m, st, g, areaOf(g, 'notation'));
                const inset = r.width * INSET, side = r.width - 2 * inset;
                const [x, y] = [r.x + inset, r.y + inset];
                return [m.p.beats, x + side * 0.115, y + side * 0.115, side * 0.2, side * 0.2].map((v) => Number(v.toFixed(6)));
            }));
        }
    });

    it('the fixture\'s bells: a crotchet, then minims; ti a minim in the rows and two crotchets in the grid, as each line holds it', () => {
        const lengths = (style: LanesStyle) => {
            vi.mocked(drawNoteBadge).mockClear();
            drawn(frame({ style }));
            return vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats);
        };
        expect(lengths('lanes')).toEqual([1, 2, 2, 2]);
        expect(lengths('lanesGrid')).toEqual([1, 2, 1, 1, 2]);
    });

    it('draws no badge where every beat is a rest', () => {
        const rests: LaneItem[] = Array.from({ length: 4 }, (_, b) => ({ card: REST_CARD, at: b, beats: 1, tied: false }));
        drawn(frame({ tune: tuneFrom([[null, 1], [null, 1], [null, 1], [null, 1]]), lanes: { rhythm: rests, bells: rests, beats: 4 }, beat: 1 }));
        expect(drawNoteBadge).not.toHaveBeenCalled();
    });
});

// ---- The bar lines ----

describe('the bar lines between the bars of the card lanes, faint, where the stave has them', () => {
    it.each(CASES)('%s, %s at %i x %i', (style, name, w, h) => {
        const tune = TUNES[name];
        for (const beat of [-1, 0, lanesOf(tune).beats - 1]) {
            const f = frame({ style, tune, beat });
            const g = geo(f, w, h);
            const { calls } = drawn(f, w, h);
            const st = staveDrawn(calls)!;
            const k = g.k;
            const page = shownPage(g, beat, f.lanes.beats);
            // The stave's bar lines on the lines drawn, at the same distance into each card lane.
            const meant = g.areas.filter((a) => a.cards).flatMap((a) => st.scene.staves.flatMap((s) => s.bars.map((x) => {
                const half = a.cards!.side / 2 + (LIT_PAD + RING) * k;
                const fx = a.rect.x + (st.x + x * st.scale - areaOf(g, 'notation').rect.x);
                const cy = a.cards!.rows[s.line];
                return [{ op: 'moveTo', args: [fx, cy - half] }, { op: 'lineTo', args: [fx, cy + half] }];
            })));
            const got = barsDrawn(calls);
            const flat = (ps: readonly (readonly PathOp[])[]) => ps.map((p) => p.map((o) => `${o.op} ${o.args.map((v) => v.toFixed(6)).join(' ')}`).join(', ')).sort();
            expect(flat(got), `page ${page}`).toEqual(flat(meant));
            for (const c of calls.filter((x) => x.name === 'stroke' && x.state.globalAlpha === 0.22)) expect(c.state.lineWidth).toBeCloseTo(1.5 * k, 9);
            // Each is a bar line of the lanes' own layout.
            for (const p of got) expect(barLinesIn(g, g.areas.find((a) => within(p[0].args[0], p[0].args[1], a.rect))!).some((x) => close(x, p[0].args[0]))).toBe(true);
        }
    });

    it('draws the fixture\'s one bar line in each card lane of the rows, and none in the grid, whose lines are a bar each', () => {
        expect(barsDrawn(drawn(frame()).calls)).toHaveLength(2);
        expect(barsDrawn(drawn(frame({ style: 'lanesGrid' })).calls)).toEqual([]);
    });
});

// ---- The stave ----

describe('the stave', () => {
    it.each(CASES)('%s, %s at %i x %i: the page\'s lines, drawn as Notation draws them at the lanes\' spacing, on paper', (style, name, w, h) => {
        const tune = TUNES[name];
        for (const beat of beatsOf(tune)) {
            vi.mocked(paintScene).mockClear();
            const f = frame({ style, tune, beat });
            const g = geo(f, w, h);
            const { calls } = drawn(f, w, h);
            const notation = areaOf(g, 'notation');
            const page = shownPage(g, beat, f.lanes.beats);
            expect(paintScene, `beat ${beat}`).toHaveBeenCalledTimes(1);
            const st = staveDrawn(calls)!;
            expect(st.scene).toEqual(laneScene(tune, g, page, f.lanes.beats));
            expect([st.x, st.y, st.scale]).toEqual([notation.origin.x, notation.origin.y, g.scale]);
            // Clipped to its paper: white, as long and as deep as the lines drawn on it.
            const clip = calls.slice(0, st.at).reverse().find((c) => c.name === 'clip')!;
            const paper = rectOf(clip.path[0].args);
            const sheet = calls.slice(0, st.at).reverse().find((c) => c.name === 'fill' && c.state.fillStyle === '#ffffff')!;
            expect(sheet.path[0].op).toBe('roundRect');
            expectRects([rectOf(sheet.path[0].args)], [paper], `beat ${beat}: the paper`);
            const right = Math.max(...st.scene.staves.map((s) => s.right)), lastTop = Math.max(...st.scene.staves.map((s) => s.top));
            const side = STAVE_PAGE.band.side * STAVE_PAGE.space;
            expect(paper.x).toBeCloseTo(notation.paper!.x, 9);
            expect(paper.y).toBeCloseTo(notation.paper!.y, 9);
            expect(paper.x + paper.width).toBeCloseTo(Math.min(notation.paper!.x + notation.paper!.width, st.x + (right + side) * st.scale), 9);
            expect(paper.y + paper.height).toBeCloseTo(Math.min(notation.paper!.y + notation.paper!.height, st.y + (lastTop + STAVE_REACH.below * STAVE_PAGE.space) * st.scale), 9);
            // Every box drawn is on the paper.
            for (const b of st.scene.boxes) {
                const r = boxDrawn(st, b.index);
                expect(within(r.x, r.y, paper) && within(r.x + r.width, r.y + r.height, paper), `beat ${beat}: box ${b.index}`).toBe(true);
            }
        }
    });

    it('draws nothing in the stave lane, nor any card, for a tune with no beats', () => {
        for (const style of LANES_STYLES) {
            const f = frame({ style, tune: NEW_TUNE, beat: 0 });
            const { calls } = drawn(f);
            expect(paintScene).not.toHaveBeenCalled();
            expect(cardsDrawn(calls, geo(f))).toEqual([]);
            expect(litDrawn(calls)).toEqual([]);
            expect(texts(calls)).toEqual(expect.arrayContaining(['Rhythm', 'Notation', 'Pitch']));
        }
    });
});

describe('laneScene: what a page of the lanes shows of the stave', () => {
    const geoFor = (style: LanesStyle, tune: StaveTune) => lanesGeometry(style, 1280, 720, tune.time, keyOfTune(tune));

    it('is Notation\'s own scene of the page, at the lanes\' spacing, where the tune fills the page', () => {
        for (const style of LANES_STYLES) {
            const g = geoFor(style, FIXTURE);
            expect(laneScene(FIXTURE, g, 0, 8)).toEqual(staveScene(FIXTURE, 0, {}, g.layout));
        }
    });

    it('stops the last line at the end of the tune\'s last bar, with only the bar lines before it', () => {
        // The waltz's third bar is the second page of the rows: one bar of a two-bar line.
        const tune = TUNES.waltz;
        const g = geoFor('lanes', tune);
        const full = staveScene(tune, 1, {}, g.layout), s = laneScene(tune, g, 1, 9);
        expect(full.staves[0].bars).toHaveLength(1);
        expect(s.staves).toHaveLength(1);
        expect(s.staves[0]).toEqual({ ...full.staves[0], right: boxLeft(g.layout, 2) + g.layout.boxWidth + STAVE_PAGE.endPad * STAVE_PAGE.space, bars: [] });
        expect(s.boxes.map((b) => b.index)).toEqual([6, 7, 8]);
        expect([s.heads, s.rests, s.ties, s.holds, s.names]).toEqual([full.heads, full.rests, full.ties, full.holds, full.names]);
    });

    it('draws no line the tune does not reach, and a line it fills whole', () => {
        // In the grid, the waltz's second page has one line (bar 3), whole; the march's first page has a line and a half.
        const waltz = laneScene(TUNES.waltz, geoFor('lanesGrid', TUNES.waltz), 1, 9);
        expect(waltz.staves.map((s) => s.line)).toEqual([0]);
        expect(waltz.staves[0]).toEqual(staveScene(TUNES.waltz, 1, {}, geoFor('lanesGrid', TUNES.waltz).layout).staves[0]);
        const g = geoFor('lanesGrid', TUNES.march);
        const march = laneScene(TUNES.march, g, 0, 6);
        expect(march.staves.map((s) => [s.line, s.bars.length])).toEqual([[0, 1], [1, 0]]);
        expect(march.staves[1].right).toBeCloseTo(boxLeft(g.layout, 1) + g.layout.boxWidth + STAVE_PAGE.endPad * STAVE_PAGE.space, 9);
        expect(march.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('keeps the bar lines of a line cut short between the bars it keeps', () => {
        // Three bars of 2/4 in the rows' line of four: bar lines after bars 1 and 2, the line's end after bar 3.
        const g = geoFor('lanes', TUNES.march);
        const s = laneScene(TUNES.march, g, 0, 6);
        const full = staveScene(TUNES.march, 0, {}, g.layout).staves[0];
        expect(full.bars).toHaveLength(3);
        expect(s.staves[0].bars).toEqual(full.bars.slice(0, 2));
        expect(s.staves[0].right).toBeCloseTo(boxLeft(g.layout, 5) + g.layout.boxWidth + STAVE_PAGE.endPad * STAVE_PAGE.space, 9);
    });

    it('is nothing for a page past the tune', () => {
        const g = geoFor('lanes', FIXTURE);
        const s = laneScene(FIXTURE, g, 1, 8);
        expect([s.staves, s.boxes]).toEqual([[], []]);
    });
});

// ---- Pages ----

describe('placedOn: the cards a page shows, split at the ends of its lines', () => {
    const rows = (ps: readonly Placed[]) => ps.map((p) => [p.item.card, p.from, p.beats, p.line, p.head, p.tieIn, p.tieOut]);
    const fixture = lanesOf(FIXTURE);

    it('in lines of two bars, each card whole, the tie over the bar line drawn whole', () => {
        expect(rows(placedOn(fixture.rhythm, 8, 8, 0))).toEqual([
            ['ta', 0, 1, 0, true, false, false], ['ta-a', 1, 2, 0, true, false, false], ['ta', 3, 1, 0, true, false, false],
            ['ta', 4, 1, 0, true, false, false], [REST_CARD, 5, 1, 0, true, false, false], ['ta-a', 6, 2, 0, true, false, false],
        ]);
        expect(rows(placedOn(fixture.bells, 8, 8, 0))).toEqual([
            ['do', 0, 1, 0, true, false, false], ['re', 1, 2, 0, true, false, false], ['ti', 3, 2, 0, true, false, false],
            [REST_CARD, 5, 1, 0, true, false, false], ['do', 6, 2, 0, true, false, false],
        ]);
    });

    it('in lines of a bar, a card held over a line\'s end in two, tied out and in; a tied card that starts a line tied in', () => {
        expect(rows(placedOn(fixture.rhythm, 4, 8, 0))).toEqual([
            ['ta', 0, 1, 0, true, false, false], ['ta-a', 1, 2, 0, true, false, false], ['ta', 3, 1, 0, true, false, true],
            ['ta', 4, 1, 1, true, true, false], [REST_CARD, 5, 1, 1, true, false, false], ['ta-a', 6, 2, 1, true, false, false],
        ]);
        expect(rows(placedOn(fixture.bells, 4, 8, 0))).toEqual([
            ['do', 0, 1, 0, true, false, false], ['re', 1, 2, 0, true, false, false], ['ti', 3, 1, 0, true, false, true],
            ['ti', 4, 1, 1, false, true, false], [REST_CARD, 5, 1, 1, true, false, false], ['do', 6, 2, 1, true, false, false],
        ]);
    });

    it('splits a card held over a page\'s end between the pages, and shows a page only its own cards', () => {
        const long = lanesOf(TUNES.long);
        const page0 = placedOn(long.bells, 8, 8, 0), page1 = placedOn(long.bells, 8, 8, 1);
        expect(rows(page0).at(-1)).toEqual(['do', 7, 1, 0, true, false, true]);
        expect(rows(page1)[0]).toEqual(['do', 8, 1, 0, false, true, false]);
        expect(page0.every((p) => p.from < 8) && page1.every((p) => p.from >= 8)).toBe(true);
        expect([...page0, ...page1].reduce((n, p) => n + p.beats, 0)).toBe(16);
        expect(placedOn(long.bells, 8, 8, 2)).toEqual([]);
    });

    it('splits a card longer than a line at every line\'s end', () => {
        const item: LaneItem = { card: 'do', at: 1, beats: 6, tied: false };
        expect(rows(placedOn([item], 2, 8, 0))).toEqual([
            ['do', 1, 1, 0, true, false, true], ['do', 2, 2, 1, false, true, true], ['do', 4, 2, 2, false, true, true], ['do', 6, 1, 3, false, true, false],
        ]);
    });

    it('ties a card that starts a line into the one before only where it is tied to it', () => {
        const items: LaneItem[] = [{ card: 'ta', at: 0, beats: 2, tied: false }, { card: 'ta', at: 2, beats: 1, tied: false }];
        expect(rows(placedOn(items, 2, 4, 0))).toEqual([['ta', 0, 2, 0, true, false, false], ['ta', 2, 1, 1, true, false, false]]);
        const tied = [items[0], { ...items[1], tied: true }];
        expect(rows(placedOn(tied, 2, 4, 0))).toEqual([['ta', 0, 2, 0, true, false, true], ['ta', 2, 1, 1, true, true, false]]);
    });
});

describe('shownPage: the page a frame shows', () => {
    it('is the beat\'s page; the first before the first beat; the last after the end', () => {
        const g = lanesGeometry('lanes', 1280, 720, 4, keyOfTune(FIXTURE));
        expect([-1, 0, 7, 8, 15, 16, 40].map((b) => shownPage(g, b, 16))).toEqual([0, 0, 0, 1, 1, 1, 1]);
        expect(shownPage(g, 5, 0)).toBe(0);
        const grid = lanesGeometry('lanesGrid', 1280, 720, 3, keyOfTune(FIXTURE));
        expect([0, 5, 6, 8, 9].map((b) => shownPage(grid, b, 9))).toEqual([0, 0, 1, 1, 1]);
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

    it.each(LANES_STYLES)('%s: masks each hidden box of the page over the stave, under the lit box', (style) => {
        for (const beat of beatsOf(FIXTURE)) {
            vi.mocked(drawContentMask).mockClear();
            const { calls, ctx } = drawn(frame({ style, beat, stage: STAGE }));
            const st = staveDrawn(calls)!;
            const meant = st.scene.boxes.filter((b) => STAGE.hidden(b.index)).map((b) => ({ colour: `box-${b.index}`, rect: boxDrawn(st, b.index), mode: STAGE.mode(b.index) }));
            const got = masks().filter((m) => String(m.colour).startsWith('box-'));
            expect(got.map((m) => m.colour), `beat ${beat}`).toEqual(meant.map((m) => m.colour));
            got.forEach((m, i) => {
                // A box is not faded, so it is masked on the frame itself.
                expect(m.ctx).toBe(ctx);
                expectRects([{ x: m.x, y: m.y, width: m.w, height: m.h }], [meant[i].rect], `beat ${beat}: ${m.colour}`);
                expect([m.mode, m.band, m.k]).toEqual([meant[i].mode, 0.3, 2]);
            });
            // Over the stave, and the lit box over the masks, so a hidden beat's box is still seen to be the one now.
            const maskFills = calls.flatMap((c, i) => (c.name === 'fill' && String(c.state.fillStyle).startsWith('box-') ? [i] : []));
            expect(maskFills).toHaveLength(meant.length);
            for (const i of maskFills) expect(i).toBeGreaterThan(st.at);
            const lit = litDrawn(calls)[1];
            if (beat >= 0) for (const i of maskFills) expect(lit.i).toBeGreaterThan(i);
        }
    });

    it.each(LANES_STYLES)('%s: masks each card in a hidden beat\'s column, over its picture, in its own colour', (style) => {
        for (const beat of beatsOf(FIXTURE)) {
            vi.mocked(drawContentMask).mockClear();
            layers = [];
            const f = frame({ style, beat, stage: STAGE });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const meant = cardsMeant(f, g).filter((m) => STAGE.hidden(m.p.from)).map((m) => {
                const r = cardRect(m, st, g, areaOf(g, 'notation'));
                const inset = r.width * INSET;
                return { colour: `card-${m.p.item.card}`, x: r.x + inset, y: r.y + inset, w: r.width - 2 * inset, h: r.width - 2 * inset, mode: STAGE.mode(m.p.from), band: 0.3, k: 2 };
            });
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
                for (const p of ['w', 'h'] as const) expect(m[p]).toBeCloseTo(want[p], 9);
                expect([m.colour, m.mode, m.band, m.k]).toEqual([want.colour, want.mode, want.band, want.k]);
            }
        }
    });

    it.each(LANES_STYLES)('%s: puts a hidden card together on a layer of its own, then lays it on the frame at the card\'s fade, so its mask hides all the picture it covers', (style) => {
        for (const beat of beatsOf(FIXTURE)) {
            layers = [];
            const f = frame({ style, beat, stage: STAGE });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const all = cardsMeant(f, g);
            const hidden = all.filter((m) => STAGE.hidden(m.p.from));
            expect(layers, `beat ${beat}: one layer for each hidden card`).toHaveLength(hidden.length);
            // Only the cards shown are drawn on the frame itself.
            expect(cardsDrawn(calls, g).map((c) => c.card).sort(), `beat ${beat}`).toEqual(all.filter((m) => !STAGE.hidden(m.p.from)).map((m) => m.p.item.card).sort());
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
                const m = hidden.find((h) => {
                    const r = cardRect(h, st, g, areaOf(g, 'notation'));
                    return nameOf(lc[picture].args[0]) === `card:${h.p.item.card}` && close(dx + px + pw / 2, r.x + r.width / 2) && close(dy + py + ph / 2, r.y + r.height / 2);
                })!;
                expect(m, `beat ${beat}: the picture on the layer is a hidden card's, where that card is`).toBeDefined();
                expect(laid[0].state.globalAlpha).toBe(m.alpha);
                // The layer holds all of the card's picture, and less than a pixel more each way.
                const r = cardRect(m, st, g, areaOf(g, 'notation'));
                const inset = r.width * INSET, side = r.width - 2 * inset;
                const [x, y] = [r.x + inset, r.y + inset];
                expect([dx <= x, dy <= y, dx + layer.width >= x + side, dy + layer.height >= y + side]).toEqual([true, true, true, true]);
                expect([layer.width - side < 2, layer.height - side < 2]).toEqual([true, true]);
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
        const g = geo(f);
        const { calls, ctx } = drawn(f);
        const hidden = cardsMeant(f, g).filter((m) => STAGE.hidden(m.p.from));
        expect(hidden.length).toBeGreaterThan(0);
        const cardMasks = masks().filter((m) => String(m.colour).startsWith('card-'));
        expect(cardMasks).toHaveLength(hidden.length);
        expect(cardMasks.every((m) => m.ctx === ctx)).toBe(true);
        expect(cardsDrawn(calls, g)).toHaveLength(cardsMeant(f, g).length);
    });

    it('masks the half of a card held into a hidden beat\'s column, as it does the card that starts there, in that beat\'s look', () => {
        // In the grid, the fixture's ti is held from beat 3 into beat 4, the next line's first column. A stage can hide
        // beats in turn in two looks (src/scaffold.ts, 'alternate'): beat 4's look is not beat 3's, and the half in beat 4's
        // column is hidden in beat 4's.
        vi.mocked(drawContentMask).mockClear();
        const four: LanesStage = { ...STAGE, hidden: (b) => b === 4, layer: () => null };
        drawn(frame({ style: 'lanesGrid', beat: 4, stage: four }));
        expect(four.mode(3)).not.toBe(four.mode(4));
        expect(masks().map((m) => [m.colour, m.mode]).sort()).toEqual([['box-4', four.mode(4)], ['card-ta', four.mode(4)], ['card-ti', four.mode(4)]]);
    });

    it.each(LANES_STYLES)('%s: masks a hidden beat on its own page only, and nothing over the page before it', (style) => {
        // The long tune's beat 8 is the first of its second page: its box is where beat 0's is on the first.
        const eight: LanesStage = { ...STAGE, hidden: (b) => b === 8, layer: () => null };
        for (const beat of [-1, 0, 7]) {
            vi.mocked(drawContentMask).mockClear();
            drawn(frame({ style, tune: TUNES.long, beat, stage: eight }));
            expect(masks(), `beat ${beat}: on the first page`).toEqual([]);
        }
        vi.mocked(drawContentMask).mockClear();
        const { calls } = drawn(frame({ style, tune: TUNES.long, beat: 8, stage: eight }));
        const st = staveDrawn(calls)!;
        const boxes = masks().filter((m) => m.colour === 'box-8');
        expect(boxes).toHaveLength(1);
        expectRects(boxes.map((m) => ({ x: m.x, y: m.y, width: m.w, height: m.h })), [boxDrawn(st, 8)], 'beat 8: its own box, on its own page');
    });

    it('masks nothing without a stage', () => {
        for (const style of LANES_STYLES) for (const beat of beatsOf(FIXTURE)) drawn(frame({ style, beat }));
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

    it.each(LANES_STYLES)('%s: each name starts where its label says, its letters, from the top of the tallest to the line they stand on, centred on its label\'s height for them, whatever alignment and baseline the context was left with', (style) => {
        for (const [w, h] of SIZES) {
            const f = frame({ style });
            for (const left of Object.keys(ASCENT)) {
                const r = recorder(undefined, { textBaseline: left, textAlign: 'center' });
                drawLanes(r.ctx, w, h, f);
                for (const a of geo(f, w, h).areas) {
                    const name = LANE_NAMES[a.lane], what = `${w}×${h}, left at ${left}: ${name}`;
                    const c = r.calls.find((call) => call.name === 'fillText' && call.args[0] === name)!;
                    const font = fontPx(c);
                    expect([c.state.textBaseline, c.state.textAlign], what).toEqual(['alphabetic', 'left']);
                    expect(c.args[1], what).toBe(a.label.text.x);
                    expect(c.args[2] as number, what).toBeCloseTo(a.label.text.y + (ASCENT.alphabetic * font) / 2, 9);
                }
            }
        }
    });

    it.each(LANES_STYLES)('%s: draws each label as a pill, round at both ends, as wide as its picture, its name at its font and its round end', (style) => {
        for (const [w, h] of SIZES) {
            // Letters half the font wide, so every name fits the rows' column, as each does in the app's font (test/e2e/notation-lanes.spec.ts).
            const f = frame({ style }), g = geo(f, w, h), r = recorder(undefined, {}, 0.5), calls = r.calls;
            drawLanes(r.ctx, w, h, f);
            for (const a of g.areas) {
                const name = LANE_NAMES[a.lane], l = a.label, what = `${w}×${h}: ${name}`;
                const text = calls.find((c) => c.name === 'fillText' && c.args[0] === name)!;
                expect(fontPx(text), what).toBe(l.font);
                const pills = calls.filter((c) => c.name === 'fill' && c.state.fillStyle === INK && c.path.length === 1 && c.path[0].op === 'roundRect'
                    && c.path[0].args[0] === l.rect.x && c.path[0].args[1] === l.rect.y);
                expect(pills, what).toHaveLength(1);
                const [x, y, width, height, radius] = pills[0].path[0].args;
                expect([x, y, height, radius], what).toEqual([l.rect.x, l.rect.y, l.rect.height, l.rect.height / 2]);
                expect(width, what).toBeCloseTo(labelWidth(l, name.length * l.font * 0.5, g.k), 9);
            }
        }
    });

    it('in the rows, a name too wide for the column of labels is drawn smaller, to fill it; the grid\'s pill is as wide as its name', () => {
        for (const [w, h] of SIZES) {
            for (const style of LANES_STYLES) {
                // Letters 0.8 of the font wide: Rhythm and Notation are wider than the rows\' room for a name, Pitch is not.
                const f = frame({ style }), g = geo(f, w, h), r = recorder(undefined, {}, 0.8);
                drawLanes(r.ctx, w, h, f);
                const shrunk: string[] = [];
                for (const a of g.areas) {
                    const name = LANE_NAMES[a.lane], l = a.label, what = `${style} ${w}×${h}: ${name}`;
                    const text = r.calls.find((c) => c.name === 'fillText' && c.args[0] === name)!, font = fontPx(text);
                    const pill = r.calls.find((c) => c.name === 'fill' && c.state.fillStyle === INK && c.path[0]?.op === 'roundRect' && c.path[0].args[0] === l.rect.x && c.path[0].args[1] === l.rect.y)!;
                    if (font < l.font) {
                        shrunk.push(name);
                        expect(name.length * font * 0.8, what).toBeCloseTo(l.text.width, 9);
                        expect(pill.path[0].args[2], what).toBeCloseTo(LABEL_COLUMN * g.k, 9);
                    } else {
                        expect(font, what).toBe(l.font);
                        expect(pill.path[0].args[2], what).toBeCloseTo(labelWidth(l, name.length * font * 0.8, g.k), 9);
                    }
                }
                expect(shrunk, `${style} ${w}×${h}`).toEqual(style === 'lanes' ? ['Rhythm', 'Notation'] : []);
            }
        }
    });

    it('in the grid, the fourth square names the tune, its time and its key; the rows have no such square', () => {
        expect(texts(drawn(frame({ style: 'lanesGrid' })).calls)).toEqual(expect.arrayContaining(['Fixture', '4/4  ·  G major']));
        const rows = texts(drawn(frame({ style: 'lanes' })).calls);
        expect(rows.filter((t) => !['Rhythm', 'Notation', 'Pitch'].includes(t))).toEqual([]);
    });

    it('in the grid, a long title takes two lines inside its square, cut short with an ellipsis; no title is "My tune"', () => {
        const [w, h] = [1280, 720];
        const about = lanesGeometry('lanesGrid', w, h, 4, keyOfTune(FIXTURE)).about!;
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
        const f = frame({ style, background: '#fdf8ee' });
        const g = geo(f, w, h);
        const fills = drawn(f, w, h).calls.filter((c) => c.name === 'fillRect');
        expect(fills[0].args).toEqual([0, 0, w, h]);
        expect(fills[0].state.fillStyle).toBe('#fdf8ee');
        const washes = [...g.areas.map((a) => ({ r: a.rect, hue: LANE_HUES[a.lane] })), ...(g.about ? [{ r: g.about, hue: LANE_HUES.about }] : [])];
        expect(fills.slice(1).map((c) => [c.args, c.state.fillStyle])).toEqual(washes.map(({ r, hue }) => [[r.x, r.y, r.width, r.height], washOf('#fdf8ee', hue)]));
    });

    it.each(LANES_STYLES)('%s: draws each line between the lanes dashed, end to end, over everything in the lanes', (style) => {
        for (const [w, h] of SIZES) {
            const f = frame({ style, beat: 2 });
            const { calls } = drawn(f, w, h);
            const dashed = calls.flatMap((c, i) => (c.name === 'stroke' && (c.state.lineDash as number[]).length > 0 ? [{ c, i }] : []));
            const meant = geo(f, w, h).dividers;
            expect(dashed.map(({ c }) => c.path), `${w}×${h}`).toEqual(meant.map((d) => [{ op: 'moveTo', args: [d.x0, d.y0] }, { op: 'lineTo', args: [d.x1, d.y1] }]));
            const lastInALane = calls.reduce((last, c, i) => (c.name === 'drawImage' || c.name === 'fillText' || c.name === 'paintScene' ? i : last), -1);
            for (const { i } of dashed) expect(i).toBeGreaterThan(lastInALane);
        }
    });

    it('gives each lane a colour of its own', () => {
        expect(new Set(Object.values(LANE_HUES)).size).toBe(4);
    });

    it.each(LANES_STYLES)('%s: leaves the context as it found it, every save restored', (style) => {
        for (const [name, tune] of Object.entries(TUNES)) {
            for (const beat of beatsOf(tune)) {
                const r = drawn(frame({ style, tune, beat, stage: { hidden: () => true, mode: () => 'blank', wordBand: 0.3, boxColour: () => '#eee', cardColour: () => '#eee', layer: () => null } }));
                expect([r.open(), r.unmatched()], `${name}, beat ${beat}`).toEqual([0, 0]);
                expect(r.state()).toEqual(START);
            }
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
