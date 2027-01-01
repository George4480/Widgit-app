// The Ensemble page (ensemble/index.html): one piece of several parts.
//
// The lanes of a video have two uses (src/music/arrangement.ts). This page is the second: independent parts played at
// the same time by different groups, each lane a different part. A part is a board made in Rhythm, Pitch or Notation
// and saved; here its music is brought in as a copy, and the board is never written to. Nothing on this page is a step
// of those sections, and none of them needs it.
//
// The page is three places that work together (the owner, 28 December 2026):
//
//   - a toolbar of two lines, in picture tiles, each group by what it does. The piece: the way back, its name, Undo and
//     Redo, its file (Save, Open, New), and adding a board. Playing it: Play, the beat shown (Rewind, Back, Next); how
//     much of the piece is in view; and how it goes: its tempo, its bars, and what is set once for it (its count-in, its
//     steady beat, where it ends: put away under Settings until they are asked for);
//   - the timeline, across the page: every part a lane, every beat a column down them all, under one ruler. It is the
//     piece as its video will draw it (src/lanes/draw.ts, drawParts), on one line. Each lane has a head at its left with
//     the part's name and a picture of how it is shown (a card of the cards it is shown with, or the stave);
//   - one inspector, for the part whose lane is chosen: its settings are not on the page until it is. On a narrow window
//     it is a sheet over the foot of the page, which can be put away, and the lanes come before the toolbar's second
//     line, in the page as on the screen.
//
// The piece is an arrangement, and every change to it is one of the steps in src/teach/arrangement-edit.ts: each gives
// a new arrangement, whole and valid, or says why not. So the page holds nothing of its own about the music. It keeps
// the arrangements it has shown, for Undo and Redo; the beat it is showing; which part is chosen; and its zoom.
//
// What was done is said for a screen reader, each time. What has nothing else to show for it (a step that was refused,
// or something else that changed with it) is also shown, beside the control that was used, until the next change.
//
// The page is shown again after every change (render), and what is on it stays on it: a head, a box or a list that is
// still wanted is the same element as before, with what has changed of it changed (morphKids). So the focus stays where
// it is, a press that began before a change lands on what it was aimed at, and Tab goes on from where it was. For that
// to be safe, nothing made here remembers the piece: every control knows only which part it is for, by the part's id,
// and asks for the piece as it is when it is used (live).
//
// The piece is heard as it will be in its video: mixed whole (src/teach/arrangement.ts, mixing) and played from the
// beat on show, so nothing is struck again as one beat gives way to the next, and the lanes follow the sound beat by
// beat. That takes a slow device seconds, so it is done before Play is pressed, as soon as the piece is on show and again
// after a change (ahead.ts). What is heard of it is a choice for this sitting and not a part of the piece: every part, one
// part alone, or the others without it, while every lane goes on showing what its group plays. A change made while the
// piece plays is heard from the beat it had reached.
//
// It is a teacher's page and not a mixing desk (docs/cohesion.md): what a part sounds like is a few words to choose
// from, what is seldom changed is put away until it is asked for, and what the piece can hold grows underneath, in
// the model.
//
// Pictures before words, as in the whole app. A button is a picture and one word (pictures.ts, tile). A list or a box
// has a word or two of its name beside it, and a picture where there is one. What each does in full is its name for a
// screen reader and what is shown under the pointer, and what is seen of it is always in that name.
//
// The piece is kept in two ways (src/music/arrangement-file.ts says what a piece's file is). Save gives it to the
// device as a file of its own, which holds everything the piece is made of: it opens on another device with none of
// the boards its parts came from. And as it is changed it is kept on this device, so a page loaded again, or come back
// to another day, has the piece as it was left. Neither is the other: what is kept on the device is this device's only.
// A piece that another takes the place of (New, Open) is put away and not thrown away: it is kept there too, and Undo
// brings it back, on another day as well. Where the device will not keep them, the page says so, and asks before it is left.
//
// What a part plays is not changed here but where it was made: Edit opens that page, in this tab, with the part's music
// on it as a board, and Update there brings the part up to date (src/teach/part-open.ts). It is a step like any other. The
// file the part came from, and any other piece it is in, are as they were.
//
// The files for a class and for each of its groups are made from the piece as it stands, by Export (export-sheet.ts): that
// is fetched when it is first asked for.

import { inject as injectVercelAnalytics } from '@vercel/analytics';
import { drawParts, partHue, partsGeometryOf, partsShapeOf, topAtEntry, type PartsFrame } from '../lanes/draw';
import { BAND, beatAt, boundaryOf, cardRectOf, columnOf, partsSizeFor, type PartsFit, type PartsShape } from '../lanes/layout';
import { lanePictureUrl, loadLanePictures } from '../lanes/pictures';
import { Player, type Cue, type TakeOver } from '../exercises/player';
import { PIECE_FILE_MOST, pieceFileName, readPiece, writePiece } from '../music/arrangement-file';
import { ARRANGEMENT_LIMITS, ArrangementError, countedAs, findingsOf, hasBrokenBeats, lengthOf, levelsOf, plural, tonicOf, type Arrangement, type Hear, type Part, type WhenShorter } from '../music/arrangement';
import { keyName } from '../music/pitch';
import { SECTION_PICTURES } from '../hub/section-pictures';
import { CARD_FILES } from '../workspace/card-art';
import { PartError, boardOf, lanesOfPiece, madeIn, partAt, playFrom, playOn, type Mix, type PartLane, type Playing } from '../teach/arrangement';
import { demoArrangement } from '../teach/arrangement-demo';
import { SONG_TITLE, songArrangement } from '../teach/arrangement-song';
import { SENT_KEY, readSent } from '../teach/board-sent';
import { instrumentFor } from '../teach/instruments';
import {
    LOUDNESS, NAME_MOST, TIMES, TITLE_MOST, WHEN_WORDS, addPart, beatSaid, countInChoices, duplicatePart, endChoices, fromWords, kindWords, loudnessOf, movePart,
    placementWords, removePart, renamePart, sameLane, setBeat, setCountIn, setEnds, setEntry, setLoudness, setShown, setTempo, setTime, setTimes, setTitle, setTonic,
    setVoice, setWhenShorter, partsToAdapt, shownChoices, timeFixedBy, timesChoices, tonalProposals, tonalSaid, tonicChoices, tonicLabel, voiceChoices, type Edit, type Loudness,
} from '../teach/arrangement-edit';
import { OPEN_KEY, bringBack, cameBack, openedPart, partChanged, readOpen, writeOpen, type PartOpen } from '../teach/part-open';
import { PART_HASH, SECTION_NAMES, createOf, type Section } from '../teach/place';
import { Ahead } from './ahead';
import { cardsOfPiece, frameOf, headPictureOf } from './frame';
import { drawing, el, face, fetched, handOver, LOOK, quiet, tile, wholeName, type Kid } from './elements';
import { pictureMarkup, type Picture } from './pictures';
import { notKeptWords, Pieces, sameAs, type NotKept } from './pieces';
import { takeEnsembleTab } from '../workspace/ensemble-tab';

/** The parts this page takes in a piece. The arrangement itself takes more; past eight, a lane is too low to read across a room. */
export const PARTS_MOST = 8;

/** A lane's height on the timeline, in the page's pixels: lower on a narrow window. The ruler is sized with it. */
const LANE = { wide: 112, narrow: 96, ruler: 34 } as const;
/**
 * A beat's column on the timeline: the narrowest and the widest it is drawn, and how much a press of the zoom changes it.
 * `divided` is the narrowest for a piece with a tune whose beats have several notes in them (narrowest).
 */
const COLUMN = { least: 36, divided: 45, most: 160, step: 1.25, start: 96 } as const;
const narrow = (): boolean => window.matchMedia('(max-width: 700px)').matches;

// ---- What the page holds ----

/**
 * Its pieces: every step of each, for Undo and Redo, and what of them is kept on this device (src/ensemble/pieces.ts).
 * It gives a step for the device to keep each time the page is shown (render), so none can be made without it.
 */
const pieces = new Pieces({
    read: (name) => { try { return localStorage.getItem(name); } catch { return null; } },
    write: (name, text) => {
        try {
            if (text === null) localStorage.removeItem(name);
            else localStorage.setItem(name, text);
            return true;
        } catch { return false; }
    },
}, (arr) => notShown(arr));
const piece = (): Arrangement | null => pieces.now;
/** The beat on show: -1 before the first. */
let beat = -1;
/** The part whose inspector is open, and the part whose menu is, by id. */
let chosen: string | null = null;
let menuFor: string | null = null;
/** Whether the inspector shows all of a part's settings, or the few a rehearsal changes. It stays as it was left, from part to part. */
let more = false;
/** Whether what is set once for a piece (its count-in, its steady beat, where it ends) is on the page. It stays as it was left. */
let pieceMore = false;
/** How wide a beat's column is; and whether it is whatever fits the whole piece into the window. */
let column: number = COLUMN.start;
let fitted = true;
/**
 * What is heard when the piece plays, over what its parts say of themselves: every part (null), one part alone, or
 * every part but one. It is this sitting's and not the piece's: it is no step, and Undo does not touch it.
 */
let hear: Hear = null;
/** Whether the piece is playing; and, while it is being counted in, which count it is on. */
let playing = false;
let counting: { readonly count: number; readonly of: number } | null = null;
/** Whether it is only about to be: Play has been pressed, and its sound is not worked out yet (begin). */
let coming = false;
const player = new Player();
/** The piece's sound, worked out before it is asked for (ahead.ts): for Play, and for the files made of it. */
const ahead = new Ahead({
    // (Not every browser says when a page is idle: in one that does not, a moment is left between one turn and the next.)
    idle: (run) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1000 }); else setTimeout(run, 20); },
    soon: (run) => { setTimeout(run); },
    now: () => performance.now(),
});
/**
 * What was last given to be heard, and the tempo it was at: a change made while it plays carries on from where its
 * sound has got to (carryOn). Test builds look at it too.
 */
let lastPlayed: { readonly plan: Playing; readonly hear: Hear; readonly nth: number; readonly tempo: number; readonly countIn: number } | null = null;
const notShown = (arr: Arrangement): string | null => (arr.parts.length > PARTS_MOST ? `It has ${arr.parts.length} parts, and this page takes up to ${PARTS_MOST} in a piece. Nothing of it was opened.` : null);

/**
 * What is shown beside a control: `where` is the bar at the top ('file': the piece's file, and adding to it), the toolbar
 * ('piece'), or a part's id (its inspector). It stands until the piece is changed, a part or settings are opened or shut,
 * or something else is listened to. Playing the piece and stepping through it leave it where it is: were it to go as Play
 * or Next was pressed, whatever is under it would move, and the second of two quick presses would land on something else.
 */
interface Told { readonly where: string; readonly text: string; readonly refused: boolean }
let told: Told | null = null;
/** What was told when the page was last shown: it is brought into sight once, and not again as the page is shown again. */
let toldSeen: Told | null = null;

// ---- Making elements ----

/** Names as they are told: "a"; "a" and "b"; "a", "b" and "c". */
const listed = (names: readonly string[]): string => {
    const all = names.map((name) => `"${name}"`);
    return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
};
/** A place where something is told beside a control (`told`): empty and out of sight until it is. */
const toldAt = (place: string): HTMLParagraphElement => el('p', { class: 'ens-told', 'data-told': place, hidden: true });
/**
 * A control under its name. The name is a label for the control and not round it: a label round a list of choices
 * would be read with every choice in it. The control's id is made from its key, so it is the same each time it is made.
 * `word` is the word of the name that is shown, and `picture` what stands before it. The whole name is the control's own,
 * and under the pointer.
 */
function field(name: string, control: HTMLElement, cls = '', word = name, picture?: Picture): HTMLDivElement {
    if (control.id === '') control.id = `ens-f-${control.dataset.key ?? name.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    if (word !== name) control.setAttribute('aria-label', name);
    // How long the words are that a list has chosen: its place among a part's settings, half a line on a phone, is too
    // narrow for some, and it has more for as long as those are chosen (ensemble.css, .ens-insp-fields).
    const letters = control instanceof HTMLSelectElement ? control.selectedOptions[0]?.text.length ?? 0 : 0;
    const long = `${letters > 13 ? ' ens-longish' : ''}${letters > 17 ? ' ens-long' : ''}`;
    // Its place is known by its control's key: a control that comes or goes among the others leaves each of them the
    // element it was.
    return el('div', { class: `ens-field ${cls}${long}`.replace(/ +/g, ' ').trim(), 'data-key': control.dataset.key !== undefined ? `field:${control.dataset.key}` : false, title: word !== name && name },
        el('label', { for: control.id }, picture !== undefined && drawing(pictureMarkup(picture)), el('span', { class: 'ens-word', text: word })), control);
}
/** A control of the toolbar beside its name, which is a tile: the picture, and one word of the name. */
function setBeside(name: string, word: string, picture: Picture, control: HTMLElement, cls = ''): HTMLDivElement {
    if (control.id === '') control.id = `ens-f-${control.dataset.key}`;
    if (word !== name) control.setAttribute('aria-label', name);
    return el('div', { class: `ens-set ${cls}`.trim(), 'data-key': `field:${control.dataset.key}`, title: word !== name && name }, el('label', { class: 'ens-tile ens-named', for: control.id }, ...face(picture, el('span', { class: 'ens-word', text: word }))), control);
}

/** A list of choices, one of them chosen. `none` is what is shown, chosen and not to be chosen again, where what the piece has is not among them. */
function choiceOf<T extends string | number>(key: string, choices: readonly { readonly value: T; readonly label: string }[], has: T, none?: string): HTMLSelectElement {
    const select = el('select', { 'data-key': key });
    if (none !== undefined && !choices.some((c) => c.value === has)) select.append(el('option', { value: '', selected: true, disabled: true, text: none }));
    for (const c of choices) select.append(el('option', { value: c.value, selected: c.value === has, text: c.label }));
    return select;
}

// ---- Showing what is made, in place ----

/** What says an element is the same one as before, wherever it stands among its parent's children: its key, where it has one. */
const keyOf = (node: Node | null): string | null => (node instanceof HTMLElement ? node.dataset.key ?? null : null);

/** A box that is typed in. */
const boxOf = (target: EventTarget | null): HTMLInputElement | null => (target instanceof HTMLInputElement && (target.type === 'text' || target.type === 'number') ? target : null);
/** Whether something is open over the page (its question, or the Export sheet), so that nothing on the page itself can be used. */
const isUnder = (): boolean => document.querySelector('dialog[open]') !== null;
/** The keys that save: Ctrl and S, or Command and S. */
const savesBy = (e: KeyboardEvent): boolean => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's';
/** Whether a box holds something typed that the piece has not been given: it differs from what the piece has (kept as the box's own first value). */
const typedIn = (box: HTMLInputElement): boolean => box.value !== box.defaultValue;
/** What was typed in a box, as it is taken to the piece: from here the box holds nothing of its own, and is shown what the piece has. */
function taken(box: HTMLInputElement): string {
    const typed = box.value;
    box.defaultValue = typed;
    return typed;
}
/** A box given what the piece has; what is being typed in it is left alone. */
function setBox(box: HTMLInputElement, value: string): void {
    const typing = document.activeElement === box && typedIn(box);
    box.defaultValue = value;
    if (!typing && box.value !== value) box.value = value;
}

/** Make `have` what `want` is: its attributes, what a box or a list holds, and its children. Both are the same kind of thing (same). */
function morph(have: Node, want: Node): void {
    if (have instanceof Text && want instanceof Text) {
        if (have.data !== want.data) have.data = want.data;
        return;
    }
    if (!(have instanceof Element) || !(want instanceof Element)) return;
    const typing = have instanceof HTMLInputElement && document.activeElement === have && typedIn(have);
    for (const a of [...have.attributes]) if (!want.hasAttribute(a.name)) have.removeAttribute(a.name);
    for (const a of [...want.attributes]) if (have.getAttribute(a.name) !== a.value) have.setAttribute(a.name, a.value);
    if (have instanceof HTMLInputElement && want instanceof HTMLInputElement && !typing && have.value !== want.value) have.value = want.value;
    // Which choice the list just made has chosen is read before its choices are given away: one that the list on the
    // page has not got yet is moved into it, and the list just made no longer has it to say.
    const choice = want instanceof HTMLSelectElement ? want.selectedIndex : -1;
    morphKids(have, [...want.childNodes]);
    // A list shows the choice the piece has, whatever was chosen in it last.
    if (have instanceof HTMLSelectElement && want instanceof HTMLSelectElement && have.selectedIndex !== choice) have.selectedIndex = choice;
}

/** Whether an element on the page can go on as the one just made: the same kind of thing, with the same key (or neither with one). */
const same = (have: Node, want: Node): boolean => (have instanceof Text && want instanceof Text)
    || (have instanceof Element && want instanceof Element && have.tagName === want.tagName && keyOf(have) === keyOf(want));

/**
 * Give `parent` the children `next`, keeping each child it has that is still wanted. One with a key is kept wherever it
 * was among them (a lane's head that has moved is moved, not made again); one with none is kept if it is where it was.
 * What is kept keeps what it was listening for, and what is new brings its own.
 */
function morphKids(parent: Element, next: readonly Node[]): void {
    let at: ChildNode | null = parent.firstChild;
    for (const want of next) {
        let have: ChildNode | null = at;
        const key = keyOf(want);
        if (key !== null && keyOf(have) !== key) {
            have = null;
            for (let n = at?.nextSibling ?? null; n !== null; n = n.nextSibling) if (keyOf(n) === key) { have = n; break; }
        }
        if (have !== null && same(have, want)) {
            if (have === at) at = at.nextSibling;
            else parent.insertBefore(have, at);
            morph(have, want);
        } else {
            parent.insertBefore(want, at);
        }
    }
    while (at !== null) {
        const gone: ChildNode = at;
        at = at.nextSibling;
        gone.remove();
    }
}

/**
 * A button that has nothing to do just now is said to be off and looks it, and can still be reached and pressed: a
 * button taken off the page's Tab order while it had the focus would drop the focus. Pressed, it says why it does nothing.
 */
function setOff(button: HTMLButtonElement, off: boolean): void {
    if (off) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
}

// ---- The page's own elements, made once ----

const main = document.getElementById('ens')!;
const back = el('a', { class: 'ens-tile ens-back', href: '/', ...wholeName('Menu', 'Back to the start menu') }, ...face('menu', el('span', { class: 'ens-word', text: 'Menu' })));
const title = el('input', { type: 'text', maxlength: TITLE_MOST, autocomplete: 'off', 'aria-label': 'Name of the piece', class: 'ens-title', 'data-key': 'title' });
const undo = tile('undo', 'Undo', 'Undo', { 'data-key': 'undo' });
const redo = tile('redo', 'Redo', 'Redo');
const heading = el('h1', { tabindex: -1, text: 'Ensemble' });
/** Ensemble's own logo, the one a Create page's way here carries. */
const logo = drawing(pictureMarkup('ensemble'));
logo.classList.add('ens-logo');

const chooser = el('input', { type: 'file', accept: '.json,.seesong,application/json', multiple: true, hidden: true, 'aria-hidden': 'true', tabindex: -1 });
const addWords = 'Add a board';
const addFirst = tile('add', 'Add', addWords, { class: 'go' });
const addMore = tile('add', 'Add', addWords, { 'data-key': 'add' });
const example = tile('lanes', 'Example', 'Example: see a song for several groups', { class: 'ens-example' });
// A piece's own file: saved, opened, and put away for a new one. A piece is not a board, and is not chosen with one.
const opener = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-hidden': 'true', tabindex: -1 });
const openFirst = tile('open', 'Open', 'Open a saved piece', { class: 'ens-open-first' });
const save = tile('save', 'Save', 'Save the piece as a file', { 'data-key': 'save' });
const openPiece = tile('open', 'Open', 'Open a saved piece', { 'data-key': 'open' });
const fresh = tile('new', 'New', 'New piece: this one is put away', { 'data-key': 'new' });
const fileBox = el('div', { class: 'ens-group ens-file', role: 'group', 'aria-label': 'This piece: save, open and new' }, save, openPiece, fresh);

const start = el('section', { class: 'ens-start', 'aria-labelledby': 'ens-start-h' },
    el('h2', { id: 'ens-start-h', text: 'Start a piece' }),
    // What a board becomes here, and that a piece is not one board of each kind: several of its lanes may be of the same
    // kind. The ways to where boards are made come last, under what they are, so that they are not read as the lanes.
    el('p', { class: 'ens-start-says', text: `A board for each group, up to ${PARTS_MOST}: the same kind or different.` }),
    el('div', { class: 'ens-start-do' }, addFirst, openFirst, example),
    toldAt('start'),
    el('div', { class: 'ens-makers' },
        // The way back here from a Create page is shown and not named: it is the picture to look for there.
        el('p', { class: 'ens-makers-says' }, 'No board yet? Make one, and press ', (() => { const pic = drawing(pictureMarkup('ensemble')); pic.setAttribute('alt', 'Ensemble'); return pic; })()),
        ...(['rhythm', 'pitch', 'notation'] as const).map((s) => {
            const link = createOf(s);
            const word = `${s[0].toUpperCase()}${s.slice(1)}`;
            return el('a', { class: 'ens-tile', href: link.href, ...wholeName(word, link.says) }, ...face({ src: SECTION_PICTURES[s] }, el('span', { class: 'ens-word', text: word })));
        })),
);

// Playing the piece and the beat shown; how much of it is in view; then how it goes: its tempo, its bars and, one press
// away, what is set once for it: its count-in, its steady beat and where it ends.
const play = tile('play', 'Play', 'Play', { class: 'ens-play go', 'data-key': 'play' });
// "Rewind", as the app's own videos have it, and not "Start": it is not the button that starts the piece.
const first = tile('rewind', 'Rewind', 'Rewind to the start: before the first beat');
const earlier = tile('back', 'Back', 'Back a beat');
const later = tile('next', 'Next', 'Next beat');
/** The files that can be made of the piece. */
const exporting = tile('export', 'Export', 'Export: videos and PDFs to save', { 'aria-haspopup': 'dialog', 'data-key': 'export' });
const where = el('p', { class: 'ens-beat', id: 'ens-beat' });
const tempo = el('input', { type: 'number', min: ARRANGEMENT_LIMITS.tempo.min, max: ARRANGEMENT_LIMITS.tempo.max, step: 1, inputmode: 'numeric', 'data-key': 'tempo' });
const metre = el('div', { class: 'ens-metre' });
const countIn = el('select', { 'data-key': 'count-in' });
const steady = el('select', { 'data-key': 'steady' }, el('option', { value: 'on', text: 'On' }), el('option', { value: 'off', text: 'Off' }));
const ending = el('select', { 'data-key': 'ends' });
/** Opens and puts away what is set once for a piece. Its name says what is in it, as a part's own Settings does. */
const pieceSet = tile('settings', 'Settings', 'Settings: count-in, steady beat, ending', { class: 'ens-piece-more', 'aria-expanded': 'false', 'aria-controls': 'ens-piece-settings', 'data-key': 'piece-more' });
const pieceSettings = el('div', { class: 'ens-piece-settings', id: 'ens-piece-settings', role: 'group', 'aria-label': 'Set once for the piece', hidden: true },
    field('Count-in', countIn, 'ens-count-in', 'Count-in', 'countIn'),
    field('Steady beat', steady, 'ens-steady', 'Steady beat', 'steady'),
    field('The piece ends', ending, 'ens-ends', 'Ends', 'ends'),
);
/** What is being heard, where that is not every part, with the way back to every part. */
const hearAll = tile('everyone', 'All', 'All: hear all the parts', { 'data-key': 'hear-all' });
const hearingSays = el('span', { class: 'ens-hearing-what' });
const hearing = el('p', { class: 'ens-hearing', hidden: true }, hearingSays, hearAll);
const smaller = tile('smaller', 'Smaller', 'Smaller: more of the piece in the window');
const fit = tile('fit', 'Fit', 'Fit the whole piece in the window');
const larger = tile('larger', 'Larger', 'Larger: less of the piece in the window');

// The timeline: a head for each lane at the left, and the lanes themselves, which scroll under them.
const heads = el('div', { class: 'ens-heads' });
const canvas = el('canvas', { class: 'ens-canvas', role: 'img', 'aria-label': 'The piece: every part, beat by beat', 'aria-describedby': 'ens-now' });
/** A ring round the lane of the part chosen: what is being changed, which is not what is sounding (the playhead). */
const ring = el('div', { class: 'ens-lane-ring', hidden: true });
/**
 * The handle on the chosen part's lane, where the part comes in: slid along the lane, or moved with the arrow keys, it
 * brings the part in earlier or later, a beat at a time (a bar at a time for a part written in bars).
 */
const handleSays = el('span', { class: 'ens-handle-says', 'aria-hidden': 'true' });
const handleGrip = el('span', { class: 'ens-handle-grip', 'aria-hidden': 'true' });
const handle = el('div', { class: 'ens-handle', role: 'slider', tabindex: 0, hidden: true, 'data-key': 'handle' }, handleGrip, handleSays);
/** Half as wide as what a finger may press of it, of which the grip is the middle. */
const HANDLE_HALF = 22;
/** Where the handle is on the page now: the beat it is on, and how far along the lanes its grip is. */
let handleAt = { beat: 0, x: 0 };
const sizer = el('div', { class: 'ens-sizer' }, canvas, ring, handle);
const scroller = el('div', { class: 'ens-scroll', tabindex: 0, role: 'group', 'aria-label': 'The beats of the piece. Scroll to see more of it.' }, sizer);
/** What each part does on the beat on show: it describes the drawing. (With a name of its own it would be read as its name.) */
const now = el('ul', { class: 'ens-visually-hidden', id: 'ens-now' });
const notes = el('ul', { class: 'ens-notes', 'aria-label': 'About this piece' });
const inspector = el('section', { class: 'ens-inspector', id: 'ens-inspector', 'aria-label': 'The part chosen', hidden: true });
/** What was just done, for a screen reader: out of sight, since what a press can be seen to do needs no words on the page. */
const said = el('p', { class: 'ens-visually-hidden', id: 'ens-said', role: 'status', 'aria-live': 'polite' });

// The toolbar's second line: over the lanes on a wide window, where it stays in reach while the lanes are scrolled
// under it. On a narrow one the lanes come first and it goes under them, so the lanes are not pushed down the window:
// it is moved in the page too (arrange), so the page is read and tabbed through in the order it is seen. Its groups are
// in one order on every window, by what they do. What is set once for the piece opens as a line of its own straight after
// its button, which is the last of them: what a press opens is the next thing seen and the next thing tabbed to.
const zoomBox = el('div', { class: 'ens-group ens-zoom', role: 'group', 'aria-label': 'How much of the piece is in view' }, smaller, fit, larger);
const settingsBox = el('div', { class: 'ens-group ens-settings', role: 'group', 'aria-label': 'How the piece goes' }, setBeside('Tempo', 'Tempo', 'tempo', tempo, 'ens-tempo'), metre, pieceSet);
const controls = el('div', { class: 'ens-controls' },
    el('div', { class: 'ens-group ens-transport', role: 'group', 'aria-label': 'Playing the piece, the beat shown, and exporting it' }, play, first, earlier, later, exporting, where, hearing),
    zoomBox, settingsBox, pieceSettings,
);
const toldPiece = toldAt('piece');
const timeline = el('div', { class: 'ens-timeline' }, heads, scroller);
const work = el('div', { class: 'ens-work' }, controls, toldPiece, timeline, now, notes, inspector);

/** Whether the lanes are before the toolbar's second line in the page, as they are on a narrow window. */
let lanesFirst = false;
/** Put the lanes and the toolbar's second line in the page in the order the window shows them. What has the focus keeps it. */
function arrange(): void {
    if (narrow() === lanesFirst) return;
    lanesFirst = !lanesFirst;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (lanesFirst) work.prepend(timeline, now);
    else work.prepend(controls, toldPiece);
    if (active !== null && main.contains(active) && document.activeElement !== active) active.focus();
}

const askSays = el('p');
const ask = el('dialog', { class: 'ens-ask', 'aria-labelledby': 'ens-ask-h' },
    el('form', { method: 'dialog' },
        el('h2', { id: 'ens-ask-h', text: 'Leave this piece?' }),
        askSays,
        el('div', { class: 'actions' },
            el('button', { value: 'stay', class: 'primary', text: 'Stay here' }),
            el('button', { value: 'leave', text: 'Leave' }),
        ),
    ),
);

// In the order every page's bar has them: Undo and Redo, then the file; and last, on its own, what makes the piece longer.
const tools = el('div', { class: 'ens-tools' }, el('div', { class: 'ens-group ens-undo', role: 'group', 'aria-label': 'Undo and redo' }, undo, redo), fileBox, el('div', { class: 'ens-group' }, addMore));
const bar = el('div', { class: 'ens-bar' }, back, logo, heading, title, tools);
// What is told of the piece's file (saved, opened), and of what is added to it, is told under the bar its buttons are in,
// on any window: what is told of the piece itself is beside the lanes, which on a narrow window is far below them.
const toldFile = toldAt('file');
main.append(bar, toldFile, start, work, said, chooser, opener, ask);

// ---- The timeline ----

/** What the timeline last drew, for finding a beat or a lane in it. */
let drawn: { readonly frame: PartsFrame; readonly width: number; readonly height: number } | null = null;

/** How the lanes are fitted into the timeline: the whole piece on one line, lanes of the page's height, their names beside them, a ruler over them. */
function fitOf(arr: Arrangement): PartsFit & { readonly band: number } {
    const band = narrow() ? LANE.narrow : LANE.wide;
    return { beats: lengthOf(arr), band, heads: false, ruler: Math.round((LANE.ruler * band) / BAND) };
}

/** The narrowest a beat's column is drawn for a piece: a beat of four semiquavers takes more room than a card, for its notes to be told apart. */
const narrowest = (arr: Arrangement | null): number => (arr?.parts.some(hasBrokenBeats) ? COLUMN.divided : COLUMN.least);

/** The column at which the whole piece is as wide as the window, within what a column may be: no narrower than `least`. */
function fittedColumn(shape: PartsShape, lanes: PartsFit & { readonly band: number }, beats: number, least: number): number {
    const room = scroller.clientWidth;
    if (room <= 0) return COLUMN.start;
    // The frame's width is what it has beside its columns, and a column for each beat.
    const beside = partsSizeFor(shape, lanes, COLUMN.most).width - beats * COLUMN.most;
    return Math.max(least, Math.min(COLUMN.most, (room - beside) / beats));
}

/** Draw the timeline: as much of it as is in the window, at the place it is scrolled to. */
function paint(): void {
    const arr = piece();
    const ctx = canvas.getContext('2d');
    if (!arr || !ctx) return;
    const lanes = fitOf(arr);
    const frame = frameOf(arr, beat, LOOK, lanes);
    const shape = partsShapeOf(frame);
    // At the size it was set to, unless the piece needs more to be read by: with a press of Smaller, or a part brought back.
    column = fitted ? fittedColumn(shape, lanes, lengthOf(arr), narrowest(arr)) : Math.max(column, narrowest(arr));
    const size = partsSizeFor(shape, lanes, column);
    // To the nearest pixel, not the next one up: a drawing fitted to the window is worked out to be as wide as the lanes'
    // room, give or take the last digit, and a pixel more would give the lanes a pixel to scroll.
    const width = Math.round(size.width), height = Math.round(size.height);
    sizer.style.width = `${width}px`;
    sizer.style.height = `${height}px`;
    // The canvas is the window's width and stays in it; what it shows moves under it as the lanes are scrolled.
    const seen = Math.max(1, Math.min(width, scroller.clientWidth || width));
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${seen}px`;
    canvas.style.height = `${height}px`;
    const pw = Math.round(seen * dpr), ph = Math.round(height * dpr);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    ctx.setTransform(dpr, 0, 0, dpr, -scroller.scrollLeft * dpr, 0);
    drawParts(ctx, width, height, { ...frame, sight: scroller.scrollLeft });
    drawn = { frame, width, height };
    // The ring round the chosen part's lane, the whole length of it.
    const lane = arr.parts.findIndex((p) => p.id === chosen);
    ring.hidden = lane < 0;
    if (lane >= 0) {
        const rect = partsGeometryOf(width, height, frame).areas[lane].rect;
        ring.style.top = `${rect.y}px`;
        ring.style.height = `${rect.height}px`;
    }
    placeHandle(arr);
}

/**
 * The chosen part's handle while it is being slid: the beat it was on as it was taken hold of, the beat the part would
 * come in on if it were let go here, and how far from the grip it was taken hold of, so that it goes as far as the pointer
 * does and a hand that shakes moves nothing.
 */
let sliding: { readonly id: string; readonly from: number; at: number; readonly pointer: number; readonly off: number } | null = null;
/** Whether it is by a pointer that the handle was last taken hold of, and not moved with the keyboard since, or left. */
let held = false;

/** Put the handle where the chosen part comes in (while it is slid, where it would), and say where that is. */
function placeHandle(arr: Arrangement): void {
    const index = arr.parts.findIndex((p) => p.id === chosen);
    const part = arr.parts[index];
    handle.hidden = !part || !drawn;
    if (!part || !drawn) return;
    const g = partsGeometryOf(drawn.width, drawn.height, drawn.frame);
    const area = g.areas[index];
    const slid = sliding !== null && sliding.id === part.id;
    const at = slid ? sliding!.at : part.entry.at;
    // The grip is on the beat's own edge. At the lanes' left, where half of what a finger presses would be outside them
    // and out of its reach, the whole of that is inside, with the grip at its side.
    const x = boundaryOf(g, area, at), middle = Math.max(HANDLE_HALF, x);
    handleAt = { beat: at, x };
    handle.style.left = `${middle}px`;
    handleGrip.style.translate = `${x - middle}px`;
    handle.style.top = `${area.rect.y}px`;
    handle.style.height = `${area.rect.height}px`;
    // A rhythm on a line has its first sound close to the beat's edge, and what plays it written at the foot of its lane;
    // and as close is the first of a beat of several notes on the stave. The grip ends 3 px over what the part begins with,
    // clear of all of it. What a finger presses is as tall as the lane still.
    const top = topAtEntry(g, drawn.frame, index);
    handleGrip.style.marginBottom = top === null ? '' : `${area.rect.y + area.rect.height - top + 3}px`;
    handle.setAttribute('aria-label', `When "${part.name}" comes in`);
    handle.setAttribute('aria-valuemin', '1');
    handle.setAttribute('aria-valuemax', String(lengthOf(arr)));
    handle.setAttribute('aria-valuenow', String(at + 1));
    handle.setAttribute('aria-valuetext', beatSaid(arr, at));
    // Where it would come in stands at the handle's right, or at its left where the lanes' window ends before it does. Where
    // there is not the room at either, as on a small phone or in larger text, it is moved along by what would be cut off.
    handleSays.textContent = slid ? beatSaid(arr, at) : '';
    const right = scroller.scrollLeft + scroller.clientWidth - middle, left = middle - scroller.scrollLeft;
    const needs = handleSays.offsetWidth + 15, onLeft = left > right && needs > right;
    handle.classList.toggle('says-left', onLeft);
    handleSays.style.translate = `${onLeft ? Math.max(0, needs - left) : Math.min(0, right - needs)}px`;
}

/** A part comes in on a beat: said as a teacher counts it. Where it is told is the part's inspector. */
function enter(arr: Arrangement, part: Part, at: number, focus?: string): void {
    apply(part.id, setEntry(arr, part.id, at), (a) => {
        const now_ = a.parts.find((p) => p.id === part.id)?.entry.at ?? at;
        return now_ === 0 ? `"${part.name}" comes in on the first beat.` : `"${part.name}" comes in on ${beatSaid(a, now_)}.`;
    }, focus);
}

/** How far along the lanes a pointer is, from their start and not from their window's. */
const alongLanes = (e: PointerEvent): number => e.clientX - canvas.getBoundingClientRect().left + scroller.scrollLeft;
/** The beats a part may be slid to: every beat, or the first of every bar for a part written in bars. */
const slideStep = (arr: Arrangement, part: Part): number => (part.music.bars && arr.time !== null ? arr.time : 1);

// The handle is slid with a pointer, a beat at a time (it stops on the beats' edges and nowhere between); let go, the
// part comes in there, as one step. Nothing changes while it is being slid, and a slide that is cancelled changes nothing.
// It is a press as any other is (pressing): what was typed before it is taken as the handle is given the focus, and is
// shown once it is let go of. The slide is from where the handle is seen to be.
handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    pressing = held = true;
    // (Where it is pressed it is in sight: the page is not to be scrolled under the finger for the rest of it.)
    handle.focus({ preventScroll: true });
    const arr = piece();
    if (!arr || chosen === null || !drawn) return;
    handle.setPointerCapture(e.pointerId);
    sliding = { id: chosen, from: handleAt.beat, at: handleAt.beat, pointer: e.pointerId, off: alongLanes(e) - handleAt.x };
    handle.classList.add('sliding');
    placeHandle(arr);
});
handle.addEventListener('blur', () => { held = false; });
handle.addEventListener('pointermove', (e) => {
    const arr = piece();
    if (!arr || !sliding || !drawn) return;
    const index = arr.parts.findIndex((p) => p.id === sliding!.id);
    if (index < 0) return;
    const g = partsGeometryOf(drawn.width, drawn.height, drawn.frame);
    const area = g.areas[index];
    const x = alongLanes(e) - sliding.off;
    // The nearest edge it may stop on, from the piece's first beat to its end.
    let best = 0, near = Infinity;
    for (let b = 0; b <= lengthOf(arr); b += slideStep(arr, arr.parts[index])) {
        const d = Math.abs(boundaryOf(g, area, b) - x);
        if (d < near) { near = d; best = b; }
    }
    sliding.at = best;
    placeHandle(arr);
});
function letGo(e: PointerEvent, keep: boolean): void {
    const arr = piece();
    const was = sliding;
    sliding = null;
    // The click of a finger comes later than its letting go, when the handle may be elsewhere: it is not one on the lane.
    lastPress = { on: handle, x: e.clientX, y: e.clientY, at: e.timeStamp };
    handle.classList.remove('sliding');
    if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    if (!arr || !was) return;
    const part = arr.parts.find((p) => p.id === was.id);
    if (keep && part && was.at !== was.from) enter(arr, part, was.at, 'handle');
    else placeHandle(arr);
}
// (Nothing here is done by a click, so what has waited for the press need not wait for a finger's.)
handle.addEventListener('pointerup', (e) => { pressOver(); letGo(e, true); });
handle.addEventListener('pointercancel', (e) => letGo(e, false));
/** Give a slide up where it is, with the button or the finger still down: the part stays where it was, and letting go moves nothing. */
function giveUpSlide(): boolean {
    const arr = piece();
    const was = sliding;
    if (!was) return false;
    sliding = null;
    handle.classList.remove('sliding');
    if (handle.hasPointerCapture(was.pointer)) handle.releasePointerCapture(was.pointer);
    if (arr) placeHandle(arr);
    say('The part is left where it was.');
    return true;
}
// With the keyboard: an arrow moves it a beat (a bar, for a part written in bars), and Home brings the part in at the start.
handle.addEventListener('keydown', (e) => {
    const arr = piece();
    const part = arr?.parts.find((p) => p.id === chosen);
    if (!arr || !part || e.altKey || e.ctrlKey || e.metaKey) return;
    const by = slideStep(arr, part);
    const to = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? part.entry.at - by : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? part.entry.at + by : e.key === 'Home' ? 0 : null;
    if (to === null) return;
    e.preventDefault();
    held = false;
    if (to < 0) { say(`"${part.name}" comes in on the first beat already.`); return; }
    enter(arr, part, to, 'handle');
    keepInView();
});

/** Scroll the lanes, where they need it, so that what is `width` wide from `x` is in the window, with room beside it. */
function scrollLanesTo(x: number, width: number): void {
    const left = scroller.scrollLeft, room = scroller.clientWidth;
    if (x < left + 8) scroller.scrollLeft = Math.max(0, x - 48);
    else if (x + width > left + room - 8) scroller.scrollLeft = x + width - room + 48;
}

/**
 * Scroll the lanes so the beat on show is in the window; before the first beat, to where the piece starts. While a part
 * is being moved by its handle it is the handle that stays in sight: the lanes keep still under a finger that holds it,
 * go with it where the keyboard moves it, and catch up with the beat once it is let go of or left. (The browser may take
 * a handle that a pointer has hold of for one that the keyboard is on, where a key was the last thing used before.)
 */
function keepInView(): void {
    if (!drawn || sliding) return;
    if (!held && handle.matches(':focus-visible')) { scrollLanesTo(handle.offsetLeft, handle.offsetWidth); return; }
    if (beat < 0) { scroller.scrollLeft = 0; return; }
    const g = partsGeometryOf(drawn.width, drawn.height, drawn.frame);
    if (g.areas.length === 0) return;
    const c = columnOf(g, g.areas[0], beat);
    scrollLanesTo(c.x, c.width);
}

/** How high the lanes were when their heads were last made: the heads are as high as their lanes. */
let bandShown = 0;
let painting = false;
/** Draw again soon: once for however many scrolls and changes of size come before the next frame. */
function paintSoon(): void {
    if (painting) return;
    painting = true;
    requestAnimationFrame(() => {
        painting = false;
        // A window that has gone from narrow to wide, or back, has lanes of another height and its page in another order:
        // it is shown again whole, or each head would stand beside the wrong lane until the next thing was done.
        const arr = piece();
        if (narrow() !== lanesFirst || (arr && fitOf(arr).band !== bandShown)) render();
        else paint();
    });
}
scroller.addEventListener('scroll', paintSoon);
new ResizeObserver(paintSoon).observe(scroller);
// A window turned on its side, or made wider or narrower, is laid out anew: the part being changed is brought into sight
// again, as it was when it was opened. (A phone's address bar, as it comes and goes, changes the height alone.)
let widthShown = window.innerWidth;
window.addEventListener('resize', () => {
    if (window.innerWidth === widthShown) return;
    widthShown = window.innerWidth;
    requestAnimationFrame(() => { render(); chosenInSight(); });
});
/** The window is higher or lower than it was, or the text larger: the toolbar may have the room to stay now, or have it no more. */
function shareAgain(): void {
    const stayed = staysOver(controls);
    shareWindow();
    if (staysOver(controls) !== stayed) chosenInSight();
}
window.addEventListener('resize', shareAgain);
new ResizeObserver(shareAgain).observe(controls);

/** The pictures of the piece on show, loading or loaded: the lanes are drawn again once they are in. */
let pictures: Promise<void> = Promise.resolve();
function loadPictures(arr: Arrangement): void {
    pictures = loadLanePictures(cardsOfPiece(arr, fitOf(arr))).then(() => { if (piece() !== arr) return; if (pressing) waits ??= { focus: undefined }; else paint(); });
}

// A press on a lane chooses its part; a press on the ruler shows that beat.
canvas.addEventListener('click', (e) => {
    const arr = piece();
    if (!arr || !drawn) return;
    const box = canvas.getBoundingClientRect();
    const x = e.clientX - box.left + scroller.scrollLeft, y = e.clientY - box.top;
    const g = partsGeometryOf(drawn.width, drawn.height, drawn.frame);
    if (g.areas.length === 0) return;
    if (y < g.ruler) { show(beatAt(g, g.areas[0], x)); return; }
    const lane = g.areas.findIndex((a) => y >= a.rect.y && y < a.rect.y + a.rect.height);
    if (lane >= 0 && !secondPress(e)) choose(arr.parts[lane].id, `pick:${arr.parts[lane].id}`);
});

// ---- The lanes' heads, and a part's menu ----

/** The piece on show and the part of it with this id, with its lane's number: asked for when a control is used, never kept. */
function live(id: string): { readonly arr: Arrangement; readonly part: Part; readonly index: number } | null {
    const arr = piece();
    const index = arr ? arr.parts.findIndex((p) => p.id === id) : -1;
    return arr && index >= 0 ? { arr, part: arr.parts[index], index } : null;
}

/** Choose a part, opening its inspector; chosen already, it is let go and the inspector is put away. */
function choose(id: string | null, focus?: string): void {
    const arr = piece();
    chosen = id !== null && chosen !== id ? id : null;
    menuFor = null;
    tell(null);
    const part = arr?.parts.find((p) => p.id === chosen);
    say(part ? `The settings of "${part.name}" are open.` : 'The settings are put away.');
    render(focus);
    chosenInSight();
    toldInSight();
}

/**
 * The chosen part brought into sight, when it is chosen and whenever its settings or the piece's grow over where it was:
 * its lane, clear of its settings (the room they take is the head's scroll margin); or, in a window too low for both, where
 * the settings come after the lanes and do not stay over them (ensemble.css), the settings.
 */
function chosenInSight(): void {
    if (chosen === null) return;
    const shown = staysOver(inspector) ? heads.querySelector<HTMLElement>(`[data-part="${CSS.escape(chosen)}"]`) : inspector;
    shown?.scrollIntoView({ block: 'nearest' });
}

/** The last press on something that can be pressed, or on nothing (`on` null) where it put a menu away: what it was on, where, and when. */
let lastPress: { readonly on: Element | null; readonly x: number; readonly y: number; readonly at: number } | null = null;
/**
 * How soon after a tap, and how near to a press, another is the second of a double one: in thousandths of a second, and in
 * pixels. (A finger that comes down between two buttons is given to one of them, and its press is said to be on that: up
 * to 31 pixels from the first, where the finger was 23 away.)
 */
const DOUBLE = { within: 400, near: 32 };
/**
 * Whether a press is one of a pair with the last. The browser counts a mouse's presses, at the speed the person has set
 * for a double one. Whether it counts a finger's taps, and how near they must be, is its own affair, so for those when
 * they fall is asked as well.
 */
const pairsWithLast = (e: MouseEvent): boolean => lastPress !== null && Math.hypot(e.clientX - lastPress.x, e.clientY - lastPress.y) <= DOUBLE.near
    && (e.detail > 1 || (!byMouse && e.timeStamp - lastPress.at <= DOUBLE.within));
/**
 * What a press opens may move what is under it. The second press of a double press was meant for what the first was on,
 * and is not one on what has come there since: a double tap on "More" would move the part up a lane.
 */
const meantForTheLast = (e: MouseEvent, on: Element | null): boolean => pairsWithLast(e) && on !== lastPress!.on;
/** Whether the press being done now is a finger's quick second on one thing. */
let again = false;
/**
 * Whether a press is the second of a double press on one thing. What opens with one press and shuts with the next is left
 * open by it: a teacher who presses twice, as a file is opened, has asked for it once.
 */
const secondPress = (e: MouseEvent): boolean => e.detail > 1 || again;
/** What a press is on that does something once it is let go: the words beside a list or a box press that. */
const pressedOn = (e: MouseEvent): Element | null => (e.target instanceof Element ? e.target.closest('button, a, canvas, label') : null);
document.addEventListener('click', (e) => {
    again = false;
    // The page's own press, on a link to a file or on the chooser of files, is no hand's.
    if (!e.isTrusted) return;
    // By the keyboard, or by a program that presses for a teacher, it is on what has the focus, wherever that is.
    const on = e.detail > 0 ? pressedOn(e) : null;
    // (On nothing too: that press would put away the menu the first has opened.)
    if (e.detail > 0 && meantForTheLast(e, on)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        // It was meant for what the first was on, and so would a third be.
        lastPress = { ...lastPress!, at: e.timeStamp };
        return;
    }
    again = on !== null && pairsWithLast(e);
    lastPress = on === null && menuFor === null ? null : { on, x: e.clientX, y: e.clientY, at: e.timeStamp };
}, true);
// A list opens as the press goes down, and a box takes the focus then, which on a phone brings the keyboard up.
document.addEventListener('mousedown', (e) => { if (meantForTheLast(e, pressedOn(e))) e.preventDefault(); }, true);

/** The picture on a lane's head: the one a video has at its left (frame.ts). */
function iconOf(lane: PartLane): HTMLElement {
    const of = headPictureOf(lane);
    if (of === null) return el('span', { class: 'ens-head-icon' });
    return 'card' in of ? el('img', { class: 'ens-head-icon card', src: CARD_FILES[of.card].url, alt: '' }) : el('img', { class: 'ens-head-icon', src: lanePictureUrl(of.section), alt: '' });
}

/**
 * A lane's head: a picture of how its part is shown, and its name. A press opens the part's settings, or puts them away.
 * Under the name, in pictures, is what its lane may not have in sight: that the part repeats, and that it is not heard
 * as the piece plays now (it is silent, or another is being heard alone), when its lane goes on showing what its group
 * plays. A reader has both in the head's own name, and what plays a rhythm on a line, which is written under the line.
 */
function headOf(part: Part, index: number, lane: PartLane, band: number, heard: boolean): HTMLDivElement {
    const id = part.id;
    const isChosen = chosen === id;
    const repeats = part.entry.whenShorter === 'ostinato';
    const played = part.shown.as === 'line' ? instrumentFor(part.sound.voice)?.name : undefined;
    // Its name says what it is and what it opens, and stays the same; whether its settings are open is its state.
    const pick = el('button', {
        type: 'button', class: 'ens-head-pick', 'aria-expanded': isChosen ? 'true' : 'false', 'aria-controls': inspector.id, 'data-key': `pick:${id}`,
        'aria-label': `${part.name}: ${kindWords(part)}.${played ? ` Sound: ${played}.` : ''}${repeats ? ' Repeats.' : ''}${heard ? '' : ' Not heard now.'} Settings`, 'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown',
    }, iconOf(lane), el('span', { class: 'ens-head-words' }, el('span', { class: 'ens-head-name', text: part.name }), (repeats || !heard) && el('span', { class: 'ens-head-state' },
        repeats && el('span', { class: 'ens-head-repeats', title: 'Repeats' }, drawing(pictureMarkup('repeat'))),
        !heard && el('span', { class: 'ens-head-tag', title: 'Not heard' }, drawing(pictureMarkup('notHeard')), quiet('Not heard')))));
    // Opened with the keyboard, the settings take the focus, at their first control: they are at the foot of the page,
    // every other lane's head away by Tab. Escape there brings the focus back to this head. A press of the mouse or a
    // finger leaves the focus on the head: on a phone, a box given the focus would bring the keyboard up over the lanes.
    pick.addEventListener('click', (e) => { if (!secondPress(e)) choose(id, e.detail === 0 && chosen !== id ? `edit:${id}` : `pick:${id}`); });
    // With the keyboard, a lane is moved from its head: Alt and an arrow up or down (and from its menu, in its settings).
    pick.addEventListener('keydown', (e) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        move(id, e.key === 'ArrowUp' ? -1 : 1, `pick:${id}`);
    });
    const head = el('div', { class: `ens-head${isChosen ? ' chosen' : ''}`, 'data-part': id, 'data-key': `head:${id}` }, pick);
    head.style.height = `${band}px`;
    head.style.setProperty('--lane', partHue(index));
    return head;
}

/** Put an open menu away where it stands, with nothing else made again: the focus and a press under way are left alone. */
function dropMenu(): void {
    menuFor = null;
    inspector.querySelector('.ens-menu')?.remove();
    inspector.querySelector('.ens-menu-button')?.setAttribute('aria-expanded', 'false');
}

/**
 * A part's menu, in its inspector: its place among the lanes, a second copy of it, and taking it out. The button opens
 * a row of tiles; the arrows go from one to the next, along the row as it is seen, and up and down as in any menu;
 * Escape, Tab out of it, or a press elsewhere puts it away.
 */
function menuOf(part: Part, index: number, count: number): HTMLDivElement {
    const id = part.id;
    const isOpen = menuFor === id;
    const button = tile('more', 'More', 'More: move, copy or remove', { class: 'ens-menu-button', 'aria-haspopup': 'menu', 'aria-expanded': isOpen ? 'true' : 'false', 'data-key': `menu:${id}` });
    button.addEventListener('click', (e) => {
        const here = live(id);
        if (!here || secondPress(e)) return;
        // Whether it is open is asked when it is pressed: a press elsewhere may have put it away since it was made.
        if (menuFor === id) { menuFor = null; render(`menu:${id}`); return; }
        menuFor = id;
        // The focus goes to the first choice that can be made: in a piece of one part that is not a move.
        const most = here.arr.parts.length;
        render(`item:${id}:${here.index > 0 ? 'up' : here.index < most - 1 ? 'down' : most < PARTS_MOST ? 'copy' : 'remove'}`);
    });
    const item = (key: 'up' | 'down' | 'copy' | 'remove', words: string, word: string, off: boolean, act: () => void): HTMLButtonElement => {
        const b = tile(key, word, words, { role: 'menuitem', class: 'ens-menu-item', disabled: off, 'data-key': `item:${id}:${key}` });
        b.addEventListener('click', act);
        return b;
    };
    const list = isOpen && el('div', { class: 'ens-menu', role: 'menu', 'aria-orientation': 'horizontal', 'aria-label': `For ${part.name}`, 'data-key': `list:${id}` },
        item('up', 'Move up', 'Up', index === 0, () => move(id, -1, `menu:${id}`)),
        item('down', 'Move down', 'Down', index === count - 1, () => move(id, 1, `menu:${id}`)),
        item('copy', 'Make a copy', 'Copy', count >= PARTS_MOST, () => {
            const here = live(id);
            if (!here) return;
            menuFor = null;
            apply(id, duplicatePart(here.arr, id), (a) => `"${here.part.name}" is copied as "${a.parts[here.index + 1].name}", in the lane under it.`, `menu:${id}`);
        }),
        item('remove', 'Remove', 'Remove', false, () => {
            const here = live(id);
            if (!here) return;
            menuFor = null;
            const without = removePart(here.arr, id);
            if (without === null) { chosen = null; commit(null, `"${here.part.name}" is taken out. The piece has no parts now.`, null); return; }
            // Refused: why is told in its settings, which stay open. They are put away only once the part has gone.
            if (without.ok === false) { apply(id, without, () => '', `menu:${id}`); return; }
            chosen = null;
            apply('file', without, () => `"${here.part.name}" is taken out. Its board is as it was.`, 'add');
        }),
    );
    const wrap = el('div', { class: 'ens-menu-at', 'data-key': `menu-at:${id}` }, button, list);
    wrap.addEventListener('keydown', (e) => {
        const on = e.key === 'ArrowRight' || e.key === 'ArrowDown';
        if (menuFor !== id || (!on && e.key !== 'ArrowLeft' && e.key !== 'ArrowUp')) return;
        e.preventDefault();
        const items = [...wrap.querySelectorAll<HTMLButtonElement>('.ens-menu button:not(:disabled)')];
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        const to = i < 0 ? (on ? 0 : items.length - 1) : (i + (on ? 1 : items.length - 1)) % items.length;
        items[to]?.focus();
    });
    // The focus taken out of it (Tab, or Shift and Tab) puts it away, as leaving a menu does. (Taken by a press: below.)
    wrap.addEventListener('focusout', (e) => {
        if (!pressing && menuFor === id && e.relatedTarget instanceof Node && !wrap.contains(e.relatedTarget)) dropMenu();
    });
    return wrap;
}

/** Move a part a lane up or down: its place among the lanes and nothing else of it. */
function move(id: string, by: -1 | 1, focus: string): void {
    const here = live(id);
    if (!here) return;
    menuFor = null;
    const to = here.index + by, most = here.arr.parts.length;
    if (to < 0 || to >= most) { say(`"${here.part.name}" is ${by < 0 ? 'the top' : 'the bottom'} lane already.`); render(focus); return; }
    commit(movePart(here.arr, id, by), `"${here.part.name}" is lane ${to + 1} of ${most}.`, null, focus);
}

// A press anywhere else puts an open menu away, where it stands (dropMenu): what is being pressed is not touched, so the
// press does what it was for as well. On a wide window the list hangs over the lanes, and goes as the press goes down. On
// a narrow one it is laid in the sheet, which is lower without it: gone as the finger goes down, it left something else
// under the finger as it came up. There it goes once the press has done what it was for.
for (const on of ['pointerdown', 'click'] as const) {
    document.addEventListener(on, (e) => {
        if (menuFor === null || (on === 'pointerdown' && lanesFirst) || (e.target instanceof Element && e.target.closest('.ens-menu-at'))) return;
        dropMenu();
    });
}

// ---- The inspector ----

/** What is being heard, where that is not every part: the part heard alone, or the one left out, and the words round its name. */
function hearingOf(arr: Arrangement): { readonly name: string; readonly alone: boolean; readonly before: string; readonly after: string } | null {
    if (hear === null) return null;
    const name = arr.parts.find((p) => p.id === ('only' in hear! ? hear!.only : hear!.without))?.name;
    if (name === undefined) return null;
    return 'only' in hear ? { name, alone: true, before: 'Hearing "', after: '" alone.' } : { name, alone: false, before: 'Hearing the others, without "', after: '".' };
}
/** The same in a sentence: null where it is every part. */
function hearingWords(arr: Arrangement): string | null {
    const heard = hearingOf(arr);
    return heard && `${heard.before}${heard.name}${heard.after}`;
}

/** What is heard with no part listened to alone or left out: every part but those that are silent in the piece, which are named. */
function allWords(arr: Arrangement): string {
    const silent = arr.parts.filter((p) => loudnessOf(p) === 'silent').map((p) => `"${p.name}"`);
    return `Hearing all the parts${silent.length === 0 ? '' : ` but ${silent.join(' and ')}, which ${silent.length === 1 ? 'is' : 'are'} silent`}.`;
}

/** Choose what is heard when the piece plays. It is no step: the piece is as it was, and it goes on playing, from the beat it had reached. */
function listen(to: Hear, focus?: string): void {
    const arr = piece();
    if (!arr) return;
    hear = to;
    tell(null);
    say(hearingWords(arr) ?? allWords(arr));
    render(focus);
    carryOn();
}

/** Whether it has been told that opening a part loses what the piece could not take of another. */
let leftTold = false;

/**
 * Open a part on the page it was made on, in this tab, with its music there as a board. The piece is as it was until
 * Update is pressed on that page, which comes back here. Where it cannot be opened, why is told and nothing is left.
 * `focus` is what was pressed.
 */
function openPart(id: string, focus: string): void {
    const here = live(id);
    if (!here) return;
    const { name } = here.part;
    const no = (why: string): void => apply(id, { ok: false, why }, () => '', focus);
    const made = boardOf(here.part);
    if (made.ok === false) { no(made.why); return; }
    // A board on its way into the piece would go with the page.
    if (readings.length > 0) { no('A board is still being read. Press Edit again in a moment.'); return; }
    // The piece is what the part comes back to, so it has to be the one on show here then. Another tab may have put another
    // in its place. What there is to tell of that is told before the page is left: pressed again, the part is opened.
    if (!pieces.comesBack) {
        const gone = pieces.keep(true);
        tell(null);
        tellNotKept(gone);
        if (!pieces.comesBack) { no(`"${name}" cannot be opened: this device could not keep the piece, so it would not be here to come back to.`); return; }
        if (gone.length > 0) { render(focus); return; }
    }
    // What was changed in a part that the piece could not take is on that part's page alone, one press of Back from here,
    // and the part opened next takes its place in the tab.
    const left = partInTab();
    if (left?.left && !leftTold) {
        leftTold = true;
        no(`What you changed in "${left.name}" is not in the piece, and opening "${name}" now loses it. Your browser's Back goes to its board. To open "${name}" all the same, press Edit again.`);
        return;
    }
    try {
        sessionStorage.setItem(OPEN_KEY, writeOpen(openedPart(here.arr, here.part, made.board)!));   // a part with a board came from one
    } catch {
        no(`"${name}" cannot be opened: this browser has no room to send it.`);
        return;
    }
    pause();
    location.assign(`/resource-creator-${made.board.set}/${PART_HASH}`);
}

/** The way to change what a part plays: its section's own picture, and Edit. Off where that page cannot open it: a press says why. */
function editOf(part: Part): HTMLButtonElement {
    const id = part.id, section = madeIn(part), key = `edit:${id}`;
    const button = tile({ src: SECTION_PICTURES[section] }, 'Edit', `Edit "${part.name}" in ${SECTION_NAMES[section]}`, { 'data-key': key });
    setOff(button, !boardOf(part).ok);
    button.addEventListener('click', () => openPart(id, key));
    return button;
}

/**
 * The settings of the part chosen: where it comes in, what it does when its music ends, and what is heard of it; and,
 * one press away, its name, how it is shown and what plays it. Every one is words to choose from or a number to type:
 * there is nothing here to mix. Each control is for the part by its id and asks for the piece when it is used (live):
 * the control goes on being the same one after a change, and a piece or a part kept from when it was made would be the
 * one before.
 */
function inspectorOf(arr: Arrangement, part: Part, index: number): Node[] {
    const id = part.id;
    const name = el('input', { type: 'text', maxlength: NAME_MOST, value: part.name, autocomplete: 'off', 'data-key': `name:${id}` });
    name.addEventListener('change', () => {
        const here = live(id);
        if (here) apply(id, renamePart(here.arr, id, taken(name)), (a) => `It is called "${a.parts[here.index].name}" now.`);
    });

    // Where it comes in, counted as a teacher counts: the piece's first beat is beat 1, and in a piece with bars it is
    // a bar and a beat of it. A part written in bars comes in on a bar's first beat, so only its bar is to choose.
    let comes: HTMLElement;
    if (arr.time === null) {
        const box = el('input', { type: 'number', min: 1, step: 1, value: part.entry.at + 1, inputmode: 'numeric', 'data-key': `at:${id}` });
        box.addEventListener('change', () => {
            const here = live(id);
            if (!here) return;
            const typed = taken(box), value = Number(typed);
            if (typed.trim() !== '' && Number.isInteger(value)) enter(here.arr, here.part, value - 1);
            else apply(id, { ok: false, why: 'A part comes in on a whole beat, from beat 1.' }, () => '');
        });
        comes = field('Comes in on beat', box, '', 'Comes in', 'comesIn');
        // The last word of its name stands beside it, as "bar" and "beat" do beside the two boxes of a piece with bars.
        const beside = el('div', { class: 'ens-entry-boxes' }, el('span', { 'aria-hidden': 'true', text: 'beat' }));
        box.replaceWith(beside);
        beside.append(box);
    } else {
        const time = arr.time;
        const barred = part.music.bars;
        const bar = el('input', { type: 'number', min: 1, step: 1, value: Math.floor(part.entry.at / time) + 1, inputmode: 'numeric', 'data-key': `bar:${id}`, id: `ens-f-bar:${id}` });
        const inBar = el('input', {
            type: 'number', min: 1, max: time, step: 1, value: (part.entry.at % time) + 1, inputmode: 'numeric', 'data-key': `beat:${id}`, id: `ens-f-beat:${id}`,
            disabled: barred, title: barred ? 'It is written in bars, so it comes in on the first beat of a bar.' : false,
        });
        const changed = (): void => {
            const here = live(id);
            if (!here || here.arr.time === null) return;
            const bars = here.arr.time;
            const typedBar = taken(bar), typedBeat = taken(inBar);
            const b = Number(typedBar), k = Number(typedBeat);
            if (typedBar.trim() === '' || typedBeat.trim() === '' || !Number.isInteger(b) || !Number.isInteger(k) || b < 1 || k < 1) {
                apply(id, { ok: false, why: 'A part comes in on a whole bar and beat, from bar 1, beat 1.' }, () => '');
            } else if (k > bars) apply(id, { ok: false, why: `A bar of this piece has ${bars} beats.` }, () => '');
            else enter(here.arr, here.part, (b - 1) * bars + (k - 1));
        };
        bar.addEventListener('change', changed);
        inBar.addEventListener('change', changed);
        comes = el('div', { class: 'ens-field ens-entry', role: 'group', 'aria-label': 'Comes in on', 'data-key': `field:at:${id}` },
            el('span', { class: 'ens-field-name' }, drawing(pictureMarkup('comesIn')), el('span', { class: 'ens-word', text: 'Comes in' })),
            el('div', { class: 'ens-entry-boxes' },
                el('label', { for: bar.id, text: 'bar' }), bar,
                el('label', { for: inBar.id, text: 'beat' }), inBar,
            ),
        );
    }

    const when = el('select', { 'data-key': `when:${id}` }, ...WHEN_WORDS.map((w) => el('option', { value: w.value, selected: part.entry.whenShorter === w.value, text: w.label })));
    when.addEventListener('change', () => {
        const here = live(id);
        const to = WHEN_WORDS.find((w) => w.value === (when.value as WhenShorter));
        if (here && to) apply(id, setWhenShorter(here.arr, id, to.value), () => `"${here.part.name}": ${to.label.toLowerCase()}.`);
    });
    // How many times, for a part that repeats: until the piece ends, or a number. Its choices say themselves ("3 times")
    // beside the one that makes it repeat, so one picture and one word stand over the two.
    const repeats = part.entry.whenShorter === 'ostinato' ? choiceOf(`times:${id}`, timesChoices(part), part.entry.times ?? 0) : null;
    for (const [name, value] of Object.entries(wholeName('', 'How many times'))) repeats?.setAttribute(name, value);
    repeats?.addEventListener('change', () => {
        const here = live(id);
        if (!here) return;
        const n = Number(repeats.value);
        apply(id, setTimes(here.arr, id, n === 0 ? null : n), () => (n === 0 ? `"${here.part.name}" repeats until the piece ends.` : `"${here.part.name}" is played ${n} times.`));
    });
    const repeating = field('Repeat: when its music ends', when, repeats ? 'ens-repeats' : '', 'Repeat', 'repeat');
    const both = el('div', { class: 'ens-both' });
    when.replaceWith(both);
    both.append(when, ...(repeats ? [repeats] : []));

    const choices = shownChoices(arr, part);
    const shown = el('select', { 'data-key': `shown:${id}` });
    const current = choices.findIndex((c) => sameLane(c.shown, part.shown));
    if (current < 0) shown.append(el('option', { value: '', selected: true, disabled: true, text: 'Cannot be shown as it is set' }));
    choices.forEach((c, i) => shown.append(el('option', { value: i, selected: i === current, text: c.label })));
    shown.addEventListener('change', () => {
        const here = live(id);
        // The ways it can be shown now: the list is the one made for the piece as it is.
        const choice = here && shown.value !== '' ? shownChoices(here.arr, here.part)[Number(shown.value)] : undefined;
        if (here && choice) apply(id, setShown(here.arr, id, choice.shown), () => `"${here.part.name}" is shown as ${choice.label.toLowerCase()}.`);
    });

    // What plays it, and how loud: a rhythm on percussion, a tune on a sound that has its pitches.
    const voice = choiceOf(`voice:${id}`, voiceChoices(part), part.sound.voice, 'Not a sound this version has');
    voice.addEventListener('change', () => {
        const here = live(id);
        const to = here ? voiceChoices(here.part).find((v) => v.value === voice.value) : undefined;
        if (here && to) apply(id, setVoice(here.arr, id, to.value), () => `"${here.part.name}" is played on: ${to.label}.`);
    });
    const loud = choiceOf(`loud:${id}`, LOUDNESS, loudnessOf(part));
    // A part that is silent in the piece is still heard when it is listened to alone (it was asked for by name), at the
    // level it had. "How loud" goes on saying what the piece has, and a line under the lists says why the part is
    // heard, so that the two lists do not say two things. (Said in the list itself, the words were too long for
    // the half of a phone's sheet a list has.)
    const alone = hear !== null && 'only' in hear && hear.only === id;
    const heardThough = alone && loudnessOf(part) === 'silent'
        ? el('p', { class: 'ens-heard', 'data-key': `heard:${id}`, text: `"${part.name}" is silent in the piece. It is heard now because it is listened to alone.` })
        : null;
    loud.addEventListener('change', () => {
        const here = live(id);
        const to = LOUDNESS.find((l) => l.value === (loud.value as Loudness));
        if (here && to) apply(id, setLoudness(here.arr, id, to.value), () => (to.value === 'silent' ? `"${here.part.name}" is silent. Its lane still shows what its group plays.` : `"${here.part.name}" is ${to.label.toLowerCase()}.`));
    });

    // What is heard when the piece plays: every part, this one alone, or the others without it. Where another part is
    // being heard alone, or left out, that is what the list says, since that is what is heard. Each choice is short
    // enough to be read whole in the list on a phone, where half the sheet's width is all it has ("The others,
    // without this part" was cut to "The others, withc").
    const mine = hear !== null && ('only' in hear ? hear.only : hear.without) === id;
    const heardNow = hear === null ? 'all' : !mine ? 'other' : 'only' in hear ? 'only' : 'without';
    const listenTo = choiceOf(`listen:${id}`, [
        { value: 'all', label: 'All the parts' },
        { value: 'only', label: 'This part alone' },
        { value: 'without', label: 'The other parts' },
    ], heardNow, hearingWords(arr)?.replace(/^Hearing /, '').replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase()) ?? '');
    listenTo.addEventListener('change', () => listen(listenTo.value === 'only' ? { only: id } : listenTo.value === 'without' ? { without: id } : null, `listen:${id}`));

    // A tune's tonic: where it was made, or where another tune of the piece has its own. Only where there is a choice.
    const tonics = tonicChoices(arr, part);
    const tonicName = tonicLabel(part);
    const tonic = tonicName !== null && tonics.length > 1 ? choiceOf(`tonic:${id}`, tonics, tonicOf(part) ?? 0) : null;
    tonic?.addEventListener('change', () => {
        const here = live(id);
        if (!here) return;
        apply(id, setTonic(here.arr, id, Number(tonic.value)), (a) => `"${here.part.name}": ${tonalSaid(a.parts[here.index]) ?? ''}. Its own music is not changed.`);
    });

    // "Close", and whose: the name it is known by holds the word on it.
    const close = tile('close', 'Close', `Close the settings of ${part.name}`, { class: 'ens-close', 'data-key': `close:${id}` });
    close.addEventListener('click', () => { if (chosen === id) choose(id, `pick:${id}`); });
    // The settings a rehearsal changes are always there. The part's name, how it is shown and what plays it are one
    // press away, and stay open once opened, from part to part. Where the part cannot be shown as it is set, they are
    // opened: that is where it is mended, and they stay open once it has been.
    const { why, instead, nameless } = lanesOfPiece(arr, lengthOf(arr)).lanes[index];
    if (why !== undefined) more = true;
    const rest = tile('settings', 'Settings', 'Settings: name, look and sound', { class: 'ens-more', 'aria-expanded': more ? 'true' : 'false', 'data-key': `more:${id}` });
    rest.addEventListener('click', (e) => {
        if (secondPress(e)) return;
        const here = live(id);
        more = !more;
        tell(null);
        menuFor = null;
        say(more && here ? `The name of "${here.part.name}", how it is shown and what plays it are open.` : 'Its name, look and sound are put away.');
        render(`more:${id}`);
        chosenInSight();
        // On a phone they open under what the sheet has room for, or, on its side, the window.
        inspector.querySelector('.ens-insp-more')?.scrollIntoView({ block: 'nearest' });
        toldInSight();
    });
    const swatch = el('span', { class: 'ens-swatch' });
    swatch.style.background = partHue(index);
    const tonal = tonalSaid(part), from = fromWords(part);
    const all: (HTMLElement | null | false)[] = [
        el('div', { class: 'ens-insp-head' },
            el('div', { class: 'ens-insp-who' }, swatch, el('h2', { text: part.name }),
                // What it is, to be seen. Where it lies is on its lane, for whoever sees that, and is said for whoever does not.
                el('p', { class: 'ens-kind' }, `${kindWords(part)}${tonal ? `, ${tonal}` : ''}`, quiet(`. ${placementWords(arr, part)}`))),
            el('div', { class: 'ens-insp-do' }, editOf(part), rest, menuOf(part, index, arr.parts.length), close),
        ),
        // Where it lies in the piece, and what is heard of it: what a rehearsal changes.
        el('div', { class: 'ens-insp-fields' },
            comes,
            repeating,
            field('Listen to', listenTo, '', 'Listen', 'everyone'),
            field('How loud', loud, '', 'How loud', 'loud'),
        ),
        heardThough,
        // What it is called, what plays it and how it is shown: set once, as a rule.
        more && el('div', { class: 'ens-insp-fields ens-insp-more', 'data-key': `more-at:${id}` },
            field('Name', name),
            field('Sound', voice),
            field('Shown as', shown, '', 'Shown as', 'shown'),
            tonic && tonicName !== null && field(tonicName, tonic),
        ),
        // Where its lane shows other cards than the ones it is set to: what they are, and why, for as long as that is so.
        // Where only its pitch names are left off, that is said with how it is shown, once that is asked for.
        instead !== undefined || (more && nameless !== undefined) ? el('p', { class: 'ens-heard', 'data-key': `instead:${id}`, text: instead ?? nameless }) : null,
        // Which board it is, once it has been given another name.
        more && from !== '' && el('p', { class: 'ens-kind ens-from', 'data-key': `from:${id}`, text: from }),
        toldAt(id),
        why !== undefined ? el('p', { class: 'ens-why', text: why }) : null,
    ];
    return all.filter((n): n is HTMLElement => n !== null && n !== false);
}

// ---- Showing the piece ----

/** That the piece is before its first beat: the longest that is said of a beat, which its place keeps room for (`.ens-beat`). */
const beforeLabel = (arr: Arrangement): string => `Before beat 1 of ${lengthOf(arr)}`;
/** Which beat is on show, in words. */
const beatLabel = (arr: Arrangement): string => (beat < 0 ? beforeLabel(arr) : `Beat ${beat + 1} of ${lengthOf(arr)}`);

/** What a part does on the beat on show, in words, as the timeline shows it: one line as long as the piece. */
const doing = (arr: Arrangement, part: Part): string => partAt(arr, part, beat, lengthOf(arr)).words;

/** What each part does on the beat on show, in a sentence each. */
const beatWords = (arr: Arrangement): string => [`${beatLabel(arr)}.`, ...arr.parts.map((p) => `${p.name}: ${doing(arr, p)}.`)].join(' ');

/** Whether Play was last shown as Pause. */
let shownPlaying = false;
/**
 * Play, or Pause while the piece plays: its picture and its word are changed when that changes, and not on every beat.
 * While the sound is on its way it is shown filling (begin).
 */
function showPlay(): void {
    play.classList.toggle('coming', coming);
    if (shownPlaying === playing) return;
    shownPlaying = playing;
    const word = playing ? 'Pause' : 'Play';
    play.replaceChildren(...face(playing ? 'pause' : 'play', el('span', { class: 'ens-word', text: word })).filter((k): k is Node => k instanceof Node));
}

/**
 * What changes with the beat on show, and nothing else: its words, the buttons that step from it, what each part does
 * on it, and the lanes. It is all that is done on each beat while the piece plays, so a box being typed in keeps its
 * place. (The lanes stay as they are while a change waits for a press to be over: drawn, it would move what is pressed.)
 */
function showBeat(arr: Arrangement): void {
    where.textContent = counting ? `Count-in: ${counting.count} of ${counting.of}` : beatLabel(arr);
    showPlay();
    showOff(first, earlier, later);
    morphKids(now, arr.parts.map((p) => el('li', { text: `${p.name}: ${doing(arr, p)}` })));
    if (waits === null) paint();
}

/** The choices of a list that is on the page for good, and the one the piece has. */
function setChoices<T extends string | number>(select: HTMLSelectElement, choices: readonly { readonly value: T; readonly label: string }[], has: T): void {
    morphKids(select, choices.map((c) => el('option', { value: c.value, selected: c.value === has, text: c.label })));
    const index = choices.findIndex((c) => c.value === has);
    if (select.selectedIndex !== index) select.selectedIndex = index;
}

/** The bars a part's own music gives the piece, and which part's. */
const barsSaid = (arr: Arrangement, by: Part): string => `${arr.time} beats in a bar, as "${by.name}" is written`;

/**
 * Whether the toolbar or the settings stay over the lanes as the page is scrolled, or go with it. It is said in one place,
 * the page's styles (ensemble.css): in a window of which size, and what becomes of the toolbar where it has no room.
 */
const staysOver = (what: HTMLElement): boolean => getComputedStyle(what).position !== 'static';

/** Whether an element is on the page and in sight: not taken off it, and not in anything hidden. */
const onPage = (node: Element): boolean => document.body.contains(node) && node.closest('[hidden]') === null;

/**
 * Whether something is being pressed, by the mouse, a finger or Space, that does what it does as the press ends; and
 * whether the page is to be shown again once it has, with where the focus is to go then (render).
 *
 * A press made straight after typing in a box takes what was typed as it goes down. Were the page shown again then, a
 * line that is told, or a longer name, would move what is under the pointer before it came up, and the press would be
 * lost, or would be on something else. So what has changed is shown once the press is over, and until then the page is as
 * it was pressed. (A list opens as it is pressed, and the browser may never say that the press has ended: it is no press.)
 */
let pressing = false;
let waits: { readonly focus: string | undefined } | null = null;
/** Whether the piece has ended while something was held: the lanes go back to its start once that is let go of. */
let startWaits = false;
/** Whether the last press was a mouse's, or a finger's or a pen's. */
let byMouse = false;
document.addEventListener('pointerdown', (e) => { byMouse = e.pointerType === 'mouse'; }, true);

/**
 * What is told next, or that nothing is. What was told of something typed, as the press went down that is now doing its
 * work, has been seen by nobody: it is told as well, and first; but where that press has changed the piece (`changed`),
 * only why something was refused, since what else would be told is of the piece as it was. (Told in the settings of a
 * part that are put away now, it is told by the toolbar; and on a page with no piece on it, by the buttons that begin one.)
 */
function tell(next: Told | null, changed = false): void {
    const unseen = told !== null && told !== toldSeen && (told.refused || !changed) ? told : null;
    if (unseen === null) { told = next; return; }
    const at_ = piece() === null ? 'start' : next?.where ?? (['file', chosen].includes(unseen.where) ? unseen.where : 'piece');
    told = { where: at_, text: [unseen.text, next?.text].filter(Boolean).join(' '), refused: unseen.refused || next?.refused === true };
}
/**
 * The press is over. What waits is shown after the click that the press makes, which may change more and show the page
 * itself. The mouse's click comes as its button comes up. A finger's comes a moment after the finger is `lifted` (as a
 * press of the mouse, down and up, that the browser makes for it), or never, where the finger was held long or has slid
 * something: until it has come, or would have, the page is still as it was pressed.
 */
function pressOver(lifted = false): void {
    clearTimeout(lifting);
    if (lifted) { lifting = window.setTimeout(pressOver, CLICK_COMES); return; }
    pressing = false;
    if (waits !== null) setTimeout(() => { if (waits !== null) render(waits.focus); });
}
/** How long after a finger is lifted its click may come, in thousandths of a second: a browser may first wait for a second tap. */
const CLICK_COMES = 400;
let lifting = 0;
for (const down of ['pointerdown', 'mousedown'] as const) document.addEventListener(down, (e) => { clearTimeout(lifting); pressing = e.button === 0 && !(e.target instanceof HTMLSelectElement); }, true);
for (const over of ['mouseup', 'dragend'] as const) document.addEventListener(over, () => pressOver(), true);
// Space presses a button as the key comes up: held as the piece ended, it was on Pause as it went down and on Play then.
let bySpace = false;
document.addEventListener('keydown', (e) => { pressOver(); pressing = bySpace = e.key === ' ' && e.target instanceof HTMLButtonElement; }, true);
document.addEventListener('keyup', (e) => { if (bySpace && e.key === ' ') { bySpace = false; pressOver(); } }, true);
// A finger that begins to slide the lanes along, or the page, has its pointer cancelled there and then, and is down still:
// its press is over as the last finger is lifted. (A pen that does has been taken for one that is lifted.)
document.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') pressOver(); }, true);
for (const over of ['touchend', 'touchcancel'] as const) document.addEventListener(over, (e) => { if (e.touches.length === 0) pressOver(over === 'touchend'); }, { capture: true, passive: true });
// The browser's menu keeps the end of a mouse's press to itself. A finger held still asks for that menu as well (on
// Android, after half a second), and is down all the while: its press goes on.
document.addEventListener('contextmenu', () => { if (byMouse) pressOver(); }, true);
// The end of a mouse's press that the browser told nobody of: it is moved with nothing held down. (A finger held still has
// the browser say that of a mouse too, as it asks for the menu.)
document.addEventListener('mousemove', (e) => { if (byMouse && pressing && e.buttons === 0) pressOver(); }, true);

/**
 * The window shared out between the toolbar, a part's settings and the lanes. The toolbar stays over the lanes while there
 * is room between it and the settings for half of the lane they are of, or more; where there is not, it goes with the
 * page until there is, or the settings are closed. That is measured: how high the two are depends on how wide the window
 * is, on the text's size, on the part, and on what is open in them. And how much of the window the two then keep over the
 * lanes, so that what is brought into sight stops clear of both.
 */
function shareWindow(): void {
    const between = window.innerHeight - controls.offsetHeight - inspector.offsetHeight - 8;
    main.classList.toggle('ens-no-room', !inspector.hidden && between < bandShown / 2);
    main.style.setProperty('--sheet', `${!inspector.hidden && staysOver(inspector) ? inspector.offsetHeight + 24 : 0}px`);
    main.style.setProperty('--controls', `${staysOver(controls) ? controls.offsetHeight : 0}px`);
}

/**
 * What is told beside a control, where its place is on the page now; and that boards for the piece on show are being read,
 * for as long as they are, whatever else is told and put away meanwhile.
 */
function showTold(): void {
    const set = readingHere(), top = topOf(piece());
    const line = set?.slow ? readingWords(set) : '';
    for (const place of main.querySelectorAll<HTMLElement>('[data-told]')) {
        const here = told !== null && place.dataset.told === told.where;
        const words = [here && told.text, place.dataset.told === top && line].filter(Boolean).join(' ');
        place.textContent = words;
        place.hidden = words === '';
        place.classList.toggle('refused', here && told.refused);
    }
    shareWindow();
    if (line !== '' && set !== readingSeen) {
        readingSeen = set;
        placeInSight(top);
    }
    if (told === toldSeen) return;
    toldSeen = told;
    toldInSight();
    // Told in a part's settings, it has made them grow over that part's lane.
    if (told !== null && told.where === chosen && staysOver(inspector)) chosenInSight();
}

/** Where what is not of one part, or of the toolbar, is told: under the bar with the piece's file, or beside the buttons that begin a piece. */
const topOf = (arr: Arrangement | null): 'file' | 'start' => (arr === null ? 'start' : 'file');
const placeInSight = (where: string): void => main.querySelector(`[data-told="${CSS.escape(where)}"]`)?.scrollIntoView({ block: 'nearest' });
/** What is told, brought into sight: under a control at the foot of the window, or under a part's settings, it would be told to nobody. */
function toldInSight(): void {
    if (told !== null) placeInSight(told.where);
}

/**
 * What the page keeps of the piece beside it (the beat on show, the part chosen, its menu, what is heard) made to fit
 * the piece as it is now, and the piece kept on the device. It is done at once, whatever of it waits to be shown.
 */
function follow(arr: Arrangement | null): void {
    if (arr === null) {
        // Nothing is left of the last piece. The next one opens before its first beat.
        beat = -1;
        chosen = menuFor = hear = null;
    } else {
        beat = Math.max(-1, Math.min(beat, lengthOf(arr) - 1));
        if (chosen !== null && !arr.parts.some((p) => p.id === chosen)) chosen = null;
        if (menuFor !== null && menuFor !== chosen) menuFor = null;
        // A part that was being heard alone, or left out, and is no longer in the piece: every part is heard.
        if (hearingWords(arr) === null) hear = null;
    }
    ahead.want(arr, hear);
    tellNotKept(pieces.keep());
}

/**
 * Show the arrangement on show, all of it: called after every change. What is on the page stays the same elements, with
 * what has changed of them changed (morphKids). `focus` is the control to put the focus on, by its key, where a change
 * moves it; with none, the focus stays where it is. While something is being pressed, it waits until that is over.
 */
function render(focus?: string): void {
    const arr = piece();
    follow(arr);
    // The two boxes have what the piece has at once: they are as wide whatever is in them.
    if (arr !== null) {
        setBox(title, arr.title);
        setBox(tempo, String(arr.tempo));
    }
    if (pressing) { waits = { focus: focus ?? waits?.focus }; return; }
    waits = null;
    arrange();
    const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const key = focus ?? active?.dataset.key;

    start.hidden = arr !== null;
    work.hidden = arr === null;
    title.hidden = arr === null;
    heading.classList.toggle('ens-visually-hidden', arr !== null);
    // A piece undone back to nothing can be done again: Undo and Redo stay while there is anything to redo. They are there
    // too while the first board is being read, once that is told: Undo is what lets go of it.
    tools.hidden = arr === null && pieces.undo + pieces.redo === 0 && readingHere()?.slow !== true;
    addMore.parentElement!.hidden = arr === null;
    fileBox.hidden = arr === null;
    showOff(undo, redo);

    if (arr !== null) {
        const length = lengthOf(arr);

        // The toolbar.
        where.dataset.widest = beforeLabel(arr);
        const fixed = timeFixedBy(arr);
        if (fixed) {
            // Its bars are a part's own: shown, and not to be chosen. Whose they are is under the pointer, and a press says it.
            const says = el('button', { type: 'button', class: 'ens-tile ens-fixed', 'data-key': 'time', ...wholeName('Beats', barsSaid(arr, fixed)) },
                ...face('beats', el('span', { class: 'ens-word', text: 'Beats' })), el('strong', { class: 'ens-metre-says', text: String(arr.time) }));
            says.addEventListener('click', () => {
                const now_ = piece();
                const by = now_ && timeFixedBy(now_);
                if (!now_ || !by) return;
                tell({ where: 'piece', text: `${barsSaid(now_, by)}.`, refused: false });
                say(told.text);
                render();
            });
            morphKids(metre, [says]);
        } else {
            const pick = el('select', { 'data-key': 'time' }, ...TIMES.map((t) => el('option', { value: t ?? 'none', selected: arr.time === t, text: t === null ? 'No bars' : String(t) })));
            pick.addEventListener('change', () => {
                const now_ = piece();
                if (!now_) return;
                const t = pick.value === 'none' ? null : Number(pick.value);
                apply('piece', setTime(now_, t), () => (t === null ? 'The piece has no bars.' : `The piece has ${t} beats in a bar.`));
            });
            morphKids(metre, [setBeside('Beats in a bar', 'Beats', 'beats', pick)]);
        }
        // How it is counted in, whether the steady beat is under it, and where it ends: put away until they are asked for.
        setChoices(countIn, countInChoices(arr), arr.countIn);
        steady.value = arr.beat ? 'on' : 'off';
        setChoices(ending, endChoices(arr), arr.ends ?? 0);
        pieceSet.setAttribute('aria-expanded', pieceMore ? 'true' : 'false');
        pieceSettings.hidden = !pieceMore;
        // What is heard, where that is not every part: a picture (heard, or not heard, as on the lanes' heads) and the
        // part's name. The rest of the sentence is read out, and is under the pointer. Written out, it was too long for
        // its line on a laptop, and the lanes went down the window as it came.
        const heard = hearingOf(arr);
        hearing.hidden = heard === null;
        hearing.title = hearingWords(arr) ?? '';
        hearingSays.replaceChildren(...(heard === null ? [] : [drawing(pictureMarkup(heard.alone ? 'loud' : 'notHeard')), quiet(heard.before), el('b', { text: heard.name }), quiet(heard.after)]));
        fit.setAttribute('aria-pressed', fitted ? 'true' : 'false');

        // The lanes' heads, level with their lanes.
        const lanes = lanesOfPiece(arr, length).lanes;
        const fitNow = fitOf(arr);
        bandShown = fitNow.band;
        const over = el('div', { class: 'ens-heads-ruler' });
        over.style.height = `${fitNow.ruler ?? 0}px`;
        const levels = levelsOf(arr, hear);
        morphKids(heads, [over, ...arr.parts.map((p, i) => headOf(p, i, lanes[i], fitNow.band, (levels.get(p.id) ?? 0) > 0))]);

        // The part chosen.
        const index = arr.parts.findIndex((p) => p.id === chosen);
        inspector.hidden = index < 0;
        morphKids(inspector, index < 0 ? [] : inspectorOf(arr, arr.parts[index], index));
        if (index >= 0) inspector.style.setProperty('--lane', partHue(index));
        main.classList.toggle('ens-inspecting', index >= 0);

        // What is worth knowing of the piece. Where its tunes are not in one key, what may be tried is one press away,
        // and no more than tried: nothing is moved until it is pressed, and it can be undone.
        const proposals = tonalProposals(arr), toAdapt = partsToAdapt(arr, proposals);
        // First, where it is so, that this device is not keeping the piece: it stands there until it is, or it is saved.
        const notKept = pieces.kept || pieces.onFile ? [] : [el('li', { class: 'ens-not-kept', text: 'This device is not keeping the piece: its storage is full or switched off. Save before you leave.' })];
        morphKids(notes, [...notKept, ...findingsOf(arr).map((f) => {
            const item = el('li', { text: f.message });
            if (f.code !== 'keys-differ') return item;
            for (const offer of proposals) {
                const part = offer.part;
                const button = el('button', { type: 'button', class: 'small ens-try', text: offer.label, 'data-key': `try:${part}` });
                button.addEventListener('click', () => {
                    // What is offered for the piece as it is now: the button may have stood through a change.
                    const now_ = piece();
                    const offered = now_ ? tonalProposals(now_).find((o) => o.part === part) : undefined;
                    if (!now_ || !offered) return;
                    const edit = setTonic(now_, part, offered.tonic);
                    if (edit.ok === false) { apply('piece', edit, () => ''); return; }
                    const moved = edit.arr.parts.find((p) => p.id === part);
                    commit(edit.arr, '', { where: 'file', text: `"${moved?.name}" is now ${moved ? tonalSaid(moved) : ''}. Its own music is not changed, and Undo puts it back.`, refused: false }, 'undo');
                });
                item.append(' ', button);
            }
            // Or a part is changed where it was made, to fit: the third way, beside leaving it as it is. It is one whose own
            // page has the key for it, which may be the other part.
            for (const part of toAdapt) {
                const its = arr.parts.find((p) => p.id === part)!, key = `adapt:${part}`;
                const adapt = el('button', { type: 'button', class: 'small ens-adapt', 'data-key': key, ...wholeName('', `Edit "${its.name}" in ${SECTION_NAMES[madeIn(its)]}`) },
                    el('img', { class: 'ens-pic', src: SECTION_PICTURES[madeIn(its)], alt: '', draggable: 'false' }), `Edit "${its.name}"`);
                adapt.addEventListener('click', () => openPart(part, key));
                item.append(' ', adapt);
            }
            return item;
        })]);
        // What each part does on the beat on show, for whoever cannot see the lanes; and the lanes.
        showBeat(arr);
        showOff(addMore, smaller, larger);
    } else {
        // No piece: nothing of the last one is left on the page, in sight or out of it.
        drawn = null;
        handle.hidden = true;
        heads.replaceChildren();
        inspector.replaceChildren();
        inspector.hidden = true;
        ring.hidden = true;
        main.classList.remove('ens-inspecting');
    }

    showTold();
    // The piece is before its first beat again, or on the one that was pressed: the lanes are there.
    if (startWaits) { startWaits = false; keepInView(); }

    // The focus stays on what had it, which is the same element as before. It is moved only where the change says so
    // (`focus`), and where what had it has gone from the page or out of sight: then to the button that adds a board.
    const next = key !== undefined ? main.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]:not(:disabled)`) : null;
    if (next !== null && onPage(next)) { if (document.activeElement !== next) next.focus(); }
    else if (focus !== undefined || (active !== null && !onPage(active))) (arr === null ? addFirst : addMore).focus();
}

// ---- Hearing the piece ----

/** Stop the piece where it is: the beat on show stays, and Play carries on from it. */
function pause(): void {
    if (!playing) return;
    playing = coming = false;
    counting = null;
    ahead.forget();
    player.stop();
}

/**
 * Play, pressed: the piece is heard from the beat on show. Its sound is mostly there by then (ahead.ts). Where it is not,
 * a long piece just opened on a slow device, the piece counts as playing from the press all the same. Play says Pause, and
 * fills as the sound is made; pressed again, the press is taken back; and what is heard is the piece, from the beat, as they
 * are on show when the sound is ready.
 */
function begin(): void {
    const start = (): void => {
        coming = false;
        playNow(beat);
        const arr = piece();
        if (playing && arr) say([hearingWords(arr), beat < 0 && arr.countIn > 0 ? `Counting in: ${arr.countIn}.` : 'Playing.'].filter(Boolean).join(' '));
    };
    if (ahead.ready) { start(); return; }
    playing = coming = true;
    // Asked for in the press itself: some browsers let a page sound only in answer to one.
    player.wake();
    play.style.setProperty('--made', '0');
    const since = performance.now();
    let slow = false;
    ahead.whenReady(() => { start(); showPlay(); }, (share) => {
        play.style.setProperty('--made', String(share));
        // Whoever cannot see it fill is told, once it has taken long enough to be wondered at.
        if (!slow && performance.now() - since > SLOW) { slow = true; say('Getting the sound ready...'); }
    });
}

/**
 * Play the piece from a beat (-1: from before its first, with its count-in), as it is now and with what is chosen to
 * be heard. The sound is the piece mixed whole and played from part of the way in (playFrom), so nothing is struck
 * again as one beat gives way to the next: a note held over a beat goes on sounding. The lanes follow what is heard,
 * beat by beat, timed from when the sound really starts (the player allows for the device's delay).
 *
 * What is left to be worked out of the mix is worked out here and now, of the piece on show: there is no mix on its way
 * from an earlier piece to arrive late.
 */
function playNow(from: number): void {
    sound((arr, mix) => playFrom(arr, mix, from), null);
}

/**
 * Give the piece as it is now to be heard, as `planOf` says: from a beat (playNow), or, with a place to take over at
 * (`over`), from where the sound playing has got to, which then gives way to it with no gap (carryOn). `pace` is the
 * tempo of the sound playing over the piece's tempo now: 1, but after a change of tempo.
 */
function sound(planOf: (arr: Arrangement, mix: Mix) => Playing, over: TakeOver | null, pace = 1): void {
    const arr = piece();
    if (!arr) return;
    let plan: Playing;
    try {
        plan = planOf(arr, ahead.mix(arr, hear));
    } catch (e) {
        // A part whose sound this version has not got cannot be played: said, and nothing plays.
        if (!(e instanceof PartError) && !(e instanceof ArrangementError)) throw e;
        pause();
        tell({ where: 'piece', text: e.message, refused: true });
        say(e.message);
        render();
        return;
    }
    playing = true;
    // Taking over in the middle of the count-in, the count on show is still the one being counted.
    if (!over || plan.from >= 0) counting = null;
    beat = plan.from;
    lastPlayed = { plan, hear, nth: (lastPlayed?.nth ?? 0) + 1, tempo: arr.tempo, countIn: arr.countIn };
    // The count-in is counted as its bar is, up from one (never down, and never on past the bar): one to four twice
    // for two bars of four, and "3, 1, 2, 3" for four beats before a piece of three, with the clicks.
    const said = countedAs(arr);
    const of = arr.time ?? arr.countIn;
    const cues: Cue[] = [
        ...plan.counts.map((c): Cue => ({ at: c.at, run: () => { counting = { count: said[c.count - 1], of }; showBeat(arr); } })),
        ...plan.beats.map((b): Cue => ({ at: b.at, run: () => { counting = null; beat = b.beat; showBeat(arr); if (!pressing) keepInView(); } })),
        { at: plan.ends, run: () => ended(arr) },
    ];
    void player.play(plan.samples, cues, over, pace);
}

/** The piece has played to its end: it is back before its first beat, for Play to start it again. Its last sounds ring on. */
function ended(arr: Arrangement): void {
    if (piece() !== arr || !playing) return;
    playing = false;
    counting = null;
    beat = -1;
    say('The piece has ended.');
    render();
    // (A part's handle that is held has the lanes where it is, and they are left there with it.)
    if (pressing) startWaits = !held; else keepInView();
}

/**
 * After anything that changes what is heard while the piece plays: the piece as it now is carries on from where the
 * sound has got to, part of the way through a beat or not. The beat is not begun again and nothing sounding is struck
 * again: the pulse a class is playing to is unbroken, and a held note goes on (playOn). Where it has got to is kept in
 * beats, so a new tempo is taken up from the same place in the music. (Before there is a sound there is nothing to carry on
 * from: the piece as it is once there is one is what is played.)
 *
 * Making the new mix takes time (more for a long piece, or on a slow tablet) and the sound plays on through it. The
 * place to go on from is one the player keeps to on the audio's own clock: what the old sound has played by the time
 * the new one is ready, the new one passes over (Player.play), so it is where the old one is, and not behind it by
 * the making.
 */
function carryOn(): void {
    if (!playing) return;
    const arr = piece();
    if (!arr) { pause(); return; }
    if (coming) return;
    const was = lastPlayed;
    const over = was === null ? null : player.takeOver();
    const at = was === null || over === null ? null : was.plan.into + (over.at * was.tempo) / 60;
    // With no sound started yet, or with the count-in itself changed while it is being counted, there is no place in
    // the sound to carry on from: the piece is played from the beat on show, as Play would.
    if (at === null || (at < 0 && arr.countIn !== was?.countIn)) playNow(beat);
    else sound((now, mix) => playOn(now, mix, at, true), over, was.tempo / arr.tempo);
    showBeat(arr);
}

/** When the last press on Play was answered, on the clock of every event's timeStamp. */
let playAnswered = 0;
play.addEventListener('click', (e) => {
    const arr = piece();
    if (!arr) return;
    // Pressed twice, as a file is opened, it has been asked for once: the second press does not undo the first. And pressed
    // again before the page could answer the press before, it was pressed for what it still said, Play: what has only now
    // begun is not paused.
    if (secondPress(e) || e.timeStamp < playAnswered) return;
    menuFor = null;
    // Held down as the piece came to its end, it says Pause still, and is pressed for that: the piece is not begun again.
    if (shownPlaying && !playing) { render('play'); return; }
    if (playing) {
        pause();
        say(`Paused: ${beatLabel(arr).toLowerCase()}.`);
    } else begin();
    render('play');
    playAnswered = performance.now();
});
hearAll.addEventListener('click', () => listen(null, 'play'));

/** Whether Export has been pressed, and its sheet is on its way. */
let sheetComing = false;
exporting.addEventListener('click', (e) => {
    if (secondPress(e) || sheetComing || piece() === null) return;
    menuFor = null;
    pause();
    tell(null);
    render('export');
    void openExportSheet();
});
/** The files that can be made of the piece, on a sheet over the page: of the piece as it is once the sheet has come. */
async function openExportSheet(): Promise<void> {
    sheetComing = true;
    const slow = setTimeout(() => { tell({ where: 'piece', text: 'Fetching Export...', refused: false }); say(told.text); showTold(); }, 700);
    const sheet = await fetched(import('./export-sheet'));
    clearTimeout(slow);
    sheetComing = false;
    const arr = piece();
    if (arr === null || isUnder()) return;
    if (!sheet) {
        tell({ where: 'piece', text: 'Export could not be fetched. Check the connection. If it still cannot, press Save and load this page again.', refused: true });
        say(told.text);
        render();
        return;
    }
    if (told?.text === 'Fetching Export...') { tell(null); showTold(); }
    const { lanes } = lanesOfPiece(arr);
    sheet.openExport({ arr, mixer: () => ahead.mixer(arr), pictureOf: (id) => iconOf(lanes.find((lane) => lane.id === id)!), secondPress, from: exporting, closed: catchUp });
}

// ---- Changing the piece ----

/** Say what was done, for a screen reader. The same words a second time are said a second time. */
const say = (text: string): void => { said.textContent = text !== '' && text === said.textContent ? `${text}\u00a0` : text; };

/**
 * A new arrangement on show: what was undone before it is forgotten, as a new step forgets it. `note` is what is shown
 * beside a control with it (null: nothing, and what was shown before is taken away).
 */
function commit(next: Arrangement | null, words: string, note: Told | null, focus?: string): void {
    // A piece that is the one on show already is no step: Undo would have nothing to show for it.
    const changed = !sameAs(next, piece());
    let opens = false;
    if (changed) {
        // A piece whose ending has just come to be said (a step kept its length for it) shows where that is set: what
        // is told of it names that list ("Ends"), which is put away until it is asked for or, as here, until it matters.
        // Only where the toolbar is in sight: opened out of sight, the press that is told of would put it away.
        opens = !pieceMore && next?.ends !== undefined && piece()?.ends === undefined && staysOver(controls);
        if (opens) pieceMore = true;
        pieces.put(next);
        if (next) loadPictures(next);
    }
    tell(note, changed);
    say([words, note?.text].filter(Boolean).join(' '));
    render(focus);
    // With its lists open the toolbar may not have the room to stay where it is seen: they are put away again.
    if (opens && !staysOver(controls)) { pieceMore = false; render(focus); }
    // What was changed while the piece plays is heard from the beat it had reached.
    if (changed) carryOn();
}

/**
 * A step's result, made at `place` (the toolbar, or a part's id). Done: it is shown, and said; anything else that
 * changed with it is told there. Not done: why is told there, and nothing has changed. A step that changed nothing
 * (the steps give back the piece they were given) is not said to have been done, and is nothing for Undo to take.
 * Whichever it was, every box and list then shows what the piece has. A part's place is its inspector; where that is
 * not open, it is told at the toolbar. A step that gives the focus to a button of the bar is told under the bar ('file').
 */
function apply(place: string, edit: Edit, words: (arr: Arrangement) => string, focus?: string): void {
    const at_ = place === 'file' || place === chosen ? place : 'piece';
    if (edit.ok === false) {
        tell({ where: at_, text: edit.why, refused: true });
        say(edit.why);
        render(focus);
        return;
    }
    if (edit.arr === piece()) {
        tell(null);
        say('');
        render(focus);
        return;
    }
    commit(edit.arr, words(edit.arr), edit.note ? { where: at_, text: edit.note, refused: false } : null, focus);
}

/** What is told as a piece is put away, with what brings it back: `next` is what is on show in its place. */
const putAway = (was: Arrangement, next: Arrangement | null, by: 'Undo' | 'Redo'): Told => (next === null
    ? { where: 'start', text: `"${was.title}" is put away. ${by} brings it back.`, refused: false }
    : { where: 'file', text: `In place of "${was.title}": ${by} brings that back.`, refused: false });

/**
 * What is told of pieces that are not kept, as they go: after whatever else is told, or by itself. Each is told once. The
 * one on show is not among them: that the device is not keeping it stands among its notes for as long as it is so.
 */
function tellNotKept(gone: readonly NotKept[]): void {
    const words = notKeptWords(gone);
    if (words === '') return;
    told = { where: told?.where ?? (piece() === null ? 'start' : 'file'), text: [told?.text, words].filter(Boolean).join(' '), refused: true };
    say([said.textContent, words].filter(Boolean).join(' '));
}

/** Nothing of a piece that is no longer on show is left playing, on a beat of it, chosen or listened to. */
function letGoOfPiece(): void {
    pause();
    beat = -1;
    chosen = null;
    hear = null;
}

/**
 * Undo and Redo: the arrangement before, or the one after. Where that is another piece, or an empty page that New made,
 * the piece it takes the place of is put away as New and Open put one away, and is told. (Undo past a piece's own
 * beginning is told as any step is: it is undone.)
 */
function step(by: 'Undo' | 'Redo'): void {
    const was = piece();
    const same = pieces.go(by === 'Undo' ? -1 : 1);
    const arr = piece();
    if (!same) letGoOfPiece();
    const other = !same && was !== null && (arr !== null || by === 'Redo');
    if (arr) loadPictures(arr);
    tell(other ? putAway(was, arr, by === 'Undo' ? 'Redo' : 'Undo') : null, true);
    menuFor = null;
    say([by === 'Undo' ? 'Undone.' : 'Done again.', arr !== null && (was === null || other) && `"${arr.title}" is open.`, told?.text].filter(Boolean).join(' '));
    render();
    carryOn();
}

/**
 * When a button has nothing to do. It is asked as the button is shown and again as it is pressed, of the piece as it is
 * then, and not of the page: what a press took of something typed, as it went down, is not shown there yet.
 */
const nothingToDo = new Map<HTMLButtonElement, () => boolean>([
    [undo, () => pieces.undo === 0 && readingHere() === undefined],
    [redo, () => pieces.redo === 0],
    [first, () => beat < 0],
    [earlier, () => beat < 0],
    [later, () => { const arr = piece(); return arr === null || beat >= lengthOf(arr) - 1; }],
    [smaller, () => column <= narrowest(piece())],
    [larger, () => column >= COLUMN.most],
    [addMore, () => (piece()?.parts.length ?? 0) >= PARTS_MOST],
]);
const isOff = (button: HTMLButtonElement): boolean => nothingToDo.get(button)?.() === true;
/** Show whether these buttons have anything to do. */
function showOff(...buttons: readonly HTMLButtonElement[]): void {
    for (const b of buttons) setOff(b, isOff(b));
}
/** A button of the toolbar. Off, a press says why it does nothing; otherwise it does what it is for. */
function press(button: HTMLButtonElement, off: string, act: () => void): void {
    button.addEventListener('click', () => { if (isOff(button)) say(off); else act(); });
}

title.addEventListener('change', () => { const arr = piece(); if (arr) apply('piece', setTitle(arr, taken(title)), (a) => `The piece is called "${a.title}".`); });
tempo.addEventListener('change', () => {
    const arr = piece();
    if (!arr) return;
    const typed = taken(tempo);
    apply('piece', setTempo(arr, typed.trim() !== '' ? Number(typed) : NaN), (a) => `The tempo is ${a.tempo} beats a minute.`);
});
countIn.addEventListener('change', () => {
    const arr = piece();
    const n = Number(countIn.value);
    if (arr) apply('piece', setCountIn(arr, n), () => (n === 0 ? 'The piece has no count-in.' : `The piece is counted in for ${plural(n, 'beat')}.`));
});
steady.addEventListener('change', () => {
    const arr = piece();
    if (arr) apply('piece', setBeat(arr, steady.value === 'on'), (a) => (a.beat ? 'The steady beat plays under the parts.' : `The steady beat is off.${a.countIn > 0 ? ' The count-in is still heard.' : ''}`));
});
ending.addEventListener('change', () => {
    const arr = piece();
    const n = Number(ending.value);
    if (arr) apply('piece', setEnds(arr, n === 0 ? null : n), (a) => (n === 0 ? `The piece ends when its parts have finished: it is ${plural(lengthOf(a), 'beat')} long.` : `The piece is ${plural(lengthOf(a), 'beat')} long.`));
});
// What is set once for a piece is put away until it is asked for, and stays open once it has been.
pieceSet.addEventListener('click', (e) => {
    if (secondPress(e)) return;
    // As they were seen to be when they were pressed: something typed, taken as the press went down, may have opened them.
    pieceMore = pieceSettings.hidden;
    tell(null);
    menuFor = null;
    say(pieceMore ? 'The count-in, the steady beat and where the piece ends are open.' : 'The count-in, the steady beat and where the piece ends are put away.');
    // Where the toolbar had no room to stay, the page was put where it is, and not where the lane chosen is.
    const away = !staysOver(controls) && !lanesFirst;
    render();
    if (pieceMore || away) chosenInSight();
    // They open under the button, which on a phone may be at the foot of the window. Where the toolbar goes with the page
    // it is the toolbar that is kept in sight, they in it, opened or put away: Settings and Pause can be pressed again.
    const over = staysOver(controls) || lanesFirst;
    if (pieceMore || !over) (over ? pieceSettings : controls).scrollIntoView({ block: 'nearest' });
    toldInSight();
});
/** Undo takes back what was done last. While boards are being read for the piece, that is that they were given. */
function undoLast(): void {
    const set = readingHere();
    if (set) letGoOf(set); else step('Undo');
}
press(undo, 'There is nothing to undo.', undoLast);
press(redo, 'There is nothing to do again.', () => step('Redo'));
// A key held down presses a button once. Enter held a moment too long would otherwise press whatever the first press
// gave the focus to: a tonic that is tried gives it to Undo, and the key's repeats would undo it, and then the steps
// before it.
document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.repeat && e.target instanceof HTMLButtonElement) e.preventDefault();
}, true);
document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    // Under a question or the Export sheet the page does nothing by its keys; nor does the browser, which would save the page itself.
    if (isUnder()) { if (savesBy(e)) e.preventDefault(); return; }
    const box = boxOf(e.target);
    if (e.key === 'Escape') {
        // A part being slid by its handle is left where it was, and nothing else is put away by that Escape.
        if (giveUpSlide()) { e.preventDefault(); return; }
        // In a box with something typed in it, Escape takes back what was typed, and does nothing else.
        if (box && typedIn(box)) {
            e.preventDefault();
            box.value = box.defaultValue;
            say('What was typed is taken back.');
            return;
        }
        // An open menu is put away. From inside its list the focus goes to its button; from anywhere else it stays.
        if (menuFor !== null) {
            e.preventDefault();
            const id = menuFor;
            const inList = document.activeElement instanceof Element && document.activeElement.closest('.ens-menu') !== null;
            menuFor = null;
            render(inList ? `menu:${id}` : undefined);
            return;
        }
        // The settings are put away. From inside them the focus goes to their lane's head; from anywhere else it stays.
        if (chosen !== null) {
            e.preventDefault();
            const id = chosen;
            choose(id, inspector.contains(document.activeElement) ? `pick:${id}` : undefined);
        }
        return;
    }
    // Save by the keyboard, as it is everywhere: left to the browser, the key would save the page itself, which is
    // not the piece. What is typed in a box and not yet taken is taken first, so the file has it.
    if (savesBy(e)) {
        e.preventDefault();
        if (e.repeat || piece() === null) return;
        if (box && typedIn(box)) box.dispatchEvent(new Event('change', { bubbles: true }));
        saveNow();
        return;
    }
    // Undo and Redo by the keyboard. A box with something typed in it has its own; a box that holds what the piece has
    // has nothing of its own to take back, so there the keys are the piece's, as they are everywhere else.
    if ((box && typedIn(box)) || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (isOff(undo)) say('There is nothing to undo.');
        else undoLast();
    } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        if (pieces.redo > 0) step('Redo');
        else say('There is nothing to do again.');
    }
});

/** Show another beat: the playhead, and the same in words for a screen reader. */
function show(to: number): void {
    const arr = piece();
    if (!arr) return;
    beat = Math.max(-1, Math.min(to, lengthOf(arr) - 1));
    menuFor = null;
    // While the piece plays, it plays on from the beat chosen.
    if (playing && !coming) playNow(beat);
    render();
    keepInView();
    say(beatWords(arr));
}
press(first, 'This is the start, before the first beat.', () => show(-1));
press(earlier, 'This is the start, before the first beat.', () => show(beat - 1));
press(later, 'This is the last beat of the piece.', () => show(beat + 1));

/** Make the beats' columns wider or narrower, or as wide as fits the whole piece in the window. */
function zoom(to: number | 'fit'): void {
    fitted = to === 'fit';
    if (to !== 'fit') column = Math.min(COLUMN.most, to);
    render();
    keepInView();
    const arr = piece();
    const length = arr ? lengthOf(arr) : 0;
    if (sizer.offsetWidth <= scroller.clientWidth) say('The whole piece is in the window.');
    else if (fitted) say('The piece is as small as it is drawn, and is longer than the window: scroll to see the rest.');
    else {
        const seen = Math.min(length, Math.max(1, Math.floor(scroller.clientWidth / column)));
        say(`About ${seen} of the piece's ${length} beats ${seen === 1 ? 'is' : 'are'} in the window.`);
    }
}
press(smaller, 'The piece is as small as it is drawn.', () => zoom(column / COLUMN.step));
press(larger, 'The piece is as large as it is drawn.', () => zoom(column * COLUMN.step));
fit.addEventListener('click', () => zoom('fit'));

// ---- Bringing boards in ----

/**
 * What reads a saved board (read-board.ts), with the project's own readers and what knows a card by its picture: a sixth of
 * the page's script, and nothing that a piece needs to be opened, played or changed. So it is fetched once the page stands,
 * and is there by the time a board is chosen, on a page left open after the connection has gone too. (A board of cards needs
 * its cards' pictures as well, which are fetched for it then.) Undefined where it has not come in SILENT seconds.
 */
const boardReader = (): Promise<typeof import('./read-board') | undefined> => fetched(import('./read-board'));
window.addEventListener('load', () => { void boardReader(); });

/**
 * Boards that have been given to the page, until they are read. A board of cards is known by its cards' pictures, which on
 * a slow line take seconds to come, and the page can be used all the while. So: more boards given to the same piece join
 * them, and what there is to tell of them all is told once, after whatever has been told meanwhile; they go into the piece
 * they were given to, and no other that has come on show since; Undo lets go of them (undoLast); and the page is not left
 * without its being asked (losing).
 */
interface Reading {
    /** The files, in the order they are read in, and which of them is being read. */
    readonly files: File[];
    at: number;
    /** The piece they are for, by its id. */
    readonly into: string;
    /** What was told as they were given: it is over with once they are read. */
    readonly before: Told | null;
    /** The parts that have been added, by name; what else there is to tell of them; and those whose file did not say its key, with the one they are in here. */
    readonly added: string[];
    readonly also: string[];
    readonly keyless: { readonly name: string; readonly key: string }[];
    /** Why others were not added; those that were not read, since what reads them could not be fetched; and those whose piece was not on show any more. */
    readonly not: string[];
    readonly unread: string[];
    readonly away: string[];
    /** Whether they have taken long enough for it to be told that they are being read. */
    slow: boolean;
    /** Whether they are over with, read or let go of; and what lets go of them, so that nothing waits for them any more. */
    over: boolean;
    readonly stop: () => void;
}
/** They are read one set at a time: read together, each would count the room left in the piece before the other had used it. */
const readings: Reading[] = [];
/** Those that are for the piece on show; and the one of them that it was last told of, in sight, that it is being read. */
const readingHere = (): Reading | undefined => readings.find((set) => set.into === pieces.id);
let readingSeen: Reading | undefined;
const readingWords = (set: Reading): string => (set.files.length === 1 ? 'Reading the board...' : 'Reading the boards...');
/** How long they may take before it is told, in thousandths of a second: mostly they are there at once. */
const SLOW = 700;

/** What there is to tell of a set of boards, in words. */
function toldOf(set: Reading): string {
    const keys = new Map<string, string[]>();
    for (const { name, key } of set.keyless) keys.set(key, [...(keys.get(key) ?? []), name]);
    const was = (names: readonly string[]): string => (names.length === 1 ? 'was' : 'were');
    const them = (names: readonly string[]): string => (names.length === 1 ? 'it' : 'them');
    return [
        ...set.also,
        ...[...keys].map(([key, names]) => (names.length === 1 ? `${listed(names)} was saved without its key: here it is in ${key}.` : `${listed(names)} were saved without their key: here they are in ${key}.`)),
        ...set.not,
        set.away.length > 0 && `${listed(set.away)} ${was(set.away)} not added: the piece ${set.away.length === 1 ? 'it was' : 'they were'} for is put away.`,
        set.unread.length > 0 && `${set.unread.length === 1 ? listed(set.unread) : `${set.unread.length} boards`} ${was(set.unread)} not added: a part of this page could not be fetched. Check the connection, load the page again, and add ${them(set.unread)} then.`,
    ].filter(Boolean).join(' ');
}

/**
 * A set of boards is over with, read or let go of: the parts are on show, and what there is to tell is told, under the bar
 * that Add is in (on a narrow window the toolbar is under the lanes, out of sight from there). What was told before they
 * were given goes; what has been told since stays, and is told first.
 */
function setOver(set: Reading, last = ''): void {
    set.over = true;
    readings.splice(readings.indexOf(set), 1);
    const arr = piece(), words = [toldOf(set), last].filter(Boolean).join(' ');
    if (arr) loadPictures(arr);
    if (told === set.before) told = null;
    else if (told !== null && told.where === 'start' && arr !== null) told = { ...told, where: 'file' };
    if (words !== '') told = { where: topOf(arr), text: [told?.text, words].filter(Boolean).join(' '), refused: told?.refused === true || set.not.length + set.away.length + set.unread.length > 0 };
    if (set.added.length > 0 || words !== '') say([...set.added.map((name) => `"${name}" is added.`), words].filter(Boolean).join(' '));
    render();
    if (set.added.length > 0) carryOn();
}

/** Undo, pressed while boards are being read for the piece, lets go of those that are not in it yet, and takes back nothing else. */
function letGoOf(set: Reading): void {
    const names = set.files.slice(set.at).map((file) => file.name);
    set.stop();
    setOver(set, `${listed(names)} ${names.length === 1 ? 'is' : 'are'} not added.`);
}

/**
 * Bring each file's board in as a part, in the order the files are given (a file chooser gives them in an order of its
 * own). Each part added is said. What was not added is told, with why, and so is anything else that changed (a piece
 * that takes a tune's time).
 */
async function readSet(set: Reading): Promise<void> {
    const away = (): boolean => pieces.id !== set.into;
    for (; set.at < set.files.length; set.at += 1) {
        const file = set.files[set.at];
        const full = (): boolean => !away() && (piece()?.parts.length ?? 0) >= PARTS_MOST;
        const noRoom = `"${file.name}" was not added: this page takes up to ${PARTS_MOST} parts in a piece.`;
        const saved = await pieceIn(file);
        if (set.over) return;
        // A saved piece is not a board. With nothing on the page yet, one given on its own is opened, as Open would
        // open it; otherwise it is left alone and what to do with it is said.
        if (saved !== null) {
            if (set.files.length > 1 || piece() !== null) { set.not.push(`"${file.name}" is a saved piece, not a board. Open it on its own, with Open.`); continue; }
            openRead(file.name, saved);
            continue;
        }
        // A piece that is full already takes no board: the file is not read as one.
        if (full()) { set.not.push(noRoom); continue; }
        // Not fetched for the first, it is not waited for again for each of the others.
        const reader = set.unread.length > 0 ? undefined : await boardReader();
        if (set.over) return;
        if (!reader) { set.unread.push(file.name); continue; }
        const read = await reader.readBoard(file).catch((error) => {
            console.error('A board could not be read:', error);
            return { ok: false as const, why: `"${file.name}" could not be read.` };
        });
        if (set.over) return;
        if (read.ok === false) { set.not.push(read.why); continue; }
        if (away()) { set.away.push(file.name); continue; }
        // The room is counted again once the file is read: a copy made while it was being read may have taken the last
        // place, and the part would have been a ninth.
        if (full()) { set.not.push(noRoom); continue; }
        const edit = addPart(piece(), read.resource, { file: read.file, on: new Date().toISOString(), pieceId: pieces.id });
        if (edit.ok === false) { set.not.push(`"${file.name}" was not added. ${edit.why}`); continue; }
        const { name } = edit.arr.parts[edit.arr.parts.length - 1];
        set.added.push(name);
        if (edit.note) set.also.push(edit.note);
        // What the board holds that a part does not take is said, not left to be missed later.
        if (read.pictures > 0) set.also.push(`"${file.name}" has ${read.pictures === 1 ? 'a picture on it that is not played, so it is' : `${read.pictures} pictures on it that are not played, so they are`} no part of its music: a part is the music, shown with its cards, and ${read.pictures === 1 ? 'the picture is' : 'the pictures are'} not in the piece.`);
        if (read.unread > 0) set.also.push(`How long ${read.unread === 1 ? `a card on "${file.name}" is held could not be read, so it is` : `${read.unread} of the cards on "${file.name}" are held could not be read, so they are`} not in the part.`);
        if (read.keyHere !== undefined) set.keyless.push({ name, key: keyName(read.keyHere) });
        // What the file says that this version cannot do is not changed for it with nothing said.
        if (read.keyNot !== undefined) set.also.push(`"${file.name}" was saved in a key this version does not have: here it is in ${keyName(read.keyNot)}.`);
        if (read.soundHere !== undefined) set.also.push(`"${file.name}" was saved with a sound this version does not have: here its sound is ${read.soundHere}.`);
        pieces.put(edit.arr);
    }
    setOver(set);
}

// ---- A piece's own file ----

/** What a file has to say as a saved piece: one this page can open, or one that says it is a piece and cannot be opened here. Null for any other file. */
async function pieceIn(file: File): Promise<ReturnType<typeof readPiece> | null> {
    if (file.size > PIECE_FILE_MOST) return null;
    try {
        const read = readPiece(await file.text());
        return read.ok === true || read.what === 'newer' || read.what === 'damaged' ? read : null;
    } catch {
        return null;
    }
}

/** A file that is not opened, and why. */
function notOpened(name: string, why: string): void {
    tell({ where: piece() ? 'file' : 'start', text: `"${name}" was not opened. ${why}`, refused: true });
    say(told.text);
    render();
}

/** Open a file as a saved piece. */
async function openNow(file: File): Promise<void> {
    if (file.size > PIECE_FILE_MOST) { notOpened(file.name, 'It is too large to be a piece.'); return; }
    let text: string;
    try {
        text = await file.text();
    } catch {
        notOpened(file.name, 'It could not be read.');
        return;
    }
    openRead(file.name, readPiece(text));
}

/**
 * Open a saved piece, once its file has been read, in place of the one on show. It is a step like any other: Undo brings
 * back the piece it took the place of. A file that is not a piece this page can show is not opened in part: why is told,
 * and the piece on show is as it was. Anything the file held that was left out is told too.
 */
function openRead(name: string, read: ReturnType<typeof readPiece>): void {
    const was = piece();
    if (read.ok === false) { notOpened(name, read.what === 'board' ? `${read.why} Add it with "Add".` : read.why); return; }
    const why = notShown(read.piece);
    if (why !== null) { notOpened(name, why); return; }
    letGoOfPiece();
    // It is another piece from here on, but for the one on show opened again from its own file.
    const again = sameAs(was, read.piece);
    if (again) pieces.filed(read.piece); else pieces.opening(read.piece);
    const shown = [...read.notes, ...(was !== null && !again ? [putAway(was, read.piece, 'Undo').text] : [])].join(' ');
    commit(read.piece, `"${read.piece.title}" is open.`, shown === '' ? null : { where: 'file', text: shown, refused: false }, was === null ? 'play' : undefined);
}

/**
 * Save the piece as a file of its own, given to the device as a download. Everything the piece is made of is in it,
 * so it opens on another device with none of the boards its parts came from.
 */
function saveNow(): void {
    const arr = piece();
    if (!arr) return;
    const name = pieceFileName(arr);
    handOver(new Blob([writePiece(arr, new Date().toISOString())], { type: 'application/json' }), name);
    pieces.filed(arr);
    tell({ where: 'file', text: `Saved in this device's downloads as "${name}". It opens on another device too.`, refused: false });
    say(told.text);
    render();
}

save.addEventListener('click', (e) => { if (!secondPress(e)) saveNow(); });
openPiece.addEventListener('click', () => opener.click());
openFirst.addEventListener('click', () => opener.click());
opener.addEventListener('change', () => {
    const file = opener.files?.[0];
    // The same file may be opened again, after a change that is not wanted.
    opener.value = '';
    if (file) bringing = bringing.then(() => openNow(file));
});
// A new piece: the one on show is put away, and the page is as it is before any board is added. It is a step: Undo
// brings the piece back, on this page and when it is next come back to, so nothing is asked first.
fresh.addEventListener('click', (e) => {
    const was = piece();
    if (secondPress(e) || !was) return;
    letGoOfPiece();
    commit(null, 'A new piece: add a board to begin it.', putAway(was, null, 'Undo'));
});

/** What is being brought in or opened, one after another: boards wait for a piece that is being opened, and the other way round. */
let bringing: Promise<void> = Promise.resolve();
function bring(files: readonly File[]): Promise<void> {
    const here = readingHere();
    if (here) {
        here.files.push(...files);
        if (here.slow) render();
        return bringing;
    }
    let stop = (): void => {};
    const stopped = new Promise<void>((resolve) => { stop = resolve; });
    const set: Reading = { files: [...files], at: 0, into: pieces.id, before: told, added: [], also: [], keyless: [], not: [], unread: [], away: [], slow: false, over: false, stop };
    readings.push(set);
    const read = (): Promise<void> => readSet(set).catch((error) => {
        console.error('The boards could not be read:', error);
        if (!set.over) letGoOf(set);
    });
    bringing = bringing.then(() => (set.over ? undefined : Promise.race([read(), stopped])));
    // Undo lets go of them from now on.
    showOff(undo);
    setTimeout(() => {
        if (set.over) return;
        set.slow = true;
        if (set === readingHere()) say(readingWords(set));
        render();
    }, SLOW);
    return bringing;
}

addFirst.addEventListener('click', () => chooser.click());
addMore.addEventListener('click', () => {
    if (!isOff(addMore)) { chooser.click(); return; }
    // Why not is shown, under the bar: a button that only looked off would leave a teacher to guess.
    tell({ where: 'file', text: `This page takes up to ${PARTS_MOST} parts in a piece. Take one out to add another.`, refused: true });
    say(told.text);
    render();
});
chooser.addEventListener('change', () => {
    const files = [...(chooser.files ?? [])];
    // The same file may be chosen again: a round is one board twice.
    chooser.value = '';
    if (files.length > 0) void bring(files);
});
/** What is told when the example opens: which song it is, and what each of its five groups does. */
const EXAMPLE_TOLD = `"${SONG_TITLE}" is open, an example of five parts: the melody, its long notes and the chords go through it twice, claps answer in the first verse, and stamps come in for the second.`;
/** What the Example tile opens, and what is told of it. (The tests put the piece they are run on in its place: see the hook.) */
let exampleOf = (): { readonly opens: Arrangement; readonly says: string } => ({ opens: songArrangement(pieces.id), says: EXAMPLE_TOLD });
example.addEventListener('click', () => { const { opens, says } = exampleOf(); commit(opens, says, null); });

// A file dragged onto the page is a board to add, wherever on the page it is let go. Left to the browser, it would be
// opened in this tab, and the piece would be gone with the page. While something is open over the page, it is not taken.
const carriesFiles = (e: DragEvent): boolean => [...(e.dataTransfer?.types ?? [])].includes('Files');
document.addEventListener('dragover', (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = isUnder() ? 'none' : 'copy';
});
document.addEventListener('drop', (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length > 0 && !isUnder()) void bring(files);
});

// ---- Leaving ----

/** The page's own question has been answered "Leave": the browser is not to ask again on the way out. */
let leaving = false;
/**
 * What leaving would lose, in the words the page asks with; null where it loses nothing that has not been told: every
 * piece there has been is kept on this device, or is as it was last saved or opened, and no board is on its way into one.
 * Then nothing is asked, by the page or by the browser.
 */
function losing(): string | null {
    const lost = pieces.losing(), unread = readings.flatMap((set) => set.files.slice(set.at).map((file) => file.name));
    const words = [
        lost !== null && (lost.by === null
            ? `This device could not keep the piece, and it ${lost.saved ? 'has changed since it was last saved' : 'has not been saved'}. It is lost when you leave. To keep it, stay and press Save.`
            : `"${lost.title}" is put away, and this device could not keep it. It is lost when you leave. To keep it, stay, press ${lost.by} until it is as you left it, and press Save.`),
        unread.length > 0 && (unread.length === 1
            ? `${listed(unread)} is still being read, and is not in the piece yet. It is not added if you leave now.`
            : `${listed(unread)} are still being read, and are not in the piece yet. They are not added if you leave now.`),
    ].filter(Boolean);
    return words.length === 0 ? null : words.join(' ');
}
back.addEventListener('click', (e) => {
    const lost = losing();
    if (lost === null) return;
    e.preventDefault();
    // The piece is not left playing under the question.
    if (playing) { pause(); render(); }
    askSays.textContent = lost;
    ask.returnValue = '';
    ask.showModal();
});
// Staying needs nothing done: the dialog, closing, gives the focus back to the way back, which had it.
ask.addEventListener('close', () => {
    if (ask.returnValue !== 'leave') return;
    leaving = true;
    location.href = back.href;
});
// Left any other way (the page loaded again, its tab closed, the browser's own Back), the browser asks, in its own
// words, where the piece would be lost.
window.addEventListener('beforeunload', (e) => {
    if (leaving || losing() === null) return;
    e.preventDefault();
    e.returnValue = '';
});
/**
 * A piece may be open in two tabs, and be gone on with in one of them. This one, come back to, is loaded again then, to
 * show what is kept now: changed as it is, there would be two pieces of the one (pieces.ts). Not while it plays, nor where
 * something would be lost by it, what is part-typed in a box among it: then it is left as it is, and what becomes of the
 * two is told at the next change. Nor while its Export sheet is open: what that shows, and the file it may be making, are
 * of the piece as this tab has it. It is looked at again as the sheet is shut.
 */
function catchUp(): void {
    const box = boxOf(document.activeElement);
    if (!playing && !exportOpen() && pieces.behind && losing() === null && !(box && typedIn(box))) location.reload();
}
/** Whether the Export sheet is open over the page. */
const exportOpen = (): boolean => document.querySelector('dialog.ens-export') !== null;
/** A moment after the page is come back to: a file chosen in the device's own chooser is given as its window shuts, and is to be taken first. */
const CAUGHT_UP_AFTER = 400;
let soon = 0;
/** Once, after the last: the browser says twice that a page is come back to (in sight, and with the focus), and one that asks twice to be loaded is sent for twice. */
const catchUpSoon = (): void => { clearTimeout(soon); soon = window.setTimeout(catchUp, CAUGHT_UP_AFTER); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') catchUpSoon(); });
window.addEventListener('focus', catchUpSoon);
// Come back to with the browser's own Back, the page may be just as it was left, and not loaded again. Leaving it is then
// asked about afresh, and another page may have been at work since. And where a board waits to be taken as a part, or a part
// to be brought up to date, it is loaded again for that: the browser stopped the page it was sent to.
window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    leaving = false;
    if (boardWaits() || partSentBack() !== null) location.reload();
    else catchUp();
});

// Test builds only: a look at the piece on show (production builds drop this; build.spec checks).
if (import.meta.env.MODE === 'test') {
    (window as unknown as { __seesongTest: unknown }).__seesongTest = {
        ensemble: {
            /** The arrangement on show, and the beat. */
            piece: () => piece(),
            beat: () => beat,
            /** How many steps Undo can take back, and how many Redo can do again. */
            steps: () => ({ undo: pieces.undo, redo: pieces.redo }),
            /** Put an arrangement on the page as it is given: a piece no step here would make, to see what the page does with one. */
            put: (arr: Arrangement) => commit(arr, 'A piece is put on the page.', null),
            /**
             * From here on the Example tile opens the piece the tests are run on (arrangement-demo.ts): four parts over
             * eight beats, each in a different state on beats five and six. It was the page's example until the song
             * took its place, and is opened by the same press, so what is tested of the press is tested still.
             */
            fixture: () => {
                exampleOf = () => ({ opens: demoArrangement(pieces.id), says: 'An example piece of four parts is open: a drum that repeats, a tune, bells that come in on beat five, and fruit that finish after beat four.' });
            },
            /** Whether the piece is playing, and which count of its count-in it is on. */
            playing: () => ({ playing, counting }),
            /** Whether the sound of the piece on show is worked out, so that Play has it at once; and whether Play is waiting for it. */
            sound: () => ({ ready: ahead.ready, coming }),
            /** What is heard when the piece plays: every part (null), one alone, or all but one. */
            hear: () => hear,
            /**
             * What was last given to be heard: which giving it was (the first is 1), the beat it was from, where in
             * the piece its sound starts (in beats: not a whole beat where it carried on from a change), what was
             * chosen to be heard, how long it is, its very first sample, when its beats fall, and how loud it is in each
             * beat of the piece from there (the largest sample in the beat; the count-in's beats first, numbered from
             * minus the count-in).
             */
            played: () => {
                if (!lastPlayed) return null;
                const { plan, hear: heard, nth } = lastPlayed;
                const rate = 44100;
                const peak = (from: number, to: number): number => {
                    let most = 0;
                    for (let i = Math.max(0, Math.round(from * rate)); i < Math.min(plan.samples.length, Math.round(to * rate)); i++) most = Math.max(most, Math.abs(plan.samples[i]));
                    return most;
                };
                const starts = [...plan.counts.map((c, i) => ({ beat: i - plan.counts.length, at: c.at })), ...plan.beats];
                return {
                    nth, from: plan.from, into: plan.into, hear: heard, seconds: plan.samples.length / rate, ends: plan.ends, first: plan.samples[0] ?? 0,
                    beats: starts.map((b, i) => ({ beat: b.beat, at: b.at, peak: peak(b.at, i + 1 < starts.length ? starts[i + 1].at : plan.ends) })),
                };
            },
            /** Resolves once the pictures of the piece on show are in and it is drawn with them. */
            ready: () => pictures,
            /** Resolves once every file given to the page so far has been read. */
            brought: () => bringing,
            /** Whether the piece on show is kept on this device, and whether it is as it was last saved or opened. */
            kept: () => ({ here: pieces.kept, onFile: pieces.onFile }),
            /** What the timeline shows now, as a picture. */
            shown: () => canvas.toDataURL('image/png'),
            /**
             * What a video of the piece should be, for a file that was made to be put beside: its picture at each of
             * `beats` as a PNG (below 0 is the count-in; the piece's length is its end), painted by what paints the
             * video's frames; and the sound it is made from, as a WAV file in base64, with how long it runs. `hear` is
             * what the video lets be heard. Null with no piece.
             */
            film: async (heard: Hear, beats: readonly number[]) => {
                const arr = piece();
                if (arr === null) return null;
                const [{ painterOf }, { encodeWav }, { SAMPLE_RATE, clamp }] = await Promise.all([import('./make-video'), import('../audio/wav.mjs'), import('../exercises/sound')]);
                const { canvas: film, paint } = await painterOf(arr, heard, new AbortController().signal);
                const pictures = beats.map((b) => { paint(b); return film.toDataURL('image/png'); });
                const { samples, seconds } = ahead.mixer(arr).mix(heard);
                const bytes = encodeWav(clamp(samples), SAMPLE_RATE);
                let text = '';
                for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                return { pictures, seconds, wav: btoa(text) };
            },
            /**
             * What a PDF of the piece should be, for a file that was made to be put beside: each of its pages as a PNG, drawn
             * by what draws the file's own. `of` is the part whose pages they are, or null for the whole piece's. Null with
             * no piece.
             */
            paper: async (of: string | null) => {
                const arr = piece();
                if (arr === null) return null;
                const [{ printerOf }, { sheetsOf }] = await Promise.all([import('./make-paper'), import('./paper')]);
                const sheets = sheetsOf(arr, of), { canvas: paper, print } = await printerOf(arr, sheets, new AbortController().signal);
                return sheets.map((sheet) => { print(sheet); return paper.toDataURL('image/png'); });
            },
            /** How wide a beat's column is drawn, and whether that is what fits the piece in the window. */
            zoom: () => ({ column, fitted }),
            /**
             * Where beat `b` (0 first) of lane `lane` (0 at the top) is on the page, in the page's pixels: its column's left
             * and width, its lane's top and height, and where its card would be. Null with no piece.
             */
            cell: (lane: number, b: number) => {
                if (!drawn) return null;
                const g = partsGeometryOf(drawn.width, drawn.height, drawn.frame);
                const area = g.areas[lane];
                if (!area) return null;
                const box = canvas.getBoundingClientRect();
                const c = columnOf(g, area, b), card = cardRectOf(g, area, b);
                const dx = box.left - scroller.scrollLeft, dy = box.top;
                return { x: c.x + dx, width: c.width, top: area.rect.y + dy, height: area.rect.height, card: { x: card.x + dx, y: card.y + dy, side: card.width }, ruler: g.ruler };
            },
        },
    };
}

/** What is said to a reader as the page opens, where nothing is told: the piece itself shows whoever sees it that it is there. */
let greeting = '';
// What was on this page when it was last left is on it again.
(() => {
    const why = pieces.find();
    const arr = piece(), before = pieces.before;
    if (arr !== null) {
        loadPictures(arr);
        greeting = `"${arr.title}", as you left it on this device.`;
    } else if (why !== null) {
        told = { where: 'start', text: `The piece kept on this device from last time could not be opened. ${why} It is still on this device.`, refused: true };
    } else if (before !== null) {
        told = putAway(before, null, 'Undo');
    }
})();

/** What is told of the piece as it was found. */
const found = told;

/** The part that this tab last opened on its own page, as that page has it; null for none. */
function partInTab(): PartOpen | null {
    let text: string | null = null;
    try { text = sessionStorage.getItem(OPEN_KEY); } catch { /* storage refused: nothing was opened */ }
    const read = text === null ? null : readOpen(text);
    return read?.ok ? read.open : null;
}
/** The same while it is on its way back from there, waiting to be brought up to date. */
function partSentBack(): PartOpen | null {
    const open = partInTab();
    return open?.back ? open : null;
}
/** The part that has just come back: the focus goes to its lane's head, from where its settings open. */
let cameTo: string | null = null;
/**
 * A part that has come back (Update, on its Create page) has the music it has now, once: a step, so Undo gives it back
 * what it had. It is told under the bar, beside Undo, with whatever there is to know of the part now that there was not
 * before (that the piece ends before the part does, say). Where the piece on show has not got the part, or has it as another
 * tab has changed it since, nothing is put in its place. Its board stays in the tab's storage, for whoever goes back to that
 * page.
 */
(() => {
    const open = partSentBack();
    if (open === null) return;
    const was = piece(), edit = bringBack(was, open);
    try { sessionStorage.setItem(OPEN_KEY, writeOpen(cameBack(open, edit?.ok === true))); } catch { /* it was read from there, and is no longer now */ }
    // A piece kept here that could not be opened is told first, as it is before a board that was sent (below).
    const first = told?.refused ? `${told.text} ` : '';
    const tells = (text: string, refused: boolean): void => { told = { where: topOf(was), text: first + text, refused: refused || first !== '' }; };
    const back = 'Your browser\'s Back goes to its board.';
    if (edit === null) {
        tells(`${partChanged(was, open) === null ? `"${open.name}" is not in this piece any more, so nothing was changed.` : `"${open.name}" has been changed here since it was opened, so it was left as it is.`} ${back}`, true);
        return;
    }
    if (edit.ok === false) { tells(`"${open.name}" is as it was. ${edit.why} ${back}`, true); return; }
    const part = edit.arr.parts.find((p) => p.id === open.id)!;
    cameTo = part.id;
    if (edit.arr === was) { tells(`Nothing in "${part.name}" was changed.`, false); return; }
    pieces.put(edit.arr);
    loadPictures(edit.arr);
    const knew = findingsOf(was!).map((f) => f.message);
    const news = findingsOf(edit.arr).filter((f) => f.parts.includes(part.id) && !knew.includes(f.message)).map((f) => f.message);
    tells([`"${part.name}" is as you changed it in ${SECTION_NAMES[madeIn(part)]}.`, edit.note, ...news].filter(Boolean).join(' '), false);
})();

/** Whether a board sent from a Create page is on the device still. */
function boardWaits(): boolean {
    try { return localStorage.getItem(SENT_KEY) !== null; } catch { return false; }
}
/**
 * A board sent from a Create page ("Use in Ensemble") is taken as a part, once: into the piece on show, or as the
 * first part of a new one. It is a step, so Undo takes it out again. What waited is taken off the device whether or
 * not it could be used, so a board that could not be is not offered again each time the page opens: why is told.
 */
(() => {
    let text: string | null = null;
    try {
        text = localStorage.getItem(SENT_KEY);
        if (text !== null) localStorage.removeItem(SENT_KEY);
    } catch { /* storage refused: nothing was sent */ }
    if (text === null) return;
    const was = piece();
    // A piece kept here that could not be opened is told first: this board is not to be taken for what became of it. So is
    // a part that has just been brought up to date.
    const had = told !== null && (told.refused || told !== found) ? told : null;
    const first = had === null ? '' : `${had.text} `;
    const refuse = (why: string): void => { told = { where: was ? 'file' : 'start', text: `${first}The board from Create was not added${why}`, refused: true }; };
    const read = readSent(text);
    if (read.ok === false) { refuse(`. ${read.why}`); return; }
    if ((was?.parts.length ?? 0) >= PARTS_MOST) { refuse(`: a piece has up to ${PARTS_MOST} parts. Take one out, and send it again.`); return; }
    const edit = addPart(was, read.resource, { on: read.sent, pieceId: pieces.id });
    if (edit.ok === false) { refuse(`. ${edit.why}`); return; }
    pieces.put(edit.arr);
    loadPictures(edit.arr);
    const name = edit.arr.parts[edit.arr.parts.length - 1].name;
    // The teacher's own, a card of another page, or one whose length could not be read.
    const pictures = read.pictures === 0 ? '' : ` ${read.pictures === 1 ? 'A picture on it could not be read as a card, so it is' : `${read.pictures} pictures on it could not be read as cards, so they are`} not in the piece.`;
    told = {
        where: 'file', refused: had?.refused ?? false,
        text: `${first}"${name}" is added: a copy of your board.${edit.note ? ` ${edit.note}` : ''}${pictures}`,
    };
})();
say(told?.text ?? greeting);
render();
// (Without the page being moved for it: what is told is at the top.)
if (cameTo !== null) heads.querySelector<HTMLElement>(`[data-key="${CSS.escape(`pick:${cameTo}`)}"]`)?.focus({ preventScroll: true });
takeEnsembleTab();
injectVercelAnalytics();
