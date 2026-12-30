// The grid a board of cards is on: how many go across its page, and how many down. The teacher chooses it, before the
// first card or at any time after (src/workspace/grid-chooser.ts). A project says so only where it is not the first one
// (`gridConfig.board`), so a project on the first one is saved as it always was.
//
// It stands apart from the cells it makes (grid-slots.ts) and from the cards laid again on it (src/teach/lay-again.ts):
// every page that opens a saved project reads it, and most of them lay no cards. Pure: no page.

import type { GridConfig } from '../types';

export interface BoardGrid { readonly across: number; readonly down: number }

/** What a project keeps of its board's grid. */
export interface BoardKept extends BoardGrid {
    /**
     * For each page after the first: whether it runs on from the one before it, as a paragraph runs over the end of a page.
     * The app began it then, because that one was full (a smaller grid, or several pictures at once), and another grid
     * joins the two again; any other page was begun by hand, and stays one of its own. Of a page that this does not reach
     * (a board that no grid has been chosen on; a page added since) it is not known: see `whichRunOn`, lay-again.ts.
     */
    readonly runsOn?: readonly boolean[];
}

/** The most either way: eight across and eight down are 64 cards, the most a board can be timed with. */
export const GRID_MOST = 8;

/** The grid a board is on until another is chosen, and the one a project is on that says nothing of it. */
export const FIRST_GRID: BoardGrid = { across: 4, down: 6 };

export const sameGrid = (a: BoardGrid, b: BoardGrid): boolean => a.across === b.across && a.down === b.down;

const canBe = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= GRID_MOST;

/** A grid as it was kept (in a project, or on the device), or null for anything that is not one. */
export function readGrid(kept: unknown): BoardGrid | null {
    if (typeof kept !== 'object' || kept === null) return null;
    const { across, down } = kept as { across?: unknown; down?: unknown };
    return canBe(across) && canBe(down) ? { across, down } : null;
}

/** Which pages run on, as a project holds it, or null for anything that is not that. */
export const readRunsOn = (kept: unknown): readonly boolean[] | null =>
    (Array.isArray(kept) && kept.every((on) => typeof on === 'boolean') ? [...kept] : null);

/** The grid a project's board is on, and which of its pages run on. */
export const gridOf = (settings: GridConfig): BoardKept => settings.board ?? FIRST_GRID;

/** A project's grid settings with its board on `grid`. On the first one, with nothing known of its pages, they say nothing of it, as they never did. */
export function withGrid(settings: GridConfig, { across, down, runsOn = [] }: BoardKept): GridConfig {
    const { board: _before, ...rest } = settings;
    if (sameGrid({ across, down }, FIRST_GRID) && runsOn.length === 0) return rest;
    return { ...rest, board: { across, down, ...(runsOn.length > 0 ? { runsOn: [...runsOn] } : {}) } };
}
