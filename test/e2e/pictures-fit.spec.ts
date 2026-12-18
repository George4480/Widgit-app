// Slice B2, criterion B2.1 (KD52): a tile's own picture keeps its own shape wherever it is drawn. A wide green picture
// (300 x 100) goes on a portrait tile, and at every place the app draws a tile's own picture the green it shows must
// keep the picture's width:height within 1% (or 1 px of rounding on each side, where that allows more):
// - the Define view, the Order view and the Order strip's thumbnail;
// - every presentation mode (all but Follow the sheet draw the step's picture, Follow the sheet draws the page's);
// - the board PDF and the board's images (board mode).

import JSZip from 'jszip';
import type { Page } from '@playwright/test';
import { captureDownload, hook } from './support/app';
import { buildProject } from './support/project';
import {
    defineClick, finishOrder, freshProject, openOrder, recordTaps, SONG8_TAPS, stripItems, tapTiles,
} from './characterisation/c06-09-helpers';
import { colourBox, setMode, toResult, type PresentationMode } from './characterisation/c10-11-helpers';
import { makePng } from './characterisation/upload-define-helpers';
import { expect, test } from './support/test';

// Pure green: no blend of the fixtures' colours, the background or the sheet's yellow glow comes within 60 of it.
const GREEN: [number, number, number] = [0, 255, 0];
/** The green inside the picture's one-pixel border: 298 x 98. */
const OWN = 298 / 98;
const widePicture = () => makePng(300, 100, (x, y) => (x === 0 || y === 0 || x === 299 || y === 99 ? [20, 20, 20] : GREEN));

/** What is wrong with one place's drawing of the picture, or null. */
function shapeProblem(where: string, box: { x0: number; y0: number; x1: number; y1: number; count: number } | null): string | null {
    if (!box || box.count < 150) return `${where}: the picture is not drawn (${box?.count ?? 0} green pixels)`;
    const w = box.x1 - box.x0, h = box.y1 - box.y0, ratio = w / h;
    const allowed = Math.max(OWN * 0.01, (w + 2) / Math.max(1, h - 2) - ratio);
    return Math.abs(ratio - OWN) > allowed
        ? `${where}: drawn ${w} x ${h} px, width/height ${ratio.toFixed(3)}; its own is ${OWN.toFixed(3)} (allowed ±${allowed.toFixed(3)})`
        : null;
}

/** Give tile `tile` a picture with Upload Image, choosing it a quarter of the way in (a picture's own tile has the Keep picture shape toggle over its middle). */
async function uploadPicture(page: Page, tile: number, png: Buffer): Promise<void> {
    const upload = page.locator('#btn-upload-symbol');
    if (!(await upload.isVisible())) {
        await page.locator('#define-symbols-view summary').filter({ hasText: 'Add your own image as a tile' }).click();
    }
    const t = (await hook(page, 'getPages'))[0].tiles[tile];
    await defineClick(page, t.x + t.width / 4, t.y + t.height / 4);
    const chooser = page.waitForEvent('filechooser');
    await upload.click();
    await (await chooser).setFiles({ name: 'wide.png', mimeType: 'image/png', buffer: png });
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles[tile].custom).toBe(true);
}

/** What a canvas holds, as a PNG (its own pixels: panels over it on screen do not matter). */
const canvasPng = (page: Page, selector: string) => page.locator(selector).evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'));

test.describe('a tile\'s own picture keeps its shape (B2.1, KD52) @pictures-fit', () => {
    test('on a portrait tile, a wide picture is drawn wide in the Define and Order views, the strip and every mode', { tag: ['@KD52', '@C10'] }, async ({ page }) => {
        test.setTimeout(240_000);
        await freshProject(page);
        await uploadPicture(page, 0, widePicture());
        const box = (await hook(page, 'getPages'))[0].tiles[0];
        expect(OWN / (box.width / box.height), 'times wider than the tile, for its height').toBeGreaterThan(1.5);
        const problems: string[] = [];
        const check = (where: string, b: Parameters<typeof shapeProblem>[1]) => { const p = shapeProblem(where, b); if (p) problems.push(p); };

        check('Define view', await colourBox(page, await canvasPng(page, '#define-canvas'), GREEN, 60));
        await openOrder(page);
        // The Order view lays a quarter-white veil over a tile not yet in the order: the green shows as (64, 255, 64).
        check('Order view', await colourBox(page, await canvasPng(page, '#order-canvas'), [64, 255, 64], 30));
        await tapTiles(page, [0, 1, 2, 3]);
        const thumb = await stripItems(page).nth(0).locator('img').getAttribute('src');
        check('Order strip thumbnail', await colourBox(page, thumb!, GREEN, 60));
        await finishOrder(page);
        await recordTaps(page, SONG8_TAPS);
        await toResult(page);
        for (const mode of ['conveyor', 'nowNext', 'phraseLine', 'spotlight', 'vertical', 'sheet'] as PresentationMode[]) {
            await setMode(page, mode);
            // Mid-way through tile 1 (1-2.5 s), at 1280 x 720.
            check(`${mode}, 1280x720`, await colourBox(page, await hook(page, 'frameAtSize', 1.75, 720), GREEN, 60));
        }
        expect(problems, 'places that change the picture\'s shape').toEqual([]);
    });

    test('in board mode, the board\'s images and the board PDF keep a picture\'s shape', { tag: ['@KD52', '@C11'] }, async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'board-mode');
        // A board is made on the Define view; the wide picture goes on its third tile (the one with none).
        expect((await hook(page, 'getView')).view).toBe('define-symbols-view');
        await uploadPicture(page, 2, widePicture());
        const tile = (await hook(page, 'getPages'))[0].tiles[2];
        expect(OWN / (tile.width / tile.height), 'times wider than the tile, for its height').toBeGreaterThan(1.2);
        const problems: string[] = [];

        const zip = await captureDownload(page, () => page.locator('#btn-download-zip').click());
        const png = `data:image/png;base64,${await (await JSZip.loadAsync(zip.buffer)).files['symbol_3.png'].async('base64')}`;
        const p1 = shapeProblem('board image symbol_3.png', await colourBox(page, png, GREEN, 60));
        if (p1) problems.push(p1);

        // The board PDF holds one picture of the board (c11): read it back with pdf.js and look at the tile's green.
        const pdf = await captureDownload(page, () => page.locator('#btn-download-pdf').click());
        const mod = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const pdfjs = (mod as any).default ?? mod;
        const task = pdfjs.getDocument({ data: new Uint8Array(pdf.buffer) });
        try {
            const doc = await task.promise;
            const pdfPage = await doc.getPage(1);
            const ops = await pdfPage.getOperatorList();
            const at = (ops.fnArray as number[]).findIndex((fn) => fn === pdfjs.OPS.paintImageXObject);
            const name = ops.argsArray[at][0];
            const img: { width: number; height: number; data: Uint8ClampedArray; kind: number } = await new Promise((resolve) => pdfPage.objs.get(name, resolve));
            const channels = img.data.length / (img.width * img.height);
            let x0 = img.width, y0 = img.height, x1 = 0, y1 = 0, count = 0;
            for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
                const i = (y * img.width + x) * channels;
                if (Math.abs(img.data[i] - GREEN[0]) > 60 || Math.abs(img.data[i + 1] - GREEN[1]) > 60 || Math.abs(img.data[i + 2] - GREEN[2]) > 60) continue;
                count++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
            }
            const p2 = shapeProblem('board PDF', count ? { x0, y0, x1, y1, count } : null);
            if (p2) problems.push(p2);
        } finally {
            await task.destroy();
        }
        expect(problems, 'places that change the picture\'s shape').toEqual([]);
    });
});
