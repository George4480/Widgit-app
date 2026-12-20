// The paper a board's page is printed on: the size the board PDF gives each page, and where its picture goes.
//
// A board's page is a picture in pixels; a PDF page is paper in points (1/72 inch). The paper follows where the page
// came from, never its size in pixels:
//   - a page the app made (a Rhythm, Pitch or Notation board, a board begun with Create Symbol Board, a page built
//     from a video): A4, 210 x 297 mm, turned the way the page is, with the whole picture on it as large as the paper
//     allows, in the middle. The app draws its pages at 794 x 1123 pixels, A4 at 96 to the inch, so the picture fills
//     the paper to within a few hundredths of a point.
//   - a page from an uploaded PDF: that PDF page's own paper. The app reads a PDF page at PDF_PAGE_SCALE pixels to the
//     point, in whole pixels, so its paper is its pixels over PDF_PAGE_SCALE: within half a point of the original.
//   - a page from an uploaded picture: the picture at 96 pixels to the inch, the size a browser shows it, since a
//     picture says nothing about paper.
// An uploaded page keeps its own paper, the way up it is: its picture covers the paper, nothing stretched or cut off.
// Printed at Actual size, a made page is a sheet of A4, and an uploaded one the size it came as.

import { PDF_PAGE_SCALE } from './pdf';

/** A4, 210 x 297 mm, in points: the sizes jsPDF writes for it, and pdfinfo reads. */
export const A4_POINTS = { width: 595.28, height: 841.89 } as const;

/** A picture's pixel in points, at 96 pixels to the inch (the CSS pixel). */
export const POINTS_PER_PICTURE_PIXEL = 72 / 96;

/** Where a page came from: made in the app, a page of an uploaded PDF, or an uploaded picture. */
export type PageOrigin = 'made' | 'pdf' | 'picture';

export interface PrintedPage {
    /** The paper, in points. */
    width: number;
    height: number;
    /** 'landscape' for a page wider than it is tall: the paper is the page's way up, never turned under it. */
    orientation: 'portrait' | 'landscape';
    /** Where the page's picture goes, in points from the paper's top left corner (as jsPDF places it). */
    picture: { x: number; y: number; width: number; height: number };
}

/** The paper for a page of `width` x `height` pixels that came from `origin`, and where its picture goes on it. */
export function printedPage(width: number, height: number, origin: PageOrigin): PrintedPage {
    if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) {
        throw new RangeError(`A page of ${width} x ${height} pixels has no paper.`);
    }
    const orientation = width > height ? 'landscape' : 'portrait';
    if (origin === 'made') {
        const paper = orientation === 'landscape'
            ? { width: A4_POINTS.height, height: A4_POINTS.width }
            : { width: A4_POINTS.width, height: A4_POINTS.height };
        const scale = Math.min(paper.width / width, paper.height / height);
        const w = width * scale;
        const h = height * scale;
        return { ...paper, orientation, picture: { x: (paper.width - w) / 2, y: (paper.height - h) / 2, width: w, height: h } };
    }
    const k = origin === 'pdf' ? 1 / PDF_PAGE_SCALE : POINTS_PER_PICTURE_PIXEL;
    const paper = { width: width * k, height: height * k };
    return { ...paper, orientation, picture: { x: 0, y: 0, ...paper } };
}
