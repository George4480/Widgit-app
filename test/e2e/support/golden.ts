// Golden image comparison, shared by the golden-frame and harness suites.
//
//   - By default, toMatchSnapshot with maxDiffPixelRatio 0.002: up to about 460
//     pixels may differ at 640×360. That tolerance can't show two images are the
//     same.
//   - GOLDEN_EXACT=1: each PNG must be byte for byte its golden file. Every
//     commit and criterion that claims identical output is checked this way.
//     toMatchSnapshot alone can't show identity: even at threshold 0 it skips
//     pixels it takes for anti-aliasing (Playwright leaves pixelmatch's
//     includeAA off). The canvas PNG encoder is deterministic within one browser
//     build, so equal bytes mean equal pixels, and the goldens belong to one
//     build (test/README.md, "Golden frames").
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { TestInfo } from '@playwright/test';
import { dataUrlBytes } from './app';
import { expect } from './test';

export const GOLDEN_EXACT = process.env.GOLDEN_EXACT === '1';
const TOLERANCE = { maxDiffPixelRatio: 0.002 };

export const sha256 = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

/** Compare a PNG data URL with its golden file (a soft assertion); returns its hash. */
export function compareGolden(testInfo: TestInfo, dataUrl: string, name: string[]): string {
    const actual = dataUrlBytes(dataUrl);
    if (!GOLDEN_EXACT) {
        expect.soft(actual).toMatchSnapshot(name, TOLERANCE);
        return sha256(actual);
    }
    const golden = testInfo.snapshotPath(...name);
    const updating = testInfo.config.updateSnapshots === 'all' || testInfo.config.updateSnapshots === 'changed';
    if (!updating && fs.existsSync(golden)) {
        expect.soft(sha256(actual), `${name.join('/')} is not byte for byte its golden file`)
            .toBe(sha256(fs.readFileSync(golden)));
    }
    // Writes a missing golden, and a diff image when pixels differ.
    expect.soft(actual).toMatchSnapshot(name, { threshold: 0, maxDiffPixels: 0 });
    return sha256(actual);
}
