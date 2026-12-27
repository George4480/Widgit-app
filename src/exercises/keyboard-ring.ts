// Where the keyboard is among a few choices is ringed, in every browser.
//
// A browser says when a ring is due (:focus-visible), and the pages' rings follow it. WebKit does not say so of a
// choice reached by an arrow key from the one beside it, even where Tab brought the keyboard to the group: the ring was
// drawn on the choice Tab reached and lost at the next. So the page keeps its own note of whether the keyboard or a
// pointer was used last, on the page's root (`data-keys`), and a choice that has the focus while the note stands is
// ringed too (the styles: `:root[data-keys] input[type="radio"]:focus + …`). A key that only shifts another is not
// the keyboard being used. Nor is a key pressed while Ctrl, Cmd or Alt is held (undo, zoom, copy): a browser gives no
// ring for those, and a card pressed with the pointer was ringed at Ctrl+Z.

const SHIFTS = new Set(['Shift', 'Control', 'Alt', 'Meta']);
let noting = false;

/** Whether the keyboard was used last, by the page's own note: true of a choice an arrow key has just reached, in every browser. */
export const keysInUse = (): boolean => document.documentElement.hasAttribute('data-keys');

/** Keeps the note from now on. Asked for more than once, it is kept once. */
export function noteTheKeyboard(): void {
    if (noting) return;
    noting = true;
    const root = document.documentElement;
    document.addEventListener('keydown', (e) => { if (!SHIFTS.has(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) root.setAttribute('data-keys', ''); }, true);
    document.addEventListener('pointerdown', () => root.removeAttribute('data-keys'), true);
}
