// Test-only hooks.
//
// index.tsx imports this module only when import.meta.env.MODE === 'test', which
// is true only for `npm run build:test`. Every other build replaces MODE with a
// constant, so the import and this module are dropped from the bundle (checked
// by test/e2e/build.spec.ts).
//
// Everything hangs off one global, window.__seesongTest. Tests read app state
// only through the accessors below, never through window.__seesong directly, so
// a later change to how state is held updates an accessor rather than the tests.

import { assetIdOf, type AssetStore, type HashOptions } from '../assets';
import type { AppState, ScaffoldConfig, StyleConfig } from '../types';
import { pickExportFormat, pickVideoCodec, renderFast, type SoundShape, type VideoFileKind } from '../render';
import type { SetDoor } from '../workspace/open-made';
import type { CacheStats } from '../images';
import type { PackageLimits } from '../project';
import { adviceFor, type AlignmentCheck } from '../audio/align';
import { alignInWorker, pcmOf } from '../runtime/align';
import type { AlignPanel, AlignView } from '../ui/align-panel';
import type { ModelAlignment } from '../project';
import { ExportFailure, failureKind } from '../runtime/export-failure';
import type { VersionsPanel, VersionsView } from '../ui/versions-panel';
import type { SheetOffer } from '../ui/sheet-offer';

/** What index.tsx hands over. Nothing here is reachable from production code. */
export interface TestInternals {
    ready: Promise<void>;
    appState: AppState;
    /** The originals the project may refer to, held as imported. */
    assets: AssetStore;
    /** The steps' pictures (slice B1): derivatives in the bounded image cache, under each step's image key. */
    tilePictures: {
        /** Make every step's picture that is not made yet. */
        prepareAll(): Promise<void>;
        /** The pictures made, of the steps that have one ready. */
        images(): HTMLImageElement[];
        /** How many steps have their picture ready. */
        ready(): number;
        /** Each step's image key (null: nothing to cut it from). */
        keys(): (string | null)[];
        /** The keys the cache holds, least recently used first. */
        held(): string[];
        /** The keys the Sync or Result view shows, and an export draws. */
        shown(): string[];
        exporting(): string[];
        stats(): CacheStats;
        /** The picture held under a key, if it is held. */
        imageOf(key: string): HTMLImageElement | undefined;
        /** Let go of every picture made, as a new project does (they are made again when they are next needed). */
        forget(): void;
        /** Pictures the undo history holds (KD62: by reference, once each). */
        undoPictures(): number;
    };
    /**
     * Sharp tile pictures (slice B2, sharper drawing): made at the step above the size a frame draws each tile, while
     * held. An export holds them from before its first frame to its end; a hook drawing a frame at an export size does
     * the same for its frames, so a frame here is drawn as the export draws it.
     */
    sharpPictures: {
        /** Draw with nothing painted (on the result canvas as it is sized now), to learn the step each tile needs. */
        measure(draw: () => void): unknown;
        /** Make what `measure` found and hold it; resolves with a function that lets go. */
        hold(needs: unknown): Promise<() => void>;
        /** The cache's counts, the keys held, how many the last plan downsized and how many board PDFs are open. */
        stats(): CacheStats & { held: string[]; downsized: number; pdfsOpen: number };
        /** Start (true) or stop (false) noting each tile drawn (and each page Follow the sheet draws); stopping returns the notes. */
        log(on: boolean): PictureDraw[];
    };
    undoStack: string[];
    redoStack: string[];
    /** The backing track against the full track: the check of the two tracks held, and the correction the project holds. */
    alignment: {
        view(): AlignView;
        /** Compare the two tracks held, as opening the Result view does. */
        refresh(): Promise<void>;
        /** The correction a Backing video would be made with now. */
        inForce(): Promise<ModelAlignment | null>;
        panel(): AlignPanel | null;
        /** Let go of the check on hand, stopping it if it is running. */
        forget(): void;
    };
    /** The song's named versions: what the project holds, and whether its two tracks may be mixed. */
    versions: {
        view(): VersionsView;
        panel(): VersionsPanel | null;
        /** The Reduced vocal's sound as an export has it, decoded in the given context. Refused where it may not be made. */
        sound(ctx: BaseAudioContext): Promise<AudioBuffer>;
    };
    /** The Upload view's offer of a PDF's whole sheet (src/ui/sheet-offer.ts). */
    sheetOffer(): SheetOffer | null;
    resultCanvas(): HTMLCanvasElement;
    /** The preview audio element's position; the preview draws at this time. */
    previewTime(): number;
    drawPreviewFrame(t: number): void;
    drawScaffoldTitleCard(ctx: CanvasRenderingContext2D, w: number, h: number, level: number, progress: number): void;
    tileTimelineDuration(): number;
    beginHiResRender(): { w: number; h: number };
    endHiResRender(): void;
    exportSize(): { w: number; h: number };
    exportBitrate(): number;
    exportBitrateFor(kind: VideoFileKind): number;
    /** The sound a Full video of the open project carries, as the encoders are asked about it; null without a song. */
    fullSound(): SoundShape | null;
    getRenderLevelOverride(): number | null;
    setRenderLevelOverride(level: number | null): void;
    /** Pin the way every export goes first ('fast': frame by frame, 'realtime': recorded as it plays), or let the app measure (null). */
    setExportPathPin(path: 'fast' | 'realtime' | null): void;
    /** While a list is given, each frame notes the discrete things it draws into it (null: no notes). */
    setFrameNotes(list: string[] | null): void;
    /** Hold packages to lower limits than docs/project-format.md section 7.6 gives, opening and saving alike (null: those limits). */
    setPackageLimits(limits: Partial<PackageLimits> | null): void;
    /** The door a built-in Rhythm set goes through, for the test that a refused set puts everything back. */
    setDoor(): SetDoor;
    /** UI state that index.tsx keeps in module-level variables, not in appState. */
    ui(): {
        syncPlaybackRate: number; orderLoopMode: boolean; orderInsertAt: number; scaffoldLastTile: number;
        canonPickVoice: number; canonPhrasePicking: boolean; canonLoopPicking: boolean;
        defineScale: number; exporting: boolean;
        /** An export's Reduce animation, decided at its start (null when nothing is being exported). */
        reduceFixed: boolean | null;
        /** Frames the video picker still holds: captured, and cropped (KD07: none once a project is made from them). */
        videoFramesHeld: number;
    };
}

/**
 * A tile drawn (kind 'tile') or a page drawn by Follow the sheet ('sheet'): from a sharp picture ('pdf': drawn again from
 * the board's PDF; 'picture': from the tile's own picture's original), cut from its page ('page'), or its own picture at
 * its box's size ('own'); where (frame pixels), at what size, and the size of the picture drawn from (for a page, the
 * part of it the frame shows).
 */
export interface PictureDraw {
    kind: 'tile' | 'sheet';
    /** The frame's size. */
    frame: [number, number];
    tile: number;
    from: 'pdf' | 'picture' | 'page' | 'own';
    at: [number, number];
    drawn: [number, number];
    source: [number, number];
}

export type ExportKind = 'single' | 'stage' | 'progressive';

/** The progressive video's title card length (renderProgressiveVideo's TITLE_DUR). */
const PROGRESSIVE_TITLE_SEC = 2.5;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export function installTestHooks(I: TestInternals) {
    const S = I.appState;
    const durations = new WeakMap<File, number>();

    /** Wait until every picture the preview and the sheet mode draw has decoded. */
    async function imagesReady(): Promise<void> {
        await I.tilePictures.prepareAll();
        const images: HTMLImageElement[] = [
            ...I.tilePictures.images(),
            ...S.pages.map((p) => p.image).filter(Boolean),
            ...S.symbols.map((s) => s.customImage).filter((im): im is HTMLImageElement => !!im),
        ];
        await Promise.all(images.map((im) => im.decode().catch(() => undefined)));
        await document.fonts.ready;
    }

    /**
     * Draw with the result canvas at the size an export of this height uses, through
     * the app's own beginHiResRender/endHiResRender. Height 360 draws at the
     * preview size.
     */
    function atHeight<T>(height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => T): T {
        if (height === 360) {
            const c = I.resultCanvas();
            return draw(c.getContext('2d')!, c.width, c.height);
        }
        const style = S.styleConfig;
        const previousRes = style.exportRes;
        style.exportRes = String(height);
        try {
            const size = I.beginHiResRender();
            if (size.h !== height) throw new Error(`No export size with height ${height}`);
            return draw(I.resultCanvas().getContext('2d')!, size.w, size.h);
        } finally {
            style.exportRes = previousRes;
            I.endHiResRender();
        }
    }

    /**
     * Hold the sharp pictures the frames `draw` draws at this height need (slice B2), as an export does before its
     * first frame. Resolves with a function that lets them go.
     */
    async function holdSharp(height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): Promise<() => void> {
        // Measured on the canvas the app measures on (it stands in for the result canvas meanwhile), never the result canvas.
        const needs = atHeight(height, () => I.sharpPictures.measure(() => {
            const c = I.resultCanvas();
            draw(c.getContext('2d')!, c.width, c.height);
        }));
        return I.sharpPictures.hold(needs);
    }

    function withOverride<T>(level: number | null, fn: () => T): T {
        const previous = I.getRenderLevelOverride();
        I.setRenderLevelOverride(level);
        try {
            return fn();
        } finally {
            I.setRenderLevelOverride(previous);
        }
    }

    const png = () => I.resultCanvas().toDataURL('image/png');

    /** The progressive video's performance length, worked out as the export does. */
    async function progressivePerformanceSec(): Promise<number> {
        const track = S.files.audioVocal || S.files.audioBacking;
        let audioSec = 0;
        if (track) {
            if (!durations.has(track)) {
                const ctx = new AudioContext();
                try {
                    const buffer = await ctx.decodeAudioData(await track.arrayBuffer());
                    durations.set(track, buffer.duration);
                } catch {
                    durations.set(track, 0);
                } finally {
                    await ctx.close();
                }
            }
            audioSec = durations.get(track)!;
        }
        return Math.max(audioSec, I.tileTimelineDuration());
    }

    const api = {
        ready: I.ready,
        imagesReady,

        /**
         * Pin the way the exports go, unmeasured: 'fast' (frame by frame), 'realtime' (recorded as it plays), or null
         * to let the app measure again. For 'fast', the codec the pictures of the open project's Full video take at
         * the current export size, which must exist: H.264 in an MP4 where the browser encodes it (and AAC, when the
         * project has its song), VP9 or VP8 in a WebM otherwise.
         */
        async forceExportPath(path: 'fast' | 'realtime' | null): Promise<string | null> {
            I.setExportPathPin(path);
            if (path !== 'fast') return null;
            const size = I.exportSize();
            const format = await pickExportFormat(size, I.fullSound(), I.exportBitrateFor);
            if (!format) throw new Error(`No WebCodecs video codec at ${size.w}x${size.h}`);
            return format.video;
        },

        /** Hold packages to lower limits, opening and saving alike, to try a package that is too large (null: the format's limits). */
        setPackageLimits(limits: Partial<PackageLimits> | null): void {
            I.setPackageLimits(limits);
        },

        undo: {
            depth: () => I.undoStack.length,
            redoDepth: () => I.redoStack.length,
            /** Length in UTF-16 code units of each undo snapshot, oldest first. */
            sizes: () => I.undoStack.map((s) => s.length),
            top: () => (I.undoStack.length ? JSON.parse(I.undoStack[I.undoStack.length - 1]) : null),
        },

        /** The preview frame at time t (before the latency offset), drawn at an export height. */
        async frameAtSize(t: number, height: number): Promise<string> {
            await imagesReady();
            const release = await holdSharp(height, () => I.drawPreviewFrame(t));
            try {
                return atHeight(height, () => {
                    I.drawPreviewFrame(t);
                    return png();
                });
            } finally {
                release();
            }
        },

        /**
         * Exactly what an export of this kind draws at video time t, title cards
         * included: 'single' draws the previewed stage; 'stage' draws opts.stage;
         * 'progressive' is a title card then one performance per stage.
         */
        async exportFrameAt(kind: ExportKind, t: number, height: number, opts: { stage?: number } = {}): Promise<string> {
            await imagesReady();
            let draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
            if (kind === 'single' || (kind === 'progressive' && !S.scaffold.enabled)) {
                draw = () => withOverride(null, () => I.drawPreviewFrame(t));
            } else if (kind === 'stage') {
                if (opts.stage === undefined) throw new Error('exportFrameAt("stage") needs opts.stage');
                draw = () => withOverride(opts.stage!, () => I.drawPreviewFrame(t));
            } else {
                const perfSec = await progressivePerformanceSec();
                const levels = S.scaffold.levelCount + 1;
                const sectionSec = PROGRESSIVE_TITLE_SEC + perfSec;
                const section = Math.min(levels - 1, Math.floor(t / sectionSec));
                const local = t - section * sectionSec;
                draw = (ctx, w, h) => {
                    if (local < PROGRESSIVE_TITLE_SEC) {
                        withOverride(null, () => I.drawScaffoldTitleCard(ctx, w, h, section, local / PROGRESSIVE_TITLE_SEC));
                    } else {
                        withOverride(section, () => I.drawPreviewFrame(local - PROGRESSIVE_TITLE_SEC));
                    }
                };
            }
            const release = await holdSharp(height, draw);
            try {
                return atHeight(height, (ctx, w, h) => { draw(ctx, w, h); return png(); });
            } finally {
                release();
            }
        },

        /**
         * SHA-256 of the pixels exportFrameAt draws (RGBA, not PNG): what
         * `npm run compare-frames` compares between two builds.
         */
        async exportFrameHash(kind: ExportKind, t: number, height: number, opts: { stage?: number } = {}): Promise<string> {
            const dataUrl = await api.exportFrameAt(kind, t, height, opts);
            const im = new Image();
            im.src = dataUrl;
            await im.decode();
            const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
            const ctx = c.getContext('2d')!;
            ctx.drawImage(im, 0, 0);
            const px = ctx.getImageData(0, 0, c.width, c.height).data;
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', px));
            return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
        },

        // ---- Benchmarks (npm run bench) ----

        /**
         * Milliseconds to draw each preview time at an export height (360 = the
         * preview canvas). A one-pixel read after each draw makes sure the frame
         * has really been drawn, not just queued.
         */
        async benchDraw(height: number, times: number[]): Promise<number[]> {
            await imagesReady();
            // As an export draws: from the sharp pictures it holds (slice B2).
            const release = await holdSharp(height, () => { for (const t of times) I.drawPreviewFrame(t); });
            try {
                return atHeight(height, (ctx) => times.map((t) => {
                    const t0 = performance.now();
                    I.drawPreviewFrame(t);
                    ctx.getImageData(0, 0, 1, 1);
                    return performance.now() - t0;
                }));
            } finally {
                release();
            }
        },

        /**
         * The fast export's own loop (renderFast) over the first `seconds` of the
         * song at an export height: drawing, video frames and encoding, without
         * audio or a download, into a WebM. `frames` counts the frames renderFast drew; with
         * `keepFile`, `file` is the WebM it made, base64-encoded, so a test can
         * count the frames in it too. `ms` doesn't include that encoding.
         */
        async benchFastExport(seconds: number, height: number, opts: { keepFile?: boolean } = {}): Promise<{ frames: number; ms: number; bytes: number; file?: string }> {
            await imagesReady();
            // As an export draws: from the sharp pictures it holds (slice B2), made before the clock starts.
            const frames = Math.ceil(seconds * 30);
            const release = await holdSharp(height, () => { for (let f = 0; f < frames; f++) I.drawPreviewFrame(f / 30); });
            const style = S.styleConfig;
            const previousRes = style.exportRes;
            style.exportRes = String(height);
            try {
                const size = I.beginHiResRender();
                if (size.h !== height) throw new Error(`No export size with height ${height}`);
                let drawn = 0;
                const t0 = performance.now();
                // A WebM, as every fast export was before MP4: the measure stays comparable from one build to the next.
                const codec = await pickVideoCodec(size, I.exportBitrate());
                if (!codec) throw new Error(`No WebM video codec at ${size.w}x${size.h}`);
                const blob = await renderFast({
                    size, format: { kind: 'webm', video: codec }, fps: 30, durationSec: seconds, bitrate: I.exportBitrate(), canvas: I.resultCanvas(),
                    drawFrame: (t) => { drawn++; I.drawPreviewFrame(t); }, audioBuffer: null,
                    onProgress: () => {}, signal: new AbortController().signal, hidden: () => document.hidden,
                });
                const result: { frames: number; ms: number; bytes: number; file?: string } = {
                    frames: drawn, ms: performance.now() - t0, bytes: blob.size,
                };
                if (opts.keepFile) {
                    const bytes = new Uint8Array(await blob.arrayBuffer());
                    let text = '';
                    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                    result.file = btoa(text);
                }
                return result;
            } finally {
                style.exportRes = previousRes;
                I.endHiResRender();
                release();
            }
        },

        /**
         * Milliseconds to name each file the project holds by its contents (SHA-256, as
         * the loader does), with the browser's own implementation and with the plain one
         * that a page that is not secure has to use: the median of `reps` runs over bytes
         * read once. It reads and hashes; nothing the project holds changes.
         */
        async timeHashing(reps = 5): Promise<{ what: string; bytes: number; subtleMs: number; plainMs: number }[]> {
            const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
            const held: [string, File | null][] = [
                ['board', S.files.pdf], ['full-song', S.files.audioVocal], ['backing-song', S.files.audioBacking],
            ];
            const out: { what: string; bytes: number; subtleMs: number; plainMs: number }[] = [];
            for (const [what, file] of held) {
                if (!file) continue;
                const bytes = new Uint8Array(await file.arrayBuffer());
                const time = async (opts: HashOptions): Promise<number> => {
                    const runs: number[] = [];
                    for (let i = 0; i < reps; i++) {
                        const t0 = performance.now();
                        await assetIdOf(bytes, opts);
                        runs.push(performance.now() - t0);
                    }
                    return median(runs);
                };
                out.push({ what, bytes: bytes.length, subtleMs: await time({}), plainMs: await time({ subtle: null }) });
            }
            return out;
        },

        /**
         * The alignment check on the two songs the project holds, in its Worker (src/runtime/align.ts): each decoded by
         * the browser at `rate`, mixed to one channel on the page and handed over. `stereo` gives each recording two
         * channels first, as a stereo file has. `ms` is from the mixing to the Worker's answer, and `ticks` counts the
         * turns of a 10 ms timer in that time, which shows whether the page went on answering. Null where the project
         * has not both songs. It reads; nothing the project holds changes.
         */
        async alignSongs(opts: { rate?: number; stereo?: boolean } = {}): Promise<{ check: AlignmentCheck; ms: number; ticks: number; rate: number; seconds: number[]; channels: number } | null> {
            const full = S.files.audioVocal, backing = S.files.audioBacking;
            if (!full || !backing) return null;
            const rate = opts.rate ?? 48000;
            const decoded = await Promise.all([full, backing].map(async (file) => new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer())));
            const recordings = decoded.map((audio) => {
                const data = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
                const channels = opts.stereo && data.length === 1 ? [data[0], data[0]] : data;
                return { sampleRate: audio.sampleRate, numberOfChannels: channels.length, getChannelData: (c: number) => channels[c] };
            });
            let ticks = 0;
            const timer = setInterval(() => { ticks++; }, 10);
            const started = performance.now();
            try {
                const check = await alignInWorker(pcmOf(recordings[0]), pcmOf(recordings[1])).result;
                return { check, ms: performance.now() - started, ticks, rate, seconds: decoded.map((audio) => audio.duration), channels: recordings[0].numberOfChannels };
            } finally {
                clearInterval(timer);
            }
        },

        /**
         * The full song's samples from `from` to `to` seconds, as the browser decodes it (the first channel), with the
         * rate: for a test that listens to the song a board of cards was made with. It reads; nothing changes.
         */
        async fullSongSamples(from: number, to: number): Promise<{ rate: number; samples: number[] } | null> {
            const file = S.files.audioVocal;
            if (!file) return null;
            const audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
            const rate = audio.sampleRate;
            return { rate, samples: Array.from(audio.getChannelData(0).subarray(Math.floor(from * rate), Math.floor(to * rate))) };
        },

        /**
         * For each time, a fingerprint of the preview frame's pixels (two 32-bit FNV-1a hashes) and the notes it drew:
         * the discrete things on it (tiles, count-in numbers, duration-fill steps, a title card). Under Reduce animation
         * a test checks that the same notes always make the same picture. It draws; nothing the project holds changes.
         */
        async frameFingerprints(times: number[]): Promise<{ print: string; notes: string }[]> {
            await imagesReady();
            const c = I.resultCanvas();
            const ctx = c.getContext('2d')!;
            const out: { print: string; notes: string }[] = [];
            for (const t of times) {
                const notes: string[] = [];
                I.setFrameNotes(notes);
                try { I.drawPreviewFrame(t); } finally { I.setFrameNotes(null); }
                const px = new Uint32Array(ctx.getImageData(0, 0, c.width, c.height).data.buffer);
                let a = 0x811c9dc5, b = 0x9747b28c;
                for (let i = 0; i < px.length; i++) { a = Math.imul(a ^ px[i], 16777619); b = Math.imul(b ^ px[i] ^ i, 2246822519); }
                out.push({ print: (a >>> 0).toString(16) + ':' + (b >>> 0).toString(16), notes: notes.join('|') });
            }
            return out;
        },

        /** Length of a progressive video, as renderProgressiveVideo works it out. */
        async progressiveDurationSec(): Promise<number> {
            const perfSec = await progressivePerformanceSec();
            return (S.scaffold.levelCount + 1) * (PROGRESSIVE_TITLE_SEC + perfSec);
        },

        // ---- State accessors (plain JSON) ----

        getView: () => ({
            view: S.currentView, mode: S.mode, page: S.currentPageIndex, title: S.songTitle,
        }),
        getPages: () => S.pages.map((p) => ({
            width: p.width, height: p.height, sequence: [...(p.sequence || [])],
            tiles: p.symbols.map((t) => ({
                x: t.x, y: t.y, width: t.width, height: t.height,
                direction: t.direction || '', custom: !!t.customImage,
            })),
        })),
        /** How much wider than its PDF's own page area each page is read (src/project/page-box.ts): null for a page that is not. */
        getPageBoxes: () => S.pages.map((p) => (p.source?.pageBox ? { ...p.source.pageBox } : null)),
        /**
         * Each page's picture as the project holds it: its size, and the SHA-256 of its pixels (RGBA). Not a state
         * accessor: a picture is the same after a save and a reopen only where it is drawn from the same part of the
         * same file.
         */
        async pageHashes(): Promise<{ width: number; height: number; sha256: string }[]> {
            const out = [];
            for (const p of S.pages) {
                const image = p.image as HTMLImageElement;
                const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(image, 0, 0);
                const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', ctx.getImageData(0, 0, canvas.width, canvas.height).data));
                out.push({ width: canvas.width, height: canvas.height, sha256: [...digest].map((b) => b.toString(16).padStart(2, '0')).join('') });
            }
            return out;
        },
        /** Whether each tile keeps its picture's shape when resized (runtime only, so not part of getPages' committed states). */
        getKeepShape: () => S.pages.map((p) => p.symbols.map((t) => t.keepShape !== false)),
        /** Each tile's own picture (its address, a data URL for a card), or null for a tile cut from the page. Not a state accessor. */
        getTilePictures: () => S.pages.map((p) => p.symbols.map((t) => (t.customImage ? (t.customImage as HTMLImageElement).src : null))),
        getFiles: () => ({
            pdf: S.files.pdf?.name ?? null,
            images: S.files.images.map((f) => f.name),
            vocal: S.files.audioVocal?.name ?? null,
            backing: S.files.audioBacking?.name ?? null,
        }),
        getOrder: () => ({
            steps: S.globalSequence.map((s) => ({ page: s.page, sym: s.sym })),
            count: S.symbols.length,
        }),
        /**
         * Which source tile each entry of the flat list is: its page and its place
         * on that page. Not a state accessor, so the committed expected states
         * don't list it.
         */
        getFlatSources: () => S.symbols.map((s) => ({ page: s.pageIndex, x: s.x, y: s.y })),
        /**
         * The ids the project carries: each page's tile ids, each step's id, and
         * the step id each flat entry points back to. Not a state accessor, so the
         * committed expected states don't list it.
         */
        getIds: () => ({
            tiles: S.pages.map((p) => p.symbols.map((t) => t.id ?? '')),
            steps: S.globalSequence.map((s) => s.id ?? ''),
            flat: S.symbols.map((s) => s.occurrenceId ?? ''),
            counters: { tile: S.ids.tile, occurrence: S.ids.occurrence },
        }),
        /**
         * What the open project says it was made from, and what is held to check
         * it against: the board each page names (by content), what an opened file
         * said, and every original held (by id, kind, size and the name it came
         * with). Not a state accessor, so the committed expected states don't list it.
         */
        getSources: () => ({
            pages: S.pages.map((p) => (p.source ? { ...p.source } : null)),
            origin: clone(S.origin),
            held: I.assets.list().map((a) => ({ id: a.id, kind: a.kind, size: a.size, name: a.name ?? '' })),
        }),
        getTimings: () => S.symbols.map((s) => ({
            start: s.startTime ?? 0, end: s.endTime ?? 0, direction: s.direction ?? '',
        })),
        getStyle: (): StyleConfig => clone(S.styleConfig),
        getStages: (): { config: ScaffoldConfig; steps: number[]; tiles: number[] } => ({
            config: clone(S.scaffold),
            steps: S.globalSequence.map((s) => s.removalLevel ?? 0),
            tiles: S.symbols.map((s) => s.removalLevel ?? 0),
        }),
        getRound: () => ({
            start: S.round.start, end: S.round.end,
            enabled: S.styleConfig.roundEnabled, voices: S.styleConfig.roundVoices,
            gap: S.styleConfig.roundGap, countdown: S.styleConfig.roundCountdown,
            countInBeats: S.styleConfig.roundCountInBeats,
        }),
        getCanon: () => {
            const c = S.styleConfig;
            return {
                enabled: c.canonEnabled, voices: c.canonVoices, entries: [...c.canonEntries],
                phrasesEnabled: c.canonPhrasesEnabled, starts: [...c.canonStarts], ends: [...c.canonEnds],
                loopStart: c.canonLoopStart, loopEnd: c.canonLoopEnd, loopRepeats: c.canonLoopRepeats,
                unisonFinish: c.canonUnisonFinish, countdown: c.canonCountdown, countInBeats: c.canonCountInBeats,
            };
        },
        /** The project's own timing: the picture timing, and the backing track's correction where the project holds one (as its file would). */
        getTiming: () => ({ latencyOffset: S.interaction.latencyOffset, ...(S.alignment ? { alignment: S.alignment } : {}) }),
        /**
         * The backing track against the full track: whether the project has the two to compare, where the check is and
         * what it found, the correction the project holds for the two tracks held (`held`), whether a Backing video would
         * be made with it now (`inForce`), and what the panel has in hand. It reads; nothing changes.
         */
        getAlignment: async () => {
            const v = I.alignment.view();
            const panel = I.alignment.panel();
            const c = v.check;
            return {
                applies: v.applies,
                phase: v.phase,
                check: c ? {
                    status: c.status, reason: c.reason ?? null, offsetSec: c.offsetSec, driftPpm: c.driftPpm, confidence: c.confidence,
                    levelDb: c.levelDb, ranges: c.ranges, fullSec: c.fullSec, advice: adviceFor(c),
                } : null,
                held: v.held,
                project: S.alignment,
                auto: v.auto,
                inForce: await I.alignment.inForce(),
                open: panel?.isOpen() ?? false,
                working: panel?.working() ?? null,
            };
        },
        /** What the panel's listening loop is doing. */
        getAlignLoop: () => I.alignment.panel()?.loop() ?? null,
        /** Compare the two tracks held now, as opening the Result view does, and wait for the answer. */
        alignRefresh: async () => {
            await I.alignment.refresh();
        },
        /** Let go of the check on hand and compare the two tracks again, as a check that failed is tried again when the view is next opened. */
        alignRecheck: async () => {
            I.alignment.forget();
            await I.alignment.refresh();
        },
        /**
         * The song's versions: whether the project has any, the Reduced vocal it holds (as its file would), whether
         * its two tracks may be mixed now (with the gain and the place the mix would use, or why not), and whether
         * the panel is open. It reads; nothing changes.
         */
        getVersions: () => {
            const v = I.versions.view();
            return { applies: v.applies, project: S.versions, reduced: v.reduced, open: I.versions.panel()?.isOpen() ?? false };
        },
        /** The versions the project holds beyond its two tracks, as its file would: the Reduced vocal's level, or null. */
        getSongVersions: () => S.versions,
        /**
         * What looking round the Upload view's PDF came to: whether it is still looking, what was found on each page,
         * and whether the teacher has chosen the whole sheet. Null before the Upload view is set up.
         */
        getSheetOffer: () => I.sheetOffer()?.state() ?? null,
        /** What the Reduced vocal panel's listening loop is doing. */
        getVersionsHear: () => I.versions.panel()?.hear() ?? null,
        /**
         * The Reduced vocal's sound exactly as an export hands it to the encoder, with the two tracks decoded at `rate`:
         * its shape, its peak, and `seconds` of its first channel from each of `from` (32-bit samples, base64). Where
         * the app refuses to make it, what it refused with.
         */
        getReducedSound: async (rate: number, from: number[], seconds: number) => {
            let sound: AudioBuffer;
            try {
                sound = await I.versions.sound(new OfflineAudioContext(1, 1, rate));
            } catch (e) {
                return { ok: false as const, kind: failureKind(e), cause: e instanceof ExportFailure ? String(e.cause) : String(e) };
            }
            const first = sound.getChannelData(0);
            let peak = 0;
            for (let ch = 0; ch < sound.numberOfChannels; ch++) {
                const data = sound.getChannelData(ch);
                for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
            }
            const parts = from.map((at) => {
                const start = Math.round(at * sound.sampleRate);
                const bytes = new Uint8Array(first.slice(start, start + Math.round(seconds * sound.sampleRate)).buffer);
                let text = '';
                for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                return btoa(text);
            });
            return { ok: true as const, sampleRate: sound.sampleRate, channels: sound.numberOfChannels, length: sound.length, peak, parts };
        },
        /** Selection, zoom, recording and picker state: what the UI is doing now. */
        getUi: () => {
            const i = S.interaction;
            return {
                ...I.ui(),
                selected: [...i.selectedIndices].sort((a, b) => a - b),
                dragAction: i.dragAction, isDragging: i.isDragging,
                zoomLevel: i.zoomLevel, timelineZoom: i.timelineZoom,
                selectedSyncIndex: i.selectedSyncIndex, syncScrollX: i.syncScrollX,
                isRecordingSync: S.isRecordingSync, currentSyncIndex: S.currentSyncIndex,
                currentPageIndex: S.currentPageIndex,
            };
        },
        /** Whether each original held still hashes to its id: nothing has changed a byte of it. */
        verifyAssets: async (): Promise<{ id: string; ok: boolean }[]> =>
            Promise.all(I.assets.list().map(async (a) => ({ id: a.id, ok: await I.assets.verify(a.id) }))),
        /** Let go of every step's picture made; they are made again when they are next needed. */
        forgetTileCache: () => I.tilePictures.forget(),
        /** For each step's picture, made if need be: SHA-256 of its pixels (RGBA), by image key. */
        async tileHashes(): Promise<Record<string, string>> {
            await I.tilePictures.prepareAll();
            const out: Record<string, string> = {};
            for (const key of I.tilePictures.keys()) {
                if (!key || out[key]) continue;
                const image = I.tilePictures.imageOf(key);
                if (!image) continue;
                const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(image, 0, 0);
                const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels));
                out[key] = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
            }
            return out;
        },
        /** The steps' pictures: each step's image key, what the cache holds and shows, its counts, and undo's pictures. */
        getTileCache: () => ({
            keys: I.tilePictures.keys(),
            held: I.tilePictures.held(),
            shown: I.tilePictures.shown(),
            exporting: I.tilePictures.exporting(),
            stats: I.tilePictures.stats(),
            undoPictures: I.tilePictures.undoPictures(),
        }),
        /**
         * The sharp tile pictures (slice B2): the cache's counts, the keys held now, how many pictures the last plan made
         * smaller than drawn (to keep within the budget), and how many board PDFs are open to draw them from.
         */
        getSharpPictures: () => I.sharpPictures.stats(),
        /**
         * Note every tile drawn from now on (true), or stop and return the notes (false): which step, what it was drawn
         * from ('pdf' or 'picture': a sharp picture; 'page': cut from its page; 'own': its own picture at its box's
         * size), the size drawn and the size of the picture drawn from.
         */
        logTileDraws: (on: boolean) => I.sharpPictures.log(on),
        getPreview: () => ({
            playing: S.preview.isPlaying,
            time: I.previewTime(),
            loadedImages: I.tilePictures.ready(),
            tiles: S.symbols.length,
            canvas: { w: I.resultCanvas().width, h: I.resultCanvas().height },
        }),
    };

    (window as any).__seesongTest = api;
    return api;
}

export type SeeSongTestApi = ReturnType<typeof installTestHooks>;
