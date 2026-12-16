// The sounds of the exercises, as samples (pure): a bell for each note at its pitch (do is middle C), and a beat of a
// rhythm card as clicks on the beat and claps where its syllables fall. The page plays them (src/exercises/page.ts).

import { bell, clap, click, mixHits, SAMPLE_RATE, type Hit } from '../audio/synth';
import { frequencyOf } from '../music/pitch';
import { CARD_BEATS, CARD_NOTES } from '../teach/resource-sets';

export { SAMPLE_RATE };

/** Seconds a note sounds before the next one in a melody, and a beat lasts in a rhythm. */
export const NOTE_SECONDS = 0.75;
export const BEAT_SECONDS = 0.75;

const hz = (id: string) => frequencyOf({ tonic: 60 }, CARD_NOTES[id])!;

/** What the page needs to play a pattern and light its cards in time: the samples, when each card starts, when each count-in beat sounds, and when the last card's time is over. */
export interface Timed {
    readonly samples: Float64Array;
    readonly starts: readonly number[];
    readonly countIn: readonly number[];
    readonly end: number;
}

/** Bell notes one after another, `gap` seconds apart (any note in CARD_NOTES: a bell, a hand sign or a stave card). */
export function melody(ids: readonly string[], gap = NOTE_SECONDS): Timed {
    const starts = ids.map((_, i) => i * gap);
    const hits: Hit[] = ids.map((id, i) => ({ at: starts[i], voice: bell(hz(id)), gain: 0.55 }));
    return { samples: mixHits(hits, starts[starts.length - 1] + 1.5), starts, countIn: [], end: starts[starts.length - 1] + gap };
}

/**
 * Rhythm cards of one beat each (any card in CARD_BEATS that lasts one beat), with a click on every beat,
 * after `countIn` beats of clicks alone. Returns the samples and when each card's beat starts.
 */
export function rhythm(ids: readonly string[], countIn = 0, beat = BEAT_SECONDS): Timed {
    const hits: Hit[] = [];
    const total = countIn + ids.length;
    for (let b = 0; b < total; b++) hits.push({ at: b * beat, voice: click(b === 0 || b === countIn), gain: 0.35 });
    const starts = ids.map((_, i) => (countIn + i) * beat);
    ids.forEach((id, i) => {
        (CARD_BEATS[id] ?? []).forEach(([n, d], k) => hits.push({ at: starts[i] + (n / d) * beat, voice: clap(k + 1), gain: 0.6 }));
    });
    return { samples: mixHits(hits, total * beat + 0.4), starts, countIn: Array.from({ length: countIn }, (_, b) => b * beat), end: total * beat };
}

/** Samples kept in range for a sound card. */
export function clamp(samples: Float64Array): Float32Array {
    const out = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) out[i] = Math.max(-1, Math.min(1, samples[i]));
    return out;
}
