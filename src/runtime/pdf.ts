// The PDF page reader: opens a PDF with pdf.js and draws one page at a time onto
// a canvas the caller supplies.
//
// It keeps nothing but the open document and reaches for no global. The way a
// document is opened and the way a canvas is made are arguments, so the app, the
// module harness and the unit tests all read pages with this one piece of code,
// and whether pdf.js (a heavy module) is loaded stays the caller's decision.
//
// What a page is. A PDF page has a MediaBox (the sheet) and may have a CropBox
// (the page area a viewer shows). pdf.js draws the CropBox clipped to the MediaBox,
// which it calls the view, and tells no one how big the sheet itself is. So the
// one box a page can be named by is 'view', and artwork a file keeps outside it
// (KD55) is reached another way: a page may be read wider than its view by a page
// box, so many points more on each side of the page as it is shown
// (src/project/page-box.ts). Where the artwork lies is found by looking
// (src/runtime/pdf-sheet.ts); here the page is only drawn as wide as it is asked
// for. A page with no page box is drawn by exactly the calls it always was.
//
// What it promises:
//   - It never alters or consumes the bytes it is given. pdf.js hands a typed array
//     to its worker and leaves the caller's copy empty, so the reader opens a copy.
//   - It never swallows an error. A file pdf.js can't read rejects as pdf.js says.
//   - destroy() releases the document (through the task that opened it: pdf.js 6 has
//     no other way), and may be called more than once.

import { isAssetId } from '../project/ids';
import type { AssetId, PageBox } from '../project/model';
import { pageBoxOf } from '../project/page-box';

/**
 * Pages are read at twice their size in PDF points (144 dpi), as the app always
 * has: sharp enough to draw a tile at up to twice the size it has on the board.
 */
export const PDF_PAGE_SCALE = 2;

/**
 * The part of a page that becomes the picture. 'view' is the page area the file
 * itself defines: its CropBox, or the MediaBox where there is none, clipped to
 * the MediaBox.
 */
export type PdfBox = 'view';
export const PDF_BOXES: readonly PdfBox[] = ['view'];

// --- The parts of pdf.js the reader uses, so it can be handed the real module, a
// --- test double, or a different build, and so this file imports no pdf.js code.

export interface PdfViewportLike { readonly width: number; readonly height: number }

export interface PdfPageLike {
    /** The page's /Rotate: degrees clockwise. */
    readonly rotate: number;
    /** The page area [x0, y0, x1, y1] in the file's own coordinates (y up). */
    readonly view: number[];
    /** The page at a scale; `offsetX` and `offsetY` shift it on the canvas, in pixels (one part of it drawn on its own). */
    getViewport(options: { scale: number; offsetX?: number; offsetY?: number }): PdfViewportLike;
    /** pdf.js draws on the context given when `canvas` is null (pdf.js 5 asks for one or the other). */
    render(options: { canvas: null; canvasContext: any; viewport: any }): { readonly promise: Promise<unknown> };
}

export interface PdfDocumentLike {
    readonly numPages: number;
    getPage(pageNumber: number): Promise<PdfPageLike>;
}

/** What opening a document returns. Destroying it releases the document and its worker (pdf.js 3 also let the document do it). */
export interface PdfLoadingTaskLike {
    readonly promise: Promise<PdfDocumentLike>;
    destroy(): Promise<unknown> | void;
}

/**
 * How the reader asks pdf.js for a document: the caller's own call, given the
 * bytes to open (a copy the reader made). Writing the call where the module is
 * loaded keeps this file free of any assumption about the pdf.js module's shape.
 * (pdf.js before 6.2.108 let a crafted PDF run script here: CVE-2024-4367 and
 * GHSA-hq66-cqwq-w95j; scripts/check-repo.mjs fails an older pdf.js.)
 */
export type PdfOpener = (data: Uint8Array) => PdfLoadingTaskLike;

/** What a canvas must offer. HTMLCanvasElement and OffscreenCanvas both do. */
export interface CanvasLike {
    width: number;
    height: number;
    getContext(type: '2d'): unknown;
}

// --- Source ids: how a page is named wherever it is remembered (a project's page
// --- record, the image cache). One scheme for every reader.

const SOURCE_ID = new RegExp(`^pdf:([0-9a-f]{64}):([1-9][0-9]{0,5}):(${PDF_BOXES.join('|')})(?:\\+(0|[1-9][0-9]{0,4}),(0|[1-9][0-9]{0,4}),(0|[1-9][0-9]{0,4}),(0|[1-9][0-9]{0,4}))?$`);
const ASSET_PREFIX = 'sha256:';

function assertBox(box: unknown): asserts box is PdfBox {
    if (!PDF_BOXES.includes(box as PdfBox)) {
        throw new RangeError(`Unknown PDF page box ${JSON.stringify(box)}; known: ${PDF_BOXES.join(', ')}.`);
    }
}

/**
 * "pdf:<hash>:<page>:<box>" for page number `page` (from 1) of the PDF with this asset id; a page read wider than its
 * box says by how much on each side, "…:view+<left>,<top>,<right>,<bottom>", so the two are never taken for each other.
 */
export function pdfSourceId(asset: AssetId, page: number, box: PdfBox = 'view', pageBox?: PageBox | null): string {
    if (!isAssetId(asset)) throw new TypeError('A PDF page is named by its PDF\'s asset id (sha256:…).');
    if (!Number.isInteger(page) || page < 1 || page > 999999) throw new RangeError(`Page number ${page} is not a PDF page.`);
    assertBox(box);
    const wider = pageBox ? assertPageBox(pageBox) : null;
    return `pdf:${asset.slice(ASSET_PREFIX.length)}:${page}:${box}${wider ? `+${wider.left},${wider.top},${wider.right},${wider.bottom}` : ''}`;
}

/** The parts of a source id, or null if the text is not one. `pageBox` is there only for a page read wider than its box. */
export function parsePdfSourceId(id: unknown): { asset: AssetId; page: number; box: PdfBox; pageBox?: PageBox } | null {
    if (typeof id !== 'string') return null;
    const m = SOURCE_ID.exec(id);
    if (!m) return null;
    const named = { asset: `${ASSET_PREFIX}${m[1]}` as AssetId, page: Number(m[2]), box: m[3] as PdfBox };
    if (m[4] === undefined) return named;
    const pageBox = pageBoxOf({ left: Number(m[4]), top: Number(m[5]), right: Number(m[6]), bottom: Number(m[7]) });
    return pageBox ? { ...named, pageBox } : null;
}

/** A page box that can be drawn to, as given; anything else is the caller's mistake. */
function assertPageBox(pageBox: unknown): PageBox {
    const box = pageBoxOf(pageBox);
    if (!box) throw new RangeError(`A page box is four whole numbers of points, none below 0 and not all 0, not ${JSON.stringify(pageBox)}.`);
    return box;
}

// --- The reader

export interface PdfGeometry {
    /** The page number, from 1. */
    page: number;
    box: PdfBox;
    /** The page area [x0, y0, x1, y1] in the file's own coordinates (y up). */
    view: [number, number, number, number];
    /** The page's own /Rotate: 0, 90, 180 or 270 degrees clockwise. */
    rotate: number;
    /** The page as shown, in PDF points: the view's size, width and height swapped at 90 and 270. */
    width: number;
    height: number;
}

export interface PdfRenderOptions<C extends CanvasLike> {
    /** Pixels per PDF point. */
    scale: number;
    /** Which part of the page to draw. Default 'view'. */
    box?: PdfBox;
    /** Draw the page this much wider than its box on each side. Default: the box itself. */
    pageBox?: PageBox | null;
    /**
     * Make a canvas for the page. It is given the page's size in pixels exactly as
     * pdf.js reports it, fractions included; the canvas keeps the whole number it
     * can hold (the app has always drawn into a canvas that size).
     */
    createCanvas(width: number, height: number): C;
}

/** A part of a page, in pixels of the page drawn at some scale (what renderPage at that scale would draw there). */
export interface PdfArea {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface PdfAreaOptions<C extends CanvasLike> {
    /** Pixels per PDF point. */
    scale: number;
    /** The part of the page to draw, in pixels of the page drawn at `scale`. */
    area: PdfArea;
    /** Which part of the page the area is in. Default 'view'. */
    box?: PdfBox;
    /** The page the area is measured on is this much wider than its box on each side: the area's corner is that page's. */
    pageBox?: PageBox | null;
    /** Make a canvas for the area: it is given the area's size in whole pixels. */
    createCanvas(width: number, height: number): C;
}

export interface RenderedPdfPage<C extends CanvasLike> {
    /** The canvas the page was drawn on. The caller owns it. */
    canvas: C;
    /** The page's size in pixels as pdf.js reported it, before the canvas truncated it. */
    viewport: { width: number; height: number };
}

export class PdfReader {
    private doc: PdfDocumentLike | null;

    constructor(doc: PdfDocumentLike, private readonly task: PdfLoadingTaskLike) {
        this.doc = doc;
        this.pageCount = doc.numPages;
    }

    /** The number of pages in the file. */
    readonly pageCount: number;

    get closed(): boolean {
        return this.doc === null;
    }

    private open(pageNumber: number, box: unknown): PdfDocumentLike {
        if (!this.doc) throw new Error('This PDF has been closed.');
        assertBox(box);
        if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > this.pageCount) {
            throw new RangeError(`PDF page ${pageNumber} is out of range: the file has ${this.pageCount}.`);
        }
        return this.doc;
    }

    /** Where a page is and how big it is. Draws nothing. */
    async geometry(pageNumber: number, box: PdfBox = 'view'): Promise<PdfGeometry> {
        const doc = this.open(pageNumber, box);
        const page = await doc.getPage(pageNumber);
        const shown = page.getViewport({ scale: 1 });
        const [x0, y0, x1, y1] = page.view;
        return {
            page: pageNumber, box,
            view: [x0, y0, x1, y1],
            rotate: ((Math.round(page.rotate / 90) * 90) % 360 + 360) % 360,
            width: shown.width, height: shown.height,
        };
    }

    /**
     * Draw a page on a new canvas. The steps and their order are those the app
     * used before there was a reader (get the page, take its viewport at the
     * scale, make a canvas that size, render), so the pixels are the same.
     */
    async renderPage<C extends CanvasLike>(pageNumber: number, options: PdfRenderOptions<C>): Promise<RenderedPdfPage<C>> {
        const box = options.box ?? 'view';
        const doc = this.open(pageNumber, box);
        if (!(options.scale > 0) || !Number.isFinite(options.scale)) {
            throw new RangeError(`PDF render scale ${options.scale} is not a positive number.`);
        }
        const wider = options.pageBox ? assertPageBox(options.pageBox) : null;
        const page = await doc.getPage(pageNumber);
        // The page's own area keeps its place: it is drawn so far in from the canvas's corner, and nowhere else changes.
        const viewport = wider
            ? page.getViewport({ scale: options.scale, offsetX: wider.left * options.scale, offsetY: wider.top * options.scale })
            : page.getViewport({ scale: options.scale });
        if (!(viewport.width >= 1) || !(viewport.height >= 1)) {
            throw new Error(`PDF page ${pageNumber} has no size (${viewport.width} x ${viewport.height} pixels).`);
        }
        const width = viewport.width + (wider ? (wider.left + wider.right) * options.scale : 0);
        const height = viewport.height + (wider ? (wider.top + wider.bottom) * options.scale : 0);
        const canvas = options.createCanvas(width, height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('The browser could not make a canvas to draw this PDF page on.');
        await page.render({ canvas: null, canvasContext: context, viewport }).promise;
        return { canvas, viewport: { width, height } };
    }

    /**
     * Draw one part of a page on a canvas of its own: the pixels renderPage at the same scale would draw there, without
     * drawing the rest. A tile is drawn this way at the size a video shows it (slice B2), however large that is.
     */
    async renderArea<C extends CanvasLike>(pageNumber: number, options: PdfAreaOptions<C>): Promise<RenderedPdfPage<C>> {
        const box = options.box ?? 'view';
        const doc = this.open(pageNumber, box);
        if (!(options.scale > 0) || !Number.isFinite(options.scale)) {
            throw new RangeError(`PDF render scale ${options.scale} is not a positive number.`);
        }
        const { x, y, width, height } = options.area;
        if (![x, y, width, height].every(Number.isFinite) || !(width >= 1) || !(height >= 1)) {
            throw new RangeError(`A part of a page must be a box at least a pixel across, not ${JSON.stringify(options.area)}.`);
        }
        const wider = options.pageBox ? assertPageBox(options.pageBox) : null;
        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({
            scale: options.scale,
            offsetX: -x + (wider ? wider.left * options.scale : 0),
            offsetY: -y + (wider ? wider.top * options.scale : 0),
        });
        const canvas = options.createCanvas(Math.round(width), Math.round(height));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('The browser could not make a canvas to draw this PDF page on.');
        await page.render({ canvas: null, canvasContext: context, viewport }).promise;
        return { canvas, viewport: { width: viewport.width, height: viewport.height } };
    }

    /** Release the document. Safe to call again. */
    async destroy(): Promise<void> {
        const doc = this.doc;
        this.doc = null;
        if (doc) await this.task.destroy();
    }
}

function copyOf(data: ArrayBuffer | ArrayBufferView): Uint8Array {
    const view = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
    return view.slice();
}

/**
 * Open a PDF with the caller's `open`. The bytes are copied first, so the caller's
 * stay whole (they may be an asset's original).
 */
export async function openPdf(open: PdfOpener, data: ArrayBuffer | ArrayBufferView): Promise<PdfReader> {
    const task = open(copyOf(data));
    let doc: PdfDocumentLike;
    try {
        doc = await task.promise;
    } catch (error) {
        // The task still holds a worker; let it go, and report the original error.
        try { await task.destroy(); } catch { /* the first error is the one to report */ }
        throw error;
    }
    return new PdfReader(doc, task);
}
