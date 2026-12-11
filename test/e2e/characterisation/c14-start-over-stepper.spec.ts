// Row 14: Start over (the Result view's ↺ Start Over, index.tsx 943) and the
// progress stepper (updateStepper, index.tsx 2766; its clicks at 587). The
// stepper on the Define and Order views, the jump back from Order to Refine
// Grid and the hidden stepper in board mode are in c01-modes.spec.ts.

import { test, expect } from '../support/test';
import { hook, openApp, undoInfo } from '../support/app';
import { confirmModal, orderReady, syncReady, untimedSync } from './c06-09-helpers';
import { defineReady } from './upload-define-helpers';
import {
    appReloaded, doneConnectors, editableState, openSaved, redoButton, saveButton, shownViews, stepButton, stepperState,
    undoButton,
} from './c12-16-helpers';

const STEPS = [
    ['upload-view', 'Upload', 'Upload your songboard and audio'],
    ['define-symbols-view', 'Refine Grid', 'Refine the symbol grid'],
    ['order-view', 'Set Order', 'Set the reading order'],
    ['sync-view', 'Sync', 'Record and fine-tune timing'],
    ['result-view', 'Export', 'Preview and export the video'],
];
const AT_RESULT = ['✓ done', '✓ done enabled', '✓ done enabled', '✓ done enabled', '5 active'];

/** What Start over must leave alone when it is cancelled. */
async function project(page: import('@playwright/test').Page) {
    return { view: await hook(page, 'getView'), state: await editableState(page), files: await hook(page, 'getFiles'), undo: await undoInfo(page) };
}

test.describe('@C14 Start over', () => {
    test('asks first; Cancel and a click on the backdrop keep everything', async ({ page }) => {
        await openSaved(page, 'micro');
        const button = page.locator('#reset-button');
        await expect(button).toHaveText('Start Over');
        await expect(button).toHaveAttribute('title', 'Start a completely new project');
        const before = await project(page);
        const modal = confirmModal(page);

        await button.click();
        await expect(modal.title).toHaveText('🔄 Start a completely new project?');
        await expect(modal.body).toHaveText('This discards your current song — all tiles, ordering and recorded timings — and reloads the app from scratch. Make sure you\'ve exported or saved anything you want to keep first.');
        expect(await modal.buttons.allTextContents()).toEqual(['Cancel', 'Start over']);
        // The safe button has the focus; the action is drawn in red.
        await expect(modal.button('Cancel')).toBeFocused();
        await expect(modal.button('Start over')).toHaveCSS('background-color', 'rgb(234, 67, 53)');
        await modal.button('Cancel').click();
        await expect(modal.overlay).toHaveCount(0);
        expect(await project(page)).toEqual(before);

        await button.click();
        await modal.overlay.click({ position: { x: 5, y: 5 } });
        await expect(modal.overlay).toHaveCount(0);
        expect(await project(page)).toEqual(before);
        expect(await shownViews(page)).toEqual(['result-view']);
    });

    test('confirming reloads the app into a new, empty project', async ({ page }) => {
        await openSaved(page, 'micro');
        await page.locator('#reset-button').click();
        const reloaded = page.waitForEvent('load');
        await confirmModal(page).button('Start over').click();
        await reloaded;
        await appReloaded(page);

        expect(await hook(page, 'getView')).toEqual({ view: 'upload-view', mode: 'karaoke', page: 0, title: '' });
        expect(await shownViews(page)).toEqual(['upload-view']);
        expect(await hook(page, 'getPages')).toEqual([]);
        expect(await hook(page, 'getOrder')).toEqual({ steps: [], count: 0 });
        expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: null, backing: null });
        expect(await undoInfo(page)).toEqual({ depth: 0, redoDepth: 0, sizes: [] });
        await expect(page.locator('#input-song-title')).toHaveValue('');
        await expect(page.locator('#generate-button')).toBeDisabled();
        for (const b of [undoButton(page), redoButton(page), saveButton(page)]) await expect(b).toBeDisabled();
        expect(await stepperState(page)).toEqual(['1 active', '2', '3', '4', '5']);
    });
});

test.describe('@C14 the progress stepper', () => {
    test('on a new page Upload is the current step and every step is disabled', async ({ page }) => {
        await openApp(page);
        const nav = page.locator('#progress-stepper');
        await expect(nav).toBeVisible();
        await expect(nav).toHaveAttribute('aria-label', 'Workflow progress');
        expect(await stepperState(page)).toEqual(['1 active', '2', '3', '4', '5']);
        expect(await doneConnectors(page)).toBe(0);
        for (const [view, label, title] of STEPS) {
            const step = stepButton(page, view);
            await expect(step).toHaveAttribute('type', 'button');
            await expect(step).toHaveAttribute('title', title);
            await expect(step.locator('.step-label')).toHaveText(label);
        }
        // Known defect: see known-defects/project-undo-settings.spec.ts (no
        // aria-current, so screen readers cannot tell which step is current).
        // Light theme: the current step is a lavender tile, ringed in indigo, with ink
        // lettering and an indigo number badge; the others are muted.
        await expect(stepButton(page, 'upload-view')).toHaveCSS('background-color', 'rgb(199, 195, 255)');
        await expect(stepButton(page, 'upload-view')).toHaveCSS('color', 'rgb(27, 23, 64)');
        await expect(stepButton(page, 'upload-view').locator('.step-dot')).toHaveCSS('background-color', 'rgb(79, 70, 229)');
        await expect(stepButton(page, 'order-view')).toHaveCSS('color', 'rgb(74, 71, 132)');
    });

    test('Sync and Export: every earlier step is done, and each done step after Upload is enabled', async ({ page }) => {
        await untimedSync(page);
        expect(await stepperState(page)).toEqual(['✓ done', '✓ done enabled', '✓ done enabled', '4 active', '5']);
        expect(await doneConnectors(page)).toBe(3);
        // Done steps carry a green dot.
        await expect(stepButton(page, 'order-view').locator('.step-dot')).toHaveCSS('background-color', 'rgb(0, 120, 90)');
        await page.locator('#btn-finish-sync').click();
        await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
        expect(await stepperState(page)).toEqual(AT_RESULT);
        expect(await doneConnectors(page)).toBe(4);
        // The current step is disabled like the steps after it.
        await expect(stepButton(page, 'result-view')).toBeDisabled();
    });

    test('a done step opens its view; the steps after it are then disabled, and Upload never is enabled', async ({ page }) => {
        await openSaved(page, 'micro');
        expect(await stepperState(page)).toEqual(AT_RESULT);

        await stepButton(page, 'sync-view').click();
        await syncReady(page);
        expect(await shownViews(page)).toEqual(['sync-view']);
        // Recorded as it is: jumping back leaves no way forward on the stepper; the Next buttons lead on.
        expect(await stepperState(page)).toEqual(['✓ done', '✓ done enabled', '✓ done enabled', '4 active', '5']);
        expect(await doneConnectors(page)).toBe(3);

        await stepButton(page, 'order-view').click();
        await orderReady(page);
        expect(await shownViews(page)).toEqual(['order-view']);
        expect(await stepperState(page)).toEqual(['✓ done', '✓ done enabled', '3 active', '4', '5']);

        await stepButton(page, 'define-symbols-view').click();
        await defineReady(page);
        expect(await shownViews(page)).toEqual(['define-symbols-view']);
        expect(await stepperState(page)).toEqual(['✓ done', '2 active', '3', '4', '5']);
        expect(await doneConnectors(page)).toBe(1);
        await expect(stepButton(page, 'upload-view')).toBeDisabled();

        // Moving on again with the Next buttons marks the steps done again.
        await page.locator('#btn-goto-order').click();
        await orderReady(page);
        await page.locator('#btn-finish-order').click();
        await syncReady(page);
        await page.locator('#btn-finish-sync').click();
        await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
        expect(await stepperState(page)).toEqual(AT_RESULT);
        // Nothing was lost on the way.
        expect((await hook(page, 'getTimings')).map((t) => Math.round(t.start * 1000) / 1000)).toEqual([1, 2.5, 4, 5.5]);
    });
});
