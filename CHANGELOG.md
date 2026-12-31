# Changelog

Intentional changes to what the app looks like or does are listed here, with the
tests whose expectations changed with them. Anything not listed is meant to be
unchanged; Release 0's regression suite checks that.

## Unreleased — Ensemble, stage 4, last part: a piece on paper, as a score and as each group's own page

**Where this comes from:** the owner's brief of 28 December, whose fourth stage this ends. A piece could be made into
videos, for the class and for each group, and nothing of it could be put on a music stand. The brief asks for each group's
part and a combined score to print, from the same piece as its videos and with nothing built a second time.

**PDF, one tile more in every row of the Export sheet**
- Beside all the parts it makes **one file: the score first, and then each part's own page.** Beside a part it makes that
  part's own page. A piece of one part has no score, which would be the same page.
- It is last in its row, under the picture that See Song's and Notation's PDFs have. Files are named as the videos are:
  `Mama don't allow.pdf`, `Mama don't allow - Melody.pdf`.
- It is made as a video is: a file at a time, in the order they were pressed, with how far it has got and Stop beside it.
  Once it is saved the sheet says what it is: "7 pages of A4: the score first, and then each part." It is made in the
  browser, and nothing is sent anywhere.

**What is on the paper**
- **The page's own lanes,** drawn by what draws them on the page and in a video. So a beat has the number it has there, and
  what a part waits is counted, a part that starts again says which time it is, and one that has finished stops. A tune is
  on the stave, a rhythm on its one line with its instrument under it, or a part is on cards: whichever its lane shows.
  Nothing on paper is lit.
- **Nothing is asked.** A page is A4: the score's the wide way up, a part's the tall way. A line is whole bars. A piece is
  set out on as few pages as may be, with no lane lower than 22 mm on a part's page or 15 mm in a score, and is then made
  as large as those pages have room for. (A score of more than ten parts has lower lanes; the page takes eight.)
- **A line is the same bars for every group.** Every part's own pages have the same beats on the same line, so "from the
  third line" is one place for the whole class.
- **A part's page is headed as its video is:** its picture and its name, large, on its colour. The piece's name and its
  tempo are beside it, and which page it is where there are several. The score has the piece's name, beside the picture that
  stands for all the parts.
- **Which time through a part is stands clear of its cards.** `2nd`, `3rd` and the rest are as large as the bars' names. On
  the line where one is written the cards stand under it; on every other they are in the middle of their lane. They are
  one size on all of them.
- **A part that finishes early has no empty lines.** What is left of the piece is named under its last: `Bar 9` to `Bar 16`,
  up to the double line that ends the piece.
- **The song is seven pages:** a score of two, with four bars on a line, and one page for each of its five groups, with two.

| | The song's score | A group's page of the song |
|---|---|---|
| A lane is high | 15.2 mm | 22.2 mm (Claps, which finishes half way, 28.5) |
| A beat is wide | 14.4 mm | 21.0 to 22.4 mm |
| The bars' names, and the beats' numbers | 7.7 and 9.0 point | 8.1 and 9.4 point |

A shorter piece is larger: one of two bars has lanes of 38 mm in its score, and of 57 mm on a group's page.

**Where a PDF cannot be made, that is said**

| Where | What is said or done |
|---|---|
| A part that this version cannot show | Its own PDF and the whole piece's are off, with what the page says of that part. The other parts have theirs |
| A picture that is on it could not be fetched | "A picture could not be fetched, so no PDF was made. Check the connection and try again." No page is made with a card missing |
| The browser has nothing to pack a picture with (one from before May 2023) | Each page is a JPEG in the file. No difference can be seen; the file is half as large again |
| Anything else, the device refusing the file among it | "The PDF could not be made, so nothing was saved. Press Save, load this page again, and try once more." |

A part that is silent, or has a sound that this version has not got, is printed as any other; and so is every part in a
browser that can make no video.

**The white paper behind a stave has four round corners now,** on the page, in videos and in See Song's three lanes as well
as in print. The two at its left were square, and those of a rhythm's line beside it round: the stave painted white ground
of its own over the paper that had been laid for it. It draws on that paper as it is now. The start menu's picture of the
three lanes is a copy of one of their golden frames, and is copied from the new one.

**A name that is too long is cut between two letters.** Some letters are two units long as a computer counts them, a picture
of a note (🎵) among them, and a long name with such a picture in it could be cut through the middle of one, which leaves a
mark for a broken letter. It could be so beside a lane, in a video, in the name of a saved file, and in the name a part is
given from its board's. Each is cut after a whole letter now, with its accents. On a group's printed page the piece's name,
where it is one long word, goes on to a second line.

**What it costs.** The page starts with 279,632 bytes of script, 105 fewer than before (the limit is 280,000): two
pictures that only the sheet shows come with the sheet. What is new comes when Export is pressed, which fetches 12.6 KB
more than it did. In a built copy of the app the song's seven pages took 1.2 to 1.5 seconds from the press to the file,
which is 4.0 MB, and Melody's one page about a quarter of a second (0.4 MB). On a processor slowed four times they took
7.5 and 1.2 seconds at the most, and the page was never without a new drawing for longer than 0.56 of a second.

**Not as tidy as it could be**
- **Each page is one picture.** Its words cannot be selected or searched, and a screen reader is read the file's title and
  nothing of its music.
- **A score of several parts is small print:** at the song's five, a card is 10 mm across. It is for whoever leads; a group
  has its own page.
- **A4 alone.** On other paper a printer scales it.
- **In a score with low lanes the thick line that ends the piece** reaches up to 0.8 mm past the stave's own paper. (It is
  as thick there as on the lanes round it.) And which time through a part is lies over a short piece of the stave's top
  line there: no clef, no sharp or flat before the first beat and no note of a whole beat is under it, in any key, but a
  run of semiquavers in the middle of a line can have the end of its beam there. The song's melody is the only music in
  the app that has them, and it starts again at the head of a line.
- **A part's own PDF is not made where the picture for all the parts could not be fetched,** though that is not on it. The
  same press makes it once the picture comes.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `ensemble.spec.ts`, the names a reader is given | "Export: videos to save" | "Export: videos and PDFs to save" | what the sheet makes |
| `ensemble-export.spec.ts`, what each row has, a piece of one part, and a silent part | one file, two and one | a PDF more in each; a silent part's PDF is on | above |
| `ensemble-export.spec.ts`, a browser that can make no video | every tile off | every video's tile off, and every PDF's on | pages need no encoder |
| `ensemble-export.spec.ts`, small windows; and what is fetched before Export is pressed | the last tile is in the window; nothing of the videos' | every tile of the last row is; nor anything of the pages' | the new tile, and its code |
| `arrangement-resources.test.ts` (unit), what a piece offers | one file for all the parts and two for each | two, and three | above |
| `ensemble-pictures.test.ts` (unit), the pictures of a part alone and of the piece without one | among the page's | among the sheet's, which come with it | the page starts lighter |
| The three lanes' golden frames, all 46 (`golden.spec.ts` 22, `golden-board-lanes.spec.ts` 24) | the stave's paper is square at its left | it is round at all four corners. Nothing else differs: 44 to 388 dots a frame, in the corners and in the paper's outermost two rows and columns | above |
| `build.spec.ts`, what the Ensemble page does not start with | scripts by their names: "export-sheet" and "render" | scripts by words in them: the sheet, what writes a PDF, what makes a video | two pages share a script, and the bundler now names it "paper" |

What the videos' tests and the pages' both use has moved to `test/e2e/support/export-sheet.ts`; and `made` there looks at
the name that the page itself gives a file, since a browser puts an ending on a name that has none.

**New tests.** `test/unit/ensemble-paper.test.ts`, 41: how a piece is set out at every length, in every time and with every
number of parts, and what is on a sheet. `test/unit/pdf-file.test.ts`, 7: the file, opened by another program.
`test/e2e/ensemble-paper.spec.ts`, 20 (one also runs in Firefox and WebKit): a PDF made as a teacher makes it, and read
back. Seven more in `lanes-parts.test.ts`, and one each in `lanes-draw.test.ts`, `stave-page.test.ts`,
`arrangement-edit.test.ts` and `arrangement-resources.test.ts` (unit); and two in `ensemble-export.spec.ts`.
`test/README.md` says what each looks at, and what the deliberate faults showed.

## Unreleased — Ensemble: Play answers at once, on a slow device too; and four faults of the part below, mended

**Where this comes from:** the part below made the example a song of sixteen bars, and said what that cost. The first
press of Play worked out the whole of its sound, and the page answered nothing until that was done. Three of the faults
were found by the automated reading of that part, which came after it was merged, and the fourth by a browser test in which
the browser itself stopped now and then. Each was shown with a failing test on the app as it was.

**The sound of a piece is worked out before Play is pressed** (`src/ensemble/ahead.ts`)
- It is begun as soon as the piece is on show, in steps of a few thousandths of a second, while the page has nothing else
  to do; and again after every change, for what is new in it. So Play mostly finds it done, and begins in the press.
- **Pressed sooner, Play says Pause at once, and fills with its own yellow from the left as the sound is made.** Then the
  count-in begins. The page is drawn and answers all the while. Pressed again, the press is taken back. A tempo changed, a
  beat stepped to or a part chosen meanwhile is what is heard. After 0.7 seconds a screen reader is told "Getting the sound
  ready...".
- **There is a third of the work there was.** A bell is the same sound however long its note is held, and was worked out
  again for each length: the song's 23 different sounds were worked out as 51.
- **What is heard has not changed.** Thirty-six mixes were put beside the same ones from the app as it was: the song and the
  tests' piece, each at six tempos, whole, with one part alone and without that part. Of 43.6 million samples none is
  another number once it is written with the sixteen bits a file keeps.

| The first Play of the song, from the press to its count-in | Was | Now |
|---|---|---|
| Pressed three seconds after the song is opened | 0.81 s | **0.14 s** |
| … on a processor slowed four times | 3.6 s | **0.36 s** |
| Pressed as soon as it is opened | 0.85 s | **0.53 s**, and Play says Pause after 0.06 |
| … on a processor slowed four times | 4.2 s, with nothing drawn | **2.4 s**, and Play says Pause after 0.5 and fills |

(Built copies of the app before and after, in Chromium on one computer; the middle one of three.)

- **Two presses of Play in one place within half a second are one,** as they are on the page's other tiles, on any device.
  The second was Pause where the first had been answered by then.
- **What it costs.** 3 KB more of script: the page starts with 279,737 bytes, where it started with 276,331. The limit that
  `build.spec.ts` holds is 280,000, so whatever is added to it next has to take something out first. And memory: the mix of
  the piece on show is kept from its opening, where it was made at the first Play. That is 20 MB for the song, and about
  100 MB for a piece of five minutes, the longest there is.

**Four faults of the part below, mended**
- **A tab that was behind could be loaded again with something half typed in it.** A piece may be open in two tabs, and the
  one that is behind is loaded again when it is come back to. A tempo or a name typed there and not yet entered went with
  it. Such a tab is left as it is now, as one that plays is.
- **Undo, pressed while a saved piece was being read, said that it "is not added", and then the piece opened.** (A saved
  piece given to Add on an empty page.) The file was read twice, and could be let go of only before the second time. It is
  read once.
- **On a part's own page, a yes to any question let the page be left unasked for a second and a half.** Clear asks one, for
  instance. The browser's question about a changed part was held back after it, so its Back, pressed just then, took the
  change away with nothing said. Only a yes to leaving holds it back now (Start Over's, and the page's own ways out).
- **A tab that was behind sent for its page twice when it was come back to.** The browser says twice that a page is come
  back to, once that it is in sight and once that it has the focus, and the page answered both. The first request was
  dropped two thousandths of a second later, which nobody could see. But with a test tool holding the tab, Chromium itself
  stopped now and then, and took every tab of the piece with it: 17 times in 198. It is a fault of its own, in the part that
  test tools and the developer tools use. With the tool gone before the page was sent for, as on a teacher's computer, it
  did not stop in 196. The page asks once now, and with the tool holding it Chromium has not stopped in 174.

| Test | Was | Now | Why |
|---|---|---|---|
| `ensemble.spec.ts`, the `played` helper | reads at once what was given to be heard | waits first until Play is not waiting for its sound | Play may be pressed before the sound is there |
| `ensemble.spec.ts`, Play under a finger on a phone (two tests) | a second tap, as soon as may be, pauses the piece | one 0.7 seconds later does; two within half a second play it. Neither opens a part's settings, as before | two presses in one place are one |

New: `test/unit/ensemble-ahead.test.ts` (12), `test/e2e/ensemble-play.spec.ts` (16), six tests in
`arrangement-song.test.ts` and three in `tune-sounds.test.ts` (unit), three in `ensemble-edit.spec.ts` and one in
`ensemble-saved.spec.ts`.

## Unreleased — Ensemble's example is a song with its melody, "Mama don't allow", for five groups; and a beat of a tune may hold several notes

**Where this comes from:** the owner, 30 and 31 December: a song a class sings, to be the example that shows what
Ensemble is. The example until now was the piece the tests are run on: eight beats that put four parts in four different
states at once. It showed what the page can do, and was not music a class plays. A first version of this left the melody
out, since the page wrote whole beats only and the melody is semiquavers. A song without its melody is an accompaniment,
so the page learned to hold one.

| Where | Was | Now |
|---|---|---|
| Ensemble, the Example tile | "Example piece": Drum, Tune, Bells and Fruit; eight beats at 80 | **"Mama don't allow"**: Melody, Notes, Chords, Claps and Stamps; sixteen bars at 72 |
| … the tile's name to a reader | Example: see a piece of four parts | Example: see a song for several groups |
| … what a reader is told as it opens | An example piece of four parts is open: a drum that repeats, a tune, bells that come in on beat five, and fruit that finish after beat four. | "Mama don't allow" is open, an example of five parts: the melody, its long notes and the chords go through it twice, claps answer in the first verse, and stamps come in for the second. |
| A tune on the stave, in a piece | one note, or a rest, to a beat; the key's own notes | also quavers, semiquavers and dotted quavers, their rests, a note held over from one beat into the next, and flats, naturals and sharps |

**What each group has** (`src/teach/arrangement-song.ts`)
- *Melody*, on the stave in C, heard as a xylophone: what is sung, note for note. Semiquavers and quavers, a syncopation
  whose last note is held over into the next beat, and B flat, E flat and G flat in bars five and six. Eight bars,
  twice.
- *Notes*, on the stave, heard quietly as a soft organ that holds them: the same melody made easy, for a group that is
  not ready for it. Its long notes, where they keep to whole beats and the white notes; rests through bars five and six.
  Eight bars, twice.
- *Chords*, as bells: the root of each bar's chord (do, sol, fa). Eight bars, twice.
- *Claps*, as fruit characters: two claps in each bar where the singing stops (bars two, four and eight), in the first
  verse; then they have finished.
- *Stamps*, the same rhythm as notes on one line for a hand drum: they wait eight bars and answer in the second verse.
- **The melody is over the rest.** With every part as loud as it is, the others together, the held organ most of all,
  covered it: it was the louder in nine of the twenty-four beats of a verse it sounds in. *Notes* is set to Quiet and
  *Chords* to Medium, and it is the louder in twenty-two; the other two are the short last note of a line. These are the
  page's own "How loud", there to be changed.

**A beat of several notes, on the stave** (`src/notation/stave-broken.ts`)
- **All of it is inside the beat's one box, and the box is as wide as every other.** What is inside is written smaller
  where it has to be. Its heads, flats, flags, beams and rests are placed so that each is in the box and none is on
  another. No card and no beat is drawn wider or narrower to show how long a note is.
- The notes of a beat are beamed together, the beam going on over a short rest between two of them. A note that is alone
  in its beat has its flags. A note held over from one beat into the next is written in both, and tied.
- A flat, a natural or a sharp stands before a note once in its bar, as printed music has it. A lowered note is no
  bell's, so with Bell colours on its head is ink.
- Beside a rhythm on a line that divides the same beat, the two begin at one place, and what sounds together stands
  together.
- A piece with such a tune is drawn no smaller than its semiquavers can be told apart at: a beat's column is 45 pixels
  at the least, where it may be 36 in any other. So the song opens with about six bars in sight on a laptop, and one on
  a phone.
- To a reader each beat is said note by note: "Melody: G (held on), G, E".
- **The handle of such a tune, once it is chosen, ends over what the tune begins with.** It stands on the beat's edge, as
  tall as its lane, and the first of several notes is close to that edge. At the size the song opens at, it lay on half
  of the first note, and on the whole of a flat before one. It ends 3 px over the first head now, or over the flat,
  natural, sharp or short rest that comes first, as it does for a rhythm on a line. What a finger presses is as tall as
  the lane still. (Found by eye, with the melody chosen: no test had looked under a handle on a stave.)

**Play, pressed again while the sound is being made, is not taken for Pause.** A piece's sound is worked out whole as
Play is first pressed, and the page answers nothing until it is. The song is eight times as long as the piece it
replaces: that takes 0.8 seconds here, and 2.7 on a processor slowed four times, where the other piece takes 0.65. With
nothing to see for it, Play is pressed again; and the piece was paused as it began, so two presses played nothing. A
press made before the last one was answered is now for what the button still said. The wait itself is still there: to
have a long piece answer at once, its sound would have to be made a little at a time before it is asked for. (It is now:
the entry above.)

**What it does not do yet, and says so**
- **No page writes such a tune.** The example has one, and so has a piece saved from it. Notation's Create writes whole
  beats, as before. So Edit (below) opens nothing for it, and says why: `"Melody" has beats of several notes, which no
  page here can write yet.` The song's four other parts open.
- **No cards show one.** The bells, the hand signs, the syllables and the note cards have one note to a card. Its part
  is offered the stave and nothing else, and a piece that asks for cards is told "has beats of several notes, which no
  cards here can show. The stave can."
- **Quarters of a beat, and no triplets.** A triplet can be written on a line, and not yet on the stave.
- **A piece with one is of a new kind** (3, where a rhythm on a line made it 2). A version of the app from before this
  says that a newer one saved it, and opens nothing of it. Every other piece is saved as it was, for older versions to
  open.
- **A saved board cannot hold one.** The music of a board is what it was, and a board that claimed one would be refused.

**What is not in the song:** its words. No lane takes a board of words yet.

**Where the song is from.** It is an old one, sung as a traditional song; a recording of 1929 credits it to its pianist,
who died in 1955. The notes of the melody and the names of the chords were written out by hand from the music the owner
gave for it. Nothing else of that music is here, nor any recording, words or symbol set. Whether this writing-out of the
melody may be published is unverified, as the record of the pictures has it for those.

**The piece the tests are run on is still theirs, and is no longer in the built page.** The test hook puts it under the
Example tile (`fixture`), so each test of that press is still a test of that press. A built page has no hook, and so no
such piece.

**What it costs.** 13 KB more of script on the Ensemble page, which is the drawing. With the two parts below it, one of
which fetches the readers of saved boards once the page stands, the page starts with 276,331 bytes in ten files, where it
started with 275,837. `build.spec.ts` holds it under 280,000, as it did.

| Test | Was | Now | Why |
|---|---|---|---|
| `ensemble.spec.ts` and `rhythm-line.spec.ts`, the `example` helper | pressed the Example tile | calls the hook's `fixture`, then presses the tile by its new name | the tile opens the song |
| `ensemble.spec.ts`, the double press on Example, and the first screen's names | the tile's old name | its new one | as above |
| `build.spec.ts`, the Ensemble page | Drum, Tune, Bells, Fruit; "Beat 1 of 8" | Melody, Notes, Chords, Claps, Stamps; "Beat 1 of 64"; the song is in the script, and the tests' piece is not | the built page opens the song |
| `arrangement.test.ts` and `arrangement-file.test.ts` (unit), the kinds of a piece | up to 2 | up to 3 | a tune with beats of several notes |
| `ensemble.spec.ts`, a piece from a newer app | kind 3 is refused | kind 4 is | 3 is this one's |

New: `test/unit/stave-broken.test.ts` (46), `test/unit/broken-beats.test.ts` (14), `test/unit/arrangement-song.test.ts`
(20), five tests in `lanes-parts.test.ts`, and twenty browser tests in `ensemble.spec.ts`: seventeen on the song ("the
example is a song"), and three on Play pressed again, by the mouse, a finger and Enter.

## Unreleased — Ensemble, stage 4, first part: a piece is made into videos, for the whole class and for each group

**Where this comes from:** the owner's brief of 28 December, whose fourth stage this begins. A piece could be built, heard
and kept, and nothing could be taken from it to a class. The brief asks for a follow-along video of the whole ensemble,
for each part's own practice in the ensemble's time, for the ensemble with one part's sound left out, and for paper; and
that none of them has to be built a second time. These are the three videos. Paper is the part above.

**Export**
- **Export** is a new tile in the bar, after Next, under the picture a video has on the Create pages. It opens a sheet
  over the page. A piece that is playing stops.
- **The sheet has a row for all the parts, and a row for each part** in its lane's colour, with the picture and the name
  its lane has. All the parts have one file, **Video**. A part has two: **Alone**, the part by itself, and **Without**,
  the whole piece with that part's sound left out, for the group that plays it. A piece of one part has one row and one
  file, since the three would be the same.
- **A press makes the file** and gives it to the device as a download, named after the piece: `Mama don't
  allow`, `Mama don't allow - Melody alone`, `Mama don't allow - without Melody`. Where two parts' names would make one file's name, each has the
  number of its lane before it.
- **Several can be pressed.** They are made one at a time, in the order they were pressed. What is being made is named at
  the foot of the sheet, with how far it has got, and **Stop** beside it. One that waits is taken out by a second press.
  One that is saved has a tick. Stop saves nothing and lets go of what waited.
- **Nothing is half made unseen.** Close and Escape stop a file that is being made, and shut the sheet at the next press.
  The browser asks before the page is left with one half made, and not once the sheet is shut. The screen is kept awake,
  where the device can do that, until the last is done.
- **Stopped, it is over at once,** whatever the browser is in the middle of. It says so, the page can be left without
  being asked, and the next file can be begun. (A slow device may take seconds to write a sound, and See Song's renderer
  waits for that before it sees the stop. The sheet no longer waits with it.)
- **Each tile is a picture and one word,** as the page's are, and says the whole of what its file is to a screen reader:
  `Without: a video of the whole piece, without the sound of "Drum"`. A file being made, waiting or saved says so too.

**What a video is**
- 1280 by 720, thirty pictures a second, with sound: an MP4 where the browser can make one, a WebM where it cannot (what
  plays a WebM is said once, with the first file). See Song's own renderer makes it, in the browser. Nothing is sent
  anywhere.
- **It is as long as the piece is when it plays:** its count-in, its beats, and the ring of its last sound. The song's
  is 57.3 seconds. A piece's videos are all as long as one another, so a group's own can be started with the class's.
- **The whole piece** is the page's lanes, a page of them at a time, each with its picture and name at its head. The beat
  that sounds is lit down every lane, between two dark lines. In the count-in a number on a white disc counts up, as the
  page counts, with a dot for each of its beats. Once the piece is over nothing is lit. A part that is not heard has the
  sign for that on its head.
- **A part alone** has its name over it and two lines of its lane: the line being played keeps still, and the other turns
  to what comes next. A piece of one line has that line in the middle. The part is where it is in the piece: what it waits
  is counted, and it greys when it has finished. It is heard here though it is silent in the piece.
- **Without a part,** the picture is the whole piece's, with a ring in that lane's colour round the part's lane and the
  not-heard sign on its head; every other part that the piece lets be heard is heard.
- **What is seen turns with what is heard.** Each picture shows the beat that sounds in the middle of its thirtieth of a
  second, worked out in whole numbers from the tempo, so no rounding moves a turn. The sound is the one Play gives: the
  same samples, from the same place in the code.

**Where a file cannot be made, that is said, and nothing is made that is not what it says**

| Where | What is said or done |
|---|---|
| The browser makes no video with sound: it has no encoder for the pictures or for the sound, or none that takes pictures of this size | As the sheet opens: "This browser cannot make a video with sound. Press Save, and open the piece in Chrome or Edge on a computer." Every tile is off |
| A file that would hold nothing it is for: a part alone that makes no sound, or the others where none of them is heard | Its tile is off, and a press on it says why |
| A part that this version cannot show or play | Every file it would be seen or heard in is off, with what the page says of that part |
| A card's picture could not be fetched | "A picture could not be fetched, so no video was made. Check the connection and try again." No video is made with a card missing. The same press makes it once the picture can come |
| What writes the file could not be fetched | "What makes a video could not be fetched. Check the connection. If it still cannot, press Save and load this page again." |
| The making broke off part of the way | "The video stopped part of the way through, so nothing was saved. Close other tabs and programs, and try again." |
| Anything else, the device refusing the file among it | "The video could not be made, so nothing was saved. Press Save, load this page again, and try once more." |
| Export is slow to come, or does not come | "Fetching Export..." after seven tenths of a second; or that it could not be fetched, and what to do |

One file that fails lets go of those that waited behind it: what stopped it would stop them.

**A piece gone on with in another tab, while Export is open.** A tab that is behind another is loaded again when it is
come back to (stage 3). With its Export sheet open it now waits: the sheet, and the file it may be making, are of the
piece as that tab has it, and loading the page again would have dropped them, or had the browser ask about leaving. It is
looked at again as the sheet is shut.

**What it costs.** The page starts with 6 KB of script more: 2,600 bytes in its own (the tile, the fetching of the sheet,
and the pictures of a part alone and of the piece without one), 2,660 in the lanes' drawing (below), and 693 in what it
shares with other pages. The whole is given above, with the song. The sheet, with what paints a video, is 10,202 bytes and
comes when Export is pressed, with See Song's renderer (12,890). What writes the file comes when the first file is asked
for: 813,271 bytes, the library that See Song's own videos are written with. Here, on four processors and no graphics
card, a piece of 16 bars at 72 a minute (57 seconds of video) took 8 to 10 seconds a file, and each file was 5 to 10 MB.

**Not as tidy as it could be**
- **Where the browser cannot make a video with sound, there is none.** Nothing is recorded as the piece plays instead:
  that would take as long as the piece for each file, and would be another way of making one, with its own faults. The
  sheet says which browsers can.
- **A video is made in the tab that asked for it.** With that tab out of sight a browser may give it little time, and the
  making waits. The sheet does not say so.
- **A part made silent in the piece is heard in its own "Alone" file.** That is what the file is for. Its tile does not
  say that it differs from what Play gives.
- **A script that did not come is not asked for again by every browser.** The Chromium these tests run in (153) keeps the
  failure for as long as the page is open; a newer one (158) asks again at the next press. The words say what works in
  both: load the page again. The piece is kept.
- **The lanes' drawing is one, for the page and for a video.** So what only a video draws (a lane's head with its picture,
  the not-heard sign, the dark lines beside the light) comes with the page, as 2,660 bytes of its start.
- **Two pictures stand in** for ones the owner may want to draw: a video of a part alone, and of the piece without a part.
- **Paper is not here:** a part's page and the score, as PDF, are the part above.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `ensemble.spec.ts`, what is on the bar, in the order of the work | Play, Rewind, Back, Next, then Smaller | Export between Next and Smaller | it is what is done with a piece once it plays as it should |
| `ensemble.spec.ts`, how many pictures the page has (four places), the picture each control has, and the names a reader is given | 17, 17, 24 and 18; no Export | one more in each; Export under the picture a video has on the Create pages; "Export: videos to save" | the new tile |
| `build.spec.ts`, the Ensemble page's scripts | nothing of Export's | the Export sheet and the renderer are scripts of their own that the page does not start with | above |
| `arrangement-parts.test.ts` (unit), what is wrong with a part | the part and what is said | and whether it is its lane or its sound | a file is off for the one where it shows the part, for the other where the part is heard |
| `ensemble-pictures.test.ts` (unit), the owner's logos on the page | six | seven: a video's is the sheet's first tile | it was drawn for that |
| `rhythm-line.test.ts`, `lanes-parts.test.ts` (unit), a page of lanes | asked for with or without labels | with or without heads | a head has a picture and a name; the page has them as buttons, a video has them drawn |

**New tests.** `test/e2e/ensemble-export.spec.ts`, 35 (one also runs in Firefox and WebKit): the three kinds of video made
and read back, and the sheet. `test/unit/film.test.ts`, 26: what a video shows, and its clock.
`test/unit/arrangement-resources.test.ts`, 11: the files a piece offers. Nine more in `test/unit/lanes-parts.test.ts`, on
the page of a video. `test/README.md` says what each looks at, and what the deliberate faults showed.

## Unreleased — Ensemble, stage 3, last part: a part is opened where it was made, changed there, and put back when Update is pressed

**Where this comes from:** the owner's brief of 28 December, whose third stage this ends. A part of a piece could be
moved, repeated, shown and sounded another way, and not one note of it changed: that meant finding its board's file,
opening it, changing it, saving it, taking the part out and adding the board again.

**Edit, and Update**
- **Edit** is the first of a part's buttons, under the picture of the section the part was made in: Rhythm, Pitch or
  Notation. It opens that section's Create page, in the same tab, with the part's music on it: its cards or its notes, its
  key, its time and tempo, its sound, and what is shown of its notes. There is nothing to undo there.
- **The page is the part's while it is open.** Its name is over the board, the way back in the bar is to Ensemble, and the
  one yellow button is **Update**, where Ensemble was. The other kinds of card and the section's activities are put away:
  they would be steps off this road. All else is the page as it is, its video, its PDF and practice among it. On a phone
  it opens with Update and the top of its board in the window.
- **Update puts it back,** in its own place in the piece, as one step that Undo takes back, and goes back there. The line
  under the bar says so, with what the change did to the piece ("The piece goes on to the end of bar 3: ..."). The part's
  lane has the focus, Undo is in sight, and no settings lie over the lanes. Until Update is pressed the piece is as it was.
- **What is the piece's own of the part stays:** its name and its lane, where it comes in, what it does when its music
  ends, how loud it is. So do the piece's tempo, count-in and steady beat. Where another was chosen on the board, it is
  said that the piece keeps its own. A sound chosen for the part in the piece stays as well, until another is chosen on
  the board.
- **No other part changes, and no other piece.** A copy of the part, and the same board in another place, keep the music
  they had. The board's saved file is as it was.
- **Beside what is said of two parts in two keys** there is a third way now, next to Try, which moves a part for this
  piece, and to leaving it as it is: Edit, with the name of the part whose own page can put it in the other's key.

**Nothing is lost, or changed, without a word**

What is changed in a part and not sent back is in no piece, and goes with the page. So every way out of that page asks.

| Where | What is said or done |
|---|---|
| The way back pressed after something was changed | It asks, and says that the piece is as it was. Staying is the answer in Update's colour. Where nothing was changed, it goes |
| The browser's own Back, or the page loaded again, after something was changed | The browser asks |
| A project opened over a changed part | It asks first, in the same words. A part that is as its piece has it is let go unasked |
| The way back pressed on the part's video | The question says where Update is: "stay, press Back, and then Update" |
| A picture of the teacher's own on the board, or a video made there | They do not go into the piece: Update asks first |
| Update pressed, and the piece slow to come | "Putting "Bells" back in your piece...", and the page takes no press and no key until it has gone |
| The part taken out of the piece meanwhile, in another tab | Update says so and adds nothing. The board can go as a new part, under the name the part had |
| The part changed in the piece meanwhile, in another tab | Update asks, and puts this board in its place only on a yes. Undo in Ensemble brings the other back |
| The piece could not take the part as it came back | It says so, and that the browser's Back goes to its board. Edit on another part says what that would lose, and goes at a second press. The board's own page asks before it is left |
| A tune put into a time that the piece cannot have, since another part is written in bars | Update is refused beside the stave, where it can be put right |
| Nothing changed on the board | "Nothing in "Bells" was changed.", and no step to undo |
| Update pressed while a card is still being drawn | It says that the board is not ready yet, and sends nothing |
| A project opened while the part's page is still loading | It is what the page has. The part is let go, and the piece is as it was |
| The new music has no cards for the way the part was shown, or does not fit where the piece had moved it | It is shown, or sounds, as its board has it, and that is told |
| A device that could not keep the piece | Edit says so and stays: the piece would not be there to come back to |
| A part made from stave cards, which no page makes any more, or on a sound this version has not | Edit is off. A press says why, and what to do instead |

- **Start Over** there puts the part back as it came, or as it was last sent, and says so. A project opened there takes the
  part's place, and the page is an ordinary one again.
- **A part saved as a file from its page** has its tempo, its sound, its count-in and its key, with no video made there.
- **The address says only that a part is open** (`#part`). The music waits in the tab's own storage, and goes with the tab.
- **A Create page with no part open looks and works as it did.** It starts with one script and 3 KB more. What a part's
  page needs beside (73 KB, most of it what keeps a piece) is fetched only where a part is open. Help says, under
  Ensemble, where Update is.

**A piece that is open in two tabs**
- **The tab that is behind is loaded again when it is come back to,** and shows what the other did. It waits while it
  plays, and while a board is still being read into it.
- **Changed without that, the two are two pieces from then on.** Neither is written over the other. The page says where
  the other is: "Another tab has changed this piece too. That one, "...", is put away: press Undo until it is back."
- **Edit in a tab whose piece another tab has put another in the place of:** the piece is on show on the device again
  before the page is left, so the part has its piece to come back to.
- **Use in Ensemble, pressed on a Create page, does not take away a tab in which a part is open.** Ensemble opens in a tab
  of its own for it, and the part's page stays, with what was changed on it.

**A saved board comes into a piece as it is in its file**
- **Two faults, both on the live site,** for all five kinds of card. A board's file has music in it only where a video was
  made of the board, and it is the video's. So a board changed after its video came into a piece by its file with the old
  music, and nothing said so. One saved before its video was refused as "not a board made from cards", which it was.
- **The cards on the board are read now,** as its own page reads them when the file is opened there, and what comes in is
  what that page's Ensemble button would send. It is so for files saved before this too: nothing in a saved file changes.
- **A file saved with its video on show gives the video's music,** as it did. So does a tune written on the stave, which
  keeps its music at every change. A file saved on any other view opens on its board, and is read so: one saved while
  its video was being made is one.

| Where | What is said or done |
|---|---|
| A board of bells or hand signs that has had no video: its file does not say its key | It is in the key last chosen on this device, as it would be on its own page, and the page says which: ""Bells" was saved without its key: here it is in C." Several are told of together, by the names of their parts |
| A key or a sound in the file that this version does not have | The key last chosen here, or the first sound, as on its own page, and that is said: "... was saved in a key this version does not have: here it is in F." |
| A card whose length cannot be read | It is not in the part. The page says how many there are |
| The app's letters, which a length is read by, did not come | The board is not added: "How long its cards are held could not be read. Check the connection and add it again." |
| A picture that is no card | It is no part of the music, which is said as it was of a video |
| Another page's cards on the board: all of its own taken off since its video, or one of its own before the others | It is the kind that most of its cards are of, as that page's button sends it. The others are pictures that are not played |
| The cards cannot be fetched, so the pictures cannot be told | The board is not added: "Its cards could not be checked. Check the connection and add it again." A kind that could not be checked ends the looking |
| The connection has gone quiet, and neither brings them nor fails | They are given up after 15 seconds, once for all that was asked for, the letters among them. It is so on the Create pages too: nothing more is asked for in the five seconds after |
| It takes more than a moment | "Reading the board...", and the page can be used meanwhile |
| A JSON file of something else | ""Register.json" is not a See Song project.", and what a part is, once |
| A project with no music in its file, open at its video: a song's, or a board's saved before 18 December | Refused, as it was. The words are true of both now: "a See Song project with no notes kept in it, so it cannot be a part" |

**While a board is being read, the page can be used, and one rule holds for whatever is pressed**
- **A board goes into the piece it was given to.** After New piece it is not the first part of the new one: "... was not
  added: the piece it was for is put away." After New and Undo it is in the piece that is back.
- **Boards given while others are being read are read with them.** The line that says so stays for as long as it is so.
  What there is to tell of each is told once, when they are all in, after what was told meanwhile.
- **Undo lets go of the board that is being read,** says "... is not added.", and takes back nothing else. For the first
  board of a piece, which has nothing else to take back, Undo and Redo come onto the start page once the reading is
  told, and go again when it is over.
- **The page is not left with a board on its way in.** Edit says to wait, and to press it again in a moment. The way back
  and the browser ask.
- **The line does not come while a button is held down:** it would move what is under the pointer.

**The Ensemble page starts lighter**
- By 19 KB of script. What reads a saved board, with the project's own readers, was fetched before the page could start,
  for a piece that has no use for it too. It is fetched once the page stands. (The melody and the videos, above, take as
  much again.)
- So it is there by the time a board is chosen, and a page left open still adds a tune, or a board saved with its video on
  show, after the connection has gone. (A board of cards saved with its board on show needs its cards: below.) Where it
  could not be fetched, the board is not added. The page says so, and what to do, and the piece is as it was.

**Not as tidy as it could be**
- An ordinary board on a Create page, loaded again, is lost with nothing asked, as it was. Only a part's page asks.
- The Ensemble page is loaded again as the part comes back, so Undo has that one step, and not the ones before it.
- The key of a board of bells is chosen under its video's Audio, as it always was. It goes back with the part.
- To tell a saved board's pictures, the cards of its kind are fetched: 0.4 to 1.2 MB the first time, with those its lane
  shows. A board that has had no video does not say of what kind it is, and may fetch two kinds; one that mixes kinds
  fetches kind after kind until each picture is known. So a board of cards saved with the board on show cannot be added
  without a connection, where one that had a video could be, with its music.
- Where Update was pressed and the piece does not come, the page takes no press for ten seconds, and then is one to work
  on again. Nothing says when that is.
- Audio changed on a board's video and Back pressed within a quarter of a second: the page's Ensemble button sends the
  new tempo and key, and its saved file has the old ones. It is older than this, and so it is on the live site.
- With the keyboard alone a card that came with the part cannot be chosen on the board. With the browser's text at 150%
  or 200% the words under the Create page's buttons run into each other. In forced colours nothing marks Update as the
  next step, and the two buttons of a question have no edge. All three are of the Create page as a whole.
- In a window too narrow for a long name, the end of it is under the pointer only. A finger has no way to it there.
- With Edit before them, a part's other buttons are one place further to the right. On a phone 390 pixels wide "Move down"
  now opens right where More was, so a tap on it within 0.4 seconds of the one on More is taken for the second of a double
  tap, and does nothing. (It was a strip of "Move up" that lay there.)
- It was tried in one browser, on a computer: no tablet, no phone, no teacher.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `ensemble.spec.ts`, a part's buttons, what may be on the page without a picture, and the names a reader is given | seven buttons, five kinds, and no Edit | eight, with Edit first; six; and the names of Edit | Edit is new |
| `ensemble.spec.ts`, a part opened with the keyboard | the focus on Settings | on Edit | it is the first of them now |
| `ensemble.spec.ts`, what may be done about two parts in two keys | Try | Try, and Edit beside it, for the part whose page can make the change | as above |
| `ensemble.spec.ts`, what lies under the second tap of a double tap (three tests), and the first button in line with what is under it (two) | More, Close and Settings where they were | one place further right, and Edit under a finger that taps a lane's head twice: the page is not left | as above. What the page does with a second tap is as it was |
| `ensemble.spec.ts`, a page brought back by the browser as it was left, where another page has been at work since | loaded again whenever what is kept is another piece | loaded again where the piece on show is still on the device, as it is or put away | a page whose piece is nowhere on the device has the only copy of it |
| `build.spec.ts`, the Ensemble page's scripts | nothing of the reader of boards | it is a script of its own that the page does not start with | it is fetched once the page stands |
| `read-board.test.ts` (unit), a song's project | "… but not a board made from cards or a tune written on the stave, so it has no music to bring in." | "… with no notes kept in it, so it cannot be a part." | a board's video with no music in its file was told the first, and it was not true of it |
| `read-board.test.ts` (unit), JSON that is not a See Song project | "… could not be opened as a See Song project. Invalid project file. Must be a See Song project. A part is …" | "… is not a See Song project. A part is …" | it said one thing three times |
| `read-board.test.ts` (unit), what is read of a board | its music, its file, and how many pictures are not played | and how many of its cards could not be read | above |

## Unreleased — The key is named, and nothing says that do is a pitch; in Pitch's settings do is Movable or Fixed

**Where this comes from:** the owner, 29 December: the app is never to say that do is a pitch. Do is the first note of the
scale in whichever key is chosen, and the choice is whether that key moves from round to round or is fixed. What the app
played kept to that. Thirteen of its sentences did not, and nor did two of its pictures: in the video of a board of bells,
and in Ensemble, each note's pitch was written under the stave, and so over its bell.

| Where | Was | Now |
|---|---|---|
| The video of a board of bells, in Lanes grid | do is C | Key of C |
| … in Lanes, which it opens in, and in Lanes grid | each note's pitch, over the bells | no pitch. See it on the stave, which has no bells beside it, writes them |
| See it on the stave | …, with do on B flat: the Key in Audio. | …, in the key of B flat: the Key in Audio. |
| … where the stave cannot write the key | Do is on E flat, a key of three flats. | The key is E flat, which has three flats. |
| … what a reader is told of each note | B flat, Do: a minim, 2 beats | B flat: a minim, 2 beats |
| Practise the pitch, the tile that sounds do | Do: G | Do |
| … what a reader is told as it is pressed | Do is G. | Do, in the key of G. |
| … what a reader is told of the tune | 4 notes, with do on G. | 4 notes, in the key of G. |
| Ensemble, a tune on the stave, or on stave cards, in a piece with bells or hand signs | each note's pitch, over the bells | no pitch, which the part's settings say, and why. In a piece with neither, its pitches are there |
| … written note cards in such a piece, each of which is a pitch's name and no more | the names, over the bells | the same notes on the stave, with no names. The part's settings say so, and why |
| … the settings of a part of bells or hand signs | Do is on | Key |
| … the key it is in | do on C | in C |
| … two parts in different keys | "Bells" has do on C. | "Bells" is in C. |
| … what may be tried | Try "Bells" with do on G | Try "Bells" in G |
| … written pitches | with no do | with no key |
| … a piece file that is refused, on what a part's "tonal" may be | "do" (the pitch do sounds on) | "do" (scale points, in the key they are heard in) |
| Teaching settings, Pitch: where do is | Do moves; Do stays; Do stays on | **Movable**; **Fixed**; Fixed in the key of |

- **Only words change,** those pitches among them. Every tune, board and piece sounds as it did, and is saved as it was. The
  settings begin as they did: Movable; and the key do is fixed in is C until a teacher presses another.
- **A tune written on the stave keeps its pitches in its video,** as Show the pitch on Notation's page says: on at first.
  The start menu's picture is a frame of such a video. In Ensemble what each part is set to is kept with it, and it is
  followed again once no lane of the piece is in do re mi. "Written note cards" is not offered to another part till then.
- **A board of bells is "in C", not "in C major".** It says no more of its key than the teacher chose. A tune written on
  the stave has a key signature, and is still "in G major".
- **In Practise the pitch the tune's own pitches still stand under its bells.** The view is for hearing a written tune as
  steps of its key, and shows both.
- **All 24 golden frames** of a board of bells have plain paper where the pitches were. The twelve in Lanes grid differ in
  the second line of the fourth square too.

**Tests whose expectations changed**

| Test | Was | Now |
|---|---|---|
| `board-stave`, `compile-pitch-board`, `board-lanes` and `lanes-draw` (unit); `pitch-stave`, `notation-lanes` and `notation-lanes-start` (browser) | with do on …; do is … | in the key of …; Key of … |
| `arrangement`, `arrangement-demo`, `arrangement-edit`, `arrangement-parts` and `arrangement-rehearsal` (unit); `ensemble.spec.ts` | has do on …; Do is on; Try … with do on … | is in …; Key; Try … in … |
| `pitch-practice.spec.ts` | Do: G; Do is G. | Do; Do, in the key of G. |
| `resources.spec.ts` | Do moves; Do stays; Do stays on | Movable; Fixed; Fixed in the key of |
| `board-stave` (unit) and `pitch-stave.spec.ts`, what a reader is told of each note | B flat, Do: a minim, 2 beats | B flat: a minim, 2 beats |
| `golden-board-lanes.spec.ts`, 12 of its 24 frames | do is C; do is B flat | Key of C; Key of B flat |
| `golden-board-lanes.spec.ts`, all 24; `board-lanes` (unit) | the pitches under the stave | none |

**New tests.** `test/unit/do-and-key.test.ts` reads every string in the app's code, and its four pages, for do said to be a
pitch or on one, and what a reader is told of a board's notes for a pitch and its solfa name together.
`notation-lanes.spec.ts` reads what a video writes of its key, in two keys, and that no pitch is written over a bell;
`lanes-draw.test.ts` reads that in every key the stave can write, and `lanes-parts.test.ts` in a piece: over bells, over
hand signs, and with neither, whatever the other parts are shown as. `ensemble.spec.ts` reads it on the page for written
note cards: their pictures, what their settings say, and the note cards again once the bells are gone.

## Unreleased — The fruit cards have no name on them, and their rhythm syllables can be taken off; a saved board is carried on whole

**Where this comes from:** the owner, 29 December: the fruit's word makes a tile cluttered, and the rhythm syllables are to
be a choice.

| | Was | Now |
|---|---|---|
| A fruit card | The fruit's name, its note, the character, its rhythm syllables | Its note, nearly a third larger; the character; its syllables |
| Its syllables, and Shh's word | Always there | There, or taken off with **ta di** beside the cards on Rhythm's Create page. Without them the note and the character are larger again |
| The box for the hand signs' words | Show the word | **do**, as the cards write it. "Show the word" is read out, and is under the pointer |
| What either box was left at | Forgotten when the page was left | Kept on the device, for each of the two pages by itself |
| The switch for words in the teaching settings | On the hand signs and the stave notes, which it named in a sentence | On the fruit cards too. It shows a card of each kind it works on, with its word or without as the switch is |

- **Wherever a fruit card is drawn it is the new one:** beside the board and on it, in its video, on paper, in the
  ready-made sets, in the activities and in Ensemble. The button for a card is still called Beet or Cherry, under its
  picture and to a reader: that is how a card is asked for.
- **One press changes every card on the board,** as one step of Undo. The cards placed next are the same.
- **Nothing is drawn anew.** Each thing on a card is cut from the picture the owner supplied and put down again on the same
  card, larger, where the name was (`docs/brand/make-fruit-cards.py`). The supplied cards are kept as they were.

**A board that was saved before is carried on**
- It opens with the cards it was saved with, the fruit's names on them. A card added to it is one of the new ones, and the
  box, pressed off and on again, changes the others for them.
- **A board of bells, hand signs or written note cards that was saved before its video was made could not be made into one
  once it was opened again.** "Put at least one card on the board first." was all it said, with its cards in sight. One
  opened with its tracks (Save all) and given one card more made a video of that card alone. Both were so before this.
  The length of a held card is drawn on it by the browser, and a page knew only the pictures it had drawn itself.
- So a card on an opened board is known by how it looks, with or without its word, and as an earlier version of the app drew
  it. How long it is held is read in the corner it is written in.
- **An opened video is played as it was saved:** its sounds from the music in its own file, its cues where they are, at any
  tempo, sound, count-in or key. How its pictures look is not asked. (It was made afresh from the cards on its board. One
  that had been changed in See Song came back in another order, or with other sounds.)
- **A song of the teacher's own, given to it in See Song, stays the video's song.** With that song on the page a change
  under Audio leaves the video as it is, and the page says why, naming the song. Where the file has the song's name and not
  the song, its cues say whose they are. On the song's beats they are left alone, with nothing made for them. On the
  board's, the audio is made of the board's own sounds, and that is said.
- **A card that is shown only in the count-in** has no time where no count-in is chosen. It has its own again with the next
  that has room for it.
- **A picture of the teacher's own is no card, though it was made from one, or is a card's very picture.** It makes no sound
  and is never changed. The app has always kept a picture chosen from the device as a PNG, and every card as a JPEG, so
  nothing has to be compared to tell them apart.
- **Put in a card's place in See Song, it sounds as that card did:** a photo of the class's own bell, or one picture on two
  cards for a guessing game. So it does in the next video made from that board.
- **A length that cannot be read is said, not guessed.** Where a network lets no font through, the browser writes "2 beats"
  in letters of its own. In each of ten other fonts tried the nearest length was too far off to be sure of, and in 24 of 80
  tries it was the wrong one. Such a card opened somewhere else stays on the board, makes no sound, and the page says how
  many there are and what to do. The words lie there until the report on opening is shut and something is pressed: the press
  on its OK took them away unseen.
- **What on a board cannot sound is said** as it opens, or, of a video's board, before the next video is made of it: the
  next press of Video goes on. A card of another page is counted ("2 of the cards are not this page's, so they will not
  sound."); a picture of the teacher's own is not, since that it makes no sound was said as it was placed. So is one that
  stands in a card's place in an opened video, where nothing says any longer which card that was.
- **While a board is being read,** or the pictures for the words' box are still coming, a card can be placed, the grid
  chosen and the board saved. A video asked for says "Making your video..." from the press, and has every card. Ensemble,
  pressed before every card is known, sends nothing and says so: "The board is not ready yet. Press Ensemble again in a
  moment."
- **Where a card's picture does not come,** the page says that some of the cards could not be checked and may not sound as
  they should, and what to do. The others are known. A request that neither comes nor fails is given up after 15 seconds
  of silence.

**Older faults in what is opened again, found on the way and mended**

| What went wrong | Now |
|---|---|
| A board with a photo among its cards, saved with its video, came back without its sound. That was said to a screen reader, and in the Audio panel, which was shut | It has its sound, the photo silent |
| A video changed in See Song came back as something else when it was opened on the page its cards are from: its steps in the board's order again, one played twice played once, and one taken out back in it. Where a bell had been moved on the page, bells had each other's sounds | It is the video that was saved. One that was timed there to another recording keeps its cues, and says that its audio was not made again |
| A video of fruit cards whose music could not be used, and that had been given the teacher's own recording in See Song, had the board's sounds in the recording's place after any change under Audio, and nothing said so | It keeps the recording, and says so |
| A video saved with another song's name and without the song was given the board's own sounds as it opened, and nothing said so | It is said, by the song's name |
| A video saved in See Song while its order or its cues were on show had no audio on the page its cards are from until something under Audio was changed, though the report on opening said that it was being made | It is made as it opens |
| A picture of the file opened before could sound in the next one | What a file's music says of a picture is that file's, and goes with it |
| A board made on another page was told "Put at least one card on the board first.", its cards in sight. With one card added the rest made no sound, and nothing said so | "None of the pictures on this board is a card this page can play. Add a card first, or open the board on the page it was made on.", as it is opened and when a video is asked for. With one card added, how many of the others will not sound is said before the video is made |
| A new board with nothing on it but a photo was told to put a card on it, though something was there | "None of the pictures on this board is a card this page can play. Add a card first." |
| A file opened in a Create page's first moments, before the script that lays out cards had come, was wiped when it came | It stays, and its cards are known once theirs have come |
| A board of silent cards alone (Shh) was refused a video | It has one |
| A video of bells, hand signs or written note cards whose music could not be used was opened without it, and said that its audio could not be made again | It can be made from the cards in the video, each its length and in the video's own order, as soon as a tempo or a key is chosen under Audio: those two were in the music alone, so the page does not fill them in. The report on opening says so. A round loop or a canon's mark on a picture that is no card is cleared, and that is said. Of a tune written on the stave it still says that it cannot |
| On such a video the Audio panel had the tempo and key of the file opened before it, and a change of either made the audio in them, unsaid | It has the page's own first choices |
| Undo of a press of the box left the box behind: the cards on the board had their words again, while the box said they were off, and the next card placed had none. (Hand signs) | The box goes with Undo and Redo, and with a board that is opened |
| Where the pictures without words did not come, the box had changed and the board had not, and what was said was the browser's "Failed to fetch". (Hand signs) | Nothing changes, the box and the cards beside the board neither, and it is said in the app's words |

**The box takes no room from the page at a browser's ordinary size of text.** On Rhythm's page the paper starts where it
did in each of 39 windows from 320 px wide up. In larger text the box has a line of its own in some small windows, and
the paper starts lower: by 56 px at 375 x 667 with text of 20 px, by 62 px at 320 x 568 with 24, and with 32 by 78 px on
phones up to 375 px wide and at 700 x 900, and by 10 px on a tablet held upright. From 525 to about 675 px wide it
stands beside the switch between the two kinds of card, which is narrower for it: 397 px of 500 at 600. On Hand signs'
page the box is a whole touch target now, 44 px tall where it was 26, and on most phones the paper starts 38 px higher
than it did.

**Small things found beside it, and mended**
- On Hand signs' page the "do" box stood as near to "Pentatonic" as to its own word. Each stands by its own word now.
- Help says what the small box after the cards is for.
- In the activities' teaching settings, in the browser's largest text on a tablet, the line that says what they are for ran
  under Done, and the settings had as little as 27% of the dialog. The line has a row of its own there, and they have 70% or
  more. (Older than this.)
- In larger text there, the words Slow, Steady and Quick stood out of their cards, and on a phone over one another. Now
  two cards stand on a line, or one, where three have no room. In ordinary text the three are side by side, as they
  were. (Older.)
- **What is said of a wrong answer is true of it.** In Write the tune, Hear and find and Pitch's tunes the page said
  that the pupil's card was over the right one. On a phone, four steps or more away, it stands clear of it. "The right
  notes are shown, and yours too, fainter." (Older.)

**Not as tidy as it could be**
- In Ensemble a part of fruit cards has its syllables, and one of hand signs its words, however the board was made.
- On Hand signs' page the taller box puts the paper 18 px lower than the grid's change alone did on some tablets held
  upright (800 to 840 and 904 to 920 px wide), at 960 x 768 and at 335 px, where there is no room for it beside the cards.
  In none of those is the paper lower than before the two changes.
- What Safari and Firefox draw could only be imitated here. Safari wrote a card's length a little lower, and every browser
  makes a picture small in a way of its own, so the page does that itself. Cards drawn as those two draw them are known, and
  five of these tests are marked for them. Every browser writes a length at one height from now on.
- **A board made into a video again is a new video,** as it has been: its look, the marks on it and its picture timing begin
  again after Back and Video, and nothing says so. Whether it should keep its look is the owner's to choose.
- A picture of a card that came into a file by another way than this app (a PNG of it, or its file written again by another
  program at another size) is taken for the teacher's own, and is silent, but in its card's place in an opened video.
- Rhythm's Create page fetches 0.6 MB of pictures that it does not show: the five cards without their syllables, and the
  small copies of the earlier fruit cards. They come after the ones it shows, so that a saved board can be read with the
  connection gone. (Hand signs' page has fetched as much, 0.7 MB, since its cards have had two pictures.)
- Opening a board of 24 held cards takes more work than it did: 0.6 seconds of it where there was 0.1, and 4.0 where
  there were 0.6 with the processor slowed six times. It is done in small pieces, and the page answers between them: none
  is longer than 0.05 seconds, or 0.3 slowed (0.25 before).
- Whether the cards read better without the name is the owner's judgement. No pupil has been asked.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `resources.spec.ts`, the switch for words (three places) | Show the words on the hand signs and the pitches under the stave notes | Show the words on these cards, and three cards | the fruit cards have syllables to take off now, and pictures say which cards sooner than a sentence |
| `compile-board.test.ts` and `compile-pitch-board.test.ts`, a board of pictures with no card among them | "Put at least one card on the board first." | that none of its pictures is a card this page can play | the first is untrue of a board with cards in sight |
| `ensemble-send.spec.ts`, `ensemble.spec.ts` and `board-sent` (unit), what is said of a picture left out of a piece | Your own picture on it is not in the piece. | A picture on it could not be read as a card, so it is not in the piece. | it can be a card of another page, or one whose length could not be read |
| `rhythm-make.spec.ts`, a video whose order was changed in See Song | made again in the board's order, its round loop cleared | as it was saved, its loop on the steps it was on | it is played as it was saved |
| `rhythm-make.spec.ts` and `project-resources` (unit), what is said of a rhythm whose music could not be used | its audio can be made again from its cards, on the Audio panel | its tempo went with the music: changed under Audio, its audio is made again | that the tempo went was not said |
| `notation-lanes-start.spec.ts`, the room kept clear under the first row of the Audio panel | 96 px | 116 px | its longest sentence is a line longer |
| `make-layout.spec.ts`, what stands where on Rhythm's page | no box beside the cards | the box at their end | the new box |
| `make-layout.spec.ts`, Hand signs on a phone | both boxes in the row over the cards | Pentatonic there, "do" beside the last cards | it has room by the cards now |
| `make-kinds.spec.ts`, Rhythm's switch at 600 px | as wide as its row | it and the box fill the row | the box stands beside it there |
| `pitch-make.spec.ts`, and `project-resources` (unit): bells whose music could not be used | their audio cannot be made again, and the report says so | it can, once a tempo and a key are chosen, and the report says so | held cards are known by how they look, and nothing but the music says a tempo or a key |
| `resources.spec.ts`, the row of two lines in the system's own colours | the switch for words | Reduce animation | the switch for words is one line there now |
| `resources.spec.ts`, what is said of a wrong answer (three places) | The right notes are shown, with yours over them; yours is shown over it | The right notes are shown, and yours too, fainter; yours is shown too, fainter | on a phone one four steps off or more is not over it |
| `resources.spec.ts`, a switch pressed half under Done | in a window 360 x 420 | 360 x 400 | with the shorter words nothing was left to scroll at 420 |
| `build.spec.ts`, the card files of a build | 61 | 70 | five cards without a word, and the four fruits as they were |
| `grid-slots.test.ts`, which sets have cards without their word | Hand signs and Notation | Rhythm too | as above |
| `board-grid.spec.ts`, a card pressed on one board and still being drawn when a sheet is opened | placed on the sheet | not placed; one pressed on the sheet is | it was pressed for the board that was open |

**New tests.** `test/e2e/card-pictures.spec.ts`, 91: both boxes; what is kept; boards saved before, as they were saved,
with every picture written again as another file, and as Safari and Firefox draw them; a video changed in See Song (a
card moved, changed or taken off, its steps in another order, its cues nudged or tapped again), or saved there half
timed; one with the teacher's own song, here or only named; a card shown in the count-in, with none chosen; a video
without its music; a length in other letters, and one no card here has; pictures of the teacher's own, those made from
cards and a card's very picture among them, on a board and in a video; what cannot sound, said where it is seen; a board
opened before the page was ready for it, while a line is slow or has gone quiet, or over another on which something
still waits; a video asked for while a board is being read; Back pressed while its audio is made again; a picture that
does not come, or that the browser cannot draw; the activities. `test/unit/compile-again.test.ts`, 35: what a saved
video's audio is made again from. One in `rhythm-make.spec.ts`: a round loop on a picture that is no card is cleared,
and that is said. Two cases more in `make-layout.spec.ts`: where the box stands on a phone; and two tests: it takes no
room from the page, and each box stands by its own word. Two in `resources.spec.ts`: the settings in larger text on a
tablet, and the three tempos in it.

## Unreleased — Ensemble: a rhythm is written on one line, with the instrument it is played on under it

**Where this comes from:** the owner, 29 December: a rhythm in an arrangement is to be on a line, as untuned percussion is
written, and to say what it is played on.

| | Was | Now |
|---|---|---|
| A board of rhythm syllables, brought into a piece | Its cards | Its notes on one line |
| What it is played on | In the part's own settings | Under the line too: Clap, Wood block, Claves, Hand drum or Shaker |
| A rhythm's "Shown as" | Syllables; Fruit characters | **Notes on a line** as well |
| Such a part, where nobody has named it | Syllables | Rhythm |

- **It is the stave's own writing, on one line.** A percussion clef and the time signature; stems up, and the sounds of a
  beat beamed together; the stave's rests, ties and bar lines. Every beat is in the column it has in the other lanes.
- **Every rhythm card the app has can be written:** up to four sounds in a beat, or three in the time of two. A beat with a
  sound off its quarters and thirds is not guessed at. Such a part keeps its cards, and the line is not offered.
- **Two lines are set out alike.** Where two rhythms both divide a beat, it begins at one place in both. A single note
  stands in the middle of its box, as everywhere else.
- **What it is played on stays in sight** as the lanes are scrolled, for as long as any of its line is, and follows the
  part's Sound.
- **The handle of a line that is chosen ends over its notes.** What a finger presses is as tall as the lane still.
- **A part of fruit cards keeps its characters.** It can be put on a line, and a rhythm on a line back in its cards.
- **Pieces that exist open as they were left,** a drum in its cards still in its cards. A piece with a rhythm on a line is
  saved as version 2: a copy of the app from before this says that it was saved by a newer version, opens nothing of it,
  and leaves it as it is. A piece with none is saved as version 1, as before.
- The example's drum is on a line.
- On a phone each name a part begins with is whole at the head of its lane. ("Rhythm" was broken over two lines there.)

**Older faults in a part's settings and name, mended with it**
- **Every choice of every list there is read whole once it is chosen,** in every window from 320 px wide up. "Play once,
  then show rests" was cut short in windows up to about 530 px wide and from 701 to about 1080; "Written note cards",
  "Soft organ (held)", a part's key and what is listened to were too, in some of them. The lists stand two to a line on
  a phone, as they did. One whose chosen words are longer has more room for as long as they are chosen. Sound stands
  beside Name now, and Shown as comes after them: on a phone, long words there then take one line more and not two.
- That holds with the browser's text one and a half times as large too, from 375 px wide: each list has a line of a phone
  to itself then. In larger text still, or on a smaller phone, "Play once, then show rests" and a tune's own key are wider
  than the whole sheet, and are still cut there.
- The price is a line more of the sheet, 86 px, while such words are chosen: "Play once, then show rests" in windows 400 to
  about 530 px wide and 790 to 960, and a key on a phone up to 375 px wide. In the other windows measured the sheet is as
  tall as it was.
- **A tune saved before its video is made is called Tune.** Save has no title to give such a file, and calls it "see-song";
  the part had that for its name.

**Not as tidy as it could be**
- In a narrow column the notes of a beat with four sounds are smaller than the stave's. All the lines of a picture have one
  size, the size its fullest beat has room for.
- A silence inside a beat, before a sound, has no card and so cannot be written.
- What a part is played on is written 17 px high on a computer and 14 on a phone: for the teacher, not for the back of a
  class.
- The Ensemble page's script is larger by 9 KB (266,551 to 275,837 bytes).

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `arrangement-demo`, `arrangement-parts` and `lanes-parts` (unit), the example's Drum | its syllable cards | its line; its cards where they are asked for | a rhythm begins on the line |
| `arrangement-edit` and `board-sent` (unit), a syllables board nobody has named | Syllables | Rhythm | what is on a line is not syllables |
| `arrangement` and `arrangement-file` (unit), `ensemble.spec.ts`, a piece from a newer app | version 2 is refused | version 3 is | 2 is this one's |
| `ensemble.spec.ts`, what the drum's beats are called | Ta; Ta di; Ta-a, held | a crotchet; two quavers; a sound, held | they are read as they are written |
| `build.spec.ts`, the Ensemble page's script | under 270,000 bytes | under 280,000 | the line's own code |
| `ensemble.spec.ts`, the choices cut short in a part's lists at 320 px (seven) and at 390 (one) | known, and listed | none | each is read whole once it is chosen |
| `ensemble.spec.ts`, where Tab goes from a part's Name | Shown as | Sound | Sound stands beside it now |

**New tests.** `test/unit/rhythm-line.test.ts` (24), `test/e2e/rhythm-line.spec.ts` (17), a group of their own in
`lanes-parts`, one in `arrangement-edit`, and sixteen in `ensemble.spec.ts`: on a phone the name of a part just brought
in is whole in its lane's head, no word of it broken over two lines; every choice of every list of a part's settings,
chosen in turn, is read whole at twelve sizes of window, and on a phone in larger text; how the lists stand on a phone;
and a tune saved before its video is called Tune.

## Unreleased — How many cards go across a board and how many down is chosen on the page

**Where this comes from:** the owner, 28 December: the grid should not be settled, columns and rows, before you start;
you should be able to change it. Every board made from cards (Rhythm's two pages and Pitch's three) was four
across and six down, and could be nothing else.

| | Was | Now |
|---|---|---|
| The board's grid | 4 across, 6 down | Any from one card to 8 across and 8 down. It begins at 4 by 6 |
| How it is chosen | | **Grid**, at the start of the strip over the page. Its picture is the page with the grid it has. It opens eight by eight squares; a press on one takes that many across and that many down |
| When | | Before the first card, or at any time |
| The places nothing is in yet | 24, drawn on the page | As many as the grid has |
| A full page | "Add a page to keep going" | "Add a page, or choose a bigger grid, to keep going" |

- **The cards keep their order.** They are laid again one after another, larger or smaller, on as many pages as they
  need. Pages come and go with them: one that the app began, since the one before it was full, runs on from that one on
  any grid; one that a teacher began stays a page of its own. It is one step of Undo.
- **Grids can be tried one after another.** Each is laid from the board as it was before the first, so the grid it had
  gives it back as it was, with a place that had been left empty. A card put down since goes on from there.
- **A teacher's own pictures** go into the grid's places too, each in its own shape.
- **The board is kept with its grid,** and with which of its pages run on, in its file and on the page. The next board of
  the same kind begins on the grid chosen last on that device; each kind has its own.
- **The music is the same from any grid,** and so are a piece in Ensemble and the lanes. In the two styles that show the
  board's own rows (Follow the sheet, Phrase line) the rows are the grid's.
- **On paper** it is one A4 sheet for each page. A card is 40 mm wide on the first grid, 21 mm at 8 by 8, and 88 mm at 2
  by 3.
- **There is no Grid** where the cards are not on one: the stave, and a tune from it that is opened on another page; See
  Song; a sheet that was uploaded; and a page of another size, as one made from a video has.
- **By keyboard, mouse or finger.** Each square is a button with its two numbers as its name; the arrows, Home, End,
  Page Up and Page Down move between them. A finger may slide over them and lift where the block is right. A double press
  does what one does.

**On a phone Video and Ensemble stand side by side.** They took a line each, and the owner asked for one (29 December).
The strip is three lines there now, with Grid in it: 154 px tall, where it was 198. At 320 px what is round the two
words gives way a little, so that both are kept. From 601 px wide they stand at the strip's end, as they did. In larger
text they are side by side where the phone has the width for both words: from about 350 px with text a quarter larger, 380
with half as large again, 440 with twice as large. On a narrower one they keep a line each.

**The Phrase line style** shows one row of the board at a time. A row of five cards or more was wider than the picture,
for a sheet uploaded in See Song as well: of eight, 55 px of 640 were outside it on each side, most of the first card
and of the last with them. Such a row is now drawn as large as the picture holds: five cards about 7 per cent smaller,
six 12, eight 20. A row of up to four is as it was, to the pixel. (This is in See Song's part of the page. A board of
cards had no such row before.)

**The Follow the sheet style** makes the page as wide as the picture. One card across was then taller than the picture,
and so was a last card alone on a page: a card was lit with a quarter to two fifths of it out of sight. It was so
before, too, where one card was left for the last page. The page of a board of cards is drawn smaller there now, so that
its tallest card is seen whole. A sheet that was uploaded is as it was. (In See Song's part.)

**A board of cards is on white paper wherever it is seen.** Once its video had been made, or its file opened, each of its
pages was grey, with "Drop original background PDF or images to recover the background visualization." behind the cards,
and so was its PDF. A board of cards has no such picture to recover. (In See Song's part; older than this.)

**Undo and Redo put a board of many pages back in one go.** Each blank page was made anew, one after another, and Save or
PDF pressed meanwhile had only the pages there were so far. It was so before with many pictures of a teacher's own.

**A blank page is there also where the browser cannot draw one.** A tablet with no memory left has nothing to draw a page
on, or gives no picture of it. Undo or Redo stopped at the first page they needed: the cards of that page and of those after
it were gone from the board, and from a file saved then, and nothing was said. Add page did nothing. The page is
described to the browser instead now, which takes no such memory. (Older than this; a grid only needs more pages at once.
The browser was made to fail for it: no such tablet was tried.)

**In the file** the grid is one more setting, `gridConfig.board` (`docs/project-format.md`). A board on 4 by 6 is saved
as it always was, but for which of its pages run on where the app has begun some. An older version of the app opens a
board on another grid with its cards where they are, and keeps the setting; it puts the next card in one of the 4 by 6
places. A grid that cannot be read is said, and the cards are left where they were.

**Not as tidy as it could be**
- With more or fewer across than before, places left empty between two cards close up. (With as many across as before
  they stay, unless a card has been put by hand where it stands in no place.) The grid it had gives them back, until
  something else is changed.
- With one card on a page, a card taken off leaves its page empty until another grid is chosen, or a card is put there.
- The page stays upright. Eight across are small on it: 78 px of the page's 794. A page on its side would hold them
  larger.
- In a window about 610 to 767 px wide the strip is 6 px taller, so that Video and Ensemble do not touch its edge. On a
  narrow phone in larger text it is taller than it was: at 360 px, with text half as large again, 252 px, was 198. Nothing
  in it stands outside it any more, as the two buttons between pages did in some windows.
- The picture on Grid is drawn here, and stands in like the others until the owner has made one.
- In rows of one, two or three cards, Phrase line's small picture of the next row touches the ring of the last card as
  it lights. That is older than this, and is told to See Song's side.
- Nothing here was tried on a real phone or tablet, with a finger, or with a screen reader; or by a teacher.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `make-layout.spec.ts`, the strip | five buttons; the note's length alone at its start | six; Grid at its start, after the note's length | the new button |
| `make-layout.spec.ts`, which words give way | the ways' and Add page's, at widths written down | Grid's as well, and never more than the line needs | the room is measured, and not reckoned from the window's width |
| `make-layout.spec.ts`, the strip on a phone | Make my video, then Use in Ensemble under it, each as wide as the strip | the two side by side on its last line | the owner, 29 December |
| `rhythm-make.spec.ts`, the strip's order, and what a full page says | without the grid | with it | as above |

## Unreleased — What a second reading of the Ensemble page and the practice views found, and what was mended

**Where this comes from:** the second part of stage 3 (below) went onto `main` on the owner's word while four readers who
had not written it were still reading its last commit. They reported forty things, and four more readers each tried to
disprove ten of them. All forty held. Twenty-nine were in what the app does: twenty-eight are mended here, and the other
is in See Song's part (KD117 in `docs/delivery-plan.md`). Eleven were in the records and the tests, and are put right
where they stand.

The mends were then read in the same way, before any of them was published: thirty-six of thirty-seven things held, and
the other can be seen only in Safari. Sixteen were older than the mends, and have their lines in the tables below. What
the mends themselves had brought was mended before it reached anyone. Those mends were read once more: sixteen of
seventeen things held, and whoever tried them found nine more. All of these are mended but two. One is a swipe of the page
that leaves a part's More open, which does no harm; the other lies mostly in See Song's part. Last, each mend was broken
on purpose, one fault at a time, to see that a test notices. That showed seven small faults more, six of them on the
Ensemble page, in what a hand seldom does (two quick taps most of a finger apart; two fingers, one of them lifted; the
keyboard along the toolbar; Space held on Pause as a piece ends). At least the last two were on `main` already. They are
mended too.

**Pieces on the Ensemble page are kept as they are**

| What went wrong | Now |
|---|---|
| A piece that Undo had gone back through, to come to the one put away before it, was kept only as it was first begun. What had been done on it since was lost at the next change, or on leaving | Each is kept as its newest step, with all that Redo would bring back |
| Of a piece that Undo had gone back past, one press of Redo came to its first step. New or Open pressed there put that step away, and what had been done after it was lost | It is put away as it was left, and Undo comes to that first |
| The browser's Back could bring back an old copy of the page. The first thing pressed on it wrote over all that had been kept since | Where the device holds something newer, or a board that was sent waits there, the page is loaded again |
| The ninth piece put away took the first off the device without a word | It is told, by its name, as it goes |
| On a device that was full, or nearly, or refused: New, Undo and Redo could take off it the only copy there was; a piece that was still there was said to be lost; and what the question before leaving says to do saved a part of a piece, and the rest then went unasked | What is on the device is known piece by piece. A change is made there whole or not at all, so what was safe stays as it was. The piece that could not be kept is named, with how to bring it back to save it, and leaving asks |
| A piece from a newer version of the app, just said to be on the device still, could be written over by the next | It never goes for want of room. Where there is none, it is the piece made here that is not kept, and that is told and asked about |
| Of two pieces that were the same, the one put away was dropped, and was gone once the one on show was changed | Both are kept while there is room |
| Undo to another piece by way of the empty page, a piece begun after Undo, and one opened after the last one's only part had been removed, opened on the beat the last one was on | Every piece opens before its first beat |
| After "Leave", and the browser's Back, leaving was never asked about again | It is, as before |

**On the Ensemble page, what is pressed, typed or told stays in sight**

| What went wrong | Now |
|---|---|
| In a window up to 700 px high, Settings pressed with the page scrolled sent the toolbar out of the window, and Pause with it, along with all that the press had opened | The toolbar stays, where the window has the room for it (the line before the last of this table), and what the press opened is in sight: with a part's settings open as well, and when it is pressed again to put them away |
| On a phone Settings opened below the window, so the press seemed to do nothing. Where the page had opened it there itself, the words told sent a teacher to press Settings, which shut it | What is opened is brought into sight, and the page opens it by itself only where it can be seen |
| On a phone a part's own Settings opened its Name, Shown as and Sound out of sight | They are brought into sight, on a phone on its side and in larger text too. Held upright, the row with Close, Settings and More stays at the top of what is open |
| On a phone with a part's More open, one tap on Close or Settings was lost, or pressed what was behind it: the piece began to play | It does what it is on, and the menu goes as the tap ends |
| Turning a phone or a tablet on its side left the part being changed, or its settings, out of sight | They are brought back into sight. (A phone's address bar, coming and going, moves nothing) |
| One press made straight after typing was lost where a line told came or went under the pointer, or a long name took another line | The page keeps still until the press is over, a finger's as well, whose press the browser makes a moment after it is lifted. Then the press does what it was on, and why what was typed is refused is told as well, first |
| A bar or a beat typed for a part was thrown away where the next press was on that part's handle. After one that was refused, the same press wiped out the reason | What was typed is taken, and why it was refused stands until it has been seen |
| While the piece played, the lanes followed the beat out from under a finger holding a part's handle, and the part came in beats away. A finger held on a lane, or on the beats over the lanes, was left behind too, and so was a mouse as the piece came to its end | They keep still for as long as it is down, moving or at rest, and then go on with the beat |
| Pause, held down as the piece came to its end, by the mouse or by Space, began it again as it was let go of | The piece has ended |
| A place typed for a part, where it made the piece longer or the piece was playing, was drawn under the press that came next, which then took another beat than the one it was on | It is drawn once the press is over |
| The words beside a handle that say where its part would come in were cut off at the lanes' edge, on a phone from the second bar on | There they stand on its other side |
| The second tap of a double tap on a part's More moved its lane up, and on its Settings pressed Try, or opened a list. On a lane's name it could be on a box, which brings a phone's keyboard up | It does nothing, and nor does a third. A quick second tap on the same thing leaves open what the first one opened, whether or not the browser calls the two a pair. (Two quick presses of a mouse on two buttons are two presses: which is a double press is the computer's to say, at the speed its owner has set) |
| In a window about half a wide screen across (956 to 971 px), and in others in larger text, the lanes jumped as Play was pressed, and again on Rewind | The beat has the same room before the piece begins as while it plays, and Play is as wide as Pause |
| What Try and Remove tell was out of sight on a phone | It is told beside the button that has the focus |
| A long name made the page wider than a phone, and a part's settings opened off its side | It goes onto as many lines as it needs. A part is named after its file, and a file's name is often one long word: that is broken where its line ends |
| A screen reader was given a list's title as what the lanes show | It is given what each part does on the beat |
| In a laptop's half window (768 x 540), the toolbar and a part's settings hid the part's lane | The toolbar stays over the lanes as long as half a lane has room between it and the settings, and goes with the page only where it has not. That is measured, since how tall the two are depends on the window's width, on the size of the text and on what is open |
| On a phone the last control of the page stayed partly under a part's settings | It can be scrolled clear of them |

Three more were found in a part's handle while those were mended. Moved by the arrow keys, it left the lanes' window. At a
piece's first beat on a phone, 14 of its 44 px were outside the lanes. Taken hold of near its side, a hand that shook
moved the part a beat.

**Practising a tune**

| What went wrong | Now |
|---|---|
| The view stayed open, and sounding, over the page of a video that was being made again | It is closed as the page changes |
| After a long tune it opened again at the tune's end | It opens at bar 1 |
| Beat, pressed while the rhythm sounded, stopped it. Only a screen reader was told why | The steady beat comes in, or goes, as often as it is pressed, and the rhythm goes on |
| A teacher who scrolled to another line was taken back at the next beat | The view is not moved under their hand, moving or at rest, and is left where they put it until what is heard has gone out of sight there, or Play is pressed again |
| Play waited for every note of a long tune to be worked out (six seconds for sixteen bars of pitches, one for their rhythm, on a processor slowed six times), and a second press made meanwhile stopped it | Each different sound is worked out once (one second, and six tenths, for the same tune), and a press made before Play had become Stop stops nothing |
| Enter held down on Play or Do began and stopped the sound over and over | It is one press |
| The rest of a slow double press on Close still reached the stave | It is told by when it begins, however long it is held |
| "Write a note on the stave first." stood under the tiles after a board with a tune had been opened | It goes as the board opens |
| On a small phone held upright, and on more of them in larger text, the view followed nothing, and Stop went out of sight with the rest | What stands over the bars stays in sight, or its row of cards where the whole would take more than half the view, and the view goes with the beat. At a browser's own size of text, and a quarter larger, that was so in each of 725 windows tried; half as large again, in all but three of them; twice as large, not in some 190 of the narrowest and lowest |
| In the system's own colours (forced colours), "High" on Notation's High C key was cut through | It can be read |

**Not as tidy as it could be**
- In a low window that is not a phone's (over 700 px wide), the toolbar gives way where it, half a lane and what is open
  have not the room together, and Pause goes with it as the page is scrolled. At a browser's own size of text it stays with
  a part chosen, in every window tried from 501 px high. With the part's own Settings open it goes in one up to about 560
  px high and 900 wide. With the piece's settings open and a part chosen, the top of Play is cut in the lowest of them, up
  to about 520 px high and 800 wide. With both open, the two are taller than a window 701 to about 900 px wide and up to
  about 600 high: there Pause is out of sight, or partly, until one of them is put away.
- Eight pieces are kept beside the one on show, and two million characters of them. That a ninth goes is told now, and not
  prevented. Save is the copy that lasts.
- Two tabs of the page still share one device's place: the one changed last is what is kept.
- On a phone four bars of pitches seldom fit the view, and on many the rhythm's do not: the statement that they did is
  put right below.
- Nothing here was tried on a real phone or tablet, with a finger, or with a screen reader; or by a teacher. On an
  iPhone a tap on empty ground may tell the page nothing, and a part's More would then stay open until something is
  pressed.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `build.spec.ts`, the script of the Ensemble page | under 260,000 bytes | under 270,000 | what is mended here takes 10,334 of them. The page had 254,674, close under a limit it had been given when it was new |
| `rhythm-practice.spec.ts`, Beat pressed while the rhythm sounds | the sound stops, and a line says so | it goes on, with the steady beat in it or out | it is what is being played to |
| `ensemble.spec.ts`, the question before leaving, where a piece put away could not be kept | "press Undo until it is back" | "press Undo until it is as you left it" | the step first come to may be an earlier one |
| `ensemble.spec.ts`, New where the device has no room for a piece in both its places | what was on show is taken off, and then put with the others | it stays where it is until another is on show there | a change is made whole or not at all |
| `ensemble.spec.ts`, a piece of a newer version among those put away | in the order it came | last, and it never goes for want of room | it could not be brought back to be saved |
| `ensemble.spec.ts`, what describes the drawing of the lanes | that it points at the list | the words that a browser gives a screen reader | the list's title was read, and not the list |
| `ensemble.spec.ts`, the keyboard's round | at 7 sizes, with the piece's settings open | at 14, with them open and put away, two of them in text twice as large; and half a lane where the lanes have the focus | open, they had kept out of the way what was hidden otherwise |
| `ensemble.spec.ts`, a double press on what opens with one | the piece's settings, a lane's head and its lane | and a part's Settings and More | their buttons keep still now as what they open comes |
| `ensemble-send.spec.ts`, a board that waits while the page is come back to by the browser's Back | not tried | the page is loaded again, and takes it | the copy the browser had kept would have written over it |
| `pitch-practice.spec.ts`, four bars of four beats in sight | the rhythm, at two sizes | and the pitches, on a computer | the records had said it of both |
| `pitch-practice.spec.ts`, where the view's head would take more than half of it | it goes with the rest, and nothing is followed | its row of cards stays, and the view goes with the beat; where that would take as much, neither | Stop had gone out of sight on small phones |
| `exercises.test.ts`, no pattern that looks behind | the app's code in TypeScript | every script the pages load, and those written in them | an older tablet reads one as an error in the whole script |

## Unreleased — Words that had a picture in the app already: the activities' buttons and choosers, the start menu's way back, and three places on the Create pages

**Where this comes from:** the owner's "pictures before words" of 28 December, carried on to the pages it had not
reached. When the pictures still needed were listed, thirteen of the words turned out to need none: the app had the
picture, and the word stood without it. This is nine of them. (Three are See Song's, and Rest in practice waits for
Strike and Hold.)

**The activities** (Resources). Every way back, every button in the row under an activity, and the way to the teaching
settings is the app's own picture and one word. (Tap, on the pad, is a word still; so are Done, Check the tap timing and
that check's Start, in the settings.) A screen reader, and the pointer, are given the whole name, once.

| Was | Now, after its picture | Whole name, where it is longer |
|---|---|---|
| Back, Stop, Start, Next, Undo, Hear it | the same words | |
| Hear it again | Again (a loudspeaker) | Hear it again |
| Hear it with the cards | Again (a loudspeaker) | Hear it again with the cards |
| Try again; Play again | Again (an arrow going round) | Try again; Play again |
| See my score | Score | See my score |
| Try Level 2 | Level 2 | Try Level 2 |
| Choose a level | Levels | All the levels |
| Teaching settings, with no picture on a phone | Settings | Teaching settings |

- **What a page of levels chooses between is seen.** Each look is shown by the first card of its levels, and each scale by
  its steps in the bells' colours, with fa and ti as empty rings on the pentatonic one. On a phone the two choices share
  the width, and the row's own name (Cards, Scale) is left to a screen reader.
- **Keep the beat's levels show the help each gives,** beat by beat: a sound, a light, or neither. They had words alone,
  since they have no cards. The light is given now whatever "Light each card as it sounds" says. With that off, Level 2,
  "With the light only", had given no help at all.
- **Three of the teaching settings** have the picture of what they are about before their words: the count-in, quicker
  answers, and hearing it again.
- **In larger text a page of levels is no wider than a phone,** and nor are the three sections' own pages. At 390 px, with
  text at 150 or 200 per cent, the levels were 15 to 65 px too wide; at 320 px and 200 per cent the sections were 8 to 63.

**The start menu.** The way back from Rhythm's, Notation's and Pitch's page is the picture for the way out and "Menu". It
was "Back to the menu", underlined, and is still read out so.

**Create**
- **Pitch and Hand signs:** how long the next card is held is shown as the note of that length, in the list itself, and
  changes with it. The words "Note length" are read out and under the pointer. The list takes 104 px of the row under the
  cards, where words and list took 199.
- **Notation:** Time has the picture of the beats in a bar, as the Ensemble page has; Bell colours shows what it does,
  three notes in their bells' colours.
- **A note drawn by itself is in the middle of its room,** its stem and its dot with it: on Notation's four tiles, in
  that list, on Bell colours, and in Practise the pitch. All had been drawn in one box made for the widest, and most
  stood to its left; the owner saw it (29 December). Beside each other their heads are level still, as on a stave.

**In the system's own colours** (forced colours, which some people read with) five things could not be seen or were cut,
and can be now: on a light page the two doors of an area, older than this, and the help a level of Keep the beat gives;
on a dark one the stems of Bell colours' notes; on a phone the edge of the buttons for a look and a scale; and the title
over a score at an activity's end, older than this too.

**Not as tidy as it could be**
- The two scales and Keep the beat's help are drawn here and stand in, like the six before them, until the owner has made
  one.
- In practice, Strike, Hold and Rest are still words. The app has a rest, but the three stand side by side, beat after
  beat, and should change together.
- On a phone a scale's picture stands over its word, which makes Pitch's and Notation's pages of levels up to 6 px taller
  from 375 px wide. (On a narrower one they are 6 px less, since the row's own name is not shown.)
- "Again" is the word on two pictures. The picture tells hearing it again from doing it again; the two are never on show
  together.
- See Song's Loop start, Loop end and Clear are words, though the app has the pictures. They are in the other agent's part.
- No pupil or teacher has been asked whether the pictures are read as meant.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `resources.spec.ts`, a pentatonic level played to its end; aural perception | a link "Choose a level" | "All the levels" | the way back to them, as its picture says |
| `network-trace.spec.ts`, each activity is there | the same | the same | the same |
| `resources.spec.ts`, the teaching settings | each switch by all its label's text | by its words | a picture stands before three of them, and the count-in's is drawn with figures |
| `ensemble-pictures.test.ts` | the Ensemble page's copies held to the app's set | that they come from the one shared file, which `app-pictures.test.ts` holds to it | one copy for three pages |
| `place.spec.ts`, the settings' button in the bar | no picture up to 720 px wide; two lines beside Notation's name at 320 px | its picture at every width, on one line | "Settings" is one word, where "Teaching settings" was two |
| `notation-make.spec.ts`, every word on the panel can be read | each span of a label | each that has words in it | Bell colours' notes stand in one of their own, with nothing in it to read |
| `stave-page.test.ts`, a note drawn by itself | the same box for each | each in the middle of a room as large as the next's | the owner, 29 December |

## Unreleased — Ensemble, stage 3, second part: a board goes straight from Create to a piece; and pictures before words, on the Create pages, in practice and on the Ensemble page

**Where this comes from:** the owner's brief of 28 December ("Use in Ensemble" on the Rhythm, Pitch and Notation
Create pages, a copy that changes nothing where it came from); three things the owner said of the buttons the same
day: order and lay them out by what each does and where it comes in the app; no "the rhythm", "the pitch"; and
pictures before words; and eight pictures the owner supplied for them that day.

**A board goes straight to a piece**
- **Ensemble**, on every Create page: at the end of the strip under the cards, and among the tiles under Notation's
  stave. One press puts a copy of the board's music on the Ensemble page, which opens beside the Create page in a tab
  of its own (the same tab however many boards are sent). There it is one part: of a new piece, or added to the piece
  on show, as one step that Undo takes back.
- **A copy, and no more.** The board is not changed, saved or left. Changing it later changes no piece. What goes is
  the music the board's own saved file holds once its video is made: a part sent, and the same board saved then and
  added by hand, are the same music, and are known as the same board.
- **A saved board's file is still the way in** for a board made on another device: the copy waits in this browser's
  own storage, and only the Ensemble page in the same browser can take it.
- **Said, never guessed.** An empty board or stave says so and opens nothing. A browser that stops the tab says so,
  and the board waits for the Ensemble page to be opened by hand. A device that keeps nothing says so, with what to
  do instead. On the Ensemble page a board that cannot be used, a piece that is full, or text that is no board is
  refused in words, and is not tried again each time the page opens. Pictures of a teacher's own on the board are no
  part of its music: how many did not come is said.

**The owner's eight pictures, and where each is**

| Picture | Where |
|---|---|
| Three people with quavers, in the logo's frame | Ensemble: the buttons that lead there, and the page's own header |
| A drum with three rising notes, in the frame | Practise |
| A video camera, in the frame | Video |
| Three people | All the parts heard, and "Listen to" |
| A metronome | The tempo, on the Ensemble page and in practice |
| Crossed sticks over four beats, the first the largest | The beats in a bar |
| Sliders | Settings: the piece's, and a part's |
| Two arrows in a circle | Repeat, and the head of a part that repeats |

Every other picture is the app's own. Six ideas have none of the owner's yet, and are drawn here to stand in: a new
piece, Fit, the count-in, the steady beat, Copy, and "not heard". Three more drawn here are signs that need no logo:
Stop's square, More's three dots, and an eye for "Shown as" (as the Resources pages' settings have).

One picture has one meaning, but for these: the orange cross is Close here and Clear on the cards' pages; the arrow to the
left goes back a beat here and off the page on See Song's; the arrow to the right goes on a beat here and to the next step
there; the lanes are the example here and one of the styles there; the chequered flag is where a piece ends here, and the
score in the activities; the loudspeaker is Audio, how loud a part is, and hearing it again; and the arrow going round is
Start Over, and doing it again. See Song's own buttons for
a video (Full Video, Backing Video, Export) still have the clapperboard, where the buttons that lead to them have the
camera.

**What a board is for, the same on every Create page: pictures, in the order the work goes**
- **Notation:** four picture tiles on one line, where four rows of words were: Practise | Video, PDF | Ensemble. Each
  is a picture and one word, over a full touch target; for a screen reader and under the pointer each keeps its whole
  name. The list of keys that stood under them is in Help, every key of it. The panel is 465 px tall (it was 646), and
  no longer scrolls in a 1024 x 768 window.
- **Cards (Rhythm, Pitch):** at the strip's end, Video and then Ensemble, with the same two pictures.
- **From an upright tablet up the strip is one line,** so the page under it is no shorter for the second button. Where
  the strip has not the room, the words of Prev pg and Next pg give way (768 to 1109 px wide; to 1259 px in a window
  less than 760 px tall, on a board whose strip holds a note's length too), and Add page's (900 to 959 px). Each keeps
  its picture and its name. On a phone Ensemble has a line of its own: the strip is 198 px tall there (it was 153).
- **Renamed.** "Make my video" is "Video" on its button and in the line under a Create page's heading ("then press
  Video"); to a reader it is still "Make my video". Notation's "Download PDF" is "PDF", and "Make a PDF" to a reader.
- **Shorter.** Under the stave: "Choose a note's length, then a pitch. ◀ ▶ move the blue box."
- **A press that comes to nothing says why where it was pressed:** "Write a note on the stave first.", under the tiles.
  It was said only on the stave's own line, which on a phone is out of sight above. A tile is off while it works (the
  video, the PDF) and keeps the keyboard: it used to let the next letter typed write a note.
- **In larger text the panel scrolls.** At twice the size Key lay under Bell colours.
- **The guides** (Help) list the steps in the new order, by the new words.

**Practise: one tile, and two ways to do it**
- **One Practise,** where there were two buttons. It opens the tune's rhythm. At the top of the view are the two
  ways, Rhythm and Pitch, in their sections' own pictures, the one on show ringed. A press on the other shows it, with
  the two in the same place.
- **The view in pictures.** Play (Stop while it sounds), Beat for the steady beat, Do with its bell and its pitch,
  Close; and the tempo and the count-in as a picture and a number. What was a heading, a sentence and three buttons of
  words is told to a reader, in fewer words, and not drawn. A beat is its number and one word: Strike, Hold, Rest.
- **Four bars of four beats are in sight whole** on a computer and a tablet; in the rhythm on a phone too, where its page
  is about 710 px tall or more (24 of 40 phones' windows tried; not an iPhone's with Safari's bars showing). The pitches
  take more height: on most phones (35 of the 40) they scroll. What stands over the bars is one line; on a phone two, and
  three on a narrow one (up to 368 px wide in the rhythm, 394 px in the pitches). In a tune longer than its view, what is
  heard is kept in sight with what comes next, and that line stays at the top, so Stop is under the hand. (Where it would
  take half the view, in larger text or in a very low window, it goes with the rest, and nothing is moved for whoever is
  reading.)
- **The count-in's picture is ringed while it is counted.** It was said in a line of words under the buttons, which is now
  read out and not drawn.
- **The steady beat stays as it was left** when a teacher goes to the pitches and back.
- **A double press on Close closes the view and does no more.** Its second half used to land on the stave under it: at
  nine of twelve window sizes tried it wrote a note, moved the blue box or changed the note's length. The older views'
  "Back to the tune" let it through as well. Enter held down on Close does not open the view again.
- **Video in Notation's Help is what it makes:** the tune in lanes, and its sheet by Style. Help had gone on saying
  that a tune's video opens as its sheet, which it has not done since 23 December.

**The Ensemble page in pictures**
- **Every button of its bars is a picture and one word,** as on the app's other pages, in groups by what they do: the way
  back; Undo, Redo; Save, Open, New; Add; then Play, Rewind, Back, Next; Smaller, Fit, Larger; the tempo, the beats in a
  bar, Settings. A list or a box shows a word or two of its name ("Repeat", "How loud"), all but three with a picture.
  A reader, and the pointer, are given the whole name of each. **What is not so drawn:** `Try "Bells" with do on G`, six
  words and no picture; the piece's name, a box with no word beside it; a lane's head, which is the part's own card and
  name, and its handle; the list of how many times a part repeats, which stands under Repeat's word; "Do is on", three
  words; and the two answers to the question before leaving, Stay here and Leave. (Since 29 December the page's sentences
  name the key, and not a pitch that do is on: `Try "Bells" in G`, "Key", ""Bells" is in C.")
- **Settings** (it was "Count-in, beat, ending") opens straight under its own button at every width.
- **Repeat** is one picture and one word over both its lists: what a part does when its music ends, and how many times.
  They were two settings of two names.
- **A part's head** shows, in two small pictures, that the part repeats and that it is not heard now. That a part
  repeats could be seen only along its lane, and was not said in the head's name.
- **What is heard,** where that is not every part, is a picture and the part's name beside the beat. The sentence is
  read out, and is under the pointer. The lanes stay where they are as it comes and goes, where they used to move.
- **A part's menu** (More, three dots) is a row of four tiles: Up, Down, Copy, Remove. Left and Right go along it, as Up
  and Down did and do. What is seldom changed (its name, its look, its sound) is under the part's own Settings.
- **The first screen** is headed "Start a piece" (it was "Start with a saved board"): Add, Open, Example, one line on
  what a piece is made of, and the three places a board is made.
- **What is told is one short sentence or two.** "Two keys: "Tune" is in G major; "Bells" has do on C." "The piece goes
  on to the end of bar 2: "Drum" ends 2 beats before." "A count-in of 2 beats is counted "3, 4". The piece starts on the
  next 1." That tunes in two keys need sound wrong together is still not said, since it is not so. What is told stays
  until the piece is changed, or a part or settings are opened: Play and Next leave it. What Add tells is told where Add
  is, in sight on a phone.
- **A piece put away is kept.** New, Open and Undo take the piece on show off the page. The last eight put away are now
  kept on the device beside it, and Undo brings them back, the last first, on another day as well. They were lost with
  the page, and nothing asked. The same piece put away twice is kept once.
- **On a phone** Play is where it was when it becomes Pause, so a second tap pauses. In a window 500 px high or less (a
  phone on its side) the toolbar and a part's settings go with the page, so that Close and all of More can be reached; on
  a small laptop the toolbar does while the piece's settings are open. (What was still out of reach is in the entry
  above: "what a second reading of it found".)

**How many words are seen,** counted on the page at 1280 x 800, every word of a list's choice counted:

| | Was | Now |
|---|---|---|
| The Ensemble page's first screen | 77 | 31 |
| A piece open | 81 | 45 |
| Its settings open too | 95 | 57 |
| One part's settings (the Bells') | 46 | 24 |
| Notation's panel | 79 | 31 |
| Practising a rhythm of one bar | 48 | 17 |

**Not as tidy as it could be**
- The board waits in the browser's storage, so it reaches only the Ensemble page of the same browser on the same
  device, and not a private window that keeps its storage apart.
- The Ensemble tab is loaded again for each board sent: the piece is as it was, but its earlier steps of Undo are
  gone. An Ensemble page open in some other tab does not hear of the board until it is loaded again.
- Under about 1260 px the ways between pages stand left of the strip's middle, since its end holds two buttons: by 132 px
  on an upright tablet (it was 100). From 900 px up it is by 107 to 109 px at most in a window 600 to 640 px tall, and 88 px
  in one of 760 px or more (it was 93 at most).
- Pictures take more height than words, so the lanes of a piece start lower than they did in some windows, and higher in
  others: 47 px lower from 1180 px wide (171 px down, from 124), 16 px lower on an upright tablet and 43 px lower from 520
  to 700 px; 61 px higher on a tablet on its side (910 to 1030 px) and 9 px higher on a phone, where the bar takes a line
  less.
- In a window 910 to about 1090 px wide the lanes still go down, by 77 px, while one part is heard alone or left out: the
  piece's settings have not the room beside it. With a long name that is so up to about 1200 px.
- Practising the pitches is one press further than it was.
- The keys that write on the stave are not in sight beside it. Whoever uses them finds them in Help.
- Over the pitches, a crotchet and "each" say that each is played for one beat. That the tune's rests are left out is told
  to a reader and under the pointer: no picture here says it.
- Words with no picture yet: a part's Name, Sound and "Do is on"; on Notation's panel Time, Key, Bell colours and Show the
  pitch; and each beat's Strike, Hold and Rest.
- The page open in two windows keeps one piece between them, the one changed last, as before.
- The eight pictures are in the app cut to 560 and 256 px. The files they are cut from, 2048 px square, are not in the
  repository.

**Tests whose expectations changed**

| Test | Was | Now | Why |
|---|---|---|---|
| `make-layout.spec.ts`, the strip as drawn | the ways between pages in the strip's middle at 1280 px; Make my video at its end | in the middle from 1280 px, against the end at 1120 px; Make my video then Use in Ensemble at the end | a second button at the strip's end |
| `make-layout.spec.ts`, the strip on a phone | Make my video the strip's last line | Make my video, then Use in Ensemble under it, each as wide as the strip | the same |
| `rhythm-make.spec.ts`, the first page | the strip ends with Make my video; `#make-pages > #btn-make-video` | it ends with Make my video and Use in Ensemble; the button is inside the strip's last group | the same |
| `notation-make.spec.ts`, every control is named | "➜ Make my video", "Download PDF", then the two practice buttons | "Practise the tune", "Make my video", "Make a PDF", "Use in Ensemble" | the order the work goes; one Practise; one more |
| `notation-make.spec.ts`, eight places | a button named "Download PDF" | "Make a PDF" | renamed |
| `notation-make.spec.ts`, the stave as a reader is told it | "… then press a pitch to write it in the blue box …" | "… then a pitch. ◀ ▶ move the blue box. Keys: …" | shorter |
| `notation-make.spec.ts`, the practice row | two buttons on one row, 44 px each way | checked with the other tiles in the new tests | one tile now |
| `rhythm-practice.spec.ts`, `pitch-practice.spec.ts` | a button for each view; the view's sentence begins "Your tune's rhythm, without its pitches:" | one button, "Practise the tune", then Rhythm or Pitch in the view; the sentence begins with the bars, or the notes | one Practise, two ways; shorter |
| `place.spec.ts`, `place.test.ts` | "…then press Make my video." | "…then press Video." | the button's word |
| `ensemble.spec.ts`, wherever a control is pressed by its name | "See an example piece", "To the start: …", "Count-in, beat, ending", "Hear all the parts", "Move up" and the rest, as words | the names as they now are, and the word on each tile | pictures and one word |
| `ensemble.spec.ts`, the order of the page | the piece's settings under its name on a wide window, before the zoom on a narrow one | straight after their own button on both | one order at every width |
| `ensemble.spec.ts`, `ensemble-send.spec.ts`, `arrangement*.test.ts`: what is told | the sentences as they were | the shorter ones | fewer words, the same facts |
| `build.spec.ts`, the example piece | "See an example piece" | "Example: see a piece of four parts" | renamed |
| `ensemble.spec.ts`, a piece undone to no piece on a device that keeps nothing | leaving is not asked about | it is | a piece undone away is kept like any other, and there it could not be |
| `rhythm-practice.spec.ts`, `pitch-practice.spec.ts`, a view as it opens | its heading has the focus | the way on show has | the ways are the first thing in the view |
| the same, during the count-in | a line of words says it | its picture is ringed, and the words are for a reader | pictures before words |
| the same and `notation-make.spec.ts`, "Write a note on the stave first." | on the stave's own line (`#stave-said`) | under the tiles (`#stave-refused`) | told where it was pressed |
| `exercises.test.ts`, no pattern that looks behind | the Resources pages' code | all of the app's own code | an older tablet reads one as an error in the whole page, wherever it is |

## Unreleased — Ensemble, stage 3, first part: a piece is saved as a file of its own, opens anywhere, and is kept on the device as it is changed

**Where this comes from:** the owner's brief of 28 December, the third of its four stages ("direct transfer and
persistence third"). This is the persistence half, on its own: saving, opening, and not losing a piece. Sending a
board straight from a Create page, and opening a part where it was made, are the next parts of the stage.

**What is new on the page**
- **Save**, in the bar beside the piece's name. The device is given a file named after the piece
  ("Autumn song.seesong-piece.json"). It holds the whole piece: each part's music as it was brought in, where it comes
  in, what it does when its music ends, how it is shown and heard, where it came from; the tempo, the time, the
  count-in, the steady beat and the ending. Ctrl+S saves too, where the browser would have saved the page itself.
- **Open**, beside it, and "Open a saved piece" on the empty page. The piece opens on any device, with none of the
  boards its parts came from. Opened in place of a piece on show, it is a step: Undo brings the other back.
- **New**, beside them: the piece is put away and the page is as it is before any board is added. Undo brings it back.
- **The piece is kept on this device as it is changed.** A page loaded again, or come back to another day, has the
  piece as it was left, and says so (since the second part to a screen reader only). So the page no longer asks before it
  is left: there is nothing to lose. (That is so of a piece put away by New or Open too since the second part: until then
  it was lost with the page.) Where a device will not keep it (its storage full, or switched off), the page says so for as
  long as that is so, and asks before it is left unless the piece is as it was last saved.

**A piece is a file of its own kind, not a board's.** A board's file is a project: pages of cards, pictures, a song.
A piece has no pages, and every build that reads projects refuses a project with none; and a build older than the
piece would drop a part of a project it did not know when it next saved. A piece kept inside a project could
therefore be lost by being opened. So it is its own file, which a build that does not know it leaves alone. Board
files are read exactly as before, and none is ever written here.

**Nothing is made up, and nothing is left out in silence**
- A file that is not a piece this page can show is not opened in part. It is told what it is: a board ("Add it with
  Add a board"); a piece saved by a newer version; a piece that has been changed and is no longer one, with what is
  wrong; a piece of more parts than the page shows. The piece on show is as it was.
- Anything a file holds that this version does not know is left out and said.
- A saved piece given where a board is wanted is not read as a board: it is said to be a piece, with what to do.
  Dropped alone on the empty page, it is opened.
- A piece kept on the device that this version cannot read is said, and left where it is for the version that can.
- **A board's own pictures.** A part is a board's music, shown with its cards: pictures a teacher put on the board
  were never brought in, and nothing said so. It is said now, as the board is added.

**Tests whose expectations changed** (`ensemble.spec.ts`): the three that leave the page with a piece on it now run
on a device that keeps nothing, where the page still asks. Each opening of the page in a test is a first visit
unless the test says it is coming back. `read-board.test.ts`: a board read gives the count of its own pictures.

**Open, the owner's**
- The page is still at `/ensemble/` with nothing linking to it. It stayed off the start menu because a piece was lost
  when the page was left. That reason is gone.
- A phone's bar is a line taller for New, Open and Save.

**Not done, and said so**
- Two tabs of the page on one device keep one piece between them: the last to change it is the one found next time.
- What a device keeps is that browser's own storage. Clearing the browser's data clears it; a private window keeps
  it only until the window is closed. Save is the copy that lasts.
- Whether a download reached the device is not something a page is told. "Saved as ..." says the file was given.
- On a computer several people use, the next to open the page in the same browser finds the piece. New takes it off
  the page; since the second part it is still kept, and Undo brings it back. Clearing the browser's data takes it off the
  device.

## Unreleased — Resources: an activity opens on its start, with what to do and one button

**Where this comes from:** the owner, 28 December 2026, of "Tap the rhythm" opened at Level 1 on a phone: it was not
a clear enough place to start from.

**What was there.** A level opened on its first round's own screen, with nothing begun: "Round 1 of 4" and
"Score 0"; four dots that meant nothing yet; the round's cards; a small button with one of four names (Listen, Go,
Play or Show me, by the activity); what to do, in a line under that button; and in the three tapping activities a
round Tap pad several times the button's size, which started the round as well. Two things to press, the larger of
them not the one the words named, and the words below both.

**What is there now.** A level opens on a start, and nothing of the round is on the page:
- the activity's name and its level, as before;
- what to do, in the words of the activity's own list, large, a sentence to a line;
- what the level holds, in the words of its level card;
- one button, **Start**, large and in the middle;
- how many rounds there are (4 of tapping, 8 of anything else).

Start begins round 1 at once: the count-in, the sound or the note. Next, Try again, Play again and Try Level N
already began their rounds at once, and still do. It is so in all ten activities of Rhythm, Pitch and Notation.

**With it:**
- The way back reads "Back" until Start is pressed, when nothing has begun to be stopped, and "Stop" after it.
- Start is described by the words over it for someone who is read the page, and is the next stop after the title.
- The first button has one name. After the first round the buttons are as they were ("Hear it again" and the rest).
- The pad no longer starts a round, and a card can no longer be pressed before the sound to start it: neither is on
  the page until the round has begun. The lines that said how to begin ("Press Listen. Hear the rhythm, then tap
  it." and its like) are gone with what they explained.
- The cards to answer with come onto the page as Start is pressed, and one may be where the button was. The rest of
  a double click on Start is not an answer (a click says whether it is the second of two). A card pressed once is an
  answer at once, however soon.
- A press that lands on the pad in that moment is heard as a knock and is not counted. Taps made before the rhythm
  begins never were.
- "Tap the rhythm" is described in two sentences where it was one with a semicolon: "See the cards and hear the
  rhythm, then tap it. Hold the long notes." On its list as well.

**Not changed:** the rounds, the scoring, the levels, the sounds and their timing, the Teaching settings, the score
screen, and every round after the first.

**Tests whose expectations changed** (`resources.spec.ts`, `rhythm-activities.spec.ts`): the first button's name
(Start, for "Show me" and "Listen"); the way back pressed before a level is begun ("Back"); "a card pressed before
the sound plays the sound" (there is no card to press: the round is not on the page); the double click, which is
now on Start. `enter()` takes a level to be open when its first round is made, 4 rounds or 8.

**New tests** ("an activity opens on its start: what to do, and one button", seven): every activity's start, what
is on it and what is not, and Start by the keyboard; that only a level opened is a start; the double click in a
tapping round; and the start whole in the window on a small phone, a phone, a phone on its side and a computer.

**A fault of this work, found before it was sent.** The sentences were first told apart by a pattern that looks
behind. Safari before 16.4, which older tablets cannot be taken past, reads such a pattern as an error in the page's
whole script: none of the Resources pages would have loaded there. Nothing here runs that Safari, so no check
showed it. The pattern is gone, and a unit test now refuses one anywhere in the app's own code.

**Checked:** 206 browser tests in the twelve files that use the Resources pages, the whole unit suite and
lint. 37 deliberate faults, some of them the same fault tried again as the code changed. 33 were caught at first by
a failed expectation. Two got through and showed checks too slack (Start's height in a short window, the width of
the words' column): made exact, the checks catch both. Two more got through because the step each took out did
nothing (a trim, and a space matched for no reason): both steps were taken out.

**Not checked:** on a phone or a tablet in the hand, in Firefox or WebKit here (GitHub's checks run their marked
tests there), or with a pupil.

**Open, the owner's:** the start is words and one button. The activity's own picture from its list is not on it.

## Unreleased — Teaching settings: the page is drawn again once for each time they are opened, whenever the browser says they have shut

**Where this comes from:** one of `main`'s checks failed on 28 December, after the other-browsers work was merged:
`resources.spec.ts` "the teaching settings and the keyboard", at "shut by Done, in the same turn". The settings had
shut and the page under them had not been drawn again. It passed on the same code before the merge, and passes here.

**The cause, which was the page's and not the check's.** What the settings change is drawn as they shut, and once:
the page kept a mark from the moment it drew until it heard from the browser that the dialog had shut. Chromium sends
that news with its next picture of the page, not at once: measured here, between 1,386 and 2,276 other pieces of the
page's work ran first. Settings opened and shut again before the news of the last shutting found the mark still up,
and nothing was drawn: a changed setting would have been left showing as it was until the page was next drawn. A
person is not that quick. A check is, on a machine whose next picture comes late, which is why it failed there
once and has not failed here.

**The mend.** The page counts the times the settings are opened, and draws once for each: nothing is kept from one
shutting to the next, so it no longer matters when the news comes. News heard while the settings are open again is
of the earlier shutting and draws nothing under them; the page is drawn when those are shut. Nothing a person sees
or does is changed.

**The check that was missing.** "the teaching settings shut, opened and shut again before the page hears of the
first shutting" does it inside one turn of the page, so the news cannot have come: three shuttings (Done, Escape,
Done), each drawn; no fourth drawing when the news comes; and news that arrives with the settings open again draws
nothing under them. It waits for the news itself and for no length of time. On `main`'s code it fails every time,
on its first expectation (the second and third shuttings are not drawn).

**Checked:** the eight tests of the teaching settings pass. Seven deliberate faults, the first of them `main`'s code
as it was: each is caught by a failed expectation. Not run on GitHub's machines until this is pushed.

## Unreleased — Firefox: the note's length is in sight on a Create page of cards; WebKit: a choice reached by an arrow key is ringed; more journeys run in Firefox and WebKit

**Where this comes from:** the tests that also run in Firefox and WebKit were 14 of 1,150. 22 more were given the
mark, each a journey a pupil or a teacher makes in Rhythm, Pitch or Notation, to see which pass there. Of 72 runs
(36 tests in two browsers) 69 passed. The three that did not are below: each was a fault of the app.

**A fault, in Firefox, mended.** On a Create page of bells, hand signs or written note cards, in a window 1000 px
wide or more, "Note length" was not in sight: the page said "Choose how long the next card is held" and offered no
way to. Every card could only be held for one beat. It has been so since the page was laid out as the owner drew it
(23 December). The length stands in a place in the bar, and that place was shown by a rule for a place that is not
empty; in Firefox it stayed out of sight after the length was put in it. The place is now marked empty or not by
what fills it, as the row over the tray already was.

**A fault of timing, mended.** A browser tells a page that its window's width changed a moment after it did. The
Teaching settings were fitted to a phone's width only when told, so settings opened in that moment (WebKit opened
them so, straight after a window was narrowed) were a wide screen's: every group open and the first group's name,
which is no button there, holding the focus. They are fitted now to the width the window has as they open and as
it changes size, as well as when the browser says that it changed. A person would have had to open them within a
frame of turning a phone to meet this.

**A fault, in WebKit, mended.** One of a few choices is ringed where the keyboard is: the tempo, where do is and
the key do stays on in the Teaching settings, and a note's length on Notation's Create. WebKit says that a ring is
due on the choice Tab reaches and not on the next, reached by an arrow key, so the ring was drawn on the first and
lost at the next. The choice still showed as chosen; where the keyboard was did not. The page now keeps its own note
of whether the keyboard or a pointer was used last, and a choice that has the focus is ringed while that note
stands. For a pointer or a finger nothing changes: a press takes the note away. (The first run showed this with the
focus put there by the test's own hand, which no person does; the test was made to arrive by Tab, and the second
run showed it was the app.)

Tests changed:
- `resources.spec.ts`, "the key do stays on can be chosen while do moves": the pair is reached by Tab before the
  arrow; the choice the arrow left is not ringed; and the page's own note of the keyboard is tried alone, in the
  browser that can be made to say no ring is due: no note and no ring after a press of the pointer or a key that only
  shifts another, both after a key, the ring yellow with more contrast, neither after the next press.
- `notation-make.spec.ts`, "a note's length by the keys": the note an arrow reaches is ringed and the others are not;
  the page's own note tried alone there too, with the ring in the text colour in forced colours. Tab from the board
  may stop once on the panel that holds the notes before it reaches them: Firefox stops on a box that scrolls, so
  that the keyboard can scroll it. Any other stop there still fails the test.

New test:
- `resources.spec.ts`: the settings are fitted to the width the window has as they open and as it changes size,
  whether or not the browser has yet said that it changed.

Marked to run in Firefox and WebKit as well: 23 tests in `resources.spec.ts`, `rhythm-activities.spec.ts`,
`place.spec.ts`, `notation-make.spec.ts`, `rhythm-make.spec.ts` and `notation-lanes-start.spec.ts`. No step of
theirs changed but those above.

**What an independent reading of the above found (27 December), each seen before it was acted on.**

- *A fault this work caused, mended.* The page's note of the keyboard left out the four keys that only shift
  another, and not a key pressed while one is held. So a card pressed with the pointer was ringed at Ctrl+Z, at a
  zoom key, or at Alt with a letter, where a browser rings nothing. A key under Ctrl, Cmd or Alt no longer counts.
- *An older fault, in WebKit, mended.* A setting reached by the keyboard is brought into view with its words. The
  page asked the browser whether the keyboard was in use, and WebKit does not say so of a choice an arrow reaches:
  on a small phone the fifth key of "Do stays on" was ringed (since the mend above) and left 22 px under the foot
  Done is in. The page now goes by its own note of the keyboard as well. A new test showed the fault in WebKit's
  run before the mend, and passes in Firefox, where there was none. A press of the pointer still moves nothing.
- *Three weak tests.* The settings' fit passed when they were fitted at opening only where the window is narrow,
  and when they were fitted again at every change of size (which shuts a drawer a person had opened, at a phone's
  address bar sliding away). The ring at an arrow was tried on "Do moves" and on the note lengths only. Each is
  tried now, and the two breaks fail.
- *A test that failed on arithmetic.* `notation-make.spec.ts`, "a note is tapped, then a pitch", asked for a note
  length's radio button to be the whole tile to the last digit, by two routes of measuring. It passed four runs in
  Firefox and failed the fifth by 7.6 millionths of a pixel. The first tap brings the tiles into view while the page
  is still settling, and leaves the page at one of two places (seen in two runs of eight, and six); at one of them
  Firefox's two routes differ by one step of its arithmetic. The two are compared to a hundredth of a pixel: a
  button a fiftieth of a pixel short of its tile still fails.

Not checked by the reader or here: Firefox and WebKit outside these tests, Safari itself, and a page zoomed so
that its width is a part of a pixel off 700 or 1000 px.

## Unreleased — Ensemble, stage 2: a part is placed where it lies, and the piece is heard

**Where this comes from:** the owner's brief of 28 December, the second of its four stages ("part editing and
rehearsal second"), under the rule given with it, here in my words: the page is for a primary teacher, not for
someone who produces recordings, and what grows is the music the model can hold, not the number of controls. The
first stage (the page, its timeline and one inspector) is on `main`; this one sits on the small pull request that
follows it.

**The page is still at `/ensemble/` and nothing links to it.** It now plays a piece. It still saves nothing and
makes no video (stages 3 and 4), so a piece is lost when the page is left, which is why it stays off the start menu.
No other page changes. The video of one phrase in three representations is untouched: `drawLanes`, its layout, their
unit tests and golden frames are as they were.

**What is new on the page**
- **Play.** One button, Play or Pause. From before the first beat the piece is counted in (the page counts with it
  as the bar is counted, up from one: "Count-in: 1 of 4"; two bars of four are one to four twice), then played to
  its end with every lane following, and the page is back before the first beat. Pause stops on the beat reached;
  Play goes on from it with no count-in; a press on another beat while it plays goes on from there. A note still
  sounding where the piece is picked up goes on sounding and is not struck again: what plays is one mix of the whole
  piece, from part of the way in, and what was already sounding there comes in over a hundredth of a second.
- **A change made while the piece plays** (how loud, what is listened to, the tempo, a board added, a step undone)
  is heard from where the sound has got to, part of the way through a beat or not. The beat is not begun again, the
  next comes when it was due, a held note goes on, and the old sound gives way as the new one comes in, with no gap
  and never louder together than either alone. In the last beat too: that beat is not begun again, and the piece
  ends when it was due. However long the new sound takes to make (a long piece, a slow tablet), it starts where the
  old one has got to by then, and not behind it. A new tempo is taken up from the same place in the music.
- **What is heard is a choice of three**, in a part's settings ("Listen to"): all the parts, this part alone, the
  other parts. Every lane goes on showing its part whatever is heard. What is being heard is said beside Play, with
  "Hear all the parts" to end it, and a lane that is not heard says "Not heard" on its head. It is a choice for the
  sitting and no part of the piece: it is not a step for Undo and will not be saved.
- **How loud** a part is: Loud, Medium, Quiet or Silent. A silent part's lane is shown as it was.
- **A handle where the part chosen comes in.** Slid along its lane, or moved with the arrow keys (Home for the first
  beat), it brings the part in earlier or later a beat at a time, or a bar at a time for a tune written in bars.
  While it is held the page says where the part would come in. **"Comes in on"** in the settings is a bar and a
  beat, typed; in a piece with no bars, one box, a beat.
- **"How many times"**, for a part that repeats: until the piece ends, or two to eight times, after which it has
  finished. Its settings say where its music lies: the beats it takes, how many times it is played, and how long
  that is in all.
- **Set once for the piece**, one press away in the toolbar ("Count-in, beat, ending"): the count-in (none, a bar or
  two bars; four beats or eight where the piece has no bars), the steady beat under the parts (on or off; the
  count-in is heard either way), and where the piece ends (when its parts have finished, or after a bar a teacher
  chooses: every bar, or beat where there are no bars, up to sixteen past where the piece ends now). With an ending
  that is said, every part may repeat, in whichever order they are set to. A part set to repeat never makes the
  piece shorter: the piece keeps the length it had, as an ending that is said, and says so where the choice was made.
- **"Name, look, sound"**, one press away in a part's settings: its name, how it is shown, and what plays it. A
  rhythm is offered percussion (a clap, a wood block, claves, a hand drum, a shaker) and a tune a sound that has
  its pitches (a bell, a xylophone, the soft organ). Neither is offered the other's: a wood block cannot play a tune.
- **Where the tunes of a piece are not in one key**, the page says so as it did, and now offers what may be tried:
  one tune's tonic put where another's is, in one press, said where it was pressed ("… is now do on C here (made do
  on D). Its own music is not changed, and Undo puts it back."), with the focus on Undo. A tune's own list ("Do is
  on", or "Key") offers the same places. For a tune with a do, a name is one pitch: "do on G" is the G above middle
  C, where a tune written in G has its own do, however the lane is drawn. Nothing is moved until a teacher presses; a tune's own music is never
  changed; a piece whose tunes are in different keys is played as it is, and is not called wrong. Written pitches
  have no do: none is assumed for them and nothing is offered to move them.

**In the model** (`src/music/arrangement.ts`): three things a piece may now say, each left out where it does not.
A part that repeats may say how many times (`entry.times`); a tune may be given a tonic for this piece (`tonic`),
its own music unchanged; the piece may say how long it is (`ends`), never shorter than its parts that end by
themselves take, and whole bars where it has bars. A piece made before them is valid as it was. The version is still
1: no piece has been saved anywhere yet, so there is no file of the earlier shape to keep opening. Stage 3, which
saves, fixes the shape.

**In the code.** The steps are pure and tested without a page (`src/teach/arrangement-edit.ts`): `setTimes`,
`setEnds`, `setCountIn`, `setBeat`, `setVoice`, `setLoudness`, `setTonic`, `tonalProposals`, and the lists a teacher
chooses from. A step that would leave the piece with no ending keeps the length it had, as an ending that is said,
and says so. A step that changes nothing gives back the piece it was given, so it is not a step for Undo.
`playFrom` (`src/teach/arrangement.ts`) is the one mix played from a beat, and `playOn` the same mix from any place
in it: a mix can say what was already sounding at one of its samples (`carried`), which is what comes in gently and
is not struck again. The player the activities and the practice dialogs use (`src/exercises/player.ts`) can now be
given a sound that takes over from the one playing, at a place it keeps on the audio's own clock (`takeOver`): the
old one plays on until the new one starts, the two levels cross over a hundredth of a second and add up to one all
the way, and what the old one played while the new was being made is passed over in the new. `countedAs`
(`src/music/arrangement.ts`) is how a count-in is counted; `doOn` is the one pitch do is put on for a name. The
existing mixer, schedule and instruments are reused; no new sound is made.

**Found while testing it, and mended here**
- On a phone, "Not heard" was cut off beside the head's picture, and the choice "The others, without this part" was
  cut to "The others, withc" in its list. Both were found by looking at pictures of the page, not by a test; each
  now has a test that measures the words against the room they have.
- On a phone narrower than 390 pixels the page scrolled sideways once "Count-in, beat, ending" was open: the three
  lists stood beside their names in a row 374 pixels wide whatever the window (64 pixels off the side at 320). They
  are now each under its name, the ending's on a line of its own. Found by measuring ten widths while asking why a
  style rule could be removed without a test failing; the page's tests had only ever used a phone 390 wide. A test
  now uses one of 320.
- On a phone, what "Count-in, beat, ending" opened came after the three buttons for how much is in view, on the
  screen and in the order of Tab. It now opens straight under its own button. Seen in a picture of the page.
- Choosing the instrument a part already has, or the loudness it already is, made a step for Undo that undid nothing.
- With the tunes of a piece in three places, two apiece and one, the proposals named a place no tune could be shown
  from and so offered nothing. Each place is now tried in turn, the one most tunes are at first.

**Found by the automated reviewer on stage 1, after it was merged**
- **Mended here.** A copy of a part made while a board's file was still being read could take the eighth place, and
  the board then came in as a ninth part: the room was counted before the file was read and not after. It is now
  counted both times. The test holds a file while it is read and makes the copy.
- **Left, and said.** Where a part repeats and the piece ends part of the way through one of its held notes, the lane
  shows that note's own card (a "ta-a" on the last beat, held for one). The page already says so in words ("… is 1
  beat into its pattern when the piece ends, and stops there with the others"). Showing a shorter card there would
  be rewriting the part's music, which the page does not do; an ending where the pattern is whole is one choice in
  "The piece ends".

**Found by a second independent reading, of this stage, and mended here (28 December)**

A reader given the stage and no part in making it found twelve faults and four matters of looks, each with a test
that failed because of it. All of them passed the stage's own tests (60 in the browser, 276 of the rules). Each
was run again here, and failed as the reader said, before anything was changed.

- **A change made while the piece played began the beat again.** The sound stopped and started from the top of the
  beat it had reached: that beat's click twice, the next beat late (2.85 seconds after the last at a tempo where a
  beat is 1.5), and a note being held struck a second time. The stage's records called this the design and, in the
  same paragraph, said nothing was struck again. It is the brief's own rule that was broken. The piece now carries
  on from where its sound is (above). The stage's test had read which beat the new sound started from, never when.
- **"Try … with do on G" put do on the G below middle C**, an octave under the tune's own do and lower than any do a
  board can be made with; and on the G above when the same lane was drawn on the stave. One button, two sounds. A
  name is now one pitch (above). The unit tests had asserted the number the code gave.
- **"Repeat" chosen for the longest part cut it in half.** The example without its bells went from eight beats to
  four, with nothing said where the choice was made. The piece now keeps its length.
- **Whether every part could repeat depended on the order the lists were pressed in.** The tune and then the bells
  was refused; the bells and then the tune was done. Both are done, and give the same piece. The refusal, and one
  other, counted in beats beside settings that count a bar and a beat: they count as the page does.
- **After Undo, a list in a part's settings could show a choice the piece did not have.** "Do is on" said "C, as it
  was made" while the bells sounded from F, and the choice could not then be made. The page read which choice a new
  list had after giving that list's choices away.
- **Enter held on a tonic that was tried undid it, and then the steps before it,** down to an empty page: the first
  press gives the focus to Undo, and the key's repeats pressed it. A held key now presses a button once.
- **A count-in that is not whole bars was counted two ways on one page.** The page's note and the clicks said "3,
  1, 2, 3"; the words beside Play said "1 of 4" to "4 of 4". Two bars of four were counted "1 of 8" to "8 of 8",
  which is on past the bar. Both are now counted as the bar is.
- **Picked up in a note held on the soft organ, the sound began in the middle of a wave** (a first sample of 0.22,
  where the sound moves 0.035 at most between two samples). What was sounding now comes in from nothing.
- **A part that is Silent and is listened to alone was heard, and still said "Silent".** While it is listened to
  alone, a line under the lists says why it is heard: "… is silent in the piece. It is heard now because it is
  listened to alone." (Said in the list itself, the words were too long for a list on a phone.)
- **Escape while the handle was held put the settings away, and letting go still moved the part.** Escape now gives
  the slide up and nothing else.
- **In a piece with no bars whose parts all repeat, the latest ending offered was "After beat 17".** Endings are
  offered to sixteen past where the piece ends now, so a later one is always there.
- **An ending the page kept for a teacher stayed said, and moved out.** Where a part ends by itself again and the
  ending says no more than the parts do, it is no longer said. An ending moved to a bar line now says that is why.
- **Looks.** Under 400 pixels wide the second box of "Comes in on" lay over the list beside it (38 pixels at 320, 11
  at 375, 3 at 390: measured at fourteen widths): the two boxes have a line of their own there. On a small laptop
  the chosen lane went under its own settings when "Name, look, sound" or the piece's settings opened: it is kept in
  sight. A double press on a lane's head, a lane or "Count-in, beat, ending" opened and shut it: the second press
  of a double press is passed over.

**Found by looking at pictures of the mended page, and mended (28 December).** On a phone, "How many times" showed
"Until the piece er": the choice was too long for half the sheet's width. It is now "Until the end". The page's tests
had measured only the choice each list opens on. Every choice of every list in a part's settings is now measured at
320 and 390 wide, and the ones that are too long are named in the test, so that another fails it.

**Found by the automated review of the pull request, and mended (28 December).** Three faults, all in the way a
change made while the piece plays is handed from the old sound to the new: the mend of the second reading's first
finding. Each was written as a test first and failed on the code as it stood.
- **A change in the last beat began that beat again.** Where a piece could be picked up was kept no later than the
  start of its last beat, so six tenths of the way through beat 8 the sound went back to the top of it: its notes
  were struck a second time and the piece ended that much late. Any place in the last beat is now a place like any
  other, and so is the ringing on after it (a change in the last moments of the piece lands there): no beat is
  begun, and the piece has ended.
- **A note struck during the hand-over sounded in both sounds.** The old sound faded over a hundredth of a second
  while the new one was at its full level from the start; only what was already sounding was made to come in. A
  note struck in that hundredth of a second was in both: half as loud again half-way through, and over the ceiling
  the mix is kept under. The new sound now comes in as the old one gives way, by the player's two levels, which add
  up to one all the way; the sound it is given is the mix itself, with nothing made to come in a second time.
- **The time the new sound took to make was not allowed for.** Where the old sound had got to was read before the
  new mix was made, and the new sound was started after: the old one had played on meanwhile, so the new one was
  behind it by the making. A fifth of a second to make put the music a fifth of a second late, at every change;
  on a laptop with the example piece it is a few thousandths, which is why it was not seen. The place is now a
  time on the audio's own clock. The new sound starts as soon as it can and passes over what the old one has played
  since, as so much music: at a new tempo, so many beats and not so many seconds.

Of these, my own tests asserted two as the design: "the new one is at its own full level throughout", and a place
"no further on than the start of the piece's last" beat. The third was tested on a clock on which no time passed
between asking where the sound was and starting the new one.

**Not mended, of what that reading and those pictures found**
- **On a phone, some choices are too long for the half of the sheet a list has**, and are cut short in the closed
  list once chosen. At 390 wide: the owner's "Play once, then show rests" and, behind "Name, look, sound", "Written
  note cards". At 320 also "This part alone", "The other parts", "Soft organ (held)" and both places for do. The
  list as it opens shows each whole. Giving each list the room its longest choice needs makes the sheet a line or
  two taller, and "How loud" then needs the sheet scrolled: the owner's to choose (`docs/cohesion.md`). (Mended on 29
  December, without that price: see "a rhythm is written on one line", above.)
- **Bars chosen and taken away again can leave a piece longer** (an ending after beat 7 becomes 8 with four in a bar,
  and stays 8). An ending is whole bars where there are bars; putting it back would need the piece to remember what
  was said before, which it does not hold. Each move is said.
- **On a phone, long names that begin alike read the same on the lanes' heads**, and the lanes do not scroll while
  the handle is slid (the bar and beat boxes take a part anywhere). Both want a phone in the hand.
- **Pause and then Play goes on from the top of the beat on show**, not from the middle of it.

**Left as it is, and why**
- **No loop over a range of beats.** The brief names it as optional. "This part alone" and "The other parts" with a
  press on a beat cover the rehearsal it describes; a loop is another control on every sitting, so it waits for a
  teacher to miss it.
- **Hearing is chosen in a part's settings, not by two buttons on every lane's head.** The brief asks for mute and
  solo controls on the head. Three words in one list say the same three things and cannot contradict each other, and
  a row of small buttons down every lane is the look of the multitrack editor the page is not to become. The head
  says "Not heard" where its part is not. This is my reading and the owner's to overrule.
- **A proposal is tried and undone, not previewed and then accepted.** One press puts the tonic there, says what
  moved and from where, and leaves the focus on Undo. A separate preview would be a second state of the piece to
  explain.
- **On a phone, a part's settings can lie over Play.** The sheet is put away, or the page scrolled, to reach it.
- **A piece cannot be kept.** The browser asks before the page is left; nothing can be saved until stage 3.

**Decisions that are mine, for the owner** are listed in `docs/cohesion.md` ("Ensemble, stage 2").

**Tests**
- New: `test/unit/arrangement-rehearsal.test.ts` (84): a number of times, where a part lies in a sentence, where
  the piece ends, the count-in and the steady beat, what plays a part and how loud, what is heard, a tune's tonic for
  this piece and what may be tried, playing from a beat and from any place, steps that change nothing, and every
  step on a frozen piece.
- New: `test/unit/player.test.ts` (13): the player on an audio clock of the test's own. When a sound is started and
  stopped; the place to take over at, read off the audio's clock and not the page's; that the old sound plays on
  until the new one starts and the two levels add up to one all the way through the hand-over; that a sound which
  took time to make passes over what the old one played meanwhile, and at another tempo passes it over as so much
  music; that its cues are timed from the place; and what happens to a place in a sound since replaced, in audio
  that had to be woken, and where nothing was sounding.
- New in `test/e2e/ensemble.spec.ts` (now 80, six of them also in Firefox and WebKit): playing and pausing;
  the owner's eight beats, heard, each part alone; what is heard; a change, a board brought in and a step undone
  while the piece plays; what plays a part and how loud; keys that differ and what may be tried; written pitches;
  a number of times and the ending; a bar and a beat typed; the handle; a rehearsal on a phone; and, from the
  faults that passed: what is played after a change, the piece's settings undone, and a phone 320 wide.
- Changed: `arrangement.test.ts`, `arrangement-parts.test.ts` and `arrangement-edit.test.ts`, where "a piece needs
  a part that does not repeat" became "or says how long it is"; in the page's tests, the last part that ends by
  itself may now be set to repeat (it was refused), the toolbar's order, and the settings that are now one press
  away.
- From the second reading, eighteen browser tests: a change part of the way through a beat (the next beat's time is
  read from the page, and the held note's level from the sound); a new tempo; a change in the count-in; how the
  count-in is counted; "Repeat" for the longest part; every part repeating in three orders; every list after Undo;
  one sound for a tonic however the lane is drawn; Escape with the handle held; Enter held; a silent part listened
  to alone; a double press; a small laptop; and five widths of phone.
- From the automated review, two browser tests: a change a third of the way through the last beat (the piece ends
  a beat after that beat began); and a change whose sound is slow to make, in which the test makes the browser's
  audio take a fifth of a second to get a sound ready and writes down what is asked of it. Read off the audio's own
  clock, the new sound starts within a thousandth of a second of where the old one is, and within two thousandths
  of a beat when the tempo is changed as well; the old level goes down and the new one up over the same hundredth
  of a second.
- Deliberate faults, one at a time (`test/README.md`, "The Ensemble page"): 82 in the pure code, 81 failing a test at
  once; 67 in the page and its styles, 57 failing a test at once. What did not fail showed six missing checks, each
  added and then caught, and five things that did nothing, each removed. On the second reading's mends: 30 in the
  rules, the sound and the player, 26 failing at once; 22 in the page and its styles, 19 failing at once. What did
  not fail showed three missing checks, each added and then caught; two things that could never matter, each
  removed; one fault that changes nothing; and one that is not caught and is said (`test/README.md`). Four more on
  the two things found in pictures afterwards, all failing at once. On the automated review's three mends: 18 in
  the rule and the player, 17 failing at once (the other showed a test that did not reach the case it was written
  for; mended, and caught); 7 in the page, the player and the rule against the browser tests, 6 failing at
  once (the other showed a check too weak to tell the mix itself from a copy of it made to come in a second time: the check asked only that the sound's first sample was not nothing, and such a copy starts on what is left of a sum taken away from itself, which is nothing to sixteen places and not exactly; the check now asks for more, and the fault is caught).
- On this tree: lint clean (1,232 browser tests tagged); 2,577 unit tests in 92 files.

## Unreleased — Ensemble, stage 1: one piece of several parts on a page of its own, with nothing heard or saved yet

**Where this comes from:** the owner, 28 December, on the first page made for a piece of several parts, which put a
card of settings for every part down the side of the window: "this is overly complicated". Then a brief in four
stages ("layout and timeline first, part editing and rehearsal second, direct transfer and persistence third,
verified export fourth"), and a rule for all of them, here in my words: the Ensemble is for a primary teacher, not
for someone who produces recordings, and is not to become a multitrack editor; what grows is the music the model can
hold, not the number of controls. This is the first stage. The rule is written out in `docs/cohesion.md`
("Ensemble, stage 1").

**No page of the app changes, and nothing links to the new one.** It is at `/ensemble/`, reached by its address. It
makes no sound, saves nothing and makes no video: those are the next three stages, and until the page can save it is
kept off the start menu. The video of one phrase in three representations is untouched: `drawLanes` and its layout
are as they were, and their 379 unit tests and their golden frames pass unchanged.

**What the page is**
- **A toolbar:** the piece's name, Undo and Redo, "Add a board"; the beat shown ("To the start", "Back a beat",
  "Next beat"); the tempo; the beats in a bar; and how much of the piece is in view (Smaller, Fit, Larger). On a
  wide window its second line stays at the top of the window while the lanes are scrolled under it.
- **The piece across the page:** every part a lane, every beat a column down them all, under a ruler that numbers
  the beats and names the bars. One playhead, seen in every lane. At the left of each lane a head, with its name
  and a picture of how the part is shown: one of the cards it is shown with, or Notation's picture for the stave.
- **One inspector, for the part chosen and no other:** its name, the beat it comes in on, "Play once" / "Repeat" /
  "Play once, then show rests", how it is shown, and one small menu (Move up, Move down, Make a copy, Remove). On a
  window 700 pixels wide or less the lanes come first and the inspector is a sheet over the foot of the window.
- **Each state is drawn as what it is:** waiting to come in (a muted ground with fine lines across it, every beat
  of the wait counted as its bar is counted, "1 2 3 4", and a mark on the beat the part comes in on); sounding;
  held; a rest written in its music;
  finished (a dimmed, empty ground, darker than any lane that is playing; on a stave, empty dimmed paper to the end
  of the bar, with no rest written in it); starting again (a double line, with "2nd", "3rd"). None of these is
  written into a part's music.
- **Saved boards are brought in from their files,** one or several at once: a JSON file or a package, read with
  the project's own readers and never written to. The first starts the piece at its tempo. A tune written in bars
  keeps them and gives the piece its time, which the page says; a tune in another time is refused in both tunes'
  names. A file that is not a board is refused in words that say what would work.
- **An example piece** of four parts, for an empty page and for the tests: a drum that repeats, a tune with a note
  held over the bar line, bells that come in on beat five, fruit that finish after beat four.

**In the code**
- `src/lanes/draw.ts`, `src/lanes/layout.ts`: `drawParts` and `partsGeometry`, beside the three lanes' own, for any
  parts in any order. One function draws a page of a video and the timeline; cards, ties, holds and the stave are
  the three lanes' own drawing, shared.
- `src/teach/arrangement-edit.ts` (new, pure): every change to a piece as a step that gives a new arrangement, whole
  and valid, or the reason in a teacher's words. `src/teach/arrangement.ts`: `lanesOfPiece`, `partAt`.
  `src/teach/arrangement-demo.ts` (new, pure): the example.
- `src/ensemble/` (new): the page, its frame builder, and its reader of a saved board. `ensemble/index.html`, and
  one more page in `vite.config.ts`.

**Found while testing it, and mended here**
- **A press with a part's menu open was lost.** A press on another lane's head, or on Close, only put the menu
  away: the page was made again under the press, so the button pressed was gone before the press was over. The menu
  is now taken off the page where it stands. Found by a check written for a fault that had passed.
- **A window going from narrow to wide and back** (a phone turned on its side) left each lane's head at its old
  height, beside the wrong lane, until the next thing was done. The heads are made again with the lanes.
- **A name typed again as it was,** with a space after it, was a step, and Undo then seemed to do nothing. A step
  that leaves the piece as it was is no step.
- **On a page of a video, a part that comes in or starts again on the page's first beat had no mark on that page.**
  The video is a later stage; its drawing is the timeline's, so it is mended now, with the first column's own edge
  as the mark's place.
- **Three lines did nothing and are gone:** a finished lane's cards pushed past a beat they had all ended by; a
  second rule for which parts may be shown on the stave, beside the one that decides it; and giving the focus back
  after "Stay here", which a dialog that closes does by itself.

**Found by an independent reading of the stage, and mended here (28 December)**

The stage was read by someone who had not written it, after its tests had passed. It found 25 things and showed 24
of them with tests of its own; 22 of those failed on the stage as it stood. The lanes' geometry held. Most of what
was wrong was in the page, and the tests had passed because they drove the page as a teacher would not: every box
was left with Enter, the files' names were made up, and the phone's menu was never pressed.

- **Leaving a box that had been changed lost the focus, or swallowed the next press.** Tab out of a part's name left
  the focus on nothing; a press on another lane's head after typing only took the name. Every change made the heads,
  the settings and the bars list again, so what the focus or the press was on its way to was gone. Nothing on the page
  is made again now: what is still wanted is the same element, changed in place (`morphKids`), and every control asks
  for the piece when it is used and keeps none.
- **Undo by the keyboard did nothing straight after a change that was typed.** The keys were left to the box, which
  had nothing of its own to take back. They are the piece's unless something is being typed.
- **A button that switched itself off dropped the focus** (Next beat on the last beat, Undo back to nothing, and
  the other six of the toolbar's). The toolbar's buttons are said to be off and stay where they can be reached; pressed, they say why.
  "Add a board" at eight parts says so beside the toolbar, where it was a tooltip.
- **Escape with something typed in the piece's name took the name, closed the settings and left the focus nowhere.**
  It now takes back what was typed and nothing else. Escape again puts the settings away, and moves the focus only
  when it was inside them.
- **Parts were named from file names the app never writes.** Save writes `My_Syllable_board_project.json`, which
  became a lane called "My_Syllable_board_project". A part is now named from the files the app does write, and by
  the board's own title, as it was typed, where the file is named after it. No kind's usual title is a name.
- **On a phone, three of the four choices of a part's menu were cut off:** the sheet scrolls what does not fit in it,
  and so hid a list hung above it. The list is laid inside the sheet.
- **A file dropped on the page was left to the browser,** which would open it in the tab and take the piece away. It
  is taken as a board to add, wherever it is dropped. **The browser now asks before the page is left** by a reload,
  a closed tab or its own Back, while a piece is on it: until the page can save, that is all that can be done.
- **The playhead could not be seen down a stave** whose part was waiting, or had finished in that bar: the stave's
  white paper lay over it. It is drawn over the paper there.
- **On a stave, "Play once" wrote rests after the music had ended,** to fill its last bar, exactly as "Play once,
  then show rests" does. That was my choice, as printed music has it, and it was not the owner's: "Part finished:
  dimmed empty space", and finishing "must not modify the source phrase". The bar is now empty and dimmed, and a
  part that rests is the only one with rests. A rest of a part's own music is written whole wherever the part comes
  in; one that began a part coming in part-way through a bar had been lost with the wait before it.
- **A step refused because of another part said so in words about the wrong one:** "Bring it in earlier", of a part
  just brought in earlier. The words now name the part that is in the way and where it comes in. A part that could
  not be taken out had its settings put away all the same; they stay open, with why.
- **A step that changed nothing still gave a new piece,** in six of the seven steps, and the page said it had been
  done ("It is called "Bells" now."). The page had been stopped from keeping such a piece for Undo before the stage
  was pushed; the steps themselves had not. Each now gives back the piece it was given, and the page says nothing.
- **Smaller:** "To the start" did not scroll back to the start; Fit was a pixel too wide (rounded up); between 701
  and 743 pixels a part's last setting was outside the page; a piece of one part opened its menu with the focus on
  "Add a board", and Escape did nothing there; a held note said in syllables was cut at beat eight on the timeline
  of a piece with no bars, where only a page of a video ends its line; a stave card's length was written over its
  clef; on a page of a video with one or two lanes the playhead began at the top of the frame; a copy of "Drum 2"
  was "Drum 2 2"; two sets of files chosen at once could pass eight parts; a board whose music could not be read was
  told it was not a board; a file's size was checked after it was read; the page's order on a phone was not the
  order it was tabbed through; a head's name changed with its state; "Close" was not in Close's name; "−" and "+";
  "Each beat is 160 wide."; a note about the count-in on a page with no count-in.
- **Twelve comments said what the code did not do.** Each is now true, or gone with the code it was about.

**The owner, on a picture of the mended page (28 December): "never count down, its from the start to the bar
duration length".** A waiting lane counted the beats left before its part came in, "4 3 2 1". A wait is now counted
as its bar is counted, from one on the bar's first beat up to the number of beats in the bar: a bar's wait reads
"1 2 3 4" (or "1 2 3" in three), each number on its own beat, with the one on the beat now the strong one.

- **Every beat of a wait is counted, and the count starts where the bar does.** The first mend counted only the last
  four beats before an entry, a window kept from the countdown. A part that came in on the second beat of the second
  bar then read blank, "2 3 4", "1": a count that began on a two, which is not "from the start". Two bars of waiting
  read a blank bar and then "1 2 3 4". Now such a part reads "1 2 3 4, 1" and comes in on two, and two bars read
  "1 2 3 4, 1 2 3 4".
- **A piece with no bars is given no bar.** The window counted four beats there, which is a bar of four made up for
  music that has none. Each beat of a wait now has its number in the piece, from the piece's first beat: the numbers
  the ruler has over them.
- `countOn` in `src/lanes/draw.ts` is the rule. Tests hold, for every time from none to six and every entry up to
  beat twenty, that every beat of a wait is counted, that a count is one more than the one before it or is a one, that
  a one falls on a bar's first beat and nowhere else, and that no count passes the bar's length.

**The first screen says what a board becomes (28 December).** The owner, on a picture of the page before a piece,
with the links to Rhythm's and Pitch's Create circled: "What if you want more than one of these same ones in the
lanes". A piece may have several parts of one kind and always could: each board added is a lane, whatever it is, and
a part can be copied. The screen did not say so. It said to make a board "in Rhythm, Pitch or Notation", and its
three links to where boards are made stood in a row over "Add a board", where they read as the three lanes. It now
says that each board added is one group's part in a lane of its own, up to eight, of any kind and as many of one
kind as wanted; the two things to press come next; and the links come last, under a line and the words "No saved
board yet? Make one, save it, and come back:".

**A fault on `main`, met in this branch's checks (28 December).** It is not the Ensemble page's. The teaching settings
of the Resources pages were fitted to a phone's width when the browser said that the width had changed, and a browser
says so a moment after it has. A press that opened them in that moment opened them as a wide screen's: the focus on
the first group's name, which is hidden from a screen reader there and is no stop for Tab. The other-browsers branch
(PR #134) found this in WebKit and mends it: the settings are fitted as they open and as the window changes size,
wherever the width is not the one they were last fitted to. In GitHub's checks the same thing happened in Chromium
three times on one tree, at the phone step of "the teaching settings and the keyboard": twice on this stage's pull
request, and again on `main` once the stage was merged, which left `main`'s checks failing. It did not happen in 136
runs of that test here. That mend and its own test are brought across word for word (`src/exercises/page.ts`;
"the teaching settings are fitted to the width the window has as they open…" in `test/e2e/resources.spec.ts`), so
that the two branches change those lines in the same way. Taken out, the test fails; with it, the six tests of the
teaching settings pass. PR #134 is as it was.

**A test that read too soon (28 December).** A Chromium shard failed on the stage after this one, in
`own-pictures-many.spec.ts`: after Redo, a board of 27 pictures had one page of its two. Undo and Redo put a
snapshot back a picture at a time, as the browser decodes each, and the test read the pages once, straight after
the press. With every picture made 120 ms slower to load, the unchanged test fails here at the same line with the
same values; made to wait for the pages, all 22 tests of the file pass, slow or not, and fail when Undo or Redo is
made to put nothing back. The eight places in that file that read straight after Undo or Redo now wait. The app is
not changed.

**Left as it is, and why**
- Eight lanes are not all in sight on a laptop: a lane is 112 pixels high whatever their number. The toolbar's line
  now stays in reach above them. Lower lanes for longer pieces is a change to weigh with a teacher at the page.
- On a page of a video, eight lanes leave a card 18 pixels wide. The video is stage four, and how many lanes a page
  of one may hold is to be decided there, with the owner.
- The ruler's numbers are 13 pixels on a computer and 11 on a phone (they were 11 and 10). A phone fitted to its
  window is an overview.

**Decisions that are mine, for the owner** are listed in `docs/cohesion.md`: where the page is and why nothing links
to it; eight parts on the page; what a lane's head carries; that a piece needs one part that does not repeat until
it can be given an ending of its own; and, from the reading, that the browser asks before the page is left, that a
dropped file is a board to add, and that settings opened with the keyboard take the focus.

**Tests**
- New: `test/unit/lanes-parts.test.ts` (122), `arrangement-edit.test.ts` (67), `arrangement-demo.test.ts`
  (21), `read-board.test.ts` (14); `test/e2e/ensemble.spec.ts` (41, five of them also in Firefox and
  WebKit); one test in `test/e2e/build.spec.ts`. Of these, 9, 12, 2 and 22 came with the reading: each fault it
  showed has a test of the suite's own, which drives the page as the reading did (a box left by Tab or by a press,
  files under the names Save gives, the phone's menu pressed, a board made in Create and saved there). One more came
  with the count that never goes down.
- Deliberate faults after the mends, one at a time (`test/README.md`, "The Ensemble page"): 36 in the pure code, 35
  failing a test at once and one showing a weak check, which was strengthened; 42 in the page and its styles, 37
  failing at once and five showing a missing check, each added (given two sets of files in the same moment, a ninth
  part got in: the page now reads one set at a time, and a test holds it to that). All 78 are caught.
- `test/unit/lanes-draw.test.ts`: its recording canvas moved to `test/unit/recording-context.ts`, to be shared. No
  expectation of any existing test changed.
- Faults put in one at a time: the pure code, 134: 118 failed a test at once, fourteen showed a missing check (each
  added, then caught), two showed a line that did nothing (removed). The page and its styles, 97: 71 at once,
  twenty-four showed a missing check (each added, then caught), one a line that did nothing (removed), one changes
  nothing. `test/README.md` ("The Ensemble page") lists them.

## Unreleased — One piece, several parts: the arrangement itself, with nothing on any page yet

**Where this comes from:** the owner, 27 December, on a sketch of the lanes with a different part in each. The lanes
have two uses, to be kept apart: one phrase in three representations, which stays as it is; and one piece of several
independent parts, each lane a different part. The order asked for: "First establish an independently testable
three-part arrangement using existing functionality", then its page, its playing and mixing, its saving and its
videos. This is the first.

**Nothing in the app looks or behaves differently.** No page uses what is added, nothing is saved, and the three
lanes of one tune are untouched: `src/teach/lanes.ts` gains one `export` and no other change.

**What is added**
- **An arrangement** (`src/music/arrangement.ts`): parts on one timeline, at one tempo, in one time where the piece
  has bars. A part has a name that lasts, its own music, where it was brought from, where it comes in, how it is heard
  and how it is shown. It is not a lane and not a section: Rhythm, Notation and Pitch are where a part may have been
  made, never what it has to be.
- **A part's music is a copy of a board's, whole,** with what its numbers mean said beside it: whether its bars are
  its own, and for a tune whether its tonic is the key it is written in, the pitch do sounds on, or nothing. A rhythm
  is given no tonic. No note is moved: tunes in different keys are said to be, and each sounds where it did.
- **A part shorter than the piece never repeats by itself.** It plays once, repeats as an ostinato, or stays silent,
  as chosen; brought in, it plays once. Parts come in and finish on different beats.
- **A part written in bars keeps them.** The piece is in its time and the part comes in on a bar line, so its ties
  are its own.
- **From the app's own boards** (`src/teach/arrangement.ts`): a board made in Rhythm's, Notation's or Pitch's Create
  is brought in as a part without being touched; a part's lane is its cards on its own beats, or its tune on the
  stave; each part sounds exactly as its own board does; the mix is the parts added, brought down together only where
  they would otherwise clip. One part alone, or all but one, can be asked for.
- A piece of three parts shown as cards, the stave and cards is drawn by the lanes' drawing as it stands.

**What an independent reading found, mended before anything was built on it (28 December).** A reader given the
commit and nothing else wrote fourteen tests of what it doubted and forty faults of its own. All fourteen failed as
it said, and thirty-four of its forty faults passed the tests of the day before. What changed:
- **A piece in bars is whole bars long.** It goes on to the end of the bar its longest part ends in, and says so; its
  beat, its ostinatos and the parts that rest go on to the bar line. A part written in bars is whole bars long too.
- **Waiting is not resting** (the owner, 28 December). Before a part comes in its lane holds nothing; a rest is there
  only where one is written in its music, or where the part is set to rest to the end. Where a part lies in the piece
  is the arrangement's own (`placementOf`), and no part of the music brought in.
- **One level for the piece.** A mix is brought down by one number, worked out from the whole piece with its beat:
  the same whatever is muted, marked solo, turned down or heard alone. Muting a part no longer makes the others
  louder, and each group's resource is at the level of the others.
- **Mixing the longest piece takes about a second and a half, where it took two and a half minutes** (fifteen parts,
  five minutes, twelve thousand sounds). Each sound is worked out once (`addHits`, `src/audio/synth.ts`; `mixHits`,
  which every board's track is made with, is untouched), and what every mix of a piece shares is worked out once
  (`mixerOf`).
- **A name that is no part of the piece is refused** where one part, or all but one, is asked for. It was silence, or
  the whole piece, with no word.
- **What a file may hold is checked harder:** the lengths of names, a date that is a date, minus nought, a file's
  name, and written pitches filed anywhere but under middle C.
- **A count-in that is not whole bars is said, not changed:** what will be counted, and that the piece starts on the
  next 1.
- **The three lanes refuse what they would draw wrongly:** held cards at the top, or tied cards at the bottom.

**Three readings of the owner's words are mine and wait to be confirmed.** They are listed in `docs/cohesion.md`
("One piece, several parts"): what "playing once" and "remaining silent" each show in a lane; no accent on the beat
of a piece with no time; a muted part marked solo. A fourth, rests while a part waits to come in, was wrong and is
mended above.

**Tests**
- `test/unit/arrangement.test.ts` (47) and `test/unit/arrangement-parts.test.ts` (67), new. No other test changed.
- Faults put in one at a time. Before the reading, 56: 49 caught at once, and seven that showed a missing check, each
  added and then caught. The reader's forty: the thirty-six that still fit the mended code are all caught, and three
  of the other four were made again for it and are caught. Thirty-four new ones: thirty-two caught at once; two showed
  a missing test, and one of those a real flaw (the whole piece's own mix held by a rounding of one bit), mended.

## Unreleased — Teaching settings: Enter held down is one press; what a third reading found before this was merged

**Where this comes from:** a third reader, set to read the last commit alone before this work was merged. It judged
nothing serious enough to hold the work back. Each thing below was seen in the real page before it was acted on. Four
were faults of that last commit.

- **Enter held down opened and shut the settings for as long as it was held.** A key held repeats. The commit before
  made the focus come back to the settings' button as they shut. So Enter held on Done shut them and, repeating on
  the button, opened them, and shut them: nine key-downs opened them four times. Enter held is one press now, on the
  button and inside the settings. (Inside them this also stops "Check the tap timing" opening again as it is shut by
  a held Enter, which was so before this work.)
- **The way back's picture could be dragged by itself, as a picture carrying its file.** The commit before took away
  the lines that stopped that, as doing nothing, because no test read them. They did something. A Create page's
  board takes a file dropped on it, so the way back's picture dropped on the board was refused as a picture of the
  wrong size, with a warning. The lines are back, on Resources and on a Create page, and a test drags the way back
  by its picture.
- **On a phone a drawer's name brought to the dialog's top had the top side of its ring cut**: it stood at the edge,
  as when Tab comes round from Done at 667 x 375. What the keyboard reaches is kept 8 px clear of the top there.
- **Forced colours and more contrast together**, which is what the themes that force colours mostly are: a row had a
  border from the one rule and an edge drawn over it from the other, and was 4 px taller (52 px for two lines; the
  dialog 576 px for 568 at 1280 x 600). A row has the one edge.

**Found, on the site as it stands, and not mended: KD116.** In a window both small and narrow the tap-timing check's
words that say what to do are squeezed into a box shorter than they are, and their last line lies under the pad: by
32 px at 320 x 480, 47 px at 320 x 400 and 18 px at 480 x 320. The entry below says this is mended "in a window too
short". It is mended where the window is 560 px wide or more, where the pad stands beside the words. Under that
width there is no room beside them, and what should give way there is a choice: a scroll that cuts Start and Done,
a foot that stays in view, or the note left out. It is recorded with a test that is expected to fail.

**Tests that could pass with the behaviour broken.** The reader showed each by breaking the behaviour. Mended:

- The page drawn a second time when it hears that the settings have shut, which is the fault the last commit's flag
  is there to stop: nothing read it. The button the focus is on is now held to be the same one a moment later.
- The room for a ring on a phone. 76 px and 70 px passed where the rule has 80 px. The ring's 7 px are measured at
  the foot and at the top, with the keyboard taken both ways round, and with each drawer's name brought to the top
  and to the foot by the browser.
- Where the tap-timing check changes from one layout to the other: the rule's two sizes could move. A window a pixel
  either side of each is tried.
- "Done has not moved" at 1280 x 560 compared where Done is with where Done is. It is compared with where Done was
  before the keyboard went round.
- Nothing read `draggable`, or a drag.

**Tests whose expectations changed**

- `test/e2e/resources.spec.ts`, the settings and the keyboard: Enter held, from three places; the page not drawn a
  second time; the ring's room, at a third size (667 x 375), both ways round.
- `test/e2e/resources.spec.ts`, the settings' look: Done before and after the keyboard's round, at each size.
- `test/e2e/resources.spec.ts`, the other looks: forced colours with more contrast.
- `test/e2e/resources.spec.ts`, the tap-timing check: three windows at the rule's edges.
- `test/e2e/place.spec.ts`, each Create page named as itself, and each area's Resources page: the way back dragged
  by its picture is dragged as a link, with no file.

**New test.** `test/e2e/resources.spec.ts`: KD116's, expected to fail.

## Unreleased — Teaching settings: where the focus is as they open and shut, and what a second reading of the later commits found

**Where this comes from:** a second reader, of the four commits after the first reading, with the page opened at many
sizes. Each thing below was seen in the real page before it was mended. Six were faults of this work. Four were on
the site before it.

Faults of this work:

- **The dialog opened with the focus on something that is no setting.** On a wide screen it was the first group's
  name, which a mend here had made no stop for the keyboard and hidden from a screen reader, and which the browser
  still chose. Where the columns scroll it was the scrolling box, still scrolled to where it was last left. The
  dialog opens at its top now, with the focus on its first setting. On a phone the first drawer's name is a button,
  and the browser's choice of it stands.
- **In a short wide window (a phone on its side) the dialog itself scrolled, as well as its columns**, and the row
  Done is in could be scrolled out of view: by 25 px at 800 x 360, by 51 px at 720 x 360. The groups' names for a
  screen reader, which are not seen, were placed by the dialog and not by the columns. The columns hold them now.
- **A setting reached by Tab was brought into view only as far as its switch.** Where the columns scroll, the top
  8 px of its row and of its ring were cut by the columns' edge. On a small phone a row of several lines kept its
  last lines under the foot Done is in: 32 px of "Reduce animation: nothing grows or slides..." at 320 x 480. A
  setting reached by the keyboard is brought into view whole now, its row with its words. A press is left alone, on
  purpose: a switch takes the focus as the button goes down, and a row moved then is gone from under the pointer
  before the button comes up. Tried, that lost 7 of 9 presses made on a switch whose row was partly under the foot.
- **With a tap delay measured, the dialog outgrew a window 600 px tall** where that window was 1000 to 1027 px wide:
  "Tap delay: 120 ms, allowed for" is longer than "Tap delay: not checked", and the button dropped under it. The
  words take two lines beside the button first. The dialog is 568 px tall with a delay measured or without.
- **The tap-timing check's Start and Done were made the size of the settings' Done**, by a rule meant for that one
  button: 113 px wide for 85, and one over the other at 320 px, where they had stood side by side. They are as they
  were. (The check does have the settings' edge and the size of their title, and is 5 px taller than it was for the
  two. That was not said in this record before.)
- **Forced colours: in a row of two lines the ground behind the words lay over half the row's edge**, top and
  bottom. The edge is drawn over the row there now, and the row is the size it was.

Faults that were on the site before this work:

- **Shut, the settings left the focus on the page's title**, not on the button that opened them. The page is drawn
  again when they shut, with a new button, and the focus goes to it. Both are done in the turn that shuts the
  dialog, by Done or by Escape. When they waited to hear that it had shut, which is a moment later, a key pressed in
  between was undone.
- **On a phone a drawer's name, reached by the keyboard, had the browser's own ring**: 1 px and grey, where every
  other stop has the page's 4 px ring, yellow with more contrast. It has the page's.
- **A window narrowed while the tap-timing check was open** (a tablet turned) left the first drawer open with the
  check's button shut away in another, and the focus came back to nothing when the check was shut. The drawer left
  open is the button's.
- **In a window too short for the tap-timing check's parts one over another** (a phone on its side: 844 x 390,
  640 x 360) the words that say what to do were squeezed into a box shorter than they are, and their last line lay
  under the pad: by 10 px at 844 x 390, by 18 at 640 x 360. There the pad stands beside the words now, three tenths
  of the window's height wide.

Smaller things:

- Widened with the focus on a drawer's name, the focus goes to the chosen one of a few choices. It went to Slow with
  Steady chosen.
- On a phone what the keyboard reaches is 10 px clear of the foot, which is room for its ring. It was 6, and the
  ring's foot was a pixel under.
- The tap-timing check is not given the room that keeps the settings' rows clear of their foot. It has no foot, and
  opened with what has the focus 76 px higher than it need be.
- Gone, as doing nothing: a `flex: none` on the way back's picture, the size and `draggable` given to that picture
  in the page, two names on the columns that no rule used, a centring the tap-timing check's rows did not need, and
  a call to stop what the browser does next as the settings shut, when it does nothing next.

Seen and left as it is:

- **Enter on a switch or a card shuts the dialog**, as Enter does in any form with one button. Space turns a switch.
- Where the dialog itself scrolls on a small phone (320 x 640 with Tempo open), the dialog is a stop for Tab between
  Done and the first drawer's name. That is the browser's own, for scrolling by the keyboard.

**Tests whose expectations changed**

- `test/e2e/resources.spec.ts`, the settings' look. The keyboard is now walked through every stop, forwards and
  back, at 900 x 600 and 1280 x 560, where two settings had been given the focus by the test: each stop in view
  whole, with room for its ring, nothing over it. Four short wide windows are added, in which the columns scroll and
  the dialog cannot. The two buttons the keyboard reaches are named.
- `test/e2e/resources.spec.ts`, the settings on a phone: widened from Tempo's name the focus is on Steady, the
  chosen speed (it was expected on Slow, the first); the foot's ground and Done's place in it are read.
- `test/e2e/resources.spec.ts`, the other looks: a drawer's name ringed in yellow with more contrast; a row's edge
  read from a picture in forced colours.
- `test/e2e/place.spec.ts`, the bar at every width: the way back's name inside its link and the link 44 px tall,
  where a check that it was "on one line" could not fail; and the way back pointed at.

**New tests.** `test/e2e/resources.spec.ts`, three: the settings and the keyboard; the settings with a tap delay
measured; the tap-timing check.

## Unreleased — A level's cards are as large as their page has room for

**Where this comes from:** the owner, 23 December 2026, of a card too small to read in an activity's picture: "ugly".
The next screen, an activity's levels, had the same fault. This is that screen.

A level's cards took their size from the window's height alone: 40 px in a window 720 px tall, 36 px in a laptop's
and 30 px on a phone, on pages half empty.

- **On a computer or a tablet** (a window 600 px tall or more) they are as large as there is room for, up to 64 px,
  and one size on a page: what the row of the level with the most cards holds on one line. That is 50 to 64 px where
  they were 36 to 50.
- **On a phone** they are up to 38 px where the screen is tall enough: 35 px on a screen 800 px tall, 38 px from
  874 px. The levels stand 8 px apart there (they were 10 to 16 px apart), which is where the room comes from.
- **Nothing is worse for it.** The fifteen levels pages were measured at thirty window sizes before and after. No
  page is taller than its window that was not, and none that already was is taller by more. No row of cards takes
  two lines that took one. No card is smaller. In a window under 600 px tall, on a phone on its side and on a phone
  690 px tall or less, the cards are the size they were.

The gain on a phone is small, and on the shortest phones there is none: there the page is already taller than the
screen.

**New test.** `test/e2e/resources.spec.ts`: every levels page at eleven window sizes. The cards are one size on a
page and square, each inside its level; the size is what the rule gives for that window; a level whose cards were
one line is one line; and every page that was all in view is.

## Unreleased — Teaching settings fit the windows they fitted before, with Done beside their name

**Where this comes from:** a second reading of this work before it was offered for merging, with the page opened at
many sizes. It found that the restyled dialog had outgrown the windows it is used in, and seven smaller things. Each
was seen in the real page before it was mended.

- **The dialog needed a window 695 px tall, where it had needed 602.** In a laptop's window (1366 x 650) it scrolled
  45 px and "Check the tap timing" lay half under Done, which was a foot that stayed in view over the settings. In a
  window 625 px tall the button was wholly under Done, and stayed there when Tab reached it.
  - Done now stands in the first row, beside the dialog's name. To the keyboard it is still the last stop.
  - The dialog is 568 px tall on a computer, 10 less than before it was restyled, and fits a window 600 px tall.
  - Where a window is shorter still (900 x 600), it is the two columns that scroll, under that row. Nothing is ever
    behind Done, and a setting the keyboard reaches is brought into view.
  - The height came from Done's own row (76 px) and from a little less air: a group's name 36 px for 40, a row of two
    lines 44 px for 48, 4 px between rows for 5, and the tap delay and its check on the group's own ground with no
    panel of their own (44 px for 56).
  - On a phone Done is the foot it was.
- **On the narrowest phone a setting the keyboard reached could stop under Done's foot** (320 x 640 with Tempo open:
  "Check the tap timing", 45 px under it). It is brought clear of the foot. The same holds in a browser zoomed in
  until the page is that narrow.
- **In a window just wider than a phone (701 to 704 px) "Teaching settings" took two lines in Notation's bar**, which
  was 54 px tall for 44, since the button was given its picture. The picture is left off up to 720 px.
- **A window made narrow with the dialog open lost the focus.** The first drawer was left open whatever had the
  focus: a key that had it was shut away, the focus was on nothing, and the next Tab went to Done. (This was on the
  site before this work.) The drawer left open is now the one the focus is in. A window made wide with the focus on
  a drawer's name, which is no stop there, moves the focus on to the first setting under that name.
- **With more contrast asked for, a row, a card and the tap check turned the ordinary look's purple when pointed
  at.** They stay as they are. On a phone the foot Done is in stays the dialog's own black.
- **In the forced-colours look "Do stays" read as "Do stavs".** That look paints a ground behind each line of words,
  and the ground of the words under the name lay over the tail of the y. The two stand 6 px apart there.
- **An off switch's edge stood out from its row by 2.3 to 1.** It is the colour of its knob now, 5 to 1.
- **The three speeds were still named "Speed" to a screen reader**, in the group renamed Tempo. They are named by
  their group's name.
- **A browser that does not know `:has()` would have shown the open drawer at half the width.** Its rule shared a
  list of selectors with one that names `:has()`, and such a browser drops the whole list. They are two rules.
- One declaration of the activities' pictures did nothing (a deliberate break of it was caught by no check). It is
  removed.

**Tests whose expectations changed**

- `test/e2e/resources.spec.ts`, the settings' look: all of it in view with nothing to scroll at six window sizes
  (602 and 600 px tall among them), Done level with the dialog's name at the row's end, 44 px tall; the dialog 568 px
  tall on a computer; at 900 x 600 the columns scroll and the dialog does not, the tap check and the last key
  reached by the keyboard are wholly in view with nothing over them, and Done has not moved; the tap delay's row; an
  off switch's edge 3 to 1 or more; the speeds named Tempo.
- `test/e2e/resources.spec.ts`, the settings on a phone: the drawer the focus is in stays open across a widening and
  a narrowing, with the focus still on its key; the focus leaves a drawer's name when the screen becomes wide; at
  320 x 640 Done is in view before anything is scrolled and the tap check reached by Tab is clear of the foot; and
  no rule of the page's styles mixes `:has()` with plain selectors in one list.
- `test/e2e/resources.spec.ts`, the settings in the other looks: the contrast figures are worked out from the colours
  the page shows (two were worked out from the code's own constants); what is pointed at keeps its ground; the
  phone's foot; the room under a way's name in forced colours.
- `test/e2e/resources.spec.ts`, the key do stays on: the way and the key are read from the device's own record, and
  are there after the page is loaded again (the checks read only what the page held).
- `test/e2e/place.spec.ts`, the bar at every width: 720 and 721 px are added; the settings' picture is shown from
  721 px; and above 700 px the way back and the settings are each one line, 44 px (the check compared the bar's
  row with the settings' own height, so a button on two lines passed).
- `test/unit/settings-pictures.test.ts`: the deep teal and the properties handed to the dialog are checked against
  what they are, written out (three checks repeated the code's own expression).

## Unreleased — The way back carries its section's own picture

**Where this comes from:** the owner, 23 December 2026, on pictures of a Resources page with a ring round the words
"Back to Rhythm" in each: that they should be Rhythm's own logo.

Each section has a picture of its own, on its card on the start menu: a drum for Rhythm, notes on a stave for
Notation, three notes rising for Pitch. The way back to a section did not carry it. On a Resources page it was the
words "Back to Rhythm"; on a Create page it was a drawing of a way out, the same for every section.

- **On a Resources page** the way back is the section's picture and its name, a button beside Create's. A screen
  reader is still told "Back to Rhythm".
- **On a Create page** the way back has the section's picture where the drawing of a way out was. See Song's own way
  back, to the menu, keeps that drawing.
- **On a phone** the picture is 30 px (34 elsewhere). The way back is shorter than its words were, so on the
  narrowest phone (320 px) Rhythm's and Pitch's first row is one line where the words had taken two. Notation's name
  is longer, and there the settings' button takes two lines, the bar no taller than it was.
- **One picture, held once**: `src/hub/section-pictures.ts` names the three files the start menu's cards show, and a
  test holds the two the same.

A step back inside a section's activities (from its levels, or out of a round) is a word alone, as it was.

**Tests whose expectations changed**

- `test/e2e/place.spec.ts`, each Create page's ways out: the way back's picture is the section's, loaded and not read
  out (See Song's is the way out).
- `test/e2e/place.spec.ts`, each section's round trip: the two ways out read as the section's name and "Create"; the
  way back's picture is 34 px before its name; a Create page's way back has the same file; and the start menu's card
  for the section has it, and no other card.
- `test/e2e/place.spec.ts`, the bar at every width: the way back's picture, 34 px or 30 on a phone, inside it and
  before its name, on one line, a target 44 px tall; and the first row at 320 px.

**New tests.** `test/unit/section-pictures.test.ts`, two.

## Unreleased — Teaching settings: the drawer opened last is the one open; on a wide screen a group's name is no stop for the keyboard

Two faults of the settings' groups. Both were on the site before this work. The first was found by this work's own
check failing, twice, on a slower machine than the one it was written on.

- **On a phone, two drawers opened one straight after the other left the first open and shut the second.** The others
  were shut when the page heard of an opening, which is a moment after it, so the first drawer's news shut the one
  opened after it. A person is seldom that quick. A slow machine running the checks was, twice. First a press on
  Tempo, then Enter on What is heard, and Tempo stayed open with What is heard shut. That was mended by shutting the
  others at the press itself, which was half a mend: the page still waited to hear of an opening that was no press
  (a browser's find-in-page opens a drawer on what it finds), and the same machine then showed a press followed by
  such an opening leaving the first drawer open. Now the page waits to hear of nothing. The drawer left open is the
  one opened last, however it was opened: the openings are read as the changes they are, in the order they were
  made, before anything else is run.
- **On a wide screen the keyboard stopped on each group's name, and Enter there shut the group**, with no way for a
  pointer to open it again. All four groups are always open on a wide screen. There a group's name is now no stop for
  Tab, a press on it does nothing, and it is not read out as a button: the group is named by its legend, as it was.
  On a phone it is what opens the drawer, as before.

**Tests whose expectations changed**

- `test/e2e/resources.spec.ts`, the settings on a phone: two drawers opened one straight after the other, in eleven
  pairs: each opened by a press or with no press, in every pairing, seven done as two presses are (each finished
  before the next, with nothing let in between) and four in one go, with no timing in any; the open drawer pressed,
  which shuts it; a drawer opened without a press, read at once and again a moment later; a change to a drawer that
  is no opening; and a group's name a stop for the keyboard on a phone, none on a wide screen, a stop again when the
  window is narrowed. The code as it was pushed before, and the code that is live, each fail this test at a named
  pair, every time: it was run 40 times over on a machine given twice the work it has cores for, and passed 40.
- `test/e2e/resources.spec.ts`, the settings' look: Tab goes round the whole dialog and never stops on a group's name;
  a press on one shuts nothing; each group still has its name for a screen reader.

## Unreleased — An activity's picture: one square for its card and each place, at every size; on a phone a card that can be read

**Where this comes from:** the owner, 23 December 2026, on a picture of Notation's Resources page as a phone shows it,
with a ring drawn round the stave card in "Read the note": "ugly".

Each activity on a section's Resources page has a small picture: its first card, a dashed place for each card there is
to find, and for a tapping activity the pad to tap. Measured at six window sizes in each section, three things were
wrong with them, and only the third was the phone's alone.

- **A place was taller than its card in any window tall for its width.** Its question mark took its size from the
  window's height, as a round's does, and the place grew to hold it: 37 x 71 beside a 37 px card on a phone, 71 x 89
  beside a 71 px card on a tablet held upright. The mark is sized by its picture now, and a place is the card's own
  square at every size.
- **Beside two places the card kept its size and the places gave way to oblongs** (47 x 64 beside a 79 px card at
  1280 x 720). The three are one square now, nearer the tile's sides, so the card is close to the size it has in the
  other pictures (70 px to their 79).
- **On a phone the card was 37 px**, too small for its picture to be read, and the tiles were 63 or 91 px tall
  according to what was in them. Every tile is 112 x 80 there now, and the card is 60 px. What goes with the card
  stands in a narrow column beside it, each thing a 28 px square: a place, two places one over the other, or the pad
  to tap. The rows are 10 px apart where they were 12, and Rhythm's five are in view without scrolling at 320 x 640,
  as they were.

**In the other looks**, the same pictures:

- More contrast: a tile pointed at stays black (it turned the ordinary look's purple), and in "Keep the beat" a beat
  still to sound is a white ring (it was the page's dark blue on black).
- Forced colours: the four beats of "Keep the beat" are rings, the first filled. They were grounds alone, which that
  look takes away: the picture was one ring in an empty tile.

Styles alone: nothing in the page's script changes.

**New tests.** `test/e2e/resources.spec.ts`, three: the pictures wider than a phone (four sizes, each section), on a
phone (four sizes, each section), and in the other looks.

## Unreleased — One picture for one place: the way across to Create carries Create's own

**Where this comes from:** the owner, 23 December 2026, with two pictures of the live site (a section's page with its
two doors, and that section's Resources page): "the icons need to be the same when you are on the resources to then
link to the creative section, it makes it harder to navigate and understand".

A section's page has two doors, each with a picture: Resources (headphones and a tick) and Create (cards in their rows,
the next slot empty, and a plus). From a Create page the way across to Resources had Resources' picture. From a
Resources page the way across to Create had the word alone, so nothing tied it to the door beside the one just pressed.

- **The way across to Create carries Create's picture**, on Rhythm's, Pitch's and Notation's Resources pages: the same
  drawing as the door, before the word, in the words' colour. It is decoration, and the link's name is as it was
  ("Rhythm: Create").
- **The Teaching settings button carries the picture that is on its dialog** (three sliders), where the bar is one row.
- **On a phone** Create's picture stands over its word, so the button is as wide as its word alone was. Measured at
  320, 360, 390 and 412 px wide, in each section: every part of the bar is the size it was. The settings' picture is
  left off there: with it the bar's first row is wider than a phone and both its ends wrap.
- **One drawing, held once.** `src/hub/doors.ts` is new: the two doors' drawings as strings, with no page in it. The
  start menu's page writes them out on its doors, since it is read before any script runs, and a test holds the two
  the same.

**Not changed, and the next place the two pages differ:** the way back. On a Resources page it is words ("Back to
Rhythm"); on a Create page it is a picture of a way out over the section's name. For the owner to say.

**Tests whose expectations changed**

- `test/e2e/place.spec.ts`, "Create is beside the way back, goes to the section's Create, and that page's Resources
  comes back" (one for each section): the link has one picture, the door's, 28 px, before its word; the Create page's
  way across has Resources' pictogram; and the start menu's two doors have the drawings the ways across carry.
- `test/e2e/place.spec.ts`, "in the bar at every width": where the picture is at each of the ten sizes, and whether the
  settings' picture is shown.
- `test/e2e/resources.spec.ts`, the settings' look: the button's picture is the dialog's.

**New tests.** `test/unit/doors.test.ts`, three.

## Unreleased — Teaching settings: where do is, as a plain choice; and the dialog in the app's own look

**Where this comes from:** the owner, 23 December 2026, four times over one afternoon.

1. Of the ready-made activities' Teaching settings: "enable [the] feature where … the do is moveable or fixed". The
   setting was there, as a switch ("Pitch: a new key each round") with the key in a list greyed under it until the
   switch was turned off, and it read as a feature that was not on.
2. Of the dialog as it stood, three boxes of ticks: "bland".
3. Of its first new look, in which each group had its own colour for what was on and a chosen card was filled bright
   with dark writing: "apply this colour in more places, its nice, i dont like the negative version tho". Read as: the
   teal, wherever a thing is on or chosen; and no card turned dark-on-bright when it is chosen.
4. On a picture of the next, the group named Time struck through and "tempo" written over it.

Nothing is added to what is kept on the device, and every setting has the name and the default it had. Do moves until
the teacher says otherwise.

**Where do is**

- **One choice of two, in a group of its own.** "Do moves" (a new key each round; the steps between notes stay) or "Do
  stays" (every round in one key). Two cards with a drawing each: a pair of radio buttons named "Pitch: where do is".
- **The key do stays on is eight buttons, never out of use.** B flat, B, C, D flat, D, E flat, E and F, under "Do stays
  on". A key pressed while do moves is the choice for do to stay there. Before, the list was greyed until the switch
  was off.
- **A key is shown as chosen only while do stays on it.** While do moves no key is, so nothing on the screen says do is
  on a pitch when it is not. The key is kept all the same: "Do stays" chosen again, it is the key it was (C until
  another is pressed, as before).
- **The drawing of "Do stays" has do over the step of its key**: the third of eight for C, the eighth for F. In both
  drawings do is the do bell's red, and so is the group's own edge.
- **The words are "moves" and "stays", not "movable" and "fixed".** "Fixed do" is the name of a way of teaching in
  which do is always C. Here do is scale point 1 in whichever key the teacher picks, so the setting does not use that
  name. The owner's to change. (Changed on 29 December, on the owner's word: **Movable** and **Fixed**, with the keys under
  "Fixed in the key of".)

**The look**

- **Four groups, each a card with its own colour on its top edge and behind its drawing**: What is seen (mi's yellow, an
  eye), Tempo (re's orange, a metronome), What is heard (sol's teal, a speaker) and Pitch: where do is (do's red, steps
  with do on one). The colours are the bells', taken from the one place the app keeps them. The drawings are
  decoration and are not read out.
- **Tempo is the group that was Time**: the speed, the count-in, the score for a quicker answer and the tapping.
  **Reduce animation is with What is seen now.** It was under Time, and it is not tempo: that move is this change's own
  call, for the owner to undo.
- **What is on or chosen is one colour wherever it is: sol's teal.** Every switch that is on, in every group, and every
  chosen card.
- **A chosen card keeps its words and its drawing as pale as any other card's.** It is the teal made deep enough for
  them to stand on it (5 to 1), with a bright teal edge twice as thick and a tick on its corner, so it is told by more
  than its colour.
- **On or off is a switch**, told by where its knob is as well as by its colour. To a screen reader and the keyboard it
  is the tick box it was, with the name it had.
- **One of a few is a row of cards**: the three speeds (one, two and three chevrons), the two ways for do, the eight
  keys. The speeds are the radio buttons they were; the key was a list.
- **Two columns where there is room**, read in this order by a screen reader and the Tab key: What is seen and Tempo,
  then What is heard and where do is. At 1280 x 720 and at 768 x 1024 all of it is in view with nothing to scroll.
- **On a phone the groups are drawers, one open at a time, as they were; shut, they are tiles two to a row.** The open
  one takes the whole width, and so does the other of its pair, so no tile stands beside a gap. Each drawer open is
  all in view at 390 x 800, as each was before: 548, 682, 508 and 656 px of the 770 there are (460, 702 and 632
  before, of three). On a shorter phone the tallest scroll inside the dialog with Done kept in view, as Time did
  before: at 390 x 664, Tempo and where do is.
- **Reached by the keyboard**, a switch is ringed itself (its words are not boxed as well) and a card is ringed whole.
- **In the other looks.** More contrast: black and white, with the colours the ordinary look has. Each of them stands
  out from black by 5.9 to 1 or more (the teal by 7.8), so a person who asks for more contrast keeps the colours that
  say what is what: a group's own on its top edge and behind its drawing, and the teal for what is on or chosen. A
  chosen card is white on black with a teal edge and a teal tick. The dialog's foot, where Done is, is black with the
  rest (it had been left the ordinary look's purple, before this change too). The owner's own pictures of the live
  site, the same day, were in this look. Forced colours: a switch is the system's own tick box again, a chosen card is
  told by a thicker edge, and the drawn tick is left out. Less motion, the computer's or the app's own Reduce
  animation: a switch's knob does not slide.

**Found in this change's own first forms, by measuring, and mended before it was sent.** (1) With where do is at the
foot of What is heard, that drawer open was 860 px on a 390 x 800 phone, 90 more than there is, where it had been 632:
hence the group of its own and the tiles. (2) "Steady" ran out of its card on a phone and on a tablet held upright,
its chevrons beside it: they are over the word wherever the column is narrow. (3) On a phone a drawer's handle was
40 px tall: it is 44 or more. (4) Nothing checked a dialog made narrow while it was open (a window narrowed, or the
page zoomed in): a deliberate break showed it, and a check was added.

**How it is built.** `src/exercises/settings-pictures.ts` is new and has no page in it: the ten small drawings as
strings, `doStaysOn(step)`, and the dialog's colours (`SETTINGS_ON`, sol's teal; `SETTINGS_ON_DEEP`, that teal mixed
into the dark the dialog writes in; `mixed`). `buildSettings` in `src/exercises/page.ts` makes the groups and hands the
dialog its colours as its own properties, so the styles name no colour of a bell; `showKey` shows which way is chosen,
the key and the drawing. The styles are in `src/exercises/exercises.css`. The record kept on the device (`changeKey`,
`key`) is as it was, so a device's kept choice is read as before.

**Tests whose expectations changed**

- `test/e2e/resources.spec.ts`, "Pitch is heard in a new key each round (do moves, the steps stay), or kept in the key
  the teacher picks": the switch and the list are the two ways and the eight keys, and no key is chosen while do
  moves.
- `test/e2e/rhythm-activities.spec.ts`, "every screen fits without scrolling" on a phone: the drawer with the tap
  check is opened by the name Tempo.

**New tests.** `test/e2e/resources.spec.ts`, four: a key chosen while do moves; the dialog's look; the other looks; the
phone. `test/unit/settings-pictures.test.ts`, ten: the drawings and the colours.
## Unreleased — A test that read a hidden heading while its page was still sliding into place

**Where this comes from:** this work's own check on GitHub, 24 December 2026. With `main` taken in, one test
failed once: "no heading in sight over the stave", on Notation's Create page, which expected a size of at most 1
and was given 1.0000076293945312.

Nothing in the app is changed, and nothing in the app was wrong. The page's name is a heading for a screen reader
that is kept out of sight: a box of one pixel, clipped to nothing. The test read that box as it is drawn. A Create
page slides 10 px into place over its first 0.3 s, and a box read in mid-slide comes out a hair over one pixel by
the arithmetic of the slide. Read 144 times as the page opened, it was 1.0000076 three times and 1 the rest. The
test had passed on every run before this one. The fault is in neither this branch nor `main` taken in: it was in
the test, wherever it ran.

**Test whose expectation changed.** `test/e2e/place.spec.ts`, each Create page named as itself: on the stave's page
the heading's own box is read (one pixel wide and tall, clipped to nothing, its overflow hidden), which the slide
does not move. Three deliberate breaks are each caught: the heading left in sight, what is out of sight not
clipped, and what is out of sight two pixels wide. The first form of the test caught only the first of these.

## Unreleased — The steady beat's box has its words beside it, in a row 44 px tall (KD115)

A defect in what is live, found on 23 December 2026 while mending KD113, and mended here.

In the Audio panel of a video made from cards, "Play the steady beat with the sounds" is a box to tick and its words.

- **Where the words fitted beside the box, the row was 26 px tall** (1280 x 720, 768 x 1024): a target under the
  44 px this app keeps to. It is 44 px tall now.
- **Where they did not fit, the words stood under the box** (1024 x 768, 390 x 800, 320 x 640). They stand beside it
  now, on two lines, in a row 52 px tall.
- All of the row is a press on the box, its corners too.
- The box itself is as it was, 13 px square. So are the tray's two boxes ("Show the word", "Pentatonic"), whose rows
  were already 44 px tall.

**New tests.** `test/e2e/notation-lanes-start.spec.ts`, five, one for each of five window sizes.

## Unreleased — The Audio panel says how the making went where it can be seen (KD113)

A defect in what is live, recorded on 23 December 2026 and mended here.

On a Create page, the Audio panel of a video made from cards ends with a line that says how the last making went:
"Making the audio again...", "The audio is ready.", or that the audio could not be made. At 1280 x 720 the panel
showed 345 px of the 494 it held, so that line was out of sight where the key or the tempo had just been changed,
until the panel was scrolled. A screen reader was told. A person looking was not.

- **The line stands beside the panel's name**, in the panel's first row.
- **Where the panel scrolls inside itself, that row stays in sight** over what scrolls under it, with a line along
  its foot. Measured at 1280 x 720, 1366 x 650, 1280 x 600 and 1024 x 768, with nothing scrolled and with the panel
  scrolled to its end.
- **A setting the keyboard reaches going back up the panel is brought clear of the row**, not left under it.
- **Where it is the page that scrolls** (a tablet held upright, a phone) the row goes with the panel. The line is
  then 79 px above the Key, where it was 338 px under it at 390 x 800.
- **A line too long to stand beside the name goes under it**, the width of the row. The longest thing the line says
  ("This board no longer matches the music it was made with, so its audio was not made again.") takes two lines
  there at 1280 x 720, and the row is then 96 px tall at most.
- The panel holds 47 px less for it (413 px at 1280 x 720, where it held 460). Each setting in it is 7 px lower than
  it was, under the row's foot, and nothing else about them has changed.

**Tests whose expectations changed**

- `test/e2e/notation-lanes-start.spec.ts`: the test that was expected to fail for KD113 is six tests that pass, four
  where the panel scrolls and two where the page does.

## Unreleased — The Audio panel: the tempo's number stands beside its name

In the Audio panel of a video made from cards, the tempo's number ("80 beats a minute") stood under its slider, on a
third line of the field. It stands beside the word Tempo now, with the slider under the two.

- **The field is 34 px shorter**: 48 px, where it was 82, at every window size.
- At 320 px a number of three figures is 6 px too wide to stand beside the word, and goes under it, with the slider
  under that.
- Nothing is changed for a screen reader or the keyboard. The page is written as it was: the word, the slider, then
  the number, which describes the slider.

It makes the room that the two changes after it use, so that every setting of the panel is still in view at
1280 x 720 with nothing scrolled.

**New tests.** `test/e2e/notation-lanes-start.spec.ts`, three, one for each of three window sizes.
## Unreleased — The start menu says what the sections make together: a band over the four choices

**Where this comes from:** the owner, 23 December 2026. The three lanes were to be "the reason and start option". The
start option is the entry below this one. The reason was drawn as a band on the start menu, in five pictures, and the
owner's answer to them was "yes, build the band".

The start menu had four equal choices and nothing to say that three of them make one thing together. A band now
stands over the four.

- **What it is.** One link as wide as the four cards: a picture of a tune in the three lanes, the heading "See a tune
  three ways at once", the sentence "Write a tune once. Its rhythm, its notation and its pitch play together in one
  video.", and a drawn button, "Make a three-lane video".
- **Where it goes.** Notation's Create, where a tune is written once and its video opens in the lanes with nothing
  pressed. A test follows the band, writes the brief's tune, makes the video and finds it drawn in the lanes, so the
  band cannot go on promising what the app has stopped doing.
- **Its picture is a frame of the app's own video**: the brief's tune in the middle of its second beat, copied byte
  for byte from the frame the tests keep of it. A test holds the two equal, so if the lanes are ever drawn
  differently the picture has to be copied again before the tests pass. It has a record in `src/art/PROVENANCE.json`;
  its licence is the owner's to state, as the cards' is.
- **The four choices are as they were**: their order, their words and their size, at every window size measured. Tab
  reaches the band first and then the four in their order.
- **The band gives up its own height before the choices lose theirs.**
  - A computer window (1000 px wide or more): the whole band, its picture 264 px wide, in a window about 693 px tall
    or taller. Below that the picture is smaller, and under 620 px the sentence goes. At 1280 px wide the page fits
    with nothing scrolled down to a height of 592 px. Before the band it was 484.
  - 701 to 999 px wide: the picture, the words and the button under them, where the window is at least 1100 px tall.
    In a shorter one the band is a row, its picture and its heading. At 768 x 1024 that row has a 220 px picture, and
    at 768 px wide the page fits down to a height of 945 px. Before the band it was 841.
  - A phone: a row, a 118 px picture and the heading in line with the cards' words. At 390 x 800 the page is exactly
    800 px tall. At 390 x 664 it scrolls, as it did before the band (it was 698 px tall).
- **For a screen reader** the band is one link, named by its heading and its button's words ("See a tune three ways
  at once Make a three-lane video") and described by its sentence. The picture is decoration, and the button is drawn
  and is not a second control.
- **In every look**: the app's one theme, more contrast, forced colours and reduced motion, and with text enlarged to
  300% at 320 px, where the heading drops beneath the picture as a card's words do.
- **A visitor sent straight to an area fetches none of the menu's pictures**, the band's included.

**Not the same as the picture that was approved, in one thing.** The drawing named the link by its heading alone. A
link named "See a tune three ways at once" does not say what pressing it does, so the button's words are in its name
too. It is the owner's to change back.

**Choices that are the owner's**

1. **The words**: the heading, the sentence and the button.
2. **Where it goes.** Notation's Create is the one place a tune written once is seen three ways with nothing pressed.
   A board of bells from Pitch's Create opens in the lanes too; the band has one way in.
3. **What is given up first in a short window**: the sentence, then the button, then some of the picture; never the
   four choices.
4. **A tablet held upright in a browser** shows about 950 px of height, which is where the page stops fitting at
   768 px wide (945). It may need a short scroll there. A real tablet has not been tried.

**Tests.** `test/e2e/hub.spec.ts` has 45 tests where it had 33. The twelve new ones and what the others gained are
listed in `test/README.md`, "The start menu". The comparison with the reference page
(`docs/design/start-menu/index.html`, which has the band too) is made at five window sizes where it was made at three.
The band was then broken on purpose in 33 ways, one at a time, and every one was caught by a failing check.

**Not checked**

- By a person: a phone or a tablet in the hand, Safari, a screen reader, and whether the picture can be read at
  118 px.
- The height a phone or a tablet really shows as its bars come and go (`dvh`): the rule is there, and Chromium on a
  computer cannot try it.
- The mock-up picture in `docs/design/start-menu/` was made before the band and does not show it. It is left as it
  is: the reference page is the specification.

## Unreleased — The three lanes are where a video starts

**Where this comes from:** the owner, 23 December 2026: the three lanes are to be "the reason and start option". They
are the one view in which a tune's rhythm cards, its stave and its bells play together. Until now a tune written on the
stave opened as its sheet and a board of bells on the conveyor. The lanes were under Style and then Presentation style,
and nothing on the video's screen said they were there. For a board of bells they were the seventh and eighth of eight
styles, in the third row, partly out of sight at 1280 x 720.

This is the start option. "The reason" (what the start menu says the three sections make together) is a picture for the
owner to say yes or no to. Nothing of it is built here.

- **A new video opens in the lanes where they can show it.** A tune from Notation's Create, always. A board of bells
  from Pitch's Create, in the four keys the stave writes (B flat, C, D and F). Nothing is pressed, nothing is put on the
  Undo list, and the video is saved as it is shown.
- **Every other board starts on the conveyor, as it did.** Hand signs, written note cards, stave cards and rhythm cards:
  the lanes are not for them. Bells in B, D flat, E flat or E: the lanes show the board on the stave, and the stave
  here does not write those keys.
- **The two lanes are the first two styles where they are offered.** In the page's own order, so for a screen reader
  and the Tab key as for the eye. Where they are greyed (bells in a key the stave does not write) or not shown (any
  other board) they are where the page has them, after the six.
- **A key that takes the lanes away says so where the key is chosen.** A new line under the Key in the Audio panel
  says what the change did to the video's style: "The video is on the conveyor now. The lanes show the board on the
  stave. Do is on E flat, a key of three flats. The stave here writes keys of up to two sharps or flats, so it cannot
  write this board: choose B flat, C, D or F for Key." Before, the video went on the conveyor with the reason only in
  the Style panel, which is shut while Audio is open. With the lanes as the start, every board of bells moved to such
  a key comes this way.
- **A key the stave writes brings them back.** "The video is in lanes now." Before, the video stayed on the conveyor
  and the lanes were the person's to find and pick again. A board first made in a key the stave does not write goes
  into the lanes the same way, the first time its key allows them.
- **The line says what the last change did, and no longer than that.** It is put away at the next change of the audio
  and when the panel is shut, because a style may be picked in the Style panel before Audio is opened again, and the
  line would then be untrue. A tempo changed while the key's change is still being made does not take it away: the
  second making would have replaced it within a moment of its being shown.
- **Why under the Key and not with "The audio is ready.":** at 1280 x 720 the foot of the Audio panel, where that line
  is, is out of sight until the panel is scrolled. That is a defect in what is live, found here and recorded as KD113;
  it is not mended here.
- **Only what the app took away is put back.** A conveyor the person chose stays, in any key and through any key. So
  does any other style. A video opened from a file is as it was saved, and is never moved into the lanes: one saved
  before this change opens as its sheet or on the conveyor, as it was.
- **A style picked is kept when the audio is changed, as before. Made afresh from the board or the stave, a video
  starts in the lanes.** A style picked was never remembered from one new video to the next: it went back to the sheet
  or the conveyor, and now goes back to the lanes. A teacher who wants the conveyor for a class picks it for each new
  video. It is listed below as a choice.
- **The note under a tune's styles names the lanes first:** "A tune written on the stave is shown in lanes, its rhythm
  cards, its stave and its bells together, or as its sheet, with each beat's box lit in turn. The other styles show one
  box at a time, and a box on its own has no clef, so its note could not be read."
- **Nothing is saved differently.** No field is added, and Lanes is a name the format already has. What is new is how
  often a file holds it: a new video saved with nothing picked says Lanes, where it said the sheet or the conveyor. A
  build from before the lanes was never tried with such a file (`test/README.md`), and is not here.

**Found by a review before this was merged, and mended (23 December 2026).** The repository's automated reviewer had
reached its usage limit, so the change was read through independently instead. Its verdict was to merge, with five
lesser faults. All five are mended.

- **A round or a canon set up on the conveyor was taken out of the video.** A video the key had put on the conveyor
  went back into the lanes when the key allowed them, whatever had been set up on the conveyor since, and the lanes
  draw no round and no canon. A conveyor with a round or a canon on it is the person's now: it stays, nothing is said
  of the lanes, and it is owed them no longer. (Left owed, it would jump into them at some later change, once the
  round was switched off.) The lanes are offered, first of its styles, one pick away.
- **Lanes grid came back as Lanes.** The video goes back into the lanes style the key took it out of.
- **A change made in the last quarter second of a video's making took the line away as it appeared.** A change waits
  a quarter of a second before its video is made. One made while the key's video was being made, whose wait ended
  just after that video was made, cleared the line that had only then been written. It keeps it now, as a change made
  earlier in the making always did.
- **The line could be untrue when the Audio panel was opened again.** Shutting the panel puts the line away; but a
  video still being made as the panel was shut wrote it afterwards, and a style picked before the panel was opened
  again made it untrue ("The video is on the conveyor now." over a video in Spotlight). As the panel opens, the line
  is kept only where it is still so.
- **A change to the audio followed at once by Back made a video over the board.** Inside the quarter second: the
  person was at the board, and a moment later was put back in front of a video in the styles a first video has, with
  the wrong note of what it was owed (the review's point). Nothing is made now once the person has gone back. The
  change is kept, and the next video made from the board has it; and what waits for the audio to be made (a save, an
  export) does not wait for a video that is not being made.

**How it is built.** `src/teach/board-lanes.ts` is new and has no page in it. `boardLanes` is the one answer to "can the
lanes show this board of bells, and if not, why": the page and the compiler now ask the same function, where the page
alone knew. `lanesStart` is the style a video starts in. `styleAgain` is the rule for a video made again, and
`lanesBook` is what a video is owed once it is made and what its making did, with every case in a unit test. The
compiler (`compileBoard`) says what it found, and the board's page keeps what it asks the book with: the lanes style
the video on show is owed, if any. A video is owed the lanes only while they cannot show its board.

**Tests whose expectations changed**

| Test | Before | Now |
|---|---|---|
| `notation-lanes.spec.ts`, "written by its keys, the brief's tune in Lanes" | a new video opens as its sheet; picking Lanes is the first edit | it opens in the lanes with nothing to undo; the sheet is one pick away, and back |
| `notation-lanes.spec.ts`, "the eight styles a tune written on the stave has" | offered, in order: Follow the sheet, Lanes, Lanes grid | Lanes, Lanes grid, Follow the sheet; the page's order with the lanes first; the first is the one the video is in |
| `notation-lanes.spec.ts`, "made in Pitch's Create and shown in Lanes" | a new board's video opens on the conveyor; picking Lanes is an edit | it opens in the lanes, drawn in them, nothing to undo; the lanes first of eight, all offered; Lanes pressed again is no pick |
| `notation-lanes.spec.ts`, "a key the stave does not write" | back in a key the stave writes the lanes are offered and the video stays on the conveyor | the Audio panel's new line says the lanes went and why; they come back and that is said; the line is put away at the next change; Spotlight chosen, or the conveyor chosen, is kept through E flat and out again |
| `notation-make.spec.ts`, "the video: on the sheet" | the video is the sheet as it opens; made afresh after Back it is the sheet | it opens in the lanes and the sheet is picked; made afresh it starts in the lanes and the sheet is picked again |
| `notation-make.spec.ts`, "a tune written on the stave is shown in lanes, where it starts, or as its sheet" | made from the stave it is the sheet, the second button active; styles found by position | it is in the lanes, the Lanes button active; styles found by name, since their order is not the same for every board; the note's new words |
| `notation-make.spec.ts`, "stays … when a stage of the scaffold is chosen on the Sync view" | one test: opened as its sheet, it stays a sheet | two: saved in the lanes it stays in them; saved as its sheet it stays a sheet |

**New tests.** `test/e2e/notation-lanes-start.spec.ts` (15: five of them for what the review found, and three
expected to fail, one for KD113 and two for KD114) and one in `notation-lanes.spec.ts` (a board first made in a key the
stave does not write); `test/unit/board-lanes.test.ts`, and additions to the three compilers' unit tests. They are
listed in `test/README.md`, "The three lanes are where a video starts".

**Recorded on the way: KD113, open.** At 1280 x 720 the Audio panel of a video made from cards does not show the line
that says how the making went: the panel shows about 345 px of itself and holds about 495, and the line is the last
thing in it. A screen reader is told; a person looking is not, until the panel is scrolled. It has a row in the
register and a test expected to fail. The fix is the panel's own layout, and is not part of this change.

**Recorded on the way: KD114, open.** What is done while the audio is being made again is undone when its video opens,
about a second after a change in the Audio panel. Back to the board is answered by the video opening again, and a card
placed on the board in between is gone; a style picked in between is put back to the one before. The video made again
is built from the board and the style as they were when its making began, and takes the project's place when it is
made. It is in what is live, and has been since the Audio panel first made a video again; the review's last point led
to it. The half of it that this change could mend is mended above (a change that has not yet begun to be made). The
rest is where the video lands, in the page's loader, or the Result view held still while a video is made again: its
own piece of work. It has a row in the register and two tests expected to fail.

**Choices that are the owner's**

1. **Lanes, not Lanes grid.** The rows across, one page of eight beats. The grid (lines of four) is the second button.
2. **A style picked is not remembered for the next new video.** The key is remembered on the device; the style could be
   in the same way, so that a teacher who picks the conveyor keeps it. Not built: it was not asked for, and it would
   mean a new video does not always start in the lanes.
3. **Bells in B, D flat, E flat or E start on the conveyor.** The other answer is for the stave to write keys of three
   to five sharps or flats, which it does not: the lanes are for the boards the stave can show.
4. **Videos saved before this are left as they were saved.**
5. **The words** of the two sentences in the Audio panel's new line and of the note under a tune's styles.
6. **Whether three lanes at once is the right first view for the pupils the app is for.** It is the fullest style: a
   frame can hold a stave and up to sixteen cards. The sheet and the conveyor are one pick away. Only a person watching
   pupils use it can say.

**Not done here**

- A picture of the person's own on a board of bells is not in the board's music, so it is in no lane. It is not on the
  conveyor either, and never was: it shows in Follow the sheet, and on the board and its PDF. Nothing says so when the
  video is made. Pictures can now be added several at once, so more boards will have them.
- The start menu and the section pages do not yet say what the three sections make together.
- A board of rhythm cards cannot be shown in the lanes: it has no pitches. That is a later stage of the plan (a tune
  taken into another section).
- Nothing was checked by a person: a screen reader on the Audio panel's new line, a phone or tablet in the hand,
  Safari.

## Unreleased — Pictures of your own: several at once, and on a board of cards a picture takes no card's place (KD112)

**Where this comes from:** the owner, 23 December 2026: "when adding own image, allow bulk upload".

Two tools add a picture of the person's own, and each took one file at a time. See Song's is Upload Image, in the panel
over its page ("Add your own image as a tile"). A Create page's is the Picture tool beside its board of cards, which
pressed See Song's. Both choosers now take as many pictures as are chosen.

- **On a board of cards, Picture is the board's own tool now, and it only adds (KD112).** Building on See Song's tool
  showed what it did there. It changes the picture of a tile that is selected, and the card last placed on a board is
  always selected. So:
  - a picture "added" took that card's place without a word (the notice over the board said "Add");
  - a second picture took the first one's place, so several could not be added one at a time either;
  - on an empty board the picture stood off the page's slots, 220 px against a card's 153.

  Now every picture is a new tile in the next empty slot, as a card from the tray is, fitted inside it in its own
  shape. It is so for one picture and for several, whatever is selected.
- **What the board has no room for goes on new pages.** Thirty pictures on a page of 24 slots make a second page. A
  card pressed on a full board is still refused ("Every slot is full. Add a page to keep going."): one card is one
  press, and thirty pictures would have to be chosen again.
- **What is shown and said afterwards.** The page the first picture went to is on show, with the pictures put on it
  selected. One picture is said as a card is ("Picture placed in slot 3 of 24."), several are counted ("4 pictures
  placed."). Where some went to another page, or a page was added, it is said in sight as well as read out ("5
  pictures placed: 2 on page 1 and 3 on new page 2."), since the page on show does not show it. While several are
  read the notice says "Adding 4 pictures…".
- **On See Song's own page one picture with one tile selected still replaces that tile's picture.** That is what the
  tool is for there, and nothing about it changes. Several chosen at once are always added and replace nothing.
- **Several at once stand in even rows.** The next slot is found from the slot before it and not from the picture in
  it, so a tall or a wide picture does not push the ones after it out of line. A second lot lines up with the first
  for the same reason: a tile with a picture of its own is read as the slot it stands in the middle of.
- **A row of them is as long as the page allows.** It holds as many as fit across the page, between margins as wide
  as the one on the left, and never fewer than the longest row already there: a sheet four across takes four, a blank
  board of 794 px takes three. One at a time a lone tile still counts as a full row and the next goes under it;
  several at once would have stood in one column, down a page grown to hold them.
- **The page is grown once**, to hold the lowest of them, and not once for each.
- **The whole of it is one Undo**, on both pages: every picture, and on a board of cards any page added for them.
- **A file that is not a picture is left out and named.** On a board of cards in the notice ("2 pictures placed.
  notes.txt could not be read as a picture."), on See Song's page in a note under the bar. Until now such a file did
  nothing at all, and the chooser went on holding it, so choosing it again did not even try.
- **On See Song's page a reader is told of several added** ("5 pictures added as tiles."). One picture added says
  nothing, as before.
- **The words.** What a Create page's tool says of itself gains a sentence at its end: "You can choose several
  pictures at once." See Song's panel gains the same one.

**Found by a review before this was merged, and mended (23 December 2026).** The repository's automated reviewer had
reached its usage limit, so the change was read through independently instead. Three faults were confirmed, and two
more turned up in the same code while the first was being mended. All five are on See Song's page unless said.

- **A second lot could land on a picture of the first.** After a square, a wide and a broad picture in one row, the
  slots are read as broad ones (the middle height of the three), half as tall as the square, and the next row began
  38 px inside the square. A new slot is now kept clear of the pictures' own boxes as well as of the slots they are
  read as: under every box of the row above, right of every box of the row it joins, and on no tile at all whatever
  the page holds. A box that reaches past its slot is cleared by the usual space, so that row begins where a picture
  added on its own went.
- **One more picture added on its own, after several, stood off their columns.** It was read from the pictures' own
  boxes, as it is on any other page: 26 px after the last picture's box, at that box's height. On a board of pictures
  that already stand side by side it now goes where one added with others would, the next slot of the row.
- **A slot could run off the page's right edge**, one at a time as well: a row with room by count (a sheet four across
  whose last row has lost its first tiles) took the next picture beyond the page. It starts the next row instead. This
  is the one change to a picture added on its own on a page that is not all pictures.
- **A drag under way when pictures landed carried on with them**, on a Create page too. The pictures became the
  selection while the pointer was down, so the tile being moved stopped and the new ones followed the pointer, off
  their slots. The drag now stops where it is when they land.
- **Pictures chosen for a board that was replaced before they were read** were rightly dropped, but the chooser kept
  holding them, so the same files chosen again for the new board did nothing and said nothing. It is emptied.

**Not changed, and worth the owner's eye:**

- On See Song's page a picture added by itself is still left selected, so a second picture chosen straight after
  still takes its place (`c05-define.spec.ts` records it). Several at once is the way round it. Whether Upload Image
  should replace only a tile the person picked is a choice for the owner.
- A picture is kept whole, and a saved project holds each one as a PNG of its full size. Measured here on 23
  December 2026: six pictures of 4000 x 3000, 2.3 MB each as chosen, were added in 2.2 s, and the project saved with
  them was 133.7 MB (22 MB a picture). One such picture always made a file of that size; several at once make it easy
  to reach. Nothing here makes a picture smaller or saves it another way: that changes the saved format, and what a
  saved picture carries with it, and is a choice for the owner.
- The order is the order the chooser gives. Nothing here sorts by name.
- A slot is still the size of the typical tile on the page, and on a board of pictures that is the typical picture's
  own box. So after a first picture that is tall and narrow the slots are narrow, and a wide picture added later is
  small. It was so one at a time before any of this; several at once inherit it.
- Very many at once on See Song's page: the page is grown downward to hold every row, and a browser's drawing surface
  has a greatest height. By arithmetic about 390 pictures on a 794 px board would pass it; this was not tried. A
  Create page adds pages instead and has no such limit.

**Tests.** `own-pictures-many.spec.ts` is new: 22 browser tests, on each of the five Create pages of cards and on See
Song's page with a blank board and with a sheet and a song. `test/unit/own-pictures.test.ts` is new (what is said), and
`test/unit/grid-slots.test.ts` gains the slots for several at once, the length of a row, and a slot kept off the tiles.
One expectation changed: `place.spec.ts` reads the tool's words, which have the new sentence. Six of the browser tests
are for what the review found: each fault's own case, and the guard against a board replaced while pictures are read,
which had no test.

## Unreleased — The records after the landing of 23 December 2026

**Where this comes from:** on 23 December 2026 the owner had everything built to that day put onto `main`: one merge,
`41015b7`, of pull requests #114 to #127, with every commit as it was tested and no branch deleted.

Nothing in the app changes. Two records still spoke of that work as drafts that were not merged, and now say what is
so:

- **`docs/delivery-plan.md`** opens "Where things stand" with the landing: what went onto `main`, that it is live and
  is not a release, and what is still outstanding and the owner's. Each line that said "as a draft, not merged" or
  "built in draft" says "on `main` since 23 December" with its pull request's number. One older line is put right with
  them: a note's length chosen by the note itself, and rests that fill the bar, have been on `main` since 21 December.
- **`docs/cohesion.md`**: the heading of each "as built" section names its pull request and says it is on `main`, and
  the line about stage B's draft says when it was merged.

Not changed here, because they are See Song's to change: the row for KD135 and the note on the older-builds check in
`test/README.md`, which still say that work is not on `main`.

Tests: none changed. Lint passes.

## Unreleased — Where the two sections' work meets: both records kept whole, KD110 mended, and no media left unlisted

**Where this comes from:** two sets of work were made side by side from the same `main`. One is Rhythm, Pitch,
Notation and the repository's record; the other is See Song. This is where they are put together, so that the two can
be proved as one before either is on `main`.

Nothing in the app changes here beyond what the two sets of entries below already say.

- **Both records keep every entry.** In this file and in `test/README.md` each side had added at the same place. Both
  sets are here whole and in their own order: the twelve entries under this one, then See Song's from "The evaluation
  and device kit" down. The register of known defects runs KD103 to KD111, then KD130 to KD136. No other file needed a
  hand: the script and the page had been changed in different places.
- **KD110 is mended, and its test says so.** The Delete tool beside the board lost its picture and its word the first
  time anything was selected. It was found by the Create pages' layout, where the first card placed showed it, and
  recorded there with a test marked as expected to fail. See Song's side mended it (its entry is below: "The Delete
  tool beside the board stays a picture with its word"). With the two together that test passes, so its mark comes off
  and its row reads "fixed (pending release)".
- **One measurement is stricter.** The layout's tests count a tool beside the board whose word is cut off. A tool with
  no word at all was let through, because the defect took the Delete tool's word away. It now counts as a fault.
- **The media record leaves nothing out, and says so by rule.** See Song's work adds a second example
  (`examples/evaluation-song/`) with two recordings. Its folder was not in `src/art/PROVENANCE.json`, and nothing
  noticed: lint asked only that each listed folder be sound, not that every folder be listed. Now it fails any
  picture, sound or font that has no record of its own and is in no listed folder. The example has its entry: made by
  this repository's code, its copyright and permission `unverified` and its licence "owner to state", as its own
  README says ("licence to be confirmed by the owner"). Its two recordings and its board were compared with what the
  script writes: the same, byte for byte.

Tests: `make-layout.spec.ts` (1 changed: the KD110 test is an ordinary test; 1 guard tightened). `provenance.test.ts`
(27, 1 new: a file in no listed folder, one line a folder; 5 changed so that each still reports its own fault alone;
the list of the record's folders has five).

## Unreleased — The OpenSSF reading: each one kept whole, and a baseline that can be repeated

**Where this comes from:** the owner's review pack, 22 December 2026: "Establish a reproducible official criticality
score baseline with the full raw signal record, scorer version, date, commit and configuration. Preserve the reported
0.23333 reading; do not replace it with a modified score presented as official."

Nothing in the app changes. The daily workflow keeps more of each reading, and a page holds the baseline. **The
workflow's change takes effect only when it is on `main`.**

- **Each reading is kept whole,** in a new file beside the widget's on the branch `telemetry`: the score as the tool
  printed it, every signal it printed, the tool's release and checksum, the Go it was built with, the settings, the
  commit of `main`, and the run.
- **The widget's file keeps its form.** The scores alone, added to and never rewritten; the two readings taken so far
  stay as they were reported (0.23333 and 0.23346).
- **The job that runs the downloaded tool still passes on only checked values:** a number, and names and values that
  each fit a fixed pattern. The job that writes checks them again and runs nothing downloaded.
- **`docs/openssf-baseline.md`** holds the first two readings in full, copied from the runs' logs, and works each score
  out again from its own signals with the scoring the tool ships (read from the tool's source at that release). Both
  come out as printed.

Tests: `test/unit/telemetry-workflow.test.ts` (40, new): the workflow's two programs are taken out of the file and run
on what the tool really printed, and on what it must refuse. Thirty deliberate breaks each failed a test.

## Unreleased — The media record: rights apart from origin, and the folders it did not list

**Where this comes from:** the owner, 22 December 2026: "Audit the media rights separately from the MIT source-code
licence. Record authorship, copyright, permissions, licences and required attribution. Leave unresolved assets
explicitly unverified. Do not expand the published licence to cover media without verification."

No picture, sound or font changes, and nothing in the app. The record of them says more, and says what it does not know.

- **Two things are recorded for every file, apart from how it was made:** who holds the copyright, and what lets the
  file be published here. Each is `unverified` until the person who can state it has. For 111 of the 113 files both
  are; the other two are the Andika font, whose licence names its holder.
- **The code's licence is claimed for no picture.** A file's record cannot claim a permission while its licence is
  still "owner to state", and a test fails if the repository's own record claims MIT for one.
- **The folders the record did not list now have an entry each,** under `sets`: the golden frames (those of the lanes
  show the cards and the three menu pictures, so what holds for those holds for them), the fixtures, the test fonts
  and the example.
- **An audit note says what a reading of the whole record checked on 22 December, and what it did not:** every file
  counted (438); every commit this copy held read for pictures, sounds and documents (620 commits); the 40 supplied
  pictures' credentials read; the 67 pictures a script makes made again, byte for byte. Not checked: who holds the
  copyright in the supplied pictures and under what terms they were generated, and whether any resembles another
  party's artwork.

Tests: `test/unit/provenance.test.ts` (26, 14 new). Thirteen deliberate breaks of the new rules each failed a test.

## Unreleased — What the app asks of the network: a trace of the production build

**Where this comes from:** the owner's review pack, 22 December 2026: "Do not assert that every execution path is
network-free; verify that imported media and filenames are not transmitted using synthetic fixtures and a network
trace. Serving the script alone does not prove a page-view record was successfully collected."

Nothing in the app changes. A test and a page of record are added.

- **A test that records every request the production build makes,** on four walks: every page; a board of cards made
  into a video; a whole See Song job from a PDF board and two recordings to its videos, its project file and its
  package; and pictures as a board's pages, with the package opened again. 386 requests when it was written.
- **What it found:** every request is to the site itself, for the site's own files. None carries anything. None names
  a file brought in or the song's title. The one thing asked of the host is its page-view script.
- **`docs/network-trace.md`** keeps three things apart: what the test shows on every run; one look at the live site
  on one day (25 requests, the same answer, and no page view sent, because the host's script stops in an automated
  browser); and what the code says, which is not an observation.
- **What it does not show** is listed there: other browsers, the paths not walked, what the host records, and a page
  view being collected.

Tests: `test/e2e/network-trace.spec.ts` (5, new: four walks and a test of the watch itself). Seven leaks put into the
app on purpose were each caught.

## Unreleased — Stage C: a board of cards on the stave, and the lanes for a board of bells

**Where this comes from:** the owner, 22 December 2026: "Stage C next. Implement read-only Practise the pitch from
Notation, See it on the stave from compatible bells boards, and Lanes for compatible bells boards. Preserve each
environment's independent functionality. Do not invent missing musical information or introduce unnecessary schema
changes." Practise the pitch is the first part, already listed below. These are the other two.

What both rest on: **a board of cards has no bars.** Its music says four beats in a bar because the format wants a
number and the maker writes 4; nobody chose it. So the stave draws such a board with no time signature and no bar
lines, and a held note is written whole. It is cut, and tied, only where a line ends. No bar line closes a line
either: the stave is left open at each line's end, and where the board ends. The brief: "Do not turn unknown durations
into crotchets, unknown metre into 4/4 or unknown tonic into C major."

- **See it on the stave.** On the video's page of a board made in Pitch's Create, in the Audio panel beside Key. It
  opens the board's notes on a treble stave over the page:
  - each note as long as its card is held (a crotchet, a minim, a dotted minim, a semibreve), its pitch written under it;
  - a board of bells with its heads in the bells' colours; hand signs in ink; written note cards with no key
    signature and nothing said of do, since a written pitch has none;
  - a sentence over the stave saying how much there is, where do is, and why there is no time signature and no bar
    lines, so that their absence is not taken for a fault;
  - lines of sixteen, eight or four beats, as the room allows, drawn again when the window changes;
  - the same notes in words, in a list a screen reader has.
- **It is in the key chosen for the video's sound:** B flat, C, D or F, each note on the line or space of the pitch it
  sounds. The stave here writes keys of up to two sharps or flats. In B, D flat, E flat or E the button asks "Why not
  on the stave?", and pressing it writes the reason under the row, in which key the board is and which keys can be
  shown. Nothing is drawn in a nearer key.
- **It only looks.** No card, cue, key or style is changed by it, and it leaves no edit to undo.
- **The lanes for a board of bells.** Lanes and Lanes grid are offered for a board of bells as they are for a tune
  written on the stave: its rhythm as syllable cards, its stave, and its bells, every card in the column of its own
  beat. With no bars: no bar line in any lane, eight beats a page, one bell a note with its length on it, and the
  rhythm of a held note cut and tied only where a line ends. The grid's fourth square says "do is C", and no time.
  - A cue of such a video is a card. A card held several beats lights each of its beats in turn.
  - A stage hides a card: every beat of it, in all three lanes.
  - Where the stave cannot write the key, or a card has been taken off or moved out of order in See Song, the two
    buttons are not to be had and a note says why.
  - Not offered for hand signs (whether a card shows its word is not kept with the music, so the lanes could not show
    the cards as the board does) or written note cards (no do, so no bells).
- **The stave draws more than Notation's Create writes on,** for these two views only: from the B flat under middle C
  to the F on the top line. They are the lowest and the highest bell of the four keys, so no bell is refused or moved
  an octave. Nothing writes into such a tune.
- **Nothing is saved differently.** No field is added. A board of bells saved in lanes uses a style's name the format
  already has.
- **Unchanged:** Notation's Create and its own lanes (their 22 golden frames are byte for byte as they were); every
  other style of a board of cards; what See Song's own page does; and the board maker's own code is still fetched only
  on a Create page (the order a board is read in, which the lanes ask about, moved to a file of its own for that).

Tests: `test/unit/stave-free.test.ts` (24: lines with no bars, lines cut to fit a room, a tune's rests and cuts, the
page's scene, a scene stopped at its tune's end); `test/unit/stave-page.test.ts` (1 more: what the painter strokes for
a tune with no bars, beside the same notes in 4/4); `test/unit/board-stave.test.ts` (15: the keys, each bell on the
pitch it sounds, refusals and their words, written note cards, what the view says); `test/unit/lanes-board.test.ts`
(11: a board's cards lane by lane, the layout for a tune with no bars); `test/unit/lanes-draw.test.ts` (55 more: a
board's frames in both styles, four keys and two sizes); `test/e2e/pitch-stave.spec.ts` (6, new);
`test/e2e/notation-lanes.spec.ts` (10 more, and the bar lines of the brief's tune measured in two of its older tests as
the control for a board's having none); `test/e2e/golden-board-lanes.spec.ts` (new: 24 golden frames, in a commit
marked [visual]); `test/e2e/pitch-make.spec.ts` (the new button in the list of the panel's controls that stay in view).

## Unreleased — The lanes: every card's picture has round corners

**Where this comes from:** the owner, 22 December 2026, on a lanes frame with three cards ringed: round corners for
every one of them, everywhere. A card in the lanes was a white card with round corners and, inside its white edge, its
picture square: the coloured back of a syllable card or a bell came to four hard corners.

- **The picture's corners are round, about the same middle as the card's own.** The card's corner less its white edge:
  6 less 3 pixels of a 360-pixel frame for a card 51 wide, and twice that at 720. So the white edge is as wide round a
  corner as along a side, and the three shapes sit one inside another: the white card, the picture's coloured back, and
  the panel the picture's own drawing has.
- **A bell's length and a stage's cover are drawn inside the same corners,** so a covered card has the corners of one
  that is shown.
- **Nothing else of a card changes:** its place, its size, its ring, its fade, its dashes and its tie are as they were.
- **The cards' files are as they were drawn.** The corners are cut at the drawing, as the labels cut their pictures'
  frames (the owner, 22 December: "Remove unwanted frames through presentation cropping or masking only. Preserve the
  originals").
- **"Everywhere", so far:** in the page itself (the tray, the practice views, Resources) the cards' corners were round
  already, by the stylesheet. On the board's page, in See Song's six other video styles and in a round's or a canon's
  lanes, a tile's picture still has square corners. That drawing is See Song's, and is listed for its side.
- **Golden frames:** the lanes' 22, in a commit marked [visual]. At the comparison's everyday tolerance the old frames
  still pass: a corner is a few pixels, under the 0.2% of a frame that may differ. Byte for byte they do not, and the
  corners have a test of their own.

Tests: `test/unit/lanes-layout.test.ts` (the corner's size: the card's less its edge, growing with the frame, never
less than square, and round on every card of every frame a video is drawn at); `test/unit/lanes-draw.test.ts` (every
picture cut to its own square with that corner, at three sizes; the length and the cover inside the same corners, on
the frame and on a layer; the corners lifted after each card, so no back, ring or tie is cut by them);
`test/e2e/notation-lanes.spec.ts` (in real frames at 360 and 720, in both styles: each corner nearer the picture cut
round than the picture square, the card's white showing in it, and the sides whole). Fourteen deliberate breaks, each
caught by a failing assertion.

## Unreleased — Create: a board of cards laid out as the owner drew it, and the page has most of the window

**Where this comes from:** the owner, 22 December 2026. First on a marked-up picture of Pitch's Create: "Could these
move to above the page so then you can show more of the actual size of the paper". Then a drawing of the whole page,
which this follows. The page stood between a heading row over it and the cards, their controls and an empty bar under
it: 269 px of a 720 px window.
- **The page's name and the kinds of card stand in the bar,** beside the way back. The heading row over the stage is
  not shown on a board of cards; the name in the bar is the page's heading.
- **The note's length stands in the bar,** after the logo (Pitch's three screens).
- **Under the bar: the tray of cards, a strip, then the page.** The strip has the page on show between Prev pg and
  Next pg, then Add page, and Make my video at its end. Those three page buttons were side tools, and the count was a
  caption over the page. A page turned from the strip is said to a reader ("Page 1 of 2."), as a page added was.
- **The page runs to the foot of the stage.** The bar under it is See Song's, for its next step; on a Create page it
  held nothing, and is not shown there.
- **Nine side tools, in one column where nine fit at a full touch size:** from a window about 760 px tall. A picture of
  your own is one of them ("Picture"); it was a panel in the heading row. It opens the file chooser and says what the
  panel said.
- **More of the paper.** On Pitch's bells, the page's width by its height:

  | Window | Before | Now |
  |---|---|---|
  | 1280 x 720 | 1064 x 269 | 1064 x 384 |
  | 1366 x 768 | 1142 x 317 | 1217 x 432 |
  | 1280 x 800 | 1056 x 349 | 1127 x 464 |
  | 1024 x 768 | 800 x 246 | 875 x 356 |
  | 1366 x 650 | 1098 x 199 | 1162 x 314 |
  | 1000 x 600 | 738 x 120 | 800 x 188 |
  | 1920 x 950 | 1696 x 499 | 1751 x 614 |

- **Where a window has not the drawing's room, each thing has a second place.** The kinds of card and the note's length
  go to a row over the tray (Pitch's three kinds on a tablet held sideways). The note's length alone goes to the start
  of the strip (a taller window has bigger tools in the bar). A box the cards leave no room for at the tray's end goes
  to that row. With nothing in it, the row is not shown.
- **A window too short for the tray, the strip and the page scrolls its column (KD111).** Before this the stage cut
  off what did not fit, and that was the cards' controls: at 900 x 600 Make my video could not be reached at all, and
  at 1000 x 600 it was cut through. It is so in what is live. A short window also has two columns of side tools where
  See Song has three.
- **On a phone** the page's name has a row at the foot of the bar, the cards come before the page, and the two ways
  between pages are their pictures alone, each a full touch target that keeps its name.
- **The sentence that said what to do** ("Press a card to put it in the next empty slot, then press Make my video.")
  is not in sight any more. A reader has it from the tray, and Help's guide says it, which now says the cards are over
  the board.
- **Not as drawn, and why.** The side tools are in two columns in a window under about 760 px tall, the drawing's own
  720 px included: nine cards of 44 px with their words need 605 px of stage, and it has 566. "Picture", not "Own
  picture": two words do not fit on one line under a 44 px card. Zoom out stands before Zoom in, as on See Song's page.
  The two thin lines beside the logo are left out: the one before the note's length has no room at 1280 px.
- **Unchanged:** what every control does; See Song's own page; Notation's Create.
- **Recorded on the way, not mended here (KD110):** the Delete side tool stops being a picture card once a card is
  selected. It is See Song's code, on its own page too, and in what is live. It was noted for See Song's side in #115;
  it has its row and its test now.

Tests: new `make-layout.spec.ts` (30 tests: where each thing stands at twelve sizes, the strip, the side tools' columns,
resizing, the first frame, the keyboard, the video's page and back, a window too short, a phone, See Song's page and
the stave's; KD110 as an expected failure). Changed: `rhythm-make.spec.ts` (the layout; Add page; the notice under the
strip), `pitch-make.spec.ts` (the box's second place, at a tablet held upright; what comes with the tray),
`make-kinds.spec.ts` (what the rail keeps), `place.spec.ts` (the name in the bar; the picture tool; Tab through the
bar), `board-pdf.spec.ts` (Add page). 937 tests in all (907 before). Faults put in one at a time: 51 in a first round,
46 caught; the 5 not caught led to two lines taken out as doing nothing, two tests mended, and one left as the same
answer reached another way. A second round of 8 on the lines changed since: 7 caught, and one that cannot show in a
test (`docs/cohesion.md` has each).

## Unreleased — A board of cards shows what it says when a press changes nothing in sight (KD109)

**Where this comes from:** found on 22 December 2026 while building stage C, and live until this lands. A Create page
with a board of cards spoke through a status region hidden from sight, and nowhere else. Make my video pressed on an
empty board said "Put at least one card on the board first." to a screen reader, and to the eye did nothing at all.
- **A notice in sight** for what has nothing else to show for it: an empty board asked for its video, a card pressed on
  a full page, a picture that cannot be read, a board that cannot be timed, and the cards the board keeps when the
  Pentatonic box is ticked.
- **Over the foot of the board,** above the tray. It takes no room, so nothing moves when it comes and goes, and a
  press goes through it to what is under it.
- **No clock.** It stays until the next thing is said, or the next press or key.
- **On a phone or a tablet held upright,** where the page is one long column, it holds to the top of the window: the
  tray may be off the screen when Make my video is pressed.
- **Said once.** A reader has the words from the status region, as before; the notice is hidden from it.
- **Unchanged:** what a press can be seen to do is only said, as it was: a card placed, the hands shown without their
  words. Notation's Create shows what it says under its stave, as it did.

Tests: KD109's expected failure, now an ordinary test in `rhythm-make.spec.ts` (the two refusals in sight, where the
notice stands, hidden from a reader, readable at 4.5:1, a press through it, no clock, taken away by a key, by a press
that says nothing and by a card set off with no press at all; a card placed not written out), with two more at 390 x
800 and 768 x 1024; and the Pentatonic box's notice in `pitch-make.spec.ts`. 3 more browser tests (903 in all). Faults
put in one at a time: 16, all caught once one check was added (15 before it).

## Unreleased — Pentatonic scales: Pitch's and Notation's levels, and a Pentatonic box on Pitch's Create

**Where this comes from:** the owner, 22 December 2026: "pentatonic scales". Nothing here knew one. The only scale was
the seven-note one, and Pitch's and Notation's levels brought in fa at level 3 (level 2 of the dictations), before la.
A class working without fa and ti could use the first two levels of Aural perception and the first dictation, and no
further (`docs/cohesion.md`, "Pentatonic scales: as built so far").
- **A Scale choice on an activity's levels,** beside Cards, in Pitch and in Notation: Whole scale or Pentatonic. Rhythm
  has no notes, so it has no such choice.
- **The pentatonic levels.** Do, re, mi, sol and la: the scale without fa and ti.
  - The levels with no fa and no ti are the same levels on both scales, each with its one best score: levels 1 and 2 of
    Aural perception (do, sol and the high do; then mi too) and level 1 of Melodic dictation.
  - After them comes "The pentatonic scale: do, re, mi, sol and la", and last the scale with the high do.
  - As many levels as the whole scale has, each asking more than the one before, with the same lengths of tune and the
    same widest steps.
  - Notation's are the same on C: C, D, E, G and A, then with high C. No F and no B.
- **Said wherever a level stands alone:** "Level 3, pentatonic" in the list, over a round, in the tab's title and on
  the button to the next level.
- **In the address.** A pentatonic level says so after the look (`#pitch/perception/bells/pentatonic/3`), so a kept
  link opens that level. An address that names no scale is the whole scale's: every link kept before opens what it did.
- **Kept on the device,** as one choice for Pitch and Notation: an activity opened from its section opens on the scale
  last shown.
- **Every way on stays on the scale:** Stop, Back, Choose a level, and the next level.
- **A best score of its own** for a level only the pentatonic scale has. The whole scale's level of the same number
  keeps its own.
- **A Pentatonic box on Pitch's Create,** at the end of the tray, for the bells, the hand signs and the written note
  cards.
  - Ticked, fa and ti are put away (F and B of the written notes, which are a scale on C). Each leaves its place empty,
    as a bar lifted off a xylophone does: the cards left stay where they were, and the gap shows the wider step.
  - It is what the tray offers, never a rule the board is held to. A card already on the board stays, and the page
    says how many ("The board keeps the one it already has."). Nothing of it is saved with the board.
  - Kept on the device for each of Pitch's kinds, apart from the activities' Scale choice. Rhythm's cards are not
    notes, so it has no box.
  - It never has a row of the tray to itself. Where the cards just fill a row (about 1000 to 1060 px wide, and 720 to
    899: a tablet held sideways is 1024), the box stands in the row under the tray instead, before Make my video, where
    there is room for it at those widths. At the tray's end there it dropped under the cards, and the row it made took
    54 px from the board. The tray is now as tall as it was before the box, at every width measured.
- **Unchanged:** the whole scale's levels, their addresses and their best scores; Rhythm; the teaching settings; every
  sound; every board's music. Nothing is saved differently.
- **Not here:** a pentatonic choice on Notation's Create, where a note is written four ways; a tune that ends on la
  (the minor pentatonic), which needs the la and the sol below do, and the bells have neither.

Tests: unit, 3 more (1,563 in all), in `exercises.test.ts`: the scale's five degrees, none a semitone from another; the
levels on it (no fa or ti in any; a level with neither on the whole scale the same level; as many levels, as long and
with as wide a step; Pitch and Notation alike); and the addresses. Every rule a round keeps is now checked on the
pentatonic levels too. Browser, 2 more (897 in all), in `resources.spec.ts`: the choice, the address, what is kept and
what an old link opens; and a pentatonic level played to its end, with its best score and the level after it. The
three "fits without scrolling" tests also open the new screens. Faults put in one at a time: 40, of which 39 were
caught; the other changes nothing while the two scales have as many levels. For the box: 4 more unit tests (1,567 in
all), in `pentatonic-cards.test.ts`, of which cards the scale leaves out; and 3 more browser tests (900 in all), in
`pitch-make.spec.ts`: the box by the keyboard, every place in the tray kept, the three kinds, what is kept, and Rhythm
without it; a fa already on the board staying, said, and in the video's music; and the tray shown only once its cards
are in it. Faults put in one at a time: 22, all caught once that last test was added (21 before it).

## Unreleased — Notation's Create: Practise the pitch

**Where this comes from:** the owner's decision of 22 December 2026 ("Stage C next. Implement read-only Practise the
pitch from Notation…") and the brief's phase 3: "Notation → Practise the pitch using the same melodic sequence", with
"written note names and, where a tonic is defined, movable-do". It is the first of stage C's three parts
(`docs/cohesion.md`, "Stage C: as built").
- **Practise the pitch.** A new button on Notation's Create, beside Practise the rhythm. It opens a view over the stave
  with the tune's pitches, without its rhythm: each note that sounds, once, in order.
  - Each is its bell: the scale point it is in the tune's key, do being scale point 1 in any key. Its pitch is written
    under it as the stave writes it (G, A, F♯).
  - Each bell stands higher the higher its note is on the stave, so the row reads as the tune's shape. The row is as
    tall as the tune is in pitch, and wraps as words do.
  - A line above says how many notes there are, where do is, and what is left out: each note is played for one beat,
    and the rests are not played.
- **Heard at its own pitch.** Play pitches sounds each note at its own pitch, one beat each at the tune's tempo, with
  no beat under it and no count-in. The sound is the one the tune's video is made with: a bell, unless another is
  chosen under Audio. Each bell is ringed as it is heard. Play do sounds the key's do by itself. One sound at a time:
  do takes the place of the pitches if they are playing.
- **For a reader.** Each bell is named by its picture ("Do", "High do"). Its pitch is said in words ("F sharp"), with
  how far it is from the pitch before it ("2 steps lower").
- **Back to the tune,** as in Practise the rhythm. Back to the tune, Escape or the browser's Back closes the view and
  stops the sound, and the stave, the blue box and Undo are as they were. Nothing plays until Play is pressed, the
  address does not change, and a file dropped on the open view is refused.
- **The two practice views share one way out.** One view opened as the other closes keeps its own place in the
  browser's history: the other's step back does not close it.
- **The keys are a view's own while it is up.** A key pressed in either practice view goes no further than the view,
  and a key pressed with the focus nowhere goes nowhere. None reaches the stave, the board or the page's shortcuts.
- **The two buttons share one row,** read across: Practise, the rhythm, the pitch. Each is still named in full for a
  reader ("Practise the rhythm"). The panel is no taller than it was, so at 1280 x 720 nothing in it is cut off.
- **Unchanged:** Practise the rhythm looks and sounds as it did. Nothing is saved differently: no new project field,
  format or migration.
- **Not here:** hand signs (the view shows bells); the notes' lengths, hidden by choice as the pitches are in Practise
  the rhythm.

Tests: unit, 13 more (1,560 in all): `pitch-row.test.ts` (12: the brief's tune as four pitches with their written
names, scale points and bells; the do each key is heard from; a pitch spelt as its key writes it; rests left out; a note
held or struck twice; the words for a move) and one in `exercises.test.ts` (the pitches a gap apart, each at its own
pitch in the voice it is given). Browser, 13 more (895 in all), in `pitch-practice.spec.ts`: the brief's tune by the
keyboard; each pitch lit as it is heard; one sound at a time; C and B flat; the tune's own sound and tempo; an empty
stave; no key reaching the tune; a touch phone and tablet; and every way out, the two views together included. With
them, the panel's layout in `notation-make.spec.ts` and the shared way out in `rhythm-practice.spec.ts`. Faults put in
one at a time: 56, of which 55 were caught; the other changes nothing on the page.

## Unreleased — The lanes: a note is struck once. One ring a note, a card that goes on in dashes, and a stage that covers what it hides and gives nothing away (KD107)

**Where this comes from:** the owner's answers of 22 December 2026 on the lanes (`docs/cohesion.md`, the decisions
table and "The lanes' held and tied notes: as built"). Two defects were found on the way: KD107, fixed here, and KD108,
recorded for See Song's sheet. No saved format changes, and no sound changes.
- **The ring is on the card a note is struck on, for as long as the note sounds.** The beat's column moves on, lit, and
  the ring stays where it is, in both card lanes.
  - Before, on a note's second beat over a bar line, the ring moved to a second card (the ta tied on; in the grid, the
    bell drawn again on the next line) and the card struck was faded while its note still sounded.
  - On a held beat within a line the bells already did this, and the owner confirmed it: the bell ringed, the beat's
    column lit beside it with the bar through it and no second bell.
  - This replaces the default, kept on 22 December with the other eight, that ringed a tied rhythm card when its beat
    came: the owner's answer on held beats ("Keep the sounding card ringed while the yellow beat highlight advances…
    rather than creating a duplicate sounding card") speaks of the same card, and the two lanes now read alike.
- **A card that only goes on from another does not look like a fresh attack.** It is paler, its edge in dashes, tied to
  what it goes on from, and never ringed. There are two: a rhythm card tied to the one before it, and a bell written
  again where its note is held over a line's or a page's end.
- **One bell a note.** A bell says its note's whole length where it is struck: a minim, though its line holds one beat
  of it. The bell written again on the next line says no length. Before, in the grid, each half said a crotchet.
- **A note's cards are faded together,** once the note has ended.
- **A stage covers what it hides, in every lane, and nothing gives it away (KD107).**
  - **A cover stands on each beat the stage hides, in all three lanes, and nowhere else.** On the stave it is the
    beat's box, covered whole. In the card lanes it is a card in that beat's column. The bell of a note held over a bar
    line is cut there at a stage, as the stave and the rhythm cut it, so the bells have a card to cover where they do.
  - **A note is drawn up to its first hidden beat, as a note that ends there.** Nothing of it is drawn after: no note
    written again, no card tied on, no tie, no bar. The ring leaves it there, and its bell says the length left in
    sight. So with the F sharp's second beat hidden, each lane shows a crotchet F sharp and a cover, and no more.
  - **Before:** the pitch stayed in sight under a covered box, whatever the look. The bars and the ties stayed. With a
    note's first beat hidden, its second showed the note in full, three times over. With its second hidden, the bell
    still said a minim, its bar ran through the hidden beat, and no bell was covered there.
  - **A beat's word** is the card's word, and on the stave the pitch written under its note. "Picture only" covers
    those and leaves out nothing. It used to cover the foot of the stave's box, where the low notes are.
  - **A cover is one colour in a lane.** In its own card's colour, a hidden rest was told from a hidden bell.
- **The labels' pictures have no dark edge.** Each section's picture is drawn larger than its circle and cut to it, so
  the picture's own frame falls outside. The pictures' files are unchanged.
- **Unchanged:** a note sounds once, as it did (the tracks are made from the tune's notes; a test now says so over a
  bar line); the syllable cards, the Shh a beat, the pages of whole bars, the two styles' names and their order.
- **Found, not changed (KD108).** On the sheet, the style a tune written on the stave opens in, a stage leaves the same
  in sight: the pitch under a covered box, and the note written again beside it. The sheet's covers are See Song's own.

Tests: unit, 131 more (1,547 in all): in `lanes-draw.test.ts` every lane of 660 frames at six stages against the
tests' own reading of the tune, `stagedItems` and `stagedScene` case by case, the ring, the pale card and the badge;
in `compile-stave.test.ts` a note held over a bar line struck once in the sound; in `stave-page.test.ts` a note written
three times. Browser, `notation-lanes.spec.ts`: 17, three more (the labels; the beat a note is struck on hidden, in each
look; KD108's expected failure), and the stage test rewritten. The lanes' 22 golden frames drawn again, the other 270
unchanged byte for byte. 78 deliberate breaks against the unit tests and 17 of them against the browser tests: all
caught, after one test was added at each level for the one that was not.

## Unreleased — After stage B: the owner's words, a short way back to the work by the keyboard, keys that reach a tune only from the stave, and a board of cards that Fill could empty

**Where this comes from:** the owner's answers of 22 December 2026 to stage B's open points (`docs/cohesion.md`, "The
owner's answers of 22 December 2026"), built on top of stage B. One defect was found on the way and is fixed here
(KD106). No saved format changes: a board saved from any set of cards opens as before.
- **Words, as the owner approved them.**
  - The control that sets how long the next card is held is named **Note length**, as the stave's is.
  - The bells' set is **Bell cards** and the written pitches' set **Written note cards**; Rhythm's characters are
    **Fruit characters** in Resources too. No two sets share a name. Their ids, addresses and saved boards are
    unchanged.
  - **The written note cards are one of Pitch's kinds.** Pitch's switch names three: Bells, Hand signs, Written note
    cards. Their page is "Pitch: Create" and its way back is Pitch. They were Notation's, and had no way in once
    Notation's Create became the stave.
  - The start menu says "Reading music on the stave" and "Ready-made activities, in levels", and under Notation's
    Create "Write a tune of your own on the stave and turn it into a video".
  - See Song's guide names its steps as the steps do: 1. Upload, 2. Refine Grid, 3. Set Order, 4. Sync, then Export.
  - **A Create page asks in its own words.** Clear asks about cards ("Clear all cards on this page?", "This takes all
    3 cards off this page.", **Clear cards**), and no longer says that it cannot be undone, since Undo brings them
    back. Start Over asks about a board, or on the stave a tune. The panel for a picture of one's own is "Add your own
    picture", and says that the picture is not one of the video's cards. The rail's Delete says "Delete selected
    card". See Song's own questions are as they were.
  - A board that was made on another kind's page says which page it was made on, and the word "there" in "Open it
    there to change its audio" is a link to that page. The link asks first, like any that leaves.
  - Notation's Create shows no heading over the stave; a heading that a screen reader finds names the page "Notation:
    Create".
- **After "Stay here", the keyboard has a short way back to the work.** The focus is on the control that asked, in
  every browser. The next Tab from it goes to the work: the stave on Notation's Create, the first card of the tray on
  a board's page, Record on See Song's Sync view. It was 8 presses to the stave and 23 to a board's first card. It is
  that one Tab only: Shift+Tab and every other key do what they did, and once the focus has been anywhere else the
  page's own order is back.
- **The stave's keys write only from the stave and its own controls.** With the focus on Make my video, Download PDF,
  Practise the rhythm or a setting, a letter no longer writes a note and Delete no longer takes one out. With the
  focus nowhere, Delete and Backspace act only where the stave was the last thing pressed or typed on.
- **KD106, found on the way and fixed: a board of cards is not offered Fill or Match.** They are See Song's tools for
  a sheet that was uploaded. Beside a board of cards, Fill emptied the board without a word (one Undo brought the
  cards back) and Match selected every card. Neither is on a Create page's rail now, and with them gone the rail fits
  a 1280 by 800 window without scrolling. See Song's own page keeps both.
- **Kept as they are, and said:** the sound levels, for now (the comparison by ear is still to do); and a melody is
  always played at its pitches, on the bell, the xylophone or the organ, never on the woodblock, which is for the
  count-in.
- **Found in See Song's own code and left for See Song's own work:** See Song's Clear question still says "This can't
  be undone.", though Undo brings the tiles back; the report after a file is opened speaks of tiles, and of "reload
  See Song", on every page; See Song's Delete key takes the selected tiles out from any focus that is not a text box,
  on a board of cards too; and once a tile is selected the rail's Delete button shows the words "Delete Selected (1)"
  in place of its picture.

Tests: in the unit tests, `place.test.ts` (a Create page's own words; the note for a board made elsewhere, as words
and as a link; the written note cards in Pitch) and `tune-sounds.test.ts` (a melody at its pitches, never on the wood
block): 1,416 pass, none fail. In the browser, `place.spec.ts` (the focus after Stay here, by Enter, Escape and a click
beside the question; the next Tab to the cards, to the stave and to Record, and no further; a browser that does not
focus a link it is clicked on, for a link and for the logo; no Tab kept for a control that could not take the focus
back; a page's own questions and hints), `make-kinds.spec.ts` (Pitch's three kinds; KD106 on each of the five screens
of cards, and See Song's rail as it was), `notation-make.spec.ts` (the stave's keys from the stave alone),
`rhythm-make.spec.ts` (the note for a board made elsewhere: its words, its link, and read out), `pitches-make.spec.ts`,
`c08-sync.spec.ts` and `c18-brand.spec.ts`. The whole Chromium suite on the final code: 879 passed, none failed and
none passed only on a second try (25.5 minutes). Faults put into the new code one at a time, to see whether a test
notices: 54, of which 49 were caught. Four of the five not caught showed tests that were missing: a click beside the
question, the logo as the control that asked, a Tab kept for a control that could not take the focus back, and the
note read out. Those tests are written, and each of the four faults now fails its own. The fifth changes nothing: it
leaves the stave page's hidden heading unfilled, and the page's markup already holds the same words.

## Unreleased — Joined on the surface: a way back that can be seen, Resources and Create linked, each Create page named as itself

**Where this comes from:** stage B of the route to one app whose sections work towards one thing (`docs/cohesion.md`),
which the owner approved on 21 December 2026. The audit found that the one way out of See Song or of any Create page was
a double-click on the logo, that nothing joined a section's Resources to its Create, that every Create page was titled
and helped as See Song, and that the activities and the videos played the same sounds at different levels. No saved
format changes.
- **A way back that can be seen**, on See Song and on every Create page: two picture cards start the app bar, in a
  navigation landmark named "Where you are".
  - The first is the way back: **Menu** on See Song, to the start menu; on a Create page its section's name
    (**Rhythm**, **Pitch**, **Notation**), to that section's page on the start menu.
  - The second, on a Create page only, is **Resources**: that section's ready-made activities.
  - From 1000 px wide they lead the bar's left side, parted from See Song's steps by a short line. Under 1000 px they
    stand in the top corners of the logo's row, and keep their words on a phone, where the tools' words are hidden.
  - The bar is no taller at any size. From 1000 to 1059 px wide its cards stop growing at the size they have in a
    window 700 px tall (49 and 60 px; they were up to 54 and 66 in a taller one), which is what lets the way back
    stand beside the steps there. With that the logo is exactly in the middle at every width of the one-row bar; in a
    tall window at 1000 px the tools used to push it 17 px off.
  - Each is a link, so Ctrl+click opens the place in a new tab. With work on the page each asks first (below).
  - The logo's double-click is as it was, and still goes to the start menu.
- **Create linked from each section's Resources:** each area's activities have a **Create** link beside "Back to
  Rhythm", to the page the start menu's Create door opens. On a phone it stands at the end of the title's row and takes
  no height: every screen is exactly as tall as it was, so what fitted still fits. From 701 to 730 px wide Notation's
  title sits up to 15 px right of the middle, where the two links beside it need the room.
- **Each Create page named and helped as itself:**
  - The tab says "Rhythm: Create — See Song" (Pitch, Notation). The build writes that, and the page's own address,
    into each version's copy of the page, so the tab and a link's preview are right before any script runs.
  - A board of cards is headed "Rhythm: Create" with how a board is begun, in place of See Song's "Refine Grid" and its
    line about boxes.
  - Help opens the guide of what the page makes: See Song's own, a board of cards', or the stave's.
- **Every way out of a page asks first where there is work on it** (KD103, KD104):
  - A tune being written on the stave counts as work. A double-click on the logo left Notation's Create without a word
    and the tune was lost.
  - The switch between a section's two kinds of card asks too. It was a plain link.
  - The rule is the page's, not each link's: any link that leaves the page asks; a new tab, a download and a place on
    this page are left to the browser. A link to the page's own address that names no place on it would load the page
    afresh, so it asks too.
- **A confirmation gives the focus back to what asked** (KD105): after Stay here, Cancel or Escape, the button or link
  that asked has the focus again. It fell to the page, so a keyboard user's next Tab started from the top. Every
  confirmation in the app was like this.
  - Reset Recording, confirmed, puts the focus on Record instead: the recording has started over, and Space or Enter
    then begins the next one, as Space did when the question left the focus on the page.
  - What follows from it, as after any control that is pressed: in the Sync view, after Stay here on a way out, Space
    does not begin a recording until the page is pressed; on Notation's Create the pitch keys write nothing until the
    stave is pressed.
- **One table of sound levels** (`src/audio/levels.ts`) for the activities and for the videos Create makes:
  - In the activities the beat is 0.3, and 0.4 on a bar's first beat (it was 0.35 on every beat), and a clap is 0.5
    (it was 0.6): the videos' levels, so the beat and a clap over it sound the same in a round as in a video.
  - The videos are byte for byte what they were.
  - `compile()` in `src/teach/compile.ts`, which makes a whole rhythm project and which no page calls, had a third
    clap level (0.45); it takes the table's 0.5.
  - Still different: a bell is 0.55 by itself in a round and 0.3 over the beat in a video; and a short pattern in the
    activities is counted in by a woodblock, a video by its clicks.
- **A board made from another set's cards** is no longer said to be made from "the Stave cards cards" or "the Pitch
  cards cards".

Tests: `place.spec.ts` (new: the seven versions' names, cards and guides; going straight out with nothing made; asking
first with work, by mouse, keyboard and touch; the cards at seventeen sizes on three versions, the steps against the
logo; what is left to the browser, each kind of link by its own rule; the Resources link's round trip, its place at ten
sizes and that it takes no height), `place.test.ts` and `levels.test.ts` (new; the second builds the Rhythm view's own
track from numbers written out), `c18-brand.spec.ts` (KD103; the logo's row now holds the two cards at its ends),
`make-kinds.spec.ts` (KD104), `build.spec.ts` (a version's page differs from the app page in four head lines; it was the
same bytes), `notation-make.spec.ts` (a Pitch cards board opened on another page), `exercises.test.ts` and
`rhythm-practice.test.ts` (the click's level is the table's, not 0.35), `rhythm-practice.spec.ts` (the track it expects,
built from numbers of its own, has the beat at 0.3 and 0.4 and a clap at 0.5; it had 0.35 and 0.6), `c18-brand.spec.ts`
again (the logo is in the middle at every width of the row, where 45 px off was allowed under 1134 px; six tall windows
measured), `c08-sync.spec.ts` (two new: where the focus is after Reset Recording is confirmed and cancelled).

## Unreleased — The evaluation and device kit: an example made of generated material, a preparation-time protocol, and the checks that only a device can make

Where this comes from: the owner's refined pack asks for an evaluation on rights-cleared material that compares
preparation times and successful exports, "without collecting unnecessary pupil information". And the owner,
22 December: "Preserve Windows/iPad classroom playback as an outstanding verification gate for actual exported Full and
Backing files." "Keep real phone/tablet, Safari, screen-reader, lone PNG/MP3 import and classroom speaker-delay checks
explicitly outstanding until verified. Automated Chromium testing is not a substitute for these checks."

- **A second example, `examples/evaluation-song/`.** A board of sixteen tiles, a Full track and a Backing track of
  thirty seconds, and the project that times the tiles to them. All of it is generated by this repository: the board
  and the two tracks are the test fixtures, byte for byte, and its README says how each was made. Rights: generated in
  this repository; licence to be confirmed by the owner. It is chords, clicks and notes, not music, and its pictures
  are plain shapes that do not picture their words; it says so. The two tracks are 2.6 MB each.
- **`docs/verification/preparation-time.md`: the protocol for one timed run.** The task in one sentence, seven times
  taken from the app's own steps, what counts as an export that worked, and the record. It records the device, the
  browser, whether the person has used See Song before, the times and what went wrong; no name, and nothing about a
  pupil. It says what it does not measure: the work before See Song, with a real song. Nobody has run it, and it
  invites nobody.
- **`docs/verification/checks-by-hand.md`: what is still outstanding.** What to try, and what to look for, on a real
  phone and tablet, in Safari, with a screen reader, with a lone PNG and a lone MP3, and for a classroom speaker's
  delay. Each has a row in its record, and each row says "outstanding".
- **`docs/verification/export-devices.md`: the classroom playback gate, with its sheet.** The evaluation song's Full
  and Backing videos, played on the classroom Windows computer and on an iPad: what to play, in which players, seven
  things to look for, and rows in the one record, each "outstanding". Four videos were made here for it on
  23 December (two as this browser exports them, WebM; two as MP4 with FFmpeg's AAC encoder standing in for the
  system's) and sent to the owner; the record says what each file is, and that none has been played on a classroom
  device. They are not in the repository.
- Nothing in the app is changed. No gate is claimed as passed.
- Tests: two new tests (`test/e2e/example-evaluation.spec.ts`): the example's board and tracks are the generated
  fixtures, byte for byte; and its three files with its project open as its README says (sixteen steps from 2 s to
  18 s, both tracks restored, "Video: 30 s", the two tracks in step). The example broken seven ways: 7 of 7 caught
  (4 of 7 at first: three of the breaks changed fields the app does not read, and were rewritten).

## Unreleased — Reconstruct from a sheet video looked into, and left open with what was measured (KD09)

Where this comes from: KD09 was the last of the defects open since Release 0 in See Song's own code: "Reconstruct
recovers 2 of the 8 steps of a sheet-mode video." It was looked into on 23 December, within a set time, to learn
whether it was one fault or several.

- **The capture is not at fault.** A frame is kept within 0.3 s of each step's tap, on both boards tried.
- **Three things are.** The tiles found on a frame are the pictures inside the cards, and the glow is sought in a thin
  ring just outside each picture, which is inside the card and well short of its edge, where the glow is. A region's
  score is absolute, so a card's own coloured border beats any glow: on the A4 portrait board one region scored 140 on
  every frame before the scroll, whichever card glowed. And a tall sheet scrolls part-way through the video, which one
  set of regions in the frame cannot describe.
- **It is worse where nothing scrolls.** From the same 8 steps on a 16:9 slide board, which fits the frame, Reconstruct
  makes 1 step: 7 of the 8 tiles are found, one region scores 20 on every frame, and the glow adds about 2 to the
  glowing card's score of 1.
- **Left open, on purpose.** The mend is a new way of finding the glowing card (by what changes against the board at
  rest, not by colour beside a picture) and, for a tall sheet, of following the scroll. It changes what Reconstruct
  makes, so it is the owner's to order. Nothing in the app is changed by this entry.
- Tests: KD09's row and its test's note say what was measured, and a second expected failure holds the board that fits
  the frame (`known-defects/upload-define.spec.ts`). Run once as an ordinary test, it fails for the reason recorded:
  1 step where 8 are expected.

## Unreleased — Delete and Backspace take tiles out from the editing surface alone (KD136)

Where this comes from: the owner's answer of 22 December on keys: "Scope destructive editing shortcuts to the editing
surface; unrelated controls must never alter the tune". The review of that day found See Song's own keys outside it.

- With a tile selected on the Refine Grid view, Delete or Backspace took it out wherever the focus was, unless that was
  a text box, a slider or a switch: from Save, from Open, from the guide's button, from a step of the bar, from the
  logo's link. On a page that makes a board of cards the same keys took the selected cards out from the same places.
- The keys now answer when the focus is on the page itself, which is where a click on a tile leaves it, or on one of
  the Refine Grid view's own controls: its tools, zoom and pan, its pages, a board's tray of cards. From a control
  anywhere else neither key does anything, and the tile stays selected.
- Unchanged: a click on a tile and then the key, as it is used; one step of Undo for each tile taken out; the Delete
  button; a text box, a slider or a switch keeping its own keys; the keys of a tune written on the stave, which are
  its own.
- A reading to settle: the view's own buttons still pass the keys on (a tile chosen, the page zoomed with its button,
  then Delete), as the stave's own buttons do. If the editing surface should be the picture of the board alone, the
  rule is one line to tighten, and that flow would then need a click on the tile again.
- Tests: two new tests (`known-defects/upload-define.spec.ts`): on See Song's page, every control shown outside the
  view, with both keys, then the page itself and a button of the view; and on a page that makes a board of cards, the
  bar, the tray and the page itself. The keyboard's characterisation test reads a control outside the view as well
  (`characterisation/c16-keyboard.spec.ts`), and the checklist has a line for the rule. Deliberate breaks caught: 5 of 5.

## Unreleased — Two defects recorded from the review of 22 December (KD134, KD135)

Where this comes from: the review of 22 December read See Song's own code beside the pages that make a board or a tune,
and listed what it found there. Each finding was looked at in the browser on 23 December. These two are real and wait
for work that is not on `main` yet; a third, the keys that take tiles out, is mended in an entry of its own (KD136).

- **KD134: the Clear question says "This can't be undone.", and it can.** Clear on the Refine Grid view takes a step of
  Undo like any other edit: on the reference board one Undo put back all 16 tiles with their places in the order, and
  Redo cleared them again. The words are in the Clear handler, which is held as it is on `main` until the questions the
  other pages ask in their own words have landed there; the mend is to those words, and waits for that.
- **KD135: the report on a project that has opened speaks See Song's words on every page.** On a page that makes a board
  of cards it said "2 cues, none timed yet." of two cards, and, once the video was made, "The vocal track,
  "my-board-full.wav"." and "The backing track, "my-board-backing.wav"." of two tracks the page had made by itself. The
  report's words are written where nothing is known of the page they are shown on. The words wanted belong to each
  page, and the module that holds a page's own words is not on `main` yet; the mend asks that module, so that a page's
  words are written once.
- Nothing in the app is changed by this entry.
- Tests: two expected failures added (`known-defects/upload-define.spec.ts`,
  `known-defects/project-undo-settings.spec.ts`). Each was run once as an ordinary test and fails on its last line for
  the reason recorded: the question's words as quoted, and "2 cues" where "2 cards" is expected.

## Unreleased — The video picker's sensitivity slider changes which tiles are found (KD08)

**Where this comes from:** known defect KD08, found in Release 0.
- The video picker's sensitivity slider stored its value and searched the frame again, but the search always used one
  fixed margin for how far a tile must stand out from the frame's background, so the tiles found never changed.
- The margin now follows the slider: the measured one (57) at the sensitivity a project starts with, lower when more
  sensitive (48 at the most), higher when less (152 at the least). So a fainter tile is found at a higher setting,
  and only a strong one at a lower.
- **Not changed:** what is found at the sensitivity a project starts with.
- Tests: KD08's expected failure is an ordinary test and reads more: the darkest tile is found at every setting, a
  more sensitive setting never finds fewer, and each tile found at the lowest is found at the highest
  (`known-defects/upload-define.spec.ts`). Deliberate breaks caught: 3 of 3 (2 of 3 at first: the test could not tell which way the slider worked, and now can).

## Unreleased — After Create from a video, the sensitivity slider shows the setting in use (KD06)

**Where this comes from:** known defect KD06, found in Release 0.
- A sensitivity chosen on the video picker's slider becomes the project's own setting, the one Fill uses. After
  "Create", the Refine Grid view's slider still showed the value it had before, and its word ("Low" to "Very High")
  with it.
- Create now sets that slider and its word to the setting in use.
- Tests: KD06's expected failure is an ordinary test (`known-defects/upload-define.spec.ts`). Deliberate breaks
  caught: 1 of 1 (the mend undone).

## Unreleased — Frames unticked in the video picker stay unticked (KD05)

**Where this comes from:** known defect KD05, found in Release 0.
- In "Import from Video", each captured frame has a tick, and an unticked frame is left out of the project. "Apply to
  all frames" and "Use whole frames" drew the frames again and ticked every one that was not blank, so frames the
  teacher had left out went back in without a word.
- Drawn again for the same frames, each frame now keeps its tick. A new capture still starts with every frame ticked
  but the blank ones.
- Tests: KD05's expected failure is an ordinary test (`known-defects/upload-define.spec.ts`). Deliberate breaks
  caught: 4 of 4.

## Unreleased — A destructive confirmation's title can be read (KD69)

**Where this comes from:** known defect KD69, found building the package's dialogs on 18 December.
- The title of a confirmation that takes something away ("Clear all uploads?", "Clear all tiles on this page?", the
  export warning) was a fixed red, #c5221f, on the dialog's dark surface: about 1.9 to 1, under the 3 to 1 that large
  text needs.
- The title now takes the theme's own danger colour, as an export's message already did: 5.9 to 1 on the
  dialog.
- **Not changed:** the dialogs' words, buttons and behaviour; a neutral confirmation's title.
- Tests: KD69's expected failure is an ordinary test (`known-defects/upload-define.spec.ts`). Deliberate breaks
  caught: 1 of 1 (the mend undone).

## Unreleased — A round or a canon that a presentation cannot show says so where it is set up (KD27)

**Where this comes from:** known defect KD27, found in Release 0.
- Only the Conveyor draws a round or a canon. In any other presentation the video plays one voice, and the round's or
  canon's own group of settings says so: "The Spotlight presentation plays a single voice — the round is set up but
  will not be shown. Switch “How the symbols are shown” to Conveyor to see and export it." But every other
  presentation hid that group, so the warning was never seen.
- A round or a canon that is switched on now keeps its group, and its row in the settings drop-down, in every
  presentation: the warning stands under its switch, and it can be switched off there. Switched off, the group is
  offered in the Conveyor alone, as before, so in another presentation it goes as it is switched off.
- Tests: KD27's expected failure is an ordinary test and reads more: the canon as well as the round, each group's row
  in the drop-down, and the group going when its switch is turned off (`known-defects/result-exports.spec.ts`).
  Deliberate breaks caught: 5 of 5.

## Unreleased — A practice stage chosen on the Result view is read out there (KD26)

**Where this comes from:** known defect KD26, found in Release 0.
- What a stage control had just done was written into one line, on the Sync view. On the Result view, where a stage is
  chosen for the preview and the videos and where its look is set, nothing was read out by a screen reader, and
  nothing was shown.
- The Result view's practice section now has a line of its own, a polite live region. It says how many tiles are
  assigned and which stage the preview and the videos show ("2 tile(s) assigned. Previewing stage 1 — stripped tiles
  show the picture, with the word covered."), and each change made there ("Stage 1 now shows the word, with the
  picture covered.").
- **Not changed:** the Sync view's line and its words.
- Tests: KD26's expected failure is an ordinary test (`known-defects/result-exports.spec.ts`) and reads more: the line's own words, its role, a change of a stage's look, full support again, and the stages switched off. Deliberate
  breaks caught: 4 of 4.

## Unreleased — A pressed stage, preview or mode button keeps its highlight (KD23)

**Where this comes from:** known defect KD23, found in Release 0.
- The practice stages' buttons (the stage to assign, the stage to preview, what a stripped-back tile shows) lost their
  highlight as soon as they were pressed, on the Sync view and on the Result view. A screen reader was told the right
  button was pressed; the eye was not.
- Each of those buttons draws its whole group again when pressed, with the pressed one highlighted. The handler every
  segmented picker shares then took the highlight off the new buttons and put it on the old one, which was no longer
  on the page. It now leaves the highlight as drawn where the pressed button is no longer in its group.
- **Not changed:** every other segmented picker, and what a press does (the style it sets, its step of Undo).
- Tests: KD23's expected failure is an ordinary test (`known-defects/order-sync-stages.spec.ts`). Deliberate breaks
  caught: 2 of 2.

## Unreleased — The Sync view's loop marks follow the loop (KD17)

**Where this comes from:** known defect KD17, found in Release 0.
- On the Sync view, the strip of tiles marks a round's loop: its first tile, its last, and those between. The marks
  were drawn again only when the loop had both its ends. After a new start alone, or after Clear, the old loop stayed
  marked on the strip while the label beside it said otherwise.
- The marks are now drawn again whenever the label is written, whatever the loop holds.
- Tests: KD17's expected failure is an ordinary test (`known-defects/order-sync-stages.spec.ts`). Deliberate breaks
  caught: 1 of 1 (the mend undone).

## Unreleased — A canon's video keeps the leader's whole ending, and the page says how long a video will be

**Where this comes from:** the owner, 22 December: "Retain the complete leader's ending loop. Make the time and audio
tail explicit. Do not invent audio or silently truncate the performance."
- **What was wrong.** A video ran as long as the song, or a second and a half past the last tile in the order, or a
  second and a half past the last of a canon's *following* voices. The leader was not counted. With "Finish in unison"
  off and an "Ending loop" that the leader repeats more often than the voices behind it, the leader stops last, and
  the video stopped part-way through the leader's last pass. In the reference canon with tiles 9 to 16 as the loop,
  repeated twice, the leader stops at 34 s and the video stopped at 31.5 s.
- **The video now runs to a second and a half after the last voice to stop, the leader included**: 35.5 s there. Every
  video takes its length from the same place, so a Reduced vocal's video, each practice video and each run-through of
  the continuous practice video keep the whole ending too.
- **Nothing is played to fill the time.** The sound is the song as far as it goes, then silence, as it already was
  wherever a video's pictures outlasted its song.
- **The page says it before a video is made.** Under the Quality buttons on the Result view: "Video: 35.5 s", and,
  only where the pictures go on after the sound, "Sound ends at 30 s, then 5.5 s of pictures only." Where the videos
  are not one length each is named ("Full video: 30 s · Backing video: 22 s"): a backing track shorter or longer than
  the full track, one that the check has lined up (its video is as long as the track is once placed), a Reduced
  vocal's (as long as the longer of the two). The two lines are each video button's description, so a screen reader
  reads them with the Full video, Backing video and Reduced vocal video buttons. The second line's tooltip says that
  the preview stops where the sound ends. A video made from a Create page, or from a ready-made activity, is not
  told there: its tracks are that page's own, and the lines stay empty and take no room.
- **The lines take no room.** They sit under the Quality buttons, no wider than them; the bar, the preview and the
  video buttons are where they were, to the pixel, at 1024×768, 1280×720 and 1366×768.
- **Nothing is decoded for it.** A project with one track is told from the song as the app already decoded it for
  its waveform; one with two tracks, from the two as the check of the two already decoded them.
- **Not changed:** any video whose pictures end with its last tile or its following voices (every reference project
  as it comes: no golden frame and no expected sound changed); saved projects (nothing new is saved); the preview.
- **Not mended, under new numbers.** KD132: a round's following voices are not counted in the length, so where the
  song is shorter than the round the video stops before the last voice has finished (the reference round's stops with
  its third voice on tile 14 of 16). The checklist has recorded it since Release 0; by what the owner said of the
  canon it is the same fault. Mending it makes such a round's video longer and changes eight of the round's golden
  frames and its expected sound, so it waits for the owner. KD133: the preview plays the song and stops with it, so
  the part of a video after the sound cannot be previewed.
- Tests: 14 new unit tests (`test/unit/video-length.test.ts`). In `export.spec.ts`, "export length": "canon: the
  leader's ending loop doesn't count, so the video can cut it short" is replaced by "canon: the video keeps the
  leader's whole ending loop, and the page says first how long it will be and where the sound ends"; "micro: the last
  tile in the order sets the length…" also reads the two lines; and nine new tests (the length following the canon's
  settings, Undo and Redo; the lines changing nothing else on the Result view at three sizes of window; a shorter
  backing track; one that starts late; one that starts early, with a Reduced vocal; nothing decoded to tell a length;
  two projects opened one after the other; a Create page's video, of which nothing is said; a project with one
  track). In `known-defects/order-sync-stages.spec.ts`, KD86's test of a leader singing on alone now expects its
  whole ending in the video. In `alignment.spec.ts`, two tests also read the lines: a correction held for other
  tracks does not change what is said, and nothing is said once the two tracks have changed places. In `known-defects/result-exports.spec.ts`: two new
  expected failures, KD132 and KD133. A test's project spec can swap its two tracks (`swapTracks`,
  `test/e2e/support/project.ts`). No golden frame and no expected sound changed. Deliberate breaks caught: 43 of 43
  against the unit tests, 35 of 36 against the length tests in the browser; the one not caught, and what the first
  runs missed, are in `test/README.md`.

## Unreleased — A round's and a canon's lanes: every card one size, and a ring that stands out (KD28)

**Where this comes from:** known defect KD28, and the owner, 22 December: "KD28: consistent card sizing within round
and canon lanes, proportionate spacing, clear focus emphasis and no image distortion."
- **What was wrong.** A round or a canon is drawn in lanes, one a voice, each with a row of tiles on cards in the
  voice's colour. The card being sung was drawn at the style's largest size and the cards either side at smaller
  sizes, each card the shape of its own picture, the nearest ones partly under the card in the middle. With four
  voices in the preview the card being sung was 76 pixels tall and the two to come 49 and 44.
- **Every card in a lane is now one size**, and so in every lane of a frame: as tall as its lane allows (6% clear
  above and below, as before), and never so wide that a card the style asks for is cut by the frame's right edge or
  runs under the lane's label. A card is made for the shape most of the song's tiles are, with the same padding all
  round.
- **The gap between two cards is a fixed share of a card**, 12% of its width, in every frame size and with any number
  of lanes. The style's "Gap between tiles" makes it wider or narrower in proportion; "How many to show ahead" and
  "How many to keep behind" make the cards smaller to fit, not cut off. The three tile sizes (Main, Next and Previous
  tiles) still shape the part of a round or a canon before its lanes appear, which is the conveyor as it was; in the
  lanes only the main tile's size can matter, and only where a lane would allow a larger card than that tile (two
  lanes, with the size below about two thirds).
- **The card being sung is told by its ring**, its stronger colour and its full strength, the others fading as the
  style says, and no longer by its size. So the ring has to be seen: measured against its own lane, the green's stood
  out 2.9 to 1 and the amber's 2.8 to 1, under the 3 to 1 asked of a mark that has to be seen to follow the page
  (WCAG 2.2, 1.4.11). The ring is now its voice's colour made just dark enough to stand out 3 to 1 from its lane (the
  green 4% darker, the amber 8%; the indigo and the red as they were), and lighter instead on a dark background, so
  it holds for any background colour a teacher picks. The voices' colours themselves, their labels and their lanes
  are not changed.
- **No picture is stretched.** A tile of another shape (one whose box was made wider or narrower) is drawn in its own
  shape, as large as the card's inside allows, in the middle of a card the same size as the rest.
- **Not changed:** which tiles a lane shows and when (KD68's ending included); the lanes, their labels and their
  count-ins; every other video style; saved projects (nothing new is saved). The Lanes and Lanes grid styles are
  another piece of work and are not touched.
- **Changed golden frames:** 36 of the 40 round and canon frames (the four frames before the first tile show no card
  and are byte for byte as they were). No other golden frame changed. They reproduce byte for byte
  (`GOLDEN_EXACT=1`, three times over).
- **Still open, under new numbers.** KD130: outside lanes, the highlighted card still follows its picture's shape (the
  second half of KD28 as it was written; the owner's decision was for lanes). KD131: a lane's label is white on its
  voice's colour, 3.9, 3.3 and 3.2 to 1 on the red, the green and the amber, under the 4.5 to 1 that small text needs;
  found while the rings were measured, and left for the owner, since it changes the look of every round and canon
  video.
- Tests: 20 new unit tests (`test/unit/lane-cards.test.ts`). In `known-defects/result-exports.spec.ts`: KD28's lane
  test is an ordinary test and reads more (56 lanes: one size within a lane and from lane to lane, the gaps, the row
  whole, the ring against its lane in the frame's own pixels, every picture's shape); two new tests (the style's gap,
  numbers of cards and tile size; a picture of another shape); KD28's other test is KD130's expected failure; a new
  expected failure for KD131; KD67's test finds the ring by its lane, not by its colour. A test's project spec can
  give a tile another shape (`resize`, `test/e2e/support/project.ts`). 36 golden frames changed (`round/`, `canon/`).
  Deliberate breaks caught: 96 of 96 against the unit tests (96 of 97 at first), 42 of 42 against the lane tests in
  the browser (41 of 42 at first); what each first run missed is in `test/README.md`.

## Unreleased — Whole PDF pages: artwork a PDF keeps outside its page can be used (KD55)

**Where this comes from:** known defect KD55; `docs/delivery-plan.md`, "Whole PDF pages (KD55)"; the feasibility check
of 18 December (`docs/verification/whole-page-feasibility.md`), which put three ways to the owner; and the owner,
22 December: "KD55: choose option 1 using reliable PDF page geometry. Offer recovery beyond the displayed crop where the
source contains recoverable artwork. Preserve the original and report limitations honestly."
- **What was wrong.** A PDF page has a page area, the part a viewer shows, and See Song read that and nothing else. A
  board saved with its edges cut too tightly still holds the outer tiles in the file, but they came into the project
  cut, with no way to get them back.
- **Now a PDF chosen as the board is looked round**, page by page, for artwork outside the page it shows. The
  Songboard card says what was found, every time, in a few words on its own line: "PDF Loaded. Nothing is cut off."
  or "PDF Loaded. Part is cut off." Nothing on the Upload view moves to make room for it: a longer sentence there
  took the room of the file's own row, with its name and the button that removes it.
- **Where part is cut off, Start Project asks** "Which should the project use?", with both pages drawn side by side:
  "The page as the PDF shows it" and "The whole sheet", which says how much more it takes in on each side, in
  millimetres, and has the page's own edge marked on it. "Not now" and Escape start nothing. The first is the one a
  key press gives, and makes exactly the project the app always made.
- **The whole sheet** is the page read as far as the artwork goes on each side, with 6 points of clear paper. Every
  tile is then whole, on pages turned a quarter or a half and on pages that do not begin at the sheet's corner. A tile
  drawn again for a large video is drawn from the wider page.
- **The choice is kept with the project** (`pages[].source.pageBox`, format 0.2.4; `docs/project-format.md`, section
  2.11): saved, packaged and opened again, the page is the same picture, and nothing is asked twice. A project with
  no such page is written exactly as before.
- **The PDF is only ever read.** A package holds it byte for byte as it was given.
- **Not changed:** every existing project, and every project made from a PDF with nothing outside its pages or with
  the page as the PDF shows it. No golden frame changed.
- **What it cannot do, and says:** it does not know how big the sheet was, so it offers as far as the artwork and no
  further; it reads whatever the file draws outside the page, a printer's marks or a background that runs off the page
  as much as a tile, which is why both pages are shown first; it looks as far as the page's longer side, and says
  when the artwork runs on past that; a sheet that would be more than 16 million pixels is not offered, and Start
  Project then says "The whole sheet is too large to use" and offers the page as the PDF shows it; one answer is for
  every page of the PDF; and a project already made keeps the page it has.
- **Older versions of See Song:** given a whole-sheet project and its PDF, the version in use today says that the
  pictures could not be drawn because the file's size differs from the project's, and shows none; never a picture from
  the wrong place. To make sure of that, a wider page is always at least a point wider on each side. If that version
  saves the project again, the record of how the page was read is lost, and the pictures cannot be put back from the
  PDF afterwards.
- Tests: 50 new unit tests (`test/unit/page-box.test.ts` 18, `test/unit/pdf-sheet.test.ts` 27,
  `test/unit/pdf-reader.test.ts` 5 more). 62 more browser tests: `test/e2e/whole-sheet.spec.ts` 21 new;
  `test/e2e/pdf-whole-sheet.spec.ts` 25 more (what looking finds on each of sixteen fixtures and three ordinary
  boards); `test/e2e/pdf-reader.spec.ts` 14 more and the migration tests 2 more, from seven new generated fixtures
  and the one committed 0.2.4 file. Changed: KD55's own test in `known-defects/upload-define.spec.ts` is an ordinary
  test and expects the whole sheet; one expectation in `characterisation/c02-upload.spec.ts` (the card's line reads
  "PDF Loaded. Nothing is cut off." once the PDF has been looked round); two unit tests that counted the page-area
  fixtures, and one that read one page of each; `test/compat-refs.json` lists the one field an older build drops.
  Deliberate breaks caught: 114 of 114 against the unit tests (106 of 110 at first), 51 of 53 against the browser
  tests (43 of 46 at first); the two not caught are named in `test/README.md`, with why.

## Unreleased — The Delete tool beside the board stays a picture with its word (KD110)

**Where this comes from:** known defect KD110. It was found by the work on the Create pages' layout, where the first
card placed shows it, and is recorded there: its row in the register and its expected-fail test are in that work's pull
request, which is not on `main` yet. The fault is in See Song's own drawing, and shows on See Song's Refine Grid view
as well.
- **The Delete tool** is a picture of a bin with the word "Delete" under it, like the other tools beside the board.
  **What was wrong:** the first time a tile was selected the page wrote "Delete Selected (1)" as the tool's whole
  content. The picture and the word went, the three words did not fit in the card, and the tool stayed so for the rest
  of the visit, whether anything was selected or not.
- **Now** the tool is never rewritten. How many tiles it would take is said in its name, out of sight: "Delete 2
  selected" to a screen reader, and "Delete" with nothing selected. Its hint is unchanged.
- **What is given up:** no count is in sight. The selected tiles are marked on the page, as they always were. A count
  on the card itself would be something new on a card, and is left for the sheet of buttons.
- **Not changed:** what Delete does, its keys, when it can be pressed, and the page's markup.
- Tests: 12 expectations changed in what they expect, in 4 files (`characterisation/c04-detection.spec.ts`,
  `characterisation/c05-define.spec.ts`, `known-defects/project-undo-settings.spec.ts`, `open-project.spec.ts`): they
  read the count from the tool's words, so "Delete Selected (2)" is "Delete 2 selected" and "Delete Selected" is
  "Delete". New: 1 in `characterisation/c05-define.spec.ts`, which reads the tool's picture, its word and where the
  word is, its size and its name with one tile selected, with several, with a colour's worth, after the page is
  turned and after Delete is pressed. 8 of 8 deliberate breaks of the change were caught (6 of 7 at first: the words
  of the name running together was not read). It carries no `@KD110` tag, because the register on `main` has no such
  row yet.
- **When this meets the Create pages' layout:** on a copy of that work's branch with this change, its expected-fail
  test for KD110 passes, and the other 74 tests of its layout, place and kinds files pass. The mark on that one test
  comes off then, and its row becomes "fixed (pending release)".

## Unreleased — Named versions: Full, Reduced vocal and Backing only

**Where this comes from:** `docs/delivery-plan.md`, "The next teaching feature: named versions of the same song": "the
same pictures and cue times with the vocals changed (a reduced vocal lead, or the backing only), without cloning or
retiming the project"; `docs/plan.md`, "Voice blend"; the owner, 22 December: "Follow with track alignment, then Full,
Reduced vocal and Backing only versions. Reduced vocal must use compatible recording material, not a blend of unrelated
tracks." It rests on the entry below: a mix of two tracks is only "the singing, quieter" where the two are one
recording, lined up.
- **A project with a full and a backing track can have a third video, the Reduced vocal:** the same pictures at the
  same times as the Full and Backing videos, with the singing quieter. "Reduced vocal…" is on the line about the two
  tracks, under the preview, beside "Check by ear…". Its panel makes the version, sets how loud the singing is (5% to
  95% of its own level, by fives; it begins at 50%), plays eight seconds of it from where the preview is, and downloads
  its video.
- **The sound is the plan's blend:** level × full track + (1 − level) × gain × backing track, where the gain is the
  level the alignment check measured. Where the full track is the backing track with singing over it, that is the band
  exactly as loud as it was and the singing at the chosen share of its level.
- **The Full and Backing videos are exactly as they were.** Neither passes through the mix: each is its one track,
  and its sound is, sample for sample, what it was before there were versions.
- **Each file's name says which version it is:** `…_full`, `…_backing`, and `…_reduced_vocal_35` for a Reduced vocal
  with the singing at 35%.
- **It is made only of two tracks that may be mixed, and otherwise refused with the reason.** They may when the check
  of the two tracks held calls them one recording, they line up as the Backing video plays them (the check found them
  so, or a correction is accepted, or a teacher has listened and ticked that they do), and the check is at least fairly
  sure or a teacher has ticked. Refused, each in its own words: two tracks still being compared; two that could not be
  compared; a backing track that is another recording; one with a part missing; one that is late or slow and not yet
  lined up; and a pair the check is not sure of that nobody has listened to. A teacher's tick never makes one
  recording of two the check calls different. A project with one track has no such button.
- **For the mix the backing track is read where the check measured it, to the sample**, which is not always where the
  Backing video plays it. The check calls two tracks within two thousandths of a second "lined up" and moves nothing,
  which no video shows. But two copies of one band a thousandth of a second apart, added together, cancel at 500 Hz
  and at every odd multiple of it: the band sounds hollow. Measured on a generated song, the check places a track to
  about four millionths of a second. Only where a teacher has put the backing track somewhere else by ear (more than
  two thousandths of a second from the check's place) does the mix read it there, and the panel then says that the mix
  rests on an ear.
- **A version exists only once the teacher makes it**, and nothing about one is kept until then: opening the panel and
  shutting it changes nothing. Making it, each change of its level, and removing it are each one step of Undo.
- **Saved format 0.2.3** (`docs/project-format.md`, section 2.10): `versions.reducedVocal.voice`, the level. Only a
  project that holds a Reduced vocal is written as 0.2.3; one that holds a track correction and no Reduced vocal is
  still 0.2.2, and every other project is still 0.2.1, exactly as before. Whether the two tracks may be mixed is not
  kept: it is found again from the tracks each time, so a file cannot say that two recordings belong together.
- **A build without this opens the file.** It says the file is from a newer version and has a section it does not
  know, and, if it saves again, leaves `versions` out; the Full and Backing videos are as they were.
  `test/compat-refs.json` lists that loss, and `test/fixtures/formats/0.2.3/` has a file with a correction and a
  Reduced vocal for every older build to open.
- **A board made from cards has none.** Its Full and Backing videos are as they were; it has no line about its tracks
  and so no button. A `versions` section in such a board's file is left out and said.
- **Not in this change:** a Reduced vocal of the practice (stage) videos or of the one continuous video, which stay
  Full; more than one Reduced vocal in a project; the preview itself playing a version (the panel's eight seconds are
  the way to hear it).
- Tests: none changed in what it expects. `test/unit/project-alignment.test.ts` names 0.2.2 by its own constant now
  that the newest format is 0.2.3. New: `test/unit/versions.test.ts` (32: the mix, when two tracks may be
  mixed and each refusal's words, where the backing track is read, names, the panel's words, the mix as a recording,
  and from the check to the mix on a generated song); `test/unit/project-versions.test.ts` (15: the saved
  record); 1 more in `test/unit/export-failure.test.ts` (the refusal as an export tells it); `test/e2e/versions.spec.ts`
  (12 browser tests); 2 more round trips in `test/e2e/migration.spec.ts` for the 0.2.3 file. Broken on purpose, one
  line at a time: 101 of 101 breaks of the saved record, the mix, its rule, its words and the recording are caught by
  the unit tests (96 at first), and 68 of 68 of the page's code and the panel by the browser tests (63 of 70 at first).
  `test/README.md` has what the first runs missed and what each led to. Test hooks `getVersions`, `getSongVersions`,
  `getVersionsHear` and `getReducedSound` are new. With this change: the unit suite, 66 files and 1,627 tests; the
  Chromium suite but for the slow tests, 855; the older-builds check, four builds with 27 tests each.

## Unreleased — Track alignment in the app: the check, the correction, the panel and the Backing video

**Where this comes from:** `docs/plan.md`, "Alignment check: F2 extended (requirement 3)", Release 1b's commits 3 and 4
and its acceptance rows 1b.8 to 1b.10; the owner, 22 December: "Follow with track alignment". The cue times are tapped
to the Full track, and the Backing video plays the backing track to the same cues, which is right only if the two
recordings line up. The entry below gave the measure; this puts it in the app.
- **The Result view has one more line, for a project with a full and a backing track of the teacher's own.** Under the
  picture-timing slider it says what the check found: the backing track "lines up with the full track", "is 350 ms
  behind the full track, all the way through", "runs 0.03% slower than the full track: it is in step at the start and
  54 ms behind at the end", or that part of it does not match, or that it does not sound like the same recording. The
  two tracks are compared when the view opens, once for each pair: decoded on the page and measured in a Worker, so the
  page goes on answering (about two seconds for a three-minute pair).
- **Nothing changes a Backing video until a correction is accepted** (row 1b.8).
  - *A project opened from a file:* the check reports, and the line offers "Line it up" where the check is sure (a
    confidence of 0.8 and over) or fairly sure (0.5 and over). Nothing is applied until the teacher presses it.
  - *A project just made here from its files:* where the check is sure, the correction is applied by itself, as the
    plan sets. The line says so ("The backing track did not line up with the full track, so in the Backing video it is
    moved 350 ms earlier."), with an Undo of its own, and the app's Undo takes it back too. A result the check is only
    fairly sure of is offered, not applied. It is applied while the teacher is on the Result view: one that arrives
    after they have gone back to another view waits until they return, so no step of Undo is made under a recording.
  - *Never applied, and never offered:* a result the check is not sure of, a backing track with a part missing (its
    place in the song is given), and a backing track that is not the same recording.
  - *No line at all:* a project with one track, and a board made from cards, whose tracks the app makes itself.
- **"Check by ear…" opens a panel** with the result, how sure the check is, and any stretch that does not line up. In
  it the teacher can move the backing track earlier or later by 1, 10 or 100 ms a press, type a change of speed in
  parts per million (from -5000 to 5000, half a percent), go back to what the check found, or to not moved, and listen
  to four seconds of the two tracks from a place of their choosing: both together, half and half, or either alone.
  What is changed there is a working copy, which is what the listening plays. The Backing video changes on "Use this
  in the Backing video", or on the tick "I have listened, and the two tracks line up". **Each of those is one step of
  Undo**; Undo and Redo put a correction back as they put back any setting. While the panel is open it has the keys,
  as the page's other dialogs have: Undo's key reaches nothing behind it.
- **The Backing video, with a correction, plays the backing track where the full track is** (row 1b.9). With no change
  of speed the track is moved by whole samples, so every sample is as it was. With one, each sample is worked out
  between the recording's own samples by the app's own arithmetic (`src/audio/align-apply.ts`: a windowed sinc over 32
  samples), a few seconds at a time so the page is not held up. Both ways a video is made, frame by frame and recorded
  as it plays, use that one corrected track. The Full video, the pictures and the cue times are not touched.
- **Where this differs from the plan's wording, and why.** The plan has Release 1b change the speed with the browser's
  own player (`playbackRate`) and bring in "its own deterministic resampler" in Release 3a. The resampler is here now. A
  browser's speed change reads between two samples in a straight line, which dulls the top of a recording by an amount
  that comes and goes as the two tracks slide past each other; and with the app's own arithmetic the corrected track is
  the same in every browser, and the panel's four seconds are exactly what the video will hold.
- **Saved: `timing.alignment`, format 0.2.2** (`docs/project-format.md`, section 2.9): the offset, the change of
  speed, what the check said of the pair, whose numbers they are, whether a teacher has listened, and the two tracks it
  was made for, by content. **Only a project that holds a correction is written as 0.2.2. Every other project is
  written as 0.2.1, exactly as before**, so nothing changes for a project without one, or for a board made from cards.
  A correction holds for the two tracks it names and no others: with either replaced, or the two swapped, it is not
  used and not saved; swapping the two cards clears it. A record a file holds that cannot be read whole is left out and
  said, never half used.
- **Older builds** (`npm run compat-check`): a build from before 0.2.2 opens a 0.2.2 file, says it is from a newer
  version and has a section it does not know (`timing`), and, saved again there, drops `timing` and rewrites `version`.
  Its Backing video then plays the backing track as its file has it. `test/compat-refs.json` lists that loss, and the
  build in use when 0.2.2 was introduced. That build is the first on the list from after the package, so the check's
  package clause now has two forms (`bench/compat-check.spec.ts`): a build from before the package must say it cannot
  read one and change nothing, as before; one from after it must open it and show the project inside.
- **What a teacher will notice that was not asked for by name:** in a short window the preview is smaller by the
  height of the new line, for a project with two tracks. And a project just made with a backing track the check is
  sure is out of line now gets a Backing video that differs from before: moved, said, and undone by one press.
- **Not done, or short of proof** (`test/README.md`, "Track alignment", has each with its numbers):
  - the measure's known limits stand, and one now has a consequence: the generated pair that is given a confident wrong
    lag would have that lag applied to a project just made, said in the line and undone by one press;
  - recorded as it plays, the corrected Backing video is shown to be moved (within 30 ms, the recorder's own start);
    the millisecond of row 1b.9 is shown on the frame-by-frame path;
  - the two cards cannot be reached with a project open, so the test of "swapping clears the correction" presses them
    where they are, which shows the rule and not a road a teacher can take today;
  - the listening loop's test reads what is being played (which four seconds, at what share, and that the player is
    running), not the loudspeaker; no person has listened to it, on any device;
  - the panel has not been tried with a screen reader, on a phone or tablet, or in Safari or Firefox;
  - equipment latency and the timing clip (Release 1b's commits 1 and 2) are not part of this work.
- Tests: none changed in what it expects. `test/e2e/support/project.ts`: a project built by a test now waits for the
  check of its two tracks to answer before the test begins, so none of it runs under what a test does or times. New:
  `test/unit/project-alignment.test.ts` (39: the saved field, what is left out, the version
  each project is written as, from the running app to the file), `align-apply.test.ts` (20: the corrected track),
  `align-words.test.ts` (18: every sentence the line and the panel can show, and which result is applied or offered),
  4 more in `align-worker.test.ts` (14 now: the corrected recording made a few seconds at a time);
  `test/e2e/alignment.spec.ts` (11, of which 2 are slow: rows 1b.8 to 1b.10 in the built app); the committed file
  `test/fixtures/formats/0.2.2/basic-late.json`, which the migration suite opens, saves and compares as it does every
  other (2 more tests there). Test hooks `getAlignment`, `getAlignLoop`, `alignRefresh` and `alignRecheck` are new, and
  `getTiming` gives the correction where the project holds one. Deliberate breaks, one line at a time: 84 of 84 of the
  saved field, the corrected track, the words and the corrected recording are caught, and 52 of 52 of the page's own
  code and the panel (`test/README.md` has what the first runs missed, 6 and 4, and what each led to).

## Unreleased — Swapping the two songs' cards moves their names with them (KD02)

**Where this comes from:** known defect KD02, and `docs/plan.md`, Release 1b, commit 4f.
- **On the first view, with both songs chosen**, choosing the Full card and then the Backing card swaps the two songs.
  The line on each card changed, but the list of file names under each card did not: each name stayed under the card
  it had left, and the × beside it removed the other song. A swap now draws both lists again, so each name stands under
  its own card and its × removes that song.
- Nothing else about the cards changes: which song a name with "backing" or "full" in it goes to, the swap itself, and
  when Create is offered.
- Tests: none changed in what it expects. `known-defects/upload-define.spec.ts`: KD02's test (1) is a normal test now,
  and also checks the line on each card, a swap back, and that neither card is left chosen. 3 of 3 deliberate breaks of
  the change were caught.

## Unreleased — The timing slider says which way it moves the pictures (KD24, KD25)

**Where this comes from:** known defects KD24 and KD25, and `docs/plan.md`, Release 1b, commit 1f ("its label says
which way the pictures move, and undo, redo and loading now move the control").
- **The Result view's timing slider** was headed "Global Timing Correction (Sync Offset)", with its low end marked
  Earlier and its high end Later, and did the opposite: towards Later, every picture came earlier than its tap. **What
  it does is unchanged, and so is the value saved** (`latencyOffset`, positive for earlier), so no project's preview or
  video changes. What it says is put right:
  - its ends read Later (the low end) and Earlier (the high end);
  - it is headed "Picture timing", and says how far and which way: "0.00 s (with the music)", "0.25 s earlier than the
    music", "0.30 s later than the music". The number shown is how far, without a sign: the words carry the direction.
    In a short window the ends under the slider are not shown, so these words are all that says which way;
  - a screen reader reads the slider as those words ("0.25 seconds earlier than the music"), where it read a number of
    milliseconds;
  - the note under it says what it moves: every picture, in the preview and in the videos.
- **Undo, Redo and opening a project** set the words and what the slider is read as, with the slider and its number
  (which they have set since KD73).
- **Not done here**: the plan's new name for the saved value (anticipation), and equipment latency.
- Tests: 1 changed in what it expects, `characterisation/c10-result.spec.ts` (the order of the ends; the direction,
  which was left out as a known defect, is now asserted; the words; a correction of -0.3 s is shown as "0.30 s later",
  where it was "-0.30"). 2 in `known-defects/result-exports.spec.ts`, KD24's and KD25's, are normal tests now. KD25's
  steps are rewritten: the slider has had undo steps of its own since KD72 and KD73, which the steps recorded did not
  expect, and that alone had kept the test failing. 8 of 8 deliberate breaks of the change were caught.

## Unreleased — Track alignment: the engine that measures a backing track against its full track, and its Worker

**Where this comes from:** `docs/plan.md`, "Alignment check: F2 extended (requirement 3)" and Release 1b's acceptance
rows 1b.6 to 1b.10. A project's cue times are tapped against the Full track; the Backing video, and any blend of the
two tracks, plays the backing track at those times, so the two recordings have to line up. This is the first part of
that work: the engine, and the Worker it runs in. Nothing a teacher sees calls it yet, so nothing a teacher sees,
saves or exports has changed.
- **New: `src/audio/align.ts`**, a pure module (samples in, numbers out; no page, no audio context, nothing left to
  chance). `checkAlignment` takes two decoded recordings and says whether the backing track is lined up (`aligned`),
  early or late by the same amount throughout (`offset`), slow or fast as well (`drift`), lined up only in part
  (`partial`, with the stretches that are not: a section the backing track lacks, one it has and the song does not, or
  a part of the song the backing recording does not reach) or not the same recording as far as can be told
  (`incompatible`, with why). It gives the offset, the drift in parts per million, the residual, the level between the
  two, a confidence from 0 to 1 with what it is made of, and every window it read. `adviceFor` turns that into the
  plan's rule: nothing to apply where the tracks are lined up; applied from a confidence of 0.8; suggested from 0.5;
  never under that, and never for a partial or an incompatible result.
- **The plan's numbers are kept exactly**: lined up within 2 ms, 20 ppm and a 2 ms residual; incompatible under a
  median peak of 0.3 or over a 20 ms residual; drift corrected up to 0.5%; 10 s windows every 5 s, 2 s excerpts read by
  phase-weighted cross-correlation, a Theil-Sen line through the windows.
- **Where it goes further than the plan's steps.** The plan's steps alone gave wrong answers on the generated songs,
  which repeat exactly (a click every half second, the chords every eight), and on a song with a quiet stretch, so:
  - a window's lag by its envelopes counts for a little less the further it is from where it was expected, so a beat
    along is not taken for in place;
  - the line is fitted to the windows that agree with one another, each counted by its peak, so a song with a section
    missing (two lines) or a few chance matches does not pull it;
  - a drifting track is read again at the drift found, so its peaks are as sharp as a steady one's;
  - other rough lags are tried against the first by how alike the waveforms are along each: those nearly as strong,
    since a drift smears the strongest into several, and every other one where the backing track accounts for little
    of the full track, since a song whose bars are all alike matches itself a beat, a bar or a verse along;
  - a second lag is looked for where the first leaves the song bare, which is how a missing or an extra section is
    found and its place given;
  - **silence in the backing track is nothing to compare, and is not a mismatch.** Where the voice sings alone before
    the band comes in, or the band rests while the voice goes on, those windows are left out and the pair is still a
    pair. Only a part of the song the backing recording does not reach at all is given as unmatched;
  - the confidence has a fourth part, `accounted`: how much of the full track the backing track accounts for where it
    accounts for the most. Without it, two different songs over one drum track read as a confident match.
- **New: `src/runtime/align.ts` and its Worker** (`align-worker.ts`). The check takes a second or two over a whole
  song, so it is made off the page's thread: each recording is mixed to one channel on the page, a copy is handed to a
  Worker for good (the recording the page plays from stays whole), and the Worker answers with the result or with why
  there is none. A check can be given up, which stops the Worker. One Worker serves one check and is then let go. Only
  the test hook starts it so far (`alignSongs`), so the built app is unchanged.
- **Row 1b.7 is measured**: the check on the three-minute fixture pair, decoded at 48 kHz and handed over as two
  channels each, takes 1.93 s in the Worker in Chromium (the median of three runs: 1.93, 1.86 and 2.31 s), against the
  row's 3 s, on a machine of the bench machine's description (a 2.10 GHz Xeon, 4 cores). A timer on the page turned
  172 to 208 times in each run, so the page went on answering. `npm run bench` now records it as `align-check-stereo`.
- **Not in this change**: the panel, the saved field, applying a correction to a Backing export, and known defects
  KD02, KD24 and KD25. They are the three entries above.
- **Known limits, each measured** (`test/README.md`, "Track alignment"). The ones that matter most: the 0.3 peak
  threshold has not been set on real recordings; a drift near the 0.5% limit is followed through about a minute of
  song and not through a longer one, which then reads incompatible (nothing is applied, but the plan gives 0.5% as
  correctable); a full track with loud regular hits of its own that the backing track lacks can be given a confident
  wrong lag; two songs over one drum track are called lined up, and only their low confidence stops a correction.
- Tests: none changed. New: `test/unit/align.test.ts` (65 tests: the parts, then row 1b.6 on the generated songs),
  `align-pairs.test.ts` (37: pairs made in the test) and `align-strangers.test.ts` (10: recordings that are not a pair,
  or too poor to tell), with the helper `align-songs.ts`; `align-worker.test.ts` (10: what is handed to the Worker and
  what comes back, with a stand-in for it); `test/e2e/align-worker.spec.ts` (3: the real Worker in the built app); and
  the measure `align-check-stereo` in `bench/bench.spec.ts`. Row 1b.6 passes on every clause, and row 1b.7 as above. Of
  81 deliberate one-line breaks of the engine, the tests catch 80; the one they do not is named in `test/README.md`
  with why.

## Unreleased — See Song: a tune written on the stave in lanes (Lanes, Lanes grid)

**Where this comes from:** the owner asked for the whole app to be audited and a route worked out to one app whose
sections work towards one thing, each still standing alone (21 December 2026; `docs/cohesion.md`). The first thing on
the route, which the owner chose, is one tune shown by three sections at once, as one video made of several. The owner
chose both layouts, rows and a grid, and that a bell shows its note's scale point in the tune's own key ("do is just
scale point 1, never only C"). The owner marked the first drawing incorrect (21 December 2026): its cards were spaced by
their own width and the stave by its beats, so only the card sounding stood over its note. Every card now stands in its
own beat's column.
- **Two new styles for a tune written on the stave in Notation's Create**, on the Result view after Follow the sheet:
  - **Lanes**: three rows, Rhythm's syllable cards over Notation's stave over Pitch's bells. Each card stands in the
    column of its own beat, over or under its note, as syllables and solfa are written under a stave; the columns run
    straight down all three rows.
  - **Lanes grid**: the same three lanes in a 2 x 2 grid, each in its own square, a beat's column in the same place in
    every square; the fourth square names the tune, its time and its key.
  - **A page of whole bars**: two bars of 4/4 or 3/4, or four of 2/4, in one line in the rows and two lines in each
    square of the grid, so the grid's cards are as big as the rows'. Nothing slides: the page turns at a bar line.
  - **The beat now is lit in its column in every lane**, in the yellow the stave's box is lit in and at its size (with
    Bell colours on, pale in a gold frame, as the sheet lights it). The card sounding is ringed, the cards already sung
    are faded and those to come are clear. Nothing is lit or ringed in the count-in, and the last beat holds to the end.
  - Each lane is labelled with its section's picture and name in a dark pill, the same in both styles; in the rows the
    pills stand in a column at the left, as wide as Notation's, and the lanes start after it. The name is centred on
    the pill by the height of its own letters, so it stands in the middle at every size.
- **The stave** is drawn from the tune with Notation's own drawing, at the lanes' spacing, so its beat boxes are the
  lanes' columns (`layoutOf` takes the shape of its lines; the board's own page is drawn as before).
- **The cards** (`src/teach/lanes.ts`), from the board's music, never from its cues:
  - Rhythm: a note of 1 beat is ta, of 2 ta-a, of 4 ta-a-a-a, and of 3 ta-a tied to ta (a minim tied to a crotchet, as
    the owner said; there is no 3-beat card). A note held over a bar line is split there and its two cards tied, the tie
    drawn as a slur under them. A silent beat is one Shh card.
  - Pitch: one bell a note, by its scale point in the tune's key, wherever the note lies: in G, G is do and the F sharp
    below it ti; middle C in G is fa, not do. The crowned high do only for a do an octave above the lowest do the stave
    shows in its key, so only in C. Each bell is its scale point's colour; with Bell colours on, the note heads on the
    stave are the same colours.
  - A held card shows its length as a soft bar along the beats it is held through, as the stave shows a held note. A
    bell also has in its corner the beats it is held on its line, as Create's video draws it; a Shh has none.
  - A card held over the end of a line or a page is drawn again at the start of the next, tied, as a note is written
    again after a line's end.
- **A stage of the scaffold** hides what it hides on the sheet: a hidden beat's box on the stave, and the card in that
  beat's column in each card lane (the card that starts there, or is drawn again there after a line's end), with the
  sheet's mask for that beat: all of the card's picture, a faded card as fully as the card sounding.
- **The pictures** of the cards and of the three sections are loaded once, as the lanes are first drawn, and an export
  waits for them before its first frame. One that cannot be loaded leaves its card white in the preview and is tried
  again before each export.
- **Offered only where it can be shown**: on a tune written on the stave, while its cues are as Notation made them (one
  a beat, in order, each on its beat's box). A cue changed in See Song takes the lanes away and a note says why and what
  to do; Undo brings them back. A board of cards is not offered them.
- **The style panel**: on a tune written on the stave, the styles it can be shown in come first, so Lanes and Lanes grid
  are in sight as the group opens (at 1366 x 650 and 1280 x 720 they had been below the panel's fold), and the styles
  not offered come after them. Tab moves through the styles offered in the order they are seen (a style not offered
  takes no focus); a screen reader reads all eight in the page's order, the lanes last.
- **Saved and opened**: the style is saved as `lanes` or `lanesGrid`; the format is unchanged (0.2.1). Saved in lanes, a
  tune whose cues were changed (in a project file, a cue moved off its beat's box too) opens as its sheet and a board of
  cards on the conveyor, and the load report says why. A build without the lanes opens a tune saved in them as its sheet
  and says the style is not one it has (`docs/project-format.md`).
- **Not changed**: a new video still opens as its sheet; nothing in the saved music changes; every other board, style
  and video is drawn as before (the golden frames of the six other styles, the sheet's included, are unchanged byte for
  byte).
- Tests whose expectations changed: `notation-make.spec.ts` (a tune written on the stave is shown as its sheet or in
  lanes, not its sheet only; a board of stave cards keeps every style but the lanes, which it is not shown). New:
  `test/unit/lanes.test.ts`, `lanes-layout.test.ts` and `lanes-draw.test.ts`; in `stave-board.test.ts` and
  `stave-page.test.ts`, a page cut into other lines, as the lanes cut it; in `project-model.test.ts`, the lanes kept and
  saved with the sheet flag; `test/e2e/notation-lanes.spec.ts` (13 tests), with `test/e2e/support/stave.ts`; and golden
  frames of both layouts (`test/e2e/__goldens__/golden.spec.ts/lanes/`, 22 PNGs).

## Unreleased — The style controls show the style of the project that opens, and of an Undo, on every view (KD99)

**Where this comes from:** the audit for one app (`docs/cohesion.md`, V3). A tune written on the stave hid the fault by
being its sheet only; the lanes make its style a real choice, so it was fixed before them.
- **A project opened on the Sync view** no longer takes the last project's style at the first stage picked. Opening a
  project replaced its style but left the Result view's style controls showing the last project's, and a stage picked
  on the Sync view reads every style control: so the project took the last one's presentation, background colour and
  number of tiles shown. The controls now show the style of the project that opens, whatever view it opens on. A
  canon's entries stay as the file has them, as before: only the Result view, and a change to a style control, fit
  them to the tiles.
- **An Undo or Redo on the Sync view** had the same fault: the next stage picked put back the style it had taken away.
  The controls now show the style it puts back.
- Tests: the two KD99 tests in `known-defects/order-sync-stages.spec.ts`, recorded failing, are normal tests now, and the
  register row in `test/README.md` says fixed (pending release). The first also checks that a canon's entries stay as
  saved when the project opens and after an Undo.

## Unreleased — Notation's Create: rests grouped by the bar's strong beats

**Where this comes from:** the owner's picture of a bar of 2/4, of 3/4 and of 4/4, each one whole-bar rest, with the
beats of each and its pulse (strong, weak; strong, weak, weak; strong, weak, medium, weak) (21 December 2026). Printed
music writes the silent beats of a bar by its strong beats, and the stave wrote a crotchet rest for each.
- **A bar with no note in it is one whole-bar rest**, in 2/4 and 3/4 as in 4/4: a block hung from the fourth line in the
  middle of the bar. A bar left empty before a note is one, and so is a bar begun with Rest.
- **Two silent beats are one minim rest only from a strong beat**: beat 1 of 3/4 or 4/4, or beat 3 of 4/4 (its medium
  beat). It is a block sitting on the middle line, in its first box, as a minim is. So a crotchet written on beat 1 of
  4/4 is followed by a crotchet rest and a minim rest. A minim rest never crosses the middle of a bar of 4/4: silent
  beats 2 and 3 are two crotchet rests, and three silent beats are a minim rest on beats 1 and 2 and a crotchet rest on
  beat 3, or a crotchet rest on beat 2 and a minim rest on beats 3 and 4. In 3/4, silent beats 2 and 3 are two crotchet
  rests.
- **Any other silent beat is a crotchet rest**, as before.
- **Only the drawing changes**: on the board, in its PDF and in the pictures of its video. Each silent beat is still a
  rest of one beat in the tune's music, so what is saved, heard, said ("a rest") and shown in Practise the rhythm is as
  it was. The video still lights a box a beat, so a whole-bar rest or a minim rest is lit over the boxes it is silent
  for, a beat at a time, and the box of a minim rest's second beat is lit with no rest in it.
- Tests whose expectations changed: `test/unit/stave-page.test.ts` (the rests' kinds and places, each painted in its
  own shape) and `notation-make.spec.ts` (the rests read from the board's pixels by their shapes). New: in
  `test/unit/stave-board.test.ts`, `restsOf` in each time, against the rule for every bar of crotchets and silences, a
  rest written there and a box left empty alike; in `stave-page.test.ts`, the shapes of the minim and whole-bar rests,
  and every kind of rest inside its line's band and its boxes.

## Unreleased — Notation's Create: the rests that fill the last bar are heard and lit

**Where this comes from:** the owner asked that once a note is written in a bar, the rest of the bar is rests (21
December 2026). Drawn alone, those rests would be the only ones on the board that the video, the beat and Practise the
rhythm left out, and a rest written at the end of a bar would look the same as one of them but play differently. So
they are part of the tune's music too.
- **In the video.** It lights each of them in turn, as it lights a rest written in the bar, and ends with the last bar,
  not on the last note. The beat goes on through them, in the Backing track and in the Full track when it has the beat.
  A tune that ends inside a bar now lasts to the end of that bar: up to 3 beats longer in 4/4.
- **In Practise the rhythm.** The last bar is whole: its rests are beats of it, silent and shown as rests, as the stave
  draws them. A tune is never shorter than a bar now, so under a count-in of one bar it is counted in by clicks, not
  knocks; under a longer one (2/4 starts with four beats, two bars) a tune of one bar is still knocked in.
- **Saved and opened.** The board's music keeps them, each a rest of one beat, so a rest written at the end of a bar is
  the same music as none. A board opens again with the blue box after its last note, as it was written. A board saved
  before this keeps its music as it was until it is made again; its video then has them too.
- **The limit.** A tune can have up to 64 notes and rests, and these rests count, as every rest on the stave does; the
  message says so. So in 3/4 a tune can have 63 crotchets, not 64: a 64th starts bar 22, and the two rests that fill it
  make 66. At the limit, taking out a long last note can be refused, as its beats become rests that fill its bar. A
  board saved before this with 62 to 64 notes and rests that ends inside a bar cannot be put on the stave: it opens as
  it was made, and the stave says its tune cannot be written there. How long a tune can last is unchanged (192 beats is
  whole bars of each time), but a tune too long is now said in beats to the end of its last bar.
- Tests whose expectations changed: `test/unit/stave-board.test.ts`, `stave-editor.test.ts`, `compile-stave.test.ts`
  and `rhythm-practice.test.ts` (the music, cues, timings, counts and messages with the last bar whole;
  `compile-stave.test.ts` now lists the tracks in the order of their ids, as every project does, where it had relied on
  the order their hashes happened to fall in), `notation-make.spec.ts` (the music and timings of each board made) and
  `rhythm-practice.spec.ts` (the last bar whole; the tune knocked in is a bar of 2/4). New: a tune opening again without
  the rests that only fill its bar, the same music either way; the 3/4 limit and the long last note at the limit; the
  beat through the rests; a board saved before this opening the same and made again with them; and F heard in the video
  where a rest was.

## Unreleased — Notation's Create: rests fill the bar a note is written in

**Where this comes from:** the owner asked that once a note is written in a bar, the rest of the bar is rests, fewer as
notes fill it (21 December 2026), as written music shows a bar.
- **A bar is whole once a note is in it.** As soon as a note, or a rest, is written in a bar, each beat of that bar after
  the tune's end is a rest, as a box left empty before a note already was (how the stave groups them is in "rests
  grouped by the bar's strong beats", above). There are fewer as notes fill the bar, and none once it is full. The bars
  after it stay empty, ready for the next notes: a bar nothing is written in has no rests. The board on screen, its PDF
  and the pictures of its video are drawn the same way.
- **Read out.** When the blue box moves to a box the board draws a rest in, it is said to be "a rest", and Delete there
  says "Bar 1, beat 3 is a rest already." A box in an empty bar is still "empty".
- Rest still writes a rest of one beat, and a note written over one of these rests replaces it, as before.
- Tests whose expectations changed: `notation-make.spec.ts` (the blue box after the last note of a bar not yet full is
  "a rest", not "empty") and `test/unit/stave-page.test.ts` and `stave-editor.test.ts` (the rests drawn and said). New:
  in `notation-make.spec.ts`, the bar filled with rests and emptied again, read from the board's pixels; in
  `test/unit/stave-board.test.ts`, `barEndOf`.

## Unreleased — Notation's Create: a note's length chosen by the note itself

**Where this comes from:** the owner asked for "Hold each new note for" to become a choice of the note itself, so the
note is chosen first and then the pitch (20 December 2026).
- **The four notes over the pitch keys.** "Hold each new note for" and its drop-down are gone. Over the pitch keys is a
  row of four notes, each drawn as the stave draws it, with its beats under it: a crotchet (1 beat), a minim (2), a
  dotted minim (3) and a semibreve (4). The note chosen is yellow with a dark edge and the others lilac, so it is not
  told by colour alone. It stays chosen until another is: choose a note, then press a pitch key (or click a line or
  space of the stave), and that pitch is written at that length. Choosing one is said ("Minim: each new note lasts 2
  beats.") and changes nothing in the tune, so it is not a step of Undo, and Undo and Redo leave it chosen. A crotchet
  is chosen when the page opens, and a board opened keeps the note chosen.
- **By the keys.** 1, 2, 3 and 4 choose a crotchet, a minim, a dotted minim and a semibreve wherever the board takes its
  keys. The four are one stop for Tab, which reaches the note chosen; the arrows move between them, as in any group of
  radio buttons, and a ring shows the focus. Any other key of the board typed there works as it does on the board, so a
  note can be chosen with an arrow and its pitch typed without leaving them.
- **Read out.** Each is a radio button named by its note and beats ("Minim, 2 beats"), in a group named "Note length";
  the drawing is hidden from a screen reader.
- **In high contrast.** Forced colours (Windows' high contrast) take away the yellow and its dark edge, so there each
  note is edged in the text colour and the note chosen is filled with the highlight colour, its words and note in the
  highlight's text colour, as a chosen item is in the system's own lists. An edge in the highlight colour alone was not
  enough: in some themes it is near the text colour. The browser is told to leave the chosen note's colours as they
  are, since it would otherwise paint the page's colour behind its words and they would be lost on it; its dark inner
  edge is taken off there by hand, so only the system's colours are seen. The focus ring is in the text colour.
- **On a phone.** The four sit in one row over the pitch keys, each at least 44 px each way, the whole tile a target.
- Rest still writes a rest of one beat. The tune, how it is saved, the video and its sound are unchanged.
- Tests whose expectations changed: `notation-make.spec.ts` and `rhythm-practice.spec.ts` (a note chosen in place of
  the drop-down) and `test/unit/stave-editor.test.ts` (what choosing says). New: in `notation-make.spec.ts`, each note
  drawn as the stave draws it, the length by the keys, in forced colours (a light and a dark page, the words read
  from the screen) and on a phone by a tap; in
  `test/unit/stave-page.test.ts`, `noteIcon`; in `test/unit/stave-board.test.ts`, `headKindOf` and `NOTE_NAMES`.

## Unreleased — Notation's Create: Practise the rhythm

**Where this comes from:** the owner's brief "See Song — Unified Musical Phrase Architecture" (20 December) asks for
one musical language across the four areas with no compulsory workflow, starting with a read-only handoff from Notation
to Rhythm. The owner supplied a first version of the view; this builds on it (`docs/phrase-handoff.md`).
- **Practise the rhythm.** A new button on Notation's Create, under Download PDF. It opens a view over the stave with the
  tune's rhythm, without its pitches: bar by bar, each beat says Strike, Hold or Rest (a held beat dashed, a rest on the
  darker ground), and a note held over a barline says which bar it was struck in. A line above names the tune's bars,
  metre, tempo and count-in. An empty stave, or one with only rests, says "Write a note on the stave first." and opens
  nothing.
- **Heard as Rhythm sounds it.** Play rhythm counts in, then sounds each note once: hummed for as long as it lasts when
  any note is longer than a beat, clapped when every note is a beat, as Rhythm's activities do. A rest is silent, and a
  count-in longer than the tune is knocked on the woodblock. Each beat is ringed as it is heard, and Play rhythm reads
  Stop rhythm while it plays. "Play the steady beat" adds a click on every beat, for this view only: it starts as
  the tune's Audio setting has it, is never saved or written back, and changing it while the rhythm plays stops the
  sound.
- **Back to the tune.** Back to the tune, Escape or the browser's Back closes the view and stops the sound, and the stave
  is as it was: its notes, their spelling, the blue box and Undo. Hiding the page (another tab, a locked tablet) or
  leaving it stops the sound and keeps the view. Nothing plays until Play is pressed, the address does not change, and a
  file dropped on the open view is refused.
- Nothing is saved differently: no new project field, format or migration.
- Tests whose expectations changed: `notation-make.spec.ts` (the maker's buttons include Practise the rhythm). New:
  `rhythm-practice.spec.ts` and `test/unit/rhythm-practice.test.ts`.

## Unreleased — A board opened from its file on a Create page plays its own song, not the last board's (KD100)

**Where this comes from:** the owner asked for the reopen check that #105 noted: make two card boards, open the second
over the first in the same sitting, and see that its pictures, its player and its Full and Backing videos are all its
own. On a Create page they were not.
- **Its own song.** A board opened from its project file on the Create page it was made on, over another board made
  there, now plays its own song, and its Full and Backing videos have its own tracks, at its own length: they are made
  again from its music as it opens on the Result view, as they are when it is opened in a new page, and the load report
  says so. Before, it came back with its own pictures, cues and tempo, but the player played the other board's song,
  and its Full and Backing videos had the other board's tracks, at that board's length: its pictures over the other
  board's sound. The report told the teacher to add its songs at the Upload step, which a Create page does not have,
  and nothing was made again.
- **No song that is not its own.** A board saved before its video was made, opened the same way, from its project file
  or its package, now holds no song until its video is made, and saved again its file names none. Before, it held the
  other board's tracks, the report said they were restored, and saved again its file named them as its own songs.
- A song the Create page holds is kept for a board opened there only if it is that board's own recording, the same
  content; any other is let go as the board opens, and the players are emptied. A package's own tracks are used, as
  before. A board opened while the video on show is made again holds none of that video's tracks, and its own are made
  after it. A board opened on another area's Create page, or one whose cards no longer match its music, now opens
  without a song (the Audio panel says why), not with the last board's. See Song's own page is unchanged: a song chosen
  at its Upload step stays for any project opened there.
- Tests whose expectations changed: `rhythm-make.spec.ts` (KD100's two tests are normal tests; KD98's test, and the
  same test in `notation-make.spec.ts`, choose packages, since a project file no longer decodes a song the page holds
  and so cannot be held part of the way through opening). New: in `rhythm-make.spec.ts`, a board saved before its
  video was made opened from its package, a package that brings its tracks opened over another board, a board
  opened from its file on the page that holds its own tracks, a board opened while the video on show is made again,
  and a board opened on another area's Create page over a board made there.

## Unreleased — The board PDF prints at its size: A4 for a board made in the app, its own paper for an uploaded one (KD101, KD102)

**Where this comes from:** the owner downloaded fresh Rhythm and Pitch boards and a one- and a two-page Notation score,
and every page measured 373 × 528 mm: they look like A4 on screen, but the file told the printer the paper was much
bigger. They asked for generated pages on A4 that print correctly at Actual size, uploaded boards kept on their own
paper, and tests that measure the downloaded file.
- **A board made in the app prints on A4 (KD101).** The board PDF of a board made on a Create page from cards, of a
  board begun with Create Symbol Board, and Notation's Download PDF: each page is now 210 × 297 mm (595.28 × 841.89 pt),
  with the whole board on it, as large as the paper allows and in the middle. The pictures are the same (a card board's
  page at 794 × 1123 pixels, the stave at twice that), and so are the margins, the notation and the colours. Printed at
  Actual size, a sheet of A4 is the board as drawn; before, each page said it was 373 × 528 mm, 16/9 of A4's width and
  height, so at Actual size a sheet of A4 held only part of the board, and only Fit to page printed it whole. A wide
  page the app made (one built from a video) goes on A4 turned on its side.
- **An uploaded board keeps its own paper (KD102).** A page from an uploaded PDF prints on that page's own paper, the
  way up it is: a 16:9 slide (960 × 540 pt) is a wide page of 960 × 540 pt with the whole slide on it. Before, a page
  from a PDF came out at 8/3 of its size, an A4 board at 560 × 792 mm, and every page was made portrait, so a wide one
  was cut off. A page is read in whole pixels at 2 to the point, so its paper is within half a point of the original
  (an A4 board's is 595 × 841.5 pt). A page from an uploaded picture prints at 96 pixels to the inch, the size a browser
  shows it, since a picture says nothing about paper: a picture larger than 794 × 1123 pixels is larger than A4. A page
  added to an uploaded board takes the first page's paper. An uploaded board reaches the board PDF where the board
  tools show: on a Create page, in a project made from it.
- Which paper a page gets follows where it came from, never its size in pixels. The board images ZIP and the videos
  are unchanged.
- Tests whose expectations changed: `characterisation/c11-exports-ui.spec.ts` (the board PDF of a board begun with
  Create Symbol Board is a page of A4; it recorded 4/3 of the board's pixels in points). New: `board-pdf.spec.ts`, the
  A4 tests in `rhythm-make.spec.ts`, `pitch-make.spec.ts` and `notation-make.spec.ts`, and `test/unit/paper.test.ts`.

## Unreleased — Notation's Create: the tune written on the stave (KD97, KD98)

**Where this comes from:** the owner asked for Notation's Create to be reworked "as small hashed tiles on the stave",
much closer together, each box a little wider than its note, with a switch that turns the note heads the colour of their
scale point in the key being used; they approved the third mock-up on 20 December 2026.
- **Written on the stave.** `/resource-creator-notation/` opens on a page of treble stave instead of a tray of stave
  cards. Each beat is a small dashed box, a little wider than its note: four bars of 4/4 a line (five of 3/4, eight of
  2/4), six lines a page, notes from middle C to the C above. A pitch key writes its note in the blue box and moves the
  box on; Rest writes a rest; ◀ ▶ move the blue box, so a note is changed by writing over it. On a computer, a click on
  a line or space writes that pitch there (a see-through note and its pitch show first), and the keys C to B (Shift+C
  for high C), R, the arrows, Delete, Backspace, Home, End, PageUp and PageDown work on the board. On a phone, a tap
  moves the blue box and the pitch keys write. "Hold each new note for" 1 to 4 beats: a held note fills its boxes,
  keeps its shape, and is tied over a bar line. An empty box before the last note is a rest. Each change is said, and is
  one step of Undo. A tune has up to 64 notes and rests and lasts up to 192 beats (48 bars of 4/4), so its music is
  within a board's 300 seconds at any tempo and count-in; a note that would go over is refused, and the stave says why.
- **Time and Key.** Time is 4/4, 3/4 or 2/4, and the count-in becomes whole bars of it (a bar of 3/4; two bars of 2/4),
  unless none was chosen. Key is C, G, D, F or B♭: its key signature is on every line, and the pitch keys and the sound
  follow it (F♯ in G). Changing the key keeps each note on its line or space.
- **Bell colours.** A switch, off at first and saved with the board. On, each note head takes its bell's colour for its
  scale point in the board's key (do red, re orange, mi yellow, fa green, sol teal, la violet, ti pink), so in G it is G
  that is red; the pitch keys show the same colours. Stems, pitches and lines stay black.
- **Show the pitch** writes each note's pitch under it, on the stave and in the video.
- **The video.** Make my video opens it on the sheet: the lines of the stave, each beat's box lit in turn (yellow; with
  Bell colours, a pale box in a gold frame, so a yellow mi is not lost), timed from the tempo. It is shown as its sheet
  only: the other presentation styles show one box at a time, and a box has no clef of its own, so its note could not be
  read. They are not offered for it, a note under them says why, a board saved in another style opens as its sheet, and
  it stays its sheet when a stage of the scaffold is chosen on the Sync view. Round and Canon, which need the conveyor,
  are not offered for it either. A board made from the stave cards keeps every style, as each card is a whole stave. The
  Audio panel makes the video again with the style kept, and Back returns to the stave as it was, Undo included. A board
  saved, with its video or before it, opens on the stave as it was written; a board made from the stave cards before
  opens as it was made, with its tune on the stave. A project that opens with no tune the stave can write (one made in
  See Song, or from other cards) leaves the stave empty, in the key and time it had, with nothing to undo: the tune
  written before does not go into it.
- **Download PDF** saves the board as A4 pages, without the blue box. The stave has no ZIP of pictures; the card makers
  keep theirs.
- **The stave cards and pitch cards are no longer a pair.** Notation's Create has no card tray, so it has no switch to
  the pitch cards. The pitch cards' maker (`/resource-creator-pitches/`) still opens, with no switch. Resources' stave
  cards are unchanged and stay black: they have no key.
- **The beat accents the first beat of each bar of the tune (KD97).** A made board's beat accented every fourth click
  from the start of its tracks, count-in included, so a count-in that was not whole bars (1, 2, 3 or 6 beats in 4/4) put
  the accents on another beat of every bar. The tune's bars now begin on its first beat: a count-in of whole bars begins
  with an accent, as before, and one shorter than a bar has none. A board made before with such a count-in now sounds
  that way when its audio is made again.
- **A project opened while the Audio panel makes the video again is the one open (KD98).** On a board made from
  cards, a project opened while the panel was making the video again was not heard by the panel: it kept the board
  before's tempo, sound, count-in and beat, and its next change made the video again with those. And the video made
  again could open over a project chosen before it was ready, or keep that project from opening, with nothing said. The
  panel now shows the project's audio, the video made again opens only while its board is still the one open, and a
  project chosen meanwhile opens, whichever is ready first. The stave's Audio panel does the same, and the stave then
  holds the project's tune.
- Tests whose expectations changed: `notation-make.spec.ts` (rewritten for the stave); `pitch-make.spec.ts` (a tune on
  the stave takes its own key); `pitches-make.spec.ts` and `make-kinds.spec.ts` (no switch between the stave and pitch
  cards); `test/unit/stave.test.ts` (the pairing removed); `rhythm-make.spec.ts` and `test/unit/rhythm.test.ts` (KD97).

## Unreleased — Exports one at a time, undisturbed, and recovering from failures (B3's second part; KD29 to KD31, KD51, KD90 to KD96)

**Where this comes from:** the delivery plan's slice B3, its second part (commits 5 to 7; criteria B3.4 to B3.7 and
B3.9), after #92 did the first: #102 did it with KD90 to KD94, and #103 fixed KD95 and KD96. Each fault criterion
B3.5 lists was first made to happen on purpose against `main`; four did not end cleanly (KD90 to KD93). Testing B3.6
found a fifth defect (KD94), the record of Safari's encoder faults a sixth (KD95), and mutation testing B3.5's tests a
seventh (KD96).
- **One export at a time (KD29 to KD31; B3.4, B3.6).** While an export runs, or waits under its overlay for the audio
  to be made again, everything behind the overlay is inert and the focus is on the overlay: no click, tap or key
  reaches the project, Ctrl+Z, Ctrl+Y, Enter and Space do nothing, and no second export starts, whether asked for by the
  mouse, the keyboard or a script's click. Cancel is a Tab away. Once it ends, every button is as it was, and the focus
  is back on the button the export was asked from. A video renders the stage previewed as its export starts, for every
  frame and in its file name. A save does not lock the page: a video asked for while Save all is still putting its file
  together is made too.
- **The sync-issues warning is a dialog (KD51).** It opens with the focus on Go Back & Fix, keeps Tab among its own
  controls, and closes on Escape or a click beside it with the focus back on the button that asked; one opens at a
  time. Go Back & Fix takes the keyboard to where the fixing starts.
- **An export that fails says why, and leaves the page as it found it (B3.5; KD90 to KD93).** However an export ends,
  made, cancelled or failed, its recorder and encoders have stopped, nothing partial is offered, the pictures held for
  it, the lock and the overlay are let go, and the project is unchanged. A failure is told in See Song's own alert
  dialog: what happened, that no video was saved, and what to try; OK or Escape closes it, with the focus back on the
  export's button. A cancel says nothing. Fixed with it: a recording went on while See Song was hidden, and offered a
  video that stood still (KD90); the progressive video's file handover could leave the render screen up for good
  (KD91), and its song, if it could not be read, gave a silent video (KD92); a recording that failed partway closed its
  sound twice (KD93).
- **Cancel ends an export whose encoder has stopped (KD95).** A video made frame by frame waited for good on an encoder
  that stopped making frames, and Cancel did not end the wait, so with the page behind it inert only reloading See
  Song would have got out. Now Cancel ends it at once, while the encoder is measured too, and an encoder that makes
  nothing for ten seconds of a wait is taken to have failed: the video is recorded as it plays instead, as when the
  encoder fails outright, and nothing is said. Only time See Song is running and not hidden counts towards the ten
  seconds, so a computer that sleeps, or See Song left behind another tab, does not use them up.
- **Cancel while the practice videos are packed (KD96).** Pressed while the practice videos were being put into one
  ZIP file, Cancel said "Cancelling…" and the file was offered anyway, with a note that it was saved. Now nothing is
  offered once Cancel is pressed, whether the packing then ends or fails, and nothing is said; the packing runs to its
  end, and what it made is let go. The same check follows a video made frame by frame, whose last steps (putting its
  sound in, closing the file) did not look at Cancel either.
- **A double click saves once (KD94).** A double click on Save, Save all or Export Manifest made the file twice, and the
  second click of a double click closed a dialog the first had opened (the sync-issues warning; at a person's pace, the
  dialog Save all opens when the board is not open here), so nothing was made and nothing said. A single click beside a
  dialog still closes it.
- **What an export says reaches a screen reader (B3.9).** The render screen's progress track is a progress bar named
  by its title, with its value; while the audio is being made again it has none, as how long that takes is not known.
  Each practice video, packing them and cancelling are said as they come. The note after a save or a video is said
  through a status region that is on the page from the start, once the page is let go, and again when the same words
  come again.

**Intentional changes:** a failed export is told in See Song's own dialog, not the browser's pop-up. Exports no longer
write `scaffold.exportMode` into the project: nothing read it, and a failed practice-video export changed the project
through it. A recording stops at once when See Song is hidden (a hidden page draws nothing). When the frame-by-frame
encoder fails partway and the browser cannot record either, the message says the video stopped partway, not that
recording is not supported. **Kept, as before:** when the frame-by-frame encoder fails, the video is recorded as it
plays instead, and nothing is said unless no way is left.

Tests: `export-states.spec.ts` (B3.6, every export and save button through a recorded video, a frame-by-frame video,
a failure and two Cancels; B3.9, accessibility-tree snapshots of the render screen and the failure message, and what
each live region said and whether it could be heard then, via `support/live-regions.ts`) and `export-recovery.spec.ts`
(each B3.5 fault, made to happen by wrapping the browser API where it happens, `support/export-faults.ts`; KD95's
encoder that stops, cancelled as it makes the video and as it is measured, and left alone; the encoder failing where
the browser cannot record either; and KD96's Cancel while the practice videos are packed; after each, no partial file,
nothing held or left open, the focus back, the project unchanged, and a whole video on the retry) are new, with
`test/unit/export-failure.test.ts` and `test/unit/encoder-watch.test.ts`. KD29 to KD31, KD51 and KD90 to KD93 became
normal tests in `known-defects/result-exports.spec.ts` and `known-defects/project-undo-settings.spec.ts`; new with them,
a B3.4 test that presses Ctrl+Z, Ctrl+Y, Enter and Space during an export, and three KD94 tests. Changed: the C11, C12
and canon tests of the sync-issues warning check where the focus lands after each way out, and the smoke test reads the
new message instead of the browser's pop-up.

## Unreleased — The code review's findings on #87 to #100 answered: nine defects fixed (KD81 to KD89)

**Where these come from:** the automated code review of #87 to #100 left fifteen findings. Each was checked against
`main`. Nine held: each was recorded as a known defect with a test that failed for the reason it gives, then fixed in a
commit of its own. Five had been fixed already, and one did not hold (touch scrolling in a long load report, #100: a
finger swipe scrolls the report, not the page).
- **Undo and Redo leave the board pointing at what is there (KD81; review of #88).** After Add tile and Undo, the
  removed tile stayed selected, so a press on the board failed and a picture chosen for it was lost. After Add page and
  Undo on a symbol board, the view stayed on the removed page ("Page 2 / 2" with one page), and Redo brought the page
  back grey. Now the view goes back to a page that is there, and its label says so; a tile stays selected only while it
  is there, known by its id, so one that Undo moves along stays selected; and a page Redo brings back is white.
- **No waveform from the last project (KD82; review of #90).** A project whose song could not be read showed the last
  project's waveform in the Sync view. Without a song, the timeline is now drawn empty.
- **A made board's marks survive its audio being made again (KD83; review of #87).** A new tempo or sound in Create's
  Audio panel, or opening a saved board again, cleared the round loop marked on the video. The round loop and the
  canon's marks now go with their cards. A mark is never moved onto another card: one whose card has gone, or that the
  board's order puts out of order, is cleared, and the note under the app bar says so (without promising that Undo puts
  it back: a video made again begins its own history).
- **Save all does not write a package too large to open again (KD84; review of #90).** A package over See Song's
  limits (256 MB, 4096 files, a 1 MB manifest) is not written: a dialog says how large it would be, "Too large to save in
  one file", and offers Save project only. Sizes are said to a tenth of a megabyte, a size rounded up and a limit down,
  so "It is 1 MB; a package may be at most 1 MB" can no longer be said of a package that is too large.
- **An SVG board comes back from its package (KD85; review of #90).** Its original was given back labelled as a PNG,
  which the browser could not draw.
- **A leader singing on alone is seen singing its ending (KD86; review of #96).** With every following voice's entry
  cleared, the leader still sings its ending loop (or the unison pass) after its line, but the preview and the video held
  the last tile. Its own lane is now drawn through the ending. With no ending, the last tile is held after the line, as
  before. **Unchanged, for the owner to decide:** the leader's ending still does not count towards the video's length,
  as Release 0 recorded (C11), so a video whose song ends with the line cuts the ending short.
- **The notes under the app bar stack (KD87; review of #98).** A save note shown while the board note (Putting the
  pictures back) was up covered it and its Cancel. The save note now goes first and the board note under it, whichever
  came up first, and the board note moves up when the save note goes.
- **Music that does not suit its cards is left out, not a failed load (KD88; review of #87).** A board whose file named
  rhythm cards but held a tune replaced the open project, then said "Failed to parse project file". Its music is now left
  out and the load report says why, and what can still be done: a rhythm board's audio can be made again from its cards
  on the Audio panel; a board of held cards (bells, hand signs, stave or pitch cards) cannot, as its notes are known only
  from the music. This also corrects the report's earlier promise, made for every board, that its audio could be made
  again.
- **Checking a package lets the page answer (KD89; review of #90).** Where the browser has no `crypto.subtle` (See Song
  opened from a file, or over plain HTTP), checking a package ran without a break: its progress was not drawn and its
  Cancel could not be pressed. The checks now pause after each file and after each mebibyte of a long hash, and Cancel
  stops them there. **Still in one go:** the ZIP's CRC-32 check before them, about 0.8 s for a 256 MB package.

Tests: the nine became normal tests in `known-defects/project-undo-settings.spec.ts` (KD81, KD82, KD87),
`known-defects/order-sync-stages.spec.ts` (KD86), `rhythm-make.spec.ts` (KD83, KD88), `pitch-make.spec.ts` (KD88) and
`package.spec.ts` (KD84, KD85, KD89). New with them: a second KD81 test (after Undo puts a tile back in front of the one
selected, Delete still takes away the one selected), a second KD87 test (a board note that comes up while the save note
is showing goes under it), a KD83 test for a canon entry, and KD86's case with no ending. The
C11 test (`export.spec.ts`, the leader's ending does not count) is unchanged. Unit tests: `project-package.test.ts` (a
ZIP's size known before it is made, each limit at and one over, refused before any asset is hashed, the sizes' words,
the pauses and a Cancel within a long hash), `assets.test.ts` (a long plain hash pauses between its pieces),
`compile-board.test.ts` (marks followed by card, cleared and said), `project-resources.test.ts` (each set's music, and
what is said without it) and `marks.test.ts` (no Undo promised after a video made again).

## Unreleased — Opening a project says what came back, what was repaired and what is missing (KD75 to KD80)

**From the owner's review of 18 December:** "Make loading tell you exactly what survived ... Show what was restored,
what was repaired and what's missing. Skip bad candidates and let the teacher cancel." And the owner's retests of 19
December: a project opened without its audio, and one with a cue time that could not be read, both said "loaded
successfully", naming neither the missing tracks nor the cue ("name the missing tracks and say 'Cue 2 is now untimed'
rather than reporting an unqualified success"). Built in #98 (the board matching, and every repair named by the
loader) and #100 (the report).
- **A report in place of "loaded successfully".** Opening a project file or a package (Save all) ends with a dialog
  titled with the project ("Project "Micro" is open."), in up to four parts. A part with nothing in it is left out.
  - **Restored:** how many cues there are and how many are timed ("4 cues, 3 of them timed."), then the pictures and
    each track that came back, by file name.
  - **Repaired:** everything the file needed to open, each said once and each saying first what it changed: "Cue 2 is
    now untimed: its recorded timing could not be read." Also a cue's musical direction or stage, a cue pointing at a
    tile that does not exist, a canon entry past the song's last cue, a page size, a round loop, a setting of the wrong
    kind. Past three of one kind, the rest are counted.
  - **Missing:** what did not come back, with how to bring it back: the board to drop on the page (or the question
    whether to use one held, which comes next); each track the project names that is not here, by name ('The vocal
    track, "song8-full-44k.wav", and the backing track, "song8-backing-44k.wav". To add them, reload See Song, add them
    at the Upload step, then open this project again.'); a track held that could not be read; a track held that is not
    the recording the cues were timed against.
  - **Notes:** what the file holds that this version does not use: a section from a later version, a file in a package
    that the project does not use.
- **Cues, as the owner says them.** A place in the reading order is a cue, counted from 1, in every line of the report.
  "Step" was not used, because it also names the app's own steps ("the Upload step"). Elsewhere the app still labels
  the same places "Tile 3" (the Sync list, the round loop, the canon's tap hints).
- **Tracks are checked by what they are, not by their names.** A track held when a project opens counts as back only if
  it is one of the project's own recordings. Another project's tracks still play, but the project's own are listed to
  add, and the report says that the cues, or a Backing Video made with that backing track, may not line up. The
  project's own backing track alone raises nothing. A package without its tracks takes the project's own tracks if they
  are held. (A file from before format 0.2.0 does not name its tracks by content, so a track held for one counts as
  back.)
- **A dialog for reading, not an alert.** It is named by its title, and each part is a headed list; the parts, in
  order, are its description, so a screen reader can read them as it opens. Its words are 4.5:1 or better on its ground.
  OK has the focus, Tab stays on the dialog, and OK or Escape closes it, with the focus back where it was; a click
  beside it does not, so a stray click does not lose it. Neither key goes on to the page, so the Escape that closes the
  report does not also answer the question after it. A long report scrolls in a box of its own, which the keyboard
  reaches and scrolls, with the title and OK in view, on a phone too. The question "Use this board for the pictures?"
  comes once the report is closed, and waits for its answer.
- **A canon's marks are checked as the file opens (KD76).** An entry past the song's last cue is cleared and said under
  Repaired, and the voice is left out of the canon until an entry is picked, where the Result view used to move it onto
  the last tile with nothing said.
- **Matching a board reads one file at a time, skips one it cannot read, and can be cancelled (KD75, KD80; #98).** For
  a project saved before boards were named by content, the files offered are read one after another; once that takes a
  moment, a note under the app bar says which ("Checking the pages of ... (1 of 2)"), with a Cancel that stops it with
  nothing changed. A file that cannot be read is skipped and named, and the others are judged without it.

Tests: `load-report.spec.ts` is new: the dialog (its name, regions, description, focus, keys, the click beside it,
Escape and the focus going back), its contrast, a long report in a 390 by 640 window, the board question after OK,
Enter or Escape, and what it says of the tracks held (a project without its tracks then one with an unreadable cue
time, the tracks added as it says, the project's own backing alone, another project's tracks, a package without its
tracks, a package file the project does not use). KD76 to KD79 became normal tests in
`known-defects/project-undo-settings.spec.ts`, each expecting its exact report (KD75 and KD80 did in #98). Every browser
test that waited for "loaded successfully" reads the report instead (`readReport` checks its first line against the
cues that opened, then closes it with OK) and compares it whole: `reopen.spec.ts`, `package.spec.ts`,
`open-project.spec.ts`, `project-ids.spec.ts`, `migration.spec.ts` (each historical file's expected state has a
`report` key), `characterisation/c12-save-load.spec.ts` and the suites that open a saved project through `openSaved`.
`test/unit/load-report.test.ts` checks every part's words; `test/unit/load-repairs.test.ts` each repair's, one cue
and several; `test/unit/board-match.test.ts` that the project's own backing track raises no mismatch. `npm run
compat-check` and `npm run bench` take either ending: the report, or an older build's alert.

## Unreleased — Pitch: the further off the pupil's card, the fainter it is shown over the right one

**The owner's request of 19 December:** "It's still quite hard to tell which one is which when you can't see which one
you selected from the grid underneath", and how it should look: "It's the shape, and the further away they are from
being correct denotes the shade, more than 2 steps away it's grey transparent".
- **The shade says how far off.** A Pitch tune or note answered wrongly (Aural perception and Melodic dictation, with
  the bells or the hand signs) still shows the pupil's card over the right one, see-through, at its own step, so the
  two shapes are seen together. Its shade now says how far it is from the right card:
  - one step off: see-through as before (45%), its colours a little muted;
  - two steps off: fainter (35%) and paler;
  - three steps or more: fainter still (25%) and grey.

  The right card is shown as before. Nothing is tinted: a colour marks a scale point.
- **Said as well as shown.** A screen reader hears how far off the pupil's card is and which way, for example "Fa; you
  chose Mi, 1 step lower".

Tests: `resources.spec.ts`'s wrong-answer staircase test answers one card a step off (above the right one), one two
steps off (below it) and one as far off as the cards go, and expects the right card in full, each of the pupil's at its
own step, fainter and paler the further off (grey beyond two steps, but still seen), and each slot saying how far and
which way. It no longer expects every pupil's card between 30% and 60% opaque.

## Unreleased — The Sync view's recording cue says just Now and Next

**The owner's request of 19 December:** "Simplify the words to Now, Next."
- **Now and Next.** The two boxes over the song were labelled "Current" and "Next (Tap to Place)". They say "Now" and
  "Next", and their pictures are named the same. They are shown in capitals, as before, like the Now/Next video's
  panels. While a recording runs, the record button still says "TAP TO PLACE NEXT".
- **No "INTRO (Wait...)".** The line over the boxes said "INTRO (Wait...)" whenever no tile had been tapped: before a
  recording, before its first tap, after Reset Recording, and over the timeline when the view opened on a song already
  timed. It says nothing then: the Now box is empty and Next shows tile 1. It keeps its height, so the cue doesn't move
  when the count ("Symbol 1 / 4") comes in at the first tap. The count, and "Finished" after the last tap, are as
  before.

Tests: `characterisation/c08-sync.spec.ts` expects the two labels and the pictures' names, an empty line where it
expected "INTRO (Wait...)" (three places) and over the timeline when Sync opens again on a timed song, and the cue in
the same place before and after the first tap.

## Unreleased — A canon's marks stay on their tiles through every edit, and a mark whose tile goes is cleared and said (KD71, KD74)

**From the owner's review of 18 December: retest a round after editing it.** Fixes KD71 and KD74.
- **The canon's marks go with their tiles (KD71).** A canon's entries, its voices' phrases and its ending loop name
  tiles by their place in the song. No edit of the order moved them, so a step removed, moved or added before a mark
  left the mark on whichever tile came to that place, and a voice came in at the wrong tile with nothing said. Every
  edit of the order (a step's ×, ‹ and ›, adding steps, Auto, Clear page) now takes each mark to its tile's new place,
  as the round loop already went (KD15, KD16). Auto and Clear page take the page's steps out (Auto then adds them again
  at the end), so a mark on one of them is cleared, as below.
- **A mark whose tile is removed is cleared, and the app says so.** A voice's entry on that tile is cleared, and so is
  a phrase or the ending loop that starts or ends on it: the voice then sings the whole line, or the canon has no
  ending loop. A mark that a move leaves where it cannot be is cleared too: an entry on the first tile, where the
  leader starts, or an entry out of singing order. A note under the app bar says what was cleared, for example
  "Voice 3's entry was cleared: its tile was removed. Voice 3 is left out of the canon until you pick its entry again.
  Undo puts back what was cleared." It stays until OK, Undo or Redo is pressed or another project begins, and a screen
  reader reads it out. It names the canon's marks while the canon is on and the voice is in use, and the round loop
  always.
- **A voice with no entry is left out, and the canon settings say so.** It has no band in the preview or in any video,
  and the bands of the voices that sing close up. Its button reads "Voice 3 · no entry", and the canon's status says how
  to pick its entry again. The ending loop's line counts only the voices that sing. "Preview voice 2 coming in" names
  the first voice that comes in, and can't be pressed when none does.
- **A video export says so first.** With a voice left out, the Full, Backing, stage and progressive videos warn before
  they start: "Export Warning: A canon voice has no entry" ("Canon voices have no entry" for more than one). "Go Back &
  Fix" opens the Canon settings with the first of them chosen, ready for its tile to be tapped; "Export Anyway" makes
  the video without them. When the timings have issues as well (a removed step leaves a gap in them), the one warning
  lists both under "Sync Issues Detected", and Go Back & Fix goes to the Sync view first, as before. Save project and
  Save all don't warn of a voice left out (they still warn of timing issues, as before): the file keeps the voice's
  empty entry, and it opens as it was saved.
- **Nothing is filled in for a cleared entry.** A tile the app chose would be one the teacher had not chosen, which is
  what KD71 was.
- **A tile deleted in the Define view, with no order drawn (KD74).** Finish builds the song's list of tiles again, and
  saving writes it again, so a deleted tile moved the round loop and the canon's marks onto the tiles after it. Both
  now take each mark to its tile in the list built again, found by the step or the tile each entry was made from
  (`src/project/marks.ts`). Finish says what it cleared.

Tests: the expected-fail tests for KD71 (three) and KD74 are normal tests now, in
`known-defects/order-sync-stages.spec.ts`, and check the note, the voice buttons, the canon's status and the preview
button (its words, with its picture kept) as well as the marks; the KD74 test also reopens the saved file and finds no
note. Four tests there are new:
- the owner's round trip, with four voices: voice 3's entry step removed, two more steps removed (one of them the
  ending loop's last), Undo, save and reopen, a Full video exported with voice 3 left out, then new entries picked. At
  each point the bands are counted by the distinct voices drawn, and the unison ending has every band on the leader's
  tile; the video's frame at 13.5 s matches the preview with voice 3 left out, not the one with four voices;
- moves that leave no voice coming in: the preview button can't be pressed, the plain conveyor is drawn, and the
  export's warning names both voices and goes back to the first;
- tiles deleted in the Define view with an order drawn;
- a voice with no entry changes nothing in the canon's timings: with voice 3 singing from step 4 to the end, where the
  arithmetic would end it a step after everyone else, the unison ending and the video's length are those of the canon
  with voice 3 not in use, with and without the unison finish (the canon probe gains `timelineDuration`, for tests).

`test/unit/marks.test.ts` (new) tests each edit's rule, and `project-load.test.ts` the saved file's.

## Unreleased — A run of nudges is an undo step of its own, and Undo moves the timing correction slider

**Found reviewing B3's first part (#92).** Fixes KD72 and KD73.
- **A run of nudges holds only the nudges (KD72).** A run of nudges to a tile (arrow keys or the nudge buttons, each
  less than 0.4 s after the last) is one undo step, taken once the nudges pause. Until then, an edit made before the
  pause (a loop mark, say, with [ pressed straight after the arrow keys) went into the nudges' step, so one Undo took
  back both. The step was the project as it was when the pause came, so a direction being typed at that moment went
  into it half typed. And nudges to a second tile, straight after the first, joined the first tile's step. Now the
  step is the project as the last nudge left it, and it is kept as soon as another edit takes a step, another tile is
  nudged, or Undo or Redo is pressed, so each of those comes after it as a step of its own. As before, opening a
  project or starting a new one drops a step still waiting, so the project before never becomes a step of the new
  one's history.
- **Undo and Redo move the timing correction slider and its number (KD73).** They put back the correction (the Result
  view's Global Timing Correction) but left the slider and its number as they were, so the slider showed one
  correction and the preview used another. They now set both, as opening a project does.

Tests: the expected-fail tests for KD72 (three) and KD73 are normal tests now, in
`known-defects/project-undo-settings.spec.ts`. New there: a project opened while a nudge's step is still waiting
starts a history of its own. The test holds the app's 0.4 s wait, so the project opens inside it however long opening
takes.

## Unreleased — Videos save as MP4 wherever the browser can make one, and a note says which format was saved

**For playback outside See Song.** The videos were all WebM, which many players outside a browser don't open.
- **MP4 first.** The Full, Backing, stage and progressive videos are MP4 files (H.264 pictures, AAC sound) wherever
  the browser encodes both. Chrome and Edge on Windows and macOS have the AAC encoder this needs. Where it is missing,
  in Firefox and in Chromium on Linux, a video with sound is a WebM as before (VP9 or VP8 pictures, Opus sound). A
  video without sound (a Backing video with no backing track) is an MP4 wherever H.264 encodes. The frame-by-frame
  export chooses from what the browser's encoders take (`pickExportFormat`, `src/render.ts`). The real-time recorder
  asks for MP4 with AAC first (`src/runtime/recorder.ts`). A file's ending is its own format.
- **The MP4 starts fast:** its index comes before the pictures and sound, so a player can start before it has the
  whole file. The pictures get the higher bitrate the recorder's MP4 files always had: H.264 needs more bits than VP9
  for the same look.
- **The sound is timed by its order, not by the encoder's word.** Every AAC packet holds 1024 samples, so packet k
  starts 1024 × k samples in, less what the encoder puts before the sound it is given (1024 samples in FFmpeg's encoder,
  2112 in Apple's). The app finds that number once per sample rate and number of channels, by encoding a click and
  finding where it comes out, and the file's edit list skips those samples, so the sound starts with the pictures
  (within 5 ms of the source, tested). Where the number can't be found, the video is a WebM. This replaces the
  library's own AAC handling (mediabunny's), which trusted the encoder's times. WebKit's encoder on CI (Linux) stamped
  each packet with the start of the block of sound it was finished in, so 234 of the 367 packets of an 8.5 s video
  claimed one start and 132 another: their sound was right and its times were not. How Safari's encoder stamps its
  packets is not known (`src/runtime/aac.ts`).
- **The sound lasts to the video's end.** An encoder may keep back the end of what it is given: WebKit's on CI gave
  367 packets for an 8.5 s video's sound, which ended 38 ms before the pictures. That was silence in the test's song,
  but a song that runs to the video's end would have lost its last 38 ms. So the app gives the encoder silence after
  the song, and the file keeps the packets that hold the song and no more: the sound ends less than a packet (23 ms at
  44.1 kHz) after the last picture.
- **Safari's known encoder faults are worked around** (`src/runtime/browser.ts`), as mediabunny works around them:
  its H.264 encoder stops in the High and Main profiles once a few frames wait for it (reported for Safari 27.0 on
  macOS and 26.2 on the iOS simulator), so WebKit is asked for Constrained Baseline alone, whose level 4.0 still covers
  1080p. Its AAC encoder turns the first 1024 samples it is given into silence (WebKit bug 328491), so it is given a
  frame of silence first. Its description of its AAC can be the contents of an esds box (WebKit bug 302253), so the
  app reads through it and writes its own.
- **A note names the format,** under the app bar where the Save project note shows: "Saved as an MP4 video: the
  format most video players open." Windows hides a file's ending unless asked, so the name may not show it. For a
  WebM, the note says that this browser can't make the video as MP4, that WebM plays in Chrome, Edge, Firefox and VLC,
  and that Chrome or Edge on Windows or a Mac make MP4. A ZIP of stage videos says what it holds. On a phone, where the
  page scrolls the app bar out of the window to reach the video buttons, the note goes at the top of the window: under
  the bar, as the Save project note sits, it would have been out of sight. On a window that narrow it keeps the same
  gap from the left edge as from the right; it had met the left edge.
- **Not verified (no device here):** that Chrome and Edge on Windows and macOS make the MP4 with sound, and that it
  plays on a classroom Windows computer and an iPad, in the teacher's player. Safari's own encoders are not checked:
  the WebKit that CI runs is Playwright's, on Linux. `docs/verification/export-devices.md` lists the checks.

Tests:
- **New readers and a stand-in encoder.**
  - `support/mp4.ts` reads MP4 files: boxes, sample tables, edit lists, and the fragments Chrome's recorder writes. It
    matched FFmpeg's reading of the same files (packets, key frames, sizes).
  - `support/aac.ts` stands in for the AAC encoder that this Chromium lacks, as CI's does, using FFmpeg's. Asked to
    behave as WebKit's, it stamps its packets as WebKit's encoder did on CI, keeps back the end of what it is given
    as that encoder did, silences the first 1024 samples it is given and describes its packets as an esds box's
    contents, and the page says it is WebKit.
- **New tests** in `export.spec.ts`:
  - micro's Full video as an MP4 with AAC sound, through the stand-in encoder, once as Chrome's and once as WebKit's.
    It checks the H.264 profile asked for and made (High first; Constrained Baseline alone for WebKit), the fast
    start, every sample listed in the index, the frames and pictures, and each sound packet starting 1024 samples
    after the last. The edit list must skip the encoder's 1024 samples, and for WebKit the frame of silence before
    them. It also checks the sound's lag against its source, its loudness against the WebM's, and that it lasts to
    the video's end and less than a packet beyond.
  - On a phone, the note after a save from the foot of the page shows inside the window, with a gap either side.
- **Changed tests.**
  - The export tests expect the format this browser can make, read MP4 and WebM alike, and check the note after each
    save. In this Chromium, a silent Backing video is an MP4 and a video with sound is a WebM.
  - `export-smoke.spec.ts` reads an MP4's timing too. A file encoded frame by frame must start its sound with its
    pictures, at 0, and within 5 ms of its source, as Chromium decodes it. An MP4's sound packets must be 1024 samples
    apart, its sound must last to the video's end and less than a packet beyond, and WebKit's pictures must be
    Constrained Baseline. The test had passed WebKit's mistimed file, as it checked only that a sound track was there;
    the check of the sound's end fails on the file CI's WebKit made before the fix.
  - `rhythm-make.spec.ts` names the files by their format.
  - `environment.spec.ts` records H.264 at 720p and 1080p, no AAC encoder, and the recorder's MP4 formats.
  - The check that tells a WebM encoded frame by frame from one recorded as it played (`muxingApp`) reads the file's
    elements (`webmMuxingApp`, `support/webm.ts`). It searched the bytes for the MuxingApp element's ID, 4D 80, and
    the file's date, just before that element, ends in those two bytes one millisecond in 1024. A stage video made
    in such a millisecond failed a full run, though nothing was wrong with the file. `test/unit/webm-reader.test.ts`
    reads files made by the app's muxer at such a millisecond.
  - `hooks.spec.ts`: `forceExportPath` gives the codec of the open project's Full video.
- **Unit tests:** `recorder.test.ts` (MP4 first), the new `export-format.test.ts` (the format choice, Safari's
  Baseline and the note) and the new `aac.test.ts`: the AudioSpecificConfig written and read, the descriptions WebKit
  gives, where the click comes out and when that can't be trusted, a song placed by order against block stamps, and
  how many packets the file keeps.
- **CI:** the Chromium shards install FFmpeg for the stand-in encoder.

## Unreleased — A recording's song paused before it starts playing is no longer an error

**Found by CI on the MP4 change.** Starting a recording plays the song from the top. If the song was paused before it
had started (a tap taken straight away, or the view left at once), the browser rejected that play, and the app left
the rejection unhandled: an uncaught `AbortError` in the page. Nothing on screen changed, but a page error fails any
browser test, and KD42's test of a recording left for another view met it on CI. Here, under load, that test failed 2
of 40 runs with the same error. The recording now takes that rejection as the pause it is, as the Result preview's
Play already did (KD37); any other failure to play is reported as before.

Tests: `characterisation/c08-sync.spec.ts` (new: Record pressed and the song paused in one task, so the pause always
comes first; it failed 5 of 5 runs before the fix, with CI's error, and passes since; the recording runs on and takes
its taps). KD42's test passed 40 of 40 runs under the same load.

## Unreleased — Editing keeps what was recorded: every Sync and Result edit can be undone, and no key or press wipes the timings by mistake (B3, first part)

**Slice B3, first part: "recorded timings survive editing".** Fixes KD10, KD15, KD16, KD18 to KD22, KD39, KD41, KD42 and
KD50, and KD70, found while building it.
- **Undo covers the Sync and Result views (KD70).** A nudge, a timeline drag, a loop mark and its Clear, a tile's
  direction (as Enter is pressed or the field is left), every setting in the Result view and every pick in its round
  and canon pickers are undo steps. Before, they took none, so one Undo
  after one of them went back past it and past the edit before it, and Redo brought back only the earlier edit. A run
  of nudges (arrow keys or buttons, each less than 0.4 s after the last) is one step; a timeline drag and a slider are
  one step each, taken as they are let go, the word-strip slider too (KD41: it took one for every position a drag
  passed). In the Sync view, Undo and Redo keep the selected tile, so an undone nudge can be tried again with the same
  keys.
- **Undo and Redo are off while a recording runs (KD42).** Before, Undo ended the recording and left the song playing.
  A recording left for another view ends there with what was tapped, as one step that Undo takes back.
- **Recording again asks first (KD19):** "Record the song again?", with Cancel or Record again. When the new
  recording has ended, Undo brings the old timings back. The record button says RE-RECORD SYNC whenever any tile is
  timed (KD20: it looked at tile 1 alone, so a first tile at 0 s made it say START RECORDING).
- **Keys go where the focus is (KD18, KD50).** An open dialog has every key, so Enter or Space presses its focused
  button (before, they also started a recording behind it that wiped the timings). Enter and Space on a focused button
  or nav-strip tile press that, not the record button; the record button still takes them when nothing else has the
  focus, and always during a recording. Ctrl+Z and Ctrl+Y work while a slider or a switch has the focus; only a text
  field keeps them. The control's other keys stay its own, as before: Delete on a focused slider deletes no tile.
- **A tile's start stays inside its bounds (KD21, KD22):** at least 0.01 s after the previous tile's start and 0.01 s
  before its own end, under nudges and timeline drags alike.
- **The round loop follows its steps (KD15, KD16).** When Auto or Clear (page) removes steps from the order, the loop
  moves with the steps it was on, and is cleared when its first or last step is removed. (Before, Auto left it past the
  end of the order, and Clear left it on steps that no longer existed.)
- **The Define view:** Undo puts the sensitivity slider and its words back with the tiles it restores (KD39), and
  re-detecting drops the selection, so the next press on the board cannot throw (KD10).
- **Finish with nothing ordered** no longer offers to rebuild the tile list and discard the timings because a tile has
  another picture. The list still matches the order, and since slice B1 the Sync view takes each tile's picture into it.

Tests: the expected-fail tests for KD10, KD15, KD16, KD18 (three), KD19 to KD22, KD39, KD41, KD42 and KD50 are normal
tests now; KD42's asks more (Undo and Redo off, the recording and the song still running after Ctrl+Z). New in
`known-defects/project-undo-settings.spec.ts`: one Undo and one Redo after each Sync and Result edit (KD70), and a
recording left for another view. `characterisation/c06-order.spec.ts`: Finish with nothing ordered keeps the timings
when a tile has another picture (new); the test without timings is renamed "Finish with nothing ordered shows a tile's
new picture in the Sync view", as the list is now kept rather than rebuilt. Two tests that counted on an edit taking
no undo step now take one: `characterisation/c10-result.spec.ts` (Spotlight is a step of its own, so one Undo goes back
to the conveyor) and `characterisation/c16-keyboard.spec.ts` (Enter in the direction field commits it as one step). In
`reopen.spec.ts`, the recording started while pictures are drawn answers "Record the song again?" first, as its project
has timings.

## Unreleased — A double-click on the See Song logo goes back to the start menu

**Asked for (18 December).** In See Song and in Create, the logo in the middle of the app bar did nothing, and there was
no way back to the start menu but the browser's own Back. Now a **double-click** on the logo (or a double tap) goes
back to the start menu; a single click does nothing, so a stray click never takes anyone away from their work. Enter
on the focused logo goes too, since a keyboard has no double-click. Its tooltip says "Double-click to go back to the
start menu", and it is a little brighter under the pointer. With nothing open it goes straight there. With work on the
page (a board with tiles on it, or files chosen on the Upload view), leaving would close it, so it asks first, as Start
Over does: "Go back to the start menu?", with Stay here (the safe choice, focused) or Go to the start menu. A click
that opens a new tab is the browser's own.

Tests: `characterisation/c18-brand.spec.ts` (new: the link, its name, tooltip and where it goes; a single click doing
nothing; a double-click going straight there with nothing open, and asking first with a project open, Stay here
keeping it; Enter on the logo; the same in Create, with and without a card on the board; the dialog's title readable).
The page's level-one heading is now named "See Song: back to the start menu" (it was "See Song"); the logo picture
keeps its name.

## Unreleased — Save all: the project with its board and songs in one file, which opens anywhere (the package, slice A+)

**New (slice A+, the owner's "Save Package": "first make the same project reopen and export as intended; then make
it portable").** Save project writes the project alone; its board and songs stay separate files, so a project opened
on another computer comes back with grey pages and no song until they are found and dropped in. **Save all**, in the
app bar beside Save, writes one `.seesong` file that holds the project and every file it was made from, byte for byte
as they were added: the board (its PDF or its pictures) and the songs. Opened anywhere with nothing else to hand, the
project comes back with its pictures and songs, and makes the same video and sound. A board made from cards carries
the songs it made, so it plays and exports in See Song too, not only in Create. (`docs/project-format.md` section 7;
its open decisions are settled in section 9.)
- **Load** opens a project file or a package, by what the file holds, not its name: a package renamed `.json` opens,
  and so does a project file renamed `.seesong`. Its picker lists both.
- **A package is checked whole before anything opens.** One changed byte, a missing or extra file, a file in the wrong
  place, two files with one name, or a file that is not what the project says it is refuses it, naming the file, and
  nothing in the open project changes. While a large package is checked: "Checking the package: 3 of 5 files", with
  Cancel until the project opens.
- **Save all never writes a package with a gap.** If the project names a board or a song the app does not hold (a
  project opened from its file without them), it says which, and offers Save project instead.
- **Save project writes exactly what it wrote before.** The first time in a page that it saves a project with a board
  or songs, a note at the foot of the window (not a dialog) says the file does not hold them, and that Save all does.
- Entries a later version adds to a package, under `definitions/` and `teaching/`, are kept and written back unchanged.
- Older versions, offered a package, say they could not parse it and change nothing.
- Limits: a package of up to 256 MB and 4,096 files. On the largest test project (a 30 MB package: a three-minute
  song and a three-page board), Save all takes 0.5 s and opening it 1.1 s, against 0.8 s for its project file with
  the board and songs already held; the page's peak memory is 330 MB against 292 MB.

Changed with it: the Load button's description ("Load a project file (.json) or a package (.seesong)") and the file
types its picker lists.

Tests: `package.spec.ts` (new: the governing test, A+.1, on `multipage-repeats`, `image-board` and the four-note
warm-up, each opened from its package alone in a fresh browser, drawing the same pixels and exporting videos with the
same sound and frame count, and saved again to the same package; then integrity, the project file, opening by content,
reserved entries, no package with a gap, and Save all's place and name); `test/unit/project-package.test.ts` (new: the
ZIP against JSZip both ways, every refusal, each limit at its value and one byte over, reserved entries);
`characterisation/c12-save-load.spec.ts` (Load's description and picker); `npm run compat-check` (each older build
offered a package); `npm run bench` (Save all and opening a package, on `long`).

## Unreleased — Round and canon cards stay inside their lanes, and a canon's ending shows every voice on the tile it sings (KD67, KD68)

**Intentional change, and a fix ([visual]; found in the owner's live check, 18 December).** In a four-voice canon the
highlighted card's border crossed the dashed lines between lanes. Every round and canon had it: a lane's row of cards
was scaled to the lane, but its padding and ring were scaled to the frame, and the highlighted picture alone was 0.92 of
a four-voice lane's height. So at the first sizes each highlighted card ran 6 to 10 px past each divider at 360p (19 px
at 720p), the card of the voice below was drawn over its lower edge, and the top voice's was cut off by the frame (KD67,
split from KD28). Now each lane's row is sized to the lane: its tallest card (the largest of the three sizes, with its
padding and the highlighted card's ring) fills 88% of the lane, whatever the sizes and however many voices, and the
padding and corners grow with the row. The pictures in round and canon lanes are smaller for it: at 720p, 165 to 137 px
tall in a four-voice canon, 330 to 280 px in a two-group round.

**Fix (found checking the owner's canon).** In a canon's ending (its repeats of the loop and the unison pass), a voice
sings the loop's tiles, which need not lie inside its own phrase. Its lane was held to that phrase: it stopped on the
phrase's last tile while the voice and the other lanes sang on (a unison finish was not in unison on screen), and a
loop starting before the phrase showed "coming in…" in that lane (KD68). Now, in its ending, a voice's lane runs over
its phrase and the loop. The golden frames had held this since Release 0: the three-voice canon's last frame showed
Voice 3 on ship and the others on duck.

Still open: whether the faded cards either side of the highlighted one should be its size, not 0.7 of it (KD28, the
owner's decision).

Tests: `known-defects/result-exports.spec.ts` (KD28's test is split: the lanes are KD67's normal test, the sizes stay
KD28's expected failure); `export.spec.ts` (new: a four-voice canon with two loops, the one crossing Voice 3's phrase at
both ends, where at every moment sampled each lane shows the tile its voice sings, its faded cards stay inside its
phrase until it is sung, and the four lanes are one through the unison pass). Golden frames: the round's and the canon's
conveyor frames at 640×360 and 1280×720 (36 of 40; the intro frames, which have no lanes, are unchanged).

## Unreleased — Every edit can be undone, the first one too, and a new project can be saved at once (KD38, KD40, KD01)

**Fix (found in the owner's live check, 18 December).** Deleting a box the detection found, as the first edit of an
imported board, left Undo disabled: a new project's history was empty, so its first edit had nothing to go back to
(KD40). Edits on the Define view (delete, clear, move, resize, a picture, Add Tile), a recording and Finish took no
snapshot of their own, so one Undo after them went back two steps and Redo brought back only one (KD38). And Save stayed
disabled until the first snapshot, in board mode until the board was saved some other way, which never came (KD01).

Now a new project's history begins with the project: a karaoke project once its tiles are found, a board once its page
exists, a board made from cards once its blank page is ready (a project opened from a file or made from a video already
did). Each of those edits takes a snapshot before it, so anything not yet recorded is its own step, and after it: a
move or a resize when it ends, a recording when it ends, and Finish once the Sync list is built. Save is there from the
start, in board mode too.

Still open, in B3: the sensitivity slider's label after an Undo (KD39), one snapshot per drag of the word-strip slider
(KD41), and Undo during a recording (KD42).

Tests: `known-defects/project-undo-settings.spec.ts` (the KD38 and KD40 tests and KD01's are normal tests now; new: the
owner's case, a detected box deleted as the first edit, then Undo and Redo); `known-defects/upload-define.spec.ts`
(board mode's Save, now also before any tile); `migration.spec.ts` (board mode's round trip is a normal test, and its
file of 0.2.1 is committed); `undo-pictures.spec.ts` (KD13's test counts its history from where it is, as the history now
holds every edit since the project began); `pictures-cache.spec.ts` (KD62's test took the photo back with one Undo
because the picture put over it was no step of its own; it is now, so it takes two, and the first is checked to take
back the step alone).

## Unreleased — A board made from cards opens again as it was made: its tempo, sound, count-in, beat and key, and its songs (Create; format 0.2.1)

**Fix (found in the owner's live check, 18 December).** A board made in Create, saved and opened again another day, came
back at the Audio panel's first choices (80 beats a minute and Clap, after being made at 40 on the wood block) and with
no songs: they are made from the cards, never added as files, and the project kept nothing of what they were made from.
Now a board's project keeps the music it was made with (format 0.2.1, `resources`, `docs/project-format.md` section 2.8):
the tune as a rhythm or pitch definition (its tempo, count-in, key and every card in reading order) and how it was played
(the instrument or pitched sound, and the steady beat). Opened where its cards are made, its Audio panel shows what it
was made with and its songs are made again: byte for byte the songs it was saved with. Opened in See Song, the message
says where to open it; opened where other cards are made, the panel says which cards it was made from and nothing is
made.

A board of held cards (bells, hand signs, stave and pitch cards) is known again from its music, not its pictures: a held
card's picture in the video carries its note and was drawn on the page that made it.

A file of 0.2.1 opens in a 0.2.0 build, which says it has a section it does not know and drops it if it saves again.

Tests: `rhythm-make.spec.ts` and `pitch-make.spec.ts` (new: a board saved, opened in a new page, comes back as it was
made, and saved again is the same project; a board opened where other cards are made says where it was made and makes
nothing); `project-resources.test.ts` (new: what a file may hold under `resources`, what is left out and why, and the
music from the compiler to the file and back); the format files of 0.2.1 (`test/fixtures/formats/0.2.1/`, with a board
made from cards whose card pictures are a one-pixel picture each, to keep the file small); `npm run compat-check` with the
0.2.0 build added (its expected loss is `resources`; a file older than a build's own format is brought up to it).
Expectations of the saved version (0.2.0 to 0.2.1): `c12-save-load.spec.ts`, `project-ids.spec.ts`, and the historical
fixture `f01-base`'s.

## Unreleased — A video or a save asked for straight after an Audio change waits for the new audio (Create)

**Fix (found in the owner's live check, 18 December).** On a board made from cards, a change on the Result view's
Audio panel (the sound, tempo, count-in, beat or key) makes the audio and the timing again a moment later. A video or a
save asked for in that moment was made from the project as it was: at the old tempo, or with the project replaced part
of the way through the video. Now it waits for the new audio, under the export overlay ("Making the audio again…"), and
goes ahead once the audio is ready; Cancel drops it, and the audio is still made.

Tests: `rhythm-make.spec.ts` (new: a video asked for at once is the video the new tempo makes, its sound byte for byte
and its frames; Save asked for at once saves the new timings; Cancel while it waits downloads nothing).

## Unreleased — Videos draw each picture at the size they show it: sharper at 720p and 1080p (slice B2)

**Intentional change ([visual], slice B2, criteria B2.2, B2.3, B2.8, B2.9).** A video drew each tile by cutting it out
of its page, which is kept at twice the board's size in points, and enlarging it: up to three times at 1080p (Spotlight;
the conveyor's tile being sung over twice). So boards came out soft in every 720p and 1080p video. Now, while a video
is made, each tile is drawn from a picture made at the size the video shows it:
- a board from a PDF: the tile is drawn again from the PDF at that size. On the test board, the tile being sung at 1080p
  has 5.9 times the edge detail it had (the variance of the Laplacian inside it);
- Follow the sheet: the page is drawn again from the PDF at the frame's width;
- a tile's own picture (a photo, say): it is made smaller from its original, as the browser's image decoder scales a
  picture. Drawing it on a canvas had scaled it more plainly and broken up its thin lines; the preview, the strips and
  the Define and Order views' pictures of a step get the same;
- a picture made at exactly the size it is drawn is copied to the frame pixel for pixel, on whole pixels (half a pixel
  from where it was at most), so nothing blurs it on the way.

Before a video's first frame, its frames are drawn once with nothing painted, to learn the largest size each tile is
drawn at (about half a second for a three-minute song); those pictures are made and held until the video is made, then
let go, and the board's PDF is closed again. Together they may hold 128 MB; past that the largest are made smaller
first. The preview draws as it did (every 640×360 golden frame is byte for byte unchanged). A board made of pictures
(PNG or JPEG pages) has nothing sharper to draw from, and a tile's own picture no larger than its tile is not enlarged
into another: both are drawn as before.

Also at 720p and 1080p: the lines that did not grow with the frame now do, as every other size in a frame does, so a
video looks like the preview: Follow the sheet's glow and the caption of a musical direction, the rings and dividers of
rounds and canons, and a hidden tile's mask margin.

pdf.js 6.5 kept the even-odd fill rule of a shape it did not draw because the shape was wholly off the canvas, and
filled the next shape with it: drawn one tile at a time, the test boards' plus signs came out with holes in them. The
build now fixes pdf.js (`vite.config.ts`, `pdfjsEvenOddFix`) and stops if pdf.js no longer has the code it fixes. The
same fix covers a page area that hides part of a page, which leaves that part off the canvas too.

Two known defects of video import no longer show, as a side effect: with micro's video, the capture now keeps a frame
for every step (KD03) and Apply crops every frame to the chosen tile (KD04). The capture and the matching did not
change, so a video whose highlight is as faint as micro's was could still lose steps.

Tests: `pictures-sharp.spec.ts` (new: B2.2 against the frame before this change, kept in `test/fixtures/reference/`,
and the same picture where it was; B2.3, every tile and page drawn from its PDF at 95% of its size or more in every mode
and in rounds, canons and a real export, nothing downsized, and everything let go after); `pictures-sharp-own.spec.ts`
(new: B2.8, six pictures, including a turned JPEG and a 6000 × 4000 photo, at 720p and 1080p, with a contact sheet;
B2.9, each tile keeps its file byte for byte); `pdf-reader.spec.ts` (each tile of every board and page-area fixture,
drawn on its own, is that part of the whole page); `harness.spec.ts` (the mask's margin); unit tests for the picture
sizes and `PdfReader.renderArea`; KD03's and KD04's tests are normal tests now. Golden frames updated: every
1920×1080 frame, `basic`'s 1280×720 frames, and `round`'s and `canon`'s at 1280×720; new: a hidden tile's mask at
1280×720 (`multipage-repeats`).

## Unreleased — Create's "Switch to the … cards" link becomes a switch that names both kinds

**Intentional change (the owner flagged the link as poor, 18 December 2026; the buttons sheet showed this switch).**
At the foot of each card maker, a small underlined link ("Switch to the syllable cards") led to the area's other kind
of card. It is now a switch that names both kinds, the one on show filled in and the other a link to its screen:
Fruit characters | Syllables, Bells | Hand signs, Stave cards | Pitch cards. It sits at the left of the row, in the
same order on both screens. On a phone it spans the row, like Make my video under it, each name on one line. The other
kind is still its own screen: a board never mixes the two.

Tests: `make-kinds.spec.ts` (new: all six screens, their order, the marked kind, the link and back, a 44 px target, the
text's contrast, the phone layout with no name wrapping); the four maker suites follow the switch instead of the link;
the card sets' names in `test/unit/grid-slots.test.ts` and `test/unit/stave.test.ts`.

## Unreleased — A short rhythm is counted in "knock, knock, 1, 2"

**Intentional change (the owner, 18 December 2026).** Where the four-beat count-in is longer than the pattern played
after it, it was four clicks. It is now four woodblock knocks, with a big 1 in yellow on the third and a big 2 in
orange on the fourth, then the pattern. That is Echo it back's two-beat level, for both the fruit characters and the
syllables, and the rhythm listening rounds, which play two cards. A pattern as long as the count-in or longer keeps its
four clicks, and its sound is unchanged to the sample. The number shows on the status line, where "Listen…" is, without
moving anything on the screen. Its dot lights in its colour, and the line says what it said before once the pattern
starts.
- In the few listening rounds whose two cards take three beats (syllables, Level 4, with a long note), the count is 1,
  2, 3 over the last three knocks.

Tests: `test/unit/exercises.test.ts` (the count-in for each pattern length; a woodblock or the click on the first
beat; every other sound unchanged); `rhythm-activities.spec.ts` (Echo it back Levels 1 and 2, a listening round, and its
replay after a wrong answer, with each number's colour, its dot's and the line's height).

## Unreleased — A video that cannot be recorded as it plays is made frame by frame, or the app says why (KD63 to KD66)

**A fix, found by the export smoke test (slice S).** See Song makes a video one of two ways. It encodes frame by frame
where the machine can do that faster than real time, and otherwise records the canvas as it plays. The progressive
practice video is always recorded. Recording failed in three ways, each found on CI in Firefox or WebKit:
- **The format (KD63).** The recorder was asked for "video/webm;codecs=vp8" or "vp9", lists that name no sound codec,
  and Firefox will not record a video with sound under them. The app now asks for VP9 with Opus, VP8 with Opus, plain
  WebM, MP4, and last the browser's own format, each in turn until one starts (src/runtime/recorder.ts). Before, a
  browser offering none of the four was asked for "video/webm" anyway. None has been seen, so the last try is a
  safeguard. Chromium's files are as before: VP9 video, Opus sound.
- **The sound (KD65).** A recording is timed by its sound's clock, and nothing checked that the clock ran. Firefox on CI
  kept its sound suspended, and so can a browser that lets sound start only on a click, as a locked-down computer
  may. The export then waited for good, "Rendering…" at 0% with no message. Now the sound is asked to start, and if it
  has not within two seconds, the recording stops.
- **No way back (KD66).** When a Full, Backing or stage video could not be recorded (no MediaRecorder, as in Playwright's
  WebKit on Linux; no format that starts; or no sound), the export ended with no video, though the browser could encode
  it frame by frame. Now it does, more slowly than real time on that machine, and later exports at that size go
  straight there. The progressive video has no frame-by-frame way yet, so where it cannot be recorded the app says why:
  "The sound would not start, so the video could not be recorded as it plays." or "Recording not supported or codec
  missing.".
- **What a failed recording left behind (KD64).** A recorder that would not start left the progressive video's
  "Rendering…" screen up for good, with no message. Now the screen closes and says why. Every recording also lets go of
  its canvas capture and its sound when it ends, made, cancelled or refused. Before, a refused one kept both, and a
  progressive video kept its capture running after it ended.

Tests: nine in `known-defects/result-exports.spec.ts` (KD63 to KD66). Chromium's recorder is made to refuse as Firefox's
does, to offer no format, never to start, or not to exist, and its sound is made never to start. Every canvas capture,
AudioContext and recorder the page makes is kept and checked. A stage video made frame by frame because the sound will
not start draws its own stage. `test/unit/recorder.test.ts` (new) covers the formats, in order, for a recorder like each
browser's, and the sound check. `export-smoke.spec.ts` makes the Full video both ways, each pinned, and the progressive
video, in every browser it runs in, rather than whichever way the machine's speed chose. It says where a failed export
stood, and its judge waits for the picture it draws. `environment.spec.ts` pins the two new formats in Chromium.

## Unreleased — Security: the build tools' patched versions (the app is unchanged)

`npm audit` reported three high-severity advisories in packages Vite uses to build the app, none of which reaches the
browser: postcss 8.5.16 (reading source-map files outside the project, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849),
nanoid 3.3.15 (loops with a negative or zero size, GHSA-28wg-ghj8-5hjv, GHSA-2v37-7h3g-55p8) and source-map-js 1.2.1
(a denial of service, GHSA-68fv-2mgg-jv7q). `npm audit fix` moves them, in the lockfile only, to postcss 8.5.35,
nanoid 3.3.20 and source-map-js 1.3.0; `npm audit` now finds nothing. The production build is byte-for-byte the same
before and after.

## Unreleased — A tile's own picture keeps its shape (KD52) [visual]

**Intentional change (slice B2, as the owner decided on 18 December: "stop the remaining stretching").** A picture
given to a tile was stretched to fill the tile's box wherever it was drawn, so a square picture on a tall tile came out
tall, and a wide one on a tall tile came out squashed. It is now drawn as large as fits, with its own shape, centred, at
all seven places a tile's own picture is drawn: the Define and Order views, the Order strip's thumbnails, the video in
every mode (Follow the sheet included), the board PDF and the board's images. "Keep picture shape" is unchanged: it
still reshapes the tile's box to its picture when the box is resized.
- Where the picture is drawn over the board (Define, Order, Follow the sheet, the board PDF), the tile is first made a
  white card, so the board's own art for that tile does not show around a picture of another shape.

Tests: `pictures-fit.spec.ts` (new, criterion B2.1: a wide picture on a portrait tile keeps its width:height within 1%
in the Define and Order views, the strip, all six modes, the board's images and the board PDF; undoing the fit at any
one of the seven places fails it); the KD52 test in `known-defects/result-exports.spec.ts` is a normal test now;
`characterisation/c05-define.spec.ts` compares two tiles showing the same picture where the picture is drawn, as the
picture no longer fills a tile of another shape. Golden frames updated: `multipage-repeats` only (its tile 3 holds a
square picture on a portrait tile), 51 frames.

## Unreleased — Security: pdf.js 6.5.438 (boards look the same)

**A dependency upgrade, as #75 proposed.** pdf.js, which reads board PDFs, had two published flaws that let a crafted
PDF run script in the page when it was opened: CVE-2024-4367, in every version before 4.2.67 (the app used 3.11.174,
with the published workaround switched on), and GHSA-hq66-cqwq-w95j, in 5.6.83 up to 6.2.108. 6.5.438 has neither.
- **The legacy build** of pdf.js is used, made by pdf.js for browsers without its newest JavaScript (the modern build
  needs Safari 17.4, which an older iPad has not got). It loads only when a PDF is opened, as before.
- **Boards look the same:** every golden frame is byte-identical, and the page reader still draws every page of every
  board and page-area fixture pixel for pixel as before.
- **The lint changed with it.** It held every PDF opened with `isEvalSupported: false`; pdf.js 6 has no such option (it
  compiles nothing). It now holds pdf.js at 6.2.108 or later, as `package.json` asks for it and as installed
  (`scripts/lib/pdfjs-version.mjs`). `codeOnly`, which the other code checks share, has a module of its own
  (`scripts/lib/code-only.mjs`).
- pdf.js 6 releases a document through the task that opened it: the page reader keeps that task.

Tests: `pdf-reader.spec.ts`, `harness.spec.ts` (the module harness's PDF oracle), `golden.spec.ts` (`GOLDEN_EXACT=1`),
`characterisation/c11-exports-ui.spec.ts` (the board PDF, read with pdf.js), `reopen.spec.ts`, `c02-upload.spec.ts`
and the upload known-defect tests, all passing; `test/unit/pdf-reader.test.ts` (real pdf.js 6 in Node);
`test/unit/pdfjs-version.test.ts` and `test/unit/code-only.test.ts` (new), in place of `pdf-eval-check.test.ts`.

## Unreleased — Pictures: made once and held in a bounded cache; a replaced picture reaches the video; a photo no longer fills the undo history

**Slice B1. Nothing on screen changes, except three fixes.** Each step's picture is made once, from its page or its
own picture, and held in a bounded cache (`src/images`) under an image key; steps that show the same tile share it.
The Sync and Result views and the exports hold the pictures they show, and let go when they are done.
- **A picture replaced in the Define view reaches the song (KD14).** Before, after Finish the conveyor and every mode
  but Follow the sheet kept drawing the old picture, the Order strip kept the old thumbnail (and a moved or resized
  tile its old crop), and a masked card kept the old picture's colour.
- **A photo on a tile no longer fills the undo history (KD62, found in this slice).** Each undo step held every tile's
  own picture as PNG text: one phone photo (4000 × 3000, a 7 MB JPEG) made every step about 38 MB, so a few dozen
  edits came to gigabytes. Undo now names each picture and holds it once, and gives each tile back the very picture
  it had.
- **After a video import, the picker lets go of its frames (KD07),** after Create and after Reconstruct
  automatically.
- Unchanged: the golden frames are byte-identical. The project file is unchanged (it never held these pictures).

Tests: `pictures-cache.spec.ts` (new: B1.3 to B1.6 and KD62), `test/unit/derivative-cache.test.ts` (new: B1.2);
the KD07 and KD14 tests in `known-defects/upload-define.spec.ts`, `known-defects/order-sync-stages.spec.ts` and
`known-defects/result-exports.spec.ts` are normal tests now, with a second KD07 test for Reconstruct;
`reopen.spec.ts` compares the Sync strip's pictures by their pixels, as their addresses are object URLs now;
`hooks.spec.ts` (the hook's `getUi` gains `videoFramesHeld`).
## Unreleased — Security: jsPDF 4.2.1 (the board PDF unchanged)

**A dependency upgrade, the first step of the Notation editor (its printing uses jsPDF).** jsPDF 2.5.1, which makes the
board PDF, had published advisories: a critical local-file-inclusion/path-traversal, two denial-of-service issues
(one a regular-expression DoS), and a cross-site-scripting issue in the DOMPurify it bundled. 4.2.1 has the fixes.
- What the app uses of it (a page per board page, the page's picture on it, the file saved) works as before: the
  board PDF is still one page per board page, 4/3 of the board's pixel size in points, holding one picture of the
  page.
- Still reported by `npm audit`, and not changed here: pdf.js 3.11 (arbitrary JavaScript on opening a malicious PDF,
  CVE-2024-4367). The app already opens every PDF with `isEvalSupported: false`, the advised mitigation, and the lint
  holds every call to it; moving to pdf.js 4.2 or later is proposed for B2, which reworks the PDF reader. The other
  findings are in the Node-only build tools of pdf.js's optional `canvas` package, which never reach the browser.

Tests: `characterisation/c11-exports-ui.spec.ts` (the board PDF's pages, size and picture, read with pdf.js) and
`c01-modes.spec.ts`, unchanged and passing; `build.spec.ts`.
## Unreleased — Reduce animation: one setting for the device, every See Song mode calmed, the Motion button fixed

**Intentional change, at the owner's request (2026-12-18):** calm motion is "Reduce animation", one setting per device,
shared by Resources and See Song; a single See Song video can still be set to reduce animation on its own.
- **One setting for the device** (`src/ui/reduce-animation.ts`). It follows the device's own reduced-motion setting until
  someone chooses it, then is kept in this browser.
  - In See Song it is the app bar's button, now **Reduce** (its full name, read aloud, "Reduce animation"). It says
    whether it is on (`aria-pressed`, KD46), it is kept after a reload (KD45), and it now calms the video and stops the
    app's scripted smooth scrolling, not only the page's CSS (KD44).
  - In Resources it is the teaching settings' switch, renamed from "Calm motion" to "Reduce animation: nothing grows or
    slides (on this device, in See Song too)". It is no longer a part of the teaching settings' record.
  - An old "Calm motion" chosen in Resources is carried over once, by whichever page opens first.
- **A video's own choice:** Style → General → "Animation in this video": As this device is set (the default), Reduced,
  or Full. It is saved with the project only when chosen, so a project that never chooses saves as it always did.
- **With it on, nothing in a video grows, slides, fades or glides.** A frame changes only at a tile change, a count-in
  beat or a duration-fill step (plan criterion 1a.8):
  - the conveyor's pop and hop dot are gone (as with reduced motion before), and the Duration fill rises in steps of a
    third of a second;
  - the title card, the intro fades and the stage title cards are cuts;
  - the phrase line does not slide (as before), the vertical mode steps to the next tile at each change, and Follow
    the sheet jumps at a change, with a steady glow;
  - count-in numbers hold still and change on the beat, counting every other beat above three beats a second.
- An export decides it once, at its start, so a whole video is either calm or not.
- **For devices with reduced motion switched on, the output changes:** every motion is calmed, not only the three that
  were (the pop, the hop dot and the phrase line's slide). Two golden frames show it: the reduced-motion intro of the
  conveyor (now the title card alone, instead of fading into the tiles) and of the phrase line (now empty until the
  first tile).
- With it off, every frame is as it was: the other golden frames are unchanged, byte for byte.

Tests: `test/e2e/reduce-animation.spec.ts` (new: stillness in every mode, the round and the canon, by fingerprints and
notes of every frame; the shared setting and the carried-over choice; the video's own choice and its saving; an export
deciding once); KD44 to KD46 in `known-defects/project-undo-settings.spec.ts` are now ordinary tests;
`characterisation/c15-theme-contrast-motion.spec.ts` (the button's fixed name and pressed state);
`characterisation/c10-result.spec.ts` (under reduced motion the fill holds through its first step); `resources.spec.ts`
(the switch's new name, kept as the device's setting); `test/unit/reduce-animation.test.ts` and
`test/unit/exercises.test.ts`; the golden frames `basic/reduced-conveyor-intro.png` and
`basic/reduced-phraseLine-intro.png`.

## Unreleased — Solfege is tied to no pitch: Notation is filed by pitch, and the teacher chooses the key

**Intentional change, at the owner's request (2026-12-18):** "Solfege shouldn't be assigned to a specific pitch anywhere."
- **Notation is filed by pitch.** In the code the stave's notes were filed under solfa names in C major (do … do-high
  for middle C … the C above), and so were the stave and pitch cards and their files (`staff-do.jpg`, `pitch-sol` …).
  Nothing on screen said so, but it tied do to C.
  - **Now** they are filed by pitch, c4 (middle C) to c5: the cards are `staff-c4` … `staff-c5` and `pitch-c4` …
    `pitch-c5`. The 24 files are renamed with their bytes unchanged, and the card script makes them again, byte for
    byte, under the new names.
  - They sound at their written pitch, not as a scale point in C. What is heard is the same: middle C is middle C.
  - Saved projects hold no card names (a project keeps its pictures), so nothing old needs mapping on load.
- **The teacher chooses the key.**
  - **Create:** a board of bells or hand signs has a **Key** list in its Audio panel: B flat to F, the keys Pitch's
    rounds use. It is C at first, then the key last chosen on this device. Do sounds on the key's note; the timing is
    the same in any key. A board of stave or pitch cards has no Key list: it is heard as written.
  - **Resources:** with "a new key each round" off, Pitch's rounds stay in one key the teacher picks ("Pitch, when
    the key stays the same: every round in"), C at first, instead of always C. Notation's rounds are heard at their
    written pitches whatever key Pitch is in.
- **Docs:** the delivery plan no longer says "do = C4".

Tests: `test/unit/stave.test.ts` (a guard: no stave note, Notation card, card file or Notation level is named by a solfa
syllable; the pitch table matches the stave); `test/unit/compile-pitch-board.test.ts` (a bells board in every key
offered, do on the key's note and sol a fifth above; stave and pitch cards at their written pitch whatever key is given;
`scalePointOf` undoes `midiOf`; the keys and their names); `test/unit/exercises.test.ts` (Notation's levels ask with the
same steps as Pitch's; a stave note at its own pitch in any key; the kept key); `test/e2e/pitch-make.spec.ts` (the Key
list, heard in the made song in C and then in D, kept for the next board; none for stave cards);
`test/e2e/resources.spec.ts` (the kept key, C and then D, heard; Notation at its written pitches).

## Unreleased — Accessibility: the canon picker's text can be read (KD54); zooming in enlarges the Define board (KD11)

**Two known defects fixed, as the delivery plan's accessibility batch.**
- **The canon picker (KD54).** Its pressed voice button and the voice badges on its strip are painted in the voice's
  colour. Their text fell under WCAG AA's 4.5:1: dark text on voice 2's red was 4.3:1, and the white V2, V3 and V4
  badges 3.9, 3.3 and 3.2:1.
  - **Now** each voice colour has a pair for buttons and badges (`src/ui/voice-colours.ts`): white on indigo and on a
    darker red (`#c62828`, 5.6:1); dark ink on green and amber (5.1 and 5.3:1).
  - The video keeps `VOICE_COLORS` for its lanes, so no video changes; the golden frames are the same.
- **Zoom in the Define view (KD11).** On a computer screen, Zoom in drew the board sharper but no bigger: the page's
  `canvas { max-width: 100% }` rule held it to its box.
  - **Now** the Define board is free of that rule. At zoom 1 it still fits the space, because it is sized to it; above
    1 it grows, and its box scrolls.

Tests: `test/unit/voice-colours.test.ts` (every pair reaches 4.5:1; the text is whichever of white and ink reads
better; the lanes keep their colours and only the red is darker; the voices wrap). The expected-fail tests for KD54
(`known-defects/result-exports.spec.ts`) and KD11 (`known-defects/upload-define.spec.ts`) are now ordinary tests, and
`test/README.md` marks both "fixed (pending release)".

## Unreleased — Pitch: the cards stand on a staircase, and a wrong tune keeps the pupil's cards, see-through

**Intentional change, at the owner's request (2026-12-17, as with Write the tune):** melodic dictation is about the
melody's shape, and Pitch's cards stood in a flat row, so a tune had no shape to see.
- **A staircase.** In Pitch's Aural perception and Melodic dictation (bells and hand signs), each slot stands as high as
  its card's step from do. The given first card stands at its step. Each card the pupil places rises to its own step,
  so they see their shape as they build it. A slot still to find waits at the foot, so the shape is never given away
  before it is answered. The row keeps room for the highest step from the start, so nothing below it moves. On a phone
  the row stays one line (broken over two, it would show no shape) and stands taller.
- **A wrong answer.** The slots move to the right cards' steps, and each card the pupil chose wrongly stays at its own
  step, see-through (45%), over the right one, so both shapes show together. It stays through "Listen to how it goes" and
  "Hear it with the cards". Each slot says both cards. A right answer shows the cards alone.
- A card gliding to its step is still with the teaching setting for calm motion, or the device's reduced motion.

Tests: `test/e2e/resources.spec.ts`: each card at its step, a slot still to find at the foot and back there after
Undo; a wrong tune's slots at the right steps with the pupil's cards see-through at theirs (position, transparency,
labels), kept through the replay; the hand signs; a right tune alone; the aural perception test's wrong card. The
screen-fit test (every screen without scrolling at three sizes) covers the widest Pitch levels.

## Unreleased — Write the tune: a wrong answer keeps the pupil's notes, see-through over the right ones

**Intentional change, at the owner's request (2026-12-17):** "when … you get it wrong, you need to show the selection
over the top of the correct ones with a decent amount of transparency so they can see the shape, as melodic dictation is
all about melody shape."
- **Before:** a wrong answer replaced each wrong card with the right one, so the pupil's own tune was gone.
- **Now,** for a tune on the stave (Write the tune, and Hear and find, its two-note form): every note the pupil wrote
  stays, drawn over the right card as a see-through note head (with its ledger line) in ink with a firmer edge. The right
  notes stay solid, and the stave shows through the pupil's, so the right melody's shape and the pupil's are seen
  together. It is no bell's colour: a colour is a scale point. The slots keep their right and wrong marks; each says both
  notes ("G on the stave; you chose E"); the status says "The right notes are shown, with yours over them."
- A right answer shows the notes alone, as before. Pitch's Melodic dictation (bells and hand signs) is unchanged: its
  cards stand in a row, with no height to compare.

Tests: `test/e2e/resources.spec.ts` (a wrong Write the tune: every slot is the right card with the pupil's note over it,
marked and said; the picture itself: the right note solid, the pupil's grey, the stave line showing through it; a right
answer: the notes alone; Hear and find answered wrongly).

## Unreleased — Create: pitch cards; the stave notes are always black (do is scale point 1, not C)

**Intentional change, at the owner's request (2026-12-17).**
- **Pitch cards.** `/resource-creator-pitches/` is a board maker of its own, with the pitch cards C to High C. Each card is
  held for the length chosen, as a bell is. It is paired with the stave cards: "Switch to the pitch cards" and "Switch
  to the stave cards". The cards are drawn by the app (`drawPitchCard`) and saved as files by
  `docs/brand/make-stave-cards.mjs`.
- **A free band at the top of every pitch card.** A held card says its length there, so the pitch sits a little lower
  than before, as a stave card's notes sit below theirs. The answers in Read the note use the same drawing, so they
  look the same.
- **Nothing colours the stave notes "with do on C" any more.** The owner: "Do isn't C, it's scale point 1." A bell's
  colour marks a scale point, and moves with the key (#68 has the Pitch activities change key each round); a note on
  the stave is a fixed pitch. So the teaching setting **"Colour the stave notes like the bells, with do on C"** (off at
  first, since #63) is gone, with the drawing of coloured stave notes. A record kept on a device that chose it keeps
  its other choices; that one is not read. (A colour box planned for the Notation board maker was dropped for the same
  reason before it shipped.)
- **Quick changes of "Show the word" or "Show the pitch" are made in turn.** A swap takes a moment to draw and replaced
  the pictures as it found them, so turning the box off and on again quickly left the words hidden, and a card pressed
  just before the box changed kept its old picture. Placing a card, the box's swap and Make my video now run one at a
  time, in the order asked, each as the controls were when it was pressed.
- **Files.** The 16 stave card files are byte-identical; 8 pitch card files are new, each with a provenance record.

Tests: `test/e2e/pitches-make.spec.ts` (new: the tray, links both ways, lengths and timing, the length drawn in the
band without touching the pitch, every card's band free), `test/e2e/notation-make.spec.ts` (no box colours the notes;
quick changes of "Show the pitch"; the link), `test/e2e/resources.spec.ts` (Write the tune with an old record that chose
the colours; no colour among the settings; the pitch card files match the drawing), `test/e2e/build.spec.ts` (the card
files), `test/unit/stave.test.ts` (the sets; no coloured stave file), `test/unit/exercises.test.ts` (no colour setting;
an old record keeps its other choices) and `test/unit/compile-pitch-board.test.ts` (the pitch cards' notes).

## Unreleased — Pitch is heard in a new key each round (movable do)

**Intentional change, at the owner's request (2026-12-17).** In movable do the steps between notes are what is taught:
"a perfect fifth is a perfect fifth regardless of where it starts" (the owner). The Pitch activities (aural perception
and melodic dictation, with the bells or the hand signs) are now heard in a new key each round:
- do sounds anywhere from the B♭ below middle C to the F above it, never in the same key twice running;
- every note keeps its step from do;
- the first card is still shown and heard first, so it is the reference the next notes are heard against.

A new teaching setting, **"Pitch: a new key each round (do moves; the steps between notes stay)"**, is on by default. Turned
off, every round is in C, as before. Notation is unchanged: a note on the stave is a fixed pitch, so its activities are
always in C.

Tests: `test/unit/exercises.test.ts` (a fifth stays a fifth in every key; the keys' range, seed and no repeats; the
setting) and `test/e2e/resources.spec.ts` (the pitch the page plays, measured, in the round's key; in C with the setting
off; Notation in C).

## Unreleased — every presentation mode offers the settings it uses

**Intentional change, at the owner's request (2026-12-16).** Until now every mode but the Conveyor hid six of the nine
groups of settings (Main tile, Next tiles, Previous tiles, Extra cues, Round, Canon), because those modes did not read
them. Now they do, and each mode offers what it uses:

| Mode | Main tile (size) | Next / Previous tiles (size, fade) | How many ahead / behind | Extra cues | Round, Canon |
|---|---|---|---|---|---|
| Conveyor | yes | yes | yes | all three | yes |
| Spotlight | yes | no (one tile) | no | Duration fill, Beat pulse | no |
| Phrase line | yes | yes (to come / already sung in the row) | no (the row is the row) | Duration fill, Beat pulse | no |
| Now / Next | yes | Next only | no | Duration fill, Beat pulse | no |
| Vertical | yes | yes | yes | Duration fill, Beat pulse | no |
| Follow the sheet | no | no | no | no | no |

The settings act as factors of each mode's own look, so at their defaults a mode looks exactly as before (the golden frames
are unchanged). The other modes always ring the tile being sung, so "Active card and ring" stays a Conveyor choice; Round and
Canon need the Conveyor's lanes. A control a mode does not use is not shown in it (`data-modes` in the markup).

## Unreleased — tapping: on the beat within a tenth of a beat, green and full points; further off amber, half points

**Intentional change, at the owner's request (2026-12-16).** In Keep the beat, Tap the rhythm and Echo it back a tap
90% accurate or better (within a tenth of a beat either side: 0.075 s at 80 beats a minute) is on the beat: green, full
points (100). A tap further off, but nearer that sound than any other, is early or late: amber, with an arrow saying which
way, for half the points (50; a long note let go too soon is also half). Before, on time was within 15% of a beat (or
10% on "Standard"), early or late scored 60, and a tap more than 30% off did not count at all. The Teaching settings'
**Generous / Standard** choice is gone, replaced by a line saying the rule; a device's delay is still allowed for by
**Check the tap timing**, which matters more now: an unchecked speaker delay of more than about 0.075 s turns every tap
amber.

Tests: `test/unit/exercises.test.ts` (the rule, the points, the old setting not read) and
`test/e2e/rhythm-activities.spec.ts` (green and amber marks, the points, the rule in the settings).

## Unreleased — the style drop-down no longer folds by itself when Enter is pressed twice quickly

**A fix.** Choosing a group in the Result view's style drop-down opens that group's drawer, and the browser reports the
opening a moment later (a `toggle` event), which folded the list. If Enter was pressed on the face again before that
report came (the browser handles input first), the list came back and was then folded behind the person's back, with
the face saying it was shut. The drop-down now remembers which groups were on show when it last brought itself in step,
so a late report of a group it opened itself changes nothing; a group opened any other way (undo, a script) still folds
the list, as before. This race made `c10-result.spec.ts:408` fail now and then (it failed once on `main`). Tests: a new
test in `test/e2e/characterisation/c10-result.spec.ts` forces the race every time (both presses in one task); it fails
without the fix.

## Unreleased — the start menu says "pitch names", not "letter names"

**Intentional change, at the owner's word (2026-12-16).** The owner calls C, D, E … pitches, not letters, so the Pitch
card on the start menu and its page now read "Solfege, pitch names and singing" (the owner's own line, one word
changed). The design reference page and the delivery plan say the same; the mock-up picture in
`docs/design/start-menu/` was made before and still shows "letter names". Tests: `test/e2e/hub.spec.ts`.

## Unreleased — the video's note badge: white, with larger, plainer notes (restored)

**A fix: a change that never reached `main`.** The owner found the notes in the corner of a held card, in the video, too
small and thin. They were redrawn (a white badge with a dark edge, a fifth of the card wide, the note larger and plainer)
and the owner was told so, but that commit was pushed to #58's branch 21 seconds after #58 merged, so it never reached
`main`, which kept the small dark badge with thin white notes. It is restored here, in the corner each set of cards
leaves free (the top right of a stave card). Tests: `test/e2e/pitch-make.spec.ts` and `test/e2e/notation-make.spec.ts`
check the badge in the video (white, with a dark note in it; the old dark badge fails them), and
`test/unit/stave.test.ts` checks that it clears the stave at its real size.

## Unreleased — Notation names its notes by their pitches; the stave notes are black unless their colour is chosen

**Intentional change, at the owner's request (2026-12-16).** The owner teaches with movable do: do is wherever the key
puts it. A note on the stave is a fixed pitch, so it has no solfa name of its own, and a bell's colour on it would name
the wrong note in any key but C. The notes are called by their pitches (C, D, E …), never "letters". In Notation:

- **The stave cards** show each note's pitch (C, D, E, F, G, A, B, C) beneath it, not its solfa, and the note is black.
  Create's stave cards (`/resource-creator-notation/`) are redrawn so and named C to High C; the box that hides the
  pitch is **Show the pitch** ("Showing the notes without their pitches"). The board maker no longer makes coloured
  stave cards. The cards with no pitch written are unchanged, byte for byte. A board made before keeps its pictures.
- **Read the note** is answered with **pitch cards**, drawn by the app (the pitch written large; the C above middle C
  has "high" over it), not with the bells or the hand signs: "Which pitch is it?". A kept link to it in the bells or
  the hand signs opens it with the pitch cards (`#notation/reading/pitches`).
- **Hear and find** and **Write the tune** are answered with the stave cards, now with their pitches.
- Notation's levels are the same steps as before, named by pitch ("C, G or high C: higher, lower or the same"; "C
  (below the stave), G (the second line) or high C (the third space)").
- **Teaching settings:** colouring the stave notes is a choice of its own, **off** unless chosen: "Colour the stave
  notes like the bells, with do on C". The old choice (on unless turned off) is not carried over, so every device starts
  with the notes black. "Show the words …" now says "… and the pitches under the stave notes".

Pitch is unchanged: the bells and the hand signs are solfa, and do still sounds as C there.

Tests: `test/unit/stave.test.ts`, `test/unit/exercises.test.ts`, `test/e2e/resources.spec.ts` and
`test/e2e/notation-make.spec.ts` follow the pitches, the colour choice and the redrawn cards; a browser test checks
that no Notation screen (the activities, the levels, a round, the settings) says "letter".

## Unreleased — Rhythm: keep the beat, tap the rhythm, echo it back; long notes and rests

**Intentional change, at the owner's request (2026-12-16).** Rhythm's Resources gain three activities in which the
pupil taps, and Rhythm now offers five, in this order: **Keep the beat**, **Tap the rhythm**, **Echo it back**, Aural
perception, Rhythmic dictation. A take is four rounds a level (three right in four passes).

- **Keep the beat:** a count-in, then eight beats to tap on the big pad (a tap, a click, or the space bar). The levels
  take the supports away in turn: the click and the light all the way; the light only; the click only; both for four
  beats, then on your own. The tempo is the teacher's setting.
- **Tap the rhythm:** the cards are shown all the while. After the count-in the rhythm is heard, each card lit as it
  sounds; then, as the beat runs on, the pupil taps it, pressing and holding a long note (ta-a, ta-a-a-a). A silent
  beat (Shh) is not tapped. Hearing it first is part of every round, not help.
- **Echo it back:** the rhythm is heard with its cards hidden, then the beat runs on for the pupil to tap it back; the
  cards are shown afterwards.
- **Marks:** each sound is marked on time, early, late, short (a long note let go too soon) or missed. Extra taps cost
  a little. A round is right when every sound is tapped, every long note held, with at most one extra tap. A line says how it went ("6 of 8 on time · a little late · 1 extra tap"). Try again counts as help.
- **Long notes and the rest in every rhythm activity:** the Syllables levels bring in ta-a and ta-a-a-a (a top level in
  perception and dictation, eight beats long). The Characters levels bring in Shh, so a pattern never mixes the two card
  sets. Patterns with long notes are hummed, a held tone, because a clap cannot be held: ta-a clapped sounds like ta and
  a rest.
- **Teaching settings, Time:** tap timing, generous or standard. **Check the tap timing** measures the device's delay
  (its speaker and screen) from taps along with twelve clicks, and allows for it in every tapping activity: a separate
  timing setting, apart from the tempo. On a phone the three groups of settings are drawers, one open at a time.

The activity tiles are three across (Rhythm's five make three and two), and compact rows on a phone.

Tests: `test/unit/exercises.test.ts` (rhythm timing, tap judging, delay, tracks, levels) and
`test/e2e/rhythm-activities.spec.ts` (new). The fit tests now use the browser's own visibility check, so controls inside
a closed drawer are not counted.

## Unreleased — Resources and Create behind each area; listening and reading activities; Notation

**Intentional change, at the owner's request (2026-12-16).** On the start menu, **Rhythm**, **Notation** and **Pitch**
each open a page of their own (`/#rhythm`, `/#notation`, `/#pitch`) with two cards: **Resources** (ready-made
activities, `/resources/#<area>`) and **Create** (the area's board maker). **See Song** still opens the app. An old
`/#rhythm` or `/#pitch` link now shows the area's page instead of going straight to the board maker (one more click to
Create).

**Notation's Create** is a new board maker, `/resource-creator-notation/`: stave cards drawn by the app (a treble clef,
do as middle C on a ledger line up to the high do), each note in its bell's colour with its word, or plain black with
"Show the word and colour" off. Each card is held for the length chosen, as a bell is; the length is drawn in the
card's top-right corner, above the stave, as the clef is on the left and the word at the bottom.

**Resources**, eight rounds a level, levels from easy to hard:
- Rhythm and Pitch: **aural perception** (the first card appears as it sounds; the next sound comes with no card, and
  the pupil picks its card) and **dictation** (the first card shown, the rest built in order, with Undo). The next
  sound is the same card again (unison) in one or two rounds of each eight, never two rounds running, and otherwise a
  different card. Rhythm uses the fruit characters or the syllables; Pitch the bells or the hand signs. Level 1 of
  Pitch is do, sol and the high do: far apart, so it is higher, lower or the same.
- Notation: **read the note** (a note on the stave, answered with its bell or hand sign), **hear and find** and
  **write the tune** (answered with the stave cards).

How a round works: the cards light in step with the sound, as in the videos, and no card can be answered before it is
heard. No answer follows from the card shown: every level has at least three cards to choose from, so after any first
card any card could be next, the same one included, and over a level every card is asked about equally often (never
three times running). A tune or a rhythm may repeat a card, less often than it moves. A quicker right
answer scores more (100 within a second, down to 20); a calm bar shows it. A wrong answer shows the right cards and
plays the pattern again with them lit. The score screen says, round by round, **right without help**, **right after
hearing it again** or **not yet**, and keeps each level's best score on the device only.

**Teaching settings**, each a separate switch and kept on the device:
- what is seen: light the cards; show the words on the hand signs and stave notes; colour the stave notes;
- what is heard: offer "Hear it again"; replay after a wrong answer; play the note when reading;
- time: speed (slow, steady, quick); count in before a rhythm; score by speed; calm motion.

Every screen has its own address, so Back and Forward work and a teacher can link to one level. Every screen fits
without scrolling on a computer (1280 x 720), a tablet (768 x 1024) and a phone (390 x 800).

Tests: `test/unit/exercises.test.ts`, `test/unit/stave.test.ts`, `test/e2e/resources.spec.ts` and
`test/e2e/notation-make.spec.ts` (new). `test/e2e/hub.spec.ts`, `site-root.spec.ts`, `rhythm-make.spec.ts`,
`pitch-make.spec.ts`, `build.spec.ts` and `test/unit/hub-views.test.ts`, `grid-slots.test.ts`,
`compile-pitch-board.test.ts` follow the new pages and cards. The card-set pairing test now applies to sets that name
another version: the stave cards have no "Switch to" link.

## Unreleased — the audio is chosen on the video screen, not on the board

**Intentional change, at the owner's request (2026-12-16).** For boards made from cards (Rhythm, Syllables, Pitch, Hand
signs) the tempo and the instrument are no longer on the board screen, which now only places cards (and, for Pitch, sets each
card's length). The Result (video) screen has an **Audio button, below Style** (a speaker), that opens a panel with:
**the sound** (Rhythm: clap, wood block, claves, hand drum, shaker; Pitch: bell, xylophone, soft organ, which is held for
the card's whole length), **the tempo** (40 to 160), **the count-in** (none, 1, 2, 3, 4, 6 or 8 beats) and **the steady
beat** on or off with the sounds (off: the Full video is the sounds alone; the Backing video is always the beat). A change
makes the audio and the timing again in place a moment later, keeping the style chosen for the video, and the choices stay
through Back to the board and Make my video again. Make my video's first video uses 80 beats a minute, a four-beat count-in,
the beat on, and a clap (Rhythm) or a bell (Pitch). The Style and Audio panels take the same place, so one is open at a time.

## Unreleased — in the video a held card shows the note that long

**Intentional change, at the owner's request (2026-12-16).** On the Pitch boards (the bells and the hand signs) a card
still says its length in words on the board ("2 beats"); in the video it shows **the musical note that long** in the
same corner: a crotchet for one beat, a minim for two, a dotted minim for three, a semibreve for four. "Make my video"
builds the project from the note pictures (drawn by the app, not picture files), so Back from the video shows the notes
on the board; the "Show the word" box and undo keep working on them.

## Unreleased — the syllable cards and the hand signs, each on a screen of their own

**Intentional change, at the owner's request (2026-12-16).** Two more versions of the board maker, each with cards the
owner supplied: `/resource-creator-syllables/` (ta, ta di, ta ka di mi, ta ka di, ta di mi, ta mi, ta-a, ta-a-a-a: ta-a
lasts two beats and ta-a-a-a four, the others one beat with their sounds where the syllables say) and
`/resource-creator-handsigns/` (the hand signs for do, re, mi, fa, sol, la, ti and the high do, each a pitch held for the
length chosen, as the bells are). **A board never mixes kinds**: the fruit characters and the syllables are different
screens, as are the bells and the hand signs, so each maker has a link to its other ("Switch to the syllables") and nothing else crosses over. The menu is unchanged (Rhythm opens the characters, Pitch the bells).
**The hand-signs screen has a "Show the word" box** (on by default): off, the tray and the hands already on the board change to the owner's wordless pictures (one undo step, so one kind at a time is on a board), and so do the video's. The The sixteen cards are kept as supplied under `docs/brand/` with
1024 px copies and provenance records (the owner is asked to confirm, for this later batch, that no third-party material
was an input). Not heard: the syllable cards' timings (for ta ka di, ta di mi, ta mi) are my reading of the notes on
each card (ta ka di: sounds on the first three sixteenths; ta di mi: on the beat, the half and the last quarter;
ta mi: on the beat and the last quarter), for the owner to check.

## Unreleased — Pitch: make your own board from the bell cards, each note held for as long as you choose

**Intentional change, at the owner's request (2026-12-16).** The Pitch tile on the menu opens the Pitch version of the
app, `/resource-creator-pitch/`, in place of the "first sets are being made" page (which is gone; `/#pitch` forwards, as
`/#rhythm` does). It is the same board maker as Rhythm's: the owner's eight bell cards (do, re, mi, fa, sol, la, ti and
the crowned high do) in a tray along the bottom of the Define view, a click dropping a card into the next empty slot,
Add page, a tempo, Make my video, and Back from the video to the cards. What differs is what a card means: **each card
is one pitch, held for a number of beats you choose (1 to 4) when you place it**, written on the tile ("3 beats") and so
in the video. The video's Full track is the beat and a bell at each card's pitch (do is middle C, movable do in C major);
the Backing track is the beat alone. There is no instrument to choose (the notes are bells). The eight cards are added
as supplied under `docs/brand/pitch-cards/` with 1024 px copies in `src/teach/cards/` and provenance records.

Not done: a rest card (none among the eight), a choice of key, changing a placed card's length (take it off and place it
again), letter names. Tests: `test/unit/compile-pitch-board.test.ts` (timing, pitch by frequency analysis, the Backing
track), `test/e2e/pitch-make.spec.ts`; the menu's tests and `hub-views` follow the Pitch page's removal.

## Unreleased — the app's address is /resource-creator/; Rhythm is its own version, and its Back skips Sync

**Intentional change, at the owner's request (2026-12-15).** The app moves from `/seesong/` to `/resource-creator/`
(address only: the tab title, the menu's "See Song" tile and the logo keep their names). Each area's version of the app
has its own address: `/resource-creator-rhythm/` is the Rhythm board maker (it replaces `/seesong/?make=rhythm`).
Old links keep working: `/seesong/` forwards to `/resource-creator/`, and `/seesong/?make=rhythm` to
`/resource-creator-rhythm/`, each keeping any other query and the hash. The Rhythm version is the same page and the same
script as the app (the build emits a copy of the page; the version is read from the address), so nothing is loaded twice.

**In the Rhythm version, Back from the video goes to the board of cards (with its tray, tempo and instrument), not to the
Sync step**, which the version has no use for; Make my video then works again from there. The main app's Back still goes
to Sync. The Rhythm version's step bar stays hidden.

Tests changed with it: every spec that named `/seesong/` (the shared helper `APP_PATH`), the menu's Rhythm tile
address, the build's chunk name, and new cases for the forwarding, an unknown version (404) and Rhythm's Back.

## Unreleased — Phrase line shows where the next row starts

**Intentional change, at the owner's request (2026-12-15), for every project:** in the Phrase line presentation, the
first tile of the *next* row now appears small and dim above the *last* tile of the row being sung, for as long as that
row is on screen, so the singer sees where the line picks up. The last row shows nothing (no row follows). It is a
picture only (no caption, no ring) and slides and fades with the row. Drawing only: no setting, no project-format change.
Exports match the preview. The Phrase line golden frames of the multi-row fixtures changed with it (their own commit);
`test/e2e/phrase-next.spec.ts` checks the look-ahead and its absence on the last row and on a one-row board.

## Unreleased — Rhythm opens into a board maker: cards, Add page, a tempo and a choice of percussion

**Intentional change, at the owner's request (2026-12-14): the Rhythm tile on the menu opens the board maker directly; the
Rhythm page and its three example sets are gone.** (`/#rhythm` and `/?menu#rhythm` still land in the board maker.) The
sets' own code, listing, tests and recorded audio were removed with them; the Rhythm music code they shared (rhythm
definitions, the synth, the project compiler) stays, and is what times a board.

- **The board maker** (`/seesong/?make=rhythm`): a blank A4 page with its grid (4 across, 6 down) as dashed guides, and the five
  Rhythm cards (Beet, Cherry, Pineapple, Avocado, Shh) in a tray along the bottom. A click drops a card into the next empty
  slot (one emptied by Delete first); a full page says so; **Add page** adds a blank page. Placements and pages are undo
  steps. Empty slots are guides, not tiles, so only the cards you place are saved.
- **No tapping: a tempo and an instrument time it.** Each card lasts one beat and fills it with its own syllables (ta; ta di; ta ki
  da; ta ka di mi; Shh is a rest). You set the tempo (40 to 160 beats a minute, 80 to begin) and choose the percussion for the
  syllables: **Clap, Wood block, Claves, Hand drum or Shaker**. **Make my video** reads the cards in reading order (page by page,
  top to bottom, left to right), after a four-beat count-in, and opens the ordinary Result view with the Full track (the clicks and
  the instrument) and the Backing track (the clicks alone) made in the browser. From there it is an ordinary project: restyle it and
  export the Full and Backing videos. A picture you add yourself is kept on its page but has no beat, so it is left out of the timing.
- One production line, a different resource per area: the tray is fed by `src/teach/resource-sets.ts` (Rhythm's five cards,
  and what each means in time); Pitch's and Notation's cards will plug into the same tray. The board maker's code is a separate
  file the app fetches only for `?make` (the app's entry grows by about 1 kB).
- **Intentional change to printable boards:** the PDF and the images ZIP now cover every page (a one-page board downloads as before).
  The tray and guides belong to the session that started the board; a saved board reopens as an ordinary project.
- Tests: `rhythm-make.spec.ts` (browser), `compile-board`, `instruments` and `grid-slots` (unit). Removed with the sets:
  `rhythm.spec.ts`, `teach-catalogue`, `rhythm-library` and the set half of `open-set` (now `open-made`) tests, and the three sets'
  entries in `test/expected/pcm.json`.

## Unreleased — The site opens on the start menu

**Intentional change: `https://www.seesong.co.uk/` now shows the start menu** (Rhythm, Notation, Pitch, See Song) instead of
sending every visitor straight to the app, at the owner's instruction of 2026-12-14. See Song is one choice away at
`/seesong/`, which is unchanged; a bookmark of `/seesong/` opens the app as before, and a bookmark of `/` now opens the
menu. `/?menu` (the menu's old, hidden address) still shows the same page, and `/#rhythm`, `/#pitch` and `/#notation`
open those pages directly. The root page no longer redirects, so Back from the app returns to the menu.

- **The menu's visits are counted** like the app's (`@vercel/analytics`, a 2.6 kB chunk; the menu's script stays well
  under its 30 KB limit), and a visitor's referrer is no longer lost to a redirect.
- **Said plainly:** Pitch and Notation lead to pages that say the first sets are being made; the credit wording for the
  Rhythm syllables is not on the site yet (the owner's to state); Safari export has not been checked on a real device;
  the app's header has no "back to the menu" link yet (the browser's Back button does it, and is tested).
- Tests: `site-root.spec.ts` is rewritten for a menu-first site (the redirect cases become "/ is the menu", the query and
  hash are kept, `?menu` and every other query show it, See Song leads to the app and Back returns, no redirect can loop);
  the hub test about not downloading pictures on the way to the app is gone with the redirect; `build.spec.ts` checks the
  production root page the same way.

## Unreleased — One theme: a softer dark; no light mode, no Contrast button

**Intentional change, at the owner's request (2026-12-14): the app and the start menu have one look, the dark theme
made lighter, and nothing to switch it.** Removed: the Dark/Light button and the light palette; the Contrast button and
its black, yellow and cyan inversion (about 40 rules); the use of the computer's light/dark setting; the stored
`wm-theme` choice (an old saved value is ignored). The ground goes from `#15132f` to a mid indigo, `#2b2866`, the
surfaces and tiles step up from it, and every text pair the tests read is still at 4.5:1 or better.

- **Said plainly:** this takes away a choice some readers rely on, light text on a dark ground is harder for some people
  with astigmatism and in bright rooms, and the Contrast option was an accessibility aid. The computer's own
  forced-colours mode (a system setting) is still honoured by the menu page. The Motion button is unchanged. Exported
  videos are unchanged (their frames do not read the page's theme; the exact golden frames pass).
- Known defects KD47 (Contrast not remembered) and KD48 (Contrast and theme buttons do not report their state) are
  closed because the buttons are gone; their tests were removed, KD49's test now covers the Motion button alone.
- Tests: the theme and contrast cases in `c15` become one "there is one theme" case; `c17` reads the one theme (the
  header has six tools, not eight); `c18` checks that the dark-bar logo shows whatever the computer asks for or an old
  save says; the menu and Rhythm page read-at-4.5:1 tests run under each preference and expect dark; the committed
  start-menu reference page and mock-up picture are redrawn in the new colours.

## Unreleased — Keep picture shape (Define view)

A tile that carries a picture of its own (a picture added with "Add your own image as a tile", or one put on a
tile of the board) now has a round toggle over the middle of it while it is the only tile selected. **On, the
default, dragging the corner handle keeps the picture's shape; off, the two sides are resized freely, as before.**
It changes no project format and no export, and the setting is not saved: a reopened project starts with it on.

### Intentional changes

- **The toggle** ("Keep picture shape", a 44 px round button with `aria-pressed`, a locked or free picture for its
  icon, and its own white face and ring so it reads on any picture and in every theme). It is shown for one
  selected tile with a picture of its own and for nothing else (not for a tile cut from a board, not for two
  tiles, not for none), stays over the middle of the tile when the board is zoomed, panned, resized or turned on a
  phone (just above the tile when the tile is under about 72 screen pixels across), and is reachable by Tab, Space
  and Enter. Pressing it neither moves nor deselects the tile.
- **Turning it on** makes the box the picture's shape, as large as fits inside the box it had, centred in it.
  **Dragging the handle while it is on** scales the box in the picture's shape from its top-left corner, by whichever
  way the pointer moved further, never under 10 px a side. A picture that was stretched before (a box that is not
  its shape) takes its own shape at its first resize while the toggle is on.
- **Adding a picture now keeps its shape.** The new tile used to be stretched to the grid slot's width and height;
  it is now the picture's shape, as large as fits inside the slot, centred in it. (**Replacing** a tile's picture
  still keeps the box exactly as it was.) Pressing the toggle takes an undo snapshot, so Undo brings back the box and
  the setting from before a press. A free resize still takes none (slice B3), so a press first records the box as it
  then is. Adding a picture still takes none, as before.
- The pure arithmetic is `src/geometry/keep-shape.ts` (`fitInside`, `resizeKeepingRatio`), a new pure layer.

### New tests and checks

- `test/unit/keep-shape.test.ts` (11): worked cases and seeded property runs (the shape within a tenth of a pixel
  over 300 drags per shape, never under 10 px, inside the box, centred).
- `test/e2e/characterisation/c05-define.spec.ts`, nine tests under "keep picture shape": where the toggle is shown;
  adding a wide and a tall picture to a 246 x 319 slot; five seeded drags on and off; that pressing it moves and
  deselects nothing and is undone and redone with the box; keyboard; replacing a picture; zoom, pan and a 390 px phone;
  its ring, halo and face in light, dark and high contrast; and that a saved project carries no trace of it. Six
  deliberate breaks of the code (resize ignoring the lock, adding without fitting, no snapshot on a press, not
  following a resize, shown for any selection, no refit when turning on) were each caught.

### Tests whose expectations changed

- `c05-define.spec.ts`, "custom picture ... adds a tile in the next grid slot": the added tile is the square
  picture's shape inside the 246 x 319 slot (246 x 246, centred in it), not stretched to 246 x 319.

## Unreleased — Result settings are one drop-down

The drawers (below) left the Result settings all or nothing on a wide window: the
panel started open with all nine groups open, so a teacher saw every setting at
once, or none by shutting the whole panel. A first answer, a stack of nine rows with
one group open at a time, was shown on a phone and was not what was wanted: nine
tall rows still filled the page, and an opened group sat in the middle of the stack.
What was asked for is all the groups in a single drop-down menu: choose one, and its
controls show underneath. This is an intentional change to how the settings are
chosen and shown. It changes no project format, no stored setting, no export and no
drawing code: the controls inside the groups are the same elements with the same
ids, and the golden frames are untouched.

### Intentional changes

- **One drop-down in place of nine rows.** The panel is the drop-down's face
  ("Choose a setting", or the picture, name and small note of the group on show) and,
  under it, the group chosen. Pressing the face brings back the list of the nine
  groups: a picture and a name each, the small note for four of them, and an "On" mark
  for a group with something switched on, as the shut drawers had. Choosing one folds
  the list and shows only that group, directly under the face. Escape folds the list
  when a group is chosen. The face and the rows are ordinary buttons, so Space and
  Enter work; after a choice the focus stays on the face, so the next Tab goes into
  the group's own controls. The panel's own title row is gone: it was a second switch
  for what the Style button already does.
- **Everything starts shut, at every width.** Before, only a window 760 px wide or
  narrower started shut; a wider one opened the panel and all nine groups. Now the
  Result screen opens with the Style button, and Style opens the list. A shut panel
  takes no room, so on a wide window the picture has the width.
- **Short desktop windows show the list as two columns of names.** On a window 900 px
  wide or more and between 540 and 760 px high, nine rows (about 430 px) do not fit the panel
  (about 340 px at 1280 × 720), so there the rows are two columns without their notes,
  and the note shows on the face once a group is chosen. Taller windows and phones keep
  one column with the notes.
- **The Style button says whether the panel is open** (`aria-expanded` and
  `aria-controls`); before it only changed colour. The chosen group is kept while
  Style shuts the panel and opens it again, and is forgotten when the Result view is
  left and entered again.
- **Undo, redo and putting the pictures back no longer reset the panel.** The Result
  view reset its panel every time it was set up, and undo and redo set it up again, so
  on a phone pressing Undo while adjusting a setting shut the panel (and on a wide
  window it opened every group). The panel is now reset only when the view is entered.
- **Follow the sheet and the other full-frame modes** do not offer the six groups that
  only apply to the conveyor (their drawers were hidden before). If one of them was
  chosen when the mode changes (an undo or a redo can do it), the list opens instead
  of showing an empty panel.
- **Names for a screen reader.** The face is labelled "Settings group:" before the
  name of the group on show, and each group is named by its own heading, which the
  hidden rows used to carry. In high contrast the keyboard focus ring on the face and
  the rows is yellow: the app's indigo ring is 3.0:1 on high contrast's black panels
  and 2.3:1 on the chosen row. The same indigo ring is under 3:1 on every other
  control in high contrast; that is older and is left as it is here.

### Tests

- `@C10` "Result view: settings drop-down" (`characterisation/c10-result.spec.ts`)
  replaces "settings drawers" and is thirteen cases:
  - nine groups, in order, and the list built from them has the same nine; the panel
    and every group start shut at 1280 × 900 and at 390 × 800 (a shut panel takes no
    room); Style opens the panel as the list and nothing else, with none of the groups'
    controls in reach, and shuts it again; on a phone, choosing a group shows only its
    own controls;
  - choosing a group shows it directly under the face and nothing else, the face names
    it (with its note), the list folds away, the face brings the list back with the
    chosen row marked, and choosing another replaces it;
  - keyboard: Space and Enter choose, Escape folds the list from the face or from a
    row (and does nothing while nothing is chosen), the face says whether the list is
    open, the focus stays on the face, and the next Tab is the group's first control;
  - names for a screen reader: the face is "Settings group: " and the group on show, a
    row carries its note and its "On", and the group on show is named by its heading;
  - the Style button shuts and opens the panel without changing the chosen group;
  - undo and redo leave the panel and the chosen group as they are, and an undo or
    redo that changes the presentation mode takes a chosen conveyor-only group away and
    brings the list back;
  - entering the Result view again starts shut, with the chosen group and the list
    forgotten;
  - Follow the sheet offers only the three groups that apply, a chosen group that goes
    brings the list back, and all nine return with the conveyor;
  - the "On" mark shows on a row for each switch and follows undo and redo;
  - the list is two columns of names with no strip left under a shorter one on a
    1280 × 720 window (and fits the panel without scrolling), and one column with the
    notes on a 1280 × 900 one; a shut panel leaves the picture one grid track, and an
    open one gives the panel the second;
  - in high contrast the keyboard focus ring on the face and the rows is yellow;
  - a group opened by flag, as the other tests do, is on show: the list folds away.
- `@C17` reads the face and the nine rows of the list at every window size and in dark
  mode and high contrast (each at least 44 px tall, with its picture and its name inside
  it, unclipped, pressed where it stands), then chooses each group in turn and checks it
  is on show as the only one, no wider than its card, with the panel not scrolling sideways, then opens every group at once
  so the controls are held to the same checks as before. The phone test reads the face,
  the list with two "On" marks and a chosen group in light, dark and high contrast. A
  mutation check (rows shrunk to 28 px) fails the walk, as it should.
- `test/e2e/support/settings.ts` is new: `revealSettings` opens the panel and every
  group and folds the list away, and `shutSettings` puts them back. A test about
  something other than the panel calls `revealSettings` once the Result view is up, so
  the controls it uses are in reach as they were when the page started with everything
  open. `buildProject`, `openSaved`, `toResult` and the video-import project builder do
  it, and the tests in `c07-round-marks`, `c09-stages`, `open-project` and
  `undo-pictures` that reach the Result view another way call it themselves.

## Unreleased — Rhythm: the first three sets (slice D)

The Rhythm page of the start menu lists three sets, and each opens in the See Song player
ready to play, restyle and export: a Full video (the beat and the claps) and a Backing
video (the beat alone, for the class to clap over). **They are reachable at `/?menu#rhythm`
and `/seesong/?set=<id>` only, so nothing changes for a teacher until the owner opens the
menu.** A set is made in memory and loaded through the same loader as a saved file. It
changes no project format, no stored setting, no drawing and no export.

### Intentional changes

- **Three Rhythm sets**, drawn with the owner's fruit characters, the early years (EYFS)
  version of the rhythm syllables: *Meet the fruits* (Beet, Cherry, Pineapple and Avocado,
  one to four sounds a beat, twice through, 70 beats a minute), *Beet, Cherry and Shh*
  (four-beat patterns that end on a beat of silence, 80) and *All four fruits* (patterns
  that mix them, 70). Each runs 10 to 17 seconds with a four-beat count-in. They are data
  (`src/teach/catalogue.ts`): the sets, their words and their tempos are easy to change.
- **The Rhythm page** replaces "The first sets are being made": a labelled list of three
  links, each named by its set and described by its line and its length, and a sentence on
  Full and Backing videos. Pitch and Notation keep their note. The page is plain HTML with
  no script, so the menu stays under 30 KB of script.
- **`/seesong/?set=<id>`** opens a set on the Result view in about 0.6 s. While the pictures
  are fetched and the set is made, the loading view shows ("Opening ..."), so nothing else
  can be started meanwhile. `?set` is taken out of the address once the set has opened, so
  Start over and a copied address do not bring it back (other parameters and the hash stay);
  a set that does not open keeps `?set`, so reloading the page tries again, and says so. An
  unknown name, or pictures that cannot be fetched, are said on the Upload view and change
  nothing; a set the loader refuses puts the open project, its files and the Upload view
  back as they were. A project the person starts while the set is being made wins, and the
  set stays silent. There is **no new control in the app**: the browser's Back returns to
  the Rhythm page.
- **A message that a project could not be opened stays on screen only until one opens**:
  the message box (`#error-box`) is cleared when a project opens, and it is announced as an
  alert (`role="alert"`), which it was not.
- **The app's entry script grows by 892 bytes (374 gzipped).** Everything else a set needs
  (the opener, 11.7 KB, and the five card pictures) is a separate file fetched only for
  `?set`. The sets' tracks exist only in memory: a project saved from a set reopens without
  its song, like any project without its audio; the package in A+ is the real answer.
- **One WAV writer.** The fixture generator's own writer is replaced by `src/audio/wav.mjs`,
  which the app also uses; all 33 generated files (the 14 WAV songs among them) keep their
  SHA-256 (compared before and after), and the generator's own hash includes the writer.
- **Pictures that ship carry only their picture.** `npm run lint` now fails a PNG or JPEG
  with EXIF, XMP, content credentials, a comment or a colour profile, a thumbnail in its
  header, a segment hidden between the scans of a progressive picture, or bytes after its
  end. The owner's supplied originals (`docs/brand/start-menu-pictures/`,
  `docs/brand/rhythm-cards/`) are kept exactly as supplied so their credentials still
  verify, but they are not exempt: they may carry only what the supplied files carry (a JFIF
  header, EXIF limited to the generator's name, the size, an image id and a plain thumbnail
  of the picture, and the credentials), and a location, a camera or its owner, a date, a
  comment, XMP, an e-mail address or a picture hidden in the credentials fails. The check
  covers every picture under `src/`, `docs/`, `public/` and `seesong/` and at the root.
  Every picture already in the repository passed.
- **The owner's five rhythm cards** (Beet, Cherry, Pineapple, Avocado, Shh) are in
  `docs/brand/rhythm-cards/` as supplied, with 1024 px copies for the app made by
  `docs/brand/make-card-art.py`. Their provenance records say what each file's credentials
  say and that the licence is the owner's to state. **The credit for the rhythm syllables is
  the owner's wording and is not yet written. The owner chose on 2026-12-12 to merge the
  sets ahead of it: the page stays reachable only at `/?menu#rhythm`, and the menu is not to
  be opened to the public without the credit.**

### New tests and checks

- `test/unit/audio.test.ts` (35), `rhythm.test.ts` (23), `teach-compile.test.ts` (24),
  `teach-catalogue.test.ts` (10), `open-set.test.ts` (16), `rhythm-library.test.ts` (4),
  `media-metadata.test.ts` (39): the writer and sounds, what a rhythm is and where everything
  falls (a sound within a sample of k/n of a beat at 60 to 100 beats a minute; one event ends
  exactly where the next begins), the compiler (the project opens through the loader with
  nothing repaired; Full minus Backing is the claps, at lag 0, no clipping; the same bytes
  every run; another tempo changes timings and audio only, other cards change pictures only),
  the sets, the opener and its door, the Rhythm page against the catalogue, and the picture
  check.
- `test/e2e/rhythm.spec.ts` (25, `@rhythm`; the first set's opening is `@smoke`): each set
  opens and is the project it was made as (its ids compared with what the page itself works
  out from the files it holds); the failure paths, the loading view, a project started
  meanwhile winning, and a failed set keeping `?set`; Full and Backing exports of
  all three sets (audio at +1 ms against its own track, correlation 0.98; the decoded audio
  recorded in `test/expected/pcm.json`); the biggest card is drawn square in all six
  presentation modes, with a control that the same measure does see a stretched card; the
  Rhythm page by name and description, keyboard, contrast at rest and hovered in light, dark
  and high contrast, 44 px targets and 320 px.
- `build.spec.ts` checks that none of the set code is in the app's entry, the app's page or
  the menu, and that the five cards are files of their own.

### Tests whose expectations changed

- `test/e2e/hub.spec.ts`: Rhythm's page lists three sets and no "being made" note (Pitch and
  Notation keep theirs); the theme test reads Rhythm's introduction instead of the note; the
  links on each area's page are 4, 1 and 1.
- `scripts/lib/root-load-check.mjs` lets the Rhythm spec load the menu page it tests.

## Unreleased — The start menu (start menu, step 2)

The page the website will open to: "What would you like to do?" and four equal
choices, Rhythm, Notation, Pitch and See Song, from the reference page and mock-up
(`docs/design/start-menu`). **It is at `/?menu` only, and `/` still opens the
app**, so nothing changes for a teacher until the owner decides to open it. It
changes no project format, no stored setting, no drawing and no export.

### Intentional changes

- **The start menu.** Four equal square cards: four in a row from 1000 px wide, two
  by two from 701 to 999 px, four rows below that (the 128 px picture at the left).
  **The order is Rhythm, Notation, Pitch, See Song**: the owner answered "Rhythm,
  notation pitch seesong", read literally, so the app is last and Notation comes
  before Pitch. It is the third order the owner has given (the overview sheet has
  Rhythm, Pitch, Notation; an earlier listing put See Song third), so it is one list
  item in the page, the reference page and the test's expectation, and there is a
  contact sheet of it to look at. Two things to look at on a phone before the menu
  opens: See Song is the bottom row, so the existing audience scrolls to it, and
  Notation is second but built last. Each card is one link wrapping its picture, its word and its line, so the
  whole card is the target: its name is the word and its description the line
  ("See Song, link, Turn symbol songboards into karaoke videos"), the pictures are
  decorative, and nothing inside a card is a second control. One Tab stop per card, in order.
  It follows the stored theme, else the system's; high contrast (the computer's
  setting) is black, white and yellow as in the app; forced colours use the
  system's, with the card's edge and the focus drawn; nothing moves on a hover when
  the computer asks for less motion. Every box matches the reference page to within
  half a pixel at 1280 × 720, 768 × 1024 and 390 × 800.
- **The focus is a 4 px outline round the whole card in the page's primary
  colour**, not the soft ring the reference page draws on the picture. That ring
  measures 2.05:1 against the page, under the 3:1 a focus indicator needs; the
  outline is 5.9:1 on the light page and 6.9:1 on the dark one.
- **Rhythm, Pitch and Notation lead to a page each** (`/?menu#rhythm`,
  `/?menu#pitch`, `/?menu#notation`): a heading, a sentence and a link back, saying
  the first sets are being made. They are views of the one page, chosen by the
  address's hash, so a link is an ordinary link, Back and Forward work, each opens
  directly, the tab's title says where you are and the focus moves to the heading.
  A link straight to an area is marked on the page before anything is drawn, so
  that area, not the menu, is what the first paint shows. An address that names no
  area shows the menu.
- **On a phone the rows give way to enlarged text, and to a short screen.** A row is
  the picture with the words beside it; when the device's text size leaves no room
  for them they drop beneath the picture, so the page never scrolls sideways
  (before this, text at 150% scrolled it sideways at 320 px, and at 300% at 390 px:
  measured). Four rows need 736 px at 320 × 568, so the page grows with its
  content and scrolls, and the heading is not pushed out of reach above it. The
  page and the reference page have the same rules, so they still match at every
  size.
- **Pictures and words.** The See Song card is the logo's mark alone, 560 px square
  and 23 KB, made from the logo master by `docs/brand/make-hub-mark.py` (byte for
  byte reproducible). **The Rhythm, Pitch and Notation cards use the pictures
  and lines the owner supplied** (the lines are from the owner's overview of the three areas:
  "Say, clap and read rhythm patterns", "Solfege, letter names and singing",
  "Reading music on the staff"; the See Song line is still a placeholder, written
  from the site's own description). The pictures were supplied as three 2048 px
  squares (kept as supplied in `docs/brand/start-menu-pictures/`); each is the
  logo's frame holding the area's drawing on a lavender plate with the area's name
  beneath, and `docs/brand/make-hub-icons.py` cuts the frame alone out of it (the
  card writes its own word, as text; the corners are made clear so the card's
  colour shows there), 560 px square, 23 to 27 KB, reproducible byte for byte. The
  See Song picture is lazy, so a visitor who is sent on to the app (everyone, until
  the menu opens) never downloads it, and the same goes for the three others.
  **Every picture, sound, video and font under `src/`, `docs/`, `public/` and
  `seesong/`, or at the repository's root, now has a provenance record**
  (`src/art/PROVENANCE.json`: who made it, when it was added, how, its licence,
  whether it is someone else's, its SHA-256; test fixtures and the examples are
  outside it, and `.gitattributes` keeps any SVG's line endings as committed, which
  would otherwise change its hash; no SVG is left in the tree). **The three supplied pictures carry
  signed content credentials (C2PA) which say that each was "Created by Google
  Generative AI" (digital source type: trained algorithmic media), that an
  imperceptible SynthID watermark was added, and that the last step was a transcode
  by Google; they also list input images, several with no credentials of their own,
  which the files do not identify. The records say all this, and that the owner
  states that no third-party material was an input (confirmed for all nineteen
  pictures supplied so far; the files do not let anyone check it) and that the site
  needs no credit for how the pictures were made. The licence is recorded as "owner
  to state" because which licence the owner holds them under is theirs to
  state, and whether the cut pictures still carry the watermark is not known.** The logo and everything made from
  it have the same licence value; the two Andika font files are recorded as SIL's
  work under the SIL Open Font License, with the licence text that was already
  beside them.
- **The reference page was corrected.** Its `<main>` wrapper put the cards 27 px
  left of the heading on a computer, where the mock-up has them centred.

### New tests and checks

- `@hub` (`hub.spec.ts`), 34 cases: four links named and described as above, and
  the accessibility tree; nothing inside a card is a control; each card shows its
  own picture (the bytes it loads are the file it is meant to show) and the picture
  loads, the three area pictures being the same files the reference page shows; the cards are equal and laid out as the reference has them on a computer,
  a tablet and a phone (the picture's side, the columns and rows in reading order,
  centred under the heading); the layout changes at 1000 px and at 700 px and
  nowhere between, with no sideways scroll at ten widths; the whole card is the
  target (picture, padding, edge, word, line, the gap between them) at three
  widths, and a click on the picture and on the line goes where the card goes; one
  Tab stop per card, Enter, and a focus ring of at least 3:1; 44 px; no sideways
  scroll at 320 px even with the text enlarged to 300%, the page scrolling under a
  wheel so that the last card and then the heading come on screen; none of the app's code and under 30 KB of script; no
  pictures downloaded for a visitor who is being sent on to the app; the right view
  from the first paint with every script refused; every word at least 4.5:1 and the
  ring at least 3:1 in light, dark by the button, dark by the system, light chosen
  against a dark system, and high contrast; forced colours (the edge in the system's
  text colour and 3 px at every width, the system's highlight colour on a hover and
  on the focus); a hover on a card; reduced motion; the three areas' pages, their sentences, titles, the focus on
  their headings, Back and Forward and direct addresses; and the match with the
  reference page at three sizes, box for box and pixel for pixel, with a tolerance
  of about twice what the first run measured, then frozen (mean error per channel
  and share of pixels more than 16 levels out: 0.28 and 0.55% on a computer, 0.34
  and 0.69% on a tablet, 0.35 and 0.72% on a phone; with the pictures missing from
  the reference they were 6.7 to 11.9 and 10 to 18%, so a missing picture fails it,
  and the comparison also asserts every picture loaded). Twenty mutations of the page (a third column, the tablet rule gone or moved, the
  rows' breakpoint moved, the order swapped, a picture swapped, wrong or missing, a
  line reworded, an area left out of the first paint, of the views or of the page, a
  heading clipped on a short window, a width, a gap or a colour changed) and six more
  for the tests added after review (no hover rule, no decoding of the first-paint
  address, a typo in an area's sentence, a page that cannot scroll, a focus outline
  removed in the dark look, a low-contrast note) each fail a named test; the
  forced-colours test was first found to pass with its rules deleted, and now fails.
  Five of the cases (the links and their names, the whole card as the target, and
  each area's page) are tagged `@smoke`, so the non-blocking Firefox and WebKit job
  runs them too.
- `build.spec.ts`: the start menu is light: none of the app's chunks and under
  30 KB of script in all.
- `npm run lint` fails a picture, sound or font without a provenance record, a
  record with no file, a file changed since it was recorded, a malformed record,
  and someone else's work without a source, an attribution or a real licence
  (`scripts/lib/provenance.mjs`, twelve unit tests); it prints how many records
  wait for the owner's licence, which is a note, not a failure.
- Unit tests for which view an address asks for (`src/hub/views.ts`).

### Tests whose expectations changed

`site-root.spec.ts` and `build.spec.ts` looked for the placeholder's heading at
`/?menu`; they look for the menu's. `build.spec.ts` no longer says the root page
loads no module, because it loads the menu's own (689 bytes; about 2 KB of script on
the page in all); it holds the page to the
budget above instead.

## Unreleased — The app is at /seesong/ (start menu, step 1)

The website is going to open to a start menu with four equal choices: See Song,
Rhythm, Pitch and Notation (`docs/design/start-menu`). This is the groundwork. A
teacher sees nothing new: the site's address still opens the app. It changes no
project format, no stored setting, no drawing and no export, and the golden
frames are untouched.

### Intentional changes

- **The app has its own address, `/seesong/`.** The page is the old `index.html`,
  moved to `seesong/index.html` (the commit that moves it shows a rename: 5 lines
  differ). Its four relative image links (the tab and touch icons and the two logo
  pictures) are now root-absolute, and its `og:url` is its own address. The README
  and the four-note warm-up guide link to `/seesong/`, which keeps working after
  the start menu opens.
- **`/` is a small page that sends visitors on to the app**, keeping the query and
  the hash (`/?x=1#y` arrives at `/seesong/?x=1#y`) and leaving no entry in the
  history, so Back goes where the visitor came from. The target is the absolute
  `/seesong/`, so a host that answers every address with the root page (the usual
  single-page-app setting) cannot send a visitor round in circles. The address
  `/?menu`, with `menu` as a query parameter however it is written, stays on that
  page and shows a line saying the start menu is being built; opening the menu to
  every visitor (taking the `?menu` condition away) is a later, separate decision.
- **The root page keeps what a search result or a link preview of the site's
  address reads**, because it is what that address returns and a preview runs no
  script: the ownership tag, the title, and every description, `theme-color`,
  Open Graph and Twitter tag the app page carries, word for word (a test compares
  them all). Its viewport stays zoomable; the app's disables zoom. With no script
  it says what See Song is, in the sentence the description uses, and links to the
  app. What it no longer returns to something that runs no script is the app's
  own markup.
- **Page views are counted at `/seesong/`**, not `/`; the root page runs no
  analytics script. **Where a visitor came from is lost while `/` redirects by
  script:** the app sees the site's own root page as the referrer (measured: a visit
  from another site arrives with `document.referrer` set to the root page's address,
  query included), so traffic-source figures show this site rather than the search
  or link that sent the visitor. The count of page views is unaffected. A redirect
  made by the host (an HTTP redirect) keeps the real referrer; that is a setting of
  the host, cannot be tested from here, and is left as a choice for the owner. The
  loss ends when the start menu opens, because the menu is then the entry page.
- **The colour, shape and type tokens and the two Andika font faces are in
  `src/ui/tokens.css`**, linked by both pages, so the start menu will look like the
  app. The app looks the same: 40 pictures (Upload, Define, Order, Sync and Result;
  light, dark by the button, dark by the system setting and high contrast; at
  1280 × 720 and 390 × 800) taken before and after the move differ in no pixel, and
  all 109 token declarations are the same in the same order. One moved comment is
  reworded so the shared file names no third-party product.
- **The dev and preview servers answer an unknown address with 404** (Vite's
  `appType: 'mpa'`) instead of with the first page. `/seesong` without its slash
  is one such address on those servers.
- **The build has two pages**, the site root and the app, and a test-mode build the
  module harness page as well.

### New tests and checks

- `@routes` (`site-root.spec.ts`), ten cases: `/` and `/index.html` open the app;
  the query and the hash are kept; `/seesong/` stays; `menu` is the one query
  parameter that keeps a visitor on the root page (`?menu`, `?menu=1`, `?a=1&menu`
  stay; `?menumania=1`, `?nomenu`, `?x=menu`, `?a=b?menu` and `?MENU` go on); a host
  that answers every address with the root page cannot make the redirect loop;
  Back leaves for where the visitor came from; with no script the page says what
  See Song is and links to the app; the root page carries the ownership tag and
  every tag the app page carries for a search result or a link preview. The
  redirect and Back cases are also tagged `@smoke`, so the non-blocking Firefox
  and WebKit job runs them (WebKit is Safari's engine; an iPhone itself is still
  a manual check).
- `build.spec.ts` checks the production build has both pages, that the root page
  loads no module of the app, and that the root redirects in it.
- `npm run lint` fails a browser test that loads the root page by hand: a
  `page.goto`, `request.get` or `openApp` call with the address `/`, `/?…`, `/#…` or
  `/index.html…` (also after an interpolation such as `${ORIGIN}`, and over several
  lines; calls named in comments are ignored), because the redirect would race it.
  The two specs about the root page are exempt. `scripts/lib/root-load-check.mjs`,
  with unit tests for the scan and for which files it covers.

### Tests whose expectations changed

None. `openApp`'s default path and the five tests that load the app directly
(`smoke`, three in `environment`, and the production-build start) now use
`APP_PATH`. The scripts that serve older builds side by side (`compat-check`,
`bench`, `compare-frames`) open a build from before the move at `/`.

## Unreleased — Result settings: each group is a drawer

*Superseded in part by the entry above, which is in the same release: the panel and
every group now start shut at every width, and a group is chosen from one drop-down
(`@C10` "Result view: settings drawers" became "settings drop-down"). What is below
says what the drawers did when they were first made.*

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

## Unreleased — Overlays hold the page still

On a phone the app is one long page, and the full-screen layers that cover it (the
video import's "Analysing video…" screen and its two pickers, a render's progress
screen, and the app's own confirmations) let a swipe through to the page
underneath. The page scrolled behind them, and a pull-down at the top of the page
could reload it, which loses an import in progress. They now hold the page still.
Nothing about how they look, what they say or how a project is saved changes.

### Intentional changes

- **While any full-screen layer is showing, the page behind it does not scroll.**
  A wheel, a finger or the keys (Page Down, End) leave it where it is, and it is
  where it was when the layer closes. A dialog still scrolls its own contents, and
  a drag that runs on past either end of a dialog stops there instead of carrying
  on into the page.
- **A drag that starts on a backdrop, "Analysing video…" or the render screen is
  cancelled,** so the browser has nothing to turn into a scroll or a pull-to-refresh
  there. A drag inside a dialog is left alone.
- **Pull-to-refresh is switched off on `<html>` as well as `<body>`.** The page's
  scroller takes its value from whichever of the two defines its overflow, and that
  is `<html>` while a layer is up, so `<body>` on its own stopped counting at the
  moment it mattered.
- **On a desktop window short enough for the page to have a scrollbar** (under
  900 × 540, where the page is not fitted to the window), the scrollbar goes while
  a layer is up, so the page under the dim backdrop is as wide as the window.

### Not changed

- The layers' size, look, wording and focus handling, and the layout of every view.
- Pinch zoom in a dialog, and the page's behaviour when no layer is showing.
- **Not exercised here:** a real phone's pull-to-refresh (headless Chromium has
  none to watch) and Safari (WebKit is not installed here). What is checked is the
  cause of both: that a wheel, a finger sent as touch events and the keys cannot
  move the page, that the page's switch is on `<html>`, and that the layers carry
  the containment the browsers act on.

### New tests

- `@C03`, `@C11` and `@C14` (`characterisation/overlay-lock.spec.ts`), six cases on
  a 390 × 800 window with a finger. The page is first put 300 px down, so a move in
  either direction would show; each case ends by letting the layer go and showing
  that the same moves scroll the page again.
  - A real import of the app's own video: held while "Analysing video…" is up, held
    through the hand-over to the picker, a finger inside the picker scrolls the
    picker and not the page, a drag past its end or down from its top leaves the
    page alone, and the page is free once the picker is cancelled.
  - The full-board picker and "Analysing video…": held, and the page keeps its
    place when each closes.
  - The page's switch is on `<html>` and `<body>`, and each layer and dialog
    carries its containment, also while one is open.
  - A drag that starts on a backdrop is cancelled; one inside a dialog, or with
    nothing open, is not.
  - A render in progress holds the page, and Cancel lets it go.
  - A confirmation (Start over) holds the page, and Cancel lets it go.
  - Each was checked by breaking what it guards: the original app code fails all
    six; with the class kept but the overflow rule removed the four moving cases
    fail with the page 400 px down the page; and removing the `<html>` switch, the
    touch cancel or the layers' containment each fail only their own case.

### Tests whose expectations changed

None.

## Unreleased — Reopening projects: one model, one loader

Saving and opening go through a versioned project model (`src/project/`) instead
of code that reads and writes the page's own variables. This is the first part of
making reopened work trustworthy: the file is checked and rebuilt in memory first,
and only a complete, valid project replaces the open one. Nothing about how the
app looks or exports changes, and the golden frames are untouched.

### Intentional changes

- **Format 0.2.0.** Every tile, every step of the song and every recorded timing
  carries a stable id, and the file records the next id to hand out, so a timing
  or a teaching mark stays with its own step through editing, repeating,
  reordering, saving and opening. Every field the 0.1.0 format has is still
  written, with the new ones added, so that an older build can still open a 0.2.0
  file; a 0.2.0 build opens every 0.1.0 file. The committed formats are in
  `test/fixtures/formats/`. Ids are assigned when a project is built and again, in
  reading order, when an old file lacks them.
- **A project says what it was made from, by content.** Each page names the board
  it was cut from (`source`: the SHA-256 of the board's bytes and the page number
  in it), the file lists every board and song with its size and the name it came
  with (`assets`), and names the two songs (`audio`). A file name is only a hint
  for people: the same bytes under another name are the same board, and one
  changed byte is a different one. A project opened from a file keeps all of this
  when it is saved again, even if the board and songs are not held; a song the
  project already names stays named when a different one is held at the time (it
  is what the timings were recorded against), and a project saved before 0.2.0
  names its songs at its first save.
- **Saving again no longer loses the file names.** A project opened without its
  board and songs used to write empty `sourceFiles` when it was saved again; it
  now writes the names the file it came from listed.
- **Loading is all or nothing (KD32).** The file is read, checked, migrated and its
  pictures decoded before anything in the open project is touched; if any step
  fails the title, style, stages, latency, pages, song, undo history and audio are
  exactly as they were. A file with no pages used to change the title, style and
  stages first and then fail.
- **A refused file says why.** The two messages are unchanged in their first line
  (`Failed to parse project file. Make sure it's a valid See Song project JSON.`,
  and `Invalid project file. Must be a See Song project.` for a file made by
  another app); the first now continues with a line naming the first problem, for
  example `The file is not valid JSON, so it is not a project file (it may be cut
  short or damaged).`
- **Missing keys take the documented default (KD35).** A file that lacks a key
  used to keep the open project's value for it. It now gets the documented
  default. The one difference the historical fixtures show is the canon entries:
  `[2, 4, 6]` is the default, but a new page holds `[1, 1, 1]` until its tiles are
  counted, and the old loader kept that. The Result view clamps the entries to the
  tiles again when it opens.
- **Steps that point at missing tiles are dropped with their own timings
  (KD34)**, so the timings of the steps that remain stay with them (they used to
  shift onto other tiles). **A file that orders some pages and not others keeps
  the unordered pages (KD53)**; their tiles were left out of the song while the
  load reported success.
- **A custom picture that cannot be decoded (KD33)** no longer hangs the load, and
  no longer refuses the whole file. The project opens with that tile in its place,
  with its timing and marks, and a placeholder where its picture was (a plain card
  with a crossed picture frame that reads "Picture missing"). The message after the
  load says which tile and what to do: `The picture on tile 2 of page 1 could not
  be read, so a placeholder was put there. To put the picture back, select the
  tile in the Define view and use "Add your own image as a tile".` Several tiles
  are named (three, then a count). The placeholder is a custom picture like any
  other: it is saved, so opening that save says nothing, and a board dropped in
  later leaves it alone. A picture the file does not hold as an embedded image (a
  web address, say) is still left out as before, the tile showing its crop of the
  board, and the repair is in the load's issues (no message names it yet); only an
  image that is present but will not decode gets a placeholder and a message. A
  load reports repairs like this through
  `LoadContext.report`, and they come back with the file's own warnings in the
  outcome (`lostPicturesNote` writes the sentence); a load that fails reports none.
- **A reopened project gets its pictures back (KD36).** A saved project keeps
  where its tiles are, not the artwork behind them, so a project reopened without
  its board showed grey pages, even with the board chosen first, and the message
  that asked for the board to be dropped in did nothing. Now:
  - a board that is the one the project names (its SHA-256, so any file name) is
    used at once, whether it was chosen in the Upload view before the file was
    opened or is dropped on any stage afterwards; when every page took its picture
    the load message says `The pictures were restored from "<file>".` instead of
    asking for the files;
  - a project saved before 0.2.0 names no board by content, so a file that only
    fits it (same page count and page sizes; the name is a hint) is offered with
    `Use this board for the pictures?` and used only if you choose `Use it`;
    `Not now` leaves the project exactly as it opened. The question says that
    using it also makes the project remember the file as its board when it is
    saved, and, for several pictures, that they go on the pages in the order
    shown. A page the app had made taller (tiles placed below its end) is still
    its board's page: the file is offered when its pages are the same width and
    no taller than the project's, and at least half as tall (a size is all that
    can be checked, so a file much shorter than the page is not taken for its
    board), and the question names the pages that are taller;
  - a board that is not the one named (another file, or one with the same name and
    other contents) is refused with the reason, and nothing changes; some pages
    of an image board come back when only some pictures are offered, and the
    message says which page still needs which file;
  - every page is drawn before any is swapped in, so a board that cannot be drawn
    changes nothing; a page the app had grown downward (tiles added past its end)
    takes its picture at the top of a white page of its size. A page the browser
    cannot draw (a canvas too big to encode used to leave the app waiting for ever)
    now stops the putting-back with `The pictures could not be put back (a page of
    the board could not be drawn; it may be too large for this browser). Nothing
    was changed.`; making a project from such a PDF says so too;
  - pictures are put on the project they were matched for and no other: if another
    project is opened while a board is being read, measured or drawn, nothing is
    changed and the message says so (before this the pictures could be put on the
    project opened meanwhile, and the project then named a board it was not made
    from);
  - pictures are not swapped in while a recording or an export is under way, since
    the swap redraws the stage (it ended a recording that had begun and changed
    the pictures partway through a video): a board dropped during an export is
    refused at once, and one whose drawing finished after a recording or an export
    began is refused with the reason, nothing changed;
  - putting pictures back is not an edit: it takes no undo step, and an Undo to a
    state from before no longer brings the grey tile pictures back.
- **Play is not offered when there is no song (KD37).** A project opened without
  its song had a Play button that said the preview was playing while nothing
  moved, and Pause then threw an uncaught `AbortError`. With no song the Play
  button is disabled (its tooltip says why), and if the browser cannot play the
  song the preview is stopped rather than left saying it is playing. Pause never
  throws.
- **A song that is not the one the project was timed against is said, not
  refused.** Opening a project with another recording held now adds a line
  saying so (`The song loaded now is not the recording this project was timed
  against ("…"), so its cues may not line up with it.`); the same recording under
  another name raises nothing. This is deliberately a note rather than a refusal:
  a re-encoded copy of the same song is a normal thing to hold.
- **The Define view keeps timings with the steps that remain (KD56).** Deleting a
  tile, clearing a page or detecting it again edited the page's tiles before the
  song's steps were updated, so the update was skipped and the song's tile list
  was left as it was; the steps that remained were then paired with other steps'
  recorded times. This was found by the new id tests, not by Release 0's list. The
  steps are now updated first. Detecting a page again also keeps the id of a tile
  found again in the same place and size, so a second Fill adds no undo step.
  The independent review found two ways the same slide could still happen, and
  both are closed: a tile nudged by a pixel or two (a click that moved a little)
  made the list stop matching the page, so the next delete skipped the update the
  same way; and a song with no order drawn paired its saved times with its tiles
  by position, so deleting a tile or clearing a page moved every later time onto
  the wrong tile. Each recorded time is now saved with the id of the step (or,
  with no order, the tile) it was recorded for, and a file is read by those ids;
  a file with no such ids (any file saved before this) is read by position, as
  before. The Order edits (remove, repeat, reorder) keep updating the list after a
  tile was nudged as they do without it.
- **Opening a project replaces what the last one had selected (KD57).** The tiles
  selected in the Define view (and the step selected in Sync) stayed selected when
  another project opened, so a selected tile the new project does not have made the
  next press on the board throw. They are cleared as the project opens, and the
  Delete button's count with them.
- **A page that cannot be drawn no longer hangs the load (KD58).** A page less than
  one pixel across has no canvas, and a page larger than the browser's canvas limit
  (about 16384 pixels a side on a desktop, much less on a phone) gives an image that
  never loads; the load waited for it for ever, with no message. A side under one
  pixel now takes the usual size for that side, like a missing one, and the repair
  is in the load's issues. A page the browser cannot draw is refused at the build
  stage with its reason (`The project could not be built from the file: page 1 is
  32767 × 32767 pixels, which this browser cannot draw`), and the open project,
  its undo history and its song are exactly as they were.
- **Files open in the order they were chosen (KD59).** A project file is read,
  checked and built before it opens. A big file chosen first could finish after a
  smaller one chosen second, and open over it; the same happened to a project made
  with Create while the file was still being read. A file now opens only if no
  project asked for after it has opened (a file that failed to open has taken
  nothing over, so an earlier file still opens). A file dropped this way says so in
  the browser's console and does not alert.
- **A picture in a project has no size limit of its own.** The loader's first
  version left out any embedded picture over 48 million characters, which Save can
  write (a photo from a phone is a PNG of tens of megabytes when it is saved) and
  which the Release 0 build read. The limit is gone: the file's own size bounds
  what pictures can add, as it did.
- **What a file may hold, and what is refused.** A file is refused, with its
  reason, if it is not an object, has no pages (a missing or an empty list), has a
  page with no list of tiles or a tile that is not an object, or is past a limit:
  1,000 pages, 5,000 tiles on a page, 20,000 tiles, 50,000 steps or recorded times
  (`src/project/limits.ts`; the largest reference project has three pages and sixty
  steps). The Release 0 build had no limits, and opened a file with an empty list
  of pages, which left nothing to show. A page side it cannot use is not refused:
  the page takes the usual size and the repair is in the load's issues. Every
  other file that opened before opens now.
- **A file dropped away from a drop zone no longer leaves the app (KD60).** The
  browser opens a file dropped on a page that does not cancel the drag, in place of
  the page: dropped on the app bar, on the Upload view away from its drop zone or on
  the page itself, a file took the teacher out of See Song and the open project with
  it. A drag that carries files is now refused everywhere that does not take it (the
  cursor shows "not allowed" and the drop does nothing), except over a file input,
  which still takes a file dropped on it. A drag with no file in it (a step dragged
  in the Order strip, selected text) is left alone, and the places that take a drop
  are unchanged.
- **Two presses of Undo or Redo no longer join two projects (KD61).** Putting a
  snapshot back waits for the browser to decode the tiles' pictures, and a second
  press made before the first had finished emptied and refilled the same lists as it
  did: with pictures on tiles the song ended up twice as long, with twice the recorded
  times. The snapshots are put back one after the other, in the order pressed. A
  picture in a snapshot that the browser cannot read is now left out, with a line in
  the console, where it used to stop Undo for good.
- **Finish after Undo asks nothing when nothing was changed (KD13).** Undo put each
  picture back twice, as two separate pictures: one on the tile and one on the song's
  entry made from it. Finish takes the song to be out of date when the two differ, so
  after an Undo it asked whether to "rebuild the tiles and discard recorded timings"
  with nothing changed. A picture in a snapshot is decoded once and shared, as when the
  song was built.
- **Finish keeps the timings when nothing was changed (KD13).** With no order
  drawn, Finish builds the song from every tile in page order. Going back to Order
  after recording and pressing Finish again, without touching anything, asked
  whether to "rebuild the tiles and discard recorded timings" and, once
  confirmed, discarded them, because an empty order was never counted as matching
  the song built from it. It is now: if the list is still those tiles, where they
  were, with the pictures they had, Finish goes on without asking and keeps every
  timing (and what was typed or marked in Sync). Moving, resizing, removing or
  re-picturing a tile, or ordering any tile, still rebuilds the list, and asks first
  when that would discard timings; a new picture reaches the video by that rebuild.
- **One deliberate difference from "timing follows the step".** Reordering a step
  in Order moves the step, its tile and its mark, and keeps the recorded times in
  their places in the song, as it has always done (a recording is a timeline of
  moments, and reordering the cards does not move the moments). Every other edit
  (delete, insert, repeat, Define edits, undo, redo, save, open) keeps a timing
  with its own step, and Finish keeps every timing unless it asks first.
- **Layering is checked.** `npm run lint` fails if `src/project/` or `src/assets/`
  names a browser global, if `src/runtime/` names `document` or `window`, or if
  any of them imports `index.tsx`, `src/ui/` or `src/testing/`. Rhythm, Pitch and
  Notation will use the same project and asset code without running See Song's
  page.
- **Test hook `getIds()`** reports the ids of tiles, steps and flat entries and
  the next-id counters. It is a test hook only; production builds do not contain
  it.

### Known gaps (recorded, not fixed here)

- **Repairs that drop something are not all said.** A step that points at a tile the
  file does not have, recorded times beyond the last step, and the parts of a file
  made by a newer version of the app that this one does not know are dropped when a
  file is opened, and are gone from the next save. They are in the load's issues (and
  the tests check them), but the message after the load does not name them; it tells
  the person about a picture that could not be read, a song that is not the one the
  project was timed against, and the board's pictures.
- **Matching a board to an older project reads every file it is offered.** For a
  project saved before 0.2.0 each PDF offered is opened and every page measured, and
  every picture is decoded, even when their number alone says they cannot be the
  board (more or fewer pictures than pages); there is no progress display and no way
  to cancel. A project saved by 0.2.0 or later reads only the file that is its board.
- **One file that cannot be read stops that match.** If one of the files offered to an
  older project is damaged (a PDF that will not open, a picture that will not
  decode), the match stops with a message naming every file offered, and nothing is
  changed, instead of trying the others; offering the good files alone works.

### [fix]

- **KD32, KD34, KD35 and KD53** are fixed and now ordinary tests in
  `migration.spec.ts` (they were expected failures). **KD56** is new, found and
  fixed here (`project-ids.spec.ts`; the review's two further cases are tests there
  and in `project-load.test.ts`). **KD36** (both tests) is fixed and now
  ordinary tests in `reopen.spec.ts`, and **KD37** in `c12-save-load.spec.ts`. **KD33**
  is fixed and now two ordinary tests in `migration.spec.ts`. **KD13** is fixed and
  now an ordinary test in `characterisation/c06-order.spec.ts` (it was an expected
  failure in `known-defects/order-sync-stages.spec.ts`).

### New tests

- `reopen.spec.ts`: a project made from a PDF or from images names its boards and
  songs by content (checked against Node's own SHA-256); the same bytes under
  another name are one board; opening and saving again keeps what a project said
  it was made from; a different song held does not change the song it was timed
  against; undo and redo keep each page's source.
- `reopen.spec.ts` (pictures): a project built from a two-page PDF, or from an image
  board's three pictures, and reopened with copies of its board under other names is
  the video it was built as (frame digests); a board dropped on the Define, Order, Sync and Result stages brings back
  what that stage shows and is not an edit; Undo afterwards keeps the pictures; some
  pictures of an image board come back and the rest follow; a wrong board, a board
  with the right name and other contents and a file that is no board are refused with
  the reason; a grown page is composed at the top of a white page; an old project is
  offered a fitting board and uses it only when told to (KD36, twice), and once it
  is used its video is the built one again, where before it had grey cards; a
  different recording is said, the same one under another name is not.
- `reopen.spec.ts` (every way a board comes back): the five cells of the matrix the
  tests above leave out (a two-page PDF board saved by 0.1.0 and by 0.2.0, an image
  board saved by 0.1.0 and by 0.2.0, each with the board put on the project after it
  is opened, and the image board saved by 0.1.0 with the board held when it is
  opened) each give the video the project was built as.
- `reopen.spec.ts` (putting pictures back safely): a board matched for one project is
  not put on another opened while it was being matched; a recording started while
  the pictures were being drawn is not ended by them; an export started then keeps
  the pictures it started with, and a drop during an export is refused; a board
  whose pages cannot be drawn says so and changes nothing (and is taken when dropped
  again); an old project whose page the app had made taller is offered its board,
  which sits at the top of a white page; several pictures are offered in page order.
  Each of the first five fails without its fix (`test/e2e/support/hold.ts` holds a
  dropped file at the step the test needs).
- `test/unit/board-match.test.ts` (41 tests): which files may restore which pages,
  in every case above, with the messages; the one fit rule shared with the drawing.
- `project-ids.spec.ts`: after each kind of edit on a two-page project with
  repeats and marks, every step keeps its id, its tile, its mark and its own
  timing; Define-view edits keep ids and timings; a second Fill finds the same
  tiles with the same ids (that it adds no undo step is `c04-detection.spec.ts`'s
  check); a tile moved a little and then deleted takes only its own step and time
  with it, saved and opened again; Order edits after such a move keep every time
  with its step or its slot; with no order drawn, deleting a tile and clearing a
  page keep every tile left with its own time.
- `reopen.spec.ts` (embedded pictures): the four-note warm-up opens with all four
  cue cards and no message about a board, draws four different cards (not what the
  same project shows without its pictures), and a save of it shows the same cards.
- `test/unit/project-load.test.ts` (95 tests): the loader's stages, failures and
  the refusal of a file at each stage, with the open project left unchanged; and
  which saved time belongs to which step when a file says what each entry was made
  from, when it does not, and when steps or entries have since gone.
- `test/unit/layers.test.ts` (12 tests): the layering check finds what it must
  (a page global as a value in a conditional, through `globalThis` or `self`, the
  decoding and storage globals only a page has, a `require` of the page, a script
  of any module kind) and ignores words in comments, strings, keys and parameters.
- `npm run bench` times naming a project's songs by their contents (`hash-songs`
  with the browser's own SHA-256, `hash-songs-plain` with the plain one a page that
  is not secure uses; about 40 ms and 200 to 250 ms for the two 15 MB songs of `long` on
  the bench machine). Builds from before files were named by content have no such
  measure, so a comparison with them shows it as new; later builds are held to it
  like any other. A test hook, `timeHashing`, exists for it (test builds only).
- `npm run compat-check` (`scripts/compat-check.mjs`, `bench/compat-check.spec.ts`,
  `test/compat-refs.json`; not part of `npm test`): builds the two older builds
  listed (Release 0 and the build before 0.2.0) and checks that each opens all
  fourteen committed save files and the four-note warm-up, shows what each file
  says, and saves it again as its own format, changing only what the list
  documents (the source names, and for a 0.2.0 file the ids, assets and sources
  that build does not know). CI runs it on a pull request that changes a file that
  defines the save format.
- `test/fixtures/formats/0.2.0/`: the seven committed 0.2.0 files and what each
  must load as; `migration.spec.ts` round-trips them.

### Tests whose expectations changed

- `@C12` save and load: the format version is `0.2.0`; the saved song and every
  tile carry an `id`; the top-level keys end with `ids`, `assets` and `audio`
  (the last two are left out when the project names no board or song); the
  message for a file that is not JSON has the reason line; a project opened with
  nothing uploaded and saved again keeps the source names the file listed (it
  wrote them empty before).
- `f01-base` to `f05-canon-legacy` expected states: `getCanon.entries` is
  `[2, 4, 6]` for a file that has no canon entries (it was `[1, 1, 1]`, the
  value the open page had at the time, which the old loader kept); `f01-base`'s
  re-saved version is `0.2.0`. Each file records the reason in its `_note`.
- `@KD32`, `@KD33`, `@KD34`, `@KD35`, `@KD53`: normal tests now (see above). `@KD33`
  is two tests: the load says so once and keeps the tile, its timing and its
  place, and the saved placeholder decodes and reopens without a message.
  `m2-bad-image`'s expected state now says the placeholder is a custom picture.
- `@migration canonical round trip` (new, `migration.spec.ts`): every historical
  fixture that loads and every committed format file is opened and saved, the save
  must be the project the file says it is (`canonical`: only the date and the names
  files had are left out), and opening that save and saving again must change
  nothing. Eight fixtures list one value the app settles itself on opening (the
  view it lands on; canon entries kept within the song) under `roundTrip` in their
  expected state, with the reason. Nothing else is allowed to differ.
- `@KD13`: a normal test now, moved to `c06-order.spec.ts` beside the test that
  Finish asks after the order changes; two more there check that Finish still asks
  when a tile was moved after the timings were recorded, and still rebuilds the
  list (so the new picture shows in Sync) when a tile was given another picture.
- `@KD36` (twice): normal tests now, moved to `reopen.spec.ts`. `@KD37`: a normal
  test now, in `c12-save-load.spec.ts`; the c12 test of a project opened with nothing
  uploaded also expects Play to be disabled.
- Opening a project with its board uploaded first: the round trips in
  `migration.spec.ts` expect `Project "<title>" loaded successfully! The pictures
  were restored from "<board>".` (the board is the one the file names); a file
  from before 0.2.0 opened with its board held now shows the `Use this board for
  the pictures?` question after the message, which the `@C12`–`@C16` helpers
  answer (`openSaved`: `Not now` unless a test asks for `Use it`).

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
