// The cards an area offers a teacher who is making a board of their own. Every area shares one production line
// (define the tiles, set their order, time them to a song, restyle, export); what differs is only the material it
// draws on, and that is this list: Rhythm now, Pitch's bells and Notation's symbols when they have cards.
//
// The cards are the ones the rhythm sets are drawn with (src/teach/cards.ts), not a second copy of them; the
// pictures are files, found by card id (src/workspace/card-art.ts). Pure data, no page.

import { inPentatonic, scalePointOf, type PitchEvent } from '../music/pitch';
import { shapeOf, type Fraction, type RhythmEvent } from '../music/rhythm';
import { FRUIT_CARDS, type Card } from './cards';
import { BELL_CARDS } from './pitch-cards';

export interface ResourceSet {
    /** The area it belongs to: the address says `/resource-creator-<id>/`. */
    readonly id: 'rhythm' | 'syllables' | 'pitch' | 'handsigns' | 'notation' | 'pitches';
    readonly title: string;
    /** What the finished project is called. */
    readonly boardTitle: string;
    /** How a card is timed: 'division' (it lasts one beat, split as CARD_BEATS says) or 'held' (it is a note held for as many beats as the teacher chooses). */
    readonly timing: 'division' | 'held';
    /** In the order the tray shows them. */
    readonly cards: readonly Card[];
    /** Each card has a second picture with no word under it (the card's id and "-bare" is its picture file), which the teacher can show instead. */
    readonly bare?: true;
    /** What the box that shows the word is called, where `bare` and it is no word: the fruit cards show their rhythm syllables, the stave cards a pitch. */
    readonly bareLabel?: string;
    /** What that box has beside it on the cards' own page: one of the words it shows or hides, as the cards write it. */
    readonly bareSign?: string;
    /** Which corner of a held card says how long it is held: the top left, unless the set's pictures need it elsewhere. */
    readonly badge?: 'top-left' | 'top-right';
    /** What the switch at the foot of the board calls these cards beside the section's other kinds: "Fruit characters", "Bells", … */
    readonly kind: string;
    /**
     * The section's other kinds of card. Each is a screen of its own (a board never mixes them), reached by the switch,
     * which names every kind in the order RESOURCE_SETS lists them, the same on each of their screens.
     */
    readonly others?: readonly ResourceSet['id'][];
}

/** The fruit cards in the order the rhythm teaches them: one sound a beat, two, three, four, then the rest. */
/**
 * The syllable cards (the owner's plain version of the same rhythm): each says how many sounds a beat holds and where
 * they fall, written out as the syllables; ta-a and ta-a-a-a are one sound held for two and four beats.
 */
const SYLLABLE_CARDS: readonly Card[] = [
    { id: 'ta', name: 'Ta', says: 'ta' },
    { id: 'ta-di', name: 'Ta di', says: 'ta di' },
    { id: 'ta-ka-di-mi', name: 'Ta ka di mi', says: 'ta ka di mi' },
    { id: 'ta-ka-di', name: 'Ta ka di', says: 'ta ka di' },
    { id: 'ta-di-mi', name: 'Ta di mi', says: 'ta di mi' },
    { id: 'ta-mi', name: 'Ta mi', says: 'ta mi' },
    { id: 'ta-a', name: 'Ta-a', says: 'ta-a (two beats)' },
    { id: 'ta-a-a-a', name: 'Ta-a-a-a', says: 'ta-a-a-a (four beats)' },
];

/** The hand signs for the notes, from do up to the high do . */
const HAND_CARDS: readonly Card[] = [
    { id: 'hand-do', name: 'Do', says: 'hand sign for do' },
    { id: 'hand-re', name: 'Re', says: 'hand sign for re' },
    { id: 'hand-mi', name: 'Mi', says: 'hand sign for mi' },
    { id: 'hand-fa', name: 'Fa', says: 'hand sign for fa' },
    { id: 'hand-sol', name: 'Sol', says: 'hand sign for sol' },
    { id: 'hand-la', name: 'La', says: 'hand sign for la' },
    { id: 'hand-ti', name: 'Ti', says: 'hand sign for ti' },
    { id: 'hand-do-high', name: 'High do', says: 'hand sign for do (high)' },
];

export const RHYTHM_RESOURCES: ResourceSet = {
    id: 'rhythm',
    title: 'Rhythm cards',
    boardTitle: 'My Rhythm board',
    timing: 'division',
    cards: Object.values(FRUIT_CARDS.cards),
    bare: true,
    bareLabel: 'Show the syllables',
    bareSign: 'ta di',
    kind: 'Fruit characters',
    others: ['syllables'],
};

/** The syllable cards, on a screen of their own: the fruit characters and the syllables are different ways of showing a rhythm, so a board never has both. */
export const SYLLABLE_RESOURCES: ResourceSet = {
    id: 'syllables',
    title: 'Syllable cards',
    boardTitle: 'My Syllable board',
    timing: 'division',
    cards: SYLLABLE_CARDS,
    kind: 'Syllables',
    others: ['rhythm'],
};

const BELLS: readonly Card[] = ['1:0', '2:0', '3:0', '4:0', '5:0', '6:0', '7:0', '1:1'].map((key) => BELL_CARDS.cards[key]);

/**
 * The bell cards and the hand signs from do up to the high do: each is one pitch, held for as long as the teacher chooses.
 * A rest is not offered (there is no card for one among them). The set was titled "Pitch cards", as the written note
 * cards were; it is "Bell cards" since the owner's word list of 22 December 2026, so no two sets share a name.
 */
export const PITCH_RESOURCES: ResourceSet = {
    id: 'pitch',
    title: 'Bell cards',
    boardTitle: 'My Pitch board',
    timing: 'held',
    cards: BELLS,
    kind: 'Bells',
    others: ['handsigns', 'pitches'],
};

/** The hand signs, on a screen of their own like the syllables: each is a pitch held for the length chosen, as a bell is. */
export const HAND_RESOURCES: ResourceSet = {
    id: 'handsigns',
    title: 'Hand sign cards',
    boardTitle: 'My Hand sign board',
    timing: 'held',
    bare: true,
    bareSign: 'do',
    cards: HAND_CARDS,
    kind: 'Hand signs',
    others: ['pitch', 'pitches'],
};

/**
 * The notes on the stave, from middle C (on a ledger line) up to the C above: drawn by the app (src/notation/stave.ts).
 * A note on the stave is a fixed pitch, so it is named by its pitch (C, D, E …) and filed by it (staff-c4 is middle C);
 * it sounds at that pitch (`CARD_PITCHES`).
 */
const STAFF_CARDS: readonly Card[] = [
    { id: 'staff-c4', name: 'C', says: 'C on the stave' },
    { id: 'staff-d4', name: 'D', says: 'D on the stave' },
    { id: 'staff-e4', name: 'E', says: 'E on the stave' },
    { id: 'staff-f4', name: 'F', says: 'F on the stave' },
    { id: 'staff-g4', name: 'G', says: 'G on the stave' },
    { id: 'staff-a4', name: 'A', says: 'A on the stave' },
    { id: 'staff-b4', name: 'B', says: 'B on the stave' },
    { id: 'staff-c5', name: 'High C', says: 'high C on the stave' },
];

/**
 * Notation's: the stave cards. Notation's Create writes its board on the stave itself (src/workspace/stave-maker.ts),
 * one box a beat, since the owner's mock-up of 20 December 2026; a board made from these cards before then still opens,
 * and its audio is made again from them. On a card the clef is on the left and the pitch at the bottom, so a held note's
 * length was said in its top-right corner, above the stave. The notes are black: a bell's colour is a scale point (do is
 * scale point 1, wherever the key puts it), and a note on a card is a pitch. Without its pitch a card shows the note alone.
 */
export const NOTATION_RESOURCES: ResourceSet = {
    id: 'notation',
    title: 'Stave cards',
    boardTitle: 'My Notation board',
    timing: 'held',
    bare: true,
    bareLabel: 'Show the pitch',
    badge: 'top-right',
    cards: STAFF_CARDS,
    kind: 'Stave cards',
};

/** The written note cards, middle C to the C above: the pitch's name alone, drawn by the app (src/notation/stave.ts, drawPitchCard). */
const PITCH_CARDS: readonly Card[] = [
    { id: 'pitch-c4', name: 'C', says: 'the pitch C' },
    { id: 'pitch-d4', name: 'D', says: 'the pitch D' },
    { id: 'pitch-e4', name: 'E', says: 'the pitch E' },
    { id: 'pitch-f4', name: 'F', says: 'the pitch F' },
    { id: 'pitch-g4', name: 'G', says: 'the pitch G' },
    { id: 'pitch-a4', name: 'A', says: 'the pitch A' },
    { id: 'pitch-b4', name: 'B', says: 'the pitch B' },
    { id: 'pitch-c5', name: 'High C', says: 'the pitch high C' },
];

/**
 * The written note cards, on a screen of their own (/resource-creator-pitches/): each held for the length chosen, which
 * is said in the top-left corner, in the band each card keeps free above its pitch. They were Notation's, paired with
 * the stave cards, and had no way in once Notation's board moved onto the stave. Since the owner's answer of 22 December
 * 2026 they are one of Pitch's kinds, called "Written note cards" apart from the bells' "Bell cards". The set's id, its
 * address, its cards' ids and its board's title are as they were, so a board saved from them opens as before.
 */
export const PITCH_CARD_RESOURCES: ResourceSet = {
    id: 'pitches',
    title: 'Written note cards',
    boardTitle: 'My Pitch card board',
    timing: 'held',
    cards: PITCH_CARDS,
    kind: 'Written note cards',
    others: ['pitch', 'handsigns'],
};

export const RESOURCE_SETS: readonly ResourceSet[] = [RHYTHM_RESOURCES, SYLLABLE_RESOURCES, PITCH_RESOURCES, HAND_RESOURCES, NOTATION_RESOURCES, PITCH_CARD_RESOURCES];

/** The set for an area's name, or undefined for one that has none (so an address cannot name a tray that is not there). */
export function resourceSetFor(id: string): ResourceSet | undefined {
    return RESOURCE_SETS.find((set) => set.id === id);
}

/**
 * What each Rhythm card means in time: it lasts one beat, and these are the places in that beat where the syllables
 * fall (ta; ta di; ta ki da; ta ka di mi; and Shh, a rest, has none). It is the same table `FRUIT_CARDS` is keyed by,
 * written the other way round, and a test holds the two together.
 */
export const CARD_BEATS: Readonly<Record<string, readonly Fraction[]>> = {
    beet: [[0, 1]],
    cherry: [[0, 1], [1, 2]],
    pineapple: [[0, 1], [1, 3], [2, 3]],
    avocado: [[0, 1], [1, 4], [1, 2], [3, 4]],
    shh: [],
    ta: [[0, 1]],
    'ta-di': [[0, 1], [1, 2]],
    'ta-ka-di-mi': [[0, 1], [1, 4], [1, 2], [3, 4]],
    'ta-ka-di': [[0, 1], [1, 4], [1, 2]],
    'ta-di-mi': [[0, 1], [1, 2], [3, 4]],
    'ta-mi': [[0, 1], [3, 4]],
    'ta-a': [[0, 1]],
    'ta-a-a-a': [[0, 1]],
};

/** How many beats a Rhythm card lasts, where it is not one: ta-a is held for two and ta-a-a-a for four. */
export const CARD_LENGTH: Readonly<Record<string, number>> = { 'ta-a': 2, 'ta-a-a-a': 4 };

/**
 * Which note of the scale each Pitch card (bell or hand sign) is (the card's id names it for good): the degree, 1 (do) to
 * 7 (ti), and the octave, 0 the tonic's own. A scale point has no pitch of its own: it sounds where the key puts do.
 */
export const CARD_NOTES: Readonly<Record<string, { readonly degree: number; readonly octave: number }>> = {
    do: { degree: 1, octave: 0 },
    re: { degree: 2, octave: 0 },
    mi: { degree: 3, octave: 0 },
    fa: { degree: 4, octave: 0 },
    sol: { degree: 5, octave: 0 },
    la: { degree: 6, octave: 0 },
    ti: { degree: 7, octave: 0 },
    'do-high': { degree: 1, octave: 1 },
    'hand-do': { degree: 1, octave: 0 },
    'hand-re': { degree: 2, octave: 0 },
    'hand-mi': { degree: 3, octave: 0 },
    'hand-fa': { degree: 4, octave: 0 },
    'hand-sol': { degree: 5, octave: 0 },
    'hand-la': { degree: 6, octave: 0 },
    'hand-ti': { degree: 7, octave: 0 },
    'hand-do-high': { degree: 1, octave: 1 },
};

/**
 * The pitch of each Notation card (a stave card or a pitch card), as a MIDI note number (60 is middle C): a note on the
 * stave is a fixed pitch, in no key, so it sounds the same whatever key a Pitch activity is in. Kept equal to the stave's
 * own table (`MIDI`, src/notation/stave.ts) by a unit test.
 */
export const CARD_PITCHES: Readonly<Record<string, number>> = {
    'staff-c4': 60,
    'staff-d4': 62,
    'staff-e4': 64,
    'staff-f4': 65,
    'staff-g4': 67,
    'staff-a4': 69,
    'staff-b4': 71,
    'staff-c5': 72,
    'pitch-c4': 60,
    'pitch-d4': 62,
    'pitch-e4': 64,
    'pitch-f4': 65,
    'pitch-g4': 67,
    'pitch-a4': 69,
    'pitch-b4': 71,
    'pitch-c5': 72,
};

/**
 * The card of `set` an event of a board's music is: the one that sounds that way. This is what the board's compiler does
 * (compile-board.ts) read backwards, so a board can be laid out again from its music. A rest is the Shh of the fruit
 * characters, and no card of any other set. Undefined where the set has no card for it.
 */
export function cardOfEvent(set: ResourceSet, event: RhythmEvent | PitchEvent): string | undefined {
    if (set.timing === 'held') {
        const e = event as PitchEvent;
        return set.cards.find((c) => {
            const point = Object.hasOwn(CARD_PITCHES, c.id) ? scalePointOf(60, CARD_PITCHES[c.id]) : CARD_NOTES[c.id];
            return !!point && point.degree === e.degree && point.octave === e.octave;
        })?.id;
    }
    const shape = shapeOf(event as RhythmEvent);
    return set.cards.find((c) => Object.hasOwn(CARD_BEATS, c.id) && shapeOf({ beats: CARD_LENGTH[c.id] ?? 1, onsets: CARD_BEATS[c.id] }) === shape)?.id;
}

/**
 * The degree of the scale a card is (1 do to 7 ti), or undefined where a card is no note (a rhythm card): a bell's or a
 * hand sign's own scale point, and a written note's in C major, the one key its eight pitches are the scale of.
 */
export function cardDegree(id: string): number | undefined {
    if (Object.hasOwn(CARD_NOTES, id)) return CARD_NOTES[id].degree;
    return Object.hasOwn(CARD_PITCHES, id) ? scalePointOf(60, CARD_PITCHES[id])?.degree : undefined;
}

/**
 * The cards of a set the pentatonic scale leaves out, in the set's order: fa and ti of the bells and the hand signs, F
 * and B of the notes written on C. None where the set's cards are not notes, so a set with none has no such scale to
 * offer.
 */
export function outsidePentatonic(set: ResourceSet): readonly Card[] {
    return set.cards.filter((card) => { const degree = cardDegree(card.id); return degree !== undefined && !inPentatonic(degree); });
}
