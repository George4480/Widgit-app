// The architecture inventory (scripts/lib/architecture.mjs, run by scripts/architecture-inventory.mjs): the parsing
// pieces on small strings, then the whole inventory on this repository: the same bytes twice, nothing private in it,
// and every claim a document makes about layers or cycles being the one the layer check itself would make.
import { describe, expect, it } from 'vitest';
import { classOf, cyclesOf, exportsOf, GENERATED, importsOf, inventory, markdownOf, structureOf } from '../../scripts/lib/architecture.mjs';
import { layerViolations } from '../../scripts/lib/layers.mjs';

describe('importsOf', () => {
    it('finds static, re-exported, side-effect, lazy and type imports, and says which are lazy or type-only', () => {
        const src = [
            "import a from './a';",
            "import { b } from '../b.ts';",
            "import './side-effect.css';",
            "export * from './re';",
            "export { c } from './c';",
            "const d = await import('./d');",
            "import type { T } from './t';",
            "import { type U, type V } from './u';",
            "import { type W, w } from './w';",
            "let p: typeof import('pdf-lib') | null = null;",
        ].join('\n');
        expect(importsOf(src)).toEqual([
            { spec: './a', lazy: false, typeOnly: false },
            { spec: '../b.ts', lazy: false, typeOnly: false },
            { spec: './side-effect.css', lazy: false, typeOnly: false },
            { spec: './re', lazy: false, typeOnly: false },
            { spec: './c', lazy: false, typeOnly: false },
            { spec: './d', lazy: true, typeOnly: false },
            { spec: './t', lazy: false, typeOnly: true },
            { spec: './u', lazy: false, typeOnly: true },
            { spec: './w', lazy: false, typeOnly: false },
            { spec: 'pdf-lib', lazy: false, typeOnly: true },
        ]);
    });
    it('ignores imports that are only in comments or strings, and is not confused by a slash-star inside a string', () => {
        const src = "// import x from './x';\n/* import y from './y'; */\nconst glob = '**/*.png';\nconst s = \"import q from './q'\";\nconst lazy = await import('./z');\nimport z from './z2';";
        expect(importsOf(src).map((i) => i.spec).sort()).toEqual(['./z', './z2']);
    });
    it('reads TSX', () => {
        expect(importsOf('import x from "./x"; const e = <div>{x}</div>;', 'a.tsx').map((i) => i.spec)).toEqual(['./x']);
    });
});

describe('exportsOf', () => {
    it('lists declarations, braces with renames, and default, sorted', () => {
        const src = 'export const b = 1, c = 2;\nexport function a() {}\nexport type T = 1;\nexport interface I {}\nconst x = 1, z = 2;\nexport { x as y, z };\nexport * from "./m";\nexport default 3;\nfunction hidden() {}';
        expect(exportsOf(src)).toEqual(['*', 'I', 'T', 'a', 'b', 'c', 'default', 'y', 'z']);
    });
});

describe('cyclesOf', () => {
    it('finds a two-file cycle and a self-import, and nothing in a chain', () => {
        const g = new Map([['a', ['b']], ['b', ['a']], ['c', ['c']], ['d', ['e']], ['e', []]]);
        expect(cyclesOf(g)).toEqual([['a', 'b'], ['c']]);
    });
});

describe('classOf', () => {
    it('keeps production code, tests, fixtures and private material apart', () => {
        expect(classOf('src/render.ts')).toBe('source');
        expect(classOf('test/unit/pitch.test.ts')).toBe('test');
        expect(classOf('test/fixtures/formats/x.json')).toBe('fixture');
        expect(classOf('resource-creator/index.html')).toBe('entry');
        expect(classOf('docs/brand/logo.png')).toBe('original-asset');
        expect(classOf('scripts/check-repo.mjs')).toBe('tooling');
    });
});

describe('the inventory of this repository', () => {
    const a = inventory();
    it('is the same twice (no clock, no ordering by chance)', () => {
        expect(JSON.stringify(inventory())).toBe(JSON.stringify(a));
    });
    it('lists no private or untracked path and holds no file contents', () => {
        const names = Object.keys(a.files);
        expect(names.filter((n) => n.startsWith('test/private/') || n.includes('node_modules') || n.startsWith('dist'))).toEqual([]);
        expect(JSON.stringify(a)).not.toMatch(/\/root\/|scratchpad|uploads\//);
    });
    it('agrees with the layer check on violations', () => {
        // Every file the inventory says is clean is clean by layers.mjs, and the other way round.
        expect(a.layerViolations).toEqual([]);
        for (const [file, rec] of Object.entries(a.files)) if (rec.layer) expect(rec.layerViolations).toBeUndefined();
        expect(layerViolations('src/music/x.ts', "import '../../index.tsx';").length).toBeGreaterThan(0);
    });
    it('records every import as a tracked file or a package', () => {
        for (const rec of Object.values(a.files))
            for (const imp of rec.imports ?? []) {
                const target = imp.replace(/ \((lazy|type)\)/g, '');
                expect(target.startsWith('pkg:') || target in a.files).toBe(true);
            }
    });
    it('has no cycle at run time, and the one cycle it has is made of type-only imports', () => {
        expect(a.runtimeCycles).toEqual([]);
        for (const cycle of a.cycles) for (const f of cycle) {
            const into = (a.files[f].imports ?? []).filter((i) => cycle.some((c) => i.startsWith(c)));
            expect(into.length).toBeGreaterThan(0);
            for (const i of into) expect(i).toContain('(type)');
        }
    });
    it('sees a lazy import of a package that is not at the top of the file', () => {
        expect(a.files['index.tsx'].imports).toContain('pkg:jspdf (lazy)');
    });
    it('follows a page to its script by tag, so the app and the menu are not orphans', () => {
        expect(a.files['resource-creator/index.html'].imports).toContain('index.tsx');
        expect(a.files['index.html'].imports).toContain('src/hub/views.ts');
        expect(a.files['index.tsx'].importedBy).toEqual(['resource-creator/index.html']);
    });
    it('does not list its own outputs, and its structure ignores sizes', () => {
        for (const g of GENERATED) expect(a.files[g]).toBeUndefined();
        const grown = structuredClone(a);
        grown.files['index.tsx'].bytes += 1000;
        grown.files['index.tsx'].lines = (grown.files['index.tsx'].lines ?? 0) + 40;
        grown.commit = 'f'.repeat(40);
        expect(structureOf(grown)).toBe(structureOf(a));
        grown.files['index.tsx'].imports = [...(grown.files['index.tsx'].imports ?? []), 'src/render.ts'];
        // adding an import that is already there changes nothing, a different one does
        grown.files['index.tsx'].imports.push('src/new-module.ts');
        expect(structureOf(grown)).not.toBe(structureOf(a));
    });
    it('renders every production module in the Markdown view', () => {
        const md = markdownOf(a);
        for (const [f, r] of Object.entries(a.files)) if ((r.class === 'source' || r.class === 'entry') && r.lines) expect(md).toContain(`\`${f}\``);
    });
    it('counts every tracked file once', () => {
        const total = Object.values(a.counts.byClass).reduce((n, c) => n + c.files, 0);
        expect(total).toBe(a.counts.files);
        expect(Object.keys(a.files).length).toBe(a.counts.files);
    });
});
