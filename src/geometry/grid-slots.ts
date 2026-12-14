// The grid a "make your own" board is laid out on: a fixed set of equal, square cells in reading order, and which of
// them is the next one with nothing in it. A card picked from a tray goes into that cell.
//
// The cells are guides, not tiles: nothing is saved for an empty one. A cell counts as taken when the centre of a
// tile is inside it, so a tile that has been nudged a little, or resized, still holds its cell. Pure: no page.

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

/** The A4 page, 4 across and 6 down: 24 cells of 150 px. */
export const BOARD_GRID: GridSpec = { width: 794, height: 1123, cols: 4, rows: 6, gap: 24, margin: 40 };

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
