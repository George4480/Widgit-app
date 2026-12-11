// The layers of the shared engine (docs/delivery-plan.md, "Shared engine
// interfaces"). Imports point downward, so that a later workspace (Rhythm,
// Notation) can use the same project, asset and decoding code as See Song
// without loading See Song's page:
//
//   src/project/  src/assets/   pure: no browser globals at all.
//   src/runtime/                reaches the page only through what it is given
//                               (a canvas, an opener), never document or window.
//
// None of them imports index.tsx, src/ui/ or src/testing/.
//
// Like pdf-eval-check.mjs this reads code only: comments, strings and regex
// literals are blanked first, so a word in a comment or a message is not a use.
import path from 'node:path';
import { codeOnly } from './pdf-eval-check.mjs';

const PURE = ['src/project/', 'src/assets/'];
const RUNTIME = ['src/runtime/'];

/** What a pure layer may not name: the page, its elements, dialogs, storage, decoding and playback. */
const PAGE_GLOBALS = [
    'document', 'window', 'navigator', 'localStorage', 'sessionStorage', 'alert', 'confirm', 'prompt',
    'HTMLElement', 'HTMLCanvasElement', 'HTMLImageElement', 'HTMLInputElement', 'HTMLAudioElement',
    'Image', 'FileReader', 'AudioContext', 'requestAnimationFrame',
];
/** What the runtime layer may not name: it is handed its canvas and its opener. */
const RUNTIME_GLOBALS = ['document', 'window'];

/** Where a layer may not import from: the page and everything built on it. */
function forbiddenImport(resolved) {
    if (resolved === 'index' || resolved === 'index.tsx') return 'index.tsx';
    if (resolved === 'src/ui' || resolved.startsWith('src/ui/')) return 'src/ui/';
    if (resolved === 'src/testing' || resolved.startsWith('src/testing/')) return 'src/testing/';
    return null;
}

/** Which layer a file belongs to ('pure', 'runtime') or null. `file` is a repo-relative path with forward slashes. */
export function layerOf(file) {
    if (PURE.some((dir) => file.startsWith(dir))) return 'pure';
    if (RUNTIME.some((dir) => file.startsWith(dir))) return 'runtime';
    return null;
}

/**
 * Breaches of the layering rules in one file: { line, message }. Files outside
 * the layers have none.
 */
export function layerViolations(file, src) {
    const layer = layerOf(file);
    if (!layer) return [];
    const code = codeOnly(src);
    const lineAt = (offset) => src.slice(0, offset).split('\n').length;
    const found = [];

    const names = layer === 'pure' ? PAGE_GLOBALS : RUNTIME_GLOBALS;
    for (const name of names) {
        // The name as a free identifier: not a property (`x.document`) or a key (`{ document: 1 }`).
        for (const m of code.matchAll(new RegExp(`(?<![\\w$.])${name}\\b(?!\\s*:)`, 'g'))) {
            found.push({
                line: lineAt(m.index),
                message: layer === 'pure'
                    ? `uses \`${name}\`; this layer has to run without a page`
                    : `uses \`${name}\` directly; the runtime layer is given what it draws on and reads`,
            });
        }
    }

    // import ... from '<spec>', export ... from '<spec>', import '<spec>', import('<spec>'): found in the
    // source and kept only where the keyword is code (not inside a comment or a string).
    const specifier = /(?:\b(?:import|export)\b[^;'"`]*?\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"\n]+)\1/g;
    for (const m of src.matchAll(specifier)) {
        if (code[m.index] === ' ') continue;
        const spec = m[2];
        if (!spec.startsWith('.')) continue;
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
        const bad = forbiddenImport(resolved);
        if (bad) found.push({ line: lineAt(m.index), message: `imports \`${spec}\` (${bad}); layers import only downward` });
    }
    return found.sort((a, b) => a.line - b.line);
}
