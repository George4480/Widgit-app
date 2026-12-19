// Shared steps for the save/load, undo, Start over and stepper, settings-toggle
// and keyboard suites (rows 12-16). Everything goes through the real UI; app
// state is read through the test hook only.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect } from '../support/test';
import { confirmDialog, hook, openApp, reportOf, undoInfo } from '../support/app';
import { ROOT, boardFiles, createProject, fixtureFile, uploadFiles } from '../support/fixtures';
import { loadAndWait, SAID, settle } from '../migration/helpers';
import { revealSettings } from '../support/settings';

/**
 * Two projects as the app itself saved them (the round trips in
 * migration.spec.ts commit them): `micro` (4 timed tiles on a4p-4x4, song8,
 * three stages, saved on the Result view) and `basic` (16 tiles, song30).
 */
export type SavedName = 'micro' | 'basic';

export function savedText(name: SavedName): string {
    return fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.1.0', `${name}.json`), 'utf8');
}

export function savedJson(name: SavedName): any {
    return JSON.parse(savedText(name));
}

/** The board and songs each saved project was made from, in upload order. */
export function sourceFilesOf(name: SavedName): string[] {
    const song = name === 'micro' ? 'song8' : 'song30';
    return [...boardFiles('a4p-4x4'), fixtureFile(`audio/${song}-full-44k.wav`), fixtureFile(`audio/${song}-backing-44k.wav`)];
}

/**
 * The report on a saved project once it has opened. With its board and songs uploaded first, the songs are back and
 * the person is asked next whether to use the board (the file is from before boards were named by content); with
 * nothing uploaded, both are missing, with how to bring them back.
 */
export function openedReport(name: SavedName, title: string, uploads = true): string {
    const song = name === 'micro' ? 'song8' : 'song30';
    const [vocal, backing] = [`${song}-full-44k.wav`, `${song}-backing-44k.wav`];
    return uploads
        ? reportOf(title, { restored: [SAID.track('vocal', vocal), SAID.track('backing', backing)], missing: [SAID.picturesAsked(['a4p-4x4.pdf'])] })
        : reportOf(title, { missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd({ vocal, backing })] });
}

/**
 * Open the app, upload the project's board and songs first (as the app
 * expects) unless `uploads` is false, then load the saved file, read its
 * report (openedReport) and close it, and wait for the view it opened on to settle.
 *
 * These are files from before boards were named by content, so with the board
 * uploaded the app asks whether to use it for the pictures. `board` answers:
 * 'decline' (the default, so a test that is not about pictures sees the project as
 * it always opened) or 'use'.
 */
export async function openSaved(page: Page, name: SavedName, opts: { uploads?: boolean; text?: string; board?: 'use' | 'decline' } = {}): Promise<void> {
    await openApp(page);
    if (opts.uploads !== false) {
        await uploadFiles(page, sourceFilesOf(name));
        await expect.poll(async () => (await hook(page, 'getFiles')).backing).not.toBeNull();
    }
    const text = opts.text ?? savedText(name);
    expect(await loadAndWait(page, text, { name: `${name}.json` })).toEqual([openedReport(name, JSON.parse(text).songTitle, opts.uploads !== false)]);
    if (opts.uploads !== false) {
        const ask = confirmDialog(page);
        await (opts.board === 'use' ? ask.confirm : ask.cancel).click();
        await expect(ask.overlay).toHaveCount(0);
    }
    await settle(page);
    // The Result view starts with its settings shut; open them, for the tests that reach for a control in them.
    await revealSettings(page);
}

/** Wait for a reload (Start over, or page.reload) to finish installing the test hook. */
export async function appReloaded(page: Page): Promise<void> {
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
}

// ---- Stepper ----------------------------------------------------------------

/**
 * Each stepper button as "<dot>[ active][ done][ enabled]", e.g.
 * ['✓ done', '✓ done enabled', '3 active', '4', '5'].
 */
export function stepperState(page: Page): Promise<string[]> {
    return page.locator('#progress-stepper .stepper-step').evaluateAll((els) => els.map((e) => {
        const b = e as HTMLButtonElement;
        return [b.querySelector('.step-dot')!.textContent,
            b.classList.contains('active') ? 'active' : '', b.classList.contains('done') ? 'done' : '',
            b.disabled ? '' : 'enabled'].filter(Boolean).join(' ');
    }));
}

/** How many of the four connectors between the steps are drawn as done. */
export function doneConnectors(page: Page): Promise<number> {
    return page.locator('#progress-stepper .stepper-connector.done').count();
}

export const stepButton = (page: Page, view: string) => page.locator(`#progress-stepper .stepper-step[data-step-view="${view}"]`);

/** The view sections that are displayed (exactly one, normally). */
export function shownViews(page: Page): Promise<string[]> {
    return page.locator('main .view-section').evaluateAll((els) =>
        els.filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.id));
}

// ---- Undo -------------------------------------------------------------------

export const undoButton = (page: Page) => page.locator('#btn-global-undo');
export const redoButton = (page: Page) => page.locator('#btn-global-redo');
export const saveButton = (page: Page) => page.locator('#btn-global-save');

/**
 * Everything an undo snapshot restores that the hook can read: the order, the
 * flat tile list's timings, the round loop, the stages (without the armed
 * stage, which every undo and redo resets), the tiles of every page and the
 * title.
 */
export async function editableState(page: Page) {
    const [order, timings, round, stages, pages, view] = await Promise.all([
        hook(page, 'getOrder'), hook(page, 'getTimings'), hook(page, 'getRound'), hook(page, 'getStages'),
        hook(page, 'getPages'), hook(page, 'getView'),
    ]);
    const { selectedAssignmentLevel: _armed, ...config } = stages.config;
    return {
        title: view.title,
        steps: order.steps,
        count: order.count,
        timings,
        round: [round.start, round.end],
        stages: { config, steps: stages.steps, tiles: stages.tiles },
        pages: pages.map((p) => p.tiles),
    };
}

/**
 * Make one edit that takes one undo snapshot, then check that Undo puts back
 * exactly the state before it, Redo the state after it, and a second Undo the
 * state before it again (so the next edit starts from the same place).
 */
export async function expectOneUndoStep(page: Page, label: string, edit: () => Promise<unknown>): Promise<void> {
    const before = await editableState(page);
    const { depth } = await undoInfo(page);
    await edit();
    await expect.poll(async () => (await undoInfo(page)).depth, { message: `${label}: one snapshot` }).toBe(depth + 1);
    const after = await editableState(page);
    expect(after, `${label}: the edit changes something`).not.toEqual(before);
    expect((await undoInfo(page)).redoDepth, `${label}: nothing to redo after an edit`).toBe(0);

    await undoButton(page).click();
    await expect.poll(() => editableState(page), { message: `${label}: Undo` }).toEqual(before);
    await expect(redoButton(page)).toBeEnabled();
    await redoButton(page).click();
    await expect.poll(() => editableState(page), { message: `${label}: Redo` }).toEqual(after);
    await expect(redoButton(page)).toBeDisabled();
    await undoButton(page).click();
    await expect.poll(() => editableState(page), { message: `${label}: Undo again` }).toEqual(before);
    expect(await undoInfo(page), `${label}: history`).toMatchObject({ depth, redoDepth: 1 });
}

// ---- Pictures -----------------------------------------------------------------

/**
 * Colours of the Define canvas inside one tile of the page on show: a 6 x 6
 * grid of points across the middle half of the tile, as flat RGB values.
 */
export async function defineTileColours(page: Page, tile: number): Promise<number[]> {
    const { page: shown } = await hook(page, 'getView');
    const p = (await hook(page, 'getPages'))[shown];
    const t = p.tiles[tile];
    return page.locator('#define-canvas').evaluate((c: HTMLCanvasElement, a) => {
        const k = c.width / a.pageWidth;
        const g = c.getContext('2d')!;
        const out: number[] = [];
        for (let j = 0; j < 6; j++) {
            for (let i = 0; i < 6; i++) {
                const x = Math.round((a.x + a.w * (0.25 + (0.5 * i) / 5)) * k);
                const y = Math.round((a.y + a.h * (0.25 + (0.5 * j) / 5)) * k);
                const d = g.getImageData(x, y, 1, 1).data;
                out.push(d[0], d[1], d[2]);
            }
        }
        return out;
    }, { pageWidth: p.width, x: t.x, y: t.y, w: t.width, h: t.height });
}

/** Mean absolute difference between two equally long lists of colour values. */
export function meanDifference(a: number[], b: number[]): number {
    expect(a.length).toBe(b.length);
    return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
}

/** The spread of a list of colour values (largest minus smallest). */
export const spread = (v: number[]): number => Math.max(...v) - Math.min(...v);

/**
 * The Define canvas colours of a tile on the generated a4p-4x4 board, in a
 * second page of the same browser context: upload the board and a song, Start
 * Project, and read the tile as the app first draws it.
 */
export async function boardTileColours(page: Page, tile: number): Promise<number[]> {
    const other = await page.context().newPage();
    try {
        await openApp(other);
        await uploadFiles(other, [...boardFiles('a4p-4x4'), fixtureFile('audio/song8-full-44k.wav')]);
        await createProject(other);
        return await defineTileColours(other, tile);
    } finally {
        await other.close();
    }
}

// ---- Audio --------------------------------------------------------------------

/** The Sync view's audio element, which the Result preview also plays. */
export function syncPlayer(page: Page): Promise<{ src: string; duration: number; paused: boolean; time: number }> {
    return page.evaluate(() => {
        const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
        return { src: a.getAttribute('src') ?? '', duration: a.duration, paused: a.paused, time: a.currentTime };
    });
}
