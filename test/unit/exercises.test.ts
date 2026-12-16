import { describe, expect, it } from 'vitest';
import {
    ACTIVITIES, REST, ROUNDS, balanced, levelsOf, mostFor, outcomeOf, pictureId, pointsFor, roundsOf, scoreOf, summary,
    type Area, type Kind, type Level, type Look,
} from '../../src/exercises/model';
import { DEFAULT_SETTINGS, TEMPOS, beatSeconds, parseSettings, settingsFrom } from '../../src/exercises/settings';
import { clamp, melody, rhythm, SAMPLE_RATE, NOTE_SECONDS } from '../../src/exercises/sound';
import { seededRandom } from '../../src/audio/synth';
import { CARD_BEATS, CARD_LENGTH, CARD_NOTES } from '../../src/teach/resource-sets';
import { CARD_FILES } from '../../src/workspace/card-art';

/** Every activity, look and level, with a label for messages. */
const ALL: { area: Area; kind: Kind; look: Look; level: Level; index: number; label: string }[] = (Object.keys(ACTIVITIES) as Area[]).flatMap((area) =>
    ACTIVITIES[area].flatMap((a) => a.looks.flatMap((look) => levelsOf(area, a.kind, look).map((level, index) => ({ area, kind: a.kind, look, level, index, label: `${area} ${a.kind} ${look} ${level.name}` })))));
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);

describe('the activities and their levels', () => {
    it('each area offers its activities, each with levels in every look it offers', () => {
        expect(ACTIVITIES.rhythm.map((a) => a.kind)).toEqual(['perception', 'dictation']);
        expect(ACTIVITIES.pitch.map((a) => a.kind)).toEqual(['perception', 'dictation']);
        expect(ACTIVITIES.notation.map((a) => a.kind)).toEqual(['reading', 'perception', 'dictation']);
        for (const area of Object.keys(ACTIVITIES) as Area[])
            for (const a of ACTIVITIES[area])
                for (const look of a.looks) expect(levelsOf(area, a.kind, look).length, `${area} ${a.kind} ${look}`).toBeGreaterThanOrEqual(3);
        expect(levelsOf('rhythm', 'reading', 'characters')).toEqual([]);
        expect(levelsOf('pitch', 'perception', 'stave')).toEqual([]);
    });

    it('every card in every level has a picture in its look and a sound; a rhythm card lasts one beat', () => {
        for (const { look, level, label, kind } of ALL)
            for (const id of level.cards) {
                expect(CARD_FILES[pictureId(look, id)], `${label}: ${pictureId(look, id)}`).toBeTruthy();
                if (kind === 'reading') expect(CARD_FILES[pictureId('stave', id)], `${label}: the stave card of ${id}`).toBeTruthy();
                if (look === 'characters' || look === 'syllables') {
                    expect(CARD_BEATS[id], id).toBeTruthy();
                    expect(CARD_LENGTH[id] ?? 1, id).toBe(1);
                } else expect(CARD_NOTES[pictureId(look, id)], id).toBeTruthy();
            }
    });

    it('a level asks for at least as much as the one before it, and more', () => {
        for (const area of Object.keys(ACTIVITIES) as Area[])
            for (const a of ACTIVITIES[area])
                for (const look of a.looks) {
                    const levels = levelsOf(area, a.kind, look);
                    for (let i = 1; i < levels.length; i++) {
                        expect(levels[i].cards.length).toBeGreaterThanOrEqual(levels[i - 1].cards.length);
                        expect(levels[i].length).toBeGreaterThanOrEqual(levels[i - 1].length);
                        expect(levels[i].cards.length + levels[i].length, `${area} ${a.kind} ${look} ${levels[i].name}`).toBeGreaterThan(levels[i - 1].cards.length + levels[i - 1].length);
                    }
                }
    });

    it('the bells, the hand signs and the stave share the notes\' levels; a picture is found by look', () => {
        expect(levelsOf('pitch', 'perception', 'bells')).toBe(levelsOf('pitch', 'perception', 'hands'));
        expect(levelsOf('notation', 'perception', 'stave')).toBe(levelsOf('pitch', 'perception', 'bells'));
        expect(pictureId('hands', 'do-high')).toBe('hand-do-high');
        expect(pictureId('stave', 'sol')).toBe('staff-sol');
        expect(pictureId('bells', 'sol')).toBe('sol');
        expect(pictureId('syllables', 'ta-di')).toBe('ta-di');
    });
});

describe('rounds: every answer needs listening (or reading)', () => {
    it('perception: two cards from the level; whatever card is shown, any card could be next, the same one included', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'perception')) {
            expect(level.cards.length, `${label}: at least three cards, so the first never tells the answer`).toBeGreaterThanOrEqual(3);
            const answersAfter = new Map<string, Set<string>>();
            for (const seed of SEEDS)
                for (const r of roundsOf(level, kind, seed)) {
                    expect(r.sequence, label).toHaveLength(2);
                    for (const id of r.sequence) expect(level.cards).toContain(id);
                    expect(r.choices).toEqual(level.cards);
                    expect(r.sequence[0], `${label}: a pattern never starts on a rest`).not.toBe(REST);
                    if (!answersAfter.has(r.sequence[0])) answersAfter.set(r.sequence[0], new Set());
                    answersAfter.get(r.sequence[0])!.add(r.sequence[1]);
                }
            for (const [first, answers] of answersAfter) expect([...answers].sort(), `${label}: after ${first}`).toEqual([...level.cards].sort());
        }
    });

    it('perception: the same card again (unison) in one or two rounds of each eight, never two running', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'perception'))
            for (const seed of SEEDS) {
                const same = roundsOf(level, kind, seed).map((r) => r.sequence[0] === r.sequence[1]);
                const n = same.filter(Boolean).length;
                expect(n, `${label} seed ${seed}: ${same}`).toBeGreaterThanOrEqual(1);
                expect(n, `${label} seed ${seed}: ${same}`).toBeLessThanOrEqual(2);
                for (let i = 1; i < same.length; i++) expect(same[i] && same[i - 1], `${label} seed ${seed}: ${same}`).toBe(false);
            }
    });

    it('perception: over a level every card is the answer about as often as any other, never three times running', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'perception' || x.kind === 'reading')) {
            for (const seed of SEEDS) {
                const answers = roundsOf(level, kind, seed).map((r) => r.sequence[1]);
                const counts = level.cards.map((c) => answers.filter((a) => a === c).length);
                expect(Math.max(...counts) - Math.min(...counts), `${label} seed ${seed}: ${answers}`).toBeLessThanOrEqual(1);
                for (let i = 2; i < answers.length; i++) expect(answers[i] === answers[i - 1] && answers[i] === answers[i - 2], `${label} seed ${seed}: ${answers}`).toBe(false);
            }
        }
    });

    it('dictation: the level\'s length; repeats allowed; at least two different cards; at most one rest, never first; singable steps', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'dictation'))
            for (const seed of SEEDS)
                for (const r of roundsOf(level, kind, seed)) {
                    expect(r.sequence, label).toHaveLength(level.length);
                    expect(new Set(r.sequence).size, `${label}: ${r.sequence}`).toBeGreaterThanOrEqual(2);
                    expect(r.sequence.filter((c) => c === REST).length, label).toBeLessThanOrEqual(1);
                    expect(r.sequence[0], label).not.toBe(REST);
                    if (level.leap !== undefined)
                        for (let i = 1; i < r.sequence.length; i++) {
                            const step = (id: string) => CARD_NOTES[id].octave * 7 + CARD_NOTES[id].degree;
                            expect(Math.abs(step(r.sequence[i]) - step(r.sequence[i - 1])), `${label}: ${r.sequence}`).toBeLessThanOrEqual(level.leap);
                        }
                }
    });

    it('dictation: the first card shown never settles the rest; every place can be more than one card; a card may repeat, less often than it moves', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'dictation')) {
            const after = new Map<string, Set<string>[]>();
            let repeats = 0, steps = 0;
            for (const seed of SEEDS)
                for (const r of roundsOf(level, kind, seed)) {
                    const places = after.get(r.sequence[0]) ?? Array.from({ length: level.length }, () => new Set<string>());
                    r.sequence.forEach((id, i) => places[i].add(id));
                    after.set(r.sequence[0], places);
                    for (let i = 1; i < r.sequence.length; i++) { steps++; if (r.sequence[i] === r.sequence[i - 1]) repeats++; }
                }
            for (const [first, places] of after) for (let i = 1; i < level.length; i++) expect(places[i].size, `${label}: after ${first}, place ${i + 1}`).toBeGreaterThanOrEqual(2);
            expect(repeats, `${label}: a card repeated straight after itself`).toBeGreaterThan(0);
            expect(repeats / steps, `${label}: repeats are the exception`).toBeLessThan(0.25);
        }
    });

    it('reading: one note a round, shown on the stave and answered with the same note', () => {
        for (const { kind, level, label } of ALL.filter((x) => x.kind === 'reading'))
            for (const r of roundsOf(level, kind, 3)) {
                expect(r.sequence, label).toHaveLength(2);
                expect(r.sequence[0]).toBe(r.sequence[1]);
            }
    });

    it('the same seed gives the same rounds, another seed others', () => {
        const level = levelsOf('rhythm', 'dictation', 'characters')[2];
        expect(roundsOf(level, 'dictation', 11)).toEqual(roundsOf(level, 'dictation', 11));
        expect(roundsOf(level, 'dictation', 11)).not.toEqual(roundsOf(level, 'dictation', 12));
    });

    it('balanced: nothing from nothing', () => {
        expect(balanced([], 8, seededRandom(1))).toEqual([]);
        expect(balanced(['a', 'b'], 0, seededRandom(1))).toEqual([]);
    });

    it('balanced: each item as often as any other, to within one, and no run of three, for any count', () => {
        for (const n of [2, 3, 5, 8])
            for (const count of [1, 2, 7, 8, 9, 20])
                for (const seed of SEEDS.slice(0, 20)) {
                    const items = Array.from({ length: n }, (_, i) => i);
                    const out = balanced(items, count, seededRandom(seed));
                    expect(out).toHaveLength(count);
                    const counts = items.map((x) => out.filter((y) => y === x).length);
                    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
                    for (let i = 2; i < out.length; i++) expect(out[i] === out[i - 1] && out[i] === out[i - 2], `${n} items, ${count}: ${out}`).toBe(false);
                }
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

    it('each card found in its place scores by the time per card; the round is right only when all are; or a flat 100 a card when not by speed', () => {
        expect(scoreOf(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 2000)).toEqual({ points: 200, right: true, marks: [true, true, true] });
        expect(scoreOf(['do', 're', 'sol'], ['do', 'mi', 'sol'], 2000)).toEqual({ points: 100, right: false, marks: [true, false, true] });
        expect(scoreOf(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 30_000).points).toBe(40);
        expect(scoreOf(['do', 'mi', 'sol'], ['do', 'mi', 'sol'], 30_000, false).points).toBe(200);
        expect(scoreOf([], ['do', 'mi'], 0)).toEqual({ points: 0, right: false, marks: [false, false] });
        expect(scoreOf(['sol', 'sol'], ['sol', 'sol'], 500)).toEqual({ points: 100, right: true, marks: [true, true] });
        expect(mostFor({ sequence: ['a', 'b', 'c', 'd'], choices: [] })).toBe(300);
    });

    it('a round is right without help, right after hearing it again, or not yet; six of eight right passes', () => {
        expect(outcomeOf({ right: true, replays: 0, points: 90 })).toBe('independent');
        expect(outcomeOf({ right: true, replays: 2, points: 60 })).toBe('prompted');
        expect(outcomeOf({ right: false, replays: 0, points: 0 })).toBe('not-yet');
        expect(outcomeOf({ right: false, replays: 1, points: 50 })).toBe('not-yet');
        const results = [
            ...Array.from({ length: 4 }, () => ({ right: true, replays: 0, points: 100 })),
            ...Array.from({ length: 2 }, () => ({ right: true, replays: 1, points: 50 })),
            ...Array.from({ length: 2 }, () => ({ right: false, replays: 0, points: 0 })),
        ];
        expect(summary(results)).toEqual({ right: 6, of: ROUNDS, independent: 4, prompted: 2, notYet: 2, points: 500, passed: true });
        expect(summary(results.slice(1)).passed).toBe(false);
    });
});

describe('teaching settings', () => {
    it('start from the defaults, calm motion as the device asks', () => {
        expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
        expect(parseSettings(null, true).calm).toBe(true);
        expect(parseSettings('not json', true)).toEqual({ ...DEFAULT_SETTINGS, calm: true });
        expect(parseSettings('[1,2]')).toEqual(DEFAULT_SETTINGS);
    });

    it('keep each choice on its own, and ignore what is not a choice', () => {
        const s = settingsFrom({ light: false, words: false, bySpeed: false, tempo: 60, calm: true, colour: 'no', countIn: 1, extra: true }, false);
        expect(s).toEqual({ ...DEFAULT_SETTINGS, light: false, words: false, bySpeed: false, tempo: 60, calm: true });
        expect(settingsFrom({ tempo: 70 }).tempo).toBe(DEFAULT_SETTINGS.tempo);
        expect(settingsFrom({ calm: false }, true).calm).toBe(false);
        expect(TEMPOS.map(beatSeconds)).toEqual([1, 0.75, 0.6]);
    });
});

describe('sounds', () => {
    const energy = (samples: Float64Array, from: number, to: number) => {
        let e = 0;
        for (let i = Math.round(from * SAMPLE_RATE); i < Math.round(to * SAMPLE_RATE); i++) e += samples[i] ** 2;
        return e;
    };

    it('a tune has a bell for each note, a gap apart, and ends a gap after its last note', () => {
        const { samples, starts, countIn, end } = melody(['do', 'sol', 'mi']);
        expect(starts).toEqual([0, NOTE_SECONDS, 2 * NOTE_SECONDS]);
        expect(countIn).toEqual([]);
        expect(end).toBe(3 * NOTE_SECONDS);
        expect(samples.length).toBe(Math.round((2 * NOTE_SECONDS + 1.5) * SAMPLE_RATE));
        for (const t of starts) expect(energy(samples, t, t + 0.05)).toBeGreaterThan(0);
        expect(melody(['do', 'mi'], 1).starts).toEqual([0, 1]);
    });

    it('a hand sign and a stave card sound as their bell', () => {
        expect(Array.from(melody(['hand-do', 'hand-sol']).samples)).toEqual(Array.from(melody(['do', 'sol']).samples));
        expect(Array.from(melody(['staff-do', 'staff-do-high']).samples)).toEqual(Array.from(melody(['do', 'do-high']).samples));
    });

    it('a rhythm counts in, then claps where the syllables fall; a silent beat has only the click', () => {
        const beat = 0.6;
        const { samples, starts, countIn, end } = rhythm(['ta-di', REST], 2, beat);
        expect(countIn).toEqual([0, beat]);
        expect(starts).toEqual([2 * beat, 3 * beat]);
        expect(end).toBeCloseTo(4 * beat);
        expect(samples.length).toBe(Math.round((4 * beat + 0.4) * SAMPLE_RATE));
        const offTaDi = energy(samples, starts[0] + beat / 2, starts[0] + beat / 2 + 0.03);
        const offShh = energy(samples, starts[1] + beat / 2, starts[1] + beat / 2 + 0.03);
        expect(offTaDi).toBeGreaterThan(0);
        expect(offShh).toBeLessThan(offTaDi / 100);
    });

    it('clamp keeps samples in range', () => {
        expect(Array.from(clamp(new Float64Array([2, -3, 0.5])))).toEqual([1, -1, 0.5]);
    });
});

describe('addresses', async () => {
    const { routeOf, hashOf } = await import('../../src/exercises/route');
    it('name an area, an activity in a look, or a level, and drop what they cannot use', () => {
        expect(routeOf('#pitch')).toEqual({ area: 'pitch' });
        expect(routeOf('#Notation/Reading')).toEqual({ area: 'notation', kind: 'reading' });
        expect(routeOf('#pitch/perception/hands')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/hands/4')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands', level: 4 });
        expect(routeOf('#pitch/perception/hands/5')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/hands/0')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/hands/2x')).toEqual({ area: 'pitch', kind: 'perception', look: 'hands' });
        expect(routeOf('#pitch/perception/stave/1')).toEqual({ area: 'pitch', kind: 'perception' });
        expect(routeOf('#pitch/reading/bells/1')).toEqual({ area: 'pitch' });
        expect(routeOf('#rhythm/dictation/syllables/3')).toEqual({ area: 'rhythm', kind: 'dictation', look: 'syllables', level: 3 });
        expect(routeOf('')).toEqual({ area: 'rhythm' });
        expect(routeOf('#bogus/perception')).toEqual({ area: 'rhythm', kind: 'perception' });
        expect(routeOf('#%E0%A4%A')).toEqual({ area: 'rhythm' });
    });

    it('write back to the same address', () => {
        for (const hash of ['#pitch', '#notation/reading', '#pitch/perception/hands', '#notation/dictation/stave/3', '#rhythm/perception/characters/1'])
            expect(hashOf(routeOf(hash))).toBe(hash);
    });
});
