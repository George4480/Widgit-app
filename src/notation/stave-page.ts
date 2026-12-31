// A stave board's page, drawn: the board Notation → Create writes (src/notation/stave-board.ts has the page's geometry and
// the tune). As the approved mock-up draws it:
//
// - six treble staves, each with its clef and key signature, the time signature on the board's first line only (its
//   room kept on every line, so the beats of one line sit under the next's), and a bar line between bars;
// - a dashed box for each beat, a little wider than a note, behind the stave;
// - each note in its boxes: a crotchet, minim, dotted minim or semibreve, as many beats as it fills of its bar, with a
//   soft bar along the boxes it is held through; held over a bar line, it is drawn again after it and tied;
// - a rest for the boxes left silent in a bar the tune reaches (before its end, and after its last note to the end of
//   that bar, so a bar a note is written in is whole; the empty bars after it are not rests), grouped by the bar's
//   strong beats as printed music is (restsOf): a whole-bar rest in the middle of a bar with no note in it, a minim
//   rest for two silent beats from beat 1 (or 4/4's beat 3), and a crotchet rest for any other silent beat, each of
//   these in its first box as a note is;
// - the pitch under each note when "Show the pitch" is on, and the note head in its scale point's bell colour when
//   Bell colours is on (the colour follows the key: in G, G is red).
//
// staveScene is pure: what is drawn where, in the page's own pixels (794 by 1123). paintScene draws a scene on a 2D
// context set up by the caller for its size. The clef, the sharps, the flats and the rests are drawn here, so no music
// font is needed; the time signature and the pitches are Andika, bold, which the caller must have loaded.

import { CLEF_BALL, CLEF_PATH, INK, LAYOUT, strokeOutline } from './stave';
import {
    FREE, STAVE_PAGE, barLinesOf, bellColourOf, boxLeft, boxOf, cutOf, headKindOf, keyOfTune, layoutOf, partsOf, pitchNameOf, restsOf, signsRoomOf, staveTop, stepY,
    type DrawnTune, type HeadKind, type OwnBeats, type Rect, type RestKind, type StaveLayout, type StaveTune,
} from './stave-board';

const S = STAVE_PAGE.space;

/** The sizes of a note's parts, in stave spaces, as the mock-up draws them. */
export const NOTE = {
    /** A crotchet's or minim's head, and a semibreve's (wider, flatter, hardly tilted). */
    head: { rx: 0.68, ry: 0.5, tilt: -0.35 },
    wide: { rx: 0.84, ry: 0.55, tilt: -0.15 },
    /** The hole in a hollow head, as a share of the head, and how much more it is turned. */
    hole: { rx: 0.58, ry: 0.48, turn: -0.75, wideTurn: 1.2 },
    /** Up from the right of the head below the middle line, down from the left of it on the middle line and above. */
    stem: { length: 3.5, width: 0.13, inset: 0.93, from: 0.2 },
    /** A dotted minim's dot: past the head, raised to the space above when the note is on a line. */
    dot: { gap: 0.42, r: 0.17 },
    /** Middle C's ledger line: either side of the head (a little more for a semibreve), a little heavier than a stave line. */
    ledger: { half: 0.95, wide: 1.06, weight: 1.3 },
    /** The ink edge round a coloured head. */
    edge: 0.08,
    /** The stave's lines, and its bar lines. */
    line: LAYOUT.line / LAYOUT.space,
    bar: 0.12,
} as const;

/** How a held note shows how long it is held: a soft bar along its boxes, from just past the head (or its dot) to the last box's end. */
export const HOLD = { from: 0.85, fromDotted: 1.35, end: 0.25, height: 0.34, alpha: 0.22 } as const;

/**
 * A tie: from just right of one head to just left of the next, a crescent on the side away from the stems (flatter
 * under the lowest notes, to keep clear of their pitches). Over a line's end it is drawn in two halves: out to just
 * past the line's end (its closing bar line, where the tune has bars), and in from before the next line's first box.
 */
export const TIE = { inset: 0.45, offset: 0.7, depth: 1.25, lowDepth: 0.9, inner: 0.76, out: 0.25, in: 1.2 } as const;

/** A box's look: a beat's (dashed), and the one the next note goes in (the editor's, blue). */
export const BOX_LOOK = {
    beat: { fill: null, stroke: '#aaa5d3', width: 0.12, dash: [0.42, 0.28] },
    next: { fill: '#e3edff', stroke: '#2f6fdf', width: 0.2, dash: null },
} as const;
export type BoxLook = keyof typeof BOX_LOOK;

/**
 * The box lit in the video, over the board: yellow, multiplied so the ink stays as dark. With Bell colours on, a pale
 * fill and a firmer frame, so the heads keep their own colours.
 */
export const LIT_LOOK = {
    plain: { fill: '#ffe45e', stroke: '#d9a800', width: 0.2 },
    colours: { fill: '#fff7d6', stroke: '#e0a800', width: 0.36 },
} as const;

/** A note not yet written, shown where a click would write it: see-through. */
export const GHOST_ALPHA = 0.42;

/** The time signature's digits: their size, and how far left of their room's middle they sit. */
export const TIME_DIGITS = { size: 2.85, nudge: 0.15 } as const;

/**
 * A note drawn by itself, for a button that chooses it: as the stave draws it on a space, stem up, in stave spaces about
 * the middle of its head. The head is one path, a hollow head's hole cut out of it (fill it even-odd). The stem and the
 * dotted minim's dot are apart from it, so the stem's foot, over the head's edge, is not cut out too.
 */
export interface NoteIcon {
    readonly kind: HeadKind;
    /**
     * The room it is drawn in, as large for every note. From side to side the note is in the middle of it, its stem and
     * its dot with it. From top to foot a note with none beside it is in the middle too; of notes side by side the heads
     * are level, as on a stave, and those with stems are in the middle.
     */
    readonly viewBox: string;
    readonly head: string;
    readonly stem: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null;
    readonly dot: { readonly cx: number; readonly cy: number; readonly r: number } | null;
}

/** That room, in stave spaces. */
export const NOTE_ICON_ROOM = { width: 2.35, height: 4.3 } as const;

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** An ellipse about (0, 0), turned by `tilt` (radians, as the canvas turns it), as four quarter arcs. */
function ellipsePath(rx: number, ry: number, tilt: number): string {
    const c = Math.cos(tilt), s = Math.sin(tilt), deg = r4((tilt * 180) / Math.PI);
    const at = (t: number) => `${r4(rx * Math.cos(t) * c - ry * Math.sin(t) * s)} ${r4(rx * Math.cos(t) * s + ry * Math.sin(t) * c)}`;
    const arc = (t: number) => `A${r4(rx)} ${r4(ry)} ${deg} 0 1 ${at(t)}`;
    return `M${at(0)}${arc(Math.PI / 2)}${arc(Math.PI)}${arc((3 * Math.PI) / 2)}${arc(0)}Z`;
}

/** How far an ellipse turned by its tilt reaches from its middle. */
const reach = ({ rx, ry, tilt }: { rx: number; ry: number; tilt: number }) => ({
    across: Math.hypot(rx * Math.cos(tilt), ry * Math.sin(tilt)), down: Math.hypot(rx * Math.sin(tilt), ry * Math.cos(tilt)),
});

/** The note of `beats` beats (1 to 4), drawn as the stave draws it (NOTE's sizes), for a button. `alone`: no other stands beside it. */
export function noteIcon(beats: number, alone = false): NoteIcon {
    const kind = headKindOf(beats), wide = kind === 'semibreve';
    const shape = wide ? NOTE.wide : NOTE.head;
    let head = ellipsePath(shape.rx, shape.ry, shape.tilt);
    if (kind !== 'crotchet') head += ellipsePath(shape.rx * NOTE.hole.rx, shape.ry * NOTE.hole.ry, shape.tilt + (wide ? NOTE.hole.wideTurn : NOTE.hole.turn));
    const foot = -shape.ry * NOTE.stem.from;
    const stem = wide ? null : {
        x: r4(shape.rx * NOTE.stem.inset - NOTE.stem.width / 2), y: -NOTE.stem.length, width: NOTE.stem.width, height: r4(NOTE.stem.length + foot),
    };
    const dot = kind === 'dotted' ? { cx: r4(shape.rx + NOTE.dot.gap), cy: 0, r: NOTE.dot.r } : null;
    // The note's middle, from the middle of its head: a stem and a dot put it to the right, and a stem puts it up.
    const left = reach(shape).across, right = Math.max(left, stem ? stem.x + stem.width : 0, dot ? dot.cx + dot.r : 0);
    const x = (right - left) / 2, y = wide && alone ? 0 : (reach(NOTE.head).down - NOTE.stem.length) / 2;
    const { width, height } = NOTE_ICON_ROOM;
    return { kind, viewBox: [x - width / 2, y - height / 2, width, height].map(r4).join(' '), head, stem, dot };
}

/** A time signature: its digits, their middle, and each one's baseline. */
export interface SceneTime { readonly x: number; readonly digits: readonly [string, string]; readonly baselines: readonly [number, number] }

export interface SceneStave {
    readonly line: number;
    /** Its top line, and where its lines start and end. */
    readonly top: number;
    readonly left: number;
    readonly right: number;
    /** Where the clef's drawing starts (its outline is in stave spaces from there, the top line at 0). */
    readonly clefX: number;
    readonly signs: readonly { readonly x: number; readonly y: number; readonly sharp: boolean }[];
    /** The time signature, on the board's first line. */
    readonly time: SceneTime | null;
    /** The bar lines between its bars. */
    readonly bars: readonly number[];
    /**
     * Whether a bar line closes it, at `right`. A tune in bars ends every line at a bar line. A tune with no bars has
     * none anywhere: a line of it ends because a line has to, and its lines are left open, the last one too.
     */
    readonly closed: boolean;
}

export interface SceneBox { readonly index: number; readonly rect: Rect; readonly look: BoxLook }

export interface SceneHead {
    /** The box it starts in, its centre, and its line or space. */
    readonly at: number;
    readonly x: number;
    readonly y: number;
    readonly step: number;
    readonly kind: HeadKind;
    /** Its bell colour, or null for ink. */
    readonly colour: string | null;
    readonly ledgers: readonly number[];
    readonly stem: { readonly x: number; readonly from: number; readonly to: number } | null;
    readonly dot: { readonly x: number; readonly y: number } | null;
    /** A note not yet written (drawn see-through). */
    readonly ghost: boolean;
    /** How large it is drawn, as a share of the stave's own size, which it is where left out. */
    readonly size?: number;
}

/** A held note's length, from beside its head along the boxes it is held through; `at` is the box its head is in, `beats` the boxes it fills, its head's included. */
export interface SceneHold { readonly at: number; readonly beats: number; readonly from: number; readonly to: number; readonly y: number }
/**
 * A tie from `from` to `to` along `y` (the crescent's ends), bulging `depth` below the heads or above them. `joins` is the
 * two heads it ties, each by the box it is in: both for a half of a tie over a line's end too, whichever page holds the other.
 */
export interface SceneTie {
    readonly joins: readonly [number, number];
    readonly from: number;
    readonly to: number;
    readonly y: number;
    readonly below: boolean;
    readonly depth: number;
    /** How deep the inside of the crescent is, as a share of `depth`: TIE.inner where left out. A short tie is a shallow one, and would be too thin to see. */
    readonly inner?: number;
}
/** A rest from box `at`, silent for `beats`, written as `kind`, put on the middle line at (x, y): its shape is drawn about it. `size` is as a head's (SceneHead). */
export interface SceneRest { readonly at: number; readonly beats: number; readonly kind: RestKind; readonly x: number; readonly y: number; readonly size?: number }
/** The pitch written under a note; `at` is the box its head is in. `size` is as a head's (SceneHead). */
export interface SceneName { readonly at: number; readonly x: number; readonly y: number; readonly text: string; readonly size?: number }

/** A beam, or a semiquaver's own short one: `at` is the beat it is in. */
export interface SceneBeam { readonly at: number; readonly from: number; readonly to: number; readonly y: number; readonly thick: number }
/** The flags of a short note that no other is beamed to, from the end of its stem at (x, y): one for a quaver, two for a semiquaver. `up`: its stem goes up. */
export interface SceneFlag { readonly at: number; readonly x: number; readonly y: number; readonly flags: 1 | 2; readonly up: boolean; readonly size: number }
/** A rest shorter than a beat, put on the middle line at (x, y): a semiquaver's (1 quarter of a beat) or a quaver's (2). */
export interface SceneShortRest { readonly at: number; readonly x: number; readonly y: number; readonly quarters: 1 | 2; readonly size: number }
/** A flat (-1), a natural (0) or a sharp (1) before a head, its middle at (x, y). */
export interface SceneSign { readonly at: number; readonly x: number; readonly y: number; readonly alteration: -1 | 0 | 1; readonly size: number }
/** What a stave has where its tune has broken beats, besides what every stave has (stave-broken.ts). */
export interface SceneBroken {
    readonly beams: readonly SceneBeam[];
    readonly flags: readonly SceneFlag[];
    readonly rests: readonly SceneShortRest[];
    readonly signs: readonly SceneSign[];
}

export interface Scene {
    readonly layout: StaveLayout;
    readonly page: number;
    readonly staves: readonly SceneStave[];
    readonly boxes: readonly SceneBox[];
    readonly holds: readonly SceneHold[];
    readonly heads: readonly SceneHead[];
    readonly ties: readonly SceneTie[];
    readonly rests: readonly SceneRest[];
    readonly names: readonly SceneName[];
    /** Left out where the tune has no broken beats, and by staveScene, which leaves those notes out: stave-broken.ts puts both in. */
    readonly broken?: SceneBroken;
}

export interface SceneMarks {
    /** The box the next note goes in (the editor's): drawn blue. */
    readonly next?: number;
    /** A note not yet written, where a click would write it, held `beats` (1 unless said). */
    readonly ghost?: { readonly index: number; readonly step: number; readonly beats?: number };
}

/** A head at (x, y) on line or space `step` of the stave whose top line is at `top`, of a note `beats` long in its bar. */
function headOf(at: number, x: number, y: number, top: number, step: number, beats: number, colour: string | null, ghost: boolean): SceneHead {
    const kind = headKindOf(beats);
    const wide = kind === 'semibreve';
    const shape = wide ? NOTE.wide : NOTE.head;
    const ledgers: number[] = [];
    for (let st = -2; st >= step; st -= 2) ledgers.push(stepY(top, st));
    const up = step <= 3 ? 1 : -1;
    const stem = wide ? null : {
        x: x + up * shape.rx * NOTE.stem.inset * S,
        from: y - up * shape.ry * NOTE.stem.from * S,
        to: y - up * NOTE.stem.length * S,
    };
    const dot = kind === 'dotted' ? { x: x + (shape.rx + NOTE.dot.gap) * S, y: step % 2 === 0 ? y - S / 2 : y } : null;
    return { at, x, y, step, kind, colour, ledgers, stem, dot, ghost };
}

/**
 * What a page of a board shows, in the page's pixels: its staves, its boxes, and the tune's notes, rests, ties and
 * pitches that fall on it. `marks` adds the editor's next box and ghost note. The page is a board's own unless `layout`
 * cuts it into other lines (as See Song's lanes do), in the tune's time and key.
 *
 * A tune with no bars (FreeTune) is drawn in lines with none (freeLayoutOf), which the caller gives, since nothing but
 * the room says how long such a line is: no time signature, no bar lines, and a held note whole but where a line ends,
 * where it is drawn again on the next line and tied.
 *
 * `own`: the beats that are a part's own, where the tune is a part of a piece drawn in the piece's beats (restsOf).
 */
export function staveScene(tune: StaveTune, page: number, marks?: SceneMarks, layout?: StaveLayout): Scene;
export function staveScene(tune: DrawnTune, page: number, marks: SceneMarks, layout: StaveLayout, own?: OwnBeats): Scene;
export function staveScene(tune: DrawnTune, page: number, marks: SceneMarks = {}, given?: StaveLayout, own?: OwnBeats): Scene {
    const key = keyOfTune(tune);
    const P = STAVE_PAGE;
    const layout = given ?? (tune.time === FREE ? undefined : layoutOf(tune.time, key));
    if (!layout) throw new Error('A tune with no bars is drawn in lines the caller gives.');
    const signsRoom = signsRoomOf(key);
    // Where the stave cuts a held note: at each bar line, or, with no bars, at each line's end.
    const cut = cutOf(tune.time, layout.perLine);
    const first = page * layout.perPage;
    const centre = (r: Rect) => r.x + r.width / 2;

    const staves: SceneStave[] = [];
    const boxes: SceneBox[] = [];
    for (let line = 0; line < layout.lines; line++) {
        const top = staveTop(line);
        staves.push({
            line, top, left: P.left, right: layout.lineEnd,
            clefX: P.left + 0.35 * S,
            signs: key.signs.map((sign, j) => ({ x: P.left + (P.clef + 0.55 + j * P.sign) * S, y: stepY(top, sign.step), sharp: sign.sharp })),
            time: tune.time !== FREE && page === 0 && line === 0
                ? {
                    x: P.left + (P.clef + signsRoom + P.time / 2 - TIME_DIGITS.nudge) * S,
                    digits: [String(tune.time), '4'],
                    baselines: [top + 2.02 * S, top + 4.02 * S],
                }
                : null,
            bars: barLinesOf(layout),
            closed: layout.time !== FREE,
        });
        for (let k = 0; k < layout.perLine; k++) {
            const index = first + line * layout.perLine + k;
            boxes.push({ index, rect: boxOf(layout, index).rect, look: index === marks.next ? 'next' : 'beat' });
        }
    }

    // The rests of the bars the tune reaches, for the boxes no note sounds in (a rest written there, a box left empty
    // before the end, or a beat after the end in the last bar, which is whole once a note is written in it), as restsOf
    // groups them: a crotchet or minim rest in its first box, as a note is, and a whole-bar rest in the middle of its bar.
    // A bar is never split over two lines, so neither is a rest.
    const rests: SceneRest[] = [];
    for (const r of restsOf(tune, own)) {
        if (r.at < first || r.at >= first + layout.perPage) continue;
        const b = boxOf(layout, r.at), last = boxOf(layout, r.at + r.beats - 1).rect;
        const x = r.kind === 'bar' ? (b.rect.x + last.x + last.width) / 2 : centre(b.rect);
        rests.push({ at: r.at, beats: r.beats, kind: r.kind, x, y: staveTop(b.line) + 2 * S });
    }

    const holds: SceneHold[] = [], heads: SceneHead[] = [], ties: SceneTie[] = [], names: SceneName[] = [];
    for (const note of tune.notes) {
        if (note.step === null || note.quarters) continue;
        const step = note.step;
        const colour = tune.colours ? bellColourOf(step, key) : null;
        const below = step <= 3;
        const depth = (step <= -1 ? TIE.lowDepth : TIE.depth) * S;
        const tieY = (y: number) => y + (below ? 1 : -1) * TIE.offset * S;
        let prev: { at: number; x: number; y: number; line: number; page: number } | null = null;
        partsOf(note, cut).forEach((part, j) => {
            const start = boxOf(layout, part.at), end = boxOf(layout, part.at + part.beats - 1);
            const top = staveTop(start.line);
            const x = centre(start.rect), y = stepY(top, step);
            const here = start.page === page;
            if (here) {
                if (part.beats > 1) holds.push({ at: part.at, beats: part.beats, from: x + (part.beats === 3 ? HOLD.fromDotted : HOLD.from) * S, to: end.rect.x + end.rect.width - HOLD.end * S, y });
                heads.push(headOf(part.at, x, y, top, step, part.beats, colour, false));
                if (j === 0 && tune.names) names.push({ at: part.at, x, y: top + P.name.y * S, text: pitchNameOf(step, key) });
            }
            if (prev) {
                const joins = [prev.at, part.at] as const;
                if (prev.page === start.page && prev.line === start.line) {
                    if (here) ties.push({ joins, from: prev.x + TIE.inset * S, to: x - TIE.inset * S, y: tieY(y), below, depth });
                } else {
                    if (prev.page === page) ties.push({ joins, from: prev.x + TIE.inset * S, to: layout.lineEnd + TIE.out * S, y: tieY(prev.y), below, depth });
                    if (here) ties.push({ joins, from: layout.firstBox - TIE.in * S, to: x - TIE.inset * S, y: tieY(y), below, depth });
                }
            }
            prev = { at: part.at, x, y, line: start.line, page: start.page };
        });
    }

    if (marks.ghost) {
        const g = marks.ghost;
        const b = boxOf(layout, g.index);
        if (b.page === page) {
            const top = staveTop(b.line);
            const beats = partsOf({ at: g.index, beats: g.beats ?? 1 }, cut)[0].beats;
            heads.push(headOf(g.index, centre(b.rect), stepY(top, g.step), top, g.step, beats, tune.colours ? bellColourOf(g.step, key) : null, true));
        }
    }
    return { layout, page, staves, boxes, holds, heads, ties, rests, names };
}

/**
 * A scene up to the end of its tune, `beats` boxes from the tune's first: a line after the end is not drawn, and the line
 * the tune ends on stops just past its last box, with the bar lines between the bars it keeps (and closed there by one,
 * if the tune has bars). See Song's lanes and the view of a board on the stave draw it so; a board's own page is drawn
 * whole, its empty boxes there to be written in.
 */
export function sceneUpTo(scene: Scene, beats: number): Scene {
    const layout = scene.layout;
    const first = scene.page * layout.perPage;
    const staves = scene.staves.flatMap((st) => {
        const start = first + st.line * layout.perLine;
        if (start >= beats) return [];
        const left = beats - start;
        if (left >= layout.perLine) return [st];
        const right = boxLeft(layout, left - 1) + layout.boxWidth + STAVE_PAGE.endPad * S;
        const time = layout.time;
        // The bar lines between the bars it keeps (the i-th is before bar i + 1); the line's own end closes the last.
        return [{ ...st, right, bars: time === FREE ? [] : st.bars.filter((_, i) => (i + 1) * time < left) }];
    });
    return { ...scene, staves, boxes: scene.boxes.filter((b) => b.index < beats) };
}

// ---- Drawing ----

export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * The crotchet rest, in stave spaces about its middle (put on the middle line): a pen line that zigzags down, heavy
 * across its middle, and ends in a hook. Drawn as the clef is, a line whose width changes as a pen's does.
 */
export const REST_PATH = strokeOutline([
    [-0.28, -1.5], [0.08, -1.02], [0.36, -0.66], [0.02, -0.16], [-0.22, 0.2], [0.08, 0.62], [0.3, 0.92],
    [-0.06, 0.86], [-0.34, 1.12], [-0.12, 1.55],
], [0.1, 0.2, 0.34, 0.5, 0.3, 0.2, 0.16, 0.2, 0.22, 0.12], 10);

/**
 * The minim rest and the whole-bar rest, in stave spaces about the middle line: the same filled block, about as wide as
 * a note head, the minim rest sitting on the middle line and the whole-bar rest hanging from the line above it, each
 * just over its line so that it is joined to it.
 */
export const MINIM_REST_PATH = 'M-0.64 -0.56 L0.64 -0.56 L0.64 0.04 L-0.64 0.04 Z';
export const BAR_REST_PATH = 'M-0.64 -1.04 L0.64 -1.04 L0.64 -0.44 L-0.64 -0.44 Z';
/** Each rest's shape, by how it is written. */
export const REST_SHAPES: Readonly<Record<RestKind, string>> = { crotchet: REST_PATH, minim: MINIM_REST_PATH, bar: BAR_REST_PATH };

/**
 * A flat, in stave spaces about the middle of its bowl (put on the line or space it flattens): a stem, and a bowl with
 * a hole in it (filled even-odd).
 */
export const FLAT_PATH = 'M-0.36 -2.0 L-0.24 -2.0 L-0.24 -0.18 C0.05 -0.52 0.48 -0.62 0.52 -0.3 C0.56 0.02 0.15 0.36 -0.36 0.58 Z '
    + 'M-0.24 0.34 C0.08 0.18 0.34 -0.04 0.33 -0.24 C0.32 -0.42 0.02 -0.36 -0.24 -0.08 Z';

/** The sharp's strokes, in stave spaces about its middle: two uprights and two heavy slanted bars, all wound the same way so where they cross is filled. */
export const SHARP_PARTS: readonly (readonly (readonly [number, number])[])[] = [
    ...([[-0.22, -1.2, 1.45], [0.22, -1.45, 1.2]] as const).map(([x, from, to]) => {
        const w = NOTE.bar / 2;
        return [[x - w, from], [x + w, from], [x + w, to], [x - w, to]] as const;
    }),
    ...[-0.5, 0.5].map((middle) => {
        const y = middle + 0.33;
        return [[-0.55, y], [-0.55, y - 0.28], [0.55, y - 0.68], [0.55, y - 0.4]] as const;
    }),
];

/** The natural's strokes, as the sharp's: two uprights, the left one reaching up and the right one down, and two heavy slanted bars between them. */
export const NATURAL_PARTS: readonly (readonly (readonly [number, number])[])[] = [
    ...([[-0.26, -1.45, 0.72], [0.26, -0.72, 1.45]] as const).map(([x, from, to]) => {
        const w = NOTE.bar / 2;
        return [[x - w, from], [x + w, from], [x + w, to], [x - w, to]] as const;
    }),
    ...[-0.5, 0.5].map((middle) => {
        const y = middle + 0.24;
        return [[-0.32, y], [-0.32, y - 0.28], [0.32, y - 0.48], [0.32, y - 0.2]] as const;
    }),
];
/** How far each of the three reaches to the right of its middle, in stave spaces: a note's head stands past that. */
export const SIGN_REACH = { flat: 0.53, natural: 0.32, sharp: 0.55 } as const;

/** A circle as a path of two arcs. */
const ball = (x: number, y: number, r: number): string => `M${r4(x - r)} ${r4(y)}A${r} ${r} 0 1 1 ${r4(x + r)} ${r4(y)}A${r} ${r} 0 1 1 ${r4(x - r)} ${r4(y)}Z`;
/** A short rest's hook, its ball at the left: from there under and up to the stem at (x, y). */
const hook = (x: number, y: number): string => `${ball(x - 0.68, y + 0.22, 0.22)} ${strokeOutline([[x - 0.7, y + 0.38], [x - 0.36, y + 0.48], [x - 0.12, y + 0.32], [x, y]], [0.16, 0.13, 0.12, 0.1], 8)}`;
/** The quaver's rest and the semiquaver's, in stave spaces about the middle line: a slanting stem with a hook for each time the beat is halved. */
export const SHORT_REST_PATHS: Readonly<Record<1 | 2, string>> = {
    2: `${hook(0.42, -0.62)} ${strokeOutline([[0.42, -0.66], [-0.06, 1.0]], [0.13, 0.16], 1)}`,
    1: `${hook(0.55, -1.1)} ${hook(0.27, -0.12)} ${strokeOutline([[0.55, -1.14], [-0.18, 1.45]], [0.13, 0.16], 1)}`,
};
/** How far each of them reaches over the middle line and under it. */
export const SHORT_REST_REACH: Readonly<Record<1 | 2, { readonly up: number; readonly down: number }>> = { 2: { up: 0.7, down: 1.0 }, 1: { up: 1.18, down: 1.45 } };
/** A flag, in stave spaces from the end of a stem that goes up: out to the right of it and down. For a stem that goes down it is turned over. */
export const FLAG_PATH = 'M-0.065 0 L0.065 0 C0.12 0.62 0.92 0.98 0.95 1.92 C0.96 2.3 0.83 2.66 0.66 2.92 C0.8 2.36 0.7 1.9 0.42 1.58 C0.24 1.38 0.05 1.28 -0.065 1.26 Z';
/** A semiquaver's two flags are each this much of a quaver's, the second as far down the stem from the first. */
export const FLAGS = { size: 0.82, apart: 0.86 } as const;

const partsPath = (parts: readonly (readonly (readonly [number, number])[])[]): Path2D => {
    const path = new Path2D();
    for (const part of parts) {
        path.moveTo(part[0][0], part[0][1]);
        for (const [x, y] of part.slice(1)) path.lineTo(x, y);
        path.closePath();
    }
    return path;
};

let brokenPaths: { natural: Path2D; flag: Path2D; rests: Record<1 | 2, Path2D> } | null = null;
/** What only a tune with broken beats has, made when the first one is drawn. */
const brokenShapes = () => (brokenPaths ??= { natural: partsPath(NATURAL_PARTS), flag: new Path2D(FLAG_PATH), rests: { 1: new Path2D(SHORT_REST_PATHS[1]), 2: new Path2D(SHORT_REST_PATHS[2]) } });

let paths: { clef: Path2D; rests: Record<RestKind, Path2D>; flat: Path2D; sharp: Path2D } | null = null;
function shapes() {
    if (!paths) {
        const sharp = partsPath(SHARP_PARTS);
        const rests = { crotchet: new Path2D(REST_SHAPES.crotchet), minim: new Path2D(REST_SHAPES.minim), bar: new Path2D(REST_SHAPES.bar) };
        paths = { clef: new Path2D(CLEF_PATH), rests, flat: new Path2D(FLAT_PATH), sharp };
    }
    return paths;
}

function line(ctx: Context, x1: number, y1: number, x2: number, y2: number, width: number): void {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
}

/** A shape drawn in stave spaces, at (x, y) on the page. */
function shape(ctx: Context, path: Path2D, x: number, y: number, rule: CanvasFillRule, size = 1): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(S * size, S * size);
    ctx.fill(path, rule);
    ctx.restore();
}

function ellipse(ctx: Context, x: number, y: number, rx: number, ry: number, tilt: number): void {
    ctx.moveTo(x + rx * Math.cos(tilt), y + rx * Math.sin(tilt));
    ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
}

export function paintHead(ctx: Context, h: SceneHead): void {
    const S = STAVE_PAGE.space * (h.size ?? 1);
    const wide = h.kind === 'semibreve';
    const look = wide ? NOTE.wide : NOTE.head;
    const ledger = (wide ? NOTE.ledger.wide : NOTE.ledger.half) * S;
    ctx.save();
    if (h.ghost) ctx.globalAlpha = GHOST_ALPHA;
    ctx.strokeStyle = INK;
    for (const y of h.ledgers) line(ctx, h.x - ledger, y, h.x + ledger, y, NOTE.line * NOTE.ledger.weight * S);
    ctx.beginPath();
    ellipse(ctx, h.x, h.y, look.rx * S, look.ry * S, look.tilt);
    if (h.kind !== 'crotchet') ellipse(ctx, h.x, h.y, look.rx * NOTE.hole.rx * S, look.ry * NOTE.hole.ry * S, look.tilt + (wide ? NOTE.hole.wideTurn : NOTE.hole.turn));
    ctx.fillStyle = h.colour ?? INK;
    ctx.fill('evenodd');
    if (h.colour) {
        ctx.lineWidth = NOTE.edge * S;
        ctx.stroke();
    }
    if (h.stem) line(ctx, h.stem.x, h.stem.from, h.stem.x, h.stem.to, NOTE.stem.width * S);
    if (h.dot) {
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(h.dot.x, h.dot.y, NOTE.dot.r * S, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

export function paintTie(ctx: Context, t: SceneTie): void {
    const d = t.below ? 1 : -1, middle = (t.from + t.to) / 2;
    ctx.beginPath();
    ctx.moveTo(t.from, t.y);
    ctx.quadraticCurveTo(middle, t.y + d * t.depth, t.to, t.y);
    ctx.quadraticCurveTo(middle, t.y + d * t.depth * (t.inner ?? TIE.inner), t.from, t.y);
    ctx.closePath();
    ctx.fill();
}

/** A rest, about the line it is put on. */
export const paintRest = (ctx: Context, r: SceneRest): void => shape(ctx, shapes().rests[r.kind], r.x, r.y, 'nonzero', r.size);

/** A time signature, in the ink the context has. */
export function paintTime(ctx: Context, time: SceneTime): void {
    ctx.font = `700 ${TIME_DIGITS.size * S}px Andika, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < 2; i++) ctx.fillText(time.digits[i], time.x, time.baselines[i]);
}

/** The bars along the boxes held notes are held through, in the ink the context has. */
export function paintHolds(ctx: Context, holds: readonly SceneHold[]): void {
    ctx.save();
    ctx.globalAlpha = HOLD.alpha;
    for (const h of holds) {
        ctx.beginPath();
        ctx.roundRect(h.from, h.y - (HOLD.height / 2) * S, Math.max(0, h.to - h.from), HOLD.height * S, (HOLD.height / 2) * S);
        ctx.fill();
    }
    ctx.restore();
}

/** The boxes, a beat each. It leaves the context's line whole, and not in dashes. */
export function paintBoxes(ctx: Context, boxes: readonly SceneBox[]): void {
    const P = STAVE_PAGE;
    for (const b of boxes) {
        const look = BOX_LOOK[b.look];
        ctx.beginPath();
        ctx.roundRect(b.rect.x, b.rect.y, b.rect.width, b.rect.height, P.box.radius * S);
        if (look.fill) {
            ctx.fillStyle = look.fill;
            ctx.fill();
        }
        ctx.strokeStyle = look.stroke;
        ctx.lineWidth = look.width * S;
        ctx.setLineDash(look.dash ? look.dash.map((d) => d * S) : []);
        ctx.stroke();
    }
    ctx.setLineDash([]);
}

/** What a tune's broken beats have besides their heads and their ties. */
function paintBroken(ctx: Context, broken: SceneBroken): void {
    const sh = shapes(), own = brokenShapes();
    for (const b of broken.beams) ctx.fillRect(b.from, b.y, b.to - b.from, b.thick);
    for (const f of broken.flags) {
        const each = f.flags === 1 ? 1 : FLAGS.size;
        for (let i = 0; i < f.flags; i++) {
            ctx.save();
            ctx.translate(f.x, f.y + (f.up ? 1 : -1) * i * FLAGS.apart * S * f.size);
            ctx.scale(S * f.size * each, (f.up ? 1 : -1) * S * f.size * each);
            ctx.fill(own.flag);
            ctx.restore();
        }
    }
    for (const r of broken.rests) shape(ctx, own.rests[r.quarters], r.x, r.y, 'nonzero', r.size);
    for (const g of broken.signs) shape(ctx, g.alteration === 0 ? own.natural : g.alteration > 0 ? sh.sharp : sh.flat, g.x, g.y, g.alteration < 0 ? 'evenodd' : 'nonzero', g.size);
}

/**
 * Draw a scene on `ctx`, whose drawing is in the page's pixels (scale it first for another size): on white, all over the
 * page; or, where white paper has been `laid` for it already, on that as it is, with whatever shape it has.
 */
export function paintScene(ctx: Context, scene: Scene, laid = false): void {
    const P = STAVE_PAGE;
    const sh = shapes();
    ctx.save();
    if (!laid) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, P.width, P.height);
    }
    paintBoxes(ctx, scene.boxes);

    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineCap = 'butt';
    for (const st of scene.staves) {
        for (let i = 0; i < 5; i++) line(ctx, st.left, st.top + i * S, st.right, st.top + i * S, NOTE.line * S);
        for (const x of st.closed ? [...st.bars, st.right] : st.bars) line(ctx, x, st.top, x, st.top + 4 * S, NOTE.bar * S);
        ctx.save();
        ctx.translate(st.clefX, st.top);
        ctx.scale(S, S);
        ctx.fill(sh.clef);
        ctx.beginPath();
        ctx.arc(CLEF_BALL.x, CLEF_BALL.y, CLEF_BALL.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        for (const s of st.signs) shape(ctx, s.sharp ? sh.sharp : sh.flat, s.x, s.y, s.sharp ? 'nonzero' : 'evenodd');
        if (st.time) paintTime(ctx, st.time);
    }

    paintHolds(ctx, scene.holds);
    for (const h of scene.heads) paintHead(ctx, h);
    for (const t of scene.ties) paintTie(ctx, t);
    for (const r of scene.rests) paintRest(ctx, r);
    if (scene.broken) paintBroken(ctx, scene.broken);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (const n of scene.names) {
        ctx.font = `700 ${P.name.size * S * (n.size ?? 1)}px Andika, sans-serif`;
        ctx.fillText(n.text, n.x, n.y);
    }
    ctx.restore();
}

/**
 * Light a box in the video, over the board as drawn: its yellow multiplied onto the page (so the ink stays as dark),
 * and its frame. `rect` is in the context's pixels, `k` of them to a page pixel.
 */
export function paintLitBox(ctx: Context, rect: Rect, colours: boolean, k = 1): void {
    const look = colours ? LIT_LOOK.colours : LIT_LOOK.plain;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.width, rect.height, STAVE_PAGE.box.radius * S * k);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = look.fill;
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = look.stroke;
    ctx.lineWidth = look.width * S * k;
    ctx.stroke();
    ctx.restore();
}
