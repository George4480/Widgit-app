// Making a board of your own from an area's cards (Rhythm's and Pitch's).
//
// There is one production line and every area uses it; what differs is only the material it draws on. This file is
// the part that is about that material: it offers an area's cards as a tray along the bottom of the Define view, a
// click on a card drops it into the next empty slot of the page's grid, and, because each card says how long it
// lasts (a Rhythm card one beat; a Pitch card, a note, as many beats as the teacher chose when placing it, which the
// tile shows), the timing comes from a tempo (and, for Rhythm, a choice of percussion) instead of from tapping along to a song: "Make my
// video" times the cards in reading order (src/teach/compile-board.ts) and opens the result, with its two tracks,
// through the same door a saved project goes in by. It does not know the page beyond the `door` it is lent.
//
// It is a separate file on purpose: the page imports it only on a version's address (/resource-creator-<area>/), so See Song is no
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
    /** Replace the pictures on the board, each by the one the map gives for it (keyed by the picture as a data URL; a picture not in the map stays), as one undo step. */
    repicture(map: ReadonlyMap<string, HTMLImageElement>): void;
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
const cardBySrc = new Map<string, { card: string; beats?: number; bare?: boolean; note?: boolean }>();

function cardPicture(id: string): Promise<HTMLImageElement> {
    let p = loaded.get(id);
    if (!p) {
        const file = Object.hasOwn(CARD_FILES, id) ? CARD_FILES[id] : undefined;
        p = (async () => {
            if (!file) throw new Error(`No picture for the card "${id}".`);
            const response = await fetch(file.url);
            if (!response.ok) throw new Error(`The picture for "${id}" could not be loaded.`);
            const src = await asDataUrl(await response.blob());
            cardBySrc.set(src, { card: id });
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

/**
 * The length of a note as the note that is that long, in a dark badge: 1 beat a crotchet (a filled head and a stem), 2 a
 * minim (an open head and a stem), 3 a dotted minim, 4 a semibreve (an open head alone). It is drawn, not a picture file.
 */
function drawNoteBadge(ctx: CanvasRenderingContext2D, beats: number, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = '#1b1740';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    const open = beats >= 2, stem = beats !== 4, dotted = beats === 3;
    const rx = h * 0.26, ry = h * 0.18;
    const cx = x + w / 2 - (dotted ? h * 0.12 : 0), cy = y + h * 0.64;
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = h * 0.075;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.35, 0, Math.PI * 2);
    if (open) { ctx.stroke(); } else { ctx.fill(); }
    if (beats === 4) {
        // a semibreve's head is wider and has a slanted hole, as on the owner's ta-a-a-a card
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 0.45, ry * 0.8, 0.9, 0, Math.PI * 2);
        ctx.stroke();
    }
    if (stem) {
        ctx.beginPath();
        ctx.moveTo(cx + rx * 0.92, cy - ry * 0.25);
        ctx.lineTo(cx + rx * 0.92, y + h * 0.14);
        ctx.stroke();
    }
    if (dotted) {
        ctx.beginPath();
        ctx.arc(cx + rx + h * 0.16, cy + ry * 0.1, h * 0.06, 0, Math.PI * 2);
        ctx.fill();
    }
}

/** A Pitch card held for some beats: the card with a label ("2 beats") in its top-left corner, so the length shows on the board and in the video, and so the picture itself says how long the note lasts (it survives undo, save and reload as the card's own picture does). */
const held = new Map<string, Promise<HTMLImageElement>>();
function heldPicture(id: string, beats: number, bare = false, note = false): Promise<HTMLImageElement> {
    const key = `${id}:${beats}:${bare}:${note}`;
    let p = held.get(key);
    if (!p) {
        p = (async () => {
            const base = await cardPicture(bare ? `${id}-bare` : id);
            const side = Math.max(base.naturalWidth, base.naturalHeight);
            const canvas = document.createElement('canvas');
            canvas.width = side; canvas.height = side;
            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(base, 0, 0, side, side);
            const size = side * 0.085;
            if (note) {
                drawNoteBadge(ctx, beats, side * 0.115, side * 0.115, size * 3.2, size * 2.6);
            } else {
                const label = beats === 1 ? '1 beat' : `${beats} beats`;
                ctx.font = `700 ${size}px Andika, sans-serif`;
                const padX = size * 0.55, padY = size * 0.35;
                const w = ctx.measureText(label).width + padX * 2, h = size + padY * 2;
                const x = side * 0.115, y = side * 0.115;
                ctx.fillStyle = '#1b1740';
                ctx.beginPath();
                ctx.roundRect(x, y, w, h, h / 2);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, x + padX, y + h / 2 + size * 0.03);
            }
            const src = canvas.toDataURL('image/jpeg', 0.92);
            cardBySrc.set(src, { card: id, beats, bare, note });
            return new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error(`The picture for "${id}" could not be read.`));
                img.src = src;
            });
        })();
        p.catch(() => held.delete(key));
        held.set(key, p);
    }
    return p;
}

/** Whether the cards of a set that has a picture without its word show that one (the "Show the word" box is off). */
let bareWord = false;
const cardFileId = (id: string, set: ResourceSet) => (set.bare && bareWord ? `${id}-bare` : id);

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
        const file = Object.hasOwn(CARD_FILES, cardFileId(card.id, set)) ? CARD_FILES[cardFileId(card.id, set)] : undefined;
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
    const beatsField = byId('make-beats-field'), instrumentField = byId('make-instrument-field');
    const wordField = byId('make-word-field'), wordBox = byId<HTMLInputElement>('make-word');
    if (wordField && wordBox) {
        wordField.hidden = !set.bare;
        wordBox.checked = true;
        // One kind of picture at a time: the box changes the tray, the pictures of the cards already on the board (one undo step) and the next ones placed.
        wordBox.onchange = async () => {
            bareWord = !wordBox.checked;
            const tray = byId('resource-tray');
            tray?.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
                const id = (img.closest('[data-card]') as HTMLElement | null)?.dataset.card;
                if (id !== undefined && Object.hasOwn(CARD_FILES, cardFileId(id, set))) img.src = CARD_FILES[cardFileId(id, set)].url;
            });
            const swaps = new Map<string, HTMLImageElement>();
            for (const page of door.snapshot()) {
                for (const t of page.tiles) {
                    const known = cardBySrc.get(t.picture);
                    if (known?.beats === undefined || (known.bare ?? false) === bareWord || !set.cards.some((c) => c.id === known.card)) continue;
                    try { swaps.set(t.picture, await heldPicture(known.card, known.beats, bareWord, known.note ?? false)); } catch (e) { door.say((e as Error).message); return; }
                }
            }
            if (swaps.size > 0) door.repicture(swaps);
            door.say(bareWord ? 'Showing the hands without their words.' : 'Showing the hands with their words.');
        };
    }
    if (!controls || !tempo || !tempoOut || !instrument || !go) return;
    const pitch = set.timing === 'held';
    // A Pitch board sounds as bells, so there is no percussion to choose; it asks how long a note is held instead.
    if (instrumentField) instrumentField.hidden = pitch;
    if (beatsField) beatsField.hidden = !pitch;
    // The other cards of the area are another screen, not a group on this one: a link, and a board never mixes the two.
    const other = byId<HTMLAnchorElement>('make-other');
    if (other && set.other) { other.href = `/resource-creator-${set.other.id}/`; other.textContent = `Switch to ${set.other.name}`; other.hidden = false; }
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
        // On the board a held card says its length in words ("2 beats"); in the video it is the note that long (a crotchet, a minim...), so the pictures the project is made from carry the notes.
        let pages: BoardPage[];
        try {
            pages = await Promise.all(board.map(async (p) => ({
                width: p.width, height: p.height,
                tiles: await Promise.all(p.tiles.map(async (t) => {
                    const known = cardBySrc.get(t.picture);
                    if (known === undefined || !set.cards.some((c) => c.id === known.card)) return t;
                    const base = { ...t, card: known.card, ...(known.beats === undefined ? {} : { beats: known.beats }) };
                    if (known.beats === undefined || known.note) return base;
                    return { ...base, picture: (await heldPicture(known.card, known.beats, known.bare ?? false, true)).src };
                })),
            })));
        } catch (e) {
            door.say((e as Error).message);
            return;
        }
        const openDoor = door.openDoor();
        let made;
        try {
            made = compileBoard({ title: set.boardTitle, area: set.timing === 'held' ? 'pitch' : 'rhythm', pages, tempo: Number(tempo.value), instrument: instrument.value });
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
        const beatsChoice = byId<HTMLSelectElement>('make-beats');
        const beats = set.timing === 'held' ? Number(beatsChoice?.value ?? 1) : 0;
        try { picture = set.timing === 'held' ? await heldPicture(cardId, beats, set.bare === true && bareWord) : await cardPicture(cardId); } catch (e) { door.say((e as Error).message); return; }
        // Everything from here is synchronous, so two quick presses cannot take the same slot.
        const slot = nextFreeSlot(cells, door.pageTiles(), door.currentPage());
        const card = set.cards.find((c) => c.id === cardId)!;
        if (!slot) { door.say('Every slot is full. Add a page to keep going.'); return; }
        door.placeTile(slot.page, cells[slot.cell], picture);
        door.say(`${card.name}${beats > 0 ? `, held for ${beats} ${beats === 1 ? 'beat' : 'beats'},` : ''} placed in slot ${slot.cell + 1} of ${cells.length}${door.pageTiles().length > 1 ? `, page ${slot.page + 1}` : ''}.`);
    };

    bareWord = false;
    await door.start();
    // Their pictures are fetched now, so a tile can be told to be a card (by its picture) from the first click.
    await Promise.all(set.cards.flatMap((c) => [cardPicture(c.id).catch(() => undefined), ...(set.bare ? [cardPicture(`${c.id}-bare`).catch(() => undefined)] : [])]));
    fillTray(tray, set, place);
    tray.hidden = false;
    wireControls(door, set);
    return { ok: true };
}
