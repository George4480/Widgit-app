// The shared WAV writer and the synthesised sounds (src/audio/).

import { describe, expect, it } from 'vitest';
import { bell, clap, click, mixHits, peakOf, SAMPLE_RATE, seededRandom, type Hit, type Voice } from '../../src/audio/synth';
import { encodeWav, WAV_HEADER_BYTES } from '../../src/audio/wav.mjs';
import { loudestFrequency } from './fft';

/**
 * The writer the fixture generator used before there was a shared one (Node Buffers, a
 * header and the samples), kept here as the reference: the shared writer has to give the
 * same bytes, or every fixture song would change.
 */
function referenceWav(levels: ArrayLike<number>, rate: number): Buffer {
    const data = Buffer.alloc(levels.length * 2);
    for (let i = 0; i < levels.length; i++) {
        const s = Math.max(-1, Math.min(1, levels[i]));
        data.writeInt16LE(Math.round(s * 32767), i * 2);
    }
    const head = Buffer.alloc(44);
    head.write('RIFF', 0, 'latin1');
    head.writeUInt32LE(36 + data.length, 4);
    head.write('WAVE', 8, 'latin1');
    head.write('fmt ', 12, 'latin1');
    head.writeUInt32LE(16, 16);
    head.writeUInt16LE(1, 20);
    head.writeUInt16LE(1, 22);
    head.writeUInt32LE(rate, 24);
    head.writeUInt32LE(rate * 2, 28);
    head.writeUInt16LE(2, 32);
    head.writeUInt16LE(16, 34);
    head.write('data', 36, 'latin1');
    head.writeUInt32LE(data.length, 40);
    return Buffer.concat([head, data]);
}

const samplesOf = (voice: Voice, from: number, to: number, rate = SAMPLE_RATE): number[] => {
    const out: number[] = [];
    for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) out.push(voice.at(i / rate));
    return out;
};
const rms = (xs: number[]): number => Math.sqrt(xs.reduce((a, x) => a + x * x, 0) / Math.max(1, xs.length));
const crossings = (xs: number[]): number => xs.reduce((n, x, i) => (i > 0 && (x < 0) !== (xs[i - 1] < 0) ? n + 1 : n), 0);

describe('encodeWav', () => {
    it('writes the same bytes the fixture generator wrote before the writer was shared', () => {
        const random = seededRandom(7);
        const levels = Array.from({ length: 4000 }, () => (random() - 0.5) * 3);   // well past -1 and 1 on purpose
        for (const rate of [44100, 48000, 8000]) {
            expect(Buffer.from(encodeWav(levels, rate))).toEqual(referenceWav(levels, rate));
        }
        expect(Buffer.from(encodeWav([], 44100))).toEqual(referenceWav([], 44100));
    });

    it('writes a header that says what the file is', () => {
        const bytes = encodeWav(new Float64Array(441), 44100);
        const view = new DataView(bytes.buffer);
        const text = (at: number, n: number) => String.fromCharCode(...bytes.subarray(at, at + n));
        expect(bytes.length).toBe(WAV_HEADER_BYTES + 441 * 2);
        expect(text(0, 4)).toBe('RIFF');
        expect(view.getUint32(4, true)).toBe(bytes.length - 8);
        expect(text(8, 4)).toBe('WAVE');
        expect(text(12, 4)).toBe('fmt ');
        expect(view.getUint16(20, true)).toBe(1);          // PCM
        expect(view.getUint16(22, true)).toBe(1);          // mono
        expect(view.getUint32(24, true)).toBe(44100);
        expect(view.getUint32(28, true)).toBe(88200);
        expect(view.getUint16(34, true)).toBe(16);
        expect(text(36, 4)).toBe('data');
        expect(view.getUint32(40, true)).toBe(441 * 2);
    });

    it('clamps what is past full scale and rounds the rest to the nearest step', () => {
        const bytes = encodeWav([2, -2, 1, -1, 0, 0.5, -0.5], 44100);
        const view = new DataView(bytes.buffer);
        const at = (i: number) => view.getInt16(WAV_HEADER_BYTES + i * 2, true);
        expect([0, 1, 2, 3, 4].map(at)).toEqual([32767, -32767, 32767, -32767, 0]);
        expect(at(5)).toBe(Math.round(0.5 * 32767));
        expect(at(6)).toBe(Math.round(-0.5 * 32767));
    });
});

describe('seededRandom', () => {
    it('gives the same run for the same seed, a different run for another, and stays inside 0 to 1', () => {
        const run = (seed: number) => { const r = seededRandom(seed); return Array.from({ length: 50 }, () => r()); };
        expect(run(3)).toEqual(run(3));
        expect(run(3)).not.toEqual(run(4));
        for (const x of run(3)) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
    });
});

describe.each([
    ['click', click(false)],
    ['accented click', click(true)],
    ['clap 1', clap(1)],
    ['clap 2', clap(2)],
    ['clap 3', clap(3)],
    ['clap 4', clap(4)],
])('the %s', (_name, voice) => {
    it('is silent before its onset and from its length on', () => {
        expect(voice.at(-1e-9)).toBe(0);
        expect(voice.at(-0.5)).toBe(0);
        expect(voice.at(voice.length)).toBe(0);
        expect(voice.at(voice.length + 1)).toBe(0);
    });

    it('stays between -1 and 1, is never NaN, and is loud enough to hear', () => {
        const xs = samplesOf(voice, -0.01, voice.length + 0.01);
        expect(xs.every((x) => Number.isFinite(x) && x >= -1 && x <= 1)).toBe(true);
        expect(peakOf(xs)).toBeGreaterThan(0.5);
        expect(peakOf(xs)).toBeLessThanOrEqual(1);
    });

    it('dies away: the last quarter is much quieter than the first', () => {
        const q = voice.length / 4;
        expect(rms(samplesOf(voice, 3 * q, 4 * q))).toBeLessThan(rms(samplesOf(voice, 0, q)) / 20);
    });

    it('reads the same at 44.1 kHz and between samples, with no jumps', () => {
        // Half-sample steps never differ from their neighbours by more than a quarter of the full swing (the whole range is 2): it is a signal, not a lookup of unrelated values.
        const fine = samplesOf(voice, 0, voice.length, SAMPLE_RATE * 2);
        let biggest = 0;
        for (let i = 1; i < fine.length; i++) biggest = Math.max(biggest, Math.abs(fine[i] - fine[i - 1]));
        expect(biggest).toBeLessThan(0.5);
    });
});

describe('the sounds themselves', () => {
    it('make the same samples every time', () => {
        for (const [a, b] of [[click(false), click(false)], [click(true), click(true)], [clap(5), clap(5)]]) {
            expect(samplesOf(a, 0, a.length)).toEqual(samplesOf(b, 0, b.length));
        }
    });

    it('differ between claps by seed, and the accented click is higher than the plain one', () => {
        expect(samplesOf(clap(1), 0, 0.05)).not.toEqual(samplesOf(clap(2), 0, 0.05));
        expect(crossings(samplesOf(click(true), 0, 0.01))).toBeGreaterThan(crossings(samplesOf(click(false), 0, 0.01)));
    });

    it('a clap starts louder in its first bursts than in its body', () => {
        const c = clap(1);
        expect(peakOf(samplesOf(c, 0, 0.024))).toBeGreaterThan(peakOf(samplesOf(c, 0.08, 0.16)));
    });
});

describe('mixHits', () => {
    const firstSound = (xs: ArrayLike<number>) => { for (let i = 0; i < xs.length; i++) if (xs[i] !== 0) return i; return -1; };

    it('starts each sound on the sample nearest its time, never more than half a sample away', () => {
        for (const rate of [44100, 48000]) {
            for (const at of [0, 0.5, 1 / 3, 0.123456, 2.857142857, 4.5]) {
                const out = mixHits([{ at, voice: clap(1), gain: 1 }], 6, rate);
                const first = Math.round(at * rate);
                expect(firstSound(out)).toBe(first);
                expect(Math.abs(first / rate - at)).toBeLessThanOrEqual(0.5 / rate + 1e-12);
                expect(out.slice(0, first).every((x) => x === 0)).toBe(true);
            }
        }
    });

    it('adds sounds that overlap, and scales a sound by its gain', () => {
        const a: Hit = { at: 0.1, voice: clap(1), gain: 0.5 };
        const b: Hit = { at: 0.12, voice: click(false), gain: 0.25 };
        const both = mixHits([a, b], 0.5);
        const alone = mixHits([a], 0.5);
        const other = mixHits([b], 0.5);
        for (let i = 0; i < both.length; i++) expect(both[i]).toBeCloseTo(alone[i] + other[i], 12);
        const full = mixHits([{ ...a, gain: 1 }], 0.5);
        for (let i = 0; i < full.length; i++) expect(alone[i]).toBeCloseTo(full[i] * 0.5, 12);
    });

    it('is as long as asked, ignores what starts after the end, and keeps the end of a sound that starts before the start', () => {
        expect(mixHits([], 2.5).length).toBe(Math.round(2.5 * SAMPLE_RATE));
        expect(mixHits([{ at: 9, voice: click(true), gain: 1 }], 1).every((x) => x === 0)).toBe(true);
        const early = mixHits([{ at: -0.02, voice: click(true), gain: 1 }], 0.2);
        expect(early[0]).toBeCloseTo(click(true).at(0.02), 12);
        expect(peakOf(early)).toBeGreaterThan(0);
    });

    it('is the same on every run', () => {
        const hits: Hit[] = [{ at: 0.3, voice: clap(2), gain: 0.4 }, { at: 0.31, voice: click(true), gain: 0.3 }];
        expect(mixHits(hits, 1)).toEqual(mixHits(hits, 1));
    });
});

describe('bell', () => {
    const at = (voice: Voice, seconds: number) => mixHits([{ at: 0, voice, gain: 1 }], seconds);

    it('rings at its own pitch: the loudest frequency is within 0.5% (here 0.05%) of what was asked, across two octaves', () => {
        for (const hz of [130.81, 196, 261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25, 783.99]) {
            const samples = at(bell(hz), 1.2);
            expect(Math.abs(loudestFrequency(samples, SAMPLE_RATE) / hz - 1), `${hz} Hz`).toBeLessThan(0.0005);
        }
    });
    it('never passes 1, is silent before its onset and from its length on, and starts and ends without a step', () => {
        const v = bell(261.63);
        expect(v.at(-0.001)).toBe(0);
        expect(v.at(v.length)).toBe(0);
        expect(Math.abs(v.at(0))).toBe(0);
        expect(Math.abs(v.at(v.length - 1e-6))).toBeLessThan(1e-3);
        expect(peakOf(at(v, 1.6))).toBeLessThanOrEqual(1);
        expect(peakOf(at(v, 1.6))).toBeGreaterThan(0.5);
    });
    it('is the same samples every time, and a different pitch is different samples', () => {
        const a = at(bell(261.63), 0.5), b = at(bell(261.63), 0.5), c = at(bell(293.66), 0.5);
        expect(Array.from(a)).toEqual(Array.from(b));
        expect(Array.from(a)).not.toEqual(Array.from(c));
    });
    it('dies away: the ring is far quieter a second after the strike than at the start', () => {
        const s = at(bell(261.63), 1.4);
        const early = peakOf(s.subarray(0, 4410)), late = peakOf(s.subarray(SAMPLE_RATE, SAMPLE_RATE + 4410));
        expect(late).toBeLessThan(early * 0.2);
    });
});
