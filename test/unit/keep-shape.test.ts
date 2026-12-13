// The arithmetic behind "Keep picture shape" (src/geometry/keep-shape.ts).
import { describe, expect, it } from 'vitest';
import { fitInside, resizeKeepingRatio, type Box } from '../../src/geometry/keep-shape';

/** A small seeded generator, so the property runs are the same every time. */
function rng(seed: number) {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const SHAPES = [3, 1, 1 / 3, 4 / 3, 0.75, 16 / 9, 0.37, 2.9];

describe('fitInside', () => {
    it('puts a wide picture across a square box, centred', () => {
        expect(fitInside({ x: 10, y: 20, width: 100, height: 100 }, 2)).toEqual({ x: 10, y: 45, width: 100, height: 50 });
    });
    it('puts a tall picture down a square box, centred', () => {
        expect(fitInside({ x: 10, y: 20, width: 100, height: 100 }, 0.5)).toEqual({ x: 35, y: 20, width: 50, height: 100 });
    });
    it('leaves a box that already has the shape as it is', () => {
        expect(fitInside({ x: 1, y: 2, width: 80, height: 40 }, 2)).toEqual({ x: 1, y: 2, width: 80, height: 40 });
    });
    it('gives the picture\'s shape, inside the box, touching it on at least one side, for any box and shape', () => {
        const r = rng(7);
        for (let i = 0; i < 2000; i++) {
            const box: Box = { x: r() * 500, y: r() * 500, width: 10 + r() * 400, height: 10 + r() * 400 };
            const ratio = SHAPES[i % SHAPES.length] * (0.5 + r());
            const f = fitInside(box, ratio);
            expect(f.width / f.height).toBeCloseTo(ratio, 9);
            expect(f.x).toBeGreaterThanOrEqual(box.x - 1e-9);
            expect(f.y).toBeGreaterThanOrEqual(box.y - 1e-9);
            expect(f.x + f.width).toBeLessThanOrEqual(box.x + box.width + 1e-9);
            expect(f.y + f.height).toBeLessThanOrEqual(box.y + box.height + 1e-9);
            const touches = Math.abs(f.width - box.width) < 1e-9 || Math.abs(f.height - box.height) < 1e-9;
            expect(touches).toBe(true);
            // centred
            expect(f.x - box.x).toBeCloseTo(box.x + box.width - (f.x + f.width), 9);
            expect(f.y - box.y).toBeCloseTo(box.y + box.height - (f.y + f.height), 9);
        }
    });
    it('leaves the box alone when the shape is not a positive number', () => {
        const box = { x: 1, y: 2, width: 30, height: 40 };
        for (const bad of [0, -1, NaN, Infinity]) expect(fitInside(box, bad)).toEqual(box);
    });
});

describe('resizeKeepingRatio', () => {
    it('follows the horizontal drag when it is the larger one, and keeps the corner and the shape', () => {
        expect(resizeKeepingRatio({ x: 5, y: 6, width: 100, height: 50 }, 40, 2, 2, 10)).toEqual({ x: 5, y: 6, width: 140, height: 70 });
    });
    it('follows the vertical drag when it is the larger one', () => {
        expect(resizeKeepingRatio({ x: 5, y: 6, width: 100, height: 50 }, 2, 25, 2, 10)).toEqual({ x: 5, y: 6, width: 150, height: 75 });
    });
    it('shrinks the same way', () => {
        expect(resizeKeepingRatio({ x: 0, y: 0, width: 100, height: 50 }, -50, 0, 2, 10)).toEqual({ x: 0, y: 0, width: 50, height: 25 });
    });
    it('never lets either side go below the minimum', () => {
        const wide = resizeKeepingRatio({ x: 0, y: 0, width: 100, height: 10 }, -500, 0, 10, 10);
        expect(wide.height).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(wide.width).toBeGreaterThanOrEqual(10 - 1e-9);
        const tall = resizeKeepingRatio({ x: 0, y: 0, width: 10, height: 100 }, -500, -500, 0.1, 10);
        expect(tall.width).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(tall.height).toBeGreaterThanOrEqual(10 - 1e-9);
    });
    it('keeps the picture\'s shape within a tenth of a pixel over a long seeded run of drags, and never goes below 10', () => {
        for (const ratio of SHAPES) {
            const r = rng(Math.round(ratio * 1000));
            let box: Box = { x: 3, y: 4, width: 120, height: 120 / ratio };
            for (let i = 0; i < 300; i++) {
                box = resizeKeepingRatio(box, (r() - 0.5) * 60, (r() - 0.5) * 60, ratio, 10);
                expect(box.width).toBeGreaterThanOrEqual(10 - 1e-9);
                expect(box.height).toBeGreaterThanOrEqual(10 - 1e-9);
                expect(Math.abs(box.width - box.height * ratio)).toBeLessThan(0.1);
                expect(box.x).toBe(3);
                expect(box.y).toBe(4);
            }
        }
    });
    it('resizes freely, with the same minimum, when the shape is not a positive number', () => {
        expect(resizeKeepingRatio({ x: 0, y: 0, width: 50, height: 50 }, 20, -45, NaN, 10)).toEqual({ x: 0, y: 0, width: 70, height: 10 });
    });
});
