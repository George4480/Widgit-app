// Make your own pitch-card board: /resource-creator-pitches/ is the board maker with the pitch cards (src/notation/stave.ts,
// drawPitchCard, drawn by the app): C to high C, each the pitch alone. It is a board maker of its own: Notation's Create is
// the stave (notation-make.spec.ts), so no switch pairs these cards with the stave cards any more. Each card is a note held
// for the length chosen, as a bell is; the length is drawn in the card's top-left corner, in the band every pitch card
// keeps free above its pitch. The cards' files are compared with the drawing in test/e2e/resources.spec.ts.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { hook } from './support/app';
import { ROOT } from './support/fixtures';
import { setAudio } from './support/audio';
import { PITCH_CARD_RESOURCES } from '../../src/teach/resource-sets';
import { expect, test } from './support/test';

const PITCHES = '/resource-creator-pitches/';
const tray = (page: Page) => page.locator('#resource-tray');
const fileUrl = (name: string) => `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, 'src/teach/cards', name)).toString('base64')}`;

async function startMaking(page: Page): Promise<void> {
    await page.goto(PITCHES);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(tray(page)).toBeVisible();
}

/** Mean difference per colour channel between two pictures, in each named region of a 1024-unit card. */
async function regionDiffs(page: Page, a: string, b: string, regions: Record<string, [number, number, number, number]>) {
    return page.evaluate(async ([x, y, r]) => {
        const load = async (src: string) => {
            const im = new Image(); im.src = src; await im.decode();
            const c = document.createElement('canvas'); c.width = c.height = 1024;
            const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0, 1024, 1024);
            return ctx.getImageData(0, 0, 1024, 1024).data;
        };
        const [pa, pb] = await Promise.all([load(x), load(y)]);
        const out: Record<string, number> = {};
        for (const [name, [x0, y0, x1, y1]] of Object.entries(r)) {
            let sum = 0, n = 0;
            for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) for (let k = 0; k < 3; k++) { const i = (yy * 1024 + xx) * 4 + k; sum += Math.abs(pa[i] - pb[i]); n++; }
            out[name] = sum / n;
        }
        return out;
    }, [a, b, regions] as const);
}

test.describe('make your own pitch-card board @notation-make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('opens on Define with the eight pitch cards from C to high C and a length for each; the switch names Pitch\'s three kinds, and the stave cards are not one', async ({ page }) => {
        await startMaking(page);
        expect(await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')))).toEqual(PITCH_CARD_RESOURCES.cards.map((c) => c.id));
        await expect(tray(page).getByRole('button', { name: /^Place C\b/ })).toBeVisible();
        await expect(tray(page).getByRole('button', { name: /^Place High C\b/ })).toBeVisible();
        await expect(page.locator('#make-beats-field')).toBeVisible();
        await expect(page.locator('#make-word-field'), 'a pitch card is its pitch: nothing to hide').toBeHidden();
        // These cards are one of Pitch's kinds since the owner's answer of 22 December 2026: the switch names all three,
        // this one marked, the others links to their screens. The stave cards are not a board maker, so are not among them.
        const kinds = page.getByRole('navigation', { name: 'Cards' });
        await expect(kinds.locator('> *')).toHaveText(['Bells', 'Hand signs', 'Written note cards']);
        await expect(kinds.locator('[aria-current="page"]')).toHaveText('Written note cards');
        await expect(kinds.getByRole('link', { name: 'Bells', exact: true })).toHaveAttribute('href', '/resource-creator-pitch/');
        await expect(kinds.getByRole('link', { name: 'Hand signs', exact: true })).toHaveAttribute('href', '/resource-creator-handsigns/');
        await expect(page.getByRole('link', { name: 'Stave cards' })).toHaveCount(0);
    });

    test('each card is held for the length chosen; the video times them from the tempo', async ({ page }) => {
        await startMaking(page);
        await tray(page).locator('[data-card="pitch-c4"]').click();
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="pitch-g4"]').click();
        await page.locator('#make-beats').selectOption('4');
        await tray(page).locator('[data-card="pitch-c5"]').click();
        await expect(page.locator('#resource-live')).toContainText('held for 4 beats');
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        const timings = await hook(page, 'getTimings');
        // 60 beats a minute, a four-beat count-in: C 4 to 5, G 5 to 7, high C 7 to 11
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 5], [5, 7], [7, 11]]);
    });

    test('the length is drawn in the top-left corner, in the band above the pitch; "high" and the pitch are untouched', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('4');                                 // the widest label, "4 beats"
        await tray(page).locator('[data-card="pitch-c5"]').click();                     // the card with the most writing
        const picture = (await hook(page, 'getTilePictures'))[0][0]!;
        const diff = await regionDiffs(page, picture, fileUrl('pitch-c5.jpg'), {
            badge: [118, 118, 500, 266],
            high: [330, 360, 700, 520],
            pitch: [300, 520, 730, 880],
        });
        expect(diff.badge, 'the length is drawn in the top-left corner').toBeGreaterThan(20);
        expect(diff.high, '"high" is the card as drawn').toBeLessThan(4);
        expect(diff.pitch, 'the pitch is the card as drawn').toBeLessThan(4);
    });

    test('every pitch card keeps the band at its top free, where a held card says its length', async ({ page }) => {
        await page.goto(PITCHES);
        for (const { id } of PITCH_CARD_RESOURCES.cards) {
            const darkest = await page.evaluate(async (src) => {
                const im = new Image(); im.src = src; await im.decode();
                const c = document.createElement('canvas'); c.width = c.height = 1024;
                const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0, 1024, 1024);
                // Inside the panel, clear of its edge: the band the length label and the video's note badge use (to 0.315 of the side).
                const d = ctx.getImageData(130, 130, 764, 200).data;
                let min = 255;
                for (let i = 0; i < d.length; i += 4) min = Math.min(min, (d[i] + d[i + 1] + d[i + 2]) / 3);
                return min;
            }, fileUrl(`${id}.jpg`));
            expect(darkest, `${id}: nothing drawn in the band`).toBeGreaterThan(235);
        }
    });
});
