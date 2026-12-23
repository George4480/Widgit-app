// The backing track moved to where the full track is (src/audio/align-apply.ts): that a move with no drift keeps every
// sample, that a drift is followed to a small fraction of a sample from the bottom of the recording to its top, and
// that what the check then measures on the corrected track is a pair lined up (the sum of row 1b.9, without a browser).
import { describe, expect, it } from 'vitest';
import { checkAlignment, fineLag, toAnalysis, ANALYSIS_RATE } from '../../src/audio/align';
import { correctedLength, correctedTrack, moves, type Correction } from '../../src/audio/align-apply';
import { fixture, render, rms, seeded, variants } from './align-songs';

const RATE = 44100;
const none: Correction = { offsetSec: 0, driftPpm: 0 };
const whole = (x: Float32Array, c: Correction, rate = RATE) => correctedTrack([x], rate, c, 0, correctedLength(x.length, rate, c))[0];

/** Noise from a seed: every sample different, so a sample out of place shows. */
function noise(seed: number, length: number): Float32Array {
    const next = seeded(seed), x = new Float32Array(length);
    for (let i = 0; i < length; i++) x[i] = next() * 2 - 1;
    return x;
}

/** Where two runs of samples first differ, or -1 where they are the same (a failing comparison of two long lists is slow to print). */
function differsAt(a: ArrayLike<number>, b: ArrayLike<number>): number {
    if (a.length !== b.length) return Math.min(a.length, b.length);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
    return -1;
}

/** The largest difference between y and f(t) over samples [from, to). */
function worst(y: Float32Array, f: (t: number) => number, rate: number, from: number, to: number): number {
    let w = 0;
    for (let i = from; i < to; i++) w = Math.max(w, Math.abs(y[i] - f(i / rate)));
    return w;
}

describe('a correction of nothing', () => {
    it('moves nothing: the same samples, the same length', () => {
        const x = noise(1, 5000);
        expect(moves(none)).toBe(false);
        expect(correctedLength(x.length, RATE, none)).toBe(5000);
        expect(differsAt(whole(x, none), x)).toBe(-1);
        expect(whole(x, none)).not.toBe(x);   // a copy: the track given is never the one handed back
    });

    it('moves: either an offset or a drift is a move', () => {
        expect([moves({ offsetSec: 0.001, driftPpm: 0 }), moves({ offsetSec: 0, driftPpm: -1 }), moves({ offsetSec: -2, driftPpm: 40 })]).toEqual([true, true, true]);
    });
});

describe('a move with no drift keeps every sample as it was', () => {
    const x = noise(2, 44100);

    it('a backing track that starts late loses what it played before the full track began', () => {
        const c = { offsetSec: 0.25, driftPpm: 0 };   // 11,025 samples
        const y = whole(x, c);
        expect(y.length).toBe(44100 - 11025);
        expect(differsAt(y, x.subarray(11025))).toBe(-1);
    });

    it('one that starts early gains silence at its start', () => {
        const c = { offsetSec: -0.1, driftPpm: 0 };   // 4,410 samples
        const y = whole(x, c);
        expect(y.length).toBe(44100 + 4410);
        expect(rms(y.subarray(0, 4410))).toBe(0);
        expect(differsAt(y.subarray(4410), x)).toBe(-1);
    });

    it('is moved by the nearest whole sample: 10.4 samples as 10, 10.6 as 11', () => {
        expect(differsAt(whole(x, { offsetSec: 10.4 / RATE, driftPpm: 0 }).subarray(0, 50), x.subarray(10, 60))).toBe(-1);
        expect(differsAt(whole(x, { offsetSec: 10.6 / RATE, driftPpm: 0 }).subarray(0, 50), x.subarray(11, 61))).toBe(-1);
        expect(differsAt(whole(x, { offsetSec: -10.6 / RATE, driftPpm: 0 }).subarray(11, 61), x.subarray(0, 50))).toBe(-1);
    });

    it('past either end of the track there is silence, and a move longer than the track leaves nothing', () => {
        const y = correctedTrack([x], RATE, { offsetSec: 0.5, driftPpm: 0 }, 20000, 4000)[0];   // reads 42,050 to 46,050
        expect(differsAt(y.subarray(0, 2050), x.subarray(42050))).toBe(-1);
        expect(rms(y.subarray(2050))).toBe(0);
        expect(correctedLength(x.length, RATE, { offsetSec: 2, driftPpm: 0 })).toBe(0);
        expect(correctedTrack([x], RATE, { offsetSec: 2, driftPpm: 0 }, 0, 100)[0].every((v) => v === 0)).toBe(true);
        expect(correctedTrack([x], RATE, none, -50, 100)[0].subarray(0, 50).every((v) => v === 0)).toBe(true);
        expect(differsAt(correctedTrack([x], RATE, none, -50, 100)[0].subarray(50), x.subarray(0, 50))).toBe(-1);
    });

    it('every channel is moved alike, and none is changed in place', () => {
        const left = noise(3, 3000), right = noise(4, 3000), was = left.slice();
        const [l, r] = correctedTrack([left, right], RATE, { offsetSec: 100 / RATE, driftPpm: 0 }, 0, 2900);
        expect(differsAt(l, left.subarray(100))).toBe(-1);
        expect(differsAt(r, right.subarray(100))).toBe(-1);
        expect(differsAt(left, was)).toBe(-1);
        expect(correctedTrack([], RATE, none, 0, 10)).toEqual([]);
    });
});

describe('a drift is followed between the samples', () => {
    // A tone as a function of time is its own truth: the backing track is the tone read late and slow, and the
    // corrected track must be the tone itself.
    const tone = (hz: number) => (t: number) => 0.5 * Math.sin(2 * Math.PI * hz * t + 0.3);
    const drifted = (f: (t: number) => number, c: Correction, seconds: number, rate = RATE) =>
        // What the full track plays at T the backing plays at offset + T(1 + drift): so the backing at b plays the full's (b - offset) / (1 + drift).
        render(seconds, rate, (b) => f((b - c.offsetSec) / (1 + c.driftPpm / 1e6))).channels[0];

    for (const hz of [110, 1000, 5000, 12000, 16000]) {
        it(`a ${hz} Hz tone, 300 ppm slow and 20 ms late, comes back as the tone to a part in a thousand`, () => {
            const c = { offsetSec: 0.02, driftPpm: 300 };
            const y = whole(drifted(tone(hz), c, 3), c);
            // Away from the two ends, where the samples round a place run out.
            expect(worst(y, tone(hz), RATE, 200, y.length - 200)).toBeLessThan(hz <= 12000 ? 2e-4 : 1e-3);
        });
    }

    it('half a percent either way, at 44.1 and at 48 kHz', () => {
        for (const rate of [44100, 48000]) {
            for (const driftPpm of [5000, -5000, 37.5]) {
                const c = { offsetSec: -0.0137, driftPpm };
                const y = whole(drifted(tone(3000), c, 2, rate), c, rate);
                const from = Math.ceil(0.0137 * 1.01 * rate) + 200;   // after the silence the early start leaves
                expect(worst(y, tone(3000), rate, from, y.length - 200), `${driftPpm} ppm at ${rate}`).toBeLessThan(3e-4);
            }
        }
    });

    it('a steady level comes out as it went in, at every place between two samples', () => {
        const x = new Float32Array(4000).fill(0.25);
        const y = whole(x, { offsetSec: 0, driftPpm: 4000 });
        for (let i = 100; i < y.length - 100; i++) expect(Math.abs(y[i] - 0.25)).toBeLessThan(1e-6);
    });

    it('the corrected track runs to where the backing track runs out, and no further', () => {
        const c = { offsetSec: 0.1, driftPpm: 1000 };
        // 44,100 samples, read from sample 4,410 at 1.001 samples a step: the last place on the track is step 39,650.
        expect(correctedLength(44100, RATE, c)).toBe(Math.floor((44099 - 4410) / 1.001) + 1);
        expect(correctedLength(44100, RATE, { offsetSec: 0.1, driftPpm: -1000 })).toBe(Math.floor((44099 - 4410) / 0.999) + 1);
        expect(correctedLength(100, RATE, { offsetSec: 1, driftPpm: 10 })).toBe(0);
        const x = noise(5, 44100);
        const length = correctedLength(44100, RATE, c);
        const y = correctedTrack([x], RATE, c, 0, length + 500)[0];
        expect(y.subarray(length).every((v) => v === 0), 'silence from the first place past the end').toBe(true);
        // Right up to its last sample it is the track: the last place read is within a sample of the track's end.
        expect(rms(y.subarray(length - 1000, length))).toBeGreaterThan(0.3);
        expect(Math.abs(y[length - 1])).toBeGreaterThan(0);
        expect(4410 + (length - 1) * 1.001).toBeGreaterThan(44098);
    });

    it('a track that starts early has silence up to its start, and is the track from its first sample', () => {
        const c = { offsetSec: -0.01, driftPpm: 2000 };   // its sample 0 is read at step 441 / 1.002 = 440.1
        const x = new Float32Array(8000).fill(0.5);
        const y = whole(x, c);
        expect(y.subarray(0, 441).every((v) => v === 0), 'silence before the start').toBe(true);
        // From there it is the steady level it was, less only what the samples before the start would have added.
        expect(Math.abs(y[441] - 0.5)).toBeLessThan(0.1);
        for (let i = 460; i < 2000; i++) expect(Math.abs(y[i] - 0.5)).toBeLessThan(1e-6);
    });

    it('a few seconds at a time gives the same samples as the whole of it', () => {
        const c = { offsetSec: 0.031, driftPpm: -720 };
        const x = noise(6, 30000);
        const all = whole(x, c);
        const parts = new Float32Array(all.length);
        for (let from = 0; from < all.length; from += 7001) parts.set(correctedTrack([x], RATE, c, from, Math.min(7001, all.length - from))[0], from);
        expect(differsAt(parts, all)).toBe(-1);
        // And a stretch from the middle of it, as the listening loop takes one.
        expect(differsAt(correctedTrack([x], RATE, c, 12345, 400)[0], all.subarray(12345, 12745))).toBe(-1);
    });

    it('a place exactly on a sample reads that sample and nothing else', () => {
        // A drift of exactly 1 in 1,000 puts every thousandth place on a sample.
        const x = noise(7, 6000);
        const y = whole(x, { offsetSec: 0, driftPpm: 1000 });
        expect(y[0]).toBe(x[0]);
        expect(Math.abs(y[1000] - x[1001])).toBeLessThan(1e-6);
        expect(Math.abs(y[3000] - x[3003])).toBeLessThan(1e-6);
    });
});

describe('the fixtures\' other backing tracks, corrected, line up with their full track (row 1b.9 in sum)', () => {
    const v = variants();

    /** Three seconds of a track from `at` seconds, as the check hears it. */
    const heard = (samples: Float32Array) => toAnalysis({ sampleRate: RATE, channels: [samples] });
    /** How far `other` is behind `full` over two seconds in the middle of three, in seconds, read as the check reads a window. */
    const lag = (full: Float32Array, other: Float32Array): number =>
        fineLag(heard(full), ANALYSIS_RATE / 2, heard(other), ANALYSIS_RATE / 2).lag / ANALYSIS_RATE;

    it('the three-minute track 300 ppm slow: within a millisecond at 0, 60, 120 and 180 s, by the check\'s own measure', () => {
        const full = fixture('song180-full-44k').channels[0], backing = fixture('song180-backing-drift300-44k').channels[0];
        // The drift the generator gave it. That the check finds it is align.test.ts's to show, and the two together,
        // in an exported video, the browser test's (alignment.spec.ts).
        const c = { offsetSec: 0, driftPpm: v.driftPpm };
        // Three seconds from each place; the last three seconds stand for 180 s, where the track ends.
        for (const at of [0, 60, 120, 177]) {
            const from = at * RATE, count = 3 * RATE;
            const corrected = correctedTrack([backing], RATE, c, from, count)[0];
            expect(Math.abs(lag(full.subarray(from, from + count), corrected)), `at ${at} s`).toBeLessThanOrEqual(0.001);
        }
        // Uncorrected, it is 18 ms out after a minute: the measure can tell.
        expect(Math.abs(lag(full.subarray(60 * RATE, 63 * RATE), backing.subarray(60 * RATE, 63 * RATE)) - 61.5 * v.driftPpm / 1e6)).toBeLessThan(0.001);
    });

    it('the track 350 ms late, moved by what the check measured, is the backing track itself, sample for sample', () => {
        const full = fixture('song30-full-44k'), late = fixture('song30-backing-late350-44k'), backing = fixture('song30-backing-44k');
        const check = checkAlignment(full, late);
        expect(check.status).toBe('offset');
        expect(Math.abs(check.offsetSec - v.lateSec)).toBeLessThan(0.001);
        const corrected = whole(late.channels[0], { offsetSec: check.offsetSec, driftPpm: 0 });
        const shift = Math.round(check.offsetSec * RATE) - Math.round(v.lateSec * RATE);   // the check is right to a few samples
        expect(Math.abs(shift)).toBeLessThanOrEqual(44);
        const n = Math.min(corrected.length, backing.channels[0].length) - 100;
        // The generator wrote the late track from the song's own function of time, so the one sample where a note
        // starts exactly on it (at 4 s) can fall the other side of that start. Every other sample is the very sample.
        let differ = 0;
        for (let i = 100; i < n; i++) if (corrected[i] !== backing.channels[0][i + shift]) differ++;
        expect(differ).toBeLessThanOrEqual(1);
        expect(n).toBeGreaterThan(1_300_000);
        expect(checkAlignment(full, { sampleRate: RATE, channels: [corrected] }).status).toBe('aligned');
    });
});
