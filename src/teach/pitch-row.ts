// A tune written on the stave, read as Pitch shows a tune: its pitches in a row, one for each note that sounds.
//
// Practise the pitch (src/workspace/pitch-practice.ts) shows a tune's pitches without its rhythm, as Practise the rhythm
// shows its rhythm without its pitches. This is the music half. For each note of the tune, in order: the line or space
// it is written on; the pitch that is in the tune's key, as it is written under the note; the note it sounds; the scale
// point it is in the key (do is scale point 1, in any key), and the bell the lanes show for it (bellOf); and how far it
// is from the note before, in lines and spaces. Its octave is its line or space, so nothing of it is folded away: the
// bell alone says which note of the scale it is, as a bell does.
//
// A note held over a bar line is one note here, as it is one note sounded. A rest has no pitch and is left out, and how
// long each note lasts is not said: those are the tune's rhythm, which this row hides and does not lose, for the tune is
// only read.
//
// Pure: no page.

import { LOWEST_STEP, keyOfTune, midiOfStep, pitchNameOf, scalePointOfStep, spokenPitchOf, type StaveKey, type StaveTune } from '../notation/stave-board';
import { bellOf } from './lanes';
import { BELL_CARDS } from './pitch-cards';

/** A pitch of the stave in a key: where it is written, what it sounds, and how it is written and said. */
export interface RowPitch {
    /** The line or space: middle C is -2, the C above it 5. */
    readonly step: number;
    /** The note it sounds, as a MIDI number (60 is middle C). */
    readonly midi: number;
    /** As it is written under a note ("F♯"), and as a teacher says it ("F sharp"). */
    readonly written: string;
    readonly spoken: string;
}

/** One note of the row. */
export interface RowNote extends RowPitch {
    /** The beat of the tune it is struck on (the stave's first box is beat 0): which note of the tune it is. */
    readonly at: number;
    /** Its scale point in the tune's key: 1 (do) to 7 (ti). */
    readonly degree: number;
    /** Its bell: the card's id (do to ti, or do-high), and what the bell is called ("Do", "High do"). */
    readonly bell: string;
    readonly solfa: string;
    /** Lines and spaces up (above 0) or down (below 0) from the note before it, 0 for the same pitch again; null for the first note. */
    readonly move: number | null;
}

/** A tune's pitches in a row, and the do they are heard from. */
export interface PitchRow {
    /** What the key is called ("B♭") and how it is said ("B flat"). */
    readonly key: { readonly name: string; readonly spoken: string };
    /** The key's do on the stave: the lowest one from middle C up, the do every bell but the crowned one is counted from. */
    readonly do: RowPitch;
    readonly notes: readonly RowNote[];
}

const pitchAt = (step: number, key: StaveKey): RowPitch => ({ step, midi: midiOfStep(step, key), written: pitchNameOf(step, key), spoken: spokenPitchOf(step, key) });

/** What a bell is called, by its card's id. */
const BELL_NAMES: Readonly<Record<string, string>> = Object.fromEntries(Object.values(BELL_CARDS.cards).map((c) => [c.id, c.name]));

/** The lowest do the stave can show in a key: the key's do, an octave at a time up to middle C or above. */
export function doStepOf(key: StaveKey): number {
    let step = key.tonicStep;
    while (step < LOWEST_STEP) step += 7;
    return step;
}

/** The tune's pitches in a row: every note that sounds, in order, once. */
export function pitchRowOf(tune: StaveTune): PitchRow {
    const key = keyOfTune(tune);
    const notes: RowNote[] = [];
    let before: number | null = null;
    for (const n of [...tune.notes].sort((a, b) => a.at - b.at)) {
        if (n.step === null) continue;
        const bell = bellOf(n.step, key);
        notes.push({
            ...pitchAt(n.step, key), at: n.at, degree: scalePointOfStep(n.step, key).degree, bell, solfa: BELL_NAMES[bell],
            move: before === null ? null : n.step - before,
        });
        before = n.step;
    }
    return { key: { name: key.name, spoken: key.spoken }, do: pitchAt(doStepOf(key), key), notes };
}

/** How a note's move from the one before is said: "the same pitch again", "1 step higher", "2 steps lower". */
export function moveWords(move: number | null): string {
    if (move === null) return 'the first pitch';
    if (move === 0) return 'the same pitch again';
    const n = Math.abs(move);
    return `${n} step${n === 1 ? '' : 's'} ${move > 0 ? 'higher' : 'lower'}`;
}
