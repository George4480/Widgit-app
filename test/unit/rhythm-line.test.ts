// A rhythm written on one line, as untuned percussion is (src/notation/rhythm-line.ts).
//
// Which beats can be written, and how; how large the notes are drawn, so that no two heads of a beat touch at any width a
// lane has; where each head, stem, beam, tie, rest and bar line goes; what is painted, on a context that records; and how a
// beat of several sounds is said. The layouts are the lanes' own (src/lanes/layout.ts), on a page of a video and on a
// timeline. The lane round it, and what plays it, are tested with the lanes (test/unit/lanes-parts.test.ts).
import { beforeAll, describe, expect, it } from 'vitest';
import { partsGeometry, partsSizeFor, type PartsGeometry, type PartsShape } from '../../src/lanes/layout';
import {
    LINE, densestOf, lineNoteOf, lineScene, lineSizeOf, paintLine, saidOf, together, type DrawnRhythm, type LineNote, type LineScene, type Together,
} from '../../src/notation/rhythm-line';
import { INK } from '../../src/notation/stave';
import { FREE, STAVE_PAGE, boxOf, staveTop, type StaveLayout } from '../../src/notation/stave-board';
import { BOX_LOOK, HOLD, NOTE, TIE, TIME_DIGITS } from '../../src/notation/stave-page';
import { CARD_BEATS, CARD_LENGTH } from '../../src/teach/resource-sets';
import { START, recorder } from './recording-context';

const S = STAVE_PAGE.space;
type Onset = readonly [number, number];
const note = (beats: number, onsets: readonly Onset[], at = 0): LineNote => {
    const n = lineNoteOf({ beats, onsets }, at);
    if (!n) throw new Error('not written');
    return n;
};

/** The sounds of a beat, as cards have them. */
const TA: Onset[] = [[0, 1]], TA_DI: Onset[] = [[0, 1], [1, 2]], TA_KA_DI_MI: Onset[] = [[0, 1], [1, 4], [1, 2], [3, 4]], TA_KA_DI: Onset[] = [[0, 1], [1, 4], [1, 2]],
    TA_DI_MI: Onset[] = [[0, 1], [1, 2], [3, 4]], TA_MI: Onset[] = [[0, 1], [3, 4]], THREE: Onset[] = [[0, 1], [1, 3], [2, 3]], NONE: Onset[] = [];

/** A rhythm of [beats, onsets] one after another from beat `from`. */
function rhythm(list: readonly (readonly [number, readonly Onset[]])[], time: DrawnRhythm['time'] = 4, from = 0): DrawnRhythm {
    let at = from;
    return { time, notes: list.map(([beats, onsets]) => { const n = note(beats, onsets, at); at += beats; return n; }) };
}

/** A page of a video of lanes of these shapes, and a timeline of so many beats with columns so wide. */
const page = (time: number | null, lanes: PartsShape['lanes'] = [{ as: 'line' }]): PartsGeometry => partsGeometry(1280, 720, { time, lanes });
const timeline = (time: number | null, beats: number, column: number, band = 112): PartsGeometry => {
    const shape: PartsShape = { time, lanes: [{ as: 'line' }] }, fit = { beats, band, labels: false, ruler: 30 } as const;
    const size = partsSizeFor(shape, fit, column);
    return partsGeometry(size.width, size.height, shape, fit);
};
const L4 = page(4).layout, FREE8 = page(null).layout;
const boxAt = (layout: StaveLayout, beat: number) => boxOf(layout, beat).rect;
const mid = (layout: StaveLayout, beat: number) => { const r = boxAt(layout, beat); return r.x + r.width / 2; };
const scene = (r: DrawnRhythm, layout: StaveLayout = L4, p = 0, upTo = layout.perPage, own?: { from: number; to: number }, alike?: Together): LineScene => {
    const s = lineScene(r, p, layout, upTo, own, alike);
    if (!s) throw new Error('nothing on this page');
    return s;
};
/** Where the line is, down the page. */
const Y = staveTop(0) + LINE.y * S;

describe('which beats can be written on a line, and as what', () => {
    it('one sound is a note held for its beats, and a silence a rest', () => {
        expect(lineNoteOf({ beats: 1, onsets: TA }, 3)).toEqual({ at: 3, beats: 1, step: 0 });
        expect(lineNoteOf({ beats: 4, onsets: TA })).toEqual({ at: 0, beats: 4, step: 0 });
        expect(lineNoteOf({ beats: 1, onsets: NONE }, 2)).toEqual({ at: 2, beats: 1, step: null });
        expect(lineNoteOf({ beats: 3, onsets: NONE }, 5)).toEqual({ at: 5, beats: 3, step: null });
    });

    it('two sounds or more are quavers, semiquavers and a dotted quaver, each as long as it is to the next; three in a third each are a triplet', () => {
        const of = (onsets: Onset[]) => note(1, onsets).broken;
        expect(of(TA_DI)).toEqual({ of: 4, notes: [{ at: 0, lasts: 2 }, { at: 2, lasts: 2 }] });
        expect(of(TA_KA_DI_MI)).toEqual({ of: 4, notes: [0, 1, 2, 3].map((at) => ({ at, lasts: 1 })) });
        expect(of(TA_KA_DI)).toEqual({ of: 4, notes: [{ at: 0, lasts: 1 }, { at: 1, lasts: 1 }, { at: 2, lasts: 2 }] });
        expect(of(TA_DI_MI)).toEqual({ of: 4, notes: [{ at: 0, lasts: 2 }, { at: 2, lasts: 1 }, { at: 3, lasts: 1 }] });
        expect(of(TA_MI)).toEqual({ of: 4, notes: [{ at: 0, lasts: 3 }, { at: 3, lasts: 1 }] });
        expect(of([[0, 1], [1, 4]])).toEqual({ of: 4, notes: [{ at: 0, lasts: 1 }, { at: 1, lasts: 3 }] });
        expect(of([[0, 1], [1, 4], [3, 4]])).toEqual({ of: 4, notes: [{ at: 0, lasts: 1 }, { at: 1, lasts: 2 }, { at: 3, lasts: 1 }] });
        expect(of(THREE)).toEqual({ of: 3, notes: [0, 1, 2].map((at) => ({ at, lasts: 1 })) });
        // The same places written as other fractions are the same beat.
        expect(of([[0, 4], [2, 4]])).toEqual(of(TA_DI));
        expect(of([[0, 8], [2, 8], [4, 8], [6, 8]])).toEqual(of(TA_KA_DI_MI));
        expect(of([[0, 6], [2, 6], [4, 6]])).toEqual(of(THREE));
    });

    it('nothing else is: it is not guessed at', () => {
        const refused: readonly [string, number, Onset[]][] = [
            ['a sound off the quarters and the thirds', 1, [[0, 1], [1, 8]]],
            ['a sixth', 1, [[0, 1], [1, 6]]],
            ['a third and a quarter in one beat', 1, [[0, 1], [1, 4], [1, 3]]],
            ['a beat that begins with a silence', 1, [[1, 2]]],
            ['a silence and two sounds', 1, [[1, 4], [1, 2]]],
            ['a held sound that begins late', 2, [[1, 2]]],
            ['two sounds in two beats', 2, [[0, 1], [1, 1]]],
            ['two sounds in three thirds, the second short', 1, [[0, 1], [2, 3]]],
            ['two sounds in three thirds, the first short', 1, [[0, 1], [1, 3]]],
        ];
        for (const [what, beats, onsets] of refused) expect(lineNoteOf({ beats, onsets }), what).toBeNull();
    });

    it('every rhythm card the app has can be written', () => {
        expect(Object.keys(CARD_BEATS).length).toBeGreaterThan(10);
        for (const [card, onsets] of Object.entries(CARD_BEATS)) {
            const beats = CARD_LENGTH[card] ?? 1, n = lineNoteOf({ beats, onsets });
            expect(n, card).not.toBeNull();
            expect(n!.step, card).toBe(onsets.length === 0 ? null : 0);
            expect(n!.broken?.notes.length ?? Math.min(1, onsets.length), card).toBe(onsets.length);
            // What its sounds last is the whole of its beat, with nothing left over.
            if (n!.broken) expect(n!.broken.notes.reduce((sum, m) => sum + m.lasts, 0), card).toBe(n!.broken.of);
        }
    });
});

describe('how large the notes of a line are', () => {
    it('go by the shortest note in it, the last of a beat as much as the others', () => {
        const densest = (...beats: Onset[][]) => densestOf(rhythm(beats.map((b) => [1, b] as const)));
        expect([densest(TA), densest(NONE), densest(TA_DI), densest(THREE), densest(TA_KA_DI_MI), densest(TA_KA_DI), densest(TA_DI_MI)]).toEqual([1, 1, 2, 3, 4, 4, 4]);
        // A dotted quaver and a semiquaver stand well apart, and the semiquaver still has only a quarter of the box to stand in.
        expect(densest(TA_MI)).toBe(4);
        expect(densest(TA, TA_DI, THREE)).toBe(3);
        expect(densestOf({ time: 4, notes: [] })).toBe(1);
        expect(densestOf(rhythm([[4, TA]]))).toBe(1);
    });

    it('are the stave\'s own size where there is room, and only as much smaller as keeps two heads apart where there is not', () => {
        for (const column of [36, 48, 60, 80, 96, 120, 160]) {
            for (const band of [96, 112, 150]) {
                const { layout } = timeline(4, 8, column, band);
                for (const beat of [TA_DI, TA_KA_DI_MI, TA_KA_DI, TA_DI_MI, TA_MI, THREE]) {
                    const r = rhythm([[1, beat], [1, TA]]), what = `columns ${column}, lanes ${band}, ${beat.length} sounds`;
                    const { heads } = scene(r, layout), group = heads.filter((h) => h.at === 0);
                    const size = lineSizeOf(layout, densestOf(r)), wide = NOTE.head.rx * S * size;
                    expect(size, what).toBeLessThanOrEqual(1);
                    expect(heads.every((h) => h.size === size), what).toBe(true);
                    expect(group, what).toHaveLength(beat.length);
                    group.slice(1).forEach((h, i) => {
                        expect(h.x - group[i].x - 2 * wide, `${what}: between sounds ${i + 1} and ${i + 2}`).toBeGreaterThan(0);
                        // A dotted note's dot stands clear of the head after it.
                        if (group[i].dot) expect(h.x - wide - (group[i].dot!.x + NOTE.dot.r * S * size), `${what}: after the dot`).toBeGreaterThan(0);
                    });
                    // Smaller only where it has to be: made small, a head takes all but a little of its shortest note's share of the box.
                    const { of, notes } = r.notes[0].broken!, shortest = (Math.min(...notes.map((n) => n.lasts)) / of) * layout.boxWidth;
                    if (size < 1) expect(2 * wide, what).toBeCloseTo(shortest * LINE.head, 6);
                    // The whole group is in its box, so two such beats side by side do not touch.
                    const box = boxAt(layout, 0);
                    expect(group[0].x - wide, what).toBeGreaterThan(box.x);
                    expect(group[group.length - 1].x + wide, what).toBeLessThan(box.x + box.width);
                }
            }
        }
        // At the size a piece opens with, crotchets and quavers are as large as a tune's notes; on a video's page all are but semiquavers.
        expect(lineSizeOf(timeline(4, 8, 96).layout, 2)).toBe(1);
        expect(lineSizeOf(L4, 3)).toBe(1);
        expect(lineSizeOf(timeline(4, 8, 36).layout, 4)).toBeLessThan(0.6);
        expect(lineSizeOf(timeline(4, 8, 36).layout, 1)).toBe(1);
    });

    it('are as small as they are told to be, where another line in the frame has more sounds in a beat', () => {
        const { layout } = timeline(4, 8, 48);
        const plain = rhythm([[1, TA], [1, TA_DI], [2, TA]]);
        // The other has its semiquavers on a beat this one does not divide.
        const alone = scene(plain, layout), beside = scene(plain, layout, 0, 8, undefined, together([plain, rhythm([[1, TA_KA_DI_MI], [3, TA]])]));
        expect(beside.heads[0].size).toBe(lineSizeOf(layout, 4));
        expect(beside.heads[0].size).toBeLessThan(alone.heads[0].size!);
        // Heads stay on their beats and their quarters: only their size changes, their stems and beam with it.
        expect(beside.heads.map((h) => h.x)).toEqual(alone.heads.map((h) => h.x));
        for (const s of [alone, beside]) for (const h of s.heads) expect(h.stem!.to).toBeCloseTo(Y - NOTE.stem.length * S * h.size!, 9);
    });
});

describe('where everything on a line goes', () => {
    it('every head is on the line, its stem going up from its right to one height, and a semibreve has none', () => {
        const s = scene(rhythm([[1, TA], [1, TA_DI], [2, TA], [4, TA]]));
        expect(s.y).toBe(Y);
        expect(s.heads.map((h) => [h.at, h.kind, h.y])).toEqual([[0, 'crotchet', Y], [1, 'crotchet', Y], [1, 'crotchet', Y], [2, 'minim', Y], [4, 'semibreve', Y]]);
        for (const h of s.heads.slice(0, 4)) {
            expect(h.stem!.x).toBeCloseTo(h.x + NOTE.head.rx * NOTE.stem.inset * S, 9);
            expect(h.stem!.from).toBeCloseTo(Y - NOTE.head.ry * NOTE.stem.from * S, 9);
            expect(h.stem!.to).toBeCloseTo(Y - NOTE.stem.length * S, 9);
        }
        expect(s.heads[4].stem).toBeNull();
        // One sound is in the middle of its box, as the stave has it, and no head has a colour, a ledger line or is a ghost.
        for (const h of [s.heads[0], s.heads[3], s.heads[4]]) expect(h.x).toBeCloseTo(mid(L4, h.at), 9);
        expect(s.heads.every((h) => h.colour === null && h.ledgers.length === 0 && !h.ghost)).toBe(true);
        // A crotchet on the line stands in the middle of its box: as much over its stem as under its head.
        const box = boxAt(L4, 0), over = s.heads[0].stem!.to - box.y, under = box.y + box.height - (Y + NOTE.head.ry * S);
        expect(over).toBeCloseTo(1.65 * S, 9);
        expect(Math.abs(over - under)).toBeLessThan(0.15 * S);
    });

    it('the sounds of a beat are in the middle of its box, each as far along as it falls in the beat', () => {
        for (const layout of [L4, timeline(4, 8, 160).layout, timeline(4, 8, 40).layout]) {
            const spread = Math.min(layout.boxWidth, LINE.spread * S);
            for (const [beat, falls] of [[TA_DI, [0, 1 / 2]], [TA_KA_DI_MI, [0, 1 / 4, 1 / 2, 3 / 4]], [TA_KA_DI, [0, 1 / 4, 1 / 2]], [TA_DI_MI, [0, 1 / 2, 3 / 4]], [TA_MI, [0, 3 / 4]], [THREE, [0, 1 / 3, 2 / 3]]] as const) {
                const { heads } = scene(rhythm([[1, TA], [1, beat]]), layout);
                const group = heads.filter((h) => h.at === 1);
                expect((group[0].x + group[group.length - 1].x) / 2).toBeCloseTo(mid(layout, 1), 9);
                group.forEach((h, i) => expect(h.x - group[0].x).toBeCloseTo(falls[i] * spread, 9));
            }
        }
        // On a wide box they stay together: no further apart than the spread, whatever the box's width.
        const wide = timeline(4, 4, 400).layout;
        expect(wide.boxWidth).toBeGreaterThan(2 * LINE.spread * S);
        const { heads } = scene(rhythm([[1, TA_KA_DI_MI]]), wide);
        expect(heads[3].x - heads[0].x).toBeCloseTo(0.75 * LINE.spread * S, 9);
    });

    it('where two lines divide one beat, what sounds together in them stands one over the other', () => {
        const quavers = rhythm([[1, TA_DI], [1, TA_DI], [1, TA], [1, TA_DI]]), semiquavers = rhythm([[1, TA_KA_DI_MI], [1, TA_KA_DI], [1, TA_KA_DI_MI], [1, THREE]]);
        const alike = together([quavers, semiquavers]);
        expect(alike).toEqual({ densest: 4, reach: new Map([[0, 3 / 4], [1, 1 / 2], [2, 3 / 4], [3, 2 / 3]]) });
        // In either order.
        expect(together([semiquavers, quavers])).toEqual(alike);
        for (const layout of [L4, timeline(4, 8, 160).layout, timeline(4, 8, 40).layout]) {
            const spread = Math.min(layout.boxWidth, LINE.spread * S);
            const [over, under] = [quavers, semiquavers].map((r) => { const { heads } = scene(r, layout, 0, 4, undefined, alike); return (beat: number) => heads.filter((h) => h.at === beat).map((h) => h.x); });
            // The second of two quavers is over the third semiquaver, and the first over the first.
            expect(over(0)[0]).toBeCloseTo(under(0)[0], 9);
            expect(over(0)[1]).toBeCloseTo(under(0)[2], 9);
            expect(over(1)[1]).toBeCloseTo(under(1)[2], 9);
            // Over a triplet, the first of two is over its first, and the second half-way from its second to its third.
            expect(over(3)[0]).toBeCloseTo(under(3)[0], 9);
            expect(over(3)[1]).toBeCloseTo((under(3)[1] + under(3)[2]) / 2, 9);
            // The one that goes furthest into the beat is in the middle of its box, as it is alone.
            const alone = scene(semiquavers, layout, 0, 4).heads.map((h) => h.x);
            [0, 1, 2, 3].flatMap(under).forEach((x, i) => expect(x).toBeCloseTo(alone[i], 9));
            // A sound of a whole beat is in the middle of its box whatever is under it, as a card is and a tune's note on its stave.
            expect(over(2)).toEqual([mid(layout, 2)]);
            // Nothing goes out of its box for it.
            const wide = NOTE.head.rx * S * lineSizeOf(layout, 4);
            for (const beat of [0, 1, 3]) expect(over(beat)[0] - wide).toBeGreaterThan(boxAt(layout, beat).x);
            expect(over(0)[1] - over(0)[0]).toBeCloseTo(spread / 2, 9);
        }
        // Alone, each has only what is its own.
        expect(together([quavers])).toEqual({ densest: 2, reach: new Map([[0, 1 / 2], [1, 1 / 2], [3, 1 / 2]]) });
        expect(together([])).toEqual({ densest: 1, reach: new Map() });
    });

    it('a beat of several sounds is beamed together; semiquavers beside each other by a second beam; one alone by a short one towards its group', () => {
        const beamsOf = (beat: Onset[]) => {
            const s = scene(rhythm([[1, beat]])), stems = s.heads.map((h) => h.stem!.x), half = NOTE.stem.width * S * s.heads[0].size! / 2;
            const [first, ...under] = s.beams, u = S * s.heads[0].size!;
            // The first beam joins every stem at its top, from the outside of the first to the outside of the last.
            expect([first.from, first.to]).toEqual([stems[0] - half, stems[stems.length - 1] + half]);
            expect(first.y).toBeCloseTo(s.heads[0].stem!.to, 9);
            for (const b of s.beams) { expect(b.thick).toBeCloseTo(0.5 * u, 9); expect(b.at).toBe(0); }
            // The others lie under it, a little apart from it.
            for (const b of under) expect(b.y - (first.y + first.thick)).toBeCloseTo(0.27 * u, 9);
            return { stems, under: under.map((b) => [stems.findIndex((x) => Math.abs(x - half - b.from) < 1e-6), stems.findIndex((x) => Math.abs(x + half - b.to) < 1e-6), b.to - b.from] as const), u };
        };
        expect(beamsOf(TA_DI).under).toEqual([]);
        expect(beamsOf(THREE).under).toEqual([]);
        expect(beamsOf(TA_KA_DI_MI).under.map(([a, b]) => [a, b])).toEqual([[0, 1], [1, 2], [2, 3]]);
        expect(beamsOf(TA_KA_DI).under.map(([a, b]) => [a, b])).toEqual([[0, 1]]);
        expect(beamsOf(TA_DI_MI).under.map(([a, b]) => [a, b])).toEqual([[1, 2]]);
        // The last sound of ta-mi: its short beam ends at its own stem and comes from the left. The first of a short and a long: the other way.
        const last = beamsOf(TA_MI), first = beamsOf([[0, 1], [1, 4]]), both = beamsOf([[0, 1], [1, 4], [3, 4]]);
        expect(last.under.map(([a, b]) => [a, b])).toEqual([[-1, 1]]);
        expect(first.under.map(([a, b]) => [a, b])).toEqual([[0, -1]]);
        expect(both.under.map(([a, b]) => [a, b])).toEqual([[0, -1], [-1, 2]]);
        for (const [b, at] of [[last, 1], [first, 0], [both, 0], [both, 2]] as const) {
            for (const [, , long] of b.under) {
                expect(long).toBeGreaterThan(0.5 * b.u);
                // Never as far as the next stem, so that it is not read as joining the two.
                expect(long).toBeLessThan(Math.abs(b.stems[at] - b.stems[at === 0 ? 1 : at - 1]) - 0.2 * b.u);
            }
        }
    });

    it('a dotted quaver has its dot in the space over the line; a dotted minim too; nothing else has one', () => {
        const s = scene(rhythm([[1, TA_MI], [3, TA], [1, TA_DI], [1, TA_KA_DI], [2, TA]]));
        expect(s.heads.filter((h) => h.dot).map((h) => [h.at, h.x])).toEqual([[0, s.heads[0].x], [1, s.heads[2].x]]);
        for (const h of s.heads.filter((x) => x.dot)) {
            expect(h.dot!.y).toBeCloseTo(Y - 0.5 * S * h.size!, 9);
            expect(h.dot!.x).toBeCloseTo(h.x + (NOTE.head.rx + NOTE.dot.gap) * S * h.size!, 9);
        }
        expect(s.heads[2].kind).toBe('dotted');
        // Three quavers in the time of two are not dotted, though each lasts a third.
        expect(scene(rhythm([[1, THREE]])).heads.map((h) => h.dot)).toEqual([null, null, null]);
    });

    it('a triplet has its 3 over the middle of its beam, clear of it, and inside the box', () => {
        const s = scene(rhythm([[1, TA], [1, THREE], [1, TA_KA_DI]]));
        expect(s.threes).toHaveLength(1);
        const [three] = s.threes, beam = s.beams[0];
        expect(three.at).toBe(1);
        expect(three.x).toBeCloseTo((s.heads[1].stem!.x + s.heads[3].stem!.x) / 2, 9);
        expect(three.y).toBeLessThan(beam.y);
        expect(three.size).toBeCloseTo(LINE.three.size * S, 9);
        // A digit is about seven tenths of its size high.
        expect(three.y - 0.72 * three.size).toBeGreaterThan(boxAt(L4, 1).y);
    });

    it('a sound held for several beats has the stave\'s soft bar along its boxes, and is cut and tied over a bar line', () => {
        const s = scene(rhythm([[2, TA], [1, TA], [3, TA], [1, TA], [1, NONE]]));
        // Beats 0-1, 2, and three beats from 3: a crotchet, tied to a minim in the next bar.
        expect(s.heads.map((h) => [h.at, h.kind])).toEqual([[0, 'minim'], [2, 'crotchet'], [3, 'crotchet'], [4, 'minim'], [6, 'crotchet']]);
        const end = (beat: number) => { const r = boxAt(L4, beat); return r.x + r.width; };
        expect(s.holds).toEqual([
            { at: 0, beats: 2, from: mid(L4, 0) + HOLD.from * S, to: end(1) - HOLD.end * S, y: Y },
            { at: 4, beats: 2, from: mid(L4, 4) + HOLD.from * S, to: end(5) - HOLD.end * S, y: Y },
        ]);
        // The tie is on the side away from the stems: under the heads.
        expect(s.ties).toEqual([{ joins: [3, 4], from: mid(L4, 3) + TIE.inset * S, to: mid(L4, 4) - TIE.inset * S, y: Y + TIE.offset * S, below: true, depth: TIE.depth * S }]);
        // Held for three beats in one bar: a dotted minim, its bar beginning after its dot.
        const three = scene(rhythm([[3, TA], [1, TA]]));
        expect(three.holds).toEqual([{ at: 0, beats: 3, from: mid(L4, 0) + HOLD.fromDotted * S, to: end(2) - HOLD.end * S, y: Y }]);
        expect(three.heads[0].dot!.x + NOTE.dot.r * S).toBeLessThan(three.holds[0].from);
    });

    it('a sound held over the end of a page is written on both, its tie in two halves', () => {
        const over = rhythm([[4, TA], [3, TA], [3, TA], [2, TA]]);
        const [one, two] = [scene(over, L4, 0, 12), scene(over, L4, 1, 12)];
        expect(one.heads.map((h) => [h.at, h.kind])).toEqual([[0, 'semibreve'], [4, 'dotted'], [7, 'crotchet']]);
        expect(two.heads.map((h) => [h.at, h.kind])).toEqual([[8, 'minim'], [10, 'minim']]);
        expect(one.ties).toEqual([{ joins: [7, 8], from: mid(L4, 7) + TIE.inset * S, to: L4.lineEnd + TIE.out * S, y: Y + TIE.offset * S, below: true, depth: TIE.depth * S }]);
        expect(two.ties).toEqual([{ joins: [7, 8], from: L4.firstBox - TIE.in * S, to: mid(L4, 8) - TIE.inset * S, y: Y + TIE.offset * S, below: true, depth: TIE.depth * S }]);
        // Each page has its own beats' boxes and no others'.
        expect([one.boxes.map((b) => b.index), two.boxes.map((b) => b.index)]).toEqual([[0, 1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11]]);
        // The time signature is on the first page only.
        expect([one.time === null, two.time === null]).toEqual([false, true]);
        // A beat of several sounds is on its own page only.
        const quavers = rhythm([[4, TA], [3, TA], [1, TA_DI], [1, THREE], [3, TA]]);
        expect([scene(quavers, L4, 0, 12), scene(quavers, L4, 1, 12)].map((s) => [s.beams.map((b) => b.at), s.threes.map((t) => t.at)])).toEqual([[[7], []], [[8], [8]]]);
    });

    it('a rest of a beat or two is on the line and a bar\'s rest hangs from it, each where the stave writes it', () => {
        const s = scene(rhythm([[1, TA], [1, NONE], [2, NONE], [4, NONE], [1, TA]], 4), L4);
        expect(s.rests).toEqual([
            { at: 1, beats: 1, kind: 'crotchet', x: mid(L4, 1), y: Y, size: 1 },
            { at: 2, beats: 2, kind: 'minim', x: mid(L4, 2), y: Y, size: 1 },
            { at: 4, beats: 4, kind: 'bar', x: (mid(L4, 4) + mid(L4, 7)) / 2, y: Y + S, size: 1 },
        ]);
        // Where the notes are drawn smaller so are the rests, and a bar's hangs from the line still.
        const narrow = scene(rhythm([[1, TA_KA_DI_MI], [1, NONE], [2, NONE], [4, NONE]], 4), timeline(4, 8, 36).layout), size = narrow.heads[0].size!;
        expect(size).toBeLessThan(0.6);
        expect(narrow.rests.map((r) => [r.kind, r.size, r.y])).toEqual([['crotchet', size, Y], ['minim', size, Y], ['bar', size, Y + S * size]]);
        // The rests' own shapes are drawn about the stave's middle line: a minim's sits on it, and a bar's hangs from the line over it.
    });

    it('nothing is written before a part comes in, nor after it has finished', () => {
        const s = scene(rhythm([[1, TA], [1, NONE], [1, TA]], 4, 2), L4, 0, 8, { from: 2, to: 5 });
        expect(s.heads.map((h) => h.at)).toEqual([2, 4]);
        expect(s.rests.map((r) => [r.at, r.beats])).toEqual([[3, 1]]);
        // Beats 0, 1, 5, 6 and 7 have their boxes and nothing in them.
        expect(s.boxes).toHaveLength(8);
        // With no word of what is its own, the empty beats of its bars are rests, as a tune's are.
        expect(scene(rhythm([[1, TA], [1, NONE], [1, TA]], 4, 2), L4).rests.map((r) => [r.at, r.beats])).toEqual([[0, 2], [3, 1], [5, 1], [6, 2]]);
    });

    it('its clef is two strokes and its time signature stands about the line, before the first box; with no bars there is no time signature and no bar line', () => {
        for (const time of [4, 3, 2] as const) {
            const g = page(time), s = scene(rhythm([[1, TA]], time), g.layout);
            expect(s.time!.digits).toEqual([String(time), '4']);
            // The upper digit's foot is on the line and the lower one's two spaces under it, so the pair stands about the line.
            expect(s.time!.baselines.map((y) => y - Y)).toEqual([expect.closeTo(0.02 * S, 9), expect.closeTo(2.02 * S, 9)]);
            const [a, b] = s.clef, wide = LINE.clef.stroke * S;
            expect(a).toBeGreaterThan(s.left);
            expect(b).toBeGreaterThan(a + wide);
            const half = (TIME_DIGITS.size * S * 0.62) / 2;
            expect(s.time!.x - half, `${time}: the time signature is clear of the clef`).toBeGreaterThan(b + wide);
            expect(s.time!.x + half, `${time}: and of the first box`).toBeLessThan(g.layout.firstBox);
            expect(s.closed).toBe(true);
            // A bar line in the middle of the gap between two bars; the line's own end closes the last.
            expect(s.bars).toHaveLength(g.layout.perLine / time - 1);
            s.bars.forEach((x, i) => {
                const before = boxAt(g.layout, (i + 1) * time - 1), after = boxAt(g.layout, (i + 1) * time);
                expect(x).toBeCloseTo((before.x + before.width + after.x) / 2, 9);
            });
        }
        const free = scene(rhythm([[1, TA], [2, TA]], FREE), FREE8);
        expect([free.time, free.bars, free.closed]).toEqual([null, [], false]);
        expect(free.clef[1] + LINE.clef.stroke * S).toBeLessThan(FREE8.firstBox);
        // A piece with no bars cuts nothing but at a page's end: a sound of four beats from the third is one note.
        expect(scene(rhythm([[2, TA], [4, TA]], FREE), FREE8).heads.map((h) => h.kind)).toEqual(['minim', 'semibreve']);
    });

    it('stops where its part does: no box, bar line or line after that beat, and nothing at all on a page past it', () => {
        const r = rhythm([[1, TA], [1, TA_DI], [2, TA]]);
        const s = scene(r, L4, 0, 4);
        expect(s.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3]);
        expect(s.bars).toEqual([]);
        expect(s.right).toBeCloseTo(boxAt(L4, 3).x + L4.boxWidth + STAVE_PAGE.endPad * S, 9);
        expect(scene(r, L4, 0, 8).right).toBe(L4.lineEnd);
        expect(scene(r, L4, 0, 8).bars).toHaveLength(1);
        expect(scene(r, L4, 0, 20).right).toBe(L4.lineEnd);
        expect(lineScene(r, 1, L4, 8)).toBeNull();
        expect(lineScene(r, 1, L4, 4)).toBeNull();
        expect(lineScene(r, 1, L4, 12)?.boxes.map((b) => b.index)).toEqual([8, 9, 10, 11]);
    });

    it('beside a stave it has the stave\'s columns, and its time signature stands straight over the stave\'s', () => {
        const alone = page(4), beside = page(4, [{ as: 'line' }, { as: 'stave', key: { name: 'D', tonic: 50, signs: [{ step: 8, sharp: true }, { step: 5, sharp: true }] } as never }]);
        expect(beside.layout.firstBox).toBeGreaterThan(alone.layout.firstBox);
        for (const g of [alone, beside]) expect(g.layout.firstBox - scene(rhythm([[1, TA]]), g.layout).time!.x).toBeCloseTo((STAVE_PAGE.time / 2 + TIME_DIGITS.nudge) * S, 9);
    });
});

describe('what is painted for a line', () => {
    class FakePath { constructor(readonly d?: string) {} moveTo() {} lineTo() {} closePath() {} }
    beforeAll(() => { (globalThis as { Path2D?: unknown }).Path2D = FakePath; });
    const rects = (calls: ReturnType<typeof recorder>['calls'], style = INK) => calls.filter((c) => c.name === 'fillRect' && c.state.fillStyle === style).map((c) => (c.args as number[]).map((v) => Math.round(v * 1e6) / 1e6));
    const r6 = (list: readonly number[]) => list.map((v) => Math.round(v * 1e6) / 1e6);

    it('its boxes first, dashed as the stave\'s; then one line, a stroke at each bar and at its end, the clef\'s two strokes and every beam, in ink', () => {
        const s = scene(rhythm([[1, TA_KA_DI_MI], [1, THREE], [2, TA], [1, TA_MI], [1, NONE], [2, TA]]));
        const r = recorder();
        paintLine(r.ctx, s);
        const boxes = r.calls.filter((c) => c.name === 'stroke' && c.state.strokeStyle === BOX_LOOK.beat.stroke);
        expect(boxes.map((c) => c.path[0].args.slice(0, 4))).toEqual(s.boxes.map((b) => [b.rect.x, b.rect.y, b.rect.width, b.rect.height]));
        expect(r.calls.indexOf(boxes[boxes.length - 1])).toBeLessThan(r.calls.findIndex((c) => c.name === 'fillRect'));
        const line = NOTE.line * S, bar = NOTE.bar * S;
        const upright = (x: number) => r6([x - bar / 2, Y - LINE.bar * S, bar, 2 * LINE.bar * S]);
        expect(rects(r.calls)).toEqual([
            r6([s.left, Y - line / 2, s.right - s.left, line]),
            ...[...s.bars, s.right].map(upright),
            ...s.clef.map((x) => r6([x, Y - S, LINE.clef.stroke * S, 2 * S])),
            ...s.beams.map((b) => r6([b.from, b.y, b.to - b.from, b.thick])),
        ]);
        expect(s.bars).toHaveLength(1);
        expect(s.beams).toHaveLength(1 + 3 + 1 + 1 + 1);
    });

    it('its time signature, and a triplet\'s 3, written in the app\'s type', () => {
        const s = scene(rhythm([[1, THREE], [1, TA], [2, TA]], 3), page(3).layout);
        const r = recorder();
        paintLine(r.ctx, s);
        const words = r.calls.filter((c) => c.name === 'fillText');
        expect(words.map((c) => [c.args[0], c.args[1], c.args[2], c.state.font, c.state.textAlign, c.state.fillStyle])).toEqual([
            ['3', s.time!.x, s.time!.baselines[0], `700 ${TIME_DIGITS.size * S}px Andika, sans-serif`, 'center', INK],
            ['4', s.time!.x, s.time!.baselines[1], `700 ${TIME_DIGITS.size * S}px Andika, sans-serif`, 'center', INK],
            ['3', s.threes[0].x, s.threes[0].y, `700 ${LINE.three.size * S}px Andika, sans-serif`, 'center', INK],
        ]);
    });

    it('with no bars, no bar line and no line at its end; and the context is left as it was given', () => {
        const s = scene(rhythm([[1, TA], [1, NONE], [2, TA]], FREE), FREE8, 0, 4);
        const r = recorder({ name: 'frame' }, { globalAlpha: 0.5, fillStyle: '#123456' });
        paintLine(r.ctx, s);
        // The line and the clef's two strokes, and not one more.
        expect(rects(r.calls)).toHaveLength(3);
        expect([r.open(), r.unmatched()]).toEqual([0, 0]);
        expect(r.state()).toEqual({ ...START, globalAlpha: 0.5, fillStyle: '#123456' });
        // One rest, from the stave's own shapes.
        expect(r.calls.filter((c) => c.name === 'fill' && c.args[0] instanceof FakePath)).toHaveLength(1);
    });
});

describe('a beat of several sounds in words', () => {
    it('is said as a teacher says it, the same note beside itself counted', () => {
        const said = (onsets: Onset[]) => saidOf(note(1, onsets).broken!);
        expect([TA_DI, TA_KA_DI_MI, TA_KA_DI, TA_DI_MI, TA_MI, THREE].map(said)).toEqual([
            'two quavers', 'four semiquavers', 'two semiquavers and a quaver', 'a quaver and two semiquavers', 'a dotted quaver and a semiquaver', 'a triplet',
        ]);
        expect(said([[0, 1], [1, 4]])).toBe('a semiquaver and a dotted quaver');
        expect(said([[0, 1], [1, 4], [3, 4]])).toBe('a semiquaver, a quaver and a semiquaver');
    });
});
