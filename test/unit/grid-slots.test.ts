// The grid a "make your own" board is laid out on (src/geometry/grid-slots.ts) and the cards a tray offers
// (src/teach/resource-sets.ts).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOARD_GRID, boxesOverlap, firstFreeCell, gridCells, nextFreeSlot, nextFreeSlots, rowAcross, slotClearOf } from '../../src/geometry/grid-slots';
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

// Several pictures chosen at once (index.tsx, addOwnPictures): where each goes, as if they were pressed one after another,
// and on new pages when the board is full.
describe('nextFreeSlots', () => {
    const full = cells.map((_, i) => tileIn(i));
    const upTo = (n: number) => cells.slice(0, n).map((_, i) => tileIn(i));
    it('is one slot where nextFreeSlot puts it, and none for none', () => {
        for (const [pages, current] of [[[[tileIn(0)], []], 0], [[full, [tileIn(0)]], 0], [[[tileIn(0)], full], 1], [[[tileIn(0)], [tileIn(0), tileIn(1)]], 1]] as const) {
            expect(nextFreeSlots(cells, pages, current, 1)).toEqual([nextFreeSlot(cells, pages, current)]);
        }
        expect(nextFreeSlots(cells, [[tileIn(0)]], 0, 0)).toEqual([]);
    });
    it('gives each the next empty cell in reading order, an empty cell among the tiles before the ones after them', () => {
        // Cells 1 and 3 are taken: 2 is the first empty one, then 4, 5 and 6.
        expect(nextFreeSlots(cells, [[tileIn(0), tileIn(2)]], 0, 4)).toEqual([{ page: 0, cell: 1 }, { page: 0, cell: 3 }, { page: 0, cell: 4 }, { page: 0, cell: 5 }]);
    });
    it('gives no cell twice, and none that a tile holds', () => {
        const slots = nextFreeSlots(cells, [[tileIn(0), tileIn(5, 3, -4), tileIn(23)]], 0, 21);
        expect(new Set(slots.map((s) => s.cell)).size).toBe(21);
        expect(slots.every((s) => s.page === 0 && ![0, 5, 23].includes(s.cell))).toBe(true);
    });
    it('fills the page on show first, then the pages after it, then the ones before, as cards pressed in a row do', () => {
        const slots = nextFreeSlots(cells, [upTo(23), upTo(22), upTo(23)], 1, 5);
        expect(slots).toEqual([{ page: 1, cell: 22 }, { page: 1, cell: 23 }, { page: 2, cell: 23 }, { page: 0, cell: 23 }, { page: 3, cell: 0 }]);
    });
    it('puts what the board has no room for on new pages after the last, a page of cells at a time', () => {
        const slots = nextFreeSlots(cells, [upTo(22)], 0, 2 + 24 + 3);
        expect(slots.slice(0, 2)).toEqual([{ page: 0, cell: 22 }, { page: 0, cell: 23 }]);
        expect(slots.slice(2, 26)).toEqual(cells.map((_, cell) => ({ page: 1, cell })));
        expect(slots.slice(26)).toEqual([{ page: 2, cell: 0 }, { page: 2, cell: 1 }, { page: 2, cell: 2 }]);
        // A board that is full takes them all on new pages, and the pages it was given are not changed.
        const pages = [full, full];
        expect(nextFreeSlots(cells, pages, 0, 2)).toEqual([{ page: 2, cell: 0 }, { page: 2, cell: 1 }]);
        expect(pages.map((p) => p.length)).toEqual([24, 24]);
    });
    it('begins a first page where there is none, and gives nothing where a page has no cells', () => {
        expect(nextFreeSlots(cells, [], 0, 2)).toEqual([{ page: 0, cell: 0 }, { page: 0, cell: 1 }]);
        expect(nextFreeSlots([], [[]], 0, 3)).toEqual([]);
    });
});

// How long a row is when pictures are added together on See Song's own page (computeGridSlot in index.tsx).
describe('rowAcross', () => {
    it('holds as many as fit across the page between margins as wide as the left one', () => {
        // A blank board 794 wide: tiles of 220 from 40, 26 apart. Three end at 752, inside 794 - 40; a fourth would not.
        expect(rowAcross(794, 40, 220, 26, 1)).toBe(3);
        // To the pixel: four of 150 with 20 between, from 77, end at 77 + 660 = 737 = 814 - 77.
        expect(rowAcross(814, 77, 150, 20, 0)).toBe(4);
        expect(rowAcross(813, 77, 150, 20, 0)).toBe(3);
    });
    it('is never shorter than the longest row there: a sheet set to one side keeps its own length', () => {
        // Four across from 100 on a page of 794 end at 760: only three fit between margins of 100.
        expect(rowAcross(794, 100, 150, 20, 4)).toBe(4);
        // And a sheet that fills its page takes what it has, which is what fits.
        expect(rowAcross(1190, 69, 246, 22, 4)).toBe(4);
    });
    it('is longer than the longest row there where more fit: two side by side on a blank board do not make every row two', () => {
        expect(rowAcross(794, 40, 220, 26, 2)).toBe(3);
    });
    it('is one at the least: a tile wider than the page, a margin wider than half of it, a tile of no width', () => {
        expect(rowAcross(200, 10, 400, 20, 0)).toBe(1);
        expect(rowAcross(794, 500, 220, 26, 1)).toBe(1);
        expect(rowAcross(794, 40, 0, 0, 0)).toBe(1);
    });
});

describe('slotClearOf', () => {
    const tile = { x: 40, y: 56, width: 220, height: 220 };
    const below = { x: 40, gap: 17 };

    it('says two boxes overlap only where they share an area: boxes that touch do not', () => {
        expect(boxesOverlap(tile, { x: 259, y: 275, width: 10, height: 10 })).toBe(true);
        expect(boxesOverlap(tile, { x: 260, y: 56, width: 220, height: 220 }), 'side by side, touching').toBe(false);
        expect(boxesOverlap(tile, { x: 40, y: 276, width: 220, height: 110 }), 'one under the other, touching').toBe(false);
        expect(boxesOverlap(tile, { x: 100, y: 100, width: 10, height: 10 }), 'one inside the other').toBe(true);
        expect(boxesOverlap({ x: 100, y: 100, width: 10, height: 10 }, tile), 'either way round').toBe(true);
    });

    it('leaves a slot that lies on no tile exactly as it is', () => {
        const slot = { x: 286, y: 56, width: 220, height: 220 };
        expect(slotClearOf(slot, [tile], below)).toBe(slot);
        expect(slotClearOf(slot, [], below), 'on an empty page').toBe(slot);
    });

    it('moves a slot that lies on a tile under every tile, at the given left edge, the same size', () => {
        // The case a review found: a row of slots read as 110 px tall, begun 38 px inside a square that reaches to 276.
        const others = [tile, { x: 286, y: 129, width: 220, height: 74 }, { x: 532, y: 111, width: 220, height: 110 }];
        expect(slotClearOf({ x: 40, y: 238, width: 220, height: 110 }, others, below)).toEqual({ x: 40, y: 293, width: 220, height: 110 });
        // Under the lowest of them all, not only the one it lay on, and from the left edge whatever its own was.
        expect(slotClearOf({ x: 300, y: 100, width: 50, height: 50 }, [...others, { x: 600, y: 900, width: 100, height: 100 }], { x: 12, gap: 0 }))
            .toEqual({ x: 12, y: 1000, width: 50, height: 50 });
    });

    it('is a whole pixel clear of a tile whose edge is not on one: under 276.4 it begins at 277, not at 276', () => {
        // A picture fitted in its slot seldom ends on a whole pixel; rounded down, the slot would lie on its last sliver.
        const sliver = { x: 40, y: 56, width: 220, height: 220.4 };
        const placed = slotClearOf({ x: 40, y: 238, width: 220, height: 110 }, [sliver], { x: 40, gap: 0 });
        expect(placed.y).toBe(277);
        expect(boxesOverlap(placed, sliver)).toBe(false);
    });

    it('never leaves it on a tile, whatever the page holds: a thousand pages of tiles anywhere, of any size', () => {
        let seed = 7;
        const next = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
        for (let page = 0; page < 1000; page++) {
            const tiles = Array.from({ length: 1 + Math.floor(next() * 12) }, () => ({ x: next() * 700, y: next() * 1000, width: 10 + next() * 300, height: 10 + next() * 300 }));
            const slot = { x: next() * 700, y: next() * 1000, width: 10 + next() * 300, height: 10 + next() * 300 };
            const placed = slotClearOf(slot, tiles, { x: 40, gap: next() * 30 });
            expect(tiles.some((t) => boxesOverlap(placed, t)), `page ${page}`).toBe(false);
            if (!tiles.some((t) => boxesOverlap(slot, t))) expect(placed).toBe(slot);
            expect([placed.width, placed.height]).toEqual([slot.width, slot.height]);
        }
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
        const bare = [RHYTHM_RESOURCES, HAND_RESOURCES, NOTATION_RESOURCES];
        for (const set of bare) {
            expect(set.bare, set.id).toBe(true);
            for (const card of set.cards) expect(Object.hasOwn(CARD_FILES, `${card.id}-bare`), `a wordless picture file for ${card.id}`).toBe(true);
        }
        for (const set of RESOURCE_SETS.filter((s) => !bare.includes(s))) {
            expect(set.bare, set.id).toBeUndefined();
            for (const card of set.cards) expect(Object.hasOwn(CARD_FILES, `${card.id}-bare`), `no wordless picture of ${card.id}, which no page asks for`).toBe(false);
        }
        // The box that shows or hides the word shows one of the words the cards have; Notation's is on the stave's own panel.
        expect(bare.map((s) => s.bareSign)).toEqual(['ta di', 'do', undefined]);
        // Only the stave cards say how long they are held somewhere other than the top left (their clef is there).
        expect(RESOURCE_SETS.filter((s) => s.badge === 'top-right')).toEqual([NOTATION_RESOURCES]);
    });
    it('every card file is 1024 px square: a picture of another size on a saved board is told to be no card by that alone (card-pictures.ts)', () => {
        const sizeOf = (jpeg: Uint8Array): number[] => {
            for (let i = 2; i < jpeg.length; i += 2 + jpeg[i + 2] * 256 + jpeg[i + 3]) {
                // The frame's own segment (SOF0 to SOF2) has its height and then its width.
                if (jpeg[i] === 0xff && jpeg[i + 1] >= 0xc0 && jpeg[i + 1] <= 0xc2) return [jpeg[i + 7] * 256 + jpeg[i + 8], jpeg[i + 5] * 256 + jpeg[i + 6]];
            }
            return [];
        };
        const files = readdirSync('src/teach/cards').filter((name) => name.endsWith('.jpg'));
        expect(files.length).toBe(Object.keys(CARD_FILES).length);
        for (const name of files) expect(sizeOf(readFileSync(`src/teach/cards/${name}`)), name).toEqual([1024, 1024]);
    });

    it('ids are unique and an unknown area has no set', () => {
        expect(new Set(RESOURCE_SETS.map((s) => s.id)).size).toBe(RESOURCE_SETS.length);
        expect(resourceSetFor('rhythm')).toBe(RHYTHM_RESOURCES);
        expect(resourceSetFor('nope')).toBeUndefined();
        expect(resourceSetFor('__proto__')).toBeUndefined();
    });
});
