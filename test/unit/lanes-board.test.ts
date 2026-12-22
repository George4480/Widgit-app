// The lanes of a board of bells (lanesOfBoard, src/teach/lanes.ts; the lanes' layout for a tune with no bars,
// src/lanes/layout.ts). A board's music is its cards in reading order: each bell a note of the beats chosen for it. The
// lanes show them as they show a tune written on the stave, but a board has no bars: a page is eight beats and nothing
// more, and a held note's rhythm is cut and tied only where a line of the lanes ends. Tested here without a browser. What
// a frame of such a board draws is in test/unit/lanes-draw.test.ts; the stave it draws is test/unit/stave-free.test.ts.
import { describe, expect, it } from 'vitest';
import {
    FREE_BEATS_PER_PAGE, LANES_STYLES, beatsPerLine, boxRectOf, cardRectOf, lanesGeometry, pageOf, type LaneArea, type LanesGeometry,
} from '../../src/lanes/layout';
import type { PitchEvent } from '../../src/music/pitch';
import { FREE, NEW_TUNE, STAVE_KEYS, barLinesOf, boxLeft, write, type StaveKey, type StaveTune } from '../../src/notation/stave-board';
import { REST_CARD, cardsOf, lanesOf, lanesOfBoard, type LaneItem } from '../../src/teach/lanes';
import { BELL_CARDS } from '../../src/teach/pitch-cards';

type Note = readonly [number | null, number, number];
/** A board's events from [degree, octave, beats]: a null degree is a rest. */
const events = (notes: readonly Note[]): Pick<PitchEvent, 'degree' | 'octave' | 'beats'>[] => notes.map(([degree, octave, beats]) => ({ degree, octave, beats }));
const item = (at: number, beats: number, card: string, tied = false): LaneItem => ({ at, beats, card, tied });
const key = (name: string): StaveKey => STAVE_KEYS.find((k) => k.name === name)!;
const areaOf = (g: LanesGeometry, lane: 'rhythm' | 'notation' | 'pitch'): LaneArea => g.areas.find((a) => a.lane === lane)!;

describe('the cards a board of bells is shown with', () => {
    it('has each bell the card it is on the board, once, for all the beats it is held: do and the high do as they were laid', () => {
        const lanes = lanesOfBoard(events([[1, 0, 1], [2, 0, 1], [3, 0, 1], [4, 0, 1], [5, 0, 1], [6, 0, 1], [7, 0, 1], [1, 1, 1]]), 8)!;
        expect(lanes.bells.map((b) => b.card)).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high']);
        expect(lanes.bells.map((b) => b.card)).toEqual(['1:0', '2:0', '3:0', '4:0', '5:0', '6:0', '7:0', '1:1'].map((k) => BELL_CARDS.cards[k].id));
        expect(lanes.bells.map((b) => [b.at, b.beats, b.tied])).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((at) => [at, 1, false]));
        expect(lanes.beats).toBe(8);

        const held = lanesOfBoard(events([[1, 0, 2], [1, 1, 4], [1, 0, 3]]), 8)!;
        // One bell a note, however long: never a second card for a beat it is held through, and never tied.
        expect(held.bells).toEqual([item(0, 2, 'do'), item(2, 4, 'do-high'), item(6, 3, 'do')]);
        expect(held.beats).toBe(9);
    });

    it('says its rhythm as the beats are: ta for one, ta-a for two, ta-a tied to ta for three, ta-a-a-a for four', () => {
        const lanes = lanesOfBoard(events([[1, 0, 1], [2, 0, 2], [3, 0, 3], [4, 0, 4]]), 16)!;
        expect(lanes.rhythm).toEqual([
            item(0, 1, 'ta'), item(1, 2, 'ta-a'), item(3, 2, 'ta-a'), item(5, 1, 'ta', true), item(6, 4, 'ta-a-a-a'),
        ]);
        // The cards of a note fill its beats, with none over and no gap; only the first is struck.
        for (const [i, e] of events([[1, 0, 1], [2, 0, 2], [3, 0, 3], [4, 0, 4]]).entries()) {
            const from = [0, 1, 3, 6][i];
            const mine = lanes.rhythm.filter((r) => r.at >= from && r.at < from + e.beats);
            expect(mine.reduce((n, r) => n + r.beats, 0)).toBe(e.beats);
            expect(mine.map((r) => r.tied)).toEqual(mine.map((_, n) => n > 0));
        }
    });

    it('has no bars: a note held over where a bar of four would end is said whole, where a tune in 4/4 cuts and ties it', () => {
        // A minim on beats 4 and 5, counting from 1: over the middle of a line of eight.
        const board = lanesOfBoard(events([[1, 0, 1], [2, 0, 1], [3, 0, 1], [5, 0, 2], [1, 0, 1]]), 8)!;
        expect(board.rhythm.map((r) => [r.at, r.card, r.tied])).toEqual([[0, 'ta', false], [1, 'ta', false], [2, 'ta', false], [3, 'ta-a', false], [5, 'ta', false]]);
        // The same notes written on the stave in 4/4: the minim is two crotchets tied over the bar line, and the bar is filled with rests.
        let tune: StaveTune = { ...NEW_TUNE };
        [[0, -2, 1], [1, -1, 1], [2, 0, 1], [3, 2, 2], [5, -2, 1]].forEach(([at, step, beats]) => { tune = write(tune, at, step, beats); });
        const barred = lanesOf(tune);
        expect(barred.rhythm.slice(3, 5).map((r) => [r.at, r.card, r.tied])).toEqual([[3, 'ta', false], [4, 'ta', true]]);
        expect(barred.beats, 'a tune in bars ends with its bar').toBe(8);
        expect(board.beats, 'a board ends with its last card').toBe(6);
        expect(board.rhythm.some((r) => r.card === REST_CARD)).toBe(false);
    });

    it('cuts a held note\'s rhythm where a line of the lanes ends, and ties it: its bell is still one card', () => {
        const notes = events([[1, 0, 1], [2, 0, 1], [3, 0, 1], [5, 0, 2], [6, 0, 2], [1, 1, 4]]);
        // Lines of four (the grid): the minim on beats 4 and 5 is cut at the line's end; so is the note of four from beat 8.
        const four = lanesOfBoard(notes, 4)!;
        expect(four.rhythm.map((r) => [r.at, r.beats, r.card, r.tied])).toEqual([
            [0, 1, 'ta', false], [1, 1, 'ta', false], [2, 1, 'ta', false], [3, 1, 'ta', false], [4, 1, 'ta', true], [5, 2, 'ta-a', false],
            [7, 1, 'ta', false], [8, 2, 'ta-a', true], [10, 1, 'ta', true],
        ]);
        // Lines of eight (the rows): only the last note is over a line's end.
        const eight = lanesOfBoard(notes, 8)!;
        expect(eight.rhythm.map((r) => [r.at, r.beats, r.card, r.tied])).toEqual([
            [0, 1, 'ta', false], [1, 1, 'ta', false], [2, 1, 'ta', false], [3, 2, 'ta-a', false], [5, 2, 'ta-a', false],
            [7, 1, 'ta', false], [8, 2, 'ta-a', true], [10, 1, 'ta', true],
        ]);
        // The bells are the same however the lines are cut.
        expect(four.bells).toEqual(eight.bells);
        expect(four.bells).toEqual([item(0, 1, 'do'), item(1, 1, 're'), item(2, 1, 'mi'), item(3, 2, 'sol'), item(5, 2, 'la'), item(7, 4, 'do-high')]);
        expect([four.beats, eight.beats]).toEqual([11, 11]);
    });

    it('has one Shh a beat in both lanes for a rest, and ends with its last card: there is no bar to fill with rests', () => {
        const lanes = lanesOfBoard(events([[1, 0, 1], [null, 0, 2], [5, 0, 1]]), 8)!;
        expect(lanes.rhythm).toEqual([item(0, 1, 'ta'), item(1, 1, REST_CARD), item(2, 1, REST_CARD), item(3, 1, 'ta')]);
        expect(lanes.bells).toEqual([item(0, 1, 'do'), item(1, 1, REST_CARD), item(2, 1, REST_CARD), item(3, 1, 'sol')]);
        expect(lanes.beats).toBe(4);
        expect(lanesOfBoard([], 8)).toEqual({ rhythm: [], bells: [], beats: 0 });
    });

    it('is not shown where a note of the music is no bell: nothing is put in its place', () => {
        // A re an octave up: the stave could write it, but no bell card is made for it.
        expect(lanesOfBoard(events([[1, 0, 1], [2, 1, 1]]), 8)).toBeNull();
        expect(lanesOfBoard(events([[1, 2, 1]]), 8)).toBeNull();
        // A name every object has is not a bell's.
        expect(Object.hasOwn(BELL_CARDS.cards, 'constructor')).toBe(false);
    });

    it('names every picture a frame needs: its bells, its syllables, and Shh where it rests', () => {
        const lanes = lanesOfBoard(events([[1, 0, 1], [null, 0, 1], [1, 1, 3]]), 8)!;
        expect(cardsOf(lanes).sort()).toEqual(['do', 'do-high', REST_CARD, 'ta', 'ta-a'].sort());
    });
});

describe('the lanes\' layout for a tune with no bars', () => {
    it('holds eight beats a page: one line of eight in the rows, two lines of four in the grid; a page is no bar\'s length', () => {
        expect(FREE_BEATS_PER_PAGE).toBe(8);
        expect(beatsPerLine('lanes', FREE)).toBe(8);
        expect(beatsPerLine('lanesGrid', FREE)).toBe(4);
        // A tune in bars: whole bars a line, as before.
        expect([beatsPerLine('lanes', 4), beatsPerLine('lanesGrid', 4)]).toEqual([8, 4]);
        expect([beatsPerLine('lanes', 3), beatsPerLine('lanesGrid', 3)]).toEqual([6, 3]);
        expect([beatsPerLine('lanes', 2), beatsPerLine('lanesGrid', 2)]).toEqual([8, 4]);
        for (const style of LANES_STYLES) for (const k of STAVE_KEYS) {
            const g = lanesGeometry(style, 1280, 720, FREE, k);
            expect(g.layout.time, `${style}, ${k.name}`).toBe(FREE);
            expect(g.layout.perPage).toBe(8);
            expect(g.layout.perLine).toBe(beatsPerLine(style, FREE));
            expect(g.layout.lines).toBe(style === 'lanes' ? 1 : 2);
            expect(barLinesOf(g.layout)).toEqual([]);
            expect([pageOf(g.layout, 0), pageOf(g.layout, 7), pageOf(g.layout, 8), pageOf(g.layout, 16)]).toEqual([0, 0, 1, 2]);
        }
    });

    it('spaces a line\'s boxes evenly, and puts every card in the column of its beat\'s box, inside its lane', () => {
        for (const style of LANES_STYLES) for (const k of STAVE_KEYS) for (const [w, h] of [[640, 360], [1280, 720], [1920, 1080]] as const) {
            const g = lanesGeometry(style, w, h, FREE, k);
            const what = `${style}, ${k.name}, ${w}×${h}`;
            const per = g.layout.perLine;
            const step = boxLeft(g.layout, 1) - boxLeft(g.layout, 0);
            for (let i = 1; i + 1 < per; i++) expect(boxLeft(g.layout, i + 1) - boxLeft(g.layout, i), what).toBeCloseTo(step, 9);
            for (const lane of ['rhythm', 'pitch'] as const) for (let beat = 0; beat < 8; beat++) {
                const area = areaOf(g, lane);
                const card = cardRectOf(g, area, beat), box = boxRectOf(g, areaOf(g, 'notation'), beat);
                if (style === 'lanes') expect(card.x + card.width / 2, `${what}: ${lane} at ${beat}`).toBeCloseTo(box.x + box.width / 2, 6);
                expect(card.x, `${what}: ${lane} at ${beat}`).toBeGreaterThanOrEqual(area.rect.x);
                expect(card.x + card.width).toBeLessThanOrEqual(area.rect.x + area.rect.width + 1e-6);
                expect(card.y).toBeGreaterThanOrEqual(area.rect.y);
                expect(card.y + card.height).toBeLessThanOrEqual(area.rect.y + area.rect.height + 1e-6);
            }
        }
    });

    it('draws its cards no smaller than those of a tune in 4/4 in the same key, which keeps room for a time signature and a bar line', () => {
        for (const style of LANES_STYLES) for (const k of STAVE_KEYS) for (const [w, h] of [[640, 360], [1280, 720]] as const) {
            const free = lanesGeometry(style, w, h, FREE, k), barred = lanesGeometry(style, w, h, 4, k);
            const side = (g: LanesGeometry) => areaOf(g, 'rhythm').cards!.side;
            expect(side(free), `${style}, ${k.name}, ${w}×${h}`).toBeGreaterThanOrEqual(side(barred) - 1e-9);
            expect(side(free)).toBe(areaOf(free, 'pitch').cards!.side);
            // At least an eighth of the frame high, as the cards of a tune in bars are.
            expect(side(free)).toBeGreaterThanOrEqual(h / 8);
        }
    });

    it('is the key the board is written in, B flat with its two flats among them', () => {
        const g = lanesGeometry('lanes', 1280, 720, FREE, key('B♭'));
        expect(g.layout.key).toBe(key('B♭'));
        // The key signature takes room before the first box, so the boxes of B flat start further in than C's.
        expect(g.layout.firstBox).toBeGreaterThan(lanesGeometry('lanes', 1280, 720, FREE, key('C')).layout.firstBox);
    });
});
