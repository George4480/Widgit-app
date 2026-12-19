// Exports run one at a time, with every export button right throughout (the plan's criterion B3.6), and what an export
// says reaches a screen reader (B3.9).
//
// B3.6: while an export runs, every export and save button is behind its overlay, inert, and otherwise as it was (none
// is disabled for it); one asked for anyway, here by a script's click on each, starts nothing. Once the export ends,
// made, failed or cancelled, every button is as it was before, and the next export starts at once. A button that was
// disabled (practice videos, with no stage ticked) stays so throughout.
//
// B3.9: the export's screen is a dialog with the focus on it, named by what it is making; how far it has got is a
// progress bar with that value; what changes part of the way through (each stage, packing the videos, cancelling) is
// said in its status; once it is made, the note that says what was saved is said through the page's own status. Each
// is said to a live region that was on the page, and could be read, before the words went in: a region added or shown
// with its words already in it is often not read out (support/live-regions.ts). A failure is See Song's own alert
// dialog, named by what happened and described by it, with the focus on OK; OK gives the focus back to the button.
//
// The keys during an export (B3.4) are tested in known-defects/result-exports.spec.ts, and each failure (B3.5) in
// export-recovery.spec.ts.

import type { Page } from '@playwright/test';
import { hook } from './support/app';
import { exportFile, readExportMessage, setExportSize } from './support/exports';
import { armFault, exportFaults } from './support/export-faults';
import { liveRegionLog, saidOnPage } from './support/live-regions';
import { buildProject } from './support/project';
import { collectDownloads, renderUnderWay } from './characterisation/c10-11-helpers';
import { expect, test } from './support/test';

/** Every button that exports or saves. */
const EXPORT_BUTTONS = [
    '#download-full-mix', '#download-backing', '#btn-export-stages', '#btn-export-progressive',
    '#btn-global-save', '#btn-global-save-package', '#btn-export-manifest',
];

/** Each export and save button: 'enabled' or 'disabled', and ', inert' while it is behind an export's overlay. */
async function buttons(page: Page): Promise<Record<string, string>> {
    return page.evaluate((ids) => Object.fromEntries(ids.map((id) => {
        const b = document.querySelector<HTMLButtonElement>(id)!;
        return [id, (b.disabled ? 'disabled' : 'enabled') + (b.closest('[inert]') ? ', inert' : '')];
    })), EXPORT_BUTTONS);
}

/** Every export and save button the same way. */
const all = (state: string): Record<string, string> => Object.fromEntries(EXPORT_BUTTONS.map((id) => [id, state]));

/** Until no export is running. */
async function exportEnded(page: Page): Promise<void> {
    await expect.poll(async () => (await hook(page, 'getUi')).exporting, { message: 'the export has ended', timeout: 150_000 }).toBe(false);
}

/** Tick the first `n` stages for the practice videos, and untick the rest. The ticks are the page's, not saved. */
async function tickStages(page: Page, n: number): Promise<void> {
    const boxes = page.locator('#stage-export-picker input[type=checkbox]');
    const count = await boxes.count();
    for (let i = 0; i < count; i++) await boxes.nth(i).setChecked(i < n);
}

test.describe('one export at a time, with every export button right throughout (B3.6)', () => {
    test('while an export runs every button is behind it and starts nothing; once it ends, made, failed or cancelled, each is as it was', { tag: ['@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        await page.addInitScript(exportFaults());
        await buildProject(page, 'micro');
        await setExportSize(page, 720);
        expect(await buttons(page), 'before any export').toEqual(all('enabled'));
        const downloads = collectDownloads(page);

        // Made. While the Full video is made (as it plays, so it is still being made after the clicks below), every
        // button is behind its overlay, none disabled; a click on each, by a script, starts nothing.
        await hook(page, 'forceExportPath', 'realtime');
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 20);
        expect(await buttons(page), 'while the Full video is made').toEqual(all('enabled, inert'));
        for (const id of EXPORT_BUTTONS) await page.locator(id).evaluate((b) => (b as HTMLElement).click());
        expect((await hook(page, 'getUi')).exporting, 'the Full video is still being made').toBe(true);
        await exportEnded(page);
        await expect.poll(() => downloads.length, { message: 'the Full video' }).toBe(1);
        await page.waitForTimeout(1_000);   // a save or another video asked for meanwhile would be here by now
        expect(downloads.map((d) => d.name), 'the Full video, and nothing else').toEqual([expect.stringMatching(/^Micro_full\.(webm|mp4)$/)]);
        expect(await buttons(page), 'once the Full video is made').toEqual(all('enabled'));
        await expect(page.locator('#download-full-mix')).toBeFocused();

        // The next starts at once.
        const backing = await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 120 });
        expect(backing.name).toMatch(/^Micro_backing\.(webm|mp4)$/);
        expect(await buttons(page), 'once the Backing video is made').toEqual(all('enabled'));
        await expect.poll(() => downloads.length, { message: 'the Full and Backing videos, collected' }).toBe(2);
        downloads.length = 0;

        // Failed: the same, once its message is closed.
        await armFault(page, 'decode');
        await page.locator('#btn-export-progressive').click();
        expect((await readExportMessage(page, 60_000)).alert).toBe('The song could not be read');
        await exportEnded(page);
        expect(await buttons(page), 'once the failed export is told').toEqual(all('enabled'));
        await expect(page.locator('#btn-export-progressive')).toBeFocused();

        // Cancelled.
        await hook(page, 'forceExportPath', 'realtime');
        await page.locator('#btn-export-stages').click();
        await renderUnderWay(page, 10);
        await page.locator('#btn-cancel-render').click();
        await exportEnded(page);
        expect(await buttons(page), 'once the export is cancelled').toEqual(all('enabled'));
        await expect(page.locator('#btn-export-stages')).toBeFocused();
        await page.waitForTimeout(500);
        expect(downloads.map((d) => d.name), 'nothing from the failed or the cancelled export').toEqual([]);

        // A button that was disabled stays so: with no stage ticked there are no practice videos to make.
        await tickStages(page, 0);
        const noStage = { ...all('enabled'), '#btn-export-stages': 'disabled' };
        expect(await buttons(page), 'with no stage ticked').toEqual(noStage);
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 10);
        expect(await buttons(page), 'while the Full video is made').toEqual({ ...all('enabled, inert'), '#btn-export-stages': 'disabled, inert' });
        await page.locator('#btn-cancel-render').click();
        await exportEnded(page);
        expect(await buttons(page), 'once it ends').toEqual(noStage);
    });
});

test.describe('what an export says reaches a screen reader (B3.9)', () => {
    test('its screen, each step, how it ended: made, failed or cancelled', { tag: ['@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(300_000);
        await page.addInitScript(exportFaults());
        await page.addInitScript(liveRegionLog());
        await buildProject(page, 'micro');
        await setExportSize(page, 720);
        // Two practice videos, recorded as they play, so the screen stays up to be read.
        await tickStages(page, 2);
        await hook(page, 'forceExportPath', 'realtime');
        const downloads = collectDownloads(page);
        const before = (await saidOnPage(page)).length;
        await page.locator('#btn-export-stages').click();
        await renderUnderWay(page, 20);

        // The screen: a dialog with the focus on it, named by what it is making; how far it has got, as a progress bar
        // named the same, with that value; what it is doing now, in its status; and Cancel.
        const overlay = page.locator('#rendering-overlay');
        await expect(overlay).toBeFocused();
        await expect(overlay).toMatchAriaSnapshot(`
          - dialog "Rendering Full support (1 of 2)…":
            - heading "Rendering Full support (1 of 2)…" [level=3]
            - paragraph: /^\\d+%$/
            - progressbar "Rendering Full support (1 of 2)…"
            - paragraph: /^(About \\d+s left|Almost done…)$/
            - status: Rendering Full support (1 of 2)…
            - button "Cancel"
        `);
        const value = await page.locator('#rendering-progress').getAttribute('aria-valuenow');
        const shown = (await page.locator('#rendering-progress-text').textContent())!;
        expect(Number(value), `the bar's value, ${value}, is what it shows (${shown}), give or take its next step`).toBeGreaterThanOrEqual(parseInt(shown, 10) - 1);
        await expect(page.locator('#rendering-progress')).toHaveAttribute('aria-valuemin', '0');
        await expect(page.locator('#rendering-progress')).toHaveAttribute('aria-valuemax', '100');

        // Made: each step said as it came, and then what was saved, each to a region that could already be read.
        await exportEnded(page);
        await expect.poll(() => downloads.map((d) => d.name)).toEqual(['Micro - practice videos.zip']);
        const note = (await page.locator('#save-note p').textContent())!;
        expect(note, 'the note under the app bar').toMatch(/^The ZIP holds (WebM|MP4) videos/);
        await expect.poll(async () => (await saidOnPage(page)).slice(before), { message: 'what was said' }).toEqual([
            { id: 'rendering-status', text: 'Rendering Full support (1 of 2)…', known: true },
            { id: 'rendering-status', text: 'Rendering Stage 1 (2 of 2)…', known: true },
            { id: 'rendering-status', text: 'Packaging the videos…', known: true },
            { id: 'saved-said', text: note, known: true },
        ]);
        await expect(page.locator('#btn-export-stages')).toBeFocused();

        // Failed: See Song's own alert dialog, named by what happened and described by it, with the focus on OK.
        await armFault(page, 'decode');
        await page.locator('#download-full-mix').click();
        const message = page.getByRole('alertdialog');
        await expect(message).toBeVisible({ timeout: 60_000 });
        await expect(message).toMatchAriaSnapshot(`
          - alertdialog "The song could not be read":
            - heading "The song could not be read" [level=3]
            - paragraph: The song's file could not be read, so no video was saved.
            - paragraph: /^Add the song again on the Upload step/
            - button "OK"
        `);
        await expect(message).toHaveAccessibleDescription(/^The song's file could not be read, so no video was saved\. Add the song again/);
        await expect(message.getByRole('button', { name: 'OK' })).toBeFocused();
        // Escape closes it, as OK does.
        await page.keyboard.press('Escape');
        await expect(message).toHaveCount(0);
        await expect(page.locator('#download-full-mix')).toBeFocused();

        // Cancelled: said as Cancel is pressed, and nothing after. Its screen holds nothing an earlier export said.
        const sofar = (await saidOnPage(page)).length;
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 20);
        await expect(page.locator('#rendering-status'), 'not "Packaging the videos…" again').toHaveText('');
        await page.locator('#btn-cancel-render').click();
        await exportEnded(page);
        await page.waitForTimeout(500);
        expect((await saidOnPage(page)).slice(sofar), 'what was said').toEqual([{ id: 'rendering-status', text: 'Cancelling…', known: true }]);
        await expect(page.getByRole('alertdialog')).toHaveCount(0);
        await expect(page.locator('#download-full-mix')).toBeFocused();
    });

    // A region is read out when its words change: the same words put in again change nothing. The note's region is
    // emptied first, and its words go in a moment later, so a second video's note is read as the first was.
    test('the note after each video is said each time, in the same words too', { tag: ['@C11', '@export'] }, async ({ page }) => {
        test.setTimeout(180_000);
        await page.addInitScript(liveRegionLog());
        await buildProject(page, 'micro');
        await setExportSize(page, 720);
        const notes = async () => (await saidOnPage(page)).filter((s) => s.id === 'saved-said');
        for (const n of [1, 2]) {
            await exportFile(page, '#download-backing', { path: 'fast', timeoutSec: 120 });
            await expect.poll(async () => (await notes()).length, { message: `the note, said ${n === 1 ? 'once' : 'again'}` }).toBe(n);
        }
        const note = (await page.locator('#save-note p').textContent())!;
        expect(await notes()).toEqual([
            { id: 'saved-said', text: note, known: true },
            { id: 'saved-said', text: note, known: true },
        ]);
    });
});
