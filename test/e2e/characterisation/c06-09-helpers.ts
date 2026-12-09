// Shared steps for the Order, round-loop, Sync and Stages characterisation
// suites (rows 6-9). Everything goes through the real UI; app state is read
// through the test hook only.

import type { Locator, Page } from '@playwright/test';
import { expect } from '../support/test';
import { hook, openApp } from '../support/app';
import { boardFiles, createProject, defineCanvasReady, fixtureFile, uploadFiles } from '../support/fixtures';
import { acceptDialog } from './upload-define-helpers';

/** The 8-second song: word onsets at 1, 2.5, 4 and 5.5 s. */
export const SONG8 = 'audio/song8-full-44k.wav';

/** Exact tap targets for four steps on song8: each step starts at a word onset. */
export const SONG8_TAPS = [1, 2.5, 4, 5.5, 7];

/** Reaction allowance the app subtracts from a tap at speed 1 (handleSyncTapAction). */
export const TAP_ALLOWANCE_SEC = 0.15;

/** Tiles 1-4 as timedProject records them on song8. */
export const SONG8_TIMINGS: [number, number][] = [[1, 2.5], [2.5, 4], [4, 5.5], [5.5, 7]];
export const UNTIMED4: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]];

/** The pink of the star in the generated pictures/custom-1.png. */
export const CUSTOM1_PINK = [204, 121, 167];

/** Upload a board and a song, press Create, and wait for the Define view. */
export async function freshProject(page: Page, board = 'a4p-4x4', song = SONG8): Promise<void> {
    await openApp(page);
    await uploadFiles(page, [...boardFiles(board), fixtureFile(song)]);
    await createProject(page);
}

export async function waitForView(page: Page, view: string): Promise<void> {
    await expect.poll(async () => (await hook(page, 'getView')).view, { timeout: 30_000, intervals: [50, 100, 200] }).toBe(view);
}

/**
 * Wait for an element's own CSS animations to end (a view's 0.3 s fadeIn moves
 * it by up to 10 px). Infinite animations elsewhere (the recording pulse) are
 * not on these elements. An animation that is cancelled while this waits (the
 * view shown again, which restarts it) rejects its `finished`, so a cancelled
 * animation counts as over, and any that has started since is waited for too.
 */
export async function animationsDone(page: Page, selector: string): Promise<void> {
    await page.locator(selector).evaluate(async (el) => {
        for (;;) {
            const live = el.getAnimations().filter((a) => a.playState === 'running');
            if (!live.length) return;
            await Promise.all(live.map((a) => a.finished.catch(() => undefined)));
        }
    });
}

// ---- Order view ----------------------------------------------------------

/**
 * Wait until the Order view is open and setupOrderView (run 50 ms after the
 * switch) has sized the canvas and rendered the strip. The view's own 0.3 s
 * fadeIn ends after that timer, so waiting for it also covers re-entries,
 * where the canvas size and the strip are already right from the last visit.
 */
export async function orderReady(page: Page): Promise<void> {
    await waitForView(page, 'order-view');
    await animationsDone(page, '#order-view');
    await page.waitForFunction(() => {
        const c = document.getElementById('order-canvas') as HTMLCanvasElement | null;
        const box = document.getElementById('order-canvas-container');
        const strip = document.getElementById('order-sequence-strip');
        return !!c && !!box && box.clientWidth > 0 && Math.abs(c.width - box.clientWidth) <= 1
            && !!strip?.querySelector(':scope > .seq-empty, :scope > .order-sequence-item');
    });
}

/** Define -> Order with the "Next" button. */
export async function openOrder(page: Page): Promise<void> {
    await page.locator('#btn-goto-order').click();
    await orderReady(page);
}

/** Click the centre of tile `tile` (0-based, detected order) of the page shown on the Order canvas. */
export async function tapTile(page: Page, tile: number): Promise<void> {
    const { page: shown } = await hook(page, 'getView');
    const p = (await hook(page, 'getPages'))[shown];
    const t = p.tiles[tile];
    if (!t) throw new Error(`page ${shown + 1} has no tile ${tile + 1}`);
    const canvas = page.locator('#order-canvas');
    const box = (await canvas.boundingBox())!;
    const kx = box.width / p.width, ky = box.height / p.height;
    await canvas.click({ position: { x: (t.x + t.width / 2) * kx, y: (t.y + t.height / 2) * ky } });
}

/** Tap tiles on the shown page, checking that each tap adds one step. */
export async function tapTiles(page: Page, tiles: number[]): Promise<void> {
    for (const tile of tiles) {
        const before = (await hook(page, 'getOrder')).steps.length;
        await tapTile(page, tile);
        await expect.poll(async () => (await hook(page, 'getOrder')).steps.length).toBe(before + 1);
    }
}

/** The reading order as "page:tile" strings, counted from 1 (as in the reference specs). */
export async function orderRefs(page: Page): Promise<string[]> {
    return (await hook(page, 'getOrder')).steps.map((s) => `${s.page + 1}:${s.sym + 1}`);
}

export const stripItems = (page: Page): Locator => page.locator('#order-sequence-strip .order-sequence-item');

/** One of a strip item's controls: '＋' (insert), '‹', '×' or '›'. */
export function stripButton(item: Locator, which: '＋' | '‹' | '×' | '›'): Locator {
    return item.locator('.seq-controls .seq-btn').nth(['＋', '‹', '×', '›'].indexOf(which));
}

/** Text of every strip item's number badge. */
export async function stripNumbers(page: Page): Promise<string[]> {
    return stripItems(page).locator('.number-badge').allTextContents();
}

/** The src of each strip item's thumbnail. */
export async function stripThumbs(page: Page): Promise<string[]> {
    return stripItems(page).locator('img').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src));
}

/** The colour at the centre of a strip item's thumbnail. */
export async function thumbCentre(item: Locator): Promise<number[]> {
    return item.locator('img').evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data;
        return [d[0], d[1], d[2]];
    });
}

/** The largest difference between two colours in any channel. */
export const colourDistance = (a: number[], b: number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

/**
 * The colour of the Order canvas at the middle of a tile's left edge, where
 * drawOrderCanvas strokes ordered tiles with a 3 px #4f46e5 outline.
 */
export async function orderOutline(page: Page, tile: number): Promise<number[]> {
    const { page: shown } = await hook(page, 'getView');
    const p = (await hook(page, 'getPages'))[shown];
    const t = p.tiles[tile];
    return page.locator('#order-canvas').evaluate((c: HTMLCanvasElement, at) => {
        const k = c.width / at.pageWidth;
        const d = c.getContext('2d')!.getImageData(Math.round(at.x * k), Math.round(at.y * k), 1, 1).data;
        return [d[0], d[1], d[2]];
    }, { pageWidth: p.width, x: t.x, y: t.y + t.height / 2 });
}

/** Order -> Sync with "Next: Sync Timing" (no confirmation expected). */
export async function finishOrder(page: Page): Promise<void> {
    await page.locator('#btn-finish-order').click();
    await syncReady(page);
}

/** Mark the round loop in the Order view: toggle on, click two strip items, toggle off. */
export async function markOrderLoop(page: Page, start: number, end: number): Promise<void> {
    const toggle = page.locator('#btn-order-loop-toggle');
    await toggle.click();
    await stripItems(page).nth(start).click();
    await stripItems(page).nth(end).click();
    await toggle.click();
}

/** The round loop as [start, end] step positions (-1 when not set). */
export async function loopBounds(page: Page): Promise<number[]> {
    const r = await hook(page, 'getRound');
    return [r.start, r.end];
}

/** Which loop class each strip or nav item carries, by index ('' for none). */
export function loopClasses(items: Locator): Promise<string[]> {
    return items.evaluateAll((els) => els.map((e) =>
        ['loop-start', 'loop-mid', 'loop-end'].find((c) => e.classList.contains(c)) ?? ''));
}

// ---- Define view (only what the Order thumbnails need) --------------------

/** Order -> Define with the Back button, once the Define canvas is sized. */
export async function backToDefine(page: Page): Promise<void> {
    await page.locator('#btn-back-to-define').click();
    await waitForView(page, 'define-symbols-view');
    await animationsDone(page, '#define-symbols-view');
    await defineCanvasReady(page);
}

/** A point of the shown page (page units) as a position on the Define canvas. */
async function definePoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
    const { page: shown } = await hook(page, 'getView');
    const p = (await hook(page, 'getPages'))[shown];
    const box = (await page.locator('#define-canvas').boundingBox())!;
    const k = box.width / p.width;
    return { x: x * k, y: y * k };
}

/** Click a point of the shown page on the Define canvas. */
export async function defineClick(page: Page, x: number, y: number): Promise<void> {
    await page.locator('#define-canvas').click({ position: await definePoint(page, x, y) });
}

/** Drag on the Define canvas between two points of the shown page (page units). */
export async function defineDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
    const canvas = page.locator('#define-canvas');
    const a = await definePoint(page, from.x, from.y);
    const b = await definePoint(page, to.x, to.y);
    await canvas.hover({ position: a });
    const box = (await canvas.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 4 });
    await page.mouse.up();
}

/** Select one tile of the shown page in the Define view and give it a picture with Upload Image. */
export async function replacePicture(page: Page, tile: number, file: string): Promise<void> {
    // Upload Image is inside the "Add your own image as a tile" panel, which starts closed.
    const upload = page.locator('#btn-upload-symbol');
    if (!(await upload.isVisible())) {
        await page.locator('#define-symbols-view summary').filter({ hasText: 'Add your own image as a tile' }).click();
    }
    await expect(upload).toBeVisible();
    const { page: shown } = await hook(page, 'getView');
    const t = (await hook(page, 'getPages'))[shown].tiles[tile];
    await defineClick(page, t.x + t.width / 2, t.y + t.height / 2);
    const chooser = page.waitForEvent('filechooser');
    await upload.click();
    await (await chooser).setFiles(fixtureFile(file));
    await expect.poll(async () => (await hook(page, 'getPages'))[shown].tiles[tile].custom).toBe(true);
}

// ---- Sync view -----------------------------------------------------------

export async function syncReady(page: Page): Promise<void> {
    await waitForView(page, 'sync-view');
    await animationsDone(page, '#sync-view');
}

/** The Sync view's audio element (also the Result preview's clock). */
export async function syncAudio(page: Page): Promise<{ paused: boolean; time: number; rate: number }> {
    return page.evaluate(() => {
        const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
        return { paused: a.paused, time: a.currentTime, rate: a.playbackRate };
    });
}

/** Wait until the Sync song is really playing, so play() has settled (pausing earlier rejects it). */
export async function songPlaying(page: Page): Promise<void> {
    await page.waitForFunction(() => {
        const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
        return !a.paused && a.readyState >= 3 && a.currentTime > 0;
    });
}

/**
 * Wait until no recording runs, or until its song is really playing, so a
 * play() that the last key or click started has settled either way.
 */
export async function settleSync(page: Page): Promise<void> {
    await expect.poll(async () => {
        if (!(await hook(page, 'getUi')).isRecordingSync) return true;
        const a = await syncAudio(page);
        return !a.paused && a.time > 0;
    }).toBe(true);
}

/** Press 1 of a recording: start the song. */
export async function startRecording(page: Page): Promise<void> {
    await page.locator('#record-tap-button').click();
    await songPlaying(page);
}

/** Pause the song and set its clock: the moment the next tap is taken at. */
export async function setClock(page: Page, seconds: number): Promise<void> {
    await page.evaluate((t) => {
        const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
        a.pause();
        a.currentTime = t;
    }, seconds);
}

/**
 * One tap at a chosen clock: pause the song, set its clock, then press the
 * record button (or a key). Returns nothing; read the result with getTimings().
 */
export async function tapAt(page: Page, clock: number, press: 'click' | 'Space' | 'Enter' = 'click'): Promise<void> {
    await setClock(page, clock);
    if (press === 'click') await page.locator('#record-tap-button').click();
    else await page.keyboard.press(press);
}

/**
 * Record exact timings: N + 2 presses for N steps (as recordTaps in
 * support/project.ts). Each later press is made with the clock at
 * target + 0.15 s x speed, so the stored time is the target.
 */
export async function recordTaps(page: Page, targets: number[]): Promise<void> {
    const { syncPlaybackRate } = await hook(page, 'getUi');
    await startRecording(page);
    for (const t of targets) await tapAt(page, t + TAP_ALLOWANCE_SEC * syncPlaybackRate);
    await expect.poll(async () => (await hook(page, 'getUi')).isRecordingSync).toBe(false);
}

/**
 * Stored times as [start, end] pairs, rounded to 0.1 ms. Media time is kept in
 * whole microseconds and placeholder timings add float noise, so exact
 * comparisons would depend on both; 0.1 ms is far finer than any app step.
 */
export async function timings(page: Page): Promise<[number, number][]> {
    return (await hook(page, 'getTimings')).map((t) => [round4(t.start), round4(t.end)]);
}

export const round4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/** Stored times within `tolerance` seconds of the expected [start, end] pairs (pointer drags land on whole pixels). */
export async function expectTimingsNear(page: Page, expected: [number, number][], tolerance: number): Promise<void> {
    const got = await hook(page, 'getTimings');
    expect(got.length, 'tiles').toBe(expected.length);
    got.forEach((t, i) => {
        expect(Math.abs(t.start - expected[i][0]), `tile ${i + 1} start is ${t.start}`).toBeLessThanOrEqual(tolerance);
        expect(Math.abs(t.end - expected[i][1]), `tile ${i + 1} end is ${t.end}`).toBeLessThanOrEqual(tolerance);
    });
}

/** Four tiles in order, then Sync in record mode with nothing recorded. */
export async function untimedSync(page: Page): Promise<void> {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    await finishOrder(page);
}

/** Fresh project, the first taps.length - 1 tiles in order, then Sync with exact taps on song8. */
export async function timedProject(page: Page, taps: number[] = SONG8_TAPS): Promise<void> {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, Array.from({ length: taps.length - 1 }, (_, i) => i));
    await finishOrder(page);
    await recordTaps(page, taps);
    await animationsDone(page, '#sync-fine-tuning');
}

export const navItems = (page: Page): Locator => page.locator('#symbol-nav-strip .nav-symbol-item');

/** Recording state and stored times, to compare before and after a key. */
export async function syncState(page: Page): Promise<{ recording: boolean; timings: [number, number][] }> {
    return { recording: (await hook(page, 'getUi')).isRecordingSync, timings: await timings(page) };
}

/**
 * Drag on the timeline canvas from one song time to another with the mouse.
 * The canvas is as wide as its box, so x = (t - syncScrollX) x zoom in CSS px.
 */
export async function timelineDrag(page: Page, from: number, to: number): Promise<void> {
    const { syncScrollX, timelineZoom } = await hook(page, 'getUi');
    const x = (t: number) => (t - syncScrollX) * timelineZoom;
    const canvas = page.locator('#sync-timeline-canvas');
    await canvas.hover({ position: { x: x(from), y: 125 } });
    const box = (await canvas.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(box.x + x(to), box.y + 125, { steps: 4 });
    await page.mouse.up();
}

// ---- Stages (staged scaffold removal) ------------------------------------

export const stagesSwitch = (page: Page): Locator => page.locator('#scaffold-enabled');

/** "Assign stage n" (arms stage n, or disarms it when it is already armed). */
export const levelButton = (page: Page, n: number): Locator =>
    page.locator('#scaffold-level-buttons').getByRole('button', { name: `Assign stage ${n}`, exact: true });

export const previewButton = (page: Page, label: string, group = '#scaffold-preview-buttons'): Locator =>
    page.locator(group).getByRole('button', { name: label, exact: true });

export const modeButton = (page: Page, label: string, group = '#scaffold-mode-buttons'): Locator =>
    page.locator(group).getByRole('button', { name: label, exact: true });

/** Texts of a button group's buttons that have aria-pressed="true". */
export function pressed(page: Page, group: string): Promise<string[]> {
    return page.locator(`${group} button[aria-pressed="true"]`).allTextContents();
}

/** Texts of a button group's buttons with the "active" class (the highlight the CSS draws). */
export function highlighted(page: Page, group: string): Promise<string[]> {
    return page.locator(`${group} button.active`).allTextContents();
}

/** Each nav-strip tile's hatch: '' when shown in full, else its mask-* mode. */
export function masks(page: Page): Promise<string[]> {
    return navItems(page).evaluateAll((items) => items.map((el) => (!el.classList.contains('scaffold-masked') ? ''
        : ['blank', 'symbol', 'word'].find((m) => el.classList.contains(`mask-${m}`)) ?? '?')));
}

/** Each nav-strip tile's stage badge ('' for none). */
export function badges(page: Page): Promise<string[]> {
    return navItems(page).evaluateAll((items) => items.map((el) => el.querySelector('.scaffold-badge')?.textContent ?? ''));
}

/** The stage each tile is assigned to (0 = none). */
export async function stagesOf(page: Page): Promise<number[]> {
    return (await hook(page, 'getStages')).tiles;
}

// ---- Dialogs -------------------------------------------------------------

/**
 * The app's own confirmation (showConfirm), which it appends to <body>.
 * index.html holds two hidden static overlays with the same class inside
 * <main>, so the locator is scoped to direct children of <body>.
 */
export function confirmModal(page: Page) {
    const overlay = page.locator('body > .warning-modal-overlay');
    return {
        overlay,
        title: overlay.locator('.warning-modal-title'),
        body: overlay.locator('.warning-modal-body'),
        buttons: overlay.locator('.warning-modal-buttons button'),
        button: (name: string) => overlay.getByRole('button', { name, exact: true }),
    };
}

/** Run an action that makes the app show one native dialog; accept it and return '<type>: <message>' (e.g. 'alert: ...'). */
export async function alertFrom(page: Page, action: () => Promise<unknown>): Promise<string> {
    // These dialogs open inside the click or key handler, so 5 s is ample.
    const { type, message } = await acceptDialog(page, action, 5_000);
    return `${type}: ${message}`;
}
