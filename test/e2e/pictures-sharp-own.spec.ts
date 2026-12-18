// Slice B2, sharper drawing, for a tile's own picture (B2.8, B2.9). Six pictures are made here: wide, tall, fine detail
// (lines a 720p frame can still show), a PNG with transparent parts, a JPEG whose EXIF says to turn it a quarter (stored
// landscape, shown portrait), and a photo of 6000 by 4000. Each goes on a tile. In Spotlight (one tile, as large as the
// frame allows), at 720p and 1080p, what the video draws of each picture is compared with the file itself scaled by the
// browser's image decoder at high quality (createImageBitmap's resize), where the picture is opaque: the mean absolute
// difference and the SSIM at half size, and the sharpness (see compare). The app makes a tile's own picture smaller with
// that same resize, from the decoded picture (drawn on a canvas, Chromium scales a decoded picture more plainly whatever
// smoothing it is asked for), so the two agree to the pixel when the picture is fitted, turned and copied to the frame as
// it should be. Made smaller twice, enlarged, stretched, turned wrongly or with its thin lines broken up, it does not: an
// earlier version of this slice, which made them smaller twice, drew some with a sharpness from 0.74 to 1.48. The
// thresholds below were set from these runs and are kept fixed. A contact sheet of every case (drawn, then the reference) is kept
// with the test's results for a person to look at.
// B2.9: once the frames are drawn, each tile still holds the very file it was given, byte for byte, and the pictures
// made for the frames are let go.

import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import type { PictureDraw } from '../../src/testing/hooks';
import {
    defineClick, finishOrder, freshProject, openOrder, recordTaps, tapTiles,
} from './characterisation/c06-09-helpers';
import { setMode, toResult } from './characterisation/c10-11-helpers';
import { hook } from './support/app';
import { expect, test } from './support/test';

interface Made { name: string; mime: string; b64: string }
interface Match { mae: number; ssim: number; sharpness: number; pixels: number; drawnFrom: string; sheet: string }

/**
 * Thresholds (set from the first run, then frozen): the mean absolute difference per channel (0-255) and the SSIM (0-1),
 * both at half size, and the sharpness of what is drawn over the reference's.
 */
const MAX_MAE = 3.5;
const MIN_SSIM = 0.97;
/** Drawn soft (made smaller twice, or enlarged) comes out under this; made smaller without smoothing, with its thin lines broken up, over the other. */
const MIN_SHARPNESS = 0.8;
const MAX_SHARPNESS = 1.25;

/** The six pictures, made in the page (a canvas encodes them as a browser would a file a person picks). */
function makePictures(page: Page): Promise<Made[]> {
    return page.evaluate(async () => {
        const encode = async (c: OffscreenCanvas, type: string, quality?: number) =>
            new Uint8Array(await (await c.convertToBlob({ type, quality })).arrayBuffer());
        const b64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
        /** A picture with something at every scale: a gradient, shapes, a word, and fine lines in one corner. */
        const scene = (w: number, h: number, word: string, alpha = false) => {
            const c = new OffscreenCanvas(w, h);
            const x = c.getContext('2d')!;
            if (!alpha) {
                const g = x.createLinearGradient(0, 0, w, h);
                g.addColorStop(0, '#fdf6e3'); g.addColorStop(1, '#9ecae1');
                x.fillStyle = g; x.fillRect(0, 0, w, h);
            }
            const u = Math.min(w, h);
            x.fillStyle = '#d95f02'; x.beginPath(); x.arc(w * 0.3, h * 0.4, u * 0.22, 0, Math.PI * 2); x.fill();
            x.fillStyle = 'rgba(27, 158, 119, 0.85)'; x.fillRect(w * 0.55, h * 0.2, u * 0.35, u * 0.35);
            x.strokeStyle = '#222'; x.lineWidth = Math.max(2, u * 0.012);
            for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(w * 0.05, h * (0.75 + i * 0.03)); x.lineTo(w * 0.45, h * (0.72 + i * 0.03)); x.stroke(); }
            x.fillStyle = '#111'; x.font = `bold ${Math.round(u * 0.16)}px sans-serif`; x.fillText(word, w * 0.5, h * 0.88);
            return c;
        };
        const out: { name: string; mime: string; b64: string }[] = [];
        out.push({ name: 'wide.png', mime: 'image/png', b64: b64(await encode(scene(1800, 450, 'wide'), 'image/png')) });
        out.push({ name: 'tall.png', mime: 'image/png', b64: b64(await encode(scene(450, 1800, 'tall'), 'image/png')) });
        // Fine detail that a video can still show: lines and rings 16 px apart, which a 720p frame draws about 5 px
        // apart (detail finer than a frame's pixels cannot be shown, and a reference that kept it would only alias).
        const fine = scene(1600, 1600, 'fine');
        const fx = fine.getContext('2d')!;
        fx.strokeStyle = '#000'; fx.lineWidth = 4;
        for (let i = 8; i < 1600; i += 16) { fx.beginPath(); fx.moveTo(i, 0); fx.lineTo(i, 300); fx.stroke(); }
        for (let r = 40; r < 320; r += 16) { fx.beginPath(); fx.arc(1200, 1200, r, 0, Math.PI * 2); fx.stroke(); }
        out.push({ name: 'fine.png', mime: 'image/png', b64: b64(await encode(fine, 'image/png')) });
        out.push({ name: 'transparent.png', mime: 'image/png', b64: b64(await encode(scene(1200, 1200, 'clear', true), 'image/png')) });
        // A JPEG stored landscape (1500 x 1000) whose EXIF orientation (6) says to show it turned a quarter clockwise.
        const stored = scene(1500, 1000, 'turn');
        const sx = stored.getContext('2d')!;
        sx.fillStyle = '#c00'; sx.fillRect(0, 0, 220, 140);   // the stored top left: the shown top right
        const jpeg = await encode(stored, 'image/jpeg', 0.95);
        const exif = new Uint8Array([
            0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,         // APP1, length 34, "Exif\0\0"
            0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,                     // TIFF, little-endian, IFD at 8
            0x01, 0x00, 0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, // 1 entry: Orientation = 6
            0x00, 0x00, 0x00, 0x00,                                             // no next IFD
        ]);
        const turned = new Uint8Array(jpeg.length + exif.length);
        turned.set(jpeg.subarray(0, 2)); turned.set(exif, 2); turned.set(jpeg.subarray(2), 2 + exif.length);
        out.push({ name: 'turned.jpg', mime: 'image/jpeg', b64: b64(turned) });
        out.push({ name: 'photo.jpg', mime: 'image/jpeg', b64: b64(await encode(scene(6000, 4000, 'photo'), 'image/jpeg', 0.9)) });
        return out;
    });
}

/** Give tile `tile` a picture with Upload Image (its tile chosen a quarter of the way in, clear of the toggle over its middle). */
async function uploadPicture(page: Page, tile: number, picture: Made): Promise<void> {
    const upload = page.locator('#btn-upload-symbol');
    if (!(await upload.isVisible())) {
        await page.locator('#define-symbols-view summary').filter({ hasText: 'Add your own image as a tile' }).click();
    }
    const t = (await hook(page, 'getPages'))[0].tiles[tile];
    await defineClick(page, t.x + t.width / 4, t.y + t.height / 4);
    const chooser = page.waitForEvent('filechooser');
    await upload.click();
    await (await chooser).setFiles({ name: picture.name, mimeType: picture.mime, buffer: Buffer.from(picture.b64, 'base64') });
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles[tile].custom).toBe(true);
}

/**
 * Compare what a frame draws of a picture with the picture scaled by the image decoder at high quality. Both are taken
 * on whole pixels, where the picture sits in the tile as drawn (fitted, centred, never stretched), or a pixel from there,
 * at the whole size drawn or a pixel either side (whichever matches best), so neither is resampled to be compared; where
 * the picture is opaque and two pixels in from its edges.
 *   - mae and ssim: of the two at half size (2 x 2 averages), which forgives where each puts an edge on a fraction of a
 *     pixel (the app copies a picture made at the size drawn on whole pixels, half a pixel off at most);
 *   - sharpness: the variance of the Laplacian of what is drawn over that of the reference, at full size: a picture
 *     drawn soft (enlarged on the way, or made smaller twice) comes out well under 1, one made smaller without
 *     smoothing (its thin lines broken up) well over it.
 * Also a strip for the contact sheet: drawn, then the reference.
 */
function compare(page: Page, frame: string, draw: PictureDraw, picture: Made): Promise<Match> {
    return page.evaluate(async ({ frame, draw, picture }) => {
        const bytes = Uint8Array.from(atob(picture.b64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: picture.mime });
        const shown = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        const scale = Math.min(draw.drawn[0] / shown.width, draw.drawn[1] / shown.height);
        const fw = shown.width * scale, fh = shown.height * scale;
        const x0 = Math.round(draw.at[0] + (draw.drawn[0] - fw) / 2), y0 = Math.round(draw.at[1] + (draw.drawn[1] - fh) / 2);
        const im = new Image();
        im.src = frame;
        await im.decode();
        // The app puts its picture on whole pixels twice (the tile, then the picture in it), so it may be a pixel larger
        // or smaller than the size drawn rounded, and sit a pixel from where the reference is put: of the whole sizes
        // either side of the size drawn, and the nine places a pixel apart, the one that matches best.
        const sizes = (v: number) => [...new Set([Math.round(v), Math.floor(v), Math.ceil(v)])].filter((n) => n > 0);
        let w = 0, h = 0, a = new Uint8ClampedArray(0), b = new Uint8ClampedArray(0), best = Infinity;
        for (const tw of sizes(fw)) {
            for (const th of sizes(fh)) {
                const ref = await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' });
                const rc = new OffscreenCanvas(tw, th);
                rc.getContext('2d')!.drawImage(ref, 0, 0);
                const rd = rc.getContext('2d')!.getImageData(0, 0, tw, th).data;
                const gc = new OffscreenCanvas(tw, th);
                const gx = gc.getContext('2d')!;
                for (const oy of [0, -1, 1]) {
                    for (const ox of [0, -1, 1]) {
                        gx.clearRect(0, 0, tw, th);
                        gx.drawImage(im, x0 + ox, y0 + oy, tw, th, 0, 0, tw, th);
                        const d = gx.getImageData(0, 0, tw, th).data;
                        let diff = 0, n = 0;
                        for (let i = 0; i < d.length; i += 16) if (rd[i + 3] === 255) { diff += Math.abs(d[i] - rd[i]) + Math.abs(d[i + 1] - rd[i + 1]) + Math.abs(d[i + 2] - rd[i + 2]); n++; }
                        if (n && diff / n < best) { best = diff / n; w = tw; h = th; a = d; b = rd; }
                    }
                }
            }
        }
        const got = new OffscreenCanvas(w, h);
        got.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(a), w, h), 0, 0);
        const want = new OffscreenCanvas(w, h);
        want.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(b), w, h), 0, 0);
        const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const use = (x: number, y: number) => x >= 2 && y >= 2 && x < w - 2 && y < h - 2 && b[(y * w + x) * 4 + 3] === 255;
        // Sharpness, at full size.
        const lap = (d: Uint8ClampedArray) => {
            let sum = 0, sq = 0, n = 0;
            for (let y = 3; y < h - 3; y++) {
                for (let x = 3; x < w - 3; x++) {
                    if (!use(x, y) || !use(x - 1, y) || !use(x + 1, y) || !use(x, y - 1) || !use(x, y + 1)) continue;
                    const i = (y * w + x) * 4;
                    const v = 4 * luma(d, i) - luma(d, i - 4) - luma(d, i + 4) - luma(d, i - w * 4) - luma(d, i + w * 4);
                    sum += v; sq += v * v; n++;
                }
            }
            return n ? sq / n - (sum / n) ** 2 : 0;
        };
        // At half size: each 2 x 2 block whose four pixels are all used.
        const hw = Math.floor(w / 2), hh = Math.floor(h / 2);
        const half = (d: Uint8ClampedArray) => {
            const out = new Float64Array(hw * hh * 3).fill(NaN);
            for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
                const xs = [2 * x, 2 * x + 1], ys = [2 * y, 2 * y + 1];
                if (!ys.every((yy) => xs.every((xx) => use(xx, yy)))) continue;
                for (let c = 0; c < 3; c++) {
                    let v = 0;
                    for (const yy of ys) for (const xx of xs) v += d[(yy * w + xx) * 4 + c];
                    out[(y * hw + x) * 3 + c] = v / 4;
                }
            }
            return out;
        };
        const ha = half(a), hb = half(b);
        let sum = 0, n = 0;
        for (let i = 0; i < ha.length; i++) if (!Number.isNaN(ha[i])) { sum += Math.abs(ha[i] - hb[i]); n++; }
        const lumaHalf = (d: Float64Array, p: number) => 0.299 * d[p * 3] + 0.587 * d[p * 3 + 1] + 0.114 * d[p * 3 + 2];
        const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2;
        let ssim = 0, windows = 0;
        for (let y = 0; y + 8 <= hh; y += 4) {
            for (let x = 0; x + 8 <= hw; x += 4) {
                const la: number[] = [], lb: number[] = [];
                let ok = true;
                for (let j = 0; j < 8 && ok; j++) for (let k = 0; k < 8; k++) {
                    const p = (y + j) * hw + x + k;
                    if (Number.isNaN(ha[p * 3])) { ok = false; break; }
                    la.push(lumaHalf(ha, p)); lb.push(lumaHalf(hb, p));
                }
                if (!ok) continue;
                const ma = la.reduce((s, v) => s + v, 0) / 64, mb = lb.reduce((s, v) => s + v, 0) / 64;
                let va = 0, vb = 0, cov = 0;
                for (let q = 0; q < 64; q++) { va += (la[q] - ma) ** 2; vb += (lb[q] - mb) ** 2; cov += (la[q] - ma) * (lb[q] - mb); }
                va /= 63; vb /= 63; cov /= 63;
                ssim += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
                windows++;
            }
        }
        // The contact sheet's strip: drawn and reference side by side, at most 240 px tall.
        const k = Math.min(1, 240 / h);
        const strip = new OffscreenCanvas(Math.round((w * 2 + 8) * k), Math.round(h * k));
        const sx = strip.getContext('2d')!;
        sx.fillStyle = '#fff'; sx.fillRect(0, 0, strip.width, strip.height);
        sx.drawImage(got, 0, 0, w * k, h * k);
        sx.drawImage(want, (w + 8) * k, 0, w * k, h * k);
        const sb = new Uint8Array(await (await strip.convertToBlob({ type: 'image/png' })).arrayBuffer());
        let s = '';
        for (let i = 0; i < sb.length; i += 0x8000) s += String.fromCharCode(...sb.subarray(i, i + 0x8000));
        const sharpRef = lap(b);
        return {
            mae: sum / Math.max(1, n), ssim: ssim / Math.max(1, windows), pixels: n / 3,
            sharpness: sharpRef > 1e-6 ? lap(a) / sharpRef : 1, drawnFrom: draw.from, sheet: btoa(s),
        };
    }, { frame, draw, picture });
}

/** The strips laid out one under the other, as a PNG. */
function contactSheet(page: Page, strips: { label: string; b64: string }[]): Promise<Buffer> {
    return page.evaluate(async (strips) => {
        const images = await Promise.all(strips.map(async (s) => createImageBitmap(new Blob([Uint8Array.from(atob(s.b64), (c) => c.charCodeAt(0))], { type: 'image/png' }))));
        const width = Math.max(...images.map((i) => i.width)) + 20, height = images.reduce((n, i) => n + i.height + 30, 10);
        const c = new OffscreenCanvas(width, height);
        const x = c.getContext('2d')!;
        x.fillStyle = '#fff'; x.fillRect(0, 0, width, height);
        x.fillStyle = '#000'; x.font = '14px sans-serif';
        let y = 10;
        images.forEach((im, i) => { x.fillText(strips[i].label, 10, y + 14); x.drawImage(im, 10, y + 20); y += im.height + 30; });
        const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(s);
    }, strips).then((b64) => Buffer.from(b64, 'base64'));
}

const sha256 = (b: Buffer | Uint8Array) => crypto.createHash('sha256').update(b).digest('hex');

test.describe('sharper drawing of a tile\'s own picture (slice B2) @pictures-sharp', () => {
    test('B2.8 and B2.9: six pictures drawn at 720p and 1080p match the pictures themselves, and stay the files they were', async ({ page }) => {
        test.setTimeout(420_000);
        await freshProject(page);
        const pictures = await makePictures(page);
        for (const [i, p] of pictures.entries()) await uploadPicture(page, i, p);
        await openOrder(page);
        await tapTiles(page, [0, 1, 2, 3, 4, 5]);
        await finishOrder(page);
        await recordTaps(page, [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5]);
        await toResult(page);
        await setMode(page, 'spotlight');
        const steps = await hook(page, 'getTimings');

        const results: string[] = [];
        const strips: { label: string; b64: string }[] = [];
        const problems: string[] = [];
        for (const height of [720, 1080]) {
            for (const [i, p] of pictures.entries()) {
                const t = Math.round(((steps[i].start + steps[i].end) / 2) * 30) / 30;
                await hook(page, 'logTileDraws', true);
                const frame = await hook(page, 'frameAtSize', t, height);
                const draw = (await hook(page, 'logTileDraws', false)).find((d) => d.frame[1] === height && d.tile === i);
                expect(draw, `${p.name} at ${height}p is drawn`).toBeTruthy();
                const m = await compare(page, frame, draw!, p);
                const label = `${p.name} at ${height}p: drawn from ${m.drawnFrom}, mean difference ${m.mae.toFixed(2)}, SSIM ${m.ssim.toFixed(4)}, sharpness ${m.sharpness.toFixed(2)}`;
                results.push(label);
                strips.push({ label, b64: m.sheet });
                if (m.pixels < 2_500) problems.push(`${label}: only ${m.pixels} opaque half-size pixels compared`);
                if (m.sharpness < MIN_SHARPNESS) problems.push(`${label}: softer than the reference`);
                if (m.sharpness > MAX_SHARPNESS) problems.push(`${label}: harsher than the reference (its lines broken up)`);
                if (m.mae > MAX_MAE) problems.push(`${label}: mean difference over ${MAX_MAE}`);
                if (m.ssim < MIN_SSIM) problems.push(`${label}: SSIM under ${MIN_SSIM}`);
                // Each has more detail than the frame shows: each is drawn from a picture made from its original.
                if (m.drawnFrom !== 'picture') problems.push(`${label}: not drawn from its original`);
            }
        }
        test.info().annotations.push({ type: 'matches', description: results.join('\n') });
        // Kept with the test's results (test-results/), for a person to look at whether or not it passes.
        const sheetPath = test.info().outputPath('contact-sheet.png');
        fs.writeFileSync(sheetPath, await contactSheet(page, strips));
        await test.info().attach('contact sheet (drawn, then the reference)', { path: sheetPath, contentType: 'image/png' });
        expect(problems).toEqual([]);

        // B2.9: each tile still holds the very file it was given, and the frames' pictures are let go.
        const kept = await page.evaluate(async () => {
            const pages = (window as any).__seesongTest.getTilePictures();
            const out: string[] = [];
            for (const src of pages[0].slice(0, 6)) {
                const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
                const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
                out.push([...digest].map((b) => b.toString(16).padStart(2, '0')).join(''));
            }
            return out;
        });
        expect(kept, 'each tile holds its file, byte for byte').toEqual(pictures.map((p) => sha256(Buffer.from(p.b64, 'base64'))));
        const after = await hook(page, 'getSharpPictures');
        expect(after.held, 'nothing held once the frames are drawn').toEqual([]);
        expect(after.bytes, 'within the budget').toBeLessThanOrEqual(after.budget);
    });
});
