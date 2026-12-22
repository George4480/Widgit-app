// A tune with no bars on the stave (FreeTune: src/notation/stave-board.ts and stave-page.ts). A board of cards is one:
// its notes are whole beats and nobody chose its metre, so the stave draws it with no time signature and no bar lines,
// each held note whole, cut and tied only where a line ends. Tested here without a browser: the lines' geometry, the
// lines cut to fit a room (the view of a board on the stave), the tune's rests and cuts, the page's scene, and a scene
// stopped at its tune's end. The reading of a board's music as such a tune is test/unit/board-stave.test.ts.
import { describe, expect, it } from 'vitest';
import {
    DRAWN_HIGHEST, DRAWN_LOWEST, FREE, FREE_VIEW, NEW_TUNE, STAVE_KEYS, STAVE_PAGE, barEndOf, barLinesOf, boxLeft, boxOf, cutOf, freeLayoutOf, freeLinesOf,
    freeRightOf, keyOfTune, layoutOf, lengthOf, noteAt, partsOf, pitchNameOf, restsOf, signsRoomOf, staveTop, stepY, write,
    type FreeTune, type StaveKey, type StaveLayout, type StaveTune, type TuneNote,
} from '../../src/notation/stave-board';
import { sceneUpTo, staveScene } from '../../src/notation/stave-page';

const P = STAVE_PAGE, S = P.space;
const key = (name: string): StaveKey => STAVE_KEYS.find((k) => k.name === name)!;
const C = key('C');
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** A tune with no bars from [step, beats] pairs (null for a rest), one after another. */
function free(pairs: readonly (readonly [number | null, number])[], over: Partial<FreeTune> = {}): FreeTune {
    const notes: TuneNote[] = [];
    let at = 0;
    for (const [step, beats] of pairs) { notes.push({ at, beats, step }); at += beats; }
    return { time: FREE, key: C, colours: false, names: true, notes, ...over };
}
/** Lines of `beats` boxes, `lines` to a page, ending at `right`. */
const lines = (beats: number, n = 1, k: StaveKey = C, right = 900): StaveLayout => freeLayoutOf(k, { beats, lines: n, right });
/** As wide as a view's line of `n` boxes is, band and all, in the page's pixels: worked out here, not read from the code under test. */
const widthOf = (k: StaveKey, n: number): number =>
    (P.clef + (k.signs.length ? P.signPad + P.sign * k.signs.length : 0) + P.lead) * S + n * FREE_VIEW.box * S + (n - 1) * P.gap * S + P.endPad * S + 2 * P.band.side * S;

describe('the time of a tune with no bars', () => {
    it('is a word, never a number, so that nothing can count in bars of it by mistake', () => {
        expect(FREE).toBe('free');
        expect(typeof FREE).toBe('string');
        // Arithmetic on it is not a number, where a made-up 4 would have been a wrong one.
        expect(Number.isNaN(7 % (FREE as unknown as number))).toBe(true);
    });

    it('cuts a held note where its line ends, as a tune in bars cuts it at each bar line', () => {
        expect(cutOf(FREE, 8)).toBe(8);
        expect(cutOf(FREE, 4)).toBe(4);
        expect(cutOf(FREE, 16)).toBe(16);
        expect(cutOf(4, 16)).toBe(4);
        expect(cutOf(3, 15)).toBe(3);
        expect(cutOf(2, 16)).toBe(2);
    });
});

describe('lines with no bars', () => {
    it('start their boxes after the clef and the key signature: no room is kept for a time signature', () => {
        expect(signsRoomOf(C)).toBe(0);
        expect(signsRoomOf(key('G'))).toBeCloseTo(P.signPad + P.sign, 9);
        expect(signsRoomOf(key('B♭'))).toBeCloseTo(P.signPad + 2 * P.sign, 9);
        for (const k of STAVE_KEYS) {
            const l = lines(8, 1, k);
            expect(l.time, k.name).toBe(FREE);
            expect(l.key, k.name).toBe(k);
            expect(close(l.firstBox, P.left + (P.clef + (k.signs.length ? P.signPad + P.sign * k.signs.length : 0) + P.lead) * S), k.name).toBe(true);
            // Nearer the clef than a line of bars, by a time signature's room less the lead.
            expect(close(layoutOf(4, k).firstBox - l.firstBox, (P.time - P.lead) * S), k.name).toBe(true);
            expect(P.lead, 'the lead is less than a time signature').toBeLessThan(P.time);
        }
    });

    it('space their boxes evenly, with no bar\'s gap among them, the last ending at the line\'s end less its pad; and have no bar lines', () => {
        for (const k of STAVE_KEYS) for (const beats of [4, 8, 16]) {
            const l = lines(beats, 1, k, 1000);
            for (let i = 0; i + 1 < beats; i++) expect(close(boxLeft(l, i + 1) - boxLeft(l, i), l.boxWidth + P.gap * S), `${k.name}, ${beats}: boxes ${i} and ${i + 1}`).toBe(true);
            expect(close(boxLeft(l, 0), l.firstBox)).toBe(true);
            expect(close(boxLeft(l, beats - 1) + l.boxWidth, 1000 - P.endPad * S), `${k.name}, ${beats}: the last box`).toBe(true);
            expect(l.lineEnd).toBe(1000);
            expect(barLinesOf(l)).toEqual([]);
        }
        // A line of bars does have a wider gap, and a line, at each bar line: what these lines leave out.
        const bars = layoutOf(4, C);
        expect(boxLeft(bars, 4) - boxLeft(bars, 3)).toBeGreaterThan(boxLeft(bars, 3) - boxLeft(bars, 2));
        expect(barLinesOf(bars).length).toBeGreaterThan(0);
    });

    it('hold the beats and the lines asked for, a beat after a line\'s last on the next line and after a page\'s last on the next page', () => {
        const l = lines(4, 2);
        expect([l.perLine, l.lines, l.perPage]).toEqual([4, 2, 8]);
        expect(boxOf(l, 0)).toMatchObject({ page: 0, line: 0, k: 0 });
        expect(boxOf(l, 3)).toMatchObject({ page: 0, line: 0, k: 3 });
        expect(boxOf(l, 4)).toMatchObject({ page: 0, line: 1, k: 0 });
        expect(boxOf(l, 7)).toMatchObject({ page: 0, line: 1, k: 3 });
        expect(boxOf(l, 8)).toMatchObject({ page: 1, line: 0, k: 0 });
        // A beat is over the same beat of the line above: the lines' boxes are in columns.
        expect(boxOf(l, 5).rect.x).toBe(boxOf(l, 1).rect.x);
        expect(boxOf(l, 5).rect.y - boxOf(l, 1).rect.y).toBe(P.lineHeight);
        const one = lines(8);
        expect([one.perLine, one.lines, one.perPage]).toEqual([8, 1, 8]);
    });

    it('end where freeRightOf says a line of so many boxes of a width ends', () => {
        for (const k of STAVE_KEYS) for (const beats of [1, 4, 8, 16]) for (const w of [20, 35.2, 48]) {
            const l = freeLayoutOf(k, { beats, lines: 1, right: freeRightOf(k, beats, w) });
            expect(close(l.boxWidth, w), `${k.name}: ${beats} boxes of ${w}`).toBe(true);
        }
    });
});

describe('lines cut to fit a room, for the view of a board on the stave', () => {
    it('are offered 16, 8 or 4 beats long, a box a little roomier than a board\'s own page gives, drawn at three quarters to one and a quarter of the page\'s size', () => {
        expect(FREE_VIEW.lines).toEqual([16, 8, 4]);
        expect(FREE_VIEW.box * S).toBeGreaterThan(layoutOf(4, C).boxWidth);
        expect([FREE_VIEW.least, FREE_VIEW.most]).toEqual([0.75, 1.25]);
    });

    it('are as few as the room allows at a size that can be read; of the lengths that make so few, the shortest, which is drawn the largest', () => {
        const cut = (beats: number, room: number, k: StaveKey = C) => { const f = freeLinesOf(k, beats, room); return [f.layout.perLine, f.layout.lines]; };
        const wide = widthOf(C, 16) * 1.3;
        expect(cut(16, wide), '16 beats: one line of 16').toEqual([16, 1]);
        expect(cut(9, wide), '9 beats: one line, so 16').toEqual([16, 1]);
        expect(cut(8, wide), '8 beats: one line of 8, not half a line of 16').toEqual([8, 1]);
        expect(cut(5, wide)).toEqual([8, 1]);
        expect(cut(4, wide), '4 beats: one line of 4').toEqual([4, 1]);
        expect(cut(1, wide)).toEqual([4, 1]);
        expect(cut(20, wide), '20 beats: two lines of 16, not three of 8').toEqual([16, 2]);
        expect(cut(40, wide)).toEqual([16, 3]);
        // A room a line of 16 cannot be read in, but a line of 8 can.
        const middling = widthOf(C, 16) * (FREE_VIEW.least - 0.01);
        expect(middling / widthOf(C, 8)).toBeGreaterThan(FREE_VIEW.least);
        expect(cut(16, middling), '16 beats: two lines of 8').toEqual([8, 2]);
        expect(cut(4, middling)).toEqual([4, 1]);
        expect(cut(9, middling), '9 beats: two lines of 8, not three of 4').toEqual([8, 2]);
        // A room only a line of 4 can be read in.
        const narrow = widthOf(C, 8) * (FREE_VIEW.least - 0.01);
        expect(narrow / widthOf(C, 4)).toBeGreaterThan(FREE_VIEW.least);
        expect(cut(16, narrow), '16 beats: four lines of 4').toEqual([4, 4]);
        expect(cut(9, narrow)).toEqual([4, 3]);
    });

    it('takes the key\'s signature into the room a line needs: a line that just fits in C does not fit in B flat', () => {
        const room = widthOf(C, 16) * FREE_VIEW.least;
        expect(freeLinesOf(C, 16, room).layout.perLine).toBe(16);
        expect(freeLinesOf(key('B♭'), 16, room).layout.perLine).toBe(8);
    });

    it('holds the whole tune with no line empty, in a frame as wide as the room or narrower, never larger than FREE_VIEW.most nor, where any line can be read, smaller than FREE_VIEW.least', () => {
        for (const k of STAVE_KEYS) for (let room = 200; room <= 2400; room += 37) for (const beats of [1, 2, 3, 4, 5, 8, 9, 12, 16, 17, 24, 32, 33, 64]) {
            const f = freeLinesOf(k, beats, room);
            const what = `${k.name}, ${beats} beats in ${room}`;
            expect(f.layout.lines, what).toBe(Math.ceil(beats / f.layout.perLine));
            expect(f.layout.perPage, what).toBeGreaterThanOrEqual(beats);
            expect(FREE_VIEW.lines, what).toContain(f.layout.perLine);
            expect(f.scale, what).toBeLessThanOrEqual(FREE_VIEW.most);
            expect(f.scale * f.frame.width, what).toBeLessThanOrEqual(room + 1e-9);
            if (room / widthOf(k, 4) >= FREE_VIEW.least) expect(f.scale, what).toBeGreaterThanOrEqual(FREE_VIEW.least);
            // Its boxes are the view's own width, whatever the room: the room changes the scale, not the drawing.
            expect(close(f.layout.boxWidth, FREE_VIEW.box * S), what).toBe(true);
        }
    });

    it('has the shortest line, smaller than can be read well, in a room too narrow for it: the stave is still drawn whole', () => {
        const room = widthOf(C, 4) * 0.5;
        const f = freeLinesOf(C, 10, room);
        expect([f.layout.perLine, f.layout.lines]).toEqual([4, 3]);
        expect(f.scale).toBeCloseTo(0.5, 9);
        expect(f.scale).toBeLessThan(FREE_VIEW.least);
    });

    it('frames the lines drawn: from the band beside the first line\'s clef to under the last line\'s pitches', () => {
        for (const k of STAVE_KEYS) for (const [beats, room] of [[8, 2000], [16, 2000], [16, 900], [30, 500]] as const) {
            const f = freeLinesOf(k, beats, room);
            expect(f.frame.x).toBeCloseTo(P.left - P.band.side * S, 9);
            expect(f.frame.y).toBeCloseTo(staveTop(0) - P.band.above * S, 9);
            expect(f.frame.width).toBeCloseTo(widthOf(k, f.layout.perLine), 9);
            expect(f.frame.height).toBeCloseTo((f.layout.lines - 1) * P.lineHeight + (P.band.above + P.band.below) * S, 9);
            // Every box of every line, and the pitch written under it, is inside the frame.
            for (let i = 0; i < f.layout.perPage; i++) {
                const r = boxOf(f.layout, i).rect;
                expect(r.x).toBeGreaterThanOrEqual(f.frame.x);
                expect(r.x + r.width).toBeLessThanOrEqual(f.frame.x + f.frame.width);
                expect(r.y).toBeGreaterThanOrEqual(f.frame.y);
                expect(r.y + r.height).toBeLessThanOrEqual(f.frame.y + f.frame.height);
            }
        }
    });
});

describe('a tune with no bars', () => {
    it('is in the key it is given, and ends where its writing does: there is no bar to fill', () => {
        const t = free([[0, 1], [1, 2], [null, 1], [2, 3]], { key: key('F') });
        expect(keyOfTune(t)).toBe(key('F'));
        expect(lengthOf(t)).toBe(7);
        // A tune of seven beats in 4/4 would end its second bar on beat 8.
        expect(barEndOf(t)).toBe(7);
        expect(barEndOf(free([]))).toBe(0);
        expect(noteAt(t, 2)).toMatchObject({ at: 1, beats: 2, step: 1 });
        expect(noteAt(t, 7)).toBeUndefined();
    });

    it('writes each silent beat before its end as a crotchet rest, a rest written or a beat left empty alike, and none after its end', () => {
        // A rest of two beats written; then a note; then two beats nothing was written on; then a note.
        const t: FreeTune = { time: FREE, key: C, colours: false, names: true, notes: [{ at: 0, beats: 2, step: null }, { at: 2, beats: 1, step: 0 }, { at: 5, beats: 2, step: 1 }] };
        expect(restsOf(t)).toEqual([
            { at: 0, beats: 1, kind: 'crotchet' }, { at: 1, beats: 1, kind: 'crotchet' }, { at: 3, beats: 1, kind: 'crotchet' }, { at: 4, beats: 1, kind: 'crotchet' },
        ]);
        // The same notes in 4/4 are grouped by the bar's strong beats, and the last bar is filled: neither happens here.
        const barred: StaveTune = [[2, 0, 1], [5, 1, 2]].reduce((tune, [at, step, beats]) => write(tune, at, step, beats), { ...NEW_TUNE });
        expect(restsOf(barred).some((r) => r.kind !== 'crotchet' || r.at >= 7)).toBe(true);
        expect(restsOf(free([[0, 4]]))).toEqual([]);
        expect(restsOf(free([]))).toEqual([]);
    });

    it('is cut only where a line ends: a note held over where a bar line would be is one note', () => {
        const eight = cutOf(FREE, 8), four = cutOf(FREE, 4);
        expect(partsOf({ at: 3, beats: 4 }, eight), 'beats 4 to 7 of a line of 8').toEqual([{ at: 3, beats: 4 }]);
        expect(partsOf({ at: 3, beats: 2 }, eight)).toEqual([{ at: 3, beats: 2 }]);
        // The same note in 4/4 is cut at the bar line.
        expect(partsOf({ at: 3, beats: 4 }, cutOf(4, 8))).toEqual([{ at: 3, beats: 1 }, { at: 4, beats: 3 }]);
        expect(partsOf({ at: 6, beats: 4 }, eight), 'held over the end of a line of 8').toEqual([{ at: 6, beats: 2 }, { at: 8, beats: 2 }]);
        expect(partsOf({ at: 3, beats: 2 }, four), 'held over the end of a line of 4').toEqual([{ at: 3, beats: 1 }, { at: 4, beats: 1 }]);
        expect(partsOf({ at: 7, beats: 4 }, four)).toEqual([{ at: 7, beats: 1 }, { at: 8, beats: 3 }]);
        expect(partsOf({ at: 2, beats: 8 }, four), 'over two line ends').toEqual([{ at: 2, beats: 2 }, { at: 4, beats: 4 }, { at: 8, beats: 2 }]);
    });
});

describe('the page of a tune with no bars', () => {
    const TUNE = free([[-2, 1], [0, 2], [null, 1], [2, 4], [5, 3], [1, 1]]);

    it('is drawn only in lines the caller gives: nothing but the room says how long such a line is', () => {
        const bare = staveScene as unknown as (tune: FreeTune, page: number) => unknown;
        expect(() => bare(TUNE, 0)).toThrow('A tune with no bars is drawn in lines the caller gives.');
        expect(() => staveScene(TUNE, 0, {}, lines(8))).not.toThrow();
    });

    it('has no time signature and no bar lines on any line or page, in any key, and no bar line closes a line; each line has its clef and the key\'s signature', () => {
        for (const k of STAVE_KEYS) for (const [beats, n] of [[8, 1], [4, 2], [16, 1], [4, 3]] as const) {
            const layout = lines(beats, n, k);
            for (const page of [0, 1]) {
                const scene = staveScene({ ...TUNE, key: k }, page, {}, layout);
                expect(scene.staves.map((s) => s.line), `${k.name}: ${n} lines`).toEqual(Array.from({ length: n }, (_, i) => i));
                for (const st of scene.staves) {
                    expect(st.time, `${k.name}, page ${page}, line ${st.line}: no time signature`).toBeNull();
                    expect(st.bars, `${k.name}, page ${page}, line ${st.line}: no bar lines`).toEqual([]);
                    // A line ends because a line has to: no bar line closes it, the page's last line included.
                    expect(st.closed, `${k.name}, page ${page}, line ${st.line}: left open at its end`).toBe(false);
                    expect(st.signs.length, `${k.name}: its key signature`).toBe(k.signs.length);
                    expect(st.right).toBe(layout.lineEnd);
                }
                expect(scene.boxes.map((b) => b.index)).toEqual(Array.from({ length: beats * n }, (_, i) => page * beats * n + i));
            }
        }
        // A tune in bars has all three on its first line: what is left out here.
        const barred = staveScene(write({ ...NEW_TUNE }, 0, 0, 1), 0);
        expect(barred.staves[0].time).not.toBeNull();
        expect(barred.staves[0].bars.length).toBeGreaterThan(0);
        expect(barred.staves.map((st) => st.closed), 'every line of a tune in bars ends at a bar line').toEqual(barred.staves.map(() => true));
    });

    it('writes each held note whole within a line, as the one note it is: a minim, a dotted minim, a semibreve, with no tie', () => {
        const scene = staveScene(TUNE, 0, {}, lines(16));
        expect(scene.heads.map((h) => [h.at, h.step, h.kind])).toEqual([
            [0, -2, 'crotchet'], [1, 0, 'minim'], [4, 2, 'semibreve'], [8, 5, 'dotted'], [11, 1, 'crotchet'],
        ]);
        expect(scene.ties).toEqual([]);
        expect(scene.rests.map((r) => [r.at, r.beats, r.kind])).toEqual([[3, 1, 'crotchet']]);
        // The semibreve is held over beats 5 to 8 of the line: in 4/4 a bar line would have cut it there.
        expect(scene.holds.find((h) => h.at === 4)).toMatchObject({ at: 4, beats: 4 });
    });

    it('cuts a note held over a line\'s end and ties it, there and nowhere else', () => {
        // In lines of 8: the semibreve fills beats 5 to 8 and the dotted minim starts the next line, so nothing is cut.
        expect(staveScene(TUNE, 0, {}, lines(8, 2)).ties).toEqual([]);
        // In lines of 6: the semibreve is held over the first line's end, two beats each side.
        const six = staveScene(TUNE, 0, {}, lines(6, 2));
        expect(six.heads.map((h) => [h.at, h.step, h.kind])).toEqual([
            [0, -2, 'crotchet'], [1, 0, 'minim'], [4, 2, 'minim'], [6, 2, 'minim'], [8, 5, 'dotted'], [11, 1, 'crotchet'],
        ]);
        expect(six.ties.length).toBeGreaterThan(0);
        for (const t of six.ties) expect(t.joins).toEqual([4, 6]);
    });

    it('writes each note\'s pitch under it where names are on, and colours its head by its scale point only where colours are on', () => {
        const k = key('B♭');
        const t = free([[-3, 1], [-2, 1], [4, 2]], { key: k });
        const named = staveScene(t, 0, {}, lines(8, 1, k));
        expect(named.names.map((n) => [n.at, n.text])).toEqual([[0, 'B♭'], [1, 'C'], [2, 'B♭']]);
        expect(named.names.map((n) => n.text)).toEqual([-3, -2, 4].map((step) => pitchNameOf(step, k)));
        expect(named.heads.every((h) => h.colour === null)).toBe(true);
        expect(staveScene({ ...t, names: false }, 0, {}, lines(8, 1, k)).names).toEqual([]);
        const coloured = staveScene({ ...t, colours: true }, 0, {}, lines(8, 1, k)).heads;
        expect(coloured.every((h) => typeof h.colour === 'string')).toBe(true);
        // Do is do in both octaves, and re is another colour.
        expect(coloured[0].colour).toBe(coloured[2].colour);
        expect(coloured[1].colour).not.toBe(coloured[0].colour);
    });

    it('draws from the B under middle C to the F on the top line: one ledger line at the bottom, middle C\'s, and none above', () => {
        expect([DRAWN_LOWEST, DRAWN_HIGHEST]).toEqual([-3, 8]);
        const layout = lines(16);
        const steps = Array.from({ length: DRAWN_HIGHEST - DRAWN_LOWEST + 1 }, (_, i) => DRAWN_LOWEST + i);
        const scene = staveScene(free(steps.map((s) => [s, 1] as const)), 0, {}, layout);
        const top = staveTop(0);
        expect(scene.heads.map((h) => h.step)).toEqual(steps);
        for (const h of scene.heads) {
            expect(h.y, `step ${h.step}`).toBeCloseTo(stepY(top, h.step), 9);
            // Middle C's line, for middle C on it and the B hanging under it; every other note is on the stave or just under it.
            expect(h.ledgers, `step ${h.step}`).toEqual(h.step <= -2 ? [stepY(top, -2)] : []);
            const box = boxOf(layout, h.at).rect;
            expect(h.y).toBeGreaterThan(box.y);
            expect(h.y).toBeLessThan(box.y + box.height);
        }
        // The top line is step 8 and the bottom line step 0: nothing drawn is above the one or more than a ledger line below the other.
        expect(stepY(top, DRAWN_HIGHEST)).toBe(top);
        expect(stepY(top, 0)).toBe(top + 4 * S);
    });
});

describe('a scene up to the end of its tune', () => {
    it('leaves out the lines after the end, stops the line the tune ends on just past its last box, and keeps every box before the end', () => {
        const layout = lines(4, 2);
        const scene = staveScene(free([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]), 0, {}, layout);
        const six = sceneUpTo(scene, 6);
        expect(six.staves.length).toBe(2);
        expect(six.staves[0]).toBe(scene.staves[0]);
        expect(six.staves[1].right).toBeCloseTo(boxLeft(layout, 1) + layout.boxWidth + P.endPad * S, 9);
        expect(six.staves[1].right).toBeLessThan(scene.staves[1].right);
        expect(six.staves[1].bars).toEqual([]);
        // The end of a tune with no bars is no bar line either: the stave stops, and is left open.
        expect(six.staves.map((st) => st.closed)).toEqual([false, false]);
        expect(six.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5]);
        expect(six.heads).toBe(scene.heads);

        const four = sceneUpTo(scene, 4);
        expect(four.staves).toEqual([scene.staves[0]]);
        expect(four.boxes.map((b) => b.index)).toEqual([0, 1, 2, 3]);

        const three = sceneUpTo(scene, 3);
        expect(three.staves.length).toBe(1);
        expect(three.staves[0].right).toBeCloseTo(boxLeft(layout, 2) + layout.boxWidth + P.endPad * S, 9);
        expect(three.staves[0].closed).toBe(false);

        expect(sceneUpTo(scene, 8)).toMatchObject({ staves: scene.staves });
        expect(sceneUpTo(scene, 0).staves).toEqual([]);
    });

    it('counts from the tune\'s first beat on a later page: the page a tune ends on stops at its end', () => {
        const layout = lines(4, 2);
        const tune = free(Array.from({ length: 11 }, (_, i) => [i % 5, 1] as const));
        const second = sceneUpTo(staveScene(tune, 1, {}, layout), 11);
        expect(second.staves.length).toBe(1);
        expect(second.staves[0].right).toBeCloseTo(boxLeft(layout, 2) + layout.boxWidth + P.endPad * S, 9);
        expect(second.boxes.map((b) => b.index)).toEqual([8, 9, 10]);
    });

    it('keeps the bar lines between the bars it keeps, and the one that closes the line, in a tune that has bars', () => {
        const tune = [0, 1, 2, 3, 4, 5].reduce((t, at) => write(t, at, 0, 1), { ...NEW_TUNE } as StaveTune);
        const scene = staveScene(tune, 0);
        expect(scene.staves[0].bars.length).toBe(3);
        const cut = sceneUpTo(scene, 8);
        expect(cut.staves.length).toBe(1);
        expect(cut.staves[0].bars).toEqual([scene.staves[0].bars[0]]);
        // Stopped after its second bar, the line ends at that bar's own line: closed, as a whole line is.
        expect([scene.staves[0].closed, cut.staves[0].closed, sceneUpTo(scene, 4).staves[0].closed]).toEqual([true, true, true]);
        expect(sceneUpTo(scene, 4).staves[0].bars).toEqual([]);
        expect(sceneUpTo(scene, 12).staves[0].bars).toEqual(scene.staves[0].bars.slice(0, 2));
    });
});
