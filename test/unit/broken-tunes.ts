// Tunes with broken beats for the tests, written out as text: a beat (or a few, for a note held over from one into the
// next) is its notes one after another, each its scale point and how many quarters of a beat it lasts, "-" for a silence,
// with a flat's or a sharp's b or # before the point and ' after it for the octave above; and a number is so many beats
// of rest. `held` is a note of whole beats, as every tune has.
import type { Arrangement, Part } from '../../src/music/arrangement';
import { BROKEN_VERSION, ofQuarters, type Alter, type BrokenTune, type Tune } from '../../src/music/pitch';

export interface Held { readonly degree: number; readonly beats: number; readonly octave?: number }
export type Written = string | number | Held;

export function brokenTune(beats: readonly Written[], of: Partial<Pick<BrokenTune, 'tonic' | 'beatsPerBar' | 'tempo' | 'countIn'>> = {}): BrokenTune {
    const events = beats.map((beat, i) => {
        const id = `e${i + 1}`;
        if (typeof beat === 'number') return { id, degree: null, octave: 0, beats: beat };
        if (typeof beat !== 'string') return { id, degree: beat.degree, octave: beat.octave ?? 0, beats: beat.beats };
        let at = 0;
        const notes = beat.split(' ').flatMap((word) => {
            const [, sign, point, high, quarters] = /^([b#]?)(\d|-)('?):(\d+)$/.exec(word)!;
            const from = at;
            at += Number(quarters);
            if (point === '-') return [];
            return [{ at: ofQuarters(from), lasts: ofQuarters(Number(quarters)), degree: Number(point), octave: high ? 1 : 0, ...(sign ? { alter: (sign === 'b' ? -1 : 1) as Alter } : {}) }];
        });
        return { id, beats: at / 4, notes };
    });
    return { version: BROKEN_VERSION, id: 'tune', title: 'Tune', tempo: 60, beatsPerBar: 4, countIn: 4, tonic: 60, ...of, events };
}

/** A piece of one part that is this tune, on the stave; `part` and `piece` change what they name. */
export function pieceOf(definition: Tune, part: Partial<Part> = {}, piece: Partial<Arrangement> = {}): Arrangement {
    return {
        version: 3, id: 'piece', title: 'Piece', tempo: definition.tempo, countIn: 4, time: definition.beatsPerBar, beat: true, ...piece,
        parts: [{
            id: 'part-1', name: 'Tune', music: { kind: 'pitch', definition, bars: true, tonal: 'key' }, from: null, entry: { at: 0, whenShorter: 'once' },
            sound: { voice: 'organ', volume: 100, muted: false, solo: false }, shown: { as: 'stave', colours: false, names: false }, ...part,
        }],
    };
}
