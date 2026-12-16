import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BELL_COLOURS, CLEF_PATH, INK, LAYOUT, PANEL, STAFF_STEP, STAVE_NOTES, WORD, contrast, ledgersOf, noteY, strokeOutline, wordColour } from '../../src/notation/stave';
import { CARD_NOTES, NOTATION_RESOURCES, RESOURCE_SETS, resourceSetFor } from '../../src/teach/resource-sets';
import { CARD_FILES } from '../../src/workspace/card-art';

describe('the stave cards', () => {
    it('put each note a half-space above the one before, do on its own ledger line below the stave', () => {
        const ys = STAVE_NOTES.map(noteY);
        for (let i = 1; i < ys.length; i++) expect(ys[i - 1] - ys[i]).toBeCloseTo(LAYOUT.space / 2);
        const bottomLine = LAYOUT.top + 4 * LAYOUT.space;
        expect(noteY('mi')).toBe(bottomLine);
        expect(noteY('sol')).toBe(bottomLine - LAYOUT.space);
        expect(noteY('do-high')).toBe(LAYOUT.top + 1.5 * LAYOUT.space);
        expect(ledgersOf('do')).toEqual([bottomLine + LAYOUT.space]);
        for (const note of STAVE_NOTES.filter((n) => n !== 'do')) expect(ledgersOf(note), note).toEqual([]);
        expect(STAFF_STEP.do).toBe(-2);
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
        // What the board maker draws in the top-right corner, 0.115 of the side in from it: the video's note (0.085 of the
        // side times 3.2 by 2.6) and the board's "4 beats" label (bounded here at 0.45 by 0.15 of the side, wider than it is).
        for (const [w, h] of [[LAYOUT.side * 0.085 * 3.2, LAYOUT.side * 0.085 * 2.6], [LAYOUT.side * 0.45, LAYOUT.side * 0.15]]) {
            const badge = { left: LAYOUT.side * (1 - 0.115) - w, bottom: LAYOUT.side * 0.115 + h };
            expect(top - LAYOUT.line / 2, 'the stave is below the badge').toBeGreaterThan(badge.bottom);
            expect(clefRight, 'the clef is left of the badge').toBeLessThan(badge.left);
            for (const note of STAVE_NOTES) expect(noteY(note) - LAYOUT.note.ry * S, note).toBeGreaterThan(badge.bottom);
        }
        // The lowest note and its ledger line stay clear of the word.
        expect(noteY('do') + LAYOUT.note.ry * S).toBeLessThan(LAYOUT.word.y - LAYOUT.word.size * 0.75);
    });

    it('write each word in its bell\'s colour, darkened only as far as it needs to read at 3.5:1', () => {
        for (const note of STAVE_NOTES) {
            expect(contrast(wordColour(note), PANEL), note).toBeGreaterThanOrEqual(3.5);
            if (contrast(BELL_COLOURS[note], PANEL) >= 3.5) expect(wordColour(note), note).toBe(BELL_COLOURS[note]);
        }
        expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
        expect(contrast(INK, PANEL)).toBeGreaterThan(15);
        expect(WORD['do-high']).toBe('do');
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
        expect(NOTATION_RESOURCES.cards.map((c) => c.id)).toEqual(STAVE_NOTES.map((n) => `staff-${n}`));
        for (const { id } of NOTATION_RESOURCES.cards) {
            const note = id.replace(/^staff-/, '');
            expect(CARD_FILES[id], id).toBeTruthy();
            expect(CARD_FILES[`${id}-bare`], id).toBeTruthy();
            expect(CARD_NOTES[id], id).toEqual(CARD_NOTES[note]);
            for (const file of [`src/teach/cards/${id}.jpg`, `src/teach/cards/${id}-bare.jpg`]) expect(fs.existsSync(file), file).toBe(true);
        }
    });
});
