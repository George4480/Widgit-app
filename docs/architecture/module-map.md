# Module ownership map (AC0 baseline)

> Baseline `dca40a9`. Per-file facts (lines, exports, importers, direct tests) are in [inventory.md](inventory.md), generated. This document adds what a generator cannot: what each directory is **for**, who owns its state, and where it sits against the consolidation plan's proposed structure. "Owner" means the one place that may mutate the state; where there are two, that is a finding.

## 1. Directory by directory

| Path | Purpose | State it owns | Layer | Direct tests | Notes |
|---|---|---|---|---|---|
| `src/project/` (17 files, 1,949 lines) | Canonical project model, ids, validation, migration, serialisation, loading through a host, board and page reconstruction | none (pure functions; `state.ts` shapes a snapshot) | pure | 10 files import the barrel `index.ts`; most modules are tested only through it | The most complete module in the repository. `model.ts` ↔ `src/types.ts` import cycle (type-only) |
| `src/assets/` | SHA-256 (with a fallback for insecure contexts) and the `AssetStore` of originals by content hash | the store instance lives in `index.tsx` (`assetStore`) | pure | 4 | The only encapsulated shared state |
| `src/runtime/pdf.ts` | Side-effect-free PDF page reader with a box argument | none | runtime | 2 | Only runtime-layer file; `pdfjs-dist` is loaded lazily |
| `src/audio/` | `synth.ts` (click, clap, bell, mixing) and `wav.mjs` (+`.d.mts`) | none | pure | 3 | Shared by Rhythm, Pitch and the fixture generator |
| `src/music/` | Semantic definitions: `rhythm.ts`, `pitch.ts` | none | pure | 7 and 2 | `pitch.ts` borrows `schedule` from `rhythm.ts`, so one timing implementation |
| `src/teach/` | `compile.ts` (shared `buildSet`, Rhythm), `compile-pitch.ts`, `cards.ts`, `pitch-cards.ts`, `catalogue.ts` | none | pure | 4, 1, 4, 1, 4 | `compilePitch` has no importer outside tests |
| `src/geometry/keep-shape.ts` | Fit and proportional-resize arithmetic | none | pure | 1 | The one extraction already made from the Define code |
| `src/workspace/` | `open-set.ts` (the page-facing opener, lazy), `card-art.ts` | the "door" (`SetDoor`) is created in `index.tsx` | unclassified | 1, 1 | Rhythm-specific today; Pitch needs a lookup across both catalogues |
| `src/hub/` | Start-menu script and styles, icons | the view state of the menu page | unclassified | 1 (`views.ts`) | Loaded by `index.html`, not by the app |
| `src/ui/` | `tokens.css` (design tokens, shared by both pages), `pictograms.ts`, `overlay-lock.ts` | none | unclassified | 0 | `overlay-lock` is exercised by a browser test only |
| `src/testing/hooks.ts` | The `window.__seesongTest` hook, test builds only | reads `index.tsx` state through accessors | unclassified | 1 | Forbidden as an import target for the layers; correctly one-way |
| `src/detect.ts`, `src/render.ts`, `src/scaffold.ts`, `src/types.ts` | Tile detection; frame drawing for export; the staged-scaffold maths; the type vocabulary | none | unclassified | 1, 1, 3, 0 | Four files at the top level, under no layer rule (see consolidation-plan AC1.1) |
| `index.tsx` | Everything else: see [technical-debt.md](technical-debt.md) | `appState` and 27 `let`s | n/a | 1 (`index.tsx` appears as an importer of the test shim only) | 9,554 lines |
| `scripts/` + `scripts/lib/` | Repository checks, benchmark and compatibility runners, and their pure helpers (`layers`, `provenance`, `media-metadata`, `compare`, `builds`, `architecture`) | none | tooling | 7 of the 8 `scripts/lib` modules | `scripts/lib/*.mjs` with `.d.mts` is the established pattern for pure, unit-tested tooling |
| `test/` (371 files) | `unit/` (Vitest), `e2e/` (Playwright: `characterisation/`, `known-defects/`, support helpers), `fixtures/` (generated, committed formats), `expected/`, `golden/`, `harness/`, `private/` (git-ignored) | none | test | n/a | Largest class by bytes: 11.7 MiB of 18.7 MiB tracked |
| `bench/` | Benchmarks and the compat-check spec | none | benchmark | n/a | |
| `docs/` | `plan.md`, `delivery-plan.md`, `project-format.md`, `design/`, `brand/`, `architecture/` (this folder) | none | documentation | n/a | Two plans plus one format spec; see technical-debt.md section 6 |

## 2. Ownership of mutable state

| State | Owner today | Written by | Read by | Finding |
|---|---|---|---|---|
| `appState` | `index.tsx` | 710 references across all regions | all regions, `src/testing/hooks.ts` | No mutation boundary |
| `dom` (element lookups) | `index.tsx` lines 221 to 1263 | start-up only | all regions | Untyped (`as any`) |
| `assetStore` | `index.tsx` (instance), `src/assets` (class) | loader, picture restore, upload | loader, export | Encapsulated, one instance |
| Undo and redo stacks | `index.tsx` lines 49 to 118 and 9313 to 9555 | every edit | undo, redo, test hook (by reference) | Two arrays shared with tests |
| Export state (`renderAbort`, `_fastPathChoice`, `_lastProgressPct`) | `index.tsx` 7542 to 7770 | the export code | the overlay, test hook | KD29 to KD31: not isolated from edits |
| Project identity (`projectGeneration`, `projectsBegun`, `latestOpened`, `boardRevision`) | `index.tsx` 8800 to 8815 | loader, picture restore | picture restore guards | Counters that stand in for a lifecycle object |
| Video import (`_videoCandidates`, `_videoAudioFile`, `_videoCroppedUrls`, `_cropFrameIdx`) | `index.tsx` 1768 to 2878 | the import overlay | the same | Self-contained region, 1,117 lines |
| Theme, motion, contrast | `localStorage` + `document.documentElement` classes | two buttons | CSS | KD45, KD47 known defects: not remembered |

## 3. Reconciliation with the proposed structure

The consolidation plan's target tree (AC section 3) and what exists:

| Proposed | Exists | Reconciliation |
|---|---|---|
| `src/apps/{hub,seesong,rhythm,pitch,notation}` | `src/hub/`, `src/workspace/`, `src/teach/`, `index.tsx` | Only `hub` and (partly) `rhythm` have a home; do not create empty `rhythm/`, `pitch/`, `notation/` directories before they have code |
| `src/services/editing`, `playback`, `compilation`, `rendering`, `export` | `src/teach/compile*.ts` (compilation), `src/render.ts` (rendering), nothing for the rest | `compilation` already exists as `src/teach/`: **do not add a second one**. `rendering` should absorb `src/render.ts` and `src/scaffold.ts` |
| `src/project`, `music`, `assets`, `audio`, `geometry`, `teach`, `runtime` | all exist | Keep where they are (the plan agrees) |
| `src/workspace` | exists (opener) | Name collision of intent: the plan lists it without saying what it holds. Today it is the page-facing set opener; AC5 must decide whether it grows or is renamed |
| `src/ui`, `src/art`, `src/testing` | `src/ui/`, `src/art/PROVENANCE.json`, `src/testing/` | Exist |
| `docs/architecture`, `specifications`, `decisions`, `development`, `design`, `brand` | `architecture` (new), `design`, `brand` | `plan.md`, `delivery-plan.md`, `project-format.md` are loose in `docs/`: AC6 |
| `AGENTS.md` | absent | AC6 (the repository has no `CLAUDE.md` either) |
| `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE`, `README.md` | all present | |

Root-level files (`git ls-files | grep -v /`): 17, of which `index.tsx`, `metadata.json` and the three Playwright configs obscure ownership (AC-05). `metadata.json` (name, description) is referenced by nothing in the repository (`grep -rn metadata.json`); it is an artefact of the project's origin as an AI Studio export and is safe to remove only after the owner confirms nothing outside the repository reads it.
