// Shared steps for the Result view and exports suites (rows 10 and 11) and their
// known defects. Everything goes through the real UI; app state is read through
// the test hook only.

import type { Locator, Page } from '@playwright/test';
import { expect } from '../support/test';
import { hook } from '../support/app';
import { revealSettings } from '../support/settings';
import { webmMuxingApp } from '../support/webm';

// ---- Result view controls -------------------------------------------------

/** One button of a segmented picker (.seg-group[data-style=key]). */
export const segButton = (page: Page, key: string, value: string | number): Locator =>
    page.locator(`.seg-group[data-style="${key}"] button[data-value="${value}"]`);

/** data-value of each presentation mode's button (PRESENTATION_MODES order). */
export const MODE_VALUES = {
    conveyor: 0, sheet: 1, spotlight: 2, phraseLine: 3, nowNext: 4, vertical: 5,
} as const;
export type PresentationMode = keyof typeof MODE_VALUES;

/** Pick a presentation mode with its button and wait for the style to follow. */
export async function setMode(page: Page, mode: PresentationMode): Promise<void> {
    await segButton(page, 'displayMode', MODE_VALUES[mode]).click();
    await expect.poll(async () => (await hook(page, 'getStyle')).presentationMode).toBe(mode);
}

/** Wait until the Result view has loaded every tile picture (setupResultView). */
export async function resultReady(page: Page): Promise<void> {
    await expect.poll(async () => {
        const p = await hook(page, 'getPreview');
        return (await hook(page, 'getView')).view === 'result-view' && p.tiles > 0 && p.loadedImages === p.tiles;
    }, { timeout: 30_000 }).toBe(true);
}

/**
 * Sync -> Result with "Next: Preview", once every tile picture has loaded, with the settings panel
 * and every drawer open so the controls inside them are in reach (see support/settings.ts). For the
 * panel as a person finds it, shut, use `toResultAsOpened`.
 */
export async function toResult(page: Page): Promise<void> {
    await toResultAsOpened(page);
    await revealSettings(page);
}

/** Sync -> Result as a person gets it: the settings panel and its drawers shut. */
export async function toResultAsOpened(page: Page): Promise<void> {
    await page.locator('#btn-finish-sync').click();
    await resultReady(page);
}

/** The preview frame at time t as the hook draws it at the preview size. */
export const frame = (page: Page, t: number): Promise<string> => hook(page, 'frameAtSize', t, 360);

/** The preview canvas as it is on screen now (a DOM read), as a PNG data URL. */
export const canvasNow = (page: Page): Promise<string> =>
    page.locator('#preview-canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL('image/png'));

/** The preview's clock: the Sync view's audio element. */
export async function previewAudio(page: Page): Promise<{ paused: boolean; time: number; duration: number }> {
    return page.evaluate(() => {
        const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
        return { paused: a.paused, time: a.currentTime, duration: a.duration };
    });
}

/** Wait until the preview's audio really plays, so a pause can't reject play(). */
export async function previewPlaying(page: Page): Promise<void> {
    await page.waitForFunction(() => {
        const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
        return !a.paused && a.readyState >= 3 && a.currentTime > 0;
    });
}

// ---- Measuring what a frame draws ------------------------------------------

/** A rounded rectangle the app filled or stroked (its roundRect helper), in canvas pixels. */
export interface DrawnRect {
    op: 'fill' | 'stroke';
    x: number; y: number; w: number; h: number;
    /** fillStyle for a fill, strokeStyle for a stroke, as the canvas reports it. */
    style: string;
    alpha: number;
    /** Line width in canvas pixels (strokes). */
    lineWidth: number;
}

/**
 * Draw one frame through the hook (frameAtSize at `height`) and record every
 * rounded rectangle drawn on the preview canvas while it is drawn. The app's
 * roundRect helper (index.tsx 3449) is beginPath, moveTo, four arcTo and
 * closePath; each fill() or stroke() of such a path is recorded as the bounding
 * box of the four arcTo corner points, mapped through the context's transform,
 * with the style and alpha in force. Only draws on #preview-canvas at the frame's
 * own width count, so the redraw that endHiResRender makes afterwards at 640 x
 * 360 does not. The prototypes are restored afterwards.
 */
export async function drawnRects(page: Page, t: number, height: number): Promise<{ png: string; rects: DrawnRect[] }> {
    return page.evaluate(async ({ t, height }) => {
        const P = CanvasRenderingContext2D.prototype as any;
        const orig = { beginPath: P.beginPath, moveTo: P.moveTo, arcTo: P.arcTo, fill: P.fill, stroke: P.stroke };
        const canvas = document.getElementById('preview-canvas') as HTMLCanvasElement;
        const width = height === 360 ? 640 : Math.round((height * 16) / 9);
        const ours = (ctx: CanvasRenderingContext2D) => ctx.canvas === canvas && canvas.width === width;
        const paths = new WeakMap<CanvasRenderingContext2D, { moves: number; pts: { x: number; y: number }[] }>();
        const rects: DrawnRect[] = [];
        const record = (ctx: CanvasRenderingContext2D, op: 'fill' | 'stroke', args: unknown[]) => {
            const p = paths.get(ctx);
            if (!ours(ctx) || !p || p.moves !== 1 || p.pts.length !== 4 || args[0] instanceof Path2D) return;
            const xs = p.pts.map((q) => q.x), ys = p.pts.map((q) => q.y);
            const m = ctx.getTransform();
            rects.push({
                op,
                x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys),
                style: String(op === 'fill' ? ctx.fillStyle : ctx.strokeStyle),
                alpha: ctx.globalAlpha,
                lineWidth: ctx.lineWidth * Math.hypot(m.a, m.b),
            });
        };
        P.beginPath = function (this: CanvasRenderingContext2D) {
            if (ours(this)) paths.set(this, { moves: 0, pts: [] });
            else paths.delete(this);
            return orig.beginPath.call(this);
        };
        P.moveTo = function (this: CanvasRenderingContext2D, x: number, y: number) {
            const p = paths.get(this);
            if (p) p.moves++;
            return orig.moveTo.call(this, x, y);
        };
        P.arcTo = function (this: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, r: number) {
            const p = paths.get(this);
            if (p) {
                const q = this.getTransform().transformPoint(new DOMPoint(x1, y1));
                p.pts.push({ x: q.x, y: q.y });
            }
            return orig.arcTo.call(this, x1, y1, x2, y2, r);
        };
        P.fill = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
            record(this, 'fill', args);
            return orig.fill.apply(this, args);
        };
        P.stroke = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
            record(this, 'stroke', args);
            return orig.stroke.apply(this, args);
        };
        try {
            const png: string = await (window as any).__seesongTest.frameAtSize(t, height);
            return { png, rects };
        } finally {
            Object.assign(P, orig);
        }
    }, { t, height });
}

/** The app's conveyor accent (CONVEYOR_ACCENT) and voice colours (VOICE_COLORS), as the canvas reports them. */
export const ACCENT = '#4f46e5';
export const VOICE_COLOURS = ['#4f46e5', '#ea4335', '#16a34a', '#d97706'];

/** The label pills drawn at the left of each round or canon row: fills at full alpha. */
export const pills = (rects: DrawnRect[]): DrawnRect[] => rects.filter((r) => r.op === 'fill' && r.alpha > 0.5);

/** '#rrggbb' as [r, g, b]. */
export const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A bounding box of matching pixels, x1 and y1 exclusive, and how many there are. */
export interface PixelBox { x0: number; y0: number; x1: number; y1: number; count: number }
export interface Region { x0: number; y0: number; x1: number; y1: number }

/**
 * For each query, the bounding box of the pixels of a PNG within `tolerance`
 * (largest channel difference) of a colour, inside a region (the whole image if
 * none); null when there are none. The PNG is decoded once.
 */
export async function colourBoxes(
    page: Page, png: string, queries: { colour: number[]; tolerance: number; region?: Region }[],
): Promise<(PixelBox | null)[]> {
    return page.evaluate(async ({ png, queries }) => {
        const im = new Image();
        im.src = png;
        await im.decode();
        const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
        const ctx = c.getContext('2d')!;
        ctx.drawImage(im, 0, 0);
        const all = ctx.getImageData(0, 0, c.width, c.height).data;
        return queries.map(({ colour, tolerance, region }) => {
            const r = region ?? { x0: 0, y0: 0, x1: c.width, y1: c.height };
            const x0 = Math.max(0, Math.floor(r.x0)), y0 = Math.max(0, Math.floor(r.y0));
            const x1 = Math.min(c.width, Math.ceil(r.x1)), y1 = Math.min(c.height, Math.ceil(r.y1));
            let box: { x0: number; y0: number; x1: number; y1: number; count: number } | null = null;
            for (let y = y0; y < y1; y++) {
                for (let x = x0; x < x1; x++) {
                    const i = (y * c.width + x) * 4;
                    if (Math.abs(all[i] - colour[0]) > tolerance || Math.abs(all[i + 1] - colour[1]) > tolerance
                        || Math.abs(all[i + 2] - colour[2]) > tolerance) continue;
                    if (!box) box = { x0: x, y0: y, x1: x + 1, y1: y + 1, count: 0 };
                    box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y);
                    box.x1 = Math.max(box.x1, x + 1); box.y1 = Math.max(box.y1, y + 1);
                    box.count++;
                }
            }
            return box;
        });
    }, { png, queries });
}

/** colourBoxes for one colour. */
export async function colourBox(
    page: Page, png: string, colour: number[], tolerance: number, region?: Region,
): Promise<PixelBox | null> {
    return (await colourBoxes(page, png, [{ colour, tolerance, region }]))[0];
}

/** The colour of one pixel of a PNG data URL. */
export async function pixelAt(page: Page, png: string, x: number, y: number): Promise<number[]> {
    return page.evaluate(async ({ png, x, y }) => {
        const im = new Image();
        im.src = png;
        await im.decode();
        const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
        const ctx = c.getContext('2d')!;
        ctx.drawImage(im, 0, 0);
        return [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
    }, { png, x, y });
}

/** The colours of several pixels of a PNG data URL, decoded once. */
export async function pixelsAt(page: Page, png: string, points: { x: number; y: number }[]): Promise<number[][]> {
    return page.evaluate(async ({ png, points }) => {
        const im = new Image();
        im.src = png;
        await im.decode();
        const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(im, 0, 0);
        return points.map(({ x, y }) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    }, { png, points });
}

/** The contrast of two colours ([r, g, b]) as WCAG 2 measures it. */
export function contrastOf(a: number[], b: number[]): number {
    const lum = (c: number[]) => {
        const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const [la, lb] = [lum(a), lum(b)];
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// ---- Exports ----------------------------------------------------------------

/** The overlay's percentage (#rendering-progress-text), or -1 before the first one. */
export async function renderPercent(page: Page): Promise<number> {
    const text = (await page.locator('#rendering-progress-text').textContent()) ?? '';
    return /^\d+%$/.test(text) ? parseInt(text, 10) : -1;
}

/** Wait until an export is under way: the overlay is up and its bar has passed `pct` %. */
export async function renderUnderWay(page: Page, pct = 5): Promise<void> {
    await expect(page.locator('#rendering-overlay')).toBeVisible();
    await expect.poll(() => renderPercent(page), { timeout: 30_000, intervals: [25, 50, 100] }).toBeGreaterThanOrEqual(pct);
}

/** Every file the page downloads from now on, in the order they arrive. */
export function collectDownloads(page: Page): { name: string; buffer: Buffer }[] {
    const files: { name: string; buffer: Buffer }[] = [];
    page.on('download', async (d) => {
        const path = await d.path();
        const fs = await import('node:fs');
        files.push({ name: d.suggestedFilename(), buffer: fs.readFileSync(path!) });
    });
    return files;
}

/**
 * The WebM header's MuxingApp: Mediabunny on the fast (WebCodecs) path, 'Chrome' for a MediaRecorder file (the
 * real-time path). Read through the file's elements (webmMuxingApp, support/webm.ts): a search for the element's ID
 * also found it in the file's date, one file in 1024.
 */
export function muxingApp(webm: Buffer): string | null {
    return webmMuxingApp(webm);
}
export const FAST_PATH_MUXER = /^Mediabunny\b/;
export const REALTIME_MUXER = 'Chrome';

/**
 * An init script that counts the WebCodecs encoders the page makes, in a
 * test-owned global (window.__c11Encoders). With `failFirstAudioConfigure`, the
 * first AudioEncoder.configure() call throws, which breaks the first fast-path
 * render (it encodes the audio before the video).
 */
export function encoderProbe(opts: { failFirstAudioConfigure?: boolean } = {}): string {
    return `(() => {
        const probe = { videoEncoders: 0, videoClosed: 0, audioConfigures: 0 };
        Object.defineProperty(window, '__c11Encoders', { value: probe });
        const NativeVideo = window.VideoEncoder;
        if (NativeVideo) {
            class CountedVideoEncoder extends NativeVideo {
                constructor(init) { super(init); probe.videoEncoders++; }
                close() { probe.videoClosed++; return super.close(); }
            }
            window.VideoEncoder = CountedVideoEncoder;
        }
        if (window.AudioEncoder) {
            const configure = AudioEncoder.prototype.configure;
            AudioEncoder.prototype.configure = function (...args) {
                probe.audioConfigures++;
                if (${!!opts.failFirstAudioConfigure} && probe.audioConfigures === 1) {
                    throw new Error('test: the first AudioEncoder.configure() fails');
                }
                return configure.apply(this, args);
            };
        }
    })();`;
}

/** The counts the encoder probe has kept. */
export function encoderCounts(page: Page): Promise<{ videoEncoders: number; videoClosed: number; audioConfigures: number }> {
    return page.evaluate(() => ({ ...(window as any).__c11Encoders }));
}

/**
 * How MediaRecorder behaves under recordingProbe:
 *  - 'names-sound': as Firefox's does. A list of codecs that names no sound codec is refused at start() when the
 *    stream carries sound ("An audio track cannot be recorded: … indicates an unsupported codec").
 *  - 'own-format-only': it offers none of the formats asked about and refuses any format named to it, so it
 *    records only in its own. No browser seen does this; it stands for one that might (src/runtime/recorder.ts).
 *  - 'never-starts': start() always refuses.
 *  - 'none': there is no MediaRecorder, as in Playwright's WebKit on Linux (CI, 18 December 2026).
 */
export type RecorderRule = 'names-sound' | 'own-format-only' | 'never-starts' | 'none';

/**
 * An init script that keeps, in a test-owned global (window.__c11Recording), every canvas capture stream, every
 * AudioContext and every MediaRecorder the page makes (each recorder with a count of its start, dataavailable, stop and
 * error events), and each refusal it gave. With `recorder`, Chromium's MediaRecorder behaves as another browser's does
 * (RecorderRule). A browser with no MediaRecorder keeps none. With `sound: 'never-starts'`, every AudioContext stays
 * suspended with its clock at 0, whatever is asked of it, as Firefox's did on CI (18 December 2026); it still decodes,
 * and closes when closed.
 */
export function recordingProbe(opts: { recorder?: RecorderRule; sound?: 'never-starts' } = {}): string {
    return `(() => {
        const probe = { captures: [], contexts: [], recorders: [], refused: [] };
        Object.defineProperty(window, '__c11Recording', { value: probe });
        const capture = HTMLCanvasElement.prototype.captureStream;
        if (capture) {
            HTMLCanvasElement.prototype.captureStream = function (...args) {
                const stream = capture.apply(this, args);
                probe.captures.push(stream);
                return stream;
            };
        }
        const NativeContext = window.AudioContext;
        const silent = ${JSON.stringify(opts.sound === 'never-starts')};
        window.AudioContext = class extends NativeContext {
            constructor(...args) {
                super(...args);
                probe.contexts.push(this);
                if (silent) {
                    let closed = false;
                    const close = this.close.bind(this);
                    Object.defineProperty(this, 'state', { get: () => (closed ? 'closed' : 'suspended') });
                    Object.defineProperty(this, 'currentTime', { get: () => 0 });
                    this.resume = () => new Promise(() => {});
                    this.close = () => { closed = true; return close(); };
                }
            }
        };
        const rule = ${JSON.stringify(opts.recorder ?? null)};
        if (rule === 'none') { window.MediaRecorder = undefined; return; }
        const Native = window.MediaRecorder;
        if (!Native) return;
        const refuse = (message) => { probe.refused.push(message); throw new DOMException(message, 'NotSupportedError'); };
        if (rule === 'names-sound' || rule === 'never-starts') {
            const start = Native.prototype.start;
            Native.prototype.start = function (...args) {
                if (rule === 'never-starts') refuse('MediaRecorder.start: test: this recorder never starts');
                const codecs = /codecs=([^;]+)/i.exec(this.mimeType);
                if (codecs && this.stream.getAudioTracks().length > 0 && !/opus|vorbis/i.test(codecs[1])) {
                    refuse('MediaRecorder.start: An audio track cannot be recorded: ' + this.mimeType + ' indicates an unsupported codec');
                }
                return start.apply(this, args);
            };
        }
        class Kept extends Native {
            constructor(stream, options) {
                if (rule === 'own-format-only' && options && options.mimeType) refuse('test: this recorder records only in its own format, not ' + options.mimeType);
                super(stream, options);
                const seen = { start: 0, dataavailable: 0, stop: 0, error: 0 };
                for (const type of Object.keys(seen)) this.addEventListener(type, () => { seen[type]++; });
                probe.recorders.push({ recorder: this, seen });
            }
            static isTypeSupported(type) { return rule === 'own-format-only' ? false : Native.isTypeSupported(type); }
        }
        window.MediaRecorder = Kept;
    })();`;
}

/**
 * Where an export's recording stands, as the recording probe sees it: the render screen's progress, each recorder's
 * state, format and events, each AudioContext's state and clock, and each capture track's state. For a test to say
 * where an export stopped.
 */
export function recordingStatus(page: Page): Promise<Record<string, unknown>> {
    return page.evaluate(() => {
        const p = (window as any).__c11Recording;
        return {
            progress: document.querySelector('#rendering-progress-text')?.textContent?.trim() ?? null,
            recorders: p.recorders.map((r: { recorder: MediaRecorder; seen: Record<string, number> }) =>
                `${r.recorder.state} "${r.recorder.mimeType}" ${JSON.stringify(r.seen)}`),
            contexts: p.contexts.map((c: AudioContext) => `${c.state} at ${c.currentTime.toFixed(2)} s, ${c.sampleRate} Hz`),
            captures: p.captures.flatMap((s: MediaStream) => s.getTracks().map((t) => `${t.kind} ${t.readyState}`)),
        };
    }).catch((e) => ({ unreadable: String(e) }));
}

/** Where the recording probe's lists stand now: pass it to recordingLeft after an export. */
export function recordingMark(page: Page): Promise<{ captures: number; contexts: number }> {
    return page.evaluate(() => {
        const p = (window as any).__c11Recording;
        return { captures: p.captures.length, contexts: p.contexts.length };
    });
}

/**
 * What the page still holds of everything it took since the mark: canvas capture tracks still live, and
 * AudioContexts not closed.
 */
export function recordingLeft(page: Page, mark: { captures: number; contexts: number }): Promise<{ liveCaptures: number; openContexts: number }> {
    return page.evaluate((mark) => {
        const p = (window as any).__c11Recording;
        return {
            liveCaptures: p.captures.slice(mark.captures).flatMap((s: MediaStream) => s.getTracks())
                .filter((t: MediaStreamTrack) => t.readyState === 'live').length,
            openContexts: p.contexts.slice(mark.contexts).filter((c: AudioContext) => c.state !== 'closed').length,
        };
    }, mark);
}

/** The refusals the probe's recorder gave, in order. */
export function recorderRefusals(page: Page): Promise<string[]> {
    return page.evaluate(() => [...(window as any).__c11Recording.refused]);
}
