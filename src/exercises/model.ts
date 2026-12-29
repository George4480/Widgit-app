// The ready-made activities (Resources): listening and reading exercises in levels, each level a set of rounds.
//
// The activities, by area:
//  - Rhythm and Pitch. Aural perception: the first card is shown as it sounds; the next sound comes with no card, and
//    the pupil picks its card (now and then the same card again: hearing that a note is the same is a skill of its own).
//    Dictation: a pattern is heard, its first card is shown, and the pupil builds the rest in order.
//  - Notation. Reading: a note on the stave is shown and the pupil picks its pitch. Perception and dictation as above,
//    answered with the stave cards. A note on the stave is a fixed pitch, named by its pitch (C, D, E …): solfa is movable (do is
//    wherever the key puts it), so Notation never names a stave note by its solfa.
//  - Rhythm's tapping activities (src/exercises/rhythm-time.ts says how taps are judged): keep the beat (tap along with a
//    steady beat as the click or the light, then both, fall away); tap the rhythm (see the cards and hear the rhythm,
//    then tap it, holding the long notes); echo it back (hear a rhythm with no cards, then tap it back). Four rounds a
//    level.
//  - Pitch and Notation offer their levels on the whole scale or on the pentatonic scale (`Scale`): do, re, mi, sol and
//    la, with no fa and no ti. The first levels have neither note, so they are the same levels on both scales; where
//    the whole scale goes on to do to sol and then to every note, the pentatonic levels go on to the pentatonic scale
//    and then to it with the high do.
// Every answer needs listening (or, for reading, reading): every level has at least three cards, so whatever card is
// shown at least two other answers are possible; the same card again (unison) is an answer too, in one or two rounds of
// each eight, never two rounds running; and over a level each card in play is asked for about as often as any other,
// never three times running. The quicker a right answer, the more it scores.
//
// Pure: no page and no sound. The rounds come from a seeded generator, so a test can say exactly what a level asks.

import { seededRandom } from '../audio/synth';
import { KEY_RANGE } from '../music/pitch';
import { CARD_LENGTH, CARD_NOTES } from '../teach/resource-sets';
import { STAFF_STEP, STAVE_NOTES, isStaveNote } from '../notation/stave';

export type Area = 'rhythm' | 'pitch' | 'notation';
export type Kind = 'perception' | 'dictation' | 'reading' | 'pulse' | 'tap' | 'echo';
/**
 * How a card is drawn: the fruit characters or the syllables (Rhythm); the bells or the hand signs (Pitch); a note on
 * the stave or its pitch (Notation). Keep the beat has no cards: its one look is the beat itself.
 */
export type Look = 'characters' | 'syllables' | 'bells' | 'hands' | 'stave' | 'pitches' | 'beat';

/**
 * The notes Pitch's and Notation's levels are drawn from: every note from do to the high do, or the pentatonic scale,
 * which leaves out fa and ti (src/music/pitch.ts). Rhythm has no notes, so no scale to choose.
 */
export type Scale = 'whole' | 'pentatonic';
export const SCALES: readonly Scale[] = ['whole', 'pentatonic'];
/** The scales an area's levels are offered on, the first being the one an address means when it names none. */
export const scalesOf = (area: Area): readonly Scale[] => (area === 'rhythm' ? ['whole'] : SCALES);

/** Where a support is given in a Keep the beat take: all the way, for the first four beats, or not at all. */
export type Support = 'all' | 'start' | 'none';

export interface Level {
    readonly name: string;
    /** What the level asks, in a line. */
    readonly about: string;
    /**
     * The cards in play, drawn in whichever look is chosen (`pictureId`): rhythm cards by their id; Pitch's notes by their
     * scale points (do … ti, and do-high, the high do), heard in the round's key; Notation's by their pitches (c4, middle
     * C, … c5, the C above), heard at those pitches.
     */
    readonly cards: readonly string[];
    /** Dictation of a tune: how many notes long a pattern is. */
    readonly length: number;
    /** A rhythm pattern: how many beats long it is (a long note takes two or four of them). */
    readonly beats?: number;
    /** Keep the beat: where the click and the light carry the beat. */
    readonly support?: { readonly click: Support; readonly lamp: Support };
    /** Dictation of a tune: the widest step between two notes in a row, in steps of the scale, so the tune can be sung. */
    readonly leap?: number;
    /**
     * A level only the pentatonic scale has: it is named as one, and its best score is kept apart from the level of the
     * same number on the whole scale. A level with no fa and no ti on the whole scale is the same level on both, and
     * has none.
     */
    readonly scale?: 'pentatonic';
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
        { kind: 'pulse', title: 'Keep the beat', about: 'Tap along with the beat, then keep it going on your own.', looks: ['beat'] },
        { kind: 'tap', title: 'Tap the rhythm', about: 'See the cards and hear the rhythm, then tap it. Hold the long notes.', looks: ['characters', 'syllables'] },
        { kind: 'echo', title: 'Echo it back', about: 'Hear a rhythm with no cards, then tap it back.', looks: ['characters', 'syllables'] },
        { kind: 'perception', title: 'Aural perception', about: 'See and hear the first beat. Hear the next one: which card is it?', looks: ['characters', 'syllables'] },
        { kind: 'dictation', title: 'Rhythmic dictation', about: 'Hear a rhythm. The first card is shown: build the rest.', looks: ['characters', 'syllables'] },
    ],
    pitch: [
        { kind: 'perception', title: 'Aural perception', about: 'See and hear the first note. Hear the next one: which card is it?', looks: ['bells', 'hands'] },
        { kind: 'dictation', title: 'Melodic dictation', about: 'Hear a short tune. The first note is shown: build the rest.', looks: ['bells', 'hands'] },
    ],
    notation: [
        { kind: 'reading', title: 'Read the note', about: 'A note on the stave: which pitch is it?', looks: ['pitches'] },
        { kind: 'perception', title: 'Hear and find', about: 'See and hear the first note. Hear the next one: where is it on the stave?', looks: ['stave'] },
        { kind: 'dictation', title: 'Write the tune', about: 'Hear a short tune. The first note is on the stave: write the rest.', looks: ['stave'] },
    ],
};

/** The activity of an area by its kind, or undefined where the area has no such activity. */
export const activityOf = (area: Area, kind: string): Activity | undefined => ACTIVITIES[area].find((a) => a.kind === kind);

/** Rounds in a level: eight to listen and answer, four to tap (a take is longer). */
export const ROUNDS = 8;
export const TAP_ROUNDS = 4;
/** The activities that are answered by tapping. */
export const TAPPING: readonly Kind[] = ['pulse', 'tap', 'echo'];
export const roundsFor = (kind: Kind): number => (TAPPING.includes(kind) ? TAP_ROUNDS : ROUNDS);
/** A level is passed with three rounds right in four (six in eight). */
export const passMark = (rounds: number): number => Math.ceil(0.75 * rounds);
export const PASS = passMark(ROUNDS);
/** The rest card: never the first card of a pattern, at most one in a pattern. */
export const REST = 'shh';

const lv = (name: string, about: string, cards: readonly string[], length = 2, leap?: number): Level => ({ name, about, cards, length, ...(leap === undefined ? {} : { leap }) });
/** A rhythm level whose patterns are `beats` long. */
const rb = (name: string, about: string, cards: readonly string[], beats: number): Level => ({ name, about, cards, length: beats, beats });
/** A level only the pentatonic scale has. */
const pv = (name: string, about: string, cards: readonly string[], length = 2, leap?: number): Level => ({ ...lv(name, about, cards, length, leap), scale: 'pentatonic' });
const SCALE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high'] as const;
/** The pentatonic scale with the high do: the scale without fa and ti. */
const PENTA = ['do', 're', 'mi', 'sol', 'la', 'do-high'] as const;

/** The notes' levels in Pitch: the same for the bells and the hand signs, so a pupil meets the same steps in either look. */
const FAR = ['do', 'sol', 'do-high'];
const NOTE_LEVELS: Record<'perception' | 'dictation', readonly Level[]> = {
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
};

/**
 * Pitch's levels on the pentatonic scale. NOTE_LEVELS' first levels have no fa and no ti, so they are the same levels
 * here (the same objects, so a best score is one record whichever scale it was reached on). Where the whole scale goes on
 * to do to sol and then to every note, these go on to the pentatonic scale, do to la, and then to it with the high do:
 * as many levels, each asking more than the one before, as the whole scale's do.
 */
const NOTE_LEVELS_PENTATONIC: Record<'perception' | 'dictation', readonly Level[]> = {
    perception: [
        NOTE_LEVELS.perception[0],
        NOTE_LEVELS.perception[1],
        pv('Level 3', 'The pentatonic scale: do, re, mi, sol and la', PENTA.slice(0, 5)),
        pv('Level 4', 'The pentatonic scale with the high do', PENTA),
    ],
    dictation: [
        NOTE_LEVELS.dictation[0],
        pv('Level 2', 'Four notes from the pentatonic scale, by steps and skips', PENTA.slice(0, 5), 4, 2),
        pv('Level 3', 'Five notes from the pentatonic scale and the high do', PENTA, 5, 4),
    ],
};

/**
 * Notation's levels: the notes on the stave from middle C to the C above, filed and named by their pitches, since a note
 * on the stave is a fixed pitch. They ask what Pitch's levels ask, with the same sizes of step between the notes.
 */
const STAVE = STAVE_NOTES;
const WIDE = ['c4', 'g4', 'c5'];
const NOTATION_LEVELS: Record<'perception' | 'dictation' | 'reading', readonly Level[]> = {
    perception: [
        lv('Level 1', 'C, G or high C: higher, lower or the same', WIDE),
        lv('Level 2', 'C, E, G or high C', ['c4', 'e4', 'g4', 'c5']),
        lv('Level 3', 'C to G, step by step', STAVE.slice(0, 5)),
        lv('Level 4', 'Every note from C to high C', STAVE),
    ],
    dictation: [
        lv('Level 1', 'Three notes from C, E and G', ['c4', 'e4', 'g4'], 3, 4),
        lv('Level 2', 'Four notes from C to G, by steps and skips', STAVE.slice(0, 5), 4, 2),
        lv('Level 3', 'Five notes from C to high C', STAVE, 5, 4),
    ],
    reading: [
        lv('Level 1', 'C (below the stave), G (the second line) or high C (the third space)', WIDE),
        lv('Level 2', 'Add E, on the bottom line', ['c4', 'e4', 'g4', 'c5']),
        lv('Level 3', 'C to G: lines and spaces', STAVE.slice(0, 5)),
        lv('Level 4', 'Every note from C to high C', STAVE),
    ],
};

/**
 * Notation's levels on the pentatonic scale, as Pitch's are: the stave's notes are fixed pitches, those of C major, so
 * the scale is C, D, E, G and A with the high C, and F and B are the two left out.
 */
const STAVE_PENTA = ['c4', 'd4', 'e4', 'g4', 'a4', 'c5'];
const NOTATION_LEVELS_PENTATONIC: Record<'perception' | 'dictation' | 'reading', readonly Level[]> = {
    perception: [
        NOTATION_LEVELS.perception[0],
        NOTATION_LEVELS.perception[1],
        pv('Level 3', 'The pentatonic scale on C: C, D, E, G and A', STAVE_PENTA.slice(0, 5)),
        pv('Level 4', 'The pentatonic scale on C, with high C', STAVE_PENTA),
    ],
    dictation: [
        NOTATION_LEVELS.dictation[0],
        pv('Level 2', 'Four notes from C, D, E, G and A, by steps and skips', STAVE_PENTA.slice(0, 5), 4, 2),
        pv('Level 3', 'Five notes from C, D, E, G, A and high C', STAVE_PENTA, 5, 4),
    ],
    reading: [
        NOTATION_LEVELS.reading[0],
        NOTATION_LEVELS.reading[1],
        pv('Level 3', 'The pentatonic scale on C: C, D, E, G and A', STAVE_PENTA.slice(0, 5)),
        pv('Level 4', 'The pentatonic scale on C, with high C', STAVE_PENTA),
    ],
};

// The rest (Shh) is one of the fruit characters' cards and the long notes (ta-a, ta-a-a-a) are syllable cards, so the
// Characters levels bring in the rest and the Syllables levels the long notes: a pattern never mixes the two sets.
const ONE_BEAT_SYLLABLES = ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-mi', 'ta-ka-di-mi'];
const RHYTHM_LEVELS: Record<'characters' | 'syllables', Record<'perception' | 'dictation' | 'tap' | 'echo', readonly Level[]>> = {
    characters: {
        perception: [
            lv('Level 1', 'One, two or four sounds in a beat', ['beet', 'cherry', 'avocado']),
            lv('Level 2', 'One, two, three or four sounds', ['beet', 'cherry', 'pineapple', 'avocado']),
            lv('Level 3', 'Every card, and a silent beat', ['beet', 'cherry', 'pineapple', 'avocado', REST]),
        ],
        dictation: [
            rb('Level 1', 'Four beats of one or two sounds', ['beet', 'cherry'], 4),
            rb('Level 2', 'Four beats of one, two or four sounds', ['beet', 'cherry', 'avocado'], 4),
            rb('Level 3', 'Four beats of every card, a silent beat too', ['beet', 'cherry', 'pineapple', 'avocado', REST], 4),
        ],
        tap: [
            rb('Level 1', 'One sound a beat, and a silent beat', ['beet', REST], 4),
            rb('Level 2', 'One or two sounds, and a silent beat', ['beet', 'cherry', REST], 4),
            rb('Level 3', 'One, two or four sounds, and a silent beat', ['beet', 'cherry', 'avocado', REST], 4),
            rb('Level 4', 'Every card', ['beet', 'cherry', 'pineapple', 'avocado', REST], 4),
        ],
        echo: [
            rb('Level 1', 'Two beats of one or two sounds', ['beet', 'cherry'], 2),
            rb('Level 2', 'Four beats of one or two sounds', ['beet', 'cherry'], 4),
            rb('Level 3', 'Four beats, a silent beat too', ['beet', 'cherry', REST], 4),
            rb('Level 4', 'Four beats of one, two or four sounds, and a silent beat', ['beet', 'cherry', 'avocado', REST], 4),
        ],
    },
    syllables: {
        perception: [
            lv('Level 1', 'Ta, ta-di or ta-ka-di-mi', ['ta', 'ta-di', 'ta-ka-di-mi']),
            lv('Level 2', 'Add ta-ka-di and ta-di-mi', ['ta', 'ta-di', 'ta-ka-di', 'ta-di-mi', 'ta-ka-di-mi']),
            lv('Level 3', 'Every one-beat card, ta-mi too', ONE_BEAT_SYLLABLES),
            lv('Level 4', 'Every card, the long notes ta-a and ta-a-a-a too', [...ONE_BEAT_SYLLABLES, 'ta-a', 'ta-a-a-a']),
        ],
        dictation: [
            rb('Level 1', 'Four beats of ta and ta-di', ['ta', 'ta-di'], 4),
            rb('Level 2', 'Four beats of ta, ta-di and ta-ka-di-mi', ['ta', 'ta-di', 'ta-ka-di-mi'], 4),
            rb('Level 3', 'Four beats of every one-beat card', ONE_BEAT_SYLLABLES, 4),
            rb('Level 4', 'Eight beats of every card, the long notes too', [...ONE_BEAT_SYLLABLES, 'ta-a', 'ta-a-a-a'], 8),
        ],
        tap: [
            rb('Level 1', 'Ta and ta-a: press and hold the long one', ['ta', 'ta-a'], 4),
            rb('Level 2', 'Ta, ta-di and ta-a', ['ta', 'ta-di', 'ta-a'], 4),
            rb('Level 3', 'Ta, ta-di, ta-ka-di-mi and ta-a', ['ta', 'ta-di', 'ta-ka-di-mi', 'ta-a'], 4),
            rb('Level 4', 'Eight beats, ta-a-a-a too', ['ta', 'ta-di', 'ta-ka-di-mi', 'ta-a', 'ta-a-a-a'], 8),
        ],
        echo: [
            rb('Level 1', 'Two beats of ta and ta-di', ['ta', 'ta-di'], 2),
            rb('Level 2', 'Four beats of ta and ta-di', ['ta', 'ta-di'], 4),
            rb('Level 3', 'Four beats with a long note, ta-a', ['ta', 'ta-di', 'ta-a'], 4),
            rb('Level 4', 'Four beats of ta, ta-di, ta-ka-di-mi and ta-a', ['ta', 'ta-di', 'ta-ka-di-mi', 'ta-a'], 4),
        ],
    },
};

/** Keep the beat: eight beats to tap, the supports falling away level by level (the speed is the teacher's). */
const pulse = (name: string, about: string, click: Support, lamp: Support): Level => ({ name, about, cards: [], length: 8, beats: 8, support: { click, lamp } });
const PULSE_LEVELS: readonly Level[] = [
    pulse('Level 1', 'With the click and the light, all the way', 'all', 'all'),
    pulse('Level 2', 'With the light only', 'none', 'all'),
    pulse('Level 3', 'With the click only', 'all', 'none'),
    pulse('Level 4', 'Four beats with the click and the light, then on your own', 'start', 'start'),
];

/**
 * The levels of an activity in a look, easiest first, on the whole scale unless the pentatonic one is asked for (empty
 * where the area has no such activity, look or scale).
 */
export function levelsOf(area: Area, kind: Kind, look: Look, scale: Scale = 'whole'): readonly Level[] {
    const activity = activityOf(area, kind);
    if (!activity || !activity.looks.includes(look) || !scalesOf(area).includes(scale)) return [];
    const five = scale === 'pentatonic';
    if (area === 'rhythm') {
        if (kind === 'pulse') return PULSE_LEVELS;
        return look === 'characters' || look === 'syllables' ? RHYTHM_LEVELS[look][kind as 'perception' | 'dictation' | 'tap' | 'echo'] ?? [] : [];
    }
    if (area === 'notation') return kind === 'perception' || kind === 'dictation' || kind === 'reading' ? (five ? NOTATION_LEVELS_PENTATONIC : NOTATION_LEVELS)[kind] : [];
    return kind === 'perception' || kind === 'dictation' ? (five ? NOTE_LEVELS_PENTATONIC : NOTE_LEVELS)[kind] : [];
}

/** A level's name wherever it has to stand by itself (a heading, a page's title, a button): a pentatonic level says so. */
export const levelNameOf = (level: Level): string => (level.scale === 'pentatonic' ? `${level.name}, pentatonic` : level.name);

/**
 * The card picture that shows a level's card in a look: a note's hand sign is hand-<note>, its stave card staff-<note>
 * and its pitch card pitch-<note> (a pitch card is drawn, never a file).
 */
export function pictureId(look: Look, id: string): string {
    if (look === 'hands') return `hand-${id}`;
    if (look === 'stave') return `staff-${id}`;
    if (look === 'pitches') return `pitch-${id}`;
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
    /** A Pitch round's key: the MIDI note do is heard on (`keysOf`). Absent: the key of C, as every Notation round is in. */
    readonly tonic?: number;
}

/**
 * The keys Pitch rounds are heard in (src/music/pitch.ts). In movable do the steps between the notes are what is taught
 * (a fifth is a fifth wherever it starts), so do moves: from the B flat below middle C to the F above it (MIDI 58 to
 * 65), keeping the high do singable.
 */
export { KEY_RANGE };

/**
 * A key for each of `count` rounds, from the seed and never the same twice running. It draws on a stream of its own, so
 * the rounds a seed gives (`roundsOf`) are the same with or without keys.
 */
export function keysOf(count: number, seed: number): number[] {
    const random = seededRandom((seed ^ 0x5bd1e995) >>> 0);
    const span = KEY_RANGE.high - KEY_RANGE.low + 1;
    const keys: number[] = [];
    for (let i = 0; i < count; i++) {
        let key = KEY_RANGE.low + Math.floor(random() * span);
        if (i > 0 && key === keys[i - 1]) key = KEY_RANGE.low + ((key - KEY_RANGE.low + 1 + Math.floor(random() * (span - 1))) % span);
        keys.push(key);
    }
    return keys;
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

/**
 * A note's place, counting in steps of the scale: a scale point from do (do 1 … ti 7, the high do 8); a stave note by its
 * line or space (middle C -2, D -1 … the C above 5). Only the distance between two notes is used.
 */
const stepOf = (id: string): number | undefined => {
    if (isStaveNote(id)) return STAFF_STEP[id];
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

/** How many beats a rhythm card lasts (ta-a 2, ta-a-a-a 4, any other 1); a note of a tune counts as one. */
const beatsOfCard = (id: string): number => (Object.hasOwn(CARD_LENGTH, id) ? CARD_LENGTH[id] : 1);
/** The most rests a pattern may have: one in each four beats. */
const restsAllowed = (level: Level): number => Math.max(1, Math.floor((level.beats ?? level.length) / 4));

/**
 * A pattern that starts on `first`: a tune of the level's length in notes, or a rhythm of the level's length in beats
 * (a long note fills two or four); at least two different cards, at most one rest in four beats.
 */
function pattern(level: Level, first: string, random: () => number): string[] {
    const full = (sequence: readonly string[]) => (level.beats === undefined ? sequence.length >= level.length : sequence.reduce((sum, c) => sum + beatsOfCard(c), 0) >= level.beats);
    const room = (sequence: readonly string[]) => (level.beats === undefined ? Infinity : level.beats - sequence.reduce((sum, c) => sum + beatsOfCard(c), 0));
    for (let attempt = 0; attempt < 500; attempt++) {
        const sequence = [first];
        while (!full(sequence)) {
            const previous = sequence[sequence.length - 1];
            const pool = level.cards.filter((c) => mayFollow(level, previous, c) && beatsOfCard(c) <= room(sequence));
            // The same card again is possible, but less likely than a move: a third as likely as any other card.
            const weights = pool.map((c) => (c === previous ? REPEAT_WEIGHT : 1));
            let pick = random() * weights.reduce((a, b) => a + b, 0);
            let k = 0;
            while (k < pool.length - 1 && pick >= weights[k]) pick -= weights[k++];
            sequence.push(pool[k]);
        }
        if (new Set(sequence).size >= 2 && sequence.filter((c) => c === REST).length <= restsAllowed(level)) return sequence;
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
 *  - dictation, tap and echo: patterns of the level's length, each first card spread evenly, the rest drawn freely
 *    (repeats and all, less often than moves);
 *  - reading: one note a round, spread evenly;
 *  - pulse (keep the beat): rounds with no cards, only the beat.
 * A pattern never starts on a rest, nor on a long note that leaves no room for another card.
 */
export function roundsOf(level: Level, kind: Kind, seed: number, count = roundsFor(kind)): Round[] {
    const random = seededRandom(seed);
    const choices = [...level.cards];
    if (kind === 'pulse') return Array.from({ length: count }, () => ({ sequence: [], choices: [] }));
    if (kind === 'reading') return balanced(level.cards, count, random).map((id) => ({ sequence: [id, id], choices }));
    const leads = level.cards.filter((c) => c !== REST && (kind === 'perception' || level.beats === undefined || beatsOfCard(c) < level.beats));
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
        passed: right >= passMark(rounds),
    };
}
