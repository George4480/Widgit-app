# See Song: revised coding plan

> **Delivery sequence.** What is built when, and which items below ship earlier, is decided in [delivery-plan.md](delivery-plan.md). This document stays the specification.
>
> **Changed on 18 December by the owner's decisions** (the list is under "Where things stand" in [delivery-plan.md](delivery-plan.md)):
> - **Dropped:**
>   - Release 1a commits 10 to 12 (sheets, word cards, default stages);
>   - Release 3b's sheets per version and Meet the words;
>   - Releases 4 and 5;
>   - 1a commit 6f's Contrast and theme buttons (removed on 14 December);
>   - the equal-tile rule and the Fit/Fill dialog (B2).
> - **Calm motion** is "Reduce animation", one setting per device shared with Resources.
> - **Release 1b** measures the device's delay with the existing "Check the tap timing" rather than a timing clip.
> - **Do** is never fixed at C (scale point 1 sounds where the key puts it).

## Context
This plan revises the approved coding plan before any feature code is written. The teaching aims stay the same:
- link sound, picture and word in time, inside the song;
- never make pupils guess a word;
- match supports to readiness, and remove each one when it's no longer needed;
- record what each support is for.

The revision adds a safety net first (Release 0) and makes the foundations stricter:
- three separate timing parameters;
- track alignment checked across the whole recording;
- a deterministic teaching timeline rendered from an immutable snapshot;
- a bounded image cache;
- calm motion in every mode;
- independently set supports;
- stronger observation sheets;
- measurable acceptance criteria for every release.

F1, F2 and F3 are the approved plan's three foundations:
- **F1:** teaching marks on tiles;
- **F2:** both tracks lined up;
- **F3:** the timeline exporter.

**Decided with you:**
- Releases go one at a time. Each starts from main once the previous PR has merged.
- A known defect is fixed only where a release already changes that code.
- One exception: the pdf.js security fix (finding 10) goes into Release 0, as its own commit.

### What the code review found that shapes this plan
References are to index.tsx unless another file is named.
1. **Reopened projects lose their pictures.** The loader always draws grey placeholder pages (7951–8000), even when the board PDF is already uploaded, so tiles without a custom picture come back blank. Dropping the PDF afterwards does nothing, although the message says it will (8062). So Release 0 builds its test projects through the app, and Release 1a restores pictures by matching the board file.
2. **Undo can throw work away.** Undo restores the snapshot before the latest one (8183–8189).
   - Many edits take no snapshot: recording, nudges, drags, clears, style changes, the latency slider, round or canon picks on the Result stage, custom pictures, and Define-view deletes, moves and resizes. One Ctrl+Z after recording timings discards the whole recording and the edit before it, and Redo doesn't bring the recording back.
   - There is no starting snapshot, so the first edit after creating a project can't be undone.
   - The word-band slider takes a snapshot on every movement, so one drag can push the whole history out.
3. **Loading is fragile.**
   - Missing keys take the previously open project's values (7929, 7935, 7941).
   - A file without `pages` throws halfway through.
   - An undecodable custom picture hangs the load for ever (7979).
4. **Timing and audio assumptions.**
   - Taps subtract a reaction allowance scaled by the recording speed (0.15 s × rate).
   - Exports run at the decoded buffer's sample rate.
   - Backing exports reuse the Full track's tap times without any alignment check.
   - There is no tempo anywhere: count-in beats come from the loop gap or the average tile length.
   - Round followers are cut off at the song's end or the last tile + 1.5 s.
5. **Motion.**
   - Only three motions follow the reduced-motion setting: the pop, the hop dot and the phrase slide.
   - At least eight don't: the fades, the duration wipe, the count-in numerals, the vertical rise, the sheet glide and its glow pulse, and the title cards.
   - Exports read the exporting computer's setting on every frame.
6. **Images and memory.**
   - Every occurrence carries its own PNG data URL, which the strips also use as `<img src>`.
   - Each undo snapshot holds all of them: roughly 1.5–5 MB with real symbol boards, or 75–250 MB at the 50-step cap. (Release 0 measured 0.53 MB a snapshot on the synthetic `long`, whose simple pictograms compress far better: 27 MB of snapshot text and a 57 MB JS heap at the cap.)
   - Once the order exists, a replaced picture doesn't reach the video, except in sheet mode, so what the video shows depends on the presentation mode.
   - PDF pages are rasterised once at 2× and enlarged 3–4× at 1080p, with the browser's default (low) smoothing.
   - PDF documents, video-import frames and object URLs are never released.
7. **Drawing is synchronous, and exports share the screen canvas.**
   - The fast renderer calls `drawFrame(t)` synchronously for every frame (src/render.ts).
   - Exports draw into the preview canvas. Undo during an export resizes it mid-render, and Enter can start a second render. A second export started during the first corrupts both.
8. **Save format.** There have been 24 additive changes since 7 July. `version` is always "0.1.0" and is never read.
9. **Test environment.**
   - Headless Chromium on localhost supports both export paths: WebCodecs (VP9/VP8 video, Opus audio) and MediaRecorder. `captureStream(0)` with `requestFrame()` is also available.
   - Two browser builds are installed for Playwright 1.63.0: a pinned Chrome for Testing 158, the default, and Playwright's own 153.0.8010.12, which is the build CI would download. A wrapper adds font-rendering flags to both. Firefox and WebKit aren't installed.
   - Canvas text uses generic font families, and Georgia isn't installed: Chromium draws `sans-serif` as Liberation Sans and `Georgia, serif` as Liberation Serif. So golden frames depend on the fonts installed.
   - The default AudioContext runs at 44.1 kHz and reports an output latency of 0. An OfflineAudioContext at 48 kHz works.
   - There are no tests, CI, fixtures or `node_modules` yet.
   - Nothing declares the `?url` import at index.tsx:3, because tsconfig has no `vite/client` types, but a `@ts-ignore` above it keeps `npm run lint` passing.
   - The analytics script is added when the module loads (index.tsx:18). Everything else, including the pdf.js worker, is served from the same origin.
10. **Dependency advisories** (OSV database, for the locked versions).
   - **pdf.js 3.11.174: CVE-2024-4367 (high).**
     - Opening a crafted PDF can run script in the app's page, because `getDocument` (2674) uses the default `isEvalSupported: true`.
     - It's fixed in pdf.js 4.2.67. For 3.x, the published workaround is `isEvalSupported: false`.
     - **Decided with you:** this one-line fix goes into Release 0, as its own commit.
   - **jsPDF 2.5.1: 12 advisories, 2 of them critical.**
     - The app uses only the constructor, `addImage` with its own JPEG, and `save()` (1507–1515).
     - It uses none of the affected paths: Node file reads, new-window output, GIF and BMP decoding, form fields, `addJS`, annotations and XMP metadata. So exposure today is low.
     - The observation sheets would be built on it, so Release 1a upgrades it first.
   - **Vite 6.4.3: dev-server advisories,** fixed in 6.4.4.
     - The dev server listens on every network interface (`host: '0.0.0.0'` in vite.config.ts).
     - Production builds aren't affected.

### Releases at a glance
| Release | PRs | Delivers | Size | Needs |
|---|---|---|---|---|
| 0 | 1 | Regression tests, reference projects, migration tests, benchmarks, CI, and the one-line PDF security fix | Large | – |
| 1 | 1a, 1b | **1a:** image cache, sharp pictures, pictures restored when a project is reopened, calm motion, safe undo and loading, export lock, observation sheets and word cards. **1b:** three timing parameters, timing check and clip, alignment check | Large | 0 |
| 2 | 1 | Teaching marks, a new picture per tile, independent visual supports, rhyme marks, word cards and sheets that use the marks | Medium | 1 |
| 3 | 3a, 3b | **3a:** immutable snapshot, teaching timeline, exports on the timeline (nothing visible changes). **3b:** practice versions, voice level, echo, preparation, count-ins, repeats, transitions, Meet the words | Large | 2 |
| 4 | 1 | Slower speeds that keep the pitch; second-songboard pairing | Medium | 3 |
| 5 | 1 | Live teaching mode | Medium | 4 |
| 6 | 1 | Ostinato row | Small | 3 |

## Where each requirement is covered
| # | Requirement | Where |
|---|---|---|
| 1 | Release 0: regression tests, reference projects, migration tests, benchmarks | Release 0 |
| 2 | Separate anticipation, alignment and equipment latency | Shared models: Timing; Release 1b commits 1–2 |
| 3 | Alignment checked throughout, with drift and incompatibility detection, confidence and manual correction | Shared models: Alignment; Release 1b commits 3–4 |
| 4 | Deterministic teaching timeline rendered from an immutable snapshot | Shared models: Snapshot and timeline; Releases 3a and 3b |
| 5 | Bounded, resolution-aware, de-duplicating image cache with explicit memory management | Shared models: Image cache; Release 1a commits 1–5 |
| 6 | Calm motion in every presentation mode | Release 1a commit 6; Release 3b (transitions, cards); Release 5 |
| 7 | New-picture uploads per tile in Release 2; second-board pairing stays in Release 4 | Release 2 commit 2; Release 4 commit 5 |
| 8 | Visual, auditory and temporal supports set independently, not as forced linear stages | Shared models: Supports; Release 2 commit 3; Release 3b commits 1–3; Release 4 commit 3 |
| 9 | All existing functionality preserved | Ground rules; Release 0; a "Nothing else changes" row in every release |
| 10 | Browser-level integration tests as well as unit tests | Release 0 test stack |
| 11 | Sheets that separate participation, independent retrieval, prompted retrieval, decoding and generalisation | Shared models: Observation sheets; Release 1a commit 10; Release 3b commit 4 |
| 12 | Measurable acceptance criteria | A table for every PR |

## Ground rules (every release)
- **Preserve:** rounds, canons, sync, presentation modes, exports and project management keep working, and Release 0's tests stay green.
  - Any intentional change is listed under "Intentional changes" in `CHANGELOG.md` and in the PR.
  - **Marked commits:**
    - A commit that intentionally changes output or behaviour updates every expectation it affects, in that same commit. That covers golden images, characterisation assertions, expected-state JSONs and recorded PCM hashes.
    - Its subject is marked **[visual]**, **[audio]**, **[behaviour]** or **[fix]**, so every commit stays green.
    - The changelog lists the test IDs it touched.
    - No other commit may change an expectation.
  - Each release's "Nothing else changes" row means: every earlier test passes, apart from expectations updated in that PR's marked commits and expected-fail tests turned into passes by its [fix] commits.
- **Known defects (decided):**
  - Release 0 records each defect as an expected-fail test, with a note.
  - A release fixes a defect only where it already changes that code. The fix is its own commit, marked **[fix]**, and listed in the changelog.
  - The expected-fail test then becomes a normal test.
- **Security advisories** follow the same rule, with one exception you approved:
  - The pdf.js fix goes into Release 0.
  - The Vite patch goes into Release 0's tooling commit, which already changes the lockfile.
  - The jsPDF upgrade goes into Release 1a, just before the sheets are built on it.
- **Privacy:**
  - Nothing from the private research goes into the public repo, PRs or commit messages. The same applies to pupil data, Widgit symbols and commercial audio.
  - Teaching text in the app (move-on guidance, card wording, sheet definitions) is written fresh from public guidance.
  - Reference projects are synthetic.
  - `test/private/` lets real boards and songs be checked locally: each private spec is built through the UI and round-tripped through save and load. (Release 0 found that the other suites name fixed synthetic projects, so they aren't run privately.) It is git-ignored, as a folder or a link to one, and a check fails the build if any file in it is tracked.
  - Private runs use their own Playwright project. Its snapshot folder, output folder and report folder are all inside `test/private/`, and it never updates snapshots outside it. With `SEESONG_PRIVATE=1`, a test stops before it opens a page if its output or snapshot path is anywhere else.
  - Private benchmark output is written only under `test/private/`.
  - Evidence in PRs comes only from synthetic projects.
- **No unrelated restructuring:** new code goes into `src/` modules, and index.tsx changes only where a release needs it.
  - The one large move is Release 3a's draw path into `src/draw/`.
  - That move is what lets an import check and the type checker guarantee that drawing sees only the snapshot.
- **Accessible new UI:**
  - labelled controls;
  - full keyboard use;
  - a polite live region in each view where settings change. Today the Sync view has the only one for settings: the Result view's round and canon status lines don't announce stage changes.

  Every release that adds UI is checked for this by an accessibility-tree snapshot and a keyboard-only browser test. The check is part of each "Nothing else changes" row.
- **Commits and PRs:**
  - Every commit passes lint, build, unit tests and browser tests.
  - Commit messages end with the session attribution lines. Apart from that required trailer, no model identifiers appear in code, commit text or PRs.
  - `npm run compat-check` runs once per release, from Release 1a on.

## Branches and review (decided: one at a time)
- **Branches:** Release 0 goes on the session branch `ccr-091d37a2-7t2n1s`. Later releases go on `ccr-091d37a2-7t2n1s-r1a`, `-r1b`, `-r2`, `-r3a`, `-r3b`, `-r4`, `-r5` and `-r6`.
- **Order:** each PR opens as a draft. Once you've merged it, the next branch starts from the updated main.
- **PR text:** a technical summary, the commits, the acceptance checklist with evidence, the intentional changes and the [fix] list. If the repo has a PR template, its headings are followed.
- **Reviewing moves:** `git diff --color-moved` shows where code was only moved.

## Release 0: safety net (no user-visible change)

### Test stack
- **Install:** `npm ci` comes first, because there is no `node_modules` yet. Node 22 is used here and in CI.
- **Unit tests:** Vitest 5.1 runs pure modules in Node (`npm run test:unit`). It supports the locked Vite 6.4 and Node 22.
- **Browser tests:** Playwright Test, pinned exactly to `1.63.0`, with no caret (`npm run test:e2e`).
  - Only that version's browser builds (revision 1243) are installed here, and browser downloads are switched off. A newer version would look for builds that aren't here.
  - The tests run against a test-mode build (`vite build --mode test`) served by `vite preview` at `http://localhost:4173`.
    - Localhost is a secure context, which WebCodecs and `navigator.deviceMemory` need.
    - An address such as `0.0.0.0` isn't a secure context.
  - Checks that need a canvas or audio run on a harness page, `test/harness/index.html`, that imports `src/` modules.
  - Traces are off by default (`--trace off`). They are switched on only to debug a failure.
- **One browser build everywhere:**
  - The npm scripts set `CHROMIUM_HEADLESS_SHELL=playwright`, so tests here run Playwright's own headless shell, 153.0.8010.12. CI downloads the same build.
  - The Playwright config passes `--font-render-hinting=none`, `--disable-lcd-text` and `--force-color-profile=srgb` itself, so CI gets the flags that the local wrapper adds.
  - Commit 1 checks that the browser version and the export codecs are the same here and in CI.
- **Reproducible fonts:**
  - `FONTCONFIG_FILE` points at a configuration that offers only open-licence (OFL) fonts committed under `test/fonts/`. So `sans-serif`, `serif` and `Georgia` can resolve only to those files, here and in CI.
  - Commit 1 checks the font files Chromium actually uses, through the DevTools call that reports them (`CSS.getPlatformFontsForNode`).
  - `fc-match` doesn't predict Chromium's choice: it reports Inter where Chromium draws Liberation Sans.
- **Audio timing:**
  - Timing and alignment tests render through an `OfflineAudioContext` at an explicit sample rate.
  - Equipment latency is injected, never measured, because the default AudioContext here runs at 44.1 kHz and reports an output latency of 0.
  - An init script makes the app's default AudioContext run at 44.1 kHz in every test, without touching app code. So recorded PCM hashes match here and in CI.
- **Lint:**
  - Commit 1 first runs `npm run lint` on today's code.
  - Lint passes on today's code: a `@ts-ignore` covers the undeclared `?url` import. The hook's `import.meta.env` check needs Vite's client types, so commit 2 adds `src/vite-env.d.ts` (`/// <reference types="vite/client" />`).
  - If other type errors exist today, they are recorded in `test/lint-baseline.txt`. `npm run lint` then runs `scripts/lint-baseline.mjs`, which fails on any type error not in that file.
- **Other browsers:** Firefox and WebKit aren't installed here. A non-blocking CI job runs a smoke subset in them, with no golden frames.

### Test hooks
- **Reuse the existing probes:**
  - `window.__seesong`: the live appState;
  - `__importProbe.frameAt(t)`: draws the preview frame at time *t* at the preview canvas size and returns a PNG (289);
  - `__canonProbe`, `__scaffoldProbe` and `__detectTiles`.
- **Add one module, `src/testing/hooks.ts`.** It loads only when `import.meta.env.MODE === 'test'`, so production builds drop it. All its hooks hang off one global, `window.__seesongTest`. index.tsx gains a few guarded lines that give it:
  - a `ready` promise, resolved at the end of `init` (330);
  - `forceExportPath('fast' | 'realtime')`, a setter for the cached `_fastPathChoice` (7206);
  - read-only views of `undoStack` and `redoStack` (37–38);
  - `frameAtSize(t, height)`, which wraps the existing high-resolution begin and end functions;
  - `exportFrameAt(kind: 'single' | 'stage' | 'progressive', t, height, {stage})`, which returns exactly what that export draws at *t*, title cards included.
- **State accessors:**
  - Tests read state only through accessors in `hooks.ts`: `getOrder`, `getTimings`, `getStyle`, `getStages`, `getRound`, `getCanon`, `getView` and `getTiming`.
  - They never read `window.__seesong` fields directly.
  - A later commit that restructures state updates the accessor, not the tests.
- **No hook needed:**
  - the real-time path can also be reached by deleting `window.VideoEncoder` in an init script;
  - the analytics request is routed to a stub.
- **Production check:** a test boots the production build, which has no hooks, and checks that it starts.

### Reference projects (synthetic, deterministic, built through the app)
- **Generator.** `test/fixtures/generate.mjs` (seeded) writes to the git-ignored `test/fixtures/out/`. So no binary files are committed apart from the test fonts.
  - **When it runs:**
    - `pretest:unit`, `pretest:e2e` and `prebench` run it. (A plain `pretest` would run only before `npm test`.)
    - The Vitest and Playwright global setup also run it whenever `test/fixtures/out/` is missing or older than the generator.
    - Two runs give byte-identical files.
  - **Its own writers.** The generator writes PDFs and PNGs with small built-in writers, using Node's zlib, not with jsPDF. So fixture bytes never change when the app's dependencies do, and no old jsPDF is needed in the test tools.
  - **Boards.** Each tile is a simple vector pictogram above a word. Some tiles hold a small embedded raster picture, as exported symbol boards often do.
    - PDFs:
      - A4 portrait 4×4;
      - A4 landscape 6×3 with blank cells;
      - a two-page board;
      - a three-page A4 portrait board with 40 tiles, for `long`;
      - a second board with the same layout but different pictures, for Release 4.

      Text uses the standard Helvetica font.
    - An image board: three PNG pages. This covers the `img:` picture route, which behaves differently from PDF tiles.
  - **Audio** (WAV).
    - *full* = backing plus a "voice": a tone burst at each known word onset, its pitch stepping through an 8-note pentatonic cycle (neighbouring words differ; the pitch repeats every 8 words).
    - *backing* = chords plus a click on every beat.
    - Lengths: 8 s, 30 s and 180 s.
    - Variants:
      - backing 350 ms late;
      - backing drifting by +300 ppm;
      - a different song;
      - an 8 s section missing;
      - 44.1 kHz and 48 kHz versions.
- **Project specs** in `test/fixtures/projects/*.json` (synthetic): which board and audio, the order, the tap times, custom pictures, and the round, canon and stage settings. Every reference project keeps the default style, latency and grid settings; f13-current, which sets them away from their defaults, is saved again and checked instead (see Historical save formats).
  - Every spec sets the number of stages and each stage's mask mode explicitly, so changing the defaults for new projects never changes a reference project.
  - `basic`: one page, 16 tiles.
  - `multipage-repeats`: two pages, repeated tiles, one custom picture, and three stages.
  - `image-board`.
  - `round`.
  - `canon`: with phrases and a tail loop.
  - `long`: three pages, 40 tiles, 60 occurrences and a 3-minute song, for benchmarks and memory.
  - `micro`: 8 s and 4 tiles, for the real-time and progressive export tests.
  - `board-mode`: characterisation tests, because board mode has only the Define view, and a round trip that is an expected failure until 1a commit 7 enables its Save (KD01).
- **`buildProject(page, spec)`** drives the real flow:
  1. upload the board and audio;
  2. Create, which runs detection;
  3. set the order in the Order view;
  4. record timings with exact taps: the audio is paused and `currentTime` set before each press, with N + 2 presses for N tiles;
  5. apply the settings through the Result controls.

  Each project is built once per test worker and reused for all its frames.
- **Fixtures from built projects:**
  - The JSON saved from each built project is that project's current-format fixture. Today that is format 0.1.0.
  - Saved JSON is used by the save, load and migration tests. The committed 0.1.0 files of `micro` and `basic` also open projects for rows 13–16, the export tests and some known-defect tests, one more reason why files of older versions never change.
  - **Committed formats:** once a later format exists, the regenerated JSON would be in the new format, so older files would disappear. So every reference project's saved JSON is committed under `test/fixtures/formats/<version>/` (`board-mode`'s from 1a commit 7, which enables its Save), with an expected-state JSON. These files are synthetic.
    - Each round trip compares its save with the committed file of the same version. So the commit that first saves a new version writes that version's files, and each later commit that changes what a reference project saves rewrites them, in that same commit. Files of older versions never change.
    - A browser upgrade can change the PNG bytes of a custom picture, which the app encodes again on save, so that commit rewrites the current version's files too.
    - The recorded state is compared only on the keys it lists, so a hook that later reads more doesn't force the files to be rewritten.
  - The migration suite loads every committed format in a fresh page.

### Historical save formats
Thirteen fixtures, one for each loader branch, hand-built from that commit's save code, plus four malformed files.
- Each loads in a fresh page, and the resulting order, timings, style, stages, round, canon and view are compared with an expected JSON.
- Expected-state JSONs are compared only on the keys they list. A key added later must equal its documented default.

| Fixture | Mirrors | Exercises |
|---|---|---|
| f01-base | 252ddca | "Widget Machine"; a per-page `sequence` with a repeat, and one empty page; no timings; a custom picture |
| f02-all-empty | 252ddca | every page sequence empty, so every tile plays in page order |
| f03-global | 3d001ab, fd75962, 1d47268 | `globalSequence`; round fields; `sheetMode: true` loads as sheet mode |
| f04-round-marks | e65b008, 92b8d9e, 88050ce | "See Song"; `round {start, end}`; count-in fields |
| f05-canon-legacy | 02798e7 | `roundCanon` and `roundEntries` with 4 voices, which loads as a 3-voice round; old keys kept |
| f06-canon | 86fc836, 0ff2f14 | canon fields; a resumable and a non-resumable `currentView` |
| f07-stages-early | fb7b857 | scaffold without `levelModes`, so every stage is blank; `removalLevel` |
| f08-grid-reduced | 9bcca6e, 061e725, 3656b0f | `gridConfig` with one key; `canonStarts` and `canonEnds`; `exportRes` |
| f09-timings | 870fc3c, 169bcaf | `timings`; canon loop |
| f10-level-modes | f5a336e, 5a63419 | `levelModes` and `wordBand`; `durationFill`, `activeCard` and `beatPulse` |
| f11-presentation | b9b42ed | `presentationMode`, plus an unknown value that falls back |
| f12-phrases-inferred | before 57a4e1e | no `canonPhrasesEnabled`; phrases switched on because `canonStarts` is set |
| f13-current | 5ee6c68 | today's format, with every field set and all settings but two away from their defaults; saved again and checked against its own values |
| m1-no-pages | – | a file with no pages: refused with its reason, and the open project is left untouched (KD32) |
| m2-bad-image | – | an undecodable custom picture (loads with a placeholder and says so, rather than hanging; KD33) |
| m3-bad-steps | – | steps that point at missing tiles: dropped with their own timings, so the timings that remain stay with their tiles (KD34) |
| m4-wrong-app | – | rejected with the existing message |

One extra test loads a full project and then an older one in the same page. The older one takes the documented defaults for what its file leaves out, not the first project's values (KD35).

### Suites
- **Characterisation:** the checklist is in `test/README.md`. Each row has an ID (`@C01`–`@C16`), and a script checks that every ID has at least one tagged test.
  1. Karaoke and board modes.
  2. Upload: sorting files into slots by name, swapping the two audio cards, and the title. Output file names come from `projectFileBase`.
  3. Video import, both the full-board and the manual flow. The fixture is a sheet-mode WebM exported by the app in a setup step, so this is also an export → import round trip.
  4. Tile detection and the sensitivity slider.
  5. Define view: select, move, resize, marquee, delete, match colour, clear page, zoom, pan, change page, add tile, custom picture.
  6. Order view: add, repeats, insert (with placeholder timings), auto order, reset, reordering the strip, the finish confirmation.
  7. Round loop marking in the Order, Sync (`[` and `]`) and Result views.
  8. Sync: exact taps; the 0.5, 0.75 and 1 speeds; nudges; dragging on the timeline; warning badges; clearing.
  9. Stages: assigning tiles, levels, mask modes, the word band, applying to matching tiles, clearing.
  10. Result: all six presentation modes (conveyor, vertical, sheet, spotlight, phrase line, now/next), the style controls, the latency slider, the transport, round and canon settings, status texts.
  11. Exports:
      - Full and Backing on both paths. With no backing file, Backing gives a silent video of the Full length.
      - Stage videos, as one file or a zip.
      - The progressive video.
      - Board PDF (page count, page size and the embedded image, read with pdf.js rather than compared as bytes), board images and the manifest.
      - The sync-issues confirmation.
  12. Save and load, including "Widget Machine" files, with the board and audio uploaded first as the app expects.
  13. Undo and redo, including the 50-step cap.
  14. Start over, and the stepper.
  15. Theme, high-contrast and motion toggles.
  16. Keyboard shortcuts.

  These behaviours are recorded as they are, not treated as defects:
  - round followers are cut off at the song's end or the last tile + 1.5 s;
  - the canon leader's tail loop doesn't count towards the export length;
  - in a gap between tiles, the conveyor is empty and sheet mode returns to the top;
  - untimed tiles match any time;
  - the preview goes back to 0 after an export;
  - the export length uses the last tile in the order, not the latest end time;
  - a round's entry gap is measured start to start, while its repeating phrase runs to the end tile's end;
  - after a fast-path failure, that export size uses the real-time path for the rest of the session.
- **Known defects:** expected-fail tests, each with a note.
  - A reopened project doesn't restore its pictures, even with the board uploaded, or dropped in afterwards.
  - Undo problems:
    - one undo after an edit that took no snapshot discards that edit and the one before it;
    - the first edit after creating a project can't be undone;
    - one drag of the word-band slider can push out the whole history;
    - Undo during a recording resets it, but the audio keeps playing.
  - Loading problems:
    - missing keys take the previous project's values;
    - a file without `pages` half-applies;
    - a bad custom picture hangs the load;
    - steps that point at missing tiles shift the timings.
  - A replaced picture doesn't reach the video (except in sheet mode), the Order thumbnail or the mask colours, which are cached by tile position. Moved or resized tiles keep their old thumbnails.
  - The Motion button:
    - doesn't calm the canvas or scripted scrolling;
    - isn't remembered after a reload;
    - doesn't report its state to screen readers.

    Exports follow the exporting computer's setting instead.
  - Export problems:
    - keyboard input during an export reaches the app (undo, or a second render);
    - a second export started during the first corrupts both;
    - the stage tag in a file name is read after the render.
  - The latency slider's "Later" end makes pictures appear earlier, and undo doesn't move the slider.
  - After swapping the audio cards, the file lists are stale, and the × beside a listed name removes the other file.
  - Save stays disabled in board mode until the first undo snapshot.
  - Nudges and drags don't stop at the tile's own end.
  - Stage changes made on the Result stage aren't announced to screen readers. Release 2 fixes this, in a [fix] commit, before it adds stage controls to the Result view.
  - Video-import frames and their object URLs are kept after a project is created from them (index.tsx 1641, 2368).
  - **Tile cards change size with their pictures, and round and canon cards overflow their lanes** (raised by you while reviewing the first golden frames).
    - Every mode fits each picture into a box, then draws the card and ring around the fitted picture, not around the box (`drawSym`, `drawModeTile` and `drawVoiceConveyor`). So a card's size follows its picture's shape:
      - a picture with its word underneath gets a tall, narrow card;
      - a picture without a word gets a shorter one;
      - a tile the detector cut slightly differently, or whose box was resized in the Define view, gets a different card.

      Words are one cause, not the cause.
    - In rounds and canons, each lane also mixes sizes: the highlighted card is 1.1× and its neighbours 0.7× and smaller.
      - The highlighted picture alone is 0.92 of the lane height at the default size (1.1 × 200/240).
      - Its padding (12 px × frame scale) and 3 px ring don't shrink with the lane.
    - Lanes are drawn top to bottom, so each lower voice's card is drawn over the bottom of the one above. The overlap is 8 px at 640×360 and 15 px at 1280×720 with 3 voices, and the top voice's card is cut off by the frame edge.
    - It happens with 2, 3 and 4 voices, and a larger active size (the slider goes to 2.0) makes it worse.
    - **Two expected-fail tests.** Both read card rectangles from the canvas calls themselves: the test wraps the canvas path methods while a frame is drawn, with no app change. They cross-check the highlighted card by finding its ring's colour in the pixels.
      - In rounds and canons, every card in a lane, the highlighted one included, is the same size. Each card and ring lies inside its own lane, with 4% of the lane height clear at each edge.
      - On a project in which one tile's box has a different shape from the rest (resized to half its height in the Define view), the highlighted card has the same width and height (±1 px) for every tile. This is checked in every mode that draws one. A custom picture can't serve as the odd shape: it is stretched to its tile's box (the next defect).
  - **A custom picture is stretched to fill its tile's box** (found while writing the test above). `buildFlatSymbolFor` (index.tsx 4028) draws a replaced picture at the tile's width and height, and sheet mode does the same on the page (6679). So a picture of a different shape from its tile is squashed or stretched in every mode. One expected-fail test: the custom picture's drawn width-to-height ratio is within 1% of its own.
- **Defects found while writing the tests.** `test/README.md` numbers every known defect, KD01–KD54, one ID per defect (several tests may share one). These were not in the list above. Under the rule you chose, each is fixed only where a release already changes its code:

  | KD | Defect | Fixed in |
  |---|---|---|
  | KD13 | Finish with an unchanged order asks to rebuild the tiles and discards the timings | 1a 7h |
  | KD18 | In the Sync view, Enter and Space start or advance a recording wherever the focus is: in a confirmation, on a button, on a nav-strip tile | 1a 8f |
  | KD19 | A press after a finished recording starts a new one and clears every timing without asking | 1a 7g |
  | KD20 | With tile 1 at 0 s, the record button says START RECORDING although every tile is timed | 1a 7g |
  | KD22 | A timeline drag can move a tile's start before the previous tile's start | 1a 7f |
  | KD23 | Pressed stage, preview and mode buttons lose their highlight, although `aria-pressed` is right | 2 3g |
  | KD27 | The warning that a mode can't show the round or canon goes into a section that mode hides, so it is never seen | 2 3f |
  | KD39 | Undo restores the detected tiles but leaves the sensitivity slider at the undone value | 1a 7h |
  | KD47, KD48 | Contrast isn't remembered; Contrast and the theme don't report their state | 1a 6f |
  | KD49 | At phone width a click on Contrast or Motion shows the words its label hides | Fixed in the UI overhaul (the toggles now keep their label in its own span); no longer in 1a 6f |
  | KD50 | Ctrl+Z and Ctrl+Y do nothing while a slider has the focus | 1a 8f |
  | KD51 | The sync-issues warning doesn't take the focus or close on Escape, and Enter behind it opens a second one | 1a 8f |
  | KD52 | A custom picture is stretched to fill its tile's box in the presentation modes. The board PDF and image downloads, the Define and Order canvases and the step thumbnails stretch it too (index.tsx 1522, 1561, 3052, 3388, 3488); 5f doesn't change those, so they stay as they are | 1a 5f |
  | KD53 | A file from before the reading order (252ddca) that orders some pages and not others loses the unordered pages from the song, and the load still reports success | 1a 0f |
  | KD54 | The canon picker's pressed voice button and its voice badges have text under 4.5:1 on the voice colours (4.3:1 on voice 2's red; the badges 3.2:1 to 3.9:1) | **Not scheduled** |
  | KD03–KD06, KD08, KD09 | Video import: the capture misses tile changes (micro's video keeps no frame for its first and last steps); Apply crops later frames to a neighbouring tile and re-ticks unticked frames; after Create, the sensitivity slider shows its old value; the crop editor's slider has no effect; Reconstruct recovers 2 of the 8 steps of a sheet video | **Not scheduled**: no release changes this code |
  | KD10 | After re-detecting with tiles selected, the next press on the Define canvas throws | **Not scheduled** |
  | KD11, KD12 | Zoom doesn't enlarge the board at desktop widths; a press on stacked tiles picks the oldest | **Not scheduled** |
  | KD15–KD17 | Auto order and Clear (page) leave the round loop outside the order; the Sync nav strip's loop marks aren't redrawn | **Not scheduled** |
  | KD37 | Play and Pause on a project loaded without its song raise an uncaught error | **Not scheduled** |
  | KD43 | The stepper doesn't tell screen readers the current step | **Not scheduled** |

  The not-scheduled rows need a decision from you: leave them recorded, or schedule them as exceptions, as the PDF fix was. I'd schedule the video-import group and KD10 (a crash) first.
- **Golden frames.**
  - Coverage:
    - `basic`, `multipage-repeats` and `image-board` in all six modes;
    - `round` and `canon` in conveyor only, because the other modes don't draw them;
    - key times: half a second before the first tile (mid-way through the intro fades), first tile, mid-tile, ±1 frame around a tile change, and the end. No key time falls on the frame of a tile change, the round and canon quarter points included;
    - sizes: 640×360, the preview canvas as `frameAt` draws it (through `frameAtSize(t, 360)`), plus a 1280×720 set through `frameAtSize`;
    - a 1920×1080 set through `frameAtSize`: `basic` in every mode, mid-way through tile 3;
    - `multipage-repeats` at each of its stages, in conveyor and sheet modes, at mid-tile and at the end;
    - the beat pulse turned on, which is the only thing that draws the conveyor's pop and hop dot, and then reduced motion emulated on for the modes it affects today (conveyor, phrase line). One frame into a tile, the reduced-motion frame must differ from the pulse frame.

    That is 267 PNGs, about 8 MB.
  - Capture: frames are taken at exact times, never from screenshots of playback, at DPR 1, after the images have decoded and `document.fonts.ready` has resolved.
  - Comparison: `toMatchSnapshot` with `threshold` 0.02 and `maxDiffPixelRatio` 0.002 by default.
    - A pixel counts as different only when its colour moves by more than about 5 levels of grey. Playwright's default threshold, 0.2, would allow about 52, so a lighter background would pass.
    - Up to about 460 pixels at 640×360 may differ by more than that, so this can't show identity.
    - Commits and criteria that claim identity therefore run with `GOLDEN_EXACT=1`, which allows no differing pixel: Release 0 commit 10, 0.6, 0.11, 1a commit 2, 1a.7, 2.7, 3a commits 1–8, 3a.1, 3a.4, 3b.4 and 4.10.
  - Stability is checked with `--repeat-each=3`.
- **Exports.**
  - Duration:
    - fast path ±1 frame;
    - real-time path ±200 ms. A MediaRecorder WebM file's duration field can't be relied on, so the test measures the file's blocks.
  - Audio starts within 1 frame of the video.
  - Both a video and an audio track are present.
  - First and last frames are not blank.
  - The file names inside stage zips are checked.
  - The progressive video's duration = (levels + 1) × (2.5 s + song), checked on `micro`.
  - The SHA-256 of the decoded PCM of every reference project's fast-path Full and Backing exports is recorded in `test/expected/pcm.json`. Decoding is at 48 kHz in an OfflineAudioContext. Later releases compare against it.

  The real-time path is timed by the live audio clock, so its frames are never compared.
- **Migration:**
  - all 17 fixtures, the two-project test above, and every committed format under `test/fixtures/formats/`;
  - save → load → save gives a deep-equal file for every reference project, apart from `date` and the fields reset on load. The reference projects keep the default style, latency and grid settings, so f13-current is also saved again and checked against its own values.
- **Harness checks:**
  - `detectTiles` on the synthetic boards, compared against results recorded from today's code;
  - scaffold mask drawing;
  - codec choice.
- **Network:** only same-origin requests during the whole suite. The analytics request is stubbed.

### Benchmarks (`npm run bench`, not part of `npm test`)
- **Measurements** (on `long`):
  1. WebCodecs export of a 60 s clip at 720p and 1080p: wall time and frames per second.
  2. Real-time path on a 20 s clip: wall time ÷ clip length.
  3. Progressive export of `micro`.
  4. Preview drawing time, median and p95, at 640×360 and at 1080p.
  5. Memory, read through the Chrome DevTools Protocol:
     - peak JS heap;
     - renderer memory;
     - heap after 50 undo snapshots.

     From Release 1a, also the cache's own byte count and its preparation time at 1080p, because decoded bitmaps aren't in the JS heap.
- **Comparing:** `npm run bench -- --compare <ref>` builds `<ref>` in a temporary worktree and this tree, both afresh. After one warm-up run that isn't counted, it runs the two builds alternately on the same machine, the ref first in every round, so the counted runs alternate (the warm-up, on the ref, comes just before round 1), three rounds each (up to 10 with `--rounds`).
  - A measure fails only when all three hold: its median is more than 20% worse (a draw p95, 50%; the frames captured, a drop of more than 0.02); it is worse by more than its noise floor; and its rounds are worse beyond chance, by a one-sided exact rank test at p ≤ 0.05. With three rounds each, that means every round is worse.
  - On Release 0's two baseline recordings of unchanged code, split every way into two builds of three rounds, a median more than 20% worse failed 7 of the 20 splits, all on draw p95s; the 50% limit alone removes those failures. The order and the rank test are for a burst of other work. Simulated on the same splits, with a burst in every position making each timing in its runs 1.25 to 3 times as long, a comparison of unchanged code fails (any measure): with no burst, never; with a burst over two runs, never (40% to 60% with the limits alone; 9% to 17% with the rank test if the order were swapped every round); over three runs, 2% to 7% (40% to 50% with the limits alone). The rank test's price is power: a 30% slowdown in every round of a measure where lower is better, other than a draw p95, is caught in 86% of the splits, against 97% with the limits alone. So a failure, or a change near a limit, is confirmed with more rounds.
- **Baseline record:** `bench/baseline.json` keeps the Release 0 numbers and a machine description (CPU, cores, browser version, default AudioContext sample rate, DPR) as a record, not as the gate.
- **The bench machine** is the one that record describes: this container, with 4 cores, software rendering and a 44.1 kHz default AudioContext.
  - Later releases' absolute time limits apply only on that machine.
  - Elsewhere only the relative comparison counts, because these CPU-bound numbers don't carry over to classroom computers.
  - If that machine isn't available later, the absolute limits (1b.7, 3a.6, 4.5) are scaled by the ratio between the Release 0 build's results on the two machines, measured through `--compare`.
- **Frame comparison:** `npm run compare-frames -- <ref>` builds `<ref>` in a temporary worktree, as `bench --compare` does.
  - It compares `exportFrameAt` hashes for every frame of `micro` and one frame per second of `long`.
  - It also compares the decoded PCM hashes of the same exports.
  - Later releases use it to show that exports are unchanged.

### CI
- **Workflow:** `.github/workflows/ci.yml` runs on PRs and on pushes to main, on Node 22:
  - `npm ci`;
  - lint and build;
  - unit tests;
  - Chromium browser tests with the bundled fonts. `npx playwright install --with-deps --only-shell chromium` fetches the 1.63.0 headless shell. They run in three shards side by side, with the `@slow` tests in a job of their own, because in one job they take about 11 minutes with CI's 2 workers;
  - the tag and private-folder checks;
  - `npm audit --omit=dev`, as a report that doesn't fail the build;
  - the report is uploaded if anything fails.
- **Other jobs:** the Firefox and WebKit smoke job is non-blocking. Benchmarks run only by hand, through `workflow_dispatch`.
- **Risk:** this session may not be allowed to push workflow files. If the push is refused, I'll give you the file to add. Everything also runs through npm scripts.

### Release 0 commits
1. **Tooling:**
   - Vitest and Playwright configs, with one smoke test for each runner, so the commit is green;
   - npm scripts;
   - the font configuration;
   - the browser-build, codec and font checks;
   - the private-folder check;
   - Vite 6.4.3 → 6.4.4, a patch release that fixes the dev-server advisories. It is made before any baseline is recorded;
   - `.gitignore` gains `test-results/`, `playwright-report/`, `blob-report/`, `coverage/`, `test/fixtures/out/` and `test/private/`.
2. The guarded test hook and state accessors, `src/vite-env.d.ts`, the production-boot test, and a test that `dist/` contains none of the hook.
3. Fixture generator, with its own PDF and PNG writers, plus the project specs and `buildProject`.
4. Characterisation rows 1–5: modes, upload, import, detection, Define view.
5. Characterisation rows 6–9: Order view, round marks, Sync, stages.
6. Characterisation rows 10–11: Result view, exports.
7. Characterisation rows 12–16, plus the tag-check script.
8. Known-defect tests (expected-fail).
9. Golden frames.
10. **[fix] PDF hardening.**
    - `getDocument` (2674) opens boards with `isEvalSupported: false`.
    - A source check fails if any `getDocument` call leaves it out, including calls added later.
    - Every golden frame stays identical, which shows that boards render as before.
11. Export tests, and the recorded PCM hashes.
12. Migration fixtures and tests.
13. Harness-page module checks.
14. Benchmarks, `compare-frames` and the baseline record.
15. CI workflow.

### Release 0 acceptance criteria
| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 0.1 | Everything passes, and app code is unchanged apart from the hook and the PDF fix | 100% pass; `git diff main -- index.tsx src` shows only `src/testing/`, the guarded hook lines in index.tsx, the PDF fix and `src/vite-env.d.ts` | CI and the diff |
| 0.2 | No test code in production | `dist/` contains no `__seesongTest` and no `src/testing` module; the production build boots | build-check tests |
| 0.3 | Every feature in the inventory has a browser test | every ID `@C01`–`@C16` has a tagged test | tag-check script |
| 0.4 | Every historical format loads | 13 of 13 match their expected state; the 4 malformed files and the two-project test behave as recorded | migration suite |
| 0.5 | Round trips are lossless | save → load → save is deep-equal for every reference project, apart from `date` and the fields reset on load | migration suite |
| 0.6 | Golden frames are stable | `--repeat-each=3` passes with `GOLDEN_EXACT=1` | test run |
| 0.7 | Export checks hold | fast path ±1 frame; real-time ±200 ms; audio within 1 frame of the video | export suite |
| 0.8 | Suites are quick enough | unit ≤ 30 s; browser ≤ 10 min in CI | CI timings |
| 0.9 | Known defects are documented | every listed defect has an expected-fail test with a note | test list |
| 0.10 | A baseline is recorded | every benchmark measurement, plus the machine description | `bench/baseline.json` |
| 0.11 | The PDF fix holds | every `getDocument` call passes `isEvalSupported: false`; every golden frame is identical before and after the fix commit | source check, golden suite |
| 0.12 | One environment for pixels | local and CI runs report the same browser version (153.0.8010.12) and the same font files for `sans-serif`, `serif` and `Georgia` | environment test, run in both places |
| 0.13 | Comparison data is recorded | `test/expected/pcm.json` has an entry for every reference project's Full and Backing export; the 1080p and per-stage golden sets exist; every hook that later criteria use (`exportFrameAt` and the state accessors) has a test | file checks, hook tests |
| 0.14 | Fixtures are reproducible | two generator runs give byte-identical files (SHA-256 list) | unit test |

## Shared models

### Timing: three independent parameters (requirement 2)
| Parameter | Meaning | Stored | Applied to |
|---|---|---|---|
| **Musical anticipation** `timing.anticipationSec` | How far the picture leads the music: a teaching choice | Project | Preview, exports and live mode. It is in video time, so it doesn't stretch at slower speeds |
| **Track alignment** `timing.alignment` `{offsetSec, driftPpm, levelDb, confidence, status, method, checkedHashes}` | Where the backing track sits against the full track the taps were made on | Project | Audio taken from the backing track: exports, blends, live mode, and the alignment panel's listening loop. Cleared when either file's hash changes or the two tracks are swapped. Not used when there is only one track |
| **Equipment latency** *U* | The leftover sound delay of this computer's speakers or display that the browser doesn't report, measured by the timing check on the clock used for playback | This browser only (`localStorage`), outside project files and undo history | In-app playback and recording only. Never applied to exports |

- **Recording at rate *r*** (0.5, 0.75 or 1):
  - taps are stored as currentTime − (0.15 + *U*) × *r*;
  - while playing, the sync playhead is drawn at currentTime − *U* × *r*.
- **Preview** (always rate 1): while playing, frames are drawn at currentTime − *U*. Paused redraws stay at currentTime.
- **Live mode (Release 5):**
  - Live mode plays through Web Audio, which reports `AudioContext.outputLatency`.
  - The timing check gains a Web Audio run. It stores *U*live = measured delay − outputLatency, separately from *U*.
  - Live mode uses outputLatency + *U*live, never *U*, so no delay is counted twice.
- **Timing check** (Release 1b):
  - The app plays a repeating click with a flash on the preview canvas, on the playback clock.
  - The teacher moves a slider until the click and the flash coincide.
  - There's no tapping, so reaction time never enters *U*.
  - The setting is stored as *U*, and can be reset to 0.
- **Timing clip** (Release 1b, from the approved plan):
  - A downloadable 20-second video whose flashes are shifted from their clicks by labelled amounts, from −120 to +120 ms.
  - Played on the classroom screen, the label where click and flash coincide is that room's delay.
  - The teacher fixes that delay in the TV's or soundbar's audio-sync setting.
- **Migration:**
  - a saved `latencyOffset` becomes `anticipationSec`, so exported frames don't change;
  - saving also writes `latencyOffset` = `anticipationSec`, so older versions still read it.
- **Labelling:** the anticipation control says what it does, for example "pictures lead the music by 120 ms". This replaces today's slider, whose "Later" end makes pictures appear earlier. Positive still means earlier.
- **Undo:**
  - Undo covers anticipation and alignment.
  - Equipment latency belongs to this browser. It is outside project history and project files. Only the timing check, or its reset, changes it; undo, redo and loading never do.
- **Deferred:** the approved plan's other option, a room adjustment applied when exporting.
  - It's deferred so that an export depends only on the project file.
  - The timing clip still measures the room.

### Alignment check: F2 extended (requirement 3)
`src/audio/align.ts` holds pure functions on `Float32Array` data. They run in a Web Worker; decoding happens on the main thread, because workers can't decode audio.
1. Decode each file once (through the audio store), then downmix and resample to 22.05 kHz mono.
2. Find a rough offset by FFT cross-correlation of onset envelopes, at 100 frames per second.
3. Check windows across the whole recording: 10 s windows every 5 s.
   - Each window finds its lag within ±0.5 s of the rough offset, using the envelopes.
   - It then refines that lag on a 2 s excerpt of the 22.05 kHz waveform, using phase-weighted cross-correlation (GCC-PHAT) with sub-sample peak interpolation.
   - It records the peak height and how clearly the peak beats the next best.
4. Fit a robust line (Theil–Sen) to lag against time. This gives the offset, the drift in ppm and the residual error.
5. Estimate the level: the backing's gain against the instrumental content of the full track, by least squares over well-correlated windows. This keeps voice blends at a steady loudness.
6. Classify and act:
   - **aligned** (|offset| ≤ 2 ms, |drift| ≤ 20 ppm, residual ≤ 2 ms): nothing is applied, so tiny offsets never change Backing output;
   - **offset:** a constant offset;
   - **drift:** correctable up to 0.5%;
   - **partial** (a run of windows fails, for example a missing or extra section): never applied; the failing time ranges are shown;
   - **incompatible** (median peak < 0.3, or residual > 20 ms): never applied.
7. Work out confidence (0–1) from the median peak, the share of windows within ±5 ms of the fitted line, and how clear the peaks are.
   - **High (≥ 0.8):** applied automatically to new projects, with a notice and undo.
   - **Medium (0.5 to under 0.8):** suggested; the teacher confirms.
   - **Low (under 0.5):** never applied.
8. Manual correction:
   - offset nudges of ±1, ±10 and ±100 ms, and a drift field;
   - a listening loop the teacher places (4 s): a 50/50 mix, where misalignment sounds phasey, with an A/B switch;
   - reset to automatic, and "mark as checked".

   Accepting a correction takes an undo snapshot.
9. Applying a correction:
   - Release 1b uses the existing Web Audio export rendering. The backing source starts at the corrected offset, and its `playbackRate` corrects drift, on both export paths.
   - From Release 3a, `assemblePcm` applies the correction with its own deterministic resampler.
10. Existing projects: the check runs and reports its result, but nothing changes until the teacher applies it.

### Independent supports (requirement 8)
`src/support.ts`:
```ts
interface Supports {
  visual: {
    hide: { upTo: number } | { stages: number[] } | { marks: MarkId[] }; // which tiles are hidden; { upTo: k } = today's stage k
    hiddenAs?: ScaffoldMaskMode;          // how hidden tiles look; defaults below
  };
  auditory: { voice: number };            // 0 = Backing, 1 = Full; values between blend the two
  temporal: { speed: number; echo: boolean; echoAudio: 'backing' | 'silence';
              prepareSec: number; countIn: CountInSpec | null; repeats: number;
              transition: { style: 'cut' | 'fade'; sec: number } };
}
interface CountInSpec { beats: number; beatSec: 'project' | 'fromLine' | number }
interface PracticeVersion { id: string; name: string; supports: Supports;
                            card?: { kind: 'title' | 'guidance'; sec: number } }
```
- **`hiddenAs` defaults:**
  - `{ upTo: k }` → `levelMaskMode(levelModes, k)`, as today;
  - `{ stages: [...] }` → the mode of the highest listed stage;
  - `{ marks: [...] }` → `blank`.
- **Independent:** each version sets the three axes separately. Versions can be put in any order, skipped, or repeated with different settings.
- **No forced linear sequence:** today masking is cumulative (a tile assigned to stage *r* stays hidden at every later stage).
  - `{ upTo: k }` keeps that.
  - `{ stages: [...] }` hides only the chosen stages.
  - `{ marks: [...] }` (Release 2) hides tiles by teaching mark, for example only the rhyming words.
- **Optional presets:**
  - "Today's stages": exactly the current stage export (Release 3b);
  - "Purpose steps" (Release 2);
  - "Voice fade" (Release 3b);
  - "Slow, then full speed" (Release 4).
- **Mask modes:** `ScaffoldMaskMode` gains `newPicture` and `readWord` (Release 2), alongside `symbol | word | alternate | blank`.
- **Voice blend:**
  - *v* = 1 gives the full track and *v* = 0 the aligned backing, both unscaled, as today.
  - For 0 < *v* < 1, output = *v* × full + (1 − *v*) × *g* × aligned backing, where *g* is the level estimate.
  - With aligned tracks, this gives the instruments at a steady level and the voice at level *v*.
  - Values between 0 and 1 are offered only when alignment is confirmed. Otherwise the only choices are Full and Backing.
- **Echo:**
  - An echo pass plays the line again for pupils to answer, with the backing track or silence (`echoAudio`).
  - With `echoAudio: 'silence'`, the echo pass compiles to a play segment with audio `none`, so the pictures still move through it.
- **Count-in beat:**
  - The tempo is one the teacher enters or taps (`timing.beatSec`, chosen with `'project'`).
  - If there is neither, it is the median tile length of the line (`'fromLine'`), shown in the editor as an estimate.
  - The existing round and canon count-ins stay exactly as they are, drawn inside the song.
- **Today's behaviour maps exactly:**
  - stage *k* = `{visual:{hide:{upTo:k}}, auditory:{voice:1}, temporal: defaults}`. Stage videos always use Full;
  - a single export = the preview stage, with the chosen track;
  - the progressive video = stages 0…N, each after a 2.5 s title card.

### Snapshot and teaching timeline: F3 extended (requirement 4)
- **Snapshot.** `src/snapshot.ts` `createSnapshot(appState): DeepReadonly<ProjectSnapshot>` is an explicit projection into plain data, then deep-frozen. It isn't a clone of appState, which holds images and decoded audio that can't be cloned.
  - It holds:
    - symbols, timings, marks and stages;
    - style, scaffold, timing and alignment;
    - round and canon settings;
    - export resolution and the file-name tag;
    - calm motion, resolved once;
    - image keys for tiles, page crops and custom pictures.
  - It never holds image data or DOM objects.
  - Preview snapshots carry keys only. An export snapshot acquires cache pins when the export starts, and releases them in `finally`.
- **Drawing from the snapshot** (Release 3a), in two steps:
  1. **Switch the reads.** In index.tsx, the draw path's reads of `appState`, `cfg` and `scaffoldRenderLevelOverride` (about 120) switch to a frozen snapshot that is set for each frame.
     - First the helpers that UI code also calls: the round and canon timing helpers and `scaffoldMaskModeAt`. They take the snapshot as a parameter.
     - Then each presentation mode.
     - Golden frames must stay identical.
  2. **Move the code.** The draw path then moves, unchanged, into `src/draw/`.
     - The repo has no ESLint, and index.tsx doesn't export `appState`, so a lint rule can't do this.
     - Instead, `npm run lint` also runs `scripts/check-draw-imports.mjs`. It fails if any file in `src/draw/` imports index.tsx or `src/testing/`, or reads `window.__seesong`.
  - `_bboxCache` is keyed per snapshot, and mask colours by source ID.
- **One code path.**
  - The preview builds a fresh snapshot for every frame it draws. A snapshot is a few kilobytes, so no edit tracking is needed. That matters because many edits take no undo snapshot.
  - Exports build one snapshot at the start.
- **Compiler.** `src/timeline/compile.ts` `compile(sequence, snap): Timeline` is pure. Times are whole sample frames at 48 kHz, and video frame *i* is at *i* / fps.
  - Segments:
    - `play {song:[a,b], speed, voice, audio: mix | none, supports, fadeIn, fadeOut}`.
      - Inside a `play` segment, song time (after anticipation) is clamped to [a, b], so an echo pass never shows the next line early.
      - Today's song time is clamped only at 0 (index.tsx 6092). So for the one-segment timeline of today's exports, *b* = +∞, and the end of a video with positive anticipation is drawn as now;
    - `silence {dur, visual: hold(songTime) | blank}`;
    - `card {dur, card, audio?}`;
    - `countIn {beats, beatFrames, clicks}`;
    - `prepare {dur, nextLine}`;
    - `transition {dur, style: cut | fade}`. Always a cut when calm motion is on.
  - Repeats and echo compile into flat segments.
  - Today's rules are kept exactly:
    - one-segment duration = the longest of the song, the last tile + 1.5 s, and the canon followers' ends + 1.5 s;
    - round followers are cut off as now;
    - each progressive section's audio stops at its own end, so a section whose tiles outlast the audio ends in silence, as now.
- **Rendering.**
  - `frameAt(tl, i)` binary-searches for the segment and returns the frame description.
  - `assemblePcm(tl, store)` mixes aligned, blended or stretched buffers into Float32 PCM, with fades by sample index.
  - The fast renderer keeps its interface: `drawFrame(t)` receives seconds and draws `frameAt(tl, round(t × fps))`.
  - The real-time path quantises to timeline frames and captures each with `captureStream(0)` and `requestFrame()`, so every captured picture is one whole timeline frame. It stays the fallback for single, stage and progressive videos when WebCodecs is missing.
  - Exports draw into their own canvas, never the preview's. `calibrateEncoder` draws from the same snapshot.

### Image cache (requirement 5)
Drawing must stay synchronous, but making a picture (PDF.js, `createImageBitmap`) is asynchronous. So the cache prepares ahead and draws only from what it holds.
- **Source registry** (`src/images/sources.ts`).
  - Every picture source has a `sourceId`:
    - `pdf:<board hash>:<page>`, for a whole PDF page, which sheet mode draws;
    - `pdf:<board hash>:<page>:<tile rect in PDF units>`, for a PDF tile;
    - `img:<SHA-256 of the bytes>`, for a whole picture: an image-board page, an upload, or a custom or new picture;
    - `img:<SHA-256>:<tile rect in page pixels>`, for a tile cut from an image-board page.

    So repeats and identical uploads share one source, and tiles from one picture page don't.
  - `renderPage` and `renderTile`: PDF.js rendering with no side effects. They are used by the cache, by reopening projects (Release 1a commit 4) and by Release 4's second board. `processPdf` can't be reused, because it adds pages to the open project and writes status text (2671–2690).
  - The registry holds the bytes (or the PDF reference), and gives DOM code such as the nav strip, sync buttons and trigger strips an object URL instead of a data URL.
  - Every PDF it opens uses `isEvalSupported: false`, which Release 0's source check enforces.
  - Sources are reference-counted by the project and by undo entries, so undo never points at a missing source. A source's object URL is revoked when its last reference goes; today uploaded files' URLs are never revoked.
- **Bitmap cache** (`src/images/cache.ts`).
  - A bounded LRU of `ImageBitmap`s, keyed by `sourceId|variant|bucketPx`. Variant is `tile` or `page`, and `bucketPx` is 128 / 256 / 512 / 768 / 1024 / 1536 / 2048 / 3072 (long side).
  - The 3072 step is there for sheet mode, which fits the page to the frame width (6592). At 1080p, an A4 portrait page is drawn about 1920×2700 px.
  - The budget is set from `navigator.deviceMemory`: 96–384 MB, 256 MB by default.
  - Every evicted bitmap is `close()`d.
- **Prepare, then draw synchronously.**
  - `prepare(uses, size, mode)` takes a list of `{sourceId, drawnPx}`. In Release 1a that list is built from appState; from Release 3a, `prepareFromSnapshot(snap, size, mode)` builds it.
  - It runs:
    - before every export;
    - whenever the preview size or mode changes;
    - when the Result view opens;
    - whenever a source is added or replaced.
  - What it does:
    - It works out each source's largest drawn size, including the 1.12× pop.
    - It fills the missing entries: PDF.js renders just the tile's area; other pictures use `createImageBitmap` with `resizeQuality: 'high'`, never enlarged beyond native size.
    - It pins those entries.
  - Drawing calls `getSync(key, minPx)`. That returns the best entry the cache holds and never waits.
- **Over budget:** if the pinned set doesn't fit, `prepare` drops one size step for the largest sources until it does, and reports this in `stats()`.
- **Explicit memory management:**
  - `acquire` / `release` handles;
  - `pin` / `unpin`;
  - `clear()` when the project changes;
  - `stats()`: entries, bytes, hits, misses, evictions, pinned, downsized.

  The PDF document stays open while its project is open.
  - `page.cleanup()` runs after tile renders.
  - The app has no "close project" action, because Start over reloads the page (923). So `destroy()` runs when another project is loaded or created.
- **Drawing details:**
  - `imageSmoothingQuality = 'high'` is set on every frame, because resizing the canvas resets it.
  - `tileMaskColor` and `drawTileMaybeMasked` accept any `CanvasImageSource`.
  - `_maskScratch` shrinks after each export.
- **Missing source:** with no board uploaded, the cache gives a placeholder entry rather than an error.
- **Scope:** the preview, exports, and the DOM strips that use `imageSrc` today. The Define, detection and board-export views keep drawing as they do now.

### Audio store
`src/audio/store.ts`:
- Each file is decoded once, keyed by its SHA-256.
- In Release 1b, the store decodes as exports do today, with a default AudioContext.
- From Release 3a, decoding is at 48 kHz, the Opus encoder's native rate. That is an [audio] change, which updates `test/expected/pcm.json`.
- It holds the full and backing buffers, the alignment analysis input, and at most two stretched versions per track (Release 4), evicted least-recently-used.
- Buffers are released when the project changes.

### Observation sheets (requirement 11)
`src/print/sheets.ts` uses jsPDF. Pages are A4 landscape, and pupils' initials are written in by hand; the app stores no pupil data. Every page carries a printed key with these definitions. No code letter stands for two different things, whatever its case, so different observers code the same way. (I and P mean the same on every sheet.)
- **Participation:** takes part by singing, signing, doing the actions or using AAC. Codes: 2 (most of the song), 1 (some), 0 (not yet).
- **Independent retrieval:** when the support is hidden, produces the target word at the right point without a prompt, by singing, speaking, signing or AAC. Code: I.
- **Prompted retrieval:** produces the word after a prompt. Code: P plus the prompt type: V (picture), F (first sound), G (sign or gesture), M (adult model).
- **Decoding:** outside the song, reads a target word on a card. Codes: B (blends on their own), S (blends with support), T (tricky word read on sight), – (not yet).
- **Generalisation:** uses or recognises the word somewhere else. Record the date and a context code: N (new picture or object), L (another lesson), C (conversation), R (reading book).

There are three sheet types:
1. **In the song:**
   - One sheet per stage (Release 1a), and one per practice version from Release 3b.
   - The header shows the song, the visual, auditory and temporal settings, the "move on when…" guide, the date and the observer.
   - As in the approved plan, there are 15 rows and a notes column.
   - Columns: group ticks (EAL / SLCN / early reader / no identified need; more than one allowed), participation, then one column per key word (up to 6).
   - **Shading** marks cells where retrieval can't be seen:
     - From Release 2, a key-word cell is shaded when every occurrence of that word is visible at that stage or version.
     - In Release 1a the headers are blank, so the app can't tell which word is in which column. Only the full-support stage's key-word block is shaded.
2. **Reading the words** (Release 2): a column for each word marked decodable or tricky, with the B/S/T/– key.
3. **Generalisation** (Release 1a): for each key word, a date, a context code, and I or P.

Until key words can be marked (Release 2), the key-word headers and rows are left blank for the teacher to fill in.

**Word cards** (approved plan, Release 1a):
- A picture card (word covered) and a word card (picture covered) for every tile, drawn with `drawContentMask` from src/scaffold.ts.
- From Release 2, projects with marks print only starred or decodable tiles, using the typed word, with sound buttons. Projects without marks keep printing every tile.

## Release 1a: pictures, motion, safe editing, sheets

> **Delivery note.** Commits 0, 0f, 4 and 4f ship in slice A of [delivery-plan.md](delivery-plan.md) (with KD13 from 7h); commit 1 is split across slices A, B1 and B2; commits 2 to 3f ship in B1; 5 and 5f in B2; 7 to 8f in B3 (KD39 from 7h). Commits 6, 6f and 9 to 12 stay in this release (slice G). Nothing is built twice.

### Commits
Each refactor comes first and changes nothing; its fix follows as its own commit (the "f" commits).
0. **`src/project.ts`.** `serialize(state)` and `migrate(raw)` take over from `saveProjectJson` and `handleProjectLoadFile`, with explicit version steps.
   - `migrate` is pure. Every fixture, m1–m3 included, gives exactly today's result in this commit.
   - Files saved before 0.2.0 are normalised over frozen `LEGACY_SCAFFOLD_DEFAULTS`, so changing the defaults for new projects never changes them.
   - New saves write `version: "0.2.0"` from the first commit that adds a field (commit 4), which also writes the 0.2.0 format files (see Committed formats).
   - **`npm run compat-check`:**
     - It builds every ref listed in `test/compat-refs.json` in a temporary worktree. The list holds the merge commit of each earlier release, added after each merge.
     - It loads the new-format files there.

   0f. **[fix] Loading.**
   - Missing keys come from the defaults, not the previous project.
   - A bad file leaves the open project untouched. Validation refuses only what today's loader throws on, hangs on or cannot show: no `pages` array (or an empty one), pages or tiles that aren't objects, the wrong app, and sizes past the documented limits. Every other file that opens today still opens; a value that cannot be used is repaired and reported.
   - Steps that point at missing tiles are dropped together with their timings.
   - A file from before the reading order (252ddca) keeps its unordered pages in the song, in page order, as that version played them (KD53).
1. **Source registry and bitmap cache,** with unit tests, including the side-effect-free `renderPage` and `renderTile`. Nothing is connected yet.
2. **Connected, at today's resolution.**
   - `prepare`, `pin` and `getSync` are used in the preview and exports, and the DOM strips use object URLs.
   - `prepare` stores today's native crops: the 2× page crop, and the custom picture as decoded. There are no size buckets and no tile-area PDF rendering yet.
   - So golden frames stay identical (`GOLDEN_EXACT=1`).

   2f. **[fix]** Video-import frames and their object URLs are released once a project is created from them.
3. **Image keys** replace data URLs in flat symbols and undo history, with no visible change. Undo snapshots become small.

   3f. **[fix]** A replaced picture now reaches the video, the Order thumbnail and the mask colours. Moved or resized tiles get fresh thumbnails.
4. **[fix] Pictures restored on reopen.**
   - Saves record the board's hash and page sizes (format 0.2.0).
   - On load, pages and tiles are re-rendered with `renderPage` from the uploaded board if its hash matches, or when the board is added afterwards.
   - **Files saved before 0.2.0 have no hash.** Teachers' existing saves are like this.
     - They are matched by `sourceFiles.pdfName` or `imageNames`, page count and page sizes, which today's saves already contain (7853–7873).
     - On a match, pictures are restored, and the message names the matched file.
   - A different board gets a clear message.
   - Placeholders appear only when there is no board.

   4f. **[fix]** An undecodable custom picture loads as a placeholder instead of hanging.
5. **[visual] Sharper drawing.**
   - Turns on size buckets and tile-area PDF rendering, so PDF tiles are rendered at the size they're drawn, with `imageSmoothingQuality: 'high'`.
   - The sheet glow and caption, voice rings, band dividers and mask margins now scale with the frame size.
   - Golden images are updated in this commit.

   5f. **[fix] One tile size, set by the layout.** Commit 5 already changes how cards and rings are drawn.
   - **The rule:** every tile occupies a slot whose size depends only on the layout and the tile's role (highlighted, next or previous), never on its picture.
     - Every slot has the same shape: the project's typical tile shape, the median width-to-height ratio of its tiles.
     - Cards and rings are drawn at the slot's size.
     - The picture is fitted and centred inside the slot, never stretched or cropped.
     - Custom pictures are fitted the same way: the flat tile keeps the picture's own shape instead of stretching it to the tile's box (`buildFlatSymbolFor`). In sheet mode, a custom picture is fitted inside its tile's box on the page, over a filled card, so the printed picture underneath doesn't show around it.
     - So a tile with or without a word, a wide custom picture, and a tile the detector cut slightly differently all get the same card.
   - **Single-voice modes** keep their size roles, because they are existing settings: the conveyor's three size sliders, the larger highlighted tile in phrase line and vertical, and now/next's smaller NEXT panel. Within a role, every tile is the same size.
   - **Rounds and canons:** a lane is too short for size roles.
     - Every card in a lane is the same size, the highlighted one included. The highlighted tile is shown by its ring and stronger tint.
     - Cards, padding, ring and a clear gap at each divider are sized from the lane height.
     - Each lane is drawn clipped to itself, so nothing can spill into a neighbour or off the frame.
     - The size sliders apply only outside rounds and canons; the opacity sliders still apply.
   - Golden images for every mode are updated in this commit.
6. **[visual] Calm motion.** A new setting, `styleConfig.calmMotion` = `auto | on | off`, defaults to `auto`. In this commit `auto` follows the computer's reduced-motion setting, as today's three calmed motions do.
   - With calm motion on:
     - Conveyor: no pop or hop dot. The duration fill moves in steps, at most 3 changes a second.
     - Title cards, intro fades, spotlight and now/next fades, and stage title cards: cuts instead of fades.
     - Round and canon count-ins: the numbers stay still (no scaling or fading) and change on the beat. Above 3 beats a second they count every other beat.
     - Vertical mode: steps to the next line at each tile change, instead of rising continuously. The 50 ms lurch for untimed tiles goes.
     - Sheet mode: jumps at a line change instead of gliding, with a steady glow instead of a pulse.
     - Phrase-line slide: off, as it already is with reduced motion.
   - Exports resolve `auto` once, at the start, so a whole video is either calm or not.
   - For computers with reduced motion switched on, output changes: every motion is calmed, not just three. This is documented.

   6f. **[fix] The Motion, Contrast and theme buttons** (one toggle code path).
   - `auto` also follows the Motion button, so it now calms the canvas. Today it affects only the page around the canvas.
   - It is remembered in this browser.
   - It reports its state to screen readers (`aria-pressed`), with one fixed label instead of switching between "Normal" and "Motion" (608–612).
   - It also stops the app's scripted smooth scrolling.
   - Contrast is remembered in this browser too (KD47); Contrast and the theme report their state with `aria-pressed` (KD48). (KD49, the label span at phone width, was fixed earlier, in the UI overhaul.)
7. **[fix] Undo covers every edit.**
   - A starting snapshot is taken when a project is created.
   - A snapshot is taken after:
     - each recording;
     - Finish, which rebuilds the tile list;
     - each nudge, and each drag gesture (on release);
     - each clear;
     - each round or canon pick;
     - each style change;
     - each custom picture;
     - each Define-view delete, clear, move, resize and direction edit;
     - each slider change, on release. The word band, too, now takes one snapshot per drag.
   - Undo and Redo are unavailable while recording.
   - Save is enabled in board mode once the board exists. This commit writes `board-mode`'s 0.2.0 format files (`SEESONG_WRITE_FORMATS=1`), and its round trip becomes a normal test.
   - Clearing a page can now be undone, so its confirmation drops "This can't be undone." (776).

   7f. **[fix]** Nudges and drags stop at the tile's own end, and a drag can't move a start before the previous tile's start (KD21, KD22). Commit 7 already changes that code.

   7g. **[fix] Recording** (`handleSyncTapAction` and `updateSyncButtonUI`, which commit 7 changes): a press after a finished recording no longer clears the timings without a way back (KD19); the record button says RE-RECORD whenever timings exist, including when tile 1 starts at 0 s (KD20).

   7h. **[fix] Undo and Finish** (the snapshot restore and Finish, which commit 7 changes): Undo and Redo move the sensitivity slider and its label with the tiles they restore (KD39); Finish with an unchanged order keeps the timings without asking (KD13).
8. **[fix] Export lock.**
   - While an export runs, the page behind the progress overlay is inert. Keyboard shortcuts, style controls and the export buttons are ignored, so a second export can't start.
   - The stage tag is fixed in the file name at the start.

   8f. **[fix] Keys and focus** (the global key handler and the start of an export, which commits 7 and 8 change): in the Sync view, Enter and Space go to the focused control, not to the recording (KD18); Ctrl+Z and Ctrl+Y work while a slider has the focus (KD50); the sync-issues warning takes the focus and closes on Escape, like the other confirmations (KD51).
9. **[fix] jsPDF 2.5.1 → 4.2.x,** for the security advisories, before the sheets are built on it.
   - The app's three calls (the constructor, `addImage` and `save`) are checked against the jsPDF changelog.
   - Release 0's board-PDF test compares page count, page size and the embedded image, not bytes.
   - Fixtures are unaffected, because the generator doesn't use jsPDF.
10. **Observation sheets and word cards:**
    - one in-song sheet per stage;
    - the Generalisation sheet, with its key-word rows left blank;
    - word cards for every tile.
11. **[behaviour] Default stages for new projects:** Picture only, then Blank. Word only is still available. Older files keep their stages. The characterisation assertion for new-project defaults (row 9) is updated here.
12. **`CHANGELOG.md`.**

### Intentional changes
- Symbols are sharper, and thin lines are scaled up at 1080p.
- A tile's size no longer depends on its picture: every tile in a role gets the same card, and the picture is fitted inside it.
- Custom pictures keep their own shape, fitted inside the card, instead of being stretched to their tile's box; in sheet mode they are fitted inside the tile's box over a filled card.
- In rounds and canons, every card in a lane is the same size and fits inside the lane. The highlighted tile is shown by its ring and tint, and the size sliders apply only outside rounds and canons.
- With reduced motion on, every motion is calmed.
- The Motion button calms the canvas, is remembered, and has one fixed label.
- New projects get different default stages.
- Save is enabled in board mode; the Clear-page confirmation no longer says it can't be undone.
- Board PDFs are written by jsPDF 4. Their bytes may differ, but their content doesn't.
- The [fix] commits.

### Release 1a acceptance criteria
| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 1a.1 | The cache is bounded | bytes ≤ budget after every operation in 10,000 seeded random requests; every evicted bitmap is `close()`d; an over-budget pin set is downsized, not exceeded | unit test |
| 1a.2 | No duplicate decoding | in `long`, 40 distinct tile source IDs (not 60 occurrences) plus one page source per page, and at most one rasterisation per (source, size step) per export | browser test (cache stats) |
| 1a.3 | Resolution matches use | at 1080p, with the default 256 MB budget and `stats().downsized` = 0, every PDF tile drawn (including the pop size, and sheet-mode pages) comes from a source at least 95% of its drawn size | instrumented export test |
| 1a.4 | Pictures are sharper | on `basic` in conveyor mode at 1920×1080, mid-way through tile 3: the variance of the Laplacian inside the active tile's box is at least 1.5× that of the Release 0 1080p golden | browser test |
| 1a.5 | Memory is released | after an export, the pinned count returns to its value before the export, and cache bytes return to the preview working set ±10%; after loading or creating another project, no entry remains for the old project's sources, and its PDF is destroyed | browser test |
| 1a.6 | Undo memory | 50 snapshots of `long` take ≤ 5 MB in total (Release 0 measured 27 MB on the synthetic `long`; real boards are larger) | browser test (hook) |
| 1a.7 | Pictures come back | reopening `multipage-repeats` and `image-board` with their boards gives frames identical to the built projects; adding the board after loading does the same; the same holds for their Release 0 saves (format 0.1.0, no hash), matched by file name, page count and page sizes; a wrong board shows the message and changes nothing | browser test |
| 1a.8 | Calm motion everywhere | with calm motion on, in every mode and reference project, a drawn element changes position, size, opacity, shadow or text only at a tile change (±1 frame), a count-in beat or a duration-fill step; count-in and duration-fill changes come at most 3 times a second; with `auto` and reduced motion off, frames match the goldens as updated in this PR's [visual] commits | instrumented golden runs |
| 1a.9 | Undo is safe | after recording a full sync, one undo restores the timings from before the recording and changes nothing else; the first edit after creating a project can be undone; every edit type in the checklist can be undone and redone; one word-band drag adds one snapshot; undo and redo after replacing a custom picture show the right picture | browser test |
| 1a.10 | Loading is safe | m1–m3, the two-project test and the f01-base page-order test now pass; f01–f13 still match; the normalised scaffold of every older fixture is deep-equal to Release 0's | migration suite |
| 1a.11 | Exports can't be disturbed | pressing Ctrl+Z, Ctrl+Y, Enter and Space during an export leaves its frames and file name unchanged, and no second export starts | browser test (real key presses, fast path) |
| 1a.12 | Sheets are complete | all five dimensions, the prompt key and the definitions are present; no code letter has two meanings, whatever its case; one in-song sheet per stage, with 15 rows, group ticks and a notes column, and only the full-support stage's key-word block shaded; the Generalisation sheet is present; A4 landscape; no form fields | unit test: pdf.js `getTextContent` for the text, `getOperatorList` for the shaded rectangles |
| 1a.13 | jsPDF is upgraded safely | `npm audit --omit=dev` lists no jsPDF advisory; board PDFs keep their page count, page size and embedded image (the page size changed on purpose on 20 December, KD101 and KD102: A4 for a board made in the app, its own paper for an uploaded one) | audit report; Release 0 PDF tests |
| 1a.14 | New default stages | a new project starts with two stages, Picture only then Blank; Word only is still selectable; every older fixture keeps its stages | browser and migration tests |
| 1a.15 | Older builds can open new files | a 0.2.0 file loads in the Release 0 build without errors; the fields lost if it is re-saved there are listed in the changelog | `npm run compat-check` |
| 1a.16 | Word cards are complete | one picture card (word covered) and one word card (picture covered) per tile, with the covered part masked as `drawContentMask` draws it | unit test (pdf.js text and operator list) |
| 1a.17 | One tile size, set by the layout | in every mode, on `multipage-repeats` (custom picture), `image-board` and a project with one tile box resized, tiles with the same role have cards of the same width and height (±1 px) in every frame checked; in rounds and canons, for 2, 3 and 4 voices, at 640×360, 1280×720 and 1920×1080, with the size sliders at their defaults and at their maximum: every card in a lane, the highlighted one included, is the same size, and every card and ring lie inside its own lane with at least 4% of the lane height clear at each edge; no picture is stretched, custom pictures included (drawn width-to-height ratio within 1% of its source); the three Release 0 expected-fail tests pass | browser test (card rectangles from wrapped canvas calls, cross-checked by a pixel scan of the ring colour) |
| 1a.18 | Nothing else changes | as defined in the ground rules, with Release 0's tests; new UI passes the accessibility check | CI |

## Release 1b: timing and alignment

### Commits
1. **Timing model.**
   - The three parameters.
   - `latencyOffset` becomes anticipation.
   - Equipment latency is kept in this browser, outside undo and project files.
   - Taps and the sync playhead are corrected by *U* × rate, and the playing preview by *U*. *U* starts at 0, so nothing changes until it is measured.
   - New saves write format 0.2.1, with its `migrate` step, and this commit writes the 0.2.1 format files.

   1f. **[fix] The anticipation control.** It replaces the latency slider, with the same stored value, sign and range. Its label says which way the pictures move, and undo, redo and loading now move the control.
2. **Timing check and timing clip** (see Shared models: Timing).
   - The check measures *U* with a slider, without tapping.
   - The clip's clicks are shifted by the labelled amount, accurate to the sample, and its flashes land on whole frames.
3. **Audio store**, plus `src/audio/align.ts`, its Worker and unit tests on the synthetic tracks.
4. **Alignment panel:** result, confidence, manual correction and the listening loop. An accepted correction is applied to Backing exports. Swapping the audio cards clears the correction.

   4f. **[fix]** Swapping the audio cards refreshes the file lists, and each × removes its own file. The swap code is already changed in commit 4.
5. **`CHANGELOG.md`.**

### Intentional changes
- The latency slider becomes the anticipation control, with the same stored value and sign, and a new label.
- An accepted alignment correction changes the Backing video.
- New projects apply high-confidence alignment automatically, with a notice.

### Release 1b acceptance criteria
| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 1b.1 | Timing parameters are independent | with the media clock stubbed: while playing, the preview draws at currentTime − *U*, and while paused at currentTime; export frame hashes are identical at *U* = 0 and *U* = 250 ms; anticipation shifts both preview and export, and leaves PCM unchanged; an alignment correction leaves frame hashes and the Full PCM unchanged; undo, redo and loading a project never change *U* | unit and browser tests |
| 1b.2 | The sign is right | `frameAt(t)` at anticipation +200 ms equals `frameAt(t + 0.2)` at 0, and at −200 ms equals `frameAt(t − 0.2)`, pixel for pixel, at every key time ≥ 0.2 s | golden suite |
| 1b.3 | Migration keeps output | an old project's `latencyOffset` becomes anticipation, and its exported frames match the current goldens | migration and golden tests |
| 1b.4 | Taps are corrected | with equipment latency *U*, recorded taps are earlier by *U* × rate ±1 ms, at rates 1.0 and 0.5 | browser test |
| 1b.5 | The timing clip is accurate | the offset between each click and its flash equals its label ±0.5 ms | unit test on the clip PCM and frame indices |
| 1b.6 | Alignment is accurate | offset error ≤ 1 ms for \|offset\| ≤ 3 s; drift within ±5 ppm on the 180 s fixture and ±20 ppm on the 30 s one; a 44.1 kHz backing against a 48 kHz full track gives \|drift\| ≤ 5 ppm; 50 of 50 seeded mismatched pairs score confidence < 0.5; the different-song pair is classified incompatible and nothing is applied; a missing section is reported as partial, with its range ±1 s | unit tests |
| 1b.7 | Alignment is fast | a 3-minute stereo track is analysed in ≤ 3 s in the Worker on the bench machine | bench |
| 1b.8 | Nothing is applied without cause | on the aligned fixture, and on every existing project until a correction is accepted, the Backing export's decoded PCM hash equals its entry in `test/expected/pcm.json` (fast path) | browser test |
| 1b.9 | Corrections are clean | after accepting a correction, the backing lags the full track by ≤ 1 ms at 0, 60, 120 and 180 s in the exported audio; swapping the tracks clears the correction; one-track projects never show it | browser test |
| 1b.10 | Manual correction works | each nudge changes the offset by exactly its amount; a typed drift is applied as typed; the loop plays 4 s from the placed point as a 50/50 mix, and A/B switches tracks; reset restores the automatic result; "mark as checked" survives save → load; each accepted change is one undo step | browser test |
| 1b.11 | The check measures *U* | with the media clock stubbed to play sound 80 ms late, the setting at which click and flash coincide stores *U* = 80 ± 5 ms; reset gives 0; no project field changes | browser test |
| 1b.12 | Older builds can open new files | a 0.2.1 file loads in the Release 0 and 1a builds without errors; the fields lost if it is re-saved there are listed in the changelog | `npm run compat-check` |
| 1b.13 | Nothing else changes | as defined in the ground rules; new UI passes the accessibility check | CI |

## Release 2: teaching marks and visual supports

### Commits
The first commit that adds a saved field moves new saves to format 0.3.0, adds its `migrate` step and writes the 0.3.0 format files. Later commits add their fields to that same step, and rewrite the 0.3.0 files when what a reference project saves changes.
1. **F1 marks on source tiles:** types, mirroring onto the flat list (the same way as `syncFlatRemovalLevels`), save, load, undo, and the marks panel. Decodable words get a grapheme split typed by the teacher (for example *sh|i|p*), which the sound buttons use.
2. **New picture per tile:** an upload through the source registry (`img:<hash>`), stored as `altImageId`. Its bytes are embedded in saves.
3. **Visual axis:**
   - the `hide` selection: up to a stage, chosen stages, or by mark;
   - `hiddenAs`, with the defaults in Shared models;
   - the `newPicture` and `readWord` modes in `src/scaffold.ts`;
   - a pure decision function, `visibleContent(tile, supports)`.
   - **Where the settings live until Release 3b:** each stage's visual settings are stored as `scaffold.stageVisual[k] = {hide, hiddenAs}` and edited in the stage panel. Release 3b's `migrate` step turns stages into practice versions.

   3f. **[fix]** The Result view gets a polite live region. It announces stage and settings changes made on the Result stage, before the new controls arrive. The warning that a mode can't show the round or canon is shown and announced where the mode is chosen (KD27).

   3g. **[fix]** Pressed stage, preview and mode buttons keep their highlight (KD23). Commit 3 rebuilds those controls (`renderScaffoldControls`).
4. **Purpose presets,** with "move on when…" guidance.
   - The guidance appears in stage labels, title cards and sheets, but only in projects that use a purpose preset. Other projects keep today's stage labels and title cards.
   - Sheets fill in their key-word headers from the marks, and shade cells word by word.
   - The Reading-the-words sheet is added.
5. **Rhyme marks:** Okabe–Ito colours plus six distinct shapes, drawn wherever the tile is shown.
6. **Word cards from marks:** in projects with marks, only starred or decodable tiles, using the typed word, with sound buttons. Projects without marks keep printing every tile.
7. **`CHANGELOG.md`.**

### Intentional changes
None for existing projects. Everything new appears only once marks, new pictures or presets are used.

### Release 2 acceptance criteria
| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 2.1 | Older files still load | every earlier fixture (Release 0's historical files and the committed 0.1.0, 0.2.0 and 0.2.1 formats) loads unchanged, with no marks and unchanged output | migration and golden suites |
| 2.2 | Marks persist | marks survive save → load and undo → redo, and show on every repeat of a tile | unit and browser tests |
| 2.3 | Older builds can open new files | a 0.3.0 file loads in the Release 0, 1a and 1b builds without errors; tiles using the new modes draw as blank there; the fields lost if it's re-saved there are listed in the changelog | `npm run compat-check` |
| 2.4 | "Read the word" follows the rule | print is shown only for tiles marked decodable or tricky; the decision table is fully covered | unit test over all combinations, plus golden frames |
| 2.5 | New pictures work | the new picture is drawn where one is set; otherwise the stage's fallback is used; repeated new pictures are decoded once; new pictures survive save → load (bytes embedded) and undo → redo | browser test plus cache stats |
| 2.6 | Rhyme marks are accessible | each mark's outline has a contrast of at least 3:1 against `tileMaskColor` for every fixture tile (WCAG 1.4.11); every group has a different shape | unit test (contrast calculation) |
| 2.7 | The visual axis is independent | every (hide, hiddenAs) pair renders; `{stages:[2]}` hides exactly the stage-2 tiles; stage *k* with no override matches Release 1 exactly, including sheet mode's nearest-occurrence masking on `multipage-repeats` | golden suite |
| 2.8 | All sheet types | Reading-the-words lists exactly the words marked decodable or tricky, with the B/S/T/– key; Generalisation has a date, a context code and I/P for each key word; in-song cells are shaded exactly where every occurrence of the word is visible | unit test (pdf.js text and operator list) |
| 2.9 | Presets and word cards | each purpose preset applies exactly its listed stage settings; projects without a preset keep today's labels and title cards; one pair of word cards per marked word; sound buttons follow the typed grapheme split | unit and browser tests |
| 2.10 | Nothing else changes | as defined in the ground rules; new UI passes the accessibility check | CI |

## Release 3a: snapshot, timeline and exports (nothing visible changes)

> **Delivery note.** Slice B3 adds an export lock that excludes edits during an export, and recovery from failed exports. The snapshot and the draw-path move stay in this release and isolate exports by construction.

### Commits
1. **`createSnapshot`:** the projection and freeze, with unit tests.
2. **Shared helpers take the snapshot as a parameter:** the round and canon timing helpers and `scaffoldMaskModeAt`, which UI code also calls. UI callers pass a fresh snapshot.
3. **Conveyor, with rounds and canons,** reads the frame snapshot.
4. **Sheet mode** reads the frame snapshot.
5. **Spotlight and now/next** read the frame snapshot.
6. **Phrase line and vertical** read the frame snapshot.
7. **Title cards and stage title cards** read the frame snapshot.
8. **The draw path moves into `src/draw/`,** with the import check (`scripts/check-draw-imports.mjs`).
9. **Timeline:** types, compiler and `frameAt`, with unit tests.
10. **[audio] Audio store at 48 kHz,** plus `assemblePcm` and the F2 blend, with unit tests. It updates `test/expected/pcm.json`.
11. **Single export on a one-segment timeline.** It draws into its own canvas on both paths, and `calibrateEncoder` draws from the snapshot.
12. **Stage and progressive videos** move onto the timeline.
    - The progressive video uses the fast renderer where WebCodecs is available and calibration picks it (`chooseFastCodec`, 7219), as single and stage exports already do. So it is never slower than today: software VP9 runs at only 0.81× real time at 1080p (src/render.ts).
    - The real-time fallback uses `requestFrame`.
13. **`CHANGELOG.md`.**

### Intentional changes
- Export audio is decoded at 48 kHz instead of the buffer's own rate.
- The progressive video uses the fast renderer where calibration picks it.
- On the real-time path, every captured picture is one whole timeline frame (`captureStream(0)` with `requestFrame`), instead of whatever the canvas held when it was sampled.

### Release 3a acceptance criteria
| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 3a.1 | The refactor is invisible | every golden frame is pixel-identical to Release 2's | golden suite (`GOLDEN_EXACT=1`) |
| 3a.2 | Output is deterministic | compiling the same input gives deep-equal output; PCM hash identical over 3 runs; frame hashes identical over 3 runs | unit and browser tests |
| 3a.3 | The snapshot really is immutable | on the fast path, real key presses (Ctrl+Z, Ctrl+Y, Enter, Space) and style-control changes made through the hook during an export leave frame and PCM hashes unchanged | browser test |
| 3a.4 | Existing exports are equivalent | single, stage and progressive exports: same duration ±1 frame; every compared frame identical to Release 2's `exportFrameAt` at the mapped song times; `assemblePcm` within 1e‑6 of a reference placement model before encoding; file names unchanged | `npm run compare-frames -- <Release 2 merge>`, plus unit tests |
| 3a.5 | Works without WebCodecs | with `VideoEncoder` deleted, single, stage and progressive videos still export on the real-time path | browser test |
| 3a.6 | The progressive video is faster | at least 2× faster than real time at 720p on the bench machine (today it is 1×) | bench |
| 3a.7 | Snapshots are cheap | `createSnapshot` p95 ≤ 1 ms on `long`; preview drawing doesn't fail `npm run bench -- --compare` against Release 2's merge | bench |
| 3a.8 | No network use | zero external requests during export and preview | browser test |
| 3a.9 | Older files and builds | every earlier fixture loads unchanged; compat-check passes | migration suite, compat-check |
| 3a.10 | Nothing else changes | as defined in the ground rules | CI |

## Release 3b: practice versions and supports

### Commits
1. **Practice versions:**
   - the model, save (format 0.4.0, with its format files), and the version editor;
   - the "Today's stages" preset;
   - the `migrate` step that turns `scaffold.stageVisual` stages into practice versions;
   - the stage-video picker and the Progressive button stay. They export the "Today's stages" preset and keep their file names.
2. **Voice level** for each version, plus the "Voice fade" preset. Full and Backing stay as presets.
3. **Temporal supports:**
   - echo, with the backing track or silence;
   - preparation;
   - count-in, from a typed or tapped tempo;
   - repeats;
   - transitions and cards, using the `transition` and `card` fields.
4. **Sheets:** one in-song sheet per practice version.
5. **Meet the words:** cards, snippets and sound buttons, with Andika bundled.
6. **Changelog and docs.**

### Release 3b acceptance criteria
| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 3b.1 | The blend is correct | voice 1 equals the full track, and voice 0 equals the unscaled aligned backing, with PCM equal to Release 3a's Backing export, to ≤ 1e‑6; values between follow the formula with the level estimate; blending is disabled with one track or unconfirmed alignment | unit and browser tests |
| 3b.2 | Teaching segments are correct | echo gives 2 segments per line, in order, over the right spans, and never shows the next line early; a silent echo moves the pictures with zero PCM; count-in beats land at exact sample positions; preparation and transition lengths are exact; a silence segment's frames all equal the held frame (or blank) and its PCM is zero; cards last exactly their length; repeats *n* gives *n* + 1 play segments; a version using every segment type gives identical frame and PCM hashes over 3 runs | unit tests |
| 3b.3 | Supports are independent | for 200 seeded versions: changing only the auditory axis leaves frame hashes unchanged; changing only the visual axis leaves PCM unchanged; changing only the temporal axis leaves the content inside each play segment unchanged; reordering, skipping or repeating versions reorders the outputs and changes nothing else | property tests (seeded) |
| 3b.4 | "Today's stages" is exact | the preset's stage videos and progressive video equal Release 3a's, frame for frame and PCM for PCM | `npm run compare-frames -- <Release 3a merge>` |
| 3b.5 | Calm motion | with calm motion on, transitions are cuts and cards appear without fades | instrumented golden runs |
| 3b.6 | Sheets per version | one in-song sheet per version, with its settings in the header and the right cells shaded | unit test (pdf.js text and operator list) |
| 3b.7 | Older files and builds | every earlier fixture loads unchanged; compat-check passes | migration suite, compat-check |
| 3b.8 | Meet the words | one card per key word; snippets start and end on the tile times ±1 frame; text set in Andika | browser test |
| 3b.9 | Nothing else changes | as defined in the ground rules; new UI passes the accessibility check | CI |

## Release 4: speed and the second songboard

### Commits
1. **`src/audio/timestretch.ts`:** WSOLA as a pure function.
   - The backing is first placed on the full track's timeline (`assemblePcm`). Then one splice map, chosen on the full track, is applied to both, so they stay sample-locked.
   - Without confirmed alignment, each track gets its own map, and blending stays off.
2. **Worker wrapper.** Stretched buffers are held in the audio store, at most two per track.
3. **Speed in `Supports.temporal`.** The compiler maps song time = video time × speed. Anticipation is applied in video time.
4. **UI:**
   - Speed choices of 100, 90 and 80%, plus a custom value from 70 to 100%.
   - They are offered in the version editor, and as a speed selector beside the export buttons. The selector defaults to 100%, so existing exports need no extra step.
   - The "Slow, then full speed" preset.
5. **Second songboard.**
   - Pages of the second board are rendered with Release 1a's side-effect-free `renderPage`.
   - `detectTiles` runs on the second board.
   - Tiles are paired in reading order.
   - A review screen lets the teacher swap pairs by clicking.
   - Pairings are saved as `altImageId`, the same field Release 2's single uploads use. The paired pictures are saved as `img:<hash>` bytes.
6. **`CHANGELOG.md`.**

### Release 4 acceptance criteria
| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 4.1 | Pitch is kept | a 440 Hz tone measures 440 Hz ±0.5% at 0.7, 0.8 and 0.9 | unit test (FFT peak) |
| 4.2 | Duration scales correctly | output length = input ÷ speed, ±10 ms, at 0.7, 0.8 and 0.9 | unit test |
| 4.3 | Tracks stay locked | after stretching, the lag between the full and backing tracks is ≤ 0.1 ms throughout | unit test |
| 4.4 | Pictures stay in step | a tile change at song time *s* appears at video time *s* / speed ±1 frame | timeline unit test plus a golden frame |
| 4.5 | Stretching is fast enough | a 3-minute stereo 44.1 kHz track at 0.8 takes ≤ 10 s in the Worker on the bench machine | bench |
| 4.6 | No clipping | peak ≤ 0 dBFS, and the RMS level stays within 1 dB of the input | unit test |
| 4.7 | Memory is bounded | at most two stretched versions per track are held, after any sequence of speed changes | unit test (store stats) |
| 4.8 | Pairing works | 100% correct on the same-layout fixture; a different tile count is flagged, not silently paired; the open project's pages are untouched; pairings survive save → load | browser test |
| 4.9 | Older files and builds | every earlier fixture loads unchanged; compat-check passes | migration suite, compat-check |
| 4.10 | Nothing else changes | as defined in the ground rules; new UI passes the accessibility check; speed 1.0 gives output identical to Release 3b | full suite, plus `npm run compare-frames -- <Release 3b merge>` |

## Release 5: live teaching mode
A full-screen view that reuses the snapshot renderer.
- **Audio:** one Web Audio graph plays both tracks, started at the same `when`, into separate gains. This gives a sample-locked blend, with alignment and drift correction applied. Changing speed switches to Release 4's stretched buffers at the matching position.
- **Keys** (only while live mode is open):
  - Space: play or pause;
  - ← / → and PageUp / PageDown: previous or next line;
  - L: loop the line;
  - 0–9: choose a version;
  - V: voice level;
  - S: speed;
  - B: blank screen;
  - F: full screen.
- **Timing:**
  - Live mode uses `AudioContext.outputLatency` plus *U*live, never the media-element *U* (see Shared models: Timing).
  - The timing check gains its Web Audio run in this release.
- **Calm motion:** with calm motion on, line, loop and version changes are cuts.

### Commits
1. Live view and its scoped keys.
2. Web Audio graph, blend and alignment.
3. Speed switching.
4. Timing (the Web Audio run of the timing check, and *U*live) and calm motion.
5. `CHANGELOG.md`.

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 5.1 | Loop boundaries | each loop starts and ends on the line's tile times ±1 frame | browser test |
| 5.2 | Changing speed | song position is kept ±20 ms, with no silence longer than 30 ms | scheduling test in an OfflineAudioContext, plus one live smoke test |
| 5.3 | Changing voice | takes effect within 50 ms, with no restart | scheduling test in an OfflineAudioContext, plus one live smoke test |
| 5.4 | Tracks stay locked | the lag between the tracks is ≤ 1 ms at 0, 60, 120 and 180 s, with drift correction on | OfflineAudioContext test |
| 5.5 | One track only | blending is disabled and the reason is shown | browser test |
| 5.6 | Keys stay scoped | the Release 0 keyboard suite, as amended by earlier marked commits, passes | browser test |
| 5.7 | No double counting | with outputLatency stubbed to 40 ms and a total delay of 100 ms, live mode draws at audio time − 100 ± 1 ms | OfflineAudioContext test |
| 5.8 | Calm motion | with calm motion on, line, loop and version changes are cuts, and nothing moves between tile changes | instrumented golden runs |
| 5.9 | Nothing else changes | as defined in the ground rules; new UI passes the accessibility check; compat-check passes | CI |

## Release 6 (later): ostinato row
One extra row in the round view loops a short run of tiles that the teacher picks. Its settings are saved with the round settings (format 0.5.0, the next unused number).

### Commits
1. Model and save (format 0.5.0, with its format files).
2. Drawing in the round view.
3. `CHANGELOG.md`.

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| 6.1 | The ostinato draws correctly | golden frames for an ostinato project at every key time | golden suite |
| 6.2 | It loops exactly | each repeat starts on the chosen tile's time ±1 frame | timeline unit test |
| 6.3 | Older files and builds | every earlier fixture loads unchanged; compat-check passes | migration suite, compat-check |
| 6.4 | Nothing else changes | as defined in the ground rules, with every round and canon test unchanged; new UI passes the accessibility check | CI |

## Risks
- **CI workflow push:** pushing `.github/workflows/ci.yml` may be refused. If so, you add the file; every check still runs through npm scripts.
- **Fonts and browser builds:** Chromium might ignore the bundled font configuration, or pixels might still differ between here and CI. If so, CI becomes the reference: a manual CI job regenerates the golden frames, and local golden runs become advisory. Commit 1 of Release 0 decides which.
- **An unconfirmed assumption:** that a default build drops the test hook was read from Vite's and Rollup's source, not run. Release 0 commit 2 confirms it with the `dist/` check.
- **The jsPDF upgrade** is a major-version change in the board-PDF path. Release 0's PDF tests guard it, and it can be reverted on its own.
- **Hand-written fixture PDFs** must parse in pdf.js exactly as real boards do. Release 0 commit 3 checks each one renders and gives the expected tile count. If a writer bug appears, the board is fixed in the generator, not in the app.
- **Exact-tap builds:** building `long` with exact taps may be slow. If it is, one test keeps covering the UI tap path, and the builder writes the remaining timings through the state probe.
- **The Release 3a refactor:** about 120 reads switch over and the draw path moves (about a thousand lines). It is split by helper and by mode, golden frames must stay identical, and reviewers can use `--color-moved`.
- **Repo size:** 267 golden PNGs (about 8 MB) are added. Every [visual] commit adds more, and each release adds small committed format fixtures.
- **Scale:** this plan covers several weeks of work, delivered one PR at a time. Release 0 comes first and alone.

## Verification (every PR)
1. Run the checks:
   ```
   npm ci
   npm run lint
   npm run build
   npm run test:unit
   npm run test:e2e
   ```
   Locally, `test:e2e` uses Playwright's own Chromium build from `/opt/pw-browsers`; the npm script sets `CHROMIUM_HEADLESS_SHELL=playwright`.
2. From Release 1a, run `npm run bench -- --compare main`. No measure may fail the comparison (see Benchmarks: Comparing) unless the PR explains why. Release 0 records the baseline instead.
3. From Release 1a, run `npm run compat-check` once per release.
4. Tick off the acceptance table, item by item, in the PR checklist.
5. Build every reference project in `npm run dev`, export one 720p clip in each presentation mode, and watch it.
   - Then do the same locally with any private projects in `test/private/`, using the private Playwright project, whose output stays inside that folder.
   - Nothing from private runs goes into the PR.
6. Check the changelog. Every intentional change and [fix] is listed, and every expectation update sits in a marked commit.
