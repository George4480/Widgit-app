# Changelog

Intentional changes to what the app looks like or does are listed here, with the
tests whose expectations changed with them. Anything not listed is meant to be
unchanged; Release 0's regression suite checks that.

## Unreleased — Result settings: each group is a drawer

The style panel in the Result view was one drawer holding nine groups of
settings, so it was all or nothing: open, it was one long column to scroll
through, on a phone as on a wide window. Each group is now a drawer of its own,
so a teacher opens only the group they want. This is an intentional change to the
look and behaviour of that panel. It changes no project format, no stored
setting, no export and no drawing code: the controls inside the drawers are the
same elements with the same ids, and the golden frames are untouched.

### Intentional changes

- **Nine drawers: Presentation style, Staged scaffold removal, General, Main
  tile, Next tiles, Previous tiles, Extra cues, Round and Canon.** Each is a row
  with the group's picture, its title (and its note, where it had one) and a
  chevron, and each opens and shuts on its own: opening one shuts none of the
  others. A drawer is the group's old section made a native `<details>`, so Space
  and Enter work on a focused row with no script, and the focus ring is drawn
  inside the row. No new artwork: the pictures are ones the app already has.
- **A phone opens the panel as a short list.** The Style button still opens and
  shuts the panel, and the panel still starts shut on a window 760 px wide or
  narrower. Opened, it is now nine shut drawers in place of nine groups open at
  once. A wider window opens every drawer, so the panel starts exactly as it
  was, and a teacher can shut what they do not need. The width is read each time
  the Result view is entered, as the panel's always was. On a window 600 px wide
  or narrower a drawer has 8 px of room at its sides instead of 14, so that the six
  presentation styles in the first drawer keep their size: with the wider margin
  they came to 79.3 px at 390 px wide, under their 80 px floor; with this one they
  are 83.3 px.
- **A shut drawer still says what is on.** Staged scaffold removal, Extra cues
  (any of its three), Round and Canon show an "On" mark while their switch is on.
  The mark is text that is hidden until the switch inside it is checked, so it
  follows a click, undo, redo and loading with no script of its own.
- **The conveyor-only drawers still go whole** in the other presentation modes:
  Main tile, Next tiles, Previous tiles, Extra cues, Round and Canon are hidden
  there as their sections were; Presentation style, Staged scaffold removal and
  General stay.
- **Not changed, and worth knowing:** whether a drawer is open is not
  remembered. It starts afresh each time the Result view is entered, as the
  panel's does, so a phone user who opens Round has to open it again next time.
  On a wide window every drawer still starts open, so the column is as long as
  before until the teacher shuts some, and even with all nine shut the rows
  (about 700 px) are taller than the panel at 1280 × 900 (462 px), so it still
  scrolls inside itself a little. On a phone the panel is about 720 px tall
  with its drawers shut and about 3,150 px with all nine open.
- **Not changed, and below the floor.** Under 390 px wide the six presentation
  styles are smaller than their 80 px floor (73 px at 360 px, 78 px at 375 px).
  They were smaller still before the drawers (about 70 and 75 px by the same
  arithmetic), and `@C17` checks that floor only at 390 and 768 px. A two-column
  layout under about 380 px would fix it; that is a separate change.
- The code that marks the panel as "following the sheet" finds the panel by its
  id. It used to take the first `<details>` in the Result view, which would have
  been ambiguous once drawers sat inside the panel.

### New tests

- `@C10` "Result view: settings drawers" (`characterisation/c10-result.spec.ts`),
  five cases:
  - There are nine drawers, in order, all open on a wide window, and shutting one
    hides only what is inside it; shutting two more and opening the first again
    leaves the rest as they were.
  - A drawer's row takes the focus, and Space and Enter shut and open it.
  - A phone (390 × 800) starts with the panel shut; the Style button opens it as
    nine shut drawers with none of their controls in reach; opening one shows its
    controls and no one else's, and a second opens beside it.
  - Follow the sheet hides the six conveyor-only drawers whole and keeps the
    other three; the conveyor brings all nine back.
  - The "On" mark shows on a shut drawer for each switch (Extra cues: each of its
    three), is hidden when the switch goes off, and follows undo and redo.
- `@C17` is extended, and gains one case. On a phone the style panel is now
  checked as a list of shut drawers, then with every drawer open; on every window
  the nine rows must be there, at least 44 px tall, pressed where they stand (the
  panel, and a page that flows, are scrolled to each row first), with their
  picture (28 px or more) and their title inside them and nothing clipped.
  - The new case reads the words on the shut rows of a phone's list (390 × 1800,
    so the whole list is on screen), with two "On" marks showing, in light, dark
    and high contrast: every word has at least WCAG AA contrast. The case in the
    [fix] above reads the same words on a wide window, with every drawer open.
    The 390 × 800 walk reads only the part of the list on screen, in light mode.

### Tests whose expectations changed

None. The existing `@C10` tests that open the style panel and read the controls
inside it (the mode buttons, the sliders, the Style button) pass unchanged,
because a wide window starts with every drawer open.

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
- **Result style panel: the Round and Canon notes are readable.** The explanatory
  text and status lines under Round and Canon took their colour from `--text-soft`,
  a token that was never defined, so they fell back to a fixed grey (`#6b7280`):
  3.3:1 on the dark panel and 3.9:1 in high contrast, under the 4.5:1 floor. They
  now use `--text-muted`, the colour the panel's other secondary text already
  has, which is 7:1 or better in all three looks. The words are a little darker
  (a deeper indigo-grey in light mode); nothing else about them changes. The
  1366 × 650 checks never read this text, because the panel scrolls inside itself
  and Round and Canon sit below its fold; the new `@C17` case below does.

### New test

- `@C17` (`characterisation/c17-window-fit.spec.ts`), nine cases:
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
  - In a window tall enough to show the whole style panel (1280 × 3400), every
    word in it, Round and Canon included, has at least that contrast in light
    mode, dark mode and high contrast, with Round switched on so that its status
    line is read as well. The Canon picker is under the floor too, and is not
    changed here: its active "Voice 2" button is dark text on the voice's red
    (4.3:1), and the V2 to V4 badges on its entry strip are white on the voice
    colours (3.2:1 to 3.9:1). The voice colours are shared with the video lanes,
    so a fix has to choose between darker colours and a text colour for each.
    It is recorded as KD54, an expected-fail test; this case leaves Canon
    switched off.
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
