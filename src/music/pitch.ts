// What a tune of notes IS, apart from how it is drawn or sounded.
//
// The partner of rhythm.ts for pitch: a definition says the tempo, the length of a bar, how many
// beats of clicks come first, the tonic (the note "do" is sung on), and then, event by event, which
// note of the scale is sung and for how many beats, or a rest. It says nothing about pictures or
// tracks: the cards and the bells are chosen when a set is made (src/teach), so the same tune can be
// drawn with the bell cards today and sung from another tonic tomorrow without touching its notes.
//
// Movable do: a note is a degree of the major scale (1 do to 7 ti) and an octave (0 the tonic's own
// octave, 1 above it), so "do re mi" is the same tune whatever the tonic. The tonic is a whole MIDI
// note number (60 is middle C, which is 261.63 hertz); frequencies are equal temperament from A = 440.
// Pitch names (C to C) follow from the tonic and are worked out here, not drawn yet.
//
// Timing is the rhythm's: a note is one sound at the start of its beats, so a tune is turned into a
// rhythm (`toRhythm`) and goes through the same `schedule`, and nothing here keeps time of its own.
//
// A tune of version 1 is notes of whole beats, all of them the major scale's own. A tune of version 2 (BrokenTune) may
// have broken beats too: events that are whole beats long, as every event is, with notes of their own inside them, each
// on a quarter of a beat, and any of those a semitone lower or higher than its degree of the scale. So what counts in
// beats goes on counting in whole ones, and only what draws or sounds a beat looks inside it. A tune of version 2 is
// taken only where it is asked for (validateTune): a saved board's music is version 1 (validatePitch).
//
// Pure data and pure functions: nothing here touches the page.

import { RHYTHM_LIMITS, RHYTHM_VERSION, reduce, type Fraction, type Problem, type RhythmDefinition } from './rhythm';

export const PITCH_VERSION = 1;

export interface PitchEvent {
    /** Names the event for good: lower-case words joined by hyphens, unique in the tune. */
    id: string;
    /** The degree of the major scale, 1 (do) to 7 (ti), or null for a rest. */
    degree: number | null;
    /** 0 is the tonic's own octave, 1 the octave above (the high do), 2 the one above that. */
    octave: number;
    /** How many whole beats it lasts. */
    beats: number;
}

export interface PitchDefinition {
    version: number;
    id: string;
    title: string;
    /** Beats a minute. */
    tempo: number;
    beatsPerBar: number;
    /** Beats of clicks before the first event. */
    countIn: number;
    /** The MIDI note number do is sung on (60 is middle C). */
    tonic: number;
    events: readonly PitchEvent[];
}

/** How far a note is from its degree of the major scale, in semitones: a lowered mi is -1, a raised fa 1. */
export type Alter = -1 | 1;

/** A note of a broken beat. */
export interface BrokenNote {
    /** Where it starts, from the start of its event, and how long it lasts: parts of a beat, each on a quarter of one. */
    readonly at: Fraction;
    readonly lasts: Fraction;
    readonly degree: number;
    readonly octave: number;
    /** Left out for a note of the scale. */
    readonly alter?: Alter;
}

/**
 * An event with notes of its own inside it: a beat of several notes, or a few beats where a note is held from one into
 * the next. It is silent where none of them sounds. A rest of whole beats is an event of its own (PitchEvent).
 */
export interface BrokenEvent {
    readonly id: string;
    /** How many whole beats it lasts, as any event. */
    readonly beats: number;
    /** In order, none before the one before it has ended. */
    readonly notes: readonly BrokenNote[];
}

export const BROKEN_VERSION = 2;

/** A tune that may have broken beats (version 2). */
export interface BrokenTune extends Omit<PitchDefinition, 'version' | 'events'> {
    readonly version: typeof BROKEN_VERSION;
    readonly events: readonly (PitchEvent | BrokenEvent)[];
}
/** A tune of either version. */
export type Tune = PitchDefinition | BrokenTune;

/** Whether an event has notes of its own inside it. */
export const isBroken = (e: PitchEvent | BrokenEvent): e is BrokenEvent => Object.hasOwn(e, 'notes');
/** Whether a tune is one that may have such events. */
export const isBrokenTune = (tune: Tune): tune is BrokenTune => tune.version === BROKEN_VERSION;

export const PITCH_LIMITS = { ...RHYTHM_LIMITS, tonic: { min: 48, max: 72 }, octave: { min: 0, max: 2 } } as const;
/** The parts of a beat a note of a broken beat may start on or last to: quarters, and what is made of them. */
const QUARTERS: readonly number[] = [1, 2, 4];

export class PitchError extends Error {
    constructor(readonly problems: readonly Problem[]) {
        super(`This tune is not valid: ${problems.map((p) => `${p.path}: ${p.message}`).join('; ')}`);
        this.name = 'PitchError';
    }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DEFINITION_KEYS = ['version', 'id', 'title', 'tempo', 'beatsPerBar', 'countIn', 'tonic', 'events'];
const EVENT_KEYS = ['id', 'degree', 'octave', 'beats'];
const BROKEN_KEYS = ['id', 'beats', 'notes'];
const NOTE_KEYS = ['at', 'lasts', 'degree', 'octave', 'alter'];

/** Semitones above the tonic of each degree of the major scale. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
/** Syllables of the scale, by degree. */
export const SOLFEGE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'ti'] as const;
/**
 * The pentatonic scale, by the degrees of the major scale it keeps: do, re, mi, sol and la. It leaves out fa and ti, the
 * two degrees a semitone from a neighbour, so no two of its notes are a semitone apart. Movable do, as everything here:
 * the same five degrees whatever note do is sung on.
 */
export const PENTATONIC: readonly number[] = [1, 2, 3, 5, 6];
/** Whether a degree of the major scale (1 do to 7 ti) is one the pentatonic scale keeps. */
export const inPentatonic = (degree: number): boolean => PENTATONIC.includes(degree);
const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/**
 * Everything wrong with a value that is meant to be a tune of version 1, whose every note is whole beats of the scale's
 * own, in the order it is found. An empty list means it is one.
 */
export const validatePitch = (raw: unknown): Problem[] => problemsOf(raw, PITCH_VERSION);
/** The same, of a tune that may have broken beats too: version 1 or 2. */
export const validateTune = (raw: unknown): Problem[] => problemsOf(raw, BROKEN_VERSION);

/** A part of a beat on a quarter of one, or null. */
function quarterOf(v: unknown): Fraction | null {
    return Array.isArray(v) && v.length === 2 && isInt(v[0]) && v[0] >= 0 && QUARTERS.includes(v[1] as number) ? (v as [number, number]) : null;
}

/** Everything wrong with the notes of a broken beat of `beats` beats (null where that is wrong itself). */
function brokenProblems(notes: unknown, beats: number | null, at: string, bad: (path: string, message: string) => void): void {
    const inRange = (v: unknown, r: { min: number; max: number }): v is number => isInt(v) && v >= r.min && v <= r.max;
    if (!Array.isArray(notes) || notes.length === 0) { bad(`${at}.notes`, 'must list at least one note: a rest is an event with no notes of its own.'); return; }
    if (notes.length > PITCH_LIMITS.onsets.max) bad(`${at}.notes`, `can hold at most ${PITCH_LIMITS.onsets.max} notes.`);
    /** Where the note before ends, in quarters of a beat. */
    let end = 0;
    for (let i = 0; i < notes.length; i++) {
        const n: unknown = notes[i];
        const where = `${at}.notes[${i}]`;
        if (!isRecord(n)) { bad(where, 'must be an object.'); continue; }
        for (const key of Object.keys(n)) if (!NOTE_KEYS.includes(key)) bad(`${where}.${key}`, 'is not a part of a note.');
        const from = quarterOf(n.at), lasts = quarterOf(n.lasts);
        if (!from) bad(`${where}.at`, 'must be [numerator, denominator], on a quarter of a beat.');
        if (!lasts || lasts[0] === 0) bad(`${where}.lasts`, 'must be [numerator, denominator], a quarter of a beat or more.');
        if (from && lasts && lasts[0] > 0) {
            const start = quarters(from), stop = start + quarters(lasts);
            if (start < end) bad(`${where}.at`, 'must not come before the note before it has ended.');
            if (beats !== null && stop > beats * 4) bad(`${where}.lasts`, `must end inside the event's ${beats} beat${beats === 1 ? '' : 's'}.`);
            end = Math.max(end, stop);
        }
        if (!inRange(n.degree, { min: 1, max: 7 })) bad(`${where}.degree`, 'must be a whole number from 1 (do) to 7 (ti).');
        if (!inRange(n.octave, PITCH_LIMITS.octave)) bad(`${where}.octave`, `must be a whole number from ${PITCH_LIMITS.octave.min} to ${PITCH_LIMITS.octave.max}.`);
        if (n.alter !== undefined && n.alter !== -1 && n.alter !== 1) bad(`${where}.alter`, 'must be -1 (lowered) or 1 (raised), or left out.');
    }
}

function problemsOf(raw: unknown, newest: number): Problem[] {
    const problems: Problem[] = [];
    const bad = (path: string, message: string) => { problems.push({ path, message }); };
    if (!isRecord(raw)) return [{ path: '', message: 'A tune is an object.' }];
    for (const key of Object.keys(raw)) if (!DEFINITION_KEYS.includes(key)) bad(key, 'is not a part of a tune.');
    if (!isInt(raw.version) || raw.version < PITCH_VERSION || raw.version > newest) bad('version', newest === PITCH_VERSION ? `must be ${PITCH_VERSION}.` : `must be a whole number from ${PITCH_VERSION} to ${newest}.`);
    if (typeof raw.id !== 'string' || !NAME.test(raw.id) || raw.id.length > 64) bad('id', 'must be lower-case words joined by hyphens, up to 64 characters.');
    if (typeof raw.title !== 'string' || raw.title.trim() === '' || raw.title.length > 120) bad('title', 'must be some words, up to 120 characters.');
    const inRange = (v: unknown, r: { min: number; max: number }): v is number => isInt(v) && v >= r.min && v <= r.max;
    if (!inRange(raw.tempo, PITCH_LIMITS.tempo)) bad('tempo', `must be a whole number of beats a minute from ${PITCH_LIMITS.tempo.min} to ${PITCH_LIMITS.tempo.max}.`);
    if (!inRange(raw.beatsPerBar, PITCH_LIMITS.beatsPerBar)) bad('beatsPerBar', `must be a whole number from ${PITCH_LIMITS.beatsPerBar.min} to ${PITCH_LIMITS.beatsPerBar.max}.`);
    if (!inRange(raw.countIn, PITCH_LIMITS.countIn)) bad('countIn', `must be a whole number of beats from ${PITCH_LIMITS.countIn.min} to ${PITCH_LIMITS.countIn.max}.`);
    if (!inRange(raw.tonic, PITCH_LIMITS.tonic)) bad('tonic', `must be a MIDI note number from ${PITCH_LIMITS.tonic.min} to ${PITCH_LIMITS.tonic.max} (60 is middle C).`);
    if (!Array.isArray(raw.events) || raw.events.length === 0) { bad('events', 'must list at least one event.'); return problems; }
    if (raw.events.length > PITCH_LIMITS.events.max) bad('events', `can hold at most ${PITCH_LIMITS.events.max} events.`);
    const seen = new Set<string>();
    let totalBeats = isInt(raw.countIn) ? raw.countIn : 0;
    for (let i = 0; i < raw.events.length; i++) {
        const e: unknown = raw.events[i];
        const at = `events[${i}]`;
        if (!isRecord(e)) { bad(at, 'must be an object.'); continue; }
        // (In a tune of version 1 it is a key an event has not, as any other is.)
        const broken = raw.version === BROKEN_VERSION && newest === BROKEN_VERSION && Object.hasOwn(e, 'notes');
        for (const key of Object.keys(e)) if (!(broken ? BROKEN_KEYS : EVENT_KEYS).includes(key)) bad(`${at}.${key}`, broken ? 'is not a part of a broken beat.' : 'is not a part of an event.');
        if (typeof e.id !== 'string' || !NAME.test(e.id) || e.id.length > 64) bad(`${at}.id`, 'must be lower-case words joined by hyphens, up to 64 characters.');
        else if (seen.has(e.id)) bad(`${at}.id`, `is used by an earlier event (${e.id}).`);
        else seen.add(e.id);
        if (broken) {
            brokenProblems(e.notes, inRange(e.beats, PITCH_LIMITS.eventBeats) ? e.beats : null, at, bad);
            if (!inRange(e.beats, PITCH_LIMITS.eventBeats)) bad(`${at}.beats`, `must be a whole number of beats from ${PITCH_LIMITS.eventBeats.min} to ${PITCH_LIMITS.eventBeats.max}.`);
            else totalBeats += e.beats;
            continue;
        }
        if (e.degree !== null && !inRange(e.degree, { min: 1, max: 7 })) bad(`${at}.degree`, 'must be a whole number from 1 (do) to 7 (ti), or null for a rest.');
        if (!inRange(e.octave, PITCH_LIMITS.octave)) bad(`${at}.octave`, `must be a whole number from ${PITCH_LIMITS.octave.min} to ${PITCH_LIMITS.octave.max}.`);
        if (e.degree === null && isInt(e.octave) && e.octave !== 0) bad(`${at}.octave`, 'is 0 for a rest.');
        if (!inRange(e.beats, PITCH_LIMITS.eventBeats)) bad(`${at}.beats`, `must be a whole number of beats from ${PITCH_LIMITS.eventBeats.min} to ${PITCH_LIMITS.eventBeats.max}.`);
        else totalBeats += e.beats;
    }
    if (isInt(raw.tempo) && raw.tempo >= PITCH_LIMITS.tempo.min && raw.tempo <= PITCH_LIMITS.tempo.max && totalBeats * 60 / raw.tempo > PITCH_LIMITS.seconds) {
        bad('events', `make it run longer than ${PITCH_LIMITS.seconds} seconds.`);
    }
    return problems;
}

/** The tune, or a PitchError listing everything wrong with it. */
export function parsePitch(raw: unknown): PitchDefinition {
    const problems = validatePitch(raw);
    if (problems.length > 0) throw new PitchError(problems);
    return raw as PitchDefinition;
}

/** A note as what it sounds at is told from: its degree, its octave, and how far it is from the scale's own note. */
export type Sung = Pick<PitchEvent, 'degree' | 'octave'> & { readonly alter?: Alter };

/** The MIDI note number of a sung event (a rest has none). */
export function midiOf(def: Pick<PitchDefinition, 'tonic'>, event: Sung): number | null {
    return event.degree === null ? null : def.tonic + MAJOR[event.degree - 1] + 12 * event.octave + (event.alter ?? 0);
}

/** A part of a beat in quarters of one: [3, 4] is 3, and [1, 2] is 2. */
export const quarters = ([n, d]: Fraction): number => (n * 4) / d;
/** So many quarters of a beat as a part of it, in lowest terms. */
export const ofQuarters = (n: number): Fraction => reduce([n, 4]);

/**
 * The scale point a MIDI note is in the major key whose do is `tonic` (the inverse of `midiOf`), or null when the note is
 * not one of that key's or lies below its do.
 */
export function scalePointOf(tonic: number, midi: number): { degree: number; octave: number } | null {
    const above = midi - tonic;
    if (!Number.isInteger(above) || above < 0) return null;
    const degree = (MAJOR as readonly number[]).indexOf(above % 12) + 1;
    return degree === 0 ? null : { degree, octave: Math.floor(above / 12) };
}

/**
 * The keys the app offers, by the MIDI note do sounds on: from the B flat below middle C to the F above it (58 to 65), so
 * the high do stays singable. Pitch's ready-made rounds take a new one each round or keep the one the teacher picks, and a
 * board of bells or hand signs is made in the one the teacher picks.
 */
export const KEY_RANGE = { low: 58, high: 65 } as const;
/** Every key in KEY_RANGE, lowest first. */
export const KEYS: readonly number[] = Array.from({ length: KEY_RANGE.high - KEY_RANGE.low + 1 }, (_, i) => KEY_RANGE.low + i);
const KEY_NAMES = ['C', 'D flat', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'] as const;
/** A major key's name by its tonic, as a teacher says it ("B flat"; flats for the black keys, as keys are usually written). */
export const keyName = (tonic: number): string => KEY_NAMES[((tonic % 12) + 12) % 12];
/** Whether a value is one of the keys the app offers. */
export const isKey = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= KEY_RANGE.low && v <= KEY_RANGE.high;

/** Hertz, equal temperament with A above middle C at 440. */
export const frequencyOfMidi = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** The frequency of a sung event, or null for a rest. */
export function frequencyOf(def: Pick<PitchDefinition, 'tonic'>, event: Sung): number | null {
    const midi = midiOf(def, event);
    return midi === null ? null : frequencyOfMidi(midi);
}

/** The syllable ("do", "sol") of a sung event, or null for a rest. */
export const solfegeOf = (event: Pick<PitchEvent, 'degree'>): string | null => (event.degree === null ? null : SOLFEGE[event.degree - 1]);

/** The pitch name ("C", "F#") of a sung event, or null for a rest. */
export function pitchNameOf(def: Pick<PitchDefinition, 'tonic'>, event: Pick<PitchEvent, 'degree' | 'octave'>): string | null {
    const midi = midiOf(def, event);
    return midi === null ? null : PITCH_NAMES[((midi % 12) + 12) % 12];
}

/** What the tune is as a rhythm: each note one sound at the start of its beats, a rest none. It is timed by `schedule` in rhythm.ts. */
export function toRhythm(def: PitchDefinition): RhythmDefinition {
    return {
        version: RHYTHM_VERSION, id: def.id, title: def.title, tempo: def.tempo, beatsPerBar: def.beatsPerBar, countIn: def.countIn,
        events: def.events.map((e) => ({ id: e.id, beats: e.beats, onsets: e.degree === null ? [] : [[0, 1] as const] })),
    };
}
