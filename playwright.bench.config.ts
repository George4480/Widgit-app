import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import base, { BASE_URL } from './playwright.config';

/**
 * Benchmarks, frame comparisons and the compatibility check (npm run bench,
 * npm run compare-frames, npm run compat-check). These are not tests of behaviour
 * and are not part of npm test: they reuse the test suite's project builder,
 * browser build and fonts, and write measurements.
 *
 *   SEESONG_BENCH_URL    the build to measure, already served (scripts/bench.mjs
 *                        serves one build per port). Without it, the test-mode
 *                        build of this tree is built and served, as for npm test.
 *   SEESONG_BENCH_OUT    the JSON file the results go to.
 *   SEESONG_BENCH_LABEL  a label for the build, written into the results.
 *   SEESONG_COMPAT_REF   (compat-check only) the build's name in test/compat-refs.json.
 *
 * Private runs (SEESONG_PRIVATE=1) write only under test/private/bench/.
 */
const root = path.dirname(fileURLToPath(import.meta.url));
const PRIVATE = process.env.SEESONG_PRIVATE === '1';
const resultsDir = PRIVATE ? path.join(root, 'test/private/bench') : path.join(root, 'bench/results');

// Set once, here in the main process, so every worker (including one started
// again after a failure) writes to the same file.
process.env.SEESONG_BENCH_OUT ??= path.join(
    resultsDir, `bench-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
);
if (PRIVATE && !path.resolve(process.env.SEESONG_BENCH_OUT).startsWith(path.join(root, 'test/private') + path.sep)) {
    throw new Error('A private benchmark run writes only under test/private/.');
}
const url = process.env.SEESONG_BENCH_URL;

export default defineConfig({
    ...base,
    testDir: 'bench',
    testMatch: '**/*.spec.ts',
    outputDir: path.join(resultsDir, 'test-output'),
    // These specs take no snapshots; the template still points inside the
    // results folder, so a private run has no path outside test/private/.
    snapshotPathTemplate: path.join(resultsDir, 'snapshots/{testFileName}/{arg}{ext}'),
    fullyParallel: false,
    // One browser at a time: the measurements are CPU-bound.
    workers: 1,
    retries: 0,
    timeout: 1_800_000,
    expect: { timeout: 30_000 },
    reporter: [['list']],
    use: { ...base.use, baseURL: url || BASE_URL },
    projects: [{ name: 'bench' }],
    webServer: url ? undefined : base.webServer,
});
