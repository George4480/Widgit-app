// S.1 (delivery plan): an export finishes in whichever browser runs this. Chromium runs it with everything else; Firefox
// and WebKit run the @smoke tests in a CI job that reports and never blocks, and attaches each browser's file to its
// report. Safari itself is unverified: there is no device (docs/verification/export-devices.md).
//
// Each way the app can make a video is taken on purpose. The app chooses between encoding frame by frame and recording
// the canvas as it plays by timing the machine (chooseFastFormat, index.tsx), so a run left to choose takes whichever
// way the machine's speed that day decides: CI's runners took the frame-by-frame way until 18 December 2026, then the
// recording way, which failed in both browsers (Firefox refused the format asked for, KD63, then its sound never
// started, KD65; WebKit has no MediaRecorder). So the Full video is made both ways, each pinned, and the progressive
// video, which always records as it plays. Where a browser cannot record as it plays, the pinned recording way goes on
// frame by frame (KD66) and its note says so; the progressive video cannot be made there, and the app must say why.
//
// The file is judged as that browser made it, whichever container it chose (an MP4 where the browser encodes H.264 and
// AAC, or records them as it plays; a WebM otherwise): it has a video and a sound track, it lasts as long as it should (within a frame when encoded frame by frame,
// within the real-time recorder's 0.2 s when recorded as it plays), and its first and last pictures are not blank and
// not the same picture (a video that froze on its first frame is not an export). Chromium decodes the pictures, whichever
// browser made the file: Playwright's WebKit on Linux drew a flat picture from its own file (CI, 18 December 2026),
// though Chromium found pictures at both ends of it, and a browser that cannot play its own file back must not pass for
// one whose export failed.
//
// A file encoded frame by frame has its sound placed by the app, so it must sit on its source file to the millisecond,
// as export.spec.ts asks of Chromium's own files: Chromium decodes that too. In an MP4, each AAC packet must also start
// 1024 samples after the last. WebKit's encoder stamps its packets by the block of sound they came from, and an MP4
// timed by those stamps had its packets pile up at three times (CI, 19 December 2026), so the app times them by their
// order (src/runtime/aac.ts). WebKit's pictures must be Constrained Baseline, the only H.264 the app asks of it.

import type { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { APP_PATH, hook } from './support/app';
import { fixtureFile, manifest } from './support/fixtures';
import { buildProject } from './support/project';
import {
    analyseVideo, exportFile, FPS, readExportMessage, SOURCE_LAG_MAX, SOURCE_MIN_CLEARNESS, SOURCE_MIN_CORR, TITLE_SEC, type ExportSaid,
} from './support/exports';
import { recordingProbe, recordingStatus } from './characterisation/c10-11-helpers';
import { avcCodecString, parseMp4, soundEndSec, soundPacketSteps, trackSamples } from './support/mp4';
import { parseWebm, trackBlocks } from './support/webm';
import { expect, test } from './support/test';

const FRAME = 1 / FPS;
/** How far a real-time recording's length may stray, as export.spec.ts allows it. */
const REALTIME_TOLERANCE = 0.2;
/** Below this spread of brightness a picture is one flat colour: blank. As export.spec.ts measures it. */
const MIN_LUMA_STD = 2;
/** Below this mean difference in brightness, pixel by pixel, the first and last pictures are the same: the video froze.
 *  The micro project's two differ by about 13 (CI's Firefox and WebKit files, 18 December 2026). */
const MIN_CHANGE = 2;

interface Facts { kind: 'webm' | 'mp4'; seconds: number; video: boolean; audio: boolean; frameByFrame: boolean; codecs: string }

/** What the file says about itself: its container, length, tracks, and whether its frames were encoded one by one. */
function factsOf(buf: Buffer): Facts {
    // The app's frame-by-frame encoder writes a frame each thirtieth of a second exactly; a recorder does not.
    const everyFrame = (times: number[]) => times.every((t, i) => Math.abs(t - times[0] - i * FRAME) < 0.002);
    if (buf.readUInt32BE(0) === 0x1a45dfa3) {
        const file = parseWebm(buf);
        const video = trackBlocks(file, 'video');
        expect(video.length, 'video frames').toBeGreaterThan(0);
        const seconds = video[video.length - 1].time + FRAME - video[0].time;
        return {
            kind: 'webm', seconds, video: true, audio: file.tracks.some((t) => t.type === 'audio'),
            codecs: file.tracks.map((t) => t.codec).join(' + '),
            frameByFrame: everyFrame(video.map((b) => b.time)),
        };
    }
    expect(buf.toString('latin1', 4, 8), 'a WebM or an MP4 file').toBe('ftyp');
    // An MP4: made frame by frame (one moov listing every sample, before the media) or by a recorder (fragments).
    const file = parseMp4(buf);
    const video = trackSamples(file, 'video');
    expect(video.length, 'video frames').toBeGreaterThan(0);
    const last = video[video.length - 1];
    return {
        kind: 'mp4', seconds: last.time + last.duration - video[0].time,
        video: true, audio: file.tracks.some((t) => t.type === 'audio'),
        codecs: file.tracks.map((t) => t.codec).join(' + '),
        frameByFrame: everyFrame(video.map((x) => x.time)),
    };
}

/**
 * Where a browser cannot record as it plays, the progressive video, which has no frame-by-frame way, cannot be made,
 * and the app must say so: the title of each message See Song shows, with what the page's console says when it is the
 * reason. Firefox on CI keeps its sound suspended and Playwright's WebKit on Linux has no MediaRecorder (18 December
 * 2026). Chromium records, so there the progressive video must be made.
 */
const CANNOT_RECORD_HERE: Record<string, RegExp> = {
    'The sound would not start': /\[render\] the sound would not start/,
    'This browser cannot record the video': /\[render\] no recorder would start/,
};

/** The ways the app makes a video, each taken on purpose. */
const EXPORTS = [
    { what: 'the Full video, encoded frame by frame', button: '#download-full-mix', path: 'fast', progressive: false },
    { what: 'the Full video, recorded as it plays', button: '#download-full-mix', path: 'realtime', progressive: false },
    { what: 'the progressive video, which always records as it plays', button: '#btn-export-progressive', path: undefined, progressive: true },
] as const;

test.describe('export smoke test (S.1)', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    for (const ex of EXPORTS) {
        test(`the micro project exports ${ex.what} in this browser: a file of the right length, with sound, and pictures at both ends that differ @smoke`, async ({ page, playwright, baseURL }, testInfo) => {
            test.setTimeout(300_000);
            // Keeps every recorder, AudioContext and canvas capture the page makes, so a failed export can say where it stood.
            await page.addInitScript(recordingProbe());
            const spec = await buildProject(page, 'micro');
            // The song's length, worked out from the fixture rather than asked of the app: the longer of the song's
            // audio and the last tile's end plus a second and a half. The progressive video plays it once per stage
            // and once in full support, each after a title card.
            const timings = await hook(page, 'getTimings');
            const last = timings[timings.length - 1];
            const song = Math.max(manifest().audio[spec.audio!.full!].seconds, (last.end || last.start) + 1.5);
            const expected = ex.progressive ? (spec.stages!.count + 1) * (TITLE_SEC + song) : song;
            // What the page says while it exports: a failed export tells the person in See Song's own message (read
            // here, then closed) and the console. Kept, so a failed export in this browser says why. The browser's own
            // pop-up would be a step back from that message: one is kept too, and is a failure.
            const said: string[] = [];
            let message: ExportSaid | undefined;
            page.on('dialog', (d) => { said.push(`the browser's own pop-up, ${d.type()}: ${d.message()}`); void d.dismiss(); });
            page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') said.push(`console.${m.type()}: ${m.text()}`); });
            let file: Awaited<ReturnType<typeof exportFile>>;
            try {
                const exported = exportFile(page, ex.button, { path: ex.path, timeoutSec: 200 });
                // A message ends the wait: a failed export says so at once, rather than after the download's time runs out.
                const told = readExportMessage(page, 200_000).then((m): never => {
                    message = m;
                    said.push(`See Song said: ${m.alert}. ${m.text}`);
                    throw new Error(`The page said: ${m.alert}`);
                });
                const popup = page.waitForEvent('dialog', { timeout: 200_000 })
                    .then((d): never => { throw new Error(`The browser's own pop-up: ${d.message()}`); });
                // The ones that lose wait on, then end with the page: nothing is listening by then.
                for (const waiting of [exported, told, popup]) waiting.catch(() => {});
                file = await Promise.race([exported, told, popup]);
            } catch (e) {
                const why = message ? CANNOT_RECORD_HERE[message.alert] : undefined;
                if (ex.progressive && testInfo.project.name !== 'chromium' && why?.test(said.join('\n'))) {
                    await expect(page.locator('#rendering-overlay'), 'the render screen closes').toBeHidden();
                    testInfo.annotations.push({ type: 'cannot be made here', description: `${testInfo.project.name}: "${message!.alert}" (${said.filter((l) => l.includes('[render]')).join('; ')})` });
                    return;
                }
                const stood = await recordingStatus(page);
                throw new Error(`${(e as Error).message}\nWhat the page said while exporting ${ex.what} in ${testInfo.project.name}:\n  ${said.join('\n  ') || '(nothing)'}`
                    + `\nWhere the export stood: ${JSON.stringify(stood)}`);
            } finally {
                if (said.length) testInfo.annotations.push({ type: 'page said', description: said.join(' | ') });
            }
            const facts = factsOf(file.buffer);
            const note = `${testInfo.project.name}, ${ex.what}: ${file.name}, ${facts.kind} (${facts.codecs}), ${file.buffer.length} bytes, `
                + `${facts.seconds.toFixed(3)} s for ${expected.toFixed(3)} s, ${facts.frameByFrame ? 'encoded frame by frame' : 'recorded as it played'}, `
                + `${facts.audio ? 'with' : 'without'} sound`;
            testInfo.annotations.push({ type: 'export', description: note });
            await testInfo.attach(`export-${testInfo.project.name}-${ex.path ?? 'progressive'}.${facts.kind}`, { body: file.buffer, contentType: `video/${facts.kind}` });

            expect(facts.video, 'a video track').toBe(true);
            expect(facts.audio, 'a sound track').toBe(true);
            // The way pinned is the way taken: the frame-by-frame encoder writes a frame each thirtieth of a second.
            if (ex.path === 'fast') expect(facts.frameByFrame, 'encoded frame by frame').toBe(true);
            const tolerance = ex.path === 'fast' ? FRAME : REALTIME_TOLERANCE;
            expect(Math.abs(facts.seconds - expected), `length ${facts.seconds.toFixed(3)} s against ${expected.toFixed(3)} s`).toBeLessThanOrEqual(tolerance + 1e-6);

            // The first and last pictures, as Chromium decodes and draws the file.
            const reference = await playwright.chromium.launch();
            try {
            const seen = await reference.newPage().then((decoder) => decoder.evaluate(async ({ b64, type, times }) => {
                const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
                const video = document.createElement('video');
                video.muted = true;
                video.preload = 'auto';
                video.src = URL.createObjectURL(new Blob([bytes], { type }));
                await new Promise<void>((resolve, reject) => { video.onloadeddata = () => resolve(); video.onerror = () => reject(new Error(`Chromium cannot play this ${type}`)); });
                const canvas = document.createElement('canvas');
                canvas.width = 320; canvas.height = 180;
                const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
                const spread: number[] = [];
                const pictures: Float32Array[] = [];
                for (const t of times) {
                    await new Promise<void>((resolve) => { video.onseeked = () => resolve(); video.currentTime = t; });
                    // 'seeked' can come before the picture at t is shown: on CI a file was once judged frozen, its last
                    // picture drawn as its first, and the same file judged fine before and after (18 December 2026). So
                    // wait for the picture itself, or a second if it was shown before the wait began.
                    await new Promise<void>((resolve) => {
                        const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
                        v.requestVideoFrameCallback?.(() => resolve());
                        setTimeout(resolve, 1000);
                    });
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                    const luma = new Float32Array(d.length / 4);
                    let sum = 0, sq = 0;
                    for (let i = 0; i < luma.length; i++) { const l = 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2]; luma[i] = l; sum += l; sq += l * l; }
                    spread.push(Math.sqrt(Math.max(0, sq / luma.length - (sum / luma.length) ** 2)));
                    pictures.push(luma);
                }
                let change = 0;
                for (let i = 0; i < pictures[0].length; i++) change += Math.abs(pictures[1][i] - pictures[0][i]);
                return { spread, change: change / pictures[0].length };
            }, { b64: file.buffer.toString('base64'), type: `video/${facts.kind}`, times: [0.1, Math.max(0.1, facts.seconds - 0.15)] }));
            expect(seen.spread[0], 'the first picture is not blank').toBeGreaterThan(MIN_LUMA_STD);
            expect(seen.spread[1], 'the last picture is not blank').toBeGreaterThan(MIN_LUMA_STD);
            expect(seen.change, 'the last picture differs from the first: the video did not freeze').toBeGreaterThan(MIN_CHANGE);

            if (!facts.frameByFrame) return;
            // Encoded frame by frame, the sound was placed by the app.
            if (facts.kind === 'mp4') {
                const mp4 = parseMp4(file.buffer);
                const profile = avcCodecString(mp4.tracks.find((t) => t.type === 'video')!.avcC!);
                testInfo.annotations.push({ type: 'H.264', description: `${testInfo.project.name}: ${profile}` });
                if (testInfo.project.name === 'webkit') expect(profile, 'Constrained Baseline, the only H.264 asked of WebKit').toMatch(/^avc1\.42[c-f]/);
                const packets = soundPacketSteps(mp4);
                expect([...new Set(packets.steps)], 'each sound packet starts 1024 samples after the last').toEqual([1024]);
                expect([...new Set(packets.lengths)], 'and lasts 1024 samples').toEqual([1024]);
                // The sound lasts to the video's end, and no further than the packet that holds it. WebKit's encoder
                // kept back the end of what it was given, and its sound ended 38 ms before the pictures (CI, 19
                // December 2026), so the app gives it silence after the song, and leaves out what holds only that.
                const rate = mp4.tracks.find((t) => t.type === 'audio')!.sampleRate!;
                const over = Math.round((soundEndSec(mp4)! - expected) * rate);
                testInfo.annotations.push({ type: 'sound end', description: `${testInfo.project.name}: ${over} samples after the video's end` });
                expect(over, 'samples of sound after the video\'s end: none missing').toBeGreaterThanOrEqual(0);
                expect(over, 'and fewer than a packet\'s').toBeLessThan(1024);
            }
            // On the app's origin, where the analysis fetches the file from a route of its own.
            const decoder = await reference.newPage({ baseURL });
            await decoder.goto(APP_PATH);
            const a = await analyseVideo(decoder, file.buffer, [], { source: fs.readFileSync(fixtureFile(spec.audio!.full!)) });
            expect(a.video.first, 'the pictures start at 0').toBe(0);
            expect(a.audio!.first, 'the sound starts at 0, with the pictures').toBe(0);
            const lag = a.sourceLag!;
            testInfo.annotations.push({ type: 'audio lag', description: `${testInfo.project.name}: ${lag.sec * 1000} ms, correlation ${lag.corr}, next best ${lag.runnerUp}` });
            expect(lag.corr, 'the sound follows its source file').toBeGreaterThan(SOURCE_MIN_CORR);
            expect(lag.corr - lag.runnerUp, `a clear peak (${lag.corr} against ${lag.runnerUp})`).toBeGreaterThan(SOURCE_MIN_CLEARNESS);
            expect(Math.abs(lag.sec), `the sound's lag against its source, ${lag.sec * 1000} ms`).toBeLessThanOrEqual(SOURCE_LAG_MAX);
            } finally {
                await reference.close();
            }
        });
    }
});
