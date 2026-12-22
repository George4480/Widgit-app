// Track alignment (src/audio/align.ts) on pairs made here: every delay, speed and level is known exactly,
// because each track is a function of time. The parts and the generated songs are in align.test.ts;
// recordings that are not a pair are in align-strangers.test.ts.

import { describe, expect, it } from 'vitest';
import { adviceFor, ALIGNED_DRIFT_PPM, ANALYSIS_RATE, checkAlignment, CORRECTABLE_DRIFT_PPM, type AlignmentCheck, type Pcm } from '../../src/audio/align';
import { backingAt, fullAt, render, SONG30, wandering, type Song } from './align-songs';

const R = ANALYSIS_RATE;

const fulls = new Map<string, Pcm>();
/**
 * A full track of seeded music, and its band alone as the backing track: `late` seconds late, `slow` parts
 * per million slow, at `level` times its level. `lead` seconds of silence come before and after the music
 * in both, so a backing track moved either way still holds all of it.
 */
function pair(seed: number, seconds: number, { late = 0, slow = 0, level = 1, lead = 0 } = {}): [Pcm, Pcm] {
    const music = wandering(seed, seconds), total = seconds + 2 * lead, key = `${seed} ${seconds} ${lead}`;
    if (!fulls.has(key)) fulls.set(key, render(total, R, (t) => music.full(t - lead)));
    return [fulls.get(key)!, render(total, R, (t) => level * music.band((t - late) / (1 + slow / 1e6) - lead))];
}
const check = (tracks: [Pcm, Pcm]): AlignmentCheck => checkAlignment(tracks[0], tracks[1]);

describe('an offset', () => {
    // Acceptance row 1b.6: the error is 1 ms at most for any offset up to 3 s either way.
    it.each([-3, -0.35, -0.0105, 0.0026, 1.777, 3])('of %f s is measured to within a millisecond', (late) => {
        const found = check(pair(40, 13, { late, lead: 3.2 }));
        expect(found.status).toBe('offset');
        expect(Math.abs(found.offsetSec - late)).toBeLessThan(0.001);        // the row
        expect(Math.abs(found.offsetSec - late)).toBeLessThan(0.00003);      // and what it does
        expect(Math.abs(found.driftPpm)).toBeLessThanOrEqual(ALIGNED_DRIFT_PPM);
        expect(found.ranges).toEqual([]);
        expect(adviceFor(found)).toBe('apply');
    });

    it('is measured in a song whose bars are all alike, where a beat, a bar or a verse along looks the same', () => {
        const song: Song = { ...SONG30, seconds: 24, words: 20 };
        const found = checkAlignment(render(30, R, (t) => fullAt(song, t - 3)), render(30, R, (t) => backingAt(song, t - 3 + 2.5)));
        expect(found.status).toBe('offset');
        expect(Math.abs(found.offsetSec + 2.5)).toBeLessThan(0.0001);
        expect(adviceFor(found)).toBe('apply');
    });

    it('that leaves two seconds of the song with no backing under it is partial, though it is measured as well', () => {
        const found = check(pair(40, 13, { late: -3 }));               // no lead: the backing track lacks the song's first 3 s
        expect(found.status).toBe('partial');
        expect(Math.abs(found.offsetSec + 3)).toBeLessThan(0.0001);
        expect(found.ranges.map((r) => r.kind)).toEqual(['unmatched']);
        expect(found.ranges[0].toSec).toBeCloseTo(3, 1);
        expect(adviceFor(found)).toBe('never');
    });
});

describe('nothing is applied without cause', () => {
    // Acceptance row 1b.8: within 2 ms, 20 ppm and a 2 ms residual the tracks are lined up, and nothing is offered.
    it.each([[0.0015, 12], [-0.0015, -12]])('%f s late and %f ppm slow is lined up', (late, slow) => {
        const found = check(pair(41, 30, { late, slow }));
        expect(found.status).toBe('aligned');
        expect(adviceFor(found)).toBe('none');
        expect(Math.abs(found.offsetSec - late)).toBeLessThan(0.0002);
        expect(Math.abs(found.driftPpm - slow)).toBeLessThan(3);
        expect(found.ranges).toEqual([]);
    });

    it.each([[-0.0025, 0, 'offset'], [0, 35, 'drift']] as const)('%f s late and %f ppm slow is not: it is %s', (late, slow, status) => {
        const found = check(pair(41, 30, { late, slow }));
        expect(found.status).toBe(status);
        expect(adviceFor(found)).toBe('apply');
    });
});

describe('the level', () => {
    // To about half a decibel: over a few seconds a voice is a little like the band under it by chance, either way.
    it.each([[0.5, 6.0206], [2, -6.0206]])('of a backing track at %f times its level is %f dB', (level, db) => {
        const found = check(pair(42, 13, { late: 0.1, level }));
        expect(Math.abs(found.levelDb - db)).toBeLessThan(0.5);
        expect(Math.abs(found.offsetSec - 0.1)).toBeLessThan(0.00003);       // and the lag is found whatever the level
        expect(found.confidence).toBeGreaterThan(0.95);
    });
});

describe('a drift', () => {
    // Acceptance row 1b.6 asks 20 ppm of a 30 s song.
    it.each([1000, -4000, 4800])('of %f ppm is measured, with the offset it started from', (slow) => {
        const found = check(pair(43, 30, { late: 0.25, slow }));
        expect(found.status).toBe('drift');
        expect(Math.abs(found.driftPpm - slow)).toBeLessThan(20);            // the row
        expect(Math.abs(found.driftPpm - slow)).toBeLessThan(1);             // and what it does
        expect(Math.abs(found.offsetSec - 0.25)).toBeLessThan(0.0001);
        expect(found.residualSec).toBeLessThan(0.0005);
        expect(adviceFor(found)).toBe('apply');
    });

    it('past half a percent is not corrected', () => {
        const over = check(pair(43, 30, { slow: 5500 }));
        expect([over.status, over.reason]).toEqual(['incompatible', 'speed']);
        expect(over.driftPpm).toBeGreaterThan(CORRECTABLE_DRIFT_PPM);
        expect(adviceFor(over)).toBe('never');
        const far = check(pair(43, 30, { slow: -9000 }));
        expect(far.status).toBe('incompatible');
        expect(adviceFor(far)).toBe('never');
    });

    it.each([[60, -4800], [30, 3000]])('is followed through a %i s song whose bars are all alike, at %i ppm', (seconds, slow) => {
        // Every beat of this song looks like the next, and over a minute the lag moves by more than half a beat.
        const song: Song = { ...SONG30, seconds, words: seconds - 4 };
        const found = checkAlignment(render(seconds, R, (t) => fullAt(song, t)), render(seconds, R, (t) => backingAt(song, (t - 0.4) / (1 + slow / 1e6))));
        expect(found.status).toBe('drift');
        expect(Math.abs(found.driftPpm - slow)).toBeLessThan(2);
        expect(Math.abs(found.offsetSec - 0.4)).toBeLessThan(0.0005);
    });
});

describe('a backing track that is not the whole song', () => {
    const music = wandering(45, 40);
    const full = render(30, R, music.full);

    it('with a section missing is partial, and the section is found to within a second', () => {
        const found = checkAlignment(full, render(24, R, (t) => music.band(t < 16 ? t : t + 6)));
        expect(found.status).toBe('partial');
        expect(adviceFor(found)).toBe('never');
        expect(found.ranges.map((r) => r.kind)).toEqual(['missing']);
        const [range] = found.ranges;
        expect(Math.abs(range.fromSec - 16)).toBeLessThan(1);                // the row
        expect(Math.abs(range.toSec - 22)).toBeLessThan(1);
        expect(Math.abs(range.fromSec - 16)).toBeLessThanOrEqual(0.3);       // and what it does
        expect(Math.abs(range.toSec - range.fromSec - 6)).toBeLessThan(0.11);
        expect(Math.abs(range.backingFromSec - range.fromSec)).toBeLessThan(0.01);
        expect(range.backingToSec).toBe(range.backingFromSec);
        expect(Math.abs(found.offsetSec)).toBeLessThan(0.0005);        // the longer part, before the cut, is in place
        const states = found.windows.map((w) => w.state);
        expect(states.indexOf('elsewhere')).toBeGreaterThan(states.lastIndexOf('ok'));
        for (const w of found.windows) if (w.state === 'elsewhere') expect(Math.abs(w.lagSec + 6)).toBeLessThan(0.001);
    });

    it('is read the same where the part after the cut is the longer one', () => {
        // 8 to 14 s is missing: the 16 s after the cut line up 6 s early, and the 8 s before it are the part found second.
        const found = checkAlignment(full, render(24, R, (t) => music.band(t < 8 ? t : t + 6)));
        expect(found.status).toBe('partial');
        expect(found.ranges.map((r) => r.kind)).toEqual(['missing']);
        expect(Math.abs(found.ranges[0].fromSec - 8)).toBeLessThanOrEqual(0.3);
        expect(Math.abs(found.ranges[0].toSec - 14)).toBeLessThanOrEqual(0.3);
        expect(Math.abs(found.offsetSec + 6)).toBeLessThan(0.0005);
        const states = found.windows.map((w) => w.state);
        expect(states.indexOf('elsewhere')).toBe(0);
        expect(states.lastIndexOf('elsewhere')).toBeLessThan(states.indexOf('ok'));
        expect(Math.abs(found.levelDb)).toBeLessThan(0.5);
    });

    it('with a section the song lacks is partial, and the section is found in the backing track', () => {
        const other = wandering(46, 6);
        const found = checkAlignment(full, render(36, R, (t) => (t < 15 ? music.band(t) : t < 21 ? other.band(t - 15) : music.band(t - 6))));
        expect(found.status).toBe('partial');
        expect(adviceFor(found)).toBe('never');
        expect(found.ranges.map((r) => r.kind)).toEqual(['extra']);
        const [range] = found.ranges;
        expect(range.toSec).toBe(range.fromSec);
        expect(Math.abs(range.fromSec - 15)).toBeLessThanOrEqual(0.3);
        expect(Math.abs(range.backingFromSec - 15)).toBeLessThanOrEqual(0.3);
        expect(Math.abs(range.backingToSec - range.backingFromSec - 6)).toBeLessThan(0.11);
    });

    it('that stops early is partial, and the rest of the song is given as unmatched', () => {
        const found = checkAlignment(render(40, R, music.full), render(30, R, music.band));
        expect(found.status).toBe('partial');
        expect(adviceFor(found)).toBe('never');
        expect(found.ranges.map((r) => r.kind)).toEqual(['unmatched']);
        expect(Math.abs(found.ranges[0].fromSec - 30)).toBeLessThan(0.5);
        expect(found.ranges[0].toSec).toBeGreaterThan(39);
        expect(Math.abs(found.offsetSec)).toBeLessThan(0.0005);
    });
});

describe('a voice far louder than the band', () => {
    it('does not hide the band: the voice stops between words, and there the two tracks are one', () => {
        const music = wandering(47, 16);
        const found = checkAlignment(render(16, R, (t) => music.band(t) + 4 * music.voice(t)), render(16, R, (t) => music.band(t - 0.05)));
        expect(found.status).toBe('offset');
        expect(Math.abs(found.offsetSec - 0.05)).toBeLessThan(0.0001);
        expect(found.accounted).toBeGreaterThan(0.9);
        expect(adviceFor(found)).toBe('apply');
    });
});

describe('recordings of different shapes', () => {
    it('are compared as one channel at one rate: stereo at 44.1 kHz against one channel at 48 kHz', () => {
        const music = wandering(49, 12);
        const left = render(12, 44100, music.full).channels[0], right = render(12, 44100, music.band).channels[0];
        const found = checkAlignment({ sampleRate: 44100, channels: [left, right] }, render(12, 48000, (t) => music.band(t - 0.5)));
        expect(found.status).toBe('offset');
        expect(Math.abs(found.offsetSec - 0.5)).toBeLessThan(0.0001);
        expect(Math.abs(found.driftPpm)).toBeLessThanOrEqual(5);
        expect(Math.abs(found.levelDb)).toBeLessThan(0.5);
        expect([found.fullSec, found.backingSec]).toEqual([12, 12]);
    });
});

describe('the answer', () => {
    it('is the same every time, and the recordings are left as they were', () => {
        const [full, backing] = pair(50, 13, { late: -0.75 });
        const wasFull = full.channels[0].slice(), wasBacking = backing.channels[0].slice();
        const once = checkAlignment(full, backing);
        expect(checkAlignment(full, backing)).toEqual(once);
        expect(full.channels[0]).toEqual(wasFull);
        expect(backing.channels[0]).toEqual(wasBacking);
        expect(Math.abs(once.offsetSec + 0.75)).toBeLessThan(0.0001);
    });

    it('says where each window was read, what it found there and how it adds up', () => {
        const found = check(pair(41, 30, { late: 0.2 }));
        expect(found.windows.map((w) => Math.round(w.atSec / 5) * 5)).toEqual([5, 10, 15, 20, 25]);
        for (const w of found.windows) {
            expect(w.state).toBe('ok');
            expect(Math.abs(w.lagSec - 0.2)).toBeLessThan(0.0001);
            expect(w.peak).toBeGreaterThan(0.6);
            expect(w.clarity).toBeGreaterThan(0.5);
        }
        expect(found.share).toBe(1);
        expect(found.medianPeak).toBeGreaterThan(0.6);
        expect(found.confidence).toBeCloseTo(1, 6);
        expect(found.reason).toBeUndefined();
        expect([found.fullSec, found.backingSec]).toEqual([30, 30]);
    });
});
