// The semantic rhythm definition (src/music/rhythm.ts): what is a valid rhythm, and where
// everything falls in time.

import { describe, expect, it } from 'vitest';
import {
    parseRhythm, reduce, RHYTHM_LIMITS, RHYTHM_VERSION, RhythmError, schedule, shapeOf, validateRhythm,
    type Fraction, type RhythmDefinition, type RhythmEvent,
} from '../../src/music/rhythm';

const event = (id: string, onsets: Fraction[], beats = 1): RhythmEvent => ({ id, beats, onsets });
const even = (n: number): Fraction[] => Array.from({ length: n }, (_, k) => [k, n] as Fraction);

const good = (over: Partial<RhythmDefinition> = {}): RhythmDefinition => ({
    version: RHYTHM_VERSION, id: 'test-rhythm', title: 'A test rhythm', tempo: 70, beatsPerBar: 4, countIn: 4,
    events: [event('a', even(1)), event('b', even(2)), event('c', even(3)), event('d', even(4)), event('rest', [])],
    ...over,
});

const paths = (raw: unknown) => validateRhythm(raw).map((p) => p.path);

describe('a valid rhythm', () => {
    it('is accepted, whole or after a round trip through JSON', () => {
        expect(validateRhythm(good())).toEqual([]);
        expect(validateRhythm(JSON.parse(JSON.stringify(good())))).toEqual([]);
        expect(parseRhythm(good())).toEqual(good());
    });

    it('may have a rest, a two-beat event, no count-in, and sounds on odd fractions', () => {
        expect(validateRhythm(good({ countIn: 0 }))).toEqual([]);
        expect(validateRhythm(good({ events: [event('long', [[0, 1]], 2), event('dotted', [[0, 1], [3, 4]])] }))).toEqual([]);
        expect(validateRhythm(good({ events: [event('late', [[3, 2]], 2)] }))).toEqual([]);
    });
});

describe('an invalid rhythm', () => {
    it('is refused with the place and the reason, not just a no', () => {
        const problems = validateRhythm(good({ tempo: 300 }));
        expect(problems).toHaveLength(1);
        expect(problems[0].path).toBe('tempo');
        expect(problems[0].message).toMatch(/40 to 160/);
        expect(() => parseRhythm(good({ tempo: 300 }))).toThrow(RhythmError);
        try { parseRhythm(good({ tempo: 300 })); } catch (e) { expect((e as RhythmError).problems[0].path).toBe('tempo'); }
    });

    it('rejects anything that is not an object, and the wrong version', () => {
        for (const v of [null, undefined, 3, 'rhythm', [], true]) expect(validateRhythm(v)).toEqual([{ path: '', message: 'A rhythm is an object.' }]);
        expect(paths({ ...good(), version: 2 })).toEqual(['version']);
        expect(paths({ ...good(), version: undefined })).toEqual(['version']);
    });

    it('rejects a name that is not lower-case words, a missing title and fields it does not know', () => {
        expect(paths(good({ id: 'Not Allowed' }))).toEqual(['id']);
        expect(paths(good({ id: '' }))).toEqual(['id']);
        expect(paths(good({ id: 'a'.repeat(65) }))).toEqual(['id']);
        expect(paths(good({ title: '  ' }))).toEqual(['title']);
        expect(paths({ ...good(), temp: 70 })).toEqual(['temp']);
        expect(paths(good({ events: [{ ...event('a', even(1)), accent: true } as RhythmEvent] }))).toEqual(['events[0].accent']);
    });

    it('holds tempo, bar and count-in to whole numbers inside their limits', () => {
        for (const tempo of [39, 161, 70.5, NaN, Infinity, '70' as unknown as number]) expect(paths(good({ tempo })), String(tempo)).toContain('tempo');
        for (const tempo of [RHYTHM_LIMITS.tempo.min, RHYTHM_LIMITS.tempo.max]) expect(validateRhythm(good({ tempo }))).toEqual([]);
        for (const beatsPerBar of [0, 9, 3.5]) expect(paths(good({ beatsPerBar })), String(beatsPerBar)).toContain('beatsPerBar');
        for (const countIn of [-1, 9, 2.5]) expect(paths(good({ countIn })), String(countIn)).toContain('countIn');
    });

    it('needs at least one event, and not too many', () => {
        expect(paths(good({ events: [] }))).toEqual(['events']);
        expect(paths(good({ events: undefined as unknown as RhythmEvent[] }))).toEqual(['events']);
        const many = Array.from({ length: RHYTHM_LIMITS.events.max + 1 }, (_, i) => event(`e${i}`, []));
        expect(paths(good({ events: many, tempo: 160 }))).toEqual(['events']);
        expect(validateRhythm(good({ events: many.slice(0, RHYTHM_LIMITS.events.max), tempo: 160 }))).toEqual([]);
    });

    it('gives every event its own name', () => {
        expect(paths(good({ events: [event('x', []), event('x', [])] }))).toEqual(['events[1].id']);
        expect(paths(good({ events: [event('X', [])] }))).toEqual(['events[0].id']);
    });

    it('holds an event to a whole number of beats from 1 to 4', () => {
        for (const beats of [0, 5, 1.5, -1]) expect(paths(good({ events: [event('a', [], beats)] })), String(beats)).toEqual(['events[0].beats']);
    });

    it('holds each sound to a proper fraction that falls inside its event', () => {
        const only = (onsets: unknown, beats = 1) => paths(good({ events: [{ id: 'a', beats, onsets } as unknown as RhythmEvent] }));
        expect(only('0')).toEqual(['events[0].onsets']);
        expect(only([[0]])).toEqual(['events[0].onsets[0]']);
        expect(only([[0, 0]])).toEqual(['events[0].onsets[0]']);
        expect(only([[0, 17]])).toEqual(['events[0].onsets[0]']);
        expect(only([[-1, 2]])).toEqual(['events[0].onsets[0]']);
        expect(only([[0.5, 2]])).toEqual(['events[0].onsets[0]']);
        expect(only([[1, 1]])).toEqual(['events[0].onsets[0]']);       // a whole beat in is the next event
        expect(only([[3, 2]])).toEqual(['events[0].onsets[0]']);
        expect(only([[3, 2]], 2)).toEqual([]);
        expect(only([[0, 1], [0, 2]])).toEqual(['events[0].onsets[1]']); // the same place twice (0/2 reduces to 0/1)
        expect(only([[1, 2], [1, 3]])).toEqual(['events[0].onsets[1]']); // out of order
        // The cap on sounds in one event: 17 in four beats are all inside the event, so only the cap is wrong; 16 are allowed.
        expect(only(Array.from({ length: 17 }, (_, i) => [i, 16]), 4)).toEqual(['events[0].onsets']);
        expect(only(Array.from({ length: 16 }, (_, i) => [i, 16]), 4)).toEqual([]);
    });

    it('refuses a list with a hole in it, where forEach would have skipped the hole and let an incomplete rhythm through', () => {
        const events: unknown[] = [event('a', even(1))];
        events.length = 2;
        expect(paths(good({ events: events as RhythmEvent[] }))).toEqual(['events[1]']);
        const onsets: unknown[] = [[0, 2]];
        onsets.length = 2;
        expect(paths(good({ events: [{ id: 'a', beats: 1, onsets } as unknown as RhythmEvent] }))).toEqual(['events[0].onsets[1]']);
    });

    it('refuses a rhythm that would run longer than five minutes', () => {
        const longEvents = Array.from({ length: 64 }, (_, i) => event(`e${i}`, [], 4));       // 256 beats + 4 = 260 beats
        expect(paths(good({ events: longEvents, tempo: 40 }))).toEqual(['events']);            // 390 s
        expect(validateRhythm(good({ events: longEvents, tempo: 60 }))).toEqual([]);           // 260 s
    });

    it('lists every problem it finds, not just the first', () => {
        const problems = validateRhythm(good({ tempo: 1, beatsPerBar: 0, events: [event('a', [[1, 1]])] }));
        expect(problems.map((p) => p.path).sort()).toEqual(['beatsPerBar', 'events[0].onsets[0]', 'tempo']);
    });
});

describe('the shape of an event', () => {
    it('reduces fractions, so two ways of writing one rhythm are one shape', () => {
        expect(reduce([2, 4])).toEqual([1, 2]);
        expect(reduce([0, 7])).toEqual([0, 1]);
        expect(reduce([6, 4])).toEqual([3, 2]);
        expect(shapeOf(event('a', [[0, 2], [2, 4]]))).toBe('1:0/1,1/2');
    });

    it('tells apart one, two, three and four sounds a beat, a rest, a two-beat note and a dotted pair', () => {
        const shapes = [
            shapeOf(event('a', even(1))), shapeOf(event('b', even(2))), shapeOf(event('c', even(3))), shapeOf(event('d', even(4))),
            shapeOf(event('rest', [])), shapeOf(event('long', [[0, 1]], 2)), shapeOf(event('dotted', [[0, 1], [3, 4]])),
        ];
        expect(shapes).toEqual(['1:0/1', '1:0/1,1/2', '1:0/1,1/3,2/3', '1:0/1,1/4,1/2,3/4', '1:', '2:0/1', '1:0/1,3/4']);
        expect(new Set(shapes).size).toBe(shapes.length);
    });
});

describe('when everything falls', () => {
    it('puts the sounds at k/n of a beat, within a sample, for one to four sounds a beat at every tempo from 60 to 100', () => {
        for (let tempo = 60; tempo <= 100; tempo += 5) {
            const beat = 60 / tempo;
            for (let n = 1; n <= 4; n++) {
                const s = schedule(good({ tempo, countIn: 4, events: [event('x', even(n))] }));
                expect(s.events[0].onsets).toHaveLength(n);
                s.events[0].onsets.forEach((t, k) => {
                    expect(Math.abs(t - (4 + k / n) * beat), `${n} a beat at ${tempo}`).toBeLessThan(1 / 44100);
                    expect(Math.abs(Math.round(t * 44100) - (4 + k / n) * beat * 44100)).toBeLessThanOrEqual(0.5 + 1e-6);
                });
            }
        }
    });

    it('starts the first event after the count-in and ends each event exactly where the next begins', () => {
        const s = schedule(good());
        expect(s.events[0].start).toBe(4 * (60 / 70));
        for (let i = 1; i < s.events.length; i++) expect(s.events[i].start).toBe(s.events[i - 1].end);
        expect(s.endsAt).toBe(s.events[s.events.length - 1].end);
        expect(s.totalBeats).toBe(4 + 5);
        expect(s.events.map((e) => e.startBeat)).toEqual([4, 5, 6, 7, 8]);
    });

    it('gives a rest its own stretch of time and no sound', () => {
        const s = schedule(good());
        const rest = s.events[4];
        expect(rest.onsets).toEqual([]);
        expect(rest.end).toBeGreaterThan(rest.start);
    });

    it('puts a click on every beat, count-in included, and accents the first beat of each bar of the tune', () => {
        const s = schedule(good({ beatsPerBar: 3, countIn: 2, events: [event('a', [], 4), event('b', [], 3)] }));
        expect(s.clicks).toHaveLength(2 + 4 + 3);
        // The tune begins on beat 2: the two beats of count-in are the end of a bar before it (KD97).
        expect(s.clicks.map((c) => c.accent)).toEqual([false, false, true, false, false, true, false, false, true]);
        expect(s.clicks.map((c) => c.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
        s.clicks.forEach((c) => expect(c.at).toBe(c.beat * (60 / 70)));
    });

    it('accents a count-in of whole bars as it does the tune, and none of a count-in shorter than a bar (KD97)', () => {
        // Two bars of 4/4 after the count-in; the beats whose click is accented.
        const accents = (countIn: number, beatsPerBar = 4) => schedule(good({ beatsPerBar, countIn, events: [event('a', [], 4), event('b', [], 4)] }))
            .clicks.flatMap((c) => (c.accent ? [c.beat] : []));
        expect(accents(0)).toEqual([0, 4]);
        expect(accents(4)).toEqual([0, 4, 8]);
        expect(accents(8)).toEqual([0, 4, 8, 12]);
        expect(accents(1)).toEqual([1, 5]);
        expect(accents(3)).toEqual([3, 7]);
        expect(accents(6), 'two beats, then a whole bar of count-in').toEqual([2, 6, 10]);
        expect(accents(3, 3), 'a bar of 3/4').toEqual([0, 3, 6, 9]);
    });

    it('handles a two-beat note, and a sound partway through one', () => {
        const s = schedule(good({ countIn: 0, tempo: 60, events: [event('hold', [[0, 1]], 2), event('late', [[3, 2]], 2)] }));
        expect(s.events[0]).toMatchObject({ start: 0, end: 2, onsets: [0] });
        expect(s.events[1]).toMatchObject({ start: 2, end: 4, onsets: [3.5] });
    });

    it('scales exactly with the tempo: double the tempo, half the time, and the events keep their names', () => {
        const slow = schedule(good({ tempo: 60 }));
        const fast = schedule(good({ tempo: 120 }));
        expect(fast.events.map((e) => e.id)).toEqual(slow.events.map((e) => e.id));
        slow.events.forEach((e, i) => {
            expect(fast.events[i].start).toBeCloseTo(e.start / 2, 12);
            fast.events[i].onsets.forEach((t, k) => expect(t).toBeCloseTo(e.onsets[k] / 2, 12));
        });
    });

    it('does not drift over a long rhythm: the last event is where whole beats put it', () => {
        const events = Array.from({ length: 64 }, (_, i) => event(`e${i}`, even(3)));
        const s = schedule(good({ tempo: 77, countIn: 4, events }));
        const last = s.events[63];
        expect(last.start).toBe((4 + 63) * (60 / 77));
        expect(last.onsets[2]).toBe((4 + 63 + 2 / 3) * (60 / 77));
    });

    it('works the same from a definition read back from JSON', () => {
        expect(schedule(JSON.parse(JSON.stringify(good())))).toEqual(schedule(good()));
    });
});
