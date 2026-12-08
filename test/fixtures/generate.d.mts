// Types for generate.mjs, for the TypeScript files that import it.
export const OUT_DIR: string;
export function onsetsOf(song: { intro: number; every: number; words: number }): number[];
export function isFresh(outDir?: string): boolean;
export function generate(outDir?: string): unknown;
export function ensureFixtures(outDir?: string): unknown;
