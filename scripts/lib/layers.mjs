// The layers of the shared engine (docs/delivery-plan.md, "Shared engine
// interfaces"). Imports point downward, so that a later workspace (Rhythm,
// Pitch, Notation) can use the same project, asset and decoding code as See Song
// without loading See Song's page:
//
//   src/project/  src/assets/   pure: no browser globals at all.
//   src/audio/  src/music/  src/teach/
//                               pure too: the sounds, the musical definitions and the
//                               compiler that makes a Rhythm set from them.
//   src/geometry/               pure too: box arithmetic the Define view uses.
//   src/images/                 pure too: the bounded cache of derivatives, their keys, and the
//                               pictures undo keeps (what a picture is, is the caller's).
//   src/runtime/                reaches the page only through what it is given
//                               (a canvas, an opener), never document or window.
//
// None of them imports index.tsx, src/ui/ or src/testing/.
//
// Like the other code checks this reads code only (code-only.mjs): comments, strings and regex
// literals are blanked first, so a word in a comment or a message is not a use.
import path from 'node:path';
import { codeOnly } from './code-only.mjs';

const PURE = ['src/project/', 'src/assets/', 'src/audio/', 'src/geometry/', 'src/images/', 'src/music/', 'src/teach/'];
const RUNTIME = ['src/runtime/'];

/** What a pure layer may not name: the page, its elements, dialogs, storage, decoding and playback. */
const PAGE_GLOBALS = [
    'document', 'window', 'navigator', 'location', 'localStorage', 'sessionStorage', 'indexedDB', 'matchMedia',
    'alert', 'confirm', 'prompt', 'DOMParser',
    'HTMLElement', 'HTMLCanvasElement', 'HTMLImageElement', 'HTMLInputElement', 'HTMLAudioElement', 'HTMLVideoElement',
    'Image', 'Audio', 'OffscreenCanvas', 'createImageBitmap', 'FileReader', 'AudioContext',
    'requestAnimationFrame', 'cancelAnimationFrame',
];
/** What the runtime layer may not name: it is handed its canvas and its opener. */
const RUNTIME_GLOBALS = ['document', 'window'];

/** The global object under its other names: `globalThis.document` is the page as much as `document` is. */
const GLOBAL_OBJECTS = ['globalThis', 'self', 'global'];

/** Script files, of any module kind: what a layer's rules are checked on. */
export const isScript = (file) => /\.[cm]?[jt]sx?$/.test(file);

/**
 * True where the name at `at` is an object key, a type member or a parameter name (`{ window: 1 }`,
 * `type T = { document: X }`, `(window: Window)`), not a value: a colon follows it, and what comes
 * before it opens or continues a list. After a `?` the colon belongs to a conditional (`ok ? window : x`).
 */
function isDeclaredName(code, at, length) {
    if (!/^\s*:/.test(code.slice(at + length))) return false;
    const before = code.slice(0, at).trimEnd();
    const previous = before[before.length - 1] ?? '';
    return previous === '' || '{,(;'.includes(previous);
}

/** True where the name at `at` is a property of something (`x.document`, `x?.document`, `x . document`), not a free identifier. A spread (`...document`) is not. */
function isProperty(code, at) {
    const before = code.slice(0, at).trimEnd();
    return before.endsWith('.') && !before.endsWith('...');
}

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
    const breach = (name) => (layer === 'pure'
        ? `uses \`${name}\`; this layer has to run without a page`
        : `uses \`${name}\` directly; the runtime layer is given what it draws on and reads`);
    for (const name of names) {
        // The name as a free identifier: not a property (`x.document`), a key (`{ document: 1 }`) or a parameter name.
        for (const m of code.matchAll(new RegExp(`(?<![\\w$])${name}\\b`, 'g'))) {
            if (isProperty(code, m.index) || isDeclaredName(code, m.index, name.length)) continue;
            found.push({ line: lineAt(m.index), message: breach(name) });
        }
        // The same through the global object, however it is named: `globalThis.document`, `self?.window`.
        for (const m of code.matchAll(new RegExp(`(?<![\\w$.])(?:${GLOBAL_OBJECTS.join('|')})\\s*\\??\\.\\s*${name}\\b`, 'g'))) {
            found.push({ line: lineAt(m.index), message: breach(m[0].replace(/\s+/g, '')) });
        }
    }

    // import ... from '<spec>', export ... from '<spec>', import '<spec>', import('<spec>'), require('<spec>'):
    // found in the source and kept only where the keyword is code (not inside a comment or a string).
    const specifiers = [
        /(?:\b(?:import|export)\b[^;'"`]*?\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"\n]+)\1/g,
        /\brequire\s*\(\s*(['"])([^'"\n]+)\1/g,
    ];
    for (const specifier of specifiers) {
        for (const m of src.matchAll(specifier)) {
            if (code[m.index] === ' ') continue;
            const spec = m[2];
            if (!spec.startsWith('.')) continue;
            const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
            const bad = forbiddenImport(resolved);
            if (bad) found.push({ line: lineAt(m.index), message: `imports \`${spec}\` (${bad}); layers import only downward` });
        }
    }
    return found.sort((a, b) => a.line - b.line);
}
