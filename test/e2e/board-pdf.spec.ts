// The board PDF of an uploaded board keeps the paper the board came on (KD102). A board made in the app is a sheet of A4,
// and its PDF is A4 at Actual size (KD101): the Rhythm, Pitch and Notation tests read their own boards' PDFs, and C11 a
// board begun with Create Symbol Board. A page from an uploaded PDF is printed at that page's own size; a page from a
// picture at 96 pixels to the inch, the size a browser shows it. Either way the page is turned as its picture is, so a
// wide board is a wide page, and the whole of it is on the paper.
//
// An uploaded board reaches the board PDF where the board tools show: on a Create page, by opening a project made from it
// there and giving the page its board again, as here. In See Song the board tools show only for a board begun with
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
 * In See Song, `file` uploaded as the board with a song, made into a project and saved; then, on the Rhythm Create page,
 * the project opened and its board dropped on the page, as the report on it asks.
 */
async function uploadedBoardOnCreate(page: Page, file: string, mimeType: string): Promise<void> {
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
    expect(await dropFiles(page, '#define-canvas', [{ path: file, name: path.basename(file), mimeType }]), 'the drop is taken').toBe(true);
    await expect.poll(async () => (await hook(page, 'getSources')).pages.every((p: unknown) => p !== null), { timeout: 15_000 }).toBe(true);
    await expect(page.locator('#btn-download-pdf')).toBeVisible();
}

test.describe('the board PDF of an uploaded board @board-pdf', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test.fail('a 16:9 slide uploaded as a PDF prints on a wide page its own size, the whole slide on it the right way up, and so does a page added to it', {
        tag: ['@known-defect', '@KD102', '@C11'],
        annotation: {
            type: 'known-defect',
            description: 'The slide\'s page (960 x 540 pt, read at 1920 x 1080 pixels) is printed on a portrait page of 1440 x 2560 pt: '
                + 'downloadBoardPdf gives jsPDF the pixels in its \'px\' unit (4/3 of a point each) and asks for a portrait page, '
                + 'which jsPDF makes by turning the paper, not the picture; the picture, 2560 x 1440 pt, runs off the paper\'s right edge '
                + 'and leaves its lower part blank.',
        },
    }, async ({ page }) => {
        test.setTimeout(120_000);
        const slide = boardFiles('slide-16x9')[0];
        expect(manifest().boards['slide-16x9'].pages.map((p) => [p.width, p.height]), 'the slide, in points').toEqual([[960, 540]]);
        await uploadedBoardOnCreate(page, slide, 'application/pdf');
        // A PDF's page is read at 2 pixels to the point.
        const read = { width: 1920, height: 1080 };
        expect((await hook(page, 'getPages')).map((p) => [p.width, p.height])).toEqual([[read.width, read.height]]);
        const one = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(one, 'a PDF page for the board\'s page').toHaveLength(1);
        expectOwnSheet(one[0], { width: 960, height: 540 }, read, 'the slide');

        // Add page makes a blank page the first page's size, and it is printed on the same paper.
        await page.locator('#btn-add-page').click();
        await expect.poll(async () => (await hook(page, 'getPages')).length).toBe(2);
        const two = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(two, 'a PDF page for each of the board\'s pages').toHaveLength(2);
        two.forEach((paper, i) => expectOwnSheet(paper, { width: 960, height: 540 }, read, `page ${i + 1}`));
    });

    test.fail('a board uploaded as a picture prints at 96 pixels to the inch, the size a browser shows it, the whole picture on the page', {
        tag: ['@known-defect', '@KD102', '@C11'],
        annotation: {
            type: 'known-defect',
            description: 'The picture\'s page (1000 x 1414 pixels) is printed on a page of 1333.33 x 1885.33 pt: downloadBoardPdf gives '
                + 'jsPDF the pixels in its \'px\' unit, which jsPDF takes as 4/3 of a point, not the 3/4 of a point a pixel is at 96 to the inch.',
        },
    }, async ({ page }) => {
        test.setTimeout(120_000);
        const picture = boardFiles('image-3page')[0];
        const pixels = { width: 1000, height: 1414 };
        expect(manifest().boards['image-3page'].pages[0], 'the picture, in pixels').toMatchObject(pixels);
        await uploadedBoardOnCreate(page, picture, 'image/png');
        expect((await hook(page, 'getPages')).map((p) => [p.width, p.height])).toEqual([[pixels.width, pixels.height]]);
        const papers = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(papers, 'a PDF page for the board\'s page').toHaveLength(1);
        expectOwnSheet(papers[0], { width: 750, height: 1060.5 }, pixels, 'the picture');
    });
});
