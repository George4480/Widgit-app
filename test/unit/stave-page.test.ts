import { beforeAll, describe, expect, it } from 'vitest';
import {
    BAR_REST_PATH, BOX_LOOK, FLAT_PATH, GHOST_ALPHA, HOLD, LIT_LOOK, MINIM_REST_PATH, NOTE, NOTE_ICON_ROOM, REST_PATH, REST_SHAPES,
    SHARP_PARTS, TIE, TIME_DIGITS, noteIcon, paintLitBox, paintScene, sceneUpTo, staveScene, type NoteIcon,
} from '../../src/notation/stave-page';
import { CLEF_BALL, CLEF_PATH, INK } from '../../src/notation/stave';
import {
    BELL_COLOURS, FREE, NEW_TUNE, STAVE_KEYS, STAVE_PAGE, TIMES, barLinesOf, boxOf, freeLayoutOf, keyOfTune, layoutOf, lineBandOf, staveTop, stepY, write,
    type FreeTune, type StaveTune,
} from '../../src/notation/stave-board';

const S = STAVE_PAGE.space;
const KEY = { C: 60, G: 55, D: 50, F: 53, Bb: 58 } as const;

/** A tune written from the first box, one note (a line or space) or rest (null) after another: [step, beats]. */
function tune(list: readonly (readonly [number | null, number])[], look: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...look, notes: [] };
    let at = 0;
    for (const [step, beats] of list) {
        t = write(t, at, step, beats);
        at += step === null ? 1 : beats;
    }
    return t;
}

const layout4 = layoutOf(4, keyOfTune(NEW_TUNE));
const mid = (index: number, layout = layout4) => { const r = boxOf(layout, index).rect; return r.x + r.width / 2; };
const end = (index: number, layout = layout4) => { const r = boxOf(layout, index).rect; return r.x + r.width; };
const top0 = staveTop(0);

describe('a stave board page: what goes where', () => {
    it('draws six staves a page, each with its clef, key signature and bar lines, the time signature on the board\'s first line only', () => {
        const t = tune([], { tonic: KEY.G });
        const layout = layoutOf(4, keyOfTune(t));
        const scene = staveScene(t, 0);
        expect(scene.staves.map((s) => s.top)).toEqual([0, 1, 2, 3, 4, 5].map(staveTop));
        for (const st of scene.staves) {
            expect([st.left, st.right, st.clefX]).toEqual([STAVE_PAGE.left, STAVE_PAGE.right, STAVE_PAGE.left + 0.35 * S]);
            expect(st.signs).toEqual([{ x: STAVE_PAGE.left + (STAVE_PAGE.clef + 0.55) * S, y: stepY(st.top, 8), sharp: true }]);
            expect(st.bars).toEqual(barLinesOf(layout));
            expect(st.bars).toHaveLength(3);
        }
        expect(scene.staves.map((s) => s.time !== null)).toEqual([true, false, false, false, false, false]);
        const time = scene.staves[0].time!;
        expect(time.digits).toEqual(['4', '4']);
        expect(time.baselines).toEqual([top0 + 2.02 * S, top0 + 4.02 * S]);
        // In its own room: right of the key signature's sharp, left of the first box.
        expect(time.x).toBeCloseTo(STAVE_PAGE.left + (3 + 0.3 + 1.1 + 2.7 / 2 - 0.15) * S);
        expect(time.x - 1.1 * S).toBeGreaterThan(scene.staves[0].signs[0].x + 0.55 * S);
        expect(time.x + 1.1 * S).toBeLessThan(layout.firstBox);
        expect(staveScene(t, 1).staves.every((s) => s.time === null)).toBe(true);
        expect(staveScene(tune([], { time: 3 }), 0).staves[0].time!.digits).toEqual(['3', '4']);
        expect(staveScene(tune([], { time: 2 }), 0).staves[0].time!.digits).toEqual(['2', '4']);
        expect(staveScene(tune([], { time: 3 }), 0).staves[0].bars).toHaveLength(4);
    });

    it('writes each key\'s sharps or flats on their own lines and spaces, a little apart', () => {
        const signs = (tonic: number) => staveScene(tune([], { tonic }), 0).staves[2].signs
            .map((s) => ({ step: (staveTop(2) + 4 * S - s.y) / (S / 2), sharp: s.sharp, x: (s.x - STAVE_PAGE.left) / S - STAVE_PAGE.clef }));
        expect(signs(KEY.C)).toEqual([]);
        expect(signs(KEY.G).map((s) => [s.step, s.sharp])).toEqual([[8, true]]);
        expect(signs(KEY.D).map((s) => [s.step, s.sharp])).toEqual([[8, true], [5, true]]);
        expect(signs(KEY.F).map((s) => [s.step, s.sharp])).toEqual([[4, false]]);
        expect(signs(KEY.Bb).map((s) => [s.step, s.sharp])).toEqual([[4, false], [7, false]]);
        for (const tonic of [KEY.G, KEY.D, KEY.F, KEY.Bb]) expect(signs(tonic)[0].x).toBeCloseTo(0.55);
        expect(signs(KEY.D)[1].x - signs(KEY.D)[0].x).toBeCloseTo(STAVE_PAGE.sign);
        expect(signs(KEY.Bb)[1].x - signs(KEY.Bb)[0].x).toBeCloseTo(STAVE_PAGE.sign);
        // The time signature moves right to make room for them.
        const timeX = (tonic: number) => staveScene(tune([], { tonic }), 0).staves[0].time!.x;
        expect(timeX(KEY.Bb) - timeX(KEY.F)).toBeCloseTo(STAVE_PAGE.sign * S);
        expect(timeX(KEY.F) - timeX(KEY.C)).toBeCloseTo((STAVE_PAGE.signPad + STAVE_PAGE.sign) * S);
    });

    it('puts a dashed box on every beat of the page, and the box the next note goes in in blue', () => {
        const scene = staveScene(NEW_TUNE, 1, { next: 100 });
        expect(scene.boxes.map((b) => b.index)).toEqual(Array.from({ length: layout4.perPage }, (_, i) => layout4.perPage + i));
        for (const b of scene.boxes) expect(b.rect).toEqual(boxOf(layout4, b.index).rect);
        expect(scene.boxes.filter((b) => b.look === 'next').map((b) => b.index)).toEqual([100]);
        expect(scene.boxes.filter((b) => b.look !== 'next').every((b) => b.look === 'beat')).toBe(true);
        expect(staveScene(NEW_TUNE, 0, { next: 100 }).boxes.every((b) => b.look === 'beat')).toBe(true);
        expect(staveScene(tune([], { time: 3 }), 0).boxes).toHaveLength(15 * 6);
    });

    it('draws each note in its boxes, as long as it is held, with a soft bar through the boxes after its head', () => {
        // C D E(minim) | F(semibreve) | G(dotted minim) rest
        const scene = staveScene(tune([[-2, 1], [-1, 1], [0, 2], [1, 4], [2, 3], [null, 1]]), 0);
        expect(scene.heads.map((h) => [h.at, h.kind, h.step])).toEqual([
            [0, 'crotchet', -2], [1, 'crotchet', -1], [2, 'minim', 0], [4, 'semibreve', 1], [8, 'dotted', 2],
        ]);
        for (const h of scene.heads) {
            expect(h.x).toBeCloseTo(mid(h.at));
            expect(h.y).toBe(stepY(top0, h.step));
            expect([h.ghost, h.colour]).toEqual([false, null]);
        }
        // Each bar says the box its head is in and how many boxes it fills, its head's included.
        expect(scene.holds).toEqual([
            { at: 2, beats: 2, from: mid(2) + HOLD.from * S, to: end(3) - HOLD.end * S, y: stepY(top0, 0) },
            { at: 4, beats: 4, from: mid(4) + HOLD.from * S, to: end(7) - HOLD.end * S, y: stepY(top0, 1) },
            { at: 8, beats: 3, from: mid(8) + HOLD.fromDotted * S, to: end(10) - HOLD.end * S, y: stepY(top0, 2) },
        ]);
        expect(scene.ties).toEqual([]);
    });

    it('stems a note up from the right of its head below the middle line, down from its left on the middle line and above, and a semibreve not at all', () => {
        const [a, b, c, whole] = staveScene(tune([[3, 1], [4, 1], [5, 2], [-2, 4]]), 0).heads;
        const rx = NOTE.head.rx * NOTE.stem.inset * S, lift = NOTE.head.ry * NOTE.stem.from * S;
        expect(a.stem!.x).toBeCloseTo(a.x + rx);
        expect(a.stem!.from).toBeCloseTo(a.y - lift);
        expect(a.stem!.to).toBeCloseTo(a.y - 3.5 * S);
        expect(b.stem!.x).toBeCloseTo(b.x - rx);
        expect(b.stem!.from).toBeCloseTo(b.y + lift);
        expect(b.stem!.to).toBeCloseTo(b.y + 3.5 * S);
        expect(c.stem!.to).toBeCloseTo(c.y + 3.5 * S);
        expect(whole.kind).toBe('semibreve');
        expect(whole.stem).toBeNull();
        // Every stem stays inside its box, above and below the stave.
        for (const h of [a, b, c]) {
            const box = boxOf(layout4, h.at).rect;
            expect(Math.min(h.stem!.from, h.stem!.to)).toBeGreaterThan(box.y);
            expect(Math.max(h.stem!.from, h.stem!.to)).toBeLessThan(box.y + box.height);
        }
    });

    it('gives middle C its ledger line, and puts a dotted minim\'s dot after it, in the space above when the note is on a line', () => {
        const heads = staveScene(tune([[-2, 1], [-1, 1], [5, 1], [null, 1], [2, 3], [null, 1], [1, 3], [null, 1]]), 0).heads;
        expect(heads.map((h) => h.ledgers)).toEqual([[stepY(top0, -2)], [], [], [], []]);
        const [onLine, inSpace] = heads.slice(3);
        expect(onLine.dot).toEqual({ x: onLine.x + (NOTE.head.rx + NOTE.dot.gap) * S, y: onLine.y - S / 2 });
        expect(inSpace.dot).toEqual({ x: inSpace.x + (NOTE.head.rx + NOTE.dot.gap) * S, y: inSpace.y });
        expect(heads.slice(0, 3).every((h) => h.dot === null)).toBe(true);
    });

    it('a note held over two bar lines is written three times, each tie between the two heads beside it', () => {
        // 2/4: E, then G from the bar's second beat, held four beats: a crotchet, a minim and a crotchet, tied.
        const t = tune([[0, 1], [2, 4]], { time: 2 });
        const layout = layoutOf(2, keyOfTune(t));
        const scene = staveScene(t, 0);
        expect(scene.heads.map((h) => [h.at, h.kind])).toEqual([[0, 'crotchet'], [1, 'crotchet'], [2, 'minim'], [4, 'crotchet']]);
        // The second tie is from the minim, the note's second head, not from its first.
        expect(scene.ties.map((x) => x.joins)).toEqual([[1, 2], [2, 4]]);
        expect(scene.ties.map((x) => [x.from, x.to])).toEqual([
            [mid(1, layout) + TIE.inset * S, mid(2, layout) - TIE.inset * S],
            [mid(2, layout) + TIE.inset * S, mid(4, layout) - TIE.inset * S],
        ]);
        // The minim's bar says the minim's box.
        expect(scene.holds.map((h) => [h.at, h.beats])).toEqual([[2, 2]]);
        expect(scene.names.map((n) => n.at)).toEqual([0, 1]);
    });

    it('ties a note held over a bar line to the rest of it, on the side away from its stems, flatter under the lowest notes', () => {
        // E E E, then B from the last beat of the bar, held three beats: a crotchet tied over the bar line to a minim.
        const scene = staveScene(tune([[0, 1], [0, 1], [0, 1], [4, 3]]), 0);
        expect(scene.heads.map((h) => [h.at, h.kind])).toEqual([[0, 'crotchet'], [1, 'crotchet'], [2, 'crotchet'], [3, 'crotchet'], [4, 'minim']]);
        // The tie says which two heads it ties, each by its box (See Song's lanes leave a tie out where a stage hides either).
        expect(scene.ties).toEqual([{ joins: [3, 4], from: mid(3) + TIE.inset * S, to: mid(4) - TIE.inset * S, y: stepY(top0, 4) - TIE.offset * S, below: false, depth: TIE.depth * S }]);
        // The bar is the part's after the bar line: it says that part's box, not the note's first.
        expect(scene.holds.map((h) => [h.at, h.beats, h.from])).toEqual([[4, 2, mid(4) + HOLD.from * S]]);
        // Its pitch is written once, under its first part.
        expect(scene.names.map((n) => [n.x, n.text])).toEqual([[mid(0), 'E'], [mid(1), 'E'], [mid(2), 'E'], [mid(3), 'B']]);
        const tieOf = (step: number) => staveScene(write(NEW_TUNE, 3, step, 2), 0).ties[0];
        expect(tieOf(2)).toMatchObject({ y: stepY(top0, 2) + TIE.offset * S, below: true, depth: TIE.depth * S });
        expect(tieOf(3).below).toBe(true);
        expect(tieOf(0).depth).toBe(TIE.depth * S);
        expect(tieOf(-1).depth).toBe(TIE.lowDepth * S);
        expect(tieOf(-2).depth).toBe(TIE.lowDepth * S);
        // Under middle C, the tie keeps clear of the pitch written under it.
        const low = tieOf(-2);
        expect(low.y + low.depth / 2).toBeLessThan(top0 + (STAVE_PAGE.name.y - STAVE_PAGE.name.size * 0.75) * S);
    });

    it('draws a page cut into other lines, as See Song\'s lanes cut it: the lines it has, their boxes, the time only on the first', () => {
        const lanes = layoutOf(4, keyOfTune(NEW_TUNE), { bars: 1, lines: 2, right: 420 });
        const scene = staveScene(NEW_TUNE, 0, {}, lanes);
        expect(scene.layout).toBe(lanes);
        expect(scene.staves.map((s) => [s.line, s.top, s.left, s.right, s.bars])).toEqual([[0, top0, STAVE_PAGE.left, 420, []], [1, staveTop(1), STAVE_PAGE.left, 420, []]]);
        expect(scene.staves.map((s) => s.time !== null)).toEqual([true, false]);
        expect(scene.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(scene.boxes.map((b) => b.rect)).toEqual(scene.boxes.map((b) => boxOf(lanes, b.index).rect));
        expect(staveScene(NEW_TUNE, 1, {}, lanes).boxes.map((b) => b.index)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
        // A note held over the bar line, which is a line's end there, is tied in two halves, as over any line's end.
        const t = write(NEW_TUNE, 3, 2, 2);
        const cut = staveScene(t, 0, {}, lanes);
        expect(cut.heads.map((h) => [h.at, h.y])).toEqual([[3, stepY(top0, 2)], [4, stepY(staveTop(1), 2)]]);
        expect(cut.ties).toEqual([
            { joins: [3, 4], from: mid(3, lanes) + TIE.inset * S, to: 420 + TIE.out * S, y: stepY(top0, 2) + TIE.offset * S, below: true, depth: TIE.depth * S },
            { joins: [3, 4], from: lanes.firstBox - TIE.in * S, to: mid(4, lanes) - TIE.inset * S, y: stepY(staveTop(1), 2) + TIE.offset * S, below: true, depth: TIE.depth * S },
        ]);
        expect(staveScene(t, 0).ties, 'on the board\'s own page it is one tie within a line').toHaveLength(1);
    });

    it('ties a note held over a line\'s end in two halves, and over a page\'s end with one half on each page', () => {
        const scene = staveScene(write(NEW_TUNE, 15, 2, 3), 0);
        expect(scene.heads.map((h) => [h.at, h.kind, h.y])).toEqual([[15, 'crotchet', stepY(top0, 2)], [16, 'minim', stepY(staveTop(1), 2)]]);
        expect(scene.ties).toEqual([
            { joins: [15, 16], from: mid(15) + TIE.inset * S, to: layout4.lineEnd + TIE.out * S, y: stepY(top0, 2) + TIE.offset * S, below: true, depth: TIE.depth * S },
            { joins: [15, 16], from: layout4.firstBox - TIE.in * S, to: mid(16) - TIE.inset * S, y: stepY(staveTop(1), 2) + TIE.offset * S, below: true, depth: TIE.depth * S },
        ]);
        // The halves are long enough to see: past the closing bar line, and from before the first box.
        expect(scene.ties[0].to).toBeGreaterThan(layout4.lineEnd);
        expect(scene.ties[0].to - scene.ties[0].from).toBeGreaterThan(S);
        const over = write(NEW_TUNE, layout4.perPage - 1, 2, 2);
        const [p0, p1] = [staveScene(over, 0), staveScene(over, 1)];
        expect(p0.heads.map((h) => h.at)).toEqual([layout4.perPage - 1]);
        expect(p1.heads.map((h) => h.at)).toEqual([layout4.perPage]);
        expect(p0.ties.map((t) => [t.y, t.to])).toEqual([[stepY(staveTop(5), 2) + TIE.offset * S, layout4.lineEnd + TIE.out * S]]);
        expect(p1.ties.map((t) => [t.y, t.from])).toEqual([[stepY(top0, 2) + TIE.offset * S, layout4.firstBox - TIE.in * S]]);
        // Each half says both heads, the one on the other page too.
        expect([p0.ties[0].joins, p1.ties[0].joins]).toEqual([[layout4.perPage - 1, layout4.perPage], [layout4.perPage - 1, layout4.perPage]]);
        expect(p0.names).toHaveLength(1);
        expect(p1.names).toEqual([]);
        // A note held within a line of the next page adds nothing to this one.
        expect(staveScene(write(NEW_TUNE, layout4.perPage + 3, 2, 3), 0)).toMatchObject({ heads: [], ties: [], holds: [], names: [] });
    });

    it('writes the rests of each bar the tune reaches as its strong beats group them: a crotchet or minim rest in its first box, a whole-bar rest in the middle of its bar, none in the empty bars after it', () => {
        // Bar 1: a note, two boxes left empty, a note | bar 2: a box left empty, a rest written, the rest of the bar filled.
        const t = write(write(write(NEW_TUNE, 0, 2, 1), 3, 2, 1), 5, null, 1);
        const rests = staveScene(t, 0).rests;
        // Bar 1's silent beats are 2 and 3, across its middle: two crotchet rests. Bar 2 has no note: a whole-bar rest.
        expect(rests.map((r) => [r.at, r.beats, r.kind])).toEqual([[1, 1, 'crotchet'], [2, 1, 'crotchet'], [4, 4, 'bar']]);
        expect(rests.map((r) => r.y)).toEqual([top0 + 2 * S, top0 + 2 * S, top0 + 2 * S]);
        expect(rests.slice(0, 2).map((r) => r.x)).toEqual([mid(1), mid(2)]);
        // The whole-bar rest in the middle of its bar's boxes: between beats 2 and 3 in 4/4.
        expect(rests[2].x).toBeCloseTo((boxOf(layout4, 4).rect.x + end(7)) / 2, 9);
        expect(rests[2].x).toBeGreaterThan(end(5));
        expect(rests[2].x).toBeLessThan(boxOf(layout4, 6).rect.x);
        // A note on page 2: every bar before it is reached, so each bar with no note is a whole-bar rest, on every line.
        const long = write(t, layout4.perPage + 4, 2, 1);
        expect(staveScene(long, 1).rests.map((r) => [r.at, r.kind])).toEqual([[96, 'bar'], [101, 'crotchet'], [102, 'minim']]);
        expect(staveScene(long, 1).rests[0].y).toBe(top0 + 2 * S);
        expect(staveScene(long, 0).rests.map((r) => r.at)).toEqual([1, 2, 4, ...Array.from({ length: 22 }, (_, i) => 8 + 4 * i)]);
        const line1 = staveScene(long, 0).rests.find((r) => r.at === 20)!;
        expect([line1.kind, line1.y]).toEqual(['bar', staveTop(1) + 2 * S]);
        expect(line1.x).toBeCloseTo((boxOf(layout4, 20).rect.x + end(23)) / 2, 9);
        expect(staveScene(NEW_TUNE, 0).rests).toEqual([]);
        // The rests fill the bar a note is written in, fewer as it fills, in each time; a bar the tune fills has none.
        const crotchet = staveScene(tune([[2, 1]]), 0).rests;
        expect(crotchet.map((r) => [r.at, r.kind]), 'a crotchet, a crotchet rest and a minim rest').toEqual([[1, 'crotchet'], [2, 'minim']]);
        expect(crotchet.map((r) => [r.x, r.y]), 'the minim rest in its first box, as a minim is').toEqual([[mid(1), top0 + 2 * S], [mid(2), top0 + 2 * S]]);
        expect(staveScene(tune([[2, 1], [2, 2]]), 0).rests.map((r) => [r.at, r.kind])).toEqual([[3, 'crotchet']]);
        expect(staveScene(tune([[2, 1], [2, 1]], { time: 3 }), 0).rests.map((r) => [r.at, r.kind])).toEqual([[2, 'crotchet']]);
        expect(staveScene(tune([[2, 1]], { time: 3 }), 0).rests.map((r) => [r.at, r.kind]), 'never a minim rest on beats 2 and 3 of 3/4').toEqual([[1, 'crotchet'], [2, 'crotchet']]);
        expect(staveScene(tune([[2, 1], [2, 1], [2, 1]], { time: 2 }), 0).rests.map((r) => [r.at, r.kind])).toEqual([[3, 'crotchet']]);
        expect(staveScene(tune([[2, 2], [2, 1]], { time: 3 }), 0).rests).toEqual([]);
        // A rest written first in a bar fills it as a note does: a whole-bar rest, in the middle of the bar in each time.
        expect(staveScene(tune([[2, 4], [null, 1]]), 0).rests.map((r) => [r.at, r.beats, r.kind])).toEqual([[4, 4, 'bar']]);
        const in3 = layoutOf(3, keyOfTune(NEW_TUNE)), in2 = layoutOf(2, keyOfTune(NEW_TUNE));
        const bar3 = staveScene(tune([[null, 1]], { time: 3 }), 0).rests;
        expect(bar3.map((r) => [r.at, r.beats, r.kind])).toEqual([[0, 3, 'bar']]);
        expect(bar3[0].x, 'in 3/4, over beat 2').toBeCloseTo(mid(1, in3), 9);
        const bar2 = staveScene(tune([[null, 1]], { time: 2 }), 0).rests;
        expect(bar2.map((r) => [r.at, r.beats, r.kind])).toEqual([[0, 2, 'bar']]);
        expect(bar2[0].x, 'in 2/4, between its beats').toBeCloseTo((end(0, in2) + boxOf(in2, 1).rect.x) / 2, 9);
        // A held note's boxes are not silent.
        expect(staveScene(tune([[2, 4], [2, 4]]), 0).rests).toEqual([]);
    });

    it('writes each note\'s pitch under it, as the key names it, when Show the pitch is on', () => {
        const t = tune([[1, 1], [-2, 2], [4, 1]], { tonic: KEY.G });
        const y = top0 + STAVE_PAGE.name.y * S;
        // Each says the box its note's head is in, too.
        expect(staveScene(t, 0).names).toEqual([{ at: 0, x: mid(0, layoutOf(4, keyOfTune(t))), y, text: 'F♯' }, { at: 1, x: mid(1, layoutOf(4, keyOfTune(t))), y, text: 'C' }, { at: 3, x: mid(3, layoutOf(4, keyOfTune(t))), y, text: 'B' }]);
        expect(staveScene({ ...t, tonic: KEY.F }, 0).names.map((n) => n.text)).toEqual(['F', 'C', 'B♭']);
        expect(staveScene({ ...t, names: false }, 0).names).toEqual([]);
        expect(staveScene(write(t, 17, 2, 1), 0).names[3]).toEqual({ at: 17, x: mid(17, layoutOf(4, keyOfTune(t))), y: staveTop(1) + STAVE_PAGE.name.y * S, text: 'G' });
        // Below the box, clear of the next stave's.
        expect(y - STAVE_PAGE.name.size * 0.75 * S).toBeGreaterThan(boxOf(layout4, 0).rect.y + boxOf(layout4, 0).rect.height);
        expect(y + STAVE_PAGE.name.size * 0.25 * S).toBeLessThan(boxOf(layout4, layout4.perLine).rect.y);
    });

    it('colours each head by its scale point in the key when Bell colours is on: in G, G is red', () => {
        // G A B C D E F♯: do re mi fa sol la ti in G.
        const t = tune([2, 3, 4, -2, -1, 0, 1].map((step) => [step, 1] as const), { tonic: KEY.G, colours: true });
        expect(staveScene(t, 0).heads.map((h) => h.colour)).toEqual([...BELL_COLOURS]);
        expect(staveScene({ ...t, tonic: KEY.C }, 0).heads[0].colour).toBe(BELL_COLOURS[4]);
        expect(staveScene({ ...t, tonic: KEY.F }, 0).heads[0].colour).toBe(BELL_COLOURS[1]);
        expect(staveScene({ ...t, colours: false }, 0).heads.every((h) => h.colour === null)).toBe(true);
        // Both parts of a tied note.
        expect(staveScene(tune([[0, 1], [0, 1], [0, 1], [2, 2]], { tonic: KEY.G, colours: true }), 0).heads.slice(3).map((h) => h.colour)).toEqual([BELL_COLOURS[0], BELL_COLOURS[0]]);
    });

    it('shows a note not yet written where a click would write it, as long as it would be held in its bar, see-through', () => {
        const t = tune([[0, 1]], { colours: true });
        const ghosts = (ghost: { index: number; step: number; beats?: number }) => staveScene(t, 0, { ghost }).heads.filter((h) => h.ghost);
        expect(ghosts({ index: 5, step: 3 })).toEqual([expect.objectContaining({ at: 5, kind: 'crotchet', step: 3, x: mid(5), y: stepY(top0, 3), colour: BELL_COLOURS[5] })]);
        expect(ghosts({ index: 21, step: -2 })[0]).toMatchObject({ y: stepY(staveTop(1), -2), ledgers: [stepY(staveTop(1), -2)] });
        expect(ghosts({ index: 4, step: 3, beats: 4 })[0].kind).toBe('semibreve');
        expect(ghosts({ index: 6, step: 3, beats: 4 })[0].kind).toBe('minim');
        expect(ghosts({ index: 7, step: 3, beats: 3 })[0].kind).toBe('crotchet');
        expect(ghosts({ index: layout4.perPage, step: 3 })).toEqual([]);
        expect(staveScene(t, 0).heads.some((h) => h.ghost)).toBe(false);
        expect(staveScene({ ...t, colours: false }, 0, { ghost: { index: 5, step: 3 } }).heads[1].colour).toBeNull();
    });
});

// ---- Painting, recorded ----

/** A stand-in for Path2D: what was drawn on it. */
class FakePath {
    readonly ops: { op: string; args: number[] }[] = [];
    constructor(readonly d?: string) {}
    moveTo(...args: number[]) { this.ops.push({ op: 'moveTo', args }); }
    lineTo(...args: number[]) { this.ops.push({ op: 'lineTo', args }); }
    closePath() { this.ops.push({ op: 'closePath', args: [] }); }
}

interface State {
    fillStyle: string; strokeStyle: string; lineWidth: number; globalAlpha: number; globalCompositeOperation: string;
    lineDash: number[]; font: string; textAlign: string; transform: number[]; [name: string]: unknown;
}
interface Call { name: string; args: unknown[]; state: State; path: { op: string; args: unknown[] }[] }

/** A 2D context that records each call with the state it was made in and the path drawn so far. */
function recorder() {
    const calls: Call[] = [];
    let state: State = {
        fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
        lineDash: [], font: '10px sans-serif', textAlign: 'start', transform: [1, 0, 0, 1, 0, 0],
    };
    const stack: State[] = [];
    let path: { op: string; args: unknown[] }[] = [];
    const ctx = new Proxy({}, {
        get(_, name: string) {
            if (name in state) return state[name];
            return (...args: number[]) => {
                const [a, b, c, d, e, f] = state.transform;
                if (name === 'save') stack.push({ ...state });
                else if (name === 'restore') state = stack.pop()!;
                else if (name === 'beginPath') path = [];
                else if (name === 'setLineDash') state.lineDash = [...(args[0] as unknown as number[])];
                else if (name === 'translate') state.transform = [a, b, c, d, a * args[0] + c * args[1] + e, b * args[0] + d * args[1] + f];
                else if (name === 'scale') state.transform = [a * args[0], b * args[0], c * args[1], d * args[1], e, f];
                else if (['moveTo', 'lineTo', 'ellipse', 'arc', 'roundRect', 'quadraticCurveTo', 'closePath'].includes(name)) path.push({ op: name, args });
                calls.push({ name, args, state: { ...state, lineDash: [...state.lineDash] }, path: [...path] });
            };
        },
        set(_, name: string, value) {
            state[name] = value;
            return true;
        },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

/** The calls that filled or stroked, each with the path it painted. */
const painted = (calls: Call[], name: 'fill' | 'stroke') => calls.filter((c) => c.name === name);
/** The fills of the path drawn on the context (not of a shape handed to fill). */
const pathFills = (calls: Call[]) => painted(calls, 'fill').filter((c) => !(c.args[0] instanceof FakePath));
/** The fills of a shape handed to fill, `d` its outline (or any shape built from strokes, for undefined). */
const shapeFills = (calls: Call[], d?: string) => painted(calls, 'fill').filter((c) => c.args[0] instanceof FakePath && (c.args[0] as FakePath).d === d);
const shapeAt = (x: number, y: number) => [S, 0, 0, S, x, y];
const lastIndex = (calls: Call[], test: (c: Call) => boolean) => calls.map(test).lastIndexOf(true);

describe('a stave board page: painting it', () => {
    beforeAll(() => {
        (globalThis as { Path2D?: unknown }).Path2D = FakePath;
    });

    it('paints the page white, then its boxes: a beat\'s dashed, the next one\'s solid blue', () => {
        const { ctx, calls } = recorder();
        paintScene(ctx, staveScene(NEW_TUNE, 0, { next: 3 }));
        const white = calls.filter((c) => c.name === 'fillRect');
        expect(white).toMatchObject([{ args: [0, 0, STAVE_PAGE.width, STAVE_PAGE.height], state: { fillStyle: '#ffffff' } }]);
        expect(calls.findIndex((c) => c.name === 'fill' || c.name === 'stroke')).toBeGreaterThan(calls.indexOf(white[0]));
        const beats = painted(calls, 'stroke').filter((c) => c.state.strokeStyle === BOX_LOOK.beat.stroke);
        expect(beats).toHaveLength(layout4.perPage - 1);
        for (const c of beats) {
            expect(c.state.lineDash).toEqual([0.42 * S, 0.28 * S]);
            expect(c.state.lineWidth).toBeCloseTo(0.12 * S);
        }
        const r = boxOf(layout4, 3).rect;
        const next = painted(calls, 'stroke').filter((c) => c.state.strokeStyle === BOX_LOOK.next.stroke);
        expect(next).toHaveLength(1);
        expect(next[0].state.lineDash).toEqual([]);
        expect(next[0].state.lineWidth).toBeCloseTo(0.2 * S);
        expect(next[0].path).toEqual([{ op: 'roundRect', args: [r.x, r.y, r.width, r.height, STAVE_PAGE.box.radius * S] }]);
        expect(painted(calls, 'fill').filter((c) => c.state.fillStyle === BOX_LOOK.next.fill).map((c) => c.path)).toEqual([next[0].path]);
        // The stave is painted over the boxes, and the dashes stop at them.
        const firstInk = calls.findIndex((c) => c.name === 'stroke' && c.state.strokeStyle === INK);
        expect(calls.slice(firstInk).every((c) => c.name !== 'stroke' || c.state.lineDash.length === 0)).toBe(true);
        expect(lastIndex(calls, (c) => c.name === 'stroke' && c.state.strokeStyle === BOX_LOOK.beat.stroke)).toBeLessThan(firstInk);
    });

    it('on white paper that is laid already it paints no ground of its own, and all the rest as ever', () => {
        const scene = staveScene(NEW_TUNE, 0, { next: 3 }), own = recorder(), laid = recorder();
        paintScene(own.ctx, scene);
        paintScene(laid.ctx, scene, true);
        const said = (calls: Call[]) => calls.map((c) => [c.name, c.args, /^fill/.test(c.name) ? c.state.fillStyle : null]);
        const ground = own.calls.findIndex((c) => c.name === 'fillRect' && c.state.fillStyle === '#ffffff');
        expect(said(laid.calls)).toEqual(said(own.calls.filter((_, i) => i !== ground)));
    });
    it('paints no line down the stave of a tune with no bars, and no time signature: no bar line between its boxes and none at a line\'s end, where the tune ends too; its five lines stop where the scene says', () => {
        const key = keyOfTune(NEW_TUNE);
        const layout = freeLayoutOf(key, { beats: 4, lines: 2, right: 600 });
        const bare: FreeTune = { time: FREE, key, colours: false, names: false, notes: [] };
        const whole = staveScene(bare, 0, {}, layout);
        // The whole page, and the page stopped after six beats: a whole line, and a line that stops at the tune's end.
        for (const scene of [whole, sceneUpTo(whole, 6)]) {
            const { ctx, calls } = recorder();
            paintScene(ctx, scene);
            const ink = painted(calls, 'stroke').filter((c) => c.state.strokeStyle === INK);
            const across = ink.filter((c) => c.path[0].args[1] === c.path[1].args[1]);
            expect(across.map((c) => c.path.map((p) => p.args))).toEqual(scene.staves.flatMap((st) => [0, 1, 2, 3, 4].map((i) => [[st.left, st.top + i * S], [st.right, st.top + i * S]])));
            expect(ink.filter((c) => c.path[0].args[0] === c.path[1].args[0]), 'no line down the stave').toEqual([]);
            expect(ink.length, 'nothing in ink but the staves\' lines').toBe(5 * scene.staves.length);
            // And no time signature: nothing is written on a page with no notes.
            expect(calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])).toEqual([]);
        }
        // A page in bars with no notes has its time written, the two digits of it, once.
        const timed = recorder();
        paintScene(timed.ctx, staveScene({ ...NEW_TUNE, notes: [] }, 0));
        expect(timed.calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])).toEqual([String(NEW_TUNE.time), '4']);
        expect(sceneUpTo(whole, 6).staves[1].right).toBeLessThan(whole.staves[1].right);
        // With notes on it: stems go down from their heads, and still nothing runs from the top line to the bottom one.
        const notes = [{ at: 0, beats: 1, step: 0 }, { at: 1, beats: 2, step: 4 }, { at: 3, beats: 4, step: 6 }, { at: 7, beats: 1, step: 2 }];
        const sung = staveScene({ ...bare, notes }, 0, {}, layout);
        const { ctx, calls } = recorder();
        paintScene(ctx, sung);
        const down = painted(calls, 'stroke').filter((c) => c.state.strokeStyle === INK && c.path.length === 2 && c.path[0].args[0] === c.path[1].args[0]);
        expect(down.length, 'the stems').toBeGreaterThan(0);
        for (const st of sung.staves) {
            const full = down.filter((c) => Math.min(c.path[0].args[1] as number, c.path[1].args[1] as number) <= st.top && Math.max(c.path[0].args[1] as number, c.path[1].args[1] as number) >= st.top + 4 * S);
            expect(full, `line ${st.line}: no stroke from the top line to the bottom one`).toEqual([]);
        }
        // The same notes in 4/4 have a bar line after the fourth beat and one closing each line.
        const barred = staveScene(notes.reduce((t, n) => write(t, n.at, n.step, n.beats), { ...NEW_TUNE } as StaveTune), 0);
        const b = recorder();
        paintScene(b.ctx, barred);
        const lines = painted(b.calls, 'stroke').filter((c) => c.state.strokeStyle === INK && c.path.length === 2 && c.path[0].args[0] === c.path[1].args[0]
            && c.path[0].args[1] === barred.staves[0].top && c.path[1].args[1] === barred.staves[0].top + 4 * S);
        expect(lines.map((c) => c.path[0].args[0])).toEqual([...barred.staves[0].bars, barred.staves[0].right]);
    });

    it('paints each stave\'s five lines and its bar lines, its clef, its key signature, and the time signature on the first line', () => {
        const scene = staveScene(tune([], { tonic: KEY.Bb }), 0);
        const { ctx, calls } = recorder();
        paintScene(ctx, scene);
        const ink = painted(calls, 'stroke').filter((c) => c.state.strokeStyle === INK);
        const across = ink.filter((c) => c.path[0].args[1] === c.path[1].args[1]);
        expect(across.map((c) => c.path.map((p) => p.args))).toEqual(scene.staves.flatMap((st) => [0, 1, 2, 3, 4].map((i) => [[st.left, st.top + i * S], [st.right, st.top + i * S]])));
        for (const c of across) expect(c.state.lineWidth).toBeCloseTo((7 / 72) * S);
        const down = ink.filter((c) => c.path[0].args[0] === c.path[1].args[0]);
        expect(down.map((c) => c.path.map((p) => p.args))).toEqual(scene.staves.flatMap((st) => [...st.bars, st.right].map((x) => [[x, st.top], [x, st.top + 4 * S]])));
        for (const c of down) expect(c.state.lineWidth).toBeCloseTo(0.12 * S);
        const clefs = shapeFills(calls, CLEF_PATH);
        expect(clefs.map((c) => [c.state.transform, c.state.fillStyle])).toEqual(scene.staves.map((st) => [shapeAt(st.clefX, st.top), INK]));
        const balls = pathFills(calls).filter((c) => c.path.length === 1 && c.path[0].op === 'arc');
        expect(balls.map((c) => [c.path[0].args.slice(0, 3), c.state.transform])).toEqual(scene.staves.map((st) => [[CLEF_BALL.x, CLEF_BALL.y, CLEF_BALL.r], shapeAt(st.clefX, st.top)]));
        const flats = shapeFills(calls, FLAT_PATH);
        expect(flats.map((c) => [c.args[1], c.state.transform, c.state.fillStyle])).toEqual(
            scene.staves.flatMap((st) => st.signs.map((s) => ['evenodd', shapeAt(s.x, s.y), INK])));
        const digits = calls.filter((c) => c.name === 'fillText' && c.state.font === `700 ${TIME_DIGITS.size * S}px Andika, sans-serif`);
        const time = scene.staves[0].time!;
        expect(digits.map((c) => [c.args, c.state.textAlign, c.state.fillStyle])).toEqual([
            [['4', time.x, time.baselines[0]], 'center', INK], [['4', time.x, time.baselines[1]], 'center', INK],
        ]);
    });

    it('paints a sharp from strokes that are filled where they cross, and a flat\'s bowl with its hole', () => {
        const scene = staveScene(tune([], { tonic: KEY.D }), 0);
        const { ctx, calls } = recorder();
        paintScene(ctx, scene);
        const sharps = shapeFills(calls);
        expect(sharps.map((c) => [c.args[1], c.state.transform])).toEqual(scene.staves.flatMap((st) => st.signs.map((s) => ['nonzero', shapeAt(s.x, s.y)])));
        const sharp = sharps[0].args[0] as FakePath;
        expect(sharp.ops.filter((o) => o.op === 'closePath')).toHaveLength(4);
        // Filled nonzero, every stroke must wind the same way (as the uprights do), or where two cross would be a hole.
        const area = (part: readonly (readonly [number, number])[]) => part.reduce((sum, [x, y], i) => {
            const [nx, ny] = part[(i + 1) % part.length];
            return sum + x * ny - nx * y;
        }, 0);
        expect(SHARP_PARTS.map((part) => Math.sign(area(part)))).toEqual([1, 1, 1, 1]);
        expect(sharp.ops.filter((o) => o.op !== 'closePath').map((o) => o.args)).toEqual(SHARP_PARTS.flat());
        // The bars cross both uprights, and the sharp keeps to its room.
        for (const bar of SHARP_PARTS.slice(2)) expect([Math.min(...bar.map((p) => p[0])), Math.max(...bar.map((p) => p[0]))]).toEqual([-0.55, 0.55]);
        expect(Math.max(...SHARP_PARTS.flat().map((p) => Math.abs(p[0])))).toBeLessThan(STAVE_PAGE.sign / 2 + 0.01);
        // The flat: its stem rises two spaces; its bowl, with a hole cut by the second outline, sits on its line or space.
        const numbers = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
        const [outer, hole] = FLAT_PATH.split(' Z ').map(numbers);
        const ys = (list: number[]) => list.filter((_, i) => i % 2 === 1);
        const xs = (list: number[]) => list.filter((_, i) => i % 2 === 0);
        expect(Math.min(...ys(outer))).toBe(-2);
        expect(Math.max(...ys(outer))).toBeLessThan(0.7);
        expect(Math.min(...xs(hole))).toBeGreaterThanOrEqual(Math.max(...xs(outer).filter((x) => x < 0)));
        expect(Math.max(...xs(hole))).toBeLessThan(Math.max(...xs(outer)));
        expect(Math.max(...xs(outer)) - Math.min(...xs(outer))).toBeLessThan(STAVE_PAGE.sign);
    });

    it('paints each head in ink or its colour (a hollow one with its hole), its stem, ledger line and dot, and a ghost see-through', () => {
        // Middle C, a minim B, a rest | a dotted minim G, a rest | where a click would write an A.
        const t = tune([[-2, 1], [4, 2], [null, 1], [2, 3], [null, 1]], { colours: true });
        const scene = staveScene(t, 0, { ghost: { index: 8, step: 3 } });
        const { ctx, calls } = recorder();
        paintScene(ctx, scene);
        const heads = pathFills(calls).filter((c) => c.args[0] === 'evenodd');
        expect(heads).toHaveLength(4);
        const [c4, b4, g4, ghost] = scene.heads;
        expect(heads.map((c) => c.path.filter((p) => p.op === 'ellipse').length)).toEqual([1, 2, 2, 1]);
        expect(heads.map((c) => c.state.fillStyle)).toEqual([c4.colour, b4.colour, g4.colour, ghost.colour]);
        expect(heads.map((c) => c.state.globalAlpha)).toEqual([1, 1, 1, GHOST_ALPHA]);
        expect(heads[0].path.find((p) => p.op === 'ellipse')!.args).toEqual([c4.x, c4.y, NOTE.head.rx * S, NOTE.head.ry * S, NOTE.head.tilt, 0, Math.PI * 2]);
        expect(heads[1].path.filter((p) => p.op === 'ellipse')[1].args).toEqual([b4.x, b4.y, NOTE.head.rx * NOTE.hole.rx * S, NOTE.head.ry * NOTE.hole.ry * S, NOTE.head.tilt + NOTE.hole.turn, 0, Math.PI * 2]);
        // A coloured head keeps an ink edge.
        const edges = painted(calls, 'stroke').filter((c) => c.path.some((p) => p.op === 'ellipse'));
        expect(edges.map((c) => [c.state.strokeStyle, c.state.lineWidth, c.state.globalAlpha])).toEqual([
            [INK, NOTE.edge * S, 1], [INK, NOTE.edge * S, 1], [INK, NOTE.edge * S, 1], [INK, NOTE.edge * S, GHOST_ALPHA],
        ]);
        const lines = painted(calls, 'stroke').filter((c) => c.path.length === 2 && c.path[0].op === 'moveTo');
        const stems = lines.filter((c) => Math.abs(c.state.lineWidth - NOTE.stem.width * S) < 1e-9);
        expect(stems.map((c) => c.path.map((p) => p.args))).toEqual(scene.heads.map((h) => [[h.stem!.x, h.stem!.from], [h.stem!.x, h.stem!.to]]));
        expect(stems.map((c) => [c.state.strokeStyle, c.state.globalAlpha])).toEqual([[INK, 1], [INK, 1], [INK, 1], [INK, GHOST_ALPHA]]);
        const ledgers = lines.filter((c) => Math.abs(c.state.lineWidth - (7 / 72) * NOTE.ledger.weight * S) < 1e-9);
        expect(ledgers.map((c) => c.path.map((p) => p.args))).toEqual([[[c4.x - NOTE.ledger.half * S, c4.ledgers[0]], [c4.x + NOTE.ledger.half * S, c4.ledgers[0]]]]);
        const dots = pathFills(calls).filter((c) => c.path.length === 1 && c.path[0].op === 'arc' && c.state.transform[0] === 1);
        expect(dots.map((c) => [c.path[0].args.slice(0, 3), c.state.fillStyle])).toEqual([[[g4.dot!.x, g4.dot!.y, NOTE.dot.r * S], INK]]);
        // A semibreve's head is wider, its hole turned the other way, its ledger line longer.
        const whole = staveScene(tune([[-2, 4]]), 0);
        const w = recorder();
        paintScene(w.ctx, whole);
        const wholeHead = pathFills(w.calls).find((c) => c.args[0] === 'evenodd')!;
        const [ring, hole] = wholeHead.path.filter((p) => p.op === 'ellipse').map((p) => p.args);
        expect(ring.slice(2, 5)).toEqual([NOTE.wide.rx * S, NOTE.wide.ry * S, NOTE.wide.tilt]);
        expect(hole.slice(2, 5)).toEqual([NOTE.wide.rx * NOTE.hole.rx * S, NOTE.wide.ry * NOTE.hole.ry * S, NOTE.wide.tilt + NOTE.hole.wideTurn]);
        expect(wholeHead.state.fillStyle).toBe(INK);
        expect(painted(w.calls, 'stroke').some((c) => c.path.some((p) => p.op === 'ellipse'))).toBe(false);
        const x = whole.heads[0].x;
        expect(painted(w.calls, 'stroke').some((c) => c.path.length === 2 && c.path[0].args[0] === x - NOTE.ledger.wide * S && c.path[1].args[0] === x + NOTE.ledger.wide * S)).toBe(true);
    });

    it('paints the holds soft under the heads, the ties over them, each rest in its shape, and the pitches', () => {
        // E E E G | (G held) rest D | E E E B | (B held) and a crotchet rest and a minim rest | a bar left empty | G and its
        // bar's rests: G tied below, B tied above.
        const t = write(tune([[0, 1], [0, 1], [0, 1], [2, 3], [null, 1], [-1, 1], [0, 1], [0, 1], [0, 1], [4, 2]]), 20, 2, 1);
        const scene = staveScene(t, 0);
        const { ctx, calls } = recorder();
        paintScene(ctx, scene);
        const holds = pathFills(calls).filter((c) => c.state.globalAlpha === HOLD.alpha);
        expect(holds.map((c) => [c.path[0].args, c.state.fillStyle])).toEqual(scene.holds.map((h) => [[h.from, h.y - (HOLD.height / 2) * S, h.to - h.from, HOLD.height * S, (HOLD.height / 2) * S], INK]));
        const firstHead = calls.findIndex((c) => c.name === 'fill' && c.args[0] === 'evenodd');
        expect(calls.indexOf(holds[0])).toBeLessThan(firstHead);
        const ties = pathFills(calls).filter((c) => c.path.some((p) => p.op === 'quadraticCurveTo'));
        expect(scene.ties.map((tie) => tie.below)).toEqual([true, false]);
        expect(ties.map((c) => c.path)).toEqual(scene.ties.map((tie) => {
            const middle = (tie.from + tie.to) / 2, d = tie.below ? 1 : -1;
            return [
                { op: 'moveTo', args: [tie.from, tie.y] },
                { op: 'quadraticCurveTo', args: [middle, tie.y + d * tie.depth, tie.to, tie.y] },
                { op: 'quadraticCurveTo', args: [middle, tie.y + d * tie.depth * TIE.inner, tie.from, tie.y] },
                { op: 'closePath', args: [] },
            ];
        }));
        expect(ties.map((c) => c.state.fillStyle)).toEqual([INK, INK]);
        expect(calls.indexOf(ties[0])).toBeGreaterThan(lastIndex(calls, (c) => c.name === 'fill' && c.args[0] === 'evenodd'));
        expect(scene.rests.map((r) => [r.at, r.kind])).toEqual([[6, 'crotchet'], [13, 'crotchet'], [14, 'minim'], [16, 'bar'], [21, 'crotchet'], [22, 'minim']]);
        for (const kind of ['crotchet', 'minim', 'bar'] as const) {
            const rests = shapeFills(calls, REST_SHAPES[kind]);
            expect(rests.map((c) => [c.state.transform, c.state.fillStyle, c.args[1]]), kind).toEqual(scene.rests.filter((r) => r.kind === kind).map((r) => [shapeAt(r.x, r.y), INK, 'nonzero']));
        }
        expect([REST_SHAPES.crotchet, REST_SHAPES.minim, REST_SHAPES.bar]).toEqual([REST_PATH, MINIM_REST_PATH, BAR_REST_PATH]);
        const names = calls.filter((c) => c.name === 'fillText' && c.state.font === `700 ${STAVE_PAGE.name.size * S}px Andika, sans-serif`);
        expect(names.map((c) => [c.args, c.state.textAlign, c.state.fillStyle])).toEqual(scene.names.map((n) => [[n.text, n.x, n.y], 'center', INK]));
        // Centred under their notes on a page with no time signature too.
        const later = recorder();
        paintScene(later.ctx, staveScene(write(NEW_TUNE, layout4.perPage, 2, 1), 1));
        expect(later.calls.filter((c) => c.name === 'fillText').map((c) => [c.args[0], c.state.textAlign])).toEqual([['G', 'center']]);
        // The crotchet rest is drawn in the middle of the stave, inside its box: its outline stays within two spaces of the middle line.
        const pointsOf = (path: string) => [...path.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);
        const points = pointsOf(REST_PATH);
        expect(Math.max(...points.map((p) => Math.abs(p[1])))).toBeLessThan(1.9);
        expect(Math.max(...points.map((p) => Math.abs(p[0])))).toBeLessThan(layout4.boxWidth / S / 2);
        expect(Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1]))).toBeGreaterThan(2.8);
        // The minim rest sits on the middle line and the whole-bar rest hangs from the line above it: the same block, about
        // as wide as a note head, each edge on its line within the line's own thickness, so it is joined to it.
        const block = (path: string) => {
            const p = pointsOf(path), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
            return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
        };
        const minim = block(MINIM_REST_PATH), whole = block(BAR_REST_PATH), half = NOTE.line / 2;
        expect(minim.bottom, 'on the middle line').toBeGreaterThan(0);
        expect(minim.bottom).toBeLessThanOrEqual(half);
        expect(whole.top, 'from the line above it').toBeLessThan(-1);
        expect(whole.top).toBeGreaterThanOrEqual(-1 - half);
        for (const b of [minim, whole]) {
            expect(b.bottom - b.top, 'about half a space tall, as printed').toBeCloseTo(0.6, 9);
            expect(b.right - b.left).toBeCloseTo(1.28, 9);
            expect(-b.left).toBe(b.right);
            expect(b.right - b.left, 'about as wide as a note head').toBeLessThan(2 * NOTE.head.rx);
        }
        expect(whole.bottom, 'clear of the middle line').toBeLessThan(-half);
        // A minim rest stays in its box, in every time and key.
        for (const time of TIMES) for (const k of STAVE_KEYS) expect(minim.right, `${time}/4 in ${k.name}`).toBeLessThan(layoutOf(time, k).boxWidth / S / 2);
    });

    it('lights a box in the video: its yellow multiplied onto the page, then its frame, pale with Bell colours on', () => {
        const rect = { x: 10, y: 20, width: 30, height: 40 };
        for (const [colours, look] of [[false, LIT_LOOK.plain], [true, LIT_LOOK.colours]] as const) {
            const { ctx, calls } = recorder();
            paintLitBox(ctx, rect, colours, 2);
            const [fill] = painted(calls, 'fill');
            const [stroke] = painted(calls, 'stroke');
            expect(fill.path).toEqual([{ op: 'roundRect', args: [10, 20, 30, 40, STAVE_PAGE.box.radius * S * 2] }]);
            expect([fill.state.globalCompositeOperation, fill.state.fillStyle]).toEqual(['multiply', look.fill]);
            expect([stroke.state.globalCompositeOperation, stroke.state.strokeStyle, stroke.state.lineWidth]).toEqual(['source-over', look.stroke, look.width * S * 2]);
            expect(stroke.path).toEqual(fill.path);
            // It leaves the context as it found it.
            expect(calls.filter((c) => c.name === 'save')).toHaveLength(1);
            expect(calls.at(-1)!.name).toBe('restore');
        }
        expect(LIT_LOOK.colours.width).toBeGreaterThan(LIT_LOOK.plain.width);
    });
});

describe('a stave board page: the pictures the video is made from', () => {
    /** The extent of a shape given as points (or a path's numbers, its curves' control points included), in spaces about (0, 0). */
    const extent = (points: readonly (readonly [number, number])[]) => ({
        left: Math.min(...points.map((p) => p[0])), right: Math.max(...points.map((p) => p[0])),
        top: Math.min(...points.map((p) => p[1])), bottom: Math.max(...points.map((p) => p[1])),
    });
    const pointsOf = (path: string): [number, number][] => {
        const n = path.replace(/[A-Za-z]/g, ' ').trim().split(/[\s,]+/).map(Number);
        return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
    };
    const ball = CLEF_BALL;
    const CLEF = extent([...pointsOf(CLEF_PATH), [ball.x - ball.r, ball.y - ball.r], [ball.x + ball.r, ball.y + ball.r]]);
    const SHARP = extent(SHARP_PARTS.flat()), FLAT = extent(pointsOf(FLAT_PATH));
    const REST = { crotchet: extent(pointsOf(REST_PATH)), minim: extent(pointsOf(MINIM_REST_PATH)), bar: extent(pointsOf(BAR_REST_PATH)) };
    type Ink = { what: string; left: number; right: number; top: number; bottom: number };
    const around = (what: string, x: number, y: number, e: ReturnType<typeof extent>): Ink =>
        ({ what, left: x + e.left * S, right: x + e.right * S, top: y + e.top * S, bottom: y + e.bottom * S });

    it('cuts each line of a page into a band of its own, the bands meeting, all inside the page', () => {
        for (let line = 0; line < STAVE_PAGE.lines; line++) {
            const band = lineBandOf(line);
            expect(band.height).toBe(STAVE_PAGE.lineHeight);
            if (line > 0) expect(band.y, `line ${line} starts where the line above ends`).toBeCloseTo(lineBandOf(line - 1).y + STAVE_PAGE.lineHeight, 9);
            expect(band.x).toBeGreaterThanOrEqual(0);
            expect(band.x + band.width).toBeLessThanOrEqual(STAVE_PAGE.width);
        }
        expect(lineBandOf(0).y).toBeGreaterThanOrEqual(0);
        expect(lineBandOf(STAVE_PAGE.lines - 1).y + STAVE_PAGE.lineHeight).toBeLessThanOrEqual(STAVE_PAGE.height);
    });

    it('holds in each line\'s band all that is drawn for the line: clef, sharps or flats, time, boxes, notes, ties off its ends, rests and pitches', () => {
        // The lowest note and the highest, by turns, each held over a bar line, every line's end and the page's end, pitches shown.
        const list: [number | null, number][] = [[null, 1], [-2, 1]];
        for (let i = 0; i < 24; i++) list.push([i % 2 ? 5 : -2, 4]);
        for (const tonic of [KEY.D, KEY.Bb]) {
            const t = tune(list, { tonic, colours: true });
            const layout = layoutOf(4, keyOfTune(t));
            for (const page of [0, 1]) {
                const scene = staveScene(t, page, { next: page * 96 + 3, ghost: { index: page * 96 + 5, step: -2, beats: 4 } });
                const inks: { line: number; ink: Ink }[] = [];
                const lineAt = (y: number) => Math.floor((y - lineBandOf(0).y) / STAVE_PAGE.lineHeight);
                for (const st of scene.staves) {
                    inks.push({ line: st.line, ink: around('clef', st.clefX, st.top, CLEF) });
                    for (const sg of st.signs) inks.push({ line: st.line, ink: around(sg.sharp ? 'sharp' : 'flat', sg.x, sg.y, sg.sharp ? SHARP : FLAT) });
                    if (st.time) {
                        const size = TIME_DIGITS.size * S;
                        inks.push({ line: st.line, ink: { what: 'time', left: st.time.x - size / 2, right: st.time.x + size / 2, top: st.time.baselines[0] - 0.8 * size, bottom: st.time.baselines[1] + 0.05 * size } });
                    }
                    inks.push({ line: st.line, ink: { what: 'stave', left: st.left, right: st.right, top: st.top, bottom: st.top + 4 * S } });
                }
                for (const b of scene.boxes) inks.push({ line: boxOf(layout, b.index).line, ink: { what: `box ${b.index}`, left: b.rect.x, right: b.rect.x + b.rect.width, top: b.rect.y, bottom: b.rect.y + b.rect.height } });
                for (const h of scene.heads) {
                    const shape = h.kind === 'semibreve' ? NOTE.wide : NOTE.head;
                    const half = (h.kind === 'semibreve' ? NOTE.ledger.wide : NOTE.ledger.half) * S;
                    const ys = [h.y - shape.ry * S, h.y + shape.ry * S, ...(h.stem ? [h.stem.from, h.stem.to] : [])];
                    inks.push({ line: lineAt(h.y), ink: { what: `head at ${h.at}`, left: h.x - Math.max(shape.rx * S, half), right: h.x + Math.max(shape.rx * S, half) + (h.dot ? (shape.rx + NOTE.dot.gap + NOTE.dot.r) * S : 0), top: Math.min(...ys), bottom: Math.max(...ys) } });
                    expect(lineAt(h.y), `the head at ${h.at} is on its box's line`).toBe(boxOf(layout, h.at).line);
                }
                for (const h of scene.holds) inks.push({ line: lineAt(h.y), ink: { what: 'hold', left: h.from, right: h.to, top: h.y - HOLD.height * S / 2, bottom: h.y + HOLD.height * S / 2 } });
                for (const tie of scene.ties) inks.push({ line: lineAt(tie.y), ink: { what: 'tie', left: tie.from, right: tie.to, top: Math.min(tie.y, tie.y - tie.depth), bottom: Math.max(tie.y, tie.y + tie.depth) } });
                for (const r of scene.rests) inks.push({ line: lineAt(r.y), ink: around(`${r.kind} rest at ${r.at}`, r.x, r.y, REST[r.kind]) });
                const size = STAVE_PAGE.name.size * S;
                for (const n of scene.names) inks.push({ line: lineAt(n.y - size / 2), ink: { what: `the pitch ${n.text}`, left: n.x - 1.2 * size, right: n.x + 1.2 * size, top: n.y - 0.8 * size, bottom: n.y + 0.3 * size } });
                if (page === 0) {
                    expect(scene.ties.some((tie) => tie.to > STAVE_PAGE.right), 'a tie goes off a line\'s end').toBe(true);
                    expect(scene.names.length).toBeGreaterThan(20);
                } else expect(scene.ties.some((tie) => tie.from < layout.firstBox), 'a tie comes in from the page before').toBe(true);
                for (const { line, ink } of inks) {
                    const band = lineBandOf(line);
                    const where = `${ink.what} on line ${line} of page ${page}, key ${tonic}`;
                    expect(ink.left, where).toBeGreaterThanOrEqual(band.x);
                    expect(ink.right, where).toBeLessThanOrEqual(band.x + band.width);
                    expect(ink.top, where).toBeGreaterThanOrEqual(band.y);
                    expect(ink.bottom, where).toBeLessThanOrEqual(band.y + band.height);
                }
            }
        }
    });

    it('holds each rest in its line\'s band and inside the boxes it is silent for, a whole-bar rest and a minim rest on a page\'s first line and its last too', () => {
        const lineAt = (y: number) => Math.floor((y - lineBandOf(0).y) / STAVE_PAGE.lineHeight);
        for (const time of TIMES) {
            const layout = layoutOf(time, keyOfTune(NEW_TUNE));
            // A note in beat 2, and one in the last box of page 2: every bar between them is reached, and has no note.
            const t = write(write({ ...NEW_TUNE, time }, 1, 2, 1), 2 * layout.perPage - 1, 2, 1);
            const seen = new Set<string>();
            for (const page of [0, 1]) {
                for (const r of staveScene(t, page).rests) {
                    const line = lineAt(r.y), band = lineBandOf(line), ink = around('', r.x, r.y, REST[r.kind]);
                    const first = boxOf(layout, r.at), last = boxOf(layout, r.at + r.beats - 1).rect;
                    const where = `${r.kind} rest at ${r.at} in ${time}/4`;
                    expect([first.page, first.line], where).toEqual([page, line]);
                    expect(ink.left, where).toBeGreaterThanOrEqual(Math.max(band.x, first.rect.x));
                    expect(ink.right, where).toBeLessThanOrEqual(Math.min(band.x + band.width, last.x + last.width));
                    expect(ink.top, where).toBeGreaterThanOrEqual(band.y);
                    expect(ink.bottom, where).toBeLessThanOrEqual(band.y + band.height);
                    seen.add(`${r.kind} on line ${line} of page ${page}`);
                }
            }
            for (const page of [0, 1]) for (const line of [0, 5]) expect(seen.has(`bar on line ${line} of page ${page}`), `${time}/4`).toBe(true);
            if (time !== 2) expect(seen.has('minim on line 5 of page 1'), `${time}/4`).toBe(true);
        }
    });
});

describe('a note drawn by itself, for the button that chooses its length', () => {
    /** The ellipses a head's path is made of: each `M x y` then four arcs `A rx ry deg 0 1 x y`, closed with Z. */
    function ellipsesOf(path: string) {
        return path.split('Z').filter((p) => p.trim()).map((p) => {
            const [move, ...arcs] = p.split('A');
            const start = move.replace('M', '').trim().split(/\s+/).map(Number);
            const parts = arcs.map((a) => a.trim().split(/\s+/).map(Number));
            return { start, arcs: parts };
        });
    }
    /** Whether (x, y) is on the ellipse about (0, 0) of radii rx, ry turned by `tilt`. */
    const onEllipse = ([x, y]: number[], rx: number, ry: number, tilt: number) => {
        const c = Math.cos(tilt), s = Math.sin(tilt);
        const u = x * c + y * s, v = -x * s + y * c;
        return Math.abs((u / rx) ** 2 + (v / ry) ** 2 - 1) < 1e-3;
    };
    /** How much of its room is left on each side of the note: its head, its stem and its dot together. */
    const spare = (icon: NoteIcon) => {
        const [left, top, width, height] = icon.viewBox.split(' ').map(Number), look = icon.kind === 'semibreve' ? NOTE.wide : NOTE.head;
        const c = Math.cos(look.tilt), s = Math.sin(look.tilt), halfW = Math.hypot(look.rx * c, look.ry * s), halfH = Math.hypot(look.rx * s, look.ry * c);
        const parts = [[-halfW, -halfH, halfW, halfH]];
        if (icon.stem) parts.push([icon.stem.x, icon.stem.y, icon.stem.x + icon.stem.width, icon.stem.y + icon.stem.height]);
        if (icon.dot) parts.push([icon.dot.cx - icon.dot.r, icon.dot.cy - icon.dot.r, icon.dot.cx + icon.dot.r, icon.dot.cy + icon.dot.r]);
        return {
            left: Math.min(...parts.map((p) => p[0])) - left, right: left + width - Math.max(...parts.map((p) => p[2])),
            top: Math.min(...parts.map((p) => p[1])) - top, foot: top + height - Math.max(...parts.map((p) => p[3])),
        };
    };

    it('draws the note of each length as the stave does: a crotchet\'s head filled, a minim\'s and a dotted minim\'s hollow, a semibreve\'s wider and hollow', () => {
        const icons = [1, 2, 3, 4].map((beats) => noteIcon(beats));
        expect(icons.map((i) => i.kind)).toEqual(['crotchet', 'minim', 'dotted', 'semibreve']);
        const heads = icons.map((i) => ellipsesOf(i.head));
        expect(heads.map((h) => h.length), 'a hole in each hollow head').toEqual([1, 2, 2, 2]);
        for (const [n, head] of heads.entries()) {
            const look = n === 3 ? NOTE.wide : NOTE.head;
            const turn = n === 3 ? NOTE.hole.wideTurn : NOTE.hole.turn;
            const shapes = [[look.rx, look.ry, look.tilt], [look.rx * NOTE.hole.rx, look.ry * NOTE.hole.ry, look.tilt + turn]];
            for (const [e, ellipse] of head.entries()) {
                const [rx, ry, tilt] = shapes[e];
                expect(ellipse.arcs, 'four quarter arcs').toHaveLength(4);
                expect(onEllipse(ellipse.start, rx, ry, tilt), `note ${n + 1}, ellipse ${e}: its start`).toBe(true);
                for (const a of ellipse.arcs) {
                    expect(a[0]).toBeCloseTo(rx, 3);
                    expect(a[1]).toBeCloseTo(ry, 3);
                    expect(a[2]).toBeCloseTo((tilt * 180) / Math.PI, 3);
                    expect(a.slice(3, 5), 'the short way round, turning as the canvas turns').toEqual([0, 1]);
                    expect(onEllipse(a.slice(5), rx, ry, tilt), `note ${n + 1}, ellipse ${e}: each arc's end`).toBe(true);
                }
                expect(ellipse.arcs[3].slice(5).map((v) => Math.round(v * 1000))).toEqual(ellipse.start.map((v) => Math.round(v * 1000)));
            }
        }
    });

    it('stems each note but the semibreve up from the right of its head, and dots the dotted minim, as the stave does for a note in a space below the middle line', () => {
        // On the stave, in stave spaces from the middle of each head, each note in a bar of its own length's room, on A (a
        // space): a crotchet and a dotted minim | a minim and two rests | a semibreve.
        const scene = staveScene(tune([[3, 1], [3, 3], [3, 2], [null, 1], [null, 1], [3, 4]]), 0);
        const lengths = [1, 3, 2, 4];
        expect(scene.heads.map((h) => h.kind)).toEqual(['crotchet', 'dotted', 'minim', 'semibreve']);
        for (const [n, h] of scene.heads.entries()) {
            const icon = noteIcon(lengths[n]);
            if (!h.stem) {
                expect(icon.stem, 'no stem on a semibreve').toBeNull();
            } else {
                expect(icon.stem!.width).toBe(NOTE.stem.width);
                expect(icon.stem!.x + icon.stem!.width / 2).toBeCloseTo((h.stem.x - h.x) / S, 3);
                expect(icon.stem!.y).toBeCloseTo((h.stem.to - h.y) / S, 3);
                expect(icon.stem!.y + icon.stem!.height).toBeCloseTo((h.stem.from - h.y) / S, 3);
            }
            if (!h.dot) {
                expect(icon.dot).toBeNull();
            } else {
                expect(icon.dot).toEqual({ cx: expect.closeTo((h.dot.x - h.x) / S, 3), cy: 0, r: NOTE.dot.r });
                expect((h.dot.y - h.y) / S, 'in a space, the dot is level with the head').toBe(0);
            }
        }
        expect(scene.heads.map((h) => [h.stem !== null, h.dot !== null])).toEqual([[true, false], [true, true], [true, false], [false, false]]);
    });

    it('has each note in the middle of its room, all of it inside, and every room as large as the next', () => {
        for (const alone of [false, true]) for (const beats of [1, 2, 3, 4]) {
            const icon = noteIcon(beats, alone), at = `${icon.kind}${alone ? ' alone' : ''}`, { left, right, top, foot } = spare(icon);
            expect(icon.viewBox.split(' ').slice(2).map(Number), `${at}: its room`).toEqual([NOTE_ICON_ROOM.width, NOTE_ICON_ROOM.height]);
            expect(Math.min(left, right, top, foot), `${at}: inside it`).toBeGreaterThan(0.1);
            expect(left, `${at}: as much room on its left as on its right`).toBeCloseTo(right, 3);
            // Beside others a semibreve, which has no stem, stands where their heads do.
            if (alone || icon.stem) expect(top, `${at}: as much over it as under it`).toBeCloseTo(foot, 3);
        }
    });

    it('has the heads of notes side by side level, a semibreve\'s with those that have stems', () => {
        const tops = [1, 2, 3, 4].map((beats) => Number(noteIcon(beats).viewBox.split(' ')[1]));
        expect(tops, 'the middle of every head is at 0, and as far down its room').toEqual(tops.map(() => tops[0]));
        // Alone there is nothing for it to be level with.
        expect(Number(noteIcon(4, true).viewBox.split(' ')[1])).toBeCloseTo(-NOTE_ICON_ROOM.height / 2, 3);
    });
});
