// Where each version of the app page is in the site, in words: what it calls itself, the way back from it, and the way
// across to its section's ready-made activities. See Song (/resource-creator/) is one of the start menu's four choices;
// each Create page (/resource-creator-<id>/) belongs to a section (Rhythm, Pitch, Notation), whose page on the start
// menu has two doors, Resources and Create. So the way back from a Create page is to its section, not to the menu, and
// its Resources are one step across. The Resources page uses the same table the other way round: the way across to its
// section's Create.
//
// Pure: names and addresses only. The page fills its app bar from it (index.tsx), and the Resources page its Create
// link (src/exercises/page.ts).

import { RESOURCE_SETS, type ResourceSet } from './resource-sets';

/** A section of the site that has a page of its own on the start menu (See Song's card opens the app itself). */
export type Section = 'rhythm' | 'pitch' | 'notation';

export const SECTION_NAMES: Readonly<Record<Section, string>> = { rhythm: 'Rhythm', pitch: 'Pitch', notation: 'Notation' };

/** The section each Create page belongs to. */
export const SECTION_OF: Readonly<Record<ResourceSet['id'], Section>> = {
    rhythm: 'rhythm', syllables: 'rhythm',
    pitch: 'pitch', handsigns: 'pitch',
    notation: 'notation', pitches: 'notation',
};

/** A link to another page of the site, as a picture card with a word under it. */
export interface PlaceLink {
    readonly href: string;
    /** The word under the card. */
    readonly word: string;
    /** What it does, for a screen reader and a pointer that rests on it: "Back to Rhythm". */
    readonly says: string;
    /** Where it goes, as the question asked before leaving work names it: "Go to Rhythm?". */
    readonly goesTo: string;
}

/** A version of the app page, as it presents itself. */
export interface Place {
    /** The section a Create page belongs to; null for See Song itself. */
    readonly section: Section | null;
    /** What the tab says. */
    readonly title: string;
    /** The way back: to the section's page, or from See Song to the start menu. */
    readonly back: PlaceLink;
    /** The way across to the section's ready-made activities; null for See Song, which has none. */
    readonly across: PlaceLink | null;
    /** A Create page's own heading and the line under it; null for See Song, whose views name themselves. */
    readonly heading: string | null;
    readonly helper: string | null;
    /** Which guide the Help button opens: See Song's, a board of cards', or the stave's. */
    readonly guide: 'seesong' | 'cards' | 'stave';
}

/** See Song's own title: the site's, since See Song is what a link to the site is about. */
export const SEE_SONG_TITLE = 'See Song — symbol karaoke maker';

const SEE_SONG: Place = {
    section: null,
    title: SEE_SONG_TITLE,
    back: { href: '/', word: 'Menu', says: 'Back to the start menu', goesTo: 'the start menu' },
    across: null,
    heading: null,
    helper: null,
    guide: 'seesong',
};

/** How a board is begun on each Create page, said under its heading. */
const helperOf = (set: ResourceSet): string => (set.id === 'notation'
    ? 'Write your tune on the stave, then press Make my video.'
    : set.timing === 'held'
        ? 'Choose how long the next card is held, press a card to put it in the next empty slot, then press Make my video.'
        : 'Press a card to put it in the next empty slot, then press Make my video.');

/**
 * The place of the version of the app an address names: `variant` is the <id> of /resource-creator-<id>/, or null for
 * See Song. An id with no cards behind it is no Create page (the page says so itself), so it has See Song's place: the
 * way back from it is the start menu.
 */
export function placeOf(variant: string | null): Place {
    const set = variant === null ? undefined : RESOURCE_SETS.find((s) => s.id === variant);
    if (!set) return SEE_SONG;
    const section = SECTION_OF[set.id];
    const name = SECTION_NAMES[section];
    return {
        section,
        title: `${name}: Create — See Song`,
        back: { href: `/#${section}`, word: name, says: `Back to ${name}`, goesTo: name },
        across: { href: `/resources/#${section}`, word: 'Resources', says: `${name} resources: ready-made activities`, goesTo: `${name} resources` },
        heading: `${name}: Create`,
        helper: helperOf(set),
        guide: set.id === 'notation' ? 'stave' : 'cards',
    };
}

/** What Create is, as the start menu says it under each section's Create door. */
export const CREATE_ABOUT = 'Make a board of your own and turn it into a video';

/**
 * The way across from a section's Resources page to its Create: the page the start menu's Create door opens, whose
 * own way across leads back here. (A section's other kind of card is one step on from there, by that page's switch.)
 */
export function createOf(section: Section): PlaceLink {
    const name = SECTION_NAMES[section];
    return { href: `/resource-creator-${section}/`, word: 'Create', says: `${name}: Create`, goesTo: `${name}: Create` };
}

/**
 * What a Create page says of a board that was made from another set's cards, so cannot be changed on this page: which
 * cards, by their kind's name. A kind that is already called cards ("Stave cards", "Pitch cards") is not called cards
 * twice, as it was. `set` is the board's set id, as its file names it; an id no set has is "other cards".
 */
export function madeFromOther(set: string): string {
    const other = RESOURCE_SETS.find((s) => s.id === set);
    const cards = other ? `the ${other.kind.replace(/ cards$/, '')} cards` : 'other cards';
    return `This board was made from ${cards}. Open it from those cards in Create to change its audio.`;
}

