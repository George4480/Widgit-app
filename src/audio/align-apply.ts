// The backing track moved to where the full track is. Pure: numbers in, numbers out, no page and no browser.
//
// The check (align.ts) says where the backing track sits: what the full track plays at T, the backing track plays at
// offsetSec + T × (1 + driftPpm / 1,000,000). The corrected track is the backing track read at that place for every
// T, so that it plays with the full track: moved by the offset and, where there is a drift, played very slightly
// faster or slower.
//
// - With no drift the track is moved by the nearest whole number of samples, so every sample is exactly as it was
//   (the move is right to half a sample, 11 millionths of a second at 44.1 kHz).
// - With a drift the place read falls between samples, and the value there is worked out from the 32 samples round it
//   (a sinc under a Kaiser window, the textbook way to read a recording between its samples). It is this module's own
//   arithmetic and not the browser's, so the corrected track is the same in every browser, and a change of half a
//   percent keeps the top of the recording: a browser's own speed change reads between two samples in a straight
//   line, which dulls the high notes by an amount that comes and goes as the two tracks slide past each other.
// - Before the backing track's start and after its end there is silence.
//
// Nothing here decides whether a correction should be applied: that is the check's advice and the teacher's choice.

/** Where the backing track sits against the full track: how late it starts, and how much slower it runs. */
export interface Correction {
    offsetSec: number;
    driftPpm: number;
}

/** Samples read each side of the place wanted. */
const HALF = 16;
const TAPS = 2 * HALF;
/** Places between two samples the weights are worked out for; a place between two of these takes its share of each. */
const PHASES = 512;
const KAISER_BETA = 9;

/** The modified Bessel function I0, by its series: what the Kaiser window is made of. */
function bessel0(x: number): number {
    let sum = 1, term = 1;
    for (let k = 1; k < 40; k++) {
        term *= (x / (2 * k)) * (x / (2 * k));
        sum += term;
        if (term < sum * 1e-17) break;
    }
    return sum;
}

let weights: Float64Array | null = null;

/**
 * The weights of the 32 samples round a place, for each of 513 places from one sample (0) to the next (512). Row 0 is
 * the sample itself and nothing else, so a place that is on a sample reads exactly that sample.
 */
function weightTable(): Float64Array {
    if (weights) return weights;
    const table = new Float64Array((PHASES + 1) * TAPS);
    const norm = bessel0(KAISER_BETA);
    for (let phase = 0; phase <= PHASES; phase++) {
        const frac = phase / PHASES;
        let sum = 0;
        for (let k = 0; k < TAPS; k++) {
            const x = k - (HALF - 1) - frac;   // how far tap k's sample is from the place read
            const u = x / HALF;
            const taper = Math.abs(u) >= 1 ? 0 : bessel0(KAISER_BETA * Math.sqrt(1 - u * u)) / norm;
            const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
            const w = Math.abs(x) < 1e-12 ? 1 : sinc * taper;
            table[phase * TAPS + k] = w;
            sum += w;
        }
        for (let k = 0; k < TAPS; k++) table[phase * TAPS + k] /= sum;   // a steady level comes out as it went in
    }
    weights = table;
    return table;
}

/** Whether a correction moves the track at all. */
export const moves = (c: Correction): boolean => c.offsetSec !== 0 || c.driftPpm !== 0;

const rateOf = (c: Correction): number => 1 + c.driftPpm / 1e6;

/**
 * How many samples the corrected track has: from the full track's start to where the backing track runs out. A
 * backing track that starts late loses what it played before the full track began; one that starts early gains
 * silence at its start.
 */
export function correctedLength(length: number, sampleRate: number, c: Correction): number {
    if (!moves(c)) return length;
    if (c.driftPpm === 0) return Math.max(0, length - Math.round(c.offsetSec * sampleRate));
    return Math.max(0, Math.floor((length - 1 - c.offsetSec * sampleRate) / rateOf(c)) + 1);
}

/**
 * `count` samples of the corrected track from its sample `from`, for each channel given: the backing track read where
 * the full track is. Asked for the whole of it (from 0, for `correctedLength` samples) or a few seconds at a time,
 * the samples are the same.
 */
export function correctedTrack(channels: ArrayLike<Float32Array>, sampleRate: number, c: Correction, from: number, count: number): Float32Array[] {
    const out: Float32Array[] = [];
    const n = Math.max(0, Math.floor(count));
    for (let ch = 0; ch < channels.length; ch++) {
        const x = channels[ch];
        const y = new Float32Array(n);
        if (c.driftPpm === 0) {
            // A move by whole samples: each sample as it was.
            const first = from + Math.round(c.offsetSec * sampleRate);
            const lo = Math.max(0, -first), hi = Math.min(n, x.length - first);
            if (hi > lo) y.set(x.subarray(first + lo, first + hi), lo);
        } else {
            readBetween(x, y, c.offsetSec * sampleRate, rateOf(c), from);
        }
        out.push(y);
    }
    return out;
}

/** y[i] = x read at `start + (from + i) × rate`, between its samples. */
function readBetween(x: Float32Array, y: Float32Array, start: number, rate: number, from: number): void {
    const table = weightTable();
    const len = x.length;
    for (let i = 0; i < y.length; i++) {
        const place = start + (from + i) * rate;
        if (place < 0 || place > len - 1) continue;   // before the track's start or after its end: silence
        const whole = Math.floor(place);
        const at = (place - whole) * PHASES;
        const row = Math.floor(at);
        const share = at - row;
        const a = row * TAPS, b = a + TAPS;   // row 512 is the next sample, so b is never read past the table when share is 0
        const first = whole - HALF + 1;
        let sum = 0;
        if (first >= 0 && first + TAPS <= len) {
            if (share === 0) for (let k = 0; k < TAPS; k++) sum += x[first + k] * table[a + k];
            else for (let k = 0; k < TAPS; k++) sum += x[first + k] * (table[a + k] + (table[b + k] - table[a + k]) * share);
        } else {
            for (let k = 0; k < TAPS; k++) {
                const j = first + k;
                if (j < 0 || j >= len) continue;
                sum += x[j] * (share === 0 ? table[a + k] : table[a + k] + (table[b + k] - table[a + k]) * share);
            }
        }
        y[i] = sum;
    }
}
