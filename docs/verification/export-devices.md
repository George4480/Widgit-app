# Export: which browsers and devices are verified

What is known about exporting a video (Full video and Backing video) in each browser. It is updated as checks are run.

## Checked automatically, on every pull request

| Browser | How | What is checked | Blocks a merge |
|---|---|---|---|
| Chromium | the whole browser suite (`test/e2e/export.spec.ts`, the characterisation suites) | frame-by-frame and real-time exports: frame count or length, size, codec, sound, pictures against the golden frames | yes |
| Firefox | `test/e2e/export-smoke.spec.ts`, in the "Firefox and WebKit smoke tests" job | the `micro` project exports: a WebM or MP4 file, the song's length (within a frame when encoded frame by frame, within 0.2 s when recorded as it plays), a sound track, and first and last pictures that are neither blank nor the same picture, as Chromium decodes the file | no: it reports |
| WebKit (Playwright's, on Linux) | the same | the same | no: it reports |

The job uploads its report, with each browser's exported file attached, as the artifact `playwright-report-firefox-webkit`.

Chromium judges every browser's pictures, not the browser that made the file. In the first run, Playwright's WebKit drew a
flat picture when it played its own file in a `<video>` element, while Chromium found pictures at both ends of the same
file: a browser that cannot play its own file back is not an export that failed.

## Results

The first run, in CI on 18 December 2026, from each browser's file in the report:

| Browser | Encoded | File | Length, for the 8.5 s song | Sound | Pictures, as Chromium decodes them |
|---|---|---|---|---|---|
| Firefox | frame by frame | WebM: VP9 video, Opus sound; 472,079 bytes | 8.500 s | yes | at both ends; first and last differ by 13.4 (mean brightness difference) |
| WebKit (Playwright's, on Linux) | frame by frame | WebM: VP9 video, Opus sound; 572,280 bytes | 8.500 s | yes | at both ends; first and last differ by 12.6. WebKit itself drew a flat picture from this file |

## Not verified

- **Safari on macOS, Safari on iPhone or iPad: unverified, no device.** Playwright's WebKit is the engine Safari is
  built on, but not Safari: its media encoders, its recorder and its downloads are its own. The owner decided on
  18 December that there is no device to test on, so this stays unverified.
- Chrome on Android and Chrome or Edge on Windows: not run on a real device either; Chromium covers their engine.
- Playing an exported file in other players (QuickTime, VLC, a classroom's media system) is not checked.
- **A risk for Apple devices, unverified.** The app saves WebM (VP9, or VP8) whenever the browser can encode it, and MP4
  only where a browser can neither encode nor record WebM; Firefox and WebKit both saved WebM. Apple's own players have not
  traditionally opened WebM, so if Safari saves WebM too, a video made on a Mac or an iPad may need another player
  there. Only a device can settle this (the check below, step 3).

## If a device becomes available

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
