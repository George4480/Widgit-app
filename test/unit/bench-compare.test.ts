// The rule npm run bench -- --compare applies to each measure
// (scripts/lib/compare.mjs). Rounds marked with a measure's name are Release
// 0's own, from its two recordings of bench/baseline.json, so their noise is
// real. The others are made up, or scaled from those, each to show one property
// of the rule.

import { describe, expect, it } from 'vitest';
import { changeText, judge, pWorse, runOrder, THRESHOLD, type Measure } from '../../scripts/lib/compare.mjs';

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const ms = (runs: number[]): Measure => ({ value: median(runs), runs, better: 'lower', noise: 0.25 });
const p95 = (runs: number[]): Measure => ({ ...ms(runs), maxChange: 0.5 });
const share = (runs: number[]): Measure => ({ value: median(runs), runs, better: 'higher', noise: 0.02, maxLoss: 0.02 });

/** What --compare did before: more than 20% worse, and by more than the noise. */
const medianOnly = (ref: Measure, here: Measure) => {
    const loss = here.better === 'lower' ? here.value - ref.value : ref.value - here.value;
    return loss / Math.abs(ref.value) > THRESHOLD && loss > here.noise;
};

/** Every way of splitting six rounds into a ref and a build of three each. */
function* splits(six: number[]): Generator<[number[], number[]]> {
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) {
        yield [[six[a], six[b], six[c]], six.filter((_, i) => i !== a && i !== b && i !== c)];
    }
}

describe('bench --compare', () => {
    it('does not fail a noisy measure on one slow round', () => {
        // draw-1080p-sheet-p95's rounds from Release 0's first recording, at the
        // default 20% limit, against rounds of the same spread whose median
        // happens to land 26% higher.
        const ref = ms([16.715, 13.705, 28.065]);
        const here = ms([13.705, 28.065, 21.0]);
        expect(medianOnly(ref, here), 'the median alone would fail it').toBe(true);
        expect(judge(ref, here)).toMatchObject({ regressed: false });
    });

    it('fails a measure that is worse by more than 20% in every round', () => {
        const ref = ms([25214.9, 22443.3, 21423.5]); // fast-export-720p
        const here = ms(ref.runs.map((v) => v * 1.3));
        const result = judge(ref, here);
        expect(result.regressed).toBe(true);
        expect(result.change).toBeCloseTo(0.3, 6);
        expect(result.p).toBe(0.05);
    });

    it('needs every round worse than every round of the ref, with three rounds each', () => {
        // A median 38% worse, but one round of this build is faster than one of the ref's.
        expect(pWorse([100, 101, 102], [101.5, 140, 141], 'lower')).toBe(0.1);
        expect(judge(ms([100, 101, 102]), ms([101.5, 140, 141])).regressed).toBe(false);
        expect(judge(ms([100, 101, 102]), ms([102.5, 140, 141])).regressed).toBe(true);
    });

    it('counts a tie as half a worse pair', () => {
        // Twice as slow in the median, but one round equals the ref's slowest,
        // so not every round is worse.
        expect(pWorse([1, 2, 3], [3, 4, 5], 'lower')).toBe(0.1);
        expect(judge(ms([1, 2, 3]), ms([3, 4, 5])).regressed).toBe(false);
        // Above, a tie's score can't change p: both splits that score as high
        // hold the tie. Here it does: scored as no worse pair, a tie would give
        // 9/70, and as a whole worse pair 18/70.
        expect(pWorse([1, 1, 2, 4], [2, 3, 3, 3], 'lower')).toBeCloseTo(15 / 70, 12);
    });

    it('lets more rounds show a change despite some overlap', () => {
        // Five rounds each, one of the ref's slower than one of this build's:
        // 24 of the 25 pairs worse, which 2 of the 252 splits match or beat.
        const ref = ms([100, 101, 102, 103, 130]);
        const here = ms([125, 131, 132, 133, 134]);
        expect(pWorse(ref.runs, here.runs, 'lower')).toBeCloseTo(2 / 252, 12);
        expect(judge(ref, here).regressed).toBe(true);
    });

    it('can never fail with two rounds a side', () => {
        expect(pWorse([1, 1.1], [10, 11], 'lower')).toBeCloseTo(1 / 6, 12);
        expect(judge(ms([1, 1.1]), ms([10, 11])).regressed).toBe(false);
    });

    it('does not fail a change of 20% or less, even in every round', () => {
        const ref = ms([25214.9, 22443.3, 21423.5]); // fast-export-720p
        expect(judge(ref, ms(ref.runs.map((v) => v * 1.19))).regressed).toBe(false);
        // Exactly 20%: 1.68 - 1.4 comes out as 0.28, a hair above 0.2 * 1.4.
        expect(1.68 - 1.4 > 0.2 * 1.4, 'the rounding this guards against').toBe(true);
        expect(judge(ms([1.4, 1.4, 1.4]), ms([1.68, 1.68, 1.68])).regressed).toBe(false);
        expect(judge(ms([1.4, 1.4, 1.4]), ms([1.69, 1.69, 1.69])).regressed).toBe(true);
    });

    it('does not fail a change within the noise floor', () => {
        // A 0.4 ms draw taking 0.6 ms in every round: 50% worse, but by less
        // than 0.25 ms.
        expect(judge(ms([0.4, 0.41, 0.39]), ms([0.6, 0.61, 0.59])).regressed).toBe(false);
        // Exactly the noise floor: 0.54 - 0.29 comes out a hair above 0.25.
        expect(0.54 - 0.29 > 0.25, 'the rounding this guards against').toBe(true);
        expect(judge(ms([0.29, 0.29, 0.29]), ms([0.54, 0.54, 0.54])).regressed).toBe(false);
        expect(judge(ms([0.29, 0.29, 0.29]), ms([0.55, 0.55, 0.55])).regressed).toBe(true);
    });

    it('judges a rise from a median of 0 by the noise floor and the rounds, and says so', () => {
        // Any rise is more than 20% of 0, so a draw that took 0 ms and now
        // takes 0.4 ms in every round fails; one that takes 0.2 ms doesn't.
        const zero = ms([0, 0, 0]);
        const risen = judge(zero, ms([0.4, 0.4, 0.5]));
        expect(risen).toMatchObject({ regressed: true, change: null });
        expect(changeText(risen)).toBe('– worse');
        expect(judge(zero, ms([0.2, 0.2, 0.2])).regressed).toBe(false);
        expect(judge(zero, zero)).toMatchObject({ regressed: false, change: 0 });
    });

    it('labels the change by its direction', () => {
        const ref = ms([100, 100, 100]);
        expect(changeText(judge(ref, ms([130, 130, 130])))).toBe('+30.0% worse');
        expect(changeText(judge(ref, ms([90, 90, 90])))).toBe('-10.0% better');
        expect(changeText(judge(ref, ref))).toBe('0.0% same');
        expect(changeText(judge(share([0.9, 0.9, 0.9]), share([0.99, 0.99, 0.99])))).toBe('-10.0% better');
    });

    it('holds a draw p95 to 50%: unchanged code fails at 20%, but not at 50%', () => {
        // The six rounds of the three p95s that a 20% limit fails in some split,
        // even with the rank test, first recording then second: the same code,
        // split every way into two builds.
        const rounds: Record<string, number[]> = {
            'draw-1080p-sheet-p95': [16.715, 13.705, 28.065, 12.3, 13.51, 12.005],
            'draw-360p-sheet-p95': [2.4, 2.8, 2.5, 2, 2.105, 1.8],
            'draw-360p-spotlight-p95': [3.605, 2.2, 1.9, 1.9, 2.1, 2.5],
        };
        for (const [name, six] of Object.entries(rounds)) {
            let at20 = 0;
            for (const [ref, here] of splits(six)) {
                if (judge(ms(ref), ms(here)).regressed) at20++;
                expect(judge(p95(ref), p95(here)).regressed, `${name}: ${ref} against ${here}`).toBe(false);
            }
            expect(at20, `${name} fails at 20% in some split`).toBeGreaterThan(0);
        }
        // A doubling, in every round, still fails.
        const ref = p95([12.3, 13.51, 12.005]);
        expect(judge(ref, p95(ref.runs.map((v) => v * 2))).regressed).toBe(true);
    });

    it('limits the frames captured by how far they drop, not by 20%', () => {
        const ref = share([0.9922, 0.9989, 0.9989]); // realtime-frames-captured
        const dropped = share([0.97, 0.968, 0.972]); // about 26 of 900 frames lost
        expect(medianOnly(ref, dropped), 'a 20% limit would let it pass').toBe(false);
        expect(judge(ref, dropped).regressed).toBe(true);
        expect(judge(ref, share([0.99, 0.989, 0.991])).regressed, 'a drop under 0.02').toBe(false);
    });

    it('runs the ref, then this tree, in every round', () => {
        const order = runOrder(4);
        expect(order.map((r) => `${r.who}${r.round}`)).toEqual(['ref1', 'here1', 'ref2', 'here2', 'ref3', 'here3', 'ref4', 'here4']);
        // So any two runs in a row are one of each build: a burst of other work
        // over two runs slows one round of each, never two of one.
        for (let i = 1; i < order.length; i++) expect(order[i].who).not.toBe(order[i - 1].who);
    });

    it('never fails an improvement', () => {
        const ref = ms([25214.9, 22443.3, 21423.5]); // fast-export-720p
        const result = judge(ref, ms(ref.runs.map((v) => v * 0.5)));
        expect(result.regressed).toBe(false);
        expect(result.change).toBeLessThan(0);
        expect(judge(share([0.95, 0.95, 0.95]), share([0.999, 0.999, 0.999])).regressed).toBe(false);
    });
});
