// Cards: the pictures a Rhythm set is drawn with, and which sound each one stands for.
//
// A rhythm (src/music/rhythm.ts) says where the sounds fall and never what to draw. A
// card set is the other half: for each SHAPE of event (how many beats, where the
// sounds fall: `shapeOf`) it names the card that is shown for it. So the same rhythm can
// be drawn with the fruit characters now and with syllable cards later, and a set cannot
// be offered with a gap in it: asking for a shape a card set has no card for is an error
// that says which event and which shape.
//
// This file holds the names and what each card says, not the pictures: pure data, no
// page. The pictures are files, and whoever opens a set (the page-facing opener, or a
// test) supplies the bytes of each card by its id.

import { shapeOf, type Fraction, type RhythmEvent } from '../music/rhythm';

export interface Card {
    /** Names the card for good: lower-case words joined by hyphens. Also the name of its picture file. */
    readonly id: string;
    /** What it is called, for a list of cards and for a person using a screen reader. */
    readonly name: string;
    /** What it says or means in the rhythm: the syllables, or "a rest". */
    readonly says: string;
}

export interface CardSet {
    readonly id: string;
    readonly title: string;
    /** The card for each shape of event, by `shapeOf`. */
    readonly cards: Readonly<Record<string, Card>>;
}

/** The picture of one card, as the bytes of its file. */
export interface CardArt {
    readonly mime: 'image/jpeg' | 'image/png';
    readonly bytes: Uint8Array;
}

export class NoCardError extends Error {
    constructor(readonly setId: string, readonly eventId: string, readonly shape: string) {
        super(`The card set "${setId}" has no card for the event "${eventId}" (shape ${shape}), so this rhythm cannot be drawn with it.`);
        this.name = 'NoCardError';
    }
}

export class NoArtError extends Error {
    constructor(readonly cardId: string) {
        super(`No picture was supplied for the card "${cardId}".`);
        this.name = 'NoArtError';
    }
}

/** The card a set uses for an event, or a NoCardError saying which event and which shape had none. */
export function cardFor(set: CardSet, event: Pick<RhythmEvent, 'id' | 'beats' | 'onsets'>): Card {
    const shape = shapeOf(event);
    const card = Object.prototype.hasOwnProperty.call(set.cards, shape) ? set.cards[shape] : undefined;
    if (!card) throw new NoCardError(set.id, event.id, shape);
    return card;
}

/** One beat with the sounds at these places. */
const oneBeat = (onsets: readonly Fraction[]): string => shapeOf({ beats: 1, onsets });

/**
 * The fruit characters, the early years (EYFS) version of the rhythm syllables: one sound
 * a beat is Beet, two is Cherry, three (a triplet) is Pineapple, four is Avocado, and
 * a beat of silence is Shh.
 */
export const FRUIT_CARDS: CardSet = {
    id: 'fruit-eyfs',
    title: 'Fruit characters (early years)',
    cards: {
        [oneBeat([[0, 1]])]: { id: 'beet', name: 'Beet', says: 'ta' },
        [oneBeat([[0, 1], [1, 2]])]: { id: 'cherry', name: 'Cherry', says: 'ta di' },
        [oneBeat([[0, 1], [1, 3], [2, 3]])]: { id: 'pineapple', name: 'Pineapple', says: 'ta ki da' },
        [oneBeat([[0, 1], [1, 4], [1, 2], [3, 4]])]: { id: 'avocado', name: 'Avocado', says: 'ta ka di mi' },
        [oneBeat([])]: { id: 'shh', name: 'Shh', says: 'a rest' },
    },
};

/** Every card set there is. */
export const CARD_SETS: readonly CardSet[] = [FRUIT_CARDS];
