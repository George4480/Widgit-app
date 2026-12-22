// A tune's pitches in a row (src/teach/pitch-row.ts): what Practise the pitch shows of a tune written on the stave.
import { describe, expect, it } from 'vitest';
import { parsePitch } from '../../src/music/pitch';
import { NEW_TUNE, STAVE_KEYS, tuneOf, write, type StaveTune } from '../../src/notation/stave-board';
import { lanesOf } from '../../src/teach/lanes';
import { doStepOf, moveWords, pitchRowOf } from '../../src/teach/pitch-row';

const keyNamed = (name: string) => STAVE_KEYS.find((k) => k.name === name)!;

/** A tune from [step, beats] pairs (null for a rest), written box after box, as the stave editor writes it. */
function tuneFrom(pairs: [number | null, number][], over: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of pairs) { t = write(t, at, step, beats); at += step === null ? 1 : beats; }
    return t;
}

/** A row as [bell, written, midi, move] rows, so a failure shows the whole row. */
const rows = (tune: StaveTune) => pitchRowOf(tune).notes.map((n) => [n.bell, n.written, n.midi, n.move]);

describe('the release fixture (G major, 4/4: G4 1, A4 2, F♯4 2, a rest, G4 2)', () => {
    // The brief's fixture, as a board's music keeps it: G major is do on G (tonic 55), so G4 is do an octave up.
    const tune = tuneOf(parsePitch({
        version: 1, id: 'fixture', title: 'Fixture', tempo: 80, beatsPerBar: 4, countIn: 4, tonic: 55,
        events: [
            { id: 'a', degree: 1, octave: 1, beats: 1 },
            { id: 'b', degree: 2, octave: 1, beats: 2 },
            { id: 'c', degree: 7, octave: 0, beats: 2 },
            { id: 'd', degree: null, octave: 0, beats: 1 },
            { id: 'e', degree: 1, octave: 1, beats: 2 },
        ],
    }))!;

    it('is four pitches, each once: the written names and the scale points of a known key', () => {
        // The brief's gate for Pitch: "One known-key phrase gives correct written names and scale degrees".
        expect(pitchRowOf(tune).notes).toEqual([
            { at: 0, step: 2, midi: 67, written: 'G', spoken: 'G', degree: 1, bell: 'do', solfa: 'Do', move: null },
            { at: 1, step: 3, midi: 69, written: 'A', spoken: 'A', degree: 2, bell: 're', solfa: 'Re', move: 1 },
            { at: 3, step: 1, midi: 66, written: 'F♯', spoken: 'F sharp', degree: 7, bell: 'ti', solfa: 'Ti', move: -2 },
            { at: 6, step: 2, midi: 67, written: 'G', spoken: 'G', degree: 1, bell: 'do', solfa: 'Do', move: 1 },
        ]);
    });

    it('holds the F sharp once, though it is written twice over the bar line, and has no pitch for the rest', () => {
        const row = pitchRowOf(tune);
        expect(row.notes.filter((n) => n.written === 'F♯')).toHaveLength(1);
        // The rest's beat (5) and the beats notes are only held through (2, 4, 7) start no pitch.
        expect(row.notes.map((n) => n.at)).toEqual([0, 1, 3, 6]);
    });

    it('is heard from the do on the stave: G above middle C, not the G below it that the music counts from', () => {
        const row = pitchRowOf(tune);
        expect(row.key).toEqual({ name: 'G', spoken: 'G' });
        expect(row.do).toEqual({ step: 2, midi: 67, written: 'G', spoken: 'G' });
    });

    it('shows the bells the lanes show for the same tune, in the same order', () => {
        const bells = lanesOf(tune).bells.filter((c) => c.card !== 'shh').map((c) => c.card);
        expect(pitchRowOf(tune).notes.map((n) => n.bell)).toEqual(bells);
    });
});

describe('a row in each key', () => {
    it('do is scale point 1 in every key, on the lowest line or space from middle C up that is do', () => {
        const dos = STAVE_KEYS.map((k) => [k.name, doStepOf(k), pitchRowOf({ ...NEW_TUNE, tonic: k.tonic }).do.midi, pitchRowOf({ ...NEW_TUNE, tonic: k.tonic }).do.written]);
        // C: middle C. G: the G above it. D: the D above it. F: the F above it. B flat: the B flat above it.
        expect(dos).toEqual([['C', -2, 60, 'C'], ['G', 2, 67, 'G'], ['D', -1, 62, 'D'], ['F', 1, 65, 'F'], ['B♭', 4, 70, 'B♭']]);
        for (const k of STAVE_KEYS) {
            const row = pitchRowOf(tuneFrom([[doStepOf(k), 1]], { tonic: k.tonic }));
            expect(row.notes.map((n) => [n.degree, n.bell, n.written]), k.name).toEqual([[1, 'do', k.name]]);
            expect(row.notes[0].midi, k.name).toBe(row.do.midi);
        }
    });

    it('a pitch is spelt as its key writes it: a sharp in G and D, a flat in F and B flat', () => {
        // The line or space is the same (the first space, F, and the third line, B); the key moves it.
        const spelt = (name: string) => pitchRowOf(tuneFrom([[1, 1], [4, 1], [5, 1]], { tonic: keyNamed(name).tonic })).notes.map((n) => [n.written, n.spoken, n.midi]);
        expect(spelt('C')).toEqual([['F', 'F', 65], ['B', 'B', 71], ['C', 'C', 72]]);
        expect(spelt('G')).toEqual([['F♯', 'F sharp', 66], ['B', 'B', 71], ['C', 'C', 72]]);
        expect(spelt('D')).toEqual([['F♯', 'F sharp', 66], ['B', 'B', 71], ['C♯', 'C sharp', 73]]);
        expect(spelt('F')).toEqual([['F', 'F', 65], ['B♭', 'B flat', 70], ['C', 'C', 72]]);
        expect(spelt('B♭')).toEqual([['F', 'F', 65], ['B♭', 'B flat', 70], ['C', 'C', 72]]);
    });

    it('in C the two Cs are do and the crowned high do, an octave apart; every other key has one do on the stave', () => {
        expect(rows(tuneFrom([[-2, 1], [5, 1]]))).toEqual([['do', 'C', 60, null], ['do-high', 'C', 72, 7]]);
        expect(pitchRowOf(tuneFrom([[-2, 1], [5, 1]])).notes.map((n) => n.solfa)).toEqual(['Do', 'High do']);
        // In G the notes under do keep their own bells: the bell says the scale point, the place says how high.
        expect(rows(tuneFrom([[-2, 1], [1, 1], [2, 1], [5, 1]], { tonic: keyNamed('G').tonic })))
            .toEqual([['fa', 'C', 60, null], ['ti', 'F♯', 66, 3], ['do', 'G', 67, 1], ['fa', 'C', 72, 3]]);
    });
});

describe('what a row leaves out, and what it keeps', () => {
    it('a rest has no pitch: a tune of rests has an empty row, and a rest between two notes leaves them side by side', () => {
        expect(pitchRowOf(tuneFrom([[null, 1], [null, 1]])).notes).toEqual([]);
        expect(pitchRowOf(NEW_TUNE).notes).toEqual([]);
        expect(rows(tuneFrom([[0, 1], [null, 1], [null, 1], [2, 2]]))).toEqual([['mi', 'E', 64, null], ['sol', 'G', 67, 2]]);
    });

    it('a note is one pitch however long it is held; the same pitch struck twice is two', () => {
        expect(rows(tuneFrom([[0, 4], [0, 3], [0, 1]]))).toEqual([['mi', 'E', 64, null], ['mi', 'E', 64, 0], ['mi', 'E', 64, 0]]);
        // Two beats from beat 4 are over the bar line: one note, written twice on the stave.
        expect(rows(tuneFrom([[0, 3], [1, 2], [2, 1]]))).toEqual([['mi', 'E', 64, null], ['fa', 'F', 65, 1], ['sol', 'G', 67, 1]]);
    });

    it('reads the notes in the order they sound, whatever order the tune keeps them in, and does not change the tune', () => {
        const tune = tuneFrom([[0, 1], [2, 1], [4, 2]]);
        const turned: StaveTune = { ...tune, notes: [...tune.notes].reverse() };
        const kept = JSON.stringify(turned);
        expect(rows(turned)).toEqual(rows(tune));
        expect(JSON.stringify(turned)).toBe(kept);
    });

    it('the row keeps each note\'s own line or space, so an octave is not folded away', () => {
        const row = pitchRowOf(tuneFrom([[-2, 1], [5, 1], [-1, 1]]));
        expect(row.notes.map((n) => n.step)).toEqual([-2, 5, -1]);
        expect(row.notes.map((n) => n.move)).toEqual([null, 7, -6]);
    });
});

describe('how a move is said', () => {
    it('by its steps and its direction', () => {
        expect(moveWords(null)).toBe('the first pitch');
        expect(moveWords(0)).toBe('the same pitch again');
        expect(moveWords(1)).toBe('1 step higher');
        expect(moveWords(-1)).toBe('1 step lower');
        expect(moveWords(7)).toBe('7 steps higher');
        expect(moveWords(-2)).toBe('2 steps lower');
    });
});
