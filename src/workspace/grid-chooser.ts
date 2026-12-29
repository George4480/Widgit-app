// How many cards go across a board's page, and how many down: the Grid button in the strip over the page, and the
// squares it opens, eight by eight. The block up to the square pointed at is the grid that square chooses. One press sets
// both numbers, before the first card or at any time after; the cards already on the board are laid again in their order
// (`chooseGrid` of the door).

import { FIRST_GRID, GRID_MOST, readGrid, sameGrid, type BoardGrid } from '../geometry/board-grid';
import { BOARD_GRID, boardCells } from '../geometry/grid-slots';
import type { MakeDoor } from './make-door';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

/** The grid the last board of a kind of card was put on, on this device: the one the next begins on. */
const GRID_KEPT = 'seesong.make.grid';
export function keptGrid(kind: string): BoardGrid {
    try { return readGrid(JSON.parse(localStorage.getItem(`${GRID_KEPT}.${kind}`) ?? 'null')) ?? FIRST_GRID; } catch { return FIRST_GRID; }
}
function keepGrid(kind: string, grid: BoardGrid): void {
    try {
        if (sameGrid(grid, FIRST_GRID)) localStorage.removeItem(`${GRID_KEPT}.${kind}`);
        else localStorage.setItem(`${GRID_KEPT}.${kind}`, JSON.stringify({ across: grid.across, down: grid.down }));
    } catch { /* private browsing: not kept */ }
}

const says = (grid: BoardGrid) => `${grid.across} across, ${grid.down} down`;

/** A drawing in the hand of the app's own small pictures. */
function drawing(viewBox: string, inside: string): SVGSVGElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'pi');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.innerHTML = inside;
    return svg;
}

/** The board's page in small, its cards where the grid puts them. */
function pageOn(grid: BoardGrid): SVGSVGElement {
    const { width, height } = BOARD_GRID, edge = 56;
    const cards = boardCells(grid).map((cell) => `<rect x="${cell.x}" y="${cell.y}" width="${cell.width}" height="${cell.height}" rx="${Math.round(cell.width / 6)}"/>`).join('');
    return drawing(`${-edge} ${-edge} ${width + 2 * edge} ${height + 2 * edge}`,
        `<rect width="${width}" height="${height}" rx="70" fill="#fff" stroke="#1b1740" stroke-width="${edge}"/><g fill="#7a72e0">${cards}</g>`);
}

/**
 * The press that last opened the squares or put them away. They come and go under it, so the second press of a double one
 * would fall on what is there then: a square that nobody chose, or the card, Add page or Video that stood behind them. It
 * is passed over: a mouse's where the browser counts it as that, by the speed the person has set, and a finger's where it
 * comes within 0.4 seconds. The first press that is one of its own ends it: the page is listened to no longer.
 */
let turned: { readonly x: number; readonly y: number; readonly mouse: boolean; at: number };
const PRESSES = ['touchstart', 'mousedown', 'click'] as const, NEAR = 24, SOON = 400;
const placeOf = (e: MouseEvent | TouchEvent) => ('changedTouches' in e ? e.changedTouches[0] : e);
function passOver(e: MouseEvent | TouchEvent): void {
    const { clientX, clientY } = placeOf(e);
    if (Math.hypot(clientX - turned.x, clientY - turned.y) <= NEAR && (turned.mouse ? e.detail > 1 : e.timeStamp - turned.at <= SOON)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        turned.at = e.timeStamp;
        return;
    }
    for (const press of PRESSES) window.removeEventListener(press, passOver, true);
}
function turn(e: MouseEvent | TouchEvent): void {
    if (e.type === 'click' && e.detail === 0) return;   // the keyboard's
    const { clientX, clientY } = placeOf(e);
    turned = { x: clientX, y: clientY, mouse: (e as Partial<PointerEvent>).pointerType === 'mouse', at: e.timeStamp };
    for (const press of PRESSES) window.addEventListener(press, passOver, { capture: true, passive: false });
}

/** The Grid button and its squares, on a page that makes a board from one `kind` of card. `choose` puts the board on a grid. */
export function wireGrid(door: MakeDoor, kind: string, choose: (grid: BoardGrid) => Promise<void>): void {
    const button = byId<HTMLButtonElement>('make-grid'), picture = byId('make-grid-ico');
    const dialog = byId<HTMLDialogElement>('grid-chooser'), shown = byId('grid-shown'), holder = byId('grid-squares');
    if (!button || !picture || !dialog || !shown || !holder) return;

    // The button shows the grid the board is on. The strip tells of it at every change of the board: it is drawn again
    // only where the grid is another one. Where there is none to choose, there is no button.
    let drawn: BoardGrid | null = null, on = -1;
    door.onGrid((grid, board) => {
        const same = board === on;
        button.hidden = grid === null;
        if (grid === null || !same) dialog.close();   // they are for the board they were opened on, while it is on show
        if (grid === null) return;
        on = board;
        if (drawn !== null && sameGrid(drawn, grid)) return;
        // Another grid on the same board was chosen here, or is there by Undo or Redo: the next board begins on it. One
        // that came with a board that opened was not.
        if (same) keepGrid(kind, grid);
        drawn = grid;
        picture.replaceChildren(pageOn(grid));
        button.title = `Grid: ${says(grid)}`;
        button.setAttribute('aria-label', button.title);
    });

    const gridAt = (i: number): BoardGrid => ({ across: i % GRID_MOST + 1, down: Math.floor(i / GRID_MOST) + 1 });
    const squareOf = (grid: BoardGrid) => (grid.down - 1) * GRID_MOST + grid.across - 1;
    const squares = Array.from({ length: GRID_MOST ** 2 }, (_, i) => {
        const square = document.createElement('button');
        square.type = 'button';
        square.setAttribute('aria-label', says(gridAt(i)));
        return square;
    });
    holder.replaceChildren(...squares);

    /** The block a square stands for, its page in small, and its two numbers. */
    const show = (grid: BoardGrid) => {
        squares.forEach((square, i) => { const { across, down } = gridAt(i); square.classList.toggle('is-in', across <= grid.across && down <= grid.down); });
        const number = (n: number, arrow: string) => { const b = document.createElement('b'); b.append(drawing('0 0 24 24', `<path d="${arrow}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`), String(n)); return b; };
        shown.replaceChildren(pageOn(grid), number(grid.across, 'M3 12h18M7 7l-5 5 5 5M17 7l5 5-5 5'), number(grid.down, 'M12 3v18M7 7l5-5 5 5M7 17l5 5 5-5'));
    };
    /** With nothing pointed at: the square the keyboard is on, which is the board's own grid until an arrow moves it. */
    const rest = () => { const at = squares.indexOf(document.activeElement as HTMLButtonElement); show(at < 0 ? door.grid() : gridAt(at)); };
    /** Under the button, moved in from the window's edges where it would go over them. */
    const place = () => {
        const at = button.getBoundingClientRect(), { width, height } = dialog.getBoundingClientRect(), edge = 4;
        dialog.style.left = `${Math.max(edge, Math.min(at.left, document.documentElement.clientWidth - width - edge))}px`;
        dialog.style.top = `${Math.max(edge, Math.min(at.bottom + edge, window.innerHeight - height - edge))}px`;
    };
    const shut = (e: MouseEvent | TouchEvent) => { dialog.close(); turn(e); };
    const take = (i: number, e: MouseEvent | TouchEvent) => { shut(e); void choose(gridAt(i)); };

    button.addEventListener('click', (e) => {
        const at = squareOf(door.grid());
        squares.forEach((square, i) => { square.tabIndex = i === at ? 0 : -1; if (i === at) square.setAttribute('aria-current', 'true'); else square.removeAttribute('aria-current'); });
        dialog.showModal();
        squares[at].focus();
        rest();
        place();
        turn(e);
    });
    window.addEventListener('resize', () => { if (dialog.open) place(); });
    byId('grid-close')?.addEventListener('click', shut);
    // A press beside it puts it away, and does nothing to what is behind it.
    dialog.addEventListener('click', (e) => { if (e.target === dialog) shut(e); });
    // Enter held down presses again and again: the squares would come and go for as long as it is held.
    const heldDown = (e: KeyboardEvent) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); };
    button.addEventListener('keydown', heldDown);
    dialog.addEventListener('keydown', heldDown);

    const under = (at: { clientX: number; clientY: number }) => squares.indexOf(document.elementFromPoint(at.clientX, at.clientY)?.closest('#grid-squares > button') as HTMLButtonElement);
    const point = (e: PointerEvent) => { const i = under(e); if (i >= 0) show(gridAt(i)); else rest(); };
    holder.addEventListener('pointerdown', point);
    holder.addEventListener('pointermove', point);
    holder.addEventListener('pointerleave', rest);
    holder.addEventListener('focusin', rest);
    // The square the press ends on: with a mouse that is moved on while it is held down, the click is the holder's.
    holder.addEventListener('click', (e) => {
        const at = squares.indexOf(e.target as HTMLButtonElement);
        const i = at >= 0 ? at : under(e);
        if (i >= 0) take(i, e);
    });
    // A finger may slide over the squares and lift where the block is right. The slide is theirs: left to the browser, a
    // quick one is a flick, and the next tap, wherever it is, only stops it.
    holder.addEventListener('touchmove', (e) => { if (e.touches.length === 1) e.preventDefault(); }, { passive: false });
    // Only one finger chooses: two are there to see the page larger, or one of them is a palm.
    let one = false;
    dialog.addEventListener('touchstart', (e) => { one = e.touches.length === 1; }, { passive: true });
    // The browser sends no click for a finger that has moved; for one that has not, this is its click, and the browser's
    // own is not to come after it: the squares are away by then, and it would press what stands behind them.
    holder.addEventListener('touchend', (e) => {
        if (!one) return;
        one = false;
        e.preventDefault();
        const i = under(e.changedTouches[0]);
        if (i >= 0) take(i, e);
    });
    dialog.addEventListener('keydown', (e) => {
        e.stopPropagation();   // the page's own keys (Undo, Delete) are not for the board behind
        const at = squares.indexOf(document.activeElement as HTMLButtonElement);
        if (at < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
        const { across, down } = gridAt(at);
        const to: Record<string, BoardGrid> = {
            ArrowLeft: { across: across - 1, down }, ArrowRight: { across: across + 1, down }, Home: { across: 1, down }, End: { across: GRID_MOST, down },
            ArrowUp: { across, down: down - 1 }, ArrowDown: { across, down: down + 1 }, PageUp: { across, down: 1 }, PageDown: { across, down: GRID_MOST },
        };
        if (!Object.hasOwn(to, e.key)) return;
        e.preventDefault();
        const next = readGrid(to[e.key]);
        if (next === null) return;   // the edge
        squares[at].tabIndex = -1;
        squares[squareOf(next)].tabIndex = 0;
        squares[squareOf(next)].focus();
    });
}
