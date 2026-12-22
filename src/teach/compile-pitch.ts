// Making a Pitch set: a tune and a card set in, a See Song project and its two tracks out.
//
// The partner of `compile` (compile.ts) for notes. Everything that is the same for every set (the tiles, the
// steps, the WAV files, the project) is `buildSet`; what is Pitch's own is here: the card for each note, and
// the sounds. The beat is the same clicks on both tracks, so the Backing track is the beat alone, for a class
// to sing over; the Full track is the beat and a bell for each note at its own pitch, struck at the start of
// the note's beats. Timing is the rhythm's (`toRhythm`, then `schedule`), so a note starts exactly on its beat
// and a step ends exactly where the next begins; a rest is a step with the Shh card and no sound.
//
// The tracks run long enough for the last bell to ring out. Pure: no page, no audio context.

import { LEVELS } from '../audio/levels';
import type { Hit, Voice } from '../audio/synth';
import { frequencyOf, parsePitch, toRhythm, type PitchDefinition } from '../music/pitch';
import { schedule } from '../music/rhythm';
import type { CardArt, CardSet } from './cards';
import { buildSet, clickHits, tracksSeconds, type CompiledSet } from './compile';
import { cardForNote } from './pitch-cards';
import { DEFAULT_PITCH_SOUND, pitchSoundFor } from './pitch-sounds';

/** How loud each bell is: a bell over the beat in the app's one table (src/audio/levels.ts). With the accented click and a bell still ringing from the note before, the Full track stays under 1. */
const BELL_GAIN = LEVELS.bellOverBeat;
/** Quiet after the last bell has finished ringing. */
const RING_OUT_SECONDS = 0.1;

export interface CompilePitchInput {
    readonly definition: PitchDefinition;
    readonly cards: CardSet;
    /** The picture of each card the tune needs, by card id. */
    readonly art: Readonly<Record<string, CardArt>>;
    /** What the project says it was written at. Leave it out for the fixed one. */
    readonly date?: string;
}

/** The two tracks' hits: the beat (both) and a sound for each sung note (Full only), the sound being a Bell unless another is chosen. */
export function pitchHitsOf(def: PitchDefinition, soundId: string = DEFAULT_PITCH_SOUND): { clicks: Hit[]; bells: Hit[]; seconds: number } {
    const tune = parsePitch(def);
    const sound = pitchSoundFor(soundId) ?? pitchSoundFor(DEFAULT_PITCH_SOUND)!;
    const sched = schedule(toRhythm(tune));
    const sounds: Hit[] = [];
    tune.events.forEach((e, i) => {
        const hz = frequencyOf(tune, e);
        if (hz !== null) sounds.push({ at: sched.events[i].onsets[0], voice: sound.voice(hz, sched.events[i].end - sched.events[i].start), gain: BELL_GAIN });
    });
    const lastRing = sounds.reduce((latest, h) => Math.max(latest, h.at + h.voice.length + RING_OUT_SECONDS), 0);
    return { clicks: clickHits(sched), bells: sounds, seconds: Math.max(tracksSeconds(sched), lastRing) };
}

/**
 * The set: a project and its two tracks. Throws a PitchError if the tune is not valid, a NoCardError if the
 * card set has no card for one of its notes, and a NoArtError if a card has no usable picture.
 */
export function compilePitch(input: CompilePitchInput): CompiledSet {
    const tune = parsePitch(input.definition);
    const sched = schedule(toRhythm(tune));
    const events = tune.events.map((e, i) => ({ start: sched.events[i].start, end: sched.events[i].end, card: cardForNote(input.cards, e) }));
    const { clicks, bells: sounds, seconds } = pitchHitsOf(tune);
    return buildSet({ id: tune.id, title: tune.title, events, art: input.art, clicks, sounds, seconds, date: input.date });
}
