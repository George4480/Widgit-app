// The premade activities (Resources) for Rhythm and Pitch: listening exercises in tiers of skill, each a set of rounds.
//
// Two kinds, for each area:
//  - Aural perception: the first card is shown and heard at the same time, then a second sound is heard with no card,
//    and the pupil picks the card it was. The quicker the right card is chosen, the higher the score.
//  - Dictation: a short pattern is heard (a melody of bell notes, or a rhythm of beats); its first card is shown and the
//    pupil builds the rest from the cards, in order. The quicker, the higher the score.
// A level (tier) decides which cards are in play and how long a pattern is: fewer, further-apart choices first.
//
// Pure: no page and no sound. The rounds come from a seeded generator, so a test can say exactly what a level asks.

import { seededRandom } from '../audio/synth';

export type Area = 'rhythm' | 'pitch';
export type Kind = 'perception' | 'dictation';
/** Which cards are used: for Rhythm the fruit characters or the syllables, for Pitch the bells or the hand signs. */
export type Look = 'characters' | 'syllables' | 'bells' | 'hands';

export interface Level {
    readonly name: string;
    /** What the level asks, in a line. */
    readonly about: string;
    /** The cards in play, by card id. */
    readonly cards: readonly string[];
    /** Dictation: how many cards long a pattern is. */
    readonly length: number;
}

/** Rounds in a level. */
export const ROUNDS = 8;
/** A level is passed with at least this many rounds right. */
export const PASS = 6;

const lv = (name: string, about: string, cards: readonly string[], length = 2): Level => ({ name, about, cards, length });
const SCALE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high'];
const hand = (ids: readonly string[]) => ids.map((id) => `hand-${id}`);
const BELLS: Record<Kind, readonly Level[]> = {
    perception: [
        lv('Level 1', 'Do or sol: two notes far apart', ['do', 'sol']),
        lv('Level 2', 'Do, mi or sol', ['do', 'mi', 'sol']),
        lv('Level 3', 'Do to sol: five notes, step by step', SCALE.slice(0, 5)),
        lv('Level 4', 'The whole scale, do to the high do', SCALE),
    ],
    dictation: [
        lv('Level 1', 'Three notes from do, mi and sol', ['do', 'mi', 'sol'], 3),
        lv('Level 2', 'Four notes from do to sol', SCALE.slice(0, 5), 4),
        lv('Level 3', 'Five notes from the whole scale', SCALE, 5),
    ],
};
const handsOf = (levels: readonly Level[]) => levels.map((l) => ({ ...l, cards: hand(l.cards) }));

/** The levels of each look and kind, easiest first. The hand-signs levels are the bells' levels with the hand-sign cards. */
export const LEVELS: Record<Look, Record<Kind, readonly Level[]>> = {
    bells: BELLS,
    hands: { perception: handsOf(BELLS.perception), dictation: handsOf(BELLS.dictation) },
    characters: {
        perception: [
            lv('Level 1', 'One sound or four in a beat', ['beet', 'avocado']),
            lv('Level 2', 'One, two or four sounds', ['beet', 'cherry', 'avocado']),
            lv('Level 3', 'One, two, three or four sounds', ['beet', 'cherry', 'pineapple', 'avocado']),
            lv('Level 4', 'Every card, with a silent beat', ['beet', 'cherry', 'pineapple', 'avocado', 'shh']),
        ],
        dictation: [
            lv('Level 1', 'Four beats of one or two sounds', ['beet', 'cherry'], 4),
            lv('Level 2', 'Four beats of one, two or four sounds', ['beet', 'cherry', 'avocado'], 4),
            lv('Level 3', 'Four beats of every card, a silent beat too', ['beet', 'cherry', 'pineapple', 'avocado', 'shh'], 4),
        ],
    },
    syllables: {
        perception: [
            lv('Level 1', 'Ta or ta-ka-di-mi', ['ta', 'ta-ka-di-mi']),
            lv('Level 2', 'Ta, ta-di or ta-ka-di-mi', ['ta', 'ta-di', 'ta-ka-di-mi']),
            lv('Level 3', 'Add ta-ka-di and ta-di-mi', ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-ka-di-mi']),
            lv('Level 4', 'Every one-beat card, ta-mi too', ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-mi', 'ta-ka-di-mi']),
        ],
        dictation: [
            lv('Level 1', 'Four beats of ta and ta-di', ['ta', 'ta-di'], 4),
            lv('Level 2', 'Four beats of ta, ta-di and ta-ka-di-mi', ['ta', 'ta-di', 'ta-ka-di-mi'], 4),
            lv('Level 3', 'Four beats of every one-beat card', ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-mi', 'ta-ka-di-mi'], 4),
        ],
    },
};

/** The looks each area offers, the first being the one it starts with. A session uses one look only. */
export const LOOKS: Record<Area, readonly Look[]> = { pitch: ['bells', 'hands'], rhythm: ['characters', 'syllables'] };

export interface Round {
    /** The cards of the sound, in order: the first is shown, the rest are to be found. */
    readonly sequence: readonly string[];
    /** The cards to choose from, in the order they are offered. */
    readonly choices: readonly string[];
}

/**
 * The rounds of a level. Perception: two different cards, the first shown. Dictation: `length` cards, no card twice in
 * a row, so each change is heard. `seed` makes the rounds; the same seed gives the same rounds.
 */
export function roundsOf(level: Level, kind: Kind, seed: number, count = ROUNDS): Round[] {
    const random = seededRandom(seed);
    const pick = (not?: string) => {
        const pool = level.cards.filter((c) => c !== not);
        return pool[Math.floor(random() * pool.length)];
    };
    const rounds: Round[] = [];
    for (let r = 0; r < count; r++) {
        const sequence: string[] = [pick()];
        const n = kind === 'perception' ? 2 : level.length;
        while (sequence.length < n) sequence.push(pick(sequence[sequence.length - 1]));
        rounds.push({ sequence, choices: [...level.cards] });
    }
    return rounds;
}

/**
 * Points for a card found right, from how long it took (milliseconds from the end of the sound to the press): 100 within a
 * second, falling steadily to 20 at nine seconds and never below. A wrong first choice scores nothing for that card.
 */
export function pointsFor(ms: number, right: boolean): number {
    if (!right) return 0;
    const s = Math.max(0, ms) / 1000;
    return Math.max(20, Math.min(100, Math.round(100 - (s - 1) * 10)));
}

/** What a level's score means: right out of rounds, and whether it is passed (so the next level is suggested). */
export function summary(rightRounds: number, rounds = ROUNDS): { right: number; of: number; passed: boolean } {
    return { right: rightRounds, of: rounds, passed: rightRounds >= Math.min(PASS, rounds) };
}

/**
 * Points for a dictation: each card after the first that is in its right place scores as `pointsFor` would for one
 * card, taking the time per card (the time to build the whole pattern shared out), so a pattern built quickly and right
 * scores 100 a card. The round is right only if every card is.
 */
export function dictationPoints(answer: readonly string[], sequence: readonly string[], ms: number): { points: number; right: boolean; marks: boolean[] } {
    const marks = sequence.map((id, i) => answer[i] === id);
    const toFind = Math.max(1, sequence.length - 1);
    const each = pointsFor(ms / toFind, true);
    const found = marks.slice(1).filter(Boolean).length;
    return { points: found * each, right: marks.every(Boolean), marks };
}
