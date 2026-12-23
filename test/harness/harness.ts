// The module harness: src/detect, src/scaffold and src/render on a page of their
// own. Browser tests call window.__harness through page.evaluate. Inputs arrive
// as base64 bytes from the test, and are prepared exactly as the app prepares
// them: PDF pages read by the page reader (src/runtime/pdf.ts) at 2x and
// round-tripped through PNG (processPdf), image pages decoded as they are
// (processImageFile).
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
// @ts-ignore: Vite's ?url import (the app imports the same worker)
import pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { detectTiles, type DetectedBox } from '../../src/detect';
import { hasWebCodecs, pickVideoCodec } from '../../src/render';
import { openPdf, PDF_PAGE_SCALE } from '../../src/runtime/pdf';
import { findSheet } from '../../src/runtime/pdf-sheet';
import { clearMaskColorCache, drawContentMask, tileMaskColor, type ResolvedMaskMode } from '../../src/scaffold';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

interface BoardPage { image: HTMLImageElement; width: number; height: number }

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The mask fill on the mask sheet: a dark blue that contrasts with the white
 *  picture background and the picture's shape (see masks below). */
const MASK_INK = '#0072B2';

function decode(src: string): Promise<HTMLImageElement> {
    const img = new Image();
    img.src = src;
    return img.decode().then(() => img);
}

/** A canvas for one PDF page, made as the app makes it. */
function pageCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.height = height;
    canvas.width = width;
    return canvas;
}

/** Board pages as the app makes them. */
async function boardPages(files: { name: string; b64: string }[]): Promise<BoardPage[]> {
    const pages: BoardPage[] = [];
    for (const f of files) {
        if (f.name.endsWith('.pdf')) {
            const pdf = await openPdf((data) => pdfjsLib.getDocument({ data }), bytes(f.b64));
            try {
                for (let i = 1; i <= pdf.pageCount; i++) {
                    const { canvas } = await pdf.renderPage(i, { scale: PDF_PAGE_SCALE, createCanvas: pageCanvas });
                    pages.push({ image: await decode(canvas.toDataURL('image/png')), width: canvas.width, height: canvas.height });
                }
            } finally {
                await pdf.destroy();
            }
        } else {
            const url = URL.createObjectURL(new Blob([bytes(f.b64)], { type: 'image/png' }));
            const image = await decode(url);
            URL.revokeObjectURL(url);
            pages.push({ image, width: image.naturalWidth, height: image.naturalHeight });
        }
    }
    return pages;
}

/**
 * How the app drew one PDF page before there was a page reader: processPdf's own
 * steps, kept here word for word as the oracle the reader is compared with. Nothing
 * else uses it. If the reader ever has to differ, this is where the difference is
 * decided and recorded, not by editing the reader until a test passes.
 */
async function legacyPage(pdf: pdfjsLib.PDFDocumentProxy, i: number): Promise<HTMLCanvasElement> {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    // pdf.js 5 takes a canvas or a context: canvas null says draw on the context, as pdf.js 3 did.
    await page.render({ canvas: null, canvasContext: context!, viewport: viewport }).promise;
    return canvas;
}

/** Two canvases of the same size compared pixel by pixel; non-white pixels counted in the first. */
function comparePixels(a: HTMLCanvasElement, b: HTMLCanvasElement) {
    const read = (c: HTMLCanvasElement) =>
        new Uint32Array(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.buffer);
    const pa = read(a), pb = read(b);
    let differing = 0, nonWhite = 0;
    for (let i = 0; i < pa.length; i++) {
        if (pa[i] !== pb[i]) differing++;
        if (pa[i] !== 0xffffffff) nonWhite++;
    }
    return { differing, nonWhite };
}

/**
 * Two canvases of the same size compared pixel by pixel: how many pixels differ, by how much at most (the largest
 * difference in any channel, 0 to 255), how many pixels of the first are inked, and how many differ in a way a shift of
 * one pixel does not explain: in either canvas, a pixel that no pixel of the other within one pixel of it comes within
 * 32 levels of. pdf.js puts a line of text on whole pixels, and where its exact place is on the boundary between two it
 * can land on either: the same text, a pixel higher. A shape missing, added or filled differently is not explained so.
 */
function differences(a: HTMLCanvasElement, b: HTMLCanvasElement) {
    const w = a.width, h = a.height;
    const pa = a.getContext('2d')!.getImageData(0, 0, w, h).data;
    const pb = b.getContext('2d')!.getImageData(0, 0, w, h).data;
    const gap = (p: Uint8ClampedArray, i: number, q: Uint8ClampedArray, j: number) =>
        Math.max(Math.abs(p[i] - q[j]), Math.abs(p[i + 1] - q[j + 1]), Math.abs(p[i + 2] - q[j + 2]), Math.abs(p[i + 3] - q[j + 3]));
    const nearby = (p: Uint8ClampedArray, q: Uint8ClampedArray, x: number, y: number) => {
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                if (gap(p, (y * w + x) * 4, q, (ny * w + nx) * 4) <= 32) return true;
            }
        }
        return false;
    };
    let differing = 0, largest = 0, unexplained = 0, nonWhite = 0;
    for (let i = 0; i < pa.length; i += 4) {
        if (pa[i] !== 255 || pa[i + 1] !== 255 || pa[i + 2] !== 255) nonWhite++;
        const d = gap(pa, i, pb, i);
        if (d === 0) continue;
        differing++;
        largest = Math.max(largest, d);
        const p = i / 4, x = p % w, y = Math.floor(p / w);
        if (!nearby(pa, pb, x, y) || !nearby(pb, pa, x, y)) unexplained++;
    }
    return { differing, largest, unexplained, nonWhite };
}

const harness = {
    /**
     * Every page of each PDF, read by the page reader and by the oracle above,
     * and the two compared. `differing` is the number of pixels that are not
     * identical; `nonWhite` guards against two blank canvases agreeing.
     */
    async readerVsLegacy(files: { name: string; b64: string }[]) {
        const out = [];
        for (const f of files) {
            const data = bytes(f.b64);
            const size = data.byteLength;
            const reader = await openPdf((copy) => pdfjsLib.getDocument({ data: copy }), data);
            const legacyTask = pdfjsLib.getDocument({ data: bytes(f.b64) });
            const legacy = await legacyTask.promise;
            try {
                const pages = [];
                for (let i = 1; i <= reader.pageCount; i++) {
                    const read = (await reader.renderPage(i, { scale: PDF_PAGE_SCALE, createCanvas: pageCanvas })).canvas;
                    const old = await legacyPage(legacy, i);
                    const same = read.width === old.width && read.height === old.height;
                    pages.push({
                        page: i, width: read.width, height: read.height,
                        legacyWidth: old.width, legacyHeight: old.height,
                        ...(same ? comparePixels(read, old) : { differing: -1, nonWhite: 0 }),
                    });
                }
                // pdf.js takes a typed array it is given away from the caller; the reader opens a copy.
                out.push({ name: f.name, pageCount: reader.pageCount, legacyPageCount: legacy.numPages, bytesKept: data.byteLength === size, pages });
            } finally {
                await reader.destroy();
                await legacyTask.destroy();   // pdf.js 6 releases a document through the task that opened it
            }
        }
        return out;
    },

    /**
     * Slice B2, sharper drawing: each tile of a page drawn on its own (PdfReader.renderArea), at the app's scale and at
     * 2.5 times it, as the app draws a tile at the size a video shows it, and compared pixel for pixel with the same part
     * of the whole page drawn at that scale. A tile's part is the box the caller gives (points of the page as shown, top
     * left, y down), out to whole pixels and within the page. Reported per part: its box, and what differences() says.
     */
    async tilePartsVsPage(files: { name: string; b64: string; pages: { x: number; y: number; w: number; h: number }[][] }[]) {
        const out = [];
        for (const f of files) {
            const reader = await openPdf((data) => pdfjsLib.getDocument({ data }), bytes(f.b64));
            try {
                for (let i = 1; i <= reader.pageCount; i++) {
                    for (const step of [1, 2.5]) {
                        const scale = PDF_PAGE_SCALE * step;
                        const whole = (await reader.renderPage(i, { scale, createCanvas: pageCanvas })).canvas;
                        for (const t of f.pages[i - 1] ?? []) {
                            const x0 = Math.max(0, Math.floor(t.x * scale)), y0 = Math.max(0, Math.floor(t.y * scale));
                            const x1 = Math.min(whole.width, Math.ceil((t.x + t.w) * scale));
                            const y1 = Math.min(whole.height, Math.ceil((t.y + t.h) * scale));
                            const area = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
                            const part = (await reader.renderArea(i, { scale, area, createCanvas: pageCanvas })).canvas;
                            const cut = pageCanvas(area.width, area.height);
                            cut.getContext('2d')!.drawImage(whole, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height);
                            const same = part.width === area.width && part.height === area.height;
                            out.push({
                                name: f.name, page: i, step, area, size: [part.width, part.height],
                                ...(same ? differences(part, cut) : { differing: -1, largest: 255, unexplained: -1, nonWhite: 0 }),
                            });
                        }
                    }
                }
            } finally {
                await reader.destroy();
            }
        }
        return out;
    },

    /**
     * Slice B2, commit 0 (the feasibility check for whole PDF pages, KD55): page 1 of each file drawn twice at the app's
     * scale, as today (the page area, by the oracle above) and as the whole sheet (`media`, the MediaBox: pdf.js does
     * not say what it is, so the caller gives it). The sheet is drawn through the page's own viewport, shifted so the
     * MediaBox starts at the canvas's corner. Reported: the sheet's size and where the page area sits in it, how many
     * pixels of the page area differ between the two and by how much at most, how far the farthest one is from the page
     * area's edge, and how many inked pixels lie outside the page area.
     */
    async wholeSheet(files: { name: string; b64: string; media: number[] }[]) {
        const out = [];
        for (const f of files) {
            const task = pdfjsLib.getDocument({ data: bytes(f.b64) });
            try {
                const doc = await task.promise;
                const page = await doc.getPage(1);
                const today = await legacyPage(doc, 1);
                const viewport = page.getViewport({ scale: PDF_PAGE_SCALE });
                const t = viewport.transform;
                const [mx0, my0, mx1, my1] = f.media;
                const xs: number[] = [], ys: number[] = [];
                for (const [x, y] of [[mx0, my0], [mx1, my0], [mx0, my1], [mx1, my1]]) {
                    xs.push(t[0] * x + t[2] * y + t[4]);
                    ys.push(t[1] * x + t[3] * y + t[5]);
                }
                const minX = Math.min(...xs), minY = Math.min(...ys);
                const sheet = document.createElement('canvas');
                sheet.width = Math.ceil(Math.max(...xs) - minX);
                sheet.height = Math.ceil(Math.max(...ys) - minY);
                const sctx = sheet.getContext('2d', { willReadFrequently: true })!;
                await page.render({ canvas: null, canvasContext: sctx, viewport, transform: [1, 0, 0, 1, -minX, -minY] }).promise;
                const ox = Math.round(-minX), oy = Math.round(-minY);
                const a = today.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, today.width, today.height).data;
                const b = sctx.getImageData(ox, oy, today.width, today.height).data;
                let differing = 0, largest = 0, farthest = 0;
                for (let i = 0; i < a.length; i += 4) {
                    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
                    if (d === 0) continue;
                    differing++;
                    largest = Math.max(largest, d);
                    const x = (i / 4) % today.width, y = Math.floor(i / 4 / today.width);
                    farthest = Math.max(farthest, Math.min(x, y, today.width - 1 - x, today.height - 1 - y));
                }
                const all = sctx.getImageData(0, 0, sheet.width, sheet.height).data;
                let inkOutside = 0;
                for (let y = 0; y < sheet.height; y++) for (let x = 0; x < sheet.width; x++) {
                    if (x >= ox && x < ox + today.width && y >= oy && y < oy + today.height) continue;
                    const i = (y * sheet.width + x) * 4;
                    if (all[i + 3] > 0 && (all[i] < 240 || all[i + 1] < 240 || all[i + 2] < 240)) inkOutside++;
                }
                out.push({
                    name: f.name, rotate: page.rotate, view: page.view,
                    pageArea: { width: today.width, height: today.height, x: -minX, y: -minY },
                    sheet: { width: sheet.width, height: sheet.height },
                    differing, largest, farthest, inkOutside,
                });
            } finally {
                await task.destroy();
            }
        }
        return out;
    },

    /**
     * What looking round each page of a PDF finds (src/runtime/pdf-sheet.ts) and, where it finds artwork, the page
     * drawn that much wider: its size; how the page area inside it compares with today's drawing of the page, pixel
     * for pixel; the ink left outside it in what was searched; and the tiles found on it and on today's page.
     */
    async findSheets(files: { name: string; b64: string }[], threshold: number) {
        const out = [];
        const pixels = (c: HTMLCanvasElement, x = 0, y = 0, w = c.width, h = c.height) => c.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, w, h).data;
        const boxes = async (c: HTMLCanvasElement) => detectTiles(await decode(c.toDataURL('image/png')), c.width, c.height, { threshold, minWidth: 20, minHeight: 20 })
            .map((b: DetectedBox) => [b.x, b.y, b.width, b.height]);
        for (const f of files) {
            const pdf = await openPdf((data) => pdfjsLib.getDocument({ data }), bytes(f.b64));
            try {
                for (let n = 1; n <= pdf.pageCount; n++) {
                    const began = performance.now();
                    const search = await findSheet(pdf, n, pageCanvas);
                    const ms = performance.now() - began;
                    const today = (await pdf.renderPage(n, { scale: PDF_PAGE_SCALE, createCanvas: pageCanvas })).canvas;
                    const row: Record<string, unknown> = {
                        name: f.name, page: n, found: search.found, scale: search.scale, area: search.area, ms,
                        searched: [search.canvas.width, search.canvas.height],
                        today: { width: today.width, height: today.height, tiles: await boxes(today) },
                    };
                    if (search.found.kind === 'sheet') {
                        const box = search.found.pageBox;
                        const wide = (await pdf.renderPage(n, { scale: PDF_PAGE_SCALE, pageBox: box, createCanvas: pageCanvas })).canvas;
                        const a = pixels(today), b = pixels(wide, box.left * PDF_PAGE_SCALE, box.top * PDF_PAGE_SCALE, today.width, today.height);
                        let differing = 0, largest = 0, farthest = 0;
                        for (let i = 0; i < a.length; i += 4) {
                            const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
                            if (d === 0) continue;
                            differing++;
                            largest = Math.max(largest, d);
                            const x = (i / 4) % today.width, y = Math.floor(i / 4 / today.width);
                            farthest = Math.max(farthest, Math.min(x, y, today.width - 1 - x, today.height - 1 - y));
                        }
                        // The wider page's own rim: what was found is inside it, with clear paper round it.
                        const all = pixels(wide);
                        let rimInk = 0;
                        for (let y = 0; y < wide.height; y++) for (let x = 0; x < wide.width; x++) {
                            if (x >= 4 && x < wide.width - 4 && y >= 4 && y < wide.height - 4) continue;
                            const i = (y * wide.width + x) * 4;
                            if (all[i] < 240 || all[i + 1] < 240 || all[i + 2] < 240) rimInk++;
                        }
                        // A part of the wider page drawn on its own is that part of it (a tile's sharp picture is drawn so).
                        const part = { x: 10, y: 14, width: 300, height: 220 };
                        const alone = (await pdf.renderArea(n, { scale: PDF_PAGE_SCALE, area: part, pageBox: box, createCanvas: pageCanvas })).canvas;
                        const p = pixels(alone), q = pixels(wide, part.x, part.y, part.width, part.height);
                        let partDiffers = 0;
                        for (let i = 0; i < p.length; i += 4) if (p[i] !== q[i] || p[i + 1] !== q[i + 1] || p[i + 2] !== q[i + 2] || p[i + 3] !== q[i + 3]) partDiffers++;
                        row.wide = { width: wide.width, height: wide.height, differing, largest, farthest, rimInk, partDiffers, tiles: await boxes(wide) };
                    }
                    out.push(row);
                }
            } finally {
                await pdf.destroy();
            }
        }
        return out;
    },

    /** detectTiles on every page, at each sensitivity, with the app's minimum size (20 px). */
    async detect(files: { name: string; b64: string }[], thresholds: number[]) {
        const pages = await boardPages(files);
        return pages.map((p) => ({
            width: p.width,
            height: p.height,
            byThreshold: Object.fromEntries(thresholds.map((threshold) => [threshold,
                detectTiles(p.image, p.width, p.height, { threshold, minWidth: 20, minHeight: 20 })
                    .map((b: DetectedBox) => [b.x, b.y, b.width, b.height])])),
        }));
    },

    /**
     * Every mask mode at three word bands, on a tile at two sizes. The masks are
     * filled with MASK_INK, not the picture's own mask colour: that is white, like
     * the picture's background, so white masks would show only where they cut the
     * shape, and not their corners, side edges or insets. Returns the sheet as a
     * PNG data URL, and the mask colours, which the test records:
     * tileMaskColor caches by the caller's key, not by the picture, so another
     * picture asked for under the same key gets the first one's colour (KD14).
     */
    async masks(picture: string, other: string) {
        clearMaskColorCache();
        const img = await decode(`data:image/png;base64,${picture}`);
        const otherImg = await decode(`data:image/png;base64,${other}`);
        const color = tileMaskColor(img, 'harness');
        const modes: ResolvedMaskMode[] = ['blank', 'symbol', 'word'];
        const bands = [0.15, 0.3, 0.5];
        const sizes = [{ w: 60, h: 80 }, { w: 180, h: 240 }];
        const cell = { w: 200, h: 260 };
        const canvas = document.createElement('canvas');
        canvas.width = cell.w * modes.length * bands.length;
        canvas.height = cell.h * sizes.length;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        modes.forEach((mode, m) => bands.forEach((band, b) => sizes.forEach((s, r) => {
            const x = (m * bands.length + b) * cell.w + 10, y = r * cell.h + 10;
            ctx.drawImage(img, x, y, s.w, s.h);
            drawContentMask(ctx, MASK_INK, x, y, s.w, s.h, mode, band);
        })));
        return {
            color,
            otherColor: tileMaskColor(otherImg, 'harness-other'),
            otherUnderSameKey: tileMaskColor(otherImg, 'harness'),
            png: canvas.toDataURL('image/png'),
        };
    },

    /**
     * Slice B2: how far a blank mask sits in from its tile's edge (drawContentMask's margin), in pixels, on a tile
     * w x h in a frame of scale k (its height over 360): the first inked pixel along the tile's middle row.
     */
    maskInset(w: number, h: number, k: number): number {
        const canvas = document.createElement('canvas');
        canvas.width = w + 20;
        canvas.height = h + 20;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawContentMask(ctx, MASK_INK, 10, 10, w, h, 'blank', 0.3, k);
        const y = 10 + Math.floor(h / 2);
        const d = ctx.getImageData(0, y, canvas.width, 1).data;
        for (let x = 0; x < canvas.width; x++) if (d[x * 4] < 128) return x - 10;
        return -1;
    },

    /** The codec the fast export path picks at each export size and the app's bitrate. */
    async codecs() {
        const sizes = [{ w: 640, h: 360 }, { w: 1280, h: 720 }, { w: 1920, h: 1080 }];
        // exportBitrate(false): 1.6 Mbit/s at 640x360, scaled by (area ratio)^0.75.
        const bitrate = (s: { w: number; h: number }) => Math.round(1600000 * Math.pow((s.w * s.h) / (640 * 360), 0.75));
        const picked: Record<string, string | null> = {};
        for (const s of sizes) picked[`${s.w}x${s.h}`] = await pickVideoCodec(s, bitrate(s));
        return { webCodecs: hasWebCodecs(), picked };
    },
};

(window as any).__harness = harness;
document.body.dataset.ready = '1';

export type Harness = typeof harness;
