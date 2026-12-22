// A board of cards, read as the stave draws it.
//
// Pitch's Create makes a board from cards: bells or hand signs, which are scale points heard where the key puts do, or
// written note cards, which are pitches with no do at all. Its music (src/music/pitch.ts) says each note's scale point and
// how many beats it is held. This is the reading of that music as a tune the stave can draw (FreeTune,
// src/notation/stave-board.ts), for "See it on the stave" and for the lanes of a board of bells. Nothing is made up on
// the way (docs/cohesion.md, stage C):
//
// - A board has no bars. Its music says four beats in a bar because the format wants a number and the maker wrote 4:
//   nobody chose it. So the tune has no time, and the stave draws it with no time signature and no bar lines.
// - Bells and hand signs are written in the key do is on, with that key's signature, every note on the line or space
//   its pitch has. The stave here writes keys of up to two sharps or flats; a board in any other key is not written in a
//   nearer one. It is refused, in words that say which key it is in and which keys can be shown.
// - Written note cards have no do. They are drawn where they are written, with no key signature (their pitches have no
//   sharps or flats), and nothing is said of do or of scale points: the music files them under C because it must file
//   them under something, and that is not a key anyone chose.
//
// Pure: no page.

import { KEYS, SOLFEGE, keyName, type PitchDefinition } from '../music/pitch';
import {
    DRAWN_HIGHEST, DRAWN_LOWEST, FREE, NOTE_NAMES, STAVE_KEYS, headKindOf, pitchNameOf, spokenPitchOf,
    type FreeTune, type StaveKey, type TuneNote,
} from '../notation/stave-board';
import { BELL_CARDS, noteKey } from './pitch-cards';

/** The key the stave writes for a do on `tonic` (a MIDI note): the one of its keys on the same pitch, in any octave. */
export const staveKeyFor = (tonic: number): StaveKey | undefined => STAVE_KEYS.find((k) => (((k.tonic - tonic) % 12) + 12) % 12 === 0);

/** How many sharps (above 0) or flats (below 0) each major key has, by the semitones its do is above C. */
const SIGNATURES = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5] as const;
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'] as const;
/** A major key's signature in words: "three flats", "one sharp", "no sharps or flats". */
export function signatureWords(tonic: number): string {
    const n = SIGNATURES[((tonic % 12) + 12) % 12];
    if (n === 0) return 'no sharps or flats';
    const many = Math.abs(n);
    return `${COUNT_WORDS[many]} ${n > 0 ? 'sharp' : 'flat'}${many === 1 ? '' : 's'}`;
}

/** Words in a list a teacher reads: "B flat, C, D or F". */
const orList = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`);

/** The keys a board of bells or hand signs can be made in (KEYS) that the stave writes, as a teacher says them. */
export const KEYS_ON_STAVE: readonly string[] = KEYS.filter((k) => staveKeyFor(k) !== undefined).map(keyName);

/** A note of a board as the stave writes it. */
export interface BoardNote {
    /** The beat it is struck on (the board's first beat is 0), and the beats it is held. */
    readonly at: number;
    readonly beats: number;
    /** Its line or space: middle C is -2. */
    readonly step: number;
    /** Its pitch as it is written under the note ("F♯") and as a teacher says it ("F sharp"). */
    readonly written: string;
    readonly spoken: string;
    /** The note it is written as, by its length: "crotchet", "minim", "dotted minim", "semibreve". */
    readonly note: string;
    /** Its scale point's name ("Do", "High do"), where the board has a do; null for a written note card. */
    readonly solfa: string | null;
}

export type BoardOnStave =
    | {
        readonly ok: true;
        readonly tune: FreeTune;
        /** Where do is, where the board has one: as written ("B♭") and as said ("B flat"). Null for written note cards. */
        readonly doOn: { readonly written: string; readonly spoken: string } | null;
        /** The notes that sound, in order (a rest is drawn and is not listed). */
        readonly notes: readonly BoardNote[];
        /** How many beats the board lasts. */
        readonly beats: number;
    }
    | { readonly ok: false; readonly why: string };

/**
 * A board's music as a tune the stave draws.
 *
 * `keyed`: its cards are scale points in a key (bells, hand signs); false for written note cards, which have no do.
 * `colours`: draw each note head in its scale point's bell colour. Only a keyed board has scale points, so it is never
 * on for written note cards.
 */
export function boardOnStave(music: Pick<PitchDefinition, 'tonic' | 'events'>, look: { readonly keyed: boolean; readonly colours?: boolean }): BoardOnStave {
    // Written note cards are filed under C, the key with no sharps or flats, so each is on its own line or space.
    const key = staveKeyFor(music.tonic);
    if (!key) {
        return {
            ok: false,
            why: `Do is on ${keyName(music.tonic)}, a key of ${signatureWords(music.tonic)}. The stave here writes keys of up to two sharps or flats, `
                + `so it cannot write this board: choose ${orList(KEYS_ON_STAVE)} for Key.`,
        };
    }
    // The line or space do is on: the key's own, as many octaves up as the board's do is above it.
    const doStep = key.tonicStep + 7 * Math.round((music.tonic - key.tonic) / 12);
    const notes: TuneNote[] = [];
    const listed: BoardNote[] = [];
    let at = 0;
    for (const e of music.events) {
        if (e.degree === null) {
            notes.push({ at, beats: e.beats, step: null });
        } else {
            const step = doStep + (e.degree - 1) + 7 * e.octave;
            if (step < DRAWN_LOWEST || step > DRAWN_HIGHEST) {
                return {
                    ok: false,
                    why: `A note of this board lies ${step < DRAWN_LOWEST ? 'below' : 'above'} what the stave here draws: from the B under middle C to the F on the top line.`,
                };
            }
            notes.push({ at, beats: e.beats, step });
            // The scale point as its bell is called ("Do", "High do"); one with no bell of its own, by its syllable.
            const syllable = SOLFEGE[e.degree - 1];
            const named = BELL_CARDS.cards[noteKey(e)]?.name ?? (e.octave > 0 ? `High ${syllable}` : syllable.charAt(0).toUpperCase() + syllable.slice(1));
            listed.push({
                at, beats: e.beats, step, written: pitchNameOf(step, key), spoken: spokenPitchOf(step, key), note: NOTE_NAMES[headKindOf(e.beats)],
                solfa: look.keyed ? named : null,
            });
        }
        at += e.beats;
    }
    return {
        ok: true,
        tune: { time: FREE, key, colours: look.keyed && look.colours === true, names: true, notes },
        doOn: look.keyed ? { written: pitchNameOf(doStep, key), spoken: spokenPitchOf(doStep, key) } : null,
        notes: listed,
        beats: at,
    };
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * What the view of a board on the stave says of it, over the stave: how much there is, where do is and that it is the
 * Key chosen for the video's sound (a board with no do says nothing of one), and why the stave has no time signature and
 * no bar lines, so that their absence is not taken for a fault.
 */
export function boardSummary(read: Extract<BoardOnStave, { ok: true }>): string {
    const much = `${count(read.notes.length, 'note')}, ${count(read.beats, 'beat')}`;
    const where = read.doOn ? `${much}, with do on ${read.doOn.spoken}: the Key in Audio.` : `${much}, each where its card writes it.`;
    return `The notes of your board on the stave: ${where} A board of cards has no bars, so the stave has no time signature and no bar lines, `
        + 'and a note held over the end of a line is tied.';
}

/** A note of the board as it is read out, in the list beside the stave: "B flat, Do: a minim, 2 beats". */
export const noteWords = (n: BoardNote): string => `${n.spoken}${n.solfa ? `, ${n.solfa}` : ''}: a ${n.note}, ${count(n.beats, 'beat')}`;
