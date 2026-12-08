// The module harness: src/detect, src/scaffold and src/render on a page of their
// own. Browser tests call window.__harness through page.evaluate. Inputs arrive
// as base64 bytes from the test, and are prepared exactly as the app prepares
// them: PDF pages rendered by pdf.js at 2x and round-tripped through PNG
// (processPdf), image pages decoded as they are (processImageFile).
import * as pdfjsLib from 'pdfjs-dist';
// @ts-ignore: Vite's ?url import (the app imports the same worker)
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.js?url';
import { detectTiles, type DetectedBox } from '../../src/detect';
import { hasWebCodecs, pickVideoCodec } from '../../src/render';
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

/** Board pages as the app makes them. */
async function boardPages(files: { name: string; b64: string }[]): Promise<BoardPage[]> {
    const pages: BoardPage[] = [];
    for (const f of files) {
        if (f.name.endsWith('.pdf')) {
            const pdf = await pdfjsLib.getDocument({ data: bytes(f.b64), isEvalSupported: false }).promise;
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const viewport = page.getViewport({ scale: 2.0 });
                const canvas = document.createElement('canvas');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
                pages.push({ image: await decode(canvas.toDataURL('image/png')), width: canvas.width, height: canvas.height });
            }
            await pdf.destroy();
        } else {
            const url = URL.createObjectURL(new Blob([bytes(f.b64)], { type: 'image/png' }));
            const image = await decode(url);
            URL.revokeObjectURL(url);
            pages.push({ image, width: image.naturalWidth, height: image.naturalHeight });
        }
    }
    return pages;
}

const harness = {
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
