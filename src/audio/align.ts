// Track alignment: where a backing track sits against the full track it belongs with.
//
// A project's cue times are tapped against the Full track. The Backing video, and any blend of the two
// tracks, plays the backing track at those same times, so the two recordings have to line up. This says
// whether they do, and by how much they do not (docs/plan.md, "Alignment check: F2 extended").
//
// The answer is a line. What the full track plays at time T, the backing track plays at
//
//     offsetSec + T x (1 + driftPpm / 1,000,000)
//
// so a backing track that starts 350 ms late has offsetSec 0.35, and one that runs slow, taking 1.0003 s
// over each second of the song, has driftPpm 300.
//
// How it is found:
//  1. Both recordings are mixed to one channel at 22.05 kHz.
//  2. Each gets onset envelopes: how much louder each of some twenty bands of pitch became, 100 times a
//     second. Correlating the two tracks' envelopes over the whole song gives the rough lags, strongest
//     first. The bands are kept apart, so a chord change is told from a drum hit.
//  3. In 10 s windows every 5 s, the envelopes give that window's lag within half a second of the rough
//     one, and a 2 s excerpt of the waveform then gives it to a fraction of a sample, by phase-weighted
//     cross-correlation (GCC-PHAT). The height of that peak says how much of the excerpt the two tracks
//     share, and how far it stands over the next best says how clear it is. A window where the backing
//     track has no sound is left out: its band rests while the voice goes on, which is no mismatch.
//  4. A line is fitted to the windows that agree with one another (Theil-Sen). Its intercept is the
//     offset, its slope the drift and the windows' median distance from it the residual. A drifting track
//     smears each excerpt's peak, so the excerpts are read again at the drift just found until the drift
//     stops changing.
//  5. The rough lags nearly as strong are tried against that line, by how alike the two waveforms are
//     along each, and every other one where the backing track accounts for little of the full track
//     along it. A song whose bars are all alike matches itself a beat, a bar or a verse along, in its
//     envelopes and in its phase; only the notes themselves tell those places apart.
//  6. Where part of the full track has something else under it, or the backing recording does not reach
//     it, a second lag is looked for there. Two lags mean the backing track lacks a section, or has one
//     more; the change falls at the place that leaves the most of the full track accounted for when the
//     backing track is taken away from it.
//  7. The level is the gain that best takes the backing track out of the full track, over the windows
//     that line up. What the backing track then accounts for, where it accounts for the most, says
//     whether the two are one recording or only share their hits.
//
// Pure: samples in, numbers out. No page, no audio context, no clock and nothing left to chance, so the
// same two recordings give the same answer every time. Decoding the files, and running this off the
// page's own thread, are the caller's (src/runtime/).

/** The rate both recordings are brought to before they are compared. */
export const ANALYSIS_RATE = 22050;
/** Frames a second of the onset envelopes. */
export const ENVELOPE_RATE = 100;

// ---------------------------------------------------------------- the plan's numbers

/** Lined up: the offset, the drift and the residual are all within these, and nothing is applied. */
export const ALIGNED_OFFSET_SEC = 0.002;
export const ALIGNED_DRIFT_PPM = 20;
export const ALIGNED_RESIDUAL_SEC = 0.002;
/** Not the same recording: the windows' median peak is under this, or their residual is over this. */
export const INCOMPATIBLE_PEAK = 0.3;
export const INCOMPATIBLE_RESIDUAL_SEC = 0.02;
/** The most drift that can be corrected: half a percent. */
export const CORRECTABLE_DRIFT_PPM = 5000;
/** A window is on the line when its lag is within this of it. */
export const ON_LINE_SEC = 0.005;
/** From this confidence a correction is applied to a new project by itself; from the lower one it is suggested. */
export const CONFIDENCE_HIGH = 0.8;
export const CONFIDENCE_MEDIUM = 0.5;

const WINDOW_SEC = 10;
const WINDOW_STEP_SEC = 5;
const WINDOW_REACH_SEC = 0.5;
const EXCERPT_SEC = 2;

// ---------------------------------------------------------------- this file's own numbers

/** How far from the envelopes' lag the waveform's is looked for. */
const FINE_REACH_SEC = 0.05;
/** Less sound than this in either track is too little to compare. */
const MIN_SOUND_SEC = 3;
/** Sound in the full track with no backing under it counts from this length. */
const UNMATCHED_MIN_SEC = 2;
/** A frame this far under the track's loud frames is silence (a ten-thousandth of their power). */
const SILENCE = 1e-4;
/**
 * A bin this far under the excerpt's mean cross-power counts for less than half in the phase weighting.
 * Lower, and hiss that two copies of one recording do not share fills the quiet bins and pulls a true
 * pair's peak down; higher, and the few loudest bins decide, so two songs in one key begin to match.
 * Measured on generated pairs (test/README.md, "Track alignment").
 */
const PHAT_FLOOR = 1e-2;
/** The drift is fitted only where the windows used span at least this long. */
const MIN_DRIFT_SPAN_SEC = 5;
/** The excerpts are read again while the drift still changes by more than this. */
const DRIFT_SETTLED_PPM = 5;
const MAX_PASSES = 4;
/** The frames the changeover between two lags is found in, and what the backing track accounts for is measured in. */
const SPLIT_FRAME_SEC = 0.1;
/** Full marks where, in the best tenth of the song, the backing track accounts for three quarters of the full track. */
const ACCOUNTED_FULL = 0.75;

// ---------------------------------------------------------------- what goes in and what comes out

/** Decoded sound: one array of levels (-1 to 1) for each channel, all the same length. */
export interface Pcm {
    sampleRate: number;
    channels: ArrayLike<Float32Array>;
}

/**
 * - `aligned`: lined up within the plan's limits. Nothing is applied.
 * - `offset`: the backing track is early or late by the same amount throughout.
 * - `drift`: it also runs faster or slower, by up to half a percent.
 * - `partial`: part of the song lines up and part does not, as with a missing or an extra section. Never applied.
 * - `incompatible`: not the same recording, as far as can be told. Never applied.
 */
export type AlignmentStatus = 'aligned' | 'offset' | 'drift' | 'partial' | 'incompatible';

/**
 * Why a pair is incompatible: a track with no sound, under three seconds of sound, too little in common
 * (the median peak), lags that agree on no line (the residual), or more drift than can be corrected.
 */
export type AlignmentReason = 'silent' | 'short' | 'weak' | 'scattered' | 'speed';

/**
 * - `ok`: on the line.
 * - `elsewhere`: lined up, but at the second lag (after a missing or an extra section).
 * - `off`: a clear peak, away from the line.
 * - `weak`: no clear peak, or no backing here at all.
 * - `quiet`: nothing to compare, so it is not counted: the backing track has no sound where this would line
 *   up. Its band rests while the voice goes on, or the song itself pauses. That is no mismatch; a backing
 *   track that plays something else here is `weak` or `off`.
 */
export type WindowState = 'ok' | 'elsewhere' | 'off' | 'weak' | 'quiet';

/** One window's measurement. */
export interface AlignmentWindow {
    /** The middle of its excerpt, in the full track's time. */
    atSec: number;
    /** How much later the backing track plays what the full track plays there. */
    lagSec: number;
    /** From 0 to 1: how much of the excerpt the two tracks share at that lag. */
    peak: number;
    /** From 0 to 1: how far the peak stands over the next best. */
    clarity: number;
    state: WindowState;
}

/**
 * A stretch that does not line up. Both tracks' times are given, since each kind is a stretch of one of them:
 * - `missing`: the full track plays `fromSec` to `toSec` and the backing track has none of it; the backing
 *   track carries straight on at `backingFromSec` (which equals `backingToSec`).
 * - `extra`: the backing track plays `backingFromSec` to `backingToSec` and the full track has none of it;
 *   the full track carries straight on at `fromSec` (which equals `toSec`).
 * - `unmatched`: the full track plays `fromSec` to `toSec`, and what the backing track has there (if
 *   anything) is something else.
 */
export interface AlignmentRange {
    kind: 'missing' | 'extra' | 'unmatched';
    fromSec: number;
    toSec: number;
    backingFromSec: number;
    backingToSec: number;
}

export interface AlignmentCheck {
    status: AlignmentStatus;
    /** Set when `status` is `incompatible`. */
    reason?: AlignmentReason;
    /** Where the backing track plays what the full track plays at 0: positive when the backing track is late. */
    offsetSec: number;
    /** How much slower the backing track runs, in parts per million: positive when it takes longer. */
    driftPpm: number;
    /** The windows' median distance from the line. */
    residualSec: number;
    /** The gain that takes the backing track out of the full track, in decibels: 0 when they are level. */
    levelDb: number;
    /** From 0 to 1: `share` x how high the peaks are x how clear they are x how much the backing track accounts for. */
    confidence: number;
    /** What the confidence is made of. */
    medianPeak: number;
    /** The share of the windows that are on the line. */
    share: number;
    clarity: number;
    /**
     * From 0 to 1: how much of the full track's power the backing track accounts for, in the tenth of the song
     * where it accounts for the most. Near 1 where the full track is the backing track with something added
     * that comes and goes, as a voice does; low where the two tracks share their hits and not their notes, as
     * two songs over one drum track do. It is also what a blend of the two tracks rests on.
     */
    accounted: number;
    /** Where the two tracks do not line up, in order. Not empty when `status` is `partial`. */
    ranges: AlignmentRange[];
    windows: AlignmentWindow[];
    /** How long each track is. */
    fullSec: number;
    backingSec: number;
}

/**
 * What may be done with a result (docs/plan.md, "Classify and act"):
 * - `none`: the tracks are lined up, so there is nothing to apply.
 * - `apply`: applied to a new project by itself, with a notice and undo.
 * - `suggest`: shown, and applied only when the teacher confirms.
 * - `never`: not applied.
 * For a project that already exists nothing changes until the teacher applies it, whatever this says.
 */
export type AlignmentAdvice = 'none' | 'apply' | 'suggest' | 'never';

export function adviceFor(check: AlignmentCheck): AlignmentAdvice {
    if (check.status === 'aligned') return 'none';
    if (check.status === 'partial' || check.status === 'incompatible') return 'never';
    if (check.confidence >= CONFIDENCE_HIGH) return 'apply';
    return check.confidence >= CONFIDENCE_MEDIUM ? 'suggest' : 'never';
}

// ---------------------------------------------------------------- small helpers

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

/** The middle value of some numbers (the mean of the two middle ones); 0 for none. */
export function median(values: ArrayLike<number>): number {
    const n = values.length;
    if (!n) return 0;
    const sorted = Float64Array.from(values).sort();
    return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

/** Running totals: `out[i]` is the sum of the first `i` values. */
function runningTotals(values: ArrayLike<number>): Float64Array {
    const out = new Float64Array(values.length + 1);
    for (let i = 0; i < values.length; i++) out[i + 1] = out[i] + values[i];
    return out;
}

/** The sum of `totals`' values from `from` up to `to`, each held inside what there is. */
function totalBetween(totals: Float64Array, from: number, to: number): number {
    const last = totals.length - 1;
    const a = from < 0 ? 0 : from > last ? last : from;
    const b = to < 0 ? 0 : to > last ? last : to;
    return b > a ? totals[b] - totals[a] : 0;
}

// ---------------------------------------------------------------- the transform

/** For one length: where each number goes before the stages, and each stage's turns (turn k of a stage `size` long is at size / 2 + k). */
interface FftPlan { reversed: Uint32Array; cos: Float64Array; sin: Float64Array }
const fftPlans = new Map<number, FftPlan>();

function fftPlan(n: number): FftPlan {
    let plan = fftPlans.get(n);
    if (!plan) {
        const bits = Math.round(Math.log2(n));
        const reversed = new Uint32Array(n);
        for (let i = 0; i < n; i++) {
            let r = 0;
            for (let b = 0; b < bits; b++) r |= ((i >>> b) & 1) << (bits - 1 - b);
            reversed[i] = r >>> 0;
        }
        const cos = new Float64Array(n), sin = new Float64Array(n);
        for (let size = 2; size <= n; size <<= 1) {
            const half = size >> 1;
            for (let k = 0; k < half; k++) {
                cos[half + k] = Math.cos((2 * Math.PI * k) / size);
                sin[half + k] = Math.sin((2 * Math.PI * k) / size);
            }
        }
        plan = { reversed, cos, sin };
        fftPlans.set(n, plan);
    }
    return plan;
}

/**
 * The discrete Fourier transform of `re` + i x `im`, in place. Their length must be a power of two.
 * The inverse divides by the length, so a transform and its inverse give the numbers back.
 */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
    const n = re.length;
    if (n < 2 || (n & (n - 1)) !== 0 || im.length !== n) throw new RangeError(`fft: the length must be a power of two, the same for both parts (${n}, ${im.length})`);
    const { reversed, cos, sin } = fftPlan(n);
    for (let i = 0; i < n; i++) {
        const j = reversed[i];
        if (j > i) {
            const r = re[i]; re[i] = re[j]; re[j] = r;
            const m = im[i]; im[i] = im[j]; im[j] = m;
        }
    }
    const turn = inverse ? 1 : -1;
    if (n === 2) {
        const xr = re[1], xi = im[1];
        re[1] = re[0] - xr; im[1] = im[0] - xi; re[0] += xr; im[0] += xi;
    } else {
        // The first two stages together: their turns are 1 and a quarter, so nothing is multiplied.
        for (let i = 0; i < n; i += 4) {
            const ar = re[i] + re[i + 1], ai = im[i] + im[i + 1], br = re[i] - re[i + 1], bi = im[i] - im[i + 1];
            const cr = re[i + 2] + re[i + 3], ci = im[i + 2] + im[i + 3], dr = re[i + 2] - re[i + 3], di = im[i + 2] - im[i + 3];
            const er = -turn * di, ei = turn * dr;
            re[i] = ar + cr; im[i] = ai + ci; re[i + 2] = ar - cr; im[i + 2] = ai - ci;
            re[i + 1] = br + er; im[i + 1] = bi + ei; re[i + 3] = br - er; im[i + 3] = bi - ei;
        }
    }
    // The later stages two at a time, `size` and `2 x size`, so the numbers are passed over half as often.
    let size = 8;
    for (; size * 2 <= n; size <<= 2) {
        const half = size >> 1, both = size << 1;
        for (let block = 0; block < n; block += both) {
            for (let k = 0; k < half; k++) {
                const w1r = cos[half + k], w1i = turn * sin[half + k];
                const w2r = cos[size + k], w2i = turn * sin[size + k];
                const w3r = cos[size + half + k], w3i = turn * sin[size + half + k];
                const i0 = block + k, i1 = i0 + half, i2 = i0 + size, i3 = i2 + half;
                let yr = re[i1], yi = im[i1];
                let xr = yr * w1r - yi * w1i, xi = yr * w1i + yi * w1r;
                const a0r = re[i0] + xr, a0i = im[i0] + xi, a1r = re[i0] - xr, a1i = im[i0] - xi;
                yr = re[i3]; yi = im[i3];
                xr = yr * w1r - yi * w1i; xi = yr * w1i + yi * w1r;
                const a2r = re[i2] + xr, a2i = im[i2] + xi, a3r = re[i2] - xr, a3i = im[i2] - xi;
                xr = a2r * w2r - a2i * w2i; xi = a2r * w2i + a2i * w2r;
                re[i0] = a0r + xr; im[i0] = a0i + xi; re[i2] = a0r - xr; im[i2] = a0i - xi;
                xr = a3r * w3r - a3i * w3i; xi = a3r * w3i + a3i * w3r;
                re[i1] = a1r + xr; im[i1] = a1i + xi; re[i3] = a1r - xr; im[i3] = a1i - xi;
            }
        }
    }
    for (; size <= n; size <<= 1) {
        const half = size >> 1;
        for (let block = 0; block < n; block += size) {
            for (let k = 0; k < half; k++) {
                const wr = cos[half + k], wi = turn * sin[half + k];
                const a = block + k, b = a + half;
                const yr = re[b], yi = im[b];
                const xr = yr * wr - yi * wi, xi = yr * wi + yi * wr;
                const pr = re[a], pi = im[a];
                re[b] = pr - xr; im[b] = pi - xi; re[a] = pr + xr; im[a] = pi + xi;
            }
        }
    }
    if (inverse) {
        const k = 1 / n;
        for (let i = 0; i < n; i++) { re[i] *= k; im[i] *= k; }
    }
}

/** What a real transform of one length works in: kept, so a run of them makes no rubbish. */
interface RealWork { zr: Float64Array; zi: Float64Array }
const realWork = new Map<number, RealWork>();
function realWorkFor(n: number): RealWork {
    let work = realWork.get(n);
    if (!work) realWork.set(n, work = { zr: new Float64Array(n / 2), zi: new Float64Array(n / 2) });
    return work;
}

/**
 * The transform of `x`, numbers with no imaginary part: bins 0 to half its length, into `re` and `im`
 * (half the length + 1 each). The bins after those mirror them, so they are not written. It is made from a
 * transform half as long, of the even numbers + i x the odd ones, which is why it is worth having.
 */
export function realFft(x: Float64Array, re: Float64Array, im: Float64Array): void {
    const n = x.length, h = n >> 1;
    if (n < 4 || (n & (n - 1)) !== 0 || re.length < h + 1 || im.length < h + 1) throw new RangeError(`realFft: ${n} numbers need a power of two, and room for ${h + 1} bins`);
    const { zr, zi } = realWorkFor(n);
    for (let k = 0; k < h; k++) { zr[k] = x[2 * k]; zi[k] = x[2 * k + 1]; }
    fft(zr, zi);
    const { cos, sin } = fftPlan(n);
    for (let k = 0; k <= h; k++) {
        const here = k === h ? 0 : k, there = k === 0 || k === h ? 0 : h - k;
        const ar = zr[here], ai = zi[here], br = zr[there], bi = -zi[there];
        const er = 0.5 * (ar + br), ei = 0.5 * (ai + bi);            // the even numbers' bin
        const or = 0.5 * (ai - bi), oi = -0.5 * (ar - br);           // the odd numbers' bin
        const c = k === h ? -1 : cos[h + k], s = k === h ? 0 : sin[h + k];
        re[k] = er + or * c + oi * s;
        im[k] = ei + oi * c - or * s;
    }
}

/** The numbers whose transform has bins `re` and `im` (0 to half the length, the rest their mirror): `realFft` undone. */
export function realInverse(re: Float64Array, im: Float64Array, x: Float64Array): void {
    const n = x.length, h = n >> 1;
    if (n < 4 || (n & (n - 1)) !== 0 || re.length < h + 1 || im.length < h + 1) throw new RangeError(`realInverse: ${n} numbers need a power of two, and ${h + 1} bins`);
    const { zr, zi } = realWorkFor(n);
    const { cos, sin } = fftPlan(n);
    for (let k = 0; k < h; k++) {
        const ar = re[k], ai = im[k], br = re[h - k], bi = -im[h - k];
        const er = 0.5 * (ar + br), ei = 0.5 * (ai + bi);
        const dr = 0.5 * (ar - br), di = 0.5 * (ai - bi);
        const or = dr * cos[h + k] - di * sin[h + k], oi = dr * sin[h + k] + di * cos[h + k];
        zr[k] = er - oi; zi[k] = ei + or;
    }
    fft(zr, zi, true);
    for (let k = 0; k < h; k++) { x[2 * k] = zr[k]; x[2 * k + 1] = zi[k]; }
}

const powerOfTwoFrom = (n: number): number => { let p = 2; while (p < n) p *= 2; return p; };

// ---------------------------------------------------------------- one channel at one rate

/** The channels added up and divided by their number. A level that is not a number counts as silence. */
export function downmix(channels: ArrayLike<ArrayLike<number>>): Float32Array {
    const count = channels.length;
    const length = count ? channels[0].length : 0;
    const out = new Float32Array(length);
    for (let c = 0; c < count; c++) {
        const channel = channels[c];
        const n = Math.min(length, channel.length);
        for (let i = 0; i < n; i++) out[i] += channel[i];
    }
    const share = count > 1 ? 1 / count : 1;
    for (let i = 0; i < length; i++) {
        const v = out[i] * share;
        out[i] = v - v === 0 ? v : 0;
    }
    return out;
}

const RESAMPLE_CROSSINGS = 6;
const RESAMPLE_PHASES = 512;
const KAISER_BETA = 7;

function besselI0(x: number): number {
    let sum = 1, term = 1;
    for (let k = 1; k < 40; k++) {
        term *= (x / (2 * k)) * (x / (2 * k));
        sum += term;
        if (term < 1e-14 * sum) break;
    }
    return sum;
}

/**
 * `x` at another rate: a windowed-sinc low-pass under the lower rate's half, read at each new sample's own
 * place. Sample `i` of the result is the sound at `i / toRate` seconds exactly, so two recordings brought
 * to one rate keep their timing: neither comes out early, late, fast or slow.
 */
export function resample(x: Float32Array, fromRate: number, toRate: number): Float32Array {
    if (!(fromRate > 0) || !(toRate > 0)) throw new RangeError(`resample: a rate must be more than 0 (${fromRate}, ${toRate})`);
    if (fromRate === toRate) return x;
    const step = fromRate / toRate;                                  // old samples to each new one
    const cutoff = 0.45 * Math.min(1, toRate / fromRate);            // cycles to an old sample
    const half = Math.ceil(RESAMPLE_CROSSINGS / (2 * cutoff));
    const taps = 2 * half;
    // One row of weights for each fraction of a sample the new one can fall at.
    const table = new Float32Array((RESAMPLE_PHASES + 1) * taps);
    const top = besselI0(KAISER_BETA);
    for (let p = 0; p <= RESAMPLE_PHASES; p++) {
        let sum = 0;
        for (let k = 0; k < taps; k++) {
            const away = k - half + 1 - p / RESAMPLE_PHASES;          // from the new sample's place, in old samples
            const u = away / half;
            const shape = Math.abs(u) >= 1 ? 0 : besselI0(KAISER_BETA * Math.sqrt(1 - u * u)) / top;
            const turn = 2 * Math.PI * cutoff * away;
            const h = (turn === 0 ? 1 : Math.sin(turn) / turn) * shape;
            table[p * taps + k] = h;
            sum += h;
        }
        for (let k = 0; k < taps; k++) table[p * taps + k] /= sum;
    }
    const length = Math.floor((x.length * toRate) / fromRate);
    const out = new Float32Array(length);
    const n = x.length | 0;
    if (Number.isInteger(step)) {
        // Every new sample falls on an old one, so one row serves, and it is the same either side of that sample.
        const jump = step | 0, centre = table[half - 1];
        for (let i = 0; i < length; i++) {
            const c = (i * jump) | 0;
            let acc = 0;
            if (c - half + 1 >= 0 && c + half < n) {
                acc = x[c] * centre;
                for (let k = 1; k < half; k = (k + 1) | 0) acc += (x[(c - k) | 0] + x[(c + k) | 0]) * table[(half - 1 + k) | 0];
            } else {
                for (let k = 0; k < taps; k++) {
                    const j = c - half + 1 + k;
                    if (j >= 0 && j < n) acc += x[j] * table[k];
                }
            }
            out[i] = acc;
        }
        return out;
    }
    for (let i = 0; i < length; i++) {
        const place = i * step;
        const whole = Math.floor(place) | 0;
        const row = (Math.round((place - whole) * RESAMPLE_PHASES) * taps) | 0;
        const first = (whole - half + 1) | 0;
        let acc = 0;
        if (first >= 0 && first + taps <= n) {
            for (let k = 0; k < taps; k = (k + 1) | 0) acc += x[(first + k) | 0] * table[(row + k) | 0];
        } else {
            for (let k = 0; k < taps; k++) {
                const j = first + k;
                if (j >= 0 && j < n) acc += x[j] * table[row + k];
            }
        }
        out[i] = acc;
    }
    return out;
}

/** A recording as it is analysed: one channel at 22.05 kHz. */
export function toAnalysis(pcm: Pcm): Float32Array {
    return resample(downmix(pcm.channels), pcm.sampleRate, ANALYSIS_RATE);
}

// ---------------------------------------------------------------- onset envelopes

/** What one recording's envelopes hold, 100 frames a second. */
export interface Envelope {
    frames: number;
    /** For each band of pitch: how much louder it became in each frame, with the band's mean taken off. */
    bands: Float32Array[];
    /** Every band's rise added up, for each frame: never under 0. */
    onset: Float32Array;
    /** The power in each frame. */
    level: Float32Array;
}

const ENVELOPE_SIZE = 512;
/** Third-octave bands, in hertz. A band too narrow to hold one bin of the transform is left out. */
const BAND_EDGES = [80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000];
/** The first bin of each band; a band ends where the next begins, and the last number ends the last band. */
const BAND_STARTS: Int32Array = (() => {
    const hz = ANALYSIS_RATE / ENVELOPE_SIZE;
    const starts = BAND_EDGES.map((edge) => Math.ceil(edge / hz));
    return Int32Array.from(starts.filter((start, b) => b === starts.length - 1 || starts[b + 1] > start));
})();
const BANDS = BAND_STARTS.length - 1;
const ENVELOPE_HANN = Float64Array.from({ length: ENVELOPE_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / ENVELOPE_SIZE));

/**
 * The onset envelopes of a recording at 22.05 kHz. Frame `k` is centred on `k / 100` seconds. A band's
 * loudness is on a logarithmic scale with a floor a thousandth of the recording's mean band power, so a
 * quiet band's hiss adds nothing; its rise from one frame to the next is the onset.
 */
export function onsetEnvelope(x: Float32Array): Envelope {
    const hop = ANALYSIS_RATE / ENVELOPE_RATE;
    const frames = x.length ? Math.floor(x.length / hop) + 1 : 0;
    const bands = Array.from({ length: BANDS }, () => new Float32Array(frames));
    const onset = new Float32Array(frames), level = new Float32Array(frames);
    const cut = new Float64Array(ENVELOPE_SIZE), re = new Float64Array(ENVELOPE_SIZE / 2 + 1), im = new Float64Array(ENVELOPE_SIZE / 2 + 1);
    let all = 0;
    for (let k = 0; k < frames; k++) {
        const start = Math.round(k * hop) - ENVELOPE_SIZE / 2;
        if (start >= 0 && start + ENVELOPE_SIZE <= x.length) {
            for (let i = 0; i < ENVELOPE_SIZE; i++) cut[i] = x[start + i] * ENVELOPE_HANN[i];
        } else {
            for (let i = 0; i < ENVELOPE_SIZE; i++) {
                const j = start + i;
                cut[i] = j >= 0 && j < x.length ? x[j] * ENVELOPE_HANN[i] : 0;
            }
        }
        realFft(cut, re, im);
        let total = 0;
        for (let b = 0; b < BANDS; b++) {
            let power = 0;
            const end = BAND_STARTS[b + 1];
            for (let bin = BAND_STARTS[b]; bin < end; bin++) power += re[bin] * re[bin] + im[bin] * im[bin];
            bands[b][k] = power;
            total += power;
        }
        level[k] = total;
        all += total;
    }
    const floor = frames ? (all / frames / BANDS) * 1e-3 : 0;
    for (const band of bands) {
        let before = 0, sum = 0;
        for (let k = 0; k < frames; k++) {
            const loudness = floor > 0 ? Math.log1p(band[k] / floor) : 0;
            const rise = loudness > before ? loudness - before : 0;
            before = loudness;
            band[k] = rise;
            onset[k] += rise;
            sum += rise;
        }
        const mean = frames ? sum / frames : 0;
        for (let k = 0; k < frames; k++) band[k] -= mean;
    }
    return { frames, bands, onset, level };
}

/** Where a recording has sound: its first frame over the silence floor, one past its last, and that floor. */
function soundOf(envelope: Envelope): { from: number; to: number; floor: number } | null {
    if (!envelope.frames) return null;
    const sorted = Float32Array.from(envelope.level).sort();
    const floor = sorted[Math.floor(0.95 * (sorted.length - 1))] * SILENCE;
    if (!(floor > 0)) return null;
    let from = 0, to = envelope.frames;
    while (from < to && envelope.level[from] < floor) from++;
    while (to > from && envelope.level[to - 1] < floor) to--;
    return to > from ? { from, to, floor } : null;
}

/** A lag the two tracks' envelopes agree at: in seconds, with how strongly they do. */
export interface RoughLag { lagSec: number; height: number }

/** Two rough lags nearer than this are one place: a drifting track smears its peak into several side by side. */
const LOBE_SEC = 0.25;

/**
 * The lags at which the backing track's envelopes best match the full track's, strongest first: the peaks
 * of their cross-correlation over the whole of both, every band added up, each at least a quarter of a
 * second from every stronger one. `only` keeps just those frames of the full track (from, to). The
 * correlation is not divided by the overlap: of two lags that fit equally well, the one that fits more of
 * the song is the higher.
 */
export function roughLags(full: Envelope, backing: Envelope, only?: readonly (readonly [number, number])[], keep = 12): RoughLag[] {
    if (!full.frames || !backing.frames) return [];
    const size = powerOfTwoFrom(Math.max(4, full.frames + backing.frames));
    const a = new Float64Array(size), c = new Float64Array(size), sum = new Float64Array(size);
    const half = size / 2 + 1;
    const ar = new Float64Array(half), ai = new Float64Array(half), br = new Float64Array(half), bi = new Float64Array(half);
    const cr = new Float64Array(half), ci = new Float64Array(half);
    for (let b = 0; b < full.bands.length; b++) {
        a.fill(0); c.fill(0);
        if (only) for (const [from, to] of only) for (let k = Math.max(0, from); k < Math.min(full.frames, to); k++) a[k] = full.bands[b][k];
        else a.set(full.bands[b]);
        c.set(backing.bands[b]);
        realFft(a, ar, ai); realFft(c, br, bi);
        for (let k = 0; k < half; k++) {
            cr[k] += ar[k] * br[k] + ai[k] * bi[k];
            ci[k] += ar[k] * bi[k] - ai[k] * br[k];
        }
    }
    realInverse(cr, ci, sum);
    // Lag m pairs the full track's frame n with the backing track's frame n + m.
    const least = Math.min(ENVELOPE_RATE * MIN_SOUND_SEC, full.frames, backing.frames);
    const lowest = -(full.frames - least), highest = backing.frames - least;
    const at = (m: number): number => sum[m < 0 ? m + size : m];
    const peaks: RoughLag[] = [];
    for (let m = lowest; m <= highest; m++) {
        const here = at(m);
        if (!(here > 0)) continue;
        const before = m > lowest ? at(m - 1) : -Infinity, after = m < highest ? at(m + 1) : -Infinity;
        if (here <= before || here < after) continue;
        const bend = before - 2 * here + after;
        const part = Number.isFinite(bend) && bend < 0 ? (0.5 * (before - after)) / bend : 0;
        peaks.push({ lagSec: (m + part) / ENVELOPE_RATE, height: here });
    }
    const apart: RoughLag[] = [];
    for (const peak of peaks.sort((p, q) => q.height - p.height)) {
        if (apart.length >= keep) break;
        if (!apart.some((kept) => Math.abs(kept.lagSec - peak.lagSec) < LOBE_SEC)) apart.push(peak);
    }
    return apart;
}

/** How much less a lag at the edge of a window's reach counts than one at its centre. */
const EDGE_DISCOUNT = 0.3;

/**
 * One window's lag from the envelopes: where, within `reach` frames of `centre`, the backing track's
 * envelopes best match the full track's frames `from` to `to`. In frames, with a fraction; null where
 * nothing matches. A match counts for a little less the further it is from the centre (by 30% at the
 * edge), so of two places that match about as well, the nearer is taken: in a song whose beats are all
 * alike, the envelopes match one beat along nearly as well as they match in place.
 */
function envelopeLag(full: Envelope, backing: Envelope, from: number, to: number, centre: number, reach: number): number | null {
    const scores = new Float64Array(2 * reach + 1);
    for (let b = 0; b < full.bands.length; b++) {
        const a = full.bands[b], c = backing.bands[b];
        for (let m = -reach; m <= reach; m++) {
            const shift = centre + m;
            const first = Math.max(from, -shift), last = Math.min(to, backing.frames - shift);
            let sum = 0;
            for (let k = first; k < last; k++) sum += a[k] * c[k + shift];
            scores[m + reach] += sum;
        }
    }
    const counted = (i: number): number => scores[i] * (1 - (EDGE_DISCOUNT * Math.abs(i - reach)) / reach);
    let best = 0;
    for (let i = 1; i < scores.length; i++) if (counted(i) > counted(best)) best = i;
    if (!(scores[best] > 0)) return null;
    let part = 0;
    if (best > 0 && best < scores.length - 1) {
        const bend = scores[best - 1] - 2 * scores[best] + scores[best + 1];
        if (bend < 0) part = (0.5 * (scores[best - 1] - scores[best + 1])) / bend;
    }
    return centre + best - reach + Math.max(-0.5, Math.min(0.5, part));
}

// ---------------------------------------------------------------- one excerpt, to a fraction of a sample

const EXCERPT = EXCERPT_SEC * ANALYSIS_RATE;
const FINE_SIZE = powerOfTwoFrom(EXCERPT + 1);
const FINE_REACH = Math.round(FINE_REACH_SEC * ANALYSIS_RATE);
const FINE_MARGIN = FINE_REACH + 2;
/** The bins the phase weighting reads: 60 Hz to 10 kHz, clear of rumble and of the resampler's own edge. */
const FINE_FIRST_BIN = Math.ceil((60 * FINE_SIZE) / ANALYSIS_RATE);
const FINE_LAST_BIN = Math.floor((10000 * FINE_SIZE) / ANALYSIS_RATE);
/** A peak's own samples: the next best is looked for further from it than this. */
const PEAK_WIDTH = 4;

interface FineWork {
    x: Float64Array; y: Float64Array; out: Float64Array;                                 // FINE_SIZE each
    xr: Float64Array; xi: Float64Array; yr: Float64Array; yi: Float64Array;              // bins
    backing: Float64Array; hann: Float64Array;
}
let fineWork: FineWork | null = null;
function fineBuffers(): FineWork {
    const bins = FINE_SIZE / 2 + 1;
    fineWork ??= {
        x: new Float64Array(FINE_SIZE), y: new Float64Array(FINE_SIZE), out: new Float64Array(FINE_SIZE),
        xr: new Float64Array(bins), xi: new Float64Array(bins), yr: new Float64Array(bins), yi: new Float64Array(bins),
        backing: new Float64Array(EXCERPT + 2 * FINE_MARGIN),
        hann: Float64Array.from({ length: EXCERPT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / EXCERPT)),
    };
    return fineWork;
}

/** `y` at a place between its samples: a cubic through the four samples round it (a straight line at the ends). */
function between(y: Float32Array, place: number): number {
    const i = Math.floor(place), f = place - i;
    if (i < 1 || i + 2 >= y.length) {
        const a = i >= 0 && i < y.length ? y[i] : 0, b = i + 1 >= 0 && i + 1 < y.length ? y[i + 1] : 0;
        return a + (b - a) * f;
    }
    const p0 = y[i - 1], p1 = y[i], p2 = y[i + 1], p3 = y[i + 2];
    return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}

/** What one excerpt gives. */
export interface FineLag {
    /** How many samples later than asked the backing excerpt matches, with a fraction. */
    lag: number;
    peak: number;
    clarity: number;
    /** Over the excerpt, at that lag: the full track with itself, with the backing track, and the backing track with itself. */
    fullPower: number;
    shared: number;
    backingPower: number;
}

/**
 * Where a 2 s excerpt of the backing track best matches one of the full track, by phase-weighted
 * cross-correlation. The full excerpt starts at sample `fullStart`; the backing excerpt starts at sample
 * `backingStart` and is read `rate` samples for each one of the full track's, so a track known to drift is
 * read at its own speed. Each bin of the cross-spectrum counts by its phase alone, so one loud note cannot
 * outvote the rest; a bin far under the excerpt's mean counts for little (PHAT_FLOOR).
 */
export function fineLag(full: Float32Array, fullStart: number, backing: Float32Array, backingStart: number, rate = 1): FineLag {
    const { x, y, out, xr, xi, yr, yi, backing: excerpt, hann } = fineBuffers();
    if (rate === 1 && Number.isInteger(backingStart)) {
        for (let m = 0; m < excerpt.length; m++) {
            const j = backingStart + m - FINE_MARGIN;
            excerpt[m] = j >= 0 && j < backing.length ? backing[j] : 0;
        }
    } else {
        for (let m = 0; m < excerpt.length; m++) excerpt[m] = between(backing, backingStart + (m - FINE_MARGIN) * rate);
    }
    let fullPower = 0;
    for (let n = 0; n < EXCERPT; n++) {
        const j = fullStart + n;
        const v = j >= 0 && j < full.length ? full[j] : 0;
        fullPower += v * v;
        x[n] = v * hann[n];
        y[n] = excerpt[n + FINE_MARGIN] * hann[n];
    }
    x.fill(0, EXCERPT); y.fill(0, EXCERPT);
    const nothing: FineLag = { lag: 0, peak: 0, clarity: 0, fullPower, shared: 0, backingPower: 0 };
    realFft(x, xr, xi); realFft(y, yr, yi);
    // The cross-spectrum, conj(X) x Y: a backing excerpt d samples late turns it by -d a bin, and the inverse peaks at +d.
    let mean = 0;
    for (let k = FINE_FIRST_BIN; k <= FINE_LAST_BIN; k++) {
        const gr = xr[k] * yr[k] + xi[k] * yi[k], gi = xr[k] * yi[k] - xi[k] * yr[k];
        const size = Math.sqrt(gr * gr + gi * gi);
        xr[k] = gr; xi[k] = gi; yr[k] = size;
        mean += size;
    }
    mean /= FINE_LAST_BIN - FINE_FIRST_BIN + 1;
    if (!(mean > 0)) return nothing;
    const floor = PHAT_FLOOR * mean;
    let weight = 0;
    for (let k = FINE_FIRST_BIN; k <= FINE_LAST_BIN; k++) {
        const w = 1 / (yr[k] + floor);
        weight += yr[k] * w;
        xr[k] *= w; xi[k] *= w;
    }
    xr.fill(0, 0, FINE_FIRST_BIN); xi.fill(0, 0, FINE_FIRST_BIN);
    xr.fill(0, FINE_LAST_BIN + 1); xi.fill(0, FINE_LAST_BIN + 1);
    realInverse(xr, xi, out);
    const scale = FINE_SIZE / (2 * weight);                            // every counted bin in step gives exactly 1
    const at = (d: number): number => out[d < 0 ? d + FINE_SIZE : d] * scale;
    let best = -FINE_REACH;
    for (let d = -FINE_REACH + 1; d <= FINE_REACH; d++) if (at(d) > at(best)) best = d;
    const here = at(best);
    if (!(here > 0)) return nothing;
    let part = 0, height = here;
    if (best > -FINE_REACH && best < FINE_REACH) {
        const before = at(best - 1), after = at(best + 1);
        const bend = before - 2 * here + after;
        if (bend < 0) {
            part = (0.5 * (before - after)) / bend;
            height = here - 0.25 * (before - after) * part;
        }
    }
    let next = 0;
    for (let d = -FINE_REACH; d <= FINE_REACH; d++) if (Math.abs(d - best) > PEAK_WIDTH && at(d) > next) next = at(d);
    // The same excerpts, unweighted, at the whole lags either side: what the tracks share there, for the level.
    let c0 = 0, cBefore = 0, cAfter = 0, backingPower = 0;
    for (let n = 0; n < EXCERPT; n++) {
        const j = fullStart + n;
        const v = j >= 0 && j < full.length ? full[j] : 0;
        const m = n + best + FINE_MARGIN;
        const y0 = excerpt[m];
        c0 += v * y0; cBefore += v * excerpt[m - 1]; cAfter += v * excerpt[m + 1];
        backingPower += y0 * y0;
    }
    const shared = c0 + 0.5 * (cAfter - cBefore) * part + 0.5 * (cAfter - 2 * c0 + cBefore) * part * part;
    return { lag: best + part, peak: clamp01(height), clarity: clamp01(1 - next / here), fullPower, shared, backingPower };
}

// ---------------------------------------------------------------- a line through the windows

/** A line through lags: the lag at 0, how fast it grows, and the points' median distance from it. */
export interface LagLine { offset: number; slope: number; residual: number }

/**
 * The Theil-Sen line through points (time, lag): its slope is the median of the slopes between every two
 * points at least a second apart, its offset the median of what is left, so up to a quarter of the points
 * can be anywhere without moving it. `slope` set gives the line that slope and fits only its offset. The
 * slope is 0 where the points span less than five seconds, too short to tell a drift from noise.
 */
export function fitLine(points: readonly { t: number; lag: number }[], slope?: number): LagLine {
    if (!points.length) return { offset: 0, slope: slope ?? 0, residual: 0 };
    let s = slope ?? 0;
    if (slope === undefined) {
        let first = Infinity, last = -Infinity;
        for (const p of points) { if (p.t < first) first = p.t; if (p.t > last) last = p.t; }
        if (last - first >= MIN_DRIFT_SPAN_SEC) {
            const slopes: number[] = [];
            for (let i = 0; i < points.length; i++) {
                for (let j = i + 1; j < points.length; j++) {
                    const dt = points[j].t - points[i].t;
                    if (Math.abs(dt) >= 1) slopes.push((points[j].lag - points[i].lag) / dt);
                }
            }
            s = median(slopes);
        }
    }
    const offset = median(points.map((p) => p.lag - s * p.t));
    return { offset, slope: s, residual: median(points.map((p) => Math.abs(p.lag - offset - s * p.t))) };
}

/** The steepest line looked for: a fifth over the most drift that can be corrected. */
const STEEPEST = (CORRECTABLE_DRIFT_PPM * 1.2) / 1e6;

/**
 * The points that agree on one line: those within `within` of the line that the most points lie close to.
 * A line is tried through every two points at least five seconds apart, and level through each point (at
 * `slope` where that is set); a point counts for more the closer it lies, so a line that fits tightly beats
 * a looser one through as many points. `weight` makes a point count by that much as well: a window's peak,
 * since two chance matches with low peaks lie on some line exactly, and would otherwise outvote two real
 * ones a millisecond apart. Unlike a median, this holds when the points lie on two lines (a song with a
 * section missing) or when most of them are wild.
 */
export function agreeing<P extends { t: number; lag: number }>(points: readonly P[], within: number, slope?: number, weight?: (p: P) => number): P[] {
    if (points.length < 2) return [...points];
    let offset = 0, steep = slope ?? 0, most = -1;
    const consider = (o: number, s: number): void => {
        let worth = 0;
        for (const p of points) {
            const away = Math.abs(p.lag - o - s * p.t);
            if (away < within) worth += (weight ? weight(p) : 1) * (1 - away / within);
        }
        if (worth > most + 1e-9) { most = worth; offset = o; steep = s; }
    };
    for (let i = 0; i < points.length; i++) {
        consider(points[i].lag - (slope ?? 0) * points[i].t, slope ?? 0);
        if (slope !== undefined) continue;
        for (let j = i + 1; j < points.length; j++) {
            const dt = points[j].t - points[i].t;
            if (Math.abs(dt) < MIN_DRIFT_SPAN_SEC) continue;
            const s = (points[j].lag - points[i].lag) / dt;
            if (Math.abs(s) <= STEEPEST) consider(points[i].lag - s * points[i].t, s);
        }
    }
    return points.filter((p) => Math.abs(p.lag - offset - steep * p.t) <= within);
}

// ---------------------------------------------------------------- the windows

/** Everything the windows read: both recordings, their envelopes, and where each has sound. */
interface Tracks {
    full: Float32Array; backing: Float32Array;
    fullEnv: Envelope; backingEnv: Envelope;
    fullOnsets: Float64Array; backingOnsets: Float64Array;       // running totals
    backingLevels: Float64Array;                                 // running totals
    fullSound: { from: number; to: number; floor: number };
    backingSound: { from: number; to: number; floor: number };
}

/** One window as it is measured. */
interface Probe {
    start: number;                  // its excerpt's first sample in the full track
    coarse: number;                 // the lag its envelopes give, in seconds
    quiet: boolean;                 // nothing to hear in the backing track where it would line up
    t: number; lag: number; peak: number; clarity: number;
    fullPower: number; shared: number; backingPower: number;
}

/** The 10 s windows, every 5 s, over frames `from` to `to`; the last one ends with them. */
function windowsOver(from: number, to: number): [number, number][] {
    const length = WINDOW_SEC * ENVELOPE_RATE, step = WINDOW_STEP_SEC * ENVELOPE_RATE;
    if (to - from <= length) return [[from, to]];
    const out: [number, number][] = [];
    for (let s = from; s + length <= to; s += step) out.push([s, s + length]);
    if (to - out[out.length - 1][1] > step / 2) out.push([to - length, to]);
    return out;
}

/**
 * The 2 s of a window to compare, as its first frame. It comes from the window's middle half, which no
 * other window shares, so two windows never compare the same two seconds: the middle of that, unless two
 * seconds elsewhere in it have clearly more onsets in both tracks (a tenth more), since a stretch with
 * nothing starting in it gives no sharp peak.
 */
function pickExcerpt(t: Tracks, from: number, to: number, lagFrames: number): number {
    const length = Math.min(EXCERPT_SEC * ENVELOPE_RATE, to - from);
    const edge = to - from >= 2 * length ? (to - from) >> 2 : 0;
    const first = from + edge, last = to - edge - length;
    const score = (s: number): number => Math.min(totalBetween(t.fullOnsets, s, s + length), totalBetween(t.backingOnsets, s + lagFrames, s + lagFrames + length));
    let best = first + ((last - first) >> 1);
    let most = score(best);
    for (let s = first; s <= last; s += ENVELOPE_RATE / 2) {
        const here = score(s);
        if (here > most * 1.1) { best = s; most = here; }
    }
    return best;
}

/** A window laid out: its lag by the envelopes within `reach` frames of `centre`, and its excerpt. Not yet read. */
function probeFor(t: Tracks, from: number, to: number, centre: number, reach: number): Probe {
    const lagFrames = envelopeLag(t.fullEnv, t.backingEnv, from, to, centre, reach) ?? centre;
    const first = pickExcerpt(t, from, to, Math.round(lagFrames));
    const frames = EXCERPT_SEC * ENVELOPE_RATE;
    const start = Math.round((first * ANALYSIS_RATE) / ENVELOPE_RATE);
    const there = first + Math.round(lagFrames);
    return {
        start, coarse: lagFrames / ENVELOPE_RATE,
        quiet: totalBetween(t.backingLevels, there, there + frames) < t.backingSound.floor * frames,
        t: (start + EXCERPT / 2) / ANALYSIS_RATE, lag: lagFrames / ENVELOPE_RATE, peak: 0, clarity: 0, fullPower: 0, shared: 0, backingPower: 0,
    };
}

/** Reads a window's excerpt against the backing track from sample `place` of it, at `rate` samples to the full track's one. */
function read(t: Tracks, p: Probe, place: number, rate: number): void {
    const backingStart = rate === 1 ? Math.round(place) : place;
    const fine = fineLag(t.full, p.start, t.backing, backingStart, rate);
    // The lag at the excerpt's middle: the backing track is read at `rate`, so by half an excerpt it has moved on that much more.
    p.lag = (backingStart - p.start + fine.lag * rate + (EXCERPT / 2) * (rate - 1)) / ANALYSIS_RATE;
    p.peak = fine.peak; p.clarity = fine.clarity;
    p.fullPower = fine.fullPower; p.shared = fine.shared; p.backingPower = fine.backingPower;
}

/** What the windows give along one line. */
interface Measured { probes: Probe[]; line: LagLine }

/**
 * Measures the windows `spans` along a starting line. Unless `held`, the drift is fitted as well as the
 * offset, and the excerpts are read again at it until it settles, so a drifting track's peaks come out as
 * sharp as a steady one's; from the second reading on, each excerpt is looked for where the line says it
 * is, so a window further than half a second from the rough lag (a long song that drifts) is still found.
 * With `held` the line keeps the starting drift, only its offset is fitted, and the excerpts are read once.
 */
function measure(t: Tracks, spans: readonly (readonly [number, number])[], start: { offset: number; slope: number }, held = false): Measured {
    const reach = WINDOW_REACH_SEC * ENVELOPE_RATE;
    const slope = held ? start.slope : undefined;
    const probes: Probe[] = [];
    for (const [from, to] of spans) {
        const mid = (from + to) / 2 / ENVELOPE_RATE;
        const p = probeFor(t, from, to, Math.round((start.offset + start.slope * mid) * ENVELOPE_RATE), reach);
        if (!probes.some((q) => q.start === p.start)) probes.push(p);
    }
    const heard = probes.filter((p) => !p.quiet);
    // A quiet window is not read, but what the full track has there still counts when two lines are compared.
    for (const p of probes) if (p.quiet) p.fullPower = powerOf(t.full, p.start);
    let reading = start.slope;
    let line: LagLine = { offset: start.offset, slope: reading, residual: 0 };
    for (let pass = 0; pass < MAX_PASSES; pass++) {
        const rate = 1 + Math.max(-STEEPEST, Math.min(STEEPEST, reading));
        // Where the backing track plays an excerpt's first sample: by the envelopes at first, by the line after.
        for (const p of heard) read(t, p, pass === 0 ? p.start + p.coarse * ANALYSIS_RATE : p.start * (1 + line.slope) + line.offset * ANALYSIS_RATE, rate);
        const members = agreeing(heard.filter((p) => p.peak >= HEARD_PEAK), ON_LINE_SEC, slope, (p) => p.peak);
        line = members.length ? fitLine(members, slope) : { offset: start.offset, slope: start.slope, residual: 0 };
        if (held || Math.abs(line.slope - reading) * 1e6 <= DRIFT_SETTLED_PPM) break;
        reading = line.slope;
    }
    return { probes, line };
}

/**
 * A window with a peak under this says nothing about where the line is. Without it, a chance lag that falls
 * within reach of the line joins the fit and tilts it, however little its peak counted in choosing the line.
 */
const HEARD_PEAK = 0.1;

const onLine = (p: Probe, line: LagLine): boolean => p.peak >= INCOMPATIBLE_PEAK && Math.abs(p.lag - line.offset - line.slope * p.t) <= ON_LINE_SEC;

/** The power of the excerpt of `x` that starts at sample `start`. */
function powerOf(x: Float32Array, start: number): number {
    let sum = 0;
    for (let n = Math.max(0, start); n < Math.min(x.length, start + EXCERPT); n++) sum += x[n] * x[n];
    return sum;
}

/**
 * How alike the two tracks' waveforms are along a line, from -1 to 1: what they share over the windows on
 * the line, against the power of both over every window. The phase weighting hears that two tracks' hits
 * coincide; this hears whether the notes under them are the same notes. A window the line puts no backing
 * under counts against it: of two lines that fit equally well, the one that puts the backing track under
 * more of the song is the more alike.
 */
function likeness(m: Measured): number {
    let shared = 0, fullPower = 0, backingPower = 0;
    for (const p of m.probes) {
        fullPower += p.fullPower; backingPower += p.backingPower;
        if (onLine(p, m.line)) shared += p.shared;
    }
    return fullPower > 0 && backingPower > 0 ? shared / Math.sqrt(fullPower * backingPower) : 0;
}

/**
 * Tries other lines against the one the windows gave, and returns whichever the waveforms bear out. Each is
 * read over three windows spread through the song, at the drift already found, and takes the place of the
 * first only where the two tracks are clearly more alike along it (their likeness a tenth higher, and by
 * 0.05 at least) and still more alike once every window is measured.
 *
 * It is needed because the envelopes of a song whose bars are all alike match a beat, a bar or a verse
 * along nearly as well as they match in place, and the phase weighting cannot tell those apart either.
 */
function borneOut(t: Tracks, spans: readonly (readonly [number, number])[], main: Measured, others: readonly { offset: number; slope: number }[]): Measured {
    if (!others.length) return main;
    const count = Math.min(3, spans.length);
    const some = Array.from({ length: count }, (_, i) => spans[Math.floor(((i + 0.5) * spans.length) / count)]);
    const now = likeness(measure(t, some, main.line, true));
    let most = Math.max(now * 1.1, now + 0.05), best: { offset: number; slope: number } | null = null;
    for (const other of others) {
        const tried = measure(t, some, other, true);
        const here = likeness(tried);
        if (here > most) { most = here; best = tried.line; }
    }
    if (!best) return main;
    const again = measure(t, spans, best);
    return likeness(again) > likeness(main) ? again : main;
}

// ---------------------------------------------------------------- two lags: a missing or an extra section

/**
 * How much of the full track each tenth of a second is accounted for by the backing track along a line: the
 * full track's power less what is left once the backing track, at the gain given, is taken away from it.
 * It is the backing track's own power where the two match, about nothing where the backing track has no
 * sound, and under nothing where it plays something else. Returned as running totals.
 */
function accountedFor(t: Tracks, gain: number, line: LagLine): Float64Array {
    const size = Math.round(SPLIT_FRAME_SEC * ANALYSIS_RATE);
    const frames = Math.ceil(t.full.length / size);
    const totals = new Float64Array(frames + 1);
    const shift = line.offset * ANALYSIS_RATE, last = t.backing.length - 1;
    for (let f = 0; f < frames; f++) {
        let sum = 0;
        const end = Math.min(t.full.length, (f + 1) * size);
        for (let n = f * size; n < end; n++) {
            const place = n * (1 + line.slope) + shift;
            const i = Math.floor(place);
            if (i < 0 || i >= last) continue;
            const b = gain * (t.backing[i] + (t.backing[i + 1] - t.backing[i]) * (place - i));
            sum += b * (2 * t.full[n] - b);
        }
        totals[f + 1] = totals[f] + sum;
    }
    return totals;
}

/**
 * How much of the full track the backing track accounts for along a line, in the tenth of the song where it
 * accounts for the most: of the tenths of a second in which the full track has sound, the share nine in ten
 * fall under. A voice stops between words, and there the full track is the backing track and nothing else,
 * so a true pair reaches nearly 1 however loud the voice. Two songs over one drum track never do.
 */
function mostAccounted(t: Tracks, gain: number, line: LagLine): number {
    const size = Math.round(SPLIT_FRAME_SEC * ANALYSIS_RATE);
    const frames = Math.floor(t.full.length / size);
    if (!frames) return 0;
    const totals = accountedFor(t, gain, line);
    const power = new Float64Array(frames);
    for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let n = f * size; n < (f + 1) * size; n++) sum += t.full[n] * t.full[n];
        power[f] = sum;
    }
    const floor = Float64Array.from(power).sort()[Math.floor(0.95 * (frames - 1))] * SILENCE;
    const shares: number[] = [];
    for (let f = 0; f < frames; f++) if (power[f] > floor) shares.push(clamp01((totals[f + 1] - totals[f]) / power[f]));
    if (!shares.length) return 0;
    shares.sort((a, b) => a - b);
    return shares[Math.floor(0.9 * (shares.length - 1))];
}

/**
 * Where the first line stops and the second begins: the place that leaves the most of the full track
 * accounted for. `gap` is how many frames of the full track have no backing between them (a section the
 * backing track lacks), 0 where the second line starts at once. Where a run of places does equally well,
 * its middle.
 */
function changeover(first: Float64Array, second: Float64Array, gap: number): number {
    const frames = first.length - 1;
    const whole = second[frames];
    let most = -Infinity;
    const scores = new Float64Array(Math.max(1, frames - gap + 1));
    for (let a = 0; a < scores.length; a++) {
        scores[a] = first[a] + whole - second[a + gap];
        if (scores[a] > most) most = scores[a];
    }
    const near = Math.abs(most) * 1e-9;
    let from = 0;
    while (scores[from] < most - near) from++;
    let to = from;
    while (to + 1 < scores.length && scores[to + 1] >= most - near) to++;
    return Math.round((from + to) / 2);
}

// ---------------------------------------------------------------- the check

function refused(reason: AlignmentReason, fullSec: number, backingSec: number): AlignmentCheck {
    return {
        status: 'incompatible', reason, offsetSec: 0, driftPpm: 0, residualSec: 0, levelDb: 0,
        confidence: 0, medianPeak: 0, share: 0, clarity: 0, accounted: 0, ranges: [], windows: [], fullSec, backingSec,
    };
}

/**
 * Whether a backing track lines up with a full track, and by how much it does not. See the top of this file
 * for how; `adviceFor` says what may be done with the answer.
 */
export function checkAlignment(fullPcm: Pcm, backingPcm: Pcm): AlignmentCheck {
    const full = toAnalysis(fullPcm), backing = toAnalysis(backingPcm);
    const fullSec = full.length / ANALYSIS_RATE, backingSec = backing.length / ANALYSIS_RATE;
    const fullEnv = onsetEnvelope(full), backingEnv = onsetEnvelope(backing);
    const fullSound = soundOf(fullEnv), backingSound = soundOf(backingEnv);
    if (!fullSound || !backingSound) return refused('silent', fullSec, backingSec);
    const least = MIN_SOUND_SEC * ENVELOPE_RATE;
    if (fullSound.to - fullSound.from < least || backingSound.to - backingSound.from < least) return refused('short', fullSec, backingSec);
    const t: Tracks = {
        full, backing, fullEnv, backingEnv, fullSound, backingSound,
        fullOnsets: runningTotals(fullEnv.onset), backingOnsets: runningTotals(backingEnv.onset),
        backingLevels: runningTotals(backingEnv.level),
    };
    const rough = roughLags(fullEnv, backingEnv);
    if (!rough.length) return refused('weak', fullSec, backingSec);

    const spans = windowsOver(fullSound.from, fullSound.to);
    const onIt = (m: Measured): Probe[] => m.probes.filter((p) => !p.quiet && onLine(p, m.line));
    // The level: the gain that best takes the backing track out of the full track, over the windows on the line.
    const gainOver = (probes: readonly Probe[]): number => {
        let shared = 0, backingPower = 0;
        for (const p of probes) { shared += p.shared; backingPower += p.backingPower; }
        return shared > 0 && backingPower > 0 ? shared / backingPower : 1;
    };

    // The windows along the strongest rough lag; then other rough lags are tried against it, each as a line: the
    // first line moved by as much as that lag is from the strongest.
    const first = measure(t, spans, { offset: rough[0].lagSec, slope: 0 });
    const beside = (r: RoughLag): { offset: number; slope: number } => ({ offset: first.line.offset + r.lagSec - rough[0].lagSec, slope: first.line.slope });
    // First those nearly as strong: a drift smears the strongest lag into several, and the first is not always the middle one.
    const nearest = rough.slice(1).filter((r) => r.height >= 0.8 * rough[0].height).slice(0, 5);
    let main = borneOut(t, spans, first, nearest.map(beside));
    let accounted = onIt(main).length ? mostAccounted(t, gainOver(onIt(main)), main.line) : 0;
    if (onIt(main).length >= 2 && accounted < ACCOUNTED_FULL) {
        // The hits line up and the notes do not, so these may be the wrong hits: every other rough lag is tried.
        // (A song that repeats and drifts matches itself a verse or more along as well as it does in place.)
        const wider = borneOut(t, spans, main, rough.slice(1).filter((r) => !nearest.includes(r)).map(beside));
        if (wider !== main) {
            main = wider;
            accounted = mostAccounted(t, gainOver(onIt(main)), main.line);
        }
    }
    const line = main.line;
    const lagAt = (l: LagLine, sec: number): number => l.offset + l.slope * sec;
    const windows: AlignmentWindow[] = main.probes.map((p) => ({
        atSec: p.t, lagSec: p.lag, peak: p.peak, clarity: p.clarity,
        state: p.quiet ? 'quiet' : onLine(p, line) ? 'ok' : p.peak >= INCOMPATIBLE_PEAK ? 'off' : 'weak',
    }));
    const good = onIt(main);
    let gain = gainOver(good);

    // What of the full track's sound the line leaves with nothing under it: a run of windows off it, or sound
    // before the backing track's start or after its end. A second lag is looked for there.
    const ranges: AlignmentRange[] = [];
    const soundFrom = fullSound.from / ENVELOPE_RATE, soundTo = fullSound.to / ENVELOPE_RATE;
    /** The stretch of the full track a line puts the backing track under: all of the recording, its silences too. */
    const under = (l: LagLine): [number, number] => [-l.offset / (1 + l.slope), (backingSec - l.offset) / (1 + l.slope)];
    // A second lag is worth looking for only where the main line is more than one lucky window.
    const heardCount = main.probes.filter((p) => !p.quiet).length;
    if (good.length >= Math.min(2, heardCount) && good.length > 0) {
        const bare: [number, number][] = [];                           // seconds of the full track
        const [coverFrom, coverTo] = under(line);
        if (coverFrom - soundFrom > UNMATCHED_MIN_SEC) bare.push([soundFrom, Math.min(coverFrom, soundTo)]);
        for (let i = 0; i < main.probes.length; i++) {
            if (windows[i].state !== 'off' && windows[i].state !== 'weak') continue;
            let j = i;
            while (j + 1 < main.probes.length && windows[j + 1].state !== 'ok') j++;
            const failing = windows.slice(i, j + 1).filter((w) => w.state !== 'quiet').length;
            if (failing >= 2) {
                // From the end of the last excerpt on the line before the run to the start of the first one after it.
                const from = i > 0 ? main.probes[i - 1].t + EXCERPT_SEC / 2 : soundFrom;
                const to = j + 1 < main.probes.length ? main.probes[j + 1].t - EXCERPT_SEC / 2 : soundTo;
                if (to > from) bare.push([from, to]);
            }
            i = j;
        }
        if (soundTo - coverTo > UNMATCHED_MIN_SEC) bare.push([Math.max(coverTo, soundFrom), soundTo]);
        const left = mergeSpans(bare);
        const other = left.length ? secondLine(t, left, line, gain) : null;
        if (other) {
            // Two lags. The one whose windows come first in the song runs up to the changeover, the other from it.
            const mainFirst = median(good.map((p) => p.t)) <= median(other.good.map((p) => p.t));
            const first = mainFirst ? line : other.line, second = mainFirst ? other.line : line;
            const jump = first.offset - second.offset;               // positive: the backing track lacks that much
            const gap = jump > 0 ? Math.round(jump / (1 + line.slope) / SPLIT_FRAME_SEC) : 0;
            const at = changeover(accountedFor(t, gain, first), accountedFor(t, gain, second), gap) * SPLIT_FRAME_SEC;
            const resume = at + gap * SPLIT_FRAME_SEC;
            const backingAt = at + lagAt(first, at);
            if (jump > 0) ranges.push({ kind: 'missing', fromSec: at, toSec: resume, backingFromSec: backingAt, backingToSec: backingAt });
            else ranges.push({ kind: 'extra', fromSec: at, toSec: at, backingFromSec: backingAt, backingToSec: at + lagAt(second, at) });
            // The windows the second lag holds say so; those of the main line on its side of the changeover stay as they are.
            const mainHolds = (sec: number): boolean => (mainFirst ? sec < at : sec >= resume);
            for (let i = 0; i < windows.length; i++) if (windows[i].state === 'ok' && !mainHolds(windows[i].atSec)) windows[i].state = 'off';
            // The level again, from the windows the main line holds: in a song that repeats, a window past the
            // changeover can sit on the line with its notes out of step, and would pull the level down.
            gain = gainOver(good.filter((p) => mainHolds(p.t)));
            accounted = mostAccounted(t, gain, line);
            for (const p of other.good) {
                const w: AlignmentWindow = { atSec: p.t, lagSec: p.lag, peak: p.peak, clarity: p.clarity, state: 'elsewhere' };
                const same = windows.findIndex((v) => Math.abs(v.atSec - p.t) < EXCERPT_SEC / 2 && v.state !== 'ok');
                if (same >= 0) windows[same] = w; else windows.push(w);
            }
            windows.sort((a, b) => a.atSec - b.atSec);
            // Sound in the full track that neither lag puts any backing under.
            const [firstFrom, firstTo] = under(first), [secondFrom, secondTo] = under(second);
            const held: [number, number][] = mergeSpans([[Math.max(soundFrom, firstFrom), Math.min(at, firstTo)], [Math.max(resume, secondFrom), Math.min(soundTo, secondTo)], [at, resume]]);
            let from = soundFrom;
            for (const [a, b] of [...held, [soundTo, soundTo] as [number, number]]) {
                if (a - from > UNMATCHED_MIN_SEC) ranges.push({ kind: 'unmatched', fromSec: from, toSec: a, backingFromSec: from + lagAt(from < at ? first : second, from), backingToSec: a + lagAt(from < at ? first : second, a) });
                from = Math.max(from, b);
            }
        } else {
            for (const [from, to] of left) ranges.push({ kind: 'unmatched', fromSec: from, toSec: to, backingFromSec: from + lagAt(line, from), backingToSec: to + lagAt(line, to) });
        }
        ranges.sort((a, b) => a.fromSec - b.fromSec);
    }

    const heard = windows.filter((w) => w.state !== 'quiet');
    const medianPeak = median(heard.map((w) => w.peak));
    const share = heard.length ? heard.filter((w) => w.state === 'ok').length / heard.length : 0;
    const clarity = median(heard.filter((w) => w.state === 'ok').map((w) => w.clarity));
    const driftPpm = line.slope * 1e6;
    let status: AlignmentStatus, reason: AlignmentReason | undefined;
    if (medianPeak < INCOMPATIBLE_PEAK) { status = 'incompatible'; reason = 'weak'; }
    else if (line.residual > INCOMPATIBLE_RESIDUAL_SEC || !good.length) { status = 'incompatible'; reason = 'scattered'; }
    else if (ranges.length) status = 'partial';
    else if (Math.abs(driftPpm) > CORRECTABLE_DRIFT_PPM) { status = 'incompatible'; reason = 'speed'; }
    else if (Math.abs(line.offset) <= ALIGNED_OFFSET_SEC && Math.abs(driftPpm) <= ALIGNED_DRIFT_PPM && line.residual <= ALIGNED_RESIDUAL_SEC) status = 'aligned';
    else status = Math.abs(driftPpm) > ALIGNED_DRIFT_PPM ? 'drift' : 'offset';
    // Full marks for peaks twice the incompatible height, for peaks twice the next best, and for a backing track
    // that accounts for three quarters of the full track where it accounts for the most; nothing at that height.
    const confidence = share * clamp01((medianPeak - INCOMPATIBLE_PEAK) / INCOMPATIBLE_PEAK) * clamp01(clarity / 0.5) * clamp01(accounted / ACCOUNTED_FULL);
    const check: AlignmentCheck = {
        status, offsetSec: line.offset, driftPpm, residualSec: line.residual, levelDb: 20 * Math.log10(gain),
        // Two recordings that are not the same line up nowhere, so no stretch of them is singled out.
        confidence, medianPeak, share, clarity, accounted, ranges: status === 'incompatible' ? [] : ranges, windows, fullSec, backingSec,
    };
    if (reason) check.reason = reason;
    return check;
}

/** Spans in order, with those that touch or overlap made one. */
function mergeSpans(spans: readonly (readonly [number, number])[]): [number, number][] {
    const out: [number, number][] = [];
    for (const [from, to] of [...spans].filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0])) {
        const last = out[out.length - 1];
        if (last && from <= last[1]) last[1] = Math.max(last[1], to);
        else out.push([from, to]);
    }
    return out;
}

/**
 * A second lag for the stretches of the full track the main line leaves bare (`spans`, in seconds), or null
 * where there is none. The envelopes of those stretches alone are matched against the whole backing track;
 * each of the best lags is measured, and the one that accounts for the most of those stretches is kept. Only
 * the tenths of a second a lag accounts for are counted: the stretches hold the missing section too, and there
 * no lag accounts for anything.
 */
function secondLine(t: Tracks, spans: readonly (readonly [number, number])[], main: LagLine, gain: number): { line: LagLine; good: Probe[] } | null {
    const frames = spans.map(([from, to]) => [Math.round(from * ENVELOPE_RATE), Math.round(to * ENVELOPE_RATE)] as const);
    const size = Math.round(SPLIT_FRAME_SEC * ANALYSIS_RATE);
    let best: { line: LagLine; good: Probe[]; worth: number } | null = null;
    for (const candidate of roughLags(t.fullEnv, t.backingEnv, frames, 6)) {
        const mid = (spans[0][0] + spans[spans.length - 1][1]) / 2;
        if (Math.abs(candidate.lagSec - main.offset - main.slope * mid) < 2 * WINDOW_REACH_SEC / 5) continue;   // the main line again
        const measured = measure(t, frames.flatMap(([from, to]) => (to - from >= MIN_SOUND_SEC * ENVELOPE_RATE ? windowsOver(from, to) : [])), { offset: candidate.lagSec - main.slope * mid, slope: main.slope }, true);
        const good = measured.probes.filter((p) => !p.quiet && onLine(p, measured.line));
        if (!good.length) continue;
        const totals = accountedFor(t, gain, measured.line);
        let worth = 0;
        for (const [from, to] of spans) {
            const end = Math.min(totals.length - 1, Math.round((to * ANALYSIS_RATE) / size));
            for (let f = Math.min(end, Math.round((from * ANALYSIS_RATE) / size)); f < end; f++) if (totals[f + 1] > totals[f]) worth += totals[f + 1] - totals[f];
        }
        if (worth > (best ? best.worth : 0)) best = { line: measured.line, good, worth };
    }
    return best && { line: best.line, good: best.good };
}
