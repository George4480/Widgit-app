// A piece on paper (src/ensemble/paper.ts): which sheets there are, and in what order; that every beat of the piece is on
// them once, in order, on lines of whole bars that are the same bars for every group; that nothing on a sheet is outside
// its edges, over something else or too small to read; what is at the head of each; what is said under a part that has
// finished before the piece has; and the pictures they need before the first is drawn.
//
// The lanes themselves are tested with their drawing (test/unit/lanes-parts.test.ts). Here each time they are asked for is
// recorded, with what was asked and where on the sheet, and they are drawn, so that the pictures they want are known.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { frameOf } from '../../src/ensemble/frame';
import { cardsOfPaper, drawSheet, sheetsOf, type Sheet } from '../../src/ensemble/paper';
import { INK, RULER, STATES, drawHeading, drawParts, partHue, partsGeometryOf, washOf, type PartsFrame, type Picture } from '../../src/lanes/draw';
import { CARD, TIE_ROOM, TIMES_ROOM, boundaryOf, columnOf } from '../../src/lanes/layout';
import { ARRANGEMENT_LIMITS, lengthOf, parseArrangement, placementOf, versionOf, type Arrangement, type Part } from '../../src/music/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { duplicatePart, setShown, setTempo, setWhenShorter, type Edit } from '../../src/teach/arrangement-edit';
import { songArrangement } from '../../src/teach/arrangement-song';
import { recorder, type Call } from './recording-context';

// The stave and the line are drawn with Path2D, which node has not got: what they are asked to draw is only recorded.
vi.mock('../../src/notation/stave-page', async (real) => ({
    ...await real<typeof import('../../src/notation/stave-page')>(),
    paintScene: vi.fn(),
}));
vi.mock('../../src/notation/rhythm-line', async (real) => ({
    ...await real<typeof import('../../src/notation/rhythm-line')>(),
    paintLine: vi.fn(),
}));
// The lanes and a part's heading are drawn as they are, and each time stands among the context's calls, in its place.
vi.mock('../../src/lanes/draw', async (real) => {
    const m = await real<typeof import('../../src/lanes/draw')>();
    type Marked = { lanes: (w: number, h: number, frame: unknown) => void; heading: (...what: unknown[]) => void };
    return {
        ...m,
        drawParts: vi.fn((...[ctx, w, h, frame]: Parameters<typeof m.drawParts>) => { (ctx as unknown as Marked).lanes(w, h, frame); m.drawParts(ctx, w, h, frame); }),
        drawHeading: vi.fn((...[ctx, ...what]: Parameters<typeof m.drawHeading>) => { (ctx as unknown as Marked).heading(...what); m.drawHeading(ctx, ...what); }),
    };
});
beforeEach(() => { vi.mocked(drawParts).mockClear(); vi.mocked(drawHeading).mockClear(); });

const done = (edit: Edit): Arrangement => { if (edit.ok === false) throw new Error(edit.why); return edit.arr; };
/** The tests' example: a drum on one line that repeats, a tune on the stave, bells that come in on beat 5, and fruit that has finished after beat 4. */
const PIECE = demoArrangement();
const [DRUM, TUNE, BELLS, FRUIT] = PIECE.parts;
/** The page's own example: five parts, 64 beats. */
const SONG = songArrangement();

/** A piece of parts brought together here, as a file of it would be read: one that no piece may be is refused. It is as fast as a piece may be, so that it may have the most beats. */
const piece = (time: number | null, parts: readonly Part[], ends?: number, title = 'A piece'): Arrangement => (
    parseArrangement({ version: versionOf({ parts }), id: 'a-piece', title, tempo: 160, countIn: 4, time, beat: true, parts, ...(ends === undefined ? {} : { ends }) }));
/** A part of the example under another name, coming in on beat `at` (0 is the first) and doing what is said when its music has ended. */
const as = (part: Part, i: number, at = 0, whenShorter: Part['entry']['whenShorter'] = 'ostinato', name = `${part.name} ${i + 1}`): Part => ({ ...part, id: `part-${i + 1}`, name, entry: { at, whenShorter } });
/** A piece of `beats` beats with `count` parts of cards, each of which repeats to its end. */
const filled = (time: number | null, beats: number, count: number): Arrangement => piece(time, Array.from({ length: count }, (_, i) => as(FRUIT, i)), beats);

const PAPER = { long: 1123, short: 794, edge: 38, heading: 68 } as const;
const picture = (name: string): Picture => ({ image: { name } as unknown as CanvasImageSource, width: 640, height: 640 });
const LOOK = { background: '#ffffff', card: (id: string) => picture(`card:${id}`), icon: (section: string) => picture(`icon:${section}`), everyone: picture('everyone'), tempo: picture('tempo') };

interface Placed extends Call { readonly x: number; readonly y: number }
interface Line { readonly at: number; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly frame: PartsFrame }
interface Drawn { readonly calls: readonly Placed[]; readonly lines: readonly Line[]; readonly cards: readonly string[]; readonly pictures: readonly string[] }
/** A sheet, drawn: every call it made, with how far from the sheet's corner its context had been moved; each line of lanes, and where; and the cards. */
function drawn(arr: Arrangement, sheet: Sheet): Drawn {
    const r = recorder(), nameOf = (image: unknown) => (image as { name: string }).name;
    drawSheet(r.ctx, arr, sheet, LOOK);
    expect([r.open(), r.unmatched()], 'every state that was saved is put back').toEqual([0, 0]);
    let from = { x: 0, y: 0 };
    const held: { x: number; y: number }[] = [];
    const calls = r.calls.map((c): Placed => {
        if (c.name === 'save') held.push(from);
        else if (c.name === 'restore') from = held.pop()!;
        else if (c.name === 'translate') from = { x: from.x + (c.args[0] as number), y: from.y + (c.args[1] as number) };
        return { ...c, ...from };
    });
    const pictures = calls.filter((c) => c.name === 'drawImage').map((c) => nameOf(c.args[0]));
    return {
        calls,
        lines: calls.flatMap((c, at) => (c.name === 'lanes' ? [{ at, x: c.x, y: c.y, w: c.args[0] as number, h: c.args[1] as number, frame: c.args[2] as PartsFrame }] : [])),
        cards: pictures.filter((name) => name.startsWith('card:')).map((name) => name.slice(5)),
        pictures,
    };
}
/** The words written on a sheet between two of its calls: what they say, where on the sheet, how large, and how strong. */
const wordsOf = (d: Drawn, from = 0, to = d.calls.length) => d.calls.slice(from, to).filter((c) => c.name === 'fillText').map((c) => ({
    said: String(c.args[0]), x: c.x + (c.args[1] as number), y: c.y + (c.args[2] as number), px: Number(/([\d.]+)px/.exec(String(c.state.font))![1]), align: c.state.textAlign, alpha: c.state.globalAlpha,
}));
/** What is written before the first line of lanes: the sheet's heading. */
const headOf = (d: Drawn) => wordsOf(d, 0, d.lines[0].at);
/** What is written after everything of the last line of lanes: what is said under a part that is over. */
const footOf = (d: Drawn) => {
    // The strip is painted after the last line's own state has been put back: the last two fills of a rectangle are its double line.
    const last = d.lines.at(-1)!, end = d.calls.findIndex((c, i) => i > last.at && c.name === 'restore' && c.y !== last.y);
    return { words: wordsOf(d, end), fills: d.calls.slice(end).filter((c) => c.name === 'fillRect').map((c) => { const [x, y, w, h] = c.args as number[]; return { x: c.x + x, y: c.y + y, w, h, style: c.state.fillStyle }; }) };
};
/** The sheets of one part, by its place, or of the score (null), among a piece's. */
const own = (sheets: readonly Sheet[], of: number | null) => sheets.filter((s) => s.of === of);

describe('which sheets a piece has', () => {
    it('the score\'s, and then every part\'s in the lanes\' order, each one\'s pages together and in order', () => {
        expect(sheetsOf(PIECE, null).map((s) => [s.of, s.page, s.pages])).toEqual([[null, 0, 1], [0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 0, 1]]);
        expect(sheetsOf(SONG, null).map((s) => [s.of, s.page, s.pages])).toEqual([[null, 0, 2], [null, 1, 2], [0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 0, 1], [4, 0, 1]]);
    });
    it('one part\'s are its own alone, and the same that the whole piece has for it', () => {
        for (const arr of [PIECE, SONG]) for (const [i, { id }] of arr.parts.entries()) expect(sheetsOf(arr, id)).toEqual(own(sheetsOf(arr, null), i));
    });
    it('a piece of one part has no score, which would be the same', () => {
        const alone = piece(4, [BELLS]);
        expect(sheetsOf(alone, null).map((s) => s.of)).toEqual([0]);
        expect(sheetsOf(alone, null)).toEqual(sheetsOf(alone, BELLS.id));
    });
    it('each is A4: the score the wide way up, a part the tall way', () => {
        for (const s of sheetsOf(SONG, null)) expect([s.width, s.height]).toEqual(s.of === null ? [PAPER.long, PAPER.short] : [PAPER.short, PAPER.long]);
    });
});

// As they were looked at on 31 December 2026, printed size: these are the pages that were judged to read well.
describe('how a piece is set out', () => {
    const cut = (s: Sheet) => `${s.beats} beats a line, ${s.lines} of them on ${s.pages} of ${s.perPage}, ${s.band.toFixed(0)} high`;
    const settings = (arr: Arrangement) => sheetsOf(arr, null).filter((s) => s.page === 0).map((s) => `${s.of === null ? 'score' : arr.parts[s.of].name}: ${cut(s)}`);
    it('the song: its score on two sheets of two lines, and each group\'s part on one', () => {
        expect(settings(SONG)).toEqual([
            'score: 16 beats a line, 4 of them on 2 of 2, 58 high',
            'Melody: 8 beats a line, 8 of them on 1 of 8, 84 high',
            'Notes: 8 beats a line, 8 of them on 1 of 8, 84 high',
            'Chords: 8 beats a line, 8 of them on 1 of 8, 84 high',
            'Claps: 8 beats a line, 4 of them on 1 of 4, 108 high',
            'Stamps: 8 beats a line, 8 of them on 1 of 8, 84 high',
        ]);
    });
    it('a short piece is large: two bars of it, a bar to a line for each group', () => {
        expect(settings(PIECE)).toEqual([
            'score: 8 beats a line, 1 of them on 1 of 1, 142 high',
            ...['Drum', 'Tune', 'Bells'].map((name) => `${name}: 4 beats a line, 2 of them on 1 of 2, 215 high`),
            'Fruit: 4 beats a line, 1 of them on 1 of 1, 215 high',
        ]);
    });
    it('eight parts, five minutes, two beats: nothing is too long or too short to be set out', () => {
        expect(settings(filled(4, 64, 8))[0]).toBe('score: 16 beats a line, 4 of them on 4 of 1, 71 high');
        expect(settings(filled(4, 796, 8)).slice(0, 2)).toEqual(['score: 16 beats a line, 50 of them on 50 of 1, 71 high', 'Fruit 1: 8 beats a line, 100 of them on 13 of 8, 84 high']);
        expect(settings(filled(2, 2, 1))).toEqual(['Fruit 1: 2 beats a line, 1 of them on 1 of 1, 431 high']);
        expect(settings(filled(null, 1, 2))).toEqual(['score: 1 beats a line, 1 of them on 1 of 1, 281 high', 'Fruit 1: 1 beats a line, 1 of them on 1 of 1, 757 high', 'Fruit 2: 1 beats a line, 1 of them on 1 of 1, 757 high']);
    });
});

describe('at every length, in every time and with every number of parts', () => {
    const TIMES = [1, 2, 3, 4, 5, 6, 7, 8, null] as const;
    /** The most beats a piece may have, after its count-in: five minutes of them. */
    const LONGEST = ARRANGEMENT_LIMITS.beats.max - 4;
    /** Every piece that is tried: short ones of every length, and longer ones up to the longest a piece may be. */
    function* pieces(): Generator<readonly [name: string, arr: Arrangement]> {
        for (const time of TIMES) for (const count of [1, 2, 3, 5, 8, 16]) for (const bars of [...Array.from({ length: 26 }, (_, i) => i + 1), 40, 77, Math.floor(LONGEST / (time ?? 1))]) {
            const beats = bars * (time ?? 1);
            if (beats <= LONGEST) yield [`${count} parts, ${beats} beats, ${time ?? 'no'} in a bar`, filled(time, beats, count)];
        }
    }
    it('every beat is on a line; no line is empty, and no sheet; a line is whole bars, and the same bars for every group', () => {
        let tried = 0;
        for (const [name, arr] of pieces()) {
            const all = sheetsOf(arr, null), beats = lengthOf(arr);
            const wrong: string[] = [];
            for (const s of all) {
                const full = s.lines * s.beats >= beats && (s.lines - 1) * s.beats < beats;
                const pages = s.pages * s.perPage >= s.lines && (s.pages - 1) * s.perPage < s.lines && s.page >= 0 && s.page < s.pages;
                if (!full) wrong.push(`${s.lines} lines of ${s.beats}`);
                if (!pages) wrong.push(`${s.lines} lines on ${s.pages} pages of ${s.perPage}`);
                if (s.beats % (arr.time ?? 1) !== 0) wrong.push(`${s.beats} beats a line`);
                if (s.over) wrong.push('said to be over early');
            }
            if (new Set(all.filter((s) => s.of !== null).map((s) => s.beats)).size !== 1) wrong.push('two groups have different bars on a line');
            if (wrong.length > 0) expect.fail(`${name}: ${wrong.join('; ')}`);
            tried++;
        }
        expect(tried).toBeGreaterThan(1200);
    });
    it('no lane is lower than can be read at arm\'s length, but where a sheet\'s width leaves a beat no more; nor is anything on it written smaller', () => {
        for (const [name, arr] of pieces()) for (const s of sheetsOf(arr, null)) {
            // 22 millimetres for a group round one sheet, and 15 for a score: 82 and 56 pixels.
            const least = s.of === null ? 56 : 82, writing = s.of === null ? 0.86 : 0.9;
            // Two things alone make a lane lower: beats so many on the line that it is higher than they are wide already; and,
            // in a score, so many parts that one line of them fills the sheet, from under its heading to its edge.
            const wide = (s.width - 2 * PAPER.edge) / s.beats, lanes = s.of === null ? arr.parts.length : 1;
            const fills = s.of === null && s.perPage === 1 && lanes * s.band + 34 * s.marks > s.height - 2 * PAPER.edge - 80;
            if (s.band < Math.min(least, 0.95 * wide) - 1e-9 && !fills) expect.fail(`${name}: lanes ${s.band.toFixed(1)} high, ${s.beats} beats a line`);
            if (s.marks < writing) expect.fail(`${name}: marks ${s.marks}`);
        }
    });
});

describe('what is on a sheet', () => {
    const waits = piece(4, [as(DRUM, 0), as(TUNE, 1, 8, 'once'), as(BELLS, 2, 12), as(FRUIT, 3, 3, 'once')], 64);
    const PIECES: readonly (readonly [string, Arrangement])[] = [
        ['the example', PIECE], ['the song', SONG], ['one part', piece(4, [BELLS])], ['with waits, and two that are over', waits],
        ['no bars', piece(null, [as(FRUIT, 0), as(BELLS, 1, 3)], 21)], ['in threes', piece(3, [as(FRUIT, 0), as(DRUM, 1, 6, 'once')], 60)], ['eight parts and 400 beats', filled(4, 400, 8)],
    ];
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

    for (const [name, arr] of PIECES) {
        it(`${name}: its lines, each once and in order, are the page's own lanes with nothing lit, as wide as the sheet inside its edges, one under another`, () => {
            const sheets = sheetsOf(arr, null);
            for (const of of [null, ...arr.parts.keys()]) {
                const pages: number[] = [];
                for (const sheet of own(sheets, of)) {
                    const d = drawn(arr, sheet);
                    expect(d.lines.length).toBeGreaterThan(0);
                    expect(d.lines.length).toBeLessThanOrEqual(sheet.perPage);
                    // White paper first, from corner to corner.
                    const first = d.calls.find((c) => c.name === 'fillRect')!;
                    expect([first.x, first.y, ...first.args, first.state.fillStyle]).toEqual([0, 0, 0, 0, sheet.width, sheet.height, '#ffffff']);
                    let foot = PAPER.edge;
                    for (const { at, x, y, w, h, frame } of d.lines) {
                        pages.push(frame.page!);
                        expect([x, w], 'as wide as the sheet inside its edges').toEqual([PAPER.edge, sheet.width - 2 * PAPER.edge]);
                        expect(y).toBeGreaterThan(foot);
                        foot = y + h;
                        // And cut to that: nothing of it is drawn over the line beside it.
                        expect(d.calls[at].state.clips).toEqual([[{ op: 'rect', args: [0, 0, w, h] }]]);
                        // The lanes are the page's own, before its first beat: nothing is lit, and nothing is past.
                        const whole = frameOf(arr, -1, LOOK, frame.fit);
                        expect(frame).toMatchObject({ beat: -1, printed: true, time: arr.time, beats: lengthOf(arr) });
                        expect(frame.over ?? false).toBe(false);
                        const plain = (lanes: PartsFrame['lanes']) => JSON.parse(JSON.stringify(lanes));
                        expect(plain(frame.lanes)).toEqual(plain(of === null ? whole.lanes : [whole.lanes[of]]));
                        // The lanes and the ruler over them fill the line: no less, so that the paper is used, and no more, so that nothing is cut off.
                        const g = partsGeometryOf(w, h, frame);
                        expect(near(g.span.top, g.ruler) && near(g.span.bottom, h), `${g.span.top} to ${g.span.bottom} of ${h}, under ${g.ruler}`).toBe(true);
                        expect([g.layout.perLine, g.headSize > 0]).toEqual([sheet.beats, of === null]);
                        // The last beat's column is inside it too.
                        const last = columnOf(g, g.areas[0], sheet.beats - 1);
                        expect(last.x + last.width).toBeLessThanOrEqual(w);
                    }
                    const under = footOf(d).fills.map((f) => f.y + f.h);
                    expect(Math.max(foot, ...under), 'and the last ends above the sheet\'s edge').toBeLessThanOrEqual(sheet.height - PAPER.edge + 1e-6);
                }
                if (pages.length === 0) { expect([of, arr.parts.length]).toEqual([null, 1]); continue; }
                expect(pages, `the lines of ${of === null ? 'the score' : arr.parts[of].name}`).toEqual(Array.from({ length: pages.length }, (_, i) => i));
                const reach = of === null ? lengthOf(arr) : placementOf(arr, arr.parts[of]).to, { beats } = own(sheets, of)[0];
                expect(pages.length, 'as many as what it shows is long').toBe(Math.ceil(reach / beats));
            }
        });
        it(`${name}: the pictures to load first are all the cards that are drawn on its sheets, and no others`, () => {
            for (const part of [null, ...arr.parts.map((p) => p.id)]) {
                const sheets = sheetsOf(arr, part), said = cardsOfPaper(arr, sheets), on = new Set(sheets.flatMap((s) => drawn(arr, s).cards));
                expect([...said].sort()).toEqual([...on].sort());
                expect(new Set(said).size).toBe(said.length);
            }
        });
    }
    it('one part\'s pictures are its own alone, and a tune on the stave has none', () => {
        expect(cardsOfPaper(PIECE, sheetsOf(PIECE, TUNE.id))).toEqual([]);
        expect(cardsOfPaper(PIECE, sheetsOf(PIECE, BELLS.id)).sort()).toEqual(['do', 'sol']);
        const cards = done(duplicatePart(done(setShown(PIECE, DRUM.id, { as: 'cards', set: 'syllables' })), BELLS.id));
        expect(cardsOfPaper(cards, sheetsOf(cards, DRUM.id)).length).toBeGreaterThan(0);
    });
    it('the ruler and the count over a wait are written as large as is said, however low the lanes are', () => {
        for (const sheet of sheetsOf(waits, null)) {
            const d = drawn(waits, sheet), from = d.lines[0].at, words = wordsOf(d, from), bars = words.filter((w) => /^Bar \d+$/.test(w.said));
            expect(bars.length).toBeGreaterThan(0);
            for (const w of bars) expect(w.px).toBeCloseTo(RULER.bar * sheet.marks, 9);
            expect(sheet.marks).toBeGreaterThanOrEqual(sheet.of === null ? 0.86 : 0.9);
        }
    });
});

describe('which time through it is, on paper', () => {
    /** A sheet's lines, each with the cards in its lanes, whole, to the edge of their own white, and the ground of each time that is written. */
    const linesOf = (d: Drawn) => d.lines.map((line, i) => {
        const calls = d.calls.slice(line.at + 1, d.lines[i + 1]?.at), g = partsGeometryOf(line.w, line.h, line.frame);
        const cards = calls.filter((c) => c.name === 'drawImage' && (c.args[0] as { name?: string }).name!.startsWith('card:')).map((c) => c.args.slice(1) as number[]).filter(([x]) => x > g.heads)
            .map(([x, y, side]) => { const edge = (side * CARD.edge) / (1 - 2 * CARD.edge); return [x - edge, y - edge, side + 2 * edge, side + 2 * edge]; });
        const written = calls.flatMap((c, at) => (c.name === 'fillText' && /^\d+(st|nd|rd|th)$/.test(String(c.args[0])) ? [calls.slice(0, at).reverse().find((b) => b.name === 'fill' && b.path[0]?.op === 'roundRect')!.path[0].args as number[]] : []));
        return { line, g, cards, written };
    });

    it('is written over no card, and every card is whole inside its lane, with its tie: for one part or many, in every time, on every line', () => {
        const lap = (a: number[], b: number[]) => Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > 1e-6 && Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > 1e-6;
        let times = 0, heads = 0;
        for (const time of [4, 3, 2, 5, null]) for (const count of [1, 2, 3, 5, 8, 10]) {
            const arr = piece(time, Array.from({ length: count }, (_, i) => as(i % 2 === 0 ? FRUIT : BELLS, i, i === 3 ? 4 : 0)), 60);
            for (const sheet of sheetsOf(arr, null)) {
                const d = drawn(arr, sheet), where = `${time} in a bar, ${count} parts, ${sheet.of === null ? 'the score' : `part ${sheet.of}`}`;
                for (const { line, g, cards, written } of linesOf(d)) {
                    for (const card of cards) {
                        const lane = g.areas.findIndex(({ rect }) => card[1] + card[3] / 2 >= rect.y && card[1] + card[3] / 2 < rect.y + rect.height), { rect } = g.areas[lane], content = line.frame.lanes[lane].content;
                        const tie = content?.as === 'cards' && content.ties ? TIE_ROOM * g.k : 0;
                        expect([card[1] >= rect.y, card[1] + card[3] + tie <= rect.y + rect.height + 1e-6], `${where}: a card in its lane, and the room its tie has`).toEqual([true, true]);
                    }
                    for (const words of written) {
                        times++;
                        if (words[0] < boundaryOf(g, g.areas[0], 0)) heads++;
                        expect(cards.filter((card) => lap(words, card)), `${where}: cards under the words`).toEqual([]);
                    }
                    // They are all of one size, and a score of as many parts as the page takes has them no smaller than 9 mm.
                    expect(new Set(cards.map((card) => card[2].toFixed(6))).size).toBeLessThanOrEqual(1);
                    if (count <= 8) for (const card of cards) expect(card[2], where).toBeGreaterThanOrEqual(34);
                }
            }
        }
        expect([times > 500, heads > 100]).toEqual([true, true]);
    });
    it('a card is as large on every line of a score, and of a part\'s own pages, and in the middle of its lane; lower only on a line that has the words, where it is in the middle of what they leave', () => {
        // The song's bells start again once, on bar 9: on the third line of the score's four, and the fifth of their own eight.
        const bells = 2;
        for (const [of, lines, at] of [[null, 4, 2], [bells, 8, 4]] as const) {
            const its = own(sheetsOf(SONG, null), of).flatMap((sheet) => linesOf(drawn(SONG, sheet))).map(({ line, g, cards, written }) => {
                const lane = of === null ? bells : 0, { y, height } = g.areas[lane].rect, room = TIMES_ROOM * g.marks;
                const inLane = cards.filter(([, top]) => top >= y && top < y + height), words = written.filter(([, top]) => top >= y && top < y + height).length;
                // How far a card's middle is under the lane's, and under the middle of what the words leave of it over its own margin.
                const middle = (from: number, to: number) => [...new Set(inLane.map(([, top, , side]) => Number((top + side / 2 - (from + to) / 2).toFixed(6))))];
                expect(line.frame.lanes[lane].repeats).toEqual([32]);
                return { sizes: cards.map((card) => card[2].toFixed(6)), words, lane: middle(y, y + height), left: middle(y + room, y + height - 6 * g.k) };
            });
            expect(its).toHaveLength(lines);
            expect(new Set(its.flatMap((line) => line.sizes)).size).toBe(1);
            expect(its.map((line) => line.words)).toEqual(its.map((_, i) => (i === at ? 1 : 0)));
            expect(its.map((line, i) => (i === at ? line.left : line.lane))).toEqual(its.map(() => [0]));
            expect(its[at].lane[0]).toBeGreaterThan(3);
        }
    });
});

describe('the heading of a sheet', () => {
    const sheetOf = (arr: Arrangement, of: number | null, page = 0) => own(sheetsOf(arr, null), of)[page];

    it('the score\'s: all the parts\' picture, what the piece is called, and how fast it goes, its picture before it', () => {
        const d = drawn(PIECE, sheetOf(PIECE, null)), words = headOf(d);
        expect(words.map((w) => w.said)).toEqual(['Example piece', '80']);
        expect(d.pictures.slice(0, 2)).toEqual(['everyone', 'tempo']);
        const [title, tempo] = words;
        expect([title.align, tempo.align]).toEqual(['left', 'right']);
        expect(title.px).toBeGreaterThan(30);
        // The number ends inside the sheet's edge, and its picture is just before it, level with it.
        expect(tempo.x).toBe(PAPER.long - PAPER.edge - 10);
        const at = d.calls.filter((c) => c.name === 'drawImage')[1], [, x, y, w, h] = at.args as number[], wide = 2 * tempo.px * 0.55;
        expect(at.x + x + w).toBeLessThan(tempo.x - wide);
        expect(at.x + x + w).toBeGreaterThan(tempo.x - wide - 12);
        expect(Math.abs(at.y + y + h / 2 - tempo.y)).toBeLessThan(2);
        expect(vi.mocked(drawHeading)).not.toHaveBeenCalled();
    });
    it('a part\'s: its own name large, on its lane\'s ground with its colour and its picture, as its video has it; and the piece\'s small beside it, with how fast', () => {
        for (const [i, part] of PIECE.parts.entries()) {
            vi.mocked(drawHeading).mockClear();
            const d = drawn(PIECE, sheetOf(PIECE, i)), words = headOf(d);
            expect(words.map((w) => w.said)).toEqual([part.name, 'Example piece', '80']);
            const [name, title, tempo] = words;
            expect(name.px).toBeGreaterThanOrEqual(1.9 * title.px);
            // The piece's name is over the tempo, both ending at the same place, and they are clear of one another.
            expect([title.align, title.x]).toEqual([tempo.align, tempo.x]);
            expect(tempo.y - title.y).toBeGreaterThanOrEqual((title.px + tempo.px) / 2);
            expect(vi.mocked(drawHeading)).toHaveBeenCalledTimes(1);
            const [, rect, foot, lane, ground] = vi.mocked(drawHeading).mock.calls[0];
            expect([lane.name, lane.hue, ground, foot]).toEqual([part.name, partHue(i), '#ffffff', rect.height]);
            // The ground goes the whole way across, under both.
            const under = d.calls.filter((c) => c.name === 'fillRect')[1];
            expect([under.x, under.y, ...under.args, under.state.fillStyle]).toEqual([PAPER.edge, PAPER.edge, 0, 0, PAPER.short - 2 * PAPER.edge, rect.height, washOf('#ffffff', partHue(i))]);
            expect(d.pictures).not.toContain('everyone');
        }
    });
    it('the piece\'s name beside a part\'s, on one line or on two, is clear of the tempo\'s picture and number under it to the feet of its letters, and inside its ground', () => {
        // How far Andika's letters go over the middle of their line and under it, as shares of their size (measured in Chromium).
        const UP = 0.55, DOWN = 0.5;
        const lines = ['Round', 'A piece of eight parts', 'A piece for playing by eight groups', 'Jug, jig and polygon: a very long name that goes on, and on'].map((title) => {
            const arr = piece(4, [as(FRUIT, 0), as(BELLS, 1)], 16, title), d = drawn(arr, sheetOf(arr, 0)), said = headOf(d).slice(1), its = said.slice(0, -1), tempo = said.at(-1)!;
            const shown = d.calls.slice(0, d.lines[0].at).filter((c) => c.name === 'drawImage').at(-1)!, [, , y, , high] = shown.args as number[], top = PAPER.edge;
            expect(shown.args[0]).toBe(LOOK.tempo.image);
            const rows = [...its.map((w) => [w.y - UP * w.px, w.y + DOWN * w.px]), [Math.min(shown.y + y, tempo.y - UP * tempo.px), Math.max(shown.y + y + high, tempo.y + DOWN * tempo.px)]];
            expect(rows[0][0], `"${title}": under the top of its ground`).toBeGreaterThanOrEqual(top + 2);
            expect(rows.at(-1)![1], `"${title}": over its foot`).toBeLessThanOrEqual(top + PAPER.heading - 2);
            for (let i = 1; i < rows.length; i++) expect(rows[i][0] - rows[i - 1][1], `"${title}": between its line ${i} and the next`).toBeGreaterThanOrEqual(1);
            for (const w of its) expect(w.px).toBeGreaterThanOrEqual(15);
            return its.length;
        });
        expect([lines[0], lines.at(-1)]).toEqual([1, 2]);
    });
    it('a piece\'s name of one long word goes on to its second line after a letter, with a hyphen where it is written with one, and is whole', () => {
        const LONG = 'Supercalifragilisticexpialidocious', NOTES = '\u{1F3B5}'.repeat(14), CHINESE = '\u5c0f\u5b66\u4e09\u5e74\u7ea7\u6625\u5b63\u97f3\u4e50\u4f1a'.repeat(3);
        const named = (title: string) => { const arr = piece(4, [as(FRUIT, 0), as(BELLS, 1)], 16, title); return headOf(drawn(arr, sheetOf(arr, 0))).slice(1, -1).map((w) => w.said); };
        for (const [title, hyphen] of [[LONG, '-'], [NOTES, ''], [CHINESE, '']] as const) {
            const [first, second, ...more] = named(title);
            expect([first.endsWith(`${hyphen}`), first.slice(0, first.length - hyphen.length) + second, more], title).toEqual([true, title, []]);
            expect(second.length, `${title}: as much on the first as fits`).toBeLessThan(first.length);
        }
        // One that is too long for two is cut at the end of the second; and one that fits on a line is not touched.
        expect(named('x'.repeat(120)).map((said) => said.at(-1))).toEqual(['-', '…']);
        expect([named('Round'), named(' Our  round ')]).toEqual([['Round'], ['Our round']]);
    });
    it('which page of how many, where there is more than one, and else nothing of pages', () => {
        const numbered = (arr: Arrangement, of: number | null) => own(sheetsOf(arr, null), of).map((s) => headOf(drawn(arr, s)).map((w) => w.said).filter((said) => said.includes('/')));
        expect(numbered(SONG, null)).toEqual([['1 / 2'], ['2 / 2']]);
        expect(numbered(SONG, 0)).toEqual([[]]);
        const long = filled(4, 400, 2);
        expect(numbered(long, 1)).toEqual(Array.from({ length: own(sheetsOf(long, null), 1).length }, (_, i) => [`${i + 1} / 7`]));
        // It is after the tempo, which moves up to leave it room.
        const words = headOf(drawn(SONG, sheetOf(SONG, null))), page = words.find((w) => w.said === '1 / 2')!, tempo = words.find((w) => w.said === '72')!;
        expect(page.y).toBe(tempo.y);
        expect(tempo.x).toBeLessThan(page.x - page.said.length * page.px * 0.55 - 10);
    });
    it('the tempo is the piece\'s own', () => {
        expect(headOf(drawn(done(setTempo(PIECE, 132)), sheetOf(PIECE, null))).at(-1)!.said).toBe('132');
    });
    it('names as long as a piece may have stay in their places: the part\'s on its one line, the piece\'s on two, neither over the other nor past the edge', () => {
        const words = 'The very long name of a piece that somebody wrote for the summer concert, with everything in it that they could think of';
        expect(words.length).toBeLessThanOrEqual(120);
        const arr = piece(4, [as(FRUIT, 0, 0, 'ostinato', 'The group of children who sit beside the window and play a drum'.slice(0, 60)), as(BELLS, 1)], 400, words);
        for (const of of [null, 0]) {
            const d = drawn(arr, sheetOf(arr, of)), head = headOf(d), right = (of === null ? PAPER.long : PAPER.short) - PAPER.edge;
            const spans = head.map((w) => { const wide = w.said.length * w.px * 0.55; return { ...w, from: w.align === 'right' ? w.x - wide : w.x, to: w.align === 'right' ? w.x : w.x + wide }; });
            expect(head).toHaveLength(of === null ? 3 : 5);
            for (const s of spans) { expect(s.from).toBeGreaterThanOrEqual(PAPER.edge); expect(s.to).toBeLessThanOrEqual(right); }
            // No two of them meet: level with one another they are apart, and else one is under the other.
            for (const [i, a] of spans.entries()) for (const b of spans.slice(i + 1)) {
                const level = Math.abs(a.y - b.y) < (a.px + b.px) / 2 * 0.9;
                expect(!level || a.to < b.from || b.to < a.from, `"${a.said}" and "${b.said}"`).toBe(true);
            }
            expect(spans.some((s) => s.said.endsWith('…'))).toBe(true);
            for (const s of spans) { expect(s.y - s.px / 2).toBeGreaterThanOrEqual(PAPER.edge - 1); expect(s.y + s.px / 2).toBeLessThan(d.lines[0].y); }
        }
    });
});

describe('a part that has finished before the piece has', () => {
    const last = (arr: Arrangement, of: number) => own(sheetsOf(arr, null), of).at(-1)!;

    it('says under its lines what is left of the piece, by its bars, as dim as a lane that has finished, up to a double line where the piece ends', () => {
        const sheet = last(SONG, 3), d = drawn(SONG, sheet), { words, fills } = footOf(d), line = d.lines.at(-1)!;
        expect(SONG.parts[3].name).toBe('Claps');
        expect([sheet.over, sheet.lines * sheet.beats]).toEqual([true, 32]);
        expect(words.map((w) => w.said)).toEqual(['Bar 9', 'Bar 16']);
        const [ground, thick, thin] = fills;
        expect(fills).toHaveLength(3);
        expect(ground.style).toBe(washOf('#ffffff', STATES.grey, STATES.finished));
        expect([ground.x, ground.w]).toEqual([line.x, line.w]);
        expect(ground.y).toBeGreaterThan(line.y + line.h);
        expect([thick.style, thin.style]).toEqual([INK, INK]);
        expect([thick.w, thin.w]).toEqual([RULER.end.thick, RULER.end.thin]);
        expect(thick.x + thick.w).toBeCloseTo(ground.x + ground.w, 9);
        expect(thin.x + thin.w).toBeCloseTo(thick.x - RULER.end.gap, 9);
        for (const w of words) { expect(w.y).toBeCloseTo(ground.y + ground.h / 2, 9); expect(w.px).toBeGreaterThanOrEqual(RULER.bar * 0.9 - 1e-9); }
        // The names are inside it, clear of the double line.
        expect(words[0].x).toBeGreaterThan(ground.x);
        expect(words[1].x).toBeLessThan(thin.x);
    });
    it('one bar that is left is named once; and beats, in a piece with no bars, by their numbers', () => {
        const oneLeft = piece(4, [as(FRUIT, 0, 4, 'once'), as(BELLS, 1)], 12);
        expect(footOf(drawn(oneLeft, last(oneLeft, 0))).words.map((w) => w.said)).toEqual(['Bar 3']);
        const free = piece(null, [as(FRUIT, 0, 0, 'once'), as(BELLS, 1)], 21);
        expect(last(free, 0).beats).toBe(4);
        expect(footOf(drawn(free, last(free, 0))).words.map((w) => w.said)).toEqual(['5', '21']);
    });
    it('only on its last sheet; and not where its last line reaches the piece\'s end, which marks it, nor in the score', () => {
        const said = (arr: Arrangement, of: number | null) => own(sheetsOf(arr, null), of).map((s) => footOf(drawn(arr, s)).fills.length > 0);
        // Its music goes on for 160 beats of 200, which takes three sheets.
        const long = piece(4, [{ ...as(FRUIT, 0), entry: { at: 0, whenShorter: 'ostinato', times: 40 } }, as(BELLS, 1)], 200);
        expect(said(long, 0)).toEqual([false, false, true]);
        expect(said(long, 1).some(Boolean)).toBe(false);
        expect(said(long, null).some(Boolean)).toBe(false);
        for (const of of [null, 0, 1, 2, 4]) expect(said(SONG, of).some(Boolean), String(of)).toBe(false);
        // Finished in the middle of the last line, it is dimmed there as the lane is.
        const middle = piece(4, [as(FRUIT, 0, 0, 'once'), as(BELLS, 1)], 4);
        expect(said(middle, 0)).toEqual([false]);
    });
    it('there is room for it under the last line, above the sheet\'s edge, however long the part lasted', () => {
        let least = Infinity;
        for (const time of [2, 3, 4, null] as const) for (let times = 2; times <= 60; times++) {
            const arr = piece(time, [{ ...as(FRUIT, 0), entry: { at: 0, whenShorter: 'ostinato', times } }, as(FRUIT, 1)], 300), sheet = last(arr, 0), d = drawn(arr, sheet);
            expect(sheet.over).toBe(true);
            const line = d.lines.at(-1)!, [ground] = footOf(d).fills, free = PAPER.long - PAPER.edge - (ground.y + ground.h);
            expect(ground.y, `${times} times, ${time} in a bar`).toBeGreaterThan(line.y + line.h);
            expect(free, `${times} times, ${time} in a bar`).toBeGreaterThanOrEqual(-1e-6);
            least = Math.min(least, free);
        }
        expect(least, 'and the paper is used: some of them come down to the edge').toBeLessThan(1);
    });
    it('one that rests to the end instead has its rests, on every line of the piece', () => {
        const rests = done(setWhenShorter(SONG, SONG.parts[3].id, 'silent')), sheet = last(rests, 3);
        expect([sheet.over, sheet.lines * sheet.beats]).toEqual([false, 64]);
        expect(footOf(drawn(rests, sheet)).fills).toEqual([]);
    });
    it('what it says is what is not on its lines: every beat of the piece is on one or in the other', () => {
        for (const time of [3, 4, null] as const) for (let bars = 2; bars <= 24; bars++) for (const at of [0, 1, 2, 5]) {
            const bar = time ?? 1, beats = bars * bar, from = at * bar;
            if (from + 4 > beats) continue;
            const arr = piece(time, [as(FRUIT, 0, from, 'once'), as(FRUIT, 1)], beats), [sheet] = own(sheetsOf(arr, null), 0);
            const shown = sheet.lines * sheet.beats;
            expect(shown).toBeGreaterThanOrEqual(from + 4);
            expect(sheet.over, `${beats} beats, ${shown} shown`).toBe(shown < beats);
            if (!sheet.over) continue;
            const said = footOf(drawn(arr, last(arr, 0))).words.map((w) => w.said), named = (beat: number) => (time === null ? String(beat + 1) : `Bar ${Math.floor(beat / time) + 1}`);
            expect(said).toEqual([...new Set([named(shown), named(beats - 1)])]);
        }
    });
});

describe('the piece\'s end, on paper', () => {
    /** The double lines down the lanes of a line: how far across each is, how thick, and from where to where. */
    const endsOf = (d: Drawn, line: Line) => {
        const g = partsGeometryOf(line.w, line.h, line.frame), next = d.lines.find((l) => l.at > line.at)?.at ?? d.calls.length;
        const strokes = d.calls.slice(line.at, next).filter((c) => c.name === 'stroke' && c.y === line.y && c.state.globalAlpha === RULER.end.alpha && c.path.length === 2);
        return { g, marks: strokes.map((c) => ({ x: c.path[0].args[0], wide: (c.state.lineWidth as number) / g.marks, top: c.path[0].args[1], bottom: c.path[1].args[1] })) };
    };
    it('is marked on the last line of the score and of every part that reaches it, down all its lanes and on a stave\'s own paper, whole; and on no line before', () => {
        for (const [name, arr] of [['the song', SONG], ['the example', PIECE], ['no bars', piece(null, [as(FRUIT, 0), as(BELLS, 1, 3)], 21)]] as const) for (const of of [null, ...arr.parts.keys()]) {
            if (of !== null && placementOf(arr, arr.parts[of]).to < lengthOf(arr)) continue;
            const lines = own(sheetsOf(arr, null), of).flatMap((s) => { const d = drawn(arr, s); return d.lines.map((line) => ({ line, ...endsOf(d, line) })); });
            for (const { marks } of lines.slice(0, -1)) expect(marks).toEqual([]);
            const { line, g, marks } = lines.at(-1)!, at = boundaryOf(g, g.areas[0], lengthOf(arr) - line.frame.page! * g.layout.perPage);
            const papers = line.frame.lanes.filter((l) => l.content?.as !== 'cards').length;
            // A thin line where the last beat ends and a thick one after it: down every lane, and again on each paper, which lies over them.
            expect(marks.map((m) => m.wide), `${name}, ${of}`).toEqual(Array.from({ length: 1 + papers }, () => [RULER.end.thin, RULER.end.thick]).flat());
            for (const m of marks) {
                if (m.wide === RULER.end.thin) expect(m.x).toBeCloseTo(at, 6);
                else expect(m.x).toBeGreaterThan(at);
                // None of it is cut off at the edge: the sheet's, or for a part by itself its paper's, which is all there is to see it on.
                const paper = of === null ? undefined : g.areas[0].paper;
                expect(m.x + (m.wide * g.marks) / 2).toBeLessThanOrEqual(paper ? paper.x + paper.width : line.w);
            }
            expect([marks[0].top, marks[0].bottom]).toEqual([g.span.top, g.span.bottom]);
        }
    });
});
