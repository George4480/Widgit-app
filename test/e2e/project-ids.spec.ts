// Project ids (format 0.2.0). Every source tile has an id, and so has every
// occurrence of a tile in the reading order. An id belongs to its tile or
// occurrence for as long as that exists: repeating, inserting, removing,
// reordering, finishing, undoing, redoing, saving and loading never move a mark
// or a recorded time onto another one. Everything goes through the real UI, on
// the reference project with two pages, repeated tiles, a custom picture, three
// stages and a recording; the ids are read through the test hook (getIds), which
// the committed expected states do not list.
//
// Reordering is the one edit where a recorded time does not follow its
// occurrence, by design: the app keeps each time pinned to its slot in the song
// ("the symbols shuffle, the timeline stays monotonic"), while the stage marks
// travel with the step. The test asserts that behaviour as it stands.

import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { hook, openApp } from './support/app';
import { buildProject } from './support/project';
import { loadAndWait, loadedMessage, saveAnyway, settle } from './migration/helpers';
import { confirmModal, finishOrder, orderReady, round4, stripButton, stripItems, tapTiles } from './characterisation/c06-09-helpers';
import { redoButton, undoButton } from './characterisation/c12-16-helpers';
import { clickTile, defineReady, deleteButton } from './characterisation/upload-define-helpers';

interface Occurrence { id: string; page: number; sym: number; level: number; start: number; end: number }
type Identity = Pick<Occurrence, 'id' | 'page' | 'sym' | 'level'>;

/** The reading order with each step's id, stage mark and recorded time. */
async function occurrences(page: Page): Promise<Occurrence[]> {
    const ids = await hook(page, 'getIds');
    const order = await hook(page, 'getOrder');
    const stages = await hook(page, 'getStages');
    const times = await hook(page, 'getTimings');
    expect(order.steps, 'one id for every step').toHaveLength(ids.steps.length);
    return ids.steps.map((id, i) => ({
        id,
        page: order.steps[i].page,
        sym: order.steps[i].sym,
        level: stages.steps[i],
        start: round4(times[i]?.start ?? NaN),
        end: round4(times[i]?.end ?? NaN),
    }));
}

/** Which tile and mark each occurrence has, without its time. */
const identity = (list: Occurrence[]): Identity[] => list.map(({ id, page, sym, level }) => ({ id, page, sym, level }));
const times = (list: Occurrence[]): [number, number][] => list.map((o) => [o.start, o.end]);

/** Every tile and step has an id, none repeats, and the counters are ahead of all of them. */
async function expectSound(page: Page, label: string): Promise<void> {
    const ids = await hook(page, 'getIds');
    const tiles = ids.tiles.flat();
    expect(tiles.every((id) => /^t\d+$/.test(id)), `${label}: every tile has an id`).toBe(true);
    expect(new Set(tiles).size, `${label}: tile ids are unique`).toBe(tiles.length);
    expect(ids.steps.every((id) => /^o\d+$/.test(id)), `${label}: every step has an id`).toBe(true);
    expect(new Set(ids.steps).size, `${label}: step ids are unique`).toBe(ids.steps.length);
    const top = (list: string[]) => Math.max(0, ...list.map((id) => Number(id.slice(1))));
    expect(ids.counters.tile, `${label}: tile counter`).toBeGreaterThan(top(tiles));
    expect(ids.counters.occurrence, `${label}: step counter`).toBeGreaterThan(top(ids.steps));
    // The tiles of the song carry the id of the step they were made from.
    expect(ids.flat, `${label}: each tile of the song knows its step`).toEqual(ids.steps);
}

async function toView(page: Page, view: 'order-view' | 'define-symbols-view'): Promise<void> {
    await page.locator(`#progress-stepper .stepper-step[data-step-view="${view}"]`).click();
    if (view === 'order-view') await orderReady(page);
    else await defineReady(page);
}

test.describe('@C12 ids stay with their tile or occurrence', () => {
    test('through the Order edits, undo and redo, Finish, and save and load', async ({ page }) => {
        await buildProject(page, 'multipage-repeats');
        await expectSound(page, 'built');
        const built = await occurrences(page);
        expect(built).toHaveLength(23);
        // Ids count up in the order the steps were made, and the stage marks sit with them.
        expect(built.map((o) => o.id)).toEqual(Array.from({ length: 23 }, (_, i) => `o${i + 1}`));
        expect(Object.fromEntries(built.filter((o) => o.level > 0).map((o) => [o.id, o.level])))
            .toEqual({ o2: 1, o14: 1, o5: 2, o18: 2, o8: 3, o13: 3, o20: 3, o23: 3 });
        expect(built.every((o) => o.end > o.start), 'every step is timed').toBe(true);

        await toView(page, 'order-view');
        const { page: shown } = await hook(page, 'getView');
        const items = stripItems(page);
        await expect(items).toHaveCount(23);

        // Repeating a tile adds a step with a new id; the others are as they were.
        await tapTiles(page, [3]);
        const repeated = await occurrences(page);
        expect(repeated.slice(0, 23), 'the first 23 are untouched').toEqual(built);
        expect(repeated[23]).toMatchObject({ id: 'o24', page: shown, sym: 3, level: 0 });
        await expectSound(page, 'repeated');

        // Removing a step takes its id, mark and time with it, and nothing else changes.
        await stripButton(items.nth(5), '×').click();
        const removed = await occurrences(page);
        expect(removed).toEqual(repeated.filter((_, i) => i !== 5));
        expect(removed.some((o) => o.id === 'o6')).toBe(false);
        await expectSound(page, 'removed');

        // Inserting before step 3 gives the newcomer a new id. Only the step before it can lose
        // part of its window (the app carves the newcomer's time out of it).
        await stripButton(items.nth(2), '＋').click();
        await tapTiles(page, [7]);
        await page.locator('#order-sequence-strip .insert-caret .seq-btn.insert-active').click();
        const inserted = await occurrences(page);
        expect(inserted).toHaveLength(removed.length + 1);
        const added = inserted[2];
        expect(added).toMatchObject({ id: 'o25', page: shown, sym: 7, level: 0 });
        expect(identity(inserted.filter((o) => o.id !== 'o25'))).toEqual(identity(removed));
        expect(times(inserted.filter((o) => o.id !== 'o25').filter((_, i) => i !== 1)))
            .toEqual(times(removed.filter((_, i) => i !== 1)));
        await expectSound(page, 'inserted');

        // Moving a step later takes its id, tile and mark with it, but each recorded time stays
        // in its slot of the song.
        await stripButton(items.nth(0), '›').click();
        const moved = await occurrences(page);
        expect(identity(moved)).toEqual(identity([inserted[1], inserted[0], ...inserted.slice(2)]));
        expect(times(moved), 'the times stay in their slots').toEqual(times(inserted));
        await expectSound(page, 'moved');

        // Undo and redo bring the same ids back with the same marks and times.
        await undoButton(page).click();
        expect(await occurrences(page)).toEqual(inserted);
        await expectSound(page, 'undone');
        await redoButton(page).click();
        expect(await occurrences(page)).toEqual(moved);
        await expectSound(page, 'redone');

        // The order still matches the song, so Finish keeps everything, ids included.
        await finishOrder(page);
        expect(await occurrences(page)).toEqual(moved);
        await expectSound(page, 'finished');

        // Saved, then loaded in a fresh page: the same ids, marks and times, the same tile ids.
        const before = await hook(page, 'getIds');
        const saved = await saveAnyway(page);
        expect(saved.version).toBe('0.2.0');
        expect(saved.globalSequence.map((s: { id: string }) => s.id)).toEqual(moved.map((o) => o.id));
        await openApp(page);
        expect(await loadAndWait(page, JSON.stringify(saved), { name: 'multipage-repeats.json' })).toEqual([loadedMessage('Multipage repeats')]);
        await settle(page);
        expect(await occurrences(page)).toEqual(moved);
        const after = await hook(page, 'getIds');
        expect(after.tiles).toEqual(before.tiles);
        expect(after.counters).toEqual(before.counters);
        await expectSound(page, 'loaded');
    });

    // KD56: until the project loader, these edits left the song's tile list as it was, so the steps
    // that remained were paired with other steps' recorded times.
    test('through the Define edits: deleting a tile, clearing a page and detecting it again remove only the steps made from it', {
        tag: ['@KD56', '@C05'],
    }, async ({ page }) => {
        await buildProject(page, 'multipage-repeats');
        const built = await occurrences(page);
        const tilesBuilt = (await hook(page, 'getIds')).tiles;
        await toView(page, 'define-symbols-view');
        const { page: shown } = await hook(page, 'getView');
        const other = shown === 0 ? 1 : 0;

        // Delete the second tile of the page on show. Its steps go, with their marks and times;
        // the later tiles of that page move up one place, and every other step is as it was.
        await clickTile(page, 1);
        await deleteButton(page).click();
        const deleted = await occurrences(page);
        const gone = built.filter((o) => o.page === shown && o.sym === 1);
        expect(gone.length, 'the tile was used').toBeGreaterThan(0);
        const survivors = built.filter((o) => !(o.page === shown && o.sym === 1))
            .map((o) => (o.page === shown && o.sym > 1 ? { ...o, sym: o.sym - 1 } : o));
        expect(deleted).toEqual(survivors);
        const tilesDeleted = (await hook(page, 'getIds')).tiles;
        expect(tilesDeleted[shown], 'the other tiles keep their ids').toEqual(tilesBuilt[shown].filter((_, i) => i !== 1));
        expect(tilesDeleted[other]).toEqual(tilesBuilt[other]);
        await expectSound(page, 'tile deleted');

        // Clear the page on show: only the steps made from its tiles go.
        await page.locator('#btn-clear-page').click();
        await confirmModal(page).button('Clear tiles').click();
        await expect(confirmModal(page).overlay).toHaveCount(0);
        const cleared = await occurrences(page);
        expect(cleared).toEqual(deleted.filter((o) => o.page !== shown));
        const tilesCleared = (await hook(page, 'getIds')).tiles;
        expect(tilesCleared[shown]).toEqual([]);
        expect(tilesCleared[other], 'the other page keeps its tile ids').toEqual(tilesBuilt[other]);
        await expectSound(page, 'page cleared');

        // Detecting the page again makes new tiles: none of them reuses an id of the old ones, and
        // the steps of the other page are still as they were.
        await page.locator('#grid-sensitivity').fill('230');
        await expect.poll(async () => (await hook(page, 'getIds')).tiles[shown].length).toBeGreaterThan(0);
        const tilesDetected = (await hook(page, 'getIds')).tiles;
        expect(tilesDetected[shown].filter((id) => tilesBuilt[shown].includes(id)), 'new tiles, new ids').toEqual([]);
        expect(tilesDetected[other]).toEqual(tilesBuilt[other]);
        expect(await occurrences(page)).toEqual(cleared);
        await expectSound(page, 'detected again');

        // Fill finds the same tiles in the same places, and a tile found again is the same tile.
        await page.locator('#btn-autocomplete-grid').click();
        expect((await hook(page, 'getIds')).tiles).toEqual(tilesDetected);
    });
});
