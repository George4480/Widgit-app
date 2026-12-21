# One app, four sections

> Recorded on 21 December 2026, at the owner's request: audit the whole app, and work out the route to one app whose
> sections work towards one thing while each still stands on its own. It follows the owner's phrase brief of 20 December
> ("Four environments. One musical language. No compulsory workflow."; `docs/phrase-handoff.md`), and a video that
> makes one performance from four filmed parts, which the owner pointed to as the model.

## Verdict

**One shell, three dialects of music.** The sections already share their container: one page and script, one file
format, loader, load report and package, one video path. They do not share a tune. A rhythm, a tune and a stave each
hold music their own way, the converters between them run one way, and the player draws cards and times, never music.
So no screen shows one tune through two sections, and no tune made in one section can be taken into another.

The audit was made on `128dc65` (main `2c0d939` with the note-length and rest work in review), by five read-only passes
(music, saving, video, practice, navigation), each claim then checked against the code.

## Already one app

- **One page and script** behind See Song and all six Create versions; the address picks the version
  (`vite.config.ts:9-20`).
- **One file format (0.2.1), loader, load report and package** for every section's boards (`src/project/load.ts:80`,
  `src/project/package.ts`).
- **One video path:** every preview and export frame is `drawPreviewFrame` (`index.tsx:7834`; the exports call it at
  9347, 9542 and 9841).
- **One door for makers:** `MakeDoor` (`src/workspace/make-door.ts`) and `openMade` (`src/workspace/open-made.ts:35`).
- **Music kept as music:** `RhythmDefinition` and `PitchDefinition` (`src/music/`), saved with each made board
  (`src/project/resources.ts:37`); `toRhythm` and `schedule` are shared.
- **One practice engine** for the three sections (`src/exercises/`).
- **One look:** the tokens and font, the card art, and the Reduce animation setting.

## Still four apps

### Music

- **M1. Ids are positions, made again on every make:** `card-N` (`src/teach/compile-board.ts:195`), `note-N`
  (`src/teach/compile-stave.ts:94`). Every definition is called `my-board`. No project has an id or a link to another.
- **M2. Three dialects.** Only a rhythm can split a beat (`RhythmEvent`, `src/music/rhythm.ts:22`). A tune and the stave
  hold whole beats, 1 to 4 (`PitchEvent`, `src/music/pitch.ts:23`). A word has no place in the music, and a definition
  refuses any field it does not know (`src/music/pitch.ts:61`). A tied note needs no field of its own (a note held for
  three beats is one event of 3 beats), but only the stave can draw one: it ties a note over a bar line
  (`partsOf`, `src/notation/stave-board.ts:404`), and no card can be joined to the next.
- **M3. The converters run one way.** A tune becomes a rhythm, the stave becomes a tune and back, cards become music.
  Music becomes cards in two places that no page uses: `compile` and `compilePitch` (tests only) and `cardOfEvent`
  (`src/workspace/make-board.ts:281`, private to the board maker).
- **M4. Values nobody chose are saved as music:** every card board has 4 beats in a bar
  (`src/teach/compile-board.ts:194`), and tempo 80 and a count-in of 4 when they were not changed
  (`src/workspace/make-board.ts:264`).
- **M5. C stands in where no key was chosen:**
  - a board of written pitches is saved in C major (`src/teach/compile-board.ts:190-191`), and a board with no key
    falls back to C (the same line, and `keptKey`, `src/workspace/make-board.ts:271`);
  - a practice round with no key is in C (`src/exercises/model.ts:243-244`);
  - a stave key the app does not offer is read as C (`keyOfTune`, `src/notation/stave-board.ts:285`); a new tune starts
    in C (`:263`).
- **M6. The key is saved as the note do sounds on, and the sections place it differently.**
  - Pitch offers do from the B flat below middle C to the F above (`KEY_RANGE`, `src/music/pitch.ts:135`). The stave
    puts do at or below middle C (`STAVE_KEYS`, `src/notation/stave-board.ts:49`). Only C and B flat agree.
  - So a bells board in D cannot open on the stave, and a stave tune in G, D or F is outside Pitch's keys.
  - A tune cannot hold a note below its do (`scalePointOf`, `src/music/pitch.ts:123`). Bell and hand-sign cards exist
    from do to high do only (`BELL_CARDS`, `src/teach/pitch-cards.ts:17`).

### Sound

- **S1. Two sound paths** that share only the voices: practice (`src/exercises/sound.ts`) and Create's tracks
  (`src/teach/compile*.ts`). The click is 0.35 in one and 0.3 in the other. Practice accents every fourth beat whatever
  the time (`src/exercises/sound.ts:63`, `:105`); Create accents the first beat of each bar.

### Video

- **V1. The player knows cards and times, not music.** No drawing reads a board's `definition`; the one thing it reads
  is the stave's colour switch (`index.tsx:8625`).
- **V2. Nothing shows two sections together.** A tune written on the stave is shown as its sheet only
  (`staveSheetOnly`, `index.tsx:8476`). Rounds and canons exist only on the conveyor, and every lane shows the same
  board (`index.tsx:8779`).
- **V3. Stale style controls (KD99).** The controls are brought in step only at start-up and on entering the Result
  view (`index.tsx:1315`, `7515`), so a stage chosen on another view takes the last project's style. The stave's forced
  sheet (`index.tsx:1216`) hides it for stave boards only.

### Practice

- **P1. A round is card ids from fixed level tables and a random seed** (`src/exercises/model.ts:107-210`,
  `roundsOf` at `:376`). Nothing takes a board, a project or a tune. Scores stay on the device.

### Getting about, and words

- **N1. No control joins Resources and Create** in any section, or one section to another, except Notation's read-only
  Practise the rhythm.
- **N2. The only way out of See Song or a Create page is a double-click on the logo**
  (`resource-creator/index.html:3063`), and it goes to the start menu, not the section.
- **N3. Every Create page is titled "See Song — symbol karaoke maker"** and carries See Song's help. The pitch-name
  cards' Create page has no link from anywhere.
- **N4. One thing, several names:** board, tune and songboard; card, tile, symbol, cue and note; "Hold each new card
  for" and "Note length"; two sets both titled "Pitch cards" (`src/teach/resource-sets.ts:91`, `:165`); Rhythm's tapping
  activities described as "listening activities" (`index.html:90`); "the Stave cards cards" can be shown
  (`src/workspace/make-board.ts:456`).

### Saving

- **F1. Only `resources[].set` says which section made a file.** Opened on another section's Create page, a board keeps
  its music but cannot be changed, and the message has no link (`src/workspace/make-board.ts:453`).
- **F2. A package already reserves `definitions/` for shared music,** unused. A definition's version must match exactly
  (`src/music/pitch.ts:75`), so any new field is a real version step.

## Two corrections to what the owner was told

- **"No card is 3 beats long" is not a gap** (`docs/phrase-handoff.md` said it was). Three beats is a minim tied to a
  crotchet, as the owner put it. What is missing is a tie between two cards.
- **The bells in F were the wrong way round** in the mock-up's table. In the saved music a stave tune's do is the F
  below middle C, so the cards as tabled matched the stave's C to F, not G to C. The rule is now each note's scale
  point in the tune's key, whatever its octave.

## The route

One tune, shown and changed by each section in its own way. Every stage leaves each section's door opening as it does
now, and every new control is an offer, never a step.

| Stage | What a teacher gains | Needs | Saved format | The brief's phase |
|---|---|---|---|---|
| **A. One tune seen together** | Notation's video in lanes: rhythm cards, the stave and bells, one tune | the music-to-cards rules; a lanes drawing | two new style names only | a view (2) |
| **B. Joined on the surface** | a way back to the section that can be seen; Resources and Create linked in each section; each Create page named and helped as itself; one word for each thing; the same click, clap, bell and count-in in practice and Create | the owner's sign-off of a short word list | none | 5 |
| **C. The same tune from each section** | Notation: Practise the pitch. A bells board: See it on the stave, or why not, in musical words. Lanes for bells boards | A's rules | none | 3 |
| **D. Music that says what it does not know** | nothing to see; E depends on it | lasting ids; "not chosen" in place of 4/4, C and 80; written pitch with no key; a key kept as a key, with where do sits; where a copy came from | one versioned step, old files opening unchanged | 2's prerequisite, 7 |
| **E. A tune taken into another section** | "Use this tune in…": Adapt or Detach; nothing written back; a Create page keeps its draft, so Back is safe | D; ties and rests on card boards | uses D | 2, 5 |
| **F. Beats inside a beat on the stave** | quavers and dotted crotchets, so ta-di boards and real songs can be written | the owner's answers on the Notation storyboard | its own versioned step | 6 |
| **G. Words join the tune** | the fourth lane; See Song cues made from a tune, where a hand correction survives making them again | track alignment, for a recording | its own versioned step | 4 |
| **H. Practice from your own tune** | "Practise this" in Resources; a ready-made round opened in Create | D | none | 5 |

**D carries only what E needs.** The brief allows a saved field only when a real route needs it and the model and its
editors can handle it (Phases 6 and 7). So lengths inside a beat arrive with F, and words with G, each in its own
versioned step, rather than ahead of an editor that can write them.

**The old queue:** track alignment now comes before G's recording part. Named versions, Buttons and whole PDF pages
(KD55) are not affected and can go in any order.

## Decisions, and who made them

| Decision | Made by |
|---|---|
| The first build is the three-lane video (stage A) | the owner, 21 December |
| Two layouts, rows and a grid, offered as two video styles | the owner, 21 December |
| A bell shows the note's scale point in the tune's key, in any octave ("do is just scale point 1, never only C") | the owner, 21 December |
| Three beats is a minim tied to a crotchet; no 3-beat card | the owner, 21 December |
| The rhythm lane uses the syllable cards, since the fruit characters have no long notes | a default, the owner to confirm |
| A rest shows the Shh card, one a beat. It is the fruit cards' rest, since the syllables have none, so the lane mixes the two sets for rests only | a default, the owner to confirm |
| A bell held 3 beats keeps the dotted-minim badge Create's video already draws | a default, the owner to confirm |
| Lanes are offered for tunes written on the stave; bells boards wait for stage C | a default, the owner to confirm |
| The two styles are named "Lanes" and "Lanes grid" | a default, the owner to confirm |
| In the style panel, the styles a video can be shown in come first, and those it cannot come after them | a default, the owner to confirm |
| A tied card is ringed when its beat comes, as a new card is, though nothing new is sounded; the tie under it is the only sign it is held | a default, the owner to confirm |
| A stage that hides a tied card leaves the tie under it in sight | a default, the owner to confirm |
| Whether a tune holds a word on each note | open, the owner's |

## Stage A: what the lanes show

The tune comes from the board's music (`tuneOf`), never from its cards, so the three lanes cannot disagree.

- **Rhythm:** each note is split at bar lines (`partsOf`); each part is one syllable card by its length: 1 beat ta,
  2 ta-a, 4 ta-a-a-a, and 3 ta-a then ta. Every card after a note's first is tied to the one before. A rest is one Shh
  a beat, the fruit cards' rest, since the syllables have none.
- **The stave:** the line being sung, with the beat's box lit, as the sheet lights it.
- **Bells:** one bell a note, by its scale point in the tune's key. High do only for a do an octave above the lowest do
  the stave shows in that key, so only in C. A rest is Shh.
- **Together:** the card before, the card now and the cards after, with every lane's "now" in one column (rows) or one
  place in each square (grid). A stage of the scaffold hides a beat's box and the card that starts on it, as the sheet
  does.

## Stage A: as built (21 December 2026; not merged)

**The code**
- `src/teach/lanes.ts`: the rules above, from the board's music to each lane's cards.
- `src/lanes/layout.ts`: where each lane, card, tie and label goes, in the rows and in the grid, at any 16:9 size.
- `src/lanes/draw.ts`: one frame, from the lanes, the beat, the pictures and the stage.
- `src/lanes/pictures.ts`: the cards' and the sections' pictures, each loaded once; an export waits for them, and tries
  again for one that could not be loaded. The plan put this in `src/workspace/lane-pictures.ts`; it sits with the
  drawing, which is all that uses it.
- `src/teach/note-badge.ts`: the length badge, moved unchanged out of `src/teach/make-board.ts`, so a bell in the lanes
  has the badge Create's video draws.
- `index.tsx`: the two styles. A board is drawn in lanes only while it can be (`lanesBoard`): otherwise a tune written
  on the stave is its sheet, and any other board is on the conveyor; the note under the styles, or the load report,
  says why.
- `resource-creator/index.html`: the two style buttons and their pictures, the note, and the panel's order.

**What was tested**
- Unit: `lanes.test.ts` (21 tests), `lanes-layout.test.ts` (44), `lanes-draw.test.ts` (64), and the lanes saved with
  the sheet flag in `project-model.test.ts`.
- Browser: `notation-lanes.spec.ts` (11 tests), the tests in `notation-make.spec.ts` that said "sheet only", KD99's two
  tests, and 22 golden frames.
- Mutation (one deliberate fault at a time; a fault counts as caught only where a test fails for it, not the build):
  - the rules: 16 of 17. The one not caught changed no result, so its code was taken out.
  - layout and drawing: 43 of 44. The one not caught, the room for the card after "now" in the grid, changes nothing at
    16:9, the only shape the app draws.
  - the page: 11 of 11, and a second form of the first that does not crash. An export that did not wait for the
    pictures passed the first ten tests; the eleventh was written for it and catches it.
- Where: this container (Linux), Playwright's Chromium, local builds. No phone, tablet, other browser or production
  check has been made.

**Open: found while building, not changed**
- A stage's "Picture only" hides a card's word band. A box of stave has almost none, so the box hardly changes, on the
  sheet as in the lanes ("Blank tile" hides it). It was so before the lanes.
- A tied card is ringed as a new one, and a stage that hides it leaves its tie in sight (decisions above).
- The rhythm lane's Shh is the fruit cards' rest.
- The grid draws the stave smaller than the rows do.
- A box's picture replaced on the Define view is not shown in the lanes, which draw the line's own picture.
- A bell's octave cannot be seen, except high do's crown.
- A card or bell that started before a hidden beat and is still sounding is not hidden with it.
- The tie is drawn mostly in the space under the card sounding.
- Whether a board can be drawn in lanes is worked out again for every frame; what that costs was not measured.
- That an older build opens a tune saved in lanes as its sheet was checked by reading each build's code, and by running
  main's own reading of a style; `npm run compat-check` has no project saved in lanes to open.
