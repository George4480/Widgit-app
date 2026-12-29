// The grid a "make your own" board is laid out on: equal, square cells in reading order, as many across and down as the
// teacher chooses (board-grid.ts), and which of them is the next one with nothing in it. A card picked from a tray goes
// into that cell.
//
// The cells are guides, not tiles: nothing is saved for an empty one, only the grid itself where it was changed
// (`gridConfig.board`). A cell counts as taken when the centre of a tile is inside it, so a tile that has been nudged a
// little, or resized, still holds its cell. Pure: no page.

import { FIRST_GRID, type BoardGrid } from './board-grid';
import type { Box } from './keep-shape';

export interface GridSpec {
    /** The page, in its own pixels. */
    readonly width: number;
    readonly height: number;
    readonly cols: number;
    readonly rows: number;
    /** The space between cells, and the least space round the edge. */
    readonly gap: number;
    readonly margin: number;
}

/** The A4 page, 4 across and 6 down: 24 cells of 153 px. The page every board has, and the grid it begins on. */
export const BOARD_GRID: GridSpec = { width: 794, height: 1123, cols: FIRST_GRID.across, rows: FIRST_GRID.down, gap: 24, margin: 40 };

/** The cells of a grid, square, as large as fit, centred, in reading order (across, then down). */
export function gridCells(spec: GridSpec): Box[] {
    const { width, height, cols, rows, gap, margin } = spec;
    const side = Math.max(1, Math.floor(Math.min((width - 2 * margin - (cols - 1) * gap) / cols, (height - 2 * margin - (rows - 1) * gap) / rows)));
    const left = Math.round((width - (cols * side + (cols - 1) * gap)) / 2);
    const top = Math.round((height - (rows * side + (rows - 1) * gap)) / 2);
    const cells: Box[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ x: left + c * (side + gap), y: top + r * (side + gap), width: side, height: side });
    return cells;
}

/** The space between two cards on the first grid, as a part of a card's side there. */
const GAP_PART = BOARD_GRID.gap / gridCells(BOARD_GRID)[0].width;

/**
 * The cells of a board's page on the grid chosen, as large as the page has room for. Small cards stand as close to each
 * other, for their size, as the first grid's do; large ones no further apart. A grid that leaves room on the page has it
 * under its cards and not over them: its first row is no lower than the first grid's, in sight under the tray.
 */
export function boardCells(grid: BoardGrid, page: { readonly width: number; readonly height: number } = BOARD_GRID): Box[] {
    const { width, height } = page, { margin } = BOARD_GRID;
    const side = Math.min(
        (width - 2 * margin) / (grid.across + (grid.across - 1) * GAP_PART),
        (height - 2 * margin) / (grid.down + (grid.down - 1) * GAP_PART),
    );
    const gap = Math.max(0, Math.min(BOARD_GRID.gap, Math.floor(side * GAP_PART)));
    const cells = gridCells({ width, height, margin, gap, cols: grid.across, rows: grid.down });
    const lower = Math.max(0, cells[0].y - gridCells({ ...BOARD_GRID, width, height })[0].y);
    return lower > 0 ? cells.map((cell) => ({ ...cell, y: cell.y - lower })) : cells;
}

const centreIn = (cell: Box, t: Box): boolean => {
    const cx = t.x + t.width / 2, cy = t.y + t.height / 2;
    return cx >= cell.x && cx < cell.x + cell.width && cy >= cell.y && cy < cell.y + cell.height;
};

/** The index of the first cell no tile's centre is in, or -1 if every cell is taken. */
export function firstFreeCell(cells: readonly Box[], tiles: readonly Box[]): number {
    return cells.findIndex((cell) => !tiles.some((t) => centreIn(cell, t)));
}

/**
 * Where the next card goes: on the current page if it has a free cell, otherwise on the first later page that has,
 * otherwise on an earlier one. `pages` holds each page's tiles. Null when every cell of every page is taken.
 */
export function nextFreeSlot(cells: readonly Box[], pages: readonly (readonly Box[])[], current: number): { page: number; cell: number } | null {
    for (let step = 0; step < pages.length; step++) {
        const page = (current + step) % pages.length;
        const cell = firstFreeCell(cells, pages[page]);
        if (cell >= 0) return { page, cell };
    }
    return null;
}

/**
 * Where the next `count` cards go, in order: each where `nextFreeSlot` puts it once the ones before it are down, the
 * page it went to being the current one for the next (as it is when cards are pressed one after another). When every
 * cell of every page is taken the rest go on new pages after the last one: a `page` of `pages.length` or more is a page
 * still to be added. Several pictures chosen at once are placed by this, so none of them is left out for want of room.
 */
export function nextFreeSlots(cells: readonly Box[], pages: readonly (readonly Box[])[], current: number, count: number): { page: number; cell: number }[] {
    if (cells.length === 0) return [];
    const held = pages.map((tiles) => [...tiles]);
    const slots: { page: number; cell: number }[] = [];
    let at = current;
    for (let i = 0; i < count; i++) {
        let slot = held.length > 0 ? nextFreeSlot(cells, held, at) : null;
        if (!slot) {
            held.push([]);
            slot = { page: held.length - 1, cell: 0 };
        }
        held[slot.page].push(cells[slot.cell]);
        slots.push(slot);
        at = slot.page;
    }
    return slots;
}

/**
 * How many tiles a row holds when pictures are added together to a page whose tiles are not on these cells (See Song's
 * own page, computeGridSlot in index.tsx): as many as fit across the page, between margins as wide as the one on the
 * left, and never fewer than the longest row already there. So a sheet four across takes four, and a blank board takes
 * as many as its width holds, where one picture at a time makes a column. All in the page's pixels: its width, where
 * its leftmost tile begins, a tile's width, and the space between two.
 */
export function rowAcross(page: number, left: number, tile: number, gap: number, longest: number): number {
    const fit = tile + gap > 0 ? Math.floor((page - 2 * left + gap) / (tile + gap)) : 0;
    return Math.max(1, longest, fit);
}

/** Whether two boxes share any area: boxes that only touch do not. */
export const boxesOverlap = (a: Box, b: Box): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * A slot found for a new tile, kept off the tiles already there: itself where it lies on none of them, otherwise the
 * same size under all of them, `gap` below the lowest and starting at `x`. Pictures added together are placed by the
 * slots the tiles there are read as (computeGridSlot in index.tsx), and a tile's own box can be bigger than the slot it
 * is read as, or stand where no slot is; this is what makes "several at once land on no tile" true of any page.
 */
export function slotClearOf(slot: Box, tiles: readonly Box[], below: { readonly x: number; readonly gap: number }): Box {
    if (!tiles.some((t) => boxesOverlap(slot, t))) return slot;
    return { ...slot, x: below.x, y: Math.ceil(Math.max(...tiles.map((t) => t.y + t.height)) + below.gap) };
}
