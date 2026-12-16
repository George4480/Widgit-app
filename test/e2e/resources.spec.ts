// The ready-made activities (/resources/, an area's Resources card): listening exercises in levels. Aural perception
// shows and plays the first card, plays the second with no card, and the pupil picks it; dictation plays a pattern, shows
// its first card, and the pupil builds the rest. A quicker right answer scores more. The rules and the sounds are
// tested without a browser in test/unit/exercises.test.ts; this tests the page.

import type { Page } from '@playwright/test';
import { LEVELS } from '../../src/exercises/model';
import { expect, test } from './support/test';

type Round = { sequence: string[]; choices: string[]; index: number; score: number; right: number; clock: boolean };
const round = (page: Page) => page.evaluate(() => (window as any).__seesongTest.exercises.round() as Round | null);
/** Play the round's sound and wait until its last card has sounded (the clock starts then). */
async function listen(page: Page): Promise<Round> {
    await page.locator('button.play').click();
    await expect.poll(async () => (await round(page))?.clock, { timeout: 15_000 }).toBe(true);
    return (await round(page))!;
}
async function open(page: Page, area: 'rhythm' | 'pitch'): Promise<void> {
    await page.goto('about:blank');           // a fresh load, not a change of hash inside the page
    await page.goto(`/resources/#${area}`);
    await page.waitForFunction(() => !!(window as any).__seesongTest?.exercises);
    await page.evaluate(() => (window as any).__seesongTest.exercises.seed(42));
}
const choice = (page: Page, id: string) => page.locator(`.choice[data-card="${id}"]`);

test.describe('ready-made activities @resources', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('Pitch on the menu, then Resources, opens the Pitch activities; the way back is the Pitch page @smoke', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('link', { name: 'Pitch', exact: true }).click();
        await page.locator('#view-pitch').getByRole('link', { name: 'Resources', exact: true }).click();
        await page.waitForURL('**/resources/#pitch');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pitch resources');
        await expect(page).toHaveTitle('Pitch resources — See Song');
        await expect(page.getByRole('radio', { name: 'Bells' })).toHaveAttribute('aria-checked', 'true');
        await expect(page.getByRole('radio', { name: 'Hand signs' })).toHaveAttribute('aria-checked', 'false');
        await expect(page.locator('.kinds .door')).toHaveCount(2);
        await expect(page.locator('.kinds .door .word')).toHaveText(['Aural perception', 'Melodic dictation']);
        await page.getByRole('link', { name: 'Back to Pitch' }).click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pitch');
        await expect(page.locator('#view-pitch')).toBeVisible();
    });

    test('the levels go from easy to hard, each showing its cards; Hand signs uses the hand-sign cards', async ({ page }) => {
        await open(page, 'pitch');
        await page.locator('.kinds [data-kind="perception"]').click();
        await expect(page.locator('.levels button')).toHaveCount(LEVELS.bells.perception.length);
        await expect(page.locator('.levels button').first().locator('.cards img')).toHaveCount(2);
        await expect(page.locator('.levels button').last().locator('.cards img')).toHaveCount(8);
        await page.getByRole('link', { name: 'Back' }).click();
        await page.getByRole('radio', { name: 'Hand signs' }).click();
        await page.locator('.kinds [data-kind="perception"]').click();
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('.choice')).toHaveCount(2);
        expect(await page.locator('.choice').evaluateAll((b) => b.map((x) => x.getAttribute('data-card')))).toEqual(['hand-do', 'hand-sol']);
    });

    test('aural perception: the first card shown, the second to find; right scores by speed, wrong scores nothing and shows it; eight rounds then the score', async ({ page }) => {
        await open(page, 'pitch');
        await page.locator('.kinds [data-kind="perception"]').click();
        await page.locator('.levels [data-level="2"]').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 1 of 8');
        await expect(page.locator('.slot')).toHaveCount(2);
        await expect(page.locator('.slot.given img')).toHaveCount(1);
        await expect(page.locator('.choice')).toHaveCount(3);

        // A card chosen before the sound has been heard plays the sound and counts for nothing.
        let r = (await round(page))!;
        await choice(page, r.sequence[1]).click();
        await expect.poll(async () => (await round(page))?.clock, { timeout: 15_000 }).toBe(true);
        expect((await round(page))!.score).toBe(0);
        await expect(page.locator('.slot').nth(1)).toHaveAttribute('aria-label', 'To find');

        // Right, quickly: close to full marks.
        await choice(page, r.sequence[1]).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        r = (await round(page))!;
        expect(r.score).toBeGreaterThanOrEqual(80);
        expect(r.score).toBeLessThanOrEqual(100);
        expect(r.right).toBe(1);
        await expect(page.locator('.slot').nth(1)).toHaveClass(/right/);
        await expect(page.locator('.choice').first()).toBeDisabled();
        const after1 = r.score;

        // Wrong: nothing scored, the right card shown.
        await page.locator('button.next').click();
        await expect(page.locator('.progress .round')).toHaveText('Round 2 of 8');
        await expect.poll(async () => (await round(page))?.clock, { timeout: 15_000 }).toBe(true);   // Next plays the sound itself
        r = (await round(page))!;
        const wrong = r.choices.find((id) => id !== r.sequence[1])!;
        await choice(page, wrong).click();
        await expect(page.locator('.status')).toHaveText(/^Not quite\. It was /);
        expect((await round(page))!.score).toBe(after1);
        await expect(page.locator('.slot').nth(1)).toHaveClass(/wrong/);
        await expect(page.locator('.slot').nth(1)).toHaveAttribute('aria-label', /^(Do|Re|Mi|Fa|Sol|La|Ti|High do)/);

        // The other six right: seven of eight, passed, the next level offered, the best kept.
        for (let i = 2; i < 8; i++) {
            await page.locator('button.next').click();
            await expect.poll(async () => (await round(page))?.index, { timeout: 5_000 }).toBe(i);
            await expect.poll(async () => (await round(page))?.clock, { timeout: 15_000 }).toBe(true);
            r = (await round(page))!;
            await choice(page, r.sequence[1]).click();
        }
        const final = (await round(page))!.score;
        await page.locator('button.next').click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your score');
        await expect(page.locator('.big')).toHaveText(String(final));
        await expect(page.locator('.lead')).toHaveText('7 of 8 right · a new best!');
        await expect(page.getByRole('button', { name: 'Try Level 3' })).toBeFocused();
        await page.getByRole('button', { name: 'Choose a level' }).click();
        await expect(page.locator('.levels [data-level="2"] .best')).toHaveText(`Best: ${final}`);
    });

    test('rhythmic dictation with the syllables: four beats after a count-in, the first shown; build the rest, Undo takes one back', async ({ page }) => {
        await open(page, 'rhythm');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm resources');
        await page.getByRole('radio', { name: 'Syllables' }).click();
        await page.locator('.kinds [data-kind="dictation"]').click();
        await page.locator('.levels [data-level="2"]').click();
        await expect(page.locator('.slot')).toHaveCount(4);
        const r = await listen(page);
        expect(r.sequence).toHaveLength(4);
        await expect(page.locator('.slot.given img')).toHaveCount(1);
        const wrong = r.choices.find((id) => id !== r.sequence[1])!;
        await choice(page, wrong).click();
        await expect(page.locator('button.undo')).toBeVisible();
        await page.locator('button.undo').click();
        await expect(page.locator('.slot').nth(1)).toHaveAttribute('aria-label', 'To find');
        for (const id of r.sequence.slice(1)) await choice(page, id).click();
        await expect(page.locator('.status')).toHaveText(/^Yes! \+\d+$/);
        expect((await round(page))!.score).toBeGreaterThan(200);
        await expect(page.locator('.slot.right')).toHaveCount(3);
    });

    test('a dictation partly right scores the cards in their place, and shows the right ones', async ({ page }) => {
        await open(page, 'pitch');
        await page.locator('.kinds [data-kind="dictation"]').click();
        await page.locator('.levels [data-level="1"]').click();
        const r = await listen(page);
        const wrong = r.choices.find((id) => id !== r.sequence[1] && id !== r.sequence[0])!;
        await choice(page, wrong).click();
        await choice(page, r.sequence[2]).click();
        await expect(page.locator('.status')).toHaveText(/^Nearly\. \+\d+/);
        await expect(page.locator('.slot.wrong')).toHaveCount(1);
        await expect(page.locator('.slot.right')).toHaveCount(1);
        expect((await round(page))!.right).toBe(0);
    });

    test('on a phone a round fits the width, the pattern on one line, with big cards to press, and every card in view', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 800 });
        for (const [area, kind, level] of [['rhythm', 'perception', '4'], ['rhythm', 'dictation', '3'], ['pitch', 'dictation', '3'], ['pitch', 'perception', '4']] as const) {
            await open(page, area);
            await page.locator(`.kinds [data-kind="${kind}"]`).click();
            await page.locator(`.levels [data-level="${level}"]`).click();
            const label = `${area} ${kind} level ${level}`;
            expect(await page.evaluate(() => document.documentElement.scrollWidth), label).toBeLessThanOrEqual(390);
            const tops = await page.locator('.slot').evaluateAll((s) => s.map((x) => Math.round(x.getBoundingClientRect().top)));
            expect(new Set(tops).size, `${label}: the pattern on one line`).toBe(1);
            for (const box of await page.locator('.choice').evaluateAll((b) => b.map((x) => x.getBoundingClientRect().toJSON()))) {
                expect(box.width, label).toBeGreaterThanOrEqual(88);
                expect(box.bottom, `${label}: in view without scrolling`).toBeLessThanOrEqual(800);
            }
        }
    });
});
