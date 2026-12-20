// A downloaded PDF read as a printer reads it: the paper of each page, and where each picture is painted on that paper.
// Read with pdf.js in Node, as the board PDF's other tests read it (C11, KD52).
//
// The paper is the page's MediaBox: the app's PDFs set no CropBox, so the box pdf.js gives (`view`) is the MediaBox.
// A picture is painted into the unit square under the transform in force where it is painted (PDF's `cm`, which pdf.js
// lists as `transform` between `save` and `restore`), so that transform is the box it covers.

import { expect } from './test';

/** A4, 210 x 297 mm, in PDF points (1/72 inch): the sizes jsPDF and pdfinfo give it. */
export const A4_POINTS = { width: 595.28, height: 841.89 } as const;

export interface PdfPicture {
    /** The picture's own size, in pixels. */
    width: number;
    height: number;
    /** The box it is painted in, in points from the paper's bottom left corner (PDF's own way up). */
    x: number;
    y: number;
    w: number;
    h: number;
    /** Painted the right way up: not turned, slanted or mirrored. */
    upright: boolean;
}

export interface PdfPaper {
    width: number;
    height: number;
    /** The page's /Rotate, in degrees: a printer turns the paper by it. */
    rotate: number;
    pictures: PdfPicture[];
}

type Matrix = [number, number, number, number, number, number];

/** `m` applied after `ctm`, as PDF's `cm` does: the new transform maps a point through `m`, then through `ctm`. */
function concat(m: Matrix, ctm: Matrix): Matrix {
    const [a, b, c, d, e, f] = m;
    const [A, B, C, D, E, F] = ctm;
    return [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
}

/** Every page of `pdf`: its paper and the pictures painted on it, in the order they are painted. */
export async function readPapers(pdf: Buffer): Promise<PdfPaper[]> {
    const mod = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdfjs = (mod as any).default ?? mod;
    const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
    try {
        const doc = await task.promise;
        const papers: PdfPaper[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n);
            const [x0, y0, x1, y1] = page.view as number[];
            const ops = await page.getOperatorList();
            const pictures: PdfPicture[] = [];
            const held: Matrix[] = [];
            let ctm: Matrix = [1, 0, 0, 1, 0, 0];
            (ops.fnArray as number[]).forEach((fn, i) => {
                const args = ops.argsArray[i];
                if (fn === pdfjs.OPS.save) held.push(ctm);
                else if (fn === pdfjs.OPS.restore) ctm = held.pop() ?? [1, 0, 0, 1, 0, 0];
                else if (fn === pdfjs.OPS.transform) ctm = concat(args as Matrix, ctm);
                else if (fn === pdfjs.OPS.paintImageXObject) {
                    const [a, b, c, d, e, f] = ctm;
                    pictures.push({ width: args[1], height: args[2], x: e, y: f, w: a, h: d, upright: b === 0 && c === 0 && a > 0 && d > 0 });
                }
            });
            papers.push({ width: x1 - x0, height: y1 - y0, rotate: page.rotate, pictures });
        }
        return papers;
    } finally {
        await task.destroy();   // pdf.js 6 releases a document through the task that opened it
    }
}

/** The paper, as pdfinfo says it: "595.28 x 841.89 pt". */
export const paperSize = (p: PdfPaper) => `${p.width.toFixed(2)} x ${p.height.toFixed(2)} pt`;

/**
 * A page of A4, the right way up, holding one picture of `pixels` (the picture keeps every pixel it was drawn with),
 * as large as the paper allows while keeping its shape, and in the middle of the paper: printed at Actual size, the
 * sheet is the size the app drew it, and none of it falls off the paper.
 */
export function expectA4Sheet(paper: PdfPaper, pixels: { width: number; height: number }, what: string): void {
    expect(paperSize(paper), `${what}: the paper is A4`).toBe('595.28 x 841.89 pt');
    expect(paper.rotate, `${what}: the page is not turned`).toBe(0);
    expect(paper.pictures, `${what}: one picture`).toHaveLength(1);
    const [p] = paper.pictures;
    expect([p.width, p.height], `${what}: the picture keeps its pixels`).toEqual([pixels.width, pixels.height]);
    expect(p.upright, `${what}: the picture is the right way up`).toBe(true);
    const scale = Math.min(paper.width / p.width, paper.height / p.height);
    expect(p.w, `${what}: the picture's width on the paper`).toBeCloseTo(p.width * scale, 2);
    expect(p.h, `${what}: the picture's height on the paper`).toBeCloseTo(p.height * scale, 2);
    expect(p.x, `${what}: the space to the picture's left`).toBeCloseTo((paper.width - p.w) / 2, 2);
    expect(p.y, `${what}: the space below the picture`).toBeCloseTo((paper.height - p.h) / 2, 2);
}

/**
 * A page of `points` (its own size), the right way up, holding one picture of `pixels` that covers the whole paper:
 * nothing of it turned, stretched or cut off.
 */
export function expectOwnSheet(paper: PdfPaper, points: { width: number; height: number }, pixels: { width: number; height: number }, what: string): void {
    expect(paper.width, `${what}: the paper's width`).toBeCloseTo(points.width, 1);
    expect(paper.height, `${what}: the paper's height`).toBeCloseTo(points.height, 1);
    expect(paper.rotate, `${what}: the page is not turned`).toBe(0);
    expect(paper.pictures, `${what}: one picture`).toHaveLength(1);
    const [p] = paper.pictures;
    expect([p.width, p.height], `${what}: the picture keeps its pixels`).toEqual([pixels.width, pixels.height]);
    expect(p.upright, `${what}: the picture is the right way up`).toBe(true);
    expect([p.x, p.y, p.w, p.h].map((v) => +v.toFixed(2)), `${what}: the picture covers the paper`)
        .toEqual([0, 0, +paper.width.toFixed(2), +paper.height.toFixed(2)]);
}
