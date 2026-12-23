// The cards in a round's or a canon's lane: one size for every card in the row (KD28), and how far apart they sit.
//
// A lane is a band across the frame for one voice: its label on the left, then a row of tiles on colour-coded cards:
// the cards before, the card in focus in the middle of the frame, and the cards after. Every card in the row is one
// size, so that nothing but the ring, the colour and the fading says which is in focus, and no card covers another.
//   - A card is made for the shape most of the song's tiles are: a picture of that shape with the same padding all
//     round it. So on a board whose tiles are one shape (nearly every board) a card fits its picture exactly. A
//     picture of another shape is drawn inside the card in its own shape.
//   - A card is as tall as the lane allows, with its ring and a clear margin above and below (KD67), and never so
//     wide that a card the style asks for is cut by the frame's right edge or runs under the lane's label.
//   - The gap between cards is a share of a card's width, so the row keeps its proportions in any frame, with any
//     number of lanes. The style's "Gap between tiles" makes the share larger or smaller.
//   - With one size of card, the ring is what says which card is in focus, so it has to be seen: it is the voice's own
//     colour, made just dark enough (on a dark frame, light enough) to stand out 3 to 1 from its lane.
// Plain arithmetic, so it is tested without a browser; index.tsx draws with it (drawVoiceConveyor).

/** What a lane leaves clear above and below its cards (with the ring), as a share of the lane's height. */
export const LANE_CLEAR = 0.06;
/** The clear space between two cards, as a share of a card's width, at the style's own "Gap between tiles". */
export const LANE_GAP = 0.12;
/** The style's own "Gap between tiles": what a new project has. */
export const LANE_GAP_AT = 150;
/** A card's padding round its picture, and its corner's radius, as a share of the card's height. */
export const LANE_PAD = 0.05;
/** What a row keeps clear at the frame's right edge and beside the lane's label, in units of the frame's scale. */
export const LANE_EDGE = 8;
/** The ring round the card in focus, in units of the frame's scale. */
export const LANE_RING = 3;
/** How strongly a lane is washed in its voice's colour, over the frame's background. */
export const LANE_WASH = 0.06;
/**
 * How far the ring round the card in focus stands out from its lane, at least: 3 to 1, the contrast WCAG asks of a
 * mark that has to be seen for the page to be followed (success criterion 1.4.11).
 */
export const RING_CONTRAST = 3;
/**
 * What the arithmetic aims over it by: a canvas holds a colour in whole numbers and rounds a lane's wash its own way,
 * a step in a channel either side, which moves the contrast by 0.03 at most.
 */
export const RING_OVER = 0.05;
/** The narrowest and the widest a card may be, width over height. */
export const LANE_SHAPES = { narrowest: 2 / 3, widest: 3 / 2 } as const;

/**
 * The shape of the picture a lane's cards are made for, width over height, from the shapes of the song's tiles: the
 * middle one. Never narrower than 2:3 or wider than 3:2, since a card that followed one long thin tile would starve
 * the rest of the row. Shapes that are not a size at all are left out, and a song with none has square cards.
 */
export function laneCardShape(tileShapes: readonly number[]): number {
    const shapes = tileShapes.filter((r) => Number.isFinite(r) && r > 0).sort((a, b) => a - b);
    if (shapes.length === 0) return 1;
    return Math.min(LANE_SHAPES.widest, Math.max(LANE_SHAPES.narrowest, shapes[Math.floor((shapes.length - 1) / 2)]));
}

export interface LaneRow {
    /** The frame's width, and the lane's height, in pixels. */
    frameWidth: number;
    laneHeight: number;
    /** Pixels to a unit of the frame's scale: 1 for a frame 360 pixels tall. */
    scale: number;
    /** Where the lane's label ends, from the frame's left edge, in pixels. */
    labelEnd: number;
    /** The shape of the picture the cards are made for, width over height (`laneCardShape`). */
    shape: number;
    /** How many cards the style shows after the card in focus, and before it. */
    nextCount: number;
    prevCount: number;
    /** The style's "Gap between tiles" (LANE_GAP_AT in a new project). */
    spacing: number;
    /** The style's main tile size ("Main tile", Size): a lane's card is never larger than the conveyor's own main tile at it. */
    tileScale: number;
}

export interface LaneCards {
    /** Every card's size, in pixels. */
    width: number;
    height: number;
    /** From one card's middle to the next. */
    step: number;
    /** The width of the ring round the card in focus. */
    ring: number;
    /** A card's padding round its picture, and its corner's radius. */
    pad: number;
}

/** The size of every card in a lane's row, and how far apart their middles are. */
export function laneCards(row: LaneRow): LaneCards {
    const ring = LANE_RING * row.scale;
    const gap = LANE_GAP * (row.spacing / LANE_GAP_AT);
    // As tall as the lane, and never larger than the conveyor's own main tile, which is 200 units at a size of 1 with
    // 12 of padding each side: so the row grows with the frame.
    const tall = Math.min(row.laneHeight * (1 - 2 * LANE_CLEAR) - ring, (200 * row.tileScale + 2 * 12) * row.scale);
    // The card in focus is in the middle of the frame: so many cards and gaps, and half a card, must fit each side.
    const edge = LANE_EDGE * row.scale;
    const across = (room: number, count: number) => room / (Math.max(0, count) * (1 + gap) + 0.5);
    const wide = Math.min(across(row.frameWidth / 2 - edge, row.nextCount), across(row.frameWidth / 2 - row.labelEnd - edge, row.prevCount));
    // The card's own shape: a picture of the cards' shape, and the padding, the same on every side.
    const shape = row.shape * (1 - 2 * LANE_PAD) + 2 * LANE_PAD;
    const height = Math.max(0, Math.min(tall, wide / shape));
    const width = height * shape;
    return { width, height, step: width * (1 + gap), ring, pad: height * LANE_PAD };
}

/** A picture `width` by `height` drawn as large as a card's inside allows, in its own shape: its size on the frame. */
export function pictureInCard(card: LaneCards, width: number, height: number): { width: number; height: number } {
    const ratio = Math.min((card.width - 2 * card.pad) / width, (card.height - 2 * card.pad) / height);
    return { width: width * ratio, height: height * ratio };
}

type Rgb = readonly [number, number, number];

/** A colour written #rrggbb, as a colour input gives it; null for anything else. */
function rgbOf(colour: string): Rgb | null {
    const m = /^#([0-9a-f]{6})$/i.exec(colour);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
}
const hexOf = (c: Rgb): string => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
/** `share` of the way from `a` to `b`, as a canvas mixes two colours. */
const mix = (a: Rgb, b: Rgb, share: number): Rgb => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
/** Relative luminance, and the contrast of two colours, as WCAG 2 defines them. */
function luminance(c: Rgb): number {
    const part = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * part(c[0]) + 0.7152 * part(c[1]) + 0.0722 * part(c[2]);
}
const contrast = (a: Rgb, b: Rgb): number => {
    const [la, lb] = [luminance(a), luminance(b)];
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
/** Below this luminance a lane is dark: white stands out from it more than black does. (Where the two are equal.) */
const DARK_BELOW = Math.sqrt(1.05 * 0.05) - 0.05;

/** A lane's own colour: the frame's background washed in the voice's colour. Null when either is not written #rrggbb. */
export function laneColour(tint: string, background: string): string | null {
    const voice = rgbOf(tint), frame = rgbOf(background);
    return voice && frame ? hexOf(mix(frame, voice, LANE_WASH)) : null;
}

/**
 * The colour of the ring round a lane's card in focus: the voice's own colour where that stands out from its lane
 * (RING_CONTRAST, and a little over); where it does not, the same colour made darker, a twenty-fifth at a time, until
 * it does, or lighter on a dark frame. One of the two always gets there, since black or white stands out from any
 * lane. A colour that is not written #rrggbb is given back as it is.
 */
export function ringColour(tint: string, background: string): string {
    const voice = rgbOf(tint), frame = rgbOf(background);
    if (!voice || !frame) return tint;
    const lane = mix(frame, voice, LANE_WASH);
    const enough = RING_CONTRAST + RING_OVER;
    if (contrast(voice, lane) >= enough) return tint;
    const towards: Rgb = luminance(lane) >= DARK_BELOW ? [0, 0, 0] : [255, 255, 255];
    for (let step = 1; step < 25; step++) {
        const shade = mix(voice, towards, step / 25);
        if (contrast(shade, lane) >= enough) return hexOf(shade);
    }
    return hexOf(towards);
}
