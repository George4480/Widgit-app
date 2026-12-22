// Where each version of the app page is in the site (src/teach/place.ts): its name, the way back, and the way across
// to its section's Resources. The addresses are checked against the two pages that read them: the start menu's views
// (src/hub/views.ts) and the Resources page's routes (src/exercises/route.ts), so a link cannot name a place that is
// not there, or land on another section's.

import { describe, expect, it } from 'vitest';
import { routeOf } from '../../src/exercises/route';
import { TITLES, viewFor } from '../../src/hub/views';
import { SECTION_NAMES, SECTION_OF, SEE_SONG_TITLE, createPagesOf, placeOf, type Section } from '../../src/teach/place';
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
    });

    it('is the place of an address that names no cards, so the way back from it is still the menu', () => {
        for (const id of ['', 'bells', 'Rhythm', 'rhythm ', 'constructor', 'toString']) expect(placeOf(id), JSON.stringify(id)).toBe(placeOf(null));
    });
});

describe('placeOf: a Create page', () => {
    it('gives every card set a section, and every section its sets', () => {
        expect(Object.keys(SECTION_OF).sort()).toEqual(RESOURCE_SETS.map((s) => s.id).sort());
        expect([...new Set(Object.values(SECTION_OF))].sort()).toEqual([...SECTIONS].sort());
        expect(SECTION_OF).toEqual({ rhythm: 'rhythm', syllables: 'rhythm', pitch: 'pitch', handsigns: 'pitch', notation: 'notation', pitches: 'notation' });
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
        const press = 'Press a card to put it in the next empty slot, then press Make my video.';
        const held = 'Choose how long the next card is held, press a card to put it in the next empty slot, then press Make my video.';
        expect(helpers).toEqual({
            rhythm: press, syllables: press, pitch: held, handsigns: held, pitches: held,
            notation: 'Write your tune on the stave, then press Make my video.',
        });
        // Only a set whose cards are held is told to choose a length; the stave has its own way.
        for (const s of RESOURCE_SETS) expect(/how long/.test(placeOf(s.id).helper!), s.id).toBe(s.timing === 'held' && s.id !== 'notation');
    });

    it('opens the guide of what the page makes: the stave\'s for Notation, a board of cards\' for every other', () => {
        expect(Object.fromEntries(RESOURCE_SETS.map((s) => [s.id, placeOf(s.id).guide])))
            .toEqual({ rhythm: 'cards', syllables: 'cards', pitch: 'cards', handsigns: 'cards', notation: 'stave', pitches: 'cards' });
    });
});

describe('createPagesOf: a section\'s Create pages, for its Resources page', () => {
    it('lists each section\'s two, in the order the app lists its card sets, each by the word that tells it from the other', () => {
        expect(createPagesOf('rhythm')).toEqual([
            { href: '/resource-creator-rhythm/', word: 'Fruit characters' }, { href: '/resource-creator-syllables/', word: 'Syllables' },
        ]);
        expect(createPagesOf('pitch')).toEqual([
            { href: '/resource-creator-pitch/', word: 'Bells' }, { href: '/resource-creator-handsigns/', word: 'Hand signs' },
        ]);
        // Notation's own Create is the stave itself, not its old stave cards.
        expect(createPagesOf('notation')).toEqual([
            { href: '/resource-creator-notation/', word: 'The stave' }, { href: '/resource-creator-pitches/', word: 'Pitch cards' },
        ]);
    });

    it('lists every Create page once, under the section its own place goes back to', () => {
        const all = SECTIONS.flatMap((section) => createPagesOf(section).map((p) => ({ section, id: /^\/resource-creator-([a-z]+)\/$/.exec(p.href)?.[1] })));
        expect(all.map((p) => p.id).sort()).toEqual(RESOURCE_SETS.map((s) => s.id).sort());
        for (const { section, id } of all) expect(placeOf(id!).section, id).toBe(section);
    });
});
