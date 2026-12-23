// Looking for artwork a PDF keeps outside a page's own area (KD55), and how much wider the page must be read to hold it.
//
// A PDF page has a page area, and the reader the app uses draws that and says nothing of the sheet round it. So the
// sheet is found by looking: the page is drawn small with a wide margin all round, and the margin is read for ink.
// Where there is some, the page can be read wider: as far on each side as the ink goes, and a little clear space.
// That is an offer, never a change made by itself, and the file is only ever read.
//
// What this cannot know, and so does not claim. It does not know the sheet's own size: a sheet with blank paper
// round its artwork is offered only as far as the artwork. It reads what the file draws, whatever that is: a
// printer's marks and a background that runs past the page are ink like any other, which is why both pages are shown
// before one is chosen. And it looks only so far (`reachFor`): ink that goes on to the edge of what was searched may
// go on beyond it, and the answer says so.
//
// The reading is plain arithmetic on a run of pixels (`inkBeyond`, `sheetFrom`), so it is tested without a browser;
// `findSheet` is the one function here that draws, through the page reader.

import type { PageBox } from '../project/model';
import { PAGE_BOX_MAX } from '../project/page-box';
import { PDF_PAGE_SCALE, type CanvasLike, type PdfReader } from './pdf';

/** Paper is 255 in every colour. A pixel under this in any colour is ink (the line the feasibility check drew). */
export const INK_BELOW = 240;
/**
 * A ring this many pixels wide just outside the page area is not read. A shape that stops at the page's own edge has
 * a soft edge that falls in it, and that is not artwork beyond the page.
 */
export const SEARCH_GUARD = 2;
/**
 * Fewer inked pixels than this, at one pixel a point, is a speck and not artwork: 24 square points is a mark about
 * 1.7 mm square. A coarser search counts in proportion, and never fewer than four pixels.
 */
export const SEARCH_MIN_INK = 24;
/** Clear paper left round what was found, in points, so that nothing found touches the page's new edge. */
export const SHEET_CLEAR = 6;
/** The most pixels a search draws: a big page is searched at a coarser scale, never a bigger canvas. */
export const SEARCH_MAX_PIXELS = 6_000_000;
/** The most pixels a wider page may have at the scale pages are read at: what every browser's canvas can hold. */
export const SHEET_MAX_PIXELS = 16_000_000;

/**
 * How far beyond each edge of a page is searched, in points: the page's longer side, so that a page cropped out of
 * the middle of a sheet three times its size is found whole. Never past what a page box can hold.
 */
export function reachFor(width: number, height: number): number {
    return Math.min(PAGE_BOX_MAX, Math.max(1, Math.ceil(Math.max(width, height))));
}

/** Pixels to a point for the search of a page `width` by `height` points with `reach` points round it: 1, or less for a big page. */
export function searchScale(width: number, height: number, reach: number): number {
    const pixels = (width + 2 * reach) * (height + 2 * reach);
    return pixels > SEARCH_MAX_PIXELS ? Math.sqrt(SEARCH_MAX_PIXELS / pixels) : 1;
}

/** A rectangle in whole pixels. */
export interface PixelBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface InkFound {
    /** How far the farthest ink lies beyond each edge of the page area, in pixels of the search: 0 where there is none. */
    left: number;
    top: number;
    right: number;
    bottom: number;
    /** How many pixels outside the page area and its guard ring are inked. */
    inked: number;
    /** Ink reaches the edge of what was searched: there may be more beyond it. */
    atEdge: boolean;
}

/**
 * Read the pixels round a page area for ink. `data` is `width` by `height` pixels, four numbers each (red, green,
 * blue, opacity), as a canvas gives them; `area` is where the page area lies in it. A pixel that is not there at all
 * (opacity 0) is not ink.
 */
export function inkBeyond(data: ArrayLike<number>, width: number, height: number, area: PixelBox, guard = SEARCH_GUARD): InkFound {
    const found: InkFound = { left: 0, top: 0, right: 0, bottom: 0, inked: 0, atEdge: false };
    const x0 = area.x - guard, x1 = area.x + area.width + guard;            // the page area and its ring: not read
    const y0 = area.y - guard, y1 = area.y + area.height + guard;
    const endX = area.x + area.width, endY = area.y + area.height;
    for (let y = 0; y < height; y++) {
        const beside = y >= y0 && y < y1;
        for (let x = 0; x < width; x++) {
            if (beside && x >= x0 && x < x1) { x = x1 - 1; continue; }
            const i = (y * width + x) * 4;
            if (data[i + 3] === 0) continue;
            if (data[i] >= INK_BELOW && data[i + 1] >= INK_BELOW && data[i + 2] >= INK_BELOW) continue;
            found.inked++;
            if (x < area.x) found.left = Math.max(found.left, area.x - x);
            else if (x >= endX) found.right = Math.max(found.right, x + 1 - endX);
            if (y < area.y) found.top = Math.max(found.top, area.y - y);
            else if (y >= endY) found.bottom = Math.max(found.bottom, y + 1 - endY);
            if (x === 0 || y === 0 || x === width - 1 || y === height - 1) found.atEdge = true;
        }
    }
    return found;
}

/** What looking round a page came to. */
export type SheetFound =
    /** No artwork beyond the page area: the page is whole as the file shows it. */
    | { kind: 'none' }
    /** Artwork beyond the page area, and the page box that holds it. `more`: it runs to the edge of what was searched. */
    | { kind: 'sheet'; pageBox: PageBox; more: boolean }
    /** Artwork beyond the page area, but the page that would hold it is more than can be drawn: its size in pixels. */
    | { kind: 'too-large'; width: number; height: number };

/** The fewest inked pixels that count as artwork in a search at `scale` pixels a point. */
export const minInkAt = (scale: number): number => Math.max(4, Math.round(SEARCH_MIN_INK * scale * scale));

/**
 * The page box that holds what a search found: on each side with ink, as far as the ink goes, rounded up to a whole
 * point, and SHEET_CLEAR more; never past `reach`. `page` is the page area's size in points.
 */
export function sheetFrom(found: InkFound, scale: number, reach: number, page: { width: number; height: number }): SheetFound {
    if (found.inked < minInkAt(scale)) return { kind: 'none' };
    const limit = Math.floor(reach);
    const side = (pixels: number): number => (pixels > 0 ? Math.min(limit, Math.ceil(pixels / scale) + SHEET_CLEAR) : 0);
    const pageBox: PageBox = { left: side(found.left), top: side(found.top), right: side(found.right), bottom: side(found.bottom) };
    // A build from before page boxes takes a board's page for a project's page when the two are one width and the
    // board is no taller (src/project/board.ts). A page read wider only above or below would pass for it there, with
    // every tile's picture cut from the wrong place. So a wider page is always wider across, by a point each side.
    if (pageBox.left + pageBox.right === 0) pageBox.left = pageBox.right = 1;
    const width = Math.trunc(page.width * PDF_PAGE_SCALE) + (pageBox.left + pageBox.right) * PDF_PAGE_SCALE;
    const height = Math.trunc(page.height * PDF_PAGE_SCALE) + (pageBox.top + pageBox.bottom) * PDF_PAGE_SCALE;
    if (width * height > SHEET_MAX_PIXELS) return { kind: 'too-large', width, height };
    return { kind: 'sheet', pageBox, more: found.atEdge };
}

/** A canvas whose pixels can be read back. */
interface ReadableContext {
    getImageData(x: number, y: number, width: number, height: number): { data: ArrayLike<number> };
}

export interface SheetSearch<C extends CanvasLike> {
    found: SheetFound;
    /** What was drawn to look: the page with `reach` points round it, at `scale` pixels a point. The caller owns it. */
    canvas: C;
    scale: number;
    /** Where the page area lies in that drawing, in its pixels. */
    area: PixelBox;
}

/**
 * Look round page `pageNumber` (from 1) for artwork outside its own area. Draws the page once, small, with a wide
 * margin, on a canvas from `createCanvas`, and reads the margin. The file is only read.
 */
export async function findSheet<C extends CanvasLike>(reader: PdfReader, pageNumber: number, createCanvas: (width: number, height: number) => C): Promise<SheetSearch<C>> {
    const page = await reader.geometry(pageNumber);
    const reach = reachFor(page.width, page.height);
    const scale = searchScale(page.width, page.height, reach);
    const margin = Math.round(reach * scale);
    const area: PixelBox = { x: margin, y: margin, width: Math.ceil(page.width * scale), height: Math.ceil(page.height * scale) };
    const width = area.width + 2 * margin, height = area.height + 2 * margin;
    const { canvas } = await reader.renderArea(pageNumber, { scale, area: { x: -margin, y: -margin, width, height }, createCanvas });
    const context = canvas.getContext('2d') as ReadableContext | null;
    if (!context) throw new Error('The browser could not read back the page it drew.');
    const found = inkBeyond(context.getImageData(0, 0, width, height).data, width, height, area);
    return { found: sheetFrom(found, scale, margin / scale, page), canvas, scale, area };
}

// --- What a whole PDF's pages came to, and the words for it.

export interface SheetSummary {
    /** For each page in order: the page box it can be read to, or null for a page that stays as the file shows it. */
    boxes: (PageBox | null)[];
    /** The pages (from 1) with artwork outside them that can be read wider. */
    wider: number[];
    /** The pages (from 1) with artwork outside them whose wider page would be too large to draw. */
    tooLarge: number[];
    /** On some page the artwork runs to the edge of what was searched. */
    more: boolean;
}

/** What was found on each page of a PDF, put together. */
export function summarise(found: readonly SheetFound[]): SheetSummary {
    const summary: SheetSummary = { boxes: [], wider: [], tooLarge: [], more: false };
    found.forEach((f, i) => {
        summary.boxes.push(f.kind === 'sheet' ? f.pageBox : null);
        if (f.kind === 'sheet') {
            summary.wider.push(i + 1);
            if (f.more) summary.more = true;
        } else if (f.kind === 'too-large') summary.tooLarge.push(i + 1);
    });
    return summary;
}

/** "page 2", "pages 1 and 3", "pages 1, 2 and 4"; a long run is only counted. */
function pagesNamed(pages: readonly number[]): string {
    if (pages.length === 1) return `page ${pages[0]}`;
    if (pages.length > 6) return `${pages.length} pages`;
    return `pages ${pages.slice(0, -1).join(', ')} and ${pages[pages.length - 1]}`;
}

export const SHEET_KEPT = 'The PDF itself is not changed. The choice is made now, before the project is made, and is kept with it.';

/** Where looking round a PDF's pages has got to. */
export type SheetPhase = 'none' | 'looking' | 'nothing' | 'found' | 'too-large' | 'failed';

/**
 * What the Songboard card says of its PDF, after "PDF Loaded": a few words, because they share the card's own line
 * and a second line there would take the room of the file's name and its button. A page that cuts off part of what
 * its file draws is said to; the whole of what was found is said when the project is started (`sheetNote`).
 */
export function cardNote(phase: SheetPhase): string {
    switch (phase) {
        case 'looking': return 'Checking its edges…';
        case 'nothing': return 'Nothing is cut off.';
        case 'found': case 'too-large': return 'Part is cut off.';
        case 'failed': return 'Edges not checked.';
        default: return '';
    }
}

/** The heading over what was found: a question where there is a choice to make, and a plain statement where there is none. */
export function sheetTitle(summary: SheetSummary): string {
    return summary.wider.length > 0 ? 'Which should the project use?' : 'The whole sheet is too large to use';
}

/**
 * What is said when the project is started, for a PDF of `count` pages with artwork outside at least one of them:
 * where the artwork is, that it may go on further, and which pages stay as they are because their sheet would be too
 * large. Where no page can be read wider at all, that is said, and what the project can use.
 */
export function sheetNote(summary: SheetSummary, count: number): string {
    const { wider, tooLarge, more } = summary;
    if (wider.length === 0) {
        const where = count === 1
            ? 'This PDF keeps artwork outside the edge of its page'
            : tooLarge.length === count
                ? 'This PDF keeps artwork outside the edges of its pages'
                : `This PDF keeps artwork outside the edges of ${tooLarge.length} of its ${count} pages (${pagesNamed(tooLarge)})`;
        return `${where}, but the sheet that would hold it is too large to use. The project can use ${count === 1 ? 'the page as the PDF shows it' : 'the pages as the PDF shows them'}.`;
    }
    const where = count === 1
        ? 'This PDF keeps artwork outside the edge of its page.'
        : wider.length === count
            ? 'This PDF keeps artwork outside the edges of its pages.'
            : `This PDF keeps artwork outside the edges of ${wider.length} of its ${count} pages (${pagesNamed(wider)}).`;
    const further = more ? ' It runs as far as was looked, so there may be more of it still.' : '';
    const not = tooLarge.length > 0
        ? ` On ${pagesNamed(tooLarge)} the sheet that would hold it is too large to use, so ${tooLarge.length === 1 ? 'that page stays' : 'those pages stay'} as the PDF shows ${tooLarge.length === 1 ? 'it' : 'them'}.`
        : '';
    return `${where}${further}${not}`;
}

/** A length in points as whole millimetres of the page printed at its own size (a point is a 72nd of an inch). */
const millimetres = (points: number): number => Math.round((points * 25.4) / 72);

/**
 * How much wider one page would be read, in words a ruler can check: "16 mm more on the left, 21 mm above, 15 mm on
 * the right and 21 mm below". A side of under half a millimetre is not named: the point each side that keeps a wider
 * page from being only taller (`sheetFrom`) is one.
 */
export function pageBoxWords(box: PageBox): string {
    const sides: [number, string][] = [[box.left, 'on the left'], [box.top, 'above'], [box.right, 'on the right'], [box.bottom, 'below']];
    const parts = sides.map(([points, where]): [number, string] => [millimetres(points), where]).filter(([mm]) => mm > 0)
        .map(([mm, where], i) => `${mm} mm${i === 0 ? ' more' : ''} ${where}`);
    if (parts.length === 0) return 'less than a millimetre more';
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
}
