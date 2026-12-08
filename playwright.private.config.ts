import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import base from './playwright.config';

/**
 * Private runs: the same browser tests, run locally on real boards and songs kept
 * in test/private/ (git-ignored; `npm run lint` fails if anything in it is
 * tracked). Every file this run writes stays inside that folder: results,
 * golden frames and the report. Nothing from a private run belongs in a commit
 * or a pull request.
 */
const root = path.dirname(fileURLToPath(import.meta.url));
const privateDir = path.join(root, 'test/private');
if (!fs.existsSync(privateDir)) {
    throw new Error('test/private/ does not exist. See test/README.md, "Private runs".');
}
process.env.SEESONG_PRIVATE = '1';

export default defineConfig({
    ...base,
    outputDir: path.join(privateDir, 'results'),
    snapshotPathTemplate: path.join(privateDir, 'goldens/{testFileName}/{arg}{ext}'),
    reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(privateDir, 'report') }]],
    projects: [{ name: 'private' }],
});
