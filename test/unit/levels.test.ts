// The app's one table of sound levels (src/audio/levels.ts), and that both sound paths play at it: the ready-made
// activities (src/exercises/sound.ts) and the videos Create makes (src/teach/compile.ts and its partners). Until the
// table, the beat was 0.35 in the activities and 0.3 / 0.4 in the videos, and a clap 0.6 in one and 0.5 in the other.

import { describe, expect, it } from 'vitest';
import { LEVELS, clickLevel } from '../../src/audio/levels';
import { BELL_LENGTH, SAMPLE_RATE, bell, clap, click, mixHits, organ, peakOf, woodblock } from '../../src/audio/synth';
import { WAV_HEADER_BYTES } from '../../src/audio/wav.mjs';
import { melody, phraseTrack, rhythm, takeTrack, tapSound } from '../../src/exercises/sound';
import { frequencyOf } from '../../src/music/pitch';
import { parseRhythm, schedule } from '../../src/music/rhythm';
import { clickHits, hitsOf } from '../../src/teach/compile';
import { compileBoard } from '../../src/teach/compile-board';
import { pitchHitsOf } from '../../src/teach/compile-pitch';
import { CARD_NOTES } from '../../src/teach/resource-sets';

const worst = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.from(a, (x, i) => Math.abs(x - b[i])).reduce((m, d) => Math.max(m, d), 0);
/** One voice by itself at a level, as samples from 0. */
const alone = (voice: ReturnType<typeof click>, gain: number, seconds: number) => mixHits([{ at: 0, voice, gain }], seconds);

describe('the levels', () => {
    it('are these, each a share of the sound\'s own peak', () => {
        expect(LEVELS).toEqual({ click: 0.3, accent: 0.4, clap: 0.5, bellOverBeat: 0.3, bellAlone: 0.55, knock: 0.5, hum: 0.45 });
        expect(clickLevel(true)).toBe(0.4);
        expect(clickLevel(false)).toBe(0.3);
    });

    it('leave room for what can sound at once: a clap, a hum or a knock on a bar\'s first click, and a bell on it with the bell before still ringing', () => {
        expect(LEVELS.clap + LEVELS.accent).toBeLessThan(1);
        expect(LEVELS.hum + LEVELS.accent).toBeLessThan(1);
        expect(LEVELS.knock + LEVELS.accent).toBeLessThan(1);
        expect(2 * LEVELS.bellOverBeat + LEVELS.accent).toBeLessThanOrEqual(1);
        // A bell by itself is the louder of the two, and no louder than a sound may be.
        expect(LEVELS.bellAlone).toBeGreaterThan(LEVELS.bellOverBeat);
        expect(LEVELS.bellAlone).toBeLessThan(1);
        // The first beat of a bar stands out from the others, and what is played on the beat stands out from the beat.
        expect(LEVELS.accent).toBeGreaterThan(LEVELS.click);
        expect(LEVELS.clap).toBeGreaterThan(LEVELS.accent);
    });
});

describe('the ready-made activities play at them', () => {
    const beat = 0.5;
    const n = Math.round(beat * SAMPLE_RATE);

    it('the beat: a bar\'s first click accented in its sound and its level, the others plain, as a video\'s are', () => {
        // Keep the beat: four beats of count-in, then four to tap, every one a click and nothing else.
        const take = takeTrack(4, 4, beat);
        for (let b = 0; b < 8; b++) {
            const heard = take.samples.subarray(b * n, (b + 1) * n);
            const accent = b % 4 === 0;
            expect(worst(heard, alone(click(accent), clickLevel(accent), beat)), `beat ${b + 1}`).toBeLessThan(1e-12);
        }
        // And not the level it had (0.35 on every beat).
        expect(worst(take.samples.subarray(n, 2 * n), alone(click(false), 0.35, beat))).toBeGreaterThan(0.01);
    });

    it('a clap: on a rest\'s beat the click alone, on a clapped beat the click and the clap at the clap\'s level', () => {
        // Shh then Beet, no count-in: beat 1 is the accented click alone, beat 2 a plain click with the first clap.
        const track = rhythm(['shh', 'beet'], 0, beat);
        expect(worst(track.samples.subarray(0, n), alone(click(true), LEVELS.accent, beat))).toBeLessThan(1e-12);
        const both = mixHits([{ at: 0, voice: click(false), gain: LEVELS.click }, { at: 0, voice: clap(1), gain: LEVELS.clap }], beat);
        expect(worst(track.samples.subarray(n, 2 * n), both)).toBeLessThan(1e-12);
    });

    it('a bell by itself, the knock of a short pattern\'s count-in, and the pupil\'s own tap', () => {
        const hz = frequencyOf({ tonic: 60 }, CARD_NOTES.do)!;
        const tune = melody(['do'], 0.75, 60);
        expect(worst(tune.samples.subarray(0, Math.round(BELL_LENGTH * SAMPLE_RATE)), alone(bell(hz), LEVELS.bellAlone, BELL_LENGTH))).toBeLessThan(1e-12);
        // Two cards after a count-in of four: every count-in beat a knock.
        const short = rhythm(['beet', 'cherry'], 4, beat);
        expect(worst(short.samples.subarray(0, n), alone(woodblock(), LEVELS.knock, beat))).toBeLessThan(1e-12);
        expect(worst(tapSound(), alone(woodblock(), LEVELS.knock, 0.12))).toBeLessThan(1e-12);
    });

    // The view a tune's rhythm is practised in makes its own track (phraseTrack), timed by the tune and not by cards. The
    // levels are written out here as numbers, so this is a check from outside the table.
    it('the Rhythm view\'s own track: the count-in and the beat accented by the tune\'s bars, a clap at the clap\'s level, a held note hummed at the hum\'s', () => {
        const three = (events: { id: string; beats: number; onsets: [number, number][] }[]) => parseRhythm({ version: 1, id: 'levels', title: 'Levels', tempo: 120, beatsPerBar: 3, countIn: 3, events });
        const at = (b: number) => b * 0.5;
        const beatOf = (b: number) => ({ at: at(b), voice: click(b % 3 === 0), gain: b % 3 === 0 ? 0.4 : 0.3 });

        // Three in a bar: a bar counted in, then clap, rest, clap, with the beat clicking under them.
        const clapped = phraseTrack(three([{ id: 'a', beats: 1, onsets: [[0, 1]] }, { id: 'b', beats: 1, onsets: [] }, { id: 'c', beats: 1, onsets: [[0, 1]] }]), { beat: true });
        expect(clapped.voice).toBe('clap');
        const withBeat = mixHits([...[0, 1, 2, 3, 4, 5].map(beatOf), { at: at(3), voice: clap(1), gain: 0.5 }, { at: at(5), voice: clap(2), gain: 0.5 }], 3 + 0.6);
        expect(clapped.samples.length).toBe(withBeat.length);
        expect(worst(clapped.samples, withBeat)).toBeLessThan(1e-12);

        // A note held for two beats and one for one: both hummed, the beat clicking only in the count-in.
        const hummed = phraseTrack(three([{ id: 'a', beats: 2, onsets: [[0, 1]] }, { id: 'b', beats: 1, onsets: [[0, 1]] }]), { beat: false });
        expect(hummed.voice).toBe('hum');
        const lengths = hummed.hits.filter((h) => h.kind === 'note').map((h) => h.seconds!);
        expect(lengths).toHaveLength(2);
        const countedIn = mixHits([...[0, 1, 2].map(beatOf), { at: at(3), voice: organ(392, lengths[0]), gain: 0.45 }, { at: at(5), voice: organ(392, lengths[1]), gain: 0.45 }], 3 + 0.6);
        expect(worst(hummed.samples, countedIn)).toBeLessThan(1e-12);
    });
});

describe('the videos Create makes play at them', () => {
    const def = parseRhythm({
        version: 1, id: 'levels', title: 'Levels', tempo: 120, beatsPerBar: 3, countIn: 3,
        events: [1, 2, 3, 4, 5, 6].map((i) => ({ id: `e${i}`, beats: 1, onsets: [[0, 1]] })),
    });

    it('the beat: accented on the first beat of each bar of the time chosen', () => {
        const clicks = clickHits(schedule(def));
        expect(clicks.map((c) => c.gain)).toEqual([0.4, 0.3, 0.3, 0.4, 0.3, 0.3, 0.4, 0.3, 0.3]);
        expect(clicks.map((c) => c.gain)).toEqual(schedule(def).clicks.map((c) => clickLevel(c.accent)));
    });

    it('a clap, on a board and in a set; a bell over the beat', () => {
        expect(new Set(hitsOf(def).claps.map((c) => c.gain))).toEqual(new Set([LEVELS.clap]));
        const tune = { version: 1 as const, id: 't', title: 'T', tempo: 120, beatsPerBar: 4, countIn: 4, tonic: 60, events: [{ id: 'n1', degree: 1, octave: 0, beats: 1 }, { id: 'n2', degree: 2, octave: 0, beats: 1 }] };
        expect(new Set(pitchHitsOf(tune).bells.map((b) => b.gain))).toEqual(new Set([LEVELS.bellOverBeat]));
    });

    it('a rhythm board\'s tracks, as files: the Backing track is the beat at its two levels, and the Full track adds each clap at the clap\'s', () => {
        // Shh then Beet at 60 beats a minute after a count-in of four: seconds 0 to 4 the count-in, 4 the rest, 5 the clap.
        const tile = (x: number, card: string) => ({ x, y: 0, width: 150, height: 150, picture: `data:image/jpeg;base64,/9j/4AAQ${card}`, card });
        const made = compileBoard({ title: 'Levels', tempo: 60, instrument: 'clap', pages: [{ width: 794, height: 1123, tiles: [tile(0, 'shh'), tile(200, 'beet')] }] });
        const second = (wav: Uint8Array, at: number, seconds: number) => {
            const view = new DataView(wav.buffer, wav.byteOffset);
            return Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, i) => view.getInt16(WAV_HEADER_BYTES + (at * SAMPLE_RATE + i) * 2, true) / 32767);
        };
        const near = (heard: number[], made: Float64Array) => worst(heard, made);   // within a 16-bit step
        // The first beat of a bar is the accented click, the second a plain one: on both tracks.
        for (const track of [made.backing, made.full]) {
            expect(near(second(track, 0, 0.5), alone(click(true), LEVELS.accent, 0.5))).toBeLessThan(1 / 16000);
            expect(near(second(track, 1, 0.5), alone(click(false), LEVELS.click, 0.5))).toBeLessThan(1 / 16000);
        }
        // Beat 6 (the second of the bar after the count-in): the Backing track a plain click, the Full track that and the first clap.
        expect(near(second(made.backing, 5, 0.5), alone(click(false), LEVELS.click, 0.5))).toBeLessThan(1 / 16000);
        const both = mixHits([{ at: 0, voice: click(false), gain: LEVELS.click }, { at: 0, voice: clap(1), gain: LEVELS.clap }], 0.5);
        expect(near(second(made.full, 5, 0.5), both)).toBeLessThan(1 / 16000);
        expect(peakOf(second(made.full, 0, made.seconds - 0.01))).toBeLessThan(1);
    });
});
