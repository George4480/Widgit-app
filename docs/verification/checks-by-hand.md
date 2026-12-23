# Checks by hand: what is still outstanding

The owner, 22 December 2026: "Keep real phone/tablet, Safari, screen-reader, lone PNG/MP3 import and classroom
speaker-delay checks explicitly outstanding until verified. Automated Chromium testing is not a substitute for these
checks." And: "Preserve Windows/iPad classroom playback as an outstanding verification gate for actual exported Full
and Backing files."

**Every check in this file is outstanding. None is recorded as done.** The tests run in Chromium on Linux, on one
machine and on CI, with a smoke test of exports in Firefox and in Playwright's WebKit. No record says that anything
here has been tried on a phone, a tablet, Safari, a screen reader, with an MP3 or through a classroom's speakers. The
playback gate for Windows and iPad is in `export-devices.md`, with its sheet.

**How a check is recorded.** One row in the table at the end: what was checked; the device, its system, and the
browser with its version; the build (the address the app was opened at and the date, or the commit); the date; what was
seen; and the evidence (a photograph of the screen, or the file that was made). A check passes only on the device it
names: a run on another machine proves nothing about this one. No person is in a photograph, and nothing about a pupil
is written down.

**What to use.** The example in `examples/evaluation-song/` (a board, a Full track and a Backing track, generated in
this repository), unless a check says otherwise.

## 1. A real phone and a real tablet

On each: an Android phone or tablet in Chrome, and an iPhone or iPad in Safari. Hold it upright, then on its side.

| Screen | What to do | What to look for |
|---|---|---|
| Upload | Add the board and the two tracks with "Browse Files", from wherever the device keeps files | The three cards show the files' names. Nothing runs off the side. "Start Project" can be reached and pressed |
| Refine Grid | Press "Fill". Select a tile, move it, drag its corner, delete it, undo | Every tile has its outline. A finger can select a tile and take hold of a corner. The side tools and the zoom buttons are large enough to press without pressing a neighbour |
| Set Order | Tap the tiles in the order they are sung; press "Auto" on another page | Each tap adds one step, and only one. The list of steps can be scrolled |
| Sync Timing | Tap the timing through the song | The song is heard (on an iPhone or iPad, with the silent switch on and off). The tap button answers each tap in time. "Reset Recording" asks first |
| Preview | Play the preview. Move the slider. Open "Style" and choose each group. Open "Check by ear…" and "Reduced vocal…" | Sound and pictures together. Each group of settings opens and can be scrolled inside itself. The bottom bar wraps without anything going off the side: Quality, the line that says how long the video will be ("Video: 30 s"), "Full Video", "Backing Video". Each panel opens, its slider moves under a finger, and it closes |
| Export | Make the Full video at 720p, then the Backing video | It finishes. The note names the format. The file can be found on the device and plays in the device's own player, from start to end |
| Save | "Save all", then open the saved file again | The project comes back with its board and both tracks |
| Turning | Turn the device on its side in the middle of each screen | Nothing is lost, and the screen is still usable |

## 2. Safari

On a Mac, an iPad and an iPhone, beyond the table above:

- Whether a video is made at all, each of the two ways (`export-devices.md` says how to pin the way), and whether it is
  an MP4 or a WebM.
- Each of Safari's encoder faults listed under "Not verified" in `export-devices.md`: the app works round them, and
  none of that has been tried in Safari.
- Whether the song starts on the first press of Play and of the tap button.
- The panels ("Check by ear…", "Reduced vocal…", the question about a PDF's whole sheet): each opens, keeps the
  keyboard inside itself, and closes with Escape and with its own button.
- A board given as a PDF: its pages are read, and a PDF with artwork outside its page is asked about.
- Where a saved file goes, and whether its name is the song's.

## 3. A screen reader

NVDA with Chrome or Edge on Windows; VoiceOver with Safari on a Mac and on an iPad. Make the example's two videos from
start to finish without looking at the screen. What should be heard, and where:

- On each screen: where you are, and the step's main button by its name.
- Refine Grid and Set Order: what a press did (a tile selected, a step added or taken away).
- Sync Timing: that the recording has started and ended.
- Preview: what the check of the two tracks found, once it has ended, and what was done about it. A change of practice
  stage, said on this step. With each of "Full Video" and "Backing Video", how long the video will be and, where the
  pictures go on after the song, where its sound ends.
- An export: the name of what is being made, its progress, "Cancelling…" if it is cancelled, and the note once the file
  is saved, or the message that no video was saved and why.
- Each panel: its name on opening, each control by its name and value, and the button that opened it on closing.
- Anything that can be done with a pointer and not with the keyboard is written down as a fault.

## 4. A lone PNG, and a lone MP3

The tests give the app PDFs, PNGs and WAVs that the repository generates. It generates no MP3, so no test has ever
decoded one in the app: one test gives a WAV the name of an MP3, to see which card it is sorted to, and its bytes are
still a WAV's.

- **A lone PNG.** Start with one picture of a board (a PNG) and nothing else. What the page offers; whether "Create
  Symbol Board" makes a board from it; whether its tiles are found; whether the board's PDF can be made. Then the same
  PNG with a song, through to a video.
- **A lone MP3.** Give the app one MP3 as the song, with the example's board. Whether its card fills and its name is
  taken; whether the Sync screen plays it and draws its sound; whether the video carries it; whether the first picture
  comes up with the first note in the exported file (an MP3 can carry a little silence before its sound that a WAV does
  not). Then an MP3 with no board: what the page says. Use an MP3 made from the example's own Full track with any
  converter, so that its rights are the example's.

## 5. The classroom speaker's delay

A classroom's screen and speakers can put the sound later than the pictures, or earlier. "Picture timing", under the
preview, moves every picture earlier or later against the music, by up to a second, in the preview and in the videos.

1. Play the example's Full video through the classroom's own screen and speakers, and watch from where the class sits.
2. If each picture comes up before or after its note is heard, change "Picture timing" a tenth of a second at a time,
   make the video again, and play it again.
3. Write down the value that looks right, and how the sound reaches the speakers (a cable to the screen, Bluetooth,
   the computer's own speakers).

The correction is part of the video once it is made, so a video made for one room's delay carries it into every other
room: write down which room a video was made for.

## The record

| Check | Device, system, browser and version | Build | Date | What was seen | Evidence | Passed |
|---|---|---|---|---|---|---|
| 1. Phone (Android, Chrome) | | | | | | outstanding |
| 1. Phone (iPhone, Safari) | | | | | | outstanding |
| 1. Tablet (Android, Chrome) | | | | | | outstanding |
| 1. Tablet (iPad, Safari) | | | | | | outstanding |
| 2. Safari on a Mac | | | | | | outstanding |
| 3. Screen reader (NVDA, Windows) | | | | | | outstanding |
| 3. Screen reader (VoiceOver, Mac) | | | | | | outstanding |
| 3. Screen reader (VoiceOver, iPad) | | | | | | outstanding |
| 4. A lone PNG | | | | | | outstanding |
| 4. A lone MP3 | | | | | | outstanding |
| 5. The classroom speaker's delay | | | | | | outstanding |
