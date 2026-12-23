# Export: which browsers and devices are verified

What is known about exporting a video in each browser: the Full and Backing videos, the stage videos and the
progressive practice video. It is updated as checks are run.

See Song makes a video one of two ways. It **encodes frame by frame** (WebCodecs) where the machine can do that faster
than real time, and otherwise **records the canvas as it plays** (MediaRecorder), timed by the sound's clock. Which
way is decided by timing the machine, once per export size. The progressive video is always recorded. Where a browser
cannot record (no MediaRecorder, no format it will start, or sound that will not start), the Full, Backing and stage
videos are encoded frame by frame instead, more slowly. The progressive video cannot be made there, and the app says
why (KD66).

**Which file.** Either way, a video is an MP4 (H.264 pictures, AAC sound) wherever the browser encodes both, and a WebM
(VP9 or VP8 pictures, Opus sound) where it does not. A video without sound needs only H.264 for an MP4. Chromium has
AAC where the system provides an encoder, as Windows and macOS do. Chromium on Linux, CI's included, has none, so
there a video with sound is a WebM. Once a video is saved, a note names its format. For a WebM it says where WebM
plays and how to get an MP4.

**How the sound is timed.** Encoded frame by frame, each AAC packet is placed by its order: packet k starts 1024 × k
samples in, less what the encoder puts before the sound it is given. The app measures that once per sample rate and
number of channels, by encoding a click and finding where it comes out; where it can't, the video is a WebM. The
encoder is given silence after the song, and the file keeps the packets that hold the song and no more, so the sound
lasts to the video's end even where the encoder keeps back the end of what it is given, as WebKit's did. WebKit is
asked for Constrained Baseline pictures alone, and its AAC encoder is given a frame of silence first, for the faults
listed under "Not verified" (`src/runtime/aac.ts`, `src/runtime/browser.ts`).

## Checked automatically, on every pull request

| Browser | How | What is checked | Blocks a merge |
|---|---|---|---|
| Chromium | the whole browser suite (`test/e2e/export.spec.ts`, the characterisation suites) | frame-by-frame and real-time exports: frame count or length, size, codec, sound, pictures against the golden frames, and the note naming the format. MP4 too: a silent Backing video is an MP4 here, and one test makes an MP4 with AAC sound through a stand-in for the AAC encoder this Chromium lacks (FFmpeg's), checking the sound's timing against its source | yes |
| Firefox | `test/e2e/export-smoke.spec.ts`, in the "Firefox and WebKit smoke tests" job | the `micro` project's Full video made each way, each pinned, and its progressive video: a WebM or MP4 file, the right length (within a frame when encoded frame by frame, within 0.2 s when recorded as it plays), a sound track, and first and last pictures that are neither blank nor the same picture, as Chromium decodes the file. A file encoded frame by frame must start its sound at 0 with its pictures and lie within 5 ms of its source, as Chromium decodes it; in an MP4, each sound packet must start 1024 samples after the last, the sound must last to the video's end and less than a packet beyond, and WebKit's pictures must be Constrained Baseline. Where the browser cannot record, the progressive video must be refused with the app's message, its reason in the console, and the screen closed | no: it reports |
| WebKit (Playwright's, on Linux) | the same | the same | no: it reports |

The job uploads its report, with each browser's exported file attached, as the artifact `playwright-report-firefox-webkit`.

Chromium judges every browser's pictures, not the browser that made the file. In the first run, Playwright's WebKit drew a
flat picture when it played its own file in a `<video>` element, while Chromium found pictures at both ends of the same
file: a browser that cannot play its own file back is not an export that failed.

## Results

### The evaluation song's videos, made for the playback gate: 23 December 2026

Made on the machine the tests run on (Chromium 153.0.8010.12 on Linux), from `examples/evaluation-song/`, at 720p.
**Made and measured here; played on no classroom device.** The files were sent to the owner and are not in the
repository. What each is, read from the file with FFmpeg's tools:

| File | Made | Pictures | Sound | Length | Bytes |
|---|---|---|---|---|---|
| `Evaluation_song_full.webm` | as that browser exports it | VP9, 1280 × 720, 900 frames at 30 a second | Opus, 48 kHz, one channel | 30.02 s | 1,382,203 |
| `Evaluation_song_backing.webm` | the same | the same | the same | 30.02 s | 1,382,295 |
| `Evaluation_song_full.mp4` | with FFmpeg's AAC encoder standing in for the system's, as the tests do | H.264 High, 1280 × 720, 900 frames at 30 a second | AAC-LC, 44.1 kHz, one channel, 1,293 packets | 30.00 s | 1,227,270 |
| `Evaluation_song_backing.mp4` | the same | the same | the same | 30.00 s | 1,215,278 |

The note after each of the first two said: "Saved as a WebM video, because this browser can't make this video as MP4.
WebM plays in Chrome, Edge, Firefox and VLC. For a player that needs MP4, make the video in Chrome or Edge on Windows
or a Mac." After each of the other two: "Saved as an MP4 video: the format most video players open." Before each was
made the page said "Video: 30 s", and nothing of the sound ending first, as the song lasts as long as the video.

Each file's sound, decoded by FFmpeg and matched against the track it was made from: the WebM files' sound lies 0.7 ms
after its source (32 samples, as measured for Opus before), the MP4 files' at its source's own samples, each with a
correlation of 0.9999; against the other track each scores 0.78, so the Full videos carry the notes and the Backing
videos do not. A frame taken from each at 1 s, 2.5 s, 9.5 s and 17.5 s shows the same picture in all four: the song's
name, then "sun", "rain" and "duck" in the middle.

That is what the files are. Whether a classroom's players open them, and play them in time, is the gate below.

### The fix on CI, and where the sound ended: 19 December 2026

On CI's run of the fix (the second push to PR #93), the smoke tests passed in both browsers. Playwright's WebKit made
the `micro` Full video as an MP4 both ways: it has no recorder, so the way pinned to record went on frame by frame
(KD66). The two files were alike: H.264 in Constrained Baseline, AAC-LC at 44.1 kHz in one channel, 255 frames,
367 sound packets, 458,289 bytes, 8.500 s. Each packet started 1,024 samples after the last, and the edit list skipped
2,624 samples (the frame of silence and the encoder's own 1,600). FFmpeg's decoding of each, matched against the
source, put the song at its own samples: lag 0, correlation 0.99998. Firefox made WebM files, as it has no AAC
encoder: their sound lay 32 samples (under 1 ms) from the source, correlation 0.9999.

The files showed one more fault: the sound stopped 1,666 samples (38 ms) before the pictures, at 8.462 s. WebKit's
encoder gave 367 packets for the 375,874 samples it was given (the frame of silence, then the song made up to the
video's 8.5 s), a packet for each whole 1,024, and kept back the rest, flushed or not. Less the 2,624 before the song,
those packets held 373,184 of its 374,850 samples. This song's last half second is silence, so nothing was heard
missing, but a song that runs to the video's end would lose its last 38 ms. The first push's file had the same 367
packets, so the fault was there from the start. Since then, the app gives the encoder 5,120 samples of silence after
the song (the longest lead believed, 4,096, and a packet) and keeps the packets that hold the song and no more. The
smoke test checks that the sound lasts to the video's end and less than a packet beyond: these two files fail that
check. CI's run of this fix is recorded in PR #93's description.

### WebKit makes an MP4, and its sound was mistimed: CI, 19 December 2026

With MP4 first (PR #93), Playwright's WebKit on Linux made the `micro` Full video as an MP4: H.264 in the High
profile, AAC sound, 461,239 bytes, 8.500 s. The smoke test passed it, as it checked only that a sound track was there.
Its sound was not timed as made. The library that wrote the file (mediabunny) placed each AAC packet at the time the
encoder stamped on it, and WebKit's encoder stamped each one with the start of the block of sound it was finished in:

| Packets | Time written for each (in 1/44100 s) | What it was |
|---|---|---|
| 1 | 1,472 | the start of the frame of silence mediabunny gives WebKit first |
| 234 | 2,496 | the start of the song's first 240,000-sample block |
| 132 | 242,496 | the start of its second |

Read in order, ignoring those times, the packets held the song intact: FFmpeg's decoding put the song's sample i at
sample i + 2,624 (the frame of silence, 1,024, and the encoder's own 1,600), correlation 0.99998 against the source.
So the samples were right and only the times were wrong. The app now places the packets by their order and measures
the 2,624 itself, and the smoke test checks the packets' spacing and the sound against its source. The runs after the
fix are recorded above.

### With the recording fixed (KD63 to KD66), CI, 18 December 2026

From each browser's file and notes in the report. The song is 8.5 s; the progressive video would be 44 s.

| Browser | Way | What happened | File | Length |
|---|---|---|---|---|
| Firefox | frame by frame | made | WebM: VP9 video, Opus sound; 472,079 bytes | 8.500 s |
| Firefox | recorded as it plays (pinned) | the sound would not start (its AudioContext stayed suspended), so it was made frame by frame | the same as above | 8.500 s |
| Firefox | progressive video | not made: "The sound would not start, so the video could not be recorded as it plays." The screen closed | none | |
| WebKit (Playwright's, on Linux) | frame by frame | made | WebM: VP9 video, Opus sound; 572,280 bytes | 8.500 s |
| WebKit | recorded as it plays (pinned) | this browser has no MediaRecorder, so it was made frame by frame | the same as above | 8.500 s |
| WebKit | progressive video | not made: "Recording not supported or codec missing." The screen closed | none | |

Every file had a sound track, and pictures at both ends that differ (judged by Chromium).

**What CI cannot show.** No video was recorded as it plays in either browser on CI:
- Firefox's sound never starts there. CI does not say whether that is the machine's lack of a sound device or Firefox's
  autoplay rule.
- Playwright's Linux WebKit has no recorder at all.

So Firefox's recorded video is **unverified**. Before the sound check existed, CI did show that Firefox accepts the
format the app now asks for: its recorder started under "video/webm;codecs=vp8,opus", with sound, where it had refused
"video/webm;codecs=vp8".

**Why the browsers failed before the fix.** On the same day, CI's runners became too slow for frame-by-frame encoding,
so both browsers took the recording way, and it failed:
- Firefox refused the format asked for (KD63). Then, with that fixed, it waited for good on a sound clock that never
  started (KD65).
- WebKit, with no recorder, ended with an alert and no video (KD66).

The smoke test now takes each way on purpose.

### The first run, CI, 18 December 2026

From each browser's file in the report; both took the frame-by-frame way:

| Browser | Encoded | File | Length, for the 8.5 s song | Sound | Pictures, as Chromium decodes them |
|---|---|---|---|---|---|
| Firefox | frame by frame | WebM: VP9 video, Opus sound; 472,079 bytes | 8.500 s | yes | at both ends; first and last differ by 13.4 (mean brightness difference) |
| WebKit (Playwright's, on Linux) | frame by frame | WebM: VP9 video, Opus sound; 572,280 bytes | 8.500 s | yes | at both ends; first and last differ by 12.6. WebKit itself drew a flat picture from this file |

## Not verified

- **Safari on macOS, Safari on iPhone or iPad: unverified, no device.** Playwright's WebKit is the engine Safari is
  built on, but not Safari: its media encoders, its recorder and its downloads are its own. The owner decided on
  18 December that there is no device to test on, so this stays unverified.
- Chrome on Android and Chrome or Edge on Windows: not run on a real device either; Chromium covers their engine.
- **Firefox recording as it plays: unverified.** This is the way a Firefox user takes when their machine is too slow
  to encode frame by frame (a 1080p export, or a slow laptop), and always for the progressive video. CI cannot run it
  (above). The format is known to be accepted; the file is not known to be right.
- Playing an exported file in other players (QuickTime, VLC, a classroom's media system) is not checked.
- **MP4 with sound from a real AAC encoder: unverified.** Chrome and Edge on Windows and macOS should make one: Chromium
  encodes AAC with the system's encoder there. No such machine has run it. The MP4 checked here had its sound encoded by
  FFmpeg standing in for that encoder. That proves how the app puts the sound in the file and times it, not how Windows'
  or macOS's encoder behaves.
- **Apple devices: unverified.** Apple's own players have not traditionally opened WebM. A video saved as MP4 avoids
  that, but whether Safari makes an MP4 or a WebM is not known without a device. Its recorder records MP4, and its
  frame-by-frame encoders have not been checked. The classroom check below settles what matters: whether the files
  play where they will be used.
- **Safari's encoder faults, as others report them, and what the app does about each** (untested in Safari):
  - Its H.264 encoder stops making frames in the High and Main profiles once a few wait for it: Safari 27.0 on macOS
    and Safari 26.2 on the iOS simulator (mediabunny issues 541 and 587). Constrained Baseline worked in both. A WebKit
    change of September 2026 (pull request 74602) fixed one cause on macOS 27; which Safari carries it is not said.
    The app asks WebKit for Constrained Baseline alone.
  - Its AAC encoder turns the first 1024 samples it is given into silence (WebKit bug 328491, Safari 27 on macOS). The
    app gives it a frame of silence first.
  - Its AAC encoder describes its packets with the contents of an esds box rather than an AudioSpecificConfig (WebKit
    bug 302253, Safari 26 and 27 on macOS; fixed in WebKit in October 2026). The app reads through it and writes the
    AudioSpecificConfig itself.
  - Whether Safari's AAC encoder stamps its packets as WebKit's did on CI (above) is not known. The app does not read
    the stamps.
  - An encoder that stops making frames left the export waiting without end, and Cancel did not end the wait (KD95).
    Now Cancel ends it at once, and an encoder that makes nothing for ten seconds of a wait is taken to have failed,
    so the video is recorded as it plays instead. Tested with a stand-in for such an encoder in Chromium, not in
    Safari.

## The classroom playback gate: outstanding

The owner, 22 December 2026: "Preserve Windows/iPad classroom playback as an outstanding verification gate for actual
exported Full and Backing files." **Nothing in this section is recorded as done.** This file holds no record of an
exported file played on a Windows computer or on an iPad, and a run on any other machine does not count for either.

**What is played.** The Full and Backing videos of the evaluation song (`examples/evaluation-song/`), at 720p. Each is
30 s long: under the Quality buttons the page says "Video: 30 s" before either is made. Two sets:

- **Set A: made where a teacher will make them.** On the Windows computer, in Chrome or Edge, open the example as its
  README says and make both videos. These are the files the gate is about. Write down what the note says once each is
  saved; "Saved as an MP4 video" is expected there.
- **Set B: made on 23 December 2026 on the machine the tests run on** (Chromium 153.0.8010.12 on Linux), and sent to
  the owner with this sheet, so that the players can be tried before a video is made on Windows. Four files, described
  under "Results":
  - `Evaluation_song_full.webm` and `Evaluation_song_backing.webm`: as that browser exports them. It has no AAC
    encoder, so they are WebM files (VP9 pictures, Opus sound). A teacher gets a WebM wherever the browser cannot
    encode both H.264 and AAC, Firefox among them.
  - `Evaluation_song_full.mp4` and `Evaluation_song_backing.mp4`: the same videos as MP4 files (H.264 pictures, AAC
    sound), with FFmpeg's AAC encoder standing in for the one Windows provides, as the tests do. The pictures, the
    file's layout and the sound's timing are the app's own; the sound's encoder is not the one a Windows computer will
    use. They show whether a player opens the app's MP4, and not whether Windows' own encoder makes a good one. That
    is what set A is for.

**The players.** On the classroom Windows computer: the player that opens when the file is double-clicked (write its
name down), and the browser if a teacher would play it there. On the iPad: Files (tap the file), Photos (after "Save
Video"), and Safari if the file would be opened from a link.

**The sheet.** For each file, in each player:

| | Look for | Yes, no, or what happened |
|---|---|---|
| 1 | It opens in the player, with nothing else installed | |
| 2 | It plays from start to end and stops at 30 s | |
| 3 | The sound is there from the start: a click on every beat | |
| 4 | Full video: the song's name is shown until the first note; then each picture comes to the middle as its note sounds, one a second, sixteen in all. Watch the first ("sun", 2 s), one in the middle ("rain", 9 s) and the last ("duck", 17 s) | |
| 5 | Backing video: the same pictures come to the middle at the same times, over the clicks and chords, with no notes | |
| 6 | The slider can be moved, and the sound follows it | |
| 7 | Through the classroom's own screen and speakers: the sound is neither early nor late against the pictures. If it is, see part 5 of `checks-by-hand.md` | |

**The record.** One row for each set in each player, in the table at the end of this file: the device, its system,
the player and its version, the date, and what was seen for each video. A row is filled in from the device itself.
Until then the gate is outstanding, and it stays outstanding for a player nobody has tried.

## If a device becomes available

**The classroom pair (the owner's check, first)** is the gate above: the evaluation song's Full and Backing videos,
made on the Windows computer and played there and on an iPad, with its sheet and its rows in the table at the end.

**Firefox, on a computer with sound:** make the four-note warm-up's progressive video (as below, steps 1 and 3, with
the progressive video in place of the Full video). It is recorded as it plays, so this checks the way CI cannot.


The check by hand, the same for each device:
1. Open See Song, add the four-note warm-up's recording and load its project file (`examples/four-note-warmup/`).
2. Export the 720p Full video, then the Backing video.
3. Pass if each export finishes, downloads with the song's name, plays in another player from start to end, lasts 10.5 s
   (within 0.2 s: the last cue ends at 9 s, and a video runs 1.5 s past it, beyond the 10 s recording), and each cue
   picture changes with its note (within a frame).
4. Add a row:

| Device | OS | Browser and version | Date | Full video | Backing video | Notes |
|---|---|---|---|---|---|---|
| Classroom Windows computer: set A, made there | | | | outstanding | outstanding | the playback gate |
| iPad: set A, made on the Windows computer | | | | outstanding | outstanding | the playback gate |
| Classroom Windows computer: set B, the WebM files | | | | outstanding | outstanding | |
| Classroom Windows computer: set B, the MP4 files (stand-in sound encoder) | | | | outstanding | outstanding | |
| iPad: set B, the WebM files | | | | outstanding | outstanding | |
| iPad: set B, the MP4 files (stand-in sound encoder) | | | | outstanding | outstanding | |

No row has been filled in from a device. For the gate's rows, "Browser and version" is the player and its version.
