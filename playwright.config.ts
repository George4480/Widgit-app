import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureFixtures } from './test/fixtures/generate.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));

// The synthetic boards and songs (test/fixtures/out). Test files read the
// generator's manifest while Playwright lists the tests, which happens before any
// global setup, so they are made here, once, in the main process. It is a no-op
// when they are already current; worker processes (which also load this file)
// only use them.
if (!process.env.TEST_WORKER_INDEX) ensureFixtures();

// One browser build everywhere. In the Claude Code container, this variable makes
// the Chromium wrapper start the headless shell that Playwright itself downloads,
// the same build CI installs. Elsewhere it is ignored.
process.env.CHROMIUM_HEADLESS_SHELL ??= 'playwright';

// Canvas text may only be drawn with the fonts committed under test/fonts, so
// golden frames don't depend on what a machine has installed.
process.env.FONTCONFIG_FILE = path.join(root, 'test/fonts/fonts.conf');

/**
 * Chromium switches for reproducible pixels. The first three are the ones the
 * container's wrapper adds; passing them here gives CI the same. --disable-gpu
 * keeps canvas drawing on the software rasteriser, which is the same code on
 * every machine.
 */
export const CHROMIUM_ARGS = [
    '--font-render-hinting=none',
    '--disable-lcd-text',
    '--force-color-profile=srgb',
    '--disable-gpu',
];

/** SEESONG_E2E_PORT runs a second suite beside the first on another port. */
export const PORT = Number(process.env.SEESONG_E2E_PORT || 4173);
export const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
    testDir: 'test/e2e',
    testMatch: '**/*.spec.ts',
    outputDir: 'test-results',
    snapshotPathTemplate: '{testDir}/__goldens__/{testFileName}/{arg}{ext}',
    timeout: 120_000,
    expect: { timeout: 15_000 },
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: 0,
    workers: process.env.CI ? 2 : 3,
    reporter: process.env.CI
        ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
        : [['list']],
    use: {
        baseURL: BASE_URL,
        browserName: 'chromium',
        trace: 'off',
        video: 'off',
        screenshot: 'off',
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 1,
        colorScheme: 'light',
        locale: 'en-GB',
        timezoneId: 'UTC',
        serviceWorkers: 'block',
        acceptDownloads: true,
        launchOptions: { args: CHROMIUM_ARGS },
    },
    projects: [
        { name: 'chromium' },
        // Firefox and WebKit run the @smoke tests only, never golden frames, in a
        // CI job that doesn't block: SEESONG_BROWSERS=firefox,webkit adds them.
        ...(process.env.SEESONG_BROWSERS || '').split(',').filter(Boolean).map((name) => ({
            name,
            grep: /@smoke/,
            use: { browserName: name as 'firefox' | 'webkit', launchOptions: {} },
        })),
    ],
    webServer: {
        // A test-mode build (it carries the test hook), served the way a static
        // host would serve it. Localhost is a secure context, which WebCodecs needs.
        command: `npm run build:test && npx vite preview --outDir dist-test --port ${PORT} --strictPort --host localhost`,
        url: `${BASE_URL}/resource-creator/`,
        // SEESONG_E2E_REUSE=1 uses a test-mode preview already serving PORT, so
        // several runs can share one build; otherwise each run builds its own.
        reuseExistingServer: process.env.SEESONG_E2E_REUSE === '1',
        timeout: 180_000,
        stdout: 'ignore',
        stderr: 'pipe',
    },
});
