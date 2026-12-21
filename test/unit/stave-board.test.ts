import { describe, expect, it } from 'vitest';
import { midiOf, scalePointOf, SOLFEGE } from '../../src/music/pitch';
import { CARD_PITCHES } from '../../src/teach/resource-sets';
import {
    BARS_PER_LINE, BELL_COLOURS, HIGHEST_STEP, LOWEST_STEP, MAX_BEATS_A_NOTE, MAX_BOXES, MAX_TUNE_BEATS, NEW_TUNE, NOTE_NAMES, STAVE_KEYS,
    STAVE_PAGE, STEPS, TIMES, barEndOf, barLinesOf, bellColourOf, boardLines, boxLeft, boxOf, countInFor, erase, eventsOf, fits, headKindOf, hitOf,
    keyLabelOf, layoutOf, lengthOf, midiOfStep,
    noteAt, pagesOf, partsOf, pitchNameOf, restsOf, scalePointOfStep, shift, spokenPitchOf, staveKeyOf, staveTop, stepY, tuneOf, write,
    type BeatsPerBar, type RestKind, type StaveKey, type StaveTune,
} from '../../src/notation/stave-board';

const key = (name: string): StaveKey => STAVE_KEYS.find((k) => k.name === name)!;
const S = STAVE_PAGE.space;
/** A note head, as the page draws it (src/notation/stave-page.ts): its half-width and half-height in spaces, widest for a semibreve. */
const HEAD = { rx: 0.84, ry: 0.55 };
const STEM = 3.5;

/** A tune from [step, beats] pairs (null for a rest), written box after box. */
function tuneFrom(pairs: [number | null, number][], over: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of pairs) { t = write(t, at, step, beats); at += beats; }
    return t;
}

describe('the keys of a stave board', () => {
    it('are C, G, D, F and B flat, each with do at or below middle C, so every note from middle C to the C above is above it', () => {
        expect(STAVE_KEYS.map((k) => k.name)).toEqual(['C', 'G', 'D', 'F', 'B♭']);
        for (const k of STAVE_KEYS) {
            expect(k.tonic, k.name).toBeLessThanOrEqual(60);
            expect(k.tonic, k.name).toBeGreaterThan(48);
            expect(k.signs.length, k.name).toBeLessThanOrEqual(2);
            expect(staveKeyOf(k.tonic)).toBe(k);
        }
        expect(staveKeyOf(61)).toBeUndefined();
    });

    it('sound each line and space in the key: every note is a note of its major scale, and its scale point is the one the music writes', () => {
        const MAJOR = [0, 2, 4, 5, 7, 9, 11];
        for (const k of STAVE_KEYS) {
            for (const step of STEPS) {
                const midi = midiOfStep(step, k);
                expect(MAJOR, `${k.name} ${step}`).toContain(((midi - k.tonic) % 12 + 12) % 12);
                const point = scalePointOfStep(step, k);
                expect(scalePointOf(k.tonic, midi), `${k.name} ${step}`).toEqual(point);
                expect(midiOf({ tonic: k.tonic }, point), `${k.name} ${step}`).toBe(midi);
            }
        }
        expect(STEPS.map((s) => midiOfStep(s, key('C')))).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
        expect(STEPS.map((s) => midiOfStep(s, key('G')))).toEqual([60, 62, 64, 66, 67, 69, 71, 72]);
        expect(STEPS.map((s) => midiOfStep(s, key('D')))).toEqual([61, 62, 64, 66, 67, 69, 71, 73]);
        expect(STEPS.map((s) => midiOfStep(s, key('F')))).toEqual([60, 62, 64, 65, 67, 69, 70, 72]);
        expect(STEPS.map((s) => midiOfStep(s, key('B♭')))).toEqual([60, 62, 63, 65, 67, 69, 70, 72]);
    });

    it('name each note by its pitch in the key, as it is written and as it is said', () => {
        expect(STEPS.map((s) => pitchNameOf(s, key('C')))).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C']);
        expect(STEPS.map((s) => pitchNameOf(s, key('G')))).toEqual(['C', 'D', 'E', 'F♯', 'G', 'A', 'B', 'C']);
        expect(STEPS.map((s) => pitchNameOf(s, key('D')))).toEqual(['C♯', 'D', 'E', 'F♯', 'G', 'A', 'B', 'C♯']);
        expect(STEPS.map((s) => pitchNameOf(s, key('F')))).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B♭', 'C']);
        expect(STEPS.map((s) => pitchNameOf(s, key('B♭')))).toEqual(['C', 'D', 'E♭', 'F', 'G', 'A', 'B♭', 'C']);
        expect(spokenPitchOf(1, key('G'))).toBe('F sharp');
        expect(spokenPitchOf(4, key('F'))).toBe('B flat');
        expect(STEPS.map((s) => keyLabelOf(s, key('D')))).toEqual(['C♯', 'D', 'E', 'F♯', 'G', 'A', 'B', 'High C♯']);
    });

    it('draw their key signatures where the treble clef has them: F sharp on the top line, C sharp in the third space, B flat on the middle line, E flat in the top space', () => {
        expect(key('G').signs).toEqual([{ step: 8, sharp: true }]);
        expect(key('D').signs).toEqual([{ step: 8, sharp: true }, { step: 5, sharp: true }]);
        expect(key('F').signs).toEqual([{ step: 4, sharp: false }]);
        expect(key('B♭').signs).toEqual([{ step: 4, sharp: false }, { step: 7, sharp: false }]);
    });
});

describe('Bell colours', () => {
    it('colour a note by its scale point in the key, so in C it is C that is red and in G it is G', () => {
        expect(bellColourOf(-2, key('C'))).toBe(BELL_COLOURS[0]);
        expect(bellColourOf(5, key('C'))).toBe(BELL_COLOURS[0]);
        expect(bellColourOf(2, key('G'))).toBe(BELL_COLOURS[0]);
        expect(bellColourOf(-2, key('G')), 'C is fa in G').toBe(BELL_COLOURS[3]);
        expect(bellColourOf(1, key('G')), 'F sharp is ti in G').toBe(BELL_COLOURS[6]);
        expect(bellColourOf(-1, key('D'))).toBe(BELL_COLOURS[0]);
        expect(bellColourOf(1, key('F'))).toBe(BELL_COLOURS[0]);
        expect(bellColourOf(4, key('B♭'))).toBe(BELL_COLOURS[0]);
    });

    it('give the same tune the same colours in any key: mi re do in C (E D C) and in G (B A G), as in the approved mock-up', () => {
        const buns = (mi: number, re: number, d: number) => [mi, re, d, mi, re, d, d, d, re, re, mi, re, d];
        const names = (steps: number[], k: StaveKey) => steps.map((s) => SOLFEGE[scalePointOfStep(s, k).degree - 1]).join(' ');
        expect(names(buns(0, -1, -2), key('C'))).toBe('mi re do mi re do do do re re mi re do');
        expect(names(buns(4, 3, 2), key('G'))).toBe('mi re do mi re do do do re re mi re do');
        expect(buns(0, -1, -2).map((s) => bellColourOf(s, key('C')))).toEqual(buns(4, 3, 2).map((s) => bellColourOf(s, key('G'))));
    });

    it('are the seven bells\' colours, do to ti, each its own', () => {
        expect(BELL_COLOURS).toEqual(['#f04e5d', '#fe9033', '#fcc641', '#5ec660', '#26b0a4', '#704de7', '#ea4e97']);
        expect(new Set(BELL_COLOURS).size).toBe(7);
    });
});

describe('the page of a stave board', () => {
    const all = TIMES.flatMap((time) => STAVE_KEYS.map((k) => layoutOf(time, k)));

    it('holds whole bars on a line: four of 4/4 (16 beats), five of 3/4, eight of 2/4, six lines a page', () => {
        expect(layoutOf(4, key('C')).perLine).toBe(16);
        expect(layoutOf(3, key('C')).perLine).toBe(15);
        expect(layoutOf(2, key('C')).perLine).toBe(16);
        for (const L of all) {
            expect(L.perLine % L.time).toBe(0);
            expect(L.perLine / L.time).toBe(BARS_PER_LINE[L.time]);
            expect(L.perPage).toBe(L.perLine * 6);
        }
    });

    it('makes each box a little wider than a note: about 2 stave spaces in 4/4 in C, never under 1.25 note heads nor over 1.7', () => {
        expect(layoutOf(4, key('C')).boxWidth / S).toBeCloseTo(2.05, 2);
        for (const L of all) {
            const ratio = L.boxWidth / (2 * 0.68 * S);
            expect(ratio, `${L.time} in ${L.key.name}`).toBeGreaterThanOrEqual(1.25);
            expect(ratio, `${L.time} in ${L.key.name}`).toBeLessThanOrEqual(1.7);
            expect(L.boxWidth, 'a semibreve, the widest head, fits').toBeGreaterThan(2 * HEAD.rx * S);
        }
    });

    it('lays the boxes out after the clef, the key signature and the time, in order, apart, with each bar line between two bars and the last box at the end', () => {
        for (const L of all) {
            const signs = L.key.signs.length;
            expect(L.firstBox).toBeCloseTo(STAVE_PAGE.left + (3.0 + (signs ? 0.3 + 1.1 * signs : 0) + 2.7) * S, 6);
            for (let k = 1; k < L.perLine; k++) {
                const space = boxLeft(L, k) - (boxLeft(L, k - 1) + L.boxWidth);
                expect(space).toBeCloseTo((k % L.time === 0 ? STAVE_PAGE.barGap : STAVE_PAGE.gap) * S, 6);
            }
            expect(boxLeft(L, L.perLine - 1) + L.boxWidth).toBeCloseTo(STAVE_PAGE.right - STAVE_PAGE.endPad * S, 6);
            const bars = barLinesOf(L);
            expect(bars).toHaveLength(BARS_PER_LINE[L.time] - 1);
            bars.forEach((x, b) => {
                const k = (b + 1) * L.time;
                expect(x - (boxLeft(L, k - 1) + L.boxWidth)).toBeCloseTo(boxLeft(L, k) - x, 6);
            });
        }
    });

    it('fits six lines on the page, each note with its stem and ledger line inside its box, and the pitch under the box', () => {
        const last = staveTop(STAVE_PAGE.lines - 1);
        expect(staveTop(0) + STAVE_PAGE.box.top * S).toBeGreaterThan(0);
        expect(last + (STAVE_PAGE.name.y + 0.35 * STAVE_PAGE.name.size) * S).toBeLessThan(STAVE_PAGE.height);
        const top = staveTop(0);
        const box = { top: top + STAVE_PAGE.box.top * S, bottom: top + (STAVE_PAGE.box.top + STAVE_PAGE.box.height) * S };
        for (const step of STEPS) {
            const y = stepY(top, step);
            const up = step <= 3;
            expect(y - HEAD.ry * S, `${step}`).toBeGreaterThan(box.top);
            expect(y + HEAD.ry * S, `${step}`).toBeLessThan(box.bottom);
            expect(up ? y - STEM * S : y + STEM * S, `the stem of ${step}`).toBeGreaterThanOrEqual(box.top);
            expect(up ? y - STEM * S : y + STEM * S, `the stem of ${step}`).toBeLessThanOrEqual(box.bottom);
        }
        expect(box.bottom, 'the pitch is written below the box').toBeLessThan(top + (STAVE_PAGE.name.y - 0.75 * STAVE_PAGE.name.size) * S);
        expect(stepY(top, 0)).toBe(top + 4 * S);
        expect(stepY(top, 8)).toBe(top);
    });

    it('finds the box and the line or space under a point: every box and pitch, on every line and page, and the gaps shared out', () => {
        for (const L of [layoutOf(4, key('C')), layoutOf(3, key('B♭')), layoutOf(2, key('D'))]) {
            for (const index of [0, 1, L.time - 1, L.time, L.perLine - 1, L.perLine, L.perPage - 1, L.perPage + 5]) {
                const { page, line, k, rect } = boxOf(L, index);
                expect(rect, 'from above the stave to below middle C, a beat wide').toEqual({
                    x: boxLeft(L, k), y: staveTop(line) + STAVE_PAGE.box.top * S, width: L.boxWidth, height: STAVE_PAGE.box.height * S,
                });
                for (const step of STEPS) {
                    expect(hitOf(L, page, rect.x + rect.width / 2, stepY(staveTop(line), step)), `${index} ${step}`).toEqual({ index, step });
                }
                // A point in the gap after a box goes to the nearer box.
                if (k < L.perLine - 1) {
                    const gapEnd = boxLeft(L, k + 1);
                    expect(hitOf(L, page, rect.x + rect.width + 0.4 * (gapEnd - rect.x - rect.width), stepY(staveTop(line), 0))?.index).toBe(index);
                    expect(hitOf(L, page, rect.x + rect.width + 0.6 * (gapEnd - rect.x - rect.width), stepY(staveTop(line), 0))?.index).toBe(index + 1);
                }
            }
            // Near a line or space, that one: a quarter of a space is nearer it than the next.
            for (const step of STEPS) {
                for (const off of [-0.2, 0.2]) expect(hitOf(L, 0, boxLeft(L, 2) + 1, stepY(staveTop(3), step) + off * S), `${step} ${off}`).toEqual({ index: 3 * L.perLine + 2, step });
            }
            // Below middle C and above the C above, the nearest of them; in the box above a line's stave (where a stem is), that line.
            expect(hitOf(L, 0, boxLeft(L, 0) + 1, stepY(staveTop(0), -2) + S)?.step).toBe(LOWEST_STEP);
            expect(hitOf(L, 0, boxLeft(L, 0) + 1, stepY(staveTop(0), 8))?.step).toBe(HIGHEST_STEP);
            expect(hitOf(L, 0, boxLeft(L, 0) + 1, staveTop(1) - S)).toEqual({ index: L.perLine, step: HIGHEST_STEP });
            // Beside every line: above the first, left of the clef's room, right of the line's end, between one line's names
            // and the next line's boxes, below the last line, at the foot of the page.
            expect(hitOf(L, 0, boxLeft(L, 0) + 1, 10)).toBeNull();
            expect(hitOf(L, 0, STAVE_PAGE.left + 10, stepY(staveTop(0), 0))).toBeNull();
            expect(hitOf(L, 0, STAVE_PAGE.right + 4, stepY(staveTop(0), 0))).toBeNull();
            expect(hitOf(L, 0, STAVE_PAGE.right - 2, stepY(staveTop(0), 0))?.index, 'the end of a line is its last box').toBe(L.perLine - 1);
            expect(hitOf(L, 0, boxLeft(L, 0) + 1, staveTop(0) + 9 * S)).toBeNull();
            expect(hitOf(L, 0, boxLeft(L, 0) + 1, staveTop(5) + 9 * S)).toBeNull();
            expect(hitOf(L, 0, boxLeft(L, 0) + 1, STAVE_PAGE.height - 1)).toBeNull();
        }
    });
});

describe('a page cut into other lines, as See Song\'s lanes cut it', () => {
    it('is the board\'s own page unless other lines are asked for', () => {
        for (const time of TIMES) {
            expect(boardLines(time)).toEqual({ bars: BARS_PER_LINE[time], lines: STAVE_PAGE.lines, right: STAVE_PAGE.right });
            for (const k of STAVE_KEYS) {
                expect(layoutOf(time, k, boardLines(time))).toEqual(layoutOf(time, k));
                expect([layoutOf(time, k).lines, layoutOf(time, k).lineEnd]).toEqual([STAVE_PAGE.lines, STAVE_PAGE.right]);
            }
        }
    });

    it('holds the bars and lines asked for, its boxes from after the clef, key and time to the end asked for, beats going on line to line and page to page', () => {
        for (const time of TIMES) {
            for (const k of STAVE_KEYS) {
                for (const [bars, lines, right] of [[1, 2, 420], [2, 1, 1200], [4, 1, 754]] as const) {
                    const L = layoutOf(time, k, { bars, lines, right });
                    const name = `${bars} bars a line, ${lines} lines, ${time}/4 in ${k.name}`;
                    expect([L.perLine, L.perPage, L.lines, L.lineEnd], name).toEqual([bars * time, bars * time * lines, lines, right]);
                    expect(L.firstBox, name).toBe(layoutOf(time, k).firstBox);
                    expect(boxLeft(L, L.perLine - 1) + L.boxWidth, name).toBeCloseTo(right - STAVE_PAGE.endPad * S, 6);
                    for (let j = 1; j < L.perLine; j++) {
                        expect(boxLeft(L, j) - (boxLeft(L, j - 1) + L.boxWidth), name).toBeCloseTo((j % time === 0 ? STAVE_PAGE.barGap : STAVE_PAGE.gap) * S, 6);
                    }
                    expect(barLinesOf(L), name).toHaveLength(bars - 1);
                    expect(boxOf(L, L.perLine), name).toMatchObject(lines > 1 ? { page: 0, line: 1, k: 0 } : { page: 1, line: 0, k: 0 });
                    expect(boxOf(L, L.perPage), name).toMatchObject({ page: 1, line: 0, k: 0 });
                }
            }
        }
    });

    it('finds a box only on the lines it has, and not past the end asked for', () => {
        const L = layoutOf(4, key('G'), { bars: 1, lines: 2, right: 420 });
        expect(hitOf(L, 0, boxLeft(L, 1) + 1, stepY(staveTop(1), 2))).toEqual({ index: L.perLine + 1, step: 2 });
        expect(hitOf(L, 0, boxLeft(L, 1) + 1, stepY(staveTop(2), 2))).toBeNull();
        expect(hitOf(L, 1, boxLeft(L, 0) + 1, stepY(staveTop(0), 2))).toEqual({ index: L.perPage, step: 2 });
        expect(hitOf(L, 0, 419, stepY(staveTop(0), 2))?.index).toBe(L.perLine - 1);
        expect(hitOf(L, 0, 421, stepY(staveTop(0), 2))).toBeNull();
    });
});

describe('writing a tune', () => {
    it('puts each note where it is written, for as many boxes as it has beats, in order', () => {
        const t = tuneFrom([[0, 1], [-1, 1], [-2, 2]]);
        expect(t.notes).toEqual([{ at: 0, beats: 1, step: 0 }, { at: 1, beats: 1, step: -1 }, { at: 2, beats: 2, step: -2 }]);
        expect(lengthOf(t)).toBe(4);
        expect(noteAt(t, 3)).toEqual({ at: 2, beats: 2, step: -2 });
        expect(noteAt(t, 4)).toBeUndefined();
        const later = write(t, 1, 2, 1);
        expect(later.notes.map((n) => n.step), 'a note written over another replaces it').toEqual([0, 2, -2]);
    });

    it('cuts a note held into the box short, and takes out what started in the boxes a long note fills', () => {
        const t = tuneFrom([[0, 4], [1, 1], [2, 1]]);
        expect(write(t, 2, 3, 1).notes, 'held into box 2: now two beats').toEqual([{ at: 0, beats: 2, step: 0 }, { at: 2, beats: 1, step: 3 }, { at: 4, beats: 1, step: 1 }, { at: 5, beats: 1, step: 2 }]);
        expect(write(t, 4, 5, 2).notes, 'fills boxes 4 and 5').toEqual([{ at: 0, beats: 4, step: 0 }, { at: 4, beats: 2, step: 5 }]);
        const far = write(t, 10, 1, 1);
        expect([lengthOf(far), barEndOf(far)]).toEqual([11, 12]);
        expect(eventsOf(far).map((e) => (e.degree === null ? 'rest' : e.beats)), 'the empty boxes 6 to 9 before it are a rest each, and box 11 after it').toEqual([4, 1, 1, 'rest', 'rest', 'rest', 'rest', 1, 'rest']);
    });

    it('ends its last bar where the bar does: a bar is whole once anything is written in it, and empty bars after it are not', () => {
        expect(barEndOf(NEW_TUNE)).toBe(0);
        expect(barEndOf(tuneFrom([[0, 1]]))).toBe(4);
        expect(barEndOf(tuneFrom([[0, 1], [0, 2]]))).toBe(4);
        expect(barEndOf(tuneFrom([[0, 4]]))).toBe(4);
        expect(barEndOf(tuneFrom([[0, 4], [0, 1]]))).toBe(8);
        // A rest written first in a bar starts it as a note does.
        expect(barEndOf(write(tuneFrom([[0, 4]]), 4, null, 1))).toBe(8);
        // In each time, a note held over a bar line included.
        expect(barEndOf({ ...tuneFrom([[0, 1]]), time: 3 })).toBe(3);
        expect(barEndOf({ ...tuneFrom([[0, 2], [0, 2]]), time: 3 })).toBe(6);
        expect(barEndOf({ ...tuneFrom([[0, 3]]), time: 2 })).toBe(4);
        expect(barEndOf(write(NEW_TUNE, 9, 0, 1)), 'a note in bar 3, after two bars with nothing written').toBe(12);
    });

    it('writes a rest in one box, whatever the notes are held for', () => {
        const t = tuneFrom([[0, 1], [1, 1], [2, 1]]);
        expect(write(t, 0, null, 3).notes).toEqual([{ at: 0, beats: 1, step: null }, { at: 1, beats: 1, step: 1 }, { at: 2, beats: 1, step: 2 }]);
    });

    it('holds at most 64 notes and rests, every rest it draws counting: an empty box before the end, and each that fills its last bar', () => {
        const crotchets = (n: number, time: BeatsPerBar = 4) => tuneFrom(Array.from({ length: n }, () => [0, 1] as [number, number]), { time });
        expect(fits(crotchets(64)), '16 whole bars').toBe(true);
        expect(fits(write(crotchets(64), 64, 0, 1))).toBe(false);
        expect(fits(write(NEW_TUNE, 63, 0, 1)), 'one note after 63 empty boxes').toBe(true);
        expect(fits(write(NEW_TUNE, 64, 0, 1)), 'one note after 64 empty boxes, and three rests after it').toBe(false);
        // In 3/4, 63 crotchets are 21 whole bars; a 64th starts bar 22, and the two rests that fill it make 66.
        expect(eventsOf(crotchets(63, 3))).toHaveLength(63);
        expect(fits(crotchets(63, 3))).toBe(true);
        expect(eventsOf(crotchets(64, 3))).toHaveLength(66);
        expect(fits(crotchets(64, 3))).toBe(false);
        expect(fits(crotchets(64, 2)), '32 whole bars of 2/4').toBe(true);
    });

    it('lasts at most 192 beats, so it plays at every tempo and count-in: 300 seconds at 40 beats a minute, less 8 of count-in', () => {
        expect(MAX_TUNE_BEATS).toBe(192);
        const semibreves = (n: number) => tuneFrom(Array.from({ length: n }, () => [0, 4] as [number, number]));
        expect(fits(semibreves(48)), 'the longest: 48 semibreves').toBe(true);
        expect(fits(semibreves(49)), '49 semibreves, 196 beats, though only 49 notes').toBe(false);
        expect(fits(write(semibreves(47), 188, 0, 4)), 'a semibreve ending on beat 192').toBe(true);
        expect(fits(write(semibreves(47), 189, 0, 4)), 'a semibreve ending on beat 193').toBe(false);
        expect(fits(write(semibreves(48), 192, null, 1)), 'a rest after it starts a bar more').toBe(false);
        // A note in the last bar is the bar to its end: 192 beats, as each time's bars end on beat 192.
        expect(fits(write(semibreves(47), 188, 0, 1)), 'a crotchet on beat 189, and its three rests').toBe(true);
        for (const time of TIMES) {
            const end = write({ ...semibreves(47), time }, MAX_TUNE_BEATS - 1, 0, 1);
            expect([fits(end), barEndOf(end)], `${time} beats a bar`).toEqual([true, MAX_TUNE_BEATS]);
            expect(fits(write(end, MAX_TUNE_BEATS, 0, 1)), `${time} beats a bar, a note on beat 193`).toBe(false);
        }
    });

    it('takes out the whole note under a box, and moves a note up or down a line or space as far as the board goes; a rest stays', () => {
        const t = tuneFrom([[0, 3], [null, 1], [5, 1]]);
        expect(erase(t, 2).notes, 'a held box takes out its note').toEqual([{ at: 3, beats: 1, step: null }, { at: 4, beats: 1, step: 5 }]);
        expect(erase(t, 9)).toBe(t);
        expect(shift(t, 1, 1).notes[0].step).toBe(1);
        expect(shift(t, 1, -1).notes[0].step).toBe(-1);
        expect(shift(t, 4, 1), 'the C above is the highest').toBe(t);
        expect(shift(tuneFrom([[-2, 1]]), 0, -1).notes[0].step, 'middle C is the lowest').toBe(-2);
        expect(shift(t, 3, 1), 'a rest').toBe(t);
    });

    it('is music: each note its scale point in the key, a rest each empty box before the end and each beat to the end of its last bar, nothing after it', () => {
        const t = tuneFrom([[2, 1], [1, 2], [null, 1]], { tonic: 55 });
        const gap = write(t, 6, -2, 3);
        const rest = { degree: null, octave: 0, beats: 1 };
        expect(eventsOf(gap)).toEqual([
            { degree: 1, octave: 1, beats: 1 },
            { degree: 7, octave: 0, beats: 2 },
            rest, rest, rest,
            { degree: 4, octave: 0, beats: 3 },
            // Boxes 9 to 11: the rests that fill bar 3.
            rest, rest, rest,
        ]);
        // Ending on a bar line, it ends there.
        expect(eventsOf(t)).toEqual([{ degree: 1, octave: 1, beats: 1 }, { degree: 7, octave: 0, beats: 2 }, rest]);
        // In 3/4 a note on beat 1 of bar 2 has two rests after it; in 2/4, one.
        expect(eventsOf({ ...tuneFrom([[0, 3], [0, 1]]), time: 3 }).slice(2)).toEqual([rest, rest]);
        expect(eventsOf({ ...tuneFrom([[0, 2], [0, 1]]), time: 2 }).slice(2)).toEqual([rest]);
        // A rest written at the end of its bar is the same music as none: the bar is whole either way.
        expect(eventsOf(write(tuneFrom([[0, 1]]), 3, null, 1))).toEqual(eventsOf(tuneFrom([[0, 1]])));
        expect(eventsOf(NEW_TUNE)).toEqual([]);
    });

    it('opens again from its music as it was written, in every key and time, its rests one a box', () => {
        for (const time of TIMES) {
            for (const k of STAVE_KEYS) {
                let t = tuneFrom(STEPS.map((s, i) => [s, (i % 4) + 1] as [number, number]), { time, tonic: k.tonic, colours: true, names: false });
                t = write(t, lengthOf(t) + 2, 3, 2);
                const back = tuneOf({ tonic: k.tonic, beatsPerBar: time, events: eventsOf(t).map((e, i) => ({ id: `e-${i}`, ...e })) }, { colours: true, names: false });
                const gaps: { at: number; beats: number; step: null }[] = [];
                for (let b = 0; b < lengthOf(t); b++) if (!noteAt(t, b)) gaps.push({ at: b, beats: 1, step: null });
                expect(back, `${time} in ${k.name}`).toEqual({ ...t, notes: [...t.notes, ...gaps].sort((a, b) => a.at - b.at) });
            }
        }
    });

    it('opens a board made from stave or pitch cards (C, 4/4) on the stave, its look left at its first settings', () => {
        const cards = ['pitch-c4', 'pitch-e4', 'pitch-g4', 'pitch-c5'];
        const events = cards.map((c, i) => ({ id: `card-${i + 1}`, ...scalePointOf(60, CARD_PITCHES[c])!, beats: i + 1 }));
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events })).toEqual({
            time: 4, tonic: 60, colours: false, names: true,
            notes: [{ at: 0, beats: 1, step: -2 }, { at: 1, beats: 2, step: 0 }, { at: 3, beats: 3, step: 2 }, { at: 6, beats: 4, step: 5 }],
        });
        const held = [{ id: 'a', degree: 1, octave: 0, beats: 1 }, { id: 'b', degree: null, octave: 0, beats: 3 }, { id: 'c', degree: 3, octave: 0, beats: 1 }];
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: held })?.notes, 'a rest held three beats is a rest in each of three boxes').toEqual([
            { at: 0, beats: 1, step: -2 }, { at: 1, beats: 1, step: null }, { at: 2, beats: 1, step: null }, { at: 3, beats: 1, step: null }, { at: 4, beats: 1, step: 0 },
        ]);
    });

    it('does not open music this stave cannot write: a key or a time the menus do not offer, or a note off the board', () => {
        const e = (degree: number | null, octave = 0) => ({ id: 'a', degree, octave, beats: 1 });
        expect(tuneOf({ tonic: 62, beatsPerBar: 4, events: [e(1)] })).toBeNull();
        expect(tuneOf({ tonic: 60, beatsPerBar: 6, events: [e(1)] })).toBeNull();
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: [e(2, 1)] }), 'the D above the C above').toBeNull();
        expect(tuneOf({ tonic: 55, beatsPerBar: 3, events: [e(3)] }), 'B below middle C in G').toBeNull();
        expect(tuneOf({ tonic: 55, beatsPerBar: 3, events: [e(4), e(null)] })).not.toBeNull();
    });

    it('does not open music longer than the stave holds, as music made at a faster tempo can be', () => {
        const ev = (n: number, beats: number, degree: number | null = 1) => Array.from({ length: n }, (_, i) => ({ id: `e-${i}`, degree, octave: 0, beats }));
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: ev(48, 4) }), '192 beats').not.toBeNull();
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: ev(49, 4) }), '196 beats').toBeNull();
        // A rest held 4 beats is a rest in each of 4 boxes: 13 of them and 13 notes are 65 notes and rests on the stave.
        const rests = [...ev(13, 1), ...ev(13, 4, null).map((e) => ({ ...e, id: `r-${e.id}` }))];
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: rests }), '65 on the stave').toBeNull();
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: rests.slice(0, 25) }), '61 on the stave, and the 3 rests that end its bar').not.toBeNull();
        // Music that ends inside a bar is drawn with rests to the end of it, and they count: 64 crotchets in 3/4 end a beat
        // into bar 22, which two rests fill, so 66 (music made on the stave before its bars were filled can be so).
        expect(tuneOf({ tonic: 60, beatsPerBar: 3, events: ev(64, 1) }), '64 crotchets in 3/4').toBeNull();
        expect(tuneOf({ tonic: 60, beatsPerBar: 3, events: ev(63, 1) }), '63 crotchets in 3/4').not.toBeNull();
    });

    it('opens again ending on its last note: the rests that only fill its bar are the board\'s, and the music is the same', () => {
        const rest = (id: string, beats = 1) => ({ id, degree: null, octave: 0, beats });
        const note = (id: string, beats = 1) => ({ id, degree: 1, octave: 0, beats });
        // The music a crotchet in 4/4 makes now (its bar filled), and as it was made before: both are the crotchet alone.
        const now = tuneOf({ tonic: 60, beatsPerBar: 4, events: [note('a'), rest('b'), rest('c'), rest('d')] });
        const before = tuneOf({ tonic: 60, beatsPerBar: 4, events: [note('a')] });
        expect(now?.notes).toEqual([{ at: 0, beats: 1, step: -2 }]);
        expect(before).toEqual(now);
        expect(lengthOf(now!), 'the blue box opens after the note').toBe(1);
        // A rest held to the bar's end is the same; a rest written at the end of the bar is too, so it opens as none.
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: [note('a'), rest('b', 3)] })).toEqual(now);
        const written = write(tuneFrom([[-2, 1]]), 3, null, 1);
        const music = { tonic: 60, beatsPerBar: 4 as const, events: eventsOf(written).map((e, i) => ({ id: `e-${i}`, ...e })) };
        expect(tuneOf(music)).toEqual(now);
        expect(eventsOf(tuneOf(music)!), 'the same music').toEqual(eventsOf(written));
        // Rests before the last note stay; rests that go on past its bar are a bar of rests written, and stay.
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: [rest('a'), note('b'), rest('c')] })?.notes).toEqual([{ at: 0, beats: 1, step: null }, { at: 1, beats: 1, step: -2 }]);
        const bar = tuneOf({ tonic: 60, beatsPerBar: 4, events: [note('a', 4), rest('b', 4)] });
        expect(bar?.notes.map((n) => n.at)).toEqual([0, 4, 5, 6, 7]);
        expect(barEndOf(bar!)).toBe(8);
        // Rests alone are left as they are.
        expect(tuneOf({ tonic: 60, beatsPerBar: 4, events: [rest('a'), rest('b')] })?.notes).toHaveLength(2);
    });

    it('splits a note at each bar line it is held over, tied', () => {
        expect(partsOf({ at: 3, beats: 3 }, 4)).toEqual([{ at: 3, beats: 1 }, { at: 4, beats: 2 }]);
        expect(partsOf({ at: 0, beats: 4 }, 3)).toEqual([{ at: 0, beats: 3 }, { at: 3, beats: 1 }]);
        expect(partsOf({ at: 1, beats: 4 }, 2)).toEqual([{ at: 1, beats: 1 }, { at: 2, beats: 2 }, { at: 4, beats: 1 }]);
        expect(partsOf({ at: 4, beats: 4 }, 4)).toEqual([{ at: 4, beats: 4 }]);
    });

    it('writes its rests as the bar\'s strong beats group them: a whole-bar rest for a bar with no note, a minim rest only from beat 1 or 4/4\'s beat 3', () => {
        /** A bar or more written from a pattern, a beat a letter: n a crotchet, r a rest written, - a box left empty. */
        const from = (time: BeatsPerBar, pattern: string) => {
            let t: StaveTune = { ...NEW_TUNE, time };
            [...pattern.replace(/ /g, '')].forEach((c, at) => { if (c !== '-') t = write(t, at, c === 'n' ? 2 : null, 1); });
            return t;
        };
        const rests = (time: BeatsPerBar, pattern: string) => restsOf(from(time, pattern)).map((r) => [r.at, r.kind]);
        // 4/4, its pulse strong, weak, medium, weak: a minim rest on beats 1-2 or 3-4, never across the middle.
        expect(rests(4, 'n---'), 'a crotchet, then a crotchet rest and a minim rest').toEqual([[1, 'crotchet'], [2, 'minim']]);
        expect(rests(4, 'nn--')).toEqual([[2, 'minim']]);
        expect(rests(4, 'nnn-')).toEqual([[3, 'crotchet']]);
        expect(rests(4, 'nnnn')).toEqual([]);
        expect(rests(4, '-n--')).toEqual([[0, 'crotchet'], [2, 'minim']]);
        expect(rests(4, '--n-')).toEqual([[0, 'minim'], [3, 'crotchet']]);
        expect(rests(4, '---n'), 'three beats: a minim rest and a crotchet rest').toEqual([[0, 'minim'], [2, 'crotchet']]);
        expect(rests(4, 'n--n'), 'beats 2 and 3: two crotchet rests').toEqual([[1, 'crotchet'], [2, 'crotchet']]);
        expect(rests(4, '-nn-')).toEqual([[0, 'crotchet'], [3, 'crotchet']]);
        expect(rests(4, 'n-n-')).toEqual([[1, 'crotchet'], [3, 'crotchet']]);
        expect(rests(4, 'r'), 'a rest written first: a whole-bar rest').toEqual([[0, 'bar']]);
        expect(rests(4, 'rrrr')).toEqual([[0, 'bar']]);
        // 3/4, strong, weak, weak: a minim rest on beats 1-2; beats 2 and 3 are two crotchet rests.
        expect(rests(3, 'n--'), 'a crotchet, then two crotchet rests').toEqual([[1, 'crotchet'], [2, 'crotchet']]);
        expect(rests(3, '--n')).toEqual([[0, 'minim']]);
        expect(rests(3, '-n-')).toEqual([[0, 'crotchet'], [2, 'crotchet']]);
        expect(rests(3, 'nn-')).toEqual([[2, 'crotchet']]);
        expect(rests(3, 'r'), 'a whole-bar rest in 3/4 too').toEqual([[0, 'bar']]);
        // 2/4, strong, weak: a crotchet rest for one beat, a whole-bar rest for both.
        expect(rests(2, 'n-')).toEqual([[1, 'crotchet']]);
        expect(rests(2, '-n')).toEqual([[0, 'crotchet']]);
        expect(rests(2, 'r'), 'a whole-bar rest in 2/4 too').toEqual([[0, 'bar']]);
        // Each bar for itself: a bar left empty before a note is a whole-bar rest; the empty bars after the end have none.
        expect(rests(4, 'n--- ---- --n')).toEqual([[1, 'crotchet'], [2, 'minim'], [4, 'bar'], [8, 'minim'], [11, 'crotchet']]);
        expect(rests(3, '--- n')).toEqual([[0, 'bar'], [4, 'crotchet'], [5, 'crotchet']]);
        expect(restsOf(NEW_TUNE)).toEqual([]);
        // A held note's boxes are not silent, over a bar line too: beat 4 held into bar 2 leaves its beats 2 to 4.
        const over = write(NEW_TUNE, 3, 2, 2);
        expect(restsOf(over)).toEqual([{ at: 0, beats: 2, kind: 'minim' }, { at: 2, beats: 1, kind: 'crotchet' }, { at: 5, beats: 1, kind: 'crotchet' }, { at: 6, beats: 2, kind: 'minim' }]);
        expect(restsOf(write(NEW_TUNE, 1, 2, 3))).toEqual([{ at: 0, beats: 1, kind: 'crotchet' }]);
        expect(restsOf(write(NEW_TUNE, 0, 2, 2)), 'a minim, then a minim rest').toEqual([{ at: 2, beats: 2, kind: 'minim' }]);
        expect(restsOf(write({ ...NEW_TUNE, time: 3 }, 0, 2, 2))).toEqual([{ at: 2, beats: 1, kind: 'crotchet' }]);
        expect(restsOf(write({ ...NEW_TUNE, time: 3 }, 1, 2, 2)), 'a minim from beat 2 of 3/4').toEqual([{ at: 0, beats: 1, kind: 'crotchet' }]);
    });

    it('writes every silent box of a bar in exactly one rest, alike for a rest written there and a box left empty, in every time', () => {
        // Every bar of crotchets and silences, in each time, against the rule said another way: a silent bar is one rest;
        // otherwise each pair of beats from beat 1 (and 4/4's beat 3) both silent is a minim rest, and each other beat a crotchet rest.
        const BEATS: Record<RestKind, number> = { crotchet: 1, minim: 2, bar: 0 };
        for (const time of TIMES) {
            const pairs = time === 4 ? [0, 2] : time === 3 ? [0] : [];
            for (let mask = 0; mask < 2 ** time; mask++) {
                const silent = Array.from({ length: time }, (_, b) => (mask & (1 << b)) !== 0);
                const want: [number, RestKind][] = [];
                if (silent.every(Boolean)) want.push([0, 'bar']);
                else for (let b = 0; b < time; b++) {
                    if (!silent[b]) continue;
                    if (pairs.includes(b) && silent[b + 1]) { want.push([b, 'minim']); b++; } else want.push([b, 'crotchet']);
                }
                // The silences written as rests, then left empty before a note that starts the next bar.
                let written: StaveTune = { ...NEW_TUNE, time }, empty: StaveTune = write({ ...NEW_TUNE, time }, time, 2, 1);
                silent.forEach((s, b) => {
                    written = write(written, b, s ? null : 2, 1);
                    if (!s) empty = write(empty, b, 2, 1);
                });
                for (const [what, t] of [['written', written], ['left empty', empty]] as const) {
                    const got = restsOf(t).filter((r) => r.at < time);
                    const where = `${time}/4, ${silent.map((s) => (s ? '-' : 'n')).join('')}, its silences ${what}`;
                    expect(got.map((r) => [r.at, r.kind]), where).toEqual(want);
                    for (const r of got) expect(r.beats, where).toBe(r.kind === 'bar' ? time : BEATS[r.kind]);
                    const covered = got.flatMap((r) => Array.from({ length: r.beats }, (_, j) => r.at + j));
                    expect(covered, where).toEqual(silent.flatMap((s, b) => (s ? [b] : [])));
                }
            }
        }
    });

    it('needs as many pages as reach the box after its end', () => {
        const L = layoutOf(4, key('C'));
        expect(pagesOf(NEW_TUNE, L)).toBe(1);
        expect(pagesOf(write(NEW_TUNE, L.perPage - 2, 0, 1), L), 'the next box is the page\'s last').toBe(1);
        expect(pagesOf(write(NEW_TUNE, L.perPage - 1, 0, 1), L)).toBe(2);
        expect(pagesOf(NEW_TUNE, L, L.perPage + 3), 'the next box is on page 2').toBe(2);
        expect(MAX_BOXES, 'the box after the last beat a tune can last').toBe(MAX_TUNE_BEATS);
    });
});

describe('a note, by its length', () => {
    it('is written as a crotchet, a minim, a dotted minim or a semibreve, for 1, 2, 3 or 4 beats, and named as a teacher says it', () => {
        expect(MAX_BEATS_A_NOTE).toBe(4);
        expect([1, 2, 3, 4].map(headKindOf)).toEqual(['crotchet', 'minim', 'dotted', 'semibreve']);
        expect([1, 2, 3, 4].map((b) => NOTE_NAMES[headKindOf(b)])).toEqual(['crotchet', 'minim', 'dotted minim', 'semibreve']);
        // A tune's notes are 1 to 4 beats long; anything else is drawn as the nearest note there is, never as nothing.
        expect([0, -1, Number.NaN, 2.5, 5, 99].map(headKindOf)).toEqual(['crotchet', 'crotchet', 'crotchet', 'minim', 'semibreve', 'semibreve']);
    });
});

describe('the count-in of a stave board', () => {
    it('is kept when it is whole bars of the time, or none; otherwise it is one bar (two of 2/4)', () => {
        expect(countInFor(4, 4)).toBe(4);
        expect(countInFor(4, 8)).toBe(8);
        expect(countInFor(4, 0)).toBe(0);
        expect(countInFor(4, 3)).toBe(4);
        expect(countInFor(3, 4)).toBe(3);
        expect(countInFor(3, 6)).toBe(6);
        expect(countInFor(2, 4)).toBe(4);
        expect(countInFor(2, 3)).toBe(4);
        expect(countInFor(2, 6)).toBe(6);
    });
});
