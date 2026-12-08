// The pure parts of src/scaffold.ts: which mask a stage uses, how 'alternate'
// settles per tile, which tiles a stage hides, and the word-band limits.
// Drawing (drawContentMask, tileMaskColor) needs a canvas and is checked on the
// harness page (test/e2e/harness.spec.ts).
import { describe, expect, it } from 'vitest';
import {
    clampWordBand, isMasked, levelMaskMode, resolveMaskMode,
    WORD_BAND_DEFAULT, WORD_BAND_MAX, WORD_BAND_MIN,
} from '../../src/scaffold';

describe('levelMaskMode', () => {
    it('reads each 1-based level from the list', () => {
        const modes = ['symbol', 'word', 'alternate', 'blank'] as const;
        expect([1, 2, 3, 4].map((l) => levelMaskMode([...modes], l))).toEqual(['symbol', 'word', 'alternate', 'blank']);
    });

    it('falls back to blank for levels with nothing recorded, as projects saved before mask modes did', () => {
        expect(levelMaskMode(undefined, 1)).toBe('blank');
        expect(levelMaskMode([], 2)).toBe('blank');
        expect(levelMaskMode(['symbol'], 2)).toBe('blank');
        expect(levelMaskMode(['bogus' as any], 1)).toBe('blank');
        expect(levelMaskMode(['symbol'], 0)).toBe('blank');
    });
});

describe('resolveMaskMode', () => {
    it('keeps concrete modes', () => {
        for (const m of ['blank', 'symbol', 'word'] as const) expect(resolveMaskMode(m, 7)).toBe(m);
    });

    it('alternates along the reading order: even positions keep the picture, odd ones the word', () => {
        expect([0, 1, 2, 3, 4].map((i) => resolveMaskMode('alternate', i))).toEqual(['symbol', 'word', 'symbol', 'word', 'symbol']);
    });
});

describe('isMasked', () => {
    it('hides a tile from its stage on, cumulatively', () => {
        expect([0, 1, 2, 3].map((active) => isMasked(2, active))).toEqual([false, false, true, true]);
    });

    it('never hides unassigned tiles', () => {
        for (const level of [undefined, 0, -1]) {
            expect([0, 1, 5].map((active) => isMasked(level, active))).toEqual([false, false, false]);
        }
    });
});

describe('clampWordBand', () => {
    it('keeps the band between its limits', () => {
        expect([0.1, 0.15, 0.3, 0.5, 0.9].map(clampWordBand)).toEqual([WORD_BAND_MIN, 0.15, 0.3, 0.5, WORD_BAND_MAX]);
        expect([WORD_BAND_MIN, WORD_BAND_DEFAULT, WORD_BAND_MAX]).toEqual([0.15, 0.3, 0.5]);
    });

    it('uses the default for values that are not a positive number', () => {
        expect([0, -0.2, NaN, Infinity].map(clampWordBand)).toEqual([0.3, 0.3, 0.3, 0.3]);
    });
});
