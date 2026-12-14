# Consolidation plan: AC1 to AC8 as reversible slices (proposal)

> Status: **proposed by AC0, not approved.** Baseline `dca40a9`. Facts come from [architecture.md](architecture.md), [module-map.md](module-map.md), [dependency-map.md](dependency-map.md), [technical-debt.md](technical-debt.md) and [baseline.md](baseline.md). Nothing here changes code; each slice below needs its own approval, its own branch and its own draft pull request, and none is started until the owner has reviewed AC0.

## 1. What AC0 changes about the plan

The consolidation plan was written from outside the code. Five findings change what it should say; the rest of this document is built on them.

1. **The coupling that matters is not in the import graph.** There are zero layer violations, zero run-time cycles and a one-way core-to-shell dependency already. The shell's problem is that `index.tsx` mutates one object (`appState`, 710 references), one untyped DOM registry (`dom`, about 240 lookups) and 27 module-level variables. A boundary check on imports (AC1) is necessary and cheap, but it will pass on a codebase that is still one 9,554-line scope. AC2 therefore starts by giving state an owner, not by moving functions.
2. **Strict typing is much closer than "disabled" suggests.** 58 errors in total, none in `src/`; 57 in `index.tsx`, whose real problem is `dom` being `any`. A strict check of everything except `index.tsx` can be on in AC1 at no risk to the app.
3. **Several of AC4's "shared services" already exist under other names.** `src/teach/` is the compilation service; `src/project/` and `src/assets/` are the project and asset services; `src/music/` is the music service. The plan's proposed `src/services/compilation` would duplicate `src/teach`, which constraint 6 forbids. What is genuinely missing is Playback, Editing, Rendering and Export as modules, and all four are still inside `index.tsx` (or `src/render.ts`).
4. **AC2 collides with the delivery plan in four places** (section 4). Doing both without an order would mix refactoring and behaviour change, which constraint 7 forbids. The order below extracts first where the existing tests already pin the behaviour, and waits where the next feature slice will rewrite the same lines.
5. **The review manifest (AC7) is mostly built.** `scripts/architecture-inventory.mjs` already produces the deterministic inventory, import graph, exports, direct tests, cycles and layer violations from `git ls-files` and the syntax tree, with no network and no GitHub indexing. AC7 is the remaining fields and a front door, not a new system.

## 2. Principles for every slice

- **Characterise, extract, prove equal.** A region is extracted only when a test in the baseline (the list in technical-debt.md section 1) pins its behaviour; where none does, the first commit of the slice adds the test and must pass on `main` unchanged.
- **One reversible unit.** A slice is one branch, one draft PR, reviewable commits, and one `git revert` of its squash commit restores the previous state. No slice changes the saved-project format (compat-check proves it), a visible pixel (exact goldens prove it), or an element id.
- **State gets an owner before code moves.** An extracted module either owns the state it writes (and exposes operations) or receives a narrow interface from `index.tsx`; it never imports `appState` as a global.
- **No lines-of-code targets.** Acceptance is coupling and ownership, measured by the checks in section 3, not by file size.
- **Each slice leaves `main` shippable.** No slice depends on a later one to be correct.

## 3. The slices

Sizes: S (a day or less of work and one review), M (a few days), L (more). "Rollback" is always "revert the squash commit" unless stated. Acceptance criteria are checked by named commands; "baseline holds" means everything in baseline.md section 6.

### AC1: contracts (no behaviour change, no app code touched)

| Slice | What | Acceptance |
|---|---|---|
| AC1.1 Classify every source file | Put each of the 11 unclassified source scripts in a layer. From what I read: `src/types.ts` and `src/ui/pictograms.ts` look pure; `src/detect.ts`, `src/scaffold.ts` (one `document.createElement('canvas')` each) and `src/render.ts` (WebCodecs) are runtime; `src/hub`, `src/workspace`, `src/ui/overlay-lock.ts` are interface; `src/testing` is test support. Extend `scripts/lib/layers.mjs`; do not add a second mechanism | `layerOf` returns a value for every file under `src/`; seeded violations (a pure file using `document`; a runtime file importing `index.tsx`) fail `npm run lint`; zero violations on `main` |
| AC1.2 Freeze the cycle count | Allow-list the one type-only cycle; fail on any new cycle and on any run-time cycle | A seeded cycle fails; `inventory.runtimeCycles` is empty; the allow-list entry carries the reason and the slice that removes it |
| AC1.3 Workspace independence and test-hook rules | `src/hub` and `src/workspace` may not import each other or `index.tsx`; production code may import `src/testing` only through the one guarded lazy import in `index.tsx` | Seeded violations fail; `dist/` still has no `__seesongTest`; build output byte-identical to `main` |
| AC1.4 Strict typing outside the entry | A second tsconfig (`strict: true`) covering `src/` and `test/unit/`, run by `npm run lint`; `index.tsx` and the one test with an error stay outside, listed by name with the count | Lint passes; adding an implicit `any` to a `src/` file fails it; the two exclusions are explicit and each has its error count beside it |
| AC1.5 Wire the inventory check | `node scripts/architecture-inventory.mjs --check` in `npm run lint` (it compares structure, not sizes) | Adding a file or an import without regenerating fails lint with the command to run; an edit inside a file body does not |
| AC1.6 ADR-001 | One page recording the contracts as decided | Linked from `docs/architecture/architecture.md` |

Size M in total, S each. Risk: low. Rollback: each is independent.

### AC2: decompose `index.tsx`, in this order

The plan's thirteen candidates map onto the regions in technical-debt.md. The order is by how well each seam already holds, not by the plan's numbering. "Pins" are the existing tests that must stay green; "Collides" names a delivery-plan slice that rewrites the same lines.

| Order | Plan item | Region (lines) | State it would own | Pins | Collides | Size |
|---|---|---|---|---|---|---|
| 0 | prerequisite | Typed registries: replace `dom = {} as any` by one typed object per view; move `appState` and `dom` declarations to a state module that exports the same objects | none new: same identities | whole suite | none | M. Increases strict errors in `index.tsx` at first; that is the honest measure |
| 1 | AC2.5 | Import from video (1768 to 2878, 1,117 lines, 4 `let`s) | `_videoCandidates`, `_videoAudioFile`, `_videoCroppedUrls`, `_cropFrameIdx` | c03-video-import | none | M. **Pilot slice: the strongest seam; proves the method** |
| 2 | AC2.12 | Project loading and saving (8128 to 9223) | `projectGeneration`, `projectsBegun`, `latestOpened`, `boardRevision` | reopen, open-project, migration, c12 | **A+** adds Save/Open package here | L. Do before A+ code so the package has a home |
| 3 | AC2.3 | Undo and redo transactions (49 to 118, 9313 to 9554) | stacks, `historyApplying` | c13, undo-pictures, KD38 to KD42 | **B3** rewrites undo coverage | M. Extract first: the expected-failure tests for KD38 to KD42 (`known-defects/project-undo-settings.spec.ts`) are the oracle that B3 then turns green inside the new module |
| 4 | AC2.11 | Video and document export (7537 to 8507) | `renderAbort`, `_fastPathChoice`, `_lastProgressPct` | c11, export.spec, KD29 to KD31 | **B3** export lock and recovery | L. Same reasoning as undo |
| 5 | AC2.7 | Sequence editing: Order, round marks, scaffold, canon (3567 to 5688) | `orderLoopMode`, `orderInsertAt`, `scaffoldLastTile`, `canon*` | c06, c07, c09 | B3 (KD10, 15, 16) | L, split into Order, scaffold, canon |
| 6 | AC2.8, AC2.9 | Audio sync and timeline (4465 to 4610, 5228 to 5287, 5689 to 5763) | `syncPlaybackRate` | c08 | B3 (KD19 to 22) | M. Also the place for one audio-decoding helper (technical-debt.md section 4: 9 `AudioContext` sites) |
| 7 | AC2.6 | Board and symbol definition (1557 to 1761, 2958 to 3535) | `resizeOrigin`, `_defineFit` | c05, keep-shape specs | **B2** (fit and draw, goldens) | M. **Wait for B2** |
| 8 | AC2.10 | Rendering coordination: preview and the presentation modes (5764 to 7536, 1,773 lines) | none of its own | c10, golden | **B2** draws pictures here | L. **Wait for B2**; also merge with `src/render.ts` under one rendering service |
| 9 | AC2.4 | Asset and object-URL lifecycle (119 to 132 plus the picture restore at 8779 to 9223) | `assetStore` use | reopen, KD33 to KD36 | **B1** introduces the cache | S. Fold into B1 rather than a separate slice |
| 10 | AC2.1, AC2.13 | Initialisation and event registration (the 131 listeners in 221 to 1263; start-up at 9224 to 9312) | none | smoke, every spec | last | M. What remains is the composition root |

Acceptance for **every** AC2 slice (all measured): baseline holds (lint, unit, 521/522 browser tests with the same exception, 9/9 exact goldens, compat-check); production build has the same lazy chunks (`pdf`, `jspdf`, `jszip`, `open-set`) and the `seesong` entry chunk is not larger than the baseline by more than the cost of the new module boundary (recorded, no target); `appState` references in `index.tsx` fall (the count is reported, not targeted); the extracted module imports nothing from `index.tsx` and owns, by name, every `let` it writes; no id or selector changes (`git diff` of `seesong/index.html` is empty); `npm run lint` including AC1's checks passes.

### AC3: presentation separation

| Slice | What | Acceptance |
|---|---|---|
| AC3.1 Extract the style block | Move the 132,045-byte `<style>` to CSS files under `src/ui/` imported by the page, in the existing cascade order, in one commit, without editing a rule | Exact goldens 9/9 and the whole Chromium suite pass; the built CSS is byte-identical modulo hashing (compare after minification); no selector changes |
| AC3.2 Split by concern | Layout per view, components, themes (dark, high contrast), responsive rules, still without editing rules | Same checks; each file has one stated purpose; `git diff -w` shows moves only |
| AC3.3 Markup | Decide separately whether per-view markup moves out of the page; ids are a contract with about 285 lookups | Decision recorded as an ADR before any code |
| AC3.4 Browser zoom | Audit separately as an accessibility issue, as the plan says. Fact: `seesong/index.html` line 11 sets `maximum-scale=1.0, user-scalable=no`; the root page (`index.html` line 21) does not. Pinch zoom is therefore disabled in the app (WCAG 1.4.4 resize text and 1.4.10 reflow are the criteria to audit; KD11 already records that the app's own zoom control does not enlarge the board at desktop widths) | A report with the decision, not a change inside a behaviour-preserving slice |

Risk: CSS order is semantics. AC3.1 is the single riskiest mechanical step and is protected by exact goldens plus a computed-style comparison of every element in every view (a test to be written in the slice's first commit).

### AC4 to AC5: services and workspaces

| Slice | What | Acceptance |
|---|---|---|
| AC4.1 Reconcile names | Decide where extracted See Song modules live (the plan proposes `src/apps/seesong`; today `src/workspace` and `src/hub` exist) and rename nothing until then | An ADR; no empty directories created |
| AC4.2 Rendering service | Put `src/render.ts`, `src/scaffold.ts` and the drawing extracted in AC2.10 under one owner | One drawing path for preview and export, proved by the exact goldens |
| AC4.3 Audio helper | One function to decode an audio file, used by the nine sites | 9 `new AudioContext()` sites reduce to one owner, behaviour unchanged, tests pin the failure message |
| AC5.1 Opener lookup across Rhythm and Pitch | `src/workspace/open-set.ts` looks sets up across both catalogues; the door and loading view stay | Pitch sets open through the same path as Rhythm sets (the plan's stated gap). **This is Pitch steps 5 to 8 and is feature work, not refactoring: keep it in the Pitch PR, never in an AC slice** |

### AC6: documentation

| Slice | What | Acceptance |
|---|---|---|
| AC6.1 Bring the docs to what exists | Fix the inconsistencies in technical-debt.md section 6 (status line, keep-shape, Pitch state, `plan.md` opening) | Each is a one-line, evidence-linked edit |
| AC6.2 Authority table | `docs/README.md` stating which document is authoritative for what, and that `architecture/` is generated or checked | A new reader can find any major feature from it in under 5 minutes (tested by asking someone who has not seen the repository) |
| AC6.3 `AGENTS.md` | Instructions for automated reviewers: how to build the manifest, what not to read (`test/private/`), what is public | Present, short, linked from the README |
| AC6.4 Root files | Decide `metadata.json` (nothing reads it) and the three Playwright configs | An ADR each; nothing removed without the owner's say-so |
| AC6.5 Repository name | Separately authorised; lists the Vercel project, links and automation affected | A decision record, no rename |

### AC7: review infrastructure (design in section 5)

| Slice | What | Acceptance |
|---|---|---|
| AC7.1 `architecture:map` | `node scripts/architecture-inventory.mjs` is the command; add the `package.json` aliases | Deterministic: two runs on one commit give identical bytes (a unit test already asserts it) |
| AC7.2 `architecture:check` | AC1's checks plus the inventory check | As AC1 |
| AC7.3 `review:manifest` | The inventory plus the volatile header and the fields it lacks (section 5) | Section 5's acceptance |
| AC7.4 `architecture:report` | The Markdown view of the manifest | Under 100 KB for this repository; no file contents |

### AC8: release verification

A checklist, not a slice: baseline.md section 6 is its content. Two decisions belong to the owner and are not mine to take: **branch protection** (the API refused me, so I cannot even read the current state; changing it is a governance change needing separate authorisation) and **whether the non-blocking Firefox, WebKit and compat jobs become required** (the plan says to keep them non-blocking until deliberately reconsidered).

## 4. Reconciliation with the delivery plan

| Delivery-plan item | Status | Interaction with consolidation |
|---|---|---|
| A (project model) | merged | None; the modern core is the pattern the rest should follow |
| A+ (package) | documents merged, code waits for the owner's live check | AC2.12 first, so the package host code lands in a module, not in the monolith |
| B1 (derivative cache) | not started | Absorbs AC2.4; adds a pure/runtime module; no extraction needed |
| B2 (pictures that stay true) | not started | Rewrites seven draw sites and every golden: AC2.6, AC2.10, AC3.1 wait for it, or the goldens change twice |
| B3 (safe editing, export isolation) | not started | AC2.3 and AC2.11 first, so B3's behaviour change is a diff inside two modules with oracle tests |
| C (menu), D (Rhythm) | merged | Unchanged. `src/workspace`'s future is the AC4.1 naming decision |
| E (Pitch) | model, tones and compiler merged; opener, page and pictures missing | Stays a feature PR (AC5.1). Blocked on the eight bell card files from the owner |
| F (public launch), S (device checks) | open | Gates are retained unchanged (AC8) |
| G (calm motion, sheets, timing and the rest) | not started | Each will land in extracted modules if AC2 has reached them; otherwise in `index.tsx`, with the debt noted |
| H (Notation) | not started | Needs `src/music` and `src/teach` conventions only; no dependency on AC2 |
| Phone shell | design agreed, not built | Rewrites header, layout and CSS: do after AC3.1/AC3.2 or the CSS moves twice. Owner's call |
| Keep picture shape (#49) | merged | Lives in the Define region; extracted with AC2.6, after B2 |

**Rule:** a branch is either a consolidation slice or a feature slice, never both. If a feature needs a seam that an unfinished extraction would give it, the extraction is done first, as its own PR.

## 5. The deterministic review manifest (AC7 design)

**Goal.** An independent reviewer, human or machine, can reconstruct the architecture from the checked-out tree without GitHub code search (AC-07).

**Command.** `npm run review:manifest -- [--base <ref>]`, writing to `review/` (git-ignored) so it can differ per branch without polluting history.

**Two layers, so that the committed part never churns:**

| Part | Committed? | Contents | Determinism |
|---|---|---|---|
| `docs/architecture/inventory.json` and `inventory.md` | yes | Every tracked file: class, layer, imports (marked lazy or type-only), exports, importers, direct tests, size; entry points; cycles (all, and at run time); layer violations | Same bytes for the same tree; no clock, no branch name; the file excludes itself. Built today (`scripts/architecture-inventory.mjs`) |
| `review/manifest.json` and `manifest.md` | no | The committed inventory plus: commit SHA, branch, merge-base with `--base` (default `origin/main`), changed files against it with their classes, new or removed imports and exports against the base, violations introduced by the branch, known defects (from `scripts/check-tags.mjs`'s own parse) and which are expected failures, and an "implemented versus planned" table read from one small hand-kept file (`docs/architecture/status.json`, owned by AC6) | Same bytes for the same (commit, base) pair |

**Rules.** Names, sizes, line counts and relationships only; never file contents (so no fixture bytes, no classroom material, no copyrighted material can enter a report); only `git ls-files` paths (so `test/private/`, `dist/`, `node_modules/` cannot appear); the existing provenance, private-fixture and PDF-safety checks run as part of `architecture:check` and are reported by name, not re-implemented.

**Acceptance (measured).** (1) Two runs on one commit are byte-identical (unit test; exists for the inventory). (2) The manifest for this repository is under 300 KB and the Markdown under 100 KB. (3) Seeded changes (a new file, a new import, a new cycle, a violation, a changed export) each appear in the manifest's diff against the base. (4) No path outside `git ls-files` and no string matching the privacy greps appears (test). (5) A reviewer given only the tree and the manifest can answer five fixed questions (what opens a Rhythm set, where `loadProject` is called, which file owns undo, which tests cover Define, what changed on this branch) in under 10 minutes; this is a review-by-person check, run once per release.

**What it deliberately does not do:** it does not replace reading the code, rank findings, or call any model.

## 6. Decisions for the owner (none blocks AC1)

1. **Order.** Approve AC1 alone first (small, no app code), then the AC2 pilot (video import)? Or hold all of it until Pitch and A+ are further on?
2. **Where does extracted See Song code live?** The plan proposes `src/apps/seesong/`; today `src/workspace/` (the set opener) and `src/hub/` (the menu) exist. My recommendation: do not create `src/apps/` yet. Extract into directories named for what they own (for example `src/import/`, `src/editing/`, `src/export/`), and introduce `src/apps/` only if a second application needs shared bootstrapping. Say which you prefer before AC4.1; AC1 and the AC2 pilot do not depend on it beyond the pilot's directory name.
3. **Should AC1's new rules fail CI immediately, or run as warnings for one release?** I recommend failing immediately: they pass on `main` today, so a warning period only delays protection.
4. **Strict typing:** accept the second tsconfig (AC1.4) and the plan that `index.tsx` stays outside it until `dom` is typed?
5. **The c10 test that fails under load** (baseline.md section 2): fix it in a one-line PR of its own, now, so a flake does not obscure AC verification?
6. **Branch protection and required checks:** this needs your separate authorisation and cannot be read or changed from here.
7. **Repository name** (`Widgit-app`): left alone; AC6.5 only prepares the decision.

## 7. What AC0 did not do

It changed no application code, test, fixture or build output. It did not examine the 56 expected-failure tests individually, compare duplicated-looking code line by line (technical-debt.md section 4 is counts), run Safari or any real device, read the live site, or read branch protection. It proposes nothing that needs a new framework.
