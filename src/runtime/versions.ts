// The Reduced vocal as a recording a browser can play or encode.
//
// src/audio/versions.ts says what the mix is; this makes it of two decoded recordings, a few seconds at a time and
// resting between, so a three-minute song never holds the page up. The backing track handed in is already where the
// full track is (src/runtime/align.ts, `correctRecording`).

import { mix, mixLength } from '../audio/versions';
import type { Recording, WritableRecording } from './align';

/** Seconds of sound worked out between two rests. */
const MIX_SECONDS = 8;

/**
 * `voice` × full + (1 − `voice`) × `gain` × backing as a new recording, at the two recordings' own rate. `make` gives
 * the recording to write into (a browser's `createBuffer`); neither recording handed in is changed. Two recordings at
 * different rates are refused: their samples are not the same moments.
 */
export async function mixRecording<T extends WritableRecording>(
    full: Recording,
    backing: Recording,
    voice: number,
    gain: number,
    make: (channels: number, length: number, sampleRate: number) => T,
    rest: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve)),
): Promise<T> {
    if (full.sampleRate !== backing.sampleRate) throw new Error('The two tracks were not decoded at one rate, so they cannot be mixed.');
    const rate = full.sampleRate;
    const channelsOf = (r: Recording) => Array.from({ length: r.numberOfChannels }, (_, ch) => r.getChannelData(ch));
    const f = channelsOf(full);
    const b = channelsOf(backing);
    const length = mixLength(f, b);
    // A recording has at least one sample.
    const out = make(Math.max(f.length, b.length), Math.max(1, length), rate);
    const block = Math.round(MIX_SECONDS * rate);
    for (let from = 0; from < length; from += block) {
        if (from > 0) await rest();
        mix(f, b, voice, gain, from, Math.min(block, length - from)).forEach((data, ch) => out.copyToChannel(data, ch, from));
    }
    return out;
}
