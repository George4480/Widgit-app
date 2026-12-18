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
    /** Show the word on the cards that can be shown without one: the hand signs' words and the stave notes' pitches. */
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
    /** Calm motion: nothing grows or slides; a lit card only changes colour. */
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

export const SETTINGS_KEY = 'seesong.exercise.settings';

// A stave note is always black. A record kept before 17 December 2026 may still say "staveColour" (the bells' colours on
// the stave, with do on C), or "colour" before that: neither is read. A bell's colour is a scale point, and do is scale
// point 1 wherever the key puts it, so it is no colour of a note on the stave, which is a pitch.
const SWITCHES = ['light', 'words', 'hearAgain', 'replayAnswer', 'readingSound', 'changeKey', 'countIn', 'bySpeed', 'calm'] as const;

/**
 * Settings from what was kept (any value at all: a missing, broken or old record gives the defaults for what it lacks).
 * Calm motion starts as the device asks (`reducedMotion`) until the teacher chooses.
 */
export function settingsFrom(raw: unknown, reducedMotion = false): Settings {
    const kept = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS, calm: reducedMotion };
    for (const key of SWITCHES) if (typeof kept[key] === 'boolean') out[key] = kept[key];
    if (TEMPOS.includes(kept.tempo as Tempo)) out.tempo = kept.tempo;
    if (isKey(kept.key)) out.key = kept.key;
    if (typeof kept.tapDelay === 'number' && Number.isFinite(kept.tapDelay)) out.tapDelay = Math.round(Math.max(TAP_DELAY.min, Math.min(TAP_DELAY.max, kept.tapDelay)));
    return out as unknown as Settings;
}

/** Settings from the text kept on the device (JSON), never throwing. */
export function parseSettings(text: string | null, reducedMotion = false): Settings {
    if (text === null) return settingsFrom(undefined, reducedMotion);
    try { return settingsFrom(JSON.parse(text), reducedMotion); } catch { return settingsFrom(undefined, reducedMotion); }
}

/** Seconds a beat (or a note of a tune) lasts at a tempo. */
export const beatSeconds = (tempo: Tempo): number => 60 / tempo;
