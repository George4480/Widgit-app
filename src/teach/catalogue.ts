// The Rhythm sets there are. Data, easy to change: each is a rhythm (src/music/rhythm.ts), the
// card set it is drawn with (src/teach/cards.ts), and the words the library page shows for it.
//
// The first sets are drawn with the fruit characters, the early years (EYFS) version of the
// rhythm syllables: Beet (one sound a beat, ta), Cherry (two, ta di), Pineapple (three, the
// triplet, ta ki da), Avocado (four, ta ka di mi) and Shh (a beat of silence). Each runs for
// four beats of count-in and then 8 to 16 beats, so 10 to 17 seconds. Whether Shh belongs in
// the early years sets is for the owner to say, which is why it is in one set only
// ("Beet, Cherry and Shh"): that set can change or go without touching the other two.
//
// Pure data: nothing here touches the page.

import { RHYTHM_VERSION, type Fraction, type RhythmDefinition, type RhythmEvent } from '../music/rhythm';
import { cardFor, FRUIT_CARDS, type Card, type CardSet } from './cards';

export interface RhythmSetInfo {
    /** Names the set in the address (`/seesong/?set=<id>`): the rhythm's own id. */
    readonly id: string;
    readonly title: string;
    /** One line for the library page: what the set is for. */
    readonly about: string;
    /** Which version of the syllables it is drawn with, as the library page says it. */
    readonly version: string;
    readonly cards: CardSet;
    readonly definition: RhythmDefinition;
}

/** The early years version, as the library page names it. */
export const EARLY_YEARS = 'Early years (EYFS)';

const BEAT: Fraction[] = [[0, 1]];
const TWO: Fraction[] = [[0, 2], [1, 2]];
const THREE: Fraction[] = [[0, 3], [1, 3], [2, 3]];
const FOUR: Fraction[] = [[0, 4], [1, 4], [2, 4], [3, 4]];

type Fruit = 'beet' | 'cherry' | 'pineapple' | 'avocado' | 'shh';
const SOUNDS: Record<Fruit, Fraction[]> = { beet: BEAT, cherry: TWO, pineapple: THREE, avocado: FOUR, shh: [] };

/** One event for each fruit named, a beat each, named by its place and not by its card, so the names stay when the cards change. */
const beats = (...fruits: Fruit[]): RhythmEvent[] => fruits.map((fruit, i) => ({ id: `beat-${i + 1}`, beats: 1, onsets: SOUNDS[fruit] }));

const define = (id: string, title: string, tempo: number, fruits: Fruit[]): RhythmDefinition => ({
    version: RHYTHM_VERSION, id, title, tempo, beatsPerBar: 4, countIn: 4, events: beats(...fruits),
});

export const RHYTHM_SETS: readonly RhythmSetInfo[] = [
    {
        id: 'meet-the-fruits',
        title: 'Meet the fruits',
        about: 'Each fruit counts the sounds in a beat: Beet one, Cherry two, Pineapple three, Avocado four. Twice through.',
        version: EARLY_YEARS,
        cards: FRUIT_CARDS,
        definition: define('meet-the-fruits', 'Meet the fruits', 70, [
            'beet', 'cherry', 'pineapple', 'avocado',
            'beet', 'cherry', 'pineapple', 'avocado',
        ]),
    },
    {
        id: 'beet-cherry-shh',
        title: 'Beet, Cherry and Shh',
        about: 'Patterns of Beet, Cherry and Shh, each four beats and ending on a beat of silence, to clap along to.',
        version: EARLY_YEARS,
        cards: FRUIT_CARDS,
        definition: define('beet-cherry-shh', 'Beet, Cherry and Shh', 80, [
            'beet', 'beet', 'cherry', 'shh',
            'beet', 'cherry', 'beet', 'shh',
            'cherry', 'cherry', 'beet', 'shh',
            'beet', 'beet', 'beet', 'shh',
        ]),
    },
    {
        id: 'all-four-fruits',
        title: 'All four fruits',
        about: 'Four-beat patterns that mix Beet, Cherry, Pineapple and Avocado.',
        version: EARLY_YEARS,
        cards: FRUIT_CARDS,
        definition: define('all-four-fruits', 'All four fruits', 70, [
            'beet', 'cherry', 'pineapple', 'avocado',
            'avocado', 'pineapple', 'cherry', 'beet',
            'cherry', 'cherry', 'avocado', 'beet',
            'pineapple', 'beet', 'pineapple', 'beet',
        ]),
    },
];

/** The set called this in an address, if there is one. */
export function findSet(id: string): RhythmSetInfo | undefined {
    return RHYTHM_SETS.find((s) => s.id === id);
}

/** Each different card a set uses, in the order they first appear: the pictures to fetch before it can be made. */
export function cardsUsedBy(info: RhythmSetInfo): Card[] {
    const seen = new Set<string>();
    const used: Card[] = [];
    for (const event of info.definition.events) {
        const card = cardFor(info.cards, event);
        if (!seen.has(card.id)) { seen.add(card.id); used.push(card); }
    }
    return used;
}
