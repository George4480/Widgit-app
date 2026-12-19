// Row 11: the export UI. The videos themselves (frame counts, lengths, audio,
// stage videos, the zip's names, the progressive video) are covered by
// test/e2e/export.spec.ts; this file covers the board PDF and images, the
// manifest, the sync-issues confirmation, the rendering overlay and Cancel, the
// export size and file names, the stage picker, and which engine an export uses.
// The two engines are told apart by the file: webm-muxer writes its address as
// the WebM MuxingApp on the fast (WebCodecs) path; MediaRecorder writes 'Chrome'.
//
// Known behaviours recorded here: untimed tiles match any time; the preview goes
// back to 0 after an export; after a fast-path failure, that export size uses the
// real-time path for the rest of the session.

import JSZip from 'jszip';
import { test, expect } from '../support/test';
import { captureDownload, hook, pngSize } from '../support/app';
import { exportFile, setExportSize } from '../support/exports';
import { buildProject } from '../support/project';
import { parseWebm } from '../support/webm';
import {
    animationsDone, confirmModal, CUSTOM1_PINK, finishOrder, levelButton, navItems, orderReady, previewButton, stagesSwitch,
    stripButton, stripItems, syncReady, timedProject, timings, untimedSync,
} from './c06-09-helpers';
import {
    collectDownloads, colourBox, encoderCounts, encoderProbe, FAST_PATH_MUXER, frame, muxingApp, REALTIME_MUXER,
    renderUnderWay, resultReady, rgb, segButton, toResult,
} from './c10-11-helpers';

/** The size of a video file's video track. */
const videoSize = (webm: Buffer) => {
    const v = parseWebm(webm).tracks.find((t) => t.type === 'video')!;
    return { width: v.width, height: v.height };
};

test.describe('@C11 board downloads', () => {
    test('the board PDF is one page, 4/3 of the board\'s pixel size in points, holding one picture of the whole board (read with pdf.js)', async ({ page }) => {
        await buildProject(page, 'board-mode');
        const board = (await hook(page, 'getPages'))[0];
        expect([board.width, board.height]).toEqual([794, 1123]);
        const file = await captureDownload(page, () => page.locator('#btn-download-pdf').click());
        expect(file.name).toBe('symbol-board.pdf');

        const mod = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const pdfjs = (mod as any).default ?? mod;
        const task = pdfjs.getDocument({ data: new Uint8Array(file.buffer) });
        const doc = await task.promise;
        try {
            expect(doc.numPages).toBe(1);
            const pdfPage = await doc.getPage(1);
            const [x0, y0, w, h] = pdfPage.view as number[];
            // Recorded as it is: jsPDF's 'px' unit is 96/72 pt here, so the board's
            // 794 x 1123 px page (A4 at 96 dpi) is a 1058.67 x 1497.33 pt PDF page,
            // not A4 (595 x 842 pt).
            expect([x0, y0]).toEqual([0, 0]);
            expect(w).toBeCloseTo((board.width * 4) / 3, 2);
            expect(h).toBeCloseTo((board.height * 4) / 3, 2);

            const ops = await pdfPage.getOperatorList();
            const images = (ops.fnArray as number[]).flatMap((fn, i) => (fn === pdfjs.OPS.paintImageXObject ? [i] : []));
            expect(images.length, 'images painted on the page').toBe(1);
            // One picture of the board at its pixel size...
            expect(ops.argsArray[images[0]].slice(1)).toEqual([board.width, board.height]);
            // ...stretched over the whole page by the transform before it.
            const before = (ops.fnArray as number[]).slice(0, images[0]).lastIndexOf(pdfjs.OPS.transform);
            expect(before).toBeGreaterThanOrEqual(0);
            expect((ops.argsArray[before] as number[]).map((v) => Math.round(v * 100) / 100))
                .toEqual([Math.round(w * 100) / 100, 0, 0, Math.round(h * 100) / 100, 0, 0]);
        } finally {
            await task.destroy();   // pdf.js 6 releases a document through the task that opened it
        }
    });

    test('the board images ZIP holds one PNG per tile that decodes at the tile\'s size and shows that tile', async ({ page }) => {
        // Tile 1 has pictures/custom-1.png (a pink star), tile 2 custom-2.png (a
        // green ring) and tile 3 no picture. c01 covers the names and the sizes in
        // the PNG headers.
        await buildProject(page, 'board-mode');
        const tiles = (await hook(page, 'getPages'))[0].tiles;
        expect(tiles.map((t) => t.custom)).toEqual([true, true, false]);
        const zip = await captureDownload(page, () => page.locator('#btn-download-zip').click());
        expect(zip.name).toBe('symbol_images.zip');
        const entries = (await JSZip.loadAsync(zip.buffer)).files;
        const names = ['symbol_1.png', 'symbol_2.png', 'symbol_3.png'];
        expect(Object.keys(entries)).toEqual(names);

        const pngs: string[] = [];
        for (const [i, name] of names.entries()) {
            const png = `data:image/png;base64,${await entries[name].async('base64')}`;
            expect(await pngSize(page, png), name).toEqual({ w: Math.trunc(tiles[i].width), h: Math.trunc(tiles[i].height) });
            pngs.push(png);
        }
        const GREEN = rgb('#009e73');
        expect((await colourBox(page, pngs[0], CUSTOM1_PINK, 12))?.count, 'pink in tile 1').toBeGreaterThan(1000);
        expect(await colourBox(page, pngs[0], GREEN, 12), 'green in tile 1').toBeNull();
        expect((await colourBox(page, pngs[1], GREEN, 12))?.count, 'green in tile 2').toBeGreaterThan(1000);
        expect(await colourBox(page, pngs[1], CUSTOM1_PINK, 12), 'pink in tile 2').toBeNull();
        // The empty tile is its part of the blank page.
        const { w, h } = await pngSize(page, pngs[2]);
        expect((await colourBox(page, pngs[2], [255, 255, 255], 0))?.count, 'tile 3 all white').toBe(w * h);
    });
});

test.describe('@C11 export manifest', () => {
    test('Export Manifest downloads <title>_manifest.json with the project\'s details', async ({ page }) => {
        await buildProject(page, 'micro');
        await resultReady(page);
        const files = await hook(page, 'getFiles');
        const file = await captureDownload(page, () => page.locator('#btn-export-manifest').click());
        expect(file.name).toBe('Micro_manifest.json');
        const text = file.buffer.toString('utf8');
        expect(text.startsWith('{\n  "title": ')).toBe(true);
        const manifest = JSON.parse(text);
        expect(Object.keys(manifest)).toEqual([
            'title', 'header', 'songName', 'date', 'mode', 'sourceSheetFilename', 'sourceAudioFilename', 'numberOfSymbols',
            'syncMethod', 'estimatedProductionMethod', 'previousManualMethodReference', 'appVersion', 'credits',
        ]);
        const { date, credits, ...rest } = manifest;
        expect(rest).toEqual({
            title: 'See Song Export Manifest',
            header: 'See Song Export',
            songName: 'Micro',
            mode: 'full-mix / backing-only',
            sourceSheetFilename: files.pdf ?? files.images.join(', '),
            sourceAudioFilename: files.vocal,
            numberOfSymbols: 4,
            // Recorded as it is: the timings were tapped, but the method is only
            // "Manual Tapping" while a recording is running.
            syncMethod: 'Loaded Timing / Draft Timeline',
            estimatedProductionMethod: 'Automated See Song Karaoke Renderer',
            previousManualMethodReference: 'Manual PowerPoint timeline animation / video editor',
            appVersion: 'v0.1.0',
        });
        // toLocaleString() in the test locale (en-GB).
        expect(date).toMatch(/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}:\d{2}$/);
        expect(credits).toMatch(/^Designed and built by /);
    });
});

test.describe('@C11 sync-issues confirmation', () => {
    test('with untimed tiles every export asks first; the backdrop and Go Back & Fix export nothing, Export Anyway goes on', async ({ page }) => {
        await untimedSync(page);
        await toResult(page);
        // Recorded as it is: untimed tiles match any time, so tile 1 shows throughout.
        const at1 = await frame(page, 1);
        expect((await frame(page, 6)) === at1, 'the frame at 6 s is the frame at 1 s').toBe(true);

        const downloads = collectDownloads(page);
        const modal = confirmModal(page);
        await page.locator('#btn-export-manifest').click();
        await expect(modal.overlay).toHaveCount(1);
        await expect(modal.title).toHaveText('⚠️ Export Warning: Sync Issues Detected');
        await expect(modal.body.locator('p').first()).toHaveText('You are about to export this project, but we detected 4 synchronization issue(s). Reviewing and fixing these will ensure a seamless karaoke playback experience.');
        await expect(modal.body.locator('.warning-issue-item.unsynced')).toHaveText(
            [1, 2, 3, 4].map((n) => `⚠️ Tile ${n} (Un-synced Timing): Tile has not been synchronized (has no timing data).`));
        await expect(modal.body.locator('p').last()).toHaveText('Problematic tiles have been highlighted with red (missing timing) and yellow (time gaps) borders in the Step 3 synchronization timeline.');
        await expect(modal.buttons).toHaveText(['Go Back & Fix', 'Export Anyway']);
        // A click on the backdrop closes it, with the focus back on the button that asked (KD51).
        await modal.overlay.click({ position: { x: 5, y: 5 } });
        await expect(modal.overlay).toHaveCount(0);
        await expect(page.locator('#btn-export-manifest')).toBeFocused();

        // Every export asks the same way, the stage ones too.
        await page.locator('#scaffold-result-enabled').check();
        for (const button of ['#download-full-mix', '#download-backing', '#btn-global-save', '#btn-export-stages', '#btn-export-progressive']) {
            await page.locator(button).click();
            await expect(modal.title, button).toHaveText('⚠️ Export Warning: Sync Issues Detected');
            await modal.overlay.click({ position: { x: 5, y: 5 } });
            await expect(modal.overlay).toHaveCount(0);
            await expect(page.locator(button), button).toBeFocused();
        }
        await page.locator('#scaffold-result-enabled').uncheck();

        // Export Anyway goes on with the export.
        const file = await captureDownload(page, async () => {
            await page.locator('#btn-export-manifest').click();
            await modal.button('Export Anyway').click();
        });
        await expect(modal.overlay).toHaveCount(0);
        await expect(page.locator('#btn-export-manifest')).toBeFocused();
        expect(file.name).toBe('see-song_manifest.json');
        expect(JSON.parse(file.buffer.toString('utf8'))).toMatchObject({ songName: 'Untitled Song', numberOfSymbols: 4 });

        // Go Back & Fix: the Sync view, with the first issue's tile selected and every
        // untimed tile marked in the nav strip. Nothing is recorded, so the strip is hidden and
        // the keyboard lands on the button that starts the recording (KD51).
        await page.locator('#download-full-mix').click();
        await modal.button('Go Back & Fix').click();
        await expect(modal.overlay).toHaveCount(0);
        await syncReady(page);
        await expect(page.locator('#record-tap-button')).toBeFocused();
        expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(0);
        expect(await navItems(page).evaluateAll((els) => els.map((e) => e.classList.contains('warning-unsynced'))))
            .toEqual([true, true, true, true]);
        await expect(navItems(page).locator('.warn-badge')).toHaveCount(4);
        // Only the Export Anyway file was downloaded, and no render started.
        await expect.poll(() => downloads.length).toBe(1);
        expect(downloads.map((d) => d.name)).toEqual(['see-song_manifest.json']);
        expect((await hook(page, 'getUi')).exporting).toBe(false);
    });

    test('a gap between tiles asks too, naming the tile before it; Go Back & Fix selects that tile', async ({ page }) => {
        await timedProject(page);
        // Take out step 3: tiles 1, 2 and 4 keep their times, leaving 4.0 to 5.5 s empty.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await stripButton(stripItems(page).nth(2), '×').click();
        await finishOrder(page);
        expect(await timings(page)).toEqual([[1, 2.5], [2.5, 4], [5.5, 7]]);
        await toResult(page);

        const modal = confirmModal(page);
        await page.locator('#download-backing').click();
        await expect(modal.body.locator('p').first()).toContainText('we detected 1 synchronization issue(s).');
        await expect(modal.body.locator('.warning-issue-item')).toHaveText(['⏱️ Tile 2 (Time Gap): Gap of 1.50s detected after this tile.']);
        await expect(modal.body.locator('.warning-issue-item.gap')).toHaveCount(1);
        // One issue fits its box, so the list is no stop for Tab (KD51): Tab goes from one button to the other.
        await expect(modal.body.locator('.warning-issue-list')).not.toHaveAttribute('tabindex');
        await expect(modal.button('Go Back & Fix')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(modal.button('Export Anyway')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(modal.button('Go Back & Fix')).toBeFocused();
        await modal.button('Go Back & Fix').click();
        await syncReady(page);
        expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(1);
        // The keyboard lands on that tile in the strip, where the fixing starts (KD51).
        await expect(navItems(page).nth(1)).toBeFocused();
        expect(await navItems(page).evaluateAll((els) => els.map((e) =>
            ['warning-unsynced', 'warning-gap'].filter((c) => e.classList.contains(c)).join(' '))))
            .toEqual(['', 'warning-gap', '']);
        await expect(navItems(page).nth(1).locator('.gap-badge')).toHaveCount(1);
        expect((await hook(page, 'getUi')).exporting).toBe(false);
    });
});

test.describe('@C11 rendering overlay', () => {
    test('the overlay shows the title, percentage, bar and time left over the page; Cancel stops the export and downloads nothing', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        await page.locator('#preview-scrubber').fill('500');
        expect((await hook(page, 'getPreview')).time).toBe(4);
        await hook(page, 'forceExportPath', 'realtime');
        const downloads = collectDownloads(page);
        const dialogs: string[] = [];
        page.on('dialog', async (d) => {
            dialogs.push(`${d.type()}: ${d.message()}`);
            await d.accept();
        });
        const overlay = page.locator('#rendering-overlay');
        await expect(overlay).toBeHidden();

        // The Result view fades in over 0.3 s, moving up 10 px as it does. A click during that
        // fails Playwright's stability check, which comes before any scroll, and is retried until
        // the button is still. Only the attempt that finds it still scrolls, with the alignment its
        // number gives (a plain scroll into view first, then block 'end', 'center' and 'start');
        // 'end' leaves the button on the window's bottom edge instead of the page at its end.
        await animationsDone(page, '#result-view');
        const clickedAt = Date.now();
        await page.locator('#download-full-mix').click();
        await expect(overlay).toBeVisible();
        await expect(page.locator('#rendering-title')).toHaveText('Rendering video…');
        expect((await hook(page, 'getUi')).exporting).toBe(true);
        await renderUnderWay(page, 10);
        await expect(page.locator('#rendering-progress-text')).toHaveText(/^\d+%$/);
        await expect(page.locator('#rendering-progress-bar')).toHaveAttribute('style', /width: \d+%/);
        await expect(page.locator('#rendering-eta')).toHaveText(/^(About \d+s left|Almost done…)$/);
        // It covers the page: the point at the centre of the export button now belongs to it.
        // If any of the button is outside the window, it is first scrolled just into view,
        // so that point is on screen however the page lies; otherwise it stays where it
        // is, low on the page, where only an overlay over the whole window covers it.
        // The record says where the button was and how the page lay before any scroll, and
        // what was there.
        const under = await page.locator('#download-full-mix').evaluate((b) => {
            const label = (el: Element) =>
                el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + [...el.classList].map((c) => `.${c}`).join('');
            const canvas = document.getElementById('preview-canvas') as HTMLCanvasElement;
            const r0 = b.getBoundingClientRect();
            const before = {
                y: Math.round(r0.y + r0.height / 2), scrollY: Math.round(scrollY),
                pageHeight: document.documentElement.scrollHeight,
                canvasHeight: Math.round(canvas.getBoundingClientRect().height),
                inWindow: r0.top >= 0 && r0.bottom <= innerHeight,
            };
            b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            const r = b.getBoundingClientRect();
            const x = r.x + r.width / 2, y = r.y + r.height / 2;
            const hit = document.elementFromPoint(x, y);
            return {
                covered: !!hit?.closest('#rendering-overlay'),
                found: hit ? label(hit) : null,
                foundIn: hit && !hit.id ? hit.closest('[id]')?.id ?? null : null,
                point: [Math.round(x), Math.round(y)], window: [innerWidth, innerHeight],
                before,
                overlay: getComputedStyle(document.getElementById('rendering-overlay')!).display,
                title: document.getElementById('rendering-title')!.textContent,
                progress: document.getElementById('rendering-progress-text')!.textContent,
                // The canvas's own size: the export's while the render runs, the preview's once it has ended.
                canvas: [canvas.width, canvas.height],
                exporting: (window as any).__seesongTest.getUi().exporting as boolean,
            };
        });
        const seen = { ...under, msSinceClick: Date.now() - clickedAt, downloads: downloads.map((d) => d.name), dialogs };
        if (!seen.before.inWindow) {
            // Not a failure, as the point is on screen now; but the fade-in wait above should
            // leave the button on screen, so the output says that it didn't (an annotation
            // carries the same record, for an HTML report).
            console.log(`The overlay check scrolled the export button into view first: ${JSON.stringify(seen)}`);
            test.info().annotations.push({ type: 'overlay check scrolled', description: JSON.stringify(seen) });
        }
        expect(seen.covered, `the overlay covers the button's centre: ${JSON.stringify(seen)}`).toBe(true);

        await page.locator('#btn-cancel-render').click();
        await expect(page.locator('#rendering-title')).toHaveText('Cancelling…');
        await expect(overlay).toBeHidden();
        expect((await hook(page, 'getUi')).exporting).toBe(false);
        // A cancel is not a failure: See Song says nothing of it.
        await expect(page.getByRole('alertdialog'), 'no message after Cancel').toHaveCount(0);
        // Recorded as it is: the preview goes back to 0 after an export, cancelled or not.
        expect((await hook(page, 'getPreview')).time).toBe(0);
        await expect(page.locator('#preview-canvas')).toHaveJSProperty('width', 640);

        // A later export is the only file that arrives.
        const file = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 60 });
        expect(file.name).toBe('see-song_full.webm');
        expect(muxingApp(file.buffer)).toMatch(FAST_PATH_MUXER);
        await expect.poll(() => downloads.length).toBe(1);
        expect(downloads.map((d) => d.name)).toEqual(['see-song_full.webm']);
        expect(dialogs).toEqual([]);
    });
});

test.describe('@C11 export size and file names', () => {
    test('1080p renders 1920 x 1080; names are the title, a stage tag while a stage is previewed, then _full or _backing', async ({ page }) => {
        test.setTimeout(90_000);
        await buildProject(page, 'micro');
        await resultReady(page);
        await expect(segButton(page, 'exportRes', 720)).toHaveAttribute('title', '1280x720 — good on a whiteboard, smaller file');
        await expect(segButton(page, 'exportRes', 1080)).toHaveAttribute('title', '1920x1080 — sharpest, larger file and a longer render');

        await setExportSize(page, 1080);
        const full = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 60 });
        expect(full.name).toBe('Micro_full.webm');
        expect(videoSize(full.buffer)).toEqual({ width: 1920, height: 1080 });
        expect(muxingApp(full.buffer)).toMatch(FAST_PATH_MUXER);

        await setExportSize(page, 720);
        await previewButton(page, 'Stage 1', '#scaffold-result-preview-buttons').click();
        expect((await hook(page, 'getStages')).config.previewLevel).toBe(1);
        const backing = await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 60 });
        expect(backing.name).toBe('Micro_stage1_backing.webm');
        expect(videoSize(backing.buffer)).toEqual({ width: 1280, height: 720 });
    });
});

test.describe('@C11 stage picker', () => {
    test('one tick-box per stage, all ticked at first; the note says what pressing the button makes; none ticked disables it; a new stage arrives ticked', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        const resultOn = page.locator('#scaffold-result-enabled');
        const labels = page.locator('#stage-export-picker label');
        const boxes = page.locator('#stage-export-picker input[type=checkbox]');
        const note = page.locator('#stage-export-note');
        const button = page.locator('#btn-export-stages');
        const ticks = () => boxes.evaluateAll((els) => els.map((b) => (b as HTMLInputElement).checked));
        const NO_ASSIGNMENTS = ' ⚠️ No tiles are assigned to any stage yet, so every video would look the same — assign tiles at the Synchronize step first.';

        await expect(page.locator('#scaffold-result-controls')).toBeHidden();
        await resultOn.check();
        await expect(button).toHaveText('Export practice videos');
        await expect(labels).toHaveText(['Full support', 'Stage 1', 'Stage 2', 'Stage 3']);
        expect(await ticks()).toEqual([true, true, true, true]);
        await expect(button).toBeEnabled();
        // Each video is the whole song: round(7 + 1.5) = 9 s, so 4 make about a minute.
        await expect(note).toHaveText(`4 videos in a single ZIP — Full support, Stage 1, Stage 2, Stage 3. Each is the full song, so allow roughly 1 min.${NO_ASSIGNMENTS}`);

        for (const i of [0, 1, 3]) await boxes.nth(i).uncheck();
        await expect(note).toHaveText(`One video: “see-song - Stage 2”.${NO_ASSIGNMENTS}`);
        await boxes.nth(2).uncheck();
        await expect(button).toBeDisabled();
        await expect(note).toHaveText('Tick at least one stage to export.');
        await boxes.nth(0).check();
        await boxes.nth(1).check();
        await expect(button).toBeEnabled();
        await expect(note).toHaveText(`2 videos in a single ZIP — Full support, Stage 1. Each is the full song, so allow roughly 1 min.${NO_ASSIGNMENTS}`);

        // In Sync: tile 1 to stage 1, and a fourth stage.
        await page.locator('#back-to-sync-from-result').click();
        await syncReady(page);
        await expect(stagesSwitch(page)).toBeChecked();
        await levelButton(page, 1).click();
        await navItems(page).nth(0).click();
        await levelButton(page, 1).click();
        await page.locator('#scaffold-add-level').click();
        expect((await hook(page, 'getStages')).config.levelCount).toBe(4);
        await toResult(page);
        // The earlier ticks are kept; the new stage starts ticked.
        await expect(labels).toHaveText(['Full support', 'Stage 1', 'Stage 2', 'Stage 3', 'Stage 4']);
        expect(await ticks()).toEqual([true, true, false, false, true]);
        await expect(note).toHaveText('3 videos in a single ZIP — Full support, Stage 1, Stage 4. Each is the full song, so allow roughly 1 min.');

        await resultOn.uncheck();
        await expect(page.locator('#scaffold-result-controls')).toBeHidden();
        await expect(page.locator('#btn-export-progressive')).toBeDisabled();
    });
});

test.describe('@C11 export engine', () => {
    test('with window.VideoEncoder deleted, a Full export records in real time (MediaRecorder)', async ({ page }) => {
        await page.addInitScript(() => { delete (window as any).VideoEncoder; });
        await timedProject(page);
        await toResult(page);
        const file = await captureDownload(page, () => page.locator('#download-full-mix').click());
        expect(file.name).toBe('see-song_full.webm');
        expect(muxingApp(file.buffer)).toBe(REALTIME_MUXER);
        expect(videoSize(file.buffer)).toEqual({ width: 1280, height: 720 });
    });

    test('after a fast-path failure, that export size records in real time for the rest of the session', async ({ page }) => {
        test.setTimeout(60_000);
        // The first AudioEncoder.configure() throws: the fast path encodes the audio
        // first, so the first fast render fails before it makes a video encoder.
        await page.addInitScript(encoderProbe({ failFirstAudioConfigure: true }));
        await timedProject(page);
        await toResult(page);
        // Pin the fast path at 720p, as if calibration had chosen it.
        expect(await hook(page, 'forceExportPath', 'fast')).toMatch(/^vp/);

        const first = await captureDownload(page, () => page.locator('#download-full-mix').click());
        expect(muxingApp(first.buffer), 'the failed fast render falls back to real time').toBe(REALTIME_MUXER);
        expect(await encoderCounts(page)).toMatchObject({ audioConfigures: 1, videoEncoders: 0 });

        // Recorded as it is: the fast path is not tried again at this size.
        const second = await captureDownload(page, () => page.locator('#download-full-mix').click());
        expect(muxingApp(second.buffer)).toBe(REALTIME_MUXER);
        expect(await encoderCounts(page)).toMatchObject({ audioConfigures: 1, videoEncoders: 0 });
        expect([first.name, second.name]).toEqual(['see-song_full.webm', 'see-song_full.webm']);
    });
});
