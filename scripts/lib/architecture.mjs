// The pieces of scripts/architecture-inventory.mjs, kept here so the unit tests can reach them.
// A deterministic inventory of the repository: what every tracked file is, what each script imports and exports,
// which layer it is in, which tests reach it, and where the import graph has cycles or breaks a layer rule.
//
// It reads `git ls-files` and the sources and nothing else: no network, no new dependency, no timestamps, so two runs on
// one commit give the same bytes. It lists names, sizes and relationships, never file contents, and only tracked files, so
// nothing private (test/private/ is ignored) can appear. The layer rules are scripts/lib/layers.mjs's, not a second copy.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { isScript, layerOf, layerViolations } from './layers.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 26 });

/** What a file is for, by where it lives. Production code, tests and fixtures are never mixed up. */
export function classOf(file) {
    if (file === 'index.tsx' || file === 'index.html' || file === 'resource-creator/index.html' || file === 'seesong/index.html') return 'entry';
    if (file.startsWith('src/')) return /\.(png|jpe?g|svg|woff2?|wav|css)$/i.test(file) ? 'source-asset' : 'source';
    if (file.startsWith('test/fixtures/') || file.startsWith('test/expected/') || file.startsWith('test/golden/')) return 'fixture';
    if (file.startsWith('test/')) return 'test';
    if (file.startsWith('docs/brand/') || file.startsWith('docs/design/')) return 'original-asset';
    if (file.startsWith('docs/') || /\.md$/.test(file)) return 'documentation';
    if (file.startsWith('scripts/')) return 'tooling';
    if (file.startsWith('bench/')) return 'benchmark';
    if (file.startsWith('examples/')) return 'example';
    if (file.startsWith('.github/')) return 'ci';
    if (file.startsWith('public/')) return 'public-asset';
    return 'config';
}

const kindOf = (file) => (file.endsWith('.tsx') ? ts.ScriptKind.TSX : file.endsWith('.mjs') || file.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS);
const parse = (src, file) => ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kindOf(file));

/**
 * What a script imports, from its syntax tree (not text matching, which a `/*` inside a string defeats): static imports,
 * re-exports, side-effect imports, `import("x")` calls and `typeof import("x")` types. `lazy` is a run-time `import()`;
 * `typeOnly` is an edge TypeScript erases, so it cannot make a cycle at run time.
 */
export function importsOf(src, file = 'file.ts') {
    const found = [];
    const visit = (node) => {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
            const c = node.importClause;
            const named = c?.namedBindings && ts.isNamedImports(c.namedBindings) ? c.namedBindings.elements : null;
            const typeOnly = !!c && (c.isTypeOnly || (!c.name && !!named && named.length > 0 && named.every((e) => e.isTypeOnly)));
            found.push({ spec: node.moduleSpecifier.text, lazy: false, typeOnly });
        } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
            found.push({ spec: node.moduleSpecifier.text, lazy: false, typeOnly: node.isTypeOnly });
        } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
            found.push({ spec: node.arguments[0].text, lazy: true, typeOnly: false });
        } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
            found.push({ spec: node.argument.literal.text, lazy: false, typeOnly: true });
        }
        ts.forEachChild(node, visit);
    };
    visit(parse(src, file));
    return found;
}

/** The names a script exports at its top level, sorted. */
export function exportsOf(src, file = 'file.ts') {
    const names = new Set();
    const exported = (n) => !!(ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Export);
    for (const st of parse(src, file).statements) {
        if (ts.isVariableStatement(st)) { if (exported(st.declarationList.declarations[0])) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) names.add(d.name.text); }
        else if (ts.isExportDeclaration(st)) { if (st.exportClause && ts.isNamedExports(st.exportClause)) for (const e of st.exportClause.elements) names.add(e.name.text); else if (!st.exportClause) names.add('*'); }
        else if (ts.isExportAssignment(st)) names.add('default');
        else if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isEnumDeclaration(st) || ts.isModuleDeclaration(st)) && exported(st)) {
            const isDefault = !!(ts.getCombinedModifierFlags(st) & ts.ModifierFlags.Default);
            if (isDefault) names.add('default'); else if (st.name && ts.isIdentifier(st.name)) names.add(st.name.text);
        }
    }
    return [...names].sort();
}

function resolveSpec(from, spec, files) {
    if (!spec.startsWith('.')) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}.js`, `${base}.d.mts`, `${base}/index.ts`, `${base}/index.tsx`]) if (files.has(cand)) return cand;
    // a Vite "?url" or "?raw" suffix names the file before it
    const bare = base.replace(/\?.*$/, '');
    return files.has(bare) ? bare : null;
}

/** Strongly connected groups of more than one file (or a file that imports itself): the cycles. */
export function cyclesOf(graph) {
    let index = 0;
    const stack = [], on = new Set(), idx = new Map(), low = new Map(), out = [];
    const visit = (v) => {
        idx.set(v, index); low.set(v, index); index++; stack.push(v); on.add(v);
        for (const w of graph.get(v) ?? []) {
            if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
            else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
        }
        if (low.get(v) === idx.get(v)) {
            const group = [];
            let w;
            do { w = stack.pop(); on.delete(w); group.push(w); } while (w !== v);
            if (group.length > 1 || (graph.get(v) ?? []).includes(v)) out.push(group.sort());
        }
    };
    for (const v of [...graph.keys()].sort()) if (!idx.has(v)) visit(v);
    return out.sort((a, b) => a[0].localeCompare(b[0]));
}

/** The two generated outputs are left out of the inventory they hold, or it could never be a fixed point. */
export const GENERATED = ['docs/architecture/inventory.json', 'docs/architecture/inventory.md'];

/** What a change to the architecture looks like: the inventory without sizes, line counts and the commit id. */
export function structureOf(inv) {
    const files = {};
    for (const [f, r] of Object.entries(inv.files)) { const { bytes, lines, ...rest } = r; files[f] = rest; }
    const byClass = Object.fromEntries(Object.entries(inv.counts.byClass).map(([c, v]) => [c, v.files]));
    return JSON.stringify({ entryPoints: inv.entryPoints, cycles: inv.cycles, runtimeCycles: inv.runtimeCycles, layerViolations: inv.layerViolations, byClass, files });
}

export function inventory() {
    const files = git('ls-files').split('\n').filter((f) => f && !GENERATED.includes(f)).sort();
    const set = new Set(files);
    const records = {};
    const graph = new Map();
    const runtime = new Map(); // the same graph without the edges TypeScript erases
    const importedBy = new Map();
    for (const file of files) {
        const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
        const rec = { class: classOf(file), bytes: size };
        if (isScript(file) && fs.existsSync(file)) {
            const src = fs.readFileSync(file, 'utf8');
            rec.lines = src.split('\n').length;
            const layer = layerOf(file);
            if (layer) rec.layer = layer;
            const deps = new Map(); // target -> { lazy, typeOnly }: lazy if every run-time import of it is, type-only if every import of it is
            for (const { spec, lazy, typeOnly } of importsOf(src, file)) {
                const target = resolveSpec(file, spec, set);
                const key = target ?? (!spec.startsWith('.') && !spec.startsWith('node:') ? `pkg:${spec.replace(/\?.*$/, '')}` : null);
                if (!key) continue;
                const had = deps.get(key) ?? { lazy: true, typeOnly: true };
                // Type-only imports are erased, so they do not make an edge less lazy; the edge is type-only only if all of them are.
                deps.set(key, { lazy: had.lazy && (typeOnly || lazy), typeOnly: had.typeOnly && typeOnly });
            }
            rec.imports = [...deps].map(([to, e]) => `${to}${e.typeOnly ? ' (type)' : ''}${e.lazy ? ' (lazy)' : ''}`).sort();
            const names = exportsOf(src, file);
            if (names.length) rec.exports = names;
            const violations = layerViolations(file, src);
            if (violations.length) rec.layerViolations = violations.map((v) => `line ${v.line}: ${v.message}`);
            graph.set(file, [...deps.keys()].filter((d) => !d.startsWith('pkg:')));
            runtime.set(file, [...deps].filter(([d, e]) => !d.startsWith('pkg:') && !e.typeOnly).map(([d]) => d));
            for (const d of deps.keys()) if (!d.startsWith('pkg:')) { if (!importedBy.has(d)) importedBy.set(d, new Set()); importedBy.get(d).add(file); }
        }
        else if (file.endsWith('.html') && fs.existsSync(file)) {
            // A page reaches its script and stylesheet by a tag, not an import; the graph needs those edges too.
            const html = fs.readFileSync(file, 'utf8');
            const deps = new Set();
            for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"'#?]+)/g)) {
                const ref = m[1].startsWith('/') ? m[1].slice(1) : path.posix.join(path.posix.dirname(file), m[1]);
                if (set.has(ref)) deps.add(ref);
            }
            if (deps.size) {
                rec.imports = [...deps].sort();
                graph.set(file, [...deps]);
                for (const d of deps) { if (!importedBy.has(d)) importedBy.set(d, new Set()); importedBy.get(d).add(file); }
            }
        }
        records[file] = rec;
    }
    // Which tests reach a file: those that import it directly (browser specs reach the app through the page, not by import).
    for (const [target, users] of importedBy) {
        const tests = [...users].filter((u) => records[u].class === 'test').sort();
        const others = [...users].filter((u) => records[u].class !== 'test').sort();
        if (records[target]) { records[target].importedBy = others; if (tests.length) records[target].testedBy = tests; }
    }
    const only = (g) => new Map([...g].filter(([f]) => ['source', 'entry'].includes(records[f].class)).map(([f, d]) => [f, d.filter((x) => ['source', 'entry'].includes(records[x]?.class))]));
    const byClass = {};
    for (const rec of Object.values(records)) { byClass[rec.class] ??= { files: 0, bytes: 0 }; byClass[rec.class].files++; byClass[rec.class].bytes += rec.bytes; }
    const entryPoints = ['index.html', 'resource-creator/index.html', 'seesong/index.html', 'index.tsx', 'src/hub/views.ts', 'src/testing/hooks.ts'].filter((f) => set.has(f));
    return {
        commit: git('rev-parse', 'HEAD').trim(),
        counts: { files: files.length, byClass },
        entryPoints,
        cycles: cyclesOf(only(graph)),
        runtimeCycles: cyclesOf(only(runtime)),
        layerViolations: Object.entries(records).filter(([, r]) => r.layerViolations).map(([f, r]) => ({ file: f, violations: r.layerViolations })),
        files: records,
    };
}


const kb = (n) => (n / 1024).toFixed(1);

/** A readable view of the same data, so a reviewer does not have to open the JSON. Derived only from `inv`. */
export function markdownOf(inv) {
    const out = [];
    out.push('# Inventory (generated)', '');
    out.push('Generated by `node scripts/architecture-inventory.mjs` from `git ls-files` and the sources; do not edit by hand. `node scripts/architecture-inventory.mjs --check` fails when this file or `inventory.json` is stale. "Tested by" lists tests that import the file directly: a test that reaches it through another module, or only through the browser, is not counted.', '');
    out.push('## Files by class', '', '| Class | Files | KiB |', '|---|---:|---:|');
    for (const [c, v] of Object.entries(inv.counts.byClass).sort()) out.push(`| ${c} | ${v.files} | ${kb(v.bytes)} |`);
    out.push(`| **total** | **${inv.counts.files}** | |`, '');
    out.push('## Entry points', '', ...inv.entryPoints.map((e) => `- \`${e}\``), '');
    out.push('## Import cycles among production code', '');
    out.push('Including type-only imports:', '');
    out.push(inv.cycles.length ? inv.cycles.map((c) => `- ${c.map((f) => `\`${f}\``).join(' ↔ ')}`).join('\n') : 'None.', '');
    out.push('', 'At run time (type-only imports erased):', '', inv.runtimeCycles.length ? inv.runtimeCycles.map((c) => `- ${c.map((f) => `\`${f}\``).join(' ↔ ')}`).join('\n') : 'None.', '');
    out.push('## Layer-rule violations', '');
    out.push(inv.layerViolations.length ? inv.layerViolations.map((v) => `- \`${v.file}\`: ${v.violations.join('; ')}`).join('\n') : 'None (`scripts/lib/layers.mjs`).', '');
    out.push('## Production modules', '', '| File | Layer | Lines | Exports | Imported by | Tested by |', '|---|---|---:|---:|---|---|');
    const rows = Object.entries(inv.files).filter(([, r]) => (r.class === 'source' || r.class === 'entry') && r.lines).sort(([a], [b]) => a.localeCompare(b));
    const cell = (xs) => (xs?.length ? xs.map((x) => `\`${x}\``).join(', ') : '–');
    for (const [f, r] of rows) out.push(`| \`${f}\` | ${r.layer ?? '–'} | ${r.lines} | ${r.exports?.length ?? 0} | ${cell(r.importedBy)} | ${cell(r.testedBy)} |`);
    out.push('', '## Largest files (production and tooling)', '', '| File | Lines | KiB |', '|---|---:|---:|');
    const big = Object.entries(inv.files).filter(([, r]) => ['source', 'entry', 'tooling', 'benchmark'].includes(r.class)).sort(([, a], [, b]) => b.bytes - a.bytes).slice(0, 8);
    for (const [f, r] of big) out.push(`| \`${f}\` | ${r.lines ?? '–'} | ${kb(r.bytes)} |`);
    out.push('');
    return out.join('\n');
}
