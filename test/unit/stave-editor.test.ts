import { describe, expect, it } from 'vitest';
import { HIGHEST_STEP, LOWEST_STEP, MAX_BOXES, MAX_EVENTS, MAX_TUNE_BEATS, NEW_TUNE, STAVE_KEYS, barEndOf, eventsOf, layoutOf, lengthOf, write, type StaveTune } from '../../src/notation/stave-board';
import {
    UNDO_LIMIT, act, apply, canRedo, canUndo, describeBox, newEditor, redo, spokenNoteOf, stepOfKey, undo, whereOf,
    type Editor, type EditorAction, type EditorState,
} from '../../src/notation/stave-editor';

const key = (name: string) => STAVE_KEYS.find((k) => k.name === name)!;

/** A tune from [step, beats] pairs (null for a rest), written box after box. */
function tuneFrom(pairs: [number | null, number][], over: Partial<StaveTune> = {}): StaveTune {
    let t: StaveTune = { ...NEW_TUNE, ...over };
    let at = 0;
    for (const [step, beats] of pairs) { t = write(t, at, step, beats); at += beats; }
    return t;
}
const state = (tune: StaveTune, cursor: number, hold = 1): EditorState => ({ tune, cursor, hold });
/** Each note as [at, beats, step]. */
const notesOf = (t: StaveTune) => t.notes.map((n) => [n.at, n.beats, n.step]);
/** A tune of `count` crotchet Es. */
const crotchets = (count: number, over: Partial<StaveTune> = {}) => tuneFrom(Array.from({ length: count }, () => [0, 1] as [number, number]), over);

describe('writing on the stave', () => {
    it('writes a pitch in the blue box, held as long as the teacher chose, and moves the blue box on past it', () => {
        const r = apply(state(NEW_TUNE, 0), { type: 'pitch', step: -2 });
        expect(notesOf(r.state.tune)).toEqual([[0, 1, -2]]);
        expect(r.state.cursor).toBe(1);
        expect(r.at).toBe(0);
        expect(r.say).toBe('C in bar 1, beat 1.');

        const held = apply(state(r.state.tune, 1, 3), { type: 'pitch', step: 2 });
        expect(notesOf(held.state.tune)).toEqual([[0, 1, -2], [1, 3, 2]]);
        expect(held.state.cursor).toBe(4);
        expect(held.say).toBe('G, held 3 beats, in bar 1, beat 2.');
    });

    it('names the note in the board\'s key, and the C above middle C as high C', () => {
        expect(apply(state({ ...NEW_TUNE, tonic: 55 }, 0), { type: 'pitch', step: 1 }).say).toBe('F sharp in bar 1, beat 1.');
        expect(apply(state({ ...NEW_TUNE, tonic: 58 }, 0), { type: 'pitch', step: 4 }).say).toBe('B flat in bar 1, beat 1.');
        expect(apply(state(NEW_TUNE, 0), { type: 'pitch', step: HIGHEST_STEP }).say).toBe('High C in bar 1, beat 1.');
        expect(apply(state({ ...NEW_TUNE, tonic: 50 }, 0), { type: 'pitch', step: HIGHEST_STEP }).say).toBe('High C sharp in bar 1, beat 1.');
        expect(spokenNoteOf(LOWEST_STEP, key('D'))).toBe('C sharp');
    });

    it('counts bars on through the time: box 4 is bar 2, beat 2 in 3/4 and bar 3, beat 1 in 2/4', () => {
        expect(whereOf(4, 4)).toBe('bar 2, beat 1');
        expect(whereOf(4, 3)).toBe('bar 2, beat 2');
        expect(whereOf(4, 2)).toBe('bar 3, beat 1');
        expect(apply(state({ ...NEW_TUNE, time: 3 }, 4), { type: 'pitch', step: 0 }).say).toBe('E in bar 2, beat 2.');
    });

    it('writes over a note, cutting one held into the box short', () => {
        const t = tuneFrom([[0, 4]]);
        const r = apply(state(t, 2), { type: 'pitch', step: 3 });
        expect(notesOf(r.state.tune)).toEqual([[0, 2, 0], [2, 1, 3]]);
        expect(r.state.cursor).toBe(3);
    });

    it('writes where a box is clicked, and Undo then puts the blue box on that box', () => {
        const r = apply(state(crotchets(2), 2, 2), { type: 'place', index: 7, step: 4 });
        expect(notesOf(r.state.tune)).toEqual([[0, 1, 0], [1, 1, 0], [7, 2, 4]]);
        expect(r.state.cursor).toBe(9);
        expect(r.at).toBe(7);
        expect(r.say).toBe('B, held 2 beats, in bar 2, beat 4.');
    });

    it('writes a click outside the boxes in the nearest box the board has', () => {
        expect(notesOf(apply(state(NEW_TUNE, 0), { type: 'place', index: -2, step: 0 }).state.tune)).toEqual([[0, 1, 0]]);
        // Past the last box a tune can reach it is refused as the last box is: more than the board's music can hold, the
        // empty boxes before it, the note, and the three rests that fill its bar.
        expect(apply(state(NEW_TUNE, 0), { type: 'place', index: MAX_BOXES + 44, step: 0 }).say).toContain(`this would make ${MAX_BOXES + 4}.`);
    });

    it('writes nothing for a line or space off the board', () => {
        for (const step of [LOWEST_STEP - 1, HIGHEST_STEP + 1, 1.5, Number.NaN]) {
            const s = state(NEW_TUNE, 0);
            const r = apply(s, { type: 'pitch', step });
            expect(r.state, String(step)).toBe(s);
            expect(r.at).toBeNull();
            expect(r.say).toBe('');
            expect(apply(s, { type: 'place', index: 3, step }).state).toBe(s);
        }
    });

    it('writes a rest in one box and moves the blue box on one', () => {
        const r = apply(state(crotchets(1), 1, 4), { type: 'rest' });
        expect(notesOf(r.state.tune)).toEqual([[0, 1, 0], [1, 1, null]]);
        expect(r.state.cursor).toBe(2);
        expect(r.at).toBe(1);
        expect(r.say).toBe('Rest in bar 1, beat 2.');
    });

    it(`refuses a note that would make the tune more than ${MAX_EVENTS} notes and rests, and says how many it would make`, () => {
        const full = crotchets(MAX_EVENTS);
        const s = state(full, MAX_EVENTS);
        for (const action of [{ type: 'pitch', step: 0 }, { type: 'rest' }, { type: 'place', index: 70, step: 0 }] as EditorAction[]) {
            const r = apply(s, action);
            expect(r.state, action.type).toBe(s);
            expect(r.at).toBeNull();
        }
        // A note after 16 whole bars starts bar 17, and three rests fill it: four more.
        expect(apply(s, { type: 'pitch', step: 0 }).say).toBe(`A tune can have up to ${MAX_EVENTS} notes and rests (every rest on the stave counts, the ones that fill its last bar too), and this would make ${MAX_EVENTS + 4}. Take some out, or make a second board.`);
        // Empty boxes before it count: a note three boxes past the end of a tune one short of full makes three rests,
        // itself, and the rest that fills its bar.
        const short = crotchets(MAX_EVENTS - 1);
        expect(eventsOf(short), 'one short, with the rest that ends its last bar').toHaveLength(MAX_EVENTS);
        expect(apply(state(short, MAX_EVENTS + 2), { type: 'pitch', step: 0 }).say).toContain(`this would make ${MAX_EVENTS + 4}.`);
        // In 3/4 the rests that fill the last bar make the 64th crotchet one too many: 63 are 21 whole bars, and a 64th
        // starts bar 22, which two rests fill.
        const waltz = { ...crotchets(MAX_EVENTS - 1), time: 3 as const };
        expect(eventsOf(waltz)).toHaveLength(MAX_EVENTS - 1);
        const refused = apply(state(waltz, MAX_EVENTS - 1), { type: 'pitch', step: 0 });
        expect(refused.at).toBeNull();
        expect(refused.say).toContain(`this would make ${MAX_EVENTS + 2}.`);
        // Over a note it is a change, not one more: still allowed when full.
        const over = apply(s, { type: 'place', index: 5, step: 3 });
        expect(over.at).toBe(5);
        expect(eventsOf(over.state.tune)).toHaveLength(MAX_EVENTS);
    });

    it(`refuses a note that would make the tune last more than ${MAX_TUNE_BEATS} beats, though it has fewer than ${MAX_EVENTS} notes, and says why`, () => {
        // 47 semibreves end on beat 188: a semibreve more ends on beat 192, the last a tune can last.
        const long = tuneFrom(Array.from({ length: 47 }, () => [0, 4] as [number, number]));
        const s = state(long, 188, 4);
        const ok = apply(s, { type: 'pitch', step: 2 });
        expect(ok.at).toBe(188);
        expect(lengthOf(ok.state.tune)).toBe(MAX_TUNE_BEATS);
        for (const action of [{ type: 'pitch', step: 0 }, { type: 'rest' }] as EditorAction[]) {
            const r = apply(ok.state, action);
            expect(r.state, action.type).toBe(ok.state);
            expect(r.at).toBeNull();
        }
        // A rest after the last bar starts a bar more, which rests fill: it would last to the end of that bar.
        expect(apply(ok.state, { type: 'rest' }).say).toBe(`A tune can last up to ${MAX_TUNE_BEATS} beats, so it plays at any tempo, and this would make ${MAX_TUNE_BEATS + 4}. Take some out, or make a second board.`);
        expect(apply(ok.state, { type: 'pitch', step: 0 }).say, 'a semibreve more').toContain(`this would make ${MAX_TUNE_BEATS + 4}.`);
        // At exactly MAX_EVENTS notes and rests it is the beats that are too many, so it is said in beats: 43 semibreves
        // and 17 crotchets are 60 notes over 189 beats, 63 with the rests that end their bar on beat 192; a semibreve more
        // would end on beat 193, and with the three rests that fill its bar be 64, lasting 196 beats.
        const most = tuneFrom([...Array.from({ length: 43 }, () => [0, 4] as [number, number]), ...Array.from({ length: 17 }, () => [0, 1] as [number, number])]);
        expect([eventsOf(most).length, lengthOf(most), barEndOf(most)]).toEqual([MAX_EVENTS - 1, 189, MAX_TUNE_BEATS]);
        expect(apply(state(most, 189, 4), { type: 'pitch', step: 0 }).say).toContain(`last up to ${MAX_TUNE_BEATS} beats, so it plays at any tempo, and this would make 196.`);
        // A semibreve a beat later would end on beat 193: refused too, and said in beats, to the end of its bar.
        const late = apply(state(long, 189, 4), { type: 'pitch', step: 0 });
        expect(late.at).toBeNull();
        expect(late.say).toContain(`this would make ${MAX_TUNE_BEATS + 4}.`);
        // A crotchet in the last bar ends the tune on beat 192 with its rests, the most it can last: written.
        const last = apply(state(long, 188, 1), { type: 'pitch', step: 0 });
        expect(last.at).toBe(188);
        expect(barEndOf(last.state.tune)).toBe(MAX_TUNE_BEATS);
        // Written over, a note is a change, not one more: still allowed at the end.
        expect(apply(state(ok.state.tune, 4, 4), { type: 'pitch', step: 5 }).at).toBe(4);
    });

    it('refuses a rest written over a long note when the boxes it leaves empty would make the tune too long', () => {
        // 62 crotchets, a semibreve and a minim: 64 notes in 17 whole bars. A rest at the semibreve leaves three empty
        // boxes before the minim.
        const t = tuneFrom([...Array.from({ length: 62 }, () => [0, 1] as [number, number]), [2, 4], [0, 2]]);
        expect([eventsOf(t).length, barEndOf(t)]).toEqual([MAX_EVENTS, 68]);
        const r = apply(state(t, 62), { type: 'rest' });
        expect(r.at).toBeNull();
        expect(r.say).toContain('this would make 67.');
    });

    it('keeps the blue box on the board: a note written at the end of the longest tune leaves it at the last box', () => {
        const r = apply(state(NEW_TUNE, MAX_BOXES - 1, 4), { type: 'go', index: MAX_BOXES + 50 });
        expect(r.state.cursor).toBe(MAX_BOXES);
        expect(apply(state(NEW_TUNE, 0), { type: 'go', index: -3 }).state.cursor).toBe(0);
        // 47 semibreves end at box 188; a semibreve there ends the board.
        const long = tuneFrom(Array.from({ length: 47 }, () => [0, 4] as [number, number]));
        const last = apply(state(long, 188, 4), { type: 'pitch', step: 0 });
        expect(last.state.cursor).toBe(MAX_BOXES);
        expect(apply(last.state, { type: 'pitch', step: 0 }).at).toBeNull();
    });
});

describe('moving the blue box', () => {
    const t = tuneFrom([[0, 1], [2, 2], [null, 1], [4, 1]]);
    // boxes: 0 E, 1-2 G held, 3 rest, 4 B; 5 to 7 are the rests that fill bar 2, and bar 3 is empty.

    it('moves a box back or on, and says what is in the box', () => {
        expect(apply(state(t, 0), { type: 'move', by: 1 })).toEqual({ state: state(t, 1), at: null, say: 'Bar 1, beat 2: G, held 2 beats.' });
        expect(apply(state(t, 1), { type: 'move', by: 1 }).say).toBe('Bar 1, beat 3: G, held on.');
        expect(apply(state(t, 2), { type: 'move', by: 1 }).say).toBe('Bar 1, beat 4: a rest.');
        expect(apply(state(t, 3), { type: 'move', by: 1 }).say).toBe('Bar 2, beat 1: B.');
        expect(apply(state(t, 4), { type: 'move', by: 1 }).say).toBe('Bar 2, beat 2: a rest.');
        expect(apply(state(t, 7), { type: 'move', by: 1 }).say).toBe('Bar 3, beat 1: empty.');
        expect(apply(state(t, 1), { type: 'move', by: -1 }).say).toBe('Bar 1, beat 1: E.');
        // A long press of a key moves one box at a time all the same.
        expect(apply(state(t, 1), { type: 'move', by: 5 }).state.cursor).toBe(2);
    });

    it('stops at the first box and at the last a tune can reach, and says so', () => {
        expect(apply(state(t, 0), { type: 'move', by: -1 })).toEqual({ state: state(t, 0), at: null, say: 'The blue box is on the first beat.' });
        expect(apply(state(t, MAX_BOXES), { type: 'move', by: 1 })).toEqual({ state: state(t, MAX_BOXES), at: null, say: 'The blue box is as far on as a tune can go.' });
    });

    it('calls a box with nothing written in it a rest in a bar the tune reaches, as the board draws it, and empty after it', () => {
        const gap = tuneFrom([[0, 1]]);
        const later = write(gap, 3, 2, 1);
        expect(describeBox(later, 1)).toBe('Bar 1, beat 2: a rest.');
        expect(describeBox(later, 4)).toBe('Bar 2, beat 1: empty.');
        // A note written in a bar fills the rest of it with rests.
        expect(describeBox(gap, 1)).toBe('Bar 1, beat 2: a rest.');
        expect(describeBox(gap, 3)).toBe('Bar 1, beat 4: a rest.');
        expect(describeBox(gap, 4)).toBe('Bar 2, beat 1: empty.');
        expect(describeBox({ ...gap, time: 3 }, 2)).toBe('Bar 1, beat 3: a rest.');
        expect(describeBox({ ...gap, time: 3 }, 3)).toBe('Bar 2, beat 1: empty.');
        expect(describeBox(NEW_TUNE, 0)).toBe('Bar 1, beat 1: empty.');
    });

    it('goes to a box tapped, and to the start and the end of the tune', () => {
        expect(apply(state(t, 0), { type: 'go', index: 3 })).toEqual({ state: state(t, 3), at: null, say: 'Bar 1, beat 4: a rest.' });
        expect(apply(state(t, 2), { type: 'go', index: 5 }).state.cursor).toBe(5);
    });

    it('turns a page, keeping its place on the page, and never past the end of the tune', () => {
        const perPage = layoutOf(4, key('C')).perPage;
        const long = crotchets(perPage + 10);
        const next = apply(state(long, 5), { type: 'page', by: 1 });
        expect(next.state.cursor).toBe(perPage + 5);
        expect(next.say).toBe(`Page 2 of 2. Bar ${Math.floor((perPage + 5) / 4) + 1}, beat 2: E.`);
        expect(apply(state(long, 20), { type: 'page', by: 1 }).state.cursor).toBe(perPage + 10);
        expect(apply(state(long, perPage + 5), { type: 'page', by: -1 }).state.cursor).toBe(5);
        expect(apply(state(long, perPage + 5), { type: 'page', by: 1 })).toEqual({ state: state(long, perPage + 5), at: null, say: 'This is the last page.' });
        expect(apply(state(long, 5), { type: 'page', by: -1 })).toEqual({ state: state(long, 5), at: null, say: 'This is the first page.' });
        // A tune on one page has no next page, wherever the blue box is on it.
        expect(apply(state(crotchets(10), 40), { type: 'page', by: 1 }).state.cursor).toBe(40);
        // From past the end of the tune, a page back still counts the page the blue box is on.
        expect(apply(state(crotchets(10), 200), { type: 'page', by: -1 }).say).toBe('Page 2 of 2. Bar 27, beat 1: empty.');
        // In 3/4 a page holds 90 beats.
        const threes = crotchets(100, { time: 3 });
        expect(apply(state(threes, 2), { type: 'page', by: 1 }).state.cursor).toBe(92);
    });
});

describe('changing a note', () => {
    it('moves the note in the blue box a line or space up or down, leaving the blue box where it is', () => {
        const t = tuneFrom([[0, 2], [2, 1]]);
        const up = apply(state(t, 1), { type: 'shift', by: 1 });
        expect(notesOf(up.state.tune)).toEqual([[0, 2, 1], [2, 1, 2]]);
        expect(up.state.cursor).toBe(1);
        expect(up.at).toBe(1);
        expect(up.say).toBe('E moved up to F in bar 1, beat 1.');
        expect(apply(state(t, 2), { type: 'shift', by: -1 }).say).toBe('G moved down to F in bar 1, beat 3.');
        // One line or space a press, however far it is asked to go.
        expect(notesOf(apply(state(t, 0), { type: 'shift', by: 3 }).state.tune)).toEqual([[0, 2, 1], [2, 1, 2]]);
    });

    it('moves the note just written when the blue box after it is empty', () => {
        const t = tuneFrom([[0, 1], [2, 2]]);
        const r = apply(state(t, 3), { type: 'shift', by: 1 });
        expect(notesOf(r.state.tune)).toEqual([[0, 1, 0], [1, 2, 3]]);
        expect(r.state.cursor).toBe(3);
        // Not one further back: with a gap before the blue box there is nothing to move.
        expect(apply(state(t, 4), { type: 'shift', by: 1 })).toEqual({ state: state(t, 4), at: null, say: 'There is no note in the blue box to move.' });
    });

    it('moves no rest, and nothing past middle C or high C, saying why', () => {
        const t = tuneFrom([[null, 1], [LOWEST_STEP, 1], [HIGHEST_STEP, 1]]);
        expect(apply(state(t, 0), { type: 'shift', by: 1 }).say).toBe('A rest has no pitch to move.');
        expect(apply(state(t, 1), { type: 'shift', by: -1 })).toEqual({ state: state(t, 1), at: null, say: 'C is the lowest note on the board.' });
        expect(apply(state(t, 2), { type: 'shift', by: 1 }).say).toBe('High C is the highest note on the board.');
        expect(apply(state({ ...t, tonic: 50 }, 2), { type: 'shift', by: 1 }).say).toBe('High C sharp is the highest note on the board.');
        expect(apply(state(NEW_TUNE, 0), { type: 'shift', by: 1 }).say).toBe('There is no note in the blue box to move.');
    });

    it('takes out the note in the blue box with Delete, the blue box staying where it is', () => {
        const t = tuneFrom([[0, 1], [2, 3], [4, 1]]);
        const r = apply(state(t, 2), { type: 'clear' });
        expect(notesOf(r.state.tune)).toEqual([[0, 1, 0], [4, 1, 4]]);
        expect(r.state.cursor).toBe(2);
        expect(r.at).toBe(2);
        expect(r.say).toBe('G in bar 1, beat 2 taken out.');
        expect(apply(state(tuneFrom([[null, 1]]), 0), { type: 'clear' }).say).toBe('The rest in bar 1, beat 1 taken out.');
        // A box with nothing written in it is a rest in the bar the tune ends in, and empty in the bar after it.
        expect(apply(state(t, 6), { type: 'clear' })).toEqual({ state: state(t, 6), at: null, say: 'Bar 2, beat 3 is a rest already.' });
        expect(apply(state(t, 8), { type: 'clear' })).toEqual({ state: state(t, 8), at: null, say: 'Bar 3, beat 1 is empty already.' });
    });

    it('takes out the note before the blue box with Backspace, and moves the blue box back to where it began', () => {
        const t = tuneFrom([[0, 1], [2, 3]]);
        const r = apply(state(t, 4), { type: 'back' });
        expect(notesOf(r.state.tune)).toEqual([[0, 1, 0]]);
        expect(r.state.cursor).toBe(1);
        expect(r.at).toBe(4);
        expect(r.say).toBe('G in bar 1, beat 2 taken out.');
        // Before an empty box it only moves back.
        expect(apply(state(t, 6), { type: 'back' })).toEqual({ state: state(t, 5), at: null, say: 'Bar 2, beat 2: empty.' });
        expect(apply(state(t, 0), { type: 'back' })).toEqual({ state: state(t, 0), at: null, say: 'The blue box is on the first beat.' });
    });

    it('refuses to take out a long note whose empty boxes would make the tune too long', () => {
        // 62 crotchets, a semibreve and a minim: 64 notes. Without the semibreve its four boxes are rests: 67.
        const t = tuneFrom([...Array.from({ length: 62 }, () => [0, 1] as [number, number]), [2, 4], [0, 2]]);
        const r = apply(state(t, 63), { type: 'clear' });
        expect(r.at).toBeNull();
        expect(r.state.tune).toBe(t);
        expect(r.say).toContain('this would make 67.');
        expect(apply(state(t, 66), { type: 'back' }).at).toBeNull();
        // Nor the last: while its bar has other notes, its boxes become the rests that fill the bar, two for one here: 65.
        const last = apply(state(t, 66), { type: 'clear' });
        expect(last.at).toBeNull();
        expect(last.say).toContain('this would make 65.');
    });
});

describe('the board\'s settings', () => {
    it('changes the time, keeping each note on its beat', () => {
        const t = crotchets(5);
        const r = apply(state(t, 5), { type: 'time', time: 3 });
        expect(r.state.tune).toEqual({ ...t, time: 3 });
        expect(r.at).toBe(5);
        expect(r.say).toBe('Time: 3 beats a bar.');
        expect(apply(state(t, 5), { type: 'time', time: 4 })).toEqual({ state: state(t, 5), at: null, say: '' });
    });

    it('changes the key, keeping each note on its line or space, and says its key signature', () => {
        const t = crotchets(2);
        const says = STAVE_KEYS.filter((k) => k.tonic !== 60).map((k) => apply(state(t, 2), { type: 'key', tonic: k.tonic }).say);
        expect(says).toEqual(['Key of G: F sharp.', 'Key of D: F sharp and C sharp.', 'Key of F: B flat.', 'Key of B flat: B flat and E flat.']);
        const g = apply(state(t, 2), { type: 'key', tonic: 55 });
        expect(g.state.tune).toEqual({ ...t, tonic: 55 });
        expect(apply(state(g.state.tune, 2), { type: 'key', tonic: 60 }).say).toBe('Key of C: no sharps or flats.');
        // The key it is in, or one the menu does not offer: nothing.
        expect(apply(state(t, 2), { type: 'key', tonic: 60 }).at).toBeNull();
        expect(apply(state(t, 2), { type: 'key', tonic: 62 })).toEqual({ state: state(t, 2), at: null, say: '' });
    });

    it('turns Bell colours and the pitches under the notes on and off', () => {
        const t = crotchets(1);
        const on = apply(state(t, 1), { type: 'colours', on: true });
        expect(on.state.tune.colours).toBe(true);
        expect(on.say).toBe("Bell colours on: each note in its scale point's colour.");
        expect(apply(on.state, { type: 'colours', on: false }).say).toBe('Bell colours off.');
        expect(apply(state(t, 1), { type: 'colours', on: false }).at).toBeNull();
        const off = apply(state(t, 1), { type: 'names', on: false });
        expect(off.state.tune.names).toBe(false);
        expect(off.say).toBe('The pitches are hidden.');
        expect(apply(off.state, { type: 'names', on: true }).say).toBe('The pitches are shown under the notes.');
        expect(apply(state(t, 1), { type: 'names', on: true }).at).toBeNull();
    });

    it('holds each new note for 1 to 4 beats, the note chosen named as it is written, which is not a change to the tune', () => {
        const r = apply(state(NEW_TUNE, 0), { type: 'hold', beats: 2 });
        expect(r).toEqual({ state: state(NEW_TUNE, 0, 2), at: null, say: 'Minim: each new note lasts 2 beats.' });
        expect(apply(r.state, { type: 'hold', beats: 1 }).say).toBe('Crotchet: each new note lasts 1 beat.');
        expect(apply(r.state, { type: 'hold', beats: 3 }).say).toBe('Dotted minim: each new note lasts 3 beats.');
        expect(apply(r.state, { type: 'hold', beats: 4 }).say).toBe('Semibreve: each new note lasts 4 beats.');
        expect(apply(state(NEW_TUNE, 0), { type: 'hold', beats: 9 }).state.hold).toBe(4);
        expect(apply(state(NEW_TUNE, 0, 3), { type: 'hold', beats: 0 }).state.hold).toBe(1);
        expect(apply(state(NEW_TUNE, 0, 2), { type: 'hold', beats: 2 }).say).toBe('');
    });
});

describe('Undo and Redo on the stave', () => {
    it('starts with the blue box after the tune, nothing to undo, and the hold kept between 1 and 4 beats', () => {
        const e = newEditor(crotchets(3), 2);
        expect(e.state).toEqual(state(crotchets(3), 3, 2));
        expect(canUndo(e)).toBe(false);
        expect(canRedo(e)).toBe(false);
        expect(newEditor().state).toEqual(state(NEW_TUNE, 0, 1));
        expect(newEditor(NEW_TUNE, 0).state.hold).toBe(1);
        expect(newEditor(NEW_TUNE, 7).state.hold).toBe(4);
        expect(newEditor(NEW_TUNE, 2.7).state.hold).toBe(2);
    });

    it('keeps each change of the tune, and takes it back with the blue box where it was', () => {
        let e: Editor = newEditor();
        e = act(e, { type: 'pitch', step: 0 }).editor;
        e = act(e, { type: 'hold', beats: 2 }).editor;
        e = act(e, { type: 'pitch', step: 2 }).editor;
        e = act(e, { type: 'move', by: -1 }).editor;
        expect(e.past).toHaveLength(2);
        expect(e.state.cursor).toBe(2);
        const u = undo(e);
        expect(u.say).toBe('Undone: G, held 2 beats, in bar 1, beat 2.');
        expect(notesOf(u.editor.state.tune)).toEqual([[0, 1, 0]]);
        expect(u.editor.state.cursor).toBe(1);
        expect(u.editor.state.hold).toBe(2);
        expect(canRedo(u.editor)).toBe(true);
        const r = redo(u.editor);
        expect(r.say).toBe('Redone: G, held 2 beats, in bar 1, beat 2.');
        expect(notesOf(r.editor.state.tune)).toEqual([[0, 1, 0], [1, 2, 2]]);
        expect(r.editor.state.cursor).toBe(3);
        expect(canRedo(r.editor)).toBe(false);
    });

    it('makes the changes taken back again in the order they were made', () => {
        let e = act(newEditor(), { type: 'pitch', step: 0 }).editor;
        e = act(e, { type: 'pitch', step: 2 }).editor;
        e = undo(undo(e).editor).editor;
        expect(e.state.tune.notes).toEqual([]);
        e = redo(e).editor;
        expect(notesOf(e.state.tune)).toEqual([[0, 1, 0]]);
        e = redo(e).editor;
        expect(notesOf(e.state.tune)).toEqual([[0, 1, 0], [1, 1, 2]]);
    });

    it('puts the blue box back on the box clicked, and back after a note taken out with Backspace', () => {
        let e = newEditor(crotchets(2));
        e = act(e, { type: 'place', index: 9, step: 1 }).editor;
        expect(undo(e).editor.state.cursor).toBe(9);
        e = newEditor(crotchets(3));
        e = act(e, { type: 'back' }).editor;
        expect(e.state.cursor).toBe(2);
        expect(undo(e).editor.state).toEqual(state(crotchets(3), 3));
    });

    it('forgets what was taken back once something new is changed, and keeps no step for a refusal or a move', () => {
        let e = act(newEditor(), { type: 'pitch', step: 0 }).editor;
        e = undo(e).editor;
        expect(canRedo(e)).toBe(true);
        e = act(e, { type: 'move', by: 1 }).editor;
        expect(canRedo(e)).toBe(true);
        e = act(e, { type: 'rest' }).editor;
        expect(canRedo(e)).toBe(false);
        const full = newEditor(crotchets(MAX_EVENTS));
        const refused = act(full, { type: 'pitch', step: 0 });
        expect(refused.editor.past).toHaveLength(0);
        expect(refused.say).toContain(`up to ${MAX_EVENTS} notes and rests`);
    });

    it('takes back settings as it does notes', () => {
        let e = act(newEditor(crotchets(2)), { type: 'key', tonic: 55 }).editor;
        e = act(e, { type: 'colours', on: true }).editor;
        e = act(e, { type: 'time', time: 2 }).editor;
        e = undo(undo(undo(e).editor).editor).editor;
        expect(e.state.tune).toEqual(crotchets(2));
    });

    it(`says when there is nothing to take back or make again, and keeps at most ${UNDO_LIMIT} changes`, () => {
        const e = newEditor();
        expect(undo(e)).toEqual({ editor: e, say: 'There is nothing to undo.' });
        expect(redo(e)).toEqual({ editor: e, say: 'There is nothing to redo.' });
        let many = e;
        for (let i = 0; i < UNDO_LIMIT + 5; i++) many = act(many, { type: 'colours', on: i % 2 === 0 }).editor;
        expect(many.past).toHaveLength(UNDO_LIMIT);
        expect(many.past[0].before.colours).toBe(true);
    });
});

describe('the keys typed on the stave', () => {
    it('write C to B from middle C, Shift+C the C above, whatever Caps Lock is', () => {
        expect(['c', 'd', 'e', 'f', 'g', 'a', 'b'].map((k) => stepOfKey(k, false))).toEqual([-2, -1, 0, 1, 2, 3, 4]);
        expect(stepOfKey('G', false)).toBe(2);
        expect(stepOfKey('C', true)).toBe(HIGHEST_STEP);
    });

    it('write nothing for any other key, or Shift with another pitch', () => {
        for (const k of ['h', 'r', 'Enter', 'ArrowLeft', '', 'cc', '1']) expect(stepOfKey(k, false), k).toBeUndefined();
        expect(stepOfKey('D', true)).toBeUndefined();
    });
});
