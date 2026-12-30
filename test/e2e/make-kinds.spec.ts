// The switch between a section's kinds of card in Create (src/workspace/make-board.ts): it replaced a small
// underlined "Switch to the syllable cards" link, which the owner found poor (18 December 2026), with the switch the
// buttons sheet showed. Every kind is named, in the same order on each of their screens; the one on show is marked
// and is not a link; each other is a link to its own screen (a board never mixes kinds). Rhythm has two kinds. Pitch
// has three since the owner's answer of 22 December 2026: the written note cards, which were Notation's pair of the
// stave cards and had no way in once Notation's Create became the stave, are linked from Pitch as "Written note
// cards", apart from the bells.

import type { Locator, Page } from '@playwright/test';
import { contrastRatio, parseColour, type Rgba } from './support/colour';
import { hook } from './support/app';
import { expect, test } from './support/test';

/** Each section's kinds, in the order the switch shows them, with the screen each name leads to. */
const GROUPS = [
    [['rhythm', 'Fruit characters'], ['syllables', 'Syllables']],
    [['pitch', 'Bells'], ['handsigns', 'Hand signs'], ['pitches', 'Written note cards']],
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

test.describe('Create: the switch between a section\'s kinds of card @make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    for (const group of GROUPS) {
        for (const [id, name] of group) {
            test(`on the ${name} screen: every kind named in order, ${name} marked, each other a link to its screen`, async ({ page }) => {
                const kinds = await openMaker(page, id);
                await expect(kinds.locator(':scope > *')).toHaveText(group.map(([, n]) => n));
                const here = kinds.locator('[aria-current="page"]');
                await expect(here).toHaveText(name);
                await expect(kinds.getByRole('link')).toHaveCount(group.length - 1);      // the one on show leads nowhere
                for (const [otherId, otherName] of group.filter(([i]) => i !== id)) {
                    await expect(kinds.getByRole('link', { name: otherName, exact: true })).toHaveAttribute('href', `/resource-creator-${otherId}/`);
                }
                for (const part of await kinds.locator(':scope > *').all()) {
                    const box = (await part.boundingBox())!;
                    expect(box.height, `${await part.textContent()}: a target 44 px tall`).toBeGreaterThanOrEqual(44);
                    const { fg, bg } = await colours(part);
                    const ratio = contrastRatio(parseColour(fg), parseColour(bg) as Rgba);
                    expect(ratio, `${await part.textContent()}: its text can be read (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
                }
                // Two kinds that are not on show stand side by side in Pitch's switch: a line of the switch's own
                // colour is between every two parts, and it is not the colour of either.
                const lines = await kinds.evaluate((k) => {
                    const parts = [...k.children].map((c) => ({ box: c.getBoundingClientRect(), bg: getComputedStyle(c).backgroundColor }));
                    return { between: parts.slice(1).map((p, i) => p.box.left - parts[i].box.right), line: getComputedStyle(k).backgroundColor, fills: parts.map((p) => p.bg) };
                });
                for (const gap of lines.between) expect(gap, 'a line between two kinds').toBeGreaterThanOrEqual(2);
                for (const fill of lines.fills) expect(fill, 'the line is not the colour of a part').not.toBe(lines.line);
            });
        }
    }

    test('the written note cards are one of Pitch\'s kinds: their screen is Pitch: Create, its way back is Pitch, and their cards are as they were', async ({ page }) => {
        const kinds = await openMaker(page, 'pitches');
        await expect(page).toHaveTitle('Pitch: Create — See Song');
        await expect(kinds.locator('[aria-current="page"]')).toHaveText('Written note cards');
        await expect(page.locator('#place-back')).toHaveAttribute('href', '/#pitch');
        await expect(page.locator('#place-back')).toHaveAccessibleName('Back to Pitch');
        await expect(page.locator('#place-across')).toHaveAttribute('href', '/resources/#pitch');
        const tray = page.locator('#resource-tray');
        await expect(tray).toHaveAccessibleName('Written note cards: press one to put it in the next empty slot');
        await expect(tray.getByRole('button')).toHaveCount(8);
        // The bells are "Bell cards" to a screen reader; both sets were "Pitch cards".
        await kinds.getByRole('link', { name: 'Bells', exact: true }).click();
        await page.waitForURL('**/resource-creator-pitch/');
        await expect(page.locator('#resource-tray')).toHaveAccessibleName('Bell cards: press one to put it in the next empty slot');
        await expect(page.getByRole('navigation', { name: 'Cards' }).getByRole('link', { name: 'Written note cards', exact: true })).toHaveAttribute('href', '/resource-creator-pitches/');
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

    // KD104, fixed with the ways back that can be seen: the link to the other screen was a plain link, and left a board
    // with cards on it without a word, where the logo asks first.
    test('with cards on the board, the link to the other kind asks first: Stay here keeps the board, Go to Syllables leaves', {
        tag: ['@KD104'],
    }, async ({ page }) => {
        const kinds = await openMaker(page, 'rhythm');
        const tray = page.locator('#resource-tray');
        await tray.getByRole('button', { name: /^Place Beet\b/ }).click();
        await tray.getByRole('button', { name: /^Place Cherry\b/ }).click();
        const dialog = page.locator('.warning-modal-overlay:visible');
        await kinds.getByRole('link', { name: 'Syllables' }).click();
        await expect(dialog.locator('.warning-modal-title')).toHaveText('Go to Syllables?');
        expect(new URL(page.url()).pathname, 'still on the Fruit characters screen').toBe('/resource-creator-rhythm/');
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

    // KD106, fixed: the rail beside a board of cards offered two of See Song's tools for a sheet that was uploaded. Fill
    // finds the sheet's tiles again from its picture, and a board of cards has a blank page under it, so Fill took every
    // card off and said nothing; Match picks the tiles of one colour, and every card stands on the same white page.
    // Neither is offered while a board of cards is made, as "Add an empty tile" never was.
    for (const [id, name] of GROUPS.flat()) {
        test(`on the ${name} screen the rail offers no Fill and no Match, which are for an uploaded sheet`, {
            tag: ['@KD106'],
        }, async ({ page }) => {
            await openMaker(page, id);
            const tray = page.locator('#resource-tray');
            await tray.getByRole('button').nth(0).click();
            await tray.getByRole('button').nth(1).click();
            expect((await hook(page, 'getPages'))[0].tiles, 'two cards on the board').toHaveLength(2);
            await expect(page.locator('#btn-autocomplete-grid'), 'Fill').toBeHidden();
            await expect(page.locator('#btn-select-matching-color'), 'Match').toBeHidden();
            // What a board of cards does keep on its rail: Delete and Clear for its cards, the printable board, and a
            // picture of one's own. Its three page buttons are in the strip under the tray, and not on the rail.
            for (const kept of ['#btn-delete-symbol', '#btn-clear-page', '#btn-download-pdf', '#btn-download-zip', '#make-own-picture']) {
                await expect(page.locator(kept), kept).toBeVisible();
                expect(await page.locator(kept).evaluate((b) => !!b.closest('.stage-rail')), `${kept} is on the rail`).toBe(true);
            }
            for (const moved of ['#btn-prev-page', '#btn-next-page', '#btn-add-page']) await expect(page.locator(moved), `${moved} is not on the rail here`).toBeHidden();
            for (const own of ['#make-prev', '#make-next', '#make-add-page']) {
                await expect(page.locator(own), own).toBeVisible();
                expect(await page.locator(own).evaluate((b) => !!b.closest('#make-pages')), `${own} is in the strip`).toBe(true);
            }
            await expect(page.locator('#btn-add-tile'), 'Add an empty tile').toBeHidden();
        });
    }

    // See Song's own page keeps both tools: its sheet is uploaded, and they are how its tiles are found.
    test('See Song keeps Fill and Match on its rail', { tag: ['@KD106'] }, async ({ page }) => {
        await page.goto('/resource-creator/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        for (const id of ['btn-autocomplete-grid', 'btn-select-matching-color']) {
            expect(await page.locator(`#${id}`).evaluate((b) => (b as HTMLElement).hidden), `${id} is not taken off See Song's rail`).toBe(false);
        }
    });

    // A name is never broken over two lines or cut off. Before the third kind, Rhythm's two names broke at 360 px and
    // under; with it, Pitch's three would have been cut off at 320 px (249 px of names in a 220 px switch that hides
    // what does not fit). A kind that does not fit beside the others takes a row of its own.
    for (const [id, rowsAt] of [['rhythm', { 320: 2, 360: 2, 390: 1, 414: 1, 600: 1 }], ['pitch', { 320: 2, 360: 2, 390: 2, 414: 2, 600: 1 }]] as const) {
        test(`on a phone ${id === 'rhythm' ? 'Rhythm\'s switch spans its row, or fills it with the box for the cards\' syllables where that stands beside it' : 'Pitch\'s switch spans its row'}; every name is whole and on one line`, async ({ page }) => {
            for (const [width, rows] of Object.entries(rowsAt)) {
                await page.setViewportSize({ width: Number(width), height: 800 });
                const kinds = await openMaker(page, id);
                const row = await page.locator('#make-controls').evaluate((r) => {
                    const s = getComputedStyle(r);
                    const box = r.getBoundingClientRect();
                    return { left: box.left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), width: r.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) };
                });
                const whole = (await kinds.boundingBox())!;
                expect(Math.abs(whole.x - row.left), `${width} px: starts at the row's edge`).toBeLessThanOrEqual(1);
                // At 600 px Rhythm's five cards fill the tray, so their box ("ta di") is here, after the switch.
                const beside = page.locator('#make-controls > #make-word-field:not([hidden])');
                expect(await beside.count(), `${width} px: the box for the cards' syllables stands in the row`).toBe(id === 'rhythm' && width === '600' ? 1 : 0);
                const last = await beside.count() ? (await beside.boundingBox())! : whole;
                expect(Math.abs(last.x + last.width - row.left - row.width), `${width} px: what is in the row fills it`).toBeLessThanOrEqual(1);
                if (last !== whole) {
                    expect(Math.abs(last.x - whole.x - whole.width - 16), `${width} px: the row's gap between the two, and no more`).toBeLessThanOrEqual(1);
                    expect(last.y >= whole.y - 1 && last.y + last.height <= whole.y + whole.height + 1, `${width} px: on one line`).toBe(true);
                }
                const parts = await kinds.locator(':scope > *').evaluateAll((ps, k) => {
                    const inner = (k as Element).getBoundingClientRect();
                    return ps.map((p) => {
                        const b = p.getBoundingClientRect();
                        // The name's own width, measured apart from the part it is in.
                        const range = document.createRange();
                        range.selectNodeContents(p);
                        const text = range.getBoundingClientRect();
                        return { name: p.textContent, top: Math.round(b.top), height: b.height, inside: b.left >= inner.left - 0.5 && b.right <= inner.right + 0.5, whole: text.left >= b.left - 0.5 && text.right <= b.right + 0.5 };
                    });
                }, await kinds.elementHandle());
                for (const p of parts) {
                    // One line: a name that broke would make its part taller than the 44 px target.
                    expect(p.height, `${width} px, ${p.name}: one line`).toBeLessThanOrEqual(44.5);
                    // To a hundredth of a pixel: the row can start on a part of a pixel, and a height read from two such edges is then a hair short of itself.
                    expect(Math.round(p.height * 100) / 100, `${width} px, ${p.name}: a target 44 px tall`).toBeGreaterThanOrEqual(44);
                    expect(p.inside, `${width} px, ${p.name}: inside the switch`).toBe(true);
                    expect(p.whole, `${width} px, ${p.name}: its name is not cut off`).toBe(true);
                }
                expect(new Set(parts.map((p) => p.top)).size, `${width} px: rows`).toBe(rows);
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width} px: the page does not scroll sideways`).toBe(true);
            }
        });
    }
});
