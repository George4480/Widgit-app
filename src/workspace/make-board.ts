// Making a board of your own from an area's cards (Rhythm's, for now).
//
// There is one production line (define the tiles, set their order, time them to a song, restyle, export) and
// every area uses it; what differs is only the material it draws on. This file is the part that is about that
// material: it offers an area's cards as a tray along the bottom of the Define view, and a click on a card drops it
// into the next empty slot of the page's grid. It does not build a project of its own and does not know the page
// beyond the `door` it is lent, so it is not a second app.
//
// It is a separate file on purpose: the page imports it only when the address says `?make=<area>`, so See Song is no
// bigger for a teacher who never makes a board this way.

import { BOARD_GRID, gridCells, nextFreeSlot } from '../geometry/grid-slots';
import type { Box } from '../geometry/keep-shape';
import { resourceSetFor, type ResourceSet } from '../teach/resource-sets';
import { CARD_FILES } from './card-art';

/** What the page lends: the parts of itself a board being made has to go through. */
export interface MakeDoor {
    /** Start the project: one blank page on the Define view, with the song the person added, if any. */
    start(): Promise<void>;
    /** Every page's tiles, as boxes in the page's own pixels. */
    pageTiles(): Box[][];
    currentPage(): number;
    /** Put a picture on a page in a box (one undo step), and show that page. */
    placeTile(page: number, box: Box, picture: HTMLImageElement): void;
    /** What a person using a screen reader should hear. */
    say(text: string): void;
}

export type MakeResult = { ok: true } | { ok: false; message: string };

/** A blob as a data URL. A picture held that way is saved into undo snapshots as it is; one loaded from a file address would be drawn out and re-encoded each time. */
const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The picture could not be read.'));
    reader.readAsDataURL(blob);
});

const loaded = new Map<string, Promise<HTMLImageElement>>();
function cardPicture(id: string): Promise<HTMLImageElement> {
    let p = loaded.get(id);
    if (!p) {
        const file = Object.hasOwn(CARD_FILES, id) ? CARD_FILES[id] : undefined;
        p = (async () => {
            if (!file) throw new Error(`No picture for the card "${id}".`);
            const response = await fetch(file.url);
            if (!response.ok) throw new Error(`The picture for "${id}" could not be loaded.`);
            const src = await asDataUrl(await response.blob());
            return new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error(`The picture for "${id}" could not be read.`));
                img.src = src;
            });
        })();
        p.catch(() => loaded.delete(id));
        loaded.set(id, p);
    }
    return p;
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

/** Fill the tray with a set's cards, in order. */
function fillTray(tray: HTMLElement, set: ResourceSet, place: (cardId: string) => void) {
    tray.replaceChildren();
    tray.setAttribute('aria-label', `${set.title}: press one to put it in the next empty slot`);
    for (const card of set.cards) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tray-card';
        button.dataset.card = card.id;
        button.setAttribute('aria-label', `Place ${card.name} (${card.says})`);
        const file = Object.hasOwn(CARD_FILES, card.id) ? CARD_FILES[card.id] : undefined;
        if (file) {
            const img = document.createElement('img');
            img.src = file.url;
            img.alt = '';
            img.loading = 'lazy';
            button.append(img);
        }
        const word = document.createElement('span');
        word.textContent = card.name;
        button.append(word);
        button.addEventListener('click', () => place(card.id));
        tray.append(button);
    }
}

/**
 * Get the page ready to make a board from an area's cards: the Upload view says so and offers to start; starting
 * makes the blank project and shows the tray. Returns what went wrong if the area has no cards.
 */
export function prepareMake(areaId: string, door: MakeDoor): MakeResult {
    const set = resourceSetFor(areaId);
    if (!set) return { ok: false, message: `There are no cards to make a board from called "${areaId.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 40)}".` };
    const panel = byId('make-panel'), lead = byId('make-lead'), label = byId('make-start-label'), start = byId<HTMLButtonElement>('btn-start-make');
    const tray = byId('resource-tray');
    if (!panel || !lead || !label || !start || !tray) return { ok: false, message: 'This page cannot make a board.' };

    lead.textContent = `Make your own ${set.id === 'rhythm' ? 'Rhythm' : set.title} board: add your song first if you have one, then start. The cards come along the bottom; press one to put it in the next empty slot.`;
    label.textContent = `Start a ${set.id === 'rhythm' ? 'Rhythm' : set.title} board`;
    panel.hidden = false;

    const cells = gridCells(BOARD_GRID);
    const place = async (cardId: string) => {
        let picture: HTMLImageElement;
        try { picture = await cardPicture(cardId); } catch (e) { door.say((e as Error).message); return; }
        // Everything from here is synchronous, so two quick presses cannot take the same slot.
        const slot = nextFreeSlot(cells, door.pageTiles(), door.currentPage());
        const card = set.cards.find((c) => c.id === cardId)!;
        if (!slot) { door.say('Every slot is full. Add a page to keep going.'); return; }
        door.placeTile(slot.page, cells[slot.cell], picture);
        door.say(`${card.name} placed in slot ${slot.cell + 1} of ${cells.length}${door.pageTiles().length > 1 ? `, page ${slot.page + 1}` : ''}.`);
    };

    start.onclick = async () => {
        start.disabled = true;
        try {
            await door.start();
            fillTray(tray, set, place);
            tray.hidden = false;
            panel.hidden = true;
        } finally {
            start.disabled = false;
        }
    };
    return { ok: true };
}
