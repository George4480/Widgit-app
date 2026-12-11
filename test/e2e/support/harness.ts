// The module harness page (test/harness): open it, and hand it files.

import fs from 'node:fs';
import type { Page } from '@playwright/test';

/** Open the harness page and wait until it has set up window.__harness. */
export async function openHarness(page: Page): Promise<void> {
    await page.goto('/test/harness/index.html');
    await page.waitForFunction(() => document.body.dataset.ready === '1');
}

/** A file's bytes as base64, the form the harness takes them in. */
export const b64 = (file: string) => fs.readFileSync(file).toString('base64');
