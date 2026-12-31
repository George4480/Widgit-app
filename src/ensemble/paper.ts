// A piece on paper: the score, with every part in its lane, lined up beat for beat; and each group's own pages, its part
// by itself, as large as the paper lets it be. Both are the page's own lanes (frame.ts), so paper cannot differ from what
// the page shows and a video plays: the same beats under the same numbers, and each part waiting, playing, resting or
// finished where it is so in the piece. Nothing on it is lit, and nothing faded.
//
// How it is set out is worked out here, and nothing is asked. A page is A4: the score's the wide way up, a part's the tall
// way. A line is of whole bars, and as many go on it as make the fewest pages; where two ways come to the same, the one
// that is larger. Every part's pages have the same beats on the same line, so "line three" is the same bars to every group.
//
// It reaches for no page: the pictures are handed in.

import { FONT, INK, RULER, STATES, drawHeading, drawParts, washOf, wrap, type PartsFrame, type Picture } from '../lanes/draw';
import { BAND, headsRoom, partsHalfBeats, partsPageBeats, type Rect } from '../lanes/layout';
import { lengthOf, placementOf, type Arrangement } from '../music/arrangement';
import { cardsOfPiece, frameOf, type FrameLook } from './frame';

/** A4 in pixels, 96 to the inch, by its long side and its short one; what is left free at its edges; the height of its heading; and the gap under that and under each line. */
const PAPER = { long: 1123, short: 794, edge: 38, heading: 68, gap: 8 } as const;
/** The ruler over a line, at marks = 1: as high as the page's own is over a lane of BAND. */
const RULED = 34;
/**
 * The two kinds of page. Which way up it is; the least height of a lane that can be read at arm's length (22 mm, and 15);
 * the least size of what is written on the lanes and the ruler, however low the lanes are; and how large the lanes' heads
 * are, where there are any.
 */
const KINDS = {
    part: { width: PAPER.short, height: PAPER.long, least: 82, marks: 0.9, heads: 0 },
    score: { width: PAPER.long, height: PAPER.short, least: 56, marks: 0.86, heads: 1.2 },
} as const;
type Kind = (typeof KINDS)[keyof typeof KINDS];
/** The most a lane's height is, for the width of a beat's column. A card has grown to its column's width by then: any higher, and there is only more white in the lane. */
const TALLEST = 1.2;

export interface PaperLook extends FrameLook {
    /** The page's own pictures of all the parts, which heads the score, and of the tempo, once they have loaded. */
    readonly everyone: Picture | undefined;
    readonly tempo: Picture | undefined;
}

/** How a part, or the score, is set out on its pages. */
interface Setting {
    /** The page, in pixels. */
    readonly width: number;
    readonly height: number;
    /** The beats on a line; how many lines there are, and how many on a page; and the pages they come to. */
    readonly beats: number;
    readonly lines: number;
    readonly perPage: number;
    readonly pages: number;
    /** How high each lane is, and how large the marks and the ruler are. */
    readonly band: number;
    readonly marks: number;
    /** Whether the part has finished with bars of the piece still to come that no line here shows: they are named at the foot. */
    readonly over: boolean;
}

/** A sheet of paper: whose it is (a part's, by its place among the parts, or the score's, for null), how that is set out, and which of its pages this one is, from 0. */
export interface Sheet extends Setting {
    readonly of: number | null;
    readonly page: number;
}

const lineWidth = (kind: Kind): number => kind.width - 2 * PAPER.edge;

/**
 * What a kind of page comes to with `beats` on each line, for `lanes` lanes of a piece that lasts `whole` beats, of which
 * this shows the first `reach`: as few pages as the least height of a lane allows; the lines shared evenly among them; and
 * each lane as high as there is then room for.
 */
function set(kind: Kind, lanes: number, whole: number, reach: number, beats: number): Setting {
    const lines = Math.max(1, Math.ceil(reach / beats)), over = lines * beats < whole;
    const tallest = (TALLEST * (lineWidth(kind) - headsRoom(kind.heads))) / beats, least = Math.min(kind.least, tallest);
    const room = kind.height - 2 * PAPER.edge - PAPER.heading - (over ? RULED * kind.marks + PAPER.gap : 0);
    const marksAt = (band: number): number => Math.max(kind.marks, band / BAND);
    const most = Math.max(1, Math.floor(room / (lanes * least + RULED * marksAt(least) + PAPER.gap)));
    const pages = Math.ceil(lines / most), perPage = Math.ceil(lines / pages);
    // What is left for each line is its lanes' and its ruler's, which is as large as the lanes are, or its least where they are low.
    const each = room / perPage - PAPER.gap, together = each / (lanes + RULED / BAND);
    const band = Math.min(tallest, together / BAND >= kind.marks ? together : (each - RULED * kind.marks) / lanes);
    return { width: kind.width, height: kind.height, beats, lines, perPage, pages, band, marks: marksAt(band), over };
}

/** The lengths a line may have, in beats, the shorter first: none is longer than the piece is, made up to whole bars. */
function lengths(arr: Arrangement, among: readonly number[]): number[] {
    const bar = arr.time ?? 1, whole = Math.ceil(lengthOf(arr) / bar) * bar;
    return [...new Set(among.map((beats) => Math.min(beats, whole)))];
}
/** Of several ways to set the same thing out, the one with the fewest pages; and of those with as few, the one whose lanes are highest. */
function best(ways: readonly (readonly Setting[])[]): readonly Setting[] {
    const pages = (way: readonly Setting[]): number => way.reduce((n, s) => n + s.pages, 0), size = (way: readonly Setting[]): number => Math.min(...way.map((s) => s.band));
    return ways.reduce((a, b) => (pages(b) < pages(a) || (pages(b) === pages(a) && size(b) > size(a)) ? b : a));
}

/** How the score is set out. A line of it is as long as a page of the whole band's video, or twice that. */
function scoreSetting(arr: Arrangement): Setting {
    const beats = lengthOf(arr), page = partsPageBeats(arr.time);
    return best(lengths(arr, [page, 2 * page]).map((line) => [set(KINDS.score, arr.parts.length, beats, beats, line)]))[0];
}
/** How each part's own pages are set out, in the parts' order. A line of them is as long as a line of a part's own video, or a page of the band's: the same for every part. */
function partSettings(arr: Arrangement): readonly Setting[] {
    const beats = lengthOf(arr), line = [partsHalfBeats(arr.time), partsPageBeats(arr.time)];
    return best(lengths(arr, line).map((long) => arr.parts.map((part) => set(KINDS.part, 1, beats, placementOf(arr, part).to, long))));
}

/**
 * The sheets a file of a piece is made of, in order: one part's, by its id; or, for null, the score's and then every
 * part's, in the lanes' order. A piece of one part has no score: its own pages are all there is to show.
 */
export function sheetsOf(arr: Arrangement, part: string | null): readonly Sheet[] {
    const own = partSettings(arr);
    const of = (at: number | null, set: Setting): Sheet[] => Array.from({ length: set.pages }, (_, page) => ({ ...set, of: at, page }));
    if (part !== null) { const at = arr.parts.findIndex((p) => p.id === part); return of(at, own[at]); }
    return [...(own.length > 1 ? of(null, scoreSetting(arr)) : []), ...own.flatMap((set, at) => of(at, set))];
}

/** Every card that sheets show, once each: the pictures to load before the first is drawn. */
export const cardsOfPaper = (arr: Arrangement, sheets: readonly Sheet[]): string[] => (
    [...new Set(sheets.filter((s) => s.page === 0).flatMap(({ beats, of }) => cardsOfPiece(arr, { beats }, of ?? undefined)))]);

/** Draw a sheet, where a pixel of the canvas is one of the page's. */
export function drawSheet(ctx: CanvasRenderingContext2D, arr: Arrangement, s: Sheet, look: PaperLook): void {
    const { of, page } = s, kind = of === null ? KINDS.score : KINDS.part;
    const ruler = RULED * s.marks, w = lineWidth(kind);
    const whole = frameOf(arr, -1, look, { beats: s.beats, band: s.band, ruler, marks: s.marks, heads: kind.heads });
    const frame: PartsFrame = { ...whole, lanes: of === null ? whole.lanes : [whole.lanes[of]], printed: true };
    const h = frame.lanes.length * s.band + ruler;
    ctx.save();
    ctx.fillStyle = look.background;
    ctx.fillRect(0, 0, s.width, s.height);
    ctx.translate(PAPER.edge, PAPER.edge);
    drawTitle(ctx, arr, w, of === null ? null : frame, s.pages > 1 ? `${page + 1} / ${s.pages}` : '', look);
    let y = PAPER.heading + PAPER.gap;
    for (let line = page * s.perPage; line < Math.min(s.lines, (page + 1) * s.perPage); line++) {
        ctx.save();
        ctx.translate(0, y);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
        drawParts(ctx, w, h, { ...frame, page: line });
        ctx.restore();
        y += h + PAPER.gap;
    }
    if (s.over && page === s.pages - 1) drawRest(ctx, arr, { x: 0, y, width: w, height: RULED * kind.marks }, s.lines * s.beats, look);
    ctx.restore();
}

/**
 * A piece's name on one line `room` wide or on two. It goes on to the second after a word; or, where it is one long word,
 * after the last letter there is room for, with a hyphen where it is written in letters that are broken with one.
 */
function nameLines(ctx: CanvasRenderingContext2D, name: string, room: number): string[] {
    const lines = wrap(ctx, name, room, 2), word = name.trim().replace(/\s+/g, ' ');
    if (lines.length !== 1 || lines[0] === word) return lines;
    const first = lines[0].slice(0, -1);
    return [/\p{Script=Latin}$/u.test(first) ? `${first}-` : first, ...wrap(ctx, word.slice(first.length), room, 1)];
}

/** Across the top of a page: whose it is, what the piece is called, how fast it goes, and which page of how many. */
function drawTitle(ctx: CanvasRenderingContext2D, arr: Arrangement, w: number, own: PartsFrame | null, page: string, look: PaperLook): void {
    const h = PAPER.heading, side = 190, end = w - 10;
    ctx.save();
    let middle = h / 2;
    if (own) {
        // A part's page has the part's name large, as the heading of its own video has, and the piece's small beside it.
        ctx.fillStyle = washOf(look.background, own.lanes[0].hue);
        ctx.fillRect(0, 0, w, h);
        drawHeading(ctx, { x: 0, y: 0, width: w - side, height: h }, h, own.lanes[0], look.background);
        ctx.fillStyle = INK;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        // On one line; where it is too long for that a little smaller, and then on two if it must be.
        const room = side - 14, fits = (px: number) => { ctx.font = `700 ${px}px ${FONT}`; return ctx.measureText(arr.title).width <= room; };
        if (!fits(17)) fits(15);
        const title = nameLines(ctx, arr.title, room), two = title.length > 1;
        title.forEach((words, i) => ctx.fillText(words, end, (two ? 12 : 22) + i * 17));
        middle = two ? 53 : 47;
    } else {
        if (look.everyone) ctx.drawImage(look.everyone.image, 0, 4, h - 8, h - 8);
        ctx.fillStyle = INK;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${h / 2}px ${FONT}`;
        ctx.fillText(wrap(ctx, arr.title, w - side - h, 1)[0] ?? '', h + 4, middle);
        ctx.textAlign = 'right';
    }
    ctx.font = `700 18px ${FONT}`;
    const tempo = String(arr.tempo), before = page === '' ? 0 : ctx.measureText(page).width + 22;
    if (page !== '') ctx.fillText(page, end, middle);
    ctx.fillText(tempo, end - before, middle);
    if (look.tempo) ctx.drawImage(look.tempo.image, end - before - ctx.measureText(tempo).width - 29, middle - 13, 24, 24);
    ctx.restore();
}

/** Under a part that has finished before the piece has: what is left of the piece, from beat `from` to its last, by its bars (or its beats, where it has none), on the ground a part has when it has finished. */
function drawRest(ctx: CanvasRenderingContext2D, arr: Arrangement, r: Rect, from: number, look: PaperLook): void {
    const { time } = arr, last = lengthOf(arr) - 1, k = r.height / RULED, E = RULER.end, middle = r.y + r.height / 2, right = r.x + r.width;
    const named = (beat: number): string => (time === null ? String(beat + 1) : `Bar ${Math.floor(beat / time) + 1}`);
    ctx.save();
    ctx.fillStyle = washOf(look.background, STATES.grey, STATES.finished);
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.fillStyle = INK;
    ctx.globalAlpha = RULER.alpha;
    ctx.font = `700 ${RULER.bar * k}px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(named(from), r.x + 10, middle);
    ctx.textAlign = 'right';
    if (named(last) !== named(from)) ctx.fillText(named(last), right - 18, middle);
    // And the piece's end, as it is on the lines.
    ctx.globalAlpha = E.alpha;
    ctx.fillRect(right - E.thick, r.y, E.thick, r.height);
    ctx.fillRect(right - E.thick - E.gap - E.thin, r.y, E.thin, r.height);
    ctx.restore();
}
