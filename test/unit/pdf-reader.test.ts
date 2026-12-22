// src/runtime/pdf: the PDF page reader. A stand-in for pdf.js shows what the
// reader asks of it and in what order; the real pdf.js, read in Node, shows the
// page geometry it reports for every fixture. The pixels are checked in the
// browser, against the app's old drawing (test/e2e/pdf-reader.spec.ts).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import {
    openPdf, parsePdfSourceId, pdfSourceId, PDF_BOXES, PDF_PAGE_SCALE,
    type CanvasLike, type PdfDocumentLike, type PdfOpener, type PdfPageLike,
} from '../../src/runtime/pdf';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/out');
const manifest = () => JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
const HASH = 'a'.repeat(64);

// --- A stand-in for pdf.js that writes down every call.

function standIn(pages = 3, calls: string[] = []) {
    const received: { data?: Uint8Array } = {};
    const page = (n: number): PdfPageLike => ({
        rotate: 0,
        view: [0, 0, 100, 200],
        getViewport: ({ scale }) => { calls.push(`getViewport ${n} @${scale}`); return { width: 100 * scale + 0.5, height: 200 * scale + 0.25 }; },
        render: () => { calls.push(`render ${n}`); return { promise: Promise.resolve() }; },
    });
    const doc: PdfDocumentLike = {
        numPages: pages,
        getPage: async (n) => { calls.push(`getPage ${n}`); return page(n); },
    };
    const open: PdfOpener = (data) => {
        calls.push('open');
        received.data = data;
        return { promise: Promise.resolve(doc), destroy: () => { calls.push('task.destroy'); } };
    };
    return { open, doc, received, calls };
}

const makeCanvas = (calls: string[]) => (width: number, height: number): CanvasLike & { made: [number, number] } => {
    calls.push(`createCanvas ${width} x ${height}`);
    return { width: 0, height: 0, made: [width, height], getContext: () => { calls.push('getContext 2d'); return {}; } };
};

describe('opening a PDF', () => {
    it('hands the opener a copy of the bytes, never the caller\'s own', async () => {
        const { open, received } = standIn();
        const original = Uint8Array.from([1, 2, 3, 4, 5]);
        const reader = await openPdf(open, original);
        expect(received.data).toEqual(original);
        expect(received.data).not.toBe(original);
        expect(received.data!.buffer).not.toBe(original.buffer);
        expect(reader.pageCount).toBe(3);
    });

    it('copies only the bytes of a view, and takes an ArrayBuffer as well', async () => {
        const { open, received } = standIn();
        const wide = Uint8Array.from([9, 9, 1, 2, 3, 9, 9]);
        await openPdf(open, wide.subarray(2, 5));
        expect([...received.data!]).toEqual([1, 2, 3]);
        await openPdf(open, wide.buffer);
        expect([...received.data!]).toEqual([9, 9, 1, 2, 3, 9, 9]);
    });

    it('leaves the caller\'s bytes whole even when the opener, like pdf.js, takes what it is given', async () => {
        const original = Uint8Array.from([5, 6, 7]);
        const open: PdfOpener = (data) => {
            structuredClone(data, { transfer: [data.buffer] });          // what pdf.js does with a typed array
            return { promise: Promise.resolve(standIn().doc), destroy: () => undefined };
        };
        await openPdf(open, original);
        expect([...original]).toEqual([5, 6, 7]);
        expect(original.buffer.byteLength).toBe(3);
    });

    it('reports a file pdf.js rejects as pdf.js reports it, and lets go of the task', async () => {
        const calls: string[] = [];
        const boom = new Error('Invalid PDF structure.');
        const open: PdfOpener = () => ({
            promise: Promise.reject(boom),
            destroy: () => { calls.push('task.destroy'); throw new Error('and this one is not reported'); },
        });
        await expect(openPdf(open, new Uint8Array(4))).rejects.toBe(boom);
        expect(calls).toEqual(['task.destroy']);
    });
});

describe('reading a page', () => {
    it('takes the steps the app took before there was a reader, in the same order', async () => {
        const calls: string[] = [];
        const { open } = standIn(2, calls);
        const reader = await openPdf(open, new Uint8Array(1));
        calls.length = 0;
        const { canvas, viewport } = await reader.renderPage(2, { scale: PDF_PAGE_SCALE, createCanvas: makeCanvas(calls) });
        expect(calls).toEqual(['getPage 2', 'getViewport 2 @2', 'createCanvas 200.5 x 400.25', 'getContext 2d', 'render 2']);
        expect(viewport).toEqual({ width: 200.5, height: 400.25 });
        expect((canvas as any).made).toEqual([200.5, 400.25]);
    });

    it('reads pages at twice their size in points', () => {
        expect(PDF_PAGE_SCALE).toBe(2);
    });

    it('draws nothing to report a page\'s geometry', async () => {
        const calls: string[] = [];
        const { open } = standIn(1, calls);
        const reader = await openPdf(open, new Uint8Array(1));
        calls.length = 0;
        expect(await reader.geometry(1)).toEqual({ page: 1, box: 'view', view: [0, 0, 100, 200], rotate: 0, width: 100.5, height: 200.25 });
        expect(calls).toEqual(['getPage 1', 'getViewport 1 @1']);
    });

    it('refuses pages the file does not have, boxes it does not know and scales that are not sizes', async () => {
        const { open } = standIn(2);
        const reader = await openPdf(open, new Uint8Array(1));
        const options = { scale: 2, createCanvas: makeCanvas([]) };
        for (const n of [0, 3, -1, 1.5, NaN]) await expect(reader.renderPage(n, options), `page ${n}`).rejects.toThrow(RangeError);
        await expect(reader.renderPage(1, { ...options, box: 'media' as any })).rejects.toThrow(/Unknown PDF page box/);
        await expect(reader.geometry(1, 'crop' as any)).rejects.toThrow(/Unknown PDF page box/);
        for (const scale of [0, -2, NaN, Infinity]) await expect(reader.renderPage(1, { ...options, scale }), `scale ${scale}`).rejects.toThrow(RangeError);
    });

    it('says so when a page has no size or a canvas has no context', async () => {
        const { open } = standIn(1);
        const reader = await openPdf(open, new Uint8Array(1));
        await expect(reader.renderPage(1, { scale: 0.001, createCanvas: makeCanvas([]) })).rejects.toThrow(/no size/);
        await expect(reader.renderPage(1, { scale: 2, createCanvas: () => ({ width: 0, height: 0, getContext: () => null }) }))
            .rejects.toThrow(/could not make a canvas/);
    });

    it('passes on the reason a page cannot be drawn', async () => {
        const open: PdfOpener = () => ({
            promise: Promise.resolve({
                numPages: 1,
                getPage: async () => ({
                    rotate: 0, view: [0, 0, 10, 10],
                    getViewport: () => ({ width: 10, height: 10 }),
                    render: () => ({ promise: Promise.reject(new Error('bad font')) }),
                }),
            }),
            destroy: () => undefined,
        });
        const reader = await openPdf(open, new Uint8Array(1));
        await expect(reader.renderPage(1, { scale: 1, createCanvas: makeCanvas([]) })).rejects.toThrow('bad font');
    });
});

describe('drawing one part of a page', () => {
    /** A page that writes down what it is asked to draw with. */
    function pageDrawing(calls: string[]) {
        const seen: { offset?: number[]; viewport?: unknown; context?: unknown } = {};
        const open: PdfOpener = () => ({
            promise: Promise.resolve({
                numPages: 2,
                getPage: async (n: number) => {
                    calls.push(`getPage ${n}`);
                    const page: PdfPageLike = {
                        rotate: 90, view: [0, 0, 100, 200],
                        getViewport: ({ scale, offsetX, offsetY }) => {
                            calls.push(`getViewport ${n} @${scale}`);
                            seen.offset = [offsetX ?? 0, offsetY ?? 0];
                            return { width: 200 * scale, height: 100 * scale };
                        },
                        render: (o) => { calls.push(`render ${n}`); seen.viewport = o.viewport; seen.context = o.canvasContext; return { promise: Promise.resolve() }; },
                    };
                    return page;
                },
            }),
            destroy: () => undefined,
        });
        return { open, seen };
    }

    it('draws the part on a canvas its own size, the page shifted so the part is at the canvas\'s corner', async () => {
        const calls: string[] = [];
        const { open, seen } = pageDrawing(calls);
        const reader = await openPdf(open, new Uint8Array(1));
        const { canvas, viewport } = await reader.renderArea(2, {
            scale: 5, area: { x: 120.5, y: 40, width: 246.4, height: 318.6 }, createCanvas: makeCanvas(calls),
        });
        expect(calls).toEqual(['getPage 2', 'getViewport 2 @5', 'createCanvas 246 x 319', 'getContext 2d', 'render 2']);
        // The page shifted on the canvas by the part's corner, so the part's own pixels are the canvas's.
        expect(seen.offset).toEqual([-120.5, -40]);
        // The page's own viewport at that scale, turned as the page is: the part is in the coordinates renderPage gives.
        expect(seen.viewport).toEqual({ width: 1000, height: 500 });
        expect(viewport).toEqual({ width: 1000, height: 500 });
        expect((canvas as any).made).toEqual([246, 319]);
    });

    it('refuses parts that are not boxes, and pages, boxes and scales it would refuse to draw whole', async () => {
        const { open } = pageDrawing([]);
        const reader = await openPdf(open, new Uint8Array(1));
        const ok = { scale: 2, area: { x: 0, y: 0, width: 10, height: 10 }, createCanvas: makeCanvas([]) };
        for (const area of [{ x: 0, y: 0, width: 0.5, height: 10 }, { x: NaN, y: 0, width: 10, height: 10 }, { x: 0, y: 0, width: 10, height: Infinity }]) {
            await expect(reader.renderArea(1, { ...ok, area }), JSON.stringify(area)).rejects.toThrow(RangeError);
        }
        await expect(reader.renderArea(3, ok)).rejects.toThrow(RangeError);
        await expect(reader.renderArea(1, { ...ok, scale: 0 })).rejects.toThrow(RangeError);
        await expect(reader.renderArea(1, { ...ok, box: 'media' as any })).rejects.toThrow(/Unknown PDF page box/);
        await expect(reader.renderArea(1, { ...ok, createCanvas: () => ({ width: 0, height: 0, getContext: () => null }) }))
            .rejects.toThrow(/could not make a canvas/);
        await reader.destroy();
        await expect(reader.renderArea(1, ok)).rejects.toThrow(/closed/);
    });
});

describe('a page read wider than its own area', () => {
    /** A page 100 by 200 points, shown turned (200 by 100), that writes down exactly what it is asked. */
    function widePage() {
        const asked: { viewports: unknown[]; made: [number, number][] } = { viewports: [], made: [] };
        const open: PdfOpener = () => ({
            promise: Promise.resolve({
                numPages: 1,
                getPage: async () => ({
                    rotate: 90, view: [0, 0, 100, 200],
                    getViewport: (options) => { asked.viewports.push(options); return { width: 200 * options.scale + 0.56, height: 100 * options.scale + 0.25 }; },
                    render: () => ({ promise: Promise.resolve() }),
                }),
            }),
            destroy: () => undefined,
        });
        const createCanvas = (width: number, height: number): CanvasLike => { asked.made.push([width, height]); return { width: 0, height: 0, getContext: () => ({}) }; };
        return { open, asked, createCanvas };
    }
    const box = { left: 10, top: 20, right: 30, bottom: 40 };

    it('draws the page on a canvas that much bigger, with the page\'s own area that far in from its corner', async () => {
        const { open, asked, createCanvas } = widePage();
        const reader = await openPdf(open, new Uint8Array(1));
        const { viewport } = await reader.renderPage(1, { scale: 2, pageBox: box, createCanvas });
        // The page's own viewport at the scale, moved right by the left margin and down by the top one, in pixels.
        expect(asked.viewports).toEqual([{ scale: 2, offsetX: 20, offsetY: 40 }]);
        // The canvas: the page's size as pdf.js gives it, fractions and all, and the margins in pixels.
        expect(asked.made).toEqual([[400.56 + 80, 200.25 + 120]]);
        expect(viewport).toEqual({ width: 480.56, height: 320.25 });
    });

    it('asks nothing new of a page with no box: the same call as ever, with no offsets in it', async () => {
        for (const none of [undefined, null]) {
            const { open, asked, createCanvas } = widePage();
            const reader = await openPdf(open, new Uint8Array(1));
            await reader.renderPage(1, { scale: 2, pageBox: none, createCanvas });
            expect(asked.viewports).toEqual([{ scale: 2 }]);
            expect(Object.keys(asked.viewports[0] as object)).toEqual(['scale']);
            expect(asked.made).toEqual([[400.56, 200.25]]);
        }
    });

    it('draws a part of the wider page from the wider page\'s corner', async () => {
        const { open, asked, createCanvas } = widePage();
        const reader = await openPdf(open, new Uint8Array(1));
        await reader.renderArea(1, { scale: 4, area: { x: 100, y: 60, width: 50, height: 30 }, pageBox: box, createCanvas });
        // Moved by the part's corner, and back by the margins at this scale: the page's own area starts 40, 80 in.
        expect(asked.viewports).toEqual([{ scale: 4, offsetX: -100 + 40, offsetY: -60 + 80 }]);
        expect(asked.made).toEqual([[50, 30]]);
        // With no box the part is measured from the page's own corner, as it always was.
        await reader.renderArea(1, { scale: 4, area: { x: 100, y: 60, width: 50, height: 30 }, createCanvas });
        expect(asked.viewports[1]).toEqual({ scale: 4, offsetX: -100, offsetY: -60 });
    });

    it('refuses a box that is not four whole numbers of points, and draws nothing for it', async () => {
        const { open, asked, createCanvas } = widePage();
        const reader = await openPdf(open, new Uint8Array(1));
        for (const bad of [{ ...box, left: -1 }, { ...box, top: 0.5 }, { left: 0, top: 0, right: 0, bottom: 0 }, { left: 10 }]) {
            await expect(reader.renderPage(1, { scale: 2, pageBox: bad as any, createCanvas }), JSON.stringify(bad)).rejects.toThrow(RangeError);
            await expect(reader.renderArea(1, { scale: 2, area: { x: 0, y: 0, width: 10, height: 10 }, pageBox: bad as any, createCanvas }), JSON.stringify(bad)).rejects.toThrow(/page box/);
        }
        expect(asked.made).toEqual([]);
    });
});

describe('closing', () => {
    it('destroys the document once, however often it is asked', async () => {
        const calls: string[] = [];
        const { open } = standIn(1, calls);
        const reader = await openPdf(open, new Uint8Array(1));
        expect(reader.closed).toBe(false);
        await reader.destroy();
        await reader.destroy();
        expect(calls.filter((c) => c === 'task.destroy')).toHaveLength(1);
        expect(reader.closed).toBe(true);
    });

    it('refuses to read after that', async () => {
        const { open } = standIn(1);
        const reader = await openPdf(open, new Uint8Array(1));
        await reader.destroy();
        await expect(reader.geometry(1)).rejects.toThrow(/closed/);
        await expect(reader.renderPage(1, { scale: 2, createCanvas: makeCanvas([]) })).rejects.toThrow(/closed/);
    });
});

describe('page source ids', () => {
    const asset = `sha256:${HASH}` as const;

    it('name a page read wider than its box by how much, so the two are never taken for each other', () => {
        const box = { left: 44, top: 59, right: 43, bottom: 0 };
        const wide = pdfSourceId(asset, 3, 'view', box);
        expect(wide).toBe(`pdf:${HASH}:3:view+44,59,43,0`);
        expect(wide).not.toBe(pdfSourceId(asset, 3));
        expect(parsePdfSourceId(wide)).toEqual({ asset, page: 3, box: 'view', pageBox: box });
        // No box, and no box given as null: the name every page has always had.
        expect(pdfSourceId(asset, 3, 'view', null)).toBe(`pdf:${HASH}:3:view`);
        expect(parsePdfSourceId(pdfSourceId(asset, 3))).toEqual({ asset, page: 3, box: 'view' });
        expect('pageBox' in parsePdfSourceId(pdfSourceId(asset, 3))!).toBe(false);
        // A box that could not be drawn to is not named, and a name that says one is not a name.
        for (const bad of [{ ...box, left: -1 }, { ...box, top: 1.5 }, { left: 0, top: 0, right: 0, bottom: 0 }]) {
            expect(() => pdfSourceId(asset, 3, 'view', bad), JSON.stringify(bad)).toThrow(RangeError);
        }
        for (const bad of ['+0,0,0,0', '+1,2,3', '+1,2,3,4,5', '+01,2,3,4', '+-1,2,3,4', '+1.5,2,3,4', '+1,2,3,14401', '+a,b,c,d', '+', '+1,2,3,4 ']) {
            expect(parsePdfSourceId(`pdf:${HASH}:3:view${bad}`), bad).toBeNull();
        }
        expect(parsePdfSourceId(`pdf:${HASH}:3:view+14400,0,0,0`)).toEqual({ asset, page: 3, box: 'view', pageBox: { left: 14400, top: 0, right: 0, bottom: 0 } });
    });

    it('name a page by its PDF\'s content, its number and its box', () => {
        expect(pdfSourceId(asset, 1)).toBe(`pdf:${HASH}:1:view`);
        expect(pdfSourceId(asset, 12, 'view')).toBe(`pdf:${HASH}:12:view`);
    });

    it('parse back to the same parts, and nothing else parses', () => {
        for (const page of [1, 2, 99, 1000, 999999]) {
            for (const box of PDF_BOXES) {
                expect(parsePdfSourceId(pdfSourceId(asset, page, box))).toEqual({ asset, page, box });
            }
        }
        const good = pdfSourceId(asset, 3);
        for (const bad of [
            '', 'pdf', good.replace('pdf:', 'img:'), good + ':', good.replace(HASH, HASH.slice(1)), good.replace(HASH, HASH.toUpperCase()),
            good.replace(':3:', ':0:'), good.replace(':3:', ':03:'), good.replace(':3:', ':1000000:'), good.replace(':view', ':media'),
            `sha256:${HASH}`, null, undefined, 3, {},
        ]) {
            expect(parsePdfSourceId(bad), String(bad)).toBeNull();
        }
    });

    it('are made only from an asset id, a real page number and a known box', () => {
        expect(() => pdfSourceId('sha256:abc' as any, 1)).toThrow(TypeError);
        expect(() => pdfSourceId(HASH as any, 1)).toThrow(TypeError);
        for (const page of [0, -1, 1.5, NaN, 1000000]) expect(() => pdfSourceId(asset, page), `page ${page}`).toThrow(RangeError);
        expect(() => pdfSourceId(asset, 1, 'media' as any)).toThrow(RangeError);
    });
});

describe('page geometry, read by the real pdf.js', () => {
    let open: PdfOpener;
    beforeAll(async () => {
        // The build pdf.js ships for Node and older browsers, opened as the app opens its own.
        const mod: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const lib = mod.default ?? mod;
        open = (data) => lib.getDocument({ data });
    });

    const shown = (view: number[], rotate: number) => {
        const w = view[2] - view[0], h = view[3] - view[1];
        return rotate === 90 || rotate === 270 ? { width: h, height: w } : { width: w, height: h };
    };

    it('is what the generator wrote, for every page-area fixture', async () => {
        const areas = Object.entries(manifest().pageAreas as Record<string, any>);
        expect(areas.length).toBe(16);
        for (const [name, area] of areas) {
            const reader = await openPdf(open, fs.readFileSync(path.join(OUT, area.file)));
            try {
                expect(reader.pageCount, name).toBe(area.pages.length);
                for (const [i, p] of area.pages.entries()) {
                    const g = await reader.geometry(i + 1);
                    expect(g.view, `${name} view`).toEqual(p.view);
                    expect(g.rotate, `${name} rotate`).toBe(p.rotate);
                    const want = shown(p.view, p.rotate);
                    expect(g.width, `${name} width`).toBeCloseTo(want.width, 2);
                    expect(g.height, `${name} height`).toBeCloseTo(want.height, 2);
                }
            } finally {
                await reader.destroy();
            }
        }
    });

    it('is the page area, not the sheet: a CropBox inside the MediaBox is what is shown', async () => {
        const area = manifest().pageAreas['crop-hides-art'].pages[0];
        const reader = await openPdf(open, fs.readFileSync(path.join(OUT, 'pagearea/crop-hides-art.pdf')));
        const g = await reader.geometry(1);
        await reader.destroy();
        // Today's behaviour, and what KD55 is about: 475.28 x 601.89 pt of an A4 sheet.
        expect(g.width).toBeCloseTo(area.view[2] - area.view[0], 2);
        expect(g.height).toBeCloseTo(area.view[3] - area.view[1], 2);
        expect(g.width).toBeLessThan(area.width);
        expect(g.height).toBeLessThan(area.height);
        // Some tile is only partly inside it, which is the artwork the page area hides.
        expect(area.tiles.filter((t: any) => t.shown === 'some').length).toBeGreaterThan(0);
    });

    it('swaps width and height for a page turned 90 or 270 degrees, and the origin does not matter', async () => {
        const read = async (name: string) => {
            const reader = await openPdf(open, fs.readFileSync(path.join(OUT, `pagearea/${name}.pdf`)));
            try { return await reader.geometry(1); } finally { await reader.destroy(); }
        };
        const upright = await read('crop-offset');
        for (const turn of [90, 270]) {
            const g = await read(`crop-offset-rot${turn}`);
            expect(g.rotate).toBe(turn);
            expect(g.width).toBeCloseTo(upright.height, 2);
            expect(g.height).toBeCloseTo(upright.width, 2);
        }
        const g180 = await read('crop-offset-rot180');
        expect(g180.width).toBeCloseTo(upright.width, 2);
        expect(g180.height).toBeCloseTo(upright.height, 2);
        const origin = await read('origin-offset');
        expect(origin.view).toEqual([100, 200, 695.28, 1041.89]);
        expect(origin.width).toBeCloseTo(595.28, 2);
        expect(origin.height).toBeCloseTo(841.89, 2);
    });

    it('counts the pages of every board', async () => {
        for (const [name, board] of Object.entries(manifest().boards as Record<string, any>)) {
            if (board.kind !== 'pdf') continue;
            const reader = await openPdf(open, fs.readFileSync(path.join(OUT, board.file)));
            expect(reader.pageCount, name).toBe(board.pages.length);
            const g = await reader.geometry(1);
            expect(g.width, name).toBeCloseTo(board.pages[0].width, 2);
            expect(g.height, name).toBeCloseTo(board.pages[0].height, 2);
            await reader.destroy();
        }
    });

    it('rejects a file that is not a PDF, and the reader reports why', async () => {
        await expect(openPdf(open, new TextEncoder().encode('this is not a PDF'))).rejects.toThrow(/Invalid PDF/i);
    });
});
