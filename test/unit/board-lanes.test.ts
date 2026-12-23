// Whether the lanes can show a board of bells, and the style a video starts in where they can (src/teach/board-lanes.ts).
import { describe, expect, it } from 'vitest';
import { beatsPerLine } from '../../src/lanes/layout';
import { FREE } from '../../src/notation/stave-board';
import { defaultStyle } from '../../src/project';
import { boardInLanes, boardLanes, lanesStart, styleAgain } from '../../src/teach/board-lanes';
import { boardOnStave } from '../../src/teach/board-stave';
import { lanesOfBoard } from '../../src/teach/lanes';
import { HAND_RESOURCES, PITCH_CARD_RESOURCES, PITCH_RESOURCES, RHYTHM_RESOURCES } from '../../src/teach/resource-sets';

const note = (degree: number | null, beats = 1, octave = 0) => ({ id: `n${degree}-${octave}-${beats}`, degree, octave, beats });
/** Do, re, mi, a rest, sol held for two beats, the high do. */
const TUNE = [note(1), note(2), note(3), note(null), note(5, 2), note(1, 1, 1)];
/** Middle C, the D above it, and the E above that: C and D are keys the stave writes, E (four sharps) is not. */
const C = 60, D = 62, E = 64;

describe('boardLanes', () => {
    it('is the board as the stave writes it and as the lanes card it, in the style asked for', () => {
        for (const style of ['lanes', 'lanesGrid'] as const) {
            const fits = boardLanes({ tonic: D, events: TUNE }, style);
            expect(fits.ok).toBe(true);
            if (!fits.ok) return;
            expect(fits.read).toEqual(boardOnStave({ tonic: D, events: TUNE }, { keyed: true, colours: true }));
            expect(fits.lanes).toEqual(lanesOfBoard(TUNE, beatsPerLine(style, FREE)));
            expect(fits.lanes.beats).toBe(7);
        }
    });
    it('says why not where the stave does not write the board\'s key, in the stave\'s own words', () => {
        const fits = boardLanes({ tonic: E, events: TUNE }, 'lanes');
        const read = boardOnStave({ tonic: E, events: TUNE }, { keyed: true, colours: true });
        expect(read.ok).toBe(false);
        expect(fits).toEqual({
            ok: false,
            why: `The lanes show the board on the stave. ${(read as { why: string }).why}`,
            clause: 'which show it on the stave, and the stave here does not write its key',
        });
        expect(fits.ok === false && fits.why).toMatch(/^The lanes show the board on the stave\. Do is on E, /);
    });
    it('says why not where a note lies off the stave, in the stave\'s own words', () => {
        // Do on the G above middle C is not a key a board is offered, and its high do is above the stave's top line.
        const fits = boardLanes({ tonic: 67, events: TUNE }, 'lanes');
        expect(fits.ok === false && fits.why).toMatch(/^The lanes show the board on the stave\. A note of this board lies above what the stave here draws/);
    });
    it('says why not where a note has no bell card', () => {
        // A re above the high do: the stave writes it, and no bell is made for it.
        expect(boardLanes({ tonic: C, events: [note(1), note(2, 1, 1)] }, 'lanes')).toEqual({
            ok: false, why: 'A note of this board has no bell card, so the lanes cannot show it.', clause: 'which have no bell for one of its notes',
        });
    });
});

describe('the style a video starts in', () => {
    it('lanesStart is the app\'s own style in the three lanes, and nothing else of it is changed', () => {
        const start = lanesStart();
        expect(start).toEqual({ ...defaultStyle(), presentationMode: 'lanes', sheetMode: true });
        // A new one each time: a project's style is its own to change.
        expect(lanesStart()).not.toBe(start);
    });
    it('the lanes can show a board of bells the stave can write, and nothing is said', () => {
        expect(boardInLanes(PITCH_RESOURCES.id, { tonic: C, events: TUNE })).toEqual({ ok: true, why: '' });
        expect(boardInLanes(PITCH_RESOURCES.id, { tonic: D, events: TUNE })).toEqual({ ok: true, why: '' });
    });
    it('they cannot show a board of bells in a key the stave does not write, or with a note that has no bell, and say why as the Style panel does', () => {
        for (const music of [{ tonic: E, events: TUNE }, { tonic: C, events: [note(2, 1, 1)] }]) {
            const fits = boardLanes(music, 'lanes');
            expect(fits.ok).toBe(false);
            expect(boardInLanes(PITCH_RESOURCES.id, music)).toEqual({ ok: false, why: (fits as { why: string }).why });
        }
        expect(boardInLanes(PITCH_RESOURCES.id, { tonic: E, events: TUNE }).why).toMatch(/^The lanes show the board on the stave\. Do is on E, a key of four sharps\./);
    });
    it('they are not for hand signs, written note cards or a board with no pitches, whatever its notes, and there is nothing to say', () => {
        expect(boardInLanes(HAND_RESOURCES.id, { tonic: C, events: TUNE })).toEqual({ ok: false, why: '' });
        expect(boardInLanes(PITCH_CARD_RESOURCES.id, { tonic: C, events: TUNE })).toEqual({ ok: false, why: '' });
        expect(boardInLanes(RHYTHM_RESOURCES.id, null)).toEqual({ ok: false, why: '' });
        expect(boardInLanes(PITCH_RESOURCES.id, null)).toEqual({ ok: false, why: '' });
    });
    it('the sets are named as the page names them: the bells are "pitch"', () => {
        expect(PITCH_RESOURCES.id).toBe('pitch');
        expect(new Set([PITCH_RESOURCES.id, HAND_RESOURCES.id, PITCH_CARD_RESOURCES.id, RHYTHM_RESOURCES.id]).size).toBe(4);
    });
});


describe('styleAgain: the style of a video made again', () => {
    const conveyor = { ...defaultStyle(), highlightColor: '#123456' };
    const inMode = (presentationMode: 'lanes' | 'lanesGrid' | 'spotlight' | 'sheet') => ({ ...conveyor, presentationMode, sheetMode: presentationMode !== 'spotlight' });
    it('a video on the conveyor that is owed the lanes goes into them once they can show its board, and nothing else of its style is changed', () => {
        expect(conveyor.presentationMode).toBe('conveyor');
        expect(styleAgain(conveyor, true, true)).toEqual({ ...conveyor, presentationMode: 'lanes', sheetMode: true });
    });
    it('a conveyor that is owed nothing was chosen, and is kept', () => {
        expect(styleAgain(conveyor, false, true)).toBe(conveyor);
    });
    it('and one owed the lanes stays where they still cannot show its board', () => {
        expect(styleAgain(conveyor, true, false)).toBe(conveyor);
        expect(styleAgain(conveyor, false, false)).toBe(conveyor);
    });
    it('any other style is the person\'s, and is kept whatever is owed and whatever the lanes can show', () => {
        for (const style of [inMode('spotlight'), inMode('sheet'), inMode('lanes'), inMode('lanesGrid')])
            for (const owed of [true, false]) for (const now of [true, false]) expect(styleAgain(style, owed, now), `${style.presentationMode} ${owed} ${now}`).toBe(style);
    });
});
