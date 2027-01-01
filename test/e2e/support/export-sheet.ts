// The Export sheet over the Ensemble page (src/ensemble/export-sheet.ts), as whoever uses it finds and presses it. For the
// tests of the videos it makes (ensemble-export.spec.ts) and of the pages it prints (ensemble-paper.spec.ts).

import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect } from './test';

/** The word under a file's picture. */
export type Word = 'Video' | 'Alone' | 'Without' | 'PDF';
/** Longer than a browser takes two presses in one place for a pair (half a second): the next press is one of its own. */
export const PAUSE = 700;

export const heads = (page: Page) => page.locator('.ens-head');
export const exportTile = (page: Page) => page.getByRole('button', { name: 'Export: videos and PDFs to save' });
export const sheet = (page: Page) => page.getByRole('dialog', { name: 'Export' });
export const row = (page: Page, whose: string) => sheet(page).getByRole('group', { name: whose, exact: true });
export const offer = (page: Page, whose: string, word: Word) => row(page, whose).getByRole('button', { name: new RegExp(`^${word}: `) });
export const close = (page: Page) => sheet(page).getByRole('button', { name: 'Close', exact: true });
export const stop = (page: Page) => sheet(page).getByRole('button', { name: 'Stop: make no more' });
/** What is told at the foot of the sheet. */
export const foot = (page: Page) => sheet(page).locator('.ens-told');

/** The Ensemble page with the tests' own piece of four parts on it. */
export async function example(page: Page): Promise<void> {
    await page.goto('/ensemble/');
    await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
    await page.evaluate(() => (window as any).__seesongTest.ensemble.fixture?.());
    await page.getByRole('button', { name: /^Example/ }).click();
    await expect(heads(page)).toHaveCount(4);
}
export async function openSheet(page: Page): Promise<void> {
    await exportTile(page).click();
    await expect(sheet(page)).toBeVisible();
}
/** Put the piece on the page changed: a piece that no press here makes in one step. */
export const change = (page: Page, how: string): Promise<void> => page.evaluate((body) => {
    const hook = (window as any).__seesongTest.ensemble, arr = hook.piece();
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    hook.put(new Function('arr', body)(arr));
}, how);
export const partId = (page: Page, name: string): Promise<string> => page.evaluate((n) => (window as any).__seesongTest.ensemble.piece().parts.find((p: { name: string }) => p.name === n).id, name);

/** The names of the files the device is given, in the order they come. */
export function downloads(page: Page): string[] {
    const names: string[] = [];
    page.on('download', (d) => names.push(d.suggestedFilename()));
    return names;
}
/** Press a file's tile, and take the file the device is given. */
export async function made(page: Page, whose: string, word: Word): Promise<{ name: string; bytes: Buffer }> {
    await page.evaluate(() => {
        const w = window as any;
        if (w.__named !== undefined) return;
        w.__named = '';
        document.addEventListener('click', ({ target }) => { if (target instanceof HTMLAnchorElement) w.__named = target.download; }, true);
    });
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), offer(page, whose, word).click()]);
    const name = download.suggestedFilename();
    // (This browser puts an ending of its own to a name that has none. The page is not to leave that to it.)
    expect(await page.evaluate(() => (window as any).__named), 'the page gives the file its whole name').toBe(name);
    return { name, bytes: await readFile((await download.path())!) };
}
/**
 * What writes a video's file does not come until it is let go, so that what is pressed meanwhile waits behind the first
 * however quick the machine is. (With the sheet open it is the one script still to come.)
 */
export async function makerHeld(page: Page): Promise<() => void> {
    let letGo!: () => void;
    const held = new Promise<void>((resolve) => { letGo = resolve; });
    await page.route('**/assets/*.js', async (route) => { await held; await route.continue(); });
    return letGo;
}
