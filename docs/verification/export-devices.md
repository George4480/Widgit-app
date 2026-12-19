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

## Checked automatically, on every pull request

| Browser | How | What is checked | Blocks a merge |
|---|---|---|---|
| Chromium | the whole browser suite (`test/e2e/export.spec.ts`, the characterisation suites) | frame-by-frame and real-time exports: frame count or length, size, codec, sound, pictures against the golden frames, and the note naming the format. MP4 too: a silent Backing video is an MP4 here, and one test makes an MP4 with AAC sound through a stand-in for the AAC encoder this Chromium lacks (FFmpeg's), checking the sound's timing against its source | yes |
| Firefox | `test/e2e/export-smoke.spec.ts`, in the "Firefox and WebKit smoke tests" job | the `micro` project's Full video made each way, each pinned, and its progressive video: a WebM or MP4 file, the right length (within a frame when encoded frame by frame, within 0.2 s when recorded as it plays), a sound track, and first and last pictures that are neither blank nor the same picture, as Chromium decodes the file. Where the browser cannot record, the progressive video must be refused with the app's message, its reason in the console, and the screen closed | no: it reports |
| WebKit (Playwright's, on Linux) | the same | the same | no: it reports |

The job uploads its report, with each browser's exported file attached, as the artifact `playwright-report-firefox-webkit`.

Chromium judges every browser's pictures, not the browser that made the file. In the first run, Playwright's WebKit drew a
flat picture when it played its own file in a `<video>` element, while Chromium found pictures at both ends of the same
file: a browser that cannot play its own file back is not an export that failed.

## Results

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

## If a device becomes available

**The classroom pair (the owner's check, first):** on the Windows computer a video will be made on, in Chrome or Edge:
1. Make the four-note warm-up's 720p Full and Backing videos (steps 1 and 2 below).
2. Pass if each note says "Saved as an MP4 video", or record what it says instead.
3. Play both in the player the teacher will use: on the classroom Windows computer, and on an iPad (copied to Files or
   Photos). Pass if each plays from start to end, the Full video's sound starts with its first picture and stays with
   the cue pictures, and the Backing video's pictures match the Full video's.
4. Add a row to the table at the end, one for each player.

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
| (none yet) | | | | | | |
