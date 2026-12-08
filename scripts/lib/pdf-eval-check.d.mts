// Types for pdf-eval-check.mjs, for the TypeScript tests that import it.
export function codeOnly(src: string): string;
export function unsafeGetDocumentCalls(src: string): { line: number; message: string }[];
