// The teaching settings of the ready-made activities: what the teacher can turn on or off, each on its own (the
// visual, the auditory and the timing support are separate choices, not one ladder to climb). Kept on the device.
//
// Pure: reading and checking only. What a setting does is in src/exercises/page.ts.

import { isKey } from '../music/pitch';

export type Tempo = 60 | 80 | 100;
export const TEMPOS: readonly Tempo[] = [60, 80, 100];

export interface Settings {
    // What is seen.
    /** Light each card as it sounds. */
    readonly light: boolean;
    /** Show the word on the cards that can be shown without one: the hand signs' words, the fruit cards' rhythm syllables and the stave notes' pitches. */
    readonly words: boolean;
    // What is heard.
    /** Offer "Hear it again" before answering. */
    readonly hearAgain: boolean;
    /** After a wrong answer, play it again with the right cards lit. */
    readonly replayAnswer: boolean;
    /** Reading: play the note as it appears. */
    readonly readingSound: boolean;
    /**
     * Pitch: hear each round in a new key (do moves; the steps between the notes stay), so the pupil hears the relations
     * between notes rather than fixed pitches. Off: every round in `key`. Notation is heard at the pitches written (a note
     * on the stave is a fixed pitch), so neither touches it.
     */
    readonly changeKey: boolean;
    /** Pitch, when the key does not change: the key every round is in, as the MIDI note do sounds on (KEY_RANGE). */
    readonly key: number;
    // Time.
    /** Beats (or notes) a minute. */
    readonly tempo: Tempo;
    /** Count four beats in before a rhythm. */
    readonly countIn: boolean;
    /** Quicker right answers score more (otherwise a right card scores 100, however long it took). */
    readonly bySpeed: boolean;
    /**
     * Reduce animation: nothing grows or slides; a lit card only changes colour. It is this device's setting, shared
     * with See Song (src/ui/reduce-animation.ts), not a part of this record: it is passed in, never read from it.
     */
    readonly calm: boolean;
    /**
     * Tapping: the device's delay, in milliseconds, from "Check the tap timing": how much later taps reach the page than
     * the sound they follow (the speaker's delay and the screen's). Taken off every tap. 0 until checked.
     */
    readonly tapDelay: number;
}

/** The tap delay a check may set: a little early (people tap ahead of a click) up to a slow Bluetooth speaker. */
export const TAP_DELAY = { min: -150, max: 400 } as const;

export const DEFAULT_SETTINGS: Settings = {
    light: true,
    words: true,
    hearAgain: true,
    replayAnswer: true,
    readingSound: true,
    changeKey: true,
    key: 60,
    tempo: 80,
    countIn: true,
    bySpeed: true,
    calm: false,
    tapDelay: 0,
};

export { TEACHING_SETTINGS_KEY as SETTINGS_KEY } from '../ui/reduce-animation';

// A stave note is always black. A record kept before 17 December 2026 may still say "staveColour" (the bells' colours on
// the stave as if every tune were in C), or "colour" before that: neither is read. A bell's colour is a scale point, and do is scale
// point 1 wherever the key puts it, so it is no colour of a note on the stave, which is a pitch.
const SWITCHES = ['light', 'words', 'hearAgain', 'replayAnswer', 'readingSound', 'changeKey', 'countIn', 'bySpeed'] as const;

/**
 * Settings from what was kept (any value at all: a missing, broken or old record gives the defaults for what it lacks).
 * `reduce` is this device's Reduce animation (src/ui/reduce-animation.ts): a "calm" in the record is not read (an old one
 * was carried over to the device's setting, once).
 */
export function settingsFrom(raw: unknown, reduce = false): Settings {
    const kept = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS, calm: reduce };
    for (const key of SWITCHES) if (typeof kept[key] === 'boolean') out[key] = kept[key];
    if (TEMPOS.includes(kept.tempo as Tempo)) out.tempo = kept.tempo;
    if (isKey(kept.key)) out.key = kept.key;
    if (typeof kept.tapDelay === 'number' && Number.isFinite(kept.tapDelay)) out.tapDelay = Math.round(Math.max(TAP_DELAY.min, Math.min(TAP_DELAY.max, kept.tapDelay)));
    return out as unknown as Settings;
}

/** Settings from the text kept on the device (JSON), never throwing. */
export function parseSettings(text: string | null, reduce = false): Settings {
    if (text === null) return settingsFrom(undefined, reduce);
    try { return settingsFrom(JSON.parse(text), reduce); } catch { return settingsFrom(undefined, reduce); }
}

/** The record kept on the device: every setting but Reduce animation, which is the device's own (shared with See Song). */
export function recordOf(settings: Settings): Omit<Settings, 'calm'> {
    const { calm: _shared, ...record } = settings;
    void _shared;
    return record;
}

/** Seconds a beat (or a note of a tune) lasts at a tempo. */
export const beatSeconds = (tempo: Tempo): number => 60 / tempo;
