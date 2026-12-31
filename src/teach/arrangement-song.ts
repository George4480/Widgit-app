// The piece the empty Ensemble page offers to look at: a song a class sings, set out for five groups, so that a teacher
// sees a whole piece (two verses, each group with its own part) before building one. The song is "Mama don't allow", a
// traditional song in which each verse forbids something and the class does it all the same: clapping in the first verse
// here, stamping in the second. It runs for sixteen bars of 4/4 at 72 beats a minute: eight bars, sung twice.
//
//   Melody   what is sung, on the stave in C, heard as a xylophone: semiquavers and quavers, a note held over from one beat
//            into the next, short rests and three flat notes. Eight bars, twice.
//   Notes    the same melody made easy, on the stave and heard, quietly, as a soft organ that holds them: its long notes in
//            the lines that keep to whole beats and the white notes (G for three beats as a minim and a crotchet, E, then C
//            or D on the next bar's first beat); they rest through bars five and six. Eight bars, twice.
//   Chords   the root of each bar's chord, as bells: do in bars one to three, sol in bar four, do twice in bar five, fa
//            twice in bar six, sol in bar seven, do in bar eight. Eight bars, twice.
//   Claps    fruit characters: two claps (beats two and three) in each bar where the singing stops (bars two, four and
//            eight), a Shh on every other beat. Played once: they have finished when the first verse has.
//   Stamps   the claps' rhythm, written as notes on one line for a hand drum: they wait eight bars and come in for the
//            second verse.
//
// The words are not here: they have no lane yet. The parts are drawn with this app's own cards and stave, and played on
// its own sounds.
//
// The boards of the last four are written out as Create writes them and brought in as any board is (partOf), like the
// piece the tests are run on (arrangement-demo.ts). The melody comes from no board: no page of the app writes notes
// shorter than a beat on a stave yet, so it is written out here as the music it is. Pure: no page, no file.

import { parseArrangement, versionOf, type Arrangement, type Part } from '../music/arrangement';
import { BROKEN_VERSION, ofQuarters, type Alter, type BrokenNote, type BrokenTune } from '../music/pitch';
import { NEW_TUNE, write, type StaveTune } from '../notation/stave-board';
import type { BoardResource } from '../project/resources';
import { partOf } from './arrangement';
import { bellBoard, rhythmBoard } from './arrangement-demo';
import { staveMusicOf } from './compile-stave';

/** What the song is called, and so what its file is. */
export const SONG_TITLE = "Mama don't allow";
/** Beats a minute: the song's own walking pace. */
export const SONG_TEMPO = 72;
/** One verse: eight bars of four beats. */
export const VERSE_BEATS = 32;

// Lines and spaces of the stave, counted from its bottom line (E): middle C is two below it.
const G = 2, E = 0, D = -1, C = -2;

/** The notes of one verse: "G, G, E | C" three times (the second ends on D), with two bars' rest before the last. */
export function songTune(): StaveTune {
    const line = (last: number): readonly (readonly [number | null, number])[] => [[G, 2], [G, 1], [E, 1], [last, 1], [null, 1], [null, 1], [null, 1]];
    const rests: readonly (readonly [number | null, number])[] = Array.from({ length: 8 }, () => [null, 1] as const);
    let tune: StaveTune = { ...NEW_TUNE };
    let at = 0;
    for (const [step, beats] of [...line(C), ...line(D), ...rests, ...line(C)]) {
        tune = write(tune, at, step, beats);
        at += beats;
    }
    return tune;
}

/** A note of the melody, or a silence (null): its degree of the scale, below 0 for one a semitone lower; and how many quarters of a beat it lasts. */
type Sung = readonly [degree: number | null, quarters: number];

/** The line that is sung three times. Its third and fourth beats are written as one, for the note held from the one into the other. */
const LINE: readonly (readonly Sung[])[] = [[[5, 1], [5, 1], [5, 1], [5, 1]], [[5, 2], [5, 2]], [[5, 1], [5, 2], [5, 2], [5, 1], [3, 2]]];
/** One verse of the melody, a beat at a time (or two, as above); a number is so many beats of rest. */
const VERSE: readonly (readonly Sung[] | number)[] = [
    ...LINE, [[1, 2]], 3,
    ...LINE, [[2, 2]], 2, [[null, 2], [5, 2]],
    [[1, 2], [3, 2]], [[5, 2], [6, 2]], [[-7, 1], [-7, 1], [6, 1], [6, 1]], [[5, 1], [null, 1], [1, 2]],
    [[-3, 1], [1, 1], [-3, 2]], [[-3, 2], [1, 2]], [[-5, 1], [-5, 1], [-3, 2]], [[1, 2]],
    ...LINE, [[1, 2]], 3,
];

/** The melody, one verse of it: semiquavers and quavers, as it is sung. */
export function songMelody(): BrokenTune {
    const events = VERSE.map((beats, i) => {
        const id = `b${i + 1}`;
        if (typeof beats === 'number') return { id, degree: null, octave: 0, beats };
        const notes: BrokenNote[] = [];
        let at = 0;
        for (const [degree, lasts] of beats) {
            if (degree !== null) notes.push({ at: ofQuarters(at), lasts: ofQuarters(lasts), degree: Math.abs(degree), octave: 0, ...(degree < 0 ? { alter: -1 as Alter } : {}) });
            at += lasts;
        }
        return { id, beats: Math.ceil(at / 4), notes };
    });
    return { version: BROKEN_VERSION, id: 'melody', title: 'Melody', tempo: SONG_TEMPO, beatsPerBar: 4, countIn: 4, tonic: 60, events };
}

/** The chords' roots, a bar or half a bar each. */
const ROOTS: readonly (readonly [string, number])[] = [['do', 4], ['do', 4], ['do', 4], ['sol', 4], ['do', 2], ['do', 2], ['fa', 2], ['fa', 2], ['sol', 4], ['do', 4]];

// A bar that is sung through, and a bar where the singing stops after its first beat and the class answers.
const SUNG = ['shh', 'shh', 'shh', 'shh'], ANSWER = ['shh', 'beet', 'beet', 'shh'];
/** The answers of one verse: in bars two, four and eight. */
const ANSWERS: readonly string[] = [SUNG, ANSWER, SUNG, ANSWER, SUNG, SUNG, SUNG, ANSWER].flat();

/** The boards that four of its parts are made of, as Create would save them. */
export const songBoards = (): { readonly notes: BoardResource; readonly chords: BoardResource; readonly claps: BoardResource; readonly stamps: BoardResource } => ({
    notes: staveMusicOf(songTune(), { title: 'Notes', tempo: SONG_TEMPO, sound: 'organ' }),
    chords: bellBoard('Chords', ROOTS, 60, SONG_TEMPO),
    claps: rhythmBoard('rhythm', 'Claps', ANSWERS, 'clap', SONG_TEMPO),
    stamps: rhythmBoard('rhythm', 'Stamps', ANSWERS, 'drum', SONG_TEMPO),
});

/** The song: the melody, its long notes and the chords twice through, the claps in the first verse, the stamps in the second. */
export function songArrangement(id = 'example-song'): Arrangement {
    const boards = songBoards();
    // How loud each is: Loud, Medium or Quiet, as the page's "How loud" has them. The melody is what the class sings, so it
    // is over the others: with them all as loud as it is, the held organ covers it wherever the two play together.
    const placed = (part: Part, at: number, whenShorter: Part['entry']['whenShorter'], volume = 100): Part => ({ ...part, entry: { at, whenShorter }, sound: { ...part.sound, volume } });
    // The melody was brought in from no board: no page of the app writes notes shorter than a beat on a stave yet.
    const melody: Part = {
        id: 'part-1', name: 'Melody', from: null, music: { kind: 'pitch', definition: songMelody(), bars: true, tonal: 'key' },
        entry: { at: 0, whenShorter: 'ostinato' }, sound: { voice: 'xylophone', volume: 100, muted: false, solo: false }, shown: { as: 'stave', colours: false, names: false },
    };
    const parts = [
        melody,
        placed(partOf(boards.notes, { id: 'part-2', name: 'Notes' }), 0, 'ostinato', 30),
        placed(partOf(boards.chords, { id: 'part-3', name: 'Chords' }), 0, 'ostinato', 60),
        placed(partOf(boards.claps, { id: 'part-4', name: 'Claps' }), 0, 'once'),
        { ...placed(partOf(boards.stamps, { id: 'part-5', name: 'Stamps' }), VERSE_BEATS, 'once'), shown: { as: 'line' } as const },
    ];
    return parseArrangement({ version: versionOf({ parts }), id, title: SONG_TITLE, tempo: SONG_TEMPO, countIn: 4, time: 4, beat: true, parts });
}
