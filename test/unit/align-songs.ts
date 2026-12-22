// Generated sound for the alignment tests: the fixtures' song as a function of time, music that never
// repeats, and the fixture files themselves. Everything is a function of time, so a track can be read at
// any delay or speed exactly, with no resampling between the truth and the test.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pcm } from '../../src/audio/align';

const AUDIO = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/out/audio');

/** A generated fixture song (mono 16-bit WAV), by its name without the ending. */
export function fixture(name: string): Pcm {
    const file = fs.readFileSync(path.join(AUDIO, `${name}.wav`));
    const samples = new Float32Array(file.readUInt32LE(40) / 2);
    for (let i = 0; i < samples.length; i++) samples[i] = file.readInt16LE(44 + i * 2) / 32767;
    return { sampleRate: file.readUInt32LE(24), channels: [samples] };
}

/** What the generator did to the fixture songs' other backing tracks: its own record of it. */
export function variants(): { driftPpm: number; lateSec: number; missing: { from: number; seconds: number } } {
    return JSON.parse(fs.readFileSync(path.join(AUDIO, '../manifest.json'), 'utf8')).variants;
}

/** `seconds` of f(t) at `rate`, as one channel. */
export function render(seconds: number, rate: number, f: (t: number) => number): Pcm {
    const samples = new Float32Array(Math.round(seconds * rate));
    for (let i = 0; i < samples.length; i++) samples[i] = f(i / rate);
    return { sampleRate: rate, channels: [samples] };
}

/** A small seeded generator (mulberry32): the same seed gives the same run of numbers from 0 up to 1. */
export function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** The root-mean-square level of some samples. */
export function rms(samples: ArrayLike<number>): number {
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    return Math.sqrt(sum / Math.max(1, samples.length));
}

/** A copy of `pcm`'s first channel with seeded hiss of the given level added. */
export function withHiss(pcm: Pcm, seed: number, level: number): Pcm {
    const next = seeded(seed), samples = pcm.channels[0].slice();
    // Three numbers added up are near enough bell-shaped; their spread is a half, so twice that has a level of 1.
    for (let i = 0; i < samples.length; i++) samples[i] += level * 2 * (next() + next() + next() - 1.5);
    return { sampleRate: pcm.sampleRate, channels: [samples] };
}

// ---------------------------------------------------------------- the fixtures' song

/** A song of the fixture generator's kind (test/fixtures/generate.mjs): chords, a click on every beat, and a sung note at each word. */
export interface Song {
    seconds: number; bpm: number; intro: number; every: number; words: number;
    /** Which of the two chord progressions. */
    chords: 0 | 1;
}

export const SONG8: Song = { seconds: 8, bpm: 120, intro: 1.0, every: 1.5, words: 4, chords: 0 };
export const SONG30: Song = { seconds: 30, bpm: 120, intro: 2.0, every: 1.0, words: 26, chords: 0 };

const PROGRESSIONS = [
    [[261.63, 329.63, 392.0], [196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]],
    [[293.66, 369.99, 440.0], [246.94, 311.13, 369.99], [329.63, 415.3, 493.88], [220.0, 277.18, 329.63]],
];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];

/** The backing track at time `t`: as the generator's `backingAt`. */
export function backingAt(song: Song, t: number): number {
    if (t < 0 || t >= song.seconds) return 0;
    const beat = 60 / song.bpm, bar = beat * 4;
    const chord = PROGRESSIONS[song.chords][Math.floor(t / bar) % 4];
    let v = 0;
    for (const f of chord) v += 0.06 * Math.sin(2 * Math.PI * f * t);
    const b = Math.floor(t / beat), dt = t - b * beat;
    if (dt < 0.04) v += (b % 4 === 0 ? 0.42 : 0.26) * Math.exp(-dt / 0.006) * Math.sin(2 * Math.PI * 1800 * dt);
    return v;
}

/** The voice at time `t`: as the generator's `voiceAt`. */
export function voiceAt(song: Song, t: number): number {
    const last = Math.floor((t - song.intro) / song.every);
    let v = 0;
    for (let k = Math.max(0, last - 1); k <= Math.min(song.words - 1, last); k++) {
        const dt = t - (song.intro + k * song.every);
        if (dt < 0 || dt > 0.45) continue;
        const f = 392 * Math.pow(2, SCALE[k % SCALE.length] / 12);
        v += 0.3 * Math.min(1, dt / 0.01) * Math.exp(-dt / 0.18) * (Math.sin(2 * Math.PI * f * dt) + 0.3 * Math.sin(4 * Math.PI * f * dt));
    }
    return v;
}

/** The full track at time `t`: the backing track and the voice. */
export const fullAt = (song: Song, t: number): number => backingAt(song, t) + voiceAt(song, t);

// ---------------------------------------------------------------- music that never repeats

/** A band and a voice over it: each a function of time, silent before 0 and from `seconds` on. */
export interface Wandering { band: (t: number) => number; voice: (t: number) => number; full: (t: number) => number }

/**
 * Music that never repeats: hits at seeded times, each a short dying burst of a seeded pitch, over a few
 * seeded hums; and a voice of seeded notes with gaps between them. The fixtures' song repeats every eight
 * seconds, which makes a verse along look like the right place; this has no such trap, so it shows what
 * the engine does with the music most recordings are.
 */
export function wandering(seed: number, seconds: number): Wandering {
    const next = seeded(seed);
    const hits: { at: number; hz: number; level: number; dies: number }[] = [];
    for (let t = 0.05 + next() * 0.2; t < seconds; t += 0.12 + next() * 0.56) hits.push({ at: t, hz: 300 + next() * 3200, level: 0.15 + next() * 0.3, dies: 0.01 + next() * 0.05 });
    const hums = Array.from({ length: 6 }, () => ({ hz: 110 + next() * 500, level: 0.03 + next() * 0.04, from: next() * seconds, lasts: 1 + next() * 6 }));
    const notes: { at: number; hz: number; lasts: number }[] = [];
    const nextNote = seeded(seed ^ 0x5bd1e995);
    for (let t = 0.5 + nextNote(); t < seconds - 1; t += 0.4 + nextNote() * 1.2) notes.push({ at: t, hz: 220 * Math.pow(2, Math.floor(nextNote() * 15) / 12), lasts: 0.2 + nextNote() * 0.5 });
    /** The first of `list` (in time order) that can still sound at `t`, each lasting `reach` at most; kept between calls, which come in time order. */
    const scan = (list: readonly { at: number }[], reach: number): ((t: number) => number) => {
        let i = 0;
        return (t) => {
            while (i > 0 && list[i].at > t - reach) i--;
            while (i < list.length - 1 && list[i].at < t - reach) i++;
            return i;
        };
    };
    const firstHit = scan(hits, 0.4), firstNote = scan(notes, 1);
    const band = (t: number): number => {
        if (t < 0 || t >= seconds) return 0;
        let v = 0;
        for (const h of hums) {
            const dt = t - h.from;
            if (dt >= 0 && dt < h.lasts) v += h.level * Math.sin(2 * Math.PI * h.hz * dt) * Math.min(1, dt / 0.05, (h.lasts - dt) / 0.05);
        }
        for (let k = firstHit(t); k < hits.length && hits[k].at <= t; k++) {
            const dt = t - hits[k].at;
            if (dt < 0.4) v += hits[k].level * Math.exp(-dt / hits[k].dies) * Math.sin(2 * Math.PI * hits[k].hz * dt);
        }
        return v;
    };
    const voice = (t: number): number => {
        if (t < 0 || t >= seconds) return 0;
        let v = 0;
        for (let k = firstNote(t); k < notes.length && notes[k].at <= t; k++) {
            const dt = t - notes[k].at;
            if (dt < notes[k].lasts) v += 0.25 * Math.min(1, dt / 0.02, (notes[k].lasts - dt) / 0.02) * (Math.sin(2 * Math.PI * notes[k].hz * dt) + 0.4 * Math.sin(4 * Math.PI * notes[k].hz * dt));
        }
        return v;
    };
    return { band, voice, full: (t) => band(t) + voice(t) };
}
