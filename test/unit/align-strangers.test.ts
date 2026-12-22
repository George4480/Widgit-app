// Track alignment (src/audio/align.ts) on recordings that are not a pair, or are too poor to tell: the
// engine has to say so, and never be sure of a lag that is not there. Real pairs are in align-pairs.test.ts.

import { describe, expect, it } from 'vitest';
import { adviceFor, ANALYSIS_RATE, checkAlignment, type AlignmentCheck, type Pcm } from '../../src/audio/align';
import { backingAt, fullAt, render, seeded, SONG30, wandering, withHiss, type Song } from './align-songs';

const R = ANALYSIS_RATE;

describe('two recordings that are not a pair', () => {
    // Eight full tracks and ten backing tracks, 8 s each: four pieces that never repeat, and four songs with a
    // click on every beat, two at each of two speeds with different chords and words. Backing track i belongs
    // with full track i; the last two are pieces 0 and 1 played at another speed.
    const SECONDS = 8;
    const pieces = [0, 1, 2, 3].map((i) => wandering(100 + i, SECONDS));
    const songs: Song[] = [[120, 0, 0.5, 0.9], [120, 1, 0.8, 1.1], [100, 0, 0.6, 1.2], [100, 1, 1.0, 0.8]].map(([bpm, chords, intro, every]) => ({ seconds: SECONDS, bpm, chords: chords as 0 | 1, intro, every, words: 6 }));
    const fulls = [...pieces.map((p) => render(SECONDS, R, p.full)), ...songs.map((s) => render(SECONDS, R, (t) => fullAt(s, t)))];
    const backings = [
        ...pieces.map((p) => render(SECONDS, R, p.band)), ...songs.map((s) => render(SECONDS, R, (t) => backingAt(s, t))),
        render(SECONDS, R, (t) => pieces[0].band(t * 1.05)), render(SECONDS, R, (t) => pieces[1].band(t * 0.93)),
    ];

    // Acceptance row 1b.6: 50 of 50 seeded mismatched pairs score a confidence under 0.5.
    it('gives every one of 50 seeded mismatched pairs a confidence under 0.5, and applies nothing', () => {
        const next = seeded(2026), seen = new Set<number>(), confident: string[] = [];
        let highest = 0;
        while (seen.size < 50) {
            const i = Math.floor(next() * fulls.length), j = Math.floor(next() * backings.length);
            if (i === j || seen.has(i * 100 + j)) continue;
            seen.add(i * 100 + j);
            const found = checkAlignment(fulls[i], backings[j]);
            highest = Math.max(highest, found.confidence);
            if (!(found.confidence < 0.5) || adviceFor(found) === 'apply' || adviceFor(found) === 'suggest') confident.push(`full ${i} with backing ${j}: ${found.status}, ${found.confidence.toFixed(2)}`);
        }
        expect(confident).toEqual([]);
        expect(highest).toBeLessThan(0.35);
    });

    it('does know each of those full tracks\' own backing track', () => {
        for (let i = 0; i < fulls.length; i++) {
            const found = checkAlignment(fulls[i], backings[i]);
            expect(found.status, `pair ${i}`).toBe('aligned');
            expect(found.confidence, `pair ${i}`).toBeGreaterThan(0.8);
        }
    });

    it('is not confident of two songs that share only their clicks', () => {
        // The clicks line up to the sample, so the lag is real; the notes under them are different notes.
        const one: Song = { ...SONG30, seconds: 16, words: 12 }, other: Song = { ...one, chords: 1 };
        const found = checkAlignment(render(16, R, (t) => fullAt(one, t)), render(16, R, (t) => backingAt(other, t - 0.2)));
        expect(found.accounted).toBeLessThan(0.4);
        expect(found.confidence).toBeLessThan(0.5);
        expect(adviceFor(found)).toBe('never');
    });
});

describe('a recording with hiss of its own on each track', () => {
    const music = wandering(46, 13);
    const full = render(13, R, music.full), backing = render(13, R, (t) => music.band(t - 0.123));
    const hissy = (level: number): AlignmentCheck => checkAlignment(withHiss(full, 1, level), withHiss(backing, 2, level));

    it('is still measured, and still applied, with hiss a thousandth of full level', () => {
        const found = hissy(0.001);
        expect(Math.abs(found.offsetSec - 0.123)).toBeLessThan(0.0001);
        expect(found.status).toBe('offset');
        expect(adviceFor(found)).toBe('apply');
    });

    it('is less sure the louder the hiss, and is never sure of a wrong lag', () => {
        let before = checkAlignment(full, backing).confidence;
        expect(before).toBeGreaterThan(0.95);
        for (const level of [0.004, 0.012, 0.04]) {
            const found = hissy(level);
            expect(found.confidence, `hiss ${level}`).toBeLessThanOrEqual(before);
            if (adviceFor(found) === 'apply' || adviceFor(found) === 'suggest') expect(Math.abs(found.offsetSec - 0.123), `hiss ${level}`).toBeLessThan(0.001);
            before = found.confidence;
        }
        expect(before).toBeLessThan(0.5);
    });
});

describe('too little to go on', () => {
    const music = wandering(48, 10);

    it('is said, and nothing is measured', () => {
        const short = checkAlignment(render(2.9, R, music.full), render(2.9, R, music.band));
        expect([short.status, short.reason]).toEqual(['incompatible', 'short']);
        const silent = checkAlignment(render(10, R, music.full), { sampleRate: R, channels: [new Float32Array(10 * R)] });
        expect([silent.status, silent.reason]).toEqual(['incompatible', 'silent']);
        const empty = checkAlignment({ sampleRate: 44100, channels: [] } as Pcm, render(10, R, music.band));
        expect([empty.status, empty.reason]).toEqual(['incompatible', 'silent']);
        for (const none of [short, silent, empty]) {
            expect(adviceFor(none)).toBe('never');
            expect([none.offsetSec, none.driftPpm, none.confidence, none.windows.length, none.ranges.length]).toEqual([0, 0, 0, 0, 0]);
        }
        expect([silent.fullSec, silent.backingSec, empty.fullSec]).toEqual([10, 10, 0]);
    });

    it('is not four seconds of song: that is enough', () => {
        const found = checkAlignment(render(4, R, music.full), render(4, R, music.band));
        expect(found.status).toBe('aligned');
        expect(found.windows.length).toBe(1);
    });
});
