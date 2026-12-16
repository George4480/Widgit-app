// The Resources page (resources/index.html): the premade listening activities of Rhythm or Pitch, chosen by the
// address's hash. Screens, all drawn here: the activities (with the cards to use), a level, then the rounds, then the
// score. The rules are src/exercises/model.ts and the sounds src/exercises/sound.ts; this only draws and listens.

import { inject as injectVercelAnalytics } from '@vercel/analytics';
import { CARD_FILES } from '../workspace/card-art';
import { RESOURCE_SETS } from '../teach/resource-sets';
import { dictationPoints, LEVELS, LOOKS, pointsFor, roundsOf, summary, ROUNDS, type Area, type Kind, type Look, type Round } from './model';
import { clamp, melody, rhythm, SAMPLE_RATE } from './sound';

const NAMES = new Map(RESOURCE_SETS.flatMap((s) => s.cards.map((c) => [c.id, c] as const)));
const nameOf = (id: string) => NAMES.get(id)?.name ?? id;
const saysOf = (id: string) => NAMES.get(id)?.says ?? id;

const AREA_TITLE: Record<Area, string> = { rhythm: 'Rhythm', pitch: 'Pitch' };
const LOOK_NAME: Record<Look, string> = { characters: 'Characters', syllables: 'Syllables', bells: 'Bells', hands: 'Hand signs' };
const KINDS: Record<Area, Record<Kind, { title: string; about: string }>> = {
    pitch: {
        perception: { title: 'Aural perception', about: 'See and hear the first note. Hear the second: which card is it?' },
        dictation: { title: 'Melodic dictation', about: 'Hear a short tune. The first note is shown: build the rest.' },
    },
    rhythm: {
        perception: { title: 'Aural perception', about: 'See and hear the first beat. Hear the second: which card is it?' },
        dictation: { title: 'Rhythmic dictation', about: 'Hear four beats. The first is shown: build the rest.' },
    },
};

const root = document.getElementById('ex') as HTMLElement;
const areaOf = (hash: string): Area => (hash.replace(/^#/, '').toLowerCase() === 'pitch' ? 'pitch' : 'rhythm');

interface Play {
    area: Area;
    look: Look;
    kind: Kind;
    levelIndex: number;
    rounds: Round[];
    index: number;
    right: number;
    score: number;
    /** Dictation: the cards chosen so far (the first is given). */
    answer: string[];
    /** When the clock started for this round (the last sound of the pattern), or null before the sound has played. */
    clockFrom: number | null;
    answered: boolean;
}

const state = {
    area: areaOf(location.hash),
    look: LOOKS[areaOf(location.hash)][0] as Look,
    play: null as Play | null,
};

// Sound. One context, made on the first press (a browser plays nothing before one).
let audio: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let soundTimer = 0;
function sound(samples: Float64Array, onLastStart: () => void, lastStart: number): void {
    audio ??= new AudioContext();
    void audio.resume();
    playing?.stop();
    window.clearTimeout(soundTimer);
    const buffer = audio.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.getChannelData(0).set(clamp(samples));
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
    playing = source;
    soundTimer = window.setTimeout(onLastStart, lastStart * 1000);
}

/** The sound of a round, and when its last card starts (seconds). Rhythm counts in for a dictation. */
function soundOf(play: Play, round: Round): { samples: Float64Array; last: number } {
    if (play.area === 'pitch') {
        const m = melody(round.sequence);
        return { samples: m.samples, last: m.starts[m.starts.length - 1] };
    }
    const r = rhythm(round.sequence, play.kind === 'dictation' ? 4 : 0);
    return { samples: r.samples, last: r.starts[r.starts.length - 1] };
}

// Best scores, kept on this device only.
const bestKey = (p: Pick<Play, 'look' | 'kind' | 'levelIndex'>) => `seesong.exercise.best.${p.look}.${p.kind}.${p.levelIndex}`;
function bestOf(p: Pick<Play, 'look' | 'kind' | 'levelIndex'>): number {
    try { return Number(localStorage.getItem(bestKey(p))) || 0; } catch { return 0; }
}
function keepBest(p: Play): boolean {
    if (p.score <= bestOf(p)) return false;
    try { localStorage.setItem(bestKey(p), String(p.score)); } catch { /* private browsing: not kept */ }
    return true;
}

// Drawing.
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v;
        else node.setAttribute(k, v);
    }
    node.append(...children);
    return node;
}
function cardPicture(id: string): HTMLElement {
    return el('img', { src: CARD_FILES[id].url, alt: '', width: '1024', height: '1024', draggable: 'false' });
}
function screen(title: string, back: { href?: string; label: string; onClick?: () => void }, ...body: Node[]): void {
    const backLink = el('a', { class: 'back', href: back.href ?? '#' }, back.label);
    if (back.onClick) backLink.addEventListener('click', (e) => { e.preventDefault(); back.onClick!(); });
    const h1 = el('h1', { tabindex: '-1' }, title);
    root.replaceChildren(el('header', { class: 'bar' }, backLink, h1), ...body);
    h1.focus({ preventScroll: true });
}

function drawHome(): void {
    state.play = null;
    playing?.stop();
    const area = state.area;
    document.title = `${AREA_TITLE[area]} resources — See Song`;
    const looks = el('div', { class: 'looks', role: 'radiogroup', 'aria-label': 'Cards to use' });
    for (const look of LOOKS[area]) {
        const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(look === state.look), 'data-look': look }, LOOK_NAME[look]);
        b.addEventListener('click', () => { state.look = look; drawHome(); });
        looks.append(b);
    }
    const kinds = el('ul', { class: 'kinds' });
    for (const kind of ['perception', 'dictation'] as Kind[]) {
        const first = LEVELS[state.look][kind][0];
        const pic = el('div', { class: 'tile' }, cardPicture(first.cards[0]), el('span', { class: 'q', 'aria-hidden': 'true' }, '?'));
        const b = el('button', { type: 'button', class: 'door', 'data-kind': kind }, pic,
            el('span', { class: 'word' }, KINDS[area][kind].title), el('span', { class: 'desc' }, KINDS[area][kind].about));
        b.addEventListener('click', () => drawLevels(kind));
        kinds.append(el('li', {}, b));
    }
    screen(`${AREA_TITLE[area]} resources`, { href: `/#${area}`, label: `Back to ${AREA_TITLE[area]}` },
        el('p', { class: 'lead' }, 'Cards to use'), looks, kinds);
}

function drawLevels(kind: Kind): void {
    const area = state.area;
    const list = el('ol', { class: 'levels' });
    LEVELS[state.look][kind].forEach((level, i) => {
        const best = bestOf({ look: state.look, kind, levelIndex: i });
        const b = el('button', { type: 'button', 'data-level': String(i + 1) },
            el('span', { class: 'word' }, level.name), el('span', { class: 'desc' }, level.about),
            el('span', { class: 'cards' }, ...level.cards.map(cardPicture)),
            el('span', { class: 'best' }, best ? `Best: ${best}` : ''));
        b.addEventListener('click', () => start(kind, i));
        list.append(el('li', {}, b));
    });
    screen(KINDS[area][kind].title, { label: 'Back', onClick: drawHome }, el('p', { class: 'lead' }, `${LOOK_NAME[state.look]}: choose a level.`), list);
}

function start(kind: Kind, levelIndex: number): void {
    const level = LEVELS[state.look][kind][levelIndex];
    const seed = testSeed ?? Math.floor(Math.random() * 2 ** 31);
    state.play = { area: state.area, look: state.look, kind, levelIndex, rounds: roundsOf(level, kind, seed), index: 0, right: 0, score: 0, answer: [], clockFrom: null, answered: false };
    drawRound();
}

function drawRound(): void {
    const play = state.play!;
    const round = play.rounds[play.index];
    const level = LEVELS[play.look][play.kind][play.levelIndex];
    play.answer = [round.sequence[0]];
    play.clockFrom = null;
    play.answered = false;

    const slots = el('ol', { class: 'slots', 'aria-label': 'The pattern' });
    round.sequence.forEach((id, i) => {
        slots.append(el('li', { class: i === 0 ? 'slot given' : 'slot', 'aria-label': i === 0 ? nameOf(id) : 'To find' },
            i === 0 ? cardPicture(id) : el('span', { class: 'q', 'aria-hidden': 'true' }, '?')));
    });
    const status = el('p', { class: 'status', role: 'status' }, 'Press Play to listen.');
    const playBtn = el('button', { type: 'button', class: 'play primary' }, 'Play');
    const undo = el('button', { type: 'button', class: 'undo', hidden: '' }, 'Undo');
    const next = el('button', { type: 'button', class: 'next primary', hidden: '' }, play.index + 1 < ROUNDS ? 'Next' : 'See my score');
    const choices = el('div', { class: 'choices', role: 'group', 'aria-label': 'Choose a card' });
    for (const id of round.choices) {
        const b = el('button', { type: 'button', class: 'choice', 'data-card': id, 'aria-label': saysOf(id) }, cardPicture(id));
        b.addEventListener('click', () => choose(id, b));
        choices.append(b);
    }

    const listen = () => {
        const { samples, last } = soundOf(play, round);
        status.textContent = 'Listen…';
        playBtn.textContent = 'Hear again';
        sound(samples, () => {
            // The clock starts with the last card's sound, once only: hearing it again gives no extra time.
            if (play.clockFrom === null) play.clockFrom = performance.now();
            if (!play.answered) status.textContent = play.kind === 'perception' ? 'Which card was the second one?' : 'Build the pattern.';
        }, last);
    };
    playBtn.addEventListener('click', listen);

    const fill = () => {
        const cells = slots.querySelectorAll<HTMLElement>('.slot');
        cells.forEach((cell, i) => {
            if (i === 0) return;
            const id = play.answer[i];
            cell.replaceChildren(id ? cardPicture(id) : el('span', { class: 'q', 'aria-hidden': 'true' }, '?'));
            cell.setAttribute('aria-label', id ? nameOf(id) : 'To find');
        });
        undo.hidden = play.answered || play.answer.length < 2;
    };
    const elapsed = () => (play.clockFrom === null ? 0 : performance.now() - play.clockFrom);
    const finish = (right: boolean, points: number, marks: boolean[]) => {
        play.answered = true;
        if (right) play.right++;
        play.score += points;
        score.textContent = `Score ${play.score}`;
        slots.querySelectorAll<HTMLElement>('.slot').forEach((cell, i) => {
            if (i === 0) return;
            cell.classList.add(marks[i] ? 'right' : 'wrong');
            if (!marks[i]) cell.replaceChildren(cardPicture(round.sequence[i]));
            cell.setAttribute('aria-label', nameOf(round.sequence[i]));
        });
        status.textContent = right ? `Yes! +${points}` : points ? `Nearly. +${points}. The right cards are shown.` : `Not quite. It was ${round.sequence.slice(1).map(nameOf).join(', ')}.`;
        root.dataset.result = right ? 'right' : 'wrong';
        for (const b of choices.querySelectorAll('button')) b.disabled = true;
        undo.hidden = true;
        next.hidden = false;
        next.focus();
    };
    const choose = (id: string, button: HTMLButtonElement) => {
        if (play.answered) return;
        if (play.clockFrom === null) {
            // A press before the sound has been heard: play it first.
            listen();
            return;
        }
        play.answer.push(id);
        button.classList.add('picked');
        window.setTimeout(() => button.classList.remove('picked'), 200);
        fill();
        if (play.answer.length < round.sequence.length) return;
        if (play.kind === 'perception') {
            const right = id === round.sequence[1];
            finish(right, pointsFor(elapsed(), right), [true, right]);
        } else {
            const r = dictationPoints(play.answer, round.sequence, elapsed());
            finish(r.right, r.points, r.marks);
        }
    };
    undo.addEventListener('click', () => { if (play.answer.length > 1) { play.answer.pop(); fill(); } });
    next.addEventListener('click', () => {
        delete root.dataset.result;
        play.index++;
        if (play.index < ROUNDS) { drawRound(); listenSoon(); } else drawEnd();
    });

    const score = el('span', { class: 'score' }, `Score ${play.score}`);
    screen(`${KINDS[play.area][play.kind].title} · ${level.name}`, { label: 'Stop', onClick: () => drawLevels(play.kind) },
        el('p', { class: 'progress' }, el('span', { class: 'round' }, `Round ${play.index + 1} of ${ROUNDS}`), score),
        slots, el('div', { class: 'actions' }, playBtn, undo, next), status, choices);
    listenSoon = () => listen();
}
/** After Next the round's sound starts at once (the press was the gesture); the first round waits for Play. */
let listenSoon: () => void = () => {};

function drawEnd(): void {
    const play = state.play!;
    const level = LEVELS[play.look][play.kind];
    const s = summary(play.right);
    const isBest = keepBest(play);
    const again = el('button', { type: 'button', class: 'again' }, 'Play again');
    again.addEventListener('click', () => { start(play.kind, play.levelIndex); listenSoon(); });
    const levels = el('button', { type: 'button' }, 'Choose a level');
    levels.addEventListener('click', () => drawLevels(play.kind));
    const actions = el('div', { class: 'actions' }, again, levels);
    if (s.passed && play.levelIndex + 1 < level.length) {
        const nextLevel = el('button', { type: 'button', class: 'next-level primary' }, `Try ${level[play.levelIndex + 1].name}`);
        nextLevel.addEventListener('click', () => { start(play.kind, play.levelIndex + 1); listenSoon(); });
        actions.prepend(nextLevel);
    }
    screen('Your score', { label: 'Back', onClick: drawHome },
        el('p', { class: 'big', 'data-score': String(play.score) }, String(play.score)),
        el('p', { class: 'lead' }, `${s.right} of ${s.of} right${isBest ? ' · a new best!' : ''}`),
        el('p', { class: 'note' }, s.passed ? 'Well done.' : 'Keep practising: six right opens the next level.'),
        actions);
    actions.querySelector<HTMLElement>('button')?.focus();
}

// Test builds only: fixed rounds, and a look at the round being played (production builds drop this; build.spec checks).
let testSeed: number | null = null;
if (import.meta.env.MODE === 'test') {
    (window as unknown as { __seesongTest: unknown }).__seesongTest = {
        exercises: {
            seed(n: number) { testSeed = n; },
            round: () => (state.play ? { ...state.play.rounds[state.play.index], index: state.play.index, score: state.play.score, right: state.play.right, clock: state.play.clockFrom !== null } : null),
        },
    };
}

injectVercelAnalytics();
drawHome();
window.addEventListener('hashchange', () => {
    state.area = areaOf(location.hash);
    state.look = LOOKS[state.area][0];
    drawHome();
});
