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

/**
 * The section each Create page belongs to. The written note cards (`pitches`) are Pitch's, beside the bells and the hand
 * signs, since the owner's answer of 22 December 2026; they were Notation's while the stave cards had a tray.
 */
export const SECTION_OF: Readonly<Record<ResourceSet['id'], Section>> = {
    rhythm: 'rhythm', syllables: 'rhythm',
    pitch: 'pitch', handsigns: 'pitch', pitches: 'pitch',
    notation: 'notation',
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
    /** A Create page's own words where See Song's speak of songs, tiles and recorded timings; null for See Song. */
    readonly words: CreateWords | null;
}

/**
 * What a Create page asks and says in its own words. The page is See Song's, so its questions spoke of "your current
 * song", "tiles" and "recorded timings", none of which a board of cards or a tune on the stave has.
 */
export interface CreateWords {
    /** Start Over: the hint on its button, the question, and what is said under it. */
    readonly startOver: { readonly hint: string; readonly title: string; readonly message: string };
    /** Clear, on the board's rail: the question, what is said under it for that many cards, and the button that does it. */
    readonly clear: { readonly title: string; readonly message: (count: number) => string; readonly confirmText: string };
    /** Delete, on the board's rail: the hint on its button, which on See Song's page speaks of a tile. */
    readonly remove: { readonly hint: string };
    /** The panel that adds a picture of the person's own: its name, and what it says the picture is and is not. */
    readonly ownPicture: { readonly name: string; readonly about: string };
}

/** A Create page's words for the thing it makes: a tune on the stave, a board anywhere else. */
function createWords(thing: 'board' | 'tune'): CreateWords {
    return {
        startOver: {
            hint: `Start a new ${thing}`,
            title: `🔄 Start a new ${thing}?`,
            message: `This clears your ${thing} and its video. Save it first to keep it.`,
        },
        clear: {
            title: '🗑️ Clear all cards on this page?',
            message: (count) => (count === 1 ? 'This takes the one card off this page.' : `This takes all ${count} cards off this page.`),
            confirmText: 'Clear cards',
        },
        remove: { hint: 'Delete selected card' },
        ownPicture: {
            name: 'Add your own picture',
            about: 'Add a picture from your device to the board: a photo, a symbol, anything. It stays on your device. '
                + 'It is on the board, but it is not one of the video\'s cards. You can choose several pictures at once.',
        },
    };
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
    words: null,
};

/** How a board is begun on each Create page, said under its heading. */
const helperOf = (set: ResourceSet): string => (set.id === 'notation'
    ? 'Write your tune on the stave, then press Video.'
    : set.timing === 'held'
        ? 'Choose how long the next card is held, press a card to put it in the next empty slot, then press Video.'
        : 'Press a card to put it in the next empty slot, then press Video.');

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
        words: createWords(set.id === 'notation' ? 'tune' : 'board'),
    };
}

/** The Ensemble page, where parts are put together in a piece. */
export const ENSEMBLE = '/ensemble/';
/**
 * The name of the tab that the Ensemble page is in, for as long as it is: a board sent from a Create page goes to that tab,
 * and not to one more for each (src/workspace/ensemble-tab.ts).
 */
export const ENSEMBLE_TAB = 'seesong-ensemble';

/**
 * How the address of a Create page says that a part of a piece is open on it (src/teach/part-open.ts). It says no more
 * than that: which part, and its music, are in the tab's own storage.
 */
export const PART_HASH = '#part';

/**
 * A Create page with a part of a piece open on it, `name` being what the part is called there. It was opened from its
 * piece and goes back to it, so that is the way back; the section's activities are no step from here. The page is the
 * same page otherwise, and its guide is the same guide.
 */
export function withPart(place: Place, name: string): Place {
    return {
        ...place,
        title: `${name} — ${place.title}`,
        back: { href: ENSEMBLE, word: 'Ensemble', says: 'Back to Ensemble', goesTo: 'Ensemble' },
        across: null,
        helper: 'Change the part, then press Update.',
        words: place.words && {
            ...place.words,
            // Without its name: the page puts this question's title in as markup, and the name is whatever a teacher typed.
            startOver: { hint: 'Start this part again', title: '🔄 Start this part again?', message: 'This puts the part back as it came here, or as you last sent it, and clears its video.' },
        },
    };
}

/** What Create is, as the start menu says it under each section's Create door: Notation's is a tune written on the stave. */
export const CREATE_ABOUT: Readonly<Record<Section, string>> = {
    rhythm: 'Make a board of your own and turn it into a video',
    pitch: 'Make a board of your own and turn it into a video',
    notation: 'Write a tune of your own on the stave and turn it into a video',
};

/**
 * The way across from a section's Resources page to its Create: the page the start menu's Create door opens, whose
 * own way across leads back here. (A section's other kind of card is one step on from there, by that page's switch.)
 */
export function createOf(section: Section): PlaceLink {
    const name = SECTION_NAMES[section];
    return { href: `/resource-creator-${section}/`, word: 'Create', says: `${name}: Create`, goesTo: `${name}: Create` };
}

/** What a Create page says of a board it cannot change: the words before a link, the link, and the words after it. */
export interface ElsewhereNote {
    readonly before: string;
    /** The page the board can be changed on, and the word that is the link to it; null where no page is known. */
    readonly link: { readonly href: string; readonly word: string; readonly goesTo: string } | null;
    readonly after: string;
    /** The whole sentence, as it is read out. */
    readonly says: string;
}

/**
 * What a Create page says of a board that was made from another set's cards, so cannot be changed on this page: the
 * page it was made on, by the name that page gives itself, the kind of card, and a link there. It named only the
 * cards ("made from the Bells cards") and had no link. `set` is the board's set id, as its file names it; an id no set
 * has names no page, so it has no link.
 */
export function madeFromOther(set: string): ElsewhereNote {
    const other = RESOURCE_SETS.find((s) => s.id === set);
    if (!other) {
        const says = 'This board was made from other cards. Open it from those cards in Create to change its audio.';
        return { before: says, link: null, after: '', says };
    }
    const page = `${SECTION_NAMES[SECTION_OF[other.id]]}: Create`;
    const before = `This board was made in ${page}, with ${other.kind}. Open it `, word = 'there', after = ' to change its audio.';
    return { before, link: { href: `/resource-creator-${other.id}/`, word, goesTo: page }, after, says: before + word + after };
}

