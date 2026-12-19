import { test, expect } from './support/test';
import { hook, openApp, pngSize, undoInfo } from './support/app';
import { buildProject } from './support/project';

/**
 * The test hook itself, on an empty project. Hooks that need a built project
 * (exportFrameAt with stages, the state accessors after edits) are exercised by
 * the suites that build one.
 */
test.describe('test hook @hooks', () => {
    test('is installed once init() has run, and its accessors return plain state', async ({ page }) => {
        await openApp(page);
        expect(await hook(page, 'getView')).toEqual({ view: 'upload-view', mode: 'karaoke', page: 0, title: '' });
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 0 });
        expect(await hook(page, 'getTimings')).toEqual([]);
        expect(await hook(page, 'getPages')).toEqual([]);
        expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: null, backing: null });
        expect(await hook(page, 'getTiming')).toEqual({ latencyOffset: 0 });
        expect(await hook(page, 'getRound')).toEqual({
            start: -1, end: -1, enabled: false, voices: 2, gap: 4, countdown: true, countInBeats: 4,
        });
        // Recorded as it is: init() normalises the default entries [2, 4, 6] against
        // an empty tile list.
        expect((await hook(page, 'getCanon')).entries).toEqual([1, 1, 1]);
        expect((await hook(page, 'getStyle')).presentationMode).toBe('conveyor');
        const stages = await hook(page, 'getStages');
        expect(stages.config.levelModes.slice(0, 3)).toEqual(['symbol', 'word', 'blank']);
        expect(stages.steps).toEqual([]);
        expect(await undoInfo(page)).toEqual({ depth: 0, redoDepth: 0, sizes: [] });
        expect(await hook(page, 'getUi')).toEqual({
            syncPlaybackRate: 1, orderLoopMode: false, orderInsertAt: -1, scaffoldLastTile: -1,
            canonPickVoice: 1, canonPhrasePicking: false, canonLoopPicking: false,
            defineScale: 1, exporting: false, reduceFixed: null, videoFramesHeld: 0,
            selected: [], dragAction: 'none', isDragging: false, zoomLevel: 1, timelineZoom: 100,
            selectedSyncIndex: -1, syncScrollX: 0, isRecordingSync: false, currentSyncIndex: 0,
            currentPageIndex: 0,
        });
    });

    test('draws frames at the preview and export sizes, then restores the preview canvas', async ({ page }) => {
        await openApp(page);
        for (const [height, width] of [[360, 640], [720, 1280], [1080, 1920]]) {
            const frame = await hook(page, 'frameAtSize', 0, height);
            expect(await pngSize(page, frame)).toEqual({ w: width, h: height });
            expect(await hook(page, 'exportFrameAt', 'single', 0, height)).toBe(frame);
        }
        expect((await hook(page, 'getPreview')).canvas).toEqual({ w: 640, h: 360 });
        expect((await hook(page, 'getStyle')).exportRes).toBe('720');
    });

    // The codec is the one the open project's Full video takes. This Chromium encodes H.264 and not AAC
    // (environment.spec.ts), so a project with no song would be an MP4 and one with its song a WebM.
    test('pins the export path for the current export size', async ({ page }) => {
        await openApp(page);
        expect(await hook(page, 'forceExportPath', 'realtime')).toBeNull();
        expect(await hook(page, 'forceExportPath', 'fast'), 'no song: H.264').toBe('avc1.640028');
        expect(await hook(page, 'forceExportPath', null)).toBeNull();
        await buildProject(page, 'micro');
        expect(await hook(page, 'forceExportPath', 'fast'), 'a song and no AAC encoder: VP9').toBe('vp09.00.10.08');
        expect(await hook(page, 'forceExportPath', null)).toBeNull();
    });
});
