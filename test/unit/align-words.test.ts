// What the alignment check found, in the words a teacher reads (src/audio/align-words.ts), and the correction its
// result gives. Every sentence the line and the panel can show is read here, against a result built by hand.
import { describe, expect, it } from 'vitest';
import type { AlignmentCheck } from '../../src/audio/align';
import { autoCorrection, clock, correctionWords, exactMs, howLong, rangeWords, resultWords, speedShare, stripWords, sureCorrection, sureWords } from '../../src/audio/align-words';

const check = (over: Partial<AlignmentCheck> = {}): AlignmentCheck => ({
    status: 'aligned', offsetSec: 0, driftPpm: 0, residualSec: 0.0002, levelDb: 0, confidence: 0.97, medianPeak: 0.9, share: 1, clarity: 0.9,
    accounted: 0.95, ranges: [], windows: [], fullSec: 180, backingSec: 180, ...over,
});
const late = (confidence = 0.93) => check({ status: 'offset', offsetSec: 0.350004, driftPpm: 3.2, confidence });
const slow = (confidence = 0.9) => check({ status: 'drift', offsetSec: 0.0123456, driftPpm: 300.04, confidence });

describe('lengths of time, places and speeds as a person says them', () => {
    it('howLong: milliseconds under a second, to a decimal place under ten; seconds from there', () => {
        expect([0.35, -0.35, 0.008, 0.0025, 0.00041, 0.0099, 0.00996, 0.9994, 0.9996, 1.25, 12.3456, 0].map(howLong))
            .toEqual(['350 ms', '350 ms', '8 ms', '2.5 ms', '0.4 ms', '9.9 ms', '10 ms', '999 ms', '1 s', '1.25 s', '12.35 s', '0 ms']);
    });

    it('exactMs rounds nothing a nudge can make away', () => {
        expect([0.35, 0.351, -0.041, 1.251, 0.35001, 0].map(exactMs)).toEqual(['350 ms', '351 ms', '41 ms', '1251 ms', '350.01 ms', '0 ms']);
    });

    it('clock: minutes and seconds', () => {
        expect([0, 4.4, 12, 59.6, 65, 180, -3].map(clock)).toEqual(['0:00', '0:04', '0:12', '1:00', '1:05', '3:00', '0:00']);
    });

    it('speedShare: a share of a percent, or parts in a million where that would be all noughts', () => {
        expect([300, -300, 250, 120, 5000, 1234.5, 100, 99.94, 37.5, -20, 0.04].map(speedShare))
            .toEqual(['0.03%', '0.03%', '0.025%', '0.012%', '0.5%', '0.123%', '0.01%', '99.9 parts in a million', '37.5 parts in a million', '20 parts in a million', '0 parts in a million']);
    });
});

describe('the correction the check\'s own result gives', () => {
    it('a plain offset the check is sure or fairly sure of: moved, and not re-timed', () => {
        expect(autoCorrection(late())).toEqual({ offsetSec: 0.35, driftPpm: 0 });
        expect(autoCorrection(late(0.5))).toEqual({ offsetSec: 0.35, driftPpm: 0 });
        expect(autoCorrection(check({ status: 'offset', offsetSec: -0.0123449, confidence: 0.8 }))).toEqual({ offsetSec: -0.01234, driftPpm: 0 });
    });

    it('a drift: its offset and its speed, to a hundredth of a millisecond and a tenth of a part in a million', () => {
        expect(autoCorrection(slow())).toEqual({ offsetSec: 0.01235, driftPpm: 300 });
        expect(autoCorrection(check({ status: 'drift', offsetSec: 0, driftPpm: -1234.56, confidence: 0.6 }))).toEqual({ offsetSec: 0, driftPpm: -1234.6 });
    });

    it('applied by itself only where the check is sure: 0.8 and over', () => {
        expect(sureCorrection(late(0.8))).toEqual({ offsetSec: 0.35, driftPpm: 0 });
        expect(sureCorrection(slow(1))).toEqual({ offsetSec: 0.01235, driftPpm: 300 });
        // Fairly sure is offered (autoCorrection gives it), and never applied by itself.
        expect(sureCorrection(late(0.799))).toBeNull();
        expect(sureCorrection(late(0.5))).toBeNull();
        expect(sureCorrection(late(0.2))).toBeNull();
        expect(sureCorrection(check())).toBeNull();
        expect(sureCorrection(check({ status: 'partial', offsetSec: 0.2, confidence: 0.95 }))).toBeNull();
        expect(sureCorrection(check({ status: 'incompatible', reason: 'weak', confidence: 0.95 }))).toBeNull();
    });

    it('nothing where there is nothing to apply, or the result is not one to apply', () => {
        expect(autoCorrection(check())).toBeNull();                                   // lined up
        expect(autoCorrection(late(0.49))).toBeNull();                                // not sure
        expect(autoCorrection(slow(0.2))).toBeNull();
        expect(autoCorrection(check({ status: 'partial', offsetSec: 0.2, confidence: 0.9 }))).toBeNull();
        expect(autoCorrection(check({ status: 'incompatible', reason: 'weak', confidence: 0.9 }))).toBeNull();
    });
});

describe('what the check found, in a sentence', () => {
    it('lined up, behind, ahead', () => {
        expect(resultWords(check())).toBe('The backing track lines up with the full track.');
        expect(resultWords(late())).toBe('The backing track is 350 ms behind the full track, all the way through.');
        expect(resultWords(check({ status: 'offset', offsetSec: -1.5 }))).toBe('The backing track is 1.5 s ahead of the full track, all the way through.');
    });

    it('a drift says the speed and where it leaves the track at each end', () => {
        expect(resultWords(slow())).toBe('The backing track runs 0.03% slower than the full track: it is 12 ms behind at the start and 66 ms behind at the end.');
        expect(resultWords(check({ status: 'drift', offsetSec: 0.0004, driftPpm: -250, fullSec: 60 })))
            .toBe('The backing track runs 0.025% faster than the full track: it is in step at the start and 15 ms ahead at the end.');
        expect(resultWords(check({ status: 'drift', offsetSec: 0.03, driftPpm: -500, fullSec: 60 })))
            .toBe('The backing track runs 0.05% faster than the full track: it is 30 ms behind at the start and in step at the end.');
    });

    it('a part that does not match, and each reason two tracks cannot be compared', () => {
        expect(resultWords(check({ status: 'partial' }))).toBe('Part of the backing track does not match the full track, so it cannot be lined up all the way through.');
        const cannot = (reason: AlignmentCheck['reason']) => resultWords(check({ status: 'incompatible', reason }));
        expect(cannot('silent')).toBe('One of the two tracks is silent, so they cannot be compared.');
        expect(cannot('short')).toBe('The tracks are too short to compare.');
        expect(cannot('speed')).toBe('The backing track runs more than half a percent faster or slower than the full track, which is more than can be corrected here.');
        for (const reason of ['weak', 'scattered', undefined] as const) {
            expect(cannot(reason)).toBe('The backing track does not sound like the same recording as the full track, so it cannot be lined up with it.');
        }
    });

    it('each stretch that does not line up', () => {
        expect(rangeWords({ kind: 'missing', fromSec: 12, toSec: 20, backingFromSec: 12, backingToSec: 12 }))
            .toBe('From 0:12 to 0:20 of the song, the backing track has nothing: that part is missing from it.');
        expect(rangeWords({ kind: 'extra', fromSec: 65, toSec: 65, backingFromSec: 65, backingToSec: 69.5 }))
            .toBe('At 1:05 of the song, the backing track plays 4.5 s that the full track does not have.');
        expect(rangeWords({ kind: 'unmatched', fromSec: 150, toSec: 180, backingFromSec: 150, backingToSec: 180 }))
            .toBe('From 2:30 to 3:00 of the song, the two tracks do not match.');
    });

    it('how sure: the plan\'s three bands, at their edges, and nothing where there is no result to be sure of', () => {
        expect(sureWords(late(0.8))).toBe('The check is sure of this (80 in 100).');
        expect(sureWords(late(1))).toBe('The check is sure of this (100 in 100).');
        expect(sureWords(late(0.799))).toBe('The check is fairly sure of this (79 in 100). Listen before you rely on it.');
        expect(sureWords(late(0.5))).toBe('The check is fairly sure of this (50 in 100). Listen before you rely on it.');
        expect(sureWords(late(0.499))).toBe('The check is not sure of this (49 in 100), so it is not offered as a correction. You can still set one by ear.');
        expect(sureWords(late(0.29))).toBe('The check is not sure of this (29 in 100), so it is not offered as a correction. You can still set one by ear.');
        expect(sureWords(check({ confidence: 0.2 }))).toBe('The check is not sure of this (20 in 100), so it is not offered as a correction. You can still set one by ear.');
        expect(sureWords(check({ status: 'partial' }))).toBe('');
        expect(sureWords(check({ status: 'incompatible', reason: 'weak' }))).toBe('');
    });
});

describe('what a correction does to the backing track', () => {
    it('moved, re-timed, both, or neither', () => {
        expect(correctionWords({ offsetSec: 0.35, driftPpm: 0 })).toBe('moved 350 ms earlier');
        expect(correctionWords({ offsetSec: -0.041, driftPpm: 0 })).toBe('moved 41 ms later');
        expect(correctionWords({ offsetSec: 0, driftPpm: 300 })).toBe('played 0.03% faster');
        expect(correctionWords({ offsetSec: 0, driftPpm: -37.5 })).toBe('played 37.5 parts in a million slower');
        expect(correctionWords({ offsetSec: 0.012, driftPpm: 300 })).toBe('moved 12 ms earlier and played 0.03% faster');
        for (const none of [{ offsetSec: 0, driftPpm: 0 }, null, undefined]) expect(correctionWords(none)).toBe('not moved');
    });
});

describe('the one line the Result view shows', () => {
    const held = (over: object = {}) => ({ offsetSec: 0.35, driftPpm: 0, method: 'auto' as const, checked: false, ...over });

    it('while the check runs, and where it could not', () => {
        expect(stripWords({ phase: 'checking', check: null, held: null })).toBe('Checking the backing track against the full track…');
        expect(stripWords({ phase: 'failed', check: null, held: null })).toBe('The backing track could not be checked against the full track.');
        expect(stripWords({ phase: 'done', check: null, held: null })).toBe('The backing track could not be checked against the full track.');
    });

    it('nothing held: what the check found, and whether it is offered', () => {
        expect(stripWords({ phase: 'done', check: check(), held: null })).toBe('Backing track: lines up with the full track.');
        expect(stripWords({ phase: 'done', check: late(), held: null }))
            .toBe('The backing track is 350 ms behind the full track, all the way through. The Backing video plays it as it is until you line it up.');
        expect(stripWords({ phase: 'done', check: late(0.6), held: null }))
            .toBe('The backing track is 350 ms behind the full track, all the way through. The Backing video plays it as it is until you line it up.');
        expect(stripWords({ phase: 'done', check: late(0.3), held: null })).toBe('Backing track: it may not line up with the full track, but the check is not sure.');
        expect(stripWords({ phase: 'done', check: slow(0.3), held: null })).toBe('Backing track: it may not line up with the full track, but the check is not sure.');
        expect(stripWords({ phase: 'done', check: check({ status: 'partial' }), held: null })).toBe('Backing track: part of it does not match the full track.');
        const cannot = (reason: AlignmentCheck['reason']) => stripWords({ phase: 'done', check: check({ status: 'incompatible', reason }), held: null });
        expect(cannot('silent')).toBe('Backing track: one of the two tracks is silent.');
        expect(cannot('short')).toBe('Backing track: the tracks are too short to check.');
        expect(cannot('speed')).toBe("Backing track: its speed is too far from the full track's to correct.");
        expect(cannot('weak')).toBe('Backing track: it does not sound like the same recording as the full track.');
    });

    it('a correction held: what the Backing video does, whoever chose it, and the news when the check applied it itself', () => {
        expect(stripWords({ phase: 'done', check: late(), held: held(), auto: true }))
            .toBe('The backing track did not line up with the full track, so in the Backing video it is moved 350 ms earlier.');
        expect(stripWords({ phase: 'done', check: late(), held: held() })).toBe('Backing track: moved 350 ms earlier in the Backing video.');
        expect(stripWords({ phase: 'done', check: late(), held: held({ checked: true, method: 'manual', driftPpm: 120 }) }))
            .toBe('Backing track: moved 350 ms earlier and played 0.012% faster in the Backing video, and checked by ear.');
        // Held, it is said even while the check is still running, or could not run: it is the project's.
        expect(stripWords({ phase: 'checking', check: null, held: held() })).toBe('Backing track: moved 350 ms earlier in the Backing video.');
        expect(stripWords({ phase: 'failed', check: null, held: held() })).toBe('Backing track: moved 350 ms earlier in the Backing video.');
    });

    it('a pair kept as it is', () => {
        expect(stripWords({ phase: 'done', check: check(), held: held({ offsetSec: 0, checked: true, method: 'manual' }) })).toBe('Backing track: checked by ear, and left as it is.');
        expect(stripWords({ phase: 'done', check: check(), held: held({ offsetSec: 0 }) })).toBe('Backing track: left as it is.');
    });
});
