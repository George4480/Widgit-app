import { describe, expect, it } from 'vitest';
import { LEVELS, LOOKS, pointsFor, roundsOf, summary, ROUNDS, type Kind, type Look } from '../../src/exercises/model';
import { melody, rhythm, clamp, SAMPLE_RATE, NOTE_SECONDS, BEAT_SECONDS } from '../../src/exercises/sound';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES } from '../../src/teach/resource-sets';
import { CARD_FILES } from '../../src/workspace/card-art';

const looks = Object.keys(LEVELS) as Look[];
const kinds: Kind[] = ['perception', 'dictation'];

describe('exercise levels', () => {
    it('every card in a level has a picture and a sound, and lasts one beat where it is a rhythm', () => {
        for (const look of looks)
            for (const kind of kinds)
                for (const level of LEVELS[look][kind])
                    for (const id of level.cards) {
                        expect(CARD_FILES[id], `${look} ${id}`).toBeTruthy();
                        if (look === 'bells' || look === 'hands') expect(CARD_NOTES[id], id).toBeTruthy();
                        else {
                            expect(CARD_BEATS[id], id).toBeTruthy();
                            expect(CARD_LENGTH[id] ?? 1, id).toBe(1);
                        }
                    }
    });

    it('a level asks for at least as much as the one before it', () => {
        for (const look of looks)
            for (const kind of kinds) {
                const levels = LEVELS[look][kind];
                expect(levels.length).toBeGreaterThanOrEqual(3);
                for (let i = 1; i < levels.length; i++) {
                    expect(levels[i].cards.length).toBeGreaterThanOrEqual(levels[i - 1].cards.length);
                    expect(levels[i].length).toBeGreaterThanOrEqual(levels[i - 1].length);
                    expect(levels[i].cards.length + levels[i].length).toBeGreaterThan(levels[i - 1].cards.length + levels[i - 1].length);
                }
            }
    });

    it('each area offers two looks, both with levels', () => {
        expect(LOOKS.pitch).toEqual(['bells', 'hands']);
        expect(LOOKS.rhythm).toEqual(['characters', 'syllables']);
        expect(LEVELS.hands.perception.map((l) => l.cards[0])).toEqual(['hand-do', 'hand-do', 'hand-do', 'hand-do']);
    });
});

describe('rounds', () => {
    it('perception: two different cards from the level, every round', () => {
        const level = LEVELS.bells.perception[1];
        const rounds = roundsOf(level, 'perception', 7);
        expect(rounds).toHaveLength(ROUNDS);
        for (const r of rounds) {
            expect(r.sequence).toHaveLength(2);
            expect(r.sequence[0]).not.toBe(r.sequence[1]);
            for (const id of r.sequence) expect(level.cards).toContain(id);
            expect(r.choices).toEqual(level.cards);
        }
    });

    it('dictation: the level length, never the same card twice in a row', () => {
        for (const look of looks)
            for (const level of LEVELS[look].dictation)
                for (const r of roundsOf(level, 'dictation', 3)) {
                    expect(r.sequence).toHaveLength(level.length);
                    for (let i = 1; i < r.sequence.length; i++) expect(r.sequence[i]).not.toBe(r.sequence[i - 1]);
                }
    });

    it('the same seed gives the same rounds, another seed others', () => {
        const level = LEVELS.characters.dictation[2];
        expect(roundsOf(level, 'dictation', 11)).toEqual(roundsOf(level, 'dictation', 11));
        expect(roundsOf(level, 'dictation', 11)).not.toEqual(roundsOf(level, 'dictation', 12));
    });

    it('over many rounds every card of a level comes up', () => {
        const level = LEVELS.bells.perception[3];
        const seen = new Set(roundsOf(level, 'perception', 5, 200).flatMap((r) => r.sequence));
        expect([...seen].sort()).toEqual([...level.cards].sort());
    });
});

describe('score', () => {
    it('quicker scores more, from 100 down to 20, and a wrong card scores nothing', () => {
        expect(pointsFor(0, true)).toBe(100);
        expect(pointsFor(1000, true)).toBe(100);
        expect(pointsFor(3000, true)).toBe(80);
        expect(pointsFor(9000, true)).toBe(20);
        expect(pointsFor(60_000, true)).toBe(20);
        expect(pointsFor(-5, true)).toBe(100);
        expect(pointsFor(500, false)).toBe(0);
        for (let ms = 0; ms < 12_000; ms += 250) expect(pointsFor(ms, true)).toBeGreaterThanOrEqual(pointsFor(ms + 250, true));
    });

    it('a level is passed with six of eight right', () => {
        expect(summary(6)).toEqual({ right: 6, of: 8, passed: true });
        expect(summary(5).passed).toBe(false);
        expect(summary(2, 2).passed).toBe(true);
    });
});

describe('sounds', () => {
    it('a melody has a bell for each note at its pitch spacing', () => {
        const { samples, starts } = melody(['do', 'sol', 'mi']);
        expect(starts).toEqual([0, NOTE_SECONDS, 2 * NOTE_SECONDS]);
        expect(samples.length).toBe(Math.round((2 * NOTE_SECONDS + 1.5) * SAMPLE_RATE));
        const energy = (from: number, to: number) => {
            let e = 0;
            for (let i = Math.round(from * SAMPLE_RATE); i < Math.round(to * SAMPLE_RATE); i++) e += samples[i] ** 2;
            return e;
        };
        for (const t of starts) expect(energy(t, t + 0.05)).toBeGreaterThan(0);
    });

    it('hand signs sound as their bells', () => {
        expect(Array.from(melody(['hand-do', 'hand-sol']).samples)).toEqual(Array.from(melody(['do', 'sol']).samples));
    });

    it('a rhythm counts in, then claps where the syllables fall; a silent beat has only the click', () => {
        const { samples, starts } = rhythm(['ta-di', 'shh'], 2);
        expect(starts).toEqual([2 * BEAT_SECONDS, 3 * BEAT_SECONDS]);
        expect(samples.length).toBe(Math.round((4 * BEAT_SECONDS + 0.4) * SAMPLE_RATE));
        const at = (t: number) => {
            let e = 0;
            for (let i = Math.round(t * SAMPLE_RATE); i < Math.round((t + 0.03) * SAMPLE_RATE); i++) e += samples[i] ** 2;
            return e;
        };
        const offBeatTaDi = at(starts[0] + BEAT_SECONDS / 2);
        const offBeatShh = at(starts[1] + BEAT_SECONDS / 2);
        expect(offBeatTaDi).toBeGreaterThan(0);
        expect(offBeatShh).toBeLessThan(offBeatTaDi / 100);
    });

    it('clamp keeps samples in range', () => {
        expect(Array.from(clamp(new Float64Array([2, -3, 0.5])))).toEqual([1, -1, 0.5]);
    });
});

describe('dictation points', () => {
    it('each card found right scores by the time per card; the round is right only when all are', async () => {
        const { dictationPoints } = await import('../../src/exercises/model');
        expect(dictationPoints(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 2000)).toEqual({ points: 200, right: true, marks: [true, true, true] });
        expect(dictationPoints(['do', 're', 'sol'], ['do', 'mi', 'sol'], 2000)).toEqual({ points: 100, right: false, marks: [true, false, true] });
        expect(dictationPoints(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 30_000).points).toBe(40);
        expect(dictationPoints([], ['do', 'mi'], 0)).toEqual({ points: 0, right: false, marks: [false, false] });
    });
});
