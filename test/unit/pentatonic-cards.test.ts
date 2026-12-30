// The cards a Create page's Pentatonic box puts away (src/teach/resource-sets.ts): the cards of a set that are notes,
// each by the degree of the scale it is, and the ones the pentatonic scale leaves out. The scale itself is tested in
// exercises.test.ts; the tray, in test/e2e/pitch-make.spec.ts.

import { describe, expect, it } from 'vitest';
import { inPentatonic } from '../../src/music/pitch';
import { RESOURCE_SETS, cardDegree, outsidePentatonic, resourceSetFor } from '../../src/teach/resource-sets';

const set = (id: string) => resourceSetFor(id)!;

describe('the cards the pentatonic scale leaves out', () => {
    it('a card that is a note is a degree of the scale: a bell or a hand sign by its own scale point, a written note in the key of C', () => {
        expect(set('pitch').cards.map((c) => cardDegree(c.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 1]);
        expect(set('handsigns').cards.map((c) => cardDegree(c.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 1]);
        expect(set('pitches').cards.map((c) => cardDegree(c.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 1]);
        expect(set('notation').cards.map((c) => cardDegree(c.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 1]);
        // The high do is do: the scale's first degree again, an octave up.
        expect(cardDegree('do-high')).toBe(1);
        expect(cardDegree('pitch-c5')).toBe(1);
    });

    it('a rhythm card is no note, so it has no degree; nor has a card that does not exist', () => {
        for (const id of ['rhythm', 'syllables']) for (const c of set(id).cards) expect(cardDegree(c.id), c.id).toBeUndefined();
        expect(cardDegree('no-such-card')).toBeUndefined();
        expect(cardDegree('toString'), 'not a name every object has').toBeUndefined();
    });

    it('fa and ti of the bells and the hand signs, F and B of the written notes, in the set\'s order; none of a rhythm set', () => {
        expect(outsidePentatonic(set('pitch')).map((c) => [c.id, c.name])).toEqual([['fa', 'Fa'], ['ti', 'Ti']]);
        expect(outsidePentatonic(set('handsigns')).map((c) => [c.id, c.name])).toEqual([['hand-fa', 'Fa'], ['hand-ti', 'Ti']]);
        expect(outsidePentatonic(set('pitches')).map((c) => [c.id, c.name])).toEqual([['pitch-f4', 'F'], ['pitch-b4', 'B']]);
        expect(outsidePentatonic(set('notation')).map((c) => [c.id, c.name])).toEqual([['staff-f4', 'F'], ['staff-b4', 'B']]);
        expect(outsidePentatonic(set('rhythm'))).toEqual([]);
        expect(outsidePentatonic(set('syllables'))).toEqual([]);
    });

    it('what is left of a set of notes is the pentatonic scale with the high do: do, re, mi, sol, la, do', () => {
        for (const s of RESOURCE_SETS) {
            const away = outsidePentatonic(s);
            if (away.length === 0) continue;
            const left = s.cards.filter((c) => !away.includes(c));
            expect(left.map((c) => cardDegree(c.id)), s.id).toEqual([1, 2, 3, 5, 6, 1]);
            for (const c of away) expect(inPentatonic(cardDegree(c.id)!), `${s.id} ${c.id}`).toBe(false);
            // Two cards put away, never the first or the last: the row of cards keeps its ends.
            expect(away, s.id).toHaveLength(2);
            expect([s.cards[0], s.cards[s.cards.length - 1]].some((c) => away.includes(c)), s.id).toBe(false);
        }
    });
});
