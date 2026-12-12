// Undo and Redo of a project whose tiles carry pictures of their own (slice A, review
// follow-ups). Putting a snapshot back decodes each tile's picture, so it is the one
// place the rebuild waits for the browser: two presses before the first has finished
// must not mix two rebuilds, and the pictures it brings back are the tiles' own, so a
// project is the same project after Undo as before it (Finish, which rebuilds the
// song only when something changed, asks nothing).

import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './support/test';
import { hook, openApp, undoInfo } from './support/app';
import { ROOT } from './support/fixtures';
import { revealSettings } from './support/settings';
import { loadAndWait, settle } from './migration/helpers';
import { makePng } from './characterisation/upload-define-helpers';
import {
    backToDefine, confirmModal, finishOrder, freshProject, openOrder, orderReady, recordTaps, replacePicture, stagesSwitch, syncReady, timings,
} from './characterisation/c06-09-helpers';
import { undoButton } from './characterisation/c12-16-helpers';

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Read until two reads a moment apart agree: whatever the page was still doing (decoding pictures for an Undo) is over. */
async function settledRead<T>(read: () => Promise<T>): Promise<T> {
    let last = JSON.stringify(await read());
    for (let i = 0; i < 40; i++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        const next = JSON.stringify(await read());
        if (next === last) return JSON.parse(next);
        last = next;
    }
    throw new Error('the page kept changing');
}

test.describe('@C13 Undo and Redo of a project whose tiles carry pictures', () => {
    const PICTURE = `data:image/png;base64,${makePng(16, 16, (x, y) => [x * 15, y * 15, 128]).toString('base64')}`;
    const micro = fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.0/micro.json'), 'utf8');
    const pictured = (): string => {
        const file = JSON.parse(micro);
        for (const tile of [0, 1, 2, 3]) file.pages[0].symbols[tile].customImageBase64 = PICTURE;
        return JSON.stringify(file);
    };

    /** Which tiles of the first page have a picture of their own. */
    const pictureTiles = async (page: import('@playwright/test').Page): Promise<number[]> =>
        (await hook(page, 'getPages'))[0].tiles.flatMap((t, i) => (t.custom ? [i] : []));

    /** What the project is: its pages and which tiles have a picture, the reading order, and the song's times. */
    const shape = async (page: import('@playwright/test').Page) => ({
        pages: (await hook(page, 'getPages')).map((p) => p.tiles.map((t) => t.custom)),
        order: await hook(page, 'getOrder'),
        timings: await hook(page, 'getTimings'),
    });

    test('two Undos pressed together leave one project, not two joined', { tag: ['@KD61'] }, async ({ page }) => {
        await openApp(page);
        await loadAndWait(page, pictured(), { name: 'pictured.json' });
        await settle(page);
        await revealSettings(page);   // the Result view starts with its settings shut
        // Two edits that take a snapshot each (the Result switch), so there are two Undos to press.
        const stagesOnResult = page.locator('#scaffold-result-enabled');
        await stagesOnResult.setChecked(!(await stagesOnResult.isChecked()));
        await stagesOnResult.setChecked(!(await stagesOnResult.isChecked()));
        expect(await undoInfo(page)).toMatchObject({ depth: 3, redoDepth: 0 });
        const before = await shape(page);
        expect(before.pages, 'four tiles with a picture').toEqual([before.pages[0].map((_, i) => i < 4)]);

        // Both presses before the first has finished putting the pictures back.
        await page.evaluate(() => { const undo = document.getElementById('btn-global-undo')!; undo.click(); undo.click(); });
        expect(await settledRead(() => shape(page)), 'the project after both Undos').toEqual(before);
        expect(await undoInfo(page)).toMatchObject({ depth: 1, redoDepth: 2 });
    });

    test('after Undo, Finish with the order left as it was asks nothing and keeps the timings', { tag: ['@KD13'] }, async ({ page }) => {
        // A project with no order drawn (every tile, in page order), a picture of its own on one tile and every time recorded.
        await freshProject(page);
        await openOrder(page);
        await finishOrder(page);
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await backToDefine(page);
        await replacePicture(page, 0, 'pictures/custom-1.png');
        await openOrder(page);
        await finishOrder(page);
        await recordTaps(page, range(0, 16).map((k) => 0.4 + 0.4 * k));
        const recorded = await timings(page);
        expect(recorded.every(([start, end]) => end > start)).toBe(true);
        expect(await pictureTiles(page), 'one tile has a picture of its own').toEqual([0]);

        // The first snapshot, taken from Define as the sensitivity slider is let go (it takes one, whether or not the value moved), then back on to Sync.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await backToDefine(page);
        await page.locator('#grid-sensitivity').dispatchEvent('change');
        expect(await undoInfo(page)).toMatchObject({ depth: 1 });
        await openOrder(page);
        await finishOrder(page);
        expect(await timings(page), 'the recording survives the round trip').toEqual(recorded);

        // An edit that takes a snapshot (it also writes the order out in full), and Undo: the project is put back from the first.
        await stagesSwitch(page).check();
        expect(await undoInfo(page)).toMatchObject({ depth: 2 });
        await undoButton(page).click();
        expect(await settledRead(() => timings(page)), 'the recording after Undo').toEqual(recorded);
        expect(await hook(page, 'getOrder'), 'still no order drawn').toEqual({ steps: [], count: 16 });
        expect(await settledRead(() => pictureTiles(page)), 'the picture is still on its tile').toEqual([0]);

        // Back to Order and straight on again: nothing changed, so nothing is asked and nothing is lost.
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        await page.locator('#btn-finish-order').click();
        await expect(confirmModal(page).overlay, 'a question about discarding the recording').toHaveCount(0);
        await syncReady(page);
        expect(await timings(page)).toEqual(recorded);
    });
});
