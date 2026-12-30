// Whether the lanes can show a board of bells, and the style a video starts in where they can (src/teach/board-lanes.ts).
import { describe, expect, it } from 'vitest';
import { beatsPerLine } from '../../src/lanes/layout';
import { FREE } from '../../src/notation/stave-board';
import { defaultStyle } from '../../src/project';
import { boardInLanes, boardLanes, lanesBook, lanesStart, styleAgain } from '../../src/teach/board-lanes';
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
            expect(fits.read).toEqual(boardOnStave({ tonic: D, events: TUNE }, { keyed: true, colours: true, names: false }));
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
        expect(fits.ok === false && fits.why).toMatch(/^The lanes show the board on the stave\. The key is E, which has four sharps\./);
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
        expect(boardInLanes(PITCH_RESOURCES.id, { tonic: E, events: TUNE }).why).toMatch(/^The lanes show the board on the stave\. The key is E, which has four sharps\./);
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
        expect(styleAgain(conveyor, 'lanes', true)).toEqual({ ...conveyor, presentationMode: 'lanes', sheetMode: true });
    });
    it('it goes back into the lanes style it is owed: Lanes grid taken away comes back as Lanes grid, not as Lanes', () => {
        expect(styleAgain(conveyor, 'lanesGrid', true)).toEqual({ ...conveyor, presentationMode: 'lanesGrid', sheetMode: true });
    });
    it('a conveyor that is owed nothing was chosen, and is kept', () => {
        expect(styleAgain(conveyor, false, true)).toBe(conveyor);
    });
    it('and one owed the lanes stays where they still cannot show its board', () => {
        expect(styleAgain(conveyor, 'lanes', false)).toBe(conveyor);
        expect(styleAgain(conveyor, 'lanesGrid', false)).toBe(conveyor);
        expect(styleAgain(conveyor, false, false)).toBe(conveyor);
    });
    it('a conveyor a round or a canon has been set up on is kept though it is owed the lanes: they draw neither, and it would be gone from the video', () => {
        for (const built of [{ ...conveyor, roundEnabled: true }, { ...conveyor, canonEnabled: true }, { ...conveyor, roundEnabled: true, canonEnabled: true }])
            for (const owed of ['lanes', 'lanesGrid'] as const) expect(styleAgain(built, owed, true), `${built.roundEnabled} ${built.canonEnabled} ${owed}`).toBe(built);
        // With neither on, the marks a round or a canon would use change nothing: only the two switches are read.
        expect(styleAgain({ ...conveyor, roundVoices: 3, canonVoices: 4 }, 'lanes', true).presentationMode).toBe('lanes');
    });
    it('any other style is the person\'s, and is kept whatever is owed and whatever the lanes can show', () => {
        for (const style of [inMode('spotlight'), inMode('sheet'), inMode('lanes'), inMode('lanesGrid')])
            for (const owed of ['lanes', 'lanesGrid', false] as const) for (const now of [true, false]) expect(styleAgain(style, owed, now), `${style.presentationMode} ${owed} ${now}`).toBe(style);
    });
});

describe('lanesBook: what a video is owed of the lanes once it is made, and what its making did to them', () => {
    const CAN = { ok: true, why: '' }, CANNOT = { ok: false, why: 'The lanes show the board on the stave.' }, NOT_FOR_IT = { ok: false, why: '' };
    const inMode = (presentationMode: string) => ({ presentationMode } as { presentationMode: ReturnType<typeof defaultStyle>['presentationMode'] });
    const NOTHING = { owed: false, did: '' };

    it('a video first made is owed Lanes where there is a reason they cannot show its board, and nothing otherwise; nothing is said', () => {
        expect(lanesBook(false, undefined, CANNOT, 'conveyor')).toEqual({ owed: 'lanes', did: '' });
        expect(lanesBook(false, undefined, CAN, 'lanes')).toEqual(NOTHING);
        // Hand signs, written note cards, rhythm cards: the lanes are not for the board, and it is owed nothing.
        expect(lanesBook(false, undefined, NOT_FOR_IT, 'conveyor')).toEqual(NOTHING);
    });
    it('what the video before was owed is forgotten by a video first made: it starts afresh', () => {
        for (const owed of ['lanes', 'lanesGrid'] as const) {
            expect(lanesBook(owed, undefined, CAN, 'lanes')).toEqual(NOTHING);
            expect(lanesBook(owed, undefined, CANNOT, 'conveyor')).toEqual({ owed: 'lanes', did: '' });
        }
    });
    it('a video in a lanes style they can no longer show went, and is owed the style it was in', () => {
        expect(lanesBook(false, inMode('lanes'), CANNOT, 'conveyor')).toEqual({ owed: 'lanes', did: 'went' });
        expect(lanesBook(false, inMode('lanesGrid'), CANNOT, 'conveyor')).toEqual({ owed: 'lanesGrid', did: 'went' });
    });
    it('a video in a lanes style they can still show is owed nothing, and nothing is said', () => {
        for (const style of ['lanes', 'lanesGrid']) expect(lanesBook(false, inMode(style), CAN, style)).toEqual(NOTHING);
    });
    it('a video on the conveyor that is owed them came, where the page shows it in them', () => {
        expect(lanesBook('lanes', inMode('conveyor'), CAN, 'lanes')).toEqual({ owed: false, did: 'came' });
        expect(lanesBook('lanesGrid', inMode('conveyor'), CAN, 'lanesGrid')).toEqual({ owed: false, did: 'came' });
    });
    it('one they still cannot show is owed what it was, and nothing is said again', () => {
        expect(lanesBook('lanes', inMode('conveyor'), CANNOT, 'conveyor')).toEqual({ owed: 'lanes', did: '' });
        expect(lanesBook('lanesGrid', inMode('conveyor'), CANNOT, 'conveyor')).toEqual({ owed: 'lanesGrid', did: '' });
    });
    it('one they could show that is on the conveyor still is the person\'s now (a round or a canon set up on it): it is owed nothing more, and "came" is not said of a video that did not', () => {
        expect(lanesBook('lanes', inMode('conveyor'), CAN, 'conveyor')).toEqual(NOTHING);
        expect(lanesBook('lanesGrid', inMode('conveyor'), CAN, 'conveyor')).toEqual(NOTHING);
        // The same where the page shows nothing to read (no Result view): nothing is said of what cannot be seen.
        expect(lanesBook('lanes', inMode('conveyor'), CAN, undefined)).toEqual(NOTHING);
    });
    it('a conveyor that is owed nothing, and every other style, was chosen: nothing is owed and nothing said, whatever the lanes can show', () => {
        for (const lanes of [CAN, CANNOT, NOT_FOR_IT]) {
            expect(lanesBook(false, inMode('conveyor'), lanes, 'conveyor')).toEqual(NOTHING);
            for (const style of ['spotlight', 'sheet', 'phraseLine', 'nowNext', 'vertical'])
                for (const owed of ['lanes', 'lanesGrid', false] as const) expect(lanesBook(owed, inMode(style), lanes, style), `${style} ${owed}`).toEqual(NOTHING);
        }
    });
    it('whatever it is asked, a video is owed the lanes only while they cannot show its board', () => {
        const styles = ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical', 'lanes', 'lanesGrid'];
        for (const owed of ['lanes', 'lanesGrid', false] as const)
            for (const carried of [undefined, ...styles.map(inMode)])
                for (const shown of [undefined, ...styles])
                    expect(lanesBook(owed, carried, CAN, shown).owed, `${owed} ${carried?.presentationMode} ${shown}`).toBe(false);
    });
});
