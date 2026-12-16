// Make your own Pitch board: the Pitch tile on the menu opens the board maker with the eight bell cards in the tray, and each
// card placed is a note held for the number of beats chosen when it was placed (written on the tile). A tempo times them;
// Make my video opens the ordinary result, and Back returns to the board of cards. The timing and the pitch of the sounds
// are tested without a browser in test/unit/compile-pitch-board.test.ts.

import type { Page } from '@playwright/test';
import { hook, undoInfo } from './support/app';
import { HAND_RESOURCES, PITCH_RESOURCES } from '../../src/teach/resource-sets';
import { expect, test } from './support/test';

const PITCH = '/resource-creator-pitch/';
const tray = (page: Page) => page.locator('#resource-tray');
const card = (page: Page, name: string) => tray(page).getByRole('button', { name: new RegExp(`^Place ${name}\\b`) });

async function startMaking(page: Page): Promise<void> {
    await page.goto(PITCH);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(tray(page)).toBeVisible();
}

test.describe('make your own Pitch board @pitch-make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('an old link to the Pitch page goes to the board maker', async ({ page }) => {
        await page.goto('/#pitch');
        await page.waitForURL('**/resource-creator-pitch/');
        await expect(page.locator('#define-symbols-view')).toBeVisible();
    });

    test('opens on Define with the eight bell cards from do to the high do, and asks how long a card is held instead of which instrument', async ({ page }) => {
        await startMaking(page);
        const names = await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')));
        expect(names).toEqual(PITCH_RESOURCES.cards.map((c) => c.id));
        expect(names).toHaveLength(8);
        await expect(page.locator('#make-beats-field')).toBeVisible();
        await expect(page.locator('#make-instrument-field')).toBeHidden();
        await expect(page.locator('#progress-stepper')).toBeHidden();
    });

    test('the hand signs are a screen of their own, reached by a link; a board never has bells and hand signs together; same notes, held for the length chosen', async ({ page }) => {
        await startMaking(page);
        await expect(tray(page).locator('[data-card="hand-do"]')).toHaveCount(0);
        await page.locator('#make-other').click();
        await page.waitForURL('**/resource-creator-handsigns/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(tray(page)).toBeVisible();
        expect(await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')))).toEqual(HAND_RESOURCES.cards.map((c) => c.id));
        await expect(tray(page).locator('[data-card="do"]')).toHaveCount(0);
        await expect(page.locator('#make-beats-field')).toBeVisible();
        await page.locator('#make-tempo').fill('60');
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="hand-do"]').click();
        await page.locator('#make-beats').selectOption('3');
        await tray(page).locator('[data-card="hand-mi"]').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 6], [6, 9]]);
    });

    test('Show the word: the hands with or without their words, one kind on the board at a time, one undo step', async ({ page }) => {
        await page.goto('/resource-creator-handsigns/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(tray(page)).toBeVisible();
        await expect(page.locator('#make-word')).toBeChecked();
        await page.locator('#make-tempo').fill('60');
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="hand-do"]').click();
        await tray(page).locator('[data-card="hand-mi"]').click();
        const src = (id: string) => tray(page).locator(`[data-card="${id}"] img`).getAttribute('src');
        const withWord = await src('hand-do');
        const depth0 = (await undoInfo(page)).depth;
        await page.locator('#make-word').uncheck();
        await expect.poll(() => src('hand-do')).not.toBe(withWord);
        expect(await src('hand-do')).toContain('hand-do-bare');
        await expect(page.locator('#resource-live')).toContainText('without their words');
        expect((await undoInfo(page)).depth, 'swapping the pictures on the board is one undo step').toBe(depth0 + 1);
        // the video from a wordless board times the same: the word is only the picture
        await tray(page).locator('[data-card="hand-re"]').click();
        await page.locator('#make-beats').selectOption('1');
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 6], [6, 8], [8, 10]]);
    });

    test('each card placed is held for the length chosen, which shows on the tile; the video times them from the tempo', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-tempo').fill('60');
        await card(page, 'Do').click();                                   // 1 beat (the default)
        await page.locator('#make-beats').selectOption('3');
        await card(page, 'Re').click();
        await page.locator('#make-beats').selectOption('2');
        await card(page, 'Mi').click();
        await expect(page.locator('#resource-live')).toContainText('held for 2 beats');
        // three different pictures on the page, and each tile's own length is in its picture
        const pics = (await hook(page, 'getPages'))[0].tiles.length;
        expect(pics).toBe(3);

        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const timings = await hook(page, 'getTimings');
        // 60 beats a minute, four-beat count-in: do 4 to 5, re 5 to 8, mi 8 to 10
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 5], [5, 8], [8, 10]]);
        const files = await hook(page, 'getFiles');
        expect(files.vocal).toBe('my-board-full.wav');
        expect(files.backing).toBe('my-board-backing.wav');
        expect(page.url()).toMatch(/\/resource-creator-pitch\/$/);
    });

    test('Back from the video returns to the board of cards, with the lengths kept, and the video can be made again', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('4');
        await card(page, 'Sol').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await expect(page.locator('#sync-view')).toBeHidden();
        await expect(tray(page)).toBeVisible();
        await page.locator('#make-tempo').fill('60');
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 8]]);
    });
});
