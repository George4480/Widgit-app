// Exports: the videos the Result view's buttons make, read back as files.
//
// Fast path (WebCodecs) at 1280×720, Full and Backing, for every reference project:
//   - a VP9 track at 1280×720 and an Opus track. A Backing video with no
//     backing file has no audio track: it is a silent video of the Full length;
//   - ceil(length × 30) frames ±1, where length is the longer of the track and
//     the tiles (the last tile's end + 1.5 s, or a canon's following voices);
//   - the first audio block within one frame of the first video frame;
//   - first and last frames not blank, and the frame mid-way through tile 3
//     matching what exportFrameAt says the export draws there. The video is
//     lossy, so the match is PSNR ≥ 30 dB, never identity;
//   - the decoded audio against test/expected/pcm.json (see support/exports.ts).
// Real-time path (MediaRecorder): micro's Full video, length ±200 ms. It is
//   timed by the live audio clock, so its frames are never compared.
// Progressive video (always real time): micro, (stages + 1) × (2.5 s + song) ±200 ms.
// Stage videos (fast path): micro, one stage as one file, every stage as a zip.
// Length (fast path), recorded as it is: the last tile in the order sets it,
//   not the tile that ends last; a canon's leader doesn't count, so the video
//   can cut its ending loop short.
//
// Record the audio again only in a commit marked [audio]:
//   SEESONG_RECORD=1 npm run test:e2e -- export

import JSZip from 'jszip';
import type { Page } from '@playwright/test';
import { hook } from './support/app';
import {
    analyseVideo, exportFile, fileBase, FPS, frameCount, matchPcm, setExportSize, songSec, TITLE_SEC,
    type VideoAnalysis,
} from './support/exports';
import { segButton } from './characterisation/c10-11-helpers';
import { openSaved, savedJson } from './characterisation/c12-16-helpers';
import { manifest } from './support/fixtures';
import { buildProject, type ProjectSpec } from './support/project';
import { expect, test } from './support/test';
import { parseWebm, trackBlocks } from './support/webm';

const FRAME = 1 / FPS;
const REALTIME_TOLERANCE = 0.2;
const MIN_PSNR = 30;
/** A frame of one flat colour has no spread of brightness; every drawn frame has some. */
const MIN_LUMA_STD = 2;

/** Short projects run in every suite; `long` (3 minutes of video, twice) is @slow. */
const PROJECTS = ['micro', 'basic', 'multipage-repeats', 'image-board', 'round', 'canon', 'long'];
const SLOW = new Set(['long']);

const midFrame = (step: { start: number; end: number }) => Math.round(((step.start + step.end) / 2) * FPS);

function expectNotBlank(a: VideoAnalysis, what: string): void {
    expect(a.firstFrame.lumaStd, `${what}: first frame is not blank`).toBeGreaterThan(MIN_LUMA_STD);
    expect(a.lastFrame.lumaStd, `${what}: last frame is not blank`).toBeGreaterThan(MIN_LUMA_STD);
}

/**
 * The length an export should have, worked out here from the fixtures and the
 * timings rather than taken from the hook, which the hook is then checked
 * against. A canon's following voices are left to the hook.
 */
async function expectedSongSec(page: Page, spec: ProjectSpec): Promise<number> {
    const song = await songSec(page);
    const timings = await hook(page, 'getTimings');
    const last = timings[timings.length - 1];
    const audio = manifest().audio;
    const tracks = [spec.audio!.full!, spec.audio!.backing].filter(Boolean) as string[];
    // Stems of one song are the same length, so Full and Backing videos are too.
    expect(new Set(tracks.map((t) => audio[t].seconds)).size, `${spec.name}: stems of one length`).toBe(1);
    const own = Math.max(audio[tracks[0]].seconds, (last.end || last.start) + 1.5);
    if (spec.canon) expect(song).toBeGreaterThanOrEqual(own - 1e-6);
    else expect(song, `${spec.name}: the hook's length`).toBeCloseTo(own, 6);
    return song;
}

async function title(page: Page): Promise<string> {
    return fileBase((await hook(page, 'getView')).title);
}

test.describe('exports', () => {
    for (const project of PROJECTS) {
        const slow = SLOW.has(project);
        test(`${project}: Full and Backing videos on the fast path, 1280×720`, {
            tag: slow ? ['@export', '@C11', '@slow'] : ['@export', '@C11'],
        }, async ({ page }) => {
            test.setTimeout(slow ? 1_200_000 : 300_000);
            const spec = await buildProject(page, project);
            await setExportSize(page, 720);
            const song = await expectedSongSec(page, spec);
            const base = await title(page);
            const mid = midFrame((await hook(page, 'getTimings'))[2]);
            const png = await hook(page, 'exportFrameAt', 'single', mid / FPS, 720);

            for (const track of ['full', 'backing'] as const) {
                const what = `${project} ${track}`;
                const file = await exportFile(page, track === 'full' ? '#download-full-mix' : '#download-backing', {
                    path: 'fast', timeoutSec: slow ? 540 : 180,
                });
                expect(file.name).toBe(`${base}_${track}.webm`);
                const a = await analyseVideo(page, file.buffer, [{ frame: mid, png }]);
                expect(a.video).toMatchObject({ codec: 'V_VP9', width: 1280, height: 720 });
                expect(a.video.first, `${what}: video starts at 0`).toBe(0);
                expect(Math.abs(a.video.frames - frameCount(song)), `${what}: frames`).toBeLessThanOrEqual(1);
                if (track === 'backing' && !spec.audio!.backing) {
                    expect(a.audio, `${what}: no backing file, so no audio track`).toBeNull();
                } else {
                    expect(a.audio?.codec, `${what}: audio track`).toBe('A_OPUS');
                    expect(Math.abs(a.audio!.first - a.video.first), `${what}: audio start`).toBeLessThanOrEqual(FRAME);
                    expect(Math.abs(a.pcm!.duration - song), `${what}: audio length`).toBeLessThanOrEqual(FRAME);
                    expect(a.pcm!.peak, `${what}: audio is not silent`).toBeGreaterThan(0.01);
                }
                expectNotBlank(a, what);
                expect(a.psnr[0], `${what}: mid tile 3 is what exportFrameAt draws`).toBeGreaterThanOrEqual(MIN_PSNR);
                matchPcm(project, track, a.pcm);
            }
        });
    }

    test('micro: Full video on the real-time path', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const spec = await buildProject(page, 'micro');
        await setExportSize(page, 720);
        const song = await expectedSongSec(page, spec);
        const file = await exportFile(page, '#download-full-mix', { path: 'realtime', timeoutSec: 120 });
        expect(file.name).toBe(`${await title(page)}_full.webm`);
        const a = await analyseVideo(page, file.buffer);
        expect(a.video).toMatchObject({ width: 1280, height: 720 });
        expect(['V_VP9', 'V_VP8']).toContain(a.video.codec);
        // Frames come when the canvas is painted, so the length is the last
        // frame's time plus one frame.
        const length = a.video.last + FRAME - a.video.first;
        expect(Math.abs(length - song), `video length ${length.toFixed(3)} s`).toBeLessThanOrEqual(REALTIME_TOLERANCE);
        expect(a.audio?.codec).toBe('A_OPUS');
        // MediaRecorder starts its audio track a little after the first frame
        // (28–34 ms here): start-up jitter, so the real-time tolerance applies.
        expect(Math.abs(a.audio!.first - a.video.first), 'audio start').toBeLessThanOrEqual(REALTIME_TOLERANCE);
        // Recorded as it is: the audio track ends with the song's audio, not
        // with the video, which runs on to the last tile's end + 1.5 s.
        const audioSec = manifest().audio[spec.audio!.full!].seconds;
        expect(Math.abs(a.pcm!.duration - audioSec), `audio length ${a.pcm!.duration.toFixed(3)} s`)
            .toBeLessThanOrEqual(REALTIME_TOLERANCE);
        expect(a.pcm!.peak, 'audio is not silent').toBeGreaterThan(0.01);
        expectNotBlank(a, 'real-time');
    });

    test('micro: progressive video', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const spec = await buildProject(page, 'micro');
        await setExportSize(page, 720);
        const song = await expectedSongSec(page, spec);
        const total = (spec.stages!.count + 1) * (TITLE_SEC + song);
        expect(await hook(page, 'progressiveDurationSec')).toBeCloseTo(total, 6);
        const file = await exportFile(page, '#btn-export-progressive', { timeoutSec: total + 90 });
        expect(file.name).toBe(`${await title(page)}_progressive.webm`);
        const a = await analyseVideo(page, file.buffer);
        expect(a.video).toMatchObject({ width: 1280, height: 720 });
        const length = a.video.last + FRAME - a.video.first;
        expect(Math.abs(length - total), `video length ${length.toFixed(3)} s`).toBeLessThanOrEqual(REALTIME_TOLERANCE);
        expect(a.audio?.codec).toBe('A_OPUS');
        expect(Math.abs(a.audio!.first - a.video.first), 'audio start').toBeLessThanOrEqual(REALTIME_TOLERANCE);
        // As in the real-time single export, the audio track ends when the
        // last section's audio does, before that section's tiles finish.
        const audioEnd = total - (song - manifest().audio[spec.audio!.full!].seconds);
        expect(Math.abs(a.pcm!.duration - audioEnd), `audio length ${a.pcm!.duration.toFixed(3)} s`)
            .toBeLessThanOrEqual(REALTIME_TOLERANCE);
        expectNotBlank(a, 'progressive');
    });

    test('micro: stage videos, one stage as one file and every stage as a zip', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const spec = await buildProject(page, 'micro');
        await setExportSize(page, 720);
        const song = await expectedSongSec(page, spec);
        const base = await title(page);
        const count = spec.stages!.count;
        const boxes = page.locator('#stage-export-picker input[type=checkbox]');
        await expect(boxes).toHaveCount(count + 1);

        // One stage ticked: one video, named after the stage, drawing that stage.
        const stage = 2;
        const levels = (await hook(page, 'getStages')).steps;
        const step = levels.findIndex((l) => l > 0 && l <= stage);
        expect(step, `a step hidden at stage ${stage}`).toBeGreaterThanOrEqual(0);
        const frame = midFrame((await hook(page, 'getTimings'))[step]);
        const atStage = await hook(page, 'exportFrameAt', 'stage', frame / FPS, 720, { stage });
        const atFull = await hook(page, 'exportFrameAt', 'stage', frame / FPS, 720, { stage: 0 });
        expect(atStage, 'the stage hides a tile there').not.toBe(atFull);
        for (let i = 0; i <= count; i++) await boxes.nth(i).setChecked(i === stage);
        const one = await exportFile(page, '#btn-export-stages', { path: 'fast', timeoutSec: 120 });
        expect(one.name).toBe(`${base} - Stage ${stage}.webm`);
        const a = await analyseVideo(page, one.buffer, [{ frame, png: atStage }, { frame, png: atFull }]);
        expect(Math.abs(a.video.frames - frameCount(song)), 'frames').toBeLessThanOrEqual(1);
        expect(a.audio?.codec, 'stage videos use the Full track').toBe('A_OPUS');
        expect(a.psnr[0], `the stage ${stage} video draws stage ${stage}`).toBeGreaterThanOrEqual(MIN_PSNR);
        expect(a.psnr[0] - a.psnr[1], 'and is clearly closer to it than to full support').toBeGreaterThan(3);

        // Every stage ticked: one zip, holding one video per stage.
        for (let i = 0; i <= count; i++) await boxes.nth(i).setChecked(true);
        const zip = await exportFile(page, '#btn-export-stages', { timeoutSec: 240 });
        expect(zip.name).toBe(`${base} - practice videos.zip`);
        const entries = (await JSZip.loadAsync(zip.buffer)).files;
        const names = ['Full support', ...Array.from({ length: count }, (_, i) => `Stage ${i + 1}`)]
            .map((n) => `${base} - ${n}.webm`);
        expect(Object.keys(entries).sort()).toEqual([...names].sort());
        for (const name of names) {
            const video = parseWebm(Buffer.from(await entries[name].async('uint8array')));
            const frames = trackBlocks(video, 'video').length;
            expect(Math.abs(frames - frameCount(song)), `${name}: frames`).toBeLessThanOrEqual(1);
            expect(trackBlocks(video, 'audio').length, `${name}: audio`).toBeGreaterThan(0);
        }
    });
});

// The video's length is the longest of the song, the last tile in the order's
// end + 1.5 s, and a canon's following voices' ends + 1.5 s
// (tileTimelineDuration, index.tsx 7084). Both tests export on the fast path,
// so the frame count is the length to the frame.
test.describe('export length', () => {
    test('micro: the last tile in the order sets the length, not the tile that ends last', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        // micro's tiles run 1–2.5, 2.5–4, 4–5.5 and 5.5–7 s over an 8 s song.
        // In this copy of its saved file, tile 2 ends at 9.6 s, after every other tile.
        const saved = savedJson('micro');
        saved.timings[1].et = 9.6;
        await openSaved(page, 'micro', { text: JSON.stringify(saved) });
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t) => t.end)).toEqual([2.5, 9.6, 5.5, 7]);
        // The last tile ends at 7 s: 7 + 1.5 = 8.5 s. Tile 2 would give 9.6 + 1.5 = 11.1 s.
        expect(await songSec(page)).toBeCloseTo(8.5, 6);
        await setExportSize(page, 720);
        const file = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 120 });
        const a = await analyseVideo(page, file.buffer);
        expect(Math.abs(a.video.frames - frameCount(8.5)), `frames: ${a.video.frames}`).toBeLessThanOrEqual(1);
    });

    test('canon: the leader\'s ending loop doesn\'t count, so the video can cut it short', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const spec = await buildProject(page, 'canon');
        // canon's 16 tiles run a second each, 2 to 18 s, over a 30 s song; voices
        // 2 and 3 enter 4 and 8 tiles behind the leader. With unison off and an
        // 8-tile ending loop (tiles 9–16) sung twice by the leader, voice 2 sings
        // it once and voice 3 not at all: the leader ends at 34 s, voice 2 at 30 s
        // and voice 3 at 28 s.
        await page.locator('#style-canon-unison').uncheck();
        await page.locator('#btn-canon-loop-clear').click();
        await page.locator('#canon-loop-strip .trigger-tile').nth(8).click();
        await page.locator('#canon-loop-strip .trigger-tile').nth(15).click();
        await segButton(page, 'canonLoopRepeats', 2).click();
        expect(await hook(page, 'getCanon')).toMatchObject({ unisonFinish: false, loopStart: 8, loopEnd: 15, loopRepeats: 2 });

        // Each voice's end, from the app's own canon probe (index.tsx 209).
        const voiceEnd = (v: number) => page.evaluate((i) => (window as any).__canonProbe.voiceEnd(i) as number, v);
        const leader = await voiceEnd(0);
        const followers = Math.max(await voiceEnd(1), await voiceEnd(2));
        expect([leader, followers]).toEqual([34, 30]);
        const timings = await hook(page, 'getTimings');
        const last = timings[timings.length - 1];
        const songAudio = manifest().audio[spec.audio!.full!].seconds;
        const length = Math.max(songAudio, (last.end || last.start) + 1.5, followers + 1.5);
        // 30 + 1.5 = 31.5 s: the video ends 2.5 s before the leader does.
        expect(length).toBeCloseTo(31.5, 6);
        expect(await songSec(page)).toBeCloseTo(length, 6);
        await setExportSize(page, 720);
        const file = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        const a = await analyseVideo(page, file.buffer);
        expect(Math.abs(a.video.frames - frameCount(length)), `frames: ${a.video.frames}`).toBeLessThanOrEqual(1);
    });
});
