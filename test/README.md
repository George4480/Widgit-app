# Tests

```
npm ci
npm run lint        # type check, plus the repository checks in scripts/
npm run build
npm run test:unit   # Vitest: pure modules, in Node
npm run test:e2e    # Playwright: the app in Chromium
```

## The test environment

Golden frames and recorded audio hashes are only comparable when every machine
runs the same browser, draws canvas text with the same fonts and decodes audio at
the same rate. `test/e2e/environment.spec.ts` checks all of this, locally and in CI.

- **Browser.** `@playwright/test` is pinned to exactly `1.63.0`, and the tests run
  its headless Chromium shell, 153.0.8010.12. In CI,
  `npx playwright install --with-deps --only-shell chromium` installs it. In the
  Claude Code container, `playwright.config.ts` sets `CHROMIUM_HEADLESS_SHELL=playwright`,
  which makes the preinstalled wrapper start the same build.
- **Chromium switches.** The config passes `--font-render-hinting=none`,
  `--disable-lcd-text`, `--force-color-profile=srgb` and `--disable-gpu`.
- **Fonts.** `FONTCONFIG_FILE` points at `test/fonts/fonts.conf`, which offers only
  the fonts in `test/fonts/`: Liberation Sans and Liberation Serif (SIL Open Font
  License 1.1), and DejaVu Sans (Bitstream Vera licence) for the symbols Liberation
  lacks. The canvas asks for `sans-serif` and `Georgia, serif`; they resolve to
  Liberation Sans and Liberation Serif. Licences are beside the fonts.
- **Audio.** An init script makes the app's default `AudioContext` run at 44.1 kHz.
  Timing tests render through an `OfflineAudioContext` at an explicit rate.
- **Network.** Every browser test fails if the page requests another origin. The
  analytics script, which the app requests from its own origin, gets an empty
  response.
- **Build.** The browser tests run against a test-mode build (`npm run build:test`,
  written to `dist-test/`) served by `vite preview` at `http://localhost:4173`.
  Localhost is a secure context, which WebCodecs needs.
- **Traces** are off. To debug a failure, run that test again with `--trace on`.

## Private runs

`test/private/` is for running the same tests locally on real boards and songs.
It is git-ignored, and `npm run lint` fails if any file in it is tracked.
`npm run test:private` uses `playwright.private.config.ts`, which writes its
results, golden frames and report only inside `test/private/`. Nothing from a
private run goes into a commit, a pull request or a PR description.
