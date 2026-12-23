// Known defects in rows 6-9: the Order view, the round loop, Sync and Stages.
// Each test is expected to fail: it runs the real steps, then asserts last what
// a fix must achieve. The steps before that are covered by normal tests in
// characterisation/c06-c09. A release's [fix] commit turns a test here into a
// normal test.

import type { Locator, Page } from '@playwright/test';
import type { PictureDraw } from '../../../src/testing/hooks';
import { test, expect } from '../support/test';
import { captureDownload, hook } from '../support/app';
import { analyseVideo, FPS, frameCount, setExportSize, songSec } from '../support/exports';
import { buildProject, loadSpec } from '../support/project';
import {
    backToDefine, colourDistance, confirmModal, CUSTOM1_PINK, defineClick, defineDrag, finishOrder, freshProject,
    highlighted, levelButton, loopBounds, loopClasses, markOrderLoop, modeButton, navItems, openOrder, orderReady,
    pressed, previewButton, replacePicture, settleSync, SONG8_TIMINGS, stagesOf, stagesSwitch,
    startRecording, stripButton, stripItems, stripThumbs, syncReady, syncState, tapAt, tapTile, tapTiles, thumbCentre,
    timedProject, timelineDrag, timings, untimedSync,
} from '../characterisation/c06-09-helpers';
import { segButton, setMode, toResult } from '../characterisation/c10-11-helpers';
import { clickTile, defineReady, deleteButton } from '../characterisation/upload-define-helpers';
import { loadAndWait, saveAnyway } from '../migration/helpers';
import { revealSettings } from '../support/settings';

// ---- Row 6: Order view ---------------------------------------------------

// KD14, fixed in slice B1: the Order strip's thumbnails were cached by page and tile number (stepThumb), so a tile
// given another picture kept showing the old one. They are found by what they show now.
test('a picture replaced in the Define view reaches the Order thumbnail', {
    tag: ['@KD14', '@C06'],
}, async ({ page }) => {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, [0, 1]);
    expect(colourDistance(await thumbCentre(stripItems(page).nth(0)), CUSTOM1_PINK)).toBeGreaterThan(40);
    await backToDefine(page);
    await replacePicture(page, 0, 'pictures/custom-1.png');
    await openOrder(page);
    expect(colourDistance(await thumbCentre(stripItems(page).nth(0)), CUSTOM1_PINK), 'step 1 thumbnail against the new picture')
        .toBeLessThanOrEqual(3);
});

// KD14, fixed in slice B1: a moved or resized tile kept its old thumbnail for the same reason; its new box is a new key.
test('a tile moved or resized in the Define view gets a fresh Order thumbnail', {
    tag: ['@KD14', '@C06'],
}, async ({ page }) => {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, [0, 1]);
    const before = await stripThumbs(page);
    await backToDefine(page);
    const [t1, t2] = (await hook(page, 'getPages'))[0].tiles;
    // Tile 2: select it, then drag its bottom-right corner to its centre.
    await defineClick(page, t2.x + t2.width / 2, t2.y + t2.height / 2);
    await defineDrag(page, { x: t2.x + t2.width, y: t2.y + t2.height }, { x: t2.x + t2.width / 2, y: t2.y + t2.height / 2 });
    // Tile 1: drag it right by half its width.
    await defineDrag(page, { x: t1.x + t1.width / 2, y: t1.y + t1.height / 2 }, { x: t1.x + t1.width, y: t1.y + t1.height / 2 });
    const [m1, m2] = (await hook(page, 'getPages'))[0].tiles;
    expect(m1.x).toBeGreaterThan(t1.x + 20);
    expect(m2).toMatchObject({ x: t2.x, y: t2.y });
    expect(m2.width).toBeLessThan(t2.width - 20);
    await openOrder(page);
    const after = await stripThumbs(page);
    expect({ moved: after[0] !== before[0], resized: after[1] !== before[1] }).toEqual({ moved: true, resized: true });
});

// ---- Row 7: round loop ---------------------------------------------------

// KD15, fixed (pending release) in B3: Auto removed the page's steps without moving the round loop, then shifted it by
// the steps it added, so the loop ended past the end of the order. pruneGlobalSequence now moves the loop with its
// steps, and clears it when its first or last step goes.
test('after Auto, the round loop stays inside the order', {
    tag: ['@KD15', '@C07'],
}, async ({ page }) => {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    await markOrderLoop(page, 1, 3);
    expect(await loopBounds(page)).toEqual([1, 3]);
    await page.locator('#btn-auto-order').click();
    const steps = (await hook(page, 'getOrder')).steps.length;
    expect(steps).toBe(16);
    expect(Math.max(...(await loopBounds(page))), 'last loop position').toBeLessThan(steps);
});

// KD16, fixed (pending release) in B3: Clear (page) removed the page's steps and kept a loop on them.
// pruneGlobalSequence clears a loop whose first or last step it removes.
test('Clear (page) clears a round loop whose steps it removed', {
    tag: ['@KD16', '@C07'],
}, async ({ page }) => {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    await markOrderLoop(page, 1, 3);
    expect(await loopBounds(page)).toEqual([1, 3]);
    await page.locator('#btn-reset-order').click();
    await confirmModal(page).button('Clear this page').click();
    expect((await hook(page, 'getOrder')).steps).toEqual([]);
    expect(await loopBounds(page)).toEqual([-1, -1]);
});

test.fail('the Sync nav-strip loop marks follow a start-only mark and Clear', {
    tag: ['@known-defect', '@KD17', '@C07'],
    annotation: {
        type: 'known-defect',
        description: 'In the Sync view the nav strip\'s loop marks are not redrawn when only a loop start is set, or when Clear removes the loop, so the old marks stay. updateRoundUI (index.tsx 4925) returns before its call to updateNavStripRoundMarks (index.tsx 4934) while the start or the end is unset; setRoundMarker (index.tsx 4903) and the Clear handler (index.tsx 918) rely on it. Found in Release 0.',
    },
}, async ({ page }) => {
    await timedProject(page);
    // Tile 1 is selected: loop from tile 1 to tile 3.
    await page.keyboard.press('[');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(']');
    expect(await loopBounds(page)).toEqual([0, 2]);
    expect(await loopClasses(navItems(page))).toEqual(['loop-start', 'loop-mid', 'loop-end', '']);
    // A new start on tile 4 clears the end.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('[');
    expect(await loopBounds(page)).toEqual([3, -1]);
    const afterStart = await loopClasses(navItems(page));
    await page.locator('#btn-round-clear').click();
    expect(await loopBounds(page)).toEqual([-1, -1]);
    const afterClear = await loopClasses(navItems(page));
    expect({ afterStart, afterClear }).toEqual({ afterStart: ['', '', '', 'loop-start'], afterClear: ['', '', '', ''] });
});

// ---- Row 7: a canon's marks after the order is edited (KD71) ---------------

// KD71, found checking the owner's review of rounds after editing, 19 December, and fixed (pending release): a canon's
// entries, phrases and ending loop are places in the song's list of tiles, and no edit of the order moved them, so a step
// removed, added or moved before a mark put the mark on another tile, and a mark whose own step was removed landed on the
// step that took its place, with nothing said. Each edit now takes every mark with its tile (src/project/marks.ts),
// clears one whose tile has gone or that the edit leaves out of order, and says so in the note under the app bar.

/** The note under the app bar of what an edit cleared: its words, '' when it has none, and whether it is in sight. */
async function marksNote(page: Page) {
    return {
        text: (await page.locator('#marks-note-text').textContent()) ?? '',
        shown: await page.locator('#btn-marks-note-close').isVisible(),
    };
}

/**
 * The step each of the canon's marks is on, by the step's id, for the voices in use: 'first' for a phrase that starts on
 * the first tile, 'end' for one that runs to the end, and null for a mark that is not set.
 */
async function canonMarkSteps(page: Page) {
    const steps = (await hook(page, 'getIds')).steps;
    const c = await hook(page, 'getCanon');
    const at = (i: number) => (i < 0 ? null : steps[i] ?? `past the end (${i})`);
    const followers = c.voices - 1;
    return {
        entries: c.entries.slice(0, followers).map(at),
        phrases: c.starts.slice(0, followers).map((s, v) => [s > 0 ? at(s) : 'first', c.ends[v] < 0 ? 'end' : at(c.ends[v])]),
        loop: [at(c.loopStart), at(c.loopEnd)],
    };
}

/** From the Result view back to the Order view, by the stepper. */
async function backToOrder(page: Page): Promise<void> {
    await page.locator('#progress-stepper .stepper-step[data-step-view="order-view"]').click();
    await orderReady(page);
}

/** Order -> Result, through the Sync view. */
async function orderToResult(page: Page): Promise<void> {
    await finishOrder(page);
    await toResult(page);
}

// The canon fixture: three voices, coming in on steps 5 and 9; voice 3 sings steps 3 to 12; the voices repeat steps 13 to
// 16 at the end. Step n is o<n> until the order is edited.
const CANON_MARKS = { entries: ['o5', 'o9'], phrases: [['first', 'end'], ['o3', 'o12']], loop: ['o13', 'o16'] };

test('a canon\'s entries, phrases and ending loop stay on their steps when steps before them are removed, added or moved', {
    tag: ['@KD71', '@C06', '@C10'],
}, async ({ page }) => {
    await buildProject(page, 'canon');
    expect(await canonMarkSteps(page)).toEqual(CANON_MARKS);
    await backToOrder(page);
    const items = stripItems(page);
    // Remove step 2; add a step in front of step 1 (tile 1 again); move step 4 past step 5, voice 2's entry; and move
    // step 14 in front of step 13, where the ending loop starts.
    await stripButton(items.nth(1), '×').click();
    await stripButton(items.nth(0), '＋').click();
    await tapTile(page, 0);
    await expect(items).toHaveCount(16);
    await stripButton(items.nth(3), '›').click();
    await stripButton(items.nth(13), '‹').click();
    expect((await hook(page, 'getIds')).steps.slice(0, 5)).toEqual(['o17', 'o1', 'o3', 'o5', 'o4']);
    expect(await canonMarkSteps(page), 'in the Order view').toEqual(CANON_MARKS);
    expect(await marksNote(page), 'nothing was cleared, so nothing is said').toEqual({ text: '', shown: false });
    await orderToResult(page);
    expect(await canonMarkSteps(page), 'back in the Result view').toEqual(CANON_MARKS);
});

test('removing the step a voice comes in on clears that voice\'s entry, and the note and the canon settings say so', {
    tag: ['@KD71', '@C06', '@C10'],
}, async ({ page }) => {
    await buildProject(page, 'canon');
    await backToOrder(page);
    // Step 9: voice 3's entry.
    await stripButton(stripItems(page).nth(8), '×').click();
    await expect.poll(() => marksNote(page)).toEqual({
        text: 'Voice 3\'s entry was cleared: its tile was removed. Voice 3 is left out of the canon until you pick its entry again. Undo puts back what was cleared.',
        shown: true,
    });
    await orderToResult(page);
    expect((await canonMarkSteps(page)).entries).toEqual(['o5', null]);
    await expect(page.locator('#canon-status')).toContainText('Voice 3 has no entry: choose Voice 3, then tap its tile in “Comes in at”. Until then it is left out of the preview and the video');
    await expect(page.locator('#canon-voice-buttons button')).toHaveText(['Voice 2', 'Voice 3 · no entry']);
    // The note stays until it is closed.
    await page.locator('#btn-marks-note-close').click();
    expect(await marksNote(page)).toEqual({ text: '', shown: false });
});

test('a phrase or an ending loop whose step is removed is cleared, and a move that puts a voice out of singing order clears its entry', {
    tag: ['@KD71', '@C06', '@C10'],
}, async ({ page }) => {
    await buildProject(page, 'canon');
    await backToOrder(page);
    const items = stripItems(page);
    // Step 12, where voice 3's phrase ends, and step 16, where the ending loop ends.
    await stripButton(items.nth(15), '×').click();
    await expect.poll(async () => (await marksNote(page)).text).toBe('The canon\'s ending loop was cleared: its first or last tile was removed. Undo puts back what was cleared.');
    await stripButton(items.nth(11), '×').click();
    await expect.poll(async () => (await marksNote(page)).text).toBe('Voice 3\'s phrase was cleared, so it sings the whole line: its first or last tile was removed. Undo puts back what was cleared.');
    // Step 5, voice 2's entry, moved one place at a time to just after step 9, voice 3's entry: the last move is the one
    // that takes it past.
    for (const at of [4, 5, 6, 7]) await stripButton(items.nth(at), '›').click();
    expect((await hook(page, 'getIds')).steps.slice(3, 9)).toEqual(['o4', 'o6', 'o7', 'o8', 'o9', 'o5']);
    await expect.poll(async () => (await marksNote(page)).text).toBe('Voice 2\'s entry was cleared: its tile is now out of singing order. Voice 2 is left out of the canon until you pick its entry again. Undo puts back what was cleared.');
    await orderToResult(page);
    // Voice 3 sings the whole line again, there is no ending loop, and voice 2 waits for an entry, which voice 3 keeps.
    expect(await canonMarkSteps(page)).toEqual({ entries: [null, 'o9'], phrases: [['first', 'end'], ['first', 'end']], loop: [null, null] });
    // So the preview button goes to voice 3 coming in, and keeps its icon.
    const preview = page.locator('#btn-canon-preview-entry');
    await expect(preview).toHaveText('Preview voice 3 coming in');
    await expect(preview).toHaveAttribute('title', 'Jump the preview to just before voice 3 comes in');
    await expect(preview).toBeEnabled();
    await expect(preview.locator('svg')).toHaveCount(1);
});

test('with no following voice coming in, the preview button can\'t be pressed, and a video\'s export names the voices it leaves out and goes back to the first', {
    tag: ['@KD71', '@C06', '@C10', '@C11'],
}, async ({ page }) => {
    await buildProject(page, 'canon');
    await backToOrder(page);
    // Moves, which leave no gap in the timings, so the export warns of the canon alone. Step 9, voice 3's entry, one
    // place at a time to before step 5, voice 2's: out of singing order. Then step 5 to the front, where the leader starts.
    const items = stripItems(page);
    for (const at of [8, 7, 6, 5]) await stripButton(items.nth(at), '‹').click();
    await expect.poll(async () => (await marksNote(page)).text).toBe('Voice 3\'s entry was cleared: its tile is now out of singing order. Voice 3 is left out of the canon until you pick its entry again. Undo puts back what was cleared.');
    for (const at of [5, 4, 3, 2, 1]) await stripButton(items.nth(at), '‹').click();
    await expect.poll(async () => (await marksNote(page)).text).toBe('Voice 2\'s entry was cleared: its tile is now the first, where the leader starts. Voice 2 is left out of the canon until you pick its entry again. Undo puts back what was cleared.');
    expect((await hook(page, 'getIds')).steps.slice(0, 6)).toEqual(['o5', 'o1', 'o2', 'o3', 'o4', 'o9']);
    await orderToResult(page);
    expect((await canonMarkSteps(page)).entries).toEqual([null, null]);
    await expect(page.locator('#canon-voice-buttons button')).toHaveText(['Voice 2 · no entry', 'Voice 3 · no entry']);
    await expect(page.locator('#btn-canon-preview-entry')).toBeDisabled();
    await expect(page.locator('#canon-loop-status')).toContainText('Then Voice 1 sings tiles');
    expect((await bandsAt(page, 405 / FPS)).voices, 'no voice comes in, so no bands: the conveyor alone').toEqual([]);

    await page.locator('#download-full-mix').click();
    const warning = page.locator('body > .warning-modal-overlay');
    await expect(warning.locator('.warning-modal-title')).toHaveText('⚠️ Export Warning: Canon voices have no entry');
    await expect(warning.locator('.warning-modal-body > p')).toHaveText(['Voice 2 and Voice 3 of the canon have no entry, so the video leaves them out.']);
    await expect(warning.locator('.warning-issue-item')).toHaveText([2, 3].map((n) =>
        `🎯 Voice ${n} (No entry): choose Voice ${n} in the Canon settings, then tap its tile in “Comes in at”.`));
    // Go Back & Fix: the Canon settings, with voice 2 chosen; its tile tapped, it comes in again.
    await warning.locator('.warning-modal-buttons button', { hasText: 'Go Back & Fix' }).click();
    await expect(warning).toHaveCount(0);
    await expect(page.locator('#drawer-canon')).toHaveJSProperty('open', true);
    await expect(page.locator('#canon-voice-buttons button[aria-pressed="true"]')).toHaveText('Voice 2 · no entry');
    // The keyboard lands on the voice chosen, beside the tiles that set its entry (KD51).
    await expect(page.locator('#canon-voice-buttons button[aria-pressed="true"]')).toBeFocused();
    await page.locator('#canon-pick-strip .trigger-tile').nth((await hook(page, 'getIds')).steps.indexOf('o6')).click();
    expect((await canonMarkSteps(page)).entries).toEqual(['o6', null]);
    await expect(page.locator('#canon-voice-buttons button')).toHaveText(['Voice 2', 'Voice 3 · no entry']);
    await expect(page.locator('#btn-canon-preview-entry')).toBeEnabled();
    await expect(page.locator('#btn-canon-preview-entry')).toHaveText('Preview voice 2 coming in');
});

test('with an order drawn, tiles deleted in the Define view take their steps\' marks with them, and Undo puts back what was cleared', {
    tag: ['@KD71', '@C05', '@C10', '@C13'],
}, async ({ page }) => {
    await buildProject(page, 'canon');
    expect((await hook(page, 'getOrder')).steps.length, 'an order is drawn').toBe(16);
    // Tile 2, before every mark, and tile 9, where voice 3 comes in: each played once, at steps 2 and 9.
    await page.locator('#progress-stepper .stepper-step[data-step-view="define-symbols-view"]').click();
    await defineReady(page);
    await clickTile(page, 1);
    await clickTile(page, 8, ['Shift']);
    await deleteButton(page).click();
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(14);
    await expect.poll(() => marksNote(page)).toEqual({
        text: 'Voice 3\'s entry was cleared: its tile was removed. Voice 3 is left out of the canon until you pick its entry again. Undo puts back what was cleared.',
        shown: true,
    });
    expect(await canonMarkSteps(page)).toEqual({ ...CANON_MARKS, entries: ['o5', null] });
    await page.locator('#btn-global-undo').click();
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(16);
    expect(await canonMarkSteps(page), 'after Undo').toEqual(CANON_MARKS);
    expect(await marksNote(page), 'Undo takes the note away').toEqual({ text: '', shown: false });
});

// ---- With no order drawn, a tile deleted in the Define view (KD74) ----------

// KD74, found while fixing KD71, 19 December, and fixed (pending release): in a song with no order drawn, the round loop
// and the canon's marks are places in the song's list of tiles, which Finish and a saved file build again from the tiles
// left, and every mark stayed at its old place: a tile deleted in the Define view moved each mark after it onto the next
// tile, one on the tile itself onto the tile after it, and one on the last tile past the end, with nothing said. Finish
// and a saved file now take each mark to its tile's place in the list built again, and clear one whose tile was deleted.

interface MarkPlaces {
    round: { start: number; end: number };
    canon: { voices: number; entries: number[]; starts: number[]; ends: number[]; loopStart: number; loopEnd: number };
}

/**
 * The tile each of the round's and the canon's marks is on, given the tile at each place of the song's list: the round
 * loop, then the voices in use as canonMarkSteps gives them.
 */
function marksByTile({ round, canon: c }: MarkPlaces, tileAt: (i: number) => string | undefined) {
    const at = (i: number) => (i < 0 ? null : tileAt(i) ?? `past the end (${i})`);
    const followers = c.voices - 1;
    return {
        round: [at(round.start), at(round.end)],
        entries: c.entries.slice(0, followers).map(at),
        phrases: c.starts.slice(0, followers).map((s, v) => [s > 0 ? at(s) : 'first', c.ends[v] < 0 ? 'end' : at(c.ends[v])]),
        loop: [at(c.loopStart), at(c.loopEnd)],
    };
}

/** The marks in the open project, by the id of the tile each place of the song's list shows (found by its page and place). */
async function liveMarks(page: Page) {
    const [sources, pages, ids, round, canon] = await Promise.all([
        hook(page, 'getFlatSources'), hook(page, 'getPages'), hook(page, 'getIds'), hook(page, 'getRound'), hook(page, 'getCanon'),
    ]);
    const tileAt = (i: number) => {
        const s = sources[i];
        if (!s) return undefined;
        const t = pages[s.page].tiles.findIndex((tile) => tile.x === s.x && tile.y === s.y);
        return t < 0 ? `a deleted tile (${i})` : ids.tiles[s.page][t];
    };
    return marksByTile({ round, canon }, tileAt);
}

/** The marks a saved file holds, by the id of the tile at each place of the order it writes (every tile when it writes none). */
function savedMarks(saved: any) {
    const steps: { page: number; sym: number }[] = saved.globalSequence.length
        ? saved.globalSequence
        : saved.pages.flatMap((p: any, pg: number) => p.symbols.map((_: unknown, sym: number) => ({ page: pg, sym })));
    const s = saved.styleConfig;
    return marksByTile({
        round: saved.round,
        canon: { voices: s.canonVoices, entries: s.canonEntries, starts: s.canonStarts, ends: s.canonEnds, loopStart: s.canonLoopStart, loopEnd: s.canonLoopEnd },
    }, (i) => (steps[i] ? saved.pages[steps[i].page].symbols[steps[i].sym].id : undefined));
}

test('with no order drawn, tiles deleted in the Define view take no mark off its tile, and the mark on a deleted tile is cleared', {
    tag: ['@KD74', '@C05', '@C10', '@C12'],
}, async ({ page }) => {
    // The canon fixture with no order drawn, and a round loop on tiles 10 to 12 as well.
    await buildProject(page, {
        ...loadSpec('canon'), order: [], stages: undefined,
        round: { voices: 2, gapSec: 5, countdown: false, countInBeats: 4, from: 10, to: 12 },
    });
    expect((await hook(page, 'getOrder')).steps, 'no order drawn').toEqual([]);
    const tile = (await hook(page, 'getIds')).tiles[0];
    const t = (n: number) => tile[n - 1];
    expect(await liveMarks(page), 'as built').toEqual({
        round: [t(10), t(12)], entries: [t(5), t(9)], phrases: [['first', 'end'], [t(3), t(12)]], loop: [t(13), t(16)],
    });

    // Delete tile 2, before every mark, and tile 9, where voice 3 comes in.
    await page.locator('#progress-stepper .stepper-step[data-step-view="define-symbols-view"]').click();
    await defineReady(page);
    await clickTile(page, 1);
    await clickTile(page, 8, ['Shift']);
    await deleteButton(page).click();
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(14);
    const kept = { round: [t(10), t(12)], entries: [t(5), null], phrases: [['first', 'end'], [t(3), t(12)]], loop: [t(13), t(16)] };

    const saved = await saveAnyway(page);
    expect(savedMarks(saved), 'in the saved file').toEqual(kept);

    await openOrder(page);
    await page.locator('#btn-finish-order').click();
    await confirmModal(page).button('Rebuild & discard timings').click();
    await syncReady(page);
    expect(await liveMarks(page), 'after Finish').toEqual(kept);
    expect(await marksNote(page), 'Finish says what it cleared').toEqual({
        text: 'Voice 3\'s entry was cleared: its tile was removed. Voice 3 is left out of the canon until you pick its entry again. Undo puts back what was cleared.',
        shown: true,
    });

    await loadAndWait(page, JSON.stringify(saved));
    expect(await liveMarks(page), 'reopened').toEqual(kept);
    expect(await marksNote(page), 'a project opened starts with no note').toEqual({ text: '', shown: false });
});

// ---- The owner's round trip with four voices (KD71) ----------------------

// The owner's review of 18 December: "Delete the entry cue, shorten the sequence, undo, reopen, then export. The app
// should keep a valid loop or explicitly clear it, never silently start the second voice in the wrong place. Bundle this
// with the four-voice lane and unison checks."

/** A number from the app's own canon arithmetic (window.__canonProbe, index.tsx). */
function probe(page: Page, name: string, ...args: number[]): Promise<number> {
    return page.evaluate(([n, a]) => Number((window as any).__canonProbe[n as string](...(a as number[]))), [name, args] as const);
}

/**
 * The canon's bands in the frame at t, top to bottom: the voice each is for (the frame's own notes name each voice
 * given one), and the tile each highlights in a 1280 x 720 frame, the one drawn nearest the band's middle (null: none).
 */
async function bandsAt(page: Page, t: number): Promise<{ voices: number[]; tiles: (number | null)[] }> {
    const [{ notes }] = await hook(page, 'frameFingerprints', [t]);
    const voices = [...new Set([...notes.matchAll(/\b(?:voice|count|waiting) (\d)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
    const height = 720, width = 1280, band = height / Math.max(1, voices.length);
    await hook(page, 'logTileDraws', true);
    let draws: PictureDraw[] = [];
    try { await hook(page, 'frameAtSize', t, height); } finally { draws = await hook(page, 'logTileDraws', false); }
    const best: { tile: number; off: number }[] = [];
    for (const d of draws.filter((x) => x.kind === 'tile' && x.frame[1] === height)) {
        const b = Math.floor((d.at[1] + d.drawn[1] / 2) / band);
        const off = Math.abs(d.at[0] + d.drawn[0] / 2 - width / 2);
        if (!best[b] || off < best[b].off) best[b] = { tile: d.tile, off };
    }
    return { voices, tiles: voices.map((_, b) => best[b]?.tile ?? null) };
}

/** The bands the canon's arithmetic says the frame at t has: one for each of `voices`, on the tile it sings. */
async function singingAt(page: Page, t: number, voices: number[]) {
    return { voices, tiles: await Promise.all(voices.map((v) => probe(page, 'voiceTileAt', v, t))) };
}

/** Through the unison pass, every band is on the tile the leader sings. */
async function expectUnison(page: Page, voices: number[]) {
    const c = await hook(page, 'getCanon');
    const timings = await hook(page, 'getTimings');
    const loopSec = timings.slice(c.loopStart, c.loopEnd + 1).reduce((s: number, x: { start: number; end: number }) => s + (x.end - x.start), 0);
    const start = await probe(page, 'unisonStart');
    for (const share of [0.1, 0.5, 0.9]) {
        const t = start + share * loopSec;
        const tile = await probe(page, 'voiceTileAt', 0, t);
        expect(await bandsAt(page, t), `${share * 100}% into the unison pass (${t.toFixed(2)} s)`).toEqual({ voices, tiles: voices.map(() => tile) });
    }
}

test('the owner\'s round trip: an entry cue deleted, the order shortened, undo, reopen and export keep each mark on its tile or clear it and say so', {
    tag: ['@KD71', '@C06', '@C10', '@C12', '@C13'],
}, async ({ page }) => {
    test.setTimeout(300_000);
    await buildProject(page, 'canon');
    await segButton(page, 'canonVoices', 4).click();
    const FOUR = { entries: ['o5', 'o9', 'o10'], phrases: [['first', 'end'], ['o3', 'o12'], ['first', 'end']], loop: ['o13', 'o16'] };
    expect(await canonMarkSteps(page), 'four voices, voice 4 coming in on step 10').toEqual(FOUR);
    // 13.5 s: the leader on step 12 (tile n sings from n + 1 s), and every voice singing.
    const T = 405 / FPS;
    expect(await bandsAt(page, T), 'four bands').toEqual(await singingAt(page, T, [0, 1, 2, 3]));
    await expectUnison(page, [0, 1, 2, 3]);
    const entry2 = await probe(page, 'entryTime', 1);

    // 1. The entry cue: step 9, where voice 3 comes in.
    await backToOrder(page);
    const items = stripItems(page);
    await stripButton(items.nth(8), '×').click();
    await expect.poll(async () => (await marksNote(page)).text).toBe('Voice 3\'s entry was cleared: its tile was removed. Voice 3 is left out of the canon until you pick its entry again. Undo puts back what was cleared.');
    // 2. Shorter: step 2, before every mark, and the last step, 16, where the ending loop ends.
    await stripButton(items.nth(1), '×').click();
    await stripButton(items.nth(13), '×').click();
    await expect.poll(async () => (await marksNote(page)).text).toBe('The canon\'s ending loop was cleared: its first or last tile was removed. Undo puts back what was cleared.');
    expect(await canonMarkSteps(page)).toEqual({ ...FOUR, entries: ['o5', null, 'o10'], loop: [null, null] });
    expect(await probe(page, 'entryTime', 1), 'voice 2 still comes in as the leader reaches step 5').toBe(entry2);
    // 3. Undo: the last step and the ending loop come back. Step 2 stays out, and voice 3 has no entry.
    await page.locator('#btn-global-undo').click();
    await expect.poll(async () => (await hook(page, 'getIds')).steps.length).toBe(14);
    const kept = { ...FOUR, entries: ['o5', null, 'o10'] };
    expect(await canonMarkSteps(page), 'after Undo').toEqual(kept);
    expect(await marksNote(page), 'Undo takes the note away').toEqual({ text: '', shown: false });

    // The video: voice 3 has no band, and the others close up and finish in unison.
    await orderToResult(page);
    await expect(page.locator('#canon-voice-buttons button')).toHaveText(['Voice 2', 'Voice 3 · no entry', 'Voice 4']);
    expect(await bandsAt(page, T), 'three bands').toEqual(await singingAt(page, T, [0, 1, 3]));
    await expectUnison(page, [0, 1, 3]);

    // 4. Reopen. Save warns of the gaps the two removed steps left in the timings, as it always has, and not of voice 3:
    // a project file is not a video. The file keeps voice 3's empty entry, and the project opens as it was saved.
    const warning = page.locator('body > .warning-modal-overlay');
    const saved = await captureDownload(page, async () => {
        await page.locator('#btn-global-save').click();
        await expect(warning.locator('.warning-modal-title')).toHaveText('⚠️ Export Warning: Sync Issues Detected');
        await expect(warning.locator('.warning-issue-item')).toHaveCount(2);
        await expect(warning.locator('.warning-modal-body')).not.toContainText('canon');
        await warning.locator('.warning-modal-buttons button', { hasText: 'Export Anyway' }).click();
    });
    const text = saved.buffer.toString('utf8');
    expect(JSON.parse(text).styleConfig.canonEntries[1], 'voice 3\'s entry in the file').toBe(-1);
    await loadAndWait(page, text);
    await revealSettings(page);
    expect(await canonMarkSteps(page), 'reopened').toEqual(kept);
    await expect(page.locator('#canon-voice-buttons button')).toHaveText(['Voice 2', 'Voice 3 · no entry', 'Voice 4']);
    expect(await bandsAt(page, T), 'three bands, reopened').toEqual(await singingAt(page, T, [0, 1, 3]));

    // 5. Export. The Full video's warning says, with the gaps, that voice 3 is left out, and Export Anyway makes it.
    await setExportSize(page, 720);
    const three = await hook(page, 'exportFrameAt', 'single', T, 720);
    const length = await songSec(page);
    await hook(page, 'forceExportPath', 'fast');
    const video = await captureDownload(page, async () => {
        await page.locator('#download-full-mix').click();
        await expect(warning.locator('.warning-modal-title')).toHaveText('⚠️ Export Warning: Sync Issues Detected');
        await expect(warning.locator('.warning-modal-body')).toContainText('Voice 3 of the canon has no entry, so the video leaves it out.');
        await expect(warning.locator('.warning-issue-item.canon')).toHaveText(['🎯 Voice 3 (No entry): choose Voice 3 in the Canon settings, then tap its tile in “Comes in at”.']);
        await warning.locator('.warning-modal-buttons button', { hasText: 'Export Anyway' }).click();
    }, 180_000);
    await expect(page.locator('#rendering-overlay')).toBeHidden();

    // 6. In the Canon settings: voice 4's entry tapped on step 11, which leaves voice 2's alone, though voice 3 between
    // them has none; then voice 3's on step 8, and all four sing again.
    const pick = async (voice: number, step: string) => {
        await page.locator('#canon-voice-buttons button', { hasText: `Voice ${voice}` }).click();
        await page.locator('#canon-pick-strip .trigger-tile').nth((await hook(page, 'getIds')).steps.indexOf(step)).click();
    };
    await pick(4, 'o11');
    expect((await canonMarkSteps(page)).entries).toEqual(['o5', null, 'o11']);
    await pick(3, 'o8');
    expect(await canonMarkSteps(page)).toEqual({ ...FOUR, entries: ['o5', 'o8', 'o11'] });
    await expect(page.locator('#canon-voice-buttons button')).toHaveText(['Voice 2', 'Voice 3', 'Voice 4']);
    expect(await bandsAt(page, T), 'four bands again').toEqual(await singingAt(page, T, [0, 1, 2, 3]));
    await expectUnison(page, [0, 1, 2, 3]);
    const four = await hook(page, 'exportFrameAt', 'single', T, 720);

    // The video made at step 5 is the canon without voice 3: its frame at 13.5 s is the one drawn with three bands, and
    // clearly not the one drawn with four.
    const a = await analyseVideo(page, video.buffer, [{ frame: 405, png: three }, { frame: 405, png: four }]);
    expect(Math.abs(a.video.frames - frameCount(length)), `frames: ${a.video.frames}`).toBeLessThanOrEqual(1);
    expect(a.psnr[0], 'the three-band frame').toBeGreaterThanOrEqual(30);
    expect(a.psnr[0] - a.psnr[1], 'nearer three bands than four').toBeGreaterThan(3);
});

test('a voice with no entry changes nothing in the canon\'s timings: the ending and the video\'s length are as with that voice not in use', {
    tag: ['@KD71', '@C06', '@C10'],
}, async ({ page }) => {
    // Voice 3 sings from step 4 to the end. With its entry cleared, the canon's arithmetic would put it 3 steps ahead of
    // the leader, and repeating the ending loop to catch up would end it a step after everyone else, were it not left out.
    const spec = loadSpec('canon');
    await buildProject(page, { ...spec, canon: { ...spec.canon!, phrases: { starts: [1, 4], ends: [null, null] } } });
    await backToOrder(page);
    await stripButton(stripItems(page).nth(8), '×').click();   // step 9, where voice 3 comes in
    await expect.poll(async () => (await marksNote(page)).text).toContain('Voice 3\'s entry was cleared: its tile was removed.');
    await orderToResult(page);
    expect(await canonMarkSteps(page)).toEqual({ entries: ['o5', null], phrases: [['first', 'end'], ['o4', 'end']], loop: ['o13', 'o16'] });
    const timing = async () => ({
        unisonStart: await probe(page, 'unisonStart'),
        ends: [await probe(page, 'voiceEnd', 0), await probe(page, 'voiceEnd', 1)],
        length: await probe(page, 'timelineDuration'),
    });
    const unison = page.locator('#style-canon-unison');
    // Finishing in unison: the leader's line ends at 18 s and the 4 s ending loop is sung once (voice 2 is 4 steps
    // behind), so the voices meet at 22 s and end at 26 s; the video runs 1.5 s past.
    await expect(unison).toBeChecked();
    const together = await timing();
    expect(together).toEqual({ unisonStart: 22, ends: [26, 26], length: 27.5 });
    // Each voice on its own: voice 2 catches up through its own line, ending at 22 s.
    await unison.uncheck();
    const apart = await timing();
    expect(apart.length).toBe(23.5);
    // Voice 3 not in use: the same timings, with and without the unison finish.
    await segButton(page, 'canonVoices', 2).click();
    expect(await timing(), 'two voices, each on its own').toEqual(apart);
    await unison.check();
    expect(await timing(), 'two voices, in unison').toEqual(together);
});

// Fixed (pending release): with no following voice in, the preview draws the leader's own lane through its ending, so
// the loop is seen rather than the last tile held. A video now keeps that ending too: it runs a second and a half past
// it (the owner, 22 December 2026: "Retain the complete leader's ending loop"). As Release 0 recorded it (C11), the
// leader's ending did not count, and a video stopped a second and a half past the line, before the ending was sung.
test('with no voice left to come in, the leader still sings its ending loop, and the preview shows it', {
    tag: ['@KD86', '@C10'],
}, async ({ page }) => {
    // Two voices; voice 2 comes in on step 5, and that step is removed, so only the leader sings. Its ending loop (steps
    // 13 to 16) is still sung after its line: once more to finish in unison, or as many times as the repeats say.
    const spec = loadSpec('canon');
    await buildProject(page, { ...spec, canon: { ...spec.canon!, voices: 2, entries: [5], phrases: undefined } });
    await backToOrder(page);
    await stripButton(stripItems(page).nth(4), '×').click();
    await expect.poll(async () => (await marksNote(page)).text).toContain('Voice 2\'s entry was cleared: its tile was removed.');
    await orderToResult(page);
    expect((await canonMarkSteps(page)).entries).toEqual([null]);
    const { loopStart, loopEnd } = await hook(page, 'getCanon');

    const ending = async (what: string, expected: { lead: number; leader: number }) => {
        const got = { lead: await probe(page, 'leadEnd'), leader: await probe(page, 'voiceEnd', 0) };
        expect(got, `${what}: the leader's line, then its ending`).toEqual(expected);
        // The tiles' timeline, which sets a video's length when its song ends sooner, runs 1.5 s past the leader's
        // ending (C11): the whole of it is in the video.
        expect(await probe(page, 'timelineDuration'), `${what}: the timeline`).toBe(expected.leader + 1.5);
        // Before the ending, the conveyor; through it, the leader's lane, on the tile of the ending loop it is singing.
        expect((await bandsAt(page, expected.lead - 1)).voices, `${what}: the frame before the ending`).toEqual([]);
        for (const t of [expected.lead + 1, expected.leader - 1]) {
            const tile = await probe(page, 'voiceTileAt', 0, t);
            expect(tile >= loopStart && tile <= loopEnd, `${what}: at ${t} s the leader sings tile ${tile}, in the ending loop`).toBe(true);
            expect(await bandsAt(page, t), `${what}: the frame at ${t} s`).toEqual(await singingAt(page, t, [0]));
        }
    };
    await expect(page.locator('#style-canon-unison')).toBeChecked();
    await ending('finishing in unison', { lead: 18, leader: 22 });
    await page.locator('#style-canon-unison').uncheck();
    await segButton(page, 'canonLoopRepeats', 2).click();
    await ending('the ending loop twice', { lead: 18, leader: 26 });
    // With no ending (the repeats worked out for no other voice, and no unison pass), the line is all the leader sings:
    // after it, the conveyor holds its last tile, as it always did.
    await segButton(page, 'canonLoopRepeats', 0).click();
    expect({ lead: await probe(page, 'leadEnd'), leader: await probe(page, 'voiceEnd', 0) }, 'no ending').toEqual({ lead: 18, leader: 18 });
    expect(await probe(page, 'timelineDuration'), 'no ending: the timeline runs 1.5 s past the line').toBe(19.5);
    expect((await bandsAt(page, 18.5)).voices, 'no ending: the frame after the line').toEqual([]);
});

// ---- Row 8: Sync -----------------------------------------------------------

// KD18, fixed (pending release) in B3: Enter and Space reached the Sync view's key handler behind an open dialog, which
// started a recording that wiped the timings. The window key handler now leaves every key to an open dialog, and Enter
// and Space to a focused control.
test('Enter and Space in the Reset Recording confirmation leave the timings untouched', {
    tag: ['@KD18', '@C08'],
}, async ({ page }) => {
    await timedProject(page);
    const modal = confirmModal(page);
    // Cancel has the focus, so the key should press Cancel and close the dialog.
    const kept = { asked: 1, open: 0, recording: false, timings: SONG8_TIMINGS };
    /** Open the confirmation (Cancel has the focus), press a key, then close whatever is still open. */
    const pressInConfirm = async (key: 'Enter' | 'Space') => {
        await page.locator('#reset-sync-button').click();
        const asked = await modal.overlay.count();
        await page.keyboard.press(key);
        await settleSync(page);
        const open = await modal.overlay.count();
        const state = await syncState(page);
        if (open) await page.keyboard.press('Escape');
        await expect(modal.overlay).toHaveCount(0);
        return { asked, open, ...state };
    };
    const enter = await pressInConfirm('Enter');
    const space = await pressInConfirm('Space');
    expect({ enter, space }).toEqual({ enter: kept, space: kept });
});

// KD19, fixed (pending release) in B3: a press after a finished recording started a new one and cleared every timing
// without asking. It now asks, and once a new recording has ended, Undo brings the old timings back.
test('a press after a finished recording asks before wiping the timings', {
    tag: ['@KD19', '@C08'],
}, async ({ page }) => {
    await timedProject(page);
    await expect(page.locator('#record-tap-button')).toHaveText('RE-RECORD SYNC');
    await page.locator('#record-tap-button').click();
    await settleSync(page);
    expect({ asked: await confirmModal(page).overlay.count(), ...(await syncState(page)) })
        .toEqual({ asked: 1, recording: false, timings: SONG8_TIMINGS });
});

// KD20, fixed (pending release) in B3: the record button decided from tile 1's start alone. It says RE-RECORD SYNC when
// any tile is timed (hasRecordedTimings).
test('with every tile timed and tile 1 at 0 s, the record button does not say START RECORDING', {
    tag: ['@KD20', '@C08'],
}, async ({ page }) => {
    await untimedSync(page);
    await startRecording(page);
    // A tap less than the 0.15 s allowance into the song stores 0.
    for (const clock of [0.1, 3, 4, 5, 6]) await tapAt(page, clock);
    expect(await syncState(page)).toEqual({ recording: false, timings: [[0, 2.85], [2.85, 3.85], [3.85, 4.85], [4.85, 5.85]] });
    expect(await page.locator('#record-tap-button').textContent()).not.toContain('START RECORDING');
});

// KD21, fixed (pending release) in B3: a nudge or a timeline drag could move a tile's start past its own end. Both now
// stop 0.01 s before it (syncStartBounds).
test('nudges and timeline drags stop a tile\'s start before its own end', {
    tag: ['@KD21', '@C08'],
}, async ({ page }) => {
    await timedProject(page);
    await expect(page.locator('#tl-selected-info')).toHaveText('Tile 1 @ 1.00s');
    // Tile 1 runs from 1.0 to 2.5 s: four +0.5 s nudges.
    for (let i = 0; i < 4; i++) await page.locator('#btn-tl-nudge-l-fwd').click();
    const nudged = (await hook(page, 'getTimings'))[0];
    // Tile 3 runs from 4.0 to 5.5 s: grab its start and drop it at 6.5 s.
    await timelineDrag(page, 4.05, 6.5);
    expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(2);
    const dragged = (await hook(page, 'getTimings'))[2];
    expect({ nudged: nudged.start < nudged.end, dragged: dragged.start < dragged.end }).toEqual({ nudged: true, dragged: true });
});

// KD22, fixed (pending release) in B3: a timeline drag could move a tile's start before the previous tile's start.
// Drags keep the bounds nudges keep.
test('a timeline drag keeps a tile\'s start at least 0.01 s after the previous start and before its own end', {
    tag: ['@KD22', '@C08'],
}, async ({ page }) => {
    await timedProject(page);
    // Tile 3 runs from 4.0 to 5.5 s and tile 2 starts at 2.5 s: drop tile 3's start at 2.0 s.
    await timelineDrag(page, 4.05, 2);
    expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(2);
    const t = await hook(page, 'getTimings');
    expect({ afterPrevious: t[2].start >= t[1].start + 0.01 - 1e-6, beforeOwnEnd: t[2].start < t[2].end })
        .toEqual({ afterPrevious: true, beforeOwnEnd: true });
});

// ---- Row 9: Stages ---------------------------------------------------------

// KD18, fixed (pending release) in B3: Enter or Space on a focused nav-strip tile did the tile's action, then reached
// the Sync view's key handler. The handler now leaves Enter and Space to a focused control.
test('Enter or Space on a focused nav-strip tile only does the tile\'s own action', {
    tag: ['@KD18', '@C09'],
}, async ({ page }) => {
    await timedProject(page);
    await stagesSwitch(page).check();
    await levelButton(page, 1).click();
    const kept = { recording: false, timings: SONG8_TIMINGS };
    expect(await syncState(page)).toEqual(kept);
    // asked: confirmations open after the key (the tile's action asks nothing).
    await navItems(page).nth(1).focus();
    await page.keyboard.press('Enter');
    await settleSync(page);
    const enter = { asked: await confirmModal(page).overlay.count(), ...(await syncState(page)) };
    await navItems(page).nth(2).focus();
    await page.keyboard.press('Space');
    await settleSync(page);
    const space = { asked: await confirmModal(page).overlay.count(), ...(await syncState(page)) };
    expect(await stagesOf(page)).toEqual([0, 1, 1, 0]);
    expect({ enter, space }).toEqual({ enter: { ...kept, asked: 0 }, space: { ...kept, asked: 0 } });
});

test.fail('the pressed stage, preview and mode buttons keep their highlight', {
    tag: ['@known-defect', '@KD23', '@C09'],
    annotation: {
        type: 'known-defect',
        description: 'The pressed stage, preview or mode button loses its highlight (the "active" class); only aria-pressed is right. The button\'s handler (armScaffoldLevel index.tsx 4392, setScaffoldPreviewLevel 4460, setScaffoldLevelMode 4438) rebuilds the group with renderScaffoldControls (index.tsx 4525), then the shared .seg-group click handler (index.tsx 1062-1068) removes "active" from the new buttons and puts it on the old, detached one. Found in Release 0.',
    },
}, async ({ page }) => {
    await untimedSync(page);
    await stagesSwitch(page).check();
    const press = async (button: Locator, group: string) => {
        await button.click();
        return { pressed: await pressed(page, group), highlighted: await highlighted(page, group) };
    };
    const level = await press(levelButton(page, 1), '#scaffold-level-buttons');
    const preview = await press(previewButton(page, 'Stage 2'), '#scaffold-preview-buttons');
    const mode = await press(modeButton(page, 'Word only'), '#scaffold-mode-buttons');
    expect([level.pressed, preview.pressed, mode.pressed]).toEqual([['1'], ['Stage 2'], ['Word only']]);
    expect({ level: level.highlighted, preview: preview.highlighted, mode: mode.highlighted })
        .toEqual({ level: ['1'], preview: ['Stage 2'], mode: ['Word only'] });
});

// KD99, fixed with the three-lane video: opening a project brought its style onto the controls only when it opened on the
// Result view, and every segmented picker, the Sync view's stage buttons among them, reads every style control.
test('a stage picked on the Sync view leaves the style of the project that opened there as it was saved', {
    tag: ['@KD99', '@C09'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    await untimedSync(page);
    const saved = await saveAnyway(page);
    const styled = (style: Record<string, unknown>, view: string) =>
        JSON.stringify({ ...saved, currentView: view, styleConfig: { ...saved.styleConfig, ...style } });
    // A is seen on the Result view, so its style is on the controls; B opens over it on the Sync view.
    const a = { presentationMode: 'spotlight', sheetMode: false, backgroundColor: '#fff4d6', nextCount: 1 };
    const b = { presentationMode: 'phraseLine', sheetMode: false, backgroundColor: '#e3f0ff', nextCount: 3 };
    // B's canon entries are kept by the loader as saved; the Result view, or a pick, makes them climb through the board's
    // four tiles (normalizeCanonEntries). Opening B, and undoing a pick, bring B's style onto the controls and leave them be.
    const entries = [1, 1, 1];
    await loadAndWait(page, styled(a, 'result-view'), { name: 'a.json' });
    expect((await hook(page, 'getView')).view).toBe('result-view');
    await loadAndWait(page, styled({ ...b, canonEntries: entries }, 'sync-view'), { name: 'b.json' });
    expect((await hook(page, 'getView')).view).toBe('sync-view');
    const style = async () => {
        const s = await hook(page, 'getStyle');
        return { presentationMode: s.presentationMode, sheetMode: s.sheetMode, backgroundColor: s.backgroundColor, nextCount: s.nextCount };
    };
    const canonEntries = async () => (await hook(page, 'getCanon')).entries;
    expect(await style(), 'B opens in its own style').toEqual(b);
    expect(await canonEntries(), 'with its canon entries as saved').toEqual(entries);
    await stagesSwitch(page).check();
    await levelButton(page, 1).click();
    await expect(page.locator('#btn-global-undo'), 'the pick is an edit').toBeEnabled();
    expect(await style(), 'and keeps it after a stage is picked').toEqual(b);
    // The pick is an undo step (KD70): Undo takes it away and brings the style it puts back onto the controls. Redo is
    // offered once the step is put back.
    await expect(page.locator('#btn-global-redo'), 'nothing to redo yet').toBeDisabled();
    await page.locator('#btn-global-undo').click();
    await expect(page.locator('#btn-global-redo'), 'the Undo is done').toBeEnabled();
    expect(await style(), 'and keeps it after the pick is undone').toEqual(b);
    expect(await canonEntries(), 'with its canon entries as they were before the pick').toEqual(entries);
});

// KD99's second route, fixed with it: an Undo put back a style without bringing it onto the controls.
test('a stage picked on the Sync view after an Undo there keeps the style the Undo put back', {
    tag: ['@KD99', '@C09'],
}, async ({ page }) => {
    test.setTimeout(120_000);
    await untimedSync(page);
    await toResult(page);
    await setMode(page, 'spotlight');
    await page.locator('#back-to-sync-from-result').click();
    expect((await hook(page, 'getView')).view).toBe('sync-view');
    await page.locator('#btn-global-undo').click();
    await expect.poll(async () => (await hook(page, 'getStyle')).presentationMode, 'the Undo takes Spotlight away').toBe('conveyor');
    await stagesSwitch(page).check();
    await levelButton(page, 1).click();
    await expect(page.locator('#btn-global-undo'), 'the pick is an edit').toBeEnabled();
    expect((await hook(page, 'getStyle')).presentationMode, 'and the pick does not put it back').toBe('conveyor');
});
