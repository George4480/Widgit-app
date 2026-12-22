// The switch between an area's two kinds of card in Create (src/workspace/make-board.ts): it replaced a small
// underlined "Switch to the syllable cards" link, which the owner found poor (18 December 2026), with the two-way
// switch the buttons sheet showed. Both kinds are named, in the same order on both screens; the one on show is marked
// and is not a link; the other is a link to its own screen (a board never mixes the two kinds). Notation's Create is
// the stave now (20 December 2026), so its stave cards and pitch cards are no longer a pair: the pitch cards' screen
// has no switch.

import type { Locator, Page } from '@playwright/test';
import { contrastRatio, parseColour, type Rgba } from './support/colour';
import { hook } from './support/app';
import { expect, test } from './support/test';

/** Each pair, in the order the switch shows it, with the screen each name leads to. */
const PAIRS = [
    [['rhythm', 'Fruit characters'], ['syllables', 'Syllables']],
    [['pitch', 'Bells'], ['handsigns', 'Hand signs']],
] as const;

async function openMaker(page: Page, id: string): Promise<Locator> {
    await page.goto(`/resource-creator-${id}/`);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    const kinds = page.getByRole('navigation', { name: 'Cards' });
    await expect(kinds).toBeVisible();
    return kinds;
}

/** An element's text colour, and the first background behind it that is not see-through. */
function colours(el: Locator): Promise<{ fg: string; bg: string }> {
    return el.evaluate((e) => {
        let n: Element | null = e;
        let bg = 'rgba(0, 0, 0, 0)';
        while (n && /rgba\(.*,\s*0\)$|transparent/.test(bg)) { bg = getComputedStyle(n).backgroundColor; n = n.parentElement; }
        return { fg: getComputedStyle(e).color, bg };
    });
}

test.describe('Create: the switch between an area\'s two kinds of card @make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    for (const pair of PAIRS) {
        for (const [id, name] of pair) {
            test(`on the ${name} screen: both kinds named in order, ${name} marked, the other a link to its screen`, async ({ page }) => {
                const kinds = await openMaker(page, id);
                await expect(kinds.locator(':scope > *')).toHaveText(pair.map(([, n]) => n));
                const here = kinds.locator('[aria-current="page"]');
                await expect(here).toHaveText(name);
                await expect(kinds.getByRole('link')).toHaveCount(1);                     // the one on show leads nowhere
                const [otherId, otherName] = pair.find(([i]) => i !== id)!;
                await expect(kinds.getByRole('link', { name: otherName })).toHaveAttribute('href', `/resource-creator-${otherId}/`);
                for (const part of [here, kinds.getByRole('link')]) {
                    const box = (await part.boundingBox())!;
                    expect(box.height, `${await part.textContent()}: a target 44 px tall`).toBeGreaterThanOrEqual(44);
                    const { fg, bg } = await colours(part);
                    const ratio = contrastRatio(parseColour(fg), parseColour(bg) as Rgba);
                    expect(ratio, `${await part.textContent()}: its text can be read (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
                }
            });
        }
    }

    test('the pitch cards have a screen of their own, with no switch (Notation\'s Create is the stave)', async ({ page }) => {
        await page.goto('/resource-creator-pitches/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(page.locator('#resource-tray')).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Cards' })).toHaveCount(0);
    });

    test('the link opens the other screen, whose switch shows the same order with the other kind marked, and back', async ({ page }) => {
        let kinds = await openMaker(page, 'rhythm');
        await kinds.getByRole('link', { name: 'Syllables' }).click();
        await page.waitForURL('**/resource-creator-syllables/');
        kinds = page.getByRole('navigation', { name: 'Cards' });
        await expect(kinds.locator(':scope > *')).toHaveText(['Fruit characters', 'Syllables']);
        await expect(kinds.locator('[aria-current="page"]')).toHaveText('Syllables');
        await kinds.getByRole('link', { name: 'Fruit characters' }).click();
        await page.waitForURL('**/resource-creator-rhythm/');
        await expect(page.getByRole('navigation', { name: 'Cards' }).locator('[aria-current="page"]')).toHaveText('Fruit characters');
    });

    test.fail('with cards on the board, the link to the other kind asks first: Stay here keeps the board, Go to Syllables leaves', {
        tag: ['@known-defect', '@KD104'],
        annotation: {
            type: 'known-defect',
            description: 'The other kind of card is another screen, and the switch\'s link to it is a plain link (src/workspace/make-board.ts, wireControls): pressed with cards on the board, it leaves the page at once and the board is lost without a word, where the logo, the other way out, asks first (index.tsx, goHome). Found probing the ways out of each page for stage B of docs/cohesion.md, on main\'s build.',
        },
    }, async ({ page }) => {
        const kinds = await openMaker(page, 'rhythm');
        const tray = page.locator('#resource-tray');
        await tray.getByRole('button', { name: /^Place Beet\b/ }).click();
        await tray.getByRole('button', { name: /^Place Cherry\b/ }).click();
        const dialog = page.locator('.warning-modal-overlay:visible');
        await kinds.getByRole('link', { name: 'Syllables' }).click();
        // Said first, so a page that has left fails here by its address, not by waiting for a dialog that cannot come.
        await page.waitForTimeout(500);
        expect(new URL(page.url()).pathname, 'still on the Fruit characters screen').toBe('/resource-creator-rhythm/');
        await expect(dialog.locator('.warning-modal-title')).toHaveText('Go to Syllables?');
        await expect(dialog.locator('.warning-modal-body')).toContainText('Anything you have not saved is lost');
        await expect(dialog.getByRole('button', { name: 'Stay here' })).toBeFocused();
        await dialog.getByRole('button', { name: 'Stay here' }).click();
        await expect(dialog).toHaveCount(0);
        expect((await hook(page, 'getPages'))[0].tiles, 'the two cards are still on the board').toHaveLength(2);
        await kinds.getByRole('link', { name: 'Syllables' }).click();
        await dialog.getByRole('button', { name: 'Go to Syllables' }).click();
        await page.waitForURL('**/resource-creator-syllables/');
        await expect(page.getByRole('navigation', { name: 'Cards' }).locator('[aria-current="page"]')).toHaveText('Syllables');
    });

    test('on a phone the switch spans its row, like Make my video under it, and neither name wraps', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 800 });
        const kinds = await openMaker(page, 'rhythm');   // the longest pair: Fruit characters | Syllables
        const row = await page.locator('#make-controls').evaluate((r) => {
            const s = getComputedStyle(r);
            const box = r.getBoundingClientRect();
            return { left: box.left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), width: r.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) };
        });
        const whole = (await kinds.boundingBox())!;
        expect(Math.abs(whole.x - row.left), 'starts at the row\'s edge').toBeLessThanOrEqual(1);
        expect(Math.abs(whole.width - row.width), 'as wide as the row').toBeLessThanOrEqual(1);
        // One line each: a name that wrapped would make its part taller than the 44 px target.
        const heights = await kinds.locator(':scope > *').evaluateAll((ps) => ps.map((p) => p.getBoundingClientRect().height));
        for (const h of heights) expect(h, `one line (${heights.map((x) => x.toFixed(1)).join(' and ')} px tall)`).toBeLessThanOrEqual(44);
    });
});
