// Where each version of the app page is in the site (src/teach/place.ts): its name, the way back, and the way across
// to its section's Resources. The addresses are checked against the two pages that read them: the start menu's views
// (src/hub/views.ts) and the Resources page's routes (src/exercises/route.ts), so a link cannot name a place that is
// not there, or land on another section's.

import { describe, expect, it } from 'vitest';
import { routeOf } from '../../src/exercises/route';
import { TITLES, viewFor } from '../../src/hub/views';
import { CREATE_ABOUT, PART_HASH, SECTION_NAMES, SECTION_OF, SEE_SONG_TITLE, createOf, madeFromOther, placeOf, withPart, type Section } from '../../src/teach/place';
import { RESOURCE_SETS } from '../../src/teach/resource-sets';

const hashOf = (href: string) => new URL(href, 'https://site.example').hash;
const pathOf = (href: string) => new URL(href, 'https://site.example').pathname;
const SECTIONS: readonly Section[] = ['rhythm', 'pitch', 'notation'];

describe('placeOf: See Song itself', () => {
    it('goes back to the start menu, has no Resources of its own, and keeps the site\'s title and its own guide', () => {
        const p = placeOf(null);
        expect(p.section).toBeNull();
        expect(p.back).toEqual({ href: '/', word: 'Menu', says: 'Back to the start menu', goesTo: 'the start menu' });
        expect(viewFor(hashOf(p.back.href))).toBe('menu');
        expect(p.across).toBeNull();
        expect(p.title).toBe(SEE_SONG_TITLE);
        expect(p.title, 'the title the start menu shows for the site').toBe(TITLES.menu);
        expect(p.heading).toBeNull();
        expect(p.helper).toBeNull();
        expect(p.guide).toBe('seesong');
        expect(p.words, 'See Song keeps its own questions').toBeNull();
    });

    it('is the place of an address that names no cards, so the way back from it is still the menu', () => {
        for (const id of ['', 'bells', 'Rhythm', 'rhythm ', 'constructor', 'toString']) expect(placeOf(id), JSON.stringify(id)).toBe(placeOf(null));
    });
});

describe('placeOf: a Create page', () => {
    it('gives every card set a section, and every section its sets', () => {
        expect(Object.keys(SECTION_OF).sort()).toEqual(RESOURCE_SETS.map((s) => s.id).sort());
        expect([...new Set(Object.values(SECTION_OF))].sort()).toEqual([...SECTIONS].sort());
        // The written note cards are Pitch's since 22 December 2026; only the stave is Notation's.
        expect(SECTION_OF).toEqual({ rhythm: 'rhythm', syllables: 'rhythm', pitch: 'pitch', handsigns: 'pitch', pitches: 'pitch', notation: 'notation' });
    });

    for (const set of RESOURCE_SETS) {
        it(`${set.id}: back to its section's page, across to that section's Resources, named as its section's Create`, () => {
            const section = SECTION_OF[set.id];
            const name = SECTION_NAMES[section];
            const p = placeOf(set.id);
            expect(p.section).toBe(section);
            // The way back is the section's own page on the start menu, which that page shows for this address.
            expect(p.back).toEqual({ href: `/#${section}`, word: name, says: `Back to ${name}`, goesTo: name });
            expect(pathOf(p.back.href)).toBe('/');
            expect(viewFor(hashOf(p.back.href)), 'the start menu shows this section').toBe(section);
            // The way across is that section's activities: the Resources page reads the same area from the address.
            expect(p.across).toEqual({ href: `/resources/#${section}`, word: 'Resources', says: `${name} resources: ready-made activities`, goesTo: `${name} resources` });
            expect(pathOf(p.across!.href)).toBe('/resources/');
            expect(routeOf(hashOf(p.across!.href)), 'the Resources page opens this section\'s activities').toEqual({ area: section });
            // Its name: the section's, as the start menu's tab says it, then the door it is behind.
            expect(p.title).toBe(`${name}: Create — See Song`);
            expect(TITLES[section]).toBe(`${name} — See Song`);
            expect(p.heading).toBe(`${name}: Create`);
        });
    }

    it('says how a board is begun: by pressing a card, after choosing a length where a card is held, or on the stave', () => {
        const helpers = Object.fromEntries(RESOURCE_SETS.map((s) => [s.id, placeOf(s.id).helper]));
        const press = 'Press a card to put it in the next empty slot, then press Video.';
        const held = 'Choose how long the next card is held, press a card to put it in the next empty slot, then press Video.';
        expect(helpers).toEqual({
            rhythm: press, syllables: press, pitch: held, handsigns: held, pitches: held,
            notation: 'Write your tune on the stave, then press Video.',
        });
        // Only a set whose cards are held is told to choose a length; the stave has its own way.
        for (const s of RESOURCE_SETS) expect(/how long/.test(placeOf(s.id).helper!), s.id).toBe(s.timing === 'held' && s.id !== 'notation');
    });

    it('opens the guide of what the page makes: the stave\'s for Notation, a board of cards\' for every other', () => {
        expect(Object.fromEntries(RESOURCE_SETS.map((s) => [s.id, placeOf(s.id).guide])))
            .toEqual({ rhythm: 'cards', syllables: 'cards', pitch: 'cards', handsigns: 'cards', notation: 'stave', pitches: 'cards' });
    });
});

describe('createOf: the way across from a section\'s Resources to its Create', () => {
    it('is the page the start menu\'s Create door opens, named as that page names itself', () => {
        expect(Object.fromEntries(SECTIONS.map((section) => [section, createOf(section)]))).toEqual({
            rhythm: { href: '/resource-creator-rhythm/', word: 'Create', says: 'Rhythm: Create', goesTo: 'Rhythm: Create' },
            pitch: { href: '/resource-creator-pitch/', word: 'Create', says: 'Pitch: Create', goesTo: 'Pitch: Create' },
            notation: { href: '/resource-creator-notation/', word: 'Create', says: 'Notation: Create', goesTo: 'Notation: Create' },
        });
        expect(CREATE_ABOUT).toEqual({
            rhythm: 'Make a board of your own and turn it into a video',
            pitch: 'Make a board of your own and turn it into a video',
            notation: 'Write a tune of your own on the stave and turn it into a video',
        });
    });

    it('goes to a Create page of that section, whose own way across leads back to that section\'s Resources', () => {
        for (const section of SECTIONS) {
            const id = /^\/resource-creator-([a-z]+)\/$/.exec(createOf(section).href)?.[1];
            expect(RESOURCE_SETS.map((s) => s.id), section).toContain(id);
            const there = placeOf(id!);
            expect(there.section, section).toBe(section);
            expect(there.heading, 'the page names itself as the link names it').toBe(createOf(section).says);
            expect(routeOf(hashOf(there.across!.href)), section).toEqual({ area: section });
        }
    });
});

describe('madeFromOther: what is said of a board made from another set\'s cards', () => {
    it('names the page it was made on as that page names itself, and its kind of card, and links to that page', () => {
        const said = Object.fromEntries(RESOURCE_SETS.map((s) => [s.id, madeFromOther(s.id).says]));
        const rest = ' Open it there to change its audio.';
        expect(said).toEqual({
            rhythm: 'This board was made in Rhythm: Create, with Fruit characters.' + rest,
            syllables: 'This board was made in Rhythm: Create, with Syllables.' + rest,
            pitch: 'This board was made in Pitch: Create, with Bells.' + rest,
            handsigns: 'This board was made in Pitch: Create, with Hand signs.' + rest,
            notation: 'This board was made in Notation: Create, with Stave cards.' + rest,
            pitches: 'This board was made in Pitch: Create, with Written note cards.' + rest,
        });
        for (const set of RESOURCE_SETS) {
            const note = madeFromOther(set.id);
            // The sentence is its three parts in order, and the link is the one word "there".
            expect(note.before + note.link!.word + note.after, set.id).toBe(note.says);
            expect(note.link, set.id).toEqual({ href: `/resource-creator-${set.id}/`, word: 'there', goesTo: placeOf(set.id).heading });
            // The page the link opens calls itself what the sentence calls it.
            expect(note.says).toContain(`made in ${placeOf(set.id).heading},`);
            expect(note.says).not.toMatch(/cards cards/);
        }
    });

    it('says "other cards", with no link, of a set this app does not have', () => {
        for (const id of ['', 'bells', 'Pitch', 'toString']) {
            const says = 'This board was made from other cards. Open it from those cards in Create to change its audio.';
            expect(madeFromOther(id), JSON.stringify(id)).toEqual({ before: says, link: null, after: '', says });
        }
    });
});

describe('a Create page\'s own words, where See Song\'s speak of songs, tiles and recorded timings', () => {
    it('Start Over asks about a board, or on the stave a tune, and says to save first', () => {
        const asked = Object.fromEntries(RESOURCE_SETS.map((s) => [s.id, placeOf(s.id).words!.startOver]));
        const board = { hint: 'Start a new board', title: '🔄 Start a new board?', message: 'This clears your board and its video. Save it first to keep it.' };
        const tune = { hint: 'Start a new tune', title: '🔄 Start a new tune?', message: 'This clears your tune and its video. Save it first to keep it.' };
        expect(asked).toEqual({ rhythm: board, syllables: board, pitch: board, handsigns: board, pitches: board, notation: tune });
        for (const { title, message } of Object.values(asked)) expect(title + message).not.toMatch(/song|tile|timing|project/i);
    });

    it('Clear asks about cards, by how many there are', () => {
        for (const set of RESOURCE_SETS) {
            const clear = placeOf(set.id).words!.clear;
            expect(clear.title, set.id).toBe('🗑️ Clear all cards on this page?');
            expect(clear.confirmText, set.id).toBe('Clear cards');
            expect([1, 2, 12].map(clear.message), set.id).toEqual([
                'This takes the one card off this page.', 'This takes all 2 cards off this page.', 'This takes all 12 cards off this page.',
            ]);
            expect(clear.title + clear.message(3) + clear.confirmText).not.toMatch(/tile|ordering/i);
        }
    });

    it('Delete, on the board\'s rail, speaks of a card', () => {
        for (const set of RESOURCE_SETS) expect(placeOf(set.id).words!.remove, set.id).toEqual({ hint: 'Delete selected card' });
        expect(placeOf(null).words, 'See Song keeps its own words').toBeNull();
    });

    it('a picture of one\'s own is called a picture, and is said not to be one of the video\'s cards', () => {
        for (const set of RESOURCE_SETS) {
            const own = placeOf(set.id).words!.ownPicture;
            expect(own.name, set.id).toBe('Add your own picture');
            expect(own.about, set.id).toContain('It is on the board, but it is not one of the video\'s cards.');
            expect(own.name + own.about).not.toMatch(/tile/i);
        }
    });
});

describe('withPart: a Create page with a part of a piece open on it', () => {
    for (const set of RESOURCE_SETS) {
        it(`${set.id}: the way back is the piece, there is no way across, and the page is the same page otherwise`, () => {
            const page = placeOf(set.id), p = withPart(page, 'Group two');
            expect(p.title).toBe(`Group two — ${page.title}`);
            expect(p.back).toEqual({ href: '/ensemble/', word: 'Ensemble', says: 'Back to Ensemble', goesTo: 'Ensemble' });
            expect(p.across).toBeNull();
            expect(p.helper).toBe('Change the part, then press Update.');
            // Starting over puts the part back; it does not empty the page, as it does a board of its own.
            expect(p.words!.startOver).toEqual({ hint: 'Start this part again', title: '🔄 Start this part again?', message: 'This puts the part back as it came here, or as you last sent it, and clears its video.' });
            const rest = ({ title, back, across, helper, words, ...others }: typeof p) => ({ ...others, words: { ...words, startOver: null } });
            expect(rest(p)).toEqual(rest(page));
        });
    }

    it('its name goes into the page\'s title as it is typed, and into no question, which is put in as markup', () => {
        const p = withPart(placeOf('pitch'), '<b>Bells</b>');
        expect(p.title).toBe('<b>Bells</b> — Pitch: Create — See Song');
        expect(JSON.stringify(p.words)).not.toContain('<b>');
    });

    it('its address says that a part is open and nothing of which', () => { expect(PART_HASH).toBe('#part'); });
});
