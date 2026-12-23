// Notation's Create, where a tune is written on the stave, and See Song's lanes styles for it: the page's controls, and
// the brief's release fixture as a person writes it. Used by the lanes tests (notation-lanes.spec.ts) and the golden
// frames (golden.spec.ts).
//
// The fixture: G major, 4/4, 80 beats a minute; G 1 beat, A 2, F sharp 2, a rest, G 2. Its notes start on beats 0, 1, 3,
// 5 and 6 of 8; the F sharp is held over the bar line.

import type { Page } from '@playwright/test';
import type { LanesStyle } from '../../../src/lanes/layout';
import { hook } from './app';
import { revealSettings } from './settings';
import { expect } from './test';

export const NOTATION = '/resource-creator-notation/';

export const keys = (page: Page) => page.locator('#stave-keys');
export const pitchKey = (page: Page, name: string) => keys(page).getByRole('button', { name, exact: true });
const NOTE_LENGTHS = ['Crotchet, 1 beat', 'Minim, 2 beats', 'Dotted minim, 3 beats', 'Semibreve, 4 beats'] as const;
export const noteLength = (page: Page, beats: number) =>
    page.getByRole('radiogroup', { name: 'Note length' }).getByRole('radio', { name: NOTE_LENGTHS[beats - 1], exact: true });

/** The style buttons on the Result view's panel. */
export const styles = (page: Page) => page.locator('.seg-group[data-style="displayMode"] button');
export const styleButton = (page: Page, style: LanesStyle) =>
    page.locator(`.seg-group[data-style="displayMode"] button[data-value="${style === 'lanes' ? 6 : 7}"]`);
export const STYLE_NAMES: Readonly<Record<LanesStyle, string>> = { lanes: 'Lanes', lanesGrid: 'Lanes grid' };
export const presentation = async (page: Page) => (await hook(page, 'getStyle')).presentationMode;

/** Notation's Create, open on the stave with its eight pitch keys. */
export async function startMaking(page: Page): Promise<void> {
    await page.goto(NOTATION);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#stave-maker')).toBeVisible();
    await expect(keys(page).getByRole('button')).toHaveCount(8);
}

/** The fixture, as a person writes it with the pitch keys and the notes over them: a note's length, then its pitch. */
const FIXTURE = [['G', 1], ['A', 2], ['F sharp', 2], ['Rest', 1], ['G', 2]] as const;

/** The fixture written in G by clicks or taps: each note's length, then its pitch key; Rest for the rest. */
export async function writeTheFixture(page: Page, how: 'click' | 'tap' = 'click'): Promise<void> {
    await page.locator('#stave-key').selectOption('55');
    const press = (target: ReturnType<Page['locator']>) => (how === 'tap' ? target.tap() : target.click());
    for (const [name, beats] of FIXTURE) {
        if (name === 'Rest') await press(page.getByRole('button', { name: 'Rest' }));
        else {
            await press(noteLength(page, beats));
            await press(pitchKey(page, name));
        }
    }
}

/** Make my video: See Song's Result view, with the tune in the three lanes (as its sheet, until 23 December 2026). */
export async function makeVideo(page: Page, how: 'click' | 'tap' = 'click'): Promise<void> {
    const go = page.locator('#btn-stave-video');
    await (how === 'tap' ? go.tap() : go.click());
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
}

/** Choose Follow the sheet with its button: the tune as its sheet, which a new video was until 23 December 2026 and is one pick from. */
export async function chooseSheet(page: Page): Promise<void> {
    await revealSettings(page);
    const b = page.locator('.seg-group[data-style="displayMode"] button[data-value="1"]');
    await expect(b.locator('.tile-label')).toHaveText('Follow the sheet');
    await expect(b, 'Follow the sheet is offered').toBeEnabled({ timeout: 5_000 });
    await b.click();
    await expect.poll(() => presentation(page)).toBe('sheet');
    await expect(b).toHaveClass(/\bactive\b/);
}

/** Choose a lanes style with its button, as a person does once the settings are open. */
export async function chooseLanes(page: Page, style: LanesStyle, how: 'click' | 'tap' = 'click'): Promise<void> {
    await revealSettings(page);
    const b = styleButton(page, style);
    await expect(b.locator('.tile-label')).toHaveText(STYLE_NAMES[style]);
    // Said at once where it is not offered, rather than after a click has waited out the test's time.
    await expect(b, `${STYLE_NAMES[style]} is offered`).toBeEnabled({ timeout: 5_000 });
    await (how === 'tap' ? b.tap() : b.click());
    await expect.poll(() => presentation(page)).toBe(style);
    await expect(b).toHaveClass(/\bactive\b/);
}
