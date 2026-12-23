// Reference projects, built through the app the way a teacher builds one.
//
// A spec (test/fixtures/projects/<name>.json) names a generated board and song
// and the choices to make. buildProject() drives the real UI: the file picker,
// Create, the Define and Order canvases, tap recording, the stage buttons and
// the Result controls. Nothing is written into app state directly, so a project
// built here is one the app itself made.
//
// Conventions in specs: pages, tiles and steps are counted from 1, as a teacher
// counts them. "2:5" is page 2, tile 5 (detected reading order); "1:1-9" is
// tiles 1 to 9 of page 1. Steps are positions in the reading order.

import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import { hook, openApp } from './app';
import { boardFiles, createProject, defineCanvasReady, fixtureFile, manifest, PRIVATE, PRIVATE_DIR, ROOT, uploadFiles } from './fixtures';
import { revealSettings } from './settings';

export type MaskMode = 'symbol' | 'word' | 'alternate' | 'blank';

export interface ProjectSpec {
    name: string;
    description: string;
    title: string;
    mode: 'karaoke' | 'board';
    /** A board in the fixture manifest (karaoke mode). */
    board?: string;
    /** Board files by name, instead of `board`: a generated fixture, or (private runs) a file under test/private. */
    boardFiles?: string[];
    /** For a PDF that keeps artwork outside its pages: the answer to give when the app asks which to use (KD55). */
    sheet?: 'page' | 'whole';
    audio?: { full?: string; backing?: string };
    /**
     * Swap the two tracks on the Upload view, by pressing one track's card and then the other's. A file is taken for
     * the backing track by its name, so this is how a file named as one is made the other.
     */
    swapTracks?: boolean;
    /** The song whose word onsets give the tap times. */
    song?: string;
    /** Explicit tap times instead of `song` (N + 1 values for N steps): private runs. */
    taps?: number[];
    /** The reading order. Empty: none is drawn and the song plays every tile, page by page. */
    order?: string[];
    customPictures?: { tile: string; file: string }[];
    /**
     * Tiles whose boxes are made another shape in the Define view, before the order is drawn: the bottom right corner
     * dragged until the box is this share of its width, or of its height (0.5 is half).
     */
    resize?: { tile: string; width?: number; height?: number }[];
    /** Board mode: tiles added to the blank page, in order. */
    boardTiles?: ({ picture: string } | { empty: true })[];
    stages?: {
        enabled: boolean;
        count: number;
        modes: MaskMode[];
        /** Stage number -> steps hidden from that stage on. */
        assign?: Record<string, number[]>;
    };
    round?: { voices: number; gapSec: number; countdown: boolean; countInBeats: number; from: number; to: number };
    canon?: {
        voices: number;
        /** For each following voice, the leader's step on which it enters. */
        entries: number[];
        /** For each following voice, the first and last step it sings (null = to the end). */
        phrases?: { starts: number[]; ends: (number | null)[] };
        loop?: { from: number; to: number; repeats: number };
        unisonFinish: boolean;
        countdown: boolean;
        countInBeats: number;
    };
}

const SPEC_DIR = PRIVATE ? path.join(PRIVATE_DIR, 'projects') : path.join(ROOT, 'test/fixtures/projects');

/** Every reference project, by name. */
export function specNames(): string[] {
    if (!fs.existsSync(SPEC_DIR)) return [];
    return fs.readdirSync(SPEC_DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

export function loadSpec(name: string): ProjectSpec {
    const spec = JSON.parse(fs.readFileSync(path.join(SPEC_DIR, `${name}.json`), 'utf8'));
    return { name, ...spec };
}

/** A file named in a spec: a generated fixture, or (private runs) a file in test/private. */
function specFile(rel: string): string {
    if (PRIVATE) {
        const p = path.join(PRIVATE_DIR, rel);
        if (fs.existsSync(p)) return p;
    }
    return fixtureFile(rel);
}

/** "1:1-9" style references, expanded to 0-based {page, tile} steps. */
export function expandOrder(order: string[]): { page: number; tile: number }[] {
    return order.flatMap((ref) => {
        const m = /^(\d+):(\d+)(?:-(\d+))?$/.exec(ref);
        if (!m) throw new Error(`bad order reference "${ref}"`);
        const page = Number(m[1]) - 1, from = Number(m[2]), to = Number(m[3] ?? m[2]);
        return Array.from({ length: to - from + 1 }, (_, i) => ({ page, tile: from - 1 + i }));
    });
}

function tileRef(ref: string): { page: number; tile: number } {
    const steps = expandOrder([ref]);
    if (steps.length !== 1) throw new Error(`"${ref}" must name one tile`);
    return steps[0];
}

/**
 * Tap targets for N steps (N + 1 values): step k starts at the song's k-th word
 * onset; the last step ends one onset interval after it starts. N is the length of
 * the drawn order, or, for a project with no order drawn, the number of tiles
 * (the song then plays every tile, page by page).
 */
export function tapTargets(spec: ProjectSpec, steps = expandOrder(spec.order!).length): number[] {
    const n = steps;
    if (spec.taps) {
        if (spec.taps.length !== n + 1) throw new Error(`${spec.name}: ${n} steps need ${n + 1} tap times`);
        return spec.taps;
    }
    const song = manifest().songs[spec.song!];
    if (n > song.onsets.length) throw new Error(`${spec.name}: ${n} steps but ${spec.song} has ${song.onsets.length} onsets`);
    const starts = song.onsets.slice(0, n);
    return [...starts, +(starts[n - 1] + song.every).toFixed(3)];
}

/** Reaction allowance subtracted from every tap (handleSyncTapAction), at speed 1. */
const TAP_ALLOWANCE_SEC = 0.15;

const MODE_LABELS: Record<MaskMode, string> = {
    symbol: 'Picture only', word: 'Word only', alternate: 'Alternate', blank: 'Blank tile',
};

async function waitForView(page: Page, view: string): Promise<void> {
    await page.waitForFunction((v) => (window as any).__seesongTest.getView().view === v, view, { timeout: 30_000 });
}

/** Click the centre of a tile on a canvas that shows the whole page (Define, Order). */
async function clickTile(page: Page, canvas: string, pageIndex: number, tile: number): Promise<void> {
    const pages = await hook(page, 'getPages');
    const t = pages[pageIndex].tiles[tile];
    if (!t) throw new Error(`page ${pageIndex + 1} has no tile ${tile + 1}`);
    const box = await page.locator(canvas).boundingBox();
    const k = box!.width / pages[pageIndex].width;
    await page.locator(canvas).click({ position: { x: (t.x + t.width / 2) * k, y: (t.y + t.height / 2) * k } });
}

/** Move the Define or Order view to a page with its own page buttons. */
async function goToPage(page: Page, target: number, prev: string, next: string): Promise<void> {
    for (let guard = 0; guard < 50; guard++) {
        const { page: current } = await hook(page, 'getView');
        if (current === target) return;
        await page.locator(current < target ? next : prev).click();
    }
    throw new Error(`could not reach page ${target + 1}`);
}

async function buildBoardMode(page: Page, spec: ProjectSpec): Promise<void> {
    await page.locator('#btn-create-board').click();
    await waitForView(page, 'define-symbols-view');
    await page.evaluate(() => new Promise((r) => setTimeout(r, 150)));
    await defineCanvasReady(page);
    for (const t of spec.boardTiles ?? []) {
        // A click on an empty part of the page clears the selection, so an upload
        // adds a new tile instead of replacing the selected one.
        await page.locator('#define-canvas').click({ position: { x: 4, y: 4 } });
        const before = (await hook(page, 'getPages'))[0].tiles.length;
        if ('picture' in t) await page.locator('#input-upload-symbol').setInputFiles(specFile(t.picture));
        else await page.locator('#btn-add-tile').click();
        await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(before + 1);
    }
}

async function addCustomPictures(page: Page, spec: ProjectSpec): Promise<void> {
    for (const { tile, file } of spec.customPictures ?? []) {
        const ref = tileRef(tile);
        await goToPage(page, ref.page, '#btn-prev-page', '#btn-next-page');
        await clickTile(page, '#define-canvas', ref.page, ref.tile);
        await page.locator('#input-upload-symbol').setInputFiles(specFile(file));
        await expect.poll(async () => (await hook(page, 'getPages'))[ref.page].tiles[ref.tile].custom).toBe(true);
    }
    await goToPage(page, 0, '#btn-prev-page', '#btn-next-page');
}

/** Give the tiles a spec names another shape, by dragging each one's bottom right corner. */
async function resizeTiles(page: Page, spec: ProjectSpec): Promise<void> {
    for (const { tile, width = 1, height = 1 } of spec.resize ?? []) {
        const ref = tileRef(tile);
        await goToPage(page, ref.page, '#btn-prev-page', '#btn-next-page');
        const shown = (await hook(page, 'getPages'))[ref.page];
        const t = shown.tiles[ref.tile];
        const canvas = page.locator('#define-canvas');
        await clickTile(page, '#define-canvas', ref.page, ref.tile);
        const k = (await canvas.boundingBox())!.width / shown.width;
        await canvas.hover({ position: { x: (t.x + t.width) * k, y: (t.y + t.height) * k } });
        // The canvas may have been scrolled into view by the hover: where it is now.
        const box = (await canvas.boundingBox())!;
        await page.mouse.down();
        await page.mouse.move(box.x + (t.x + t.width * width) * k, box.y + (t.y + t.height * height) * k, { steps: 4 });
        await page.mouse.up();
        await expect.poll(async () => {
            const now = (await hook(page, 'getPages'))[ref.page].tiles[ref.tile];
            return [now.width / t.width, now.height / t.height].map((share) => +share.toFixed(1));
        }, { message: `tile ${tile} is ${width} of its width and ${height} of its height` }).toEqual([+width.toFixed(1), +height.toFixed(1)]);
    }
    if (spec.resize?.length) await goToPage(page, 0, '#btn-prev-page', '#btn-next-page');
}

async function setOrder(page: Page, spec: ProjectSpec): Promise<void> {
    await page.locator('#btn-goto-order').click();
    await waitForView(page, 'order-view');
    // setupOrderView runs 50 ms after the switch and sizes the canvas to the
    // container. The page indicator can't show that: its HTML already says
    // "Page 1 / 1".
    await page.waitForFunction(() => {
        const c = document.getElementById('order-canvas') as HTMLCanvasElement | null;
        const box = document.getElementById('order-canvas-container');
        return !!c && !!box && box.clientWidth > 0 && Math.abs(c.width - box.clientWidth) <= 1;
    });
    await expect(page.locator('#order-page-indicator')).toHaveText(/^Page 1 \//);
    await goToPage(page, 0, '#btn-order-prev-page', '#btn-order-next-page');
    const steps = expandOrder(spec.order!);
    for (const [i, step] of steps.entries()) {
        await goToPage(page, step.page, '#btn-order-prev-page', '#btn-order-next-page');
        await clickTile(page, '#order-canvas', step.page, step.tile);
        await expect.poll(async () => (await hook(page, 'getOrder')).steps.length).toBe(i + 1);
    }
    expect((await hook(page, 'getOrder')).steps).toEqual(steps.map((s) => ({ page: s.page, sym: s.tile })));
    await page.locator('#btn-finish-order').click();
    await waitForView(page, 'sync-view');
}

/**
 * Record timings with exact taps: N + 2 presses for N steps. The first press
 * starts the song; before each later press the song is paused and its clock set
 * so that the stored time (clock - 0.15 s at speed 1) is the target.
 */
async function recordTaps(page: Page, spec: ProjectSpec): Promise<void> {
    const steps = spec.order!.length > 0
        ? expandOrder(spec.order!).length
        : (await hook(page, 'getPages')).reduce((n, p) => n + p.tiles.length, 0);
    const targets = tapTargets(spec, steps);
    const rate = await page.evaluate(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).playbackRate);
    expect(rate, 'taps are recorded at speed 1').toBe(1);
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
        }, t + TAP_ALLOWANCE_SEC);
        await button.click();
    }
    // Chromium keeps a media element's clock in whole microseconds, so a stored
    // time can differ from its target by up to 1 us.
    const timings = await hook(page, 'getTimings');
    expect(timings.length).toBe(targets.length - 1);
    timings.forEach((tm, i) => {
        expect(Math.abs(tm.start - targets[i]), `step ${i + 1} start`).toBeLessThan(2e-6);
        expect(Math.abs(tm.end - targets[i + 1]), `step ${i + 1} end`).toBeLessThan(2e-6);
    });
}

async function setStages(page: Page, spec: ProjectSpec): Promise<void> {
    const st = spec.stages;
    if (!st) return;
    const enabled = page.locator('#scaffold-enabled');
    if (!(await enabled.isChecked())) await enabled.check();
    let { config } = await hook(page, 'getStages');
    if (config.levelCount > st.count) {
        throw new Error(`${spec.name}: the app starts with ${config.levelCount} stages and has no control to remove one`);
    }
    while (config.levelCount < st.count) {
        await page.locator('#scaffold-add-level').click();
        ({ config } = await hook(page, 'getStages'));
    }
    for (let level = 1; level <= st.count; level++) {
        const arm = page.locator('#scaffold-level-buttons button').nth(level - 1);
        await arm.click();                                     // arm: assignment and the mode picker act on this stage
        await expect(arm).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#scaffold-mode-buttons button', { hasText: MODE_LABELS[st.modes[level - 1]] }).click();
        for (const step of st.assign?.[String(level)] ?? []) {
            await page.locator('#symbol-nav-strip .nav-symbol-item').nth(step - 1).click();
        }
        await arm.click();                                     // disarm
        await expect(arm).toHaveAttribute('aria-pressed', 'false');
    }
    await page.locator('#scaffold-preview-buttons button', { hasText: 'Full support' }).click();
    if (!st.enabled) await enabled.uncheck();

    const got = await hook(page, 'getStages');
    expect(got.config.enabled).toBe(st.enabled);
    expect(got.config.levelCount).toBe(st.count);
    expect(got.config.levelModes.slice(0, st.count)).toEqual(st.modes);
    expect(got.config.previewLevel).toBe(0);
    const want = got.tiles.map(() => 0);
    for (const [level, steps] of Object.entries(st.assign ?? {})) for (const s of steps) want[s - 1] = Number(level);
    expect(got.tiles).toEqual(want);
}

async function segPick(page: Page, key: string, value: number): Promise<void> {
    await page.locator(`.seg-group[data-style="${key}"] button[data-value="${value}"]`).click();
}

async function setRound(page: Page, spec: ProjectSpec): Promise<void> {
    const r = spec.round;
    if (!r) return;
    await page.locator('#style-round-enabled').check();
    await segPick(page, 'roundVoices', r.voices);
    // The gap slider is live only while no loop phrase is marked, so set it first.
    await page.locator('#style-round-gap').fill(String(r.gapSec));
    await page.locator('#style-round-countdown').setChecked(r.countdown);
    if (r.countdown) await page.locator('#style-round-countin').selectOption(String(r.countInBeats));
    const strip = page.locator('#round-pick-strip .trigger-tile');
    await strip.nth(r.from - 1).click();
    await strip.nth(r.to - 1).click();
    expect(await hook(page, 'getRound')).toEqual({
        start: r.from - 1, end: r.to - 1, enabled: true, voices: r.voices,
        gap: r.gapSec, countdown: r.countdown, countInBeats: r.countInBeats,
    });
}

async function setCanon(page: Page, spec: ProjectSpec): Promise<void> {
    const c = spec.canon;
    if (!c) return;
    await page.locator('#style-canon-enabled').check();
    await segPick(page, 'canonVoices', c.voices);
    const voice = (v: number) => page.locator('#canon-voice-buttons button', { hasText: `Voice ${v}` });
    for (const [i, step] of c.entries.entries()) {
        await voice(i + 2).click();
        await page.locator('#canon-pick-strip .trigger-tile').nth(step - 1).click();
    }
    if (c.phrases) {
        await page.locator('#style-canon-phrases').check();
        for (const [i, start] of c.phrases.starts.entries()) {
            await voice(i + 2).click();
            const strip = page.locator('#canon-phrase-strip .trigger-tile');
            await strip.nth(start - 1).click();
            const end = c.phrases.ends[i];
            if (end !== null) await strip.nth(end - 1).click();
        }
    }
    if (c.loop) {
        const strip = page.locator('#canon-loop-strip .trigger-tile');
        await strip.nth(c.loop.from - 1).click();
        await strip.nth(c.loop.to - 1).click();
        await segPick(page, 'canonLoopRepeats', c.loop.repeats);
    }
    await page.locator('#style-canon-unison').setChecked(c.unisonFinish);
    await page.locator('#style-canon-countdown').setChecked(c.countdown);
    if (c.countdown) await page.locator('#style-canon-countin').selectOption(String(c.countInBeats));

    // The app keeps a slot for each of voices 2-4 whatever the voice count, so
    // only the slots of voices in use are compared.
    const got = await hook(page, 'getCanon');
    expect(got).toMatchObject({
        enabled: true, voices: c.voices,
        unisonFinish: c.unisonFinish, countdown: c.countdown, countInBeats: c.countInBeats,
    });
    expect(got.entries.slice(0, c.entries.length)).toEqual(c.entries.map((s) => s - 1));
    if (c.phrases) {
        expect(got.phrasesEnabled).toBe(true);
        expect(got.starts.slice(0, c.phrases.starts.length)).toEqual(c.phrases.starts.map((s) => s - 1));
        expect(got.ends.slice(0, c.phrases.ends.length)).toEqual(c.phrases.ends.map((e) => (e === null ? -1 : e - 1)));
    }
    if (c.loop) {
        expect(got).toMatchObject({ loopStart: c.loop.from - 1, loopEnd: c.loop.to - 1, loopRepeats: c.loop.repeats });
    }
}

/**
 * Build a reference project through the UI, from a fresh page load, and leave the
 * app on the Result view (karaoke) or the Define view (board mode).
 */
export async function buildProject(page: Page, specOrName: ProjectSpec | string): Promise<ProjectSpec> {
    const spec = typeof specOrName === 'string' ? loadSpec(specOrName) : specOrName;
    await openApp(page);
    await page.locator('#input-song-title').fill(spec.title);

    if (spec.mode === 'board') {
        await buildBoardMode(page, spec);
        return spec;
    }

    const audio = [spec.audio?.full, spec.audio?.backing].filter((f): f is string => !!f).map(specFile);
    const board = spec.boardFiles ? spec.boardFiles.map(specFile) : boardFiles(spec.board!);
    await uploadFiles(page, [...board, ...audio]);
    if (spec.swapTracks) {
        const before = await hook(page, 'getFiles');
        await page.locator('#card-vocal').click();
        await page.locator('#card-backing').click();
        await expect.poll(async () => { const f = await hook(page, 'getFiles'); return [f.vocal, f.backing]; }, { message: 'the two tracks have changed places' })
            .toEqual([before.backing, before.vocal]);
    }
    await createProject(page, spec.sheet);
    await addCustomPictures(page, spec);
    await resizeTiles(page, spec);
    await setOrder(page, spec);
    await recordTaps(page, spec);
    await setStages(page, spec);
    await page.locator('#btn-finish-sync').click();
    await waitForView(page, 'result-view');
    // The Result view starts with its settings shut; open them for the Round and Canon controls.
    await revealSettings(page);
    await setRound(page, spec);
    await setCanon(page, spec);
    // The Result view loads its tile pictures after it opens (setupResultView),
    // and drawing skips any tile whose picture hasn't arrived. imagesReady only
    // decodes the pictures already loaded, so wait for every one first.
    await expect.poll(async () => {
        const p = await hook(page, 'getPreview');
        return p.tiles > 0 && p.loadedImages === p.tiles;
    }, { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => (window as any).__seesongTest.imagesReady());
    // A project with two tracks has them compared as the Result view opens, in a Worker. A test begins once that has
    // answered, so none of it is still running under what the test does or times. (A build from before the check,
    // which the benchmarks can be run against, has no such hook.)
    await expect.poll(() => page.evaluate(async () => {
        const hooks = (window as any).__seesongTest;
        return hooks.getAlignment ? (await hooks.getAlignment()).phase : 'none';
    }), { message: 'the check of the two tracks has answered', timeout: 60_000 }).not.toBe('checking');
    return spec;
}
