// The Resources page (resources/index.html): the ready-made activities of Rhythm, Pitch and Notation. The address says
// which screen is shown (src/exercises/route.ts): an area's activities, an activity's levels, or a level being played,
// whose score screen follows its eighth round.
//
// A round is the app's own idea in small: the cards are shown in step with the sound. The first card appears as its
// sound is heard, every card lights as it sounds, and a card cannot be answered before it has been heard. A right answer
// scores more the quicker it comes (a calm bar shows it); a wrong one shows the right cards and, if the teacher wishes,
// plays the pattern again with them lit. The teacher chooses what helps, each thing on its own (src/exercises/settings.ts).
//
// The rules are src/exercises/model.ts, the sounds src/exercises/sound.ts, the pictures src/exercises/pictures.ts.

import { inject as injectVercelAnalytics } from '@vercel/analytics';
import { KEYS, keyName } from '../music/pitch';
import { PITCH_NAME, type StaveNote } from '../notation/stave';
import { DOOR_PICTURES } from '../hub/doors';
import { SECTION_PICTURES } from '../hub/section-pictures';
import { CREATE_ABOUT, createOf } from '../teach/place';
import { CARD_NOTES, RESOURCE_SETS } from '../teach/resource-sets';
import {
    ACTIVITIES, TAPPING, activityOf, keysOf, levelNameOf, levelsOf, mostFor, outcomeOf, passMark, pictureId, pointsFor, roundsFor, roundsOf, scalesOf, scoreOf,
    summary,
    type Activity, type Area, type Kind, type Level, type Look, type Outcome, type Round, type RoundResult, type Scale,
} from './model';
import { beatSounds, beatsOf, delayFrom, judge, soundsOf, takeSummary, WINDOW, type Mark, type Tap } from './rhythm-time';
import { SETTINGS_KEY, TAP_DELAY, TEMPOS, beatSeconds, parseSettings, recordOf, settingsFrom, type Settings } from './settings';
import { SETTINGS_PICTURES, doStaysOn, settingsProperties, type SettingsPicture } from './settings-pictures';
import { keysInUse, noteTheKeyboard } from './keyboard-ring';
import { appPicture, type AppPicture } from '../hub/app-pictures';
import { carryOverCalm, keepReduce, reduceOnDevice } from '../ui/reduce-animation';
import { echoTrack, melody, rhythm, SAMPLE_RATE, takeTrack, tapSound, type RhythmVoice, type Take, type Timed } from './sound';
import { Player, type Cue } from './player';
import { answerOf, pictureOf, picturesReady } from './pictures';
import { helpPicture, scalePicture } from './level-pictures';
import { hashOf, routeOf, type Route } from './route';
import { leaveEnsembleTab } from '../workspace/ensemble-tab';

const CARDS = new Map(RESOURCE_SETS.flatMap((s) => s.cards.map((c) => [c.id, c] as const)));
/** A pitch card's name (C … High C): pitch cards are drawn, so no set lists them. */
const pitchOf = (look: Look, id: string) => (look === 'pitches' && Object.hasOwn(PITCH_NAME, id) ? PITCH_NAME[id as StaveNote] : undefined);
const nameOf = (look: Look, id: string) => pitchOf(look, id) ?? CARDS.get(pictureId(look, id))?.name ?? CARDS.get(id)?.name ?? id;
const saysOf = (look: Look, id: string) => pitchOf(look, id) ?? CARDS.get(pictureId(look, id))?.says ?? nameOf(look, id);

const AREA_TITLE: Record<Area, string> = { rhythm: 'Rhythm', pitch: 'Pitch', notation: 'Notation' };
const SCALE_NAME: Record<Scale, string> = { whole: 'Whole scale', pentatonic: 'Pentatonic' };
const LOOK_NAME: Record<Look, string> = { characters: 'Fruit characters', syllables: 'Syllables', bells: 'Bells', hands: 'Hand signs', stave: 'Stave', pitches: 'Pitches', beat: 'Beat' };
/** What one card of a look is called in a question ("Which pitch is it?"). */
const ONE_OF: Partial<Record<Look, string>> = { bells: 'bell', hands: 'hand sign', pitches: 'pitch' };
const OUTCOME: Record<Outcome, string> = { independent: 'Right without help', prompted: 'Right after hearing it again', 'not-yet': 'Not yet' };

// What is kept on this device: the teaching settings, each activity's last look, the scale last shown, and the best
// score of each level.
function read(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* private browsing: not kept */ }
}
const lookKey = (area: Area, kind: Kind) => `seesong.exercise.look.${area}.${kind}`;
/** The scale Pitch's and Notation's levels were last shown on: one choice for both, since a class works on one scale. */
const SCALE_KEY = 'seesong.exercise.scale';

/** An activity's levels in a look (the pentatonic ones where the address says so), and one of them being played. */
type LevelsRoute = Required<Omit<Route, 'level' | 'scale'>> & Pick<Route, 'scale'>;
type PlayRoute = LevelsRoute & { readonly level: number };
const scaleOf = (route: Pick<Route, 'scale'>): Scale => route.scale ?? 'whole';
const levelsAt = (route: LevelsRoute): readonly Level[] => levelsOf(route.area, route.kind, route.look, scaleOf(route));
/**
 * Where a level's best score is kept. A level only the pentatonic scale has keeps its own; a level the two scales share
 * is one level with one best, whichever scale it was reached on.
 */
const bestKey = (r: PlayRoute) => `seesong.exercise.best.${r.area}.${r.kind}.${r.look}.${r.level}${levelsAt(r)[r.level - 1]?.scale === 'pentatonic' ? '.pentatonic' : ''}`;

const root = document.getElementById('ex') as HTMLElement;
const player = new Player();
// Reduce animation is this device's own setting, shared with See Song; an old "Calm motion" in this record is carried over to it once.
carryOverCalm(read(SETTINGS_KEY));
let settings: Settings = parseSettings(read(SETTINGS_KEY), reduceOnDevice());
let testSeed: number | null = null;
/** Set by a press that leads into a level (Next level, Play again): its first round starts at once. */
let startNow = false;

// Everything a screen starts (a sound, its cues, the speed bar, a pause) ends when another screen is drawn.
let timers: number[] = [];
let frame = 0;
function later(ms: number, run: () => void): void {
    timers.push(window.setTimeout(run, ms));
}
function quiet(): void {
    currentTake = null;
    player.stop();
    timers.forEach((t) => window.clearTimeout(t));
    timers = [];
    cancelAnimationFrame(frame);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string | null)[]): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v;
        else node.setAttribute(k, v);
    }
    node.append(...children.filter((c): c is Node | string => c !== null));
    return node;
}

/** A count-in beat's dot, classed by the number it counts (count-1, count-2), so it lights in that number's colour. */
const countDot = (n: number | null) => el('li', n === null ? {} : { class: `count-${n}` });

/**
 * Show a count-in's number on the status line, big and in its colour: 1 yellow, 2 orange. Returns what the line said
 * before the first number, to be put back when the pattern starts; `kept` carries it from beat to beat (null: no
 * number shown yet). A beat that shows no number changes nothing.
 */
function showCount(status: HTMLElement, n: number | null, kept: Node[] | null): Node[] | null {
    if (n === null) return kept;
    const before = kept ?? [...status.childNodes];
    status.replaceChildren(el('span', { class: `count count-${n}` }, String(n)));
    return before;
}
const options = (words = settings.words) => ({ words });
const picture = (look: Look, id: string, words?: boolean) => el('img', { src: pictureOf(look, id, options(words)), alt: '', draggable: 'false' });
const mark = (text: string, cls = 'q') => el('span', { class: cls, 'aria-hidden': 'true' }, text);

/** The look an activity was last used in, or its first. */
function lookFor(area: Area, activity: Activity): Look {
    const kept = read(lookKey(area, activity.kind)) as Look | null;
    return kept && activity.looks.includes(kept) ? kept : activity.looks[0];
}
/** The scale an area's levels were last shown on, as an address says it: the pentatonic one, or nothing for the whole. */
function scaleFor(area: Area): Pick<Route, 'scale'> {
    return scalesOf(area).includes('pentatonic') && read(SCALE_KEY) === 'pentatonic' ? { scale: 'pentatonic' } : {};
}
/** The look a slot is drawn in: a reading round shows its note on the stave and is answered in the activity's look. */
const slotLook = (kind: Kind, index: number, look: Look): Look => (kind === 'reading' && index === 0 ? 'stave' : look);

function screen(head: HTMLElement, ...body: (Node | null)[]): void {
    delete root.dataset.ready;
    root.replaceChildren(head, ...body.filter((n): n is Node => n !== null));
    head.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
}

/**
 * An activity's start. A level opens on what to do, in a sentence, and one button: Start. Nothing of the round is on
 * the page yet (exercises.css, main[data-ready]): no round or score, no beats, no cards to wonder about, and nothing
 * else that looks like the thing to press. Start is pressed and the first round begins at once, as every later round
 * does after Next. (The page used to open on the round itself, waiting: the score at nought, four dots that meant
 * nothing yet, a small button to begin and, in the tapping activities, a far larger one that did not look as if it
 * waited for it: no clear place to start from.)
 *
 * `main` is the round's own first button, which is Start until it is pressed. What is given back is what to put on the
 * page with it, and `begun`, to call when the round begins: the start is taken off the page, for good.
 */
function startOf(p: Play, rounds: number, main: HTMLButtonElement): { readonly intro: HTMLElement; readonly more: HTMLElement; begun(): void } {
    // What to do, a sentence to a line: a line is not broken in the middle of one while the next has room. (Each run
    // of words up to its full stop or question mark. Not a pattern that looks behind: Safari before 16.4, which
    // older tablets cannot be taken past, reads such a pattern as an error and would load none of this page.)
    // The pieces together are the words as they are written, the spaces between them too.
    const sentences = p.activity.about.match(/[^.?!]+[.?!]*/g) ?? [p.activity.about];
    const intro = el('div', { class: 'intro', id: 'intro' },
        el('p', { class: 'how' }, ...sentences.map((sentence) => el('span', {}, sentence))),
        el('p', { class: 'what' }, p.level.about));
    const more = el('p', { class: 'note rounds' }, `${rounds} rounds`);
    face(main, 'play', 'Start');
    main.setAttribute('aria-describedby', 'intro');
    return {
        intro, more,
        begun() {
            delete root.dataset.ready;
            intro.remove();
            more.remove();
            main.removeAttribute('aria-describedby');
            // The way back is "Stop" once there is something to stop.
            const back = root.querySelector<HTMLElement>('.bar .back');
            if (back) face(back, 'stop', 'Stop');
        },
    };
}
/** A drawing given as SVG markup, as an element: decoration beside the words that say the same. */
function drawing(markup: string): Element {
    const holder = document.createElement('template');
    holder.innerHTML = markup;
    return holder.content.firstElementChild!;
}
/**
 * A control's whole name, where the word on it is only part of it: what a screen reader says, and what a pointer resting on
 * it is told. A reader gives it once: with nothing said to describe the control, the pointer's words would be read after it.
 */
const wholeName = (name: string) => ({ 'aria-label': name, title: name, 'aria-description': '' });
/** What a button or a way back shows: the app's picture for it, and one word. */
function face<T extends HTMLElement>(control: T, picture: AppPicture, word: string, name = word): T {
    control.replaceChildren(drawing(appPicture(picture)), el('span', {}, word));
    if (name !== word) for (const [attribute, value] of Object.entries(wholeName(name))) control.setAttribute(attribute, value);
    return control;
}
/** Enter held down is one press: its repeats do nothing. */
const onePress = (e: KeyboardEvent): void => { if (e.repeat && e.key === 'Enter') e.preventDefault(); };
/**
 * A screen's bar: the way back, its title, and the teaching settings where they apply. An area's activities also have
 * the way across to that area's Create (`create`), beside the way back, as a Create page has its way across to here.
 * Each of the two carries the picture of where it leads: Create's is the one on the start menu's Create door (the door
 * beside the one that was pressed to come here), and the settings' is the one on their own dialog.
 */
function header(title: string, back: { href: string; label: string }, withSettings: boolean, create?: Area): HTMLElement {
    // From an area's own page the way back is to its section, and carries the section's picture with its name (the
    // start menu's card for it), as the way across carries Create's. A step back inside the area has the app's arrow.
    // The picture is not to be dragged by itself: what is dragged is the link. (Dragged, a picture carries its file.)
    const way = create
        ? el('a', { class: 'to-section', href: back.href, ...wholeName(back.label) },
            el('img', { src: SECTION_PICTURES[create], alt: '', draggable: 'false' }), el('span', {}, AREA_TITLE[create]))
        : face(el('a', { class: 'back', href: back.href }), 'prev', back.label);
    const ways = el('div', { class: 'ways' }, way);
    if (create) {
        const link = createOf(create);
        ways.append(el('a', { class: 'to-create', href: link.href, 'aria-label': link.says, title: CREATE_ABOUT[create] }, drawing(DOOR_PICTURES.create), el('span', {}, link.word)));
    }
    const bar = el('header', { class: create ? 'bar with-create' : 'bar' }, ways, el('h1', { tabindex: '-1' }, title));
    if (withSettings) {
        const open = el('button', { type: 'button', class: 'open-settings', 'aria-haspopup': 'dialog', ...wholeName('Teaching settings') }, drawing(SETTINGS_PICTURES.title), el('span', {}, 'Settings'));
        open.addEventListener('click', openSettings);
        // Enter held down is one press. A key held repeats, and the focus comes back to this button as the settings
        // shut: Enter held on Done shut them and, repeating here, opened them again, and so on for as long as it
        // was held. (Inside the settings a repeat is stopped the same way.)
        open.addEventListener('keydown', onePress);
        bar.append(open);
    }
    return bar;
}

// ---- The screens ----

function render(): void {
    quiet();
    play = null;
    const route = routeOf(location.hash);
    if (!route.kind) return drawHome(route.area);
    const activity = activityOf(route.area, route.kind)!;
    if (!route.look) {
        history.replaceState(null, '', hashOf({ ...route, look: lookFor(route.area, activity), ...scaleFor(route.area) }));
        return render();
    }
    write(lookKey(route.area, route.kind), route.look);
    if (scalesOf(route.area).length > 1) write(SCALE_KEY, scaleOf(route));
    if (!route.level) return drawLevels(route as LevelsRoute);
    drawPlay(route as PlayRoute);
}

function drawHome(area: Area): void {
    document.title = `${AREA_TITLE[area]} resources — See Song`;
    const list = el('ul', { class: 'kinds' });
    for (const activity of ACTIVITIES[area]) {
        const look = lookFor(area, activity);
        const first = levelsOf(area, activity.kind, look)[0].cards[0];
        const tapMark = () => el('span', { class: 'tap-mark' });
        const preview = activity.kind === 'pulse'
            ? el('span', { class: 'preview beat-preview', 'aria-hidden': 'true' }, ...[0, 1, 2, 3].map(() => el('span', { class: 'dot' })), tapMark())
            : TAPPING.includes(activity.kind)
                ? el('span', { class: 'preview', 'aria-hidden': 'true' }, activity.kind === 'echo' ? mark('?') : picture(look, first), tapMark())
                : el('span', { class: 'preview', 'aria-hidden': 'true' },
                    picture(slotLook(activity.kind, 0, look), first, activity.kind === 'reading' ? false : undefined),
                    mark('?'), activity.kind === 'dictation' ? mark('?') : null);
        list.append(el('li', {}, el('a', { class: 'door', href: hashOf({ area, kind: activity.kind }), 'data-kind': activity.kind },
            preview, el('span', { class: 'txt' }, el('span', { class: 'word' }, activity.title), el('span', { class: 'desc' }, activity.about)))));
    }
    screen(header(`${AREA_TITLE[area]} resources`, { href: `/#${area}`, label: `Back to ${AREA_TITLE[area]}` }, true, area), list);
}

function drawLevels(route: LevelsRoute): void {
    const { area, kind, look } = route;
    const scale = scaleOf(route);
    const activity = activityOf(area, kind)!;
    document.title = `${activity.title} — ${AREA_TITLE[area]} resources — See Song`;
    let looks: HTMLElement | null = null;
    if (activity.looks.length > 1) {
        looks = el('div', { class: 'looks', role: 'radiogroup', 'aria-label': kind === 'reading' ? 'Answer with' : 'Cards' },
            el('span', { class: 'looks-label', 'aria-hidden': 'true' }, kind === 'reading' ? 'Answer with' : 'Cards'));
        for (const l of activity.looks) {
            // Each look is shown by its own first card, as the levels under it are.
            const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(l === look), 'data-look': l }, picture(l, levelsOf(area, kind, l)[0].cards[0]), el('span', {}, LOOK_NAME[l]));
            b.addEventListener('click', () => { if (l !== look) location.replace(hashOf({ ...route, look: l })); });
            looks.append(b);
        }
    }
    // Pitch's and Notation's levels on the whole scale or the pentatonic one: the levels under it say which notes that is.
    let scales: HTMLElement | null = null;
    if (scalesOf(area).length > 1) {
        scales = el('div', { class: 'scales', role: 'radiogroup', 'aria-label': 'Scale' }, el('span', { class: 'looks-label', 'aria-hidden': 'true' }, 'Scale'));
        for (const s of scalesOf(area)) {
            const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(s === scale), 'data-scale': s }, drawing(scalePicture(s)), el('span', {}, SCALE_NAME[s]));
            b.addEventListener('click', () => { if (s !== scale) location.replace(hashOf({ area, kind, look, ...(s === 'pentatonic' ? { scale: s } : {}) })); });
            scales.append(b);
        }
    }
    const list = el('ol', { class: 'levels' });
    const levels = levelsAt(route);
    // One size of card for the whole page: what the row of the level with the most cards has room for (exercises.css).
    list.style.setProperty('--most', String(Math.max(1, ...levels.map((level) => level.cards.length))));
    levels.forEach((level, i) => {
        const best = Number(read(bestKey({ ...route, level: i + 1 }))) || 0;
        list.append(el('li', {}, el('a', { class: level.support ? 'level with-help' : 'level', href: hashOf({ ...route, level: i + 1 }), 'data-level': String(i + 1) },
            el('span', { class: 'word' }, levelNameOf(level)),
            el('span', { class: 'best' }, best ? `Best: ${best}` : ''),
            el('span', { class: 'desc' }, level.about),
            el('span', { class: 'cards', 'aria-hidden': 'true' }, ...(level.support ? [drawing(helpPicture(level))] : level.cards.map((id) => picture(look, id)))))));
    });
    const choosers = looks || scales ? el('div', { class: 'choosers' }, looks, scales) : null;
    screen(header(activity.title, { href: hashOf({ area }), label: 'Back' }, true), choosers, list);
}

interface Play {
    readonly route: PlayRoute;
    readonly activity: Activity;
    readonly level: Level;
    readonly rounds: Round[];
    index: number;
    results: RoundResult[];
    /** This round: the cards chosen so far (the given first card included). */
    answer: string[];
    replays: number;
    /** Whether the round's sound has been started (a press before that starts it). */
    started: boolean;
    /** The last card of the round heard so far (-1 before the first): no card can be answered before it is heard. */
    heard: number;
    /** When the clock started (the last card heard, or the note shown), or null before. */
    clockFrom: number | null;
    answered: boolean;
}
let play: Play | null = null;

function drawPlay(route: PlayRoute): void {
    const activity = activityOf(route.area, route.kind)!;
    const level = levelsAt(route)[route.level - 1];
    document.title = `${activity.title}, ${levelNameOf(level)} — See Song`;
    const seed = testSeed ?? Math.floor(Math.random() * 2 ** 31);
    const rounds = roundsOf(level, route.kind, seed);
    // Pitch is heard in a new key each round, or in the one key the teacher keeps (the settings). Notation takes no key:
    // a note on the stave is heard at its own pitch.
    const keys = route.area !== 'pitch' ? null : settings.changeKey ? keysOf(rounds.length, seed) : rounds.map(() => settings.key);
    play = {
        route, activity, level,
        rounds: keys ? rounds.map((r, i) => ({ ...r, tonic: keys[i] })) : rounds,
        index: 0, results: [], answer: [], replays: 0, started: false, heard: -1, clockFrom: null, answered: false,
    };
    const now = startNow;
    startNow = false;
    drawRound(now);
}

/** A level with long notes is hummed, so their length is heard (a clap cannot be held); any other is clapped. */
const voiceOf = (level: Level): RhythmVoice => (level.cards.some((c) => beatsOf(c) > 1) ? 'hum' : 'clap');

/** The round's sound, timed: a rhythm (counted in, if the teacher wishes), a tune, or a reading round's one note. */
function timedOf(p: Play, round: Round): Timed {
    const beat = beatSeconds(settings.tempo);
    if (p.route.area === 'rhythm') return rhythm(round.sequence, settings.countIn ? 4 : 0, beat, voiceOf(p.level));
    if (p.activity.kind === 'reading') return melody([round.sequence[0]], beat, round.tonic);
    return melody(round.sequence, beat, round.tonic);
}

/** The button that follows an answer: on to the next round or, after the last, the score. */
const onwards = (another: boolean) => {
    const next = el('button', { type: 'button', class: 'next primary', hidden: '' });
    return another ? face(next, 'next', 'Next') : face(next, 'flag-end', 'Score', 'See my score');
};

function drawRound(startAtOnce: boolean): void {
    if (TAPPING.includes(play!.activity.kind)) return drawTake(startAtOnce);
    quiet();
    const p = play!;
    const round = p.rounds[p.index];
    const { kind } = p.activity;
    const look = p.route.look;
    const reading = kind === 'reading';
    p.answer = [round.sequence[0]];
    p.replays = 0;
    p.started = false;
    p.heard = -1;
    p.clockFrom = null;
    p.answered = false;
    const timed = timedOf(p, round);
    const last = round.sequence.length - 1;

    const slots = el('ol', { class: 'slots', 'aria-label': reading ? 'The note and its card' : 'The pattern' });
    slots.style.setProperty('--n', String(round.sequence.length));
    round.sequence.forEach((_, i) => slots.append(el('li', { class: i === 0 ? 'slot given waiting' : 'slot', 'aria-label': i === 0 ? (reading ? 'The note, shown when you press Show me' : 'The first card, shown as it sounds') : 'To find' },
        i === 0 ? mark(reading ? '?' : '♪', 'q wait') : mark('?'))));
    const cells = () => [...slots.children] as HTMLElement[];
    // Pitch: the cards stand on a staircase, each as high as its step from do, so a tune's shape shows. A slot stands at
    // the step of the card it shows: the given card, the pupil's, or after the answer the right one. An empty slot waits
    // at the foot, so the shape of the tune is never given away before it is answered.
    const stairs = p.route.area === 'pitch';
    const stepOf = (id: string) => { const n = Object.hasOwn(CARD_NOTES, id) ? CARD_NOTES[id] : undefined; return n ? n.degree - 1 + 7 * n.octave : 0; };
    const low = Math.min(...round.choices.map(stepOf));
    if (stairs) {
        slots.classList.add('stairs');
        slots.style.setProperty('--range', String(Math.max(1, Math.max(...round.choices.map(stepOf)) - low)));
    }
    const rise = (cell: HTMLElement, id: string | null) => { if (stairs) cell.style.setProperty('--rise', String(id === null ? 0 : stepOf(id) - low)); };
    const beats = timed.countIn.length ? el('ol', { class: 'beats', 'aria-hidden': 'true' }, ...timed.countIn.map((_, k) => countDot(timed.shown[k]))) : null;
    const speed = settings.bySpeed ? el('div', { class: 'speed', 'aria-hidden': 'true' }, el('span', { class: 'fill' })) : null;
    const status = el('p', { class: 'status', role: 'status' });
    const score = el('span', { class: 'score' }, `Score ${p.results.reduce((s, r) => s + r.points, 0)}`);
    const main = el('button', { type: 'button', class: 'play primary' });
    const start = startOf(p, roundsFor(kind), main);
    const undo = face(el('button', { type: 'button', class: 'undo', hidden: '' }), 'undo', 'Undo');
    const again = face(el('button', { type: 'button', class: 'again', hidden: '' }), 'speaker', 'Again', 'Hear it again with the cards');
    const next = onwards(p.index + 1 < roundsFor(kind));
    const choices = el('div', { class: 'choices', role: 'group', 'aria-label': 'Choose a card' });
    choices.style.setProperty('--c', String(round.choices.length));
    // What each card is called to a screen reader: what it says, or its name where two would say the same (do and the high do).
    const said = round.choices.map((id) => saysOf(look, id));
    const labelOf = (id: string, i: number) => (said.indexOf(said[i]) !== said.lastIndexOf(said[i]) ? nameOf(look, id) : said[i]);
    for (const [i, id] of round.choices.entries()) {
        const b = el('button', { type: 'button', class: 'choice', 'data-card': id, 'aria-label': labelOf(id, i) }, picture(look, id));
        b.addEventListener('click', (e) => choose(id, b, e.detail > 1));
        choices.append(b);
    }

    const show = (i: number, id: string) => {
        const cell = cells()[i];
        cell.classList.remove('waiting');
        rise(cell, id);
        cell.replaceChildren(picture(slotLook(kind, i, look), id, reading && i === 0 ? false : undefined));
        cell.setAttribute('aria-label', reading && i === 0 ? 'A note on the stave' : nameOf(slotLook(kind, i, look), id));
    };
    /** Whether the answer is shown with the pupil's notes over the right ones (a tune on the stave answered wrongly): kept through a replay. */
    let both = false;
    /** A note of a tune on the stave answered wrongly: the right note with the pupil's drawn over it, see-through, and both said. */
    const showBoth = (i: number, right: string, yours: string) => {
        const cell = cells()[i];
        cell.classList.remove('waiting');
        cell.replaceChildren(el('img', { src: answerOf(right, yours, options()), alt: '', draggable: 'false' }));
        cell.dataset.yours = yours;
        cell.setAttribute('aria-label', right === yours ? `${nameOf(look, right)}, as you chose` : `${nameOf(look, right)}; you chose ${PITCH_NAME[yours as StaveNote] ?? yours}`);
    };
    /**
     * A card of a Pitch tune answered wrongly: the right card at its step, and the pupil's see-through at its own, so both
     * shapes show. How far the pupil's card is from the right one sets its shade (data-off: 1, 2, or 3 for three steps or
     * more, styled in exercises.css): the further off, the fainter, and grey beyond two steps. The label says how far.
     */
    const showStairBoth = (i: number, right: string, yours: string) => {
        const cell = cells()[i];
        cell.classList.remove('waiting');
        rise(cell, right);
        const shown: Node[] = [picture(look, right)];
        const shift = stepOf(yours) - stepOf(right), off = Math.abs(shift);
        if (yours !== right) {
            const ghost = picture(look, yours);
            ghost.classList.add('yours');
            ghost.style.setProperty('--shift', String(shift));
            ghost.dataset.off = String(Math.min(off, 3));
            shown.push(ghost);
        }
        cell.replaceChildren(...shown);
        cell.dataset.yours = yours;
        const away = off === 0 ? '' : `, ${off} ${off === 1 ? 'step' : 'steps'} ${shift > 0 ? 'higher' : 'lower'}`;
        cell.setAttribute('aria-label', right === yours ? `${nameOf(look, right)}, as you chose` : `${nameOf(look, right)}; you chose ${nameOf(look, yours)}${away}`);
    };
    const answerWithYours = (i: number) => (stairs ? showStairBoth : showBoth)(i, round.sequence[i], p.answer[i]);
    const light = (i: number | null) => {
        if (!settings.light) return;
        cells().forEach((c, k) => c.classList.toggle('lit', k === i));
    };
    const lightBeat = (i: number | null) => {
        if (!beats || !settings.light) return;
        [...beats.children].forEach((d, k) => d.classList.toggle('lit', k === i));
    };
    const startClock = () => {
        if (p.clockFrom !== null) return;
        p.clockFrom = performance.now();
        if (!speed) return;
        speed.classList.add('on');
        const fill = speed.firstElementChild as HTMLElement;
        const step = () => {
            if (play !== p || p.answered || p.clockFrom === null) return;
            // What each card found now would score: the score takes the time per card to find (src/exercises/model.ts, scoreOf).
            fill.style.width = `${pointsFor((performance.now() - p.clockFrom) / Math.max(1, last), true)}%`;
            if (settings.calm) later(1000, step);
            else frame = requestAnimationFrame(step);
        };
        step();
    };
    const prompt = () => {
        if (p.answered) return;
        status.textContent = reading ? `Which ${ONE_OF[look] ?? 'card'} is it?` : kind === 'perception' ? 'Which card was the second one?' : 'Build the pattern.';
    };

    /** Play the round's sound with its cues: the count-in, then each card shown (the first) and lit as it sounds. */
    const sound = (withCards: boolean) => {
        const cues: Cue[] = [];
        let kept: Node[] | null = null;
        timed.countIn.forEach((t, k) => cues.push({ at: t, run: () => { lightBeat(k); kept = showCount(status, timed.shown[k], kept); } }));
        timed.starts.forEach((t, i) => cues.push({ at: t, run: () => {
            lightBeat(null);
            if (i === 0 && kept) { status.replaceChildren(...kept); kept = null; }
            if (i === 0 && reading) light(0);
            if (reading) return;
            if (i === 0) show(0, round.sequence[0]);
            if (withCards && i > 0) { if (both) answerWithYours(i); else show(i, round.sequence[i]); }
            light(i);
            p.heard = Math.max(p.heard, i);
            if (i === last) { startClock(); prompt(); }
        } }));
        cues.push({ at: timed.end, run: () => light(null) });
        player.play(timed.samples, cues);
    };
    /** A pressed button that hides itself hands the focus to the first card to choose, so a keyboard or screen reader keeps its place. */
    const hide = (button: HTMLButtonElement) => {
        const had = document.activeElement === button;
        button.hidden = true;
        if (had) choices.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    };
    /**
     * Reading: a second press in the moment after the note appears is the rest of a double click on Start, not a
     * second press: it is not "Hear it", and it is not an answer, whatever has come to be under it (the cards to
     * answer with are put on the page as the round begins, and one may be where Start was). A card pressed once is
     * an answer at once, however quick.
     */
    const SETTLE_MS = 400;
    let settles = 0;
    const listen = () => {
        if (p.answered || performance.now() < settles) return;
        p.started = true;
        start.begun();
        if (reading) {
            if (p.heard < 0) {
                show(0, round.sequence[0]);
                p.heard = 1;
                settles = performance.now() + SETTLE_MS;
                startClock();
                prompt();
                if (!settings.readingSound) { hide(main); return; }
            } else p.replays++;
            face(main, 'speaker', 'Hear it');
            if (!settings.hearAgain) hide(main);
            sound(false);
            return;
        }
        if (p.clockFrom !== null) p.replays++;
        status.textContent = 'Listen…';
        face(main, 'speaker', 'Again', 'Hear it again');
        if (!settings.hearAgain) hide(main);
        sound(false);
    };
    main.addEventListener('click', () => listen());

    const fill = () => {
        cells().forEach((cell, i) => {
            if (i === 0) return;
            const id = p.answer[i];
            if (id) show(i, id);
            else { rise(cell, null); cell.replaceChildren(mark('?')); cell.setAttribute('aria-label', 'To find'); }
        });
        if (p.answered || p.answer.length < 2) hide(undo);
        else undo.hidden = false;
    };
    const choose = (id: string, button: HTMLButtonElement, second = false) => {
        if (p.answered || (second && performance.now() < settles)) return;
        if (p.answer.length > p.heard) { status.textContent = 'Listen to that card first.'; return; }
        p.answer.push(id);
        button.classList.add('picked');
        later(200, () => button.classList.remove('picked'));
        fill();
        if (p.answer.length === round.sequence.length) finish();
    };
    undo.addEventListener('click', () => { if (!p.answered && p.answer.length > 1) { p.answer.pop(); fill(); } });

    const finish = () => {
        const ms = p.clockFrom === null ? 0 : performance.now() - p.clockFrom;
        const result = scoreOf(p.answer, round.sequence, ms, settings.bySpeed);
        p.answered = true;
        p.results.push({ right: result.right, replays: p.replays, points: result.points });
        if (speed) (speed.firstElementChild as HTMLElement).style.width = `${Math.round((100 * result.points) / mostFor(round))}%`;
        // A tune on the stave, or a Pitch tune on its staircase, answered wrongly keeps the pupil's notes, see-through,
        // each at its own height with the right one: melodic dictation is about the melody's shape, so the two shapes
        // are seen together. Otherwise a wrong card is replaced by the right one.
        both = !result.right && (look === 'stave' || stairs);
        cells().forEach((cell, i) => {
            if (i === 0) return;
            cell.classList.add(result.marks[i] ? 'right' : 'wrong');
            if (both) answerWithYours(i);
            else if (!result.marks[i]) show(i, round.sequence[i]);
        });
        const found = result.marks.slice(1).filter(Boolean).length;
        const shown = both ? 'The right notes are shown, and yours too, fainter.' : 'The right cards are shown.';
        status.textContent = result.right ? `Yes! +${result.points}`
            : found > 0 ? `Nearly: +${result.points}. ${shown}`
            : kind === 'dictation' ? `Not yet. ${shown}`
            : `Not yet: it ${reading ? 'is' : 'was'} ${nameOf(look, round.sequence[last])}${both ? '; yours is shown too, fainter' : ''}.`;
        root.dataset.result = result.right ? 'right' : 'wrong';
        score.textContent = `Score ${p.results.reduce((s, r) => s + r.points, 0)}`;
        for (const b of choices.querySelectorAll('button')) b.disabled = true;
        main.hidden = true;
        undo.hidden = true;
        again.hidden = false;
        next.hidden = false;
        next.focus();
        if (!result.right && settings.replayAnswer) later(700, () => { status.textContent += ' Listen to how it goes.'; sound(true); });
    };
    again.addEventListener('click', () => sound(true));
    next.addEventListener('click', () => {
        delete root.dataset.result;
        p.index++;
        if (p.index < roundsFor(kind)) drawRound(true);
        else drawEnd();
    });

    delete root.dataset.result;
    screen(header(`${p.activity.title} · ${levelNameOf(p.level)}`, { href: hashOf({ ...p.route, level: undefined }), label: 'Back' }, false),
        startAtOnce ? null : start.intro,
        el('p', { class: 'progress' }, el('span', { class: 'round' }, `Round ${p.index + 1} of ${roundsFor(kind)}`), score),
        beats, slots, speed,
        el('div', { class: 'actions' }, main, undo, again, next),
        startAtOnce ? null : start.more,
        status, choices);
    if (startAtOnce) listen();
    else root.dataset.ready = '';
}

/** The knock a tap makes, made once. */
const TAP = tapSound();
/** The round being tapped, for the test hook: inject taps (in beats) and end the take at once. */
let currentTake: { inject(taps: readonly Tap[]): void; injectOnClock(ms: readonly number[]): void; taps(): number; collecting(): boolean } | null = null;

/**
 * A round of a tapping activity. Keep the beat: tap each beat, the click and the light falling away as the level says.
 * Tap the rhythm: the cards are shown; the rhythm is heard, each card lit as it sounds, then the pupil taps it over as
 * many beats again (pressing and holding a long note). Echo it back: the same with the cards hidden until it is tapped.
 * The taps are matched to the sounds (src/exercises/rhythm-time.ts), allowing for the device's delay from the settings.
 */
function drawTake(startAtOnce: boolean): void {
    quiet();
    const p = play!;
    const round = p.rounds[p.index];
    const { kind } = p.activity;
    const look = p.route.look;
    const level = p.level;
    const beat = beatSeconds(settings.tempo);
    const rounds = roundsFor(kind);
    const pattern = kind === 'pulse' ? null : soundsOf(round.sequence);
    const sounds = pattern ? pattern.sounds : beatSounds(level.beats ?? 8);
    const tapBeats = pattern ? pattern.beats : level.beats ?? 8;
    const support = level.support;
    const clickOn = (b: number) => !support || support.click === 'all' || (support.click === 'start' && b < 4);
    const lampOn = (b: number) => !support || support.lamp === 'all' || (support.lamp === 'start' && b < 4);
    // Tap the rhythm and Echo it back both hear the rhythm first, then tap it over as many beats again, the beat running on
    // through both; Tap the rhythm shows its cards all the while, Echo it back only once it is tapped.
    const take: Take = kind === 'pulse' ? takeTrack(tapBeats, 4, beat, clickOn) : echoTrack(round.sequence, 4, beat, voiceOf(level));
    p.answer = [];
    p.replays = 0;
    p.started = false;
    p.heard = -1;
    p.clockFrom = null;
    p.answered = false;

    const beats = el('ol', { class: 'beats', 'aria-hidden': 'true' }, ...take.countIn.map((_, k) => countDot(take.shown[k])));
    const slots = kind === 'pulse'
        ? el('ol', { class: 'lamps', 'aria-label': 'The beats to tap' }, ...Array.from({ length: tapBeats }, (_, b) => el('li', { class: 'lamp', 'aria-label': `Beat ${b + 1}` })))
        : el('ol', { class: 'slots', 'aria-label': kind === 'echo' ? 'The rhythm, shown when you have tapped it' : 'The rhythm to tap' },
            ...round.sequence.map((id) => el('li', { class: 'slot', 'aria-label': kind === 'echo' ? 'Hidden' : nameOf(look, id) }, kind === 'echo' ? mark('?') : picture(look, id))));
    slots.style.setProperty('--n', String(kind === 'pulse' ? tapBeats : round.sequence.length));
    const cells = () => [...slots.children] as HTMLElement[];
    const status = el('p', { class: 'status', role: 'status', id: 'take-status' });
    const score = el('span', { class: 'score' }, `Score ${p.results.reduce((sum, r) => sum + r.points, 0)}`);
    const main = el('button', { type: 'button', class: 'play primary' });
    const start = startOf(p, rounds, main);
    const again = face(el('button', { type: 'button', class: 'again', hidden: '' }), 'restart', 'Again', 'Try again');
    const next = onwards(p.index + 1 < rounds);
    const pad = el('button', { type: 'button', class: 'pad', 'aria-describedby': 'take-status' }, el('span', {}, 'Tap'));

    const lightBeat = (i: number | null) => {
        if (!settings.light) return;
        [...beats.children].forEach((d, k) => d.classList.toggle('lit', k === i));
    };
    // A level that gives a light of its own (Keep the beat) gives it whatever the setting for cards says: it is the help the
    // level is named for, and drawn on it.
    const lightCell = (i: number | null) => {
        if (!settings.light && !support) return;
        cells().forEach((c, k) => c.classList.toggle('lit', k === i));
    };

    // Taps, on the page's clock (an event's timeStamp, as performance.now()): down, and up for a held note.
    let collecting = false;
    let downs: { down: number; up?: number }[] = [];
    const press = (t: number) => {
        pad.classList.add('down');
        if (!collecting) return;
        downs.push({ down: t });
        player.blip(TAP);
    };
    const release = (t: number) => {
        pad.classList.remove('down');
        const last = downs[downs.length - 1];
        if (collecting && last && last.up === undefined) last.up = t;
    };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch { /* not captured: the up still comes */ } press(e.timeStamp); });
    pad.addEventListener('pointerup', (e) => release(e.timeStamp));
    pad.addEventListener('pointercancel', (e) => release(e.timeStamp));
    pad.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press(e.timeStamp); } });
    pad.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(e.timeStamp); } });

    const clearMarks = () => {
        cells().forEach((c) => { c.querySelector('.dots')?.remove(); c.classList.remove('lit', 'on-time', 'early', 'late', 'short', 'missed'); });
        delete root.dataset.result;
    };
    const go = () => {
        if (p.answered) return;
        p.started = true;
        start.begun();
        downs = [];
        collecting = true;
        clearMarks();
        main.hidden = true;
        status.textContent = kind === 'pulse' ? 'Get ready…' : 'Listen…';
        pad.focus({ preventScroll: true });
        const cues: Cue[] = [];
        let kept: Node[] | null = null;
        take.countIn.forEach((t, k) => cues.push({ at: t, run: () => {
            lightBeat(k);
            if (kind === 'pulse') status.textContent = `${k + 1}…`;
            kept = showCount(status, take.shown[k], kept);
        } }));
        if (kind === 'pulse') {
            take.beatTimes.forEach((t, b) => cues.push({ at: t, run: () => {
                lightBeat(null);
                if (b === 0) status.textContent = 'Tap with the beat';
                if (b === 4 && support?.click === 'start') status.textContent = 'Keep it going…';
                if (lampOn(b)) lightCell(b);
                else lightCell(null);
            } }));
        } else {
            // Heard first, each card lit as it sounds (hidden ones too, in an echo); then the pupil's turn, each card lit on its beat.
            const lead = take.countIn.length * beat;
            pattern!.cardStarts.forEach((cb, i) => cues.push({ at: lead + cb * beat, run: () => {
                lightBeat(null);
                if (i === 0 && kept) { status.replaceChildren(...kept); kept = null; }
                lightCell(i);
            } }));
            cues.push({ at: take.tapFrom, run: () => { lightCell(null); status.textContent = kind === 'echo' ? 'Your turn: tap it back' : 'Your turn: tap it'; } });
            pattern!.cardStarts.forEach((cb, i) => cues.push({ at: take.tapFrom + cb * beat, run: () => lightCell(i) }));
        }
        cues.push({ at: take.end, run: () => lightCell(null) });
        cues.push({ at: take.end + 0.35 * beat, run: () => finish() });
        void player.play(take.samples, cues);
    };
    main.addEventListener('click', go);

    /** Judge the taps against the sounds and show how each went. */
    const finish = (injected?: readonly Tap[]) => {
        if (!collecting) return;
        collecting = false;
        const from = player.heardFrom ?? heardAt;
        player.stop();
        lightBeat(null);
        lightCell(null);
        const toBeats = (t: number) => ((t - from - settings.tapDelay) / 1000 - take.tapFrom) / beat;
        const taps: Tap[] = injected ? [...injected] : downs.map((d) => ({ at: toBeats(d.down), ...(d.up === undefined ? {} : { up: toBeats(d.up) }) }));
        const judged = judge(sounds, taps, WINDOW);
        p.answered = true;
        p.results.push({ right: judged.right, replays: p.replays, points: judged.points });
        const dot = (m: Mark) => el('i', { class: `m ${m}` }, m === 'early' ? '‹' : m === 'late' ? '›' : m === 'short' ? '–' : '');
        const words: Record<Mark, string> = { 'on-time': 'on time', early: 'early', late: 'late', short: 'not held', missed: 'missed' };
        if (kind === 'pulse') {
            cells().forEach((c, b) => { c.classList.add(judged.marks[b]); c.setAttribute('aria-label', `Beat ${b + 1}: ${words[judged.marks[b]]}`); });
        } else {
            cells().forEach((c, i) => {
                const marks = sounds.map((sd, k) => (sd.card === i ? judged.marks[k] : null)).filter((m): m is Mark => m !== null);
                if (kind === 'echo') c.replaceChildren(picture(look, round.sequence[i]));
                c.append(el('span', { class: 'dots', 'aria-hidden': 'true' }, ...marks.map(dot)));
                c.setAttribute('aria-label', `${nameOf(look, round.sequence[i])}: ${marks.length ? marks.map((m) => words[m]).join(', ') : 'a silent beat'}`);
            });
        }
        status.textContent = takeSummary(judged);
        root.dataset.result = judged.right ? 'right' : 'wrong';
        score.textContent = `Score ${p.results.reduce((sum, r) => sum + r.points, 0)}`;
        again.hidden = false;
        next.hidden = false;
        next.focus();
    };
    let heardAt = performance.now();
    again.addEventListener('click', () => {
        p.results.pop();
        p.replays++;
        p.answered = false;
        p.started = false;
        again.hidden = true;
        next.hidden = true;
        score.textContent = `Score ${p.results.reduce((sum, r) => sum + r.points, 0)}`;
        if (kind === 'echo') cells().forEach((c) => { c.replaceChildren(mark('?')); c.setAttribute('aria-label', 'Hidden'); });
        go();
    });
    next.addEventListener('click', () => {
        delete root.dataset.result;
        p.index++;
        if (p.index < rounds) drawTake(true);
        else drawEnd();
    });
    currentTake = {
        inject(taps) {
            if (!collecting) { heardAt = performance.now(); collecting = true; p.started = true; }
            finish(taps);
        },
        // Taps on the page's clock, `ms` after the first beat to tap is heard: judged as real taps are, the device delay taken off.
        injectOnClock(ms) {
            if (!collecting) { heardAt = performance.now(); collecting = true; p.started = true; }
            const from = player.heardFrom ?? heardAt;
            downs = ms.map((m) => ({ down: from + take.tapFrom * 1000 + m }));
            finish();
        },
        taps: () => downs.length,
        collecting: () => collecting,
    };

    delete root.dataset.result;
    screen(header(`${p.activity.title} · ${levelNameOf(p.level)}`, { href: hashOf({ ...p.route, level: undefined }), label: 'Back' }, false),
        startAtOnce ? null : start.intro,
        el('p', { class: 'progress' }, el('span', { class: 'round' }, `Round ${p.index + 1} of ${rounds}`), score),
        beats, slots,
        el('div', { class: 'actions' }, main, again, next),
        startAtOnce ? null : start.more,
        status, pad);
    if (startAtOnce) go();
    else root.dataset.ready = '';
}

function drawEnd(): void {
    quiet();
    const p = play!;
    const { route } = p;
    const s = summary(p.results, roundsFor(route.kind));
    const levels = levelsAt(route);
    const best = Number(read(bestKey(route))) || 0;
    const isBest = s.points > best;
    if (isBest) write(bestKey(route), String(s.points));

    const strip = el('ol', { class: 'results', 'aria-label': 'Each round' });
    p.results.forEach((r, i) => {
        const o = outcomeOf(r);
        strip.append(el('li', { class: o, 'aria-label': `Round ${i + 1}: ${OUTCOME[o].toLowerCase()}` }, mark(o === 'not-yet' ? '·' : '✓', 'tick')));
    });
    const counts = el('dl', { class: 'counts' },
        ...(['independent', 'prompted', 'not-yet'] as Outcome[]).flatMap((o) => [
            el('dt', {}, el('span', { class: `key ${o}`, 'aria-hidden': 'true' }), OUTCOME[o]),
            el('dd', { 'data-outcome': o }, String(o === 'independent' ? s.independent : o === 'prompted' ? s.prompted : s.notYet)),
        ]));
    const actions = el('div', { class: 'actions' });
    if (s.passed && route.level < levels.length) {
        const nextLevel = face(el('button', { type: 'button', class: 'next-level primary' }), 'next', levelNameOf(levels[route.level]), `Try ${levelNameOf(levels[route.level])}`);
        nextLevel.addEventListener('click', () => { startNow = true; location.hash = hashOf({ ...route, level: route.level + 1 }); });
        actions.append(nextLevel);
    }
    const againBtn = face(el('button', { type: 'button', class: s.passed && route.level < levels.length ? 'again' : 'again primary' }), 'restart', 'Again', 'Play again');
    againBtn.addEventListener('click', () => { startNow = true; drawPlay(route); });
    actions.append(againBtn, face(el('a', { class: 'button', href: hashOf({ ...route, level: undefined }) }), 'prev', 'Levels', 'All the levels'));

    screen(header(s.passed ? 'Well done!' : 'Your score', { href: hashOf({ ...route, level: undefined }), label: 'Back' }, false),
        el('p', { class: 'big', 'data-score': String(s.points) }, String(s.points)),
        el('p', { class: 'lead' }, `${s.right} of ${s.of} right${isBest ? ' · a new best!' : ''}`),
        strip, counts,
        s.passed ? null : el('p', { class: 'note' }, route.level < levels.length ? `${passMark(s.of)} right opens the next level.` : `${passMark(s.of)} right of ${s.of} is a pass.`),
        actions);
    actions.querySelector<HTMLElement>('button')?.focus();
}

// ---- Teaching settings ----

let dialog: HTMLDialogElement | null = null;
/** The width at which the settings' groups are drawers, one open at a time: a phone's. */
const NARROW = '(max-width: 700px)';
/** Fits the settings to the window's width where it is not the width they were last fitted to (buildSettings). */
let fitSettings: () => void = () => {};
/** How many times the settings have been opened. The page is drawn again once for each, as they shut (buildSettings). */
let openings = 0;
function openSettings(): void {
    dialog ??= buildSettings();
    openings++;
    for (const input of dialog.querySelectorAll<HTMLInputElement>('input')) {
        if (input.type === 'checkbox') input.checked = settings[input.name as keyof Settings] as boolean;
        else input.checked = input.value === String(settings[input.name as 'tempo']);
    }
    showDelay();
    showKey();
    showWords();
    fitSettings();
    dialog.showModal();
    // Where the keyboard starts: at the top, on the first setting. Left to the browser it was the first group's name,
    // which on a wide screen is no stop and is hidden from a screen reader, or, where the columns scroll, the
    // scrolling box itself, still scrolled to where it was last left. On a phone the first drawer's name is a
    // button, and the browser's own choice of it stands.
    const cols = dialog.querySelector<HTMLElement>('.cols')!;
    cols.scrollTop = 0;
    if (!matchMedia(NARROW).matches) cols.querySelector<HTMLElement>('input')!.focus();
}
/**
 * Where do is, as the settings have it: which of the two ways is chosen, movable or fixed, and "Fixed" drawn with do on its
 * key's step. A key is shown as chosen only while do is fixed in it. While do is movable no key is, since a round may be in
 * any of them; the key is kept all the same, and is the one chosen again when "Fixed" is.
 */
function showKey(): void {
    if (!dialog) return;
    for (const input of dialog.querySelectorAll<HTMLInputElement>('input[name="changeKey"], input[name="key"]'))
        input.checked = input.name === 'changeKey' ? input.value === String(settings.changeKey) : !settings.changeKey && input.value === String(settings.key);
    const drawn = dialog.querySelector('input[name="changeKey"][value="false"] + .card .pic');
    if (drawn) drawn.innerHTML = doStaysOn(KEYS.indexOf(settings.key));
}
/** A card of each kind that the switch for words works on: a fruit character, a hand sign and a note on the stave. */
const WORDED: readonly (readonly [Look, string])[] = [['characters', 'cherry'], ['hands', 'mi'], ['stave', 'g4']];
/** Those cards beside the switch, with their words or without, as the settings have it. (Not before the settings are opened: a stave card is drawn, and its font has come by then.) */
function showWords(): void {
    dialog?.querySelectorAll<HTMLImageElement>('.on-these img').forEach((img, i) => { img.src = pictureOf(...WORDED[i], options()); });
}
/** The device delay as the settings say it, in words. */
const delayWords = () => (settings.tapDelay === 0 ? 'Tap delay: not checked' : `Tap delay: ${settings.tapDelay} ms, allowed for`);
function showDelay(): void {
    const out = dialog?.querySelector('.delay');
    if (out) out.textContent = delayWords();
}
function buildSettings(): HTMLDialogElement {
    /** One of the settings' small drawings: decoration beside words that say the same. */
    const pic = (name: SettingsPicture) => {
        const span = el('span', { class: 'pic', 'aria-hidden': 'true' });
        span.innerHTML = SETTINGS_PICTURES[name];
        return span;
    };
    /** A setting that is on or off: a switch with its words. */
    const check = (name: keyof Settings, label: string, picture?: AppPicture) => el('label', { class: 'switch' }, el('input', { type: 'checkbox', name }),
        ...(picture ? [drawing(appPicture(picture))] : []), el('span', {}, label));
    /**
     * The switch for the words on the cards, with a card of each kind it works on after its own words: each is shown as the
     * switch has it (showWords). The other cards are the same with it on or off, and it does not say otherwise.
     */
    const wordsSwitch = () => {
        const row = check('words', 'Show the words on these cards');
        row.querySelector('input')!.setAttribute('aria-label', 'Show the words on these cards: the fruit characters, the hand signs and the stave notes');
        row.classList.add('for-cards');
        row.append(el('span', { class: 'on-these' }, ...WORDED.map(() => el('img', { alt: '', draggable: 'false' }))));
        return row;
    };
    /** One of a few choices, as a card: the whole card is its radio button. `says` names it where the card's words alone would not. */
    const pick = (name: string, value: string, says: string | null, ...inside: (Node | string)[]) => el('label', { class: 'pick' },
        el('input', { type: 'radio', name, value, ...(says === null ? {} : { 'aria-label': says }) }), el('span', { class: 'card' }, ...inside));
    const checkButton = el('button', { type: 'button', class: 'check-timing' }, 'Check the tap timing');
    // A group of settings: a drawer of its own, so on a phone one is open at a time (as the Result view's style drawers
    // are), with its own colour and its own drawing.
    const drawer = (title: string, kind: 'seen' | 'tempo' | 'heard' | 'pitch', body: HTMLElement) => el('details', { class: `group ${kind}`, open: '' },
        el('summary', {}, pic(kind), el('span', { id: `settings-${kind}` }, title)), body);
    const group = (title: string, kind: 'seen' | 'tempo' | 'heard', ...items: HTMLElement[]) =>
        drawer(title, kind, el('fieldset', { class: 'fields' }, el('legend', { class: 'visually-hidden' }, title), ...items));
    checkButton.addEventListener('click', openTimingCheck);
    const SPEEDS = { 60: ['Slow', 'slow'], 80: ['Steady', 'steady'], 100: ['Quick', 'quick'] } as const;
    const tempo = el('div', { class: 'speeds', role: 'radiogroup', 'aria-labelledby': 'settings-tempo' },
        ...TEMPOS.map((t) => pick('tempo', String(t), null, pic(SPEEDS[t][1]), SPEEDS[t][0])));
    const form = el('form', { method: 'dialog' },
        el('h2', { id: 'settings-title' }, pic('title'), el('span', {}, 'Teaching settings')),
        el('p', { class: 'note' }, 'Each one is separate: choose what helps. They are kept on this device.'),
        // Four groups in two columns, in the order they are read: the first column from its top, then the second. The
        // columns are one box, which is what scrolls in a window too short for them: the row above them, with Done
        // in it, stays put. (On a phone the box and its columns are not boxes at all: the groups are drawers.)
        el('div', { class: 'cols' }, el('div', { class: 'col' },
            // Reduce animation is with what is seen: it was under the speed, in a group named Time, and that group is
            // Tempo now (the owner's word for it, 23 December 2026), which animation is not.
            group('What is seen', 'seen',
                check('light', 'Light each card as it sounds'),
                wordsSwitch(),
                check('calm', 'Reduce animation: nothing grows or slides (on this device, in See Song too)')),
            group('Tempo', 'tempo',
                tempo,
                check('countIn', 'Count four beats in before a rhythm', 'count-in'),
                check('bySpeed', 'Quicker answers score more (shows a speed bar)', 'runner'),
                el('p', { class: 'note tap-rule' }, 'Tapping: within a tenth of a beat is on the beat (green, full points); further off is amber, half points.'),
                el('div', { class: 'tap-check' }, el('span', { class: 'delay' }, delayWords()), checkButton))),
        el('div', { class: 'col' },
            group('What is heard', 'heard',
                check('hearAgain', 'Let it be heard again before answering', 'speaker'),
                check('replayAnswer', 'After a wrong answer, play it again with the right cards'),
                check('readingSound', 'Read the note: play the note as it appears')),
            // Where do is in Pitch: movable or fixed, one choice of two, each a card with its drawing, and under them the
            // key do is fixed in, each key a button. Do is the first note of the scale either way, and is never said to be a
            // pitch: what a teacher picks is a key. (So the second way is not named "Fixed do", which is the name of a way of
            // teaching in which do is always C.) The keys are never out of use: a key pressed is the choice for do to be
            // fixed in it. (It was a switch with a list greyed under it until the switch was turned off, which read as a
            // setting that could not be reached.) The group's own name names the two ways.
            drawer('Pitch: where do is', 'pitch', el('div', { class: 'fields do-choice' },
                el('div', { class: 'do-ways', role: 'radiogroup', 'aria-labelledby': 'settings-pitch' },
                    pick('changeKey', 'true', 'Movable: a new key each round (the steps between notes stay)',
                        pic('doMoves'), el('b', {}, 'Movable'), el('span', { class: 'sub' }, 'a new key each round (the steps between notes stay)')),
                    pick('changeKey', 'false', 'Fixed: every round in the key you choose',
                        pic('doStays'), el('b', {}, 'Fixed'), el('span', { class: 'sub' }, 'every round in the key you choose'))),
                el('p', { class: 'group-label', id: 'key-title' }, 'Fixed in the key of'),
                el('div', { class: 'keys', role: 'radiogroup', 'aria-labelledby': 'key-title' },
                    ...KEYS.map((t) => pick('key', String(t), null, keyName(t)))))))),
        // Done is last, where the keyboard comes to it after every setting; on a wide screen it stands in the first row.
        el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'primary', value: 'done' }, 'Done')));
    form.addEventListener('change', (e) => {
        const input = e.target as HTMLInputElement;
        const value = input.type === 'checkbox' ? input.checked
            : input.name === 'changeKey' ? input.value === 'true'
            : input.name === 'tempo' || input.name === 'key' ? Number(input.value) : input.value;
        if (input.name === 'calm') keepReduce(Boolean(value));
        // A key pressed is the choice for do to be fixed in it.
        settings = settingsFrom({ ...settings, [input.name]: value, ...(input.name === 'key' ? { changeKey: false } : {}) }, reduceOnDevice());
        write(SETTINGS_KEY, JSON.stringify(recordOf(settings)));
        applySettings();
        showKey();
        showWords();
    });
    const d = el('dialog', { class: 'settings', 'aria-labelledby': 'settings-title' }, form);
    // The bells' colours, for the groups' own colours and for do, and the one colour of what is on or chosen: the
    // styles name none of their own.
    for (const [name, colour] of settingsProperties()) d.style.setProperty(name, colour);
    // On a phone the groups are drawers, one open at a time; on a wider screen all four are open, two to a column.
    const narrow = matchMedia(NARROW);
    const groups = [...form.querySelectorAll<HTMLDetailsElement>('details.group')];
    // A group's name opens its drawer on a phone. On a wider screen it opens nothing: there it is no stop for the
    // keyboard and no button to a screen reader (the group is named by its legend), and a press on it does nothing.
    // It was a stop that shut its group at Enter, with no way for a pointer to open it again.
    // When the screen becomes narrow with the dialog open (a window narrowed, a tablet turned, a page zoomed in), the
    // drawer left open is the one the focus is in, or the first if it is in none: with the first always, a key that
    // had the focus was shut away and the focus was on nothing. When it becomes wide with the focus on a drawer's
    // name, which is no stop there, the focus goes on to the first setting under that name.
    // While the tap-timing check is open over the settings the focus is in it, and comes back to its button when it
    // is shut: the drawer left open is then the button's. (It was the first, the button was shut away in another, and
    // the focus came back to nothing.)
    // The width is asked afresh each time, and the answer kept: a browser tells the page of a change of width a moment
    // after it happens, and a press that opens the settings can come first (it did in WebKit, straight after a window
    // was narrowed: the settings opened as a wide screen's, on a group's name that was no button). So the settings
    // are fitted again when they open and when the window changes size, wherever the width is not the one they were
    // last fitted to, as well as when the browser says that it changed.
    let fitted: boolean | null = null;
    const fit = () => {
        const isNarrow = matchMedia(NARROW).matches;
        fitted = isNarrow;
        const at = document.activeElement?.closest('dialog.check') ? checkButton : document.activeElement;
        const held = Math.max(0, groups.findIndex((g) => g.contains(at)));
        groups.forEach((g, i) => {
            g.open = !isNarrow || i === held;
            const handle = g.querySelector('summary')!;
            for (const [name, value] of [['tabindex', '-1'], ['aria-hidden', 'true']]) if (isNarrow) handle.removeAttribute(name); else handle.setAttribute(name, value);
            // The first setting under the name; of a few choices, the one chosen (the keyboard's stop among them).
            if (!isNarrow && handle === document.activeElement) {
                const first = g.querySelector<HTMLInputElement>('input')!;
                (first.type === 'radio' ? g.querySelector<HTMLInputElement>(`input[name="${first.name}"]:checked`) ?? first : first).focus();
            }
        });
    };
    fit();
    fitSettings = () => { if (fitted !== matchMedia(NARROW).matches) fit(); };
    narrow.addEventListener('change', fitSettings);
    window.addEventListener('resize', fitSettings);
    // On a phone the drawer left open is the one opened last, however it was opened: a press, a key, or with no press
    // at all (a browser's find-in-page opens a drawer on what it finds). The openings are read as the changes they
    // are, which come in the order they were made and before anything else is run. (The others were shut when the
    // page heard of an opening, by an event that comes a moment later and on its own: news of an earlier opening
    // could come after a later one, and shut it. Shutting the others at the press mended two presses and no more.)
    // Only the others are shut. The one opened is left as it is: to set it open again would be a change of its own,
    // read in its turn, and so without end.
    const opened = new MutationObserver((changes) => {
        const last = changes.map((c) => c.target as HTMLDetailsElement).filter((g) => g.open).pop();
        if (fitted && last) groups.forEach((o) => { if (o !== last) o.open = false; });
    });
    for (const g of groups) {
        opened.observe(g, { attributes: true, attributeFilter: ['open'] });
        g.querySelector('summary')!.addEventListener('click', (e) => { if (!fitted) e.preventDefault(); });
    }
    // A setting reached by the keyboard is brought into view whole: its row with its words, not its switch alone. (A
    // browser brings in only what has the focus, which is the switch: a row of several lines was left with its
    // words under the foot on a small phone, and its top edge cut where the columns scroll.) The keyboard only. A
    // press on a switch gives it the focus as the button goes down: a row moved then is gone from under the pointer
    // by the time the button comes up, and the press is lost. A choice reached by an arrow key is the keyboard's too,
    // though WebKit does not say that a ring is due there (keyboard-ring.ts): by the page's own note it is brought in
    // as well. On a small phone the fifth of the keys do can be fixed in was ringed, and left 22 px under the foot Done is in.
    form.addEventListener('focusin', (e) => {
        const at = e.target as HTMLElement;
        if (at.matches(':focus-visible') || keysInUse()) (at.closest('label') ?? at).scrollIntoView({ block: 'nearest' });
    });
    // Enter held down is one press here too: repeated on a setting or on Done it shut the settings that the same
    // held key had just opened, and repeated on "Check the tap timing" it opened that check again as it was shut.
    form.addEventListener('keydown', onePress);
    // What changes is drawn again as the settings are shut (the pictures, the levels' cards). The page drawn again
    // has a new button for the settings, and the focus goes to it: it was left on the page's title. Both are done in
    // the turn that shuts the dialog, by Done or by Escape, and not when the page hears that it has shut, which is
    // a moment later: in between the focus was on the old button, and a key pressed then was undone.
    // Once for each opening, and what says so is the opening itself. (It was a mark put up as the page was drawn and
    // taken down when the page heard that the dialog had shut. A browser sends that news with its next picture of
    // the page: settings opened and shut again before it came found the mark still up, and their changes were not
    // drawn. No person is that quick; a check on a machine that drew late was, and failed there.)
    let drawnFor = 0;
    const drawAgain = () => {
        if (play || drawnFor === openings) return;
        drawnFor = openings;
        render();
        root.querySelector<HTMLElement>('.open-settings')?.focus({ preventScroll: true });
    };
    const shut = () => { d.close(); drawAgain(); };
    form.addEventListener('submit', shut);
    d.addEventListener('cancel', shut);
    // (Shut in any other way, the page is drawn again when it hears of it. News that comes while the settings are
    // open again is of an earlier shutting: the page is left as it is under them, to be drawn when these are shut.)
    d.addEventListener('close', () => { if (!d.open) drawAgain(); });
    document.body.append(d);
    return d;
}
/** The tap-timing check, in a dialog of its own over the settings. */
let checker: { inject(offsetMs: number): void } | null = null;
function openTimingCheck(): void {
    const BEATS = 12, beat = 0.75;
    const status = el('p', { class: 'status', role: 'status' }, 'Press Start, then tap the big button with each of the twelve clicks.');
    const pad = el('button', { type: 'button', class: 'pad' }, el('span', {}, 'Tap'));
    const start = el('button', { type: 'button', class: 'primary' }, 'Start');
    const done = el('button', { type: 'button' }, 'Done');
    const d = el('dialog', { class: 'settings check', 'aria-labelledby': 'check-title' },
        el('h2', { id: 'check-title' }, 'Check the tap timing'),
        el('p', { class: 'note' }, 'A teacher or a pupil who keeps a steady beat taps along with the clicks. The delay of this device and its speaker is then allowed for in every tapping activity.'),
        status, pad, el('div', { class: 'actions' }, start, done));
    let taps: number[] = [];
    let running = false;
    const finish = (clicks: number[]) => {
        running = false;
        const delay = delayFrom(clicks, taps);
        if (delay === null) { status.textContent = 'Not enough taps near the clicks to tell. Try again.'; return; }
        settings = settingsFrom({ ...settings, tapDelay: Math.max(TAP_DELAY.min, Math.min(TAP_DELAY.max, delay)) }, reduceOnDevice());
        write(SETTINGS_KEY, JSON.stringify(recordOf(settings)));
        showDelay();
        status.textContent = delay >= 0 ? `Taps reach this device ${delay} ms after the click: that is now allowed for.` : `Taps come ${-delay} ms ahead of the click: that is now allowed for.`;
    };
    start.addEventListener('click', () => {
        taps = [];
        running = true;
        status.textContent = 'Tap with each click…';
        pad.focus();
        const track = takeTrack(BEATS, 0, beat);
        void player.play(track.samples, [{ at: track.end + 0.3, run: () => finish(track.beatTimes.map((t) => (player.heardFrom ?? 0) + t * 1000)) }]);
    });
    const tap = (t: number) => { if (running) { taps.push(t); player.blip(TAP); } };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(e.timeStamp); });
    pad.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(e.timeStamp); } });
    done.addEventListener('click', () => d.close());
    d.addEventListener('close', () => { player.stop(); checker = null; d.remove(); });
    checker = {
        inject(offsetMs) {
            const from = performance.now();
            const clicks = Array.from({ length: BEATS }, (_, i) => from + i * beat * 1000);
            taps = clicks.map((c) => c + offsetMs);
            finish(clicks);
        },
    };
    document.body.append(d);
    d.showModal();
}

function applySettings(): void {
    document.documentElement.toggleAttribute('data-calm', settings.calm);
}

// Test builds only: fixed rounds, and a look at the round being played (production builds drop this; build.spec checks).
if (import.meta.env.MODE === 'test') {
    (window as unknown as { __seesongTest: unknown }).__seesongTest = {
        exercises: {
            seed(n: number) { testSeed = n; },
            /** The first `seconds` of the round's sound, as numbers, with the sample rate: what the pupil hears first. */
            sound: (seconds = 0.4) => {
                if (!play) return null;
                const samples = timedOf(play, play.rounds[play.index]).samples;
                return { rate: SAMPLE_RATE, head: Array.from(samples.subarray(0, Math.round(seconds * SAMPLE_RATE))) };
            },
            round: () => (play ? {
                ...play.rounds[play.index], index: play.index, heard: play.heard, replays: play.replays, answered: play.answered,
                clock: play.clockFrom !== null, points: play.results.reduce((s, r) => s + r.points, 0), results: play.results,
            } : null),
            settings: () => settings,
            staveCard: (note: string, words: boolean) => pictureOf('stave', note, { words }),
            pitchCard: (note: string) => pictureOf('pitches', note, { words: true }),
            ready: () => picturesReady(),
            /** A note of a tune on the stave as a slot shows it after the answer: the right note alone, or with the pupil's over it. */
            answerCard: (right: string, yours: string | null, words: boolean) => (yours === null ? pictureOf('stave', right, options(words)) : answerOf(right, yours, options(words))),
            /** Tap a take at these times (in beats from the first beat to tap) and judge it at once. */
            tap: (taps: Tap[]) => { currentTake?.inject(taps); },
            /** Tap a take on the page's clock, `ms` after its first beat is heard, as a real tap is timed; judge it at once. */
            tapOnClock: (ms: number[]) => { currentTake?.injectOnClock(ms); },
            /** The take being tapped: how many taps it has and whether it is listening for them. */
            take: () => (currentTake ? { taps: currentTake.taps(), collecting: currentTake.collecting() } : null),
            /** Finish the tap-timing check as if each tap came `offsetMs` after its click. */
            checkTiming: (offsetMs: number) => { checker?.inject(offsetMs); },
        },
    };
}

applySettings();
// An activity being played is not to have Ensemble put in its place by a board that is sent there.
leaveEnsembleTab();
injectVercelAnalytics();
window.addEventListener('hashchange', render);
// A choice reached by an arrow key is ringed in every browser (keyboard-ring.ts).
noteTheKeyboard();
void picturesReady().then(render);
