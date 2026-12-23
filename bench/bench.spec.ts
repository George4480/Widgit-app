// Benchmarks (npm run bench). Not tests of behaviour: each test measures, checks
// only that what it measured makes sense, and writes its numbers to the file
// named by SEESONG_BENCH_OUT (see playwright.bench.config.ts).
//
// On `long` (3 pages, 40 tiles, 60 occurrences, a 3-minute song):
//   - the fast export's own loop (renderFast) over 60 s at 720p and at 1080p:
//     drawing, video frames and VP9 encoding, without audio or a download;
//   - preview drawing time, median and p95 over 120 times through the song, at
//     640×360 and at 1920×1080, in each of the six presentation modes;
//   - memory, read through the DevTools protocol: the JS heap once the project is
//     built (after garbage collection); the peak JS heap during the 1080p export
//     (sampled every 200 ms); the renderer's resident memory and its peak (from
//     /proc, on Linux only); the JS heap after 50 undo snapshots.
// On `basic` (30 s): a real-time (MediaRecorder) export of the Full video, wall
//   time ÷ video length, and the share of its frames the recorder captured.
// On `micro`: the progressive video, wall time ÷ video length.
// On `long`, for a build that names a project's files by their contents: the time
//   to hash its board and its songs (SHA-256), with the browser's own
//   implementation and with the plain one a page that is not secure uses. An
//   older build has nothing to time, so these measures are new in a comparison.
// On `long`, for a build with the package (slice A+, criterion A+.5): the time to
//   Save all, from the click to the download, and to open the package in a fresh
//   browser, from when the page has the file to when it says it opened (its report, or "loaded successfully"
//   from a build before the report); and the
//   peak resident memory of the fresh page's own renderer once it has opened (the
//   file's way into the page included). An older build has no package, so these
//   measures too are new in a comparison.
// On `long`, for a build with the alignment check (Release 1b, criterion 1b.7): the check on its two
//   three-minute songs, in the Worker, each given two channels as a stereo file has: from the mixing on the page
//   to the Worker's answer. An older build has no check, so this measure too is new in a comparison.
//
// SEESONG_BENCH_PROJECT replaces all three projects, for private runs.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Browser, CDPSession, Page } from '@playwright/test';
import { OPENED, hook, openApp, openFile, saveAll, undoInfo } from '../test/e2e/support/app';
import { exportFile, frameCount, songSec } from '../test/e2e/support/exports';
import { buildProject } from '../test/e2e/support/project';
import { expect, test } from '../test/e2e/support/test';
import { parseWebm, trackBlocks } from '../test/e2e/support/webm';

const OUT = process.env.SEESONG_BENCH_OUT!;
const OVERRIDE = process.env.SEESONG_BENCH_PROJECT;
const PROJECT = { long: OVERRIDE || 'long', realtime: OVERRIDE || 'basic', progressive: OVERRIDE || 'micro' };

const MODES = ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical'] as const;
const DRAW_SAMPLES = 120;
const EXPORT_SEC = 60;
const MB = 2 ** 20;

type Better = 'lower' | 'higher';
/**
 * One measurement. `noise` is the smallest change that counts as a change at
 * all, so that a 20% swing in a very small number (a 0.4 ms draw) never fails
 * a comparison on its own. `maxChange`, where set, replaces the 20% limit with
 * another share, and `maxLoss` with an absolute one (scripts/lib/compare.mjs).
 */
interface Metric { value: number; unit: string; better: Better; noise: number; maxChange?: number; maxLoss?: number }

const round = (v: number, places = 3) => Number(v.toFixed(places));
const ms = (value: number): Metric => ({ value: round(value), unit: 'ms', better: 'lower', noise: 0.25 });
const mb = (value: number): Metric => ({ value: round(value), unit: 'MB', better: 'lower', noise: 2 });
const ratio = (value: number, better: Better = 'lower'): Metric => ({ value: round(value, 4), unit: '×', better, noise: 0.02 });
/**
 * A share that is near 1 by design, such as the frames a recording captured
 * (0.992 to 1 in the rounds of bench/baseline.json's two recordings): a 20%
 * limit would let it lose one frame in five, so it fails once it drops by more
 * than 0.02.
 */
const share = (value: number): Metric => ({ ...ratio(value, 'higher'), maxLoss: 0.02 });
/**
 * A draw p95 moves with any burst of other work on the machine: in one
 * recording of bench/baseline.json, the same build's p95s varied by up to 2.8
 * times between rounds. The six rounds of its two recordings, split every way
 * into two builds of three, fail unchanged code at a 20% limit in 2 of the 20
 * splits, even with the rank test, and in none at 50%. So a p95 fails only
 * beyond 50%.
 */
const p95 = (value: number): Metric => ({ ...ms(value), maxChange: 0.5 });

/** Merge results into the output file, which every test of the run shares. */
function record(section: string, metrics: Record<string, Metric>, details: Record<string, unknown> = {}): void {
    const doc = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    doc.label ??= process.env.SEESONG_BENCH_LABEL || 'working tree';
    doc.metrics = { ...doc.metrics, ...metrics };
    doc.details = { ...doc.details, [section]: details };
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, `${JSON.stringify(doc, null, 2)}\n`);
}

function quantile(sorted: number[], q: number): number {
    const i = (sorted.length - 1) * q;
    const lo = Math.floor(i);
    return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
}

async function showMode(page: Page, mode: (typeof MODES)[number]): Promise<void> {
    await page.locator(`.seg-group[data-style="displayMode"] button[data-value="${MODES.indexOf(mode)}"]`).click();
    await expect.poll(async () => (await hook(page, 'getStyle')).presentationMode).toBe(mode);
}

/** Used JS heap, in MB, after a full garbage collection. */
async function heapAfterGc(cdp: CDPSession): Promise<number> {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize / MB;
}

/** The highest used JS heap seen while `work` runs, sampled every 200 ms. */
async function peakHeapDuring<T>(cdp: CDPSession, work: Promise<T>): Promise<{ result: T; peakMB: number }> {
    let peak = 0;
    let done = false;
    const sampler = (async () => {
        while (!done) {
            peak = Math.max(peak, (await cdp.send('Runtime.getHeapUsage')).usedSize);
            await new Promise((r) => setTimeout(r, 200));
        }
    })();
    try {
        return { result: await work, peakMB: peak / MB };
    } finally {
        done = true;
        await sampler;
    }
}

/**
 * Resident memory of the page's renderer process now (VmRSS) and at its highest
 * (VmHWM), in MB. Linux only; null elsewhere. With several renderers (a spare
 * one, say), the largest is the page's.
 */
async function rendererMemory(browser: Browser): Promise<{ rssMB: number; peakMB: number } | null> {
    if (process.platform !== 'linux') return null;
    const cdp = await browser.newBrowserCDPSession();
    try {
        const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
        let rss = 0;
        let peak = 0;
        for (const p of processInfo.filter((p) => p.type === 'renderer')) {
            const status = fs.readFileSync(`/proc/${p.id}/status`, 'utf8');
            const kb = (key: string) => Number(status.match(new RegExp(`^${key}:\\s+(\\d+) kB`, 'm'))?.[1] ?? 0);
            rss = Math.max(rss, kb('VmRSS'));
            peak = Math.max(peak, kb('VmHWM'));
        }
        return rss ? { rssMB: rss / 1024, peakMB: peak / 1024 } : null;
    } finally {
        await cdp.detach();
    }
}

async function requireBenchHooks(page: Page): Promise<void> {
    const missing = await page.evaluate(() => ['benchDraw', 'benchFastExport']
        .filter((k) => typeof (window as any).__seesongTest?.[k] !== 'function'));
    if (missing.length) throw new Error(`This build has no ${missing.join(' or ')} hook: it predates Release 0's benchmarks.`);
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
    const cpus = os.cpus();
    record('machine', {}, {
        cpu: cpus[0]?.model ?? 'unknown',
        cores: cpus.length,
        memoryGB: round(os.totalmem() / 2 ** 30, 1),
        os: `${os.type()} ${os.release()} ${os.arch()}`,
        node: process.version,
        browser: `${browser.browserType().name()} ${browser.version()}`,
        rendering: 'software (--disable-gpu)',
        loadAverageAtStart: os.loadavg().map((v) => round(v, 2)),
        date: new Date().toISOString(),
    });
});

test(`${PROJECT.long}: drawing, fast exports and memory`, async ({ page, browser }) => {
    await buildProject(page, PROJECT.long);
    await requireBenchHooks(page);
    const cdp = await page.context().newCDPSession(page);

    const env = await page.evaluate(() => {
        // The test fixture pins the app's AudioContext to 44.1 kHz; read the
        // computer's own default rate from the class underneath.
        const Pinned = window.AudioContext as any;
        const Native = Pinned.__seesongPinned ? Object.getPrototypeOf(Pinned) : Pinned;
        const ctx = new Native();
        const rate = ctx.sampleRate;
        void ctx.close();
        return { defaultAudioContextRate: rate, devicePixelRatio: window.devicePixelRatio };
    });
    const doc = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    record('machine', {}, { ...doc.details.machine, ...env });

    const heapLoaded = await heapAfterGc(cdp);

    // Preview drawing, in every mode at two sizes.
    const song = await songSec(page);
    const times = Array.from({ length: DRAW_SAMPLES }, (_, k) => ((k + 0.5) * song) / DRAW_SAMPLES);
    const draw: Record<string, Metric> = {};
    for (const height of [360, 1080]) {
        for (const mode of MODES) {
            await showMode(page, mode);
            await hook(page, 'benchDraw', height, times.slice(0, 10)); // warm-up
            const sorted = (await hook(page, 'benchDraw', height, times)).sort((a, b) => a - b);
            expect(sorted).toHaveLength(DRAW_SAMPLES);
            draw[`draw-${height}p-${mode}-median`] = ms(quantile(sorted, 0.5));
            draw[`draw-${height}p-${mode}-p95`] = p95(quantile(sorted, 0.95));
        }
    }
    await showMode(page, 'conveyor');
    record('draw', draw, { project: PROJECT.long, samples: DRAW_SAMPLES, songSec: round(song) });

    // The fast export's loop, 60 s (or the whole song if shorter).
    const seconds = Math.min(EXPORT_SEC, song);
    const fast: Record<string, Metric> = {};
    const fastDetails: Record<string, unknown> = { project: PROJECT.long, seconds: round(seconds) };
    let peakHeap1080 = 0;
    for (const height of [720, 1080] as const) {
        const { result, peakMB } = await peakHeapDuring(cdp, hook(page, 'benchFastExport', seconds, height));
        expect(result.frames).toBe(frameCount(seconds));
        expect(result.bytes).toBeGreaterThan(0);
        fast[`fast-export-${height}p`] = ms(result.ms);
        fastDetails[`${height}p`] = {
            frames: result.frames, ms: round(result.ms), fps: round(result.frames / (result.ms / 1000), 2),
            timesRealTime: round(seconds / (result.ms / 1000), 2), bytes: result.bytes,
        };
        if (height === 1080) peakHeap1080 = peakMB;
    }
    record('fastExport', fast, fastDetails);

    // Memory: the heap once built, its peak during the 1080p export, the renderer.
    const renderer = await rendererMemory(browser);
    const memory: Record<string, Metric> = {
        'heap-after-build': mb(heapLoaded),
        'heap-peak-1080p-export': mb(peakHeap1080),
    };
    if (renderer) {
        memory['renderer-rss'] = mb(renderer.rssMB);
        memory['renderer-peak-rss'] = mb(renderer.peakMB);
    }

    // The heap after 50 undo snapshots. Each step of the word-band slider takes
    // one; stepping back and forth makes every snapshot differ from the last.
    const band = page.locator('#scaffold-result-word-band');
    await expect(band).toBeVisible();
    await band.focus();
    const atMax = (await band.inputValue()) === (await band.getAttribute('max'));
    const keys = atMax ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
    for (let i = 0; i < 50; i++) await page.keyboard.press(keys[i % 2]);
    const undo = await undoInfo(page);
    expect(undo.depth, 'the undo history is full').toBe(50);
    memory['heap-after-50-undo'] = mb(await heapAfterGc(cdp));
    record('memory', memory, {
        project: PROJECT.long,
        undoSnapshots: undo.depth,
        undoSnapshotMB: round(undo.sizes.reduce((a, b) => a + b, 0) / MB),
        heapSampling: 'Runtime.getHeapUsage every 200 ms',
        renderer: renderer ? 'VmRSS and VmHWM from /proc' : 'not available on this platform',
    });
    await cdp.detach();
});

test(`${PROJECT.realtime}: real-time export`, async ({ page }) => {
    await buildProject(page, PROJECT.realtime);
    await requireBenchHooks(page);
    const song = await songSec(page);
    const t0 = performance.now();
    const file = await exportFile(page, '#download-full-mix', { path: 'realtime', timeoutSec: song * 3 + 60 });
    const wall = (performance.now() - t0) / 1000;
    const video = trackBlocks(parseWebm(file.buffer), 'video');
    expect(video.length).toBeGreaterThan(0);
    const captured = video.length / frameCount(song);
    record('realtime', {
        'realtime-export-wall-per-video-sec': ratio(wall / song),
        'realtime-frames-captured': share(captured),
    }, {
        project: PROJECT.realtime, songSec: round(song), wallSec: round(wall), framesCaptured: video.length,
        framesExpected: frameCount(song),
    });
});

test(`${PROJECT.progressive}: progressive video`, async ({ page }) => {
    await buildProject(page, PROJECT.progressive);
    await requireBenchHooks(page);
    const total = await hook(page, 'progressiveDurationSec');
    const t0 = performance.now();
    await exportFile(page, '#btn-export-progressive', { timeoutSec: total * 3 + 90 });
    const wall = (performance.now() - t0) / 1000;
    record('progressive', {
        'progressive-export-wall-per-video-sec': ratio(wall / total),
    }, { project: PROJECT.progressive, videoSec: round(total), wallSec: round(wall) });
});

test(`${PROJECT.long}: naming the board and the songs by their contents (SHA-256)`, async ({ page }) => {
    await buildProject(page, PROJECT.long);
    const has = await page.evaluate(() => typeof (window as any).__seesongTest?.timeHashing === 'function');
    test.skip(!has, 'This build does not name files by their contents, so there is nothing to time.');
    const reps = 5;
    const files: { what: string; bytes: number; subtleMs: number; plainMs: number }[] = await hook(page, 'timeHashing', reps);
    // The measures are the two songs together. The board of a synthetic project is a few
    // kilobytes, below what the clock can tell apart, so it is recorded, not compared.
    const songs = files.filter((f) => f.what.endsWith('song'));
    expect(songs.length, 'the project holds a song').toBeGreaterThanOrEqual(1);
    const metrics: Record<string, Metric> = {
        'hash-songs': ms(songs.reduce((sum, f) => sum + f.subtleMs, 0)),
        'hash-songs-plain': ms(songs.reduce((sum, f) => sum + f.plainMs, 0)),
    };
    record('hashing', metrics, {
        project: PROJECT.long, reps,
        files: files.map((f) => ({ ...f, subtleMs: round(f.subtleMs), plainMs: round(f.plainMs), megabytes: round(f.bytes / MB, 2) })),
    });
});

test(`${PROJECT.long}: the alignment check on its two songs, in the Worker`, async ({ page }) => {
    await buildProject(page, PROJECT.long);
    const has = await page.evaluate(() => typeof (window as any).__seesongTest.alignSongs === 'function');
    test.skip(!has, 'This build has no alignment check, so there is nothing to time.');
    // Three runs, and their median: the first also starts the Worker's script for the first time.
    const runs: { ms: number; ticks: number; status: string; offsetMs: number; driftPpm: number; seconds: number[]; rate: number; channels: number }[] = [];
    for (let i = 0; i < 3; i++) {
        const got = await hook(page, 'alignSongs', { stereo: true });
        expect(got, 'the project holds a full song and a backing track').not.toBeNull();
        runs.push({
            ms: round(got!.ms), ticks: got!.ticks, status: got!.check.status, offsetMs: round(got!.check.offsetSec * 1000), driftPpm: round(got!.check.driftPpm),
            seconds: got!.seconds.map((s) => round(s)), rate: got!.rate, channels: got!.channels,
        });
    }
    expect(runs.every((r) => r.channels === 2), 'each song was handed over as two channels').toBe(true);
    const sorted = runs.map((r) => r.ms).sort((a, b) => a - b);
    record('alignment', { 'align-check-stereo': ms(sorted[1]) }, { project: PROJECT.long, runs });
});

test(`${PROJECT.long}: Save all, and opening the package in a fresh browser`, async ({ page, browser }) => {
    await buildProject(page, PROJECT.long);
    test.skip(await page.locator('#btn-global-save-package').count() === 0, 'This build has no package, so there is nothing to time.');
    const saving = performance.now();
    const pkg = await saveAll(page);
    const saveMs = performance.now() - saving;
    const origin = new URL(page.url()).origin;
    // The project's page goes, so the renderer measured next is the fresh page's alone.
    await page.close();

    const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    try {
        const fresh = await context.newPage();
        await openApp(fresh);
        const before = await rendererMemory(browser);
        // Chosen by its path, as a person chooses a file: a buffer would cross the protocol, and that costs the renderer
        // far more memory than the package does (about 1 GB for a 30 MB package, against about 40 MB). Timed from when
        // the page has the file.
        const file = test.info().outputPath(pkg.name);
        fs.writeFileSync(file, pkg.buffer);
        let opening = 0;
        let opened = 0;
        const messages = await openFile(fresh, file, 300_000, () => { opening = performance.now(); }, () => { opened = performance.now(); });
        const openMs = opened - opening;
        expect(messages.join('\n'), 'the package opened').toMatch(OPENED);
        const after = await rendererMemory(browser);
        const metrics: Record<string, Metric> = {
            'package-save': ms(saveMs),
            'package-open': ms(openMs),
        };
        if (after) metrics['package-open-renderer-peak'] = mb(after.peakMB);
        record('package', metrics, {
            project: PROJECT.long, megabytes: round(pkg.buffer.length / MB, 2),
            rendererBeforeMB: before ? round(before.rssMB) : null, rendererAfterMB: after ? round(after.rssMB) : null,
        });
    } finally {
        await context.close();
    }
});
