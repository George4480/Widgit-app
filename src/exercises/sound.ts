// The sounds of the exercises, as samples (pure): a bell for each note (a scale point where the round's key puts it; a
// note on the stave at its own pitch), and a beat of a rhythm card as clicks on the beat and claps where its syllables
// fall. The page plays them (src/exercises/page.ts).

import { bell, clap, click, mixHits, organ, woodblock, SAMPLE_RATE, type Hit } from '../audio/synth';
import { soundsOf } from './rhythm-time';
import { frequencyOf, frequencyOfMidi } from '../music/pitch';
import { CARD_NOTES } from '../teach/resource-sets';
import { MIDI, isStaveNote } from '../notation/stave';

export { SAMPLE_RATE };

/** Seconds a note sounds before the next one in a melody, and a beat lasts in a rhythm. */
export const NOTE_SECONDS = 0.75;
export const BEAT_SECONDS = 0.75;

/** Middle C as a MIDI note: the key a Pitch round is heard in unless the teacher or the round chooses another. */
export const MIDDLE_C = 60;

/** A note's frequency: a stave note at its pitch, whatever the key; a scale point (a bell or a hand sign) in the key whose do is `tonic`. */
const hz = (id: string, tonic: number) => (isStaveNote(id) ? frequencyOfMidi(MIDI[id]) : frequencyOf({ tonic }, CARD_NOTES[id])!);

/**
 * What the page needs to play a pattern and light its cards in time: the samples, when each card starts, when each
 * count-in beat sounds and the number shown on it (null: none), and when the last card's time is over.
 */
export interface Timed {
    readonly samples: Float64Array;
    readonly starts: readonly number[];
    readonly countIn: readonly number[];
    readonly shown: readonly (number | null)[];
    readonly end: number;
}

/** One beat of a count-in: whether it is a woodblock's knock (else the click), and the number shown on it (null: none). */
export interface CountBeat {
    readonly knock: boolean;
    readonly shown: number | null;
}

/**
 * The count-in before a pattern `patternBeats` long. Clicks, the first of each four accented, as before; but where the
 * count-in is longer than the pattern played after it, a woodblock knocks every beat and the last beats count the
 * pattern's own beats on screen. A two-beat pattern is counted in "knock, knock, 1, 2", the 1 yellow and the 2 orange
 * (the owner, 18 December 2026): Echo it back's first level, and the rhythm listening rounds, which play two cards.
 */
export function countInOf(patternBeats: number, countIn: number): CountBeat[] {
    const short = patternBeats < countIn;
    const from = countIn - patternBeats;
    return Array.from({ length: countIn }, (_, b) => ({ knock: short, shown: short && b >= from ? b - from + 1 : null }));
}

/** How loud a count-in's knock is: as loud as the pupil's own tap (tapSound). */
const KNOCK_GAIN = 0.5;

/** A count-in's sounds, from beat 0: a knock, or a click (the first of each four accented). */
function countInHits(plan: readonly CountBeat[], beat: number): Hit[] {
    return plan.map((c, b) => (c.knock
        ? { at: b * beat, voice: woodblock(), gain: KNOCK_GAIN }
        : { at: b * beat, voice: click(b % 4 === 0), gain: 0.35 }));
}

/**
 * Bell notes one after another, `gap` seconds apart: scale points (a bell or a hand sign, CARD_NOTES) in the key whose do
 * is the MIDI note `tonic`, so they keep their steps from do in any key; stave notes (c4 … c5) at their own pitches.
 */
export function melody(ids: readonly string[], gap = NOTE_SECONDS, tonic = MIDDLE_C): Timed {
    const starts = ids.map((_, i) => i * gap);
    const hits: Hit[] = ids.map((id, i) => ({ at: starts[i], voice: bell(hz(id, tonic)), gain: 0.55 }));
    return { samples: mixHits(hits, starts[starts.length - 1] + 1.5), starts, countIn: [], shown: [], end: starts[starts.length - 1] + gap };
}

/**
 * How a rhythm sounds. Claps, like the videos; or a hum, a held tone, for patterns with long notes: a clap cannot be held,
 * so ta-a clapped sounds like ta and a rest, and only a held sound tells them apart.
 */
export type RhythmVoice = 'clap' | 'hum';
/** The hum's pitch: G above middle C, comfortable to sing along to. */
const HUM_HZ = 392;

/** The sounds of rhythm cards, starting `lead` seconds in: claps, or hummed notes as long as each sound lasts. */
function rhythmHits(ids: readonly string[], lead: number, beat: number, voice: RhythmVoice): { hits: Hit[]; starts: number[]; beats: number } {
    const { sounds, cardStarts, beats } = soundsOf(ids);
    const hits: Hit[] = sounds.map((s, k) => ({
        at: lead + s.at * beat,
        // A hummed note stops a little before the next, so each one is heard to start.
        voice: voice === 'hum' ? organ(HUM_HZ, Math.max(0.08, s.length * beat * 0.88)) : clap(k + 1),
        gain: voice === 'hum' ? 0.45 : 0.6,
    }));
    return { hits, starts: cardStarts.map((b) => lead + b * beat), beats };
}

/** Clicks on beats `from` up to (not including) `to`, counted from `lead`, the first of each four accented; `keep` picks which sound. */
function clicks(from: number, to: number, beat: number, keep: (b: number) => boolean = () => true): Hit[] {
    const out: Hit[] = [];
    for (let b = from; b < to; b++) if (keep(b)) out.push({ at: b * beat, voice: click(b % 4 === 0), gain: 0.35 });
    return out;
}

/**
 * Rhythm cards (any card in CARD_BEATS: a long note fills its two or four beats), with a click on every beat, after a
 * count-in of `countIn` beats alone (countInOf). Returns the samples and when each card starts.
 */
export function rhythm(ids: readonly string[], countIn = 0, beat = BEAT_SECONDS, voice: RhythmVoice = 'clap'): Timed {
    const lead = countIn * beat;
    const { hits, starts, beats } = rhythmHits(ids, lead, beat, voice);
    const total = countIn + beats;
    const plan = countInOf(beats, countIn);
    hits.push(...countInHits(plan, beat), ...clicks(countIn, total, beat));
    return {
        samples: mixHits(hits, total * beat + 0.6), starts, countIn: plan.map((_, b) => b * beat), shown: plan.map((c) => c.shown),
        end: total * beat,
    };
}

/** A take to tap along to: what is heard, when the tapping starts, and each beat of it. */
export interface Take extends Timed {
    /** Seconds from the start of the sound to the first beat to be tapped. */
    readonly tapFrom: number;
    /** When each beat of the tapping starts, in seconds from the start of the sound. */
    readonly beatTimes: readonly number[];
}

/**
 * A take for Tap the rhythm or Keep the beat: `countIn` beats of clicks, then `beats` beats to tap, with a click on the
 * beats `clickOn` keeps (all of them, unless a level takes the click away). No rhythm is heard: the pupil makes it.
 */
export function takeTrack(beats: number, countIn: number, beat: number, clickOn: (b: number) => boolean = () => true): Take {
    const lead = countIn * beat;
    const hits = [...clicks(0, countIn, beat), ...clicks(countIn, countIn + beats, beat, (b) => clickOn(b - countIn))];
    const beatTimes = Array.from({ length: beats }, (_, b) => lead + b * beat);
    return {
        samples: mixHits(hits, (countIn + beats) * beat + 0.6), starts: beatTimes, countIn: Array.from({ length: countIn }, (_, b) => b * beat),
        shown: Array.from({ length: countIn }, () => null), end: (countIn + beats) * beat, tapFrom: lead, beatTimes,
    };
}

/**
 * Echo it back (and Tap the rhythm): a count-in of `countIn` beats (countInOf), the rhythm heard with its clicks (the
 * call), then as many beats again with the clicks alone for the pupil to tap it back (the response), so the beat runs on
 * through both.
 */
export function echoTrack(ids: readonly string[], countIn: number, beat: number, voice: RhythmVoice = 'clap'): Take {
    const lead = countIn * beat;
    const { hits, starts, beats } = rhythmHits(ids, lead, beat, voice);
    const total = countIn + 2 * beats;
    const plan = countInOf(beats, countIn);
    hits.push(...countInHits(plan, beat), ...clicks(countIn, total, beat));
    const tapFrom = (countIn + beats) * beat;
    const beatTimes = Array.from({ length: beats }, (_, b) => tapFrom + b * beat);
    return {
        samples: mixHits(hits, total * beat + 0.6), starts, countIn: plan.map((_, b) => b * beat), shown: plan.map((c) => c.shown),
        end: total * beat, tapFrom, beatTimes,
    };
}

/** Samples kept in range for a sound card. */
export function clamp(samples: Float64Array): Float32Array {
    const out = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) out[i] = Math.max(-1, Math.min(1, samples[i]));
    return out;
}

/** The short knock heard when the pupil taps, so a tap can be heard against the click. */
export function tapSound(): Float64Array {
    return mixHits([{ at: 0, voice: woodblock(), gain: 0.5 }], 0.12);
}
