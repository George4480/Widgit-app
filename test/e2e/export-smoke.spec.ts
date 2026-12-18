// S.1 (delivery plan): an export finishes in whichever browser runs this. Chromium runs it with everything else; Firefox
// and WebKit run the @smoke tests in a CI job that reports and never blocks, and attaches each browser's file to its
// report. Safari itself is unverified: there is no device (docs/verification/export-devices.md).
//
// Each way the app can make a video is taken on purpose. The app chooses between encoding frame by frame and recording
// the canvas as it plays by timing the machine (chooseFastCodec, index.tsx), so a run left to choose takes whichever
// way the machine's speed that day decides: CI's runners took the frame-by-frame way until 18 December 2026, then the
// recording way, which failed in both browsers (Firefox refused the format asked for, KD63, then its sound never
// started, KD65; WebKit has no MediaRecorder). So the Full video is made both ways, each pinned, and the progressive
// video, which always records as it plays. Where a browser cannot record as it plays, the pinned recording way goes on
// frame by frame (KD66) and its note says so; the progressive video cannot be made there, and the app must say why.
//
// The file is judged as that browser made it, whichever container it chose (WebM, or MP4 where a browser records
// that): it has a video and a sound track, it lasts as long as it should (within a frame when encoded frame by frame,
// within the real-time recorder's 0.2 s when recorded as it plays), and its first and last pictures are not blank and
// not the same picture (a video that froze on its first frame is not an export). Chromium decodes the pictures, whichever
// browser made the file: Playwright's WebKit on Linux drew a flat picture from its own file (CI, 18 December 2026),
// though Chromium found pictures at both ends of it, and a browser that cannot play its own file back must not pass for
// one whose export failed.

import type { Buffer } from 'node:buffer';
import { hook } from './support/app';
import { manifest } from './support/fixtures';
import { buildProject } from './support/project';
import { exportFile, FPS, TITLE_SEC } from './support/exports';
import { recordingProbe, recordingStatus } from './characterisation/c10-11-helpers';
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

/** The 32-bit big-endian boxes of an MP4 file, at one level: their type, where their body starts and ends. */
function boxes(buf: Buffer, start: number, end: number): { type: string; body: number; end: number }[] {
    const out: { type: string; body: number; end: number }[] = [];
    for (let at = start; at + 8 <= end;) {
        let size = buf.readUInt32BE(at);
        let body = at + 8;
        if (size === 1) { size = Number(buf.readBigUInt64BE(at + 8)); body = at + 16; }
        if (size === 0) size = end - at;
        if (size < 8 || at + size > end) break;
        out.push({ type: buf.toString('latin1', at + 4, at + 8), body, end: at + size });
        at += size;
    }
    return out;
}

/** What the file says about itself: its container, length, tracks, and whether its frames were encoded one by one. */
function factsOf(buf: Buffer): Facts {
    if (buf.readUInt32BE(0) === 0x1a45dfa3) {
        const file = parseWebm(buf);
        const video = trackBlocks(file, 'video');
        expect(video.length, 'video frames').toBeGreaterThan(0);
        const seconds = video[video.length - 1].time + FRAME - video[0].time;
        return {
            kind: 'webm', seconds, video: true, audio: file.tracks.some((t) => t.type === 'audio'),
            codecs: file.tracks.map((t) => t.codec).join(' + '),
            // The app's frame-by-frame encoder writes a frame each thirtieth of a second exactly; a recorder does not.
            frameByFrame: video.every((b, i) => Math.abs(b.time - video[0].time - i * FRAME) < 0.002),
        };
    }
    const top = boxes(buf, 0, buf.length);
    expect(top.some((b) => b.type === 'ftyp'), 'a WebM or an MP4 file').toBe(true);
    const moov = top.find((b) => b.type === 'moov')!;
    const inMoov = boxes(buf, moov.body, moov.end);
    const mvhd = inMoov.find((b) => b.type === 'mvhd')!;
    const v1 = buf[mvhd.body] === 1;
    const timescale = buf.readUInt32BE(mvhd.body + (v1 ? 20 : 12));
    const duration = v1 ? Number(buf.readBigUInt64BE(mvhd.body + 24)) : buf.readUInt32BE(mvhd.body + 16);
    const handlers = inMoov.filter((b) => b.type === 'trak').flatMap((trak) => {
        const mdia = boxes(buf, trak.body, trak.end).find((b) => b.type === 'mdia');
        const hdlr = mdia && boxes(buf, mdia.body, mdia.end).find((b) => b.type === 'hdlr');
        return hdlr ? [buf.toString('latin1', hdlr.body + 8, hdlr.body + 12)] : [];
    });
    return {
        kind: 'mp4', seconds: duration / timescale, video: handlers.includes('vide'), audio: handlers.includes('soun'), frameByFrame: false,
        codecs: handlers.join(' + '),
    };
}

/**
 * Where a browser cannot record as it plays, the progressive video, which has no frame-by-frame way, cannot be made,
 * and the app must say so: each message, with what the page's console says when it is the reason. Firefox on CI keeps
 * its sound suspended and Playwright's WebKit on Linux has no MediaRecorder (18 December 2026). Chromium records, so
 * there the progressive video must be made.
 */
const CANNOT_RECORD_HERE: Record<string, RegExp> = {
    'The sound would not start, so the video could not be recorded as it plays.': /\[render\] the sound would not start/,
    'Recording not supported or codec missing.': /\[render\] no recorder would start/,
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
        test(`the micro project exports ${ex.what} in this browser: a file of the right length, with sound, and pictures at both ends that differ @smoke`, async ({ page, playwright }, testInfo) => {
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
            // What the page says while it exports: a failed render tells the person in an alert (which Playwright would
            // otherwise dismiss without a word) and the console. Kept, so a failed export in this browser says why.
            const said: string[] = [];
            // An alert ends the wait: a failed export says so at once, rather than after the download's time runs out.
            let alertText: string | undefined;
            let alerted: (message: string) => void = () => {};
            const alert = new Promise<never>((_, reject) => { alerted = (m) => reject(new Error(`The page alerted: ${m}`)); });
            page.on('dialog', (d) => { said.push(`${d.type()}: ${d.message()}`); alertText ??= d.message(); alerted(d.message()); void d.dismiss(); });
            page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') said.push(`console.${m.type()}: ${m.text()}`); });
            let file: Awaited<ReturnType<typeof exportFile>>;
            try {
                const exported = exportFile(page, ex.button, { path: ex.path, timeoutSec: 200 });
                exported.catch(() => {}); // when the alert wins, the download's wait ends with the page
                file = await Promise.race([exported, alert]);
            } catch (e) {
                const why = alertText ? CANNOT_RECORD_HERE[alertText] : undefined;
                if (ex.progressive && testInfo.project.name !== 'chromium' && why?.test(said.join('\n'))) {
                    await expect(page.locator('#rendering-overlay'), 'the render screen closes').toBeHidden();
                    testInfo.annotations.push({ type: 'cannot be made here', description: `${testInfo.project.name}: "${alertText}" (${said.filter((l) => l.includes('[render]')).join('; ')})` });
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
            }, { b64: file.buffer.toString('base64'), type: `video/${facts.kind}`, times: [0.1, Math.max(0.1, facts.seconds - 0.15)] }))
                .finally(() => reference.close());
            expect(seen.spread[0], 'the first picture is not blank').toBeGreaterThan(MIN_LUMA_STD);
            expect(seen.spread[1], 'the last picture is not blank').toBeGreaterThan(MIN_LUMA_STD);
            expect(seen.change, 'the last picture differs from the first: the video did not freeze').toBeGreaterThan(MIN_CHANGE);
        });
    }
});
