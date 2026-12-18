# Export: which browsers and devices are verified

What is known about exporting a video (Full video and Backing video) in each browser. It is updated as checks are run.

## Checked automatically, on every pull request

| Browser | How | What is checked | Blocks a merge |
|---|---|---|---|
| Chromium | the whole browser suite (`test/e2e/export.spec.ts`, the characterisation suites) | frame-by-frame and real-time exports: frame count or length, size, codec, sound, pictures against the golden frames | yes |
| Firefox | `test/e2e/export-smoke.spec.ts`, in the "Firefox and WebKit smoke tests" job | the `micro` project exports: a WebM or MP4 file, the song's length (within a frame when encoded frame by frame, within 0.2 s when recorded as it plays), a sound track, first and last pictures not blank as the browser draws them | no: it reports |
| WebKit (Playwright's, on Linux) | the same | the same | no: it reports |

The job uploads its report, with each browser's exported file attached, as the artifact `playwright-report-firefox-webkit`.

## Not verified

- **Safari on macOS, Safari on iPhone or iPad: unverified, no device.** Playwright's WebKit is the engine Safari is
  built on, but not Safari: its media encoders, its recorder and its downloads are its own. The owner decided on
  18 December that there is no device to test on, so this stays unverified.
- Chrome on Android and Chrome or Edge on Windows: not run on a real device either; Chromium covers their engine.
- Playing an exported file in other players (QuickTime, VLC, a classroom's media system) is not checked.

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
