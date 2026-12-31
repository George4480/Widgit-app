// The piece the empty Ensemble page offers to look at: a song a class sings, set out for four groups, so that a teacher
// sees a whole piece (two verses, each group with its own part) before building one. The song is "Mama don't allow", a
// traditional song in which each verse forbids something and the class does it all the same: clapping in the first verse
// here, stamping in the second. It runs for sixteen bars of 4/4 at 72 beats a minute: eight bars, sung twice.
//
//   Notes    on the stave in C, heard as a xylophone: the long notes of the tune in the lines that keep to whole beats and
//            the white notes (G for three beats as a minim and a crotchet, E, then C or D on the next bar's first beat);
//            they rest through bars five and six. Eight bars, played twice.
//   Chords   the root of each bar's chord, as bells: do in bars one to three, sol in bar four, do twice in bar five, fa
//            twice in bar six, sol in bar seven, do in bar eight. Eight bars, played twice.
//   Claps    fruit characters: two claps (beats two and three) in each bar where the singing stops (bars two, four and
//            eight), a Shh on every other beat. Played once: they have finished when the first verse has.
//   Stamps   the claps' rhythm, written as notes on one line for a hand drum: they wait eight bars and come in for the
//            second verse.
//
// What is not here cannot be written yet: the tune itself moves in quarter beats and takes three flats, and the words
// have no lane. The parts are this app's own (its cards, its stave, its sounds); nothing is taken from a published edition.
//
// The four boards are written out as Create writes them and brought in as any board is (partOf), like the piece the
// tests are run on (arrangement-demo.ts). Pure: no page, no file.

import { parseArrangement, versionOf, type Arrangement, type Part } from '../music/arrangement';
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

/** The chords' roots, a bar or half a bar each. */
const ROOTS: readonly (readonly [string, number])[] = [['do', 4], ['do', 4], ['do', 4], ['sol', 4], ['do', 2], ['do', 2], ['fa', 2], ['fa', 2], ['sol', 4], ['do', 4]];

// A bar that is sung through, and a bar where the singing stops after its first beat and the class answers.
const SUNG = ['shh', 'shh', 'shh', 'shh'], ANSWER = ['shh', 'beet', 'beet', 'shh'];
/** The answers of one verse: in bars two, four and eight. */
const ANSWERS: readonly string[] = [SUNG, ANSWER, SUNG, ANSWER, SUNG, SUNG, SUNG, ANSWER].flat();

/** The four boards the song is made of, as Create would save them. */
export const songBoards = (): { readonly notes: BoardResource; readonly chords: BoardResource; readonly claps: BoardResource; readonly stamps: BoardResource } => ({
    notes: staveMusicOf(songTune(), { title: 'Notes', tempo: SONG_TEMPO, sound: 'xylophone' }),
    chords: bellBoard('Chords', ROOTS, 60, SONG_TEMPO),
    claps: rhythmBoard('rhythm', 'Claps', ANSWERS, 'clap', SONG_TEMPO),
    stamps: rhythmBoard('rhythm', 'Stamps', ANSWERS, 'drum', SONG_TEMPO),
});

/** The song: the notes and the chords twice through, the claps in the first verse, the stamps in the second. */
export function songArrangement(id = 'example-song'): Arrangement {
    const boards = songBoards();
    const placed = (part: Part, at: number, whenShorter: Part['entry']['whenShorter']): Part => ({ ...part, entry: { at, whenShorter } });
    const parts = [
        placed(partOf(boards.notes, { id: 'part-1', name: 'Notes' }), 0, 'ostinato'),
        placed(partOf(boards.chords, { id: 'part-2', name: 'Chords' }), 0, 'ostinato'),
        placed(partOf(boards.claps, { id: 'part-3', name: 'Claps' }), 0, 'once'),
        { ...placed(partOf(boards.stamps, { id: 'part-4', name: 'Stamps' }), VERSE_BEATS, 'once'), shown: { as: 'line' } as const },
    ];
    return parseArrangement({ version: versionOf({ parts }), id, title: SONG_TITLE, tempo: SONG_TEMPO, countIn: 4, time: 4, beat: true, parts });
}
