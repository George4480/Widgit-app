// src/images/steps.ts (slice B2, sharper drawing): the size a tile's picture is made at, and how a set of them is kept
// within a budget (criterion B2.3: nothing downsized at the default budget; when over it, the largest step down first).

import { describe, expect, it } from 'vitest';
import {
    bytesAtScale, capScale, MAX_PAGE_SIDE, MAX_PICTURE_SIDE, PICTURE_STEPS, planWithin, sizeAtScale, stepBelow,
} from '../../src/images';

describe('picture sizes', () => {
    it('a picture at a scale is its box times the scale, in whole pixels', () => {
        expect(sizeAtScale(246, 319, 1)).toEqual({ width: 246, height: 319 });
        expect(sizeAtScale(246, 319, 2.5)).toEqual({ width: 615, height: 798 });
        // The exact scale a frame draws a tile at: the picture is the size it is drawn, to the pixel.
        expect(sizeAtScale(246, 319, 2.9117)).toEqual({ width: 716, height: 929 });
        expect(sizeAtScale(0.2, 0.2, 1)).toEqual({ width: 1, height: 1 });
        expect(bytesAtScale(246, 319, 2.5)).toBe(615 * 798 * 4);
    });

    it('is made at the scale it is drawn, capped by the longest side a picture may have and by what its source holds', () => {
        expect(capScale(2.9117, 246, 319)).toBe(2.9117);
        // 319 × 6 = 1914 fits in 2048; 500 × 6 = 3000 does not: 2048 / 500.
        expect(capScale(6, 246, 319)).toBe(6);
        expect(capScale(6, 500, 300)).toBeCloseTo(MAX_PICTURE_SIDE / 500, 10);
        // A picture of 600 px across in a box 246 across holds 2.44 times the box.
        expect(capScale(3, 246, 319, 600 / 246)).toBeCloseTo(600 / 246, 10);
        // Never below the box itself: drawn smaller, or a source smaller than its box, or a box already too long.
        expect(capScale(0.5, 246, 319)).toBe(1);
        expect(capScale(3, 246, 319, 0.5)).toBe(1);
        expect(capScale(3, 5000, 5000)).toBe(1);
        expect(capScale(NaN, 246, 319)).toBe(1);
        // A page in Follow the sheet may be longer: an A4 page at twice its size in points, 1190 by 1684, at 1.75 to fill a 1080p frame's width.
        expect(capScale(1.75, 1190, 1684)).toBeCloseTo(MAX_PICTURE_SIDE / 1684, 10);
        expect(capScale(1.75, 1190, 1684, Infinity, MAX_PAGE_SIDE)).toBe(1.75);
    });

    it('steps down a step at a time, never below 1, and the steps are never more than a quarter apart', () => {
        expect(PICTURE_STEPS[0]).toBe(1);
        for (let i = 1; i < PICTURE_STEPS.length; i++) {
            expect(PICTURE_STEPS[i]).toBeGreaterThan(PICTURE_STEPS[i - 1]);
            expect(PICTURE_STEPS[i] / PICTURE_STEPS[i - 1]).toBeLessThanOrEqual(1.25 + 1e-9);
        }
        expect(stepBelow(1)).toBe(1);
        expect(stepBelow(1.25)).toBe(1);
        expect(stepBelow(2.9117)).toBe(2.5);
        expect(stepBelow(3)).toBe(2.5);
        expect(stepBelow(6)).toBe(5);
        expect(stepBelow(9)).toBe(6);
    });
});

describe('a plan within a budget', () => {
    const box = (id: string, scale: number, width = 246, height = 319) => ({ id, width, height, scale });

    it('makes every picture at the scale it is drawn when they fit, a picture drawn at two scales once at the larger', () => {
        const plan = planWithin([box('a', 1.5), box('b', 2.9117), box('a', 2.5)], 64 * 1024 * 1024);
        expect([...plan.scales]).toEqual([['a', 2.5], ['b', 2.9117]]);
        expect(plan.downsized).toBe(0);
        expect(plan.bytes).toBe(bytesAtScale(246, 319, 2.5) + bytesAtScale(246, 319, 2.9117));
    });

    it('steps the largest down first until they fit, and counts what it downsized', () => {
        const big = box('big', 4, 400, 400);
        const small = box('small', 4, 100, 100);
        const budget = bytesAtScale(400, 400, 3.5) + bytesAtScale(100, 100, 4);
        const plan = planWithin([small, big], budget);
        expect(plan.scales.get('big')).toBe(3.5);
        expect(plan.scales.get('small')).toBe(4);
        expect(plan.downsized).toBe(1);
        expect(plan.bytes).toBeLessThanOrEqual(budget);
    });

    it('never goes below 1, even when nothing fits', () => {
        const plan = planWithin([box('a', 3), box('b', 2)], 10);
        expect([...plan.scales.values()]).toEqual([1, 1]);
        expect(plan.downsized).toBe(2);
    });

    it('is the same whatever order the needs come in', () => {
        const needs = Array.from({ length: 30 }, (_, i) => box(`t${i}`, 1 + ((i * 7) % 11) * 0.37, 100 + i * 13, 150 + i * 7));
        const budget = 40 * 1024 * 1024;
        const a = planWithin(needs, budget);
        const b = planWithin([...needs].reverse(), budget);
        expect([...a.scales].sort()).toEqual([...b.scales].sort());
        expect(a.bytes).toBeLessThanOrEqual(budget);
        expect(a.downsized).toBeGreaterThan(0);
    });
});
