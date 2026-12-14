// Making a board of your own from an area's cards (Rhythm's, for now).
//
// There is one production line and every area uses it; what differs is only the material it draws on. This file is
// the part that is about that material: it offers an area's cards as a tray along the bottom of the Define view, a
// click on a card drops it into the next empty slot of the page's grid, and, because each card says how long it
// lasts, the timing comes from a tempo and a choice of percussion instead of from tapping along to a song: "Make my
// video" times the cards in reading order (src/teach/compile-board.ts) and opens the result, with its two tracks,
// through the same door a saved project goes in by. It does not know the page beyond the `door` it is lent.
//
// It is a separate file on purpose: the page imports it only when the address says `?make=<area>`, so See Song is no
// bigger for a teacher who never makes a board this way.

import { BOARD_GRID, gridCells, nextFreeSlot } from '../geometry/grid-slots';
import type { Box } from '../geometry/keep-shape';
import { RHYTHM_LIMITS } from '../music/rhythm';
import { BoardError, compileBoard, type BoardPage } from '../teach/compile-board';
import { DEFAULT_INSTRUMENT, INSTRUMENTS } from '../teach/instruments';
import { resourceSetFor, type ResourceSet } from '../teach/resource-sets';
import { CARD_FILES } from './card-art';
import { openMade, type SetDoor, type SetOpenResult } from './open-made';

/** What the page lends: the parts of itself a board being made has to go through. */
export interface MakeDoor {
    /** Start the project: one blank page on the Define view. */
    start(): Promise<void>;
    /** Every page's tiles, as boxes in the page's own pixels. */
    pageTiles(): Box[][];
    currentPage(): number;
    /** Put a picture on a page in a box (one undo step), and show that page. */
    placeTile(page: number, box: Box, picture: HTMLImageElement): void;
    /** The board as it is: each page and each tile's box and picture (a data URL). */
    snapshot(): { width: number; height: number; tiles: { x: number; y: number; width: number; height: number; picture: string }[] }[];
    /** The page's door for opening a made project; `busy` shows the message, or null to come back to the Define view. */
    openDoor(): SetDoor;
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
/** Which card a picture is, by the picture's own data URL: how a tile is known as a card after an undo has decoded it again. */
const cardBySrc = new Map<string, string>();

function cardPicture(id: string): Promise<HTMLImageElement> {
    let p = loaded.get(id);
    if (!p) {
        const file = Object.hasOwn(CARD_FILES, id) ? CARD_FILES[id] : undefined;
        p = (async () => {
            if (!file) throw new Error(`No picture for the card "${id}".`);
            const response = await fetch(file.url);
            if (!response.ok) throw new Error(`The picture for "${id}" could not be loaded.`);
            const src = await asDataUrl(await response.blob());
            cardBySrc.set(src, id);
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

/** The tempo and instrument controls and the button that makes the video. */
function wireControls(door: MakeDoor, set: ResourceSet) {
    const controls = byId('make-controls'), tempo = byId<HTMLInputElement>('make-tempo'), tempoOut = byId('make-tempo-value');
    const instrument = byId<HTMLSelectElement>('make-instrument'), go = byId<HTMLButtonElement>('btn-make-video');
    if (!controls || !tempo || !tempoOut || !instrument || !go) return;
    tempo.min = String(RHYTHM_LIMITS.tempo.min);
    tempo.max = String(RHYTHM_LIMITS.tempo.max);
    tempo.value = '80';
    const showTempo = () => { tempoOut.textContent = `${tempo.value} beats a minute`; };
    tempo.oninput = showTempo;
    showTempo();
    instrument.replaceChildren(...INSTRUMENTS.map((i) => { const o = document.createElement('option'); o.value = i.id; o.textContent = i.name; return o; }));
    instrument.value = DEFAULT_INSTRUMENT;
    controls.hidden = false;

    go.onclick = async () => {
        const board = door.snapshot();
        const pages: BoardPage[] = board.map((p) => ({
            width: p.width, height: p.height,
            tiles: p.tiles.map((t) => {
                const card = cardBySrc.get(t.picture);
                return card !== undefined && set.cards.some((c) => c.id === card) ? { ...t, card } : t;
            }),
        }));
        const openDoor = door.openDoor();
        let made;
        try {
            made = compileBoard({ title: 'My Rhythm board', pages, tempo: Number(tempo.value), instrument: instrument.value });
        } catch (e) {
            door.say(e instanceof BoardError ? e.message : 'The board could not be timed.');
            if (!(e instanceof BoardError)) console.error(e);
            return;
        }
        go.disabled = true;
        openDoor.busy('Making your video...');
        const wav = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'audio/wav' });
        let result: SetOpenResult;
        try {
            result = await openMade(openDoor, made.project, { full: wav(made.full, made.fileNames.full), backing: wav(made.backing, made.fileNames.backing) });
        } finally {
            go.disabled = false;
        }
        if (result.ok === false) { openDoor.busy(null); if (result.message) door.say(result.message); }
        else {
            const url = new URL(location.href);
            url.searchParams.delete('make');
            history.replaceState(history.state, '', url.pathname + url.search + url.hash);
        }
    };
}

/**
 * Open the board maker for an area: starts a blank board straight away, with the area's cards as a tray along the
 * bottom and the tempo and instrument beside it. Returns what went wrong if the area has no cards.
 */
export async function prepareMake(areaId: string, door: MakeDoor): Promise<MakeResult> {
    const set = resourceSetFor(areaId);
    if (!set) return { ok: false, message: `There are no cards to make a board from called "${areaId.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 40)}".` };
    const tray = byId('resource-tray');
    if (!tray) return { ok: false, message: 'This page cannot make a board.' };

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

    await door.start();
    // Their pictures are fetched now, so a tile can be told to be a card (by its picture) from the first click.
    await Promise.all(set.cards.map((c) => cardPicture(c.id).catch(() => undefined)));
    fillTray(tray, set, place);
    tray.hidden = false;
    wireControls(door, set);
    return { ok: true };
}
