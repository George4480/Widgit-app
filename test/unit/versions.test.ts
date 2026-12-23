// Named versions of one song (src/audio/versions.ts, src/runtime/versions.ts): what the Reduced vocal's mix is, sample
// by sample; when two tracks may be mixed and when they are refused, with the words for each refusal; and what each
// version is called on the page and in a file's name.
import { describe, expect, it } from 'vitest';
import { checkAlignment } from '../../src/audio/align';
import { correctedLength, correctedTrack } from '../../src/audio/align-apply';
import {
    BY_EAR_WORDS, MIX_SLIDE_SEC, VERSION_KINDS, VOICE_CHOICE, fileTag, gainOf, mix, mixLength, panelWords, percent, place, reducedVocal,
    refusalWords, versionName, voiceWords, type Reduced, type ReducedRefusal, type TrackPair,
} from '../../src/audio/versions';
import { mixRecording } from '../../src/runtime/versions';
import { SONG30, backingAt, render, rms, seeded, voiceAt } from './align-songs';

/** Noise from a seed: every sample different, so a sample out of place shows. */
function noise(seed: number, length: number, level = 1): Float32Array {
    const next = seeded(seed), x = new Float32Array(length);
    for (let i = 0; i < length; i++) x[i] = (next() * 2 - 1) * level;
    return x;
}

/** The largest difference between a run of samples and what `want` says each should be. */
function worst(got: ArrayLike<number>, want: (i: number) => number): number {
    let w = 0;
    for (let i = 0; i < got.length; i++) w = Math.max(w, Math.abs(got[i] - want(i)));
    return w;
}

/** The mix is held as 32-bit samples, each within one part in a million of the sum the formula gives. */
const TOLERANCE = 1e-6;

describe('the mix: voice x full + (1 - voice) x gain x backing', () => {
    it('is that sum at every sample, to one part in a million', () => {
        const full = noise(1, 4000), backing = noise(2, 4000);
        for (const [voice, gain] of [[0.35, 1], [0.5, 0.8], [0.05, 1.6], [0.95, 0.25]]) {
            const [out] = mix([full], [backing], voice, gain);
            expect(out.length).toBe(4000);
            expect(worst(out, (i) => voice * full[i] + (1 - voice) * gain * backing[i]), `${voice} at ${gain}`).toBeLessThanOrEqual(TOLERANCE);
        }
    });

    it('of a full track that is the backing track with singing over it, is the backing track as it was and the singing at its level', () => {
        // The full track's instruments are the backing file's at 0.8 of its level: a backing file louder than the mix it came from.
        const singing = noise(3, 3000, 0.4), band = noise(4, 3000, 0.5);
        const full = Float32Array.from(band, (b, i) => b + singing[i]);
        const backing = Float32Array.from(band, (b) => b / 0.8);
        const [out] = mix([full], [backing], 0.35, 0.8);
        expect(worst(out, (i) => band[i] + 0.35 * singing[i])).toBeLessThanOrEqual(TOLERANCE);
    });

    it('has as many channels as the track with more; a one-channel track feeds every channel', () => {
        const l = noise(5, 100), r = noise(6, 100), one = noise(7, 100), bl = noise(8, 100), br = noise(9, 100);
        const want = (f: Float32Array, b: Float32Array) => (i: number) => 0.4 * f[i] + 0.6 * 0.5 * b[i];
        // Two and two: left with left, right with right.
        let out = mix([l, r], [bl, br], 0.4, 0.5);
        expect(out.length).toBe(2);
        expect(worst(out[0], want(l, bl))).toBeLessThanOrEqual(TOLERANCE);
        expect(worst(out[1], want(r, br))).toBeLessThanOrEqual(TOLERANCE);
        // A one-channel full track under a two-channel backing track, and the other way round.
        out = mix([one], [bl, br], 0.4, 0.5);
        expect(out.length).toBe(2);
        expect(worst(out[0], want(one, bl))).toBeLessThanOrEqual(TOLERANCE);
        expect(worst(out[1], want(one, br))).toBeLessThanOrEqual(TOLERANCE);
        out = mix([l, r], [one], 0.4, 0.5);
        expect(out.length).toBe(2);
        expect(worst(out[0], want(l, one))).toBeLessThanOrEqual(TOLERANCE);
        expect(worst(out[1], want(r, one))).toBeLessThanOrEqual(TOLERANCE);
        // One and one is one.
        expect(mix([one], [one], 0.4, 0.5).length).toBe(1);
    });

    it('lasts as long as the longer track: past the end of one there is only the other', () => {
        const long = noise(10, 300), short = noise(11, 200);
        expect(mixLength([long], [short])).toBe(300);
        expect(mixLength([short], [long])).toBe(300);
        expect(mixLength([short, long], [short])).toBe(300);
        expect(mixLength([], [])).toBe(0);
        let [out] = mix([long], [short], 0.4, 0.5);
        expect(out.length).toBe(300);
        expect(worst(out, (i) => 0.4 * long[i] + (i < 200 ? 0.6 * 0.5 * short[i] : 0))).toBeLessThanOrEqual(TOLERANCE);
        [out] = mix([short], [long], 0.4, 0.5);
        expect(out.length).toBe(300);
        expect(worst(out, (i) => (i < 200 ? 0.4 * short[i] : 0) + 0.6 * 0.5 * long[i])).toBeLessThanOrEqual(TOLERANCE);
    });

    it('a part of it is that part of the whole', () => {
        const full = noise(12, 1000), backing = noise(13, 900);
        const [whole] = mix([full], [backing], 0.25, 1.25);
        for (const [from, count] of [[0, 100], [137, 400], [850, 150], [950, 50], [0, 1000]]) {
            const [part] = mix([full], [backing], 0.25, 1.25, from, count);
            expect(Array.from(part), `${count} from ${from}`).toEqual(Array.from(whole.subarray(from, from + count)));
        }
        expect(mix([full], [backing], 0.25, 1.25, 400)[0].length).toBe(600);   // to the end, when no count is given
        expect(mix([full], [backing], 0.25, 1.25, 1000, 0)[0].length).toBe(0);
        expect(mix([full], [backing], 0.25, 1.25, 990, 50)[0].subarray(10).every((v) => v === 0)).toBe(true);   // past both ends: silence
    });

    it('changes neither track', () => {
        const full = noise(14, 500), backing = noise(15, 500);
        const f = Array.from(full), b = Array.from(backing);
        mix([full], [backing], 0.5, 0.9);
        expect(Array.from(full)).toEqual(f);
        expect(Array.from(backing)).toEqual(b);
    });

    it('is refused for a level that is Full or Backing only, or no level at all, and for a gain that is none', () => {
        const x = [noise(16, 10)];
        for (const voice of [0, 1, -0.2, 1.2, Number.NaN]) expect(() => mix(x, x, voice, 1), String(voice)).toThrow(RangeError);
        for (const gain of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => mix(x, x, 0.5, gain), String(gain)).toThrow(RangeError);
    });
});

describe('the gain a level stands for', () => {
    it('0 dB is 1, 20 dB is 10, and about -6 dB is a half', () => {
        expect(gainOf(0)).toBe(1);
        expect(gainOf(20)).toBeCloseTo(10, 12);
        expect(gainOf(-20)).toBeCloseTo(0.1, 12);
        expect(gainOf(20 * Math.log10(0.5))).toBeCloseTo(0.5, 12);
    });
});

describe('whether two tracks may be mixed', () => {
    const sure = { status: 'aligned' as const, confidence: 0.93, levelDb: 20 * Math.log10(0.8), offsetSec: 0, driftPpm: 0, fullSec: 180 };
    const pair = (over: Partial<TrackPair> = {}): TrackPair => ({ two: true, phase: 'done', check: sure, held: null, ...over });
    const why = (p: TrackPair): ReducedRefusal | 'allowed' => {
        const r = reducedVocal(p);
        return r.ok === false ? r.why : 'allowed';
    };
    const moved = { offsetSec: 0.35, driftPpm: 0, checked: false }, listened = { offsetSec: 0, driftPpm: 0, checked: true };
    const both = { offsetSec: 0, driftPpm: 120, checked: true }, untouched = { offsetSec: 0, driftPpm: 0, checked: false };
    const faster = { offsetSec: 0, driftPpm: -300, checked: false };

    it('two tracks that the check finds lined up, and is at least fairly sure of, may be: the gain is the check\'s level', () => {
        const r = reducedVocal(pair());
        expect(r.ok && r.gain).toBeCloseTo(0.8, 12);
        expect(why(pair({ check: { ...sure, confidence: 0.5 } }))).toBe('allowed');
        expect(why(pair({ check: { ...sure, confidence: 1 } }))).toBe('allowed');
    });

    it('a project with one track has nothing to mix, whatever else is said of it', () => {
        expect(why(pair({ two: false }))).toBe('one-track');
        expect(why(pair({ two: false, held: both }))).toBe('one-track');
        expect(why(pair({ two: false, phase: 'none', check: null }))).toBe('one-track');
    });

    it('two tracks not compared yet are not mixed', () => {
        expect(why(pair({ phase: 'none', check: null }))).toBe('checking');
        expect(why(pair({ phase: 'checking', check: null }))).toBe('checking');
        // Not on the word of a result left over from before, or of a teacher's mark, either.
        expect(why(pair({ phase: 'checking' }))).toBe('checking');
        expect(why(pair({ phase: 'checking', held: both }))).toBe('checking');
    });

    it('two tracks that could not be compared are not mixed', () => {
        expect(why(pair({ phase: 'failed', check: null }))).toBe('unchecked');
        expect(why(pair({ phase: 'failed' }))).toBe('unchecked');
        expect(why(pair({ phase: 'failed', held: both }))).toBe('unchecked');
        expect(why(pair({ check: null }))).toBe('unchecked');
        for (const levelDb of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(why(pair({ check: { ...sure, levelDb } }))).toBe('unchecked');
        // Nor two whose place against each other the comparison could not give.
        for (const key of ['offsetSec', 'driftPpm', 'fullSec'] as const) expect(why(pair({ check: { ...sure, [key]: Number.NaN } })), key).toBe('unchecked');
    });

    it('two recordings the check calls different, or one with a part missing, are never mixed: not for a correction, not for a teacher\'s mark', () => {
        for (const held of [null, untouched, moved, listened, both]) {
            expect(why(pair({ check: { ...sure, status: 'incompatible' }, held }))).toBe('incompatible');
            expect(why(pair({ check: { ...sure, status: 'partial' }, held }))).toBe('partial');
        }
    });

    it('a backing track that is late or slow is mixed only once a correction is accepted, or a teacher has listened and marked the two as lined up', () => {
        for (const status of ['offset', 'drift'] as const) {
            const check = { ...sure, status };
            expect(why(pair({ check }))).toBe('not-lined-up');
            expect(why(pair({ check, held: untouched }))).toBe('not-lined-up');
            expect(why(pair({ check, held: moved }))).toBe('allowed');
            expect(why(pair({ check, held: faster })), 'a change of speed alone is a correction too').toBe('allowed');
            expect(why(pair({ check, held: listened }))).toBe('allowed');
            expect(why(pair({ check, held: both }))).toBe('allowed');
        }
    });

    it('where the check is not sure, only a teacher who has listened makes one recording of the two', () => {
        for (const confidence of [0.49, 0.2, 0, Number.NaN]) {
            const check = { ...sure, confidence };
            expect(why(pair({ check })), String(confidence)).toBe('unsure');
            expect(why(pair({ check, held: untouched }))).toBe('unsure');
            expect(why(pair({ check, held: moved }))).toBe('unsure');
            expect(why(pair({ check, held: listened }))).toBe('allowed');
            expect(why(pair({ check, held: both }))).toBe('allowed');
            // A late track the check is not sure of: lined up first, then listened to.
            expect(why(pair({ check: { ...check, status: 'offset' } }))).toBe('not-lined-up');
            expect(why(pair({ check: { ...check, status: 'offset' }, held: moved }))).toBe('unsure');
            expect(why(pair({ check: { ...check, status: 'offset' }, held: both }))).toBe('allowed');
        }
    });

    it('the mix reads the backing track where the check measured it, to the millionth of a second, though the check calls the pair lined up', () => {
        // 57 samples at 44.1 kHz: well inside what a video needs, and enough to hollow out a mix.
        const check = { ...sure, offsetSec: 0.0012967, driftPpm: 0.002 };
        expect(place(check, null)).toEqual({ place: { offsetSec: 0.001297, driftPpm: 0 }, byEar: false });
        const r = reducedVocal(pair({ check }));
        expect(r).toEqual({ ok: true, gain: gainOf(sure.levelDb), place: { offsetSec: 0.001297, driftPpm: 0 }, byEar: false });
        // Nothing measured is nothing moved.
        expect(place(sure, null)).toEqual({ place: { offsetSec: 0, driftPpm: 0 }, byEar: false });
    });

    it('a change of speed too small to move the song\'s end by a sample is left out, and the track is put where it is right half way', () => {
        expect(MIX_SLIDE_SEC).toBe(0.00002);
        // 0.1 parts in a million over 180 s is 18 millionths of a second: left out, and half of it added to the place.
        expect(place({ ...sure, offsetSec: 0.0004, driftPpm: 0.1 }, null)).toEqual({ place: { offsetSec: 0.000409, driftPpm: 0 }, byEar: false });
        expect(place({ ...sure, offsetSec: 0.0004, driftPpm: -0.1 }, null)).toEqual({ place: { offsetSec: 0.000391, driftPpm: 0 }, byEar: false });
        // 0.12 parts in a million is 21.6 millionths: kept, to the thousandth of a part.
        expect(place({ ...sure, offsetSec: 0.0004, driftPpm: 0.1204 }, null)).toEqual({ place: { offsetSec: 0.0004, driftPpm: 0.12 }, byEar: false });
        // Ten parts in a million over three minutes is 1.8 thousandths of a second by the end, which the check still calls lined up.
        expect(place({ ...sure, offsetSec: 0.0000037, driftPpm: 10.0424 }, null)).toEqual({ place: { offsetSec: 0.000004, driftPpm: 10.042 }, byEar: false });
        // The same speed over a short clip moves its end by less.
        expect(place({ ...sure, fullSec: 1.5, driftPpm: 10 }, null).place.driftPpm).toBe(0);
    });

    it('a correction that is the check\'s own, or a teacher\'s within two thousandths of a second of it, is made exact by the check', () => {
        const check = { ...sure, status: 'offset' as const, offsetSec: 0.3500041, driftPpm: 9.6 };
        // The check's own, as it was accepted: rounded, and without the small change of speed.
        expect(place(check, { offsetSec: 0.35, driftPpm: 0 })).toEqual({ place: { offsetSec: 0.350004, driftPpm: 9.6 }, byEar: false });
        // A teacher's, a thousandth of a second from it.
        expect(place(check, { offsetSec: 0.351, driftPpm: 0 })).toEqual({ place: { offsetSec: 0.350004, driftPpm: 9.6 }, byEar: false });
        expect(place(check, { offsetSec: 0.3515, driftPpm: 0 }).byEar).toBe(false);
        const r = reducedVocal(pair({ check, held: { offsetSec: 0.35, driftPpm: 0, checked: false } }));
        expect(r.ok && r.place).toEqual({ offsetSec: 0.350004, driftPpm: 9.6 });
    });

    it('a teacher\'s correction somewhere else stays where the teacher put it, and is said to be by ear', () => {
        const check = { ...sure, status: 'offset' as const, offsetSec: 1.25, driftPpm: 0 };
        // The check took a repeat of the song for the song: the teacher set it back by ear.
        expect(place(check, { offsetSec: 0.012, driftPpm: 0 })).toEqual({ place: { offsetSec: 0.012, driftPpm: 0 }, byEar: true });
        // More than two thousandths apart at the start, though they have met by the end.
        expect(place({ ...sure, offsetSec: 0.0025, driftPpm: -10 }, { offsetSec: 0, driftPpm: 0 }).byEar).toBe(true);   // 2.5 ms, then 0.7 ms
        // More than two thousandths apart at the start, or only by the end of the song.
        expect(place({ ...sure, offsetSec: 0.0021 }, { offsetSec: 0, driftPpm: 0 }).byEar).toBe(true);
        expect(place({ ...sure, offsetSec: 0.002 }, { offsetSec: 0, driftPpm: 0 }).byEar).toBe(false);
        expect(place(sure, { offsetSec: 0, driftPpm: 12 })).toEqual({ place: { offsetSec: 0, driftPpm: 12 }, byEar: true });   // 2.16 ms by 180 s
        expect(place(sure, { offsetSec: 0, driftPpm: 11 }).byEar).toBe(false);                                                   // 1.98 ms
        expect(place({ ...sure, offsetSec: 0.001, driftPpm: -20 }, { offsetSec: 0, driftPpm: 0 }).byEar).toBe(true);            // 1 ms late at the start, 2.6 ms early by the end
        // Marked as lined up where they stand, against a check that puts the track 350 ms late: the teacher's word.
        const r = reducedVocal(pair({ check: { ...sure, status: 'offset', offsetSec: 0.35 }, held: listened }));
        expect(r).toEqual({ ok: true, gain: gainOf(sure.levelDb), place: { offsetSec: 0, driftPpm: 0 }, byEar: true });
    });

    it('each refusal says why, and what would let the two be mixed', () => {
        expect(refusalWords('one-track')).toBe('A Reduced vocal mixes the full track with the backing track, and this project has only one of them.');
        expect(refusalWords('checking')).toBe('The two tracks are being compared. A Reduced vocal can be made once that is done.');
        expect(refusalWords('unchecked')).toBe('The two tracks could not be compared, so they cannot be mixed.');
        expect(refusalWords('incompatible')).toBe('The backing track does not sound like the same recording as the full track, so the two cannot be mixed.');
        expect(refusalWords('partial')).toBe('Part of the backing track does not match the full track, so the two cannot be mixed.');
        expect(refusalWords('not-lined-up')).toBe('The backing track does not line up with the full track yet. Line it up first, then make the Reduced vocal.');
        expect(refusalWords('unsure')).toBe('The check is not sure that these two tracks are the same recording. Listen to them together (Check by ear), and tick that they line up, before they are mixed.');
    });
});

describe('what each version is called', () => {
    it('on the page', () => {
        expect(VERSION_KINDS.map(versionName)).toEqual(['Full', 'Reduced vocal', 'Backing only']);
    });

    it('in a file\'s name, which says which version it is, and a Reduced vocal\'s level', () => {
        expect(fileTag('full')).toBe('_full');
        expect(fileTag('backing')).toBe('_backing');
        expect(fileTag('reduced', 0.35)).toBe('_reduced_vocal_35');
        expect(fileTag('reduced', 0.05)).toBe('_reduced_vocal_5');
        expect(fileTag('reduced', 0.95)).toBe('_reduced_vocal_95');
        // A level is not part of the other two names.
        expect(fileTag('full', 0.35)).toBe('_full');
        expect(fileTag('backing', 0.35)).toBe('_backing');
    });

    it('a level is said in hundredths', () => {
        expect([0.05, 0.35, 0.5, 0.95, 0.333, 0.29].map(percent)).toEqual([5, 35, 50, 95, 33, 29]);
        expect(voiceWords(0.35)).toBe('The singing is at 35% of its level.');
    });

    it('the page offers a twentieth to nineteen twentieths, by twentieths, and begins at a half', () => {
        expect(VOICE_CHOICE).toEqual({ min: 0.05, max: 0.95, step: 0.05, start: 0.5 });
    });
});

describe('what the panel says', () => {
    const allowed: Reduced = { ok: true, gain: 1, place: { offsetSec: 0, driftPpm: 0 }, byEar: false };
    const byEar: Reduced = { ...allowed, byEar: true };
    const refused: Reduced = { ok: false, why: 'not-lined-up' };

    it('before a Reduced vocal is made: that none is, or why none can be', () => {
        expect(panelWords(null, allowed)).toEqual({ state: 'No Reduced vocal has been made for this project yet.', caution: '' });
        expect(panelWords(null, refused)).toEqual({ state: refusalWords('not-lined-up'), caution: '' });
        expect(panelWords(null, { ok: false, why: 'one-track' }).state).toBe(refusalWords('one-track'));
    });

    it('once one is made: its level, and a caution where the two tracks were lined up by ear', () => {
        expect(panelWords(0.35, allowed)).toEqual({ state: 'The singing is at 35% of its level.', caution: '' });
        expect(panelWords(0.35, byEar)).toEqual({ state: 'The singing is at 35% of its level.', caution: BY_EAR_WORDS });
        expect(BY_EAR_WORDS).toBe('The backing track was lined up by ear, not where the check measured it. Two tracks a little apart sound hollow when they are mixed, so listen before you rely on it.');
        // The caution is about a mix: where none is made, there is nothing to be careful of yet.
        expect(panelWords(null, byEar)).toEqual({ state: 'No Reduced vocal has been made for this project yet.', caution: '' });
    });

    it('one that was made and cannot be made now says both: that the project has it, and why not now', () => {
        expect(panelWords(0.35, refused)).toEqual({
            state: 'This project has a Reduced vocal, with the singing at 35% of its level, but it cannot be made now. '
                + 'The backing track does not line up with the full track yet. Line it up first, then make the Reduced vocal.',
            caution: '',
        });
    });
});

describe('the mix as a recording', () => {
    /** A recording as a browser gives one, and one to write into. */
    const recording = (rate: number, ...channels: Float32Array[]) => ({
        sampleRate: rate, numberOfChannels: channels.length, length: channels[0].length, getChannelData: (ch: number) => channels[ch],
    });
    const made: { channels: number; length: number; rate: number }[] = [];
    const make = (channels: number, length: number, rate: number) => {
        made.push({ channels, length, rate });
        const data = Array.from({ length: channels }, () => new Float32Array(length));
        return {
            ...recording(rate, ...data),
            copyToChannel: (source: Float32Array, ch: number, start = 0) => data[ch].set(source, start),
        };
    };

    it('is the mix, whole, made a stretch at a time with a rest between', async () => {
        const rate = 1000;   // eight seconds a stretch: 8,000 samples
        const fl = noise(20, 20500), fr = noise(21, 20500), b = noise(22, 19000);
        let rests = 0;
        made.length = 0;
        const out = await mixRecording(recording(rate, fl, fr), recording(rate, b), 0.35, 0.8, make, async () => { rests++; });
        expect(made).toEqual([{ channels: 2, length: 20500, rate }]);
        expect(rests).toBe(2);   // three stretches
        const want = mix([fl, fr], [b], 0.35, 0.8);
        for (const ch of [0, 1]) expect(worst(out.getChannelData(ch), (i) => want[ch][i]), `channel ${ch}`).toBe(0);
    });

    it('has as many channels as the track with more, whichever that is', async () => {
        made.length = 0;
        const one = noise(25, 50), l = noise(26, 50), r = noise(27, 50);
        const out = await mixRecording(recording(1000, one), recording(1000, l, r), 0.4, 0.5, make);
        expect(made).toEqual([{ channels: 2, length: 50, rate: 1000 }]);
        const want = mix([one], [l, r], 0.4, 0.5);
        for (const ch of [0, 1]) expect(worst(out.getChannelData(ch), (i) => want[ch][i]), `channel ${ch}`).toBe(0);
    });

    it('is refused for two recordings at different rates', async () => {
        await expect(mixRecording(recording(44100, noise(23, 10)), recording(48000, noise(24, 10)), 0.5, 1, make)).rejects.toThrow(/not decoded at one rate/);
    });

    it('of two recordings with nothing in them is one sample of silence, since a recording has at least one', async () => {
        made.length = 0;
        const out = await mixRecording(recording(1000, new Float32Array(0)), recording(1000, new Float32Array(0)), 0.5, 1, make);
        expect(made).toEqual([{ channels: 1, length: 1, rate: 1000 }]);
        expect(Array.from(out.getChannelData(0))).toEqual([0]);
    });
});

describe('from the check to the mix, on a generated song', () => {
    it('a backing file that is late and louder, lined up and mixed at the check\'s level, is the band as it was and the singing at a third', () => {
        const rate = 22050, late = 0.4, louder = 1.25;   // 8,820 samples late
        const full = render(SONG30.seconds, rate, (t) => backingAt(SONG30, t) + voiceAt(SONG30, t));
        const backing = render(SONG30.seconds + 1, rate, (t) => (t < late ? 0 : louder * backingAt(SONG30, t - late)));
        const check = checkAlignment(full, backing);
        expect(check.status).toBe('offset');
        expect(check.offsetSec).toBeCloseTo(late, 3);
        // The level: the gain that takes the backing file out of the full track, which is one over how much louder it is.
        expect(gainOf(check.levelDb)).toBeCloseTo(1 / louder, 2);
        // The correction as the Backing video has it: the check's, rounded as it is when it is accepted.
        const allowed = reducedVocal({ two: true, phase: 'done', check, held: { offsetSec: Math.round(check.offsetSec * 1e5) / 1e5, driftPpm: 0, checked: false } });
        if (allowed.ok === false) throw new Error(`refused: ${allowed.why}`);
        expect(allowed.byEar).toBe(false);
        expect(Math.round(allowed.place.offsetSec * rate)).toBe(late * rate);   // to the sample
        expect(allowed.place.driftPpm).toBe(0);

        const b = backing.channels[0] as Float32Array;
        const lined = correctedTrack([b], rate, allowed.place, 0, correctedLength(b.length, rate, allowed.place));
        const voice = 1 / 3;
        const [out] = mix([full.channels[0] as Float32Array], lined, voice, allowed.gain);

        // What is left once the band is taken away is the singing at a third of its level, to a hundredth of the band's level.
        const n = full.channels[0].length;
        const band = new Float32Array(n), singing = new Float32Array(n), left = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            band[i] = backingAt(SONG30, i / rate);
            singing[i] = voiceAt(SONG30, i / rate);
            left[i] = out[i] - band[i] - voice * singing[i];
        }
        expect(rms(left) / rms(band)).toBeLessThan(0.01);
        // And it is a different sound from either track: quieter singing than the full track, more than the backing track.
        const sung = new Float32Array(n);
        for (let i = 0; i < n; i++) sung[i] = out[i] - band[i];
        expect(rms(sung) / rms(singing)).toBeCloseTo(voice, 2);
    });
});
