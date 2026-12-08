import { describe, expect, it } from 'vitest';
import { clampWordBand, levelMaskMode, WORD_BAND_DEFAULT } from '../../src/scaffold';

describe('pure modules load in Node', () => {
    it('reads stage mask modes, with missing entries as blank', () => {
        expect(levelMaskMode(['symbol', 'word'], 1)).toBe('symbol');
        expect(levelMaskMode(['symbol', 'word'], 2)).toBe('word');
        expect(levelMaskMode(['symbol', 'word'], 3)).toBe('blank');
    });

    it('keeps the word band inside its range', () => {
        expect(clampWordBand(WORD_BAND_DEFAULT)).toBe(WORD_BAND_DEFAULT);
        expect(clampWordBand(Number.NaN)).toBe(WORD_BAND_DEFAULT);
    });
});
