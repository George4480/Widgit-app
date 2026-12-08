// Row 3: Import from video. The videos are the app's own "Follow the sheet"
// exports of small projects, made once per worker by sheetVideo:
//  - micro (the reference project, 4 steps): its capture opens the manual picker;
//  - faint (one row of tiles from dark to faint, then a dark tile; one step):
//    for the crop editor's sensitivity slider;
//  - eight (micro's board and song with 8 steps): its capture is taken as a full
//    board.
// How many frames micro's capture keeps, and how many steps Reconstruct finds,
// have floors at today's values (3 and 2) rather than exact values: both miss
// steps today (known defects), so layouts follow the frames found.
// Each test imports into a fresh page load. The groups that share a video run
// in order in one worker, so only the first test in each pays for the export.

import type { JSHandle, Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook, openApp, undoInfo } from '../support/app';
import {
    acceptDialog, centreOf, cropBox, defineReady, dragBy, frameTimes, gridSizes, importVideo, openManualPicker,
    outlineRects, sheetVideo, ticked, undoTop,
} from './upload-define-helpers';

/** Every text the app gives the element from now on (it sets textContent). */
function watchText(page: Page, selector: string): Promise<JSHandle<string[]>> {
    return page.evaluateHandle((sel) => {
        const seen: string[] = [];
        new MutationObserver((recs) => recs.forEach((r) => r.addedNodes.forEach((n) => seen.push(n.textContent ?? ''))))
            .observe(document.querySelector(sel)!, { childList: true });
        return seen;
    }, selector);
}

/** The processing overlay's messages for a capture of n frames. */
const importLog = (n: number) => [
    'Extracting audio…', 'Looking for tiles…',
    ...[...Array(n).keys()].map((i) => `Found ${i + 1} tile${i === 0 ? '' : 's'}…`),
    'Checking the layout…',
];

const label = (page: Page) => page.locator('#crop-frame-label');
const cropStatus = (page: Page) => page.locator('#crop-status');
const outlines = (page: Page) => page.locator('#crop-detected .detected-tile');
const ticks = (page: Page) => page.locator('#video-frame-grid input[type="checkbox"]');
const picker = (page: Page) => page.locator('#video-picker-overlay');
const fullPage = (page: Page) => page.locator('#fullpage-picker-overlay');
const found = (n: number) => (n
    ? `Found ${n} tile${n === 1 ? '' : 's'} on this frame — tap the one you want, or drag the box.`
    : 'No tiles found on this frame — try another frame, or drag the box yourself.');
const FOUND_7 = found(7);
/** The box the editor proposes on micro's first frame: its detected tile nearest the middle. */
const AUTO_BOX = [366, 46, 63, 79];

/**
 * The page createProjectFromVideoFrames lays out for k pictures: tiles 220 px
 * wide and h tall, 4 to a row, 20 px apart and in from the edges.
 */
function videoPage(k: number, h: number) {
    const cols = Math.min(4, k), rows = Math.ceil(k / cols);
    return {
        width: 40 + cols * 220 + (cols - 1) * 20, height: 40 + rows * h + (rows - 1) * 20, sequence: [],
        tiles: [...Array(k).keys()].map((i) => ({
            x: 20 + (i % 4) * 240, y: 20 + Math.floor(i / 4) * (h + 20), width: 220, height: h, direction: '', custom: true,
        })),
    };
}

async function songSeconds(page: Page): Promise<number> {
    await page.waitForFunction(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).readyState >= 1);
    return page.evaluate(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).duration);
}
const stepper = (page: Page) => page.locator('#progress-stepper .stepper-step')
    .evaluateAll((els) => els.map((e) => [e.className, (e as HTMLButtonElement).disabled]));

test.describe('@C03 video import: a file that is not a video', () => {
    test('an unreadable file alerts and leaves the app as it was', async ({ page }) => {
        await openApp(page);
        const chooser = page.waitForEvent('filechooser');
        await page.locator('#btn-import-video').click();
        expect(await acceptDialog(page, async () => (await chooser).setFiles(
            { name: 'broken.webm', mimeType: 'video/webm', buffer: Buffer.from('not a video at all') })))
            .toEqual({ type: 'alert', message: 'Video import failed: Could not read that video file.' });
        await expect(page.locator('#video-processing-overlay')).toBeHidden();
        await expect(picker(page)).toBeHidden();
        await expect(fullPage(page)).toBeHidden();
        expect(await hook(page, 'getView')).toMatchObject({ view: 'upload-view', page: 0 });
        expect(await hook(page, 'getPages')).toEqual([]);
        expect((await hook(page, 'getFiles')).vocal).toBeNull();
    });
});

test.describe('@C03 video import: the manual flow (micro)', () => {
    test.describe.configure({ mode: 'default' });

    test('micro\'s capture opens the manual picker on its first frame, with the tiles found on it outlined', async ({ page }) => {
        const video = await sheetVideo(page, 'micro');
        await openApp(page);
        const log = await watchText(page, '#video-processing-text');
        const route = await importVideo(page, video);
        const texts = await log.jsonValue();
        const n = texts.filter((t) => t.startsWith('Found ')).length;
        expect(n, 'frames kept: no fewer than Release 0 (3); the known defect wants one per step').toBeGreaterThanOrEqual(3);
        expect(texts).toEqual(importLog(n));
        // Known defect: see known-defects/upload-define.spec.ts, "the capture keeps a frame for each of micro's 4 steps".
        // Fewer than 6 frames never reach the full-board check (FULL_PAGE_MIN_TILES).
        if (n < 6) expect(route).toBe('manual');
        if (route === 'fullpage') await page.locator('#btn-fullpage-manual').click();
        await expect(fullPage(page)).toBeHidden();
        await expect(page.locator('#video-crop-editor')).toBeVisible();
        await expect(label(page)).toHaveText(`Frame 1 of ${n} · 0.0s`);
        await expect(cropStatus(page)).toHaveText(FOUND_7);
        await expect(outlines(page)).toHaveCount(7);
        expect(await cropBox(page)).toEqual(AUTO_BOX);
        // The Define slider's 245 shows as 246 here too (step 2 from 150).
        await expect(page.locator('#crop-sensitivity')).toHaveValue('246');
        // The grid has every frame, in time order from the start, ticked and at the video's size.
        const times = await frameTimes(page);
        expect(times).toHaveLength(n);
        expect(times[0]).toBe('0.0s');
        expect(times.map(parseFloat)).toEqual(times.map(parseFloat).sort((a, b) => a - b));
        expect(await ticked(page)).toEqual(Array(n).fill(true));
        expect(await gridSizes(page)).toEqual(Array(n).fill([1280, 720]));

        // Nothing is installed until Create.
        expect(await hook(page, 'getView')).toMatchObject({ view: 'upload-view' });
        expect(await hook(page, 'getPages')).toEqual([]);
        expect((await hook(page, 'getFiles')).vocal).toBeNull();
        expect((await undoInfo(page)).depth).toBe(0);
    });

    test('the crop editor: stepping keeps the box, a tapped outline sets it, and it drags and resizes inside the frame', async ({ page }) => {
        const { frames: n } = await openManualPicker(page, await sheetVideo(page, 'micro'));
        await expect(label(page)).toHaveText(`Frame 1 of ${n} · 0.0s`);
        const times = await frameTimes(page);
        // ▶ to the last frame and ◀ back: each frame is shown and searched, and the box stays put.
        for (let i = 1; i < n; i++) {
            await page.locator('#btn-crop-next').click();
            await expect(label(page)).toHaveText(`Frame ${i + 1} of ${n} · ${times[i]}`);
            expect(await cropBox(page)).toEqual(AUTO_BOX);
        }
        for (let i = n - 2; i >= 0; i--) {
            await page.locator('#btn-crop-prev').click();
            await expect(label(page)).toHaveText(`Frame ${i + 1} of ${n} · ${times[i]}`);
        }
        await expect(cropStatus(page)).toHaveText(FOUND_7);
        expect(await cropBox(page)).toEqual(AUTO_BOX);

        // The first outline (52.6, 45.7, 75.4 x 78.9) is clear of the box; tapping it
        // moves the box onto it, rounded to whole pixels.
        await outlines(page).first().click();
        await expect(cropStatus(page)).toHaveText('Tile chosen. Check it on another frame, then apply.');
        expect(await cropBox(page)).toEqual([53, 46, 75, 79]);

        const box = page.locator('#video-crop-box');
        const handle = (h: string) => box.locator(`.crop-handle[data-h="${h}"]`);
        await dragBy(page, await centreOf(box), 30, 20);
        expect(await cropBox(page)).toEqual([83, 66, 75, 79]);
        await dragBy(page, await centreOf(handle('se')), 15, 10);
        expect(await cropBox(page)).toEqual([83, 66, 90, 89]);
        // 20 px is the smallest box.
        await dragBy(page, await centreOf(handle('se')), -150, -150);
        expect(await cropBox(page)).toEqual([83, 66, 20, 20]);
        await dragBy(page, await centreOf(handle('nw')), -30, -40);
        expect(await cropBox(page)).toEqual([53, 26, 50, 60]);
        // The box stops at the frame's edges.
        await dragBy(page, await centreOf(box), -100, -100);
        expect(await cropBox(page)).toEqual([0, 0, 50, 60]);
    });

    test('Apply crops every frame, the first to the chosen tile; Use whole frames puts the frames back', async ({ page }) => {
        const { frames: n } = await openManualPicker(page, await sheetVideo(page, 'micro'));
        await page.locator('#btn-crop-apply').click();
        await expect(cropStatus(page)).toHaveText(new RegExp(`^Cropped ${n} frames?\\. `));
        // The first frame is cropped to the proposed box, at the frame's own scale (2x the editor's),
        // and no frame is left whole.
        const sizes = await gridSizes(page);
        expect(sizes[0]).toEqual([126, 158]);
        expect(sizes).toHaveLength(n);
        expect(sizes.filter(([w, h]) => w >= 1280 || h >= 720), 'frames left whole after Apply').toEqual([]);
        // Known defect: see known-defects/upload-define.spec.ts, "Apply crops every frame to the tile chosen on the first".
        // Known defect: see known-defects/upload-define.spec.ts, "Apply and Use whole frames leave unticked frames unticked".

        await page.locator('#btn-crop-reset').click();
        await expect(cropStatus(page)).toHaveText('Using whole frames.');
        expect(await gridSizes(page)).toEqual(Array(n).fill([1280, 720]));
    });

    test('Create with whole frames: a new page with one tile per ticked frame, and the video\'s audio as the song', async ({ page }) => {
        const { frames: n } = await openManualPicker(page, await sheetVideo(page, 'micro'));
        await ticks(page).nth(1).uncheck();
        await page.locator('#btn-video-create').click();
        await defineReady(page);
        await expect(picker(page)).toBeHidden();
        expect(await hook(page, 'getView')).toEqual({ view: 'define-symbols-view', mode: 'karaoke', page: 0, title: '' });
        // Tiles 220 px wide, as tall as the frame's shape (720 / 1280) makes them.
        expect(await hook(page, 'getPages')).toEqual([videoPage(n - 1, 124)]);
        expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: 'extracted-audio.wav', backing: null });
        // As long as the exported video, which runs past the 8 s song.
        expect(await songSeconds(page)).toBeCloseTo(8.4935, 3);
        expect((await undoInfo(page)).depth).toBe(1);
        await expect(page.locator('#btn-global-save')).toBeEnabled();
        await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 1');

        // Recorded as it is: the page behind the tiles is plain white, so Fill finds
        // nothing on it and removes every tile.
        await page.locator('#btn-autocomplete-grid').click();
        expect((await hook(page, 'getPages'))[0].tiles).toEqual([]);
        expect((await undoInfo(page)).depth).toBe(2);
    });

    test('Create after a crop: every tile takes the first crop\'s shape; the slider\'s value becomes the project\'s', async ({ page }) => {
        const { frames: n } = await openManualPicker(page, await sheetVideo(page, 'micro'));
        await page.locator('#btn-crop-apply').click();
        await expect(cropStatus(page)).toHaveText(new RegExp(`^Cropped ${n} frames?\\. `));
        // The slider searches the shown frame again and proposes the box again; the crops are kept.
        await dragBy(page, await centreOf(page.locator('#video-crop-box')), 30, 20);
        const moved = await cropBox(page);
        await page.locator('#crop-sensitivity').fill('200');
        await expect.poll(() => cropBox(page)).not.toEqual(moved);
        await page.locator('#btn-video-create').click();
        await defineReady(page);
        // 220 x round(220 * 158 / 126).
        expect(await hook(page, 'getPages')).toEqual([videoPage(n, 276)]);
        expect((await undoTop(page)).gridConfig).toEqual({ contentThreshold: 200 });
        // Known defect: see known-defects/upload-define.spec.ts, "after Create, the Define view's sensitivity slider shows the value chosen in the crop editor".
    });

    test('Create with nothing ticked alerts and keeps the picker; Cancel closes it and installs nothing', async ({ page }) => {
        const { frames: n } = await openManualPicker(page, await sheetVideo(page, 'micro'));
        for (let i = 0; i < n; i++) await ticks(page).nth(i).uncheck();
        expect(await acceptDialog(page, () => page.locator('#btn-video-create').click()))
            .toEqual({ type: 'alert', message: 'Pick at least one tile.' });
        await expect(picker(page)).toBeVisible();

        await page.locator('#btn-video-cancel').click();
        await expect(picker(page)).toBeHidden();
        await expect(page.locator('#upload-view')).toBeVisible();
        expect(await hook(page, 'getView')).toMatchObject({ view: 'upload-view' });
        expect(await hook(page, 'getPages')).toEqual([]);
        expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: null, backing: null });
        expect((await undoInfo(page)).depth).toBe(0);
    });
});

test.describe('@C03 video import: the crop sensitivity slider (faint board)', () => {
    test('the slider searches the shown frame again and proposes the box again', async ({ page }) => {
        await openManualPicker(page, await sheetVideo(page, 'faint'));
        await expect(label(page)).toHaveText(/^Frame 1 of \d+ · 0\.0s$/);
        // At the default setting, the tiles more than 57 below white are found (FRAME_INK_MARGIN).
        await expect(cropStatus(page)).toHaveText(found(5));
        await expect(outlines(page)).toHaveCount(5);
        for (const value of ['150', '254']) {
            await dragBy(page, await centreOf(page.locator('#video-crop-box')), 30, 20);
            const moved = await cropBox(page);
            await page.locator('#crop-sensitivity').fill(value);
            await expect.poll(() => cropBox(page), `box proposed again at ${value}`).not.toEqual(moved);
            // The status counts the outlines drawn.
            await expect(cropStatus(page)).toHaveText(found((await outlineRects(page)).length));
        }
        // Known defect: see known-defects/upload-define.spec.ts, "the crop sensitivity slider changes which tiles are found on a frame".
    });
});

test.describe('@C03 video import: the full-board flow (eight)', () => {
    test.describe.configure({ mode: 'default' });

    test('a capture of the whole board offers to reconstruct it', async ({ page }) => {
        const video = await sheetVideo(page, 'eight');
        await openApp(page);
        const log = await watchText(page, '#video-processing-text');
        expect(await importVideo(page, video)).toBe('fullpage');
        const texts = await log.jsonValue();
        const n = texts.filter((t) => t.startsWith('Found ')).length;
        // At least the 6 frames the full-board check needs (FULL_PAGE_MIN_TILES).
        expect(n).toBeGreaterThanOrEqual(6);
        expect(texts).toEqual(importLog(n));
        await expect(picker(page)).toBeHidden();
        // Known defect: see known-defects/upload-define.spec.ts, "Reconstruct automatically recovers all 8 steps of a sheet video, in order and on time".
        await expect(page.locator('#fullpage-analysis'))
            .toHaveText(/^Found \d+ tiles on the board and worked out \d+ steps? across \d+s of video\.$/);
        await expect(fullPage(page).locator('button')).toHaveText(['No, let me pick tiles myself', 'Reconstruct automatically']);
        expect(await hook(page, 'getView')).toMatchObject({ view: 'upload-view' });
        expect(await hook(page, 'getPages')).toEqual([]);
        expect((await hook(page, 'getFiles')).vocal).toBeNull();
    });

    test('Reconstruct automatically builds a timed one-page project and opens Sync', async ({ page }) => {
        const video = await sheetVideo(page, 'eight');
        await openApp(page);
        expect(await importVideo(page, video)).toBe('fullpage');
        const regions = Number((await page.locator('#fullpage-analysis').textContent())!.match(/^Found (\d+) tiles/)![1]);
        const buttons = await page.evaluateHandle(() => {
            const seen: string[] = [];
            const b = document.getElementById('btn-fullpage-reconstruct') as HTMLButtonElement;
            const m = document.getElementById('btn-fullpage-manual') as HTMLButtonElement;
            new MutationObserver(() => seen.push(`${b.textContent}|${b.disabled}|${m.disabled}`))
                .observe(b, { childList: true, attributes: true, subtree: true, characterData: true });
            return seen;
        });
        await page.locator('#btn-fullpage-reconstruct').click();
        await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
        await expect(fullPage(page)).toBeHidden();
        await expect.poll(() => buttons.jsonValue()).toEqual(
            ['Reconstructing…|true|true', 'Reconstruct automatically|false|false']);

        expect(await hook(page, 'getView')).toEqual({ view: 'sync-view', mode: 'karaoke', page: 0, title: '' });
        // Every tile found, 180 px, 5 to a row, 16 px apart and in from the edges.
        const cols = Math.min(5, regions), rows = Math.ceil(regions / cols);
        expect(await hook(page, 'getPages')).toEqual([{
            width: 32 + cols * 180 + (cols - 1) * 16, height: 32 + rows * 180 + (rows - 1) * 16, sequence: [],
            tiles: [...Array(regions).keys()].map((i) => ({
                x: 16 + (i % 5) * 196, y: 16 + Math.floor(i / 5) * 196, width: 180, height: 180, direction: '', custom: true,
            })),
        }]);
        // Known defect: see known-defects/upload-define.spec.ts, "Reconstruct automatically recovers all 8 steps of a sheet video, in order and on time".
        // Each step is one of the page's tiles, timed, and ends where the next starts.
        const { steps } = await hook(page, 'getOrder');
        const timings = await hook(page, 'getTimings');
        expect(steps.length, 'no fewer than Release 0 (2); the known defect wants 8').toBeGreaterThanOrEqual(2);
        expect(timings).toHaveLength(steps.length);
        for (const s of steps) expect(s).toEqual({ page: 0, sym: expect.any(Number) });
        expect(steps.every((s) => s.sym < regions)).toBe(true);
        timings.slice(1).forEach((t, i) => expect(t.start).toBeCloseTo(timings[i].end, 9));
        expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: 'extracted-audio.wav', backing: null });
        // The export ran to the last tile's end (6.9 s) + 1.5 s, past the 8 s song.
        expect(await songSeconds(page)).toBeCloseTo(8.4135, 3);
        expect((await undoInfo(page)).depth).toBe(1);
        expect(await stepper(page)).toEqual([
            ['stepper-step done', true], ['stepper-step done', false], ['stepper-step done', false],
            ['stepper-step active', true], ['stepper-step', true],
        ]);
    });

    test('"No, let me pick tiles myself" opens the manual picker on the same capture', async ({ page }) => {
        const video = await sheetVideo(page, 'eight');
        await openApp(page);
        expect(await importVideo(page, video)).toBe('fullpage');
        await page.locator('#btn-fullpage-manual').click();
        await expect(fullPage(page)).toBeHidden();
        await expect(picker(page)).toBeVisible();
        const n = await page.locator('#video-frame-grid img').count();
        expect(n).toBeGreaterThanOrEqual(6);
        await expect(label(page)).toHaveText(`Frame 1 of ${n} · 0.0s`);
        expect(await hook(page, 'getPages')).toEqual([]);
    });
});
