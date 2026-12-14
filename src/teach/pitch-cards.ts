// The bell cards: the pictures a Pitch set is drawn with, one for each note of the scale.
//
// The partner of the fruit cards (cards.ts) for pitch. A tune (src/music/pitch.ts) says which degree of the
// scale is sung in which octave and never what to draw; a card set names the card shown for each. Do and the
// high do are two cards (the same syllable, a crown on the higher), a rest is the Shh card the Rhythm sets
// already use. Pure data, no page: the pictures are files, supplied by whoever opens a set.

import type { PitchEvent } from '../music/pitch';
import { NoCardError, type Card, type CardSet } from './cards';

/** The key a card is found by: "degree:octave" ("1:0" is do, "1:1" the high do), or "rest". */
export const noteKey = (event: Pick<PitchEvent, 'degree' | 'octave'>): string => (event.degree === null ? 'rest' : `${event.degree}:${event.octave}`);

const bell = (id: string, name: string): Card => ({ id, name, says: name.toLowerCase() });

/** The owner's bell characters: do red, re orange, mi yellow, fa green, sol teal, la violet, ti pink, and a crowned high do. */
export const BELL_CARDS: CardSet = {
    id: 'bells',
    title: 'Bell characters',
    cards: {
        '1:0': bell('do', 'Do'),
        '2:0': bell('re', 'Re'),
        '3:0': bell('mi', 'Mi'),
        '4:0': bell('fa', 'Fa'),
        '5:0': bell('sol', 'Sol'),
        '6:0': bell('la', 'La'),
        '7:0': bell('ti', 'Ti'),
        '1:1': { id: 'do-high', name: 'High do', says: 'do' },
        rest: { id: 'shh', name: 'Shh', says: 'a rest' },
    },
};

/** The card a set uses for a note, or a NoCardError saying which event had none. */
export function cardForNote(set: CardSet, event: Pick<PitchEvent, 'id' | 'degree' | 'octave'>): Card {
    const key = noteKey(event);
    const card = Object.prototype.hasOwnProperty.call(set.cards, key) ? set.cards[key] : undefined;
    if (!card) throw new NoCardError(set.id, event.id, key);
    return card;
}
