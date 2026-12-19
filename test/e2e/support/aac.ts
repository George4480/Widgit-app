// A stand-in AAC encoder for the browser tests. Chromium on Linux has no AAC
// encoder (environment.spec.ts), so in this suite the app never makes the file
// Chrome and Edge make on Windows and macOS: an MP4 with H.264 pictures and AAC
// sound. This puts one in the page under WebCodecs' own name. AudioEncoder, asked
// for AAC ('mp4a.40.2'), hands the sound to FFmpeg's own AAC encoder, in Node, and
// gives back its frames as a browser's encoder would; asked for anything else, it
// is the browser's own AudioEncoder.
//
// It behaves as the systems' encoders do where it matters to the app: it starts
// its stream with a frame of its own (1024 samples, encoder priming) that it
// doesn't declare. The app must find that and keep it out of the sound: the MP4's
// edit list skips it. Its frames are real AAC, so Chromium decodes the file as a
// player would.
//
// Asked to behave as WebKit's encoder, it also gets wrong what WebKit gets wrong:
//   - Each frame is stamped with the start of the AudioData during which it was
//     finished, not with its own time. WebKit's encoder did this on CI (19 December
//     2026): of 367 frames, 1 carried the start of the frame of silence, 234 the
//     start of the first 240000-sample block and 132 the start of the second, as a
//     frame finishes once the sound reaches two frames past its start, less the
//     encoder's delay.
//   - It keeps back the end of what it is given: a frame comes out only once it
//     is finished, flushed or not, so none comes out for the last samples. Of
//     375874 samples, WebKit's gave 367 frames on CI, and its MP4's sound ended
//     38 ms before its pictures.
//   - The first 1024 samples it is given come out as silence (WebKit bug 328491).
//   - It describes its frames with the contents of an 'esds' box (WebKit bug
//     302253), not the AudioSpecificConfig.
// The page says it is WebKit, so the app gives it a frame of silence first, as it
// gives WebKit's (src/runtime/aac.ts). Whichever it behaves as, the app gives it
// silence after the sound too, and keeps only the frames the sound needs.

import { spawnSync } from 'node:child_process';
import type { Page } from '@playwright/test';

/** The samples FFmpeg's AAC encoder puts before the sound it is given: one frame. */
export const AAC_PRIMING = 1024;

/** Whether FFmpeg is on this machine. CI installs it for the stand-in. */
export function hasFfmpeg(): boolean {
    return spawnSync('ffmpeg', ['-hide_banner', '-version'], { stdio: 'ignore' }).status === 0;
}

/**
 * Encode interleaved 32-bit float PCM as AAC-LC with FFmpeg's own encoder: its raw frames (each ADTS header taken
 * off) and the AudioSpecificConfig that describes them (ISO/IEC 14496-3, 1.6.2.1).
 */
export function encodeAac(pcm: Buffer, sampleRate: number, channels: number, bitrate: number): { frames: Buffer[]; config: Buffer } {
    const r = spawnSync('ffmpeg', [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'f32le', '-ar', String(sampleRate), '-ac', String(channels), '-i', 'pipe:0',
        '-c:a', 'aac', '-b:a', String(bitrate), '-f', 'adts', 'pipe:1',
    ], { input: pcm, maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error(`FFmpeg could not encode AAC: ${r.stderr}`);
    const adts = r.stdout;
    const frames: Buffer[] = [];
    let config: Buffer | null = null;
    for (let at = 0; at < adts.length;) {
        // 12 bits of sync, then MPEG version, layer 0 and whether a checksum follows the header.
        if (adts[at] !== 0xff || (adts[at + 1] & 0xf6) !== 0xf0) throw new Error(`not an ADTS frame at byte ${at}`);
        const header = adts[at + 1] & 1 ? 7 : 9;
        const objectType = (adts[at + 2] >> 6) + 1;
        const frequency = (adts[at + 2] >> 2) & 0xf;
        const channelConfig = ((adts[at + 2] & 1) << 2) | (adts[at + 3] >> 6);
        const length = ((adts[at + 3] & 3) << 11) | (adts[at + 4] << 3) | (adts[at + 5] >> 5);
        if ((adts[at + 6] & 3) !== 0) throw new Error('an ADTS frame of several blocks');
        frames.push(adts.subarray(at + header, at + length));
        config ??= Buffer.from([(objectType << 3) | (frequency >> 1), ((frequency & 1) << 7) | (channelConfig << 3)]);
        at += length;
    }
    if (!config) throw new Error('FFmpeg made no AAC frames');
    return { frames, config };
}

/** Which browser's encoder the stand-in behaves as: one that stamps each frame with its own time, or WebKit's. */
export type StandInLike = 'chrome' | 'webkit';

/**
 * The stand-in, as the page runs it before the app loads. Plain JavaScript in a string, not a function: the test
 * runner's compiler rewrites a class's fields into helpers that the page doesn't have.
 */
const standIn = (like: StandInLike) => `(() => {
    const LIKE = ${JSON.stringify(like)};
    const PRIMING = ${AAC_PRIMING};
    const Native = globalThis.AudioEncoder;
    if (!Native) return;
    if (LIKE === 'webkit') Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.', configurable: true });
    // An ES descriptor (ISO/IEC 14496-1, 7.2.6.5) holding the AudioSpecificConfig, as WebKit describes its AAC.
    const esDescriptor = (asc) => {
        const info = [0x05, asc.length, ...asc];
        const config = [0x04, 13 + info.length, 0x40, 0x15, 0, 0, 0, 0, 0x01, 0xf4, 0, 0, 0x01, 0xf4, 0, ...info];
        const body = [0, 1, 0, ...config, 0x06, 0x01, 0x02];
        return Uint8Array.from([0x03, body.length, ...body]);
    };
    const isAac = (config) => !!config && config.codec === 'mp4a.40.2';
    const toBase64 = (bytes) => {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
    };
    const fromBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

    class StandInAudioEncoder extends EventTarget {
        constructor(init) {
            super();
            this._init = init;
            this._native = null;
            this._config = null;
            this._state = 'unconfigured';
            this._held = [];     // the sound given since the last flush: one array per channel per AudioData
            this._blocks = [];   // where each AudioData ends in that sound, and its timestamp
            this._length = 0;
            this._start = null;
        }
        get state() { return this._native ? this._native.state : this._state; }
        get encodeQueueSize() { return this._native ? this._native.encodeQueueSize : 0; }

        configure(config) {
            if (!isAac(config)) {
                if (!this._native) this._native = new Native({ output: this._init.output, error: this._init.error });
                this._native.configure(config);
                return;
            }
            this._config = config;
            this._state = 'configured';
        }

        encode(data) {
            if (this._native) { this._native.encode(data); return; }
            if (this._state !== 'configured') throw new DOMException('the stand-in AAC encoder is not configured', 'InvalidStateError');
            if (this._start === null) this._start = data.timestamp;
            this._blocks.push({ end: this._length + data.numberOfFrames, timestamp: data.timestamp });
            const planes = [];
            for (let c = 0; c < data.numberOfChannels; c++) {
                const plane = new Float32Array(data.numberOfFrames);
                data.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
                planes.push(plane);
            }
            this._held.push(planes);
            this._length += data.numberOfFrames;
        }

        async flush() {
            if (this._native) return this._native.flush();
            const { sampleRate, numberOfChannels: channels, bitrate } = this._config;
            const pcm = new Float32Array(this._length * channels);
            let at = 0;
            for (const planes of this._held) {
                for (let i = 0; i < planes[0].length; i++, at++) {
                    for (let c = 0; c < channels; c++) pcm[at * channels + c] = planes[c][i];
                }
            }
            if (LIKE === 'webkit') pcm.fill(0, 0, Math.min(pcm.length, 1024 * channels));
            const total = this._length;
            const start = this._start === null ? 0 : this._start;
            const blocks = this._blocks;
            this._held = [];
            this._blocks = [];
            this._length = 0;
            this._start = null;
            const encoded = await globalThis.__seesongEncodeAac(toBase64(new Uint8Array(pcm.buffer)), sampleRate, channels, bitrate || 128000);
            const config = fromBase64(encoded.config);
            const description = LIKE === 'webkit' ? Uint8Array.from([0, 0, 0, 0, ...esDescriptor(config)]) : config;
            const frameUs = (1024 / sampleRate) * 1e6;
            // A frame is finished once the sound given reaches two frames past its start, less the priming.
            const finishedAt = (i) => (i + 2) * 1024 - PRIMING;
            const stampOf = (i) => {
                // Timed as if the first frame were the first sound given: the priming goes undeclared.
                if (LIKE !== 'webkit') return Math.round(start + i * frameUs);
                return (blocks.find((b) => b.end >= finishedAt(i)) ?? blocks[blocks.length - 1]).timestamp;
            };
            // WebKit's gives only the frames it has finished, and keeps back the rest.
            const frames = LIKE === 'webkit' ? encoded.frames.filter((_, i) => finishedAt(i) <= total) : encoded.frames;
            frames.forEach((frame, i) => {
                const chunk = new EncodedAudioChunk({
                    type: 'key', timestamp: stampOf(i), duration: Math.round(frameUs), data: fromBase64(frame),
                });
                this._init.output(chunk, i === 0
                    ? { decoderConfig: { codec: 'mp4a.40.2', sampleRate, numberOfChannels: channels, description } }
                    : undefined);
            });
        }

        reset() {
            if (this._native) { this._native.reset(); return; }
            this._held = [];
            this._blocks = [];
            this._length = 0;
            this._start = null;
            this._state = 'unconfigured';
        }

        close() {
            if (this._native) { this._native.close(); return; }
            this._held = [];
            this._state = 'closed';
        }

        static isConfigSupported(config) {
            return isAac(config) ? Promise.resolve({ supported: true, config }) : Native.isConfigSupported(config);
        }
    }
    globalThis.AudioEncoder = StandInAudioEncoder;
})();`;

/**
 * Put the stand-in in the page, before the app loads, behaving as Chrome's encoder or as WebKit's. It counts the
 * streams it encodes, so a test can say that the app's sound went through it (the app encodes a click of its own
 * first, to find where the sound starts: src/runtime/aac.ts).
 */
export async function installAacStandIn(page: Page, opts: { like?: StandInLike } = {}): Promise<{ streams: () => number }> {
    let streams = 0;
    await page.exposeFunction('__seesongEncodeAac', (pcm: string, sampleRate: number, channels: number, bitrate: number) => {
        streams++;
        const { frames, config } = encodeAac(Buffer.from(pcm, 'base64'), sampleRate, channels, bitrate);
        return { frames: frames.map((f) => f.toString('base64')), config: config.toString('base64') };
    });
    await page.addInitScript(standIn(opts.like ?? 'chrome'));
    return { streams: () => streams };
}
