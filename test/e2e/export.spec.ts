// Exports: the videos the Result view's buttons make, read back as files.
//
// Fast path (WebCodecs) at 1280×720, Full and Backing, for every reference project:
//   - an MP4 (H.264 pictures, AAC sound) where this browser encodes both, a WebM
//     (VP9 and Opus) otherwise, as the browser's own encoders say, not the app.
//     This Chromium encodes H.264 and not AAC, so a video with sound is a WebM
//     and a silent one an MP4. A Backing video with no backing file has no audio
//     track: it is a silent video of the Full length;
//   - ceil(length × 30) frames ±1, where length is the longer of the track and
//     the tiles (the last tile's end + 1.5 s, or a canon's following voices);
//   - first and last frames not blank, and the frame mid-way through tile 3
//     matching what exportFrameAt says the export draws there. The video is
//     lossy, so the match is PSNR ≥ 30 dB, never identity;
//   - picture and sound in step (criterion 0.7). The muxer starts both tracks
//     at 0 whatever times it is given (firstTimestampBehavior 'offset'), so
//     the first blocks' times can't show it. Instead, the frames one either
//     side of the change to tile 4 must be tile 3 and tile 4 as exportFrameAt
//     draws them, and the audio must sit on its source file to within
//     SOURCE_LAG_MAX, at a clear peak in the correlation of their loudness;
//   - the decoded audio against test/expected/pcm.json (see support/exports.ts).
// Real-time path (MediaRecorder): micro's Full video, length ±200 ms, audio
//   start within two frames, an MP4 where the recorder makes H.264 with AAC and
//   a WebM otherwise. It is timed by the live audio clock, so its frames are
//   never compared.
// MP4 with sound (fast path): micro's Full video through a stand-in AAC encoder,
//   FFmpeg's own (support/aac.ts), as Chrome and Edge make it on Windows and
//   macOS: a fast-start MP4 whose edit list skips the encoder's first silence,
//   so the sound sits on its source file as the WebM's does.
// Progressive video (always real time): micro, (stages + 1) × (2.5 s + song)
//   ±200 ms, audio start within two frames.
// Stage videos (fast path): micro, one stage as one file, every stage as a zip.
//   The one-stage video's audio is micro's Full audio.
// Length (fast path), recorded as it is: the last tile in the order sets it,
//   not the tile that ends last; a canon's leader doesn't count, so the video
//   can cut its ending loop short.
//
// Record the audio again only in a commit marked [audio]:
//   SEESONG_RECORD=1 npm run test:e2e -- export

import fs from 'node:fs';
import JSZip from 'jszip';
import type { Page } from '@playwright/test';
import { hook } from './support/app';
import { AAC_PRIMING, hasFfmpeg, installAacStandIn } from './support/aac';
import {
    analyseVideo, ENVELOPE_TOLERANCE, expectedKind, expectedRecordingKind, expectSavedNote, exportFile, fileBase, FPS, frameCount, matchPcm,
    PCM_FILE, setExportSize, songSec, SOURCE_LAG_MAX, SOURCE_MIN_CLEARNESS, SOURCE_MIN_CORR, TITLE_SEC, trackCounts, TRACK_CODES, type VideoAnalysis,
} from './support/exports';
import { segButton } from './characterisation/c10-11-helpers';
import { openSaved, savedJson } from './characterisation/c12-16-helpers';
import { fixtureFile, manifest } from './support/fixtures';
import { avcCodecString, soundEndSec, soundPacketSteps, type Mp4File } from './support/mp4';
import { buildProject, type ProjectSpec } from './support/project';
import { expect, test } from './support/test';
import type { PictureDraw } from '../../src/testing/hooks';

const FRAME = 1 / FPS;
const REALTIME_TOLERANCE = 0.2;
/**
 * MediaRecorder starts its audio track after the first video frame: here,
 * 13–14 ms for micro's single video and 28–45 ms for its progressive video, over
 * five runs each. So on the real-time path the audio start is checked to two
 * frames, not one.
 */
const REALTIME_AV_START = 2 * FRAME;
const MIN_PSNR = 30;
/** A clearly better match: the frame is nearer one picture than the other by this many dB. */
const CLEARLY = 3;
/**
 * A frame of one flat colour has no spread of brightness. Every export here
 * uses the default conveyor, whose first frame shows the title and "Get
 * Ready..." (luma spread about 14). The now/next, phrase line, spotlight and
 * vertical modes open on a flat frame, so this check doesn't fit their first frame.
 */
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
 * against. A canon's following voices are left to the hook, so a canon's
 * length is the hook's.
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
    if (spec.canon) {
        expect(song).toBeGreaterThanOrEqual(own - 1e-6);
        return song;
    }
    expect(song, `${spec.name}: the hook's length`).toBeCloseTo(own, 6);
    return own;
}

async function title(page: Page): Promise<string> {
    return fileBase((await hook(page, 'getView')).title);
}

/** Record, in order, each codec the page asks a VideoEncoder about or sets one to, from the last time it was cleared. */
async function recordVideoCodecs(page: Page): Promise<{ clear: () => Promise<void>; asked: () => Promise<string[]> }> {
    await page.addInitScript(() => {
        const asked: string[] = [];
        (globalThis as unknown as { __videoCodecs: string[] }).__videoCodecs = asked;
        const Encoder = globalThis.VideoEncoder;
        if (!Encoder) return;
        const supported = Encoder.isConfigSupported.bind(Encoder);
        Encoder.isConfigSupported = (config: VideoEncoderConfig) => { asked.push(config.codec); return supported(config); };
        const configure = Encoder.prototype.configure;
        Encoder.prototype.configure = function (this: VideoEncoder, config: VideoEncoderConfig) {
            asked.push(config.codec);
            return configure.call(this, config);
        };
    });
    return {
        clear: () => page.evaluate(() => { (globalThis as unknown as { __videoCodecs: string[] }).__videoCodecs.length = 0; }),
        asked: () => page.evaluate(() => [...(globalThis as unknown as { __videoCodecs: string[] }).__videoCodecs]),
    };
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
            const timings = await hook(page, 'getTimings');
            const mid = midFrame(timings[2]);
            const png = await hook(page, 'exportFrameAt', 'single', mid / FPS, 720);
            // One frame either side of the change to tile 4 (the frame the tap
            // lands on is left out, as in golden.spec.ts).
            const change = Math.round(timings[3].start * FPS);
            const before = await hook(page, 'exportFrameAt', 'single', (change - 1) / FPS, 720);
            const after = await hook(page, 'exportFrameAt', 'single', (change + 1) / FPS, 720);
            expect(before, `${project}: the frames either side of the change differ`).not.toBe(after);

            for (const track of ['full', 'backing'] as const) {
                const what = `${project} ${track}`;
                const kind = await expectedKind(page, { sound: track === 'full' || !!spec.audio!.backing });
                const file = await exportFile(page, track === 'full' ? '#download-full-mix' : '#download-backing', {
                    path: 'fast', timeoutSec: slow ? 540 : 180,
                });
                expect(file.name).toBe(`${base}_${track}.${kind}`);
                await expectSavedNote(page, kind);
                const sourceName = spec.audio![track];
                const a = await analyseVideo(page, file.buffer, [
                    { frame: mid, png },
                    { frame: change - 1, png: before }, { frame: change - 1, png: after },
                    { frame: change + 1, png: after }, { frame: change + 1, png: before },
                ], { source: sourceName ? fs.readFileSync(fixtureFile(sourceName)) : undefined });
                expect(a.kind, `${what}: the file is what its name says`).toBe(kind);
                expect(a.video).toMatchObject({ codec: TRACK_CODES[kind].video, width: 1280, height: 720 });
                // The muxer starts every track at 0 (see the top of this file).
                expect(a.video.first, `${what}: video starts at 0`).toBe(0);
                expect(Math.abs(a.video.frames - frameCount(song)), `${what}: frames`).toBeLessThanOrEqual(1);
                expect(a.psnr[1] - a.psnr[2], `${what}: tile 3 shows until the change`).toBeGreaterThan(CLEARLY);
                expect(a.psnr[3] - a.psnr[4], `${what}: tile 4 shows from the change`).toBeGreaterThan(CLEARLY);
                if (track === 'backing' && !spec.audio!.backing) {
                    expect(a.audio, `${what}: no backing file, so no audio track`).toBeNull();
                } else {
                    expect(a.audio?.codec, `${what}: audio track`).toBe(TRACK_CODES[kind].audio);
                    expect(a.audio!.first, `${what}: audio starts at 0`).toBe(0);
                    const lag = a.sourceLag!;
                    test.info().annotations.push({ type: 'audio lag',
                        description: `${what}: ${lag.sec * 1000} ms, correlation ${lag.corr}, next best ${lag.runnerUp}` });
                    expect(lag.corr, `${what}: the audio follows its source file`).toBeGreaterThan(SOURCE_MIN_CORR);
                    expect(lag.corr - lag.runnerUp, `${what}: a clear peak (${lag.corr} against ${lag.runnerUp})`)
                        .toBeGreaterThan(SOURCE_MIN_CLEARNESS);
                    expect(Math.abs(lag.sec), `${what}: audio lag against its source, ${lag.sec * 1000} ms`)
                        .toBeLessThanOrEqual(SOURCE_LAG_MAX);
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
        const kind = await expectedRecordingKind(page);
        const file = await exportFile(page, '#download-full-mix', { path: 'realtime', timeoutSec: 120 });
        expect(file.name).toBe(`${await title(page)}_full.${kind}`);
        await expectSavedNote(page, kind);
        const a = await analyseVideo(page, file.buffer);
        expect(a.kind, 'the file is what its name says').toBe(kind);
        expect(a.video).toMatchObject({ width: 1280, height: 720 });
        expect(kind === 'mp4' ? ['avc1'] : ['V_VP9', 'V_VP8']).toContain(a.video.codec);
        // Frames come when the canvas is painted, so the length is the last
        // frame's time plus one frame.
        const length = a.video.last + FRAME - a.video.first;
        expect(Math.abs(length - song), `video length ${length.toFixed(3)} s`).toBeLessThanOrEqual(REALTIME_TOLERANCE);
        expect(a.audio?.codec).toBe(TRACK_CODES[kind].audio);
        test.info().annotations.push({ type: 'audio start', description: `${Math.round((a.audio!.first - a.video.first) * 1000)} ms after the video` });
        expect(Math.abs(a.audio!.first - a.video.first), 'audio start').toBeLessThanOrEqual(REALTIME_AV_START);
        // Recorded as it is: the audio track ends with the song's audio, not
        // with the video, which runs on to the last tile's end + 1.5 s.
        const audioSec = manifest().audio[spec.audio!.full!].seconds;
        expect(Math.abs(a.pcm!.duration - audioSec), `audio length ${a.pcm!.duration.toFixed(3)} s`)
            .toBeLessThanOrEqual(REALTIME_TOLERANCE);
        expect(a.pcm!.peak, 'audio is not silent').toBeGreaterThan(0.01);
        expectNotBlank(a, 'real-time');
    });

    // The file Chrome and Edge make on Windows and macOS, where the system has an AAC encoder, and the one Safari
    // makes: this Chromium has no AAC encoder, so a stand-in takes its place (support/aac.ts). Its frames are FFmpeg's
    // and, as a system encoder's do, start with 1024 samples of its own that it doesn't declare. Behaving as WebKit's,
    // it also stamps its frames by the block of sound they were finished in, silences the first 1024 samples it is
    // given and describes its frames as an esds box, as WebKit's encoder does; the page says it is WebKit, so the app
    // gives it a frame of silence first and asks for Constrained Baseline pictures. Either way the sound must sit on
    // its source file to the millisecond, each packet 1024 samples after the last: the edit list skips what comes
    // before the song, and a player that follows it hears the song in time.
    for (const c of [
        { like: 'chrome', name: '', before: AAC_PRIMING, what: 'the encoder\'s own' },
        { like: 'webkit', name: ' behaving as WebKit\'s', before: AAC_PRIMING + 1024, what: 'the app\'s frame of silence, then the encoder\'s own' },
    ] as const) test(`micro: Full video as an MP4 with AAC sound, through a stand-in AAC encoder (FFmpeg's)${c.name}`, { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        test.skip(!hasFfmpeg() && !process.env.CI, 'needs FFmpeg for the stand-in AAC encoder (CI installs it)');
        const encoder = await installAacStandIn(page, { like: c.like });
        const videoCodecs = await recordVideoCodecs(page);
        const spec = await buildProject(page, 'micro');
        await setExportSize(page, 720);
        const song = await expectedSongSec(page, spec);
        expect(await expectedKind(page, { sound: true }), 'with the stand-in, this browser encodes H.264 and AAC').toBe('mp4');
        const timings = await hook(page, 'getTimings');
        const mid = midFrame(timings[2]);
        const png = await hook(page, 'exportFrameAt', 'single', mid / FPS, 720);
        const change = Math.round(timings[3].start * FPS);
        const before = await hook(page, 'exportFrameAt', 'single', (change - 1) / FPS, 720);
        const after = await hook(page, 'exportFrameAt', 'single', (change + 1) / FPS, 720);

        await videoCodecs.clear();
        const file = await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        expect(file.name).toBe(`${await title(page)}_full.mp4`);
        await expectSavedNote(page, 'mp4');
        // One stream to find where the encoder puts the sound (the app encodes a click first), one for the song.
        expect(encoder.streams(), 'the sound went through the stand-in').toBeGreaterThanOrEqual(2);
        const h264 = (await videoCodecs.asked()).filter((codec) => codec.startsWith('avc1'));
        if (c.like === 'webkit') expect(new Set(h264), 'only Constrained Baseline asked of WebKit').toEqual(new Set(['avc1.42e028']));
        else expect(h264[0], 'the High profile asked first').toBe('avc1.640028');
        const a = await analyseVideo(page, file.buffer, [
            { frame: mid, png },
            { frame: change - 1, png: before }, { frame: change - 1, png: after },
            { frame: change + 1, png: after }, { frame: change + 1, png: before },
        ], { source: fs.readFileSync(fixtureFile(spec.audio!.full!)) });
        const mp4 = a.file as Mp4File;
        expect(a.kind).toBe('mp4');
        expect(mp4.fastStart, 'the moov before the media, so a player can start before it has the whole file').toBe(true);
        expect(mp4.fragmented, 'every sample listed in the moov').toBe(false);
        expect(a.video).toMatchObject({ codec: 'avc1', width: 1280, height: 720, first: 0 });
        const profile = avcCodecString(mp4.tracks.find((t) => t.type === 'video')!.avcC!);
        test.info().annotations.push({ type: 'H.264', description: profile });
        if (c.like === 'webkit') expect(profile, 'Constrained Baseline pictures').toMatch(/^avc1\.42[c-f]/);
        expect(Math.abs(a.video.frames - frameCount(song)), 'frames').toBeLessThanOrEqual(1);
        expect(Math.abs(mp4.duration - song), `the movie's length, ${mp4.duration} s`).toBeLessThanOrEqual(FRAME);
        expect(a.psnr[1] - a.psnr[2], 'tile 3 shows until the change').toBeGreaterThan(CLEARLY);
        expect(a.psnr[3] - a.psnr[4], 'tile 4 shows from the change').toBeGreaterThan(CLEARLY);
        expect(a.psnr[0], 'mid tile 3 is what exportFrameAt draws').toBeGreaterThanOrEqual(MIN_PSNR);
        expectNotBlank(a, 'MP4');

        // The sound: AAC at the song's own rate, which starts at the movie's 0 after the samples before the song.
        const sound = mp4.tracks.find((t) => t.type === 'audio')!;
        expect(a.audio?.codec).toBe('mp4a');
        expect({ sampleRate: sound.sampleRate, channels: sound.channels }).toEqual({ sampleRate: 44100, channels: 1 });
        expect([...sound.audioConfig!], 'described as AAC-LC, 44.1 kHz, one channel').toEqual([0x12, 0x08]);
        const packets = soundPacketSteps(mp4);
        expect([...new Set(packets.steps)], 'each packet starts 1024 samples after the last').toEqual([1024]);
        expect([...new Set(packets.lengths)], 'and lasts 1024 samples').toEqual([1024]);
        expect(sound.edit, 'an edit list').toBeTruthy();
        expect(a.audio!.first, 'the sound starts at 0').toBe(0);
        expect(Math.round(a.audio!.trimmed * 44100), `samples the edit list skips: ${c.what}`).toBe(c.before);
        const lag = a.sourceLag!;
        test.info().annotations.push({ type: 'audio lag', description: `${lag.sec * 1000} ms, correlation ${lag.corr}, next best ${lag.runnerUp}` });
        expect(lag.corr, 'the audio follows its source file').toBeGreaterThan(SOURCE_MIN_CORR);
        expect(lag.corr - lag.runnerUp, `a clear peak (${lag.corr} against ${lag.runnerUp})`).toBeGreaterThan(SOURCE_MIN_CLEARNESS);
        expect(Math.abs(lag.sec), `audio lag against its source, ${lag.sec * 1000} ms`).toBeLessThanOrEqual(SOURCE_LAG_MAX);
        expect(Math.abs(a.pcm!.duration - song), `audio length ${a.pcm!.duration.toFixed(3)} s`).toBeLessThanOrEqual(FRAME);
        // To the video's end, and no further than the packet that holds it. Behaving as WebKit's, the encoder keeps
        // back the end of what it is given, as WebKit's did on CI, where the sound ended 38 ms before the pictures: the
        // app gives it silence after the song, and leaves out the packets that hold only that silence.
        const over = Math.round((soundEndSec(mp4)! - song) * 44100);
        test.info().annotations.push({ type: 'sound end', description: `${over} samples after the video's end` });
        expect(over, 'samples of sound after the video\'s end: none missing').toBeGreaterThanOrEqual(0);
        expect(over, 'and fewer than a packet\'s').toBeLessThan(1024);
        // As loud, window by window, as the WebM's Opus sound recorded in pcm.json: the same song, another codec.
        const webm = JSON.parse(fs.readFileSync(PCM_FILE, 'utf8')).micro.full as { envelope: number[] };
        expect(Math.abs(a.pcm!.envelope.length - webm.envelope.length), 'envelope windows').toBeLessThanOrEqual(1);
        const worst = webm.envelope.reduce((m, x, i) => Math.max(m, Math.abs(x - (a.pcm!.envelope[i] ?? 0))), 0);
        expect(worst, 'largest loudness difference from the WebM in a 100 ms window').toBeLessThanOrEqual(ENVELOPE_TOLERANCE);
    });

    test('micro: progressive video', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const spec = await buildProject(page, 'micro');
        await setExportSize(page, 720);
        const song = await expectedSongSec(page, spec);
        const total = (spec.stages!.count + 1) * (TITLE_SEC + song);
        expect(await hook(page, 'progressiveDurationSec')).toBeCloseTo(total, 6);
        const kind = await expectedRecordingKind(page);
        const file = await exportFile(page, '#btn-export-progressive', { timeoutSec: total + 90 });
        expect(file.name).toBe(`${await title(page)}_progressive.${kind}`);
        await expectSavedNote(page, kind);
        const a = await analyseVideo(page, file.buffer);
        expect(a.kind, 'the file is what its name says').toBe(kind);
        expect(a.video).toMatchObject({ width: 1280, height: 720 });
        const length = a.video.last + FRAME - a.video.first;
        expect(Math.abs(length - total), `video length ${length.toFixed(3)} s`).toBeLessThanOrEqual(REALTIME_TOLERANCE);
        expect(a.audio?.codec).toBe(TRACK_CODES[kind].audio);
        test.info().annotations.push({ type: 'audio start', description: `${Math.round((a.audio!.first - a.video.first) * 1000)} ms after the video` });
        expect(Math.abs(a.audio!.first - a.video.first), 'audio start').toBeLessThanOrEqual(REALTIME_AV_START);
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
        const kind = await expectedKind(page, { sound: true });
        const one = await exportFile(page, '#btn-export-stages', { path: 'fast', timeoutSec: 120 });
        expect(one.name).toBe(`${base} - Stage ${stage}.${kind}`);
        await expectSavedNote(page, kind);
        const a = await analyseVideo(page, one.buffer, [{ frame, png: atStage }, { frame, png: atFull }]);
        expect(a.kind, 'the file is what its name says').toBe(kind);
        expect(Math.abs(a.video.frames - frameCount(song)), 'frames').toBeLessThanOrEqual(1);
        expect(a.audio?.codec, 'an audio track').toBe(TRACK_CODES[kind].audio);
        // The same track over the same length as micro's Full video.
        matchPcm('micro', 'full', a.pcm);
        expect(a.psnr[0], `the stage ${stage} video draws stage ${stage}`).toBeGreaterThanOrEqual(MIN_PSNR);
        expect(a.psnr[0] - a.psnr[1], 'and is clearly closer to it than to full support').toBeGreaterThan(3);

        // Every stage ticked: one zip, holding one video per stage.
        for (let i = 0; i <= count; i++) await boxes.nth(i).setChecked(true);
        const zip = await exportFile(page, '#btn-export-stages', { timeoutSec: 240 });
        expect(zip.name).toBe(`${base} - practice videos.zip`);
        await expectSavedNote(page, kind, 'zip');
        const entries = (await JSZip.loadAsync(zip.buffer)).files;
        const names = ['Full support', ...Array.from({ length: count }, (_, i) => `Stage ${i + 1}`)]
            .map((n) => `${base} - ${n}.${kind}`);
        expect(Object.keys(entries).sort()).toEqual([...names].sort());
        for (const name of names) {
            const video = trackCounts(Buffer.from(await entries[name].async('uint8array')));
            expect(video.kind, `${name}: the file is what its name says`).toBe(kind);
            expect(Math.abs(video.frames - frameCount(song)), `${name}: frames`).toBeLessThanOrEqual(1);
            expect(video.sound, `${name}: audio`).toBeGreaterThan(0);
        }
    });
});

// On a phone the page scrolls the app bar out of the window to reach the video buttons. The note is fixed to the
// window, so there it goes at the top of the window, not under the bar: under the bar it was out of sight.
test.describe('the note after a save, on a phone', () => {
    test('micro: saved from the foot of the page, the note shows inside the window', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width: 390, height: 800 });
        await buildProject(page, 'micro');
        await setExportSize(page, 720);
        const kind = await expectedKind(page, { sound: true });
        await exportFile(page, '#download-full-mix', { path: 'fast', timeoutSec: 180 });
        const bar = (await page.locator('.app-bar').boundingBox())!;
        expect(bar.y + bar.height, 'the page has scrolled the app bar out of the window').toBeLessThan(0);
        await expectSavedNote(page, kind);
        const note = (await page.locator('#save-note').boundingBox())!;
        expect(note.y, 'at the top of the window').toBeLessThanOrEqual(8.5);
        // With the same gap either side: the window is narrower than the note would be, and the note once met its left edge.
        expect(note.x, 'a gap on the left').toBeGreaterThanOrEqual(15.5);
        expect(390 - (note.x + note.width), 'a gap on the right').toBeGreaterThanOrEqual(15.5);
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

    // The owner's live check left this unchecked: a four-voice canon's ending, as the video draws it. Voice 3 sings
    // tiles 3 to 12 (2 to 11 counting from 0). With the loop on tiles 2 to 16, its repeats and the unison pass take it
    // outside its own phrase at both ends; with the loop on tiles 9 to 16 it has no repeats, and only the unison pass
    // takes it past the end of its phrase.
    for (const c of [
        { loop: [1, 15], repeats: 2, voice3Repeats: true, outside: [1, 12, 13, 14, 15] },
        { loop: [8, 15], repeats: 1, voice3Repeats: false, outside: [12, 13, 14, 15] },
    ]) test(`canon: every lane draws the tile its voice is singing, through the loop and a unison finish (loop on tiles ${c.loop[0] + 1} to ${c.loop[1] + 1})`, { tag: ['@export', '@KD68', '@C10'] }, async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'canon');
        await segButton(page, 'canonVoices', 4).click();
        await page.locator('#style-canon-unison').check();
        await page.locator('#btn-canon-loop-clear').click();
        await page.locator('#canon-loop-strip .trigger-tile').nth(c.loop[0]).click();
        await page.locator('#canon-loop-strip .trigger-tile').nth(c.loop[1]).click();
        await segButton(page, 'canonLoopRepeats', c.repeats).click();
        expect(await hook(page, 'getCanon')).toMatchObject({ voices: 4, unisonFinish: true, loopStart: c.loop[0], loopEnd: c.loop[1] });

        const probe = (name: string, ...args: number[]) =>
            page.evaluate(([n, a]) => (window as any).__canonProbe[n as string](...(a as number[])), [name, args] as const);
        expect([await probe('pStart', 2), await probe('pEnd', 2)], 'Voice 3\'s phrase').toEqual([2, 11]);
        expect(await probe('loopReps', 2) as number > 0, 'Voice 3 repeats the loop before the unison pass').toBe(c.voice3Repeats);
        const start = await probe('unisonStart') as number;
        const timings = await hook(page, 'getTimings');
        const loopSec = timings.slice(c.loop[0], c.loop[1] + 1).reduce((s: number, t: { start: number; end: number }) => s + (t.end - t.start), 0);
        const end = start + loopSec + 0.5;

        // Every stretch of the canon in which no voice changes tile, in order: what each voice sings (null before it
        // comes in), from the canon's own arithmetic.
        type Stretch = { from: number; to: number; tiles: (number | null)[] };
        const stretches: Stretch[] = await page.evaluate(([to]) => {
            const p = (window as any).__canonProbe;
            const entry = [0, 1, 2, 3].map((v) => p.entryTime(v) as number);
            const out: Stretch[] = [];
            for (let t = entry[0]; t <= to; t += 0.01) {
                const tiles = entry.map((e, v) => (t >= e ? p.voiceTileAt(v, t) as number : null));
                const last = out[out.length - 1];
                if (last && last.tiles.every((x, i) => x === tiles[i])) last.to = t;
                else out.push({ from: t, to: t, tiles });
            }
            return out;
        }, [end] as const);
        // Thirty stretches spread across the canon; the first in which each voice sings the first and the last tile
        // of its phrase; and the first in which Voice 3 sings each tile outside its phrase.
        const phrase: [number, number][] = [];
        for (let v = 0; v < 4; v++) phrase.push([await probe('pStart', v) as number, v === 0 ? timings.length - 1 : await probe('pEnd', v) as number]);
        const picks = new Set<number>();
        for (let i = 0; i < 30; i++) picks.add(Math.round(i * (stretches.length - 1) / 29));
        const firstOn = (v: number, tile: number) => {
            const i = stretches.findIndex((x) => x.tiles[v] === tile);
            expect(i, `Voice ${v + 1} sings tile ${tile}`).toBeGreaterThanOrEqual(0);
            return i;
        };
        for (let v = 0; v < 4; v++) { picks.add(firstOn(v, phrase[v][0])); picks.add(firstOn(v, phrase[v][1])); }
        for (const tile of c.outside) picks.add(firstOn(2, tile));

        // The tile each lane highlights in a 1280 x 720 frame: the one drawn at the lane's middle (its neighbours are
        // drawn a spacing or more to either side, whatever the shape of their pictures). null: the lane draws no tile.
        // Lanes appear as their voices come in, so the frame's own notes say how many share its height.
        const height = 720, width = 1280;
        const shown: Record<number, number[][]> = {};
        async function lanesAt(t: number): Promise<(number | null)[]> {
            const [{ notes }] = await hook(page, 'frameFingerprints', [t]);
            const lane = height / Math.max(1, ...[...notes.matchAll(/\b(?:voice|count|waiting) (\d)/g)].map((m) => Number(m[1]) + 1));
            await hook(page, 'logTileDraws', true);
            let draws: PictureDraw[] = [];
            try { await hook(page, 'frameAtSize', t, height); } finally { draws = await hook(page, 'logTileDraws', false); }
            const best: { tile: number; off: number }[] = [];
            const all: number[][] = [[], [], [], []];
            for (const d of draws.filter((x) => x.kind === 'tile' && x.frame[1] === height)) {
                const v = Math.floor((d.at[1] + d.drawn[1] / 2) / lane);
                all[v]?.push(d.tile);
                const off = Math.abs(d.at[0] + d.drawn[0] / 2 - width / 2);
                if (!best[v] || off < best[v].off) best[v] = { tile: d.tile, off };
            }
            shown[t] = all;
            return Array.from({ length: 4 }, (_, v) => best[v]?.tile ?? null);
        }

        // In each, every lane highlights the tile its voice is singing, or none before the voice comes in. Until a
        // voice has sung the last tile of its phrase, its lane shows no tile outside that phrase, faded ones included.
        for (const i of [...picks].sort((a, b) => a - b)) {
            const { from, to, tiles } = stretches[i];
            const t = (from + to) / 2;
            expect(await lanesAt(t), `the lanes at ${t.toFixed(2)} s`).toEqual(tiles);
            for (let v = 0; v < 4; v++) {
                if (stretches.slice(0, i).some((x) => x.tiles[v] === phrase[v][1])) continue;
                const [lo, hi] = phrase[v];
                expect(shown[t][v].filter((x) => x < lo || x > hi), `Voice ${v + 1}'s lane at ${t.toFixed(2)} s, singing its phrase (tiles ${lo} to ${hi})`).toEqual([]);
            }
        }
        // Before the unison pass the voices are on different tiles (a canon); through it, all four on the one the
        // canon is on; after it, all four hold the loop's last tile.
        const before = await lanesAt(start - 1.5);
        expect(new Set(before).size, `lanes before the unison pass: ${before.join(', ')}`).toBeGreaterThan(1);
        for (const share of [0.05, 0.3, 0.55, 0.8, 0.97]) {
            const t = start + share * loopSec;
            const sung = await probe('voiceTileAt', 0, t) as number;
            expect(await lanesAt(t), `the lanes ${(share * 100).toFixed(0)}% into the unison pass (${t.toFixed(2)} s)`).toEqual([sung, sung, sung, sung]);
        }
        expect(await lanesAt(end), 'after it, every lane holds the last tile of the loop').toEqual([15, 15, 15, 15]);
    });

    test('canon: the leader\'s ending loop doesn\'t count, so the video can cut it short', { tag: ['@export', '@C11'] }, async ({ page }) => {
        test.setTimeout(300_000);
        const spec = await buildProject(page, 'canon');
        // canon's 16 tiles run a second each, 2 to 18 s, over a 30 s song. Voices
        // 2 and 3 enter at the leader's tiles 5 and 9, and voice 3 sings tiles
        // 3–12, so it is 6 tiles behind. With unison off and an 8-tile ending loop
        // (tiles 9–16) sung twice by the leader, voices 2 and 3 each sing it once:
        // the leader ends at 34 s, voice 2 at 30 s and voice 3 at 28 s.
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
