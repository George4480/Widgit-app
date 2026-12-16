// Make your own Notation board: /resource-creator-notation/ is the board maker with the stave cards (src/notation/stave.ts,
// drawn by the app), from middle C to the C above, each named by its letter (a note on the stave is a fixed pitch; in
// movable do it is do only in C, so the notes are black, never in a bell's colour). Each card is a note held for the
// length chosen, as a bell is; the length is drawn in the card's top-right corner, above the stave (its clef is on the
// left, its letter at the bottom); "Show the letter" swaps to the notes alone. The cards' drawing and its files are
// tested in test/unit/stave.test.ts and test/e2e/resources.spec.ts.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { hook, undoInfo } from './support/app';
import { ROOT } from './support/fixtures';
import { setAudio } from './support/audio';
import { NOTATION_RESOURCES } from '../../src/teach/resource-sets';
import { expect, test } from './support/test';

const NOTATION = '/resource-creator-notation/';
const tray = (page: Page) => page.locator('#resource-tray');

async function startMaking(page: Page): Promise<void> {
    await page.goto(NOTATION);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(tray(page)).toBeVisible();
}

test.describe('make your own Notation board @notation-make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('opens on Define with the eight stave cards from C to high C, named by their letters, a length for each, and no link to another screen', async ({ page }) => {
        await startMaking(page);
        expect(await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')))).toEqual(NOTATION_RESOURCES.cards.map((c) => c.id));
        await expect(tray(page).getByRole('button', { name: /^Place C\b/ })).toBeVisible();
        await expect(tray(page).getByRole('button', { name: /^Place High C\b/ })).toBeVisible();
        await expect(tray(page).getByRole('button', { name: /\b(Do|Sol|do|sol)\b/ })).toHaveCount(0);
        await expect(page.locator('#make-beats-field')).toBeVisible();
        await expect(page.locator('#make-word-field')).toBeVisible();
        await expect(page.locator('#make-word-field')).toHaveText('Show the letter');
        await expect(page.locator('#make-other')).toBeHidden();
    });

    test('each card is held for the length chosen; the video times them from the tempo', async ({ page }) => {
        await startMaking(page);
        await tray(page).locator('[data-card="staff-do"]').click();
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="staff-sol"]').click();
        await page.locator('#make-beats').selectOption('4');
        await tray(page).locator('[data-card="staff-do-high"]').click();
        await expect(page.locator('#resource-live')).toContainText('held for 4 beats');
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        const timings = await hook(page, 'getTimings');
        // 60 beats a minute, a four-beat count-in: C 4 to 5, G 5 to 7, high C 7 to 11
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 5], [5, 7], [7, 11]]);
        expect((await hook(page, 'getFiles')).vocal).toBe('my-board-full.wav');
    });

    test('the length is drawn above the stave in the top-right corner; the clef, the stave, the note and the letter are untouched', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('4');                                 // the widest label, "4 beats"
        await tray(page).locator('[data-card="staff-do"]').click();                          // the lowest note, on its ledger line
        const picture = (await hook(page, 'getTilePictures'))[0][0]!;
        const file = `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, 'src/teach/cards/staff-do.jpg')).toString('base64')}`;
        // Mean difference per colour channel between the placed picture and the card's file, region by region.
        const diff = await page.evaluate(async ([a, b]) => {
            const load = async (src: string) => {
                const im = new Image(); im.src = src; await im.decode();
                const c = document.createElement('canvas'); c.width = c.height = 1024;
                const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0, 1024, 1024);
                return ctx.getImageData(0, 0, 1024, 1024).data;
            };
            const [pa, pb] = await Promise.all([load(a), load(b)]);
            const region = (x0: number, y0: number, x1: number, y1: number) => {
                let sum = 0, n = 0;
                for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let k = 0; k < 3; k++) { const i = (y * 1024 + x) * 4 + k; sum += Math.abs(pa[i] - pb[i]); n++; }
                return sum / n;
            };
            return {
                badge: region(560, 118, 906, 300),
                clef: region(118, 240, 360, 800),
                stave: region(118, 350, 906, 780),
                letter: region(380, 780, 650, 910),
            };
        }, [picture, file]);
        expect(diff.badge, 'the length is drawn in the top-right corner').toBeGreaterThan(20);
        for (const part of ['clef', 'stave', 'letter'] as const) expect(diff[part], `the ${part} is the card as drawn`).toBeLessThan(4);
    });

    test('Show the letter: off shows the notes alone, on the tray and the board, in one undo step', async ({ page }) => {
        await startMaking(page);
        await expect(page.locator('#make-word')).toBeChecked();
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="staff-mi"]').click();
        await tray(page).locator('[data-card="staff-fa"]').click();
        const src = (id: string) => tray(page).locator(`[data-card="${id}"] img`).getAttribute('src');
        const withWord = await src('staff-mi');
        const board = async () => (await hook(page, 'getTilePictures'))[0];
        const before = await board();
        const depth0 = (await undoInfo(page)).depth;
        await page.locator('#make-word').uncheck();
        await expect.poll(() => src('staff-mi')).not.toBe(withWord);
        expect(await src('staff-mi')).toContain('staff-mi-bare');
        await expect(page.locator('#resource-live')).toContainText('Showing the notes without their letters');
        const after = await board();
        expect(after).toHaveLength(2);
        expect(after.every((p, i) => p !== null && p !== before[i]), 'both pictures on the board changed').toBe(true);
        expect((await undoInfo(page)).depth, 'one undo step').toBe(depth0 + 1);
    });
});
