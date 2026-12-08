# Tests

```
npm ci
npm run lint        # type check, plus the repository checks in scripts/
npm run build
npm run test:unit   # Vitest: pure modules, in Node
npm run test:e2e    # Playwright: the app in Chromium
```

## The test environment

Golden frames and recorded audio hashes are only comparable when every machine
runs the same browser, draws canvas text with the same fonts and decodes audio at
the same rate. `test/e2e/environment.spec.ts` checks all of this, locally and in CI.

- **Browser.** `@playwright/test` is pinned to exactly `1.63.0`, and the tests run
  its headless Chromium shell, 153.0.8010.12. In CI,
  `npx playwright install --with-deps --only-shell chromium` installs it. In the
  Claude Code container, `playwright.config.ts` sets `CHROMIUM_HEADLESS_SHELL=playwright`,
  which makes the preinstalled wrapper start the same build.
- **Chromium switches.** The config passes `--font-render-hinting=none`,
  `--disable-lcd-text`, `--force-color-profile=srgb` and `--disable-gpu`.
- **Fonts.** `FONTCONFIG_FILE` points at `test/fonts/fonts.conf`, which offers only
  the fonts in `test/fonts/`: Liberation Sans and Liberation Serif (SIL Open Font
  License 1.1), and DejaVu Sans (Bitstream Vera licence) for the symbols Liberation
  lacks. The canvas asks for `sans-serif` and `Georgia, serif`; they resolve to
  Liberation Sans and Liberation Serif. Licences are beside the fonts.
- **Audio.** An init script makes the app's default `AudioContext` run at 44.1 kHz.
  Timing tests render through an `OfflineAudioContext` at an explicit rate.
- **Network.** Every browser test fails if the page requests another origin. The
  analytics script, which the app requests from its own origin, gets an empty
  response.
- **Build.** The browser tests run against a test-mode build (`npm run build:test`,
  written to `dist-test/`) served by `vite preview` at `http://localhost:4173`.
  Localhost is a secure context, which WebCodecs needs.
- **Traces** are off. To debug a failure, run that test again with `--trace on`.
- **Sharing a server.** Each run builds and serves its own test-mode build. To run
  several suites at once against one build, start
  `npm run build:test && npx vite preview --outDir dist-test --port 4173 --strictPort --host localhost`,
  then run each with `SEESONG_E2E_REUSE=1` and its own `--output` folder.
  `SEESONG_E2E_PORT` moves a run to another port.

## Reference fixtures

Everything the tests upload is synthetic and made by `test/fixtures/generate.mjs`,
into the git-ignored `test/fixtures/out/`. It has its own small PDF, PNG and WAV
writers (stored, uncompressed deflate; no jsPDF, canvas or compression library),
so two runs give byte-identical files on any machine (`test/unit/fixtures.test.ts`),
and app dependency upgrades never change a fixture. `npm run fixtures` regenerates
them when the generator has changed; `pretest:unit`, `pretest:e2e`, the Vitest
global setup and `playwright.config.ts` all do the same, so a plain test run never
uses stale files.

- **Boards:** bordered tiles, each a flat shape in a colour-blind-safe colour
  above a made-up word. PDFs use the standard Helvetica font; some tiles carry a
  small embedded raster picture. `a4p-4x4`, `a4l-6x3-blanks` (three empty frames),
  `two-page`, `three-page-40`, `a4p-4x4-alt` (same layout and words, different
  pictures) and `image-3page` (three PNG pages, the image route).
- **Pictures:** `pictures/custom-1.png` and `custom-2.png`, for custom pictures.
- **Songs:** mono 16-bit WAV. *full* = chords, a click on every beat and a short
  sung note at each word onset (a different pitch for each word); *backing* = the
  same without the notes. `song8`, `song30`, `song180` and a different song,
  `other30`; variants of `song30` at 48 kHz, 350 ms late, drifting by +300 ppm
  (what the full track plays at time T, the drifted backing plays at
  T × (1 + 300e-6)), and with 12–20 s cut out; `song180` drifting too.
- **`manifest.json`** lists every file's SHA-256, each board's tiles and words, and
  each song's word onsets, which give the tap times.

`test/e2e/fixtures.spec.ts` checks that pdf.js opens every board and the app's
detector finds exactly its tiles. It finds empty frames too: that is today's
behaviour, recorded as such.

## Reference projects

`test/fixtures/projects/*.json` describe eight projects; `buildProject(page, spec)`
in `test/e2e/support/project.ts` builds one through the UI, as a teacher would:
the file picker, Create, a custom picture in the Define view, clicks on the Order
canvas, tap recording, the stage buttons, and the round and canon controls. It
checks each step through the test hook and never writes app state directly.

- Pages, tiles and steps count from 1: `"2:5"` is page 2, tile 5 in detected
  reading order; `"1:1-9"` is tiles 1–9 of page 1; steps are positions in the
  reading order.
- **Exact taps.** Recording takes N + 2 presses for N steps (start, one per step,
  and one to end the last). Before each press after the first, the song is paused
  and its clock set so that the stored time (clock − 0.15 s at speed 1) is the
  target. Step k starts at the song's k-th word onset; Chromium keeps media time
  in whole microseconds, so stored times can be 1 µs off.
- **Stages** are set explicitly in every spec (count and mask modes), so changing
  the defaults for new projects never changes a reference project. Stage
  assignments are per step, as the app makes them. The app has no control to
  remove a stage, so a spec can't ask for fewer than a new project starts with.

| Project | Board | Song | Steps | Covers |
|---|---|---|---|---|
| `basic` | `a4p-4x4` | `song30` | 16 | one page, each tile once |
| `multipage-repeats` | `two-page` | `song30` | 23 | repeats, a custom picture, three stages with tiles assigned |
| `image-board` | `image-3page` | `song30` | 26 | the image route; full track only |
| `round` | `a4p-4x4` | `song30` | 16 | a round: three voices, a loop phrase, a count-in |
| `canon` | `a4p-4x4` | `song30` | 16 | a canon with per-voice phrases, a tail loop and a unison finish |
| `long` | `three-page-40` | `song180` | 60 | benchmarks and memory |
| `micro` | `a4p-4x4` | `song8` | 4 | real-time and progressive exports |
| `board-mode` | blank page | – | – | board mode: two uploaded pictures and an empty tile |

## Characterisation checklist

Each row is a feature area the app has today. Characterisation tests record what
the app does now, through the real UI, so that a later release can't change it
unnoticed. Every row's ID is a tag (`@C01`…), and `npm run lint` runs
`scripts/check-tags.mjs`, which fails unless every row has at least one tagged
test. It reads the test list with `playwright test --list`, so it needs no
browser.

| ID | Area | Tests |
|---|---|---|
| C01 | Karaoke and board modes | `characterisation/c01-modes.spec.ts` |
| C02 | Upload: sorting files into slots by name, swapping the two audio cards, the title, output file names | `characterisation/c02-upload.spec.ts` |
| C03 | Video import: the full-board and the manual flow, from a video the app exported | `characterisation/c03-video-import.spec.ts` |
| C04 | Tile detection and the sensitivity slider | `characterisation/c04-detection.spec.ts` |
| C05 | Define view: select, move, resize, marquee, delete, match colour, clear page, zoom, pan, change page, add tile, custom picture | `characterisation/c05-define.spec.ts` |
| C06 | Order view: add, repeats, insert, auto order, reset, reordering the strip, the finish confirmation | `characterisation/c06-order.spec.ts` |
| C07 | Round loop marking in the Order, Sync and Result views | `characterisation/c07-round-marks.spec.ts` |
| C08 | Sync: exact taps, speeds, nudges, timeline drags, warning badges, clearing | `characterisation/c08-sync.spec.ts` |
| C09 | Stages: assigning tiles, levels, mask modes, the word band, applying to matching tiles, clearing | `characterisation/c09-stages.spec.ts` |
| C10 | Result view: the six presentation modes, style controls, the latency slider, the transport, round and canon settings, status texts | `characterisation/c10-result.spec.ts` |
| C11 | Exports: Full and Backing on both paths, stage videos, the progressive video, board PDF, board images and manifest, the sync-issues confirmation | `characterisation/c11-exports-ui.spec.ts` |
| C12 | Save and load, including "Widget Machine" files | `characterisation/c12-save-load.spec.ts` |
| C13 | Undo and redo, including the 50-step cap | `characterisation/c13-undo.spec.ts` |
| C14 | Start over, and the stepper | `characterisation/c14-start-over-stepper.spec.ts` |
| C15 | Theme, high-contrast and motion toggles | `characterisation/c15-theme-contrast-motion.spec.ts` |
| C16 | Keyboard shortcuts | `characterisation/c16-keyboard.spec.ts` |

Characterisation tests never assert a defective outcome: a defect is left out of
them and recorded as an expected failure instead (see "Known defects").

### Behaviours recorded as they are

These look odd, or may change one day, but they are today's behaviour and are
asserted as such. Changing one is an intentional change, made in a marked commit
and listed in the changelog.

- C01: after Start Project, the loading message keeps its last value ("Processed page 2 of 2").
- C01: board mode's PDF and ZIP downloads have fixed names; unlike every other output, they don't use the project name.
- C02: audio is sorted by plain substrings of its name, so "Instructions" counts as backing (it contains "inst") and "remix" as vocal (it contains "mix").
- C02: the same picture chosen twice is listed twice, and one picture is counted as "1 images loaded".
- C03: Fill on a page made from video frames removes every tile, because the page behind them is plain white.
- C04: the sensitivity slider shows 246 ("Very High") while detection runs at 245: the HTML value is off the slider's step of 2.
- C04: Fill drops a page's custom-picture tile, and the page keeps the height it grew to for that picture.
- C06: every click appends, so a double-click on a tile adds it twice.
- C06: Auto on a page that already has steps moves all its tiles to the end of the song, dropping its earlier steps and repeats.
- C06: Finish with nothing ordered doesn't ask: it plays every tile of every page in page order, and the reading order itself stays empty.
- C07: loop marking stays on after leaving the Order view, so the first tap on coming back marks a loop instead of adding a step.
- C07: on the Result view's round strip, a tap on an earlier tile starts the phrase again from there; the Order view swaps the two instead.
- C08: after Reset Recording, the hidden selection label still names the tile that was selected.
- C09: switching stages on fills the reading order with every tile on the page, and switching them off leaves the order as it is.
- C09: Clear all removes every stage assignment without asking, although Clear page and Reset Recording both ask first.
- C10: in a gap between tiles, the conveyor draws no tile, and Follow the sheet goes back to the top of the page with no highlight.
- C10: a round's entry gap is measured start to start, while its repeating phrase runs to the end tile's end, so the following voices are cut off at the song's end.
- C10: a canon keeps an entry slot for each of voices 2–4, whatever the number of voices.
- C11: untimed tiles match any time, so with nothing timed the preview shows the first tile all the way through.
- C11: the preview goes back to 0 after an export, cancelled or not.
- C11: after a fast-path failure, that export size uses the real-time path for the rest of the session.
- C12: saving again a project that was loaded without its files writes empty source-file names: Save writes the names of the files uploaded now, and nothing reads them back.
- C13: Ctrl+Shift+Z undoes and Ctrl+Shift+Y redoes, because the shortcut handler doesn't check Shift (on a Mac, ⌘⇧Z is usually Redo).
- C13: every Undo and Redo disarms the armed stage.
- C14: after jumping back on the stepper, the later steps are disabled; only the Next buttons lead forward.

## Private runs

`test/private/` is for running the same tests locally on real boards and songs.
It is git-ignored, and `npm run lint` fails if any file in it is tracked.
`npm run test:private` uses `playwright.private.config.ts`, which writes its
results, golden frames and report only inside `test/private/`. Nothing from a
private run goes into a commit, a pull request or a PR description.

In a private run, specs come from `test/private/projects/`, and file names in them
are read from `test/private/` first. A private spec names its board files with
`boardFiles` and gives its tap times with `taps` (N + 1 times for N steps), since a
real song has no generated onsets.
