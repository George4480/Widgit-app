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
import { RESOURCE_SETS } from '../teach/resource-sets';
import {
    ACTIVITIES, activityOf, levelsOf, mostFor, outcomeOf, pictureId, pointsFor, roundsOf, scoreOf, summary, ROUNDS,
    type Activity, type Area, type Kind, type Level, type Look, type Outcome, type Round, type RoundResult,
} from './model';
import { SETTINGS_KEY, TEMPOS, beatSeconds, parseSettings, settingsFrom, type Settings, type Tempo } from './settings';
import { melody, rhythm, type Timed } from './sound';
import { Player, type Cue } from './player';
import { pictureOf, picturesReady } from './pictures';
import { hashOf, routeOf, type Route } from './route';

const CARDS = new Map(RESOURCE_SETS.flatMap((s) => s.cards.map((c) => [c.id, c] as const)));
const nameOf = (look: Look, id: string) => CARDS.get(pictureId(look, id))?.name ?? CARDS.get(id)?.name ?? id;
const saysOf = (look: Look, id: string) => CARDS.get(pictureId(look, id))?.says ?? nameOf(look, id);

const AREA_TITLE: Record<Area, string> = { rhythm: 'Rhythm', pitch: 'Pitch', notation: 'Notation' };
const LOOK_NAME: Record<Look, string> = { characters: 'Characters', syllables: 'Syllables', bells: 'Bells', hands: 'Hand signs', stave: 'Stave' };
const OUTCOME: Record<Outcome, string> = { independent: 'Right without help', prompted: 'Right after hearing it again', 'not-yet': 'Not yet' };

// What is kept on this device: the teaching settings, each activity's last look, and the best score of each level.
function read(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* private browsing: not kept */ }
}
const lookKey = (area: Area, kind: Kind) => `seesong.exercise.look.${area}.${kind}`;
const bestKey = (r: Required<Route>) => `seesong.exercise.best.${r.area}.${r.kind}.${r.look}.${r.level}`;

const root = document.getElementById('ex') as HTMLElement;
const player = new Player();
let settings: Settings = parseSettings(read(SETTINGS_KEY), matchMedia('(prefers-reduced-motion: reduce)').matches);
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
const options = (words = settings.words) => ({ words, colour: settings.colour });
const picture = (look: Look, id: string, words?: boolean) => el('img', { src: pictureOf(look, id, options(words)), alt: '', draggable: 'false' });
const mark = (text: string, cls = 'q') => el('span', { class: cls, 'aria-hidden': 'true' }, text);

/** The look an activity was last used in, or its first. */
function lookFor(area: Area, activity: Activity): Look {
    const kept = read(lookKey(area, activity.kind)) as Look | null;
    return kept && activity.looks.includes(kept) ? kept : activity.looks[0];
}
/** The look a slot is drawn in: a reading round shows its note on the stave and is answered in the activity's look. */
const slotLook = (kind: Kind, index: number, look: Look): Look => (kind === 'reading' && index === 0 ? 'stave' : look);

function screen(head: HTMLElement, ...body: (Node | null)[]): void {
    root.replaceChildren(head, ...body.filter((n): n is Node => n !== null));
    head.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
}
function header(title: string, back: { href: string; label: string }, withSettings: boolean): HTMLElement {
    const bar = el('header', { class: 'bar' }, el('a', { class: 'back', href: back.href }, back.label), el('h1', { tabindex: '-1' }, title));
    if (withSettings) {
        const open = el('button', { type: 'button', class: 'open-settings', 'aria-haspopup': 'dialog' }, 'Teaching settings');
        open.addEventListener('click', openSettings);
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
        history.replaceState(null, '', hashOf({ ...route, look: lookFor(route.area, activity) }));
        return render();
    }
    write(lookKey(route.area, route.kind), route.look);
    if (!route.level) return drawLevels(route as Required<Omit<Route, 'level'>>);
    drawPlay(route as Required<Route>);
}

function drawHome(area: Area): void {
    document.title = `${AREA_TITLE[area]} resources — See Song`;
    const list = el('ul', { class: 'kinds' });
    for (const activity of ACTIVITIES[area]) {
        const look = lookFor(area, activity);
        const first = levelsOf(area, activity.kind, look)[0].cards[0];
        const preview = el('span', { class: 'preview', 'aria-hidden': 'true' },
            picture(slotLook(activity.kind, 0, look), first, activity.kind === 'reading' ? false : undefined),
            mark('?'), activity.kind === 'dictation' ? mark('?') : null);
        list.append(el('li', {}, el('a', { class: 'door', href: hashOf({ area, kind: activity.kind }), 'data-kind': activity.kind },
            preview, el('span', { class: 'word' }, activity.title), el('span', { class: 'desc' }, activity.about))));
    }
    screen(header(`${AREA_TITLE[area]} resources`, { href: `/#${area}`, label: `Back to ${AREA_TITLE[area]}` }, true), list);
}

function drawLevels(route: Required<Omit<Route, 'level'>>): void {
    const { area, kind, look } = route;
    const activity = activityOf(area, kind)!;
    document.title = `${activity.title} — ${AREA_TITLE[area]} resources — See Song`;
    let looks: HTMLElement | null = null;
    if (activity.looks.length > 1) {
        looks = el('div', { class: 'looks', role: 'radiogroup', 'aria-label': kind === 'reading' ? 'Answer with' : 'Cards' },
            el('span', { class: 'looks-label', 'aria-hidden': 'true' }, kind === 'reading' ? 'Answer with' : 'Cards'));
        for (const l of activity.looks) {
            const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(l === look), 'data-look': l }, LOOK_NAME[l]);
            b.addEventListener('click', () => { if (l !== look) location.replace(hashOf({ area, kind, look: l })); });
            looks.append(b);
        }
    }
    const list = el('ol', { class: 'levels' });
    levelsOf(area, kind, look).forEach((level, i) => {
        const best = Number(read(bestKey({ area, kind, look, level: i + 1 }))) || 0;
        list.append(el('li', {}, el('a', { class: 'level', href: hashOf({ area, kind, look, level: i + 1 }), 'data-level': String(i + 1) },
            el('span', { class: 'word' }, level.name),
            el('span', { class: 'best' }, best ? `Best: ${best}` : ''),
            el('span', { class: 'desc' }, level.about),
            el('span', { class: 'cards', 'aria-hidden': 'true' }, ...level.cards.map((id) => picture(look, id))))));
    });
    screen(header(activity.title, { href: hashOf({ area }), label: 'Back' }, true), looks, list);
}

interface Play {
    readonly route: Required<Route>;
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

function drawPlay(route: Required<Route>): void {
    const activity = activityOf(route.area, route.kind)!;
    const level = levelsOf(route.area, route.kind, route.look)[route.level - 1];
    document.title = `${activity.title}, ${level.name} — See Song`;
    play = {
        route, activity, level,
        rounds: roundsOf(level, route.kind, testSeed ?? Math.floor(Math.random() * 2 ** 31)),
        index: 0, results: [], answer: [], replays: 0, started: false, heard: -1, clockFrom: null, answered: false,
    };
    const now = startNow;
    startNow = false;
    drawRound(now);
}

/** The round's sound, timed: a rhythm (counted in, if the teacher wishes), a tune, or a reading round's one note. */
function timedOf(p: Play, round: Round): Timed {
    const beat = beatSeconds(settings.tempo);
    if (p.route.area === 'rhythm') return rhythm(round.sequence, settings.countIn ? 4 : 0, beat);
    if (p.activity.kind === 'reading') return melody([round.sequence[0]], beat);
    return melody(round.sequence, beat);
}

function drawRound(startAtOnce: boolean): void {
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
    const beats = timed.countIn.length ? el('ol', { class: 'beats', 'aria-hidden': 'true' }, ...timed.countIn.map(() => el('li', {}))) : null;
    const speed = settings.bySpeed ? el('div', { class: 'speed', 'aria-hidden': 'true' }, el('span', { class: 'fill' })) : null;
    const status = el('p', { class: 'status', role: 'status' }, reading ? 'Press Show me.' : 'Press Play to listen.');
    const score = el('span', { class: 'score' }, `Score ${p.results.reduce((s, r) => s + r.points, 0)}`);
    const main = el('button', { type: 'button', class: 'play primary' }, reading ? 'Show me' : 'Play');
    const undo = el('button', { type: 'button', class: 'undo', hidden: '' }, 'Undo');
    const again = el('button', { type: 'button', class: 'again', hidden: '' }, 'Hear it with the cards');
    const next = el('button', { type: 'button', class: 'next primary', hidden: '' }, p.index + 1 < ROUNDS ? 'Next' : 'See my score');
    const choices = el('div', { class: 'choices', role: 'group', 'aria-label': 'Choose a card' });
    choices.style.setProperty('--c', String(round.choices.length));
    // What each card is called to a screen reader: what it says, or its name where two would say the same (do and the high do).
    const said = round.choices.map((id) => saysOf(look, id));
    const labelOf = (id: string, i: number) => (said.indexOf(said[i]) !== said.lastIndexOf(said[i]) ? nameOf(look, id) : said[i]);
    for (const [i, id] of round.choices.entries()) {
        const b = el('button', { type: 'button', class: 'choice', 'data-card': id, 'aria-label': labelOf(id, i) }, picture(look, id));
        b.addEventListener('click', () => choose(id, b));
        choices.append(b);
    }

    const show = (i: number, id: string) => {
        const cell = cells()[i];
        cell.classList.remove('waiting');
        cell.replaceChildren(picture(slotLook(kind, i, look), id, reading && i === 0 ? false : undefined));
        cell.setAttribute('aria-label', reading && i === 0 ? 'A note on the stave' : nameOf(slotLook(kind, i, look), id));
    };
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
        status.textContent = reading ? `Which ${look === 'hands' ? 'hand sign' : 'bell'} is it?` : kind === 'perception' ? 'Which card was the second one?' : 'Build the pattern.';
    };

    /** Play the round's sound with its cues: the count-in, then each card shown (the first) and lit as it sounds. */
    const sound = (withCards: boolean) => {
        const cues: Cue[] = [];
        timed.countIn.forEach((t, k) => cues.push({ at: t, run: () => lightBeat(k) }));
        timed.starts.forEach((t, i) => cues.push({ at: t, run: () => {
            lightBeat(null);
            if (i === 0 && reading) light(0);
            if (reading) return;
            if (i === 0) show(0, round.sequence[0]);
            if (withCards && i > 0) show(i, round.sequence[i]);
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
     * Reading: a second press of the same kind in the moment after the note appears is the rest of a double click, not a
     * second press: not a "Hear it" after "Show me", and not an answer after a card press that showed the note. A press of
     * a card after "Show me" is an answer at once, however quick.
     */
    const SETTLE_MS = 400;
    let mainSettles = 0, cardsSettle = 0;
    const listen = (byCard = false) => {
        if (p.answered || performance.now() < mainSettles) return;
        p.started = true;
        if (reading) {
            if (p.heard < 0) {
                show(0, round.sequence[0]);
                p.heard = 1;
                mainSettles = performance.now() + SETTLE_MS;
                if (byCard) cardsSettle = mainSettles;
                startClock();
                prompt();
                if (!settings.readingSound) { hide(main); return; }
            } else p.replays++;
            main.textContent = 'Hear it';
            if (!settings.hearAgain) hide(main);
            sound(false);
            return;
        }
        if (p.clockFrom !== null) p.replays++;
        status.textContent = 'Listen…';
        main.textContent = 'Hear it again';
        if (!settings.hearAgain) hide(main);
        sound(false);
    };
    main.addEventListener('click', () => listen());

    const fill = () => {
        cells().forEach((cell, i) => {
            if (i === 0) return;
            const id = p.answer[i];
            if (id) show(i, id);
            else { cell.replaceChildren(mark('?')); cell.setAttribute('aria-label', 'To find'); }
        });
        if (p.answered || p.answer.length < 2) hide(undo);
        else undo.hidden = false;
    };
    const choose = (id: string, button: HTMLButtonElement) => {
        if (p.answered || performance.now() < cardsSettle) return;
        if (!p.started) { listen(true); return; }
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
        cells().forEach((cell, i) => {
            if (i === 0) return;
            cell.classList.add(result.marks[i] ? 'right' : 'wrong');
            if (!result.marks[i]) show(i, round.sequence[i]);
        });
        const found = result.marks.slice(1).filter(Boolean).length;
        status.textContent = result.right ? `Yes! +${result.points}`
            : found > 0 ? `Nearly: +${result.points}. The right cards are shown.`
            : kind === 'dictation' ? 'Not yet. The right cards are shown.'
            : `Not yet: it ${reading ? 'is' : 'was'} ${nameOf(look, round.sequence[last])}.`;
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
        if (p.index < ROUNDS) drawRound(true);
        else drawEnd();
    });

    delete root.dataset.result;
    screen(header(`${p.activity.title} · ${p.level.name}`, { href: hashOf({ area: p.route.area, kind, look }), label: 'Stop' }, false),
        el('p', { class: 'progress' }, el('span', { class: 'round' }, `Round ${p.index + 1} of ${ROUNDS}`), score),
        beats, slots, speed,
        el('div', { class: 'actions' }, main, undo, again, next),
        status, choices);
    if (startAtOnce) listen();
}

function drawEnd(): void {
    quiet();
    const p = play!;
    const { route } = p;
    const s = summary(p.results);
    const levels = levelsOf(route.area, route.kind, route.look);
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
        const nextLevel = el('button', { type: 'button', class: 'next-level primary' }, `Try ${levels[route.level].name}`);
        nextLevel.addEventListener('click', () => { startNow = true; location.hash = hashOf({ ...route, level: route.level + 1 }); });
        actions.append(nextLevel);
    }
    const againBtn = el('button', { type: 'button', class: s.passed && route.level < levels.length ? 'again' : 'again primary' }, 'Play again');
    againBtn.addEventListener('click', () => { startNow = true; drawPlay(route); });
    actions.append(againBtn, el('a', { class: 'button', href: hashOf({ area: route.area, kind: route.kind, look: route.look }) }, 'Choose a level'));

    screen(header(s.passed ? 'Well done!' : 'Your score', { href: hashOf({ area: route.area, kind: route.kind, look: route.look }), label: 'Back' }, false),
        el('p', { class: 'big', 'data-score': String(s.points) }, String(s.points)),
        el('p', { class: 'lead' }, `${s.right} of ${s.of} right${isBest ? ' · a new best!' : ''}`),
        strip, counts,
        s.passed ? null : el('p', { class: 'note' }, route.level < levels.length ? 'Six right opens the next level.' : 'Six right of eight is a pass.'),
        actions);
    actions.querySelector<HTMLElement>('button')?.focus();
}

// ---- Teaching settings ----

let dialog: HTMLDialogElement | null = null;
function openSettings(): void {
    dialog ??= buildSettings();
    for (const input of dialog.querySelectorAll<HTMLInputElement>('input')) {
        if (input.type === 'checkbox') input.checked = settings[input.name as keyof Settings] as boolean;
        else input.checked = Number(input.value) === settings.tempo;
    }
    dialog.showModal();
}
function buildSettings(): HTMLDialogElement {
    const check = (name: keyof Settings, label: string) => el('label', { class: 'switch' }, el('input', { type: 'checkbox', name }), el('span', {}, label));
    const tempo = el('div', { class: 'tempo', role: 'radiogroup', 'aria-label': 'Speed' },
        ...TEMPOS.map((t) => el('label', {}, el('input', { type: 'radio', name: 'tempo', value: String(t) }), el('span', {}, { 60: 'Slow', 80: 'Steady', 100: 'Quick' }[t]))));
    const form = el('form', { method: 'dialog' },
        el('h2', { id: 'settings-title' }, 'Teaching settings'),
        el('p', { class: 'note' }, 'Each one is separate: choose what helps. They are kept on this device.'),
        el('fieldset', {}, el('legend', {}, 'What is seen'),
            check('light', 'Light each card as it sounds'),
            check('words', 'Show the words on the hand signs and the stave notes'),
            check('colour', 'Colour the stave notes like their bells')),
        el('fieldset', {}, el('legend', {}, 'What is heard'),
            check('hearAgain', 'Offer "Hear it again" before answering'),
            check('replayAnswer', 'After a wrong answer, play it again with the right cards'),
            check('readingSound', 'Read the note: play the note as it appears')),
        el('fieldset', {}, el('legend', {}, 'Time'),
            tempo,
            check('countIn', 'Count four beats in before a rhythm'),
            check('bySpeed', 'Quicker answers score more (shows a speed bar)'),
            check('calm', 'Calm motion: nothing grows or slides')),
        el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'primary', value: 'done' }, 'Done')));
    form.addEventListener('change', (e) => {
        const input = e.target as HTMLInputElement;
        const value: boolean | Tempo = input.type === 'checkbox' ? input.checked : (Number(input.value) as Tempo);
        settings = settingsFrom({ ...settings, [input.name]: value }, settings.calm);
        write(SETTINGS_KEY, JSON.stringify(settings));
        applySettings();
    });
    const d = el('dialog', { class: 'settings', 'aria-labelledby': 'settings-title' }, form);
    // What changes is drawn again once the settings are shut (the pictures, the levels' cards).
    d.addEventListener('close', () => { if (!play) render(); });
    document.body.append(d);
    return d;
}
function applySettings(): void {
    document.documentElement.toggleAttribute('data-calm', settings.calm);
}

// Test builds only: fixed rounds, and a look at the round being played (production builds drop this; build.spec checks).
if (import.meta.env.MODE === 'test') {
    (window as unknown as { __seesongTest: unknown }).__seesongTest = {
        exercises: {
            seed(n: number) { testSeed = n; },
            round: () => (play ? {
                ...play.rounds[play.index], index: play.index, heard: play.heard, replays: play.replays, answered: play.answered,
                clock: play.clockFrom !== null, points: play.results.reduce((s, r) => s + r.points, 0), results: play.results,
            } : null),
            settings: () => settings,
            staveCard: (note: string, colour: boolean, words: boolean) => pictureOf('stave', note, { colour, words }),
            ready: () => picturesReady(),
        },
    };
}

applySettings();
injectVercelAnalytics();
window.addEventListener('hashchange', render);
void picturesReady().then(render);
