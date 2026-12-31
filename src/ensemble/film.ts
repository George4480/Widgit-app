// A piece as its videos show it, drawn beat by beat: the whole band, a page at a time; or one group's part by itself,
// large, on two lines. Both are the page's own lanes (frame.ts), so a film cannot differ from what the page shows.
//
// Over the first page the count-in is counted, up, as the page counts it; and when the piece is over the light goes out.
// The picture changes only with the beat: which beat a film's frame shows is beatOfFrame's (src/music/arrangement.ts).
//
// It reaches for no page: the pictures are handed in.

import { drawHeading, drawParts, FONT, INK, partHue, partsGeometryOf, strongOf, washOf, type PartsFrame, type Picture } from '../lanes/draw';
import { partsHalfBeats, type PartsFit } from '../lanes/layout';
import { countedAs, lengthOf, levelsOf, type Arrangement, type Hear } from '../music/arrangement';
import { cardsOfPiece, frameOf, type FrameLook } from './frame';

/** A film's picture: its size, and how many of them there are a second. */
export const FILM = { width: 1280, height: 720, fps: 30 } as const;

export interface FilmLook extends FrameLook {
    /** The page's own picture of a part that is not heard, once it has loaded. */
    readonly notHeard: Picture | undefined;
}

/** A part by itself, down the film's picture: its heading, and each of its lines. */
const OWN = { heading: 80, line: 320 } as const;
/** How wide the ring is round the lane of the part that a film is made without. */
const RING = 6;
/** The count-in's disc: its middle and how wide it is. Everything in it goes by its width. */
interface Disc { readonly x: number; readonly y: number; readonly side: number }
const DISCS = {
    // Over the second half of the lanes, so that how the piece begins can be read while it is counted.
    band: { x: 992, y: 360, side: 216 },
    // Over a part's second line; and under its line where it has only one.
    lines: { x: 640, y: OWN.heading + OWN.line * 1.5, side: 216 },
    line: { x: 640, y: 640, side: 144 },
} as const satisfies Record<string, Disc>;

/** The part that a film shows by itself, by its place in the piece: the one that is heard alone, and a piece's only part. Null for the whole band. */
export function aloneIn(arr: Pick<Arrangement, 'parts'>, hear: Hear): number | null {
    if (hear !== null && 'only' in hear) return arr.parts.findIndex((p) => p.id === hear.only);
    return arr.parts.length === 1 ? 0 : null;
}

/** How a part by itself is laid out: each of its lines as tall as OWN has it, half a page of the band's long, and no head beside it. */
const ownFit = (arr: Pick<Arrangement, 'time'>): PartsFit & { readonly beats: number; readonly band: number } => ({ beats: partsHalfBeats(arr.time), band: OWN.line, heads: false });

/**
 * The lines that a part by itself shows at `beat`, the upper one first, each by its place in the piece from 0. The line
 * being played keeps still. The other shows what comes after it, so when the light goes over to that one, the line it has
 * left turns to the line after; and on the piece's last line, the one before it stays where it was. A piece of one line
 * has that alone.
 */
export function linesShown(beat: number, perLine: number, beats: number): readonly number[] {
    const lines = Math.max(1, Math.ceil(beats / perLine));
    if (lines === 1) return [0];
    const on = Math.min(Math.max(Math.floor(beat / perLine), 0), lines - 1);
    const other = on + 1 < lines ? on + 1 : on - 1;
    return on % 2 === 0 ? [on, other] : [other, on];
}

/** Every card a film shows, once each: the pictures to load before its first frame. */
export function cardsOfFilm(arr: Arrangement, hear: Hear): string[] {
    const at = aloneIn(arr, hear);
    return at === null ? cardsOfPiece(arr) : cardsOfPiece(arr, ownFit(arr), at);
}

/**
 * The film's picture at `beat`: below 0 in the count-in (-1 is its last beat), and the piece's length once it is over, as
 * beatOfFrame says it. `hear` is what the film lets be heard, and so what it is of (aloneIn).
 */
export function drawFilm(ctx: CanvasRenderingContext2D, arr: Arrangement, hear: Hear, beat: number, look: FilmLook): void {
    const at = aloneIn(arr, hear);
    ctx.save();
    const disc = at === null ? drawBand(ctx, arr, hear, beat, look) : drawOwn(ctx, arr, at, beat, look);
    if (beat < 0) drawCount(ctx, disc, countedAs(arr), beat + arr.countIn);
    ctx.restore();
}

/** What a frame shows of a piece at a film's beat: nothing is lit before it begins, or after it is over. */
const shownAt = (arr: Arrangement, beat: number, look: FrameLook, fit?: PartsFit): PartsFrame => ({ ...frameOf(arr, Math.max(beat, -1), look, fit), over: beat >= lengthOf(arr) });

/** The whole band: every lane with its head, a page at a time. The lanes that are not heard say so, and the one the film is made without is ringed. */
function drawBand(ctx: CanvasRenderingContext2D, arr: Arrangement, hear: Hear, beat: number, look: FilmLook): Disc {
    const { width: w, height: h } = FILM;
    const shown = shownAt(arr, beat, look), levels = levelsOf(arr, hear);
    const frame = { ...shown, lanes: shown.lanes.map((lane, i) => (levels.get(arr.parts[i].id) === 0 ? { ...lane, head: { ...lane.head, sign: look.notHeard } } : lane)) };
    drawParts(ctx, w, h, frame);
    const without = hear !== null && 'without' in hear ? arr.parts.findIndex((p) => p.id === hear.without) : -1;
    if (without >= 0) {
        const { x, y, width, height } = partsGeometryOf(w, h, frame).areas[without].rect;
        ctx.strokeStyle = strongOf(partHue(without));
        ctx.lineWidth = RING;
        ctx.strokeRect(x + RING / 2, y + RING / 2, width - RING, height - RING);
    }
    return DISCS.band;
}

/** One part by itself: its name over it, and two lines of it, or its only line in the middle. */
function drawOwn(ctx: CanvasRenderingContext2D, arr: Arrangement, at: number, beat: number, look: FilmLook): Disc {
    const { width: w, height: h } = FILM;
    const fit = ownFit(arr), whole = shownAt(arr, beat, look, fit), lane = whole.lanes[at];
    const lines = linesShown(beat, fit.beats, whole.beats);
    // One colour from the top to the foot, the lane's own ground: a piece of one line has it above and below that line.
    ctx.fillStyle = washOf(look.background, lane.hue);
    ctx.fillRect(0, 0, w, h);
    const top = OWN.heading + (h - OWN.heading - lines.length * OWN.line) / 2;
    lines.forEach((page, i) => {
        ctx.save();
        ctx.translate(0, top + i * OWN.line);
        ctx.beginPath();
        ctx.rect(0, 0, w, OWN.line);
        ctx.clip();
        drawParts(ctx, w, OWN.line, { ...whole, lanes: [lane], page });
        ctx.restore();
    });
    drawHeading(ctx, { x: 0, y: 0, width: w, height: OWN.heading }, h, lane, look.background);
    return lines.length === 1 ? DISCS.line : DISCS.lines;
}

/**
 * The count-in, `counted` of it before this beat: the number its bar is counted by (countedAs), large on a white disc, and
 * under it a dot for each of its beats, filled as they go by, for how much of it there is. It counts up, and never down.
 */
function drawCount(ctx: CanvasRenderingContext2D, { x, y, side }: Disc, numbers: readonly number[], counted: number) {
    const k = side / 216, ring = 6 * k, dot = 12 * k, step = 18 * k;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, side / 2 - ring / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = ring;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `700 ${120 * k}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(numbers[counted]), x, y - 12 * k);
    ctx.lineWidth = 2 * k;
    numbers.forEach((_, i) => {
        ctx.beginPath();
        ctx.arc(x + (i - (numbers.length - 1) / 2) * step, y + 64 * k, dot / 2 - ctx.lineWidth / 2, 0, Math.PI * 2);
        if (i <= counted) ctx.fill();
        ctx.stroke();
    });
    ctx.restore();
}
