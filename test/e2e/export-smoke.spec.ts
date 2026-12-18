// S.1 (delivery plan): an export finishes in whichever browser runs this. Chromium runs it with everything else; Firefox
// and WebKit run the @smoke tests in a CI job that reports and never blocks, and attaches each browser's file to its
// report. Safari itself is unverified: there is no device (docs/verification/export-devices.md).
//
// The file is judged as that browser made it, whichever container it chose (WebM, or MP4 where a browser records
// that): it has a video and a sound track, it lasts as long as the song (within a frame when the browser encodes frame
// by frame, within the real-time recorder's 0.2 s when it records the canvas as it plays), and its first and last
// pictures are not blank, as the browser itself decodes and draws them.

import type { Buffer } from 'node:buffer';
import { hook } from './support/app';
import { manifest } from './support/fixtures';
import { buildProject } from './support/project';
import { exportFile, FPS } from './support/exports';
import { parseWebm, trackBlocks } from './support/webm';
import { expect, test } from './support/test';

const FRAME = 1 / FPS;
/** How far a real-time recording's length may stray, as export.spec.ts allows it. */
const REALTIME_TOLERANCE = 0.2;
/** Below this spread of brightness a picture is one flat colour: blank. As export.spec.ts measures it. */
const MIN_LUMA_STD = 2;

interface Facts { kind: 'webm' | 'mp4'; seconds: number; video: boolean; audio: boolean; frameByFrame: boolean }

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
    return { kind: 'mp4', seconds: duration / timescale, video: handlers.includes('vide'), audio: handlers.includes('soun'), frameByFrame: false };
}

test.describe('export smoke test (S.1)', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('the micro project exports in this browser: a file the length of the song, with sound, and pictures at both ends @smoke', async ({ page }, testInfo) => {
        test.setTimeout(240_000);
        const spec = await buildProject(page, 'micro');
        // The song's length, worked out from the fixture rather than asked of the app: the longer of the song's audio
        // and the last tile's end plus a second and a half.
        const timings = await hook(page, 'getTimings');
        const last = timings[timings.length - 1];
        const song = Math.max(manifest().audio[spec.audio!.full!].seconds, (last.end || last.start) + 1.5);
        const file = await exportFile(page, '#download-full-mix', { timeoutSec: 200 });
        const facts = factsOf(file.buffer);
        const note = `${testInfo.project.name}: ${file.name}, ${facts.kind}, ${file.buffer.length} bytes, ${facts.seconds.toFixed(3)} s `
            + `for a ${song.toFixed(3)} s song, ${facts.frameByFrame ? 'encoded frame by frame' : 'recorded as it played'}, ${facts.audio ? 'with' : 'without'} sound`;
        testInfo.annotations.push({ type: 'export', description: note });
        await testInfo.attach(`export-${testInfo.project.name}.${facts.kind}`, { body: file.buffer, contentType: `video/${facts.kind}` });

        expect(facts.video, 'a video track').toBe(true);
        expect(facts.audio, 'a sound track').toBe(true);
        const tolerance = facts.frameByFrame ? FRAME : REALTIME_TOLERANCE;
        expect(Math.abs(facts.seconds - song), `length ${facts.seconds.toFixed(3)} s against ${song.toFixed(3)} s`).toBeLessThanOrEqual(tolerance + 1e-6);

        // The first and last pictures, as this browser decodes and draws the file.
        const spread = await page.evaluate(async ({ b64, type, times }) => {
            const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
            const video = document.createElement('video');
            video.muted = true;
            video.preload = 'auto';
            video.src = URL.createObjectURL(new Blob([bytes], { type }));
            await new Promise<void>((resolve, reject) => { video.onloadeddata = () => resolve(); video.onerror = () => reject(new Error(`this browser cannot play its own ${type}`)); });
            const canvas = document.createElement('canvas');
            canvas.width = 320; canvas.height = 180;
            const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
            const out: number[] = [];
            for (const t of times) {
                await new Promise<void>((resolve) => { video.onseeked = () => resolve(); video.currentTime = t; });
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                let sum = 0, sq = 0;
                for (let i = 0; i < d.length; i += 4) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += l; sq += l * l; }
                const n = d.length / 4;
                out.push(Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)));
            }
            return out;
        }, { b64: file.buffer.toString('base64'), type: `video/${facts.kind}`, times: [0.1, Math.max(0.1, facts.seconds - 0.15)] });
        expect(spread[0], 'the first picture is not blank').toBeGreaterThan(MIN_LUMA_STD);
        expect(spread[1], 'the last picture is not blank').toBeGreaterThan(MIN_LUMA_STD);
    });
});
