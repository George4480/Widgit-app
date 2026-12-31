// How the stave writes a beat of several notes (src/notation/stave-broken.ts): all of it inside the beat's one box, which
// is as wide as every other; its notes beamed together, each as far along as it falls; what is silent written on the
// halves of the beat; a note held over from one beat into the next tied; and a flat, a natural or a sharp before the
// notes that need one.
import { describe, expect, it } from 'vitest';
import { layoutOf, alterationOf, staveKeyOf, boxOf, staveTop, stepY, tuneOf, STAVE_PAGE, type BarLayout, type StaveTune, type TuneNote } from '../../src/notation/stave-board';
import { BROKEN, beatsOfBroken, brokenRhythmOf, signsOf, topOfFirst, withBrokenBeats, writtenPitch } from '../../src/notation/stave-broken';
import { FLAT_PATH, NATURAL_PARTS, NOTE, SHARP_PARTS, SHORT_REST_REACH, SIGN_REACH, TIE, paintScene, staveScene, type Scene } from '../../src/notation/stave-page';
import { LINE, together } from '../../src/notation/rhythm-line';
import { songMelody } from '../../src/teach/arrangement-song';
import { recorder } from './recording-context';
import { brokenTune, type Written } from './broken-tunes';

const S = STAVE_PAGE.space, TOP = staveTop(0);
const staveOf = (beats: readonly Written[], tonic = 60, look: { colours?: boolean; names?: boolean } = { names: false }): StaveTune => tuneOf(brokenTune(beats, { tonic }), look)!;
/** Lines of `bars` bars of four whose boxes are `box` wide, in the page's pixels. */
function layoutWith(box: number, bars = 2, tonic = 60, lines = 1): BarLayout {
    const key = staveKeyOf(tonic)!, beats = 4 * bars, P = STAVE_PAGE;
    const { firstBox } = layoutOf(4, key, { bars, lines, right: 5000 });
    return layoutOf(4, key, { bars, lines, right: firstBox + P.endPad * S + box * beats + (beats - bars) * P.gap * S + (bars - 1) * P.barGap * S });
}
const drawn = (tune: StaveTune, box = 112, page = 0, bars = 2, lines = 1): Scene => {
    const layout = layoutWith(box, bars, tune.tonic, lines);
    return withBrokenBeats(staveScene(tune, page, {}, layout), tune);
};
/** The narrowest box the page has, the widest a beat is spread over, and one wider than that. */
const BOXES = [58, 74, 112, 190];
const MELODY = tuneOf(songMelody(), { names: false })!;

describe('what is written in each beat', () => {
    const pieces = (written: string) => beatsOfBroken(staveOf([written]).notes[0]).map(({ at, pieces: p }) => `${at}| ${p.map((x) => `${x.held ? '~' : ''}${x.note ? 'n' : 'r'}${x.at}+${x.lasts}${x.goesOn ? '~' : ''}`).join(' ')}`);

    it('each note where it falls, and one held over from a beat in both', () => {
        expect(pieces('5:1 5:1 5:1 5:1')).toEqual(['0| n0+1 n1+1 n2+1 n3+1']);
        expect(pieces('5:1 5:2 5:2 5:1 3:2')).toEqual(['0| n0+1 n1+2 n3+1~', '1| ~n0+1 n1+1 n2+2']);
        expect(pieces('5:3 5:1')).toEqual(['0| n0+3 n3+1']);
        // Held right through a beat, and out of it.
        expect(pieces('-:2 5:8 3:2')).toEqual(['0| r0+2 n2+2~', '1| ~n0+4~', '2| ~n0+2 n2+2']);
    });

    it('a silence is cut at the middle of the beat, and a whole beat of it is one', () => {
        expect(pieces('5:2 -:2')).toEqual(['0| n0+2 r2+2']);
        expect(pieces('5:1 -:1 3:2')).toEqual(['0| n0+1 r1+1 n2+2']);
        expect(pieces('5:1 -:3')).toEqual(['0| n0+1 r1+1 r2+2']);
        expect(pieces('-:3 5:1')).toEqual(['0| r0+2 r2+1 n3+1']);
        expect(pieces('-:1 5:1 -:2')).toEqual(['0| r0+1 n1+1 r2+2']);
        expect(pieces('5:1 -:2 5:1')).toEqual(['0| n0+1 r1+1 r2+1 n3+1']);
        expect(pieces('5:2 -:6 3:4')).toEqual(['0| n0+2 r2+2', '1| r0+4', '2| n0+4']);
    });

    it('for the lines beside it, how short its shortest is and how far into each beat its last falls', () => {
        const alike = together([brokenRhythmOf(staveOf(['5:1 5:1 5:1 5:1', '5:2 5:2', '1:2 -:2', '5:4']))!]);
        expect([alike.densest, [...alike.reach]]).toEqual([4, [[0, 0.75], [1, 0.5], [2, 0.5], [3, 0]]]);
        expect(brokenRhythmOf(staveOf([{ degree: 5, beats: 4 }]))).toBeNull();
    });
});

describe('all of a beat is inside its box', () => {
    /** Everything drawn for beat `b`: how far each thing reaches, left to right and top to foot. */
    function thingsIn(scene: Scene, b: number) {
        const { beams, flags, rests, signs } = scene.broken!, out: { what: string; left: number; right: number; top: number; foot: number }[] = [];
        for (const h of scene.heads.filter((x) => x.at === b)) {
            const u = S * h.size!, stemTop = h.stem ? Math.min(h.stem.from, h.stem.to) : h.y, stemFoot = h.stem ? Math.max(h.stem.from, h.stem.to) : h.y;
            out.push({ what: 'head', left: h.x - NOTE.head.rx * u, right: Math.max(h.x + NOTE.head.rx * u, h.dot ? h.dot.x + NOTE.dot.r * u : 0), top: Math.min(h.y - NOTE.head.ry * u, stemTop), foot: Math.max(h.y + NOTE.head.ry * u, stemFoot) });
        }
        for (const x of beams.filter((x_) => x_.at === b)) out.push({ what: 'beam', left: x.from, right: x.to, top: x.y, foot: x.y + x.thick });
        for (const f of flags.filter((x) => x.at === b)) out.push({ what: 'flag', left: f.x, right: f.x + 0.96 * S * f.size, top: Math.min(f.y, f.y + (f.up ? 3 : -3) * S * f.size), foot: Math.max(f.y, f.y + (f.up ? 3 : -3) * S * f.size) });
        for (const r of rests.filter((x) => x.at === b)) { const u = S * r.size, w = BROKEN.rest[r.quarters], h = SHORT_REST_REACH[r.quarters]; out.push({ what: 'rest', left: r.x - w * u, right: r.x + w * u, top: r.y - h.up * u, foot: r.y + h.down * u }); }
        for (const g of signs.filter((x) => x.at === b)) { const u = S * g.size, right = [SIGN_REACH.flat, SIGN_REACH.natural, SIGN_REACH.sharp][g.alteration + 1], left = [0.36, SIGN_REACH.natural, SIGN_REACH.sharp][g.alteration + 1]; out.push({ what: 'sign', left: g.x - left * u, right: g.x + right * u, top: g.y, foot: g.y }); }
        return out;
    }
    const TUNES: readonly (readonly [string, StaveTune])[] = [
        ['the melody of the song', MELODY],
        ['every note flat, natural and sharp in turn', staveOf(['b3:1 3:1 #4:1 4:1', 'b7:1 7:1 b7:1 7:1', '#1:2 1:2', 'b5:1 5:3'])],
        ['notes with silences on every quarter', staveOf(['5:1 -:3', '-:1 5:1 -:2', '-:2 5:1 -:1', '-:3 5:1', '5:1 -:1 5:1 -:1', '-:1 5:1 -:1 5:1', '5:1 -:2 5:1', '-:1 5:2 -:1'])],
        ['the highest and the lowest notes', staveOf(["1':1 1':1 1':1 1':1", '1:1 1:1 1:1 1:1', "1:1 1':1 1:1 1':1", "1':1 -:1 1':2", 'b7:3 1:1', '1:1 7:3', "1':2 -:2", '-:2 1:2'])],
        ['notes as far under the middle line as over it', staveOf(["1':1 6:1 1':1 6:1", "6:1 1':1 -:1 1':1", "1':2 6:2", 'b7:4'])],
    ];
    for (const [name, tune] of TUNES) for (const box of BOXES) {
        it(`${name}, in boxes ${box} wide`, () => {
            const scene = drawn(tune, box);
            expect(scene.heads.length).toBeGreaterThan(4);
            for (const { index, rect } of scene.boxes) {
                const things = thingsIn(scene, index), near = 1e-6;
                for (const t of things) {
                    expect(t.left, `${t.what} in beat ${index}, at the left`).toBeGreaterThanOrEqual(rect.x - near);
                    expect(t.right, `${t.what} in beat ${index}, at the right`).toBeLessThanOrEqual(rect.x + rect.width + near);
                    expect(t.top, `${t.what} in beat ${index}, at the top`).toBeGreaterThanOrEqual(rect.y - near);
                    expect(t.foot, `${t.what} in beat ${index}, at the foot`).toBeLessThanOrEqual(rect.y + rect.height + near);
                }
                // Side by side, a head with what stands before it, and a rest: none is on another.
                const row = things.filter((t) => t.what === 'head' || t.what === 'rest' || t.what === 'sign').sort((a, b) => a.left - b.left);
                for (let i = 1; i < row.length; i++) expect(row[i].left, `${row[i - 1].what} and ${row[i].what} in beat ${index}`).toBeGreaterThanOrEqual(row[i - 1].right - near);
                // A beam keeps clear of the box's own edge, and not only inside it.
                for (const m of things.filter((t) => t.what === 'beam')) { expect(m.top).toBeGreaterThanOrEqual(rect.y + BROKEN.inside * S - near); expect(m.foot).toBeLessThanOrEqual(rect.y + rect.height - BROKEN.inside * S + near); }
                // A rest is clear of the beams over it, or under it.
                for (const r of things.filter((t) => t.what === 'rest')) for (const m of things.filter((t) => t.what === 'beam' && t.left < r.right && t.right > r.left)) expect(m.foot <= r.top + near || m.top >= r.foot - near, `a rest and a beam in beat ${index}`).toBe(true);
            }
        });
    }

    it('every head of the tune is one size: the stave\'s own where there is room, and as large as goes where there is not', () => {
        const sizes = (tune: StaveTune, box: number) => new Set(drawn(tune, box).heads.map((h) => Math.round(h.size! * 1e6)));
        for (const box of BOXES) expect(sizes(MELODY, box).size, String(box)).toBe(1);
        expect([...sizes(staveOf(['5:2 5:2', '1:2 -:2']), 112)]).toEqual([1e6]);
        // As a line of semiquavers is in the same boxes; a flat in the fullest beat takes room from every head.
        const [plain] = sizes(staveOf(['5:1 5:1 5:1 5:1']), 74), [flat] = sizes(staveOf(['b7:1 b7:1 6:1 6:1']), 74);
        expect(plain / 1e6).toBeCloseTo((74 / 4) * LINE.head / (2 * NOTE.head.rx * S), 6);
        expect(flat).toBeLessThan(plain);
        expect(flat).toBeGreaterThan(0.8 * plain);
    });

    it('a note stands where it falls in the beat, and beside a line that divides the beat too, over what sounds with it', () => {
        const x = (tune: StaveTune, box = 112) => drawn(tune, box).heads.map((h) => h.x);
        const four = x(staveOf(['5:1 5:1 5:1 5:1'])), box = boxOf(layoutWith(112), 0).rect;
        expect(four.map((v) => (v - box.x) / box.width)).toEqual([0.125, 0.375, 0.625, 0.875].map((v) => expect.closeTo(v, 9)));
        const two = x(staveOf(['5:2 5:2']));
        expect((two[1] - two[0]) / box.width).toBeCloseTo(0.5, 9);
        expect((two[0] + two[1]) / 2).toBeCloseTo(box.x + box.width / 2, 9);
        // Beside a line of four sounds, two quavers stand over its first and its third.
        const tune = staveOf(['5:2 5:2']), layout = layoutWith(112);
        const beside = withBrokenBeats(staveScene(tune, 0, {}, layout), tune, together([brokenRhythmOf(tune)!, brokenRhythmOf(staveOf(['1:1 1:1 1:1 1:1']))!]));
        expect(beside.heads.map((h) => h.x)).toEqual([four[0], four[2]].map((v) => expect.closeTo(v, 9)));
    });
});

describe('beams, flags and stems', () => {
    /** The beams of beat 0 as the heads they join, by number: each row from the one furthest from the heads. "0-" and "-2" are short ones of one head, out to the right and to the left. */
    function beamsOf(written: string): string[][] {
        const scene = drawn(staveOf([written])), stems = scene.heads.filter((h) => h.at === 0).map((h) => h.stem!.x);
        const rows = [...new Set(scene.broken!.beams.filter((b) => b.at === 0).map((b) => b.y))];
        const near = (x: number) => stems.findIndex((s) => Math.abs(s - x) < 0.2 * S);
        return rows.map((y) => scene.broken!.beams.filter((b) => b.at === 0 && b.y === y).map((b) => { const from = near(b.from), to = near(b.to); return from >= 0 && to >= 0 ? `${from}-${to}` : from >= 0 ? `${from}-` : `-${to}`; }));
    }
    it('a beat\'s notes are one group: a second beam along its semiquavers, or a short one towards the group', () => {
        expect(beamsOf('5:1 5:1 5:1 5:1')).toEqual([['0-3'], ['0-1', '1-2', '2-3']]);
        expect(beamsOf('5:2 5:2')).toEqual([['0-1']]);
        expect(beamsOf('5:1 5:2 5:1')).toEqual([['0-2'], ['0-', '-2']]);
        expect(beamsOf('5:1 5:1 5:2')).toEqual([['0-2'], ['0-1']]);
        expect(beamsOf('5:2 5:1 5:1')).toEqual([['0-2'], ['1-2']]);
        expect(beamsOf('5:3 5:1')).toEqual([['0-1'], ['-1']]);
        expect(beamsOf('5:1 5:3')).toEqual([['0-1'], ['0-']]);
        // Over a silence between them the beam goes on, and the second one does not.
        expect(beamsOf('5:1 -:1 1:2')).toEqual([['0-1'], ['0-']]);
        expect(beamsOf('5:1 -:1 5:1 -:1')).toEqual([['0-1'], ['0-', '-1']]);
    });

    it('the stems reach the beam, all on one side: the side the note furthest from the middle line would have its own', () => {
        const ups = (written: string) => { const s = drawn(staveOf([written])); return new Set(s.heads.map((h) => h.stem!.to < h.y)); };
        expect([ups('5:2 5:2'), ups("1':2 1':2"), ups('7:2 7:2'), ups("1:2 1':2"), ups("6:2 1':2"), ups('b7:1 b7:1 6:1 6:1')].map((s) => [...s])).toEqual([[true], [false], [false], [true], [false], [true]]);
        for (const written of ['1:1 3:1 5:1 6:1', "7:1 1':1 7:1 1':1"]) {
            const s = drawn(staveOf([written])), up = s.heads[0].stem!.to < s.heads[0].y, edge = up ? Math.min(...s.broken!.beams.map((b) => b.y)) : Math.max(...s.broken!.beams.map((b) => b.y + b.thick));
            expect(new Set(s.heads.map((h) => h.stem!.to)).size).toBe(1);
            expect(s.heads[0].stem!.to).toBeCloseTo(edge, 9);
            // On the right of a head it goes up from, and the left of one it goes down from.
            for (const h of s.heads) expect(Math.sign(h.stem!.x - h.x)).toBe(up ? 1 : -1);
        }
    });

    it('a short note alone in its beat has its flags; two of them for a semiquaver, none for one a beat long', () => {
        const flags = (written: string) => drawn(staveOf([written])).broken!.flags.map((f) => [f.flags, f.up]);
        expect([flags('1:2 -:2'), flags('5:1 -:3'), flags("1':2 -:2"), flags('5:3 -:1'), flags('5:4'), flags('5:2 5:2')]).toEqual([[[1, true]], [[2, true]], [[1, false]], [[1, true]], [], []]);
        // A dotted quaver has its dot, in the space over the line it is on.
        const [dotted] = drawn(staveOf(['5:3 5:1'])).heads;
        expect(dotted.dot!.y).toBeCloseTo(stepY(TOP, 3), 9);
        expect(drawn(staveOf(['6:3 6:1'])).heads[0].dot!.y).toBeCloseTo(stepY(TOP, 3), 9);
    });

    it('middle C has its line', () => {
        const [c, e] = drawn(staveOf(['1:2 3:2'])).heads;
        expect([c.ledgers, e.ledgers]).toEqual([[stepY(TOP, -2)], []]);
    });
});

describe('a note held over from one beat into the next', () => {
    it('is written in both and tied, on the side away from the stems', () => {
        const scene = drawn(staveOf(['5:1 5:2 5:2 5:1 3:2']));
        expect(scene.ties).toHaveLength(1);
        const [tie] = scene.ties, from = scene.heads[2], to = scene.heads[3];
        expect(tie.joins).toEqual([0, 1]);
        expect(from.x < tie.from && tie.from < tie.to && tie.to < to.x).toBe(true);
        expect([tie.below, tie.y > from.y]).toEqual([true, true]);
        // Short as it is, it is deep enough to be seen.
        expect(tie.depth).toBeGreaterThanOrEqual(BROKEN.tie.least * S);
        expect(tie.depth * (1 - tie.inner!)).toBeGreaterThan(0.3 * S);
        expect(drawn(staveOf(["1':2 1':4 1':2"])).ties[0].below).toBe(false);
    });

    it('over the end of a line it is drawn in two halves, each on its own page', () => {
        // Held out of the last beat of the first page's one line into the first beat of the second.
        const tune = staveOf([4, 3, '-:2 5:4 5:2', 3]), out = drawn(tune, 112, 0), into = drawn(tune, 112, 1);
        const layout = layoutWith(112);
        expect(out.ties.map((t) => [t.joins, t.to])).toEqual([[[7, 8], layout.lineEnd + TIE.out * S]]);
        expect(into.ties.map((t) => [t.joins, t.from])).toEqual([[[7, 8], layout.firstBox - TIE.in * S]]);
        expect([out.heads.map((h) => h.at), into.heads.map((h) => h.at)]).toEqual([[7], [8, 8]]);
        // On two lines of one page, both halves are on it.
        const both = drawn(tune, 112, 0, 2, 2);
        expect(both.ties.map((t) => t.joins)).toEqual([[7, 8], [7, 8]]);
        expect(both.ties[1].y).toBeCloseTo(both.ties[0].y + STAVE_PAGE.lineHeight, 6);
    });

    it('its flat is written where it is struck and not where it is held', () => {
        const scene = drawn(staveOf(['1:2 b3:4 1:2']));
        expect(scene.broken!.signs.map((g) => [g.at, g.alteration])).toEqual([[0, -1]]);
    });
});

describe('flats, naturals and sharps', () => {
    /** The signs of a tune, in its notes' order: "b3" a flat before a note on step 3. */
    const signs = (beats: readonly Written[], tonic = 60) => { const t = staveOf(beats, tonic); return [...signsOf(t)].map(([n, a]) => `${a < 0 ? 'b' : a > 0 ? '#' : 'n'}${n.step}`); };

    it('stand before a note that is not the key\'s own, once in a bar for each line or space', () => {
        expect(signs(['b7:1 b7:1 6:1 6:1', 'b7:2 b3:2', 2])).toEqual(['b4', 'b0']);
        // Taken back in the same bar: a natural. In the next bar the key says again what each is.
        expect(signs(['b7:2 7:2', 'b7:2 7:2', 2])).toEqual(['b4', 'n4', 'b4', 'n4']);
        expect(signs(['b7:2 7:2', 3, '7:2 b7:2', 3])).toEqual(['b4', 'n4', 'b4']);
        // A flat lasts to the end of its bar and no further: in the next it is written again, and the key's own note needs nothing.
        expect(signs(['b7:4', 3, 'b7:4', 3])).toEqual(['b4', 'b4']);
        expect(signs(['b7:4', 3, '7:4', 3])).toEqual(['b4']);
        expect(signs(['#4:2 4:2', 3])).toEqual(['#1', 'n1']);
    });

    it('a note of a whole beat after one in its bar needs its natural as much', () => {
        const tune = staveOf(['b3:2 1:2', { degree: 3, beats: 1 }, 2]);
        expect([...signsOf(tune)].map(([n, a]) => [n.step, a])).toEqual([[0, -1], [0, 0]]);
        const scene = drawn(tune), natural = scene.broken!.signs.find((g) => g.at === 1)!, head = scene.heads.find((h) => h.at === 1)!;
        expect([natural.alteration, natural.y]).toEqual([0, head.y]);
        expect(natural.x).toBeLessThan(head.x - NOTE.head.rx * S * head.size!);
    });

    it('follow the key: a lowered ti in G is F with its sharp taken off, and in F it is a flat', () => {
        expect(signs(['b7:2 7:2', 3], 55)).toEqual(['n1', '#1']);
        expect(signs(['b7:4', 3], 53)).toEqual(['b0']);
        expect(alterationOf(1, staveKeyOf(55)!)).toBe(1);
        expect([writtenPitch(4, -1), writtenPitch(1, 1), writtenPitch(1, 0), writtenPitch(-2, 0)]).toEqual(['B♭', 'F♯', 'F', 'C']);
    });
});

describe('the top of what a beat begins with', () => {
    /** In spaces of the size it is drawn, over the middle of what the first beat begins with, which stands on step `step`. */
    const over = (written: Written, step: number, box = 74, tonic = 60) => {
        const scene = drawn(staveOf([written, 3], tonic), box), top = topOfFirst(scene, 0);
        return top === null ? null : (stepY(TOP, step) - top) / (S * scene.heads[0].size!);
    };
    const head = expect.closeTo(NOTE.head.ry, 9);

    it('a head\'s own top, however its stem goes and whatever follows it', () => {
        expect(over('5:1 5:1 5:1 5:1', 2)).toEqual(head);
        expect(over("1:1 1':1 1:1 1':1", -2)).toEqual(head);
        expect(over("1':1 7:1 1':1 7:1", 5)).toEqual(head);
        expect(over('5:3 5:1', 2)).toEqual(head);
        expect(over('5:2 -:2', 2)).toEqual(head);
        // Of the notes and not of the beam over them, which is as far along the box as their stems are.
        const scene = drawn(staveOf(['1:1 1:1 1:1 1:1']), 74);
        expect(topOfFirst(scene, 0)).toBeGreaterThan(scene.broken!.beams[0].y + 2 * S);
    });

    it('the top of the flat, natural or sharp before its first head, as far up as each is drawn', () => {
        const highest = (parts: readonly (readonly (readonly [number, number])[])[]) => -Math.min(...parts.flat().map(([, y]) => y));
        const flat = -Math.min(...[...FLAT_PATH.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2])));
        expect(over('b7:1 b7:1 6:1 6:1', 4)).toEqual(expect.closeTo(flat, 9));
        expect(over('#1:2 1:2', -2)).toEqual(expect.closeTo(highest(SHARP_PARTS), 9));
        // F with G major's sharp taken off it.
        expect(over('b7:2 b7:2', 1, 74, 55)).toEqual(expect.closeTo(highest(NATURAL_PARTS), 9));
        // One before a later note of the beat is not what the beat begins with.
        expect(over('5:2 b3:2', 2)).toEqual(head);
    });

    it('the top of the short rest it begins with, wherever the beam puts that', () => {
        for (const [written, quarters] of [['-:1 5:1 5:2', 1], ['-:2 5:2', 2], ['-:2 5:1 5:1', 2], ["-:1 1':1 1':2", 1]] as const) {
            const scene = drawn(staveOf([written]), 74), [rest] = scene.broken!.rests;
            expect(rest.quarters).toBe(quarters);
            expect(topOfFirst(scene, 0), written).toBeCloseTo(rest.y - SHORT_REST_REACH[quarters].up * S * rest.size, 9);
        }
    });

    it('is of the beat asked for, and of no beat that one note or one silence fills: that is in the middle of its box', () => {
        const scene = drawn(staveOf(['5:4', { degree: 3, beats: 1 }, 1, '-:2 5:8 3:2', '1:2 3:2']), 74);
        // A note a beat long, an ordinary one, a rest; then half a beat of silence and a note held right through the beat after it.
        expect([0, 1, 2, 4].map((b) => topOfFirst(scene, b))).toEqual([null, null, null, null]);
        expect([3, 5, 6].map((b) => typeof topOfFirst(scene, b))).toEqual(['number', 'number', 'number']);
        const low = scene.heads.find((h) => h.at === 6)!;
        expect(topOfFirst(scene, 6)).toBeCloseTo(low.y - NOTE.head.ry * S * low.size!, 9);
        expect(topOfFirst(drawn(staveOf([{ degree: 5, beats: 2 }, 2])), 0)).toBeNull();
    });
});

describe('the rest of its stave', () => {
    it('a tune with no broken beats is drawn as it always was', () => {
        const tune = staveOf([{ degree: 5, beats: 2 }, { degree: 3, beats: 2 }]), scene = staveScene(tune, 0, {}, layoutWith(112));
        expect(withBrokenBeats(scene, tune)).toBe(scene);
        expect(scene.broken).toBeUndefined();
    });

    it('its whole notes and its rests are as large as the notes inside its beats, each in its own place', () => {
        const tune = staveOf(['5:1 5:1 5:1 5:1', { degree: 5, beats: 2 }, 1, 4]), box = 58, scene = drawn(tune, box), plain = staveScene(tune, 0, {}, layoutWith(box));
        const size = scene.heads[0].size!, minim = scene.heads.find((h) => h.kind === 'minim')!, was = plain.heads[0];
        expect(size).toBeLessThan(0.8);
        expect([minim.size, minim.x, minim.y]).toEqual([size, was.x, was.y]);
        expect(minim.stem!.to - minim.y).toBeCloseTo((was.stem!.to - was.y) * size, 9);
        expect(scene.rests.map((r) => [r.at, r.kind, r.size])).toEqual([[3, 'crotchet', size], [4, 'bar', size]]);
        // A whole bar's rest still hangs from the line over the middle one: its top edge is there, whatever its size.
        const bar = scene.rests[1];
        expect(bar.y - S * size).toBeCloseTo(plain.rests[1].y - S, 9);
    });

    it('a beat of silence among its notes is a crotchet\'s rest in the middle of its box', () => {
        const scene = drawn(staveOf(['5:2 -:6 3:4']));
        expect(scene.rests.filter((r) => r.at === 1).map((r) => [r.kind, r.x])).toEqual([['crotchet', boxOf(layoutWith(112), 1).rect.x + 56]]);
    });

    it('its pitches, where they are asked for: each once for as long as it stays the same in its beat', () => {
        const named = drawn(staveOf(['5:1 5:1 5:1 5:1', '5:1 5:2 5:2 5:1 3:2', 'b7:1 b7:1 6:1 6:1'], 60, { names: true }));
        expect(named.names.map((n) => [n.at, n.text])).toEqual([[0, 'G'], [1, 'G'], [2, 'G'], [2, 'E'], [3, 'B♭'], [3, 'A']]);
        expect(drawn(MELODY).names).toEqual([]);
    });

    it('bell colours, where they are on, are on the scale\'s own notes: a lowered one is no bell, and is ink', () => {
        const heads = drawn(staveOf(['1:1 3:1 b3:1 5:1'], 60, { names: false, colours: true })).heads.map((h) => h.colour);
        expect(heads).toEqual(['#f04e5d', '#fcc641', null, '#26b0a4']);
    });

    it('a page has its own beats and no others', () => {
        const at = (page: number) => { const s = drawn(MELODY, 112, page), b = s.broken!; return [...s.heads, ...b.beams, ...b.flags, ...b.rests, ...b.signs].map((x) => x.at); };
        for (const page of [0, 1, 2, 3]) { const all = at(page); expect(all.length).toBeGreaterThan(8); expect(all.every((b) => b >= 8 * page && b < 8 * (page + 1)), `page ${page}`).toBe(true); }
        const written = MELODY.notes.filter((n: TuneNote) => n.quarters).flatMap(beatsOfBroken).flatMap((b) => b.pieces.filter((p) => p.note));
        expect([0, 1, 2, 3].reduce((n, page) => n + drawn(MELODY, 112, page).heads.length, 0)).toBe(written.length);
    });
});

describe('painted', () => {
    it('each thing is drawn at its place and its size, in ink', () => {
        (globalThis as Record<string, unknown>).Path2D = class { constructor(readonly d?: string) {} moveTo() {} lineTo() {} closePath() {} };
        const scene = drawn(staveOf(['b7:1 b7:1 6:1 6:1', '5:1 -:1 1:2', '#4:2 -:2', "1':1 -:3"])), r = recorder();
        paintScene(r.ctx, scene);
        const b = scene.broken!, rects = r.calls.filter((c) => c.name === 'fillRect').map((c) => c.args);
        for (const beam of b.beams) expect(rects).toContainEqual([beam.from, beam.y, beam.to - beam.from, beam.thick]);
        const moved = r.calls.filter((c) => c.name === 'translate').map((c) => c.args as number[]);
        for (const at of [...b.rests, ...b.signs, ...b.flags]) expect(moved).toContainEqual([at.x, at.y]);
        // A quaver has one flag and a semiquaver two, the second along the stem from the first; under a stem that goes down they are turned over.
        const flips = r.calls.filter((c, i) => c.name === 'scale' && r.calls[i - 1]?.name === 'translate' && (c.args[1] as number) < 0);
        expect([b.flags.map((f) => [f.flags, f.up]), flips.length]).toEqual([[[1, true], [2, false]], 2]);
        expect(r.calls.filter((c) => c.name === 'fill').every((c) => c.state.fillStyle === '#1d1a2c' || c.state.fillStyle === '#ffffff')).toBe(true);
        expect(r.unmatched()).toBe(0);
    });
});
