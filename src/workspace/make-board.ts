// Making a board of your own from an area's cards (Rhythm's and Pitch's).
//
// There is one production line and every area uses it; what differs is only the material it draws on. This file is
// the part that is about that material: it offers an area's cards as a tray over the page of the Define view, a
// click on a card drops it into the next empty slot of the page's grid, and, because each card says how long it
// lasts (a Rhythm card one beat; a Pitch card, a note, as many beats as the teacher chose when placing it, which the
// tile shows), the timing comes from a tempo (and, for Rhythm, a choice of percussion) instead of from tapping along to a song: "Make my
// video" times the cards in reading order (src/teach/compile-board.ts) and opens the result, with its two tracks,
// through the same door a saved project goes in by. It does not know the page beyond the `door` it is lent.
//
// It is a separate file on purpose: the page imports it only on a version's address (/resource-creator-<area>/), so See Song is no
// bigger for a teacher who never makes a board this way.

import { GRID_MOST } from '../geometry/board-grid';
import { boardCells, nextFreeSlot } from '../geometry/grid-slots';
import type { BoardResource } from '../project/resources';
import { KEYS, isKey, keyName, scalePointOf, type PitchDefinition, type PitchEvent } from '../music/pitch';
import { RHYTHM_LIMITS, shapeOf, type RhythmEvent } from '../music/rhythm';
import { isLanesStyle, type LanesStyle } from '../lanes/layout';
import { lanesBook } from '../teach/board-lanes';
import { boardOnStave, type BoardOnStave } from '../teach/board-stave';
import { BoardError, compileBoard, readingOrder, type BoardPage } from '../teach/compile-board';
import { DEFAULT_INSTRUMENT, INSTRUMENTS } from '../teach/instruments';
import { DEFAULT_PITCH_SOUND, PITCH_SOUNDS } from '../teach/pitch-sounds';
import { drawNoteBadge } from '../teach/note-badge';
import { madeFromOther } from '../teach/place';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES, CARD_PITCHES, RESOURCE_SETS, outsidePentatonic, resourceSetFor, type ResourceSet } from '../teach/resource-sets';
import { CARD_FILES } from './card-art';
import { keptGrid, wireGrid } from './grid-chooser';
import { noteSvg } from './note-svg';
import { openMade, type SetOpenResult } from './open-made';
import type { MakeDoor, MakeResult, MakerShared, OwnMaker } from './make-door';
import { sendToEnsemble } from './send-board';
import { staveView } from './stave-view';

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
            // The corner the set's pictures leave free: the top left, or the top right of a stave card (its clef is on the left, its word at the bottom).
            const right = RESOURCE_SETS.find((s) => s.cards.some((c) => c.id === id))?.badge === 'top-right';
            const corner = (w: number, h: number) => (right ? [side * (1 - 0.115) - w, side * 0.115] : [side * 0.115, side * 0.115]);
            if (note) {
                const [x, y] = corner(side * 0.2, side * 0.2);
                drawNoteBadge(ctx, beats, x, y, side * 0.2, side * 0.2);
            } else {
                const label = beats === 1 ? '1 beat' : `${beats} beats`;
                ctx.font = `700 ${size}px Andika, sans-serif`;
                const padX = size * 0.55, padY = size * 0.35;
                const w = ctx.measureText(label).width + padX * 2, h = size + padY * 2;
                const [x, y] = corner(w, h);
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

/**
 * Whether the tray is on the pentatonic scale (the Pentatonic box): the cards the scale leaves out are put away, fa and
 * ti of the bells and the hand signs, F and B of the written notes. It is what the tray offers, never a rule the board
 * is held to: a card already on the board stays. Kept on this device, for every Create page whose cards are notes.
 */
let pentatonic = false;
const SCALE_KEPT = 'seesong.make.scale';
function keptPentatonic(): boolean {
    try { return localStorage.getItem(SCALE_KEPT) === 'pentatonic'; } catch { return false; }
}
function keepPentatonic(on: boolean): void {
    try { if (on) localStorage.setItem(SCALE_KEPT, 'pentatonic'); else localStorage.removeItem(SCALE_KEPT); } catch { /* private browsing: not kept */ }
}

/**
 * Fill the tray with a set's cards, in order. What is in the tray and is not a card is left where it is (the Pentatonic
 * box, where it stands at the tray's end, and the page's notice), and the cards go in before it, so a tray filled again
 * from the box keeps the focus on it.
 */
function fillTray(tray: HTMLElement, set: ResourceSet, place: (cardId: string) => void) {
    const end = tray.querySelector<HTMLElement>(':scope > :not(.tray-card):not(.tray-gap)');
    for (const child of tray.querySelectorAll(':scope > .tray-card, :scope > .tray-gap')) child.remove();
    const add = (node: HTMLElement) => { if (end) tray.insertBefore(node, end); else tray.append(node); };
    const away = new Set(pentatonic ? outsidePentatonic(set).map((card) => card.id) : []);
    tray.setAttribute('aria-label', `${set.title}${away.size > 0 ? ', pentatonic' : ''}: press one to put it in the next empty slot`);
    for (const card of set.cards) {
        if (away.has(card.id)) {
            // A card put away leaves its place empty, as a bar lifted off a xylophone does: the cards left stay where
            // they were, and the gap is the wider step between the two beside it. Nothing to press, and nothing read out.
            const gap = document.createElement('span');
            gap.className = 'tray-gap';
            gap.dataset.away = card.id;
            gap.setAttribute('aria-hidden', 'true');
            add(gap);
            continue;
        }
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
        add(button);
    }
}

/**
 * Where the card maker's controls stand, measured on the page (the owner's drawing, 22 December 2026). The kinds of card
 * stand under the page's name in the bar, beside the way back, and the note's length beside the logo, so that no row of
 * the page is spent on them and the paper has that room. The two boxes (Pentatonic, Show the word) stand at the tray's
 * end, with the cards they change.
 *
 * Where one of them has no room there, it stands where it costs the paper least:
 * - the kinds of card, in a row over the tray, where they would run into the logo, or the bar is not one row (under
 *   1000 px, where the page's name has a row at the bar's foot: the page's own rules);
 * - a box that would drop under the cards, where they just fill a row, in that row too: alone on a row of the tray it
 *   took 54 px from the board. Show the word leaves first;
 * - the note's length, where it would run into the bar's tools (they grow with the window's height) or the bar is not
 *   one row: in the row over the tray if there is one anyway, and otherwise at the start of the strip of pages, which
 *   has room for it.
 * The page's grid stands at the start of that strip; on a phone, where the ways between pages have a line of the strip to
 * themselves, it is on the next one, before Add page. Where the strip has not the room for every word, as few of them as
 * it takes give way (the page's own rules). In ordinary text it is one line from an upright tablet's width (768 px) up; in
 * larger text, where the words are not enough, Video and Ensemble take a second one.
 * With nothing in it, the row over the tray is not shown.
 *
 * Each is tried in its first place when the cards come to the tray (in the frame that first draws them, so nothing is
 * seen on its way), and again a frame after the window or the tray changes size, which the tray does when its view
 * comes back: nothing is moved while the browser is still reporting sizes. What had the focus keeps it.
 */
function layOutControls(tray: HTMLElement, controls: HTMLElement): void {
    const kinds = byId('make-kinds'), length = byId('make-beats-field'), word = byId('make-word-field'), scale = byId('make-scale-field');
    const barHead = byId('make-bar-head'), barLength = byId('make-bar-length'), pages = byId('make-pages'), grid = byId('make-grid'), add = byId('make-add-page');
    const pager = pages?.querySelector<HTMLElement>('.make-pages-pager'), go = pages?.querySelector<HTMLElement>('.make-pages-go');
    if (!kinds || !length || !word || !scale || !barHead || !barLength || !pages || !grid || !add || !pager || !go) return;
    const barLeft = document.querySelector<HTMLElement>('.app-left'), logo = document.querySelector<HTMLElement>('.app-bar .header');
    const tools = document.querySelector<HTMLElement>('.global-control-bar'), strip = byId('make-pages-start');
    /** Where the strip has the room for the page's grid beside the ways between pages; and for all it holds on one line. */
    const gridBeside = matchMedia('(min-width: 560px)'), stripInOne = matchMedia('(min-width: 768px)');
    /** The room kept between a thing in the bar and what follows it: the logo; and the tools, which the length's own line parts it from. */
    const ROOM = 10, LINE_ROOM = 6;
    /** `nodes`, in this order, as the last things in `parent`: only what is out of place is moved. */
    const last = (parent: HTMLElement, nodes: readonly HTMLElement[]) => {
        let after: ChildNode | null = null;
        for (let i = nodes.length - 1; i >= 0; i--) {
            if (nodes[i].parentElement !== parent || nodes[i].nextSibling !== after) parent.insertBefore(nodes[i], after);
            after = nodes[i];
        }
    };
    const edges = (el: HTMLElement) => el.getBoundingClientRect();
    const place = () => {
        // Only a board of cards on show has these places (index.tsx, showMakeLayout): at any other time nothing is measured.
        if (!document.body.classList.contains('make-cards')) return;
        const focused = document.activeElement instanceof HTMLElement && [kinds, length, word, scale, grid].some((n) => n.contains(document.activeElement)) ? document.activeElement : null;
        // The bar in one row (from 1000 px) has the two places beside the logo. A thing that is not offered on this
        // screen is left where it is.
        const oneRow = !!barLeft && !!logo && !!tools && getComputedStyle(barLeft).display !== 'contents';
        const at = { kinds: oneRow, length: oneRow, scale: true, word: true };
        const shown = (...fields: HTMLElement[]) => fields.filter((f) => !f.hidden);
        const arrange = () => {
            // Under the page's name, which is the bar's own.
            last(barHead, at.kinds ? shown(kinds) : []);
            // The row over the tray: what the bar and the tray's end have no room for.
            const row = [...(at.kinds ? [] : shown(kinds)), ...(at.scale ? [] : shown(scale)), ...(at.word ? [] : shown(word))];
            // The note's length: in the bar; or in that row after the kinds, where there is one anyway; or at the start of the strip.
            if (!length.hidden) {
                if (at.length) last(barLength, [length]);
                else if (row.length > 0 || !strip) row.splice(at.kinds ? 0 : shown(kinds).length, 0, length);
                else if (strip.firstElementChild !== length) strip.prepend(length);
            }
            last(controls, row);
            last(tray, [...(at.scale ? shown(scale) : []), ...(at.word ? shown(word) : [])]);
            // A place with nothing in it is not shown, and is told by this mark: the row over the tray, the bar's place for
            // the note's length, and the start of the strip.
            for (const place of [controls, barLength, strip]) place?.toggleAttribute('data-empty', place.querySelector(':scope > :not([hidden])') === null);
        };
        if (!gridBeside.matches) { if (grid.nextElementSibling !== add) add.before(grid); }
        else if (grid.parentElement !== strip) strip?.append(grid);
        arrange();
        if (oneRow) {
            if (at.kinds && !kinds.hidden && edges(barHead).right + ROOM > edges(logo!).left) { at.kinds = false; arrange(); }
            if (at.length && !length.hidden && edges(barLength).right + LINE_ROOM > edges(tools!).left) { at.length = false; arrange(); }
        }
        const cards = tray.querySelectorAll<HTMLElement>(':scope > .tray-card, :scope > .tray-gap');
        const lastCard = cards[cards.length - 1];
        const under = (field: HTMLElement) => !!lastCard && !field.hidden && field.parentElement === tray && field.offsetTop >= lastCard.offsetTop + lastCard.offsetHeight;
        if (under(word)) { at.word = false; arrange(); }
        if (under(scale)) { at.scale = false; arrange(); }
        // The strip's words: those that must give way for what is to be on one line. On a phone that is the ways between
        // pages by themselves, inside the strip.
        const wordsFor = (line: readonly HTMLElement[]) => {
            const fits = () => {
                const parts = line.map(edges);
                return Math.max(...parts.map((b) => b.top)) < Math.min(...parts.map((b) => b.bottom)) && pager.offsetWidth <= pager.parentElement!.clientWidth;
            };
            let away = 0;
            for (pages.dataset.away = '0'; away < 3 && !fits(); pages.dataset.away = String(away)) away++;
            return fits();
        };
        const first = [pager, ...(gridBeside.matches ? [grid, add] : [])];
        pages.toggleAttribute('data-two', false);
        if (!stripInOne.matches || !wordsFor([...first, go])) {
            pages.toggleAttribute('data-two', true);
            wordsFor(first);
        }
        // Moving it took the focus off it.
        if (focused && document.activeElement !== focused) focused.focus();
    };
    let waiting = 0;
    const soon = () => {
        cancelAnimationFrame(waiting);
        waiting = requestAnimationFrame(place);
    };
    // The tray changes size with the window, and without it (a scrollbar beside it comes or goes); the bar's room is the
    // window's, whatever the tray does.
    new ResizeObserver(soon).observe(tray);
    window.addEventListener('resize', soon);
    // A sheet that was uploaded has no grid to choose, and the grid's button goes from the strip with nothing else changing.
    new MutationObserver(soon).observe(pages, { subtree: true, attributeFilter: ['hidden'] });
    // The words' widths are the font's, which can arrive after them.
    void document.fonts?.ready.then(soon);
    soon();
}

/**
 * What changes the board's pictures (a card placed, the pictures swapped by the word box, the board read to make the
 * video) is done one at a time, in the order asked. A picture takes a moment to draw, and a swap replaces the pictures on
 * the board as it finds them: two that overlapped started from the same board, and the one finishing last found nothing it
 * knew, so the board kept pictures the box no longer asked for (the box turned off and on again left the words hidden).
 */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = turn.then(work);
    turn = run.catch(() => undefined);
    return run;
}

/**
 * The card maker's controls (a card's length, the pentatonic scale, the word on the hands, the other screens) and the
 * button that makes the video; and the audio's own panel on the Result view. Where each stands is layOutControls's.
 * `refill` fills the tray again.
 */
function wireControls(door: MakeDoor, set: ResourceSet, refill: () => void) {
    const controls = byId('make-controls'), go = byId<HTMLButtonElement>('btn-make-video');
    const beatsField = byId('make-beats-field'), beatsNote = byId('make-beats-note'), beatsChoice = byId<HTMLSelectElement>('make-beats');
    // The note of the length chosen, drawn as Notation's length keys draw it.
    if (beatsNote && beatsChoice) {
        beatsChoice.onchange = () => beatsNote.replaceChildren(noteSvg(Number(beatsChoice.value), true));
        beatsChoice.onchange(new Event('change'));
    }
    const scaleField = byId('make-scale-field'), scaleBox = byId<HTMLInputElement>('make-pentatonic');
    if (scaleField && scaleBox) {
        const away = outsidePentatonic(set);
        scaleField.hidden = away.length === 0;
        scaleBox.checked = pentatonic;
        scaleBox.onchange = () => {
            pentatonic = scaleBox.checked;
            keepPentatonic(pentatonic);
            refill();
            const names = away.map((card) => card.name).join(' and ');
            // What is on the board stays, and is said: a card put away is still seen there, and can still be taken off.
            const onBoard = door.snapshot().flatMap((page) => page.tiles).filter((t) => away.some((card) => card.id === cardBySrc.get(t.picture)?.card)).length;
            door.tell(pentatonic
                ? `Pentatonic: ${names} are put away.${onBoard > 0 ? ` The board keeps the ${onBoard === 1 ? 'one' : onBoard} it already has.` : ''}`
                : `Whole scale: ${names} are back.`);
        };
    }
    const wordField = byId('make-word-field'), wordBox = byId<HTMLInputElement>('make-word');
    if (wordField && wordBox) {
        wordField.hidden = !set.bare;
        wordBox.checked = true;
        const wordLabel = wordField.querySelector('span');
        if (wordLabel) wordLabel.textContent = set.bareLabel ?? 'Show the word';
        const [what, words] = set.id === 'notation' ? ['notes', 'pitches'] : ['hands', 'words'];
        // One kind of picture at a time: the box changes the tray at once, then, in turn, the pictures of the cards already on the board (one undo step) and the next ones placed.
        wordBox.onchange = () => {
            bareWord = !wordBox.checked;
            const bare = bareWord;
            const tray = byId('resource-tray');
            tray?.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
                const id = (img.closest('[data-card]') as HTMLElement | null)?.dataset.card;
                if (id !== undefined && Object.hasOwn(CARD_FILES, cardFileId(id, set))) img.src = CARD_FILES[cardFileId(id, set)].url;
            });
            return inTurn(async () => {
                const swaps = new Map<string, HTMLImageElement>();
                for (const page of door.snapshot()) {
                    for (const t of page.tiles) {
                        const known = cardBySrc.get(t.picture);
                        if (known?.beats === undefined || (known.bare ?? false) === bare || !set.cards.some((c) => c.id === known.card)) continue;
                        try { swaps.set(t.picture, await heldPicture(known.card, known.beats, bare, known.note ?? false)); } catch (e) { door.tell((e as Error).message); return; }
                    }
                }
                if (swaps.size > 0) door.repicture(swaps);
                door.say(bare ? `Showing the ${what} without their ${words}.` : `Showing the ${what} with their ${words}.`);
            });
        };
    }
    if (!controls || !go) return;
    if (beatsField) beatsField.hidden = set.timing !== 'held';
    // The section's other cards are other screens, not groups on this one: a board never mixes them. The switch names
    // every kind, in the same order on each screen; the one on show is marked, each other is a link to its screen.
    const kinds = byId<HTMLElement>('make-kinds');
    const others = (set.others ?? []).map((id) => resourceSetFor(id)).filter((s): s is ResourceSet => s !== undefined);
    if (kinds && others.length > 0) {
        const all = [set, ...others].sort((a, b) => RESOURCE_SETS.indexOf(a) - RESOURCE_SETS.indexOf(b));
        kinds.replaceChildren(...all.map((s) => {
            if (s === set) {
                const here = document.createElement('span');
                here.setAttribute('aria-current', 'page');
                here.textContent = s.kind;
                return here;
            }
            const there = document.createElement('a');
            there.href = `/resource-creator-${s.id}/`;
            there.textContent = s.kind;
            return there;
        }));
        kinds.hidden = false;
    }
    controls.hidden = false;

    wireAudio(door, set);
    go.onclick = async () => {
        go.disabled = true;
        try { await inTurn(() => build(door, set, false)); } finally { go.disabled = false; }
    };
    // The board's music, sent to the Ensemble page as a part: timed as its video would be, with the pictures left
    // as they are (they do not go). Done in the press, with nothing waited for (send-board.ts).
    const send = byId<HTMLButtonElement>('btn-make-ensemble');
    if (send) {
        send.hidden = false;
        send.onclick = (e) => {
            if (e.detail > 1) return;                                                           // the rest of a double click sends nothing more
            const pages: BoardPage[] = door.snapshot().map((p) => ({ width: p.width, height: p.height, tiles: p.tiles.map((t) => cardOf(t, set)) }));
            let music: BoardResource | undefined;
            try {
                music = compileBoard({
                    title: set.boardTitle, area: set.timing === 'held' ? 'pitch' : 'rhythm', set: set.id, pages, tempo: audio.tempo,
                    instrument: audio.instrument, sound: audio.sound, beat: audio.beat, countIn: audio.countIn, ...(inAKey(set) ? { tonic: audio.tonic } : {}),
                }).project.resources?.[0];
            } catch (error) {
                door.tell(error instanceof BoardError ? error.message : 'The board could not be timed.');
                if (!(error instanceof BoardError)) console.error(error);
                return;
            }
            if (!music) { door.tell('The board could not be timed.'); return; }
            door.tell(sendToEnsemble(music, pages.reduce((count, p) => count + p.tiles.filter((t) => t.card === undefined).length, 0)).says);
        };
    }
}

/** A tile of the board as the compiler takes it: the card it is, and how long it is held, where it is one of this board's cards. */
function cardOf<T extends { readonly picture: string }>(tile: T, set: ResourceSet): T & { card?: string; beats?: number } {
    const known = cardBySrc.get(tile.picture);
    if (known === undefined || !set.cards.some((c) => c.id === known.card)) return tile;
    return { ...tile, card: known.card, ...(known.beats === undefined ? {} : { beats: known.beats }) };
}

/** What the audio is chosen to be. It is set on the Result view (the Audio button, below Style) and is what the board is made with: these are the first choices. */
const audio = { tempo: 80, instrument: DEFAULT_INSTRUMENT as string, sound: DEFAULT_PITCH_SOUND as string, beat: true, countIn: 4, tonic: 60 };

/**
 * The key a board of bells or hand signs is made in: the one last chosen on this device, or C. Do sounds where the key
 * puts it; the cards are the same in any key. (Stave and pitch cards are written pitches: they take no key.)
 */
const KEY_KEPT = 'seesong.make.key';
function keptKey(): number {
    try { const v = Number(localStorage.getItem(KEY_KEPT)); return isKey(v) ? v : 60; } catch { return 60; }
}
function keepKey(tonic: number): void {
    try { localStorage.setItem(KEY_KEPT, String(tonic)); } catch { /* private browsing: not kept */ }
}
/** Whether a set's cards are scale points (bells, hand signs), heard in a key, rather than written pitches. */
const inAKey = (set: ResourceSet) => set.cards.every((c) => Object.hasOwn(CARD_NOTES, c.id));

/** The card of `set` an event of a board's music is: the one that sounds that way (src/teach/compile-board.ts, read backwards). */
function cardOfEvent(set: ResourceSet, event: RhythmEvent | PitchEvent): string | undefined {
    if (set.timing === 'held') {
        const e = event as PitchEvent;
        return set.cards.find((c) => {
            const point = Object.hasOwn(CARD_PITCHES, c.id) ? scalePointOf(60, CARD_PITCHES[c.id]) : CARD_NOTES[c.id];
            return !!point && point.degree === e.degree && point.octave === e.octave;
        })?.id;
    }
    const shape = shapeOf(event as RhythmEvent);
    return set.cards.find((c) => Object.hasOwn(CARD_BEATS, c.id) && shapeOf({ beats: CARD_LENGTH[c.id] ?? 1, onsets: CARD_BEATS[c.id] }) === shape)?.id;
}

/**
 * Learn which card each tile of a reopened board is, from the music it was made with: its tiles in reading order are its
 * events in order, one for one. A held card's picture in a video carries its note and was drawn on the page that made the
 * board, so this page cannot know it by its picture. False when the board no longer matches its music (it was changed
 * somewhere else), and then nothing is learnt.
 */
function learnCards(door: MakeDoor, set: ResourceSet, music: BoardResource): boolean {
    const tiles = door.snapshot().flatMap((p) => readingOrder(p.tiles).map((i) => p.tiles[i]));
    const events = music.definition.events;
    if (tiles.length !== events.length) return false;
    const cards = events.map((e) => cardOfEvent(set, e));
    if (cards.some((c) => c === undefined)) return false;
    tiles.forEach((t, i) => {
        if (cardBySrc.has(t.picture)) return;
        cardBySrc.set(t.picture, set.timing === 'held' ? { card: cards[i]!, beats: events[i].beats, note: true } : { card: cards[i]! });
    });
    return true;
}

/**
 * Make the project from the board as it is and open it: the first time from the board (Make my video), and again,
 * in place, each time the audio is changed on the Result view (`again`), which keeps what the person chose for
 * the video's look.
 */
/**
 * See Song's lanes and the video on show. The lanes are the style a board of bells starts in where they can show it.
 * A key the stave does not write takes them away: the video is put on the conveyor, and is owed the lanes, which a
 * key the stave writes brings back (styleAgain). Only what the app took away is put back: a conveyor the person chose
 * is theirs, in any key, and a video opened from a file is as it was saved, so neither is owed them. The rule is
 * lanesBook's (src/teach/board-lanes.ts): what is kept here is what it is asked with and what it answered.
 *
 * `lanesOwed`: the lanes style the video is owed, being on the conveyor only because the lanes cannot show its board:
 * the one it was in when they went, or Lanes for a video that could not start in them (false: it is owed none).
 * `lanesWhy`: why they cannot, in the Style panel's words (empty where they can, or are not for the board). `lanesDid`:
 * what the last change to the audio did to the video's style, which took it out of the lanes ("went"), put it into
 * them ("came"), or did neither.
 */
let lanesOwed: LanesStyle | false = false;
let lanesWhy = '';
let lanesDid: 'went' | 'came' | '' = '';

/**
 * The Audio panel's line about the lanes: what the last change of the audio did to the video's style, which the person
 * did not ask for. It is said where the key is chosen, since the Style panel, which says why the lanes are not to be
 * had, is shut while Audio is open. It stays until the next change, or until the panel is shut: after that the style
 * may be another, picked in the Style panel, and the line would no longer be true.
 */
function sayLanes(): void {
    const note = byId('audio-lanes');
    if (!note) return;
    const says = lanesDid === 'went' ? `The video is on the conveyor now. ${lanesWhy}` : lanesDid === 'came' ? 'The video is in lanes now.' : '';
    if (note.textContent !== says) note.textContent = says;
    note.hidden = says === '';
}
/** Nothing more to say of the last change: the next one begins, the panel is shut, or another project opens. */
function lanesSaid(): void {
    lanesDid = '';
    sayLanes();
}
/**
 * The line is kept only while it is still so. It can be written while the panel is shut (a change's making ends after
 * the panel was shut), and a style picked before the panel is opened again makes it untrue: asked as the panel opens.
 */
function lanesStill(door: MakeDoor): void {
    const style = door.shownStyle();
    if (lanesDid === 'went' ? style !== 'conveyor' : lanesDid === 'came' && !isLanesStyle(style)) lanesSaid();
}

async function build(door: MakeDoor, set: ResourceSet, again: boolean): Promise<boolean> {
    // The door is taken as the making begins: a video made again then opens only while this board is still the one open.
    const openDoor = door.openDoor(again);
    const board = door.snapshot();
    // The marks on the video now, taken with the board whose tiles they name, go with their cards into the one made
    // again: a round loop or a canon's marks were lost each time the audio was made again (KD83).
    const marks = again ? door.marks() : undefined;
    // On the board a held card says its length in words ("2 beats"); in the video it is the note that long (a crotchet, a minim...), so the pictures the project is made from carry the notes.
    let pages: BoardPage[];
    try {
        pages = await Promise.all(board.map(async (p) => ({
            width: p.width, height: p.height,
            tiles: await Promise.all(p.tiles.map(async (t) => {
                const known = cardBySrc.get(t.picture);
                const base = cardOf(t, set);
                if (known === undefined || base.card === undefined) return t;
                if (known.beats === undefined || known.note) return base;
                return { ...base, picture: (await heldPicture(known.card, known.beats, known.bare ?? false, true)).src };
            })),
        })));
    } catch (e) {
        door.tell((e as Error).message);
        return false;
    }
    const settings = again ? await door.settings() : undefined;
    let made;
    try {
        made = compileBoard({
            title: set.boardTitle, area: set.timing === 'held' ? 'pitch' : 'rhythm', set: set.id, pages, tempo: audio.tempo,
            instrument: audio.instrument, sound: audio.sound, beat: audio.beat, countIn: audio.countIn, ...(inAKey(set) ? { tonic: audio.tonic } : {}),
            grid: door.grid(), ...(settings ? { settings, lanesOwed } : {}), ...(settings && marks ? { marks } : {}),
        });
    } catch (e) {
        door.tell(e instanceof BoardError ? e.message : 'The board could not be timed.');
        if (!(e instanceof BoardError)) console.error(e);
        return false;
    }
    if (!again) openDoor.busy('Making your video...');
    const wav = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'audio/wav' });
    const result: SetOpenResult = await openMade(openDoor, made.project, { full: wav(made.full, made.fileNames.full), backing: wav(made.backing, made.fileNames.backing) });
    if (result.ok === false) { openDoor.busy(null); if (result.message) door.tell(result.message); return false; }
    if (made.cleared.length) door.marksCleared(made.cleared);
    // What is so of the lanes now (lanesBook has the rule). "Came" is said of what the page shows, not of what was
    // asked of it. (A video first made has nothing said of the one before: it opens as any other project does, which
    // puts the line away.)
    const book = lanesBook(lanesOwed, settings?.style, made.lanes, door.shownStyle() ?? made.project.styleConfig?.presentationMode);
    lanesWhy = made.lanes.why;
    lanesOwed = book.owed;
    if (book.did) lanesDid = book.did;
    sayLanes();
    return true;
}

/**
 * The Audio button and its panel on the Result view: what the notes sound like, the tempo, the beat, the count-in and, for
 * bells and hand signs, the key. A change makes the audio and the timing again, a moment after the last one. `own`: a
 * maker that makes its board itself (Notation's stave), which makes the video again where the board on show is its own.
 */
function wireAudio(door: MakeDoor, set: ResourceSet, own?: OwnMaker): () => void {
    const button = byId<HTMLButtonElement>('btn-toggle-audio'), panel = byId<HTMLDetailsElement>('audio-settings-details');
    const sound = byId<HTMLSelectElement>('audio-sound'), soundLabel = byId('audio-sound-label'), tempo = byId<HTMLInputElement>('audio-tempo'), tempoOut = byId('audio-tempo-value');
    const countIn = byId<HTMLSelectElement>('audio-countin'), beat = byId<HTMLInputElement>('audio-beat'), status = byId('audio-status');
    const key = byId<HTMLSelectElement>('audio-key'), keyField = byId('audio-key-field');
    if (!button || !panel || !sound || !soundLabel || !tempo || !tempoOut || !countIn || !beat || !status || !key || !keyField) return () => {};
    const pitch = set.timing === 'held';
    const keyed = inAKey(set);
    Object.assign(audio, { tempo: 80, instrument: DEFAULT_INSTRUMENT, sound: DEFAULT_PITCH_SOUND, beat: true, countIn: 4, tonic: keptKey() });
    keyField.hidden = !keyed;
    key.replaceChildren(...KEYS.map((t) => { const o = document.createElement('option'); o.value = String(t); o.textContent = keyName(t); return o; }));
    key.value = String(audio.tonic);
    soundLabel.textContent = pitch ? 'Sound' : 'Instrument';
    sound.replaceChildren(...(pitch ? PITCH_SOUNDS : INSTRUMENTS).map((i) => { const o = document.createElement('option'); o.value = i.id; o.textContent = i.name; return o; }));
    sound.value = pitch ? audio.sound : audio.instrument;
    tempo.min = String(RHYTHM_LIMITS.tempo.min);
    tempo.max = String(RHYTHM_LIMITS.tempo.max);
    tempo.value = String(audio.tempo);
    countIn.value = String(audio.countIn);
    beat.checked = audio.beat;
    const showTempo = () => { tempoOut.textContent = `${tempo.value} beats a minute`; };
    showTempo();
    tempo.oninput = showTempo;
    const stave = wireStaveView(set, !!own);

    let timer: ReturnType<typeof setTimeout> | undefined, running = false, queued = false;
    // Whether the change waiting for its quarter second was made while a video was being made (worked out afresh at
    // each change): see `run`.
    let midMake = false;
    // Whether the board on show is the own maker's (the stave's), made again by it rather than from the board's cards.
    let ownBoard = false;
    // How many other projects have opened: one that opens while a video is made again says what it is itself.
    let opens = 0;
    // From a change until the audio is made from the last one, saving and exporting wait: a video asked for in between
    // would be made from the project as it was, at the old tempo, or have it replaced while it is being made.
    let settled: (() => void) | null = null;
    const hold = () => {
        if (settled) return;
        door.holdExports(new Promise<void>((resolve) => { settled = resolve; }));
    };
    /** What waited for the audio to be made waits no longer, unless a change is still to come. */
    const settle = () => { if (timer === undefined && settled) { const done = settled; settled = null; done(); } };
    const run = async (after = false) => {
        if (running) { queued = true; return; }
        // A video is made again only for the Result view. A change waits a quarter of a second, and the person may have
        // gone back to the board by then: the video made would open over the board, at the styles a first video has.
        // Nothing is made; the change is kept, and the next video made from the board has it.
        if (door.shownStyle() === undefined) { settle(); return; }
        running = true;
        const before = opens;
        // What the last change did to the lanes is said until the next change of its own. One made while that change
        // was still being made (a tempo, straight after the key) does not take the sentence away, whether it waited
        // for the making to end or its own quarter second ended just after it: the sentence would be gone within a
        // moment of being shown.
        if (!after) lanesSaid();
        status.textContent = 'Making the audio again...';
        let made = false;
        try { made = own && ownBoard ? await own.again() : await build(door, set, true); } catch (e) { console.error('The audio could not be made again:', e); } finally { running = false; }
        if (opens === before) status.textContent = made ? 'The audio is ready.' : 'The audio could not be made; the video is as it was.';
        if (queued) { queued = false; void run(true); return; }
        // A change made meanwhile is still to come: what waits, waits for that one too.
        settle();
    };
    const changed = () => {
        audio.tempo = Number(tempo.value);
        audio.countIn = Number(countIn.value);
        audio.beat = beat.checked;
        if (pitch) audio.sound = sound.value; else audio.instrument = sound.value;
        if (keyed && isKey(Number(key.value))) { audio.tonic = Number(key.value); keepKey(audio.tonic); }
        hold();
        midMake = running || (timer !== undefined && midMake);
        clearTimeout(timer);
        timer = setTimeout(() => { timer = undefined; void run(midMake); }, 250);
    };
    for (const el of [sound, tempo, countIn, beat, key]) el.onchange = changed;

    /** The panel as `audio` is. A count-in the list does not offer is added to it, so the panel says what the board has. */
    const showAudio = () => {
        sound.value = pitch ? audio.sound : audio.instrument;
        tempo.value = String(audio.tempo);
        showTempo();
        if (![...countIn.options].some((o) => o.value === String(audio.countIn))) {
            const o = document.createElement('option');
            o.value = String(audio.countIn);
            o.textContent = `${audio.countIn} beats`;
            countIn.append(o);
        }
        countIn.value = String(audio.countIn);
        beat.checked = audio.beat;
        key.value = String(audio.tonic);
    };
    // A board opened from a file comes back as it was made: its tempo, sound, count-in, beat and key on the panel (it
    // came back at the first choices, 80 beats a minute and Clap, before), and, where its tracks did not come with it,
    // the tracks made again from them. A video this panel makes again opens the same way and is left alone.
    door.onOpened(({ music, songs, view, again }) => {
        // The way to the stave is for the video on show, made again or not: its music is what the stave would write.
        stave(music);
        // Every other project is heard, even one that opens while the video is made again (which then does not open over
        // it), so the panel, and the stave, hold nothing of the board before for it.
        if (again) return;
        opens++;
        ownBoard = false;
        // A video opened from a file is as it was saved: its style is its own, and it is owed nothing.
        lanesOwed = false;
        lanesWhy = '';
        lanesSaid();
        status.textContent = '';
        if (!music) { own?.opened(null); return; }
        if (music.set !== set.id) {
            own?.opened(null);
            // The page the board can be changed on, by name, with a link to it. The link leaves this page as any other
            // does: where there is work here, the page asks first (index.tsx, leavingLink).
            const note = madeFromOther(music.set);
            if (note.link) {
                const there = document.createElement('a');
                there.href = note.link.href;
                there.textContent = note.link.word;
                there.setAttribute('aria-label', `Open ${note.link.goesTo}`);
                there.dataset.leave = note.link.goesTo;
                status.replaceChildren(note.before, there, note.after);
            } else {
                status.textContent = note.says;
            }
            door.say(note.says);
            return;
        }
        const def = music.definition;
        audio.tempo = def.tempo;
        audio.countIn = def.countIn;
        audio.beat = music.sound.beat;
        if (pitch) audio.sound = PITCH_SOUNDS.some((s) => s.id === music.sound.sound) ? music.sound.sound! : DEFAULT_PITCH_SOUND;
        else audio.instrument = INSTRUMENTS.some((i) => i.id === music.sound.instrument) ? music.sound.instrument! : DEFAULT_INSTRUMENT;
        if (keyed && 'tonic' in def && isKey(def.tonic)) audio.tonic = def.tonic;
        showAudio();
        ownBoard = own?.opened(music) ?? false;
        if (!songs && view === 'result-view') {
            if (!ownBoard && !learnCards(door, set, music)) {
                status.textContent = 'This board no longer matches the music it was made with, so its audio was not made again.';
                door.say(status.textContent);
                return;
            }
            hold();
            clearTimeout(timer);
            timer = undefined;
            void run();
        }
    });

    // The button opens and shuts the panel; it and the Style panel take the same place, so opening one shuts the other.
    button.hidden = false;
    const show = () => { button.classList.toggle('is-active', panel.open); button.setAttribute('aria-expanded', String(panel.open)); };
    button.onclick = () => {
        panel.open = !panel.open;
        if (panel.open) { const style = byId<HTMLDetailsElement>('visual-settings-details'); if (style?.open) byId('btn-toggle-settings')?.click(); }
        show();
    };
    panel.addEventListener('toggle', show);
    // Shut, the panel forgets what the last change did to the lanes: a style may be picked before it is opened again.
    panel.addEventListener('toggle', () => { if (panel.open) lanesStill(door); else lanesSaid(); });
    return showAudio;
}

/** What the button beside Key says: the way to the stave, or, where the stave cannot write the board, the question that answers why. */
const STAVE_WORDS = { see: 'See it on the stave', why: 'Why not on the stave?' } as const;

/**
 * "See it on the stave", beside Key in the Audio panel: the board of the video on show as the stave writes it
 * (stave-view.ts), for a board of held cards. Returns what to call with the music of each project that opens: the button
 * is there while that is a board of this page's own cards. Where the stave cannot write it (a key of more than two
 * sharps or flats) nothing is put in its place: the button asks "Why not on the stave?", and pressing it writes the
 * reason under the row, and takes it away again. `written`: the board is written on the stave already (Notation's),
 * so there is nothing to offer.
 */
function wireStaveView(set: ResourceSet, written: boolean): (music: BoardResource | undefined) => void {
    const open = byId<HTMLButtonElement>('stave-view-open'), why = byId('stave-view-why');
    const dialog = byId<HTMLDialogElement>('stave-view'), result = byId('result-view');
    if (!open || !why || !dialog || written || set.timing !== 'held') return () => {};
    const view = staveView(dialog);
    // Bells are scale points, drawn in their own colours; hand signs are scale points with no colours of their own; a
    // written note card is a pitch with no do, so the stave says nothing of one.
    const look = { keyed: inAKey(set), colours: set.id === 'pitch' };
    let read: BoardOnStave | null = null;
    /**
     * The reason, written under the row or taken away; and the button said as what it is: a way to a view, or a question
     * whose answer is written under the row, open or shut.
     */
    const answer = (shown: boolean) => {
        const asks = read?.ok === false;
        why.textContent = shown && read?.ok === false ? read.why : '';
        why.hidden = !shown;
        if (asks) {
            open.setAttribute('aria-expanded', String(shown));
            open.setAttribute('aria-controls', why.id);
            open.removeAttribute('aria-haspopup');
        } else {
            open.removeAttribute('aria-expanded');
            open.removeAttribute('aria-controls');
            open.setAttribute('aria-haspopup', 'dialog');
        }
    };
    open.onclick = () => {
        if (!read) return;
        if (read.ok === false) answer(why.hidden); else view.open(read);
    };
    // The view is over the video's page: leaving that page any other way closes it.
    if (result) {
        new MutationObserver(() => {
            if (result.style.display === 'none' && dialog.open) view.close();
        }).observe(result, { attributes: true, attributeFilter: ['style'] });
    }
    return (music) => {
        const board = music && music.set === set.id && music.kind === 'pitch' && !music.stave ? music : null;
        read = board ? boardOnStave(board.definition as PitchDefinition, look) : null;
        open.hidden = !read;
        open.textContent = read?.ok === false ? STAVE_WORDS.why : STAVE_WORDS.see;
        // A reason is for the key it was asked of: a video made again starts with none written.
        answer(false);
    };
}

/**
 * Open the board maker for an area: starts a blank board straight away, with the area's cards as a tray along the
 * bottom and the tempo and instrument beside it. Returns what went wrong if the area has no cards.
 */
export async function prepareMake(areaId: string, door: MakeDoor): Promise<MakeResult> {
    const set = resourceSetFor(areaId);
    if (!set) return { ok: false, message: `There are no cards to make a board from called "${areaId.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 40)}".` };
    // Notation's board is written on the stave, a page of its own (src/workspace/stave-maker.ts), fetched only here.
    if (set.id === 'notation') {
        const { prepareStave } = await import('./stave-maker');
        return prepareStave(door, set, { audio, wireAudio: (own) => wireAudio(door, set, own) });
    }
    const tray = byId('resource-tray');
    if (!tray) return { ok: false, message: 'This page cannot make a board.' };

    const place = (cardId: string) => {
        // The card as the controls are when it is pressed: its length, and its picture with or without the word.
        const beatsChoice = byId<HTMLSelectElement>('make-beats');
        const beats = set.timing === 'held' ? Number(beatsChoice?.value ?? 1) : 0;
        const bare = set.bare === true && bareWord;
        return inTurn(async () => {
            let picture: HTMLImageElement;
            try { picture = set.timing === 'held' ? await heldPicture(cardId, beats, bare) : await cardPicture(cardId); } catch (e) { door.tell((e as Error).message); return; }
            // Everything from here is synchronous, so two quick presses cannot take the same slot.
            const { across, down } = door.grid(), cells = boardCells({ across, down });
            const slot = nextFreeSlot(cells, door.pageTiles(), door.currentPage());
            const card = set.cards.find((c) => c.id === cardId)!;
            if (!slot) { door.tell(`Every slot is full. Add a page${across * down < GRID_MOST ** 2 ? ', or choose a bigger grid,' : ''} to keep going.`); return; }
            door.placeTile(slot.page, cells[slot.cell], picture);
            door.say(`${card.name}${beats > 0 ? `, held for ${beats} ${beats === 1 ? 'beat' : 'beats'},` : ''} placed in slot ${slot.cell + 1} of ${cells.length}${door.pageTiles().length > 1 ? `, page ${slot.page + 1}` : ''}.`);
        });
    };

    bareWord = false;
    pentatonic = outsidePentatonic(set).length > 0 && keptPentatonic();
    await door.start(keptGrid(set.id));
    // Their pictures are fetched now, so a tile can be told to be a card (by its picture) from the first click.
    await Promise.all(set.cards.flatMap((c) => [cardPicture(c.id).catch(() => undefined), ...(set.bare ? [cardPicture(`${c.id}-bare`).catch(() => undefined)] : [])]));
    fillTray(tray, set, place);
    tray.hidden = false;
    wireControls(door, set, () => fillTray(tray, set, place));
    wireGrid(door, set.id, (grid) => inTurn(async () => door.chooseGrid(grid)));
    const controls = byId('make-controls');
    if (controls) layOutControls(tray, controls);
    return { ok: true };
}
