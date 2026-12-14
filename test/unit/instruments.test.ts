// The percussion choice (src/teach/instruments.ts and the four new voices in src/audio/synth.ts).
import { describe, expect, it } from 'vitest';
import { claves, drum, SAMPLE_RATE, shaker, woodblock, type Voice } from '../../src/audio/synth';
import { DEFAULT_INSTRUMENT, INSTRUMENTS, instrumentFor } from '../../src/teach/instruments';
import { loudestFrequency } from './fft';

const render = (v: Voice, seconds = v.length) => Float64Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, i) => v.at(i / SAMPLE_RATE));
const peak = (s: ArrayLike<number>) => Math.max(...Array.from(s as ArrayLike<number>, Math.abs));

describe.each(INSTRUMENTS.flatMap((i) => i.voices().map((v, n) => [`${i.id}#${n}`, v] as const)))('%s', (_name, voice) => {
    it('is silent before its onset and from its length on, and never passes 1', () => {
        expect(voice.at(-0.001)).toBe(0);
        expect(voice.at(voice.length)).toBe(0);
        expect(voice.at(voice.length + 1)).toBe(0);
        const samples = render(voice);
        expect(peak(samples)).toBeLessThanOrEqual(1 + 1e-9);
        expect(peak(samples), 'it makes a sound').toBeGreaterThan(0.4);
        for (const x of samples) expect(Number.isFinite(x)).toBe(true);
    });
    it('gives the same samples every time', () => {
        expect(Array.from(render(voice))).toEqual(Array.from(render(voice)));
    });
});

describe('the voices', () => {
    it('the wood block rings near 880 Hz, the claves near 2.4 kHz, the drum is low', () => {
        expect(loudestFrequency(render(woodblock()), SAMPLE_RATE, 200, 5000)).toBeGreaterThan(840);
        expect(loudestFrequency(render(woodblock()), SAMPLE_RATE, 200, 5000)).toBeLessThan(920);
        expect(Math.abs(loudestFrequency(render(claves()), SAMPLE_RATE, 200, 5000) - 2400)).toBeLessThan(60);
        expect(loudestFrequency(render(drum()), SAMPLE_RATE, 30, 5000)).toBeLessThan(220);
    });
    it('the shaker is noise: bright, and different seeds give different bursts', () => {
        const a = render(shaker(1)), b = render(shaker(2));
        let crossings = 0;
        for (let i = 1; i < a.length; i++) if ((a[i] >= 0) !== (a[i - 1] >= 0)) crossings++;
        expect(crossings / (a.length / SAMPLE_RATE) / 2, 'zero crossings per second halved, a rough pitch').toBeGreaterThan(3000);
        expect(Array.from(a)).not.toEqual(Array.from(b));
    });
});

describe('the choice', () => {
    it('there are five, with unique ids and names, and the default is one of them', () => {
        expect(INSTRUMENTS).toHaveLength(5);
        expect(new Set(INSTRUMENTS.map((i) => i.id)).size).toBe(5);
        expect(new Set(INSTRUMENTS.map((i) => i.name)).size).toBe(5);
        expect(instrumentFor(DEFAULT_INSTRUMENT)).toBeDefined();
    });
    it('no two instruments sound alike, and an unknown or inherited name finds none', () => {
        const first = INSTRUMENTS.map((i) => render(i.voices()[0], 0.3));
        for (let a = 0; a < first.length; a++) for (let b = a + 1; b < first.length; b++) {
            let diff = 0;
            for (let i = 0; i < first[a].length; i++) diff += Math.abs(first[a][i] - first[b][i]);
            expect(diff, `${INSTRUMENTS[a].id} against ${INSTRUMENTS[b].id}`).toBeGreaterThan(5);
        }
        expect(instrumentFor('triangle')).toBeUndefined();
        expect(instrumentFor('__proto__')).toBeUndefined();
    });
});
