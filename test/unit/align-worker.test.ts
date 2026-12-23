// The alignment check off the page's thread (src/runtime/align.ts): what is handed to the Worker, what comes
// back and what happens when it fails or is given up, with a stand-in for the Worker. The real one is started
// in a browser by test/e2e/align-worker.spec.ts. And the corrected recording a Backing video is made with, written
// a few seconds at a time into a stand-in for a browser's AudioBuffer.

import { describe, expect, it } from 'vitest';
import { ANALYSIS_RATE, checkAlignment, type Pcm } from '../../src/audio/align';
import { correctedLength, correctedTrack } from '../../src/audio/align-apply';
import { alignInWorker, answer, correctRecording, pcmOf, type AlignReply, type AlignRequest, type AlignWorker, type WritableRecording } from '../../src/runtime/align';
import { render, wandering } from './align-songs';

const R = ANALYSIS_RATE;
const music = wandering(70, 8);
const tracks = (): [Pcm, Pcm] => [render(8, R, music.full), render(8, R, (t) => music.band(t - 0.25))];
const truth = checkAlignment(...tracks());

/**
 * A stand-in Worker. It takes what it is handed as a Worker does, so the sender's arrays are left empty, and
 * answers a moment later with `reply` (nothing, where that gives null).
 */
function standIn(reply: (request: AlignRequest) => AlignReply | null = answer) {
    const seen = { started: 0, stopped: 0, requests: [] as AlignRequest[] };
    let onMessage: ((event: { data: AlignReply }) => void) | undefined, onError: ((event: { message?: string }) => void) | undefined;
    const worker: AlignWorker = {
        postMessage(message, transfer) {
            const taken = structuredClone(message, { transfer: transfer as ArrayBuffer[] });
            seen.requests.push(taken);
            const out = reply(taken);
            if (out) setTimeout(() => onMessage?.({ data: out }), 0);
        },
        addEventListener(type: 'message' | 'error', listener: (event: never) => void) {
            if (type === 'message') onMessage = listener as typeof onMessage; else onError = listener as typeof onError;
        },
        terminate() { seen.stopped++; },
    };
    return {
        seen, start: () => { seen.started++; return worker; },
        say: (data: AlignReply) => onMessage?.({ data }), fail: (message?: string) => onError?.({ message }),
    };
}

describe('alignInWorker', () => {
    it('gives the answer the engine gives, and lets the Worker go', async () => {
        const worker = standIn();
        const check = await alignInWorker(...tracks(), worker.start).result;
        expect(check).toEqual(truth);
        expect(check.status).toBe('offset');
        expect(Math.abs(check.offsetSec - 0.25)).toBeLessThan(0.0001);
        expect(worker.seen).toMatchObject({ started: 1, stopped: 1 });
    });

    it('hands the samples over for good: the Worker has them, and the arrays given are left empty', async () => {
        const [full, backing] = tracks(), worker = standIn();
        const samples = full.channels[0].length;
        await alignInWorker(full, backing, worker.start).result;
        expect([full.channels[0].length, backing.channels[0].length]).toEqual([0, 0]);
        expect(worker.seen.requests[0].full.channels[0].length).toBe(samples);
        expect(worker.seen.requests[0].full.sampleRate).toBe(R);
    });

    it('hands over one buffer once, where two channels share it', async () => {
        const both = new Float32Array(2 * 8 * R), source = tracks()[0].channels[0];
        both.set(source, 0); both.set(source, 8 * R);
        const stereo: Pcm = { sampleRate: R, channels: [both.subarray(0, 8 * R), both.subarray(8 * R)] };
        const check = await alignInWorker(stereo, tracks()[1], standIn().start).result;
        expect(check.status).toBe('offset');
    });

    it('refuses with the Worker\'s own reason where the check cannot be made', async () => {
        const worker = standIn();
        const [full, backing] = tracks();
        await expect(alignInWorker({ ...full, sampleRate: 0 }, backing, worker.start).result).rejects.toThrow(/rate must be more than 0/);
        expect(worker.seen.stopped).toBe(1);
    });

    it('refuses where the Worker itself fails, as when its script cannot be loaded', async () => {
        const worker = standIn(() => null);
        const run = alignInWorker(...tracks(), worker.start);
        worker.fail('Script error.');
        await expect(run.result).rejects.toThrow('Script error.');
        const silent = standIn(() => null), other = alignInWorker(...tracks(), silent.start);
        silent.fail();
        await expect(other.result).rejects.toThrow(/could not be started/);
        expect([worker.seen.stopped, silent.seen.stopped]).toEqual([1, 1]);
    });

    it('can be given up: the Worker is stopped, and whatever it says after that is ignored', async () => {
        const worker = standIn(() => null);
        const run = alignInWorker(...tracks(), worker.start);
        run.cancel();
        await expect(run.result).rejects.toMatchObject({ name: 'AbortError' });
        expect(worker.seen.stopped).toBe(1);
        worker.say({ id: worker.seen.requests[0].id, check: truth });
        worker.fail('late');
        run.cancel();
        expect(worker.seen.stopped).toBe(1);
        await expect(run.result).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('waits for its own answer: one for another check is passed over', async () => {
        const worker = standIn(() => null);
        const run = alignInWorker(...tracks(), worker.start);
        const id = worker.seen.requests[0].id;
        worker.say({ id: id + 1000, error: 'for another check' });
        expect(worker.seen.stopped).toBe(0);
        worker.say({ id, check: truth });
        expect(await run.result).toEqual(truth);
    });
});

describe('answer', () => {
    it('is the check, or the reason there is none: it never throws', () => {
        const [full, backing] = tracks();
        expect(answer({ id: 7, full, backing })).toEqual({ id: 7, check: truth });
        expect(answer({ id: 8, full: { ...full, sampleRate: -1 }, backing })).toEqual({ id: 8, error: expect.stringMatching(/rate/) });
        expect(answer({ id: 9, full: null as unknown as Pcm, backing })).toEqual({ id: 9, error: expect.any(String) });
    });
});

describe('pcmOf', () => {
    const left = Float32Array.of(1, 0.5, -1), right = Float32Array.of(0, 0.5, -0.5);
    const recording = { sampleRate: 48000, numberOfChannels: 2, getChannelData: (c: number) => [left, right][c] };

    it('mixes a recording to one channel at its own rate', () => {
        const pcm = pcmOf(recording);
        expect(pcm.sampleRate).toBe(48000);
        expect(pcm.channels.length).toBe(1);
        expect(Array.from(pcm.channels[0])).toEqual([0.5, 0.5, -0.75]);
    });

    it('makes a copy, so handing it over takes nothing from the recording', async () => {
        const one = { sampleRate: R, numberOfChannels: 1, getChannelData: () => tracks()[0].channels[0] };
        const kept = one.getChannelData();
        const held = { ...one, getChannelData: () => kept };
        const pcm = pcmOf(held);
        expect(pcm.channels[0]).not.toBe(kept);
        await alignInWorker(pcm, tracks()[1], standIn().start).result;
        expect(pcm.channels[0].length).toBe(0);
        expect(kept.length).toBe(8 * R);
    });
});

/** Where two runs of samples first differ, or -1 where they are the same (a failing comparison of two long lists is slow to print). */
function differsAt(a: ArrayLike<number>, b: ArrayLike<number>): number {
    if (a.length !== b.length) return Math.min(a.length, b.length);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
    return -1;
}

describe('correctRecording', () => {
    /** A stand-in for a browser's AudioBuffer: channels of samples that can be read and written. */
    function recording(channels: Float32Array[], sampleRate: number): WritableRecording & { writes: [number, number, number][] } {
        const writes: [number, number, number][] = [];
        return {
            sampleRate, numberOfChannels: channels.length, length: channels[0]?.length ?? 0, writes,
            getChannelData: (c) => channels[c],
            copyToChannel(source, c, start = 0) { writes.push([c, start, source.length]); channels[c].set(source, start); },
        };
    }
    const make = (made: ReturnType<typeof recording>[]) => (channels: number, length: number, rate: number) => {
        const r = recording(Array.from({ length: channels }, () => new Float32Array(length)), rate);
        made.push(r);
        return r;
    };
    const RATE = 8000;
    const noise = (seed: number, length: number) => Float32Array.from({ length }, (_, i) => Math.sin(i * 12.9898 + seed) * 43758.5453 % 1);
    const left = noise(1, RATE * 11), right = noise(2, RATE * 11);

    it('is the corrected track, every channel, whole, in a recording of the same rate that it is given to write', async () => {
        const c = { offsetSec: 0.25, driftPpm: 800 };
        const made: ReturnType<typeof recording>[] = [];
        const out = await correctRecording(recording([left, right], RATE), c, make(made), async () => undefined);
        expect(made).toEqual([out]);
        const length = correctedLength(left.length, RATE, c);
        expect([out.numberOfChannels, out.sampleRate, out.length]).toEqual([2, RATE, length]);
        const [l, r] = correctedTrack([left, right], RATE, c, 0, length);
        expect(differsAt(out.getChannelData(0), l)).toBe(-1);
        expect(differsAt(out.getChannelData(1), r)).toBe(-1);
    });

    it('is made four seconds at a time, resting between them and not before the first or after the last', async () => {
        const c = { offsetSec: 0, driftPpm: 0 };
        const made: ReturnType<typeof recording>[] = [];
        const log: string[] = [];
        const source = recording([left], RATE);
        const out = await correctRecording(source, c, (...args) => {
            const r = make(made)(...args);
            const write = r.copyToChannel.bind(r);
            r.copyToChannel = (data, ch, start) => { log.push(`write ${start}`); write(data, ch, start); };
            return r;
        }, async () => { log.push('rest'); });
        expect(log).toEqual(['write 0', 'rest', 'write 32000', 'rest', 'write 64000']);
        expect(out.writes.map(([, , n]) => n)).toEqual([32000, 32000, 24000]);
        expect(differsAt(out.getChannelData(0), left)).toBe(-1);
        // The recording given is read, never written.
        expect(source.writes).toEqual([]);
        expect(out).not.toBe(source);
    });

    it('rests by letting the page take a turn, when nothing else is said', async () => {
        let turns = 0;
        const timer = setInterval(() => { turns++; }, 0);
        try {
            await correctRecording(recording([left], RATE), { offsetSec: 0.5, driftPpm: 0 }, make([]));
        } finally {
            clearInterval(timer);
        }
        expect(turns).toBeGreaterThanOrEqual(2);
    });

    it('a correction that leaves nothing of the track leaves one sample of silence, since a recording cannot be empty', async () => {
        const out = await correctRecording(recording([left], RATE), { offsetSec: 20, driftPpm: 0 }, make([]), async () => undefined);
        expect([out.length, out.getChannelData(0)[0], out.writes]).toEqual([1, 0, []]);
    });
});
