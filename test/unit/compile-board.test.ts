// Timing a board made from cards (src/teach/compile-board.ts): the reading order, the times from the tempo, the two
// tracks, and that the result is an ordinary project the loader opens.
import { describe, expect, it } from 'vitest';
import { AssetStore } from '../../src/assets';
import { SAMPLE_RATE } from '../../src/audio/synth';
import { WAV_HEADER_BYTES } from '../../src/audio/wav.mjs';
import { shapeOf } from '../../src/music/rhythm';
import { defaultStyle, loadProject, migrate, type ProjectModel } from '../../src/project';
import { FRUIT_CARDS } from '../../src/teach/cards';
import { BoardError, compileBoard, readingOrder, type BoardPage } from '../../src/teach/compile-board';
import { INSTRUMENTS } from '../../src/teach/instruments';
import { CARD_BEATS, CARD_LENGTH, RHYTHM_RESOURCES, SYLLABLE_RESOURCES } from '../../src/teach/resource-sets';

const PIC = 'data:image/jpeg;base64,/9j/4AAQ';
const T = (x: number, y: number, card?: string) => ({ x, y, width: 150, height: 150, picture: `${PIC}${card ?? 'own'}`, ...(card ? { card } : {}) });
const page = (...tiles: ReturnType<typeof T>[]): BoardPage => ({ width: 794, height: 1123, tiles });
const board = (pages: BoardPage[], over: Partial<Parameters<typeof compileBoard>[0]> = {}) => compileBoard({ title: 'My board', pages, tempo: 60, instrument: 'clap', ...over });

// The three lanes are the style a video starts in where they can show its board (the owner, 23 December 2026). A rhythm
// board has no pitches for the stave and the bells, so it starts as it always did (src/teach/board-lanes.ts).
describe('the style a rhythm board\'s video starts in', () => {
    it('is the conveyor, and the lanes cannot show it, with nothing to say of them', () => {
        const made = board([page(T(0, 0, Object.values(FRUIT_CARDS.cards)[0].id))]);
        expect(made.project.styleConfig).toEqual(defaultStyle());
        expect(made.lanes).toEqual({ ok: false, why: '' });
        expect(made.project.resources?.[0]).toMatchObject({ kind: 'rhythm' });
    });
});

describe('what a card means in time', () => {
    it('the table agrees with the card set: each card is one beat of the shape it is keyed by', () => {
        for (const card of Object.values(FRUIT_CARDS.cards)) {
            const key = shapeOf({ beats: 1, onsets: CARD_BEATS[card.id] });
            expect(FRUIT_CARDS.cards[key]?.id, card.id).toBe(card.id);
        }
        expect(Object.keys(CARD_BEATS).sort()).toEqual([...RHYTHM_RESOURCES.cards, ...SYLLABLE_RESOURCES.cards].map((c) => c.id).sort());
    });
    it('a syllable card says where its sounds fall: the same shape as its fruit twin where there is one, and a held note for ta-a and ta-a-a-a', () => {
        expect(CARD_BEATS.ta).toEqual(CARD_BEATS.beet);
        expect(CARD_BEATS['ta-di']).toEqual(CARD_BEATS.cherry);
        expect(CARD_BEATS['ta-ka-di-mi']).toEqual(CARD_BEATS.avocado);
        expect(CARD_BEATS['ta-ka-di']).toEqual([[0, 1], [1, 4], [1, 2]]);
        expect(CARD_BEATS['ta-di-mi']).toEqual([[0, 1], [1, 2], [3, 4]]);
        expect(CARD_BEATS['ta-mi']).toEqual([[0, 1], [3, 4]]);
        expect([CARD_LENGTH['ta-a'], CARD_LENGTH['ta-a-a-a'], CARD_LENGTH.ta]).toEqual([2, 4, undefined]);
    });
});

describe('readingOrder', () => {
    it('is rows from the top, each left to right, whatever order the tiles are held in', () => {
        const tiles = [T(400, 200), T(0, 0), T(200, 5), T(0, 200), T(400, 0)];
        expect(readingOrder(tiles)).toEqual([1, 2, 4, 3, 0]);
    });
    it('treats a nudged tile as still in its row, and an empty page as nothing', () => {
        expect(readingOrder([T(300, 40), T(0, 0)])).toEqual([1, 0]);
        expect(readingOrder([])).toEqual([]);
    });
});

describe('compileBoard', () => {
    const p = page(T(0, 0, 'beet'), T(200, 0, 'cherry'), T(400, 0, 'pineapple'), T(600, 0, 'avocado'), T(0, 200, 'shh'));
    const made = board([p]);

    it('makes a step for each card in reading order, each one beat after a four-beat count-in, ending where the next begins', () => {
        const steps = made.project.globalSequence ?? [];
        expect(made.timed).toBe(5);
        expect(made.skipped).toBe(0);
        const times = made.project.timings ?? [];
        expect(times).toHaveLength(5);
        times.forEach((t, i) => {
            expect(t.st).toBeCloseTo(4 + i, 9);          // 60 bpm: a second a beat
            expect(t.et).toBeCloseTo(5 + i, 9);
        });
        expect(steps.length).toBe(5);
    });

    it('a different tempo changes the times and nothing about which card or step', () => {
        const fast = board([p], { tempo: 120 });
        expect(fast.project.timings?.[0].st).toBeCloseTo(2, 9);
        expect(fast.project.timings?.[4].et).toBeCloseTo(4.5, 9);
        expect(fast.project.globalSequence).toEqual(made.project.globalSequence);
        expect(fast.seconds).toBeLessThan(made.seconds);
    });

    it('the instrument changes the Full track and not the Backing track (the clicks)', () => {
        const wood = board([p], { instrument: 'woodblock' });
        expect(Buffer.from(wood.backing).equals(Buffer.from(made.backing))).toBe(true);
        expect(Buffer.from(wood.full).equals(Buffer.from(made.full))).toBe(false);
        for (const i of INSTRUMENTS) expect(board([p], { instrument: i.id }).full.length).toBe(made.full.length);
    });

    it('both tracks last as long as the board, and the Full track is louder than the clicks alone', () => {
        const frames = Math.round(made.seconds * SAMPLE_RATE);
        expect(made.backing.length).toBe(WAV_HEADER_BYTES + frames * 2);
        expect(made.full.length).toBe(made.backing.length);
        const energy = (b: Uint8Array) => { const v = new DataView(b.buffer, b.byteOffset); let e = 0; for (let o = WAV_HEADER_BYTES; o + 1 < b.length; o += 2) e += Math.abs(v.getInt16(o, true)); return e; };
        expect(energy(made.full)).toBeGreaterThan(energy(made.backing));
    });

    it('goes across pages in order, and a tile that is not a card is kept but not timed', () => {
        const two = board([page(T(0, 0, 'beet'), T(200, 0)), page(T(0, 0, 'shh'))]);
        expect(two.timed).toBe(2);
        expect(two.skipped).toBe(1);
        expect(two.project.pages).toHaveLength(2);
        expect(two.project.pages[0].symbols).toHaveLength(2);
        expect(two.project.timings).toHaveLength(2);
    });

    it('is an ordinary project: it migrates cleanly and opens through the loader with nothing repaired', async () => {
        const migrated = migrate(made.project);
        expect(migrated.ok).toBe(true);
        expect(migrated.issues).toEqual([]);
        const seen: ProjectModel[] = [];
        const outcome = await loadProject({ json: made.project }, new AssetStore(), { prepare: async (m) => m, commit: (m) => { seen.push(m); } });
        expect(outcome.ok).toBe(true);
        expect(outcome.ok && outcome.issues).toEqual([]);
        expect(seen).toHaveLength(1);
    });

    it('the same board gives the same bytes', () => {
        expect(JSON.stringify(board([p]).project)).toBe(JSON.stringify(made.project));
        expect(Buffer.from(board([p]).full).equals(Buffer.from(made.full))).toBe(true);
    });

    it('says what is wrong: no cards, too many, a bad tempo, an unknown instrument', () => {
        expect(() => board([page()])).toThrow(BoardError);
        expect(() => board([page(T(0, 0))])).toThrow(/at least one card/);
        const many = page(...Array.from({ length: 65 }, (_, i) => T(i, 0, 'beet')));
        expect(() => board([many])).toThrow(/up to 64/);
        expect(() => board([p], { tempo: 10 })).toThrow(BoardError);
        expect(() => board([p], { tempo: 500 })).toThrow(BoardError);
        expect(() => board([p], { instrument: 'kazoo' })).toThrow(/no instrument/);
        expect(() => board([p], { instrument: '__proto__' })).toThrow(BoardError);
    });
});

describe('compileBoard made again: the marks on the video go with their cards (KD83)', () => {
    // Beet, Cherry, Pineapple, Avocado in a row, Shh below: steps 0 to 4 in reading order.
    const p = page(T(0, 0, 'beet'), T(200, 0, 'cherry'), T(400, 0, 'pineapple'), T(600, 0, 'avocado'), T(0, 200, 'shh'));
    const at = (tile: number) => ({ page: 0, tile });
    const inReading = [at(0), at(1), at(2), at(3), at(4)];
    const none = { entries: [-1, -1, -1], starts: [0, 0, 0], ends: [-1, -1, -1], loopStart: -1, loopEnd: -1 };
    const marks = (over: Partial<NonNullable<Parameters<typeof compileBoard>[0]['marks']>> = {}) => ({
        round: { start: -1, end: -1 }, canon: none, order: inReading, list: inReading, ...over,
    });
    const style = (made: ReturnType<typeof board>) => made.project.styleConfig;

    it('without marks, as made from the board: no round loop, and nothing cleared', () => {
        const made = board([p]);
        expect(made.project.round).toEqual({ start: -1, end: -1 });
        expect(made.cleared).toEqual([]);
    });

    it('made again from the same board, the round loop and the canon\'s marks stay on their cards', () => {
        const canon = { entries: [2, 3, -1], starts: [1, 0, 0], ends: [3, -1, -1], loopStart: 2, loopEnd: 4 };
        const made = board([p], { marks: marks({ round: { start: 1, end: 3 }, canon }) });
        expect(made.project.round).toEqual({ start: 1, end: 3 });
        expect(style(made)).toMatchObject({ canonEntries: [2, 3, -1], canonStarts: [1, 0, 0], canonEnds: [3, -1, -1], canonLoopStart: 2, canonLoopEnd: 4 });
        expect(made.cleared).toEqual([]);
    });

    it('made again from a video in another order, each mark follows its card to the card\'s place on the board', () => {
        // The video played Avocado, Beet, Cherry, Pineapple, Shh: the loop from Beet (1) to Pineapple (3), voice 2 in on Cherry (2).
        const order = [at(3), at(0), at(1), at(2), at(4)];
        const made = board([p], { marks: marks({ round: { start: 1, end: 3 }, order, list: order, canon: { ...none, entries: [2, -1, -1] } }) });
        expect(made.project.round).toEqual({ start: 0, end: 2 });
        expect(style(made).canonEntries).toEqual([1, -1, -1]);
        expect(made.cleared).toEqual([]);
    });

    it('a mark that the board\'s order puts out of order is cleared, never moved onto another card, and said', () => {
        // The video played Beet, Pineapple, Cherry, ...: the loop from Pineapple (1) to Cherry (2) runs backwards on the board.
        const order = [at(0), at(2), at(1), at(3), at(4)];
        const made = board([p], { marks: marks({ round: { start: 1, end: 2 }, order }) });
        expect(made.project.round).toEqual({ start: -1, end: -1 });
        expect(made.cleared).toEqual([{ mark: 'round', why: 'order' }]);
    });

    it('a mark on a tile that is no card of the board, or on no tile, is cleared and said', () => {
        const withOwn = page(T(0, 0, 'beet'), T(200, 0), T(400, 0, 'cherry'));
        // The video's steps: Beet, the picture of its own, Cherry. Only the cards are steps now, so its loop end has gone.
        const order = [at(0), at(1), at(2)];
        const made = board([withOwn], { marks: marks({ round: { start: 0, end: 1 }, order, list: order, canon: { ...none, entries: [2, -1, -1] } }) });
        expect(made.project.round).toEqual({ start: -1, end: -1 });
        expect(style(made).canonEntries, 'voice 2 still comes in on Cherry, now the second step').toEqual([1, -1, -1]);
        expect(made.cleared).toEqual([{ mark: 'round', why: 'removed' }]);
        const lost = board([p], { marks: marks({ round: { start: 0, end: 2 }, order: [at(0), at(1), null, at(3), at(4)] }) });
        expect(lost.project.round).toEqual({ start: -1, end: -1 });
        expect(lost.cleared).toEqual([{ mark: 'round', why: 'removed' }]);
        // A mark on no tile is never put on a card, not even the first one, when that card is not in the video.
        const first = board([p], { marks: marks({ round: { start: 0, end: 2 }, order: [null, at(1), at(2), at(3), at(4)] }) });
        expect(first.project.round).toEqual({ start: -1, end: -1 });
        expect(first.cleared).toEqual([{ mark: 'round', why: 'removed' }]);
    });

    it('a canon entry whose card has gone is cleared and said, as an edit clears it', () => {
        const list = [at(0), at(1), at(2), null, at(4)];
        const made = board([p], { marks: marks({ list, canon: { ...none, entries: [1, 3, -1] } }) });
        expect(style(made).canonEntries).toEqual([1, -1, -1]);
        expect(made.cleared).toEqual([{ mark: 'entry', voice: 3, why: 'removed' }]);
    });

    it('the marks are kept with what else the video carries, and the project opens cleanly', async () => {
        const made = board([p], { marks: marks({ round: { start: 1, end: 3 } }) });
        const migrated = migrate(made.project);
        expect(migrated.ok && migrated.issues).toEqual([]);
    });
});

describe('compileBoard with the syllable cards', () => {
    it('ta-a lasts two beats and ta-a-a-a four, the others one, each ending where the next begins', () => {
        const made = board([page(T(0, 0, 'ta'), T(200, 0, 'ta-a'), T(400, 0, 'ta-a-a-a'), T(600, 0, 'ta-ka-di'))]);
        expect(made.timed).toBe(4);
        expect(made.project.timings?.map((t) => [t.st, t.et])).toEqual([[4, 5], [5, 7], [7, 11], [11, 12]]);
    });
    it('the sounds of a syllable card fall where it says (ta-mi: on the beat and on its last quarter)', () => {
        const mi = board([page(T(0, 0, 'ta-mi'))], { tempo: 60 }), ta = board([page(T(0, 0, 'ta'))], { tempo: 60 });
        const e = (b: Uint8Array) => { const v = new DataView(b.buffer, b.byteOffset); const at = (s: number) => { let m = 0; for (let o = WAV_HEADER_BYTES + Math.floor(s * SAMPLE_RATE) * 2; o < WAV_HEADER_BYTES + Math.floor((s + 0.04) * SAMPLE_RATE) * 2; o += 2) m = Math.max(m, Math.abs(v.getInt16(o, true))); return m; }; return at; };
        // a second a beat after the four-beat count-in: ta-mi has a sound at 4 s and at 4.75 s, ta only at 4 s
        expect(e(mi.full)(4.75)).toBeGreaterThan(e(mi.backing)(4.75) * 2);
        expect(e(ta.full)(4.75)).toBeLessThanOrEqual(e(ta.backing)(4.75) * 1.2 + 50);
    });
});
