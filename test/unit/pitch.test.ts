// What a tune is (src/music/pitch.ts): validation, frequencies, names, and the timing it borrows from rhythm.ts.
import { describe, expect, it } from 'vitest';
import {
    frequencyOf, frequencyOfMidi, pitchNameOf, midiOf, parsePitch, PITCH_VERSION, PitchError, solfegeOf, toRhythm, validatePitch,
    type PitchDefinition,
} from '../../src/music/pitch';
import { schedule } from '../../src/music/rhythm';

const staircase = (tonic = 60): PitchDefinition => ({
    version: PITCH_VERSION, id: 'staircase', title: 'Up the staircase', tempo: 80, beatsPerBar: 4, countIn: 4, tonic,
    events: [1, 2, 3, 4, 5, 6, 7, 1].map((degree, i) => ({ id: `note-${i + 1}`, degree, octave: i === 7 ? 1 : 0, beats: 1 })),
});

describe('what a tune is', () => {
    it('a good one is accepted, and a rest is a note with no degree', () => {
        expect(validatePitch(staircase())).toEqual([]);
        const rest = { ...staircase(), events: [{ id: 'r', degree: null, octave: 0, beats: 1 }, ...staircase().events] };
        expect(validatePitch(rest)).toEqual([]);
        expect(parsePitch(rest)).toBe(rest);
    });
    it.each([
        ['an unknown key', { ...staircase(), colour: 'red' }, 'colour'],
        ['a wrong version', { ...staircase(), version: 2 }, 'version'],
        ['a tempo out of range', { ...staircase(), tempo: 200 }, 'tempo'],
        ['a tonic out of range', { ...staircase(), tonic: 20 }, 'tonic'],
        ['no events', { ...staircase(), events: [] }, 'events'],
        ['a degree of 8', { ...staircase(), events: [{ id: 'a', degree: 8, octave: 0, beats: 1 }] }, 'events[0].degree'],
        ['an octave of 3', { ...staircase(), events: [{ id: 'a', degree: 1, octave: 3, beats: 1 }] }, 'events[0].octave'],
        ['a rest with an octave', { ...staircase(), events: [{ id: 'a', degree: null, octave: 1, beats: 1 }] }, 'events[0].octave'],
        ['five beats', { ...staircase(), events: [{ id: 'a', degree: 1, octave: 0, beats: 5 }] }, 'events[0].beats'],
        ['a repeated id', { ...staircase(), events: [{ id: 'a', degree: 1, octave: 0, beats: 1 }, { id: 'a', degree: 2, octave: 0, beats: 1 }] }, 'events[1].id'],
    ])('refuses %s, and says where', (_what, raw, path) => {
        const problems = validatePitch(raw);
        expect(problems.map((p) => p.path)).toContain(path);
        expect(() => parsePitch(raw)).toThrow(PitchError);
    });
    it('refuses a list with a hole in it, with the path', () => {
        const events = [...staircase().events]; delete (events as unknown[])[2];
        expect(validatePitch({ ...staircase(), events }).map((p) => p.path)).toContain('events[2]');
    });
});

describe('pitches and names', () => {
    it('do is middle C at 261.63 Hz and la is 440 Hz in C; the octave is a doubling', () => {
        const def = staircase();
        expect(frequencyOf(def, { degree: 1, octave: 0 })).toBeCloseTo(261.6256, 3);
        expect(frequencyOf(def, { degree: 6, octave: 0 })).toBeCloseTo(440, 6);
        expect(frequencyOf(def, { degree: 1, octave: 1 })! / frequencyOf(def, { degree: 1, octave: 0 })!).toBeCloseTo(2, 12);
        expect(frequencyOfMidi(69)).toBe(440);
    });
    it('the scale is whole tone, whole tone, semitone, whole, whole, whole, semitone', () => {
        const steps = [1, 2, 3, 4, 5, 6, 7].map((d) => midiOf({ tonic: 60 }, { degree: d, octave: 0 })!);
        expect(steps).toEqual([60, 62, 64, 65, 67, 69, 71]);
    });
    it('names: the syllables, and the pitch names from the tonic (movable do)', () => {
        expect([1, 2, 3, 4, 5, 6, 7].map((d) => solfegeOf({ degree: d }))).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti']);
        expect([1, 2, 3, 4, 5, 6, 7].map((d) => pitchNameOf({ tonic: 60 }, { degree: d, octave: 0 }))).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
        expect([1, 2, 3, 4, 5, 6, 7].map((d) => pitchNameOf({ tonic: 62 }, { degree: d, octave: 0 }))).toEqual(['D', 'E', 'F#', 'G', 'A', 'B', 'C#']);
        expect(solfegeOf({ degree: null })).toBeNull();
        expect(pitchNameOf({ tonic: 60 }, { degree: null, octave: 0 })).toBeNull();
    });
    it('another tonic changes the pitches and their names, and not the degrees, beats or ids', () => {
        const a = staircase(60), b = staircase(62);
        expect(b.events).toEqual(a.events);
        expect(frequencyOf(b, b.events[0])! / frequencyOf(a, a.events[0])!).toBeCloseTo(2 ** (2 / 12), 12);
    });
});

describe('timing is the rhythm\'s', () => {
    it('a tune is a rhythm with one sound at the start of each note, and none for a rest, so schedule times it', () => {
        const def = { ...staircase(), events: [{ id: 'a', degree: 1, octave: 0, beats: 2 }, { id: 'r', degree: null, octave: 0, beats: 1 }, { id: 'b', degree: 3, octave: 0, beats: 1 }] };
        const r = toRhythm(def);
        expect(r.events.map((e) => e.onsets.length)).toEqual([1, 0, 1]);
        const s = schedule(r);
        const beat = 60 / def.tempo;
        expect(s.events.map((e) => e.start)).toEqual([4 * beat, 6 * beat, 7 * beat]);
        expect(s.events[0].onsets).toEqual([4 * beat]);
        expect(s.events.at(-1)!.end).toBe(s.endsAt);
    });
});
