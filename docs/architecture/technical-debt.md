# Technical debt and characterisation (AC0 baseline)

> Baseline `dca40a9`. Evidence only: every row names the file, line or command it comes from, and anything not read or measured is marked "not examined". Severity is about the cost of the consolidation plan's changes, not about user-visible defects (those are numbered `KD` in `test/known-defects` and listed in `docs/delivery-plan.md`).

## 1. `index.tsx`: regions and responsibilities

9,554 lines. The region boundaries below are the file's own section comments (`grep -nE '^// ---|^// ===' index.tsx`); line counts and counts of functions, listeners and top-level `let`s per region are measured by the short script in section 7. Mapping to the consolidation plan's AC2 candidates is mine and is a proposal; AC2 itself says the boundaries are "subject to the dependency inventory".

| Lines | Region (the file's own comment) | Lines | Fns | Listeners | `let`s | AC2 candidate | Tests that pin it |
|---|---|---:|---:|---:|---:|---|---|
| 49 to 132 | Undo/redo stacks; object-URL cleaner | 84 | 5 | 0 | 4 | AC2.3, AC2.4 | c13-undo, undo-pictures |
| 133 to 220 | Application state (`appState`) | 88 | 0 | 0 | 0 | AC2.2 | all |
| 221 to 1263 | DOM element lookups (`dom`, about 240 `getElementById`) and 131 listeners | 1,043 | 3 | 131 | 2 | AC2.1, AC2.13 | hooks, smoke, every spec |
| 1264 to 1339 | Touch/mouse helper, pinch zoom | 76 | 3 | 14 | 0 | AC2.13 | c05-define |
| 1340 to 1761 | File handling; board mode | 422 | 13 | 0 | 0 | AC2.5, AC2.6 | c01, c02, file-drop |
| 1762 to 2878 | Import from video (full-page capture and reconstruct) | 1,117 | 39 | 5 | 4 | AC2.5 | c03-video-import |
| 2879 to 2957 | View management; workflow stepper | 79 | 2 | 0 | 0 | AC2.1 | c14 |
| 2958 to 3535 | Custom image as tile; keep picture shape; Define symbols | 578 | 24 | 0 | 2 | AC2.6 | c05-define, keep-shape specs |
| 3536 to 3566 | Ids | 31 | 2 | 0 | 0 | AC2.2 | project-ids |
| 3567 to 4464 | Order view; cross-page helpers; round-loop marking | 898 | 36 | 4 | 2 | AC2.7 | c06, c07 |
| 4465 to 4610 | Sync logic (waveform editor) | 146 | 6 | 2 | 0 | AC2.8 | c08 |
| 4611 to 5227 | Staged scaffold removal: assignment and UI | 617 | 25 | 3 | 1 | AC2.7 | c09 |
| 5228 to 5287 | Timeline navigation | 60 | 3 | 0 | 0 | AC2.9 | c08 |
| 5288 to 5688 | Canon geometry and tail loop | 401 | 26 | 0 | 0 | AC2.7 | c09, canon specs |
| 5689 to 5763 | Timeline drag | 75 | 3 | 0 | 0 | AC2.9 | c08 |
| 5764 to 6920 | Preview; visual-settings helpers (includes the settings drop-down at about 6360) | 1,157 | 42 | 8 | 3 | AC2.10 | c10-result |
| 6921 to 7536 | Full-frame presentation modes | 616 | 12 | 0 | 0 | AC2.10 | c10, golden |
| 7537 to 8127 | Video rendering; practice videos | 591 | 23 | 1 | 3 | AC2.11 | c11, export.spec |
| 8128 to 8507 | Project persistence; manifest export | 380 | 10 | 7 | 0 | AC2.12, AC2.11 | c12-save-load |
| 8508 to 9223 | Loading a project; putting pictures back | 716 | 18 | 0 | 4 | AC2.12, AC2.4 | reopen, open-project, migration |
| 9224 to 9312 | Built-in sets (opener door, `?set`) | 89 | 2 | 0 | 0 | AC2.1 | rhythm.spec |
| 9313 to 9554 | Snapshot undo/redo engine | 242 | 6 | 1 | 1 | AC2.3 | c13-undo |

Two regions are the structure the plan hopes for: **video import** (lines 1768 to 2878, 4 owned `let`s, one overlay, no shared writes except the final `reconstructFullPageProject`) and **Rhythm opening** (89 lines, one lazy import). Two are the opposite: the **DOM lookup block** (1,043 lines that every other region reads) and the **preview and visual-settings region** (1,157 lines, 42 functions, the largest single concern).

## 2. `seesong/index.html`: regions

3,871 lines, 235,842 bytes (`wc`). One file holds four things:

| Lines | What | Bytes | Notes |
|---|---|---:|---|
| 1 to 37 | `<head>`, a small inline script (theme before paint) | about 1,000 | the only inline script |
| 38 to 2906 | One `<style>` block | 132,045 | 27 `@media` rules; 6 at `max-width: 899px`, 6 at `600px`, 3 dark-scheme, 3 for the desktop shell (`min-width: 900px and min-height: 540px`); the tokens moved out to `src/ui/tokens.css` in the menu work, so this is layout and components only |
| 2908 to 2977 | The pictogram sprite: 64 `<symbol>`s | about 18,000 | hand-drawn; `check-repo` verifies every `<use>` has a symbol |
| 2978 to 3868 | `<main class="container">`: header, five views (`upload-view`, `define-symbols-view`, `order-view`, `sync-view`, `result-view`), `loading-view`, overlays, footer | about 83,000 (markup, 101,388 including the sprite) | `index.tsx` reaches it by 240 element ids |
| 3870 | `<script type="module" src="/index.tsx">` | | |

Separating presentation from behaviour (AC-02) therefore means: move the style block to `src/ui/` files imported by the page (Vite handles it; the tokens file is the precedent), and decide whether per-view markup moves to templates or stays in the page. The second is the risky half: the markup is the contract with 240 `getElementById` calls and 45 `querySelector` calls, and a renamed id fails only at run time.

Accessibility fact found while reading the head: `seesong/index.html` line 11 sets `maximum-scale=1.0, user-scalable=no` (browser zoom disabled in the app; the root page does not). Not changed here; see consolidation-plan.md AC3.4.

## 3. Uncontrolled global state

| Item | Evidence | Why it matters for the consolidation |
|---|---|---|
| `appState` mutated from every region | 710 references (`grep -c appState index.tsx`) | Extracting a region into a module means passing the state in or exporting it; either needs an ownership rule first (AC2.2) |
| `let dom = {} as any` | line 222 | Every extracted module that reads `dom` will be untyped, or needs the lookup block split by view |
| 27 module-level `let` | `grep -nE '^(let|var) ' index.tsx` | Listed in module-map.md section 2; five are read by the test hook directly |
| Undo and redo stacks passed to the test hook by reference | lines 342 to 360 | The hook depends on these being arrays in one module |
| Module-level promises and counters standing in for lifecycle objects | `historyApplying`, `projectGeneration`, `projectsBegun`, `latestOpened`, `boardRevision` (8800 to 8815, 9411) | They encode ordering rules (one undo at a time; ignore a stale picture restore) that a state module must keep |
| `window` assignments | none (`grep -E 'window\.[A-Za-z_]+\s*='` returns nothing); the test hook is the only global, installed in test builds | Good: nothing in the app reads a global another file sets |

## 4. Duplicated responsibilities (candidates; evidence is counts, code not yet compared line by line)

| Responsibility | Where | Evidence | Planned owner |
|---|---|---|---|
| Decode an audio file to a buffer | 1721, 1818, 2675, 2793, 7630, 7701, 7914, 8024, 8675 | 9 `new AudioContext()` and 8 `decodeAudioData` sites across import, Sync, export and loading | AC4 audio service (not examined: whether any caches the result) |
| Draw a picture into a tile box | 27 `drawImage(` calls | Seven are the "stretch" sites the delivery plan names (B2, KD52); the rest are previews and thumbnails (not examined) | B2 `renderTile`/`fitRect`; do not extract before B2 |
| Create and decode an `Image` | 15 `new Image()`, 23 `createElement('canvas')` | B1's derivative cache is meant to be the only owner | B1 |
| Download a blob | `saveAs` (1675, 8499, 9310) and a manual `<a download>` (7650) | 4 ways | AC2.11 export |
| Unsafe string markup | 41 `innerHTML` | Not reviewed for escaping in this phase | AC3/AC8, with a security pass |
| User messages | 28 `alert(`, 0 `confirm(` | Blocking dialogs; the Reset Recording confirmation is its own overlay | AC3 presentation |
| Two timing definitions | None found: Pitch borrows `schedule` from `rhythm.ts` | | (good) |

## 5. Type safety (AC-10)

- `tsconfig.json` has `strict` off. A one-off `npx tsc --noEmit --strict` on this commit reports **58 errors: 57 in `index.tsx`, 1 in `test/e2e/reopen.spec.ts`, and none anywhere under `src/`**. By code: 31 `TS18048` ("possibly undefined"), 11 `TS2345` (argument type), 5 `TS2532` (object possibly undefined), 3 `TS7006` (implicit `any` parameter), 3 `TS2322`, 2 `TS2538`, 1 `TS2531`, 1 `TS18047`.
- So the plan's AC-10 starting point is better than "strict is off" suggests: the whole modern core is already strict-clean, and the debt is 57 spots in one file. The reason it is so few is the same reason it is weak: `dom` is `any` (line 222), so none of the roughly 240 element lookups is checked at all, and strict mode cannot see them. Making `dom` typed per view would first *increase* the error count, which is the honest cost of AC10 inside `index.tsx`.
- A strict check of everything except `index.tsx` and that one test is therefore available now without touching either (a second tsconfig included by `npm run lint`); it would keep `src/` from regressing while `index.tsx` is decomposed. This is the cheapest enforceable step in the plan and is proposed as AC1.4.
- Explicit escapes in `index.tsx`: 14 `as any`, 1 `@ts-` directive (`grep -c`). The pure layers have none (not exhaustively checked).

## 6. Documentation inconsistencies found

| Where | Says | Code or other document says |
|---|---|---|
| `docs/delivery-plan.md` line 3 | "Slices 0 and A are merged." | The same file's "Where things stand" records the menu, Rhythm and the settings drop-down as merged; the status line was not updated |
| `docs/delivery-plan.md` | No mention of the keep-picture-shape toggle (PR #49) or of what PR #50 landed for Pitch | `CHANGELOG.md` line 7 records the toggle; Pitch's slice E text still reads as if nothing is built (`src/music/pitch.ts`, `src/teach/compile-pitch.ts`, `bell` exist) |
| `docs/plan.md` line 6 | "revises the approved coding plan before any feature code is written" | Release 0, slices A to D and part of E are merged; the sentence is true of the document's origin, not of the repository |
| `docs/` | Three plans of record: `plan.md` (specification), `delivery-plan.md` (sequence), the new consolidation plan (not yet in the repository) | The consolidation plan says it must reconcile, not replace (AC section 8); it is currently an upload, not a tracked document |
| Repository root | `metadata.json` (name and description, an AI Studio export) | Referenced by nothing (`grep -rn metadata.json`) |
| Repository root | No `AGENTS.md`; no `CLAUDE.md` | The consolidation plan expects one (AC6); `CONTRIBUTING.md` (777 bytes) lists three commands |
| `test/README.md` | Describes the characterisation and known-defect suites and the compatibility check | Not reconciled here in detail (not examined line by line); the baseline counts in baseline.md are the current truth |

## 7. How these numbers were produced

Every count above is one of: `wc -l` or `wc -c` on a tracked file; `grep -c` or `grep -nE` with the pattern shown; `node scripts/architecture-inventory.mjs --stdout`; or the region script below. None required running the application.

The region script (Node, run from the repository root; the starts are the section-comment lines listed in section 1):

```js
const L = require('fs').readFileSync('index.tsx', 'utf8').split('\n'); L.pop(); // drop the empty piece after the final newline
const starts = [49, 119, 133, 221, 1264, 1340, 1557, 1762, 2200, 2879, 2922, 2958, 2991, 3127, 3536, 3567, 4211, 4465, 4611, 5228, 5288, 5356, 5689, 5764, 6921, 7537, 7842, 8128, 8508, 8779, 9224, 9313];
starts.forEach((s, i) => {
  const e = i + 1 < starts.length ? starts[i + 1] - 1 : L.length, t = L.slice(s - 1, e).join('\n');
  const n = (re) => (t.match(re) || []).length;
  console.log(s, e, e - s + 1, n(/^\s*(?:async\s+)?function\s+\w+/gm), n(/addEventListener\(/g), n(/^(?:let|var)\s+\w+/gm));
});
```

Columns: start, end, lines, function declarations (nested ones included), `addEventListener` calls, top-level `let`/`var`. Section 1 merges neighbouring rows (for example 1340 and 1557 into "1340 to 1761").
