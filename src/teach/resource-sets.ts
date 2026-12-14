// The cards an area offers a teacher who is making a board of their own. Every area shares one production line
// (define the tiles, set their order, time them to a song, restyle, export); what differs is only the material it
// draws on, and that is this list: Rhythm now, Pitch's bells and Notation's symbols when they have cards.
//
// The cards are the ones the rhythm sets are drawn with (src/teach/cards.ts), not a second copy of them; the
// pictures are files, found by card id (src/workspace/card-art.ts). Pure data, no page.

import { FRUIT_CARDS, type Card } from './cards';

export interface ResourceSet {
    /** The area it belongs to: the address says `?make=<id>`. */
    readonly id: 'rhythm';
    readonly title: string;
    /** In the order the tray shows them. */
    readonly cards: readonly Card[];
}

/** The fruit cards in the order the rhythm teaches them: one sound a beat, two, three, four, then the rest. */
export const RHYTHM_RESOURCES: ResourceSet = {
    id: 'rhythm',
    title: 'Rhythm cards',
    cards: Object.values(FRUIT_CARDS.cards),
};

export const RESOURCE_SETS: readonly ResourceSet[] = [RHYTHM_RESOURCES];

/** The set for an area's name, or undefined for one that has none (so an address cannot name a tray that is not there). */
export function resourceSetFor(id: string): ResourceSet | undefined {
    return RESOURCE_SETS.find((set) => set.id === id);
}
