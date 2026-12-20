// What a rhythm IS, apart from how it is drawn or sounded.
//
// A definition says the tempo, the length of a bar, how many beats of clicks come
// first, and then, event by event, where the sounds fall. It says nothing about
// pictures, words or tracks: those are chosen when a set is made (src/teach), so the
// same definition can be drawn with the fruit cards today, with syllable cards
// tomorrow, and sounded at another tempo, without touching the rhythm.
//
// Where a sound falls is an exact fraction of a beat ([1, 3] is a third of a beat), so
// a triplet is a triplet until the one rounding at the end, when a time in seconds is
// worked out. Every time is worked out from the whole number of beats before it, never
// by adding up earlier times, so nothing drifts along a long set.
//
// Pure data and pure functions: nothing here touches the page.

export const RHYTHM_VERSION = 1;

/** Part of a beat: `[1, 3]` is a third of the way in. */
export type Fraction = readonly [numerator: number, denominator: number];

/** One stretch of the rhythm: whole beats long, with sounds at exact places inside it. */
export interface RhythmEvent {
    /** Names the event for good: it stays the same when the tempo or the cards change. */
    readonly id: string;
    /** How long it lasts, in whole beats. */
    readonly beats: number;
    /** Where the sounds fall, as parts of a beat from the start of the event, earliest first. None is a rest. */
    readonly onsets: readonly Fraction[];
}

export interface RhythmDefinition {
    readonly version: typeof RHYTHM_VERSION;
    /** Names the rhythm: lower-case words joined by hyphens. */
    readonly id: string;
    readonly title: string;
    /** Beats a minute. */
    readonly tempo: number;
    /** Beats in a bar. The first beat of each bar is the accented click. */
    readonly beatsPerBar: number;
    /** Beats of clicks before the first event. */
    readonly countIn: number;
    readonly events: readonly RhythmEvent[];
}

export const RHYTHM_LIMITS = {
    tempo: { min: 40, max: 160 },
    beatsPerBar: { min: 1, max: 8 },
    countIn: { min: 0, max: 8 },
    events: { max: 64 },
    eventBeats: { min: 1, max: 4 },
    onsets: { max: 16 },
    denominator: { max: 16 },
    /** The longest a rhythm may run, count-in included. */
    seconds: 300,
} as const;

export interface Problem {
    path: string;
    message: string;
}

export class RhythmError extends Error {
    constructor(readonly problems: readonly Problem[]) {
        super(`This rhythm is not valid: ${problems.map((p) => `${p.path}: ${p.message}`).join('; ')}`);
        this.name = 'RhythmError';
    }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DEFINITION_KEYS = ['version', 'id', 'title', 'tempo', 'beatsPerBar', 'countIn', 'events'];
const EVENT_KEYS = ['id', 'beats', 'onsets'];

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** A fraction in lowest terms. */
export function reduce([n, d]: Fraction): Fraction {
    if (n === 0) return [0, 1];
    const g = gcd(n, d);
    return [n / g, d / g];
}

/** True if `a` falls before `b` (both fractions with positive denominators). */
const before = (a: Fraction, b: Fraction): boolean => a[0] * b[1] < b[0] * a[1];

/**
 * Everything wrong with a value that is meant to be a definition, in the order it is found.
 * An empty list means it is one.
 */
export function validateRhythm(raw: unknown): Problem[] {
    const problems: Problem[] = [];
    const bad = (path: string, message: string) => { problems.push({ path, message }); };
    if (!isRecord(raw)) return [{ path: '', message: 'A rhythm is an object.' }];

    for (const key of Object.keys(raw)) if (!DEFINITION_KEYS.includes(key)) bad(key, 'is not a part of a rhythm.');
    if (raw.version !== RHYTHM_VERSION) bad('version', `must be ${RHYTHM_VERSION}.`);
    if (typeof raw.id !== 'string' || !NAME.test(raw.id) || raw.id.length > 64) bad('id', 'must be lower-case words joined by hyphens, up to 64 characters.');
    if (typeof raw.title !== 'string' || raw.title.trim() === '' || raw.title.length > 120) bad('title', 'must be some words, up to 120 characters.');

    const inRange = (v: unknown, r: { min: number; max: number }): v is number => isInt(v) && v >= r.min && v <= r.max;
    if (!inRange(raw.tempo, RHYTHM_LIMITS.tempo)) bad('tempo', `must be a whole number of beats a minute from ${RHYTHM_LIMITS.tempo.min} to ${RHYTHM_LIMITS.tempo.max}.`);
    if (!inRange(raw.beatsPerBar, RHYTHM_LIMITS.beatsPerBar)) bad('beatsPerBar', `must be a whole number from ${RHYTHM_LIMITS.beatsPerBar.min} to ${RHYTHM_LIMITS.beatsPerBar.max}.`);
    if (!inRange(raw.countIn, RHYTHM_LIMITS.countIn)) bad('countIn', `must be a whole number of beats from ${RHYTHM_LIMITS.countIn.min} to ${RHYTHM_LIMITS.countIn.max}.`);

    if (!Array.isArray(raw.events) || raw.events.length === 0) {
        bad('events', 'must list at least one event.');
        return problems;
    }
    if (raw.events.length > RHYTHM_LIMITS.events.max) bad('events', `can hold at most ${RHYTHM_LIMITS.events.max} events.`);

    const seen = new Set<string>();
    let totalBeats = isInt(raw.countIn) ? raw.countIn : 0;
    // Indexed loops, not forEach: a list with a hole in it (built in code; JSON cannot make one) is read as undefined at
    // the hole and refused, where forEach would skip it and let an incomplete rhythm through.
    for (let i = 0; i < raw.events.length; i++) {
        const e: unknown = raw.events[i];
        const at = `events[${i}]`;
        if (!isRecord(e)) { bad(at, 'must be an object.'); continue; }
        for (const key of Object.keys(e)) if (!EVENT_KEYS.includes(key)) bad(`${at}.${key}`, 'is not a part of an event.');
        if (typeof e.id !== 'string' || !NAME.test(e.id) || e.id.length > 64) bad(`${at}.id`, 'must be lower-case words joined by hyphens, up to 64 characters.');
        else if (seen.has(e.id)) bad(`${at}.id`, `is used by an earlier event (${e.id}).`);
        else seen.add(e.id);
        const beats = inRange(e.beats, RHYTHM_LIMITS.eventBeats) ? e.beats : null;
        if (beats === null) bad(`${at}.beats`, `must be a whole number of beats from ${RHYTHM_LIMITS.eventBeats.min} to ${RHYTHM_LIMITS.eventBeats.max}.`);
        else totalBeats += beats;
        if (!Array.isArray(e.onsets)) { bad(`${at}.onsets`, 'must be a list, empty for a rest.'); continue; }
        if (e.onsets.length > RHYTHM_LIMITS.onsets.max) bad(`${at}.onsets`, `can hold at most ${RHYTHM_LIMITS.onsets.max} sounds.`);
        let last: Fraction | null = null;
        for (let k = 0; k < e.onsets.length; k++) {
            const o: unknown = e.onsets[k];
            const where = `${at}.onsets[${k}]`;
            if (!Array.isArray(o) || o.length !== 2 || !isInt(o[0]) || !isInt(o[1])) { bad(where, 'must be [numerator, denominator], both whole numbers.'); continue; }
            const [n, d] = o as [number, number];
            if (d < 1 || d > RHYTHM_LIMITS.denominator.max) { bad(where, `needs a denominator from 1 to ${RHYTHM_LIMITS.denominator.max}.`); continue; }
            if (n < 0) { bad(where, 'cannot start before the event.'); continue; }
            if (beats !== null && n >= beats * d) { bad(where, `must fall inside the event's ${beats} beat${beats === 1 ? '' : 's'}.`); continue; }
            const here = reduce([n, d]);
            if (last !== null && !before(last, here)) bad(where, 'must come after the sound before it (earliest first, no two at one place).');
            last = here;
        }
    }

    if (isInt(raw.tempo) && raw.tempo >= RHYTHM_LIMITS.tempo.min && raw.tempo <= RHYTHM_LIMITS.tempo.max
        && totalBeats * 60 / raw.tempo > RHYTHM_LIMITS.seconds) {
        bad('events', `make it run longer than ${RHYTHM_LIMITS.seconds} seconds.`);
    }
    return problems;
}

/** The definition, or a RhythmError listing everything wrong with it. */
export function parseRhythm(raw: unknown): RhythmDefinition {
    const problems = validateRhythm(raw);
    if (problems.length > 0) throw new RhythmError(problems);
    return raw as RhythmDefinition;
}

/**
 * What an event sounds like, as text: how many beats and where the sounds fall, in lowest
 * terms. Two events with the same shape need the same card. "1:0/1,1/2" is two even sounds
 * in a beat; "1:" is a rest.
 */
export function shapeOf(event: Pick<RhythmEvent, 'beats' | 'onsets'>): string {
    return `${event.beats}:${event.onsets.map((o) => reduce(o).join('/')).join(',')}`;
}

/** The click on one beat. */
export interface Click {
    /** Beats from the start of the track (0 is the first click). */
    beat: number;
    /** Seconds from the start of the track. */
    at: number;
    /**
     * The first beat of a bar. The tune's bars begin on its first beat, so the count-in is the end of a bar before it: a
     * count-in of whole bars begins with an accent, and one of three beats in 4/4 has none (KD97).
     */
    accent: boolean;
}

export interface ScheduledEvent {
    id: string;
    /** Beats from the start of the track to the start of the event: the count-in and every event before it. */
    startBeat: number;
    beats: number;
    /** Seconds from the start of the track to the start and the end of the event. One event ends exactly where the next begins. */
    start: number;
    end: number;
    /** Seconds from the start of the track to each sound. */
    onsets: number[];
}

export interface Schedule {
    /** Seconds in a beat. */
    beatSeconds: number;
    events: ScheduledEvent[];
    /** A click on every beat, the count-in included. */
    clicks: Click[];
    /** Beats from the start of the track to the end of the last event. */
    totalBeats: number;
    /** Seconds from the start of the track to the end of the last event. */
    endsAt: number;
}

/** When everything falls, in seconds from the start of the track. The definition must be valid. */
export function schedule(def: RhythmDefinition): Schedule {
    const beatSeconds = 60 / def.tempo;
    const events: ScheduledEvent[] = [];
    let startBeat = def.countIn;
    for (const e of def.events) {
        events.push({
            id: e.id,
            startBeat,
            beats: e.beats,
            start: startBeat * beatSeconds,
            end: (startBeat + e.beats) * beatSeconds,
            onsets: e.onsets.map(([n, d]) => (startBeat + n / d) * beatSeconds),
        });
        startBeat += e.beats;
    }
    const clicks: Click[] = [];
    // Bars are counted from the tune's first beat (a count-in beat's remainder is negative, or -0 at a bar's start).
    for (let beat = 0; beat < startBeat; beat++) clicks.push({ beat, at: beat * beatSeconds, accent: (beat - def.countIn) % def.beatsPerBar === 0 });
    return { beatSeconds, events, clicks, totalBeats: startBeat, endsAt: startBeat * beatSeconds };
}
