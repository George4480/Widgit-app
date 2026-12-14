# Baseline record (AC0)

> Everything in this file was measured on commit `dca40a9` (`main`, the merge of PR #50), on 2026-12-14, in the cloud development container (4 cores, 15.7 GB, Node 22.23.5, Chromium from the pre-installed Playwright, software rendering). It is the "before" that AC1 to AC8 are compared with. Anything that could not be run or verified here is listed in section 7 and is **not** a pass.

## 1. Results

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | Pass. `tsc --noEmit`, repository checks, tag checks. "Provenance: 23 of 25 records wait for the owner to state a licence (not a failure). Tags: 18 checklist rows and 61 known defects, across 522 tests." |
| Unit tests | `npm run test:unit` (Vitest) | 27 files, **587 passed** (before this branch's additions) |
| Production build | `npm run build` | Pass. Both pages built; no `__seesongTest` string in `dist/` |
| Test build | `npm run build:test` | Pass |
| Chromium suite | `SEESONG_E2E_PORT=4174 SEESONG_E2E_REUSE=1 npx playwright test --trace off --workers=3` against `vite preview --outDir dist-test --port 4174` | **521 passed, 1 failed** (522 tests, 13.5 minutes). 56 of the tests are expected failures (tagged `@known-defect`; the list reporter marks them `✘` while they run, and the summary counts them as passed). The lint line's "61 known defects" counts numbered defects, not tests, and I have not reconciled the two numbers. The one failure is section 2 |
| Exact golden frames | `GOLDEN_EXACT=1 npx playwright test --trace off golden` | 9 passed (37 s) |
| Compatibility | `npm run compat-check` | Pass: both older builds (`Release 0` af01bc8, `before 0.2.0` f148897) opened every committed save and the warm-up; "Every change the list names was seen (12)" |
| Benchmarks | `npm run bench` (one tree, once) | Ran (3.3 minutes); table in section 4. Not a comparison and not a gate |
| Strict typing (diagnostic) | `npx tsc --noEmit --strict` | 58 errors: 57 in `index.tsx`, 1 in `test/e2e/reopen.spec.ts`, none in `src/` (technical-debt.md section 5) |
| Architecture inventory | `node scripts/architecture-inventory.mjs` | 583 tracked files; 0 layer violations; 1 import cycle, type-only (inventory.md); runs twice to identical bytes (unit test) |

## 2. The one failing test, and what is and is not known about it

`test/e2e/characterisation/c10-result.spec.ts:408`, "the face and the rows are buttons: Space and Enter choose a group, Escape folds the list, and the focus stays on the face so the next Tab goes into the group". It fails at line 436: after `Enter` on the "canon" row, `drawerStates(page)` reads the *round* group still open and *canon* shut.

- **It is the same test that failed on `main`'s own CI at commit 65e24b4**, twice (first run and a re-run), and passed on the pull request that introduced the code. It did not fail in 100 consecutive local runs, nor under artificial load, nor with a delayed toggle, when I tried earlier.
- **Here it failed in a full run with other CPU-heavy work going on beside it** (unit tests, type checks and the build). So it is load-sensitive, which fits the shape of line 436: a single, non-retrying read (`expect(await drawerStates(page))`) taken immediately after a key press, where neighbouring assertions in the same test use retrying `toHaveAttribute` and `toBeFocused`.
- **Not established:** *why* the read can see the old state. `chooseStyleGroup` (index.tsx about line 6403) sets every drawer's `open` synchronously, so a correct handler should leave nothing to wait for. The test might be reading before the key press has been delivered, or something unexpected is intervening. I have not diagnosed it further and have changed neither the test nor the code, because AC0 forbids both.
- Proposed (not done): replace the read by a retrying assertion, and look for the cause with `--repeat-each` under a CPU limiter. It needs a one-line test change and the owner's say-so, in its own pull request.

## 3. Build output (production, `npm run build`)

| Output | Size | Gzip |
|---|---:|---:|
| `dist/seesong/index.html` | 235.96 kB | 45.09 kB |
| `dist/index.html` | 9.99 kB | 2.85 kB |
| app entry chunk (`seesong-*.js`) | 228.50 kB | 73.74 kB |
| set opener (`open-set-*.js`, lazy) | 12.90 kB | 5.67 kB |
| `index-*.js` (shared) | 96.44 kB | not recorded |
| `pdf-*.js` (lazy) | 329.14 kB | 96.66 kB |
| `jspdf-*.js` (lazy) | 356.81 kB | 117.50 kB |
| `html2canvas-*.js` | 202.38 kB | not recorded |
| `index.es-*.js` | 159.67 kB | not recorded |
| `jszip-*.js` (lazy) | 97.37 kB | not recorded |
| `purify-*.js` | 22.03 kB | not recorded |
| `pdf.worker-*.js` | 1,981.64 kB | not recorded |

Entry sizes are from my first build output; sizes of generated chunk names vary per build, so a comparison should match chunks by role, not by file name.

## 4. Performance (one run, `bench/results/`, git-ignored)

The committed `bench/baseline.json` was taken on an earlier machine image ("a record, not a gate"). This run, beside it:

| Measure | `bench/baseline.json` | This run |
|---|---:|---:|
| draw 1080p conveyor, median | 23.8 ms | 22 ms |
| draw 1080p spotlight, median | 19.35 ms | 17.3 ms |
| fast export 720p | 21,998 ms | 19,451 ms |
| fast export 1080p | 55,062 ms | 51,445 ms |
| heap after build | 17.80 MB | 18.10 MB |
| heap after 50 undo steps | 57.18 MB | 57.80 MB |
| renderer peak RSS | 773.9 MB | 757.2 MB |
| hash songs (not in the committed baseline) | | 42.3 ms (plain fallback 266.9 ms) |

Every comparable measure is within the stated noise (25% for times, 2 MB for memory). Other work shared the machine for part of the run (small unit tests and a type-check), so treat times as indicative: AC8's acceptance should compare a branch with `main` using `npm run bench -- --compare main`, which alternates the two builds.

## 5. Functional and visual baseline

- **Functional:** the 522 browser tests above, grouped by the characterisation rows `C01`–`C18` in `test/e2e/characterisation/`, the known defects in `test/e2e/known-defects/`, and the feature specs (`rhythm`, `hub`, `reopen`, `open-project`, `project-ids`, `migration`, `export`).
- **Visual:** golden frames (`test/e2e/__goldens__`) compared exactly (9 passed). Pixel comparisons made during earlier work (the settings drop-down carry-across) found rendering noise of at most 9 levels in a few pixels that the same build also shows against itself, so "identical" for AC3 means the exact-golden run plus a repeated-render noise floor, not a byte-identical screenshot of every state.
- **Compatibility:** `compat-check` (section 1) and the 0.2.0 round-trip tests in `test/e2e/migration.spec.ts`.
- **Routes (read from the code and the routing tests, not the live site):** `/` redirects to `/seesong/` unless the address has `?menu`; `/?menu` shows the menu; `/seesong/` is the app; `/seesong/?set=<id>` opens a Rhythm set; `/#rhythm`, `/#pitch`, `/#notation` are library views of the root page (`test/e2e/site-root.spec.ts`, `hub.spec.ts`).

## 6. What a later slice must match

For each of AC1 to AC8, "no regression" means, at minimum: lint pass; 587 unit tests plus the new ones; 521 of 522 browser tests with the same one known-flaky exception unless fixed on its own; exact goldens 9 of 9; `compat-check` pass; the production `seesong` entry chunk no larger than 228.50 kB raw (73.74 gzip) unless the slice is meant to change it, with `open-set` and `pdf` still separate lazy chunks; no `__seesongTest` in `dist/`; benchmark measures within noise via `--compare main`.

## 7. Not verified here

- **Safari, iPhone, any real device**, including export on Safari (the plan's gate before the menu opens publicly), the iOS scroll lock, and touch drag of the resize handle: CI runs Firefox and WebKit as a non-blocking `@smoke` job only.
- **The live site** (`seesong.co.uk`): not fetched in this phase.
- **Audio by ear:** tones are checked by spectrum and timing, never by listening.
- **Branch protection:** the GitHub API answered 403 to the credentials available here.
- **The Codex automated reviewer:** at its usage limit; no reviews exist for this baseline.
- **GitHub code search** (AC-07): not used; everything above is from the local checkout.
- **CI's sharding:** the local run was one unsharded run of all 522 tests, including the `@slow` ones that CI runs in a separate job.
