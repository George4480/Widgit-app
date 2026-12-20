import { expect, it } from 'vitest';
import { midiOf, toRhythm } from '../../src/music/pitch';
import { parseRhythm, schedule } from '../../src/music/rhythm';
import { musicOf } from '../../src/teach/compile-stave';

it('projects the stave fixture without changing its music, and schedules the hold as one attack', () => {
    const pitch = musicOf({ time: 4, tonic: 55, colours: false, names: true, notes: [
        { at: 0, step: 2, beats: 1 }, { at: 1, step: 3, beats: 2 }, { at: 3, step: 1, beats: 2 },
        { at: 5, step: null, beats: 1 }, { at: 6, step: 2, beats: 2 },
    ] }, 'Practice fixture', 80, 4);
    const before = structuredClone(pitch);
    const rhythm = parseRhythm(toRhythm(pitch));
    expect(pitch.events.map((e) => midiOf(pitch, e))).toEqual([67, 69, 66, null, 67]);
    expect(rhythm).toMatchObject({ id: pitch.id, tempo: 80, beatsPerBar: 4, countIn: 4 });
    expect(rhythm.events).toEqual(pitch.events.map(({ id, beats, degree }) => ({ id, beats, onsets: degree === null ? [] : [[0, 1]] })));
    expect(pitch).toEqual(before);
    const timing = schedule(rhythm);
    expect(timing.events.map((e) => e.startBeat - rhythm.countIn)).toEqual([0, 1, 3, 5, 6]);
    expect(timing.totalBeats - rhythm.countIn).toBe(8);
    expect(timing.events.flatMap((e) => e.onsets).map((t) => t - 3)).toEqual([0, 0.75, 2.25, 4.5]);
});
