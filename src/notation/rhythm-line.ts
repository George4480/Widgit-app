// A rhythm written on one line, as untuned percussion is written: a percussion clef, the time signature, and the notes on
// a single line with their stems up, beamed by the beat. (Asked for by the owner on 29 December 2026: a rhythm in an
// arrangement on one line, with the instrument it is played on written under it.)
//
// It is the stave's own writing (stave-page.ts) for a part with no pitch: the same boxes a beat wide, note heads, rests,
// ties, time signature and bar lines, at the same places across, so a line over or under a stave has its beats in the
// stave's columns. What a line has that the stave here has not is notes shorter than a beat:
//
//   - a beat of two or more sounds is one group, in the middle of its box and beamed together: quavers, semiquavers and a
//     dotted quaver, each sound as far along as it falls in the beat; or three quavers in the time of two, with their 3;
//   - every head of a line is one size: the stave's own, or smaller where the box is too narrow for a beat of four sounds;
//   - lines drawn over one another are drawn alike (Together): their heads are one size, and a beat that more than one of
//     them divides begins at one place in them all, so that a second quaver stands over the third semiquaver it sounds with.
//
// lineScene is pure: what is drawn where, in the pixels of a stave's page. paintLine draws it on a 2D context set up by
// the caller for its size. What plays the line is not among it: that is a word the caller writes under it.

import { reduce, type RhythmEvent } from '../music/rhythm';
import { INK } from './stave';
import {
    FREE, STAVE_PAGE, barLinesOf, boxLeft, boxOf, cutOf, headKindOf, partsOf, restsOf, staveTop,
    type OwnBeats, type StaveLayout, type TuneNote, type WrittenBeats,
} from './stave-board';
import {
    HOLD, NOTE, TIE, TIME_DIGITS, paintBoxes, paintHead, paintHolds, paintRest, paintTie, paintTime,
    type Context, type SceneBox, type SceneHead, type SceneHold, type SceneRest, type SceneTie, type SceneTime,
} from './stave-page';

const S = STAVE_PAGE.space;

/** The sizes of a line and what is on it, in stave spaces. */
export const LINE = {
    /** Where the line is, under where a stave's top line would be: a crotchet on it stands in the middle of its box. */
    y: 3.85,
    /** The percussion clef: the room it takes (a treble clef's where there is a stave), where its first stroke is, and its two strokes. */
    clef: { room: 2.4, x: 0.7, stroke: 0.42, gap: 0.42, half: 1 },
    /** How far a bar line goes over the line and under it. */
    bar: 1.5,
    /** The most of a box's width the sounds of a beat are spread over: on a wide box they stay a group. */
    spread: 7,
    /** How much of a sound's share of the beat its head may take, so that two heads side by side do not touch. */
    head: 0.92,
    /** A beam's thickness, the gap between two beams, and the longest a semiquaver's own short beam is. */
    beam: { thick: 0.5, gap: 0.27, short: 1.1 },
    /** A triplet's 3: its size, and how far over the beam it stands. */
    three: { size: 1.55, over: 0.32 },
    /** What plays the line, written under it: as large as the room under the beats' boxes is, from their foot to the paper's. */
    plays: 1.7,
} as const;

/** A sound or a silence of a rhythm on the line, from beat `at`. `step` is null for a silence, as a tune's rest has it. */
export interface LineNote extends TuneNote {
    readonly step: 0 | null;
    /** The notes of a beat with two sounds or more; left out for one sound, held for its beats, and for a silence. */
    readonly broken?: BrokenBeat;
}

/** A rhythm as the line draws it, on the beats of what it is a part of: in its bars, or with none. */
export interface DrawnRhythm extends WrittenBeats {
    readonly notes: readonly LineNote[];
}

/** A beat of two sounds or more: each where it falls and how long it lasts, in quarters of the beat (`of` 4) or in thirds (3). */
export interface BrokenBeat {
    readonly of: 4 | 3;
    readonly notes: readonly { readonly at: number; readonly lasts: number }[];
}

/**
 * How an event of a rhythm is written on the line, from beat `at` for `beats` beats: a rest, a note held for its beats, or
 * a beat of several sounds. Null where it is none of these: a sound off the quarters and thirds of a beat, a beat that
 * begins with a silence, or two sounds in more than a beat.
 */
export function lineNoteOf(event: Pick<RhythmEvent, 'beats' | 'onsets'>, at = 0): LineNote | null {
    const { beats, onsets } = event;
    if (onsets.length === 0) return { at, beats, step: null };
    const falls = onsets.map(reduce);
    if (falls[0][0] !== 0) return null;
    if (falls.length === 1) return { at, beats, step: 0 };
    if (beats !== 1) return null;
    for (const of of [4, 3] as const) {
        if (falls.some(([, d]) => of % d !== 0)) continue;
        const places = falls.map(([n, d]) => (n * of) / d);
        const notes = places.map((place, i) => ({ at: place, lasts: (places[i + 1] ?? of) - place }));
        // Thirds are written as three even quavers and their 3: two sounds in three are not.
        return of === 3 && notes.length !== 3 ? null : { at, beats, step: 0, broken: { of, notes } };
    }
    return null;
}

/**
 * The shortest note of a rhythm, as how many of it make a beat: 4 for a semiquaver, 3 for a triplet's quaver, 2 for a
 * quaver, 1 for nothing shorter than a beat. The last note of a beat counts as the others do: its head, too, has only its
 * own share of the box to stand in, and past that is the next beat's.
 */
export const densestOf = (rhythm: DrawnRhythm): number =>
    rhythm.notes.reduce((most, n) => (n.broken ? Math.max(most, n.broken.of / Math.min(...n.broken.notes.map((m) => m.lasts))) : most), 1);

/** What lines drawn over one another have in common. */
export interface Together {
    /** That of the one with the shortest note (densestOf): the heads of every line are one size. */
    readonly densest: number;
    /**
     * For each beat that any of them divides, how far into it its last sound falls, as a share of the beat: the most of any
     * of them. That one's group is in the middle of the box, and the others begin where it does.
     */
    readonly reach: ReadonlyMap<number, number>;
}

/** What `rhythms` have in common where they are drawn over one another; of one alone, its own. */
export function together(rhythms: readonly DrawnRhythm[]): Together {
    const reach = new Map<number, number>();
    for (const { notes } of rhythms) {
        for (const { at, broken } of notes) if (broken) reach.set(at, Math.max(reach.get(at) ?? 0, broken.notes[broken.notes.length - 1].at / broken.of));
    }
    return { densest: Math.max(1, ...rhythms.map(densestOf)), reach };
}

/** The width a beat's sounds are spread over in a box, in the page's pixels. */
const spreadOf = (layout: StaveLayout): number => Math.min(layout.boxWidth, LINE.spread * S);

/** How large the notes of a line are drawn, as a share of the stave's own, where `densest` of its shortest notes make a beat (densestOf). */
export const lineSizeOf = (layout: StaveLayout, densest: number): number =>
    (densest <= 1 ? 1 : Math.min(1, (spreadOf(layout) / densest) * LINE.head / (2 * NOTE.head.rx * S)));

/** A beam, or a semiquaver's own short one: `at` is the beat it is in. */
export interface SceneBeam { readonly at: number; readonly from: number; readonly to: number; readonly y: number; readonly thick: number }
/** A triplet's 3, in the middle over its beam. */
export interface SceneThree { readonly at: number; readonly x: number; readonly y: number; readonly size: number }

export interface LineScene {
    readonly layout: StaveLayout;
    readonly page: number;
    /** The line itself, and where it starts and ends; `closed`: whether a bar line closes it, as a stave's (SceneStave). */
    readonly y: number;
    readonly left: number;
    readonly right: number;
    readonly closed: boolean;
    /** The left of each of the clef's two strokes. */
    readonly clef: readonly [number, number];
    readonly time: SceneTime | null;
    readonly bars: readonly number[];
    readonly boxes: readonly SceneBox[];
    readonly holds: readonly SceneHold[];
    readonly heads: readonly SceneHead[];
    readonly beams: readonly SceneBeam[];
    readonly threes: readonly SceneThree[];
    readonly ties: readonly SceneTie[];
    readonly rests: readonly SceneRest[];
}

/** A head on the line, its stem going up to `top` (none for a semibreve). */
function headAt(at: number, x: number, y: number, beats: number, dotted: boolean, size: number, top: number): SceneHead {
    const kind = headKindOf(beats), wide = kind === 'semibreve';
    const { rx, ry } = wide ? NOTE.wide : NOTE.head;
    const u = S * size;
    return {
        at, x, y, step: 0, kind, colour: null, ledgers: [], ghost: false, size,
        stem: wide ? null : { x: x + rx * NOTE.stem.inset * u, from: y - ry * NOTE.stem.from * u, to: top },
        // On a line, a dot stands in the space over it.
        dot: dotted ? { x: x + (rx + NOTE.dot.gap) * u, y: y - 0.5 * u } : null,
    };
}

/**
 * What page `page` of a line shows of a rhythm, up to its beat `upTo` (a bar's end, in bars): nothing after it is drawn,
 * and the line stops there. Null where the page has none of it. The layout is a stave's of one line a page, whose boxes it
 * shares; `own` is the beats that are the part's own, outside which there is no rest to write (restsOf); `alike` is what
 * it has in common with every line it is drawn over or under.
 */
export function lineScene(rhythm: DrawnRhythm, page: number, layout: StaveLayout, upTo: number, own?: OwnBeats, alike = together([rhythm])): LineScene | null {
    const first = page * layout.perPage, last = Math.min(first + layout.perPage, upTo);
    if (last <= first) return null;
    const P = STAVE_PAGE, B = LINE.beam;
    const y = staveTop(0) + LINE.y * S;
    const size = lineSizeOf(layout, alike.densest), u = S * size;
    const top = y - NOTE.stem.length * u;
    const time = rhythm.time, inBars = time !== FREE;
    const whole = last - first === layout.perPage;
    const onPage = (beat: number) => beat >= first && beat < last;
    const centre = (beat: number) => { const r = boxOf(layout, beat).rect; return r.x + r.width / 2; };
    const right = whole ? layout.lineEnd : boxLeft(layout, last - first - 1) + layout.boxWidth + P.endPad * S;

    const heads: SceneHead[] = [], holds: SceneHold[] = [], beams: SceneBeam[] = [], threes: SceneThree[] = [], ties: SceneTie[] = [];
    const cut = cutOf(rhythm.time, layout.perLine);
    for (const note of rhythm.notes) {
        if (note.step === null) continue;
        if (note.broken) {
            if (!onPage(note.at)) continue;
            const { of, notes } = note.broken;
            // Each sound as far along as it falls, the group in the middle of its box: or, where another line has a longer
            // one on this beat, from where that one begins.
            const spread = spreadOf(layout), share = spread / of, start = centre(note.at) - (alike.reach.get(note.at)! * spread) / 2;
            const group = notes.map((n) => headAt(note.at, start + n.at * share, y, 1, of === 4 && n.lasts === 3, size, top));
            const stems = group.map((h) => h.stem!.x), edge = (NOTE.stem.width * u) / 2;
            heads.push(...group);
            beams.push({ at: note.at, from: stems[0] - edge, to: stems[stems.length - 1] + edge, y: top, thick: B.thick * u });
            if (of === 3) { threes.push({ at: note.at, x: (stems[0] + stems[stems.length - 1]) / 2, y: top - LINE.three.over * S, size: LINE.three.size * S }); continue; }
            // A second beam along the semiquavers: from one to the next beside it, or a short one of its own, towards its group.
            const under = { at: note.at, y: top + (B.thick + B.gap) * u, thick: B.thick * u };
            notes.forEach((n, i) => {
                if (n.lasts !== 1) return;
                if (notes[i + 1]?.lasts === 1) beams.push({ ...under, from: stems[i] - edge, to: stems[i + 1] + edge });
                else if (notes[i - 1]?.lasts !== 1) {
                    const long = Math.min(B.short * u, share * 0.6);
                    beams.push(i === 0 ? { ...under, from: stems[i] - edge, to: stems[i] + long } : { ...under, from: stems[i] - long, to: stems[i] + edge });
                }
            });
            continue;
        }
        // A sound held for its beats, as the stave writes a note: cut and tied where a bar ends, with a soft bar along its boxes.
        let prev: { readonly at: number; readonly x: number } | null = null;
        for (const part of partsOf(note, cut)) {
            const x = centre(part.at), here = onPage(part.at);
            if (here) {
                if (part.beats > 1) {
                    const end = boxOf(layout, part.at + part.beats - 1).rect;
                    holds.push({ at: part.at, beats: part.beats, from: x + (part.beats === 3 ? HOLD.fromDotted : HOLD.from) * S, to: end.x + end.width - HOLD.end * S, y });
                }
                heads.push(headAt(part.at, x, y, part.beats, part.beats === 3, size, top));
            }
            if (prev) {
                const joins = [prev.at, part.at] as const, tie = { joins, y: y + TIE.offset * S, below: true, depth: TIE.depth * S };
                if (onPage(prev.at) && here) ties.push({ ...tie, from: prev.x + TIE.inset * S, to: x - TIE.inset * S });
                else if (onPage(prev.at)) ties.push({ ...tie, from: prev.x + TIE.inset * S, to: layout.lineEnd + TIE.out * S });
                else if (here) ties.push({ ...tie, from: layout.firstBox - TIE.in * S, to: x - TIE.inset * S });
            }
            prev = { at: part.at, x };
        }
    }

    const rests: SceneRest[] = [];
    for (const r of restsOf(rhythm, own)) {
        if (!onPage(r.at)) continue;
        const x = r.kind === 'bar' ? (centre(r.at) + centre(r.at + r.beats - 1)) / 2 : centre(r.at);
        // A minim's rest sits on the line and a whole bar's hangs from it: on a stave that one hangs from the line above the
        // middle one. A rest is as large as the notes beside it.
        rests.push({ at: r.at, beats: r.beats, kind: r.kind, x, y: r.kind === 'bar' ? y + u : y, size });
    }

    const C = LINE.clef, clef = P.left + C.x * S;
    return {
        layout, page, y, left: P.left, right, closed: inBars,
        clef: [clef, clef + (C.stroke + C.gap) * S],
        // Straight before the first box, where a stave with the widest key signature beside it has its own.
        time: inBars && page === 0
            ? { x: layout.firstBox - (P.time / 2 + TIME_DIGITS.nudge) * S, digits: [String(time), '4'], baselines: [y + 0.02 * S, y + 2.02 * S] }
            : null,
        // The bar lines between the bars it has on this page: its own end closes the last.
        bars: time === FREE ? [] : barLinesOf(layout).filter((_, i) => first + (i + 1) * time < last),
        boxes: Array.from({ length: last - first }, (_, i) => ({ index: first + i, rect: boxOf(layout, first + i).rect, look: 'beat' as const })),
        holds, heads, beams, threes, ties, rests,
    };
}

/** Draw a line's scene on `ctx`, whose drawing is in the page's pixels, on the paper that is there. */
export function paintLine(ctx: Context, scene: LineScene): void {
    const { y } = scene;
    const across = (x: number, width: number, from: number, to: number) => ctx.fillRect(x - width / 2, from, width, to - from);
    ctx.save();
    paintBoxes(ctx, scene.boxes);
    ctx.fillStyle = INK;
    ctx.fillRect(scene.left, y - (NOTE.line * S) / 2, scene.right - scene.left, NOTE.line * S);
    for (const x of scene.closed ? [...scene.bars, scene.right] : scene.bars) across(x, NOTE.bar * S, y - LINE.bar * S, y + LINE.bar * S);
    for (const x of scene.clef) ctx.fillRect(x, y - LINE.clef.half * S, LINE.clef.stroke * S, 2 * LINE.clef.half * S);
    if (scene.time) paintTime(ctx, scene.time);
    paintHolds(ctx, scene.holds);
    for (const h of scene.heads) paintHead(ctx, h);
    for (const b of scene.beams) ctx.fillRect(b.from, b.y, b.to - b.from, b.thick);
    for (const t of scene.ties) paintTie(ctx, t);
    for (const r of scene.rests) paintRest(ctx, r);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (const t of scene.threes) {
        ctx.font = `700 ${t.size}px Andika, sans-serif`;
        ctx.fillText('3', t.x, t.y);
    }
    ctx.restore();
}

const COUNTED = ['', 'a', 'two', 'three', 'four'] as const;
const VALUES: Readonly<Record<number, readonly [string, string]>> = { 1: ['semiquaver', 'semiquavers'], 2: ['quaver', 'quavers'], 3: ['dotted quaver', 'dotted quavers'] };

/** A beat of several sounds in words, as a teacher says it: "two quavers", "a quaver and two semiquavers", "a triplet". */
export function saidOf(beat: BrokenBeat): string {
    if (beat.of === 3) return 'a triplet';
    // The same note again beside it is counted with it; the last is joined by "and".
    const runs: { value: number; count: number }[] = [];
    for (const n of beat.notes) {
        const run = runs[runs.length - 1];
        if (run?.value === n.lasts) run.count++;
        else runs.push({ value: n.lasts, count: 1 });
    }
    const said = runs.map(({ value, count }) => `${COUNTED[count]} ${VALUES[value][count === 1 ? 0 : 1]}`);
    return said.length === 1 ? said[0] : `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`;
}
