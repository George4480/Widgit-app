// The sounds of the exercises, as samples (pure): a bell for each note (a scale point where the round's key puts it; a
// note on the stave at its own pitch), and a beat of a rhythm card as clicks on the beat and claps where its syllables
// fall. The page plays them (src/exercises/page.ts).

import { LEVELS, clickLevel } from '../audio/levels';
import { addHits, bell, clap, click, mixHits, organ, woodblock, SAMPLE_RATE, type Hit, type Voice } from '../audio/synth';
import { soundsOf } from './rhythm-time';
import { frequencyOf, frequencyOfMidi } from '../music/pitch';
import { CARD_NOTES } from '../teach/resource-sets';
import { MIDI, isStaveNote } from '../notation/stave';
import { schedule, type RhythmDefinition, type Schedule } from '../music/rhythm';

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

/** How loud a count-in's knock is: as loud as the pupil's own tap (tapSound). Every level is the app's one table's (src/audio/levels.ts). */
const KNOCK_GAIN = LEVELS.knock;
/** The beats of a bar in the ready-made patterns: every one is in four, so the first of each four is a bar's first beat. */
const BAR = 4;
/** A click on beat `b` of a pattern in four, at `at` seconds: the first beat of each bar is accented, in its sound and its level, as a video's is. */
const clickHit = (b: number, at: number): Hit => ({ at, voice: click(b % BAR === 0), gain: clickLevel(b % BAR === 0) });

/**
 * `seconds` of these hits, each sound in them worked out once however often it comes: what mixHits makes of them, made in
 * the time of adding it up. (Working out every note of a long tune kept whoever pressed Play waiting: six seconds for
 * sixteen bars of pitches, on a processor slowed six times.) A sound that comes again has to be the same voice, not one
 * like it.
 */
function mixed(hits: readonly Hit[], seconds: number): Float64Array {
    const samples = new Float64Array(Math.round(seconds * SAMPLE_RATE));
    addHits(samples, hits);
    return samples;
}
/** The voice `make` makes for each number it is given, made once for each. */
function voicesOf(make: (n: number) => Voice): (n: number) => Voice {
    const made = new Map<number, Voice>();
    return (n) => { const own = made.get(n) ?? make(n); made.set(n, own); return own; };
}

/** A count-in's sounds, from beat 0: a knock, or a click (the first of each four accented). */
function countInHits(plan: readonly CountBeat[], beat: number): Hit[] {
    return plan.map((c, b) => (c.knock ? { at: b * beat, voice: woodblock(), gain: KNOCK_GAIN } : clickHit(b, b * beat)));
}

/**
 * Bell notes one after another, `gap` seconds apart: scale points (a bell or a hand sign, CARD_NOTES) in the key whose do
 * is the MIDI note `tonic`, so they keep their steps from do in any key; stave notes (c4 … c5) at their own pitches.
 */
export function melody(ids: readonly string[], gap = NOTE_SECONDS, tonic = MIDDLE_C): Timed {
    const starts = ids.map((_, i) => i * gap);
    const hits: Hit[] = ids.map((id, i) => ({ at: starts[i], voice: bell(hz(id, tonic)), gain: LEVELS.bellAlone }));
    return { samples: mixHits(hits, starts[starts.length - 1] + 1.5), starts, countIn: [], shown: [], end: starts[starts.length - 1] + gap };
}

/**
 * A tune's pitches one after another, `gap` seconds apart, each at its own pitch (a MIDI note) and each for the same
 * length: none of the tune's rhythm is used, as none of its pitches is in phraseTrack. The sound is the tune's own
 * pitched one (`voice`: a bell unless another is chosen; one that is held stops a little before the next, as a hummed
 * note does), at the level of Pitch's bells in a row (melody). No beat and no count-in: nothing here is in time with
 * anything but itself.
 */
export function pitchRow(midis: readonly number[], gap: number = NOTE_SECONDS, voice: (hz: number, seconds: number) => Voice = (hz) => bell(hz)): Timed {
    const starts = midis.map((_, i) => i * gap);
    const at = voicesOf((midi) => voice(frequencyOfMidi(midi), gap * HUM_SHARE));
    const hits: Hit[] = midis.map((midi, i) => ({ at: starts[i], voice: at(midi), gain: LEVELS.bellAlone }));
    const last = starts[starts.length - 1] ?? 0;
    return { samples: mixed(hits, last + 1.5), starts, countIn: [], shown: [], end: last + gap };
}

/**
 * How a rhythm sounds. Claps, like the videos; or a hum, a held tone, for patterns with long notes: a clap cannot be held,
 * so ta-a clapped sounds like ta and a rest, and only a held sound tells them apart.
 */
export type RhythmVoice = 'clap' | 'hum';
/** The hum's pitch: G above middle C, comfortable to sing along to. */
const HUM_HZ = 392;
/** How loud a hummed note and a clap are. */
const HUM_GAIN = LEVELS.hum;
const CLAP_GAIN = LEVELS.clap;
/** A hummed note stops a little before the next (this share of its length, and never shorter than the least), so each one is heard to start. */
const HUM_SHARE = 0.88;
const HUM_LEAST = 0.08;

/** The sounds of rhythm cards, starting `lead` seconds in: claps, or hummed notes as long as each sound lasts. */
function rhythmHits(ids: readonly string[], lead: number, beat: number, voice: RhythmVoice): { hits: Hit[]; starts: number[]; beats: number } {
    const { sounds, cardStarts, beats } = soundsOf(ids);
    const hits: Hit[] = sounds.map((s, k) => ({
        at: lead + s.at * beat,
        // A hummed note stops a little before the next, so each one is heard to start.
        voice: voice === 'hum' ? organ(HUM_HZ, Math.max(HUM_LEAST, s.length * beat * HUM_SHARE)) : clap(k + 1),
        gain: voice === 'hum' ? HUM_GAIN : CLAP_GAIN,
    }));
    return { hits, starts: cardStarts.map((b) => lead + b * beat), beats };
}

/** Clicks on beats `from` up to (not including) `to`, counted from `lead`, the first of each four accented; `keep` picks which sound. */
function clicks(from: number, to: number, beat: number, keep: (b: number) => boolean = () => true): Hit[] {
    const out: Hit[] = [];
    for (let b = from; b < to; b++) if (keep(b)) out.push(clickHit(b, b * beat));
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

/** One sound of a phrase's track: when it starts, what it is, and the beat it falls on. */
export interface PhraseHit {
    /** Seconds from the start of the track. */
    readonly at: number;
    /** A beat of the count-in, a click on a beat of the phrase (with the beat clicks on), or a note. A rest has none. */
    readonly kind: 'count-in' | 'beat' | 'note';
    /** A woodblock's knock, a click (accented on the first beat of a bar), a clap, or a hummed note. */
    readonly sound: 'knock' | 'click' | 'accent' | 'clap' | 'hum';
    /** Beats from the start of the track, the count-in's first. */
    readonly beat: number;
    /** A note's event (its id in the rhythm), and how long it sounds: a hum is held, a clap is not. */
    readonly event?: string;
    readonly seconds?: number;
}

/** A phrase's rhythm as sound: when everything falls (the schedule), how it is voiced, every sound, and the samples. */
export interface PhraseTrack {
    readonly schedule: Schedule;
    readonly voice: RhythmVoice;
    /** Every sound in the track, in the order it is heard. */
    readonly hits: readonly PhraseHit[];
    readonly samples: Float64Array;
    /** Seconds from the start of the track to the end of the phrase's last beat. */
    readonly end: number;
}

/**
 * A phrase's own rhythm (a rhythm definition, such as a tune's from toRhythm) as Rhythm sounds its cards, but timed by
 * the phrase's schedule, not made again from cards: the count-in as countInOf has it (a woodblock knocks where the phrase
 * is shorter than the count-in), then one sound at each onset. A held note sounds once, however many beats and barlines
 * it lasts across, and a rest is silence. The notes are hummed where any of them lasts more than a beat (a clap cannot be
 * held, so only a held sound tells a long note from a short one and a rest), clapped otherwise, as Rhythm's levels are;
 * none of the phrase's pitches is used. With `beat`, a click on every beat of the phrase too. Clicks are accented on the
 * first beat of each bar, as the schedule counts bars, so 3/4 and 2/4 are heard as they are written.
 */
export function phraseTrack(def: RhythmDefinition, { beat: withBeat }: { beat: boolean }): PhraseTrack {
    const sched = schedule(def);
    // How long each sound lasts, in beats: to the next sound in its event, or to the event's end.
    const lengths = def.events.map((e) => e.onsets.map(([n, d], j) => {
        const next = e.onsets[j + 1];
        return (next ? next[0] / next[1] : e.beats) - n / d;
    }));
    const voice: RhythmVoice = lengths.some((ls) => ls.some((l) => l > 1)) ? 'hum' : 'clap';
    const plan = countInOf(sched.totalBeats - def.countIn, def.countIn);
    const hits: PhraseHit[] = [];
    const sounds: Hit[] = [];
    const woodblocks = woodblock(), clickOf = { accent: click(true), click: click(false) }, hum = voicesOf((seconds) => organ(HUM_HZ, seconds));
    for (const c of sched.clicks) {
        const tick = c.accent ? 'accent' : 'click';
        if (c.beat < def.countIn) {
            const knock = plan[c.beat].knock;
            hits.push({ at: c.at, kind: 'count-in', sound: knock ? 'knock' : tick, beat: c.beat });
            sounds.push(knock ? { at: c.at, voice: woodblocks, gain: KNOCK_GAIN } : { at: c.at, voice: clickOf[tick], gain: clickLevel(c.accent) });
        } else if (withBeat) {
            hits.push({ at: c.at, kind: 'beat', sound: tick, beat: c.beat });
            sounds.push({ at: c.at, voice: clickOf[tick], gain: clickLevel(c.accent) });
        }
    }
    let k = 0;
    sched.events.forEach((e, i) => def.events[i].onsets.forEach(([n, d], j) => {
        const at = e.onsets[j];
        const seconds = voice === 'hum' ? Math.max(HUM_LEAST, lengths[i][j] * sched.beatSeconds * HUM_SHARE) : undefined;
        hits.push({ at, kind: 'note', sound: voice, beat: e.startBeat + n / d, event: e.id, ...(seconds === undefined ? {} : { seconds }) });
        sounds.push(seconds === undefined ? { at, voice: clap(++k), gain: CLAP_GAIN } : { at, voice: hum(seconds), gain: HUM_GAIN });
    }));
    hits.sort((a, b) => a.at - b.at || a.beat - b.beat);
    return { schedule: sched, voice, hits, samples: mixed(sounds, sched.endsAt + 0.6), end: sched.endsAt };
}

/** Samples kept in range for a sound card, put in `out` where there is a place for them already. */
export function clamp(samples: Float64Array, out: Float32Array = new Float32Array(samples.length)): Float32Array {
    for (let i = 0; i < samples.length; i++) out[i] = Math.max(-1, Math.min(1, samples[i]));
    return out;
}

/** The short knock heard when the pupil taps, so a tap can be heard against the click. */
export function tapSound(): Float64Array {
    return mixHits([{ at: 0, voice: woodblock(), gain: KNOCK_GAIN }], 0.12);
}
