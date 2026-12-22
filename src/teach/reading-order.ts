// The order a board's tiles are read in: its rows from the top, each from the left. A board made from cards is timed in
// this order (src/teach/compile-board.ts), and See Song's lanes ask whether a board's cues are still in it. It stands in
// a file of its own, with nothing of the board maker's beside it, so that the app's page can ask without fetching the
// maker. Pure.

/** A tile's place on its page. */
export interface Placed { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** Where the tiles of a page fall in reading order: rows from the top (tiles whose middles are within 0.6 of a tile's height share a row), each row left to right. Returns indexes into `tiles`. */
export function readingOrder(tiles: readonly Placed[]): number[] {
    const byMiddle = tiles.map((t, i) => ({ i, cy: t.y + t.height / 2, x: t.x, h: t.height })).sort((a, b) => a.cy - b.cy || a.x - b.x);
    const rows: { cy: number; h: number; items: typeof byMiddle }[] = [];
    for (const t of byMiddle) {
        const row = rows.find((r) => Math.abs(r.cy - t.cy) <= 0.6 * Math.max(r.h, t.h));
        if (row) row.items.push(t); else rows.push({ cy: t.cy, h: t.h, items: [t] });
    }
    return rows.flatMap((r) => r.items.sort((a, b) => a.x - b.x).map((t) => t.i));
}
