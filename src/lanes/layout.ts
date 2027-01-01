// Where everything in a lanes frame goes: the lanes, the stave, the cards in each beat's column, the labels and the lines
// between.
//
// A lanes video shows one tune three ways at once (docs/cohesion.md, stage A): its rhythm as syllable cards, the stave
// it was written on, and its pitch as bells. Every card sits in the column of its own beat, under or over its note, as
// syllables and solfa are written under a stave: the stave is drawn at the lanes' own spacing, so each of its beat boxes
// is a column every lane shares. Nothing slides: a page of whole bars is shown, the beat now is lit in its column in every
// lane, and the page turns at a bar line. Two layouts, as the owner chose both:
//   'lanes'      three rows, one under another, a page of bars in each; the columns run straight down all three.
//   'lanesGrid'  a 2 x 2 grid, each lane in its own square, the page's bars in two lines in each; a beat's column is in the
//                same place in every square. The fourth square names the tune until words have a lane.
// Each lane is named by the same label in both: a dark pill, the section's picture in a white circle and then its name.
//
// Pure: sizes and places in the frame's pixels, `k` of them to a pixel of a 360-pixel-high frame, as every other size in a
// See Song frame is (frameScale). The stave's own drawing is in its page's pixels (src/notation/stave-board.ts), drawn
// `scale` frame pixels to one.

import {
    FREE, STAVE_KEYS, STAVE_PAGE, barLinesOf, boxOf, freeLayoutOf, isBeatsPerBar, layoutOf, signsRoomOf, staveTop,
    type BeatsPerBar, type Free, type StaveKey, type StaveLayout,
} from '../notation/stave-board';
import { LINE } from '../notation/rhythm-line';

export type LanesStyle = 'lanes' | 'lanesGrid';
export const LANES_STYLES: readonly LanesStyle[] = ['lanes', 'lanesGrid'];
export const isLanesStyle = (mode: unknown): mode is LanesStyle => mode === 'lanes' || mode === 'lanesGrid';

/** The three sections a lane is from: Rhythm's cards, Notation's stave, Pitch's bells. */
export type LaneName = 'rhythm' | 'notation' | 'pitch';
export const LANE_NAMES: Readonly<Record<LaneName, string>> = { rhythm: 'Rhythm', notation: 'Notation', pitch: 'Pitch' };

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/**
 * The bars a page holds: two (four of 2/4, whose bars are half as long), so a page is six or eight beats and its cards are
 * big enough to read across a room. A tune of two bars of 4/4 is one page.
 */
export const BARS_PER_PAGE: Readonly<Record<BeatsPerBar, number>> = { 4: 2, 3: 2, 2: 4 };
/**
 * The beats a page holds of a tune with no bars (a board of cards): eight, so its cards are as big as those of a tune in
 * bars. It is a page's length and nothing more: a page of such a tune ends where its room does, not at a bar line.
 */
export const FREE_BEATS_PER_PAGE = 8;
/** The lines a page is drawn in: one in the rows; two in each square of the grid, so its cards are as big as the rows'. */
export const LINES_PER_PAGE: Readonly<Record<LanesStyle, number>> = { lanes: 1, lanesGrid: 2 };

const S = STAVE_PAGE.space;
/** A line of stave, from the top of its clef to below the pitches under its notes, in stave spaces from its top line. */
export const STAVE_REACH = { above: STAVE_PAGE.band.above, below: STAVE_PAGE.band.below } as const;

/**
 * A card's share of its beat's column (the rest is the gap between it and the next); its corners, at k = 1; and its
 * white edge round its picture, as a share of the card's side.
 */
export const CARD = { share: 0.9, corner: 6, edge: 0.06 } as const;
/**
 * The corners of a card's picture, for a card `side` wide: round, about the same middle as the card's own, so that the
 * white edge is as wide round a corner as along a side (the owner, 22 December 2026: every card's corners are round,
 * everywhere). The picture's file is square, as it was drawn: its corners are cut at the drawing only. Square only where
 * the edge is as wide as the card's corner is round.
 */
export const pictureCorner = (side: number, k: number): number => Math.max(0, CARD.corner * k - side * CARD.edge);
/** The ring round the card sounding, and how far the lit box reaches past a card, at k = 1. */
export const RING = 3;
export const LIT_PAD = 4;
/** Room under a line of the rhythm lane's cards for a tie, at k = 1. */
export const TIE_ROOM = 10;
/** Room over a printed lane's cards for which time through it is (drawMarks), at marks = 1. */
export const TIMES_ROOM = 19;
/** How the past cards are faded. */
export const PAST_OPACITY = 0.4;
/**
 * A card that goes on sounding a note struck before it (a card tied to the one before, or a bell written again where its
 * line or page ends): how strong its picture is drawn, and the width and the dashes of its edge, at k = 1. It is not a
 * fresh attack, and must not look like one.
 */
export const TIED = { picture: 0.45, edge: 1.5, dash: [5, 3.5] } as const;

/**
 * A lane's label, the same in both styles: a dark pill with the section's picture in a white circle and then its name,
 * beside the lane in a column (the rows) or over it (the grid). Its width is its name's (labelWidth).
 */
export interface Label {
    /** Where the pill starts, and its height (its width is 0: see labelWidth). */
    readonly rect: Rect;
    /** The picture's circle: its middle and its diameter. */
    readonly icon: { readonly cx: number; readonly cy: number; readonly size: number };
    /** The name: where it starts, the height its letters are centred on, and the most it may be wide. */
    readonly text: { readonly x: number; readonly y: number; readonly width: number };
    readonly font: number;
}

/** A label at k = 1: the pill's height, its picture's circle and how far in from the round end, the gap before the name, and the round end after it. */
export const PILL = { height: 20, icon: 16, inset: 2, gap: 6, end: 9, font: 10 } as const;
/**
 * How much of a section's picture a label cuts off each side, as a share of the picture's width, to lose its dark frame.
 * The frame reaches 21 of the picture's 560 pixels in at its deepest; the picture is drawn some 35 times smaller in a
 * 360-pixel frame, so a pixel at the circle's edge takes in the picture 17 pixels either side of it, and 40 keeps the
 * frame out of that. A label draws the picture this much larger than its circle each way. The picture's file is as it
 * was drawn: the frame is cut at the drawing only (the owner, 22 December 2026: "Remove unwanted frames through
 * presentation cropping or masking only. Preserve the originals").
 */
export const ICON_FRAME = 40 / 560;
/**
 * The rows' column of labels at k = 1: as wide as the widest pill, Notation's, in the app's font, Andika (75.85). A name
 * that would not fit, in another font, is drawn smaller to fit it. Every pixel here is taken from the lanes' columns.
 */
export const LABEL_COLUMN = 76;

/** A lane's place in a frame, whichever lane it is: where it is, and its cards or its paper. */
export interface LanePlace {
    readonly rect: Rect;
    /** Where the stave's page (0, 0) is in the frame: a beat's column is its box, `scale` frame pixels to a page pixel. */
    readonly origin: { readonly x: number; readonly y: number };
    /** The cards of a lane of cards: how big, and the middle of each line's row. */
    readonly cards?: { readonly side: number; readonly rows: readonly number[] };
    /** The stave's paper in a lane that is a stave. */
    readonly paper?: Rect;
}

export interface LaneArea extends LanePlace {
    readonly lane: LaneName;
    readonly label: Label;
}

/** What every lane of a frame shares: the frame's scale, the lines its beats are laid in, and the stave's scale. */
export interface LanesGrid {
    readonly k: number;
    /** The lines in the lanes: a page of bars in its lines, every beat a column. */
    readonly layout: StaveLayout;
    /** Frame pixels to a pixel of the stave's page. */
    readonly scale: number;
}

export interface LanesGeometry extends LanesGrid {
    readonly style: LanesStyle;
    readonly areas: readonly LaneArea[];
    readonly dividers: readonly { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }[];
    /** The grid's fourth square, which names the tune. */
    readonly about?: Rect;
}

const ORDER: readonly LaneName[] = ['rhythm', 'notation', 'pitch'];

/** How tall `lines` lines of stave are, in its page's pixels: the first line's clef to the last line's pitches. */
export const staveReach = (lines: number): number => (lines - 1) * STAVE_PAGE.lineHeight + (STAVE_REACH.above + STAVE_REACH.below) * S;
/** The top of the reach of `lines` lines, in the page's pixels. */
const reachTop = staveTop(0) - STAVE_REACH.above * S;

/**
 * The stave's lines for `lines` lines across `width` frame pixels at `scale`: the paper is that wide, and the stave's
 * lines stop half a space inside it, as a board's page draws them.
 */
function staveLayout(time: BeatsPerBar | Free, key: StaveKey, style: LanesStyle, width: number, scale: number): StaveLayout {
    const lines = LINES_PER_PAGE[style];
    const side = STAVE_PAGE.band.side * S;
    const right = STAVE_PAGE.left + width / scale - 2 * side;
    return time === FREE ? freeLayoutOf(key, { beats: FREE_BEATS_PER_PAGE / lines, lines, right }) : layoutOf(time, key, { bars: BARS_PER_PAGE[time] / lines, lines, right });
}

/** The beats a line of the lanes holds, in a style: where a held note of a tune with no bars is cut and tied. */
export const beatsPerLine = (style: LanesStyle, time: BeatsPerBar | Free): number =>
    (time === FREE ? FREE_BEATS_PER_PAGE : BARS_PER_PAGE[time] * time) / LINES_PER_PAGE[style];

/** Where everything goes in a frame `w` by `h` pixels, for a tune in `time` (FREE for one with no bars) and `key`. */
export function lanesGeometry(style: LanesStyle, w: number, h: number, time: BeatsPerBar | Free, key: StaveKey): LanesGeometry {
    const k = h / 360;
    return style === 'lanes' ? rows(w, h, k, time, key) : grid(w, h, k, time, key);
}

/** The card side for a column `column` wide in a row `room` high: the card's share of the column, no taller than the row lets it be. */
const cardSide = (column: number, room: number): number => Math.max(0, Math.min(column * CARD.share, room));

function rows(w: number, h: number, k: number, time: BeatsPerBar | Free, key: StaveKey): LanesGeometry {
    const bandH = h / ORDER.length;
    const margin = 6 * k;
    // The labels in a column at the left; the lanes' columns start after them, where the stave starts, as far from the
    // labels as the labels are from the frame's edge.
    const left = margin + LABEL_COLUMN * k + margin, right = w - 8 * k;
    const scale = (bandH - 2 * margin) / staveReach(1);
    const layout = staveLayout(time, key, 'lanes', right - left, scale);
    const ox = left + STAVE_PAGE.band.side * S * scale - STAVE_PAGE.left * scale;
    const column = layout.boxWidth * scale;
    // Every card the same size in both lanes: as large as its column, and as the band leaves it room for a tie under it.
    const side = cardSide(column, bandH - 2 * margin - 2 * (LIT_PAD + RING) * k - TIE_ROOM * k);
    const areas = ORDER.map((lane, i): LaneArea => {
        const rect = { x: 0, y: bandH * i, width: w, height: bandH };
        const mid = rect.y + bandH / 2;
        const label = pillLabel(margin, mid - (PILL.height * k) / 2, k, LABEL_COLUMN * k);
        // The stave's reach in the middle of its band.
        const oy = mid - (reachTop + staveReach(1) / 2) * scale;
        const origin = { x: ox, y: oy };
        if (lane === 'notation') {
            const paper = { x: left, y: oy + reachTop * scale, width: right - left, height: staveReach(1) * scale };
            return { lane, rect, label, origin, paper };
        }
        // A card in the middle of its band, the rhythm lane's a little higher to leave room under it for a tie.
        const tie = lane === 'rhythm' ? TIE_ROOM * k : 0;
        return { lane, rect, label, origin, cards: { side, rows: [mid - tie / 2] } };
    });
    const dividers = [1, 2].map((i) => ({ x0: 0, y0: bandH * i, x1: w, y1: bandH * i }));
    return { k, style: 'lanes', layout, scale, areas, dividers };
}

function grid(w: number, h: number, k: number, time: BeatsPerBar | Free, key: StaveKey): LanesGeometry {
    const cw = w / 2, ch = h / 2;
    const cell = (i: number): Rect => ({ x: (i % 2) * cw, y: Math.floor(i / 2) * ch, width: cw, height: ch });
    const head = 30 * k, margin = 6 * k;
    const lines = LINES_PER_PAGE.lanesGrid;
    // The same page in every square, the same distance in from its left and down from its label: a beat's column is in
    // the same place in each, and a line of cards is level with the line of stave it is the beats of.
    const room = { width: cw - 2 * margin, height: ch - head - margin };
    const scale = room.height / staveReach(lines);
    const layout = staveLayout(time, key, 'lanesGrid', room.width, scale);
    const column = layout.boxWidth * scale;
    const rowsOf = (oy: number) => Array.from({ length: lines }, (_, l) => oy + (staveTop(l) + (STAVE_PAGE.box.top + STAVE_PAGE.box.height / 2) * S) * scale);
    // Every card the same size in both lanes: as large as its column, and as a line of stave leaves it room for a tie under it.
    const side = cardSide(column, STAVE_PAGE.lineHeight * scale - 2 * (LIT_PAD + RING) * k - TIE_ROOM * k);
    const areas = ORDER.map((lane, i): LaneArea => {
        const rect = cell(i);
        const label = pillLabel(rect.x + margin, rect.y + 5 * k, k);
        const origin = { x: rect.x + margin + STAVE_PAGE.band.side * S * scale - STAVE_PAGE.left * scale, y: rect.y + head - reachTop * scale };
        if (lane === 'notation') {
            const paper = { x: rect.x + margin, y: rect.y + head, width: room.width, height: room.height };
            return { lane, rect, label, origin, paper };
        }
        // Each line of cards level with its line of stave, the rhythm lane's a little higher to leave room under it for a tie.
        const tie = lane === 'rhythm' ? TIE_ROOM * k : 0;
        return { lane, rect, label, origin, cards: { side, rows: rowsOf(origin.y).map((cy) => cy - tie / 2) } };
    });
    return { k, style: 'lanesGrid', layout, scale, areas, dividers: [{ x0: cw, y0: 0, x1: cw, y1: h }, { x0: 0, y0: ch, x1: w, y1: ch }], about: cell(3) };
}

/** A label starting at (x, y): the section's picture, then its name, across the pill's middle; the pill no wider than `room`. */
function pillLabel(x: number, y: number, k: number, room = Infinity): Label {
    const height = PILL.height * k, size = PILL.icon * k, inset = PILL.inset * k;
    const start = x + inset + size + PILL.gap * k;
    return {
        rect: { x, y, width: 0, height },
        icon: { cx: x + inset + size / 2, cy: y + height / 2, size },
        text: { x: start, y: y + height / 2, width: room - (start - x) - PILL.end * k },
        font: PILL.font * k,
    };
}

// ---- One piece, several parts: a lane for each part ----

/**
 * A lane of a piece of several parts: cards (with room under them for a tie where they are tied), a stave in its tune's
 * key, or a rhythm's one line. In print, the cards of a part that starts again are small enough on every line to have which
 * time through it is over them (`times`), and make way for that on the line where it is written: `here`.
 */
export type PartsLaneShape =
    | { readonly as: 'cards'; readonly ties: boolean; readonly times?: 'here' | 'elsewhere' }
    | { readonly as: 'stave'; readonly key: StaveKey }
    | { readonly as: 'line' };

export interface PartsShape {
    /** Beats in a bar, or null for a piece with no bars. */
    readonly time: number | null;
    /** The lanes, the first at the top. */
    readonly lanes: readonly PartsLaneShape[];
}

/**
 * How a piece's lanes are fitted into a frame. Left out, the frame is a page of a video: a column of the lanes' heads, a
 * page of the piece's beats, and the frame's height shared out among the lanes. A timeline is the same lanes with the
 * whole piece on its one line, lanes of a height of their own, their heads beside the frame and not in it, and a ruler of
 * the beats over the lanes. A line of a printed page is as a timeline's, with a few bars of the piece on it.
 */
export interface PartsFit {
    /** The beats on the frame's one line, made up to whole bars: the whole piece's, for a timeline. Left out: a page's (partsPageBeats). */
    readonly beats?: number;
    /** How tall each lane is, in the frame's pixels. Left out: the frame's height shared among the lanes (no fewer than three shares). */
    readonly band?: number;
    /** Whether the frame has the lanes' heads in it, in a column at its left, and how large they are: as large as the marks where left out, and none where false. */
    readonly heads?: false | number;
    /** Room over the lanes for a ruler of the beats, in the frame's pixels: none where left out. */
    readonly ruler?: number;
    /** How large the marks and the ruler's writing are (PartsGeometry's `marks`), where a lane may be too low for them to be read at its own size. Left out: the frame's size, or on a timeline the lanes'. */
    readonly marks?: number;
}

export interface PartsGeometry extends LanesGrid {
    /**
     * Frame pixels to a pixel of a 360-pixel-high frame, for what has to be read across a room however many lanes there
     * are: the heads, the numbers of a wait, the mark on the beat a part comes in on, which time through. In a page of a
     * video `k` is the lanes' own, smaller where they are lower, and this is the frame's. On a timeline the two are one.
     */
    readonly marks: number;
    /** How large the heads are, 1 being HEAD's own sizes, and how wide their column is, at the frame's left: both 0 where the frame has none. The lanes' grounds start after it. */
    readonly headSize: number;
    readonly heads: number;
    /** A place for each lane, in the lanes' order. */
    readonly areas: readonly LanePlace[];
    readonly dividers: readonly { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }[];
    /** The ruler's height (0 for none): it lies across the top of the frame. */
    readonly ruler: number;
    /** Where the lanes start and end, down the frame. */
    readonly span: { readonly top: number; readonly bottom: number };
    /** The beats in a bar of the piece, or null where it has no bars. */
    readonly time: number | null;
}

/** The key a layout names where no lane is a stave: the one with no sharps or flats. Nothing is drawn from it. */
const NO_KEY = STAVE_KEYS[0];
/** The most beats a page of a piece's lanes holds: as a tune's page (BARS_PER_PAGE, FREE_BEATS_PER_PAGE). */
const PAGE_BEATS = FREE_BEATS_PER_PAGE;
/** The fewest bands a frame is cut into: one lane or two are as tall as each of three would be, in the frame's middle. */
const LEAST_BANDS = 3;
/** The height of a lane at k = 1: a third of a frame 360 high. Everything in a lane is sized from it. */
export const BAND = 120;

/** The beats a page of a piece's lanes holds: whole bars, as many as come to PAGE_BEATS or fewer (one bar, of a bar longer than that); PAGE_BEATS where the piece has no bars. */
export const partsPageBeats = (time: number | null): number => (time === null ? PAGE_BEATS : Math.max(1, Math.floor(PAGE_BEATS / time)) * time);
/** The beats a line of one part by itself holds, where it has two lines: half a page's, or a whole bar where that is no whole number of bars. */
export const partsHalfBeats = (time: number | null): number => { const half = partsPageBeats(time) / 2; return time === null || half % time === 0 ? half : time; };

/**
 * A lane's head, in a video of a piece: the lane's colour down its edge, a picture of how its part is shown, and the
 * part's name under it, as the head beside it has on the page. Sizes at marks = 1: how wide the edge is; the most a side
 * of the picture is; the name's letters, and the least they may be where a long word needs them smaller; from one line of
 * them to the next; the gap between picture and name; and what is left free round the two. A small sign may stand on the
 * picture's corner, on a tile of the page's own colour for them.
 */
export const HEAD = { edge: 5, picture: 64, font: 10, least: 8, line: 11.5, gap: 2.5, free: 3.5, sign: 20, signGround: '#c7c3ff' } as const;
/** The lines a name may have in its head: two, where the lane is high enough to leave its picture the larger part. */
export const headLinesMost = (height: number, marks: number): number => (height >= 80 * marks ? 2 : 1);
/** How wide the column of heads is, for heads of a size: as a tune's three lanes' column of labels, so the columns of the two start at one place. */
export const headsRoom = (size: number): number => 6 * size + LABEL_COLUMN * size;
/** How wide a line of a name may be in a column of heads `heads` wide. */
export const headNameRoom = (heads: number, marks: number): number => heads - (HEAD.edge + 2 * HEAD.free) * marks;

/**
 * Where a head's things go beside the lane at `lane`, in a column `heads` wide, for names of `lines` lines at most: the
 * picture and the name one under the other in the middle of the lane. Every head of a frame is given the same `lines`, so
 * their pictures are one size and stand at one height in their lanes.
 */
export function headIn(lane: Rect, heads: number, marks: number, lines: number): { readonly rect: Rect; readonly edge: Rect; readonly picture: Rect; readonly name: { readonly x: number; readonly y: number } } {
    const words = lines * HEAD.line * marks, gap = HEAD.gap * marks, edge = HEAD.edge * marks;
    const side = Math.max(0, Math.min(HEAD.picture * marks, headNameRoom(heads, marks), lane.height - 2 * HEAD.free * marks - gap - words));
    const cx = edge + (heads - edge) / 2, top = lane.y + (lane.height - side - gap - words) / 2;
    return {
        rect: { x: 0, y: lane.y, width: heads, height: lane.height },
        edge: { x: 0, y: lane.y, width: edge, height: lane.height },
        picture: { x: cx - side / 2, y: top, width: side, height: side },
        // The middle of the name's first line.
        name: { x: cx, y: top + side + gap + (HEAD.line * marks) / 2 },
    };
}

/** The beats a frame's one line holds: a page's, or as many as a fit gives, made up to whole bars. */
export const lineBeats = (time: number | null, fit: PartsFit): number => {
    if (fit.beats === undefined) return partsPageBeats(time);
    const beats = Math.max(1, Math.ceil(fit.beats));
    return time === null ? beats : Math.ceil(beats / time) * time;
};

/**
 * What a frame's line has before its first box, in the stave's spaces: the clef, the widest key signature among the
 * staves, and the time signature (or the lead of a line with no bars) where there is a stave; the narrower clef of
 * untuned percussion and the same where there is a rhythm on one line and no stave; nothing with neither.
 */
function leadOf(shape: PartsShape): { readonly lead: number; readonly key: StaveKey } {
    const P = STAVE_PAGE;
    const staves = shape.lanes.filter((l): l is Extract<PartsLaneShape, { as: 'stave' }> => l.as === 'stave');
    const signs = staves.reduce((room, l) => Math.max(room, signsRoomOf(l.key)), 0);
    const clef = staves.length > 0 ? P.clef : shape.lanes.some((l) => l.as === 'line') ? LINE.clef.room : 0;
    return { lead: clef === 0 ? 0 : clef + signs + (shape.time === null ? P.lead : P.time), key: staves[0]?.key ?? NO_KEY };
}

/** How large a fit's heads are, beside marks of a size: 0 for none. */
const headSizeOf = (fit: PartsFit, marks: number): number => (fit.heads === false ? 0 : fit.heads ?? marks);

/** The frame's pixels at each side of the lanes' columns, the room over and under what is in a lane, and the stave's scale, for lanes `band` high at scale `k`. */
function sidesOf(band: number, k: number, marks: number, headSize: number): { readonly margin: number; readonly heads: number; readonly left: number; readonly rightPad: number; readonly scale: number } {
    const margin = 6 * k, heads = headsRoom(headSize);
    return { margin, heads, left: heads + 6 * marks, rightPad: 8 * marks, scale: (band - 2 * margin) / staveReach(1) };
}

/**
 * Where everything goes in a frame `w` by `h` pixels for a piece of several parts: a lane for each part, one under
 * another, the piece's beats in each, the columns running straight down them all.
 *
 * It is the rows of a tune's lanes (rows, above) for any lanes in any order: three lanes of cards, a stave over cards,
 * two staves. Cards over a stave over cards, in a tune's time and key, are placed exactly as a tune's three lanes are.
 * What differs for other pieces follows from what the lanes are:
 *   - with no stave and no rhythm on a line among them, no room is kept for a clef: the columns start where the lanes do;
 *   - staves in different keys share their columns, which start after the widest key signature among them;
 *   - more than three lanes are each lower, and all that is in them is smaller with them, the gaps and the strokes too: a
 *     card is as large as its beat's column leaves it until a lane is lower than that. What is read across a room, the
 *     heads and the marks, stays as large as it is beside three (`marks`). Fewer than three are no taller than three
 *     would be, in the middle of the frame, so a part looks the same beside one other as it does among more.
 * A stave, as a rhythm's one line, is written in 2, 3 or 4 beats in a bar, or with no bars: a piece in another time has
 * lanes of cards only.
 *
 * `fit` says how the lanes are fitted in (PartsFit): a page of a video where left out, or a timeline of the whole piece.
 */
export function partsGeometry(w: number, h: number, shape: PartsShape, fit: PartsFit = {}): PartsGeometry {
    const P = STAVE_PAGE;
    const n = shape.lanes.length;
    const ruler = fit.ruler ?? 0;
    const bandH = fit.band ?? (h - ruler) / Math.max(n, LEAST_BANDS);
    const k = bandH / BAND, marks = fit.marks ?? (fit.band === undefined ? h / 360 : k);
    const top = fit.band === undefined ? ruler + (h - ruler - n * bandH) / 2 : ruler;
    const headSize = headSizeOf(fit, marks);
    const { margin, heads, left, rightPad, scale } = sidesOf(bandH, k, marks, headSize);
    const right = w - rightPad;

    // The line: of whole bars. Its first box follows what a stave has before it (leadOf); with no stave, it is where the lanes start.
    const { lead, key } = leadOf(shape);
    const time = shape.time;
    const perLine = lineBeats(time, fit);
    const bars = time === null ? 1 : perLine / time;
    const firstBox = P.left + lead * S;
    const lineEnd = P.left + (right - left) / scale - 2 * P.band.side * S;
    const room = lineEnd - P.endPad * S - firstBox;
    const boxWidth = (room - (perLine - bars) * P.gap * S - (bars - 1) * P.barGap * S) / perLine;
    const layout: StaveLayout = {
        // A line's bar gaps are counted from its time whatever the time is (boxLeft); only a stave needs it to be one a stave writes.
        time: time === null ? FREE : time as BeatsPerBar,
        key, perLine, perPage: perLine, lines: 1, firstBox, boxWidth, lineEnd,
    };

    const ox = left + P.band.side * S * scale - P.left * scale;
    const column = boxWidth * scale;
    // What a printed lane of cards keeps over them and under them, where which time through it is, is written over them.
    const over = TIMES_ROOM * marks, under = (ties: boolean) => (ties ? TIE_ROOM * k : margin);
    // Every card is one size: as large as its column, and as the lane that has the least room for it.
    const side = cardSide(column, Math.min(bandH - 2 * margin - 2 * (LIT_PAD + RING) * k - TIE_ROOM * k, ...shape.lanes.map((l) => (l.as === 'cards' && l.times ? bandH - over - under(l.ties) : bandH))));
    const areas = shape.lanes.map((lane, i): LanePlace => {
        const rect = { x: 0, y: top + bandH * i, width: w, height: bandH };
        const mid = rect.y + bandH / 2;
        const oy = mid - (reachTop + staveReach(1) / 2) * scale;
        const origin = { x: ox, y: oy };
        if (lane.as !== 'cards') return { rect, origin, paper: { x: left, y: oy + reachTop * scale, width: right - left, height: staveReach(1) * scale } };
        // In the middle of the lane, or of what the words over them, or a tie under them, leave of it.
        const down = lane.times === 'here' ? over - under(lane.ties) : lane.ties ? -TIE_ROOM * k : 0;
        return { rect, origin, cards: { side, rows: [mid + down / 2] } };
    });
    const dividers = Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ x0: 0, y0: top + bandH * (i + 1), x1: w, y1: top + bandH * (i + 1) }));
    return { k, marks, headSize, heads, layout, scale, areas, dividers, ruler, span: { top, bottom: top + n * bandH }, time };
}

/**
 * How big a timeline's frame is, for lanes `band` high with each beat's column `column` wide (a box and the gap after
 * it) and a ruler `ruler` high: the frame partsGeometry lays the same lanes out in, with the same fit, at that column.
 */
export function partsSizeFor(shape: PartsShape, fit: PartsFit & { readonly band: number }, column: number): { readonly width: number; readonly height: number } {
    const P = STAVE_PAGE;
    const k = fit.band / BAND, marks = fit.marks ?? k;
    const { left, rightPad, scale } = sidesOf(fit.band, k, marks, headSizeOf(fit, marks));
    const perLine = lineBeats(shape.time, fit);
    const bars = shape.time === null ? 1 : perLine / shape.time;
    const boxWidth = Math.max(1, column / scale - P.gap * S);
    const room = perLine * boxWidth + (perLine - bars) * P.gap * S + (bars - 1) * P.barGap * S;
    const lineEnd = P.left + leadOf(shape).lead * S + room + P.endPad * S;
    return {
        width: left + (lineEnd - P.left + 2 * P.band.side * S) * scale + rightPad,
        height: (fit.ruler ?? 0) + shape.lanes.length * fit.band,
    };
}

/**
 * Where one beat ends and the next begins across a frame: the middle of the gap before beat `beat`'s column, which is
 * where a bar line is drawn between two bars; the line's start before its first beat, and its end after its last.
 */
export function boundaryOf(g: LanesGrid, area: LanePlace, beat: number): number {
    const { perLine } = g.layout;
    if (beat <= 0) return columnOf(g, area, 0).x - (STAVE_PAGE.gap * S * g.scale) / 2;
    if (beat >= perLine) { const last = columnOf(g, area, perLine - 1); return last.x + last.width + (STAVE_PAGE.gap * S * g.scale) / 2; }
    const before = columnOf(g, area, beat - 1), after = columnOf(g, area, beat);
    return (before.x + before.width + after.x) / 2;
}

/** The beat whose column a place across the frame is in or nearest: from 0 to the line's last. */
export function beatAt(g: LanesGrid, area: LanePlace, x: number): number {
    const { perLine } = g.layout;
    let beat = 0;
    while (beat < perLine - 1 && x >= boundaryOf(g, area, beat + 1)) beat++;
    return beat;
}


/** How wide a label is drawn with its name `nameWidth` wide: its picture, the name, and the pill's round end. */
export const labelWidth = (l: Label, nameWidth: number, k: number): number => l.text.x - l.rect.x + nameWidth + PILL.end * k;

// ---- Pages and beats ----

/** The page a beat is on (a page is perPage beats; before the first beat, the first page). */
export const pageOf = (layout: StaveLayout, beat: number): number => Math.max(0, Math.floor(beat / layout.perPage));

/** A beat's column in an area: the line of its page it is on, and its box across the frame. */
export function columnOf(g: LanesGrid, area: LanePlace, beat: number): { readonly line: number; readonly x: number; readonly width: number } {
    const b = boxOf(g.layout, beat);
    return { line: b.line, x: area.origin.x + b.rect.x * g.scale, width: b.rect.width * g.scale };
}

/** A beat's box on the stave, in the frame. */
export function boxRectOf(g: LanesGrid, area: LanePlace, beat: number): Rect {
    const r = boxOf(g.layout, beat).rect;
    return { x: area.origin.x + r.x * g.scale, y: area.origin.y + r.y * g.scale, width: r.width * g.scale, height: r.height * g.scale };
}

/** Where the card of a beat goes in a card lane: in the middle of its column, on its line's row. */
export function cardRectOf(g: LanesGrid, area: LanePlace, beat: number): Rect {
    const c = columnOf(g, area, beat);
    const side = area.cards?.side ?? 0;
    const cy = area.cards?.rows[c.line] ?? area.rect.y + area.rect.height / 2;
    return { x: c.x + (c.width - side) / 2, y: cy - side / 2, width: side, height: side };
}

/**
 * Where the pitch under a beat's note is written on the stave, in the frame: under its box and as wide, down to the end
 * of the stave's reach.
 */
export function nameRectOf(g: LanesGrid, area: LanePlace, beat: number): Rect {
    const b = boxOf(g.layout, beat);
    const top = b.rect.y + b.rect.height, bottom = staveTop(b.line) + STAVE_REACH.below * S;
    return { x: area.origin.x + b.rect.x * g.scale, y: area.origin.y + top * g.scale, width: b.rect.width * g.scale, height: (bottom - top) * g.scale };
}

/** The bar lines between the bars of a line, across the frame in an area. */
export const barLinesIn = (g: LanesGrid, area: LanePlace): number[] => barLinesOf(g.layout).map((x) => area.origin.x + x * g.scale);

/** Where a line of an area starts and ends across the frame: its first box's left and its last box's right. */
export function lineSpan(g: LanesGrid, area: LanePlace): { readonly from: number; readonly to: number } {
    const first = boxOf(g.layout, 0).rect, last = boxOf(g.layout, g.layout.perLine - 1).rect;
    return { from: area.origin.x + first.x * g.scale, to: area.origin.x + (last.x + last.width) * g.scale };
}
