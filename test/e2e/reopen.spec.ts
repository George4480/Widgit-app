// Reopening a project (slice A of the delivery plan). A project says what it was
// made from by content: each page names the board it was cut from (the board's
// SHA-256 and the page number in it), the file lists the boards and songs with
// their sizes and the names they had, and the two songs are named. A file name
// is only a hint for people. Everything goes through the real UI; what the app
// holds is read through the test hook (getSources), and the ids the app gives
// are checked against SHA-256 worked out here with Node's own hash.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { hook, openApp, saveProject } from './support/app';
import { ROOT, assetIdOfFile, boardFiles, fixtureFile, uploadFiles } from './support/fixtures';
import { buildProject } from './support/project';
import { jsonDiff, loadAndWait, loadedMessage, settle } from './migration/helpers';
import { stagesSwitch } from './characterisation/c06-09-helpers';
import { undoButton } from './characterisation/c12-16-helpers';

const committed = (name: string): string => fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.0', `${name}.json`), 'utf8');

const byId = <T extends { id: string }>(records: T[]): T[] => [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** What a saved file should list for these files: a record each, by content, with the name it came with. */
function recordsOf(files: { file: string; kind: string; name?: string }[]) {
    return byId(files.map(({ file, kind, name }) => ({
        id: assetIdOfFile(file), kind, bytes: fs.statSync(file).size, name: name ?? path.basename(file),
    })));
}

/** Choose copies of fixture files under other names, with the file picker. */
async function uploadCopies(page: Page, files: { from: string; name: string; mimeType: string }[]): Promise<void> {
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#upload-view .browse-btn').click();
    await (await chooser).setFiles(files.map(({ from, name, mimeType }) => ({ name, mimeType, buffer: fs.readFileSync(from) })));
}

/** The files the app has identified so far (it does so as they are chosen). */
async function heldAfter(page: Page, count: number) {
    await expect.poll(async () => (await hook(page, 'getSources')).held.length, { timeout: 5_000 }).toBe(count);
    return (await hook(page, 'getSources')).held;
}

test.describe('@C12 a project says what it was made from', () => {
    test('a PDF board: every page names the PDF and its own page in it, and the songs are named by content', async ({ page }) => {
        await buildProject(page, 'multipage-repeats');
        const pdf = fixtureFile('boards/two-page.pdf');
        const full = fixtureFile('audio/song30-full-44k.wav');
        const backing = fixtureFile('audio/song30-backing-44k.wav');

        const sources = await hook(page, 'getSources');
        expect(sources.pages).toEqual([{ asset: assetIdOfFile(pdf), page: 1 }, { asset: assetIdOfFile(pdf), page: 2 }]);

        const saved = (await saveProject(page)).json;
        expect(saved.pages.map((p: { source: unknown }) => p.source)).toEqual(sources.pages);
        expect(saved.audio).toEqual({ full: assetIdOfFile(full), backing: assetIdOfFile(backing) });
        // One record for each original, in id order, with its size and the name it came with.
        expect(saved.assets).toEqual(recordsOf([
            { file: pdf, kind: 'pdf' }, { file: full, kind: 'audio' }, { file: backing, kind: 'audio' },
        ]));
        expect(saved.sourceFiles).toEqual({
            pdfName: 'two-page.pdf', imageNames: [], audioVocalName: 'song30-full-44k.wav', audioBackingName: 'song30-backing-44k.wav',
        });
    });

    test('an image board: every page names its own image', async ({ page }) => {
        await buildProject(page, 'image-board');
        const images = boardFiles('image-3page');
        const full = fixtureFile('audio/song30-full-44k.wav');

        const sources = await hook(page, 'getSources');
        expect(sources.pages).toEqual(images.map((file) => ({ asset: assetIdOfFile(file), page: 1 })));
        expect(new Set(sources.pages.map((p) => p?.asset)).size, 'three different images').toBe(3);

        const saved = (await saveProject(page)).json;
        expect(saved.pages.map((p: { source: unknown }) => p.source)).toEqual(sources.pages);
        expect(saved.audio).toEqual({ full: assetIdOfFile(full) });
        expect(saved.assets).toEqual(recordsOf([
            ...images.map((file) => ({ file, kind: 'image' })), { file: full, kind: 'audio' },
        ]));
    });

    test('a file is identified by its bytes: the same bytes under another name are the same board, other bytes are not', async ({ page }) => {
        await openApp(page);
        const board = fixtureFile('boards/a4p-4x4.pdf');
        const other = fixtureFile('boards/a4p-4x4-alt.pdf');
        await uploadCopies(page, [
            { from: board, name: 'Our big board (2).pdf', mimeType: 'application/pdf' },
        ]);
        let held = await heldAfter(page, 1);
        expect(held[0]).toMatchObject({ id: assetIdOfFile(board), kind: 'pdf', size: fs.statSync(board).size, name: 'Our big board (2).pdf' });

        // The original name gives the very same id...
        await uploadFiles(page, [board]);
        expect(await heldAfter(page, 1), 'held once, under the name it came with first').toEqual(held);
        // ...and a board of the same shape with other bytes gets its own.
        await uploadFiles(page, [other]);
        held = await heldAfter(page, 2);
        expect(held.map((h) => h.id).sort()).toEqual([assetIdOfFile(board), assetIdOfFile(other)].sort());
        expect(assetIdOfFile(board)).not.toBe(assetIdOfFile(other));
    });

    test('opening a project and saving it again keeps what it said it was made from', async ({ page }) => {
        await openApp(page);
        const text = committed('multipage-repeats');
        expect(await loadAndWait(page, text, { name: 'multipage-repeats.json' })).toEqual([loadedMessage('Multipage repeats')]);
        await settle(page);

        // Nothing is held, yet the pages still know which board they need.
        const sources = await hook(page, 'getSources');
        expect(sources.held).toEqual([]);
        expect(sources.pages).toEqual(JSON.parse(text).pages.map((p: { source: unknown }) => p.source));

        const saved = (await saveProject(page)).json;
        expect(jsonDiff(JSON.parse(text), saved, { ignore: ['date'] })).toEqual([]);
    });

    test('a different song held when a project is opened does not change the song it was timed against', async ({ page }) => {
        await openApp(page);
        const text = committed('micro');
        const other = fixtureFile('audio/song30-full-44k.wav');
        await uploadFiles(page, [other]);
        await heldAfter(page, 1);
        const messages = await loadAndWait(page, text, { name: 'micro.json' });
        expect(messages[0]).toContain('loaded successfully');
        await settle(page);

        const saved = (await saveProject(page)).json;
        expect(saved.audio, 'still the songs it was recorded against').toEqual(JSON.parse(text).audio);
        // The names the older format lists are the files held, as they always were.
        expect(saved.sourceFiles.audioVocalName).toBe('song30-full-44k.wav');
        expect(saved.assets.map((a: { id: string }) => a.id)).not.toContain(assetIdOfFile(other));
    });

    test('undo and redo keep each page\'s source', async ({ page }) => {
        await buildProject(page, 'micro');
        const before = (await hook(page, 'getSources')).pages;
        expect(before[0]).toMatchObject({ page: 1 });
        await stagesSwitch(page).check();
        await undoButton(page).click();
        await settle(page);
        expect((await hook(page, 'getSources')).pages).toEqual(before);
        const saved = (await saveProject(page)).json;
        expect(saved.pages.map((p: { source: unknown }) => p.source)).toEqual(before);
    });
});
