import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Voice } from '../../src/audio/synth';

/**
 * A tune is practised at one press: its whole sound is made while whoever pressed Play waits. Each different sound in it
 * is worked out once, however many notes it has (src/exercises/sound.ts). Here the real sounds are counted: which were
 * made, and how many samples of them were worked out. That adding them up gives the same samples to the last bit is held
 * by the checks of addHits itself (test/unit/arrangement-parts.test.ts).
 */
const asked = vi.hoisted(() => ({ made: [] as string[], samples: 0 }));
vi.mock('../../src/audio/synth', async (load) => {
    const real = await load<typeof import('../../src/audio/synth')>();
    const counted = <A extends unknown[]>(name: string, make: (...how: A) => Voice) => (...how: A): Voice => {
        asked.made.push([name, ...how].join(' '));
        const own = make(...how);
        return { length: own.length, at: (t) => { asked.samples++; return own.at(t); } };
    };
    return { ...real, organ: counted('organ', real.organ), bell: counted('bell', real.bell), click: counted('click', real.click), woodblock: counted('woodblock', real.woodblock) };
});

const { phraseTrack, pitchRow, SAMPLE_RATE } = await import('../../src/exercises/sound');
const { bell, clap, click, mixHits, organ, woodblock } = await import('../../src/audio/synth');
const { LEVELS, clickLevel } = await import('../../src/audio/levels');
const { parseRhythm } = await import('../../src/music/rhythm');

/** How long all the sounds that were made last, one after another, in samples. */
const once = (lengths: readonly number[]) => lengths.reduce((n, seconds) => n + Math.ceil(seconds * SAMPLE_RATE), 0);

describe('a tune\'s sounds, each worked out once', () => {
    beforeEach(() => { asked.made.length = 0; asked.samples = 0; });

    it('the rhythm of a tune of 20 bars: one hum for each length of note, one click for a bar\'s first beat and one for the others', () => {
        // Bars of a beat, a beat and two beats, with a count-in of four beats and the steady beat on.
        const events = Array.from({ length: 60 }, (_, i) => ({ id: `e-${i + 1}`, beats: i % 3 === 2 ? 2 : 1, onsets: [[0, 1]] }));
        const track = phraseTrack(parseRhythm({ version: 1, id: 'long', title: 'Long', tempo: 120, beatsPerBar: 4, countIn: 4, events }), { beat: true });
        expect(track.hits.filter((h) => h.kind === 'note')).toHaveLength(60);
        expect(track.hits.filter((h) => h.kind !== 'note')).toHaveLength(4 + 80);
        const hums = asked.made.filter((name) => name.startsWith('organ')), clicks = asked.made.filter((name) => name.startsWith('click'));
        expect(hums).toHaveLength(2);
        expect(new Set(hums).size).toBe(2);
        expect([...clicks].sort()).toEqual(['click false', 'click true']);
        // Worked out for as long as those four sounds last, and no longer: not for every note of the tune.
        const seconds = track.hits.filter((h) => h.seconds !== undefined).map((h) => h.seconds!);
        expect(asked.samples).toBeLessThanOrEqual(once([...new Set(seconds)]) + 2 * Math.ceil(0.2 * SAMPLE_RATE));
        expect(asked.samples).toBeGreaterThan(once([Math.max(...seconds)]));
    });

    it('what is heard is what every one of them worked out by itself adds up to: hums, claps, knocks, and the first click of each bar the strong one', () => {
        // A tune in four with notes of two beats (hummed), one in three of beats and rests (clapped), and one that is
        // shorter than its count-in (knocked in).
        const [held, beat, rest] = [{ beats: 2, onsets: [[0, 1]] }, { beats: 1, onsets: [[0, 1]] }, { beats: 1, onsets: [] }];
        const tunes = [
            { beatsPerBar: 4, tune: [beat, rest, held, held, rest, beat], sounds: ['accent', 'click', 'hum'] },
            { beatsPerBar: 3, tune: [beat, rest, beat, beat, beat, rest], sounds: ['accent', 'clap', 'click'] },
            { beatsPerBar: 2, tune: [beat, beat], sounds: ['accent', 'clap', 'click', 'knock'] },
        ];
        for (const { beatsPerBar, tune, sounds } of tunes) {
            const events = tune.map((e, i) => ({ id: `e-${i + 1}`, ...e }));
            const track = phraseTrack(parseRhythm({ version: 1, id: 'plain', title: 'Plain', tempo: 120, beatsPerBar, countIn: beatsPerBar === 2 ? 4 : beatsPerBar, events }), { beat: true });
            expect([...new Set(track.hits.map((h) => h.sound))].sort()).toEqual(sounds);
            let claps = 0;
            const each = mixHits(track.hits.map(({ at, sound, seconds }) => {
                if (sound === 'hum') return { at, voice: organ(392, seconds!), gain: LEVELS.hum };              // the G above middle C
                if (sound === 'clap') return { at, voice: clap(++claps), gain: LEVELS.clap };
                if (sound === 'knock') return { at, voice: woodblock(), gain: LEVELS.knock };
                return { at, voice: click(sound === 'accent'), gain: clickLevel(sound === 'accent') };
            }), track.samples.length / SAMPLE_RATE);
            expect(track.samples).toHaveLength(each.length);
            let worst = 0;
            for (let i = 0; i < each.length; i++) worst = Math.max(worst, Math.abs(each[i] - track.samples[i]));
            expect(worst, `in ${beatsPerBar}`).toBeLessThan(1e-12);
        }
    });

    it('a row of pitches: one bell for each different pitch in it', () => {
        const midis = Array.from({ length: 64 }, (_, i) => [60, 64, 67][i % 3]);
        const row = pitchRow(midis, 0.5);
        expect(row.starts).toHaveLength(64);
        expect(asked.made).toHaveLength(3);
        expect(new Set(asked.made).size).toBe(3);
        const length = bell(440).length;
        expect(asked.samples).toBeLessThanOrEqual(once([length, length, length]));
        // The sound it is given is asked for as long as it is held, once for each pitch.
        const given = vi.fn((hz: number, seconds: number): Voice => ({ length: seconds, at: () => hz / 1e4 }));
        pitchRow([60, 60, 62, 60], 1, given);
        expect(given).toHaveBeenCalledTimes(2);
    });
});
