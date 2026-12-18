// Make your own Notation board: /resource-creator-notation/ is the board maker with the stave cards (src/notation/stave.ts,
// drawn by the app), from middle C to the C above, each named by its pitch and black (a note on the stave is a fixed
// pitch; a bell's colour is a scale point, and do is scale point 1 wherever the key puts it). Each card is a note held for the
// length chosen, as a bell is; the length is drawn in the card's top-right corner, above the stave (its clef is on the
// left, its pitch at the bottom); "Show the pitch" swaps to the notes alone. The cards' drawing and its files are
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

/**
 * The note badge of a held card in the video, read from the tile's picture: the share of white and of dark pixels in the
 * badge's square (0.2 of the side, 0.115 of the side in from the top and from the left or the right corner).
 */
async function noteBadge(page: Page, picture: string, corner: 'left' | 'right'): Promise<{ white: number; dark: number }> {
    return page.evaluate(async ([src, side]) => {
        const im = new Image(); im.src = src; await im.decode();
        const n = 1024, c = document.createElement('canvas'); c.width = c.height = n;
        const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0, n, n);
        const w = Math.round(n * 0.2), y0 = Math.round(n * 0.115);
        const x0 = side === 'left' ? y0 : Math.round(n * (1 - 0.115)) - w;
        const d = ctx.getImageData(x0, y0, w, w).data;
        let white = 0, dark = 0;
        for (let i = 0; i < d.length; i += 4) {
            const l = (d[i] + d[i + 1] + d[i + 2]) / 3;
            if (l > 235) white++; else if (l < 80) dark++;
        }
        return { white: white / (d.length / 4), dark: dark / (d.length / 4) };
    }, [picture, corner] as const);
}

test.describe('make your own Notation board @notation-make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('opens on Define with the eight stave cards from C to high C, named by their pitches, a length for each, and a link to the pitch cards', async ({ page }) => {
        await startMaking(page);
        expect(await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')))).toEqual(NOTATION_RESOURCES.cards.map((c) => c.id));
        await expect(tray(page).getByRole('button', { name: /^Place C\b/ })).toBeVisible();
        await expect(tray(page).getByRole('button', { name: /^Place High C\b/ })).toBeVisible();
        await expect(tray(page).getByRole('button', { name: /\b(Do|Sol|do|sol)\b/ })).toHaveCount(0);
        await expect(page.locator('#make-beats-field')).toBeVisible();
        await expect(page.locator('#make-word-field')).toBeVisible();
        await expect(page.locator('#make-word-field')).toHaveText('Show the pitch');
        await expect(page.getByRole('checkbox', { name: /colou?r/i }), 'nothing colours the notes: do is not C').toHaveCount(0);
        const kinds = page.getByRole('navigation', { name: 'Cards' });
        await expect(kinds.locator('[aria-current="page"]')).toHaveText('Stave cards');
        await expect(kinds.getByRole('link', { name: 'Pitch cards' })).toHaveAttribute('href', '/resource-creator-pitches/');
    });

    test('quick changes of "Show the pitch" are made in turn: the board ends as the box is, one undo step each', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="staff-g4"]').click();
        const board = async () => (await hook(page, 'getTilePictures'))[0];
        await expect.poll(async () => (await board()).length).toBe(1);
        const [withPitch] = await board();
        const depth0 = (await undoInfo(page)).depth;
        // Off and on again in one go: the first change is still drawing when the second, with nothing to draw, is asked for.
        await page.evaluate(() => { const box = document.getElementById('make-word') as HTMLInputElement; box.click(); box.click(); });
        await expect.poll(async () => (await undoInfo(page)).depth).toBe(depth0 + 2);
        await expect(page.locator('#resource-live')).toContainText('Showing the notes with their pitches.');
        expect((await board())[0], 'the card shows its pitch again, as the box does').toBe(withPitch);
        // A card pressed just before the box changes, while its picture is still drawing, is placed first and then changed
        // with the others: every card ends without its pitch, the very pictures of cards placed now.
        await page.evaluate(() => { (document.querySelector('#resource-tray [data-card="staff-c4"]') as HTMLButtonElement).click(); (document.getElementById('make-word') as HTMLInputElement).click(); });
        // A card placed is one undo step and so is a swap.
        await expect.poll(async () => (await undoInfo(page)).depth).toBe(depth0 + 4);
        await expect(page.locator('#resource-live')).toContainText('Showing the notes without their pitches.');
        for (const id of ['staff-c4', 'staff-g4']) await tray(page).locator(`[data-card="${id}"]`).click();
        await expect.poll(async () => (await board()).length).toBe(4);
        const now = await board();
        expect(now[1], 'the card pressed first is changed too').toBe(now[2]);
        expect(now[0]).toBe(now[3]);
        expect(now[3]).not.toBe(withPitch);
    });

    test('each card is held for the length chosen; the video times them from the tempo', async ({ page }) => {
        await startMaking(page);
        await tray(page).locator('[data-card="staff-c4"]').click();
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="staff-g4"]').click();
        await page.locator('#make-beats').selectOption('4');
        await tray(page).locator('[data-card="staff-c5"]').click();
        await expect(page.locator('#resource-live')).toContainText('held for 4 beats');
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        const timings = await hook(page, 'getTimings');
        // 60 beats a minute, a four-beat count-in: C 4 to 5, G 5 to 7, high C 7 to 11
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 5], [5, 7], [7, 11]]);
        expect((await hook(page, 'getFiles')).vocal).toBe('my-board-full.wav');
    });

    test('in the video a held stave card shows its note large and dark in a white badge, top right, clear of the stave', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('3');
        await tray(page).locator('[data-card="staff-g4"]').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const badge = await noteBadge(page, (await hook(page, 'getTilePictures'))[0][0]!, 'right');
        expect(badge.white, 'a white badge').toBeGreaterThan(0.6);
        expect(badge.dark, 'a dark note and edge in it').toBeGreaterThan(0.05);
    });

    test('the length is drawn above the stave in the top-right corner; the clef, the stave, the note and the pitch are untouched', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('4');                                 // the widest label, "4 beats"
        await tray(page).locator('[data-card="staff-c4"]').click();                          // the lowest note, on its ledger line
        const picture = (await hook(page, 'getTilePictures'))[0][0]!;
        const file = `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, 'src/teach/cards/staff-c4.jpg')).toString('base64')}`;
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
                pitch: region(380, 780, 650, 910),
            };
        }, [picture, file]);
        expect(diff.badge, 'the length is drawn in the top-right corner').toBeGreaterThan(20);
        for (const part of ['clef', 'stave', 'pitch'] as const) expect(diff[part], `the ${part} is the card as drawn`).toBeLessThan(4);
    });

    test('Show the pitch: off shows the notes alone, on the tray and the board, in one undo step', async ({ page }) => {
        await startMaking(page);
        await expect(page.locator('#make-word')).toBeChecked();
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="staff-e4"]').click();
        await tray(page).locator('[data-card="staff-f4"]').click();
        const src = (id: string) => tray(page).locator(`[data-card="${id}"] img`).getAttribute('src');
        const withWord = await src('staff-e4');
        const board = async () => (await hook(page, 'getTilePictures'))[0];
        const before = await board();
        const depth0 = (await undoInfo(page)).depth;
        await page.locator('#make-word').uncheck();
        await expect.poll(() => src('staff-e4')).not.toBe(withWord);
        expect(await src('staff-e4')).toContain('staff-e4-bare');
        await expect(page.locator('#resource-live')).toContainText('Showing the notes without their pitches');
        const after = await board();
        expect(after).toHaveLength(2);
        expect(after.every((p, i) => p !== null && p !== before[i]), 'both pictures on the board changed').toBe(true);
        expect((await undoInfo(page)).depth, 'one undo step').toBe(depth0 + 1);
    });
});
