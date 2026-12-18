// Slice B2, sharper drawing: while a video is made, each tile is drawn from a picture made at the size the video shows
// it (index.tsx, "Sharp tile pictures"): from the board's PDF, drawn again at that size, or from a tile's own picture's
// original. Checked here:
//   - B2.2: the tile being sung at 1080p is sharper than before: the variance of the Laplacian inside it is at least
//     1.5 times that of the same frame before this change (test/fixtures/reference/, main's golden then);
//   - B2.3: an export draws every tile of a PDF board, and Follow the sheet every page, from a picture at least 95% of
//     the size it is drawn, with nothing made smaller to keep within the budget, in every mode, rounds and canons too;
//   - what an export held is let go when it ends, and a new project closes the PDFs it drew from.
// Custom pictures (B2.8, B2.9) are in pictures-sharp-own.spec.ts.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import type { PictureDraw } from '../../src/testing/hooks';
import { hook } from './support/app';
import { exportFile, setExportSize } from './support/exports';
import { ROOT } from './support/fixtures';
import { buildProject } from './support/project';
import { expect, test } from './support/test';

const MODES = ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical'] as const;
const REFERENCE = path.join(ROOT, 'test/fixtures/reference/basic-1080-conveyor-tile3-before-b2.png');

async function showMode(page: Page, mode: (typeof MODES)[number]): Promise<void> {
    await page.locator(`.seg-group[data-style="displayMode"] button[data-value="${MODES.indexOf(mode)}"]`).click();
    await expect.poll(async () => (await hook(page, 'getStyle')).presentationMode).toBe(mode);
}

/** What the frames drawn by `draw` drew, at the given height only (a hook also redraws the preview after). */
async function drawsOf(page: Page, height: number, draw: () => Promise<unknown>): Promise<PictureDraw[]> {
    await hook(page, 'logTileDraws', true);
    let notes: PictureDraw[] = [];
    try {
        await draw();
    } finally {
        notes = await hook(page, 'logTileDraws', false);
    }
    return notes.filter((d) => d.frame[1] === height);
}

/** The variance of the Laplacian of the luminance inside `r`, in the page (as golden frames are decoded). */
function laplacianVariance(page: Page, png: string, r: { x: number; y: number; w: number; h: number }): Promise<number> {
    return page.evaluate(async ({ src, r }) => {
        const im = new Image();
        im.src = src;
        await im.decode();
        const c = new OffscreenCanvas(r.w, r.h);
        const ctx = c.getContext('2d')!;
        ctx.drawImage(im, -r.x, -r.y);
        const d = ctx.getImageData(0, 0, r.w, r.h).data;
        const L = new Float64Array(r.w * r.h);
        for (let i = 0; i < L.length; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
        let sum = 0, sq = 0, n = 0;
        for (let y = 1; y < r.h - 1; y++) {
            for (let x = 1; x < r.w - 1; x++) {
                const i = y * r.w + x;
                const v = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - r.w] - L[i + r.w];
                sum += v; sq += v * v; n++;
            }
        }
        return sq / n - (sum / n) ** 2;
    }, { src: png, r });
}

/**
 * How far apart two frames are inside `r` once fine detail is set aside: the mean absolute difference of 8 x 8 averages
 * (0-255). The same picture drawn sharper differs only in its edges, which this averages away; a picture drawn at the
 * wrong place or size does not.
 */
function coarseDifference(page: Page, a: string, b: string, r: { x: number; y: number; w: number; h: number }): Promise<number> {
    return page.evaluate(async ({ a, b, r }) => {
        const read = async (src: string) => {
            const im = new Image();
            im.src = src;
            await im.decode();
            const c = new OffscreenCanvas(r.w, r.h);
            const ctx = c.getContext('2d')!;
            ctx.drawImage(im, -r.x, -r.y);
            return ctx.getImageData(0, 0, r.w, r.h).data;
        };
        const [pa, pb] = [await read(a), await read(b)];
        let sum = 0, n = 0;
        for (let y = 0; y + 8 <= r.h; y += 8) {
            for (let x = 0; x + 8 <= r.w; x += 8) {
                for (let c = 0; c < 3; c++) {
                    let va = 0, vb = 0;
                    for (let j = 0; j < 8; j++) for (let k = 0; k < 8; k++) { const i = ((y + j) * r.w + x + k) * 4 + c; va += pa[i]; vb += pb[i]; }
                    sum += Math.abs(va - vb) / 64;
                    n++;
                }
            }
        }
        return sum / n;
    }, { a, b, r });
}

/** What is wrong with each draw: a tile of a PDF board not drawn from its PDF, or drawn from a picture under 95% of its size. */
function shortfalls(draws: PictureDraw[]): string[] {
    const out: string[] = [];
    for (const d of draws) {
        const cover = Math.min(d.source[0] / d.drawn[0], d.source[1] / d.drawn[1]);
        const what = `${d.kind} ${d.tile + 1} drawn ${d.drawn.map(Math.round).join('x')} from ${d.from} ${d.source.map(Math.round).join('x')}`;
        if (d.from !== 'pdf' && cover < 1) out.push(`${what}: enlarged, not drawn from the PDF`);
        else if (cover < 0.95) out.push(`${what}: ${(cover * 100).toFixed(1)}% of its size`);
    }
    return out;
}

/** Every frame of mid-way through each step, and its first frame (the beat pulse at its largest), of a project's timings. */
async function sampleTimes(page: Page): Promise<number[]> {
    const steps = await hook(page, 'getTimings');
    const frame = (t: number) => Math.round(t * 30) / 30;
    return steps.flatMap((s) => [frame(s.start) + 1 / 30, frame((s.start + s.end) / 2)]);
}

test.describe('sharper drawing (slice B2) @pictures-sharp', () => {
    test('B2.2: at 1080p the tile being sung is sharper than before: the Laplacian\'s variance in it at least 1.5 times', async ({ page }) => {
        await buildProject(page, 'basic');
        const steps = await hook(page, 'getTimings');
        const t = Math.round(((steps[2].start + steps[2].end) / 2) * 30) / 30;
        let png = '';
        const draws = await drawsOf(page, 1080, async () => { png = await hook(page, 'frameAtSize', t, 1080); });
        const sung = draws.filter((d) => d.tile === 2).sort((a, b) => b.drawn[0] * b.drawn[1] - a.drawn[0] * a.drawn[1])[0];
        expect(sung, 'tile 3 is drawn').toBeTruthy();
        expect(sung.from, 'drawn again from the board\'s PDF').toBe('pdf');
        // Inside the tile, a pixel in from its edges.
        const r = { x: Math.ceil(sung.at[0]) + 1, y: Math.ceil(sung.at[1]) + 1, w: Math.floor(sung.drawn[0]) - 3, h: Math.floor(sung.drawn[1]) - 3 };
        const reference = `data:image/png;base64,${fs.readFileSync(REFERENCE).toString('base64')}`;
        const now = await laplacianVariance(page, png, r);
        const before = await laplacianVariance(page, reference, r);
        const apart = await coarseDifference(page, png, reference, r);
        test.info().annotations.push({ type: 'Laplacian variance', description: `${before.toFixed(1)} before, ${now.toFixed(1)} now (${(now / before).toFixed(2)} times); ${apart.toFixed(2)} apart in 8 x 8 averages` });
        expect(now / before, `the Laplacian's variance in tile 3: ${before.toFixed(1)} before, ${now.toFixed(1)} now`).toBeGreaterThanOrEqual(1.5);
        // And it is the same picture, where it was: sharper edges, nothing moved or drawn at another size.
        expect(apart, 'the mean difference from before, in 8 x 8 averages').toBeLessThan(3);
    });

    for (const project of ['basic', 'long']) {
        test(`B2.3: ${project}, every mode at 1080p: every tile and page drawn from its PDF at 95% of its size or more, nothing downsized`, async ({ page }) => {
            test.setTimeout(300_000);
            await buildProject(page, project);
            const times = await sampleTimes(page);
            const problems: string[] = [];
            for (const mode of MODES) {
                await showMode(page, mode);
                const draws = await drawsOf(page, 1080, () => hook(page, 'benchDraw', 1080, times));
                expect(draws.length, `${mode}: pictures drawn`).toBeGreaterThanOrEqual(times.length);
                expect((await hook(page, 'getSharpPictures')).downsized, `${mode}: pictures made smaller to keep within the budget`).toBe(0);
                problems.push(...shortfalls(draws).map((p) => `${mode}: ${p}`));
                if (mode === 'sheet') expect(draws.filter((d) => d.kind === 'sheet').length, 'pages drawn').toBeGreaterThan(0);
            }
            expect(problems.slice(0, 20), `${problems.length} draws fall short`).toEqual([]);
        });
    }

    for (const project of ['round', 'canon']) {
        test(`B2.3: ${project} at 1080p: every lane's tiles drawn from the PDF at 95% of their size or more`, async ({ page }) => {
            test.setTimeout(240_000);
            await buildProject(page, project);
            const end = Math.ceil((await hook(page, 'progressiveDurationSec')) / ((await hook(page, 'getStages')).config.levelCount + 1));
            const times = Array.from({ length: end * 4 }, (_, i) => i / 4);
            const draws = await drawsOf(page, 1080, () => hook(page, 'benchDraw', 1080, times));
            expect(draws.length).toBeGreaterThan(times.length);
            expect(shortfalls(draws).slice(0, 20)).toEqual([]);
        });
    }

    test('B2.3: a real export at 1080p draws every tile from its PDF at its size, and lets go of the pictures when it ends', async ({ page }) => {
        test.setTimeout(300_000);
        await buildProject(page, 'micro');
        await setExportSize(page, 1080);
        await hook(page, 'logTileDraws', true);
        await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 240 });
        const draws = (await hook(page, 'logTileDraws', false)).filter((d) => d.frame[1] === 1080);
        // Every frame of the video draws the tile being sung, and the measuring pass draws nothing.
        const steps = await hook(page, 'getTimings');
        expect(draws.filter((d) => d.kind === 'tile').length).toBeGreaterThan(Math.ceil(steps[steps.length - 1].end * 30));
        expect(shortfalls(draws).slice(0, 20)).toEqual([]);
        const after = await hook(page, 'getSharpPictures');
        expect({ held: after.held, entries: after.entries, pins: after.pins, downsized: after.downsized }, 'nothing held once the video is made')
            .toEqual({ held: [], entries: 0, pins: 0, downsized: 0 });
        expect(after.builds, 'pictures were made for it').toBeGreaterThan(0);
        expect(after.pdfsOpen, 'the board\'s PDF is closed once the video is made').toBe(0);
        // The preview is drawn as it always was: from the tiles' own pictures.
        const preview = await drawsOf(page, 360, () => hook(page, 'frameAtSize', steps[1].start + 0.5, 360));
        expect(preview.length).toBeGreaterThan(0);
        expect(preview.filter((d) => d.from === 'pdf'), 'the preview draws no picture made for a video').toEqual([]);
        // A frame drawn by a hook at 1080p opens the PDF to draw its tiles and leaves nothing behind either.
        await hook(page, 'frameAtSize', steps[1].start + 0.5, 1080);
        const afterFrame = await hook(page, 'getSharpPictures');
        expect({ held: afterFrame.held, entries: afterFrame.entries, pdfsOpen: afterFrame.pdfsOpen }).toEqual({ held: [], entries: 0, pdfsOpen: 0 });
        expect(afterFrame.builds, 'the frame made its pictures').toBeGreaterThan(after.builds);
    });

    test('a tile\'s own picture no larger than its tile has nothing sharper to give: it is drawn from its own picture, not enlarged into another', async ({ page }) => {
        // multipage-repeats' own picture is 240 x 240, on a tile about 246 wide: Spotlight at 1080p draws it larger than it is.
        await buildProject(page, 'multipage-repeats');
        const pages = await hook(page, 'getPages');
        const steps = (await hook(page, 'getFlatSources'))
            .map((src, i) => ({ i, tile: pages[src.page ?? 0].tiles.find((t) => t.x === src.x && t.y === src.y) }))
            .filter((s) => s.tile?.custom);
        expect(steps.length, 'steps showing the picture').toBeGreaterThan(0);
        const timings = await hook(page, 'getTimings');
        await showMode(page, 'spotlight');
        const t = Math.round(((timings[steps[0].i].start + timings[steps[0].i].end) / 2) * 30) / 30;
        const draws = await drawsOf(page, 1080, () => hook(page, 'frameAtSize', t, 1080));
        const own = draws.find((d) => d.tile === steps[0].i)!;
        expect(own, 'the step is drawn').toBeTruthy();
        expect(own.drawn[0], 'drawn larger than the picture').toBeGreaterThan(240);
        expect(own.from).toBe('own');
    });

    test('a board made of pictures has nothing sharper to draw from: its tiles are drawn from their own pictures, as before', async ({ page }) => {
        await buildProject(page, 'image-board');
        const steps = await hook(page, 'getTimings');
        await showMode(page, 'spotlight');
        const draws = await drawsOf(page, 1080, () => hook(page, 'frameAtSize', (steps[2].start + steps[2].end) / 2, 1080));
        expect(draws.length).toBeGreaterThan(0);
        expect(draws.map((d) => d.from), 'cut from their pages').toEqual(draws.map(() => 'page'));
        expect((await hook(page, 'getSharpPictures')).builds, 'no picture made').toBe(0);
    });
});
