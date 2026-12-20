// src/runtime/paper: the paper a board's page is printed on. A page the app made goes on A4, turned the page's way up,
// its picture fitted whole and in the middle; an uploaded page keeps its own paper, its picture covering it. The
// downloaded files are read in the browser (rhythm-make, pitch-make, notation-make, board-pdf, c11-exports-ui).

import { describe, expect, it } from 'vitest';
import { PDF_PAGE_SCALE } from '../../src/runtime/pdf';
import { A4_POINTS, POINTS_PER_PICTURE_PIXEL, printedPage } from '../../src/runtime/paper';

/** Rounded to hundredths of a point, as pdfinfo shows a page. */
const r2 = (v: number) => Math.round(v * 100) / 100;
const box = (p: { x: number; y: number; width: number; height: number }) => [p.x, p.y, p.width, p.height].map(r2);

describe('printedPage', () => {
    it('A4 is 210 x 297 mm in points, and a picture\'s pixel is a ninety-sixth of an inch', () => {
        expect(A4_POINTS).toEqual({ width: 595.28, height: 841.89 });
        expect(r2((A4_POINTS.width / 72) * 25.4)).toBe(210);
        expect(r2((A4_POINTS.height / 72) * 25.4)).toBe(297);
        expect(POINTS_PER_PICTURE_PIXEL * 96).toBe(72);
    });

    it('a page the app made, 794 x 1123 pixels (A4 at 96 to the inch), is A4 with its picture filling it, in the middle', () => {
        const p = printedPage(794, 1123, 'made');
        expect([p.width, p.height, p.orientation]).toEqual([595.28, 841.89, 'portrait']);
        // Its shape is A4's to a pixel: the height fills the paper, the width falls 0.035 pt short, split either side.
        expect(box(p.picture)).toEqual([0.02, 0, 595.25, 841.89]);
        expect(p.picture.width / p.picture.height).toBeCloseTo(794 / 1123, 10);
        expect(p.picture.x).toBeCloseTo(p.width - p.picture.x - p.picture.width, 10);
    });

    it('a Notation sheet drawn at twice the size gets the same paper and the same place', () => {
        const twice = printedPage(1588, 2246, 'made');
        const once = printedPage(794, 1123, 'made');
        expect([twice.width, twice.height, twice.orientation]).toEqual([once.width, once.height, once.orientation]);
        expect(box(twice.picture)).toEqual(box(once.picture));
    });

    it('a wide page the app made goes on A4 turned on its side, fitted whole in the middle', () => {
        const p = printedPage(1280, 720, 'made');
        expect([p.width, p.height, p.orientation]).toEqual([841.89, 595.28, 'landscape']);
        const scale = 841.89 / 1280;   // the width is the tighter fit
        expect(box(p.picture)).toEqual(box({ x: 0, y: (595.28 - 720 * scale) / 2, width: 841.89, height: 720 * scale }));
        expect(p.picture.y).toBeGreaterThan(0);
    });

    it('a tall, narrow page the app made fills A4\'s height and sits in the middle of its width', () => {
        const p = printedPage(400, 1123, 'made');
        expect([p.width, p.height, p.orientation]).toEqual([595.28, 841.89, 'portrait']);
        const scale = 841.89 / 1123;
        expect(box(p.picture)).toEqual(box({ x: (595.28 - 400 * scale) / 2, y: 0, width: 400 * scale, height: 841.89 }));
    });

    it('a square page the app made is portrait, fitted to A4\'s width', () => {
        const p = printedPage(600, 600, 'made');
        expect([p.width, p.height, p.orientation]).toEqual([595.28, 841.89, 'portrait']);
        expect(box(p.picture)).toEqual(box({ x: 0, y: (841.89 - 595.28) / 2, width: 595.28, height: 595.28 }));
    });

    it('a page of an uploaded PDF keeps its own paper: its pixels at PDF_PAGE_SCALE to the point', () => {
        expect(PDF_PAGE_SCALE).toBe(2);
        const slide = printedPage(1920, 1080, 'pdf');   // a 16:9 slide, 960 x 540 pt
        expect([slide.width, slide.height, slide.orientation]).toEqual([960, 540, 'landscape']);
        expect(box(slide.picture)).toEqual([0, 0, 960, 540]);
        // An A4 page is read in whole pixels (1190 x 1683), so its paper comes back within half a point of A4's.
        const a4 = printedPage(1190, 1683, 'pdf');
        expect([a4.width, a4.height, a4.orientation]).toEqual([595, 841.5, 'portrait']);
        expect(Math.abs(a4.width - A4_POINTS.width)).toBeLessThan(0.5);
        expect(Math.abs(a4.height - A4_POINTS.height)).toBeLessThan(0.5);
        expect(box(a4.picture)).toEqual([0, 0, 595, 841.5]);
    });

    it('an uploaded picture keeps its own paper: its pixels at 96 to the inch', () => {
        const p = printedPage(1000, 1414, 'picture');
        expect([p.width, p.height, p.orientation]).toEqual([750, 1060.5, 'portrait']);
        expect(box(p.picture)).toEqual([0, 0, 750, 1060.5]);
        const wide = printedPage(1920, 1080, 'picture');
        expect([wide.width, wide.height, wide.orientation]).toEqual([1440, 810, 'landscape']);
        expect(box(wide.picture)).toEqual([0, 0, 1440, 810]);
    });

    it('the paper follows where the page came from, not its size: the same pixels, three papers', () => {
        const papers = (['made', 'pdf', 'picture'] as const).map((o) => {
            const p = printedPage(794, 1123, o);
            return [r2(p.width), r2(p.height)];
        });
        expect(papers).toEqual([[595.28, 841.89], [397, 561.5], [595.5, 842.25]]);
    });

    it('a page with no size has no paper', () => {
        for (const [w, h] of [[0, 1123], [794, 0], [-1, 10], [Number.NaN, 10], [10, Number.POSITIVE_INFINITY]]) {
            expect(() => printedPage(w, h, 'made'), `${w} x ${h}`).toThrow(RangeError);
        }
    });
});
