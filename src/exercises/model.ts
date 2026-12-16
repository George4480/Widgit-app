// The ready-made activities (Resources): listening and reading exercises in levels, each level a set of rounds.
//
// The activities, by area:
//  - Rhythm and Pitch. Aural perception: the first card is shown as it sounds; the next sound comes with no card, and
//    the pupil picks its card (now and then the same card again: hearing that a note is the same is a skill of its own).
//    Dictation: a pattern is heard, its first card is shown, and the pupil builds the rest in order.
//  - Notation. Reading: a note on the stave is shown and the pupil picks its bell (or hand sign). Perception and
//    dictation as above, answered with the stave cards.
// Every answer needs listening (or, for reading, reading): every level has at least three cards, so whatever card is
// shown at least two other answers are possible; the same card again (unison) is an answer too, in one or two rounds of
// each eight, never two rounds running; and over a level each card in play is asked for about as often as any other,
// never three times running. The quicker a right answer, the more it scores.
//
// Pure: no page and no sound. The rounds come from a seeded generator, so a test can say exactly what a level asks.

import { seededRandom } from '../audio/synth';
import { CARD_NOTES } from '../teach/resource-sets';

export type Area = 'rhythm' | 'pitch' | 'notation';
export type Kind = 'perception' | 'dictation' | 'reading';
/** How a card is drawn: the fruit characters or the syllables (Rhythm); the bells, the hand signs or a note on the stave (Pitch and Notation). */
export type Look = 'characters' | 'syllables' | 'bells' | 'hands' | 'stave';

export interface Level {
    readonly name: string;
    /** What the level asks, in a line. */
    readonly about: string;
    /** The cards in play: rhythm cards by their id; notes by name (do … do-high), drawn in whichever look is chosen (`pictureId`). */
    readonly cards: readonly string[];
    /** Dictation: how many cards long a pattern is. */
    readonly length: number;
    /** Dictation of a tune: the widest step between two notes in a row, in steps of the scale, so the tune can be sung. */
    readonly leap?: number;
}

export interface Activity {
    readonly kind: Kind;
    readonly title: string;
    readonly about: string;
    /** The cards the pupil answers with, the first being the one it starts with. */
    readonly looks: readonly Look[];
}

/** The activities of each area, in the order they are offered. */
export const ACTIVITIES: Record<Area, readonly Activity[]> = {
    rhythm: [
        { kind: 'perception', title: 'Aural perception', about: 'See and hear the first beat. Hear the next one: which card is it?', looks: ['characters', 'syllables'] },
        { kind: 'dictation', title: 'Rhythmic dictation', about: 'Hear four beats. The first is shown: build the rest.', looks: ['characters', 'syllables'] },
    ],
    pitch: [
        { kind: 'perception', title: 'Aural perception', about: 'See and hear the first note. Hear the next one: which card is it?', looks: ['bells', 'hands'] },
        { kind: 'dictation', title: 'Melodic dictation', about: 'Hear a short tune. The first note is shown: build the rest.', looks: ['bells', 'hands'] },
    ],
    notation: [
        { kind: 'reading', title: 'Read the note', about: 'A note on the stave: which bell is it?', looks: ['bells', 'hands'] },
        { kind: 'perception', title: 'Hear and find', about: 'See and hear the first note. Hear the next one: where is it on the stave?', looks: ['stave'] },
        { kind: 'dictation', title: 'Write the tune', about: 'Hear a short tune. The first note is on the stave: write the rest.', looks: ['stave'] },
    ],
};

/** The activity of an area by its kind, or undefined where the area has no such activity. */
export const activityOf = (area: Area, kind: string): Activity | undefined => ACTIVITIES[area].find((a) => a.kind === kind);

/** Rounds in a level. */
export const ROUNDS = 8;
/** A level is passed with at least this many rounds right. */
export const PASS = 6;
/** The rest card: never the first card of a pattern, at most one in a pattern. */
export const REST = 'shh';

const lv = (name: string, about: string, cards: readonly string[], length = 2, leap?: number): Level => ({ name, about, cards, length, ...(leap === undefined ? {} : { leap }) });
const SCALE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high'] as const;

/** The notes' levels: the same for the bells, the hand signs and the stave, so a pupil meets the same steps in every look. */
const FAR = ['do', 'sol', 'do-high'];
const NOTE_LEVELS: Record<Kind, readonly Level[]> = {
    perception: [
        lv('Level 1', 'Do, sol or the high do: higher, lower or the same', FAR),
        lv('Level 2', 'Do, mi, sol or the high do', ['do', 'mi', 'sol', 'do-high']),
        lv('Level 3', 'Do to sol, step by step', SCALE.slice(0, 5)),
        lv('Level 4', 'The whole scale, do to the high do', SCALE),
    ],
    dictation: [
        lv('Level 1', 'Three notes from do, mi and sol', ['do', 'mi', 'sol'], 3, 4),
        lv('Level 2', 'Four notes from do to sol, by steps and skips', SCALE.slice(0, 5), 4, 2),
        lv('Level 3', 'Five notes from the whole scale', SCALE, 5, 4),
    ],
    reading: [
        lv('Level 1', 'Do (below the stave), sol (the second line) or the high do (the third space)', FAR),
        lv('Level 2', 'Add mi, on the bottom line', ['do', 'mi', 'sol', 'do-high']),
        lv('Level 3', 'Do to sol: lines and spaces', SCALE.slice(0, 5)),
        lv('Level 4', 'The whole scale, do to the high do', SCALE),
    ],
};

const RHYTHM_LEVELS: Record<'characters' | 'syllables', Record<'perception' | 'dictation', readonly Level[]>> = {
    characters: {
        perception: [
            lv('Level 1', 'One, two or four sounds in a beat', ['beet', 'cherry', 'avocado']),
            lv('Level 2', 'One, two, three or four sounds', ['beet', 'cherry', 'pineapple', 'avocado']),
            lv('Level 3', 'Every card, and a silent beat', ['beet', 'cherry', 'pineapple', 'avocado', REST]),
        ],
        dictation: [
            lv('Level 1', 'Four beats of one or two sounds', ['beet', 'cherry'], 4),
            lv('Level 2', 'Four beats of one, two or four sounds', ['beet', 'cherry', 'avocado'], 4),
            lv('Level 3', 'Four beats of every card, a silent beat too', ['beet', 'cherry', 'pineapple', 'avocado', REST], 4),
        ],
    },
    syllables: {
        perception: [
            lv('Level 1', 'Ta, ta-di or ta-ka-di-mi', ['ta', 'ta-di', 'ta-ka-di-mi']),
            lv('Level 2', 'Add ta-ka-di and ta-di-mi', ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-ka-di-mi']),
            lv('Level 3', 'Every one-beat card, ta-mi too', ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-mi', 'ta-ka-di-mi']),
        ],
        dictation: [
            lv('Level 1', 'Four beats of ta and ta-di', ['ta', 'ta-di'], 4),
            lv('Level 2', 'Four beats of ta, ta-di and ta-ka-di-mi', ['ta', 'ta-di', 'ta-ka-di-mi'], 4),
            lv('Level 3', 'Four beats of every one-beat card', ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-mi', 'ta-ka-di-mi'], 4),
        ],
    },
};

/** The levels of an activity in a look, easiest first (empty where the area has no such activity or look). */
export function levelsOf(area: Area, kind: Kind, look: Look): readonly Level[] {
    const activity = activityOf(area, kind);
    if (!activity || !activity.looks.includes(look)) return [];
    if (area === 'rhythm') return look === 'characters' || look === 'syllables' ? RHYTHM_LEVELS[look][kind as 'perception' | 'dictation'] ?? [] : [];
    return NOTE_LEVELS[kind];
}

/** The card picture that shows a level's card in a look: a note's hand sign is hand-<note>, its stave card staff-<note>. */
export function pictureId(look: Look, id: string): string {
    if (look === 'hands') return `hand-${id}`;
    if (look === 'stave') return `staff-${id}`;
    return id;
}

export interface Round {
    /**
     * The cards of the round, in order: the first is shown, the rest are to be found. Reading has two, the same note
     * twice: the first is the note on the stave, the second the card that answers it.
     */
    readonly sequence: readonly string[];
    /** The cards to choose from, in the order they are offered. */
    readonly choices: readonly string[];
}

function shuffle<T>(items: T[], random: () => number): T[] {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
}

/**
 * `count` of `items` in a random order, each as often as any other (to within one), and none three times running, so
 * that over a level every card is asked for and no answer can be guessed from the ones before.
 */
export function balanced<T>(items: readonly T[], count: number, random: () => number): T[] {
    if (items.length === 0 || count <= 0) return [];
    const bag: T[] = [];
    for (let i = 0; i < Math.floor(count / items.length); i++) bag.push(...items);
    bag.push(...shuffle([...items], random).slice(0, count - bag.length));
    // Shuffled again until nothing comes three times running. With two or more items as even as these, an order like
    // that always exists and a shuffle finds one within a few tries; the limit only guards against a single item.
    const runOfThree = () => bag.some((x, i) => i >= 2 && x === bag[i - 1] && x === bag[i - 2]);
    for (let attempt = 0; attempt < 1000; attempt++) {
        shuffle(bag, random);
        if (!runOfThree()) break;
    }
    return bag;
}

/** A note's place in the scale, counting up from do (do 1 … ti 7, the high do 8). */
const stepOf = (id: string): number | undefined => {
    const note = Object.hasOwn(CARD_NOTES, id) ? CARD_NOTES[id] : undefined;
    return note ? note.octave * 7 + note.degree : undefined;
};

/** Whether `next` may follow `previous` in a level's pattern: within the level's widest step, for a tune. */
function mayFollow(level: Level, previous: string, next: string): boolean {
    if (level.leap === undefined) return true;
    const a = stepOf(previous), b = stepOf(next);
    return a === undefined || b === undefined || Math.abs(a - b) <= level.leap;
}

/** In a dictation pattern, how likely a card is to follow itself, against 1 for any other card. */
const REPEAT_WEIGHT = 1 / 3;

/** A dictation pattern that starts on `first`: at least two different cards, at most one rest. */
function pattern(level: Level, first: string, random: () => number): string[] {
    for (let attempt = 0; attempt < 500; attempt++) {
        const sequence = [first];
        while (sequence.length < level.length) {
            const previous = sequence[sequence.length - 1];
            const pool = level.cards.filter((c) => mayFollow(level, previous, c));
            // The same card again is possible, but less likely than a move: a third as likely as any other card.
            const weights = pool.map((c) => (c === previous ? REPEAT_WEIGHT : 1));
            let pick = random() * weights.reduce((a, b) => a + b, 0);
            let k = 0;
            while (k < pool.length - 1 && pick >= weights[k]) pick -= weights[k++];
            sequence.push(pool[k]);
        }
        if (new Set(sequence).size >= 2 && sequence.filter((c) => c === REST).length <= 1) return sequence;
    }
    throw new Error(`No pattern of ${level.name} starts on ${first}.`);
}

/** How many rounds of a level of `count` hear the same card again: one or two in eight, as often in a bigger level. */
export const UNISONS = { least: 1, most: 2, per: 8 } as const;

/**
 * Which rounds hear the same card again (unison): one or two of each eight, at random, never two running and never a
 * rest (a pattern never starts on one).
 */
function unisonRounds(answers: readonly string[], random: () => number): Set<number> {
    const blocks = Math.max(1, Math.round(answers.length / UNISONS.per));
    const wanted = Array.from({ length: blocks }, () => UNISONS.least + Math.floor(random() * (UNISONS.most - UNISONS.least + 1))).reduce((a, b) => a + b, 0);
    const open = shuffle(answers.map((_, i) => i).filter((i) => answers[i] !== REST), random);
    const chosen = new Set<number>();
    for (const i of open) {
        if (chosen.size >= wanted) break;
        if (!chosen.has(i - 1) && !chosen.has(i + 1)) chosen.add(i);
    }
    return chosen;
}

/**
 * The rounds of a level. `seed` makes them: the same seed gives the same rounds.
 *  - perception: a first card and the next one: the same card again (unison) in one or two rounds of each eight, never
 *    two running and never a rest, and otherwise a different card; the answers spread evenly over the level's cards and
 *    the first cards too (as far as they can), so with three or more cards in a level the first never tells the answer;
 *  - dictation: patterns of the level's length, each first card spread evenly, the rest drawn freely (repeats and all);
 *  - reading: one note a round, spread evenly.
 * A pattern never starts on a rest.
 */
export function roundsOf(level: Level, kind: Kind, seed: number, count = ROUNDS): Round[] {
    const random = seededRandom(seed);
    const choices = [...level.cards];
    if (kind === 'reading') return balanced(level.cards, count, random).map((id) => ({ sequence: [id, id], choices }));
    const leads = level.cards.filter((c) => c !== REST);
    const firsts = balanced(leads, count, random);
    if (kind === 'perception') {
        const answers = balanced(level.cards, count, random);
        const same = unisonRounds(answers, random);
        for (const i of same) firsts[i] = answers[i];
        // Any other round's first card is not its answer: swap it with another such round's first where both then
        // differ, or else take another card at random.
        for (let i = 0; i < count; i++) {
            if (same.has(i) || firsts[i] !== answers[i]) continue;
            const j = firsts.findIndex((f, k) => !same.has(k) && f !== answers[i] && firsts[i] !== answers[k]);
            if (j >= 0) [firsts[i], firsts[j]] = [firsts[j], firsts[i]];
            else {
                const others = leads.filter((c) => c !== answers[i]);
                firsts[i] = others[Math.floor(random() * others.length)];
            }
        }
        return firsts.map((first, i) => ({ sequence: [first, answers[i]], choices }));
    }
    return firsts.map((first) => ({ sequence: pattern(level, first, random), choices }));
}

/**
 * Points for a card found right, from how long it took (milliseconds from the last sound, or from the note appearing):
 * 100 within a second, falling steadily to 20 at nine seconds and never below. A wrong card scores nothing.
 */
export function pointsFor(ms: number, right: boolean): number {
    if (!right) return 0;
    const s = Math.max(0, ms) / 1000;
    return Math.max(20, Math.min(100, Math.round(100 - (s - 1) * 10)));
}

/** The most a round can score: 100 for each card to find. */
export const mostFor = (round: Round): number => 100 * (round.sequence.length - 1);

/**
 * What an answer scores. `answer` holds the cards in the order the pupil chose them, the given first card included.
 * Each card in its right place scores as `pointsFor` says for the time per card to find (or a flat 100 when the
 * score is not by speed); the round is right only if every card is.
 */
export function scoreOf(answer: readonly string[], sequence: readonly string[], ms: number, bySpeed = true): { points: number; right: boolean; marks: boolean[] } {
    const marks = sequence.map((id, i) => answer[i] === id);
    const toFind = Math.max(1, sequence.length - 1);
    const each = bySpeed ? pointsFor(ms / toFind, true) : 100;
    const found = marks.slice(1).filter(Boolean).length;
    return { points: found * each, right: marks.every(Boolean), marks };
}

/**
 * How a round went, in the words of an observation sheet: right without help (independent recall), right after
 * hearing it again (prompted recall), or not yet.
 */
export type Outcome = 'independent' | 'prompted' | 'not-yet';

export interface RoundResult {
    readonly right: boolean;
    /** How many times the pupil asked to hear (or see) it again before answering. */
    readonly replays: number;
    readonly points: number;
}

export const outcomeOf = (r: RoundResult): Outcome => (!r.right ? 'not-yet' : r.replays > 0 ? 'prompted' : 'independent');

/** A level's results: how many right (with or without help), each outcome, the points, and whether it is passed (so the next level is suggested). */
export function summary(results: readonly RoundResult[], rounds = ROUNDS) {
    const count = (o: Outcome) => results.filter((r) => outcomeOf(r) === o).length;
    const right = results.filter((r) => r.right).length;
    return {
        right,
        of: rounds,
        independent: count('independent'),
        prompted: count('prompted'),
        notYet: count('not-yet'),
        points: results.reduce((sum, r) => sum + r.points, 0),
        passed: right >= Math.min(PASS, rounds),
    };
}
