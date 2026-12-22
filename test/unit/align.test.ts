// Track alignment (src/audio/align.ts): the parts it is made of, then acceptance row 1b.6 of docs/plan.md
// on the generated songs. Pairs made in the test itself are in align-pairs.test.ts.

import { describe, expect, it } from 'vitest';
import {
    adviceFor, agreeing, ALIGNED_DRIFT_PPM, ALIGNED_OFFSET_SEC, ALIGNED_RESIDUAL_SEC, ANALYSIS_RATE, checkAlignment, CONFIDENCE_HIGH, CONFIDENCE_MEDIUM,
    CORRECTABLE_DRIFT_PPM, downmix, ENVELOPE_RATE, fft, fineLag, fitLine, INCOMPATIBLE_PEAK, INCOMPATIBLE_RESIDUAL_SEC, median, ON_LINE_SEC, onsetEnvelope,
    realFft, realInverse, resample, roughLags, toAnalysis, type AlignmentCheck,
} from '../../src/audio/align';
import { backingAt, fixture, fullAt, render, rms, seeded, SONG30, variants, wandering, type Song } from './align-songs';
import { loudestFrequency } from './fft';

const R = ANALYSIS_RATE;
const tone = (hz: number, rate: number, seconds: number): Float32Array => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));

/** Many steady tones of seeded pitch under `top` hertz: sound with nothing above half the rate, so it can be made at any delay exactly. */
function tones(seed: number, top = 8000): (t: number) => number {
    const next = seeded(seed);
    const parts = Array.from({ length: 48 }, () => ({ hz: 100 + next() * (top - 100), phase: next() * 2 * Math.PI, level: 0.01 + next() * 0.03 }));
    return (t) => { let v = 0; for (const p of parts) v += p.level * Math.sin(2 * Math.PI * p.hz * t + p.phase); return v; };
}
const samplesOf = (seconds: number, f: (t: number) => number): Float32Array => render(seconds, R, f).channels[0];

describe('the plan\'s numbers', () => {
    it('are the ones in docs/plan.md, "Classify and act"', () => {
        expect([ALIGNED_OFFSET_SEC, ALIGNED_DRIFT_PPM, ALIGNED_RESIDUAL_SEC]).toEqual([0.002, 20, 0.002]);
        expect([INCOMPATIBLE_PEAK, INCOMPATIBLE_RESIDUAL_SEC]).toEqual([0.3, 0.02]);
        expect(CORRECTABLE_DRIFT_PPM).toBe(5000);                    // half a percent
        expect(ON_LINE_SEC).toBe(0.005);
        expect([CONFIDENCE_HIGH, CONFIDENCE_MEDIUM]).toEqual([0.8, 0.5]);
    });
});

describe('fft', () => {
    /** The sum the transform stands for, one bin at a time. */
    const direct = (re: Float64Array, im: Float64Array, inverse = false): [Float64Array, Float64Array] => {
        const n = re.length, outRe = new Float64Array(n), outIm = new Float64Array(n);
        for (let k = 0; k < n; k++) {
            for (let j = 0; j < n; j++) {
                const turn = ((inverse ? 2 : -2) * Math.PI * k * j) / n;
                outRe[k] += re[j] * Math.cos(turn) - im[j] * Math.sin(turn);
                outIm[k] += re[j] * Math.sin(turn) + im[j] * Math.cos(turn);
            }
            if (inverse) { outRe[k] /= n; outIm[k] /= n; }
        }
        return [outRe, outIm];
    };
    const furthest = (a: ArrayLike<number>, b: ArrayLike<number>): number => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

    it('is the sum it stands for at every length from 2 to 256, both ways', () => {
        const next = seeded(11);
        for (let n = 2; n <= 256; n *= 2) {
            for (const inverse of [false, true]) {
                const re = Float64Array.from({ length: n }, () => next() - 0.5), im = Float64Array.from({ length: n }, () => next() - 0.5);
                const [wantRe, wantIm] = direct(re, im, inverse);
                fft(re, im, inverse);
                expect(furthest(re, wantRe), `real part, ${n}${inverse ? ' back' : ''}`).toBeLessThan(1e-10);
                expect(furthest(im, wantIm), `imaginary part, ${n}${inverse ? ' back' : ''}`).toBeLessThan(1e-10);
            }
        }
    });

    it('gives the numbers back through its inverse', () => {
        const next = seeded(12);
        const re = Float64Array.from({ length: 4096 }, () => next() - 0.5), im = Float64Array.from({ length: 4096 }, () => next() - 0.5);
        const wasRe = re.slice(), wasIm = im.slice();
        fft(re, im);
        expect(furthest(re, wasRe)).toBeGreaterThan(0.1);
        fft(re, im, true);
        expect(furthest(re, wasRe)).toBeLessThan(1e-12);
        expect(furthest(im, wasIm)).toBeLessThan(1e-12);
    });

    it('puts a whole number of cycles in that one bin and its mirror', () => {
        const n = 64, re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n)), im = new Float64Array(n);
        fft(re, im);
        for (let k = 0; k < n; k++) expect(Math.hypot(re[k], im[k])).toBeCloseTo(k === 5 || k === n - 5 ? n / 2 : 0, 9);
    });

    it('refuses a length that is not a power of two, or two parts of different lengths', () => {
        for (const n of [0, 1, 3, 6, 100]) expect(() => fft(new Float64Array(n), new Float64Array(n))).toThrow(RangeError);
        expect(() => fft(new Float64Array(8), new Float64Array(4))).toThrow(RangeError);
    });

    it('has a real-input form that gives the same bins, and its own way back', () => {
        const next = seeded(13);
        for (const n of [4, 8, 16, 64, 512, 2048]) {
            const x = Float64Array.from({ length: n }, () => next() - 0.5);
            const wantRe = x.slice(), wantIm = new Float64Array(n);
            fft(wantRe, wantIm);
            const re = new Float64Array(n / 2 + 1), im = new Float64Array(n / 2 + 1);
            realFft(x, re, im);
            expect(furthest(re, wantRe.subarray(0, n / 2 + 1)), `real part, ${n}`).toBeLessThan(1e-10);
            expect(furthest(im, wantIm.subarray(0, n / 2 + 1)), `imaginary part, ${n}`).toBeLessThan(1e-10);
            const back = new Float64Array(n);
            realInverse(re, im, back);
            expect(furthest(back, x), `back, ${n}`).toBeLessThan(1e-12);
        }
        expect(() => realFft(new Float64Array(2), new Float64Array(2), new Float64Array(2))).toThrow(RangeError);
        expect(() => realFft(new Float64Array(12), new Float64Array(7), new Float64Array(7))).toThrow(RangeError);
        expect(() => realFft(new Float64Array(16), new Float64Array(8), new Float64Array(9))).toThrow(RangeError);
        expect(() => realInverse(new Float64Array(9), new Float64Array(9), new Float64Array(12))).toThrow(RangeError);
        expect(() => realInverse(new Float64Array(8), new Float64Array(9), new Float64Array(16))).toThrow(RangeError);
    });
});

describe('downmix', () => {
    it('averages the channels', () => {
        expect(Array.from(downmix([Float32Array.of(1, 0.5, -1), Float32Array.of(0, 0.5, -0.5)]))).toEqual([0.5, 0.5, -0.75]);
        expect(Array.from(downmix([Float32Array.of(0.25, -0.5)]))).toEqual([0.25, -0.5]);
    });
    it('copies one channel, so the recording it was given is never written to', () => {
        const only = Float32Array.of(0.25, -0.5);
        expect(downmix([only])).not.toBe(only);
    });
    it('counts a level that is not a number as silence', () => {
        expect(Array.from(downmix([Float32Array.of(NaN, 0.5, Infinity, -Infinity)]))).toEqual([0, 0.5, 0, 0]);
    });
    it('gives nothing for no channels', () => {
        expect(downmix([]).length).toBe(0);
    });
});

describe('resample', () => {
    it('returns the same samples at the same rate', () => {
        const x = tone(440, 22050, 0.1);
        expect(resample(x, 22050, 22050)).toBe(x);
    });

    it('refuses a rate that is not more than 0', () => {
        for (const bad of [0, -44100, NaN]) {
            expect(() => resample(new Float32Array(8), bad, 22050)).toThrow(RangeError);
            expect(() => resample(new Float32Array(8), 44100, bad)).toThrow(RangeError);
        }
    });

    it.each([[44100, 'a whole-number step'], [48000, 'a step with a fraction'], [88200, 'four to one'], [11025, 'up from a lower rate']])(
        'from %i Hz (%s): each new sample is the sound at its own time', (rate) => {
            const top = Math.min(rate, R) / 2;
            for (const hz of [220, 1000, 0.3 * top]) {
                const out = resample(tone(hz, rate, 1), rate, R);
                expect(out.length).toBe(Math.floor(R * 1));
                let worst = 0;
                for (let i = 200; i < out.length - 200; i++) worst = Math.max(worst, Math.abs(out[i] - Math.sin((2 * Math.PI * hz * i) / R)));
                expect(worst, `${hz} Hz`).toBeLessThan(0.004);
            }
        });

    it('keeps a click at its time, from either rate', () => {
        for (const rate of [44100, 48000]) {
            const x = new Float32Array(rate);
            x[rate / 2] = 1;                                           // at 0.5 s
            const out = resample(x, rate, R);
            let peak = 0;
            for (let i = 1; i < out.length; i++) if (Math.abs(out[i]) > Math.abs(out[peak])) peak = i;
            expect(peak, `${rate} Hz`).toBe(R / 2);
        }
    });

    it('takes out what the lower rate cannot hold, and does not fold it down as another pitch', () => {
        const out = resample(tone(15000, 44100, 0.5), 44100, R);      // 15 kHz would fold down to 7.05 kHz
        expect(rms(out.subarray(200, out.length - 200))).toBeLessThan(0.002);
        const kept = resample(tone(3000, 44100, 0.5), 44100, R);
        expect(rms(kept.subarray(200, kept.length - 200))).toBeCloseTo(Math.SQRT1_2, 2);
    });

    it('holds the ends of the recording as silence, not as a wrap to the other end', () => {
        const x = new Float32Array(44100);
        x.fill(1, 44000);                                              // loud only in the last 2 ms
        const out = resample(x, 44100, R);
        expect(Math.abs(out[0])).toBeLessThan(1e-6);
        expect(out[out.length - 1]).toBeGreaterThan(0.4);
    });

    it('brings a stereo recording at another rate to one channel at 22.05 kHz', () => {
        const left = tone(440, 48000, 0.5), right = new Float32Array(left.length);
        const out = toAnalysis({ sampleRate: 48000, channels: [left, right] });
        expect(out.length).toBe(R / 2);
        expect(loudestFrequency(out, R)).toBeCloseTo(440, 0);
        expect(rms(out.subarray(200, out.length - 200))).toBeCloseTo(0.5 * Math.SQRT1_2, 2);
    });
});

describe('onsetEnvelope', () => {
    it('has a frame every hundredth of a second, centred on it', () => {
        expect(ENVELOPE_RATE).toBe(100);
        expect(onsetEnvelope(new Float32Array(R)).frames).toBe(101);
        expect(onsetEnvelope(new Float32Array(0)).frames).toBe(0);
        const x = new Float32Array(R);
        for (let i = 0; i < 400; i++) x[R / 2 + i] = Math.exp(-i / 60) * Math.sin(i * 0.7);   // a hit at 0.5 s
        const env = onsetEnvelope(x);
        let peak = 0;
        for (let k = 1; k < env.frames; k++) if (env.onset[k] > env.onset[peak]) peak = k;
        expect(Math.abs(peak - 50)).toBeLessThanOrEqual(1);
    });

    it('is nothing for silence, and nothing once a steady note has begun', () => {
        const silent = onsetEnvelope(new Float32Array(R));
        expect(Math.max(...silent.onset)).toBe(0);
        expect(Math.max(...silent.level)).toBe(0);
        const steady = onsetEnvelope(tone(440, R, 2));
        expect(Math.max(...steady.onset.subarray(0, 5))).toBeGreaterThan(1);
        expect(Math.max(...steady.onset.subarray(10, 190))).toBeLessThan(0.05);
    });

    it('is the same at any level, though the level itself is the power', () => {
        const x = samplesOf(2, wandering(3, 2).full);
        const quiet = onsetEnvelope(x), loud = onsetEnvelope(x.map((v) => v * 4));
        for (let k = 0; k < quiet.frames; k++) {
            expect(loud.onset[k]).toBeCloseTo(quiet.onset[k], 3);
            expect(loud.level[k]).toBeCloseTo(16 * quiet.level[k], 2);
        }
    });

    it('keeps the bands of pitch apart, each with its mean taken off', () => {
        const x = new Float32Array(2 * R);
        for (let i = 0; i < R / 2; i++) x[R / 2 + i] = Math.sin((2 * Math.PI * 200 * i) / R);       // low, from 0.5 s
        for (let i = 0; i < R / 2; i++) x[R + i] += Math.sin((2 * Math.PI * 3000 * i) / R);          // high, from 1 s
        const env = onsetEnvelope(x);
        const loudestIn = (frame: number): number => { let best = 0; for (let b = 1; b < env.bands.length; b++) if (env.bands[b][frame] > env.bands[best][frame]) best = b; return best; };
        const low = loudestIn(50), high = loudestIn(100);
        expect(high).toBeGreaterThan(low + 5);
        expect(env.bands[low][100]).toBeLessThan(0.1 * env.bands[high][100]);
        for (const band of env.bands) expect(Math.abs(band.reduce((a, v) => a + v, 0) / env.frames)).toBeLessThan(1e-4);
        expect(Math.min(...env.onset)).toBeGreaterThanOrEqual(0);
    });
});

describe('roughLags', () => {
    const music = wandering(5, 20);
    const full = onsetEnvelope(samplesOf(20, music.full));

    it.each([0.37, -1.21, 2.5])('finds a backing track %f s late within a frame, strongest first', (late) => {
        const lags = roughLags(full, onsetEnvelope(samplesOf(20, (t) => music.band(t - late))));
        expect(Math.abs(lags[0].lagSec - late)).toBeLessThan(0.01);
        for (let i = 1; i < lags.length; i++) expect(lags[i].height).toBeLessThanOrEqual(lags[i - 1].height);
    });

    it('gives lags at least a quarter of a second apart, and no more than asked for', () => {
        const backing = onsetEnvelope(samplesOf(20, music.band));
        const lags = roughLags(full, backing);
        expect(lags.length).toBeGreaterThan(3);
        expect(lags.length).toBeLessThanOrEqual(12);
        for (let i = 0; i < lags.length; i++) for (let j = 0; j < i; j++) expect(Math.abs(lags[i].lagSec - lags[j].lagSec)).toBeGreaterThanOrEqual(0.25);
        expect(roughLags(full, backing, undefined, 3).length).toBe(3);
        // A drifting track smears its peak into several side by side, a hundredth of a second apart: they are one place.
        const drifting = roughLags(full, onsetEnvelope(samplesOf(20, (t) => music.band(t / 1.002))));
        for (let i = 0; i < drifting.length; i++) for (let j = 0; j < i; j++) expect(Math.abs(drifting[i].lagSec - drifting[j].lagSec)).toBeGreaterThanOrEqual(0.25);
    });

    it('matches only the frames of the full track it is given', () => {
        // The backing track lacks 12 to 17 s: the 12 s before the cut are in place, the 3 s after it 5 s early.
        const cut = onsetEnvelope(samplesOf(15, (t) => music.band(t < 12 ? t : t + 5)));
        expect(Math.abs(roughLags(full, cut)[0].lagSec)).toBeLessThan(0.01);
        expect(Math.abs(roughLags(full, cut, [[1700, 2000]])[0].lagSec + 5)).toBeLessThan(0.01);
    });

    it('gives nothing where there is nothing to match', () => {
        expect(roughLags(full, onsetEnvelope(new Float32Array(0)))).toEqual([]);
        expect(roughLags(full, onsetEnvelope(new Float32Array(5 * R)))).toEqual([]);
    });
});

describe('fineLag', () => {
    const sound = tones(21);
    const full = samplesOf(3, sound);
    const START = R / 2;

    it('finds the same excerpt in place, with all of it shared', () => {
        const fine = fineLag(full, START, full, START);
        expect(Math.abs(fine.lag)).toBeLessThan(1e-6);
        expect(fine.peak).toBeGreaterThan(0.99);
        expect(fine.clarity).toBeGreaterThan(0.5);
        expect(fine.fullPower).toBeGreaterThan(0);
        expect(fine.shared).toBeCloseTo(fine.fullPower, 6);
        expect(fine.backingPower).toBeCloseTo(fine.fullPower, 6);
    });

    // A parabola through the peak's three samples is out by up to 0.06 of a sample between samples (under 3 millionths of a second).
    it.each([0.25, 0.5, -0.4, 3.7, -12.3, 700.6, -1000.2])('measures a delay of %f samples to a tenth of a sample', (late) => {
        const backing = samplesOf(3, (t) => sound(t - late / R));
        const fine = fineLag(full, START, backing, START);
        expect(Math.abs(fine.lag - late)).toBeLessThan(0.1);
        expect(fine.peak).toBeGreaterThan(0.85);
    });

    it('measures from where it is told the backing excerpt starts', () => {
        const backing = samplesOf(3, (t) => sound(t - 3000.25 / R));   // further than it looks
        const fine = fineLag(full, START, backing, START + 3000);
        expect(Math.abs(fine.lag - 0.25)).toBeLessThan(0.1);
        expect(fine.peak).toBeGreaterThan(0.85);
        expect(fineLag(full, START, backing, START).peak).toBeLessThan(0.5 * fine.peak);
    });

    it('finds little in common between two different sounds', () => {
        const fine = fineLag(full, START, samplesOf(3, tones(22)), START);
        expect(fine.peak).toBeLessThan(0.3);
    });

    it('gives the gain between the two by what they share', () => {
        const backing = full.map((v) => v * 0.5);
        const fine = fineLag(full, START, backing, START);
        expect(fine.shared / fine.backingPower).toBeCloseTo(2, 5);
        expect(fine.peak).toBeGreaterThan(0.99);                       // the phase weighting does not hear the level
    });

    it('reads a track that runs slow at its own speed, and then finds it as sharply', () => {
        const high = tones(23), slow = 0.004;
        const a = samplesOf(3, high), b = samplesOf(3.1, (t) => high(t / (1 + slow)));
        const read = fineLag(a, START, b, START * (1 + slow), 1 + slow);
        expect(Math.abs(read.lag)).toBeLessThan(0.1);
        expect(read.peak).toBeGreaterThan(0.85);
        expect(fineLag(a, START, b, Math.round(START * (1 + slow))).peak).toBeLessThan(0.5 * read.peak);
        // Read between its samples by a cubic, the track keeps its high notes, so the level found is still the level.
        expect(read.shared / read.fullPower).toBeGreaterThan(0.94);
    });

    it('finds no one lag in a sound that repeats every few milliseconds, and says so by its clarity', () => {
        const hum = (t: number): number => Math.sin(2 * Math.PI * 441 * t) + 0.5 * Math.sin(2 * Math.PI * 882 * t);   // every 50 samples
        const fine = fineLag(samplesOf(3, hum), START, samplesOf(3, (t) => hum(t - 10 / R)), START);
        expect(fine.peak).toBeGreaterThan(0.99);
        expect(fine.clarity).toBeLessThan(0.05);
    });

    it('gives no peak for silence, and reads past the ends as silence', () => {
        const none = fineLag(full, START, new Float32Array(3 * R), START);
        expect([none.lag, none.peak, none.clarity, none.shared]).toEqual([0, 0, 0, 0]);
        const off = fineLag(full, 2.5 * R, full, 2.5 * R);            // three quarters of the excerpt is past the end
        expect(Number.isFinite(off.lag) && Number.isFinite(off.peak)).toBe(true);
        expect(Math.abs(off.lag)).toBeLessThan(0.05);
    });
});

describe('fitLine', () => {
    const on = (offset: number, slope: number, ts: number[]) => ts.map((t) => ({ t, lag: offset + slope * t }));
    const every5 = Array.from({ length: 12 }, (_, i) => 5 + 5 * i);

    it('finds a line through points that lie on one', () => {
        const line = fitLine(on(0.35, 300e-6, every5));
        expect(line.offset).toBeCloseTo(0.35, 9);
        expect(line.slope).toBeCloseTo(300e-6, 12);
        expect(line.residual).toBeCloseTo(0, 12);
    });

    it('is not moved by a quarter of the points being anywhere', () => {
        const points = on(-0.2, -1000e-6, every5);
        for (const i of [1, 6, 10]) points[i].lag += 0.4;
        const line = fitLine(points);
        expect(line.offset).toBeCloseTo(-0.2, 9);
        expect(line.slope).toBeCloseTo(-1000e-6, 12);
    });

    it('gives the points\' median distance from the line, not their furthest', () => {
        const lags = [-0.001, 0.001, -0.001, 0.001, -0.001, 0.001, -0.004, 0.004, 0, 0, 0];
        const line = fitLine(lags.map((lag, i) => ({ t: 5 * i, lag })), 0);
        expect(line.offset).toBe(0);
        expect(line.residual).toBeCloseTo(0.001, 12);
    });

    it('fits no drift to points less than five seconds apart, or where the drift is given', () => {
        expect(fitLine(on(0.1, 2000e-6, [10, 12, 14])).slope).toBe(0);
        expect(fitLine(on(0.1, 2000e-6, [10, 12, 15])).slope).toBeCloseTo(2000e-6, 12);
        const held = fitLine(on(0.1, 2000e-6, every5), 0);
        expect(held.slope).toBe(0);
        expect(held.offset).toBeCloseTo(0.1 + 2000e-6 * 32.5, 9);
        expect(fitLine([], 0.001)).toEqual({ offset: 0, slope: 0.001, residual: 0 });
        expect(fitLine([])).toEqual({ offset: 0, slope: 0, residual: 0 });
    });
});

describe('agreeing', () => {
    const on = (offset: number, slope: number, ts: number[]) => ts.map((t) => ({ t, lag: offset + slope * t }));

    it('keeps the points of the line most of them lie on, where a median would fall between two', () => {
        const first = on(0, 0, [5, 10, 15, 20]), second = on(-8, 0, [25, 30, 35]);
        expect(agreeing([...first, ...second], 0.005)).toEqual(first);
        expect(agreeing([...first.slice(0, 2), ...second], 0.005)).toEqual(second);
    });

    it('follows a drift, up to a fifth over the most that can be corrected', () => {
        const drifting = on(0.2, 4000e-6, [5, 10, 15, 20, 25]);
        expect(agreeing(drifting, 0.005).length).toBe(5);
        expect(agreeing(on(0.2, 7000e-6, [5, 10, 15, 20, 25]), 0.005).length).toBeLessThan(3);
        expect(agreeing(drifting, 0.005, 0).length).toBeLessThan(3);  // told there is no drift, it finds no such line
    });

    it('takes the line that fits tightly over a looser one through as many points', () => {
        const tight = on(0.1, 0, [5, 10, 15]), loose = [{ t: 20, lag: 0.5 }, { t: 25, lag: 0.504 }, { t: 30, lag: 0.496 }];
        expect(agreeing([...loose, ...tight], 0.005)).toEqual(tight);
    });

    it('counts a point by its weight where one is given, so two faint chance matches do not outvote two real ones', () => {
        // The chance point and the first real one lie on a line exactly; the two real ones are 2 ms apart, under 5 s apart.
        const real = [{ t: 20, lag: -7.001, peak: 0.9 }, { t: 24.8, lag: -6.999, peak: 0.9 }], chance = { t: 6.7, lag: -6.956, peak: 0.19 };
        expect(agreeing([chance, ...real], 0.005)).toEqual([chance, real[0]]);
        expect(agreeing([chance, ...real], 0.005, undefined, (p) => p.peak)).toEqual(real);
    });

    it('gives back fewer than two points as they are', () => {
        expect(agreeing([], 0.005)).toEqual([]);
        expect(agreeing([{ t: 1, lag: 2 }], 0.005)).toEqual([{ t: 1, lag: 2 }]);
    });
});

describe('median', () => {
    it('is the middle value, or the mean of the two middle ones, and 0 for none', () => {
        const values = [5, 1, 4];
        expect(median(values)).toBe(4);
        expect(values).toEqual([5, 1, 4]);
        expect(median([4, 1, 3, 2])).toBe(2.5);
        expect(median([-10, 2, 100])).toBe(2);                         // by value, not as text
        expect(median([])).toBe(0);
    });
});

describe('adviceFor', () => {
    const with_ = (status: AlignmentCheck['status'], confidence: number) => ({ status, confidence }) as AlignmentCheck;

    it('applies from 0.8, suggests from 0.5 and never applies under that', () => {
        for (const status of ['offset', 'drift'] as const) {
            expect(adviceFor(with_(status, 1))).toBe('apply');
            expect(adviceFor(with_(status, 0.8))).toBe('apply');
            expect(adviceFor(with_(status, 0.7999))).toBe('suggest');
            expect(adviceFor(with_(status, 0.5))).toBe('suggest');
            expect(adviceFor(with_(status, 0.4999))).toBe('never');
            expect(adviceFor(with_(status, 0))).toBe('never');
        }
    });

    it('has nothing to apply to tracks that are lined up, and never applies a partial or an incompatible result', () => {
        expect(adviceFor(with_('aligned', 1))).toBe('none');
        expect(adviceFor(with_('aligned', 0))).toBe('none');
        expect(adviceFor(with_('partial', 1))).toBe('never');
        expect(adviceFor(with_('incompatible', 1))).toBe('never');
    });
});

describe('acceptance row 1b.6, on the generated songs', () => {
    const truth = variants();
    const full30 = fixture('song30-full-44k');

    it('reads the songs the generator made', () => {
        expect(truth).toEqual({ driftPpm: 300, lateSec: 0.35, missing: { from: 12, seconds: 8 } });
        const made = render(6, 44100, (t) => fullAt(SONG30, t)).channels[0], file = full30.channels[0];   // the first six seconds: every part of the song has begun
        expect(file.length).toBe(30 * 44100);
        let worst = 0;
        for (let i = 0; i < made.length; i++) worst = Math.max(worst, Math.abs(made[i] - file[i]));
        expect(worst).toBeLessThan(1 / 32767);
    });

    it('finds nothing to apply where the two are lined up', () => {
        for (const [full, backing] of [[full30, fixture('song30-backing-44k')], [fixture('song8-full-44k'), fixture('song8-backing-44k')]]) {
            const check = checkAlignment(full, backing);
            expect(check.status).toBe('aligned');
            expect(adviceFor(check)).toBe('none');
            expect(Math.abs(check.offsetSec)).toBeLessThan(0.0001);
            expect(Math.abs(check.driftPpm)).toBeLessThan(0.5);
            expect(check.residualSec).toBeLessThan(0.0001);
            expect(Math.abs(check.levelDb)).toBeLessThan(0.05);
            expect(check.confidence).toBeGreaterThan(0.95);
            expect(check.accounted).toBeGreaterThan(0.95);
            expect(check.ranges).toEqual([]);
        }
    });

    it('measures a backing track 350 ms late to within a millisecond', () => {
        const check = checkAlignment(full30, fixture('song30-backing-late350-44k'));
        expect(check.status).toBe('offset');
        expect(Math.abs(check.offsetSec - truth.lateSec)).toBeLessThan(0.001);     // the row
        expect(Math.abs(check.offsetSec - truth.lateSec)).toBeLessThan(0.00005);   // and what it does
        expect(Math.abs(check.driftPpm)).toBeLessThanOrEqual(ALIGNED_DRIFT_PPM);
        expect(adviceFor(check)).toBe('apply');
        expect([check.fullSec, check.backingSec]).toEqual([30, 30]);
    });

    it('measures 300 ppm of drift to within 20 ppm on the 30 s song', () => {
        const check = checkAlignment(full30, fixture('song30-backing-drift300-44k'));
        expect(check.status).toBe('drift');
        expect(Math.abs(check.driftPpm - truth.driftPpm)).toBeLessThan(20);
        expect(Math.abs(check.driftPpm - truth.driftPpm)).toBeLessThan(2);
        expect(Math.abs(check.offsetSec)).toBeLessThan(0.0005);
        expect(adviceFor(check)).toBe('apply');
    });

    it('measures it to within 5 ppm on the 180 s song', () => {
        const check = checkAlignment(fixture('song180-full-44k'), fixture('song180-backing-drift300-44k'));
        expect(check.status).toBe('drift');
        expect(Math.abs(check.driftPpm - truth.driftPpm)).toBeLessThan(5);
        expect(Math.abs(check.driftPpm - truth.driftPpm)).toBeLessThan(0.5);
        expect(Math.abs(check.offsetSec)).toBeLessThan(0.0005);
        expect(check.windows.length).toBe(35);                         // a window every 5 s
        expect(check.share).toBe(1);
        expect(adviceFor(check)).toBe('apply');
    });

    it('follows 2,000 ppm through a minute and a half of like bars, where the strongest rough lag is verses out', () => {
        // The drift smears every lag the envelopes agree at, and in this song a verse along looks like in place. Along
        // the strongest one the clicks and chords line up while the backing track accounts for little of the song.
        const song: Song = { seconds: 90, bpm: 120, intro: 4, every: 2.8, words: 30, chords: 0 };
        const check = checkAlignment(render(90, R, (t) => fullAt(song, t)), render(90, R, (t) => backingAt(song, t / 1.002)));
        expect(check.status).toBe('drift');
        expect(Math.abs(check.driftPpm - 2000)).toBeLessThan(1);
        expect(Math.abs(check.offsetSec)).toBeLessThan(0.0005);
    });

    it('sees no drift between a 48 kHz full track and a 44.1 kHz backing track', () => {
        const check = checkAlignment(fixture('song30-full-48k'), fixture('song30-backing-44k'));
        expect(Math.abs(check.driftPpm)).toBeLessThanOrEqual(5);
        expect(check.status).toBe('aligned');
        expect(Math.abs(check.offsetSec)).toBeLessThan(0.0001);
        const other = checkAlignment(full30, fixture('song30-backing-48k'));
        expect(Math.abs(other.driftPpm)).toBeLessThanOrEqual(5);
        expect(other.status).toBe('aligned');
    });

    it('calls a different song incompatible, and applies nothing', () => {
        const check = checkAlignment(full30, fixture('other30-backing-44k'));
        expect(check.status).toBe('incompatible');
        expect(check.reason).toBe('weak');
        expect(check.medianPeak).toBeLessThan(INCOMPATIBLE_PEAK);
        expect(check.confidence).toBe(0);
        expect(check.ranges).toEqual([]);
        expect(adviceFor(check)).toBe('never');
    });

    it('reports a missing section as partial, with its range to within a second', () => {
        const check = checkAlignment(full30, fixture('song30-backing-missing8-44k'));
        expect(check.status).toBe('partial');
        expect(adviceFor(check)).toBe('never');
        expect(check.ranges.length).toBe(1);
        const [range] = check.ranges;
        expect(range.kind).toBe('missing');
        expect(Math.abs(range.fromSec - truth.missing.from)).toBeLessThan(1);
        expect(Math.abs(range.toSec - (truth.missing.from + truth.missing.seconds))).toBeLessThan(1);
        expect(Math.abs(range.fromSec - truth.missing.from)).toBeLessThanOrEqual(0.1);
        expect(Math.abs(range.toSec - (truth.missing.from + truth.missing.seconds))).toBeLessThanOrEqual(0.1);
        expect(range.backingFromSec).toBeCloseTo(range.backingToSec, 9);
        expect(Math.abs(range.backingFromSec - truth.missing.from)).toBeLessThanOrEqual(0.1);
        expect(Math.abs(check.offsetSec)).toBeLessThan(0.0005);        // the part before the cut is in place
        expect(Math.abs(check.levelDb)).toBeLessThan(0.1);
        expect(check.windows.some((w) => w.state === 'elsewhere')).toBe(true);
    });
});
