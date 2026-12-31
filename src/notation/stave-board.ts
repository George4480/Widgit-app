// A tune written on the stave: the board Notation → Create makes (src/workspace/stave-maker.ts takes the writing and
// draws it with src/notation/stave-page.ts).
//
// The board is an A4 page of treble staves. Each beat is a small dashed box on the stave, a little wider than a note:
// a note fills as many boxes as it has beats, and an empty box before the last note is a rest, as is each box after it
// to the end of its bar, so a bar a note is written in is whole. A line holds whole bars (four of 4/4, five of 3/4,
// eight of 2/4), so the beats of one line sit under the beats of the next.
//
// The teacher writes in a key (C, G, D, F or B flat): its key signature is drawn on every line and the notes sound in it,
// F as F sharp in G. A note stays on its line or space whatever the key, so it is named, and sounds, by its pitch in
// that key. Bell colours, when they are on, colour each note head by its scale point in the key (the bells' colours:
// do red, re orange …), so in G it is G that is red: a colour is a scale point, never a pitch.
//
// The tune is kept as music (src/music/pitch.ts, the format's 0.2.1 `resources`), so a saved board opens again on the
// stave as it was written: the key is the music's tonic, the time its bar length, and each note its scale point.
//
// The stave also draws a tune that has no bars (FreeTune): a board of cards, whose notes are whole beats and whose metre
// nobody chose. It has no time signature and no bar lines, and a note is written whole, cut and tied only where a line
// of the stave ends. Nothing writes into such a tune: it is drawn from a board's music (src/teach/board-stave.ts).
//
// Pure: the page's geometry, the tune and how it is written, its music and back. Nothing here draws.

import { BOARD_GRID } from '../geometry/grid-slots';
import { PITCH_LIMITS, isBroken, quarters, scalePointOf, type Tune } from '../music/pitch';

/** Beats in a bar, each a crotchet: 4/4, 3/4 or 2/4. */
export type BeatsPerBar = 2 | 3 | 4;
/** The times the Time menu offers, in its order. */
export const TIMES: readonly BeatsPerBar[] = [4, 3, 2];
export const isBeatsPerBar = (v: unknown): v is BeatsPerBar => v === 2 || v === 3 || v === 4;
/**
 * The time of a tune with no bars (FreeTune), and of the lines it is drawn in: a word, never a number, so that nothing
 * can count in bars of it by mistake.
 */
export const FREE = 'free';
export type Free = typeof FREE;

/** A sharp or a flat of a key signature, on the line or space of the treble stave it is drawn on. */
export interface KeySign {
    readonly step: number;
    readonly sharp: boolean;
}

/** A key a stave board is written in. */
export interface StaveKey {
    /** As the Key menu names it. */
    readonly name: string;
    /** As a teacher says it, for a screen reader. */
    readonly spoken: string;
    /** The MIDI note do sounds on: the do at or below middle C, so every note from middle C to the C above is above it. */
    readonly tonic: number;
    /** Where that do is, in half-spaces above the bottom line of the treble stave (it can be below the stave). */
    readonly tonicStep: number;
    /** The key signature, in the order it is written. */
    readonly signs: readonly KeySign[];
}

/** The keys the Key menu offers: at most two sharps or flats, so the key signature stays easy to read. */
export const STAVE_KEYS: readonly StaveKey[] = [
    { name: 'C', spoken: 'C', tonic: 60, tonicStep: -2, signs: [] },
    { name: 'G', spoken: 'G', tonic: 55, tonicStep: -5, signs: [{ step: 8, sharp: true }] },
    { name: 'D', spoken: 'D', tonic: 50, tonicStep: -8, signs: [{ step: 8, sharp: true }, { step: 5, sharp: true }] },
    { name: 'F', spoken: 'F', tonic: 53, tonicStep: -6, signs: [{ step: 4, sharp: false }] },
    { name: 'B♭', spoken: 'B flat', tonic: 58, tonicStep: -3, signs: [{ step: 4, sharp: false }, { step: 7, sharp: false }] },
];
/** The key a stave board is in by its tonic (the music's), or undefined for one the Key menu does not offer. */
export const staveKeyOf = (tonic: number): StaveKey | undefined => STAVE_KEYS.find((k) => k.tonic === tonic);

/** The lines and spaces a note can be written on: middle C (on its ledger line, -2) to the C in the third space (5). */
export const LOWEST_STEP = -2;
export const HIGHEST_STEP = 5;
export const STEPS: readonly number[] = Array.from({ length: HIGHEST_STEP - LOWEST_STEP + 1 }, (_, i) => LOWEST_STEP + i);
/**
 * The lines and spaces the stave can draw, which is more than a board maker writes on: from the B under middle C's
 * ledger line (-3) to the F on the top line (8). They are the lowest and the highest bell of the keys the app offers
 * (KEY_RANGE, src/music/pitch.ts: B flat below middle C to the F above it, and the high do an octave above), so a
 * board of bells in a key the stave writes is drawn whole. One ledger line below, none above.
 */
export const DRAWN_LOWEST = -3;
export const DRAWN_HIGHEST = 8;

/** The pitches in order up from C, and the semitone each is above C. */
const PITCHES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const;
/** Which of PITCHES a line or space is (0 for C), whatever its octave. */
const pitchIndexOf = (step: number) => (((step + 2) % 7) + 7) % 7;

/** How a key moves a line or space's pitch: +1 a sharp, -1 a flat, 0 neither. */
export function alterationOf(step: number, key: StaveKey): number {
    const sign = key.signs.find((s) => pitchIndexOf(s.step) === pitchIndexOf(step));
    return sign ? (sign.sharp ? 1 : -1) : 0;
}

/** The MIDI note a line or space sounds in a key (60 is middle C). */
export function midiOfStep(step: number, key: StaveKey): number {
    const octave = 4 + Math.floor((step + 2) / 7);
    return 12 * (octave + 1) + SEMITONES[pitchIndexOf(step)] + alterationOf(step, key);
}

/** The pitch a line or space is in a key, as it is written under the note: "C", "F♯", "B♭". */
export function pitchNameOf(step: number, key: StaveKey): string {
    const a = alterationOf(step, key);
    return PITCHES[pitchIndexOf(step)] + (a > 0 ? '♯' : a < 0 ? '♭' : '');
}

/** The same, as a teacher says it: "F sharp", "B flat". */
export function spokenPitchOf(step: number, key: StaveKey): string {
    const a = alterationOf(step, key);
    return PITCHES[pitchIndexOf(step)] + (a > 0 ? ' sharp' : a < 0 ? ' flat' : '');
}

/** A pitch key's label: the pitch, and "High" for the C (or C sharp) above middle C. */
export const keyLabelOf = (step: number, key: StaveKey): string => (step === HIGHEST_STEP ? `High ${pitchNameOf(step, key)}` : pitchNameOf(step, key));

/** The scale point a line or space is in a key: 1 (do) to 7 (ti), and the octave above the key's do (0 or more). */
export function scalePointOfStep(step: number, key: StaveKey): { degree: number; octave: number } {
    const above = step - key.tonicStep;
    return { degree: (((above % 7) + 7) % 7) + 1, octave: Math.floor(above / 7) };
}

/**
 * The bells' colours, by scale point (do to ti): sampled from the owner's bell cards (src/teach/cards/do.jpg … ti.jpg,
 * whose provenance names them do red, re orange, mi yellow, fa green, sol teal, la violet, ti pink).
 */
export const BELL_COLOURS = ['#f04e5d', '#fe9033', '#fcc641', '#5ec660', '#26b0a4', '#704de7', '#ea4e97'] as const;
/** The colour of a note head with Bell colours on: its scale point's bell, in the board's key. */
export const bellColourOf = (step: number, key: StaveKey): string => BELL_COLOURS[scalePointOfStep(step, key).degree - 1];

// ---- The page ----

/**
 * Where everything is on a board's A4 page, in the page's own pixels (794 by 1123, as a card board's page) and in stave
 * spaces (the distance between two lines of the stave, `space`). Six lines of stave a page.
 */
export const STAVE_PAGE = {
    width: BOARD_GRID.width,
    height: BOARD_GRID.height,
    left: 40,
    right: 754,
    space: 16,
    /** The top line of the first stave. */
    top: 62,
    /** From one stave to the next. */
    lineHeight: 176,
    lines: 6,
    /** Room for the clef, for each sharp or flat of the key signature (and a little before them), and for the time signature, in spaces. */
    clef: 3.0,
    sign: 1.1,
    signPad: 0.3,
    time: 2.7,
    /** Where a line has no time signature (a tune with no bars): between its clef, or its key signature, and its first box. */
    lead: 0.6,
    /** After the last box of a line, before the line's end (its closing bar line, where the tune has bars). */
    endPad: 0.5,
    /** Between two boxes, and between two bars (where the bar line is, in the middle). */
    gap: 0.25,
    barGap: 0.9,
    /** A box, from above the stave (room for a stem) to below it (room for middle C's ledger line). */
    box: { top: -1.3, height: 7.3, radius: 0.3 },
    /** The pitch under a note: its baseline, and its size. */
    name: { y: 7.45, size: 1.45 },
    /**
     * The band a line is drawn in, for the video (a line's picture): from this far above its top line (its clef reaches
     * 1.6 spaces up) to a line's height further down, so the bands of a page meet without overlapping; and this far
     * either side of the stave (a tie held over the line's end reaches past its closing bar line). A line drawn with
     * nothing under it ends `below` its top line: under the pitches written under its notes.
     */
    band: { above: 2.35, side: 0.5, below: 7.9 },
} as const;

/** Bars a line holds, so a line is about as long in each time and the beats of one line sit under the next's. */
export const BARS_PER_LINE: Readonly<Record<BeatsPerBar, number>> = { 4: 4, 3: 5, 2: 8 };

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/**
 * How a page's lines are cut: the bars a line holds, the lines a page holds, and where a line ends (its closing bar
 * line), in the page's pixels. A board's A4 page is boardLines(time); See Song's lanes draw the tune in lines of their
 * own (src/lanes/layout.ts), so their cards can sit under its beats.
 */
export interface LineShape {
    readonly bars: number;
    readonly lines: number;
    readonly right: number;
}
/** A board's own page: BARS_PER_LINE bars a line, six lines, each to the page's right margin. */
export const boardLines = (time: BeatsPerBar): LineShape => ({ bars: BARS_PER_LINE[time], lines: STAVE_PAGE.lines, right: STAVE_PAGE.right });

/** The geometry of a board's pages in one time and key. */
export interface StaveLayout {
    /** Beats in a bar, or FREE for lines with no bars (freeLayoutOf): every gap between two boxes is then the same, and there are no bar lines. */
    readonly time: BeatsPerBar | Free;
    readonly key: StaveKey;
    /** Beats (boxes) a line holds, and a page; and the lines a page holds. */
    readonly perLine: number;
    readonly perPage: number;
    readonly lines: number;
    /** Where the first box of every line starts, and how wide each box is. */
    readonly firstBox: number;
    readonly boxWidth: number;
    /** Where a line's closing bar line is. */
    readonly lineEnd: number;
}

/** The room a key signature takes on a line, in spaces: none for a key with no sharps or flats. */
export const signsRoomOf = (key: StaveKey): number => (key.signs.length === 0 ? 0 : STAVE_PAGE.signPad + STAVE_PAGE.sign * key.signs.length);

/** The geometry of lines of whole bars. */
export interface BarLayout extends StaveLayout {
    readonly time: BeatsPerBar;
}

/** The geometry of pages cut into lines as `shape` says (a board's own page unless said), every line's boxes the same. */
export function layoutOf(time: BeatsPerBar, key: StaveKey, shape: LineShape = boardLines(time)): BarLayout {
    const P = STAVE_PAGE, s = P.space;
    const bars = shape.bars;
    const perLine = time * bars;
    const firstBox = P.left + (P.clef + signsRoomOf(key) + P.time) * s;
    const room = shape.right - P.endPad * s - firstBox;
    const boxWidth = (room - (perLine - bars) * P.gap * s - (bars - 1) * P.barGap * s) / perLine;
    return { time, key, perLine, perPage: perLine * shape.lines, lines: shape.lines, firstBox, boxWidth, lineEnd: shape.right };
}

/** How the lines of a tune with no bars are cut: the beats a line holds, the lines a page holds, and where a line ends. */
export interface FreeShape {
    readonly beats: number;
    readonly lines: number;
    readonly right: number;
}

/**
 * The geometry of lines with no bars, in a key: no room is kept for a time signature, so the first box follows the clef
 * or the key signature (STAVE_PAGE.lead), and the boxes of a line are evenly apart, with no bar's gap among them.
 */
export function freeLayoutOf(key: StaveKey, shape: FreeShape): StaveLayout {
    const P = STAVE_PAGE, s = P.space;
    const firstBox = P.left + (P.clef + signsRoomOf(key) + P.lead) * s;
    const room = shape.right - P.endPad * s - firstBox;
    const boxWidth = (room - (shape.beats - 1) * P.gap * s) / shape.beats;
    return { time: FREE, key, perLine: shape.beats, perPage: shape.beats * shape.lines, lines: shape.lines, firstBox, boxWidth, lineEnd: shape.right };
}

/** Where a line with no bars ends when it holds `beats` boxes each `boxWidth` wide: the `right` of its FreeShape. */
export function freeRightOf(key: StaveKey, beats: number, boxWidth: number): number {
    const P = STAVE_PAGE, s = P.space;
    return P.left + (P.clef + signsRoomOf(key) + P.lead) * s + beats * boxWidth + (beats - 1) * P.gap * s + P.endPad * s;
}

/**
 * How a tune with no bars is drawn to fit a room, for the view of a board on the stave: a box's width, in spaces, a
 * little roomier than a board's own page gives; the beats a line may hold, longest first; the smallest the stave is
 * drawn (page pixels to the room's), below which a shorter line is taken; and the largest.
 */
export const FREE_VIEW = { box: 2.2, lines: [16, 8, 4], least: 0.75, most: 1.25 } as const;

/** Lines of a tune with no bars, cut to fit a room. */
export interface FreeLines {
    readonly layout: StaveLayout;
    /** The part of the page the lines are drawn in, in the page's pixels: from the first line's clef to under the last line's pitches. */
    readonly frame: Rect;
    /** Page pixels to the room's. */
    readonly scale: number;
}

/**
 * The lines a tune of `beats` beats with no bars is drawn in, in a room `room` wide (in the room's own pixels): as few
 * lines as the room allows at a size that can be read (FREE_VIEW.least), and then as large as it allows, up to
 * FREE_VIEW.most. A room too narrow for the shortest line at that size has the shortest line, smaller. Nothing but the
 * room decides how long a line is: there are no bars for it to keep whole.
 */
export function freeLinesOf(key: StaveKey, beats: number, room: number): FreeLines {
    const P = STAVE_PAGE, s = P.space;
    const widthOf = (perLine: number) => freeRightOf(key, perLine, FREE_VIEW.box * s) - P.left + 2 * P.band.side * s;
    const fits = FREE_VIEW.lines.filter((n) => room / widthOf(n) >= FREE_VIEW.least);
    // The fewest lines; of those, the shortest line, which is drawn the largest.
    const linesOf = (n: number) => Math.max(1, Math.ceil(beats / n));
    const fewest = Math.min(...fits.map(linesOf));
    const perLine = fits.length === 0 ? FREE_VIEW.lines[FREE_VIEW.lines.length - 1] : Math.min(...fits.filter((n) => linesOf(n) === fewest));
    const lines = linesOf(perLine);
    const width = widthOf(perLine);
    return {
        layout: freeLayoutOf(key, { beats: perLine, lines, right: freeRightOf(key, perLine, FREE_VIEW.box * s) }),
        frame: { x: P.left - P.band.side * s, y: staveTop(0) - P.band.above * s, width, height: (lines - 1) * P.lineHeight + (P.band.above + P.band.below) * s },
        scale: Math.min(FREE_VIEW.most, room / width),
    };
}

/** Where beat `k` of a line (0 first) starts on the page. */
export function boxLeft(layout: StaveLayout, k: number): number {
    const s = STAVE_PAGE.space;
    const bars = layout.time === FREE ? 0 : Math.floor(k / layout.time);
    return layout.firstBox + k * layout.boxWidth + (k - bars) * STAVE_PAGE.gap * s + bars * STAVE_PAGE.barGap * s;
}

/** The top line of line `line` (0 first) of a page. */
export const staveTop = (line: number): number => STAVE_PAGE.top + line * STAVE_PAGE.lineHeight;

/** The band of the page line `line` is drawn in: its clef, its boxes and notes, the ties off its end, and its pitches. */
export function lineBandOf(line: number): Rect {
    const P = STAVE_PAGE, s = P.space;
    return { x: P.left - P.band.side * s, y: staveTop(line) - P.band.above * s, width: P.right - P.left + 2 * P.band.side * s, height: P.lineHeight };
}

/** Where a line or space of a stave is, its top line at `top`. */
export const stepY = (top: number, step: number): number => top + 4 * STAVE_PAGE.space - (step * STAVE_PAGE.space) / 2;

/** Where the bar lines inside a line are (between its bars), across the page: none in lines with no bars. */
export function barLinesOf(layout: StaveLayout): number[] {
    const out: number[] = [];
    if (layout.time === FREE) return out;
    for (let k = layout.time; k < layout.perLine; k += layout.time) out.push(boxLeft(layout, k) - (STAVE_PAGE.barGap * STAVE_PAGE.space) / 2);
    return out;
}

/** Where beat `index` of the tune (0 first, across lines and pages) is: its page, its line, its place in the line, and its box. */
export function boxOf(layout: StaveLayout, index: number): { page: number; line: number; k: number; rect: Rect } {
    const page = Math.floor(index / layout.perPage);
    const onPage = index - page * layout.perPage;
    const line = Math.floor(onPage / layout.perLine);
    const k = onPage - line * layout.perLine;
    const s = STAVE_PAGE.space;
    return {
        page, line, k,
        rect: { x: boxLeft(layout, k), y: staveTop(line) + STAVE_PAGE.box.top * s, width: layout.boxWidth, height: STAVE_PAGE.box.height * s },
    };
}

/**
 * Which box, and which line or space, a point of a page (`page`, in the page's pixels) is over: the box it is in or
 * nearest across (the gaps between boxes are shared out), on a line whose box or pitch it is level with, and the line
 * or space it is nearest (middle C to the C above). Null for a point beside every line.
 */
export function hitOf(layout: StaveLayout, page: number, x: number, y: number): { index: number; step: number } | null {
    const s = STAVE_PAGE.space;
    const line = Math.floor((y - (STAVE_PAGE.top + STAVE_PAGE.box.top * s)) / STAVE_PAGE.lineHeight);
    if (line < 0 || line >= layout.lines) return null;
    const top = staveTop(line);
    if (y > top + (STAVE_PAGE.name.y + 0.4) * s) return null;
    if (x < layout.firstBox - STAVE_PAGE.gap * s || x > layout.lineEnd) return null;
    let k = 0;
    for (let j = 1; j < layout.perLine; j++) {
        const between = (boxLeft(layout, j - 1) + layout.boxWidth + boxLeft(layout, j)) / 2;
        if (x >= between) k = j;
    }
    // `|| 0`: just below the bottom line Math.round gives -0, which is the bottom line all the same.
    const step = Math.max(LOWEST_STEP, Math.min(HIGHEST_STEP, Math.round((top + 4 * s - y) / (s / 2)))) || 0;
    return { index: page * layout.perPage + line * layout.perLine + k, step };
}

// ---- The tune ----

/** A note of a broken beat, on the stave. */
export interface QuarterNote {
    /** Where it starts, from the first beat it is written in, and how long it lasts: in quarters of a beat. */
    readonly at: number;
    readonly lasts: number;
    readonly step: number;
    /** Whether it is a sharp (1), a flat (-1) or neither (0), whatever the key's signature has on its line or space. */
    readonly alteration: -1 | 0 | 1;
}

/** A note (or a rest, `step` null) written on the board: its first beat, how many beats it fills, and its line or space. */
export interface TuneNote {
    readonly at: number;
    readonly beats: number;
    readonly step: number | null;
    /**
     * For broken beats: the notes in them, in order, with silence where there is none. `step` is then its first note's: it is
     * no rest, and it is not one note. Only a part of a piece has these (stave-broken.ts draws them): no board maker writes them.
     */
    readonly quarters?: readonly QuarterNote[];
}

/** What a board holds: the tune, its time and key, and how its notes are shown. */
export interface StaveTune {
    readonly time: BeatsPerBar;
    /** The key's tonic (STAVE_KEYS). */
    readonly tonic: number;
    /** Bell colours: each note head in its scale point's colour. */
    readonly colours: boolean;
    /** Show the pitch: each note's pitch written under it. */
    readonly names: boolean;
    /** In order of `at`, none overlapping. */
    readonly notes: readonly TuneNote[];
}

export const NEW_TUNE: StaveTune = { time: 4, tonic: 60, colours: false, names: true, notes: [] };

/**
 * A tune with no bars, as the stave draws a board of cards: its notes are whole beats and nobody chose its metre, so it
 * has no time (no time signature, no bar lines, no rests to fill a bar) and a note is cut only where a line ends. Its
 * key is the one its notes are written in: the signature drawn, and the scale point of each line and space. Its notes
 * may lie anywhere the stave draws (DRAWN_LOWEST to DRAWN_HIGHEST). It is only drawn: nothing here writes into it.
 */
export interface FreeTune {
    readonly time: Free;
    readonly key: StaveKey;
    readonly colours: boolean;
    readonly names: boolean;
    /** In order of `at`, none overlapping. */
    readonly notes: readonly TuneNote[];
}
/** A tune the stave draws: one written on it, in bars, or one with none. */
export type DrawnTune = StaveTune | FreeTune;
/** What is written on beats, in bars or with none: a tune, or a rhythm, which has no pitches (rhythm-line.ts). */
export interface WrittenBeats {
    readonly time: BeatsPerBar | Free;
    /** In order of `at`, none overlapping. */
    readonly notes: readonly TuneNote[];
}

/** The music a tune can be: at most this many notes and rests (as a board can be this many cards long), each held 1 to 4 beats. */
export const MAX_EVENTS = PITCH_LIMITS.events.max;
export const MAX_BEATS_A_NOTE = PITCH_LIMITS.eventBeats.max;

/** How a note is written, by its length: a crotchet (1 beat), a minim (2), a dotted minim (3) or a semibreve (4). */
export type HeadKind = 'crotchet' | 'minim' | 'dotted' | 'semibreve';
const KINDS: readonly HeadKind[] = ['crotchet', 'crotchet', 'minim', 'dotted', 'semibreve'];
/** The note a note of `beats` beats is written as (a tune's notes are 1 to 4 beats long). */
export const headKindOf = (beats: number): HeadKind => KINDS[Math.max(1, Math.min(KINDS.length - 1, Math.trunc(beats) || 1))];
/** Each note's name, as a teacher says it. */
export const NOTE_NAMES: Readonly<Record<HeadKind, string>> = { crotchet: 'crotchet', minim: 'minim', dotted: 'dotted minim', semibreve: 'semibreve' };
/**
 * The most beats a tune can last: as many as play within a board's music's time (PITCH_LIMITS.seconds, its count-in
 * included) at the slowest tempo with the longest count-in, so the tune is music at every tempo and count-in the Audio
 * panel offers. 300 seconds at 40 beats a minute is 200 beats, 8 of them the count-in.
 */
export const MAX_TUNE_BEATS = Math.floor((PITCH_LIMITS.seconds * PITCH_LIMITS.tempo.min) / 60) - PITCH_LIMITS.countIn.max;
/** The furthest box the next note can go in. */
export const MAX_BOXES = Math.min(MAX_EVENTS * MAX_BEATS_A_NOTE, MAX_TUNE_BEATS);

export const keyOfTune = (tune: DrawnTune): StaveKey => (tune.time === FREE ? tune.key : staveKeyOf(tune.tonic) ?? STAVE_KEYS[0]);

/** Where the tune's writing ends: the end of its last note or rest written. Its music goes on to the end of the bar (barEndOf). */
export const lengthOf = (tune: WrittenBeats): number => tune.notes.reduce((end, n) => Math.max(end, n.at + n.beats), 0);

/**
 * Where the tune's last bar ends, and its music with it. A bar is whole once a note or a rest is written in it, as written
 * music is: each beat after the tune's end in its bar is a rest, drawn and heard, and there are fewer of them as notes
 * fill the bar. The boxes after it are empty, not rests: no note is written in their bars yet. A tune with no bars ends
 * where its writing does: there is no bar to fill.
 */
export const barEndOf = (tune: WrittenBeats): number => (tune.time === FREE ? lengthOf(tune) : Math.ceil(lengthOf(tune) / tune.time) * tune.time);

/** The note (or rest) sounding in box `at`: one that starts there or is held through it. */
export const noteAt = (tune: WrittenBeats, at: number): TuneNote | undefined => tune.notes.find((n) => n.at <= at && at < n.at + n.beats);

/**
 * Write a note (`step`) in box `at`, filling `beats` boxes, or a rest (`step` null), which fills one box whatever
 * `beats` is: a rest is a box left silent. Whatever started in those boxes goes, and a note held into the first of
 * them is cut short there.
 */
export function write(tune: StaveTune, at: number, step: number | null, beats: number): StaveTune {
    const span = step === null ? 1 : beats;
    const end = at + span;
    const notes: TuneNote[] = [];
    for (const n of tune.notes) {
        if (n.at >= at && n.at < end) continue;
        if (n.at < at && n.at + n.beats > at) notes.push({ ...n, beats: at - n.at });
        else notes.push(n);
    }
    notes.push({ at, beats: span, step });
    notes.sort((a, b) => a.at - b.at);
    return { ...tune, notes };
}

/** Take out the note (or rest) sounding in box `at`; its boxes are empty again. */
export function erase(tune: StaveTune, at: number): StaveTune {
    const n = noteAt(tune, at);
    return n ? { ...tune, notes: tune.notes.filter((m) => m !== n) } : tune;
}

/** Move the note sounding in box `at` up (+1) or down (-1) a line or space, as far as the board goes. A rest stays. */
export function shift(tune: StaveTune, at: number, by: number): StaveTune {
    const n = noteAt(tune, at);
    if (!n || n.step === null) return tune;
    const step = Math.max(LOWEST_STEP, Math.min(HIGHEST_STEP, n.step + by));
    return step === n.step ? tune : { ...tune, notes: tune.notes.map((m) => (m === n ? { ...m, step } : m)) };
}

/** A sound or a silence of the tune's music, each box of a gap a rest of its own. */
export interface TuneEvent {
    readonly degree: number | null;
    readonly octave: number;
    readonly beats: number;
}

/**
 * The tune as music, from its first box to the end of its last bar: each note its scale point in the key, each empty box
 * before the end a rest, and each beat after the end in its bar a rest, so the last bar is whole, as the board draws it.
 */
export function eventsOf(tune: StaveTune): TuneEvent[] {
    const key = keyOfTune(tune);
    const out: TuneEvent[] = [];
    let b = 0;
    for (const n of tune.notes) {
        for (; b < n.at; b++) out.push({ degree: null, octave: 0, beats: 1 });
        out.push(n.step === null ? { degree: null, octave: 0, beats: n.beats } : { ...scalePointOfStep(n.step, key), beats: n.beats });
        b = n.at + n.beats;
    }
    for (const end = barEndOf(tune); b < end; b++) out.push({ degree: null, octave: 0, beats: 1 });
    return out;
}

/**
 * Whether a tune's music is within what a board's music can hold: at most MAX_EVENTS notes and rests, an empty box
 * before the end and a beat after it in its bar each counting as a rest, lasting at most MAX_TUNE_BEATS beats to the end
 * of its last bar, so it plays at any tempo.
 */
export const fits = (tune: StaveTune): boolean => eventsOf(tune).length <= MAX_EVENTS && barEndOf(tune) <= MAX_TUNE_BEATS;

/** The boxes the video lights, one a beat: every box from the first to the end of the tune's last bar. */
export const cueCount = barEndOf;

/**
 * The tune written in a board's music, or null where the music cannot be written on this stave: a key or a time the
 * menus do not offer, a note off it (below middle C or above the C above), or more than the stave holds (`fits`), as
 * music made at a fast tempo can be. Every rest becomes a rest a box, but for the rests after the last note that only
 * fill its bar: the board puts those in itself (eventsOf), so the tune opens again ending where its last note does, as
 * it was written, and is drawn, heard and saved as it was.
 *
 * A tune with broken beats is read too, for a part of a piece; and is null as well where one of its notes would take two
 * sharps or two flats, which the stave here does not write.
 */
export function tuneOf(def: Pick<Tune, 'tonic' | 'beatsPerBar' | 'events'>, look: { colours?: boolean; names?: boolean } = {}): StaveTune | null {
    const key = staveKeyOf(def.tonic);
    if (!key || !isBeatsPerBar(def.beatsPerBar)) return null;
    const notes: TuneNote[] = [];
    let at = 0;
    for (const e of def.events) {
        if (isBroken(e)) {
            const own: QuarterNote[] = [];
            for (const n of e.notes) {
                const step = key.tonicStep + (n.degree - 1) + 7 * n.octave, alteration = alterationOf(step, key) + (n.alter ?? 0);
                if (step < LOWEST_STEP || step > HIGHEST_STEP || Math.abs(alteration) > 1) return null;
                own.push({ at: quarters(n.at), lasts: quarters(n.lasts), step, alteration: alteration as -1 | 0 | 1 });
            }
            notes.push({ at, beats: e.beats, step: own[0].step, quarters: own });
        } else if (e.degree === null) {
            for (let j = 0; j < e.beats; j++) notes.push({ at: at + j, beats: 1, step: null });
        } else {
            const step = key.tonicStep + (e.degree - 1) + 7 * e.octave;
            if (step < LOWEST_STEP || step > HIGHEST_STEP) return null;
            notes.push({ at, beats: e.beats, step });
        }
        at += e.beats;
    }
    // The rests after the last note are left out only where none goes past the end of its bar.
    const sounded = notes.reduce((end, n) => (n.step === null ? end : Math.max(end, n.at + n.beats)), 0);
    const barEnd = Math.ceil(sounded / def.beatsPerBar) * def.beatsPerBar;
    const fillOnly = notes.every((n) => n.at + n.beats <= barEnd);
    const tune: StaveTune = {
        time: def.beatsPerBar, tonic: key.tonic, colours: look.colours === true, names: look.names !== false,
        notes: fillOnly ? notes.filter((n) => n.at < sounded) : notes,
    };
    return fits(tune) ? tune : null;
}

/**
 * The beats from one place the stave cuts a held note to the next: a bar of a tune in bars (a line ends at a bar line
 * too), and a line (`perLine` beats) of a tune with none, where a note is cut only at a line's end.
 */
export const cutOf = (time: BeatsPerBar | Free, perLine: number): number => (time === FREE ? perLine : time);

/**
 * The parts a note is drawn in: split every `cut` beats of the tune (cutOf: at each bar line it is held over, or, in a
 * tune with no bars, at each line's end), each part tied to the next. A note held three beats from the last beat of a
 * bar of 4/4 is a crotchet tied to a minim.
 */
export function partsOf(note: Pick<TuneNote, 'at' | 'beats'>, cut: number): { at: number; beats: number }[] {
    const parts: { at: number; beats: number }[] = [];
    let at = note.at, left = note.beats;
    while (left > 0) {
        const n = Math.min(cut - (at % cut), left);
        parts.push({ at, beats: n });
        at += n;
        left -= n;
    }
    return parts;
}

/** How the stave writes a rest: a crotchet rest (one beat), a minim rest (two) or a whole-bar rest (a bar of any time). */
export type RestKind = 'crotchet' | 'minim' | 'bar';
export interface TuneRest {
    /** The rest's first box, and the boxes it is silent for. */
    readonly at: number;
    readonly beats: number;
    readonly kind: RestKind;
}

/** The beats of a drawn tune that are a part's own, in a piece of several parts: from `from`, up to but not `to`. */
export interface OwnBeats { readonly from: number; readonly to: number }

/**
 * The rests the stave writes for the boxes no note sounds in (a rest written there, a box left empty before the tune's
 * end, or a beat after its end in its last bar), grouped as printed music groups them, by the bar's strong beats. A bar
 * with no note in it is one whole-bar rest, in 2/4 and 3/4 as in 4/4. Two silent beats are one minim rest only from a
 * bar's first beat (its strong beat) or 4/4's third (its medium beat), so no minim rest crosses the middle of a bar of
 * 4/4, and the last two beats of 3/4 are two crotchet rests. Any other silent beat is a crotchet rest. How a rest is
 * written changes nothing heard: each silent box is still a rest of a beat in the tune's music (eventsOf).
 *
 * A tune with no bars has no strong beats to group by and no bar to fill: each silent beat before its end is a crotchet
 * rest, and there is none after it.
 *
 * `own` is for a part of a piece, whose stave is drawn in the piece's beats: the beats that are the part's own. Before
 * them the part is waiting to come in, and after them it has finished, and neither is a rest: no rest is written
 * outside them, and none is grouped across their ends, so a rest of the part's own music is written whole where it is.
 */
export function restsOf(tune: WrittenBeats, own?: OwnBeats): TuneRest[] {
    const time = tune.time;
    const silent = (i: number) => (own === undefined || (i >= own.from && i < own.to)) && noteAt(tune, i)?.step == null;
    const out: TuneRest[] = [];
    if (time === FREE) {
        for (let b = 0, end = lengthOf(tune); b < end; b++) if (silent(b)) out.push({ at: b, beats: 1, kind: 'crotchet' });
        return out;
    }
    for (let bar = 0, end = barEndOf(tune); bar < end; bar += time) {
        let whole = true;
        for (let b = 0; b < time; b++) whole &&= silent(bar + b);
        if (whole) {
            out.push({ at: bar, beats: time, kind: 'bar' });
            continue;
        }
        for (let b = 0; b < time; b++) {
            if (!silent(bar + b)) continue;
            if ((b === 0 || (time === 4 && b === 2)) && silent(bar + b + 1)) {
                out.push({ at: bar + b, beats: 2, kind: 'minim' });
                b++;
            } else out.push({ at: bar + b, beats: 1, kind: 'crotchet' });
        }
    }
    return out;
}

/** The pages a tune needs on the board, with room for the box after its end (where the next note goes) and for `cursor`. */
export const pagesOf = (tune: StaveTune, layout: StaveLayout, cursor = 0): number =>
    Math.max(1, Math.floor(Math.max(lengthOf(tune), cursor) / layout.perPage) + 1);

/**
 * A count-in that fits a time: kept when it is whole bars (or none), otherwise one bar (two of 2/4), so the count-in
 * leads into the first bar.
 */
export const countInFor = (time: BeatsPerBar, countIn: number): number => (countIn % time === 0 ? countIn : time === 2 ? 4 : time);
