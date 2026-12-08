// Known defects in rows 6-9: the Order view, the round loop, Sync and Stages.
// Each test is expected to fail: it runs the real steps, then asserts last what
// a fix must achieve. The steps before that are covered by normal tests in
// characterisation/c06-c09. A release's [fix] commit turns a test here into a
// normal test.

import type { Locator } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook } from '../support/app';
import {
    backToDefine, colourDistance, confirmModal, CUSTOM1_PINK, defineClick, defineDrag, finishOrder, freshProject,
    highlighted, levelButton, loopBounds, loopClasses, markOrderLoop, modeButton, navItems, openOrder, orderReady,
    pressed, previewButton, recordTaps, replacePicture, settleSync, SONG8_TIMINGS, stagesOf, stagesSwitch,
    startRecording, stripItems, stripThumbs, syncState, tapAt, tapTiles, thumbCentre, timedProject, timelineDrag,
    timings, untimedSync,
} from '../characterisation/c06-09-helpers';

// ---- Row 6: Order view ---------------------------------------------------

test.fail('Finish with an unchanged order neither asks nor discards the timings', {
    tag: ['@known-defect', '@KD13', '@C06'],
    annotation: {
        type: 'known-defect',
        description: 'With timings recorded and nothing ordered (so Finish flattened every tile), Finish asks to rebuild the tiles and discard the timings although nothing has changed. The Finish click handler (index.tsx 849) goes on quietly only when flatMatchesSequence (index.tsx 3548) is true, and that is always false for an empty order (index.tsx 3550). Found in Release 0.',
    },
}, async ({ page }) => {
    await freshProject(page);
    await openOrder(page);
    await finishOrder(page);
    expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 16 });
    await recordTaps(page, Array.from({ length: 17 }, (_, k) => 0.4 + 0.4 * k));
    const recorded = await timings(page);
    expect(recorded.every(([s, e]) => e > s)).toBe(true);
    await page.locator('#back-to-order-from-sync').click();
    await orderReady(page);

    await page.locator('#btn-finish-order').click();
    const view = async () => (await hook(page, 'getView')).view;
    const asked = () => confirmModal(page).overlay.count();
    await expect.poll(async () => (await view()) === 'sync-view' || (await asked()) > 0).toBe(true);
    expect({ view: await view(), asked: await asked(), timings: await timings(page) })
        .toEqual({ view: 'sync-view', asked: 0, timings: recorded });
});

test.fail('a picture replaced in the Define view reaches the Order thumbnail', {
    tag: ['@known-defect', '@KD14', '@C06'],
    annotation: {
        type: 'known-defect',
        description: 'After Upload Image replaces a tile\'s picture in the Define view, the Order strip still shows the old picture. stepThumb (index.tsx 3477) caches each tile\'s thumbnail, and handleSymbolUpload (index.tsx 2798; the picture is set at 2809) does not clear it with invalidatePageThumbs (index.tsx 3496). Plan: known defect.',
    },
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

test.fail('a tile moved or resized in the Define view gets a fresh Order thumbnail', {
    tag: ['@known-defect', '@KD14', '@C06'],
    annotation: {
        type: 'known-defect',
        description: 'After a tile is moved or resized in the Define view, the Order strip still shows its old crop. handleDefineCanvasMove (index.tsx 3215) changes the tile\'s box but does not clear its cached thumbnail (stepThumb, index.tsx 3477; invalidatePageThumbs, index.tsx 3496). Plan: known defect.',
    },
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

test.fail('after Auto, the round loop stays inside the order', {
    tag: ['@known-defect', '@KD15', '@C07'],
    annotation: {
        type: 'known-defect',
        description: 'Auto keeps the round loop but moves it past the end of the order. autoOrderPage (index.tsx 3979) removes the page\'s steps with pruneGlobalSequence (index.tsx 3300), which leaves the loop alone, then appends them with insertSequenceSteps, which shifts both bounds by the number of new steps (index.tsx 3583-3585): a loop on steps 2-4 of 4 ends up on steps 18-20 of 16. Found in Release 0.',
    },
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

test.fail('Clear (page) clears a round loop whose steps it removed', {
    tag: ['@known-defect', '@KD16', '@C07'],
    annotation: {
        type: 'known-defect',
        description: 'Clear (page) removes the page\'s steps but keeps the round loop, which then points at steps that no longer exist. resetOrderPage (index.tsx 3995) calls pruneGlobalSequence (index.tsx 3300), which leaves the loop alone. Found in Release 0.',
    },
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

// ---- Row 8: Sync -----------------------------------------------------------

test.fail('Enter and Space in the Reset Recording confirmation leave the timings untouched', {
    tag: ['@known-defect', '@KD18', '@C08'],
    annotation: {
        type: 'known-defect',
        description: 'With the Reset Recording confirmation open, Enter or Space also reaches the Sync view\'s key handler, which starts a new recording behind the dialog and clears every timing, and cancels the key, so Cancel, which has the focus, is not pressed and the dialog stays open. The window keydown handler (index.tsx 1133; Enter and Space at 1148) does not check for an open dialog, and showConfirm\'s own key handler (index.tsx 7822) handles only Escape. The same handler is behind \'Enter or Space on a focused nav-strip tile only does the tile\'s own action\' (this file) and \'Enter and Space on a focused button in the Sync view press that button\' (project-undo-settings.spec.ts). Found in Release 0.',
    },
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

test.fail('a press after a finished recording asks before wiping the timings', {
    tag: ['@known-defect', '@KD19', '@C08'],
    annotation: {
        type: 'known-defect',
        description: 'Once a recording is finished, one press of the record button (or Space or Enter) starts a new recording and clears every timing with no question, while Reset Recording asks first (index.tsx 872). handleSyncTapAction, index.tsx 4753 (the timings are cleared at 4769). Found in Release 0.',
    },
}, async ({ page }) => {
    await timedProject(page);
    await expect(page.locator('#record-tap-button')).toHaveText('RE-RECORD SYNC ↺');
    await page.locator('#record-tap-button').click();
    await settleSync(page);
    expect({ asked: await confirmModal(page).overlay.count(), ...(await syncState(page)) })
        .toEqual({ asked: 1, recording: false, timings: SONG8_TIMINGS });
});

test.fail('with every tile timed and tile 1 at 0 s, the record button does not say START RECORDING', {
    tag: ['@known-defect', '@KD20', '@C08'],
    annotation: {
        type: 'known-defect',
        description: 'When tile 1 starts at 0 s, the record button says START RECORDING although every tile is timed. updateSyncButtonUI (index.tsx 4803) decides from tile 1\'s start alone (index.tsx 4837). Found in Release 0.',
    },
}, async ({ page }) => {
    await untimedSync(page);
    await startRecording(page);
    // A tap less than the 0.15 s allowance into the song stores 0.
    for (const clock of [0.1, 3, 4, 5, 6]) await tapAt(page, clock);
    expect(await syncState(page)).toEqual({ recording: false, timings: [[0, 2.85], [2.85, 3.85], [3.85, 4.85], [4.85, 5.85]] });
    expect(await page.locator('#record-tap-button').textContent()).not.toContain('START RECORDING');
});

test.fail('nudges and timeline drags stop a tile\'s start before its own end', {
    tag: ['@known-defect', '@KD21', '@C08'],
    annotation: {
        type: 'known-defect',
        description: 'A tile\'s start can be nudged or dragged past its own end, which leaves the tile with a negative length. nudgeSelectedTile (index.tsx 5268) only keeps the start at 0 or later and after the previous tile\'s start; handleTimelineMouseMove (index.tsx 5374) only keeps it at 0 or later. Plan: known defect.',
    },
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

test.fail('a timeline drag keeps a tile\'s start at least 0.01 s after the previous start and before its own end', {
    tag: ['@known-defect', '@KD22', '@C08'],
    annotation: {
        type: 'known-defect',
        description: 'A timeline drag can put a tile\'s start before the previous tile\'s start, which leaves the previous tile ending before it starts. handleTimelineMouseMove (index.tsx 5374) sets the start to the pointer\'s time and the previous tile\'s end with it; nudges stop 0.01 s after the previous start (index.tsx 5278), drags do not. Found in Release 0.',
    },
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

test.fail('Enter or Space on a focused nav-strip tile only does the tile\'s own action', {
    tag: ['@known-defect', '@KD18', '@C09'],
    annotation: {
        type: 'known-defect',
        description: 'Enter or Space on a focused nav-strip tile does the tile\'s own action (index.tsx 4217-4219), then also reaches the Sync view\'s key handler (index.tsx 1148), which starts a new recording and clears every timing, or takes a tap if one is running. The tile\'s handler does not stop the key from going on. The same handler is behind \'Enter and Space in the Reset Recording confirmation leave the timings untouched\' (this file) and \'Enter and Space on a focused button in the Sync view press that button\' (project-undo-settings.spec.ts). Found in Release 0.',
    },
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
