// Drawing a lanes frame (src/lanes/draw.ts) from tunes written on the stave, on a context that records what is drawn:
// every card in the column of its own beat, under or over the box the stave draws for that beat; the beat now lit in its
// column in every lane; the card a note is struck on ringed for as long as it sounds, and those sung faded; a card that
// only goes on from another paler, its edge in dashes, never ringed; a held card's length; a tie under the cards that are
// one note; a bell's whole length on it, once, but not on a rest; a card's picture cut to round corners nested in the
// card's own, with its length and its cover; the page of whole bars the beat is on; a stage, which
// puts a cover on each beat it hides and draws a note only up to its first hidden beat; and nothing left changed on the
// context. Last, a board of bells, which has no bars: the same lanes with no bar line and no time, a page eight beats.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    INK, LANE_HUES, WASH, coversPicture, coversWord, cutBeats, drawLanes, goesOn, laneScene, lookAt, noteEndOf, placedOn, shownPage, stagedItems, stagedScene,
    stateOf, washOf, wrap, type Hides, type LanesFrame, type LanesStage, type Picture, type Placed,
} from '../../src/lanes/draw';
import {
    CARD, ICON_FRAME, LABEL_COLUMN, LANES_STYLES, LANE_NAMES, LIT_PAD, PAST_OPACITY, RING, STAVE_REACH, TIED, TIE_ROOM, barLinesIn, beatsPerLine, cardRectOf,
    labelWidth, lanesGeometry, lineSpan, nameRectOf, pageOf,
    type LaneArea, type LaneName, type LanesGeometry, type LanesStyle, type Rect,
} from '../../src/lanes/layout';
import { parsePitch } from '../../src/music/pitch';
import { FREE, NEW_TUNE, STAVE_KEYS, STAVE_PAGE, boxLeft, boxOf, keyOfTune, tuneOf, write, type StaveTune } from '../../src/notation/stave-board';
import { HOLD, paintLitBox, paintScene, staveScene, type Scene } from '../../src/notation/stave-page';
import { drawContentMask } from '../../src/scaffold';
import { boardOnStave } from '../../src/teach/board-stave';
import { REST_CARD, lanesOf, lanesOfBoard, type LaneItem } from '../../src/teach/lanes';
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
    // The clips in force, each the path it was cut to, the last the innermost: lifted by restore, as a context's are.
    clips: [],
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
                else if (name === 'clip') state.clips = [...(state.clips as PathOp[][]), [...path]];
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
    /** 2/4 in C: a note of four beats from the second beat, over two bar lines (the stave writes it three times, tied), then a rest. */
    cross: tuneFrom([[0, 1], [2, 4], [null, 1]], { time: 2 }),
    /** Four bars of 4/4 in C, a minim held over the end of the first page (beats 7 and 8). */
    long: tuneFrom([[0, 1], [1, 1], [2, 1], [3, 1], [2, 1], [1, 1], [0, 1], [-2, 2], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 2]]),
};

const BEATS8 = [0, 1, 2, 3, 4, 5, 6, 7] as const;

/** Every beat of a tune: before the first, each one, and one after the end. */
const beatsOf = (tune: StaveTune): number[] => Array.from({ length: lanesOf(tune).beats + 2 }, (_, i) => i - 1);

const pic = (name: string, width = 100, height = 100): Picture => ({ image: { name } as unknown as CanvasImageSource, width, height });
const nameOf = (image: unknown): string => (image as { name?: string })?.name ?? '';

/** A frame of a tune written on the stave, in bars: what the tests here draw, but for the last group, a board of bells, which has none. */
type BarFrame = LanesFrame & { readonly tune: StaveTune };

function frame(over: Partial<BarFrame> = {}): BarFrame {
    const tune = over.tune ?? FIXTURE;
    return {
        style: 'lanes', tune, lanes: lanesOf(tune), beat: 0, background: '#fdf8ee',
        card: (id) => pic(`card:${id}`), icon: (lane) => pic(`icon:${lane}`, 64, 64),
        about: { title: 'Fixture', time: '4/4', key: 'G major' },
        ...over,
    };
}

const geo = (f: BarFrame, w = 1280, h = 720): LanesGeometry => lanesGeometry(f.style, w, h, f.tune.time, keyOfTune(f.tune));
const areaOf = (g: LanesGeometry, lane: LaneName): LaneArea => g.areas.find((a) => a.lane === lane)!;

function drawn(f: BarFrame, w = 1280, h = 720) {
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

/**
 * The beats the note sounding at beat `at` sounds, read from the tune itself: from the beat it is struck on to its end.
 * A silent beat is its own.
 */
function soundsOf(tune: StaveTune, at: number): { readonly from: number; readonly to: number } {
    const n = tune.notes.find((x) => x.step !== null && x.at <= at && at < x.at + x.beats);
    return n ? { from: n.at, to: n.at + n.beats } : { from: at, to: at + 1 };
}

type Look = 'blank' | 'symbol' | 'word';
const pictureGone = (look: Hides) => look === 'blank' || look === 'word';
const wordGone = (look: Hides) => look === 'blank' || look === 'symbol';
/** The look that hides a word and leaves its picture, or null. */
const wordOnly = (look: Hides): Hides => (wordGone(look) && !pictureGone(look) ? look : null);
/** How a frame's stage hides a beat: the look chosen for that beat, or null where it is shown and with no stage. */
const own = (f: BarFrame, b: number): Hides => (f.stage?.hidden(b) ? f.stage.mode(b) : null);
/** The beat a note is shown up to at a frame's stage: the first of its beats whose picture is hidden, or its end. */
function shownTo(f: BarFrame, note: { readonly from: number; readonly to: number }): number {
    for (let b = note.from; b < note.to; b++) if (pictureGone(own(f, b))) return b;
    return note.to;
}

/** A card a lane should show: a card of the tune's, or at a stage a cover. */
interface MeantItem extends LaneItem {
    /** How it is hidden: a cover's look, the word's alone on a card in sight, or null. */
    readonly look: Hides;
    /** The beat its note, as it is shown, ends on: when the ring leaves it and its cards fade. */
    readonly ends: number;
    /** The length a bell's badge says. */
    readonly says: number;
}

/**
 * The cards a lane should show, read from the tune note by note (the drawing reads them from the cards' ties). With no
 * stage they are the lane's own. At a stage a note is shown up to its first beat whose picture is hidden, as a note that
 * ends there; from there on there is a cover on each such beat, and nothing else of the note.
 */
function itemsMeant(f: BarFrame, lane: LaneName): MeantItem[] {
    const items = lane === 'rhythm' ? f.lanes.rhythm : f.lanes.bells;
    const bar = f.tune.time;
    const out: MeantItem[] = [];
    for (let b = 0; b < f.lanes.beats;) {
        const { from, to } = soundsOf(f.tune, b);
        const gone = Array.from({ length: to - from }, (_, i) => from + i).filter((x) => pictureGone(own(f, x)));
        const cut = gone[0] ?? to;
        const mine = items.filter((it) => it.at >= from && it.at < to);
        // A bell's badge says the notes left in sight on the stave, which writes a note again after each bar line.
        let says = 0;
        for (let start = from; start < to;) {
            const end = Math.min(to, (Math.floor(start / bar) + 1) * bar);
            if (start < cut) says += end - start;
            start = end;
        }
        for (const it of mine) if (it.at < cut) out.push({ ...it, beats: Math.min(it.at + it.beats, cut) - it.at, look: wordOnly(own(f, it.at)), ends: cut, says });
        gone.forEach((x, n) => {
            const under = mine.filter((it) => it.at <= x).pop()!;
            // A card of the lane starts here: in the rhythm a card of its own, and a bell where the stave writes its note again.
            const starts = lane === 'rhythm' ? under.at === x : x === from || x % bar === 0;
            const until = gone[n + 1] ?? to;
            out.push({ at: x, beats: until - x, card: under.card, tied: false, look: starts ? own(f, x) : 'blank', ends: until, says: 0 });
        });
        b = to;
    }
    return out;
}

interface Meant {
    readonly area: LaneArea;
    readonly p: Placed<MeantItem>;
    /** How it is hidden where it stands: a cover's look, the word's alone, or null. */
    readonly look: Hides;
    /** A cover: a card whose picture is hidden. */
    readonly cover: boolean;
    /** It only goes on sounding a note struck before it: tied to the card before it, or written again over a line's end. */
    readonly on: boolean;
    /** Ringed: the card its note is struck on, while the note sounds. */
    readonly now: boolean;
    /** How faded the card is: all of a note's cards together, once the note has ended. */
    readonly fade: number;
    /** How strong its picture is drawn: its fade, and paler where it only goes on. */
    readonly alpha: number;
}

/**
 * The colour a card should be masked in, as the tests' stages name colours (`card-` and a card's name). A cover is one
 * colour in a lane, whatever it hides: the colour of the lane's first note's card, so that a hidden rest is not told
 * from a hidden note by its cover. A word hidden alone is covered in its own card's colour.
 */
function maskMeant(f: BarFrame, m: Meant): string {
    const first = (m.area.lane === 'rhythm' ? f.lanes.rhythm : f.lanes.bells).find((it) => it.card !== REST_CARD);
    return `card-${m.cover ? first?.card ?? REST_CARD : m.p.item.card}`;
}

/** The cards a frame should show: each card of each card lane on the beat's page, sounding, sung or to come. */
function cardsMeant(f: BarFrame, g: LanesGeometry): Meant[] {
    const page = shownPage(g, f.beat, f.lanes.beats);
    const beat = f.beat < 0 ? -1 : Math.min(f.beat, f.lanes.beats - 1);
    return g.areas.filter((a) => a.cards).flatMap((a) => {
        const items = itemsMeant(f, a.lane);
        return placedOn(items, g.layout.perLine, g.layout.perPage, page)
            // A cover stands on the beat it hides and nowhere else: it is not written again over a line's end.
            .filter((p) => p.head || !pictureGone(p.item.look))
            .map((p) => {
                // A card written again over a line's end has its word again, hidden where that beat's word alone is.
                const look = p.head ? p.item.look : wordOnly(own(f, p.from));
                const on = !p.head || p.item.tied;
                // The card its note is struck on: back along the cards tied on.
                let first = p.index;
                while (items[first].tied) first--;
                const fade = beat >= 0 && p.item.ends <= beat ? PAST_OPACITY : 1;
                return { area: a, p, look, cover: pictureGone(look), on, fade, now: beat >= 0 && !on && items[first].at <= beat && beat < p.item.ends, alpha: fade * (on ? TIED.picture : 1) };
            });
    });
}

/**
 * What the stave should show of a page at a frame's stage, read from the tune: a note written up to its first beat whose
 * picture is hidden (the stave writes a note again after each bar line, tied), the bar along its beats stopping there,
 * a rest only where none of its beats is hidden, and a pitch where its word is in sight.
 */
function sceneMeant(f: BarFrame, whole: Scene): Scene {
    const time = f.tune.time;
    const heads = new Set<number>(), ties = new Set<string>(), names = new Set<number>(), holds = new Map<number, number>();
    for (const n of f.tune.notes) {
        if (n.step === null) continue;
        const to = shownTo(f, { from: n.at, to: n.at + n.beats });
        const starts = [n.at];
        for (let b = n.at + 1; b < n.at + n.beats; b++) if (b % time === 0) starts.push(b);
        starts.forEach((start, i) => {
            if (start >= to) return;
            heads.add(start);
            if (i > 0) ties.add(`${starts[i - 1]}-${start}`);
            const end = Math.min(starts[i + 1] ?? n.at + n.beats, to);
            if (end - start > 1) holds.set(start, end - start);
        });
        if (!wordGone(own(f, n.at))) names.add(n.at);
    }
    return {
        ...whole,
        heads: whole.heads.filter((h) => heads.has(h.at)),
        holds: whole.holds.flatMap((h) => {
            const beats = holds.get(h.at);
            if (beats === undefined) return [];
            if (beats === h.beats) return [h];
            const last = boxOf(whole.layout, h.at + beats - 1).rect;
            return [{ ...h, beats, to: last.x + last.width - HOLD.end * STAVE_PAGE.space }];
        }),
        ties: whole.ties.filter((t) => ties.has(t.joins.join('-'))),
        rests: whole.rests.filter((r) => !Array.from({ length: r.beats }, (_, i) => r.at + i).some((b) => pictureGone(own(f, b)))),
        names: whole.names.filter((n) => names.has(n.at)),
    };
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
            // One card ringed in each card lane: the card the note sounding was struck on, through every beat of the note.
            // Where that card is on the page before (a note held over the page's end), no card of the lane is ringed.
            const meant = cardsMeant(f, g).filter((m) => m.now);
            const struckHere = pageOf(g.layout, soundsOf(tune, b).from) === shownPage(g, beat, f.lanes.beats);
            expect(meant.map((m) => m.area.lane), `beat ${beat}`).toEqual(struckHere ? ['rhythm', 'pitch'] : []);
            for (const m of meant) expect(m.p.item.at, `beat ${beat}: the ring is on the card the note is struck on`).toBe(soundsOf(tune, b).from);
            expectRects(rings.map(rectOf), meant.map((m) => cardRect(m, st, g, notation)), `beat ${beat}: the rings`);
            for (const r of rings) expect(r[4]).toBeCloseTo(CARD.corner * g.k, 9);
            // A ring is whole: never in dashes.
            for (const c of calls) if (c.name === 'stroke' && close(c.state.lineWidth as number, RING * g.k) && c.state.strokeStyle === INK) expect(c.state.lineDash).toEqual([]);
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

    it('fades the cards sung, and only those: a note\'s cards together, once it has ended', () => {
        const rhythm = (beat: number) => {
            const f = frame({ beat });
            return cardsDrawn(drawn(f).calls, geo(f)).filter((c) => c.lane === 'rhythm').sort((a, b) => a.cx - b.cx).map((c) => [c.card, Number(c.alpha.toFixed(6))]);
        };
        // Beat 4 of the fixture in the rows: ta and ta-a (beats 0 to 2) are sung. The F sharp struck on beat 3 still sounds:
        // its card is not faded, and the card tied on to it is paler, as it always is. Shh and ta-a are to come.
        expect(rhythm(4)).toEqual([['ta', PAST_OPACITY], ['ta-a', PAST_OPACITY], ['ta', 1], ['ta', TIED.picture], [REST_CARD, 1], ['ta-a', 1]]);
        // On beat 5 the note has ended: both its cards are faded, the one tied on paler still.
        expect(rhythm(5)).toEqual([['ta', PAST_OPACITY], ['ta-a', PAST_OPACITY], ['ta', PAST_OPACITY], ['ta', Number((PAST_OPACITY * TIED.picture).toFixed(6))], [REST_CARD, 1], ['ta-a', 1]]);
        expect([PAST_OPACITY, TIED.picture]).toEqual([0.4, 0.45]);
    });

    it.each(LANES_STYLES)('%s: the ring stays on the card the note was struck on while the beat\'s column moves on, in both card lanes', (style) => {
        // The owner, 22 December 2026: "Keep the sounding card ringed while the yellow beat highlight advances. On held
        // beats, highlight the continuation column rather than creating a duplicate sounding card." The fixture's F sharp
        // is struck on beat 3 and held through beat 4, over the bar line (and, in the grid, over the line's end).
        const at = (beat: number) => {
            const f = frame({ style, beat });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const struck = cardsMeant(f, g).filter((m) => m.p.from === 3);
            return { rings: ringsDrawn(calls, g.k).map(rectOf), struck: struck.map((m) => cardRect(m, st, g, areaOf(g, 'notation'))), lit: litDrawn(calls).map((l) => l.rect) };
        };
        const [three, four] = [at(3), at(4)];
        expect(three.struck).toHaveLength(2);
        expectRects(three.rings, three.struck, 'beat 3: ta and ti, struck');
        expectRects(four.rings, three.rings, 'beat 4: the same two cards, still');
        // The lit columns have moved on: none is where it was.
        four.lit.forEach((r, i) => expect(close(r.x, three.lit[i].x) && close(r.y, three.lit[i].y), `lit column ${i}`).toBe(false));
    });

    it.each(LANES_STYLES)('%s: a card that only goes on from another is paler, with an edge in dashes, and is never ringed', (style) => {
        // "Keep tied continuations visually distinct from fresh attacks": the rhythm's ta tied over the bar line, and in
        // the grid the bell written again at the start of the next line.
        for (const beat of beatsOf(FIXTURE)) {
            const f = frame({ style, beat });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const all = cardsMeant(f, g);
            const on = all.filter((m) => m.on);
            expect(on.map((m) => [m.area.lane, m.p.item.card, m.p.from]), `beat ${beat}`).toEqual(style === 'lanes' ? [['rhythm', 'ta', 4]] : [['rhythm', 'ta', 4], ['pitch', 'ti', 4]]);
            // Its edge: a thin ink line in dashes round its white back, drawn at the card's fade.
            const edges = calls.filter((c) => c.name === 'stroke' && c.state.strokeStyle === INK && (c.state.lineDash as number[]).length > 0 && c.path.length === 1 && c.path[0].op === 'roundRect');
            expectRects(edges.map((c) => rectOf(c.path[0].args)), on.map((m) => cardRect(m, st, g, areaOf(g, 'notation'))), `beat ${beat}: the edges in dashes`);
            edges.forEach((c, i) => {
                expect(c.state.lineWidth).toBeCloseTo(TIED.edge * g.k, 9);
                expect(c.state.lineDash).toEqual(TIED.dash.map((d) => d * g.k));
                expect(c.state.globalAlpha).toBe(on[i].fade);
            });
            // Never ringed, whatever the beat, and paler than the card it goes on from.
            expect(on.some((m) => m.now)).toBe(false);
            const rings = ringsDrawn(calls, g.k).map(rectOf);
            for (const m of on) {
                const r = cardRect(m, st, g, areaOf(g, 'notation'));
                expect(rings.some((x) => close(x.x, r.x) && close(x.y, r.y)), `beat ${beat}: ${m.p.item.card} at ${m.p.from} is not ringed`).toBe(false);
                const pic = cardsDrawn(calls, g).find((c) => c.lane === m.area.lane && close(c.cx, r.x + r.width / 2) && close(c.cy, r.y + r.height / 2))!;
                expect(pic.alpha).toBeCloseTo(m.fade * TIED.picture, 12);
            }
            // The dashes are put back: nothing drawn after an edge is in dashes but the lines between the lanes.
            for (const c of calls) if (c.name === 'stroke' && c.state.strokeStyle === INK && !edges.includes(c)) expect(c.state.lineDash).toEqual([]);
        }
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
                return { rect: { x: x0, y: card.y + card.height / 2 - 4.5 * k, width: x1 - x0, height: 9 * k }, alpha: m.fade * HOLD.alpha * 1.6 };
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
            expect(t.alpha).toBe(b.fade);
            expect(t.path.map((p) => p.op)).toEqual(['moveTo', 'quadraticCurveTo', 'quadraticCurveTo', 'closePath']);
        }
    });

    it('in the grid, draws each tie over the bar line in two halves, out to the end of one line and in from the start of the next', () => {
        // While the note sounds (beat 4) neither half is faded: the card it was struck on is still the one sounding. Once
        // it has ended (beat 5) both are, with their cards.
        for (const [beat, alpha] of [[4, 1], [5, PAST_OPACITY]] as const) {
            const f = frame({ style: 'lanesGrid', beat });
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
                    { x0: out.x + out.width * 0.62, x1: span.to + 4 * k, y: out.y + out.height + 2 * k, alpha },
                    { x0: span.from - 4 * k, x1: into.x + into.width * 0.38, y: into.y + into.height + 2 * k, alpha },
                ];
            });
            const ties = tiesDrawn(calls).sort((a, b) => a.y - b.y || a.x0 - b.x0);
            const want = meant.sort((a, b) => a.y - b.y || a.x0 - b.x0);
            expect(ties, `beat ${beat}`).toHaveLength(4);
            ties.forEach((t, i) => {
                for (const p of ['x0', 'x1', 'y'] as const) expect(t[p]).toBeCloseTo(want[i][p], 9);
                expect(t.alpha, `beat ${beat}`).toBe(want[i].alpha);
            });
            // The half ties stop at the stave's own line's ends: its first box's left, its last box's right.
            const first = boxDrawn(st, 4), last = boxDrawn(st, 3);
            expect(lineSpan(g, notation).from).toBeCloseTo(first.x, 9);
            expect(lineSpan(g, notation).to).toBeCloseTo(last.x + last.width, 9);
        }
    });

    it('draws no tie between cards of different notes', () => {
        const untied = { ...lanesOf(FIXTURE), rhythm: lanesOf(FIXTURE).rhythm.map((i) => ({ ...i, tied: false })) };
        for (const beat of beatsOf(FIXTURE)) {
            // In the grid ti is still held over the line's end, so its two halves stay.
            expect(tiesDrawn(drawn(frame({ lanes: untied, beat })).calls), `rows, beat ${beat}`).toEqual([]);
            expect(tiesDrawn(drawn(frame({ style: 'lanesGrid', lanes: untied, beat })).calls), `grid, beat ${beat}`).toHaveLength(2);
        }
    });

    it.each(LANES_STYLES)('%s: a note held over the page\'s end is written again on the next page, tied in: its column is lit, and no card of the lane is ringed', (style) => {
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
        expect([start.p.from, start.p.beats, start.p.head, start.p.tieIn, start.now, start.on]).toEqual([8, 1, false, true, false, true]);
        // On the first page the bell struck is ringed; on the second no bell is, and nor is a rhythm card: the note was
        // struck on the page before, and what is written again here only goes on from it.
        expect(ringsDrawn(before.calls, before.g.k)).toHaveLength(2);
        expect(ringsDrawn(after.calls, after.g.k)).toEqual([]);
        const k = before.g.k;
        const tieOut = tiesDrawn(before.calls).find((t) => close(t.x1, before.span.to + 4 * k));
        const tieIn = tiesDrawn(after.calls).find((t) => close(t.x0, after.span.from - 4 * k));
        expect(tieOut && tieIn).toBeTruthy();
        // The stave on the second page starts at the bar, and the lit column is its first box.
        expect(after.st.scene.page).toBe(1);
        expectRects([litDrawn(after.calls)[1].rect], [boxDrawn(after.st, 8)], 'the second page\'s first box lit');
        // The bell says its note's whole length where it is struck, a minim, though only one of its beats is on that
        // page; written again on the next, it has no badge: it is no new note.
        expect(before.badges.at(-1)).toBe(2);
        expect([before.badges.length, after.badges.length]).toEqual([before.bells.length, after.bells.length - 1]);
    });
});

// ---- A bell's length ----

describe('a bell says how long it is held; a rest does not', () => {
    it.each(CASES)('%s, %s at %i x %i: a badge on every bell where it is struck, with its note\'s whole length, and none on a bell written again, a Shh or in the rhythm lane', (style, name, w, h) => {
        const tune = TUNES[name];
        for (const beat of beatsOf(tune)) {
            vi.mocked(drawNoteBadge).mockClear();
            const f = frame({ style, tune, beat });
            const g = geo(f, w, h);
            const { calls } = drawn(f, w, h);
            const st = staveDrawn(calls)!;
            const bells = cardsMeant(f, g).filter((m) => m.area.lane === 'pitch' && m.p.item.card !== REST_CARD && !m.on);
            const got = vi.mocked(drawNoteBadge).mock.calls.map(([, beats, x, y, bw, bh]) => [beats, x, y, bw, bh].map((v) => Number(v.toFixed(6))));
            expect(got, `beat ${beat}`).toEqual(bells.map((m) => {
                const r = cardRect(m, st, g, areaOf(g, 'notation'));
                const inset = r.width * INSET, side = r.width - 2 * inset;
                const [x, y] = [r.x + inset, r.y + inset];
                return [soundsOf(tune, m.p.item.at).to - m.p.item.at, x + side * 0.115, y + side * 0.115, side * 0.2, side * 0.2].map((v) => Number(v.toFixed(6)));
            }));
        }
    });

    it('the fixture\'s bells: a crotchet, then minims; ti a minim in the grid as in the rows, though its line holds one beat of it', () => {
        // "One bell per sounding note": the bell says its note's length, not how much of it its line holds, and the bell
        // written again on the next line says nothing.
        const lengths = (style: LanesStyle) => {
            vi.mocked(drawNoteBadge).mockClear();
            drawn(frame({ style }));
            return vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats);
        };
        expect(lengths('lanes')).toEqual([1, 2, 2, 2]);
        expect(lengths('lanesGrid')).toEqual([1, 2, 2, 2]);
    });

    it('draws no badge where every beat is a rest', () => {
        const rests: LaneItem[] = Array.from({ length: 4 }, (_, b) => ({ card: REST_CARD, at: b, beats: 1, tied: false }));
        drawn(frame({ tune: tuneFrom([[null, 1], [null, 1], [null, 1], [null, 1]]), lanes: { rhythm: rests, bells: rests, beats: 4 }, beat: 1 }));
        expect(drawNoteBadge).not.toHaveBeenCalled();
    });
});

// ---- A card's corners ----

describe('a card\'s picture has round corners, nested in the card\'s own', () => {
    /** The clips a call was drawn in, innermost last. */
    const clipsOf = (c: Call) => c.state.clips as readonly (readonly PathOp[])[];
    /** The clip a card's picture is cut to: a rectangle with round corners, as [x, y, width, height, corner]. */
    const cornersOf = (c: Call): readonly number[] => {
        const inner = clipsOf(c).at(-1)!;
        expect(inner.map((o) => o.op), 'one rectangle with round corners').toEqual(['roundRect']);
        return inner[0].args;
    };
    const pictures = (calls: readonly Call[]) => calls.filter((c) => c.name === 'drawImage' && nameOf(c.args[0]).startsWith('card:'));
    const BIG = [[640, 360], [1280, 720], [1920, 1080]] as const;

    it.each(LANES_STYLES)('%s: every card\'s picture is cut to its own square with round corners, the white edge as wide round a corner as along a side, at every size', (style) => {
        for (const name of Object.keys(TUNES)) for (const [w, h] of BIG) for (const beat of beatsOf(TUNES[name])) {
            const f = frame({ style, tune: TUNES[name], beat });
            const g = geo(f, w, h);
            const got = pictures(drawn(f, w, h).calls);
            expect(got.length, `${name}, beat ${beat}: cards are drawn`).toBeGreaterThan(0);
            for (const c of got) {
                const [x, y, dw, dh] = c.args.slice(1) as number[];
                const [cx, cy, cw, ch, corner] = cornersOf(c);
                expect([cx, cy, cw, ch].map((v) => Number(v.toFixed(6))), 'the clip is the picture\'s square').toEqual([x, y, dw, dh].map((v) => Number(v.toFixed(6))));
                // The card is its picture and a white edge each side, INSET of the card wide; its own corner is CARD.corner.
                const card = dw / (1 - 2 * INSET);
                expect(corner, 'the card\'s corner less its edge: the two corners are about one middle').toBeCloseTo(CARD.corner * g.k - card * INSET, 9);
                expect(corner, 'round, at a size a video is drawn at').toBeGreaterThan(1.5 * g.k);
                expect(corner, 'and less round than the card, which is outside it').toBeLessThan(CARD.corner * g.k);
            }
        }
    });

    it('the corners are cut on the frame for each card and lifted after it: nothing else is cut by them', () => {
        for (const style of LANES_STYLES) {
            const f = frame({ style, beat: 3 });
            const r = drawn(f);
            const round = (c: Call) => clipsOf(c).some((clip) => clip.some((o) => o.op === 'roundRect'));
            const cut = r.calls.filter(round);
            // What is drawn in a card's corners: its picture, and a bell's length. (No cover: no stage.)
            const drawing = cut.filter((c) => ['drawImage', 'fill', 'stroke', 'fillRect', 'fillText'].includes(c.name));
            expect(drawing.filter((c) => c.name === 'drawImage').length, 'every picture').toBe(pictures(r.calls).length);
            for (const c of drawing) {
                const [x, y, w, h] = cornersOf(c);
                const at = c.name === 'drawImage' ? (c.args.slice(1, 3) as number[]) : c.path[0]?.args ?? [];
                expect(within(at[0], at[1], { x: x - 1e-6, y: y - 1e-6, width: w + 2e-6, height: h + 2e-6 }), `${c.name} at ${at[0]}, ${at[1]} is in the card it is cut to`).toBe(true);
            }
            // Each card's white back, its ring and its ties are drawn with the lane's clip alone, whichever card came before.
            const backs = r.calls.filter((c) => c.name === 'fill' && c.state.fillStyle === '#ffffff' && c.path.length === 1 && c.path[0].op === 'roundRect' && c.path[0].args[4] === CARD.corner * 2);
            expect(backs.length, 'a white back for every card').toBe(pictures(r.calls).length);
            for (const c of backs) expect(clipsOf(c).map((clip) => clip.map((o) => o.op)), 'a card\'s back').toEqual([['rect']]);
            const ties = r.calls.filter((c) => c.name === 'fill' && c.path.some((o) => o.op === 'quadraticCurveTo'));
            expect(ties.length, 'the fixture ties two cards').toBeGreaterThan(0);
            for (const c of ties) expect(clipsOf(c).map((clip) => clip.map((o) => o.op)), 'a tie').toEqual([['rect']]);
            expect(r.state().clips, 'and none is left on the context').toEqual([]);
        }
    });

    it('a bell\'s length is drawn in its card\'s corners, with its picture', () => {
        const f = frame({ style: 'lanes', beat: 0 });
        const { calls } = drawn(f);
        // The badge's own back: a white rectangle whose corners are 0.22 of its height (src/teach/note-badge.ts).
        const badges = calls.filter((c) => c.name === 'fill' && c.path.length === 1 && c.path[0].op === 'roundRect' && close(c.path[0].args[4], c.path[0].args[3] * 0.22));
        expect(badges, 'the fixture\'s four bells').toHaveLength(4);
        for (const b of badges) {
            const [x, y, side] = cornersOf(b);
            const [bx, by, bw] = b.path[0].args;
            expect([bx, by, bw].map((v) => Number(v.toFixed(6))), 'in the picture\'s top left corner').toEqual([x + side * 0.115, y + side * 0.115, side * 0.2].map((v) => Number(v.toFixed(6))));
        }
    });

    it.each(LANES_STYLES)('%s: a cover is drawn in the corners of the card it covers, on the frame and on a layer alike', (style) => {
        for (const layered of [false, true]) {
            const layers: ReturnType<typeof recorder>[] = [];
            const stage: LanesStage = {
                ...stageOf([0, 1, 2, 3, 4, 5, 6, 7], (b) => (['blank', 'symbol', 'word'] as const)[b % 3]),
                layer: layered ? () => { const l = recorder({ name: `layer:${layers.length}` }); layers.push(l); return l.ctx; } : () => null,
            };
            vi.mocked(drawContentMask).mockClear();
            const f = frame({ style, beat: 2, stage });
            const r = drawn(f);
            const g = geo(f);
            const all = [...r.calls, ...layers.flatMap((l) => l.calls)];
            // The masks asked for over cards (the stave's are on its boxes), and where: each on a picture's square.
            const side = areaOf(g, 'rhythm').cards!.side * (1 - 2 * INSET);
            const asked = vi.mocked(drawContentMask).mock.calls.filter(([, colour]) => String(colour).startsWith('card-'));
            expect(asked.length, 'a card is covered').toBeGreaterThan(0);
            for (const [ctx, , dx, dy, dw, dh] of asked) {
                expect([dw, dh].map((v) => Number(v.toFixed(6)))).toEqual([side, side].map((v) => Number(v.toFixed(6))));
                // The mask's own drawing: a fill in its colour, on the context it was given.
                const fills = all.filter((c) => c.name === 'fill' && String(c.state.fillStyle).startsWith('card-') && within(c.path[0].args[0], c.path[0].args[1], { x: dx, y: dy, width: dw, height: dh }));
                const own = fills.filter((c) => (layered ? layers.some((l) => l.ctx === ctx && l.calls.includes(c)) : r.calls.includes(c)));
                expect(own.length, 'the cover is drawn').toBeGreaterThan(0);
                for (const c of own) {
                    const [x, y, w, h, corner] = cornersOf(c);
                    expect([x, y, w, h].map((v) => Number(v.toFixed(6))), 'in the corners of its own card').toEqual([dx, dy, dw, dh].map((v) => Number(v.toFixed(6))));
                    expect(corner).toBeCloseTo(CARD.corner * g.k - (dw / (1 - 2 * INSET)) * INSET, 9);
                }
            }
            for (const l of layers) expect([l.open(), l.unmatched(), l.state().clips], 'a layer is handed back with nothing cut').toEqual([0, 0, []]);
            expect(r.state().clips).toEqual([]);
        }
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

describe('a note is struck once: which beat, how long, and which of its cards is the one sounding', () => {
    const lanes = lanesOf(FIXTURE);

    it('noteEndOf: a card\'s own end, or the end of the last card tied on to it', () => {
        // The rhythm: ta 0, ta-a 1, ta 3 tied to ta 4, Shh 5, ta-a 6.
        expect(lanes.rhythm.map((_, i) => noteEndOf(lanes.rhythm, i))).toEqual([1, 3, 5, 5, 6, 8]);
        // A bell is one card a note.
        expect(lanes.bells.map((_, i) => noteEndOf(lanes.bells, i))).toEqual([1, 3, 5, 6, 8]);
        // Three beats, said ta-a tied to ta: the note ends with the ta.
        const waltz = lanesOf(TUNES.waltz).rhythm;
        const dotted = waltz.findIndex((c) => c.card === 'ta-a' && waltz[waltz.indexOf(c) + 1]?.tied);
        expect(noteEndOf(waltz, dotted)).toBe(waltz[dotted].at + 3);
    });

    it('stateOf: the card struck sounds through all of its note; a card that goes on is never the one sounding; all are sung together', () => {
        const rows = placedOn(lanes.rhythm, 8, 8, 0);
        const [struck, tiedOn] = [rows.find((p) => p.from === 3)!, rows.find((p) => p.from === 4)!];
        expect([goesOn(struck), goesOn(tiedOn)]).toEqual([false, true]);
        expect([-1, 2, 3, 4, 5].map((b) => stateOf(struck, b, lanes.rhythm))).toEqual(['next', 'next', 'now', 'now', 'past']);
        expect([-1, 2, 3, 4, 5].map((b) => stateOf(tiedOn, b, lanes.rhythm))).toEqual(['next', 'next', 'next', 'next', 'past']);
        // A bell held over a line's end, in lines of a bar: the part on its own line is the bell struck; the part written again is not.
        const [head, again] = placedOn(lanes.bells, 4, 8, 0).filter((p) => p.item.card === 'ti');
        expect([head.head, again.head, goesOn(head), goesOn(again)]).toEqual([true, false, false, true]);
        expect([3, 4, 5].map((b) => stateOf(head, b, lanes.bells))).toEqual(['now', 'now', 'past']);
        expect([3, 4, 5].map((b) => stateOf(again, b, lanes.bells))).toEqual(['next', 'next', 'past']);
        // A rest is its own beat.
        const shh = rows.find((p) => p.item.card === REST_CARD)!;
        expect([4, 5, 6].map((b) => stateOf(shh, b, lanes.rhythm))).toEqual(['next', 'now', 'past']);
    });

});

// ---- What a stage shows ----

/** A stage that hides `hidden`, each beat in the look `mode` gives it, with no layer: a hidden card is masked on the frame. */
const stageOf = (hidden: readonly number[], mode: Look | ((b: number) => Look) = 'blank'): LanesStage => ({
    hidden: (b) => hidden.includes(b),
    mode: typeof mode === 'function' ? mode : () => mode,
    wordBand: 0.3,
    boxColour: (b) => `box-${b}`,
    cardColour: (id) => `card-${id}`,
    layer: () => null,
});
/** The look of each beat, for stagedItems and stagedScene. */
const looks = (by: Readonly<Record<number, Look>>) => (b: number): Hides => by[b] ?? null;

describe('a stage\'s looks, and the beat a note is drawn up to', () => {
    it('lookAt: the look chosen for a hidden beat; null for a beat in sight, and with no stage', () => {
        const stage = stageOf([3, 4], (b) => (b === 3 ? 'symbol' : 'word'));
        expect(BEATS8.map((b) => lookAt(stage, b))).toEqual([null, null, null, 'symbol', 'word', null, null, null]);
        expect(BEATS8.map((b) => lookAt(undefined, b))).toEqual(Array(8).fill(null));
        // A look covers the picture, the word, or both.
        expect([coversPicture('blank'), coversPicture('word'), coversPicture('symbol'), coversPicture(null)]).toEqual([true, true, false, false]);
        expect([coversWord('blank'), coversWord('symbol'), coversWord('word'), coversWord(null)]).toEqual([true, true, false, false]);
    });

    it('cutBeats: each beat\'s note\'s first beat whose picture is hidden, or Infinity; a silent beat is a note of its own', () => {
        const I = Infinity;
        // The fixture: G on 0; A on 1 and 2; F sharp on 3 and 4; a rest on 5; G on 6 and 7.
        const cut = (by: Readonly<Record<number, Look>>, tune = FIXTURE, beats = 8) => cutBeats(tune, beats, looks(by));
        expect(cut({})).toEqual([I, I, I, I, I, I, I, I]);
        // The beat a note is struck on: all of the note is cut there.
        expect(cut({ 3: 'blank' })).toEqual([I, I, I, 3, 3, I, I, I]);
        expect(cut({ 3: 'word' })).toEqual([I, I, I, 3, 3, I, I, I]);
        // A later beat of it: the note is drawn up to there, and each of its beats says so.
        expect(cut({ 4: 'blank' })).toEqual([I, I, I, 4, 4, I, I, I]);
        expect(cut({ 2: 'word' })).toEqual([I, 2, 2, I, I, I, I, I]);
        // Both: the first.
        expect(cut({ 3: 'word', 4: 'blank' })).toEqual([I, I, I, 3, 3, I, I, I]);
        // A hidden word cuts nothing.
        expect(cut({ 1: 'symbol', 3: 'symbol', 4: 'symbol' })).toEqual([I, I, I, I, I, I, I, I]);
        // A rest, written in the tune or filling its last bar, is a note of its own.
        expect(cut({ 5: 'blank' })).toEqual([I, I, I, I, I, 5, I, I]);
        expect(cut({ 2: 'blank', 3: 'blank' }, tuneFrom([[0, 2], [null, 1]]), 4)).toEqual([I, I, 2, 3]);
        // No further than the beats asked for, and none for none.
        expect(cut({ 4: 'blank' }, FIXTURE, 4)).toEqual([I, I, I, I]);
        expect(cut({ 3: 'blank' }, FIXTURE, 0)).toEqual([]);
    });
});

describe('stagedItems: a lane\'s cards as a stage shows them', () => {
    const lanes = lanesOf(FIXTURE);
    /** A lane's staged cards as [card, at, beats, tied, hides, says] rows (says only where it is given), so a failure shows the lane. */
    const rows = (items: readonly LaneItem[], by: Readonly<Record<number, Look>>, bar: number, oneCard: boolean) =>
        stagedItems(items, looks(by), bar, oneCard).map((it) => [it.card, it.at, it.beats, it.tied, it.hides, ...(it.says === undefined ? [] : [it.says])]);
    const rhythm = (by: Readonly<Record<number, Look>>) => rows(lanes.rhythm, by, 4, false);
    const bells = (by: Readonly<Record<number, Look>>) => rows(lanes.bells, by, 4, true);
    // The fixture's rhythm: ta 0, ta-a 1 and 2, ta 3 tied over the bar line to ta 4, Shh 5, ta-a 6 and 7. Its bells: do, re, ti (3 and 4), Shh, do.
    const R = { ta0: ['ta', 0, 1, false, null], taa1: ['ta-a', 1, 2, false, null], ta3: ['ta', 3, 1, false, null], ta4: ['ta', 4, 1, true, null], shh: [REST_CARD, 5, 1, false, null], taa6: ['ta-a', 6, 2, false, null] };
    const B = { do0: ['do', 0, 1, false, null], re: ['re', 1, 2, false, null], ti: ['ti', 3, 2, false, null], shh: [REST_CARD, 5, 1, false, null], do6: ['do', 6, 2, false, null] };

    it('with nothing hidden, the lane\'s cards as they are', () => {
        expect(rhythm({})).toEqual([R.ta0, R.taa1, R.ta3, R.ta4, R.shh, R.taa6]);
        expect(bells({})).toEqual([B.do0, B.re, B.ti, B.shh, B.do6]);
        expect(stagedItems([], looks({ 0: 'blank' }), 4, false)).toEqual([]);
    });

    it('a word hidden alone: the card that starts on that beat has its word covered, and nothing else changes', () => {
        expect(rhythm({ 3: 'symbol', 4: 'symbol', 5: 'symbol' })).toEqual([R.ta0, R.taa1, ['ta', 3, 1, false, 'symbol'], ['ta', 4, 1, true, 'symbol'], [REST_CARD, 5, 1, false, 'symbol'], R.taa6]);
        // One bell a note: no card of the bells starts on beat 4, so there is no word there to cover.
        expect(bells({ 3: 'symbol', 4: 'symbol' })).toEqual([B.do0, B.re, ['ti', 3, 2, false, 'symbol'], B.shh, B.do6]);
        // Nor on a beat a card is only held through.
        expect(rhythm({ 2: 'symbol' })).toEqual([R.ta0, R.taa1, R.ta3, R.ta4, R.shh, R.taa6]);
    });

    it('the beat a note is struck on hidden: one cover there, in that beat\'s look, drawn for all of the note; nothing else of the note', () => {
        for (const look of ['blank', 'word'] as const) {
            // The F sharp: the card tied on, on beat 4, is not shown, and nor is anything else in its place.
            expect(rhythm({ 3: look })).toEqual([R.ta0, R.taa1, ['ta', 3, 2, false, look], R.shh, R.taa6]);
            expect(bells({ 3: look })).toEqual([B.do0, B.re, ['ti', 3, 2, false, look], B.shh, B.do6]);
            // The A, a minim in its bar: the same.
            expect(rhythm({ 1: look })).toEqual([R.ta0, ['ta-a', 1, 2, false, look], R.ta3, R.ta4, R.shh, R.taa6]);
            // A rest is hidden as a note is.
            expect(rhythm({ 5: look })).toEqual([R.ta0, R.taa1, R.ta3, R.ta4, [REST_CARD, 5, 1, false, look], R.taa6]);
            expect(bells({ 5: look })).toEqual([B.do0, B.re, B.ti, [REST_CARD, 5, 1, false, look], B.do6]);
        }
    });

    it('the tied half of a note hidden: the note is drawn up to there as a note of its own, untied; a cover on the hidden beat', () => {
        for (const look of ['blank', 'word'] as const) {
            // The rhythm's ta on beat 3 is a ta and no more; the card tied on is the cover, tied to nothing.
            expect(rhythm({ 4: look })).toEqual([R.ta0, R.taa1, R.ta3, ['ta', 4, 1, false, look], R.shh, R.taa6]);
            // The bell is cut where the stave cuts its note, at the bar line: a bell of one beat (which its badge says, being
            // all it is drawn for), and a cover where the stave writes the note again.
            expect(bells({ 4: look })).toEqual([B.do0, B.re, ['ti', 3, 1, false, null], ['ti', 4, 1, false, look], B.shh, B.do6]);
        }
    });

    it('both halves hidden: a cover on each, each in its own beat\'s look, each drawn for its own beat', () => {
        expect(rhythm({ 3: 'word', 4: 'blank' })).toEqual([R.ta0, R.taa1, ['ta', 3, 1, false, 'word'], ['ta', 4, 1, false, 'blank'], R.shh, R.taa6]);
        expect(bells({ 3: 'word', 4: 'blank' })).toEqual([B.do0, B.re, ['ti', 3, 1, false, 'word'], ['ti', 4, 1, false, 'blank'], B.shh, B.do6]);
        // The struck beat's picture in sight, its word hidden; the tied half hidden: the note is cut at the tied half.
        expect(rhythm({ 3: 'symbol', 4: 'blank' })).toEqual([R.ta0, R.taa1, ['ta', 3, 1, false, 'symbol'], ['ta', 4, 1, false, 'blank'], R.shh, R.taa6]);
        // The struck beat hidden, the tied half's word hidden: nothing of the tied half is shown, so nothing is covered there.
        expect(rhythm({ 3: 'blank', 4: 'symbol' })).toEqual([R.ta0, R.taa1, ['ta', 3, 2, false, 'blank'], R.shh, R.taa6]);
    });

    it('a beat a card is only held through hidden: the card ends there, and a blank cover stands on the beat whatever its look', () => {
        for (const look of ['blank', 'word'] as const) {
            // The A's second beat. The card is still ta-a, drawn for one beat: its picture says its length, its bar would
            // run into the cover. No word is written on a beat a card is held through, so the cover is blank.
            expect(rhythm({ 2: look })).toEqual([R.ta0, ['ta-a', 1, 1, false, null], ['ta-a', 2, 1, false, 'blank'], R.ta3, R.ta4, R.shh, R.taa6]);
            // The bell says a minim still, as the note on the stave does: `says`, where it is not the beats drawn.
            expect(bells({ 2: look })).toEqual([B.do0, ['re', 1, 1, false, null, 2], ['re', 2, 1, false, 'blank'], B.ti, B.shh, B.do6]);
        }
    });

    it('a note of three beats, said ta-a tied to ta: the ta hidden is a cover in its look; the bell, which the stave writes once, has a blank one', () => {
        // The waltz's dotted minim fills its second bar: beats 3, 4 and 5.
        const waltz = lanesOf(TUNES.waltz);
        const dotted = waltz.rhythm.findIndex((c) => c.card === 'ta-a' && waltz.rhythm[waltz.rhythm.indexOf(c) + 1]?.tied);
        expect([waltz.rhythm[dotted].at, waltz.rhythm[dotted + 1].at, waltz.rhythm[dotted + 1].card]).toEqual([3, 5, 'ta']);
        const bell = waltz.bells.find((c) => c.at === 3)!;
        const of = (items: readonly LaneItem[], by: Readonly<Record<number, Look>>, oneCard: boolean) => rows(items, by, 3, oneCard).filter((r) => (r[1] as number) >= 3 && (r[1] as number) < 6);
        expect(of(waltz.rhythm, { 5: 'word' }, false)).toEqual([['ta-a', 3, 2, false, null], ['ta', 5, 1, false, 'word']]);
        expect(of(waltz.bells, { 5: 'word' }, true)).toEqual([[bell.card, 3, 2, false, null, 3], [bell.card, 5, 1, false, 'blank']]);
        // Its second beat hidden: the ta-a ends there, a blank cover there, and the ta tied on is not shown.
        expect(of(waltz.rhythm, { 4: 'word' }, false)).toEqual([['ta-a', 3, 1, false, null], ['ta-a', 4, 2, false, 'blank']]);
        expect(of(waltz.bells, { 4: 'word' }, true)).toEqual([[bell.card, 3, 1, false, null, 3], [bell.card, 4, 2, false, 'blank']]);
    });

    it('a note over two bar lines: cut at its first hidden beat; a cover on each hidden beat after it, and nothing else', () => {
        // Four beats from beat 1 in 2/4: the stave writes it on beats 1, 2 (a minim) and 4, tied; the rhythm says ta, ta-a, ta.
        const cross = lanesOf(TUNES.cross);
        expect(cross.rhythm.map((c) => [c.card, c.at, c.beats, c.tied])).toEqual([['ta', 0, 1, false], ['ta', 1, 1, false], ['ta-a', 2, 2, true], ['ta', 4, 1, true], [REST_CARD, 5, 1, false]]);
        const bell = cross.bells[1].card;
        expect([cross.bells[1].at, cross.bells[1].beats]).toEqual([1, 4]);
        const of = (items: readonly LaneItem[], by: Readonly<Record<number, Look>>, oneCard: boolean) => rows(items, by, 2, oneCard).filter((r) => (r[1] as number) >= 1 && (r[1] as number) < 5);
        // Its middle, on beat 2: a ta, then a cover drawn to the note's end; the ta on beat 4, which would be a note struck
        // there if it were drawn alone, is not shown.
        expect(of(cross.rhythm, { 2: 'word' }, false)).toEqual([['ta', 1, 1, false, null], ['ta-a', 2, 3, false, 'word']]);
        expect(of(cross.bells, { 2: 'word' }, true)).toEqual([[bell, 1, 1, false, null], [bell, 2, 3, false, 'word']]);
        // Its middle and its end: a cover on each.
        expect(of(cross.rhythm, { 2: 'word', 4: 'blank' }, false)).toEqual([['ta', 1, 1, false, null], ['ta-a', 2, 2, false, 'word'], ['ta', 4, 1, false, 'blank']]);
        expect(of(cross.bells, { 2: 'word', 4: 'blank' }, true)).toEqual([[bell, 1, 1, false, null], [bell, 2, 2, false, 'word'], [bell, 4, 1, false, 'blank']]);
        // Its end alone: the note in sight up to there, its cards still tied to each other; the bell says three beats.
        expect(of(cross.rhythm, { 4: 'blank' }, false)).toEqual([['ta', 1, 1, false, null], ['ta-a', 2, 2, true, null], ['ta', 4, 1, false, 'blank']]);
        expect(of(cross.bells, { 4: 'blank' }, true)).toEqual([[bell, 1, 3, false, null], [bell, 4, 1, false, 'blank']]);
        // The second beat of its middle, which no card starts on: the minim before it in sight, a blank cover, and no more.
        expect(of(cross.rhythm, { 3: 'word' }, false)).toEqual([['ta', 1, 1, false, null], ['ta-a', 2, 1, true, null], ['ta-a', 3, 2, false, 'blank']]);
        expect(of(cross.bells, { 3: 'word' }, true)).toEqual([[bell, 1, 2, false, null, 3], [bell, 3, 2, false, 'blank']]);
    });
});

describe('stagedScene: a page\'s stave as a stage shows it', () => {
    const g = lanesGeometry('lanes', 1280, 720, 4, keyOfTune(FIXTURE));
    const whole = laneScene(FIXTURE, g, 0, 8);
    const staged = (by: Readonly<Record<number, Look>>, scene = whole, tune = FIXTURE, beats = 8) => stagedScene(scene, looks(by), cutBeats(tune, beats, looks(by)));
    const heads = (s: Scene) => s.heads.map((h) => h.at);

    it('is the page as it is where nothing is hidden', () => {
        expect(staged({})).toEqual(whole);
        // The fixture on one line: a head in each box a note is written in (the F sharp twice, tied over the bar line),
        // a bar along the A's and the last G's second beats, one tie, one rest, and four pitches.
        expect([heads(whole), whole.holds.map((h) => [h.at, h.beats]), whole.ties.map((t) => t.joins), whole.rests.map((r) => r.at), whole.names.map((n) => n.at)])
            .toEqual([[0, 1, 3, 4, 6], [[1, 2], [6, 2]], [[3, 4]], [5], [0, 1, 3, 6]]);
    });

    it('leaves out a hidden picture\'s note, the bar along its beats and its rest, and keeps the pitch where the word is in sight', () => {
        const s = staged({ 1: 'word', 5: 'word' });
        expect([heads(s), s.holds.map((h) => h.at), s.rests, s.names.map((n) => n.at)]).toEqual([[0, 3, 4, 6], [6], [], [0, 1, 3, 6]]);
        // The staves, their boxes and the tie between two notes in sight are as they were.
        expect([s.staves, s.boxes, s.ties]).toEqual([whole.staves, whole.boxes, whole.ties]);
    });

    it('leaves out the pitch where the word is hidden, and nothing of the picture', () => {
        const s = staged({ 1: 'symbol', 3: 'symbol' });
        expect(s.names.map((n) => n.at)).toEqual([0, 6]);
        expect({ ...s, names: whole.names }).toEqual(whole);
    });

    it('leaves out both where both are hidden', () => {
        const s = staged({ 1: 'blank' });
        expect([heads(s), s.holds.map((h) => h.at), s.names.map((n) => n.at)]).toEqual([[0, 3, 4, 6], [6], [0, 3, 6]]);
    });

    it('the beat a note is struck on hidden: nothing of the note is written, in the next box either, and no tie', () => {
        for (const look of ['blank', 'word'] as const) {
            const s = staged({ 3: look });
            expect([heads(s), s.ties]).toEqual([[0, 1, 6], []]);
        }
        expect(staged({ 3: 'symbol' }).heads).toEqual(whole.heads);
    });

    it('the tied half hidden: the note is written up to there, and no tie reaches the cover', () => {
        const s = staged({ 4: 'blank' });
        expect([heads(s), s.ties, s.names.map((n) => n.at)]).toEqual([[0, 1, 3, 6], [], [0, 1, 3, 6]]);
        // A word hidden on either beat leaves the tie: the pictures say all they said.
        expect(staged({ 3: 'symbol', 4: 'symbol' }).ties).toEqual(whole.ties);
    });

    it('a beat a note is held through hidden: its bar stops before that box, or is not drawn where no box is left for it', () => {
        // The A, a minim: its bar runs through beat 2 alone.
        expect(staged({ 2: 'blank' }).holds.map((h) => h.at)).toEqual([6]);
        expect(heads(staged({ 2: 'blank' }))).toEqual([0, 1, 3, 4, 6]);
        // A semibreve: its bar runs through beats 1, 2 and 3.
        const tune = tuneFrom([[0, 4]]);
        const scene = laneScene(tune, lanesGeometry('lanes', 1280, 720, 4, keyOfTune(tune)), 0, 4);
        const [bar] = scene.holds;
        expect([bar.at, bar.beats]).toEqual([0, 4]);
        const cut = (b: number) => staged({ [b]: 'blank' }, scene, tune, 4).holds;
        expect(cut(1)).toEqual([]);
        for (const b of [2, 3]) {
            const [short] = cut(b);
            const last = boxOf(scene.layout, b - 1).rect;
            expect([short.at, short.beats, short.from, short.y]).toEqual([0, b, bar.from, bar.y]);
            // As far into its last box as the whole bar is into its own.
            expect(short.to).toBeCloseTo(last.x + last.width - HOLD.end * STAVE_PAGE.space, 9);
            expect(short.to).toBeLessThan(bar.to);
        }
        expect(cut(0)).toEqual([]);
    });

    it('a note over two bar lines: written up to its first hidden beat, tied only among what is written', () => {
        const tune = TUNES.cross;
        const scene = laneScene(tune, lanesGeometry('lanes', 1280, 720, 2, keyOfTune(tune)), 0, 6);
        expect([heads(scene), scene.ties.map((t) => t.joins), scene.holds.map((h) => [h.at, h.beats])]).toEqual([[0, 1, 2, 4], [[1, 2], [2, 4]], [[2, 2]]]);
        const of = (by: Readonly<Record<number, Look>>) => {
            const s = staged(by, scene, tune, 6);
            return [heads(s), s.ties.map((t) => t.joins), s.holds.map((h) => [h.at, h.beats])];
        };
        expect(of({ 2: 'blank' })).toEqual([[0, 1], [], []]);
        expect(of({ 4: 'blank' })).toEqual([[0, 1, 2], [[1, 2]], [[2, 2]]]);
        expect(of({ 3: 'blank' })).toEqual([[0, 1, 2], [[1, 2]], []]);
        expect(of({ 1: 'word' })).toEqual([[0], [], []]);
    });

    it('leaves out a rest that is silent through a hidden beat, though it is written in another box', () => {
        // A bar of rest after a note: one rest for the whole bar, drawn in the bar's middle.
        const tune = tuneFrom([[0, 4], [null, 1], [null, 1], [null, 1], [null, 1], [0, 1]]);
        const scene = laneScene(tune, lanesGeometry('lanes', 1280, 720, 4, keyOfTune(tune)), 0, 8);
        expect(scene.rests.map((r) => [r.at, r.beats])).toEqual([[4, 4]]);
        expect(staged({ 6: 'blank' }, scene, tune).rests).toEqual([]);
        expect(staged({ 6: 'symbol' }, scene, tune).rests).toEqual(scene.rests);
        expect(staged({ 2: 'blank' }, scene, tune).rests).toEqual(scene.rests);
    });
});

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

describe('a stage: a cover on each beat it hides, in every lane, and a note drawn only up to its first hidden beat', () => {
    /** The layers the stage was asked for, each a recording context of its own, in the order asked for. */
    let layers: { r: ReturnType<typeof recorder>; width: number; height: number }[] = [];
    beforeEach(() => {
        layers = [];
    });
    /**
     * Every other beat hidden; beat 3 keeps its picture, hiding its word. In the fixture that is the A (struck on beat 1),
     * the F sharp (struck on beat 3) in the look that keeps the picture, the rest (beat 5), and the last G's second beat
     * (beat 7), which its cards are only held through.
     */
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
    /** The masks asked for as [colour, look] rows, in order of colour. */
    const masked = () => masks().map((m) => [m.colour, m.mode]).sort();
    /** Where a layer was laid on the frame: the drawImage of its canvas. */
    const laidOf = (calls: readonly Call[], layer: (typeof layers)[number]) => calls.filter((c) => c.name === 'drawImage' && c.args[0] === layer.r.ctx.canvas);

    /**
     * Stages to try on every tune: by the bar, by the beat, by a look each, and none. A hidden card is masked on the frame
     * (no layer), so every card drawn can be read from the frame.
     */
    const STAGES: Readonly<Record<string, (tune: StaveTune) => LanesStage>> = {
        'every other beat a blank tile, beat 3 its picture only': () => ({ ...STAGE, layer: () => null }),
        'the first beat of every bar a blank tile': (tune) => ({ ...STAGE, hidden: (b) => b % tune.time === 0, mode: () => 'blank', layer: () => null }),
        'the last beat of every bar, word only': (tune) => ({ ...STAGE, hidden: (b) => b % tune.time === tune.time - 1, mode: () => 'word', layer: () => null }),
        'every beat, in each look in turn': () => ({ ...STAGE, hidden: () => true, mode: (b) => (['blank', 'symbol', 'word'] as const)[b % 3], layer: () => null }),
        'two beats in three, word only then picture only': () => ({ ...STAGE, hidden: (b) => b % 3 !== 0, mode: (b) => (b % 3 === 1 ? 'word' : 'symbol'), layer: () => null }),
        'no beat': () => ({ ...STAGE, hidden: () => false, layer: () => null }),
    };
    const SWEEP = LANES_STYLES.flatMap((style) => Object.keys(TUNES).flatMap((tune) => Object.keys(STAGES).map((stage) => [style, tune, stage] as const)));

    it.each(SWEEP)('%s, %s, %s: every lane shows what the tune and the stage say, beat by beat', (style, name, stageName) => {
        const tune = TUNES[name];
        const stage = STAGES[stageName](tune);
        const names = new Set(tune.notes.filter((n) => n.step !== null).map((n) => n.at));
        for (const beat of beatsOf(tune)) {
            vi.mocked(drawContentMask).mockClear();
            vi.mocked(drawNoteBadge).mockClear();
            const f = frame({ style, tune, beat, stage });
            const g = geo(f);
            const k = g.k;
            const { calls, ctx } = drawn(f);
            const st = staveDrawn(calls)!;
            const notation = areaOf(g, 'notation');
            const meant = cardsMeant(f, g);
            const rect = (m: Meant) => cardRect(m, st, g, notation);
            const say = `beat ${beat}`;

            // The stave: Notation's page without what the stage hides.
            const page = shownPage(g, beat, f.lanes.beats);
            expect(st.scene, say).toEqual(sceneMeant(f, laneScene(tune, g, page, f.lanes.beats)));

            // The cards: each where it should be, as strong as it should be; a cover's picture is drawn, under its mask.
            const order = <T extends { lane?: string; cx: number; cy: number }>(xs: T[]) => [...xs].sort((a, b) => `${a.lane}`.localeCompare(`${b.lane}`) || a.cy - b.cy || a.cx - b.cx);
            const want = order(meant.map((m) => {
                const r = rect(m);
                return { lane: m.area.lane as string, card: m.p.item.card, cx: r.x + r.width / 2, cy: r.y + r.height / 2, alpha: m.alpha };
            }));
            const got = order(cardsDrawn(calls, g));
            expect(got.map((c) => [c.lane, c.card]), say).toEqual(want.map((c) => [c.lane, c.card]));
            got.forEach((c, i) => {
                expect(close(c.cx, want[i].cx) && close(c.cy, want[i].cy), `${say}: ${c.lane} ${c.card} at ${c.cx}, ${c.cy}`).toBe(true);
                expect(c.alpha, `${say}: ${c.lane} ${c.card}`).toBeCloseTo(want[i].alpha, 12);
            });

            // The ring: on the card a note is struck on, or on a cover, for as long as what it shows or hides sounds.
            expectRects(ringsDrawn(calls, k).map(rectOf), meant.filter((m) => m.now).map(rect), `${say}: the rings`);

            // A bar along the beats a card in sight is held; none from a cover.
            const bars = meant.filter((m) => m.p.beats > 1 && !m.cover).map((m) => {
                const card = rect(m);
                const last = boxDrawn(st, m.p.from + m.p.beats - 1);
                const x0 = card.x + card.width + 3 * k, x1 = m.area.rect.x + (last.x + last.width - notation.rect.x) - 6 * k;
                return { x: x0, y: card.y + card.height / 2 - 4.5 * k, width: x1 - x0, height: 9 * k };
            });
            expectRects(holdsDrawn(calls, k).map((x) => x.rect), bars, `${say}: the bars`);

            // An edge in dashes on each card that goes on, and on no cover.
            const edges = calls.filter((c) => c.name === 'stroke' && c.state.strokeStyle === INK && (c.state.lineDash as number[]).length > 0 && c.path.length === 1 && c.path[0].op === 'roundRect');
            expectRects(edges.map((c) => rectOf(c.path[0].args)), meant.filter((m) => m.on).map(rect), `${say}: the edges in dashes`);
            expect(meant.some((m) => m.on && m.cover), `${say}: no cover goes on`).toBe(false);

            // The ties: between two cards in sight that are one note, whole on a line and in halves over its end; none at a cover.
            const ties = meant.filter((m) => !m.cover).flatMap((m) => {
                const r = rect(m), span = lineSpan(g, m.area);
                const before = m.p.head && m.p.item.tied ? meant.find((x) => x.area === m.area && x.p.index === m.p.index - 1 && x.p.line === m.p.line) : undefined;
                const from = before ? rect(before) : undefined;
                return [
                    ...(from ? [[from.x + from.width * 0.62, r.x + r.width * 0.38]] : m.p.tieIn ? [[span.from - 4 * k, r.x + r.width * 0.38]] : []),
                    ...(m.p.tieOut ? [[r.x + r.width * 0.62, span.to + 4 * k]] : []),
                ];
            });
            const round = (xs: readonly (readonly number[])[]) => xs.map(([a, b]) => `${a.toFixed(4)} ${b.toFixed(4)}`).sort();
            expect(round(tiesDrawn(calls).map((t) => [t.x0, t.x1])), `${say}: the ties`).toEqual(round(ties));

            // A bell's badge: on a bell in sight where it is struck, saying the notes in sight on the stave.
            const badges = meant.filter((m) => m.area.lane === 'pitch' && m.p.head && !m.cover && m.p.item.card !== REST_CARD).map((m) => m.p.item.says);
            expect(vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats), `${say}: the badges`).toEqual(badges);

            // The masks: on each cover and each hidden word of the cards, in its look and its card's colour; on the stave,
            // a hidden picture's box whole and a hidden word's pitch under it.
            const key = (m: { colour: unknown; x: number; y: number; mode: unknown }) => `${m.colour} ${m.mode} ${m.x.toFixed(4)} ${m.y.toFixed(4)}`;
            const cardMasks = meant.filter((m) => m.look).map((m) => {
                const r = rect(m), inset = r.width * INSET;
                return { colour: maskMeant(f, m), x: r.x + inset, y: r.y + inset, mode: m.look };
            });
            const boxMasks = st.scene.boxes.flatMap((b) => {
                const look = own(f, b.index);
                const [box, name] = [boxDrawn(st, b.index), nameRectOf(g, notation, b.index)];
                return [
                    ...(pictureGone(look) ? [{ colour: `box-${b.index}`, x: box.x, y: box.y, mode: 'blank' }] : []),
                    ...(wordGone(look) && tune.names && names.has(b.index) ? [{ colour: `box-${b.index}`, x: name.x, y: name.y, mode: 'blank' }] : []),
                ];
            });
            expect(masks().map(key).sort(), `${say}: the masks`).toEqual([...cardMasks, ...boxMasks].map(key).sort());
            for (const m of masks()) {
                expect(m.ctx, say).toBe(ctx);
                expect([m.band, m.k], say).toEqual([0.3, k]);
            }
        }
    });

    it('the sweep meets every case: a note struck under a cover, cut at a tied half, cut where it is only held, and one cut over two bar lines', () => {
        // What the sweep's own stages do to the tunes, so that a tune or a stage changed later cannot empty it unseen.
        const cut = (tune: string, stage: string) => {
            const f = frame({ tune: TUNES[tune], stage: STAGES[stage](TUNES[tune]) });
            return TUNES[tune].notes.filter((n) => n.step !== null).map((n) => {
                const to = shownTo(f, { from: n.at, to: n.at + n.beats });
                return to === n.at ? 'struck' : to === n.at + n.beats ? 'whole' : to % TUNES[tune].time === 0 ? 'bar' : 'held';
            });
        };
        expect(cut('fixture', 'every other beat a blank tile, beat 3 its picture only')).toEqual(['whole', 'struck', 'whole', 'held']);
        expect(cut('fixture', 'the first beat of every bar a blank tile')).toEqual(['struck', 'whole', 'bar', 'whole']);
        expect(cut('fixture', 'the last beat of every bar, word only')).toEqual(['whole', 'whole', 'struck', 'held']);
        expect(cut('cross', 'the first beat of every bar a blank tile')).toEqual(['struck', 'bar']);
        expect(cut('cross', 'the last beat of every bar, word only')).toEqual(['whole', 'struck']);
        expect(cut('waltz', 'the last beat of every bar, word only')).toContain('held');
        expect(cut('long', 'the first beat of every bar a blank tile')).toContain('bar');
    });

    it.each(LANES_STYLES)('%s: on the stave, covers a hidden picture\'s box whole and a hidden word\'s pitch under it, under the lit box', (style) => {
        // On the stave a beat's picture is its box, and its word is the pitch written under its note, outside the box. A
        // look that keeps the picture leaves the box alone (the sheet's mask for it covers a strip at a tile's foot, where
        // a card's word is: on a box that strip is where the low notes are).
        expect(FIXTURE.names).toBe(true);
        for (const beat of beatsOf(FIXTURE)) {
            vi.mocked(drawContentMask).mockClear();
            const f = frame({ style, beat, stage: STAGE });
            const g = geo(f);
            const { calls, ctx } = drawn(f);
            const st = staveDrawn(calls)!;
            const notation = areaOf(g, 'notation');
            // Beats 1, 5 and 7 have their boxes covered, and no other: not beat 2, which the hidden A is held through, and
            // not beat 3, which keeps its picture. The pitches under beats 1 and 3 are covered.
            const meant = [
                { colour: 'box-1', rect: boxDrawn(st, 1) }, { colour: 'box-1', rect: nameRectOf(g, notation, 1) }, { colour: 'box-3', rect: nameRectOf(g, notation, 3) },
                { colour: 'box-5', rect: boxDrawn(st, 5) }, { colour: 'box-7', rect: boxDrawn(st, 7) },
            ];
            const got = masks().filter((m) => String(m.colour).startsWith('box-'));
            expect(got.map((m) => m.colour), `beat ${beat}`).toEqual(meant.map((m) => m.colour));
            got.forEach((m, i) => {
                // A box is not faded, so it is masked on the frame itself.
                expect(m.ctx).toBe(ctx);
                expectRects([{ x: m.x, y: m.y, width: m.w, height: m.h }], [meant[i].rect], `beat ${beat}: ${m.colour}`);
                expect([m.mode, m.band, m.k]).toEqual(['blank', 0.3, 2]);
            });
            // Over the stave, and the lit box over the masks, so a hidden beat's box is still seen to be the one now.
            const maskFills = calls.flatMap((c, i) => (c.name === 'fill' && String(c.state.fillStyle).startsWith('box-') ? [i] : []));
            expect(maskFills).toHaveLength(meant.length);
            for (const i of maskFills) expect(i).toBeGreaterThan(st.at);
            const lit = litDrawn(calls)[1];
            if (beat >= 0) for (const i of maskFills) expect(lit.i).toBeGreaterThan(i);
            // And the stave is drawn without what is hidden: no A, no rest, no bar along the A's beats or the last G's, and
            // no pitch under the A or the F sharp; the F sharp, its picture in sight, keeps its tie (two halves in the grid).
            expect([st.scene.heads.map((h) => h.at), st.scene.holds, st.scene.rests, st.scene.ties.map((t) => t.joins), st.scene.names.map((n) => n.at)], `beat ${beat}`)
                .toEqual([[0, 3, 4, 6], [], [], style === 'lanes' ? [[3, 4]] : [[3, 4], [3, 4]], [0, 6]]);
        }
    });

    it.each(LANES_STYLES)('%s: the fixture at that stage, card by card', (style) => {
        vi.mocked(drawContentMask).mockClear();
        const f = frame({ style, beat: 0, stage: { ...STAGE, layer: () => null } });
        const g = geo(f);
        drawn(f);
        const lane = (l: LaneName) => cardsMeant(f, g).filter((m) => m.area.lane === l).map((m) => [m.p.item.card, m.p.from, m.p.beats, m.look]);
        // The rhythm: the A a cover; the F sharp's ta with its word covered, and the ta tied on as ever; the rest a cover;
        // the last ta-a ending at beat 7, where a blank cover stands.
        expect(lane('rhythm')).toEqual([['ta', 0, 1, null], ['ta-a', 1, 2, 'blank'], ['ta', 3, 1, 'symbol'], ['ta', 4, 1, null], [REST_CARD, 5, 1, 'blank'], ['ta-a', 6, 1, null], ['ta-a', 7, 1, 'blank']]);
        // The bells: the same, ti one bell for its two beats in the rows and written again over the line's end in the grid.
        expect(lane('pitch')).toEqual([
            ['do', 0, 1, null], ['re', 1, 2, 'blank'],
            ...(style === 'lanes' ? [['ti', 3, 2, 'symbol']] : [['ti', 3, 1, 'symbol'], ['ti', 4, 1, null]]),
            [REST_CARD, 5, 1, 'blank'], ['do', 6, 1, null], ['do', 7, 1, 'blank'],
        ]);
        // Three covers in each lane, each the colour of the lane's first note's card (ta; do), the rest's among them; and
        // the F sharp's two words, each covered in its own card's colour.
        expect(masked().filter(([colour]) => String(colour).startsWith('card-'))).toEqual([
            ['card-do', 'blank'], ['card-do', 'blank'], ['card-do', 'blank'], ['card-ta', 'blank'], ['card-ta', 'blank'], ['card-ta', 'blank'], ['card-ta', 'symbol'], ['card-ti', 'symbol'],
        ]);
    });

    it.each(LANES_STYLES)('%s: puts a hidden card together on a layer of its own, then lays it on the frame at the card\'s fade, so its mask hides all the picture it covers', (style) => {
        for (const beat of beatsOf(FIXTURE)) {
            layers = [];
            const f = frame({ style, beat, stage: STAGE });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const all = cardsMeant(f, g);
            const hidden = all.filter((m) => m.look);
            expect(layers, `beat ${beat}: one layer for each hidden card`).toHaveLength(hidden.length);
            // Only the cards shown whole are drawn on the frame itself.
            expect(cardsDrawn(calls, g).map((c) => c.card).sort(), `beat ${beat}`).toEqual(all.filter((m) => !m.look).map((m) => m.p.item.card).sort());
            for (const layer of layers) {
                const lc = layer.r.calls;
                const at = (name: string, test: (c: Call) => boolean = () => true) => lc.findIndex((c) => c.name === name && test(c));
                const reset = at('setTransform', (c) => c.args.join() === '1,0,0,1,0,0');
                const clear = at('clearRect');
                const picture = at('drawImage');
                const mask = at('fill', (c) => String(c.state.fillStyle).startsWith('card-'));
                // On a clean layer, as a frame is: then the picture, then the mask over it, neither faded (the picture of a
                // card that goes on is paler: read below, once the card is known).
                expect(reset, `beat ${beat}`).toBeGreaterThanOrEqual(0);
                expect([reset < clear, clear < picture, picture < mask]).toEqual([true, true, true]);
                expect(lc[clear].args).toEqual([0, 0, layer.width, layer.height]);
                expect([lc[mask].state.globalAlpha, lc[mask].state.globalCompositeOperation]).toEqual([1, 'source-over']);
                expect(lc[picture].state.globalCompositeOperation).toBe('source-over');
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
                expect(laid[0].state.globalAlpha).toBe(m.fade);
                // Its picture at full strength on the layer, or paler where it goes on (which no cover does).
                expect(lc[picture].state.globalAlpha, `beat ${beat}: ${m.p.item.card} at ${m.p.from}`).toBe(m.on ? TIED.picture : 1);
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

    it('a card that goes on with its word hidden is paler on its layer, and its mask is not', () => {
        // The ta tied on to the F sharp, its word covered (the look that keeps the picture): the one card that both goes on
        // and is put together on a layer.
        const { calls } = drawn(frame({ beat: 5, stage: { ...STAGE, hidden: (b) => b === 4, mode: () => 'symbol' } }));
        expect(layers).toHaveLength(1);
        const lc = layers[0].r.calls;
        const picture = lc.find((c) => c.name === 'drawImage')!, mask = lc.find((c) => c.name === 'fill' && String(c.state.fillStyle).startsWith('card-'))!;
        expect([nameOf(picture.args[0]), picture.state.globalAlpha, mask.state.globalAlpha]).toEqual(['card:ta', TIED.picture, 1]);
        // Laid on the frame at the fade of a card sung, once: the fade is not also in the picture.
        expect(laidOf(calls, layers[0])[0].state.globalAlpha).toBe(PAST_OPACITY);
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
            // Neither the fade nor the way of laying on that it was handed in with.
            for (const c of drawing) expect([c.state.globalCompositeOperation, c.state.globalAlpha]).toEqual(['source-over', 1]);
            expect([layer.r.open(), layer.r.unmatched()]).toEqual([0, 0]);
            expect(layer.r.state()).toEqual({ ...START, ...handed });
        }
    });

    it('without a layer, a hidden card is masked on the frame itself, at its fade', () => {
        vi.mocked(drawContentMask).mockClear();
        const f = frame({ beat: 0, stage: { ...STAGE, layer: () => null } });
        const g = geo(f);
        const { calls, ctx } = drawn(f);
        const hidden = cardsMeant(f, g).filter((m) => m.look);
        expect(hidden.length).toBeGreaterThan(0);
        const cardMasks = masks().filter((m) => String(m.colour).startsWith('card-'));
        expect(cardMasks).toHaveLength(hidden.length);
        expect(cardMasks.every((m) => m.ctx === ctx)).toBe(true);
        expect(cardsDrawn(calls, g)).toHaveLength(cardsMeant(f, g).length);
    });

    it.each(LANES_STYLES)('%s: the tied half of a note hidden: a cover on that beat in every lane, in its look, and nothing that says it goes on', (style) => {
        // The owner, 22 December 2026: "suppress ties or fragments that would disclose information intentionally hidden
        // from pupils". The fixture's F sharp is struck on beat 3 and held through beat 4, over the bar line.
        for (const look of ['blank', 'word'] as const) {
            const at = (beat: number) => {
                vi.mocked(drawContentMask).mockClear();
                vi.mocked(drawNoteBadge).mockClear();
                const f = frame({ style, beat, stage: stageOf([4], look) });
                const g = geo(f);
                const { calls } = drawn(f);
                const st = staveDrawn(calls)!;
                const rect = (lane: LaneName, b: number) => cardRect(cardsMeant(f, g).find((m) => m.area.lane === lane && m.p.from === b)!, st, g, areaOf(g, 'notation'));
                const strength = (lane: LaneName, b: number) => {
                    const r = rect(lane, b);
                    return cardsDrawn(calls, g).find((c) => c.lane === lane && close(c.cx, r.x + r.width / 2) && close(c.cy, r.y + r.height / 2))!.alpha;
                };
                return { f, g, calls, st, rect, strength, rings: ringsDrawn(calls, g.k).map(rectOf), badges: vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats), masked: masked() };
            };
            const three = at(3), four = at(4);
            // One cover in each lane: the stave's box, the card tied on, and the bell, which is cut where the stave cuts its
            // note and so has a card of its own there, in the rows too.
            expect(three.masked, look).toEqual([['box-4', 'blank'], ['card-do', look], ['card-ta', look]]);
            // The stave: the F sharp on beat 3 alone, no tie; the cards: no tie and no card in dashes.
            expect([three.st.scene.heads.map((h) => h.at), three.st.scene.ties]).toEqual([[0, 1, 3, 6], []]);
            expect(tiesDrawn(three.calls)).toEqual([]);
            expect(three.calls.filter((c) => c.name === 'stroke' && (c.state.lineDash as number[]).length > 0 && c.path[0]?.op === 'roundRect')).toEqual([]);
            // The bell in sight says a crotchet, which is all of it that is in sight (do, re, ti, do), and has no bar.
            expect(three.badges).toEqual([1, 2, 1, 2]);
            expect(holdsDrawn(three.calls, 2)).toHaveLength(4);
            // On beat 3 the ring is on the ta and the ti; on beat 4 it has moved to the covers, and the ta and the ti are
            // sung: nothing says that beat 4 goes on from beat 3.
            expectRects(three.rings, [three.rect('rhythm', 3), three.rect('pitch', 3)], `${look}, beat 3: the rings`);
            expectRects(four.rings, [four.rect('rhythm', 4), four.rect('pitch', 4)], `${look}, beat 4: the rings`);
            expect([four.strength('rhythm', 3), four.strength('pitch', 3)]).toEqual([PAST_OPACITY, PAST_OPACITY]);
        }
        // With only its word hidden the picture says all it said: the tie stays, and the bell is one card, a minim.
        vi.mocked(drawNoteBadge).mockClear();
        const { calls } = drawn(frame({ style, beat: 3, stage: stageOf([4], 'symbol') }));
        expect(tiesDrawn(calls)).toHaveLength(style === 'lanes' ? 1 : 4);
        expect(vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats)).toEqual([1, 2, 2, 2]);
    });

    it.each(LANES_STYLES)('%s: the beat a note is struck on hidden: one cover there in every lane, and nothing of the note after it', (style) => {
        // With beat 3 hidden and beat 4 not, beat 4 showed the note written again on the stave, the card tied on, and in
        // the grid the bell again (KD107). Now nothing of the note is drawn on beat 4, and no cover stands there: the
        // stage did not hide it.
        for (const look of ['blank', 'word'] as const) {
            vi.mocked(drawContentMask).mockClear();
            vi.mocked(drawNoteBadge).mockClear();
            // Beat 4's own look is another: it is not used.
            const f = frame({ style, beat: 4, stage: stageOf([3], (b) => (b === 3 ? look : 'symbol')) });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            expect(masked(), look).toEqual([['box-3', 'blank'], ...(look === 'blank' ? [['box-3', 'blank']] : []), ['card-do', look], ['card-ta', look]]);
            expect([st.scene.heads.map((h) => h.at), st.scene.ties, st.scene.names.map((n) => n.at)]).toEqual([[0, 1, 6], [], look === 'blank' ? [0, 1, 6] : [0, 1, 3, 6]]);
            // No card in beat 4's column of either card lane, in the rows or at the start of the grid's second line.
            const box = boxDrawn(st, 4);
            const inColumn = cardsDrawn(calls, g).filter((c) => c.lane !== 'notation' && close(c.cx - areaOf(g, c.lane as LaneName).rect.x, box.x + box.width / 2 - areaOf(g, 'notation').rect.x));
            expect(inColumn.filter((c) => style === 'lanes' || c.cy > areaOf(g, c.lane as LaneName).cards!.rows[0] + 1), look).toEqual([]);
            expect(cardsDrawn(calls, g)).toHaveLength(10);
            // The covers keep the ring while the note they hide sounds, as a card in sight would: beat 4's column is lit.
            const covers = cardsMeant(f, g).filter((m) => m.p.from === 3);
            expect(covers.map((m) => [m.area.lane, m.cover, m.now])).toEqual([['rhythm', true, true], ['pitch', true, true]]);
            expectRects(ringsDrawn(calls, g.k).map(rectOf), covers.map((m) => cardRect(m, st, g, areaOf(g, 'notation'))), `${look}: the rings`);
            // No tie, no bar from a cover (the A's two cards and the last G's two have theirs), and no badge on one: do, re, do.
            expect(tiesDrawn(calls)).toEqual([]);
            expect(holdsDrawn(calls, 2)).toHaveLength(4);
            expect(vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats)).toEqual([1, 2, 2]);
        }
        // With only its word hidden: the pitch under it and each card's word are covered, and everything is drawn.
        vi.mocked(drawContentMask).mockClear();
        const { calls } = drawn(frame({ style, beat: 4, stage: stageOf([3], 'symbol') }));
        expect(masked()).toEqual([['box-3', 'blank'], ['card-ta', 'symbol'], ['card-ti', 'symbol']]);
        expect(staveDrawn(calls)!.scene.heads.map((h) => h.at)).toEqual([0, 1, 3, 4, 6]);
        expect(tiesDrawn(calls)).toHaveLength(style === 'lanes' ? 1 : 4);
    });

    it.each(LANES_STYLES)('%s: both halves hidden: a cover on each beat in each lane, each in its own look, ringed in its own beat', (style) => {
        const stage = stageOf([3, 4], (b) => (b === 3 ? 'word' : 'blank'));
        const at = (beat: number) => {
            vi.mocked(drawContentMask).mockClear();
            const f = frame({ style, beat, stage });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            const covers = cardsMeant(f, g).filter((m) => m.p.from === beat);
            return { rings: ringsDrawn(calls, g.k).map(rectOf), covers: covers.map((m) => cardRect(m, st, g, areaOf(g, 'notation'))), masked: masked() };
        };
        const [three, four] = [at(3), at(4)];
        expect(three.masked).toEqual([['box-3', 'blank'], ['box-4', 'blank'], ['card-do', 'blank'], ['card-do', 'word'], ['card-ta', 'blank'], ['card-ta', 'word']]);
        expectRects(three.rings, three.covers, 'beat 3: the covers on beat 3');
        expectRects(four.rings, four.covers, 'beat 4: the covers on beat 4');
    });

    it.each(LANES_STYLES)('%s: a beat a card is only held through hidden: a blank cover there whatever the look, the card ending before it', (style) => {
        // The A, a minim on beats 1 and 2. Its cards are in sight and say their length; their bars would run into the cover.
        const whole = holdsDrawn(drawn(frame({ style, beat: 0 })).calls, 2).length;
        for (const look of ['blank', 'word'] as const) {
            vi.mocked(drawContentMask).mockClear();
            vi.mocked(drawNoteBadge).mockClear();
            const { calls } = drawn(frame({ style, beat: 0, stage: stageOf([2], look) }));
            expect(masked(), look).toEqual([['box-2', 'blank'], ['card-do', 'blank'], ['card-ta', 'blank']]);
            expect(holdsDrawn(calls, 2)).toHaveLength(whole - 2);
            // The bell says a minim still, as the note on the stave does.
            expect(vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats)).toEqual([1, 2, 2, 2]);
            expect([staveDrawn(calls)!.scene.heads.map((h) => h.at), staveDrawn(calls)!.scene.holds.map((h) => h.at)]).toEqual([[0, 1, 3, 4, 6], [6]]);
        }
        // Its word hidden there hides nothing: no word is written on a beat a card is held through.
        vi.mocked(drawContentMask).mockClear();
        expect(holdsDrawn(drawn(frame({ style, beat: 0, stage: stageOf([2], 'symbol') })).calls, 2)).toHaveLength(whole);
        expect(masked()).toEqual([]);
    });

    it.each(LANES_STYLES)('%s: a cover is one colour in a lane, whatever it hides: a hidden rest is not told from a hidden note by its cover', (style) => {
        // A card is covered in the colour its picture is drawn on, and a rest's card is not a bell's colour. The A (beat 1)
        // and the rest (beat 5) hidden: in each lane the two covers are the colour of the lane's first note's card.
        for (const look of ['blank', 'word'] as const) {
            vi.mocked(drawContentMask).mockClear();
            drawn(frame({ style, beat: 0, stage: stageOf([1, 5], look) }));
            expect(masked().filter(([colour]) => String(colour).startsWith('card-')), look).toEqual([['card-do', look], ['card-do', look], ['card-ta', look], ['card-ta', look]]);
        }
        // Their words hidden alone: each is covered in its own card's colour, beside its picture, as the sheet covers a word.
        vi.mocked(drawContentMask).mockClear();
        drawn(frame({ style, beat: 0, stage: stageOf([1, 5], 'symbol') }));
        expect(masked().filter(([colour]) => String(colour).startsWith('card-'))).toEqual([['card-re', 'symbol'], [`card-${REST_CARD}`, 'symbol'], [`card-${REST_CARD}`, 'symbol'], ['card-ta-a', 'symbol']].sort());
        // A tune that starts with a rest: the covers are the colour of the first note's card, not of the first card, the rest's.
        vi.mocked(drawContentMask).mockClear();
        const late = tuneFrom([[null, 1], [0, 1], [1, 1], [null, 1]]);
        expect(lanesOf(late).bells.map((c) => c.card)).toEqual([REST_CARD, 'mi', 'fa', REST_CARD]);
        drawn(frame({ style, tune: late, beat: 0, stage: stageOf([2, 3]) }));
        expect(masked().filter(([colour]) => String(colour).startsWith('card-'))).toEqual([['card-mi', 'blank'], ['card-mi', 'blank'], ['card-ta', 'blank'], ['card-ta', 'blank']]);
        // A lane of rests alone has only their colour to cover in.
        vi.mocked(drawContentMask).mockClear();
        const rests: LaneItem[] = Array.from({ length: 4 }, (_, b) => ({ card: REST_CARD, at: b, beats: 1, tied: false }));
        drawn(frame({ style, tune: tuneFrom([[null, 1], [null, 1], [null, 1], [null, 1]]), lanes: { rhythm: rests, bells: rests, beats: 4 }, beat: 1, stage: stageOf([2]) }));
        expect(masked().filter(([colour]) => String(colour).startsWith('card-'))).toEqual([[`card-${REST_CARD}`, 'blank'], [`card-${REST_CARD}`, 'blank']]);
    });

    it.each(LANES_STYLES)('%s: draws no bar from a cover, and leaves a hidden word\'s card its bar', (style) => {
        // The bar says how long the card is held, which its picture says (a bell's, on its badge): hidden with it.
        const holds = (look: Look, hidden: number) => holdsDrawn(drawn(frame({ style, beat: 0, stage: stageOf([hidden], look) })).calls, 2).length;
        const whole = holdsDrawn(drawn(frame({ style, beat: 0 })).calls, 2).length;
        // Beat 1 is the A, a minim: ta-a and re each have a bar.
        for (const look of ['blank', 'word'] as const) expect(holds(look, 1), look).toBe(whole - 2);
        expect(holds('symbol', 1)).toBe(whole);
    });

    it.each(LANES_STYLES)('%s: a card that goes on, with only its word covered, is paler and in dashes still', (style) => {
        const edges = (look: Look) => {
            layers = [];
            const { calls } = drawn(frame({ style, beat: 0, stage: { ...STAGE, hidden: (b) => b === 4, mode: () => look } }));
            return calls.filter((c) => c.name === 'stroke' && c.state.strokeStyle === INK && (c.state.lineDash as number[]).length > 0).length;
        };
        const on = style === 'lanes' ? 1 : 2;
        expect([edges('blank'), edges('word'), edges('symbol')]).toEqual([0, 0, on]);
    });

    it.each(LANES_STYLES)('%s: over a page\'s end: a cover is not written again on the next page, and a note cut at the page\'s end ties to nothing', (style) => {
        // The long tune's minim, struck on beat 7 and held to beat 8, the first of the second page.
        const at = (hidden: number, beat: number) => {
            vi.mocked(drawContentMask).mockClear();
            vi.mocked(drawNoteBadge).mockClear();
            const f = frame({ style, tune: TUNES.long, beat, stage: stageOf([hidden]) });
            const g = geo(f);
            const { calls } = drawn(f);
            const st = staveDrawn(calls)!;
            return { g, calls, st, masked: masked(), ties: tiesDrawn(calls).length, badges: vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats), firsts: cardsMeant(f, g).filter((m) => m.p.line === 0).map((m) => m.p.from) };
        };
        // With nothing hidden each page draws a half tie in each card lane.
        expect([7, 8].map((beat) => tiesDrawn(drawn(frame({ style, tune: TUNES.long, beat })).calls).length)).toEqual([2, 2]);
        // Beat 7 hidden: its covers on the first page; on the second, nothing of the note: no cover, no note, no tie, and
        // no card on beat 8.
        const [seven, eight] = [at(7, 7), at(7, 8)];
        // (The long tune's first bell is mi, whose colour its covers are.)
        expect(seven.masked).toEqual([['box-7', 'blank'], ['box-7', 'blank'], ['card-mi', 'blank'], ['card-ta', 'blank']]);
        expect([seven.ties, eight.ties, eight.masked]).toEqual([0, 0, []]);
        expect([eight.st.scene.page, eight.st.scene.heads.some((h) => h.at === 8), eight.st.scene.ties]).toEqual([1, false, []]);
        expect(Math.min(...eight.firsts)).toBe(9);
        // Beat 8 hidden: on the first page the note is a crotchet tied to nothing, its bell saying so; on the second, a
        // cover on beat 8 in each lane.
        const [before, after] = [at(8, 7), at(8, 8)];
        expect([before.masked, before.ties, before.badges.at(-1)]).toEqual([[], 0, 1]);
        expect([after.masked, after.ties]).toEqual([[['box-8', 'blank'], ['card-mi', 'blank'], ['card-ta', 'blank']], 0]);
        expect(Math.min(...after.firsts)).toBe(8);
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

    it.each(LANES_STYLES)('%s: draws a section\'s picture larger than its circle and cut to it, so the picture\'s dark frame falls outside', (style) => {
        // The owner, 22 December 2026: "Remove unwanted frames through presentation cropping or masking only. Preserve the
        // originals." The pictures have a dark frame 21 of their 560 pixels deep; a thin edge of it showed in each circle.
        for (const [w, h] of SIZES) {
            const f = frame({ style });
            const g = geo(f, w, h), k = g.k;
            const { calls } = drawn(f, w, h);
            for (const a of g.areas) {
                const at = calls.findIndex((c) => c.name === 'drawImage' && nameOf(c.args[0]) === `icon:${a.lane}`);
                const [x, y, dw, dh] = calls[at].args.slice(1) as number[];
                const { cx, cy, size } = a.label.icon;
                const clipAt = calls.slice(0, at).map((c) => c.name).lastIndexOf('clip');
                const circle = calls[clipAt].path;
                const what = `${w}×${h}: ${a.lane}`;
                // Cut to a circle a pixel of the frame's scale inside the white one.
                expect(circle.map((p) => p.op), what).toEqual(['arc']);
                expect(circle[0].args.slice(0, 3), what).toEqual([cx, cy, size / 2 - k]);
                // The picture is square, its middle the circle's, and so much larger that the circle reaches no nearer its
                // edge than ICON_FRAME of its width: all that is inside the circle is inside the picture's frame.
                expect(dw, what).toBeCloseTo(dh, 9);
                expect([x + dw / 2, y + dh / 2].map((v) => Number(v.toFixed(9))), what).toEqual([cx, cy].map((v) => Number(v.toFixed(9))));
                expect((dw / 2 - (size / 2 - k)) / dw, what).toBeCloseTo(ICON_FRAME, 9);
            }
        }
        // More than the frame's reach, 21 of 560, and no more than a tenth of the picture each side.
        expect(ICON_FRAME).toBeGreaterThan(21 / 560);
        expect(ICON_FRAME).toBeLessThanOrEqual(0.1);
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
            // The lines between the lanes; a card that goes on has an edge in dashes too, in ink (tested with the cards).
            const dashed = calls.flatMap((c, i) => (c.name === 'stroke' && (c.state.lineDash as number[]).length > 0 && c.state.strokeStyle !== INK ? [{ c, i }] : []));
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

// ---- A board of bells: a tune with no bars ----

describe('a board of bells in the lanes: the same three lanes, with no bars', () => {
    /**
     * Do, re, mi; sol for two beats, over the middle of a line of eight; la for two; the high do for four, over the end of
     * the first page; then do. Twelve beats: do 0, re 1, mi 2, sol 3 and 4, la 5 and 6, high do 7 to 10, do 11.
     */
    const NOTES = [[1, 0, 1], [2, 0, 1], [3, 0, 1], [5, 0, 2], [6, 0, 2], [1, 1, 4], [1, 0, 1]] as const;
    const EVENTS = NOTES.map(([degree, octave, beats], i) => ({ id: `card-${i + 1}`, degree, octave, beats }));
    /** The card each beat is part of: a stage hides a card, so every beat of it. */
    const CARD_OF = EVENTS.flatMap((e, i) => Array.from({ length: e.beats }, () => i));
    const LENGTH = CARD_OF.length;
    const TONICS = [58, 60, 62, 65] as const;

    /** A frame of the board as the page reads it for the lanes: its tune on the stave, and its cards cut at the style's line. */
    function board(style: LanesStyle, tonic: number, over: Partial<LanesFrame> = {}): LanesFrame {
        const read = boardOnStave({ tonic, events: EVENTS }, { keyed: true, colours: true });
        if (read.ok === false) throw new Error(read.why);
        return {
            style, tune: read.tune, lanes: lanesOfBoard(EVENTS, beatsPerLine(style, FREE))!, beat: 0, background: '#fdf8ee',
            card: (id) => pic(`card:${id}`), icon: (lane) => pic(`icon:${lane}`, 64, 64),
            about: { title: 'My board', time: '', key: `do is ${read.doOn!.spoken}` },
            ...over,
        };
    }
    const geoOf = (f: LanesFrame, w = 1280, h = 720): LanesGeometry => lanesGeometry(f.style, w, h, f.tune.time, keyOfTune(f.tune));
    function drawnBoard(f: LanesFrame, w = 1280, h = 720) {
        const r = recorder();
        drawLanes(r.ctx, w, h, f);
        return r;
    }
    /** Before the first beat, each of the twelve, and one after the end. */
    const BEATS = Array.from({ length: LENGTH + 2 }, (_, i) => i - 1);
    const ALL = LANES_STYLES.flatMap((style) => TONICS.flatMap((tonic) => SIZES.map(([w, h]) => [style, tonic, w, h] as const)));
    /** The cards of a lane drawn, by the beat whose column each is in. */
    function laneDrawn(calls: readonly Call[], g: LanesGeometry, lane: LaneName, page: number): [number, string][] {
        const area = areaOf(g, lane);
        const beats = Array.from({ length: g.layout.perPage }, (_, i) => page * g.layout.perPage + i);
        return cardsDrawn(calls, g).filter((c) => c.lane === lane).map((c): [number, string] => {
            const at = beats.find((b) => { const r = cardRectOf(g, area, b); return close(c.cx, r.x + r.width / 2, 1e-6) && close(c.cy, r.y + r.height / 2, 1e-6); });
            expect(at, `${lane}: ${c.card} is in a beat's column`).toBeDefined();
            return [at!, c.card];
        }).sort((a, b) => a[0] - b[0]);
    }

    it('is a tune with no time: the stave\'s own word for it, in the key do is on', () => {
        for (const tonic of TONICS) {
            const f = board('lanes', tonic);
            expect(f.tune.time).toBe(FREE);
            expect(geoOf(f).layout).toMatchObject({ time: FREE, perLine: 8, perPage: 8, lines: 1 });
            expect(geoOf(board('lanesGrid', tonic)).layout).toMatchObject({ time: FREE, perLine: 4, perPage: 8, lines: 2 });
        }
        expect(board('lanes', 60).lanes.beats).toBe(LENGTH);
        expect(LENGTH).toBe(12);
    });

    it.each(ALL)('%s, do on %i at %i x %i: no bar line in any lane, and a stave with no time signature and no bar lines, at every beat', (style, tonic, w, h) => {
        for (const beat of BEATS) {
            const { calls, open, unmatched } = drawnBoard(board(style, tonic, { beat }), w, h);
            expect(barsDrawn(calls), `beat ${beat}`).toEqual([]);
            const st = staveDrawn(calls)!;
            expect(st.scene.staves.length, `beat ${beat}`).toBeGreaterThan(0);
            for (const s of st.scene.staves) {
                expect(s.time, `beat ${beat}, line ${s.line}`).toBeNull();
                expect(s.bars, `beat ${beat}, line ${s.line}`).toEqual([]);
                // Nor one at the line's end: the stave of a board is left open, where the board ends too.
                expect(s.closed, `beat ${beat}, line ${s.line}`).toBe(false);
            }
            expect([open(), unmatched()], 'the context left as it was found').toEqual([0, 0]);
        }
    });

    it.each(ALL)('%s, do on %i at %i x %i: a page is eight beats, and the stave stops at the board\'s last beat', (style, tonic, w, h) => {
        for (const beat of BEATS) {
            const f = board(style, tonic, { beat });
            const g = geoOf(f, w, h);
            const page = shownPage(g, beat, LENGTH);
            expect(page, `beat ${beat}`).toBe(beat >= 8 ? 1 : 0);
            const st = staveDrawn(drawnBoard(f, w, h).calls)!;
            const first = page * 8, last = Math.min(first + 8, LENGTH);
            expect(st.scene.boxes.map((b) => b.index), `beat ${beat}`).toEqual(Array.from({ length: last - first }, (_, i) => first + i));
            // The second page holds four beats: half a line of the rows', stopped after its fourth box, and one whole
            // line of the grid's two, the other not drawn.
            if (page === 1) {
                expect(st.scene.staves.length).toBe(1);
                if (style === 'lanes') expect(st.scene.staves[0].right).toBeLessThan(g.layout.lineEnd);
                else expect(st.scene.staves[0].right).toBe(g.layout.lineEnd);
            } else expect(st.scene.staves.length).toBe(g.layout.lines);
        }
    });

    it.each(ALL)('%s, do on %i at %i x %i: every card in the column of its own beat, one bell a note, the rhythm cut only where a line ends', (style, tonic, w, h) => {
        const rows = style === 'lanes';
        const first = board(style, tonic, { beat: 0 }), g = geoOf(first, w, h);
        const one = drawnBoard(first, w, h).calls;
        // The first page. In the rows sol is one ta-a over beats 4 and 5, counting from 1; in the grid its line ends between them.
        expect(laneDrawn(one, g, 'rhythm', 0)).toEqual(rows
            ? [[0, 'ta'], [1, 'ta'], [2, 'ta'], [3, 'ta-a'], [5, 'ta-a'], [7, 'ta']]
            : [[0, 'ta'], [1, 'ta'], [2, 'ta'], [3, 'ta'], [4, 'ta'], [5, 'ta-a'], [7, 'ta']]);
        // One bell a note; in the grid sol is written again at the start of the line it is held into.
        expect(laneDrawn(one, g, 'pitch', 0)).toEqual(rows
            ? [[0, 'do'], [1, 're'], [2, 'mi'], [3, 'sol'], [5, 'la'], [7, 'do-high']]
            : [[0, 'do'], [1, 're'], [2, 'mi'], [3, 'sol'], [4, 'sol'], [5, 'la'], [7, 'do-high']]);
        // The second page: the high do is held into it, written again and tied in, and the last do is struck.
        const two = drawnBoard(board(style, tonic, { beat: 9 }), w, h).calls;
        expect(laneDrawn(two, g, 'rhythm', 1)).toEqual([[8, 'ta-a'], [10, 'ta'], [11, 'ta']]);
        expect(laneDrawn(two, g, 'pitch', 1)).toEqual([[8, 'do-high'], [11, 'do']]);
    });

    it('says each bell\'s whole length on it once, where it is struck: sol and la minims, the high do a semibreve', () => {
        for (const style of LANES_STYLES) {
            vi.mocked(drawNoteBadge).mockClear();
            drawnBoard(board(style, 60, { beat: 0 }));
            expect(vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats), `${style}, the first page`).toEqual([1, 1, 1, 2, 2, 4]);
            vi.mocked(drawNoteBadge).mockClear();
            drawnBoard(board(style, 60, { beat: 9 }));
            // The high do written again says nothing: it was struck on the page before.
            expect(vi.mocked(drawNoteBadge).mock.calls.map(([, beats]) => beats), `${style}, the second page`).toEqual([1]);
        }
    });

    it('ties nothing in the rows on the first page but the high do, held over the page\'s end; in the grid, sol too, over its line\'s end', () => {
        const middle = (g: LanesGeometry, beat: number) => { const r = cardRectOf(g, areaOf(g, 'rhythm'), beat); return r.x + r.width / 2; };
        const rows = board('lanes', 60), gr = geoOf(rows);
        const tiesRows = tiesDrawn(drawnBoard(rows).calls);
        expect(tiesRows.length).toBeGreaterThan(0);
        // Each starts under the high do's card, on beat 8 counting from 1: none under sol's or la's, which a bar of four would have cut.
        for (const t of tiesRows) expect(t.x0).toBeGreaterThan(middle(gr, 7));
        const grid = board('lanesGrid', 60), gg = geoOf(grid);
        const tiesGrid = tiesDrawn(drawnBoard(grid).calls);
        // In the grid sol's two cards are a line apart: a half-tie out from the first and one in to the second, besides the high do's.
        expect(tiesGrid.length).toBeGreaterThan(tiesRows.length);
        expect(tiesGrid.some((t) => t.x0 > middle(gg, 3) && Math.abs(t.y - (cardRectOf(gg, areaOf(gg, 'rhythm'), 3).y + cardRectOf(gg, areaOf(gg, 'rhythm'), 3).height)) < 6 * gg.k)).toBe(true);
    });

    it('rings the card a note is struck on for as long as it sounds, and no card of a note written again on the next page', () => {
        for (const style of LANES_STYLES) {
            // The high do sounds beats 7 to 10; on beat 9 the page is the second, where it is only written again.
            const f = board(style, 60, { beat: 9 });
            const g = geoOf(f);
            const rings = ringsDrawn(drawnBoard(f).calls, g.k).map(rectOf);
            for (const lane of ['rhythm', 'pitch'] as const) {
                const again = cardRectOf(g, areaOf(g, lane), 8);
                expect(rings.some((r) => within(again.x + again.width / 2, again.y + again.height / 2, r)), `${style}, ${lane}: no ring on the card written again`).toBe(false);
            }
            // On beat 4 sol sounds (beats 3 and 4): its bell is ringed, struck on beat 3, and no other bell is.
            const sounding = board(style, 60, { beat: 4 });
            const gs = geoOf(sounding);
            const ringed = ringsDrawn(drawnBoard(sounding).calls, gs.k).map(rectOf);
            const sol = cardRectOf(gs, areaOf(gs, 'pitch'), 3);
            expect(ringed.some((r) => within(sol.x + sol.width / 2, sol.y + sol.height / 2, r)), `${style}: sol ringed on its second beat`).toBe(true);
            expect(ringed.filter((r) => within(r.x + r.width / 2, r.y + r.height / 2, areaOf(gs, 'pitch').rect)), `${style}: one bell ringed`).toHaveLength(1);
        }
    });

    it('at a stage, covers every beat of a hidden card in all three lanes, and draws the cards either side as they were', () => {
        // The stage hides the fourth card, sol: beats 3 and 4.
        const stage: LanesStage = { ...stageOf([]), hidden: (b) => CARD_OF[b] === 3 };
        for (const style of LANES_STYLES) {
            vi.mocked(drawContentMask).mockClear();
            const f = board(style, 60, { beat: 0, stage });
            const g = geoOf(f);
            const { calls } = drawnBoard(f);
            const masks = vi.mocked(drawContentMask).mock.calls.map(([, , x, y, mw, mh]) => ({ x, y, width: mw, height: mh }));
            // In each card lane a cover stands on the picture of each of sol's two beats, and on no other beat's.
            for (const lane of ['rhythm', 'pitch'] as const) {
                const covered = Array.from({ length: 8 }, (_, b) => b).filter((b) => {
                    const r = cardRectOf(g, areaOf(g, lane), b), inset = r.width * INSET;
                    return masks.some((m) => close(m.x, r.x + inset, 1e-6) && close(m.y, r.y + inset, 1e-6) && close(m.width, r.width - 2 * inset, 1e-6));
                });
                expect(covered, `${style}, ${lane}: a cover on beats 3 and 4`).toEqual([3, 4]);
            }
            // On the stave, covers too, and neither sol's note, the bar along its two beats, nor its pitch is drawn.
            expect(masks.filter((m) => within(m.x + m.width / 2, m.y + m.height / 2, areaOf(g, 'notation').rect)).length, `${style}: covers on the stave`).toBeGreaterThanOrEqual(2);
            const st = staveDrawn(calls)!;
            expect(st.scene.heads.map((h) => h.at)).toEqual([0, 1, 2, 5, 7]);
            expect(st.scene.names.map((n) => n.at)).toEqual([0, 1, 2, 5, 7]);
            // (The high do is on the page's last beat: a crotchet there, tied over the page's end, with no bar along it.)
            expect(st.scene.holds.map((h) => h.at).filter((at) => at === 3)).toEqual([]);
            // With no stage the same page has sol's note, and in the rows, where its two beats are on one line, the bar along them.
            const plain = staveDrawn(drawnBoard(board(style, 60, { beat: 0 })).calls)!;
            expect(plain.scene.heads.map((h) => h.at)).toContain(3);
            if (style === 'lanes') expect(plain.scene.holds.map((h) => h.at)).toEqual([3, 5]);
        }
    });

    it('at a stage that leaves a card\'s word, covers a held bell in its look where it is struck and blank on a beat it is only held through; in the grid, whose line ends between sol\'s two beats, in its look on both', () => {
        for (const style of LANES_STYLES) {
            vi.mocked(drawContentMask).mockClear();
            const stage: LanesStage = { ...stageOf([], 'word'), hidden: (b) => CARD_OF[b] === 3 };
            const f = board(style, 60, { beat: 0, stage });
            const g = geoOf(f);
            drawnBoard(f);
            const masks = vi.mocked(drawContentMask).mock.calls.map(([, , x, y, , , mode]) => ({ x, y, mode }));
            const lookAtBeat = (lane: LaneName, b: number) => {
                const r = cardRectOf(g, areaOf(g, lane), b), inset = r.width * INSET;
                return masks.find((m) => close(m.x, r.x + inset, 1e-6) && close(m.y, r.y + inset, 1e-6))?.mode;
            };
            // A board has no bar for a bell to be written again in: only a line's end does that, and the rows' line is eight beats.
            const want = style === 'lanes' ? ['word', 'blank'] : ['word', 'word'];
            expect([lookAtBeat('pitch', 3), lookAtBeat('pitch', 4)], `${style}: the bell`).toEqual(want);
            expect([lookAtBeat('rhythm', 3), lookAtBeat('rhythm', 4)], `${style}: its rhythm`).toEqual(want);
        }
    });

    it('says where do is in the grid\'s fourth square, and no time: nothing is put where a time would be', () => {
        for (const [tonic, said] of [[58, 'do is B flat'], [60, 'do is C'], [62, 'do is D'], [65, 'do is F']] as const) {
            const said12 = texts(drawnBoard(board('lanesGrid', tonic)).calls);
            expect(said12, said).toEqual(expect.arrayContaining(['My board', said]));
            expect(said12.some((t) => t.includes('·') || /\d\/\d/.test(t) || /major/.test(t)), `${said}: no time, no dot between, no "major"`).toBe(false);
        }
        // A tune in bars keeps both, with the dot between them.
        expect(texts(drawn(frame({ style: 'lanesGrid' })).calls)).toEqual(expect.arrayContaining(['4/4  ·  G major']));
    });
});
