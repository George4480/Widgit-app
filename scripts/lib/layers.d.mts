// Types for layers.mjs, for the TypeScript tests that import it.
export function layerOf(file: string): 'pure' | 'runtime' | null;
export function layerViolations(file: string, src: string): { line: number; message: string }[];
export function isScript(file: string): boolean;
