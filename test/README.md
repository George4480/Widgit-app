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
