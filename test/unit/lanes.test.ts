// The three-lane video's cards (src/teach/lanes.ts): a tune written on the stave, read as syllable cards and bells.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../src/audio/synth';
import { SOLFEGE, parsePitch } from '../../src/music/pitch';
import {
    BELL_COLOURS, HIGHEST_STEP, LOWEST_STEP, NEW_TUNE, STAVE_KEYS, barEndOf, bellColourOf, midiOfStep, scalePointOfStep, tuneOf, write,
    type BeatsPerBar, type StaveKey, type StaveTune,
} from '../../src/notation/stave-board';
import { REST_CARD, bellOf, cardsOf, itemAt, lanesOf, type LaneItem } from '../../src/teach/lanes';
import { CARD_LENGTH } from '../../src/teach/resource-sets';
import { CARD_FILES } from '../../src/workspace/card-art';

const key = (name: string): StaveKey => STAVE_KEYS.find((k) => k.name === name)!;
/** The lines and spaces of the stave in C, the key a new tune starts in: middle C is do. */
const [DO, RE, MI, FA, SOL, , TI] = [-2, -1, 0, 1, 2, 3, 4];

/** A tune from [step, beats] pairs (null for a rest), written box after box, as the stave editor writes it. */
function tuneFrom(pairs: [number | null, number][], over: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of pairs) { t = write(t, at, step, beats); at += step === null ? 1 : beats; }
    return t;
}

/** A lane as [card, at, beats, tied] rows, so a failure shows the whole lane. */
const rows = (items: readonly LaneItem[]) => items.map((i) => [i.card, i.at, i.beats, i.tied]);

describe('the release fixture (G major, 4/4: G4 1, A4 2, F♯4 2, a rest, G4 2)', () => {
    // The brief's fixture, as a board's music keeps it: G major is do on G (tonic 55), so G4 is do an octave up.
    const music = parsePitch({
        version: 1, id: 'fixture', title: 'Fixture', tempo: 80, beatsPerBar: 4, countIn: 4, tonic: 55,
        events: [
            { id: 'a', degree: 1, octave: 1, beats: 1 },
            { id: 'b', degree: 2, octave: 1, beats: 2 },
            { id: 'c', degree: 7, octave: 0, beats: 2 },
            { id: 'd', degree: null, octave: 0, beats: 1 },
            { id: 'e', degree: 1, octave: 1, beats: 2 },
        ],
    });
    const tune = tuneOf(music)!;

    it('is the tune the brief spells: G4, A4, F♯4, a rest, G4, onsets 0, 1, 3, 5 and 6, eight beats long', () => {
        expect(tune.notes.map((n) => [n.at, n.beats, n.step === null ? null : midiOfStep(n.step, key('G'))])).toEqual([
            [0, 1, 67], [1, 2, 69], [3, 2, 66], [5, 1, null], [6, 2, 67],
        ]);
        expect(barEndOf(tune)).toBe(8);
    });

    it('says the rhythm ta, ta-a, ta tied over the bar line to ta, Shh, ta-a', () => {
        expect(rows(lanesOf(tune).rhythm)).toEqual([
            ['ta', 0, 1, false], ['ta-a', 1, 2, false], ['ta', 3, 1, false], ['ta', 4, 1, true], [REST_CARD, 5, 1, false], ['ta-a', 6, 2, false],
        ]);
    });

    it('rings the bells do, re, ti, Shh, do: G is do in G major, and F♯ below it is ti', () => {
        expect(rows(lanesOf(tune).bells)).toEqual([
            ['do', 0, 1, false], ['re', 1, 2, false], ['ti', 3, 2, false], [REST_CARD, 5, 1, false], ['do', 6, 2, false],
        ]);
        expect(lanesOf(tune).beats).toBe(8);
    });

    it('is the same tune written box by box on the stave', () => {
        const written = tuneFrom([[2, 1], [3, 2], [1, 2], [null, 1], [2, 2]], { tonic: key('G').tonic });
        expect(lanesOf(written)).toEqual(lanesOf(tune));
    });
});

describe('a note longer than one card', () => {
    it('is ta-a tied to ta for three beats, a minim tied to a crotchet, and one bell', () => {
        const lanes = lanesOf(tuneFrom([[RE, 3]]));
        expect(rows(lanes.rhythm)).toEqual([['ta-a', 0, 2, false], ['ta', 2, 1, true], [REST_CARD, 3, 1, false]]);
        expect(rows(lanes.bells)).toEqual([['re', 0, 3, false], [REST_CARD, 3, 1, false]]);
    });

    it('is one ta-a-a-a for a whole bar of 4/4, and tied pieces where it crosses a bar line', () => {
        expect(rows(lanesOf(tuneFrom([[MI, 4]])).rhythm)).toEqual([['ta-a-a-a', 0, 4, false]]);
        // From the second beat: three beats to the bar line (ta-a, ta), then one more over it, all one note.
        expect(rows(lanesOf(tuneFrom([[MI, 1], [FA, 4]])).rhythm)).toEqual([
            ['ta', 0, 1, false], ['ta-a', 1, 2, false], ['ta', 3, 1, true], ['ta', 4, 1, true],
            [REST_CARD, 5, 1, false], [REST_CARD, 6, 1, false], [REST_CARD, 7, 1, false],
        ]);
    });

    it('is split at every bar line of 2/4 and 3/4', () => {
        const in2 = (pairs: [number | null, number][]) => rows(lanesOf(tuneFrom(pairs, { time: 2 })).rhythm);
        expect(in2([[0, 4]])).toEqual([['ta-a', 0, 2, false], ['ta-a', 2, 2, true]]);
        expect(in2([[0, 1], [0, 3]])).toEqual([['ta', 0, 1, false], ['ta', 1, 1, false], ['ta-a', 2, 2, true]]);
        const in3 = (pairs: [number | null, number][]) => rows(lanesOf(tuneFrom(pairs, { time: 3 })).rhythm);
        expect(in3([[0, 3]])).toEqual([['ta-a', 0, 2, false], ['ta', 2, 1, true]]);
        expect(in3([[0, 2], [0, 4]])).toEqual([
            ['ta-a', 0, 2, false], ['ta', 2, 1, false], ['ta-a', 3, 2, true], ['ta', 5, 1, true],
        ]);
    });

    it('is never a card the syllables do not have: each card lasts what CARD_LENGTH (or ta, one beat) says', () => {
        const length = (card: string) => (card === 'ta' || card === REST_CARD ? 1 : CARD_LENGTH[card]);
        for (const time of [2, 3, 4] as BeatsPerBar[])
            for (let at = 0; at < 4; at++)
                for (let beats = 1; beats <= 4; beats++) {
                    // `at` silent boxes, then a note of `beats` beats: every place in a bar a note of every length can start.
                    const pairs: [number | null, number][] = [...Array.from({ length: at }, (): [null, number] => [null, 1]), [MI, beats]];
                    for (const item of lanesOf(tuneFrom(pairs, { time })).rhythm) expect(item.beats, `${item.card} in ${time}/4`).toBe(length(item.card));
                }
    });
});

describe('the bells', () => {
    it('show each note as its scale point in the tune\'s own key, wherever it lies, in its note head\'s colour', () => {
        const solfege: readonly string[] = SOLFEGE;
        for (const k of STAVE_KEYS)
            for (let step = LOWEST_STEP; step <= HIGHEST_STEP; step++) {
                // The crowned high do is a do; the bells' colours are sampled from the cards, do to ti.
                const sung = bellOf(step, k) === 'do-high' ? 'do' : bellOf(step, k);
                expect(sung, `${k.name} step ${step}`).toBe(SOLFEGE[scalePointOfStep(step, k).degree - 1]);
                expect(BELL_COLOURS[solfege.indexOf(sung)], `${k.name} step ${step}`).toBe(bellColourOf(step, k));
            }
    });

    it('crown only a do with another do an octave below it on the stave: C5 in C, and no other note in any key', () => {
        const crowned = STAVE_KEYS.flatMap((k) => Array.from({ length: HIGHEST_STEP - LOWEST_STEP + 1 }, (_, i) => LOWEST_STEP + i)
            .filter((step) => bellOf(step, k) === 'do-high').map((step) => `${k.name} ${midiOfStep(step, k)}`));
        expect(crowned).toEqual(['C 72']);
        expect(bellOf(LOWEST_STEP, key('C'))).toBe('do');
    });

    it('show a note below do as the scale point it is: middle C in G is fa, not do', () => {
        expect(bellOf(-2, key('G'))).toBe('fa');
        expect(bellOf(2, key('G'))).toBe('do');
        expect(bellOf(-2, key('F'))).toBe('sol');
        expect(bellOf(1, key('F'))).toBe('do');
    });
});

describe('silent beats', () => {
    it('are one Shh a beat in both lanes: a rest written, an empty box before the end, and each beat after it in its bar', () => {
        // A rest in box 1, box 2 left empty (notes are written in boxes 3 and 4), and beats 5 to 7 fill the last bar.
        const t = write(write(tuneFrom([[MI, 1], [null, 1]]), 3, SOL, 1), 4, TI, 1);
        const lanes = lanesOf(t);
        expect(rows(lanes.rhythm)).toEqual([
            ['ta', 0, 1, false], [REST_CARD, 1, 1, false], [REST_CARD, 2, 1, false], ['ta', 3, 1, false], ['ta', 4, 1, false],
            [REST_CARD, 5, 1, false], [REST_CARD, 6, 1, false], [REST_CARD, 7, 1, false],
        ]);
        expect(lanes.bells.map((i) => i.card)).toEqual(['mi', REST_CARD, REST_CARD, 'sol', 'ti', REST_CARD, REST_CARD, REST_CARD]);
    });

    it('stay Shh for a rest of more than a beat, one card each', () => {
        const t: StaveTune = { ...NEW_TUNE, notes: [{ at: 0, beats: 1, step: FA }, { at: 1, beats: 3, step: null }] };
        expect(lanesOf(t).rhythm.map((i) => [i.card, i.at, i.beats])).toEqual([['ta', 0, 1], [REST_CARD, 1, 1], [REST_CARD, 2, 1], [REST_CARD, 3, 1]]);
    });
});

/** A tune of random notes and rests, from a seeded generator, so a failure is the same each run. */
function randomTune(seed: number): StaveTune {
    const random = seededRandom(seed);
    const rnd = (n: number) => Math.floor(random() * n);
    const time = ([2, 3, 4] as BeatsPerBar[])[rnd(3)];
    let t: StaveTune = { ...NEW_TUNE, time, tonic: STAVE_KEYS[rnd(STAVE_KEYS.length)].tonic };
    let at = 0;
    for (let i = 0, n = 1 + rnd(20); i < n; i++) {
        at += rnd(4) === 0 ? 1 : 0; // now and then a box left empty
        const step = rnd(5) === 0 ? null : LOWEST_STEP + rnd(HIGHEST_STEP - LOWEST_STEP + 1);
        const beats = 1 + rnd(4);
        t = write(t, at, step, beats);
        at += step === null ? 1 : beats;
    }
    return t;
}

describe('every tune', () => {
    const tunes = Array.from({ length: 300 }, (_, i) => randomTune(i + 1));

    it('fills each lane from its first box to the end of its last bar, card after card with no gap or overlap', () => {
        for (const t of tunes) {
            const lanes = lanesOf(t);
            expect(lanes.beats).toBe(barEndOf(t));
            for (const items of [lanes.rhythm, lanes.bells]) {
                let end = 0;
                for (const item of items) { expect(item.at).toBe(end); end += item.beats; }
                expect(end).toBe(barEndOf(t));
            }
        }
    });

    it('sounds each note once: one untied card in each lane a note, the rest of it tied, and a Shh only where nothing sounds', () => {
        for (const t of tunes) {
            const lanes = lanesOf(t);
            const notes = t.notes.filter((n) => n.step !== null);
            expect(lanes.rhythm.filter((i) => i.card !== REST_CARD && !i.tied).map((i) => i.at)).toEqual(notes.map((n) => n.at));
            expect(lanes.bells.filter((i) => i.card !== REST_CARD).map((i) => [i.at, i.beats])).toEqual(notes.map((n) => [n.at, n.beats]));
            for (const [i, item] of lanes.rhythm.entries()) if (item.tied) expect(lanes.rhythm[i - 1].card).not.toBe(REST_CARD);
            expect(lanes.rhythm.some((i) => i.card === REST_CARD && i.tied)).toBe(false);
        }
    });

    it('is only read: the tune is the same after', () => {
        for (const t of tunes.slice(0, 50)) {
            const before = JSON.stringify(t);
            lanesOf(Object.freeze({ ...t, notes: Object.freeze(t.notes.map((n) => Object.freeze({ ...n }))) }));
            expect(JSON.stringify(t)).toBe(before);
        }
    });

    it('needs only cards See Song has pictures for', () => {
        for (const t of tunes) for (const card of cardsOf(lanesOf(t))) expect(Object.hasOwn(CARD_FILES, card), card).toBe(true);
    });
});

describe('the card sounding at a beat', () => {
    const items = lanesOf(tuneFrom([[MI, 1], [FA, 3]])).rhythm; // ta, ta-a, ta (tied)

    it('is none before the first beat, and each beat\'s own card while the music lasts', () => {
        expect([-1, -0.01, Number.NaN].map((b) => itemAt(items, b))).toEqual([-1, -1, -1]);
        expect([0, 0.99, 1, 2, 2.5, 3].map((b) => itemAt(items, b))).toEqual([0, 0, 1, 1, 1, 2]);
    });

    it('is the last card from the end of the music on, and none in an empty lane', () => {
        expect([4, 10, Number.POSITIVE_INFINITY].map((b) => itemAt(items, b))).toEqual([2, 2, 2]);
        expect(itemAt([], 0)).toBe(-1);
    });

    it('agrees with a plain search on every beat of every tune', () => {
        for (let seed = 1; seed <= 60; seed++) {
            const lanes = lanesOf(randomTune(seed));
            for (const items of [lanes.rhythm, lanes.bells])
                for (let b = 0; b < lanes.beats; b += 0.5) expect(itemAt(items, b)).toBe(items.findIndex((i) => i.at <= b && b < i.at + i.beats));
        }
    });
});

describe('the cards a tune needs', () => {
    it('are each card once, in the order first shown, rhythm first', () => {
        expect(cardsOf(lanesOf(tuneFrom([[DO, 1], [RE, 2], [DO, 1], [RE, 2]])))).toEqual(['ta', 'ta-a', REST_CARD, 'do', 're']);
    });
});
