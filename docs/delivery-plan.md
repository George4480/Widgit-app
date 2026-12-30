# See Song: delivery plan (amended)

> Status: approved in principle on 2026-12-11 with the eight amendments below. This document is the sequence of record; `docs/plan.md` stays the specification of the See Song engine. See "Where things stand" for what is merged (updated 2026-12-20).

## Context

Release 0 (tests, benchmarks, CI) is merged. Priorities since then have grown, and one fact changes the order of everything: **Rhythm, Pitch and Notation are not features inside See Song. They are three areas beside it, and the website opens to a start menu of four equal choices: Rhythm, Notation, Pitch, See Song (the owner's order).** This plan decides what is built when, so that nothing is built twice.

`docs/plan.md` (shared models, Releases 1a to 6, acceptance tables) stays as the specification of the See Song engine. This version of the delivery plan keeps the earlier plan, its acceptance tables and the Release 0 infrastructure, and adds eight amendments (next section).

What is wanted, in order:
1. **Reopen, adapt and keep projects.** Cues and artwork come back, Finish stops discarding timings, and a finished project moves to another device and reopens without its original files.
2. **Pictures that stay true.** A custom picture is fitted, never stretched, and drawn sharp. Whole characters from PDFs, not cropped ones. Originals are never degraded.
3. **Safe editing.** Undo covers every edit, recorded timings survive editing, exports cannot be disturbed and recover from failure.
4. **A start menu with four equal choices:** Rhythm, Notation, Pitch and See Song (today's app, one selection away), in the order the owner gave. The owner has supplied the three new areas' pictures and their own lines (`docs/design/start-menu`).
5. **Rhythm:** the owner's cards: four fruit characters that count the sounds in a beat (Beet, ta; Cherry, ta di; Pineapple, ta ki da, the triplet; Avocado, ta ka di mi), which the owner calls the early years (EYFS) version of the syllables, and the syllable cards (ta-a, ta, ta di, ta ki da, ta ki, ta ka di mi, the dotted pair ta ka, and Shh, a rest, with its bell). The owner's materials credit the syllables to a named author and year; the credit's wording is the owner's, and the Rhythm area carries it (decision 11).
6. **Pitch, then Notation.** Pitch is solfege, pitch names and singing: do to do on a staircase of coloured bell cards (do red, re orange, mi yellow, fa green, sol teal, la violet, ti pink, and a crowned high do). A bell is a scale point, so it carries no pitch name: do is scale point 1, wherever the key puts it (the owner, 17 December: "Do isn't C, it's scale point 1"). Pitch names (C, D, E …) belong to Notation, where a note on the stave is a fixed pitch. Notation is reading music on the staff: five lines and four spaces, the treble clef, the time signature, the bar line and the stem, and the notes on the lines and in the spaces.
7. **Everything already approved still lands:** calm motion, timing and alignment, teaching marks, the teaching timeline, practice versions, speed, live mode, observation sheets.

**What removes duplicate work.** A Rhythm, Pitch or Notation set has two parts that are kept apart: a **semantic musical definition** (what the music is) and a **generated See Song project** (pictures, Full and Backing tracks, timings) that presents it. Both go through the same project and asset interfaces See Song itself uses; no workspace drives another's upload screen. The generated project is the presentation and interchange form. It never becomes the only record of the music's meaning, so a set can be regenerated, transposed, re-timed or drawn differently, and the later builders reuse the same generator. Because sets are ordinary projects, exports, word cards, observation sheets, practice versions and alignment work on them with no extra code.

**Teachers' own printables keep working.** A printed character set already loads as a board in See Song today; slice B2 makes its characters whole instead of cropped. The built-in Rhythm, Pitch and Notation sets use artwork supplied by the owner: its provenance is recorded as supplied (including what each file's own credentials say about how it was made) and its licence is the one the owner states (process rule 4). Published sets that belong to others are never shipped. Builders (slice H) let a teacher map tiles from their own board to the same roles.

**Settled points.** The menu has four equal choices and no extra layer. Moving the app to its own address costs one helper default and five direct page loads in the tests, because every test enters through `openApp` (not "about 300 tests").

## The eight amendments and where each lands

| # | Amendment | Lands in |
|---|---|---|
| 1 | Project integrity and portability: canonical versioned model, transactional loading, explicit validation, migration, asset resolution; stable ids for assets, source tiles and sequence occurrences; content-based identification of PDFs, image boards and both audio tracks; legacy matching provisional and confirmed before use; self-contained package; `npm run compat-check`; canonical round-trip comparison | A, A+ |
| 2 | Genuinely shared engine interfaces, not relocated functions | "Shared engine interfaces" (defined in A, consumed by C to E) |
| 3 | Picture fidelity: originals preserved, only derivatives capped; recovering artwork outside the PDF page area is proven feasible first; rotated and offset pages in the fixtures; sharpness plus visual checks; original art may be SVG or raster with provenance and licence | B1, B2, process rule 4, D |
| 4 | Safe editing before expansion | B3 (new) |
| 5 | The desktop and mobile mock-up (first approved at three tiles, since redrawn for four tiles and the owner's pictures) is the visual specification; whole card clickable and keyboard accessible; flag until the new areas have a first set | C, F |
| 6 | Independent workspaces on one generation engine; semantic musical definitions kept apart from generated projects | Interfaces, D, E, H |
| 7 | Synthetic regression, golden frames, accessibility checks, benchmarks, migration fixtures and independent review kept; non-blocking Firefox/WebKit kept; real-device export gate before F; defect reassessment | S, F, "Unscheduled defects" |
| 8 | Sequence 0, A, A+, S, B1, B2, B3, C, D, E, F, G, H; map of what moved forward from `docs/plan.md` | Map, Order, "Brought forward" |

## Where things stand

*Updated 2026-12-23. Earlier updates: 2026-12-11 (slices 0 and A), 2026-12-12 (the start menu, the project-format document, the first Rhythm sets, the Result drop-down), 2026-12-17, 2026-12-18, 2026-12-19, 2026-12-20, 2026-12-21 and 2026-12-22.*

- **On 23 December 2026 everything built to that day went onto `main`, on the owner's word:** one merge, `41015b7`, of pull requests #114 to #127, with every commit as it was tested and no branch deleted. `main`'s tree is the tree every check had passed on (`1545075`), and the checks that run on `main` passed there again. It is live, and it is not a release: no tag, no release notes, and the README and the repository's description are as they were. Still outstanding, and the owner's: the checks only a person can make (Safari, a phone or tablet, a screen reader, listening, real recordings, an exported file in a classroom player), and the choices each piece of work left open.

- **Done, on `main`:**
  - Release 0, slice 0 (#41, #42, #40) and slice A: reopening projects with one model, one loader and pictures that come back (#43).
  - The project-format document (`docs/project-format.md`) and the Result settings as one drop-down (#45).
  - The start menu (slice C). The site has opened on it since 2026-12-14, when the owner's instruction removed slice F's flag. F's gates (Safari export, the syllables' credit wording) are still open, not closed.
- **Built since at the owner's requests, outside the slice order** (this plan records them; it did not lead them):
  - Rhythm became a board maker (#54, 2026-12-14) instead of a library of sets.
  - The app moved to `/resource-creator/`, with a version for each card set such as `/resource-creator-rhythm/` (#55).
  - The phrase line shows the next row's first tile (#56).
  - Pitch's board makers (the bells and the hand signs) and the syllable cards, with the audio chosen on the video screen (#57, carrying #58's cards). In the video, a held card shows the note that long.
  - **Resources and Create behind each area** (#60, #61):
    - Ready-made listening activities: aural perception and dictation for Rhythm and Pitch; Read the note, Hear and find, and Write the tune for Notation.
    - Teaching settings as separate switches, and results ready for observation: right without help, right after hearing it again, or not yet.
    - Notation's own board maker, with stave cards.
  - Rhythm's tapping activities (Keep the beat, Tap the rhythm, Echo it back), with long notes and rests (#63).
  - Notation names its notes by their pitches, C to C, since the owner teaches movable do; the stave notes are black unless colour is chosen (#63). #63 also carried #62's work, which had merged into #61's branch instead of `main`.
  - The repo check (#64): the video's larger, plainer note badge restored (it had missed #58's merge), the style drop-down race fixed (it made a test fail now and then), and "pitch names" on the menu.
  - The tapping rule (#65): within a tenth of a beat is green and full points; further off is amber and half.
  - CI on Node 24 actions (#67).
  - Every presentation mode offering the settings it uses (#59).
- **Still expected-fail, of B2's:** KD55 (a PDF's page area cuts the artwork). The owner chose on 22 December how the app finds the sheet: by the PDF's own page geometry (the feasibility record's first option), offering what lies beyond the crop that is shown where the file holds artwork there, keeping the original and saying plainly what could not be recovered. It was built on See Song's side and is on `main` since 23 December (below); its test is an ordinary test. KD52 (stretched pictures) was fixed in B2's first part.
- **Not yet verified:** reopening on real boards (every test uses synthetic files), Safari export and the iPhone scroll lock (#42). The last two need a real device (slice S's protocol). The syllables' credit wording (decision 11) is still the owner's to write.
- **Process, learned the hard way:**
  - A stacked PR merges into its base, not `main` (#62).
  - A commit pushed after its PR has merged is left behind (#58's note badge, #64's CI fix).
  - So every PR is now based on `main` and never stacked, and a PR is checked to be still open right before anything is pushed to it.
- **Done on 20 December, at the owner's direction, ahead of named versions:**
  - Notation's Create written on the stave (#105). The owner asked on 19 December to "rework it as small hashed tiles on the stave", much closer together, each box a little wider than its note, with a switch that turns the note heads the colour of their scale point in the key being used; they approved the third mock-up on 20 December. It is a page of treble stave with a small dashed box for each beat: four bars of 4/4 a line (five of 3/4, eight of 2/4), six lines a page, middle C to the C above.
    - The pitch keys write in the blue box, ◀ ▶ move it, and Rest writes a rest; on a computer, a click on a line or space writes there, and the keys C to B work on the board. A held note fills its boxes and is tied over a bar line.
    - Time (4/4, 3/4, 2/4) sets the bars and the count-in. Key (C, G, D, F, B♭) shows its signature on every line, and the keys and the sound follow it. Bell colours (off at first) colours each head by its scale point in the board's key. Show the pitch, and Undo for every change.
    - Make my video lights a box a beat on the sheet, Download PDF prints the board, and a saved board opens on the stave. The format gains an optional `stave` in the board's music, so 0.2.1 is unchanged (`docs/project-format.md` §2.8).
    - KD97 was found and fixed with it: the beat's accents fall on the tune's bars whatever the count-in.
    - The automated code review's three findings on #105 held, and are fixed on its branch. A tune lasts at most 192 beats (48 bars of 4/4) as well as 64 notes and rests, so it is music within a board's 300 seconds at every tempo and count-in; before, a tune too long for a slow tempo lost its music without a word. A project that opens with no tune the stave can write empties the stave; before, the stave kept the tune written earlier, and its Undo could write that tune into the project just opened. And a board written on the stave is shown as its sheet only: the other presentation styles show one box at a time, and a box has no clef of its own, so its note could not be read. So Round and Canon, which need the conveyor, are not offered for it; a board of stave cards keeps every style.
    - An independent review of the branch found two more, both fixed on it. KD98, which boards made from cards have on `main` too: a project opened while the Audio panel was making the video again was not heard by the panel, which kept the board before's tempo, sound, count-in and beat for its next change; and the video made again could open over a project chosen before it was ready, or keep that project from opening. Now the panel shows the project's audio (and the stave its tune), and the video made again opens only while its board is still the one open. And a stage of the scaffold chosen on the Sync view gave a stave board the conveyor: that choice reads every style control, and the Result view's had not been shown since the project opened. A stave board now stays its sheet. The same stale controls reset a card board's whole style (its presentation, its next tiles and its sizes) when a stage is chosen there; that is not the stave's, so it is to be recorded and fixed in a PR of its own.
    - Writing on an old board of stave cards in Notation's Create makes its music the stave's at once, so it is shown as its sheet only, as a stave board, before its video is made again; the review rated this low, and it is left as it is.
    - The stave cards and pitch cards are no longer a pair: Notation's Create has no tray, and the pitch cards' maker opens on its own.
  - How it differs from the owner's decision of 17 December ("Notation, like a stripped-back Sibelius"), put to the owner with its storyboard:
    - five keys, not C only, since the owner asked for the key's colours;
    - notes of 1 to 4 beats (crotchet to semibreve, the dotted minim included) and one-beat rests, so no quavers or dotted crotchets yet (a quaver needs a box half a beat wide);
    - the tune is heard in its video, not as it is written;
    - printing is the PDF.
  - Board PDFs print at their size (#106; KD101, KD102). The owner measured fresh Rhythm and Pitch boards and one- and two-page scores at 373 × 528 mm a page: A4 on screen, but much bigger to the printer. Both PDF exporters gave the PDF library the board's pixels as its paper, in a unit of 4/3 of a point, and turned the paper of a wide page rather than its picture.
    - The paper now follows where a page came from, never its pixels (`src/runtime/paper.ts`). A board made in the app is a page of A4 in its own orientation, its picture as large as the paper allows and in the middle, so it prints at its size at Actual size: Rhythm, Pitch, both pages of a two-page score and the Create Symbol Board each measure 595.28 × 841.89 points in the downloaded file.
    - An uploaded board keeps its own paper. A PDF page is its own size (an A4 page to within half a point), so a wide slide stays wide and whole. A picture prints at 96 pixels to the inch, which makes most pictures larger than A4; whether pictures should be fitted onto A4 instead is put to the owner.
    - The pictures' resolution, margins, notation and colours are unchanged, and so are the board images ZIP and the videos. An uploaded board reaches the board PDF only on a Create page today: its project file is opened there and the board dropped back.
    - Printing at 100% was simulated on a computer (`pdftocairo`), not tried in a print dialog.
  - A board opened from its file on a Create page plays its own song (#107; KD100). The owner asked for the reopen check before more Notation features: two different card boards, B opened over A in the same session. From B's package everything was B's. From B's project file, B came back with its own pictures, cues and tempo, but played A's song, and its Full and Backing videos had A's tracks at A's length (the Full video's sound matched A's track, correlation 0.99, not B's, 0.22). The load report told the teacher to add the songs at the Upload step, which a Create page does not have. A board saved before its video was made took A's tracks, and saved again named them as its own. Opening a project decoded whatever song the page held, and on a Create page that is the last board's.
    - Now a song held on a Create page is kept only where it is the opened board's own recording (the same content); any other is let go and the players emptied, so the maker makes the board's tracks again, as it does when a board is opened in a new page. A package's own tracks are used as before. See Song's own page is unchanged: a song chosen at its Upload step is the person's, and stays.
    - A board opened on another area's Create page, or one whose cards no longer match its music, now opens with no song rather than the last board's; the Audio panel says why.
    - Seen while testing it, and left as they are: a See Song project opened on a Create page is told to add its songs at the Upload step, which that page does not have; and a board saved from its board of cards and opened again warns of untimed cues on its next save, where a fresh board does not.
- **The owner's phrase brief of 20 December** ("See Song — Unified Musical Phrase Architecture": "Four environments. One musical language. No compulsory workflow."). Its Phase 0 audit and Phase 1, **Practise the rhythm** on Notation's Create, are built in one PR, which keeps the owner's supplied first version of the view and closes its gaps (`docs/phrase-handoff.md`).
  - A read-only view of the whole tune's rhythm over the stave: each beat struck, held or resting, bar by bar; Rhythm's sounds and count-in, a held note heard for as long as it lasts and a rest silent; each beat lit as it is heard; a steady beat for the view only; and back to the stave as it was, its spelling, blue box and Undo included. No project field, format or migration changes, and Rhythm opens on its own as before.
  - Rhythm's cards are not used: neither set can draw a tune that has a rest and a long note, no card is 3 beats long, and none shows a barline or a tie.
  - Tested in Chromium on Linux, in the browser suite and on a local production build. Not tried on a real device or with a screen reader, so a speaker's own delay is not measured.
  - Phases 2 to 7 are the brief's roadmap, not built. `docs/phrase-handoff.md` records their constraints: stable event ids before any editable transfer (the stave numbers its events by position), and Adapt keeps lineage while Detach drops it, which is the owner's decision in Phase 2. Where Phase 2 goes in the order below is the owner's call.
- **One app, four sections (21 December).** At the owner's request the whole app was audited for how its sections work as one, and the route to one app written down, each section still standing on its own: `docs/cohesion.md`.
  - The verdict: one shell, three dialects of music. The sections share their file, loader and video path, not a tune: a rhythm, a tune and the stave each hold music their own way, the converters run one way, and the player draws cards, never music.
  - The route: A, one tune seen together (the three-lane video); B, joined on the surface; C, the same tune from each section; D, music that says what it does not know; E, a tune taken into another section; F, beats inside a beat on the stave; G, words join the tune; H, practice from your own tune. D carries only what E needs: the brief allows a saved field only when a route and its editors can use it, so lengths inside a beat come with F and words with G.
  - The owner chose A first, in two layouts (rows and a grid), with each bell showing its note's scale point in the tune's key ("do is just scale point 1, never only C"), and corrected the record: three beats is a minim tied to a crotchet, so no 3-beat card is needed.
  - On `main` since 21 December: a note's length chosen by the note itself (#110), and rests that fill the bar (#111, which reached `main` through #112).
- **Done from 17 to 19 December (this stage):**
  - B3's second part, exports one at a time, undisturbed, and recovering from failures (#102, then #103 for KD95 and KD96; KD29 to KD31, KD51, and KD90 to KD96, found while building it). While an export runs, or waits under its overlay for its audio, everything behind the overlay is inert and the focus is on it: no key, click or script reaches the project or starts a second export, the video renders the stage previewed as it starts, and once it ends every button is as it was and the focus is back on the button that asked (B3.4, B3.6). The sync-issues warning is a dialog (KD51). Each fault B3.5 lists was made to happen on purpose against `main`, and four did not end cleanly (KD90 to KD93): a recording went on while See Song was hidden and offered a video that stood still, the progressive video could leave its render screen up for good or come out silent, and a recording that failed partway closed its sound twice. Now an export that fails says why in See Song's own dialog, offers nothing partial, and leaves the page and the project as it found them; a retry makes a whole video. Testing B3.6 found that a double click saved twice (KD94). The record of Safari's encoder faults led to KD95: a video made frame by frame waited for good on an encoder that stopped making frames, and Cancel did not end the wait; now Cancel ends it at once, and after ten seconds of nothing the video is recorded as it plays instead (only time See Song is running and not hidden counts, so a computer asleep or a tab left behind does not use them up). Mutation testing B3.5's tests found KD96: Cancel pressed while the practice videos were packed into one ZIP file still offered it, with a note that it was saved; now nothing is offered or said once Cancel is pressed. The render screen's progress and every note after it reach a screen reader (B3.9). Two differences from the plan were put to the owner, built as proposed, and listed in #102's description, which the owner merged: when the frame-by-frame encoder fails the video is still recorded as it plays, and nothing is said unless no way is left (commit 7 said every failure is stated); and a failure is told in See Song's own dialog, not the browser's pop-up. Also recorded here: a save does not lock the page, only an export does; exports no longer write `scaffold.exportMode` into the project (nothing read it, and a failed practice-video export changed the project through it); a recording stops as soon as See Song is hidden, not after a long spell. **Not covered, and recorded:** the device's reduce-animation setting changed during an export redraws the preview under the overlay; the file is not touched (the frame-by-frame way draws and takes each frame in one task, and the recorded way draws each frame again before it is shown), which was worked out from the code, not tested. The sound encoders' finish and a recorder whose stop never comes are not watched as the video encoder now is; neither is known to stall. The packing of the practice videos cannot be stopped partway: after Cancel it runs to its end and what it made is let go.
  - The automated code review's fifteen findings on #87 to #100 answered (#101). Nine held, were recorded as KD81 to KD89 with failing tests, and are fixed, one commit each: Undo and Redo of Add tile and Add page leave the board on a page that is there with only tiles that are there selected; a project whose song cannot be read shows no waveform; a made board's round loop and canon marks go with their cards when its audio is made again; Save all does not write a package too large to open again and offers the project on its own; an SVG board comes back from its package; a leader singing on alone is seen singing its ending; the save note and the board note stack; music that does not suit its cards is left out and said, not a failed load; and a package checked without the browser's own hash lets the page answer and its Cancel work. Five had been fixed already, and one did not hold. **The owner's to decide:** whether a canon's leader ending should count towards the video's length. Release 0 recorded that it does not (C11), and that stays until the owner says otherwise.
  - The load report (#98 and #100; the owner's review of 18 December, item 1, and the owner's retests of 19 December, when a project without its audio and one with an unreadable cue time both said "loaded successfully"). Opening a project or a package ends with a dialog: Restored (how many cues there are and how many are timed, then the pictures and tracks that came back), Repaired (every repair the file needed, each saying first what it changed, in the owner's words: "Cue 2 is now untimed: its recorded timing could not be read."), Missing (each thing not back, by name, with how to bring it back) and Notes. Tracks held are checked by content: another project's tracks play but are not counted as back, and the project's own are listed to add. Matching a board reads one file at a time, skips one it cannot read, and can be cancelled. Fixes KD75 to KD80. Two limits, recorded here: a track cannot be added to a project once it is open, so the report says to reload See Song, add the track at the Upload step and open the project again (a way to add it in place could follow); and the report says "cue" where the rest of the app still labels the same place "Tile 3" (the Sync list, the round loop, the canon's tap hints), which is the owner's call.
  - Pitch's wrong answers shaded by distance (#99; the owner, 19 December: "the further away they are from being correct denotes the shade, more than 2 steps away it's grey transparent"). The pupil's card still lies over the right one, see-through, at its own step; a step off it is muted, two steps paler and fainter, three or more grey and fainter still. The right card is unchanged, nothing is tinted, and each slot's label says how far off and which way.
  - The Sync view's recording cue says just Now and Next (#97; the owner, 19 December: "Simplify the words to Now, Next.").
  - Two undo defects found reviewing B3's first part, fixed (#94; KD72, KD73). A run of nudges is an undo step holding only the nudges: the project as the last nudge left it, kept as soon as another edit takes a step, another tile is nudged, or Undo or Redo is pressed. Before, an edit made within 0.4 s of a nudge went into the nudges' step, an edit under way when the nudges paused went in half done, and two tiles' runs were one step. Undo and Redo now move the timing correction slider and its number with the correction they put back.
  - MP4 download (#93): the owner's third review point. Videos are MP4 (H.264, AAC) wherever the browser encodes both, WebM elsewhere, and the note after a save names the format.
  - B3's first part, editing keeps what was recorded (#92; KD10, KD15, KD16, KD18 to KD22, KD39, KD41, KD42, KD50, and KD70, found while building it). Every Sync and Result edit is an undo step: a run of nudges is one, a timeline drag or a slider one as it is let go; before, those edits took none, so one Undo went back past them and past the edit before. Undo and Redo are off while a recording runs, and a recording left for another view is one step. Recording again asks first, and Undo brings the old timings back. Keys go to an open dialog or the focused control. A tile's start stays inside its bounds. The round loop follows its steps through Auto and Clear (page), or is cleared when its first or last step goes. Undo moves the sensitivity slider with its tiles; re-detecting drops the selection. Built differently from the plan in one way, recorded here: the loop is still held as positions in the order and moved with its steps when steps are removed, not held as occurrence ids (commit 8 said ids); the outcome is the plan's clamp-or-clear rule.
  - A double-click on the See Song logo goes back to the start menu (#91; asked for by the owner on 18 December). From See Song and Create there was no way back but the browser's own. A single click does nothing; Enter works from the keyboard; with work open it asks first, as Start Over does.
  - Save all, the package (#90; slice A+, the owner's "Save Package", after the live check's three fixes). One `.seesong` file holds the project and every file it was made from, byte for byte; Load opens it, or a project file, by what it holds. Criteria: A+.1, a package opened in a fresh browser with nothing else draws the same pixels and exports the same sound and frame count, for `multipage-repeats`, `image-board` and the four-note warm-up; A+.2, its assets are the originals byte for byte, and saved again it is the same package; A+.3, one changed byte or any wrong entry refuses it whole, naming the entry, and nothing changes; A+.4, the project file is unchanged and is what the package holds; A+.5, limits at their value and one byte over, and save 0.52 s, open 1.06 s, 330 MB on the largest project, in the benchmark; A+.6, opened by content; A+.7, each older build refuses a package and changes nothing; A+.8, reserved entries kept. Built differently from the plan, and recorded in `docs/project-format.md` section 9: the ZIP is the app's own code (JSZip cannot make the reader's checks); the button is "Save all"; a file that is not a package is read as a project file, so the messages people know stay.
  - Round and canon cards stay inside their lanes (#89; the owner's live check, item 3; KD67, split from KD28): each lane's row is sized to the lane, its tallest card filling 88% of it, so the pictures in lanes are about 15% smaller. Checking the unison ending with it found KD68 (a voice whose phrase did not cover the loop stayed on its own last tile through its ending), fixed with it. KD28's other part, the faded cards' size, is the owner's to decide.
  - Undo for every edit, the first one too (#88; the owner's live check, item 2; B3's undo coverage, brought forward; KD38, KD40, and KD01 with them). A new project's history begins with the project; Define-view edits, a recording and Finish each take their own snapshot; Save is there from the start, in board mode too, whose format file is now committed. Still open in B3 then: KD39, KD41, KD42 (fixed since, in #92).
  - Boards keep their tune (#87; the owner's live check, second fix; format 0.2.1). A board's project keeps the music it was made with, under `resources`: the tune as a rhythm or pitch definition (tempo, count-in, key, each card in reading order) and how it was played (instrument or pitched sound, the beat). Opened again where its cards are made, its Audio panel shows that and its songs are made again, byte for byte; from there it can be re-timed or moved to another key, as this plan asked. Built differently from the plan in one way, and recorded here: there is no `occurrence.music` yet. A made board's tiles in reading order are its events in order, which is all reopening needs; a link from each step to its event waits for the first feature that needs one (the Notation editor, or practice versions). Older builds: a 0.2.0 build opens a 0.2.1 file and drops `resources` if it saves again (`npm run compat-check`, now with that build).
  - A video or a save asked for straight after a change on a made board's Audio panel waits for the new audio, under the export overlay ("Making the audio again…"); Cancel drops it. Before, it was made from the project as it was, at the old tempo (#86; the owner's live check, first fix).
  - Pitch heard in any key (#68).
  - Create's pitch cards, with the stave notes always black, because do is scale point 1, not C (#69).
  - Write the tune keeping the pupil's notes, see-through over the right ones (#70).
  - The staircase for Pitch's aural perception and dictation; a wrong tune keeps the pupil's cards, see-through (#71).
  - The accessibility batch: the canon picker's text can be read (KD54), and zooming in enlarges the Define board at desktop widths (KD11). It ran beside #71 and the buttons sheet, as it shares no code with either.
  - Solfege tied to no pitch (#73): the stave notes, the stave and pitch cards and their files are filed by pitch (c4 to c5) and heard at their written pitches; a board of bells or hand signs is made in the key the teacher picks in its Audio panel; Pitch's rounds keep one key the teacher picks when the key does not change. No saved file or link named the old ids (a project keeps its pictures, not card names), so there was nothing to map on load.
  - S, the automated part: an export smoke test in Firefox and WebKit (non-blocking, its report uploaded with each browser's file), and `docs/verification/export-devices.md`, which records what is verified and that Safari is not (no device). Both export correctly frame by frame: WebM, the song's length, with sound and moving pictures (judged by Chromium, as Playwright's WebKit cannot play its own file back). Whether Apple's own players open WebM is a risk only a device can settle.
  - Create's card switch (#84): the owner found the "Switch to the … cards" link poor, so the buttons sheet's switch for it was built ahead of the rest of the sheet. It names both kinds (Fruit characters | Syllables, Bells | Hand signs, and Stave cards | Pitch cards until #105 made Notation's Create the stave), with the one on show marked. The rest of the sheet still waits for the owner's sign-off.
  - The count-in for a short rhythm (#83), as the owner asked on 18 December: where the four-beat count-in is longer than the pattern after it (Echo it back's two-beat level, the rhythm listening rounds), four woodblock knocks with a big 1 (yellow) and 2 (orange) on the last two, then the pattern; longer patterns keep their clicks, unchanged to the sample.
  - S, what it then found (#81, #82). CI's runners became too slow for the frame-by-frame encoder, so the app recorded as it plays, and that failed in both browsers. The fixes:
    - the recorder is asked for formats that name the sound's codec, which Firefox needs (KD63);
    - a recording that cannot start says so and lets go of what it took (KD64);
    - a recording whose sound will not start stops rather than waiting for good (KD65);
    - a video that cannot be recorded is made frame by frame (KD66).

    The smoke test now takes each way on purpose. CI cannot record in either browser: Firefox's sound never starts there, and Playwright's WebKit has no recorder. So Firefox's recorded video, the way its users take on a slow machine and always for the progressive video, stays unverified until a Firefox computer with sound is tried. The progressive video has no frame-by-frame way yet.
  - Security: pdf.js 3.11 → 6.5.438 (the legacy build, for older tablets), proposed with jsPDF (#75). On the way, npm's audit showed a second flaw that lets a crafted PDF run script, in pdf.js 5.6.83 up to 6.2.108, so 5.x was skipped. The lint now holds pdf.js at 6.2.108 or later, in place of the rule that held every PDF opened with eval switched off (an option pdf.js 6 no longer has). Boards render as before (golden frames byte-identical).
  - B2, second part: sharper drawing (#85; B2.2, B2.3, B2.8 and B2.9 tested). While a video is made, each tile is drawn from a picture made at the size the video shows it: a PDF board's tile drawn again from the PDF (5.9 times the edge detail of before at 1080p), Follow the sheet's page likewise, a tile's own picture made smaller from its original as the browser's image decoder scales it, then copied to the frame pixel for pixel. Built differently from the plan in one way, and recorded here: the plan's size steps became exact sizes, because a picture made at the next step up and scaled down again came out visibly soft; steps remain only for making pictures smaller when they would hold more than the budget (128 MB; the plan said 256 MB, which the benchmark showed is too much to hold for the length of an export). The thin lines that did not grow with the frame now do. pdf.js 6.5 needed a one-line fix in the build (an even-odd fill rule kept from a shape it did not draw). The preview is unchanged, byte for byte.
  - B2, first part (checked against what is built: none of B2 existed; "Keep picture shape", which the owner kept, already had the fit arithmetic, `fitInside`, and B2 uses it):
    - commit 0, the feasibility check for whole PDF pages (`docs/verification/whole-page-feasibility.md`): pdf.js draws the whole sheet, and nothing in the page area moves, but it does not say how big the sheet is. How the app should find it was put to the owner (recommended: look for artwork just beyond the page area);
    - KD52: a tile's own picture keeps its shape at all seven places it is drawn (B2.1), on a white card where it is drawn over the board.
  - B1, the derivative cache (no question for the owner: none of it had been built, and nothing of it differed from what was): each step's picture is a derivative in a bounded cache (`src/images`), under an image key, made once and shared by the steps that show it; the Sync and Result views and the exports hold what they show; undo holds no picture data. Nothing visible changes (golden frames byte-identical). Fixed with it: KD07 (the video picker kept its frames), KD14 (a replaced picture did not reach the video, the Order thumbnail or the mask colour), and KD62, found in this slice (a phone photo on a tile made every undo snapshot about 38 MB). B1.1 to B1.6 are tested; B1.5 measured on `long` by the benchmark: 50 snapshots in 0.88 MB, against 26.8 MB on `main`; the JS heap after them 6.1 MB against 57.9 MB.
  - Reduce animation (1a commits 6 and 6f, as the owner's decisions changed them): one setting for the device, shared by Resources and See Song, and a choice of its own in each video (`styleConfig.reduceAnimation`: device, on or off; the plan's `calmMotion: auto | on | off` under the owner's name). Every See Song mode is calmed (criterion 1a.8, tested frame by frame), the Motion button is fixed (KD44 to KD46), and an export decides it once.
- **The owner's live check (18 December, Chrome, all four areas).** The main workflows work: all six Create makers (12 Full and Backing videos decoded; held notes, the key, the three card-set switches, the PDF, ZIP and manifest), 58 of 58 Resources routes to a playable round (a scored round in all 10 activity types, Read the note to its summary), See Song from a two-page PDF and separate songs through order, cues, a nudge, reopening and resaving, and every display mode and export decoded. The problems were in editing and reusing finished work, and the owner's order for them is:
  1. A made board's audio survives reopening and export, two fixes:
     - a video or a save asked for straight after a change on the Audio panel waits for the new audio (it was made at the old tempo; done in #86);
     - a reopened board keeps its tempo, sound, beat, count-in and key (it came back at 80 beats a minute and Clap): "boards keep their tune", brought forward (done in #87).
  2. The first grid edit can be undone (deleting a detected box before the order was set left Undo disabled): KD38 and KD40, B3's undo coverage, brought forward (done in #88; KD01 with it).
  3. Four-voice canon cards stay in their lanes (the highlighted card's border crossed the dividers): new. By the lane's own sizes every round and canon had it: 6 to 10 pixels over each divider at the preview's size, the same share in a video (KD67, split from KD28; done). The unison ending was checked with it, and one lane was not in unison: a voice whose phrase did not cover the loop stayed on its own last tile (KD68; done). Whether a lane's faded cards should be the highlighted card's size is the owner's decision (KD28).

  Then the Save Package (A+): "first make the same project reopen and export as intended; then make it portable." (Done in #90.) Not checked by the owner: importing a lone PNG or MP3, Safari on a real device, a classroom's speaker delay.
- **The owner's decisions (17 and 18 December), from checking every remaining item of this plan against what is built.** The owner's rule: if this plan has something already done, or different from what was built, ask first.
  - **Keep** the two tiers: start menu → area (Rhythm, Notation, Pitch, See Song) → Resources / Create. Anything new goes inside them.
  - **See Song, still wanted:**
    - reduce animation (the owner's name for calm motion);
    - timing and alignment;
    - teaching marks;
    - practice versions;
    - the ostinato row.
  - **See Song, dropped:**
    - printable observation sheets and word cards;
    - slower speeds and the second songboard;
    - live teaching mode.
  - **Reduce animation:** one setting per device, shared by Resources and See Song. A single See Song video can still be set to reduce animation on its own.
  - **The device's sound delay:** one check, "Check the tap timing", as a large standout button in the start menu's bottom corner. See Song's timing uses the same measurement; there is no click-and-flash clip.
  - **Solfege is never tied to a pitch, anywhere.**
    - The "pitch names with solfege" set is dropped.
    - Do sounds where the key puts it, and the teacher chooses the key.
    - The code and file names stop filing stave notes under solfege names.
  - **Pictures:** "Keep picture shape" stays, and tiles take their picture's shape.
    - Planned: no stretching anywhere (KD52), sharper drawing, and whole PDF pages (KD55) if the feasibility check allows.
    - Dropped: the equal-tile rule and the Fit/Fill dialog.
  - **Still wanted from the old plans:**
    - the Pitch sets: the solfege staircase up and down, and echo three notes, inside Pitch → Resources;
    - boards keep their tune as music, so they can be re-timed or moved to another key later.
  - **Dropped from the old plans:**
    - the two starting stages: new projects keep Picture only, Word only and Blank;
    - `/seesong/` opening the menu: it keeps opening See Song;
    - the library sets (D5 to D7);
    - the real-device matrix: there is no device, so Safari stays unverified.
  - **Notation, like a stripped-back Sibelius:** write a tune, play it back, make a video, print it. Built as Notation's Create on the stave (#105, 20 December); "Done on 20 December" says where it differs.
    - Treble clef and the key of C.
    - 2/4, 3/4 and 4/4.
    - Semibreve to quaver, with rests and dots.
    - Middle C to the C above.
  - **Buttons:** better everywhere, starting from a before-and-after sheet the owner signs off.
  - **Merging:** until 22 December, on green, once a PR's checks passed and its storyboard had been sent. Since the owner's rule of 22 December a merge to `main` is a step that goes live, and waits for the owner's word each time; so does a push after stage B's.
- **The owner's review of 18 December (second message): trust before new features.** Three ways an edit, a load or a file could quietly let a teacher down, and the next teaching feature:
  1. **Loading says exactly what survived:** what was restored, what was repaired and what is missing; matching a board skips an unreadable file and can be cancelled. The owner would have done this before packaging. Packaging had already shipped (#90), and a package opens through the same loader, so the report covers both. **Built (PRs #98 and #100, KD75 to KD80):** the report is a dialog in four parts, every repair is named, tracks are checked by content, and the board match reads one file at a time, with a note, a Cancel, and a file it cannot read skipped and named.
  2. **A round or canon is retested after editing, not only after making it:** delete the entry cue, shorten the order, undo, reopen, export. The app keeps a valid loop or clears it and says so; it never starts a voice in the wrong place. Bundled with the four-voice lane and unison checks. Checked against the code, this found more than the register held: the canon's entries, phrases and ending loop are positions in the line and follow no edit, so deleting a step moves a voice's entry to whichever tile takes its place (KD71, recorded with its test in that PR). **Built (PRs #95 and #96):** every edit takes each mark with its tile, or clears it when its tile is removed, and a note says what was cleared; a voice whose entry was cleared is left out of the preview and the videos until one is picked, and a video's export says so first. Fixing it found KD74: with no order drawn, a tile deleted in the Define view moved the round loop and the canon's marks as well.
  3. **Playback outside See Song:** a Full and Backing pair tried on a classroom Windows computer and an iPad, in the player the teacher uses; if playback is the blocker, a compatible download comes before more export styles. Every export path wrote WebM first (VP9 video, Opus sound). Microsoft recommends MP4 with H.264 video and AAC sound for PowerPoint, though it lists WebM; whether an iPad's own apps open WebM is not known. **The compatible download is built (19 December, PR #93):** every video is an MP4 (H.264, AAC) wherever the browser encodes both, a WebM elsewhere, and a note names the format. The test browsers here encode H.264 but not AAC (Chromium 153 on Linux; per MDN, Firefox and desktop Linux have no AAC encoder). So the MP4 with sound is tested through a stand-in AAC encoder, FFmpeg's, and only the owner's device check can show one made by Windows' or macOS's encoder playing (`docs/verification/export-devices.md`, "The classroom pair").
  4. **The next teaching feature: named versions of the same song:** the same pictures and cue times with the vocals changed (a reduced vocal lead, or the backing only), without cloning or retiming the project. In the owner's words, "the feature I'd put behind the £30 pilot, not another activity type". It is this plan's practice versions (Release 3b's voice level), narrowed and brought forward. It needs the alignment check first (Release 1b). The Backing video already reuses the cue times recorded against the Full song, with no check that the two recordings line up; a reduced vocal mixes the two, which only sounds right when they line up to a few milliseconds.
- **Now, in this order, each its own PR from `main`:**
  1. ~~MP4 download~~ **Done (PR #93):** H.264 video and AAC sound wherever the browser says it can encode both, WebM elsewhere; the note after a save names the format. First, because it is small, so the owner's one device check can try the file teachers will actually get.
  2. ~~Rounds and canons survive editing~~ **Done (PRs #95 and #96, KD71 and KD74):** each mark follows its tile through removals, insertions, reorders and undo; a mark whose tile is gone is cleared, and a note, the canon settings and the video export's warning say so. Tested as the owner described, with the four-voice lane and unison checks.
  3. ~~The load report~~ **Done (PRs #98 and #100, KD75 to KD80):** opening a project or a package says what was restored, what was repaired and what is missing, with how to bring it back; the board match skips an unreadable file and can be cancelled. Tested with the owner's two retest cases: a project without its audio, and one with a cue time that cannot be read.
  4. ~~B3's second part~~ **Done (PRs #102 and #103; KD29 to KD31, KD51, KD90 to KD96):** one export at a time, with nothing behind its overlay reachable; a failure says why, offers nothing partial and leaves the page and the project as it found them; Cancel ends an export whose encoder has stopped, and offers nothing however late it is pressed. B3 is complete.
  5. ~~The reopen check~~ **Done (PR #107, KD100):** two different card boards made, then B opened over A in the same session. From B's package, B's pictures, player, and Full and Backing videos were all B's. From B's project file they were not: B played A's song and its videos had A's tracks, at A's length; and a board saved before its video was made took A's tracks as its own. Now a song held on a Create page is kept only where it is the opened board's own recording, so B's tracks are made again from its music. KD99 (a stage chosen on the Sync view resets a card board's style) follows it.
  6. **The three-lane video** (stage A of `docs/cohesion.md`, at the owner's direction on 21 December): a tune written on the stave shown as one video in three lanes, its rhythm on syllable cards, the stave with the beat lit, and its bells, in rows or in a grid. With it, KD99, since lanes make a stave board's style a real choice. **Done (PR #113, after the rests of PR #112; 21 December):** two styles, Lanes and Lanes grid, offered on the Result view for a tune written on the stave with its cues as Notation made them; the saved format is unchanged (an older build shows the video as its sheet); KD99 recorded and fixed. What was tested, and what is still open, is in `docs/cohesion.md`, "Stage A: as built". The defaults listed there still wait for the owner's word.
  7. **The route's next two stages** (`docs/cohesion.md`):
     - **Stage B, joined on the surface: built, up as a draft on the owner's word (22 December), and on `main` since 23 December (#114).** A way back that can be seen on See Song and on every Create page, and across to the section's Resources; Create linked from each section's Resources; each Create page named in its tab, over its board and in its own guide; one table of sound levels for the activities and for Create's videos. Three ways of losing work or one's place were found on the way and fixed (KD103, KD104, KD105). No saved format changed. The owner answered its open points on 22 December: the word list is approved whole, the woodblock is for rhythm and a count-in and never for a tune, and the pitch cards' Create page stays, linked from Pitch as "Written note cards". What was tested, and what is still open, is in `docs/cohesion.md`, "Stage B: as built"; the answers are in "The owner's answers of 22 December 2026".
     - **Between them, from the owner's answers of 22 December: the follow-ups to stage B (#115) and the lanes' held and tied notes (#116). On `main` since 23 December.** The follow-ups: the approved words, the way back to the work by the keyboard, the stave's keys from the stave alone, and KD106 (Fill emptied a board of cards). The lanes: the ring stays on the card a note is struck on, a card that only goes on is paler and in dashes, one bell a note, and a stage covers what it hides in every lane and draws a note only up to there (KD107). KD108, the same on the sheet, is recorded for See Song's side. Both are in `docs/cohesion.md`, "as built".
     - **Stage C, put next by the owner on 22 December:** Practise the pitch from Notation, See it on the stave from the bells boards that can be shown so, and lanes for those boards. Read-only, each section still working alone, no music invented and no needless change to the saved format.
       - **Its first part is built, and on `main` since 23 December (#118):** Practise the pitch, on Notation's Create. The tune's pitches in a row, each its bell with its written pitch, played at their own pitches a beat each; nothing saved differently (`docs/cohesion.md`, "Stage C: as built so far").
       - **The other two are built, and on `main` since 23 December (#123):** See it on the stave, beside Key in the Audio panel of a board made in Pitch's Create (bells, hand signs or written note cards), and Lanes and Lanes grid for a board of bells. A board has no bars, so neither draws a time signature or a bar line, and a held note is cut and tied only where a line ends. In B flat, C, D and F; in the other four keys the page says why not, and draws nothing in a nearer key. Read-only, and nothing saved differently (`docs/cohesion.md`, "Stage C, parts 2 and 3").
       - **What they waited on, found in the first part:** a bells board has no metre anyone chose, so the stave and the lanes must first be drawn without bar lines.
     - **Pentatonic scales, asked for by the owner on 22 December (two words; where and in what order are this build's choices, for the owner to change):** Pitch's and Notation's levels on the pentatonic scale are built, and on `main` since 23 December (#119). A Scale choice on an activity's levels; the levels with no fa and no ti shared, then the pentatonic scale, then with the high do; said in the address, kept on the device; the whole scale's levels, links and best scores unchanged (`docs/cohesion.md`, "Pentatonic scales: as built so far"). With them, a Pentatonic box on Pitch's Create: fa and ti (F and B of the written notes) put away from the tray, each leaving its place empty; a card already on the board stays. Notation's Create has no such choice yet.
     - **Found on the way and fixed, on `main` since 23 December (#120; KD109):** what a board of cards says when a press changes nothing in sight is now shown as well as read out: Make my video on an empty board, a card pressed on a full page. A notice over the foot of the board, with no clock, taken away by the next press or key (`docs/cohesion.md`, "What a board of cards says, in sight").
     - **Asked on 22 December, drawn by the owner and built; on `main` since 23 December (#121):** every Create page of cards is laid out as the drawing has it. The page's name, the kinds of card and the note's length stand in the bar; under it the tray, a strip with the pages and Make my video, then the page down to the foot of the stage; the side tools in one column where nine fit at 44 px. The page has 384 px of a 720 px window where it had 269, and each thing has a second place where a window has not the room. A window too short for it all scrolls its column, where Make my video was out of reach before (KD111, fixed with it) (`docs/cohesion.md`, "Create: the page laid out as the owner drew it"). Recorded on the way for See Song's side (KD110; noted before, in #115): the Delete side tool stopped being a picture card once a card was selected. See Song's side has since mended it, and the mark came off this layout's test where the two pieces of work met.
     - **Asked on 22 December on a lanes frame, and built; on `main` since 23 December (#122):** every card in the lanes has round corners on its picture, nested in the white card's own; a bell's length and a stage's cover inside them; no card's file changed. The 22 lanes golden frames changed with it. In the page itself the cards were round already. The board's page, See Song's six other video styles and a round's or a canon's lanes still draw a tile's picture with square corners: See Song's drawing, listed for its side (`docs/cohesion.md`, "The lanes: every card's picture has round corners").
  8. (Both built on See Song's side, and on `main` since 23 December: see below.) Track alignment (Release 1b's check: offset, drift, confidence, manual correction), then named versions: Full, Reduced vocal (with a level) and Backing only, saved in the project and each exported by name. A reduced vocal is made from recordings that belong together, never from a blend of unrelated tracks (the owner, 22 December). Track alignment also comes before stage G's recording part. The route's stages D to H follow in their order.
  9. From the queue, after those: whole PDF pages (KD55, decided on 22 December as above); cards of one size within a round's or a canon's lanes (KD28, below); a canon's video keeping the leader's whole ending loop, with its time and the sound's tail made plain (C11). These three are built on See Song's side too, and on `main` since 23 December (below). Buttons still waits for the owner's ticks on the sheet, sent again on 22 December drawn from the build as it is. The owner brought Notation's Create on the stave forward (#105). What remains of the Notation editor is stage F, whose scope the owner set on 22 December: quavers and dotted crotchets when exact timing supports them, an optional sound as a note is written, and a separate Play tune control; a correctly sized, legible A4 PDF counts as print. The Pitch sets come after named versions: no new activity type before it.
  10. Releases 1b (the rest), 2, 3a and 3b (the rest), then 6.
- **Open defects no slice covered:**
  - KD02 (the audio-card swap) and KD24 and KD25 (the latency slider) go with Release 1b. They are fixed with track alignment, on `main` since 23 December (below).
  - KD23, KD26 and KD27 go with Release 2. They are mended on See Song's side, on `main` since 23 December (below).
  - KD29 to KD31 and KD51 were fixed in B3's second part (#102), KD07 in B1, KD01 with the undo coverage. KD28 is decided (the owner, 22 December): cards of one size within a round's or a canon's lanes, spaced in proportion, the focus plain and no picture stretched. It is built on See Song's side, on `main` since 23 December (below).
- **See Song's side: on `main` since 23 December 2026 (pull request #117; the figures are that work's own).** It was put together with the work above on one branch (#127), and the two were proved as one: lint, the unit tests, the whole browser suite, and the check that older builds open the files this one saves. They landed together. Of the fourteen defects that were open on `main` before, thirteen are mended; with what both sides found on the way, eight are open now (KD09, KD108 and KD130 to KD135).
  - **Track alignment** (item 8's first half; Release 1b's commits 3, 4, 4f and 1f). Rows 1b.6, 1b.8 and 1b.10 pass. Row 1b.9 passes on the frame-by-frame path; recorded as it plays, it is shown moved, not to the millisecond. Row 1b.7 is 1.93 s against 3 s on a machine of the bench machine's description. KD02, KD24 and KD25 are fixed (pending release). Not started: equipment latency and the timing clip (Release 1b's commits 1 and 2).
  - **Named versions** (item 8's second half): Full, Reduced vocal (with a level) and Backing only, saved in the project and each exported by name. Not built: a Reduced vocal of the practice videos; more than one Reduced vocal; the preview playing a version.
  - **Whole PDF pages** (KD55), by the first of the three ways: looking for artwork round the page. It asks when Start is pressed, not at upload: a departure from the plan's wording, for the owner to accept or turn back. Not built: a choice page by page; turning a project already made into a whole-sheet one; reading the sheet's true size from the file itself.
  - **One card size within a round's or a canon's lanes** (KD28). New and open from it: KD130 (the highlighted card's size outside lanes) and KD131 (a lane's label on its voice's colour is under 4.5 to 1 on three of the four).
  - **A canon's video keeps the leader's whole ending,** and the page says how long a video will be before it is made. New and open from it: KD132 (a round's video does not wait for its last voice) and KD133 (the preview stops where the sound ends).
  - **Other defects.** Fixed (pending release): KD05, KD06, KD08, KD17, KD23, KD26, KD27, KD69, KD110 and KD136. Open, with their reasons: KD09 (its causes measured; it needs a redesign), KD134 and KD135 (each waited for work that is on `main` since 23 December, so both can now be mended; KD135 first needs a Create page's words for the report, which are this plan's side to add). KD108 is still open, and is See Song's to mend; its row and its test are on `main` now. KD117, found on 28 December, is See Song's too: a tune saved on the stave opens again with a report that its pictures are missing and that its audio is being made, and neither is so (its row and two tests are in the same draft as this line).
  - **The saved format takes three steps,** each written only by a project that holds what it adds: 0.2.2 (a track correction), 0.2.3 (the named versions) and 0.2.4 (a whole-sheet page's box). A project with none of them is still saved as 0.2.1. The alignment work reached `main` in the merge `41015b7`, together with the two steps after it. What `test/compat-refs.json` should list for it, and the check learning that one build can write more than one format, are See Song's side to settle.
  - **The evaluation and device kit:** an example made by this repository's code, a preparation-time protocol, and the checks only a device can make. Outstanding, and the owner's: real recordings; listening; classroom playback on Windows and iPad; a real phone and tablet; Safari; a screen reader; a lone PNG and a lone MP3; the classroom speaker's delay; a first run of the protocol.

## The map

```
 SLICE  BUILT ONCE                                                       WHAT IS SEEN
 ─────────────────────────────────────────────────────────────────────────────────────────────
  0     merge #41 → #42 → #40 ──────────────────────────────────────▶   nothing new
  │
  A     canonical model · ids · hashes · asset store · transactional ─▶   reopened work has its pictures and
  │     loader · page reader · compat-check · canonical comparison       cues; a bad file cannot corrupt the
  │                                                                      open project; Finish keeps timings
  A+    self-contained package over the same model ───────────────────▶   a finished project moves device
  │                                                                      without its original files
  S     export smoke in Firefox/WebKit (CI) + real-device protocol ───▶   nothing (runs beside A+)
  │
  B1    derivative cache over the asset store · image keys ───────────▶   nothing (frames identical)
  │
  B2    feasibility check → fit maths · sharp drawing · whole pages ──▶   pictures stay true and sharp
  │
  B3    undo · save · timings kept · export lock and recovery ────────▶   editing and exporting are safe
  │
  C     tokens · /seesong/ · start-menu shell (flag) ─────────────────▶   nothing (menu hidden behind a flag)
  │
  D     rhythm definitions · synth · the owner's cards · compiler ────▶   Rhythm sets (at /?menu)
  │
  E     pitch definitions · same compiler · the owner's notes ────────▶   Pitch: solfege, letters, singing (at /?menu)
  │
  F     real-device export gate → flip the flag ──────────────────────▶   the start menu opens the website
  │
  G     remaining approved engine plan (docs/plan.md) ────────────────▶   calm motion · sheets · timing ·
  │                                                                      marks · timeline · versions · speed
  H     needs timeline (3a) and teaching marks (Release 2) ───────────▶   Notation: the staff, builders
```

**Lanes that can run in parallel** (safe because they share no files or formats, so there is no conflict and nothing is built twice):
- **S beside A+.** CI configuration, one test and one document.
- **Accessibility batch (KD11, KD54)** after slice 0: DOM and CSS only; before C moves the tokens.
- **The art gate for D and E is mostly closed by the pictures the owner supplied:** the three menu pictures, an overview sheet of the three areas, seven rhythm cards (Beet, Cherry, Pineapple, Avocado, Shh, ta-a and the dotted pair ta ka) and eight Pitch bell cards (do, re, mi, fa, sol, la, ti and a crowned high do). Not yet supplied: the plain rhythm cards ta, ta di, ta ki da, ta ki and ta ka di mi. The owner has said that no third-party material was an input to any of them and that the site needs no credit for how they were made (the credit for the syllables, decision 11, is separate and still open); the licence is still the owner's to state, so the provenance records say "owner to state".
- **Gate questions to the owner** (the "Style" button; the words under See Song; the licence of the pictures; the credit wording for the syllables) at any time. The tile order is answered: Rhythm, Notation, Pitch, See Song.
- **Not parallel:** anything that changes the save format (A, A+, B2's optional fields, D/E definitions) and anything that edits `index.html` styles (B2 dialog, C, #40 to #42).

## Shared engine interfaces

The extraction creates reusable layers, not a set of relocated functions. Rhythm, Pitch and Notation call the same interfaces as See Song.

| Layer | Home | Responsibility | Built in |
|---|---|---|---|
| 1 Serializable project definition | `src/project/model.ts`, `parse.ts`, `migrate.ts`, `serialize.ts`, `canonical.ts`, `ids.ts` | the canonical versioned model, ids, validation, migration, canonical form | A |
| 2 Musical resource definitions | `src/music/` | semantic definitions, versioned and validated; occurrences refer to them by id | D (rhythm), E (pitch) |
| 3 Asset registration and resolution | `src/assets/` | content-hash ids for PDFs, image boards, pictures and both audio tracks; an `AssetStore` that holds originals unaltered; provenance records | A |
| 4 Runtime decoding | `src/runtime/`, `src/images/` | PDF page readers (with a box argument), image and audio decoders, the bounded derivative cache. Derivatives only; originals are never touched | A (readers), B1 (cache) |
| 5 Project loading and application | `src/project/load.ts`, `package.ts` | parse, validate, migrate, resolve assets, build a candidate, commit through a `ProjectHost`; JSON and package readers and writers | A, A+ |
| 6 Rendering and export | `src/render.ts`, `src/images/draw`; later `src/draw/`, `src/timeline/` | draw and encode from a project snapshot | exists; B2, G extend |
| 7 Workspace controls | `index.tsx` (See Song), `src/hub/`, Rhythm, Pitch and Notation pages | DOM only; each implements `ProjectHost` | exists; C to E add |

Rules:
1. Imports point downward. `scripts/check-repo.mjs` fails the build if `src/project/` or `src/assets/` name a browser global, if `src/runtime/` names `document` or `window`, or if any of them imports `index.tsx`, `src/ui/` or `src/testing/`.
2. Every consumer (See Song, Rhythm, Pitch, Notation, tests, builders) calls `loadProject(source, store, host)`. None clicks a file input, calls `handleFiles`, or reproduces the upload screen.
3. The See Song host is a thin adapter between the canonical model and `appState` in `index.tsx`. Everything else in `index.tsx` stays where it is (no unrelated restructuring); a function moves only after a test pins its behaviour.
4. Originals live in the asset store and are never altered. Anything resized, cropped or re-encoded is a derivative: rebuilt on demand, bounded by the memory budget, discarded under pressure.
5. Musical meaning lives in layer 2. A project may reference a definition (`occurrence.music = {definition, event}`); it never replaces it.

## Build once, reuse everywhere

A block is built in the first PR that needs it, and no earlier. Later PRs only call it.

| Block | Built in | Reused by | Avoids |
|---|---|---|---|
| Canonical model, ids, validation, `migrate`, `serialize` (`src/project/`) | A | file load, packages, built-in sets, tests' `loadProject`, every later format step (0.2.1 timing, 0.3.0 marks, 0.4.0 versions) | three loaders; timings kept by position |
| Asset ids and `AssetStore` (`src/assets/`), SHA-256 | A | loader, package, derivative cache, sets, both audio tracks, Release 2 pictures, Release 4 second board, Release 1b track-swap detection | per-feature file handling |
| PDF page reader with a `box` argument, source ids `pdf:<hash>:<page>:<box>` | A | reopening; B2 whole pages; Release 4 | a second PDF path |
| Canonical comparison and `compat-check` | A | migration suite, packages, sets, every later format step | ad hoc round-trip asserts |
| Package reader and writer (`src/project/package.ts`) | A+ | See Song Save and Open, sets, builders | per-area export code |
| Derivative cache and image keys (`src/images/cache.ts`) | B1 | drawing, fit, undo memory, sets, Release 2 | per-feature image handling |
| `renderTile`, `fitRect`, `drawPicture`, one fit dialog | B2 | the seven stretching draw sites; Release 2 "new picture"; Release 4 pairing; sets | seven stretch sites and two upload dialogs |
| Undo coverage, export lock and recovery (`index.tsx`) | B3 | every workspace's exports | each area guarding exports itself |
| Tokens and fonts (`src/ui/tokens.css`), `openApp` default, art kit and provenance check | C | app, hub, library pages; calm motion | two copies of about 150 lines of CSS |
| `src/audio/synth` and `wav` (shared `.mjs` with `.d.mts`) | D | Rhythm, Pitch, Release 1b timing clip, the fixture generator | three synthesisers |
| `src/music/` definitions: rhythm in D, pitch in E | D, E | set compiler, builders, regeneration, transposition | music hidden inside generated projects |
| Set compiler `src/teach/compile.ts` (definition → model + assets → `loadProject`) | D | Rhythm, Pitch, Notation, the four-note warm-up, builders | rebuilding it for builders |
| Staff engraver (pure SVG) | H | Notation, builders | |
| Snapshot and timeline compiler (Release 3a) | G | practice versions, builders | |

## Brought forward from `docs/plan.md`

`docs/plan.md` stays the specification. These items now ship earlier, in the slice shown, and are not implemented again in their original release. Slice A's commit 1 adds a one-line pointer under each affected release.

| Specification item | Now built in | Note |
|---|---|---|
| 1a commit 0: `src/project.ts` (`serialize`, `migrate`), `compat-check` | A | extended to the canonical model; `src/project.ts` becomes the directory `src/project/` |
| 1a 0f: loading fixes (KD32, 34, 35, 53) | A | |
| 1a 1: source registry, `renderPage` | A (asset store, page reader); B1 (derivative cache); B2 (`renderTile`) | split so each piece is built once |
| 1a 2, 2f, 3, 3f: cache connected, releases, image keys, KD14 | B1 | |
| 1a 4, 4f: pictures restored on reopen (KD36), undecodable picture (KD33) | A | |
| 1a 5, 5f: sharper drawing, one tile size, fit (KD52) | B2 | |
| 1a 6, 6f: calm motion, motion and contrast buttons (KD44 to 48) | G, first item | unchanged |
| 1a 7, 7f, 7g: undo coverage, starting snapshot, save in board mode, bounds, recording safety (KD19 to 22, 38, 40 to 42) | B3 | |
| 1a 7h: KD13 Finish keeps timings; KD39 undo restores the slider | KD13 in A; KD39 in B3 | split |
| 1a 8, 8f: export lock, keys and focus (KD18, 50, 51) | B3 | the lock excludes edits; Release 3a's snapshot later isolates by construction |
| 1a 9 to 12: jsPDF, sheets, default stages, changelog | G | unchanged |
| Acceptance 1a.1 to 1a.3, 1a.5, 1a.6 | B1 (1a.3 completes in B2) | |
| Acceptance 1a.4, 1a.17 | B2 | |
| Acceptance 1a.7, 1a.10, 1a.15 | A | |
| Acceptance 1a.9, 1a.11 | B3 | |
| Acceptance 1a.8, 1a.12 to 1a.14, 1a.16 | G | |
| Release 3a `createSnapshot` and the draw-path move | G | not built in B3 |
| Release 1b alignment | G | uses the audio hashes recorded in A |
| **New, not in `docs/plan.md`** | A+ package; recovery from failed or interrupted exports (B3); semantic musical definitions (D, E); provenance manifest (C); real-device export gate (F); KD55 feasibility check (B2) | |

## Order, and why

| Slice | Size | Why here |
|---|---|---|
| **0** Merge the interface PRs | S | Finished, independent of everything below, and they touch files later slices also touch. |
| **A** Reopen, adapt and preserve | XL | Stated priority. Defines the model, ids, hashes, asset store, loader and page reader that A+, B1 to B3 and the new areas all use. Changes nothing visible except that work reopens correctly. Cut point after commit 6 if review needs a smaller PR. |
| **A+** Complete portability | M | Needs A's model and store. Makes video reconstruction (KD03 to 05, 09) a legacy path. |
| **S** Cross-browser export verification | S | CI plus a protocol; can run beside A+. |
| **B1** Derivative cache, image keys | M | Invisible, proved by identical frames; before B2 so B2's visible changes review on their own. |
| **B2** Pictures that stay true | L | Needs A (page reader), B1 (cache). The only slice that rewrites golden frames. Starts with a feasibility check. |
| **B3** Safe editing, export isolation | L | Needs ids (A) so timings follow occurrences, the cache (B1) for undo memory, the fit (B2) for picture undo. Before C so resource creation in all the new areas starts on a safe editor. |
| **C** Start-menu shell | M | Before D so set tests are written against the final address once. Hidden behind a flag. |
| **D** Rhythm | L | First new area. Builds the synth, definitions, set compiler, and brings in the owner's cards. |
| **E** Pitch | M | Same compiler with pitch instead of duration: solfege, pitch names, singing. |
| **F** Public launch | S | Flag flip, only after Rhythm and Pitch have a first set (proposed: Notation shows its page until H, or is left out, the owner's call) and the real-device export gate passes. |
| **G** Remaining approved plan | L (several PRs) | `docs/plan.md` minus what moved forward. |
| **H** Notation: the staff, builders | L | Needs the timeline compiler (3a) and teaching marks (Release 2). |

## Slice details

*The slices below are the plan of 11 December. Where they differ from the owner's decisions under "Where things stand" (17 and 18 December), the decisions stand.*

### 0. Merge the interface PRs
#41 → #42 → #40; shared-file conflicts resolved by merging `main` into the later branch. No code change. Done when all three are merged and `main` is green.

### A. Reopen, adapt and preserve projects (branch `ccr-091d37a2-7t2n1s-reopen`)

You see: a reopened project shows its pictures and cues; a bad or old file never alters the open project; Finish keeps timings.

**Design, decided once:**
- **Canonical model** (`src/project/model.ts`): format version; `assets[]` (content-hash id, kind, size, original name as a hint only); `pages[]` (id, source {asset, page number, box}, size); `tiles[]` (stable id, page, rectangle, direction, optional picture asset); `sequence[]` of **occurrences** (stable id, tile id, removal level, timing {start, end, direction}); the round loop as occurrence ids; settings (style, grid, scaffold, latency, view, title, mode); optional `resources[]` for musical definitions (empty until D). **Timings and every later occurrence-specific mark live on the occurrence**, never in a parallel array, so no edit, repeat, reorder, save or migration can slide them onto another tile (the structural fix for KD34).
- **Dual-write 0.2.0.** The saved file keeps every field the Release 0 build reads (`pages`, `globalSequence`, positional `timings`, `round`) as a projection and adds the canonical fields (ids, assets, hashes). Older builds still open it; a build that re-saves it drops the additions, and the next load assigns deterministic ids. The loader trusts the canonical fields when present and consistent, and falls back to the legacy fields otherwise.
- **Identification by content.** SHA-256 of the original bytes for the board PDF, each board image (a board of images is identified by its ordered hashes), each custom picture and both audio tracks. `crypto.subtle`, with a small pure fallback for insecure contexts such as plain-http intranets.
- **Legacy matching is provisional.** Files saved before 0.2.0 carry file names and page sizes only. A match by name, page count and page sizes is *offered, never applied*: the app names the file and asks whether to use it to restore the pictures. Declining changes nothing; accepting records the hash, so the next save is content-identified. A hash match applies without asking. A mismatch restores nothing, says why and changes nothing. Audio: the hashes of both tracks are recorded; a different recording from the one a project was timed against is reported, never silently accepted.
- **Transactional loading** (`src/project/load.ts`): parse → validate (structure, references, ranges; the path of the first problems is reported) → migrate (pure) → resolve assets → build a candidate in memory → commit through the host in one step. Any failure before the commit leaves the open project, its undo history and its audio exactly as they were (KD32). Validation refuses only what today's loader throws on, hangs on or cannot show (no pages, a page with no list of tiles, a tile that is not an object) and sizes past the limits in `src/project/limits.ts`; a value it cannot use is repaired and reported, not refused. The few files that opened before and are refused now are listed in the changelog.
- **Canonical round trip** (`canonical()`): sorted keys and assets, normalised numbers, and **volatile fields removed** (`date`, build and version stamps, package creation time, asset original names, any field listed in `VOLATILE`). The helper `expectRoundTrip(file)` asserts `canonical(save(load(x))) == canonical(migrate(x))` and idempotence `canonical(save(load(save(load(x))))) == canonical(save(load(x)))`. One definition of "the same project" for the migration suite, `compat-check`, packages and sets.
- **`npm run compat-check`** (`scripts/compat-check.mjs`, `test/compat-refs.json`): for each ref listed (Release 0's merge commit now; each release's merge commit is appended after merge), build the ref in a temporary worktree outside the repository, serve its test build, and in Playwright load every committed 0.2.0 format file and the canonical sample projects. Passes when each loads with no uncaught page error and the "loaded successfully" message, and its title, tile count, sequence length and timings match, and what a re-save in the old build loses equals the documented list (printed). Exits non-zero and names the failing ref and file. It takes minutes, so it runs once per release (a CI job on PRs that change the format version) and on demand, not on every commit.

**Commits** (every one green; fixes marked [fix]):
1. docs: this plan as `docs/delivery-plan.md`; one-line pointers in `docs/plan.md`.
2. `src/project/`: model, ids, canonical form, validation, `migrate` (0.1.0 → 0.2.0) and `serialize`. Pure and unit-tested against every committed format file and historical fixture. Nothing in the app calls it yet.
3. `src/assets/`: hashing (with the fallback, checked against published test vectors), `AssetStore`, provenance record type. Unit tests.
4. `src/runtime/pdf.ts`: side-effect-free page reader with a `box` argument (today's page area only in A) and the source-id scheme. `test/fixtures/generate.mjs` gains PDFs whose page area hides artwork, rotated pages (90, 180, 270), a non-zero page origin and a page area that does not start at the origin. The reader's output equals today's `processPdf` rendering pixel for pixel on all of them. KD55 is recorded as an expected-fail test.
5. `loadProject` and the See Song host adapter in `index.tsx`: file load goes through the loader and save through `serialize`; every fixture gives today's result. Tile and occurrence ids are assigned and carried through every edit that moves them (Finish, reorder, repeat, delete, Define edits). An id-integrity test applies each edit and asserts every occurrence keeps its timing.
6. [fix] Loading: missing keys take defaults (KD35); a bad file leaves everything untouched (KD32); steps that point at missing tiles are dropped with their own timings (KD34); an old file keeps its unordered pages (KD53).
7. [fix] Pictures restored on reopen (KD36 twice). Format 0.2.0 is written. Hash match restores; old saves go through the confirmation; the wrong board is refused with the reason; a board added after loading works; placeholders only when there is no board. KD37 (Pause on the Result view without a song) is fixed here, because reopening without audio is now a normal state.
8. [fix] An undecodable custom picture loads as a placeholder (KD33).
9. [fix] Finish with an unchanged order keeps the timings and asks nothing (KD13).
10. `compat-check`, `test/compat-refs.json`, canonical round trip in the migration suite; `CHANGELOG.md`; `test/README.md` rows (eight expected-fails become normal tests; KD37 row).

Reuses: `saveProjectJson`, `handleProjectLoadFile`, `processPdf` (index.tsx); `detectTiles` (`src/detect.ts`); the 17 fixtures and committed formats; `buildProject`, `loadProject`, `exportFrameAt` (test hooks).

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| A.1 | Eight expected-fails now pass | KD13, 32, 33, 34, 35, 36 (twice), 53 green; no other expectation changes; golden frames identical | CI, `GOLDEN_EXACT=1` |
| A.2 | Reopening gives the same pictures | `multipage-repeats` and `image-board`, from a 0.1.0 and a 0.2.0 save, board first or added after: export frames identical to the built project | browser test |
| A.3 | Identification by content | board PDF, board images and both audio tracks match by SHA-256; the same bytes under another name match; one changed byte does not; a wrong board or track is refused with the reason and nothing changes | unit and browser tests |
| A.4 | Legacy matching is provisional | an old save reassociates nothing until the confirmation is accepted; declining leaves the project exactly as loaded; accepting restores the pictures and records the hash | browser test |
| A.5 | Loading is transactional | for the 4 malformed files and 12 injected faults (missing section, dangling reference, undecodable picture, truncated JSON and others), the open project's canonical form, undo history and audio are identical before and after | unit and browser tests |
| A.6 | Occurrences keep their data | after each edit type (delete, insert, repeat, Define edits, undo, redo, save, open), every step that remains keeps its own recorded time, and the time follows the step; reordering moves the step and its mark and leaves the times where they are (a recording is a timeline of moments); Finish with the order unchanged keeps every time and asks nothing, and otherwise asks before it discards any | browser test |
| A.7 | Every old file still loads | 13 historical fixtures, 4 malformed files and the committed 0.1.0 formats behave as recorded; the canonical round trip holds | migration suite |
| A.8 | Canonical comparison ignores only volatile fields | changing a volatile field leaves `canonical()` unchanged; changing any other field changes it (mutation test over every field) | unit test |
| A.9 | Embedded pictures unaffected | the four-note warm-up reopens with all four cue cards | browser test |
| A.10 | No leaks | the page reader changes no app state; a project change destroys its PDF | unit and browser tests |
| A.11 | Older builds open new files | every 0.2.0 format file loads in the Release 0 build; the loss on re-save equals the documented list | `compat-check` |
| A.12 | Layering holds | `src/project/` and `src/assets/` name no browser global, `src/runtime/` names no `document` or `window`, and none imports `index.tsx`, `src/ui/` or `src/testing/` | `check-repo`, `layers.test.ts` |
| A.13 | Nothing slower | `npm run bench -- --compare main` fails no measure; hashing cost is recorded on the first run and guarded at +20% | bench |

### A+. Complete project portability (branch `…-package`; done, #90)

You see: Save has two forms. **Save project** stays the lightweight JSON (what exists today, plus ids and hashes; it states which assets it does not contain). **Save package** writes one self-contained `.seesong` file. Open accepts either, recognised by content, not by extension.

Package (a ZIP written with the existing JSZip dependency):
- `manifest.json`: package version, app and format versions, and every entry's path, size, SHA-256 and kind.
- `project.json`: the canonical project, assets referenced by hash.
- `assets/<hash>`: the original board PDF or images and the Full and Backing audio, exactly as imported (no re-encoding, no downscaling; media stored uncompressed). A custom picture stays where format 0.2.0 keeps it, embedded in `project.json` (the app saves it as a PNG). Its original bytes become an asset when B2 keeps originals, because that needs a new optional project field and A+.4 holds the JSON unchanged.
- `definitions/` and `teaching/`: musical definitions and teaching metadata when a project has them (empty until D, E and Release 2). Entries this build does not understand are kept and written back.
- Loading is transactional like JSON loading: every entry's hash is verified, paths are validated (no absolute paths, no `..`, no duplicates) and sizes are capped by documented limits before anything is applied.

Commits:
1. `docs/project-format.md`: JSON format, package layout, canonical comparison, volatile fields, limits. Written and reviewed first.
2. `src/project/package.ts` (`writePackage`, `readPackage`) with manifest verification and limits. Unit tests: round trip, altered entry, missing entry, duplicate entry, traversal path, oversize declaration, unknown extra entry.
3. See Song host: Save package, open by content, progress for large packages, messages.
4. The governing test: build `multipage-repeats`, `image-board` and the warm-up; export Full and Backing; save a package; in a fresh browser context with no access to the original files, open only the package; export again.
5. `CHANGELOG.md`, README, `test/README.md`.

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| A+.1 | **Portable** (governing criterion) | a package opened in a fresh context without the original files reproduces the same output: export frames pixel-identical and PCM hash identical to the original export, on the same build and browser | browser test |
| A+.2 | No degradation | extracted originals are byte-identical (SHA-256) to what was imported; no stored asset is resized or re-encoded; package → load → package is canonical-equal with byte-identical asset entries | unit and browser tests |
| A+.3 | Integrity | any altered, missing, duplicate, oversize or unsafe-path entry refuses the whole load, changes nothing and names the entry | unit and browser tests |
| A+.4 | JSON unchanged for those who keep it | the JSON save of every fixture is the same as A's, and states the assets it does not contain | browser test |
| A+.5 | Limits are explicit | documented caps; one byte over is refused with a message, at the cap succeeds; time and peak memory to save and open the largest synthetic project are recorded and guarded at +20% | unit test, bench |
| A+.6 | Open by content | a package renamed `.json` opens; a JSON renamed `.seesong` opens; garbage is refused with a message | browser test |
| A+.7 | Older builds | a Release 0 build offered a package shows its normal "not a project file" message and its state is unchanged | `compat-check` |
| A+.8 | Reserved slots | a package with synthetic `definitions/` and `teaching/` entries round-trips them unchanged | unit test |

Exported video bytes differ between browsers (encoders differ); portability is therefore judged on byte-identical assets and, on the same build and browser, identical decoded frames and PCM.

### S. Cross-browser export verification (branch `…-smoke`, small)
1. One `@smoke` test exports the 8-second `micro` project in the existing non-blocking Firefox and WebKit job: a download happens, duration is within one frame, the first and last frames are not blank, the audio track is present. It reports; it never blocks.
2. `docs/verification/export-devices.md`: the real-device protocol and result table. Material: the committed four-note warm-up (WAV and JSON, or its package once A+ exists). Steps per device: add the WAV, load the JSON, export 720p Full Video and Backing Video, play each in an external player. Pass: finishes to the end, downloads, plays externally, duration about 10 s (±0.2 s), sound and cue pictures line up (each cue changes with its note, ±1 frame), file name correct. Minimum matrix: Safari on macOS, Safari on iPhone or iPad, Chrome on Android, Chrome or Edge on Windows, Firefox. One row per device: device, OS, browser and version, date, result, notes.

Acceptance: S.1 the smoke test runs and uploads its result on PRs; S.2 the protocol and matrix exist; S.3 the matrix is the gate checklist for F.

### B1. Derivative cache over the asset store (branch `…-pictures-cache`)

You see: nothing. Commits (from Release 1a commits 2, 2f, 3, 3f). The asset store from A is the only registry; B1 adds the bounded cache of decoded and resized derivatives keyed by (asset id, box, size step).
1. Bitmap cache (`src/images/cache.ts`), unit-tested; `prepare`, `pin` and `getSync` used by the preview and exports at today's resolution; strips use object URLs.
2. [fix] Video-import frames and object URLs are released once a project is created from them.
3. Image keys replace data URLs in flat symbols and undo history.
4. [fix] A replaced picture reaches the video, the Order thumbnail and the mask colours; moved or resized tiles get fresh thumbnails (KD14 and relatives).

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| B1.1 | Nothing visible changes | golden frames identical, except projects whose picture is replaced after ordering (commit 4) | `GOLDEN_EXACT=1` |
| B1.2 | The cache is bounded | bytes ≤ budget after every step of 10,000 seeded requests; evicted bitmaps closed (plan 1a.1) | unit test |
| B1.3 | No duplicate decoding | `long`: 40 tile sources, one page source per page, at most one raster per source and size step per export (1a.2) | browser test |
| B1.4 | Memory is released | pinned count returns after an export; no entry remains for an old project (1a.5) | browser test |
| B1.5 | Undo is small | 50 snapshots of `long` ≤ 5 MB (Release 0 measured 27 MB) (1a.6) | browser test |
| B1.6 | Originals are never altered | over 10,000 seeded cache operations, evictions, exports and undo steps, every asset's bytes in the store still hash to their import value; any derivative rebuilt from its original gives the same pixels | property test |

### B2. Pictures that stay true (branch `…-pictures-true`)

You see: a custom picture is fitted and never morphed; it is sharp at 1080p; whole PDF characters.

Commits:
0. **Feasibility check (no app change).** With the pdf.js the app uses (6.5 since 18 December; the plan said 3.11) and A's fixtures (page area inside the media box; rotations 0, 90, 180, 270; non-zero page origin; page area with its own offset), show that a viewport built from the whole media box (a) renders the complete artwork and (b) reproduces today's rendering exactly in the page-area region: the page-area render equals the matching sub-rectangle of the whole-page render at the same scale (coordinate preservation; exact on the synthetic fixtures, ≤ 1 px on the real-engine check). Result goes in the PR. **Go/no-go:** if any rotation or offset case disagrees, commit 5 is limited to the cases that pass, and the dialog says so; if none pass, commit 5 is dropped and the limitation is documented. Nothing else in B2 depends on the outcome.
1. `src/images/fit.ts`: `fitRect` (fit or fill, zoom, pan, aspect always kept) and one `drawPicture` helper. Unit tests.
2. [visual] Sharper drawing: `renderTile`, size steps, high-quality smoothing (1a commit 5). Goldens updated here.
3. [visual] One tile size set by the layout; custom pictures fitted, not stretched, at all seven draw sites: board PDF, ZIP images, Define canvas, Order thumbnail, step thumbnail, flat symbol, sheet mode (1a commit 5f; KD52). Goldens updated here.
4. Fit dialog for "Add your own image as a tile" and "replace picture" (`handleSymbolUpload`): live preview in the tile's shape, Fit or Fill, zoom, drag or arrow keys, Reset, Cancel. **The original is kept exactly as imported** (the asset store holds the uploaded bytes; nothing is downscaled or re-encoded). Only derivatives are stepped and capped, by the memory budget. `customFit` is saved as an optional field; one undo step. JSON saves keep today's embedded picture data; packages carry the originals.
5. [fix] Whole PDF pages (KD55), subject to commit 0: at upload, if a file's page area hides artwork, show both previews and ask. The choice is saved as `pageBox`; older saves keep the file's page area.
6. `CHANGELOG.md`, `test/README.md`; KD52 and KD55 become normal tests.

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| B2.1 | Pictures keep their shape | every custom picture's drawn width:height within 1% of its own, at all seven draw sites, in all modes | browser test (1a.17) |
| B2.2 | Pictures are sharper (quantitative) | Laplacian variance in the active tile at 1080p ≥ 1.5× the Release 0 golden (1a.4) | browser test |
| B2.3 | Resolution matches use | each PDF tile drawn comes from a source ≥ 95% of its drawn size, nothing downsized at the default budget (1a.3) | instrumented export |
| B2.4 | One tile size | same-role cards equal (±1 px) in every mode; round and canon lanes as in 1a.17 | browser test |
| B2.5 | The fit dialog works | keyboard only; Cancel changes nothing; Undo and Redo restore; the fit survives save → load → package; accessibility-tree snapshot | browser test |
| B2.6 | Whole pages | on the fixtures: old saves and "file's page area" keep today's tiles; "whole page" shows the artwork outside the page area, for every case commit 0 passed (rotations, offsets) | browser test |
| B2.7 | Older files and builds | every earlier fixture loads; `compat-check` passes | migration suite |
| B2.8 | Visual fidelity (supplements B2.2) | six synthetic pictures (wide, tall, fine detail, transparent PNG, EXIF-rotated JPEG, 6000×4000) at 720p and 1080p, Fit and Fill: the drawn tile matches an independently computed high-quality reference (mean absolute error and SSIM thresholds calibrated on the first run, then frozen); a contact sheet of every case is reviewed by a person before the PR is marked ready | browser test, review |
| B2.9 | Originals preserved | after fits, re-fits and exports, the stored bytes of a 6000×4000 picture are identical to the upload; derivatives respect the memory budget | browser test |

### B3. Safe editing and export isolation (branch `…-safe-editing`)

You see: every edit can be undone, saving is available as soon as a board exists, recorded timings survive editing, and an export cannot be disturbed or left half-finished. Brought forward from Release 1a commits 7 to 8f; recovery from failed or interrupted exports is new scope.

**Status.** Commit 1's first half went early, in #88 (KD38, KD40, KD01). The first part, #92, did commits 1 to 4, commit 6 but KD51, and commit 8, with KD70 (found in it: Sync and Result edits took no snapshot). Criteria B3.1, B3.3, B3.7 (KD18 and KD50), B3.8 and B3.10 are met there; B3.2 was met in #88. The second part, #102 and #103, did commits 5 and 7 and KD51, with KD29 to KD31, and KD90 to KD96 found in it: four of B3.5's faults did not end cleanly and a double click saved twice (fixed in #102); an encoder that stopped held the export for good, and Cancel while the practice videos were packed still offered them (fixed in #103). It meets B3.4 to B3.6, B3.7 (KD51) and B3.9, and B3.10 again, so B3 is complete. Two differences from commit 7, recorded in "Where things stand": the frame-by-frame encoder's failure still falls back to recording without a word, and a page hidden during a recording stops it at once rather than after a long interval. Commit 8 was built by position, not by ids (see "Where things stand"). Reviewing the first part found KD72 (a run of nudges took in the edit made straight after it) and KD73 (Undo left the timing correction slider behind), both fixed in #94.

Commits:
1. [fix] Undo covers every edit (1a commit 7): starting snapshot; a snapshot after each recording, Finish, nudge or drag (on release), clear, round or canon pick, style change, custom picture, Define-view delete, clear, move, resize and direction edit; each slider on release (the word band takes one snapshot per drag); Undo and Redo unavailable while recording (KD38, 40, 41, 42). Save enabled in board mode once the board exists; board-mode 0.2.0 format files written. Snapshots hold ids and image keys, so they are small.
2. [fix] Nudges and drags stop at the tile's own end and cannot move a start before the previous start (KD21, KD22).
3. [fix] Recording: a press after a finished recording no longer clears the timings without a way back; the record button says RE-RECORD whenever timings exist (KD19, KD20).
4. [fix] Undo and Redo move the sensitivity slider with the tiles they restore (KD39).
5. [fix] Export lock (1a commit 8): the page behind the progress overlay is inert; shortcuts, style controls and export buttons are ignored; a second export cannot start; the stage tag is fixed in the file name at the start.
6. [fix] Keys and focus (1a commit 8f): Enter and Space in the Sync view go to the focused control (KD18); Ctrl+Z and Ctrl+Y work while a slider has focus (KD50); the sync-issues warning takes focus and closes on Escape (KD51).
7. **Recovery from failed or interrupted exports (new).** One `runExport` wrapper owns the lock. On any failure or interruption (encoder error, unsupported configuration, decode error, cancel, long page-hidden interval during real-time capture, storage or download failure) it stops encoders, discards partial output (no partial file is offered), releases pins and object URLs, clears the lock and overlay, restores focus to the export button, and states what happened and what to try. Project state is untouched and a retry works.
8. [fix] Sequence and Define defects where this code is touched: KD10 (re-detecting leaves stale selections), KD15 (Auto order moves the round loop past the end), KD16 (Clear page keeps a loop whose steps it removed). Round boundaries are occurrence ids from A, so these become clamp-or-clear rules.
9. `CHANGELOG.md`, `test/README.md`; the expected-fail tests above become normal tests.

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| B3.1 | Undo is safe | after recording a full sync, one undo restores the timings from before and changes nothing else; the first edit after creating a project can be undone; every edit type in the checklist can be undone and redone; one word-band drag adds one snapshot; undo and redo after replacing a custom picture show the right picture (1a.9) | browser test |
| B3.2 | Save is available | Save enabled in board mode once a board exists; the saved file reloads to the same board mode | browser test |
| B3.3 | Recorded timings are preserved | no edit discards recorded timings without an undo path or a confirmation: bounds hold (KD21, 22), a press after recording does not clear (KD19), RE-RECORD label (KD20); A.6 re-run with undo and redo | browser test |
| B3.4 | Exports cannot be disturbed | pressing Ctrl+Z, Ctrl+Y, Enter and Space during an export leaves its frames and file name unchanged and starts no second export (1a.11) | browser test, real key presses |
| B3.5 | Failed exports recover | with injected faults (encoder throws at frame 10; unsupported configuration; audio decode error; download blocked; cancel at 50%; page hidden during real-time capture; storage error): no partial file offered, lock and pins released, overlay gone, focus restored, project canonical form unchanged, and a second export then succeeds and passes the export checks | browser test |
| B3.6 | Exports are serial | a second export starts only after the first finished or failed; button states are correct throughout | browser test |
| B3.7 | Keys and focus | KD18, KD50, KD51 tests pass | browser tests |
| B3.8 | Sequence defects | KD10, KD15, KD16 tests pass | browser tests |
| B3.9 | Accessible | new or changed messages and the overlay are announced (`role` alert or status), focus is managed; accessibility-tree snapshot | browser test |
| B3.10 | Nothing else changes | goldens identical; `compat-check` passes (no format change) | CI |

### C. Start-menu shell (branch `…-hub`)

You see: nothing, until F. The desktop and mobile mock-up (first approved at three tiles, since redrawn for four tiles and the owner's pictures) is the visual specification.

Commits:
0. `docs/design/start-menu/`: the mock-up (desktop 1280×720 and phone 390×800 in one image, no metadata chunks; first approved at three tiles, redrawn for four) and the responsive reference page it was made from (four columns from 1000 px, two by two from 701 to 999 px, four rows below that; lavender tile cards, title and short descriptor beneath, the heading "What would you like to do?"). The owner's pictures for the three new areas are cut from the files the owner supplied.
1. Tokens and fonts move from `index.html` (about lines 1022 to 1167) to `src/ui/tokens.css`. The app looks identical.
2. The app moves to `seesong/index.html` (Vite multi-page build). Relative asset references become root-absolute. `openApp`'s default path and the five direct page loads change (`build.spec.ts`, `environment.spec.ts` ×3, `smoke.spec.ts`). `scripts/check-repo.mjs` reads the pictogram sprite from the new file. README and the warm-up guide link to `/seesong/`.
3. The hub at `/` (`index.html`, `src/hub/`): four equally prominent choices, each **one link** wrapping illustration, title and description, so the whole card is clickable and keyboard accessible (Tab lands once per card, Enter activates, visible focus on the card, no nested interactive elements). No Teaching Tools layer, dashboard or intermediate navigation. See Song is one selection away and keeps its existing upload workflow. The Rhythm, Pitch and Notation pictures are the owner's (the logo's frame holding each area's drawing), cut to the frame alone by `docs/brand/make-hub-icons.py`; `src/art/PROVENANCE.json` and its `check-repo` check start here (process rule 4). Light, dark, contrast and reduced motion; `#rhythm`, `#pitch` and `#notation` library shells. **Flag:** `/` redirects to `/seesong/` (keeping `?` and `#`) unless the address has `?menu`.
4. A small "Menu" link in the app's header (screenshot first).
5. `check-repo`: no `page.goto(` outside `test/e2e/support/`. `CHANGELOG.md`.

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| C.1 | Teachers see no change | `/` lands in the app, keeping `?` and `#`; `/seesong/` is the app; `/?menu` shows the hub | browser test |
| C.2 | Nothing else changes | whole existing suite green with only the helper default and five page loads changed; golden frames identical; app screenshots identical before and after the token move | CI |
| C.3 | Both pages ship, no test code | production `dist` holds both pages; no `__seesongTest` in either | build test |
| C.4 | Whole card, keyboard, accessible | clicks on a card's illustration, title, description and padding all navigate; one Tab stop per card in logical order; Enter activates; visible focus; targets ≥ 44 px; four links named Rhythm, Notation, Pitch, See Song, in that order; text contrast ≥ 4.5:1 in light, dark and forced colours; no hover animation under reduced motion; no sideways scroll at 320 px | accessibility-tree snapshot, keyboard and pointer tests |
| C.5 | The hub is light | no app code loaded; hub JavaScript under 30 KB | build-output check |
| C.6 | Links and docs | README, the warm-up guide and `og:url` point at the right page | grep check |
| C.7 | Real hosting behaves | on the PR's Vercel preview `/seesong`, `/seesong/` and `/?menu` all resolve; `trailingSlash` in a `vercel.json` only if `/seesong` does not | manual check on the preview |
| C.8 | Matches the reference design | the menu and the reference page laid side by side at 1280×720, 768×1024 and 390×800 (light), every key box within 0.5 px and the pixels within a tolerance calibrated on the first run, then frozen | browser test (the reference comparison in `hub.spec.ts`) |
| C.9 | Provenance enforced | every image under `src/` and `docs/brand/` has a provenance record whose hash matches; a file without one fails the check | `check-repo` |

### D. Rhythm (branch `…-rhythm`)

You see (at `/?menu`): the Rhythm area, a library of sets, each opening in the See Song player.

**The art gate is mostly closed:** the owner has supplied seven cards in the final style (Beet, Cherry, Pineapple, Avocado, Shh, ta-a and the dotted pair ta ka, 2048 px squares). The four fruit cards are the **early years (EYFS) version** of the syllables ta, ta di, ta ki da and ta ka di mi, which is the version the first sets use; the Syllables version needs the plain cards ta, ta di, ta ki da, ta ki and ta ka di mi, still to come from the owner. The owner states that no third-party material was an input to any picture (confirmed for all nineteen supplied so far: the three menu pictures, the seven rhythm cards, the overview sheet and the eight Pitch bell cards) and that the site needs no credit for how they were made; the licence is still the owner's to state. All nineteen carry content credentials saying they were created by Google Generative AI, with a SynthID watermark, so the records state it and carry "owner to state". Only the three menu pictures are in the repository; the first sets add the four fruit cards and Shh.

Commits:
1. `src/audio/synth` and `wav`: click, clap, bell; WAV encoder. Plain `.mjs` modules with `.d.mts` typings (the pattern `scripts/lib/` uses), shared by Node scripts and the browser bundle. The fixture generator's `writeWav` moves here; no second copy.
2. `src/music/rhythm.ts`: the **semantic rhythm definition** with stable event ids: tempo, metre, subdivisions (1, 2, 3 or 4 even sounds a beat; three is the triplet), durations from a sixteenth to a whole note, rests, ties, dotted values, accents, phrase structure; validation and a version number. A rest or a tied-on note keeps the syllable it would have had, shown in brackets, because the rhythm syllables teachers use name what is silent as well as what sounds. Unit tests.
3. `src/teach/compile.ts`: `compile(definition)` returns the presentation project (canonical model, occurrences carrying `music: {definition, event}`) and its assets (Full and Backing WAV, tile pictures), registered through `AssetStore`. Regenerating with another tempo keeps occurrence ids, so marks and timings stay attached. Unit tests.
4. The owner's cards, added as the owner supplied them (kept unchanged so their credentials still verify) and cut or scaled only as derivatives, each with a provenance record (process rule 4). The area's page carries the credit for the syllables that the owner's materials give (decision 11), for the early years version as much as for the later one: the owner describes the fruit cards as the same syllables.
5. `openSet(id)`: `loadProject(compile(definition), store, seeSongHost)`. It never touches a file input or `handleFiles`. `/seesong/?set=<id>` opens it, then removes `?set` from the address (otherwise Start over would reopen the set). The header's Back goes to `/#rhythm`. The teach code loads only when `?set` is present.
6. Rhythm library page (cards from `src/teach/catalogue.ts`) and first sets (proposed from the owner's overview: Fruit Rhythms, the four characters that count one to four sounds; Rhythm Syllables, the syllable cards; then patterns made from them). Full track = beat plus claps; Backing = beat only, so the class can clap over the Backing export.
7. Golden frames and recorded PCM hashes per set; docs.

**As built (the first Rhythm pull request, a draft).** What is in it, and what the plan above still holds for later:
- **The definition** (`src/music/rhythm.ts`) is the part of the design the first sets need: a tempo (40 to 160 whole beats a minute), a bar length, a count-in, and events of one to four whole beats with their sounds at exact fractions of a beat (`[1, 3]` is a third), so a triplet stays a triplet; a rest is an event with no sounds, and a dotted pair is two sounds in one beat (`[0, 1]` and `[3, 4]`). Ties, durations that are not whole beats, accents, phrase structure and changes of metre are not built: they come with the first set that needs them. Event names follow their place in the set, not their card.
- **The compiler** (`src/teach/compile.ts`) gives one square tile for each different card, one step with its own exact timing for each event, and two WAV tracks (Backing: the clicks; Full: the clicks and the claps), by the same `buildModel` and `serialize` that Save uses, so a set is loaded by `loadProject` like a file. Tile and step names follow the order the cards are first used, so another tempo changes timings and audio only, and another card set changes pictures only.
- **The cards** are five of the owner's: Beet, Cherry, Pineapple, Avocado and Shh, kept as supplied in `docs/brand/rhythm-cards/`, with 1024 px copies (`src/teach/cards/`, made by `docs/brand/make-card-art.py`, no metadata) that the app draws. (Since 29 December 2026 the four fruits' pictures are made by `docs/brand/make-fruit-cards.py`, without the fruit's name.) The other two supplied cards (ta-a and the dotted pair ta ka) wait for the first set that uses them. A picture that ships now carries only its picture (nothing before, between or after its own segments), and the owner's originals, kept as supplied for their credentials, carry only what the supplied files carry: a location, a camera or its owner, a date, a comment, XMP, an e-mail address or a picture hidden in the credentials fails (`scripts/lib/media-metadata.mjs`, run by `npm run lint`).
- **The sets** (`src/teach/catalogue.ts`, plain data, all labelled early years (EYFS)): *Meet the fruits* (70 beats a minute, one to four sounds a beat, twice through), *Beet, Cherry and Shh* (80, four-beat patterns ending on a beat of silence; the only set that uses Shh) and *All four fruits* (70). Each is 10 to 17 seconds with its count-in.
- **Opening one** is `/seesong/?set=<id>` (`src/workspace/open-set.ts`, a separate file the app fetches only then; the app's entry script grows by 892 bytes, 374 gzipped). The loading view shows while the pictures are fetched and the set is made, and `?set` comes out of the address once the set has opened (a set that does not open keeps it, so a reload tries again, and says so); a project the person starts meanwhile wins. There is no new control in the app: the browser's Back returns to the menu's Rhythm page, which lists the sets (`/?menu#rhythm`).
- **Measured** against the table below: D.1 and D.4 in unit tests (within a sample; Full minus Backing is the claps at lag 0); D.2 about 0.6 s to the Result view; D.3 Save gives what the set was made as, save, load and save is unchanged, and all six exports pass (audio at +1 ms against its own track); D.5 the biggest card is square in all six modes, and the same measure sees a stretched one; D.6 every picture has a record, copies carry no metadata and the originals only what the supplied files carry; D.7 the page's names, keyboard, 4.5:1 contrast at rest and hovered, 44 px targets, 320 px; D.8 the opener is its own 11.7 KB file and none of it is in the entry, the app's page or the menu; D.9 and D.10 in unit tests; D.11 waits for the owner's look.
- **Still the owner's:** the wording for the credit on the rhythm syllables (decision 11), now needed before the menu is opened to the public (slice F), since the owner chose on 2026-12-12 to merge the Rhythm sets ahead of it; and the five plain cards (ta, ta di, ta ki da, ta ki, ta ka di mi) for the Syllables version. The owner's "merge all" also settled, for now, that Shh stays in the second set and that the three sets stand as built; the sets are data and easy to change.

| # | Criterion | Threshold | Checked by |
|---|---|---|---|
| D.1 | Timing is exact | onsets at k·beat/n within 1 sample for n = 1 to 4 (n = 3 is the triplet) at 60 to 100 bpm; dotted values, ties and rests last their exact lengths (a rest makes no sound but keeps its step); steps contiguous | unit test |
| D.2 | Sets open fast and clean | each opens to the Result view in ≤ 2 s on the bench machine; no console error; same-origin requests only; `?set` gone from the address once it has opened, and kept if it did not | browser test |
| D.3 | Sets are ordinary projects | save → load → save canonical-equal; package round trip includes the definition; `migrate` accepts the generated JSON; Full and Backing exports pass the export checks (length ±1 frame, audio within 1 frame, first and last frames not blank) | browser test |
| D.4 | The two tracks agree | Backing holds only the beat; Full is Backing plus claps; lag 0 ± 1 sample | unit test |
| D.5 | One tile size | every card equal (±1 px) in all six modes; art fitted, not stretched | browser test |
| D.6 | Provenance | every image under `src/` has a provenance record (creator, date, method, licence, hash), and the owner's cards say what their files' credentials say; nothing derived from third-party printable sets (the owner states this of all the pictures; recorded as stated, not verified); privacy grep clean | `check-repo`, grep |
| D.7 | Accessible | library page labelled and keyboard-operable; each card has a name | accessibility snapshot, keyboard test |
| D.8 | Nothing bigger for See Song | the app's initial JavaScript grows ≤ 1 KB (teach code is lazy) | build-output check |
| D.9 | Meaning is kept | regenerating a set from its saved definition reproduces the same canonical project; changing the tempo changes timings and audio only, and occurrence ids and marks are unchanged; transposing or re-drawing needs no change to the definition's rhythm | unit test |
| D.10 | Shared interfaces only | set-opening code references no file input, upload DOM or `handleFiles`; `src/music/` and `src/teach/compile.ts` use no DOM | `check-repo` |

### E. Pitch: solfege, pitch names and singing (branch `…-pitch`)

You see (at `/?menu`): the Pitch area: do re mi fa sol la ti do as coloured bell cards on a staircase, to hear and sing along with. (Corrected 17 December: the bells were to be "each also named by its letter (C to C)"; a bell is a scale point, so it carries no pitch name. Do is scale point 1 wherever the key puts it, and the Pitch activities move it each round, #68.)

**The colour question is answered by the owner's bell cards** (supplied; not yet committed): do red, re orange, mi yellow, fa green, sol teal, la violet, ti pink, and a crowned high do (red with a gold crown), each a 2048 px card with its solfege word beneath on a peach plate. They differ from the overview sheet (sol blue, la indigo, ti purple); the cards decide. Hand signs are not on the owner's materials, so they are not built; the owner may add them later as a third label layer.
1. `src/music/pitch.ts`: the **semantic pitch definition**: pitch, scale degree, tonic, key, octave, duration, accidentals, with stable event ids. Movable do in C major is the first implementation, not a restriction: tonic and key are data. Bell-tone synthesis (equal temperament, A4 = 440 Hz; do sounds on the tonic the key gives, chosen by the teacher. Corrected 18 December: this said do = C4, which ties do to a pitch; the owner: "Solfege shouldn't be assigned to a specific pitch anywhere").
2. The eight bell cards as the owner supplied them, kept unchanged with a provenance record each, and smaller derivatives for the tiles. Pitch names (C, D, E …; the owner calls them pitches, not letters) were to be a second label layer, not a second art set (the owner's overview shows both, as "C (do)", which holds only in C). Decided since: the bells carry no pitch names (do is scale point 1, not C); the pitch names are Notation's. The cards carry the solfege word baked in, so a pitch name cannot be added by overlaying text without covering it: decided at E (a small badge the app draws beside the card, or a letter variant of each card from the owner). Each word is the bell's colour on white, at contrast ratios from 6.6:1 (la) down to 2.5:1 (the yellow mi), measured on the supplied files; the colour is the card's identity, so decide at E whether the tile keeps the owner's card or draws its own darker word.
3. Pitch library page and sets (proposed: the solfege staircase, up and down; pitch names and solfege together; echo three notes). Full track = the tones; Backing = a steady beat, so the class sings over it.
4. The four-note warm-up becomes the first set the compiler builds, keeping its README and video. Tests and docs.

Acceptance: D.2 to D.10 again, plus pitch accurate (FFT peak within ±0.5% of equal-tempered), transposing a definition to another tonic changes pitches and tones but not scale degrees, durations or occurrence ids; one character gives syllable-only, letters-only and both; the compiler's warm-up matches the shipped one (same notes, 8 steps, same timings).

### F. Public launch (branch `…-menu-live`)
**Gate:** the real-device matrix from S has passed for every minimum row (or each exception is documented and accepted), covering successful rendering, download, external playback, duration and audiovisual sync, **including Safari**. Then flip the flag; README and guides read correctly; a smoke test walks hub → See Song → back; the Firefox/WebKit job includes the hub. Acceptance: `/` shows the menu, each area opens in one selection, the See Song card reaches the Upload view, old bookmarks land on the menu, the gate checklist is complete.

## After the new doors

**G. The approved engine plan (`docs/plan.md`), in this order**
1. Calm motion (1a 6, 6f), built on the shared tokens and one toggle path. First, because it carries four accessibility defects (KD44 to 48). Includes KD54 if the accessibility batch has not already fixed it.
2. Sheets and cards (1a 9 to 12): jsPDF upgrade, observation sheets, word cards, default stages.
3. Release 1b (timing and alignment). Its timing clip uses `src/audio/synth`; its track checks use the audio hashes from A.
4. Release 2 (teaching marks, visual supports). New-picture upload reuses the fit dialog and the asset store.
5. Release 3a (snapshot, timeline), 3b (practice versions), 4 (speed, second board), 5 (live), 6 (ostinato).

**H. Needs 3a and Release 2.** Notation: reading music on the staff (a pure staff engraver; the owner's overview names the five lines and four spaces, the treble clef, the time signature, the bar line, the stem, and the notes on the lines and in the spaces with their mnemonics; the existing stages carry the teaching: staff and names, staff only, blank). Make-your-own builders for Rhythm, Pitch and Notation: specialist interfaces that edit the musical definitions and compile through the same compiler and timeline, with no duplicated project management, timing, rendering or export. Teachers can already use their own printed sets through Upload today; builders let them map tiles to roles.

## Unscheduled defects: reassessment

Rubric: data loss, corruption, export failure, accessibility impact, interference with resource preparation. Rule: fix where a slice already touches the same code and the fix is small; schedule alone only when the rubric demands it; leave the rest recorded.

| Defect | Rubric hit | Decision |
|---|---|---|
| KD10 re-detect leaves stale selections, next press throws | interferes with preparation, uncaught error | B3: fixed pending release (#92) |
| KD15, KD16 round loop left past the end or on removed steps | corrupts round state | B3: fixed pending release (#92), by position: the loop moves with its steps or is cleared |
| KD37 Pause without a song throws | breaks the state reopening creates | A |
| KD11 zoom does not enlarge the board at desktop widths | accessibility, interferes with preparation | accessibility batch: fixed pending release |
| KD54 canon picker text under 4.5:1 | accessibility | accessibility batch: fixed pending release |
| KD38 to 42, KD18 to 22, KD50, KD51 | data loss, accessibility | KD38 and KD40 fixed in #88; KD39, KD41, KD42, KD18 to KD22 and KD50 fixed pending release (#92); KD51 fixed pending release (#102) |
| KD44 to 48 | accessibility | KD44 to 46 fixed pending release (Reduce animation); KD47 and 48 retired with the Contrast and theme buttons |
| KD14, KD36, KD33 to 35, KD52, KD53, KD55 | corruption, quality | already scheduled: A, B1, B2 |
| KD03, 04, 05, 09 (video import and reconstruct accuracy) | data loss on a secondary path | leave; the package (A+) is the lossless route; revisit if video import is used in classrooms. KD03 and KD04 no longer show with micro's video since B2's sharper drawing (the capture itself is unchanged) |
| KD06, KD08, KD17 | cosmetic or a control without effect; no data, export or accessibility consequence | leave recorded |
| KD71 a canon's entries, phrases and ending loop followed no edit of the order; KD74 with no order drawn, a tile deleted in the Define view moved the round loop and the canon's marks | corrupts round and canon state: a voice came in at the wrong tile, with nothing said | fixed pending release (#95, #96): each mark goes with its tile, or is cleared and said |
| KD72 a run of nudges took in the edit after it; KD73 Undo left the timing correction slider behind | data loss (one Undo took back more than the last edit); the slider showed a correction the preview did not use | fixed pending release (#94), straight after #92's review |
| KD75 one unreadable board file stopped the match; KD80 the match had no progress or Cancel; KD76 to KD79 a load moved a canon voice, or left out a song or a timing, with nothing said | data loss with nothing said; interferes with preparation (a teacher cannot tell what to add back) | fixed pending release (#98, #100): the load report names each, and the match skips the file and can be cancelled |
| KD90 to KD93 a failed export left something behind (a recording went on while hidden; the render screen stayed up; a silent video; the sound closed twice); KD94 a double click saved twice; KD95 an encoder that stopped held the export for good, past Cancel; KD96 Cancel while the practice videos were packed still offered them | export failure; interferes with preparation (KD91 left the render screen up for good, and KD95 held the export past Cancel) | fixed pending release: KD90 to KD94 in #102, with B3.5 and B3.6; KD95 and KD96 in #103 |
| KD12, KD43 | fixed pending release | none |

## Critical files and what to reuse

- **`index.tsx`** (by function, not line): `saveProjectJson`, `handleProjectLoadFile`, `processPdf`, `handleFiles`, `handleSymbolUpload`, `computeGridSlot`, `buildFlatSymbolFor`, `getBase64Image`, the Finish click handler with `flatMatchesSequence`, the theme toggle (stores `wm-theme`).
- **`index.html`**: the token and `@font-face` block, the relative asset references, the module script tag. The same file becomes `seesong/index.html` in C; a new `index.html` becomes the hub.
- **Existing `src/`:** `detect.ts`, `render.ts`, `scaffold.ts`, `types.ts`, `ui/pictograms.ts`, `testing/hooks.ts`.
- **Build and test plumbing:** `vite.config.ts`, `playwright.config.ts`, `test/e2e/support/app.ts` (`openApp`), `scripts/check-repo.mjs`, `scripts/lib/` (the `.mjs` plus `.d.mts` pattern), `.github/workflows/ci.yml` (the non-blocking Firefox/WebKit job), `test/fixtures/generate.mjs` (`writeWav`, `writeBoardPdf`), `test/fixtures/formats/`, `test/e2e/migration.spec.ts`, `test/e2e/known-defects/`, `test/README.md`, `CHANGELOG.md`, `docs/plan.md`.
- **New:** `src/project/`, `src/assets/`, `src/runtime/`, `src/images/`, `src/music/`, `src/ui/tokens.css`, `src/art/`, `src/hub/`, `src/audio/`, `src/teach/`, `seesong/index.html`, `scripts/compat-check.mjs`, `docs/delivery-plan.md`, `docs/project-format.md`, `docs/verification/export-devices.md`, `docs/design/start-menu/`.

## Process rules that stop duplicate work
1. A feature goes in the PR where its block is first needed; later PRs only call it.
2. One format number per slice. Later fields are optional additions with documented defaults. A new format keeps every field the previous build reads until a release removes it with a changelog entry.
3. Every test enters through `openApp`, `loadProject` or `buildProject`; `check-repo` fails otherwise (from C).
4. **Artwork rule.** Artwork may be code-generated SVG, independently created SVG or raster images, or **supplied by the owner**: owner-supplied files are kept exactly as supplied, their record says what the file's own credentials state about how it was made, and the licence is the owner's to state. Every image, icon or sound shipped under `src/` or `docs/brand/` has a provenance record in `src/art/PROVENANCE.json`: creator, date, method, licence, third-party flag, SHA-256. Third-party material needs a licence on the allow-list and attribution. Nothing is traced or derived from supplied third-party printables. `check-repo` fails on a file without a matching record (from C).
5. A [fix] commit turns its expected-fail test into a normal test in the same commit.
6. Specification lives in `docs/plan.md`; sequence lives only here.
7. Privacy and licensing: nothing from third-party printable sets, commercial symbol boards, pupil data or private research material (files, tracings, renders) is committed or used as PR evidence. The committed plan names none of it.
8. Originals are never altered; derivatives are never the only copy of anything a user supplied.
9. Workspaces consume the shared interfaces; none drives another's DOM.
10. Fix defects where a slice touches the code, as the reassessment table records; no other defect work is added.

## Decisions (recommendation first)
| # | Decision | Status |
|---|---|---|
| 1 | KD13 (Finish keeps timings) in slice A, its own commit | Decided |
| 2 | Menu behind a flag until Rhythm and Pitch each have a first set (Notation shows its page until H, or is left out) and the real-device gate passes | **Overridden by the owner on 2026-12-14: the menu is the site's entry page now**, with Pitch and Notation pages that say their first sets are being made; the real-device gate and the syllables credit remain open |
| 3 | The app moves to `/seesong/`; old bookmarks land on the menu once F ships; analytics paths change | Accepted in principle; confirmed on C's preview |
| 4 | Rhythm words: beet, cherry, pineapple, avocado with the owner's characters, so pupils' vocabulary carries over | **Answered by the owner's cards and overview** |
| 5 | Bell and solfege colours | **Answered by the owner's bell cards:** do red, re orange, mi yellow, fa green, sol teal, la violet, ti pink, and a high do in red with a gold crown (the overview sheet differs for sol, la and ti; the cards decide) |
| 6 | The Style button on the Result screen: settings start shut at every width, Style shows a short list of the groups, and opening one group closes the one before | Decided 2026-12-11; its own small PR |
| 7 | Accessibility batch (KD11, KD54) | Recommended yes; after S, before C |
| 8 | Package file ending `.seesong` | Decided 2026-12-11 |
| 9 | How the owner's pictures were made, which licence the owner holds them under, and whether the site says so | **Partly answered.** Inputs: the owner states no third-party material was used ("Nothing, or only my own"), confirmed for all nineteen pictures. Site: no credit for how they were made ("Nothing's needed"; the credit for the syllables is decision 11). **Licence: still the owner's to state**; recorded as "owner to state" until then |
| 10 | The order of the tiles | **Answered: "Rhythm, notation pitch seesong", read literally as Rhythm, Notation, Pitch, See Song.** The third order the owner has given; applied and shown on a contact sheet; one list item to change. Flags: the app is last, and Notation (built last) is second |
| 11 | The credit for the rhythm syllables: the owner's materials credit a named author and year. The wording is the owner's; if the syllables or the cards are anyone's published work, process rule 4's third-party path applies (a licence on the allow-list and an attribution). **It covers the whole Rhythm area, including the early years (EYFS) fruit version**, which the owner describes as the same syllables | Owner to state; needed before the menu is opened to the public (slice F). The Rhythm area was merged ahead of it at the owner's instruction on 2026-12-12 |

## Risks
- **Slice A is the largest and everything after depends on its format.** Mitigations: the model and loader land with no visible change first (cut point after commit 6), the canonical round trip and `compat-check` guard every later step, and the dual-write rule keeps older builds working.
- **Hashing and package memory.** `crypto.subtle` needs a secure context (a fallback covers plain http); JSZip holds a package in memory. Limits are documented, measured and refused explicitly, never truncated silently.
- **Provisional matching can still be confirmed wrongly.** The confirmation names the file, page count and sizes; hash identification supersedes it after the first confirmed save.
- **Whole PDF pages may not be recoverable for every PDF.** B2 commit 0 decides, before any implementation, and the dialog never promises more than the check proved.
- **Art provenance.** The owner's pictures carry content credentials saying they were created by Google Generative AI. Whether and how they can be published depends on the generator's terms and on the owner's jurisdiction, and that is for the owner to state; the records say what the files say, and the check stops an unrecorded file entering the repository. The owner states that no third-party material was an input to any picture (stated 2026-12-12, confirmed for all nineteen). That is a statement the repository records, not something the files let anyone verify: their credentials list input images, several with no credentials of their own, without saying what they were.
- **Hosting.** `/seesong` without a slash depends on Vercel's behaviour; checked on the preview (C.7), with `vercel.json` as the fallback.
- **Golden churn.** B2 rewrites every golden frame. It is the only slice that does, and its commits are marked [visual].
- **Safari.** Cannot be verified from CI. S reports in the non-blocking job, and F is gated on real-device results.

## Verification (every PR)
1. `npm ci`, then `npm run lint`, `npm run build`, `npm run test:unit`, `npm run test:e2e` (all green); from A also `npm run bench -- --compare main`, and `npm run compat-check` on PRs that change the format.
2. Tick the slice's acceptance table in the PR, item by item, with evidence from synthetic projects only.
3. Any new screen: screenshots at 1280×720 and 390×800 (light and dark) sent to the owner before the PR is marked ready; accessibility-tree snapshot; keyboard-only test.
4. Privacy check on commit text, PR text and added diff lines: no name, file name or content from private or third-party material. The check's pattern list is kept outside the repository.
5. One independent review pass per PR, as in Release 0. No other multi-agent runs planned.
6. Before F: the S matrix completed on real devices, Safari included. After F: a walk-through on the Vercel preview: `/` → See Song → save, package, reopen, fit a picture, export; Rhythm set → Backing export; Notation set → export; then the iPhone scroll-lock check.
