// Row 9: staged scaffold removal ("stages") in the Sync view, and its mirror in
// the Result view. A stage is armed with the "Assign stage" buttons and tiles
// are assigned by tapping them in the nav strip. Each stage has a mask mode
// (what a stripped-back tile still shows); the preview buttons choose which
// stage the nav strip and the video preview show.
//
// Known behaviour: new projects start with 3 stages and no control removes one.

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook } from '../support/app';
import { revealSettings } from '../support/settings';
import {
    badges, confirmModal, finishOrder, freshProject, levelButton, masks, modeButton, navItems, openOrder, orderReady,
    orderRefs, pressed, previewButton, settleSync, stagesOf, stagesSwitch, stripItems, syncReady, tapTiles,
    timedProject, timings, untimedSync, waitForView,
} from './c06-09-helpers';

const MODES = ['Picture only', 'Word only', 'Alternate', 'Blank tile'];
const STAGE_DEFAULTS = {
    enabled: false, levelCount: 3, levelModes: ['symbol', 'word', 'blank', 'blank', 'blank', 'blank'],
    wordBand: 0.3, selectedAssignmentLevel: 0, previewLevel: 0, exportMode: 'single',
};

const enabledBox = stagesSwitch;
const status = (page: Page) => page.locator('#scaffold-status');
const levelButtons = (page: Page) => page.locator('#scaffold-level-buttons button');

test.describe('@C09 Stages: switching on and adding stages', () => {
    test('new projects have 3 stages; the switch shows the panel and the nav strip; + Add stage stops at 6 and nothing removes a stage', async ({ page }) => {
        await untimedSync(page);
        expect(await hook(page, 'getStages')).toEqual({ config: STAGE_DEFAULTS, steps: [0, 0, 0, 0], tiles: [0, 0, 0, 0] });
        await expect(enabledBox(page)).not.toBeChecked();
        await expect(page.locator('#scaffold-body')).toBeHidden();
        // Nothing is timed yet, so the nav strip stays hidden until stages are on.
        await expect(page.locator('#symbol-nav-strip')).toBeHidden();

        await enabledBox(page).check();
        expect((await hook(page, 'getStages')).config).toEqual({ ...STAGE_DEFAULTS, enabled: true });
        await expect(page.locator('#scaffold-body')).toBeVisible();
        await expect(page.locator('#symbol-nav-strip')).toBeVisible();
        await expect(navItems(page)).toHaveCount(4);
        expect(await badges(page)).toEqual(['', '', '', '']);
        expect(await masks(page)).toEqual(['', '', '', '']);
        await expect(status(page)).toHaveText('0 tile(s) assigned. Previewing full support. Choose a stage above to start assigning.');
        await expect(levelButtons(page)).toHaveText(['1', '2', '3']);
        expect(await pressed(page, '#scaffold-level-buttons')).toEqual([]);
        await expect(page.locator('#scaffold-preview-buttons button')).toHaveText(['Full support', 'Stage 1', 'Stage 2', 'Stage 3']);
        expect(await pressed(page, '#scaffold-preview-buttons')).toEqual(['Full support']);
        // With no stage armed or previewed, the mode buttons edit stage 1.
        await expect(page.locator('#scaffold-mode-level')).toHaveText('1');
        await expect(page.locator('#scaffold-mode-buttons button')).toHaveText(MODES);
        expect(await pressed(page, '#scaffold-mode-buttons')).toEqual(['Picture only']);
        await expect(page.locator('#scaffold-band-row')).toBeVisible();
        await expect(page.locator('#scaffold-band-value')).toHaveText('bottom 30% of the tile');

        const add = page.locator('#scaffold-add-level');
        for (const n of [4, 5, 6]) {
            await add.click();
            await expect(status(page)).toHaveText(`Added stage ${n}.`);
        }
        expect((await hook(page, 'getStages')).config.levelCount).toBe(6);
        await expect(add).toBeDisabled();
        await expect(levelButtons(page)).toHaveText(['1', '2', '3', '4', '5', '6']);
        const stageLabels = [1, 2, 3, 4, 5, 6].map((n) => `Stage ${n}`);
        await expect(page.locator('#scaffold-preview-buttons button')).toHaveText(['Full support', ...stageLabels]);
        // An added stage shows a blank tile.
        await previewButton(page, 'Stage 6').click();
        await expect(page.locator('#scaffold-mode-level')).toHaveText('6');
        expect(await pressed(page, '#scaffold-mode-buttons')).toEqual(['Blank tile']);

        // Known behaviour: no control removes a stage. These are all the panel's buttons.
        await expect(page.locator('.scaffold-panel button')).toHaveText([
            '1', '2', '3', '4', '5', '6', '+ Add stage', 'Full support', ...stageLabels, ...MODES,
            'Apply to matching occurrences', 'Clear selected stage', 'Clear all',
        ]);
        // The clear buttons clear assignments, not stages.
        await page.locator('#scaffold-clear-level').click();
        await expect(status(page)).toHaveText('Choose a stage first, then use “Clear selected stage”.');
        await page.locator('#scaffold-clear-all').click();
        await expect(status(page)).toHaveText('Cleared all 0 scaffold assignment(s).');
        expect((await hook(page, 'getStages')).config.levelCount).toBe(6);

        // Off again: the panel and (with nothing timed) the nav strip are hidden; the stages stay.
        await enabledBox(page).uncheck();
        await expect(page.locator('#scaffold-body')).toBeHidden();
        await expect(page.locator('#symbol-nav-strip')).toBeHidden();
        await expect(status(page)).toHaveText('');
        expect((await hook(page, 'getStages')).config).toMatchObject({ enabled: false, levelCount: 6 });
    });

    test('switching stages on with no reading order writes every tile into the order', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await finishOrder(page);
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 16 });

        // Recorded as it is: turning the feature on fills the reading order with
        // every tile on the page, which the Order view then shows; turning it off
        // leaves them there.
        await enabledBox(page).check();
        const all = Array.from({ length: 16 }, (_, i) => `1:${i + 1}`);
        expect(await orderRefs(page)).toEqual(all);
        await enabledBox(page).uncheck();
        expect(await orderRefs(page)).toEqual(all);
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await expect(stripItems(page)).toHaveCount(16);
    });
});

test.describe('@C09 Stages: assigning tiles', () => {
    test('arm a stage, then tap nav-strip tiles: a tap assigns, the same stage again clears, another stage replaces', async ({ page }) => {
        await timedProject(page);
        await enabledBox(page).check();
        const strip = page.locator('#symbol-nav-strip');
        expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(0);

        // With no tile tapped yet, Apply works on the tile selected on the timeline.
        await page.locator('#scaffold-apply-matching').click();
        await expect(status(page)).toHaveText('Cleared 1 occurrence(s) of tile 1\'s symbol.');

        await levelButton(page, 1).click();
        expect((await hook(page, 'getStages')).config.selectedAssignmentLevel).toBe(1);
        expect(await pressed(page, '#scaffold-level-buttons')).toEqual(['1']);
        // Known defect, see known-defects/order-sync-stages.spec.ts: "the pressed stage, preview and mode buttons keep their highlight".
        await expect(strip).toHaveClass(/\bscaffold-assigning\b/);
        await expect(status(page)).toHaveText('Assigning stage 1: tap tiles to strip them back from stage 1 onwards, where they show the picture, with the word covered. 0 tile(s) assigned so far.');

        await navItems(page).nth(1).click();
        expect(await hook(page, 'getStages')).toMatchObject({ steps: [0, 1, 0, 0], tiles: [0, 1, 0, 0] });
        await expect(status(page)).toHaveText('Tile 2 is stripped back from stage 1 onwards.');
        const badge = navItems(page).nth(1).locator('.scaffold-badge');
        await expect(badge).toHaveText('S1');
        await expect(badge).toHaveAttribute('title', 'Stripped back from stage 1 onwards');
        await expect(badge).toHaveAttribute('aria-label', 'Removal stage 1');
        // An assigning tap does not select the tile.
        expect(await hook(page, 'getUi')).toMatchObject({ selectedSyncIndex: 0, scaffoldLastTile: 1 });
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 1 @ 1.00s');

        // The same stage again clears it.
        await navItems(page).nth(1).click();
        expect(await stagesOf(page)).toEqual([0, 0, 0, 0]);
        await expect(status(page)).toHaveText('Tile 2 is shown in full again.');
        await expect(badge).toHaveCount(0);
        // Another stage replaces it.
        await navItems(page).nth(1).click();
        await levelButton(page, 3).click();
        expect(await pressed(page, '#scaffold-level-buttons')).toEqual(['3']);
        await expect(status(page)).toHaveText('Assigning stage 3: tap tiles to strip them back from stage 3 onwards, where they show nothing but the tile itself. 1 tile(s) assigned so far.');
        await navItems(page).nth(1).click();
        await levelButton(page, 2).click();
        await navItems(page).nth(3).click();
        expect(await stagesOf(page)).toEqual([0, 3, 0, 2]);
        expect(await badges(page)).toEqual(['', 'S3', '', 'S2']);

        // The armed stage's button again disarms it; a tap then selects the tile.
        await levelButton(page, 2).click();
        expect(await pressed(page, '#scaffold-level-buttons')).toEqual([]);
        await expect(strip).not.toHaveClass(/\bscaffold-assigning\b/);
        await expect(status(page)).toHaveText('2 tile(s) assigned. Previewing full support. Choose a stage above to start assigning.');
        await navItems(page).nth(2).click();
        await expect(page.locator('#tl-selected-info')).toHaveText('Tile 3 @ 4.00s');
        expect(await stagesOf(page)).toEqual([0, 3, 0, 2]);

        // Switching off disarms and hides the badges but keeps the assignments.
        await levelButton(page, 1).click();
        await enabledBox(page).uncheck();
        expect(await hook(page, 'getStages')).toMatchObject({ config: { enabled: false, selectedAssignmentLevel: 0 }, tiles: [0, 3, 0, 2] });
        expect(await badges(page)).toEqual(['', '', '', '']);
        await expect(strip).not.toHaveClass(/\bscaffold-assigning\b/);
        await enabledBox(page).check();
        expect(await badges(page)).toEqual(['', 'S3', '', 'S2']);
        expect(await pressed(page, '#scaffold-level-buttons')).toEqual([]);
        expect(await timings(page)).toEqual([[1, 2.5], [2.5, 4], [4, 5.5], [5.5, 7]]);
    });

    test('nav-strip tiles take the keyboard: Enter or Space on a focused tile assigns the armed stage', async ({ page }) => {
        await timedProject(page);
        await enabledBox(page).check();
        await levelButton(page, 1).click();
        await expect(navItems(page).nth(1)).toHaveAttribute('tabindex', '0');
        await expect(navItems(page).nth(1)).toHaveAttribute('role', 'button');
        await navItems(page).nth(1).focus();
        await page.keyboard.press('Enter');
        await settleSync(page);
        await navItems(page).nth(2).focus();
        await page.keyboard.press('Space');
        await settleSync(page);
        expect(await stagesOf(page)).toEqual([0, 1, 1, 0]);
        // Known defect, see known-defects/order-sync-stages.spec.ts: "Enter or Space on a focused nav-strip tile only does the tile's own action".
    });
});

test.describe('@C09 Stages: mask modes, preview and the word strip', () => {
    test('each stage has a mask mode; previewing a stage hatches the tiles assigned up to it, the way that stage strips them', async ({ page }) => {
        await untimedSync(page);
        await enabledBox(page).check();
        for (const n of [1, 2, 3]) {
            await levelButton(page, n).click();
            await navItems(page).nth(n - 1).click();
        }
        await levelButton(page, 3).click();
        expect(await stagesOf(page)).toEqual([1, 2, 3, 0]);
        expect(await badges(page)).toEqual(['S1', 'S2', 'S3', '']);
        expect(await masks(page)).toEqual(['', '', '', '']);

        await previewButton(page, 'Stage 1').click();
        expect((await hook(page, 'getStages')).config.previewLevel).toBe(1);
        expect(await pressed(page, '#scaffold-preview-buttons')).toEqual(['Stage 1']);
        // Known defect, see known-defects/order-sync-stages.spec.ts: "the pressed stage, preview and mode buttons keep their highlight".
        await expect(status(page)).toHaveText('3 tile(s) assigned. Previewing stage 1 — stripped tiles show the picture, with the word covered. Choose a stage above to start assigning.');
        expect(await masks(page)).toEqual(['symbol', '', '', '']);
        // The mode buttons follow the previewed stage.
        await expect(page.locator('#scaffold-mode-level')).toHaveText('1');
        expect(await pressed(page, '#scaffold-mode-buttons')).toEqual(['Picture only']);

        // Each stage hides the tiles assigned to it and to every earlier stage,
        // all hatched with the previewed stage's mode.
        await previewButton(page, 'Stage 2').click();
        expect(await masks(page)).toEqual(['word', 'word', '', '']);
        await expect(page.locator('#scaffold-mode-level')).toHaveText('2');
        expect(await pressed(page, '#scaffold-mode-buttons')).toEqual(['Word only']);
        await previewButton(page, 'Stage 3').click();
        expect(await masks(page)).toEqual(['blank', 'blank', 'blank', '']);
        expect(await pressed(page, '#scaffold-mode-buttons')).toEqual(['Blank tile']);
        await previewButton(page, 'Full support').click();
        expect(await masks(page)).toEqual(['', '', '', '']);
        await expect(page.locator('#scaffold-mode-level')).toHaveText('1');

        // An armed stage wins over the previewed one; choosing a mode also previews its stage.
        await previewButton(page, 'Stage 1').click();
        await levelButton(page, 3).click();
        await expect(page.locator('#scaffold-mode-level')).toHaveText('3');
        await modeButton(page, 'Alternate').click();
        await expect(status(page)).toHaveText('Stage 3 now shows picture and word alternately along the song.');
        expect((await hook(page, 'getStages')).config).toMatchObject({ previewLevel: 3, selectedAssignmentLevel: 3 });
        expect(await pressed(page, '#scaffold-mode-buttons')).toEqual(['Alternate']);
        // Known defect, see known-defects/order-sync-stages.spec.ts: "the pressed stage, preview and mode buttons keep their highlight".
        expect(await pressed(page, '#scaffold-preview-buttons')).toEqual(['Stage 3']);
        // Alternate: picture only on the 1st, 3rd ... tile of the order, word only on the 2nd, 4th ...
        expect(await masks(page)).toEqual(['symbol', 'word', 'symbol', '']);

        // Disarmed, the mode buttons edit the previewed stage.
        await levelButton(page, 3).click();
        await previewButton(page, 'Stage 1').click();
        await modeButton(page, 'Word only').click();
        await expect(status(page)).toHaveText('Stage 1 now shows the word, with the picture covered.');
        expect(await masks(page)).toEqual(['word', '', '', '']);
        expect((await hook(page, 'getStages')).config.levelModes).toEqual(['word', 'word', 'alternate', 'blank', 'blank', 'blank']);
    });

    test('the word strip slider sets the band from 15 to 50 %, sizes the hatch, and is hidden while no stage splits a tile', async ({ page }) => {
        await untimedSync(page);
        await enabledBox(page).check();
        await levelButton(page, 1).click();
        await navItems(page).nth(0).click();
        await levelButton(page, 1).click();
        await previewButton(page, 'Stage 1').click();
        expect(await masks(page)).toEqual(['symbol', '', '', '']);

        const slider = page.locator('#scaffold-word-band');
        const value = page.locator('#scaffold-band-value');
        const strip = page.locator('#symbol-nav-strip');
        const band = async () => (await hook(page, 'getStages')).config.wordBand;
        /** Height of tile 1's hatch as a fraction of the tile's inner height. */
        const hatch = () => navItems(page).nth(0).evaluate((el) => parseFloat(getComputedStyle(el, '::after').height) / el.clientHeight);
        await expect(slider).toHaveValue('30');
        await expect(slider).toHaveAttribute('min', '15');
        await expect(slider).toHaveAttribute('max', '50');
        await expect(value).toHaveText('bottom 30% of the tile');
        await expect(strip).toHaveAttribute('style', /--scaffold-band: 30%/);
        expect(await hatch()).toBeCloseTo(0.3, 2);

        await slider.fill('42');
        expect(await band()).toBe(0.42);
        await expect(value).toHaveText('bottom 42% of the tile');
        await expect(strip).toHaveAttribute('style', /--scaffold-band: 42%/);
        await expect(page.locator('#scaffold-result-word-band')).toHaveValue('42');
        // Picture only hatches the band (the word); word only hatches the rest.
        expect(await hatch()).toBeCloseTo(0.42, 2);
        await previewButton(page, 'Stage 2').click();
        expect(await masks(page)).toEqual(['word', '', '', '']);
        expect(await hatch()).toBeCloseTo(0.58, 2);

        // From the keyboard: End and Home go to the ends, the arrows step by 1 %.
        await slider.focus();
        await page.keyboard.press('End');
        expect(await band()).toBe(0.5);
        await expect(value).toHaveText('bottom 50% of the tile');
        await page.keyboard.press('Home');
        expect(await band()).toBe(0.15);
        await page.keyboard.press('ArrowRight');
        expect(await band()).toBe(0.16);
        await expect(value).toHaveText('bottom 16% of the tile');
        expect(await hatch()).toBeCloseTo(0.84, 2);

        // Hidden once every stage is a blank tile; back as soon as one splits.
        await previewButton(page, 'Stage 1').click();
        await modeButton(page, 'Blank tile').click();
        await expect(page.locator('#scaffold-band-row')).toBeVisible();
        await previewButton(page, 'Stage 2').click();
        await modeButton(page, 'Blank tile').click();
        await expect(page.locator('#scaffold-band-row')).toBeHidden();
        await expect(page.locator('#scaffold-result-band-row')).toHaveAttribute('style', /display: none/);
        await modeButton(page, 'Alternate').click();
        await expect(page.locator('#scaffold-band-row')).toBeVisible();
        expect(await band()).toBe(0.16);
    });
});

test.describe('@C09 Stages: applying to matching tiles and clearing', () => {
    test('Apply to matching occurrences copies the last-tapped tile\'s stage to every repeat of its symbol; Clear selected stage; Clear all', async ({ page }) => {
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0, 1, 0, 2, 0, 1]);
        await finishOrder(page);
        await enabledBox(page).check();
        await expect(navItems(page)).toHaveCount(6);
        const apply = page.locator('#scaffold-apply-matching');

        // Nothing tapped and nothing selected yet.
        await apply.click();
        await expect(status(page)).toHaveText('Tap a tile first, then use “Apply to matching occurrences”.');
        expect(await stagesOf(page)).toEqual([0, 0, 0, 0, 0, 0]);

        // Tiles 1, 3 and 5 are the same symbol; so are tiles 2 and 6.
        await levelButton(page, 2).click();
        await navItems(page).nth(2).click();
        await apply.click();
        expect(await hook(page, 'getStages')).toMatchObject({ steps: [2, 0, 2, 0, 2, 0], tiles: [2, 0, 2, 0, 2, 0] });
        await expect(status(page)).toHaveText('Stage 2 applied to 3 occurrence(s) of tile 3\'s symbol.');
        await levelButton(page, 1).click();
        await navItems(page).nth(5).click();
        await apply.click();
        expect(await stagesOf(page)).toEqual([2, 1, 2, 0, 2, 1]);
        await expect(status(page)).toHaveText('Stage 1 applied to 2 occurrence(s) of tile 6\'s symbol.');
        // A tile shown in full again clears its repeats too.
        await navItems(page).nth(5).click();
        expect(await stagesOf(page)).toEqual([2, 1, 2, 0, 2, 0]);
        await apply.click();
        expect(await stagesOf(page)).toEqual([2, 0, 2, 0, 2, 0]);
        await expect(status(page)).toHaveText('Cleared 2 occurrence(s) of tile 6\'s symbol.');

        // Clear selected stage removes only the armed stage's assignments.
        await navItems(page).nth(1).click();
        await levelButton(page, 3).click();
        await navItems(page).nth(3).click();
        expect(await stagesOf(page)).toEqual([2, 1, 2, 3, 2, 0]);
        await levelButton(page, 2).click();
        await page.locator('#scaffold-clear-level').click();
        expect(await stagesOf(page)).toEqual([0, 1, 0, 3, 0, 0]);
        await expect(status(page)).toHaveText('Cleared 3 tile(s) from stage 2.');
        expect(await pressed(page, '#scaffold-level-buttons')).toEqual(['2']);
        expect(await badges(page)).toEqual(['', 'S1', '', 'S3', '', '']);

        // Recorded as it is: Clear all removes every assignment at once, with no
        // confirmation (Clear page and Reset Recording both ask first).
        await page.locator('#scaffold-clear-all').click();
        await expect(confirmModal(page).overlay).toHaveCount(0);
        expect(await stagesOf(page)).toEqual([0, 0, 0, 0, 0, 0]);
        await expect(status(page)).toHaveText('Cleared all 2 scaffold assignment(s).');
        expect(await badges(page)).toEqual(['', '', '', '', '', '']);
        expect((await hook(page, 'getStages')).config.levelCount).toBe(3);
    });
});

test.describe('@C09 Stages: the Result view', () => {
    test('the Result view has its own switch and shares the previewed stage, the modes and the word strip with Sync; the preview frame follows the stage', async ({ page }) => {
        await timedProject(page);
        // Tile 1 (1.0 to 2.5 s) to stage 1, then stages off again.
        await enabledBox(page).check();
        await levelButton(page, 1).click();
        await navItems(page).nth(0).click();
        await enabledBox(page).uncheck();

        await page.locator('#btn-finish-sync').click();
        await waitForView(page, 'result-view');
        await revealSettings(page);
        // setupResultView builds the trigger strips only after every tile picture has loaded.
        await expect(page.locator('#round-pick-strip .trigger-tile')).toHaveCount(4);
        const resultOn = page.locator('#scaffold-result-enabled');
        const note = page.locator('#scaffold-result-disabled');
        const controls = page.locator('#scaffold-result-controls');
        const preview = '#scaffold-result-preview-buttons';
        const modes = '#scaffold-result-mode-buttons';
        await expect(resultOn).not.toBeChecked();
        await expect(note).toBeVisible();
        await expect(note).toHaveText('Turn this on to preview each practice stage and export a set of practice videos.');
        await expect(controls).toBeHidden();

        await resultOn.check();
        expect((await hook(page, 'getStages')).config).toMatchObject({ enabled: true, previewLevel: 0 });
        await expect(controls).toBeVisible();
        await expect(note).toBeHidden();
        await expect(page.locator(`${preview} button`)).toHaveText(['Full support', 'Stage 1', 'Stage 2', 'Stage 3']);
        expect(await pressed(page, preview)).toEqual(['Full support']);
        await expect(page.locator('#scaffold-result-mode-level')).toHaveText('1');
        await expect(page.locator(`${modes} button`)).toHaveText(MODES);
        expect(await pressed(page, modes)).toEqual(['Picture only']);
        await expect(page.locator('#scaffold-result-band-value')).toHaveText('bottom 30% of the tile');

        // The preview frame at 1.5 s, while tile 1 plays, follows the stage and its mode.
        const frame = () => hook(page, 'frameAtSize', 1.5, 360);
        const full = await frame();
        await previewButton(page, 'Stage 1', preview).click();
        expect((await hook(page, 'getStages')).config.previewLevel).toBe(1);
        await expect(page.locator('#scaffold-result-mode-level')).toHaveText('1');
        const pictureOnly = await frame();
        expect(pictureOnly === full, 'stage 1 frame equals the full-support frame').toBe(false);
        await modeButton(page, 'Word only', modes).click();
        expect((await hook(page, 'getStages')).config.levelModes[0]).toBe('word');
        const wordOnly = await frame();
        expect(wordOnly === full || wordOnly === pictureOnly, 'word-only frame equals an earlier frame').toBe(false);
        await previewButton(page, 'Full support', preview).click();
        expect((await frame()) === full, 'full-support frame drawn again is the same').toBe(true);

        // The Result word strip is the same setting.
        await page.locator('#scaffold-result-word-band').focus();
        await page.keyboard.press('End');
        expect((await hook(page, 'getStages')).config.wordBand).toBe(0.5);
        await expect(page.locator('#scaffold-result-band-value')).toHaveText('bottom 50% of the tile');

        // Back in Sync, the switch, the previewed stage, the modes and the band match.
        await previewButton(page, 'Stage 2', preview).click();
        await page.locator('#back-to-sync-from-result').click();
        await syncReady(page);
        await expect(enabledBox(page)).toBeChecked();
        expect(await pressed(page, '#scaffold-preview-buttons')).toEqual(['Stage 2']);
        await expect(page.locator('#scaffold-mode-level')).toHaveText('2');
        await expect(page.locator('#scaffold-word-band')).toHaveValue('50');
        expect(await masks(page)).toEqual(['word', '', '', '']);
        expect(await badges(page)).toEqual(['S1', '', '', '']);
    });
});
