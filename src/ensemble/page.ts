// The Ensemble page (ensemble/index.html): one piece of several parts.
//
// The lanes of a video have two uses (src/music/arrangement.ts). This page is the second: independent parts played at
// the same time by different groups, each lane a different part. A part is a board made in Rhythm, Pitch or Notation
// and saved; here its music is brought in as a copy, and the board is never written to. Nothing on this page is a step
// of those sections, and none of them needs it.
//
// The page is three places that work together (the owner, 28 December 2026):
//
//   - a toolbar: the piece's name, Undo and Redo, adding a board, the beat shown (To the start, Back a beat, Next
//     beat), the tempo, the bars, and how much of the piece is in view;
//   - the timeline, across the page: every part a lane, every beat a column down them all, under one ruler. It is the
//     piece as its video will draw it (src/lanes/draw.ts, drawParts), on one line. Each lane has a head at its left with
//     the part's name and the picture of how it is shown;
//   - one inspector, for the part whose lane is chosen: its settings are not on the page until it is. On a narrow window
//     it is a sheet over the foot of the page, which can be put away.
//
// The piece is an arrangement, and every change to it is one of the steps in src/teach/arrangement-edit.ts: each gives
// a new arrangement, whole and valid, or says why not. So the page holds nothing of its own about the music. It keeps
// the arrangements it has shown, for Undo and Redo; the beat it is showing; which part is chosen; and its zoom.
//
// What was done is said for a screen reader, each time. What has nothing else to show for it (a step that was refused,
// or something else that changed with it) is also shown, beside the control that was used, until the next thing is done.
//
// This stage is the layout and the timeline. Hearing the piece, saving it and making its videos are the next ones.

import { inject as injectVercelAnalytics } from '@vercel/analytics';
import { drawParts, partHue, partsGeometryOf, partsShapeOf, type PartsFrame } from '../lanes/draw';
import { BAND, beatAt, cardRectOf, columnOf, partsSizeFor, type PartsFit, type PartsShape } from '../lanes/layout';
import { cardPicture, lanePicture, lanePictureUrl, loadLanePictures } from '../lanes/pictures';
import { ARRANGEMENT_LIMITS, findingsOf, lengthOf, type Arrangement, type Part, type WhenShorter } from '../music/arrangement';
import { lanesOfPiece, partAt } from '../teach/arrangement';
import { demoArrangement } from '../teach/arrangement-demo';
import {
    NAME_MOST, TIMES, TITLE_MOST, WHEN_WORDS, addPart, duplicatePart, fromWords, kindWords, movePart, removePart, renamePart, sameLane, setEntry, setShown, setTempo,
    setTime, setTitle, setWhenShorter, shownChoices, timeFixedBy, type Edit,
} from '../teach/arrangement-edit';
import { createOf, type Section } from '../teach/place';
import { cardsOfPiece, frameOf } from './frame';
import { readBoard } from './read-board';

/** The parts this page takes in a piece. The arrangement itself takes more; past eight, a lane is too low to read across a room. */
export const PARTS_MOST = 8;
const BACKGROUND = '#ffffff';
const LOOK = { background: BACKGROUND, card: cardPicture, icon: (section: Section) => lanePicture(section) };

/** A lane's height on the timeline, in the page's pixels: lower on a narrow window. The ruler is sized with it. */
const LANE = { wide: 112, narrow: 96, ruler: 34 } as const;
/** A beat's column on the timeline: the narrowest and the widest it is drawn, and how much a press of the zoom changes it. */
const COLUMN = { least: 36, most: 160, step: 1.25, start: 96 } as const;
const narrow = (): boolean => window.matchMedia('(max-width: 700px)').matches;

// ---- What the page holds ----

/** Every arrangement the page has shown, the first with no piece yet; `at` is the one on show. */
const history: (Arrangement | null)[] = [null];
let at = 0;
/** The beat on show: -1 before the first. */
let beat = -1;
/** The part whose inspector is open, and the part whose menu is, by id. */
let chosen: string | null = null;
let menuFor: string | null = null;
/** How wide a beat's column is; and whether it is whatever fits the whole piece into the window. */
let column: number = COLUMN.start;
let fitted = true;
/** Names this session's piece for good: a piece begun here is given it. */
const pieceId = `piece-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
const piece = (): Arrangement | null => history[at];

/** What is shown beside a control until the next thing is done: `where` is the toolbar ('piece') or a part's id (its inspector). */
interface Told { readonly where: string; readonly text: string; readonly refused: boolean }
let told: Told | null = null;

// ---- Making elements ----

type Kid = Node | string | null | false | undefined;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Readonly<Record<string, string | number | boolean>> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
        if (value === false) continue;
        if (name === 'class') node.className = String(value);
        else if (name === 'text') node.textContent = String(value);
        else node.setAttribute(name, value === true ? '' : String(value));
    }
    for (const kid of kids) if (kid !== null && kid !== false && kid !== undefined) node.append(kid);
    return node;
}

/** A place where something is told beside a control (`told`): empty and out of sight until it is. */
const toldAt = (place: string): HTMLParagraphElement => el('p', { class: 'ens-told', 'data-told': place, hidden: true });
let fields = 0;
/**
 * A control under its name. The name is a label for the control and not round it: a label round a list of choices
 * would be read with every choice in it.
 */
function field(name: string, control: HTMLElement, cls = ''): HTMLDivElement {
    if (control.id === '') control.id = `ens-field-${++fields}`;
    return el('div', { class: `ens-field ${cls}`.trim() }, el('label', { for: control.id, text: name }), control);
}

// ---- The page's own elements, made once ----

const main = document.getElementById('ens')!;
const back = el('a', { class: 'ens-button ens-back', href: '/', text: 'Menu', 'aria-label': 'Back to the start menu' });
const title = el('input', { type: 'text', maxlength: TITLE_MOST, autocomplete: 'off', 'aria-label': 'Name of the piece', class: 'ens-title', 'data-key': 'title' });
const undo = el('button', { type: 'button', class: 'small', text: 'Undo' });
const redo = el('button', { type: 'button', class: 'small', text: 'Redo' });
const heading = el('h1', { tabindex: -1, text: 'Ensemble' });

const chooser = el('input', { type: 'file', accept: '.json,.seesong,application/json', multiple: true, hidden: true, 'aria-hidden': 'true', tabindex: -1 });
const addWords = 'Add a board';
const addFirst = el('button', { type: 'button', class: 'primary ens-add', text: addWords });
const addMore = el('button', { type: 'button', class: 'primary ens-add', text: addWords, 'data-key': 'add' });
const example = el('button', { type: 'button', class: 'ens-example', text: 'See an example piece' });

const start = el('section', { class: 'ens-start', 'aria-labelledby': 'ens-start-h' },
    el('h2', { id: 'ens-start-h', text: 'Start with a saved board' }),
    el('p', { text: 'Make a board in Rhythm, Pitch or Notation and save it. Add it here, then add another for each group. The boards themselves are not changed.' }),
    el('p', { class: 'ens-makers' }, ...(['rhythm', 'pitch', 'notation'] as const).map((s) => {
        const link = createOf(s);
        return el('a', { class: 'ens-button small', href: link.href, text: link.says });
    })),
    toldAt('start'),
    el('div', { class: 'ens-start-do' }, addFirst, example),
);

// The beat shown, the tempo, the bars, and the zoom.
// "To the start", not "Start": nothing here plays yet, and when something does this is not the button that starts it.
const first = el('button', { type: 'button', class: 'small', text: 'To the start', 'aria-label': 'To the start: before the first beat' });
const earlier = el('button', { type: 'button', class: 'small', text: 'Back a beat' });
const later = el('button', { type: 'button', class: 'small', text: 'Next beat' });
const where = el('p', { class: 'ens-beat', id: 'ens-beat' });
const tempo = el('input', { type: 'number', min: ARRANGEMENT_LIMITS.tempo.min, max: ARRANGEMENT_LIMITS.tempo.max, step: 1, inputmode: 'numeric', 'data-key': 'tempo' });
const metre = el('div', { class: 'ens-metre' });
const smaller = el('button', { type: 'button', class: 'small', text: '−', 'aria-label': 'Show more of the piece' });
const fit = el('button', { type: 'button', class: 'small', text: 'Fit', 'aria-label': 'Fit the whole piece in the window' });
const larger = el('button', { type: 'button', class: 'small', text: '+', 'aria-label': 'Show the piece larger' });

// The timeline: a head for each lane at the left, and the lanes themselves, which scroll under them.
const heads = el('div', { class: 'ens-heads' });
const canvas = el('canvas', { class: 'ens-canvas', role: 'img', 'aria-label': 'The piece: every part, beat by beat', 'aria-describedby': 'ens-now' });
/** A ring round the lane of the part chosen: what is being changed, which is not what is sounding (the playhead). */
const ring = el('div', { class: 'ens-lane-ring', hidden: true });
const sizer = el('div', { class: 'ens-sizer' }, canvas, ring);
const scroller = el('div', { class: 'ens-scroll', tabindex: 0, role: 'group', 'aria-label': 'The beats of the piece. Scroll to see more of it.' }, sizer);
const now = el('ul', { class: 'ens-visually-hidden', id: 'ens-now', 'aria-label': 'What each part does on this beat' });
const notes = el('ul', { class: 'ens-notes', 'aria-label': 'About this piece' });
const inspector = el('section', { class: 'ens-inspector', 'aria-label': 'The part chosen', hidden: true });
/** What was just done, for a screen reader: out of sight, since what a press can be seen to do needs no words on the page. */
const said = el('p', { class: 'ens-visually-hidden', id: 'ens-said', role: 'status', 'aria-live': 'polite' });

const work = el('div', { class: 'ens-work' },
    // One line of the toolbar on a wide window. On a narrow one the beat shown stays over the lanes, and the piece's
    // settings go under them, so the lanes are not pushed down the window (ensemble.css).
    el('div', { class: 'ens-controls' },
        el('div', { class: 'ens-transport', role: 'group', 'aria-label': 'Which beat is shown' }, first, earlier, later, where),
        el('div', { class: 'ens-settings' },
            field('Tempo', tempo, 'ens-tempo'),
            metre,
            el('div', { class: 'ens-zoom', role: 'group', 'aria-label': 'How much of the piece is in view' }, smaller, fit, larger),
        ),
    ),
    toldAt('piece'),
    el('div', { class: 'ens-timeline' }, heads, scroller),
    now,
    notes,
    inspector,
);

const ask = el('dialog', { class: 'ens-ask', 'aria-labelledby': 'ens-ask-h' },
    el('form', { method: 'dialog' },
        el('h2', { id: 'ens-ask-h', text: 'Leave this piece?' }),
        el('p', { text: 'The piece is on this page only. It is lost when you leave.' }),
        el('div', { class: 'actions' },
            el('button', { value: 'stay', class: 'primary', text: 'Stay here' }),
            el('button', { value: 'leave', text: 'Leave' }),
        ),
    ),
);

const tools = el('div', { class: 'ens-tools' }, el('div', { class: 'ens-undo', role: 'group', 'aria-label': 'Undo and redo' }, undo, redo), addMore);
main.append(el('div', { class: 'ens-bar' }, back, heading, title, tools), start, work, said, chooser, ask);

// ---- The timeline ----

/** What the timeline last drew, for finding a beat or a lane in it. */
let drawn: { readonly frame: PartsFrame; readonly width: number; readonly height: number } | null = null;

/** How the lanes are fitted into the timeline: the whole piece on one line, lanes of the page's height, their names beside them, a ruler over them. */
function fitOf(arr: Arrangement): PartsFit & { readonly band: number } {
    const band = narrow() ? LANE.narrow : LANE.wide;
    return { beats: lengthOf(arr), band, labels: false, ruler: Math.round((LANE.ruler * band) / BAND) };
}

/** The column at which the whole piece is as wide as the window, within what a column may be. */
function fittedColumn(shape: PartsShape, lanes: PartsFit & { readonly band: number }, beats: number): number {
    const room = scroller.clientWidth;
    if (room <= 0) return COLUMN.start;
    // The frame's width is what it has beside its columns, and a column for each beat.
    const beside = partsSizeFor(shape, lanes, COLUMN.most).width - beats * COLUMN.most;
    return Math.max(COLUMN.least, Math.min(COLUMN.most, (room - beside) / beats));
}

/** Draw the timeline: as much of it as is in the window, at the place it is scrolled to. */
function paint(): void {
    const arr = piece();
    const ctx = canvas.getContext('2d');
    if (!arr || !ctx) return;
    const lanes = fitOf(arr);
    const frame = frameOf(arr, beat, LOOK, lanes);
    const shape = partsShapeOf(frame);
    if (fitted) column = fittedColumn(shape, lanes, lengthOf(arr));
    const size = partsSizeFor(shape, lanes, column);
    const width = Math.ceil(size.width), height = Math.ceil(size.height);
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
    drawParts(ctx, width, height, frame);
    drawn = { frame, width, height };
    // The ring round the chosen part's lane, the whole length of it.
    const lane = arr.parts.findIndex((p) => p.id === chosen);
    ring.hidden = lane < 0;
    if (lane >= 0) {
        const rect = partsGeometryOf(width, height, frame).areas[lane].rect;
        ring.style.top = `${rect.y}px`;
        ring.style.height = `${rect.height}px`;
    }
}

/** Scroll the lanes so the beat on show is in the window. */
function keepInView(): void {
    if (!drawn || beat < 0) return;
    const g = partsGeometryOf(drawn.width, drawn.height, drawn.frame);
    if (g.areas.length === 0) return;
    const c = columnOf(g, g.areas[0], beat);
    const left = scroller.scrollLeft, room = scroller.clientWidth;
    if (c.x < left + 8) scroller.scrollLeft = Math.max(0, c.x - 48);
    else if (c.x + c.width > left + room - 8) scroller.scrollLeft = c.x + c.width - room + 48;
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
        // A window that has gone from narrow to wide, or back, has lanes of another height: their heads are made again
        // with them, or each head would stand beside the wrong lane until the next thing was done.
        const arr = piece();
        if (arr && fitOf(arr).band !== bandShown) render();
        else paint();
    });
}
scroller.addEventListener('scroll', paintSoon);
new ResizeObserver(paintSoon).observe(scroller);

/** The pictures of the piece on show, loading or loaded: the lanes are drawn again once they are in. */
let pictures: Promise<void> = Promise.resolve();
function loadPictures(arr: Arrangement): void {
    pictures = loadLanePictures(cardsOfPiece(arr)).then(() => { if (piece() === arr) paint(); });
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
    if (lane >= 0) choose(arr.parts[lane].id, `pick:${arr.parts[lane].id}`);
});

// ---- The lanes' heads, and a part's menu ----

/** Choose a part, opening its inspector; chosen already, it is let go and the inspector is put away. */
function choose(id: string | null, focus?: string): void {
    const arr = piece();
    chosen = id !== null && chosen !== id ? id : null;
    menuFor = null;
    told = null;
    const part = arr?.parts.find((p) => p.id === chosen);
    say(part ? `The settings of "${part.name}" are open.` : 'The settings are put away.');
    render(focus);
    // Its lane is brought into sight, clear of the inspector (the room the inspector takes is the head's scroll margin).
    if (part) heads.querySelector<HTMLElement>(`[data-part="${CSS.escape(part.id)}"]`)?.scrollIntoView({ block: 'nearest' });
}

/** A lane's head: the picture of how its part is shown, and its name. A press chooses the part, and opens its inspector. */
function headOf(arr: Arrangement, part: Part, index: number, section: Section | null, band: number): HTMLDivElement {
    const id = part.id;
    const isChosen = chosen === id;
    const icon = section ? el('img', { class: 'ens-head-icon', src: lanePictureUrl(section), alt: '' }) : el('span', { class: 'ens-head-icon' });
    const pick = el('button', {
        type: 'button', class: 'ens-head-pick', 'aria-pressed': isChosen ? 'true' : 'false', 'data-key': `pick:${id}`,
        'aria-label': `${part.name}: ${kindWords(part)}. ${isChosen ? 'Put its settings away' : 'Open its settings'}`,
    }, icon, el('span', { class: 'ens-head-name', text: part.name }));
    pick.addEventListener('click', () => choose(id, `pick:${id}`));
    // With the keyboard, a lane is moved from its head: Alt and an arrow up or down.
    pick.addEventListener('keydown', (e) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        move(arr, part, index, e.key === 'ArrowUp' ? -1 : 1, `pick:${id}`);
    });
    const head = el('div', { class: `ens-head${isChosen ? ' chosen' : ''}`, 'data-part': id }, pick);
    head.style.height = `${band}px`;
    head.style.setProperty('--lane', partHue(index));
    return head;
}

/**
 * A part's menu, in its inspector: its place among the lanes, a second copy of it, and taking it out. The button opens
 * a list; in the list the arrows go from one choice to the next, and Escape puts it away.
 */
function menuOf(arr: Arrangement, part: Part, index: number): HTMLDivElement {
    const id = part.id;
    const isOpen = menuFor === id;
    const button = el('button', { type: 'button', class: 'small ens-menu-button', 'aria-haspopup': 'menu', 'aria-expanded': isOpen ? 'true' : 'false', text: 'Move, copy or remove', 'data-key': `menu:${id}` });
    // Whether it is open is asked when it is pressed: a press elsewhere may have put it away since it was made.
    button.addEventListener('click', () => {
        const wasOpen = menuFor === id;
        menuFor = wasOpen ? null : id;
        render(wasOpen ? `menu:${id}` : `item:${id}:${index === 0 ? 'down' : 'up'}`);
    });
    const item = (key: string, words: string, off: boolean, act: () => void): HTMLButtonElement => {
        const b = el('button', { type: 'button', role: 'menuitem', class: 'ens-menu-item', text: words, disabled: off, 'data-key': `item:${id}:${key}` });
        b.addEventListener('click', act);
        return b;
    };
    const list = isOpen && el('div', { class: 'ens-menu', role: 'menu', 'aria-label': `For ${part.name}` },
        item('up', 'Move up', index === 0, () => move(arr, part, index, -1, `menu:${id}`)),
        item('down', 'Move down', index === arr.parts.length - 1, () => move(arr, part, index, 1, `menu:${id}`)),
        item('copy', 'Make a copy', arr.parts.length >= PARTS_MOST, () => {
            menuFor = null;
            apply(id, duplicatePart(arr, id), (a) => `"${part.name}" is copied as "${a.parts[index + 1].name}", in the lane under it.`, `menu:${id}`);
        }),
        item('remove', 'Remove', false, () => {
            menuFor = null;
            chosen = null;
            const without = removePart(arr, id);
            if (without === null) commit(null, `"${part.name}" is taken out. The piece has no parts now.`, null);
            else apply('piece', without, () => `"${part.name}" is taken out. Its board is as it was.`, 'add');
        }),
    );
    if (list) {
        list.addEventListener('keydown', (e) => {
            const items = [...list.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
            const i = items.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                menuFor = null;
                render(`menu:${id}`);
            }
        });
    }
    return el('div', { class: 'ens-menu-at' }, button, list);
}

/** Move a part a lane up or down: its place among the lanes and nothing else of it. */
function move(arr: Arrangement, part: Part, index: number, by: -1 | 1, focus: string): void {
    menuFor = null;
    const to = index + by;
    if (to < 0 || to >= arr.parts.length) { say(`"${part.name}" is ${by < 0 ? 'the top' : 'the bottom'} lane already.`); render(focus); return; }
    commit(movePart(arr, part.id, by), `"${part.name}" is lane ${to + 1} of ${arr.parts.length}.`, null, focus);
}

// A press anywhere else puts an open menu away. It is taken off the page where it stands and nothing else is made
// again: were the page made again here, the head or the button being pressed would be gone before the press was
// over, and the press would do nothing but put the menu away.
document.addEventListener('pointerdown', (e) => {
    if (menuFor === null || (e.target instanceof Element && e.target.closest('.ens-menu-at'))) return;
    menuFor = null;
    inspector.querySelector('.ens-menu')?.remove();
    inspector.querySelector('.ens-menu-button')?.setAttribute('aria-expanded', 'false');
});

// ---- The inspector ----

/** The settings of the part chosen: its name, the beat it comes in on, what it does when its music ends, and how it is shown. */
function inspectorOf(arr: Arrangement, part: Part, index: number): Node[] {
    const id = part.id;
    const name = el('input', { type: 'text', maxlength: NAME_MOST, value: part.name, autocomplete: 'off', 'data-key': `name:${id}` });
    name.addEventListener('change', () => apply(id, renamePart(arr, id, name.value), (a) => `It is called "${a.parts[index].name}" now.`));

    // Counted as a teacher counts: the piece's first beat is beat 1. A part written in bars comes in on a bar's first beat.
    const barred = part.music.bars && arr.time !== null;
    const comes = el('input', { type: 'number', min: 1, step: barred ? arr.time! : 1, value: part.entry.at + 1, inputmode: 'numeric', 'data-key': `at:${id}` });
    comes.addEventListener('change', () => {
        const value = Number(comes.value);
        apply(id, comes.value.trim() !== '' && Number.isInteger(value) ? setEntry(arr, id, value - 1) : { ok: false, why: 'A part comes in on a whole beat, from beat 1.' },
            (a) => (a.parts[index].entry.at === 0 ? `"${part.name}" comes in on the first beat.` : `"${part.name}" comes in on beat ${a.parts[index].entry.at + 1}.`));
    });

    const when = el('select', { 'data-key': `when:${id}` }, ...WHEN_WORDS.map((w) => el('option', { value: w.value, selected: part.entry.whenShorter === w.value, text: w.label })));
    when.addEventListener('change', () => {
        const to = WHEN_WORDS.find((w) => w.value === (when.value as WhenShorter));
        if (to) apply(id, setWhenShorter(arr, id, to.value), () => `"${part.name}": ${to.label.toLowerCase()}.`);
    });

    const choices = shownChoices(arr, part);
    const shown = el('select', { 'data-key': `shown:${id}` });
    const current = choices.findIndex((c) => sameLane(c.shown, part.shown));
    if (current < 0) shown.append(el('option', { value: '', selected: true, disabled: true, text: 'Cannot be shown as it is set' }));
    choices.forEach((c, i) => shown.append(el('option', { value: i, selected: i === current, text: c.label })));
    shown.addEventListener('change', () => {
        const choice = choices[Number(shown.value)];
        if (choice) apply(id, setShown(arr, id, choice.shown), () => `"${part.name}" is shown as ${choice.label.toLowerCase()}.`);
    });

    const close = el('button', { type: 'button', class: 'small ens-close', text: 'Close', 'aria-label': `Put the settings of ${part.name} away`, 'data-key': 'close' });
    close.addEventListener('click', () => choose(id, `pick:${id}`));
    const swatch = el('span', { class: 'ens-swatch' });
    swatch.style.background = partHue(index);
    const why = lanesOfPiece(arr).lanes[index].why;
    const all: (HTMLElement | null)[] = [
        el('div', { class: 'ens-insp-head' },
            el('div', { class: 'ens-insp-who' }, swatch, el('h2', { text: part.name }), el('p', { class: 'ens-kind', text: [kindWords(part), fromWords(part)].filter(Boolean).join('. ') })),
            el('div', { class: 'ens-insp-do' }, menuOf(arr, part, index), close),
        ),
        el('div', { class: 'ens-insp-fields' },
            field('Name', name),
            field('Comes in on beat', comes, 'ens-short'),
            field('When its music ends', when),
            field('Shown as', shown),
        ),
        toldAt(id),
        why !== undefined ? el('p', { class: 'ens-why', text: why }) : null,
    ];
    return all.filter((n): n is HTMLElement => n !== null);
}

// ---- Showing the piece ----

/** Which beat is on show, in words. */
const beatLabel = (arr: Arrangement): string => (beat < 0 ? `Before beat 1 of ${lengthOf(arr)}` : `Beat ${beat + 1} of ${lengthOf(arr)}`);

/** What each part does on the beat on show, in a sentence each. */
const beatWords = (arr: Arrangement): string => [`${beatLabel(arr)}.`, ...arr.parts.map((p) => `${p.name}: ${partAt(arr, p, beat).words}.`)].join(' ');

/** Show the arrangement on show, all of it: called after every change. `focus` is the control to put the focus on, by its key. */
function render(focus?: string): void {
    const arr = piece();
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const key = focus ?? active?.dataset.key;
    const inStart = active !== null && start.contains(active);

    start.hidden = arr !== null;
    work.hidden = arr === null;
    title.hidden = arr === null;
    tools.hidden = arr === null;
    heading.classList.toggle('ens-visually-hidden', arr !== null);
    undo.disabled = at === 0;
    redo.disabled = at === history.length - 1;
    // A piece undone back to nothing can be done again: its tools stay while there is anything to redo.
    if (arr === null && history.length > 1) tools.hidden = false;
    addMore.hidden = arr === null;

    if (arr !== null) {
        const length = lengthOf(arr);
        beat = Math.max(-1, Math.min(beat, length - 1));
        if (chosen !== null && !arr.parts.some((p) => p.id === chosen)) chosen = null;
        if (menuFor !== null && !arr.parts.some((p) => p.id === menuFor)) menuFor = null;

        // The toolbar.
        if (document.activeElement !== title) title.value = arr.title;
        if (document.activeElement !== tempo) tempo.value = String(arr.tempo);
        const fixed = timeFixedBy(arr);
        if (fixed) {
            // Its bars are a part's own: said, and not to be chosen.
            metre.replaceChildren(el('p', { class: 'ens-metre-says' }, el('strong', { text: `${arr.time} beats in a bar` }), ` as "${fixed.name}" is written`));
        } else {
            const pick = el('select', { 'data-key': 'time' }, ...TIMES.map((t) => el('option', { value: t ?? 'none', selected: arr.time === t, text: t === null ? 'No bars' : String(t) })));
            pick.addEventListener('change', () => {
                const t = pick.value === 'none' ? null : Number(pick.value);
                apply('piece', setTime(arr, t), () => (t === null ? 'The piece has no bars.' : `The piece has ${t} beats in a bar.`));
            });
            metre.replaceChildren(field('Beats in a bar', pick));
        }
        where.textContent = beatLabel(arr);
        first.disabled = beat < 0;
        earlier.disabled = beat < 0;
        later.disabled = beat >= length - 1;
        addMore.disabled = arr.parts.length >= PARTS_MOST;
        addMore.title = addMore.disabled ? `This page takes up to ${PARTS_MOST} parts in a piece.` : '';
        smaller.disabled = column <= COLUMN.least;
        larger.disabled = column >= COLUMN.most;
        fit.setAttribute('aria-pressed', fitted ? 'true' : 'false');

        // The lanes' heads, level with their lanes.
        const lanes = lanesOfPiece(arr).lanes;
        const fitNow = fitOf(arr);
        bandShown = fitNow.band;
        const over = el('div', { class: 'ens-heads-ruler' });
        over.style.height = `${fitNow.ruler ?? 0}px`;
        heads.replaceChildren(over, ...arr.parts.map((p, i) => headOf(arr, p, i, lanes[i].section, fitNow.band)));

        // The part chosen.
        const index = arr.parts.findIndex((p) => p.id === chosen);
        inspector.hidden = index < 0;
        inspector.replaceChildren(...(index < 0 ? [] : inspectorOf(arr, arr.parts[index], index)));
        if (index >= 0) inspector.style.setProperty('--lane', partHue(index));
        main.classList.toggle('ens-inspecting', index >= 0);

        // What each part does on the beat on show, for whoever cannot see the lanes; and what is worth knowing of the piece.
        now.replaceChildren(...arr.parts.map((p) => el('li', { text: `${p.name}: ${partAt(arr, p, beat).words}` })));
        notes.replaceChildren(...findingsOf(arr).map((f) => el('li', { text: f.message })));
        paint();
        smaller.disabled = column <= COLUMN.least;
        larger.disabled = column >= COLUMN.most;
    } else {
        // No piece: nothing of the last one is left on the page, in sight or out of it.
        chosen = null;
        menuFor = null;
        drawn = null;
        heads.replaceChildren();
        inspector.replaceChildren();
        inspector.hidden = true;
        ring.hidden = true;
        main.classList.remove('ens-inspecting');
    }

    // What is told beside a control, where its place is on the page now.
    const tell = told;
    for (const place of main.querySelectorAll<HTMLElement>('[data-told]')) {
        const here = tell !== null && place.dataset.told === tell.where;
        place.textContent = here ? tell.text : '';
        place.hidden = !here;
        place.classList.toggle('refused', here && tell.refused);
    }

    // The focus stays on what had it, or goes where the change says: a control made again has its key. What had it
    // and is now gone or out of sight gives it to the button that adds a board, or the page's name where that is off.
    const next = key ? main.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]:not(:disabled)`) : null;
    if (next) next.focus();
    else if (arr === null) { if (active !== null && (work.contains(active) || !document.body.contains(active))) addFirst.focus(); }
    else if (inStart || (active !== null && !document.body.contains(active))) (addMore.disabled ? scroller : addMore).focus();
}

// ---- Changing the piece ----

/** Say what was done, for a screen reader. */
const say = (text: string): void => { said.textContent = text; };

/** Whether two arrangements are the same piece in everything: the steps build them alike, so their text is the same. */
const sameAs = (a: Arrangement | null, b: Arrangement | null): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * A new arrangement on show: what was undone before it is forgotten, as a new step forgets it. `tell` is what is shown
 * beside a control with it (null: nothing, and what was shown before is taken away).
 */
function commit(next: Arrangement | null, words: string, tell: Told | null, focus?: string): void {
    // A step that leaves the piece as it was (a name typed again with a space after it) is no step: Undo would have
    // nothing to show for it.
    if (!sameAs(next, piece())) {
        history.splice(at + 1);
        history.push(next);
        at = history.length - 1;
        if (next) loadPictures(next);
    }
    told = tell;
    say([words, tell?.text].filter(Boolean).join(' '));
    render(focus);
}

/**
 * A step's result, made at `place` (the toolbar, or a part's id). Done: it is shown, and said; anything else that
 * changed with it is told there. Not done: why is told there, and nothing has changed (what was typed or chosen is put
 * back as it stands). A part's place is its inspector; where that is not open, it is told at the toolbar.
 */
function apply(place: string, edit: Edit, words: (arr: Arrangement) => string, focus?: string): void {
    const at_ = place === 'piece' || place === chosen ? place : 'piece';
    if (edit.ok === false) {
        told = { where: at_, text: edit.why, refused: true };
        say(edit.why);
        render(focus);
        return;
    }
    commit(edit.arr, words(edit.arr), edit.note ? { where: at_, text: edit.note, refused: false } : null, focus);
}

/** Undo and Redo: the arrangement before, or the one after. */
function step(to: number, words: string): void {
    at = to;
    const arr = piece();
    if (arr) loadPictures(arr);
    told = null;
    menuFor = null;
    say(words);
    render();
}

title.addEventListener('change', () => { const arr = piece(); if (arr) apply('piece', setTitle(arr, title.value), (a) => `The piece is called "${a.title}".`); });
tempo.addEventListener('change', () => {
    const arr = piece();
    if (!arr) return;
    const value = Number(tempo.value);
    apply('piece', tempo.value.trim() !== '' ? setTempo(arr, value) : setTempo(arr, NaN), (a) => `The tempo is ${a.tempo} beats a minute.`);
});
// What a box holds once it is left is what the piece has: a name or a tempo that was refused is put back.
for (const box of [title, tempo]) box.addEventListener('blur', () => { const arr = piece(); if (arr) box.value = box === title ? arr.title : String(arr.tempo); });
undo.addEventListener('click', () => { if (at > 0) step(at - 1, 'Undone.'); });
redo.addEventListener('click', () => { if (at < history.length - 1) step(at + 1, 'Done again.'); });
document.addEventListener('keydown', (e) => {
    // Escape puts the inspector away, and the focus goes back to its lane's head. An open menu takes the key first.
    if (e.key === 'Escape' && chosen !== null && menuFor === null && !ask.open && !e.defaultPrevented) {
        e.preventDefault();
        choose(chosen, `pick:${chosen}`);
        return;
    }
    // A box being typed in has its own undo.
    const typing = e.target instanceof HTMLInputElement && (e.target.type === 'text' || e.target.type === 'number');
    if (typing || ask.open || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey && at > 0) { e.preventDefault(); step(at - 1, 'Undone.'); }
    else if ((k === 'y' || (k === 'z' && e.shiftKey)) && at < history.length - 1) { e.preventDefault(); step(at + 1, 'Done again.'); }
});

/** Show another beat: the playhead, and the same in words for a screen reader. */
function show(to: number): void {
    const arr = piece();
    if (!arr) return;
    beat = Math.max(-1, Math.min(to, lengthOf(arr) - 1));
    told = null;
    menuFor = null;
    render();
    keepInView();
    say(beatWords(arr));
}
first.addEventListener('click', () => show(-1));
earlier.addEventListener('click', () => show(beat - 1));
later.addEventListener('click', () => show(beat + 1));

/** Make the beats' columns wider or narrower, or as wide as fits the whole piece in the window. */
function zoom(to: number | 'fit'): void {
    fitted = to === 'fit';
    if (to !== 'fit') column = Math.max(COLUMN.least, Math.min(COLUMN.most, to));
    render();
    keepInView();
    const whole = sizer.offsetWidth <= scroller.clientWidth + 1;
    say(fitted ? (whole ? 'The whole piece is in the window.' : 'The piece is as small as it is drawn, and is longer than the window: scroll to see the rest.') : `Each beat is ${Math.round(column)} wide.`);
}
smaller.addEventListener('click', () => zoom(column / COLUMN.step));
larger.addEventListener('click', () => zoom(column * COLUMN.step));
fit.addEventListener('click', () => zoom('fit'));

// ---- Bringing boards in ----

/**
 * Bring each chosen file's board in as a part, in the order chosen. Each part added is said. What was not added is told,
 * with why, and so is anything else that changed (a piece that takes a tune's time).
 */
async function bring(files: readonly File[]): Promise<void> {
    const added: string[] = [];
    const also: string[] = [];
    const not: string[] = [];
    for (const file of files) {
        const arr = piece();
        if (arr && arr.parts.length >= PARTS_MOST) { not.push(`"${file.name}" was not added: this page takes up to ${PARTS_MOST} parts in a piece.`); continue; }
        const read = await readBoard(file);
        if (read.ok === false) { not.push(read.why); continue; }
        const edit = addPart(piece(), read.resource, { file: read.file, on: new Date().toISOString(), pieceId });
        if (edit.ok === false) { not.push(`"${file.name}" was not added. ${edit.why}`); continue; }
        added.push(`"${edit.arr.parts[edit.arr.parts.length - 1].name}" is added.`);
        if (edit.note) also.push(edit.note);
        history.splice(at + 1);
        history.push(edit.arr);
        at = history.length - 1;
    }
    const arr = piece();
    if (arr) loadPictures(arr);
    const shown = [...also, ...not].join(' ');
    told = shown === '' ? null : { where: arr ? 'piece' : 'start', text: shown, refused: not.length > 0 };
    say([...added, shown].filter(Boolean).join(' '));
    render();
}

for (const button of [addFirst, addMore]) button.addEventListener('click', () => chooser.click());
chooser.addEventListener('change', () => {
    const files = [...(chooser.files ?? [])];
    // The same file may be chosen again: a round is one board twice.
    chooser.value = '';
    if (files.length > 0) void bring(files);
});
example.addEventListener('click', () => commit(demoArrangement(pieceId), 'An example piece of four parts is open: a drum that repeats, a tune, bells that come in on beat five, and fruit that finish after beat four.', null));

// ---- Leaving ----

back.addEventListener('click', (e) => {
    if (piece() === null) return;
    e.preventDefault();
    ask.returnValue = '';
    ask.showModal();
});
// Staying needs nothing done: the dialog, closing, gives the focus back to the way back, which had it.
ask.addEventListener('close', () => { if (ask.returnValue === 'leave') location.href = back.href; });

// Test builds only: a look at the piece on show (production builds drop this; build.spec checks).
if (import.meta.env.MODE === 'test') {
    (window as unknown as { __seesongTest: unknown }).__seesongTest = {
        ensemble: {
            /** The arrangement on show, and the beat. */
            piece: () => piece(),
            beat: () => beat,
            /** Put an arrangement on the page as it is given: a piece no step here would make, to see what the page does with one. */
            put: (arr: Arrangement) => commit(arr, 'A piece is put on the page.', null),
            /** Resolves once the pictures of the piece on show are in and it is drawn with them. */
            ready: () => pictures,
            /** What the timeline shows now, as a picture. */
            shown: () => canvas.toDataURL('image/png'),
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

render();
injectVercelAnalytics();
