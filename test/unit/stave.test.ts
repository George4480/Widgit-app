import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLEF_PATH, INK, LAYOUT, MIDI, PANEL, PITCH, PITCH_NAME, PITCH_PLATE, PLATE, STAFF_STEP, STAVE_NOTES, contrast, isStaveNote, ledgersOf, noteY, strokeOutline } from '../../src/notation/stave';
import { CARD_NOTES, CARD_PITCHES, NOTATION_RESOURCES, PITCH_CARD_RESOURCES, RESOURCE_SETS, resourceSetFor } from '../../src/teach/resource-sets';
import { levelsOf } from '../../src/exercises/model';
import { CARD_FILES } from '../../src/workspace/card-art';

describe('the stave cards', () => {
    it('put each note a half-space above the one before, middle C on its own ledger line below the stave', () => {
        const ys = STAVE_NOTES.map(noteY);
        for (let i = 1; i < ys.length; i++) expect(ys[i - 1] - ys[i]).toBeCloseTo(LAYOUT.space / 2);
        const bottomLine = LAYOUT.top + 4 * LAYOUT.space;
        expect(noteY('e4')).toBe(bottomLine);
        expect(noteY('g4')).toBe(bottomLine - LAYOUT.space);
        expect(noteY('c5')).toBe(LAYOUT.top + 1.5 * LAYOUT.space);
        expect(ledgersOf('c4')).toEqual([bottomLine + LAYOUT.space]);
        for (const note of STAVE_NOTES.filter((n) => n !== 'c4')) expect(ledgersOf(note), note).toEqual([]);
        expect(STAFF_STEP.c4).toBe(-2);
    });

    it('keep the clef, the note and the word inside the panel, and the band above the stave free for the length', () => {
        const { panel, space: S, top } = LAYOUT;
        const clefYs = [...CLEF_PATH.matchAll(/-?\d+\.\d+ (-?\d+\.\d+)/g)].map((m) => top + Number(m[1]) * S);
        const clefXs = [...CLEF_PATH.matchAll(/(-?\d+\.\d+) -?\d+\.\d+/g)].map((m) => LAYOUT.clefX + Number(m[1]) * S);
        expect(Math.min(...clefYs)).toBeGreaterThan(panel.y + panel.edge);
        expect(Math.max(...clefYs)).toBeLessThan(LAYOUT.word.y - LAYOUT.word.size * 0.8);
        expect(Math.min(...clefXs)).toBeGreaterThan(panel.x + panel.edge);
        const clefRight = Math.max(...clefXs);
        expect(clefRight).toBeLessThan(LAYOUT.noteX - LAYOUT.note.rx * S);
        // What the board maker draws in the top-right corner, 0.115 of the side in from it: the video's note badge (0.2 of
        // the side square) and the board's "4 beats" label (bounded here at 0.45 by 0.15 of the side, wider than it is).
        for (const [w, h] of [[LAYOUT.side * 0.2, LAYOUT.side * 0.2], [LAYOUT.side * 0.45, LAYOUT.side * 0.15]]) {
            const badge = { left: LAYOUT.side * (1 - 0.115) - w, bottom: LAYOUT.side * 0.115 + h };
            expect(top - LAYOUT.line / 2, 'the stave is below the badge').toBeGreaterThan(badge.bottom);
            expect(clefRight, 'the clef is left of the badge').toBeLessThan(badge.left);
            for (const note of STAVE_NOTES) expect(noteY(note) - LAYOUT.note.ry * S, note).toBeGreaterThan(badge.bottom);
        }
        // The lowest note and its ledger line stay clear of the word.
        expect(noteY('c4') + LAYOUT.note.ry * S).toBeLessThan(LAYOUT.word.y - LAYOUT.word.size * 0.75);
    });

    it('name each note by its pitch (a note on the stave is a fixed pitch), written in ink', () => {
        expect(STAVE_NOTES.map((n) => PITCH[n]).join('')).toBe('CDEFGABC');
        // Both Cs are "C" on their cards; their names tell them apart (for a screen reader, and in "Not yet: it is High C").
        expect(PITCH_NAME.c4).toBe('C');
        expect(PITCH_NAME.c5).toBe('High C');
        expect(new Set(Object.values(PITCH_NAME)).size).toBe(STAVE_NOTES.length);
        expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
        expect(contrast(INK, PANEL)).toBeGreaterThan(15);
        // A pitch card is told from a stave card by its plate.
        expect(PITCH_PLATE).not.toBe(PLATE);
    });

    it('draw the clef as one closed outline of finite points', () => {
        expect(CLEF_PATH.startsWith('M')).toBe(true);
        expect(CLEF_PATH.endsWith('Z')).toBe(true);
        expect([...CLEF_PATH.matchAll(/-?\d+\.\d+/g)].every((m) => Number.isFinite(Number(m[0])))).toBe(true);
        // A straight line of even width is a rectangle round it.
        const box = strokeOutline([[0, 0], [10, 0]], [2, 2], 2);
        const ys = [...box.matchAll(/-?\d+\.\d+ (-?\d+\.\d+)/g)].map((m) => Number(m[1]));
        expect(Math.max(...ys)).toBeCloseTo(1);
        expect(Math.min(...ys)).toBeCloseTo(-1);
    });

    it('are a board maker of their own, held like the bells, each card with a picture, a bare picture and a note', () => {
        expect(resourceSetFor('notation')).toBe(NOTATION_RESOURCES);
        expect(RESOURCE_SETS).toContain(NOTATION_RESOURCES);
        expect(NOTATION_RESOURCES.timing).toBe('held');
        expect(NOTATION_RESOURCES.badge).toBe('top-right');
        expect(NOTATION_RESOURCES.bareLabel).toBe('Show the pitch');
        expect(NOTATION_RESOURCES.cards.map((c) => c.id)).toEqual(STAVE_NOTES.map((n) => `staff-${n}`));
        // Named by their pitches, never by solfa, and black: do is scale point 1 wherever the key puts it, not C.
        expect(NOTATION_RESOURCES.cards.map((c) => c.name)).toEqual(STAVE_NOTES.map((n) => PITCH_NAME[n]));
        for (const card of NOTATION_RESOURCES.cards) expect(`${card.name} ${card.says}`, card.id).not.toMatch(/\b(do|re|mi|fa|sol|la|ti)\b/i);
        for (const { id } of NOTATION_RESOURCES.cards) {
            const note = id.replace(/^staff-/, '');
            expect(isStaveNote(note), id).toBe(true);
            expect(CARD_PITCHES[id], `${id} sounds at its pitch`).toBe(MIDI[note as keyof typeof MIDI]);
            expect(Object.hasOwn(CARD_NOTES, id), `${id} is no scale point`).toBe(false);
            const others = Object.keys(CARD_FILES).filter((k) => k.startsWith(`${id}-`) && !NOTATION_RESOURCES.cards.some((c) => k === c.id || k === `${c.id}-bare`));
            expect(others, `${id}: no other picture, a coloured one least of all`).toEqual([]);
            for (const variant of ['', '-bare']) {
                expect(CARD_FILES[`${id}${variant}`], `${id}${variant}`).toBeTruthy();
                expect(fs.existsSync(`src/teach/cards/${id}${variant}.jpg`), `${id}${variant}`).toBe(true);
            }
        }
    });

    it('the written note cards are a board maker of their own, no longer paired with the stave cards (Notation is written on the stave): C to High C, held, each with its picture', () => {
        expect(resourceSetFor('pitches')).toBe(PITCH_CARD_RESOURCES);
        expect(RESOURCE_SETS).toContain(PITCH_CARD_RESOURCES);
        expect(PITCH_CARD_RESOURCES.timing).toBe('held');
        expect(PITCH_CARD_RESOURCES.title).toBe('Written note cards');
        // What a saved board names is as it was, so one made before they were renamed still opens here.
        expect([PITCH_CARD_RESOURCES.id, PITCH_CARD_RESOURCES.boardTitle]).toEqual(['pitches', 'My Pitch card board']);
        expect(PITCH_CARD_RESOURCES.cards.map((c) => c.id)).toEqual(STAVE_NOTES.map((n) => `pitch-${n}`));
        expect(PITCH_CARD_RESOURCES.cards.map((c) => c.name)).toEqual(STAVE_NOTES.map((n) => PITCH_NAME[n]));
        // Neither offers the other by a switch: Notation's Create is the stave, and its cards only reopen old boards.
        // The written note cards are one of Pitch's three kinds instead.
        expect(NOTATION_RESOURCES.others).toBeUndefined();
        expect(PITCH_CARD_RESOURCES.others).toEqual(['pitch', 'handsigns']);
        expect([NOTATION_RESOURCES.kind, PITCH_CARD_RESOURCES.kind]).toEqual(['Stave cards', 'Written note cards']);
        for (const { id } of PITCH_CARD_RESOURCES.cards) {
            expect(CARD_PITCHES[id], `${id} sounds at its pitch`).toBe(MIDI[id.replace(/^pitch-/, '') as keyof typeof MIDI]);
            expect(Object.hasOwn(CARD_NOTES, id), `${id} is no scale point`).toBe(false);
            expect(CARD_FILES[id], id).toBeTruthy();
            expect(fs.existsSync(`src/teach/cards/${id}.jpg`), id).toBe(true);
        }
    });
});

describe('Notation is filed by pitch, never by solfa (the owner, 18 December: "Solfege shouldn\'t be assigned to a specific pitch anywhere")', () => {
    const SOLFA = /(^|[^a-z])(do|re|mi|fa|sol|la|ti)([^a-z]|$)/i;

    it('the stave\'s notes are c4 (middle C) to c5, each with its pitch as a MIDI note, a semitone or a tone apart as the C major scale is', () => {
        expect(STAVE_NOTES).toEqual(['c4', 'd4', 'e4', 'f4', 'g4', 'a4', 'b4', 'c5']);
        expect(STAVE_NOTES.map((n) => MIDI[n])).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
        for (const n of STAVE_NOTES) expect(isStaveNote(n), n).toBe(true);
        for (const id of ['do', 'sol', 'do-high', 'staff-c4', '']) expect(isStaveNote(id), id).toBe(false);
    });

    it('no stave note, Notation card, card file or Notation level is named by a solfa syllable', () => {
        const ids = [
            ...STAVE_NOTES,
            ...NOTATION_RESOURCES.cards.map((c) => c.id), ...PITCH_CARD_RESOURCES.cards.map((c) => c.id),
            ...Object.keys(CARD_PITCHES),
            ...Object.keys(CARD_FILES).filter((k) => /^(staff|pitch)-/.test(k)),
            ...fs.readdirSync('src/teach/cards').filter((f) => /^(staff|pitch)-/.test(f)),
            ...(['perception', 'dictation', 'reading'] as const).flatMap((kind) => levelsOf('notation', kind, 'stave').flatMap((l) => l.cards)),
            ...(['perception', 'dictation', 'reading'] as const).flatMap((kind) => levelsOf('notation', kind, 'pitches').flatMap((l) => l.cards)),
        ];
        expect(ids.length).toBeGreaterThan(80);
        for (const id of ids) expect(id, id).not.toMatch(SOLFA);
    });

    it('the stave and pitch cards are the Notation cards in the pitch table, and nothing else is', () => {
        expect(Object.keys(CARD_PITCHES).sort()).toEqual([...NOTATION_RESOURCES.cards, ...PITCH_CARD_RESOURCES.cards].map((c) => c.id).sort());
        // The scale points (bells, hand signs) are another table: a card is one or the other, never both.
        for (const id of Object.keys(CARD_PITCHES)) expect(Object.hasOwn(CARD_NOTES, id), id).toBe(false);
    });
});
