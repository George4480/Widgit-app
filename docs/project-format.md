# See Song project format

How a See Song project is stored: the JSON file the app saves today (format 0.2.1; 0.2.2 for a project that holds a track correction; 0.2.3 for one that holds a Reduced vocal version; 0.2.4 for one with a page read wider than its PDF shows it), and the single-file package (`.seesong`) that slice A+ adds. This document is the specification the code follows.

**Status.** Sections 2 to 7 describe what the app does now: the JSON file (slice A) and the package (slice A+, built on 18 December). The decisions behind both are collected in section 9.

## In short

- **Save project** writes a small `.json` file: the arrangement, the recorded timings and the settings, plus a fingerprint of the board and songs the project was made from. It does not contain the board or the songs. Open it again with the board and songs to hand, and the pictures come back and the songs are checked against the ones the timings were recorded with.
- **Save all** writes one `.seesong` file, a package, that holds everything: the project, the board (a PDF or pictures) and both songs, exactly as they were added. Open it on another computer with nothing else and it plays the same.
- One Open button takes either, whatever the file is called: the app looks at what is inside, not at the ending.

## 1. Words used

| Word | Meaning |
|---|---|
| Project | everything a teacher arranges: pages, tiles, reading order, recorded timings, settings |
| Asset | a file the project was made from: a board PDF, a board picture, a song (Full or Backing) |
| Asset id | `sha256:` and the 64 lowercase hex digits of the SHA-256 of the asset's bytes. The same bytes under any file name are one asset |
| Tile | one box on a page that holds one picture; it has a stable id (`t1`, `t2`, ...) |
| Occurrence | one step of the reading order. The same tile can occur many times; each occurrence has its own stable id (`o1`, `o2`, ...) and carries its own timing |
| Reading order | the list of occurrences, in the order they are sung |
| Original | the bytes of an asset exactly as they were imported. Never altered |
| Derivative | anything built from an original (a resized picture, a page render). Rebuilt on demand and never the only copy of anything a person supplied |
| Canonical form | a project with the parts that mean nothing removed and the rest put in a fixed order, so two files can be compared as text (section 5) |

## 2. The JSON file (formats 0.2.1 to 0.2.4)

### 2.1 What it is

- UTF-8 JSON, written with two-space indentation, named `<name>_project.json`.
- Written by one function, `serialize` (`src/project/serialize.ts`). Save, the tests and (from A+) the package all go through it, so a file is the same whichever way it was reached.
- **Dual write.** Every field the Release 0 build reads is still written, in the shape it reads it. The newer fields (ids, `ids`, `assets`, `audio` and `pages[].source` in 0.2.0; `resources` in 0.2.1; `timing` in 0.2.2; `versions` in 0.2.3; `pageBox` inside `pages[].source` in 0.2.4) are additions an older build ignores. So an older build opens a file of any of these formats. If that build saves it again, it drops the additions (section 6).

### 2.2 Top-level fields

| Field | Type | Meaning |
|---|---|---|
| `app` | text | `"See Song"`. The earlier name `"Widget Machine"` is also accepted. Required: any other value is refused |
| `version` | text | the format: `"0.2.1"`; `"0.2.2"` for a file that holds `timing`; `"0.2.3"` for one that holds `versions`; `"0.2.4"` for one with a page whose `source` holds a `pageBox` (section 6, rule 5). A file with no version is read as `0.1.0` |
| `date` | text | when the file was written (ISO 8601). Differs between two saves of one project, so it is *volatile* (section 5) |
| `songTitle` | text | the title |
| `mode` | text | `"karaoke"` (the default) or `"board"` (a printable board) |
| `sourceFiles` | object | the names the board and song files had: `pdfName`, `imageNames`, `audioVocalName`, `audioBackingName`. Hints for people, never used to identify a file; volatile |
| `styleConfig` | object | the presentation settings (`StyleConfig` in `src/types.ts`) |
| `gridConfig` | object | the tile detection sensitivity (`contentThreshold`), and, for a board made from cards that is not on the first grid, `board` (below) |
| `scaffold` | object | the staged scaffold removal settings |
| `latencyOffset` | number | the timing correction in seconds (`0` for none): a positive one draws every picture that much before its tap, so the pictures lead the music |
| `currentView` | text | the stage the project was left on: `upload-view`, `loading-view`, `define-symbols-view`, `order-view`, `sync-view` or `result-view` |
| `pages` | list | the pages (section 2.3). Required, and not empty |
| `globalSequence` | list | the reading order (section 2.4) |
| `timings` | list | the recorded timings, one per step (section 2.4) |
| `round` | object | the round loop (section 2.5) |
| `ids` | object | the next number each kind of id will be given (section 2.6) |
| `assets` | list | one record for each board and song the project refers to (section 2.7) |
| `audio` | object | which assets are the Full and Backing songs (section 2.7) |
| `resources` | list | 0.2.1, a board made from cards only: the music it was made with (section 2.8) |
| `timing` | object | 0.2.2, only in a project that holds one: the backing track's place against the full track (section 2.9) |
| `versions` | object | 0.2.3, only in a project that holds one: the Reduced vocal version of the song, with the level of its singing (section 2.10) |

`gridConfig.board` is the grid the cards of a made board are laid on: `{ "across": 5, "down": 3 }`, two whole numbers from 1 to 8 (`src/geometry/board-grid.ts`; since 29 December 2026). It says where the next card goes and which empty places are drawn, and moves nothing: each tile's own box says where it is. Beside the two may stand `runsOn`, a list of `true` and `false`, one for each page after the first: whether the app began that page because the one before it was full, so that another grid joins the two again. Of a page that the list does not reach it is not known, and it is left out where nothing is known. A file without `board` is on the first grid, 4 across and 6 down, as every board was before, and a board on that grid with no `runsOn` is written without it. One that cannot be read is left out with a warning, and so is a `runsOn` that is not such a list; the tiles stay where they are.

Keys that start with an underscore are ignored (a person may keep a note under one) and are not kept on save. Any other key the build does not know is reported and not kept.

`styleConfig.presentationMode` is the video's style: `conveyor`, `sheet`, `spotlight`, `phraseLine`, `nowNext` or `vertical`, and, for a tune written on the stave in Notation's Create, `lanes` or `lanesGrid` (its rhythm, its stave and its bells together: `docs/cohesion.md`, stage A). `styleConfig.sheetMode`, the flag that came before it, is written `true` for the sheet and for both lanes styles. A build reads a style it does not have as the sheet where `sheetMode` is true and as the conveyor where it is not, so a build from before the lanes shows a video saved in them as its sheet; from the load report (19 December 2026) on, it also says so: "The presentation mode ("lanes") is not one this version has, so it is Follow the sheet." The lanes therefore needed no new format number (section 6). This build shows a video saved in lanes in them only where they can be shown, a tune written on the stave with its cues as Notation made them, one a beat in order; otherwise it shows it as its sheet (a tune on the stave whose cues were changed) or on the conveyor (any other board), and its load report says which and why.

### 2.3 Pages and tiles

```
pages[i] = {
  pageIndex,            // written for older builds; not read
  width, height,        // pixels
  symbols: [ tile ],    // the tiles on this page
  sequence: [ n ],      // the per-page order older versions wrote (positions in symbols)
  source: { asset, page, pageBox }   // optional: where the artwork came from; pageBox only for a page read wider (section 2.11)
}
tile = {
  id,                   // "t1", "t2", ... stable
  x, y, width, height,  // pixels, on the page
  direction: "", startTime: 0, endTime: 0,   // always empty and 0; kept so an older build reads the file
  customImageBase64     // "" or a picture embedded as a data URL
}
```

- `source.asset` is an asset id. For a PDF board, `source.page` is the page number inside that PDF (from 1). For a board of pictures, each page's `source.asset` is its own picture and `source.page` is 1.
- A custom picture is an embedded `data:image/` URL. The app writes a PNG (the picture as decoded, at its own size). Anything that is not an embedded image is left out on load. There is no size limit of its own on a picture; the file's size bounds what pictures can add.
- A page side must be a number from 1 to 32,767. One that is missing takes the fallback quietly; one that is present and not usable takes it with a warning. The fallback is 800 for a width and 1100 for a height.

### 2.4 Reading order and recorded timings

```
globalSequence[k] = { id, page, sym, removalLevel? }   // page and sym are 0-based positions: pages[page].symbols[sym]
timings[k]        = { id, st, et, dir }                // seconds; dir is a performance direction typed by the teacher
```

- The two lists are parallel: one timing for each step, in the same order, and the timing carries the **same id** as its step. A timing is therefore paired with its step by id whenever every id is usable, and by position only when they are not (older files).
- `removalLevel` is the first scaffold stage at which the step is hidden. Absent or `0` means never.
- An empty `globalSequence` means "every tile, page by page", an order nobody has set. With no order there are no steps to hang timings on, so the file holds one empty timing per tile.
- A step that points at a tile that does not exist is dropped on load, together with its own timing, so loading never moves a recorded timing onto another tile.

### 2.5 The round loop

`round` is `{ "start": n, "end": n }`: positions in the reading order, `-1` for not set. In memory the loop is held as two occurrence ids, so no edit can leave it pointing at the wrong step; the file keeps positions because that is what the Release 0 build reads.

### 2.6 Ids

Tile ids are `t` and a number, occurrence ids are `o` and a number, from 1 to 999,999,999. `ids` holds the next number of each kind (`{ "tile": 17, "occurrence": 5 }`) and only ever grows, so an id is never reused. A file is not refused over its ids. An id the file lacks is given the next number. If any id is malformed or repeated, or the numbers have run out, every id of that kind is reassigned from 1 and the load says so.

### 2.7 Assets and audio

```
assets[n] = { id, kind, bytes, name? }    // kind: "pdf", "image" or "audio"; bytes is the size; name is a hint
audio     = { full?, backing? }           // asset ids of the Full and Backing songs
```

- Records are listed in id order. A project lists each board and song it refers to **by content**; the bytes are not in the JSON file.
- A page's `source.asset` and the two `audio` ids must be in `assets`; one that is not is left out with a warning.
- `audio.full` and `audio.backing` name the songs the timings were recorded against. A different song held later does not change them; opening a project with a different song says so instead of accepting it silently.

### 2.8 The music a board made from cards was made with (0.2.1)

A board made in Create is timed from a tempo, not tapped to a song: its two songs are made from its cards. So its project keeps what they were made from, and a board opened again another day comes back as it was made, without its songs to hand.

```
resources[n] = {
  id,            // "board" for a board made from cards; lower-case words joined by hyphens, unique in the project
  kind,          // "rhythm" (Fruit characters, Syllables) or "pitch" (Bells, Hand signs, Stave and Pitch cards)
  set,           // the cards it was made from: "rhythm", "syllables", "pitch", "handsigns", "notation" or "pitches"
  definition,    // the tune it was timed from: a rhythm or pitch definition (src/music), version 1, with its tempo,
                 // count-in, key (a tune, as the MIDI note do sounds on) and every card as an event, in reading order
  sound,         // how it was played: { instrument, beat } for a rhythm, { sound, beat } for a tune;
                 // beat says whether the steady beat plays with the sounds in the Full song
  stave          // optional: a tune written on the stave (Notation's Create), not made from cards: how its notes
                 // are shown, { colours, names } (in their bells' colours for its key; with their pitches under them)
}
```

- A resource is checked whole (`src/project/resources.ts`): its definition as `src/music` checks a rhythm or a tune, its names as lower-case words joined by hyphens, and its `kind` against its `set` (a rhythm for `rhythm` and `syllables`, a tune for the other four; a set this build does not know is not checked). One that cannot be used is left out with a warning, and the board still opens; at most 16 are read, and of two with one id the first is kept. Inside a resource, a key the build does not know is not kept.
- Opened where its cards are made (`/resource-creator-<set>/`), the board's Audio panel shows its tempo, sound, count-in, beat and key, and, where its songs were not held, they are made again from it: byte for byte the songs it was saved with, so they match the asset ids in `audio`. The pictures on the board are not asked. On the board itself a card and its length are known by how they look; a picture that looks like none is the card whose event its cue starts with, and one with no such cue makes no sound. Opened anywhere else, the message says where to open it. Opened where other cards are made, the Audio panel says which cards it was made from and nothing is made.
- The music is the board's as it was made. A project changed afterwards in See Song keeps it as it was, and its songs are made again from it all the same, each cue moved with its beat where another tempo or count-in is chosen. One that has a song of its own there is not made again, nor one that was timed to such a song and came without it, and the panel says so.
- A tune written on the stave (set `notation`) has `stave`. Its key is its `tonic` (C, G, D, F or B♭, chosen on the stave), its time is its `beatsPerBar` (2, 3 or 4), and its events are the stave's boxes in order: each note with its beats, each empty box before a note a rest of one beat, and each beat after the last note to the end of its bar a rest of one beat, so the last bar is whole, as the stave draws it. Opened again, the rests that only fill the last bar are left to the stave, which puts them in itself; music saved before the stave filled its last bar opens the same. Its video has, on each page, a picture of each line of the stave and then one of each box over it; each box is a cue of one beat. Opened at `/resource-creator-notation/`, it is made again from its tune, not matched tile by tile, and Back opens the tune on the stave to change. A board made from the stave cards before (no `stave`) opens as it was made, its songs made again from its music, as any other's are, and Back puts its tune on the stave.
- `stave` is an optional addition, so the version stays 0.2.1. A 0.2.1 build from before the stave drops it, as a key it does not know. There the board opens with its pictures and cues; but its line pictures are tiles too, so its tiles never match its events one for one, and where its songs are not held they are not made again (the panel says so).

### 2.9 The backing track's place against the full track (0.2.2)

A project's cues are tapped to its Full song. Its Backing video plays the Backing song to the same cues, which is right only if the two recordings line up. The app compares them (`src/audio/align.ts`), and where they do not line up a correction can be accepted: by the teacher, or by the check itself for a project just made, when it is sure. An accepted correction is the project's, so it is saved.

```
timing = { alignment: { offsetSec, driftPpm, levelDb, confidence, status, method, checked, checkedHashes: { full, backing } } }
```

| Field | Type | Meaning |
|---|---|---|
| `offsetSec` | number | how late the Backing song is against the Full song at their start, in seconds; negative for early. From -600 to 600 |
| `driftPpm` | number | how much slower than the Full song the Backing song runs, in parts per million; negative for faster. From -5000 to 5000 (half a percent) |
| `levelDb` | number | the Backing song's level against the instruments of the Full song, in dB, as the check measured it. Kept for a later blend of the two; nothing is moved by it |
| `confidence` | number | how sure the check was of its own result, from 0 to 1 |
| `status` | text | what the check called the pair: `aligned`, `offset`, `drift`, `partial` or `incompatible` |
| `method` | text | whose numbers `offsetSec` and `driftPpm` are: `auto` for the check's own, `manual` for ones a teacher set by ear |
| `checked` | yes or no | a teacher has listened to the two together and marked them as lined up. Absent is read as no |
| `checkedHashes` | object | the asset ids of the two songs the correction was made for: `full` and `backing` |

- **What it means.** What the Full song plays at time T, the Backing song plays at `offsetSec + T × (1 + driftPpm / 1,000,000)`. Wherever the Backing song's sound is used, it is read at that place (`src/audio/align-apply.ts`), so it plays with the Full song. Today that is the Backing video. The pictures, the cues and the Full video are not changed by it.
- **Only once accepted.** A project that holds no `timing` plays its Backing song exactly as its file has it. The check's result is not saved: it is found again from the two songs whenever it is wanted. `offsetSec` and `driftPpm` both 0 with `checked` yes is a pair a teacher listened to and kept as it is.
- **For two songs and no others.** `checkedHashes` must be the file's own `audio.full` and `audio.backing`. A record that names other songs is left out with a warning, and so is every record in a file with one song. In the app, a correction is in force only while the two songs held are those two, by content: with either replaced, or the two swapped, it is not used and not saved.
- **Whole, or not at all.** A record that cannot be read whole (a field of the wrong kind, a number out of range, a status or method this build does not know) is left out with a warning, never half used: an offset without its drift is a wrong correction. Keys the build does not know inside the record are not kept.
- **A board made from cards has none.** Its songs are made by the app and line up by construction.

### 2.10 The versions of the song (0.2.3)

One project has one set of pictures and cues, and up to three versions of its sound. Each is a video of its own, with the same pictures at the same times:

| Version | Its sound | What the project keeps for it |
|---|---|---|
| Full | the Full song, as its file has it | nothing more: `audio.full` says which song it is |
| Backing only | the Backing song, read where the Full song is once a correction is accepted (section 2.9) | nothing more: `audio.backing`, and `timing` where there is one |
| Reduced vocal | the two mixed, so that the singing is quieter | `versions.reducedVocal.voice` |

```
versions = { reducedVocal: { voice } }
```

| Field | Type | Meaning |
|---|---|---|
| `reducedVocal.voice` | number | the singing's level as a share of its own, from 0.01 to 0.99. The app offers 0.05 to 0.95 by twentieths |

- **What it means.** With the Backing song lined up with the Full song, and *g* the gain that takes it out of the Full song (the alignment check's level), the Reduced vocal's sound is `voice × full + (1 − voice) × g × backing` (`src/audio/versions.ts`). Where the Full song is the Backing song with singing over it, that is the band exactly as loud as it was and the singing at `voice` of its level. 0 would be the Backing only version and 1 the Full version, which are versions of their own, so neither is a level a Reduced vocal may have.
- **Only once made.** A project has no `versions` until a teacher makes a Reduced vocal. The level it begins at is the app's (one half); it becomes the project's when the teacher makes the version, and each change after that is the teacher's. A level nobody chose is never written into a file.
- **Whether the two songs may be mixed is not kept.** It is worked out from the two songs themselves each time, with what the teacher has accepted (section 2.9): the check must call them one recording, they must line up, and the check must be at least fairly sure or a teacher must have listened and marked them. So a file cannot say that two recordings belong together, and a project keeps its Reduced vocal's level through a time when it cannot be made (the app then says why).
- **Where the Backing song is read for the mix is not kept either.** The mix reads it where the check measured it, to the sample, which is not always where the Backing video plays it: the check calls two songs within two thousandths of a second lined up and moves nothing, which no video shows, but two copies of one band a thousandth of a second apart cancel at 500 Hz when they are added. Only where a teacher has put the Backing song somewhere else by ear does the mix read it there.
- **Whole, or not at all.** A record that cannot be read whole (no `reducedVocal`, a `voice` that is not a number from 0.01 to 0.99) is left out with a warning. Keys the build does not know inside it are not kept.
- **A board made from cards has none.** Its two songs are made by the app, and its Full and Backing videos are all it has. A `versions` section in such a file is left out with a warning, and the board is written as before.

### 2.11 A page read wider than its PDF shows it (0.2.4)

A PDF page has a page area (its CropBox, kept within its MediaBox). That is the page a viewer shows, and the page See Song has always read. A file can keep artwork outside it: a board exported with its edges cut too tightly still holds the outer tiles the cut went through. A PDF chosen as the board is looked round for such artwork, and where there is some the teacher is asked, when the project is started, which to use: the page as the PDF shows it, or the whole sheet (KD55). The whole sheet is kept on each page it applies to:

```
source = { asset, page, pageBox: { left, top, right, bottom } }
```

| Field | Type | Meaning |
|---|---|---|
| `pageBox.left`, `.top`, `.right`, `.bottom` | whole numbers from 0 to 14,400, not all 0 | how many PDF points (72 to the inch) more of the sheet the page takes in on each side of the page **as it is shown**, so after the page's own rotation |

- **What it means.** The page's picture is the PDF's page area with that much more round it, drawn at the same two pixels to a point: its width is the page area's width in pixels and `2 × (left + right)`, and so for its height. A tile's `x` and `y` are on that wider page. The page area is the same drawing inside it: the reader is given a larger window, and nothing is moved or scaled.
- **The PDF is only read.** It is never cut, changed or written again, and a package holds it byte for byte as it was given. `pageBox` says how to read it.
- **Only where chosen.** A project whose pages are all read as the PDF shows them has no `pageBox` anywhere and is written as before (section 6, rule 5). Every project saved before 0.2.4 is such a project: it opens with the pages it had.
- **As far as the artwork, not the sheet.** The reader the app uses (pdf.js) gives a page's area and not the size of the sheet it was cut from. So the app looks: it draws the page small with a margin as wide as the page's longer side, reads the margin for ink, and offers the page as far as the ink goes on each side and 6 points of clear paper (`src/runtime/pdf-sheet.ts`). A `pageBox` is therefore not the PDF's MediaBox; a sheet with blank paper round its artwork is not offered whole; and whatever the file draws out there is ink, a printer's marks as much as a tile. Both pages are drawn side by side before one is chosen.
- **Always wider across.** A page box adds at least one point on the left and one on the right, also where the artwork found was only above or below. A build from before 0.2.4 takes an offered board's page for the project's page when the two are one width and the board's is no taller, and would then cut every tile's picture from the wrong place on a page that had only grown taller. With the point each side it says that the file's size differs from the project's and shows no picture. Both were checked on the build of 22 December 2026 (`cd007cd`).
- **Putting the pictures back.** When the project is opened with its PDF (in a package, or offered), each page is drawn from the PDF with its own `pageBox`. Nothing is asked again and nothing is looked for again.
- **Whole, or not at all.** A `pageBox` that is not four whole numbers in range, or is all zeros, cannot be trusted, and a page's tiles are placed on the wider page. So the page's whole `source` is then left out with a warning, and the page is not drawn from a file it may not fit. Keys the build does not know inside a `pageBox` are not kept.
- **Only a page of a PDF.** A picture is its own whole. A `pageBox` on a page whose asset is not a PDF is left out with the page's `source`, with a warning.
- **How large.** A wider page may have 16 million pixels at most (4,000 by 4,000, which every browser's canvas holds). Where the page that would hold the artwork is larger, the whole sheet is not offered for that page and the app says so. What was found and not chosen is not kept: the PDF can be looked at again.

### 2.12 Example

Trimmed from a committed fixture (`test/fixtures/formats/0.2.0/micro.json`): hashes are shortened, numbers are rounded and `...` stands for what is left out, so this is not valid JSON as shown.

```json
{
  "app": "See Song",
  "version": "0.2.0",
  "date": "2026-12-11T15:58:23.540Z",
  "songTitle": "Micro",
  "mode": "karaoke",
  "sourceFiles": { "pdfName": "a4p-4x4.pdf", "imageNames": [], "audioVocalName": "song8-full-44k.wav", "audioBackingName": "song8-backing-44k.wav" },
  "styleConfig": { ... },
  "gridConfig": { "contentThreshold": 245 },
  "scaffold": { "enabled": true, "levelCount": 3, ... },
  "latencyOffset": 0,
  "currentView": "result-view",
  "globalSequence": [
    { "id": "o1", "page": 0, "sym": 0 },
    { "id": "o2", "page": 0, "sym": 1, "removalLevel": 1 }
  ],
  "timings": [
    { "id": "o1", "st": 1, "et": 2.5, "dir": "" },
    { "id": "o2", "st": 2.5, "et": 4, "dir": "" }
  ],
  "round": { "start": -1, "end": -1 },
  "pages": [{
    "pageIndex": 0, "width": 1190, "height": 1683,
    "symbols": [
      { "id": "t1", "x": 69, "y": 171, "width": 246, "height": 319,
        "direction": "", "startTime": 0, "endTime": 0, "customImageBase64": "" }
    ],
    "sequence": [],
    "source": { "asset": "sha256:4a699798...16b3", "page": 1 }
  }],
  "ids": { "tile": 17, "occurrence": 5 },
  "assets": [
    { "id": "sha256:4a699798...16b3", "kind": "pdf",   "bytes": 7883,   "name": "a4p-4x4.pdf" },
    { "id": "sha256:b7525693...41cb", "kind": "audio", "bytes": 705644, "name": "song8-full-44k.wav" },
    { "id": "sha256:6428c58a...6312", "kind": "audio", "bytes": 705644, "name": "song8-backing-44k.wav" }
  ],
  "audio": { "full": "sha256:b7525693...41cb", "backing": "sha256:6428c58a...6312" }
}
```

## 3. Identifying things by content

- An asset is named by the SHA-256 of its bytes (`src/assets/sha256.ts`). The browser's `crypto.subtle` is used where it exists; it exists only on a secure page (https or localhost), so a plain implementation is built in for a classroom that serves the app over plain http. Both give the same answer for every input, and the unit tests check them against published vectors and against Node's own SHA-256.
- A file name is a hint for a person and never identifies anything: two files with the same bytes and different names are one asset, and one changed byte is a different asset.
- The asset store (`src/assets/store.ts`) holds originals exactly as imported. It can re-hash what it holds (`verify`) to show an original has not changed.
- **Putting the pictures back.** A file saved from 0.2.0 on names its board by hash, so a board whose hash matches puts its pictures back without asking, whatever it is called. A file saved before that carries only file names and page sizes: a board that matches by name, page count and page sizes is *offered*, with the question "Use this board for the pictures?", and applied only if the person says yes. A board that does not match is refused with the reason, and nothing changes.
- **Runtime page ids.** Page `n` (from 1) of a PDF asset is read as the source `pdf:<64 hex>:<n>:<box>`. The only box today is `view` (the page area the PDF declares). The box is not stored in files yet; slice B2 may add an optional field for it.

## 4. Loading

### 4.1 Two steps that cannot leave a project half open

`loadProject(source, store, host)` (`src/project/load.ts`) is the one way a project is opened. The See Song page, the tests and (from A+) the package reader all call it; none of them clicks a file input.

1. **Prepare.** Read the text, parse it, check it, bring it up to the current format (all pure, `src/project/parse.ts` and `migrate.ts`), then the host builds the whole project in memory: decoded pictures, page backdrops, the flat list, the audio. Nothing already open is touched. Any failure stops here.
2. **Commit.** The host swaps the prepared project in, in one synchronous step with nothing left to fail.

A file that cannot be loaded therefore changes nothing: not the open project, not its undo history, not its audio. The failure names its stage (`read`, `parse`, `validate`, `prepare` or `commit`).

### 4.2 What is refused

A file is refused, with its reason, if:

- it is not valid JSON (it may be cut short or damaged), or not an object;
- `app` is not `See Song` or `Widget Machine`;
- it has no pages (missing or an empty list), a page with no list of tiles, or a tile that is not an object;
- it is past a limit (section 4.4).

Each problem found is an *issue* with a stable code, a path in the file (`pages[1].symbols[3]`) and a sentence a person can read.

### 4.3 What is repaired and reported

Everything else loads, with a warning. This is the rule that keeps every old file opening:

- settings the file lacks take their defaults, never the open project's values; a setting that is not usable is replaced;
- a step that points at a tile that does not exist is dropped with its own timing; timings beyond the number of steps are left out;
- pages nobody ordered keep their tiles, page by page (an older file whose order was per page is brought up to date);
- ids that cannot be used are reassigned; a round loop that points past the end is cleared;
- a page size, a tile measurement or a picture that is not usable is replaced or left out, naming which;
- an asset record that is not valid is left out; a duplicate is dropped (the first is kept); a source or song that names an asset the file does not list is left out;
- a track correction (`timing.alignment`, section 2.9) that cannot be read whole is left out, and so is one made for other songs than the file's own: the Backing song then plays as its file has it;
- a Reduced vocal version (`versions`, section 2.10) that cannot be read whole is left out, and so is one in a board made from cards: the Full and Backing videos are not affected;
- a page's `source` whose `pageBox` (section 2.11) cannot be read whole is left out, and so is one that gives a `pageBox` to a page that is not a PDF's: the page keeps its size and its tiles, and has no picture until a board is offered that fits it;
- a file saved by a newer format loads with a warning that what this build does not know will not be kept if it is saved again.

### 4.4 Limits

| What | Limit |
|---|---|
| pages | 1,000 |
| tiles on one page | 5,000 |
| tiles in all | 20,000 |
| steps of the reading order, and recorded timings | 50,000 each |
| a page side | 1 to 32,767 pixels |

Real projects are far below every one of them (the largest reference project has three pages and sixty steps). They exist so that a damaged or hostile file is refused with a message instead of exhausting memory. A picture has no limit of its own.

## 5. "The same project": canonical form

Two files of one project differ in small ways that mean nothing: the moment each was written, the names its files had that day. `canonical` (`src/project/canonical.ts`) removes exactly those, puts the keys in order and writes numbers as JSON does, so two files can be compared as text. The migration suite, `npm run compat-check`, the package round trip and the built-in sets all use it; nothing else decides what "the same" means.

The **volatile paths**, removed before comparing, are listed once in `VOLATILE`:

| Path | Why it means nothing |
|---|---|
| `date` | when the file was written |
| `sourceFiles` | the names the files had; the files are identified by content |
| `assets.*.name` | the same, in the asset records |

Everything else is part of the project, including the ids and the version. The suite checks that saving a loaded file gives the canonical form of the migrated original, and that saving again changes nothing.

## 6. Versions and compatibility

| Format | Written by | What it holds | An older build |
|---|---|---|---|
| 0.1.0 | Release 0 and before | pages, tiles, the per-page order, `globalSequence`, positional `timings`, `round` | (the reference) |
| 0.2.0 | slice A | adds ids on tiles, steps and timings, `ids`, `assets`, `audio`, `pages[].source` | opens it; if it saves again it drops those additions and rewrites `version`; the names under `sourceFiles` come out empty because it holds no files |
| 0.2.1 | the owner's live check (boards keep their tune) | adds `resources`: the music a board made from cards was made with (section 2.8) | a 0.2.0 build opens it, says it has a section it does not know, and, if it saves again, drops `resources` and rewrites `version`; a 0.1.0 build as for 0.2.0, and `resources` goes too |
| 0.2.2 | track alignment (22 December 2026) | adds `timing.alignment`: the Backing song's place against the Full song (section 2.9). Written only by a project that holds one (rule 5) | a 0.2.1 build opens it, says it is from a newer version and has a section it does not know (`timing`), and, if it saves again, drops `timing` and rewrites `version`; its Backing video then plays the Backing song as its file has it. Earlier builds as for 0.2.1, and `timing` goes too |
| 0.2.3 | named versions (22 December 2026) | adds `versions`: the Reduced vocal version of the song, with the level of its singing (section 2.10). Written only by a project that holds one (rule 5) | a 0.2.2 build opens it, says it is from a newer version and has a section it does not know (`versions`), and, if it saves again, drops `versions` and writes its own format; the Full and Backing videos are as they were, and the Reduced vocal has to be made again. Earlier builds as for 0.2.2, and `versions` goes too |
| 0.2.4 | whole PDF pages (22 December 2026) | adds `pages[].source.pageBox`: how much more of its sheet a page of a PDF is read to (section 2.11). Written only by a project with such a page (rule 5) | a 0.2.3 build opens it and says it was saved by a newer version. It shows the tiles on a page of the saved size. Given the PDF (offered, or in a package), it says the pictures for that page could not be drawn because the file's size differs from the project's, and shows none: never a picture from the wrong place. If it saves again it drops `pageBox` and writes its own format; the page keeps its size, so the PDF's page as shown no longer fits it, and the pictures cannot then be put back from the PDF by any build. Earlier builds as for 0.2.3; those from before 0.2.0 drop the whole `source` |
| package 1 | slice A+ (18 December 2026) | the `.seesong` container (section 7); the project inside it is the JSON of the build that writes it (0.2.1 to 0.2.4, by what the project holds) | shows its ordinary "not a project file" message and changes nothing |

The rules that keep this safe:

1. One format number per slice. Later fields are optional additions with documented defaults.
2. A new format keeps writing every field the previous build reads, in the shape it reads it, until a release removes one with a changelog entry.
3. `npm run compat-check` builds each older build listed in `test/compat-refs.json`, opens every committed saved file in it, and compares what a re-save loses with the list written there. A loss not on the list fails the check, and so does a listed loss that nothing shows.
4. A new value of a setting the file already has needs no format step where every older build reads it as a value it has, and that value shows the project as it should be seen there. The two lanes styles (section 2.2) are such values: every build listed in `test/compat-refs.json` reads them as the sheet, as its code shows, and saved again there they are the sheet. No committed saved file is in lanes, so `npm run compat-check` does not open one.
   A new key inside a settings object needs none either where every older build keeps a key it does not know there, and shows the project as it should be seen without it. `gridConfig.board` is such a key: every build listed in `test/compat-refs.json` keeps it, as its code shows, with every tile where it is. What such a build does not know is where the next card goes: it puts it in one of the 4 by 6 places.
5. **A file says the oldest format that holds everything in it** (`formatOf`, `src/project/model.ts`). 0.2.2 adds one optional section, so a project without it is written as 0.2.1, byte for byte as before, and a build from before 0.2.2 opens it without a word about a newer version. Only a project that holds a track correction is written as 0.2.2, only one that holds a Reduced vocal as 0.2.3, and only one with a page read wider than its PDF shows it as 0.2.4 (with or without the others: a file's format is the newest thing in it). A build reads every format up to the newest it knows (`NEWEST_FORMAT`) without that warning.

## 7. The package (`.seesong`), slice A+

### 7.1 What it is for

The JSON file is light and is what most people will keep sending around, but it cannot carry the board or the songs. A package carries them too, so a finished project moves to another computer and opens with nothing else. The project inside is the same JSON, written by the same `serialize`, so there is still one loader and one meaning of "the same project".

### 7.2 Container

A ZIP file, written and read by the app's own small ZIP code (`src/project/zip.ts`), not by the JSZip library the app uses for stage videos. Every entry is **stored** (compression method 0): the media is already compressed or does not compress, and a reader that refuses any other method cannot be fed a compression bomb, because every size in the file is then a real size. No encryption, no ZIP64, no data descriptors, no multi-part archives, no comments or extra fields. Entries carry one fixed date (1 January 1980, the earliest a ZIP can hold) and are sorted by path, so one project saved twice gives the same bytes apart from the volatile fields.

The reader checks the ZIP's central directory itself before reading any entry: every record where the directory says and inside the file, no two entries sharing bytes, every name once (ignoring case), and every entry's CRC-32. JSZip cannot make these checks on its own: given two entries with one name it quietly keeps the later one, and it does not say how an entry was compressed (both tested against the version in `package.json`). So the writer is the reader's other half, and the unit tests check both against JSZip.

### 7.3 Layout

| Path | Holds | Count |
|---|---|---|
| `manifest.json` | what the package contains, with a size and SHA-256 for every other entry | exactly 1 |
| `project.json` | the project, byte for byte what Save project would write (format 0.2.1 today) | exactly 1 |
| `assets/<64 hex>` | the original bytes of one asset; the name is the asset id without `sha256:`, and has no ending | one for each asset the project refers to |
| `definitions/<path>` | musical definitions. The music of a board made from cards is in `project.json` (`resources`, section 2.8), so today's projects have none here | reserved |
| `teaching/<path>` | teaching marks and notes (release 2) | reserved |

Nothing else is allowed. A package never holds videos, resized pictures, page renders or caches: only originals, and the project that refers to them.

**A custom picture is not a separate entry in A+.** Format 0.2.0 keeps it inside the project as an embedded PNG, so in a package it travels inside `project.json`. Keeping the uploaded bytes as an asset needs a new optional project field, and A+.4 holds the JSON unchanged; a later slice that keeps originals of pictures adds it, and the layout above already has room (`assets/`).

**A board made from cards** (format 0.2.1) has no board file: its page is drawn from the cards, whose pictures are in `project.json`. Its songs were made, not added, but the project records them as audio assets like any other (section 2.8), so a package carries them, and the project plays and exports wherever it is opened, in Create or in See Song.

### 7.4 `manifest.json`

```json
{
  "package": { "format": 1, "created": "2026-12-11T16:00:00.000Z" },
  "app": "See Song",
  "projectFormat": "0.2.1",
  "entries": [
    { "path": "assets/4a699798...", "kind": "pdf",     "size": 7883,   "sha256": "4a699798...", "name": "a4p-4x4.pdf" },
    { "path": "assets/6428c58a...", "kind": "audio",   "size": 705644, "sha256": "6428c58a...", "name": "song8-backing-44k.wav" },
    { "path": "project.json",       "kind": "project", "size": 7342,   "sha256": "..." }
  ]
}
```

| Field | Rule |
|---|---|
| `package.format` | a whole number; this document defines `1`. A larger one is refused: "made by a newer version of See Song" |
| `package.created` | when the package was written; volatile |
| `app` | an accepted app name |
| `projectFormat` | a copy of `project.json`'s `version`; a mismatch means the package is damaged |
| `entries` | every entry except `manifest.json`, sorted by `path` |
| `entries[].path` | as section 7.5 |
| `entries[].kind` | `project`, `pdf`, `image`, `audio`, `definition` or `teaching` |
| `entries[].size` | the entry's length in bytes |
| `entries[].sha256` | the 64 lowercase hex digits of the SHA-256 of the entry's bytes |
| `entries[].name` | optional; the file's name when it was added. A hint for people who unzip a package; volatile |

For `pdf`, `image` and `audio` the path must be `assets/` and the `sha256`, and the `kind` must equal the `kind` of that id's record in `project.json`'s `assets`.

### 7.5 Rules for entries

1. **Paths.** A path is `manifest.json`, `project.json`, `assets/` and 64 lowercase hex digits, or `definitions/` or `teaching/` followed by one or more segments made only of letters, digits, dots, underscores and hyphens. No segment is empty, `.` or `..`; none is over 100 bytes; the whole path is at most 200 bytes. Absolute paths, backslashes, drive letters, control characters and non-ASCII names cannot match, so none is accepted.
2. **Unique.** No two entries have the same name, ignoring case (so the package unzips safely on any system).
3. **Same set.** The files in the ZIP are exactly `manifest.json` and the entries the manifest lists. A file the manifest does not list is refused; so is a listed file that is missing. (Directory entries, which hold nothing, are ignored.)
4. **Intact.** Each entry's length equals its `size` and its SHA-256 equals its `sha256`. A changed byte anywhere refuses the whole package.
5. **Stored.** Any entry that is not stored (method 0), is encrypted, or needs ZIP64 is refused.
6. **Kept.** An entry under `definitions/` or `teaching/` that this build does not understand is read as opaque bytes, verified like any other, and written back unchanged when the project is saved as a package again. It is never interpreted.

Every refusal names the entry at fault, for example: "The package was not opened because `assets/6428c58a...` has been changed or damaged: its contents do not match the manifest. Nothing in your open project changed."

### 7.6 Limits

| What | Limit |
|---|---|
| the package file | 256 MiB (268,435,456 bytes), checked from the file's size before any byte is read |
| entries | 4,096 |
| `manifest.json` | 1 MiB |
| a path | 200 bytes |
| the project inside | the same limits as the JSON file (section 4.4) |

One byte over a limit is refused with a message that says the limit; at the limit it succeeds. The reader takes the limits as a parameter so the tests can check the boundary with small packages.

Measured on 18 December (criterion A+.5, `npm run bench`) on the largest synthetic project, `long` (a 30 MB package: a three-minute song and a three-page board): Save all 0.52 s; opening the package in a fresh browser 1.06 s, against 0.81 s for its project file with the board and songs already held; the page's renderer at its highest 330 MB, against 292 MB. So opening costs about the package's size again in memory, not twice it: each original is copied once, into the file the app then holds, and not hashed a second time. The limits stay as below until a device that cannot open a package near them is found.

These numbers are a starting point, to be recalibrated from measurements before they are frozen. What is known: a three-minute stereo WAV at 44.1 kHz is about 30 MB, so a board and two such songs come to well under 100 MB. Hashing is not the cost: slice A's benchmark hashed the two 15 MB songs of its largest project in 46 ms with `crypto.subtle` and 199 ms with the plain implementation (about 150 MB/s), so even a package at the limit hashes in a couple of seconds. Memory is the constraint. Opening holds the package once and again while each entry is copied into the asset store, so peak memory is expected to be about twice the package, which is about 512 MiB at the limit and more than a phone may have. A+.5 records the time and peak memory of the largest synthetic project and guards them, and the limit is lowered if a real device cannot open a package near it.

### 7.7 Opening

**Recognised by content.** The extension is a hint and nothing more.

| The file begins with | Treated as |
|---|---|
| `PK` and the ZIP signature | a package |
| anything else | a JSON project, read as every file was before packages; one that is not a project is refused with the message it always had ("Failed to parse project file…") |

So a package renamed `.json` opens, and a JSON file renamed `.seesong` opens. A ZIP that is not a package (the stage videos, say) is refused: "It has no manifest.json, so it is not a See Song package." (`sniffProjectFile` in `src/project/package.ts` also tells a JSON project, optional byte order mark and white space then `{`, from neither; the app reads anything that is not a package as a project file, so that the messages people already know stay as they are.)

**Steps for a package**, all before anything in the open project changes:

1. Check the file's size against the limit.
2. Read the central directory and apply rules 1, 2, 3 and 5 of section 7.5, and the entry and size limits.
3. Read and check `manifest.json`.
4. Read each entry and apply rule 4, showing progress ("Checking the package: 3 of 5 files") and offering Cancel until the commit.
5. Load `project.json` through `loadProject` into a **staging** asset store (a separate store, not the app's). The usual validation, limits and repairs apply.
6. Cross-check: each `pdf`, `image` and `audio` entry must have the same kind and size as the project's record of it, or the package is refused. An asset the project lists that the package does not hold is reported and the package still opens (the pictures stay grey until the board is added, as with a JSON file). A package asset the project does not use is left out, with a note.
7. Commit through the host in the one synchronous step. Only then do the staged assets move into the app's store.

After the commit the board and both songs are held as if they had been dropped on the Upload view: the pictures are back (the hash matches, so nothing is asked), the Full and Backing songs are the project's songs, and Play works with no further step. If any step fails, the person is told which entry or rule failed and nothing has changed.

### 7.8 Saving

- **Save all** (the app bar, beside Save) builds `project.json` with `serialize`, then one `assets/<hex>` entry for each asset the project refers to, with the bytes from the asset store, each hashed again first so a package can never carry bytes that do not match their name. It then writes `manifest.json`, the ZIP, and downloads `<name>.seesong`. Entries under `definitions/` and `teaching/` of the package the project was opened from go back in unchanged.
- Save all is offered whenever a project is open, but it never writes a package that is not self-contained. If the project refers to an asset the app does not hold (for example it was opened from a JSON file and the board was never added), the app names it and offers Save project instead.
- **Save project** keeps writing exactly the JSON it writes today. The first time in a page that it saves a project that refers to assets, a note at the foot of the window (not a dialog: it goes after 12 seconds, or when closed) says what the file does not hold: "This file holds the project, not its board or songs ("a4p-4x4.pdf", "song8-full-44k.wav"). Keep those files with it, or use Save all to put everything in one file."


### 7.9 What a package never does

- It never changes a byte of an original: no re-encoding, no resizing, no recompression.
- It holds no code, and nothing in it is fetched from elsewhere; it refers to nothing outside itself.
- It carries the names the files had when they were added, as hints. A person who shares a package shares those names (as a JSON file already does through `sourceFiles`); rename a file before adding it if its name should not travel.
- It carries the songs exactly as they were added. Sharing a package shares the songs, so the same permissions apply as for sharing the song files.

### 7.10 Older builds

A build without package support, offered a package, reads it as text, fails to parse it as JSON, shows its ordinary "failed to parse project file" message, and changes nothing. `npm run compat-check` shows this on every build in `test/compat-refs.json` (criterion A+.7). Those builds' Open picker also lists only `.json`, so a `.seesong` may be hidden in a filtered dialog.

### 7.11 "The same package"

Two packages are the same when:

- `project.json` is canonically equal (section 5);
- every other entry (the assets, and anything under `definitions/` or `teaching/`) has the same path, kind, size and SHA-256, so each asset is byte for byte what was imported; and
- the manifests are equal apart from their volatile fields: `package.created`, `entries.*.name`, and the `size` and `sha256` of the `project.json` entry.

The last pair is left out because it describes `project.json`'s raw bytes, and those differ between two saves of one project: they contain the time the file was written (`date`, section 5). So the project entry is compared canonically, as above, and not by its recorded size and hash. Those two values still do their job when a package is opened: `project.json` is read against them (rule 4 of section 7.5), so a package whose project entry was changed or damaged is refused.

Package, open, package again must be the same in that sense.

## 8. Where each A+ criterion is specified

| Criterion (`docs/delivery-plan.md`) | Specified in |
|---|---|
| A+.1 portable: a package opens in a fresh browser with no original files and exports the same frames and sound | 7.7 (what is held after opening) |
| A+.2 no degradation: originals are byte-identical; nothing resized or re-encoded | 7.3, 7.8, 7.9, 7.11 |
| A+.3 integrity: an altered, missing, duplicate, oversize or unsafe-path entry refuses the whole load and names the entry | 7.5, 7.7 |
| A+.4 the JSON is unchanged | 7.3 (`project.json` is the JSON save), 7.8 |
| A+.5 limits are explicit, measured and guarded | 7.6 |
| A+.6 open by content | 7.7 |
| A+.7 older builds | 7.10 |
| A+.8 reserved slots round-trip unchanged | 7.3, 7.5 rule 6 |

## 9. Decisions

Settled on 18 December 2026, when slice A+ was built (the first on 11 December).

1. **The file ending is `.seesong`.** Decided 2026-12-11. Opening is by content, so renaming never breaks a file.
2. **Everything stored, read strictly (7.2).** A larger file when a project has WAV songs, against a package that can never be a compression bomb and whose every size is checked up front.
3. **Limits: 256 MiB and 4,096 entries (7.6).** The starting values. A+.5 records the time and memory to save and open the largest synthetic project and guards them; the limit comes down if a real device cannot open a package near it.
4. **Save all only when self-contained (7.8).** A package with a gap would not be what one file with everything promises; the app names what is missing and offers Save project.
5. **Custom pictures stay inside `project.json` (7.3).** Keeping their uploaded bytes needs a new project field, which waits for the slice that keeps originals of pictures.
6. **A newer package format is refused; a newer project inside a package opens with a warning (7.4, 4.3).** A package is an integrity-checked container, so guessing at an unknown structure is less safe than asking for an update.
7. **The Open picker lists `.json` and `.seesong`, and the content decides (7.7).** Whether iOS lets a `.seesong` be chosen is unverified: there is no device to check it on (slice S).
8. **File names travel in the package as hints (7.4, 7.9),** so a package unzipped by hand shows the files' own names.
9. **After Save project, a note once a page, not a dialog (7.8).** A dialog after every save would come to be dismissed unread.
10. **A package that lacks an asset its project lists still opens, with a report (7.7, step 6),** as a JSON file does, so a package from another writer is not refused for less than damage.
11. **The ZIP is the app's own code, not JSZip (7.2):** the reader must make checks JSZip cannot, and the writer is its other half.
12. **The button is called Save all.** What it writes is a package; "Save all" says what a person gets.
13. **0.2.2 is written only where it is needed (section 6, rule 5).** Decided 2026-12-22, with track alignment. A project with no track correction has nothing 0.2.2 adds, so writing it as 0.2.2 would only make every older build warn about a newer version for a file it reads completely. It also keeps a board made from cards, which never has a correction, saving as 0.2.1.
14. **A track correction is saved only once accepted, and whole (2.9).** The check's result is not the project's: it can be found again from the two songs, and a later build may measure better. What a teacher accepted, or the check applied and said, is the project's, and is what a Backing video is made with.
15. **Of the three versions, only the Reduced vocal's level is kept (2.10).** Decided 2026-12-22, with named versions. Full and Backing only are the project's two songs: a record saying so would be a second place for the same fact, and one a file could have wrong. The Reduced vocal needs one number, and has it only once a teacher has made the version, so that a level the app began at is never read back later as one a teacher chose.
16. **`versions` is its own format step, 0.2.3, not part of 0.2.2.** Track alignment and named versions are separate pieces of work that may be released apart. A build with the first and not the second would then meet a 0.2.2 file holding a section it does not know, with nothing to tell it the file was newer than itself. If the two are released together, the step can be folded into 0.2.2 before either is in use.
17. **Whether two songs may be mixed is never kept (2.10).** A saved yes would outlive the songs it was said of. The check runs again on the songs the project holds, and the rule is applied to what it finds.
18. **A wider page is kept as four margins, in points, on the page as shown (2.11).** Decided 2026-12-22, with whole PDF pages (KD55). Not as the name of one of the PDF's boxes: the reader gives no such box, and what is offered is as far as the artwork goes. Not in pixels: points say how to read the file at any size, which a tile drawn again for a larger video needs. And on the page as shown, so that left is left on the screen whatever the page's rotation.
19. **The whole sheet is offered, never taken unasked, and asked about when the project is started (2.11).** The owner's decision of 22 December 2026: "choose option 1 using reliable PDF page geometry. Offer recovery beyond the displayed crop where the source contains recoverable artwork. Preserve the original and report limitations honestly." A project's tiles are placed on the page it was made from, so the choice belongs to that moment, and a project already made keeps the page it has.
20. **A wider page is always wider across (2.11).** So that no build from before 0.2.4 can take the PDF's page for the project's and cut the tiles' pictures from the wrong place. It costs a point of clear paper each side on the rare sheet whose artwork runs only above or below its page.
21. **What was found and not chosen is not kept (2.11).** A project made from the pages as the PDF shows them is written exactly as before, with no record that more was on offer. The PDF says so itself whenever it is looked at.
