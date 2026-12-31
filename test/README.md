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
  License 1.1), and DejaVu Sans (Bitstream Vera and Arev licences) for the symbols Liberation
  lacks. The canvas asks for `sans-serif` and `Georgia, serif`; they resolve to
  Liberation Sans and Liberation Serif. Licences are beside the fonts.
- **Audio.** An init script makes the app's default `AudioContext` run at 44.1 kHz.
  Timing tests render through an `OfflineAudioContext` at an explicit rate.
- **Video encoders.** This Chromium encodes H.264 (the High, Main and Constrained
  Baseline profiles) at 720p and 1080p, VP9 and VP8, and Opus, but not AAC. Chromium
  encodes AAC with the system's encoder, and Linux offers none. It decodes AAC and
  H.264. Its recorder records MP4 with H.264, but not with AAC. So here a video with
  sound is a WebM, and a silent one is an MP4. `environment.spec.ts` records this.
- **FFmpeg** stands in for the missing AAC encoder in two export tests
  (`support/aac.ts`). CI installs it. Without it, a local run skips those tests; on
  CI they fail instead.
- **Network.** Every browser test fails if the page requests another origin. The
  analytics script, which the app requests from its own origin, gets an empty
  response.
- **Build.** The browser tests run against a test-mode build (`npm run build:test`,
  written to `dist-test/`) served by `vite preview` at `http://localhost:4173`.
  Localhost is a secure context, which WebCodecs needs. The app is at `/resource-creator/` (its Rhythm version at `/resource-creator-rhythm/`; `/seesong/` only forwards)
  (`APP_PATH` in `test/e2e/support/app.ts`, which `openApp` opens by default), and
  `/` is the site's root page, the start menu. A test never
  loads the root page by hand (`/`, `/?…`, `/#…` or `/index.html…`) to get the app: it would get the menu instead,
  and `npm run lint` fails a `goto`, `request.get` or `openApp` call
  that does. The routing is tested in `site-root.spec.ts` (`@routes`; its menu and Back
  cases are `@smoke`, so the Firefox and WebKit job runs them) and, for the
  production build, in `build.spec.ts`; those two specs and `hub.spec.ts` (the start
  menu is the root page) are exempt from the check. The scripts that run older builds
  (`npm run compat-check`, `npm run bench`) open each build where it serves its app,
  `/` for a build from before the move: `SEESONG_APP_PATH`, set from the build's
  output.
- **Traces** are off. To debug a failure, run that test again with `--trace on`.
- **Sharing a server.** Each run builds and serves its own test-mode build. To run
  several suites at once against one build, start
  `npm run build:test && npx vite preview --outDir dist-test --port 4173 --strictPort --host localhost`,
  then run each with `SEESONG_E2E_REUSE=1` and its own `--output` folder inside
  `test-results/` (for example `--output test-results/golden`), which is git-ignored.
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
  above a common English word, none taken from a real songboard. PDFs use the
  standard Helvetica font; some tiles carry a small embedded raster picture.
  `a4p-4x4`, `a4l-6x3-blanks` (three empty frames),
  `two-page`, `three-page-40`, `a4p-4x4-alt` (same layout and words, different
  pictures), `image-3page` (three PNG pages, the image route) and `slide-16x9`
  (a 16:9 slide, 960 x 540 pt: a landscape page that is not A4).
- **Page areas:** `pagearea/*.pdf`, sixteen PDFs. Nine are the same 3 x 3 A4 board
  described to the PDF in different ways: `crop-hides-art` (the page area, the
  CropBox, is inset 60 x 120 pt, so the outer tiles are cut), `rot90`, `rot180`,
  `rot270`, `origin-offset` (a MediaBox that starts at (100, 200)), `crop-offset`
  (a page area that starts at (160, 320), not where the MediaBox does) and that
  last one turned by 90, 180 and 270. Seven were added with whole PDF pages (KD55):
  `crop-top-only` (only the top 120 pt cut off, so the artwork outside is above the
  page and nowhere else), `crop-second-page` (two pages, of which only the second
  has a page area of its own), `crop-deep` (a sheet 1,200 pt square whose page area
  is the 300 pt in its middle: the artwork runs past where it is looked for),
  `crop-large` (a sheet 2,400 pt square with a page area 1,500 pt square: the page
  that would hold the artwork is too large to draw), and three coloured sheets with
  no page area of their own, `paper-full` (colour to the page's edges exactly),
  `paper-hairline` (colour 1.5 pt past them) and `paper-bleed` (colour 9 pt past
  them). The manifest's `pageAreas` records each
  file's boxes and rotation, the page area pdf.js reads (the CropBox clipped to the
  MediaBox) and, for every tile, whether that area shows all of it, some or none.
  They are kept apart from `boards`, so the tests that go through every board
  don't meet them.
- **Pictures:** `pictures/custom-1.png` and `custom-2.png`, for custom pictures.
- **Songs:** mono 16-bit WAV. *full* = chords, a click on every beat and a short
  sung note at each word onset, its pitch stepping through an 8-note pentatonic
  cycle (neighbouring words differ; the pitch repeats every 8 words); *backing* =
  the same without the notes. `song8`, `song30`, `song180` and a different song,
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
A test can give a spec two more things than the files hold: `sheet`, the answer to
give where a PDF keeps artwork outside its pages (KD55), and `resize`, tiles whose
boxes are made another shape by dragging a corner in the Define view (KD28).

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
| C02 | Upload: sorting files into slots by name, swapping the two audio cards, the title, output file names, a file dropped away from a drop zone | `characterisation/c02-upload.spec.ts`, `file-drop.spec.ts` |
| C03 | Video import: the full-board and the manual flow, from a video the app exported; and the page behind its overlays ("Analysing video…" and both pickers) standing still, by wheel, finger and key, on a phone-sized window | `characterisation/c03-video-import.spec.ts`, `characterisation/overlay-lock.spec.ts` |
| C04 | Tile detection and the sensitivity slider | `characterisation/c04-detection.spec.ts` |
| C05 | Define view: select, move, resize, marquee, delete, match colour, clear page, zoom, pan, change page, add tile, custom picture, keep picture shape | `characterisation/c05-define.spec.ts`, `project-ids.spec.ts` |
| C06 | Order view: add, repeats, insert, auto order, reset, reordering the strip, the finish confirmation | `characterisation/c06-order.spec.ts` |
| C07 | Round loop marking in the Order, Sync and Result views | `characterisation/c07-round-marks.spec.ts` |
| C08 | Sync: exact taps, speeds, nudges, timeline drags, warning badges, clearing, a song paused before it starts playing, and where the focus is after Reset Recording is answered (on Record when confirmed, so Space begins the next recording) | `characterisation/c08-sync.spec.ts` |
| C09 | Stages: assigning tiles, levels, mask modes, the word band, applying to matching tiles, clearing | `characterisation/c09-stages.spec.ts` |
| C10 | Result view: the six presentation modes, style controls and the one drop-down they are chosen from (shut at the start; face, list of nine groups, the chosen group under it), the latency slider, the transport, round and canon settings, status texts | `characterisation/c10-result.spec.ts` |
| C11 | Exports: Full and Backing on both paths, stage videos, the progressive video, board PDF, board images and manifest, the sync-issues confirmation; the render screen holding the page behind it still; an export that fails or is cancelled leaving the page as it found it; one export at a time, with every export button right throughout; and what an export says reaching a screen reader | `characterisation/c11-exports-ui.spec.ts`, `export.spec.ts`, `export-recovery.spec.ts`, `export-states.spec.ts`, `characterisation/overlay-lock.spec.ts`, `board-pdf.spec.ts` |
| C12 | Save and load, including "Widget Machine" files, the ids a project keeps through every edit, what it says it was made from, its pictures coming back from the board, the package (Save all), and the report a project opens with | `characterisation/c12-save-load.spec.ts`, `load-report.spec.ts`, `migration.spec.ts`, `open-project.spec.ts`, `package.spec.ts`, `project-ids.spec.ts`, `reopen.spec.ts` |
| C13 | Undo and redo, including the 50-step cap and a project whose tiles carry pictures | `characterisation/c13-undo.spec.ts`, `undo-pictures.spec.ts` |
| C14 | Start over (its confirmation holding the page behind it still), and the stepper | `characterisation/c14-start-over-stepper.spec.ts`, `characterisation/overlay-lock.spec.ts` |
| C15 | The one theme, and the Motion toggle (Reduce animation) | `characterisation/c15-theme-contrast-motion.spec.ts`, `reduce-animation.spec.ts` |
| C16 | Keyboard shortcuts | `characterisation/c16-keyboard.spec.ts` |
| C17 | Window fit and picture cards: the page never scrolls, every action a teacher uses each time can be pressed, every tile is a picture card with its word underneath and a picture big enough to read, tiles with the same job are one size, the settings panel shut and as the drop-down's face and list of nine rows that can be pressed, each group chosen in turn, at every window size, and every word is readable in dark mode and high contrast (the whole style panel, its Round and Canon half included, in light mode too, and a phone's drop-down, list and chosen group in all three looks) | `characterisation/c17-window-fit.spec.ts` |
| C18 | The logo: the whole logo in the middle at the top of the app bar, named "See Song", with nothing in its row under 1000 px but the two place cards at the row's ends (`place.spec.ts`); a link back to the start menu, followed on a double-click or Enter, which asks first when leaving would close work on the page (one row from 1000 px wide, where it is exactly in the middle at every width, tall windows included; the logo above the steps and the tools from 900; a column under 900); the light or the dark picture for each bar (light, dark, high contrast, the computer's dark setting), with its wordmark readable (4.5 : 1) and its mark standing out from the bar; the browser's tab and touch icons; and the logo files (the master in `docs/brand`, and the two app-size pictures made from it) | `characterisation/c18-brand.spec.ts` |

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
- C11: a video lasts as long as the song, the last tile in the order + 1.5 s, or the last of a canon's voices to stop + 1.5 s, whichever is longest. A tile earlier in the order that ends later doesn't make it longer. A round's following voices are not counted (KD132).
- C11: a canon's leader counts, with its ending loop: when the loop runs on past the last following voice, the video runs to 1.5 s after the leader stops and shows the whole loop. Before a video is made, the Result view says under the Quality buttons how long it will be and, when its pictures go on after the song, where the sound ends; that part of the video has pictures and no sound, and the preview, which plays the song, cannot show it (KD133).
- C13: Ctrl+Shift+Z undoes and Ctrl+Shift+Y redoes, because the shortcut handler doesn't check Shift (on a Mac, ⌘⇧Z is usually Redo).
- C13: every Undo and Redo disarms the armed stage.
- C14: after jumping back on the stepper, the later steps are disabled; only the Next buttons lead forward.
- C16: Delete and Backspace take the selected tiles out when the focus is on the page itself or on one of the Refine Grid view's own buttons (Zoom in, say). A text box, a slider or a switch keeps its keys, and from a control outside that view (the bar, the guide) neither key does anything (KD136).

## Known defects

Each defect below is recorded as an expected failure: a test that states the
correct behaviour and fails today because of the defect. Playwright reports it
as passing while it fails, and as failing once something fixes the defect, so a
fix can't go unnoticed. The tests are in `test/e2e/known-defects/` (and, for
loading, in `migration.spec.ts`); each carries `@known-defect`, its checklist row
and its ID, and a `known-defect` annotation saying what happens today and where.

A release fixes a defect only where it already changes that code. The fix is its
own commit, marked [fix]; its expected-fail tests become normal tests in that
commit, and the row's status changes from `open` to `fixed in <release>`.
`scripts/check-tags.mjs` checks both directions: an open defect must have an
expected-fail test, and a fixed one only normal tests.

| ID | Status | Row | Defect | Tests |
|---|---|---|---|---|
| KD01 | fixed (pending release) | C01 | Save stays disabled after a project is created, until the first undo snapshot; in board mode no action takes one, so a new board can't be saved. A new project's history now begins with the project, so Save is there from the start. | `known-defects/upload-define.spec.ts`, `migration.spec.ts`, `known-defects/project-undo-settings.spec.ts` |
| KD02 | fixed (pending release) | C02 | After the audio cards are swapped, the file lists still name the old files, so the × beside a name removes the other file. A swap now draws both lists again, so each name stands under its own card and its × removes that file. | `known-defects/upload-define.spec.ts` |
| KD03 | fixed (pending release) for the app's own videos, by slice B2's drawing; the capture is unchanged | C03 | The video capture misses tile changes: micro's video kept no frame for its first and last steps. Since slice B2 a 720p video draws Follow the sheet's page at the frame's size and its highlight as thick as the preview does, and micro's video keeps a frame for every step. The capture's sampling (sampleSceneFrames) did not change: a video whose highlight is as faint as before could still lose steps. | `known-defects/upload-define.spec.ts` |
| KD04 | fixed (pending release) for the app's own videos, by slice B2's drawing; the matching is unchanged | C03 | Apply crops later frames to a neighbouring tile when the chosen tile is detected as a taller box there. Since slice B2 micro's video is drawn sharper, its tile is detected at its own size on every frame, and every crop shows it. The matching (matchFrameBox) did not change. | `known-defects/upload-define.spec.ts` |
| KD05 | fixed (pending release) | C03 | Apply and Use whole frames ticked again every frame the teacher had unticked, so those frames went back into the project. The frames' grid, drawn again for the same frames, now keeps each frame's tick; a new capture still starts with every frame ticked but the blank ones. | `known-defects/upload-define.spec.ts` |
| KD06 | fixed (pending release) | C03 | After Create from a video, the Define view's sensitivity slider showed its old value, not the detection setting in use (the one chosen on the crop editor's slider, which Fill then uses). Create now sets the slider and its words to that setting. | `known-defects/upload-define.spec.ts` |
| KD07 | fixed (pending release) | C03 | After Create from a video, the captured frames and their object URLs are kept. | `known-defects/upload-define.spec.ts` |
| KD08 | fixed (pending release) | C03 | The crop editor's sensitivity slider didn't change which tiles were found: detection always used a fixed margin. The margin now follows the slider: the measured one (57) at the sensitivity a project starts with, down to 48 at the most sensitive, up to 152 at the least. | `known-defects/upload-define.spec.ts` |
| KD09 | open | C03 | Reconstruct recovers 2 of the 8 steps of a sheet-mode video of an A4 portrait board, and 1 of 8 from a 16:9 slide board, which never scrolls. Looked into on 23 December. The capture is not at fault: it keeps a frame within 0.3 s of each step's tap. Three things are. (1) The tiles found on a frame are the pictures inside the cards (7 of the slide's 8), and the glow is sought in a thin ring just outside each, which is inside the card and well short of its edge, where the glow is. (2) A region's score is absolute, so a card's own coloured border beats any glow: on the A4 board one region scored 140 on every frame before the scroll, whichever card glowed; on the slide the glow added about 2 to a score of 1 while another region stood at 20 throughout. (3) A tall sheet scrolls part-way through, and one set of regions in the frame cannot describe both halves. Mending it is a new way of finding the glowing card (by what changes against the board at rest, not by colour beside a picture) and, for a tall sheet, of following the scroll. That changes what Reconstruct makes, so it waits for the owner's word. Two expected failures, one for each board. | `known-defects/upload-define.spec.ts` |
| KD10 | fixed (pending release) | C04 | Re-detecting keeps selections past the new last tile, so the next press on the Define canvas throws. | `known-defects/upload-define.spec.ts` |
| KD11 | fixed (pending release) | C05 | At desktop widths (1280 px), zoom doesn't enlarge the board on screen: a CSS rule holds the canvas at the container's width. | `known-defects/upload-define.spec.ts` |
| KD12 | fixed (pending release) | C05 | A press on stacked tiles selects the oldest tile, not the topmost one drawn. | `known-defects/upload-define.spec.ts` |
| KD13 | fixed (pending release) | C06 | With timings recorded and nothing ordered, Finish asks to rebuild the tiles and discards the timings although nothing has changed (also after an Undo, which put each picture back as two different ones). | `characterisation/c06-order.spec.ts`, `undo-pictures.spec.ts` |
| KD14 | fixed (pending release) | C06 | Pictures are cached by tile position: a replaced picture doesn't reach the video (except in sheet mode), the Order thumbnail or the mask colours, and a moved or resized tile keeps its old thumbnail. | `known-defects/order-sync-stages.spec.ts`, `known-defects/result-exports.spec.ts` |
| KD15 | fixed (pending release) | C07 | Auto order moves the round loop past the end of the order. | `known-defects/order-sync-stages.spec.ts` |
| KD16 | fixed (pending release) | C07 | Clear (page) keeps a round loop whose steps it removed. | `known-defects/order-sync-stages.spec.ts` |
| KD17 | fixed (pending release) | C07 | In the Sync view, the nav strip's loop marks weren't redrawn after a start-only mark or Clear: the old loop stayed marked on the strip while the label said it was gone. The marks are now redrawn whenever the loop's label is written, whatever the loop holds. | `known-defects/order-sync-stages.spec.ts` |
| KD18 | fixed (pending release) | C08 | In the Sync view, Enter and Space reach the recording handler even when a confirmation, a button or a nav-strip tile has them: they start a recording that wipes the timings, or take a tap. | `known-defects/order-sync-stages.spec.ts`, `known-defects/project-undo-settings.spec.ts` |
| KD19 | fixed (pending release) | C08 | A press after a finished recording starts a new one and clears every timing without asking. | `known-defects/order-sync-stages.spec.ts` |
| KD20 | fixed (pending release) | C08 | With every tile timed and tile 1 at 0 s, the record button says START RECORDING. | `known-defects/order-sync-stages.spec.ts` |
| KD21 | fixed (pending release) | C08 | Nudges and timeline drags can move a tile's start past its own end. | `known-defects/order-sync-stages.spec.ts` |
| KD22 | fixed (pending release) | C08 | A timeline drag can move a tile's start before the previous tile's start. | `known-defects/order-sync-stages.spec.ts` |
| KD23 | fixed (pending release) | C09 | Pressed stage, preview and mode buttons lost their highlight, although aria-pressed was right: each draws its group again with the pressed one highlighted, and the handler every segmented picker shares then took the highlight off the new buttons. That handler now leaves the highlight as drawn where the pressed button is no longer in its group. | `known-defects/order-sync-stages.spec.ts` |
| KD24 | fixed (pending release) | C10 | The latency slider runs the wrong way: towards "Later", every picture appears earlier than its tap. What it does and the value saved are unchanged, so no project's video changes: its ends were marked the wrong way round. The high end now reads Earlier and the low end Later, the words after its number say which way the pictures move ("0.25 s earlier than the music"), and the slider is read out as those words. | `known-defects/result-exports.spec.ts` |
| KD25 | fixed (pending release) | C10 | Undo restores the latency but leaves the slider and its read-out at the undone value. KD73's change had already put this right, by setting the slider and its number wherever the correction is put back; the test recorded here went on failing only because the slider has since had undo steps of its own, which its steps did not expect. It is a normal test now, checking each Undo, with the slider's words and what it is read out as. | `known-defects/result-exports.spec.ts` |
| KD26 | fixed (pending release) | C10 | Stage changes made on the Result view weren't announced to screen readers: the only live region was in the Sync view. The Result view's practice section now has its own line, a polite live region, which says which stage the preview and the videos show and each change made there ("0 tile(s) assigned. Previewing stage 1 — …", "Stage 1 now shows …"). | `known-defects/result-exports.spec.ts` |
| KD27 | fixed (pending release) | C10 | The warning that a mode can't show the round or canon was written into a section that mode hides, so it was never seen. A round or a canon that is switched on now keeps its group, and its row in the settings drop-down, in every presentation, so the warning stands where the round or canon is set up and can be switched off; one that is off is offered in the Conveyor alone, as before. | `known-defects/result-exports.spec.ts` |
| KD28 | fixed (pending release) | C10 | In rounds and canons the cards differed in size within a lane: the highlighted tile was drawn at the style's active size and its neighbours at the next and previous sizes, as on the conveyor, each card the shape of its own picture, the nearest partly under the highlighted card. The owner, 22 December: "consistent card sizing within round and canon lanes, proportionate spacing, clear focus emphasis and no image distortion." Every card in a lane is now one size, and so in every lane of a frame: as tall as the lane allows, never cut by the frame's edge or under the lane's label, the gap between cards a fixed share of a card, each picture in its own shape inside its card, and the card in focus told by its ring, its stronger colour and its full strength. Its second part, the highlighted card following its picture's shape in the other styles, is KD130. Its third part, cards spilling out of their lanes, is KD67. | `known-defects/result-exports.spec.ts`, `test/unit/lane-cards.test.ts` |
| KD29 | fixed (pending release) | C11 | Keys still reached the app during an export: Ctrl+Z undid into the video being drawn, and Enter started another render. While an export runs, or waits to start, the page behind its overlay is now inert and the focus is on the overlay, so Enter and Space press nothing and the app takes no key; the focus goes back to the export button when it ends. | `known-defects/result-exports.spec.ts` |
| KD30 | fixed (pending release) | C11 | A second export started during the first shared its canvas: when the first ended, the second went on at preview size, with no overlay and no working Cancel. Only one export now runs at a time: the keyboard and the mouse cannot reach another export button while one runs, and an export asked for some other way, as a script's click, does not start. | `known-defects/result-exports.spec.ts` |
| KD31 | fixed (pending release) | C11 | A video's stage tag was read after the render, so a stage chosen during an export renamed the file (and the frames after it drew that stage). The stage previewed as an export starts is now fixed then, for the file's name and for every frame. | `known-defects/result-exports.spec.ts` |
| KD32 | fixed (pending release) | C12 | A file without pages is half-applied: the title, style, stages and latency change before the load fails. | `migration.spec.ts` |
| KD33 | fixed (pending release) | C12 | An undecodable custom picture means the file is refused with a message, instead of opening with a placeholder where the picture was. (It used to hang the load.) | `migration.spec.ts` |
| KD34 | fixed (pending release) | C12 | Steps that point at missing tiles shift the timings onto other tiles. | `migration.spec.ts` |
| KD35 | fixed (pending release) | C12 | Keys a loaded file lacks keep the previously open project's values. | `migration.spec.ts` |
| KD36 | fixed (pending release) | C12 | A reopened project shows grey placeholder pages instead of its pictures, even with the board uploaded first, and dropping the board in afterwards is ignored although the message asks for it. | `reopen.spec.ts` |
| KD37 | fixed (pending release) | C12 | On a project loaded without its song, Pause on the Result view raises an uncaught error. | `characterisation/c12-save-load.spec.ts` |
| KD38 | fixed (pending release) | C13 | One Undo after an edit that took no snapshot (a recording, Finish, a Define-view edit) discards that edit and the one before it, and Redo doesn't bring them back. Each now takes its own snapshot (a drag one, when it ends). | `known-defects/project-undo-settings.spec.ts` |
| KD39 | fixed (pending release) | C13 | Undo restores the detected tiles but leaves the sensitivity slider and its label at the undone value. | `known-defects/project-undo-settings.spec.ts` |
| KD40 | fixed (pending release) | C13 | The first edit after creating a project can't be undone: there is no starting snapshot. There is now, for a karaoke project, a board and a board made from cards; the owner's case, a detected box deleted before the order was set, is a test of its own. | `known-defects/project-undo-settings.spec.ts` |
| KD41 | fixed (pending release) | C13 | One drag of the word-strip slider takes a snapshot for every movement, so it can push the whole history out. | `known-defects/project-undo-settings.spec.ts` |
| KD42 | fixed (pending release) | C13 | Undo during a recording resets the recording, but the song keeps playing. | `known-defects/project-undo-settings.spec.ts` |
| KD43 | fixed (pending release) | C14 | The stepper doesn't tell screen readers which step is the current one (no aria-current). | `known-defects/project-undo-settings.spec.ts` |
| KD44 | fixed (pending release) | C15 | The Motion button calms only the page's CSS: the canvas (beat pulse) and the app's scripted smooth scrolling ignore it. | `known-defects/project-undo-settings.spec.ts` |
| KD45 | fixed (pending release) | C15 | The Motion setting isn't remembered after a reload. | `known-defects/project-undo-settings.spec.ts` |
| KD46 | fixed (pending release) | C15 | The Motion button doesn't report its state to screen readers. | `known-defects/project-undo-settings.spec.ts` |
| KD47 | fixed (the Contrast button was removed, 2026-12-14) | C15 | The Contrast setting isn't remembered after a reload. | `known-defects/project-undo-settings.spec.ts` |
| KD48 | fixed (the Contrast and theme buttons were removed, 2026-12-14) | C15 | The Contrast and theme buttons don't report their state to screen readers. | `known-defects/project-undo-settings.spec.ts` |
| KD49 | fixed in the UI overhaul | C15 | At phone width, a click on Contrast or Motion replaces its label text and drops the span that hides the words, so the words appear. | `known-defects/project-undo-settings.spec.ts` |
| KD50 | fixed (pending release) | C16 | Ctrl+Z and Ctrl+Y do nothing while a slider has the focus: the key handler skips every input, not only text fields. | `known-defects/project-undo-settings.spec.ts` |
| KD51 | fixed (pending release) | C16 | The sync-issues warning didn't take the focus or close on Escape, and Enter behind it opened a second warning. It is now a dialog like the load report: it opens with the focus on Go Back & Fix, Tab goes round its own buttons (and its list of issues, where that is too long for its box and scrolls), Escape or a click beside it closes it with the focus back on the button that asked, as Export Anyway does, and only one opens at a time. Go Back & Fix takes the keyboard to where the fixing starts: the first tile with an issue in the Sync view's strip, Start Recording while nothing is recorded, or the canon voice chosen. | `known-defects/project-undo-settings.spec.ts`, `characterisation/c11-exports-ui.spec.ts`, `characterisation/c12-save-load.spec.ts`, `known-defects/order-sync-stages.spec.ts` |
| KD52 | fixed (pending release) | C10 | A custom picture is stretched to fill its tile's box in every presentation mode, so a picture of another shape is squashed or stretched. | `known-defects/result-exports.spec.ts` |
| KD53 | fixed (pending release) | C12 | A file from before the reading order (252ddca) that orders some pages and not others loses the unordered pages: their tiles are left out of the song, and the load still reports success. | `migration.spec.ts` |
| KD54 | fixed (pending release) | C17 | The canon picker's pressed voice button and its voice badges have text under WCAG AA's 4.5:1 on the voice colours: dark text on voice 2's red is 4.3:1, and the white V2 to V4 badges are 3.9:1, 3.3:1 and 3.2:1. | `known-defects/result-exports.spec.ts` |
| KD55 | fixed (pending release) | C02 | A PDF is read through its page area only (the CropBox clipped to the MediaBox): artwork the file keeps outside it, such as a character whose top pokes past it, is lost, and no setting reads the whole sheet. A PDF chosen as the board is now looked round for artwork outside its pages; where there is some, Start asks which to use, and "The whole sheet" reads each such page as far as its artwork goes. The choice is saved with the project (`pages[].source.pageBox`, format 0.2.4); the PDF is never changed. | `known-defects/upload-define.spec.ts`, `whole-sheet.spec.ts`, `pdf-whole-sheet.spec.ts` |
| KD56 | fixed (pending release) | C05 | In the Define view, deleting a tile, clearing a page or detecting it again left the song's tile list as it was, so the steps that remained were paired with other steps' recorded times. The same slide happened after a tile was nudged by a pixel or two, and in a song with no order drawn (saved times were paired with tiles by position). | `project-ids.spec.ts` |
| KD57 | fixed (pending release) | C12 | Opening a project left the tiles (and the Sync step) the last project had selected, so a press on the Define board could throw in the new project (a selected tile it does not have). | `open-project.spec.ts` |
| KD58 | fixed (pending release) | C12 | A project file with a page the browser cannot draw (narrower than a pixel, or larger than its canvas limit) hung the load for good: no message, nothing opened. | `open-project.spec.ts` |
| KD59 | fixed (pending release) | C12 | Two project files chosen one after the other opened in the order they finished reading: a file chosen first that was slower opened over the one chosen later, or over a project made with Create meanwhile. | `open-project.spec.ts` |
| KD60 | fixed (pending release) | C02 | A file dropped on the page anywhere but the places that take one (the app bar, the Upload view away from its drop zone, the page itself) was opened by the browser in this tab, leaving the app and the open project for the file. | `file-drop.spec.ts` |
| KD61 | fixed (pending release) | C13 | Two presses of Undo or Redo before the first had finished decoding the tiles' pictures emptied and refilled the same lists, so the project ended with both joined: the song twice as long, with twice the recorded times. | `undo-pictures.spec.ts` |
| KD62 | fixed (pending release) | C13 | Each undo snapshot held every tile's own picture as PNG text, re-encoded at full size: one phone photo (4000 × 3000, a 7 MB JPEG) made every snapshot about 38 MB, so a few dozen edits came to gigabytes. Found in slice B1. | `pictures-cache.spec.ts` |
| KD63 | fixed (pending release) | C11 | The real-time export asked MediaRecorder for a format the browser would not record in. A list of codecs naming no sound codec ("video/webm;codecs=vp8") is refused by Firefox when the video has sound, so Firefox could not export on a machine too slow for the frame-by-frame encoder, nor ever make the progressive video. A browser offering none of the app's four formats would have been asked for "video/webm" anyway, never for its own (none seen). Found by the export smoke test on CI. | `known-defects/result-exports.spec.ts` |
| KD64 | fixed (pending release) | C11 | When the recorder would not start, the progressive video's error escaped: no message, and the "Rendering…" screen stayed up for good. The other exports said why but left their canvas capture running and their sound context open, and a progressive video that ended, made or cancelled, left its canvas capture running. Found with KD63. | `known-defects/result-exports.spec.ts` |
| KD65 | fixed (pending release) | C11 | A video recorded as it plays is timed by its sound's clock, and nothing checked that the clock ran. Firefox on CI kept the export's sound suspended, its clock at 0, and a browser that lets sound start only on a click can do the same: the recording then waited for good, the "Rendering…" screen at 0% with no message. Found by the export smoke test on CI. | `known-defects/result-exports.spec.ts` |
| KD66 | fixed (pending release) | C11 | When the browser could not record as it plays (no MediaRecorder, as in Playwright's WebKit on Linux; no format that starts; or no sound), a Full, Backing or stage video ended with no video, though the browser could encode it frame by frame, more slowly. Found with KD65. | `known-defects/result-exports.spec.ts` |
| KD67 | fixed (pending release) | C10 | In rounds and canons the highlighted card was taller than its lane: its picture, padding and ring crossed the dashed line into the lanes either side, by 6 to 10 px of a 360p frame, and the top lane's off the frame. Split from KD28 on 18 December, when the owner's live check found it in a four-voice canon. | `known-defects/result-exports.spec.ts` |
| KD68 | fixed (pending release) | C10 | In a canon's ending (its repeats of the loop and the unison pass), the lane of a voice whose own phrase did not cover the loop stopped on the last tile of that phrase, or showed "coming in…" before its first, while the voice sang the loop's other tiles: a unison finish was not in unison on screen. Found checking the owner's four-voice canon, 18 December. | `export.spec.ts` |
| KD69 | fixed (pending release) | C02 | A destructive confirmation's title ("Clear all uploads?", "Clear all tiles on this page?", the export warning) was the stylesheet's red on the themed dialog: about 1.9:1, below the 3:1 large text needs. Found building the package's dialogs, 18 December; the neutral confirmation's title, 1.4:1, was fixed then. The title now takes the theme's danger colour, 5.9 to 1 on the dialog. | `known-defects/upload-define.spec.ts` |
| KD70 | fixed (pending release) | C13 | An edit made in the Sync view (a nudge, a timeline drag, a loop mark or its Clear, a tile's direction) or the Result view (any setting, or a pick in the round and canon pickers) took no undo snapshot, so one Undo after it went back past it and past the edit before it, and Redo brought back only the earlier edit. Found and fixed in B3. | `known-defects/project-undo-settings.spec.ts` |
| KD71 | fixed (pending release) | C10 | A canon's entries, phrases and ending loop are places in the song's list of tiles, and no edit of the order moved them: a step removed, added or moved before a mark put the mark on another tile, and a mark whose own step was removed landed on the step that took its place, with nothing said. Only the round loop followed its steps. Found checking the owner's review of rounds after editing against the code, 19 December. Every edit of the order now takes each mark with its tile, and clears one whose tile was removed, whose tile is now the first (an entry), or that the edit leaves out of order; a note under the app bar says what was cleared, and Undo puts it back. A voice with no entry is left out of the preview and the video until one is picked, and the canon settings and a video's export warning say so. | `known-defects/order-sync-stages.spec.ts` |
| KD72 | fixed (pending release) | C13 | A run of nudges takes its undo step once the nudges pause for 0.4 s. An edit made before then went into the same step, so one Undo took back both; an edit under way when the pause came went into it half done; and two tiles' runs of nudges, one straight after the other, were one step. Found reviewing B3's first part (#92). The step is now the project as the last nudge left it, kept before any other edit takes a step or another tile is nudged. | `known-defects/project-undo-settings.spec.ts` |
| KD73 | fixed (pending release) | C13 | Undo and Redo put back the timing correction (the Result view's Global Timing Correction), but not its slider or its number, so the slider showed one correction and the preview used another. Found reviewing B3's first part (#92). Undo and Redo now set both, as opening a project does. | `known-defects/project-undo-settings.spec.ts` |
| KD74 | fixed (pending release) | C05 | In a song with no order drawn, a tile deleted in the Define view took the round loop and the canon's marks off their tiles: they are places in the song's list of tiles, which Finish builds again (and a saved file writes out again) without the tile, so every mark after it landed on the next tile, one on the tile itself on the tile after it, and one on the last tile past the end, with nothing said. Found while fixing KD71, 19 December. Finish and a saved file now take each mark to its tile's place in the list built again, and clear one whose tile was deleted; Finish says what it cleared. | `known-defects/order-sync-stages.spec.ts` |
| KD75 | fixed (pending release) | C12 | Offered several files as the board of a project saved before boards were named by their contents, the app stopped at the first one it could not read: a damaged PDF dropped with the project's own board made it refuse both ("... could not be read as a board, so no pictures were put back"). Recorded in 0.2.0's changelog; numbered checking the owner's review of 18 December against the code. A file that cannot be read is now skipped and named ("... could not be read, so it was skipped."), and the others are judged without it. | `known-defects/project-undo-settings.spec.ts` |
| KD76 | fixed (pending release) | C12 | A project file whose canon gives a voice an entry after the song's last tile (as a file saved before the marks followed their tiles could, KD71) opened with that voice coming in on the last tile, and nothing said: the Result view moves an entry it cannot place onto the last tile. Found checking the owner's review of 18 December against the code. The canon's marks are now checked against the song as a file opens: a mark that cannot be placed is cleared, and the load report says so under Repaired ("Voice 3's entry was on cue 21, but the song has 16 cues, so it was cleared. ..."). | `known-defects/project-undo-settings.spec.ts` |
| KD77 | fixed (pending release) | C12 | Opening a project without the song it was timed against said nothing about the song, so the teacher was not told which file to add. A package without the project's songs said to drop them on the page, where only a board's PDF or pictures are taken. Found checking the owner's review of 18 December against the code. The load report now lists, under Missing, each track the project names that is not here, by name, with how to add it (reload See Song, add it at the Upload step, then open the project again), for a project file and a package alike. | `known-defects/project-undo-settings.spec.ts` |
| KD78 | fixed (pending release) | C12 | A song held on the Upload view that the browser cannot decode became the project's player with no sound when a project was opened, and nothing was said. Found checking the owner's review of 18 December against the code. The load report now says so under Missing ("... could not be read as a song, so the project opens without sound."), followed by the project's own tracks to add. | `known-defects/project-undo-settings.spec.ts` |
| KD79 | fixed (pending release) | C12 | Some repairs made while a file opens drop data with nothing said. A recorded timing whose times cannot be read leaves its step untimed (the test's case); so do a round mark that is not a whole number, a step's stage that is not a number, and settings of the wrong kind, which go back to their defaults. Recorded in 0.2.0's changelog; numbered checking the owner's review of 18 December against the code. Every one of these repairs is now named in the load report, under Repaired, each saying first what it changed, in the owner's words: "Cue 2 is now untimed: its recorded timing could not be read." | `known-defects/project-undo-settings.spec.ts` |
| KD80 | fixed (pending release) | C12 | Matching a board to a project saved before boards were named by their contents read every file offered, one after another, with nothing on screen to say what it was reading and no way to stop it. Recorded in 0.2.0's changelog; numbered checking the owner's review of 18 December against the code. Files are now read one at a time, and once that takes a moment a note under the app bar says which ("Checking the pages of ... (1 of 2)"), with a Cancel that stops it with nothing changed and nothing said. | `known-defects/project-undo-settings.spec.ts` |
| KD81 | fixed (pending release) | C13 | Undo of Add tile or Add page left the board pointing at what Undo took away. After Add tile and Undo, the removed tile stayed selected: a press on the board then failed, and a picture chosen for it was lost. After Add page and Undo on a symbol board, the page shown was the removed one ("Page 2 / 2" with one page), and a press failed; Redo brought the page back grey, as a placeholder, not white. Found by the owner's code review of #88; the page half found checking it. After Undo or Redo the view now goes back to a page that is there and its label says so; a tile stays selected only while it is there, known by its id rather than its place; and a page Redo brings back to a board is blank and white, as Add page made it. | `known-defects/project-undo-settings.spec.ts` |
| KD82 | fixed (pending release) | C12 | Opening a project whose song could not be read kept the last project's song for the waveform, so the Sync view drew the earlier recording under this project's cues while the player had no sound. (A project file using a song held on the Upload view is by design, and the load report says so.) Found by the owner's code review of #90. The waveform is now drawn from the opened project's song or none, and without a song the Sync view's timeline is drawn empty. | `known-defects/project-undo-settings.spec.ts` |
| KD83 | fixed (pending release) | C07 | A round loop marked on a made board's video was cleared whenever the board's audio was made again: by a new tempo or sound in the Audio panel, and as soon as a saved board was opened again, so the loop its file kept was lost too. Found by the owner's code review of #87. The round loop and the canon's marks now go with their cards into the video made again, by which card each is on, not by its place in the song: a mark is never moved onto another card; one that cannot follow its own is cleared, and the note under the app bar says so. (Until 29 December 2026 a song whose order was edited elsewhere played in the board's order when made again, and its marks were cleared. It keeps its order since, and its marks with it.) | `rhythm-make.spec.ts`, `compile-again.test.ts` |
| KD84 | fixed (pending release) | C12 | Save all wrote a package whatever its size, though See Song refuses to open one over 256 MB, so a project with long recordings could be saved in a file it cannot open again. The refusal on opening rounded both sizes to whole megabytes ("It is 1 MB; a package may be at most 1 MB"). Found by the owner's code review of #90. A package is now held, as it is written, to every limit its readers hold it to: one over a limit is not written, and Save all says how large it would be and offers Save project instead. Sizes are said to a tenth of a megabyte, a size rounded up and a limit down, so a size over a limit never reads as no more than it. The test lowers the limit with a test hook rather than write 256 MB. | `package.spec.ts` |
| KD85 | fixed (pending release) | C12 | A board made from an SVG picture was saved in its package but did not come back from it: the original was given back as a PNG, which the browser cannot draw, and the load report asked for the picture to be dropped on the page. Found by the owner's code review of #90. An original's type is read from its name, and .svg is now among the names known, so the board comes back drawn as it was saved. | `package.spec.ts` |
| KD86 | fixed (pending release) | C10 | With no following voice left to come in (each entry cleared, as removing its step does), the canon's leader still sang its ending loop, but through the ending the preview and the video held the last tile instead of the loop. Found by the owner's code review of #96. With no following voice in, the preview and the video now draw the leader's own lane through its ending, on the tile of the loop it is singing; with no ending, the last tile is held after the line, as before. The review also found that the leader's ending does not count towards the video's length, so a video whose song ends with the line cuts it short: that is the behaviour Release 0 recorded as it was (C11, above), left as it is until the owner decides. | `known-defects/order-sync-stages.spec.ts` |
| KD87 | fixed (pending release) | C12 | A save note that appeared while the board note (Putting the pictures back) was up went on top of it and hid its Cancel. Found by the owner's code review of #98. The notes under the app bar are now stacked one under the other whenever one shows or goes: the save note first, the board note under it, whichever came up first, and a note that goes lets the one under it move up. | `known-defects/project-undo-settings.spec.ts` |
| KD88 | fixed (pending release) | C12 | A made board whose file said it was made from rhythm cards but whose music was a tune replaced the open project, then said "Failed to parse project file", with no load report. Found by the owner's code review of #87. Music must now suit the cards it names, a rhythm the Fruit characters or Syllables and a tune the other four sets. Music that does not is left out, and the load report says why and what can still be done: a rhythm board's audio can be made again from its cards on the Audio panel, but a held card (a bell, hand sign, stave or pitch card) is known only from the music, so a board of them cannot have its audio made again (until 29 December 2026: held cards and their lengths are known by how they look since, so theirs can be made again too, and only a tune written on the stave needs its music). Cards this build does not know are not checked against, and nothing is promised of them. | `rhythm-make.spec.ts`, `pitch-make.spec.ts` |
| KD89 | fixed (pending release) | C12 | Where the browser has no crypto.subtle (See Song opened from a file, or over plain HTTP), opening a package checked every file in it without letting the page answer: its progress was not drawn and its Cancel could not be pressed until the check was over. Found by the owner's code review of #90. The checks now pause for the page after each file and after each mebibyte of a long hash, and a Cancel stops them at the next pause. The ZIP's own CRC-32 check, before the files are checked, still runs in one go (about 0.8 s for a 256 MB package on the test machine). | `package.spec.ts` |
| KD90 | fixed (pending release) | C11 | A video recorded as it plays went on recording while See Song was hidden (another tab or window in front), though a hidden page draws nothing: the file held the last picture for as long as the page was hidden (2 s hidden, 2.03 s of the video stood still), and it was offered with no word. Found by trying B3.5's faults on main. The recording now stops at once when See Song is hidden, nothing is offered, and the page says why and to keep See Song in front until the video is made. | `known-defects/result-exports.spec.ts` |
| KD91 | fixed (pending release) | C11 | A progressive video whose file the browser did not take left the "Rendering…" screen up for good: the error escaped, so the export never ended, its pictures stayed held, and no other export could be made. Found by trying B3.5's faults on main. It now hands its file over inside the same wrapper as the other exports, so it ends as they do, and the page says the video was not saved. | `known-defects/result-exports.spec.ts` |
| KD92 | fixed (pending release) | C11 | A progressive video whose song could not be read was made without sound, and offered with no word; the other videos stopped and said so. Found by trying B3.5's faults on main. It now stops as they do, and the page says the song could not be read and how to add it again. | `known-defects/result-exports.spec.ts` |
| KD93 | fixed (pending release) | C11 | A recording that failed partway let go of its sound twice, once for the failure and once as the recorder stopped, and the second threw an error in the page ("Cannot close a closed AudioContext"). Found by trying B3.5's faults on main. Its sound is now closed once, however the recording ends, and the page says the video stopped partway. | `known-defects/result-exports.spec.ts` |
| KD94 | fixed (pending release) | C12, C11, C16 | A double click on Save, Save all or Export Manifest made the file twice, two downloads of the same project. And the second click of a double click closed a dialog the first click had opened, since it landed beside it: the sync-issues warning that any export or save button opens first, and, at a person's pace, the dialog Save all opens when the project's board is not open here. Nothing was made, and nothing was said. Found by testing B3.6. The second click of a double click is now not a second save; it leaves an open dialog open, with the focus where it was, and so do the other confirmations, which share the code. A single click beside a dialog still closes it. | `known-defects/project-undo-settings.spec.ts` |
| KD95 | fixed (pending release) | C11 | A video made frame by frame waited for good on an encoder that stopped making frames, and Cancel did not end the wait: the export waited for the encoder to take the frames given it, or to finish, and looked at nothing else. Safari's H.264 encoder is reported to stop like that in the profiles the app no longer asks it for (`docs/verification/export-devices.md`); no encoder the app uses is known to. With the page behind an export inert (KD29 to KD31), only reloading See Song would have got out, losing any work not saved. Found with B3.5. Cancel now ends the wait at once, the encoder's measuring included, and an encoder that makes nothing for ten seconds of a wait is taken to have failed, so the video is recorded as it plays instead. Only time See Song is running and not hidden counts towards the ten seconds: review found that, as first fixed, a hidden page's held-back timers or a computer asleep could use them up and give up on a working encoder. | `export-recovery.spec.ts`, `test/unit/encoder-watch.test.ts` |
| KD96 | fixed (pending release) | C11 | Cancel pressed while the practice videos were packed into one ZIP file did not stop it: the screen said "Cancelling…", then the file was offered, and the note said it was saved. Found by mutation testing B3.5's tests: the check that nothing a cancelled export meets on its way out is told had no test that reached it. Once Cancel is pressed the videos are not offered, whether the packing then ends or fails, and nothing is said. The packing itself cannot be stopped partway: what it makes is let go. The same check now follows a video made frame by frame, whose last steps (putting its sound in, closing the file) did not look at Cancel either; that window is too short for a test to reach. | `export-recovery.spec.ts` |
| KD97 | fixed (pending release) | C11 | A made board's beat accented every fourth click from the start of its tracks, the count-in included, so a count-in that is not whole bars (1, 2, 3 or 6 beats in 4/4) accented another beat of every bar of the tune: after three beats of count-in, its second beat, so the accents heard were not where the bars of the board begin. Found building the stave board, whose count-in follows the time. The tune's bars now begin on its first beat and the count-in is the end of a bar before it: a count-in of whole bars begins with an accent, as before, and one shorter than a bar has none. | `rhythm-make.spec.ts`, `test/unit/rhythm.test.ts` |
| KD98 | fixed (pending release) | C12 | The Audio panel of a board made from cards did not hear a project that opened while it made the video again: the panel kept the board before's tempo, sound, count-in and beat, so its next change made the video again with those. And the video made again took a new place in the queue of projects as it opened, so a project chosen before it was covered by it if that project was ready first, and was not opened at all, without a word, if it was ready after it. Found by an independent review of the stave board's Audio panel. The panel now hears every project that opens, and the video made again keeps the place of the board it was made from, so it opens only while that board is still the one open: whichever is ready first, a project chosen meanwhile is the one open. | `rhythm-make.spec.ts` |
| KD99 | fixed (pending release) | C09 | A project opened on the Sync view took the last project's style at its first stage pick: its presentation, background colour and number of tiles shown changed to those of the project seen before it on the Result view. Opening a project replaced its style but left the Result view's style controls showing the last project's, and every segmented picker, the Sync view's stage buttons among them, read every style control when pressed. An Undo on the Sync view had the same fault: it put back the style before, and the next stage pick put back the one it took away. A tune written on the stave hid it by being its sheet only. Found by an independent review of the stave board. The controls now show the style of the project that opens, and of the snapshot an Undo or Redo puts back, whatever view is shown. A canon's entries stay as the file or the snapshot has them: only the Result view, and a change to a style control, fit them to the tiles. | `known-defects/order-sync-stages.spec.ts` |
| KD100 | fixed (pending release) | C12 | A board opened from its project file on its maker page took the tracks the page held for the board made before it. Opened over another board made on the same page, it came back with its own pictures, cues and tempo, but the player played the other board's song, and its Full and Backing videos had the other board's tracks, at that board's length; the load report said to add its songs at the Upload step, which a maker page does not have, and its audio was not made again. A board saved before its video was made, opened the same way, held the other board's tracks, the report said they were restored, and saved again its file named them as its songs. Opening a project decoded whatever song was held, and on a maker page that is the last board's. A package, which brings its own tracks, opened right. On a maker page a song held is now kept only where it is the opened project's own recording (the same content id): any other is let go as the project opens, and the players are emptied, so the board's tracks are made again, on the Result view as it opens, or when its video is made. A package's own tracks are used, and a song held only where it is the package's own. | `rhythm-make.spec.ts` |
| KD101 | fixed (pending release) | C11 | The board PDF of a board made in the app was not A4: a Rhythm or Pitch board, a board begun with Create Symbol Board, and a score saved with Notation's Download PDF. Each page was 1058.67 x 1497.33 pt (373 x 528 mm), since the sheet is 794 x 1123 pixels (A4 at 96 to the inch) and jsPDF's 'px' unit is 4/3 of a point. It looks like A4 on screen, but the file tells the printer the paper is 16/9 of A4's width and height (larger than A3), so printed at Actual size a sheet of A4 holds only part of the board, 56% of its width and height. Found by measuring fresh boards and a one- and a two-page score. A page the app made is now printed on A4, the page's way up, with the whole board on it at the pixels it was drawn with, as large as the paper allows and in the middle: printed at Actual size, a sheet of A4 is the board as drawn. | `rhythm-make.spec.ts`, `pitch-make.spec.ts`, `notation-make.spec.ts`, `characterisation/c11-exports-ui.spec.ts`, `test/unit/paper.test.ts` |
| KD102 | fixed (pending release) | C11 | The board PDF of an uploaded board was not the board's own size, and a wide one was cut off. Each page was 4/3 of its pixels in points, so a page from a PDF (read at 2 pixels to the point) came out at 8/3 of its size, an A4 board at 560 x 792 mm, and a picture at 54 pixels to the inch where a browser shows it at 96. And every page was made portrait: jsPDF turns the paper, not the picture, so a wide page (a 16:9 slide, 960 x 540 pt) came out on a portrait page 1440 x 2560 pt, its picture running off the paper's right edge and the paper's lower part blank. An uploaded board reaches the board PDF where the board tools show: on a Create page, by opening a project made from it. Found checking that the fix for KD101 leaves uploaded boards their own paper. Which paper a page gets now follows where it came from, never its size in pixels: a page from an uploaded PDF is printed on that page's own paper (its pixels at 2 to the point: within half a point of the original), a page from an uploaded picture at 96 pixels to the inch, and a page added to the board on the first page's paper, each the way up it is, its picture covering the paper. | `board-pdf.spec.ts`, `test/unit/paper.test.ts` |
| KD103 | fixed (pending release) | C18 | Leaving Notation's Create lost a tune being written on the stave without a word. A double-click on the logo asks first where there is work on the page, as Start Over does, but what counted as work was a board with tiles on it or files chosen on the Upload view: a tune on the stave is neither until its video is made. So with notes written, the logo went straight to the start menu. A card board asked. Found probing the ways out of each page, before adding ways back that can be seen (stage B of `docs/cohesion.md`). A board a maker is writing on a page of its own now counts as work from its first note, since its music is kept with the project from then: the logo asks, and with the notes taken out again it goes straight back. | `characterisation/c18-brand.spec.ts` |
| KD104 | fixed (pending release) | C18 | The switch between an area's two kinds of card left a board without a word. The other kind is another screen, and the switch's link to it was a plain link: pressed with cards on the board, it left the page at once and the board was lost, where the logo, the other way out, asks first. Found with KD103. Every link on the page that goes to another page in the same tab now asks first where there is work on the page, naming where it goes ("Go to Syllables?"); a click that opens a new tab or window, a download and a link within the page are left to the browser. | `make-kinds.spec.ts` |
| KD105 | fixed (pending release) | C16 | A confirmation took the focus and gave it back to nothing. The app's own confirmation (Clear, Start Over, the logo, the ways back) opens with the focus on its safe button; when it closed, by either button or by Escape, the focus fell to the page, so a keyboard user's next Tab started again from the top. It now gives the focus back to the button or link that asked, as the sync-issues warning and the load report do (KD51), before its action runs; the action may then move it on, as a confirmed Reset Recording does, to Record (`c08-sync.spec.ts`). Found by the place cards' keyboard test. | `place.spec.ts` |
| KD106 | fixed (pending release) | C05 | On a Create page the rail beside a board of cards offered two of See Song's tools for an uploaded sheet, and one of them emptied the board. Fill ("Auto-complete the grid") clears the page's tiles and reads them again from the page's picture; a board of cards has a blank page under it, so every card was taken off, and nothing was said (one Undo brought them back). Match ("Select tiles of a matching colour") selected every card, since each stands on the same white page. It was so on every screen of cards: Fruit characters, Syllables, Bells, Hand signs and Written note cards. Neither is offered now while a board of cards is made, as "Add an empty tile" never was (`updateMakeUI`); See Song's own page keeps both. Found 22 December 2026 while the rail's words were being read. | `make-kinds.spec.ts` |
| KD107 | fixed (pending release) | C09 | In a lanes video of a tune written on the stave, a stage left in sight what gives a hidden beat away. It covered the beat's box on the stave and the card in its column, and no more. So: the pitch written under a hidden note is read under its covered box (it is written outside the box); the bar along the beats a hidden note is held stays, on the stave at the note's own height and in the card lanes beside the covered card; and with only the first beat of a note hidden, its second beat shows the note in full: written again on the stave after a bar line, said by the card tied on, and in the grid, where a line ends at the bar line, shown as the bell again. The ties to and from a covered card stay too, which was a default of the lanes as shipped that the owner reversed on 22 December 2026 ("suppress ties or fragments that would disclose information intentionally hidden from pupils"). A stage's look that keeps the picture and covers the word covered the foot of the box, where the low notes are, and left the pitch. Found 22 December 2026 while the held and tied notes were being redrawn. Now a stage has one rule in the lanes (`stagedItems` for the cards, `stagedScene` for the stave, `src/lanes/draw.ts`). A cover stands on each beat whose picture the stage hides, in every lane, and nowhere else: on the stave the beat's box, covered whole; in the card lanes a card in its column, the bell cut where the stave cuts its note so that it has one too. A note is drawn up to its first such beat, as a note that ends there: no note, card, tie or bar of it from there on, the ring and the fade ending there, and its bell saying the length left in sight. A beat's word is the card's word, and on the stave the pitch under its note: covered where the look covers it. A cover is one colour in a lane, so a hidden rest is not told from a hidden note. | `notation-lanes.spec.ts`, `test/unit/lanes-draw.test.ts` |
| KD108 | open | C09 | On the sheet of a tune written on the stave, a stage leaves in sight what gives a hidden note away, as KD107 says of the lanes. The sheet covers a hidden cue's tile, which is its beat's box; the pitch under the note is drawn on the board's page outside the box, so it is read under the cover, and a note held over a bar line is written again, tied, in the next box. The sheet is the style a tune written on the stave opens in, and Show the pitch is on for a new tune. The covers are See Song's own (`drawSheetFrame`); the board's page and its boxes are Notation's. Found 22 December 2026 with KD107. | `notation-lanes.spec.ts` |
| KD109 | fixed (pending release) | C05 | What a board of cards says was read out and never shown. A Create page with a board of cards spoke through a status region hidden from sight, and nowhere else. Where a press changes nothing a person can see, a sighted teacher was told nothing: Make my video on an empty board ("Put at least one card on the board first."), a card pressed on a full page ("Every slot is full. Add a page to keep going."), a picture that cannot be read, a board that cannot be timed. It was so on every screen of cards. Notation's Create shows what it says under its stave. Found 22 December 2026 while building stage C. Such words are now shown too: a notice over the head of the board, under the strip of pages (over the board's foot, while the cards stood under the board), which takes no room, until the next thing is said or the next press or key (it has no clock). Where the page is one long column (under 900 px wide) it holds to the top of the window, since the tray may be off the screen. It is hidden from a reader, who has the words from the status region as before. What a press can be seen to do (a card placed, the hands shown without their words) is still only said. | `rhythm-make.spec.ts`, `pitch-make.spec.ts` |
| KD110 | fixed (pending release) | C17 | The Delete tool beside the board stopped being a picture card once anything was selected. `updateToolbarUI` (`index.tsx`) wrote "Delete Selected" or "Delete Selected (2)" as the button's whole content whenever the selection changed or a page was turned. That took out its bin picture and the word under it, and the words were wider than the card: at a card of 45 px they were cut off at both its edges. They were also not what the tool is called anywhere else ("Delete"; on a board of cards its hint is "Delete selected card"). It stayed so until the page was loaded again. It was so on See Song's own page and on every Create page of cards, where the first card placed did it, since a card placed is selected. Noted for See Song's side on 22 December 2026, in the pull request for stage B's follow-ups (#115); its row and its test came with the Create page's new layout, which put it in plain sight. See Song's side mended it: the tool is never rewritten, and how many tiles it would take is said in its name, out of sight ("Delete 2 selected" to a screen reader, "Delete" with nothing selected), in an element of its own. No count is in sight. The mark came off the layout's test where the two pieces of work met. | `make-layout.spec.ts`, `characterisation/c05-define.spec.ts` |
| KD111 | fixed (pending release) | C17 | In a window too short for a board of cards, what did not fit was cut off out of reach. The stage hides what its column cannot show: See Song's rule, whose own page has only the board in that column. A board of cards has its tray and its controls there too. With the cards under the page, as they were until 22 December 2026 and are in what is live, the part cut off was the row with Make my video: on Pitch's bells out of reach at 900 x 600 and at 940 x 700, and cut through at 1000 x 600. With the cards over the page it would be the page. Found 22 December 2026, measuring the new layout in small windows. On a board of cards the column now scrolls, so each part is reached; See Song's own column is as it was. | `make-layout.spec.ts` |
| KD112 | fixed (pending release) | C05 | On a Create page's board of cards, "Add your own picture" took a card's place. The Picture tool beside the board pressed See Song's Upload Image, which changes the picture of a tile that is selected, and the card last placed on a board is always selected. So a picture chosen after a card took that card's place without a word, while the notice over the board said "Add"; a second picture took the first one's place, so several could not be added one at a time; and on an empty board the picture stood off the page's slots, 220 px at 40, 56 against a card's 153 px in its slot. It was so on all five Create pages of cards, and Undo brought the card back. Found 23 December 2026, trying the tool before building several-at-once on it. The tool is the board's own now (`addOwnPictures`): every picture is a new tile in the next empty slot, as a card from the tray is, whatever is selected. On See Song's own page one picture with one tile selected still replaces that tile's picture: that is what the tool is for there. | `own-pictures-many.spec.ts` |
| KD113 | fixed (pending release) | C17 | At 1280 x 720 the Audio panel of a video made from cards did not show the line that says how the making went. The panel showed about 345 px of itself there and held about 495, so it scrolled, and its status line ("Making the audio again...", "The audio is ready.", or that the audio could not be made) was the last thing in it: some 90 px below what was in sight when the Key or the Tempo had just been changed. A screen reader was told, since the line is a status; a person looking was not, until the panel was scrolled. Found 23 December 2026, placing the line that says what a key did to the three lanes. Mended: the line stands beside the panel's name, in the panel's first row, and where the panel scrolls inside itself that row stays in sight over what scrolls under it; a setting the keyboard reaches going back up the panel is brought clear of the row. Where it is the page that scrolls (a tablet upright, a phone) the row goes with the panel, and the line is 79 px above the Key, where it was 338 px under it at 390 x 800. | `notation-lanes-start.spec.ts` |
| KD114 | open | C10 | What is done while the audio of a video made from cards is being made again is undone when the new video opens, about a second after a change in the Audio panel. Back to the board is answered by the video opening again, and a card placed on the board in between is gone; a style picked in between is put back to the one before. The video made again is built from the board, the settings and the marks read as its making begins (`src/workspace/make-board.ts`, `build`), and it replaces the open project when it lands: `setDoor` (`index.tsx`) opens a video made again whatever view is on show, and the loader then shows the view the project names. In what is live, and so since the Audio panel first made a video again. Found 23 December 2026 by a review of the lanes' start, which mended the other half: a change still waiting its quarter second when the person goes back now makes nothing. Not mended here: the mend is where the video lands (dropped where the Result view is no longer on show, and given the style on show rather than the one read a second before), or the Result view held still while it is made, as it is for a video first made. | `notation-lanes-start.spec.ts` (two tests) |
| KD115 | fixed (pending release) | C17 | In the Audio panel of a video made from cards, "Play the steady beat with the sounds" (a box to tick and its words) was a row 26 px tall wherever the words fitted beside the box, as at 1280 x 720 and 768 x 1024: a target under the 44 px this app keeps to. Wherever they did not fit, as at 1024 x 768 and on a phone, the words stood under the box, not beside it. Found 23 December 2026, mending KD113. Mended: the words stand beside the box at every size, on as many lines as they take, and the row is 44 px tall or more, all of it a press on the box. | `notation-lanes-start.spec.ts` |
| KD116 | open | C17 | In a window both small and narrow, the tap-timing check (opened from Teaching settings on a Resources page) has the last line of the words that say what to do under its pad: by 32 px at 320 x 480, 47 px at 320 x 400 and 18 px at 480 x 320. The check is a column that may not be taller than the window, and the one part of it that may shrink is that line's box (`.status`, `min-height: 1.5em`, `src/exercises/exercises.css`): its words overflow it, over the pad. In what is live, and so before the Resources pages' work of 23 and 24 December 2026, which mended it for a window 560 px wide or more by standing the pad beside the words (844 x 390, 640 x 360). Found 24 December 2026 by a third reading of that work. Not mended here: under 560 px there is no room beside the words, and the mend is a choice of what gives way, which is the owner's: a scroll that cuts Start and Done, a foot that stays in view, or the note left out. | `resources.spec.ts` |
| KD117 | open | C12 | A tune written on the stave and saved there opens again with a report that is not so. Saved before its video was made, it says "Missing: The pictures. Drop the board this project was made from (its PDF or pictures) on the page to put them back.", and there never were any. Saved before its video or after it, it says "Its audio is being made again, as it was made: at its tempo, with its sound.", and none is made until Make my video is pressed. The tune itself opens whole, and nothing of it is lost; but a teacher who saves and comes back is told to do something that cannot be done. `pictureFacts` (`index.tsx`) takes every page with no tile of its own for one whose picture is on a board that was dropped, and `madeAudio` takes every board the page can make for one being made now, which is so only where the project opens on its video. In what is live, and so before the work that was being read when it was found, on 28 December 2026. Not mended here: what the report is given is See Song's. Tried in a copy, and it works: no picture to miss where the board is the stave's own, and a third answer, beside "again" and "create", of which the report says nothing. (With no answer at all the report says that the track the page made is missing.) KD135 is of the report's words, and not of these two. | `notation-make.spec.ts` (two tests) |
| KD130 | open | C10 | Outside a round's or a canon's lanes, the highlighted tile's card changes size with its picture: the card is drawn round the fitted picture, not round a box of one size, so a tile with a picture of its own, or whose box was resized, has a card of another size in the conveyor, spotlight, phrase line, now and next, and vertical styles. Split from KD28 when the lanes were fixed (22 December): the owner's decision was for lanes, and a card of one size in the other styles changes most of the golden frames. It waits for the owner. | `known-defects/result-exports.spec.ts` |
| KD131 | open | C10 | In a round's or a canon's video a lane's label ("Voice 2", "Group 3") is white text on its voice's colour: 3.9 to 1 on the red, 3.3 on the green and 3.2 on the amber. The label is bold and 13 pixels tall in a frame 360 tall, so in the preview and in a small video it is text that needs 4.5 to 1; from a frame 540 tall it is large text, which needs 3 to 1, and all four pass. The app's own voice badges were given colours that read for the same reason (KD54); the video's labels were left as they were. Found on 23 December while the lanes' rings were measured (KD28). A fix changes the look of every round and canon video, so it waits for the owner. | `known-defects/result-exports.spec.ts` |
| KD132 | open | C11 | A round's video does not wait for its last voice. A round's following voices sing the leader's line later, each by the round's gap, and a voice that has finished repeats the marked phrase with the others until the last has finished, so that the round ends in unison. A video runs as long as the song, or 1.5 s past the leader's last tile, or past the last of a canon's voices; a round's voices are not counted, so where the song is shorter than the round the video stops before that. In the reference round (a 30 s song, the leader's line ending at 18 s, a gap of 7 s) the third voice ends its line at 32 s, and the video stops at 30 s with that voice on tile 14 of 16. Not a new finding: the checklist above has said it since Release 0 (C10, "the following voices are cut off at the song's end"). It is given a number on 23 December because of what the owner said of the canon's ending on 22 December: "Do not invent audio or silently truncate the performance." The canon's rule would mend it; that makes the reference round's video 3.5 s longer and changes eight of its golden frames and its expected sound, so it waits for the owner. | `known-defects/result-exports.spec.ts` |
| KD133 | open | C10 | The preview plays the song, so it stops where the song's sound ends, and its slider ends there. The part of a video that comes after (a canon's last voices, the leader's ending loop, the second and a half after the last tile) is in the video and cannot be seen in the preview. The Result view now says under the Quality buttons that the sound ends before the video does, and in those words' tooltip that the preview stops there. Found on 23 December with the canon's ending. A preview that plays on needs a clock of its own once the song has ended. | `known-defects/result-exports.spec.ts` |
| KD134 | open | C05 | The question Clear asks on the Refine Grid view ends "This can't be undone.", and it can: Clear takes a step of Undo like any other edit, and one Undo puts back every tile with its place in the order (16 of 16 on the reference board; Redo clears them again). The words were true before Undo covered that view and were left behind. They are in the Clear handler, which is held as it is on `main` until the Create pages' own questions have landed there, so the words wait for that. Found by the review of 22 December; seen on 23 December. | `known-defects/upload-define.spec.ts` |
| KD135 | open | C12 | The report on a project that has opened speaks See Song's words on every page. On a page that makes a board of cards it counts the cards as "cues" ("2 cues, none timed yet.") and calls the two tracks the page made by itself "The vocal track" and "The backing track", where the teacher placed cards and uploaded no track. For a project whose songs are not held, its advice is "reload See Song, add it at the Upload step", which such a page does not have; a board made there has its audio made again (KD100), so that advice is not reached from a board of cards. The report's words are written in `src/project/report.ts`, which knows nothing of the page it is shown on. The words wanted belong to each page, and the module that holds a page's own words is not on `main` yet, so that they are written once, this waits for it. Read from the code by the review of 22 December; seen on 23 December. | `known-defects/project-undo-settings.spec.ts` |
| KD136 | fixed (pending release) | C16 | Delete and Backspace took the selected tiles out from any control that was not a text box, a slider or a switch: with a tile selected and the focus on Save, Open, the guide's button, a step of the bar or the logo's link, either key altered the board. On a page that makes a board of cards the same keys took the selected cards out from the same places. The owner, 22 December: "Scope destructive editing shortcuts to the editing surface; unrelated controls must never alter the tune". The keys now answer from the editing surface alone: with the focus on the page itself, where a click on a tile leaves it, or on one of the Refine Grid view's own controls (its tools, zoom and pan, its pages, a board's tray of cards). From any control outside that view neither key does anything, and the tile stays selected. Found by the review of 22 December. | `known-defects/upload-define.spec.ts` |

## Golden frames

`test/e2e/golden.spec.ts` compares the pictures the preview and the exports draw
with PNGs in `test/e2e/__goldens__/golden.spec.ts/` (291 files, about 11 MB). Every frame is drawn
through the test hook at a video-frame time (*i* / 30 s), after every picture has
decoded and `document.fonts.ready` has resolved, at device pixel ratio 1. None is
a screenshot of playback.

| Set | Projects | Modes | Sizes |
|---|---|---|---|
| key moments | `basic`, `multipage-repeats`, `image-board` | all six | 640×360 |
| key moments | `basic` | all six | 1280×720 |
| mid-way through tile 3 | `basic` | all six | 1920×1080 |
| key moments, beat pulse on | `basic` | conveyor (its pop and hop dot) | 640×360 |
| key moments, beat pulse on, reduced motion emulated (Reduce animation following the device: no pop or hop, no slide, and the intro a cut) | `basic` | conveyor, phrase line | 640×360 |
| each stage, at the first step each stage hides and at the end | `multipage-repeats` | conveyor, sheet | 640×360 |
| stage 1, mid-way through the first step it hides (its mask at twice the preview's margins) | `multipage-repeats` | conveyor, sheet | 1280×720 |
| key moments and quarter points | `round`, `canon` | conveyor (the other modes don't draw them) | 640×360, 1280×720 |
| in the count-in, the middle of beats 0, 1, 3, 4, 5 and 7, and the last frame | the brief's tune, written in Notation's Create (`support/stave.ts`) | Lanes, Lanes grid | 640×360 |
| the middle of beats 3 and 4 (the note held over the bar line: two cards tied) | the same | Lanes, Lanes grid | 1280×720 |
| the middle of beat 3, with Bell colours | the same | Lanes, Lanes grid | 640×360 |

`test/e2e/golden-board-lanes.spec.ts` compares the lanes of a board of bells (`support/bells.ts`) with PNGs in
`test/e2e/__goldens__/golden-board-lanes.spec.ts/lanes/` (24 files), drawn and compared as the frames above are; `npm
run test:e2e -- golden` runs both files. In Lanes and Lanes grid: in the count-in, the middle of beats 0, 3, 4, 7, 8
and 11, and a second after the music's end, at 640×360; beats 4 and 8 at 1280×720 (the held bell ringed with its
length, and the bell written again on the next page); and beats 0 and 4 in the key of B flat at 640×360.

Key moments: half a second before the first tile (mid-way through the intro
fades), the first tile, mid-way through tile 3, one frame either side of the
change to tile 4, mid-way through the last tile, and the video's last frame. The
frame on which a tile change falls is left out, the quarter points' included: a
tap is stored to the microsecond, so which side of it that frame lands on is
chance. The beat pulse is off by default, so only its own sets draw the pop and
the hop dot; the reduced-motion set must differ from them one frame into tile 1.
The lanes sets are drawn mid-beat, since nothing in them moves within a beat; the
tune is made in the test, not read from a fixture, so its timings are the
stave's own (one cue a beat at 80 a minute after a count-in of four). A change
of a few pixels a card (the cards' round corners, 22 December 2026) passes the
comparison's everyday tolerance, so such a change has a test of its own
(`notation-lanes.spec.ts`) and its frames are compared with `GOLDEN_EXACT=1`.

640×360 frames are drawn on the preview canvas with `frameAtSize(t, 360)`, as
`__importProbe.frameAt` draws, and the per-stage set with
`exportFrameAt('stage', t, 360, { stage })`. 1280×720 and 1920×1080 frames are
drawn with `frameAtSize`, through the app's own high-resolution begin and end
functions, as an export draws.

**Comparison** (`support/golden.ts`):

- by default, `toMatchSnapshot` with `threshold` 0.02 and `maxDiffPixelRatio`
  0.002. A pixel counts as different only when its colour moves by more than
  about 5 levels of grey (pixelmatch's distance; Playwright's default threshold,
  0.2, would allow about 52, so a lighter background or a fainter tile would
  pass), and pixels taken for anti-aliasing aren't counted. Up to 0.2% of pixels
  (about 460 at 640×360) may differ by more than that. This absorbs small
  rendering differences between machines; it can't show two images are the
  same;
- `GOLDEN_EXACT=1`: every PNG must be byte for byte its golden file. Every
  commit and acceptance criterion that claims identical output is checked this
  way. The canvas PNG encoder is deterministic within one browser build, so
  equal bytes mean equal pixels.

Stability: `GOLDEN_EXACT=1 npm run test:e2e -- golden --repeat-each=3` passes.

The goldens belong to the pinned browser build and the bundled fonts. Update
them only in a commit marked [visual], or [fix] when the fix shows:

```
npm run test:e2e -- golden --update-snapshots=all
```

One of them is a picture in the app as well: the start menu's
`src/hub/lanes-frame.png` is a copy of `golden.spec.ts/lanes/360-lanes-beat1.png`.
When that frame changes, copy it and update its record in
`src/art/PROVENANCE.json`; `hub.spec.ts` fails until both files are the same.

## PDF hardening

Two published flaws let a crafted PDF run script in the app's page when it is
opened: CVE-2024-4367, in every pdf.js before 4.2.67 (it compiled some font
outlines with `eval`), and GHSA-hq66-cqwq-w95j, in pdf.js 5.6.83 up to 6.2.108.
The app uses pdf.js 6.5.438, which has neither. While it used 3.11 it opened
every board with `isEvalSupported: false`, the published workaround, and a lint
rule held every `getDocument` call to it; pdf.js 5 and 6 have no such option, as
they compile nothing, so the option and that rule are gone.

The guard now is the version. `scripts/lib/pdfjs-version.mjs`, run by
`npm run lint` through `scripts/check-repo.mjs`, fails unless both the range
`package.json` asks for (its lowest version) and the copy installed in
`node_modules` are at least 6.2.108 (`test/unit/pdfjs-version.test.ts`), so
neither a downgrade nor a stale install brings a hole back. A flaw found later
is `npm audit`'s to report; when one is fixed, the floor moves up.

The app loads pdf.js's legacy build (`pdfjs-dist/legacy/build/`), which pdf.js
makes for browsers without its newest JavaScript: the modern build needs, for
one, `Promise.withResolvers` (Safari 17.4), and an older iPad has not got it.

The app reads PDF pages through the page reader (`src/runtime/pdf.ts`), which is
handed the call that opens a document rather than calling `getDocument` itself,
and releases a document through the task that opened it (pdf.js 6 has no other
way). It draws a page on the context it is given (`canvas: null`, as pdf.js 6
asks for when a context is given).

Every golden frame is identical on pdf.js 6.5.438 (`GOLDEN_EXACT=1`), and the
page reader still draws every page of every board and page-area fixture pixel
for pixel as the oracle does (`pdf-reader.spec.ts`), which shows that boards
render as before.

## Layers

The project model and loader (`src/project/`), the asset store (`src/assets/`),
the sounds (`src/audio/`), the musical definitions (`src/music/`), the set compiler
(`src/teach/`), the derivative cache and image keys (`src/images/`) and the PDF page
reader (`src/runtime/pdf.ts`) are shared: the Rhythm,
Pitch and Notation areas call the same interfaces as See Song, without loading See
Song's page. `scripts/lib/layers.mjs`, run by `npm run lint` through
`scripts/check-repo.mjs`, keeps them so (`test/unit/layers.test.ts`):

- `src/project/`, `src/assets/`, `src/audio/`, `src/geometry/`, `src/images/`, `src/music/`
  and `src/teach/` name no browser global (`document`,
  `window`, `navigator`, `location`, `Image`, `Audio`, `OffscreenCanvas`,
  `createImageBitmap`, `alert`, `AudioContext` and the like), whether bare or
  reached through the global object (`globalThis.document`, `self?.window`), and
  `src/runtime/` names neither `document` nor `window`: it is handed its canvas
  and its opener.
- None of them imports (or `require`s) `index.tsx`, `src/ui/` or `src/testing/`.
- Every script file in them is read, whatever its module kind (`.ts`, `.tsx`,
  `.mts`, `.js`, `.mjs` and the like).

It reads code only (`scripts/lib/code-only.mjs`, `test/unit/code-only.test.ts`), so a word in a comment or a
message is not a use, and a key, a type member or a parameter named `window` is
not either (`ok ? window : x` is). The one thing it cannot see is a name built at
run time, as with the `getDocument` check.

## The steps' pictures (slice B1)

Each step's picture is a derivative in a bounded cache (`src/images/cache.ts`; budget
128 MB of decoded pixels for what nobody shows), under an image key: the picture it is
made from (named by the picture object itself, `PictureNames`), the part cut out, and
the size (`src/images/keys.ts`). The Sync and Result views pin what they show and an
export pins what it draws; undo snapshots name each tile's own picture by a reference
(`src/images/pictures.ts`), never its data.

- `test/unit/derivative-cache.test.ts`: the cache (made once however many ask; LRU
  eviction that closes what it drops; counted pins, also before an entry is made;
  clear; a failed make is not kept), and criterion B1.2: within the budget after every
  step of 10,000 seeded requests, every derivative closed exactly once.
- `test/e2e/pictures-cache.spec.ts` (`@pictures-cache`): B1.3 (`long`'s 60 steps show
  40 pictures cut from 3 pages, each made once; three seconds of export make none
  again), B1.4 (an export's pins are let go of; nothing is pinned outside the Sync and
  Result views; nothing of a project is held once another opens), B1.5 (50 snapshots of
  `long` within 5 MB, none holding picture data), B1.6 (after a seeded run of frames,
  exports, Undo, Redo and the cache let go of, every original still hashes to its id
  and every picture made again has the same pixels), and KD62 (a phone photo on a tile
  keeps each snapshot under 100,000 characters, and Undo gives the very photo back).
- B1.1, nothing visible changes: `golden.spec.ts` with `GOLDEN_EXACT=1`.

The hooks it reads: `getTileCache` (each step's key, what is held, shown and exported,
the cache's counts, and how many pictures undo holds), `tileHashes`, `forgetTileCache`
and `verifyAssets`.

## A tile's own picture keeps its shape (slice B2, KD52)

`test/e2e/pictures-fit.spec.ts` (`@pictures-fit`, criterion B2.1) gives a portrait tile a wide picture (300 x 100,
pure green with a one-pixel border) and measures the green wherever the app draws a tile's own picture: the Define and
Order canvases (their own pixels; the Order view lays a quarter-white veil over a tile not yet in the order), the Order
strip's thumbnail, a frame of each of the six modes at 1280 x 720, and, in board mode, the board's images (ZIP) and the
board PDF (its one picture read back with pdf.js). Each must keep the picture's width:height within 1%, or 1 px of
rounding on each side where that allows more. One `drawPictureFitted` serves all seven places; putting the stretched
drawing back at any one of them fails the test.

## Pictures of one's own, several at once (KD112)

`test/e2e/own-pictures-many.spec.ts` (`@own-pictures-many`, 22 tests) chooses several files at once in the two tools
that add a picture of the person's own. Each picture file is made in the test, of one colour and of a shape no other
has (240 x 240, 300 x 100, 100 x 300, 300 x 150, 150 x 300), so a tile's box says which picture it holds; and each
tile's picture is read back from the page and its SHA-256 compared with the file's, so the order is proved from the
bytes and not from the look.

**Beside a Create page's board of cards** (the Picture tool; Pitch's bells, and one test on each of the five pages):

- **KD112:** with two cards placed, the second still selected, a picture goes in slot 3; both cards are the cards they
  were; a second picture straight after goes in slot 4 and the first is not replaced; the video made afterwards has
  two cards.
- On an empty board a wide picture is 153 x 51 in the middle of slot 1, and a tall one 51 x 153 in slot 2.
- Four at once, with slot 2 empty between two cards: slots 2, 4, 5 and 6 in the order chosen, all four selected, "4
  pictures placed." read out and nothing left in sight, "Adding 4 pictures…" shown while they are read, one undo step;
  Undo takes all four off and Redo puts them back.
- Five at once on a page with two slots left: two there and three on a new page 2, page 1 still on show with its two
  selected, "5 pictures placed: 2 on page 1 and 3 on new page 2." in sight and read out, the strip "Page 1 / 2"; one
  Undo takes the page away with them. Then one more from the full page goes to page 2, which is then on show.
- A text file chosen between two pictures is left out and named in sight; chosen alone it adds nothing, takes no undo
  step and is still named.
- The chooser is the board's own (`#make-own-picture-files`), takes several and pictures only, and gives the same
  picture twice running.
- A card being dragged when two pictures land: the card stays where the drag had brought it, the pictures are in
  their slots and selected, a further move of the pointer moves nothing, and one Undo takes the pictures off.

**On See Song's own page** (Upload Image):

- A blank board: five at once are three across and two under, 220 px slots 26 px apart from 40, 56, each picture
  fitted in the middle of its slot; all selected; "5 pictures added as tiles." for a reader; the page not grown; one
  undo step. Two more together take the third slot of the second row and begin a third.
- Two side by side, then two more together: the third slot of the first row is taken, so two do not make every row
  two.
- A sheet four across with a song: five at once make a fifth row of four under its last, as far under as its rows
  are apart, and begin a sixth; the sheet's own tiles do not move; the page holds the lowest; one Undo takes all five.
- One picture with one tile selected replaces that tile's picture; two with a tile selected are both added and the
  tile keeps its own.
- A text file chosen with pictures is named in the note under the bar, with how many were added.

Found by a review before the work was merged (23 December 2026), each with its own case:

- A square, a wide and a broad picture in one row, then two more together: the new row is 17 px under the square
  (y 293), its slots as tall as the broad picture, and neither new picture lies on any of the first three. It began
  at 238, inside the square.
- Four at once, then one on its own: it takes the slot after the fourth, in line with the columns. And from an empty
  board two added one at a time still stand in one column.
- A sheet four across whose last row has lost its first three tiles: one picture on its own goes to the start of a
  fifth row, two more together carry that row on, and every tile ends on the page. One at a time it went beyond the
  page's right edge.
- A tile being dragged when two pictures land: as on a Create page, above.
- A board saved, a picture chosen and held while it is read, and the saved board opened meanwhile: the picture is not
  on the board that opened, and the chooser is emptied. A picture is read too quickly to step in between, so the test
  holds the next picture's loading (the `src` of the next `Image`) until it lets go.

`test/unit/grid-slots.test.ts` holds the arithmetic without a page: `nextFreeSlots` (the next empty cells in order,
none twice, the page on show first, new pages for what has no room), `rowAcross` (how many a row holds) and
`slotClearOf` (a slot that lies on a tile goes under every tile, a whole pixel clear; one that lies on none is left
alone; on a thousand pages of tiles anywhere it is never left on one). `test/unit/own-pictures.test.ts` holds every
sentence the board says.

Where a slot goes on See Song's page is worked out in the page's own script, which a unit test cannot load. It was
tried apart from the tests on 23 December 2026: the function's text as it was and as it is now, run side by side over
509,725 slots on 38,086 made-up pages (blank boards and cut sheets, pictures of twelve shapes), in two runs.

- Pages as the app makes them. Several at once lay on a tile in none of 44,851 lots (in 532 as it was), and no slot
  ran off the page's right edge (1,831 did). Of 30,228 pictures added one at a time, 18,698 went exactly where they
  went before, 10,940 were on a board of pictures side by side (the new rule), and the other 590 had run off the
  page. 118 of those added one at a time lay one pixel on a tile, on made-up sheets whose rows touch, as they did
  before.
- Pages with tiles moved and resized by hand between lots. None of 228,957 slots of several at once lay on a tile
  (3,185 did) or ran off the page (5,221 did), and none of 29,036 added one at a time ran off it (1,190 did).

Not tested here: the order a real file chooser gives its files (a test gives them in a list). Pictures
as large as a camera makes are not in a test either. They were measured once by hand on 23 December 2026: six of 4000
x 3000, 2.3 MB each, added in 2.2 s, and the project saved with them was 133.7 MB, since a saved project holds each
picture as a PNG of its full size.

**Deliberate breaks (23 December 2026):** 27 tried, one at a time, each against the tests that should fail. 26 were
caught by a failing assertion: the Create tool pressing See Song's again; every picture given one slot; an undo step
for each picture; only the last selected; the order reversed; a file left out without a word; either chooser taking
one file; several replacing a selected tile's picture; a column in place of rows; the next slot found from the picture
and not its slot, in one lot and between two; a sheet's tiles read as slots; a picture stretched to its slot; pictures
on another page not said in sight; nothing said while they are read; the page they went to not shown; nothing said to
a reader; what has no room dropped; a new page not called new; the tool's words without the new sentence; and the
length of a row cut to the longest there, cut to what fits, or worked out without the right margin. The first run of
21 let one through, and it was the test's fault: on the sheet used, "as long as the sheet's rows" and "as many as fit
across" both give four, so nothing told them apart. The rule was made one that can be told apart (`rowAcross`, with
its own unit tests), and a test was added of two side by side.

## The board PDF's paper (KD101, KD102)

A board PDF is read as a printer reads it. `support/pdf.ts` (`readPapers`) gives each page's paper (its MediaBox and
/Rotate, read with pdf.js) and every picture painted on it: its pixels, and the box the transform in force puts it in.
Two checks say what a page must be. `expectA4Sheet`: a page of A4 (595.28 x 841.89 pt, as pdfinfo shows it), not
turned, holding one picture of exactly the pixels the app drew, the right way up, as large as the paper allows at its
own shape and in the middle. `expectOwnSheet`: a page of the size it came as, not turned, holding one picture of its
pixels that covers the paper. A test that only finds a PDF in the download, or counts its pages, cannot tell a page of
A4 from one 16/9 of its size, which is how KD101 was missed.

- A board made in the app is printed on A4 (KD101): a Rhythm board of two pages and a Pitch board of two
  (`rhythm-make.spec.ts`, `pitch-make.spec.ts`), a score of one page and both pages of a score of two
  (`notation-make.spec.ts`; the sheet is drawn at 1588 x 2246), and a board begun with Create Symbol Board
  (`characterisation/c11-exports-ui.spec.ts`).
- An uploaded board keeps its own paper (KD102, `board-pdf.spec.ts`). The board tools show on a Create page, so the
  test goes there as a teacher would: the board is uploaded in See Song and saved as a project, the project is opened
  on a Create page, and the board is dropped back. A 16:9 slide uploaded as a PDF (`slide-16x9`) is a wide page of
  960 x 540 pt with the whole slide on it, and so is a page added to it; a picture (`image-3page`'s first page,
  1000 x 1414 pixels) is a page of 750 x 1060.5 pt, 96 pixels to the inch.
- `test/unit/paper.test.ts` covers `printedPage` (`src/runtime/paper.ts`), which gives a page its paper from where it
  came from, never from its size in pixels: A4 turned the page's way up, with the picture fitted whole and in the
  middle, for a page the app made; a PDF page's pixels at 2 to the point (within half a point of its own paper, as it
  is read in whole pixels); a picture's at 96 to the inch.

## Sharper pictures in videos (slice B2)

While a video is made, each tile is drawn from a picture made at the size the video shows it (index.tsx, "Sharp tile
pictures"; `src/images/steps.ts`): a PDF board's tile drawn again from the PDF (`PdfReader.renderArea`), a tile's own
picture made smaller from its original with the browser's image resize, Follow the sheet's page drawn again at the
frame's width. The export first draws its frames with nothing painted to learn each tile's largest size, then holds those
pictures (128 MB at most) until it ends, when they go and the board's PDF is closed. The hooks that draw a frame at an
export size (`frameAtSize`, `exportFrameAt`, `benchDraw`, `benchFastExport`) do the same for their frames, so a frame
they draw is what the export draws, and they too leave nothing behind. `logTileDraws` notes each
tile and page drawn (what from, where, at what size, and the size of the picture drawn from); `getSharpPictures` gives
the cache's counts, what is held, how many pictures the last plan made smaller to keep within the budget, and how many
board PDFs are open.

- `test/e2e/pictures-sharp.spec.ts` (`@pictures-sharp`): B2.2, the tile being sung in `basic` at 1920×1080 (conveyor,
  mid-way through tile 3) against the same frame before this slice (`test/fixtures/reference/`, `main`'s golden then):
  the variance of the Laplacian inside the tile at least 1.5 times, and the same picture where it was (8 × 8 averages
  within 3 levels); B2.3, every tile and page of `basic` and `long` in all six modes, and of `round` and `canon`, at
  1920×1080, drawn from its PDF from a picture at least 95% of the size it is drawn, with nothing made smaller to keep
  within the budget; a real 1080p export of `micro` (the frame-by-frame path) draws every frame's tiles that way, and
  holds nothing once the video is made, with the board's PDF closed again, as after a frame drawn by a hook; a board of
  pictures, and a tile's own picture no larger than its tile, are drawn from their own pictures, as before.
- `test/e2e/pictures-sharp-own.spec.ts` (`@pictures-sharp`): B2.8 and B2.9. Six pictures made in the page (wide, tall,
  fine lines a 720p frame can show, transparent, a JPEG turned by its EXIF orientation, a 6000 × 4000 photo) on six tiles,
  in Spotlight at 1280×720 and 1920×1080, compared with the file scaled by the browser's image decoder at high quality
  where the picture is opaque: the mean difference (at most 3.5) and SSIM (at least 0.97) at half size, and the sharpness
  (the drawn picture's Laplacian variance over the reference's, 0.8 to 1.25). Both are taken on whole pixels, the best of
  the nine places a pixel apart and of the whole sizes either side of the size drawn (the app puts its picture on whole
  pixels twice). The contact sheet (drawn, then the reference) is kept as `contact-sheet.png` with the test's results.
  The app makes these pictures with the same resize as the reference, from the decoded picture, so all twelve agree to
  the pixel; made smaller twice, or by canvas drawing, they did not (sharpness from 0.74 to 1.48). Then each tile still
  holds the very file it was given (SHA-256 of the bytes behind its picture) and nothing is held.
- `test/e2e/pdf-reader.spec.ts` ("PDF tile parts", `@harness`): every tile of every board and page-area fixture, drawn
  on its own at the app's scale and at 2.5 times it, is that part of the whole page drawn at that scale: the same pixels,
  but for a line of text pdf.js may put a pixel higher where it sits between two pixels. Without the build's pdf.js fix
  (`vite.config.ts`, `pdfjsEvenOddFix`), four boards fail: a plus sign drawn after a hidden even-odd shape gets a hole.
- `test/e2e/harness.spec.ts`: a mask's margin grows with the frame (14 px on the preview, 42 at 1080p, on a large tile).
- `test/unit/picture-steps.test.ts` and `test/unit/pdf-reader.test.ts` ("drawing one part of a page").

## Provenance

Every picture, sound, video and font under `src/`, `docs/`, `public/` and `seesong/`, or
at the repository's root, has a record in `src/art/PROVENANCE.json` (not test fixtures
and goldens, nor the examples): its creator, the day it was added, how it was made, its
licence, whether it is someone else's work, what it was derived from, and its
SHA-256. `npm run lint` runs `scripts/lib/provenance.mjs` and fails a covered file
with no record, a record with no file, a file changed since it was recorded
(change the record in the same commit), a malformed or misspelt record, and
someone else's work with no source, no attribution or "owner to state" as its
licence. "owner to state" is the licence of the owner's own artwork, and of
artwork made for them, until they say which licence it is under; lint prints how
many records wait for that, as a note. Unit tests: `test/unit/provenance.test.ts`.

The rights in a file are recorded apart from how it was made. Each record says who holds
the copyright and what lets the file be published here, and each of the two is
`unverified` until the person who can state it has. Lint fails a record with either
missing, a permission claimed while the licence is still "owner to state", a licence
whose permission is still unverified, and someone else's work whose holder is not named.
The code's licence covers no picture, sound or font unless its record says so: a unit
test reads the repository's own record and fails if one claims MIT, since the owner has
not said that it covers them. It is to be changed with their words, when they have.

The folders the record does not list file by file each have one entry under `sets`: the
golden frames, the fixtures, the test fonts and the two examples. A set says what its files
are, who made them, what is known of the rights in them, and which recorded pictures
they show (a golden frame of the lanes is a copy of the cards it shows). Lint fails a set
for a folder with no files, and one for a folder with a file that needs a record of its
own, so a set is not a way round a record. The sets leave nothing out: lint fails a
picture, sound or font anywhere in the repository that has no record of its own and is in
no folder a set names, once for each such folder. That rule came on 23 December 2026, when
a second example arrived from work done beside this record and nothing noticed that its
folder was not listed. `audit` is the last reading of the whole
record: its day, what was checked and what was not, and lint fails one that names
nothing it left out.

A PNG or JPEG that ships carries only its picture: no EXIF, XMP, content credentials,
comment, colour profile or thumbnail, nothing between the scans of a progressive picture and
nothing after its end (`scripts/lib/media-metadata.mjs`, run by `npm run lint` over every
picture under `src/`, `docs/`, `public/` and `seesong/` and at the root;
`test/unit/media-metadata.test.ts`, 39 tests). The owner's supplied originals are kept
exactly as supplied so their credentials still verify (`docs/brand/start-menu-pictures/`
and `docs/brand/rhythm-cards/`), and are not exempt: they may carry only what the supplied
files carry (a JFIF header, EXIF limited to a short list of harmless tags and a plain
thumbnail, and the credentials), and a location, camera or owner, date, comment, XMP,
e-mail address or picture hidden in the credentials fails; a tag nobody has listed fails
too, so a new kind is a decision for a person. The copies made from them carry none of it,
so each copy's record says what its source's credentials say. The tests build pictures of
each kind (a progressive JPEG with a comment between its scans, an EXIF block with each
kind of tag, a thumbnail with metadata of its own, bytes after the end), read every picture
in the repository, check that the eight originals do carry credentials (so the check cannot
go blind), and check that something added to a real original is noticed. Ten deliberate
breaks of the check were each caught.

## Exports

`test/e2e/export.spec.ts` makes each video through its own button and reads the
file back: `support/webm.ts` parses a WebM and `support/mp4.ts` an MP4, and
`support/exports.ts` decodes it in the page (WebCodecs `VideoDecoder` for frames,
an `OfflineAudioContext` at 48 kHz for audio). Each test expects the format this
browser makes (`expectedKind`, `expectedRecordingKind`), from what its encoders
take: an MP4 (H.264, AAC) where both encode, a WebM (VP9, Opus) otherwise. After
each save it checks the note naming that format, inside the window
(`expectSavedNote`), on a phone too. The MP4 reader
reads boxes, sample tables, edit lists, and the fragments Chrome's recorder writes.
It was checked against FFmpeg's reading of the same files (packets, key frames,
sizes). Which muxer wrote a WebM, the frame-by-frame encoder's (Mediabunny) or the
recorder (Chrome), is read through its elements too (`webmMuxingApp`): a search of
its bytes for the element's ID also found it in the file's date, one file in 1024,
and failed a full run. `test/unit/webm-reader.test.ts` checks the reading on files
the app's muxer made at such a millisecond.

`support/export-faults.ts` makes the faults an export can meet happen on purpose
(criterion B3.5). It wraps the browser's own APIs where each happens in a real
browser (the frame-by-frame encoder, the recorder, `decodeAudioData`, the handover
of the finished file, reading a recorded video back), so the app meets each fault
where it would meet it and no app code changes for the test. An encoder that stops
making anything (KD95) holds the frames given it from the one the test names, and
its flush ends only when it is closed; a held read-back (KD96) waits until the test
lets it be read, or fail, so Cancel can be pressed while the practice videos are
packed. A fault does nothing
until a test arms it and goes off once, so the export after it is a fair retry; no
encoder or recorder taking the video holds until it is disarmed, since an export
asks them more than once. `hidePage` hides the page as a tab put behind another
does: `document.hidden` says so, `visibilitychange` fires, and no animation frame
runs until it is shown again.

`test/e2e/export-recovery.spec.ts` makes each fault happen during an export it can
stop, on `micro` (criterion B3.5): no encoder or recorder taking the Full video;
its song not decoded; the browser not taking the Full video, or the practice
videos' ZIP file; the recording stopping partway, for a Full video and for the
progressive one; the practice videos not read back to be packed; the frame-by-frame
encoder failing at its 10th frame; the encoder stopping, making nothing more, as it
makes the video (Cancel ends it at once; left alone, after ten seconds the video is
recorded as it plays instead; time See Song is not running, or is hidden, is not
counted, which `test/unit/encoder-watch.test.ts` checks) and as See Song measures it (Cancel ends it at once,
and the next export measures it again: KD95); See Song hidden while a video
records; Cancel half way; and Cancel while the practice videos are packed, the
packing then ending or failing (KD96). After each it checks:

- no file, or only a whole video where another way still made it (when the
  frame-by-frame encoder fails, the video is recorded as it plays instead, and
  nothing is said);
- See Song's own message (`readExportMessage`, `support/exports.ts`): its title,
  and that no video was saved; none after Cancel, or where the video was made;
- once the message is closed, the focus on the button the export was asked from;
- no export running, nothing left inert, no picture held for it, and no canvas
  capture or sound left open (`recordingProbe`);
- the project unchanged: saved before and after, the two have no differences;
- the same export, asked for again, a whole video: as long as it should be
  (±200 ms), the song heard in it, and a picture at each end.

`test/e2e/export-states.spec.ts` checks the export buttons and what is said
around an export (criteria B3.6 and B3.9). Through a video recorded as it plays,
a video made frame by frame, a failure and two Cancels, every export and save
button is enabled except while an export runs, when each is inert behind the
render screen; a click on each then starts nothing, and only one file comes out.
A stage video with no stage ticked stays disabled throughout. Afterwards the
focus is back on the button the export was asked from. An export's render screen
is a dialog named by what it is making, with a progress bar of the same name and
a status region. Its accessibility tree is checked as a snapshot, and so is See
Song's message when an export fails. `support/live-regions.ts` keeps a log of
what each live region (`role` status or alert, or `aria-live`) says, and whether
a screen reader would hear it: a region that is on the page, shown, and not inert
or hidden from it, since one put on the page or shown with its words already in
it is often not read out. The tests check the log: each stage of a practice-video
export is said as it starts, then the save note once the page is let go;
Cancel says "Cancelling…" and nothing else, and the next export's screen holds
nothing the last one said; a second video's note, in the same words as the
first's, is said again.

- **Fast path (WebCodecs), every reference project, Full and Backing at
  1280×720:**
  - a picture track of 1280×720 and a sound track in the expected format. A
    Backing video with no backing file has no sound track: a silent video of the
    Full length, which is an MP4 here;
  - `ceil(length × 30)` frames ±1, where length is the longest of the song, the
    last tile's end + 1.5 s, and the last of a canon's voices to stop + 1.5 s
    (the leader with its ending loop included);
  - first and last frames not blank, and the frame mid-way through tile 3 at
    least 30 dB PSNR against what `exportFrameAt` draws there (the video is
    lossy, so never identity);
  - picture and sound in step (criterion 0.7). The muxer starts both tracks at
    0 whatever times it is given, so the blocks' times can't show this. The
    frames one either side of the change to tile 4 must each be nearer, by
    more than 3 dB, to what `exportFrameAt` draws there (tile 3, then tile 4)
    than to the other; and the audio must sit on its source file to within
    5 ms, at a clear peak in the correlation of their 1 ms loudness (above
    0.8, and at least 0.15 above any lag 2 ms or more away). Measured here on
    every track: +1 ms, 0.88–0.90 at the peak, at most 0.63 elsewhere. The
    audio is as long as the video ±1 frame;
  - the decoded audio against `test/expected/pcm.json` (below).

  `long` runs only in the `@slow` CI job.
- **Real-time path (MediaRecorder), `micro`'s Full video:** the video's length
  ±200 ms, and the audio start within two frames. It is timed by the live audio
  clock, so its frames are never compared.
- **Progressive video (always real time), `micro`:**
  `(stages + 1) × (2.5 s + song)` ±200 ms, with the song's length worked out
  from the fixtures, and the audio start within two frames.
- **Stage videos (fast path), `micro`:** one stage as one file, with the stage's
  masking checked against `exportFrameAt` and its audio against micro's Full
  entry in `pcm.json`; every stage as a zip, with the file names inside it.
- **MP4 with AAC sound (fast path), `micro`'s Full video**, the file Chrome and
  Edge make on Windows and macOS, and the one Safari makes. This Chromium has no
  AAC encoder, so `support/aac.ts` installs one in the page that encodes with
  FFmpeg. Like a system encoder, it begins with 1024 samples of its own and doesn't
  declare them. The test runs twice: with the stand-in as Chrome's encoder, and as
  WebKit's. As WebKit's it gets wrong what WebKit's gets wrong: it stamps each
  packet with the start of the block of sound it was finished in (as WebKit's
  encoder did on CI, 19 December 2026), keeps back the end of what it is given,
  giving a packet only once it is finished (WebKit's gave 367 for 375,874 samples,
  and its sound ended 38 ms before its pictures), silences the first 1024 samples
  it is given (WebKit bug 328491) and describes its packets as an esds box's
  contents (bug 302253); and the page says it is WebKit. Each run checks:
  - the H.264 asked for (`recordVideoCodecs` records each codec the export asks a
    `VideoEncoder` about): High first, or for WebKit Constrained Baseline alone,
    which the file's pictures must then be;
  - the index before the media (a fast start), with every sample listed in it;
  - the frames and pictures, as on the fast path above;
  - the sound: described as AAC-LC at 44.1 kHz in one channel, each packet 1024
    samples after the last (`soundPacketSteps`, `support/mp4.ts`), an edit list
    that skips exactly the samples before the song (the encoder's 1024, and for
    WebKit the app's frame of silence before them: 2048), the sound on its source
    to within 5 ms, and its loudness within the envelope tolerance of the WebM's in
    `pcm.json`;
  - the sound's end (`soundEndSec`, `support/mp4.ts`, through the edit list): at
    the video's end or after it, by less than a packet (1024 samples). Both runs
    end 958 samples after it.

  Eleven deliberate breaks were each caught: the packets timed by the encoder's
  stamps (in both runs), no frame of silence for WebKit, High asked of WebKit, the
  encoder's lead not taken off, the encoder's own description written to the file,
  the WebM's sound put 10 ms late (by the smoke test, below), no silence given
  after the song, too little of it (a packet's), every packet the encoder gave
  kept, and the packets counted down rather than up.

Recorded as they are on the real-time path, not treated as defects:

- MediaRecorder starts its audio track after the first video frame: here 13–14 ms
  for `micro`'s single video and 28–45 ms for its progressive video, over five
  runs each. So on the real-time path the audio start is checked to two frames
  (67 ms), not one. Criterion 0.7's one-frame limit is checked on the fast path,
  as above.
- The audio track ends when the song's audio ends; the video runs on to the last
  tile's end + 1.5 s.

**Recorded audio.** `test/expected/pcm.json` holds, for each project's Full and
Backing export, the decoded audio's sample rate, channels, length, SHA-256 and a
loudness envelope (RMS per 100 ms window); `null` means no audio track. By
default a run compares the channels, length (±1 ms) and envelope (±0.01 in every
window) of the audio decoded at 48 kHz; the recorded rate is the decoder's, so
it isn't compared. With `GOLDEN_EXACT=1` it also compares the SHA-256, as pixel
identity is: the hashes are deterministic on one machine (checked over repeated
runs), but Opus encoding and decoding may differ in the last bits between CPUs.
Record again only in a commit marked [audio]:

```
SEESONG_RECORD=1 npm run test:e2e -- export
```

**Decoding colour.** The fast path writes full-range BT.709 VP9 and says so in
both the container (`Colour`: matrix 1, transfer 13, primaries 1, range 2) and
the bitstream. Chromium's `VideoDecoder` ignores both unless `colorSpace` is
passed to `configure()`, and then treats the frames as limited range (about
28 dB against the drawn frame). The decoder is configured from the container's
`Colour` element, which gives about 46 dB. This is a property of the decoder,
not of the app's files.

## Save formats and migration

`test/e2e/migration.spec.ts` checks that every format the app has ever saved still
loads, and that saving loses nothing.

- **Historical files** (`test/fixtures/historical/`). Fifteen hand-built,
  synthetic files for the thirteen loader branches (`f06` and `f11` have two
  variants each), each mirroring the save code of the commits named in its
  expected file, plus four malformed files. Each loads in a fresh page, and
  the state read through the test hook must equal `expected/<name>.json`, on the
  keys that file lists; some also save again and compare the file written.

  | Fixture | Mirrors | Exercises |
  |---|---|---|
  | `f01-base` | 252ddca | "Widget Machine"; per-page `sequence` with a repeat and an empty page; a custom picture |
  | `f02-all-empty` | 252ddca | every page sequence empty, so every tile plays in page order |
  | `f03-global` | 3d001ab, fd75962, 1d47268 | `globalSequence`, round fields, `sheetMode: true` |
  | `f04-round-marks` | e65b008, 92b8d9e, 88050ce | "See Song"; `round {start, end}`; count-in fields |
  | `f05-canon-legacy` | 02798e7 | `roundCanon` and `roundEntries`, which load as a 3-voice round; old keys kept |
  | `f06-canon`, `f06-canon-upload-view` | 86fc836, 0ff2f14 | canon fields; a resumable and a non-resumable `currentView` |
  | `f07-stages-early` | fb7b857 | stages without `levelModes`; `removalLevel` |
  | `f08-grid-reduced` | 9bcca6e, 061e725, 3656b0f | `gridConfig` with one key; `canonStarts`, `canonEnds`; `exportRes` |
  | `f09-timings` | 870fc3c, 169bcaf | `timings`; a canon loop |
  | `f10-level-modes` | f5a336e, 5a63419 | `levelModes`, `wordBand`, `durationFill`, `activeCard`, `beatPulse` |
  | `f11-presentation`, `f11-presentation-unknown` | b9b42ed | `presentationMode`, and an unknown value that falls back |
  | `f12-phrases-inferred` | before 57a4e1e | no `canonPhrasesEnabled`; phrases on because `canonStarts` is set |
  | `f13-current` | 5ee6c68 | today's format, every field set, all settings but two away from their defaults; saved again and checked |
  | `m1-no-pages` … `m4-wrong-app` | – | malformed files (below) |

- **Malformed files.** `m4-wrong-app` is rejected with the existing message.
  `m1-no-pages` leaves the open project untouched, `m3-bad-steps` keeps each
  timing with its tile, loading `f01-base` after `f13-current` in one page gives
  the keys it lacks their defaults, `f01-base` keeps its unordered page 2, and
  `m2-bad-image` (a custom picture no browser can decode) opens with a
  placeholder where the picture was and one message that names the tile and
  says how to put its picture back: these were known defects (KD32 to KD35,
  KD53) and are normal tests now. The placeholder is a custom picture like any
  other, so a re-save writes it as a PNG the size of its tile and opening that
  save says nothing.
- **Round trips.** Each reference project is built, saved, loaded in a fresh page
  (with its board and audio uploaded first, as the app expects; the board is the one
  the file names, so every page's picture comes back) and saved again.
  The loaded state must equal the built one (the loader shows page 1), and the two
  files must be equal apart from `date` and `scaffold.selectedAssignmentLevel`,
  which the loader resets. The reference projects keep the default style,
  latency and grid settings, so `f13-current`, which sets them away from their
  defaults, is also saved again and checked against its own values.
- **The canonical round trip.** Every historical fixture that loads, and every
  committed file of every format, is opened in a fresh page and saved. The save
  must be the project the file says it is, compared as `canonical` does
  (`src/project/canonical.ts`: sorted keys, normalised numbers, and only the
  volatile fields `date`, `sourceFiles` and the asset names left out), and opening
  that save and saving again must change nothing. What the file says is the file
  itself when it is already in the current format (so the app's own writer cannot
  hide a difference), and otherwise `upgrade` in `src/project`, the loader's own
  reading run on its own; the committed 0.1.0 files are also held to what the old
  build wrote by `test/unit/project-model.test.ts`. A few values the app settles
  itself on opening differ, and each is listed with its reason under `roundTrip` in
  that fixture's expected state: the view the app lands on when the file names none
  (or the Upload view, which it does not resume), and the canon entries on the
  Result view (kept within the song). Nothing else is allowed to differ.
- **Ids** (`test/e2e/project-ids.spec.ts`). From format 0.2.0 every source tile
  and every step of the reading order has an id (`t<n>`, `o<n>`) that lasts as
  long as it does, so a stage mark or a recorded time never moves onto another
  one. On the reference project with two pages, repeated tiles, stages and a
  recording, the test repeats, removes, inserts and moves steps, undoes, redoes,
  finishes, saves and loads, and in the Define view deletes a tile, clears a page
  and detects it again, and after each edit checks every step's id, tile, mark
  and time (`getIds`, which the committed expected states do not list). Recorded
  as it is: moving a step carries its id, tile and mark with it, but each
  recorded time stays in its slot of the song.
- **What a project was made from** (`test/e2e/reopen.spec.ts`). From format 0.2.0
  each page names the board it was cut from (the SHA-256 of the board's bytes and
  the page number in it), the file lists every board and song with its size and
  the name it came with (`assets`), and names the two songs (`audio`). The ids are
  checked against SHA-256 worked out in the test with Node's own hash
  (`assetIdOfFile`). The tests build a PDF board, a board of images, check that
  the same bytes under another name are the same board and other bytes are not,
  that opening a project and saving it again keeps all of it (and the file names
  the older format lists, which used to be lost), that a different song held at
  the time does not change the song a project was timed against, and that undo
  and redo keep it. The app's own record is read with `getSources`, which the
  committed expected states do not list. The committed 0.2.0 files carry the
  hashes of the generated fixtures, which are byte-for-byte reproducible
  (`test/unit/fixtures.test.ts`); a change to the generator rewrites them.
- **Putting the pictures back** (`test/e2e/reopen.spec.ts`; the rules themselves
  are in `test/unit/board-match.test.ts`). A saved project keeps where its tiles
  are, not the artwork, so one reopened without its board shows grey pages. A
  board the project names by content (its SHA-256) is used at once, whatever it is
  called, whether it was chosen before the file was opened or is dropped on any
  stage afterwards. The tests check, with the frames of the video as pixel digests,
  that a project built from a two-page PDF, or from an image board's three
  pictures, and reopened with copies of its board under other names is the video it
  was built as; that a board dropped on the
  Define, Order, Sync and Result stages brings back what that stage shows (its
  canvas, its strip of cards, the video's frames) and is not an edit (no undo step),
  and that Undo afterwards does not bring the grey crops back (snapshots carry a
  board revision); that two of an image board's three pictures bring back two pages
  and say which page still needs which file, and the third completes it; that a
  board that is not the one named, one with its name but other contents, and a file
  that is no board are each refused with the reason and nothing changes; that a
  page the app had grown downward takes its picture at the top of a white page; and
  that a song that is not the recording a project was timed against is said, not
  refused, while the same recording under another name raises nothing. Together
  they cover every cell of the delivery plan's A.2: a two-page PDF board and a board
  of three pictures, each saved by 0.1.0 and by 0.2.0, with the board held when the
  project is opened or put on it afterwards (and, for 0.1.0, accepted when it is
  offered), give the video the project was built as. The video is read until it
  settles on the built one, because the pictures are drawn after the board is taken
  (a PDF page is rendered, an image decoded).
  A project saved before 0.2.0 names no board by content, so a file that only fits
  it (the same page count and page sizes, and the name as a hint) is offered with
  "Use this board for the pictures?" and used only on "Use it"; declining leaves
  the project exactly as opened, and accepting records the board by content. Before
  the answer a two-page project's video has grey cards and so differs from the one it
  was built as; once the board is used, it is that video again, frame for frame
  (the test waits for the pictures, which are drawn after the answer). KD36 (both
  original tests, and the one that compares the video) is covered here.
  `openSaved` answers that question for the older files the other suites open
  (default: "Not now"). `dropFiles` (`support/app.ts`) delivers a file drop as the
  browser does: dragenter, dragover, drop.
  A page the app had made taller than its board (tiles placed below its end) is
  still the board's page, in the old format too: the file is offered when its pages
  are the same width and no taller than the project's and at least half as tall, and
  the question names the pages that are taller. Putting pictures back is checked
  against what else can happen while it is under way (`support/hold.ts` holds a
  dropped file at one of its three reads, identifying it, measuring its pages and
  drawing them, so a test acts at a known moment): another project opened while
  the board is being matched must not take its pictures, a recording started
  while the pages are drawn must not be ended by the swap, an export started then
  must keep its pictures, a drop during an export is refused at once, and a board
  whose pages cannot be encoded (the browser's "data:," answer) is refused with a
  message, changes nothing, and is taken when dropped again.
- **Opening a project** (`test/e2e/open-project.spec.ts`, plus the page-size and
  big-picture cases in `test/unit/project-model.test.ts`). What a load replaces,
  what it refuses and which of two loads wins. Opening a project clears the tiles
  and the Sync step the last one had selected (KD57: a tile 9 that the new project
  does not have made the next press on the board throw). A page less than a pixel
  across takes the usual size for that side, with the repair noted in the load's
  issues, and a page the browser cannot draw (32767 by 32767; the limit is the
  browser's and is far lower on a phone) is refused with its reason at the build
  stage; both once hung the load with no message (KD58). A refusal leaves the open
  project as it was, checked as one: every state accessor, the ids, what is held,
  the undo history, the title and the song in both players. Two files chosen one
  after the other open in the order they were chosen, whichever is read first
  (`holdFileRead(…, 'text')` holds the first file's read): the late file is dropped
  with a line in the console, a later file that is refused does not stop the earlier
  one opening, and a project made with Create while a file is still being read is
  not replaced by it (KD59). A picture has no size limit of its own: a project whose
  picture is a 53-million-character PNG (stored, so its size follows from its
  dimensions) opens with that picture on its tile.
- **The report a project opens with** (`test/e2e/load-report.spec.ts`; its words
  are in `test/unit/load-report.test.ts`). Opening a project or a package ends with a
  report where an alert once said "loaded successfully": what came back (the cues
  first, then the pictures and the songs), what was repaired, each repair saying first
  what it changed ("Cue 2 is now untimed: ...", in the owner's words; a cue is a place
  in the reading order, counted from 1), what is missing with how to bring it back,
  and notes. Every browser test that opens a file reads it
  (`readReport`, `support/app.ts`) and compares it whole with words the test states
  itself (`reportOf`, and `SAID` in `migration/helpers.ts`); the first line of
  Restored, which counts the cues, is checked against the project that opened. The
  spec checks the dialog itself: it is named by its title, each part is a region named
  by its heading, the parts in order are its description (each heading and its list
  named one by one, since a description pointing at the regions would give only their
  headings), so a screen reader says them as it opens, OK has the focus and Tab stays on the dialog's own controls, a click
  beside it neither closes it nor reaches the page, and Escape closes it with the
  focus back on Load; its title, headings, lines and OK are 4.5:1 or better on its
  ground; and a long report in a 390 by 640 window scrolls in a box of its own, which
  the keyboard reaches and scrolls, with the title and OK in view. The question
  whether to use a board comes once the report is closed, with OK, Enter or Escape,
  and waits for its answer (the Escape that closed the report once answered it "Not
  now" as well). Then what it says of the songs held: a project opened without its
  songs and then one with a cue time that cannot be read each name their own (the
  owner's retest); the songs it says to add, added as it says, are back when the
  project is opened again; the project's own backing track alone is back; another
  project's songs, still held, are not counted as back, and it says the cues and a
  Backing Video may not line up; a package without its songs takes the project's own
  songs held; and a file in a package that the project does not use is left out, and
  said.
- **A file dropped on the page** (`test/e2e/file-drop.spec.ts`). A browser opens a
  file dropped where the page does not cancel both the drag-over and the drop,
  leaving the app for the file. The app bar, the Upload view away from its drop zone
  and the page itself now cancel both for any drag that carries files (KD60); a drag
  that carries none (a step dragged in the Order strip, selected text) is left alone.
  What a drop does where the page takes it is in `reopen.spec.ts`.
- **Undo and Redo with pictures** (`test/e2e/undo-pictures.spec.ts`). Putting a
  snapshot back waits for the browser to decode the tiles' pictures. Two Undos
  pressed together (both clicks in one task) leave the project they would leave
  pressed one after the other, which is the project from before the first edit, with
  one entry per tile and the same times (KD61); `settledRead` waits for two reads a
  moment apart to agree, so the check is of the finished project. With no order drawn,
  a picture of its own on a tile and every time recorded, an Undo that puts the
  project back from a snapshot keeps the picture on its tile, the order unordered and
  the times as recorded, and going back to Order and pressing Finish asks nothing and
  loses nothing (KD13: the song's list is current only if its entries hold the very
  pictures the tiles hold, and Undo had put each back as two).
- **A project that carries its own pictures** (`test/e2e/reopen.spec.ts`). The
  four-note warm-up (`examples/four-note-warmup/`) embeds its four cue cards, so
  it needs no board. It opens with a message that asks for no board and repairs
  nothing, all four tiles hold their own picture, the video draws four different
  cards that are not what the same project shows with its pictures taken out, and a
  save of it carries the pictures and shows the same cards when it is opened.
- **The package** (`test/e2e/package.spec.ts`, `test/unit/project-package.test.ts`;
  slice A+, `docs/project-format.md` section 7). Save all writes one `.seesong` file
  with the project and every file it was made from. The governing test (A+.1, tagged
  `@slow`): `multipage-repeats`, `image-board` and the four-note warm-up are made, their
  frames drawn at four moments and their Full and Backing videos exported; then they
  are saved with Save all and opened from the package alone in a fresh browser context,
  which must draw the same pixels at those moments and export videos with the same
  frame count and the same sound (the decoded PCM's SHA-256), and saved again must give
  the same package (section 7.11). The package's assets are byte for byte the fixture
  files (A+.2). Then: one changed byte refuses the package, naming the entry, and the
  open project is unchanged (A+.3); the `project.json` inside is canonically the Save
  project file, and Save project's note says what its file does not hold (A+.4); a
  package renamed `.json` opens, a project file renamed `.seesong` opens, and a ZIP
  that is not a package is refused (A+.6); entries a later build adds under
  `definitions/` and `teaching/` come back unchanged in the next Save all (A+.8); a
  project whose board is not open is not packaged with a gap (Save all offers Save
  project); and Save all's place, name and the picker's file types. The unit tests
  check the ZIP the app writes and reads itself against JSZip both ways, every refusal
  section 7.5 lists, each limit at its value and one byte over (A+.5), and the reserved
  entries kept as they came. `npm run compat-check` offers each older build a package
  (A+.7), and `npm run bench` times Save all and the opening (A+.5).
- **Committed formats** (`test/fixtures/formats/<version>/`). The first file each
  round trip saves is committed, with the state it loads as, and every committed
  file must keep loading as recorded, on the keys its recorded state lists. Today
  that is format 0.1.0 (what the Release 0 build saved), 0.2.0 (which adds ids,
  assets and sources) and 0.2.1 (which adds the music a board made from cards was
  made with), for every reference project; `board-mode` has a file of 0.2.1 only,
  as its Save was disabled until then (KD01). A new build's tap times may differ from
  the committed file's by up to 2 µs: each is within 1 µs of its target, because
  Chromium keeps media time in whole microseconds.

  Formats 0.2.2, 0.2.3 and 0.2.4 are written only by a project that holds what they add (a
  track correction; a Reduced vocal; a page read wider than its PDF shows it), so no
  reference project saves as any of them. Each has one file made for it and committed with
  the state it loads as: `0.2.2/basic-late`, `0.2.3/basic-late-reduced` and
  `0.2.4/whole-sheet` (the micro project made from `crop-hides-art` with the whole sheet
  chosen). They are opened and saved again like the rest
  ("canonical round trip" and "loads as recorded"), and are not rewritten by a round trip.

  Each round trip compares its save with the committed file of the same version.
  So the commit that first saves a new version writes that version's files, and
  each later commit that changes what a reference project saves rewrites them;
  files of older versions never change. A browser upgrade can change the PNG
  bytes of a custom picture, which the app encodes again on save, so that commit
  rewrites the current version's files too:

  ```
  SEESONG_WRITE_FORMATS=1 npm run test:e2e -- migration
  ```

  The files of 0.2.1 also hold `made-rhythm`, a board made from cards in Create
  (four fruit cards at 40 beats a minute on the wood block, a two-beat count-in,
  the beat off), the one kind of project that carries `resources`. It is the
  maker's own save with each card's picture replaced by a one-pixel picture, so
  the file is 6 KB, not 600: the pictures are not what it tests. Its expected state
  was read as the committed-formats test reads it. Opened in See Song, its message
  ends by saying where its audio can be made again, which that test expects.

Recorded as they are, not treated as defects:

- A fresh page's `canonEntries` are `[1, 1, 1]`: init() clamps the default
  `[2, 4, 6]` against an empty tile list. (A loaded file that lacks them now gets
  the documented default `[2, 4, 6]`; before the project loader it kept the open
  page's `[1, 1, 1]`.)
- 02798e7's 4-voice canon loads as a 3-voice round: 86fc836, which split the
  round and the canon 25 minutes later, gives older files the new fields'
  defaults, so the canon's own entry points are ignored.
- Obsolete `gridConfig` keys are kept and saved again.
- `sourceFiles` (the names the files had) is only a hint: the files are identified
  by content (`assets`), a project opened from a file keeps the names it lists, and
  the canonical comparison leaves them out.

## The start menu

`test/e2e/hub.spec.ts` (`@hub`) tests the site's root page at `/?menu`
(`docs/design/start-menu`): four cards in a row from 1000 px, two by two from 701 to
999 px, four rows below that. Besides the behaviour (links, keyboard, the whole card
as the target, each card's own picture, a hover, themes (a card's focus outline and an
area's page in every look), forced colours, reduced motion, text enlarged to 300% at
320 px with the page scrolling under a wheel to its last card and back to its heading,
the three areas' pages, the right view from the first paint with every script refused
(names in any case and with escapes), and no pictures downloaded for a visitor who is
being sent on to the app), it loads the reference
page, `docs/design/start-menu/index.html`, served from the repository at the same
origin together with its pictures, and the start menu at 1280 × 720, 768 × 1024 and
390 × 800. Every key box must match to within 0.5 px, every picture must have loaded,
and the pixels must agree to a mean error of 0.7 per colour channel or less and at
most 1.5% of pixels more than 16 levels out. The first run measured 0.28 and 0.55% on
a computer, 0.34 and 0.69% on a tablet and 0.35 and 0.72% on a phone; the See Song
picture is cut from the logo master by CSS in the reference and is its own file in the
page, and the text is drawn twice, so the pixels are not identical. Which picture is in
which card is a test of its own: the bytes each card loads must be the file it is meant
to show. To change the design, change the reference page (and its mock-up) first. The
order of the cards (Rhythm, Notation, Pitch, See Song, the owner's) is written out in the
test (`CARDS`), apart from the page, so a reorder fails until it is meant; the cases that
go over the three areas pick them by their link, not by a position, so where the app
stands in the order does not matter to them. Five of its cases are `@smoke`, so the
Firefox and WebKit job runs them.
`test/unit/hub-views.test.ts` tests which view an address asks for. The way back from an area's page is the app's picture
for the way out and "Menu", read out as "Back to the menu"; it is written into the page, and `app-pictures.test.ts` holds
it there to the shared drawing.
`build.spec.ts` holds the root page to under 30 KB of script and none of the app's
chunks.

**The three lanes' band** (23 December 2026) stands over the four cards, and `hub.spec.ts` has 45 tests where it had
33. The tests that went over the four cards go over the band as well (`LINKS`): nothing inside it a second control,
its picture decoration, its own picture loaded, a target of 44 px, the keyboard, a hover, every look, forced colours,
reduced motion, 320 px with enlarged text, and the first paint. New for the band:
- one link named "See a tune three ways at once Make a three-lane video", described by its sentence, first of five in
  the menu's reading order, with the four cards after it as they were;
- its picture is the frame the tests keep of the lanes (`__goldens__/golden.spec.ts/lanes/360-lanes-beat1.png`), byte
  for byte, so a change to how the lanes are drawn fails here until the picture is copied again;
- a visitor sent straight to an area fetches none of the menu's pictures;
- its five forms, each at a window size: a computer (the picture 264 px wide, the sentence and the button); a short
  computer window, 1280 x 600 (135 px, no sentence); a tablet with room, 820 x 1180 (the button under the words); a
  tablet without, 768 x 1024 (a row, 220 px); a phone, 390 x 800 (a row, 118 px, the heading in line with the cards'
  words);
- "the band gives up its own height": twenty window sizes with the picture's width at each, to a pixel, and the four
  cards' size unchanged at every one; and the least height at which the page fits with nothing scrolled, in each of
  the three layouts;
- pressed, and by Enter, it opens Notation's Create;
- "the band keeps its promise": from the band, the brief's tune is written and its video made, and the video is in
  the lanes and drawn in them. If a new video stops opening in the lanes, the band's words are untrue and this fails;
- Tab reaches the band and then the four cards, and a sixth Tab leaves the menu;
- its colours in each look: the words against the band 4.5 to 1 or more, the button's words against the button the
  same, the button against the band 3 to 1, the band's edge against the page 3 to 1; its edge and its ground a
  card's; no underline; its focus ring a card's.

The comparison with the reference page is at five sizes now (1280 x 600 and 820 x 1180 added), with the band's parts
among the boxes that must match to half a pixel. Measured on the first run: 0.27 and 0.52% at 1280 x 720, 0.34 and
0.71% at 768 x 1024, 0.32 and 0.72% at 390 x 800, 0.39 and 0.74% at 1280 x 600, 0.31 and 0.64% at 820 x 1180. The
limits are as they were (0.7 and 1.5%).

The band was broken on purpose in 33 ways, one at a time, and each was caught by a failing check, none by a failed
build or a wait run out: the wrong page, a name without the button's words, no description, a picture that is read
out, Tab passing it by, another picture, the picture's file changed, each of the sizes at which a form begins, a
form showing what it should have given up, a picture too large for a phone, no focus ring, a faint sentence, each
rule for forced colours and for more contrast, no hover, a fade under reduced motion, a band narrower than the cards,
a picture fetched by a visitor sent straight to an area, a reference page that says something else, a tune that no
longer opens in the lanes, a button too low, a real button inside the link, underlined words, a phone's page that no
longer fits, a heading squeezed beside the picture with enlarged text, and a button the colour of the band.

Not tested: the rule for the height a phone really shows (`dvh`), which Chromium on a computer cannot try; and
anything a person must judge, such as whether the picture can be read at 118 px.

## Rhythm: the board maker

The example Rhythm sets were removed on 2026-12-14 (CHANGELOG); Rhythm on the menu opens the board maker. Its music is tested without a browser:
`test/unit/audio.test.ts` (the shared WAV writer; each sound silent before its onset, within -1 to 1, dies away, has no jumps; every sound starts on the nearest sample), `rhythm.test.ts` (what is a valid rhythm, with the path and the reason; a sound lands within a sample of k/n of a beat; one event ends exactly where the next begins), `instruments.test.ts` (the five percussion voices: bounded, deterministic, each its own pitch or noise, none alike), `compile-board.test.ts` (the reading order of the tiles; each card one beat after a four-beat count-in, the time from the tempo; another tempo changes times only; another instrument changes the Full track and not the Backing track; the project opens through the loader with nothing repaired; the same bytes every run; and what is said for no cards, too many, a bad tempo or an unknown instrument), `project-resources.test.ts` (format 0.2.1: the music a board was made with, as a file may hold it under `resources`; what is left out, with the reason; and the music from the compiler to the file and back, the same project), `grid-slots.test.ts` (the grid and the next empty slot), `open-made.test.ts` (opening a made project through the page's door, and that it names no file input or page global), and `tune-sounds.test.ts` (a tune is played at its pitches on the bell, the xylophone and the organ, in C and in G; a percussion name or a name no instrument has is played on the bell; and no note of a melody is the woodblock, which is for the count-in).

`test/e2e/rhythm-make.spec.ts` (`@rhythm-make`) tests what only a page can: the Rhythm tile on the menu, then Create, opening the board maker straight into Define; the page laid out as the owner drew it (the page's name and the kinds of card in the bar, after the way across and clear of the logo, which keeps the bar's middle; no row over the tray and no heading row; the tray of five cards, the strip of pages under it with Make my video at its end, and the page running to the foot of the stage; the order seen is the order in the page; the bar under the stage and the page's own caption not shown; the page at least 380 px high at 1280 x 720, its first row of slots whole in it and the second begun, drawn to its frame's width); a click filling the next empty slot (a gap left by Delete first); a full page; Add page; undo and redo; the keyboard and the live announcement; the PDF and images ZIP covering every page; the tempo and instrument controls and no tapping (no Set Order step); Make my video timing the cards from the tempo, opening the result with the right timings and files; the Full and Backing videos exporting; and a phone width. `build.spec.ts` checks that none of the board maker is in the app's entry or either page.

The audio of a board made from cards is set on the Result view: `support/audio.ts` (`openAudio`, `setAudio`) drives the Audio button's panel as a person does and waits for the rebuild, and `rhythm-make.spec.ts` and `pitch-make.spec.ts` test the panel (its choices, the style kept, the beat off, the count-in, the pitched sounds; and, in `rhythm-make.spec.ts`, that a video or a save asked for straight after a change waits for the new audio, and that Cancel drops it). Both also save a board and open it in a new page, as on another day: it comes back with its tempo, sound, count-in, beat and key on the panel (a bells board in its own key whatever key the device last chose) and its songs made again, and saved again it is the same project; opened where other cards are made, it names the page it was made on and the kind of card, with a link there that asks first as any way out does, reads the same sentence out (the panel is shut on that page), and makes nothing. A round loop or a canon's entry marked on the video stays on its card when the audio is made again, and one that the board's order puts out of order is cleared and said (KD83). A project opened while the panel makes the video again is the one open, in each order the two can begin and be ready (KD98): `holdDecodes` in `support/audio.ts` holds each song the page decodes, so a project, or the video made again, waits part of the way through opening until the test lets it go; the panel then shows the project's audio, and the video made again neither opens over it nor keeps it from opening. The projects it chooses are packages, whose own tracks are decoded as they open; a project file brings none to hold. A board opened over another made on the same page holds none of that board's songs (KD100): from its project file, its own tracks are made again and played, and its Full and Backing videos are its own, at its length; saved before its video was made, from its file or its package, it holds no song and saved again names none; from a package that brings its tracks, it plays them and nothing is made again; opened from its file again on the page that holds its own tracks, it keeps them, restored, and nothing is made again; opened while the video on show is made again, it holds none of that video's tracks, and its own are made after it; and opened where other cards are made, over a board made there, it holds none of that board's songs, and none are made from the wrong cards. The sounds themselves are `test/unit/compile-pitch-board.test.ts` (each at its pitch, the organ held, the beat off).

What a board of cards says when a press changes nothing in sight (KD109) is tested in `rhythm-make.spec.ts` too. Whether words stand on the page in sight is asked of the page itself (`inSight`): an element a person can see, at least 40 by 12 px, not clipped and inside the window, which the status region a screen reader reads is not. The cases: "Put at least one card on the board first." in sight after Make my video on an empty board, under the strip of pages and close under it, within its width, hidden from a reader, letting a press through, its words readable at 4.5:1; still there after 1.2 s with nothing pressed; gone, and not left standing empty, at a key; shown again when asked again, and gone at a press that says nothing; gone when a card is set off with no press and no key, as a switch does it, and the card's own words not written out; "Every slot is full. Add a page to keep going." in sight on a full page, gone once a page is added; and at 390 x 800 and 768 x 1024, where the page is one long column, the notice at the top of the window, in view after the page is scrolled.

`test/e2e/pitch-make.spec.ts` (`@pitch-make`) tests the Pitch version at `/resource-creator-pitch/`: the Pitch tile, then Create, going there; the eight bell cards in order, with a length choice in place of an instrument; each card placed being held for the length chosen when it was placed, and the video's timings following from the tempo; and Back returning to the board with the lengths kept; the length shown as the note the stave writes for it, in the list before its words, changing with the list, in step with it after a reload, and a press on it a press on the list (`@smoke`); and the key chosen in the Audio panel (C at first), heard in the made song (do and sol measured by frequency in C and then in D, the timing the same), the next board starting in it, and a tune on the stave taking none, its key being the stave's (middle C heard as middle C). The pitch of each note, by frequency analysis, is `test/unit/compile-pitch-board.test.ts`, with every key offered for the bells and the hand signs and the written pitch of every stave and pitch card whatever key is given. The syllable cards (`/resource-creator-syllables/`) and the hand signs (`/resource-creator-handsigns/`) are screens of their own, reached by the switch in each maker's control row, and are tested in `rhythm-make.spec.ts` and `pitch-make.spec.ts`: a board never has both kinds of card, and the card lengths follow the card; the box for the hand signs' words, "do", swaps the pictures of the tray and the board (one undo step).

**What is said of do and of the key** (the owner, 29 December 2026: do is never a pitch; it is movable or fixed).
`test/unit/do-and-key.test.ts` (5 tests) reads every string in `index.tsx` and `src/`, and the four pages, for do said to be
a pitch or on one. The first test tries the search itself: on 52 ways of saying it, which it must find, and on thirteen
things that are right ("Key of C", "Do, in the key of G.", "Do is a note of the scale"), which it must not. Then the
sentences that are put together as the app runs, which no reading of its strings can hold: what See it on the stave says of
a board in each of the eight keys, with the list of its notes a reader has, in which no solfa name stands beside a pitch;
and what Ensemble says of bells made in C beside a tune in G, tried in G and put back. On the code before that day it names
twelve sentences and two labels. What a video writes of its key, and that it writes no pitch over a bell, is read as it is
drawn, in `notation-lanes.spec.ts` and, in every key the stave can write, in `lanes-draw.test.ts`. Of a piece in Ensemble
`lanes-parts.test.ts` reads it: no pitch on any other lane where one is the bells or the hand signs, wherever that lane is and
whether it waits, plays or has finished; the pitches there with no such lane; each part's own choice kept; and what is said
of it, of a lane that has lost its names and of no other. `ensemble.spec.ts` reads it on the page, for written note cards
beside bells: the pictures on the lanes' heads, what the part's settings say and offer, with stave cards and the stave
chosen there too, and the note cards again once the bells are gone. Five deliberate faults put the old
words, and the old pitches, back one at a time. Four were caught at first. The fifth, a label that ends in "on" over a list
of pitches, made the search stricter; so did two readers, who wrote 71 ways of saying it.

The Pentatonic box (the owner, 22 December 2026) is tested in two places. `test/unit/pentatonic-cards.test.ts` tests which cards the scale leaves out (`src/teach/resource-sets.ts`): the degree of the scale each card that is a note is (a bell's or a hand sign's own, a written note's in C major), none for a rhythm card or a name that is no card; fa and ti of the bells and the hand signs and F and B of the written notes, in the set's order; and what is left being do, re, mi, sol, la and the high do, two cards away and never an end of the row. `pitch-make.spec.ts` tests the tray:
- the box at the tray's end, unticked at first, a touch target 44 px high; ticked by Space, the focus staying on it; "Pentatonic: Fa and Ti are put away." said, and the tray named "Bell cards, pentatonic"; six cards to press and two gaps, every place where it was and as big (measured from the tray's own corner, since the view slides up a few pixels as the page opens), a gap hidden from a reader and not a control; the strip of pages under the tray where it was, and the page not scrolling; the choice kept for the hand signs (with or without their words) and the written notes (F and B); taken off, every card back where it was, "Whole scale: F and B are back.", and not kept; no box on Rhythm's two kinds;
- the board left alone: with do, fa and ti placed, the box ticked says the board keeps the 2 it already has, in sight as well as said (KD109), the three cards stay and nothing is added to Undo; with one left, "the one"; la placed after them; the video's music do, fa, la; nothing of the scale in the saved file; and the next board of bells opening on the kept choice;
- the tray, the strip under it, the page's name in the bar and the side tool for a picture of one's own shown only once the cards are in the tray, with the cards' pictures held back, and the layout of a board of cards not on before that: the box is in the tray from the start and is not a card.
- where the box stands: on a tablet held upright (820 x 1180), where the eight cards just fill a row, in the row over the tray, after the note's length and inside the row, a touch target 44 px high, the tray no taller than its one row of cards; ticked there by Space with the focus staying on it, and the tray filled again leaving it there; at 1280 x 720 back at the tray's end, after the last card and level with the cards, still ticked and still with the focus; at 820 again, in the row again; and no "ResizeObserver loop" told of by the browser on the way. (With the side tools in one column a tablet held sideways, 1024 px, has room for the box at the tray's end.) For the bells, the hand signs and the written note cards, at eleven widths from 390 to 1280 px: the box in sight, level with a card of the tray or else under the tray, and the tray ending under its cards.

`test/e2e/make-kinds.spec.ts` (`@make`) tests that switch on the five screens that have it: a navigation landmark named "Cards" naming every kind of its section in the same order on each of their screens (Fruit characters | Syllables; Bells | Hand signs | Written note cards); the kind on show marked (`aria-current`) and not a link; each other a link to its screen and back; each part at least 44 px tall with text readable at 4.5:1; and, on a phone, the switch spanning its row, like Make my video under it (at 600 px Rhythm's shares the row with the box for its cards' syllables, and the two fill it), with no name wrapping or cut off, from 1280 px down to 320. The written note cards are one of Pitch's kinds since the owner's answer of 22 December 2026 (they were Notation's pair of the stave cards, and had no way in once Notation's Create became the stave): their screen is "Pitch: Create", its way back is Pitch, and their cards are as they were. With cards on the board the link to another kind asks first (KD104). And on each of the five screens the rail beside the board offers no Fill and no Match, which are See Song's tools for an uploaded sheet and emptied a board of cards (KD106), while it keeps Delete, Clear, the printable board's downloads and a picture of one's own, each on the rail; its three page buttons are not on the rail there, and the strip under the tray has them (Prev pg, Next pg, Add page); See Song's own page keeps both tools.

`test/e2e/board-grid.spec.ts` (`@board-grid`; the first test also `@smoke`, so Firefox and WebKit run it) tests the grid
of a board of cards chosen on the page (`src/workspace/grid-chooser.ts`; `chooseBoardGrid` in `index.tsx`). 43 tests:
- *The board:* the places of the grid chosen before the first card, and what a full page says; the places drawn on the
  page, read off its picture; six cards and more through several grids, each in its place and in the order they had, with
  the pages they need and no more; one press of Undo and Redo for all of it, and a board of many pages put back in one go,
  with nothing in between to press on, and a Save pressed at once that has every card; a page that a grid began and one
  that a teacher began, whatever is taken off either; the grid it had giving the board back, with the place that had been
  left empty; a card put down since; another board that looks the same, opened from its file, not taken for the last one;
  a card held by the mouse while a grid is chosen by the keyboard; a grid chosen while two pictures of the teacher's own
  are being read (the last thing they wait for is held until the test lets it go); and the page looked at: following its
  cards, turned to between two grids, and gone back to by Undo and Redo.
- *The squares:* by the keyboard, by a mouse and by a finger the browser is told of (a tap; a slide, with the block of
  squares going with it while the finger is down; a flick off them and the tap after it; a tap beside them; two fingers,
  which make the page larger where the browser lets them, and a palm); a double press of either, and three quick taps,
  with the board scrolled so that its cards stand behind the squares or the squares stand over Grid itself, and what the
  page behind hears of any but the first, which is nothing; a tap half a second later, which it does hear; Enter held
  down; the squares put away as a video or another board comes, and one pressed while the video is being made; what a
  reader is given; the block in high contrast, read off a picture of the page; in twelve windows, with text of 100, 150
  and 200%, the squares whole in the window, and 44 px where eight fit; and a window that changes size while they are
  open.
- *What is kept with it:* saved and opened, there and on a device that never had it, with which of its pages run on; a
  grid, and such a list, in a file that cannot be read; the next board of its kind, after a choice, Undo, Redo and a file;
  the video's cards, order and times from any grid, a grid chosen once it is made, and made again; a canon's marks; the
  lanes of a board of bells, to the pixel; the Phrase line's rows of five to eight, whole; each card whole in Follow the
  sheet, by the yellow line round it, on six grids; a teacher's own pictures; the A4 sheets, and on each its own cards
  with white paper round them, before the video, after it, on the pages added then and from a file; a piece in Ensemble;
  no grid while a tile without a picture is on the board, and one again once it has gone; and none to choose on the stave,
  in See Song, on a tune from the stave opened elsewhere, on a page of another size, or on a sheet that was uploaded, be
  its file from this version or an older one, with its sheet's name or without, or with no tiles. The button's room in
  the strip goes with it, and a grid that was still waiting its turn when such a sheet was opened leaves the sheet's
  tiles on their pictures. The card it was waiting for, pressed for the last board too, does not come with it.
- *Where the browser has no memory left to draw a blank page:* it is made to give no picture of one, then nothing to draw
  it on. Add page has its page, white all over in the PDF; pictures of the teacher's own are put; and Undo from one page
  back to three has every card, in the file too. Where the page that is described to it fails as well, the next one asked
  for is tried again.

`test/unit/board-grid.test.ts` (46 tests) holds the rest without a page: the cells of every grid (inside the page, square,
apart, the first grid to the pixel as it was); what is and is not a grid; the cards laid again on 600 made-up boards from
a fixed seed, none lost, doubled or out of order, with the pages that run on known for some of them; which pages run on
where nothing is written; grids tried one after another, and the page that is looked at then; and the grid a file holds,
through the loader, the file and the video.

*Its deliberate faults, one at a time:* 104, in the rules (35), on the page (59) and in the strip (10). 81 failed a check at
once. Of the 23 that got through, two were lines that did nothing, which are out; each of the others led to a stricter
check or to simpler code, and where its line is still there it was tried again and is caught. 14 more, in what was written
after those (the wait for a teacher's own pictures, larger text, Video and Ensemble on one line), are all caught.

What two readings by others led to was then tried by somebody who had not written it: 163 faults, in the rules (52), on the
page (41), in the squares (40) and in the strip (30). A check caught 115 at once. 45 got past, each led to a stricter check
or a new one, was put in again and is caught: 26 of them on the page (where a card stands in Follow the sheet; what is and is
not a page that can have a grid; the grey page of a sheet that is not in the file; the blank paper kept for new pages).
The other three were two lines and a condition in the squares' rule for a double press that did nothing by themselves; what
was not needed is out. Two faults of the page came to light on the way, and are mended: a page that the browser cannot draw,
and Grid staying away after the last tile without a picture had been taken off. Nine more, in the lines that mend them:
eight are caught, and the ninth was a line that did nothing, which is out.

`test/e2e/card-pictures.spec.ts` (`@card-pictures`, 92 tests) tests what is on a card's picture, how a card is known
(`src/workspace/card-pictures.ts`), how a saved board and a saved video open, and what may be done to a board while its
cards are still being read (`src/workspace/make-board.ts`; the owner, 29 December 2026; `docs/cohesion.md`, "The fruit
cards"). How near is near enough was measured in Chromium, so five of them are `@smoke` too, and Firefox and WebKit run
those: the box, a fruit board, a board of bells and one of written note cards saved before their videos, and a teacher's
own pictures made from fruit cards.
- *What is on it:* the fruit's name on no picture and still what the card is called, beside the board and to a reader;
  the syllables at a card's foot, in their violet, read off each of the nine pictures, and nothing written on a card
  that is without them.
- *"ta di", the box:* the cards beside the board, the board's and the next one placed, in one step of Undo; Undo and
  Redo taking the box with them; the box kept on the device for each page of cards by itself; the same music with the
  syllables or without; nothing changed, and that said, where the pictures it asks for do not come, with cards on the
  board, with none, and where it is the picture of a card that is only beside it; and in the activities the teacher's
  switch for words doing it, where a level is chosen and where a card is, and on the three cards beside the switch
  itself, one of each kind it works on.
- *Boards that were saved before:* one with the fruit's names on its cards, before its video and after it, opening with
  the pictures it has, each known, a card added to it heard with the rest, and the box changing them for the new ones; a
  board of bells, of hand signs and of written note cards saved before its video, opened as it was saved and with every
  picture written again as another file, making its video with each length as it was given; the same where a length is
  written lower on the card, as Safari wrote it, and where a picture is drawn small as Firefox draws it, from four of
  its points for each; one opened with its tracks and given a card; one saved in another browser with its video, whose
  cards keep the pictures they came with, the one added having its note; and one made on another page, which is said.
- *An opened video is played as it was saved:* with a card given another picture in See Song, its last card gone, two
  steps changed about, or two cards moved and every step timed by hand, it is saved at once and has the sounds it had,
  at another tempo too, each cue where its beat is then. The pictures the page does not show are held back for good
  meanwhile. The next video of its board has what is on the board. The teacher's one picture on two of the cards, as for
  a guessing game, sounds as each did, and the box leaves it; in the next file opened it is silent. It is the card whose
  note its first step has: not one that comes by there again, or one with no time; that card still where a cue has been
  nudged, or each tapped again by hand; and where two cues have changed places, the card whose note is heard on it now.
  Where a cue is gone as well, that it cannot be told is said on the board before its next video. A card shown only in
  the count-in has no time with no count-in, and the frames of the video are of the card that sounds, note by note; with
  a count-in again it has its own time. A video saved while its order or its cues were on show in See Song has its audio
  as it opens, and one in which nothing is timed yet has none made. A video of another page's cards says where its audio
  is changed, with the way there, and goes on saying it. A board that still holds another page's music is read like any
  other. Where the teacher's own picture stands before the card it looks like, each sound stays on the tile it was on.
- *A video with a song of the teacher's own:* one timed to that song and come without it keeps its cues and its music, says
  why in the Audio panel, open and in sight, and its board makes a video of its own; one that came with it keeps the song
  at any change under Audio, with music to go by or none, and says why; and one that has only its name, its cues on the
  board's beat, has the board's own sounds, which is said, in sight and once.
- *A picture of the teacher's own is no card:* any picture; one made from a card, with a child's name on it, more
  written on it or a sharp put in; something written on a held card, beside its length too, and on a fruit card as it
  was before; and a card's very picture, drawn out again or the app's own file. Each stays as it is and makes no sound,
  in the video, at another tempo, with the box pressed, and saved and opened again. A card's picture at another size
  than a card's is no card either. Of a bell's very picture, which has no length on it, nothing is said as the board is
  opened. Undo, Redo and the box do not write a photo out again, which held the page still.
- *What on a board cannot sound is said:* cards of another page, counted, as the board opens, and before a video is made
  of it where that has not been told, the next press making it, and again each time the board is opened; a board made on
  another page, to Video and to Ensemble; a board with a photo and no more, to both, and to Video on a board whose card
  has been taken off since; what is told while the report on opening is over the page, read out again once that is
  shut; and, with the box pressed while the board is still being read, what the box did and what cannot sound, together.
- *What cannot be known is not guessed:* a card whose length is in letters that are not the app's (the font is refused,
  as some networks do), or is one no card here has ("5 beats"), keeps its place, makes no sound, and the page says so,
  in sight once the report on opening is shut. In the video made of that board it is silent, and in that video opened
  again. Where the board's music says a length, that is the length. Where one card's picture does not come, the others
  are known, and it is said if that card is on the board; opened again with the connection back, the board is whole. Do
  is not taken for high do then, whose picture is nearly the same. Of an opened video's board it is said too, though each
  of its cards would sound: a card moved in See Song would have the sound of another.
- *A video whose music cannot be used:* of bells, of hand signs and of written note cards, its audio made again from the
  cards in it, each its length; the report saying that its tempo and key went with it; and the panel then at the page's
  own first choices, not at those of the file before it. With a tempo chosen before its cards have been read, saving
  waits for the audio made at that tempo, and what cannot sound is said beside it; with Back pressed after that, no
  video opens over the board; and another file opened after it is saved at once. A tempo chosen for the video before,
  not made yet or waiting its turn, is not made for this one.
- *A board opened early, or on a slow line:* opened while the page has not got its cards yet, or not the script that
  lays them out, it stays and every card on it is known in the end; one with the fruit's names on it is read before the
  pictures the page does not show have come. Meanwhile a card is placed at once; Video says that it is being made,
  waits, and has every card; and Ensemble sends nothing and says that it is not ready. With the box pressed before its
  pictures have come, a card is placed and the grid chosen at once, Ensemble has every card, the board goes the box's
  way when they come, in one step of Undo, and a video asked for meanwhile has them so. Pressed twice, the last press
  counts, and a board that is that way already keeps the very pictures it has.
- *Which board it is done to:* the box, the box and a card, and Video, pressed on one board and still waiting for a
  picture, are not done to the file opened after it, a board or a video. What is told once a board has been read is of
  the board as it is by then, and nothing is told of one that is gone.
- *A line that goes quiet* (the page's seconds go twenty times as fast there, or are counted out by hand with
  `test/e2e/support/seconds.ts`): pictures that neither come nor fail are given up, and what waited for them goes on:
  the video is made and what could not be checked is said, or the box goes back and a card placed meanwhile stays as the
  others are. Pictures that come slowly are waited for. The quiet is counted from the last one asked for, and with none
  asked for nothing is counted. Once they have been given up, nothing more is asked for in the five seconds after, and
  then the line is tried again.
- *A browser that cannot draw a card for the video:* that is said, and the board is there as it was.

Thirty deliberate faults were put into this as it was first written, one at a time: 22 were caught at once, six led to a
check of their own, and two changed nothing the app does. How a saved board is opened was then written again, twice (29
December), and 95 faults were put into what stands now, 29 of them in what the unit file below tests. 62 were caught at
once. Of the other 33, three were in lines that did nothing, which are out, and three change nothing that a person could
see. The other 27 are caught too now: two by files that had not been asked (`ensemble-send.spec.ts`,
`rhythm-make.spec.ts`), the rest by the checks here and in the unit file, most of which are new or stricter for it.

What the last reading of this draft led to had 50 more, one at a time: 34 in how a saved video is opened and made again,
14 in Ensemble (whose names are left off and what is said of it, what a part is called, the room a list has) and two in
the three tempos of the activities. 45 were caught at once. The other five each have a check now: a card shown only in
the count-in beside one that was never timed; a direction given in See Song since the video was made; two cues that have
changed places; that names are left off, said only with a part's settings open; and the lists of those settings in larger
text on a phone.

`test/unit/compile-again.test.ts` (35 tests) tests what a saved video's audio is made again from, with no page
(`src/teach/compile-again.ts`):
- *changed under Audio,* a video of each kind of card, and of a tune on the stave, is the very one its board would make
  with the same tempo, sound, count-in, beat and key; it opens cleanly, the same each time it is made;
- *changed in See Song,* it is as it was saved: a step played again, later or not at all; a card moved, given another
  picture or taken off; a cue timed by hand, going with its beat, and one that was never timed, or never ended, left so;
  its title, look, marks, grid and timing correction as they are; its two tracks the new ones alone, and other music in
  its file in its place;
- *its style* is the one it had, and the lanes again only where it was on the conveyor for want of them;
- *changed and changed back,* its cues have the times they had, to the last figure, those too that a change between left no
  time for; a card shown only in a count-in that is gone has no time, and what the page would show at each moment is read
  from its cues: that card at none;
- *with a song of the teacher's own,* it is refused, and says so by the song's name: where the song came with it, whatever
  its cues are and whether it has music to go by or not; and where it came without the song and no cue is on one of the
  board's notes, for bells and for fruit with no music too. With a cue on one of them it is made again and says whose song
  it had; tapped by hand to the board's own tracks it is made again, with nothing to say;
- *with no music it can use,* or with nothing timed, it is made from its cards, in its own order: as its board made it,
  the same video as its board would make; a mark past a picture that is no card stays on its own card, and one on that
  picture is cleared, never put on a card, and said; with no card it is refused, saying what else can be done; and a
  tune on the stave cannot be.

`test/e2e/make-layout.spec.ts` (`@make`) tests a board of cards laid out as the owner drew it on 22 December 2026 (the makers' rules in `resource-creator/index.html`; `layOutControls` in `src/workspace/make-board.ts`; `showMakeLayout` in `index.tsx`). Fourteen cases of a screen at a window size (the bells, the hand signs and Rhythm's fruit, from 1366 x 768 to a 360 px phone) each check: where the five things stand that can move (the page's name, the kinds of card, the note's length, the Pentatonic box, the box for the words on the cards), which is in the bar, in the row over the tray, at the tray's end or at the strip's start; that several in one place keep one order; that See Song's heading row, its caption, its three page buttons and the bar under its stage are not shown; the order down the page; the name clear of the logo, which keeps the bar's middle, and the note's length clear of the tools, or under 1000 px the name in the middle of the bar's foot; the nine side tools, each 44 px or more with its word whole; each strip button 44 px tall, and the page's count between its two ways on one line; and, in a window that fits the page, nothing scrolling, the columns of side tools, and the page running to the foot of the stage at no less than a height measured for that size (380 px at 1280 x 720, where it was 269), drawn to its frame's width. Further tests: the ways between pages in the strip's middle with Make my video at its end, and the note's length at the strip's start where it stands there; where the side tools change their columns (one from a window 760 px tall, two from 561, See Song's three below that), with no card under 44 px, no word cut off and nothing to scroll in the rail, at a two-row bar too; a window resized ending as one opened at that size, the focus staying on the note's length through each of its moves; each thing placed again when the tray alone changes size (a frame later, so that no size is changed while the browser reports sizes), and when the window does though the tray does not; the first frame that shows the tray having each thing in its place; the strip turning the pages (its three page buttons and the count a group named "Pages"; the count; a way that leads nowhere marked `aria-disabled`, doing nothing and saying nothing; Add page by the keyboard; a page turned said, "Page 1 of 2."; Undo followed); Tab through the bar in the order seen; the video's page with neither the name nor the note's length in the bar, and both back with the board, on Pitch and on Rhythm; a window too short for it all (900 x 600), where the column scrolls to the page and Make my video answers, which it could not be reached to do there before (KD111); a phone, where the strip is three lines (the two ways between pages, their pictures alone, 44 px each, with their names kept; the grid and Add page; Make my video and Use in Ensemble side by side, half each, to 600 px wide), 156 px at most; larger text, in which nothing stands outside the strip and words give way before it takes a line more; the box for the syllables of Rhythm's cards, which takes no room from the page in any of eleven windows; the two boxes after the hand signs, each nearer its own word than the other's; and See Song's own page and the stave's keeping their layout. KD110, which See Song's side mended, is tested in this file as an ordinary test: the Delete tool keeps its picture and its word once a card is on the board.

`test/e2e/place.spec.ts` (`@make`) tests where each version of the app page is in the site, and the ways out of it that can be seen (`src/teach/place.ts`, unit-tested in `test/unit/place.test.ts` against the start menu's views and the Resources page's routes). For See Song and each of the six Create pages: the tab's title; a navigation landmark named "Where you are" whose first card is the way back (See Song: Menu, to the start menu; a Create page: its section's name, to that section's page) and whose second, on a Create page only, is Resources (that section's ready-made activities); a board of cards' name, in place of See Song's "Refine Grid": a heading in the bar ("Rhythm: Create"), with no heading row over the stage, and how a board is begun said of the tray to a reader; and Help opening the one guide of what the page makes (See Song's, a board of cards', the stave's). With nothing made each way out goes straight there; with cards on the board, or a project open in See Song, each asks first (Stay here focused; Stay here and Escape keep the work; the action leaves), by mouse, by the keyboard and, on a phone, by touch. After a question is answered by staying (Stay here, Escape, or a click beside the question), the focus is on what asked it (KD105), also in a browser that does not focus a link it is clicked on, for a link and for the logo (the test takes the focus off before the click, as Safari leaves it); and the next Tab from there goes to the work, a board's first card or the stave, whose keys then write again, with Shift+Tab and the page's own order from the work as they were (the same on See Song's Sync view, where it is Record, in `c08-sync.spec.ts`). That Tab is kept only for a control that has the focus back: one that could not take it (out of sight while the question closed) has the page's own order when it is focused later. A Create page asks in its own words (`CreateWords` in `src/teach/place.ts`): Clear of its cards, by how many, with Undo bringing them back; Start Over of a board, or on the stave of a tune; a picture of one's own, which a board of cards has as a side tool in the place of the heading's panel (named as the panel was, opening the file chooser, and telling what the panel said, in sight and to a reader); and the rail's Delete, which says "Delete selected card", takes the selected card off and is brought back by Undo. See Song's rail keeps "Delete selected tile". What the browser does with a link is left to it: a Ctrl+click reaches the browser unanswered and nothing is asked (the page's part is what is read: the headless browser this suite runs in does not reliably report a tab opened that way, so a real tab is opened in the walkthrough on the full browser), and a download, a place on this page (the top of it too), a link to another tab and a click another handler answered do not ask, each let through by its own rule; a plain link to another page does ask, named by its own words, and so does a link to this page's own address that names no place on it, which the browser would load afresh. At seventeen sizes from 1920 x 950 to 320 x 640, with the tall windows from 1000 to 1100 px wide where the one-row bar is tightest, on three versions: each card a target of 44 px or more, not under anything, its word shown whole, under its picture, centred, readable on the bar at 4.5 : 1 and inside the bar; clear of the logo, the steps and the tools, word and all; from 1000 px leading the bar's left side on the tools' line, with 8 px or more before the logo, the steps ending 8 px or more before it too, the logo in the middle of the bar and the tools after it; under 1000 px in the top corners of the logo's row, the logo between them. And the other way: each area's activities have Create beside the way back (named "Rhythm: Create", to the page the start menu's Create door opens), a target 44 px tall and readable at 4.5 : 1; the round trip Resources, Create, Resources, the area's page; an activity's levels and a level being played have no such link; and at ten sizes from 1920 x 950 to 320 x 640 it is on one line, inside the bar, clear of the way back, the title and the settings, beside the way back above 700 px and at the end of the title's row on a phone; and it takes no height, each row of the bar being as tall as the tallest of its other parts, so a screen that fitted without it fits with it. It carries the picture of where it leads (the owner, 23 December 2026: "the icons need to be the same"): the drawing on the start menu's Create door, the same as the browser writes both out, in the words' colour and not read out; a Create page's way across has Resources' own pictogram; at each of the ten sizes the picture is inside the link, before its word above 700 px (28 px) and over its word on a phone (20 px), and the settings' button has its picture above 700 px and none on a phone. A level's cards are as large as their page has room for: every levels page (fifteen) at eleven window sizes, the cards one size on a page and square, each inside its level, the size what the rule gives for that window (as large as the row of the level with the most cards holds on one line, up to 64 px and never less than they were, in a window 600 px tall or more; up to 38 px on a phone by the screen's height; as they were in a shorter window), a level whose cards were one line still one line, and every page that was all in view still so. The settings fit the windows they are used in: all of it in view with nothing to scroll at 1280 x 720, 1366 x 602, 1280 x 600, 1024 x 700, 701 x 800 and 768 x 1024, Done in the first row beside the dialog's name, the dialog 568 px tall on a computer; at 900 x 600 the two columns scroll under that row, and the tap check and the last key reached by the keyboard are wholly in view with nothing over them (Done was a foot over the last settings, and the dialog needed a window 695 px tall where it had needed 602). On a phone Done is a foot still: at 320 x 640 it is in view before anything is scrolled, and the tap check reached by Tab is clear of it. The drawer the focus is in stays open when the window is widened and narrowed, with the focus still on its key, and the focus leaves a drawer's name when the screen becomes wide. With more contrast a row, a card and the tap check keep their ground when pointed at; in forced colours a way's name and the words under it stand 6 px apart; an off switch's edge is 3 to 1 or more on its row; the speeds are named Tempo; a way and a key chosen are in the device's own record and there after a reload. No rule of the page's styles names `:has()` in a list with a selector that does not (a browser that does not know it drops the whole list). In the bar, above 700 px the way back and the settings are each one line, and the settings' picture is shown from 721 px. The way back carries its section's own picture (the owner, 23 December 2026): on a Resources page the section's name with its picture before it, 34 px (30 on a phone), loaded and not read out, the link still named "Back to Rhythm"; dragged by its picture with the mouse, it is dragged as a link with no file, on a Resources page and on a Create page (the picture by itself carries its file, which a Create page's board takes as a picture dropped on it); on a Create page the same file where a drawing of a way out was (See Song's own way back keeps that drawing); and the start menu's card for the section has that file and no other card has. At 320 px Rhythm's and Pitch's first row is one line, and Notation's is as tall as it was. `test/unit/section-pictures.test.ts` holds the three pictures the code names (`src/hub/section-pictures.ts`) to the start menu's cards: one for each section that has a page, each a file of its own, each on its own card alone. `test/unit/doors.test.ts` holds the start menu's page to the two drawings the code holds (`src/hub/doors.ts`): each on a door of every section and no door with another, each one SVG in the words' colour that is never read out and neither runs nor fetches anything, and the two told apart.

`test/e2e/export-smoke.spec.ts` (`@smoke`, slice S.1) exports the `micro` project in whichever browser runs it: Chromium
with everything else, Firefox and WebKit in the non-blocking job, which uploads its report with each browser's file.
It takes each way the app makes a video on purpose: the Full video encoded frame by frame and recorded as it plays,
each pinned with `forceExportPath`, and the progressive video, which always records. Left to choose, the app times the
machine, so a run took whichever way the runner's speed decided that day, and the recording way went untested until
CI's runners slowed and it failed in both browsers (KD63, KD65, KD66). Where a browser cannot record as it plays
(Firefox on CI keeps its sound suspended; Playwright's WebKit on Linux has no MediaRecorder), the pinned recording way
goes on frame by frame and its note says so. The progressive video cannot be made there, and outside Chromium the test
accepts that only as the app's own message with its reason in the console, and the render screen closed. The recording
probe (`recordingProbe`, `characterisation/c10-11-helpers.ts`) keeps every recorder, AudioContext and canvas capture,
so a failed export says where it stood: the progress, each recorder's state and events, each sound clock. It judges the file as the browser made it (WebM, or MP4 where
a browser records that): a video and a sound track, the length worked out from the fixture (within a frame when encoded
frame by frame, within 0.2 s when recorded as it plays; the progressive video's title cards and stages included), and
first and last pictures that are neither blank nor the same picture (a video that froze), as Chromium
decodes them, whichever browser made the file: Playwright's WebKit drew a flat picture from its own file (18 December),
and a browser that cannot play its own file back must not pass for a failed export. A file encoded frame by frame has
its sound placed by the app, so its pictures and sound must start at 0 and the sound must lie within 5 ms of its source,
as Chromium decodes it (`analyseVideo`, at the limits the export tests use). In an MP4, each sound packet must start
1024 samples after the last, the sound must last to the video's end and less than a packet beyond (`soundEndSec`), and
WebKit's pictures must be Constrained Baseline. WebKit's first MP4 passed this test when it checked only that a sound
track was there, though its packets' times were wrong (19 December; `docs/verification/export-devices.md`). Its files
from CI's first run of that fix fail the check of the sound's end: their sound stopped 1,666 samples short. The job installs Chromium's headless shell for this. What is and is not verified, Safari included (unverified: no device), is
`docs/verification/export-devices.md`.

`test/e2e/reduce-animation.spec.ts` (`@reduce-animation`) tests Reduce animation, one setting for this device shared by
Resources and See Song, with a choice of its own in each video (src/ui/reduce-animation.ts; plan criterion 1a.8):
- **stillness**, every frame a thirtieth of a second apart, drawn through the hook `frameFingerprints`, which returns a
  fingerprint of the pixels and the notes the frame drew (its tiles, count-in numbers and duration-fill steps): with it
  on, two frames in a row with the same notes must be the same picture, in all six modes of `basic` (beat pulse, fill,
  ring and a title on), in `round` and in `canon`; count-in numbers and fill steps change at most three times a second,
  and a count-in faster than that counts every other beat. With it off the same check finds the motion (a control);
- **one setting**: an old Resources "Calm motion" carried over by whichever page opens first, See Song's button and
  Resources' switch showing and changing the same choice, and the old record never read again;
- **the video's own choice** (Style → General): Reduced or Full whatever the device says, or as the device is set,
  saved only when chosen;
- **exports** decide it once, at their start: the device's setting changing mid-export leaves the video as it began,
  and the preview follows the settings again afterwards.
The Motion button's own defects (KD44 to KD46: the canvas and scripted scrolling, remembering, `aria-pressed`) are the
ordinary tests in `known-defects/project-undo-settings.spec.ts`.

`test/e2e/phrase-next.spec.ts` (`@phrase-next`) tests the Phrase line look-ahead on a Rhythm board: with another row after it, the band above the row holds the next row's first tile; on the last row, and on a one-row board, it is empty.

## Resources: the ready-made activities

`test/unit/exercises.test.ts` tests the rules without a browser:
- every card of every level has a picture in its look and a sound, and each level asks more than the one before;
- **no answer can be had without listening**: every perception level has at least three cards; after every first card,
  every card of the level is a possible answer, the same one included; the same card again (unison) comes in one or two
  rounds of each eight, never two running; over a level each card is the answer about as often as any other, never three
  times running; a dictation's first card never settles any later place, and a card repeats straight after itself, but
  in under a quarter of the steps;
- dictations have at least two different cards, at most one rest (never first), and tunes keep within their level's
  widest step;
- the score falls with time from 100 to 20 (or is a flat 100 a card), each dictation card scores in its place, and a
  round is right without help, right after hearing it again, or not yet;
- the teaching settings read back from anything kept, calm motion following the device until chosen;
- the keys Pitch is heard in: each round's do from the B♭ below middle C to the F above it, from the seed, never the same
  twice running; a fifth stays a fifth (do and sol 1.5 apart, measured) in every key;
- the addresses (`route.ts`) drop what they cannot use and write back the same; the sounds fall where they should;
- **the pentatonic scale** (do, re, mi, sol and la): its five degrees, no two a semitone apart, the two it leaves out
  each a semitone from one it keeps; Pitch's and Notation's levels on it, none with fa or ti (F or B on the stave), a
  whole-scale level that has neither being the same level and any other marked as the pentatonic scale's own, as many
  levels as the whole scale's and each as long and with as wide a step, the last being the scale with the high do;
  Rhythm having no scale; a pentatonic level named as one; and its address, read after the look and nowhere else, an
  address with no scale being the whole scale's. Every rule of a round above is checked on the pentatonic levels too.

`test/unit/stave.test.ts` tests the stave cards' drawing: each note half a space above the last, middle C on its ledger
line, the clef and note inside the panel, the band above the stave free for the board maker's length (its widest label
and the video's note), the lowest note clear of the pitch written under it, the notes named by their pitches (C to C,
the C above named "High C") in ink, a pitch card's plate told from a stave card's, and the Notation board maker's set
(named by pitch, never by solfa: which note on the stave is do depends on the key).

`test/unit/settings-pictures.test.ts` tests the teaching settings' small drawings and colours without a browser
(`src/exercises/settings-pictures.ts`): each drawing is one SVG that is never read out, cannot take the focus and
neither runs nor fetches anything; there is one for the dialog, one for each of its four groups, one for each speed and
one for each way do can be, and all but the two of do name no colour of their own; the speeds have one, two and three
chevrons; do is the do bell's red in both drawings of where do is, with no other bell's colour; both have a row of
eight steps; "Fixed" is drawn with its disc, its pin and its red step over any of the eight, and a key that is none
of them is drawn as the nearest; what is on or chosen is sol's teal, and made deep it carries the dialog's pale words
at 4.5 to 1 or more (which the teal itself would not); a colour mixed into another is the other at none, itself at
all, and half-way at a half; and the dialog is handed the bells' colours and those two as its own properties.

`test/e2e/resources.spec.ts` (`@resources`) tests the page:
- the menu's Notation page leading to it and back;
- an activity's picture (the owner, 23 December 2026, of the smallest of them: "ugly"). Wider than a phone, at four
  sizes from 1920 x 950 to 768 x 1024 in each section: what each picture holds by its activity's kind; the tile 16 to
  9 with everything inside it, in a row; the card and each place to find one the same square (within half a pixel),
  with a square's corners; the question mark sized by its place (45 to 70 per cent of its height: sized by the
  window's height, it made a place 71 x 89 beside a 71 px card on a tablet held upright); one size of card down the
  page, and beside two places a card at least 85 per cent of that (the places were 47 x 64 oblongs beside a 79 px
  card). On a phone, at four sizes from 320 x 640 to 412 x 915: every tile 112 x 80 in one column; the card 60 px,
  where it was 37 (Echo it back's place stands for it); what goes with it 28 px squares in one column beside it,
  4 px clear, two places one over the other, the column level with the card's middle and the two together in the
  tile's middle; Keep the beat's four beats and its pad in a row on the tile's middle line; every edge 2 px; and the
  list in view without scrolling. In the other looks: with more contrast a tile pointed at stays black and a beat
  still to sound is a white ring, the first filled and 7 to 1 or more from the tile; in forced colours each beat is
  a ring and the first is filled (they were grounds alone, which that look takes away);
- the levels in the look last used, a look changed in place, Back and Forward through the screens;
- the pentatonic scale: the Scale choice beside Cards, each choice a full touch target; the whole scale until it is
  chosen; chosen, the address saying so, the levels named and described as the model has them, each level's pictures
  the five bells and the high do and never fa or ti; a look changed on the same scale; a level of it named in its
  heading and the tab's title, offering the five notes; Stop going back to the pentatonic levels; a shared level named
  plainly; the scale kept for another activity and for Notation (C, D, E, G, A and high C to choose from); an address
  with no scale opening the whole scale, which is then the one kept; and Rhythm with no Scale choice;
- a pentatonic level played to its end: all eight rounds from the five notes; its best score kept under the level's
  own name and the whole scale's level 3 left as it was; All the levels and Back staying on the scale; the button to
  the next level naming it and opening it; a level the scales share showing its one best on both;
- an activity's start (the owner, 28 December 2026: it was not a clear enough place to start from), in all
  ten activities: on the page are the bar, what to do, one button and the number of rounds, and nothing of the round
  (its round and score, dots, cards, pad and choices are put away, nothing sounding or scored); what to do is the
  activity's own description, a sentence to a line, and the level's own; the one button is Start, described by those
  words; the way back is "Back", to the levels; the title has the focus and Start is the next stop; Enter on it puts
  the start away, shows "Stop" and round 1 of 4 or 8, and the round has begun (taps taken, the note shown, or the
  sound heard). Only a level opened is a start: the same round again, the next round, the same level again and the
  next level begin at once; a page loaded again and a level chosen again are starts; Back from a start leaves none
  behind. A double click on Start begins a tapping round once; a press on the pad in the same moment is one knock,
  and a round then left to end by itself says 8 missed and no extra tap (the hook's taps take the place of real
  ones, so only a round left alone shows it). At 320 x 480, 412 x 785, 740 x 360 and 1280 x 800: nothing wider than
  the window; the title, the words, Start and the rounds whole in it; the words 20 px or more, in the middle, in a
  column of 34 rem or the window's; Start 70 px tall or more, 200 wide or the window's, under the words, in the
  middle;
- **pictures before words** (28 December 2026): every button and way back, by its picture, its word and its whole name, in
  the order they stand: a tapping level from its levels to its end, a perception round heard and answered, and a
  dictation with a card put in. Each picture is told by being, line for line, the app's own drawing of that name. On a
  page of levels, each look's picture is the first card of the levels it opens, in the bells and then the hand signs;
  the two scales and each level of Keep the beat have their own drawings (`test/unit/level-pictures.test.ts`, 4 tests:
  a scale's steps in the bells' colours, rising, with a ring for each it leaves out; a level's help read from the
  level itself, a click or a light on each beat that has one; nothing in either to read out, run or fetch). At 320 px,
  there and at 390 px with text at twice its size, on the three areas' own pages, on the levels and the start of four
  activities, and in one of them through its rounds to the end: nothing wider than the window, no word past the edge of
  its button, each button 44 px tall or more. So it is on a tablet held upright in the browser's own larger text, where a
  title has a line of its own only if it needs one. In forced colours the title over a score is whole. A picture counts
  only where it can be seen (28 px or more, its outline 3 to 1 from its ground), and a whole name only where a pointer is
  told it too and a reader is told it once. In every level's help the speaker stands beside the clicks and the lamp
  beside the lights. Keep the beat's four levels are all in view at seven sizes of phone, each with its help beside its
  name; with a best score there as well, in the browser's text at four sizes and on five phones, the help is 64 px wide or
  more, and nothing lies over anything. The two rows of choices are one line from 701 px up. A level that gives a light
  gives it whatever the setting for cards says (`rhythm-activities.spec.ts`).
  Fifty deliberate faults were put into this and into what else was given its picture with it (the start menu's way back;
  Note length, Time and Bell colours on the Create pages). 41 failed a test at once. Two took out lines that did nothing,
  and those are out. Seven each led to a stricter check: which card shows a look; on a phone, the choosers' width, how
  their choices share it and where a word may go onto two lines (three); the size of the help there; the note that stands
  beside Note length before anything is chosen; and its name under the pointer. Nineteen more, in what a third reading led
  to (29 December), all failed the test meant for them. Twenty-five, in what a fourth led to, are counted with the
  practice views' below;
- a whole perception level: the first card appearing as it sounds, no card on the page before Start, right scoring
  by speed, a wrong answer shown and played again, a replay counted as prompted, and the score screen's rounds and counts;
- the speed bar showing what a card would score (in a dictation, by the time for each card); every card to choose with a
  name of its own (the high do too); a hidden button handing the focus to the cards; a double click on Start showing
  the note once, counted neither as a second hearing nor as an answer, wherever its second click lands (a click that
  says it is the second of two, sent to the right card in the same turn as Start); a card pressed once straight
  after it an answer at once;
- a card not answerable before it is heard (during a count-in), a card lighting as it sounds, Undo;
- a tune on the stave answered wrongly (Write the tune, and Hear and find): each right note with the pupil's drawn over
  it, see-through (in the picture: the right note solid, the pupil's grey, a stave line showing through it), each slot
  saying both notes; answered rightly, the notes alone;
- Pitch's staircase (bells and hand signs): each card at its step from do (measured as each slot's rise against one
  step: the slot's width × `--lift` ÷ the range), a slot still to find at the foot and back there after Undo; answered
  wrongly, the right cards at their steps and in full, and the pupil's see-through at theirs, shaded by how far off
  they are (a step off muted, two steps paler and fainter, more than two grey and fainter still, but seen), each slot
  saying how far and which way, kept through the replay; answered rightly, the cards alone;
- reading (the note shown with no pitch written, the clock starting then, answered with the pitch cards C to High C;
  a kept link to it in the bells opening it with the pitch cards; no Notation screen saying "letter") and writing a
  tune with stave cards (each with its pitch and black, even where an old record chose the bells' colours: do is
  scale point 1, not C);
- Pitch heard in a new key each round (the first note's pitch measured against the round's key), or in the one key the
  teacher keeps (C at first, then D, chosen in the settings and kept on the device), and Notation at its written
  pitches whatever key Pitch is in;
- where do is, in the settings (the owner, 23 and 29 December 2026): one choice of two, "Movable" and "Fixed", a pair of
  radio buttons named "Pitch: where do is", each a card with its drawing, and under them the key do is fixed in, eight
  buttons named "Fixed in the key of". No key is ever out of use: while do is movable each is enabled, not dimmed, and a
  press on its card's middle reaches it; a key pressed chooses "Fixed", and every round is then in that key; while do is
  movable no key is shown as chosen, and the key is kept for when "Fixed" is
  chosen again; the keyboard moves through the two ways and through the keys as through any radio buttons, with a
  ring on the card it is on and none on the one it left, reached by Tab and then by an arrow (WebKit says a ring is
  due on the first and not on the next: the page's own note of the keyboard rings it there, and is tried alone where
  the browser can be made to say no ring is due: neither note nor ring after a press of the pointer or a key that
  only shifts another, both after a key, the ring yellow with more contrast, neither after the next press; nor
  after Ctrl+Z, Alt with a letter or a key under Cmd, which a browser rings nothing for), the ring tried on a key
  and on a tempo's card as well as on the pair; the
  drawing of "Fixed" has do over the step of its key; and a device that kept do fixed
  in E flat opens the dialog saying so. (It was a switch with a list greyed under it until the switch was
  turned off.);
- the button that opens the settings carrying the picture that is on their dialog, before its words;
- the settings in the browser's own larger text, on a tablet: what they are for clear of Done, on a row of its own where
  the first has no room for it, and most of the dialog left for the settings; and the three tempos to choose from, at
  five sizes of text in nine windows: each word inside the edges of its own card, and the three side by side in
  ordinary text;
- the settings' groups and the keyboard: on a wide screen a group's name is no stop for Tab (26 Tabs go round the
  whole dialog without one), is not read as a button, and a press on it shuts nothing, each group still named by its
  legend or by the name its choices are labelled with (it was a stop that shut its group at Enter); on a phone it is
  a stop and a button, and follows the window as it is widened and narrowed; and there two drawers opened one
  straight after the other leave the one opened last open and only it, still so once the page has heard of both
  openings (eleven pairs: each by a press or with no press, in every pairing, seven as two presses come and four in
  one go; an earlier one's news used to shut a later one), the open one pressed shuts with none opening in its
  place, a drawer opened without a press shuts the others at once, and a change to a drawer that is no opening
  shuts nothing;
- the settings' look (the owner, 23 December 2026): four groups (What is seen, Tempo, What is heard, Pitch: where do
  is), each a card with one of the bells' colours on its top edge and behind its drawing, in two columns read in
  order, a group as tall as what is in it; every setting there by the name it had (eight switches, three speeds, two
  ways for do, eight keys), Reduce animation with What is seen; what is on or chosen in one colour wherever it is,
  sol's teal: every switch that is on, in every group, and every chosen card, which is that teal made deep with a
  bright edge and a tick on its corner, its words and its drawing as pale as any other card's (never dark on bright);
  a switch told by where its knob is; every piece of wording 4.5 to 1 or more against what it stands on (7 to 1 with
  more contrast); every row and card a target of 44 px or more; a press on a chosen card's middle still a press on its
  button; all of it in view with nothing to scroll at 1280 x 720 and 768 x 1024, and no words running out of their
  card; with more contrast, black and white with the ordinary look's colours (each 4.5 to 1 or more from black, the
  teal 7 or more): a group's own on its top edge and behind its drawing, the teal for what is on, a chosen card white
  on black with a teal edge and tick, and the dialog's foot black with the rest; in forced colours, the system's own tick box, a thicker edge on a chosen card
  and no drawn tick; with less motion (the computer's, or Reduce animation) a switch that does not slide; a switch
  ringed itself where the keyboard is;
- the settings on a phone: the groups are drawers, one open at a time; shut, they are tiles two to a row, and no tile
  stands beside a gap; each drawer open is all in view at 390 x 800 with nothing to scroll, no words out of their card
  and every target 44 px or more; a drawer is opened by the keyboard and its settings reached; made wide while open,
  all four are open, and made narrow again, the first only; the foot Done is in has the dialog's own ground, and
  Done is at its right-hand end;
- the settings and the keyboard (from a second reading of the later commits): opened, the focus is on the first
  setting, ringed (it was on the first group's name, hidden from a screen reader on a wide screen, or on the scrolling
  box of the columns); shut by Escape or by Done, the focus is back on the button that opened them (it was left on the
  page's title), and the page is drawn again in the turn that shuts them, read inside one turn of the page for Done
  and for what Escape sends, and when the page hears of it for a shutting by script; opened and shut three times
  inside one turn of the page, before the browser has said that the first shut, the page is drawn each time, not
  again when that news comes, and not under settings that are open again when it comes (the page kept a mark until
  the news; Chromium sends it with its next picture of the page, and a check on a machine that drew late failed on
  `main` on 28 December; this test waits for the news itself, and fails every time on that code); where the columns
  scroll they open at their top; every stop of Tab, forwards and back, at 900 x 600 and 1280 x 560, is in view whole with room for
  its ring and nothing over it, and the scrolling box is no stop; in a wide window 336 to 360 px tall the columns
  scroll and the dialog cannot; on a phone the first drawer's name has the focus and the page's 4 px ring (yellow with
  more contrast); at 320 x 480 and 320 x 256 no stop in the open drawer is under the foot, its words too; a switch
  partly under the foot, pressed on what shows of it (button down, then up, at four places), is turned and nothing
  moves, where a row brought into view at the press lost the press; widened from a drawer's name the focus goes to
  the chosen one of a few; narrowed with the tap-timing check open, the drawer left open is that button's and the
  focus comes back to it; Enter held down is one press (nine key-downs of one held key, from Done, from a setting
  and from the settings' button: the settings are shut or opened once and left so, where a held Enter opened and
  shut them in turn); shut, the page is not drawn a second time when it hears of it; on a phone the 7 px of a ring
  are clear of Done's foot and of the dialog's top edge, with the keyboard taken both ways round at 320 x 480,
  320 x 256 and 667 x 375, and with each drawer's name brought to the top and to the foot by the browser;
- the settings fitted to the width the window has as they open and as it changes size, with the page never told by
  the browser that the width changed (a query answers with the width when it was asked and no news follows, as
  WebKit left the page straight after a window was narrowed): opened at a phone's width they are a phone's, one
  drawer open and each name a button that opens its own and shuts the other; made wide while open, by the window's
  change of size alone, every group is open, no name is a button and a press on one does nothing; made narrow again,
  the drawer left open is the one the focus is in; opened wide after a phone's width with nothing said, they are a
  wide screen's (fitted at opening only where the window is narrow, they stayed a phone's); and a change of the
  window's size that leaves its width a phone's leaves the drawer opened by its name open (fitted again at every
  change of size, it was shut and the first opened);
- on a small phone (320 x 480 and 360 x 640), the keys do can be fixed in reached one after another by the arrow: each
  chosen as it is reached, and clear of the foot Done is in and of the dialog's top, with the 7 px of its ring. It
  runs in Firefox and WebKit too, and WebKit is where it matters: Chromium brings such a choice into view by itself,
  WebKit does not, and the page did not either, since it asked the browser whether a ring was due (the fifth key was
  22 px under the foot in WebKit's run of 27 December, before the mend);
- the settings with a tap delay measured (120 ms, -150 ms, and none): 568 px tall at 1000, 1010, 1027, 1028 and 1280
  px wide by 600, nothing scrolling, the words on one line or two beside the button and inside their row;
- the tap-timing check: Start and Done side by side, with the padding and letter size they had, at 1280 x 720,
  768 x 1024, 390 x 800 and 320 x 640, the pad under the words; in a window too short for that (844 x 390, 800 x 360,
  667 x 375, 640 x 360, 1280 x 400) the pad beside the words, a circle 100 px or more wide level with the dialog's
  middle, the words' column on one middle, nothing over anything and nothing scrolling; at 320 x 400, where it is
  taller than the screen, it opens with the pad brought into view and no further; the one layout gives way to the
  other at 480 px tall and 560 px wide, a pixel either side of each tried; and KD116's test, expected to fail: in a
  window both small and narrow (320 x 480, 320 x 400, 480 x 320) the words are clear of the pad;
- in forced colours, a row of two lines has its edge whole: read from a picture of the row, two rows of pixels at the
  top and two at the foot are edge all the way over the words; and with more contrast as well, a row is the size it
  is with forced colours alone, with the one edge;
- the teaching settings, each switch on its own (none colours the stave notes), kept through a reload;
- the stave cards drawn on the page matching the committed files (C and high C with their pitches, C without), and the
  pitch cards too;
- every screen, the settings included, fitting without scrolling at 1280 x 720, 768 x 1024 and 390 x 800.

The page's test hook (`__seesongTest.exercises`: a fixed seed, the round being played, the settings, a stave card or a
pitch card as drawn, a note of a tune as a slot shows it after the answer) is in test builds only.

`test/unit/stave-board.test.ts`, `stave-editor.test.ts`, `stave-page.test.ts` and `compile-stave.test.ts` test Notation's
Create, the tune written on the stave (`src/notation/stave-board.ts`, `stave-editor.ts` and `stave-page.ts`, and
`src/teach/compile-stave.ts`), without a browser:
- the keys C, G, D, F and B♭: every line and space a note of the key's major scale, named and said by its pitch in the
  key (F sharp in G), its key signature where the treble clef has it; Bell colours by scale point in the key (in C it is
  C that is red, in G it is G; the same tune the same colours in any key);
- the page: whole bars on a line (four of 4/4, five of 3/4, eight of 2/4), six lines a page, each box a little wider than
  its note, and every box and line or space found under a point;
- the tune: a note in as many boxes as its beats, a rest in one, at most 64 notes and rests and at most 192 beats (so
  the longest is music within 300 seconds at every tempo and count-in, and no longer one opens on the stave), every rest
  on the stave counting (in 3/4, 63 crotchets and not 64; at the limit, a long last note not taken out); as music (each
  note its scale point in the key, each empty box before the end and each beat to the end of the last bar a rest) and
  back, in every key and time, opening with the blue box after its last note whether or not its music has the rests that
  fill its bar; a board
  of stave or pitch cards opened on the stave; ties over bar lines; its rests grouped by the bar's strong beats (a
  whole-bar rest for a bar with no note, in each time; a minim rest only from beat 1, or beat 3 of 4/4; a crotchet rest
  for any other silent beat), checked for every bar of crotchets and silences in each time, a rest written there and a
  box left empty alike, each silent box in exactly one rest; the count-in in whole bars of the time;
- what each pitch key, Rest, arrow, click, key typed and setting does and says, and Undo and Redo (settings too; at most
  200 changes kept);
- the drawing: the staves, clef, key signatures, time, the dashed boxes and the blue one, heads, stems, ledger lines,
  dots, holds, ties, rests (for the boxes left silent in a bar the tune reaches, the last bar filled to its end, and none
  in the empty bars after it: a crotchet or minim rest in its first box, a whole-bar rest in the middle of its bar, each
  painted in its own shape, the minim rest on the middle line and the whole-bar rest hung from the line above), the
  pitches under the notes, Bell colours, the see-through note under the pointer, the box lit in the video, and each
  line's band holding all that is drawn for it, each kind of rest inside the boxes it is silent for;
- the video: a box lit a beat over the picture of its line, a rest lit in its turn, the rests that fill the last bar
  too and nothing after it, only the lines and pages the tune reaches, on the sheet, its settings and marks kept when
  made again; its music and sound (each note at its pitch in the key, a rest silent, the beat accenting the first beat
  of each bar and going on through the last bar's rests), its tracks, and the tunes that cannot be made.

`test/e2e/notation-make.spec.ts` (`@notation-make`) tests the page at `/resource-creator-notation/`:
- opening on the stave: the four notes over the eight pitch keys C to High C, Rest, ◀ ▶, Time, Key, Bell colours (off)
  and Show the pitch (on); no cards and no switch; an empty board saying to write a note first;
- the four notes: a crotchet, a minim, a dotted minim and a semibreve in that order, each a radio button named by its
  note and beats ("Minim, 2 beats") with its beats under its drawing, and the crotchet chosen at first; each drawn as the
  stave draws it, read from the page's own pixels at 40 px a stave space (the crotchet's head filled and the others'
  hollow, a stem on all but the semibreve, a dot only on the dotted minim); one chosen at a time (yellow with a dark
  edge, the others lilac), said, left chosen by Undo and Redo, and a pitch then written at its length; the drawings
  hidden from a screen reader (no picture to name in the group); in forced colours, on a light page and on a dark one,
  each note edged 3 px in the text colour and drawn in it, and the note chosen filled with the highlight colour, its
  words and note in the highlight's text colour, with no shadow; the words of each read from a screenshot (the colour
  most of their box is must be the tile's own ground, laid over the page's, not one the browser paints behind words;
  at least 3% of the box in their colour; a contrast of at least 4.5:1); the focus ring in the text colour; a board
  opened keeping the note chosen;
- the pictures on the panel's settings: Time's the Ensemble page's for the beats in a bar, and Bell colours' do, mi and sol,
  each head in its bell's colour; neither read out, and both names the words' alone;
- the length by the keys: 1 to 4 choosing it and stopping the browser's own, 5 and 0 left alone; Tab reaching the note
  chosen (in Firefox after one stop on the panel that holds the notes, where it scrolls, and on nothing else), its
  ring drawn and no other; the arrows moving between the notes without moving the blue box, the ring on
  the note an arrow reached and on no other (by the page's own note of the keyboard in WebKit, tried alone as in the
  settings, and in the text colour in forced colours); a pitch, R or
  Home typed on a note doing as it does on the board; a number typed there taking the focus to its note, and Space
  choosing the note with the focus;
- writing with the pitch keys, Rest, ◀ ▶, a click on a line or space (a see-through note and the pitch beside the
  pointer first), and the keys typed (C to B, Shift+C, R, the arrows, Delete, Backspace, Home, End, PageUp and
  PageDown), each said; keys left alone with Ctrl, in a menu, on a control outside the stave and under a dialog; the keys reaching the tune only from the
  stave and its own controls (the note lengths, the pitch keys, Rest, ◀ ▶), not from Make my video, Make a PDF, Practise,
  Use in Ensemble or a setting, and Delete and Backspace not from nowhere unless the stave was the last thing pressed or typed on; a key
  the board uses stopping the browser's own;
- the rests that fill a bar, read from the board's pixels by their shapes: none on an empty board; once a crotchet is
  written in a bar of 4/4, a crotchet rest on beat 2 and a minim rest on beats 3 and 4; one crotchet rest once a minim
  follows it, and none once the bar is full; none in the bar after it; a rest written first in a bar making it a
  whole-bar rest, Delete on one of its beats saying it is a rest already, and Undo emptying the bar again;
- Undo and Redo, on the app bar and as Ctrl+Z and Ctrl+Y, settings included, the project's own history untouched, and
  kept through making the video; on the video, Undo and Redo the video's; a project that opens with no tune the stave
  can write (none, another set's, one in another key) emptying the stave in its key and time, with nothing to undo and
  the tune before kept out of it;
- Key (F sharp in G, B flat and E flat in B flat, on the keys and heard), Bell colours (in G, G red, the same note teal
  in C; kept with the board and opened again), Time (the count-in whole bars, on the Audio panel and undone with it), and
  Show the pitch (on the stave and in the video);
- the video: on the sheet, a picture of each line and of each box over it where `stavePlaces` puts them, a box lit a
  beat (yellow, or pale in a gold frame with Bell colours), timed from the tempo; Back and made again; the Audio panel
  making it again with the style kept (its quality, undone and redone); opening in the lanes, its sheet one pick away,
  and made afresh after Back starting in the lanes again; shown in lanes or as its sheet, the other five styles not
  offered and looking it (each found by its name, since the styles' order is not the same for every board), a click
  inside one no pick, the note saying why, a board saved in Spotlight opening and saving as its sheet, a stage of the
  scaffold chosen on the Sync view leaving it in its lanes, or as its sheet where it was saved so, and a stave-card
  board keeping every style but the two lanes, which it is not shown (the lanes are tested in
  `notation-lanes.spec.ts`, below);
  a project opened while the panel makes the video again (each order, as KD98's test, chosen as
  packages) the one open, its tune on the stave and its audio on the panel; a tune of 48 notes of 4 beats at 40 a minute with a count-in of 8 made
  into 300 seconds of video, and a 49th refused and said; a board saved with its video, or on the stave before it,
  opening on the stave as written and made again the same, and one saved before the last bar was filled opening the
  same and made again with its rests; each board's music and timings with its last bar whole, and a note written over
  one of its rests heard where the rest was; an old stave-card board opening as it was made, its audio from the music
  in its file, its tune on the stave;
- Make a PDF: a page of A4 for each page the tune reaches, its picture deflated (under 1 MB a page, not 10.7 MB of
  raw pixels); Previous and Next page; the board scrolling to keep the blue box in sight;
- every control named, at least 24 px each way, readable at 4.5:1, in the window at 1280 x 720 and not cut off by the
  foot or a side of the panel's own frame (the panel scrolls inside it where it is too tall, which the window's edge
  does not show); and the board as wide as its frame; on a phone, a tap moving the blue box without writing, and the pitch keys writing; a note tapped,
  then a pitch, writing it at that length; the four notes in one row over the keys, each at least 44 px each way and
  the whole tile its target (a tap at its corner chooses it), with no sideways scrolling.

A point of the board is read only once the board has stopped moving (`onScreen`). The view slides up 10 px over
0.3 s as it is shown, and half a step of the stave is 4.5 px on screen, so a point read during the slide could
write the step below.

`test/e2e/pitches-make.spec.ts` (`@notation-make`) tests the pitch-card board maker at `/resource-creator-pitches/`: the
eight pitch cards C to High C in order, no box to hide anything, and the switch of Pitch's three kinds with Written note
cards marked (the stave cards are not one of them); held for the length chosen and timed from the tempo; the length ("4 beats") drawn in the top-left corner without
touching "high" or the pitch; and every pitch card's file keeping the band at its top free.

## Notation: Practise the rhythm

The brief's tune is G major, 4/4 at 80 beats a minute: G for a beat, A for 2, F sharp for 2 (struck on bar 1, beat 4 and
held over the barline), a beat's rest, then G for 2. Its onsets are beats 0, 1, 3, 5 and 6 of 8, and after the count-in
its attacks are at 0, 0.75, 2.25 and 4.5 s (`docs/phrase-handoff.md`).

`test/unit/rhythm-practice.test.ts` tests the two pure parts without a browser: `beatCellsOf` (`src/music/beat-cells.ts`)
and `phraseTrack` (`src/exercises/sound.ts`):
- the brief's tune: Strike, Strike, Hold, Strike | Hold (from bar 1, beat 4), Rest, Strike, Hold; its events against the
  source's (each id, each length, a note one onset and a rest none);
- bars of three (at 100 beats a minute) and of two, the stave's last bar filled with rests, a short last bar in music
  made elsewhere, silence before a sound in its event, and several sounds in one event;
- each refusal, word for word: a bar of other than 2, 3 or 4 beats, no notes, and a sound part of the way through a
  beat; and input frozen and left unchanged;
- the sound: one hummed attack a note at 0, 0.75, 2.25 and 4.5 s after a 3 s count-in, each held for 0.88 of its length,
  none on the rest and silence after each hum; the count-in accented on the first beat of a bar, and knocked when the
  tune is shorter than it; the steady beat's clicks, a rest then a click alone, and every sound listed in the order it
  is heard; the voice chosen by how long each sound lasts, not its event, and a very short sound before a long one
  still hummed for Rhythm's least, 0.08 s; no count-in. Knocked in: a bar of 2/4 under a count-in of four beats; two
  crotchets in 4/4 are a bar with the rests that fill it, and clicked in.

`test/e2e/rhythm-practice.spec.ts` drives Notation's Create with its own controls. Its first case, the brief's tune
and the #107 check, is `@smoke`, so the Firefox and WebKit job runs it too; the touch cases emulate a phone, which
Firefox cannot, so they run in Chromium only. Firefox on CI keeps every AudioContext suspended (as the export tests
found, KD65), and the view then lights its beats in time without sound, as the Player does for Rhythm. So once beat 1
is lit, the case reads whether the sound is playing: Chromium must play it; elsewhere, a silent view is taken only when
an AudioContext the test makes itself also stays suspended, and the case then checks everything but the sound and says
so in the report ("no sound"):
- the brief's tune, written with the four notes, the pitch keys and Rest, opened by the keyboard: each beat's word, the held F sharp
  "from bar 1", each bar named once, the line naming the tune's own bars, metre, tempo and count-in (and describing the
  view, so a screen reader hears it), and the steady beat as the tune has it; Ctrl+Z inside the view changing nothing;
  the focus ring on Play; the samples given to the audio node compared with a track built in the test from the brief's
  numbers (within 1e-6), then beat by beat: a note's first beat and each held beat sounding, the rest silent or a click
  alone; "Count-in." said as it plays, then "Playing rhythm." as beat 1 is heard, that beat ringed (4 px) and no other;
- the #107 check: tune A playing when Escape closes the view, then B written (3/4, 100 a minute, the steady beat off on
  the Audio panel), and only B heard, each bar of three filling its row; the tune, its spelling, the blue box and Undo
  and Redo as they were; a finished rhythm not heard again in the next;
- Stop rhythm stopping the sound at once and saying so, and Play then starting it again, one sound at a time; a tune
  shorter than its count-in (a bar of 2/4 under two bars of count-in), knocked in and clapped;
- the steady beat switch (by the keyboard and by a click): its exact tracks with and without clicks; a change while the
  rhythm sounds (since 28 December; it had stopped the sound): what is given to be heard is the rest of the same rhythm
  with its clicks, to the sample, each beat after it lights once, and Stop is still Stop; nothing written back to the tune
  or its Audio setting (whether the switch was left on or off), and as the tune has it when opened again;
- the last bar whole, as the stave draws it: the rest written and the rests that fill the bar each a beat as wide as the
  beats before, and no bar after it; a held beat dashed and a rest on another ground, not colour alone;
- each beat lit in time: on the page's clock, beat b lights 3 + 0.75 b s after the sound is first heard (never before,
  within 0.1 s; 2 to 4 ms here), none in the count-in, the last going out as the tune ends, and the beats lit at the
  brief's attacks the struck ones. The sound is taken as heard after the delay the browser reports: a real speaker's
  delay is not measured;
- by touch: at 375 x 667, an empty stave and a rest alone each said, the tune unchanged, then a short tune shown with no
  sideways scrolling and nothing played; at 390 x 800 and 768 x 1024, the brief's tune written by taps, the view on the
  screen with no sideways scrolling, Practise, Play, the switch and Close each at least 44 px, and the tune
  played, its beat taken out as it sounds, stopped and closed by taps, the focus back on the button that opened it;
- leaving: the browser's Back while it plays (the view shut and emptied, the sound stopped, the page, its address, the
  tune and its undo kept); Back to the tune, Escape and the browser's Back each taking the view's history entry away; a
  view opened again before the last one's step back lands; the page hidden, then left and kept, each stopping the sound
  and keeping the view on its own entry, so Back closes it (simulated: headless Chromium neither hides a page nor keeps
  one in its back-forward cache); a file dropped on the open view refused, no alert and nothing changed.

(Since 28 December the view's controls are pictures. "Close: back to the tune", "Play rhythm" and "Play the steady beat"
are the names a screen reader is told, by which the tests press them; what is seen is Close, Play and Beat.)

## Notation: Practise the pitch

The same tune (above) as its pitches in a row: do, re, ti, do in G, written G, A, F♯, G, sounding the notes 67, 69, 66
and 67 (MIDI numbers; 60 is middle C). The rest and the notes' lengths are not in the row.

`test/unit/pitch-row.test.ts` tests the music half without a browser (`src/teach/pitch-row.ts`):
- the brief's tune: four notes, each with its line or space, the note it sounds, its written and its spoken pitch, its
  scale point, its bell and its move from the note before; the F sharp once, though the stave writes it twice; no pitch
  for the rest; the do the row is heard from (the G above middle C, not the G the music counts from); and the same
  bells, in the same order, as the lanes show for the tune;
- each key: its tonic on the lowest line or space from middle C up that is it (C 60, G 67, D 62, F 65, B flat 70); a pitch
  spelt as its key writes it; in C the two Cs do and the crowned high do; in G the notes under do keeping their own
  bells;
- what a row leaves out and what it keeps: no pitch for a rest (a tune of rests is an empty row); a note one pitch
  however long it is held, the same pitch struck twice two; the notes read in the order they sound, the tune
  unchanged; each note's own line or space, so an octave is not folded away;
- how a move is said.

`test/unit/exercises.test.ts` tests the row's sound (`pitchRow` in `src/exercises/sound.ts`): a bell for each note at
the level of a bell heard by itself, and nothing else (against a mix built in the test from equal temperament, within
1e-9); each of eight notes measured to be its own pitch; the gap the caller's; a held sound stopping before the next
note; the same note struck twice; and silence for no notes.

`test/e2e/pitch-practice.spec.ts` drives Notation's Create with its own controls. What it shares with
`rhythm-practice.spec.ts` is `test/e2e/support/practice-audio.ts`: the watch on the samples handed to the audio node,
and whether this browser can play a sound at all. Its first case is `@smoke`:
- the brief's tune, opened by the keyboard: four bells (do, re, ti, do) by their pictures' names, each picture the
  Pitch section's own card, loaded; G, A, F♯, G written under them and hidden from a reader, who is told "F sharp, 2
  steps lower"; the A a step above the Gs and the F sharp a step below, each step the same rise, the row as tall as the
  tune and no taller; the line saying what is hidden, which describes the view; Ctrl+Z in the view changing nothing;
  the focus ring on Play; "Playing the pitches.", the first bell ringed (4 px) and no other; the samples given to the
  audio node compared with a row built in the test from the notes' numbers (within 1e-6); "Pitches finished." and no
  bell lit; Play do sounding the G above middle C alone; Escape closing it, the focus back on its button; the tune,
  the blue box, Undo and Redo as they were;
- each pitch lit in time: pitch k lights 0.75 k s after the sound is first heard (never before, within 0.1 s), and the
  last goes out a beat after it starts;
- one sound at a time: Stop stopping the pitches and saying so; Play do taking their place, with no bell lit and the
  button offering Play again; Play starting them again from the first;
- do is the key's own: in C, middle C and the C above are do and the crowned high do, seven steps apart, the row as
  tall as that; the same notes in B flat spelt C, C, E♭ and named re, re, fa; Play do sounding C, then the B flat on
  the stave;
- the tune's own sound and tempo: with the video's Audio set to the organ at 120 beats a minute, each note held for
  0.88 of its beat, the dotted minim no longer than the crotchet, and nothing written back;
- an empty stave, and one of rests alone: each said, with no view, no history entry and no sound;
- no key reaching the tune while the view is up: twelve keys with the focus on the view's title, then with the focus
  nowhere; the tune, the blue box and the note length as they were; and the keys the stave's again once it has gone;
- by touch at 390 x 800 and 768 x 1024: the view on the screen with no sideways scrolling, every bell inside it;
  Practise, the way to the pitches, Play, Do and Close each at least 44 px; played, do sounded and closed by taps;
- leaving: the browser's Back while it plays; Escape and Back to the tune each taking the view's history entry away;
  the view emptied as it closes; the two views together, one closed and the other opened before the step back lands,
  each way round, the one opened keeping its own entry and Back closing it and not the page; the page hidden
  (simulated); a file dropped on the open view refused.

Two lines of the views' code are not reached from the page, so no test reaches them: the view's own refusal of a row
with no notes (the maker refuses such a tune first), and closing a view that is not the one on show.

**One Practise, two ways, and the views as pictures (28 December).** In the same file:
- Practise opens the rhythm. Rhythm and Pitch are at the top of both views, in the same place in the window, at
  1280 x 720, 390 x 800 and 320 x 640; a press on the other shuts the view on show and stops its sound, and one step
  Back closes whichever is open; a press on the one on show changes nothing. The steady beat is as it was left when the
  rhythm is come back to, and as the tune has it when Practise is pressed afresh;
- every control of both views is a picture and one word in one card, at the same three sizes: each with its whole name
  for a reader and under the pointer, 44 px or more, a picture of 32 px or more that is there to be drawn, a word that
  can be read on its card (4.5 to 1) and is not cut off, the tools on one line with Close at its end. Play is Stop while
  it sounds; Beat is ringed while it is on, and answers a press anywhere on its card;
- every word that is seen in each view, as a list, so a sentence that comes back is seen to;
- what is said to a reader and not drawn: the title, and the sentence with the bars, the tempo and the count-in. Beside
  their pictures: the tempo, and the count-in only where there is one;
- in forced colours, light and dark: every card has an edge, what is on has a thick one inside a card of the same size,
  and the outline is left to the focus;
- a double press on Close, by a mouse and by a finger, over the stave and over a phone's keys: the tune, the blue box and
  the note's length are as they were and the focus is on Practise. A moment later the same press in the same place has to
  do something: where it does nothing the test has proved nothing, and it tries a little further on. (Which thing lies
  under Close goes with the letters of the machine it runs on. The first form of this test took one machine's layout for
  granted, and failed on GitHub's.) A view opened again at once can be closed at once in the same place; Enter held on
  Close does not open the view again;
- four bars whole and unscrolled: the rhythm at 1280 x 720 and 390 x 844, the pitches at 1280 x 720. In a tune of twelve
  bars, at those, on a phone on its side (844 x 340), on two small ones held upright (360 x 512 and 320 x 480) and in text
  a quarter larger (390 x 664), each view is played from its foot on a hurried clock: it goes back to the start, every
  beat is in sight as it is heard and clear of what stays over it, what comes after it is too where there is room, and
  Stop is the thing under a press on it at every beat.

**What a second reading of the views found, and the checks that came of it (28 December).** In the same file, for both
views unless it says:
- a tune's view opened again is at the tune's start, however far down it was left, by way of the other view and closed and
  opened;
- moved by the mouse's wheel as it sounds, the view stays where it was put until what is heard comes into sight there, and
  goes on with it from there; played again, from wherever it was left, it goes back to its start;
- on the last beat of a line it is moved so that the next line is out of sight: on the next beat it is not taken from the
  hand, and on the one after it goes with the tune (the page's clock stands still here and is gone on by the test, a beat
  at a time, so nothing hangs on how fast the machine is);
- a video whose sound is being made again opens when it is ready, and takes the view over the stave with it, and its sound;
  and a project that opens takes either view with it, whether it was saved with its video or before it had one;
- Enter held on Play and on Play do is one press, and pressed again is another; a press made on Play while the sound was
  still being made is not a press on Stop, and one made since is; Stop pressed while the beat is being put in stops the
  rhythm (`rhythm-practice.spec.ts`);
- the second half of a double press on Close, held down for longer than a double press takes, presses nothing of the stave;
  and a key pressed after it is a press of its own;
- none of a long tune shows between the tiles of the view's head as it goes by under it;
- "Write a note" goes as a saved tune comes in.

And, of the third reading (29 December):
- a finger that rests on the view, or the mouse's button held down on it, keeps it where it is, beat after beat; let go,
  it goes with the tune again;
- Beat pressed over and over in one playing: the rhythm goes on from where it is each time, in the count-in and after
  it, every beat lights once, in turn, and it is over when it would have been (`rhythm-practice.spec.ts`, by the page's
  own clock);
- on Notation's page (`notation-make.spec.ts`): "High" on the High C key is whole in forced colours, read from the
  screen; and on the narrowest phones Time and Key are on one line, with Bell colours beside its switch;
- on Pitch's (`make-layout.spec.ts`): the note, the words and the arrow of the Note length list stand clear of each other,
  and the arrow is there to be seen.

And of a fourth, of the mends that the third had led to (29 December):
- as much of the view's head stays as leaves the bars half of the view or more: all of it, or the row that Stop is in, or
  nothing. That is held in twelve windows and sizes of text, and asked again as either changes. Where nothing stays the
  view is not moved, and a tune that is all in view has its head as it is drawn;
- where only that row stays, Play pressed as the view opens brings what comes after the first beat into sight too, and the
  ring round the way on show is whole;
- up to which size of text the row's three cards, and the two ways, keep one line on two phones; and what a beat's box
  says is never past its edge, and gets no smaller as the text grows.

Every note that is drawn by itself is in the middle of its room, its stem and its dot with it, as the owner asked on 29
December: the four lengths alike, as they are drawn in a row and alone (`stave-page.test.ts`); on each of Notation's
tiles, as far from its left edge as from its right (`notation-make.spec.ts`); and in the list, where the arrow has to be
in the middle of its own room too, each to a pixel (`make-layout.spec.ts`). Twelve deliberate faults were put into this,
and every one failed a test.

`test/unit/practice-sounds.test.ts` (3 tests) is how the sound is made: note for note what it was, with each different
sound worked out once however often it comes; and, sample for sample, what all of them worked out by themselves add up to,
in three tunes in 4, 3 and 2, the first click of each bar the strong one.

Twenty-two deliberate faults were put into this work, one at a time. Eighteen were caught at first. Four got through: a
tune played again after it had been moved is not followed; a project saved before its video leaves the view up; a key
pressed after a double press does nothing; and the strong click on the wrong beats. Each has a check that it fails.
Three more, in how a view that is moved is left and gone on with, are caught.
Twelve more in what the stave's own buttons do, against the tests that the reading had found slack, are all caught, one
of them only when it was tried against the test meant for it.
Nineteen more in what the third reading led to: 15 were caught at first, and the other four each led to a stricter
check.

Seventy-five in what the fourth led to: 23 in how a view follows (`practice-view.ts`), 27 in the views' own rules, and 25
in those of the activities' pages (`exercises.css`). 47 failed a test at once. 21 got past, and each fails one now: they
led to the checks of what stays in more windows, of the room round it, of Play pressed as the view opens, of what a
beat's box says, of the title's line and of the best score's place. Four showed parts of rules that did nothing. Two of
those are out; the other two are conditions that say what a rule is for. Three change nothing that anyone can see. The
fault run also found a fault of the mends' own, by looking: where only the row stays, the ring round the way on show was
cut flat at its foot. It has a check, which failed until that was mended.

`rhythm-practice.spec.ts` has the count-in's picture lit while it is counted and out with the first beat, on the page's
clock; and the same in forced colours, light and dark, read from the screen.

## See Song: a tune in lanes

A tune written on the stave in Notation's Create can be shown in two more styles, Lanes and Lanes grid: its rhythm as
syllable cards, its stave, and its pitch as bells, together (`docs/cohesion.md`, stage A). Every card stands in the
column of its own beat, over or under its note: the stave is drawn at the lanes' spacing, so each of its beat boxes is a
column every lane shares. Lanes stacks the three in rows, a page of two bars in one line; Lanes grid puts each in a
square of a 2 x 2 grid, a bar a line, the fourth square naming the tune. The beat now is lit in its column in every
lane, and the page turns at a bar line. The tests use the brief's tune (above), which the lanes show as ta, ta-a, ta
tied over the bar line to ta, Shh, ta-a, and as the bells do, re, ti (below do), Shh, do.

`test/unit/lanes.test.ts` tests the rules from a tune to its cards (`src/teach/lanes.ts`) without a browser:
- the brief's tune, as above, written note by note and box by box;
- a note longer than one card: 3 beats is ta-a tied to ta (a minim tied to a crotchet) and one bell, 4 beats one
  ta-a-a-a in a bar of 4/4; a note split at every bar line of 4/4, 2/4 and 3/4, each piece after the first tied; no card
  the syllables do not have;
- the bells: each note as its scale point in the tune's own key, wherever it lies, in its note head's colour; the
  crowned high do only for a do with another do an octave below it on the stave (C5 in C); middle C in G is fa, not do;
- silent beats: one Shh a beat in both lanes, for a rest written, a box left empty before the end, and each beat after
  the last note in its bar;
- 300 tunes from a seeded generator (any time, any key, notes, rests and empty boxes): each lane filled from its first
  box to the end of its last bar, card after card; each note one untied card in each lane, the rest of it tied, and no
  Shh tied; the tune unchanged; only cards See Song has pictures for;
- the card sounding at a beat: none before the first beat, the last one from the end on, and the same as a plain search
  on every half beat of 60 tunes.

`test/unit/lanes-layout.test.ts` tests where everything goes (`src/lanes/layout.ts`), in both styles, at 640×360,
1280×720 and 1920×1080, in each time and every key the stave offers:
- the three lanes filling the frame without overlapping, in the order Rhythm, Notation, Pitch, the stave in Notation and
  cards in the others; a page of two bars (four of 2/4), in one line in the rows and two in the grid;
- every beat's column its note's box on the stave, at the same place in every lane, its card in the middle of it;
- every card, ringed, and every lit box inside its lane, over no other card and no label; the stave's lines, boxes,
  pitches and a tie off a line's end on its paper, inside its lane and clear of the label;
- the cards one size in both lanes, at least an eighth of the frame high, with room under the rhythm lane's cards for a
  tie; each line of cards level with its line of stave (the bells on its boxes' middle, the syllables a little higher);
- the same drawing at every size, only larger; the rows three bands with a dashed line between each and a label at the
  left of each, the grid's own pill, across its band's middle, in a column the lanes start after; the grid's squares in
  their places, each label over its lane, a pill's picture and name across its middle; a label as wide as its picture,
  its name and its round end, the rows' no wider than their column;
- a beat on the page of its bars (the first page before the first beat); a card lane's bar line between the last box of
  one bar and the first of the next; a line from its first box's left to its last box's right; and where the pitch under
  a beat's note is written (`nameRectOf`): under its box and as wide, to the end of the stave's reach, on the paper and
  clear of the next line's boxes;
- a card's picture and its corners (`pictureCorner`): the card's own corner less its white edge, so the edge is as wide
  round a corner as along a side; growing with the frame; never less than square; and round, by at least a pixel and a
  half at 360, on every card of every frame.

`test/unit/lanes-draw.test.ts` tests what is drawn (`src/lanes/draw.ts`) on a recording context, which keeps every call
and the state it was made in, in both styles, at 640×360 and 1280×720, for four tunes: the brief's (4/4 in G), a waltz
(3/4 in F), a march (2/4 in D), and four bars of 4/4 in C with a minim held over the end of the first page:
- every card in its own beat's column, under or over the box the stave draws for it (in the rows, a card's middle
  straight over or under its box's across the frame), and the brief's tune's cards page by page; a picture not square
  fitted inside its card; a picture that has not come, or has no size, drawn as the card's white back;
- the beat now lit in its column in every lane, as the sheet lights a box, with and without Bell colours;
- a note struck once: one card ringed in each card lane, the card the note sounding was struck on, through every beat
  of the note, the ring staying where it is while the lit column moves on; none ringed where that card is on the page
  before; a ring never in dashes; a note's cards faded together once it has ended, and only those. A card that only goes
  on from another (tied to the card before it, or written again over a line's end) is paler, with a thin edge in dashes
  at its fade, and never ringed. Under them: each beat's note's first beat (`struckBeats`), a note's end through the
  cards tied on (`noteEndOf`), and which card is the one sounding (`stateOf`);
- a held card's length as a soft bar along the beats it is held; a tie under two cards that are one note, whole in the
  rows and in two halves over a line's end in the grid, neither half faded while the note sounds and both once it has
  ended, and none between two notes; a note held over a page's end written again on the next page, tied in, its column
  lit and no card of the lane ringed there;
- a badge on every bell where it is struck, with its note's whole length (ti a minim in the grid as in the rows, though
  its line holds one beat of it), and none on a bell written again, a Shh, in the rhythm lane, or where every beat is a
  rest;
- a card's picture cut to round corners: its own square, with the corner `pictureCorner` gives, at 360, 720 and 1080 in
  every tune; a bell's length and a stage's cover drawn inside the same corners, on the frame and on a layer; and the
  cut lifted after each card, so that no card's back, ring or tie is cut by it and none is left on the context (the
  recording context keeps the clips in force with each call);
- faint bar lines in the card lanes where the stave has them;
- the stave: the page's lines drawn as Notation draws them at the lanes' spacing, on paper; the last line stopped at the
  end of the tune's last bar, with only the bar lines before it; no line the tune does not reach; nothing for a tune
  with no beats (`laneScene`);
- the cards a page shows, split at the ends of its lines, tied out and in (`placedOn`); the page a frame shows
  (`shownPage`);
- a stage (KD107), which puts a cover on each beat whose picture it hides and draws a note only up to the first:
  - its looks (`lookAt`), and the beat each note is drawn up to (`cutBeats`);
  - a lane's cards as a stage shows them (`stagedItems`), case by case from the fixture, the waltz's three-beat note and
    a note held over two bar lines: nothing hidden; a word hidden alone; the beat a note is struck on (one cover, drawn
    for all of the note, and nothing else of it); its tied half (the note in sight up to there, untied, a cover after);
    both; a beat a card is only held through (the card ends there, and the cover is blank whatever the look); and a
    bell's badge where it is cut;
  - the page's stave as a stage shows it (`stagedScene`): a note written up to its first hidden beat, no tie reaching a
    cover, a held note's bar stopped before a hidden box or left out, a rest left out where any of its beats is hidden,
    a pitch left out where its word is;
  - every lane of every frame, for six stages on five tunes in both styles (60 cases, 660 frames),
    against the tests' own reading of the tune note by note: the stave's page, each card's place and strength, the
    rings, the bars, the edges in dashes, the ties, the bells' badges and every mask's place, colour and look; with a
    test that the sweep does meet a note struck under a cover, one cut at its tied half, one cut where it is held, and
    one cut over two bar lines;
  - on the stave, a hidden picture's box covered whole and a hidden word's pitch covered under it, under the lit box,
    and no cover on a box the stage did not hide;
  - by name: the tied half hidden (a cover in every lane, the bell's included; no tie and no dashes; the bell in sight
    saying a crotchet; the ring moving from the cards struck to the covers); the beat a note is struck on hidden (one
    cover in each lane, no card and no note on the next beat, the ring staying on the covers while the note sounds);
    both halves, each in its own look; a beat a card is held through; a page's end, where a cover is not written
    again; and a cover one colour in a lane, a hidden rest's as a hidden note's, which is the colour of the lane's first
    note's card where the tune starts with a rest;
  - a hidden card put together on a layer of its own and laid on the frame at its fade, so its mask hides all the picture
    it covers; a card that goes on, with its word covered, paler on its layer under a mask that is not; a layer handed
    in faded, multiplied and moved used as a clean one; a card masked on the frame itself where no layer is given; a
    hidden beat masked on its own page only; nothing masked without a stage, or at a stage that hides no beat;
- each lane named once with its section's picture, drawn larger than its circle and cut to it so that the picture's
  dark frame falls outside, in a pill round at both ends, as wide as its picture, its name at
  its font and its round end; a name too wide for the rows' column drawn smaller to fill it, the grid's pill as wide as
  its name; the name starting where its label says, its letters, from the top of the tallest to the line they stand on,
  centred on the pill's middle, whatever alignment and baseline the context was left with; the fourth square naming the
  tune, its time and its key, a long title
  cut short; each lane a wash of its own colour; each line between the lanes dashed, end to end, over everything in the
  lanes; and the context left as it was found.

`test/unit/stave-page.test.ts` also tests what a scene's parts say of themselves, which the lanes read at a stage: a
held note's bar its box and how many it fills, a tie the two heads it joins (a note held over two bar lines is written
three times, its second tie from its second head), and a pitch its note's box.

`test/unit/stave-board.test.ts` and `stave-page.test.ts` test a page cut into other lines, as the lanes cut it: the
board's own page unless other lines are asked for; the bars and lines asked for, the boxes from after the clef, key and
time to the end asked for, beats going on from line to line and page to page; a box found only on the lines the page
has; and the page drawn with the lines it has, the time only on the first.

`test/e2e/notation-lanes.spec.ts` (`@lanes`) is the page, the tune written with Notation's own controls
(`support/stave.ts`, shared with `golden.spec.ts`). Each beat is read from the frame's pixels: the card each lane shows
in each beat's column (against each card's picture drawn the same way, paler for a card that only goes on from
another), the beat's box lit on the stave and its column lit in the card lanes and nothing else, the ring on the card
its note was struck on, through every beat of the note, and on no other, the cards sung faded, a note's together, and
only those, and a card that goes on with its edge in dashes:
- written by its keys and shown in Lanes: a new video opening in the lanes with nothing to undo, its sheet one pick
  away and back (a pick is an edit), one cue a beat; each beat
  as above; in the rows, each card straight over or under its box; the tie under the F sharp's two cards and under no
  others; and on the F sharp's second beat the bell struck still ringed and saying a minim, the beat's column lit
  beside it with no bell in it, and the ta tied on in dashes, not ringed;
- a card's picture with round corners, in both styles at 360 and 720: over its four corners the frame nearer the
  picture cut round than the picture square (a frame is not its card's file pixel for pixel, so each corner is read
  against both), at 720 each corner so and the card's white showing in it, and the picture whole along its sides;
- each lane's label, in both styles at both sizes: its section's picture without the picture's dark frame (the rim of
  its circle light at the top, the foot and each side, where a thin arc of the frame showed), and the pictures' files
  as they were, frame and all;
- each lane's name, measured in the page in Andika, the app's font, narrower than the room the rows' column leaves it,
  so the rows draw it as big as the grid does;
- Lanes grid: each beat as above, each bell level with its box, the fourth square's words; and the F sharp held over
  the line's end: the bell struck ringed on the second beat and saying its whole length, the bell written again on the
  next line in dashes, with no length, in the lit column and not ringed, and nothing lit on the first line;
- with Bell colours, each bell the colour of its note's head in the box lit;
- a stage of the scaffold (beats 1 and 4 hidden, as a blank tile; KD107), on four beats: one plain colour under each
  cover, a faded card included: beat 1's box and beat 4's, the pitch under the A, and a card in each of those columns
  in both card lanes, the bell on beat 4 among them, where the full video has none; the box the A is held through not
  covered, showing the stave's lines and no more; left out, the bars along the A's beats (the stave's too) and along
  ti, the tie under ta and ta and the stave's tie; the bell ti saying a crotchet; the ring on the cards struck on the F
  sharp's first beat and on the covers on its second, where the full video keeps it on the cards struck; nothing else
  changed; the same two beats as Word only, where beat 4's cover in each card lane, the bell's as the rhythm's, leaves
  a word in sight under a picture covered plain; the preview of the stage its video's frame;
- a stage that hides the beat a note is struck on (the F sharp, in the grid; KD107), in each of the stage's looks. Blank
  tile: its box, the pitch under it and its card in each lane covered. Word only: the box and each card's picture
  covered, the pitch and the cards' words in sight. In both, nothing of the note on beat 4: the stave's box there shows
  its lines alone, and no card stands in that column of either lane. Picture only, the look a stage has until another
  is chosen: the boxes and each card's picture as they were, the pitch and each card's word covered, and beat 4 as it
  was;
- KD108, an expected failure: on the sheet, the style a tune written on the stave opens in, a stage that hides the F
  sharp covers its box and leaves "F sharp" written under it;
- saved and opened again, as its project file and as its package: every frame the same, saved as Lanes grid with the
  sheet flag an older build reads;
- the Full video exported at 720p: each beat's frame decoded and matched to the preview's (at least 30 dB), and clearly
  not another beat's;
- a card's picture that could not be loaded (the ta card's file refused, then let through, with nothing drawn between):
  the export loads it before its first frame, so the video's beat 3 is the frame with its two ta cards (at least
  30 dB) and clearly not the one drawn without them;
- a cue changed in See Song (a box taken out on the Define view): the lanes not offered and a note saying why, the video
  its sheet, Undo bringing them back; saved so, it opens as its sheet and the load report says why;
- the last beat's box taken out on the Define view (the held half of the last note): seven cues, each still on its own
  beat's box and at its time, but eight beats, so the lanes are not offered and the video is its sheet;
- a project file with a cue moved off its beat's box (the Define view cannot make one with its timings kept: moving a
  box makes Order ask to make the cues again): eight cues still, one a beat, but it opens as its sheet, the report says
  why, and the lanes are not offered; the same file unmoved opens in lanes;
- a board of stave cards saved in lanes: opened on the conveyor, the report saying what the lanes show (a tune written
  on the stave, or a board of bells), and the lanes not shown;
- the eight styles a tune on the stave has: the three offered (the two lanes, then the sheet; the lanes first in the
  page, the first of them the one the video is in) in sight, card and name, as
  the group opens at the four window sizes C17 walks; each at least 24 px each way, its name not covered, and each
  offered one's name readable at 4.5:1; each its own picture;
- on a phone (390 x 800, touch): the tune written by taps, the lanes chosen with a tap, each style button at least
  44 px each way, each beat lighting its own box, and no sideways scrolling.

The golden frames of both styles are in `golden.spec.ts` (above).

## Pitch: a board of cards on the stave, and a board of bells in lanes

A board made in Pitch's Create is read two more ways (`docs/cohesion.md`, stage C, parts 2 and 3): "See it on the
stave", a view over the video's page, and the Lanes and Lanes grid styles for a board of bells. A board of cards has no
bars, so in both the stave has no time signature and no bar lines, none closing a line either, and a held note is cut
and tied only where a line ends. Both are in the key chosen for the video's sound, where the stave writes it: B flat,
C, D or F.

The browser tests make one board (`support/bells.ts`): do, re, mi, a beat each; sol for two beats; la for two; the high
do for four; do. Twelve beats at 80 a minute after a count-in of four, so beat *b* starts 3 + 0.75 *b* seconds in. Sol
is held over the middle of a line of eight, where a bar of four would end; the high do is held over the end of the
first page. A cue of such a video is a card, not a beat.

`test/unit/stave-free.test.ts` tests the stave's rules for a tune with no bars (`src/notation/stave-board.ts`,
`stave-page.ts`):
- its time is a word, never a number; a held note is cut where its line ends;
- lines with no bars: the boxes after the clef and the key signature with no room kept for a time signature, evenly
  apart with no bar's gap, to the line's end; no bar lines; beats running on line to line and page to page;
- lines cut to fit a room: sixteen, eight or four beats; as few lines as the room allows at a size that can be read,
  then the shortest line that makes so few; the key's signature counted in the room; never larger or smaller than its
  limits where any line fits, over rooms from 200 to 2,400 px; the shortest line, smaller, in a room too narrow for
  it; and the frame round the lines drawn;
- a tune with no bars: in its own key; ending where its writing does; each silent beat a crotchet rest, and none
  after the end; cut only where a line ends, where the same note in 4/4 is cut at the bar line;
- its page: drawn only in lines the caller gives; no time signature and no bar lines on any line, page or key, and
  every line left open at its end, where a tune in bars closes each with a bar line; each held note whole within a
  line, and tied over a line's end and nowhere else; pitches under the notes and bell colours only where they are on;
  from the B flat under middle C to the F on the top line, with one ledger line at the bottom;
- a scene stopped at its tune's end: the lines after it left out, the last stopped past its last box and still open,
  on a later page too; and, for a tune that has bars, the bar lines between the bars it keeps and the one that closes
  the line.

`test/unit/stave-page.test.ts` has one test of what the painter strokes for such a tune. A scene's own list of bar
lines was empty while the painter still drew a line down each stave's end, so the test reads the strokes: on a page
with no notes, nothing in ink but each stave's five lines, to where the scene ends them, and nothing written; with
notes, stems, and no stroke from a stave's top line to its bottom one. Beside it, the same notes in 4/4: a bar line
after the fourth beat and one closing the line, and the two digits of the time.

`test/unit/board-stave.test.ts` tests the reading of a board's music as such a tune (`src/teach/board-stave.ts`):
- the keys the stave writes of the eight a board can be made in, found by the tonic in any octave; a key's
  signature in words, checked against the black notes of its scale;
- every bell on the line or space of the pitch it sounds, in each of the four keys: the stave's note is the music's
  own note (so its octave), spelt as the key writes it; the key by its name; each bell named as its card is;
- no time, whatever number the format holds for one: a board made by the maker itself, its notes whole where a bar of
  four would have cut one;
- a rest drawn and not listed; names on, and colours only where the look asks;
- a key the stave does not write refused in words that say which key, why, and which keys can be shown, and never
  written in a nearer one; a note off what the stave draws refused, not moved an octave;
- written note cards: where they are written, with no key signature, no do and no bell colours;
- what the view says: how much there is, in which key, why there are no bars; each note read out.

`test/unit/lanes-board.test.ts` tests the cards a board of bells is shown with (`lanesOfBoard`, `src/teach/lanes.ts`)
and the lanes' layout for a tune with no bars (`src/lanes/layout.ts`):
- each bell the card it is on the board, once, for all its beats; the rhythm said as the beats are; a note held over
  where a bar of four would end said whole, where the same notes in 4/4 are cut and tied; cut and tied at a line's
  end, the bells the same however the lines are cut; one Shh a beat for a rest, and no rests after the last card;
  nothing shown where a note is no bell;
- eight beats a page in both styles, the boxes evenly apart, every card in its beat's column inside its lane, the
  cards no smaller than a tune in 4/4 has them, in every key the stave writes.

`test/unit/lanes-draw.test.ts`, in its last group, draws frames of such a board in both styles, the four keys and two
sizes, at every beat: no bar line in any lane and none on the stave, and no time signature; a page of eight beats, the
stave stopped at the board's last beat; every card in its beat's column, one bell a note, the rhythm cut only at a
line's end; each bell's whole length on it once; the ties; the ring on the card a note is struck on and on none
written again; a stage that hides a card covering each of its beats in all three lanes, a held bell in its look where
it is struck and blank where it is only held through; and the grid's fourth square saying the key, and no time.

`test/e2e/pitch-stave.spec.ts` (`@stave-view`) is the view on the page:
- a board of bells: the button beside Key, level with it and after it, a target of 44 px, said to a screen reader as
  the way to a view, with every control of the panel still in view; the view's heading focused; its sentence and its
  list of notes, word for word; its canvas read against the stave it should show (the lines the room allows; a head
  for every note where the scene puts it, in its bell's colour, or in ink with none of that colour; each tie's ink;
  no bar line between any two boxes and none closing a line; the five lines reaching each line's end and stopping
  there, after the board's last note on its last line); closed by its button, by Escape and by the browser's Back,
  the focus back on the button; and no cue, style, music or edit changed by any of it;
- the keys of B flat, D and F: the view says which, and the three staves are three pictures;
- B, D flat, E flat and E: the button asks why not, said as a question that opens and shuts; pressed, the reason
  under the row, word for word, and taken away again; no view; a key the stave writes brings the view back and takes
  the reason away;
- hand signs, their heads in ink; written note cards, with no Key to choose, no do in the sentence and no key
  signature;
- on a phone's width the same board in lines of eight, its held note written again over the line's end and tied, with
  no sideways scrolling, and drawn again when the window changes;
- not offered for a board of rhythm cards, a tune written on the stave, a board of bells opened where hand signs are
  made (the same file opened on its own page is offered it), or See Song's own page.

`test/e2e/notation-lanes.spec.ts`, in its last group, is a board of bells in the lanes:
- in Lanes: the board's music as made; the video opening in the lanes, drawn in them, with nothing to undo; the two
  lanes the first of eight styles, all offered; Lanes pressed again no pick; a cue a card; each beat of a held card
  its own frame;
  every card in its beat's column on both pages, a card that only goes on paler and in dashes; each beat's box lit
  where a stave with no time signature puts it; no bar line on the stave, between two beats, at the first page's end
  or where the board ends (measured as its first test measures the brief's tune's bar lines, the one between its bars
  and the one closing its line, which are the control); sol one bell and one ta-a with no tie; the bell struck ringed
  through its note, and no card written again ringed;
- in Lanes grid: lines of four, neither closed by a bar line, nor the board's end (the brief's tune in the grid, a bar
  a line, has one closing each: the control); the fourth square's second line short, as "Key of C" is and a time
  before it would not be; in the key of B flat, the same cards and cues, another stave and another key said;
- every word a frame of the video writes, read as the page writes it: in Lanes grid the board's name and "Key of C", then
  "Key of B flat" once that is chosen; and in neither style any "do" (the bells' own words are in their pictures);
- a key the stave does not write: the lanes shown and not to be had, the note word for word, a video in lanes shown on
  the conveyor, and the Audio panel saying so under the Key; a key it writes brings them back ("The three lanes are
  where a video starts", below, says the rest); a board first made in such a key;
- a card taken off the board in See Song: the note, the conveyor, and Undo bringing the lanes back; a file with two
  cues the other way round: the report's sentence, the note, and the same file as saved opening in lanes;
- saved and opened again as its file and as its package: every frame the same;
- a stage hiding a card: both its beats covered on the stave and in each card lane, the rest as the full video has it;
- hand signs and written note cards: no lanes among their styles;
- the Full video exported: a held beat's own frame and the second page's, each clearly not another beat's; and, in the
  grid, a card only the grid says a note with, asked for before the export's first frame.

Their golden frames are `golden-board-lanes.spec.ts` (above, under Golden frames). The bar line that used to close
each line was 23 pixels of a 640 x 360 frame, well inside what the golden comparison lets pass on an everyday run, so
it is the tests above that look for it, not the frames.

The lanes ask whether a board's cues are still in the order the board is read, of `src/teach/reading-order.ts`: a
file with nothing of the board maker's beside it. `build.spec.ts` fails if the app's page loads the maker's own code at
once, and did, while that function was still imported from the maker's file: the whole suite caught it, not the tests
written for this work.

Not tested: an older build opening a board of bells saved in lanes (by its code it shows the conveyor and says why;
the compatibility check has no such file); and a board's file with its cues out of order opened on its own Create page
without its audio, where the page makes the video again from the board (`docs/cohesion.md` says what happens).

## The three lanes are where a video starts

A video made from Notation's Create, or from a board of bells in Pitch's Create, opens in the Lanes style with nothing
pressed (`docs/cohesion.md`, "The three lanes are where a video starts"). The rule has three parts, each with its own
tests.

**The rule itself** is five functions with no page in them (`src/teach/board-lanes.ts`), tested in
`test/unit/board-lanes.test.ts`:
- `boardLanes`: a board of bells as the stave writes it and as the lanes card it, in either style; why not, in the
  stave's own words, for a key the stave does not write and for a note that lies off it; why not for a note with no
  bell;
- `lanesStart`: the app's own style in the lanes, nothing else of it changed, a new one each time;
- `boardInLanes`: yes for bells the stave can write, with nothing to say; no, with the Style panel's reason, for bells
  it cannot; no, with nothing to say, for hand signs, written note cards and a board with no pitches;
- `styleAgain`: a video on the conveyor that is owed the lanes goes into them once they can show its board, and
  nothing else of its style changes; owed Lanes grid, it goes into Lanes grid; a conveyor owed nothing is kept; one
  owed them stays where they still cannot show it; one with a round or a canon set up on it is kept though it is owed
  them (and the marks a round or a canon would use, with neither switched on, change nothing); any other style is kept
  whatever is owed (twenty-four cases);
- `lanesBook`: what a video is owed once it is made, and what its making did. First made, it is owed Lanes where there
  is a reason they cannot show its board and nothing otherwise, whatever the video before was owed. In a lanes style
  they can no longer show, it went, and is owed the style it was in. On the conveyor and owed them: it came, where the
  page shows it in them; it is owed what it was, where they still cannot show it; and where they could and it is on
  the conveyor still, it is owed nothing more and "came" is not said. Any other style, and a conveyor owed nothing:
  nothing owed, nothing said. And over every combination it can be asked with (243), a video is owed the lanes only
  while they cannot show its board.

**What the compilers make** (`test/unit/compile-stave.test.ts`, `compile-pitch-board.test.ts`, `compile-board.test.ts`, and of a
video made again `compile-again.test.ts`, told with the card pictures above):
- a tune's video starts in the lanes, and the compiler says the lanes can show it;
- a board of bells starts in the lanes in every key the stave writes and on the conveyor in every other; hand signs
  and written note cards on the conveyor; a rhythm board on the conveyor, with nothing to say of the lanes;
- made again, a board keeps the style given (Spotlight, the conveyor, the grid), also where it was owed the lanes and
  another style was chosen since; a conveyor owed the lanes goes into them in a key the stave writes, and stays in one
  it does not; left unsaid, nothing is owed; hand signs are never moved;
- the compiler's own answer: yes; no with the reason, word for word, for bells in E flat; no with nothing to say for
  hand signs; and a video in lanes carried into E flat keeps "lanes" in what is made (the page shows what it can).

**The page** is `test/e2e/notation-lanes-start.spec.ts` (`@lanes`, 28 tests, at 1280 x 720 but where another size is named):
- a tune and a board of bells open in the lanes: the style, a frame drawn in them before anything is pressed, Undo
  with nothing to take back, the two lanes the first of the styles (for a tune, then the sheet, the other five not
  offered; for bells, all eight offered), the Lanes button the active one, and the file saved saying Lanes;
- hand signs, written note cards and rhythm cards open on the conveyor: the style, a frame not drawn in the lanes,
  nothing to undo, the styles in the page's own order with the lanes not shown, and no note about them;
- for a board of bells, with the styles opened as a person opens them: Lanes and Lanes grid first in the page, side by
  side at the top left, in sight with nothing scrolled, no other style above them or before them in their row; and
  Lanes grid picked by the keyboard and undone by the keyboard leaves the focus on its button (Undo brings the buttons
  in step with the style, and they are moved only when they are out of place, since a button moved in the page loses
  the focus);
- bells in E flat: the lanes greyed and last, where the page has them, with the note; in F, first again and offered;
- a tempo changed while the key's change is still being made (the first making held part of the way through, as
  KD98's tests hold one), out of the lanes and then into them: once both are made the Audio panel's line still says
  what the key did; a later change puts the line away; the panel shut and opened again has put it away too, and the
  video is owed the lanes all the same; and the conveyor picked straight after the lanes come back is kept;
- a video opened from a file over the one it was saved from, which was owed the lanes and had its line showing: it
  opens on the conveyor with the line put away and nothing said of the lanes, stays there in F, and has the lanes
  first among its styles and one pick away;
- a style picked is kept when the audio is changed (a tune as its sheet at a new tempo; bells in Spotlight at a new
  tempo and key); back at the board and made afresh, the video starts in the lanes; made afresh in E flat with the
  line of the video before still showing, it is on the conveyor with the line put away, and F brings the lanes.

In `notation-lanes.spec.ts` the tests of a board of bells say the rest: a new board opens in the lanes and Lanes
pressed again is no pick; a key the stave does not write takes the lanes and the Audio panel's line (a status, so read
out as it changes) says so with the reason, word for word, the whole line in sight under the Key with nothing
scrolled; a key it writes brings them and that is said; the next change puts the line away, hidden and empty; and
Spotlight chosen, or the conveyor chosen, is kept through such a key and out of it with nothing said. A board first
made in a key the stave does not write (the key kept on the device) opens on the conveyor with nothing to undo and
nothing said, and goes into the lanes in F.

Five more are for what a review found before the work was merged (23 December 2026):
- Lanes grid, then E flat, then a new tempo, then F: the video is in Lanes grid again, its button the active one, and
  the file saved says Lanes grid;
- E flat, then a round switched on, on the conveyor, then F: the video is on the conveyor still with its round, a
  frame of it is not drawn in the lanes, nothing is said of the lanes, and they are first among its styles and
  offered; with the round switched off again, a new tempo leaves it on the conveyor;
- the panel shut while a key's change is still being made, so the line is written with the panel shut: opened with
  nothing picked, the line is there, for a video gone out of the lanes and for one come into them; with the conveyor
  picked after it came, or Spotlight picked after it went, the line is put away, hidden and empty;
- the quarter of a second a change waits is held by the test (it is the only wait of that length the app has), so the
  order is exact: the key's video is being made, the tempo is changed, the key's video is made and its line shown,
  the tempo is moved again, and only then does its wait end. The line is still there once the tempo is made; a change
  of its own after that puts it away;
- a tempo changed and Back pressed, and the change's wait ended with the board on show: no video is begun (no song is
  decoded), the board is still on show a second later, the video left behind is as it was, a save does not wait, and
  the next video made from the board has the tempo, on the panel too.

Three tests are of the tempo's field in the Audio panel, at 1280 x 720, 390 x 800 and 320 x 640: the number stands
a field's gap after the word Tempo and level with it, the slider is under the two and as wide as the field, the field
is 48 px tall, the page is written as it was (the word, the slider, the number that describes it), and the number
changes where it stands when the slider is moved. At 320 px a number of three figures goes under the word.

KD113's six tests (it is mended) are of the Audio panel after a change of key. At 1280 x 720, 1366 x 650, 1280 x 600
and 1024 x 768 the panel holds more than it shows: "The audio is ready." is in sight beside the panel's name with
nothing scrolled; the row it is in reaches the panel's own edges, with the panel's ground, its top corners and a line
along its foot; scrolled to the panel's end the row has not moved, the line is still in sight and the row is on top of
what scrolls under it, as it is at every place the panel can be scrolled to (tried every 3 px); each setting reached
by Shift+Tab going back up the panel is clear of the row; and the longest thing the line says goes under the name, in
sight, with the row no taller than the 116 px the keyboard is kept clear by. At 768 x 1024 and 390 x 800, where the
page scrolls, the row is a row like any other and the line is in sight, 79 px above the Key, with the Key in the
middle of the screen.

KD115's five tests (it is mended) are of the steady beat's box at 1280 x 720, 1024 x 768, 768 x 1024, 390 x 800 and
320 x 640: its row is 44 px tall or more, its words start beside it and are level with it, on one line or two as the
size has room for, inside the row; every setting of the panel that is pressed is 44 px tall or more; and a press in
the corner of the row, well clear of the box, unticks it.

The last two tests of the file are expected to fail. KD114's two hold a video part of the way through being made
again: Back pressed and a card placed meanwhile
(the board should stay on show with the card: the video opens again and the card is gone), and Spotlight picked
meanwhile (it should be the video's style once made: the video is in lanes again). Each was run once as a plain test
to see it fail on the check that states the defect, and not on a wait.

The first run of every one of these tests passed, which proves nothing, so the code was then broken on purpose, one
line at a time, to see each test fail:
- 15 breaks of the rule and the compilers, all caught by the unit tests;
- 30 breaks of the page, 25 caught, each by a failing check and none by a failed build or a timeout. Of the five not
  caught: one showed lines that did nothing, which were taken out (a new video already puts the line away, as any
  project opening does); one showed two flags that could contradict each other, which are now one value; one showed
  that the tests could not tell a hidden line from an empty one, and they now read the line's own `hidden`; and two
  change nothing a person can see (hand signs started in the lanes by the compiler are put on the conveyor by the
  page, which asks again; and the page hands over a video's settings only from the video's own screen);
- 10 more after those changes, all caught; and one that moves the lanes' line to the foot of the panel, caught by the
  check that the whole line is in sight;
- 22 of what was changed after the review, 20 caught: 19 by a failing check, and one by a save that waited for ever
  (the wait a video not being made was left holding), which is a test that runs out of time. Of the two not caught:
  one showed a line that did nothing, which was taken out (the mark of a change made during a making is worked out
  afresh at each change, so it need not be cleared); and one changes nothing a test can see ("came" is read from the
  style the page shows and not from the project made, and for every board made again the two are the same).

An earlier round of six, before the line had a place of its own, caught five; the sixth showed that the test of the
focus pressed a button where nothing brings the buttons in step. It now undoes the pick by the keyboard, which does.

Not tested: a person's judgement of three lanes as a first view; a screen reader on the Audio panel's new line;
a person who, in a key the stave does not write, picks another style and then the conveyor again between two changes
to the audio (the page sees the style only when the video is made again, so it reads that conveyor as owed the lanes);
and a canon on the conveyor in a browser (a round is; the canon is in the rule's unit tests).

## One piece, several parts: the arrangement

The lanes have two uses (the owner, 27 December 2026): one phrase in three representations, tested in the three
sections above; and one piece of several independent parts, each lane a different part (`docs/cohesion.md`, "One
piece, several parts"). The second is an arrangement. So far it is the arrangement itself and nothing on a page, so
its tests are unit tests: no browser test changed, and none is added.

`test/unit/arrangement.test.ts` tests what an arrangement is (`src/music/arrangement.ts`), with its parts written
out, no board and no sound:

| What | How it is checked |
|---|---|
| A file's arrangement is checked whole | Every field of the piece and of each part refused where it is wrong, with the place said (`parts[1].music.definition.events[0].degree`). A part's music is checked as a rhythm or a tune is. A list with a hole in it is refused, not read past |
| A rhythm is given no tonic | A rhythm that says it has a key, a tonic or the stave is refused, each in words |
| A part written in bars keeps them | Refused in a piece with no time, in a piece of another time, and coming in off a bar line. A board of cards, which has no bars, comes in on any beat of a piece in three |
| A piece has an end | A piece of ostinatos alone is refused; so is an ostinato that comes in after the end; so is a piece longer than five minutes, to the beat |
| A shorter part does not repeat unless that was chosen | The same drum pattern under the same tune three ways: once (finished), silent (resting to the end) and ostinato (again from the next beat), beat by beat |
| Parts come in and finish at different points | Three parts, each waiting, playing, resting or ended on each of twelve beats |
| An ostinato stops where the piece does | Three beats under eight: two passes and two beats of a third, the last note cut to the beat left, a sound that would fall after the end left out, and the part's own music unchanged |
| The beat | A click on every beat, the count-in first; the first beat of each bar accented from the piece's first beat, in 4 and in 3 and after a count-in of three; none accented where the piece has no time |
| Nothing drifts | A triplet against two even sounds, each exact, struck on the same instant on every beat. After two hundred beats at 0.4 seconds a beat, two parts of different lengths are on the same instant, and a sum of 0.4s is shown not to be |
| What is heard | Each part's level; muted; solo, also with a muted part marked; one part by name, muted or not; all but one, whatever is marked solo |
| What a teacher is told | Tunes in two keys, each named, and nothing moved; nothing for the same key an octave apart, for a rhythm, or for written pitches; an ostinato part of the way through at the end, or never once through; a piece that goes on to the end of its bar; a count-in that is not whole bars, as it will be counted |
| A piece in bars is whole bars long | Its length, each part's state and the beat's clicks in the last bar; an ostinato's room counted from where it comes in; the longest a piece may be, to the bar line. A part written in bars that is not whole bars long is refused, and so is a rhythm that says it is written in bars in a piece of another time |
| Where a part lies | `placementOf`: the beat it comes in on, the beat it has finished by, each beat it starts again on; for a part that plays once, repeats, or rests to the end |
| What a file may hold | A name of 60 letters and not 61, an id of 64, a title of 120, a voice of 40; a date that is one (not the thirtieth of February); minus nought; a file's name; written pitches filed under 60 and nowhere else; a name in "hear" that is no part's |

`test/unit/arrangement-parts.test.ts` makes three boards as the three sections make them, through the same
compilers (`compileBoard`, `staveMusicOf`), freezes them so that a write to one throws, and brings them together
(`src/teach/arrangement.ts`): a drum pattern of syllable cards as an ostinato, the release fixture written on the
stave, and two bells coming in at the second bar.

| What | How it is checked |
|---|---|
| A board is brought in as what it was made as | Each of the six sets of cards and a tune written on the stave: rhythm or tune, in bars or not, and what its tonic is |
| It is a copy, and the board is not touched | The part's music equals the board's and is no part of it, down to an event. The copy is written on; the board is as it was. The three boards' text is compared with their text before anything was done, again at the end of the file |
| Where it came from | What it was, what it was called, and a digest. The digest is the same for the same board made again and for its keys in any order, and another for each of seven changes to the board and for a change to how a stave shows its notes |
| Each lane lights its own events | Beat by beat, what each of the three lanes lights: the drum's card, the tune's note, the bells' card or rest. Each is the event of its own part that is sounding, by name and by pass. Then by the lanes' own rule for the card that is ringed (`placedOn`, `stateOf`, `src/lanes/draw.ts`): on every beat it rings exactly that card |
| A note held over a bar line sounds once | The tune strikes nothing on the first beat of its second bar |
| A part sounds exactly as its own board does | The tune against its board's own sounds at the piece's tempo, sample for sample, and against the tune a tone lower, which differs. The bells a bar later, on their own sound and in their own key. The ostinato against its board played twice through on the clap, whose four variants take turns. A held note on the organ, held as long as its card says |
| The piece is its parts added together | The three parts each alone add up to the piece; all but the bells is the drum and the tune |
| Levels | Half as loud is half the level, for a rhythm and for a tune; muted; solo; no beat where it is off; the track runs until the last bell has rung out |
| The mix | Untouched where the sounds stay under the ceiling. Six organs together pass it: the mix comes down by one number to the ceiling and every sample is the unmixed sample times that number |
| One level for the piece | The number is the same with a part muted, marked solo, turned down, heard alone, left out, and with the beat off; five of six organs are five sixths as loud as the six. The whole piece's own mix is never held, to the last bit, in four pieces whose peak times their number is one bit over. Two hand drums and two xylophones without the beat are held, by the number the test works out from the sounds |
| Each sound worked out once | A sound struck twice is one sound, in one part and across parts; two lengths of one pitch on the organ are two. `addHits` gives the samples `mixHits` gives. A mixer made once gives the mixes `mixOf` gives |
| A part is not its lane | A tune as syllables and as bells is exactly what the lanes of that tune show (`lanesOf`); in G it is G that is do. A board of bells on the stave is the stave's own reading of the board (`boardOnStave`), free in a piece with no time, in the piece's bars in a piece with them. Written pitches have their own cards and no bells. Cards that have no card for a sound, or are not for the music, say so in words |
| Shorter than the piece, in its lane | Once: nothing after. Silent: a rest on each beat left, which is no event of its music. Ostinato: again, the last card cut to the beat left. The same on the stave |
| The piece kept as text | It comes back equal, gives the same text again, the same lanes, and the same sound to the last sample |

Deliberate faults, one at a time, each against these two files.

- **Before an independent reading, 56.** Forty-nine failed a test at once. Seven did not, and each showed a check
  that was missing: all but one part with another marked solo; a rhythm part that was the board's own music; a tune's
  level; a held note's length; whether a board on the stave shows its pitches; the track's end; a rest of several
  beats. Each check was added and the seven were tried again: all caught, each by a failed expectation.
- **The reader's own forty** (28 December). Thirty-four of them passed the tests above, which is why the tables
  have the rows they now have. Against the mended code and its tests: thirty-six still fit the code, and all
  thirty-six fail a test. The other four had nothing left to be put into; three were made again and are caught.
- **Thirty-four new ones in the mended code.** Thirty-two failed a test at once. One of the two that did not showed
  a missing test (two lengths of one pitch on a held sound). The other, that a mix that would still clip is not held,
  passed because no test reached that number; looking for a piece that does found that the whole piece's own mix was
  held by 0.9999999999999999, a rounding of one bit. That is mended, a real piece that needs the number is a test,
  and both faults are caught.

**Not tested here:** anything on a page, since there is none; a saved file; a video; how long a mix takes (measured
once by hand: fifteen parts over five minutes, a second and a half to make ready and a tenth of a second a mix; no
test keeps a time). The lanes' drawing was looked at once, in a scratch page, with this piece in it; no test keeps
that picture.

## The telemetry workflow

`.github/workflows/telemetry.yml` scores the repository once a day with the OpenSSF criticality_score tool and keeps
each reading on the branch `telemetry` (`docs/openssf-baseline.md` says what a reading holds and how a score follows
from its signals). Its two programs are written inside the workflow file. `test/unit/telemetry-workflow.test.ts` takes
them out of the file and runs them as the workflow does, with Python, on what the tool really printed in the first two
readings. Nothing is asked of GitHub, and the tool itself is never run. Where Python is missing the tests that need it
are skipped, and say so.

- **Reading what the tool printed:** the score as printed, every signal by name and in order, and what the program says
  it was built from. A signal not met before is kept if its name and value are of the known kinds.
- **What it refuses, each for its own reason:** no score; a score that is not a number or is outside 0 to 1; a line that
  is not a name and a value; a name that is not a signal's; a name printed twice; a value that could be read as a
  command or as a line of a workflow; more lines than a reading has; a program built from another release or another
  module, or one that does not say.
- **Adding a reading:** the score goes to the widget's file, whose earlier readings and whose form are left as they
  were; the whole reading goes beside it; the next is added after it and none is rewritten; both files are started on a
  branch that has neither.
- **What that refuses, leaving every file as it was:** a score not in the form it is handed on in; signals that are not
  JSON, not names and values, or not of the known kinds; a score and signals that disagree; a build of another release,
  or one that says less or more than it should; readings kept so far that are not a list.
- **The file itself:** the tool runs only where the token can only read; the job that can write uses no action and runs
  nothing downloaded; the tool is asked for at one fixed release; the other job's values are handed on as values, never
  written into a script; both files of a reading are pushed together.

## What the app asks of the network

`test/e2e/network-trace.spec.ts` (`@build`, `@trace`) records every request the production build makes and judges it
(`docs/network-trace.md` says what that shows and what it does not). The build is made as `npm run build` makes it and
served from disk under an address of its own, as `build.spec.ts` serves it; a request to any other address is refused
and counted; and the pages are driven through their own controls, the build having no test hook. The files brought in
are the generated fixtures under names made for the test, with a made-up title for the song.

- every page walked: the start menu and each section (reached by the pages' own links, since a test does not load
  the root page by hand), Resources' three lists and eight of its activity pages (a round begun where there is one),
  the six Create pages, See Song and its help;
- a board of cards: made in Pitch's Create, its video made, the Full video and the project file saved;
- a whole See Song job: a PDF board and two recordings brought in, the board read, ordered by its own reading order,
  timed by seventeen taps with the recording's clock put where each falls, and the Full and Backing videos, the project
  file, the package and the manifest saved;
- three pictures brought in as a board's pages, and that package opened again with Load.

In each: every request is to the build's own address, a GET with no body; no socket and no service worker; the only
path asked under `/_vercel/` is the host's page-view script (answered here with nothing); no request names a file, the
mark the made-up names share or the song's title, as written or as an address writes it; no request's body holds
sixty-four bytes in a row of a file brought in or made; and no page throws. The project file saved is read for the
title, so the search for the title is a search for something that exists.

The checks pass when nothing is seen, so a fifth test makes the requests they must catch (a post with a file's name and
bytes, a request to another address with the title in it, a beacon) and expects each caught by the check meant for it.
Seven leaks put into the app on purpose, one at a time, each failed the test: a file's name sent to the host; a file's
bytes posted; the title sent to another address; a picture asked of another address; a second script asked of the
host; a stylesheet asked of another address; and a file's name in the address of a picture asked of the site itself,
which only the search for names can catch.

`TRACE_OUT=<a folder>` writes each walk's requests there as a file: host, path, method, kind and bytes.

Not walked: bringing in a video and rebuilding a board from it, rounds and canons, staged videos, a board's PDF, and
what happens when something fails. Not traced: any browser but Chromium, and the live site (one look at it, on one
day, is in `docs/network-trace.md`; no test asks anything of the live site).

## Rhythm: the tapping activities

`test/unit/exercises.test.ts` tests the timing without a browser, in `src/exercises/rhythm-time.ts`:
- each card's sounds and how long each lasts (a long note fills its beats);
- taps matched to sounds: on time, early, late, short (a long note let go too soon), missed and extra;
- no tap counted for two sounds; count-in taps not counted;
- the owner's rule: a tap within a tenth of a beat either side (90% accurate) is on the beat for full points; further
  off, up to half way to the next sound, it is early or late for half;
- the device delay worked out from taps along with clicks;
- the takes' clicks (a level can take the click away) and the echo's call and response;
- a hummed long note sounding through its beats where a clap does not;
- every pattern exactly its level's length in beats, with a rest at most every four beats;
- the tap settings read back within their bounds.

`test/e2e/rhythm-activities.spec.ts` (`@resources`) drives the page with taps injected at known times through the test
hook, because a test machine cannot keep real taps steady:
- Keep the beat: the count-in, the beats lighting in time, all on time, early and late marked, extra taps costing, and Try
  again counting as help;
- Tap the rhythm: its start saying what to do in two sentences; the rhythm heard first with its cards lit and shown,
  then tapped; a silent beat not tapped; each card marked; hearing it first not counted as help;
- long notes held, or marked short;
- Echo it back: the cards hidden until it is tapped back;
- the count-in where it is longer than the pattern (Echo it back's two-beat level, and a listening round's two cards):
  "1" in yellow and "2" in orange on the status line on its last two beats, each with its dot in that colour, then
  the line back to what it said (a listening round's message too, when it is heard again after a wrong answer); the
  line keeping its height, so nothing below moves; a four-beat pattern keeping its count-in with no numbers. What each
  beat sounds (a woodblock, or the click) is `test/unit/exercises.test.ts`;
- real pointer and space-bar presses counted once each;
- the tap-timing check: a delay kept, then real-clock taps that late judged on time;
- long notes and the rest in the listening activities;
- every tapping screen, the settings and the check fitting without scrolling at three sizes.

## The Ensemble page

One piece of several parts on a page of its own (`ensemble/`, `src/ensemble/`; `docs/cohesion.md`, "Ensemble, stage
1", "Ensemble, stage 2" and "Ensemble, stage 3", both parts). Stage 1 is the layout and the timeline; stage 2 places
a part where it lies and plays the piece; stage 3's first part saves a piece, opens it and keeps it on the device.
Nothing is made into a video yet, so nothing here tests that. What is worth trusting is tested with no page: where things are drawn, on a context that records; every
change to a piece, as a step; the example piece, beat by beat. The browser tests then check that the page shows it,
says it, and keeps every lane's beats under the same numbers.

The piece most of these run on was the example an empty page offered until 31 December 2026
(`src/teach/arrangement-demo.ts`), and is the fixture the owner set (28 December 2026): eight beats in two bars of four; a
drum's four beats repeat exactly once; fruit finish after beat four; bells wait until beat five; a tune's note struck on
beat four is held over the bar line. The tests open it by the Example tile, as before: their `example` helper first calls
the test hook's `fixture`, which tells the page that the tile opens this piece. A built page has no hook, and `build.spec.ts`
checks that it has no such piece either.

**The example a teacher is offered is a song** (`src/teach/arrangement-song.ts`): "Mama don't allow", sixteen bars of
four at 72, for five groups. `test/unit/arrangement-song.test.ts` (26, six of them of its sound, below) holds what it is: the model takes it; its melody
is the one that is sung, beside a second writing-out of it beat by beat; the boards of its other four parts are the
boards Create makes from the same cards and notes; its tunes are all in C, so nothing is found against it and no key is
offered; where each part lies (the melody, its long notes and the chords twice, the claps in the first verse, the stamps
in the second); what each is doing in state, in words and in sound (each note of the melody on its own quarter of the
beat, one held over a beat struck once; two claps in bars two, four and eight and nowhere else, never in a beat that is
sung in; the melody louder than all the other parts together in the beats it sounds in, but for the short last note of
two lines; sixty-eight clicks); what its lanes hold; that its file reads back as it was written; and that the tests'
piece is as it was. Seventeen browser tests in `ensemble.spec.ts` ("the example is a song") are run on what the tile opens
with no hook called: the five groups by name, the tempo, the length and what is told; beat by beat to the second verse;
that it is given whole to be heard, a count-in and sixty-four beats, five sixths of a second apart; that it is drawn no
smaller than its semiquavers can be told apart at, and smaller once the melody is taken out; that the melody's settings
offer the stave and no cards, and that heard alone it sounds in the beats it sings in and is silent in the others; on
phones 390 and 320 wide, no sideways scroll and each lane's name whole on one line; and saved, then opened on an empty
page, the same piece. Nine of them look under the handle of the part that is chosen, in a picture with three dots to a
pixel: the melody's, on a computer and on a phone, at four sizes and with a pointer on it, hides no part of its first note
and is pressed over the whole height of its lane; nor does the handle of a tune that begins, as small as it goes, with a
low note, a high one, a dotted quaver, a flat, a sharp or a short rest hide any of that, though each has something there
for one as tall as the lane to hide; and one that begins with a crotchet has a handle as tall as its lane.

Three more, among the rehearsal's, are on what a longer piece brings. Play is pressed, and the page is kept at that press
for a second and a half, as a slow device is by the making of the sound. It is pressed again meanwhile, with the mouse,
a finger or Enter. The piece plays, and the next press pauses it. All three failed on the page as it was: the second press
was taken for Pause, and nothing played.

**The sound, worked out before Play.** What a piece sounds like is worked out a step at a time from the moment it is on
show (`src/ensemble/ahead.ts`), and three files hold it.
- `test/unit/arrangement-song.test.ts`, "the song's sound, made a step at a time" (6 of its 26 tests): the song has 23
  different sounds, the organ's alone one for each length; made in steps it is, to the last bit, what it is made at once,
  with how much is done only growing and no step a twentieth of it; after a change only the sounds that are new to it are
  worked out (none for another name, another loudness or a part taken out, the organ's five for another tempo), and it is
  what it would be made anew; a change part of the way through has the sounds that were done; and no sound is to be had
  before the whole of it is, or a quick change would leave a gap in it. `test/unit/tune-sounds.test.ts` holds that each
  sound says rightly of itself whether it lasts as long as its note.
- `test/unit/ensemble-ahead.test.ts` (12) is when that is done, with no page. The test gives each turn itself, by a clock of
  its own. The work is done in turns while the page has nothing else to do, and then no more is asked for. No step is begun
  once a turn's time is up, which is short while nobody waits and longer once Play does. A change begins it again with what
  there is, and a turn asked for before it does nothing. Play waits for the rest and is told how much is done, goes once,
  for the piece as it is by then, and not at all once it is taken back. What cannot wait is finished there and then. A part
  on a sound that this version has not got holds nothing up, and why is said when it is asked for.
- `test/e2e/ensemble-play.spec.ts` (16 browser tests; the first also runs in Firefox and WebKit) is the page. Each turn the
  page asks for is kept until the test lets it go, and is as many steps long on any computer, so nothing here hangs on how
  long the work takes. With the sound there, the piece begins in the press itself. It is worked out without being asked
  for, again after a change, and not for what is only looked at. Pressed before it is there, Play says Pause and its card
  fills: read off a picture of the card at each turn, with the pointer left on it, the yellow only grows from the left, from
  nothing to more than half (in forced colours too), and it fills for as long as Play waits and no longer. Nothing plays
  meanwhile. Then the count-in begins and the card is as it was. A reader is told that the sound is on its way where that
  takes longer than 0.7 seconds, and not before. The browser's audio is asked for in the press itself, and the piece is
  played on it. Pressed again, the press is taken back: nothing plays when the sound comes, and the next press plays at
  once. So it is with New, Export, Undo to an empty page and the question on leaving. A double press, by the mouse and by a
  finger, with the sound there and not, is one press. A tempo, a beat and "This part alone" chosen meanwhile are what is
  heard, given once.

The `played` helper of `ensemble.spec.ts`, which reads what was last given to be heard, waits first until Play is not
waiting for its sound.

**Faults put in one at a time.** 51: 28 for the unit tests to catch, and 23 for the browser's (five of those in what the
three below mended). Three got through at first, each because of a test that did not look where it said it did:
- a sound that other sounds could share before the whole of it was there: the test looked only once everything was made;
- Play's card, still filling once the piece played: the test looked at the card only while Play waited;
- a reader told of the wait at once: the test let one turn go before it looked, and it was a turn that did nothing.

Each test looks there now, and every one of the 51 is caught.

**Three faults an automated reading found**, each with a test that failed on the page as it was. A tab that is behind the
other is not loaded again with a name half typed in it, which is there still and is taken once it is finished
(`ensemble-edit.spec.ts`). On a part's own page, the browser asks straight after a yes to Clear's question, and not after a
yes to leaving (there too). A saved piece given to an empty page is read once: read, it is open, and let go of by Undo before
that, it does not open after all (`ensemble-saved.spec.ts`).

**A fourth was found by the browser stopping.** One run of the browser tests ended with "Page crashed", in the test of a
part that is open in one tab while another is sent from a Create page. Run again, the test passed 284 times of 285.
`DEBUG=pw:browser` shows what the browser prints, the addresses it stopped at among it: by the names round them, it was
letting go of a test tool's hold on a page that was being replaced. The page had been sent for twice, 2 ms apart, and that
was the app's doing: a tab that is behind asked to be loaded on both of the browser's two signs that it is come back to. A
test counts what it asks for now (`ensemble-edit.spec.ts`), and failed on the page as it was. The same journey over and
over, on both builds: 6 stops in 54 before, none in 174 after.

**A beat of several notes.** `test/unit/broken-beats.test.ts` (14) has the rules: what such a tune is, and each thing
that is refused in one, where it is; that a saved board's music is not one; where its notes fall and how long each
sounds, and at which pitch, a flat one too; where the piece ends part of the way through one; that it is shown on the
stave and by no cards, and what is said of it; its tonic put somewhere else; and which kind of piece holds one.
`test/unit/stave-broken.test.ts` (46) has the drawing. Four tunes, the song's melody among them and three made to be
hard (flats, naturals and sharps on neighbours; silences on every quarter; the highest and the lowest notes together),
are drawn in boxes 58, 74, 112 and 190 wide, and of every beat it is asked that all of it is inside its box and none of
it on anything else. Then what each beat is written as; which heads the beams join; stems, flags and dots; ties, over
the end of a page too; which notes a flat, a natural or a sharp stands before, in three keys; the pitches under the
notes; and what is painted. Both use `test/unit/broken-tunes.ts`, which writes such a tune as text. That the page's
lanes have it is `lanes-parts.test.ts`'s.

**Faults put in one at a time.** Forty-two in the rules, the drawing and the song: thirty-eight were caught at first,
and four got through (a tune's broken beats not counted in how long it runs, a note that needs two flats written with
one, a beam out of the foot of the box, a flat that lasts for the rest of the tune), each caught by a check added for
it. Then five in the lanes and the balance: two were caught and three got through, all three the link between this
drawing and the page's lanes, without which the melody would have gone from the page with every test passing.
`lanes-parts.test.ts` holds that now (two tests: what is on the melody's lane, counted; and that a tune and a rhythm on
a line divide a beat at one place). The first form of the second of those passed with two of the faults in, since it
measured across two pictures with different key signatures; it measures from the middle of the beat's own box. And seven
in the page (three ways of being drawn smaller than it can be read, Smaller not saying that it has nothing left to do,
what is told leaving the melody out, the song without its melody, and the melody silent): all seven were caught by the
song's browser tests. Then twenty in where a handle ends (the height of a flat, a natural, a sharp or a rest left out; the
last of the beat taken for the first; the piece's first beat for the part's; a handle over the first note, as it was; one
pressed over half its lane). The twelve run on the unit tests were caught. Of the eight run on the browser's, three got
through at first: the short rest, the sharp, and a tune that begins with a crotchet. The first two were too thin to be
seen in a picture with one dot to a pixel, and nothing asked about the third. All eight are caught now.

`test/unit/lanes-parts.test.ts` (180 tests) tests the lanes of a piece (`partsGeometry`, `drawParts`). The context it
draws on records every call with the state it was made in (`test/unit/recording-context.ts`, shared with the three
lanes' own tests):

| What | How it is checked |
|---|---|
| Cards over a stave over cards are placed as a tune's three lanes are | Every measure of the two layouts compared, for each of four times and five keys at three frame sizes: the scale, the line, each lane's place, each label, each card's row |
| What differs follows from what the lanes are | No stave: no room for a clef, and wider columns. Staves in two keys: the same boxes, after the wider key signature. Three lanes or fewer: a third of the frame each, in its middle; more: lower, with smaller cards. A page holds whole bars |
| A card is never larger than its lane leaves it | Columns wider than a lane is high, at three lane heights: the card's ring, and a tie under tied cards, stay inside the lane |
| A timeline gives back the column it was sized for | Six shapes of piece, columns 36 to 160 wide, lanes 96 to 150 high, 1 to 33 beats: the frame sized for a column has that column in every lane, and its height is the ruler and the lanes |
| A place across the frame is the beat whose column it is in | Each column's own middle, each gap's two sides, before the first column and after the last |
| The ruler | Each beat's number over its own column's middle and each bar named over its first beat, at eight beats shown from before the first to after the last; the beat now picked out; with no bars, numbers in the middle and no bar named. A line longer than the piece numbers the piece's beats and no more |
| One playhead | One rectangle, from one beat's boundary to the next, from under the ruler to the foot of the last lane; none before the first beat; the stave's own box lit on that beat and no card lane's. Over the paper of a stave whose part waits or has finished it is drawn again, inside the paper's corners, since the paper would cover it. On a video's page of one or two lanes it starts where the lanes do |
| The lines through the lanes | A line at the bar line where the stave's own is; fainter lines between the other beats; a double line where the piece ends. All under the music |
| Each state as what it is | Waiting: the muted ground to the beat it comes in on, fine lines right across it and nowhere else, a line and a flag on the entry beat, and no card and no rest. Finished: the dimmed ground, dimmer than a lane that plays or waits, and nothing drawn. Repeating: the double line and "2nd", "3rd", "4th". A rest of its own music: its rest card |
| A wait is counted up, never down, from where the bar starts | The owner, 28 December 2026, on a picture of a lane counted "4 3 2 1": never down, but from the bar's start up to its length. A bar's wait reads 1, 2, 3, 4 from left to right, each number over its own beat, and the number on the beat now is the strong one; in three, 1, 2, 3. Drawn: two bars of waiting are both counted, neither left blank; a part in on the second beat of the second bar reads 1, 2, 3, 4, 1 and not a count that begins on a two; a piece with no bars has each beat's number in the piece and no bar of four made up; a page a part waits all through is counted all through, and the page it comes in on has no count. The rule by itself (`countOn`), for every time from none to six and every entry up to beat twenty: every beat of the wait is counted; a count is one more than the one before or is a one; a one is on a bar's first beat and nowhere else; no count passes the bar's length; a beat that is no beat of the wait has none |
| A stave whose part waits or has finished | Its paper veiled to the entry beat, no rest written there, no box lit. Finished: its paper veiled from its last beat, and the rest of its bar left empty, with no rest written after a part that stops ("Part finished: dimmed empty space"), while a part that rests to the end has its rests. A part that comes in part-way through a bar has the rests of its own beats and none before them |
| Zoom and size | The same twelve cards under the same numbers at four sizes, each inside the lines either side of its beat, and the stave's boxes under the same numbers |
| A page of a video | The same lanes with their names and pictures and no ruler; a longer piece paged in whole bars, with the piece's end where it falls. A part that comes in or starts again on a page's first beat is marked on that page, at its first column's edge. A long name fits its label |
| A timeline is not a page | A piece with no bars is one line as long as it is, with its cards uncut: a note held over what would be a page's end is one card of four beats, and the pictures loaded for it are the timeline's cards, which are not a video page's |
| A card's length | On the cards that carry it in a corner (Notation's), at the top right; on the others, where it was |
| Colours | The four lane colours start again at the fifth lane; the lit box is the sheet's over colours where a stave has its notes in colours |
| A rhythm on one line | A group of its own (14 tests; the owner, 29 December 2026): its paper and its columns are the stave's; its box is lit as a stave's is; what waits and what has finished is veiled as a stave's is, with nothing written there; what it is played on is written once under it, at the left of what is in sight while any of its paper is, inside that paper and over what lies there, and smaller only where the whole drawing is narrower than the name; the notes of every line in a frame are one size, that of the fullest beat; a beat that two lines both divide begins at one place in both; the mark where it starts again never runs through its first note, at seven widths of column; and where a piece with no bars ends, the double line is drawn on its paper too |
| A tune with beats of several notes is on its lane whole | The song's melody through `laneScene`, counted: a head for each note and for each it is held on into, 43 pieces of beam, 5 flags and 6 rests to a verse, a tie at each held beat, a flat before each note that needs one. A tune over a rhythm on a line, each with two quavers or four semiquavers in one beat: they begin at one place in it, and every head is one size |

`test/unit/rhythm-line.test.ts` (24) holds what is written on that line (`src/notation/rhythm-line.ts`): which beats can be
written and as what, every rhythm card the app has among them, and that no other is guessed at; how large the notes are;
where each head, stem, beam, dot, tie, rest, bar line and the clef goes; and what is painted for them. The page is
`test/e2e/rhythm-line.spec.ts` (`@rhythm-line`, 17 tests): on a computer and on a phone, one line where a tune has five, the
name under it following the part's Sound, in sight as the example's lanes are scrolled to their end, and none of its
letters under the handle of a part that is chosen, with each of the five sounds, nor any ink of a note, with five kinds of
first beat and the lanes as small as they go; on an ordinary screen, one dot to a pixel, at four window
sizes, the line as one dark row and no soft one beside it; "Shown as" putting a rhythm in its cards and back, a step each
way; a board of syllables coming in on a line and one of fruit in its characters; and a piece kept from before a line was
offered opening as it was left, still one an older copy of the app can read until a rhythm is put on a line.
Twenty-six deliberate faults were put into the line, one at a time, twenty in how it is written, drawn and saved and six on
its page. Twenty-four were caught at once and one more once the file that holds it was run; the last, the mark drawn
through a note, led to the check of it.

`test/unit/arrangement-edit.test.ts` (72) tests the steps (`src/teach/arrangement-edit.ts`), on boards made as
Create makes them:

| What | How it is checked |
|---|---|
| Bringing a board in | The first starts the piece at its tempo, count-in and beat; a tune written in bars gives its time, and says so; a tune in another time is refused in both names; sixteen parts and no more; a board the model cannot hold is refused in words |
| The board is not touched | Frozen before use, so a write would throw; the part's music equals the board's and is no part of it |
| What a part is called | From the names the app's own Save and Save all give a file (`savedName`, taken from a board really saved in a browser test): the board's own title where the file is named after it, with its capitals and spaces; the file's name where that is its own; what it is ("Drum", "Tune") where both are the name every board of its kind starts with, for each of the six kinds; a browser's "(2)" left off; cut to 60 letters, and never through one that is two units long. Numbered from 2 where taken, whatever its capitals: a number this page gave is counted on from ("Drum 3" after "Drum 2"), and a teacher's own number is left alone (a second "Group 1" is "Group 1 2") |
| Taking out, copying, moving | Taking one out changes nothing else, and a part that repeats goes on repeating; the last part is no step; the only part that does not repeat, taken out, makes the first of the others play once and says so. A copy is under its original. Moving changes the order and nothing heard: the sound is compared |
| A refusal names the part in the way | A step that would leave another part's repeat coming in after the piece had ended (a part taken out, another brought in earlier, the bars taken away) is refused in that part's name, with the beat it comes in on and where the piece would end |
| A step that changes nothing | Eight of them (a name typed as it was, a beat, a choice, a way of being shown, a tempo, a time, a title, each as it is): each gives back the very arrangement it was given, so the page has nothing to say and Undo nothing to take |
| When a part comes in | Cards on any whole beat; a tune in bars on a bar's first beat, said as a teacher counts; the piece as much longer as the music needs; five minutes and no longer |
| What it does when its music ends | The three choices in the owner's words and order; where the part lies follows; a piece needs a part that does not repeat, or says how long it is; a part set to repeat never makes the piece shorter, and every part may repeat in whichever order they are set; a repeating part brought in after the piece's end is refused in a bar and a beat, as the page counts |
| How it is shown | Each of seven parts is offered exactly the ways its music has cards or notes for (written pitches have no do: no bells and no hand signs); every way offered can be drawn; a way with no cards is refused with why |
| The piece | Its name; its tempo, a whole number from 40 to 160; its time, 2, 3, 4 or none, the teacher's where no part is written in bars and that part's where one is |
| Every step leaves what it was given as it was | Each step run on a frozen piece, and each part's music compared with what it was brought in with |

`test/unit/arrangement-rehearsal.test.ts` (84) tests what stage 2 adds to a piece and to its steps, on the
example and on boards made as Create makes them, with no page and no loudspeaker (what is heard is read from the
mix's own samples, beat by beat):

| What | How it is checked |
|---|---|
| A number of times | A part played three times is three times as long, heard that many times and no more, each time as the first; after its last it has finished and is not placed, drawn or heard again, in a piece that goes on after it too. The list offers until the piece ends, or two to eight times, and a number the piece already has. The model takes a number only from a part that repeats, and only two or more |
| Where a part lies, in a sentence | A beat as a teacher counts it (a bar and a beat, or a beat with no bars); played once, repeating, a number of times, resting; a repeat the piece cuts short says how much of it is played |
| Where the piece ends | When its parts have finished, or where a teacher says, never before a part that ends by itself has (the parts in the way are named); an ending that was said moves out, and says so, where a part brought in later would not have finished; every part may repeat, the piece keeping the length it had; whole bars where there are bars. The model refuses an ending before its parts' own |
| The count-in and the steady beat | The count-ins offered, with and without bars, and the one the piece has; the count-in is heard with the steady beat off, and the beat is not; a count-in that is not a whole bar is counted up to the bar line |
| What plays a part, how loud | A rhythm is offered the five percussion sounds and a tune the three that have its pitches; each refused the other's, in words; another sound changes what is heard of that part and of no other; quiet is quieter by its level; silent is muted and keeps its level to come back to; a silent part's lane holds what it did |
| What is heard | Every part, one alone, or the others without it, each read from the mix; a silent part is heard when asked for alone; two tunes are each heard as its own board sounds, together and apart |
| A tune's tonic for this piece | A rhythm has none and written pitches have no do: neither is offered any. Where it may be put: where it was made, and the nearest pitch of the name another tune has (of two as near, the higher). Put there, a stave is written from there and bells sound as their board would from there; the tune's own music is as it was; back where it was made, the piece is as it was. Nowhere the part cannot be shown from. What may be tried where the tunes differ: never done by itself, none where they agree, the place most tunes are at first, and the next where no tune can be shown from that one |
| Playing from a beat | From before the first beat the count-in is counted one to four, then each beat when it is heard; from a beat, at once and with no count-in, as the same samples from part of the way in; a note held over that beat goes on sounding and is not struck again (the strike a beat earlier is more than three times what is still ringing) |
| A step that changes nothing | Each gives back the very piece it was given: the sound it has, the loudness it is, a number of times, an ending, a count-in, a tonic |
| Every step leaves what it was given as it was | Each run on a frozen example, and each part's music compared with what it was brought in with |
| "Repeat" and the ending | The longest part set to repeat keeps the piece its length, said; put back to play once, the ending is no longer said, and a part moved out and back leaves the piece as long; an ending a teacher chose stays; a number of times taken away hands the ending back; endings are offered to sixteen past where the piece ends now and never past the longest a piece may be; an ending moved to a bar line says so |
| One pitch for a name | Each of twelve names as the tonic; the tune's own do in G read from what it sounds; one proposal, one tonic and one sound with the bells drawn three ways; the app's own F and not the nearer one below; not offered, and no other octave, where the stave has no line for it |
| Picked up anywhere | What was sounding is told apart from what is struck on the sample, to the sample, against the note's own samples; the start comes in from nothing in a straight line and is the mix from then on; part of the way through a beat the beat is not begun again and the held note is under half its struck level; in the count-in the count it is in comes first; kept within the track. Part of the way through the last beat that beat is not begun again and the piece ends when it was due; after it, in the ringing on, no beat is begun and the piece has ended. For a player that brings it in, the sound is the mix itself and no copy: with the old sound at one level and it at the rest, a note struck in the hand-over is heard once |
| How a count-in is counted | Whole bars, two bars, not whole bars ("3, 1, 2, 3"), no bars, none; the page's note says the same count |

`test/unit/player.test.ts` (13) runs the player on an audio clock of the test's own (no browser, nothing heard): a
sound is started a moment ahead through a level of its own, from its own beginning and at its full level, and its
cues run when it is heard; a new sound ends the one before at once; stop drops the cues; with no audio the cues
still run, and a sound that goes on from a place is timed from the place. A sound that takes over: the place, read
off the audio's clock where the page's has run differently; the old one at its full level until the new one
starts, the new one coming in as it gives way, the two levels adding up to one at seven times through the
hand-over; then the old one taken off the audio, its cues dropped at once. A sound a fifth of a second in the
making starts a fifth of a second into itself, where the old one is, with its cues timed from the place; at
another tempo what has gone by is passed over as so much music, and the cues are moved by the difference; ready in
good time, nothing is passed over. A place in a sound since replaced is not gone on from; audio that had to be
woken, or that woke late with nothing sounding, times the sound from its own start. No old sound is left playing
where the new one cannot start, or is itself overtaken while the audio wakes.

`arrangement.test.ts`, `arrangement-parts.test.ts` and `arrangement-edit.test.ts` changed where stage 1's rule that a
piece needs a part that does not repeat became "or says how long it is" (68 tests in `arrangement-edit.test.ts`).

`test/unit/arrangement-demo.test.ts` (22) is the fixture: the model takes the example; its boards are the boards
Create makes from the same cards, and its tune the release fixture; where each part lies; what each is doing on each
of eight beats in state, in words and in sound (the drum's pattern twice and not a third time; the tied note struck
once, on beat four, and nothing of the tune on beat five; the bells silent for four beats; the fruit silent from beat
five; twelve clicks, the first of each bar accented); and what its lanes hold.

`test/unit/read-board.test.ts` (14 as it was made, 27 now): a board saved as a JSON file and as a package give the same
music; the file's bytes are as they were; seven kinds of file that are not a board are each refused in words; a file too
large to be a board is refused by its size, unread; and a board whose music the project reader left out is refused with
the reader's own reason.

`test/e2e/ensemble.spec.ts` (328 browser tests, seventeen of them the song's; six also run in Firefox and WebKit) and one test in
`build.spec.ts`. The table is of the first 80; the rest are under it:

| What | How it is checked |
|---|---|
| The empty page | What it says and offers, word for word: each board added is one group's part in a lane of its own, up to eight, of any kind and as many of one kind as wanted; the links to where boards are made, last on the screen under words that say what they are and below "Add a board" (they stood over it and were read as the lanes: the owner, 28 December 2026), each at least 44 pixels; no lanes and no toolbar for a piece |
| The example | What has opened is said; four heads with their names, what each opens and whether it is open, and a picture of how each is shown (a card of its cards, whole; Notation's picture, in a circle, for the stave); the toolbar, and which of its buttons have nothing to do before the first beat; the list of what each part does, for whoever cannot see the lanes; what is told of the piece. The cards are drawn with their pictures: red is counted in the do bell's card, and none in the Shh's |
| Beat five and beat six | As the page says them, word for word; the ends of the piece, where a button has nothing more to do |
| One set of columns | Every lane's every beat at the same place across the page; each head level with its lane; the playhead read off the drawing itself: in every lane, one unbroken run of its colour as wide as the beat's column, where the page says that beat is, and none in the columns beside it. Fitted; zoomed in twice; scrolled to the end; stepped on; zoomed out to the least; fitted again; in a smaller window; after lanes are moved; with eight lanes; with a lane that cannot be shown; on a phone, and as the window goes from narrow to wide and back. A beat off either side of the window is brought into it as it is gone to. With no stave, the first column starts at the lanes' own edge: the names are beside the lanes, not in them |
| Choosing a part | Its head, or its lane in the drawing, opens its settings and no other's; the ring is round its lane and is not in the way of a press on it; Close, the head again, the lane again and Escape put them away, and the focus goes back to the head. A press on the ruler shows that beat, also where the lanes are scrolled. With more lanes than the window is high, the settings are still in the window |
| Changing a part | The beat it comes in on, what it does when its music ends, how it is shown, its name: each changes the piece and is said. A refusal is told in the part's settings, beside the control, marked as one, and the control is put back. Undo and Redo, by button and by key; a new step after an Undo forgets what was undone; a name typed again as it was is no step; Ctrl+Z in a box being typed in is the box's own. Something else that changed with a step (a part that now plays once) is told, and not as a refusal. A piece made shorter under the beat shown shows its last beat |
| A part that cannot be shown as it is set | Put on the page by a test's own hook, since no step makes one: its lane is empty, the others are where they were, its settings say why, and a way it can be shown mends it |
| The menu | Its four choices; each arrow, one press at a time, and round; Escape; Move up and down; Alt and an arrow on the head, and an arrow without Alt moving nothing; the top lane and the bottom one; a copy, and none at eight parts; removing. A press elsewhere puts it away and still does what it was for: a press on another head chooses that lane, and Close closes |
| Bringing boards in | The first starts the piece; several at once; the same board twice; a tune that brings its bars; a tune in another time and a file that is no board refused in words; eight parts and no more; undone to nothing and done again; a board brought in after an Undo; the part chosen undone away, leaving nothing chosen |
| A narrow window | The lanes over the controls; nothing off the side; the inspector a sheet at the foot, its lane clear of it, its settings in the window; what the sheet covers scrolled clear of it (the page's last control too, on three phones with the settings open as far as they go, since 28 December); a change and a refusal made from the sheet |
| Size and names | On a computer and a phone, on the empty page, the example and with a menu open: every control at least 44 pixels each way, and named |
| What a teacher is doing is not lost | Tab out of a box that was changed takes the change and goes on to the next control, forwards and back, in the settings and in the toolbar. One press of the mouse, straight after typing in a box or with the menu open, does what it is on: another lane's head, Close, the lanes' drawing. (Where a line told came or went under the press it did not, until 28 December: below.) Undo by the keyboard takes back a change that was typed, with the focus still in its box, and while something is typed the keys are the box's own. Escape takes back what is being typed and nothing else; then it puts the settings away, and moves the focus only from inside them. Settings opened from a head with the keyboard take the focus; opened with the mouse they leave it on the head. A button that switches itself off keeps the focus, looks off, and pressed again says why. The menu of a piece of one part; a refused Remove, told in the settings, which stay open; a change that changes nothing, which is no step |
| The timeline in the window | Rewind scrolls the lanes back to the start. Fit leaves nothing to scroll at eight widths of window. The playhead is seen down a stave while its part waits and once it has finished. A window a little wider than a phone keeps a part's settings inside it. Eight lanes on a laptop: the beat buttons stay in the window while the lanes are scrolled under them (in a low window, only with no part's settings open: below), and a lane pressed while it is half behind the toolbar's line is brought down clear of it |
| Files as a teacher has them | The names Save and Save all give, for a title of several words and one with an apostrophe. A board made in Create and saved there, both ways, brought in as the app wrote and named it. A tune saved in Notation before its video, whose file the app can only call "see-song", is called Tune. A file dropped anywhere on the page is a board to add, and is never left for the browser to open; something dragged that is not a file is left alone. Two sets of five given in the same moment are read one set at a time: eight parts and no more, and the other two told. With a piece on the page the browser is asked to check before the page is left; with none, and after "Leave", it is not. A note that is about hearing the piece is not shown where nothing is heard yet |
| A narrow window, used | Every choice of a part's menu can be seen and pressed in the sheet. The page is read and tabbed through in the order it is seen, and put back when the window is made wide, the focus kept |
| Playing | The words that say the beat are watched as they change: the count-in one to four, then beats one to eight, each about a beat after the last and the twelve in four and a half seconds at 160; then the page says the piece has ended and is before its first beat. What was given to be heard is read from the page's own player: every beat where the one tempo puts it, something sounding in each. Pause stops on the beat reached, Play goes on from it with no count-in, and a press on the ruler while it plays goes on from there |
| The eight beats, heard | The owner's fixture, each part alone at 80: the drum sounds on the beats its lane shows and on no other; the fruit are silent from beat five; the bells for four beats; the tune's note held over the bar line is quieter on beat five than a third of its strike, and is there |
| What is heard | Every part, one alone, the others without it: what the page's player was asked for; said beside Play; the "not heard" picture on the heads it is true of, and the words in their names; every lane's drawing as it was; no step for Undo. Chosen while the piece plays, it is heard from the beat reached |
| A change while it plays | A change, a board brought in, and a step undone are each another giving of the piece to be heard (the page counts them for the test), from where its sound had got to in the beat reached, which began before the new sound does; choosing a part is none. Nothing done while it plays is lost when it ends |
| What plays a part, how loud | The lists a rhythm and a tune are offered; a silent part's lane is drawn as it was |
| Tunes not in one key | What may be tried is one press, is said where it was pressed with the focus on Undo, and can be put back; nothing is moved without it. A proposal pressed after the piece has changed is the one it now says |
| What is not known is not made up | Written pitches join a piece of tunes with no do assumed: no list of places, no proposal for them, and what is said of the keys names only the tunes that have one |
| Where a part lies | Until the piece ends or a number of times; the ending when the parts have finished or where a teacher says; every part repeating; a bar and a beat typed, and a beat past the bar's last refused beside the box; one box in a piece with no bars |
| The handle | Where the part comes in, as high as its lane and 44 pixels wide; slid, it says where the part would come in and brings it in there when put down; put down where it was, nothing is said; a slide the browser takes away changes nothing; the arrow keys, Home, and an arrow before the first beat explained; Alt and an arrow move nothing; a tune written in bars moves a bar at a time |
| What is played is the piece as it now is | The bells alone, read beat by beat as Play gives them: silent for four beats; brought in on the first beat and played again, struck there and finished by the fifth; undone, waiting again. (A page that went on playing the first piece it had mixed passed every other test) |
| What is set once for the piece | The count-in, the steady beat and the ending are each a step: undone one at a time, last first, each list shows what the piece has again; done again, what was chosen. A piece undone to nothing keeps Redo and offers nothing that is for a piece |
| A file still being read | A board's file is held while it is read and a copy of a part is made: the copy takes the eighth place, the board is told there is no room, and the piece stays at eight. Of nine files given to an empty page, eight are read and the ninth is left unread |
| The smallest phone | At 320 wide, before a piece, with the example, with the piece's settings open and with a part's settings open: nothing scrolls sideways; each of the piece's three lists is inside the window, at least 44 pixels high, its chosen words read whole (the ending's longest choice is the one it opens on); so are five of a part's lists, whatever is chosen in them |
| A part's lists | At twelve sizes of window from 320 to 1280 wide, on four parts (a rhythm, fruit, bells and a tune that could be put in their key): every choice of every list of its settings is chosen in turn, and after each every list there is as wide as it would be with its chosen words alone; and so on a phone in text one and a half times as large, each list on a line of its own. In ordinary text they stand two to a line there, each half of it; the one with the longest words has a line of its own while those are chosen, everything a rehearsal changes still in the window, and its half again after |
| A rehearsal on a phone | The bells slid a beat later by their handle, set to repeat three times and listened to without the others, all from the sheet; every list shows its chosen words whole, and the "not heard" picture fits its head; with the sheet away the choice is still said beside Play; Undo and Redo count each step |
| A change part of the way through a beat | At 40, the tune alone, "How loud" changed six tenths of a second into the beat its held note is struck on: the sound given starts part of the way through that beat; the note is under three tenths of its struck level; the next beat's words come 1.2 to 1.85 seconds after the last (a beat is 1.5); the beat shown never goes back. A new tempo is taken up from the same place in the beat |
| A change in the last beat | At 40, the drum made quieter a third of the way through beat 8: the sound given starts part of the way through that beat, with under 1.15 seconds of the piece left (a beat is 1.5); what the label shows next comes 1.2 to 1.85 seconds after "Beat 8 of 8" did |
| A change whose sound is slow to make | The test writes down what is asked of the browser's audio (each start, each level) and makes a sound take a fifth of a second to get ready. On the audio's own clock: the new sound passes over more than 0.15 s of itself, and starts within a thousandth of a second of where the old one is in the piece; the old level is set to 1 and goes to 0, the new is set to 0 and goes to 1, over the same hundredth of a second, and nothing else is asked of a level; the sound given starts on a sample that is not silence. Then the tempo is changed from 60 to 120, as slow to make: the third sound starts within two thousandths of a beat of where the second is |
| A change in the count-in | The count goes on from where it was, with nothing else shown between two counts; the count-in itself changed, the piece is counted in again from the new one's start |
| How the count-in is counted | The words watched as they change: one to four twice for two bars; "3, 1, 2, 3" for four beats before a tune in three, with the strongest click on "1" and the page's note saying the same |
| "Repeat" and the order of the lists | The longest part set to repeat: the piece as long, said in its settings, no refusal; put back, the ending no longer said. Three orders of setting three parts to repeat give one piece |
| Every list after Undo | How a part is shown and its key, each undone, read from the list itself; a tune's key left as it was put when another part is taken out and put back |
| One sound for a tonic | The proposal pressed with the bells drawn as bells, as hand signs and on the stave: the same tonic each time |
| The handle given up | Escape with the handle held: said, the settings stay, letting go moves nothing and makes no step; a second Escape puts the settings away |
| Enter held | On a tonic that is tried, with the focus gone to Undo: three repeats of the key undo nothing; let go and pressed again, it is a press of Undo |
| Silent and alone | A silent part listened to alone is heard; "How loud" still says "Silent" and a line in its settings says why it is heard. With the others, with every part, with another part alone, and for a part that is not silent, there is no such line |
| A double press | On what is set once for the piece, a lane's head and a lane: left open; a single press still shuts it |
| A small laptop | At 1024 by 640 the chosen lane is clear of its settings as they open, with "Name, look, sound" open, and with the piece's settings open as well |
| Small phones | At 320, 375, 390, 400 and 430 wide: the bar and beat boxes inside their field and the sheet, over no other control, a finger wide and no wider than 100 pixels, nothing scrolling sideways |
| The production build | The page is in it; loads none of the app's script, a PDF reader or the board maker; has no test hook; opens its example |

Deliberate faults, one at a time.

- **The pure code** (the drawing and its geometry, the steps, the bridge's new half, the example, the frame, the
  reader), each against the unit tests: 134. 118 failed a test at once. Fourteen did not, and each showed a check
  that was missing: a card's size where its column is wider than its lane is high; which lanes keep room for a tie,
  taken from a frame; the fine lines right across a wait; a line longer than its piece; a count that would start
  before the first beat; a mark on the first beat of a video's page (which was not drawn at all: mended); the fifth
  lane's colour; the lit box over colours; a finished stave's box; a part that repeats when another is taken out; a
  stave drawn to its bar's end; tied cards or lengths by how a part is shown; the pictures a piece needs; the
  project reader's own errors. Each was added, and the fourteen were tried again: all caught. Two more did not fail
  because the line they broke did nothing, and those lines are gone.
- **The page and its styles**, each against the page's browser tests: 97. 71 failed a test at once. Twenty-four did
  not, and each showed a missing check, which the table above now has. Each was added and tried again: all caught.
  Writing one of them found a fault of the page (below). One more did not fail because its line did nothing (a dialog that closes gives the focus back by
  itself), and the line is gone; one changes nothing (the timeline's second column is sized the same either way).
- **A control** each time, a fault that must fail (the button the tests press, renamed): it failed. The first
  control, a button made unpressable, did not, because the page makes it pressable again: the control was badly
  made, and is not counted.
- Every fault counted as caught failed on an expectation, or on a step a test needs done being refused; three in
  the pure code by the fault's own crash on a path a test runs. None failed by running out of time.

**Stage 2's deliberate faults, one at a time.**

- **The pure code** (the model's three new things, the steps, playing from a beat), each against the six unit files of
  the arrangement: 82. 81 failed a test at once. One did not, because the condition it broke could never be false, and
  the condition is gone.
- **The page and its styles**, each against the page's browser tests: 67. 57 failed a test at once. Six did not, and
  each showed a check that was missing: a list put back to what the piece has when a step is undone (two); the piece's
  settings offered when a piece is undone to nothing; that what is played after a change is the piece as it now is (a
  page that went on playing the first piece it had mixed passed every test); that a step undone while the piece plays
  is given to be heard again; and how the piece's lists are laid on a small phone. Each was added and tried again: all
  caught. Four more did not fail because what they broke did nothing (an argument that kept a focus the button never
  lost, and three style rules), and those are gone. Measuring whether two of those rules did anything found a fault of
  the page (`CHANGELOG.md`: a phone narrower than 390). A control, a fault that must fail (the count of givings stuck
  at one), failed.
- Every fault counted as caught failed an expectation. In two of them another test also waited out its time for a
  button the fault had taken away. None failed by a build that would not start.

**The second reading's mends, with deliberate faults one at a time (28 December).**

- **The rules, the sound and the player**, each against the unit tests: 30. 26 failed a test at once. Two did not,
  and each showed a check that was missing in the player: an old sound left playing where the new one cannot start,
  and where a sound that takes over is itself overtaken while the audio wakes. Each was added and tried again: both
  caught. One did not fail because the condition it broke could never matter (a piece with no part that ends by
  itself has no ending of its parts to agree with), and the condition is gone. One changes nothing: which of two
  reasons is given at a boundary that cannot be reached.
- **The page and its styles**, each against the page's browser tests: 22. 19 failed a test at once. One did not
  because the test pressed twice where the page then moved, so the second press missed: the test now presses where
  nothing moves, and the fault is caught. One did not because what it broke can never be met (the second press of a
  double press on "Name, look, sound", whose button moves as it opens), and that is gone. **One is not caught:** the
  count on show kept across a change made in the count-in. Without it the page shows "Before beat 1" in place of the
  count only where the change comes within a twentieth of a second after a count begins, since the count's own cue
  puts the count back before anything is drawn. The line is kept; no test here can land a press in that window.
- A control, a fault that must fail (every press taken for the second of a double press), failed.
- **Found in pictures afterwards** ("Until the piece er" in a list on a phone; a silent part's line): four faults,
  all failing a test at once. The phone tests now measure every choice of every list in a part's settings, at 390
  and at 320 wide, and name the ones known to be too long for half the sheet (one at 390 with the lists a rehearsal
  uses; seven at 320 with "Name, look, sound" open): a choice added that is cut as well fails them. (Since 29 December
  none is cut once it is chosen, and the tests choose each in turn: "A part's lists", above.)
- Every fault counted as caught failed an expectation; none by a build that would not start.

**The automated review's three mends, with deliberate faults one at a time (28 December).**

- **The rule and the player**, each against the unit tests: 18. 17 failed a test at once. One did not: a place
  where nothing was sounding, kept to once there is sound. The test written for it woke the audio through the
  player's own asking, which drops the place by another line; it now has the audio wake late by itself, and the
  fault is caught.
- **The page, the player and the rule**, each against the browser tests: 7. 6 failed a test at once (the other showed a check too weak to tell the mix itself from a copy of it made to come in a second time: the check asked only that the sound's first sample was not nothing, and such a copy starts on what is left of a sum taken away from itself, which is nothing to sixteen places and not exactly; the check now asks for more, and the fault is caught).
- Every fault counted as caught failed an expectation; none by a build that would not start.

**What the automated review showed of the tests.** Two of its three faults were asserted by tests as the design:
the player's test said of the new sound "at its own full level throughout", and the rule's test said a place is "no
further on than the start of the piece's last" beat. The third passed because the test's clock did not move between
asking where the sound was and starting the new one, and the browser test of a change allowed a beat to be a third
of a second late. The browser's audio is now made slow by the test and read on its own clock.

**What the second reading showed of the tests.** Each of these passed with the behaviour broken, and why: a change
while the piece plays (the test read which beat the new sound started from, never when); a tonic's octave (the test
asserted the number the code gave, and never where either tune sounds); the lists after Undo (only the toolbar's
three were read, and they are made another way); every part repeating (the unit test pressed the lists in the one
order that worked, and the browser test asserted the refusal for the other); the handle given up (a cancel was sent
by hand; Escape, which is what a teacher has, was not pressed); a phone 320 wide (the lists' words were measured, not
whether one control lay over another); the count-in (the note and the words were each tested on pieces where they
agree).

**What the new checks found in the page itself:** with a part's menu open, a press on another lane's head, or on
Close, only put the menu away. The page was made again under the press, so the button pressed was gone before the
press was over. The menu is now taken off the page where it stands.

**A failed check that was not this page's (28 December).** One of the three Chromium shards failed twice on one
commit of this stage, and again on `main` once the stage was merged, at the phone step of `resources.spec.ts` "the
teaching settings and the keyboard": the settings
had opened as a wide screen's straight after the window was narrowed. The page fitted them only when the browser said
the width had changed, which is a moment after it has, and the test's press came first. It did not happen in 136 runs
here (40 four at a time, 96 sixteen at a time), so no number of local runs would have shown it. The mend and its test
are PR #134's, brought across word for word: "the teaching settings are fitted to the width the window has as they
open and as it changes size, whether or not the browser has yet said that it changed" never tells the page of a
change at all, so it does not depend on which comes first. With the mend taken out it fails on its first expectation
at a phone's width.

**A second failed check that was not this page's (28 December).** One Chromium shard failed once on the next stage
at `own-pictures-many.spec.ts` "more than the page holds": after Redo the board had one page of its two. Undo and
Redo put a snapshot back a picture at a time, as the browser decodes each (`applyHistorySnapshot`), and the test read
the pages once, straight after the press. It is shown here by making every picture 120 ms slower to load: the
unchanged test then fails at the same line with the same values, and no other test of the file does. The eight reads
in that file that follow Undo or Redo now wait for what they expect (`settles`); with them, all 22 pass slow or not,
and two faults (Redo puts nothing back; Undo puts nothing back) each fail an expectation. The same single read
after Undo or Redo stands in other files (`alignment`, `export`, `make-layout`, `pictures-cache`, `undo-pictures`,
`versions`, `whole-sheet`), which have fewer pictures to put back and have not failed; they are the other session's.

**What an independent reading found, and why these tests had not (28 December).** A reader given the stage as it was
pushed, and told to use the page as a teacher would, reported 25 findings with 24 demonstrations; 22 of the 24 failed
on that tree. Each was run here before anything was changed. The tests above had passed over them for three reasons,
and each is now a rule of the suite:

- **They looked each control up again before every press.** The page made every control again after every change, so
  the control a teacher had just tabbed to, or was pressing, was gone: Tab went to the top of the page, and the press
  after typing in a box did nothing. A test that asks for "the Name box" afresh each time meets the new one and sees
  nothing wrong. The tests now keep hold of what they are using (the focus after Tab, one press of the mouse at a
  place, a mark left on an element and looked for after a change).
- **They made their own files.** A test's board was named `drum.json`; the app's Save writes
  `My_Rhythm_board_project.json`, and every part came in called by that. The names are now taken from a board really
  made in Create and saved, both ways, in the browser.
- **They read the page's reckoning and not its drawing.** Where a beat is came from the page's own numbers, which
  were right while the drawing over a stave's paper was not. The playhead is now looked for in the picture.

The reading's findings and what was done with each are in `CHANGELOG.md`.

Deliberate faults after the mends, one at a time.

- **The pure code**, against the unit tests: 36. 35 failed a test at once. One did not (the pictures loaded for a
  video's page instead of the timeline's): the test's piece had the same cards either way. It was given a note held
  over a page's end, and the fault was then caught.
- **The page and its styles**, against the page's browser tests: 42. 37 failed a test at once. Five did not, and each
  showed a missing check: two sets of files read at the same moment (the test gave them one after the other, with
  time between: given together, a ninth part gets in); a head that has moved being made again and not moved; a lane
  brought into sight behind the toolbar's line; a card on a head cut to a circle; a button that is off not looking
  it. Each check was added, and the five were tried again: all caught.
- Every fault counted as caught failed on an expectation. None failed by running out of time or by not building.

**A piece that is kept (stage 3, first part).** `test/unit/arrangement-file.test.ts` (8 tests, 5 that came with the
next part, one since, and two of a piece with a rhythm on a line and one without) is the file's own rule, with no page: a piece written and read back is the same piece, every field of it; the
file's name; and each file that is not a piece this version reads (a board, a newer file, a newer piece inside, a piece
changed by hand, text that is not a file at all) told to be what it is, with nothing of it opened.
`test/unit/read-board.test.ts` has one more: a board's own pictures are counted, and not a stave's own tiles. (Eight more
came with the last part of this stage: what in a file is asked for its music.)

`test/e2e/ensemble.spec.ts`, "a piece is kept" (11 tests as this part was made; 22 now), on the page:
- Save downloads a file named after the piece, holding the piece exactly as the page has it. On a page with nothing
  kept and none of the boards, the empty page's button opens the device's chooser for one file; the piece opened is
  the same to the last setting, is drawn the same (the timeline's picture, byte for byte), and plays with every part
  sounding. A double click saves once. Ctrl+S saves, taking a name typed and not yet left;
- the piece is written to the device after each change; a page loaded again has it, and has not written it again for
  reading it (it said so too, until the second part); the page's own way out asks nothing and coming back finds the piece;
  undone to no piece, none is on show when the page is come back to, and Undo brings it;
- New puts the piece away (not left playing), shows the empty page with what it did, and Undo brings it back;
- seven files that are not a piece the page can show, each refused in its own words with the piece on show and the
  steps as they were; the same on the empty page; and a file with something unknown in it opened, with what was left
  out said;
- a piece opened in place of another: a step, not left playing, shown from its start; the same piece opened again
  is no step;
- a saved piece given with boards, or to a page with a piece on it, or one from a newer version: said to be a piece
  and left alone; dropped alone on the empty page, opened;
- a board with one and with two pictures of the teacher's own: said as each is added, and the parts' music the same
  as a board with none;
- a device that keeps nothing: said on the page; the browser and the page ask before it is left; saved, neither
  asks; changed again, both do;
- a piece kept on the device by a newer version, or of nine parts: said on the empty page, not opened, and left as
  it was;
- on a computer and a phone: New, Open and Save in the bar, whole in the window, 44 px or more each way, and what is
  told of the file under the bar and over the lanes.

**Its deliberate faults, one at a time (42).** Nine in the file's rule, two in the board reader's count, 31 in the
page. 40 were caught at first by a failed expectation. One (the save key doing nothing) was caught only by a test
that ran out of time waiting for a download: its check now counts the files given and fails on the count. One got
through (the save key held down saving again at each repeat): a check was added, and catches it.

**A board sent straight from a Create page (stage 3, second part).** `test/unit/board-sent.test.ts` (11 tests) is
the rule for what waits on the device, with no page: a rhythm, bells with their key and a tune are read back as they
were written; what is read makes the same part as the board's saved file, but for the file's name; and text that is
not a board that was sent (not this kind of text, a newer kind, music that cannot be used, no time, too long) is
refused in words with nothing of it taken.

`test/e2e/ensemble-send.spec.ts` (11 browser tests; the first also runs in Firefox and WebKit), with two tabs of one
browser, the second opened by the press as a teacher's is:
- a board of rhythm cards: one press opens the Ensemble page with the board as the one part of a new piece; nothing
  is left waiting; the Create page says what was done and its board is byte for byte as it was. Then the same board
  is made into its video, saved with Save and added by hand: the two parts are the same music under the same digest;
- the same for bells, in D with a note of two beats, and for a tune written on the stave: each is the music its own
  file holds, saved once its video is made;
- a second board, sent with a double click: sent once, to the tab already open, as one step that Undo takes back and
  Redo brings back; the page loaded again by hand adds nothing more;
- an empty board and an empty stave say so and open nothing; a browser that stops the tab is said, and the board is
  there when the Ensemble page is opened by hand, or is brought back by the browser; a device that keeps nothing is said
  and no tab is opened;
- a picture of the teacher's own on the board: counted on the Create page, and said on the Ensemble page;
- on the Ensemble page by itself: three texts that are no usable board, each refused in its own words, taken off the
  device and not said again; a piece of eight parts refuses a ninth and is as it was; two pictures said as two; when
  it was sent kept with the part;
- the cards' pages: the video's picture and Ensemble's at the strip's end, one word each, with their whole names.

**A part opened where it was made, and its piece brought up to date (stage 3, third part).** Three files, with no person
listening, in one tab as a teacher goes there and back.

`test/unit/arrangement-update.test.ts` (35 tests) is the rule, with no page:
- each of the six kinds of board (syllables, fruit characters, bells, hand signs, written note cards, a tune on the
  stave) is had back from its part whole; and laid out and compiled again with nothing touched, it is the same music to
  the last event. It is a copy, in the board's own key and tempo and not the piece's, on the sound the part has now;
- the board an event of music is laid as is found for every card of every set. A rest is Shh, and no other set's card;
- brought up to date, a part has the new music and keeps what is the piece's own of it: its name, place, repeats and
  level. No other part changes, a copy of this one among them. A board sent back as it came changes nothing;
- the key the piece put it in stays while the board's own is what it was, and goes with a key chosen on the board;
- a rhythm on its line stays there with its new music, and one its teacher put in cards stays in them;
- a tune put into another time gives it to the piece, or is refused by the names of both parts while another part is
  written in the time there is. What cannot be is refused in words, with nothing changed;
- a tune with beats of several notes, as the song's melody is, has no board to go back to, and that is said.

What reads a saved board is a script of its own, and three tests in `ensemble.spec.ts` are of how it comes: it is fetched with
nothing pressed, and a board is added with the connection gone; where it cannot be fetched, that is said once for all the
boards given, the piece is as it was, and the page loaded again adds them; and where no answer comes, the page waits for it
once and then does what was asked of it next. `build.spec.ts` holds that it is a script apart, and the page's own under
280,000 bytes.

**A saved board, read by the cards on it.** `test/e2e/ensemble-saved.spec.ts` (42 browser tests; one also runs in Firefox and
WebKit) saves boards on their own pages and brings the files into a piece, beside what the same board's own button sends:
- each of the five kinds of card, saved before any video, and changed after one: the same music as the button's, the
  first with no music in its file at all, and the second with the video's still there;
- one not changed since its video is the video's music, with its tempo, key, sound and count-in, though another key was
  the last one chosen on the device; a package saved with Save all is the same as the file;
- what is said: the key of a board whose file has none, and of several such together, by the names of their parts; a key
  or a sound that this version does not have; a photo among the cards; how many cards' lengths could not be read (the
  boards are made with the app's bold letters kept out), and the refusal where that is all of them;
- a file saved while its video was being made is its board, for one changed since an earlier video and for one that has
  had none (the view that stands for that moment is written into the files);
- a board that holds another page's cards: bells with their video, opened on the Hand signs page, every bell taken off
  and hand signs put on; and one fruit card with four syllables after it. Each comes in as its page's own button sends
  it, the second as syllables, with the fruit card told as a picture;
- a card whose picture is a photo, put there in See Song: it is the one the board's video plays there, beside one put on
  since;
- which cards are fetched for it: its own kind's where the file says the kind, and otherwise those with a frame of its
  colour; and no other kind's for bells whose lengths cannot be read, which are bells all the same. Where they do not
  come nothing is added, and the same file is once they do. While they are on their way that
  is told, and the page is used meanwhile; the letters a length is written in are waited for first; and on a line that
  has gone quiet they are given up once, for every kind of card and every board, and asked for again once it is back;
- the letters kept out: a board of held cards is refused whole, with what to do, and the same file is added once they
  come. Letters that neither come nor fail are given up once for three boards, after 15 seconds counted by hand, and
  asked for again five seconds later, when the same files are added;
- a song's project, a board of photos, one with only a photo left on it, one with nothing left on it, and a video with no
  music in its file are refused, each in its words, with no card fetched; a JSON file of something else says so once;
- boards that are still being read (a card's picture is held back for as long as a test says): others given meanwhile
  are read with them, and the line stays whatever else is pressed; what there is to tell is told once, when all are in;
  Undo lets go of the board and takes back nothing else, and it is there for the first board of a piece too, which has
  nothing else to take back: on the page once the reading is told, and gone again with the focus on Add once it has
  let go; after New piece the board is not the new piece's, and after New and Undo it is in the piece that is back; Edit says to wait, and the way back and the browser ask; a tab that is
  behind is not loaded again meanwhile; and the line does not come while a button is held down.

`test/unit/read-board.test.ts` (27 in all) has, with something in the place of what reads the cards, when that is asked and
of what, and what is told of each answer: on every view but the video's three; once more, by any kind, where the board
holds none of its video's cards; and never a second time where the first could not be checked.
`test/unit/board-cards.test.ts` (31 tests) is the rule both pages go by: which card a tile is by the video's cues (moved,
changed about, taken out, never timed), or by its picture; that a board with no video gives the very music that the video
made of it would keep, for all five kinds; how a board is heard, by its music or by the first choices; and what of its
music is not heard here as the file says.

`test/unit/part-open.test.ts` (14 tests) is what goes between the two pages: it is read there as it was written; text that
is not that is refused, and nothing of it taken; and a piece knows its own part by the piece, the part and each board it
has been since it was opened. A copy beside it is another part, and so is one that has taken the id of a part taken out.

`test/e2e/ensemble-edit.spec.ts` (59 browser tests; the first also runs in Firefox and WebKit) is a teacher's way there
and back:
- each kind of board opens on its own page with its cards or its notes, comes back the same where nothing was changed,
  and with one more where one was added. What is changed there is in the piece once **Update** is pressed, and not before:
  in its place, as one step that Undo takes back;
- a board of more cards than a page holds has them all, in their order; and one on another grid is laid on that grid;
- the way back asks where something was changed, and only there. What does not go back with a board (a picture of the
  teacher's own, a video made there) is said before Update leaves; what is the piece's own (tempo, count-in, steady beat)
  is said to be;
- a part taken out of the piece in another tab, a time the piece cannot have, and a browser with no room are each said
  where they can be put right. Nothing is added to a piece by itself, and nothing is lost on the page;
- an address that says a part is open where none waits is an ordinary page and says how a part is opened; an ordinary
  Create page fetches nothing for any of this;
- a name of 58 characters at 1280, 1024, 820, 390 and 320 px wide: clear of the logo and the tools, no page wider than its
  window, and the whole of it under the pointer;
- a project opened while the part's page is still loading (its cards, the script that lays them, or the one that writes a
  tune) is what the page has, and is saved again as it was opened. The part is let go, and its piece is as it was;
- Update pressed while a card is still being drawn says so and sends nothing; pressed again, the card goes too. A double
  click on it sends once. A page that the browser kept as it was left, for its Back, still finds its part;
- a part that comes back is told under the bar, with Undo in sight and the focus on its lane, the last of seven too, on
  a phone held either way; no settings lie over the lanes. With a board that was sent from another page meanwhile, both
  are in the piece, and both are told;
- a piece open in two tabs: the one that is behind is loaded again, once, when it is come back to, and left as it is
  where nothing was done elsewhere, while it plays, and with something typed in it that its piece has not been given;
  changed without that, the two are two pieces, and the page says where
  the other is; Edit in a tab whose piece another has put aside puts it on show again first; a board sent from a Create
  page does not take away the tab in which a part is open; and once the part has come back the tab is Ensemble's again,
  so the next board sent comes to it and no tab more is opened;
- a changed part is not left behind unasked: the browser asks at its own Back and at a reload, and a yes to the page's own
  question is not asked about again, but a yes to one that leaves nothing, as Clear asks one, is no yes to leaving; a
  project opened over it asks first; on its video the question says where Update is;
  on a phone the page opens with Update and the top of its board in the window; a part that another tab has changed is
  not called gone, and Update asks; Update that is taken says so, and a card pressed then is not put on, until ten
  seconds are over; one changed in its piece while it was on its way back is left as it is there, and that is told; a
  board the piece could not take is asked about before it is left; and a part saved from its page has its tempo, sound,
  count-in and key.

Seventy deliberate faults were put into this part, one at a time. Of the 34 for the unit tests 33 were caught, and one
changes nothing that the app's own cards can show. Of the 36 for the browser 27 were caught at once. Eight led to a check
of their own (Undo there going back to an empty board, a tune saved without its music, a double click sending twice among
them). The last showed a line that did nothing but harm, and it is gone: a part that came back was put in sight once
more, after what is told of it had been, which could take that out of sight. The check of a tune's file opened while the
page was loading found a fault that no reading had: it was saved again with the part's tune in place of its own.

**The faults for what the reading found (76, and seven more runs).** After the automated reading's findings were mended,
27 faults were put into the rules for the unit tests, one at a time: 26 were caught, and the other led to a check of its
own (colours taken off in the piece stay through Update). Of 49 for the browser, 43 failed an expectation at once. Three
were caught only by a wait that ran on to the test's whole two minutes (a tab that was not loaded again, a tab that did
not open): the waits of `ensemble-edit.spec.ts` end after half a minute now, and say which wait it was. Three got through,
and each showed something. Without the early way out of the kinds, bells whose lengths cannot be read made the page fetch
every other kind's cards as well: it stays, with a check. No test noticed Undo put off while a board was being read into a
piece with nothing else to take back; looking at it showed that for the first board of a piece Undo was not on the page at
all, which is mended. And nothing checked that the tab is Ensemble's again once a part has come back. With the three new
checks in, seven more runs (the three, one more for the start page, and the three that had waited) were all caught, each
by what it was put in for.

**A piece's videos (stage 4).** `test/e2e/ensemble-export.spec.ts` (37 browser tests; one also runs in Firefox and
WebKit). Three files are made of the tests' piece, each by a press on its tile, taken as the device is given them, and
read back: the whole piece, the bells by itself, and the piece without the bells. Each is 1280 by 720 and has 288 pictures
for that piece's 9.6 seconds, with a track of sound as long. At turns of the beat (the first beat, beat five where the
bells come in, beat six, and the end) the last picture before the turn and the first after it are each put beside what the
page's own painter gives for both beats: here a picture is 19 to 25 dB nearer its own beat's, and 10 is asked. The sound
is put beside the sound it was made from: within 5 ms of it, and like it (0.96 and 0.97 here, 0.8 is asked). The bells'
own video has the bells' sound, and the one without them has the others': each is ten times nearer its own than the whole
band's, in how loud each tenth of a second is. What Play gives to be heard is what a video is made from: as long, each
beat at its time, and as loud in each to the sixteen bits a file keeps. One test more makes the whole piece's video in
every browser the checks run in, or finds the sheet saying that this browser cannot. The whole file passes in the Chromium
these checks use (153) and in a newer one (158).

The rest of the file is the sheet. It opens over the page with a row for all the parts and one for each, the focus on its
name, and each tile says what its file is; a playing piece stops; a piece of one part has one row, with a video and a PDF;
a file that would hold nothing is off and says why. Several pressed are made in their order, with how far the one being
made has got; one that waits is taken out by a second press, and not by the second of a double press; a press on the one
being made says so. Stop saves nothing, lets go of what waited and gives the focus to the tile. It is answered at once,
though the browser is in the middle of writing the file's sound (the test keeps it there): the next file is made
meanwhile, and nothing comes of the first when the sound is given back. Close and Escape stop first and shut next; the
browser asks before the page is left with a file half made, and not after; a sheet the browser shuts by itself leaves
nothing being made, and the page can be left from then on without being asked about, though it has not yet been told that
its sheet is shut. The screen is asked to stay awake once for a run of files, again when the page is back in sight, and is
let go after the last. Three browsers that cannot make a video (no encoder; none for this size; one that fails at being
asked) say so as the sheet opens, with every video's tile off. Whatever goes wrong while a video is made is told, once,
and what waited is not tried; so is a file the device will not take, which is not marked as saved. A picture that could
not be fetched makes no video, a part whose own are there is made all the same, and the same press makes the first once
they can come. Export that is slow says so, opens once for two presses, and gives the focus back to its tile whatever had
it meanwhile; Export or the writer that cannot be fetched says so, the next press is answered (by the sheet or the file,
or by the same words: a browser may not ask again), and both come once the page is loaded again, with the piece as it was.
Gone on with in another tab while the sheet is open, the tab is left as it is, what it makes is of the piece as it has it,
and it is loaded again as the sheet is shut. Nothing of Export is fetched before it is pressed. On a phone, a small phone
and a laptop, with eight parts, the sheet is in the window, its last row can be reached, and every tile is 44 px or more.
On two sizes of phone each part's row is one line, its name with its files beside it.

`test/unit/film.test.ts` (26) has what a video shows: which part it is of; the lines a part by itself has, at every
length; the band as the page's lanes, with nothing lit in the count-in or after the end, the not-heard sign and the ring;
the count, up and never down, and where it stands; the pictures needed before the first frame; and the clock, at every
tempo from 40 to 160 and every count-in up to eight, with what is seen no more than half a picture from what is heard.
`test/unit/arrangement-resources.test.ts` (12) has the files a piece offers, their names, and what cannot be made and why.
`test/unit/lanes-parts.test.ts` has the page of a video: a head on each lane, no ruler, marks as large however many lanes,
the dark sides of the light.

**The faults for the videos (75, and six more runs).** 32 faults were put into the rules for the unit tests, one at a
time: 31 failed an expectation, and one got through. Nothing looked at the dark lines beside the light where it crosses
the paper of a part that is waiting; a test does now. Of 42 for the browser, 34 failed an expectation at once and four
were caught only by a wait. Two of those ran to the test's whole two minutes: a browser's question about leaving was
answered there by staying, so the page was never loaded again (it is answered by leaving now, and what was asked is looked
at after). One waited for a progress bar that had been put away (its value is read from the page now), and one for a page
to load, which says so. Four got through, and each showed something. A guard against a browser that fails at being asked
what it can make did nothing: See Song's own asking has it, and the guard is gone. The focus was given back to Export by
the browser itself wherever Export had it as the sheet opened; a test now gives it to another control while the sheet is
on its way, and the line is caught. The focus on the sheet's name as it opens is the browser's own doing in this Chromium,
the name being the first thing in the sheet that can have it. The line stays for a browser that would choose Close, the
check that runs in every browser looks at it, and it has not been seen to fail. And a second press while the sheet is on
its way opened no second sheet whether or not it was ignored, since no sheet is opened over one that is open; what
ignoring it is for (one asking, one answer) has a test. With those in, six of these were run again, and each failed what
it was put in for. One fault more, for the guard that opens no sheet over the page's own question, got through as it was
expected to: no test has that question on the page while a sheet is on its way.

**What GitHub's machines found.** Two runs of these tests there failed one that had always passed here: the browser shut
the sheet by itself, and then asked before the page was loaded again. A sheet that the browser shuts is out of sight at
once, and the focus is back on Export; the page is told of it only with the next picture that the browser draws, and until
then it held that a file was being made. Where drawing is slow that picture is late, and the test, which looked at no more
than the sheet and the focus, was there before it. It was made to happen here: with twelve blurred layers drawn afresh for
every picture, the page had not been told in eight trials of eight, and the browser asked in all eight. Hardly anyone
leaves a page that quickly, but nothing would have been lost, so nothing should have been asked. The page now looks
whether its sheet is open, and in eight trials like those nothing was asked. One test keeps the page from ever being told.
The older one now says what it is for: what was being made is let go, so that the next file asked for is the first to
come. Each failed with its own fault in the code.

**What was put right on the way.** The first of those two failures was put down to something else, which is a fault of its
own. A stop was seen only when the renderer next looked for one, and it does not look while the browser writes the sound.
So on a slow device Stop had no answer for that long, and a file pressed in that time was let go without a word. The wait
on the renderer now ends with the stop, as every other wait in the making did. A test keeps the browser at the sound for
as long as it needs, so that no machine is too quick to show it; it failed on the code as it was.

**A piece on paper (stage 4, last part).** `test/unit/ensemble-paper.test.ts` (41) has how a piece is set out, and what is
on a sheet. More than twelve hundred pieces are set out (every length up to 26 bars and three longer ones up to the
longest there may be, in every time and in none, with one part and with up to 16): every beat is on a line, no line and no
sheet is empty, a line is whole bars and the same bars for every group, and no lane is lower and no writing smaller than
is said. Of what is drawn: each line is a page of the page's own lanes, once and in order, with nothing lit and as wide as
the sheet inside its edges; the pictures to load first are those that are drawn, and no others; the heading of a score and
of a part's page, with names as long as a piece may have, each clear of the next to the feet of its letters, and a name
that is one long word on two lines and whole; and what is said under a part that has finished, which with its lines is
every beat of the piece. Which time through a part is lies over no card, with one part and with up to ten, in five times,
on every line; and every card is whole in its lane, with the room its tie has. The song's bells, which start again once,
are as large on every line of the score and of their own page, and in the middle of their lane on all but the one.

`test/unit/pdf-file.test.ts` (7) reads the file back twice: by another program (pdf.js), with each page's paper and every
dot of its picture; and byte by byte, for what a forgiving reader mends without a word. `test/unit/lanes-parts.test.ts`
has a line of a printed page: the marks' size and the heads', the end of the piece on a stave's own paper, which time
through it is, as large as the bars' names and clear of the cards, where the cards stand on a line that has it and on one
that has not, and the paper's round corners, under a stave and under the veil of a part that waits.
`test/unit/stave-page.test.ts` has a stave on paper that is laid already: it paints no ground of its own.
`test/unit/lanes-draw.test.ts` has a long name cut between two letters, and not through one that is two units long or
before its accent.

`test/e2e/ensemble-paper.spec.ts` (20 browser tests; one also runs in Firefox and WebKit) makes a PDF as a teacher does,
by a press, and reads it back. Each page is A4, the way up its picture is, with one picture of it to its edges; every dot
is put beside the same page drawn by the app without a file; and apart from that drawing, that a page is not empty and
fills its paper to the free edge and no more. A group's own page is the same page as in the piece's file, and after a
change it is of the piece as it is now. With nothing to pack a picture with, each page is a JPEG that no eye tells from
the sheet (45.6 dB at the least here, and 42 is asked). A PDF is made with the connection gone. How much is done is shown
page by page, and the canvas is given back. Stop is answered in the middle of a page, by a browser that packs as it is
given and by one that packs all it is given at once, before half of that page is done. Among videos a PDF takes its turn.
A card, or a picture of the heading's, that could not be fetched makes no page, is said, and is asked for again at the
next press. A part that cannot be shown has no page and is in no score, and the others have theirs. Whatever goes wrong is
told, and so is a file that the device will not take. What was told of a saved file stays told when a slow browser answers
only then that it can make no video.

What is proved is what is in the file, in the browsers these run in. No page has been printed by these tests, and none has
been looked at by them: the pages of eight kinds of piece were looked at by eye as they were made, and three things that
no test had asked for were found so. Which time through it is was the smallest writing on the page, and lay over a card's
corner; a piece's name that took two lines on a group's page touched the metronome under it; and a stave's white paper had
two square corners. Each has its check now, seen to fail first.

The check of the first of those asked too little: that the words were off the middle of a card. Pages of pieces with
nothing but cards, looked at later, had them over the corners of a card at the head of a line, and of the cards on both
sides of every repeat in a score. The check is of the whole card now. The first mend of that lowered the cards of a part
that starts again on every line it has, for words that stand on one: seen on the song's pages, and with a check now that a
card is in the middle of its lane where nothing is written over it. A second reading of the code found the names: cut
through the middle of a letter, or cut short on one line where there was a second. What lies under those words on a stave
and on a rhythm's line was then measured in the dots of 336 pages, the stave's in each of the five keys it writes: a short
piece of the stave's top line in the lowest lanes, and nothing else but the end of a beam of semiquavers in the middle of a
line. (No test does that measuring: it is of how the pages were on 31 December 2026.)

**The faults for the printed pages (200, one at a time).** 132 were put into what the unit tests look at, and four got
through: no room kept for the strip under a part that has finished; the ruler's writing fainter; where a part has neither
stave nor line, the words for which time it is moved over the lanes' heads; and the veil over a waiting part's paper in a
square, which no test had looked at. Of the first 32 for the browser, 28 were caught at once, two
of them by a wait that ran out (a tile that was off, and a button that was called something else). Four got through. No
turn for the page between two strips, and a page packed all in one strip, changed nothing that a test could see, since
this browser's packing gives the page a turn of its own at times: two tests now count what has been packed when Stop is
answered. A sheet drawn small in a corner of its paper was the same in the file as in the drawing it was put beside: the
free edge is measured now. And a file named without its ending was given one by this browser: the name is read from the
page. With those in, each was run again and failed what it was put in for. The rest: a video's name without its ending;
the stave's square corners, which 21 unit tests and one in the browser caught; and three for the built page, where what
writes a PDF, what makes a video or the whole sheet came with the page's start, each caught by the page's weight and, with
that limit lifted, by the check that looks for their words. The last 31 were for the words over the cards and for the
names: one got through, a tied card a little lower than it should be, and the check asks for its tie's whole room now.

**The three lanes' 46 golden frames were made again** for the paper's corners, and put beside the old ones dot for dot. In
each, 44 to 388 dots differ, all of them in the corners of the stave's paper and in its outermost two rows and columns. A
first mend of those corners, by cutting what is drawn to them, had also moved up to 2,428 dots of a frame by a hair, some
in the middle of the notes. The usual comparison allows for that much, and passed it; with `GOLDEN_EXACT=1` it did not. So
that is how the frames are compared after any change to how the lanes are drawn.

**What a board is for, as pictures (the same part).** `test/e2e/notation-make.spec.ts`, "what the tune is for": at
1280 x 720, 1024 x 768, 390 x 800, 360 x 740 and 320 x 640 the four tiles are on one line in the order the work goes, in
three groups with a line between; each is a picture that is there to be drawn and one word under its middle, 44 px or
more each way, with its whole name for a reader and under the pointer; the video's tile is yellow; no word runs into the
next or out of the panel, and each can be read on it (4.5 to 1). Each tile does what its name says. The tiles are the
last thing on the panel, which has no more than 24 words of its own of two letters or more on it; the keys that write on
the stave are in Help, every one of them, and are told to a reader at the stave.

`test/e2e/make-layout.spec.ts` has the strip's end (the two buttons together at the end, with the ways between pages in
the middle where there is room and against the end where there is not) and one new test at window sizes each side of the
widths where a word gives way, and at the upright tablets' own, with the side tools in one column and in two, and with a
note's length in the strip and without: the word shown or not, the button's name, its name under the pointer and its
picture kept, every button 44 px, nothing run into its neighbour, the strip one line with 25 px to spare. That test had
missed two bands of windows where the strip took two lines. A script that is not kept here, on 660 window sizes (900 to
1,500 px wide and 545 to 1,080 px tall) for each of the three pages, found one (1180 to 1220 px wide, under 760 px tall);
it did not look under 900 px, and the readings below found the other (808 to 873 px, an upright tablet). Both are among
the test's sizes now.

A tile that comes to nothing says why under the tiles: with nothing on the stave, by a finger and by a mouse, and again
with the tile at the very foot of the window, where the words would lie under it; and on a phone where the browser stops
the tab or the device keeps nothing. The words are whole in the window, and the second of two quick presses writes nothing.
A tile at work is off, keeps the focus and makes one PDF of two presses (counted as each is handed over). At text twice as
large the panel scrolls and nothing in it lies on anything else. In forced colours Bell colours is told on from off on the
screen itself.

**The Ensemble page in pictures (the same part).** `test/e2e/ensemble.spec.ts`, "pictures before words", at 1280 x 800,
1024 x 768, 390 x 844, 360 x 740 and 320 x 640, on the first screen, with a piece, with its settings open, with a part's
settings and its menu open, and with one part heard: every control is a picture inside its card, 32 px or more, not read
out, and a word that is in its whole name (a list's or a box's may be two); the whole name is under the pointer; what can
be pressed is 44 px or more; each is whole in the window and its word can be read (4.5 to 1); no word runs into the next;
the controls are in one order at every size. Each control that is not such a picture and word is one of five that are
named: a lane's head, a part's handle, the piece's name, its tempo, and what may be tried. (Only the tiles were looked at
until a reading put in a bare button of seven words, and the test passed.) The page's words are pinned as whole sentences
wherever one is told. `test/unit/ensemble-pictures.test.ts` (5 tests) is the page's set of pictures and its Export
sheet's, with no page: each picture shared with the rest of the app is the one in the shared file
(`src/hub/app-pictures.ts`), which `test/unit/app-pictures.test.ts` (3 tests) holds to the app's own drawing, line for
line; each drawn here is like no other; the six that are the owner's are each a file of its own; none has a script, a link
or a word in it; the tile's colours are the other pages'. `test/unit/pictograms.test.ts` (2 tests) is the Create pages'
own set: a picture the code asks for by its address is there, and every one has something drawn in it. (One that is not
there draws nothing, and nothing says so.) What is told of a piece (`test/unit/arrangement*.test.ts`) has the new
sentences, and one new test of how many keys are said in words, two to twelve.

**Its deliberate faults, one at a time (41, and four more runs).** Seven in the rule for what waits, ten on the
Create pages, eight on the Ensemble page, seven in the strip, nine in Notation's tiles. 39 were caught at first by
a failed expectation. Two got through, and one of the 39 was also caught in a way that proves nothing:
- the key not sent with bells got through, because the test's board was in C, the key a board is in when nothing
  says. The board is now in D, and the fault is caught;
- a button's own width on a phone got through: the page's buttons have that width already. The rule was taken out;
- taking the part as no step of its own was caught by an expectation in one test and, in another, only by a press
  on a button that could not be pressed running out of time. Both tests now look first that Undo can be pressed,
  and run again every failure is an expectation.
Of the four more runs, three were caught (those two, and the strip's end not taking a phone's width). The fourth,
a limit on the width of the strip's end, got through: nothing reaches it, and it was taken out.

**What five readings of the whole found, and the checks that came of them (28 December).** With the activities' start,
the piece that is kept and the pictures in one tree, five readers went over it, each for one thing (people who cannot see
the page; how the parts had been put together; the Ensemble page; the practice views; what these records claim), and
four more tried to disprove what they reported. All 54 findings held. What was mended is in `CHANGELOG.md`. The tests
had passed over the worst of them, a piece lost by New or Open once the page was left: they left the page and came back
with a piece on show, and tried New and its Undo without leaving. New in `ensemble.spec.ts`, beside what is told above:
- a piece put away by New, Open, Undo or Redo is come back to whole after the page is left, the last put away first; the
  same piece twice is kept once; on its way from one place on the device to the other it is never in neither, also
  where there is no room for it in both; one that this version cannot open is still there, whole, after a board is sent.
  `arrangement-file.test.ts` has how many there is room for: the last eight, no more than 2,000,000 characters of them,
  each whole. (What is kept of each is a rule of its own since: `ensemble-pieces.test.ts`, below);
- Undo or Redo to another piece leaves nothing of the last one playing, chosen or heard alone;
- every control's name, whole and once, as the browser gives it to a screen reader; and that name under the pointer, over
  the word as over the control;
- a card that is a button is raised and lights under the pointer; one that only names the box beside it does neither;
- what is said of the piece is true of it: no count-in where there is none, 1 beat is 1 beat, a silent part is not heard;
- on a phone, by a finger, Play is where it was as it becomes Pause, so the second of two taps pauses the piece and opens
  nothing; and what is told is in sight from wherever the page was;
- in short windows, a phone on its side among them, Close and what "More" opens can be seen and pressed, whatever else is
  open; and by the keyboard from the first control to the last and back, nothing that has the focus is out of sight: at
  seven sizes with the piece's settings open, and since the reading told of below at thirteen, with them open and shut,
  two of them in text twice as large.

**The deliberate faults of that work, one at a time (174, and three more).** First 88 in what had been put together. 77
were caught at first and 11 were not. Two of the 11 were in rules that did nothing, which were taken out. Eight showed
something that no test looked at: Play drawn afresh at every beat; no ring on what is open; an empty group on the first
screen; a word without its capital; three of how the practice views' cards are drawn; the steady beat not as the tune has
it. (That last had looked caught, by a check of time that failed because the machine was busy.) The eleventh is told below.

Then 86 in the mends. 72 failed a test, two of them for a reason that proves nothing (a test that ran out of time; the
height of a view, which was not what was wrong), and 14 got through. Two of the 14 had been tried against the wrong tests,
and are caught by one that was there. One was the eleventh again, with a test written for it that it still passed: the
line it takes out watched for the stave leaving the page, to shut the pitch view over it, and a project that opens has
shut that view already. It was taken out as doing nothing. (It did something: a video that is made again also takes the
stave off the page. The second reading found that, and the line is back, with a check.) The other 11, and the two, each led
to a new check or a stricter one:
- a press on Close straight after the view is opened again; a tile pressed at the very foot of a phone's window; two PDFs
  where one was asked for; why a tune was not sent, on a phone; Undo to another piece with the last one playing;
- Repeat's two lists on one line at the widths where the rule makes the difference; what is told with the page scrolled
  to its foot; a part's menu over the toolbar in a low window; the keyboard's round in a small laptop's window (two);
- the focus's ring outside the one that says a card is on; the second list by its name; nothing of the tune over the
  head that stays.

Tried again against those, every one fails the expectation meant for it. So do three more: a picture that the code asks
for and the page has not got; and a project that opens with either of the two practice views left up.

**What a second reading of the page found, and the checks that came of it (28 December).** Four readers went over the last
commit of the work above, which only its author had read, and four more tried to disprove what they reported; all forty
findings held (`CHANGELOG.md`; what they found in the practice views is under "Practise the pitch"). The tests had passed
over the worst of them for the reasons told above, met again:

- the test of a piece come back to had a piece of one step only behind the one on show, so a piece kept as it was first
  begun and one kept as it was left were the same;
- the browser's own Back brings a page back as it was, and Playwright turns that off: no test here can see it. It was
  found by driving a browser with it on. What a test here can do is to tell the page that it was brought back;
- the windows a test opens were not scrolled when it pressed Settings, and the test brought what it looked for into sight
  itself. The checks now scroll first, press at a place on the screen, and move nothing after.

How a piece is kept is a rule of its own now (`src/ensemble/pieces.ts`), and has a test with no page,
`test/unit/ensemble-pieces.test.ts` (21 tests as it was made, 55 now): each piece kept as its newest step, whichever way
it was gone back past; two that are the same; the order they were last on show in; what is written, and when; a page
brought back; the ninth; a device that keeps nothing, and that lets in the piece on show and not the last put away;
pieces of a newer version, nine of them among them; Redo into a piece; a piece that has outgrown the room; and eleven
kinds of device (one with room for one piece and a little more, one that is full for a while, one that refuses now and
then), each with 30 walks of 80 steps from a seeded generator (a change, New, Open, Undo, Redo, Save, the page loaded
again). After each step what was safe is safe still, every other piece has been told of by its name and is there for Undo
or Redo, and what the question before leaving says is so.

New in `ensemble.spec.ts`:
- **pieces:** gone back past with Undo, a piece is kept as it was left; where one cannot be put away it is told of when
  it is on the device no longer, and no sooner; the ninth is told of by its name as it goes; brought back by the browser,
  the page asks about leaving afresh, and is loaded again where another has been at work since; the step that made a
  piece is undone as any other is. And, since the reading told of below, on a device with little room: a piece gone back
  past is not written over by the next; one that has outgrown the room is there as it was before; what Redo came to is
  kept beside the step on show; and a piece the page has told of is Undo's until the page is left;
- **what a press opens is in sight:** the piece's settings with the page scrolled, on laptops, in lower windows and on
  phones, the toolbar and Pause where they were; what is told of the ending opens nothing out of sight; a window turned
  on its side, and a phone's address bar, which moves nothing; a part's settings on a phone held sideways, where nothing
  stays over the lanes; what counts as a low window with the browser's own text at 20 and at 24 pixels, and in larger
  text the lane whose settings are opened in sight over them; and what is told is brought into sight once, and not again;
- **one press is not lost:** with a line told over the lanes or in a part's settings, by the mouse and by a finger; why
  what was typed is refused is told, whatever the press that took it does as well; however a press ends (five ways), what
  waited is told then and not before; a list opened by the mouse holds nothing up;
- **a part's handle:** the lanes keep still under a finger that holds it; at the first beat all of what a finger presses
  is in the lanes, and a hand that shakes moves nothing; moved by the keyboard it stays in their window;
- **sizes:** a name of 60 letters, in words and in one word, and a file's name make nothing wider than a phone; the page's
  last control can be scrolled clear of the settings; the keyboard's round at thirteen sizes, with the piece's settings open
  and shut, two of them in text twice as large.

**Its deliberate faults, one at a time (116, and four more).** 40 in the rule for what is kept, 12 in how the page uses
it, and 64 in what is seen and pressed. 94 failed a test at once. 22 got through:
- ten in what is kept, each with a check of its own now: of two that are the same, which one stands for both, and that
  they are told of once; no second try at a device that had refused; which piece the question before leaving names;
  another piece taken for the same, and two that cannot be read; the order they are in; Undo past where a piece began,
  told as if it had been put away; the piece on show opened again from its own file, taken for another; and two told of
  in the words for one;
- eight in what is seen, each with a check now: a line told in the settings in the middle of a press; a refusal out of
  sight under both settings; "Try" with one long word; what counts as a low window in larger text (three); and a phone on
  its side, with the settings or the toolbar left over the lanes;
- two that had been tried against the wrong tests, and one that took out a line that did nothing: it is out;
- and one that showed the mend itself to be a fault. What is low enough to have the settings after the lanes had been
  made to grow with the text. In larger text a part's settings then went to the foot of the page, and its lane out of the
  window: at 1024 x 768 in text twice as large none of the first lane was seen. It is a matter of the window alone again,
  with a check.

Tried again against those, every one fails the expectation meant for it. So do four more: two told of in the words for
one, further on in what is said; a word that is too long left to run off a phone; that mend put back as it was; and a
board that waits not taken by a page that the browser brings back.

**What a third reading found, of these mends, and the checks that came of it (29 December).** The mends above were read in
the same way before they were published: four readers, and four who tried to disprove them. Of 37 findings 36 held, and
one can be seen only in Safari. The tests had passed over them for reasons of three kinds:

- a device had room or it had none. What was lost was lost where there was room for one piece and a little more, so the
  walks go over four such devices now;
- a press was made whole, by a pointer that was not down while anything else happened. The new checks hold it down: over
  a beat that comes, a line that is told, a name that changes the layout, a menu that is open;
- a thing was said to be in sight where the test had brought it there.

New in `ensemble.spec.ts`:
- **a piece on a device with little room:** one that Undo has gone back past is not written over by the next, and for as
  long as that one is not kept the page says so and leaving asks; one that has outgrown the room is there as it was
  before; a piece goes to its other place on the device before it is let go of in the first; what Redo came to is kept
  beside the step on show; and where nothing is kept, a piece the page has told of is Undo's until the page is left;
- **a press that is held:** the lanes keep still under whatever the mouse or a finger is held on (a lane, the ruler, a
  part's handle), past the edge of the window and past the piece's end, and go on with the beat once it is let go; a
  finger held still asks for the browser's menu, as Android does, and its press goes on; a press whose end nobody is
  told of is over once the pointer moves with nothing held down; with a part's More open, one tap on Close or Settings
  puts the menu away and does what it says;
- **a press straight after something is typed** does what it is on: on that part's handle, on the ruler of a piece it has
  made longer, on Undo, Redo, Next, Back and the piece's settings, on what a shorter name has moved. What is refused
  moves nothing, and why is told where it was typed;
- **two presses in one place:** the second does nothing to what has come there since the first (the lanes under Example
  and Save, "Move up" under More, a way to another page under Remove; a list, a box, or the words beside one, which would
  open it or bring a phone's keyboard up), and a quick press that is meant for another place or for the same button is
  taken;
- **what is in sight:** the piece's Settings and Play in seven low windows, whatever the page was scrolled to; on two
  phones, with a part's settings open, what the piece's open, and the button itself as it is pressed again to put them
  away; what a part's settings open, on five phones; where a part would come in, said in full beside its handle on every
  beat; and the lanes, which stay where they are as Play is pressed at the eight widths where the toolbar only just fits
  what it says.

**What a fourth reading found, of those mends (29 December).** Ten things on this page, and all ten held. Whoever tried
the mends for them found nine more. Two of these were faults of a mend, for a finger only: the browser makes a press of a
tap after the finger is lifted, and what had waited for the press to end had been done in between. New or stricter in
`ensemble.spec.ts`:
- **a finger is tried as a finger:** held on a lane, the ruler or a handle for longer than the browser takes to ask for its
  menu; sliding the lanes back and then at rest; put down again as soon as it is lifted; and on Pause, on a lane and on
  the ruler as the piece comes to its end. The lanes are still for all of it, the press does what it was on, and they go
  on with the beat after it;
- **a place typed while the piece plays** is not drawn under the press that comes next: the beat pressed is the beat that
  was seen there, and a part slid by its handle goes from where it was seen to be;
- **a quick second press on one thing** leaves open what the first opened (the piece's settings, a lane's head, its lane,
  a part's Settings and More), and a third does no more than the second. Where the browser does not count two taps as a
  pair they are one here all the same;
- **the toolbar in a low window:** that it stays where half a lane has room under it, and goes where it has not, on both
  sides of the edge, in three sizes of text, and as the window is made lower and higher again; and that the page opens where
  the piece ends by itself only where it has the room;
- **on a phone** the row with Close, Settings and More stays at the top of what is open, and one tap on each does what it
  says; what a part's Settings opens is in sight on a phone on its side and in larger text;
- **as Play becomes Pause** nothing moves in text of 24 px, and a handle's whole reach is in the lanes on the first beat;
- **a piece that Redo has only come into** is put away as it was left, by New and by Open.

**Their deliberate faults, one at a time.** In the rule for what is kept, 66: 63 failed a test at once, and three led to
two checks and a line that did nothing, which is out. In what is seen and pressed, 90: 81 failed a test at once, three a
stricter check since, and one a new one; four were parts of lines that did nothing, and are out; one changes nothing that
can be seen. In the mends of the fourth reading, 114, by someone who had not written them: 68 failed a test at once, and
27 a stricter or a new check since. Of the other 19, 18 change nothing that anyone can see. Ten of those are lines, or
parts of lines, that did nothing: seven are out, and three are left (one is for a press that a program makes, and two say
what a browser not tried here might do otherwise). And one did better than the page as it was.

That one, and what was looked at on the way, showed **six faults of the page itself**. Each is mended, and has a check that
fails without its mend: two fingers resting on the lanes, and one of them lifted, let the lanes go; each stop of the
keyboard along the toolbar moved the lanes by 2 px; the second of two taps on nothing, the first of which had put More away,
pressed what came under it; so did the second of two on More that fell between its choices, and one that fell beside the
button shut them; and Space, held on Pause as the piece came to its end, began it again. The other new checks: what is said
beside a handle is close to its grip, and at its right where there is room; a finger that the phone takes away; a part's
lane in sight in windows of every height from 620 px down to 540, and as the browser's text is made larger with the page
open; the piece's lists left open where a teacher has opened them; Play no higher than the button beside it in larger text;
three quick presses; and a part's settings on a small phone, at every place they are scrolled to, under the bar at their top.
Twelve more in those six mends and in the practice view's: ten failed a test at once, one a stricter check since (Enter on
Play is no press that is held), and one a new one (a key pressed straight after a tap is a press of its own).

**Not tested here:** video, which the page has not got. A real download folder, a real device's storage being full, the
page open in two tabs at once, and a file carried to another machine are not tried: a second visit here is the same
browser with its storage emptied. (Of two tabs with a piece in each, the one changed last is the one that is kept.) A
browser's own pop-up blocker is not tried: the test puts a `window.open` that refuses in its place. A private window,
whose storage is its own, is not tried. Firefox and WebKit run six of these tests in the pull request's checks and
nowhere else. No person has used the page: nothing here says a teacher finds it plain, or that it reads across a room.
Touch, a screen reader and a phone in the hand are untried.

## Track alignment

`src/audio/align.ts` measures a backing track against the full track it belongs with (`docs/plan.md`, "Alignment
check: F2 extended"). It is a pure module. The app runs it in a Worker when a project with both tracks reaches the
Result view, shows what it found in one line there, and plays the backing track where the full track is in a Backing
video once a correction is accepted (`src/audio/align-apply.ts`, `src/ui/align-panel.ts`, `src/project/alignment.ts`).

The measure's tests are unit tests on sound made by the fixture generator or in the test itself, where every delay,
speed and level is known exactly because each track is a function of time. The app's are browser tests that build or
open a project as a teacher would and read the exported video itself:

| File | What it holds |
|---|---|
| `test/unit/align.test.ts` | The parts (the transform, the resampler, the onset envelopes, the rough and the fine lag, the line through the windows, the advice), then acceptance row 1b.6 on the generated songs |
| `test/unit/align-pairs.test.ts` | Pairs made in the test: offsets to 3 s either way, drift to the limit and past it, the level, a missing section, an extra one, a backing track that stops early or starts late, a band that rests, sparse and quiet music, stereo and mixed rates |
| `test/unit/align-strangers.test.ts` | Recordings that are not a pair, or too poor to tell: 50 seeded mismatched pairs, two songs over the same clicks, a hum, hits the backing track lacks, noise, hiss, too little sound |
| `test/unit/align-songs.ts` | The helper: the fixture songs as functions of time (checked against a generated file, sample for sample), music that never repeats (`wandering`), a seeded generator and hiss |
| `test/unit/align-worker.test.ts` | The check off the page's thread (`src/runtime/align.ts`), with a stand-in for the Worker: the samples are handed over for good, the answer is the engine's, a failure or a stop is said, a late answer is ignored |
| `test/e2e/align-worker.spec.ts` | The real Worker in the built app, through the test hook `alignSongs`: it gives the answer the engine gives in Node on songs the browser decoded at another rate, and the page goes on answering while it works |
| `test/unit/align-apply.test.ts` | The corrected track (`src/audio/align-apply.ts`): a move with no change of speed keeps every sample; a change of speed is followed between the samples, from 110 Hz to 16 kHz, at 44.1 and 48 kHz, to half a percent either way; silence before the track's start and after its end; a few seconds at a time gives the same samples as the whole; the fixtures' late and slow backing tracks, corrected, line up |
| `test/unit/align-words.test.ts` | Every sentence the line and the panel can show (`src/audio/align-words.ts`), against results built by hand, and which result is applied by itself, offered, or neither |
| `test/unit/project-alignment.test.ts` | The saved correction (`timing.alignment`, format 0.2.2): what a file may hold, each way a record is refused whole and said, the two tracks it holds for, that only a project holding one is written as 0.2.2, and from the running app to the file |
| `test/e2e/alignment.spec.ts` | Rows 1b.8 to 1b.10 in the built app: projects just made and projects opened from a package, the line, the panel, Undo, save and load, and the sound of the exported Full and Backing videos |

Two kinds of sound are used because they fail differently. The fixture songs repeat exactly, a click every half second
and the chords every eight, so a beat, a bar or a verse along looks like the right place: they try the engine's defences
against taking one for the other. `wandering` never repeats, which is what most recordings are like, and showed faults
the fixture songs could not: a chance match with a low peak outvoting real ones, the second lag being marked down for
the missing section itself, and a band that rests being taken for a mismatch.

**Row 1b.6, clause by clause.** Each test asserts the row's own limit, and then a tighter one that is what the engine
does, so a change that loosens it fails a test before it reaches the row's limit.

| The row asks | The tests assert | Where |
|---|---|---|
| Offset error of 1 ms at most, for offsets up to 3 s | 0.03 ms at -3, -0.0105, 0.0026, 1.777 and 3 s; 0.05 ms on the fixture 350 ms late | `align-pairs`, `align` |
| Drift within 5 ppm on the 180 s fixture | within 0.5 ppm | `align` |
| Drift within 20 ppm on the 30 s fixture | within 2 ppm; within 1 ppm at 1,000, -4,000 and 4,800 ppm on made pairs | `align`, `align-pairs` |
| A 44.1 kHz backing against a 48 kHz full track gives a drift of 5 ppm at most | 5 ppm at most and `aligned`, both ways round | `align` |
| 50 of 50 seeded mismatched pairs score a confidence under 0.5 | 50 of 50, none over 0.35 | `align-strangers` |
| The different-song pair is incompatible and nothing is applied | `incompatible` (`weak`), advice `never`, no ranges | `align` |
| A missing section is partial, its range within 1 s | within 0.1 s on the fixture, 0.3 s on made pairs, whichever part of the song is found first | `align`, `align-pairs` |

**Rows 1b.8 to 1b.10, clause by clause.** All in `test/e2e/alignment.spec.ts`, in Chromium, unless another file is
named. "Just made" is a project built in the page from its files; "opened" is that project saved as a package and
opened in a page of its own.

| The row asks | The tests assert |
|---|---|
| 1b.8: on the aligned fixture the Backing export's decoded sound equals its entry in `test/expected/pcm.json` (fast path) | `micro`, just made: the check says `aligned`, nothing is held, Undo has no new step, and the Backing video's sound matches `pcm.json` as the export suite matches it (loudness window by window; the hash too with `GOLDEN_EXACT=1`). `export.spec.ts` goes on matching the Full and Backing videos of all seven reference projects, each of which is now checked on the way |
| 1b.8: on every existing project, until a correction is accepted | A project with the backing track 350 ms late, opened: the check reports it, nothing is held, and its Backing video's sound sits where the late track's does (within 5 ms of that file, and 350 ms behind the Full video's at each of four places, within 1 ms). A saved file of a project with no correction is 0.2.1 with no `timing`, and the 0.2.1 round trips of every reference project still give their committed files (`migration.spec.ts`) |
| 1b.9: after accepting a correction the backing lags the full track by 1 ms at most at 0, 60, 120 and 180 s in the exported audio | The three-minute pair with the backing track 300 parts in a million slow, just made (the check applies its own result): the Full and Backing videos, made frame by frame, decoded as a player decodes them and compared over two seconds at 0, 60, 120 and 177 s (the last three seconds stand for 180 s, where the song ends). Slow. The 30 s pair 350 ms late, lined up by the teacher: the same at 0, 10, 20 and 26.5 s |
| 1b.9: swapping the tracks clears the correction | The two cards pressed with a correction held: the project holds none, none is in force, and the pair is checked again as it then stands. (See the limits: the cards cannot be reached with a project open.) `project-alignment.test.ts`: a correction does not hold for its two tracks the other way round |
| 1b.9: one-track projects never show it | `image-board`, which has a full track only: no line, and nothing to check |
| 1b.10: each nudge changes the offset by exactly its amount | Twelve presses of the six buttons, through nothing and out the other side: the offset in hand is exactly 0.45, 0.46, 0.461 … -0.041 s, and the panel says so |
| 1b.10: a typed drift is applied as typed | 250, -37.5, 5000 and 120 parts in a million are used as typed; 9000 is refused and said, and the one in use stays |
| 1b.10: the loop plays 4 s from the placed point as a 50/50 mix, and A/B switches tracks | Placed at 10 s and at 20.5 s: the two loops are four seconds long, each quarter second as loud as the fixture's from that place (within 3%, and unlike the four seconds half a second on), the backing track's moved by the correction in hand; both at a half; the full track alone and the backing track alone at 1 and 0; the player's clock running |
| 1b.10: reset restores the automatic result | "Back to what the check found" after the teacher's own numbers: 350 ms and no change of speed in hand, and, accepted, the check's own again |
| 1b.10: "mark as checked" survives save and load | Ticked, saved as a project file (0.2.2, `checked` yes) and as a package, opened: held as checked, the line says so, and the tick is shown |
| 1b.10: each accepted change is one undo step | The teacher's numbers, the reset and the tick are three steps; nudging and typing are none; Undo takes each back in turn and Redo puts each back |

Beyond the rows: a project just made with a late backing track has the correction applied by itself and said, Undo
and Redo take it back and put it back, and leaving the view and coming back applies nothing again; a result that
arrives while the teacher is on another view waits for them, and makes no step of Undo meanwhile; the teacher's own
numbers are not written over when the pair is checked again; a check still running when the cards are swapped is
stopped; the panel has the keys while it is open; a backing track with a part missing and another song's are said and
never applied; a project opened in the same page begins without the last one's correction or check; recorded as it
plays, a corrected Backing video is moved too (slow).

**Every reference project with two tracks is now checked** as its Result view opens, in a Worker: about a quarter of a
second for a 30 s pair and two seconds for the three-minute one. `buildProject` waits for that answer before a test
begins, so the check is never still running under what a test does or times, and a benchmark does not share the
machine with it. For the reference projects, whose tracks line up, nothing is applied and no step of Undo is made.

**The corrected track** (`src/audio/align-apply.ts`). The plan has Release 1b change the backing track's speed with
the browser's own player and bring in its own resampler in Release 3a. The resampler is here now, for two reasons that
tests can show: a move with no change of speed keeps every sample exactly (the late fixture, moved by what the check
measured, is the backing fixture sample for sample over 1.3 million samples, but for the one where a note starts
exactly on a sample), and the listening loop plays the very samples the video will hold, in any browser. A tone read
300 parts in a million slow and 20 ms late comes back as the tone to 2 parts in 10,000 up to 12 kHz and 1 in 1,000 at
16 kHz; at half a percent either way, at 44.1 and 48 kHz, to 3 in 10,000 at 3 kHz. What the tests do not show is how
it sounds: nobody has listened to a corrected track.

**Row 1b.7** (a 3-minute stereo track analysed in 3 s in the Worker on the bench machine): **1.93 s**, the median of
three runs (1.93, 1.86 and 2.31 s), in Chromium, on the three-minute fixture pair decoded at 48 kHz and handed over as
two channels each, from the mixing on the page to the Worker's answer. `npm run bench` records it as
`align-check-stereo`. It was measured on a machine of the bench machine's description (a 2.10 GHz Xeon, 4 cores); that
it is the same machine is not known, and the scaling the benchmarks section asks for elsewhere has not been done. In
Node the same pair takes about 1.3 s. The fixture pair is lined up; a song of like bars with a large drift takes
longer (see the limits below), and has not been timed in the Worker.

**Silence.** Where the backing track has no sound at the place a window would line up, there is nothing to compare,
and the window is `quiet` and not counted. That is not a mismatch: the backing track is the song less its voice, so it
is silent wherever the band rests, as before it comes in under a voice singing alone. A backing track that plays
something else there is a mismatch (`weak` or `off`). Only a part of the song the backing recording does not reach at
all, before its start or after its end, is given as `unmatched`. A backing recording filled out with silence where its
band ought to be playing is therefore read as a rest.

**The numbers that are the engine's own.** The plan's thresholds are constants with the plan's values, and a test pins
them. The others were set on generated pairs:
- `PHAT_FLOOR` (0.01): a bin this far under an excerpt's mean cross-power counts for less than half in the phase
  weighting. At 0.001, hiss that the two tracks do not share filled the quiet bins and pulled a true pair's peak down;
  from about 0.03 the loudest bins decide, and the same chords at another tempo jumped from a peak of 0.08 to 0.52.
- A window's lag is out by up to 0.06 of a sample (under 3 millionths of a second) between samples: a parabola through
  the peak's three samples, which is as close as the plan's 1 ms needs by three hundred times.
- `accounted` gives full marks at 0.75. True pairs measure 0.98 to 1.00, however loud the voice, since a voice stops
  between words; two songs over one drum track measure 0.14 to 0.20.
- A window whose peak is under 0.1 takes no part in the line. Without that floor a chance lag that happened to fall
  within reach of the line joined the fit and tilted it (a missing section on one seeded piece then read 4 s out).

**Known limits.** Each is measured, and none is hidden by a test:
- **The 0.3 peak threshold has not been set on real recordings**, and none whose rights are cleared is in the
  repository. With hiss of its own on each track 30 dB under the music a true pair's median peak is 0.78; at 20 dB it
  is 0.43 and the confidence 0.38 (the offset still right to a thousandth of a millisecond, and not applied); at 10 dB
  the pair is called incompatible though the offset found is still right. The engine fails towards not applying.
- **A drift near the limit is followed through about a minute of song, not through a longer one.** Music that never
  repeats is measured at 4,800 ppm over 60 s, 3,000 over 120 s, 2,500 over 180 s and 1,500 over 240 s; at 4,800 over
  90 s and 4,500 over 120 s it reads `incompatible`. A song of like bars 180 s long at 5,000 ppm reads `partial` with a
  wrong offset. Nothing is applied in either case, but the plan gives 0.5% as correctable whatever the length, so this
  is short of the plan. Such a drift smears the rough lag the windows start from, and each excerpt's own peak; finding
  the drift from the windows before trusting one rough lag is the way through it, and is not done.
- **A full track with loud, regular hits of its own that the backing track lacks** can be given a confident wrong lag:
  with such hits at three times the band's level, a generated pair read 1,250 ms late at a confidence of 0.94. This is the one case found where a
  wrong correction could be applied by itself or offered.
- **Two different songs over one drum track are called `aligned` or `offset`**, as the plan's rule has it: their hits
  line up to the sample. Only the confidence (0.19 to 0.26, from `accounted`) stops a correction.
- **A backing track with its polarity turned over** reads as incompatible.
- **Too much drift** is called `speed` only between 0.5% and 0.6%. Past that the windows agree on no line and the pair
  is called `weak`, or even `offset`, at a confidence under 0.1. Nothing is applied.
- **Drift is not fitted where the windows span under five seconds** (a song of under about 15 s): a 13 s pair 400 ppm
  slow is given as an offset with no drift, 2.8 ms out at its start.
- **A backing recording that does not reach two seconds of the song** is `partial`, so not applied, though its lag is
  measured: one that starts 3 s into the song, or a verse into it, or stops early.
- **For a partial result, `offsetSec` is the lag of the part found first**, which can be the part after the cut.
- **The level** is good to about half a decibel on a short song: over a few seconds a voice is a little like the band
  under it by chance.
- **Where the band comes in at the very end of an excerpt**, that one window reads `weak`: a song with the voice alone
  for its first 8 s is measured and applied at a confidence of 0.8, not 1.
- **A clip of under about ten seconds is read in one window**, so nothing checks that window. Of 72 mismatched
  generated pairs, at 13 s none reaches a confidence of 0.3 and at 8 s the highest is 0.33; at 6 s four are called
  lined up at 1.00 (the same chords at two tempos, the same sound for their first bar, which is where the one excerpt
  was taken). Nothing is applied to a pair called lined up, but the confidence of so short a clip is not to be relied
  on. Reading three excerpts of a short clip would close this, and is not done.
- **The slowest case measured** is a song of like bars with a large drift, where many rival lags are tried: three
  minutes at 2,000 ppm take about 2.8 s in Node, against about 1.3 s for the three-minute fixtures. Row 1b.7's 3 s is
  for the Worker, where it is not yet measured.

**Known limits of the app's part.**
- **The confident wrong answer above now has a consequence.** A project just made from such a pair would have the
  wrong lag applied to its Backing video. It is said in the line and taken back by one press; nothing warns that it is
  wrong. No recording known to behave so has been tried, because no real recording has been tried at all.
- **Recorded as it plays, the millisecond is not shown.** A recording starts when the recorder does, a few
  milliseconds off from one recording to the next, so the test places the Full and the Backing recording each against
  its own source and asks that the two agree within 30 ms: enough to show the backing track was moved by its 350 ms,
  not that it is within 1 ms. The corrected track is the same one the frame-by-frame video is made with.
- **The two cards cannot be reached with a project open** (the first view has no way back to it), so the test of
  "swapping the tracks clears the correction" presses the cards where they are, hidden. It shows the rule holds in the
  code; no teacher can take that road today. The rule that a correction holds only for its two tracks, by content, is
  what protects a project whatever road is added later.
- **The listening loop's test reads what is being played**: which four seconds, moved by which correction, at what
  share, and that the player's clock is running. It does not listen to the loudspeaker. Whether a 50/50 mix makes a
  misalignment plain to a teacher's ear, as the plan expects, is not something a test here can say.
- **Checked in Chromium only.** The panel is a `dialog`, and the check needs `OfflineAudioContext` and a module
  Worker; none of it has been tried in Firefox or Safari, on a phone or tablet, or with a screen reader.
- **Memory.** The check holds both tracks decoded at once (about 64 MB each for three minutes in stereo) and a
  one-channel copy of each for the Worker; the panel decodes both again while it is open. It has not been measured on
  a classroom computer, and nothing stops a very long pair from being tried.
- **A correction of more than the track's length** leaves a Backing video with one sample of silence for its sound.
  The panel allows up to ten minutes either way and does not say when a move leaves nothing to hear.
- **In a short window the preview is smaller** by the height of the line, for a project with two tracks.

**Proving the tests.** The engine was broken on purpose, one line at a time, 81 ways, and its three test files run
against each break.
- The first run, against the first 98 tests, caught 60 of 81. The 21 it missed were of two kinds: tests that were
  missing, and parts of the engine that seemed to do nothing.
- **Parts that seemed to do nothing were not taken on trust either way.** Taking each out alone changed no test and
  none of 40 further scenarios; taking them out together broke five. So each was tried alone and in combination
  against some seventy cases, and four came out for good: reading windows off the line a second time, a first guess
  at the drift from the envelopes, preferring the smaller jump between two second lags, and trying the next two rough
  lags where no window lay on the first. Two that had looked unnecessary stayed, each now with a test that needs it:
  trying the rough lags nearly as strong as the first (a minute of music at 4,800 ppm), and the floor under which a
  window takes no part in the line (a missing section on one seeded piece).
- The run of the engine now, against 112 tests, catches **80 of 81** (79 in the whole run, and the eightieth by a test
  added for it and run against the breaks it bears on). The one it does not: in how alike two tracks are along a
  line, what they share is counted only over the windows on that line, and counting it over every window changes no
  test and none of the scenarios measured. The stricter form is kept.
- **The app's part was broken the same way.** 85 breaks of the saved field, the corrected track, the words and the
  corrected recording, against their four unit files: the first run caught 79. Of the six it missed, two were rules
  written twice (a correction for other tracks was left out by the state and again by the model; a project with one
  track was ruled out by a line that the comparison of the two tracks already covered), and the second copy came out;
  two were tests that were missing (a full track not named by content, the draft holding the app's own object); one
  was a break that could not show, written after the lines it was meant to cut off, and was written again; and one
  showed a fault: the samples at a track's two ends rang on into what should be silence. Outside the track there is
  now exactly silence, with tests for both ends. The run now catches **84 of 84** (two breaks went with the lines that
  came out, and the two for the old way of ending a track gave way to three for the new).
- 47 breaks of the page's own code and the panel, each against the browser test that should notice: the first run
  caught 43. The four it missed each needed a test that was not there: the teacher's own numbers kept when the pair is
  checked again; a check still running when the cards are swapped; the loop going round past its four seconds; and the
  list of stretches being shown (the test read its words, which a hidden list still has). With five more breaks for
  two rules added afterwards (a result applied by itself waits for the Result view; the panel has the keys while it is
  open), each caught at its first run, the run now catches **52 of 52**.
- A comparison of two long runs of samples that fails takes minutes to print, which made a break look like a test that
  never ends. The tests now say where two runs first differ.
- **One assertion passed by luck, and a run on GitHub's machines found it.** Row 1b.8's test said that the Backing
  video of a track 350 ms late was "nowhere within 10 ms" of the Full video, by the measure that later shows the two
  within a millisecond. That measure sees 50 ms either side of where it looks. A track 350 ms out is beyond its
  reach, so its answer was whatever chance likeness lay inside it: more than 10 ms on the machines that had run the
  test until then, and 1.8 ms on one that had not, where the test failed. No break of the app could have been shown
  by that line, and no run of the breaks could have found it, because the line was true by accident and not by what
  the app did. The test now looks for the track where it is expected, 350 ms on, and asserts that it is found there
  within a millisecond at each of the four places. The other uses of the measure are inside its reach (a millisecond
  after the move; 18 ms at one minute of the three-minute pair without its correction).
- **One read came too soon, and the next run on GitHub's machines found the same fault in named versions.** A browser
  shuts a dialog first and tells the page that it has shut a moment later, and the panel lets its sound go when it is
  told. The listening loop's test pressed Escape, saw the panel gone, and read the loop at once: on a quick machine
  the page had been told by then, on a slower one it had not. The read now waits for the sound to stop. Nothing in the
  app changed: the sound outlives the panel by the time the browser takes to say so.

## Named versions: Full, Reduced vocal, Backing only

One project, one set of pictures and cue times, three versions of its sound (`docs/delivery-plan.md`, "named versions
of the same song"; `docs/plan.md`, "Voice blend"). Full is the full track and Backing only the backing track, each
exactly as before there were versions. The Reduced vocal is the two mixed so that the singing is quieter:
`level × full + (1 − level) × gain × backing` (`src/audio/versions.ts`), made in the app by `reducedVocalSound`
(`index.tsx`) and asked for in a panel (`src/ui/versions-panel.ts`). What a project keeps is the level alone
(`versions.reducedVocal.voice`, format 0.2.3, `src/project/versions.ts`).

| File | What it holds |
|---|---|
| `test/unit/versions.test.ts` | The mix, sample by sample: the sum, channels, lengths, a part of the whole, what it refuses. When two tracks may be mixed, and each refusal with its words. Where the backing track is read for the mix. Each version's name on the page and in a file's name. The panel's words. The mix as a recording, made a stretch at a time. And from the check to the mix on a generated song: a backing file 400 ms late and a quarter louder, lined up and mixed, is the band as it was and the singing at a third |
| `test/unit/project-versions.test.ts` | The saved record: what a file may hold, what is left out and said, that only a project holding a Reduced vocal is written as 0.2.3 (one with a correction alone stays 0.2.2, every other 0.2.1), a board made from cards, and from the running app to the file |
| `test/unit/export-failure.test.ts` | One more: a Reduced vocal refused at export is told in its panel's own words |
| `test/e2e/versions.spec.ts` | In the built app: making, setting and removing the version, Undo, save and reopen; the three videos by name with the same pictures; the sound the app hands the encoder against the sum, and the sound in the video files against each other; each refusal on a real pair; the listening loop |
| `test/e2e/support/sound.ts` | The helpers `soundOf` (a file's sound as the page decodes it), `quarterLevels` and `near`, shared with the alignment tests |
| `test/fixtures/formats/0.2.3/basic-late-reduced.json` | A committed 0.2.3 file: a correction and a Reduced vocal, for the round-trip tests and for every older build to open |

**The task's "Done when", clause by clause.**

| Clause | Shown by |
|---|---|
| Each version exports by name | The three files are `…_full`, `…_reduced_vocal_35` and `…_backing`, of the kind the browser says it can make |
| With the same frames and cue times as the others | In each of the three: the middle of step 3 is the picture the app draws there (30 dB and over against it), step 3 shows until the frame before the change to step 4 and step 4 from the frame after (each 3 dB clearer than the other); the same number of frames, the same size, the same first and last frame times, the same length of sound |
| Full's sound is the full track | The Full video's decoded sound has the same hash as the Full video made before the project had a Reduced vocal |
| Backing's is the aligned backing, unchanged where no correction was accepted | The same, for the Backing video. (That a correction moves it is the alignment tests' row 1b.9.) |
| Reduced at level v matches the formula within a stated tolerance | **As the app hands it to the encoder:** every sample of three seconds from 0, 10 and 25 s is within one part in a million of full scale of `0.35 × full + 0.65 × gain × backing`, worked out in the test from the two tracks as the browser decodes them. The same for the track 350 ms late, read 350 ms on. **In the video file,** where the encoder is not exact: what is left of the Reduced vocal's sound once 0.35 of the Full video's and 0.65 × gain of the Backing video's are taken away is under 5% of it (1.2% to 1.4% measured, WebM with Opus), and against either of the other two alone over 15% (53% and 28% measured) |
| Each refused case has a test and its message | On real pairs in the app: a part missing; another song's track; a track 350 ms late, not lined up; a check that is not sure (eight seconds of backing under thirty of song, lined up by ear); a check still running; a check that could not be made (no Worker). One track: no button, and the rule says so. Each with the words the panel shows; all seven again, with their words, in the unit tests. And asked of the app itself (the hook `getReducedSound`), a refused mix is not made |
| A version survives undo, save and reopen | Made, set to 35%, by the keyboard to 40% and back, removed, made again: each one step, Undo and Redo through all of them. Saved as a project file (0.2.3, `versions`) and as a package, opened: held, shown, and its video can be made. Removed and saved: the file is 0.2.1 again |
| A file saved here opens in the older builds the compatibility check keeps | `npm run compat-check`: each of the four builds opens `0.2.3/basic-late-reduced`, shows what the file says, and saved again drops `versions` (and `timing`) as listed |
| The whole Chromium suite passes with A's tests untouched | The suite's count is in the changelog entry |

**Why the mix does not take the Backing video's place for the backing track.** The alignment check calls two tracks
within 2 ms "lined up" and moves nothing, so that small offsets never change a Backing video. That is right for a
video and wrong for a mix. A band added to itself a time τ apart is cancelled at 1 ÷ 2τ and its odd multiples: at
τ = 1 ms, at 500 Hz, 1.5 kHz and on (wholly at a level of one half; by 10 dB at 35%). So `place` reads the backing
track where the check measured it, to the sample, wherever that is within those 2 ms of where the Backing video plays
it. Measured here on a generated song at 44.1 kHz: a track 1.2925 ms late (57 samples) is called lined up and measured
at 1.2967 ms; one in step is measured at 0.0038 ms; a difference of speed of 1, 3 and 10 parts in a million at 1.05,
3.04 and 10.04. A difference of speed that would move the song's end by under 20 millionths of a second (less than a
sample) is left out, so that a pair with none is moved by whole samples and every sample of it is as it was. Where a
teacher's own correction is further than 2 ms from the check's, the mix reads the track where the teacher put it,
`byEar` is true and the panel says so: an ear sets a track to about a millisecond.

**Known limits.**
- **Nobody has listened to a Reduced vocal.** Every test is on generated tracks, where the full track is exactly the
  backing track with a voice added, so the band cancels to a hundredth. A released backing track is not its full
  track with the voice taken out: the two are finished separately, and how much of the band is then left changed by
  the mix has not been measured on any real pair.
- **The check does not tell which of the two tracks has the singing.** With the two chosen the wrong way round, the
  generated pair is still called lined up, at full confidence, with a level of −4.7 dB, and a Reduced vocal is
  allowed: it is then the band turned down and the singing at the wrong share, and the level runs the wrong way. The
  Full and Backing videos show the mistake (each plays the other's track), and the two cards cannot be swapped with a
  project open. A way to tell is known and not built: where the "backing" track has something the "full" track lacks,
  the gain over the whole song falls below the gain over its best-matched stretch.
- **A backing track with something of its own** (a guide tune in place of the voice) is one recording to the check,
  and is mixed with it: the guide is then heard in the Reduced vocal.
- **The thresholds are the plan's, unset on real recordings:** 0.3 for "another recording", 0.5 for "fairly sure".
- **A mix that rests on an ear** (a teacher's correction more than 2 ms from the check's) is as well lined up as the
  ear set it, to about a millisecond, which can sound hollow. The panel says so; nothing measures it.
- **Nothing limits the mix's level.** Where the gain is above 1 the sum can pass full scale, and the encoder then
  clips it. The generated pair's mix peaks under full scale; no other has been measured.
- **Recorded as it plays** (the path for a browser that cannot encode frame by frame), a Reduced vocal is the same
  recording handed over the same way as the other two; it has no test of its own.
- **The practice videos and the one continuous video are Full**, as before. One Reduced vocal a project, at one level.
- **The listening loop's test reads what is being played:** which eight seconds of each track, read where, at what two
  gains, and that the player's clock runs and the loop goes round. It does not listen to the loudspeaker.
- **Memory.** Making the mix holds three decoded recordings at once, some 200 MB for three minutes in stereo at
  48 kHz; the panel's loop holds the two tracks while it is open. Not measured on a classroom computer.
- **Checked in Chromium only.** Not in Firefox or Safari, on a phone or tablet, or with a screen reader.
- **The older-builds check does not yet open the files in the alignment build** (the one that knows 0.2.2 and not
  0.2.3). It is not on `main`, and it writes 0.2.1 or 0.2.2 by what a project holds, where the check expects one
  format a build. Its own loader was run on the 0.2.3 file by hand: it opens it, says it is from a newer version and
  has a section it does not know (`versions`), keeps the track correction, and saves it as 0.2.2 without `versions`.
  When that build is merged it joins `test/compat-refs.json`, and the check learns that a build can write two formats.
- **The button is on the line about the two tracks, not beside the Full and Backing videos'.** A fourth tile in the
  bottom bar sent it to a second row, and in a short window that left the picture a thumbnail.

**Proving the tests.**
- 101 breaks of the saved record, the mix, its rule, where the track is read, the words and the mix as a recording,
  against the unit tests: the first run caught 96. Of the five it missed, one was a copy made twice (the file's record
  was copied from the draft's, which is already a copy of the model's), and the second came out; four were tests that
  were missing: the model holding its own copy of the draft's record, a change of speed alone counting as a
  correction, two places more than 2 ms apart at the start that have met by the end, and a mix with more channels in
  the backing track than the full. The run now catches **101 of 101**.
- 70 breaks of the page's own code and the panel, each against the browser test that should notice: the first run
  caught 63. Of the seven it missed, two were rules already kept elsewhere, and came out with their breaks: the panel
  did not accept a level equal to the one held, which Undo already refuses as a step that changes nothing; and the
  export was told which button to give the focus back to, which the browser does by itself when the panel shuts. Five
  were tests that were missing or too weak: the open panel following a check that ends while it is open; the caution
  being hidden and not merely empty; the level in hand being the project's when the panel opens (the slider was
  checked, the level a loop would play was not); the level being said while the slider is still held; and the player
  being closed, not only forgotten, when the panel shuts. The run now catches **68 of 68**.
- Not broken, because nothing a person can do reaches them: the panel's own refusal to act on a press of a button it
  has disabled is tested by a scripted press; a view changing under the open panel by a scripted press of Back.
- **Two reads came too soon, and a run on GitHub's machines found one of them.** A browser shuts a dialog first and
  tells the page that it has shut a moment later, and the panel lets its sound go when it is told. The listening
  loop's test read the loop as soon as the panel was gone, after Escape and after a scripted Back: here the page had
  always been told by then; on one of GitHub's machines it had not, and the test failed with the loop still playing.
  Both reads now wait for the sound to stop. The app is as it was: the sound outlives the panel by the time the
  browser takes to say that it has shut.

## Whole PDF pages (KD55)

A PDF page has a page area, and the app has always read that and nothing else. A file can keep artwork outside it: a
board cut too tightly still holds the outer tiles the cut went through. A PDF chosen as the board is now looked round
for such artwork (`src/runtime/pdf-sheet.ts`), the Songboard card says in a few words what was found, and where part
is cut off, Start Project asks which to use, with both pages drawn (`src/ui/sheet-offer.ts`). The whole sheet is the page read that much
wider on each side (`src/runtime/pdf.ts`), and is kept with the project (`pages[].source.pageBox`, format 0.2.4,
`src/project/page-box.ts`). The owner's decision, 22 December 2026: "choose option 1 using reliable PDF page geometry.
Offer recovery beyond the displayed crop where the source contains recoverable artwork. Preserve the original and
report limitations honestly." What it does and what it measured are in `docs/verification/whole-page-feasibility.md`;
the saved record is in `docs/project-format.md`, section 2.11.

| File | What it holds |
|---|---|
| `test/unit/page-box.test.ts` | The saved record: what a file may hold, that a box which is not whole takes the page's source with it (where the file is read and where the model is built), that only a PDF's page may have one, that only a project with such a page is written as 0.2.4, and that the box goes from the running app to the file, back, and into the plan that puts a page's picture back |
| `test/unit/pdf-sheet.test.ts` | The looking, on runs of pixels: what is ink, the ring that is not read, each side's reach, a speck, the edge of what was searched; the page box from what was found, the point each side, the page too large; the search of a big page at a coarser scale; and every sentence the card and the question say |
| `test/unit/pdf-reader.test.ts` | Four more for the page reader: a page drawn wider, a page with no box drawn by the same call as ever, a part of a wider page, a box that is not one refused; and a wider page's name for the picture caches |
| `test/e2e/pdf-whole-sheet.spec.ts` | Through the module harness, in the browser: what looking finds on each of the sixteen page-area fixtures and on three ordinary boards; the page drawn that wide against the page as drawn today; a part of it drawn alone; the tiles the app's detector then finds |
| `test/e2e/whole-sheet.spec.ts` | In the built app: what the card says, and that nothing on the Upload view moves for it at three window sizes; the question, its words, its two pictures and its three ways out; each answer's project; Undo; save, package and reopen; the PDF's bytes; turned pages and pages that begin elsewhere; a PDF of two pages; a PDF swapped while another is being looked at; what cannot be had, and how Start says so; a tile of a wider page in a video |
| `test/e2e/known-defects/upload-define.spec.ts` | KD55's own test, now an ordinary one |
| `test/fixtures/formats/0.2.4/whole-sheet.json` | A committed 0.2.4 file, for the round-trip tests and for every older build to open |

**The task's "Done when", clause by clause.**

| Clause | Where it is shown |
|---|---|
| KD55's test is a normal test and its row is changed | `known-defects/upload-define.spec.ts`, "a PDF whose page area cuts the artwork can be read whole", tagged `@KD55`; the row above reads "fixed (pending release)" |
| A PDF that keeps artwork outside its page area offers the wider sheet | `whole-sheet.spec.ts`, "Start asks which to use, with both pages drawn"; `pdf-whole-sheet.spec.ts`, "looking round a PDF page for artwork outside it" |
| The teacher's choice is kept through save and reopen | `whole-sheet.spec.ts`, "kept through save and reopen" (the file, the package, and the file with the PDF dropped on it: the same picture, by the hash of its pixels) and "opened with the PDF already held"; `0.2.4/whole-sheet` in the migration tests |
| The original file is never changed | The reader has no way to write a PDF. `whole-sheet.spec.ts` finds the PDF's own bytes inside the package, and the app's copy still has the hash it is named by |
| Where nothing beyond the crop can be recovered, the page says so in plain words | On the card: "PDF Loaded. Nothing is cut off."; "PDF Loaded. Edges not checked." for a PDF that could not be read. At Start: "The whole sheet is too large to use", with why and what the project can use; and in the question, "It runs as far as was looked, so there may be more of it still." Each is read from the page by a test |
| Rotated pages and pages with a non-zero origin still read correctly | `crop-offset` and its three turns, in both files: the box found, the page's size, nine whole tiles. `rot90`, `rot180`, `rot270` and `origin-offset`: nothing found, and the page reader's own tests of them (`pdf-reader.spec.ts`) are as they were |
| No existing project's pictures change unless the teacher chooses the wider sheet: the golden frames stay as they are | A page with no box is drawn by the same call as before (a unit test reads the call). No golden frame changed. "The page as the PDF shows it" makes the project it always made, saved as 0.2.1. Every committed file of every older format loads as recorded |

**What is not proved, or not done.**

- **Nobody has looked at it.** No teacher has seen the question or its two pictures, and no real songboard has been
  through it: every PDF here is a generated fixture.
- **It does not know the sheet's size**, reads whatever the file draws outside the page (a bleed and a printer's
  marks as much as a tile), and looks only as far as the page's longer side. `paper-bleed` is the case in the
  fixtures: colour running 9 points past the page is found, and Start would ask about it.
- **One answer for the whole PDF**, and a project already made keeps its page.
- **A project started before the looking has ended is not asked.** It takes 31 to 160 ms a page on the fixtures. No
  test starts a project inside that time; the card's "Checking its edges…", said after half a second, has no
  test either, because no fixture takes that long.
- **In the page area of a wider page, up to 0.12% of pixels differ from the page as shown** (soft edges, and on a
  page turned a quarter, edges a pixel to one side). The test allows 0.2%. Nothing reads a wider page against the
  PDF's own MediaBox, which the app cannot know.
- **The millimetres in the question** are the points over 72, times 25.4, rounded: no test measures a print.
- **The board's own PDF** prints a wider page on paper of its own size, as it does any page of a PDF
  (`src/runtime/paper.ts`): the artwork at its true size with its clear paper, not the sheet it was first made on.
  That follows from the rule; no test prints one.
- **An older build that saves a whole-sheet project again drops the page box** (`test/compat-refs.json`), and the
  pictures cannot then be put back from the PDF. What it does when given the PDF was run by hand on the build of
  22 December 2026 (`cd007cd`), as a file with the PDF held and as a package: it says "The pictures for page 1, which
  could not be drawn from the file offered: its size differs from the project's" and shows none. The same build given
  a page that was only taller, which the point each side prevents, said "Restored: The pictures" and drew every tile
  from the wrong place. Neither is in the older-builds check, which opens files and has no board to offer.
- **Chromium only.** Not Firefox or Safari, a phone or tablet, or a screen reader. The question is a `<dialog>` like
  the others, named by its heading and described by what was found.

**Proving the tests.**
- 110 breaks of the saved record, the page reader's wider pages, the looking and the words, against the unit tests:
  the first run caught 106. The four it missed were tests that were not there: the box refused where the file is read
  (the model refuses it again, so the first refusal could go unseen); a picture's page given a box (the test had
  used a song, and a rule that let pictures through would have passed it); and two for a page too big to search at a
  pixel to a point, where the margin and the reach are in different units and the small fixtures cannot tell them
  apart. With the card's words rewritten and the too-large notice added, the list is 114, and the run catches
  **114 of 114**.
- 46 breaks of the Upload view's offer and the page's own code, against the browser tests: the first run caught 43.
  One miss was a test that could not lose its race (a PDF swapped while another is being looked at: the two looks
  took about as long as each other, so the older answer rarely came last; it is now three pages against one, dropped
  in one step). With the rewrite the list is 53, and one more miss was a check that a canvas nothing had been drawn
  on could pass (one pixel square is "square", and a clear pixel is not paper). The run now catches **51 of 53**.
- The two not caught, because nothing a person can do reaches them today: a wider page's tile going by its page's own
  name in the picture cache (the pictures are let go when a project starts, so two readings of one page never meet
  there; the name itself has a unit test); and keys reaching the page behind the question (no key acts on the Upload
  view).
- **What no break found, and a measurement did.** The card first said a whole sentence ("Nothing is hidden outside its
  page."), and a test held the view still for it at 1,366 pixels wide. At 1,024 the sentence wrapped, and the second
  line took its room from the file's own row: the row with the file's name and the button that removes it was left a
  sliver, and by the longest sentence, nothing. The card now says at most 31 letters, the too-large case is told at
  Start, and the test holds the view still at 1,024, 1,280 and 1,366 pixels wide for every outcome. A test at one
  window size had proved one window size.

## A round's and a canon's lanes: one size of card (KD28)

A round or a canon is drawn in lanes, one a voice: the voice's label at the left, then a row of tiles on cards in the
voice's colour, the tile being sung in the middle of the frame, those just sung before it and those to come after. The
cards in a row were three sizes, each the shape of its own picture, the nearest partly under the largest. The owner's
decision, 22 December 2026: "KD28: consistent card sizing within round and canon lanes, proportionate spacing, clear
focus emphasis and no image distortion." The arithmetic is `src/runtime/lane-cards.ts`, which names no canvas, so it is
tested without a browser; `drawVoiceConveyor` in `index.tsx` draws with it.

The rules, each a number a test holds:

- **One size.** Every card in a row is one size, and so in every lane of a frame.
- **Its shape.** A card is made for the shape most of the song's tiles are (the middle one of their shapes, never
  narrower than 2:3 or wider than 3:2), with a twentieth of its height as padding all round.
- **Its size.** As tall as its lane less 6% above and below and the ring (KD67); never larger than the conveyor's own
  main tile at the style's size for it ("Main tile", Size); and no wider than lets every card the style asks for
  stand whole between the lanes' labels and the frame's right edge, with 8 units clear (a unit is a pixel in a frame
  360 tall). The sizes of the tiles before and after ("Next tiles" and "Previous tiles", Size) do not apply in lanes;
  they still shape the part of a round or a canon before its lanes appear, which is the conveyor as it was.
- **The gap** between two cards is 12% of a card's width at the style's own "Gap between tiles" (150), and more or
  less in proportion to that setting.
- **The card in focus** has a ring 3 units wide and a card at 0.22 where the others' are 0.14 at most, and is at full
  strength while the others fade as the style says. The ring is the voice's colour where that stands out 3 to 1 from
  the lane (WCAG 2.2, 1.4.11), and otherwise the same colour a twenty-fifth darker at a time until it does, or
  lighter on a dark frame. On the style's own background the indigo and the red are their own colours (5.4 and 3.4 to
  1); the green and the amber are one and two steps darker (3.1 and 3.3 to 1, from 2.9 and 2.8).
- **A picture** is drawn in its own shape, as large as the card's inside allows, in the card's middle.

| Done when | What holds it |
|---|---|
| KD28's test is a normal test and its row is changed | `known-defects/result-exports.spec.ts`: "in round and canon lanes every card is one size" is an ordinary test. The half of KD28 that was never about lanes (the highlighted card following its picture's shape in the other styles) is KD130, open, with its own expected failure |
| Within a lane every card is one size, at two, three and four voices | The same test: rounds of three and two groups and canons of three, four and two voices (every number the app offers: a round has no fourth group), each at two tile sizes and at 640×360 and 1280×720: 56 lanes, every card within a pixel of its lane's highlighted card, and every lane's cards within a pixel of the first lane's |
| The spacing keeps its proportion | The same 56 lanes: every gap between two neighbouring cards is within half a hundredth of 12% of a card. "…the style's gap, its numbers of cards and its tile size change the row…": at twice the "Gap between tiles" every gap is 24%; with four cards after and three before, at both frame sizes and every number of voices, in a round and in a canon, the gaps are still 12%, every card is whole in the frame and none is under a label; with none either side each lane's one card is as tall as the lane allows. `test/unit/lane-cards.test.ts`: the share is the same in fifteen sizes of frame and lane |
| The card in focus is plain to see | Read from each frame's own pixels in the same 56 lanes: the ring's colour against its lane's is 3 to 1 or more; the ring is round the highlighted card and no other, 3 units wide, and is the voice's colour or a darker shade of it; no other card is drawn more than half as strongly. `test/unit/lane-cards.test.ts`: 3 to 1 or more for each of the four voices on each of 216 backgrounds, measured with the stave module's contrast, not this module's own; the voice's own colour kept wherever it already stands out; never plain black or white |
| No picture is stretched | "in a lane a picture of another shape is drawn in its own shape inside a card the same size as the rest": a round with one tile's box made half as tall and another's half as wide, at two moments and two frame sizes: each is drawn in its own shape (to a hundredth), as wide or as tall as a card's inside, in the middle of a card the size of the rest, once as the card in focus. In all 56 lanes above, every picture is drawn in the shape of what it was drawn from, to 1%, inside a card |
| KD67 and KD68 stay fixed | Their tests are unchanged and pass: "in round and canon lanes every card stays inside its own lane", and the two "canon: every lane draws the tile its voice is singing, through the loop and a unison finish" in `export.spec.ts` |
| The changed golden frames are in a commit marked `[visual]` | 36 of the 40 round and canon frames (the four before the first tile draw no card, and are byte for byte as they were). No other golden frame changed. `GOLDEN_EXACT=1 npm run test:e2e -- golden --repeat-each=3` passes |

**A spec can now give a tile another shape**: `resize` (`test/e2e/support/project.ts`) drags a tile's bottom right
corner in the Refine Grid view before the order is drawn, as a teacher would. No fixture board has tiles of two shapes,
and a picture put in a tile's place is fitted into that tile's box before a video draws it, so it was the only way to
put a picture of another shape into a lane.

**What is not proved, and what is left as it was.**

- "Plain to see" is measured (contrast, the ring's place and width, the others' strength); nobody has watched it. The
  before-and-after sheet is for the owner's eye, and no pupil has sung from it.
- The frames are drawn through the test hook, as an export draws them, at 640×360 and 1280×720. No video was exported
  and decoded for this, and 1920×1080 is in neither the lane tests nor the lanes' golden frames; the arithmetic has
  no size of its own (a unit test: twice the frame, twice the card).
- No lane test turns the practice stages on. A hidden tile's mask is drawn in the picture's own rectangle, as before.
- On a background of middling strength the ring is a deep or a pale shade, far from the voice's colour (on mid grey
  the indigo's ring is half as bright): 3 to 1 against such a lane leaves no other choice. The style's own background
  is pale, and there two rings change by 4% and 8%.
- The voices' colours, the lanes' wash and the labels are as they were. The labels' white text is 3.9, 3.3 and 3.2 to 1 on the red, the
  green and the amber: KD131, open, found while the rings were measured.

**Proving the tests.** Each break is one line of the new code changed, and the tests run against it
(scripts kept outside the repository).

- 96 breaks of the arithmetic in `src/runtime/lane-cards.ts`, against its 20 unit tests: **96 of 96** caught. The
  first run caught 96 of 97; the one miss was a rounding step that changed no answer, and it was taken out.
- 42 breaks of the drawing in `index.tsx` (what the row is made from, the card in focus, the cards, the pictures, the
  labels, the lanes' wash), against the four lane tests in the browser, with the golden frames left out on purpose:
  the golden comparison passes a change of a few pixels a card, so the lane tests have to read the drawing
  themselves. The first run caught 41. The miss was a canon whose cards were not kept clear of its label: with four
  cards after, the frame's right edge was always the limit, a canon's label is shorter than a round's, and the cards
  stopped short of it by chance. The test now also asks for one card after and four before, where the label is the
  limit; the missed break and the three other label breaks were run again and caught: **42 of 42**.
- **What no break found, and a measurement did.** The ring's contrast: nothing in the old tests or the new ones asked
  for it until the first new frames were measured, and two of the four voices' rings were under 3 to 1 against their
  own lanes. They always had been; a larger card had been doing the work. And two of the new tests' own expectations
  were wrong before the code was: a picture put in a tile's place is drawn into the tile's box, so the first test of
  "a picture of another shape" had no picture of another shape in it and would have passed on a drawing that
  stretched every picture.

## A video's length: a canon's whole ending, said before the video is made

A video ran as long as the song, or to a second and a half after the last tile in the order, or to a second and a half
after the last of a canon's *following* voices, whichever was longest. The leader was not counted. With "Finish in
unison" off and an "Ending loop" the leader repeats more often than the voices behind it, the leader stops last, and
the video stopped part-way through the leader's last pass of the loop. The owner's decision, 22 December 2026: "Retain
the complete leader's ending loop. Make the time and audio tail explicit. Do not invent audio or silently truncate the
performance."

What holds now, each a thing a test reads:

- **The length.** A video runs as long as the song, or to a second and a half after the last tile in the order, or to
  a second and a half after the last of a canon's voices to stop, the leader included, whichever is longest
  (`tileTimelineDuration`, `index.tsx`). Every video takes its pictures' length from that one place: the Full and
  Backing videos, a Reduced vocal's, each practice video, and each run-through of the one continuous practice video.
- **The sound.** As it was: a video's sound is its track, and where the pictures go on after it the rest is silence
  (`fitTrack`, `src/render.ts`). Nothing is played to fill it, and nothing is stretched.
- **The words.** Under the Quality buttons, before any video is made (`src/runtime/video-length.ts`, shown by
  `showVideoLength` in `index.tsx`): "Video: 35.5 s"; and, only where the pictures go on after the sound, a second
  line, "Sound ends at 30 s, then 5.5 s of pictures only." Lengths are told to a tenth of a second, and in minutes
  and seconds from a minute on. Where the videos are not one length each is named ("Full video: 30 s · Backing video:
  22 s", and a Reduced vocal's once one is made); where their sounds end at different times each is named in the
  second line. The two lines are what the Full video and Backing video buttons, and the Reduced vocal's video button
  in its panel, are described by (`aria-describedby`), so they are read out with the button. The second line's
  tooltip says what the preview cannot show: "The preview stops where the sound ends; the video shows the rest."
  (KD133).
- **Where the lengths come from.** Nothing is decoded to tell them. A project with one track is told from the song as
  the app decoded it for its waveform, when the project was made or opened; one with two tracks, from the two as the
  check of the two decoded them when the Result view opened, so its lines appear when that check has answered. The
  Backing video's sound is as long as its track is once the correction in force has placed it (`correctedLength`,
  `src/audio/align-apply.ts`); a Reduced vocal's is as long as the longer of the two.
- **Not on a Create page's video.** A board made on a Create page, and a ready-made activity, have two tracks that
  the app makes itself, with no check of the two; nothing is known of their lengths here, and the lines stay empty
  and take no room. Those pages are not See Song's to speak on.
- **No room taken.** The lines sit under the Quality buttons, as wide as those buttons and their label and no wider,
  in a bar that was already taller than them. The bar, the preview and the video buttons are where they were, to the
  pixel, with one line or two.

| Done when | What holds it |
|---|---|
| The video keeps the leader's whole ending loop | `export.spec.ts`, "canon: the video keeps the leader's whole ending loop, and the page says first how long it will be and where the sound ends": the reference canon with "Finish in unison" off and tiles 9 to 16 as the ending loop, repeated twice. The leader stops at 34 s and the last following voice at 30 s (the app's own canon probe). The video is 35.5 s (it was 31.5 s): the length the app works out, and the frames of the exported file, to a frame. Through 26.5 to 33.5 s the leader's lane shows the tile the leader sings, tiles 9 to 16 in turn. And `known-defects/order-sync-stages.spec.ts`, "with no voice left to come in, the leader still sings its ending loop, and the preview shows it" (KD86): a leader singing on alone, whose whole ending came after a video's end; the pictures now run to 23.5 s and to 27.5 s, a second and a half past the ending, where they stopped at 19.5 s |
| Before the export, the page says how long the video will be | The same test reads "Video: 35.5 s" before it exports. "canon: the length said follows the canon's settings, Undo and Redo": 31.5 s as the canon comes, 30 s with the canon off, back and forth with Undo and Redo, and the app's own length again with two voices. "micro: the last tile in the order sets the length…": "Video: 8.5 s". "basic with a shorter backing track…": "Full video: 30 s · Backing video: 22 s", and the exported Backing video is 22 s to a frame. "…starts late…" and "…starts early…": the Backing video named at 29.7 s and at 30.4 s once the track is lined up, one length again when the correction is undone, a Reduced vocal's video named as long as the longer, and the exported Backing videos those lengths to a frame. "image-board, which has one track…": one length |
| …and where the song's sound ends if the pictures go on after it | "Sound ends at 30 s, then 5.5 s of pictures only." in the canon test, "…then 1.5 s…" as the canon comes, "Sound ends at 8 s, then 0.5 s…" in micro's; the line is hidden and empty wherever the song lasts as long as the pictures (the canon off, basic, image-board). `test/unit/video-length.test.ts` (14 tests) holds the words: rounding to the tenth so that what is said adds up, minutes, one length or each by name, one sound or each by name, a third video, no videos |
| No sound is made up to fill the time after the song ends | The canon test decodes the exported video's sound: the song is heard to 30 s, and from 30.2 s to the end the loudest tenth of a second is under a thousandth of the song's level; the sound track is no longer than the video |
| Nothing is cut short without a word | For a canon: the test above. **Not for a round: KD132, open.** A round's following voices are not counted in the length, and where the song is shorter than the round the video stops before the last voice has finished: the reference round's stops with its third voice on tile 14 of 16. The checklist has recorded that since Release 0 (C10); it now has a number and an expected failure, and is left for the owner, because mending it makes such a round's video longer (the reference round's by 3.5 s) and changes eight of the round's golden frames and its expected sound |
| Tests pin the length and the words | The tests above, and the two that hold the page: "canon: the lines that say the length change nothing else on the Result view, in three sizes of window" (1024×768, 1280×720, 1366×768: the bar, the preview and both video buttons identical with one line and with two; both lines under the Quality buttons, inside the bar, clear of the video buttons; nothing to scroll to; the words 4.5 to 1 or more against the bar) "basic: nothing is decoded to tell the length, however often it is told" (every decode on the page is counted: three, the song for its waveform and the two tracks for their check, and still three after the length is told again; one for a project with one track); "two projects opened one after the other: each is told its own length" (three openings in one page, three decodes); and "a tune written on the stave: nothing is said of its video's length here, and the empty line takes no room" |
| The two checklist lines are rewritten to say what is true now | The two C11 lines under "Characterisation checklist" above, and the length line under "Exports" |

**What is not proved, and what is left as it was.**

- **A round's last voice is still cut short where the song is shorter than the round (KD132)**, and the page does
  not say so. The checklist already recorded it (C10); by what the owner said of the canon it is the same fault, and
  it is not mended here.
- **In a presentation that cannot draw a canon** (any but the Conveyor: KD27 is the warning about it) the video is
  still as long as the canon needs. That was so for the following voices and is now so for the leader's ending too:
  the last picture is held for that time.
- **The preview cannot show the part after the sound (KD133).** It plays the song and stops with it. The page says so
  in the second line's tooltip, which a pointer shows and a touch screen does not; the line itself says that the
  pictures go on.
- **The practice videos' own controls say nothing new.** Each practice video is the Full video's pictures at one
  stage with the Full video's sound, so it is as long as the Full video and what the two lines say of that is true of
  it; the one continuous practice video is that long for each run-through, with a title card before each. Neither
  practice button is described by the lines, the continuous video's whole length is said nowhere, and the practice
  note's "Each is the full song, so allow roughly N min" is as it was. No test exports a practice video of a canon
  whose leader stops last: they take their length from the same place, and the tests of their lengths still pass.
- **A Backing video in a project with no backing track** is the Full video's pictures with no sound, as recorded
  under "Exports". The page says one length for both, and where it speaks of the sound's end it speaks of the Full
  video's; it does not say that such a Backing video is silent. It did not before.
- **The lengths are told from the tracks as this browser decodes them.** The numbers were read in Chromium. A song
  that could not be decoded gives no length, and the lines then say nothing; the export's own message says what is
  wrong, as before. With two tracks the lines are empty until the check of the two has answered, which is a second
  or two after the Result view opens; nothing times that.
- **One branch no test reaches:** a project with no track at all is told nothing, whatever was decoded before it. No
  test has a project with no track and a song left over from the last one, and I did not find a way to make one.
- **Nobody has watched the longer video**, and no teacher has read the two lines. The sizes of window measured are
  three, on one machine; the lines were not looked at on a phone's width, where the bar wraps.
- The sound's end is told for the track as it is: a track that ends in a long recorded silence is "sound" to its end.

**Proving the tests.** Each break is one line of the new code changed, and the tests run against it (scripts kept
outside the repository).

- 43 breaks of the words in `src/runtime/video-length.ts`, against its 14 unit tests: **43 of 43** caught. The first
  run, on the module's first shape, caught 43 of 47. Two of the four misses changed no answer (where every video is one
  length, the first is the last) and were dropped; two showed cases no test had (three videos of which two are alike;
  two lengths less than a tenth of a second apart), and those were added. The module was then made simpler (a video
  with no sound needed no case of its own: the words never differed for it), and of its 43 breaks the run caught 42;
  the miss, two sounds of three ending together, became a case.
- 36 breaks of the length, the tracks' lengths, the showing, and the page's markup and styles (`index.tsx`,
  `resource-creator/index.html`), each run against the browser test meant to catch it, and against every length test
  before it was called a miss: **35 of 36**, each by the test meant for it. The one not caught is a guard: two tracks
  are told only from a check of the very files held (`alignRunCurrent`), as the line and the panel are. Every way
  found of changing the files held clears the check as well, so no test could make the guard act. It is kept because
  the line and the panel keep it. (An earlier shape of this code decoded the tracks to tell their lengths. It was
  broken 33 ways and its tests caught 31 at first; it was then changed for the reasons below, and this run is of the
  code as it is.)
- **What no break found, and the whole suite and a second look did.** Four things of my own were wrong before they
  were checked.
  - The first version decoded each track to tell its length. On a Create page that put the two lines on a video I had
    written they would not be on, and it made a test of Notation's Create fail in the whole suite, because that test
    holds back every decode on the page and counts them. That test is not mine and was not touched. The design was
    wrong, not the test: nothing needs decoding, since the app has already decoded what it has to tell of. The
    lengths are now read from those decodes, nothing is said on a Create page's video, and that test passes as it
    was.
  - A test of mine from before this work held the old rule for a leader singing on alone ("the leader's ending does
    not count"), and failed in the whole suite. It is the plainest case of what was cut: the whole ending. Its
    expectation is now the new rule.
  - I had written that a round's cut-off was a new finding: the checklist has recorded it since Release 0 (C10).
  - One test pressed the app's Redo to bring a correction back after the line's own Undo. That Undo takes the
    correction off as a new step, so Redo has nothing to bring back: "Line it up" puts it back, and the test now
    presses that.

## The evaluation example, and the checks only a device can make

`examples/evaluation-song/` is a board, a Full track, a Backing track and the project that times one to the other, all
generated by this repository. It is what the preparation-time protocol and the checks on real devices use
(`docs/verification/preparation-time.md`, `docs/verification/checks-by-hand.md`, and the playback gate in
`docs/verification/export-devices.md`).

`test/e2e/example-evaluation.spec.ts` holds the example to its README:

| What the README says | What holds it |
|---|---|
| The board and the two tracks are the generated fixtures, byte for byte | Each is compared with the file `test/fixtures/generate.mjs` has just written |
| Added on the first screen and followed by the project, the example opens whole | The tracks are sorted by their names; the report on the project says the pictures and both tracks are restored, and nothing is missing or repaired |
| Sixteen tiles in reading order, each timed to one of the first sixteen notes | One page of sixteen tiles; sixteen steps starting at 2 s, 3 s … 17 s, the last ending at 18 s |
| It opens on the last step, and the page says "Video: 30 s" | The view, the line under the Quality buttons, and no line about the sound ending first |
| The two tracks are one recording, in step | The check of the two tracks answers "aligned" |

**Proving the test.** The example was broken seven ways, one at a time: a step half a second late, a step missing,
the project naming another Full track, the project naming another board, a byte added to the board, a bit changed in
the Full track, and the Backing track replaced by the Full track. The test caught 7 of 7. The first run caught 4:
three of the breaks had changed fields of the project that the app does not read (a time under a name it does not
use, and the files' names where it goes by their contents), so they broke nothing. They were rewritten to change what
is read.

**What is not proved.** Everything the documents are for. Nobody has run the protocol. No exported file is recorded
as played on a Windows computer or an iPad. Nothing has been tried on a phone, a tablet, Safari or a screen reader,
with an MP3, or through a classroom's speakers. Each is recorded as outstanding where it is described, and stays so
until its row is filled in from the device itself. The four videos made on 23 December for the playback gate were
measured with FFmpeg's tools on the machine that made them, which says what the files are and nothing about where
they play.

## Module harness

`test/harness/index.html` is a page in the test-mode build that imports
`src/detect.ts`, `src/scaffold.ts` and `src/render.ts` without the app, so their
results can be checked on their own (`test/e2e/harness.spec.ts`):

- `detectTiles` on every synthetic board page, at several sensitivity
  thresholds, against the results recorded from today's code in
  `test/expected/detect/`. At the default sensitivity every drawn frame is found,
  empty ones included;
- scaffold mask drawing (a golden image) and mask colours (`test/expected/masks.json`).
  The masks are drawn in a dark blue, not the picture's own mask colour: that is
  white, like the picture's background, and would hide their corners, edges and
  insets. Recorded as it is: the mask-colour cache is keyed by the caller's key,
  so a different picture asked for under the same key gets the first picture's
  colour. That was the cause of KD14 while the callers keyed it by the tile's page
  and box; since slice B1 they key it by the picture's image key, so the check
  holds as written;
- the fast export path's codec choice (`test/expected/codecs.json`);
- the whole sheet of a PDF page (slice B2, commit 0; KD55): page 1 of each page-area
  fixture drawn as today and as its whole MediaBox (`wholeSheet`,
  `test/e2e/pdf-whole-sheet.spec.ts`, `@whole-sheet`). The artwork the page area cuts
  off comes back, and nothing in the page area moves; pdf.js does not say what the
  MediaBox is, so the test takes it from the fixtures. The record is
  `docs/verification/whole-page-feasibility.md`;
- looking round a PDF page for artwork outside it, as the app does (`findSheets`, the
  same file; "Whole PDF pages" above): what is found on every page of every page-area
  fixture and of three ordinary boards, the page drawn that much wider against the
  page as it is drawn today, a part of it drawn alone, and the tiles the app's
  detector finds on it;
- the PDF page reader (`src/runtime/pdf.ts`), page by page against the way the app
  drew a PDF page before the reader existed. The harness keeps a copy of those
  steps (`legacyPage`) as the oracle; the reader's canvas must equal the oracle's,
  pixel for pixel, on every board PDF and every page-area fixture, and the reader
  must leave the bytes it was given whole (`test/e2e/pdf-reader.spec.ts`). Its
  page geometry, call order and source ids are checked in Node, against the real
  pdf.js and against a stand-in (`test/unit/pdf-reader.test.ts`).

Record these again only in a commit that intends to change them:

```
SEESONG_RECORD=1 npm run test:e2e -- harness --update-snapshots=all
```

## Benchmarks

```
npm run bench                       # measure this working tree once
npm run bench -- --compare <ref>    # <ref> against this tree, 3 rounds each (see Comparing)
npm run bench -- --baseline         # write bench/baseline.json (3 rounds, medians)
```

Not part of `npm test`. `scripts/bench.mjs` makes a test-mode build of this tree
(and, with `--compare`, of `<ref>` in a temporary git worktree, with this tree's
`node_modules` when the lockfiles match and its own `npm ci` otherwise, built
with that `node_modules`' Vite). It serves each build with `vite preview` on its
own port (4175 and 4176), and runs `bench/bench.spec.ts` with
`playwright.bench.config.ts`: one worker, the same browser build, fonts and
audio rate as the tests. A ref can be compared only if it has the test hook,
so from Release 0 on.

Every run makes its own builds and worktree, in new folders, and removes them
when it ends, also after a failure or when it is stopped. Ctrl+C, or SIGINT or
SIGTERM sent to the run, stops the step in progress; the run then cleans up and
ends by that same signal, so a shell reports 130 (SIGINT) or 143 (SIGTERM), and
a loop or script that ran it stops too. A second Ctrl+C, more than a second
after the first, quits at once and prints the commands that remove what the run
leaves; a worktree already being removed is removed all the same. A run ended by
a signal it doesn't handle (`kill -9`, or SIGHUP when its terminal closes)
leaves its folders behind without a word, under `seesong-builds` in the system's
temporary folder: remove its worktree with
`git worktree remove --force <folder>` (`git worktree list` shows it), and the
rest with `rm -r`. No run reuses another's; `--keep-worktree` keeps the worktree
for inspection, also when the run fails or is stopped. A run refuses a port that
something already answers on, which it would otherwise measure in place of its
own build. Wrong options exit with 2, and a run that fails (a build, a server or
a Playwright run) with 3, so 1 means only that a measure is worse.

What is measured (`bench/bench.spec.ts`):

| Measure | Project | How |
|---|---|---|
| `fast-export-720p`, `fast-export-1080p` | `long` | the fast export's own loop (`renderFast`) over 60 s: drawing, video frames and VP9 encoding, without audio or a download |
| `realtime-export-wall-per-video-sec` | `basic` | a real-time (MediaRecorder) Full export: wall time ÷ video length |
| `realtime-frames-captured` | `basic` | video frames in that file ÷ the frames a 30 fps video of that length has |
| `progressive-export-wall-per-video-sec` | `micro` | the progressive video: wall time ÷ video length |
| `draw-360p-<mode>-median` / `-p95`, `draw-1080p-…` | `long` | drawing one preview frame (then reading one pixel back), at 120 times through the song, in each of the six modes |
| `heap-after-build` | `long` | used JS heap after garbage collection, once the project is built |
| `heap-peak-1080p-export` | `long` | the highest used JS heap during the 1080p export, sampled every 200 ms |
| `renderer-rss`, `renderer-peak-rss` | `long` | the renderer process's resident memory now and at its highest (`VmRSS`, `VmHWM`; Linux only) |
| `heap-after-50-undo` | `long` | used JS heap after 50 undo snapshots, made by stepping the word-band slider back and forth |
| `hash-songs`, `hash-songs-plain` | `long` | naming both songs by their contents (SHA-256, as the loader does): the median of 5 runs over bytes read once, summed over the two songs (about 31.7 MB), with the browser's own implementation and with the plain one a page that isn't secure has to use. Builds that don't name files by content have no such measure, so a comparison shows it as new. The board's time is recorded in the details, not compared (a synthetic board is a few kilobytes) |
| `align-check-stereo` | `long` | the alignment check on the project's two songs in its Worker (criterion 1b.7), each decoded at 48 kHz and handed over as two channels: from the mixing on the page to the Worker's answer, the median of three runs |
| `package-save`, `package-open`, `package-open-renderer-peak` | `long` | Save all, from the click to the download, and opening the package it wrote (about 30 MB) in a fresh browser, from when the page has the file to "loaded successfully"; and the peak resident memory (`VmHWM`) of that fresh page's own renderer once it has opened. The package is chosen by its path: a buffer handed to the page crosses the browser protocol, and that alone took the renderer to about 1 GB. On 18 December: 0.52 s, 1.06 s and 330 MB, against 0.81 s and 292 MB for opening the project file with its board and songs already held. Builds without the package have no such measures, so a comparison shows them as new |

Deviations from the plan's list: the real-time path is measured on `basic` (a
30 s song), not a 20 s clip, because a real-time export always records the
whole song.

**Comparing.** `--compare <ref>` first makes one warm-up run, which isn't counted
(`--warmup <n>`, 0 to 5), so the first run's cold caches count against neither
build. It then runs the two builds alternately, three rounds each (`--rounds
<n>`, 3 to 10): the ref, then this tree, in every round, so no two counted runs
in a row are of the same build (the warm-up, on the ref, comes just before
round 1). A measure fails only when all three of these hold
(`scripts/lib/compare.mjs`, checked by `test/unit/bench-compare.test.ts`):

- its median is more than 20% worse than the ref's. A draw p95 fails only
  beyond 50%. The frames a real-time recording captured, a share near 1 by
  design, fail when they drop by more than 0.02: a 20% limit would let them
  lose one frame in five. Where the ref's median is 0, any rise is more than
  20% of it, so the next two conditions decide (the change column shows –);
- it is worse by more than its noise floor (0.25 ms for a time, 2 MB for memory,
  0.02 for a ratio), so that a 20% swing in a very small number never fails on
  its own;
- its rounds are worse beyond chance: a one-sided exact rank test
  (Mann–Whitney U, a tie counting as half) gives p ≤ 0.05, shown in the `p`
  column. With three rounds each, that means every round of this tree is worse
  than every round of the ref.

What the limits and the rank test each do, on the two recordings of
`bench/baseline.json` in Release 0's history: their six rounds of each measure,
of the same code, split every way into two builds of three rounds (20 ways).
A median more than 20% worse would have failed unchanged code in 7 of the 20,
each time on a draw p95, whose rounds varied by up to 2.8 times within one
recording; the 50% limit for draw p95s alone removes those failures.

The order and the rank test are for what these recordings didn't contain: a
burst of other work on the machine, which slows every timing in the runs it
spans. Simulated on the same 20 splits, with each build's rounds placed in its
runs in every order, and a burst in every position that makes each timing in
its runs 1.25, 1.6, 2 or 3 times as long, a comparison of unchanged code fails
(any of its measures) as follows:

| Burst | Limits and rank test | Limits alone |
|---|---|---|
| none | 0% | 0% |
| over two runs | 0% | 40% to 60% |
| over three runs | 2% to 7% | 40% to 50% |

A burst over two counted runs slows one round of each build. The limits alone
still fail, because the two medians move by different amounts, depending on
which of its rounds the burst slows; the rank test doesn't. A longer burst can
slow two rounds of one build, which then fails a measure only if its third round
is also worse than all of the other build's. (Were the order swapped every
round, a burst over two runs could slow two rounds of one build: 9% to 17% of
such comparisons would fail even with the rank test.)

The rank test costs power: a slowdown of 25%, 30% or 50% in every round of a
measure where lower is better, other than a draw p95, is caught in 78%, 86%
and 95% of the splits, against 88%, 97% and 100% with the limits alone, and a
doubled draw p95 in 92%, against 99%. A failure, or a change near a limit, is
worth confirming with more rounds (`--rounds 5` or more), which let a change
show despite some overlap.

Each run's numbers, and a summary, are written to `bench/results/` (git-ignored).

**The baseline.** `bench/baseline.json` holds Release 0's medians over three
rounds, after one warm-up run, each with every round's value, round 1's counts
and sizes (`details`), and a description of the machine they were measured on
(CPU, cores, memory, browser version, default `AudioContext` rate, device pixel
ratio, software rendering, and the load average as round 1 began, which
includes the warm-up run). It is a
record, not a gate: later releases' limits are checked with `--compare` on one
machine. Absolute limits in later releases (1b.7, 3a.6, 4.5) apply to that
machine; elsewhere they are scaled by the ratio of the Release 0 build's results
on the two machines.

**Private runs.** With `SEESONG_PRIVATE=1`, specs come from
`test/private/projects/`, `SEESONG_BENCH_PROJECT=<name>` measures that project in
place of `long`, `basic` and `micro`, and every result is written under
`test/private/bench/`. A private run never writes `bench/baseline.json`.

## Comparing exports

```
npm run compare-frames -- <ref>
```

Builds `<ref>` and this tree as `npm run bench -- --compare` does, runs
`bench/compare-frames.spec.ts` against each, and compares:

- the RGBA pixels (SHA-256) of every frame `exportFrameAt` draws at 1280×720 for
  `micro`'s single video, each stage video and the progressive video, and of one
  frame a second of `long`'s single video;
- the decoded audio (48 kHz, SHA-256) of the fast path's Full and Backing videos
  of `micro` and `long`.

It lists the first differences and exits 1 if anything differs; its other exit
codes, and `--keep-worktree`, are as for `npm run bench`. Later releases use it
to show that exports are unchanged.

## Compatibility with older builds

```
npm run compat-check                        # every build in test/compat-refs.json
npm run compat-check -- --only "Release 0"  # one of them, by its name there
```

A saved project has to open in the builds teachers already have: a page left open,
a copy kept offline, a colleague who has not refreshed. `test/compat-refs.json`
lists the older builds that must open what this build saves. Each is a git commit
and the format that build writes itself; today they are the merge of Release 0 and
the build just before format 0.2.0, both writing 0.1.0, the build just before
format 0.2.1, writing 0.2.0, and the build just before format 0.2.2, writing 0.2.1.
The script builds each in a
temporary worktree outside the repository, as `npm run bench -- --compare` does
(a build whose lockfile differs gets its own `npm ci`), serves its test build and
runs `bench/compat-check.spec.ts` against it. For every committed file of every
format (`test/fixtures/formats/`) and the four-note warm-up, the older build must

1. open it with no uncaught error in the page, and say it loaded;
2. show what the file says (its title, tiles, reading order and timings), read from
   the file's own fields, which every format keeps, not by either build's loader;
3. save it again as a file of its own format, changing only what `resaveChanges`
   in `test/compat-refs.json` lists.

And offered a package (`.seesong`, slice A+), each older build from before the package
must read it as a project file, say it could not parse it, and leave the project it has
open as it was (criterion A+.7). The build just before 0.2.2 is from after the package
(`packages` in the list): offered one, it must open it and show the project inside.

The script needs each listed commit in the local copy of the repository. A copy
fetched without its history (as a hosted session's is) lacks the older ones; fetch
them by their ids first (`git fetch --depth 1 origin <id> <id>`), or the script stops
before it builds anything.

What an older build loses is a documented list, not a surprise. Every one of them
writes empty names under `sourceFiles`, because a project opened from a file holds
no files to name (the names are only hints; this build keeps them). For a 0.2.0
file a build older than 0.2.0 also drops the ids, the asset list and each page's
source, and writes its own version number; for a 0.2.1 file a build older than 0.2.1
also drops `resources`, the music a board made from cards was made with (the format
files of 0.2.1 include such a board, `made-rhythm`, so the loss is seen); for a 0.2.2
file a build older than 0.2.2 also drops `timing`, the backing track's place against
the full track (the one format file of 0.2.2, `basic-late`, is a project that holds a
correction; a project that holds none is written as 0.2.1, so there is no other kind).
Its Backing video there plays the backing track as its file has it. For a 0.2.3 file
(`basic-late-reduced`, a project that holds a correction and a Reduced vocal) every
build on the list drops `versions` as well: the Full and Backing videos are as they
were, and the Reduced vocal has to be made again. For a 0.2.4 file (`whole-sheet`, a
project whose page is read wider than its PDF shows it) the build just before 0.2.2
keeps each page's `source` and drops the `pageBox` inside it; the older ones drop the
whole `source`, as they always did. The page keeps the size it was saved with, so
after such a re-save the PDF's own page no longer fits it and the pictures cannot be
put back from the PDF ("Whole PDF pages", above, has what that build does when it is
given the PDF). A file older
than a build's own format is brought up to it: the fields the build adds and the
version it writes are its format's, not losses. Nothing else may change, and over a full
run a listed change that no file shows is an error too, so the list cannot go
stale. The four-note warm-up is written by hand with fewer fields than a build
writes, so the fields a build fills in for it are not losses and are not checked;
what a build drops or alters still is.

It builds every older build, so it takes minutes and is not part of `npm test`.
Exit codes: 0 every build opened every file as listed; 1 a file or the list
differs (the Playwright report above names the build and the file); 2 the
arguments are wrong; 3 the run failed (a build, a server or Playwright).
`--keep-worktree` keeps each build's worktree for inspection. CI runs it on a pull
request that changes a file that defines the save format (`src/project/`,
`test/fixtures/formats/`, `test/e2e/migration/`, `test/compat-refs.json` and the
check's own files) and when started by hand; after any other change that could
alter what is saved, run it yourself. When a release is merged, append its merge
commit and the format it writes to `test/compat-refs.json`.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and every push to `main`,
on Node 22:

- **Lint, build and unit tests:** `npm ci`, `npm run lint` (the type check and
  every repository check), `npm run build` and `npm run test:unit`.
  `npm audit --omit=dev` runs as a report that doesn't fail the build.
- **Chromium tests, in three shards:** the Playwright headless shell
  (`npx playwright install --with-deps --only-shell chromium`) and FFmpeg (for
  the stand-in AAC encoder, `support/aac.ts`), then every
  browser test except those tagged `@slow`, split three ways (`--shard=1/3` to
  `3/3`) and run side by side. In one job they take about 11 minutes on a 4-core
  machine with CI's 2 workers. Each shard uploads its report and results if
  anything fails.
- **Slow Chromium tests:** the tests tagged `@slow` (`long`'s three-minute
  exports), in a job of their own alongside the shards.
- **Firefox and WebKit:** the `@smoke` tests, with no golden frames, in a job
  that doesn't block. They are 37 of the browser tests: the app's start, the routes, the start menu and the areas'
  pages, the exports, and since 25 December 2026 the journeys a pupil and a teacher make in Rhythm, Pitch and
  Notation: a round of each kind of ready-made activity (hearing a card, dictation, reading a note, writing a tune,
  a tune in a moving and in a kept key), Rhythm's tapping (the beat, a rhythm, an echo, real presses of the pad, the
  tap-timing check), the Teaching settings by pointer and by keyboard, the ways between a section's Resources and
  its Create by pointer and by touch, a tune written on the stave on a computer and on a phone, a note's length
  chosen by the keys, and a tune and a board of cards made into a video. A test is given the mark only when it passes in both browsers, and says what
  happens and not how many pixels something is.
- **Older builds open the saved files:** `npm run compat-check`, on a pull request
  that changes a file that defines the save format, and when started by hand (it
  fetches the whole history to build the older builds). Its results are uploaded,
  also when it fails.
- **Benchmarks:** only when started by hand (`workflow_dispatch` with *bench*
  ticked); the results are uploaded, also when the run fails. CI runners are not
  the bench machine: these numbers describe one build on one runner. Compare
  builds with `npm run bench -- --compare <ref>` on one machine.

Every step also runs locally through the npm scripts.

## Private runs

`test/private/` is for checking real boards and songs locally. It is git-ignored,
as a folder or as a link to one, and `npm run lint` fails if any file in it is
tracked. `npm run test:private` uses `playwright.private.config.ts`. It builds
every spec in `test/private/projects/` through the UI (`projects.spec.ts`) and
round-trips it through save and load (`migration.spec.ts`, whose tests of the
synthetic historical files run too). The other suites use the fixed synthetic
projects, so they aren't run.

Every path a private run can write to is inside `test/private/`: results,
snapshots and the report. Run it without `--output`. With `SEESONG_PRIVATE=1`,
each test stops before it opens a page if its output or snapshot folder is
anywhere else (`test/e2e/support/test.ts`). `npm run dev` listens on every
network interface, so `vite.config.ts` stops it serving anything under
`test/private/` (`server.fs.deny`); test runs use `vite preview`, which serves
only the build. Nothing from a private run goes into a commit, a pull request or
a PR description.

In a private run, specs come from `test/private/projects/`, and file names in them
are read from `test/private/` first. A private spec names its board files with
`boardFiles` and gives its tap times with `taps` (N + 1 times for N steps), since a
real song has no generated onsets.
