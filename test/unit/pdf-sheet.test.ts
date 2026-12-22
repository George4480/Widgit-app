// src/runtime/pdf-sheet: looking round a PDF page for artwork outside its own area (KD55). The reading of the pixels,
// the page box that holds what was found, and every sentence the Upload view says of it, on pixels made here. What a
// real PDF gives is checked in the browser (test/e2e/pdf-whole-sheet.spec.ts).
import { describe, expect, it } from 'vitest';
import { openPdf, PDF_PAGE_SCALE, type CanvasLike, type PdfOpener } from '../../src/runtime/pdf';
import {
    INK_BELOW, SEARCH_GUARD, SEARCH_MAX_PIXELS, SEARCH_MIN_INK, SHEET_CLEAR, SHEET_KEPT, SHEET_MAX_PIXELS,
    cardNote, findSheet, inkBeyond, minInkAt, pageBoxWords, reachFor, searchScale, sheetFrom, sheetNote, sheetTitle, summarise,
    type InkFound, type PixelBox, type SheetFound,
} from '../../src/runtime/pdf-sheet';

/** White paper `width` by `height` pixels, as a canvas gives it, with a way to ink a box of it. */
function paper(width: number, height: number) {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const ink = (x: number, y: number, w = 1, h = 1, colour: [number, number, number, number] = [0, 0, 0, 255]) => {
        for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.set(colour, (j * width + i) * 4);
    };
    return { data, width, height, ink };
}
/** A page area 40 by 30 pixels, 30 in from the left and 20 down, on paper 100 by 70: 30 clear each side, 20 above and below. */
const AREA: PixelBox = { x: 30, y: 20, width: 40, height: 30 };
const sheet = () => paper(100, 70);
const read = (p: ReturnType<typeof paper>, area = AREA, guard?: number) => inkBeyond(p.data, p.width, p.height, area, guard);
const NOTHING: InkFound = { left: 0, top: 0, right: 0, bottom: 0, inked: 0, atEdge: false };

describe('how far a page is looked round, and how finely', () => {
    it('as far as the page\'s longer side on every side, in whole points, and never past what a page box can hold', () => {
        expect(reachFor(595.28, 841.89)).toBe(842);
        expect(reachFor(841.89, 595.28)).toBe(842);
        expect(reachFor(960, 540)).toBe(960);
        expect(reachFor(0.2, 0.4)).toBe(1);
        expect(reachFor(20000, 100)).toBe(14400);
    });

    it('at one pixel a point, or coarser for a page whose search would be more pixels than it may be', () => {
        expect(SEARCH_MAX_PIXELS).toBe(6_000_000);
        expect(searchScale(595.28, 841.89, 842)).toBe(1);                     // A4: 2,279 by 2,526 pixels, under the limit
        const slide = searchScale(960, 540, 960);                             // 2,880 by 2,460: over it
        expect(slide).toBeCloseTo(Math.sqrt(6_000_000 / (2880 * 2460)), 12);
        expect(slide).toBeLessThan(1);
        expect((960 + 1920) * slide * (540 + 1920) * slide).toBeCloseTo(6_000_000, 3);
    });
});

describe('reading the pixels round a page area', () => {
    it('finds nothing on clean paper, and nothing where the only ink is on the page itself', () => {
        expect(read(sheet())).toEqual(NOTHING);
        const p = sheet();
        p.ink(AREA.x, AREA.y, AREA.width, AREA.height);
        expect(read(p)).toEqual(NOTHING);
    });

    it('measures the ink on each side from the page\'s own edge to the farthest inked pixel', () => {
        const left = sheet(); left.ink(12, 30, 3, 4);                          // its far edge is 18 pixels left of the page
        expect(read(left)).toEqual({ ...NOTHING, left: 18, inked: 12 });
        const right = sheet(); right.ink(80, 30, 5, 2);                        // it ends 15 pixels right of the page
        expect(read(right)).toEqual({ ...NOTHING, right: 15, inked: 10 });
        const top = sheet(); top.ink(40, 7, 2, 2);                             // 13 above
        expect(read(top)).toEqual({ ...NOTHING, top: 13, inked: 4 });
        const bottom = sheet(); bottom.ink(40, 60, 2, 3);                      // 13 below
        expect(read(bottom)).toEqual({ ...NOTHING, bottom: 13, inked: 6 });
    });

    it('counts ink off a corner on both of the sides it is beyond', () => {
        const p = sheet();
        p.ink(10, 5, 2, 2);                                                    // above and to the left
        p.ink(85, 62, 1, 1);                                                   // below and to the right
        expect(read(p)).toEqual({ left: 20, top: 15, right: 16, bottom: 13, inked: 5, atEdge: false });
    });

    it('takes the farthest of several marks on a side, and counts every inked pixel once', () => {
        const p = sheet();
        p.ink(20, 30); p.ink(5, 40); p.ink(14, 22);
        expect(read(p)).toEqual({ ...NOTHING, left: 25, inked: 3 });
    });

    it('does not read the ring just outside the page: a shape that stops at the page\'s edge has a soft edge there', () => {
        expect(SEARCH_GUARD).toBe(2);
        const p = sheet();
        // Every pixel of the ring, two wide, all round.
        p.ink(AREA.x - 2, AREA.y - 2, AREA.width + 4, 2);
        p.ink(AREA.x - 2, AREA.y + AREA.height, AREA.width + 4, 2);
        p.ink(AREA.x - 2, AREA.y, 2, AREA.height);
        p.ink(AREA.x + AREA.width, AREA.y, 2, AREA.height);
        expect(read(p)).toEqual(NOTHING);
        // One pixel further out on each side is read, and is measured from the page's edge, not the ring's.
        p.ink(AREA.x - 3, 30); p.ink(AREA.x + AREA.width + 2, 30); p.ink(50, AREA.y - 3); p.ink(50, AREA.y + AREA.height + 2);
        expect(read(p)).toEqual({ left: 3, top: 3, right: 3, bottom: 3, inked: 4, atEdge: false });
        // With no ring, the pixels beside the page are read too.
        expect(read(p, AREA, 0).inked).toBe(4 + 2 * (AREA.width + 4) * 2 + 2 * AREA.height * 2);
    });

    it('calls a pixel ink when any of its colours is under the line, and not when it is paper or not there', () => {
        expect(INK_BELOW).toBe(240);
        const shades: [[number, number, number, number], boolean][] = [
            [[239, 255, 255, 255], true], [[255, 239, 255, 255], true], [[255, 255, 239, 255], true],
            [[240, 240, 240, 255], false], [[255, 255, 255, 255], false], [[240, 255, 250, 255], false],
            [[0, 0, 0, 0], false],              // not there at all: a canvas nothing was drawn on
            [[0, 0, 0, 1], true],
        ];
        for (const [colour, inked] of shades) {
            const p = sheet();
            p.ink(5, 5, 1, 1, colour);
            expect(read(p).inked, colour.join()).toBe(inked ? 1 : 0);
        }
    });

    it('says when ink reaches the edge of what was searched, on any side', () => {
        for (const [x, y] of [[0, 30], [99, 30], [50, 0], [50, 69]]) {
            const p = sheet();
            p.ink(x, y);
            expect(read(p).atEdge, `${x}, ${y}`).toBe(true);
        }
        const inside = sheet();
        inside.ink(1, 1); inside.ink(98, 68);
        expect(read(inside).atEdge).toBe(false);
    });
});

describe('the page box that holds what was found', () => {
    const A4 = { width: 595.28, height: 841.89 };
    const found = (over: Partial<InkFound> = {}): InkFound => ({ ...NOTHING, inked: 500, ...over });

    it('is none where there is less ink than a speck', () => {
        expect(SEARCH_MIN_INK).toBe(24);
        expect([minInkAt(1), minInkAt(0.92), minInkAt(0.5), minInkAt(0.1)]).toEqual([24, 20, 6, 4]);
        expect(sheetFrom(found({ left: 30, inked: 23 }), 1, 842, A4)).toEqual({ kind: 'none' });
        expect(sheetFrom(found({ left: 30, inked: 24 }), 1, 842, A4).kind).toBe('sheet');
        // A coarser search has fewer pixels for the same mark, so it asks for fewer.
        expect(sheetFrom(found({ left: 30, inked: 5 }), 0.5, 842, A4)).toEqual({ kind: 'none' });
        expect(sheetFrom(found({ left: 30, inked: 6 }), 0.5, 842, A4).kind).toBe('sheet');
        expect(sheetFrom(NOTHING, 1, 842, A4)).toEqual({ kind: 'none' });
    });

    it('reaches as far as the ink on each side, in whole points, with clear paper beyond it; a side with no ink stays', () => {
        expect(SHEET_CLEAR).toBe(6);
        expect(sheetFrom(found({ left: 38, top: 53, right: 37, bottom: 53 }), 1, 842, A4))
            .toEqual({ kind: 'sheet', pageBox: { left: 44, top: 59, right: 43, bottom: 59 }, more: false });
        expect(sheetFrom(found({ right: 10 }), 1, 842, A4)).toEqual({ kind: 'sheet', pageBox: { left: 0, top: 0, right: 16, bottom: 0 }, more: false });
        // Searched coarsely, a pixel is more than a point: the reach is rounded up to whole points.
        expect(sheetFrom(found({ left: 10, bottom: 7 }), 0.4, 842, A4))
            .toEqual({ kind: 'sheet', pageBox: { left: 25 + 6, top: 0, right: 0, bottom: 18 + 6 }, more: false });
    });

    it('never reaches past what was searched, and says when the ink ran to its edge', () => {
        expect(sheetFrom(found({ left: 842, top: 840, atEdge: true }), 1, 842, { width: 100, height: 100 }))
            .toEqual({ kind: 'sheet', pageBox: { left: 842, top: 842, right: 0, bottom: 0 }, more: true });
        // A reach that is not a whole number of points (a coarse search) is taken down to one.
        expect(sheetFrom(found({ left: 400 }), 0.5, 700.6, { width: 100, height: 100 })).toMatchObject({ pageBox: { left: 700 } });
    });

    it('is always wider across than the page, by a point each side where the ink is only above or below', () => {
        // A build from before page boxes takes a board's page for a project's page when the two are one width.
        expect(sheetFrom(found({ top: 20 }), 1, 842, A4)).toEqual({ kind: 'sheet', pageBox: { left: 1, top: 26, right: 1, bottom: 0 }, more: false });
        expect(sheetFrom(found({ bottom: 20, top: 5 }), 1, 842, A4)).toMatchObject({ pageBox: { left: 1, right: 1, top: 11, bottom: 26 } });
        // With ink on either side it already is, and nothing is added.
        expect(sheetFrom(found({ top: 20, right: 3 }), 1, 842, A4)).toMatchObject({ pageBox: { left: 0, right: 9 } });
        expect(sheetFrom(found({ top: 20, left: 3 }), 1, 842, A4)).toMatchObject({ pageBox: { left: 9, right: 0 } });
    });

    it('is refused, with the size it would be, where the page that holds it is more than can be drawn', () => {
        expect([PDF_PAGE_SCALE, SHEET_MAX_PIXELS]).toEqual([2, 16_000_000]);
        // A4 with 800 points more on every side: (1190 + 3224) by (1683 + 3224) pixels.
        const all = found({ left: 800, top: 800, right: 800, bottom: 800 });
        expect(sheetFrom(all, 1, 842, A4)).toEqual({ kind: 'too-large', width: 1190 + 806 * 4, height: 1683 + 806 * 4 });
        // Exactly at the limit it is still offered: 4,000 by 4,000 pixels.
        const square = { width: 1000, height: 1000 };
        expect(sheetFrom(found({ left: 494, right: 494, top: 494, bottom: 494 }), 1, 1000, square).kind).toBe('sheet');
        expect(sheetFrom(found({ left: 495, right: 494, top: 494, bottom: 494 }), 1, 1000, square)).toEqual({ kind: 'too-large', width: 4002, height: 4000 });
    });
});

describe('looking round a page of a PDF', () => {
    /** A page 60 by 40 points whose drawing is whatever `draw` inks on the paper it is given. */
    function reader(draw: (p: ReturnType<typeof paper>, area: PixelBox) => void, size = { width: 60, height: 40 }) {
        const asked: { viewport?: unknown; canvases: [number, number][]; read?: number[] } = { canvases: [] };
        const open: PdfOpener = () => ({
            promise: Promise.resolve({
                numPages: 1,
                getPage: async () => ({
                    rotate: 0, view: [0, 0, size.width, size.height],
                    getViewport: (options) => { if (options.offsetX !== undefined) asked.viewport = options; return { width: size.width * options.scale, height: size.height * options.scale }; },
                    render: () => ({ promise: Promise.resolve() }),
                }),
            }),
            destroy: () => undefined,
        });
        const createCanvas = (width: number, height: number): CanvasLike & { paper: ReturnType<typeof paper> } => {
            asked.canvases.push([width, height]);
            const p = paper(width, height);
            const reach = Math.round(reachFor(size.width, size.height) * searchScale(size.width, size.height, reachFor(size.width, size.height)));
            draw(p, { x: reach, y: reach, width: size.width, height: size.height });
            return {
                width, height, paper: p,
                getContext: () => ({ getImageData: (x: number, y: number, w: number, h: number) => { asked.read = [x, y, w, h]; return { data: p.data }; } }),
            };
        };
        return { open, asked, createCanvas };
    }

    it('draws the page once with its longer side clear all round, reads all of it, and gives back what it drew', async () => {
        const { open, asked, createCanvas } = reader(() => undefined);
        const pdf = await openPdf(open, new Uint8Array(1));
        const search = await findSheet(pdf, 1, createCanvas);
        expect(search.found).toEqual({ kind: 'none' });
        expect(search.scale).toBe(1);
        expect(search.area).toEqual({ x: 60, y: 60, width: 60, height: 40 });
        // The page moved 60 pixels in from the corner of a canvas 60 bigger on every side.
        expect(asked.viewport).toEqual({ scale: 1, offsetX: 60, offsetY: 60 });
        expect(asked.canvases).toEqual([[180, 160]]);
        expect(asked.read).toEqual([0, 0, 180, 160]);
        expect([search.canvas.width, search.canvas.height]).toEqual([180, 160]);
    });

    it('finds artwork drawn outside the page, and the page box that holds it', async () => {
        const { open, createCanvas } = reader((p, area) => {
            p.ink(area.x - 12, area.y + 5, 12, 10);            // 12 points off the left edge
            p.ink(area.x + 10, area.y + area.height, 8, 9);    // 9 points below
        });
        const search = await findSheet(await openPdf(open, new Uint8Array(1)), 1, createCanvas);
        expect(search.found).toEqual({ kind: 'sheet', pageBox: { left: 18, top: 0, right: 0, bottom: 15 }, more: false });
    });

    it('looks round a big page more coarsely: the same reach in fewer pixels, and the box still in points', async () => {
        // 1,000 points square: 3,000 pixels each way at a pixel a point is nine million, so it is drawn at the root of
        // six ninths of that, 0.8165 pixels a point. The reach of 1,000 points is then 816 pixels.
        const size = { width: 1000, height: 1000 };
        const scale = Math.sqrt(6_000_000 / 9_000_000);
        const near = reader((p) => p.ink(816 - 100, 900, 100, 50), size);          // 100 pixels off the left edge
        const search = await findSheet(await openPdf(near.open, new Uint8Array(1)), 1, near.createCanvas);
        expect(search.scale).toBeCloseTo(scale, 9);
        expect(search.area).toEqual({ x: 816, y: 816, width: 817, height: 817 });
        expect(near.asked.viewport).toEqual({ scale: search.scale, offsetX: 816, offsetY: 816 });
        expect(near.asked.canvases).toEqual([[2449, 2449]]);
        // 100 pixels are 122.5 points: 123, and the clear paper.
        expect(search.found).toEqual({ kind: 'sheet', pageBox: { left: 129, top: 0, right: 0, bottom: 0 }, more: false });

        // Ink right out to the edge of what was drawn: the box stops at the reach, in points (816 pixels are 999.4), and says so.
        const far = reader((p) => p.ink(0, 900, 816, 50), size);
        expect((await findSheet(await openPdf(far.open, new Uint8Array(1)), 1, far.createCanvas)).found)
            .toEqual({ kind: 'sheet', pageBox: { left: 999, top: 0, right: 0, bottom: 0 }, more: true });
    });

    it('covers a page whose size is not a whole number of points, and says so when the browser cannot read back what it drew', async () => {
        const { open, createCanvas } = reader(() => undefined, { width: 60.28, height: 40.89 });
        const search = await findSheet(await openPdf(open, new Uint8Array(1)), 1, createCanvas);
        expect(search.area).toEqual({ x: 61, y: 61, width: 61, height: 41 });
        const blind = reader(() => undefined);
        await expect(findSheet(await openPdf(blind.open, new Uint8Array(1)), 1, () => ({ width: 0, height: 0, getContext: () => null })))
            .rejects.toThrow(/could not make a canvas|could not read back/);
    });
});

describe('what the Upload view says', () => {
    const none: SheetFound = { kind: 'none' };
    const wide = (more = false): SheetFound => ({ kind: 'sheet', pageBox: { left: 44, top: 59, right: 43, bottom: 59 }, more });
    const large: SheetFound = { kind: 'too-large', width: 5000, height: 4000 };
    const said = (found: SheetFound[]) => sheetNote(summarise(found), found.length);

    it('puts the pages together: each page\'s box or none, which are wider, which too large, and whether any ran on', () => {
        expect(summarise([none, wide(), large, wide(true)])).toEqual({
            boxes: [null, { left: 44, top: 59, right: 43, bottom: 59 }, null, { left: 44, top: 59, right: 43, bottom: 59 }],
            wider: [2, 4], tooLarge: [3], more: true,
        });
        expect(summarise([])).toEqual({ boxes: [], wider: [], tooLarge: [], more: false });
        expect(summarise([wide()]).more).toBe(false);
    });

    it('on the card, in a few words after "PDF Loaded", so that they stay on the card\'s one line', () => {
        expect(cardNote('looking')).toBe('Checking its edges…');
        expect(cardNote('nothing')).toBe('Nothing is cut off.');
        expect(cardNote('found')).toBe('Part is cut off.');
        // Too large to use is said in full when the project is started: on the card it is still a part cut off.
        expect(cardNote('too-large')).toBe('Part is cut off.');
        expect(cardNote('failed')).toBe('Edges not checked.');
        expect(cardNote('none')).toBe('');
        // The card's line holds about 34 letters in a window 1,024 pixels wide, "PDF Loaded. " among them.
        for (const phase of ['looking', 'nothing', 'found', 'too-large', 'failed'] as const) expect(`PDF Loaded. ${cardNote(phase)}`.length, phase).toBeLessThanOrEqual(31);
    });

    it('when the project is started: a question where a page can be read wider, a statement where none can', () => {
        expect(sheetTitle(summarise([wide()]))).toBe('Which should the project use?');
        expect(sheetTitle(summarise([none, wide(), large]))).toBe('Which should the project use?');
        expect(sheetTitle(summarise([large]))).toBe('The whole sheet is too large to use');
        expect(sheetTitle(summarise([none, large]))).toBe('The whole sheet is too large to use');
    });

    it('when no page can be read wider: that the sheet is too large, on which pages, and what the project can use', () => {
        expect(said([large])).toBe('This PDF keeps artwork outside the edge of its page, but the sheet that would hold it is too large to use. The project can use the page as the PDF shows it.');
        expect(said([large, large])).toBe('This PDF keeps artwork outside the edges of its pages, but the sheet that would hold it is too large to use. The project can use the pages as the PDF shows them.');
        expect(said([none, large, none])).toBe('This PDF keeps artwork outside the edges of 1 of its 3 pages (page 2), but the sheet that would hold it is too large to use. The project can use the pages as the PDF shows them.');
    });

    it('where it asks: that there is artwork outside, and on which pages', () => {
        expect(said([wide()])).toBe('This PDF keeps artwork outside the edge of its page.');
        expect(said([wide(), wide()])).toBe('This PDF keeps artwork outside the edges of its pages.');
        expect(said([wide(), none, wide()])).toBe('This PDF keeps artwork outside the edges of 2 of its 3 pages (pages 1 and 3).');
        expect(said([none, wide(), none])).toBe('This PDF keeps artwork outside the edges of 1 of its 3 pages (page 2).');
        expect(said([wide(), wide(), wide(), none])).toBe('This PDF keeps artwork outside the edges of 3 of its 4 pages (pages 1, 2 and 3).');
        expect(said([...Array.from({ length: 7 }, () => wide()), none])).toBe('This PDF keeps artwork outside the edges of 7 of its 8 pages (7 pages).');
    });

    it('where it asks: that it may go on further, where it ran to the edge of what was looked at', () => {
        expect(said([wide(true)])).toBe('This PDF keeps artwork outside the edge of its page. It runs as far as was looked, so there may be more of it still.');
    });

    it('where it asks: which pages stay as they are because their sheet would be too large', () => {
        expect(said([wide(), large])).toBe('This PDF keeps artwork outside the edges of 1 of its 2 pages (page 1). On page 2 the sheet that would hold it is too large to use, so that page stays as the PDF shows it.');
        expect(said([wide(), large, large])).toBe('This PDF keeps artwork outside the edges of 1 of its 3 pages (page 1). On pages 2 and 3 the sheet that would hold it is too large to use, so those pages stay as the PDF shows them.');
    });

    it('what choosing does not change', () => {
        expect(SHEET_KEPT).toBe('The PDF itself is not changed. The choice is made now, before the project is made, and is kept with it.');
    });

    it('how much wider a page would be, side by side', () => {
        // In millimetres of the page at its own size: 44 points are 15.5 mm, 59 are 20.8 and 43 are 15.2.
        expect(pageBoxWords({ left: 44, top: 59, right: 43, bottom: 59 })).toBe('16 mm more on the left, 21 mm above, 15 mm on the right and 21 mm below');
        expect(pageBoxWords({ left: 0, top: 26, right: 0, bottom: 0 })).toBe('9 mm more above');
        expect(pageBoxWords({ left: 0, top: 0, right: 16, bottom: 9 })).toBe('6 mm more on the right and 3 mm below');
        // The point each side that keeps a page from being only taller is a third of a millimetre, and is not named.
        expect(pageBoxWords({ left: 1, top: 26, right: 1, bottom: 0 })).toBe('9 mm more above');
        expect(pageBoxWords({ left: 2, top: 0, right: 0, bottom: 300 })).toBe('1 mm more on the left and 106 mm below');
        expect(pageBoxWords({ left: 1, top: 0, right: 1, bottom: 0 })).toBe('less than a millimetre more');
    });
});
