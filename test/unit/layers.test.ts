import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { layerOf, layerViolations } from '../../scripts/lib/layers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lines = (file: string, src: string) => layerViolations(file, src).map((v) => v.line);

describe('layering check', () => {
    it('knows which files belong to a layer', () => {
        expect(layerOf('src/project/load.ts')).toBe('pure');
        expect(layerOf('src/assets/store.ts')).toBe('pure');
        expect(layerOf('src/runtime/pdf.ts')).toBe('runtime');
        expect(layerOf('src/render.ts')).toBeNull();
        expect(layerOf('index.tsx')).toBeNull();
        expect(layerOf('test/unit/layers.test.ts')).toBeNull();
    });

    it('leaves files outside the layers alone', () => {
        expect(lines('index.tsx', "import './src/ui/x';\ndocument.body;")).toEqual([]);
        expect(lines('src/render.ts', 'window.alert(1);')).toEqual([]);
    });

    it('rejects a page global in a pure layer', () => {
        expect(lines('src/project/x.ts', 'const a = 1;\ndocument.title = "a";')).toEqual([2]);
        expect(lines('src/assets/x.ts', 'window.setTimeout(f, 1);')).toEqual([1]);
        expect(lines('src/project/x.ts', 'const img = new Image();')).toEqual([1]);
        expect(lines('src/project/x.ts', 'alert("no");')).toEqual([1]);
        expect(lines('src/project/x.ts', 'const ctx = new AudioContext();')).toEqual([1]);
        expect(lines('src/project/x.ts', 'if (typeof document === "undefined") return;')).toEqual([1]);
        expect(lines('src/project/x.ts', 'function f(el: HTMLElement) {}')).toEqual([1]);
    });

    it('does not mind a word in a comment, a message, a property or a key', () => {
        expect(lines('src/project/x.ts', '// the document and the window\n/* alert( */ const a = 1;')).toEqual([]);
        expect(lines('src/project/x.ts', 'const m = "The document is not a project";')).toEqual([]);
        expect(lines('src/project/x.ts', 'const t = `the window ${x}`;')).toEqual([]);
        expect(lines('src/project/x.ts', 'draft.document = 1; const o = { window: 2, document: 3 };')).toEqual([]);
        expect(lines('src/project/x.ts', 'const { Image: pic } = icons;')).toEqual([]);
        expect(lines('src/project/x.ts', 'const a: ImageData | null = null; const b = documents;')).toEqual([]);
    });

    it('lets the runtime layer use a canvas it is given, but not the page', () => {
        expect(lines('src/runtime/x.ts', 'canvas.getContext("2d");\nconst c = new OffscreenCanvas(1, 1);')).toEqual([]);
        expect(lines('src/runtime/x.ts', 'const c = document.createElement("canvas");')).toEqual([1]);
        expect(lines('src/runtime/x.ts', 'window.devicePixelRatio')).toEqual([1]);
    });

    it('rejects an import of the page, the interface or the test hook', () => {
        expect(lines('src/project/x.ts', "import { appState } from '../../index';")).toEqual([1]);
        expect(lines('src/project/x.ts', "import x from '../../index.tsx';")).toEqual([1]);
        expect(lines('src/assets/x.ts', "export * from '../ui/pictograms';")).toEqual([1]);
        expect(lines('src/runtime/x.ts', "import type { T } from '../testing/hooks';")).toEqual([1]);
        expect(lines('src/runtime/x.ts', "const m = await import('../ui/pictograms');")).toEqual([1]);
        expect(lines('src/project/x.ts', "import {\n  a,\n  b,\n} from '../ui/x';")).toEqual([1]);
        expect(lines('src/project/x.ts', "import '../ui/side-effect';")).toEqual([1]);
    });

    it('accepts imports within and between the layers and from outside packages', () => {
        expect(lines('src/project/x.ts', "import { a } from './model';\nimport type { B } from '../types';")).toEqual([]);
        expect(lines('src/runtime/x.ts', "import { sha } from '../assets';\nimport pdf from 'pdfjs-dist';")).toEqual([]);
        expect(lines('src/project/x.ts', "// import x from '../../index';\nconst s = \"import y from '../ui/z'\";")).toEqual([]);
    });

    it('holds for every file in the layers today', () => {
        const found: string[] = [];
        const walk = (dir: string) => {
            for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
                const rel = `${dir}/${entry.name}`;
                if (entry.isDirectory()) walk(rel);
                else if (/\.tsx?$/.test(entry.name)) {
                    for (const v of layerViolations(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8'))) found.push(`${rel}:${v.line} ${v.message}`);
                }
            }
        };
        for (const dir of ['src/project', 'src/assets', 'src/runtime']) walk(dir);
        expect(found).toEqual([]);
    });
});
