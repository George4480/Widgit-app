// src/images/steps.ts (slice B2, sharper drawing): the sizes a tile's picture is made at, and how a set of them is kept
// within a budget (criterion B2.3: nothing downsized at the default budget; when over it, the largest step down first).

import { describe, expect, it } from 'vitest';
import {
    bytesAtStep, capStep, MAX_PICTURE_SIDE, PICTURE_STEPS, planWithin, sizeAtStep, stepBelow, stepFor,
} from '../../src/images';

describe('picture steps', () => {
    it('start at the box itself and only grow', () => {
        expect(PICTURE_STEPS[0]).toBe(1);
        for (let i = 1; i < PICTURE_STEPS.length; i++) expect(PICTURE_STEPS[i]).toBeGreaterThan(PICTURE_STEPS[i - 1]);
        // No two neighbours more than a quarter apart: a picture is never drawn at less than 80% of the size it was made.
        for (let i = 1; i < PICTURE_STEPS.length; i++) expect(PICTURE_STEPS[i] / PICTURE_STEPS[i - 1]).toBeLessThanOrEqual(1.25 + 1e-9);
    });

    it('a tile drawn at a scale takes the smallest step that covers it', () => {
        expect(stepFor(0.4)).toBe(1);
        expect(stepFor(1)).toBe(1);
        expect(stepFor(1.0000001)).toBe(1);
        expect(stepFor(1.01)).toBe(1.25);
        expect(stepFor(2.28)).toBe(2.5);
        expect(stepFor(2.91)).toBe(3);
        expect(stepFor(3)).toBe(3);
        expect(stepFor(4.6)).toBe(5);
        // Beyond the largest step: the largest.
        expect(stepFor(9)).toBe(PICTURE_STEPS[PICTURE_STEPS.length - 1]);
        expect(stepFor(NaN)).toBe(1);
        expect(stepFor(-2)).toBe(1);
        for (let scale = 0.1; scale < 6; scale += 0.037) {
            const step = stepFor(scale);
            expect(step).toBeGreaterThanOrEqual(scale - 1e-6);
            expect(PICTURE_STEPS.filter((s) => s >= scale - 1e-6 && s < step)).toEqual([]);
        }
    });

    it('a picture at a step is its box times the step, in whole pixels', () => {
        expect(sizeAtStep(246, 319, 1)).toEqual({ width: 246, height: 319 });
        expect(sizeAtStep(246, 319, 2.5)).toEqual({ width: 615, height: 798 });
        expect(sizeAtStep(0.2, 0.2, 1)).toEqual({ width: 1, height: 1 });
        expect(bytesAtStep(246, 319, 2.5)).toBe(615 * 798 * 4);
    });

    it('is capped by the longest side a picture may have, and by what its source holds', () => {
        expect(capStep(3, 246, 319)).toBe(3);
        // 319 × 6 = 1914 fits in 2048; 500 × 6 = 3000 does not, nor 500 × 5, but 500 × 4 does.
        expect(capStep(6, 246, 319)).toBe(6);
        expect(capStep(6, 500, 300)).toBe(4);
        expect(Math.max(500, 300) * capStep(6, 500, 300)).toBeLessThanOrEqual(MAX_PICTURE_SIDE);
        // A picture of 600 px across in a box 246 across holds 2.44 times the box: step 2 at most.
        expect(capStep(3, 246, 319, 600 / 246)).toBe(2);
        // Never below the box itself, even for a source smaller than its box.
        expect(capStep(3, 246, 319, 0.5)).toBe(1);
        expect(capStep(3, 5000, 5000)).toBe(1);
        expect(capStep(0.5, 246, 319)).toBe(1);
    });

    it('the step below a step', () => {
        expect(stepBelow(1)).toBe(1);
        expect(stepBelow(1.25)).toBe(1);
        expect(stepBelow(3)).toBe(2.5);
        expect(stepBelow(6)).toBe(5);
    });
});

describe('a plan within a budget', () => {
    const box = (id: string, step: number, width = 246, height = 319) => ({ id, width, height, step });

    it('makes every picture at the step it is drawn at when they fit, a picture drawn at two steps once at the larger', () => {
        const plan = planWithin([box('a', 1.5), box('b', 3), box('a', 2.5)], 64 * 1024 * 1024);
        expect([...plan.steps]).toEqual([['a', 2.5], ['b', 3]]);
        expect(plan.downsized).toBe(0);
        expect(plan.bytes).toBe(bytesAtStep(246, 319, 2.5) + bytesAtStep(246, 319, 3));
    });

    it('steps the largest down first until they fit, and counts what it downsized', () => {
        const big = box('big', 4, 400, 400);
        const small = box('small', 4, 100, 100);
        const budget = bytesAtStep(400, 400, 3) + bytesAtStep(100, 100, 4);
        const plan = planWithin([small, big], budget);
        expect(plan.steps.get('big')).toBe(3);
        expect(plan.steps.get('small')).toBe(4);
        expect(plan.downsized).toBe(1);
        expect(plan.bytes).toBeLessThanOrEqual(budget);
    });

    it('never goes below step 1, even when nothing fits', () => {
        const plan = planWithin([box('a', 3), box('b', 2)], 10);
        expect([...plan.steps.values()]).toEqual([1, 1]);
        expect(plan.downsized).toBe(2);
    });

    it('is the same whatever order the needs come in', () => {
        const needs = Array.from({ length: 30 }, (_, i) => box(`t${i}`, PICTURE_STEPS[(i * 7) % PICTURE_STEPS.length], 100 + i * 13, 150 + i * 7));
        const budget = 40 * 1024 * 1024;
        const a = planWithin(needs, budget);
        const b = planWithin([...needs].reverse(), budget);
        expect([...a.steps].sort()).toEqual([...b.steps].sort());
        expect(a.bytes).toBeLessThanOrEqual(budget);
        expect(a.downsized).toBeGreaterThan(0);
    });
});
