// Known defects in rows 1-5 (modes, upload, video import, tile detection and the
// Define view), as expected-fail tests. Each drives the app through the UI and
// then asserts the correct behaviour, so it fails today because of the defect
// and passes once the defect is fixed. The steps before each final assertion are
// covered by normal tests in ../characterisation/c01-c05.

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { captureDownload, hook, openApp } from '../support/app';
import { contrastRatio, parseColour } from '../support/colour';
import { manifest, pageAreaFile } from '../support/fixtures';
import { buildProject } from '../support/project';
import { revealSettings } from '../support/settings';
import {
    centreOf, chooseFiles, clickCanvas, clickTile, cropBox, defineReady, dragBy, fixtureFile, gradedBoard,
    importVideo, openManualPicker, outlineRects, sheetVideo, startBoard, startKaraoke, ticked, undoTop, VIDEO_SPECS,
} from '../characterisation/upload-define-helpers';

/** Each picture in the video picker's grid, as drawn on a canvas: its middle pixel's RGB. */
function gridMiddles(page: Page): Promise<number[][]> {
    return page.locator('#video-frame-grid img').evaluateAll(async (els) => {
        const imgs = els as HTMLImageElement[];
        await Promise.all(imgs.map((im) => im.decode()));
        return imgs.map((im) => {
            const c = document.createElement('canvas');
            c.width = im.naturalWidth;
            c.height = im.naturalHeight;
            const g = c.getContext('2d')!;
            g.drawImage(im, 0, 0);
            return [...g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)];
        });
    });
}

/**
 * For each frame in the picker's grid (whole 1280 x 720 frames of micro's video),
 * whether each card of the board's top row wears the highlight ring: the ring
 * (#ffd21e, red well above blue) runs just above the card's top edge at y 40.
 */
function topRowHighlights(page: Page): Promise<boolean[][]> {
    return page.locator('#video-frame-grid img').evaluateAll(async (els) => {
        const imgs = els as HTMLImageElement[];
        await Promise.all(imgs.map((im) => im.decode()));
        return imgs.map((im) => {
            const c = document.createElement('canvas');
            c.width = im.naturalWidth;
            c.height = im.naturalHeight;
            const g = c.getContext('2d')!;
            g.drawImage(im, 0, 0);
            return [181, 487, 793, 1099].map((x) => {
                const d = g.getImageData(x, 30, 1, 9).data;
                let redOverBlue = 0;
                for (let i = 0; i < d.length; i += 4) redOverBlue = Math.max(redOverBlue, d[i] - d[i + 2]);
                return redOverBlue > 100;
            });
        });
    });
}

const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('board mode: Save is enabled once a board has been created', {
    tag: ['@KD01', '@C01'],
}, async ({ page }) => {
    await startBoard(page);
    await expect(page.locator('#btn-global-save'), 'as soon as the board exists, before any tile').toBeEnabled({ timeout: 2_000 });
    await page.locator('#btn-add-tile').click();
    expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(1);
    await expect(page.locator('#btn-global-save')).toBeEnabled({ timeout: 2_000 });
});

// KD02, fixed (pending release): swapping the two songs' cards changed the line on each card and left the lists of
// names under them as they were, so each name stood under the card it had left and its × removed the other song. A
// swap now draws both lists again.
test('after the audio cards are swapped, the file lists follow the files, and the × beside a name removes that file', {
    tag: ['@KD02', '@C02'],
}, async ({ page }) => {
    await openApp(page);
    await chooseFiles(page, [
        fixtureFile('boards/a4p-4x4.pdf'), fixtureFile('audio/song8-full-44k.wav'), fixtureFile('audio/song30-backing-44k.wav'),
    ]);
    const names = (list: string) => page.locator(`${list} .card-file-item span`).allTextContents();
    const shown = async () => ({
        vocal: await names('#list-vocal'), backing: await names('#list-backing'),
        lines: [await page.locator('#status-vocal').textContent(), await page.locator('#status-backing').textContent()],
    });
    expect(await shown()).toEqual({ vocal: ['song8-full-44k.wav'], backing: ['song30-backing-44k.wav'], lines: ['song8-full-44k.wav', 'song30-backing-44k.wav'] });

    await page.locator('#card-vocal').click();
    await page.locator('#card-backing').click();
    expect(await hook(page, 'getFiles')).toMatchObject({ vocal: 'song30-backing-44k.wav', backing: 'song8-full-44k.wav' });
    expect(await shown()).toEqual({ vocal: ['song30-backing-44k.wav'], backing: ['song8-full-44k.wav'], lines: ['song30-backing-44k.wav', 'song8-full-44k.wav'] });
    // Neither card is left chosen, so the next click starts a new swap.
    await expect(page.locator('#card-vocal.selected, #card-backing.selected')).toHaveCount(0);

    // Swapped back, the lists follow again.
    await page.locator('#card-backing').click();
    await page.locator('#card-vocal').click();
    expect(await shown()).toEqual({ vocal: ['song8-full-44k.wav'], backing: ['song30-backing-44k.wav'], lines: ['song8-full-44k.wav', 'song30-backing-44k.wav'] });
    await page.locator('#card-vocal').click();
    await page.locator('#card-backing').click();

    // The × beside a name removes that song, and leaves the other.
    await page.locator('.card-file-item', { hasText: 'song30-backing-44k.wav' }).locator('.remove-btn').click();
    expect(await hook(page, 'getFiles')).toMatchObject({ vocal: null, backing: 'song8-full-44k.wav' });
    expect(await shown()).toEqual({ vocal: [], backing: ['song8-full-44k.wav'], lines: ['No audio loaded', 'song8-full-44k.wav'] });
    await expect(page.locator('#generate-button'), 'one song is enough to go on').toBeEnabled();
});

test.describe('video import of micro', () => {
    // One export of micro's video per worker, shared in order.
    test.describe.configure({ mode: 'default' });

    // KD03 and KD04 no longer show with micro's video since slice B2: a 720p video now draws Follow the sheet's page
    // from the PDF at the frame's size and its highlight as thick as the preview does, and the capture finds every step
    // and the chosen tile in it. The capture itself (sampleSceneFrames, matchFrameBox) is unchanged: a video whose
    // highlight is as faint as micro's was could still lose steps or crop a neighbour (test/README.md, KD03 and KD04).
    test('the capture keeps a frame for each of micro\'s 4 steps', {
        tag: ['@KD03', '@C03'],
    }, async ({ page }) => {
        await openManualPicker(page, await sheetVideo(page, 'micro'));
        const frames = await topRowHighlights(page);
        // Each step's card (the top row, left to right) is highlighted on a kept frame.
        expect([0, 1, 2, 3].map((card) => frames.some((lit) => lit[card]))).toEqual([true, true, true, true]);
    });

    test('Apply crops every frame to the tile chosen on the first', {
        tag: ['@KD04', '@C03'],
    }, async ({ page }) => {
        const { frames } = await openManualPicker(page, await sheetVideo(page, 'micro'));
        await page.locator('#btn-crop-apply').click();
        await expect(page.locator('#crop-status')).toHaveText(new RegExp(`^Cropped ${frames} frames?\\. `));
        // The first crop is the proposed tile's picture; every crop should show that picture.
        const middles = await gridMiddles(page);
        expect(middles.filter((m) => distance(m, middles[0]) > 60), 'crops whose middle differs from the first crop\'s')
            .toEqual([]);
    });

    // KD05, fixed (pending release): Apply to all frames and Use whole frames draw the frames' grid again
    // (renderVideoGrid), which ticked every frame that is not blank, so a frame the teacher had unticked went back
    // into the project. Drawn again for the same frames, each now keeps its tick.
    test('Apply and Use whole frames leave unticked frames unticked', {
        tag: ['@KD05', '@C03'],
    }, async ({ page }) => {
        const { frames } = await openManualPicker(page, await sheetVideo(page, 'micro'));
        await page.locator('#video-frame-grid input[type="checkbox"]').nth(1).uncheck();
        const want = [...Array(frames).keys()].map((i) => i !== 1);
        expect(await ticked(page)).toEqual(want);
        await page.locator('#btn-crop-apply').click();
        await expect(page.locator('#crop-status')).toHaveText(new RegExp(`^Cropped ${frames} frames?\\. `));
        expect(await ticked(page), 'after Apply').toEqual(want);
        await page.locator('#btn-crop-reset').click();
        await expect(page.locator('#crop-status')).toHaveText('Using whole frames.');
        expect(await ticked(page), 'after Use whole frames').toEqual(want);
    });

    // KD06, fixed (pending release): a value set on the crop editor's sensitivity slider becomes the project's detection
    // setting, but after Create (createProjectFromVideoFrames) the Define view's slider still showed its old value, not
    // the one Fill would use. Create now sets the slider and its words to the setting in use.
    test('after Create, the Define view\'s sensitivity slider shows the value chosen in the crop editor', {
        tag: ['@KD06', '@C03'],
    }, async ({ page }) => {
        await openManualPicker(page, await sheetVideo(page, 'micro'));
        await dragBy(page, await centreOf(page.locator('#video-crop-box')), 30, 20);
        const moved = await cropBox(page);
        await page.locator('#crop-sensitivity').fill('200');
        await expect.poll(() => cropBox(page)).not.toEqual(moved);
        await page.locator('#btn-video-create').click();
        await defineReady(page);
        expect((await undoTop(page)).gridConfig).toEqual({ contentThreshold: 200 });
        expect({
            value: await page.locator('#grid-sensitivity').inputValue(),
            label: await page.locator('#grid-sensitivity-val').textContent(),
        }).toEqual({ value: '200', label: 'Low' });
    });

    // KD07, fixed in slice B1: after Create (createProjectFromVideoFrames) the captured frames used to stay in memory,
    // in the hidden picker (#video-frame-grid, #video-crop-img) and in _videoCandidates and _videoCroppedUrls.
    // releaseVideoFrames lets go of them. Of the object URLs, the video's is revoked (handleVideoImport) and the song's
    // is in use.
    test('after Create, the picker lets go of the captured frames, and only the song\'s object URL is left', {
        tag: ['@KD07', '@C03'],
    }, async ({ page }) => {
        const video = await sheetVideo(page, 'micro');
        // Record every object URL made and revoked from the next page load on.
        await page.addInitScript(() => {
            const calls: string[][] = [];
            (window as any).__objectUrlCalls = calls;
            const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
            URL.createObjectURL = (obj: Blob | MediaSource) => {
                const url = create.call(URL, obj);
                calls.push(['create', url]);
                return url;
            };
            URL.revokeObjectURL = (url: string) => {
                calls.push(['revoke', url]);
                revoke.call(URL, url);
            };
        });
        await openManualPicker(page, video);
        await page.locator('#btn-video-create').click();
        await defineReady(page);

        // Every object URL made since the page loaded is revoked, except the ones media elements play (the song).
        const calls = await page.evaluate(() => (window as any).__objectUrlCalls as string[][]);
        const revoked = new Set(calls.filter(([what]) => what === 'revoke').map(([, url]) => url));
        const playing = await page.evaluate(() => [...document.querySelectorAll('audio, video')].map((m) => (m as HTMLMediaElement).src));
        expect(calls.filter(([what, url]) => what === 'create' && !revoked.has(url) && !playing.includes(url))).toEqual([]);
        // The picker keeps no frame.
        expect({
            framesInGrid: await page.locator('#video-frame-grid img').count(),
            frameInEditor: /^(data|blob):/.test((await page.locator('#video-crop-img').getAttribute('src')) ?? ''),
            framesHeld: (await hook(page, 'getUi')).videoFramesHeld,
        }).toEqual({ framesInGrid: 0, frameInEditor: false, framesHeld: 0 });
    });
});

// KD08, fixed (pending release): the crop editor's sensitivity slider stored its value and searched the frame again,
// but the search (detectFrameTiles) always used the one margin, FRAME_INK_MARGIN, so the tiles found never changed.
// The margin now follows the sensitivity (frameInkMargin): the measured one as a project starts, lower when more
// sensitive, higher when less.
test('the crop sensitivity slider changes which tiles are found on a frame', {
    tag: ['@KD08', '@C03'],
}, async ({ page }) => {
    await openManualPicker(page, await sheetVideo(page, 'faint'));
    const found: Record<string, number[][]> = {};
    for (const value of ['150', '200', '254']) {
        await dragBy(page, await centreOf(page.locator('#video-crop-box')), 30, 20);
        const moved = await cropBox(page);
        await page.locator('#crop-sensitivity').fill(value);
        await expect.poll(() => cropBox(page), `box proposed again at ${value}`).not.toEqual(moved);
        found[value] = await outlineRects(page);
    }
    const counts = ['150', '200', '254'].map((value) => found[value].length);
    // On a row of tiles from dark to faint, the highest setting finds more of them than the lowest.
    expect(found['254'].length, `tiles found at 254 (${found['150'].length} at 150)`).toBeGreaterThan(found['150'].length);
    // And it is the faint ones that the lower settings lose: the darkest is found at every setting, a more sensitive
    // setting never finds fewer, and each tile found at the lowest is found at the highest, where it was.
    expect(counts[0], `tiles found at 150, 200 and 254: ${counts.join(', ')}`).toBeGreaterThanOrEqual(1);
    expect(counts[1], `tiles found at 150, 200 and 254: ${counts.join(', ')}`).toBeGreaterThanOrEqual(counts[0]);
    expect(counts[2], `tiles found at 150, 200 and 254: ${counts.join(', ')}`).toBeGreaterThanOrEqual(counts[1]);
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
    for (const tile of found['150']) {
        expect(found['254'].some((other) => near(tile, other)), `the tile at ${tile.join(', ')} found at 150 is found at 254 too`).toBe(true);
    }
});

test.fail('Reconstruct automatically recovers all 8 steps of a sheet video, in order and on time', {
    tag: ['@known-defect', '@KD09', '@C03'],
    annotation: {
        type: 'known-defect',
        description: 'Reconstructing the app\'s own sheet-mode video of an 8-step project (eight) gives 2 steps, the first '
            + 'from 0 s (reconstructFullPageProject, index.tsx). Found in Release 0; looked into on 23 December. The capture '
            + 'keeps a frame within 0.3 s of each step\'s tap (sampleSceneFrames), so it is not at fault. What is: the tiles '
            + 'found on a frame are the pictures inside the cards, and the glow is sought in a thin ring just outside each '
            + '(regionHighlightScore), well short of the card\'s edge where the glow is; a region\'s score is absolute, so a '
            + 'card\'s own coloured border beats any glow (one region scored 140 on every frame before the scroll, whichever '
            + 'card glowed); and the sheet scrolls part-way through, which one set of regions in the frame cannot describe.',
    },
}, async ({ page }) => {
    const video = await sheetVideo(page, 'eight');
    await openApp(page);
    expect(await importVideo(page, video)).toBe('fullpage');
    await page.locator('#btn-fullpage-reconstruct').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');

    // The project's 8 steps are 8 different tiles, tapped at 0.5, 1.3, ... 6.1 s.
    const taps = VIDEO_SPECS.eight().taps!.slice(0, 8);
    const { steps } = await hook(page, 'getOrder');
    const starts = (await hook(page, 'getTimings')).map((t) => t.start);
    expect({ steps: steps.length, tiles: new Set(steps.map((s) => s.sym)).size }).toEqual({ steps: 8, tiles: 8 });
    // Each step starts within 0.75 s of its tap (a frame is kept once the picture has settled).
    expect(starts.map((s, i) => Math.abs(s - taps[i]) <= 0.75), `step starts ${starts.join(', ')}`)
        .toEqual(taps.map(() => true));
});

// KD09 on a board that fits the frame, so that nothing scrolls: the 16:9 slide of 4 x 2 tiles. It fares worse.
test.fail('Reconstruct automatically recovers all 8 steps of a sheet video whose board fits the frame, in order and on time', {
    tag: ['@known-defect', '@KD09', '@C03'],
    annotation: {
        type: 'known-defect',
        description: 'Reconstructing the app\'s own sheet-mode video of the same 8 steps on the 16:9 slide board, which '
            + 'never scrolls, gives 1 step from 0 s. 7 of the 8 tiles are found, as their pictures; one region scores 20 on '
            + 'every frame, and the glow adds about 2 to the glowing card\'s score of 1 (regionHighlightScore, index.tsx). '
            + 'Seen on 23 December.',
    },
}, async ({ page }) => {
    test.setTimeout(120_000);
    const spec = { ...VIDEO_SPECS.eight(), board: 'slide-16x9', name: 'eight-slide' };
    await buildProject(page, spec);
    await revealSettings(page);
    await page.locator('.seg-group[data-style="displayMode"] button[data-value="1"]').click();
    expect((await hook(page, 'getStyle')).presentationMode).toBe('sheet');
    await hook(page, 'forceExportPath', 'fast');
    const video = await captureDownload(page, () => page.locator('#download-full-mix').click(), 60_000);

    await openApp(page);
    expect(await importVideo(page, video)).toBe('fullpage');
    await page.locator('#btn-fullpage-reconstruct').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
    const taps = spec.taps!.slice(0, 8);
    const { steps } = await hook(page, 'getOrder');
    const starts = (await hook(page, 'getTimings')).map((t) => t.start);
    expect({ steps: steps.length, tiles: new Set(steps.map((s) => s.sym)).size }).toEqual({ steps: 8, tiles: 8 });
    expect(starts.map((s, i) => Math.abs(s - taps[i]) <= 0.75), `step starts ${starts.join(', ')}`)
        .toEqual(taps.map(() => true));
});

// KD07 for the other way a video becomes a project: Reconstruct automatically lets go of the frames too.
test('after Reconstruct, the picker lets go of the captured frames too', { tag: ['@KD07', '@C03'] }, async ({ page }) => {
    const video = await sheetVideo(page, 'eight');
    await openApp(page);
    expect(await importVideo(page, video)).toBe('fullpage');
    expect((await hook(page, 'getUi')).videoFramesHeld, 'the frames captured from the video').toBeGreaterThan(0);
    await page.locator('#btn-fullpage-reconstruct').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
    expect((await hook(page, 'getUi')).videoFramesHeld, 'the frames held once the project is made').toBe(0);
});

test.describe('re-detection and the selection', () => {
    // KD10, fixed (pending release) in B3: re-detection kept the selected tile numbers, so a press after it could throw
    // on a tile that had gone. runGridDetection clears the selection on the page it re-detects.
    test('re-detection drops selected tiles that no longer exist, so the next canvas press does not throw', {
        tag: ['@KD10', '@C04'],
    }, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await startKaraoke(page, { board: [gradedBoard()] });
        await clickTile(page, 8);
        expect((await hook(page, 'getUi')).selected).toEqual([8]);
        await page.locator('#grid-sensitivity').fill('200');
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(3);

        await clickCanvas(page, { x: 20, y: 20 });
        const { selected } = await hook(page, 'getUi');
        expect(errors, 'errors thrown in the page').toEqual([]);
        expect(selected.filter((i) => i >= 3), 'selected tiles past the last').toEqual([]);
    });
});

test('zooming in enlarges the board on screen at a 1280 px viewport', {
    tag: ['@KD11', '@C05'],
}, async ({ page }) => {
    await startKaraoke(page);
    const canvas = page.locator('#define-canvas');
    const shown = (await canvas.boundingBox())!.width;
    await page.locator('#btn-zoom-in').click();
    expect((await hook(page, 'getUi')).zoomLevel).toBeCloseTo(1.1, 10);
    expect((await canvas.boundingBox())!.width, `on-screen width (${shown} before)`).toBeGreaterThan(shown * 1.05);
});

test('a press on stacked tiles picks the topmost (newest) tile', {
    tag: ['@KD12', '@C05'],
}, async ({ page }) => {
    await startBoard(page);
    await page.locator('#btn-add-tile').click();
    await page.locator('#btn-add-tile').click();
    expect((await hook(page, 'getPages'))[0].tiles.map((t) => [t.x, t.y])).toEqual([[322, 486.5], [322, 486.5]]);
    await clickCanvas(page, { x: 20, y: 20 });
    expect((await hook(page, 'getUi')).selected).toEqual([]);
    await clickTile(page, 1);
    expect((await hook(page, 'getUi')).selected).toEqual([1]);
});

// KD55: a PDF was read through its page area only (pdf.js's getViewport draws the CropBox clipped to the MediaBox and
// nothing outside it), so artwork the file keeps outside it was lost. A PDF chosen as the board is now looked round, and
// where there is more, Start asks which to use; "The whole sheet" reads the page as far as the artwork goes. That is
// the artwork and a little clear paper round it, not the sheet's own 1190 x 1683: pdf.js does not say how large the
// sheet is (docs/verification/whole-page-feasibility.md). crop-hides-art is a 3 x 3 board on an A4 sheet whose page area
// is inset 60 x 120 pt: as the PDF shows it the page is 950 x 1203 px and every outer tile is cut.
// whole-sheet.spec.ts has the question, the other answer, saving and reopening, and the turned and offset pages.
test('a PDF whose page area cuts the artwork can be read whole', {
    tag: ['@KD55', '@C02'],
}, async ({ page }) => {
    const sheet = manifest().pageAreas['crop-hides-art'].pages[0];
    await startKaraoke(page, { board: [pageAreaFile('crop-hides-art')], sheet: 'whole' });
    const [pg] = await hook(page, 'getPages');
    const [box] = await hook(page, 'getPageBoxes');
    // Wider than the page area on every side, and no wider than the sheet the artwork is drawn on.
    expect(box, 'how much wider than its page area the page is read, in points').toEqual({ left: 44, top: 59, right: 43, bottom: 59 });
    expect([pg.width, pg.height]).toEqual([950 + (box!.left + box!.right) * 2, 1203 + (box!.top + box!.bottom) * 2]);
    expect(pg.width).toBeLessThanOrEqual(Math.trunc(sheet.width * 2));
    expect(pg.height).toBeLessThanOrEqual(Math.trunc(sheet.height * 2));
    // Every tile of the sheet is there, and whole: the size the fixture draws it, with its border (2.5 pt wide).
    expect(pg.tiles).toHaveLength(sheet.tiles.length);
    for (const t of pg.tiles) {
        expect(Math.abs(t.width - (sheet.tiles[0].w + 2.5) * 2), `a tile ${t.width} px wide`).toBeLessThanOrEqual(3);
        expect(Math.abs(t.height - (sheet.tiles[0].h + 2.5) * 2), `a tile ${t.height} px tall`).toBeLessThanOrEqual(3);
    }
});

// KD69, found building the package's dialogs (18 December) and fixed (pending release): a destructive confirmation's
// title was the stylesheet's red, #c5221f, on the themed dialog (#363280): about 1.9:1, below even the 3:1 that large
// text needs. The stylesheet's rule now takes the theme's own danger colour, as the export's message already did. (A
// neutral confirmation's title, dark blue and 1.4:1 before, takes the theme's title colour: package.spec.ts checks it.)
test('a destructive confirmation\'s title can be read on the dialog: at least 3:1, as large text needs', {
    tag: ['@KD69', '@C02'],
}, async ({ page }) => {
    await openApp(page);
    await chooseFiles(page, [fixtureFile('boards/a4p-4x4.pdf')]);
    await page.locator('#btn-clear-uploads').click();
    const modal = page.locator('.warning-modal-overlay:visible');
    await expect(modal.locator('.warning-modal-title')).toHaveText('🗑️ Clear all uploads?');
    const [fg, bg] = await modal.evaluate((o) => [
        getComputedStyle(o.querySelector('.warning-modal-title')!).color,
        getComputedStyle(o.querySelector('.warning-modal-content')!).backgroundColor,
    ]);
    expect(contrastRatio(parseColour(fg), parseColour(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
});

// ---- Found in the Refine Grid view by the review of 22 December ------------------

// KD134: the question Clear asks before it takes a page's tiles away says that they cannot be brought back.
test.fail('the Clear question does not say its tiles are gone for good, when Undo brings them back', {
    tag: ['@known-defect', '@KD134', '@C05'],
    annotation: {
        type: 'known-defect',
        description: 'The Clear handler of the Refine Grid view (dom.define.btnClear, index.tsx) asks "This removes all N tile(s) defined on this page, along with their ordering. This can\'t be undone." It then takes a step of Undo like any other edit, and one Undo puts every tile back, with its place in the order. The words were true before Undo covered the Refine Grid view (KD13) and were left behind.',
    },
}, async ({ page }) => {
    await startKaraoke(page);
    const tiles = async () => (await hook(page, 'getPages'))[0].tiles.length;
    const before = await tiles();
    expect(before, 'the board\'s tiles').toBe(16);
    await page.locator('#btn-clear-page').click();
    const question = page.locator('.warning-modal-overlay:not([id])');
    const words = await question.locator('.warning-modal-body').innerText();
    await question.getByRole('button', { name: 'Clear tiles' }).click();
    expect(await tiles(), 'cleared').toBe(0);
    await page.locator('#btn-global-undo').click();
    expect(await tiles(), 'one Undo brings every tile back').toBe(before);
    expect(words, 'the question, asked of tiles that one Undo brings back').not.toMatch(/can.t be undone|cannot be undone/i);
});

// KD136: the keys that take the selected tiles out answered from any control that was not a text box or a slider.
// Fixed (pending release): they answer from the editing surface alone.
test('Delete and Backspace take the selected tiles out from the page itself and the Refine Grid view\'s own controls, and from no other control', {
    tag: ['@KD136', '@C16'],
}, async ({ page }) => {
    await startKaraoke(page);
    const tiles = async () => (await hook(page, 'getPages'))[0].tiles.length;
    const selected = async () => (await hook(page, 'getUi')).selected;
    expect(await tiles()).toBe(16);

    // Every control that is shown outside the Refine Grid view and can take the focus: the bar's home link and steps,
    // Undo, Redo, Save, Open, the guide. From none of them does either key alter the board.
    const controls = page.locator('a[href]:visible, button:visible, select:visible, summary:visible');
    const outside: number[] = [];
    const ids: string[] = [];
    for (let i = 0, n = await controls.count(); i < n; i++) {
        const where = await controls.nth(i).evaluate((el) => ({
            inView: !!el.closest('#define-symbols-view'), off: (el as HTMLButtonElement).disabled === true, id: el.id,
        }));
        if (where.inView || where.off) continue;
        outside.push(i);
        ids.push(where.id);
    }
    expect(ids, 'Save, Open and the guide are among the controls outside the view').toEqual(expect.arrayContaining(['btn-global-save', 'btn-global-load', 'btn-global-help']));
    expect(outside.length, `controls outside the view (${ids.join(', ')})`).toBeGreaterThanOrEqual(5);
    await clickTile(page, 0);
    for (const i of outside) {
        const control = controls.nth(i);
        await control.focus();
        await expect(control).toBeFocused();
        const name = await control.evaluate((el) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`);
        for (const key of ['Delete', 'Backspace']) {
            await page.keyboard.press(key);
            expect(await tiles(), `${key} with the focus on ${name}`).toBe(16);
        }
        expect(await selected(), `the tile stays selected after the keys on ${name}`).toEqual([0]);
    }

    // From the page itself, where a click on a tile leaves the focus, each key takes the selected tile out, as before.
    await clickTile(page, 0);
    await expect(page.locator('body')).toBeFocused();
    await page.keyboard.press('Delete');
    expect(await tiles(), 'Delete after a click on a tile').toBe(15);
    await clickTile(page, 0);
    await page.keyboard.press('Backspace');
    expect(await tiles(), 'Backspace after a click on a tile').toBe(14);
    // And from one of the view's own controls: a tile chosen, the page zoomed with its button, then the key.
    await clickTile(page, 0);
    await page.locator('#btn-zoom-in').click();
    await expect(page.locator('#btn-zoom-in')).toBeFocused();
    await page.keyboard.press('Backspace');
    expect(await tiles(), 'Backspace with the focus on Zoom in').toBe(13);
    // One Undo for each tile taken out.
    for (const left of [14, 15, 16]) {
        await page.locator('#btn-global-undo').click();
        expect(await tiles()).toBe(left);
    }
});

test('on a page that makes a board of cards, Delete and Backspace take the selected card out from the board and its tray, and from no control of the bar', {
    tag: ['@KD136', '@C16'],
}, async ({ page }) => {
    await page.goto('/resource-creator-rhythm/');
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await defineReady(page);
    const tray = page.locator('#resource-tray');
    const place = (name: string) => tray.getByRole('button', { name: new RegExp(`^Place ${name}\\b`) });
    for (const name of ['Cherry', 'Shh', 'Cherry']) await place(name).click();
    const cards = async () => (await hook(page, 'getPages'))[0].tiles.length;
    const selected = async () => (await hook(page, 'getUi')).selected;
    expect(await cards()).toBe(3);

    await clickTile(page, 0);
    expect(await selected(), 'a click on a card chooses it').toEqual([0]);
    for (const id of ['#btn-global-save', '#btn-global-load', '#btn-global-help']) {
        await page.locator(id).focus();
        await expect(page.locator(id)).toBeFocused();
        for (const key of ['Delete', 'Backspace']) {
            await page.keyboard.press(key);
            expect(await cards(), `${key} with the focus on ${id}`).toBe(3);
        }
    }
    expect(await selected()).toEqual([0]);
    // From the tray, which is part of the board that is being made, and from the page itself, the key answers.
    await place('Shh').focus();
    await page.keyboard.press('Delete');
    expect(await cards(), 'Delete with the focus on a card of the tray').toBe(2);
    await clickTile(page, 0);
    await page.keyboard.press('Backspace');
    expect(await cards(), 'Backspace after a click on a card').toBe(1);
});
