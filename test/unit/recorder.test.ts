// src/runtime/recorder.ts: which format the real-time export asks MediaRecorder for, and how a refusal moves on
// (KD63). The browsers here are stand-ins, each refusing as one real browser did; the browser tests run the app with
// Chromium's recorder made to refuse the same way (known-defects/result-exports.spec.ts), and the smoke test runs it
// in Firefox and WebKit themselves.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    MP4_SILENT, MP4_WITH_AAC, NO_RECORDER, NO_SOUND, OWN_FORMAT, RecorderUnavailable, recorderFormats, soundRuns, startRecorder,
    type RecorderApi, type SoundClock,
} from '../../src/runtime/recorder';

const stream = {} as MediaStream;

interface Made { options: MediaRecorderOptions; started: boolean; start(): void }

/** A browser whose recorder offers `offered`, refuses at construction what `refuseNew` names and at start() what `refuseStart` names. */
function browser(opts: {
    offered: (format: string) => boolean;
    refuseNew?: (options: MediaRecorderOptions) => string | null;
    refuseStart?: (options: MediaRecorderOptions) => string | null;
}): { api: RecorderApi<Made>; made: Made[]; asked: string[] } {
    const made: Made[] = [];
    const asked: string[] = [];
    const api: RecorderApi<Made> = {
        isTypeSupported: (format) => { asked.push(format); return opts.offered(format); },
        create: (_s, options) => {
            const refusal = opts.refuseNew?.(options);
            if (refusal) throw new DOMException(refusal, 'NotSupportedError');
            const recorder: Made = {
                options, started: false,
                start() {
                    const no = opts.refuseStart?.(options);
                    if (no) throw new DOMException(no, 'NotSupportedError');
                    recorder.started = true;
                },
            };
            made.push(recorder);
            return recorder;
        },
    };
    return { api, made, asked };
}

const bitrateFor = (format: string) => (format.includes('mp4') ? 2_500_000 : 1_600_000);

describe('recorderFormats', () => {
    it('with sound: MP4 with H.264 and AAC first, then the sound codec named in every list of codecs, then the plain containers, then the browser\'s own', () => {
        expect(recorderFormats(true)).toEqual([
            'video/mp4;codecs=avc1,mp4a.40.2',
            'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4', OWN_FORMAT,
        ]);
        expect(MP4_WITH_AAC).toBe('video/mp4;codecs=avc1,mp4a.40.2');
    });

    it('without sound: MP4 with H.264 first, then the video codec alone', () => {
        expect(recorderFormats(false)).toEqual([
            'video/mp4;codecs=avc1',
            'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4', OWN_FORMAT,
        ]);
        expect(MP4_SILENT).toBe('video/mp4;codecs=avc1');
    });

    it('never asks for MP4 with Opus sound, which few players outside a browser play', () => {
        for (const withSound of [true, false]) expect(recorderFormats(withSound).some((f) => /mp4.*opus/.test(f))).toBe(false);
    });
});

/** Chromium on Linux, as the CI's: no AAC encoder, so no MP4 with AAC; H.264 with Opus in MP4, and all of WebM. */
const chromiumLinux = (f: string) => !f.includes('mp4a');

describe('startRecorder', () => {
    it('Chrome or Edge with an AAC encoder (Windows, macOS): MP4 with H.264 and AAC, at the MP4 bitrate, started at once', () => {
        const b = browser({ offered: () => true });
        const { recorder, format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe('video/mp4;codecs=avc1,mp4a.40.2');
        expect(recorder.started).toBe(true);
        expect(recorder.options).toEqual({ mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', videoBitsPerSecond: 2_500_000 });
        expect(b.made).toHaveLength(1);
    });

    it('Chromium on Linux: no AAC, so VP9 with Opus in WebM, as before; MP4 with Opus is not taken', () => {
        const b = browser({ offered: chromiumLinux });
        const { recorder, format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe('video/webm;codecs=vp9,opus');
        expect(recorder.started).toBe(true);
        expect(recorder.options).toEqual({ mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 1_600_000 });
        expect(b.asked[0]).toBe('video/mp4;codecs=avc1,mp4a.40.2');
        expect(b.made).toHaveLength(1);
    });

    it('Firefox: a list of codecs that names no sound codec would be refused at start(), and none such is asked for', () => {
        // Firefox records VP8 and Opus in WebM, no MP4, and refuses a stream with sound under a list that names no sound codec.
        const b = browser({
            offered: (f) => !/vp9|mp4/.test(f),
            refuseStart: (o) => (o.mimeType && /codecs=/.test(o.mimeType) && !/opus/.test(o.mimeType)
                ? `MediaRecorder.start: An audio track cannot be recorded: ${o.mimeType} indicates an unsupported codec` : null),
        });
        const { recorder, format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe('video/webm;codecs=vp8,opus');
        expect(recorder.started).toBe(true);
        // MP4 and VP9 were asked about, not made: a format the browser does not offer is never constructed.
        expect(b.asked.slice(0, 3)).toEqual(['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus']);
        expect(b.made).toHaveLength(1);
    });

    it('a refusal at start() moves on to the next format, and the recorder that did not start is dropped', () => {
        const b = browser({ offered: chromiumLinux, refuseStart: (o) => (o.mimeType?.includes('vp9') ? 'no VP9 today' : null) });
        const { recorder, format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe('video/webm;codecs=vp8,opus');
        expect(b.made.map((m) => m.started)).toEqual([false, true]);
        expect(recorder).toBe(b.made[1]);
    });

    it('a refusal at construction moves on too', () => {
        const b = browser({ offered: chromiumLinux, refuseNew: (o) => (o.mimeType?.startsWith('video/webm') ? 'no WebM' : null) });
        const { recorder, format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe('video/mp4');
        expect(recorder.options).toEqual({ mimeType: 'video/mp4', videoBitsPerSecond: 2_500_000 });
    });

    it('Safari: offers MP4 only, and records in it as it did before', () => {
        const b = browser({ offered: (f) => f === 'video/mp4' });
        const { format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe('video/mp4');
        expect(b.made).toHaveLength(1);
    });

    it('a browser that offers none of the formats and refuses any named: its own is asked for, with no format', () => {
        const b = browser({ offered: () => false, refuseNew: (o) => (o.mimeType ? `not ${o.mimeType}` : null) });
        const { recorder, format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe(OWN_FORMAT);
        expect(recorder.options).toEqual({ videoBitsPerSecond: 1_600_000 });
        expect('mimeType' in recorder.options).toBe(false);
        // Five asked about, none made but the last; its own format needs no asking.
        expect(b.asked).toHaveLength(5);
        expect(b.made).toHaveLength(1);
    });

    it('no format starts: RecorderUnavailable, in the words the person sees, with what each format met', () => {
        const b = browser({ offered: (f) => f !== 'video/mp4' && chromiumLinux(f), refuseStart: () => 'never' });
        let thrown: unknown;
        try { startRecorder(stream, { withSound: true, bitrateFor, api: b.api }); } catch (e) { thrown = e; }
        expect(thrown).toBeInstanceOf(RecorderUnavailable);
        const e = thrown as RecorderUnavailable;
        expect(e.message).toBe('Recording not supported or codec missing.');
        expect(e.refused).toEqual([
            'video/mp4;codecs=avc1,mp4a.40.2: not offered',
            'video/webm;codecs=vp9,opus: never',
            'video/webm;codecs=vp8,opus: never',
            'video/webm: never',
            'video/mp4: not offered',
            'its own format: never',
        ]);
        expect(b.made.every((m) => !m.started)).toBe(true);
    });

    it('a browser whose isTypeSupported throws is treated as refusing that format', () => {
        const b = browser({ offered: (f) => { if (f.includes('codecs')) throw new TypeError('bad type'); return true; } });
        const { format } = startRecorder(stream, { withSound: true, bitrateFor, api: b.api });
        expect(format).toBe('video/webm');
    });

    it('without sound, asks for the video codec alone: H.264 in MP4 where offered, else VP9 in WebM', () => {
        expect(startRecorder(stream, { withSound: false, bitrateFor, api: browser({ offered: () => true }).api }).format).toBe('video/mp4;codecs=avc1');
        const noH264 = browser({ offered: (f) => !f.includes('avc1') });
        expect(startRecorder(stream, { withSound: false, bitrateFor, api: noH264.api }).format).toBe('video/webm;codecs=vp9');
    });
});

describe('RecorderUnavailable', () => {
    it('says no recorder will start, unless told what else went wrong', () => {
        expect(new RecorderUnavailable(['x']).message).toBe(NO_RECORDER);
        expect(new RecorderUnavailable(['y'], NO_SOUND).message).toBe(NO_SOUND);
    });
});

// The sound's clock times a recording: a context that stays suspended leaves it waiting for good (KD65).
describe('soundRuns', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('a clock already running: yes, without asking it to run', async () => {
        let asked = 0;
        const ctx: SoundClock = { state: 'running', resume: async () => { asked++; } };
        expect(await soundRuns(ctx)).toBe(true);
        expect(asked).toBe(0);
    });

    it('a suspended clock that runs when asked: yes', async () => {
        const ctx = { state: 'suspended', async resume() { ctx.state = 'running'; } };
        expect(await soundRuns(ctx)).toBe(true);
    });

    it('Firefox on CI: a clock that never starts and a resume() that never settles: no, once the wait is over', async () => {
        vi.useFakeTimers();
        const ctx: SoundClock = { state: 'suspended', resume: () => new Promise<void>(() => {}) };
        let answer: boolean | undefined;
        void soundRuns(ctx, 2000).then((a) => { answer = a; });
        await vi.advanceTimersByTimeAsync(1999);
        expect(answer, 'still waiting just before the time').toBeUndefined();
        await vi.advanceTimersByTimeAsync(1);
        expect(answer).toBe(false);
    });

    it('a resume() the browser refuses: no, at once', async () => {
        vi.useFakeTimers();
        const ctx: SoundClock = { state: 'suspended', resume: () => Promise.reject(new DOMException('not allowed', 'NotAllowedError')) };
        let answer: boolean | undefined;
        void soundRuns(ctx, 2000).then((a) => { answer = a; });
        await vi.advanceTimersByTimeAsync(0);
        expect(answer).toBe(false);
    });

    it('a resume() that settles with the clock still stopped: no', async () => {
        const ctx: SoundClock = { state: 'suspended', resume: async () => {} };
        expect(await soundRuns(ctx, 2000)).toBe(false);
    });
});
