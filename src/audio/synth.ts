// Sounds made from numbers, for the Rhythm sets.
//
// A sound is a function of the time since its onset, and nothing in it is left to
// chance: noise comes from a seeded integer generator (never Math.random), and
// nothing here touches the browser's audio, so the same set gives the same samples
// every time. The samples are plain numbers from -1 to 1; wav.mjs turns them into a
// file. Pure: no page, no audio context.
//
// The same samples on the same browser engine. Math.sin and Math.exp are not
// promised to agree in the last bit across engines, but a sample could only differ
// if it sat within about 1e-12 of a 16-bit rounding step, so in practice a set's WAV
// bytes agree everywhere. Only the tests lean on that: the browser test expects the
// page's two tracks to have the same content ids as Node makes (both run V8), and the
// recorded audio in test/expected/pcm.json comes from one engine. The app does not: it
// makes a set's tracks afresh on each visit and names them by what they are.

/** The rate every Rhythm set is written at. */
export const SAMPLE_RATE = 44100;

/** One sound, played from its onset. */
export interface Voice {
    /** Seconds until it has died away: nothing is added after that. */
    readonly length: number;
    /** Its level `t` seconds after its onset: 0 before the onset and from `length` on, otherwise from -1 to 1. */
    at(t: number): number;
}

/** A sound at a time: it starts on the sample nearest `at` seconds. */
export interface Hit {
    at: number;
    voice: Voice;
    /** How loud, as a share of the voice's own peak (1 is as loud as the voice goes). */
    gain: number;
}

const TWO_PI = 2 * Math.PI;

/** A small seeded generator (mulberry32): the same seed gives the same run of numbers from 0 up to 1. */
export function seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A straight ramp from 0 to 1 over the last `by` seconds of a sound of `length`, so it ends without a step. */
const taper = (t: number, length: number, by: number): number => (t >= length - by ? Math.max(0, (length - t) / by) : 1);

const CLICK_LENGTH = 0.09;
const CLICK_PARTIAL = 2.76;
const CLICK_PARTIAL_LEVEL = 0.35;

/**
 * The beat: a short wooden tick. The accent (the first beat of a bar) is higher.
 * Two partials, the second inharmonic and quicker to die, scaled so the sum never
 * passes 1.
 */
export function click(accent: boolean): Voice {
    const f = accent ? 1500 : 1000;
    const scale = 1 / (1 + CLICK_PARTIAL_LEVEL);
    return {
        length: CLICK_LENGTH,
        at(t) {
            if (t < 0 || t >= CLICK_LENGTH) return 0;
            const attack = Math.min(1, t / 0.0006);
            const body = Math.exp(-t / 0.014) * Math.sin(TWO_PI * f * t)
                + CLICK_PARTIAL_LEVEL * Math.exp(-t / 0.006) * Math.sin(TWO_PI * f * CLICK_PARTIAL * t);
            return scale * attack * body * taper(t, CLICK_LENGTH, 0.006);
        },
    };
}

const CLAP_LENGTH = 0.16;
/** Where the quick bursts of a clap fall, in seconds after its onset, and where its longer body begins. */
const CLAP_BURSTS = [0, 0.0085, 0.017];
const CLAP_BODY_AT = 0.024;

/**
 * A hand clap: noise shaped into a band around 1.7 kHz, in three quick bursts and
 * then a short body. `seed` chooses the noise, so a handful of seeds gives claps
 * that are not all the same. The noise is made once, at SAMPLE_RATE, and read back
 * by interpolation at any other rate.
 */
export function clap(seed: number): Voice {
    const n = Math.ceil(CLAP_LENGTH * SAMPLE_RATE);
    const noise = new Float64Array(n);

    // A resonant band-pass filter (the constant-peak form from the Audio EQ Cookbook).
    const w0 = TWO_PI * 1700 / SAMPLE_RATE;
    const alpha = Math.sin(w0) / (2 * 1.1);
    const a0 = 1 + alpha;
    const b0 = alpha / a0, b2 = -alpha / a0;
    const a1 = (-2 * Math.cos(w0)) / a0, a2 = (1 - alpha) / a0;

    const random = seededRandom(seed);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    let peak = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const x = random() * 2 - 1;
        const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        let env = t >= CLAP_BODY_AT ? 0.85 * Math.exp(-(t - CLAP_BODY_AT) / 0.03) : 0;
        for (const at of CLAP_BURSTS) if (t >= at) env = Math.max(env, Math.exp(-(t - at) / 0.0035));
        noise[i] = y * env * taper(t, CLAP_LENGTH, 0.008);
        peak = Math.max(peak, Math.abs(noise[i]));
    }
    // So that "as loud as the voice goes" is exactly 1, whichever seed.
    if (peak > 0) for (let i = 0; i < n; i++) noise[i] /= peak;

    return {
        length: CLAP_LENGTH,
        at(t) {
            if (t < 0 || t >= CLAP_LENGTH) return 0;
            const x = t * SAMPLE_RATE;
            const nearest = Math.round(x);
            if (Math.abs(x - nearest) < 1e-7) return nearest < n ? noise[nearest] : 0;
            const i = Math.floor(x);
            const f = x - i;
            return noise[i] * (1 - f) + (i + 1 < n ? noise[i + 1] : 0) * f;
        },
    };
}

/** How long a bell rings before it is cut: after this it is silent. */
export const BELL_LENGTH = 1.4;
/** How quickly a bell's ring dies away: the level falls to 1/e in this many seconds. */
const BELL_DECAY = 0.45;
/** A bell is its pitch, an octave and a twelfth above it, and a short high strike: [times the pitch, level, seconds to 1/e]. */
const BELL_PARTIALS: readonly (readonly [number, number, number])[] = [[1, 1, BELL_DECAY], [2, 0.35, 0.3], [3, 0.12, 0.2], [5.4, 0.1, 0.04]];

/**
 * A bell struck once, ringing at `frequency` hertz: a soft attack, the pitch with two quieter
 * harmonics, and a quick high strike that dies at once. The pitch is always the loudest partial and
 * the sum is scaled so it never passes 1. Pure numbers, nothing left to chance.
 */
export function bell(frequency: number): Voice {
    const scale = 1 / BELL_PARTIALS.reduce((sum, [, level]) => sum + level, 0);
    return {
        length: BELL_LENGTH,
        at(t) {
            if (t < 0 || t >= BELL_LENGTH) return 0;
            const attack = Math.min(1, t / 0.004);
            let body = 0;
            for (let i = 0; i < BELL_PARTIALS.length; i++) {
                const p = BELL_PARTIALS[i];
                body += p[1] * Math.exp(-t / p[2]) * Math.sin(TWO_PI * frequency * p[0] * t);
            }
            return scale * attack * body * taper(t, BELL_LENGTH, 0.05);
        },
    };
}

/**
 * `seconds` of audio from the hits, as levels (not yet clamped or rounded: wav.mjs does that).
 * Each hit starts on the sample nearest its time, so a sound is never more than half a
 * sample from where it was asked for, and the sounds simply add.
 */
export function mixHits(hits: readonly Hit[], seconds: number, rate: number = SAMPLE_RATE): Float64Array {
    const frames = Math.round(seconds * rate);
    const out = new Float64Array(frames);
    for (const hit of hits) {
        const first = Math.round(hit.at * rate);
        const end = Math.min(frames, first + Math.ceil(hit.voice.length * rate));
        for (let i = Math.max(0, first); i < end; i++) out[i] += hit.gain * hit.voice.at((i - first) / rate);
    }
    return out;
}

/**
 * A voice's own samples from its onset, worked out once. A voice says the same level for the same time whenever it is
 * asked, so these are the numbers `mixHits` reads for every hit of it.
 */
export function samplesOf(voice: Voice, rate: number = SAMPLE_RATE): Float64Array {
    const out = new Float64Array(Math.ceil(voice.length * rate));
    samplesInto(out, voice, 0, out.length, rate);
    return out;
}

/** Part of a voice's own samples, put in their places in `out`: from `from` up to `to`, or to its end. A long sound can be worked out so in several goes. */
export function samplesInto(out: Float64Array, voice: Voice, from: number, to: number, rate: number = SAMPLE_RATE): void {
    const end = Math.min(to, out.length);
    for (let k = from; k < end; k++) out[k] = voice.at(k / rate);
}

/**
 * Add hits into samples that are already there, as `mixHits` adds them: each on the sample nearest its time, the same
 * numbers in the same order, so hits added to silence are `mixHits` of them to the last bit. A voice that is struck many
 * times is worked out once: `made` keeps each voice's samples, and may be kept from one call to the next. A long piece of
 * few sounds then takes the time of adding it up, and not of working every sound out again (a piece of several parts:
 * src/teach/arrangement.ts).
 */
export function addHits(out: Float64Array, hits: readonly Hit[], made: Map<Voice, Float64Array> = new Map(), rate: number = SAMPLE_RATE): void {
    for (const hit of hits) {
        let own = made.get(hit.voice);
        if (!own) { own = samplesOf(hit.voice, rate); made.set(hit.voice, own); }
        const first = Math.round(hit.at * rate);
        const end = Math.min(out.length, first + own.length);
        for (let i = Math.max(0, first); i < end; i++) out[i] += hit.gain * own[i - first];
    }
}

/** The loudest level in the samples, whichever way it swings. */
export function peakOf(samples: ArrayLike<number>): number {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    return peak;
}

// ---- More percussion: a choice of instruments for the sounds a class makes ----
// Each is a voice like the clap: deterministic, bounded by 1, silent before its onset and from its length on.

const WOODBLOCK_LENGTH = 0.14;
/** A wood block: a short hollow note near 880 Hz with a quieter, quicker partial above it. */
export function woodblock(): Voice {
    const scale = 1 / 1.4;
    return {
        length: WOODBLOCK_LENGTH,
        at(t) {
            if (t < 0 || t >= WOODBLOCK_LENGTH) return 0;
            const attack = Math.min(1, t / 0.0008);
            const body = Math.exp(-t / 0.035) * Math.sin(TWO_PI * 880 * t) + 0.4 * Math.exp(-t / 0.012) * Math.sin(TWO_PI * 880 * 2.3 * t);
            return scale * attack * body * taper(t, WOODBLOCK_LENGTH, 0.01);
        },
    };
}

const CLAVES_LENGTH = 0.12;
/** Claves: two sticks struck, one bright ringing tone near 2.4 kHz that stops almost at once. */
export function claves(): Voice {
    return {
        length: CLAVES_LENGTH,
        at(t) {
            if (t < 0 || t >= CLAVES_LENGTH) return 0;
            const attack = Math.min(1, t / 0.0004);
            return attack * Math.exp(-t / 0.02) * Math.sin(TWO_PI * 2400 * t) * taper(t, CLAVES_LENGTH, 0.01);
        },
    };
}

const DRUM_LENGTH = 0.34;
/** A hand drum: a low note that falls from about 190 Hz to 95 Hz as it dies, with a tiny soft slap at the start. */
export function drum(): Voice {
    const random = seededRandom(11);
    const slap = new Float64Array(Math.ceil(0.01 * SAMPLE_RATE));
    for (let i = 0; i < slap.length; i++) slap[i] = (random() * 2 - 1) * (1 - i / slap.length);
    const scale = 1 / 1.15;
    return {
        length: DRUM_LENGTH,
        at(t) {
            if (t < 0 || t >= DRUM_LENGTH) return 0;
            // the phase of a note whose pitch glides from 190 down to 95 Hz: the integral of the pitch
            const phase = TWO_PI * (95 * t + 95 * 0.06 * (1 - Math.exp(-t / 0.06)));
            const slapAt = Math.round(t * SAMPLE_RATE);
            const slapLevel = slapAt < slap.length ? 0.15 * slap[slapAt] : 0;
            return scale * (Math.min(1, t / 0.002) * Math.exp(-t / 0.11) * Math.sin(phase) + slapLevel) * taper(t, DRUM_LENGTH, 0.03);
        },
    };
}

const SHAKER_LENGTH = 0.16;
/** A shaker: a burst of bright noise, quick to swell and quick to fade. `seed` chooses the noise. */
export function shaker(seed = 1): Voice {
    const n = Math.ceil(SHAKER_LENGTH * SAMPLE_RATE);
    const noise = new Float64Array(n);
    const random = seededRandom(seed * 7919);
    let prev = 0, peak = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const x = random() * 2 - 1;
        const bright = x - prev;      // taking away the slow part leaves the bright part
        prev = x;
        noise[i] = bright * Math.min(1, t / 0.012) * Math.exp(-t / 0.045) * taper(t, SHAKER_LENGTH, 0.012);
        peak = Math.max(peak, Math.abs(noise[i]));
    }
    if (peak > 0) for (let i = 0; i < n; i++) noise[i] /= peak;
    return {
        length: SHAKER_LENGTH,
        at(t) {
            if (t < 0 || t >= SHAKER_LENGTH) return 0;
            const x = t * SAMPLE_RATE, nearest = Math.round(x);
            if (Math.abs(x - nearest) < 1e-7) return nearest < n ? noise[nearest] : 0;
            const i = Math.floor(x), f = x - i;
            return noise[i] * (1 - f) + (i + 1 < n ? noise[i + 1] : 0) * f;
        },
    };
}

// ---- More pitched sounds: a choice of what a note sounds like ----

const XYLOPHONE_LENGTH = 0.9;
/** A xylophone bar struck once: a quick bright note, the pitch with a hollow partial near three times it and a tick above, all dying fast. */
export function xylophone(frequency: number): Voice {
    const partials: readonly (readonly [number, number, number])[] = [[1, 1, 0.3], [3.99, 0.3, 0.07], [9.2, 0.08, 0.02]];
    const scale = 1 / partials.reduce((sum, [, level]) => sum + level, 0);
    return {
        length: XYLOPHONE_LENGTH,
        at(t) {
            if (t < 0 || t >= XYLOPHONE_LENGTH) return 0;
            const attack = Math.min(1, t / 0.002);
            let body = 0;
            for (let i = 0; i < partials.length; i++) {
                const p = partials[i];
                body += p[1] * Math.exp(-t / p[2]) * Math.sin(TWO_PI * frequency * p[0] * t);
            }
            return scale * attack * body * taper(t, XYLOPHONE_LENGTH, 0.05);
        },
    };
}

const ORGAN_RELEASE = 0.06;
/** A soft organ note that lasts as long as it is held (`seconds`): the pitch with its octave and twelfth below the level, switched on and off with a short ramp so there is no click. */
export function organ(frequency: number, seconds: number): Voice {
    const partials: readonly (readonly [number, number])[] = [[1, 1], [2, 0.45], [3, 0.2]];
    const scale = 1 / partials.reduce((sum, [, level]) => sum + level, 0);
    const length = seconds + ORGAN_RELEASE;
    return {
        length,
        at(t) {
            if (t < 0 || t >= length) return 0;
            const attack = Math.min(1, t / 0.03);
            const release = t > seconds ? Math.max(0, 1 - (t - seconds) / ORGAN_RELEASE) : 1;
            let body = 0;
            for (let i = 0; i < partials.length; i++) body += partials[i][1] * Math.sin(TWO_PI * frequency * partials[i][0] * t);
            return scale * attack * release * body;
        },
    };
}
