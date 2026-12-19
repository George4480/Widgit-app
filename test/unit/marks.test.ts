// The round loop's and the canon's marks follow their tiles through edits of the song's list (src/project/marks.ts).
import { describe, expect, it } from 'vitest';
import {
    clearedMarksNote, followCanon, followRound, placesAfterInsert, placesAfterMove, placesAfterRemoval, placesByIdentity,
    type CanonMarks, type PlaceMap,
} from '../../src/project/marks';

/** A list of tile names, a..p for 16 tiles. */
const tiles = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));

/** Where each place of `before` is in `after`, by the (distinct) name at it. */
const byName = (before: string[], after: string[]): PlaceMap => (old) => {
    const i = after.indexOf(before[old]);
    return i < 0 ? undefined : i;
};

/** The canon fixture's marks: voices 2 and 3 come in on tiles 5 and 9 (and voice 4's default after them), voice 3 sings
 * tiles 3 to 12, and the ending loop is tiles 13 to 16. */
const CANON: CanonMarks = { entries: [4, 8, 9], starts: [0, 2, 0], ends: [-1, 11, -1], loopStart: 12, loopEnd: 15 };

describe('place maps', () => {
    it('follow a removal, a move and an insertion as the arrays themselves do', () => {
        const list = tiles(8);
        const removed = list.filter((_, i) => i !== 2 && i !== 5);
        const kept = [0, 1, 3, 4, 6, 7];
        list.forEach((_, i) => expect(placesAfterRemoval(kept)(i)).toBe(byName(list, removed)(i)));
        for (const [from, to] of [[1, 5], [5, 1], [0, 7], [7, 0], [3, 4], [4, 3]]) {
            const moved = [...list];
            const [x] = moved.splice(from, 1);
            moved.splice(to, 0, x);
            list.forEach((_, i) => expect(placesAfterMove(from, to)(i), `${from} → ${to}, place ${i}`).toBe(byName(list, moved)(i)));
        }
        const inserted = [...list.slice(0, 3), 'x', 'y', ...list.slice(3)];
        list.forEach((_, i) => expect(placesAfterInsert(3, 2)(i)).toBe(byName(list, inserted)(i)));
    });

    it('find each entry again by the step it was made from, or by its tile where no step is named', () => {
        // A drawn order, built again with step o2 removed, o3 moved to the front and a new step added.
        const before = [{ occurrence: 'o1', tile: 't1' }, { occurrence: 'o2', tile: 't2' }, { occurrence: 'o3', tile: 't3' }, { occurrence: 'o4', tile: 't1' }];
        const after = [{ occurrence: 'o3', tile: 't3' }, { occurrence: 'o1', tile: 't1' }, { occurrence: 'o9', tile: 't2' }, { occurrence: 'o4', tile: 't1' }];
        const p = placesByIdentity(before, after);
        expect([0, 1, 2, 3].map(p)).toEqual([1, undefined, 0, 3]);
        // No order drawn: each tile plays once; a tile deleted, and the list built again.
        const plain = (names: string[]) => names.map((tile) => ({ tile }));
        const q = placesByIdentity(plain(['t1', 't2', 't3', 't4']), plain(['t1', 't3', 't4']));
        expect([0, 1, 2, 3].map(q)).toEqual([0, undefined, 1, 2]);
        // An order drawn after the list was built (with a repeat): a tile's entries are taken in order.
        const r = placesByIdentity(plain(['t1', 't2', 't3']), [{ occurrence: 'o1', tile: 't2' }, { occurrence: 'o2', tile: 't1' }, { occurrence: 'o3', tile: 't2' }]);
        expect([0, 1, 2].map(r)).toEqual([1, 0, undefined]);
        // The order cleared: the steps' entries are found by tile, the second of a repeated tile nowhere.
        const s = placesByIdentity(before, plain(['t1', 't2', 't3']));
        expect([0, 1, 2, 3].map(s)).toEqual([0, 1, 2, undefined]);
    });

    it('never move an entry that names a step onto another step of the same tile', () => {
        // Step o2 is removed; o5, a new step of the same tile, is not where its mark goes.
        const before = [{ occurrence: 'o1', tile: 't1' }, { occurrence: 'o2', tile: 't2' }];
        const after = [{ occurrence: 'o1', tile: 't1' }, { occurrence: 'o5', tile: 't2' }];
        expect(placesByIdentity(before, after)(1)).toBeUndefined();
    });
});

describe('followRound', () => {
    it('keeps the loop on its tiles, and clears it when its first or last tile goes or its ends cross', () => {
        expect(followRound({ start: 2, end: 5 }, placesAfterRemoval([0, 2, 3, 4, 5]))).toEqual({ round: { start: 1, end: 4 }, cleared: [] });
        expect(followRound({ start: 2, end: 5 }, placesAfterRemoval([0, 1, 3, 4, 5]))).toEqual({ round: { start: -1, end: -1 }, cleared: [{ mark: 'round', why: 'removed' }] });
        expect(followRound({ start: 2, end: 5 }, placesAfterMove(2, 6))).toEqual({ round: { start: -1, end: -1 }, cleared: [{ mark: 'round', why: 'order' }] });
        expect(followRound({ start: 2, end: 5 }, placesAfterInsert(2, 3))).toEqual({ round: { start: 5, end: 8 }, cleared: [] });
        expect(followRound({ start: 2, end: -1 }, placesAfterMove(0, 4))).toEqual({ round: { start: 1, end: -1 }, cleared: [] });
        expect(followRound({ start: -1, end: -1 }, () => undefined)).toEqual({ round: { start: -1, end: -1 }, cleared: [] });
    });
});

describe('followCanon', () => {
    it('keeps every mark on its tile when tiles before it are removed, added or moved', () => {
        const list = tiles(16);
        // Remove b; put q at the front; move d past e.
        let now = list.filter((t) => t !== 'b');
        now = ['q', ...now];
        const d = now.indexOf('d');
        now.splice(d, 1);
        now.splice(d + 1, 0, 'd');
        const { marks, cleared } = followCanon(CANON, byName(list, now), 16);
        expect(cleared).toEqual([]);
        const at = (i: number) => (i < 0 ? null : now[i]);
        expect(marks.entries.map(at)).toEqual(['e', 'i', 'j']);
        expect([marks.starts[1], marks.ends[1]].map(at)).toEqual(['c', 'l']);
        expect([marks.loopStart, marks.loopEnd].map(at)).toEqual(['m', 'p']);
        expect([marks.starts[0], marks.ends[0]]).toEqual([0, -1]);
    });

    it('clears an entry whose tile is removed, or is now the first, and leaves the others on theirs', () => {
        expect(followCanon(CANON, placesAfterRemoval([...Array(16).keys()].filter((i) => i !== 8)), 16)).toMatchObject({
            marks: { entries: [4, -1, 8] }, cleared: [{ mark: 'entry', voice: 3, why: 'removed' }],
        });
        const first = followCanon(CANON, placesAfterRemoval([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]), 16);
        expect(first.marks.entries).toEqual([-1, 4, 5]);
        expect(first.cleared).toContainEqual({ mark: 'entry', voice: 2, why: 'first' });
        // A move that takes an entry's tile to the front.
        expect(followCanon(CANON, placesAfterMove(4, 0), 16).cleared).toEqual([{ mark: 'entry', voice: 2, why: 'first' }]);
    });

    it('clears the entry a move takes out of singing order, or else the later voice\'s', () => {
        // Voice 2's tile (5) moved to just after voice 3's (9): voice 2 is cleared, voice 3 keeps its tile.
        const moved = followCanon(CANON, placesAfterMove(4, 8), 16, 4);
        expect(moved.marks.entries).toEqual([-1, 7, 9]);
        expect(moved.cleared).toEqual([{ mark: 'entry', voice: 2, why: 'order' }]);
        // Voice 3's tile moved in front of voice 2's: voice 3 is cleared.
        const back = followCanon(CANON, placesAfterMove(8, 2), 16, 8);
        expect(back.marks.entries).toEqual([5, -1, 9]);
        expect(back.cleared).toEqual([{ mark: 'entry', voice: 3, why: 'order' }]);
        // Built again with voices 2 and 3's tiles swapped: the later voice is cleared.
        const swapped = followCanon(CANON, (i) => (i === 4 ? 8 : i === 8 ? 4 : i), 16);
        expect(swapped.marks.entries).toEqual([8, -1, 9]);
        expect(swapped.cleared).toEqual([{ mark: 'entry', voice: 3, why: 'order' }]);
    });

    it('clears a phrase or the ending loop whose first or last tile is removed, or whose ends cross', () => {
        const gone = followCanon(CANON, placesAfterRemoval([...Array(16).keys()].filter((i) => i !== 11 && i !== 15)), 16);
        expect(gone.marks).toMatchObject({ starts: [0, 0, 0], ends: [-1, -1, -1], loopStart: -1, loopEnd: -1 });
        expect(gone.cleared).toEqual([{ mark: 'phrase', voice: 3, why: 'removed' }, { mark: 'loop', why: 'removed' }]);
        const crossed = followCanon(CANON, placesAfterMove(12, 15), 16, 12);
        expect(crossed.marks).toMatchObject({ loopStart: -1, loopEnd: -1 });
        expect(crossed.cleared).toEqual([{ mark: 'loop', why: 'order' }]);
        const phrase = followCanon(CANON, placesAfterMove(2, 12), 16, 2);
        expect(phrase.cleared).toContainEqual({ mark: 'phrase', voice: 3, why: 'order' });
        // "From the first tile" and "to the end" are not tiles: removing the first or last tile leaves them as they are.
        const ends = followCanon({ ...CANON, starts: [0, 0, 0], ends: [-1, -1, -1] }, placesAfterRemoval([...Array(15).keys()].slice(1)), 16);
        expect(ends.marks).toMatchObject({ starts: [0, 0, 0], ends: [-1, -1, -1] });
        expect(ends.cleared.filter((c) => c.mark === 'phrase')).toEqual([]);
    });

    it('changes nothing when every tile keeps its place, not even marks the app would put right itself', () => {
        const odd: CanonMarks = { entries: [0, 6, 3], starts: [5, 0, 0], ends: [9, -1, -1], loopStart: 4, loopEnd: 7 };
        expect(followCanon(odd, (i) => i, 16)).toEqual({ marks: odd, cleared: [] });
        expect(followCanon(CANON, (i) => i, 16)).toEqual({ marks: CANON, cleared: [] });
    });

    it('leaves a mark that is on no tile (a default past the end of a short list) as it is', () => {
        const short = followCanon({ entries: [2, 4, 6], starts: [0, 0, 0], ends: [-1, -1, -1], loopStart: -1, loopEnd: -1 }, placesAfterInsert(0, 2), 5);
        expect(short.marks.entries).toEqual([4, 6, 6]);
        expect(short.cleared).toEqual([]);
        expect(followCanon({ entries: [-1, 3, 5], starts: [], ends: [], loopStart: -1, loopEnd: -1 }, placesAfterInsert(0, 1), 8).marks.entries).toEqual([-1, 4, 6]);
    });

    it('takes every surviving mark to its own tile through any run of edits', () => {
        // Removals, moves and insertions at every place of a 12-tile list, one after another.
        let list = tiles(12);
        let marks: CanonMarks = { entries: [3, 6, 9], starts: [0, 4, 2], ends: [-1, 10, 7], loopStart: 8, loopEnd: 11 };
        let round = { start: 1, end: 5 };
        const named = (m: CanonMarks, l: string[]) => ({
            entries: m.entries.map((i) => (i < 0 ? null : l[i])),
            starts: m.starts.map((i) => (i <= 0 ? i : l[i])), ends: m.ends.map((i) => (i < 0 ? i : l[i])),
            loop: [m.loopStart, m.loopEnd].map((i) => (i < 0 ? null : l[i])),
        });
        let extra = 0;
        for (let step = 0; step < 60; step++) {
            const kind = step % 3;
            const before = list;
            const was = named(marks, before);
            let after: string[];
            let place: PlaceMap;
            let moved: number | undefined;
            if (kind === 0 && list.length > 4) {
                const at = (step * 7) % list.length;
                after = list.filter((_, i) => i !== at);
                place = placesAfterRemoval(list.map((_, i) => i).filter((i) => i !== at));
            } else if (kind === 1) {
                const from = (step * 5) % list.length;
                const to = (step * 3 + 1) % list.length;
                after = [...list];
                const [x] = after.splice(from, 1);
                after.splice(to, 0, x);
                place = placesAfterMove(from, to);
                moved = from;
            } else {
                const at = (step * 11) % (list.length + 1);
                after = [...list.slice(0, at), `n${extra++}`, ...list.slice(at)];
                place = placesAfterInsert(at, 1);
            }
            const next = followCanon(marks, place, before.length, moved);
            const now = named(next.marks, after);
            // Every entry that is still set names the tile it named before.
            now.entries.forEach((t, v) => { if (t !== null) expect(t, `step ${step}, voice ${v + 2}`).toBe(was.entries[v]); });
            now.loop.forEach((t, k) => { if (t !== null) expect(t).toBe(was.loop[k]); });
            // The entries left are in singing order, and none is on the first tile.
            const set = next.marks.entries.filter((e) => e >= 0);
            expect(set).toEqual([...set].sort((a, b) => a - b));
            expect(new Set(set).size).toBe(set.length);
            expect(set.includes(0)).toBe(false);
            const r = followRound(round, place);
            if (r.round.start >= 0) expect(after[r.round.start]).toBe(before[round.start]);
            if (r.round.end >= 0) expect(after[r.round.end]).toBe(before[round.end]);
            list = after;
            marks = next.marks;
            round = r.round;
        }
    });
});

describe('clearedMarksNote', () => {
    const on = { canonOn: true, voices: 3, phrasesOn: true };

    it('says what was cleared and why, which voices are left out, and that Undo puts them back', () => {
        expect(clearedMarksNote([
            { mark: 'round', why: 'removed' },
            { mark: 'entry', voice: 3, why: 'removed' },
            { mark: 'phrase', voice: 2, why: 'order' },
            { mark: 'loop', why: 'removed' },
        ], on)).toBe('The round loop was cleared: its first or last tile was removed. '
            + 'Voice 3\'s entry was cleared: its tile was removed. '
            + 'Voice 2\'s phrase was cleared, so it sings the whole line: its last tile now comes before its first. '
            + 'The canon\'s ending loop was cleared: its first or last tile was removed. '
            + 'Voice 3 is left out of the canon until you pick its entry again. '
            + 'Undo puts back what was cleared.');
        expect(clearedMarksNote([{ mark: 'entry', voice: 3, why: 'order' }, { mark: 'entry', voice: 2, why: 'first' }], on))
            .toBe('Voice 3\'s entry was cleared: its tile is now out of singing order. '
                + 'Voice 2\'s entry was cleared: its tile is now the first, where the leader starts. '
                + 'Voices 2 and 3 are left out of the canon until you pick their entries again. Undo puts back what was cleared.');
    });

    it('after a video made again, does not say that Undo puts them back: it begins its own history', () => {
        expect(clearedMarksNote([{ mark: 'round', why: 'order' }], { ...on, undo: false }))
            .toBe('The round loop was cleared: its last tile now comes before its first.');
        expect(clearedMarksNote([{ mark: 'entry', voice: 2, why: 'removed' }], { ...on, undo: false }))
            .toBe('Voice 2\'s entry was cleared: its tile was removed. Voice 2 is left out of the canon until you pick its entry again.');
        expect(clearedMarksNote([{ mark: 'round', why: 'order' }], { ...on, undo: true })).toMatch(/ Undo puts back what was cleared\.$/);
    });

    it('mentions the canon\'s marks only while it is on, for voices in use, and phrases only while each voice has its own', () => {
        const all = [{ mark: 'entry', voice: 4, why: 'removed' }, { mark: 'phrase', voice: 2, why: 'removed' }, { mark: 'loop', why: 'removed' }] as const;
        expect(clearedMarksNote(all, { ...on, canonOn: false })).toBe('');
        expect(clearedMarksNote(all, { ...on, phrasesOn: false })).toBe('The canon\'s ending loop was cleared: its first or last tile was removed. Undo puts back what was cleared.');
        expect(clearedMarksNote([{ mark: 'round', why: 'order' }], { ...on, canonOn: false }))
            .toBe('The round loop was cleared: its last tile now comes before its first. Undo puts back what was cleared.');
        expect(clearedMarksNote([], on)).toBe('');
    });

    it('says a mark once, however many times an edit cleared it', () => {
        expect(clearedMarksNote([{ mark: 'round', why: 'removed' }, { mark: 'round', why: 'removed' }], on))
            .toBe('The round loop was cleared: its first or last tile was removed. Undo puts back what was cleared.');
    });
});
