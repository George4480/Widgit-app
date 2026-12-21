// Where everything in a lanes frame goes: the lanes, the cards in each, the stave, the labels and the lines between.
//
// A lanes video shows one tune three ways at once (docs/cohesion.md, stage A): its rhythm as syllable cards, the stave
// it was written on, and its pitch as bells. Two layouts, as the owner chose both:
//   'lanes'      three rows, one under another, as a canon's voices are stacked; every lane's "now" in one column, so
//                the card sounding, the box lit on the stave and the bell ringing line up.
//   'lanesGrid'  a 2 x 2 grid, each lane in its own square; the fourth square names the tune until words have a lane.
//
// The cards are sized and faded as See Song's conveyor draws its tiles by default (src/project/defaults.ts: the tile now
// 1.1, the ones either side 0.7, faded to 0.4 before and 0.7 after), but placed edge to edge with a small gap, so a card
// never covers its neighbour's word.
//
// Pure: sizes and places in the frame's pixels, `k` of them to a pixel of a 360-pixel-high frame, as every other size in a
// See Song frame is (frameScale).

export type LanesStyle = 'lanes' | 'lanesGrid';
export const LANES_STYLES: readonly LanesStyle[] = ['lanes', 'lanesGrid'];
export const isLanesStyle = (mode: unknown): mode is LanesStyle => mode === 'lanes' || mode === 'lanesGrid';

/** The three sections a lane is from: Rhythm's cards, Notation's stave, Pitch's bells. */
export type LaneName = 'rhythm' | 'notation' | 'pitch';
export const LANE_NAMES: Readonly<Record<LaneName, string>> = { rhythm: 'Rhythm', notation: 'Notation', pitch: 'Pitch' };

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** The cards of a lane, in conveyor pixels (a card 200 across at scale 1, as See Song's conveyor tile is). */
export const CARDS = {
    base: 200,
    now: { scale: 1.1, pad: 12, opacity: 1 },
    before: { scale: 0.7, pad: 8, opacity: 0.4 },
    /** The first card after now; each one after it is this much smaller and fainter again. */
    after: { scale: 0.7, pad: 8, opacity: 0.7, shrink: 0.9, fade: 0.8 },
    gap: 10,
    corner: 12,
} as const;

/** The ring around the card now, in frame pixels at k = 1. */
export const RING = 3;
/** How much higher the rhythm lane's cards sit in the rows, so a tie fits under them, in frame pixels at k = 1. */
export const TIE_ROOM = 3;
const LABEL = { height: 30, inset: 3, gapAfterIcon: 8, end: 12, font: 13 };

/** Where a card goes: which card (-1 the one before, 0 now, 1 the next...), its centre, the square its picture fits in, the white back's padding and corners, and how opaque. */
export interface CardSlot {
    readonly offset: number;
    readonly cx: number;
    readonly cy: number;
    readonly side: number;
    readonly pad: number;
    readonly corner: number;
    readonly opacity: number;
}

/** The outside of a card's white back. */
export const cardRect = (s: CardSlot): Rect => ({ x: s.cx - s.side / 2 - s.pad, y: s.cy - s.side / 2 - s.pad, width: s.side + 2 * s.pad, height: s.side + 2 * s.pad });

/** How tall a lane of cards is in conveyor pixels: the card now with its padding, and its ring. */
const TALLEST = CARDS.base * CARDS.now.scale + 2 * CARDS.now.pad;

/**
 * The cards of a lane with "now" centred at (cx, cy), `unit` frame pixels to a conveyor pixel: one card before and up to
 * `after` after, edge to edge with a small gap, as many as fit between `left` and `right` (the card before only if it fits
 * whole, each card after only if it does).
 */
export function cardSlots(cx: number, cy: number, unit: number, after: number, left: number, right: number): CardSlot[] {
    const half = (scale: number, pad: number) => (CARDS.base * scale * unit) / 2 + pad * unit;
    const gap = CARDS.gap * unit, corner = CARDS.corner * unit;
    const nowHalf = half(CARDS.now.scale, CARDS.now.pad);
    const slots: CardSlot[] = [];
    const beforeHalf = half(CARDS.before.scale, CARDS.before.pad);
    const beforeX = cx - nowHalf - gap - beforeHalf;
    if (beforeX - beforeHalf >= left) {
        slots.push({ offset: -1, cx: beforeX, cy, side: CARDS.base * CARDS.before.scale * unit, pad: CARDS.before.pad * unit, corner, opacity: CARDS.before.opacity });
    }
    slots.push({ offset: 0, cx, cy, side: CARDS.base * CARDS.now.scale * unit, pad: CARDS.now.pad * unit, corner, opacity: CARDS.now.opacity });
    let x = cx + nowHalf;
    for (let i = 1; i <= after; i++) {
        const scale = CARDS.after.scale * CARDS.after.shrink ** (i - 1);
        const h = half(scale, CARDS.after.pad);
        if (x + gap + 2 * h > right) break;
        slots.push({ offset: i, cx: x + gap + h, cy, side: CARDS.base * scale * unit, pad: CARDS.after.pad * unit, corner, opacity: CARDS.after.opacity * CARDS.after.fade ** (i - 1) });
        x += gap + 2 * h;
    }
    return slots;
}

/** A lane's label: a dark pill with the section's picture in a white circle, then its name. Its width needs the name's width at its font. */
export interface Label { readonly x: number; readonly cy: number; readonly height: number; readonly icon: number; readonly font: number }
export const labelWidth = (l: Label, nameWidth: number): number => (LABEL.inset + LABEL.gapAfterIcon + LABEL.end) * (l.height / LABEL.height) + l.icon + nameWidth;
const labelAt = (x: number, cy: number, k: number): Label => ({ x, cy, height: LABEL.height * k, icon: (LABEL.height - 2 * LABEL.inset) * k, font: LABEL.font * k });
/** Where the label's picture and name go. */
export function labelParts(l: Label): { iconX: number; iconCy: number; textX: number } {
    const u = l.height / LABEL.height;
    return { iconX: l.x + LABEL.inset * u, iconCy: l.cy, textX: l.x + LABEL.inset * u + l.icon + LABEL.gapAfterIcon * u };
}

/** The stave in a lane: its middle, how high its line is drawn, and whether it slides (its lit box held at `cx`) or is shown whole. */
export interface StavePlace {
    readonly cx: number;
    readonly cy: number;
    readonly height: number;
    readonly fit: 'slide' | 'whole';
    /** Whole: the widest it may be drawn. */
    readonly maxWidth: number;
}

export interface LaneArea {
    readonly lane: LaneName;
    readonly rect: Rect;
    readonly label: Label;
    readonly cards?: readonly CardSlot[];
    readonly stave?: StavePlace;
}

export interface LanesGeometry {
    readonly k: number;
    readonly areas: readonly LaneArea[];
    readonly dividers: readonly { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }[];
    /** The grid's fourth square, which names the tune. */
    readonly about?: Rect;
}

/** The column every lane's "now" is in, in the rows: a little right of the middle, leaving the labels room on the left. */
export const NOW_COLUMN = 0.55;

/** Where everything goes in a frame `w` by `h` pixels. */
export function lanesGeometry(style: LanesStyle, w: number, h: number): LanesGeometry {
    const k = h / 360;
    return style === 'lanes' ? rows(w, h, k) : grid(w, h, k);
}

const ORDER: readonly LaneName[] = ['rhythm', 'notation', 'pitch'];

function rows(w: number, h: number, k: number): LanesGeometry {
    const bandH = h / ORDER.length;
    // The card now, its padding and ring fill the band but for a margin above and below; never larger than the conveyor's own.
    const unit = Math.max(0, Math.min(k, (bandH * (1 - 2 * 0.06) - RING * k) / TALLEST));
    const cx = w * NOW_COLUMN;
    const margin = 10 * k;
    const areas = ORDER.map((lane, i): LaneArea => {
        const rect = { x: 0, y: bandH * i, width: w, height: bandH };
        // The rhythm lane's cards sit a little higher, leaving room under them for a tie.
        const cy = rect.y + bandH / 2 - (lane === 'rhythm' ? TIE_ROOM * k : 0);
        const label = labelAt(12 * k, rect.y + bandH / 2, k);
        if (lane === 'notation') return { lane, rect, label, stave: { cx, cy, height: bandH * 0.8, fit: 'slide', maxWidth: w } };
        return { lane, rect, label, cards: cardSlots(cx, cy, unit, 2, margin, w - margin) };
    });
    const dividers = [1, 2].map((i) => ({ x0: 0, y0: bandH * i, x1: w, y1: bandH * i }));
    return { k, areas, dividers };
}

function grid(w: number, h: number, k: number): LanesGeometry {
    const cw = w / 2, ch = h / 2;
    const cell = (i: number): Rect => ({ x: (i % 2) * cw, y: Math.floor(i / 2) * ch, width: cw, height: ch });
    const head = 46 * k;
    const areas = ORDER.map((lane, i): LaneArea => {
        const rect = cell(i);
        const label = labelAt(rect.x + 10 * k, rect.y + 24 * k, k);
        const room = ch - head;
        const cy = rect.y + head + room / 2 - 4 * k;
        if (lane === 'notation') return { lane, rect, label, stave: { cx: rect.x + cw / 2, cy, height: room * 0.8, fit: 'whole', maxWidth: cw - 20 * k } };
        // Sized to the room under the label, and to the cell's width with one card after now.
        const byHeight = (room * 0.88 - RING * k) / TALLEST;
        const reach = CARDS.base * CARDS.now.scale / 2 + CARDS.now.pad + CARDS.gap + CARDS.base * CARDS.after.scale + 2 * CARDS.after.pad;
        const byWidth = (cw / 2 - 10 * k) / reach;
        const unit = Math.max(0, Math.min(byHeight, byWidth));
        return { lane, rect, label, cards: cardSlots(rect.x + cw / 2, cy, unit, 1, rect.x + 6 * k, rect.x + cw - 6 * k) };
    });
    return { k, areas, dividers: [{ x0: cw, y0: 0, x1: cw, y1: h }, { x0: 0, y0: ch, x1: w, y1: ch }], about: cell(3) };
}
