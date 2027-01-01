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
  *Stage B: one table of levels, read by both (`src/audio/levels.ts`). What is still different is in "Stage B: as
  built".*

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
  Practise the rhythm. (Its button is Practise since 28 December.)
  *Stage B: each joins the other in its own section. Nothing yet joins one section to another.*
- **N2. The only way out of See Song or a Create page is a double-click on the logo**
  (`resource-creator/index.html:3063`), and it goes to the start menu, not the section.
  *Stage B: a way back that can be seen, to the section's page; the logo is as it was.*
- **N3. Every Create page is titled "See Song — symbol karaoke maker"** and carries See Song's help. The pitch-name
  cards' Create page has no link from anywhere.
  *Stage B: each is named and helped as itself. The pitch-name cards' page still has no link: the owner's to say.*
- **N4. One thing, several names:** board, tune and songboard; card, tile, symbol, cue and note; "Hold each new card
  for" and "Note length"; two sets both titled "Pitch cards" (`src/teach/resource-sets.ts:91`, `:165`); Rhythm's tapping
  activities described as "listening activities" (`index.html:90`); "the Stave cards cards" can be shown
  (`src/workspace/make-board.ts:456`).
  *Stage B: "cards cards" is fixed. The rest is the word list, which waits for the owner's sign-off; nothing in it is
  changed.*

### Saving

- **F1. Only `resources[].set` says which section made a file.** Opened on another section's Create page, a board keeps
  its music but cannot be changed, and the message has no link (`src/workspace/make-board.ts:453`).
- **F2. A package already reserves `definitions/` for shared music,** unused. A definition's version must match exactly
  (`src/music/pitch.ts:75`), so any new field is a real version step.

## Two corrections to what the owner was told

- **"No card is 3 beats long" is not a gap** (`docs/phrase-handoff.md` said it was). Three beats is a minim tied to a
  crotchet, as the owner put it. What is missing is a tie between two cards.
- **The bells in F were the wrong way round** in the mock-up's table. In the saved music a stave tune in F has the F
  below middle C for its tonic, so the cards as tabled matched the stave's C to F, not G to C. The rule is now each
  note's scale point in the tune's key, whatever its octave.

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
versioned step, rather than ahead of an editor that can write them. (One exception, 31 December: a piece may hold a
tune with notes inside its beats, and Ensemble draws, plays and saves it, before any page writes one. It is in the file
of a piece and not in a saved board. "Ensemble's example is a song", at the end of this file, says why.)

**The order, as the owner set it on 22 December:** stage C, then track alignment, then the named versions. Track
alignment still comes before G's recording part. Buttons, whole PDF pages (KD55), the lanes' card sizes (KD28) and the
canon's ending (C11) follow from the queue; none of them depends on a stage.

**A second use of the lanes, as the owner set it on 27 December: one piece, several parts.** The route above is one
tune, shown and changed by each section. The owner asked for the other thing a teacher may want of the lanes:
independent parts played at the same time by different groups, each lane a different part, with the first use left as
it is. It is its own line of work, and it is written up at the end of this file ("One piece, several parts"). It takes
from D only what a piece of parts needs, and takes it at the part: a name for each part that lasts, what the numbers
in a part's music mean (whether its bars are its own; whether its tonic is a key, where do sounds, or nothing), and
where a part was brought from. It takes from E that a board is brought in as a copy and nothing is written back. D
and E for one tune are still to do: an event's name is still its place in its board, and a board of cards still says
4, C and 80 whether or not anyone chose them.

## Decisions, and who made them

| Decision | Made by |
|---|---|
| The first build is the three-lane video (stage A) | the owner, 21 December |
| Two layouts, rows and a grid, offered as two video styles | the owner, 21 December |
| A bell shows the note's scale point in the tune's key, in any octave ("do is just scale point 1, never only C") | the owner, 21 December |
| Three beats is a minim tied to a crotchet; no 3-beat card | the owner, 21 December |
| Every card stands in its own beat's column, over or under its note, as syllables and solfa are written under a stave | the owner, 21 December: the first drawing, which spaced the cards by their own width so that only the card sounding stood over its note, was "incorrect" |
| Each lane is named in a dark pill, its picture and then its name, the same in both styles; in the rows the pills stand in a column at the left as wide as Notation's, so the cards there are about 5% smaller than beside the square chips first drawn | the owner, 21 December: the square chips crossed out, the grid's pills ticked ("the tube like shape ones") |
| A lane's name is centred on its pill by the height of its own letters | the owner, 21 December: the Pitch name was marked as sitting low in its chip |
| The rhythm lane uses the syllable cards; a rest is the Shh card, one a beat; a held bell keeps its length badge; a page holds whole bars and turns at a bar line; the styles are named "Lanes" and "Lanes grid"; and the styles a video can be shown in come first in the panel | the owner, 22 December: the shipped defaults kept ("Preserve bar-aligned pages, syllable cards, Shh rests, musical duration badges, the two style names and usable styles first") |
| One bell for each sounding note. The rhythm lane may split a length at a bar line; the bells may not. A tied bell is drawn again only where a line or a page wraps, and nothing sounds a second time | the owner, 22 December ("One bell per sounding note… Show its continuation as tied where a line or page wraps, without any second audible attack"; "Rhythm notation may split a duration at a barline, but Pitch represents one sounding event") |
| The card sounding stays ringed while the lit beat moves on; on a held beat the lit column shows the continuation, not a second sounding card | the owner, 22 December: the storyboard's second point, confirmed |
| A tied continuation looks different from a fresh attack | the owner, 22 December. It replaces the default that ringed a tied card as a new one |
| A stage that hides a beat also hides the ties and the parts of a held card that would give it away | the owner, 22 December. It replaces the default that left a hidden card's tie in sight |
| A frame that is not wanted round a picture is cropped or masked where the picture is drawn; the picture's file is never changed | the owner, 22 December |
| Lanes are for tunes written on the stave in stages A and B, and from stage C for the bells boards that can be shown so | the owner, 22 December |
| The three lanes are where a video starts: a new video opens in Lanes wherever the lanes can show it, and they are the first of its styles | the owner, 23 December ("the three lanes be the reason and start option"). The start option is built; the reason, what the start menu says, is a picture waiting for the owner's word |
| A tune's words are an optional fourth lane, later. Syllables belong to musical events, so a melisma, a rest and several verses can be written; a word a note is never the rule. The saved format changes, in a versioned step, only when its editor and its migration are ready | the owner, 22 December |
| **Stage B.** The way back from a Create page goes to its section's page; the logo goes to the four-section menu | the owner, 22 December |
| The way back and the way across stay on the logo's row under 1000 px, each at least 44 × 44 px to touch, with nothing overflowing awkwardly | the owner, 22 December |
| A Create page is called "Rhythm: Create", "Pitch: Create" or "Notation: Create", everywhere | the owner, 22 December |
| Every way out of a page asks first where there is work on it, and "work" includes a tune being written on the stave (KD103, KD104) | a fix; said here because it adds a question where there was none |
| After "Stay here" the focus is back on the control that asked, and Tab from there leads predictably to the editor. A key that changes the tune works only on the editing surface, so no other control can alter it | the owner, 22 December |
| The activities take the videos' beat and clap levels, so a round's beat is accented in level as well as in sound; the videos are unchanged | the owner, 22 December: kept for now. Listening to both at one volume, for clipping and for the accent being heard, is still to be done by a person |
| Notation's Create has no heading in sight over the stave, and keeps a page heading a screen reader can find | the owner, 22 December |
| The pitch-name cards' Create page stays. Pitch links to it as "Written note cards", apart from "Bell cards", and what is saved keeps opening | the owner, 22 December |
| The woodblock is an unpitched sound for rhythm: a rhythmic cue or a count-in, never a tune. Pitch and Notation play a melody's own pitches | the owner, 22 December |
| The word list: all eleven changes | the owner, 22 December |

## The owner's answers of 22 December 2026

The owner answered every open point on 22 December. The table above holds the answers that are decisions about the app.
The rest set the order of work, what a person must still check, and what may leave this computer.

**The order**
- **Stage C next:** Practise the pitch from Notation, See it on the stave from the bells boards that can be shown so,
  and lanes for those boards. Each is read-only, each section goes on working alone, no music is invented, and the
  saved format is not changed without need.
- **Then track alignment, then the named versions:** Full, Reduced vocal and Backing only. A reduced vocal is made from
  recordings that belong together, never from a blend of unrelated tracks.
- **Then, from the queue:**
  - whole PDF pages (KD55), found by the PDF's own page geometry. Where the file holds artwork beyond the crop that is
    shown, the app offers it; the original is kept, and what could not be recovered is said plainly;
  - cards of one size within a round's or a canon's lanes, spaced in proportion, the focus plain and no picture
    stretched (KD28);
  - a canon's video keeps the leader's whole ending loop, with its time and the sound's tail made plain. No sound is
    invented and nothing is cut short without a word (C11).
- **Stage F:** quavers and dotted crotchets when exact timing supports them; an optional sound as a note is written,
  and a separate Play tune control. A correctly sized, legible A4 PDF counts as print.
- **Stage E:** Adapt is the default, an editable copy that keeps where it came from; Detach makes an independent copy;
  neither writes back to its source. It follows stages C and D.

**Still to be checked by a person.** Automated tests in Chromium stand in for none of these:
- the sound levels, by ear at one volume;
- an exported Full and Backing pair on a classroom Windows computer and on an iPad;
- a real phone and a real tablet, Safari, a screen reader, a lone PNG or MP3 brought in, and a classroom speaker's
  delay.

**What may leave this computer**
- Stage B went up as a draft (PR #114) on the owner's word. It was merged on 23 December 2026, again on the owner's word, with everything built after it: one merge, `41015b7`, of pull requests #114 to #127.
- Each of these needs its own yes: going live, a public release, publishing a licence, renaming the repository,
  deleting a branch, writing to anyone outside the project, and any application made in its name.
- Prepared for the owner's review, and not in the repository: new wording for the README and the About box; an audit of
  the pictures' rights, kept apart from the code's MIT licence, with what is unresolved left marked so; a plan to rename
  the repository to SeeSong; and the list of branches that could go.
- The site's counting of visits stays for now. Nothing the project publishes may say that it does no tracking.
- The credit for the rhythm syllables waits for the owner's wording.

## Stage A: what the lanes show

The tune comes from the board's music (`tuneOf`), never from its cards, so the three lanes cannot disagree.

- **Rhythm:** each note is split at bar lines (`partsOf`); each part is one syllable card by its length: 1 beat ta,
  2 ta-a, 4 ta-a-a-a, and 3 ta-a then ta. Every card after a note's first is tied to the one before. A rest is one Shh
  a beat, the fruit cards' rest, since the syllables have none.
- **The stave:** drawn from the tune as Notation draws it, but at the lanes' spacing, so each beat's box is a column
  every lane shares. A page holds whole bars (two of 4/4 or 3/4, four of 2/4) and turns at a bar line. The beat's box
  is lit as the sheet lights it.
- **Bells:** one bell a note, by its scale point in the tune's key. High do only for a do an octave above the lowest do
  the stave shows in that key, so only in C. A rest is Shh.
- **Together:** every card in the column of its own beat, over or under its note, as syllables and solfa are written
  under a stave: the columns run straight down the three rows, and are in the same place in each square of the grid.
  The beat now is lit in its column in every lane. A held card's length is a soft bar along its beats.
- **A note is struck once** (since the owner's answers of 22 December; "The lanes' held and tied notes: as built",
  below):
  - the ring is on the card the note is struck on, for as long as it sounds, while the lit column moves on;
  - a card that only goes on from another (a rhythm card tied to the one before; a bell written again where its note
    is held over a line's or a page's end) is paler, its edge in dashes, tied, and never ringed;
  - a bell says its note's whole length, once, where it is struck;
  - a note's cards are faded together, once it has ended.
- **A stage** of the scaffold, by one rule in every lane:
  - a cover stands on each beat whose picture the stage hides, and nowhere else: the beat's box on the stave, a card
    in its column in each card lane (the bell is cut at a bar line, as the stave cuts its note, to have one);
  - a note is drawn up to its first such beat, as a note that ends there: nothing of it after, the ring leaving it
    there, its bell saying the length left in sight;
  - a beat's word is the card's word, and on the stave the pitch under its note: covered where the look covers it.

## Stage A: as built (21 December 2026; merged as #113)

**The code**
- `src/teach/lanes.ts`: the rules above, from the board's music to each lane's cards.
- `src/lanes/layout.ts`: where each lane, beat column, card and label goes, in the rows and in the grid, at any 16:9
  size: the lanes' own shape of a page (whole bars, in one line in the rows and two in each square of the grid), and
  the size the stave is drawn at, so that its beat boxes are the columns.
- `src/lanes/draw.ts`: one frame, from the tune, its cards, the beat, the pictures and the stage. The stave is drawn
  with Notation's own drawing (`staveScene`), stopping at the end of the tune's last bar.
- `src/notation/stave-board.ts` and `stave-page.ts`: `layoutOf` takes the shape of a page's lines (`LineShape`: the bars
  a line holds, the lines a page holds, and where a line ends), so the lanes can cut a page their own way. The board's
  own page is cut as before; its golden frames are unchanged byte for byte.
- `src/lanes/pictures.ts`: the cards' and the sections' pictures, each loaded once; an export waits for them, and tries
  again for one that could not be loaded. The plan put this in `src/workspace/lane-pictures.ts`; it sits with the
  drawing, which is all that uses it.
- `src/teach/note-badge.ts`: the length badge, moved unchanged out of `src/teach/make-board.ts`, so a bell in the lanes
  has the badge Create's video draws.
- `index.tsx`: the two styles. A board is drawn in lanes only while it can be (`lanesBoard`: a tune written on the
  stave, its cues one a beat, in order, each on its beat's box): otherwise a tune written on the stave is its sheet, and
  any other board is on the conveyor; the note under the styles, or the load report, says why.
- `resource-creator/index.html`: the two style buttons and their pictures, the note, and the panel's order.

**What was tested**
- Unit: `lanes.test.ts` (21 tests), `lanes-layout.test.ts` (26), `lanes-draw.test.ts` (160); in `stave-board.test.ts`
  and `stave-page.test.ts`, a page cut into other lines, as the lanes cut it (4 tests); and the lanes saved with the
  sheet flag in `project-model.test.ts`.
- Browser: `notation-lanes.spec.ts` (14 tests), the tests in `notation-make.spec.ts` that said "sheet only", KD99's two
  tests, and 22 golden frames, drawn again for the new design. The golden frames of every other style are unchanged byte
  for byte (`GOLDEN_EXACT=1`).
- Mutation (one deliberate fault at a time; a fault counts as caught only where a test fails for it, not the build):
  - the rules: 16 of 17. The one not caught changed no result, so its code was taken out.
  - layout and drawing, as drawn again: 58 of 61. Two of the three not caught cannot change a frame: a line that ends
    exactly at the tune's end cut to where it already ends, and a half tie drawn where a card and the card before it
    are on one line, which never has a half tie. The third, no room for a tie under the rows' cards, changes nothing at
    16:9, the only shape the app draws, where the cards are sized by their columns.
  - the page, run again on the new drawing: 14 of 14. Eleven are the faults run before (KD99's, whose code has changed
    since, is left out); three are new: the lanes drawn without the tune's Bell colours, a cue off its beat's box, and
    the cues not counted against the tune's beats. Neither of the last two had a test that caught it, as no test had a
    cue off its box or only the last box taken out; the two tests that catch them were written for them.
  - the labels, a pill in both styles with its name centred: 21 of 21 in the unit tests (the pill off its band's
    middle or out of its place, the column's room or the stave's gap after it changed, the pill's parts unscaled or
    moved, its ends not round, the name not shrunk to fit or shrunk too far, the pill sized for the name before it
    was shrunk, the name off its start, its height not halved, and the name measured from another baseline or
    alignment), and the column made 1 pixel too narrow for Notation in Andika, caught by the browser's font check.
    No test pinned where a name stands before the owner marked it.
- Where: this container (Linux), Playwright's Chromium, local builds. No phone, tablet, other browser or production
  check has been made.

**Open: found while building, not changed**
- A stage's "Picture only" hides a card's word band. A box of stave has almost none, so the box hardly changes, on the
  sheet as in the lanes ("Blank tile" hides it). It was so before the lanes. *In the lanes: closed with KD107. The
  word of a beat on the stave is the pitch under its note. On the sheet: KD108.*
- A tied card is ringed as a new one, and a stage that hides it leaves its tie in sight (decisions above). *Closed:
  "The lanes' held and tied notes: as built".*
- The rhythm lane's Shh is the fruit cards' rest.
- The grid draws the stave smaller than the rows do (about two thirds: each square holds two lines).
- A box's picture replaced on the Define view is not shown in the lanes, which draw the stave from the tune.
- A bell's octave cannot be seen, except high do's crown.
- A card or bell held into a hidden beat is not hidden with it, and its soft bar stays in sight in that beat's column,
  where the stave's box is covered. Only a card drawn again in that column, after a line's end, is hidden there.
  *Closed with KD107: the card ends at the hidden beat, and a cover stands on it in every lane.*
- Moving a box on the Define view makes Order ask to make the cues again and lose their recorded times, so a cue off its
  box with its times kept comes only from a project file. That route is tested: the file opens as its sheet, and the
  load report says why.
- Whether a board can be drawn in lanes, and its page of stave, are worked out again for every frame; what that costs
  was not measured.
- That an older build opens a tune saved in lanes as its sheet was checked by reading each build's code, and by running
  main's own reading of a style; `npm run compat-check` has no project saved in lanes to open.

## Stage B: as built (22 December 2026; PR #114, on `main` since 23 December)

**What a teacher gains**
- **A way back that can be seen.** See Song and every Create page start their bar with a picture card: Menu on See
  Song, and on a Create page its section's name, which goes to that section's page on the start menu. The logo's
  double-click is as it was.
- **Resources and Create joined in each section.** A Create page's second card is Resources, its section's ready-made
  activities. Each section's activities have a Create link beside their way back, to the page the start menu's Create
  door opens.
- **Each Create page named and helped as itself.** Its tab says "Rhythm: Create — See Song" (the build writes that, and
  the page's own address, into each version's copy of the page, so it is right before any script runs and in a link's
  preview). A board of cards is headed "Rhythm: Create" with how a board is begun. Help opens the guide of what the
  page makes: See Song's own, a board of cards', or the stave's.
- **One set of sounds, as far as it goes.** The beat and a clap over it are the same in a round as in a video.

**The code**
- `src/teach/place.ts`: where each version of the page is, in words and addresses: its title, the way back, the way
  across, its heading and helper, and which guide; the way across from Resources (`createOf`); and what is said of a
  board made from another set's cards (`madeFromOther`).
- `index.tsx`: `showPlace` fills the page from that table once, as it starts. `leaveFor` asks before leaving where
  there is work on the page (`workOnPage`, which now counts a tune being written), and one listener gives that to every
  link that leaves the page, leaving a new tab, a download and a place on this page to the browser. `showConfirm`
  gives the focus back to what asked.
- `resource-creator/index.html`: the two cards and their two pictograms, their place in the bar at each width, and
  the three guides.
- `src/exercises/page.ts` and `exercises.css`: the Create link in the activities' bar.
- `vite.config.ts`: each version's copy of the page named in its head.
- `src/audio/levels.ts`: the one table of levels, read by `src/exercises/sound.ts` and `src/teach/compile*.ts`.

**Found on the way, recorded and fixed**
- **KD103:** a double-click on the logo left Notation's Create without a word and lost a tune being written: what
  counted as work was tiles or files, and a tune on the stave is neither until its video is made.
- **KD104:** the switch between a section's two kinds of card was a plain link, and left a board the same way.
- **KD105:** the app's own confirmation took the focus and gave it back to nothing, so a keyboard user's next Tab
  started from the top of the page. Every confirmation was like this.
- "The Stave cards cards" and "the Pitch cards cards" in the message for a board made from another set.

**Found in proving it, and put right before it left this computer**

An independent review read the branch, and the whole-suite run and the mutation run were made. Between them:
- **See Song's last step ran into the logo** in a tall window just above 1000 px wide: by 30 px at 1000 x 800, by 4 px
  at 1024 x 768 (a tablet held sideways). The way back and its line add about 78 px to the steps' side, the bar's cards
  grow with the window's height, and every size the tests measured in that band was 700 px tall. From 1000 to 1059 px
  the bar's cards now stop growing at their 700 px size. Measured against a build of main at every width from 320 to
  1920 px at four heights on three pages (6,404 sizes each): nothing touches that did not on main, the bar is never
  taller, and the logo is never further from the middle; it is now exactly in the middle at every width of the row.
- **After Reset Recording was confirmed, Space no longer began the next recording.** KD105's fix gave the focus back
  to Reset, and a focused control keeps Space in the Sync view (KD18). A confirmed reset now puts the focus on Record.
- **A link to the page's own address** with no place on it named was let through as "a place on this page"; the
  browser would load the page afresh. It asks now. No link on the page did this.
- **The Rhythm view's sample-by-sample check** named the activities' old levels (0.35 and 0.6) in numbers of its own;
  the whole-suite run failed there, and it now has the table's.
- **On a phone, Create made the activities' bar 6 px taller than main's**, and the rule's own note said it did not: a
  list with less than 6 px to spare no longer fitted. Create's margins now take the difference back. Against main at
  2,667 phone sizes on each section's home: the bar is main's height and every control under it is where main has it.
- **Weaknesses in the new tests.** The links test stopped each test link before the page's rule heard it, so its
  same-page and other-tab cases were passed by the wrong rule, and its download was let through for not being a page
  at all; and its Ctrl+click check opened a real tab, which the headless browser the suite runs in does not reliably
  report (a probe lost 11 of 48; the full browser opened 96 of 96). Each link is now let through by its own rule, and
  the Ctrl+click check reads the page's part. No unit test noticed the Rhythm view's own levels; one does now.
- `compile()`, which no page calls, had a third clap level (0.45); it takes the table's, and that is now said.

**The sounds: what is the same now, and what is not**

| Sound | In an activity | In a video | |
|---|---|---|---|
| The beat | 0.3, and 0.4 on a bar's first beat (it was 0.35 on every beat) | 0.3, and 0.4 on a bar's first beat | the same now |
| A clap | 0.5 (it was 0.6) | 0.5 | the same now |
| A bell | 0.55, by itself | 0.3, over the beat | the same bell at two levels: in a video the beat is under it and the bell before still rings, and twice 0.3 with the accent is 1 |
| The count-in | a woodblock where the pattern is shorter than the count-in, its last beats numbered; clicks otherwise | clicks | different: the owner's to say |
| A hum, for held notes | 0.45 | none: a video's held note is a bell, or an instrument that can be held | only one has it |

The videos are byte for byte what they were (a rhythm board with claps and with a drum, and a pitch board, Full and
Backing, hashed before and after). A bell in a video with its beat turned off is still 0.3, with nothing under it: it
could be louder there, and is not changed.

**What was tested**
- Unit (1,400 tests pass): `place.test.ts` (every address checked against the start menu's views and the Resources
  page's routes) and `levels.test.ts` (the table, what can sound at once, each level found in the activities' samples,
  the Rhythm view's own track built from numbers written out, and a made board's two tracks read as files).
- Browser: `place.spec.ts` (the seven versions; straight out with nothing made; asking first with work, by mouse,
  keyboard and touch; what is left to the browser, each kind of link by its own rule; the cards at seventeen sizes on
  three versions, the steps against the logo and the logo against the middle; the Resources link's round trip, its
  place at ten sizes and that it takes no height), KD103's and KD104's tests, `build.spec.ts` (a version's page differs
  from the app page in four head lines and nothing else), `c18-brand.spec.ts` and `c08-sync.spec.ts` (the review's
  two fixes), and one more case in `notation-make.spec.ts`.
- The whole Chromium suite on the final code: 862 passed, none failed and none passed only on a second try (26 minutes).
  Its first full run, before the fixes above, failed three (the Rhythm view's own reference track).
- Faults put into the code one at a time, to see whether a test notices: 65, of which 63 are caught. The two that are
  not change nothing a person could see (the page's rule and the function it calls both ask whether there is work; the
  logo's own handler already answers a single click). On the first run four more went unnoticed; each showed a test
  that was weaker than it looked, and those tests are the ones rewritten above.
- Against a build of main, by measurement: the app bar at every width from 320 to 1920 px at four heights on three
  pages (6,404 sizes each); the activities' bar at every width from 320 to 1440 px at three heights on eight screens
  (3,363 each); the three home screens at phone widths at seven heights (2,667 each).
- A walkthrough on a production-like build in the full browser, by keyboard, mouse and touch: 35 checks, a real new
  tab among them. And the Sync fix by itself, by the route a teacher has (a board made on Rhythm's Create, saved whole,
  opened in See Song, step 4, Reset Recording cancelled and then confirmed, Space): 9 checks.
- An independent review of the branch by a reader with no part in it, which found the bar's overlap, the Sync
  regression, the own-address link and the third clap level, and that the links test stopped its links too early.
- Where: this container (Linux), Playwright's Chromium, local builds. No phone, tablet, other browser, screen reader or
  production check has been made, and nobody has listened to the new levels.

**Open: found while building, not changed**
- Notation's Create has no heading over its stave. Decided on 22 December: none in sight, and a page heading a screen
  reader can find.
- The pitch-name cards' Create page has no link from anywhere. Decided on 22 December: Pitch links to it as "Written
  note cards".
- On a Create page, See Song's words remain where the page is See Song's: Start Over's question speaks of "your
  current song" and "recorded timings", Clear's of "tiles", and the board's own-picture panel of "a tile". They are in
  the word list, which the owner approved whole on 22 December.
- The message for a board made from another set's cards still has no link to where it can be changed (F1).
- A link's preview of a Create page has its own title and address, but See Song's description.
- At 701 to 705 px wide, Rhythm's five activities are in two columns and the last row is below an 800 px window. The
  list's own rules do it, and they are as they were; the bar is the height it was.
- On See Song under about 327 px wide the steps stick out of the bar, and from 320 x 768 the page scrolls sideways. Main
  does the same at the same sizes.
- After Stay here on a way out, the focus is on that link (KD105). In the Sync view Space then does not begin a
  recording, and on Notation's Create the pitch keys write nothing, until the page or the stave is pressed: the same
  as after any control in the bar is pressed, but not what happened when the question dropped the focus. Decided on
  22 December: the focus stays with the control that asked, Tab from it must lead predictably to the editor, and a key
  that changes the tune works only on the editing surface.
- Until the page's script has started, a Create page shows See Song's bar and its Upload view, the way back reading
  Menu. It was so for the steps and the view; the way back follows the same rule, and is put right first.


## Stage B follow-ups: as built (22 December 2026; PR #115, on `main` since 23 December)

Built on top of stage B from the owner's answers of 22 December (above). No saved format changes.

**What a teacher gains**
- **The words the owner approved.** "Note length" names the control that sets how long the next card is held. The
  bells' set is "Bell cards", the written pitches' set "Written note cards", Rhythm's characters "Fruit characters" in
  Resources too. The start menu says "Reading music on the stave", "Ready-made activities, in levels" and, for
  Notation's Create, "Write a tune of your own on the stave and turn it into a video". See Song's guide names its steps
  as the steps do.
- **The written note cards have a way in again.** They are one of Pitch's three kinds, beside the bells and the hand
  signs, and their page is "Pitch: Create".
- **A Create page asks in its own words:** Clear of its cards, Start Over of a board or a tune, Delete of the selected
  card, and the panel for a picture of one's own says what the picture is not.
- **A board made on another kind's page** names that page and links to it.
- **By the keyboard, a short way back to the work.** After "Stay here" the focus is on the control that asked, and the
  next Tab from it is the work: the stave, a board's first card, or Record on See Song's Sync view.
- **Nothing but the stave alters a tune.** The stave's keys write from the stave and its own controls, and Delete and
  Backspace with the focus nowhere act only where the stave was last used.
- **Fill can no longer empty a board of cards** (KD106, below).

**The code**
- `src/teach/place.ts`: `CreateWords`, a Create page's own questions and hints; `madeFromOther`, the note for a board
  made on another page, as the words before a link, the link and the words after it; the written note cards in Pitch
  (`SECTION_OF`); what Create is, by section (`CREATE_ABOUT`).
- `src/teach/resource-sets.ts`: each set names its section's other kinds (`others`); the switch is built from that
  (`src/workspace/make-board.ts`).
- `index.tsx`: `showConfirm` takes the control that asked (`from`) and tells whoever asked that the question was
  refused (`onCancel`); `leaveFor` passes both; `workStart` finds where the work on show begins, by a view's
  `data-work-start` mark; `nextTabGoesToWork` gives that one Tab; `showPlace` sets the page's own hints;
  `updateMakeUI` takes See Song's two sheet tools off the rail while a board of cards is made.
- `src/workspace/stave-maker.ts`: the editing surface (the stave, the note lengths, the pitch keys, Rest and the
  arrows), and whether the last press or key was on it.
- The Clear and Start Over handlers, the Record button's mark and See Song's guide are in See Song's part of the page:
  they were changed before the work was divided between two sessions, and are listed in the pull request.

**Found on the way, recorded and fixed**
- **KD106:** on a Create page the rail beside a board of cards offered See Song's Fill and Match, which are for a sheet
  that was uploaded. Fill reads a sheet's tiles again from its picture; a board of cards has a blank page under it, so
  Fill took every card off, and said nothing. One Undo brought them back. Match selected every card. Found while the
  rail's words were being read; it is the same on the main branch. Neither is offered now while a board of cards is
  made, as "Add an empty tile" never was. See Song's page keeps both.
- **Two of this work's own notes were wrong and are corrected:** "Add an empty tile" was already hidden on a Create
  page, so only Delete's word needed changing there; and the written note cards' test still expected no switch.

**What was tested**
- Unit (1,416 tests pass): `place.test.ts` (a Create page's own words; the note for a board made elsewhere, as words
  and as a link; the written note cards in Pitch) and `tune-sounds.test.ts` (a melody at its pitches, never on the
  wood block).
- Browser: `place.spec.ts` (the focus after Stay here, by Enter, Escape and a click beside the question; the next Tab
  to the cards, the stave and Record, and no further; a browser that does not focus a link it is clicked on, for a
  link and for the logo; a page's own questions and hints), `make-kinds.spec.ts` (Pitch's three kinds; KD106 on each
  of the five screens of cards), `notation-make.spec.ts` (the stave's keys from the stave alone), and
  `rhythm-make.spec.ts` (the note for a board made elsewhere: its words, its link, and read out).
- The whole Chromium suite on the final code: 879 passed, none failed and none passed only on a second try (25.5
  minutes).
- Faults put into the new code one at a time, to see whether a test notices: 54, of which 49 were caught.
  - Four of the five not caught showed tests that were missing: a click beside the question; the logo as the control
    that asked; a Tab kept for a control that could not take the focus back; the note read out. Those tests are
    written, and each of the four faults now fails its own.
  - The fifth changes nothing: it leaves the stave page's hidden heading unfilled, and the page's markup already holds
    the same words.
- Not tested here, and still a person's to check: a screen reader, Safari, a real phone and a real tablet.

**Kept as they are, by the owner's word**
- The sound levels, for now. The comparison by ear (equal loudness, no clipping, the accent on the bar's first beat)
  is still to do, and is the owner's.
- A melody is played at its pitches and never on the woodblock, which is for the count-in.

**Open: found in See Song's own code, not changed**
- See Song's Clear question says "This can't be undone.", though Undo brings the tiles back.
- The report after a file is opened speaks of tiles, and of "reload See Song", on every page; it cannot tell that it
  is shown on a Create page.
- See Song's Delete key takes the selected tiles out from any focus that is not a text box. On a board of cards it is
  the same key, so the owner's answer 6 is met on the stave and not yet on a board of cards.
- Once a tile is selected the rail's Delete button shows the words "Delete Selected (1)" in place of its picture and
  its label, on every page.
- The page's footer says "your files never leave your device". What can be claimed is to be settled by a trace of
  the network, which has not been run.

## The lanes' held and tied notes: as built (22 December 2026; PR #116, on `main` since 23 December)

Built from the owner's answers of 22 December on the lanes (the decisions table above). No saved format changes, and
the sound is as it was.

**What a teacher sees**
- **The ring stays with the note.** The card a note is struck on is ringed for as long as the note sounds; the beat's
  column moves on, lit. In the rows, on the second beat of a note held over the bar line, the rhythm and the bells now
  read alike: the ring on the card struck, the lit column beside it.
- **A card that only goes on is plainly not a new note:** paler, its edge in dashes, tied, never ringed. The ta tied
  over a bar line is one; the bell written again where a line or a page ends is the other.
- **One bell a note.** It says its whole length where it is struck. Written again on the next line, it says none.
- **A stage covers what it hides, in every lane, and nothing gives it away.**
  - Hide a beat, and a cover stands on it in all three lanes: the stave's box, and a card in each card lane. No cover
    stands anywhere else.
  - The note is drawn only up to there, as a note that ends there. Hide the F sharp's second beat, and each lane shows
    a crotchet F sharp and then a cover. Hide its first, and each lane shows one cover and nothing after it.
  - "Picture only" covers the words: each card's, and the pitch under the stave. Nothing is left out for a word.
- **The lanes' labels** show each section's picture without the picture's dark frame.

**The stage's rule, in full**
- A look covers a beat's picture, its word, or both. A card's picture is over its word. On the stave a beat's picture
  is its box and its word is the pitch under its note.
- **Covers.** One on each beat whose picture is hidden, in every lane, and nowhere else.
  - On the stave: the box, whole.
  - In a card lane: the card that starts on that beat, in the beat's look. On a beat a card is only held through, a
    blank cover whatever the look: no word is written there.
  - A bell is one card a note. At a stage it is cut where the stave cuts its note, at a bar line, so that it has a card
    where the stave has a note and the rhythm a card. This is the one place a bell is written twice within a line.
  - One colour in a lane, the colour of the lane's first note's card.
- **A note is drawn up to its first hidden beat.** No note, card, tie or bar of it from there on, except the covers.
  - Its cards end there: the bar along a held card stops before the cover, the ring leaves at that beat, and the cards
    fade as a note sung.
  - A bell says, on its badge, the length of the notes left in sight on the stave.
  - A cover keeps the ring for as long as what it hides sounds: to the next cover, or to the note's end.
- **Words.** Where a beat's word alone is hidden, the card that starts there has its word covered, and the pitch under
  a note struck there is covered. Nothing else changes.

**The code**
- `src/lanes/draw.ts`:
  - `stateOf` (which card is the one sounding), `goesOn`, `noteEndOf`; the pale card with its edge in dashes; the
    label's picture drawn larger than its circle;
  - `stagedItems` (a lane's cards as a stage shows them) and `stagedScene` (a page's stave as a stage shows it), with
    `lookAt` and `cutBeats`. The drawing below them draws what they give it: no rule about hiding is anywhere else.
- `src/lanes/layout.ts`: `TIED` (the pale card's strength and dashes), `ICON_FRAME` (how much of a section's picture a
  label cuts off), `nameRectOf` (where the pitch under a note is written).
- `src/notation/stave-page.ts`: a scene's ties, held bars and pitches each say the box they belong to, and a bar how
  many boxes it fills, so the lanes can leave out or shorten the ones a stage hides. Notation's own drawing is
  unchanged.
- Nothing in `index.tsx`, and nothing in See Song's own code.

**Choices made here, for the owner to confirm**
- **The ring.** The nine defaults kept on 22 December include "a tied card is ringed when its beat comes". The owner's
  answer on held beats, the same day, says the sounding card keeps the ring and a held beat lights its column "rather
  than creating a duplicate sounding card". On the ta tied over a bar line the two pull apart. This build follows the
  answer on held beats, so the rhythm and the bells read alike. Ringing the tied card again is one line (`stateOf`).
- **A bell written twice at a stage.** "One bell per sounding note" has one exception here: where a stage hides the
  half of a note after a bar line, a covered bell stands on that beat. Without it the bells would have nothing to
  cover there, and the one bell's length would say what the cover hides.
- **A cut note looks like a shorter note.** With its tied half hidden, the F sharp is drawn as a crotchet, on the
  stave, in the rhythm and on the bell. That is what suppressing the tie leaves; the cover beside it says there is
  more.

**Found on the way**
- **KD107, fixed here.** In the lanes a stage covered a hidden beat's box and the card in its column, and no more. The
  pitch under a hidden note was read under its covered box. With only a note's first beat hidden, its second showed
  the note in full, three times over. The bar along a hidden note's held beats stayed, on the stave at the note's own
  height. A hidden rest's cover was not a hidden bell's colour.
- **A first form of the fix was dropped before it left the branch.** It covered every later part of a hidden note in
  the struck beat's look. That put covers on beats the stage had not hidden; and with a note's tied half hidden, the
  bell's badge, its bar and the ring on the card struck still said what was under the cover. The rule above replaced
  it: it is shorter, and it is the owner's own word, "suppress".
- **KD108, recorded, not changed.** On the sheet, the style a tune written on the stave opens in, a stage leaves the
  same in sight. The sheet's covers are See Song's own, over the board's page, which is Notation's: it needs both.

**What was tested**
- `npm run lint`: passes (18 checklist rows and 108 known defects, across 882 tests).
- **Unit:** 1,547 passed (131 more than the follow-ups' 1,416).
  - `lanes-draw.test.ts`, 288. Every lane of 660 frames, at six stages on five tunes in both styles, against the
    tests' own reading of the tune note by note: the stave's page, each card's place and strength, the rings, the bars,
    the edges in dashes, the ties, the bells' badges and every mask. `stagedItems` and `stagedScene` case by case. The
    ring, the pale card and the badge with no stage.
  - `compile-stave.test.ts`: a note held over a bar line is struck once in the sound. The bell is weaker just after the
    bar line than just before it; the same two beats written as two notes are not.
  - `stave-page.test.ts`: a note held over two bar lines is written three times, each tie between the two heads
    beside it.
- **Browser:** `notation-lanes.spec.ts`, 17 (three more), one of them KD108's expected failure. The whole Chromium
  suite: 882 passed, none failed and none on a second try (27.2 minutes).
- **Golden frames:** the lanes' 22 drawn again; the other 270 compared byte for byte, unchanged.
- **Deliberate breaks,** one at a time, each catch read to be a failing check and not a crash:
  - 78 against the unit tests: 77 caught. The one not caught showed a missing test (a tune that starts with a rest:
    its covers took the rest's colour). The test is added and catches it.
  - 17 of them against the browser tests alone: 16 caught. The one not caught (the bells cut as the rhythm is cut)
    showed that no browser test looked at a cover's word. A "Word only" check is added and catches it.
  - Before the rule was rewritten, 54 against its first form: 48 caught. Two of the six not caught were in
    `stave-page.ts` (which box a later part's bar says, and a third part's tie); the test of a note written three
    times closes both. Of the other four, three were in code the rewrite removed, and one changes nothing that is
    drawn.
- **Where:** this container (Linux), Playwright's Chromium, local builds. No phone, tablet, other browser or production
  check has been made, and no person has yet looked at how pale a card that goes on is.

**Open**
- KD108, above.
- A cover keeps the ring for as long as the note under it sounds, which tells how long the hidden note is. So does
  the sound. A cover ringed for one beat would say a hidden minim is a crotchet.
- A grouped rest on the stave (a minim's or a whole bar's) is left out whole where a stage hides one of its beats, so
  its other beats' boxes are empty while the card lanes show their Shh. Nothing false is shown; it is not pretty.
- "Word only" leaves in sight whatever of a card's picture reaches into the strip its word is in: the foot of a note
  on a syllable card, the rim of a bell. The strip is the stage's own setting, as on the sheet.
- How pale a card that goes on is (45% of its picture), and its dashes, are this build's choice.

## Stage C: as built so far (22 December 2026; PR #118, on `main` since 23 December)

The owner, 22 December: "Stage C next. Implement read-only Practise the pitch from Notation, See it on the stave from
compatible bells boards, and Lanes for compatible bells boards. Preserve each environment's independent functionality.
Do not invent missing musical information or introduce unnecessary schema changes."

It has three parts. The first is built here. What was found on the way to the other two is written under it, since
it shaped them; they are built since, and are the next section.

### Part 1: Practise the pitch, from Notation

*Since 28 December there is one Practise, which opens the rhythm; the two ways to practise are at the top of either
view, and the views are in pictures ("Ensemble, stage 3, second part", below). What this view shows and sounds is as
it was built. A reader is told "Play pitches", "Play do" and "Close: back to the tune" of the tiles Play, Do and Close.
Since 29 December the key is named, and never do as a pitch ("Do is a scale point, and the key is what is named", at
the end).*

**What a teacher sees**
- **A second practice button,** beside the first. The two share a row, read across: Practise, the rhythm, the pitch.
- **The tune's pitches in a row, without its rhythm.** Each note that sounds, once, in order:
  - its bell, which is the scale point it is in the tune's key;
  - its pitch under the bell, as the stave writes it;
  - its place: higher on the view the higher it is on the stave, so the row is the tune's shape.
- **A line that says what is hidden.** How many notes, in which key, that each is played for one beat and the rests are
  not played.
- **Play pitches** sounds each note at its own pitch, in the sound the tune's video is made with, one beat each at the
  tune's tempo. Each bell is ringed as it is heard.
- **Play do** sounds the key's do by itself.
- **Back to the tune,** Escape or the browser's Back closes it. The tune, the blue box and Undo are as they were.

**The brief's phase 3, point by point**

| The brief | Here |
|---|---|
| "Notation → Practise the pitch using the same melodic sequence." | Each note that sounds, once, in the tune's order (`pitchRowOf`). A note held over a bar line is one note. |
| "Provide written note names and, where a tonic is defined, movable-do." | The pitch under each bell, as the stave writes it. The bell is the scale point in the tune's own key. A tune on the stave always has a key. |
| "Retain octave, pitch spelling and interval relationships." | A note keeps its line or space: that is its place on the view, and the note it sounds. It is spelt as its key spells it (F♯ in G, B♭ in F). The row's shape shows the steps between notes; a reader is told them ("2 steps lower"). |
| "Hide rhythm only as a presentation choice." | The lengths and the rests are hidden, and the view says so. The tune is only read, so nothing is lost. |
| "Keep hand signs and bells; label unsupported chromatic or transposition cases rather than approximating." | Bells. Hand signs are not in the view yet. The stave writes only its key's notes, so no chromatic case arises, and nothing is transposed. |
| The gate: "One known-key phrase gives correct written names and scale degrees; no-tonic input does not silently become C major." | The first half is met: the release fixture gives G, A, F♯, G and do, re, ti, do, in a unit test and in the page. The second half does not arise here. It arises in part 2, for a bells board. |

**The code**
- `src/teach/pitch-row.ts`, pure: a tune's notes in order, each with its line or space, the note it sounds, its written
  and its spoken pitch, its scale point, its bell (the lanes' `bellOf`) and its move from the note before; and the do
  the row is heard from, the lowest do the stave shows in the key.
- `pitchRow` in `src/exercises/sound.ts`: the notes one after another, a gap apart, each at its own pitch in the voice
  it is given, at the level of a bell heard by itself. No beat and no count-in.
- `src/workspace/pitch-practice.ts`: the view. It takes the tune's music as its board keeps it, checks it, and reads it
  through the stave's own reading (`tuneOf`).
- `src/workspace/practice-view.ts`: what the two practice views share.
  - **One history entry between them.** Each view used to keep its own. A view opened while the other's step back was
    still to land would have been closed by it.
  - **The keys.** A key pressed in a view goes no further than its dialog. A key pressed with the focus nowhere is
    stopped before any listener of the page's.
- **No line of the page's script changed.** Its `dialogOpen()` still names the rhythm's dialog alone. The views now
  keep their own keys, so the pitch's dialog needs no line there.

**Choices that are the owner's**
- **One beat each, not the tune's rhythm.** Practise the rhythm leaves the pitches out; this leaves the rhythm out.
  The tune played as it is written, pitches in rhythm, is the Play tune control the owner put in stage F.
- **Bells only.** Pitch has hand signs too. They can be a second look of the same row.
- **The two buttons on one row.** Practise the rhythm's button now reads "the rhythm" after the word Practise. As two
  buttons one under the other, the second was cut off at the foot of the panel at 1280 x 720. (One tile since 28
  December: the owner struck out "the rhythm" and "the pitch".)
- **Play do.** Not asked for. A pitch is sung from do, so the view can sound it.
- **A note under do keeps its bell's name.** In G the F sharp under do is ti, lower on the view, as the lanes show it.
  The bells have one ti; tonic sol-fa would mark this one as the ti below.

**Found on the way, for parts 2 and 3**
- **A bells board has no metre.** Its music says 4 beats in a bar because the code writes 4; nobody chose it (M4). Its
  beat is accented in fours all the same.
  - So on the stave a bells board has no time signature and no bar lines, and a note is not cut at a bar line.
  - Writing it in 4/4 would break the brief: "Do not turn unknown durations into crotchets, unknown metre into 4/4 or
    unknown tonic into C major."
  - The stave's page and the lanes are drawn in bars throughout, so both need a way to be drawn without them.
- **A bells board has no music until its video is made, and no key until one is chosen.**
  - Before the video, the page knows the board's cards, not a tune.
  - The key is chosen on the video's Audio panel, and is C until then (M5). The view has to say which do it shows, and
    never pass C off as chosen.
- **Which boards fit the stave,** by the note each bell sounds, against what Notation's Create writes on. (As built,
  the two views draw a little more than that, so every bell of these four keys fits: the next section.)
  - in C, every card;
  - in B flat, every card but low do, which is below middle C;
  - in D, every card but high do, which is above the stave's top C;
  - in F, do to sol;
  - B, D flat, E flat and E have no key signature the stave here writes.
- **Pitch's D and F are an octave above the stave's.** The stave counts do from the D and the F below middle C. The
  notes that sound are the same, so the view can read one as the other. Nothing is saved, so nothing is converted.

**What was tested**
- Unit (1,560 tests pass, 13 of them new): `pitch-row.test.ts` (12 tests: the brief's tune as four pitches with their
  written names, scale points and bells; the do each key is heard from; a pitch spelt as its key writes it; rests left
  out; a note held, and a pitch struck twice; the words for a move) and one in `exercises.test.ts` (the pitches a gap
  apart, each at its own pitch in the voice it is given).
- Browser (13 new tests, 895 in the suite): `pitch-practice.spec.ts`, with the panel's layout in
  `notation-make.spec.ts` (no control cut off by the panel's frame on any side; the two practice buttons on one row,
  each a full touch target) and the shared way out in `rhythm-practice.spec.ts`. The three files together: 56 passed.
- The whole Chromium suite was not run on this tree by hand. It is left to the repository's checks on the pushed
  commit, and their result is in the pull request.
- Faults put into the new code one at a time, to see whether a test notices: 56, of which 55 were caught.
  - Two were not caught at first. One showed a real gap: nothing checked that Practise the rhythm empties its view as
    it closes. A test now does, and catches it. The other showed the layout test only compared a control with the
    window; it now compares it with the panel's frame on three sides and checks the two buttons' row and size.
  - The one still not caught changes nothing on the page: the row's two buttons laid out as a column that wraps are
    still side by side.
- Not reached from the page, so not tested: the view's own refusal of a tune with no notes (the maker refuses first),
  and the shared way out's guard for a view that is not the one on show.

**Open**
- Parts 2 and 3: built since (the next section).
- Hand signs in the view.
- A person's checks: a real phone and tablet, Safari, a screen reader, and how the row reads on a classroom's screen.
- A bell is lit by the delay the browser reports for its sound. A real speaker's delay is not measured.

## Stage C, parts 2 and 3: as built (22 December 2026; PR #123, on `main` since 23 December)

The owner, 22 December: "See it on the stave from compatible bells boards, and Lanes for compatible bells boards.
Preserve each environment's independent functionality. Do not invent missing musical information or introduce
unnecessary schema changes."

**The one thing under both: a board of cards has no bars.** Its music says four beats in a bar because the format
wants a number and the maker writes 4 (M4). Nobody chose it. So a board is read as a tune with no time
(`FreeTune`, `src/notation/stave-board.ts`):
- no time signature and no bar lines;
- a held note written whole, as the one note it is: a minim, a dotted minim, a semibreve;
- cut, and tied, only where a line ends, since a line has to end somewhere;
- no bar line closing a line either: the stave is left open at each line's end, and where the board ends;
- no rest written to fill a bar, because there is no bar.

Its time is the word `free`, not a number and not nothing. Anything that counted in bars of it would be stopped by the
type checker, where a 4 left in by mistake would have drawn bar lines.

### Part 2: See it on the stave

**What a teacher sees**
- **A button beside Key,** in the Audio panel of the video's page: "See it on the stave". It is in Key's own row, so
  the panel is no taller and each of its controls is still in view at 1280 x 720.
- **The board's notes on a treble stave,** in a view over the page. Each note is as long as its card is held, with its
  pitch written under it. Over the stave, a sentence: how many notes and beats, in which key ("in the key of B flat: the
  Key in Audio"), and why there is no time signature and no bar lines.
- **Bells in their colours,** hand signs in ink, written note cards in ink with no key signature and nothing said of
  do. A written pitch has no do; its music is filed under C only because the format needs a key.
- **Lines of sixteen, eight or four beats,** as few as the room allows at a size that can be read. Drawn again when
  the window changes.
- **The same notes in words,** in a list a screen reader has: "B flat: a minim, 2 beats".
- **Back to the video,** Escape, or the browser's Back closes it. The focus returns to the button.

**The keys**
- The stave here writes keys of up to two sharps or flats. Of the eight keys a board can be made in, those are B
  flat, C, D and F.
- In B, D flat, E flat or E the button reads "Why not on the stave?". Pressing it writes the reason under the row and
  takes it away again: "The key is E flat, which has three flats. The stave here writes keys of up to two sharps or
  flats, so it cannot write this board: choose B flat, C, D or F for Key."
- Nothing is drawn in a nearer key. A board in E flat shown in D or in F would be wrong notes.

**It only looks.** No card, cue, key or style is changed, and no edit is left to undo.

### Part 3: the lanes for a board of bells

**What a teacher sees**
- **Lanes and Lanes grid among a bells board's styles.** The three lanes a tune written on the stave has: its rhythm as
  syllable cards, its stave, and its bells, every card in the column of its own beat. (Since 29 December the board's pitches
  are not written under its stave there, over its bells: "Do is a scale point, and the key is what is named", at the end.)
- **With no bars.** No bar line in any lane. A page is eight beats: one line of eight in the rows, two of four in the
  grid. It is a page's length and no more.
- **One bell a note,** with its length on it. A held note's rhythm is cut and tied only where a line ends: in the rows
  a minim over the middle of the line is one ta-a; in the grid, where the line ends between its beats, ta tied to ta.
- **The grid's fourth square** says the board's name and "Key of C". No time, and not "C major": the board says no more
  of its key than the teacher chose. (It said "do is C" until 29 December. Do is scale point 1, and no pitch.)
- **A cue is a card.** A card held several beats lights each of its beats in turn, for an even share of the card's
  time. A stage hides a card, so every beat of it, in all three lanes.

**Where the lanes are not to be had, and what is said**
- A key the stave cannot write: the two buttons are shown, not to be had, and a note says why. A video already in
  lanes is shown on the conveyor.
- A card taken off the board or played out of the order the board is read, in See Song: the same, with its own note.
- Hand signs and written note cards are not offered the lanes at all. A hand sign's card may show its word or not, and
  that is not kept with the music, so the lanes could not show the cards as the board does. A written note has no do,
  so it has no bell.

### What changed from what part 1 found

- **Every bell of the four keys fits.** Part 1 measured boards against what Notation's Create writes on, middle C to
  the C above, and found that B flat's do, D's high do and half of F's bells lay outside it. These two views only
  draw, so they draw a little more: from the B flat under middle C to the F on the top line (`DRAWN_LOWEST`,
  `DRAWN_HIGHEST`). One ledger line below, none above. No bell is refused or moved an octave.
- **A key is found by its tonic, in any octave.** Pitch's D and F are an octave above the stave's own, and the same key.

### How it is built

- **Pure, tested without a browser:** `src/teach/board-stave.ts` (a board's music as a tune the stave draws, or why
  not); the stave's rules for a tune with no bars in `src/notation/stave-board.ts` and `stave-page.ts`; `lanesOfBoard`
  in `src/teach/lanes.ts`; the lanes' layout for such a tune in `src/lanes/layout.ts`.
- **The view:** `src/workspace/stave-view.ts`, a dialog on the practice views' own way of opening and closing.
- **The page's script,** in the lanes' part alone: what the lanes show is now asked of one function (`lanesWay`), which
  answers with the board or with why not, for a tune on the stave and for a board of bells.
- **The order a board is read in** is a file of its own (`src/teach/reading-order.ts`). The lanes ask it whether a
  board's cues are still in that order, and the app's page must not load the board maker's own code to ask: that code
  is fetched only on a Create page.
- **Nothing saved differently.** No field is added. Lanes and Lanes grid are names the format already has.

### Choices here that are the owner's

- **The stave draws beyond what Notation's Create writes on.** The other course is to refuse a board with a note
  outside that range, which is most boards in B flat, D and F.
- **Four keys of eight.** The stave could learn more key signatures. That is a change to the stave itself, and to what
  Notation's Key menu offers or does not.
- **Bells in colour with their pitches' names, and no switches in the view.**
- **The lanes for bells only.** For hand signs the Pitch lane would have to show hand-sign cards, and to know whether
  each shows its word.
- **"Key of C"** ("do is C" until 29 December), where a tune written on the stave says "4/4 · C major". The second is
  still the open question from the pentatonic work.
- **Where the button is.** Beside Key, because the key decides what the stave writes. It is not in sight until the
  Audio panel is opened.
- **Nothing marks the board's end.** Written music ends with a double bar line. That is no bar's line, and it would
  say only that the board ends there. It is not drawn until it is asked for.
- **A board opened where other cards are made** is not offered the view: the Audio panel there already says where the
  board was made, and its music is shown on that page, in the look of its own cards.

### Not as tidy as it could be

- **A board's file with its cues out of order, opened on its own Create page without its audio.** The page makes the
  video again from the board, which puts the cues back in reading order. The lanes are then to be had, but the style
  was changed to Conveyor as the file opened and the report says why. Picking Lanes again shows them. Opened in See
  Song, the same file is shown as it is. (Since 29 December the cues stay as they were saved there too, so the lanes are
  not to be had for it, and Conveyor and the report are right: "The fruit cards", at the end.)
- **One line of See Song's is now incomplete:** the Style panel's sentence for a screen reader says the lanes are
  "offered for a tune written on the stave". It is not this work's to edit.
- **On a board of bells the two lanes are the third row of style cards.** At 1280 x 720 that row is cut by the bottom
  of the Style panel: the pictures show, and their names and the note under them need the panel scrolled. A tune
  written on the stave has three styles, so its lanes are in the first row. The panel is See Song's.
- **No way from the view into Notation's Create.** Taking a tune into another section is stage E.

### What was tested

- **Unit tests:** 1,682 pass, 106 of them new: the stave's rules for a tune with no bars, the reading of a board as
  one, the lanes' cards and layout for it, a board's frames drawn in both styles, four keys and two sizes, and what the
  painter strokes.
- **Browser tests, Chromium:** 955 pass, 17 of them new: the view (6), a board of bells in the lanes (10) and its 24
  golden frames (1). The 22 older lanes frames are byte for byte as they were.
- **Deliberate breaks:** 78 single faults put into the new code, one at a time, each run against the tests that should
  catch it. 76 were caught by a failing check. The other two change nothing that can be seen: each takes away a guard
  that another rule already makes.
- **Three of the 78 were not caught at first:** hand signs drawn in the bells' colours, the view offered for a board of
  another page's cards, and a line of the stave drawn on past the board's end. The tests were strengthened until each
  was.
- **Found by the whole suite, not by the new tests:** the first whole run failed one test of the production build. One
  new import had made the app's page load the board maker's own code at once. The function it needed is now in a file
  of its own, and the second whole run is the one counted above.
- **Found by looking, not by a test:** every line of a board's stave ended in a line down the stave, a bar line in all
  but name, while the page said there were none. The scene's list of bar lines was empty and the tests read the list;
  the painter drew the line all the same. It is gone, and the tests now read the painter's strokes and the page's
  pixels. At 640 x 360 it was 23 pixels, which the golden comparison lets pass on an everyday run.

### Open

- A person's checks: a real phone and tablet, Safari, a screen reader, and how the stave reads on a classroom's screen.
- The choices above.

## Pentatonic scales: as built so far (22 December 2026; PR #119, on `main` since 23 December)

**What was asked.** The owner, 22 December, in two words: "pentatonic scales". A question put back (where, and in what
order the notes should come) was closed unanswered when the session restarted, so what follows is this build's reading.
Each choice is named below and is the owner's to change.

**What the app had**
- **No scale but the seven-note one.** A tune's note is a degree of the major scale, 1 to 7, and nothing named any
  other set of notes.
- **Levels that leave a pentatonic class early.** Pitch's and Notation's levels bring in fa at level 3 (level 2 of the
  dictations), before la. Without fa and ti a class could use two levels of Aural perception and one dictation.
- **Create pages that always offer all eight notes.**
- **One label that says more than was chosen.** The lanes' title square calls a tune in the key of G "G major". For a
  pentatonic tune that is the wrong word. Not changed yet.

**The scale**
- Do, re, mi, sol and la: degrees 1, 2, 3, 5 and 6 (`PENTATONIC` in `src/music/pitch.ts`). Fa and ti are the two
  degrees a semitone from a neighbour, so no two notes of it are a semitone apart.
- Movable do, as everything else here: the same five degrees whatever the key is. A tune's notes are kept as they
  were, so no saved file changes and a pentatonic tune is a tune that uses these degrees.

**Part 1: the activities' levels** (`src/exercises/`)
- **A Scale choice** on an activity's levels in Pitch and Notation, beside Cards: Whole scale or Pentatonic.
- **The levels.** The whole scale's levels with no fa and no ti are the same levels, as the same objects, so a best
  score is one record on both scales. After them: the pentatonic scale, then the scale with the high do.

  | | Whole scale | Pentatonic |
  |---|---|---|
  | Aural perception 1 | do, sol, high do | the same level |
  | Aural perception 2 | do, mi, sol, high do | the same level |
  | Aural perception 3 | do to sol, by step | do, re, mi, sol, la |
  | Aural perception 4 | every note | do, re, mi, sol, la, high do |
  | Melodic dictation 1 | three notes from do, mi, sol | the same level |
  | Melodic dictation 2 | four notes from do to sol | four notes from do, re, mi, sol, la |
  | Melodic dictation 3 | five notes from every note | five notes from the scale and the high do |

  Notation's three activities are the same on C: C, D, E, G and A, then with high C.
- **The address** says the scale after the look (`#pitch/perception/bells/pentatonic/3`). One that names no scale is
  the whole scale's, so every link kept before opens what it did. The scale last shown is kept on the device, once for
  Pitch and Notation.
- **A level only the pentatonic scale has** is named as one wherever it stands alone ("Level 3, pentatonic"), and
  keeps a best score of its own.

**Part 2: Pitch's Create** (`src/workspace/make-board.ts`)
- **A Pentatonic box at the end of the tray,** for the cards that are notes: the bells, the hand signs and the written
  note cards. Rhythm's cards are not notes.
- **Ticked, the cards the scale leaves out are put away:** fa and ti; F and B of the written notes, which are a scale
  on C (`outsidePentatonic` in `src/teach/resource-sets.ts`).
- **Each leaves its place empty.** The cards left stay where they were, and the gap shows the wider step from mi to
  sol and from la to the high do, as a xylophone's does with two bars lifted off.
- **The tray's, not the board's.** A card already on the board stays and can still be taken off; the page says how
  many the board keeps. The box is no step to undo, and nothing of it is saved with the board.
- **Kept on the device** for each of Pitch's kinds.
- **One line of the page's script** (the makers' host) changed with it. The tray was "filled" once it had a child; the
  box is now a child from the start, so it is filled once it holds a card.

**Choices that are the owner's**
- **Where.** The activities first, because that is where a pentatonic class was stopped. Then Pitch's Create.
- **Gaps, not a shorter row.** The tray could close up to six cards. The gaps keep each card in its place and show
  the two wider steps.
- **A box, and at the tray's end.** In the row under the tray it pushed Make my video to a second line on the hand
  signs' screen, and took 55 px from the board.
  - **Not at every width, though.** As first pushed, the box at the tray's end did the same harm at other widths: where
    the eight cards just fill a row, it dropped under them and its row took 54 px from the board. That is from about
    1000 to 1060 px and from 720 to 899; a tablet held sideways is 1024. It was found by measuring the tray before and
    after the box at twenty widths, and put right before any merge.
  - **So the box stands where it costs nothing.** At the tray's end where it fits on the row of the last card; in the
    row under the tray, before Make my video, where it does not. That row already has a second line at those widths.
    The page measures which, whenever the tray's width changes (`keepScaleBoxOffARowOfItsOwn`). Between about 1055 and
    1060 px neither has room, and a row is added either way.
- **A card put away is still on the board if it was there.** The other way is to refuse the box, or to take the
  cards off; both change a tune because of a setting.
- **The order of the notes.** The levels grow as the whole scale's do, wide apart first: do and sol, then mi, then the
  whole pentatonic scale, then the high do. Pentatonic singing is more often taught from sol and mi outwards: sol and
  mi, then la, then do, then re. That order is a change of the lists in `model.ts`, and of nothing else.
  - A level of two notes cannot be a perception level as the rounds are made: the note shown would give the answer
    away in six rounds of eight. A route from sol and mi would begin with mi, sol and la, or the rounds would have to
    hear the same note again far more often.
- **Level 3 brings in re and la together.** The whole scale's level 3 brings in two notes as well (re and fa). A level
  between, with re alone or la alone, would make five levels.
- **One choice for Pitch and Notation, kept apart from the Create pages.** A class is on one scale, so Notation opens
  on the scale last shown in Pitch. The Create pages will keep their own.
- **"Whole scale" and "Pentatonic"** are the two names. The whole scale's last level already called itself "The whole
  scale".

**What was tested**
- Unit (1,563 tests pass, 3 of them new, in `exercises.test.ts`): the scale's five degrees; the levels on it; the
  addresses. The tests that walk every level and check every rule of a round now walk the pentatonic levels too.
- Browser (2 new tests, 897 in the suite, in `resources.spec.ts`): the choice, the address, what is kept, what an old
  link opens, Rhythm without the choice; and a pentatonic level played to its end. The three tests that every screen
  fits without scrolling also open the new screens. The four files that use the Resources page: 101 passed.
- The whole Chromium suite was not run on this tree by hand. It is left to the repository's checks on the pushed
  commit, and their result is in the pull request.
- Faults put into the new code one at a time: 40, of which 39 were caught, each by a failing check. The one not caught
  counts a pentatonic address's levels against the whole scale's list: the two lists are as long, which a test pins,
  so it changes nothing.
- A mistake of this build's own, caught by a count: an edit to `resources.spec.ts` cut out the existing test of a whole
  perception level. The suite's count came to one fewer than it should; the test was put back unchanged.
- Part 2. Unit: 4 new tests (1,567 pass), in `pentatonic-cards.test.ts`. Browser: 3 new tests (900 in the suite), in
  `pitch-make.spec.ts`; the nine files that use a Create page, 154 passed.
  - Faults put in one at a time: 22, all caught, each by a failing check. One was not at first: the page counting the
    box as a card in the tray. A test with the cards' pictures held back now catches it.
  - The box's place by width: 4 more browser tests (904 in the suite). One at a tablet's width: under the tray, before
    Make my video, a full touch target; it works there and keeps the focus; back to the tray's end when the window is
    wide, and under the tray again when it is narrow; and the browser never told of sizes changed while it reported
    them. Three more, one for each kind of card, at eleven widths from 390 to 1280: in sight, and never alone on a row
    of the tray. Faults put in one at a time: 9, all caught. One was not at first: the box moved in the same moment
    the browser reports a size. The test now listens for the browser's own complaint, and catches it.
  - Two things found by the tests, both put right before the push. A rule for the box's height also reached the Audio
    panel's own box and pushed it out of view. And a test that measured the cards' places from the window passed alone
    and failed beside other files: the view slides up a few pixels as the page opens. The places are now measured
    from the tray's own corner.

**Open**
- **Notation's Create.** A note is written there four ways (a pitch key, a typed pitch, a click on a line or space, and
  an arrow that moves a note a step), so a pentatonic choice has to settle each: refuse fa and ti, or step over them.
  Not started.
- **The written note cards are a scale on C alone.** The pentatonic scales on F and G also need no sharp or flat (F, G,
  A, C, D and G, A, B, D, E), and the box does not offer them.
- **The box's words were spoken, not shown.** What a card maker says was read out and not written on the page. It is
  recorded as KD109 and fixed in the pull request stacked on this one (below).
- **The lanes' title square** still says "G major".
- **The minor pentatonic** (a tune that ends on la) needs the la and the sol below do. The bells have neither; the
  stave has them in G and F.
- A person's checks: how the two choosers read on a real phone, and with a screen reader.

## What a board of cards says, in sight: as built (22 December 2026; PR #120, on `main` since 23 December; KD109)

**The defect.** A Create page with a board of cards spoke through a status region hidden from sight, and nowhere else.
Where a press changes nothing a person can see, a sighted teacher was told nothing. Make my video on an empty board
did, to the eye, nothing at all. It is live until this lands, on every screen of cards. Found while mapping stage C's
second part, which has to say why a board of bells cannot be shown on the stave.

**The fix**
- **Two ways to speak** (`MakeDoor` in `src/workspace/make-door.ts`). `say` is read out, as before. `tell` is read out
  and shown. A maker tells what has nothing else to show for it: an empty board asked for its video, a full page, a
  picture that cannot be read, a board that cannot be timed, the cards the board keeps under the Pentatonic box. It
  says what a press can be seen to do: a card placed, the hands shown without their words.
- **The notice** stands over the foot of the board, in the middle of the tray's width. It takes no room, lets a press
  through, and is hidden from a reader, who has the words from the status region.
- **No clock.** It goes at the next thing said, or the next press or key. The press that brought it comes before it,
  so it is not taken away by its own press.
- **On a long page** (under 900 px wide, where the page is one column) it holds to the top of the window.

**Choices that are the owner's**
- **A notice, and not a line that is always there.** Notation's Create keeps a line under its stave for whatever it
  last said. A line like it here costs the board about 25 px of height at 1280 x 720, where the first row of cards is
  already cut off at the foot, and it would say "Beet placed in slot 1 of 24." under a card everyone can see land.
- **Only what has nothing else to show for it.** The other way is to show everything said.
- **Where it stands.** Over the foot of the board it covers a strip of the board until the next press. It could hold
  to the top of the window at every size, as it does on a long page.

**What was tested**
- Browser: 3 new tests (903 in the suite), in `rhythm-make.spec.ts`, and the Pentatonic box's notice in
  `pitch-make.spec.ts`. The eleven files that use a Create page: 182 passed.
- KD109's test was first written as an expected failure, and run once as an ordinary test to see that it fails at the
  check that the words are in sight, and nowhere before it.
- Faults put in one at a time: 16, all caught, each by a failing check. One was not at first: the notice emptied and
  left standing. A check that it is gone now catches it.
- The whole Chromium suite was not run on this tree by hand. It is left to the repository's checks on the pushed
  commit, and their result is in the pull request.

**Open**
- A person's checks: whether the notice is noticed on a classroom's screen, and on a real phone; a screen reader
  hearing the words once and not twice.
- The note for a board made on another page, and the Audio panel's own status, are shown where they always were.

## The lanes: every card's picture has round corners: as built (22 December 2026; PR #122, on `main` since 23 December)

**What was asked.** The owner, on a lanes frame with three cards ringed (two syllable cards and a bell): round corners
for every one of these, everywhere.

**What was there.** A card in the lanes was a white card with round corners. Inside its white edge its picture was
drawn square, so the coloured back of a syllable card or a bell came to four hard corners inside a round frame.

**What is built.**

- The picture is cut to round corners about the same middle as the card's own: the card's corner less its white edge
  (`pictureCorner`, `src/lanes/layout.ts`). At 360 that is 6 less 3 pixels for a card 51 wide; it grows with the frame.
  The white edge is then as wide round a corner as along a side.
- A bell's length and a stage's cover are drawn inside the same corners.
- The cut is made at the drawing (`drawCard`, `src/lanes/draw.ts`). No card's file is changed.
- It holds for every card the lanes draw: of a tune written on the stave now, and of a board of bells once the lanes
  show one (stage C).

**"Everywhere": where the cards are shown, and what each place does.**

| Place | Before | Now |
|---|---|---|
| The lanes (both styles, every size, the preview and the exports) | square picture in a round card | round, nested |
| The tray on a Create page, Practise the pitch, Resources' activities and levels | round already, by the stylesheet | as it was |
| The board's own page (the Define view, and its PDF) | square | square: See Song's drawing |
| See Song's six other video styles (conveyor, sheet, spotlight, phrase line, now and next, vertical), and a round's or a canon's lanes | the picture drawn with square corners | square: See Song's drawing |

The last two rows are the other half of "everywhere". They are See Song's code, which this work does not edit; they are
listed for its side, with the rule used here.

**What was tested.** The corner's size as a rule, and on every card of every frame a video is drawn at; every picture
cut to its own square with that corner, the length and the cover inside it, on the frame and on a layer, and the cut
lifted after each card; real frames at 360 and 720 in both styles. Fourteen deliberate breaks, each caught by a failing
assertion: no cut, the wrong corner (the card's own, one worked out from the picture, one that does not grow with the
frame, one far too round), the wrong square, the cut left on, the length or the cover outside it, a corner let go
below square.

**One thing learnt about the golden frames.** At the comparison's everyday tolerance the 22 old lanes frames still
passed with the corners round: a corner is a few pixels, and up to 0.2% of a frame may differ. So that comparison
would not have caught the corners going square again. The frames are compared byte for byte in the commit that
changes them, and the corners have a test that reads them.

**Open, for the owner.**

- How round. The corners are nested exactly, which is modest: about 6 pixels on a card 100 wide. Rounder is one number.
- Whether "everywhere" means every tile on See Song's side, or only the app's own cards there. A teacher's own symbol
  sheet has tiles with frames of their own.

## Create: the page laid out as the owner drew it: as built (22 December 2026; PR #121, on `main` since 23 December)

**What was asked.** The owner, on a marked-up picture of Pitch's Create, the tray of cards and the row of controls
ringed and an arrow to the top of the page: "Could these move to above the page so then you can show more of the
actual size of the paper". Then a drawing of the whole page, which is what was built:
- in the bar: the ways out, the page's name over the kinds of card, the logo, the note's length, the tools;
- no heading row;
- the side tools in one column: Pan up, Pan down, the two zooms, a picture of one's own, Delete, Clear, PDF, ZIP;
- the tray of cards, with the Pentatonic box at its end;
- a thin strip: the page on show between Prev pg and Next pg, Add page, and Make my video at its end;
- the page, down to the foot.

**What was there.** A heading row (the name, a sentence saying what to do, a panel for a picture of one's own); then
the page; then the tray; then the row of controls with Make my video; then a bar with nothing in it. Eleven side tools
in two columns. The page had what was left: 269 px of a 720 px window.

**What was built**
- **The bar holds the page's name, the kinds of card and the note's length** while a board of cards is on show, and
  none of them on the video's page or on any other page. The name is the page's heading there.
- **See Song's heading row, its page caption, its three page buttons and the bar under its stage are not shown** on a
  board of cards. Each is hidden by one rule of the makers' own, under a class the makers' host puts on the page
  (`make-cards`) only while a board of cards is on show. See Song's page never has it.
- **The strip is the makers' own.** Its buttons call what See Song's own page buttons call; its count is the page's
  own count, copied. A way that leads nowhere (Prev pg on the first page) is marked so, stays in reach of Tab and does
  nothing, as the side tools' own did. A page turned is said to a reader ("Page 1 of 2."), since the count changes in
  sight only; a page added was said already.
- **A picture of one's own is a side tool** on a board of cards, since the panel it was in went with the heading row.
  It presses that panel's own button, and what the panel said is told in the notice.
- **The notice** (KD109) hangs under the strip, over the head of the board.
- **What is read and reached by Tab is in the order seen:** in the bar, and down the page.
- **Earlier sections of this document describe the page as it was when they were written:** the row of controls under
  the tray, the notice over the foot of the board, the Pentatonic box's second place in that row.

**Where each thing stands, by the room there is.** The page measures itself and tries each thing in its first place
again when the layout comes on and when the window or the tray changes size.

| | First place | Second place, and when |
|---|---|---|
| The page's name | The bar, after the ways out | A row at the bar's foot, under 1000 px, where the bar is not one row |
| The kinds of card | The bar, under the name | A row over the tray, where they would run into the logo (Pitch's three, under about 1200 px), or the bar is not one row |
| The note's length | The bar, after the logo | That row, if there is one; otherwise the start of the strip. Where it would run into the bar's tools, which grow with the window's height: from about 1350 px wide it stands in the bar at any height; at 1280 px wide it does at 720 px tall, with a pixel to spare, and not at 740 |
| The Pentatonic box, and the box for the cards' words | The tray's end | That row, where the cards fill the tray. The word box leaves first; on a phone the Pentatonic box, since the word box is narrower and fits beside the last cards (29 December) |
| The side tools | One column, from a stage 605 px tall (a window of about 760 px) | Two columns below that; See Song's three below a stage of 406 px (a window of about 560 px) |

**What it gives, measured.** On Pitch's bells, the page's width by its height:

| Window | Before | Now |
|---|---|---|
| 1280 x 720 | 1064 x 269 | 1064 x 384 |
| 1366 x 768 | 1142 x 317 | 1217 x 432 |
| 1280 x 800 | 1056 x 349 | 1127 x 464 |
| 1024 x 768 | 800 x 246 | 875 x 356 |
| 1366 x 650 | 1098 x 199 | 1162 x 314 |
| 1000 x 600 | 738 x 120 | 800 x 188 |
| 1920 x 950 | 1696 x 499 | 1751 x 614 |

- At 1280 x 720 the 115 px of height come from four places, each with its gap: the heading row (66 px), the page's
  caption (11 px), the row of controls, where the bar holds what was in it (76 px), and the empty bar under the stage
  (22 px). The strip takes 60 px back.
- The width comes from the side tools: one column where they stood in two.
- The page is still drawn to its frame's width, so a wider frame shows the sheet larger and a taller one shows more of
  it. At 1280 x 720 the first row of slots is whole and the second has begun.

**A fault that was there, and is mended by this (KD111).** In a window too short for the cards and the page together, the
stage cut off what did not fit, and with the cards under the page that was the row with Make my video: out of reach
at 900 x 600 and at 940 x 700, cut through at 1000 x 600. The stage's rule is See Song's, whose own page has only the
board in that column. On a board of cards the column now scrolls: at 900 x 600 the tray, the strip and the page are
all reached, and from 1000 x 600 everything is in sight without scrolling.

**Not as drawn, and why**
- **Two columns of side tools at the drawing's own size.** Nine cards of 44 px, each with its word, need 605 px of
  stage; a 720 px window has 566. One column there would mean cards of 40 px. The owner's rule for touch targets is
  44 px, so the column waits for a window of about 760 px.
- **"Picture", not "Own picture".** A side tool's word is one line under its card, and two words do not fit under a
  card of 44 px. Its name for a reader and under the pointer is "Add your own picture".
  Since 23 December 2026 the tool has a chooser of its own, which takes several pictures at once, and it only adds:
  each picture goes in the next empty slot, as a card does, and on a new page when the board is full. Until then it
  pressed See Song's tool, which took the place of the card last placed (KD112).
- **Zoom out before Zoom in.** The drawing has them the other way round. The order is the one See Song's page has,
  and a different order on this page alone would be read and reached in an order other than the one seen.
- **No thin lines beside the logo.** The one before the note's length has no room at 1280 px: with it the note's
  length would leave the bar at the drawing's own size.

**Choices that are the owner's**
- **One column at 720 px, with smaller cards.** Cards of 40 px would do it, and each has its word under it, which is
  pressed with it. It breaks the 44 px rule as the rule is tested here.
- **The sentence that said what to do** is out of sight: Help's guide has it, and a reader has it from the tray. It
  could stand in the strip on a first visit.
- **The whole sheet, with the window scrolling.** The page at its full height under the cards. It changes how every
  step of See Song fits the window, so it is a change to plan with See Song's side.

**What reaches into See Song's part of the page.** All of it is in force only under `make-cards`.
- Two places in the bar, empty and not shown at any other time.
- One side tool added to the rail, hidden at any other time. The rail's own rules count its children, and it had ten
  before: no rule of See Song's changes its answer at eleven.
- Rules that hide the heading row, the caption, the three page buttons and the bar under the stage.
- Rules for the rail: one column in a tall stage, two in a short one.
- One rule that lets the stage's column scroll.
- The host calls `changePage`, `resizeCanvas` and `addBlankPage`, and presses the panel's own button for a picture.
  It draws the page again when its frame changes size, since nothing else does unless the window changes.

**Recorded on the way: KD110, See Song's.** It was noted for See Song's side in pull request #115, and has a row in
the register and a test since this layout, which puts it in plain sight. Once a card is selected, the Delete side tool is no longer a picture card:
its picture and its word are replaced by the text "Delete Selected (1)", which does not fit in the card. A card
placed is selected, so on a board of cards the first card placed does it. It is in what is live, on See Song's own
page too. Recorded with an expected-failure test; not mended here.

**Since mended, on See Song's side.** The tool is never rewritten: how many tiles it would take is said in its name,
out of sight. Where the two pieces of work met, the test's mark came off and the register's row reads "fixed (pending
release)".

**What was tested**
- Browser: the twelve files that use a Create page, 216 passed, 30 of them new (`make-layout.spec.ts`). Unit tests:
  1,567 passed, none of them changed.
- Faults put in one at a time: 51 in a first round, 46 caught, each by a failing check. Of the 5 not caught, two showed lines that did nothing, which were taken out (an observer of the page's class; a rule for the size of a phone's two page buttons); two showed tests that looked in the wrong place, which were mended and then caught them (the layout following the view, on Rhythm, which has no box that moves; a size changed while the browser reports sizes, with the tray changing alone); and one is the same answer reached another way: whether the bar is one row is asked outright, and under the bar's present rules the measuring that follows gives the same answer when it is not. A second round of 8, on the lines changed since: 7 caught. The one not caught takes away the first placing of its own, and cannot show: the cards' pictures wait for the page's font, so the font is there before the tray is, and the placing asked for when the font arrives comes in the same frame.
- The whole Chromium suite, run by hand on this tree: 936 of 937 passed. The one that failed was one of the new
  tests, on the first frame: it read the page between two frames, where nothing of it is drawn yet. It now reads each
  frame as the frame is drawn. Repeated 40 times under load it passed 40 times, and the twelve Create-page files were
  run again after it.

**Open**
- A person's checks: a tablet in the hand, both ways up; a phone; a classroom's screen; Safari; a screen reader on the
  bar's new heading and on the strip.
- Whether the note's length should move between the bar and the strip as a window is resized, or keep one place.

## The three lanes are where a video starts: as built (23 December 2026; PR #130, on `main` since 23 December)

The owner, 23 December: the three lanes are to be "the reason and start option". This is the start option. The reason,
what the start menu says the three sections make together, is a picture for the owner to say yes or no to; nothing of
it is built.

**What was wrong.** The lanes answered the audit's V2 (nothing showed two sections together), but a person had to know
they were there. A tune opened as its sheet and a board of bells on the conveyor. The lanes were two presses further
on, under Style and then Presentation style, and nothing on the video's screen named them. For a board of bells they
were the seventh and eighth of eight styles: in the third row, partly out of sight at 1280 x 720.

**What is built**
- A video made in Notation's Create opens in Lanes. A board of bells made in Pitch's Create opens in Lanes where the
  lanes can show it: in B flat, C, D and F, the keys the stave writes.
- Every other board opens on the conveyor, as it did: hand signs, written note cards, stave cards, rhythm cards, and
  bells in B, D flat, E flat or E.
- Where the lanes are offered they are the first two styles, in the page's own order. Where they are greyed or not
  shown they are where the page has them.
- A key that takes the lanes away says so in the Audio panel, in a line under the Key, with the reason the Style
  panel gives. A key the stave writes brings them back, and that is said there too. The line says what the last
  change did, until the next change or until the panel is shut.
- Only what the app took away is put back. A conveyor the person chose, any other style, and a video opened from a
  file are left as they are.
- What is put back is what was taken: a video taken out of Lanes grid goes back into Lanes grid.
- A conveyor with a round or a canon set up on it is the person's, though the key put the video there: the lanes draw
  neither, so it stays, and it is owed the lanes no longer. They are offered, first of its styles.
- A video is made again only for its own screen. A change to the audio followed at once by Back makes nothing; the
  change is kept, and the next video made from the board has it.

These last three, and two faults in when the Audio panel's line is shown, came from a review made before the work was
merged (23 December 2026). The repository's automated reviewer had reached its usage limit, so the change was read
through independently.

**How it is built**
- `src/teach/board-lanes.ts` is new and pure. `boardLanes` is the one answer to "can the lanes show this board of
  bells, and if not, why". The page's `bellsLanes` asked it of itself before; now the page and the compiler ask the
  same function, so what a video starts in and what the Style panel offers cannot disagree. `lanesStart` is the style
  a video starts in, `boardInLanes` the answer for any set of cards, `styleAgain` the rule for a video made again,
  and `lanesBook` what a video is owed once it is made and what its making did.
- `compileStave` starts a tune in `lanesStart()`. `compileBoard` starts a board in it where `boardInLanes` says yes,
  returns what it found (`lanes`), and takes `lanesOwed` with the settings of a video made again.
- `src/workspace/make-board.ts` keeps one fact about the video on show, the lanes style it is owed if any, and what
  the last change did to them, for the Audio panel's line. The rule is `lanesBook`'s, and it comes to this: a video
  is owed the lanes only while they cannot show its board. A board first made that they cannot show is owed Lanes. A
  video in lanes that a key takes out of them is owed the style it was in. Once they can show the board again it is
  in them, or it is on the conveyor as the person's own, and either way nothing more is owed. A video made again in
  any other style is owed nothing, and nor is one opened from a file.
- `index.tsx`, in the block that offers a board its styles: the two lanes buttons are moved first where they are
  offered and back where they are not, and only when they are out of place, since a button moved in the page loses
  the focus.
- The saved format is not changed.

**Choices here that are the owner's**
1. Lanes, not Lanes grid, is the start.
2. A style picked is not remembered for the next new video, so a teacher who wants the conveyor for a class picks it
   for each one. The key is remembered on the device; the style could be, in the same way. Not built: it was not asked
   for, and a new video would then not always start in the lanes.
3. Bells in B, D flat, E flat or E start on the conveyor. The other answer is for the stave to write those keys.
4. Videos saved before this open as they were saved.
5. The words in the Audio panel and under a tune's styles.
6. Whether three lanes at once is the right first view for the pupils the app is for. It is the fullest style: a
   stave and up to sixteen cards in a frame. The sheet and the conveyor are one pick away.

**Not as tidy as it could be**
- Whether a video is owed the lanes is known to the board's page for one sitting, not kept with the project. That is
  why a video saved on the conveyor in E flat and opened later is not moved: by the rule a file is as it was saved,
  and the page cannot tell a conveyor the key forced from one that was chosen.
- The page sees a video's style only when the video is made again. A person who, in a key the stave does not write,
  picks another style and then the conveyor again before the next change to the audio is read as owed the lanes.
- The Audio panel's line repeats the Style panel's note: the reason is in two places, from one function. The two
  panels take the same place, so only one of them is ever open. Pressed straight after such a change, "Why not on the
  stave?" writes the stave's half of the same reason under it.
- **KD113, found here and mended since.** At 1280 x 720 the foot of the Audio panel was out of sight, and "The audio
  is ready." was the last line in it. The lanes' line was first put there and could not be seen, which is how the
  defect was found; it stands under the Key instead, and a test fails if it is moved back. The line that says how the
  making went now stands beside the panel's name, in a row that stays in sight while the panel scrolls.
- **KD114, found by the review and not mended.** A video made again is built from the board and the style as they
  were when its making began, and takes the project's place when it is made, about a second later. So what is done
  in between is undone: Back is answered by the video opening again, a card placed on the board meanwhile is gone,
  and a style picked meanwhile is put back. It is in what is live, and older than the lanes' start. A change that has
  not yet begun to be made is safe now (above). The rest is where the video lands, in the page's loader, or the
  video's screen held still while it is made again, as it is for a video first made.
- A picture of the person's own on a board of bells is not in the board's music, so it is in no lane, and it is not
  on the conveyor either. It shows in Follow the sheet. Nothing says so when the video is made.

**What was tested**
- Unit tests: 2,126 passed in 81 files, on the tree with the review's changes and with the pictures' work merged in.
  `test/unit/board-lanes.test.ts` is new; the three compilers' tests say what each makes and what `compileBoard`
  answers.
- Browser, before the review: the whole Chromium suite, 1,084 passed, none failed, in 33.7 minutes. After the review's
  changes: the 17 test files that drive the Audio panel, the makers, the lanes and the styles, 302 tests, all passed
  here; the whole suite on that tree is the pull request's own check, not a run made here.
- Sixteen browser tests are new (15 in `test/e2e/notation-lanes-start.spec.ts`, and one in `notation-lanes.spec.ts`).
  Three of them are expected to fail and do: KD113's, and KD114's two. Seven that assumed the old start were changed
  to say the new one (`CHANGELOG.md` has the table).
- Faults put in one at a time: 56 before the review (15 in the rule and the compilers, all caught; 30 in the page, 25
  caught; 10 more after what those showed, all caught; and one that moves the lanes' line to the panel's foot,
  caught), and 22 of what the review changed, 20 caught. What each one not caught showed, and what was done about it,
  is in `test/README.md`.
- Lint: clean, with 1,113 tests tagged and 121 known defects listed.
- The check of whose part each change is in: 24 changes against `main`, all in this side's.


**Open**
- A person's checks: three lanes as a first view, with pupils; a screen reader on the Audio panel's new line; a phone
  or a tablet in the hand; Safari.
- KD113: the Audio panel's own status line, out of sight at 1280 x 720.
- KD114: what is done while a video is being made again is undone when it opens.
- The section pages do not yet say what the three sections make together. The start menu does: the band, below.
- A board of rhythm cards cannot be shown in the lanes. It has no pitches; that is stage E's (a tune taken into
  another section).

## The start menu's band: as built (23 December 2026; PR #131, on `main` since 24 December)

The owner, 23 December: the three lanes are to be "the reason and start option". The start option is the section
above. This is the reason: what the start menu says the three sections make together. It was drawn first, in five
pictures at three window sizes, and the owner's answer was "yes, build the band".

**What was wrong.** The start menu had four equal choices. Nothing on it said that Rhythm, Notation and Pitch are
three views of one tune, or that the app can show all three at once. A person met the lanes only by making a video.

**What it does**
- A band stands over the four choices: one link, as wide as they are, with a picture of a tune in the three lanes,
  the heading "See a tune three ways at once", the sentence "Write a tune once. Its rhythm, its notation and its pitch
  play together in one video." and a drawn button, "Make a three-lane video".
- It goes to Notation's Create, where a tune is written once and its video opens in the lanes with nothing pressed.
- The four choices are as they were. The band gives up its own height before they lose theirs: its sentence, then its
  button, then some of its picture.
- It is one link for a screen reader, named by its heading and its button's words and described by its sentence.

**How it is built**
- `index.html`, `src/hub/hub.css` and the reference page `docs/design/start-menu/index.html`, which stays the
  specification: the tests lay the two side by side at five window sizes.
- The picture, `src/hub/lanes-frame.png`, is a byte copy of the frame the tests keep of the brief's tune in the lanes
  at its second beat. A test holds them equal, so the menu cannot show lanes the app no longer draws. Its record is in
  `src/art/PROVENANCE.json`.
- No script is added: the band is markup and style.
- A test goes from the band to a made video and finds it in the lanes. The band's words depend on the section above,
  and that test is where the two are tied.

**Choices here that are the owner's**
1. The words.
2. Where it goes: Notation's Create, and not Pitch's, which also opens a board of bells in the lanes.
3. What is given up first where a window is short.
4. The link's name has the button's words in it as well as the heading's, which the approved picture did not.

**Not as tidy as it could be**
- A tablet held upright in a browser shows about 950 px of height, and at 768 px wide the page fits down to 945. It
  is at the edge, and a real tablet has not been tried.
- The picture is small on a phone (118 px wide). Whether it can be read there is a person's to say.
- The mock-up picture of the start menu was made before the band and does not show it.

**Open**
- A person's checks: a phone and a tablet in the hand, Safari, a screen reader.
- The section pages still do not say what the three make together.

## One piece, several parts: the arrangement, as built so far (27 and 28 December 2026; PR #135, on `main` since 28 December)

The owner, 27 December, on a sketch of the lanes with a different part in each: develop it, "but distinguish between
two fundamentally different uses of the lanes".

1. **One phrase, three representations.** One tune as its rhythm cards, its stave and its bells, lit on the same
   beat. This is stage A and what followed it, and it "must remain unchanged".
2. **One piece, multiple parts.** "Independent musical parts performed simultaneously, with each lane representing a
   different part." A piece of that kind is an arrangement.

"The architecture should distinguish a musical part from its visual representation. A part should have its own
identity, musical events, sound and presentation settings. Do not permanently assign Rhythm, Notation and Pitch to
three fixed instrumental roles." And the order: "First establish an independently testable three-part arrangement
using existing functionality. Then implement the arrangement interface, playback/mixing, persistence and export
incrementally."

**This is the first of those: the arrangement itself, with nothing on any page yet.** Three boards made as Rhythm's,
Notation's and Pitch's Create make them go in as three parts of one piece, and what comes out is each part's lane,
the piece's sound and a text of the piece that comes back as it went. All of it is the app's own, used as it stands:
the boards' compilers, the cards, the stave's reading of a tune, the instruments, the levels, the mixer and the
lanes' drawing. No page uses it, nothing is saved, and the first use of the lanes is untouched.

**What an arrangement is** (`src/music/arrangement.ts`)
- Parts on one timeline. The timeline is counted in beats from the piece's first beat, at one tempo, in one time
  where the piece has bars.
- A part is not a lane and not a section. It has a name that lasts (never its place among the parts), its own music,
  where it was brought from, where it comes in, how it is heard and how it is shown. Any of those changes without the
  others. Two parts may both be rhythms; a tune may be shown as bells, on the stave or as the syllables of its rhythm.
- A part's music is a copy of a board's music, whole and unchanged, with what its numbers mean said beside it:
  whether it is written in bars (only then are its beats in a bar its own time), and for a tune what its tonic is: the
  key it is written in, the pitch do sounds on, or nothing at all (written note cards have no do). A rhythm has no
  tonic and is given none: one that says it has is refused.
- Sixteen parts at most. The first screens will offer three; nothing in the model is written for three.

**What holds the parts together**
- One tempo, the piece's. A part keeps the tempo its board was made at, unused.
- One time, where it is stated. A part written in bars keeps them: the piece is in its time, the part is whole bars
  long (as the stave saves a tune) and it comes in on a bar line, so every tie it has is the tie it had, the first
  time through and every other. A board of cards has no bars and comes in on any beat. A piece none of whose parts is
  written in bars has no time unless one is chosen for it.
- No note is moved. Tunes in different keys are said to be, each by name, and each sounds where its own music puts
  it. The same key an octave apart is the same key. Written pitches have no do and are not counted.
- A part comes in on the beat its entry names and finishes where its music does. Where that is before the piece ends
  it does what was chosen for it: play once, repeat as an ostinato, or stay silent. Brought in, a part plays once.
- The piece is as long as its longest part that does not repeat, and where it has bars it goes on to the end of the
  bar that part ends in: a piece in bars is whole bars long, and says so where that is longer than its last part. An
  ostinato goes on as long as the others do, so it never makes the piece longer; a piece of ostinatos alone has no end
  and is refused. An ostinato stops where the piece does: its last note stops with it, and a teacher is told where
  that is part of the way through its pattern.
- Where a part lies in the piece is the arrangement's, and no part of the music that was brought in (`placementOf`):
  the beat it comes in on, the beat it has finished by, and each beat it starts again on. Before the first it is
  waiting; after the second it has finished. Neither is a rest.
- Every time in seconds is worked out from the whole beats before it and the event's own fraction of a beat, never by
  adding earlier times, as a rhythm's are. Two parts of different lengths are on the same instant after two hundred
  beats.

**What a part's lane shows, and what is heard** (`src/teach/arrangement.ts`)
- As cards: a card for each event on its own beat of the piece. The card is the one its own section uses for it. A
  rest written in its music is a Shh on each of its beats; so is each beat after the music of a part set to rest to
  the end. Before a part comes in, and after one that plays once has finished, its lane holds nothing.
- On the stave: a tune written on the stave as it was written; a board of cards as the stave already reads a board,
  with no bars made up in a piece with none, and in the piece's bars where it has them.
- Each lane lights its own events. The test goes beat by beat through the lanes' own rule for which card is ringed.
- A part is heard on its own instrument or sound, at its own level. It sounds exactly as its own board does: the
  tests compare the two sample for sample, and compare again with the tune a tone lower to show the check can fail.
- A board's levels keep one tune over the beat under 1. Several parts can pass it, so where they would the piece is
  brought down by one number and the parts keep their balance; where they would not, nothing is changed. That number
  is the piece's: it is worked out from the whole piece with its beat and every part at its full level, so it is the
  same whatever is muted, marked solo, turned down or heard alone, and muting one part does not make another louder.
  The resources made for each group from one piece are at one level, and one length.
- A second number is kept for one mix alone, where what is heard would still pass the ceiling: sounds that quieten
  each other in the whole piece, heard without one another. It is 1 for every piece tried but one kind: two hand
  drums and two xylophones are 2% louder with the beat's clicks left out than with them in.
- Mute, solo and a level for each part. One part alone, or every part but one, can be asked for by name over what
  the parts say: the second is the rest of the band, for the group that plays that part.

**Readings of the owner's words that are mine, to be confirmed**
1. "Playing once" and "remaining silent" sound the same. I have taken the difference to be what the lane shows: a
   part that plays once has finished and shows nothing more; a part that stays silent shows a rest on each beat to the
   end, counting with the others.
2. Where a piece has no time, no beat of the steady beat is accented. A board by itself still accents every fourth.
3. A muted part marked solo is not heard, and its mark silences nothing.

A fourth reading was wrong, and the owner said so on 28 December: I had a part's lane show a rest on each beat before
it comes in, "so that its group can count their way in". Waiting to come in and resting are two states, and neither
may change the phrase that was brought in. The lane now holds nothing there; how the wait is drawn (a count, and a
mark where the part comes in) is the drawing's, in the stage after this.

**How it is built**
- `src/music/arrangement.ts`: the model, its check (`validateArrangement`, in the manner of a rhythm's and a tune's),
  the timeline (`lengthOf`, `placementOf`, `placedEvents`, `stateAt`), the beat and the parts in seconds
  (`scheduleOf`, `timedEvents`), what is heard (`levelsOf`) and what a teacher is told (`findingsOf`). Pure.
- `src/teach/arrangement.ts`: a board's music as a part (`partOf`, with a digest of the board's music as it was, and
  checked as a piece of that one part before it is handed back), a part's lane (`laneOf`), the sound and the mix
  (`soundOf`; `mixerOf`, which works out once what every mix of a piece shares; `mixOf`), what is in the way
  (`partProblems`), and the piece as the three lanes are drawn today (`asThreeLanes`). Pure.
- `src/audio/synth.ts`: `addHits` adds each sound where it is struck from one working-out of it. `mixHits`, which
  every board's track is made with, is untouched, and the two give the same samples for the same sounds.
- `src/teach/lanes.ts`: the syllables a held note is said with (`saidCards`) are exported. Nothing in it is changed.

**What it is not yet**
- A page gathers parts and shows them (the next section). Nothing plays a piece yet or makes its video.
- Nothing is saved. A piece comes back from text as it went, which is the model's half of that.
- The three lanes' own drawing is as it was: cards, the stave, cards, named Rhythm, Notation and Pitch. A piece's
  lanes are drawn by a second function beside it, for any parts in any order, each under its part's own name (the
  next section).

**Not as tidy as it could be**
- An event's name inside a part is still its place in its board (`card-3`, `note-7`). A part's name lasts; an
  event's does not yet. That is stage D's.
- A board has no name that lasts either, so where a part came from is what the board was, what it was called and a
  digest of its music, not a link to it.
- A copy of a board's music carries the board's own tempo, count-in and beats in a bar, which a piece does not use.
- Written note cards are still filed under C in their music. The part says they have no do; the music still says 60,
  and the model now refuses any other number there, since anything else would be read as a key.
- A saved piece has no place yet for what is made from it for each group (which part alone, which without). That
  belongs in the saved form, and goes in before anything is saved: version 1 has not been released.
- A part holds a whole copy of its board's music. That is what makes a piece open on another machine with no boards;
  it also means a board mended later is not mended in the piece, which wants a way to bring the mend in on purpose.
- The functions take an arrangement and one of its parts. Given a part that is not that arrangement's, they answer
  for a piece it is not in. One of the tests here made that mistake.
- A piece needs a part that does not repeat. Two ostinatos for a chosen number of bars cannot be said yet.

**What an independent reading found (28 December), before anything was built on this**

A reader was given the commit and nothing else. It wrote fourteen tests of what it doubted and forty faults of its
own. All fourteen failed as it said they would, and thirty-four of its forty faults passed the tests of the day
before. What it found, each run here first:

- A piece in bars could stop part of the way through a bar, and an ostinato of a tune that was not whole bars long
  started again mid-bar with ties that were no longer its own. Now: whole bars, for the piece and for a part written
  in bars.
- The one number a mix was brought down by was worked out from what was heard, so muting a part made the others
  louder and each group's resource was at a level of its own. Now: one number for the piece.
- A mix of the longest piece took two and a half minutes (fifteen parts, five minutes, twelve thousand sounds),
  because every sound was worked out again at every strike. Now each is worked out once: about a second and a half
  to make ready, and a tenth of a second for each mix after.
- A name in "hear one part" that was no part's was silence, and in "hear all but one" the whole piece, with no word.
  Now refused.
- Limits a file could pass: a name of any length, a date that was no date, minus nought, written pitches filed under
  a key. Now each refused, in words.
- A count-in that is not whole bars: nothing was said. It is still played as it is set, and what will be counted is
  now told ("3, 1, 2, 3").
- The three lanes' drawing was handed held cards for its top lane and drew them as tied. Now it refuses them.

Four of its fourteen tests still fail, by decision: on a stave with bars the bar a part ends in is filled with a
rest, as written music is (its test asked for none; the claim was corrected and is pinned by a test); one draws a
piece the check now refuses; the count-in's accents are unchanged, since a teacher is told instead; and two boards of
one title brought in by `partOf` alone are still named alike (the file's name is kept beside the title, and the page
that brings them in names them apart).

**What was tested**
- 114 unit tests in two files: the model with its parts written out (47), and the three boards through the real
  compilers (67).
- Faults put in one at a time, each against these two files:
  - Before the reading, 56: 49 failed a test at once; seven showed a check that was missing, each added and caught.
  - The reader's forty: thirty-six still fit the mended code, and all thirty-six fail a test. The rewrite left the
    other four nothing to be put into; three were made again for the new code and are caught, and one (a control of
    its own) was not.
  - Thirty-four new ones in the mended code: thirty-two failed a test at once. Two did not. One showed that no test
    had two lengths of one pitch on a sound that is held. The other showed that nothing reached the second number of
    a mix, and looking for a piece that does found a flaw: the whole piece's own mix was "held" by
    0.9999999999999999, from two rounded numbers multiplied. That is mended (a mix within a billionth of the ceiling
    is at it), a real piece that needs the second number was found and is a test, and both faults are now caught.
- The piece was also drawn by the lanes' own drawing in a scratch page, to be looked at. That picture is not in the
  repository.

**Open**
- The owner's three readings above.
- The next steps: the arrangement on a page is begun (the next section); then playing and mixing it; saving it,
  opening it again identical in a fresh session, with the boards unchanged and every older project opening as it
  does; its videos, for the whole band and for each group.

## Ensemble, stage 1: the page, its timeline and one inspector (28 December 2026; PR #136, on `main` since 28 December)

**Where this comes from.** The first page for a piece of several parts put a card of settings for every part down
the right of the window. The owner, 28 December, on a picture of it: "this is overly complicated". A brief followed
the same day, in ten items and four stages: "layout and timeline first, part editing and rehearsal second, direct
transfer and persistence third, verified export fourth", each stage to be tested alone, the arrangement's engine and
the lanes' drawing to be reused before anything new is written, and the video of one phrase in three representations
kept as it is. This is the first stage.

**The rule the page is built to** (the owner, the same day, in my words). The Ensemble is not a multitrack editor
and is not to grow into one. Its worth is that a primary teacher can build a piece for several groups, and give each
group a part it can manage, without knowing anything of how recordings are produced. So:

- **The page speaks as a teacher does.** Beats and bars, a part's name, the beat it comes in on, "Play once",
  "Repeat", "Play once, then show rests". No track, no clip, no region, no channel.
- **Nothing on it is a studio's.** No mixer, no fader, no meter, no waveform, no snap setting, no letters on a lane
  for mute and solo. Where the same ends are wanted (hearing one group alone, or the others while a group plays),
  they arrive as plain choices in words.
- **One thing at a time.** The settings on the page are those of the part chosen and no other. Adding a fifth part
  is one press, however many parts there are.
- **What grows is underneath.** A piece is an arrangement (`src/music/arrangement.ts`), and every change to it is a
  step that gives a new arrangement or says why not (`src/teach/arrangement-edit.ts`). New things the music can say
  go there, each tested with no page, and reach the page only as a choice a teacher would make.

A stage that would break this rule to meet an item of the brief is to be told to the owner, not built.

**The page** (`ensemble/index.html`, `src/ensemble/page.ts`). Three places:

1. **A toolbar.** The way back, the piece's name, Undo and Redo, "Add a board"; under it the beat shown ("To the
   start", "Back a beat", "Next beat"), the tempo, the beats in a bar, and how much of the piece is in view
   ("Smaller", "Fit", "Larger": words, as everything here is). Nothing plays yet, so no button says "Start". On a
   wide window this second line stays at the top of the window while the lanes are scrolled under it.
2. **The timeline, across the page.** Every part a lane, every beat a column down them all, under one ruler. Each
   lane has a head at its left: its name, and a picture of how the part is shown, which is one of the cards it is
   shown with, or Notation's picture for the stave (so a drum in syllables and fruit characters, both Rhythm's, are
   told apart). A press on the head, or on the lane, chooses the part.
3. **One inspector, for the part chosen.** Its name, the beat it comes in on, what it does when its music ends, how
   it is shown, and one small menu (Move up, Move down, Make a copy, Remove). It is not on the page until a part is
   chosen, and Close or Escape puts it away. On a window 700 pixels wide or less the lanes come first, over the
   controls, in the page as on the screen, and the inspector is a sheet over the foot of the window, with the menu
   laid inside it; the lane chosen is brought clear of it.

**What is on the page stays on it.** The page is shown again after every change, and nothing that is still wanted is
made again: a head, a box or a list is the same element as before, with what has changed of it changed
(`morphKids`). So the focus stays where it is, a press that began before a change lands on what it was aimed at, and
Tab goes on from where it was. For that to be safe no control remembers the piece: each knows only which part it is
for, by the part's id, and asks for the piece as it is when it is used. This is the rule the page's own logic is
held to, and it came from getting it wrong (below).

**The keyboard.** Tab out of a changed box takes the change and goes on. Undo and Redo by the keyboard are the
piece's, except while something is being typed, when they are the box's. Escape takes back what is being typed;
then it puts a menu away; then the settings, moving the focus only if it was inside what went. A button with nothing
to do is said to be off and can still be reached, and says why when it is pressed. Settings opened from a lane's
head with the keyboard take the focus (they are at the foot of the page, every other head away by Tab), and Escape
gives it back to the head; a press of the mouse or a finger leaves it on the head, so that a phone's keyboard does
not come up over the lanes.

With no piece, the page says what a board becomes here (one group's part, in a lane of its own; up to eight, of any
kind and as many of one kind as wanted), takes saved boards (one or several files at once), offers an example piece
of four parts to look at, and, last, links to where boards are made. The links are last and are said for what they
are because, first and unexplained, they were read as the lanes themselves (the owner, 28 December 2026).

**The timeline is the piece as its video will draw it** (`src/lanes/draw.ts`, `drawParts`; `src/lanes/layout.ts`,
`partsGeometry`). One function draws a page of a video and the timeline; they differ in how the lanes are fitted in
(`PartsFit`): a video's page has a column of labels and a page of beats; the timeline has the whole piece on one
line, lanes of a height of their own, a ruler, and the names beside it in the page.

- **One set of columns.** Cards over a stave over cards, in a tune's time and key, are placed exactly where a tune's
  three lanes place them: the test compares the two, for every key and time. A stave's first box comes after its
  clef, key and time, and every lane's columns start there. Staves in different keys share their columns, after the
  widest key signature among them. With no stave, no room is kept for a clef.
- **The ruler** numbers every beat and names every bar. A line runs down every lane at each bar line, a fainter one
  between beats, and a double line where the piece ends.
- **One playhead:** the beat shown, down every lane, its number picked out on the ruler. A stave's white paper
  lies over it: the stave lights its own box while its part plays or rests, and where the part is waiting or has
  finished the playhead is drawn again over the paper. The part chosen is a ring round its lane. The two are
  different things and are drawn differently.
- **A note takes the beats it lasts.** A held card has its bar along its beats; a tune's note tied over a bar line
  is one note on the stave and one sound.
- **Fit, zoom and scroll.** Fitted, the whole piece is as wide as the window and not a pixel wider (a column is
  never narrower than 36 pixels, so a long piece scrolls). The drawing is the window's width however long the piece
  is: what it shows is moved under it as the lanes are scrolled. "To the start" scrolls back to the start.
- **Each state is drawn as what it is.** Waiting to come in: a muted ground with fine lines across it, every beat of the
  wait counted, and a mark on the beat the part comes in on. The count goes up, as a bar is counted, and never down: the
  owner, 28 December, on a picture of a lane counted "4 3 2 1". Each beat has its number in its bar, from one on the
  bar's first beat to the number of beats in the bar: a bar's wait reads "1 2 3 4", two bars read it twice, and a part
  that comes in on the second beat of the second bar reads "1 2 3 4, 1". The count starts where the bar does: it is not
  a window of the last few beats, which began part-way through a bar. A piece with no bars is given none: each beat of a
  wait has its number in the piece (`countOn`). Sounding: its card ringed, or its box lit on the stave. Held: the bar
  along the card's beats. A rest written in its music: a rest's card, or a rest on the stave. Finished: a dimmed, empty
  ground, darker than any lane that is playing. A stave is drawn in whole bars, so its paper goes on to the end of the
  bar its part finished in: that stretch is dimmed as the ground is and is empty, with no rest written, since the part's
  music has none there. Repeating: a thick line and a thin one where each further time through begins, with which time
  it is ("2nd", "3rd").
- **A rest is written only among a part's own beats** (`restsOf`, given the beats that are the part's). The stave
  fills an empty box of a bar with a rest, and groups rests as printed music does. Before a part comes in and after
  it has finished there is nothing to fill, and no rest is grouped across either end: a rest that begins a part
  coming in part-way through a bar is that rest, a beat long, and not half of a longer one that began in the wait.
- **None of that is in the music.** Where a part lies (`placementOf`) is the arrangement's. A part's music is its
  board's, whole, wherever it lies: the tests compare it after every step.

**The steps** (`src/teach/arrangement-edit.ts`, pure). Each takes an arrangement and gives a new one, whole and
valid, or the reason in a teacher's words; nothing is changed in place, so the page keeps each arrangement it has
shown and Undo is the one before.

- The first board starts the piece: its tempo, count-in and beat, and its time where it is written in bars.
- A tune written in bars keeps them. It gives its time to a piece that had none written (and the page says so);
  a tune in another time than one already there is refused in both tunes' names. While a part is written in bars
  the piece's time is that part's and is said, not offered; with none, it is the teacher's to choose (2, 3, 4, or
  no bars).
- A new part comes in on the first beat and plays once. Nothing repeats until a teacher says so.
- A part is named from its file where that is a name of its own, and otherwise by what it is ("Syllables", "Bells",
  "Tune"). The files are the ones the app writes: Save's `<title>_project.json` and Save all's `<title>.seesong`,
  with an underscore wherever the title had a space or a mark, and a browser's " (2)". Where a file is named after
  its board's title, the part has the title as it was typed ("Class 4's samba!", from `Class_4_s_samba_project.json`).
  No kind's usual title ("My Syllable board") is a name of a board's own, and nor is "see-song", which is what Save
  calls the file of a board that has no title yet, its video not being made. A name taken is given a number; a number
  that is the teacher's own is left alone (a second "Group 1" is "Group 1 2", never "Group 2").
- Moving a lane changes the order shown and nothing heard. A copy is the same music under a name and an id of its
  own, so two rhythms, two tunes or three parts of bells are a piece like any other.
- What a part may be shown as is what its own music has the cards or the notes for: a rhythm as syllables or
  fruit; a tune on the stave, as bells, hand signs or note cards, or as the syllables of its rhythm. A way it
  cannot be shown is not offered, and is refused with why if asked for.
- A refusal is in the piece's own beats where it can be, and names the part that is in the way: a step that would
  leave a repeating part coming in after the piece had ended (taking another part out; bringing another in earlier;
  changing the bars) says which part that is, which beat it comes in on and where the piece would end.
- A step that would change nothing gives back the piece it was given: the page keeps nothing for Undo and says
  nothing was done.

**What was reused, and what is new.** Reused as it stands: the model and its check; `laneOf`, the cards, the
stave's reading of a tune; the lanes' card, tie, hold and stave drawing (`drawCards`, `drawStave`, shared with the
three lanes); the project's own readers for a saved board (`src/project`, called and not edited); the page tokens.
New: `drawParts` and `partsGeometry` beside the three lanes' own; `lanesOfPiece` and `partAt`; the steps; the page.
`drawLanes` and `lanesGeometry` are unchanged, and their 379 tests pass untouched but for one import.

**The example piece** (`src/teach/arrangement-demo.ts`) is the brief's fixture and the tests' piece: eight beats in
two bars of four. A drum's four beats repeat exactly once; fruit finish after beat four; bells wait until beat five;
a tune's F sharp, struck on beat four, sounds on over the bar line. On beat five the tied note goes on with no
second attack as the bells come in. On beat six the drum plays, the tune rests, the bell sounds on and the fruit
have finished. It is made from four boards as Create makes them and brought in as any board is.

**Decisions that are mine, for the owner to confirm**
1. The page is at `/ensemble/` and nothing links to it yet. It makes no sound and saves nothing, so a teacher sent
   there from the menu would build a piece and lose it. It joins the menu with the stage that saves.
2. The page takes eight parts; the model takes sixteen. Past eight, a lane is too low to read across a room.
3. A lane's head has its picture and its name, and nothing else. Moving, copying and removing are one menu in the
   inspector, with Alt and an arrow on the head for moving by keyboard. The picture is a card of the cards the part
   is shown with (the first of its kind's), or Notation's for the stave.
4. A piece needs a part that does not repeat, to say where it ends. Until a piece can be given an ending of its own
   (stage 2), the last such part cannot be set to repeat, and taking it out makes the first of the others play once,
   which the page says.
5. Fruit, where a board of fruit characters has no name of its own, is the part's name; a tune is "Tune".
6. Before the first beat the page shows "Before beat 1": no part is lit, and each says which beat it starts on.
7. A part that has finished part-way through a bar of a stave leaves the rest of the bar empty and dimmed. I had
   first filled it with rests, as printed music does; the owner's table says "Part finished: dimmed empty space" and
   that finishing "must not modify the source phrase", and a rest that is not in a part's music modifies it. This
   also makes "Play once" and "Play once, then show rests" look different at every beat.
8. While a piece is on the page, the browser asks before the page is left by a reload, a closed tab or its own Back
   (the page's own way out asks in its own words). It is all that can be done until the page saves.
9. A file dropped anywhere on the page is a board to add, as if it had been chosen.
10. Settings opened from a head with the keyboard take the focus; opened with a press they do not (above).

**What it is not yet, and which stage each belongs to**
- Stage 2: hearing the piece and each group (hear everyone, this group alone, the others while it plays; a level in
  a few steps; a count-in); dragging an entry along the lanes; an entry by bar and beat; a number of repeats, or
  until the end; an ending of the piece's own, so that every part may repeat; a tune moved to another key only as a
  preview a teacher accepts, never by itself; whether a waiting lane is counted at all, as a choice.
- Stage 3: "Use in Ensemble" on the Create pages; a part brought up to date from its board when a teacher asks, and
  never otherwise; the piece saved in the project file as a versioned section, opened again identical, with every
  older file opening as it does.
- Stage 4: the videos (the whole band; each group; a group's sound left out) and printed parts, from the same
  frames and the same mix the page uses.
- Not planned: anything the rule above rules out.

**Not as tidy as it could be**
- The page is one module of 1,000 lines that holds its own state. It is small enough to read; the steps and the
  drawing, which are the parts worth trusting, are outside it and tested without it. Of the page's own 97 faults
  put in one at a time, its browser tests caught 71 at first, against 118 of 134 for the pure code: what is in the
  page is the harder half to test, which is the reason to keep it small. The independent reading bore this out: the
  drawing had five faults and the page's own logic had most of the rest.
- A piece on the page is lost when the page is reloaded or its tab closed. The browser now asks first, in its own
  words; it cannot keep the piece. Until the page saves there is nothing it could keep, so this waits for stage 3,
  which must also keep a draft.
- Eight lanes are not all in sight on a laptop (a lane is 112 pixels high whatever their number); the toolbar's
  second line stays in reach above them. On a page of a video, eight lanes leave a card 18 pixels wide: how many
  lanes a page of a video may hold is stage 4's to decide, with the owner.
- The lanes' names are in the page beside the drawing, and in the drawing on a video's page: two renderings of one
  name. They are level by construction (the head's height is the lane's), and a test measures it.
- A lane's picture is its way of being shown. Two parts shown as bells have the same picture and differ by name and
  colour; the four lane colours start again at the fifth lane.
- The timeline's pictures are loaded when a piece is shown; until they are in, a card is drawn empty.
- On a phone the inspector covers the foot of the window. The lane chosen is brought clear of it, and what it covers
  can be scrolled clear; the toolbar under the lanes is under it until then.
- On a phone, fitted, a beat is 36 pixels wide and a card too small to read; it is an overview, and "Larger" makes it
  larger. Whether a phone should open larger than fitted wants a phone in the hand to decide.
- A part set to be shown in a way its music cannot be (which no step makes, and a file from another version could)
  has an empty lane and says why in its settings. The test puts such a piece on the page through a hook of its own.

**What an independent reading found** (28 December, after the stage's own tests had passed and it had been pushed
as a draft). Twenty-five things, 24 of them shown with a failing test, of which 22 failed on the stage as pushed.
What it found sound: the lanes' geometry, for every piece it tried, and the three-lanes video, unchanged. What it
found wrong was mostly in the page, and its verdict on the tests is the thing to keep: they passed because they
drove the page as a teacher would not. Every box was left with Enter; the files' names were invented, and were not
the names Save writes; the phone's menu was never pressed; nothing was ever dropped on the page. So the page's tests
now do each of those, a board is made in Create and saved there and that file brought in, and the alignment check
looks for the playhead in the drawing of every lane where it had trusted the page's own reckoning of where a beat
is. The faults and their mends are listed in `CHANGELOG.md`; the rule that came of the worst of them is "What is on
the page stays on it", above.

**What was tested** is in `test/README.md` ("The Ensemble page"), with the faults put in one at a time.

## Ensemble, stage 2: a part placed where it lies, and the piece heard (28 December 2026; PR #139, on `main` since 28 December)

The second of the brief's four stages ("part editing and rehearsal second"). What changed on the page is listed in
`CHANGELOG.md`. This is why it is as it is.

**The rule, held to** (stage 1, above: the owner's, in my words). The page is not a multitrack editor; what grows
is underneath. So this stage adds three things to what a piece can say (a number of repeats, an ending, a tonic for
this piece) and puts each on the page as words to choose from. There is no fader, no meter, no row of small buttons
down the lanes, and no second timeline.

**What a rehearsal changes is in sight; what is set once is one press away.** A part's settings open on where it
comes in, what it does when its music ends, how many times, what is listened to and how loud. Its name, how it is
shown and what plays it are behind "Name, look, sound", which stays open once opened, from part to part. In the
toolbar, Play and the beat shown are always there; the count-in, the steady beat and the ending are behind
"Count-in, beat, ending" (Settings, since stage 3's second part). The toolbar is two lines on a computer, as it was,
while every part is heard.

**One sound, played from where it is picked up.** A piece is mixed whole, once for each thing that can be heard of
it (`mixerOf`), and Play plays that mix from a beat (`playFrom`). Nothing is struck again when the piece is paused,
picked up, or moved to another beat: a note held over that beat is in the mix already and goes on, coming in over a
hundredth of a second so that the loudspeaker is not asked to start in the middle of a wave. A change made while the
piece plays is heard from where the sound has got to, part of the way through a beat or not (`playOn`): the beat is
not begun again, the last beat no more than any other, and the old sound plays on until the new one takes over
from it. The two cross over a hundredth of a second, their levels adding up to one, so a note struck in that moment
is heard once and the two are never louder together than either alone. Where the sound has got to is kept as a time
on the audio's own clock (`Player.takeOver`): the new mix takes time to make, the old sound plays on through it, and
the new one passes over what was played meanwhile, so it is never behind by the making. A class playing along is
not thrown by a teacher turning a part down. (As first built, such a change began the beat again and struck a held
note a second time, and this section said it did neither: the second reading, in `CHANGELOG.md`. As mended then, it
still began the last beat again, doubled a note struck in the hand-over, and fell behind by the time the mix took:
the automated review, in the same place.) The count-in and the
steady beat are the app's click, which no part can be played on, so they are never taken for a part. The count-in
is counted as its bar is, up from one, by the page as by the clicks.

**What is heard is the sitting's, not the piece's.** "This part alone" and "The other parts" are not steps: Undo
does not take them back, they will not be saved, and a piece is the same piece whoever was listening to what. How
loud a part is, and Silent, are the piece's: they are steps, and will be saved and made into the video's sound.

**A tune is never moved by the page.** Where the tunes of a piece are not in one key, the page says where each is
and that nothing has been moved; it does not call the piece wrong. What it offers is one tune's tonic put where
another's is, where the tune can still be shown as it is from there. For a tune with a do, the place offered is
the one pitch the app has for that name: its own do of that name where it has one (the B flat below middle C to the
F above it, every do a board can be made with), and the pitch just above them for the four names it has none of. So a
tune put in G has its tonic on the G above middle C, where a tune written in G has its own, and it is one sound
however the lane is drawn. (As first built it was the nearest pitch of that name the lane could draw: the G below for
bells, the G above on the stave.) Where the lane cannot show the tune from there, the place is not offered, and no other
octave is put in its stead. A press moves it, says what moved and from
where, and leaves the focus on Undo. The tune's own music is not changed: the tonic is the piece's (`tonic`), and
taking it away puts the tune back exactly. A rhythm has no pitch and is given none. Written pitches have no do, none
is assumed, and nothing is offered for them.

**A piece always has an ending, and nothing is cut off by it.** A piece ends when its parts that end by themselves
have, or where a teacher says. An ending that is said is never before those parts have finished, and is whole bars
where the piece has bars. When a step would leave the piece with nothing to say where it ends (the last part that
ended by itself is set to repeat, or is taken out), the piece keeps the length it had, as an ending that is said,
and the page says so. That is what lets every part repeat, in whichever order they are set to. The same holds where
a part set to repeat would have made the piece shorter: "Repeat" asks for more of a part, never for less of it. An
ending the page kept in this way is no longer said once a part ends by itself again and the ending says no more than
the parts do, so the piece goes back to being as long as its parts.

**Decisions that are mine, for the owner to confirm**
1. **Hearing is three words in a part's settings, not mute and solo buttons on every lane's head.** The brief asks
   for the buttons on the head. A list of "All the parts", "This part alone", "The other parts" cannot say two
   things at once, which a mute and a solo on each of eight lanes can, and stage 1's rule has "no letters on a lane
   for mute and solo". The head says "Not heard" where its part is not. If the owner wants them on the head, the head has
   room for one control, not two.
2. **How loud is four words** (Loud, Medium, Quiet, Silent), not a slider. Silent is the brief's "mute its audio
   without hiding its visual instructions".
3. **A proposal is pressed and can be undone; it is not previewed and then accepted.** The brief's word is
   "preview". One press, said, with Undo under the finger, is one state of the piece to understand, not two.
4. **A part repeats until the piece ends, or two to eight times.** A number above eight is kept if a piece has it.
5. **The piece ends when its parts have finished, or after a bar up to sixteen past where it ends now** (beats,
   with no bars): a later ending is always there to choose.
6. **The count-in is none, one bar or two**, and is heard whether or not the steady beat is: it brings everyone in.
7. **A part comes in on a whole beat.** A tune written in bars comes in on a bar line. A sound on a half beat waits
   for stage F (the owner, 28 December: after this work, as its own draft).
8. **"To the start" is off before the first beat**, during the count-in as well, and says why when pressed.
9. **No loop over a range of beats** (the brief: "optional"). Not built: one more control on every sitting.
10. **The model's version is still 1** with three things added, since no piece has been saved yet. Stage 3 fixes it.
11. **A tune put in G has its tonic on the G above middle C.** No key a board can be made in is G, so one had to be
    chosen. It is where a tune written in G has its own, and bells from there go up to the G above the stave.
12. **A part set to repeat never makes the piece shorter.** The piece keeps its length and says so; a teacher who
    wants it shorter chooses the ending.
13. **The count-in says the beat of the bar**: "1 of 4" to "4 of 4" twice for two bars, and "3 of 3, 1 of 3, 2 of 3,
    3 of 3" for four beats before a piece in three. (The owner, 28 December, of a waiting lane: never down, and from
    the start to the bar's length. That the count-in is counted the same way is my reading.)
14. **A silent part listened to alone is heard**, and a line under the lists says why.
15. **On a phone a part's lists stay two to a line**, so that what a rehearsal changes is in the window without
    scrolling the sheet. A choice too long for half the sheet was cut short in the closed list once chosen ("Play once,
    then show rests" on any phone, and on a tablet too). Since 29 December a list whose chosen words are longer than its
    place has more of the line for as long as they are chosen, and every choice is read whole. A list as wide as its
    longest choice at all times would cost a line or two of the sheet at all times. This costs one, and only while
    such words are chosen.

**What it is not yet, and which stage each belongs to**
- Stage 3: "Use in Ensemble" on the Create pages; a part opened where it was made and brought up to date when a
  teacher asks, never otherwise (the brief's third answer to keys that differ: "return to the original creator");
  the piece saved as a versioned section of the project file and opened again identical; a draft kept against a
  reload.
- Stage 4: the videos and printed parts, from the same frames and the same mix.
- After them, as its own draft: a note half a beat long (stage F).

**Not as tidy as it could be**
- A part heard alone, or left out, is said beside Play. At 1,280 wide that takes a third line of the toolbar, so
  the lanes move down by a line when it is chosen and back when every part is heard again. (Since stage 3's second
  part that is so only in a window 910 to about 1,090 wide; to about 1,200 for a part with a long name.)
- On a phone a part's settings are a sheet over the foot of the window, and Play can be under it. The sheet is put
  away, or the page scrolled. Play held above the sheet is the mend, and wants a phone in the hand to judge.
- What plays is mixed again at each Play after a change, on the page's own thread. For eight parts and a piece of
  two minutes that is a pause before the count-in; it was not measured on a slow tablet. A change made while the
  piece plays is heard that much later, and no longer puts the music behind.
- The page is one module, now of some 1,500 lines. The rules it applies are outside it and tested without it; what
  is left in it is the half that only a browser can test.
- A tune moved to another tonic is shown from there; that it sounds from there is tested in the mix, not by ear.
- A sound that takes over from the one playing is tested on a clock of the test's own, by what the page was given
  to play, and in Chromium by what was asked of the browser's audio on its own clock, with that audio made slow by
  the test. That nothing is heard twice or left out is not tested by ear, on any device, nor measured in Firefox or
  WebKit.
- Pause and then Play goes on from the top of the beat on show.
- Bars chosen and taken away again can leave an ending a beat or more later than it was said.
- On a phone, long names that begin alike read the same on the lanes' heads, and the lanes do not scroll while the
  handle is slid.

**What was tested** is in `test/README.md` ("The Ensemble page"), with the faults put in one at a time.

## Ensemble, stage 3, first part: a piece that is kept (28 December 2026; PR #142, on `main` since 28 December through #143)

The third of the brief's four stages is "direct transfer and persistence". This part is the persistence. What changed
on the page is listed in `CHANGELOG.md`. This is why it is as it is.

**A piece's file, and why it is not a section of the project file.** Stage 1 wrote that a piece would be "saved in
the project file as a versioned section". Looked at against the code, that would lose pieces. A project with no
pages is refused by every build that reads projects (`src/project/parse.ts`), so a piece would need pages it has not
got; and a build older than the section drops what it does not know when it next saves, so a piece opened in last
term's cached page and saved again would be gone. A file of its own kind has neither fault: a build that does not
know it refuses it whole and writes nothing. It also keeps the brief's own rule, that board files stay as they are.

| | |
|---|---|
| The file | `<name>.seesong-piece.json`: `{ "file": "seesong-piece", "format": 1, "saved": <when>, "piece": <the arrangement> }` |
| The piece inside | The arrangement itself (`src/music/arrangement.ts`, version 1; since 29 December version 2 where a rhythm is on a line, and since 31 December version 3 where a beat of a tune has several notes), written as it is: nothing left out, nothing added |
| What that holds | Each part's music as it was brought in, its entry, what it does when its music ends, how it is shown, its sound, where it came from; the tempo, the time, the count-in, the steady beat, the ending |
| Reading it | `src/music/arrangement-file.ts`, with no page: checked as any arrangement is, opened whole or not at all |
| A newer file, or a newer piece inside | Refused, and said to be newer. An older piece is read as it is: version 2 only adds a way to show a part, and version 3 a beat with notes of its own, so there is nothing to migrate |
| What the file holds that is not known | Left out, and said |

**Two ways of keeping, and why both.** A file is the copy that lasts and travels. But a page that loses a morning's
work to a closed tab is not a teacher's tool, and a question at every way out (which is what stage 2 had) is a
warning, not a remedy. So the piece on show is also written to the device each time it changes, as the same text
the file would hold, and read when the page opens. It is written from the one place every change passes through
(the page being shown again), so no step added later can forget to keep it.

**What leaving asks, now.** Nothing, where nothing would be lost: no piece, or the piece is kept on the device, or
it is as it was last saved or opened. Otherwise the page asks in its own words on its own way out, and the browser
in its own on any other, as before. (A piece put away by New or Open was the hole in this: it was held by Undo alone,
so it was lost with the page and nothing asked. The second part keeps those too, below.)

**New, Open and Save are three buttons and not a menu.** The brief names Save and Open for the toolbar. New is there
because a page that brings the last piece back needs a plain way to begin another: without it, the way was Undo,
which nobody would look for. Each is a step or no step at all (Save changes nothing), so none asks "are you sure":
Undo is the answer to a wrong press.

**What a part never took from a board.** A part is a board's music. Pictures a teacher added to a board are tiles
that are no step of its music, and were left behind without a word since stage 1. The brief's rule for this stage
("reported, not substituted silently") is wider than saving, so the board's reader now counts them and the page
says so as the board is added. On a tune written on the stave there are none to count.

**Not as tidy as it could be**
- What is kept on a device is one piece, under one name. Two tabs overwrite each other's.
- On a computer several people use, the next to open the page in the same browser finds the piece, with the names
  its parts were given. New takes it off the device; nothing else does but clearing the browser. (Since the second
  part a piece put away is kept as well: it goes once eight more have been put away after it, or with the browser's
  data.)
- The page cannot know that a download arrived. It says the file was given, and treats the piece as saved.
- A file is opened by reading all of it as text: the limit is 4 MiB, which is many times the largest piece.
- The piece kept on the device is written whole at every change. For eight long parts that is some hundreds of
  thousands of characters; it was not timed on a slow tablet.
- A phone's bar wraps to a third line with the three buttons, and the lanes start that much lower. (Two lines since
  the second part.)
- The first screen's heading said "Start with a saved board", over a button that opens a piece. (It is "Start a
  piece" since the second part.)

**What it is not yet**
- A part opened where it was made and brought up to date when a teacher asks: the rest of this stage. ("Use in
  Ensemble" is the next section. The rest is the last part, below.)
- The videos and printed parts: stage 4.

**What was tested** is in `test/README.md` ("The Ensemble page").

## Ensemble, stage 3, second part: a board sent straight to a piece, and what a board is for (28 December 2026; PR #143, on `main` since 28 December)

What changed is listed in `CHANGELOG.md`. This is why it is as it is.

**The same thing as a saved board, by a shorter road.** A part has always been a copy of a board's music, read from
the board's saved file. "Use in Ensemble" makes that copy without the file: the Create page times the board as it
would for its video and hands over the music alone (`src/workspace/send-board.ts`). Nothing new is said about a
part: where it came from, what it was called, and the digest that tells this copy from the board as it is now are
what a file gives, less the file's name. The tests hold it to that: a board sent, and the same board saved once its
video is made and added by hand, are the same music under the same digest, for a rhythm, for bells in a key and for a
tune. (That is so of a board with its video made and nothing changed since. One changed after its video gave another music by
its file than by its button, and one saved before its video was refused. A reader found both on 29 December. They are mended
in the last part of this stage, below: a saved board is read by the cards on it.)

**Why it waits in the browser's storage.** The brief rules out the address ("never put phrase data, media or
private asset identifiers in a public URL"). Between two pages of one site that leaves the browser's own storage or
a message to an open window. A message needs the other page to be open and listening, and a teacher's first board
has no Ensemble page yet. So the music is written under one name, and the Ensemble page takes it as it opens, once,
and takes it off the device whether or not it could be used. What it reads is text it did not write: it is checked
as a file is (`src/teach/board-sent.ts`), and nothing in it is trusted.

**Why a tab of its own, and one tab.** The board being made is not saved anywhere, so the Create page must stay as
it is: leaving it would lose the board. The Ensemble page opens beside it, under one name, so the second board goes
to the tab the first opened and a class's piece does not end up spread over five tabs. All of it is done inside the
press: a browser opens a tab for a press, and may refuse one that comes a moment after.

**One slot, not a queue.** A second board sent before the first is taken replaces it. The first is taken as the tab
loads, which is at once; a queue would be for a case that needs a stopped tab and two presses, and would have to be
kept in order across pages.

**What a board is for: the order, the groups and the pictures.** The owner's three sentences decided it, in the
order they came. First, order and layout by what each does and where it comes in the app: practise the tune, make
it, use it with others. That is the order a class meets a tune in, a part at a time, then whole, then together; and
it is one order on every Create page. Second, no "the rhythm", "the pitch". Third, pictures before words, which is
what the app is for. So the rows of words became the page's own picture tiles: the same card, shadow and press as its
other tools, a picture and one word. The groups are kept apart by a line and not by a word.

**The whole name is still there.** A tile's one word is not its name. To a screen reader, and under the pointer,
each is a sentence: "Practise the tune", "Make my video", "Use in Ensemble". The word on the tile is in that name, so
what is seen and what is said to a voice control agree. A test holds every tile to it.

**One Practise, and why it opens the rhythm.** The owner supplied one picture for it, a drum with rising notes: rhythm and
pitch together. Two tiles under one picture could not be told apart, and the sections' pictures on them had meant a
place, not a thing done here. So the panel has one tile, and the choice is the first thing in the view, in the two
sections' own pictures. It opens on the rhythm because a tune's rhythm can be clapped before its pitches are known,
and that is the order the two buttons were in. It costs a press: the pitches are two presses away where they were one.
- The two views are still two dialogs, each with its own reading of the tune, as stage C built them. Going from one to
  the other shuts the first, so there is one view, one sound and one step for the browser's Back.
- They start at one height in the window, so that the two ways are in one place in both: a view placed in the middle
  of the window moves as its height does, and the second press of two would have landed on something else.
- The second press of two on Close did land on something else, whatever the view's place: on the stave, or on a key
  that writes on it, since that is what is under the view. A press begun within half a second of the one that closed the
  view, and within a finger's width of it, is the rest of that one and does nothing, however long it is held. A later
  press, or one anywhere else, is a press.
- **For stage F.** The rhythm view shows whole beats only, and refuses a tune with a sound part of the way through one.
  Today the stave cannot write such a tune. Once it can write half beats, that refusal would keep a teacher from the
  pitches too, which have no such limit. The view has to show half beats by then, or Practise has to open the pitches
  when the rhythm cannot be shown.

**The practice views, and what a picture cannot say.** The first look at them after the panel's tiles showed 48 words
behind a picture. Now the controls are cards like the panel's, and the tempo and the count-in are a picture and a
number each. What was a heading and a sentence is there for a reader, and not drawn: the ringed card says which view
it is. Two things stay in words. Each beat's Strike, Hold and Rest, because the owner has not chosen pictures for
them, and they are what the view teaches. "each", beside a crotchet, over the pitches: they are not played in the tune's
rhythm, and a crotchet each is what they are played as. (That its rests are left out is told under the pointer and to a
reader. Nothing drawn says it.) A third was the pitch of the tune's key, on the tile that sounds do. It has gone from
there since (29 December): the tile says Do, and the key is told to a reader.

**The beat that is heard is on show.** Cards take more height than buttons of words, and the first build of these
views put a fourth bar out of sight in a common laptop's window, with neither view following what was heard. Two
things mend it. All that stands over the bars is on one line there, so four bars of either are in sight at 1280 x 720. (On
a phone it is two lines, and three on the narrowest. Four bars of the rhythm are in sight there in a window about 710 px
tall or more, 760 at 368 px wide and under; of the pitches, whose lines are taller, on few phones.) And in a longer tune
the view goes with the beat, showing the one that comes after it too, while that line stays at the top: Stop has to be
where the hand left it. Where all of it would take more than half the view (larger text on a phone, a low window), the row
that Stop is in stays without the rest. Where even that would take as much, as it does in the narrowest and lowest
windows with text at twice its size, nothing stays, and then nothing is moved, since the bars would have less room than
what stands over them.

**The keys are in Help.** The list of keys that write on the stave was the longest thing on the panel, and is of use
to whoever has a keyboard and has not learnt them. A reader is still told them at the stave, where they are used.

**The strip's end, and the page under it.** A second button at the end of the strip under the cards would have
given the strip a second line at a tablet's width and taken 48 px from the page, which the page was laid out to
keep. From 768 px up it is one line. The words of the ways between pages give way first, then Add page's; nothing is
hidden that has no picture. It was counted at 78 window sizes, and two bands were found after that where it took two
lines:
- by a second count, at 660 window sizes on each of the three pages: 1180 to 1220 px wide and under 760 px tall, where a
  note's length stands in the strip as well;
- by the reading of the whole change: 808 to 873 px wide, which is the upright tablet itself.

The browser tests now hold it at the widths where a word comes or goes, and at the tablets' own. (The long count was
made by a script that is not kept here.) Under 601 px, on a phone, Ensemble has a line of its own and the strip is 45 px
taller than it was. That is a cost, and was taken for a button the size of a finger.

**The Ensemble page in pictures.** Its bar was the last of the app's bars in words: 39 of them, and 81 on the whole
page, with a piece open.
- **One picture for one idea, everywhere.** A control that does what another page's control does has that page's
  picture: Undo, Save, Play, the zoom, the bin. The app's own are written out in one file for the pages that have not
  got the sprite (`src/hub/app-pictures.ts`), and a unit test holds each to the drawing it is a copy of. Some pictures
  have more than one use: the cross (Close here, Clear on the cards' pages); the arrow to the left (back a beat here, off
  the page on See Song's); the arrow to the right (on a beat here, the next step there); the lanes (the example here, one
  of the styles there); the chequered flag (where a piece ends, the score of an activity); the loudspeaker (Audio, how
  loud a part is, hear it again); and the arrow going round (Start Over, do it again). See Song's Full Video, Backing
  Video and Export keep the clapperboard, though the buttons that lead to them have the owner's camera: they are in the
  other half of the app's work, and theirs to say.
- **The groups are what the controls do,** in the order every page's bar has them. What is set once for a piece is one
  tile, Settings, and opens straight under it, at every width. It had been under the piece's name on a wide window and
  before the zoom on a narrow one: two places for one thing.
- **A picture that is raised is a button.** The tempo's and the beats' pictures name the box beside them. Raised, they
  were pressed to no end; they are flat, and joined to their box.
- **A list's shown name is a word or two of its whole one,** beside its picture; the whole is under the pointer and read
  out. The first build cut "When its music ends" and "The piece ends" to the same word, Ends, and both could be open at
  once. A part's is now Repeat, which is what it is there to decide, and one picture and one word stand over it and the
  number of times: two lists, one idea.
- **What is told is short, and stays.** Each note says what is so and stops. What it no longer says is what the page
  shows (how long the piece is) or what was a promise (that nothing has been moved: nothing ever is unless it is
  pressed). It names a control by the word that is seen on it. And it stands until the piece is changed, or a part or
  settings are opened, since a teacher may press Play before reading it.

**A piece put away is kept.** New and Open each put another piece in the place of the one on show, and said "Undo brings
it back". It did, until the page was left. Three ways to mend it were weighed. A question before New and Open is the
"are you sure" the first part set out to do without. A list of kept pieces is a fifth thing to learn on a page that has
to stay simple. So what is said was made true: the pieces put away are written beside the one on show, the last eight,
and the first Undo after the page is opened again brings back the last of them. What it cannot do is hold more than
the device gives: past eight, or two million characters, the first put away goes first, and where nothing can be kept the
page says so and asks, as it always has. A piece from a newer version of the app, which this one cannot open, is kept
among them as text, and is the last to go. (This was not all true as it went onto `main`: "What a second reading found",
below.)

**The owner's pictures.** Eight came on 28 December, for Ensemble, Practise, Video, everyone, the tempo, the beats in a
bar, Settings and repeating. `docs/brand/make-button-pictures.py` cuts them, and `docs/brand/README.md` says what each
is used by. Three are in the logo's own frame, and are used where the app's areas are: they are places and things made.
The other five are used on cards, as the app's own set is.
- **Six ideas are drawn here to stand in,** where neither the owner nor the app had a picture: a new piece, Fit, Copy and
  not heard, in `src/ensemble/pictures.ts`; the count-in and the steady beat, which the practice views have too, in the
  Create pages' sprite, with a copy in that file. A picture of the owner's takes one's place as their eight did: its
  file, its entry, its record (`docs/brand/README.md` has the steps).
- **Three more are drawn here and need none of the owner's:** Stop's square, More's three dots, and an eye for how a part
  is shown. They are signs met on any device.
- **Their licence is the owner's to state.** The records say what the files' own credentials say, that they were generated
  by Google Generative AI, and that the owner's word of 12 December, that no third party's work went into the pictures
  supplied by then, has not yet been given for these.

**The start menu is left at four.** Ensemble has a picture in the frame the menu's cards have, so it could have a card
there. It has not been given one: the owner settled that "The menu has four equal choices and no extra layer", and
that anything new goes inside the areas. It is reached from each of the three that make a board. If the owner wants a
fifth, last in the list, the cards on a computer go from 251 px to 193 px wide (216 px if the row is made as wide as the
window), and a phone has to scroll.

**Not as tidy as it could be**
- The storage is the same browser's on the same device. A board made on another device comes by its saved file.
- The Ensemble tab loads again for each board. The piece is kept, so it is as it was; its steps of Undo before that
  are gone.
- Two tabs of the Ensemble page still share one kept piece (the first part's limit), and what was put away beside it:
  the one changed last is what is kept. A tab not opened by the button does not hear of a board sent.
- Under about 1260 px the ways between pages are left of the strip's middle: by 132 px on an upright tablet (it was
  100). From 900 px up it is by 107 to 109 px at most in a window 600 to 640 px tall, and by 88 px at most in one of
  760 px or more (it was 93 at most in both).
- A tile is taller than a button of words, so the lanes of a piece start lower in some windows: 47 px from 1180 px wide,
  16 px on an upright tablet, 43 px from 520 to 700 px. On a tablet on its side (910 to 1030 px) they start 61 px higher
  and on a phone 9 px higher, since the bar takes a line less.
- Words that still have no picture: a part's Name, Sound and Key; Key and Show the pitch on Notation's panel (Time
  and Bell colours have one since: "Words that had a picture already", below); Strike, Hold and Rest in practice.
- In a window 320 px wide with text at half as large again, a piece is wider than the window, as it was before.
- That a picture is read the way it is meant is a judgement from looking at it. No teacher or pupil has been asked.

**What it is not yet**
- A part opened where it was made, changed, and brought up to date in the piece when a teacher asks: the last part
  of this stage, below.
- The videos and printed parts: stage 4.

**What was tested** is in `test/README.md` ("The Ensemble page").

## An activity opens on its start (28 December 2026; PR #141, on `main` since 28 December through #143)

**What was asked.** The owner, of "Tap the rhythm" opened at Level 1 on a phone: a clearer place to start from. What
changed on the page is listed in `CHANGELOG.md`. This is why it is as it is.

**What was wrong with it.** A level opened on its first round with nothing begun, so the round's whole furniture
was on show before any of it meant anything: a round and a score, four dots, cards, a pad. There were two things to
press, and the one that looked like the thing to press (the pad, the largest thing on the page) was not the one the
words named. The words that said what to do were under both.

**Why a screen of its own, and not the round begun as the level is pressed.** A level is chosen by whoever holds
the device, often a teacher at a board, and then the device or the room has to be ready: the round is timed from
its first moment. A start gives that moment to one press. It says again what the list and the level card said,
because the person who presses Start is not always the one who read them.

**Why words and one button.** The start has to be read at a glance and leave no choice to make. So it holds what
to do, in the words the activity's list already uses (one wording, in two places, changed in one), what the level
holds in its level card's words, and Start. How many rounds there are is under the button, small, because it is
the one thing about the level said nowhere else.

**What went with the old start.** Four names for one button (Listen, Go, Play, Show me); a pad that started a
round; a card that, pressed before the sound, played it; and three lines of words that said how to begin. Each was
a second way to begin, and each needed its own rule for what a first press counted as.

**One rule kept from them.** The cards to answer with come onto the page as Start is pressed, and one can be where
the button was. The rest of a double click on Start must not be an answer. A click says whether it is the second of
two, so that is what is asked of it: no length of time in which an honest quick answer would be thrown away.

**Not as tidy as it could be**
- The rest of a double tap on Start can land on the pad, which knocks. It is not counted (a tap before the rhythm
  never is), and it is heard.
- On a computer the start sits in the top half of the window with the rest empty. It is the same column of words
  and the same button as on a phone, no larger than 34 rem across.
- The start says what the two screens before it said. For whoever chose the level it is a third reading.
- The activity's picture from its list is not on the start: the owner's to say.
- It was looked at in pictures at four sizes, with more contrast and in forced colours, and not on a device in the
  hand or with a pupil.

**What was tested** is in `test/README.md` (`resources.spec.ts`, "an activity opens on its start").

## Words that had a picture already (28 December 2026; PR #144, on `main` since 30 December)

**Where this comes from.** The owner asked for a list of the pictures still needed. Making it meant going over every
word on every page and asking whether the app had a picture for the idea already. For thirteen it had. What changed is
listed in `CHANGELOG.md`; this is why it is as it is.

**One idea, one picture, one file.** The app's set is in the sprite of See Song's page. The Ensemble page had copies of
some of it, and the Resources pages and the start menu would each have had more. They read one file now
(`src/hub/app-pictures.ts`), and a test holds every drawing in it to the sprite's own.

**A picture says what a button does, so its word can be short, but its name may not be.** "Again" is enough beside a
loudspeaker, or beside an arrow going round. Read out with no picture it is not, so the name is the whole of it. "Choose a
level" became "All the levels", since its picture is the arrow that goes back.

**What a chooser offers is its best picture.** A look is shown by its own first card, not by a sign for cards: what a
teacher presses is what the pupils will see. A scale is its steps, in the colours the bells have everywhere else.

**A length is a note.** "Note length" is the name the owner approved for how long a card is held, and is still the
control's name. What is seen is the note itself, as on Notation's length keys: a minim beside "2 beats". It is in the
list, not beside it, since the bar has room for the list and no more at 1280 x 720, where the owner drew it.

**In the middle, as the eye takes it.** Every such note was drawn in one box, made for the widest of them, so that four
beside each other would line up. Most then stood to the left of what they were on, and a semibreve at its foot. The owner
saw it at once (29 December). A note's middle is worked out from its own head, stem and dot now, from side to side.
Beside others the heads stay level, since that is how a stave is read. One that stands alone is in the middle from top to
foot as well.

**What was tested** is in `test/README.md` ("Resources: the ready-made activities", "The start menu", and the two Create
pages' own parts).

## What a second reading found (28 December 2026; PR #144, on `main` since 30 December)

**Where this comes from.** The second part of stage 3 went onto `main` while its last commit was still being read by four
who had not written it. What they found, and what is so now, is listed in `CHANGELOG.md`. This is what was decided in
mending it, and why.

**One rule for what is kept, in a file of its own.** The first part kept the piece on show at each change. The second kept
the ones put away as well, and each hole found in that had been closed where it was found. Four more were found, and the
worst was the oldest: a piece that Undo had gone back through was kept as Undo had left it. So what is kept is no longer
followed from change to change. It is worked out afresh from the page's own steps at every one (`src/ensemble/pieces.ts`):
the piece on show as it is, every other as its newest step. A change is made on the device whole or not at all, so where it
is refused what was there stays as it was; and what cannot be kept is named, once, and stays among the steps of Undo or
Redo until the page is left. The device is given to that file as two functions, so one that refuses, or has little room, is
tried in unit tests.

That rule was itself found wanting when it was read. On a device with a little room left it had let a finished piece be
written over by the one begun after it. To put the piece on show first is natural, since it is the one being worked on; but
that piece is in front of the teacher, who is told of it, and the other was thought to be safe. So where there is not room
for both it is the piece on show that is not kept, for as long as that is so.

"Its newest step" had a hole of its own. A piece gone back past with Undo and come back to with Redo is on show at its
first step, and a new step then forgets every one after it. So where another piece takes the place of one that Redo has
come into, the piece as it was left is made a step before the new one. It is what is put away, and what Undo comes to.

**A ninth piece still goes, and is told by its name.** To keep more than eight moves the edge and does not take it away. To
let a teacher choose which goes is the list of pieces that the second part decided against. The words say that it is the
oldest, since several may have one name or none of their own, and that Undo has it until the page is left. Saving is what
keeps a piece for good. A piece from a newer version of the app never goes so: this page could not bring it back to be
saved.

**A page that the browser brings back is loaded again, not joined to what is there.** The browser may keep a page whole as
it is left and show it again on Back. It is then older than what another page has kept since, and its first change wrote
over that. The two could be joined only by asking which of two pieces is the one wanted. So where the device holds
anything but what this page left on it, the page is loaded again and shows what is there. Its steps of Undo go with that.

**A line told waits for the press to end.** The page speaks by putting a line between the toolbar and the lanes, which moves
what is under it. A box gives up what was typed in it as the next press goes down, and the line it told then took the lane
from under the pointer. Room kept for a line at all times would cost every window that much of its lanes. A message laid
over the page covers what is being done, and has to be put away. Waiting costs nothing when nothing is pressed. It was a
line told that waited, at first, and then a handle that kept the lanes still, and each let something else move under the
next press. So it is one rule for the whole page now: while anything is pressed nothing on it is laid out again, and when
the press is over it is laid out once. A finger's press is not over as the finger is lifted. The browser makes a press of
it a moment later, on whatever is there by then, so the page waits for that one, or until it can no longer come. And the
lanes are not taken from a finger that holds or slides them, however long: they go on with the beat once it is lifted, and
the last of two. Space held down on a button is such a press too, since it does its work as the key comes up.

**A double press is told by who can tell it.** A second tap, meant for the button that was there, lands on the one that has
come there since. A mouse's double press is counted by the computer, at the speed its owner has set, and two quick presses
on two buttons are two presses. A finger's has no such setting, and whether it is counted is left to each browser (the one
these pages are tested in counts two taps within 0.4 seconds and about 20 px). So two taps within 0.4 seconds and 32 px are
taken for one, whatever the browser says, and a third with them. (It was 24 px. A finger that comes down between two
buttons is given to one of them, and its press is said to be there: 31 px from the first, where the finger was 23 away.)
The second is kept from a list or a box as it goes down, since a list opens then, and a box brings a phone's keyboard up.
Where both are on one thing that opens with a press and shuts with the next, it is left open: whoever pressed twice asked
for it once. And a tap on nothing counts where a menu was open: the first puts it away, or the second would.

**The toolbar gives way to a part's settings, only where there is no room for both, and to nothing else.** A low window may
not have the room for the toolbar, those settings and a lane. The lane is what the settings are about, so it is the
toolbar that goes with the page; but only while they are open. It had gone whenever the piece's own settings were, which
sent Pause out of the window as a teacher pressed the button beside it. In how low a window was a height at first, and
then a height in lines of text, and each was wrong somewhere: how tall the two are depends on how wide the window is, on
the size of the text, on the part, and on what is open in them. So they are measured, and the toolbar stays while there is
room between them for half a lane. With both open, what the last press opened is brought into sight, and the toolbar with
it as far as the window has room.

**On a phone, what puts the settings away stays with them.** They are a sheet at the foot of the window there, and it is
seldom high enough for all that is in it. Its row with Close, Settings and More was scrolled out of it by the page itself,
as it brought into sight what Settings had opened. On a phone held upright that row stays at the sheet's top.

**A practice view follows what is heard until it is moved.** Taken back at every beat, a teacher could not show a class the
line that comes next. Never following again, the class would be left behind. So a view that has been moved is left alone
until what is heard goes out of sight in it, or comes into sight where it was moved to; and Play follows from the start.
On a beat that comes while it is being moved it is left whatever is heard: it is never taken from under a hand.

**The steady beat is part of playing to a tune.** Pressing Beat used to stop the sound, since the beat is mixed into it
and a change of it means making the sound again. The Ensemble page had met the same with a part that is put out of what
is heard, and goes on from where the last sound had come to. The practice view does so now.

**What was tested** is in `test/README.md` ("The Ensemble page", "Notation: Practise the pitch" and "Practise the rhythm").

## The grid of a board of cards is chosen on the page (29 December 2026; PR #147, on `main` since 30 December)

**What was asked.** The owner, on 28 December: the grid should not be settled, columns and rows, before you start; you
should be able to change it. Every board of cards was four across and six down, written once in the code, and the page,
the video, the paper and the places drawn on it all read that one line.

**One grid, held by the board.** How many across and how many down is a setting of the project (`gridConfig.board`), and
everything that needs a place asks the board: the next card, the teacher's own pictures, the places drawn, a page that
is full, the video made from it. The cells are worked out from the two numbers (`boardCells`,
`src/geometry/grid-slots.ts`): as large as the page holds, square as the cards are, and as far apart, for their size, as
they always were. Four by six is to the pixel what it was, and a board on it is saved without the setting (until the
app has begun a page of it, below), so no file that exists says anything new.

**Squares to press, not two boxes to fill.** The choice could have been two lists, a row of ready sizes, or edges to
drag on the page. Lists are words, and the owner's rule is pictures first. Ready sizes decide for the teacher what the
owner has just asked not to have decided. Edges on the page would be a second meaning for a press where cards are moved.
A block of squares is the picture of the board itself: one press says both numbers, and it can be seen before it is
taken. Teachers know it from putting a table into a document.

**At any time, since a grid that has to be right first is still decided before you start.** So the cards are laid again
when it changes, and that had to be safe to try:
- *The order is the music.* A board is read across and then down, so cards that stayed where they lay on the page would
  have been read in another order on another grid. Each is laid in its turn, and the tune is the same from any grid.
- *A page is a thought.* Cards that ran on from a full page follow on. A page that someone began, however full the one
  before it is, stays a page of its own. Which it was cannot be read off the board for long: a card taken off the end of
  a page that ran on leaves it looking as if it had been ended there. So the app writes down which pages it began itself
  (`runsOn`), beside the grid. Where nothing is written, as on a board that no grid was ever chosen on, a page with cards
  on it runs on if the last place of the one before it is taken.
- *A place left empty between two cards means something only in its own row.* With as many across as before it stays.
  With more or fewer the rows are others, and it closes up. (It closes up too once a card has been put by hand where it
  stands in no place: then the rows are what the eye reads, and no longer the grid's.)
- *Trying is free.* A teacher looks for the right size by trying one after another. Each try is laid from the board as
  it was before the first, not from the last try, so nothing wears away: the first grid chosen again gives the board
  back, its empty places and cards moved by hand among it. The first change of anything else ends the trying.
- It is one step of Undo, pages and all.

**No larger than eight by eight.** Eight across on an upright page makes cards of 21 mm on paper and 78 of the page's
794 px. Smaller than that a pupil's finger or eye has little to hold. A board made from cards may have 64 cards in its
video, which is one such page.

**The strip had to make room.** A sixth button took a second line of the strip, and 48 px of the page, on tablets. The
widths at which a word gives way to its picture were written down for five buttons, in one browser's letters. They are
measured now: the strip tries itself with every word, and lets one after another go until it is one line, first the ways
between pages, then Add page, then Grid. In ordinary text it is one line at every width from 768 px up. In larger text,
where no word is left to give way, what a board is for takes a second line, under the ways between pages. On a phone Video
and Ensemble took a line each. The owner asked for the two on one row (29 December), and they are: the strip is three
lines there, where it was four, and the page has 44 px more.

**Where the board's own rows are the video.** Phrase line shows one row at a time, and was drawn for rows of up to four.
A row of five or more, which a sheet uploaded in See Song could always have, ran out of the picture at both ends. It is
held inside it now. Follow the sheet makes the page as wide as the picture: with one card across, or with the last card
alone on its page, that card was taller than the picture, and was sung with up to two fifths of it out of sight. A page of
cards alone is drawn so that its tallest is seen whole. The other styles draw one card, or a row of their own making, and
were looked at with grids of 8 by 2, 5 by 4 and 2 by 2.

**What reaches into See Song's part,** at the owner's direct request, as with pictures of one's own in December:
- `src/types.ts` and `src/project/defaults.ts`: the setting and how a file's is read. `src/geometry/board-grid.ts` is
  new.
- `index.tsx`: the places drawn on the page ask the board's grid; a row of the Phrase line is held inside the picture; a
  card is seen whole in Follow the sheet; a board of cards that is opened, as it is after its video, has the white paper
  it was made on; and Undo and Redo look at the page a grid was chosen from.
- `docs/project-format.md`: the setting, and why it needs no new format number.

**Choices that are the owner's**
- **A page on its side.** Eight across and four down would be 115 px a card there, 30 mm on paper, where it is 78 px on
  the page upright. The PDF, the pictures in the ZIP and the page on the screen would all have to turn.
- **The grid a new board begins on.** It is the one chosen last for that kind of board on that device. It could always
  be 4 by 6.
- **The picture on Grid** is drawn by the app, since it shows the grid the board has.

**What was tested** is in `test/README.md` ("Rhythm: the board maker").

## Do is a scale point, and the key is what is named (29 December 2026; PR #147, on `main` since 30 December)

**What was asked.** The owner, 29 December: the app is never to say that do is a pitch, and where the scale begins either
moves or is fixed. What the app plays had kept to that: no solfa name has a pitch of its own, and a board's key is the
teacher's to choose. Its words had not. Twelve sentences said that do is, or is on, a pitch: "do is C" in the grid video of
a board of bells, "Do: G" on a tile, "do on C" in Ensemble. A thirteenth, read out for each note of a board on the stave,
put the two side by side: "C, Do".

**One rule for every sentence.** Where the scale begins is the tune's or the board's key. So the key is what is named,
and do is only ever the first of the scale: "Key of C", "in the key of B flat", "Do, in the key of G." The same fact is
said, by the word that owns it. Said the other way round it teaches that do is a pitch, which is what the owner has
struck out.

**No pitch over a bell.** The video of a board of bells opens in Lanes, where the stave stands over the bells and every
note over its own. Its pitches were written under the stave. So a new board, with no sentence in it, showed three columns
with a pitch over do, over re and over mi. They are not written there now, in Lanes or in Lanes grid. See it on the stave
has no bells beside it, and still writes them.

**In Ensemble the rule is the piece's.** Any part can stand over any other there, so it cannot be one part's own. Where a
lane of the piece is the bells or the hand signs, no other lane names a pitch. A stave has no names under it, and a stave
card is shown without its name. A written note card is its pitch's name and nothing else, so it is shown as the same note on
the stave, and that part's settings say so, and why. Of a stave or a stave card, on which only the names are missing, it is
said beside "Shown as", once that is opened: a teacher whose tune loses its names as the bells come in looks there.
"Written note cards" is not offered to a part there. Each part keeps what its teacher chose, and shows it again once there
is no such lane.

**Movable and Fixed.** The teaching settings said "Do moves" and "Do stays". They were chosen since "fixed do" is the
name of a way of teaching in which do is always C, which this app must not be taken for. The owner's words are movable
and fixed, so those are on the cards now. What fixed means here is said under them, "Fixed in the key of", with the
eight keys to press, and is never written as "fixed do".

**What stays, and why**
- **Practise the pitch keeps the tune's own pitches under its bells.** That view was asked for with both: the written
  pitch, and its step in the key. It is where a written tune is heard as steps, so neither can stand for the other.
- **A tune written on the stave keeps its pitches in its video,** if Show the pitch on Notation's page is on, as it is at
  first. There the pitches are what was written, and the box is the teacher's. The picture on the start menu is a frame of
  such a video, and the same file as the test's own frame of it.
- **A board of bells is "in C", and a tune on the stave "in C major".** The board knows where its scale begins and no
  more.
- **What a reader is told of a beat has both:** "Bells: Do. Tune: C." There each lane is named, and nothing stands over
  anything.
- **Notation's guide still says that the key is where do is.** It says what the key does, and names no pitch.
- **A new board begins in the key of C,** and a key that is fixed begins on C, until another is pressed. That is a place
  to begin, said as a key, and changing it was not asked for.

**What the rule for a piece shuts out, for the owner to weigh.** A piece in which one group reads pitch names, as they stand
on a glockenspiel's bars, beside a group in do re mi. That group has the stave without names, or the others are put on the
stave too and the names come back.

**How it is kept.** `test/unit/do-and-key.test.ts` reads every string in the app's code and in its four pages for do said to
be a pitch or on one. On the code before this it names the twelve, and two labels ("Do is on", "Do stays on"). It knew too
few ways of saying it at first: two readers wrote 71 between them, and it found 8 of one's 37 and few of the
other's. It finds all of them now. What a reader is told of a board's notes is read for a solfa name, and what is drawn over
the bells is read as it is drawn.

## The fruit cards: what a card says, and how a card is known (29 December 2026; PR #147, on `main` since 30 December)

**What was asked.** The owner, 29 December: the fruit's word off the tile, since it makes it cluttered, and the rhythm
syllables as a choice.

**One rhythm, said once.** A fruit card had four things on it: a note, a character, its name and its rhythm syllables.
The name and the syllables are two lines of words for one rhythm. The name is off the card now, and the note and the
character are larger for it. It is still what the card is *called*: under its picture beside the board, and to a reader. A
card needs a name to be asked for by, and "Beet" is the one pupils and teachers use.

**"ta di" is a box beside the cards,** as "do" is on Hand signs' page. The box is named by the word it shows, so it is the
card's own word that is pressed, and the whole sentence ("Show the syllables") is for a reader and under the pointer. It
is an option of the board, not of one card: a press changes every card, as one step of Undo. In the activities the
teaching settings' switch for words does the same, for the three kinds of card that have a picture without them: the
fruit, the hand signs and the notes on the stave. It says which they are with a card of each, drawn as the switch has it.
The syllable cards and the bells have no such picture, so their words stay.

**Nothing is drawn anew.** The pictures are the owner's. Each part is cut from the supplied card and put down again on it,
larger. The supplied files are untouched, so what they say of where they came from can still be checked.

**A card has to be known by its picture.** A board saves pictures and no more: which card a tile is was found by comparing
it, byte for byte, with the pictures the page had drawn itself. Two things followed that nobody had seen:
- New pictures would have made every fruit board saved before its video a board of pictures without a sound. (One saved with
  its video is known by its music.)
- The length of a held card is drawn on it by the browser, so a board of bells, hand signs or written note cards that was
  opened again already was such a board, unless its video had been made. It could not be made into a video at all.

**How a saved board opens was written three times.** The first two went by the pictures, a video's too: it was made afresh
from what its cards looked like. Two readings found 14 faults each. A photo sounded, a pencil mark was not seen, a card
moved in See Song was put back where it had been. Rule was added to rule. They were one fault: a video's file holds the
music it was made with, and its pictures were asked instead. So there are three rules now.

1. **An opened video is played as it was saved.** Its tracks are made from the music in its file, with the tempo, sound,
   count-in, beat and key chosen, and each of its cues goes to where its beat is at that tempo. What was done to it in See
   Song stays done: a step moved, repeated or taken out, another picture on a card.
2. **On its board a picture is the card it looks like.** Where it looks like none, it is what the opened video plays on that
   tile, so a photo of the class's own bell is that bell in the next video too. Anything else makes no sound.
3. **What cannot be told is said, and not guessed at:** a length that cannot be read, a card of another page, a picture that
   could not be fetched, which card a photo stands for where its cue has been moved, whose beats a video's cues are.

**A picture of the teacher's own is known by how it is kept, not by how it looks.** One chosen from the device is written
into the file as a PNG, and a card as a JPEG. That has been so in every version that has had boards of cards. So a photo, a
card drawn on, and a card's very picture brought in again are the teacher's at once. They are never taken for the card by
their look, and the box for the words never changes them. In a card's place in an opened video such a picture is what the
video plays there (rule 2); anywhere else it is silent. This rests on See Song's part of the code writing a chosen picture
as it does now (`getBase64Image`). The tests that save such a board and open it again would show it if that changed.

**How a card is known by how it looks.** The picture is made small, 128 points across, and put beside each of the set's
cards made as small, the earlier fruit cards among them (they are kept for that alone, 7 to 12 KB each). Every card the app
has drawn was 1024 px square, so a picture of any other size is no card at once. One thing is asked: how far apart the two
are in the square, two points a side, where they differ most. It is in levels of a colour, 0 to 255, measured in Chromium.

| A picture on a board, beside the card it is most like | In its worst square |
|---|---|
| A card as it is now, written again as another file in seven ways | up to 4.8 |
| An earlier fruit card, beside its small copy | up to 8.3 |
| **The most that is taken for the card** | **40** |
| Another card | from 94 |

- The limit stands well clear of both, for the browsers there were none of here to measure. It was 12 while a teacher's mark
  on a card had to be seen by it.
- The page works the small pictures out itself, each point the plain mean of those it stands for. Every browser makes a
  picture small in a way of its own.

**How long a card is held is harder to see** than which card it is: "2 beats" and "3 beats" differ in one small figure.
- It is read in the corner it is drawn in, and only if it is near enough to be sure: within 5 levels. In the app's own
  letters the right length is under 2 away, as Safari wrote them, a little lower, too. In ten other fonts the nearest length
  is 7 and more away, and a wrong one in 24 of 80 tries.
- "5 beats" to "9 beats", which no card here has, are put beside it with the rest. A later version may have them, and one
  was read as 3.
- So a card written in other letters, by a browser that is kept from the app's font, is said to be one whose length could
  not be read, and is silent. It is never given a length it may not have. In a video its music still says it.

**Nothing waits for a board to be read that does not need it.** The reading asks for pictures the page does not show, so on
a slow line it takes a while. Meanwhile a card can be placed, the grid chosen, the board saved, and an opened video played
and saved. Two things need every card. A video that is asked for waits, and "Making your video..." is on show from the
press. Ensemble cannot wait, since its page opens in the press or not at all: it says that the board is not ready.
- A request that neither comes nor fails is given up once nothing at all has come for 15 seconds. The page waited for one
  without end before. A line that is only slow is waited for.
- If a picture does not come, the page says so. A board that is only partly known is never sent on as if it were whole: how
  many of its pictures are left out is said with it.

**What is pressed is done to the board it was pressed on.** A card, the box or Video, pressed on one board and still waiting
for a picture, was done to the file opened after it. Each board that opens now has a queue of its own, and what waited for
the one before is dropped.

**A video whose music cannot be used** is opened without it, as before. If it was made from cards, they say what the music
was, so its audio can be made again from them, in the order the video plays them, for bells, hand signs and written note
cards now as for a rhythm's. A mark of a round or a canon on a picture that is no card goes, and that is said. Its tempo and
its key were in the music alone, so nothing is made until one is chosen under Audio. The report says that they went, and
where to choose them. (The panel showed those of the file opened before it.) A tune written on the stave has no cards to say
it: there the report still says that the audio cannot be made again.

**A video with a song of the teacher's own.** See Song can give a board's video a recording, and its cues are then set to
that. What the page makes of a change under Audio is tracks of its own in place of what the video has, so this is where a
teacher's work could go. Before, it did: a video of fruit cards whose own music could not be used had the board's sounds in
the recording's place, with nothing said. There are three cases.
- *The song is on the page.* It is never put away, whatever the cues are. The Audio panel says why nothing was changed, and
  names the song.
- *The file has only its name, and no cue starts where one of the board's notes does.* The cues are the recording's beats.
  They stay, no tracks are made for them, and the panel says so.
- *The file has only its name, and a cue is on the board's beat.* See Song writes down the name of any song it holds, so
  the video may never have been timed to it. It has the board's own sounds, and that it was saved with another song is said.

The three stand before both ways of making the audio, from the video's music and from its cards. The middle one stood before
the first way alone until a reader opened a video that had to go the second.

**A card that is shown only in the count-in.** In See Song a picture can be given a cue while the pupils are being counted
in. With no count-in chosen that cue has no time left. It is put where the next one starts, for no time, and its own time
is worked out again with the next count-in, from the times the video came with and not from the last change. It was put from
0 to 0. A cue from 0 to 0 is one that nobody has timed, and the page shows such a card until it is timed: a video whose
first card it was stood still on it from its start to its end.

**What cannot be told.** A card's picture that came into a file by another way than this app, as a PNG or at another
size, is taken for the teacher's own, and is silent. A photo in a card's place is known by the note its cue starts with;
or, in a video whose cues were nudged or tapped again by hand, by its place among them, as long as there is one for each
note. Where a cue has been taken out as well, nothing says which card the photo was, and that is said before the board's
next video.

**Why not write the card's name into the saved file?** It would not help a board that exists, which is what was at stake.
For new ones it would be surer than any look. It is for the side of the work that keeps the saved format.

**A video made again from its board is a new one, and loses its look.** That was settled for its style on 23 December ("The
three lanes are where a video starts"). The rest goes with it, and was not weighed then: the timing of the pictures, the
background, the sizes and spacing, a round's loop, a canon's marks. Nothing says so, and Undo does not bring them back. It
was so before this work, and is as it was.

**Choices that are the owner's**
- Whether a video made again from its board should keep the look it had. It should, as this is written: a teacher who goes
  back to add one card has not asked for the rest to go.
- The names stay under the cards beside the board. They could go from there as well.
- A part of fruit cards in Ensemble always has its syllables, and one of hand signs its words, however the board was made.

## A rhythm on one line in Ensemble (29 December 2026; PR #147, on `main` since 30 December)

**What was asked.** The owner, 29 December: the rhythm on one line, as percussion music is written, and the untuned
percussion instrument that plays it written under it.

**A third way of showing a rhythm, and not a new kind of part.** A part is its music, and what it is shown as can be
changed: that is the arrangement's own rule. So a rhythm's lane may be its cards, its fruit characters, or its notes on a
line, and the music is the same in each. A board of rhythm syllables begins on the line, since that is what was asked. A
board of fruit characters keeps them, since they are what those pupils read; the line is one press away.

**The stave's own writing.** Its note shapes, rests, ties and bar lines are the ones Notation uses, set out by
`src/notation/rhythm-line.ts` on one line with a percussion clef. Its beams are its own: Notation writes nothing shorter
than a beat, so it has none. Each beat is written inside its own column, so that it
stands under and over the same beat of the other lanes. All the lines of a picture have one size: the size at which its
fullest beat has room. A line that changed size from beat to beat would say something about the music that is not so.

**What cannot be written is not guessed at.** The line writes sounds on the quarters and thirds of a beat, which is every
rhythm card there is. A part with any other keeps its cards, and the line is not offered.

**The instrument's name is the part's Sound,** said where it is read. It is not a second setting. As the lanes are scrolled
it stays at the left of what is in sight, for as long as any of its line is: a long part is otherwise a line with no name.

**A piece is version 2 only where a line is in it.** A piece that has none is saved as it always was, so an older copy of
the app opens it. One that has a line is refused there with the reason, and left as it is.

**Two lines set out alike.** Where two rhythms both divide one beat, that beat begins at one place in both lines, so that
their sounds can be read off one against the other. A single note, and a note of a whole beat or more, stands in the middle
of its box, as everywhere else in the app; and so does a group that is alone on its beat.

**What it costs.** 9 KB more of script on the Ensemble page (266,551 to 275,837 bytes). The next part, below, takes 19 KB off
it (to 256,988).

**Choices that are the owner's**
- Whether every beat of every line should begin at one place, single notes too. Then a single note would stand left of the
  middle of its box.
- Whether a board of fruit characters should begin on the line too.
- Whether the syllables should stand under the notes as well.

## Ensemble's example is a song, and a beat may hold several notes (31 December 2026; PR #150, on `main` since 31 December)

**What was asked.** The owner, 30 December: a song a class sings, to be the example that shows what Ensemble is. Then,
31 December: that the semiquavers are its melody.

**Why a song.** The example until then was the fixture of the tests: four parts over eight beats, made so that each is
in a different state on beats five and six. It shows the page's states; nobody plays it. A teacher who opens Ensemble to
see what it is for learns more from a piece a class could play tomorrow.

**Why the melody changed the plan.** The first version of this had four parts on whole beats and no melody, and the
record of it put notes inside a beat last among the things the page lacked: after words, after a recording. That was the
wrong way round. A class can sing the words without the page. Without the melody the page has an accompaniment to a song
it does not show. So the smallest step that puts the melody in came first: hold it, draw it, sound it, save it. Writing
one by hand comes after.

**A beat is still the unit.** Everything in a piece counts in whole beats: when a part comes in, how long it is, what a
lane is doing, which column is lit, what a count-in is. A tune with notes shorter than a beat could have made every one
of those a fraction. Instead an event of a tune is whole beats long, as it always was, and may have notes of its own
inside it, on quarters of a beat (`BrokenEvent`, `src/music/pitch.ts`). A rhythm has worked so from the start. Only what
draws or sounds a beat looks inside it; nothing else had to learn anything. A note held from one beat into the next is
one note in an event of two beats, struck once, and the stave writes it in both.

**One box, whatever is in it.** The owner, 30 December: a card is never drawn narrower to show that it is short. So a
beat's box is one size, and what is inside it gives way. Heads are as large as lets the tune's fullest beat stand in its
box with its flat, and every head of the tune is that size. The look is the one a rhythm on a line has had since 29
December, with each head on its own line or space. What stands on a beat's edge gives way to it: the handle of the part
that is chosen ends over the first of several notes, since that is close to the edge where a note of a whole beat is in
the middle of its box.

**The stave first, and no new card.** No set of cards has a card for a semiquaver, a quaver and a semiquaver, or for a
flat. Making some would be new pictures for pupils to learn, for one song. The stave writes every one of them in the
notation the class will meet elsewhere. The cards say that they cannot, and nothing is shown in their place.

**The same melody twice, at two levels.** *Notes* is the melody's long notes, on whole beats and white notes. Beside the
melody itself it is what a teacher does for a group that is not ready for it: the same line, made easy, in time with the
hard one. That is what Ensemble is for, and the example now shows it.

**The melody is heard over the rest.** The levels are a choice of this piece's: *Notes* Quiet, *Chords* Medium, the
others Loud. A held organ on the melody's own pitches covers a xylophone that dies away between them, and an example in
which the melody is hard to hear would be the first version again by another road. A part heard alone is as loud as it
is among the others, so *Notes* alone is quiet too.

**What a group's part is taken from.** The melody and the chords' names are written out from the owner's music; *Notes*
is the melody where it is long enough and on white notes; *Claps* and *Stamps* are the class's answers in the song,
clapped in the first verse and stamped in the second.

**What it shows of the page.** Four ways of reading one piece (the stave, bells, fruit, a line); three parts that
repeat, their second time marked; a part that plays once and has finished; a part that waits, counted bar by bar, and
comes in.

**What it cannot hold.** The words: a board of words is not a part. A recording: the page plays its own sounds, in the
keys it offers, and a recording comes in whatever key it was made in.

**What comes next of notes inside a beat (stage F).** Notation's Create writes them; Edit opens such a part there; a
saved board may hold one, which is a step of the saved format and the other session's part of the code as much as this
one's; triplets on the stave; and the pitches practice and the rhythm practice learn of them. Until then a part with one
can be moved, repeated, heard and saved, and not changed.

**The tests' piece** stays as it was (`src/teach/arrangement-demo.ts`) and is opened in tests by the same tile: the test
hook's `fixture` puts it there. It is not in a built page.

**Choices that are the owner's**
- Which beats the answers fall on. They are on beats two and three; three and four is as likely.
- Whether *Notes* should rest in bars five and six, or play the chords' roots there.
- What plays the melody. It is a xylophone, whose short sound keeps the semiquavers apart; the soft organ is nearer to a
  voice, and runs them together.
- Whether the melody may be published as this music has it. The song is old and sung as a traditional one, and this is
  one person's writing-out of it: unverified here.

## Ensemble, stage 3, last part: a part opened where it was made (29 December 2026; PR #150, on `main` since 31 December)

What changed is listed in `CHANGELOG.md`. This is why it is as it is.

**The Create page is the editor.** The Ensemble page could have been given cards and a stave of its own. It would then be a
fourth way to write music, with its own rules for what may follow what, and the first thing in the app like a studio's
editor. A teacher has made the part once already, on a page they know. So the part goes back to that page, and the page
is told only three things: what the part is called, where it goes back to, and what leaving would lose.

**One tab, there and back.** A board made for a piece opens the piece beside it, in a tab of its own, since the board is not
saved anywhere. Here it is the other way about: the piece is kept as it is changed, so its page can be left, and the part
has one place to go back to. Two tabs would have left the piece on show beside a part being changed, with a second press of
Edit waiting to be made on it.

**A board again, or not at all.** A part is a board's music read once. `boardOf` reads it back: the same cards, or the same
tune, in the part's own key and at its own tempo, whatever the piece has moved. What the page has no card, key or sound
for is refused in words. A part from the stave cards Notation had before its stave is one: opening it on the stave would
give it a key and bars that it never had.

**What is the board's, and what is the piece's.** `updatePart` holds the line between them, and it is the line that was
there already: a part is a copy of a board's music, and where it stands in the piece is the piece's. So the notes, the key,
the sound, and a tune's colours and names come from the board; the name, the lane, the beat it comes in on, what it does
when it ends, and how loud it is stay. Three things of the piece's own cannot always stay, and each is told where it does
not: the time, a way of showing it that the new music has no cards for, and the key it was moved to for this piece. A
sound chosen for the part in the piece is the piece's as well: it stays until another is chosen on the board, as a key
given for this piece does.

**A key given for this piece stays, until one is chosen on the board.** Moved, the part has two keys: its board's, and
the one it sounds in here. A teacher who comes back with other notes and the same key has not said anything about the move.
One who has chosen another key has, and it is the newer choice.

**Known by the piece, the part and the board it was.** An id alone does not tell one part from another. Every example piece
has the same one, and a part added after another was taken out can be given its id. So what went out says which board the
part was made from, by its digest, and is taken back only by a part that is still made from it. Each board it has been since
is remembered with it. Undo on the Ensemble page, then the browser's Back, then Update again is an ordinary thing to do,
and it finds its part.

**Asked before it goes.** Whether the piece can have the changed part is asked on the Create page, of the piece as the
device keeps it, by the same rule that will bring it in. The refusal is then told beside the board that can put it right.
Told on the Ensemble page it would be one page too late.

**Nothing is put in a part's place.** Where the part has gone from the piece, Update adds nothing: a teacher who took it out
meant to. The board stays where it is, and can go as a new part, by the button that says that.

**It has to be there to come back to.** The piece is what the part goes back into. Edit is refused where the device could
not keep the piece. Where the device has it only among the ones put away, since another tab has put another piece on
show, it is put on show again before the page is left; where there is no room for that, Edit is refused.

**What a piece has no use for is not waited for.** The readers of saved projects, with what knows a card by its picture,
were a sixth of the page's script (51.5 KB), and only a board that is brought in needs them. Fetching them as a board is
chosen would have been lighter still, and worse: a page left open all day, on a connection that has gone or after the site
has been brought up to date, would find them missing at the moment they are wanted. So they are fetched once the page
stands, with nothing pressed. For that, what makes a board's music (`src/teach`) takes what it uses of `src/project` from
the file that has it. Taken from the folder's index, all the readers came with it.

**A saved board is read by its cards.** A part was the music in a board's file, and that is the music of its last video. For
a tune on the stave the two are one, since the stave keeps its music at every change. For a board of cards they are not: a
card put on or taken off since is in the pictures and nowhere else. So a teacher who changed a board, saved it and added it
to a piece got the board as it had been, and was told nothing. Three ways out were weighed:
- *Write the board's music into the file at Save.* It would leave every file that exists as it is, and those are what a
  teacher has. The saved format is See Song's too, and another copy of the music is another thing to be out of step.
- *Refuse the file, and say why.* It cannot always be told: a card put on since the video looks, in the file, like a photo
  that was never played.
- *Read the pictures, as the board's own page does.* It is what is built. One piece of code says which card a tile is and
  how a board is heard, for both pages, and the tests hold the file and the button to the same music.

**What is on show in the file is what is meant.** A project is opened at the view it was saved at. Saved at its board, it is
the board that is brought in; at its video, or on the way to one in See Song, the video. Saved on any other view, as in
the moment its video was being made, it opens on its board, and so it is read. A video's cards can be played in another
order than they lie in, or more than once, so its cards are never read in place of its music, and one that has no music in
its file is refused as it was.

**What the file does not say is said.** A board that has had no video says nothing of its key, tempo or sound. Its own page
gives it the first choices of its Audio panel, and so it is here. The tempo and the sound are in sight in the piece. A key
is not, and a piece can hold another part in another key, so the page names it. It is not guessed from the cards.

**Without the cards nothing is taken in their place.** Where they cannot be fetched there may be music in the file, and it
may be another board's worth of it. Whether it is cannot be told, so the board is refused and the reason is the connection.
A project that is no board of cards is known by its pictures too. A teacher's own are saved in another form than the cards
are, so nothing is fetched for them. For others of the cards' own form, every kind is looked at before it is refused.

**The kind that most of a board's cards are of.** A file that names no kind is put beside each kind's cards in turn, the
likeliest first, until every picture is one of a kind's cards. It was the first kind that had any card at all, so one
card of another kind, lying first, decided for the whole board, and the rest were told as pictures. Now it is the kind
with the most, as the page that holds the many sends it. A kind that cannot be checked ends the looking. What is still
unknown may be its cards; and on a line where each request fails after some seconds, every further kind would take as
long again. A card whose length cannot be read is its kind's card all the same, and no other kind's cards are fetched
for it.

**What a file says and this version cannot do is said.** A key that the Audio panel does not offer, or a sound that is not
one of this version's, becomes the page's own choice, as it does on the board's own page. It did so with nothing said. No
version of the app has written such a file. One from a later version may be one, and the rule is the same as for a key
that the file does not say: it is named, and not filled in in silence.

**The letters are part of the connection.** How long a card is held is written on it in the app's bold letters, and read
back by them. Where they do not come, the lengths cannot be read, and a board of bells would come in with only its
one-beat notes. That is a board spoilt by the line and not by its file, so it is refused whole, with what to do, and the
same file comes in once the letters are there. They are waited for once, by every board that needs them.

**A board goes into the piece it was given to.** Reading a board's cards can take seconds, and the page is used meanwhile.
Whatever is pressed then (New piece, Undo, Edit, another board), one rule decides: the board belongs to the piece that was
on show when it was given. If that piece is put away the board is not added, and that is said. If it is brought back, the
board goes into it. Undo lets go of the board, as the last thing that was asked for. It is on the page for that even where
it has nothing else to take back: the start page has no Undo, and shows it while a first board's reading is told. The page
is not left while one is on its way in: Edit says to wait, and the ways out ask. What there is to tell of the boards is
told once, when they are all in, so that the next one does not take it away.

**Every way out of a part's page asks.** What is changed there and not sent back is in no piece and in no file. So the
page's own way back, a project opened over it, the browser's Back and the page loaded again all ask, where something was
changed and only there. In the page's own question the answer that stays is the main one, in Update's colour: the other
is the one that loses work. On the part's video, where Update is not in sight, the question says where it is.

**Update shows that it was taken.** The piece's page takes a moment to come, and longer on a slow line. A card put on in
that moment would be in no piece. So the page says that the part is on its way, and takes no press and no key until it has
gone. If it is still there after ten seconds, or is come back to as the browser kept it, it is a page to work on again.

**A part that comes back is told under the bar.** What the change did to the piece is in the same line, with Undo in
sight, and the part's lane has the focus. Its settings are not opened over the lanes: they lay over the very notes that
say what became of the change, and put Undo out of the window on a phone.

**Edit is offered for the part whose page can make the change.** Of two parts in two keys, one page may not have the
other's key: bells are made in the keys from B flat to F, and a tune on the stave in five keys of its own. Offering Edit
for a part that cannot be put in the other's key sent a teacher to a page that could not do what was said.

**Two tabs on one piece: the one that is behind is loaded again.** A piece is kept as it is changed, so a second tab on
it is a second copy from its first change on. To keep two pages in step as they change is a studio's way, and a great
deal of machinery for what a teacher does by accident. So a tab that is come back to, after another has gone on, is
loaded again and shows what is kept. Where it is changed before that, the two are two pieces: the other is put away, the
page says how to come to it, and neither is written over. A tab at a part's page is not Ensemble's tab any more, so a
board sent from a Create page opens Ensemble in a tab of its own, and does not take the part's page away.

**What it is not yet**
- The videos and printed parts: stage 4.
- What is changed on the Create page is not kept against its being loaded again. No board there is. A part's page asks
  first now, and an ordinary board's does not. It is worth doing for all of them at once, in the way the piece is kept.

**What was tested** is in `test/README.md` ("The Ensemble page").

## Ensemble, stage 4, first part: a piece made into videos (31 December 2026; PR #150, on `main` since 31 December)

What changed is listed in `CHANGELOG.md`. This is why it is as it is.

**One piece, every file.** The page keeps one arrangement, and a file is that arrangement with one thing said of it: what
is to be heard (`Hear`: every part, one part alone, or every part but one). `resourcesOf` lists the files from the piece
and keeps nothing of its own about them. So nothing is built a second time for a group, and no file can fall behind its
piece.

**What is heard decides what is seen.** A file is asked for by one press, not by a choice of picture and a choice of
sound. With one part heard, the picture is that part by itself, large enough for the back of a room. With one part left
out, the picture is still the whole piece: the group that plays the part reads the others to come in with them, and finds
its own lane by the ring round it.

**See Song's renderer, called as it stands.** `src/render.ts` makes a video from a canvas, a sound and a clock. Ensemble
calls it and changes nothing in it, so a piece's videos are made by what makes See Song's: the same two kinds of file, the
same rule for how many bits a second, the same watch on an encoder that stops answering. What is Ensemble's own is the
picture (`src/ensemble/film.ts`) and the sound (the piece's mixer).

**The page's drawing, at a video's size.** The whole piece in a video is drawn by what draws the page's timeline
(`drawParts`), so a lane cannot look one way on the page and another on the wall. A video asks three things more of it: a
head on each lane with its picture and name, which the page has as buttons beside its canvas; no ruler; and a dark line
down each side of the light, since yellow on white is faint through a projector. They are in the one drawing, and so in
the page's start, rather than written a second time for videos.

**The turn of a beat, in whole numbers.** `beatOfFrame` gives the beat a picture shows: the one that sounds in the middle
of that picture's time. It is worked out from the tempo in whole numbers. Worked out from a time in seconds, a picture
whose middle falls on a turn would go one way at one tempo and the other at the next. Its test holds what is seen to
within half a picture of what is heard, at every tempo from 40 to 160 and every count-in.

**The same sound as Play.** The mixer that Play made for the piece is the one a video is made from, so what is heard on
the page is what is in the file, and it is worked out once.

**As long as each other.** Every file of a piece runs from its count-in to the ring of its last sound, whatever is heard
in it. A part that waits eight bars has those eight bars in its own video, counted as its lane counts them. A group's
video started with the class's stays with it.

**A part alone is heard, though it is silent in the piece.** A part is made silent on the page to hear the others. Its own
file would then be empty, which nobody asks for by pressing it. (`levelsOf` has had this rule since the page could play
one part alone.)

**Nothing is made that is not what it says.** A video with one card's picture missing looks right at a glance and is wrong
on the wall. So every picture a video shows is in before its first is painted, or no video is made, and that is said. A
file that would hold no sound it is for is not offered as if it did.

**One at a time.** Making a video takes all a tablet has. Two at once would each take twice as long. So what is pressed
waits its turn, in the order it was pressed. A press on one that waits takes it out, as a press put it in. A press on the
one being made does nothing but say so: Stop is the one way to stop it, so that a double press on a tile stops nothing.

**Fetched when it is pressed.** The sheet, what paints a video and what writes its file are no part of building a piece,
which is done many times before a video is wanted. The readers of saved boards (stage 3) are fetched once the page stands,
since a script missing at the moment a file is chosen loses a teacher's place. Here nothing is lost by it: the page says
that Export did not come, and the piece is kept.

**Under the sheet the page waits.** A tab that another has gone on from is loaded again when it is come back to. Not with
the sheet open: what it shows, and may be making, is the piece as that tab has it. It is looked at again as the sheet is
shut.

**What it is not yet**
- Paper: each part's page and the score. (Made since: "a piece on paper", below.)
- A video where the browser has no encoder for one. Recording the piece as it plays was weighed and left: as long as the
  piece for each file, and a second way of making a video.
- A stretch of the piece (rehearsal's loop), a size other than 1280 by 720, or an upright video for a phone.
- Words, and playing along with a track: neither is in a piece yet.

**What was tested** is in `test/README.md` ("The Ensemble page").

## Ensemble: the sound worked out before it is asked for (31 December 2026; PR #151, on `main` since 1 January 2027)

What changed is listed in `CHANGELOG.md`. This is why it is as it is.

**Where it comes from.** The example became a song of sixteen bars, eight times as long as the piece before it. The first
press of Play worked out the whole of its sound, and the page answered nothing until that was done. The part that brought
the song in said so, and left it open. It is the first thing a teacher presses, and in front of a class.

**Made before it is asked for, and not only faster.** The work was made a third of what it was, and on a slow tablet that
is still a wait. But there are seconds between a piece coming on show and its being played, and the page did nothing in
them. So the sound is made then: in steps of a few thousandths of a second, while the page has nothing else to do, and
again after each change for what is new. Whatever is pressed meanwhile is answered between two steps.

**The mix stays whole.** The other way was to hand the browser each note as its time comes. It would need no mix and no
wait. It would also be a second way of making the sound, beside the one a video is made with, and what is heard on the page
would no longer be what is in the file by its nature, but by two pieces of code agreeing. One mix is one sound.

**Pressed sooner, Play is answered at once.** It says Pause from the press, since the press has been taken and the next one
takes it back. The tile fills with its own yellow from the left, as a glass does. No number, no turning ring, no words: how
much is left can be seen from across a room. Words are for whoever cannot see it, and only once it has taken long enough to
be wondered at. What is heard when it is ready is the piece as it is on show then, and not as it was at the press: a tempo
changed meanwhile is meant for what is about to be heard.

**One sound is one sound.** A bell is struck and dies away, however long its note is held, and the page had made a bell for
each length. Each kind of sound says now whether it lasts as long as its note (`sustains`), and only the organ does. So a
new tempo makes only an organ's notes again.

**Asked for in the press.** A browser may let a page sound only in answer to a press, and the sound now begins a moment
after one. So the device's audio is asked for in the press itself (`Player.wake`), and used when the mix is there. The
order of things is tested, in the browser the tests run in. Whether it is enough for Safari has not been tried on a device.

**What it is not yet**
- A change to a piece that is playing is still made there and then, all of it, while the sound plays on. It is less than
  it was, since the sounds are kept.
- The mix of the piece on show is kept in memory from its opening. A piece of five minutes, the longest there is, holds
  about 100 MB so.
- Nothing is kept of it from one visit to the next: a page opened again makes it again.

**What was tested** is in `test/README.md` ("The Ensemble page").

## Ensemble, stage 4, last part: a piece on paper (31 December 2026; PR #152)

What changed is listed in `CHANGELOG.md`. This is why it is as it is.

**The page's own lanes, once more.** A sheet is lines of the page's timeline, one under another: `drawParts` draws them, as
it draws the page and a video. So paper is the third place where a piece is seen, and not a third way of drawing it. What a
part does on each beat (waits, plays, rests, starts again, has finished) comes from the piece, as it does on the page. A
bar moved there is moved on paper, with nothing to bring up to date.

**What a part's page shows is what its lane shows.** A tune on the stave is printed on the stave, a rhythm on its line, and
a part on cards as cards. A group that has worked from cards all week is not handed a stave because it is on paper. A
teacher who wants notation for a group sets its lane to it, and has it on the page, on the wall and on the stand at once.

**Nothing is asked.** How many bars to a line, how many lines to a page and which way up are questions about paper, not
about music, and each has a best answer that can be worked out: the fewest pages on which every lane can still be read, and
then the largest that those pages have room for. Two sizes say what can be read: 22 mm a lane for a group round one sheet,
15 mm for whoever follows the score.

**One line, one place.** Each group's page could be set out to suit its own part. They are set out together instead, with
the same bars on the same line of every page. A teacher who says "from the third line" says one thing to everybody. It
costs a part that is short or simple nothing but some white paper.

**A finished part stops.** On the page and in a video a lane that is over stays there and dims, since the others go on
beside it. A page of its own has no others. Lines of nothing would be pages of nothing, so the page says instead which bars
the piece still has to go, and ends there.

**Not a print of the screen.** A browser can print a page as it stands. It would print the
part of the lanes that is in the window, in the window's width, with the beat that is lit.

**Pictures of pages.** A sheet is drawn once, at 288 dots to the inch, and put in the file whole. The other way is to write
letters, lines and notes into the file one by one. That would be sharper on a large print, smaller, and its words could be
selected. It would also be a second drawing of everything that the lanes draw, kept the same as the first by hand, and the
first promise above would be gone. The boards' PDFs are pictures of pages for the same reason.

**What a stave stands on.** A group's page may be one stave, large, on white paper with round corners, and two of the four
were square. The stave had painted white ground of its own since it was drawn by itself, on a page of nothing else. In a
lane its paper is laid for it first, with the lane's own corners, and the second white covered them. It is told now that
there is paper there, and draws on it. That is one line of one drawing, so it changed the page, the videos and See Song's
three lanes with it, and their golden frames were made again.

**A file of its own writing.** The boards' PDFs are made with a library, which is right for them: it cuts and lays out many
pictures a page. It is 390,982 bytes to fetch first, and it takes a picture apart and packs it again before it puts it in.
At this size that was a second a page here, and several on a slow tablet. A file that holds nothing but whole pages is a
short thing to write: `pdf-file.ts` is 58 lines, and the browser does the packing. Its tests open what it writes with
another program and compare every dot.

**The page goes on answering.** A page of paper is eight million dots. They are packed in strips, and between two strips
the browser can draw the page and hear Stop.

**What it is not yet**
- Words that can be selected, or that a screen reader can read. The piece itself, on its page, can be read out; its paper
  cannot.
- Other sizes of paper, and a choice of which parts are in the score.
- Notes for a group to write its own fingering or words in: a line of space under each lane is a thing to ask teachers about
  before it is built.
