// Exporting videos through the Result view, and reading them back.
//
// A video is checked in two places. Node reads the file's structure
// (support/webm.ts): tracks, block times, keyframes. The page decodes it: chosen
// video frames through WebCodecs, and the audio through an OfflineAudioContext at
// 48 kHz, whose PCM is hashed and summarised. The file reaches the page through a
// route, so a large video never passes through page.evaluate.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { captureDownload, hook, type Downloaded } from './app';
import { ROOT } from './fixtures';
import { GOLDEN_EXACT } from './golden';
import { expect } from './test';
import { parseWebm, trackBlocks, type WebmFile, type WebmTrack } from './webm';

export const FPS = 30;
/** The progressive video's title card (PROGRESSIVE_TITLE_SEC). */
export const TITLE_SEC = 2.5;

/**
 * One performance's length, as a Full export works it out: the longer of the
 * decoded track and the tiles (the last tile's end + 1.5 s, or a canon's
 * following voices).
 */
export async function songSec(page: Page): Promise<number> {
    const levels = (await hook(page, 'getStages')).config.levelCount + 1;
    return (await hook(page, 'progressiveDurationSec')) / levels - TITLE_SEC;
}

/** Frames a fast-path export of this length draws (src/render.ts). */
export const frameCount = (sec: number) => Math.max(1, Math.ceil(sec * FPS));

/** The app's download name base (projectFileBase). */
export function fileBase(title: string): string {
    return title.replace(/[^a-zA-Z0-9-_]+/g, '_').replace(/^_+|_+$/g, '') || 'see-song';
}

/** Pick the export size in the Result view's settings. */
export async function setExportSize(page: Page, height: 720 | 1080): Promise<void> {
    await page.locator(`.seg-group[data-style="exportRes"] button[data-value="${height}"]`).click();
    await expect.poll(async () => (await hook(page, 'getStyle')).exportRes).toBe(String(height));
}

/**
 * Click an export button and wait for its download. `path` pins the export
 * engine for the current size first ('fast' = WebCodecs, 'realtime' =
 * MediaRecorder); the progressive video always records in real time. Reference
 * projects have no sync issues, so the confirmation never appears: if it does,
 * that is a failure, not something to click through.
 */
export async function exportFile(
    page: Page, button: string, opts: { path?: 'fast' | 'realtime'; timeoutSec: number },
): Promise<Downloaded> {
    if (opts.path) await hook(page, 'forceExportPath', opts.path);
    const file = await captureDownload(page, async () => {
        await page.locator(button).click();
        // confirmExport opens its dialog synchronously, inside the click.
        await expect(page.locator('body > .warning-modal-overlay'), 'no sync-issues confirmation').toHaveCount(0, { timeout: 1 });
    }, opts.timeoutSec * 1000);
    // The overlay goes once the render has finished.
    await expect(page.locator('#rendering-overlay')).toBeHidden();
    return file;
}

/**
 * Click an export button and wait for whichever comes first: the file it downloads, or the alert the page shows
 * instead (dismissed here). Neither, within the time, gives neither. `path` pins the export engine first, as
 * exportFile's does. For an export that is meant to fail, and one that may.
 */
export async function exportOutcome(
    page: Page, button: string, opts: { path?: 'fast' | 'realtime'; timeoutSec: number },
): Promise<{ file?: Downloaded; alert?: string }> {
    if (opts.path) await hook(page, 'forceExportPath', opts.path);
    const timeout = opts.timeoutSec * 1000;
    const download = page.waitForEvent('download', { timeout })
        .then(async (d): Promise<{ file: Downloaded }> => ({ file: { name: d.suggestedFilename(), buffer: fs.readFileSync((await d.path())!) } }));
    const dialog = page.waitForEvent('dialog', { timeout })
        .then(async (d): Promise<{ alert: string }> => { const alert = d.message(); await d.dismiss(); return { alert }; });
    // The one that loses waits on, then times out or ends with the page: nothing is listening by then.
    download.catch(() => {});
    dialog.catch(() => {});
    await page.locator(button).click();
    return Promise.race([download, dialog]).catch(() => ({}));
}

export interface FrameStats { width: number; height: number; lumaMean: number; lumaStd: number }
export interface Pcm {
    sampleRate: number; channels: number; duration: number; peak: number; sha256: string;
    /** RMS over all channels, per 100 ms window, rounded to 4 decimals. */
    envelope: number[];
}
export interface VideoAnalysis {
    file: WebmFile;
    video: { codec: string; width: number; height: number; frames: number; first: number; last: number };
    /** null when the file has no audio track. */
    audio: { codec: string; first: number; last: number; blocks: number } | null;
    firstFrame: FrameStats;
    lastFrame: FrameStats;
    /** PSNR (dB) of each compared frame against its PNG; Infinity when identical. */
    psnr: number[];
    pcm: Pcm | null;
    /**
     * Where the audio sits against the source file it was made from (the
     * `source` option): the lag in seconds at which their 1 ms loudness
     * envelopes match best (positive: the export's audio is late), how well
     * they match there (correlation, 0–1), and the best match at any lag 2 ms or
     * more from that one (runnerUp), which shows how clear the peak is. null
     * without a source or audio.
     */
    sourceLag: { sec: number; corr: number; runnerUp: number } | null;
}

/** Lags tried when placing an export's audio against its source: ±200 ms. */
const MAX_LAG_MS = 200;

const DECODER_CODECS: Record<string, string> = { V_VP9: 'vp09.00.10.08', V_VP8: 'vp8' };

/**
 * The container's colour codes as a WebCodecs colour space. Chromium's
 * VideoDecoder doesn't take the range from a VP9 stream: told nothing, it reads
 * the app's full-range video as limited range and stretches its contrast.
 */
function colourSpace(c: WebmTrack['colour']): VideoColorSpaceInit | undefined {
    if (!c) return undefined;
    const pick = <T>(table: Record<number, T>, code?: number) => (code === undefined ? undefined : table[code]);
    return {
        matrix: pick<VideoMatrixCoefficients>({ 0: 'rgb', 1: 'bt709', 5: 'bt470bg', 6: 'smpte170m' }, c.matrix),
        transfer: pick<VideoTransferCharacteristics>({ 1: 'bt709', 6: 'smpte170m', 13: 'iec61966-2-1' }, c.transfer),
        primaries: pick<VideoColorPrimaries>({ 1: 'bt709', 5: 'bt470bg', 6: 'smpte170m' }, c.primaries),
        fullRange: c.range === undefined || c.range === 0 ? undefined : c.range === 2,
    };
}
export const ENVELOPE_SEC = 0.1;

/**
 * Parse a WebM, decode its first and last frames (and any frames to compare
 * with PNGs, by frame index) and its audio, in the page. With `source` (the
 * audio file the export's track was made from), also find where the export's
 * audio sits against it.
 */
export async function analyseVideo(
    page: Page, bytes: Buffer, compare: { frame: number; png: string }[] = [],
    opts: { source?: Buffer } = {},
): Promise<VideoAnalysis> {
    const file = parseWebm(bytes);
    const v = file.tracks.find((t) => t.type === 'video');
    const a = file.tracks.find((t) => t.type === 'audio');
    expect(v, 'a video track').toBeTruthy();
    const vb = trackBlocks(file, 'video');
    const ab = trackBlocks(file, 'audio');
    expect(vb.length, 'video frames').toBeGreaterThan(0);
    expect(vb[0].keyframe, 'the first frame is a keyframe').toBe(true);

    // To show frame i, decode from the keyframe at or before it.
    const run = (i: number) => {
        let k = Math.min(i, vb.length - 1);
        while (k > 0 && !vb[k].keyframe) k--;
        return vb.slice(k, i + 1).map((b) => ({
            offset: b.data.byteOffset - bytes.byteOffset, length: b.data.length, time: b.time, key: b.keyframe,
        }));
    };
    for (const c of compare) expect(c.frame, 'compared frame is in the video').toBeLessThan(vb.length);

    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const url = `/__export__/${id}.webm`;
    const sourceUrl = opts.source ? `/__export__/${id}-source.wav` : null;
    await page.route(`**${url}`, (route) => route.fulfill({ status: 200, contentType: 'video/webm', body: bytes }));
    if (sourceUrl) {
        await page.route(`**${sourceUrl}`, (route) => route.fulfill({ status: 200, contentType: 'audio/wav', body: opts.source! }));
    }
    try {
        const decoded = await page.evaluate(async ({ url, codec, width, height, colorSpace, runs, pngs, hasAudio, envelopeSec, sourceUrl, maxLagMs }) => {
            type Chunk = { offset: number; length: number; time: number; key: boolean };
            const buf = await (await fetch(url)).arrayBuffer();

            async function pixels(chunks: Chunk[]): Promise<ImageData> {
                const frames: VideoFrame[] = [];
                let failure: unknown = null;
                const decoder = new VideoDecoder({ output: (f) => frames.push(f), error: (e) => { failure = e; } });
                decoder.configure({ codec, codedWidth: width, codedHeight: height, ...(colorSpace ? { colorSpace } : {}) });
                for (const c of chunks) {
                    decoder.decode(new EncodedVideoChunk({
                        type: c.key ? 'key' : 'delta', timestamp: Math.round(c.time * 1e6),
                        data: new Uint8Array(buf, c.offset, c.length),
                    }));
                }
                await decoder.flush();
                decoder.close();
                if (failure) throw failure;
                const f = frames[frames.length - 1];
                const canvas = new OffscreenCanvas(f.displayWidth, f.displayHeight);
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(f, 0, 0);
                frames.forEach((x) => x.close());
                return ctx.getImageData(0, 0, canvas.width, canvas.height);
            }
            function stats(img: ImageData) {
                const px = img.data;
                let sum = 0, sum2 = 0;
                const n = px.length / 4;
                for (let i = 0; i < px.length; i += 4) {
                    const y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
                    sum += y; sum2 += y * y;
                }
                const mean = sum / n;
                return { width: img.width, height: img.height, lumaMean: mean, lumaStd: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
            }
            async function psnr(img: ImageData, png: string): Promise<number> {
                const im = new Image();
                im.src = png;
                await im.decode();
                const canvas = new OffscreenCanvas(img.width, img.height);
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(im, 0, 0, img.width, img.height);
                const ref = ctx.getImageData(0, 0, img.width, img.height).data;
                let se = 0;
                for (let i = 0; i < ref.length; i += 4) {
                    for (let c = 0; c < 3; c++) { const d = ref[i + c] - img.data[i + c]; se += d * d; }
                }
                const mse = se / ((ref.length / 4) * 3);
                return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
            }

            const first = stats(await pixels(runs[0]));
            const last = stats(await pixels(runs[1]));
            const compared: number[] = [];
            for (let i = 0; i < pngs.length; i++) compared.push(await psnr(await pixels(runs[2 + i]), pngs[i]));

            /** Mean absolute level of all channels in each 1 ms window. */
            function loudness(audio: AudioBuffer): Float32Array {
                const win = Math.round(audio.sampleRate / 1000);
                const out = new Float32Array(Math.floor(audio.length / win));
                for (let c = 0; c < audio.numberOfChannels; c++) {
                    const d = audio.getChannelData(c);
                    for (let w = 0; w < out.length; w++) {
                        let s = 0;
                        for (let i = w * win; i < (w + 1) * win; i++) s += Math.abs(d[i]);
                        out[w] += s / (win * audio.numberOfChannels);
                    }
                }
                return out;
            }
            /**
             * The lag (ms) at which a[i + lag] best follows b[i], by correlation,
             * and the best correlation at any lag 2 ms or more from it.
             */
            function bestLag(a: Float32Array, b: Float32Array, max: number) {
                const mean = (x: Float32Array) => x.reduce((s, v) => s + v, 0) / x.length;
                const ma = mean(a), mb = mean(b);
                const corrs: number[] = [];
                for (let lag = -max; lag <= max; lag++) {
                    let ab = 0, aa = 0, bb = 0;
                    for (let i = Math.max(0, -lag); i < Math.min(b.length, a.length - lag); i++) {
                        const x = a[i + lag] - ma, y = b[i] - mb;
                        ab += x * y; aa += x * x; bb += y * y;
                    }
                    corrs.push(ab / Math.sqrt(aa * bb));
                }
                const k = corrs.indexOf(Math.max(...corrs));
                const runnerUp = Math.max(...corrs.filter((_, j) => Math.abs(j - k) >= 2));
                return { ms: k - max, corr: corrs[k], runnerUp };
            }

            let pcm = null;
            let sourceLag = null;
            if (hasAudio) {
                const ctx = new OfflineAudioContext(1, 1, 48000);
                const audio = await ctx.decodeAudioData(buf.slice(0));
                if (sourceUrl) {
                    const source = await ctx.decodeAudioData(await (await fetch(sourceUrl)).arrayBuffer());
                    const lag = bestLag(loudness(audio), loudness(source), maxLagMs);
                    const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
                    sourceLag = { sec: lag.ms / 1000, corr: r4(lag.corr), runnerUp: r4(lag.runnerUp) };
                }
                const channels: Float32Array[] = [];
                for (let c = 0; c < audio.numberOfChannels; c++) channels.push(audio.getChannelData(c));
                let peak = 0;
                for (const d of channels) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
                const win = Math.round(envelopeSec * audio.sampleRate);
                const envelope: number[] = [];
                for (let s = 0; s < audio.length; s += win) {
                    const e = Math.min(audio.length, s + win);
                    let sq = 0;
                    for (const d of channels) for (let i = s; i < e; i++) sq += d[i] * d[i];
                    envelope.push(Math.round(Math.sqrt(sq / ((e - s) * channels.length)) * 1e4) / 1e4);
                }
                const all = new Uint8Array(channels.reduce((n, d) => n + d.byteLength, 0));
                let o = 0;
                for (const d of channels) { all.set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength), o); o += d.byteLength; }
                const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
                pcm = {
                    sampleRate: audio.sampleRate, channels: audio.numberOfChannels, duration: audio.duration,
                    peak: Math.round(peak * 1e4) / 1e4,
                    sha256: [...digest].map((b) => b.toString(16).padStart(2, '0')).join(''),
                    envelope,
                };
            }
            return { first, last, compared, pcm, sourceLag };
        }, {
            url, codec: DECODER_CODECS[v!.codec] ?? v!.codec, width: v!.width!, height: v!.height!,
            colorSpace: colourSpace(v!.colour),
            runs: [run(0), run(vb.length - 1), ...compare.map((c) => run(c.frame))],
            pngs: compare.map((c) => c.png), hasAudio: ab.length > 0, envelopeSec: ENVELOPE_SEC,
            sourceUrl, maxLagMs: MAX_LAG_MS,
        });
        return {
            file,
            video: {
                codec: v!.codec, width: v!.width!, height: v!.height!, frames: vb.length,
                first: vb[0].time, last: vb[vb.length - 1].time,
            },
            audio: a && ab.length ? { codec: a.codec, first: ab[0].time, last: ab[ab.length - 1].time, blocks: ab.length } : null,
            firstFrame: decoded.first,
            lastFrame: decoded.last,
            psnr: decoded.compared,
            pcm: decoded.pcm,
            sourceLag: decoded.sourceLag,
        };
    } finally {
        await page.unroute(`**${url}`);
        if (sourceUrl) await page.unroute(`**${sourceUrl}`);
    }
}

// ---- Recorded PCM (test/expected/pcm.json) --------------------------------

export const PCM_FILE = path.join(ROOT, 'test/expected/pcm.json');
const RECORD = process.env.SEESONG_RECORD === '1';
/** Largest difference allowed in any envelope window when hashes aren't required to match. */
export const ENVELOPE_TOLERANCE = 0.01;

export type PcmRecord = Omit<Pcm, 'peak'> | null;

/** Run fn while holding a lock directory, so parallel workers can share pcm.json. */
function withLock<T>(fn: () => T): T {
    const lock = `${PCM_FILE}.lock`;
    const until = Date.now() + 30_000;
    for (;;) {
        try { fs.mkdirSync(lock); break; } catch (e: any) {
            if (e.code !== 'EEXIST' || Date.now() > until) throw e;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        }
    }
    try { return fn(); } finally { fs.rmdirSync(lock); }
}

/** Arrays of numbers on one line, everything else indented. */
const format = (data: unknown) =>
    JSON.stringify(data, null, 1).replace(/\[[\d\s.,-]*\]/g, (m) => m.replace(/\s+/g, '')) + '\n';

/**
 * Compare an export's decoded audio with the recorded entry, or record it
 * (SEESONG_RECORD=1). The envelope is always compared; the SHA-256 too when
 * GOLDEN_EXACT=1, as pixel identity is.
 */
export function matchPcm(project: string, track: 'full' | 'backing', pcm: Pcm | null): void {
    const actual: PcmRecord = pcm && {
        sampleRate: pcm.sampleRate, channels: pcm.channels, duration: pcm.duration,
        sha256: pcm.sha256, envelope: pcm.envelope,
    };
    if (RECORD) {
        withLock(() => {
            fs.mkdirSync(path.dirname(PCM_FILE), { recursive: true });
            const all = fs.existsSync(PCM_FILE) ? JSON.parse(fs.readFileSync(PCM_FILE, 'utf8')) : {};
            all[project] = { ...all[project], [track]: actual };
            const sorted = Object.fromEntries(Object.keys(all).sort().map((k) => [k, all[k]]));
            fs.writeFileSync(PCM_FILE, format(sorted));
        });
        return;
    }
    expect(fs.existsSync(PCM_FILE), 'pcm.json is recorded (run with SEESONG_RECORD=1 once)').toBe(true);
    const all = JSON.parse(fs.readFileSync(PCM_FILE, 'utf8'));
    expect(all[project] && track in all[project], `pcm.json has ${project} ${track}`).toBe(true);
    const expected: PcmRecord = all[project][track];
    if (expected === null || actual === null) {
        expect(actual, `${project} ${track}: audio track`).toEqual(expected);
        return;
    }
    // sampleRate is the decoder's (always 48 kHz), so it isn't compared.
    expect.soft(actual.channels, `${project} ${track}: channels`).toBe(expected.channels);
    expect.soft(Math.abs(actual.duration - expected.duration), `${project} ${track}: decoded length`).toBeLessThanOrEqual(0.001);
    expect.soft(actual.envelope.length, `${project} ${track}: envelope windows`).toBe(expected.envelope.length);
    const worst = actual.envelope.reduce((m, x, i) => Math.max(m, Math.abs(x - (expected.envelope[i] ?? 0))), 0);
    expect.soft(worst, `${project} ${track}: largest loudness difference in a ${ENVELOPE_SEC * 1000} ms window`)
        .toBeLessThanOrEqual(ENVELOPE_TOLERANCE);
    if (GOLDEN_EXACT) expect.soft(actual.sha256, `${project} ${track}: decoded PCM hash`).toBe(expected.sha256);
}
