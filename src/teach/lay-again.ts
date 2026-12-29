// A board of cards laid again on another grid (src/geometry/board-grid.ts). The cards keep their order, which is the order
// their video plays them in, and none is left out.
//
// Pure: no page. What is done with the answer is the page's (`chooseGrid` of the makers' door, index.tsx).

import { sameGrid, type BoardGrid, type BoardKept } from '../geometry/board-grid';
import { boardCells, firstFreeCell } from '../geometry/grid-slots';
import { fitInside, type Box } from '../geometry/keep-shape';
import { readingOrder } from './reading-order';

/** A tile of the board by its place: its page, and which of the page's tiles it is. */
export interface TileAt { readonly page: number; readonly tile: number }
/** A page of the board laid again: the tiles that go on it, in the order of its cells, each with its new box. */
export type LaidPage = readonly (TileAt & { readonly box: Box })[];
export interface Laid {
    readonly pages: readonly LaidPage[];
    /** For each page as it was: the page its cards begin on now. */
    readonly begins: readonly number[];
    /** Which of the pages after the first run on from the one before (`BoardKept.runsOn`). */
    readonly runsOn?: readonly boolean[];
}

/**
 * The cell each tile of a page stands in, where each has one of its own and they are read in the order of their cells;
 * null for a page whose tiles were put elsewhere by hand. (Two small pictures side by side, one high in its cell and one
 * low, are read as two rows.)
 */
function standing(cells: readonly Box[], tiles: readonly Box[]): number[] | null {
    const at = tiles.map((tile) => cells.findIndex((cell) => firstFreeCell([cell], [tile]) < 0));
    const read = readingOrder(tiles).map((t) => at[t]);
    return read.every((cell, i) => cell > (i === 0 ? -1 : read[i - 1])) ? at : null;
}

/**
 * Which of a board's pages after the first run on from the one before. Where that is not known, one with cards on it does
 * if the last cell of the page before is taken: that one was full. A page that ends before that was ended by hand.
 */
export function whichRunOn(pages: readonly (readonly Box[])[], grid: BoardKept): boolean[] {
    const cells = boardCells(grid), last = [cells[cells.length - 1]];
    return pages.slice(1).map((tiles, i) => grid.runsOn?.[i] ?? (tiles.length > 0 && firstFreeCell(last, pages[i]) < 0));
}

/**
 * A board's pages laid again on another grid.
 *
 * - The cards keep their order. They follow each other over the pages that run on; any other page begins one of its own.
 * - With as many across as before, every card keeps its place in its row, and a place left empty stays empty. With more
 *   or fewer the rows are other rows, so the cards follow one another and the empty places close up. They do on any grid
 *   where a card has been put by hand where it stands in no place.
 * - No card is left out: there are as many pages as they need. An empty page that a teacher added stays one.
 */
export function layAgain(pages: readonly (readonly Box[])[], from: BoardKept, to: BoardGrid): Laid {
    const was = boardCells(from), cells = boardCells(to), joined = whichRunOn(pages, from);
    const at = pages.map((tiles) => standing(was, tiles));
    const laid: LaidPage[] = [], begins: number[] = [], starts = new Set<number>();
    for (let first = 0, next = 0; first < pages.length; first = next) {
        next = first + 1;
        while (joined[next - 1]) next++;
        // The cards of the pages that run on, each with its place among the cells of all the pages they go to.
        const run: { page: number; tile: number; place: number }[] = [];
        const rows = from.across === to.across && at.slice(first, next).every((stands) => stands !== null);
        for (let page = first; page < next; page++) {
            for (const tile of readingOrder(pages[page])) run.push({ page, tile, place: rows ? (page - first) * was.length + at[page]![tile] : run.length });
        }
        starts.add(laid.length);
        for (let page = 0; run.length > 0 && page * cells.length <= run[run.length - 1].place; page++) {
            const here = run.filter((card) => Math.floor(card.place / cells.length) === page);
            if (here.length === 0) continue;
            for (const card of here) begins[card.page] ??= laid.length;
            laid.push(here.map((card) => {
                const box = pages[card.page][card.tile];
                return { page: card.page, tile: card.tile, box: fitInside(cells[card.place % cells.length], box.width / box.height) };
            }));
        }
        if (run.length === 0) laid.push([]);
        // A page with no card of its own is where the cards after it begin, or the last ones before it are.
        for (let page = next - 1, after = laid.length - 1; page >= first; page--) after = begins[page] ??= after;
    }
    return { pages: laid, begins, runsOn: laid.slice(1).map((_, i) => !starts.has(i + 1)) };
}

/** A board on show: the boxes of its pages' tiles, the grid it is on, and the page looked at. */
export interface BoardNow {
    readonly pages: readonly (readonly Box[])[];
    readonly grid: BoardKept;
    readonly current: number;
}

/** What is looked at on a board: the first card of the page on show, by its place; or the page itself, where it has none. */
interface Looked { readonly page: number; readonly tile: number | null }
/** A board that a grid was chosen on, or that one left, as it was before the first of the grids tried one after another. */
interface Tried {
    readonly pages: readonly (readonly Box[])[];
    readonly grid: BoardKept;
    /** Where each tile of `pages` is now, and the page each of `pages` begins on. */
    readonly now: readonly (readonly TileAt[])[];
    readonly begins: readonly number[];
    readonly looked: Looked;
}
const pageOf = ({ now, begins }: Tried, { page, tile }: Looked): number => (tile === null ? begins[page] : now[page][tile].page);

const stateOf = (pages: readonly (readonly Box[])[], { across, down, runsOn = [] }: BoardKept): string =>
    JSON.stringify([across, down, runsOn, pages.map((tiles) => tiles.map((t) => [t.x, t.y, t.width, t.height]))]);

/** How many boards are remembered: as many as Undo has steps. */
const REMEMBERED = 50;

/**
 * The grids chosen on one project's board.
 *
 * Those tried one after another, with nothing else changed between, are each laid from the board as it was before the
 * first of them. So the grid it had, chosen again, puts every card back where it was, with the empty places and the pages
 * that the grids between had closed up. Each board is known by how it stands, so this holds of one that Undo has put back too.
 */
export class GridsTried {
    private readonly boards = new Map<string, Tried>();
    /** The grid the board was on when it was last heard of. */
    private on: BoardGrid | null = null;

    private remember(state: string, board: Tried): void {
        this.boards.delete(state);   // so that it is the newest again
        this.boards.set(state, board);
        if (this.boards.size > REMEMBERED) this.boards.delete(this.boards.keys().next().value!);
    }

    /** The board on the grid chosen, each tile named by its place on the board as it is, and the page to look at. */
    choose({ pages, grid, current }: BoardNow, to: BoardGrid): Laid & { readonly current: number } {
        const state = stateOf(pages, grid);
        const before = this.boards.get(state) ?? {
            pages, grid, now: pages.map((tiles, page) => tiles.map((_, tile) => ({ page, tile }))), begins: pages.map((_, page) => page), looked: { page: 0, tile: null },
        };
        // What was looked at is looked at still while its page is on show. Where another has been turned to since, it is the
        // first card of that one, by its place on the board as it was before.
        const first = readingOrder(pages[current])[0];
        const looked = pageOf(before, before.looked) === current ? before.looked
            : first === undefined ? { page: before.begins.indexOf(current), tile: null }
            : before.now.flatMap((tiles, page) => tiles.map((at, tile) => ({ at, page, tile }))).find(({ at }) => at.page === current && at.tile === first)!;
        this.remember(state, { ...before, looked });

        const laid: Laid = sameGrid(before.grid, to)
            ? { pages: before.pages.map((tiles, page) => tiles.map((box, tile) => ({ page, tile, box }))), begins: before.pages.map((_, page) => page), runsOn: before.grid.runsOn }
            : layAgain(before.pages, before.grid, to);
        const now = before.pages.map((tiles) => tiles.map((): TileAt => ({ page: 0, tile: 0 })));
        laid.pages.forEach((tiles, page) => tiles.forEach((t, tile) => { now[t.page][t.tile] = { page, tile }; }));
        const after = { ...before, now, begins: laid.begins, looked };
        this.remember(stateOf(laid.pages.map((tiles) => tiles.map((t) => t.box)), { ...to, runsOn: laid.runsOn }), after);
        this.on = to;
        return { ...laid, pages: laid.pages.map((tiles) => tiles.map((t) => ({ ...before.now[t.page][t.tile], box: t.box }))), current: pageOf(after, looked) };
    }

    /**
     * The page to look at on a board that Undo or Redo has put back on another grid: the one that was looked at when it was
     * on that before. Null where the grid is the one it was on, or the board is not known.
     */
    putBack({ pages, grid }: Omit<BoardNow, 'current'>): number | null {
        if (this.on === null || sameGrid(this.on, grid)) return null;
        this.on = grid;
        const board = this.boards.get(stateOf(pages, grid));
        return board ? pageOf(board, board.looked) : null;
    }
}
