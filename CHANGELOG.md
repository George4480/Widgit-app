# Changelog

Intentional changes to what the app looks like or does are listed here, with the
tests whose expectations changed with them. Anything not listed is meant to be
unchanged; Release 0's regression suite checks that.

## Unreleased — UI overhaul: the app is built like a songboard

The interface is redesigned so that every action can be pressed without
scrolling or zooming, and so that it is made of the same things as the product's
output. A songboard cell is a picture with its word underneath; every control in
the app is now a picture card with its word underneath. This is an intentional
change to the look and layout of every view. It changes no project format, no
export, and no drawing code: the golden frames are untouched, and the preview
canvas is still 640×360 inside.

### Intentional changes

**Layout: everything on one screen**

- On a window at least 900 px wide and 540 px high, the page is exactly as tall
  as the window. The work area takes what is left and scrolls inside itself, so
  the buttons that matter are never below the fold. On a narrower or shorter
  window the page flows and scrolls down, as before, with the bottom bar kept in
  view. On a phone (600 px or narrower) the bottom bar is no longer pinned (pinned,
  it covered a third of the screen): its groups stack one to a row, and each tile
  is a third of the window wide.
- **The price of the words under the cards is height.** On a 650 px-high window
  the app bar is about 91 px and the bottom bar 98–112 px, so the Set Order board
  is about 130 px tall and the Refine Grid board about 260 px. Both scroll inside
  themselves, and every control stays in reach, but a teacher working on a short
  window sees less of the board than before. A taller window gives the board the
  difference.
- One slim app bar: the brand, the five steps and the project tools share one
  row. Below 1100 px the title is dropped and the brand mark stays; below 920 px
  the steps take a row of their own. On a phone the words under the steps and
  tools are dropped (the ring and number still mark the current step, and screen
  readers still read every name) and the tools wrap as two rows of four.
- Per-view layouts:
  - Refine Grid and Set Order: a tool rail beside the board; the Order view's
    audio player sits in the bottom bar. Refine Grid sizes its rail from the room
    it really has, and on a very short window the rail becomes three columns. On
    a flowing page (below 900 px) the rail is rows, and Refine Grid's Fill, Match
    and Clear join them instead of stacking in a column of their own.
  - Sync: the strip, cue and timeline on the left; the Record tile, speed, round
    and scaffold settings on the right (the speeds stay in view under the Record
    tile); the audio player in the bottom bar.
  - Result: the preview and its transport on the left, the style panel on the
    right. The panel scrolls inside itself; the transport, the presentation
    styles and every export are always in view.
  - Upload: the drop zone, the three cells and four action tiles fit together.
    "Import from Video" moved from its own strip into the action row. On a phone
    the four actions are a 2 × 2 grid and their words may take two lines.
  - "Add your own image as a tile" is a button in the Refine Grid header that
    opens a small panel.

**The look: picture cards, with the word underneath**

- **A control is a card with a picture, and its word hangs underneath it**, as the
  word hangs under a symbol on a board. The word is still inside the `<button>`
  in the page, so it is still the button's name, a click on it still presses the
  button, and every test that reads a button's text still reads it; only where it
  is drawn changed. Choices between words that have no picture of their own (the
  quality, stage and repeat chips; the preview buttons; "Mark round loop";
  "Apply to all frames"; the nudge chips) keep their words inside, as small chips.
- **Size follows the picture, not the word.** Controls come from a small scale,
  and a control gets the size its picture needs to be clear. Controls with the
  same job are one size; jobs differ. The scale was set by drawing the pictograms
  at 28, 40 and 56 px: plain glyphs (arrows, undo, save, the moon) read at 28, the
  detailed ones (the five steps, the speeds, the video badges) do not read below
  about 40, and the presentation diagrams tell apart at 87 px but not much below.

  | Job | Card | Picture |
  |---|---|---|
  | Header tools (Undo … Help) — plain glyphs | 46–54 px | at least 30 px |
  | Steps, tool rails, speeds, transport — detailed pictures | 54–66 px | at least 36–40 px |
  | Back, Next, Reset, the exports | 62–76 px tall, 132–184 px wide | at least 44 px |
  | Record, and the Upload actions | 84–112 px tall | at least 48 px |
  | The six presentation styles | about 115 × 72 px | diagram about 100 px wide, at least 80 |

  The word under a card may be a little wider than the card (the six
  presentation styles are the tightest case), but never so wide that it is cut
  off or meets its neighbour's word.

  Rows are deliberately not forced to one size: shrinking the detailed pictures to
  match the plain ones would make them unclear, and a picture that is unclear when
  it is small needs a bigger card, not a matching one.
- **Words that carry the direction.** The rail's two Pan buttons and two Zoom
  buttons were captioned `Pan` and `Zoom`, with the direction only in an arrow
  glyph that is now a picture. They read `Pan up`, `Pan down`, `Zoom out` and
  `Zoom in`, so the word on the screen and the button's accessible name tell them
  apart. The playback-speed label is `Speed:` (it was `🐢 Playback speed:`) so the
  row fits beside the three speeds; screen readers still read "Speed of
  playback".
- **Colour says what a control does:** yellow = go on (Next, Start, Play, Record),
  lavender = everyday tools, pink = take something away (Clear, Delete, Start
  Over), peach = media and exports, mint = the finished thing (Full Video), grey =
  quiet (Back). A soft grey offset shadow, no border. An indigo ring marks the
  one that is on or where you are, the same ring that marks the word being sung in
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
- **Page and lettering.** The page is the pale blue of the videos, and lettering
  is Andika (SIL Open Font Licence, bundled in `src/assets/fonts/`; no font
  request leaves the page). Reduced motion keeps working.
- **The Record tile** says what it will do in its own colour: yellow to start,
  pink while recording, lavender (an everyday tool) once timings exist and it
  reads RE-RECORD SYNC. Its words no longer end in an arrow glyph.
- **Button text.** Theme, Contrast, Motion, the Order loop toggle and the Record
  tile are built from a pictogram plus words. The words are unchanged except
  that the emoji and arrow glyphs are gone. The timeline's previous/next-tile
  buttons and the crop dialog's previous/next buttons now have accessible names.

**Dark mode and high contrast: every word readable**

The words under the cards sit on the panel, not on a coloured tile, so each
theme has to colour them for the panel they hang over. Checking that turned up
faults that were there before this change, and two that it introduced.

- **High contrast is now a theme of its own.** Every panel is black with white
  words and a white edge; every control is cyan or yellow with black ink. The
  panels take their colours from tokens, so the theme is one block that redefines
  them (`--surface`, `--text` and their neighbours) instead of a patch per
  selector. Before, a card's title was dark navy on black (`rgb(25, 27, 42)` on
  `rgb(18, 18, 18)` on `main`: 1.1:1) and the status and helper lines
  (`rgb(86, 92, 114)`) 2.8:1, where 4.5:1 is the minimum; the first drafts of
  this change spread that to the headings and captions, and put white words on a
  white bottom bar.
- **High contrast: a word wrapped.** "Refine Grid" under its step is 70 px wide in a
  70 px slot, and high contrast puts a 2 px border on each step, which takes 4 px of
  the slot, so the word wrapped onto a second line and hung over the edge of the
  steps' box. The cause was in this change: `text-wrap: balance` is a shorthand that
  also switches wrapping on, and it came after `white-space: nowrap`, so no word
  under a card was ever held to one line. Fixed by putting `white-space` after it,
  and the steps may spill 22 px (was 14) so the word has room in every theme.
- **Dark mode:** the done-step check was white on light mint (1.8:1) and now uses
  dark ink; the Upload drop zone turned light when the pointer was over it, under
  light words (1.1:1), and now stays dark; the filled Upload cards are lavender in
  every theme, so their words use the card's own dark ink.
- **Upload: remove a file.** On a short window (650–700 px high) a card that
  held a file cut its file row off, so the × beside the file could not be pressed
  and a single file could only be removed with Clear All. A card that holds a file
  now draws its picture a little smaller, and the × is a 32 px target (it was
  16 × 22 px).

### [fix]

- **KD49** — at phone width, a click on Contrast or Motion no longer shows the
  words its label hides. (Moved here from Release 1a 6f; KD47 and KD48 stay
  there.)
- High contrast and dark mode text contrast, and the Upload file `×`, as above.
  None of these was in Release 0's list of known defects; `@C17` now covers them
  and passes.

### New test

- `@C17` (`characterisation/c17-window-fit.spec.ts`), eight cases:
  - At 1366 × 650, 1280 × 720, 1920 × 950 and 1024 × 700 the page never scrolls,
    and every action a teacher uses each time can be pressed where it stands (the
    point at the centre of its on-screen part is hit by the control itself).
  - Every tile is a picture card: its word is underneath the card, centred, and
    neither clipped by an edge, covered by another control, nor run into by a
    neighbour's word; the card itself is where a pointer lands (a card covered
    or clipped while its word is not is a fault); its picture is inside the
    card, clear of the word, and at least as big as its job's floor above; and
    tiles with the same job are one size. A panel that scrolls (the style and
    scaffold panels, the strips) may cut a card at its edge; that is not a fault.
  - At 768 × 1000 and 390 × 800 the page may scroll down but never sideways, and
    the cards, words and sizes hold. Every control, including those below the
    fold, is scrolled to the middle of the window before it is checked. (The first
    version of this check left out everything below the fold, which hid two real
    faults at 390 px: the Upload action words ran into one another, and "Follow
    the sheet" ran into "Spotlight". Both are fixed above.) Result is checked with
    its style panel closed, as a phone opens it, and open.
  - A word must fit in the room it hangs in: a word wider than its slot, which
    would be cut off or run under a neighbour, is a fault. So is a word that wraps
    onto more lines than its card reserves (one, unless its role says two): a
    wrapped word always fits its box, so that is the only check that sees it.
  - In dark mode and in high contrast at 1366 × 650, every visible word has at
    least WCAG AA contrast (4.5:1, or 3:1 for large text) against what is
    physically behind it. Disabled controls are exempt; the current step, which
    is disabled but marks where you are, is not.
  - Each job names how many tiles it must find, so a renamed class cannot make a
    check pass by matching nothing.

### Tests whose expectations changed

Colour pins on the old palette now pin the new token values, and assertions on
the text of a control no longer include its emoji or arrow glyph (the picture is
an SVG and adds no text). Nothing else about those tests changed. Moving the
words under the cards changed none of them, because the words stay in the
buttons.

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
- `@C05` "custom picture (board mode, through Upload Image)…" — two tiles that show
  the same picture may differ by less than 10 (was 3). The Define canvas is drawn at
  the size of the room it has, so the two tiles sit at different sub-pixel positions
  and a few samples on the picture's edge differ: 0.0 to 4.7 across window widths of
  1000 to 1920 px, with 1280 px at 3.6 in this layout. A different picture still
  differs by more than 40, as the same test asserts.
- `@KD49` — now a normal test (it was an expected failure); the expected-failure
  Record-tile text in `known-defects/order-sync-stages.spec.ts` loses its ↺.

Renaming the rail captions (`Pan up`, `Pan down`, `Zoom out`, `Zoom in`) and the
speed label changed no test: the tests find those buttons by id.

## Unreleased — The logo

The app's logo, the eyes-and-quavers mark over "SeeSong", is now the first thing
on the page: in the middle at the top of the app bar, on its own. The artwork is
the owner's own, cut from a 2048 px JPEG: ".co.uk" is taken out of the picture,
"SeeSong" is centred under the mark, and the off-white background is
transparent. The app bar's layout changes (below). No project format, export or
drawing code changes, and the golden frames are untouched.

### Intentional changes

- **The logo is the app's title.** The whole logo, the mark with "SeeSong" under
  it, is centred at the top of the app bar by itself. The live "See Song" text
  that sat beside a small mark, and the small mark's lavender tile, are gone. The
  logo is the page's one `<h1>`, and its picture is named "See Song" (its `alt`)
  at every width. That also closes a gap that was there before: the title was
  `display: none` below 1100 px, so on a tablet or phone the app bar gave a screen
  reader no name for the app.
- **Three layouts.** The bar is a grid whose areas move; its parts are the same.
  - From 1000 px wide: one row, the five steps on the left, the logo in the
    middle (76 px tall) and the tools on the right. The logo is as tall as that
    row, so the bar is no taller than it was and the window-fit page keeps all its
    room: 97, 99, 93 and 103 px at 1024 × 700, 1280 × 720, 1366 × 650 and
    1920 × 950, as before.
  - 900 to 999 px: the logo (84 px tall) on a row of its own, the steps and the
    tools side by side beneath it. The bar is 189 px tall.
  - Under 900 px (a tablet or a phone): a column, all centred: the logo (120 px
    tall), the tools, then the steps. The bar is taller than it was: 332 px at
    390 px wide (it was 252) and 313 px at 768 px (it was 185), so what follows
    starts 80 and 128 px lower. The logo's height is one value, `--logo-h`, on
    `.app-bar .header`, if that is too much.
- **In the middle.** The logo is exactly in the middle of the bar from 1134 px
  wide, and at every width under 1000 px. Between 1000 and 1133 px the steps and
  the tools are not the same width, and the logo gives way rather than overlap
  either: it can sit up to 39 px to one side (38.9 px at 1000 px, 16.9 px at
  1100 px).
- **A picture for each bar.** The navy "See" cannot be seen on a dark bar, so the
  app has two pictures of the logo and the bar shows one: the light picture on the
  light theme, and the dark picture on the dark theme (chosen with the button, or
  by the computer's setting while nothing is saved) and in high contrast, whose
  bar is always dark. The dark picture is the same logo with the wordmark in the
  app's own dark colours, "See" in the text colour and "Song" in a lighter purple;
  its mark is unchanged. The wordmark against its bar: "See" 16.6 : 1 and "Song"
  6.1 : 1 on the light bar, 14.1 and 6.8 on the dark one, 16.5 and 7.9 in high
  contrast (4.5 : 1 is WCAG AA for text). Each is 320 × 420 px, held to 256 colours
  so that it is about 16 KB (full colour is about 93 KB), which moves a colour by
  1.3 levels of 255 on average. `docs/brand/README.md` says how they are made, and
  `docs/brand/make-app-logos.py` makes them again, byte for byte, from the master.
- **The browser tab's icon** is the mark (a 32 × 32 PNG) where it was the 🎵
  emoji. A 180 × 180 touch icon is new, for a tablet's home screen: the mark on the
  logo's own off-white. At a real 16 px the mark is a small coloured card; the eyes
  and the note read from about 32 px.
- **`docs/brand/seesong-logo.png`** is the whole logo as a transparent PNG, the
  master: 1056 × 1360 px, for slides and print. The app shows the two smaller
  pictures made from it.

### Not changed

- **The app's name.** The logo's picture reads "SeeSong"; the page title, the
  README, the file names and the examples read "See Song" (two words), and the
  logo's `alt` is "See Song". "See Song" is also the `app` marker inside every
  saved project file, which the loader checks, so a rename is more than wording.
  Which spelling is the name is the owner's to settle.

### Tests

- **New row `@C18`** (`characterisation/c18-brand.spec.ts`), eleven cases:
  - The logo is one image, decoded, at least twice the size it is shown at, in the
    right proportions, served from this site, and named "See Song" as the page's
    one level-one heading. No words are written beside it: the heading has no text,
    and nothing in the bar reads "See Song".
  - At fifteen window sizes, from 1920 × 950 to 320 × 640, it is in the middle at
    the top by itself, inside the bar, the height the layout gives it (76, 84 or
    120 px), with no sideways scroll. In the one row it has 8 px or more clear of
    the steps and of the tools, the bar is no taller than the steps need (16 px
    more), it is centred in the bar's height, and it is within 1.5 px of the middle
    from 1134 px (within 45 px below that). Above the steps and the tools, it is
    within 1.5 px of the middle with both below it.
  - In six states (light; dark by the button; high contrast on the light theme;
    dark and high contrast; the computer asking for dark with nothing saved; the
    computer asking for dark with light chosen) the right picture shows, "See" and
    "Song" each reach 4.5 : 1 against the bar (read from the picture's own pixels)
    and more than 45% of the mark's box differs from the bar (measured 55%, 79% and
    79%).
  - The tab icon and the touch icon are the page's only icons, are served from this
    site as PNGs, and are 32 × 32 and 180 × 180 px.
  - The master is transparent at its corners and holds two bands, the mark and the
    wordmark: the mark square, the wordmark seven letters (so no ".co.uk") and
    narrower than the mark, centred under it to within 1.5 px.
  - The two app-size pictures are 320 × 420 px; the light one is the master made
    smaller (1.8 levels of 255 apart on a 160 × 210 grid, where the same picture
    2/64 of its width out of place is 18 apart); the dark one has the same mark (0.3
    apart) and a light wordmark (45 apart).
- **Each case was checked by breaking what it guards**, thirteen ways, and failed
  where it should: the dark picture never shown (the four dark states fail); only
  the high-contrast rule missing (one case); only the computer's dark setting
  missing (one case); the logo shifted off-centre, on the left of the row, or last
  in the stacked layouts, or the one row never used (the placement case); "See
  Song" written beside it, or its `alt` removed (the naming and placement cases);
  the logo 120 px tall in the one row (the placement case); the logo hidden (every
  case that looks at it); the dark file replaced by the light one (seven cases),
  and the light file replaced by the dark one (three).
- **`@C17`'s collision check was corrected.** On a page that scrolls (a tablet or a
  phone), it kept a pinned bar's boxes in page coordinates, which depend on where
  the page was scrolled when each box was read. With the logo's extra height the
  Set Order view at 768 × 1000 tripped it: the bottom bar's "Back" word, read at
  one scroll position, was compared with a strip button read at another and
  reported as overlapping. The screenshots show no overlap. A pinned bar's boxes
  are now kept relative to the bar and compared only with what is in the same bar,
  and the window-fit sizes (which never scroll) are compared as before. A real
  overlap inside the bar still fails (checked by moving "Back" 135 px onto the audio
  player: "its word is clipped or covered by #order-audio-player").

### Tests whose expectations changed

None in a test that exists on `main`. `@C17`'s collision check was corrected, as
above; its expectations are the same. `@C18` is new on this branch: its first
version, which expected a decorative 40 px mark and a title shown at 1100 px and
wider, was replaced by the cases above before it merged.
