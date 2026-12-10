# Changelog

Intentional changes to what the app looks like or does are listed here, with the
tests whose expectations changed with them. Anything not listed is meant to be
unchanged; Release 0's regression suite checks that.

## Unreleased — UI overhaul: the app is built like a songboard

The interface is redesigned so that every action can be pressed without
scrolling or zooming, and so that it is made of the same things as the product's
output: symbol tiles. A songboard cell is a picture over a word on a rounded
card; every control in the app is now one of those. This is an intentional change
to the look and layout of every view. It changes no project format, no export,
and no drawing code: the golden frames are untouched, and the preview canvas is
still 640×360 inside.

### Intentional changes

**Layout: everything on one screen**

- On a window at least 900 px wide and 540 px high, the page is exactly as tall
  as the window. The work area takes what is left and scrolls inside itself, so
  the buttons that matter are never below the fold. On a smaller or shorter
  window the page flows as before, with the bottom bar kept in view.
- One slim app bar: the brand, the five steps and the project tools share one
  row. Labels collapse to pictures as the window narrows (the current step always
  names itself).
- Per-view layouts:
  - Refine Grid and Set Order: a tool rail beside the board (two columns of
    square tiles); the Order view's audio player sits in the bottom bar. Refine
    Grid sizes its tiles from the room the rail really has, because the app bar
    wraps to two rows on a window about 1000 px wide, and on a very short window
    the rail becomes three columns of smaller tiles.
  - Sync: the strip, cue and timeline on the left; the Record tile, speed, round
    and scaffold settings on the right; the audio player in the bottom bar.
  - Result: the preview and its transport on the left, the style panel on the
    right. The panel scrolls inside itself; the transport, the presentation
    styles and every export are always in view.
  - Upload: the drop zone, the three cells and four action tiles fit together.
    "Import from Video" moved from its own strip into the action row.
  - "Add your own image as a tile" is a button in the Refine Grid header that
    opens a small panel.

**Look: one component, the symbol tile**

- **Tiles.** Every control is a tile: a picture over a word, rounded, with a soft
  grey offset shadow and no border. Colour says what a tile does: yellow = go on
  (Next, Start, Play, Record), lavender = everyday tools, pink = take something
  away (Clear, Delete, Start Over), peach = media and exports, mint = the
  finished thing (Full Video), grey = quiet (Back). An indigo ring marks the one
  that is on or where you are, the same ring that marks the word being sung in
  the videos. An empty upload cell is a dashed outline; it becomes a tile when a
  file arrives. Tiles stay light in dark mode, like the pictures on them.
- **Pictograms replace emoji and symbols** in every control (62 drawings in one
  SVG sprite at the top of `index.html`, helper in `src/ui/pictograms.ts`). They
  are original artwork in the style of a symbol board: a bold outline and flat
  colour. Nothing now depends on which emoji a computer has. `npm run lint`
  fails if a pictogram is named that is not drawn.
- **Pictures instead of sentences.**
  - The six presentation styles are chosen from a picture of each (conveyor,
    follow the sheet, spotlight, phrase line, now/next, vertical), with the full
    description kept for screen readers.
  - Playback speed is a turtle, a walker and a runner.
  - The long hint above the Order and Sync views is one short line; the full text
    is still read out by screen readers.
  - The choice groups (quality, stages, repeats) are small tiles with the ring on
    the chosen one.
- **Page and lettering.** The page is the pale blue of the videos, and lettering
  is Andika (SIL Open Font Licence, bundled in `src/assets/fonts/`; no font
  request leaves the page). Dark mode, high contrast and reduced motion keep
  working.
- **The Record tile** says what it will do in its own colour: yellow to start,
  pink while recording, lavender (an everyday tool) once timings exist and it
  reads RE-RECORD SYNC. Its words no longer end in an arrow glyph.
- **Button text.** Theme, Contrast, Motion, the Order loop toggle and the Record
  tile are built from a pictogram plus words. The words are unchanged except
  that the emoji and arrow glyphs are gone. The timeline's previous/next-tile
  buttons and the crop dialog's previous/next buttons now have accessible names.

### [fix]

- **KD49** — at phone width, a click on Contrast or Motion no longer shows the
  words its label hides. (Moved here from Release 1a 6f; KD47 and KD48 stay
  there.)

### Tests whose expectations changed

Colour pins on the old palette now pin the new token values, and assertions on
the text of a control no longer include its emoji or arrow glyph (the picture is
an SVG and adds no text). Nothing else about those tests changed.

- `@C14` "on a new page Upload is the current step…" — the current step is a
  lavender tile ringed in indigo, with ink lettering and an indigo number badge;
  other steps use the muted text colour.
- `@C14` "Sync and Export: every earlier step is done…" — a done step carries a
  green number badge.
- `@C14` "Start Over…" — the button text is `Start Over` (was `↺ Start Over`).
- `@C15` "the button switches between light and dark…" and "with nothing saved,
  the computer's dark preference applies…" — page background `#f0f8ff` (light)
  and `#15132f` (dark); body text `#1b1740` and `#efeeff`; the theme, contrast
  and motion buttons read `Dark`, `Light`, `Contrast`, `Normal` without the emoji.
- `@C15` "the button turns body.high-contrast on and off…" — the plain page
  background is `rgb(240, 248, 255)`, and it has no gradient.
- `@C07` the round-loop toggle reads `Mark round loop`, `Done marking` and `Edit
  round loop` (the 🔁 is now a picture).
- `@C08` the Record tile reads `START RECORDING (TAP)`, `TAP TO START FIRST
  SYMBOL`, `TAP TO PLACE NEXT` and `RE-RECORD SYNC`; the timeline's previous and
  next tile buttons have no text; Reset reads `Reset Recording`.
- `@C10` the two "Preview … coming in" buttons lose the leading ▶.
- `@C11` the stage-export button reads `Export practice videos` (was `🎬 …`).
- `@KD49` — now a normal test (it was an expected failure); the expected-failure
  Record-tile text in `known-defects/order-sync-stages.spec.ts` loses its ↺.
