// How much of a PDF's sheet a page of a project is read from (format 0.2.4, `pages[].source.pageBox`).
//
// A PDF page has a page area, the part a viewer shows, and that is what a project's page has always been drawn
// from. A file can keep artwork outside it (KD55): a board cropped too tightly still holds the outer tiles the crop
// cut. Where the app finds such artwork it offers the wider sheet, and a teacher who takes it has the page drawn
// that much wider on each side. This is the record of how much: four whole numbers of PDF points, one for each side
// of the page as it is shown. The file itself is never changed, and neither is the page area it defines.
//
// The app cannot ask a PDF how big its whole sheet is (the reader it uses does not say), so the numbers are what was
// found and chosen when the project was made, kept so that the page is drawn the same way every time after.
//
// A file is whatever was found on a disk, so the record is read whole or not at all.

import { isInteger, isRecord } from './guards';
import type { PageBox, PageSource } from './model';

/** The most a page may reach beyond its own area on one side, in points: 200 inches, the largest page a PDF may have. */
export const PAGE_BOX_MAX = 14400;

const SIDES = ['left', 'top', 'right', 'bottom'] as const;

/**
 * A page box as the app holds it, or null for anything that is not one whole: a whole number of points for each side,
 * none below 0 or above PAGE_BOX_MAX, and not all 0 (a page no wider than its own area has no box).
 */
export function pageBoxOf(raw: unknown): PageBox | null {
    if (!isRecord(raw)) return null;
    const box = { left: 0, top: 0, right: 0, bottom: 0 };
    for (const side of SIDES) {
        const v = raw[side];
        if (!isInteger(v) || v < 0 || v > PAGE_BOX_MAX) return null;
        box[side] = v;
    }
    return SIDES.some((side) => box[side] > 0) ? box : null;
}

/** Whether two pages are read equally wide. No box and no box are the same. */
export function samePageBox(a: PageBox | undefined | null, b: PageBox | undefined | null): boolean {
    if (!a || !b) return !a && !b;
    return SIDES.every((side) => a[side] === b[side]);
}

/** A page source of its own: nothing in it is shared with the one it was copied from. */
export function copySource(source: PageSource): PageSource {
    return { asset: source.asset, page: source.page, ...(source.pageBox ? { pageBox: { ...source.pageBox } } : {}) };
}

/**
 * The size, in pixels, of a page read as wide as `box`, from the size of its own area in pixels: `scale` pixels to a
 * point. The box is in whole points, so at a whole scale the page area sits on whole pixels inside it.
 */
export function sizeWithPageBox(size: { width: number; height: number }, box: PageBox | undefined | null, scale: number): { width: number; height: number } {
    if (!box) return { width: size.width, height: size.height };
    return { width: size.width + (box.left + box.right) * scale, height: size.height + (box.top + box.bottom) * scale };
}
