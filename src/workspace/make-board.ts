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
import { compileAgain, madeFromCards, NEAR, type Cues } from '../teach/compile-again';
import { BoardError, NO_CARD, NO_CARD_OPENED, compileBoard, scheduleOf, type BoardPage, type CompiledAudio, type Played as AsPlayed } from '../teach/compile-board';
import { DEFAULT_INSTRUMENT, INSTRUMENTS } from '../teach/instruments';
import { DEFAULT_PITCH_SOUND, PITCH_SOUNDS } from '../teach/pitch-sounds';
import { madeFromOther } from '../teach/place';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES, CARD_PITCHES, RESOURCE_SETS, outsidePentatonic, resourceSetFor, type ResourceSet } from '../teach/resource-sets';
import { CARD_FILES } from './card-art';
import { cardOfPicture, cardPicture, fetchOthers, heldPicture, isKnown, learnByLook, type CardPicture, type LooksRead } from './card-pictures';
import { keptGrid, wireGrid } from './grid-chooser';
import { noteSvg } from './note-svg';
import { openMade, type SetDoor } from './open-made';
import type { MakeDoor, MakeResult, OwnMaker } from './make-door';
import { sendToEnsemble } from './send-board';
import { staveView } from './stave-view';

/**
 * Whether the cards of a set that has a picture without its word show that one: the "Show the word" box is off, or on
 * Rhythm's fruit cards "Show the syllables". Kept on this device for each such page.
 */
let bareWord = false;
const cardFileId = (id: string, set: ResourceSet) => (set.bare && bareWord ? `${id}-bare` : id);
const wordKey = (set: ResourceSet) => `seesong.make.words.${set.id}`;
function keptBare(set: ResourceSet): boolean {
    try { return set.bare === true && localStorage.getItem(wordKey(set)) === 'off'; } catch { return false; }
}
function keepBare(set: ResourceSet, bare: boolean): void {
    try { if (bare) localStorage.setItem(wordKey(set), 'off'); else localStorage.removeItem(wordKey(set)); } catch { /* private browsing: not kept */ }
}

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
 * the page is spent on them and the paper has that room. The two boxes (Pentatonic, and the cards' words) stand at the
 * tray's end, with the cards they change.
 *
 * Where one of them has no room there, it stands where it costs the paper least:
 * - the kinds of card, in a row over the tray, where they would run into the logo, or the bar is not one row (under
 *   1000 px, where the page's name has a row at the bar's foot: the page's own rules);
 * - a box that would drop under the cards, where they just fill a row, in that row too: alone on a row of the tray it
 *   took 54 px from the board. The words' box is the last thing in the tray, so it is the first to go; but where neither
 *   has room as they stand (a phone), Pentatonic goes and the words' box, which is narrower, may have room by itself;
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
        // A box with a line of the tray to itself goes to the row over the tray. The scale's goes first: without it the
        // word's, which is narrower, may have room beside the last cards.
        if (under(scale)) { at.scale = false; arrange(); }
        if (under(word)) { at.word = false; arrange(); }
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

/** The board that is open: what is asked of it and not done yet, and what its file said of it. */
interface OpenBoard {
    /**
     * What changes its pictures (a card placed, the pictures swapped by the word box, the board read to make the video) is
     * done one at a time, in the order asked. A picture takes a moment to draw, and a swap replaces the pictures on the
     * board as it finds them: two that overlapped started from the same board, and the one finishing last found nothing it
     * knew, so the board kept pictures the box no longer asked for (the box turned off and on again left the words hidden).
     */
    turn: Promise<unknown>;
    /** How much of that is not done yet. */
    inHand: number;
    /**
     * The reading of it, where it came from a file: which card each of its pictures is (wireControls, readCards). It can
     * take a while, on a slow line above all, and is not in that queue: a card can be placed meanwhile, as on any board.
     * What has to know the cards already there waits for it: the video, the word box, and Ensemble, which cannot wait and
     * says so.
     */
    read: Promise<unknown>;
    reading: boolean;
    /** The word box's last press, until the cards on the board are shown that way: their pictures may still be coming. */
    asked?: Asked;
    /** Another board has taken its place (`leave`): what is still done for this one holds up nothing of that. */
    readonly gone: Promise<void>;
    leave(): void;
    /** Whether it came from a file, or is a video this page has made of a board that did. */
    readonly fromFile: boolean;
    /** What a video opened here plays on each of its tiles (playedOn). */
    readonly played: Played;
    /** Whether a song came with it. */
    readonly songs: boolean;
    /** What the cues of its video were worked out from, once its audio has been made again (compile-again.ts). */
    cues?: Cues;
    /** What is on it that is none of this page's cards, once it has been read; and what has been told of that (ofItsPictures), once it has. */
    looks: LooksRead;
    told: string;
}
type HeldCard = Pick<CardPicture, 'card' | 'beats'>;
/** What a video plays, by the tile's id: the card a tile is whose picture looks like none (`as`); and the tiles that have a cue of which that could not be told (`untold`). */
interface Played { readonly as: ReadonlyMap<string, HeldCard>; readonly untold: ReadonlySet<string> }
interface Asked {
    /** Without the words. */
    readonly bare: boolean;
    /** How the box was when the cards on the board last went with it: as they still are, and as a card placed meanwhile is. */
    readonly from: boolean;
    /** Whether the pictures for it have come, once they have or are given up. */
    readonly pictures: Promise<boolean>;
    /** The box, the tray and what is kept on the device go back to what the board shows. */
    goBack(): void;
}
function newBoard(from: Partial<Pick<OpenBoard, 'fromFile' | 'played' | 'songs'>> = {}): OpenBoard {
    let leave = () => {};
    const gone = new Promise<void>((resolve) => { leave = resolve; }), none = new Set<string>();
    return {
        turn: Promise.resolve(), inHand: 0, read: Promise.resolve(), reading: false, gone, leave, fromFile: false, played: { as: new Map(), untold: none }, songs: false,
        looks: { unread: none, unsure: none, others: none }, told: '', ...from,
    };
}
/**
 * A project that opens is another board, with a queue of its own. What was pressed on the one before and still waits, for
 * its turn or for a picture, was for that board, and is dropped: it was done to the file opened after it.
 */
let current = newBoard();

/** Work on the board that is open, in its turn. `here`: whether that board is still the one open, asked again after whatever the work waits for. */
function inTurn(work: (here: () => boolean) => Promise<unknown>): Promise<void> {
    const board = current, here = () => current === board;
    board.inHand++;
    const run = board.turn.then(async () => { if (here()) await work(here); }).finally(() => { board.inHand--; });
    board.turn = run.catch(() => undefined);
    return run;
}

/** Every picture on the board, page by page. */
const picturesOn = (door: MakeDoor): string[] => door.tiles().flatMap((page) => page.tiles.map((t) => t.picture));
/** Whether a picture on the board may be a card that is not known yet, the board still being read. */
const stillReading = (door: MakeDoor): boolean => current.reading && picturesOn(door).some((src) => !isKnown(src));
/** Waits until the board has been read, or has given way to another. */
const boardRead = (board: OpenBoard): Promise<unknown> => Promise.race([board.read, board.gone]);

/**
 * In its turn: the cards on the board shown the way the word box was last pressed to, where they are not yet (one undo
 * step). False where the pictures for it did not come, which has then been told.
 */
async function showAsAsked(door: MakeDoor, set: ResourceSet, here: () => boolean): Promise<boolean> {
    const { asked } = current;
    if (!asked) return true;
    const still = () => here() && current.asked === asked, swaps = new Map<string, HTMLImageElement>();
    let came = await asked.pictures;
    if (!still()) return true;   // another board is open, or the box has been pressed again
    try {
        if (came) for (const picture of picturesOn(door)) {
            const known = cardOfPicture(picture);
            if (known === undefined || known.bare === asked.bare) continue;
            swaps.set(picture, known.beats === undefined ? await cardPicture(known.card, asked.bare) : await heldPicture(known.card, known.beats, asked.bare, known.note ?? false));
        }
    } catch { came = false; }
    if (!still()) return true;
    current.asked = undefined;
    if (!came) asked.goBack();
    else if (swaps.size > 0) door.repicture(swaps);
    const [what, words] = set.id === 'rhythm' ? ['cards', 'syllables'] : ['hands', 'words'];
    const did = !came ? 'The pictures could not be fetched, so the cards were not changed. Check the connection and try again.' : `Showing the ${what} ${asked.bare ? 'without' : 'with'} their ${words}.`;
    // What there is to say of the pictures is said with it, where nobody has been told: each thing said takes the last away.
    const { says } = ofItsPictures(door, set), more = says !== '' && says !== current.told;
    if (more) current.told = says;
    if (more || !came) door.tell(more ? `${did} ${says}` : did); else door.say(did);
    return came;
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
            const onBoard = picturesOn(door).filter((src) => away.some((card) => card.id === cardOfPicture(src)?.card)).length;
            door.tell(pentatonic
                ? `Pentatonic: ${names} are put away.${onBoard > 0 ? ` The board keeps the ${onBoard === 1 ? 'one' : onBoard} it already has.` : ''}`
                : `Whole scale: ${names} are back.`);
        };
    }
    const wordField = byId('make-word-field'), wordBox = byId<HTMLInputElement>('make-word');
    /** The word box and the tray's cards, shown as `bareWord` is. */
    const showBare = () => {
        if (wordBox) wordBox.checked = !bareWord;
        byId('resource-tray')?.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
            const id = (img.closest('[data-card]') as HTMLElement | null)?.dataset.card;
            if (id !== undefined && Object.hasOwn(CARD_FILES, cardFileId(id, set))) img.src = CARD_FILES[cardFileId(id, set)].url;
        });
    };
    /**
     * Where every card on the board is shown one way, with its word or without, the box, the tray and the next card go that
     * way too. True where they went another way before.
     */
    const asOnBoard = (): boolean => {
        const ways = new Set(picturesOn(door).flatMap((src) => cardOfPicture(src)?.bare ?? []));
        if (!set.bare || ways.size !== 1 || ways.has(bareWord)) return false;
        bareWord = !bareWord;
        showBare();
        return true;
    };
    // Undo and Redo put back the pictures the box changed: it goes with them, and is kept on the device as its own press is.
    // (Not while the board is read, when only some of its cards are known, nor while the cards are still to follow the box:
    // they go with each other at the end of that.)
    if (set.bare) door.onPutBack(() => void inTurn(async () => { if (!current.reading && !current.asked && asOnBoard()) keepBare(set, bareWord); }));
    if (wordField && wordBox) {
        wordField.hidden = !set.bare;
        // Seen, it is one of the words it shows or hides, as the cards write it; said, and under the pointer, what it does.
        const name = set.bareLabel ?? 'Show the word', says = byId('make-word-says');
        wordField.dataset.set = set.id;
        wordField.title = name;
        wordBox.setAttribute('aria-label', `${name}: ${set.bareSign}`);
        if (says) says.textContent = set.bareSign ?? '';
        wordBox.checked = !bareWord;
        // One kind of picture at a time: the box changes the tray at once, and the cards on the board follow when the
        // pictures for it have come. Until then nothing waits for them but a video, which has them as the box says (build).
        wordBox.onchange = () => {
            const show = (way: boolean) => {
                bareWord = way;
                keepBare(set, bareWord);
                showBare();
            };
            show(!wordBox.checked);
            const board = current, bare = bareWord, from = board.asked?.from ?? !bare, asked: Asked = board.asked = {
                bare, from,
                pictures: Promise.all([board.read, ...set.cards.map((c) => cardPicture(c.id, bare))]).then(() => true, () => false),   // every card's: those beside the board and the next one placed go that way too
                goBack: () => show(from),
            };
            void asked.pictures.then(() => { if (current === board && board.asked === asked) return inTurn((here) => showAsAsked(door, set, here)); });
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

    /**
     * Another board is open (boardOpened). Which card each of its pictures is that this page has not drawn is found out by
     * how each looks. Then, where every card on it is shown one way, with its word or without, the box and the next card are
     * that way too. (The box as the teacher last left it is kept on the device all the same.) What on it cannot sound is told
     * where the board is on show (`onShow`), and is seen, with what the box did if it was pressed meanwhile (showAsAsked); of
     * a video it is said beside its audio (wireAudio), or on the board before the next is made of it (build).
     */
    const readCards = (onShow: boolean) => {
        go.disabled = false;
        const board = current;
        const read = async () => {
            const looks = await learnByLook(set, picturesOn(door), bareWord);
            if (current !== board) return;
            board.looks = looks;
            if (board.asked) return;
            asOnBoard();
            const { says } = ofItsPictures(door, set), notice = byId('make-notice');
            // (What the box has just said, that its pictures did not come, stays with it.)
            if (says && onShow) { board.told = says; door.tell([notice?.textContent, says].filter(Boolean).join(' ')); }
        };
        board.reading = true;
        board.read = read().catch((e) => { console.error('The cards of the board could not be read:', e); }).finally(() => { board.reading = false; });
    };
    wireAudio(door, set, undefined, readCards);
    go.onclick = async () => {
        go.disabled = true;
        try { await inTurn(() => build(door, set)); } finally { go.disabled = false; }
    };
    // The board's music, sent to the Ensemble page as a part: timed as its video would be, with the pictures left
    // as they are (they do not go). Done in the press, with nothing waited for (send-board.ts).
    const send = byId<HTMLButtonElement>('btn-make-ensemble');
    if (send) {
        send.hidden = false;
        send.onclick = (e) => {
            if (e.detail > 1) return;                                                           // the rest of a double click sends nothing more
            // A card still being drawn, or a board still being read, would go without its cards. The part's page opens in
            // the press or not at all, so the press cannot wait.
            if (stillReading(door) || current.inHand > 0) { door.tell('The board is not ready yet. Press Ensemble again in a moment.'); return; }
            const { says, none } = ofItsPictures(door, set);
            if (none) { door.tell(says); return; }
            const pages: BoardPage[] = door.tiles().map((p) => ({ width: p.width, height: p.height, tiles: p.tiles.map((t) => cardOf(t, set)) }));
            let music: BoardResource | undefined;
            try {
                music = compileBoard({ ...playedAs(set), pages }).project.resources?.[0];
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

/**
 * A tile of the board as the compiler takes it: the card it is, and how long it is held, where it is one of this page's
 * cards. It is the card its picture is; where that is none, the one the video that was opened plays there.
 */
function cardOf<T extends { readonly id?: string; readonly picture?: string }>(tile: T, set: ResourceSet): T & { card?: string; beats?: number } {
    const is: HeldCard | undefined = (tile.picture === undefined ? undefined : cardOfPicture(tile.picture)) ?? current.played.as.get(tile.id ?? '');
    return is && set.cards.some((c) => c.id === is.card) ? { ...tile, card: is.card, ...(is.beats === undefined ? {} : { beats: is.beats }) } : tile;
}

/**
 * What there is to say of the pictures on the board as it is now ('' for nothing), and whether there are some and none of
 * them can sound. A picture of the teacher's own is not spoken of beside a card: that it makes no sound is said as it is
 * placed (src/teach/place.ts).
 */
function ofItsPictures(door: MakeDoor, set: ResourceSet): { says: string; none: boolean } {
    const { looks, fromFile, played } = current, tiles = door.tiles().flatMap((page) => page.tiles), silent = tiles.filter((t) => cardOf(t, set).card === undefined);
    const none = tiles.length > 0 && silent.length === tiles.length;
    // (One that sounds as the video played it may be another card, moved in See Song.)
    if (tiles.some((t) => looks.unsure.has(t.picture))) return { says: 'Some of the cards could not be checked, so they may not sound as they should. Check the connection and open the board again.', none };
    /** The sentence for one of the silent, or for more. */
    const of = (which: (t: (typeof silent)[number]) => boolean, one: string, more: (many: number) => string) => { const many = silent.filter(which).length; return many === 0 ? '' : many === 1 ? one : more(many); };
    const unread = of((t) => looks.unread.has(t.picture), 'How long one of the cards is held could not be read, so it will not sound. Take it off and place it again.',
        (many) => `How long ${many} of the cards are held could not be read, so they will not sound. Take them off and place them again.`);
    if (none) return { says: unread || (fromFile ? NO_CARD_OPENED : NO_CARD), none };
    const others = of((t) => looks.others.has(t.picture), 'One of the cards is not this page\'s, so it will not sound.', (many) => `${many} of the cards are not this page's, so they will not sound.`);
    const untold = of((t) => played.untold.has(t.id ?? '') && !looks.unread.has(t.picture) && !looks.others.has(t.picture), 'Which card one of the pictures stands for could not be told, so it will not sound.',
        (many) => `Which cards ${many} of the pictures stand for could not be told, so they will not sound.`);
    return { says: [unread, others, untold].filter(Boolean).join(' '), none };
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
/** A board of this page's cards as it is to be played: with the audio as it is chosen now. */
const playedAs = (set: ResourceSet): AsPlayed => ({
    title: set.boardTitle, area: set.timing === 'held' ? 'pitch' : 'rhythm', set: set.id, tempo: audio.tempo, instrument: audio.instrument, sound: audio.sound,
    beat: audio.beat, countIn: audio.countIn, ...(inAKey(set) ? { tonic: audio.tonic } : {}),
});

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
 * The card that each tile of a project plays, from the music it was made with (`music`): a cue that starts as one of its
 * notes does is that note's. So it is known of a card whose length cannot be read, and of one that has been given another
 * picture. A cue moved in See Song, or tapped again by hand, starts with none of them. While there are as many cues as
 * notes, and none is on the note of another, they are the notes in their order. Otherwise nothing says which it is; and
 * where a note is left that no cue plays, it may have been that one's.
 */
function playedOn(door: MakeDoor, set: ResourceSet, music: BoardResource): Played {
    const { events } = scheduleOf(music), cues = door.cues().filter((cue) => cue.end > cue.start), as = new Map<string, HeldCard>(), untold = new Set<string>();
    const onNote = cues.map(({ start }) => events.findIndex((e) => Math.abs(e.start - start) < NEAR));
    const inOrder = cues.length === events.length && onNote.every((note, i) => note < 0 || note === i);
    const left = !inOrder && events.some((_, i) => !onNote.includes(i));
    cues.forEach(({ tile }, i) => {
        const event = music.definition.events[inOrder ? i : onNote[i]], card = event && cardOfEvent(set, event);
        if (card === undefined) { if (left) untold.add(tile); }
        else if (!as.has(tile)) as.set(tile, { card, ...(set.timing === 'held' ? { beats: event.beats } : {}) });
    });
    return { as, untold };
}

/** The board this page is making a video of, while that opens. */
let making: OpenBoard | undefined;
/**
 * A project has opened: it is another board, and nothing that was still to be done to the one before is done to it. The word
 * box, pressed there and waiting for its pictures, goes back unsaid. `ours`: its music, where it was made from this page's cards.
 */
function boardOpened(door: MakeDoor, set: ResourceSet, ours: BoardResource | undefined, songs: boolean): void {
    current.asked?.goBack();
    current.leave();
    current = newBoard({ fromFile: making ? making.fromFile : true, songs, ...(ours ? { played: playedOn(door, set, ours) } : {}) });
}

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

/** A made project opened, with its two tracks. */
const opened = (openDoor: SetDoor, { project, full, backing, fileNames }: CompiledAudio) => {
    const wav = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'audio/wav' });
    return openMade(openDoor, project, { full: wav(full, fileNames.full), backing: wav(backing, fileNames.backing) });
};

/** Make a video of the board as it is, and open it (Video). Where it cannot be made the board comes back, and why is told on it. */
async function build(door: MakeDoor, set: ResourceSet): Promise<void> {
    const board = current, here = () => current === board;
    const openDoor = door.openDoor();
    const refuse = (why: string) => { openDoor.busy(null); if (why) door.tell(why); };
    // A board opened from a file is read first, where one of its pictures is not known yet; and what the word box was last
    // pressed to is shown, if its pictures are still coming.
    const waits = stillReading(door);
    if (waits || board.asked) openDoor.busy('Making your video...');
    if (waits) await boardRead(board);
    if (!here()) return;
    // What there is to say of the pictures is told before the video covers it, where nobody has seen it: the next press goes on.
    const { says, none } = ofItsPictures(door, set);
    if (says && (none || waits || board.told !== says)) { board.told = says; refuse(says); return; }
    if (!(await showAsAsked(door, set, here))) { refuse(''); return; }
    if (!here()) return;
    // On the board a held card says its length in words ("2 beats"); in the video it is the note that long (a crotchet, a minim...), so the pictures the project is made from carry the notes.
    let pages: BoardPage[];
    try {
        pages = await Promise.all(door.snapshot().map(async (p) => ({
            width: p.width, height: p.height,
            tiles: await Promise.all(p.tiles.map(async (t) => {
                const known = cardOfPicture(t.picture), tile = cardOf(t, set);
                if (known?.beats === undefined || known.note) return tile;
                return { ...tile, picture: (await heldPicture(known.card, known.beats, known.bare, true)).src };
            })),
        })));
    } catch (e) {
        if (here()) refuse((e as Error).message);
        return;
    }
    if (!here()) return;
    let made;
    try {
        made = compileBoard({ ...playedAs(set), pages, grid: door.grid() });
    } catch (e) {
        if (!(e instanceof BoardError)) console.error(e);
        refuse(e instanceof BoardError ? e.message : 'The board could not be timed.');
        return;
    }
    openDoor.busy('Making your video...');
    making = board;
    const result = await opened(openDoor, made).finally(() => { making = undefined; });
    if (result.ok === false) { refuse(result.message); return; }
    // What is so of the lanes now (lanesBook has the rule). Nothing is said of it: the video opens as any other project does.
    lanesWhy = made.lanes.why;
    lanesOwed = lanesBook(lanesOwed, undefined, made.lanes, undefined).owed;
}

/**
 * The video on show made again in place, with the audio as it is chosen now and everything else about it as it is
 * (src/teach/compile-again.ts). `cards`: whether the page has cards, which say what a video is that has no music to go by;
 * a tune on the stave has none. Answers whether it was made, and what there is to say: why it was not, what of its
 * pictures could not be used, or whose song it had; or undefined where it was wanted no longer.
 */
async function again(door: MakeDoor, set: ResourceSet, cards: boolean): Promise<{ made: boolean; says: string } | undefined> {
    const board = current, here = () => current === board;
    // The door is taken as the making begins: the video then opens only while this board is still the one open.
    const openDoor = door.openDoor(true);
    let video = await door.video(), says = '';
    if (here() && video && cards && madeFromCards(video)) {
        await boardRead(board);
        if (!here()) return undefined;
        const its = ofItsPictures(door, set);
        if (its.none) return { made: false, says: its.says };
        says = its.says;
        video = await door.video();   // what was done to it meanwhile stays
    }
    // The teacher has gone back to the board meanwhile, or opened another: a video made now would open over it. (What was
    // chosen under Audio is kept, and the next video made of the board has it.)
    if (!here() || !video) return undefined;
    let made;
    try {
        made = compileAgain({ ...playedAs(set), video, songHeld: board.songs, cues: board.cues, lanesOwed, ...(cards ? { cardOf: (tile) => { const { card, beats } = cardOf(tile, set); return card === undefined ? undefined : { card, beats }; } } : {}) });
    } catch (e) {
        if (e instanceof BoardError) return { made: false, says: e.message };
        throw e;
    }
    const result = await opened(openDoor, made);
    if (result.ok === false) return result.message ? { made: false, says: result.message } : undefined;
    board.cues = made.cues;
    if (made.instead) says = [`This video was saved with another song, "${made.instead}". These are the board's own sounds.`, says].filter(Boolean).join(' ');
    if (made.cleared.length) door.marksCleared(made.cleared);
    // What is so of the lanes now (lanesBook has the rule). "Came" is said of what the page shows, not of what was asked of it.
    const book = lanesBook(lanesOwed, video.settings.style, made.lanes, door.shownStyle() ?? made.project.styleConfig?.presentationMode);
    lanesWhy = made.lanes.why;
    lanesOwed = book.owed;
    if (book.did) lanesDid = book.did;
    sayLanes();
    return { made: true, says };
}

/**
 * The Audio button and its panel on the Result view: what the notes sound like, the tempo, the beat, the count-in and, for
 * bells and hand signs, the key. A change makes the audio and the timing again, a moment after the last one. `own`: a
 * maker that makes its board itself (Notation's stave), and hears of each board that opens. `readCards` hears of it too,
 * and whether it is the board that is on show, and not its video.
 */
function wireAudio(door: MakeDoor, set: ResourceSet, own?: OwnMaker, readCards?: (onShow: boolean) => void): () => void {
    const button = byId<HTMLButtonElement>('btn-toggle-audio'), panel = byId<HTMLDetailsElement>('audio-settings-details');
    const sound = byId<HTMLSelectElement>('audio-sound'), soundLabel = byId('audio-sound-label'), tempo = byId<HTMLInputElement>('audio-tempo'), tempoOut = byId('audio-tempo-value');
    const countIn = byId<HTMLSelectElement>('audio-countin'), beat = byId<HTMLInputElement>('audio-beat'), status = byId('audio-status');
    const key = byId<HTMLSelectElement>('audio-key'), keyField = byId('audio-key-field');
    if (!button || !panel || !sound || !soundLabel || !tempo || !tempoOut || !countIn || !beat || !status || !key || !keyField) return () => {};
    const pitch = set.timing === 'held';
    const keyed = inAKey(set);
    const firstChoices = () => Object.assign(audio, { tempo: 80, instrument: DEFAULT_INSTRUMENT, sound: DEFAULT_PITCH_SOUND, beat: true, countIn: 4, tonic: keptKey() });
    firstChoices();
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
    // Whether the video on show was made from another page's cards: its audio is changed there. And whether it has just been
    // opened, its audio still to be made again.
    let elsewhere = false, justOpened = false;
    // How many other projects have opened: one that opens while a video is made again says what it is itself.
    let opens = 0;
    // From a change until the audio is made from the last one, saving and exporting wait: a video asked for in between
    // would be made from the project as it was, at the old tempo, or have it replaced while it is being made.
    let settled: (() => void) | null = null;
    const hold = () => {
        if (settled) return;
        door.holdExports(new Promise<void>((resolve) => { settled = resolve; }));
    };
    /** What waited for the audio to be made waits no longer, unless a change is still to come. (A making that goes on is of a board before the one that is open.) */
    const settle = () => { if (timer === undefined && !queued && settled) { const done = settled; settled = null; done(); } };
    const run = async (after = false) => {
        if (running) { queued = true; return; }
        if (elsewhere) { settle(); return; }
        running = true;
        const before = opens, atOpening = justOpened;
        justOpened = false;
        // What the last change did to the lanes is said until the next change of its own. One made while that change
        // was still being made (a tempo, straight after the key) does not take the sentence away, whether it waited
        // for the making to end or its own quarter second ended just after it: the sentence would be gone within a
        // moment of being shown.
        if (!after) lanesSaid();
        status.textContent = 'Making the audio again...';
        let done: Awaited<ReturnType<typeof again>>;
        try { done = await again(door, set, !own); } catch (e) {
            console.error('The audio could not be made again:', e);
            done = { made: false, says: 'The audio could not be made; the video is as it was.' };
        } finally { running = false; }
        if (opens === before) {
            status.textContent = done ? [done.made ? 'The audio is ready.' : '', done.says].filter(Boolean).join(' ') : '';
            // What there is to say of a video as it opens is in sight: why it cannot be played, its audio not being made, or that it plays another song than it had.
            if (atOpening && done?.says && !panel.open) turn();
        }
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
        const ours = music?.set === set.id ? music : undefined;
        boardOpened(door, set, ours, songs);
        elsewhere = !!music && !ours;
        justOpened = false;
        // A change to the one before that was still to be made goes with it.
        clearTimeout(timer);
        timer = undefined;
        queued = false;
        // A video opened from a file is as it was saved: its style is its own, and it is owed nothing.
        lanesOwed = false;
        lanesWhy = '';
        lanesSaid();
        status.textContent = '';
        if (ours) {
            const def = ours.definition;
            audio.tempo = def.tempo;
            audio.countIn = def.countIn;
            audio.beat = ours.sound.beat;
            if (pitch) audio.sound = PITCH_SOUNDS.some((s) => s.id === ours.sound.sound) ? ours.sound.sound! : DEFAULT_PITCH_SOUND;
            else audio.instrument = INSTRUMENTS.some((i) => i.id === ours.sound.instrument) ? ours.sound.instrument! : DEFAULT_INSTRUMENT;
            if (keyed && 'tonic' in def && isKey(def.tonic)) audio.tonic = def.tonic;
        } else if (!own) firstChoices();
        showAudio();
        own?.opened(ours ?? null);
        readCards?.(view === 'define-symbols-view');
        if (music && !ours) {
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
        } else if (ours && !songs && (view === 'result-view' || (view !== 'define-symbols-view' && door.cues().some((cue) => cue.end > cue.start)))) {
            // Its tracks did not come with it: they are made again. (So they are for a video saved in See Song while its cues
            // were being moved. Where none is timed yet they are the teacher's to time.)
            justOpened = true;
            hold();
            void run();
            return;
        }
        settle();
    });

    // The button opens and shuts the panel; it and the Style panel take the same place, so opening one shuts the other.
    button.hidden = false;
    const show = () => { button.classList.toggle('is-active', panel.open); button.setAttribute('aria-expanded', String(panel.open)); };
    const turn = button.onclick = () => {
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
        // The card is as long as the list says when it is pressed.
        const beatsChoice = byId<HTMLSelectElement>('make-beats');
        const beats = set.timing === 'held' ? Number(beatsChoice?.value ?? 1) : 0;
        return inTurn(async (here) => {
            // It is shown the word box's way. While the cards on the board are still to follow the box it is as they are,
            // so that nothing is waited for, and it goes with them (showAsAsked) or stays with them (goBack).
            const bare = set.bare === true && (current.asked?.from ?? bareWord);
            let picture: HTMLImageElement;
            try { picture = set.timing === 'held' ? await heldPicture(cardId, beats, bare) : await cardPicture(cardId, bare); } catch (e) { if (here()) door.tell((e as Error).message); return; }
            if (!here()) return;
            // Everything from here is synchronous, so two quick presses cannot take the same slot.
            const { across, down } = door.grid(), cells = boardCells({ across, down });
            const slot = nextFreeSlot(cells, door.pageTiles(), door.currentPage());
            const card = set.cards.find((c) => c.id === cardId)!;
            if (!slot) { door.tell(`Every slot is full. Add a page${across * down < GRID_MOST ** 2 ? ', or choose a bigger grid,' : ''} to keep going.`); return; }
            door.placeTile(slot.page, cells[slot.cell], picture);
            door.say(`${card.name}${beats > 0 ? `, held for ${beats} ${beats === 1 ? 'beat' : 'beats'},` : ''} placed in slot ${slot.cell + 1} of ${cells.length}${door.pageTiles().length > 1 ? `, page ${slot.page + 1}` : ''}.`);
        });
    };

    bareWord = keptBare(set);
    pentatonic = outsidePentatonic(set).length > 0 && keptPentatonic();
    await door.start(keptGrid(set.id));
    // The pictures the tray shows are fetched before it is filled, so a tile can be told to be a card (by its picture) from
    // the first click; the others a board can have after it.
    await Promise.all(set.cards.map((c) => cardPicture(c.id, bareWord).catch(() => undefined)));
    fetchOthers(set, bareWord);
    fillTray(tray, set, place);
    tray.hidden = false;
    wireControls(door, set, () => fillTray(tray, set, place));
    wireGrid(door, set.id, (grid) => inTurn(async () => door.chooseGrid(grid)));
    const controls = byId('make-controls');
    if (controls) layOutControls(tray, controls);
    return { ok: true };
}
