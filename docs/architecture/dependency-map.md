# Dependency map (AC0 baseline)

> Baseline `dca40a9`. Derived from `docs/architecture/inventory.json` by counting import edges between directories (static and lazy `import()`, type imports included; HTML `<script>` and `<link>` tags counted for the two pages). Re-derive with `node scripts/architecture-inventory.mjs --stdout`. Edges inside one directory and edges to packages are left out; the per-file edges are in the inventory.

## 1. Directory graph

```
 seesong/index.html ──▶ index.tsx ──▶ src/(top: detect, render, scaffold, types)   4 files
 index.html ──▶ src/hub/views.ts       │   ├─▶ src/project        (loadProject, serialize, model)
                                       │   ├─▶ src/assets         (AssetStore)
                                       │   ├─▶ src/runtime        (pdf reader)
                                       │   ├─▶ src/geometry       (keep-shape)
                                       │   ├─▶ src/ui             (pictograms, overlay-lock)
                                       │   ├─▶ src/workspace      (open-set, lazy, via a type + dynamic import)
                                       │   └─▶ src/testing        (lazy, test builds only)

 src/workspace ─▶ src/teach ─▶ src/music
        │            ├─▶ src/audio
        │            ├─▶ src/assets
        │            └─▶ src/project ─▶ src/(top: types)   (4 files)
        ├─▶ src/music        ▲
        └─▶ src/project      └── src/(top) ─▶ src/project (1 file: render/scaffold use project types)
 src/runtime ─▶ src/project
 src/assets  ─▶ src/project
 src/project ─▶ src/assets (1 file)        src/testing ─▶ src/(top), src/assets, src/workspace
```

| From | To | Files that import |
|---|---|---:|
| `index.tsx` | `src/` top-level (`detect`, `render`, `scaffold`, `types`) | 4 |
| `index.tsx` | `src/assets`, `src/geometry`, `src/project`, `src/runtime`, `src/workspace` | 1 each |
| `index.tsx` | `src/ui` | 2 |
| `index.tsx` | `src/testing` (lazy) | 1 |
| `src/teach` | `src/music` | 6 |
| `src/teach` | `src/audio` | 3 |
| `src/teach` | `src/assets`, `src/project` | 1 each |
| `src/workspace` | `src/teach` | 3 |
| `src/workspace` | `src/music`, `src/project` | 1 each |
| `src/runtime` | `src/project` | 2 |
| `src/project` | `src/` top-level (`types.ts`) | 4 |
| `src/project`, `src/assets`, `src/` top-level | each other, once each (`project→assets`, `assets→project`, `top→project`) | 1 each |
| `src/testing` | `src/` top-level 2, `src/assets` 1, `src/workspace` 1 | 4 |

Packages `index.tsx` imports: `@vercel/analytics`, `file-saver` and the pdf.js worker URL statically; `jspdf`, `jszip` (twice) and `pdfjs-dist` lazily. `grep -nE 'import\(' index.tsx` finds seven lines: six are run-time lazy imports (`pdfjs-dist`, `jspdf`, `jszip` twice, the test hook, the set opener) and one is a type (`typeof import("pdfjs-dist")`, line 39). The inventory reads these from the syntax tree (`scripts/lib/architecture.mjs` uses the TypeScript parser already in the toolchain); a first version that matched text missed two of them, because a `/*` inside a string swallowed the code that followed, which is why the unit test has a case for it.

## 2. What the graph shows

1. **The shell depends on the core; the core does not depend on the shell.** No file under `src/` imports `index.tsx`, `src/ui/` or `src/testing/` (checked by `layerViolations` for the pure and runtime layers: zero violations). That is the property AC1 wants to keep, and it already holds.
2. **`index.tsx` has 12 direct imports from `src/` and 710 uses of one shared object.** The coupling is through `appState`, not through imports, so the import graph understates it. An import-based boundary check (AC1) will not by itself stop a new feature from reaching into state; that needs ownership rules (technical-debt.md section 3).
3. **One cycle, type-only.** `src/project/model.ts` imports types from `src/types.ts` (line 19), and `src/types.ts` imports `AssetRecord`, `ModelAudio`, `PageSource`, `SourceNames` from `./project/model` (line 1). Both are `import type`, so the emitted JavaScript has no cycle. It is still a real design cycle: the core's model and the app's type vocabulary each need the other. Resolving it means moving the shared shapes (`GridConfig`, `ScaffoldConfig`, `StyleConfig` on one side; the model records on the other) so that `src/types.ts` depends on `src/project`, never the reverse.
4. **The pure layer depends on an unclassified file.** `src/project` imports `src/types.ts` (4 files), which is under no layer rule. `src/types.ts` currently has no runtime code, so the DOM-free promise holds in fact; nothing enforces it.
5. **`src/teach` already has the right shape for AC4 "compilation".** It depends on `music`, `audio`, `assets` and `project` only, and `workspace` is its only consumer. The consolidation plan's `services/compilation` is this directory; adding a second one would create the duplicate implementation the plan forbids.
6. **`compilePitch` is unreachable from the product.** `src/teach/compile-pitch.ts` has no importer except its test (`importedBy: []` in the inventory). It is correct to land before its opener (PR #50), and it is the clearest example of why the inventory should list orphans.
7. **HTML entry points are part of the graph.** The inventory now follows `<script src>` and `<link href>` so `index.tsx` has an importer (`seesong/index.html`) and `src/hub/views.ts` has one (`index.html`). Without that edge, both would read as dead code.

## 3. What an import graph cannot show here

- State shared through `appState`, `dom` and the 27 module-level `let`s (module-map.md section 2).
- Behaviour reached through the DOM: `index.tsx` registers 176 `addEventListener` calls and 6 `onclick`/`oninput`/`onchange` assignments; the markup in `seesong/index.html` carries the element ids (`id="..."`) the 240 `getElementById` calls expect. A renamed id is a runtime error, not a compile error (technical-debt.md section 4).
- CSS coupling: `seesong/index.html` holds 132,045 bytes of style and 101,388 bytes of markup; rules target ids and classes that `index.tsx` also sets.
