// A tune is played at its own pitches. The owner, 22 December 2026: "Woodblock is an unpitched rhythmic sound. Use it
// for rhythmic cues or count-in only. Pitch and Notation must play the actual pitches of the melody; never substitute
// woodblock for melodic playback." The code was already so; these tests hold it there: the sounds a tune may be given
// (src/teach/pitch-sounds.ts) are apart from the percussion a rhythm board may be given (src/teach/instruments.ts), a
// name from the wrong list never reaches a tune, and what the videos and the activities play is at the tune's pitches.

import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE, woodblock, type Voice } from '../../src/audio/synth';
import { melody, tapSound } from '../../src/exercises/sound';
import { PITCH_VERSION, type PitchDefinition } from '../../src/music/pitch';
import { pitchHitsOf } from '../../src/teach/compile-pitch';
import { INSTRUMENTS } from '../../src/teach/instruments';
import { DEFAULT_PITCH_SOUND, PITCH_SOUNDS, pitchSoundFor } from '../../src/teach/pitch-sounds';
import { loudestFrequency } from './fft';

const render = (v: Voice, seconds = v.length) => Float64Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, i) => v.at(i / SAMPLE_RATE));
/** Hertz of a MIDI note. */
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** The loudest pitch of some samples, as a share of the pitch expected: 1 is exact, 1.06 a semitone sharp. */
const against = (samples: ArrayLike<number>, expected: number) => loudestFrequency(samples, SAMPLE_RATE, 100, 2000) / expected;
const IN_TUNE = 0.015;   // a quarter of a semitone

// do re mi, a rest, sol and high do, in C and then in G: the same tune, a fifth apart.
const tune = (tonic: number): PitchDefinition => ({
    version: PITCH_VERSION, id: 'guard', title: 'Guard', tempo: 60, beatsPerBar: 4, countIn: 0, tonic,
    events: [
        { id: 'a', degree: 1, octave: 0, beats: 1 }, { id: 'b', degree: 2, octave: 0, beats: 1 }, { id: 'c', degree: 3, octave: 0, beats: 2 },
        { id: 'r', degree: null, octave: 0, beats: 1 }, { id: 'd', degree: 5, octave: 0, beats: 1 }, { id: 'e', degree: 1, octave: 1, beats: 2 },
    ],
});
const STEPS = [0, 2, 4, 7, 12];   // semitones above do of do, re, mi, sol, high do

describe('the sounds a tune can be given', () => {
    it('are none of the percussion, and no percussion is one of them', () => {
        const tuned = PITCH_SOUNDS.map((s) => s.id as string), struck = INSTRUMENTS.map((i) => i.id as string);
        expect(tuned.filter((id) => struck.includes(id))).toEqual([]);
        expect(struck).toContain('woodblock');
        for (const id of struck) expect(pitchSoundFor(id), `${id} is not a tune's sound`).toBeUndefined();
        expect(pitchSoundFor(DEFAULT_PITCH_SOUND)?.id).toBe('bell');
    });

    it.each(PITCH_SOUNDS.map((s) => [s.id, s] as const))('%s sounds the pitch it is given: middle C, the G above and the C above that', (_id, sound) => {
        for (const midi of [60, 67, 72]) expect(Math.abs(against(render(sound.voice(hz(midi), 1), 1), hz(midi)) - 1), `MIDI ${midi}`).toBeLessThan(IN_TUNE);
    });

    // Where it does not, a note is one sound however long it is held, and is worked out once for all of them (src/teach/arrangement.ts).
    it.each(PITCH_SOUNDS.map((s) => [s.id, s] as const))('%s says of itself whether a note sounds for as long as it is held, and that is so', (_id, sound) => {
        const short = render(sound.voice(hz(67), 0.5)), long = render(sound.voice(hz(67), 3));
        expect(long.length === short.length && long.every((v, i) => v === short[i])).toBe(!sound.sustains);
        if (sound.sustains) expect(long.length - short.length).toBe(2.5 * SAMPLE_RATE);
    });

    it('the wood block sounds the same whatever is asked of it: it has no pitch to give a tune', () => {
        // One voice, near 880 Hz. A tune played on it would be one knock over and over.
        expect(Math.abs(against(render(woodblock()), 880) - 1)).toBeLessThan(0.05);
        expect(Array.from(render(woodblock()))).toEqual(Array.from(render(woodblock())));
    });
});

describe('a tune in a video', () => {
    it.each([60, 67])('each note is at its own pitch, in the key whose do is MIDI %i, and the rest has no sound', (tonic) => {
        const { bells } = pitchHitsOf(tune(tonic));
        expect(bells, 'five notes, and nothing for the rest').toHaveLength(5);
        bells.forEach((hit, i) => expect(Math.abs(against(render(hit.voice, 1), hz(tonic + STEPS[i])) - 1), `note ${i + 1}`).toBeLessThan(IN_TUNE));
    });

    it('given the name of a percussion sound, or of none, it is played on the bell at its pitches all the same', () => {
        const bell = pitchHitsOf(tune(60), 'bell').bells.map((h) => Array.from(render(h.voice, 0.3)));
        const knock = Array.from(render(woodblock(), 0.3));
        for (const name of [...INSTRUMENTS.map((i) => i.id), '', 'no-such-sound']) {
            const played = pitchHitsOf(tune(60), name).bells.map((h) => Array.from(render(h.voice, 0.3)));
            expect(played, `"${name}"`).toEqual(bell);
            for (const note of played) expect(note, `"${name}" is not the wood block`).not.toEqual(knock);
        }
    });

    it('with each sound a teacher can choose, every note is still at its own pitch', () => {
        for (const sound of PITCH_SOUNDS) {
            pitchHitsOf(tune(60), sound.id).bells.forEach((hit, i) =>
                expect(Math.abs(against(render(hit.voice, 1), hz(60 + STEPS[i])) - 1), `${sound.id}, note ${i + 1}`).toBeLessThan(IN_TUNE));
        }
    });
});

describe('a tune in an activity', () => {
    /** The samples of note `i` of a melody: from its start to just before the next one. */
    const noteOf = (m: ReturnType<typeof melody>, i: number, gap: number) => m.samples.slice(Math.round(m.starts[i] * SAMPLE_RATE), Math.round((m.starts[i] + gap * 0.9) * SAMPLE_RATE));

    it('Pitch: bells and hand signs are heard at their steps from do, in the key asked for', () => {
        const ids = ['do', 're', 'mi', 'sol', 'do-high'];
        for (const tonic of [60, 65]) {
            const m = melody(ids, 0.75, tonic);
            ids.forEach((_, i) => expect(Math.abs(against(noteOf(m, i, 0.75), hz(tonic + STEPS[i])) - 1), `do at ${tonic}, note ${i + 1}`).toBeLessThan(IN_TUNE));
        }
        const hands = melody(['hand-do', 'hand-mi', 'hand-sol'], 0.75, 60);
        [0, 4, 7].forEach((step, i) => expect(Math.abs(against(noteOf(hands, i, 0.75), hz(60 + step)) - 1), `hand sign ${i + 1}`).toBeLessThan(IN_TUNE));
    });

    it('Notation: the notes of the stave are heard at their written pitches', () => {
        const m = melody(['c4', 'e4', 'g4', 'c5'], 0.75);
        [60, 64, 67, 72].forEach((midi, i) => expect(Math.abs(against(noteOf(m, i, 0.75), hz(midi)) - 1), `note ${i + 1}`).toBeLessThan(IN_TUNE));
    });

    it('the wood block is the pupil\'s tap and the count-in\'s knock: no note of a melody is it', () => {
        const knock = Array.from(render(woodblock(), 0.1));
        expect(Array.from(tapSound().slice(0, knock.length)).some((x) => x !== 0), 'the tap is a sound').toBe(true);
        const m = melody(['do', 're', 'mi'], 0.75, 60);
        for (let i = 0; i < 3; i++) {
            // A knock rings near 880 Hz whatever the note; these are at 262, 294 and 330 Hz.
            expect(loudestFrequency(noteOf(m, i, 0.75), SAMPLE_RATE, 100, 2000), `note ${i + 1}`).toBeLessThan(400);
        }
    });
});
