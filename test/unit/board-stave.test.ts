// A board of cards read as the stave draws it (src/teach/board-stave.ts), for "See it on the stave" and for the lanes of
// a board of bells. Tested here without a browser: which keys the stave writes and what it says of one it does not; each
// note on the line or space of the pitch it sounds, octave and spelling kept; no time, whatever number the music's
// format holds for one; written note cards with no do; and the words the view says. Nothing is made up on the way: a
// key the stave cannot write is refused, never written in a nearer one.
import { describe, expect, it } from 'vitest';
import { KEYS, keyName, midiOf, type PitchDefinition, type PitchEvent } from '../../src/music/pitch';
import { DRAWN_HIGHEST, DRAWN_LOWEST, FREE, STAVE_KEYS, midiOfStep, type StaveKey } from '../../src/notation/stave-board';
import { KEYS_ON_STAVE, boardOnStave, boardSummary, noteWords, signatureWords, staveKeyFor, type BoardOnStave } from '../../src/teach/board-stave';
import { compileBoard } from '../../src/teach/compile-board';
import { BELL_CARDS } from '../../src/teach/pitch-cards';

type Music = Pick<PitchDefinition, 'tonic' | 'events'>;
type Read = Extract<BoardOnStave, { ok: true }>;

/** A board's music from [degree, octave, beats] (a null degree is a rest), with do on `tonic`. */
function music(tonic: number, notes: readonly (readonly [number | null, number, number])[]): Music {
    return { tonic, events: notes.map(([degree, octave, beats], i): PitchEvent => ({ id: `card-${i + 1}`, degree, octave, beats })) };
}
/** The eight bells, low do to high do, a beat each. */
const SCALE = [[1, 0, 1], [2, 0, 1], [3, 0, 1], [4, 0, 1], [5, 0, 1], [6, 0, 1], [7, 0, 1], [1, 1, 1]] as const;
const read = (m: Music, look: { keyed: boolean; colours?: boolean } = { keyed: true, colours: true }): Read => {
    const r = boardOnStave(m, look);
    if (r.ok === false) throw new Error(r.why);
    return r;
};
const refused = (m: Music, look: { keyed: boolean; colours?: boolean } = { keyed: true }): string => {
    const r = boardOnStave(m, look);
    if (r.ok !== false) throw new Error('not refused');
    return r.why;
};
const key = (name: string): StaveKey => STAVE_KEYS.find((k) => k.name === name)!;

describe('the keys the stave writes a board in', () => {
    it('are, of the eight a board can be made in, B flat, C, D and F: the keys of up to two sharps or flats', () => {
        expect(KEYS.map(keyName)).toEqual(['B flat', 'B', 'C', 'D flat', 'D', 'E flat', 'E', 'F']);
        expect(KEYS_ON_STAVE).toEqual(['B flat', 'C', 'D', 'F']);
        expect(KEYS.map((t) => staveKeyFor(t)?.name ?? null)).toEqual(['B♭', null, 'C', null, 'D', null, null, 'F']);
        for (const t of KEYS) {
            const k = staveKeyFor(t);
            if (k) expect(k.signs.length, keyName(t)).toBeLessThanOrEqual(2);
        }
    });

    it('are found by the pitch do is on, in any octave: the stave keeps its do low, and a board\'s can be an octave above it', () => {
        expect(staveKeyFor(62)).toBe(key('D'));
        expect(staveKeyFor(50)).toBe(key('D'));
        expect(staveKeyFor(65)).toBe(key('F'));
        expect(staveKeyFor(53)).toBe(key('F'));
        expect(staveKeyFor(72)).toBe(key('C'));
        expect(staveKeyFor(46)).toBe(key('B♭'));
        // G is a key of the stave's that no board is made in: its do is found all the same.
        expect(staveKeyFor(67)).toBe(key('G'));
        expect(staveKeyFor(61)).toBeUndefined();
    });

    it('says a key\'s signature in words, as many sharps or flats as its major scale has black notes', () => {
        const BLACK = new Set([1, 3, 6, 8, 10]);
        const MAJOR = [0, 2, 4, 5, 7, 9, 11];
        const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
        for (let tonic = 48; tonic < 72; tonic++) {
            // F sharp's sixth sharp is E sharp, a white note: counted by hand below. Every other key's sharps or flats are black.
            if (tonic % 12 === 6) continue;
            const many = MAJOR.filter((n) => BLACK.has((tonic + n) % 12)).length;
            const words = signatureWords(tonic);
            if (many === 0) expect(words, keyName(tonic)).toBe('no sharps or flats');
            else expect(words, keyName(tonic)).toMatch(new RegExp(`^${WORDS[many]} (sharp|flat)${many === 1 ? '' : 's'}$`));
        }
        expect([60, 67, 62, 69, 64, 71, 66].map(signatureWords)).toEqual(['no sharps or flats', 'one sharp', 'two sharps', 'three sharps', 'four sharps', 'five sharps', 'six sharps']);
        expect([65, 58, 63, 68, 61].map(signatureWords)).toEqual(['one flat', 'two flats', 'three flats', 'four flats', 'five flats']);
    });
});

describe('a board of bells on the stave', () => {
    it('has every bell on the line or space of the pitch it sounds, in the key do is on: its octave and its spelling kept', () => {
        const WRITTEN: Readonly<Record<number, readonly string[]>> = {
            58: ['B♭', 'C', 'D', 'E♭', 'F', 'G', 'A', 'B♭'],
            60: ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'],
            62: ['D', 'E', 'F♯', 'G', 'A', 'B', 'C♯', 'D'],
            65: ['F', 'G', 'A', 'B♭', 'C', 'D', 'E', 'F'],
        };
        // Where do is on the stave: the B flat under middle C, middle C, the D above it, the F in the first space.
        const DO_STEP: Readonly<Record<number, number>> = { 58: -3, 60: -2, 62: -1, 65: 1 };
        for (const tonic of [58, 60, 62, 65]) {
            const m = music(tonic, SCALE);
            const r = read(m);
            expect(r.tune.key, keyName(tonic)).toBe(staveKeyFor(tonic));
            expect(r.notes.map((n) => n.written), keyName(tonic)).toEqual(WRITTEN[tonic]);
            expect(r.notes.map((n) => n.step), keyName(tonic)).toEqual(SCALE.map((_, i) => DO_STEP[tonic] + i));
            r.notes.forEach((n, i) => {
                // The pitch the stave draws is the pitch the video plays, not the same note an octave away.
                expect(midiOfStep(n.step, r.tune.key), `${keyName(tonic)}, bell ${i + 1}`).toBe(midiOf(m, m.events[i]));
                expect(n.step).toBeGreaterThanOrEqual(DRAWN_LOWEST);
                expect(n.step).toBeLessThanOrEqual(DRAWN_HIGHEST);
            });
            expect(r.tune.notes.map((n) => n.step)).toEqual(r.notes.map((n) => n.step));
        }
        // The lowest bell of any key the stave writes is B flat's do, and the highest F's high do: the stave draws both.
        expect(read(music(58, SCALE)).notes[0].step).toBe(DRAWN_LOWEST);
        expect(read(music(65, SCALE)).notes[7].step).toBe(DRAWN_HIGHEST);
    });

    it('says where do is, as it is written and as it is said, and names each bell as its card is named', () => {
        expect(read(music(58, SCALE)).doOn).toEqual({ written: 'B♭', spoken: 'B flat' });
        expect(read(music(60, SCALE)).doOn).toEqual({ written: 'C', spoken: 'C' });
        expect(read(music(62, SCALE)).doOn).toEqual({ written: 'D', spoken: 'D' });
        expect(read(music(65, SCALE)).doOn).toEqual({ written: 'F', spoken: 'F' });
        const r = read(music(62, SCALE));
        expect(r.notes.map((n) => n.solfa)).toEqual(['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Ti', 'High do']);
        expect(r.notes.map((n) => n.solfa)).toEqual(['1:0', '2:0', '3:0', '4:0', '5:0', '6:0', '7:0', '1:1'].map((k) => BELL_CARDS.cards[k].name));
        expect(r.notes.map((n) => n.spoken)).toEqual(['D', 'E', 'F sharp', 'G', 'A', 'B', 'C sharp', 'D']);
    });

    it('has no time: the four beats in a bar its music holds are the format\'s, which nobody chose', () => {
        // A board as Pitch's Create makes one: four bells, of 1, 2, 4 and 3 beats, with do on B flat.
        const tile = (x: number, card: string, beats: number) => ({ x, y: 0, width: 150, height: 150, picture: `data:image/jpeg;base64,/9j/4AAQ${card}`, card, beats });
        const board = compileBoard({
            title: 'A board', area: 'pitch', set: 'pitch', tempo: 80, tonic: 58,
            pages: [{ width: 794, height: 1123, tiles: [tile(0, 'do', 1), tile(160, 'mi', 2), tile(320, 'sol', 4), tile(480, 'do-high', 3)] }],
        });
        const made = board.project.resources![0].definition as PitchDefinition;
        expect(board.project.resources![0].set).toBe('pitch');
        expect(made.beatsPerBar, 'what the maker writes for a board').toBe(4);
        const r = read(made);
        expect(r.tune.time).toBe(FREE);
        expect('beatsPerBar' in r.tune).toBe(false);
        expect(r.beats).toBe(10);
        // Each note whole, where its card puts it: the semibreve from beat 4 is not cut at beat 5, where a bar of four would end.
        expect(r.tune.notes).toEqual([{ at: 0, beats: 1, step: -3 }, { at: 1, beats: 2, step: -1 }, { at: 3, beats: 4, step: 1 }, { at: 7, beats: 3, step: 4 }]);
        expect(r.notes.map((n) => [n.at, n.beats, n.note])).toEqual([[0, 1, 'crotchet'], [1, 2, 'minim'], [3, 4, 'semibreve'], [7, 3, 'dotted minim']]);
        // Whatever the format's number says, the reading is the same.
        expect(boardOnStave({ ...made, beatsPerBar: 3 } as PitchDefinition, { keyed: true, colours: true })).toEqual(r);
    });

    it('draws a rest where a card is one, and does not list it among the notes that sound', () => {
        const r = read(music(60, [[1, 0, 1], [null, 0, 2], [5, 0, 1]]));
        expect(r.tune.notes).toEqual([{ at: 0, beats: 1, step: -2 }, { at: 1, beats: 2, step: null }, { at: 3, beats: 1, step: 2 }]);
        expect(r.notes.map((n) => [n.at, n.written])).toEqual([[0, 'C'], [3, 'G']]);
        expect(r.beats).toBe(4);
        expect(read(music(60, [])).beats).toBe(0);
    });

    it('shows its pitches\' names, and its heads in the bells\' colours only where the look asks for them', () => {
        const m = music(65, SCALE);
        expect(read(m, { keyed: true, colours: true }).tune).toMatchObject({ colours: true, names: true });
        expect(read(m, { keyed: true, colours: false }).tune).toMatchObject({ colours: false, names: true });
        expect(read(m, { keyed: true }).tune.colours).toBe(false);
    });

    it('is refused in a key the stave does not write, in words that say which key it is, why, and which keys can be shown; it is never written in a nearer key', () => {
        const SIGNS: Readonly<Record<number, string>> = { 59: 'five sharps', 61: 'five flats', 63: 'three flats', 64: 'four sharps' };
        for (const tonic of [59, 61, 63, 64]) {
            const r = boardOnStave(music(tonic, SCALE), { keyed: true, colours: true });
            expect(r.ok, keyName(tonic)).toBe(false);
            expect(r, keyName(tonic)).toEqual({
                ok: false,
                why: `Do is on ${keyName(tonic)}, a key of ${SIGNS[tonic]}. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.`,
            });
            expect('tune' in r).toBe(false);
        }
        expect(refused(music(63, [[1, 0, 1]]))).toBe(
            'Do is on E flat, a key of three flats. The stave here writes keys of up to two sharps or flats, so it cannot write this board: choose B flat, C, D or F for Key.',
        );
        // An empty board in such a key is refused too: the answer is about the key, not its notes.
        expect(boardOnStave(music(59, []), { keyed: true }).ok).toBe(false);
    });

    it('is refused where a note lies off what the stave draws, in words that say which way; it is not moved an octave to fit', () => {
        // In F, a ti an octave up is the E above the top line.
        expect(refused(music(65, [[1, 0, 1], [7, 1, 1]]))).toBe('A note of this board lies above what the stave here draws: from the B under middle C to the F on the top line.');
        // With do on the B flat an octave down, do itself is under the stave's lowest note.
        expect(refused(music(46, [[5, 0, 1], [1, 0, 1]]))).toBe('A note of this board lies below what the stave here draws: from the B under middle C to the F on the top line.');
        // One step inside each end is drawn.
        expect(read(music(65, [[1, 1, 1]])).notes[0].step).toBe(8);
        expect(read(music(58, [[1, 0, 1]])).notes[0].step).toBe(-3);
        // A high re in C is the D on the fourth line: drawn, though no bell is made for it, and named by its syllable.
        expect(read(music(60, [[2, 1, 1]])).notes[0]).toMatchObject({ step: 6, written: 'D', solfa: 'High re' });
    });
});

describe('a board of written note cards on the stave', () => {
    // Filed under C, the key with no sharps or flats, because the format needs a key: nobody chose one.
    const WRITTEN = music(60, SCALE);

    it('has each card where it is written, from middle C to the C above, with no key signature', () => {
        const r = read(WRITTEN, { keyed: false });
        expect(r.tune.key.signs).toEqual([]);
        expect(r.notes.map((n) => n.written)).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C']);
        expect(r.notes.map((n) => n.step)).toEqual([-2, -1, 0, 1, 2, 3, 4, 5]);
        expect(r.notes.map((n) => midiOfStep(n.step, r.tune.key))).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
        expect(r.tune.time).toBe(FREE);
    });

    it('says nothing of do or of scale points, and has no bell colours even where they are asked for: a written pitch has no do', () => {
        const r = read(WRITTEN, { keyed: false, colours: true });
        expect(r.doOn).toBeNull();
        expect(r.notes.every((n) => n.solfa === null)).toBe(true);
        expect(r.tune.colours).toBe(false);
        expect(r.tune.names).toBe(true);
    });
});

describe('what the view says of a board on the stave', () => {
    const TAIL = ' A board of cards has no bars, so the stave has no time signature and no bar lines, and a note held over the end of a line is tied.';

    it('says how much there is, where do is and that it is the Key in Audio, and why there is no time signature and no bar lines', () => {
        expect(boardSummary(read(music(58, [[1, 0, 1], [3, 0, 2], [null, 0, 1], [5, 0, 2]]))))
            .toBe(`The notes of your board on the stave: 3 notes, 6 beats, with do on B flat: the Key in Audio.${TAIL}`);
        expect(boardSummary(read(music(60, [[1, 0, 1]])))).toBe(`The notes of your board on the stave: 1 note, 1 beat, with do on C: the Key in Audio.${TAIL}`);
        expect(boardSummary(read(music(65, [[1, 0, 4]])))).toBe(`The notes of your board on the stave: 1 note, 4 beats, with do on F: the Key in Audio.${TAIL}`);
    });

    it('says nothing of do for written note cards: each is where its card writes it', () => {
        const said = boardSummary(read(music(60, [[1, 0, 1], [2, 0, 1]]), { keyed: false }));
        expect(said).toBe(`The notes of your board on the stave: 2 notes, 2 beats, each where its card writes it.${TAIL}`);
        expect(said).not.toMatch(/\bdo\b|Key/);
    });

    it('reads each note out: its pitch, its scale point where the board has a do, the note it is written as, and its beats', () => {
        const r = read(music(58, [[1, 0, 2], [3, 0, 1], [4, 0, 3], [1, 1, 4]]));
        expect(r.notes.map(noteWords)).toEqual([
            'B flat, Do: a minim, 2 beats', 'D, Mi: a crotchet, 1 beat', 'E flat, Fa: a dotted minim, 3 beats', 'B flat, High do: a semibreve, 4 beats',
        ]);
        expect(read(music(60, [[1, 0, 1], [4, 0, 2]]), { keyed: false }).notes.map(noteWords)).toEqual(['C: a crotchet, 1 beat', 'F: a minim, 2 beats']);
    });
});
