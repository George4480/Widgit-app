// Shared steps for the upload, video-import and Define characterisation suites
// (rows 1-5). Everything goes through the real UI and reads state through the
// test hook only.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { expect, type Dialog, type Locator, type Page } from '@playwright/test';
import { captureDownload, hook, openApp, type Downloaded } from '../support/app';
import { boardFiles, createProject, defineCanvasReady, fixtureFile, uploadFiles } from '../support/fixtures';
import { buildProject, loadSpec, type ProjectSpec } from '../support/project';
import { revealSettings } from '../support/settings';

/** An in-memory file for a file chooser. */
export interface Payload { name: string; mimeType: string; buffer: Buffer }

/** A generated fixture's bytes under another name, e.g. 'Song (Backing).wav'. */
export function renamed(rel: string, name: string, mimeType = 'audio/wav'): Payload {
    return { name, mimeType, buffer: fs.readFileSync(fixtureFile(rel)) };
}

const MIME: Record<string, string> = {
    '.pdf': 'application/pdf', '.png': 'image/png', '.wav': 'audio/wav', '.webm': 'video/webm',
};

/** A file on disk as an in-memory file, with the MIME type a browser gives its extension. */
export function payload(file: string): Payload {
    const ext = path.extname(file).toLowerCase();
    if (!MIME[ext]) throw new Error(`no MIME type for ${file}`);
    return { name: path.basename(file), mimeType: MIME[ext], buffer: fs.readFileSync(file) };
}

/** Choose files (paths or in-memory files) with the upload view's Browse button. */
export async function chooseFiles(page: Page, files: (string | Payload)[]): Promise<void> {
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#upload-view .browse-btn').click();
    // Playwright takes either paths or buffers in one call, so paths are read here.
    await (await chooser).setFiles(files.map((f) => (typeof f === 'string' ? payload(f) : f)));
}

/**
 * Wait until the Define view is open, its canvas is sized for the current page
 * (switchView sizes it 50 ms after opening; defineCanvasReady) and its 0.3 s
 * entry animation is over, so canvas boxes read now stay put. The view's
 * animations include its buttons' CSS transitions. One that is cancelled while
 * this waits (a transition replaced by the next, or the entry animation
 * restarted by showing the view again) rejects its `finished`, so a cancelled
 * animation counts as over, and any that has started since is waited for too.
 */
export async function defineReady(page: Page): Promise<void> {
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('define-symbols-view');
    await defineCanvasReady(page);
    await page.locator('#define-symbols-view').evaluate(async (el) => {
        for (;;) {
            const live = el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running');
            if (!live.length) return;
            await Promise.all(live.map((a) => a.finished.catch(() => undefined)));
        }
    });
}

/** Press Next: Set Order and wait until the Order canvas has been fitted to its container. */
export async function openOrder(page: Page): Promise<void> {
    await page.locator('#btn-goto-order').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('order-view');
    await page.waitForFunction(() => {
        const c = document.getElementById('order-canvas') as HTMLCanvasElement;
        const box = document.getElementById('order-canvas-container')!;
        return box.clientWidth > 0 && Math.abs(c.width - box.clientWidth) <= 1;
    });
}

/**
 * Upload a board and a song, press Start Project, and wait for the Define view. `sheet` is the answer to give where
 * the board is a PDF that keeps artwork outside its pages, and Start asks which to use (KD55).
 */
export async function startKaraoke(page: Page, opts: {
    board?: string | (string | Payload)[]; audio?: string; title?: string; sheet?: 'page' | 'whole';
} = {}): Promise<void> {
    await openApp(page);
    if (opts.title !== undefined) await page.locator('#input-song-title').fill(opts.title);
    const board = typeof opts.board === 'object' ? opts.board : boardFiles(opts.board ?? 'a4p-4x4');
    await chooseFiles(page, [...board, fixtureFile(opts.audio ?? 'audio/song8-full-44k.wav')]);
    await createProject(page, opts.sheet);
    await defineReady(page);
}

/** Press Create Symbol Board from a fresh page load and wait for the Define view. */
export async function startBoard(page: Page, title?: string): Promise<void> {
    await openApp(page);
    if (title !== undefined) await page.locator('#input-song-title').fill(title);
    await page.locator('#btn-create-board').click();
    await defineReady(page);
}

/** The page shown on the Define canvas. */
export async function shownPage(page: Page) {
    const { page: index } = await hook(page, 'getView');
    return (await hook(page, 'getPages'))[index];
}

/** A point in page pixels as a position on the Define canvas (for locator clicks). */
export async function canvasPosition(page: Page, p: { x: number; y: number }) {
    const pg = await shownPage(page);
    const box = (await page.locator('#define-canvas').boundingBox())!;
    return { x: (p.x * box.width) / pg.width, y: (p.y * box.height) / pg.height };
}

/** Centre of a tile on the shown page, in page pixels. */
export async function tileCentre(page: Page, index: number) {
    const t = (await shownPage(page)).tiles[index];
    if (!t) throw new Error(`no tile ${index}`);
    return { x: t.x + t.width / 2, y: t.y + t.height / 2 };
}

/** Click a point of the Define canvas given in page pixels. */
export async function clickCanvas(page: Page, p: { x: number; y: number }, modifiers?: ('Shift')[]) {
    await page.locator('#define-canvas').click({ position: await canvasPosition(page, p), modifiers });
}

/** Click the centre of a tile (Shift for a toggle). */
export async function clickTile(page: Page, index: number, modifiers?: ('Shift')[]) {
    await clickCanvas(page, await tileCentre(page, index), modifiers);
}

/** How a client-pixel move becomes a page-pixel move (getPointerPos, then / defineScale). */
export async function pagePerClientPx(page: Page): Promise<{ x: number; y: number }> {
    const { defineScale } = await hook(page, 'getUi');
    const r = await page.locator('#define-canvas').evaluate((c: HTMLCanvasElement) => {
        const b = c.getBoundingClientRect();
        return { x: c.width / b.width, y: c.height / b.height };
    });
    return { x: r.x / defineScale, y: r.y / defineScale };
}

/**
 * Press at one page point of the Define canvas and release at another with the
 * real mouse, in whole client pixels. Returns the client-pixel distance moved.
 * Both points must be on screen together (the canvas only hears moves over itself).
 */
export async function dragCanvas(page: Page, from: { x: number; y: number }, to: { x: number; y: number },
    opts: { shift?: boolean; beforeRelease?: () => Promise<void> } = {}): Promise<{ dx: number; dy: number }> {
    const canvas = page.locator('#define-canvas');
    await canvas.hover({ position: await canvasPosition(page, from) });   // scrolls it into view
    const pg = await shownPage(page);
    const box = (await canvas.boundingBox())!;
    const at = (p: { x: number; y: number }) => ({
        x: Math.round(box.x + (p.x * box.width) / pg.width), y: Math.round(box.y + (p.y * box.height) / pg.height),
    });
    const a = at(from), b = at(to);
    const view = page.viewportSize()!;
    const cont = (await page.locator('#define-canvas-container').boundingBox())!;
    for (const q of [a, b]) {
        const inside = q.x > cont.x && q.x < cont.x + cont.width && q.y > Math.max(cont.y, 0)
            && q.y < Math.min(cont.y + cont.height, view.height);
        if (!inside) throw new Error(`drag point ${q.x},${q.y} is not visible on the Define canvas`);
    }
    if (opts.shift) await page.keyboard.down('Shift');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    if (opts.beforeRelease) await opts.beforeRelease();
    await page.mouse.up();
    if (opts.shift) await page.keyboard.up('Shift');
    return { dx: b.x - a.x, dy: b.y - a.y };
}

/**
 * Run an action that makes the app show a native dialog; accept it and return
 * its type and message. The dialog is accepted inside the listener, so an action
 * that waits on it can't stall. Waits up to `timeout` ms for the dialog (the
 * default allows for a video import), then checks that only one appeared.
 */
export async function acceptDialog(page: Page, action: () => Promise<unknown>, timeout = 60_000): Promise<{ type: string; message: string }> {
    const seen: { type: string; message: string }[] = [];
    const listener = (d: Dialog) => {
        seen.push({ type: d.type(), message: d.message() });
        void d.accept();
    };
    page.on('dialog', listener);
    try {
        await action();
        await expect.poll(() => seen.length, { timeout }).toBeGreaterThan(0);
    } finally {
        page.off('dialog', listener);
    }
    expect(seen, 'one dialog').toHaveLength(1);
    return seen[0];
}

/** The newest undo snapshot, parsed (null when there is none). */
export function undoTop(page: Page): Promise<any> {
    return page.evaluate(() => (window as any).__seesongTest.undo.top());
}

/** Text of the Define view's delete button, which carries the selection count. */
export function deleteButton(page: Page) {
    return page.locator('#btn-delete-symbol');
}

/**
 * Colours of the Define canvas inside one tile of the page on show: a 6 x 6
 * grid of points across the middle half of the tile, as flat RGB values. With
 * `shape` (a picture's width divided by its height), the points are taken across
 * the middle half of where a picture of that shape is drawn in the tile: fitted
 * in it and centred (slice B2, KD52), not stretched to it.
 */
export async function defineTileColours(page: Page, tile: number, shape?: number): Promise<number[]> {
    const pg = await shownPage(page);
    const box = pg.tiles[tile];
    if (!box) throw new Error(`no tile ${tile}`);
    let t = box;
    if (shape) {
        const width = Math.min(box.width, box.height * shape), height = width / shape;
        t = { ...box, x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
    }
    return page.locator('#define-canvas').evaluate((c: HTMLCanvasElement, a) => {
        const k = c.width / a.pageWidth;
        const g = c.getContext('2d')!;
        const out: number[] = [];
        for (let j = 0; j < 6; j++) {
            for (let i = 0; i < 6; i++) {
                const x = Math.round((a.x + a.w * (0.25 + (0.5 * i) / 5)) * k);
                const y = Math.round((a.y + a.h * (0.25 + (0.5 * j) / 5)) * k);
                const d = g.getImageData(x, y, 1, 1).data;
                out.push(d[0], d[1], d[2]);
            }
        }
        return out;
    }, { pageWidth: pg.width, x: t.x, y: t.y, w: t.width, h: t.height });
}

/** Mean absolute difference between two equally long lists of colour values. */
export function meanDifference(a: number[], b: number[]): number {
    expect(a.length).toBe(b.length);
    return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
}

/** An RGB PNG drawn pixel by pixel in Node (stored rows, zlib-compressed). */
export function makePng(w: number, h: number, paint: (x: number, y: number) => [number, number, number]): Buffer {
    const row = w * 3 + 1;
    const raw = Buffer.alloc(row * h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [r, g, b] = paint(x, y);
            raw.set([r, g, b], y * row + 1 + x * 3);
        }
    }
    const chunk = (type: string, data: Buffer) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(zlib.crc32(body) >>> 0);
        return Buffer.concat([len, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;   // bit depth
    ihdr[9] = 2;   // RGB
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
    ]);
}

/**
 * A 900 x 900 white page with three rows of three filled grey tiles: dark,
 * mid (RGB distance about 52 from white) and pale (about 38). The detector's
 * colour tolerance is 95 - 65 * (sensitivity - 150) / 100, so the mid row
 * counts from sensitivity 218 and the pale row from 238.
 */
export function gradedBoard(): Payload {
    const greys = [60, 225, 233];
    const buffer = makePng(900, 900, (x, y) => {
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                const x0 = 90 + c * 260, y0 = 90 + r * 260;
                if (x >= x0 && x < x0 + 200 && y >= y0 && y < y0 + 200) return [greys[r], greys[r], greys[r]];
            }
        }
        return [255, 255, 255];
    });
    return { name: 'graded.png', mimeType: 'image/png', buffer };
}

/** How far below white (per channel) each tile of faintBoard is, left to right. */
export const FAINT_LEVELS = [200, 120, 90, 64, 50, 40, 30, 200];

/**
 * A 1200 x 900 white page with one row of eight 110 px grey tiles that fade
 * from dark (tile 1) to faintest (tile 7), then one dark tile (tile 8)
 * (FAINT_LEVELS). Define finds all eight at its default sensitivity.
 * Video-frame detection counts a pixel as ink when it sits more than a margin
 * from the background (frameInkMask), so which of these tiles it finds depends
 * on that margin.
 */
export function faintBoard(): Payload {
    const buffer = makePng(1200, 900, (x, y) => {
        if (y >= 300 && y < 410) {
            for (let i = 0; i < FAINT_LEVELS.length; i++) {
                const x0 = 55 + i * 140;
                if (x >= x0 && x < x0 + 110) return [255 - FAINT_LEVELS[i], 255 - FAINT_LEVELS[i], 255 - FAINT_LEVELS[i]];
            }
        }
        return [255, 255, 255];
    });
    return { name: 'faint.png', mimeType: 'image/png', buffer };
}

// ---- Sheet-mode videos made by the app itself (row 3) -----------------------

/**
 * Projects whose sheet-mode ("Follow the sheet") export is imported back.
 * micro: the reference project (4 steps over 8 s).
 * eight: the same board and song with 8 steps over both top rows, so the
 * highlight moves often enough for the capture to count as a full board.
 * (faint, built by buildFaintProject: faintBoard with one step.)
 */
export const VIDEO_SPECS: Record<'micro' | 'eight', () => ProjectSpec> = {
    micro: () => loadSpec('micro'),
    eight: () => ({
        ...loadSpec('micro'),
        name: 'eight', title: 'Eight', order: ['1:1-8'],
        taps: [0.5, 1.3, 2.1, 2.9, 3.7, 4.5, 5.3, 6.1, 6.9],
        stages: { enabled: false, count: 3, modes: ['symbol', 'word', 'blank'] },
    }),
};

/** Click the centre of a tile on the Order canvas, which shows the whole page. */
async function clickOrderTile(page: Page, index: number): Promise<void> {
    const pg = (await hook(page, 'getPages'))[(await hook(page, 'getView')).page];
    const t = pg.tiles[index];
    const box = (await page.locator('#order-canvas').boundingBox())!;
    const k = box.width / pg.width;
    await page.locator('#order-canvas').click({ position: { x: (t.x + t.width / 2) * k, y: (t.y + t.height / 2) * k } });
}

/**
 * Tap timings for the steps in the order, at exact times (as buildProject does):
 * the first press starts the song; before each later press the song is paused
 * and its clock set so that the stored time (clock - 0.15 s) is the target.
 */
async function recordTaps(page: Page, targets: number[]): Promise<void> {
    const button = page.locator('#record-tap-button');
    await button.click();
    // Let play() settle before pausing, or its promise rejects (AbortError).
    await page.waitForFunction(() => {
        const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
        return !a.paused && a.readyState >= 3 && a.currentTime > 0;
    });
    for (const t of targets) {
        await page.evaluate((clock) => {
            const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
            a.pause();
            a.currentTime = clock;
        }, t + 0.15);
        await button.click();
    }
    expect(await hook(page, 'getTimings')).toHaveLength(targets.length - 1);
}

/**
 * The faint board with song8 and one step (its first tile, 0.5-1 s), built
 * through the UI from a fresh page load; ends on the Result view.
 */
async function buildFaintProject(page: Page): Promise<void> {
    await openApp(page);
    await page.locator('#input-song-title').fill('Faint');
    await chooseFiles(page, [faintBoard(), fixtureFile('audio/song8-full-44k.wav')]);
    await createProject(page);
    await defineReady(page);
    expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(FAINT_LEVELS.length);
    await openOrder(page);
    await clickOrderTile(page, 0);
    await expect.poll(async () => (await hook(page, 'getOrder')).steps).toEqual([{ page: 0, sym: 0 }]);
    await page.locator('#btn-finish-order').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
    await recordTaps(page, [0.5, 1]);
    await page.locator('#btn-finish-sync').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
    await hook(page, 'imagesReady');
    await revealSettings(page);   // the view starts with its settings shut; the mode buttons are in the first group
}

const videoCache = new Map<string, Promise<Downloaded>>();

/**
 * The full-mix video of a project in sheet mode, exported through the Result
 * view's Full Video button. Made once per worker; later calls reuse the file.
 * The export path is pinned to WebCodecs through the test hook: the real-time
 * path depends on machine load and makes a different file every time.
 */
export function sheetVideo(page: Page, which: 'micro' | 'eight' | 'faint'): Promise<Downloaded> {
    let made = videoCache.get(which);
    if (!made) {
        made = (async () => {
            if (which === 'faint') await buildFaintProject(page);
            else await buildProject(page, VIDEO_SPECS[which]());
            await page.locator('.seg-group[data-style="displayMode"] button[data-value="1"]').click();
            expect((await hook(page, 'getStyle')).presentationMode).toBe('sheet');
            await hook(page, 'forceExportPath', 'fast');
            return captureDownload(page, () => page.locator('#download-full-mix').click(), 60_000);
        })();
        made.catch(() => videoCache.delete(which));
        videoCache.set(which, made);
    }
    return made;
}

/** Import a video with the upload view's Import button and wait for a picker to open. */
export async function importVideo(page: Page, video: Downloaded): Promise<'fullpage' | 'manual'> {
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-import-video').click();
    await (await chooser).setFiles({ name: video.name, mimeType: 'video/webm', buffer: video.buffer });
    const fullpage = page.locator('#fullpage-picker-overlay');
    const manual = page.locator('#video-picker-overlay');
    await expect(fullpage.or(manual).filter({ visible: true })).toHaveCount(1, { timeout: 60_000 });
    await expect(page.locator('#video-processing-overlay')).toBeHidden();
    return (await fullpage.isVisible()) ? 'fullpage' : 'manual';
}

/**
 * Import a video in a fresh page load and open the manual picker on it. A
 * capture of 6 frames or more that looks like a whole board opens the full-board
 * picker first; its "No, let me pick tiles myself" leads to the same manual
 * picker. Returns the route the import took and the number of frames captured.
 */
export async function openManualPicker(page: Page, video: Downloaded): Promise<{ route: 'fullpage' | 'manual'; frames: number }> {
    await openApp(page);
    const route = await importVideo(page, video);
    if (route === 'fullpage') await page.locator('#btn-fullpage-manual').click();
    await expect(page.locator('#video-picker-overlay')).toBeVisible();
    const frames = await page.locator('#video-frame-grid img').count();
    // The caption is written once the editor's frame has loaded and been searched for tiles.
    await expect(page.locator('#crop-frame-label')).toHaveText(new RegExp(`^Frame \\d+ of ${frames} · `));
    await page.locator('#video-crop-stage').scrollIntoViewIfNeeded();
    return { route, frames };
}

/** The crop box as [left, top, width, height] in CSS pixels over the shown frame. */
export function cropBox(page: Page): Promise<number[]> {
    return page.locator('#video-crop-box')
        .evaluate((b: HTMLElement) => [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight]);
}

/** The tile outlines drawn over the editor's frame, as [left, top, width, height]. */
export function outlineRects(page: Page): Promise<number[][]> {
    return page.locator('#crop-detected .detected-tile').evaluateAll((els) => els.map((e) => {
        const s = (e as HTMLElement).style;
        return [s.left, s.top, s.width, s.height].map((v) => parseFloat(v));
    }));
}

/** Whether each frame in the picker's grid is ticked. */
export function ticked(page: Page): Promise<boolean[]> {
    return page.locator('#video-frame-grid input[type="checkbox"]')
        .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).checked));
}

/** Each grid frame's time, as captioned ('2.7s'). */
export async function frameTimes(page: Page): Promise<string[]> {
    return (await page.locator('#video-frame-grid .vframe-time').allTextContents()).map((t) => t.split(' · ')[0]);
}

/** Natural sizes of the frame grid's pictures, once they have loaded. */
export async function gridSizes(page: Page): Promise<number[][]> {
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('#video-frame-grid img')]
        .every((i) => i.complete && i.naturalWidth > 0));
    return page.locator('#video-frame-grid img')
        .evaluateAll((els) => els.map((e) => [(e as HTMLImageElement).naturalWidth, (e as HTMLImageElement).naturalHeight]));
}

/** The centre of an element on screen, in whole pixels. */
export async function centreOf(loc: Locator): Promise<{ x: number; y: number }> {
    const b = (await loc.boundingBox())!;
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
}

/** Press at a point, move by whole pixels, release. */
export async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
    await page.mouse.up();
}

export { boardFiles, fixtureFile, uploadFiles };
