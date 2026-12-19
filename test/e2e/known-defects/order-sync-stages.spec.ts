// Known defects in rows 6-9: the Order view, the round loop, Sync and Stages.
// Each test is expected to fail: it runs the real steps, then asserts last what
// a fix must achieve. The steps before that are covered by normal tests in
// characterisation/c06-c09. A release's [fix] commit turns a test here into a
// normal test.

import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook } from '../support/app';
import { buildProject, loadSpec } from '../support/project';
import {
    backToDefine, colourDistance, confirmModal, CUSTOM1_PINK, defineClick, defineDrag, finishOrder, freshProject,
    highlighted, levelButton, loopBounds, loopClasses, markOrderLoop, modeButton, navItems, openOrder, orderReady,
    pressed, previewButton, replacePicture, settleSync, SONG8_TIMINGS, stagesOf, stagesSwitch,
    startRecording, stripButton, stripItems, stripThumbs, syncReady, syncState, tapAt, tapTile, tapTiles, thumbCentre,
    timedProject, timelineDrag, timings, untimedSync,
} from '../characterisation/c06-09-helpers';
import { toResult } from '../characterisation/c10-11-helpers';
import { clickTile, defineReady, deleteButton } from '../characterisation/upload-define-helpers';
import { loadAndWait, saveAnyway } from '../migration/helpers';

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

const KD71 = 'A canon\'s entries (canonEntries), phrases (canonStarts, canonEnds) and ending loop (canonLoopStart, '
    + 'canonLoopEnd) are places in the song\'s list of tiles, and no edit of the order moves them: pruneGlobalSequence '
    + '(index.tsx 4015), moveSequenceStep (4232), insertSequenceSteps (4325) and the Order strip\'s × (4516) move the '
    + 'round loop and nothing else. A step removed, added or moved before a mark puts the mark on another tile, and a '
    + 'mark whose own step is removed lands on the step that takes its place, with nothing said. Found checking the '
    + 'owner\'s review of rounds after editing against the code, 19 December.';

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

test.fail('a canon\'s entries, phrases and ending loop stay on their steps when steps before them are removed, added or moved', {
    tag: ['@known-defect', '@KD71', '@C06', '@C10'],
    annotation: { type: 'known-defect', description: KD71 },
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
    await orderToResult(page);
    expect(await canonMarkSteps(page), 'back in the Result view').toEqual(CANON_MARKS);
});

test.fail('removing the step a voice comes in on clears that voice\'s entry, and the canon settings say so', {
    tag: ['@known-defect', '@KD71', '@C06', '@C10'],
    annotation: { type: 'known-defect', description: KD71 },
}, async ({ page }) => {
    await buildProject(page, 'canon');
    await backToOrder(page);
    // Step 9: voice 3's entry.
    await stripButton(stripItems(page).nth(8), '×').click();
    await orderToResult(page);
    expect((await canonMarkSteps(page)).entries).toEqual(['o5', null]);
    await expect(page.locator('#canon-status')).toContainText('Voice 3 has no entry');
});

test.fail('a phrase or an ending loop whose step is removed is cleared, and a move that puts a voice out of singing order clears its entry', {
    tag: ['@known-defect', '@KD71', '@C06', '@C10'],
    annotation: { type: 'known-defect', description: KD71 },
}, async ({ page }) => {
    await buildProject(page, 'canon');
    await backToOrder(page);
    const items = stripItems(page);
    // Step 12, where voice 3's phrase ends, and step 16, where the ending loop ends.
    await stripButton(items.nth(15), '×').click();
    await stripButton(items.nth(11), '×').click();
    // Step 5, voice 2's entry, moved one place at a time to just after step 9, voice 3's entry.
    for (const at of [4, 5, 6, 7]) await stripButton(items.nth(at), '›').click();
    expect((await hook(page, 'getIds')).steps.slice(3, 9)).toEqual(['o4', 'o6', 'o7', 'o8', 'o9', 'o5']);
    await orderToResult(page);
    // Voice 3 sings the whole line again, there is no ending loop, and voice 2 waits for an entry, which voice 3 keeps.
    expect(await canonMarkSteps(page)).toEqual({ entries: [null, 'o9'], phrases: [['first', 'end'], ['first', 'end']], loop: [null, null] });
});

// ---- With no order drawn, a tile deleted in the Define view (KD74) ----------

const KD74 = 'In a song with no order drawn, the round loop (appState.round) and the canon\'s marks are places in the song\'s '
    + 'list of tiles, and that list is built again from the tiles left, by Finish (finishOrderingSymbols, index.tsx 5335) '
    + 'and by a saved file (draftFromSnapshot, src/project/state.ts 110), with every mark left at its old place: a tile '
    + 'deleted in the Define view (deleteSelectedSymbols, index.tsx 3553) moves each mark after it onto the next tile, a '
    + 'mark on the tile itself onto the tile after it, and a mark on the last tile past the end, with nothing said. Found '
    + 'while fixing KD71, 19 December.';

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

test.fail('with no order drawn, tiles deleted in the Define view take no mark off its tile, and the mark on a deleted tile is cleared', {
    tag: ['@known-defect', '@KD74', '@C05', '@C10', '@C12'],
    annotation: { type: 'known-defect', description: KD74 },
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

    await loadAndWait(page, JSON.stringify(saved));
    expect(await liveMarks(page), 'reopened').toEqual(kept);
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
