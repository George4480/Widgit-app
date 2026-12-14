# Architecture as implemented (AC0 baseline)

> Baseline: commit `dca40a9` (`main` after PR #50), 2026-12-14. This is a description of the code as it is, not a design. Every number is re-derivable with the command beside it; the per-file facts are in [inventory.md](inventory.md) (generated). The proposed changes are in [consolidation-plan.md](consolidation-plan.md). Where this document and the code disagree, the code is right and this document is a defect.

## 1. What the repository is

One Vite 6 multi-page site (`vite.config.ts`, `appType: 'mpa'`) with two HTML entry points and one TypeScript application:

| Entry | Role | Size | Loads |
|---|---|---:|---|
| `index.html` | The start menu: four tiles, library pages for Rhythm, Pitch and Notation, a redirect to the app unless `?menu` is in the address | 9.99 kB built | `src/hub/views.ts`, `src/hub/hub.css`, `src/ui/tokens.css` |
| `seesong/index.html` | The See Song app: all markup, all CSS, five views | 235,842 bytes | `index.tsx`, `src/ui/tokens.css` |
| `index.tsx` | The application: state, DOM wiring, editing, rendering, export, persistence | 447,635 bytes, 9,554 lines | everything below |
| `test/harness/index.html` | Test-mode only page for module tests in a browser | n/a | `src/` modules |

(`git ls-files`, `wc -c`, `node scripts/architecture-inventory.mjs`.) The two sizes the consolidation plan quotes, "437 KiB" and "230 KiB", are exact: 447,635 / 1024 = 437.1 and 235,842 / 1024 = 230.3.

## 2. The two architectures that coexist (AC-03)

The code is two things sharing one repository.

**The modern core: `src/`, 43 source scripts (5,485 lines) plus two stylesheets and 17 picture files; the logic is DOM-free except where noted.** Added from Release 0 on, in layers that a script enforces:

| Layer (`scripts/lib/layers.mjs`) | Directories | Rule | Enforced by |
|---|---|---|---|
| pure | `src/project`, `src/assets`, `src/audio`, `src/geometry`, `src/music`, `src/teach` | no DOM globals; imports nothing from `index.tsx`, `src/ui/`, `src/testing/` | `npm run lint` → `scripts/check-repo.mjs` |
| runtime | `src/runtime` | may use the DOM; same import ban | same |
| unclassified | `src/detect.ts`, `src/render.ts`, `src/scaffold.ts`, `src/types.ts`, `src/ui/`, `src/hub/`, `src/workspace/`, `src/testing/` | none | nothing |

Result of the check on this commit: **no layer violations** and **one import cycle**, `src/project/model.ts` ↔ `src/types.ts`; both directions are `import type`, so it does not exist at run time (inventory.md, "Import cycles"). The unclassified row is the first finding: 11 of the 43 source scripts, including `render.ts` (307 lines, the frame drawing used by export) and `types.ts` (417 lines, the type vocabulary for the whole app), are under no rule.

**The legacy shell: `index.tsx`.** One module, one scope. It owns all mutable application state and nearly all behaviour, and it reaches the modern core by import:

- `import ... from "./src/types"` (type vocabulary), `./src/detect` (tile detection), `./src/render`, `./src/scaffold`, `./src/runtime/pdf`, `./src/assets`, `./src/project`, `./src/geometry/keep-shape`, `./src/ui/*`.
- It is reached by exactly one thing: `seesong/index.html` (`<script type="module" src="/index.tsx">`). Nothing imports it, and `index.tsx` has `export default {}` only to be a module.
- Heavyweight dependencies are lazy: `pdfjs-dist` (line 42), `jspdf` (1634), `jszip` (1652, 7939), the test hook (342, test builds only) and the set opener (9261). All other imports are static.

So the interface between the two is **one-directional and clean in the type system** (the core never imports the shell) and **absent in the other direction**: the shell does not call the core through an interface; it calls functions and mutates its own `appState` and 27 module-level `let` variables (section 4). The loader is the one deliberate seam: `loadProject(source, store, host)` (`src/project/load.ts`) commits through a `ProjectHost` that `index.tsx` implements (`seeSongHost`, about line 8435).

## 3. The product areas, as built

| Area | Where it lives | State |
|---|---|---|
| See Song | `seesong/index.html` + `index.tsx` + `src/` core | Complete product, five views (Upload, Define, Order, Sync, Result) plus Loading |
| Start menu | `index.html`, `src/hub/` | Four tiles in the owner's order (Rhythm, Notation, Pitch, See Song); behind `?menu` |
| Rhythm | `src/music/rhythm.ts`, `src/teach/{compile,cards,catalogue}.ts`, `src/workspace/open-set.ts`, `src/audio/` | Three sets, opened at `/seesong/?set=<id>`; listed at `/?menu#rhythm` |
| Pitch | `src/music/pitch.ts`, `src/teach/{compile-pitch,pitch-cards}.ts`, `src/audio/synth.ts` (`bell`) | **Model, tones and compiler on main (PR #50); no opener, no page, no pictures.** `compilePitch` has no importer outside tests (inventory.md) |
| Notation | `index.html` placeholder only | Not started |

Rhythm and Pitch go through the same door as a saved file: `compile → buildModel → serialize → loadProject` (`src/teach/compile.ts`). They do not use any upload DOM. That is the one place the intended architecture (delivery plan, "Shared engine interfaces") is fully realised.

## 4. State: who owns what

Application state is **one object plus 27 module-level variables, all in `index.tsx`**.

- `appState` (line 134, type `AppState` from `src/types.ts`): current view, mode, title, the files, `pages`, `currentPageIndex`, `globalSequence`, `ids`, `origin`, `round`, `symbols`, and more. Referenced **710 times** in `index.tsx` (`grep -c appState index.tsx`). Anything can read and write it; there is no mutation boundary.
- `dom` (line 222): `let dom = {} as any`, filled by about 240 `getElementById` and 45 `querySelector*` calls (lines 221 to 1263, 1,043 lines). It is untyped, so a mistyped element name is not a compile error.
- 27 top-level `let`/`var` (`grep -nE '^(let|var) ' index.tsx`): undo-adjacent (`orderLoopMode`, `orderInsertAt`, `scaffoldRenderLevelOverride`, `syncPlaybackRate`), video import (`_videoCandidates`, `_videoAudioFile`, `_videoCroppedUrls`, `_cropFrameIdx`), Define (`resizeOrigin`, `_defineFit`), Order (`_orderStripReveal`), canon (`canonPickVoice`, `canonPhrasePicking`, `canonLoopPicking`), export (`renderAbort`, `_lastProgressPct`, `_fastPathChoice`), and project identity (`projectGeneration`, `projectsBegun`, `latestOpened`, `boardRevision`, `historyApplying`). The test hook reads several of them directly (`ui:` in the `installTestHooks` call, lines 355 to 359), which is the only place their names are written down together.
- One cross-module owner exists: `assetStore` (`src/assets/store.ts`), an `AssetStore` that holds originals by content hash. It is the only state that is already encapsulated.
- Persistence: `localStorage` is used in two places (theme, motion/contrast settings). Projects are not stored in the browser; they are saved to a file.

Undo and redo are snapshots of `appState` pieces in two arrays at lines 49 to 118 (`undoStack`, `redoStack`) and the engine at 9313 to 9555; the stacks are passed to the test hook by reference.

## 5. How a project moves through the system

```
 Upload ──▶ Define ──▶ Order ──▶ Sync ──▶ Result ──▶ export (video, PDF, manifest, package*)
 files      tiles      sequence  timings   style      Full / Backing / per-stage videos
   │           ▲           ▲         ▲         │
   │           └───────────┴─────────┴─────────┴── Undo / Redo snapshots (index.tsx 9313..)
   ▼
 processPdf / image board / video import ──▶ appState.pages, symbols
 saveProjectJson ──▶ serialize() ──▶ 0.2.0 JSON        (* package: A+, not built)
 handleProjectLoadFile ──▶ loadProject(source, assetStore, seeSongHost) ──▶ appState
 openSet(id) ──▶ compile(definition, cards) ──▶ loadProject(...)        (Rhythm; Pitch has no opener yet)
```

Format: 0.2.0, dual-written (the fields Release 0 builds read, plus canonical ids and hashes); `docs/project-format.md` is the specification. `npm run compat-check` builds two older commits and opens every committed save in them.

## 6. Build, test and CI

| Piece | What it is | Source |
|---|---|---|
| `npm run lint` | `tsc --noEmit`, `scripts/check-repo.mjs` (layers, provenance, pictogram sprite, picture metadata, no `page.goto` outside helpers), `scripts/check-tags.mjs` (every test is tagged; known defects numbered) | `package.json` |
| Unit tests | Vitest, `test/unit/` | `vitest.config.ts` |
| Browser tests | Playwright Chromium against a test-mode build (`build:test`, a `window.__seesongTest` hook installed only when `MODE === 'test'`), `test/e2e/`; Firefox and WebKit run only `@smoke`, non-blocking | `playwright.config.ts`, `.github/workflows/ci.yml` |
| Golden frames | `test/e2e/golden.spec.ts`; exact comparison with `GOLDEN_EXACT=1` | `test/README.md` |
| Compatibility | `npm run compat-check`, CI job on pull requests that change the format | `.github/workflows/ci.yml` |
| Benchmarks | `npm run bench`, CI job `bench` | `scripts/bench.mjs`, `bench/` |
| CI jobs | `checks` (lint, build, unit), `chromium` (3 shards), `slow`, `other-browsers`, `compat`, `bench` | `.github/workflows/ci.yml` |

Branch protection could not be read with the credentials available to this work (the API answered 403), so "no enforced branch protection" (AC-08) is taken from the consolidation plan, not verified here.

## 7. What this document does not cover

Safari, iPhone and any real device; live-site behaviour; audio by ear; branch protection; Codex review output (quota). See [baseline.md](baseline.md) for what was measured and what could not be.
