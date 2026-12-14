// Types for architecture.mjs, for the TypeScript tests that import it.
export function classOf(file: string): string;
export function importsOf(src: string, file?: string): { spec: string; lazy: boolean; typeOnly: boolean }[];
export function exportsOf(src: string, file?: string): string[];
export function cyclesOf(graph: Map<string, string[]>): string[][];
export interface FileRecord {
    class: string;
    bytes: number;
    lines?: number;
    layer?: 'pure' | 'runtime';
    imports?: string[];
    exports?: string[];
    importedBy?: string[];
    testedBy?: string[];
    layerViolations?: string[];
}
export interface Inventory {
    commit: string;
    counts: { files: number; byClass: Record<string, { files: number; bytes: number }> };
    entryPoints: string[];
    cycles: string[][];
    runtimeCycles: string[][];
    layerViolations: { file: string; violations: string[] }[];
    files: Record<string, FileRecord>;
}
export function inventory(): Inventory;
export function markdownOf(inv: Inventory): string;
export const GENERATED: string[];
export function structureOf(inv: Inventory): string;
