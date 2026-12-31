// A tune's broken beats on the stave: a beat of several notes, each on its own line or space, all of them inside the beat's
// one box, as a rhythm's are on a line (rhythm-line.ts). A box is a beat and stays as wide as every other: what is
// inside it is written smaller, and never the box (the owner, 30 December 2026).
//
//   - the notes of a beat are one group, beamed together: quavers, semiquavers and a dotted quaver, each as far along the
//     box as it falls in the beat. The beam goes on over a silence between two of them, so a beat is one thing to see; and
//     a short note that is alone in its beat has flags;
//   - a note held from one beat into the next is written in both, tied, so each box says what is heard in it;
//   - a silence is written on the halves of the beat: a quaver's rest where half a beat is silent, a semiquaver's for a
//     quarter;
//   - a flat, a natural or a sharp stands before a note that is not what the key, or a note before it in its bar on the same
//     line or space, has made it: and is not written again before the bar ends;
//   - all of a beat is inside its box: its heads, its flats and flags, and its beams. Each is where it falls in the beat, and
//     moves from there only as far as it must for them all to be in the box with none on another;
//   - every head of the tune is one size, the stave's own, or smaller where the box is too narrow for its fullest beat.
//
// Pure: it adds to a stave's scene (staveScene, which leaves these notes out) what stave-page.ts then paints.

import { LINE, lineSizeOf, spreadOf, together, type DrawnRhythm, type LineNote, type Together } from './rhythm-line';
import {
    FREE, STAVE_PAGE, alterationOf, bellColourOf, boxOf, headKindOf, keyOfTune, staveTop, stepY,
    type DrawnTune, type QuarterNote, type StaveLayout, type TuneNote,
} from './stave-board';
import { NOTE, SHORT_REST_REACH, SIGN_REACH, TIE, type Scene, type SceneBeam, type SceneFlag, type SceneHead, type SceneName, type SceneShortRest, type SceneSign, type SceneTie } from './stave-page';

const S = STAVE_PAGE.space;

/** The sizes of what is written round the heads, in stave spaces. */
export const BROKEN = {
    /** Between a flat, a natural or a sharp and the head after it. */
    sign: 0.14,
    /** How far a flag reaches to the right of its head's middle, and a dot. */
    flag: 1.6,
    dot: 1.3,
    /** How far each short rest reaches either side of its middle, by its quarters. */
    rest: { 1: 0.66, 2: 0.52 },
    /** The least room between two of a beat, in the size they are drawn; and at each side of the box, as a share of it. */
    apart: 0.06,
    side: 0.01,
    /** How near a beam comes to the top or the foot of the box, in the stave's own spaces; and to a rest under it. */
    inside: 0.35,
    under: 0.12,
    /** A tie between two heads of neighbouring beats: how deep its curve is for how long it is, no less than this many spaces and no more than any tie; and how deep its inside is. */
    tie: { slope: 0.3, least: 0.62, inner: 0.42 },
} as const;

/** A piece of one beat as it is written: a note, or as much of one as is in this beat; or a silence. In quarters of the beat. */
export interface BeatPiece {
    readonly at: number;
    readonly lasts: number;
    /** The note, or null for a silence. */
    readonly note: QuarterNote | null;
    /** Whether the note was struck in an earlier beat and is only held into this one; and whether it is held on into the next. */
    readonly held: boolean;
    readonly goesOn: boolean;
}
/** One beat of a tune's broken beats: which it is, and what is written in it, in order. */
export interface WrittenBeat { readonly at: number; readonly pieces: readonly BeatPiece[] }

/** A silence from quarter `from` of a beat to quarter `to`, cut at the middle of the beat: a quaver's rest is a half of it, from its start or its middle. */
function silences(from: number, to: number): BeatPiece[] {
    const out: BeatPiece[] = [];
    for (let at = from; at < to;) {
        const lasts = at === 0 && to === 4 ? 4 : at % 2 === 0 && to - at >= 2 ? 2 : 1;
        out.push({ at, lasts, note: null, held: false, goesOn: false });
        at += lasts;
    }
    return out;
}

/** The beats of a tune's note that has broken beats (TuneNote.quarters), each with what is written in it. */
export function beatsOfBroken(note: TuneNote): WrittenBeat[] {
    return Array.from({ length: note.beats }, (_, b) => {
        const start = 4 * b, end = start + 4;
        const pieces: BeatPiece[] = [];
        let upTo = start;
        for (const n of note.quarters!) {
            const from = Math.max(n.at, start), to = Math.min(n.at + n.lasts, end);
            if (from >= to) continue;
            pieces.push(...silences(upTo - start, from - start));
            pieces.push({ at: from - start, lasts: to - from, note: n, held: n.at < start, goesOn: n.at + n.lasts > end });
            upTo = to;
        }
        pieces.push(...silences(upTo - start, 4));
        return { at: note.at + b, pieces };
    });
}

/**
 * A tune's broken beats as a rhythm on a line has its own, for what lines drawn over one another have in common
 * (together): how short their shortest is, and how far into each beat its last piece falls. A silence takes the room a
 * note of its length would. Null for a tune with none.
 */
export function brokenRhythmOf(tune: DrawnTune): DrawnRhythm | null {
    const notes: LineNote[] = tune.notes.flatMap((n) => (n.quarters ? beatsOfBroken(n) : [])).map(({ at, pieces }) => (
        { at, beats: 1, step: 0 as const, broken: { of: 4 as const, notes: pieces.map((p) => ({ at: p.at, lasts: p.lasts })) } }));
    return notes.length === 0 ? null : { time: tune.time, notes };
}

/**
 * The flats, naturals and sharps a tune needs, by the note each stands before: one that the key's signature, or a note
 * before it in the same bar on the same line or space, has not made what it is. Told of every note of the tune, since a
 * note of a whole beat after a lowered one in its bar needs its natural as much as any other.
 */
export function signsOf(tune: DrawnTune): Map<TuneNote | QuarterNote, -1 | 0 | 1> {
    const key = keyOfTune(tune), time = tune.time;
    const out = new Map<TuneNote | QuarterNote, -1 | 0 | 1>();
    let bar = -1, made = new Map<number, number>();
    const seen = (which: TuneNote | QuarterNote, beat: number, step: number, alteration: number) => {
        // With no bars, nothing says how long a sign lasts: it is written before every note that needs it.
        const its = time === FREE ? -1 : Math.floor(beat / time);
        if (its !== bar || time === FREE) { bar = its; made = new Map(); }
        if (alteration !== (made.get(step) ?? alterationOf(step, key))) {
            out.set(which, alteration as -1 | 0 | 1);
            made.set(step, alteration);
        }
    };
    for (const n of tune.notes) {
        if (n.step === null) continue;
        if (!n.quarters) seen(n, n.at, n.step, alterationOf(n.step, key));
        else for (const q of n.quarters) seen(q, n.at + Math.floor(q.at / 4), q.step, q.alteration);
    }
    return out;
}

/** How far a flat, a natural and a sharp reach either side of their middles, and over them. */
const SIGN_OF = {
    '-1': { left: 0.36, right: SIGN_REACH.flat, up: 2 },
    0: { left: SIGN_REACH.natural, right: SIGN_REACH.natural, up: 1.45 },
    1: { left: SIGN_REACH.sharp, right: SIGN_REACH.sharp, up: 1.45 },
} as const;

/** How far a piece of a beat reaches either side of its middle, in spaces of the size it is drawn. `sign` is what stands before it; `alone`: it is the only note of its beat, and has flags where it is short. */
function reachOf(p: BeatPiece, sign: -1 | 0 | 1 | undefined, alone: boolean): { readonly left: number; readonly right: number } {
    const B = BROKEN, head = NOTE.head.rx;
    if (!p.note) return p.lasts === 4 ? { left: 0.5, right: 0.5 } : { left: B.rest[p.lasts as 1 | 2], right: B.rest[p.lasts as 1 | 2] };
    return {
        left: head + (sign === undefined ? 0 : B.sign + SIGN_OF[sign].right + SIGN_OF[sign].left),
        right: Math.max(head, alone && p.lasts < 4 ? B.flag : 0, p.lasts === 3 ? B.dot : 0),
    };
}
type Reach = ReturnType<typeof reachOf>;

/** The room the pieces of a beat take side by side, in spaces of the size they are drawn. */
const roomOf = (reaches: readonly Reach[]): number => reaches.reduce((sum, r, i) => sum + r.left + r.right + (i > 0 ? BROKEN.apart : 0), 0);

/** Where each piece of a beat stands: where it falls (`at`), or as near to there as leaves every one in the box, from `left` to `right`, and none on another. `u`: a space at the size they are drawn. */
function placesOf(at: readonly number[], reaches: readonly Reach[], left: number, right: number, u: number): number[] {
    const x = [...at], last = x.length - 1;
    const apart = (i: number) => (reaches[i - 1].right + BROKEN.apart + reaches[i].left) * u;
    for (let i = 0; i <= last; i++) x[i] = Math.max(x[i], i === 0 ? left + reaches[0].left * u : x[i - 1] + apart(i));
    for (let i = last; i >= 0; i--) x[i] = Math.min(x[i], i === last ? right - reaches[last].right * u : x[i + 1] - apart(i + 1));
    return x;
}
const NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
/** A note's pitch as it is written under it: "B♭". */
export const writtenPitch = (step: number, alteration: number): string => NAMES[(((step + 2) % 7) + 7) % 7] + (alteration > 0 ? '♯' : alteration < 0 ? '♭' : '');

/** A head as large as the lane's are, with what hangs from it: its place is the same. */
function sized(h: SceneHead, size: number): SceneHead {
    return {
        ...h, size,
        stem: h.stem && { x: h.x + (h.stem.x - h.x) * size, from: h.y + (h.stem.from - h.y) * size, to: h.y + (h.stem.to - h.y) * size },
        dot: h.dot && { x: h.x + (h.dot.x - h.x) * size, y: h.dot.y },
    };
}

/**
 * A page's stave with its tune's broken beats on it. `alike` is what it has in common with every line it is drawn over or
 * under; of a tune alone, its own. A tune with none is given back as it is.
 */
export function withBrokenBeats(scene: Scene, tune: DrawnTune, alike?: Together): Scene {
    const rhythm = brokenRhythmOf(tune);
    if (!rhythm) return scene;
    const layout: StaveLayout = scene.layout, key = keyOfTune(tune), B = LINE.beam;
    const shared = alike ?? together([rhythm]);
    const signs = signsOf(tune);
    /** Each of its beats, with how far each piece in it reaches. */
    const beats = tune.notes.filter((n) => n.quarters).map((n) => beatsOfBroken(n).map(({ at, pieces }) => {
        const alone = pieces.filter((p) => p.note).length === 1;
        return { at, pieces, reaches: pieces.map((p) => reachOf(p, p.note && !p.held ? signs.get(p.note) : undefined, alone)) };
    }));
    // As large as the lines beside it, or smaller where its fullest beat would not go in its box.
    const room = layout.boxWidth * (1 - 2 * BROKEN.side), fullest = Math.max(...beats.flat().map((b) => roomOf(b.reaches)));
    const size = Math.min(lineSizeOf(layout, shared.densest), room / (fullest * S)), u = S * size, edge = (NOTE.stem.width * u) / 2;
    const spread = spreadOf(layout), share = spread / 4;

    const heads: SceneHead[] = [], beams: SceneBeam[] = [], flags: SceneFlag[] = [], rests: SceneShortRest[] = [], marks: SceneSign[] = [], ties: SceneTie[] = [], names: SceneName[] = [];
    const whole: Scene['rests'][number][] = [];
    const sign = (at: number, h: { readonly x: number; readonly y: number }, alteration: -1 | 0 | 1) =>
        marks.push({ at, x: h.x - (NOTE.head.rx + BROKEN.sign + SIGN_OF[alteration].right) * u, y: h.y, alteration, size });

    for (const its of beats) {
        /** The head a note held on into the next beat has in this one. */
        let from: { readonly beat: number; readonly x: number; readonly y: number; readonly below: boolean; readonly step: number; readonly page: number; readonly line: number } | null = null;
        for (const { at, pieces, reaches } of its) {
            const box = boxOf(layout, at), here = box.page === scene.page, top = staveTop(box.line);
            const start = box.rect.x + box.rect.width / 2 - ((shared.reach.get(at) ?? 0) * spread) / 2, side = layout.boxWidth * BROKEN.side;
            const places = placesOf(pieces.map((p) => start + p.at * share), reaches, box.rect.x + side, box.rect.x + box.rect.width - side, u);
            const xOf = (p: BeatPiece) => places[pieces.indexOf(p)];
            /** The foot of the lowest beam over the beat, or the top of the highest under it: what a short rest keeps clear of. */
            let clear: { readonly y: number; readonly up: boolean } | null = null;
            const group = pieces.filter((p) => p.note);
            if (group.length > 0) {
                const steps = group.map((p) => p.note!.step), low = Math.min(...steps), high = Math.max(...steps);
                // The way the note furthest from the middle line would have its stem.
                const up = 4 - low > high - 4, way = up ? 1 : -1;
                // As long as a stem is, but no beam or flag past the box's own top or foot.
                const far = stepY(top, up ? high : low) - way * NOTE.stem.length * u;
                const end = up ? Math.max(far, box.rect.y + BROKEN.inside * S) : Math.min(far, box.rect.y + box.rect.height - BROKEN.inside * S);
                const made = group.map((p): SceneHead => {
                    const { step, alteration } = p.note!, x = xOf(p), y = stepY(top, step);
                    const ledgers: number[] = [];
                    for (let st = -2; st >= step; st -= 2) ledgers.push(stepY(top, st));
                    return {
                        at, x, y, step, kind: headKindOf(1), ledgers, ghost: false, size,
                        colour: tune.colours && alteration === alterationOf(step, key) ? bellColourOf(step, key) : null,
                        stem: { x: x + way * NOTE.head.rx * NOTE.stem.inset * u, from: y - way * NOTE.head.ry * NOTE.stem.from * u, to: end },
                        // A dot is in the space over a line, and in its own space.
                        dot: p.lasts === 3 ? { x: x + (NOTE.head.rx + NOTE.dot.gap) * u, y: step % 2 === 0 ? y - S / 2 : y } : null,
                    };
                });
                if (here) heads.push(...made);
                const stems = made.map((h) => h.stem!.x);
                if (here && group.length === 1 && group[0].lasts < 4) flags.push({ at, x: stems[0], y: end, flags: group[0].lasts === 1 ? 2 : 1, up, size });
                if (here && group.length > 1) {
                    const thick = B.thick * u, row = (i: number) => (up ? end : end - thick) + way * i * (B.thick + B.gap) * u;
                    beams.push({ at, from: stems[0] - edge, to: stems[stems.length - 1] + edge, y: row(0), thick });
                    clear = { up, y: end + way * (B.thick + (group.some((p) => p.lasts === 1) ? B.gap + B.thick : 0) + BROKEN.under) * u };
                    // A second beam along the semiquavers: from one to the next straight after it, or a short one of its own, towards its group.
                    const long = Math.min(B.short * u, share * 0.6);
                    const pair = (i: number) => group[i]?.lasts === 1 && group[i + 1]?.lasts === 1 && group[i].at + 1 === group[i + 1].at;
                    group.forEach((p, i) => {
                        if (p.lasts !== 1) return;
                        if (pair(i)) beams.push({ at, from: stems[i] - edge, to: stems[i + 1] + edge, y: row(1), thick });
                        else if (!pair(i - 1)) beams.push(i === 0 ? { at, from: stems[i] - edge, to: stems[i] + long, y: row(1), thick } : { at, from: stems[i] - long, to: stems[i] + edge, y: row(1), thick });
                    });
                }
                group.forEach((p, i) => {
                    const h = made[i], note = p.note!;
                    if (here && !p.held && signs.has(note)) sign(at, h, signs.get(note)!);
                    // The pitch is written once for as long as it stays the same in the beat, under the first that is struck in it.
                    const before = i > 0 && !group[i - 1].held ? group[i - 1].note! : null;
                    if (here && tune.names && !p.held && !(before && before.step === note.step && before.alteration === note.alteration)) {
                        names.push({ at, x: h.x, y: top + STAVE_PAGE.name.y * S, text: writtenPitch(note.step, note.alteration), size: Math.min(1, size * 1.15) });
                    }
                    if (p.held && from) {
                        const T = BROKEN.tie, most = from.step <= -1 ? TIE.lowDepth : TIE.depth, below = from.below;
                        const tie = (x0: number, x1: number, y: number): SceneTie => ({
                            joins: [from!.beat, at], from: x0, to: x1, y: y + (below ? 1 : -1) * TIE.offset * u, below, inner: T.inner,
                            depth: Math.min(most, Math.max(T.least, (T.slope * (x1 - x0)) / S)) * S,
                        });
                        const out = from.x + TIE.inset * u, into = h.x - TIE.inset * u;
                        if (from.page === box.page && from.line === box.line) { if (here) ties.push(tie(out, into, h.y)); }
                        else {
                            if (from.page === scene.page) ties.push(tie(out, layout.lineEnd + TIE.out * S, from.y));
                            if (here) ties.push(tie(layout.firstBox - TIE.in * S, into, h.y));
                        }
                    }
                    from = p.goesOn ? { beat: at, x: h.x, y: h.y, below: up, step: note.step, page: box.page, line: box.line } : null;
                });
            }
            if (here) for (const p of pieces) {
                if (p.note) continue;
                // A whole beat of silence among broken ones is a crotchet's rest.
                if (p.lasts === 4) { whole.push({ at, beats: 1, kind: 'crotchet', x: box.rect.x + box.rect.width / 2, y: top + 2 * S, size }); continue; }
                const long = SHORT_REST_REACH[p.lasts as 1 | 2], middle = top + 2 * S;
                rests.push({ at, x: xOf(p), y: !clear ? middle : clear.up ? Math.max(middle, clear.y + long.up * u) : Math.min(middle, clear.y - long.down * u), quarters: p.lasts as 1 | 2, size });
            }
        }
    }

    // The tune's other notes and rests are as large as these, and one of them may need a sign too.
    const first = scene.page * layout.perPage;
    for (const n of tune.notes) {
        if (n.quarters || !signs.has(n) || n.at < first || n.at >= first + layout.perPage) continue;
        const h = scene.heads.find((head) => head.at === n.at);
        if (h) sign(n.at, h, signs.get(n)!);
    }
    return {
        ...scene,
        heads: [...scene.heads.map((h) => sized(h, size)), ...heads],
        ties: [...scene.ties, ...ties],
        // (A whole bar's rest hangs from the line over the middle one, however large it is.)
        rests: [...scene.rests.map((r) => ({ ...r, size, y: r.kind === 'bar' ? r.y - S + u : r.y })), ...whole],
        names: [...scene.names, ...names],
        broken: { beams, flags, rests, signs: marks },
    };
}

/**
 * The top of what beat `at` begins with, where it is a beat of several notes: its first head, the flat, natural or sharp
 * before that, or the short rest it begins with. It stands at the side of its box, where a note of a whole beat is in the
 * middle: what is put on the beat's own edge has to end over it. Null for any other beat.
 */
export function topOfFirst(scene: Scene, at: number): number | null {
    if (!scene.broken) return null;
    const { beams, rests, signs } = scene.broken, here = (x: { readonly at: number }) => x.at === at;
    // Several notes are beamed, and a short one that is alone in its beat has a rest beside it: with neither, one note fills the beat.
    if (!beams.some(here) && !rests.some(here)) return null;
    const over = (thing: { readonly x: number; readonly y: number; readonly size?: number }, reach: number) => ({ x: thing.x, top: thing.y - reach * S * (thing.size ?? 1) });
    return [
        ...scene.heads.filter(here).map((h) => over(h, NOTE.head.ry)),
        ...signs.filter(here).map((s) => over(s, SIGN_OF[s.alteration].up)),
        ...rests.filter(here).map((r) => over(r, SHORT_REST_REACH[r.quarters].up)),
    ].reduce((first, next) => (next.x < first.x ? next : first)).top;
}
