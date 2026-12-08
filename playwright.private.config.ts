import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import base from './playwright.config';

/**
 * Private runs: real boards and songs kept in test/private/ (git-ignored; `npm run
 * lint` fails if anything in it is tracked). A private run builds every spec in
 * test/private/projects/ through the UI (projects.spec.ts) and round-trips it
 * through save and load (migration.spec.ts). The other suites use the fixed
 * synthetic projects, so they aren't run. Every path this run can write to is
 * inside test/private/: results, snapshots and the report. Run it without
 * --output; test/e2e/support/test.ts stops any test that would write elsewhere.
 * Nothing from a private run belongs in a commit or a pull request.
 */
const root = path.dirname(fileURLToPath(import.meta.url));
const privateDir = path.join(root, 'test/private');
if (!fs.existsSync(privateDir)) {
    throw new Error('test/private/ does not exist. See test/README.md, "Private runs".');
}
process.env.SEESONG_PRIVATE = '1';

export default defineConfig({
    ...base,
    testMatch: ['**/projects.spec.ts', '**/migration.spec.ts'],
    outputDir: path.join(privateDir, 'results'),
    snapshotPathTemplate: path.join(privateDir, 'goldens/{testFileName}/{arg}{ext}'),
    reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(privateDir, 'report') }]],
    projects: [{ name: 'private' }],
});
