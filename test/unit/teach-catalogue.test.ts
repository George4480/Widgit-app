// The Rhythm sets there are (src/teach/catalogue.ts): each one is a valid rhythm that can be made
// with the cards it names, and the library page's words match.

import { describe, expect, it } from 'vitest';
import { schedule, validateRhythm } from '../../src/music/rhythm';
import { cardFor, type CardArt } from '../../src/teach/cards';
import { cardsUsedBy, EARLY_YEARS, findSet, RHYTHM_SETS } from '../../src/teach/catalogue';
import { compile } from '../../src/teach/compile';

const fakeArt = (ids: string[]): Record<string, CardArt> =>
    Object.fromEntries(ids.map((id) => [id, { mime: 'image/jpeg' as const, bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from(id)]) }]));

describe('the first Rhythm sets', () => {
    it('are there, with their own names, titles and lines', () => {
        expect(RHYTHM_SETS.map((s) => s.id)).toEqual(['meet-the-fruits', 'beet-cherry-shh', 'all-four-fruits']);
        expect(new Set(RHYTHM_SETS.map((s) => s.id)).size).toBe(RHYTHM_SETS.length);
        expect(new Set(RHYTHM_SETS.map((s) => s.title)).size).toBe(RHYTHM_SETS.length);
        for (const s of RHYTHM_SETS) {
            expect(s.definition.id, s.id).toBe(s.id);
            expect(s.definition.title, s.id).toBe(s.title);
            expect(s.about.length, s.id).toBeGreaterThan(20);
            expect(s.about, s.id).not.toMatch(/\s{2,}|^\s|\s$/);
        }
    });

    it('are all valid rhythms, at a tempo from 60 to 100, with a four-beat count-in and eight to sixteen beats', () => {
        for (const s of RHYTHM_SETS) {
            expect(validateRhythm(s.definition), s.id).toEqual([]);
            expect(s.definition.tempo, s.id).toBeGreaterThanOrEqual(60);
            expect(s.definition.tempo, s.id).toBeLessThanOrEqual(100);
            expect(s.definition.countIn, s.id).toBe(4);
            const total = s.definition.events.reduce((n, e) => n + e.beats, 0);
            expect(total, s.id).toBeGreaterThanOrEqual(8);
            expect(total, s.id).toBeLessThanOrEqual(16);
        }
    });

    it('run for 10 to 18 seconds, count-in included', () => {
        for (const s of RHYTHM_SETS) {
            const ends = schedule(s.definition).endsAt;
            expect(ends, s.id).toBeGreaterThanOrEqual(10);
            expect(ends, s.id).toBeLessThanOrEqual(18);
        }
    });

    it('are all labelled as the early years version, since they are drawn with the fruit characters', () => {
        for (const s of RHYTHM_SETS) expect(s.version, s.id).toBe(EARLY_YEARS);
        expect(EARLY_YEARS).toBe('Early years (EYFS)');
    });

    it('can each be made with the cards they name, and nothing else is needed', () => {
        for (const s of RHYTHM_SETS) {
            const used = cardsUsedBy(s);
            const set = compile({ definition: s.definition, cards: s.cards, art: fakeArt(used.map((c) => c.id)) });
            expect(set.cards.map((c) => c.id), s.id).toEqual(used.map((c) => c.id));
            expect(set.project.globalSequence, s.id).toHaveLength(s.definition.events.length);
            expect(set.seconds, s.id).toBeGreaterThan(schedule(s.definition).endsAt);
        }
    });

    it('use the cards the library says: four for the fruits sets, three where Shh stands in for Avocado and Pineapple', () => {
        expect(Object.fromEntries(RHYTHM_SETS.map((s) => [s.id, cardsUsedBy(s).map((c) => c.id)]))).toEqual({
            'meet-the-fruits': ['beet', 'cherry', 'pineapple', 'avocado'],
            'beet-cherry-shh': ['beet', 'cherry', 'shh'],
            'all-four-fruits': ['beet', 'cherry', 'pineapple', 'avocado'],
        });
    });

    it('keep Shh to one set, so it can change or go without touching the other two', () => {
        const withShh = RHYTHM_SETS.filter((s) => cardsUsedBy(s).some((c) => c.id === 'shh')).map((s) => s.id);
        expect(withShh).toEqual(['beet-cherry-shh']);
    });

    it('teach what they say: Meet the fruits has one, two, three and four sounds a beat, twice through', () => {
        const meet = findSet('meet-the-fruits')!;
        const counts = meet.definition.events.map((e) => e.onsets.length);
        expect(counts).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
        expect(meet.definition.events.map((e) => cardFor(meet.cards, e).id)).toEqual(['beet', 'cherry', 'pineapple', 'avocado', 'beet', 'cherry', 'pineapple', 'avocado']);
    });

    it('give every event a name that does not depend on the card, so another card set keeps them', () => {
        for (const s of RHYTHM_SETS) {
            expect(s.definition.events.map((e) => e.id), s.id).toEqual(s.definition.events.map((_, i) => `beat-${i + 1}`));
        }
    });
});

describe('finding a set', () => {
    it('by the name in the address, and nothing for any other', () => {
        expect(findSet('meet-the-fruits')?.title).toBe('Meet the fruits');
        for (const id of ['', 'nope', 'Meet-The-Fruits', 'constructor', '__proto__', 'meet-the-fruits ']) expect(findSet(id), id).toBeUndefined();
    });
});
