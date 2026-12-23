// The grid a "make your own" board is laid out on (src/geometry/grid-slots.ts) and the cards a tray offers
// (src/teach/resource-sets.ts).
import { describe, expect, it } from 'vitest';
import { BOARD_GRID, firstFreeCell, gridCells, nextFreeSlot } from '../../src/geometry/grid-slots';
import { HAND_RESOURCES, NOTATION_RESOURCES, PITCH_RESOURCES, RESOURCE_SETS, resourceSetFor, RHYTHM_RESOURCES, SYLLABLE_RESOURCES } from '../../src/teach/resource-sets';
import { CARD_FILES } from '../../src/workspace/card-art';

const cells = gridCells(BOARD_GRID);
/** A tile exactly filling a cell, or nudged by (dx, dy). */
const tileIn = (i: number, dx = 0, dy = 0) => ({ ...cells[i], x: cells[i].x + dx, y: cells[i].y + dy });

describe('gridCells', () => {
    it('makes cols x rows equal squares in reading order, inside the page', () => {
        expect(cells).toHaveLength(BOARD_GRID.cols * BOARD_GRID.rows);
        const side = cells[0].width;
        for (const c of cells) {
            expect(c.width).toBe(side);
            expect(c.height).toBe(side);
            expect(c.x).toBeGreaterThanOrEqual(BOARD_GRID.margin - 1);
            expect(c.y).toBeGreaterThanOrEqual(BOARD_GRID.margin - 1);
            expect(c.x + c.width).toBeLessThanOrEqual(BOARD_GRID.width - BOARD_GRID.margin + 1);
            expect(c.y + c.height).toBeLessThanOrEqual(BOARD_GRID.height - BOARD_GRID.margin + 1);
        }
        // across first: the first row shares a y and runs left to right; the next row is lower
        expect(cells.slice(0, 4).map((c) => c.y)).toEqual(Array(4).fill(cells[0].y));
        expect(cells[1].x).toBeGreaterThan(cells[0].x);
        expect(cells[4].y).toBeGreaterThan(cells[0].y);
        expect(cells[4].x).toBe(cells[0].x);
    });
    it('is centred left to right', () => {
        const left = cells[0].x, right = BOARD_GRID.width - (cells[3].x + cells[3].width);
        expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
    });
    it('keeps the gap between neighbours', () => {
        expect(cells[1].x - (cells[0].x + cells[0].width)).toBe(BOARD_GRID.gap);
        expect(cells[4].y - (cells[0].y + cells[0].height)).toBe(BOARD_GRID.gap);
    });
});

describe('firstFreeCell', () => {
    it('is the first cell when nothing is placed, and the next when one is', () => {
        expect(firstFreeCell(cells, [])).toBe(0);
        expect(firstFreeCell(cells, [tileIn(0)])).toBe(1);
        expect(firstFreeCell(cells, [tileIn(0), tileIn(1), tileIn(2)])).toBe(3);
    });
    it('finds a gap left by a removed tile, not only the end', () => {
        expect(firstFreeCell(cells, [tileIn(0), tileIn(2)])).toBe(1);
    });
    it('counts a nudged tile as holding its cell while its centre is inside it', () => {
        expect(firstFreeCell(cells, [tileIn(0, 20, 20)])).toBe(1);
        expect(firstFreeCell(cells, [tileIn(0, 0, 0)].map((t) => ({ ...t, x: t.x + 200 })))).toBe(0);   // moved clear away: cell 0 is free again
    });
    it('is -1 when every cell is taken', () => {
        expect(firstFreeCell(cells, cells.map((_, i) => tileIn(i)))).toBe(-1);
    });
});

describe('nextFreeSlot', () => {
    const full = cells.map((_, i) => tileIn(i));
    it('stays on the current page while it has room', () => {
        expect(nextFreeSlot(cells, [[tileIn(0)], []], 0)).toEqual({ page: 0, cell: 1 });
    });
    it('moves to the next page when the current one is full, and wraps to an earlier one', () => {
        expect(nextFreeSlot(cells, [full, [tileIn(0)]], 0)).toEqual({ page: 1, cell: 1 });
        expect(nextFreeSlot(cells, [[tileIn(0)], full], 1)).toEqual({ page: 0, cell: 1 });
    });
    it('prefers the current page over an earlier page that also has room', () => {
        expect(nextFreeSlot(cells, [[tileIn(0)], [tileIn(0), tileIn(1)]], 1)).toEqual({ page: 1, cell: 2 });
    });
    it('is null when every page is full', () => {
        expect(nextFreeSlot(cells, [full, full], 1)).toBeNull();
        expect(nextFreeSlot(cells, [], 0)).toBeNull();
    });
});

describe('resource sets', () => {
    it('Rhythm offers the five fruit cards in teaching order, each with a name and a picture; the syllable cards are a set of their own', () => {
        expect(RHYTHM_RESOURCES.cards.map((c) => c.id)).toEqual(['beet', 'cherry', 'pineapple', 'avocado', 'shh']);
        expect(SYLLABLE_RESOURCES.cards.map((c) => c.id)).toEqual(['ta', 'ta-di', 'ta-ka-di-mi', 'ta-ka-di', 'ta-di-mi', 'ta-mi', 'ta-a', 'ta-a-a-a']);
        for (const card of SYLLABLE_RESOURCES.cards) expect(Object.hasOwn(CARD_FILES, card.id), `a picture file for ${card.id}`).toBe(true);
        for (const card of RHYTHM_RESOURCES.cards) {
            expect(card.name.length).toBeGreaterThan(0);
            expect(Object.hasOwn(CARD_FILES, card.id), `a picture file for ${card.id}`).toBe(true);
        }
    });
    it('Pitch offers the eight bells, and the hand signs are a set of their own; each card has a picture, and card ids are unique across every set', () => {
        expect(PITCH_RESOURCES.cards.map((c) => c.id)).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high']);
        expect(HAND_RESOURCES.cards.map((c) => c.id)).toEqual(['hand-do', 'hand-re', 'hand-mi', 'hand-fa', 'hand-sol', 'hand-la', 'hand-ti', 'hand-do-high']);
        for (const card of [...PITCH_RESOURCES.cards, ...HAND_RESOURCES.cards]) expect(Object.hasOwn(CARD_FILES, card.id), `a picture file for ${card.id}`).toBe(true);
        const all = RESOURCE_SETS.flatMap((s) => s.cards.map((c) => c.id));
        expect(new Set(all).size, 'no card id is in two sets').toBe(all.length);
        for (const set of RESOURCE_SETS.filter((s) => s.others)) {
            // each other kind is a real set of the same kind of timing, and it points back: a board never mixes them
            expect(set.others, `${set.id} does not list itself`).not.toContain(set.id);
            for (const id of set.others!) {
                const other = RESOURCE_SETS.find((s) => s.id === id);
                expect(other, `${set.id}'s other kind ${id}`).toBeDefined();
                expect(other!.timing, `${set.id} and ${other!.id} time cards the same way`).toBe(set.timing);
                expect(other!.others, `${other!.id} points back to ${set.id}`).toContain(set.id);
                // every screen of a section offers the same kinds: this one's, and the others it lists
                expect([other!.id, ...other!.others!].sort(), `${other!.id} offers what ${set.id} offers`).toEqual([set.id, ...set.others!].sort());
            }
        }
        // Rhythm has two kinds and Pitch three (the written note cards since 22 December 2026); Notation's Create is the stave.
        expect(Object.fromEntries(RESOURCE_SETS.map((s) => [s.id, s.others ?? null]))).toEqual({
            rhythm: ['syllables'], syllables: ['rhythm'],
            pitch: ['handsigns', 'pitches'], handsigns: ['pitch', 'pitches'], pitches: ['pitch', 'handsigns'],
            notation: null,
        });
        // The switch between a section's kinds names each in a few words, and every name is its own.
        expect(RESOURCE_SETS.map((s) => s.kind)).toEqual(['Fruit characters', 'Syllables', 'Bells', 'Hand signs', 'Stave cards', 'Written note cards']);
        // No two sets share a title either: the bells' and the written note cards' were both "Pitch cards".
        expect(RESOURCE_SETS.map((s) => s.title)).toEqual(['Rhythm cards', 'Syllable cards', 'Bell cards', 'Hand sign cards', 'Stave cards', 'Written note cards']);
    });
    it('a set with a wordless picture for each card has a file for each of them', () => {
        expect(HAND_RESOURCES.bare).toBe(true);
        expect(NOTATION_RESOURCES.bare).toBe(true);
        for (const card of [...HAND_RESOURCES.cards, ...NOTATION_RESOURCES.cards]) expect(Object.hasOwn(CARD_FILES, `${card.id}-bare`), `a wordless picture file for ${card.id}`).toBe(true);
        for (const set of RESOURCE_SETS.filter((s) => s !== HAND_RESOURCES && s !== NOTATION_RESOURCES)) expect(set.bare, set.id).toBeUndefined();
        // Only the stave cards say how long they are held somewhere other than the top left (their clef is there).
        expect(RESOURCE_SETS.filter((s) => s.badge === 'top-right')).toEqual([NOTATION_RESOURCES]);
    });
    it('ids are unique and an unknown area has no set', () => {
        expect(new Set(RESOURCE_SETS.map((s) => s.id)).size).toBe(RESOURCE_SETS.length);
        expect(resourceSetFor('rhythm')).toBe(RHYTHM_RESOURCES);
        expect(resourceSetFor('nope')).toBeUndefined();
        expect(resourceSetFor('__proto__')).toBeUndefined();
    });
});
