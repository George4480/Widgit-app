// Types for compare.mjs, for the TypeScript tests that import it.
export interface Measure {
    value: number;
    runs: number[];
    better: 'lower' | 'higher';
    noise: number;
    maxChange?: number;
    maxLoss?: number;
}
export const THRESHOLD: number;
export const ALPHA: number;
export const MAX_ROUNDS: number;
export function runOrder(rounds: number): { round: number; who: 'ref' | 'here' }[];
export function pWorse(refRuns: number[], hereRuns: number[], better: 'lower' | 'higher'): number;
export function judge(ref: Measure, here: Measure): { loss: number; change: number | null; p: number; regressed: boolean };
export function changeText(result: { loss: number; change: number | null }): string;
