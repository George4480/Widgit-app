// Row 10: the Result view (Preview & Export). The six presentation modes, the
// visual settings and the drawers they sit in, the latency slider, the transport,
// the round and canon settings, and the staged-support controls that row 9
// (c09-stages.spec.ts) doesn't already cover. Frames are compared as PNG bytes
// from the hook (frameAtSize at the preview's 360 px height); the golden suite
// owns the pixels.
//
// Known behaviours recorded here: in a gap between tiles the conveyor is empty
// and Follow the sheet goes back to the top; a round's entry gap is measured
// start to start (also in c07); round followers are cut off at the song's end;
// a canon keeps an entry slot for each of voices 2-4.

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook, undoInfo } from '../support/app';
import { songSec } from '../support/exports';
import { buildProject } from '../support/project';
import {
    finishOrder, freshProject, levelButton, modeButton, navItems, openOrder, orderReady, pressed, previewButton,
    recordTaps, SONG8_TAPS, stagesSwitch, stripButton, stripItems, tapTiles, timedProject, timings, waitForView,
} from './c06-09-helpers';
import {
    ACCENT, canvasNow, colourBox, drawnRects, frame, MODE_VALUES, pills, pixelAt, previewAudio, previewPlaying,
    resultReady, rgb, segButton, setMode, toResult, toResultAsOpened, VOICE_COLOURS, type PresentationMode,
} from './c10-11-helpers';

const MODE_TEXTS = [
    'Conveyor — tiles slide across',
    'Follow the sheet — highlight & scroll',
    'Spotlight — one symbol, full size',
    'Phrase line — the current row, left to right',
    'Now / Next — two panels',
    'Vertical — rising past a mark',
];

/** The read-out beside a slider (formatStyleBadges). */
const badge = (page: Page, input: string) => page.locator(`.setting-val[data-for="${input}"]`);
const style = (page: Page) => hook(page, 'getStyle');

test.describe('@C10 Result view: presentation modes', () => {
    test('the mode buttons set the presentation mode, mark one button active, hide the conveyor-only settings, and each mode draws a different frame', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        const buttons = page.locator('.seg-group[data-style="displayMode"] button');
        const active = page.locator('.seg-group[data-style="displayMode"] button.active');
        const details = page.locator('#visual-settings-details');
        await expect(buttons).toHaveText(MODE_TEXTS);
        expect(await style(page)).toMatchObject({ presentationMode: 'conveyor', sheetMode: false });
        await expect(active).toHaveAttribute('data-value', '0');

        // Tile 2 plays from 2.5 to 4 s.
        const frames = new Map<PresentationMode, string>();
        for (const mode of ['vertical', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'conveyor'] as const) {
            await setMode(page, mode);
            expect((await style(page)).sheetMode, `${mode}: sheetMode`).toBe(mode === 'sheet');
            await expect(active).toHaveCount(1);
            await expect(active).toHaveAttribute('data-value', String(MODE_VALUES[mode]));
            // Main tile, Next and Previous tiles and Extra cues are for the conveyor only.
            if (mode === 'conveyor') {
                await expect(details).not.toHaveClass(/\bsheet-active\b/);
                await expect(page.locator('#style-active-scale')).toBeVisible();
                await expect(page.locator('#style-duration-fill')).toBeVisible();
            } else {
                await expect(details).toHaveClass(/\bsheet-active\b/);
                await expect(page.locator('#style-active-scale')).toBeHidden();
                await expect(page.locator('#style-duration-fill')).toBeHidden();
            }
            // Known defect, see known-defects/result-exports.spec.ts: the round and
            // canon sections hide with them, warning and all.
            await expect(page.locator('#style-spacing')).toBeVisible();
            await expect(page.locator('#style-bg-color')).toBeVisible();
            frames.set(mode, await frame(page, 3.25));
        }
        expect(new Set(frames.values()).size, 'six different frames at 3.25 s').toBe(6);
    });

    test('in a gap between tiles the conveyor draws no tile, and Follow the sheet goes back to the top without a highlight', async ({ page }) => {
        // Row 4 of the board, so the sheet has to scroll down to it.
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [12, 13, 14, 15]);
        await finishOrder(page);
        await recordTaps(page, SONG8_TAPS);
        // Taking out step 2 leaves a gap from 2.5 to 4 s.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await stripButton(stripItems(page).nth(1), '×').click();
        await finishOrder(page);
        expect(await timings(page)).toEqual([[1, 2.5], [4, 5.5], [5.5, 7]]);
        await toResult(page);

        // Recorded as it is: the conveyor is empty in a gap, only the background.
        const gap = await frame(page, 3.25);
        expect(await colourBox(page, gap, rgb('#f0f8ff'), 0)).toMatchObject({ count: 640 * 360 });
        expect((await colourBox(page, await frame(page, 1.75), rgb('#f0f8ff'), 0))!.count).toBeLessThan(640 * 360);

        // Recorded as it is: Follow the sheet shows the top of the sheet in a gap,
        // as it does before the first tile, and highlights nothing.
        await setMode(page, 'sheet');
        const top = await frame(page, 0);
        expect((await frame(page, 3.25)) === top, 'the sheet in the gap is the sheet before the song').toBe(true);
        expect((await frame(page, 1.75)) === top, 'the sheet on tile 1 is scrolled and highlighted').toBe(false);
        expect((await frame(page, 4.75)) === top, 'the sheet on tile 2 is scrolled and highlighted').toBe(false);
    });
});

test.describe('@C10 Result view: visual settings', () => {
    test('background colour, gap between tiles, and the main, next and previous tile controls each set their style field and read-out, and change the frame', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        expect(await style(page)).toMatchObject({
            backgroundColor: '#f0f8ff', spacing: 150, activeScale: 1.1,
            nextCount: 2, nextScale: 0.7, nextOpacity: 0.7, prevCount: 1, prevScale: 0.7, prevOpacity: 0.4,
        });
        await expect(page.locator('#style-bg-color')).toHaveValue('#f0f8ff');
        await expect(badge(page, 'style-spacing')).toHaveText('150px');
        await expect(badge(page, 'style-active-scale')).toHaveText('110%');
        await expect(badge(page, 'style-next-scale')).toHaveText('70%');
        await expect(badge(page, 'style-next-opacity')).toHaveText('70%');
        await expect(badge(page, 'style-prev-scale')).toHaveText('70%');
        await expect(badge(page, 'style-prev-opacity')).toHaveText('40%');
        await expect(page.locator('.seg-group[data-style="nextCount"] button.active')).toHaveText('2');
        await expect(page.locator('.seg-group[data-style="prevCount"] button.active')).toHaveText('1');
        for (const [id, min, max, step] of [
            ['style-spacing', '100', '400', '10'], ['style-active-scale', '0.5', '2.0', '0.1'],
            ['style-next-scale', '0.3', '1.5', '0.1'], ['style-next-opacity', '0', '1', '0.1'],
            ['style-prev-scale', '0.3', '1.5', '0.1'], ['style-prev-opacity', '0', '1', '0.1'],
        ]) {
            const el = page.locator(`#${id}`);
            expect([await el.getAttribute('min'), await el.getAttribute('max'), await el.getAttribute('step')], id).toEqual([min, max, step]);
        }

        // Tile 3 (4 to 5.5 s): tile 2 shows behind it and tile 4 ahead.
        const T = 4.75;
        let last = await frame(page, T);
        const changes = async (what: string) => {
            const now = await frame(page, T);
            expect(now === last, `${what} changes the frame`).toBe(false);
            last = now;
        };

        await page.locator('#style-bg-color').fill('#336699');
        expect((await style(page)).backgroundColor).toBe('#336699');
        await changes('the background colour');
        expect(await pixelAt(page, last, 2, 2), 'the frame corner').toEqual([0x33, 0x66, 0x99]);

        await page.locator('#style-spacing').fill('200');
        expect((await style(page)).spacing).toBe(200);
        await expect(badge(page, 'style-spacing')).toHaveText('200px');
        await changes('the gap between tiles');

        await page.locator('#style-active-scale').fill('1.5');
        expect((await style(page)).activeScale).toBe(1.5);
        await expect(badge(page, 'style-active-scale')).toHaveText('150%');
        await changes('the main tile size');

        await page.locator('#style-next-scale').fill('1');
        expect((await style(page)).nextScale).toBe(1);
        await expect(badge(page, 'style-next-scale')).toHaveText('100%');
        await changes('the next tiles size');
        await page.locator('#style-next-opacity').fill('0.3');
        expect((await style(page)).nextOpacity).toBe(0.3);
        await expect(badge(page, 'style-next-opacity')).toHaveText('30%');
        await changes('the next tiles fade');
        await segButton(page, 'nextCount', 0).click();
        expect((await style(page)).nextCount).toBe(0);
        await expect(page.locator('.seg-group[data-style="nextCount"] button.active')).toHaveText('0');
        await changes('no next tiles');

        await page.locator('#style-prev-scale').fill('1');
        expect((await style(page)).prevScale).toBe(1);
        await expect(badge(page, 'style-prev-scale')).toHaveText('100%');
        await changes('the previous tiles size');
        await page.locator('#style-prev-opacity').fill('1');
        expect((await style(page)).prevOpacity).toBe(1);
        await expect(badge(page, 'style-prev-opacity')).toHaveText('100%');
        await changes('the previous tiles fade');
        await segButton(page, 'prevCount', 0).click();
        expect((await style(page)).prevCount).toBe(0);
        await changes('no previous tiles');

        // Four next tiles bring tile 4 back.
        await segButton(page, 'nextCount', 4).click();
        expect((await style(page)).nextCount).toBe(4);
        await changes('four next tiles');
    });

    test('the extra cues each set their style field and draw on the main tile; the export resolution leaves the preview alone', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        expect(await style(page)).toMatchObject({ durationFill: false, activeCard: false, beatPulse: false, exportRes: '720' });

        // Tile 3 runs from 4 to 5.5 s: half way through at 4.75 s.
        const T = 4.75;
        const before = await frame(page, T);
        await page.locator('#style-duration-fill').check();
        expect((await style(page)).durationFill).toBe(true);
        const filled = await frame(page, T);
        expect(filled === before, 'the duration fill changes the frame').toBe(false);
        // Nothing is filled at the very start of the tile's window.
        await page.locator('#style-duration-fill').uncheck();
        const start = await frame(page, 4);
        await page.locator('#style-duration-fill').check();
        expect((await frame(page, 4)) === start, 'no fill at the start of the window').toBe(true);

        // Active card and ring: a card and a ring in the conveyor accent around the main tile.
        expect((await drawnRects(page, T, 360)).rects, 'no card before').toEqual([]);
        await page.locator('#style-active-card').check();
        expect((await style(page)).activeCard).toBe(true);
        const { png, rects } = await drawnRects(page, T, 360);
        expect(png === filled, 'the card changes the frame').toBe(false);
        expect(rects.map((r) => [r.op, r.style, +r.alpha.toFixed(2), r.op === 'stroke' ? r.lineWidth : 0]))
            .toEqual([['fill', ACCENT, 0.22, 0], ['stroke', ACCENT, 1, 3]]);
        expect(rects[0]).toMatchObject({ x: rects[1].x, y: rects[1].y, w: rects[1].w, h: rects[1].h });
        // The tile is centred at 0.39 of the frame width (CONVEYOR_ANCHOR).
        expect(rects[0].x + rects[0].w / 2).toBeCloseTo(640 * 0.39, 1);

        // Beat pulse: a pop and a hopping dot for the first 0.15 / 0.3 s of a tile only.
        const early = await frame(page, 4.05);
        const late = await frame(page, T);
        await page.locator('#style-beat-pulse').check();
        expect((await style(page)).beatPulse).toBe(true);
        expect((await frame(page, 4.05)) === early, 'the pulse changes the frame 0.05 s into the tile').toBe(false);
        expect((await frame(page, T)) === late, 'no pulse 0.75 s into the tile').toBe(true);
        // Skipped under reduced motion.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect((await frame(page, 4.05)) === early, 'no pulse with reduced motion').toBe(true);
        await page.emulateMedia({ reducedMotion: null });

        // Export resolution: 720p by default; 1080p changes only what an export renders.
        const res = page.locator('.seg-group[data-style="exportRes"] button');
        await expect(res).toHaveText(['720p', '1080p']);
        await expect(page.locator('.seg-group[data-style="exportRes"] button.active')).toHaveText('720p');
        const at720 = await frame(page, T);
        await segButton(page, 'exportRes', 1080).click();
        expect((await style(page)).exportRes).toBe('1080');
        await expect(page.locator('.seg-group[data-style="exportRes"] button.active')).toHaveText('1080p');
        expect((await hook(page, 'getPreview')).canvas).toEqual({ w: 640, h: 360 });
        expect((await frame(page, T)) === at720, 'the preview frame is unchanged').toBe(true);
        await segButton(page, 'exportRes', 720).click();
        expect((await style(page)).exportRes).toBe('720');
    });
});

// The style panel is a set of drawers, one for each group of settings. The panel and every drawer start shut at any
// width; the Style button opens the panel as a short list, and opening a group shuts the one before (a click on its row;
// the page and the tests can still open several by setting `open`). A drawer is the old settings section made a
// <details>, so the conveyor-only ones are still hidden whole in the other modes.
const DRAWERS: [id: string, title: RegExp, inside: string][] = [
    ['drawer-presentation', /^Presentation style$/, '.seg-group[data-style="displayMode"] button[data-value="0"]'],
    ['drawer-scaffold', /^Staged scaffold removal$/, '#scaffold-result-enabled'],
    ['drawer-general', /^General$/, '#style-bg-color'],
    ['drawer-main', /^Main tile/, '#style-active-scale'],
    ['drawer-next', /^Next tiles/, '#style-next-scale'],
    ['drawer-previous', /^Previous tiles/, '#style-prev-scale'],
    ['drawer-cues', /^Extra cues/, '#style-beat-pulse'],
    ['drawer-round', /^Round$/, '#style-round-enabled'],
    ['drawer-canon', /^Canon$/, '#style-canon-enabled'],
];
const CONVEYOR_ONLY = ['drawer-main', 'drawer-next', 'drawer-previous', 'drawer-cues', 'drawer-round', 'drawer-canon'];
const drawerRow = (page: Page, id: string) => page.locator(`#visual-settings-details > details#${id} > summary`);
const drawerStates = (page: Page) =>
    page.locator('#visual-settings-details > details.drawer').evaluateAll((els) => els.map((e) => (e as HTMLDetailsElement).open));

/** Back to Sync and on to Result at this window size, as a person gets it: the Result view sets its panel up each time it is entered. */
async function reenterResult(page: Page, width: number, height: number): Promise<void> {
    await page.setViewportSize({ width, height });
    await page.locator('#back-to-sync-from-result').click();
    await waitForView(page, 'sync-view');
    await toResultAsOpened(page);
}

/** Open a group the way a person does, with a click on its row, unless it is open already. */
async function openDrawer(page: Page, id: string): Promise<void> {
    const isOpen = await page.locator(`#${id}`).evaluate((el) => (el as HTMLDetailsElement).open);
    if (!isOpen) await drawerRow(page, id).click();
    await expect(page.locator(`#${id}`)).toHaveAttribute('open', '');
}

/** What drawerStates reads when exactly these drawers are open. */
const onlyOpen = (...ids: string[]) => DRAWERS.map(([id]) => ids.includes(id));

test.describe('@C10 Result view: settings drawers', () => {
    test('each group of settings is a drawer of its own: nine, in order; the panel and every drawer start shut at any width, and Style opens the panel as a list of nine shut rows', async ({ page }) => {
        await timedProject(page);
        await toResultAsOpened(page);   // 1280 x 900: a wide window used to start with everything open
        const panel = page.locator('#visual-settings-details');
        const styleButton = page.locator('#btn-toggle-settings');
        const drawers = page.locator('#visual-settings-details > details.drawer');
        await expect(drawers).toHaveCount(DRAWERS.length);
        expect(await drawers.evaluateAll((els) => els.map((e) => e.id))).toEqual(DRAWERS.map(([id]) => id));
        await expect(page.locator('#visual-settings-details > details.drawer > summary > h4')).toHaveText(DRAWERS.map(([, title]) => title));

        const startsShut = async (size: string) => {
            await expect(panel, `${size}: the panel starts shut`).not.toHaveAttribute('open', '');
            await expect(styleButton, `${size}: the Style button is not pressed`).not.toHaveClass(/\bis-active\b/);
            expect(await drawerStates(page), `${size}: every drawer starts shut`).toEqual(onlyOpen());
            await expect(page.locator('#style-active-scale'), `${size}: no control is on show`).toBeHidden();
        };
        const isAList = async (size: string) => {
            await expect(panel).toHaveAttribute('open', '');
            await expect(styleButton).toHaveClass(/\bis-active\b/);
            // Nine rows to choose from, and none of what is inside them.
            for (const [id, , inside] of DRAWERS) {
                await expect(drawerRow(page, id), `${size}, ${id}: its row`).toBeVisible();
                await expect(page.locator(inside), `${size}, ${id}: its controls`).toBeHidden();
            }
        };

        await startsShut('1280 x 900');
        await styleButton.click();
        await isAList('1280 x 900');
        // Style shuts the panel again.
        await styleButton.click();
        await expect(panel).not.toHaveAttribute('open', '');
        await expect(styleButton).not.toHaveClass(/\bis-active\b/);

        // A phone starts the same way, and opening a group there shows only its own controls.
        await reenterResult(page, 390, 800);
        await startsShut('390 x 800');
        await styleButton.click();
        await isAList('390 x 800');
        await drawerRow(page, 'drawer-round').click();
        await expect(page.locator('#style-round-enabled')).toBeVisible();
        await expect(page.locator('#style-bg-color')).toBeHidden();
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-round'));
    });

    test('opening a group shuts the one before: one at a time, and a group can be shut again', async ({ page }) => {
        await timedProject(page);
        await toResultAsOpened(page);
        await page.locator('#btn-toggle-settings').click();

        await drawerRow(page, 'drawer-round').click();
        await expect(page.locator('#style-round-enabled')).toBeVisible();
        await expect(page.locator('#style-bg-color')).toBeHidden();
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-round'));

        // A second shuts the first.
        await drawerRow(page, 'drawer-general').click();
        await expect(page.locator('#style-bg-color')).toBeVisible();
        await expect(page.locator('#style-round-enabled')).toBeHidden();
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-general'));

        // A third, from the other end of the list.
        await drawerRow(page, 'drawer-canon').click();
        await expect(page.locator('#style-canon-enabled')).toBeVisible();
        await expect(page.locator('#style-bg-color')).toBeHidden();
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-canon'));

        // The open one shuts when its own row is pressed again: nothing is open, and nothing else moved.
        await drawerRow(page, 'drawer-canon').click();
        expect(await drawerStates(page)).toEqual(onlyOpen());
        await expect(page.locator('#style-canon-enabled')).toBeHidden();
    });

    test('a drawer is a native disclosure: its row takes the focus, and Space and Enter open and shut it, one group at a time', async ({ page }) => {
        await timedProject(page);
        await toResultAsOpened(page);
        await page.locator('#btn-toggle-settings').click();
        const round = page.locator('#drawer-round');
        const row = drawerRow(page, 'drawer-round');
        await row.focus();
        await expect(row).toBeFocused();
        await page.keyboard.press('Space');
        await expect(round).toHaveAttribute('open', '');
        await expect(page.locator('#style-round-enabled')).toBeVisible();
        // Enter on another row opens that one and shuts this one.
        await drawerRow(page, 'drawer-canon').focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#drawer-canon')).toHaveAttribute('open', '');
        await expect(round).not.toHaveAttribute('open', '');
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-canon'));
        // Space on the open one shuts it. The focus never left the row.
        await page.keyboard.press('Space');
        expect(await drawerStates(page)).toEqual(onlyOpen());
        await expect(drawerRow(page, 'drawer-canon')).toBeFocused();
    });

    test('the Style button shuts and opens the panel without changing which group is open', async ({ page }) => {
        await timedProject(page);
        await toResultAsOpened(page);
        const panel = page.locator('#visual-settings-details');
        const styleButton = page.locator('#btn-toggle-settings');
        await styleButton.click();
        await drawerRow(page, 'drawer-round').click();
        await expect(page.locator('#style-round-enabled')).toBeVisible();

        await styleButton.click();   // shut: the whole panel goes, and with it what is in it
        await expect(panel).not.toHaveAttribute('open', '');
        await expect(page.locator('#style-round-enabled')).toBeHidden();
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-round'));

        await styleButton.click();   // open again: the same group is open, no other
        await expect(panel).toHaveAttribute('open', '');
        await expect(page.locator('#style-round-enabled')).toBeVisible();
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-round'));
    });

    // Undo and redo set the Result view up again (refreshActiveView). The panel is shut when the view is entered,
    // not then, so the group someone is working in is still there to carry on with.
    test('undo and redo leave the settings as they are: the panel and the open group stay open', async ({ page }) => {
        await timedProject(page);
        await toResultAsOpened(page);
        const panel = page.locator('#visual-settings-details');
        const scaffold = page.locator('#scaffold-result-enabled');
        await page.locator('#btn-toggle-settings').click();
        await openDrawer(page, 'drawer-scaffold');
        await scaffold.check();   // takes an undo step
        await page.locator('#btn-global-undo').click();
        await expect(scaffold).not.toBeChecked();
        await expect(panel).toHaveAttribute('open', '');
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-scaffold'));
        await page.locator('#btn-global-redo').click();
        await expect(scaffold).toBeChecked();
        await expect(panel).toHaveAttribute('open', '');
        expect(await drawerStates(page)).toEqual(onlyOpen('drawer-scaffold'));
    });

    test('Follow the sheet keeps the groups that still apply: the six conveyor-only drawers go whole, and come back with the conveyor', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        await setMode(page, 'sheet');
        for (const [id] of DRAWERS) {
            const whole = page.locator(`#${id}`);
            if (CONVEYOR_ONLY.includes(id)) await expect(whole, `${id} in Follow the sheet`).toBeHidden();
            else await expect(whole, `${id} in Follow the sheet`).toBeVisible();
        }
        await setMode(page, 'conveyor');
        for (const [id] of DRAWERS) await expect(page.locator(`#${id}`), `${id} in the conveyor`).toBeVisible();
    });

    test('a shut drawer still says what is switched on: "On" shows for Staged scaffold removal, Extra cues, Round and Canon, and follows undo and redo', async ({ page }) => {
        await timedProject(page);
        await toResultAsOpened(page);
        await page.locator('#btn-toggle-settings').click();
        const mark = (id: string) => page.locator(`#${id} > summary .drawer-state`);
        const switches: [drawer: string, control: string][] = [
            ['drawer-scaffold', '#scaffold-result-enabled'],
            ['drawer-cues', '#style-beat-pulse'],
            ['drawer-cues', '#style-duration-fill'],
            ['drawer-cues', '#style-active-card'],
            ['drawer-round', '#style-round-enabled'],
            ['drawer-canon', '#style-canon-enabled'],
        ];
        // The groups with no switch of their own have no mark.
        for (const id of ['drawer-presentation', 'drawer-general', 'drawer-main', 'drawer-next', 'drawer-previous']) await expect(mark(id)).toHaveCount(0);
        for (const [id, control] of switches) {
            await expect(mark(id), `${id}: off at first`).toBeHidden();
            await openDrawer(page, id);
            await page.locator(control).check();
            await drawerRow(page, id).click();   // shut: the mark is all that is left to see
            await expect(mark(id), `${id}: ${control} on`).toBeVisible();
            await expect(mark(id)).toHaveText('On');
            await openDrawer(page, id);
            await page.locator(control).uncheck();
            await expect(mark(id), `${id}: ${control} off again`).toBeHidden();
        }

        // The mark reads the switch itself, so it follows undo and redo, which change the switch without a click.
        await openDrawer(page, 'drawer-scaffold');
        await page.locator('#scaffold-result-enabled').check();   // takes an undo step
        await drawerRow(page, 'drawer-scaffold').click();
        await expect(mark('drawer-scaffold')).toBeVisible();
        await page.keyboard.press('Control+z');
        await expect(mark('drawer-scaffold')).toBeHidden();
        await page.keyboard.press('Control+y');
        await expect(mark('drawer-scaffold')).toBeVisible();
    });
});

test.describe('@C10 Result view: latency slider', () => {
    test('the slider runs from -1 to +1 s in 10 ms steps, shows and stores its value, and moves the tile changes by that much', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        const slider = page.locator('#latency-slider');
        const value = page.locator('#latency-val');
        expect([await slider.getAttribute('min'), await slider.getAttribute('max'), await slider.getAttribute('step')])
            .toEqual(['-1000', '1000', '10']);
        await expect(slider).toHaveValue('0');
        await expect(value).toHaveText('0.00');
        await expect(page.locator('#result-view .setting-item').filter({ has: slider }).locator('span', { hasText: /^(Earlier|Later)$/ }))
            .toHaveText(['Earlier', 'Later']);
        expect(await hook(page, 'getTiming')).toEqual({ latencyOffset: 0 });

        await slider.fill('250');
        expect(await hook(page, 'getTiming')).toEqual({ latencyOffset: 0.25 });
        await expect(value).toHaveText('0.25');
        await slider.fill('-300');
        expect(await hook(page, 'getTiming')).toEqual({ latencyOffset: -0.3 });
        await expect(value).toHaveText('-0.30');

        // Which tile shows around the change from tile 1 to tile 2 (tapped at 2.5 s).
        // In Spotlight a tile's frame is the same all through its window.
        await slider.fill('0');
        await setMode(page, 'spotlight');
        const tile1 = await frame(page, 1.75);
        const tile2 = await frame(page, 3.25);
        expect(tile1 === tile2).toBe(false);
        const shown = async () => {
            const out: number[] = [];
            for (const t of [1.95, 2.05, 2.95, 3.05]) {
                const f = await frame(page, t);
                out.push(f === tile1 ? 1 : f === tile2 ? 2 : 0);
            }
            return out.join('');
        };
        expect(await shown(), 'at 0: the change at 2.5 s').toBe('1122');
        await slider.fill('500');
        const plus = await shown();
        await slider.fill('-500');
        const minus = await shown();
        // Half a second either way moves the change to 2.0 s or to 3.0 s, one each way.
        // Known defect, see known-defects/result-exports.spec.ts: which end moves the
        // pictures which way, so the direction is left out here.
        expect([plus, minus].sort()).toEqual(['1112', '1222']);
    });
});

test.describe('@C10 Result view: transport', () => {
    test('Play, Pause, Rewind and the scrubber drive the Sync view\'s audio element; the time label and scrubber follow it', async ({ page }) => {
        await timedProject(page);
        await toResult(page);
        const label = page.locator('#preview-time');
        const scrubber = page.locator('#preview-scrubber');
        expect([await scrubber.getAttribute('min'), await scrubber.getAttribute('max')]).toEqual(['0', '1000']);

        // Recorded as it is: on arrival the preview draws t = 0, but the label and the
        // scrubber show where the recording left the audio (about 7.15 s of 8).
        const shown = await canvasNow(page);
        const entry = await previewAudio(page);
        expect(entry.paused).toBe(true);
        expect(entry.time).toBeGreaterThan(7);
        await expect(label).toHaveText(`0:07 / 0:0${Math.floor(entry.duration)}`);
        await expect(scrubber).toHaveValue(String(Math.round((entry.time / entry.duration) * 1000)));
        expect(shown === (await frame(page, 0)), 'the canvas shows t = 0').toBe(true);
        expect((await hook(page, 'getPreview')).playing).toBe(false);

        await page.locator('#btn-rewind-preview').click();
        expect(await previewAudio(page)).toMatchObject({ paused: true, time: 0 });
        await expect(label).toHaveText('0:00 / 0:08');
        await expect(scrubber).toHaveValue('0');

        // The scrubber seeks (0..1000 over the song), pauses and redraws.
        await scrubber.fill('500');
        expect(await previewAudio(page)).toMatchObject({ paused: true, time: 4 });
        await expect(label).toHaveText('0:04 / 0:08');
        await expect(scrubber).toHaveValue('500');
        const at4 = await canvasNow(page);
        expect(at4 === (await frame(page, 4)), 'the canvas shows t = 4 s').toBe(true);

        await page.locator('#btn-play-preview').click();
        await previewPlaying(page);
        expect((await hook(page, 'getPreview')).playing).toBe(true);
        await page.locator('#btn-pause-preview').click();
        expect((await previewAudio(page)).paused).toBe(true);
        expect((await hook(page, 'getPreview')).playing).toBe(false);
        await expect(label).toHaveText(/^0:0[4-8] \/ 0:08$/);

        // Rewind stops playback too.
        await page.locator('#btn-play-preview').click();
        await previewPlaying(page);
        await page.locator('#btn-rewind-preview').click();
        expect(await previewAudio(page)).toMatchObject({ paused: true, time: 0 });
        expect((await hook(page, 'getPreview')).playing).toBe(false);
        await expect(label).toHaveText('0:00 / 0:08');
        expect((await canvasNow(page)) === (await frame(page, 0)), 'the canvas shows t = 0').toBe(true);

        // The 🎨 rail button hides and shows the visual settings.
        const toggle = page.locator('#btn-toggle-settings');
        await expect(toggle).toHaveClass(/\bis-active\b/);
        await toggle.click();
        expect(await page.locator('#visual-settings-details').evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
        await expect(toggle).not.toHaveClass(/\bis-active\b/);
        await expect(page.locator('#style-bg-color')).toBeHidden();
        await toggle.click();
        await expect(toggle).toHaveClass(/\bis-active\b/);
        await expect(page.locator('#style-bg-color')).toBeVisible();
    });
});

/** Fill colours of the label pills a round or canon frame draws, one per voice row. */
async function rowColours(page: Page, t: number): Promise<string[]> {
    return pills((await drawnRects(page, t, 360)).rects).map((r) => r.style);
}

/** Each strip tile's badges ('+'-joined), or 'in' inside a picked phrase, or ''. */
function stripBadges(page: Page, strip: string): Promise<string[]> {
    return page.locator(`${strip} .trigger-tile`).evaluateAll((els) => els.map((e) => {
        const b = [...e.querySelectorAll('.trigger-badge')].map((x) => x.textContent);
        return b.length ? b.join('+') : e.classList.contains('loop-in') ? 'in' : '';
    }));
}

/** Wait for the preview to play from a point at or after `from` (and before from + 1 s). */
async function playsFrom(page: Page, from: number): Promise<void> {
    await previewPlaying(page);
    const a = await previewAudio(page);
    expect(a.time).toBeGreaterThanOrEqual(from);
    expect(a.time).toBeLessThan(from + 1);
    await page.locator('#btn-pause-preview').click();
}

test.describe('@C10 Result view: round settings', () => {
    test('the round switch, voices, entry gap, count-in and preview button, with the status text, on the basic project', async ({ page }) => {
        // Basic: tiles 1-16 start at 2, 3, ... 17 s; the song is 30 s long.
        await buildProject(page, 'basic');
        await resultReady(page);
        const roundOn = page.locator('#style-round-enabled');
        const canonOn = page.locator('#style-canon-enabled');
        const status = page.locator('#round-status');
        const settings = page.locator('#round-settings');
        const gap = page.locator('#style-round-gap');
        const countdown = page.locator('#style-round-countdown');
        const countin = page.locator('#style-round-countin');
        const round = () => hook(page, 'getRound');

        expect(await round()).toEqual({ start: -1, end: -1, enabled: false, voices: 2, gap: 4, countdown: true, countInBeats: 4 });
        await expect(settings).toHaveAttribute('aria-disabled', 'true');
        await expect(gap).toBeDisabled();
        await expect(status).toBeHidden();
        await expect(page.locator('#round-actions')).toBeHidden();
        // While the round is off its voice buttons are disabled (aria-disabled) and ignore clicks.
        await expect(segButton(page, 'roundVoices', 3)).toBeDisabled();
        await segButton(page, 'roundVoices', 3).click({ force: true });
        expect((await round()).voices).toBe(2);
        expect(await rowColours(page, 9.5), 'no voice rows').toEqual([]);

        // A round and a canon exclude each other.
        await canonOn.check();
        await roundOn.check();
        await expect(canonOn).not.toBeChecked();
        expect((await hook(page, 'getCanon')).enabled).toBe(false);
        expect((await round()).enabled).toBe(true);
        await expect(settings).toHaveAttribute('aria-disabled', 'false');
        await expect(gap).toBeEnabled();
        await expect(page.locator('#round-actions')).toBeVisible();
        await expect(status).toHaveText('⚠️ No loop phrase marked yet. Voices will enter every 4.0s (slider below) and simply hold their last note — they won\'t loop to a unison finish. Use “Mark / change the loop” to set the looping phrase on the Synchronize step.');
        await expect(page.locator('.seg-group[data-style="roundVoices"] button')).toHaveText(['2', '3']);

        await segButton(page, 'roundVoices', 3).click();
        expect((await round()).voices).toBe(3);
        expect([await gap.getAttribute('min'), await gap.getAttribute('max'), await gap.getAttribute('step')]).toEqual(['0.5', '12', '0.5']);
        await expect(badge(page, 'style-round-gap')).toHaveText('4.0s');
        await gap.fill('6');
        expect((await round()).gap).toBe(6);
        await expect(badge(page, 'style-round-gap')).toHaveText('6.0s');
        await expect(status).toContainText('Voices will enter every 6.0s (slider below)');

        // Voice 2 sings from 8 s, voice 3 from 14 s. With the count-in on, a row
        // appears one gap early: at 9.5 s all three rows are up, in the voice colours.
        expect(await rowColours(page, 9.5)).toEqual(VOICE_COLOURS.slice(0, 3));
        expect(await rowColours(page, 1.9), 'before voice 2\'s row').toEqual([]);
        await expect(countin.locator('option')).toHaveText(['2 — e.g. 2/4', '3 — e.g. 3/4 (waltz)', '4 — e.g. 4/4', '6 — e.g. 6/8', '8 — two bars of 4']);
        await countin.selectOption('3');
        expect((await round()).countInBeats).toBe(3);
        await countdown.uncheck();
        expect((await round()).countdown).toBe(false);
        await expect(countin).toBeDisabled();
        await expect(page.locator('#round-countin-item')).toHaveCSS('opacity', '0.45');
        // Without the count-in a row slides in 1.2 s early instead: voice 3's isn't up yet.
        expect(await rowColours(page, 9.5)).toEqual(VOICE_COLOURS.slice(0, 2));

        // "Preview the 2nd voice coming in": from the entry less the run-up and 0.75 s.
        await expect(page.locator('#btn-round-preview-entry')).toHaveText('Preview the 2nd voice coming in');
        await page.locator('#btn-round-preview-entry').click();
        await playsFrom(page, 2 + 6 - 1.2 - 0.75);
        await countdown.check();
        await expect(countin).toBeEnabled();
        await page.locator('#btn-round-preview-entry').click();
        await playsFrom(page, 2 + 6 - 6 - 0.75);

        // A loop marked on the round strip drives the gap (c07 covers the strip itself).
        // Recorded as it is: the entry gap is start to start: tile 8 starts at 9 s,
        // tile 1 at 2 s; the phrase runs on to tile 8's end at 10 s.
        const tiles = page.locator('#round-pick-strip .trigger-tile');
        await expect(tiles).toHaveCount(16);
        await tiles.nth(0).click();
        await tiles.nth(7).click();
        expect(await round()).toMatchObject({ start: 0, end: 7 });
        await expect(status).toHaveText('✅ Using your marked loop — tiles 1 → 8. Each voice enters 7.0s after the previous one, and finished voices repeat that phrase so the round ends together. (The timing slider below is ignored while a loop is marked.)');
        await expect(gap).toBeDisabled();
        // Recorded as it is: the video lasts as long as the song (30 s), though voice 3
        // only reaches the last tile's end at 18 + 2 x 7 = 32 s: it is cut off.
        expect(await songSec(page)).toBe(30);

        await page.locator('#btn-round-pick-clear').click();
        expect(await round()).toMatchObject({ start: -1, end: -1 });
        await expect(status).toContainText('No loop phrase marked yet');

        await roundOn.uncheck();
        await expect(status).toBeHidden();
        await expect(settings).toHaveAttribute('aria-disabled', 'true');
        expect(await rowColours(page, 9.5), 'no voice rows').toEqual([]);
    });
});

test.describe('@C10 Result view: canon settings', () => {
    test('the canon switch, voices, entries, count-in, per-voice phrases, ending loop, repeats and unison, with every status text, on the basic project', async ({ page }) => {
        await buildProject(page, 'basic');
        await resultReady(page);
        const roundOn = page.locator('#style-round-enabled');
        const canonOn = page.locator('#style-canon-enabled');
        const status = page.locator('#canon-status');
        const loopStatus = page.locator('#canon-loop-status');
        const voiceButtons = page.locator('#canon-voice-buttons button');
        const canon = () => hook(page, 'getCanon');
        const ENTRY = '#canon-pick-strip';
        const PHRASE = '#canon-phrase-strip';
        const LOOP = '#canon-loop-strip';

        // Recorded as it is: the code's default entries, tiles 3, 5 and 7 ([2, 4, 6],
        // index.tsx 158), are clamped at start-up while there are no tiles
        // (normalizeCanonEntries, index.tsx 5546), so voices 2-4 start at tiles 2, 3 and 4.
        expect(await canon()).toEqual({
            enabled: false, voices: 2, entries: [1, 2, 3], phrasesEnabled: false, starts: [0, 0, 0], ends: [-1, -1, -1],
            loopStart: -1, loopEnd: -1, loopRepeats: 0, unisonFinish: false, countdown: true, countInBeats: 4,
        });
        await expect(page.locator('#canon-settings')).toHaveAttribute('aria-disabled', 'true');
        await expect(page.locator('#canon-picker')).toBeHidden();
        await expect(status).toBeHidden();

        await roundOn.check();
        await canonOn.check();
        await expect(roundOn).not.toBeChecked();
        expect((await hook(page, 'getRound')).enabled).toBe(false);
        expect((await canon()).enabled).toBe(true);
        await expect(page.locator('#canon-settings')).toHaveAttribute('aria-disabled', 'false');
        await expect(page.locator('#canon-picker')).toBeVisible();
        await expect(page.locator('#canon-phrase-block')).toBeHidden();
        await expect(voiceButtons).toHaveText(['Voice 2']);
        await expect(status).toHaveText('🎯 Voice 2 comes in at tile 2 (~3.0s) and sings the whole line. Entries are kept in singing order automatically. Turn on “Give each voice its own phrase” to choose what each one sings.');
        await expect(loopStatus).toHaveText('No ending loop set. Each voice will simply stop when it runs out of line, finishing one after another.');
        expect((await stripBadges(page, ENTRY)).slice(0, 8)).toEqual(['', 'V2', '', '', '', '', '', '']);
        // Recorded as it is: the app keeps an entry slot for each of voices 2-4
        // whatever the voice count.
        expect((await canon()).entries).toEqual([1, 2, 3]);

        await expect(page.locator('.seg-group[data-style="canonVoices"] button')).toHaveText(['2', '3', '4']);
        await segButton(page, 'canonVoices', 4).click();
        expect((await canon()).voices).toBe(4);
        await expect(voiceButtons).toHaveText(['Voice 2', 'Voice 3', 'Voice 4']);
        expect(await pressed(page, '#canon-voice-buttons')).toEqual(['Voice 2']);
        expect((await stripBadges(page, ENTRY)).slice(0, 8)).toEqual(['', 'V2', 'V3', 'V4', '', '', '', '']);
        await expect(status).toHaveText('🎯 Voice 2 comes in at tile 2 (~3.0s) and sings the whole line. Voice 3 comes in at tile 3 (~4.0s) and sings the whole line. Voice 4 comes in at tile 4 (~5.0s) and sings the whole line. Entries are kept in singing order automatically. Turn on “Give each voice its own phrase” to choose what each one sings.');

        // The tapped tile is the armed voice's entry; later voices are pushed after it,
        // earlier ones pulled in front, and voice N comes in no earlier than tile N.
        const entryTile = (i: number) => page.locator(`${ENTRY} .trigger-tile`).nth(i);
        await voiceButtons.filter({ hasText: 'Voice 3' }).click();
        expect(await pressed(page, '#canon-voice-buttons')).toEqual(['Voice 3']);
        await entryTile(6).click();
        expect((await canon()).entries).toEqual([1, 6, 7]);
        await voiceButtons.filter({ hasText: 'Voice 4' }).click();
        await entryTile(0).click();
        expect((await canon()).entries).toEqual([1, 2, 3]);
        await entryTile(6).click();
        expect((await canon()).entries).toEqual([1, 2, 6]);
        expect((await stripBadges(page, ENTRY)).slice(0, 8)).toEqual(['', 'V2', 'V3', '', '', '', 'V4', '']);
        await expect(status).toContainText('Voice 3 comes in at tile 3 (~4.0s) and sings the whole line. Voice 4 comes in at tile 7 (~8.0s)');

        // Count-in, and the preview button: from voice 2's entry less the run-up and 0.75 s.
        const countdown = page.locator('#style-canon-countdown');
        const countin = page.locator('#style-canon-countin');
        await countin.selectOption('3');
        expect((await canon()).countInBeats).toBe(3);
        await countdown.uncheck();
        expect((await canon()).countdown).toBe(false);
        await expect(countin).toBeDisabled();
        await expect(page.locator('#canon-countin-item')).toHaveCSS('opacity', '0.45');
        await expect(page.locator('#btn-canon-preview-entry')).toHaveText('Preview voice 2 coming in');
        await page.locator('#btn-canon-preview-entry').click();
        await playsFrom(page, 3 - 1.2 - 0.75);
        // Every voice has come in by 9.5 s: four rows in the voice colours.
        expect(await rowColours(page, 9.5)).toEqual(VOICE_COLOURS);

        // Per-voice phrases: what voice 2 sings, picked with two taps.
        await page.locator('#style-canon-phrases').check();
        expect((await canon()).phrasesEnabled).toBe(true);
        await expect(page.locator('#canon-phrase-block')).toBeVisible();
        await expect(status).toContainText('Entries are kept in singing order automatically; each voice\'s phrase is set separately.');
        await voiceButtons.filter({ hasText: 'Voice 2' }).click();
        await page.locator(`${PHRASE} .trigger-tile`).nth(2).click();
        expect(await canon()).toMatchObject({ starts: [2, 0, 0], ends: [-1, -1, -1] });
        await expect(status).toContainText('Voice 2 comes in at tile 2 (~3.0s) and sings from tile 3 to the end.');
        await page.locator(`${PHRASE} .trigger-tile`).nth(5).click();
        expect(await canon()).toMatchObject({ starts: [2, 0, 0], ends: [5, -1, -1] });
        // The other voices' phrase starts show faintly in their own colours.
        expect((await stripBadges(page, PHRASE)).slice(0, 8)).toEqual(['V3+V4', '', 'V2 sings', 'in', 'in', 'to here', '', '']);
        await expect(status).toHaveText('🎯 Voice 2 comes in at tile 2 (~3.0s) and sings tiles 3 → 6. Voice 3 comes in at tile 3 (~4.0s) and sings from tile 1 to the end. Voice 4 comes in at tile 7 (~8.0s) and sings from tile 1 to the end. Entries are kept in singing order automatically; each voice\'s phrase is set separately.');

        // Ending loop: tiles 13 to 16. Voice 4 is 6 tiles behind the leader.
        await page.locator(`${LOOP} .trigger-tile`).nth(12).click();
        await page.locator(`${LOOP} .trigger-tile`).nth(15).click();
        expect(await canon()).toMatchObject({ loopStart: 12, loopEnd: 15, loopRepeats: 0 });
        expect((await stripBadges(page, LOOP)).slice(11)).toEqual(['', '⟲ loop', 'in', 'in', 'end']);
        const loopText = (reps: number[], how: string, finish: string) =>
            `⟲ Ending loop: tiles 13 → 16 (4 tiles). ${reps.map((r, v) => `Voice ${v + 1} ${r ? `sings it ${r}×` : 'does not repeat'}`).join(', ')}. ${how} from the last voice being 6 tiles behind${finish}`;
        const NOT_EXACT = ' — that is not a whole number of 4-tile loops, so the finish will be within a tile or so. A 6-tile loop would land it exactly, or turn on “Finish in unison”.';
        await expect(loopStatus).toHaveText(loopText([2, 2, 1, 0], 'Worked out', NOT_EXACT));
        await expect(page.locator('.seg-group[data-style="canonLoopRepeats"] button')).toHaveText(['Auto', '1×', '2×', '3×', '4×']);
        await segButton(page, 'canonLoopRepeats', 3).click();
        expect((await canon()).loopRepeats).toBe(3);
        await expect(loopStatus).toHaveText(loopText([3, 3, 2, 1], 'Set by you', NOT_EXACT));
        await page.locator('#style-canon-unison').check();
        expect((await canon()).unisonFinish).toBe(true);
        // Recorded as it is: no full stop before "Then".
        await expect(loopStatus).toHaveText(loopText([3, 3, 2, 1], 'Set by you', ' Then all 4 voices sing tiles 13 → 16 together and end in unison.'));

        await page.locator('#btn-canon-loop-clear').click();
        expect(await canon()).toMatchObject({ loopStart: -1, loopEnd: -1 });
        await expect(loopStatus).toHaveText('No ending loop set. Each voice will simply stop when it runs out of line, finishing one after another.');
        expect((await stripBadges(page, LOOP)).every((b) => b === '')).toBe(true);

        await canonOn.uncheck();
        await expect(status).toBeHidden();
        await expect(loopStatus).toBeHidden();
        await expect(page.locator('#canon-picker')).toBeHidden();
        await expect(page.locator('#canon-settings')).toHaveAttribute('aria-disabled', 'true');
    });
});

test.describe('@C10 Result view: staged support', () => {
    test('the Result switch takes an undo step and enables the stage exports; the stage buttons preview stages 2 and 3, and a stage look set here applies', async ({ page }) => {
        await timedProject(page);
        // Tile 2 (2.5 to 4 s) to stage 2, then stages off again.
        await stagesSwitch(page).check();
        await levelButton(page, 2).click();
        await navItems(page).nth(1).click();
        await levelButton(page, 2).click();
        await stagesSwitch(page).uncheck();
        await toResult(page);

        const resultOn = page.locator('#scaffold-result-enabled');
        const P = '#scaffold-result-preview-buttons';
        const M = '#scaffold-result-mode-buttons';
        const config = async () => (await hook(page, 'getStages')).config;
        const depth = (await undoInfo(page)).depth;
        await resultOn.check();
        expect((await undoInfo(page)).depth, 'one undo step').toBe(depth + 1);
        expect((await config()).enabled).toBe(true);
        await expect(page.locator('#btn-export-progressive')).toBeEnabled();
        await expect(page.locator('#btn-export-stages')).toBeEnabled();

        const T = 3.25;
        const full = await frame(page, T);
        await previewButton(page, 'Stage 1', P).click();
        expect((await frame(page, T)) === full, 'tile 2 is shown in full at stage 1').toBe(true);

        await previewButton(page, 'Stage 2', P).click();
        expect((await config()).previewLevel).toBe(2);
        expect(await pressed(page, P)).toEqual(['Stage 2']);
        await expect(page.locator('#scaffold-result-mode-level')).toHaveText('2');
        expect(await pressed(page, M)).toEqual(['Word only']);
        const wordOnly = await frame(page, T);
        expect(wordOnly === full, 'stage 2 strips tile 2').toBe(false);

        await previewButton(page, 'Stage 3', P).click();
        await expect(page.locator('#scaffold-result-mode-level')).toHaveText('3');
        expect(await pressed(page, M)).toEqual(['Blank tile']);
        const blank = await frame(page, T);
        expect(blank === full || blank === wordOnly, 'a blank tile is another frame').toBe(false);

        // Alternate on stage 3: tile 2 is the 2nd step, so it shows its word only.
        const undoBefore = (await undoInfo(page)).depth;
        await modeButton(page, 'Alternate', M).click();
        expect((await config()).levelModes.slice(0, 3)).toEqual(['symbol', 'word', 'alternate']);
        expect(await pressed(page, M)).toEqual(['Alternate']);
        expect((await undoInfo(page)).depth).toBe(undoBefore + 1);
        expect((await frame(page, T)) === wordOnly, 'alternate shows tile 2 as word only').toBe(true);

        // Off again: the controls go, the exports are disabled and the frame is full support.
        await resultOn.uncheck();
        expect((await config()).enabled).toBe(false);
        await expect(page.locator('#scaffold-result-controls')).toBeHidden();
        await expect(page.locator('#btn-export-progressive')).toBeDisabled();
        expect((await frame(page, T)) === full, 'full support again').toBe(true);
    });
});
