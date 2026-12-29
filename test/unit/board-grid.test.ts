// The grid of a board of cards, chosen by the teacher (src/geometry/board-grid.ts): the cells of any grid (grid-slots.ts
// there), the cards already on the board laid again on another (src/teach/lay-again.ts), and the grid as a saved project
// holds it (normalizeGrid, src/project/defaults.ts) and as its video is made with it (src/teach/compile-board.ts), and
// made again (compile-again.ts).
import { describe, expect, it } from 'vitest';
import { FIRST_GRID, GRID_MOST, gridOf, readGrid, readRunsOn, sameGrid, withGrid, type BoardGrid, type BoardKept } from '../../src/geometry/board-grid';
import { BOARD_GRID, boardCells, firstFreeCell, gridCells } from '../../src/geometry/grid-slots';
import type { Box } from '../../src/geometry/keep-shape';
import { AssetStore } from '../../src/assets';
import { loadProject, migrate, toDraft, type ProjectModel } from '../../src/project';
import { defaultGrid, normalizeGrid } from '../../src/project/defaults';
import type { Issue } from '../../src/project/issues';
import { compileAgain } from '../../src/teach/compile-again';
import { compileBoard } from '../../src/teach/compile-board';
import { GridsTried, layAgain, whichRunOn, type BoardNow, type Laid } from '../../src/teach/lay-again';
import { readingOrder } from '../../src/teach/reading-order';

const grid = (across: number, down: number): BoardGrid => ({ across, down });
const every: BoardGrid[] = [];
for (let across = 1; across <= GRID_MOST; across++) for (let down = 1; down <= GRID_MOST; down++) every.push(grid(across, down));

/** A page of a grid with cards in the cells named (all the first `n`, for a number). */
const page = (g: BoardGrid, cells: number | readonly number[]): Box[] => {
    const at = boardCells(g);
    return (typeof cells === 'number' ? Array.from({ length: cells }, (_, i) => i) : cells).map((i) => ({ ...at[i] }));
};
/** The cell of a grid each tile of a page stands in. */
const cellsOf = (g: BoardGrid, tiles: readonly Box[]) => tiles.map((t) => boardCells(g).findIndex((c) => firstFreeCell([c], [t]) < 0));
/** The board that a choice made, as the page would hold it: its boxes, its grid with the pages that run on, the page looked at. */
const after = (chosen: Laid & { current: number }, g: BoardGrid): BoardNow =>
    ({ pages: chosen.pages.map((tiles) => tiles.map((t) => t.box)), grid: gridOf(withGrid(defaultGrid(), { ...g, runsOn: chosen.runsOn })), current: chosen.current });
/** Whether a page runs on from the one before it, or was begun by hand. */
const yes = true, no = false;

describe('boardCells: the cells of the grid chosen', () => {
    it('is the board as it always was on the first grid, to the pixel', () => {
        expect(FIRST_GRID).toEqual({ across: 4, down: 6 });
        expect(boardCells(FIRST_GRID)).toEqual(gridCells(BOARD_GRID));
        expect(boardCells(FIRST_GRID)[0]).toEqual({ x: 55, y: 43, width: 153, height: 153 });
    });
    it('gives as many as asked, square and alike, in reading order, inside the margins, none over another', () => {
        for (const g of every) {
            const cells = boardCells(g), said = `${g.across} across, ${g.down} down`;
            expect(cells, said).toHaveLength(g.across * g.down);
            const side = cells[0].width, gap = g.across > 1 ? cells[1].x - cells[0].x - side : g.down > 1 ? cells[1].y - cells[0].y - side : 0;
            cells.forEach((c, i) => {
                expect([c.width, c.height], said).toEqual([side, side]);
                expect([c.x, c.y], said).toEqual([cells[0].x + (i % g.across) * (side + gap), cells[0].y + Math.floor(i / g.across) * (side + gap)]);
            });
            const last = cells[cells.length - 1];
            expect(cells[0].x, said).toBeGreaterThanOrEqual(BOARD_GRID.margin);
            expect(cells[0].y, said).toBeGreaterThanOrEqual(BOARD_GRID.margin);
            expect(last.x + side, said).toBeLessThanOrEqual(BOARD_GRID.width - BOARD_GRID.margin);
            expect(last.y + side, said).toBeLessThanOrEqual(BOARD_GRID.height - BOARD_GRID.margin);
        }
    });
    it('are as large as the page has room for: one more pixel would not fit', () => {
        for (const g of every) {
            const cells = boardCells(g), side = cells[0].width, gap = Math.min(BOARD_GRID.gap, Math.floor((side + 1) * BOARD_GRID.gap / 153));
            const wide = g.across * (side + 1) + (g.across - 1) * gap, tall = g.down * (side + 1) + (g.down - 1) * gap;
            const room = Math.max(wide - (BOARD_GRID.width - 2 * BOARD_GRID.margin), tall - (BOARD_GRID.height - 2 * BOARD_GRID.margin));
            // The space between two cards is a whole number of pixels too, so up to one for each of them can be left over.
            expect(room, `${g.across} across, ${g.down} down`).toBeGreaterThan(-GRID_MOST);
        }
    });
    it('puts small cards closer together, and large ones no further apart than the first grid does', () => {
        const gap = (g: BoardGrid) => { const [a, b] = boardCells(g); return b.x - a.x - a.width; };
        expect(gap(grid(4, 6))).toBe(24);
        expect(gap(grid(2, 3))).toBe(24);
        expect(gap(grid(8, 8))).toBe(12);
        expect(boardCells(grid(8, 8))[0].width).toBe(78);
        expect(boardCells(grid(2, 3))[0].width).toBe(331);
        expect(boardCells(grid(1, 1))[0].width).toBe(714);
    });
    it('begins at the top of the page, where the first grid does or above it, with the room it leaves under it, and across in the middle', () => {
        const top = boardCells(FIRST_GRID)[0].y;
        for (const g of every) {
            const cells = boardCells(g), last = cells[g.across - 1];
            expect(cells[0].y, `${g.across} across, ${g.down} down`).toBeLessThanOrEqual(top);
            expect(Math.abs(cells[0].x - (BOARD_GRID.width - last.x - last.width))).toBeLessThanOrEqual(1);
        }
        expect(boardCells(grid(8, 1))[0].y).toBe(top);
    });
    it('is asked of the page it is for', () => {
        expect(boardCells(FIRST_GRID, { width: 794, height: 1123 })).toEqual(boardCells(FIRST_GRID));
        expect(boardCells(grid(2, 2), { width: 400, height: 400 })).toHaveLength(4);
        expect(boardCells(grid(2, 2), { width: 400, height: 400 })[3].x).toBeLessThan(400);
    });
});

describe('readGrid: a grid as it was kept', () => {
    it('reads any grid from one card to eight by eight, and nothing beside its two numbers', () => {
        for (const g of every) expect(readGrid({ ...g, more: 1 })).toEqual(g);
    });
    it('reads nothing from what is not a grid', () => {
        for (const kept of [undefined, null, 0, 'x', '4x6', [], [4, 6], {}, { across: 4 }, { down: 6 }, { across: 0, down: 6 }, { across: 4, down: 9 },
            { across: 4.5, down: 6 }, { across: '4', down: '6' }, { across: NaN, down: 6 }, { across: Infinity, down: 6 }, { across: -4, down: 6 }]) {
            expect(readGrid(kept), JSON.stringify(kept)).toBeNull();
        }
    });
    it('knows two alike', () => {
        expect(sameGrid(grid(4, 6), FIRST_GRID)).toBe(true);
        expect(sameGrid(grid(6, 4), FIRST_GRID)).toBe(false);
        expect(sameGrid(grid(4, 5), FIRST_GRID)).toBe(false);
    });
});

describe('layAgain: the cards laid on another grid', () => {
    const laidOut = (pages: readonly (readonly Box[])[], from: BoardKept, to: BoardGrid) => layAgain(pages, from, to).pages.map((tiles) => ({
        cards: tiles.map((t) => `${t.page}.${t.tile}`), cells: cellsOf(to, tiles.map((t) => t.box)),
    }));

    it('keeps the order of the cards, with as many rows as they need', () => {
        expect(laidOut([page(FIRST_GRID, 5)], FIRST_GRID, grid(2, 6))).toEqual([{ cards: ['0.0', '0.1', '0.2', '0.3', '0.4'], cells: [0, 1, 2, 3, 4] }]);
    });
    it('goes on to a new page where they do not fit, and none is left out', () => {
        const laid = laidOut([page(FIRST_GRID, 10)], FIRST_GRID, grid(2, 2));
        expect(laid.map((p) => p.cells)).toEqual([[0, 1, 2, 3], [0, 1, 2, 3], [0, 1]]);
        expect(laid.flatMap((p) => p.cards)).toEqual(Array.from({ length: 10 }, (_, i) => `0.${i}`));
    });
    it('brings the cards of a page that ran on back on to it, and takes the page they leave empty away', () => {
        const laid = laidOut([page(FIRST_GRID, 24), page(FIRST_GRID, 6)], FIRST_GRID, grid(5, 7));
        expect(laid.map((p) => p.cells.length)).toEqual([30]);
        expect(laid[0].cards.slice(22, 26)).toEqual(['0.22', '0.23', '1.0', '1.1']);
    });
    it('keeps a page that was ended by hand apart from the next', () => {
        expect(laidOut([page(FIRST_GRID, 5), page(FIRST_GRID, 3)], FIRST_GRID, grid(8, 8)).map((p) => p.cards)).toEqual([['0.0', '0.1', '0.2', '0.3', '0.4'], ['1.0', '1.1', '1.2']]);
    });
    it('says of each page after the first whether it runs on, or was begun by hand', () => {
        expect(layAgain([page(FIRST_GRID, 24)], FIRST_GRID, grid(2, 2)).runsOn).toEqual([yes, yes, yes, yes, yes]);
        // Five, ended by hand, and three; then a full page, an empty one, and one that nothing runs on to.
        const pages = [page(FIRST_GRID, 5), page(FIRST_GRID, 3), page(FIRST_GRID, 24), [], page(FIRST_GRID, 1)];
        const laid = layAgain(pages, FIRST_GRID, grid(4, 3));
        expect(laid.pages.map((p) => p.length)).toEqual([5, 3, 12, 12, 0, 1]);
        expect(laid.runsOn).toEqual([no, no, yes, no, no]);
        expect(layAgain(pages, FIRST_GRID, grid(8, 8)).runsOn).toEqual([no, no, no, no]);
        expect(layAgain([page(FIRST_GRID, 5)], FIRST_GRID, grid(8, 8)).runsOn).toEqual([]);
    });
    it('joins a page that runs on to the one before it, also once a card has been taken off that one\'s end, or all it had', () => {
        const small = grid(2, 2), run = (...runsOn: boolean[]): BoardKept => ({ ...small, runsOn });
        const three = [page(small, 3), page(small, 4), page(small, 4)];
        expect(laidOut(three, run(yes, yes), FIRST_GRID)).toEqual([{ cards: ['0.0', '0.1', '0.2', '1.0', '1.1', '1.2', '1.3', '2.0', '2.1', '2.2', '2.3'], cells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }]);
        expect(laidOut(three, run(no, yes), FIRST_GRID).map((p) => p.cells.length), 'where a teacher ended the first').toEqual([3, 8]);
        // One card a page, the third taken off and the last two: the pages they left go too, and are where the cards beside them are.
        const one = { ...grid(1, 1), runsOn: [yes, yes, yes, yes, yes] }, left = [page(one, 1), page(one, 1), [], page(one, 1), [], []];
        const laid = layAgain(left, one, grid(2, 1));
        expect(laid.pages.map((p) => p.map((t) => `${t.page}.${t.tile}`))).toEqual([['0.0', '1.0'], ['3.0']]);
        expect([laid.begins, laid.runsOn]).toEqual([[0, 0, 1, 1, 1, 1], [yes]]);
        // One a teacher added after them, with nothing on it yet, stays; and pages that run on with no card at all are one.
        expect(layAgain([...left, []], one, FIRST_GRID).pages.map((p) => p.length)).toEqual([3, 0]);
        const none = layAgain([[], [], []], one, FIRST_GRID);
        expect([none.pages, none.begins, none.runsOn]).toEqual([[[]], [0, 0, 0], []]);
    });
    it('keeps a page begun by hand apart, however full the one before it is', () => {
        const one = grid(1, 1), five = Array.from({ length: 5 }, () => page(one, 1));
        expect(laidOut(five, { ...one, runsOn: [yes, no, yes, yes] }, FIRST_GRID).map((p) => p.cells.length)).toEqual([2, 3]);
        // One added since, of which nothing is known: as on a board that no grid was chosen on.
        expect(whichRunOn(five, { ...one, runsOn: [yes, no] })).toEqual([yes, no, yes, yes]);
        expect(whichRunOn([...five, []], one)).toEqual([yes, yes, yes, yes, no]);
        expect(whichRunOn([[]], one)).toEqual([]);
    });
    it('leaves an empty page where it is among them', () => {
        const pages = [page(FIRST_GRID, 24), [], page(FIRST_GRID, 2), []];
        const laid = layAgain(pages, FIRST_GRID, grid(3, 4));
        expect(laid.pages.map((p) => p.length)).toEqual([12, 12, 0, 2, 0]);
        expect(laid.begins).toEqual([0, 2, 3, 4]);
    });
    it('with as many across as before, keeps every card in its column and row, and the empty places empty', () => {
        expect(laidOut([page(FIRST_GRID, [0, 1, 5, 7, 12])], FIRST_GRID, grid(4, 8))).toEqual([{ cards: ['0.0', '0.1', '0.2', '0.3', '0.4'], cells: [0, 1, 5, 7, 12] }]);
        // Fewer rows: the rows that do not fit go on to the next page, as they were.
        expect(laidOut([page(FIRST_GRID, [0, 1, 5, 7, 12])], FIRST_GRID, grid(4, 2)).map((p) => p.cells)).toEqual([[0, 1, 5, 7], [4]]);
    });
    it('with more or fewer across, closes the empty places up', () => {
        expect(laidOut([page(FIRST_GRID, [0, 1, 5, 7, 12])], FIRST_GRID, grid(5, 6))[0].cells).toEqual([0, 1, 2, 3, 4]);
        expect(laidOut([page(FIRST_GRID, [0, 1, 5, 7, 12])], FIRST_GRID, grid(3, 6))[0].cells).toEqual([0, 1, 2, 3, 4]);
    });
    it('makes no empty page of the empty places between two cards', () => {
        expect(laidOut([page(FIRST_GRID, [0, 20])], FIRST_GRID, grid(4, 1))).toEqual([{ cards: ['0.0'], cells: [0] }, { cards: ['0.1'], cells: [0] }]);
    });
    it('reads the cards in their places and not in the order they were put there', () => {
        const [a, b, c] = page(FIRST_GRID, 3);
        expect(laidOut([[c, a, b]], FIRST_GRID, grid(2, 2))[0].cards).toEqual(['0.1', '0.2', '0.0']);
    });
    it('takes a page whose cards were moved off the grid by hand in reading order, each to a cell of its own', () => {
        const [a, b, c] = page(FIRST_GRID, 3);
        const moved = [{ ...a, x: 300, y: 700 }, b, { ...c, x: b.x + 5, y: b.y + 5 }];
        expect(laidOut([moved], FIRST_GRID, grid(4, 8))[0]).toEqual({ cards: ['0.1', '0.2', '0.0'], cells: [0, 1, 2] });
        // One outside every cell, over the page's edge.
        expect(laidOut([[{ ...a, x: -140 }, b]], FIRST_GRID, grid(4, 8))[0]).toEqual({ cards: ['0.0', '0.1'], cells: [0, 1] });
        // On a page that runs on from one where every card is in its place: they follow those.
        const [joined] = laidOut([page(FIRST_GRID, 24), moved], FIRST_GRID, grid(4, 8));
        expect([joined.cards.slice(24), joined.cells]).toEqual([['1.1', '1.2', '1.0'], Array.from({ length: 27 }, (_, i) => i)]);
    });
    it('goes by the order they are read in, which is the video\'s, where it is not the order of their cells', () => {
        const [a, b] = page(FIRST_GRID, 2), flat = { width: a.width, height: 40 };
        // Two flat pictures side by side, the first at the foot of its cell and the second at the head of its own: two rows.
        const two = [{ ...flat, x: a.x, y: a.y + a.height - 40 }, { ...flat, x: b.x, y: b.y }];
        expect(readingOrder(two)).toEqual([1, 0]);
        expect(laidOut([two], FIRST_GRID, grid(4, 8))[0]).toEqual({ cards: ['0.1', '0.0'], cells: [0, 1] });
    });
    it('keeps the shape of each card in its new cell, in the middle of it', () => {
        const [cell] = boardCells(FIRST_GRID), to = boardCells(grid(2, 2))[0];
        const wide = { x: cell.x, y: cell.y + cell.height / 4, width: cell.width, height: cell.height / 2 };
        const [[{ box }]] = layAgain([[wide]], FIRST_GRID, grid(2, 2)).pages;
        expect(box).toEqual({ x: to.x, y: to.y + to.height / 4, width: to.width, height: to.height / 2 });
    });
    it('never loses a card, doubles one, changes their order or puts two in one cell, whatever the board and the grids', () => {
        // A small run of boards made up from a fixed seed: pages full, broken off, empty, with gaps.
        let seed = 7;
        const next = (most: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % most; };
        for (let turn = 0; turn < 600; turn++) {
            const from = every[next(every.length)], to = every[next(every.length)], size = from.across * from.down;
            const pages = Array.from({ length: 1 + next(4) }, () => {
                const kind = next(4);
                if (kind === 0) return [] as Box[];
                if (kind === 1) return page(from, size);
                return page(from, Array.from({ length: size }, (_, i) => i).filter(() => next(3) > 0));
            });
            // What is known of its pages: of none, of some of the first, of all.
            const known = Array.from({ length: next(pages.length) }, () => next(2) === 0), kept: BoardKept = known.length > 0 ? { ...from, runsOn: known } : from, runs = whichRunOn(pages, kept);
            const { pages: laid, begins, runsOn } = layAgain(pages, kept, to), said = `turn ${turn}: ${from.across}x${from.down} to ${to.across}x${to.down}`;
            const read = laid.flatMap((tiles) => readingOrder(tiles.map((t) => t.box)).map((i) => `${tiles[i].page}.${tiles[i].tile}`));
            expect(read, said).toEqual(pages.flatMap((tiles, p) => readingOrder(tiles).map((t) => `${p}.${t}`)));
            for (const tiles of laid) {
                const cells = cellsOf(to, tiles.map((t) => t.box));
                expect(cells.includes(-1), said).toBe(false);
                expect(new Set(cells).size, said).toBe(cells.length);
                expect([...cells].sort((a, b) => a - b), said).toEqual(cells);
            }
            pages.forEach((tiles, p) => {
                const first = readingOrder(tiles)[0];
                expect(begins[p], said).toBeGreaterThanOrEqual(p === 0 ? 0 : begins[p - 1]);
                if (first !== undefined) expect(laid[begins[p]].some((t) => t.page === p && t.tile === first), said).toBe(true);
                else if (!runs[p - 1] && !runs[p]) expect(laid[begins[p]], said).toEqual([]);
            });
            // What a teacher ended by hand is kept: the cards between two such ends are the same ones on the new grid, and on
            // the next. An empty page is left only where there is no card between two of them.
            const between = (boxes: readonly (readonly unknown[])[], on: readonly boolean[]) => boxes.reduce<number[]>((n, tiles, p) => { if (on[p - 1]) n[n.length - 1] += tiles.length; else n.push(tiles.length); return n; }, []);
            expect(between(laid, runsOn!), said).toEqual(between(pages, runs));
            expect(laid.filter((tiles) => tiles.length === 0).length, said).toBe(between(pages, runs).filter((n) => n === 0).length);
            const further = layAgain(laid.map((tiles) => tiles.map((t) => t.box)), { ...to, runsOn }, every[next(every.length)]);
            expect(between(further.pages, further.runsOn!), said).toEqual(between(pages, runs));
        }
    });
});

describe('GridsTried: one grid tried after another', () => {
    const board: BoardNow = { pages: [page(FIRST_GRID, [0, 1, 5, 7, 23]), page(FIRST_GRID, [0, 4]), []], grid: FIRST_GRID, current: 1 };
    /** Grids chosen on one project's board: each choice is what it made of the board, and the board it left. */
    const project = () => { const grids = new GridsTried(); return { grids, choose: (now: BoardNow, to: BoardGrid) => { const chosen = grids.choose(now, to); return { now: after(chosen, to), chosen }; } }; };

    it('gives the board back as it was when the grid it had is chosen again, however many were tried between', () => {
        const { choose } = project(), one = choose(board, grid(8, 8)), two = choose(one.now, grid(1, 3)), back = choose(two.now, FIRST_GRID);
        expect(two.now.pages.map((p) => p.length)).toEqual([3, 3, 1, 0]);
        expect(two.now.grid, 'the first page was full').toEqual({ ...grid(1, 3), runsOn: [yes, yes, no] });
        expect(back.now).toEqual(board);
        expect(back.chosen.pages.map((p) => p.length)).toEqual([5, 2, 0]);
        // With the pages of it that ran on: two of three cards, the last taken off the first.
        const small = grid(1, 3), ran: BoardNow = { pages: [page(small, 2), page(small, 3)], grid: { ...small, runsOn: [yes] }, current: 0 };
        const other = project(), large = other.choose(ran, grid(5, 5));
        expect([large.now.pages.map((p) => p.length), other.choose(large.now, small).now]).toEqual([[5], ran]);
    });
    it('and a card moved or made larger by hand is where the hand left it', () => {
        const [a, b, c] = page(FIRST_GRID, 3), byHand: BoardNow = { pages: [[a, { ...b, x: b.x + 9, y: b.y - 6 }, { ...c, width: 200, height: 200 }]], grid: FIRST_GRID, current: 0 };
        const { choose } = project(), one = choose(byHand, grid(2, 2));
        expect(cellsOf(grid(2, 2), one.now.pages[0])).toEqual([0, 1, 2]);
        expect(choose(one.now, FIRST_GRID).now).toEqual(byHand);
        // The grid it is on, chosen first of all, moves nothing either.
        expect(project().choose(byHand, FIRST_GRID).now).toEqual(byHand);
    });
    it('and so it does on a board that Undo has put back: the grids tried before it are known still', () => {
        const { choose } = project(), one = choose(board, grid(3, 4));
        choose(one.now, grid(2, 2));
        expect(choose(one.now, FIRST_GRID).now, 'the empty places too').toEqual(board);
        expect(project().choose(one.now, FIRST_GRID).now, 'where nothing is known of it, they have closed up').not.toEqual(board);
    });
    it('knows as many boards again as Undo has steps, and no more', () => {
        const { choose } = project(), one = choose(board, grid(3, 4)), others = (on: typeof choose, n: number, from = 1) => { for (let i = from; i < from + n; i++) on({ pages: [[{ x: i, y: 0, width: 9, height: 9 }]], grid: FIRST_GRID, current: 0 }, FIRST_GRID); };
        others(choose, 49);
        expect(choose(one.now, FIRST_GRID).now).toEqual(board);
        const more = project(), again = more.choose(board, grid(3, 4));
        others(more.choose, 50);
        expect(more.choose(again.now, FIRST_GRID).now).not.toEqual(board);
        // One that Undo has put back, and a grid was chosen on again, is as new as if it were chosen on for the first time.
        const twice = project(), first = twice.choose(board, grid(3, 4));
        others(twice.choose, 30);
        twice.choose(first.now, grid(2, 2));
        others(twice.choose, 30, 31);
        expect(twice.choose(first.now, FIRST_GRID).now).toEqual(board);
    });
    it('knows two boards apart that look alike, where a page runs on in one and was begun by hand in the other', () => {
        const one: BoardNow = { pages: [page(FIRST_GRID, 8)], grid: FIRST_GRID, current: 0 }, two: BoardNow = { pages: [page(FIRST_GRID, 5), page(FIRST_GRID, 3)], grid: FIRST_GRID, current: 0 };
        const { choose } = project(), ranOn = choose(one, grid(1, 5)), byHand = choose(two, grid(1, 5));
        expect(byHand.now.pages, 'they look alike').toEqual(ranOn.now.pages);
        expect(choose(ranOn.now, FIRST_GRID).now).toEqual(one);
        expect(choose(byHand.now, FIRST_GRID).now).toEqual(two);
    });
    it('names each card by its place on the board as it is, not as it was before the first', () => {
        const { choose } = project(), one = choose(board, grid(1, 2)), two = choose(one.now, grid(3, 3));
        // On one across and two down the seven cards were the tiles 0 and 1 of three pages and the first of a fourth.
        expect(two.chosen.pages[0].map((t) => `${t.page}.${t.tile}`)).toEqual(['0.0', '0.1', '1.0', '1.1', '2.0', '2.1', '3.0']);
    });
    it('begins again from the board as it is once a card has been added, moved or taken off', () => {
        const { choose } = project(), one = choose(board, grid(5, 5));
        const added: BoardNow = { ...one.now, pages: [[...one.now.pages[0], boardCells(grid(5, 5))[9]], ...one.now.pages.slice(1)] };
        const back = choose(added, FIRST_GRID);
        expect(cellsOf(FIRST_GRID, back.now.pages[0])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(choose(back.now, grid(5, 5)).now, 'the board it was with that card, and not the first').toEqual(added);
        // Its first card moved to a place after the others; and its second taken off.
        const [[first, second, ...others], ...rest] = one.now.pages;
        const moved = choose({ ...one.now, pages: [[{ ...first, ...boardCells(grid(5, 5))[20] }, second, ...others], ...rest] }, FIRST_GRID);
        expect(moved.chosen.pages[0].map((t) => t.tile), 'it is the last now').toEqual([1, 2, 3, 4, 5, 6, 0]);
        expect(cellsOf(FIRST_GRID, moved.now.pages[0])).toEqual([0, 1, 2, 3, 4, 5, 6]);
        const fewer = choose({ ...one.now, pages: [[first, ...others], ...rest] }, FIRST_GRID);
        expect(cellsOf(FIRST_GRID, fewer.now.pages[0])).toEqual([0, 1, 2, 3, 4, 5]);
    });
    it('joins the pages a small grid made again on a larger one, whichever of their cards has been taken off', () => {
        for (let gone = 0; gone < 12; gone++) {
            const { choose } = project(), one = choose({ pages: [page(FIRST_GRID, 12)], grid: FIRST_GRID, current: 0 }, grid(2, 2));
            const left = { ...one.now, pages: one.now.pages.map((tiles, p) => tiles.filter((_, t) => p * 4 + t !== gone)) };
            expect(choose(left, FIRST_GRID).now, `the ${gone + 1}th`).toEqual({ pages: [page(FIRST_GRID, 11)], grid: FIRST_GRID, current: 0 });
        }
        // Two pages of the teacher's own, one card a page, and one put in the place of another: two again.
        const { choose } = project(), one = choose({ pages: [page(FIRST_GRID, 5), page(FIRST_GRID, 3)], grid: FIRST_GRID, current: 1 }, grid(1, 1));
        const other = { ...one.now, pages: one.now.pages.map((tiles, p) => (p === 2 ? [{ ...tiles[0], height: 300 }] : tiles)) };
        expect([one.now.current, choose(other, FIRST_GRID).now.pages.map((p) => p.length)]).toEqual([5, [5, 3]]);
    });
    it('looks at the page the cards looked at are on now, and at the same one again when the first grid comes back', () => {
        const full: BoardNow = { pages: [page(FIRST_GRID, 24), page(FIRST_GRID, 24), page(FIRST_GRID, 10)], grid: FIRST_GRID, current: 2 };
        const { choose } = project(), one = choose(full, grid(8, 8)), two = choose(one.now, grid(2, 4)), back = choose(two.now, FIRST_GRID);
        expect([one.now.current, two.now.current, back.now.current]).toEqual([0, 6, 2]);
        // From the first page, where all three are one page for a while: it is the first again, not the last.
        const other = project(), all = other.choose({ ...full, current: 0 }, grid(8, 8));
        expect([all.now.pages.length, other.choose(all.now, FIRST_GRID).now.current]).toEqual([1, 0]);
    });
    it('looks at the page turned to since, where that was another: the first card on it is on the page shown next', () => {
        const { choose } = project(), one = choose({ pages: [page(FIRST_GRID, 24)], grid: FIRST_GRID, current: 0 }, grid(4, 1));
        expect([one.now.pages.length, one.now.current]).toEqual([6, 0]);
        // Turned to the fourth of the six, cards 13 to 16: they are on the second page of three, with 9 to 12 before them.
        const two = choose({ ...one.now, current: 3 }, grid(4, 2));
        expect(two.now.current).toBe(1);
        // On from there to the third, cards 17 to 24: the first of them is on the fifth page of six.
        const three = choose({ ...two.now, current: 2 }, grid(4, 1));
        expect(three.now.current).toBe(4);
        // Cards put on the page out of their order are looked at in it.
        const [a, b] = page(FIRST_GRID, 2), other = project(), apart = other.choose({ pages: [page(FIRST_GRID, 3), [b, a]], grid: FIRST_GRID, current: 1 }, grid(1, 1));
        expect([apart.now.pages.length, apart.now.current, apart.chosen.pages[3][0].tile]).toEqual([5, 3, 1]);
    });
    it('looks at an empty page as at any other', () => {
        const now: BoardNow = { pages: [page(FIRST_GRID, 24), []], grid: FIRST_GRID, current: 1 };
        const { choose } = project(), one = choose(now, grid(3, 3));
        expect([one.now.pages.map((p) => p.length), one.now.current]).toEqual([[9, 9, 6, 0], 3]);
        // And one turned to since; and one that runs on, whose cards have been taken off: the card after it is looked at.
        const other = project(), two = other.choose({ ...now, current: 0 }, grid(3, 3));
        expect(other.choose({ ...two.now, current: 3 }, FIRST_GRID).now.current).toBe(1);
        const ones = grid(1, 1), left: BoardNow = { pages: [page(ones, 1), [], page(ones, 1), page(ones, 1)], grid: { ...ones, runsOn: [yes, yes, yes] }, current: 1 };
        const pair = project().choose(left, grid(2, 1));
        expect([pair.now.pages.map((p) => p.length), pair.now.current]).toEqual([[2, 1], 0]);
    });
    it('changes nothing on a board with no cards but the grid', () => {
        const none = project().choose({ pages: [[]], grid: FIRST_GRID, current: 0 }, grid(3, 2));
        expect(none.now).toEqual({ pages: [[]], grid: grid(3, 2), current: 0 });
    });
    it('gives Undo and Redo the page that was looked at on the grid they put back, and says nothing where the grid is the one it was', () => {
        const { grids, choose } = project(), first: BoardNow = { pages: [page(FIRST_GRID, 24)], grid: FIRST_GRID, current: 0 };
        expect(grids.putBack(first), 'no grid has been chosen').toBeNull();
        const six = choose(first, grid(4, 1)), one = choose({ ...six.now, current: 4 }, FIRST_GRID);
        expect([six.now.current, one.now.current]).toEqual([0, 0]);
        expect(grids.putBack(first), 'something else undone, on the grid it is on').toBeNull();
        expect(grids.putBack(six.now), 'undone: the page she was at').toBe(4);
        expect(grids.putBack(six.now), 'and it is the grid it is on now').toBeNull();
        expect(grids.putBack(first), 'undone once more').toBe(0);
        expect(grids.putBack(six.now), 'done again').toBe(4);
        // A board that no grid was chosen on, or left so: nothing is known of it.
        expect(grids.putBack({ pages: [page(FIRST_GRID, 5)], grid: FIRST_GRID })).toBeNull();
    });
});

describe('readRunsOn: the pages that run on, as they were kept', () => {
    it('reads a yes or a no for each page', () => {
        for (const kept of [[], [yes], [no, yes, no]]) expect(readRunsOn(kept)).toEqual(kept);
    });
    it('reads nothing from what is not that', () => {
        for (const kept of [undefined, null, 0, true, 'true', {}, { 0: true, length: 1 }, [1], [yes, 0], ['true'], [null], [yes, undefined], [[yes]]]) expect(readRunsOn(kept), JSON.stringify(kept)).toBeNull();
    });
});

describe('the grid a project holds', () => {
    it('is the first one where it holds none, and on the first one it says nothing of it, as it never did', () => {
        expect(gridOf(defaultGrid())).toEqual(FIRST_GRID);
        expect(withGrid(defaultGrid(), FIRST_GRID)).toEqual(defaultGrid());
        expect(Object.keys(withGrid(withGrid(defaultGrid(), grid(3, 2)), FIRST_GRID)), 'put back on it').toEqual(Object.keys(defaultGrid()));
    });
    it('is the one it was given, with its other settings as they were, and the settings given are not changed', () => {
        const before = { ...defaultGrid(), contentThreshold: 240, rowBreakThreshold: 50 }, was = JSON.stringify(before);
        const on = withGrid(before, grid(5, 1));
        expect(on).toEqual({ contentThreshold: 240, rowBreakThreshold: 50, board: { across: 5, down: 1 } });
        expect(gridOf(on)).toEqual(grid(5, 1));
        expect(gridOf(withGrid(on, grid(1, 8)))).toEqual(grid(1, 8));
        expect(JSON.stringify(before)).toBe(was);
    });
    it('with which of its pages run on, also on the first one; where there is one page, or nothing is known, nothing is said of them', () => {
        const on = withGrid(defaultGrid(), { ...grid(2, 2), runsOn: [yes, no] });
        expect(on.board).toEqual({ across: 2, down: 2, runsOn: [yes, no] });
        expect(gridOf(withGrid(on, { ...FIRST_GRID, runsOn: [no] }))).toEqual({ ...FIRST_GRID, runsOn: [no] });
        expect(withGrid(on, { ...FIRST_GRID, runsOn: [] })).toEqual(defaultGrid());
        expect(Object.keys(withGrid(on, { ...grid(2, 2), runsOn: [] }).board!)).toEqual(['across', 'down']);
        const issues: Issue[] = [];
        expect(gridOf(normalizeGrid(JSON.parse(JSON.stringify(on)), issues))).toEqual({ across: 2, down: 2, runsOn: [yes, no] });
        expect(issues).toEqual([]);
        // Nothing of them that can be read: the grid is as it was, and that is said.
        for (const wrong of ['1', 1, true, {}, [0], [yes, 'no'], [null]]) {
            const said: Issue[] = [];
            expect(normalizeGrid({ board: { across: 2, down: 2, runsOn: wrong } }, said).board, JSON.stringify(wrong)).toEqual({ across: 2, down: 2 });
            expect(said.map((i) => [i.level, i.code, i.path, i.message])).toEqual([['warning', 'settings.value', 'gridConfig.board.runsOn',
                'Which of the board\'s pages run on from the one before could not be read. The cards are where they were.']]);
        }
        for (const none of [null, []]) {
            const said: Issue[] = [];
            expect([normalizeGrid({ board: { across: 2, down: 2, runsOn: none } }, said).board, said]).toEqual([{ across: 2, down: 2 }, []]);
        }
    });
    it('comes out of a file as it went in, for every grid there is, with nothing said', () => {
        for (const g of every) {
            const issues: Issue[] = [], read = normalizeGrid(JSON.parse(JSON.stringify(withGrid(defaultGrid(), g))), issues);
            expect(gridOf(read), `${g.across} across, ${g.down} down`).toEqual(g);
            expect(issues).toEqual([]);
        }
    });
    it('is the first one, and said, where the file holds something that is no grid; and unsaid where it holds nothing', () => {
        for (const wrong of [{ across: 9, down: 2 }, { across: 0, down: 2 }, { across: 2.5, down: 2 }, { across: '5', down: 2 }, { across: 5 }, [5, 2], 'five', 5, true, {}]) {
            const issues: Issue[] = [], read = normalizeGrid({ contentThreshold: 240, board: wrong }, issues);
            expect(read, JSON.stringify(wrong)).toEqual({ contentThreshold: 240 });
            expect(issues.map((i) => [i.level, i.code, i.path, i.message])).toEqual([['warning', 'settings.value', 'gridConfig.board',
                'How many cards go across the board and down could not be read, so it is 4 across and 6 down. The cards are where they were.']]);
        }
        for (const none of [{ contentThreshold: 240 }, { contentThreshold: 240, board: null }]) {
            const issues: Issue[] = [];
            expect(normalizeGrid(none, issues)).toEqual({ contentThreshold: 240 });
            expect(issues).toEqual([]);
        }
        const more: Issue[] = [];
        expect(normalizeGrid({ board: { across: 3, down: 2, colour: 'red' } }, more).board, 'what else stands in it is left out').toEqual({ across: 3, down: 2 });
        expect(more).toEqual([]);
    });
    it('goes with the video made from the board; made again, the board is on the grid its settings hold', async () => {
        const tiles = page(grid(3, 1), 3).map((box, i) => ({ ...box, picture: `data:image/jpeg;base64,/9j/4AAQ${i}`, card: ['beet', 'cherry', 'shh'][i] }));
        const input = { title: 'My board', pages: [{ width: BOARD_GRID.width, height: BOARD_GRID.height, tiles }], tempo: 60, instrument: 'clap' };
        const first = compileBoard({ ...input, grid: grid(3, 1) });
        expect(first.project.gridConfig).toEqual({ ...defaultGrid(), board: { across: 3, down: 1 } });
        expect(compileBoard({ ...input, grid: { ...grid(3, 1), runsOn: [yes] } }).project.gridConfig?.board, 'and which of its pages run on').toEqual({ across: 3, down: 1, runsOn: [yes] });
        expect(compileBoard({ ...input, grid: FIRST_GRID }).project.gridConfig, 'on the first one it says nothing').toEqual(defaultGrid());
        expect(compileBoard(input).project.gridConfig).toEqual(defaultGrid());

        const migrated = migrate(first.project);
        expect([migrated.ok, migrated.issues]).toEqual([true, []]);
        const seen: ProjectModel[] = [];
        const opened = await loadProject({ json: first.project }, new AssetStore(), { prepare: async (m) => m, commit: (m) => { seen.push(m); } });
        expect(opened.ok && opened.issues).toEqual([]);
        expect(gridOf(seen[0].settings.grid)).toEqual(grid(3, 1));

        // Made again with its audio changed, it is still on the grid it is on by then.
        const video = toDraft(seen[0]), turned = { ...video, settings: { ...video.settings, grid: withGrid(video.settings.grid, grid(2, 2)) } };
        const again = (its: typeof video) => gridOf(compileAgain({ title: 'My board', video: its, tempo: 100, instrument: 'clap' }).project.gridConfig!);
        expect([again(video), again(turned)]).toEqual([grid(3, 1), grid(2, 2)]);
        // Nothing else of the video depends on it.
        const { gridConfig: _a, ...one } = first.project, { gridConfig: _b, ...other } = compileBoard(input).project;
        expect(one).toEqual(other);
    });
});
