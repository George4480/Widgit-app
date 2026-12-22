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

import { FREE, STAVE_PAGE, barLinesOf, boxOf, freeLayoutOf, layoutOf, staveTop, type BeatsPerBar, type Free, type StaveKey, type StaveLayout } from '../notation/stave-board';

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
 * white edge is as wide round a corner as along a side (the owner, 22 December 2026: every one of the cards "would look
 * better everywhere with rounded corners"). The picture's file is square, as it was drawn: its corners are cut at the
 * drawing only. Square only where the edge is as wide as the card's corner is round.
 */
export const pictureCorner = (side: number, k: number): number => Math.max(0, CARD.corner * k - side * CARD.edge);
/** The ring round the card sounding, and how far the lit box reaches past a card, at k = 1. */
export const RING = 3;
export const LIT_PAD = 4;
/** Room under a line of the rhythm lane's cards for a tie, at k = 1. */
export const TIE_ROOM = 10;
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

export interface LaneArea {
    readonly lane: LaneName;
    readonly rect: Rect;
    readonly label: Label;
    /** Where the stave's page (0, 0) is in the frame: a beat's column is its box, `scale` frame pixels to a page pixel. */
    readonly origin: { readonly x: number; readonly y: number };
    /** The cards of the rhythm and pitch lanes: how big, and the middle of each line's row. */
    readonly cards?: { readonly side: number; readonly rows: readonly number[] };
    /** The stave's paper in the notation lane. */
    readonly paper?: Rect;
}

export interface LanesGeometry {
    readonly k: number;
    readonly style: LanesStyle;
    /** The tune's lines in the lanes: a page of BARS_PER_PAGE bars in LINES_PER_PAGE lines. */
    readonly layout: StaveLayout;
    /** Frame pixels to a pixel of the stave's page. */
    readonly scale: number;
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

/** How wide a label is drawn with its name `nameWidth` wide: its picture, the name, and the pill's round end. */
export const labelWidth = (l: Label, nameWidth: number, k: number): number => l.text.x - l.rect.x + nameWidth + PILL.end * k;

// ---- Pages and beats ----

/** The page a beat is on (a page is perPage beats; before the first beat, the first page). */
export const pageOf = (layout: StaveLayout, beat: number): number => Math.max(0, Math.floor(beat / layout.perPage));

/** A beat's column in an area: the line of its page it is on, and its box across the frame. */
export function columnOf(g: LanesGeometry, area: LaneArea, beat: number): { readonly line: number; readonly x: number; readonly width: number } {
    const b = boxOf(g.layout, beat);
    return { line: b.line, x: area.origin.x + b.rect.x * g.scale, width: b.rect.width * g.scale };
}

/** A beat's box on the stave, in the frame. */
export function boxRectOf(g: LanesGeometry, area: LaneArea, beat: number): Rect {
    const r = boxOf(g.layout, beat).rect;
    return { x: area.origin.x + r.x * g.scale, y: area.origin.y + r.y * g.scale, width: r.width * g.scale, height: r.height * g.scale };
}

/** Where the card of a beat goes in a card lane: in the middle of its column, on its line's row. */
export function cardRectOf(g: LanesGeometry, area: LaneArea, beat: number): Rect {
    const c = columnOf(g, area, beat);
    const side = area.cards?.side ?? 0;
    const cy = area.cards?.rows[c.line] ?? area.rect.y + area.rect.height / 2;
    return { x: c.x + (c.width - side) / 2, y: cy - side / 2, width: side, height: side };
}

/**
 * Where the pitch under a beat's note is written on the stave, in the frame: under its box and as wide, down to the end
 * of the stave's reach.
 */
export function nameRectOf(g: LanesGeometry, area: LaneArea, beat: number): Rect {
    const b = boxOf(g.layout, beat);
    const top = b.rect.y + b.rect.height, bottom = staveTop(b.line) + STAVE_REACH.below * S;
    return { x: area.origin.x + b.rect.x * g.scale, y: area.origin.y + top * g.scale, width: b.rect.width * g.scale, height: (bottom - top) * g.scale };
}

/** The bar lines between the bars of a line, across the frame in an area. */
export const barLinesIn = (g: LanesGeometry, area: LaneArea): number[] => barLinesOf(g.layout).map((x) => area.origin.x + x * g.scale);

/** Where a line of an area starts and ends across the frame: its first box's left and its last box's right. */
export function lineSpan(g: LanesGeometry, area: LaneArea): { readonly from: number; readonly to: number } {
    const first = boxOf(g.layout, 0).rect, last = boxOf(g.layout, g.layout.perLine - 1).rect;
    return { from: area.origin.x + first.x * g.scale, to: area.origin.x + (last.x + last.width) * g.scale };
}
