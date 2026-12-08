// Module checks on the harness page (test/harness): src/detect, src/scaffold and
// src/render, without the app. Results are compared with what today's code
// gives, recorded in test/expected/, and the mask sheet with a golden image.
// SEESONG_RECORD=1 records the results again and --update-snapshots=all the
// image; only a commit that intends to change them may do either.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { boardFiles, cellCounts, fixtureFile, manifest, ROOT } from './support/fixtures';
import { compareGolden } from './support/golden';
import { expect, test } from './support/test';

const RECORD = process.env.SEESONG_RECORD === '1';
const EXPECTED_DIR = path.join(ROOT, 'test/expected');

/** Compare with a recorded JSON file, or record it. */
function matchRecorded(file: string, actual: unknown): void {
    const p = path.join(EXPECTED_DIR, file);
    if (RECORD) {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, JSON.stringify(actual, null, 1) + '\n');
        return;
    }
    expect(fs.existsSync(p), `${file} is recorded (run with SEESONG_RECORD=1 once)`).toBe(true);
    expect(actual).toEqual(JSON.parse(fs.readFileSync(p, 'utf8')));
}

async function openHarness(page: Page): Promise<void> {
    await page.goto('/test/harness/index.html');
    await page.waitForFunction(() => document.body.dataset.ready === '1');
}

const b64 = (file: string) => fs.readFileSync(file).toString('base64');

/** The sensitivity slider's two ends (150, 254), the app's default (245), and 200. */
const THRESHOLDS = [150, 200, 245, 254];

test.describe('module harness @harness', () => {
    for (const board of Object.keys(manifest().boards)) {
        test(`detectTiles on ${board}`, async ({ page }) => {
            await openHarness(page);
            const files = boardFiles(board).map((f) => ({ name: path.basename(f), b64: b64(f) }));
            const pages = await page.evaluate(
                ({ files, thresholds }) => (window as any).__harness.detect(files, thresholds),
                { files, thresholds: THRESHOLDS },
            );
            // At the default sensitivity every drawn frame is found, empty ones included.
            expect(pages.map((p: any) => p.byThreshold[245].length)).toEqual(cellCounts(board));
            matchRecorded(`detect/${board}.json`, pages);
        });
    }

    test('mask drawing and mask colours', async ({ page }, testInfo) => {
        await openHarness(page);
        const result = await page.evaluate(
            ({ a, b }) => (window as any).__harness.masks(a, b),
            { a: b64(fixtureFile('pictures/custom-1.png')), b: b64(fixtureFile('pictures/custom-2.png')) },
        );
        // Recorded as it is: the colour cache is keyed by the caller's key, so a
        // different picture asked for under the same key gets the first colour.
        // This is the cause of KD14; the commit that fixes KD14 by keying the
        // cache by picture changes this line too.
        expect(result.otherUnderSameKey).toBe(result.color);
        expect(result.otherColor).not.toBe(result.color);
        matchRecorded('masks.json', { color: result.color, otherColor: result.otherColor });
        compareGolden(testInfo, result.png, ['masks', 'custom-1.png']);
    });

    test('codec choice for the fast export path', async ({ page }) => {
        await openHarness(page);
        const result = await page.evaluate(() => (window as any).__harness.codecs());
        expect(result.webCodecs).toBe(true);
        matchRecorded('codecs.json', result);
    });
});
