// The rule npm run bench -- --compare applies to each measure (test/README.md,
// "Benchmarks"). Pure, so a unit test checks it (test/unit/bench-compare.test.ts).

/** A median more than this share worse than the ref's can fail, unless the measure sets its own `maxChange`. */
export const THRESHOLD = 0.2;

/** Rounds this far apart count as a real change when unchanged code would put them so at most this often. */
export const ALPHA = 0.05;

/** The most rounds a side: pWorse goes through every split of the rounds, which grows fast. */
export const MAX_ROUNDS = 10;

/**
 * The order of the measured runs: in every round the ref, then this tree. The
 * two builds strictly alternate, so neither runs twice in a row, and a burst of
 * other work over two runs slows one round of each build rather than two of
 * one. (The warm-up runs before round 1 and isn't counted.)
 */
export function runOrder(rounds) {
    return Array.from({ length: rounds }, (_, i) => [{ round: i + 1, who: 'ref' }, { round: i + 1, who: 'here' }]).flat();
}

/** Whether `x` is above `limit` by more than rounding: a change of exactly a limit, however it was computed, isn't above it. */
const above = (x, limit) => x - limit > 1e-9 * Math.max(1, Math.abs(limit));

/**
 * How often unchanged code would put `here`'s rounds at least this far on the
 * worse side of `ref`'s: a one-sided exact rank test (Mann-Whitney U). Each pair
 * of rounds, one from each build, in which `here` is worse scores 1, and a tie
 * scores a half. The result is the share of all the ways of splitting the
 * pooled rounds into two groups of these sizes that score at least as high.
 *
 * With three rounds each it is at least 1/20 = 0.05, and is that only when every
 * round of `here` is worse than every round of `ref`. With five each, rounds that
 * overlap a little can still reach it (up to 4 of the 25 pairs; 12/252).
 */
export function pWorse(refRuns, hereRuns, better) {
    const n = hereRuns.length;
    const pooled = [...hereRuns, ...refRuns];
    const N = pooled.length;
    if (n > MAX_ROUNDS || N - n > MAX_ROUNDS) throw new Error(`At most ${MAX_ROUNDS} rounds a side.`);
    const worse = pooled.map((h) => pooled.map((r) => {
        if (h === r) return 0.5;
        return (better === 'lower' ? h > r : h < r) ? 1 : 0;
    }));
    const inHere = pooled.map((_, i) => i < n);
    const score = () => {
        let s = 0;
        for (let i = 0; i < N; i++) {
            if (!inHere[i]) continue;
            for (let j = 0; j < N; j++) if (!inHere[j]) s += worse[i][j];
        }
        return s;
    };
    // Scores are whole or half numbers, so they compare exactly.
    const observed = score();
    inHere.fill(false);
    let splits = 0;
    let asHigh = 0;
    const visit = (from, left) => {
        if (left === 0) {
            splits++;
            if (score() >= observed) asHigh++;
            return;
        }
        for (let i = from; i <= N - left; i++) {
            inHere[i] = true;
            visit(i + 1, left - 1);
            inHere[i] = false;
        }
    };
    visit(0, n);
    return asHigh / splits;
}

/**
 * Compare one measure of two builds. Each side is the measure's summary over
 * its rounds: `value` (the median), `runs` (every round's value), `better`
 * ('lower' or 'higher'), `noise` (the smallest change that counts at all) and,
 * for some measures, `maxChange` or `maxLoss`.
 *
 * The measure fails only when all three hold:
 * - the median is worse by more than THRESHOLD of the ref's median, or by more
 *   than the measure's own `maxChange` (a draw p95 swings with any burst of
 *   other work), or by more than `maxLoss` where the measure has one (a share
 *   that is near 1 by design, such as the frames a recording captured, is
 *   limited by how far it drops). Where the ref's median is 0, any rise is
 *   more than THRESHOLD of it, so the other two conditions decide;
 * - it is worse by more than `noise`, so a large swing in a very small number
 *   never fails on its own;
 * - the rounds show it: pWorse is at most ALPHA. With three rounds each, every
 *   round of `here` must be worse than every round of `ref`. So a burst of
 *   other work that slows two of one build's rounds, and moves its median,
 *   fails the measure only if that build's third round is also worse than all
 *   of the ref's. (runOrder keeps a burst over two runs from slowing two
 *   rounds of one build at all; a longer burst can.) The price is that a
 *   measure whose rounds vary more than the change can hide it. More rounds
 *   (--rounds) let such a measure show a change despite some overlap.
 * A change of exactly a limit, or of exactly `noise`, isn't more than it,
 * whatever rounding the subtraction picked up.
 *
 * Returns the loss (positive: `here` is worse), the change as a share of the
 * ref's median (null where the ref's median is 0 and the measure changed),
 * p (pWorse), and whether the measure fails.
 */
export function judge(ref, here) {
    const lower = here.better === 'lower';
    const loss = lower ? here.value - ref.value : ref.value - here.value;
    const change = ref.value ? loss / Math.abs(ref.value) : (loss ? null : 0);
    const limit = here.maxLoss ?? (here.maxChange ?? THRESHOLD) * Math.abs(ref.value);
    const p = pWorse(ref.runs, here.runs, here.better);
    return { loss, change, p, regressed: above(loss, limit) && above(loss, here.noise) && p <= ALPHA };
}

/** The change column of the comparison table: "+30.0% worse", "-4.2% better", "0.0% same", or "– worse" from a ref median of 0. */
export function changeText({ loss, change }) {
    const word = loss > 0 ? 'worse' : loss < 0 ? 'better' : 'same';
    if (change === null) return `– ${word}`;
    return `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}% ${word}`;
}
