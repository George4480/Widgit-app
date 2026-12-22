// A board of cards made in Pitch's Create, as a person makes it: a length chosen, a card pressed, and so on, then Make my
// video. Used by the tests of what is read from such a board: the view of it on the stave (pitch-stave.spec.ts), See
// Song's lanes for a board of bells (notation-lanes.spec.ts) and their golden frames (golden-board-lanes.spec.ts).
//
// The board these tests make is twelve beats: do, re, mi, a beat each; sol for two, over the middle of a line of eight;
// la for two; the high do for four, over the end of a page of eight; then do. Made at 80 beats a minute after a count-in
// of four, each card a cue: beat b starts 3 + 0.75 b seconds in.

import type { Page } from '@playwright/test';
import { expect } from './test';

export const BELLS = '/resource-creator-pitch/';
export const HAND_SIGNS = '/resource-creator-handsigns/';
export const WRITTEN_NOTES = '/resource-creator-pitches/';

export const tray = (page: Page) => page.locator('#resource-tray');
/** A card of the tray, by the name its button has ("Do", "High do"). */
export const trayCard = (page: Page, name: string) => tray(page).getByRole('button', { name: new RegExp(`^Place ${name}\\b`) });

/** A Create page of cards, open on its board with its tray. */
export async function startCards(page: Page, path: string = BELLS): Promise<void> {
    await page.goto(path);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(tray(page)).toBeVisible();
}

/** Put a card on the board, held `beats`: its length chosen first, then the card pressed. */
export async function place(page: Page, name: string, beats: number): Promise<void> {
    await page.locator('#make-beats').selectOption(String(beats));
    await trayCard(page, name).click();
}

/** Make my video: See Song's Result view. */
export async function makeCardsVideo(page: Page): Promise<void> {
    await page.locator('#btn-make-video').click();
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 60_000 });
}

/** The board: each card by its tray name, its bell's id, its scale point, and the beats it is held. */
export const BOARD = [
    { name: 'Do', bell: 'do', degree: 1, octave: 0, beats: 1 },
    { name: 'Re', bell: 're', degree: 2, octave: 0, beats: 1 },
    { name: 'Mi', bell: 'mi', degree: 3, octave: 0, beats: 1 },
    { name: 'Sol', bell: 'sol', degree: 5, octave: 0, beats: 2 },
    { name: 'La', bell: 'la', degree: 6, octave: 0, beats: 2 },
    { name: 'High do', bell: 'do-high', degree: 1, octave: 1, beats: 4 },
    { name: 'Do', bell: 'do', degree: 1, octave: 0, beats: 1 },
] as const;
/** The beat each card is struck on: 0, 1, 2, 3, 5, 7, 11. */
export const BOARD_STARTS: readonly number[] = BOARD.reduce<number[]>((out, c, i) => [...out, i === 0 ? 0 : out[i - 1] + BOARD[i - 1].beats], []);
/** How many beats the board lasts: twelve. */
export const BOARD_BEATS = BOARD.reduce((n, c) => n + c.beats, 0);

/** The board made on a Create page of bells or of hand signs, whose cards have the same names, and its video. */
export async function makeTheBoard(page: Page, path: string = BELLS): Promise<void> {
    await startCards(page, path);
    for (const c of BOARD) await place(page, c.name, c.beats);
    await makeCardsVideo(page);
}

/** When beat `b` of a board made at 80 beats a minute after a count-in of four starts, and its middle, where nothing changes. */
export const beatStart = (b: number): number => 3 + 0.75 * b;
export const beatMiddle = (b: number): number => beatStart(b) + 0.375;
