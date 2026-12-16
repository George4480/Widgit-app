// Phrase line shows the first tile of the NEXT row, small and dim, above the LAST tile of the row being sung, and
// nothing on the last row (CHANGELOG, "Phrase line shows where the next row starts"). Checked on a Rhythm board of
// five cards: four in row one, one in row two. The look-ahead is the only thing in the frame above the row, so the
// band of the frame above the row's tiles is empty when no look-ahead is drawn and not empty when it is.

import type { Page } from '@playwright/test';
import { hook } from './support/app';
import { revealSettings } from './support/settings';
import { setMode } from './characterisation/c10-11-helpers';
import { expect, test } from './support/test';

const MAKE = '/seesong/?make=rhythm';
const HEIGHT = 360;

async function makeBoard(page: Page, cards: string[]): Promise<void> {
    await page.goto(MAKE);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    const tray = page.locator('#resource-tray');
    await expect(tray).toBeVisible();
    for (const name of cards) await tray.getByRole('button', { name: new RegExp(`^Place ${name}\\b`) }).click();
    await page.locator('#btn-make-video').click();
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
    await revealSettings(page);
    await setMode(page, 'phraseLine');
}

/** How many pixels in the top band of a frame (above the row's tiles) differ from the frame's own corner colour. */
async function inkAbove(page: Page, t: number): Promise<number> {
    const png: string = await hook(page, 'frameAtSize', t, HEIGHT);
    return page.evaluate(async (src) => {
        const im = new Image(); im.src = src; await im.decode();
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const g = c.getContext('2d')!; g.drawImage(im, 0, 0);
        const bandH = Math.floor(c.height * 0.2), d = g.getImageData(0, 0, c.width, bandH).data;
        const [r0, g0, b0] = [d[0], d[1], d[2]];
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) > 30) n++;
        return n;
    }, png);
}

test.describe('Phrase line look-ahead @phrase-next', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('a row with another row after it shows that row\'s first tile above its last tile; the last row shows nothing', async ({ page }) => {
        await makeBoard(page, ['Beet', 'Cherry', 'Pineapple', 'Avocado', 'Shh']);
        const steps: { start: number; end: number }[] = await hook(page, 'getTimings');
        expect(steps).toHaveLength(5);
        const mid = (k: number) => (steps[k].start + steps[k].end) / 2;
        // After the row has slid in (0.4 s), well inside row one, and inside the last row.
        const first = await inkAbove(page, mid(2));
        const last = await inkAbove(page, mid(4));
        expect(first, 'row one: the next row\'s first tile is drawn above the row').toBeGreaterThan(200);
        expect(last, 'the last row: nothing follows, so nothing is drawn above it').toBe(0);
    });

    test('a board of one row shows no look-ahead', async ({ page }) => {
        await makeBoard(page, ['Beet', 'Cherry']);
        const steps: { start: number; end: number }[] = await hook(page, 'getTimings');
        expect(await inkAbove(page, (steps[1].start + steps[1].end) / 2)).toBe(0);
    });
});
