// The board PDF of an uploaded board keeps the paper the board came on (KD102). A board made in the app is a sheet of A4,
// and its PDF is A4 at Actual size (KD101): the Rhythm, Pitch and Notation tests read their own boards' PDFs, and C11 a
// board begun with Create Symbol Board. A page from an uploaded PDF is printed at that page's own size; a page from a
// picture at 96 pixels to the inch, the size a browser shows it. Either way the page is turned as its picture is, so a
// wide board is a wide page, and the whole of it is on the paper.
//
// An uploaded board reaches the board PDF where the board tools show: on a Create page, by opening a project made from it
// there and giving the page its board again, as here. Until the board is back, only the project file says what kind of
// file a page came from, and the paper is the same. In See Song the board tools show only for a board begun with
// Create Symbol Board (C11).

import path from 'node:path';
import type { Page } from '@playwright/test';
import { captureDownload, dropFiles, hook, openApp } from './support/app';
import { boardFiles, createProject, fixtureFile, manifest, uploadFiles } from './support/fixtures';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { expectOwnSheet, readPapers } from './support/pdf';
import { expect, test } from './support/test';

const RHYTHM = '/resource-creator-rhythm/';

/**
 * In See Song, `file` uploaded as the board with a song, made into a project and saved; then the project opened on the
 * Rhythm Create page, which asks for the board to be dropped on it.
 */
async function openedOnCreate(page: Page, file: string): Promise<void> {
    await openApp(page);
    await uploadFiles(page, [file, fixtureFile('audio/song8-full-44k.wav')]);
    await createProject(page);
    const saved = await saveAnyway(page);
    expect(saved.pages.map((p: { source?: unknown }) => !!p.source), 'the page names the file it came from').toEqual([true]);

    await page.goto(RHYTHM);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    const said = await loadAndWait(page, JSON.stringify(saved), { name: 'uploaded-board.json' });
    expect(said.join('\n')).toContain(`Drop "${path.basename(file)}" on the page to put them back.`);
    await expect(page.locator('#btn-download-pdf')).toBeVisible();
}

/** The board dropped on the Create page, as the report on the project asked. */
async function dropBoardBack(page: Page, file: string, mimeType: string): Promise<void> {
    expect(await dropFiles(page, '#define-canvas', [{ path: file, name: path.basename(file), mimeType }]), 'the drop is taken').toBe(true);
    await expect.poll(async () => (await hook(page, 'getSources')).pages.every((p: unknown) => p !== null), { timeout: 15_000 }).toBe(true);
    await expect(page.locator('#btn-download-pdf')).toBeVisible();
}

test.describe('the board PDF of an uploaded board @board-pdf', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('a 16:9 slide uploaded as a PDF prints on a wide page its own size, the whole slide on it the right way up, and so does a page added to it', {
        tag: ['@KD102', '@C11'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        const slide = boardFiles('slide-16x9')[0];
        expect(manifest().boards['slide-16x9'].pages.map((p) => [p.width, p.height]), 'the slide, in points').toEqual([[960, 540]]);
        await openedOnCreate(page, slide);
        // A PDF's page is read at 2 pixels to the point.
        const read = { width: 1920, height: 1080 };
        expect((await hook(page, 'getPages')).map((p) => [p.width, p.height])).toEqual([[read.width, read.height]]);
        // Before its board is dropped back, only the project says the page came from a PDF: it is printed on that paper.
        const before = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(before, 'a PDF page for the board\'s page').toHaveLength(1);
        expectOwnSheet(before[0], { width: 960, height: 540 }, read, 'the slide, before its board is back');

        await dropBoardBack(page, slide, 'application/pdf');
        const one = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(one, 'a PDF page for the board\'s page').toHaveLength(1);
        expectOwnSheet(one[0], { width: 960, height: 540 }, read, 'the slide');

        // Add page makes a blank page the first page's size, and it is printed on the same paper.
        // On a Create page of cards, Add page is in the strip of pages under the tray.
        await page.locator('#make-add-page').click();
        await expect.poll(async () => (await hook(page, 'getPages')).length).toBe(2);
        const two = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(two, 'a PDF page for each of the board\'s pages').toHaveLength(2);
        two.forEach((paper, i) => expectOwnSheet(paper, { width: 960, height: 540 }, read, `page ${i + 1}`));
    });

    test('a board uploaded as a picture prints at 96 pixels to the inch, the size a browser shows it, the whole picture on the page', {
        tag: ['@KD102', '@C11'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        const picture = boardFiles('image-3page')[0];
        const pixels = { width: 1000, height: 1414 };
        expect(manifest().boards['image-3page'].pages[0], 'the picture, in pixels').toMatchObject(pixels);
        await openedOnCreate(page, picture);
        await dropBoardBack(page, picture, 'image/png');
        expect((await hook(page, 'getPages')).map((p) => [p.width, p.height])).toEqual([[pixels.width, pixels.height]]);
        const papers = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(papers, 'a PDF page for the board\'s page').toHaveLength(1);
        expectOwnSheet(papers[0], { width: 750, height: 1060.5 }, pixels, 'the picture');
    });
});
