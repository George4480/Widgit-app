// src/render.ts: which file the frame-by-frame export makes. MP4, with H.264 pictures and AAC sound, wherever the
// browser encodes them; WebM, with VP9 or VP8 pictures and Opus sound, where it does not. The browsers here are
// stand-ins that answer the encoders' questions as real ones do; the browser tests make the files themselves
// (export.spec.ts, export-smoke.spec.ts).

import { describe, expect, it } from 'vitest';
import { AVC_CODECS, pickExportFormat, savedVideoNote, soundShape, WEBKIT_AVC_CODECS, WEBM_CODECS, type EncoderProbe, type SoundShape } from '../../src/render';

const HD = { w: 1280, h: 720 };
const STEREO: SoundShape = { sampleRate: 44100, channels: 2 };
const bitrateFor = (kind: 'mp4' | 'webm') => (kind === 'mp4' ? 2_500_000 : 1_600_000);

/** A browser whose video encoder takes the codecs `video` names, and whose AAC encoder works when `aac` says. */
function browser(opts: { video: (codec: string) => boolean; aac: boolean; webkit?: boolean }): EncoderProbe & { asked: VideoEncoderConfig[]; aacAsked: SoundShape[] } {
    const asked: VideoEncoderConfig[] = [];
    const aacAsked: SoundShape[] = [];
    return {
        asked, aacAsked, webkit: opts.webkit,
        async video(config) { asked.push(config); return opts.video(config.codec); },
        async aac(sound) { aacAsked.push(sound); return opts.aac; },
    };
}
const everything = () => true;

describe('pickExportFormat', () => {
    it('Chrome or Edge on Windows or macOS: H.264 and AAC encode, so an MP4 in the High profile', async () => {
        const b = browser({ video: everything, aac: true });
        expect(await pickExportFormat(HD, STEREO, bitrateFor, b)).toEqual({ kind: 'mp4', video: 'avc1.640028' });
        // The AAC question carries the song's own sample rate and channels.
        expect(b.aacAsked).toEqual([STEREO]);
        // The pictures are asked for at the export's size, 30 frames a second, and the MP4 bitrate.
        expect(b.asked).toEqual([{ codec: 'avc1.640028', width: 1280, height: 720, bitrate: 2_500_000, framerate: 30 }]);
    });

    it('Chromium on Linux, as on CI: H.264 but no AAC, so a video with sound is a WebM in VP9, at the WebM bitrate', async () => {
        const b = browser({ video: everything, aac: false });
        expect(await pickExportFormat(HD, STEREO, bitrateFor, b)).toEqual({ kind: 'webm', video: 'vp09.00.10.08' });
        // No H.264 question: without AAC, an MP4 with sound is out of reach whatever the pictures.
        expect(b.asked).toEqual([{ codec: 'vp09.00.10.08', width: 1280, height: 720, bitrate: 1_600_000, framerate: 30 }]);
    });

    it('a video without sound is an MP4 wherever H.264 encodes: AAC is not asked about', async () => {
        const b = browser({ video: everything, aac: false });
        expect(await pickExportFormat(HD, null, bitrateFor, b)).toEqual({ kind: 'mp4', video: 'avc1.640028' });
        expect(b.aacAsked).toEqual([]);
    });

    it('an encoder without the High profile: Main, then Constrained Baseline', async () => {
        expect(await pickExportFormat(HD, STEREO, bitrateFor, browser({ video: (c) => c !== 'avc1.640028', aac: true })))
            .toEqual({ kind: 'mp4', video: 'avc1.4d0028' });
        const baselineOnly = browser({ video: (c) => c === 'avc1.42e028' || c.startsWith('vp'), aac: true });
        expect(await pickExportFormat(HD, STEREO, bitrateFor, baselineOnly)).toEqual({ kind: 'mp4', video: 'avc1.42e028' });
        expect(baselineOnly.asked.map((c) => c.codec)).toEqual([...AVC_CODECS]);
    });

    it('Safari: Constrained Baseline is the only H.264 asked for, as its encoder stalls in High and Main', async () => {
        const b = browser({ video: everything, aac: true, webkit: true });
        expect(await pickExportFormat(HD, STEREO, bitrateFor, b)).toEqual({ kind: 'mp4', video: 'avc1.42e028' });
        expect(b.asked.map((c) => c.codec)).toEqual(['avc1.42e028']);
        expect([...WEBKIT_AVC_CODECS]).toEqual(['avc1.42e028']);
        // Without Baseline, WebKit gets a WebM: High and Main are never tried there.
        const noBaseline = browser({ video: (c) => c !== 'avc1.42e028', aac: true, webkit: true });
        expect(await pickExportFormat(HD, STEREO, bitrateFor, noBaseline)).toEqual({ kind: 'webm', video: 'vp09.00.10.08' });
        expect(noBaseline.asked.map((c) => c.codec)).toEqual(['avc1.42e028', 'vp09.00.10.08']);
        // A silent video in Safari: Baseline too.
        expect(await pickExportFormat(HD, null, bitrateFor, browser({ video: everything, aac: false, webkit: true })))
            .toEqual({ kind: 'mp4', video: 'avc1.42e028' });
    });

    it('no H.264 at all: a WebM even with AAC, VP9 first, then VP8', async () => {
        expect(await pickExportFormat(HD, STEREO, bitrateFor, browser({ video: (c) => c.startsWith('vp'), aac: true })))
            .toEqual({ kind: 'webm', video: 'vp09.00.10.08' });
        const vp8Only = browser({ video: (c) => c === 'vp8', aac: true });
        expect(await pickExportFormat(HD, null, bitrateFor, vp8Only)).toEqual({ kind: 'webm', video: 'vp8' });
        expect(vp8Only.asked.map((c) => c.codec)).toEqual([...AVC_CODECS, ...WEBM_CODECS]);
    });

    it('nothing encodes at this size: null, and the export records as it plays instead', async () => {
        expect(await pickExportFormat({ w: 1920, h: 1080 }, STEREO, bitrateFor, browser({ video: () => false, aac: true }))).toBeNull();
    });
});

describe('savedVideoNote', () => {
    const WEBM_PLAYS = 'WebM plays in Chrome, Edge, Firefox and VLC. For a player that needs MP4, make the video in Chrome or Edge on Windows or a Mac.';

    it('names the format of one video, and for a WebM says where it plays and how to get an MP4', () => {
        expect(savedVideoNote(['mp4'])).toBe('Saved as an MP4 video: the format most video players open.');
        expect(savedVideoNote(['webm'])).toBe(`Saved as a WebM video, because this browser can't make this video as MP4. ${WEBM_PLAYS}`);
    });

    it('names what a ZIP of videos holds, both kinds where a fallback made one of them differently', () => {
        expect(savedVideoNote(['mp4', 'mp4', 'mp4'])).toBe('The ZIP holds MP4 videos: the format most video players open.');
        expect(savedVideoNote(['webm', 'webm'])).toBe(`The ZIP holds WebM videos, because this browser can't make these videos as MP4. ${WEBM_PLAYS}`);
        expect(savedVideoNote(['mp4', 'webm', 'mp4'])).toBe(`The ZIP holds MP4 and WebM videos: this browser couldn't make every one as MP4. ${WEBM_PLAYS}`);
    });
});

describe('soundShape', () => {
    it('keeps the sample rate and at most two channels, as the export mixes the track', () => {
        const buffer = (numberOfChannels: number, sampleRate: number) => ({ numberOfChannels, sampleRate }) as AudioBuffer;
        expect(soundShape(buffer(6, 48000))).toEqual({ sampleRate: 48000, channels: 2 });
        expect(soundShape(buffer(2, 44100))).toEqual({ sampleRate: 44100, channels: 2 });
        expect(soundShape(buffer(1, 22050))).toEqual({ sampleRate: 22050, channels: 1 });
    });
});
