# Changelog

Intentional changes to what the app looks like or does are listed here, with the
tests whose expectations changed with them. Anything not listed is meant to be
unchanged; Release 0's regression suite checks that.

## Unreleased — UI overhaul

The interface is redesigned so that every action can be pressed without
scrolling or zooming, and so that it looks like the songboards the app makes.
This is an intentional change to the look and layout of every view. It changes
no project format, no export, and no drawing code: the golden frames are
untouched.

### Intentional changes

- **Everything on one screen.** On a window at least 900 px wide and 540 px
  high, the page is exactly as tall as the window. The work area takes what is
  left and scrolls inside itself, so the buttons that matter are never below the
  fold. On a smaller or shorter window the page flows as before, with the bottom
  bar kept in view.
- **One slim app bar:** the brand, the five steps and the project tools share one
  row. Labels collapse to icons as the window narrows (the current step always
  names itself).
- **Per-view layouts:**
  - Refine Grid and Set Order: a tool rail beside the board; the Order view's
    audio player sits in the bottom bar.
  - Sync: the strip, cue and timeline on the left; the Record button, speed,
    round and scaffold settings on the right; the audio player in the bottom bar.
  - Result: the preview and its transport on the left, the style panel on the
    right.
  - Upload: the drop zone, the three assignment cards and the actions fit
    together.
  - "Add your own image as a tile" is a button in the Refine Grid header that
    opens a small panel.
- **Look:** the page is the pale blue of the videos, controls are lavender tiles
  with a soft offset shadow, the current step and the main action are indigo, and
  lettering is Andika (SIL Open Font Licence, bundled in `src/assets/fonts/`;
  no font request leaves the page). Dark mode and high contrast keep working.
- **The Contrast and Motion buttons** keep their label in its own `ctl-label`
  span after a click, so a button that shows only its icon stays icon-only (see
  the [fix] below).

### [fix]

- **KD49** — at phone width, a click on Contrast or Motion no longer shows the
  words its label hides. (Moved here from Release 1a 6f; KD47 and KD48 stay there.)

### Tests whose expectations changed

All are colour pins on the old palette; each now pins the new token value.

- `@C14` "on a new page Upload is the current step…" — the current step is an
  indigo tile with white lettering and a white dot; other steps use the muted
  text colour.
- `@C14` "Sync and Export: every earlier step is done…" — a done step carries a
  green dot.
- `@C15` "the button switches between light and dark…" and "with nothing saved,
  the computer's dark preference applies…" — page background `#f0f8ff` (light)
  and `#15132f` (dark); body text `#1b1740` and `#efeeff`.
- `@C15` "the button turns body.high-contrast on and off…" — the plain page
  background is `rgb(240, 248, 255)`.
- `@KD49` — now a normal test (it was an expected failure).
