// Reopening a project (slice A of the delivery plan). A project says what it was
// made from by content: each page names the board it was cut from (the board's
// SHA-256 and the page number in it), the file lists the boards and songs with
// their sizes and the names they had, and the two songs are named. A file name
// is only a hint for people. A board that is the one a project names puts its
// pictures back, whatever it is called and whether it was held before the project
// was opened or dropped on it afterwards; one that only fits a project saved before
// boards were named by content is offered and used only if the person says so.
// Everything goes through the real UI; what the app holds is read through the test
// hook (getSources), and the ids the app gives are checked against SHA-256 worked
// out here with Node's own hash.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { confirmDialog, dropFiles, hook, openApp, reportOf, saveProject, undoInfo } from './support/app';
import { ROOT, assetIdOfFile, boardFiles, fixtureFile, uploadFiles } from './support/fixtures';
import { buildProject, type ProjectSpec } from './support/project';
import { jsonDiff, loadAndWait, reportWithNothingHeld, SAID, saveAnyway, settle } from './migration/helpers';
import { animationsDone, stagesSwitch } from './characterisation/c06-09-helpers';
import { renderUnderWay } from './characterisation/c10-11-helpers';
import { acceptDialog } from './characterisation/upload-define-helpers';
import { acceptAllDialogs, holdFileRead } from './support/hold';
import { FORMAT_VERSION } from '../../src/project';
import {
    boardTileColours, defineTileColours, meanDifference, openedReport, openSaved, savedJson, savedText, sourceFilesOf, spread, stepButton, undoButton,
} from './characterisation/c12-16-helpers';

const committed = (name: string): string => fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.0', `${name}.json`), 'utf8');

/** The songs a project spec is built with, by the names the load report gives them. */
const tracksOf = (spec: ProjectSpec): { vocal?: string; backing?: string } => ({
    vocal: spec.audio?.full ? path.basename(spec.audio.full) : undefined,
    backing: spec.audio?.backing ? path.basename(spec.audio.backing) : undefined,
});

/** The committed micro project's songs (test/fixtures/formats/0.2.0/micro.json names them). */
const MICRO_SONGS = { vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav' };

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
        expect(await loadAndWait(page, text, { name: 'multipage-repeats.json' })).toEqual([reportWithNothingHeld(text)]);
        await settle(page);

        // Nothing is held, yet the pages still know which board they need.
        const sources = await hook(page, 'getSources');
        expect(sources.held).toEqual([]);
        expect(sources.pages).toEqual(JSON.parse(text).pages.map((p: { source: unknown }) => p.source));

        const saved = (await saveProject(page)).json;
        // The file is 0.2.0 and this build writes 0.2.1, which adds nothing to a project that is not a board made from cards.
        expect(jsonDiff({ ...JSON.parse(text), version: FORMAT_VERSION }, saved, { ignore: ['date'] })).toEqual([]);
    });

    test('a different song held when a project is opened does not change the song it was timed against', async ({ page }) => {
        await openApp(page);
        const text = committed('micro');
        const other = fixtureFile('audio/song30-full-44k.wav');
        await uploadFiles(page, [other]);
        await heldAfter(page, 1);
        // It is said, not refused: the project opens, and the report says the song held is not the recording its cues
        // were timed against, naming that one. The song held plays, but it is not the project's own, so it is not said
        // to be back: the project's own tracks are both to add.
        expect(await loadAndWait(page, text, { name: 'micro.json' })).toEqual([reportOf('Micro', {
            missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS), SAID.otherRecording(MICRO_SONGS.vocal)],
        })]);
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

// ---- Putting the pictures back -----------------------------------------------

const PDF = 'application/pdf';
const WAV = 'audio/wav';

/** A fixture file under the name it will be chosen as. */
const copyOf = (rel: string, name: string, mimeType: string) => ({ from: fixtureFile(rel), name, mimeType });

/** A file to drop on a view. */
const droppable = (rel: string, name: string, mimeType: string) => ({ path: fixtureFile(rel), name, mimeType });

/**
 * What the open project's video shows: the pixels of its frame in the middle of
 * a few of its steps, as digests. Waits for the pictures first, as an export does.
 */
async function frames(page: Page): Promise<string[]> {
    await expect.poll(async () => {
        const p = await hook(page, 'getPreview');
        return p.tiles > 0 && p.loadedImages === p.tiles;
    }, { timeout: 30_000 }).toBe(true);
    return framesDrawn(page);
}

/** The same digests, for a project with no pictures to wait for. */
async function framesDrawn(page: Page): Promise<string[]> {
    await page.evaluate(() => (window as any).__seesongTest.imagesReady());
    const timings = await hook(page, 'getTimings');
    const n = timings.length;
    const steps = [...new Set([0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1])];
    const out: string[] = [];
    for (const i of steps) out.push(await hook(page, 'exportFrameHash', 'single', (timings[i].start + timings[i].end) / 2, 360));
    return out;
}

/** The video's frames, read on the Result view (going there if the project is on another). */
async function framesOnResult(page: Page): Promise<string[]> {
    await showView(page, 'result-view');
    return frames(page);
}

/**
 * Go to a stage the way a person does: a stage already passed is a button in the
 * stepper. (A project opens on the stage it was saved on, and only earlier ones can be jumped to.)
 */
async function showView(page: Page, view: string): Promise<void> {
    if ((await hook(page, 'getView')).view === view) return;
    await stepButton(page, view).click();
    await settle(page);
}

/** What a stage shows of the project's pictures, as one digest: its canvas, its strip of cards, or the video's frames. */
async function picturesOn(page: Page, view: string): Promise<string> {
    if (view === 'result-view') return (await frames(page)).join();
    return page.evaluate(async (view) => {
        const sha = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
            .map((b) => b.toString(16).padStart(2, '0')).join('');
        if (view === 'define-symbols-view') return sha((document.getElementById('define-canvas') as HTMLCanvasElement).toDataURL());
        if (view === 'order-view') return sha((document.getElementById('order-canvas') as HTMLCanvasElement).toDataURL());
        // The strip's pictures by their pixels: their addresses are object URLs (slice B1), new each time one is made.
        if (view === 'sync-view') {
            const parts = await Promise.all([...document.querySelectorAll<HTMLImageElement>('#symbol-nav-strip img')].map(async (img) => {
                if (!img.getAttribute('src')) return 'none yet';
                try { await img.decode(); } catch { return 'unreadable'; }
                const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
                const g = c.getContext('2d')!;
                g.drawImage(img, 0, 0);
                const pixels = g.getImageData(0, 0, c.width, c.height).data;
                return [...new Uint8Array(await crypto.subtle.digest('SHA-256', pixels))].map((b) => b.toString(16).padStart(2, '0')).join('');
            }));
            return sha(parts.join('|'));
        }
        throw new Error(`no probe for ${view}`);
    }, view);
}

/** Open a project file in a fresh page, with the board files chosen first (none: nothing held). */
async function reopen(page: Page, text: string, name: string, board: { from: string; name: string; mimeType: string }[] = []): Promise<string[]> {
    await openApp(page);
    if (board.length > 0) {
        await uploadCopies(page, board);
        await heldAfter(page, board.length);
    }
    const messages = await loadAndWait(page, text, { name });
    await settle(page);
    return messages;
}

const MICRO_BOARD = copyOf('boards/a4p-4x4.pdf', 'Our board (2).pdf', PDF);

test.describe('@C12 reopening a project puts its pictures back', () => {
    test('a board held when a project is opened puts every picture back, under whatever name, and asks nothing', async ({ page }) => {
        const spec = await buildProject(page, 'multipage-repeats');
        const built = await frames(page);
        const sources = (await hook(page, 'getSources')).pages;
        const saved = await saveProject(page);

        const board = copyOf('boards/two-page.pdf', 'Copy of two-page.pdf', PDF);
        const messages = await reopen(page, saved.buffer.toString('utf8'), saved.name, [board]);
        // The pictures are back from the file held, by its name; the songs were not held, so they are to add.
        expect(messages).toEqual([reportOf('Multipage repeats', {
            restored: [SAID.picturesFrom([board.name])], missing: [SAID.tracksToAdd(tracksOf(spec))],
        })]);
        await expect(confirmDialog(page).overlay, 'a board that is the one named is used without a question').toHaveCount(0);

        expect(await framesOnResult(page), 'the video is as it was built').toEqual(built);
        expect((await hook(page, 'getSources')).pages).toEqual(sources);
        // The file names the project lists follow the file the pictures came from; the board itself is the same.
        const again = (await saveProject(page)).json;
        expect(again.sourceFiles.pdfName).toBe(board.name);
        expect(again.pages.map((p: { source: unknown }) => p.source)).toEqual(sources);
        expect(again.assets.map((a: { id: string }) => a.id)).toEqual(saved.json.assets.map((a: { id: string }) => a.id));
    });

    test('an image board held when a project is opened puts every picture back, and the video is as it was built', async ({ page }) => {
        const spec = await buildProject(page, 'image-board');
        const built = await frames(page);
        const saved = await saveProject(page);

        const images = boardFiles('image-3page').map((file) => ({ from: file, name: `Copy of ${path.basename(file)}`, mimeType: 'image/png' }));
        const messages = await reopen(page, saved.buffer.toString('utf8'), saved.name, images);
        expect(messages, 'the pictures were put back, from the files held').toEqual([reportOf('Image board', {
            restored: [SAID.picturesFrom(images.map((i) => i.name))], missing: [SAID.tracksToAdd(tracksOf(spec))],
        })]);
        await expect(confirmDialog(page).overlay, 'pictures that are the ones named are used without a question').toHaveCount(0);
        expect(await framesOnResult(page), 'the video is as it was built').toEqual(built);
    });

    test('a board dropped on an open project is not an edit, and Undo does not bring the grey pages back', async ({ page }) => {
        const text = committed('micro');
        await reopen(page, text, 'micro.json', [MICRO_BOARD]);
        await showView(page, 'sync-view');
        const reference = await picturesOn(page, 'sync-view');

        const messages = await reopen(page, text, 'micro.json');
        expect(messages).toEqual([reportWithNothingHeld(text)]);
        await showView(page, 'sync-view');
        expect(await picturesOn(page, 'sync-view'), 'without the board the cards show no pictures').not.toEqual(reference);

        // An edit that Undo can undo: the stages switch takes a snapshot whichever way it is turned.
        const stagesWere = await stagesSwitch(page).isChecked();
        await stagesSwitch(page).setChecked(!stagesWere);
        await expect(undoButton(page)).toBeEnabled();
        const steps = await undoInfo(page);

        expect(await dropFiles(page, '#sync-view', [droppable('boards/a4p-4x4.pdf', MICRO_BOARD.name, PDF)]), 'the app takes the drop').toBe(true);
        await expect.poll(() => picturesOn(page, 'sync-view'), { timeout: 10_000 }).toEqual(reference);
        expect(await undoInfo(page), 'putting pictures back is not an edit').toEqual(steps);

        // Undo goes back to the project as it was opened, with the pictures it has now.
        await undoButton(page).click();
        await expect.poll(() => stagesSwitch(page).isChecked()).toBe(stagesWere);
        expect(await picturesOn(page, 'sync-view'), 'Undo does not bring the grey pages back').toEqual(reference);
    });

    for (const [view, label] of [
        ['define-symbols-view', 'Define'], ['order-view', 'Order'], ['sync-view', 'Sync'], ['result-view', 'Result'],
    ] as const) {
        test(`a board dropped on the ${label} view puts the pictures back`, async ({ page }) => {
            const text = committed('micro');
            await reopen(page, text, 'micro.json', [MICRO_BOARD]);
            await showView(page, view);
            const reference = await picturesOn(page, view);

            await reopen(page, text, 'micro.json');
            await showView(page, view);
            expect(await picturesOn(page, view), 'without the board the stage shows no pictures').not.toEqual(reference);
            expect(await dropFiles(page, `#${view}`, [droppable('boards/a4p-4x4.pdf', MICRO_BOARD.name, PDF)])).toBe(true);
            await expect.poll(() => picturesOn(page, view), { timeout: 10_000 }).toEqual(reference);
        });
    }

    test('some pictures of an image board come back when only some are offered, and the rest when they follow', async ({ page }) => {
        const images = boardFiles('image-3page');
        const text = committed('image-board');
        const name = (file: string) => path.basename(file);
        const copy = (file: string) => ({ from: file, name: name(file), mimeType: 'image/png' });
        await reopen(page, text, 'image-board.json', images.map(copy));
        const reference = await framesOnResult(page);

        await openApp(page);
        await uploadCopies(page, [copy(images[0]), copy(images[2])]);
        await heldAfter(page, 2);
        const messages = await loadAndWait(page, text, { name: 'image-board.json' });
        await settle(page);
        // Pages 1 and 3 have their pictures back, from the two files held; page 2 names the one it still needs.
        expect(messages).toEqual([reportOf('Image board', {
            restored: ['The pictures for pages 1 and 3, from "image-3page-p1.png" and "image-3page-p3.png".'],
            missing: ['The pictures for page 2. Drop "image-3page-p2.png" on the page to put them back.', SAID.tracksToAdd({ vocal: 'song30-full-44k.wav' })],
        })]);
        expect(await framesOnResult(page), 'page 2 is still grey').not.toEqual(reference);

        // The last picture arrives on its own; nothing more is needed, so nothing is said.
        expect(await dropFiles(page, '#result-view', [{ path: images[1], name: name(images[1]), mimeType: 'image/png' }])).toBe(true);
        await expect.poll(() => framesOnResult(page), { timeout: 10_000 }).toEqual(reference);
    });

    test('a board that is not the one the project was made from is refused with the reason, and nothing changes', async ({ page }) => {
        await reopen(page, committed('micro'), 'micro.json');
        const before = await hook(page, 'getSources');
        const grey = await framesOnResult(page);

        const other = await acceptDialog(page, () => dropFiles(page, '#result-view', [droppable('boards/a4p-4x4-alt.pdf', 'a4p-4x4-alt.pdf', PDF)]));
        expect(other).toEqual({
            type: 'alert', message: '"a4p-4x4-alt.pdf" is not the board this project was made from. It used "a4p-4x4.pdf". Nothing was changed.',
        });
        // The same name as the board it used does not make it that board.
        const original = fs.readFileSync(fixtureFile('boards/a4p-4x4.pdf'));
        const edited = Buffer.concat([original, Buffer.from('\n')]);
        const same = await acceptDialog(page, () => dropFiles(page, '#result-view', [{ buffer: edited, name: 'a4p-4x4.pdf', mimeType: PDF }]));
        expect(same).toEqual({
            type: 'alert',
            message: '"a4p-4x4.pdf" has the name of the board this project was made from, but not the same contents: it may have been edited or saved again since. Nothing was changed.',
        });
        // A file that is no board at all is not guessed at.
        const notes = await acceptDialog(page, () => dropFiles(page, '#result-view', [{ buffer: Buffer.from('notes'), name: 'notes.txt', mimeType: 'text/plain' }]));
        expect(notes).toEqual({ type: 'alert', message: "To bring this project's pictures back, drop its original board: the PDF, or the pictures." });

        // What the project says it was made from, and what it shows, are as they were. (The files
        // that were offered are identified as they arrive, so the app holds more than before.)
        const after = await hook(page, 'getSources');
        expect({ pages: after.pages, origin: after.origin }).toEqual({ pages: before.pages, origin: before.origin });
        expect(await framesOnResult(page)).toEqual(grey);
        await expect(confirmDialog(page).overlay).toHaveCount(0);
    });

    test('a page the app had grown downward takes its picture at the top of a white page', async ({ page }) => {
        const taller = JSON.parse(committed('micro'));
        taller.pages[0].height += 100;
        const messages = await reopen(page, JSON.stringify(taller), 'taller.json', [MICRO_BOARD]);
        expect(messages).toEqual([reportOf('Micro', { restored: [SAID.picturesFrom([MICRO_BOARD.name])], missing: [SAID.tracksToAdd(MICRO_SONGS)] })]);

        await stepButton(page, 'define-symbols-view').click();
        await settle(page);
        const board = await boardTileColours(page, 0);
        await expect.poll(async () => meanDifference(await defineTileColours(page, 0), board), { timeout: 5_000 }).toBeLessThan(3);
        const bottom = await page.locator('#define-canvas').evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(Math.floor(c.width / 2), c.height - 3, 1, 1).data]);
        expect(bottom.slice(0, 3), 'the 100 pixels the board does not cover are white').toEqual([255, 255, 255]);
    });
});

// ---------------------------------------------------------------------------
// Every way the board comes back gives the video the project was built with
// ---------------------------------------------------------------------------

// The matrix of the delivery plan's A.2: the two boards (a PDF of two pages and a board of three
// pictures), each saved by the build before boards were named by content (0.1.0) and by this one
// (0.2.0), with the board held when the project is opened or put on it afterwards. The cells the
// tests above leave out are here; the video's frames must be the built project's in every one.
// A project saved by 0.1.0 is told only the board's name, page count and page sizes, so it asks
// before using a file; one saved by 0.2.0 names the board by its contents and does not.
test.describe('@C12 every way a board comes back gives the video the project was built with', () => {
    const BOARDS = {
        'multipage-repeats': () => [copyOf('boards/two-page.pdf', 'two-page.pdf', PDF)],
        'image-board': () => boardFiles('image-3page').map((file) => ({ from: file, name: path.basename(file), mimeType: 'image/png' })),
    } as const;
    const CELLS = [
        { project: 'multipage-repeats', format: '0.2.0', how: 'added after' },
        { project: 'multipage-repeats', format: '0.1.0', how: 'added after' },
        { project: 'image-board', format: '0.2.0', how: 'added after' },
        { project: 'image-board', format: '0.1.0', how: 'added after' },
        { project: 'image-board', format: '0.1.0', how: 'held' },
    ] as const;

    for (const cell of CELLS) {
        test(`${cell.project}, saved by ${cell.format}, the board ${cell.how === 'held' ? 'held when it is opened' : 'put on it afterwards'}`, async ({ page }) => {
            await buildProject(page, cell.project);
            const built = await frames(page);
            const text = fs.readFileSync(path.join(ROOT, 'test/fixtures/formats', cell.format, `${cell.project}.json`), 'utf8');
            const files = BOARDS[cell.project]();

            await reopen(page, text, `${cell.project}.json`, cell.how === 'held' ? files : []);
            const ask = confirmDialog(page);
            if (cell.how === 'added after') {
                await showView(page, 'result-view');
                expect(await frames(page), 'without the board the video is not the built one').not.toEqual(built);
                const dropped = files.map((f) => ({ path: f.from, name: f.name, mimeType: f.mimeType }));
                expect(await dropFiles(page, '#result-view', dropped), 'the app takes the drop').toBe(true);
            }
            if (cell.format === '0.1.0') {
                // Only a file that fits by name, page count and sizes is offered, and it is used only if the person says so.
                await expect(ask.title).toHaveText('Use this board for the pictures?');
                await ask.confirm.click();
            }
            await expect(ask.overlay, 'nothing more is asked').toHaveCount(0);
            // The pictures are drawn after the board is taken (a PDF page is rendered, an image decoded), so
            // the video is read until it settles on the built one: it must, and the last read says how it differs if not.
            await expect.poll(async () => (await hook(page, 'getSources')).pages.every((p: unknown) => p !== null), { timeout: 15_000 }).toBe(true);
            await expect.poll(() => framesOnResult(page), { timeout: 15_000, message: 'the video is as it was built' }).toEqual(built);
        });
    }
});

// ---------------------------------------------------------------------------
// Putting pictures back does not disturb what else is going on
// ---------------------------------------------------------------------------

test.describe('@C12 putting pictures back does not disturb what else is going on', () => {
    const SONGS = [
        copyOf('audio/song8-full-44k.wav', 'song8-full-44k.wav', WAV),
        copyOf('audio/song8-backing-44k.wav', 'song8-backing-44k.wav', WAV),
    ];
    const BOARD_NAME = 'a4p-4x4.pdf';
    /** The board of `micro`, to drop under its own name. */
    const microBoard = () => droppable('boards/a4p-4x4.pdf', BOARD_NAME, PDF);
    // The reads of a dropped board (see support/hold.ts): 0 identifies it, 1 measures its pages, 2 draws them.
    const MEASURING = 1;
    const DRAWING = 2;

    /** `micro` opened with its songs held and without its board: its pages are grey. */
    async function openMicroWithSongs(page: Page): Promise<void> {
        await openApp(page);
        await uploadCopies(page, SONGS);
        await heldAfter(page, SONGS.length);
        await loadAndWait(page, committed('micro'), { name: 'micro.json' });
        await settle(page);
    }

    test('pictures matched for one project are not put on another project opened meanwhile', async ({ page }) => {
        // A second project of the same page size that names another board.
        const alt = fixtureFile('boards/a4p-4x4-alt.pdf');
        const other = JSON.parse(committed('micro'));
        other.songTitle = 'Another';
        other.assets[0] = { ...other.assets[0], id: assetIdOfFile(alt), bytes: fs.statSync(alt).size, name: 'a4p-4x4-alt.pdf' };
        other.pages[0].source.asset = assetIdOfFile(alt);

        await reopen(page, committed('micro'), 'micro.json');
        const hold = await holdFileRead(page, BOARD_NAME, MEASURING);
        const said = acceptAllDialogs(page);
        expect(await dropFiles(page, '#result-view', [microBoard()])).toBe(true);
        await hold.reached();

        // The board is being matched against the first project when the second is opened.
        await loadAndWait(page, JSON.stringify(other), { name: 'another.json' });
        await settle(page);
        const opened = (await hook(page, 'getSources')).pages;
        expect(opened).toEqual([{ asset: assetIdOfFile(alt), page: 1 }]);
        said.length = 0;

        await hold.release();
        await expect.poll(async () => said.length > 0 || (await hook(page, 'getSources')).pages[0]?.asset !== opened[0].asset, { timeout: 15_000 }).toBe(true);
        expect((await hook(page, 'getSources')).pages, 'the project opened meanwhile still names its own board').toEqual(opened);
        expect(said).toEqual(['The pictures could not be put back (another project was opened while the pictures were being put back). Nothing was changed.']);
    });

    test('a recording started while the pictures are being drawn is not interrupted by them', async ({ page }) => {
        await openMicroWithSongs(page);
        await showView(page, 'sync-view');
        const grey = await picturesOn(page, 'sync-view');
        const hold = await holdFileRead(page, BOARD_NAME, DRAWING);
        const said = acceptAllDialogs(page);
        expect(await dropFiles(page, '#sync-view', [microBoard()])).toBe(true);
        await hold.reached();

        // The person starts recording and places the first symbol while the pictures are still being drawn.
        const record = page.locator('#record-tap-button');
        await record.click();
        // The project has its timings, so recording again asks first (KD19).
        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('Record the song again?');
        await ask.confirm.click();
        await page.waitForFunction(() => {
            const a = document.getElementById('sync-audio-player') as HTMLAudioElement;
            return !a.paused && a.currentTime > 0.3;
        });
        await record.click();
        const started = await hook(page, 'getUi');
        expect({ recording: started.isRecordingSync, at: started.currentSyncIndex }).toEqual({ recording: true, at: 0 });

        await hold.release();
        await expect.poll(async () => said.length > 0 || !(await hook(page, 'getUi')).isRecordingSync, { timeout: 15_000 }).toBe(true);
        const after = await hook(page, 'getUi');
        expect({ recording: after.isRecordingSync, at: after.currentSyncIndex }, 'the recording goes on').toEqual({ recording: true, at: 0 });
        expect(said).toEqual([
            'The pictures could not be put back (recording started while the pictures were being drawn; finish it and drop the board again). Nothing was changed.',
        ]);
        expect(await picturesOn(page, 'sync-view'), 'the pictures are as they were').toEqual(grey);
    });

    test('an export started while the pictures are being drawn goes on with the pictures it started with', async ({ page }) => {
        await openMicroWithSongs(page);
        const grey = await picturesOn(page, 'result-view');
        await hook(page, 'forceExportPath', 'realtime');
        const hold = await holdFileRead(page, BOARD_NAME, DRAWING);
        const said = acceptAllDialogs(page);
        expect(await dropFiles(page, '#result-view', [microBoard()])).toBe(true);
        await hold.reached();

        await animationsDone(page, '#result-view');
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 5);
        expect((await hook(page, 'getUi')).exporting).toBe(true);

        await hold.release();
        await expect.poll(() => said.length, { timeout: 15_000 }).toBeGreaterThan(0);
        expect(said).toEqual([
            'The pictures could not be put back (an export started while the pictures were being drawn; wait for it to finish and drop the board again). Nothing was changed.',
        ]);
        expect((await hook(page, 'getUi')).exporting, 'the export is still going').toBe(true);

        await page.locator('#btn-cancel-render').click();
        await expect(page.locator('#rendering-overlay')).toBeHidden();
        expect(await picturesOn(page, 'result-view'), 'the pictures are as they were').toEqual(grey);
    });

    test('a board dropped while an export is under way is refused at once', async ({ page }) => {
        await openMicroWithSongs(page);
        await hook(page, 'forceExportPath', 'realtime');
        const said = acceptAllDialogs(page);
        await animationsDone(page, '#result-view');
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 5);

        expect(await dropFiles(page, '#result-view', [microBoard()])).toBe(true);
        await expect.poll(() => said.length, { timeout: 10_000 }).toBeGreaterThan(0);
        expect(said).toEqual(['Wait for the export to finish before putting the pictures back.']);

        await page.locator('#btn-cancel-render').click();
        await expect(page.locator('#rendering-overlay')).toBeHidden();
    });

    test('a board whose pages cannot be drawn is refused with a message and changes nothing', async ({ page }) => {
        await reopen(page, committed('micro'), 'micro.json');
        await showView(page, 'sync-view');
        const before = { sources: (await hook(page, 'getSources')).pages, pictures: await picturesOn(page, 'sync-view') };

        // A page the browser cannot turn into a picture (a canvas that is empty, or too big to encode) comes out as no data.
        await page.evaluate(() => {
            (window as any).__toDataURL = HTMLCanvasElement.prototype.toDataURL;
            HTMLCanvasElement.prototype.toDataURL = () => 'data:,';
        });
        const said = await acceptDialog(page, () => dropFiles(page, '#sync-view', [microBoard()]), 10_000);
        await page.evaluate(() => { HTMLCanvasElement.prototype.toDataURL = (window as any).__toDataURL; });
        expect(said).toEqual({ type: 'alert', message: 'The pictures could not be put back (a page of the board could not be drawn; it may be too large for this browser). Nothing was changed.' });
        expect((await hook(page, 'getSources')).pages).toEqual(before.sources);
        expect(await picturesOn(page, 'sync-view')).toEqual(before.pictures);

        // And the board is still good: dropped again, it is put back.
        expect(await dropFiles(page, '#sync-view', [microBoard()])).toBe(true);
        await expect.poll(() => picturesOn(page, 'sync-view'), { timeout: 10_000 }).not.toEqual(before.pictures);
    });
});

// ---------------------------------------------------------------------------
// Putting pictures back says what it is doing, and can be stopped
// ---------------------------------------------------------------------------

test.describe('@C12 putting pictures back says what it is doing, and can be stopped', () => {
    const BOARD_NAME = 'a4p-4x4.pdf';
    /** The board of `micro`, to drop under its own name. */
    const microBoard = () => droppable('boards/a4p-4x4.pdf', BOARD_NAME, PDF);
    /** Another board with micro's page size, under a name that comes after micro's own. */
    const otherBoard = () => droppable('boards/a4p-4x4-alt.pdf', 'z-other.pdf', PDF);
    /** The note under the app bar that follows the work (a note, not a dialog: the page goes on working). */
    const note = (page: Page) => page.locator('#board-progress');
    // The reads of a dropped board (see support/hold.ts): 0 identifies it, 1 measures its pages, 2 draws them.
    const IDENTIFYING = 0;
    const MEASURING = 1;
    const DRAWING = 2;

    test('the note names each file as it is read, with how many there are, and is gone before the question', async ({ page }) => {
        // A project saved before boards were named by content, so every PDF offered is read, one after another.
        await reopen(page, savedText('micro'), 'micro.json');
        const said = acceptAllDialogs(page);
        const ask = confirmDialog(page);

        // Held while the first file is identified by its contents, and stopped there.
        const identifying = await holdFileRead(page, BOARD_NAME, IDENTIFYING);
        expect(await dropFiles(page, '#result-view', [microBoard(), otherBoard()])).toBe(true);
        await identifying.reached();
        await expect(note(page).locator('strong')).toHaveText('Putting the pictures back');
        await expect(note(page).getByRole('status')).toHaveText('Opening "a4p-4x4.pdf" (1 of 2)…');
        await note(page).getByRole('button', { name: 'Cancel' }).click();
        // Stopped at once: the note goes while the file is still being read, not once it has been read through.
        await expect(note(page)).toHaveCount(0);
        await identifying.release();

        // Offered again, and held while the pages of the first file are checked against the project's.
        const measuring = await holdFileRead(page, BOARD_NAME, MEASURING);
        expect(await dropFiles(page, '#result-view', [microBoard(), otherBoard()])).toBe(true);
        await measuring.reached();
        await expect(note(page).getByRole('status')).toHaveText('Checking the pages of "a4p-4x4.pdf" (1 of 2)…');
        await measuring.release();
        await expect(ask.title).toHaveText('Use this board for the pictures?');
        await expect(note(page), 'the note goes before the question is asked').toHaveCount(0);
        expect(said, 'stopping says nothing, and both files could be read').toEqual([]);
        expect((await hook(page, 'getSources')).pages).toEqual([null]);
    });

    test('Cancel while the pictures are being drawn puts nothing back and says nothing, and the board can be offered again', async ({ page }) => {
        // A project that names its board by content: its pictures are drawn without a question.
        await reopen(page, committed('micro'), 'micro.json');
        await showView(page, 'sync-view');
        const grey = await picturesOn(page, 'sync-view');
        const said = acceptAllDialogs(page);
        const drawing = await holdFileRead(page, BOARD_NAME, DRAWING);
        expect(await dropFiles(page, '#sync-view', [microBoard()])).toBe(true);
        await drawing.reached();
        await expect(note(page).getByRole('status')).toHaveText('Drawing the pictures…');
        await note(page).getByRole('button', { name: 'Cancel' }).click();
        await drawing.release();
        await expect(note(page)).toHaveCount(0);
        await settle(page);
        expect(await picturesOn(page, 'sync-view'), 'the pictures are as they were').toEqual(grey);
        expect(said).toEqual([]);

        // Stopped, not refused: offered again, the board puts the pictures back.
        expect(await dropFiles(page, '#sync-view', [microBoard()])).toBe(true);
        await expect.poll(() => picturesOn(page, 'sync-view'), { timeout: 15_000 }).not.toEqual(grey);
        expect(said).toEqual([]);
    });

    test('Cancel while the pictures are being drawn after Use it puts nothing back and says nothing', async ({ page }) => {
        await reopen(page, savedText('micro'), 'micro.json');
        const said = acceptAllDialogs(page);
        const ask = confirmDialog(page);
        const drawing = await holdFileRead(page, BOARD_NAME, DRAWING);
        expect(await dropFiles(page, '#result-view', [microBoard()])).toBe(true);
        await expect(ask.title).toHaveText('Use this board for the pictures?');
        await ask.confirm.click();
        await drawing.reached();
        await expect(note(page).getByRole('status')).toHaveText('Drawing the pictures…');
        await note(page).getByRole('button', { name: 'Cancel' }).click();
        await drawing.release();
        await expect(note(page)).toHaveCount(0);
        await settle(page);
        expect((await hook(page, 'getSources')).pages, 'nothing was put back').toEqual([null]);
        expect(said).toEqual([]);
    });

    test('a damaged PDF offered on its own is said to be unreadable, and nothing changes', async ({ page }) => {
        await reopen(page, savedText('micro'), 'micro.json');
        const said = acceptAllDialogs(page);
        expect(await dropFiles(page, '#result-view', [
            { buffer: Buffer.from('%PDF-1.4 this file is damaged'), name: 'damaged.pdf', mimeType: PDF },
        ])).toBe(true);
        await expect.poll(() => said.length, { timeout: 15_000 }).toBeGreaterThan(0);
        expect(said).toEqual(['"damaged.pdf" could not be read, so no pictures were put back.']);
        await expect(confirmDialog(page).overlay).toHaveCount(0);
        expect((await hook(page, 'getSources')).pages).toEqual([null]);
    });

    test('a file that cannot be read at all is skipped, and the board offered with it still puts the pictures back', async ({ page }) => {
        // A project that names its board by content, offered its board with a file the browser cannot read (a cloud
        // copy not yet downloaded, or a file removed since it was chosen): reading it fails before it can be identified.
        await reopen(page, committed('micro'), 'micro.json');
        await showView(page, 'sync-view');
        const grey = await picturesOn(page, 'sync-view');
        await page.evaluate(() => {
            const read = Blob.prototype.arrayBuffer;
            Blob.prototype.arrayBuffer = function (this: Blob) {
                return (this as File).name === 'locked.pdf' ? Promise.reject(new DOMException('The file could not be read.', 'NotReadableError')) : read.call(this);
            };
        });
        const said = acceptAllDialogs(page);
        expect(await dropFiles(page, '#sync-view', [
            microBoard(), { buffer: Buffer.from('%PDF-1.4 any bytes'), name: 'locked.pdf', mimeType: PDF },
        ])).toBe(true);
        await expect.poll(() => said.length, { timeout: 15_000 }).toBeGreaterThan(0);
        expect(said).toEqual(['"locked.pdf" could not be read, so it was skipped.']);
        await expect.poll(() => picturesOn(page, 'sync-view'), { timeout: 15_000 }).not.toEqual(grey);
    });

    test('the note goes below the one a save leaves, so neither hides the other', async ({ page }) => {
        // A project that names its board and songs: Save project says, in its note, that the file does not hold them.
        await reopen(page, committed('micro'), 'micro.json');
        await saveProject(page);
        const saved = page.locator('#save-note');
        await expect(saved).toBeVisible();
        const measuring = await holdFileRead(page, BOARD_NAME, MEASURING);
        expect(await dropFiles(page, '#result-view', [microBoard()])).toBe(true);
        await measuring.reached();
        await expect(note(page)).toBeVisible();
        const above = (await saved.boundingBox())!;
        const below = (await note(page).boundingBox())!;
        expect(below.y, 'below the save note').toBeGreaterThanOrEqual(above.y + above.height);
        await measuring.release();
        await expect(note(page)).toHaveCount(0);
    });

    test('a board offered again while the first offer is still being read takes its place: one question, not two', async ({ page }) => {
        await reopen(page, savedText('micro'), 'micro.json');
        const said = acceptAllDialogs(page);
        const ask = confirmDialog(page);
        const measuring = await holdFileRead(page, BOARD_NAME, MEASURING);
        expect(await dropFiles(page, '#result-view', [microBoard()])).toBe(true);
        await measuring.reached();
        // Offered again while the first offer's read is held (the hold catches that read only): this one goes through.
        expect(await dropFiles(page, '#result-view', [microBoard()])).toBe(true);
        await expect(ask.title).toHaveText('Use this board for the pictures?');
        // The first offer's read is let go. The second offer stopped the first, so the first asks nothing: it is given
        // time to (a board this size is read in well under a second), and still only one question is up.
        await measuring.release();
        await page.waitForTimeout(1_500);
        await expect(ask.overlay).toHaveCount(1);
        expect(said).toEqual([]);
    });
});

test.describe('@C12 a recording is checked against the one the project was timed against', () => {
    test('the same recording under another name raises nothing', async ({ page }) => {
        await openApp(page);
        await uploadCopies(page, [copyOf('audio/song8-full-44k.wav', 'My recording.wav', WAV)]);
        await heldAfter(page, 1);
        // It is the project's own vocal track, so it is back, by the name it was chosen with; nothing is said of it.
        expect(await loadAndWait(page, committed('micro'), { name: 'micro.json' })).toEqual([reportOf('Micro', {
            restored: [SAID.track('vocal', 'My recording.wav')],
            missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd({ backing: MICRO_SONGS.backing })],
        })]);
    });

    test('another recording is said to be another, and the project still opens', async ({ page }) => {
        await openApp(page);
        await uploadCopies(page, [copyOf('audio/song30-full-44k.wav', 'Another song.wav', WAV)]);
        await heldAfter(page, 1);
        // It plays, but it is not the project's own, so it is not said to be back: the project's own tracks are to add,
        // and the recording the cues were timed against is named.
        expect(await loadAndWait(page, committed('micro'), { name: 'micro.json' })).toEqual([reportOf('Micro', {
            missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS), SAID.otherRecording(MICRO_SONGS.vocal)],
        })]);
        await settle(page);
        expect((await hook(page, 'getTimings')).length, 'the cues are as saved').toBe(4);
    });
});

test.describe('@C12 a project saved before boards were named by content', () => {
    test('reopened with its board uploaded first and accepted, it shows the board\'s pictures', { tag: ['@KD36', '@C12'] }, async ({ page }) => {
        const board = await boardTileColours(page, 0);
        expect(spread(board), 'tile 1 of the board has a picture').toBeGreaterThan(100);
        await openSaved(page, 'basic', { board: 'use' });
        await stepButton(page, 'define-symbols-view').click();
        await settle(page);
        await expect.poll(async () => meanDifference(await defineTileColours(page, 0), board), { timeout: 2_000 }).toBeLessThan(3);
    });

    test('a two-page project saved before 0.2.0 gets its board back when it is accepted, and the video is as it was built', { tag: ['@KD36', '@C12'] }, async ({ page }) => {
        await buildProject(page, 'multipage-repeats');
        const built = await frames(page);
        const legacy = fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.1.0/multipage-repeats.json'), 'utf8');

        await openApp(page);
        await uploadCopies(page, [copyOf('boards/two-page.pdf', 'Our two-page board.pdf', PDF)]);
        await heldAfter(page, 1);
        await loadAndWait(page, legacy, { name: 'multipage-repeats.json' });
        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('Use this board for the pictures?');

        // Until the board is accepted the cards are grey placeholders, so the video differs (this is what the
        // comparison below has to overcome, not a picture that was never missing).
        await settle(page);
        expect(await framesOnResult(page), 'before the board is used, the video is not the built one').not.toEqual(built);

        await ask.confirm.click();
        await expect(ask.overlay).toHaveCount(0);
        // The pictures are drawn after the answer, and each page says where its picture came from once it has one.
        await expect.poll(async () => (await hook(page, 'getSources')).pages.every((p: unknown) => p !== null), { timeout: 15_000 }).toBe(true);
        await settle(page);
        expect(await framesOnResult(page), 'the video is as it was built').toEqual(built);
    });

    test('dropping the board on a reopened project\'s Define view brings its pictures back', { tag: ['@KD36', '@C12'] }, async ({ page }) => {
        const board = await boardTileColours(page, 0);
        await openSaved(page, 'basic', { uploads: false });
        await stepButton(page, 'define-symbols-view').click();
        await settle(page);
        expect(await dropFiles(page, '#define-canvas', [{ path: boardFiles('a4p-4x4')[0], name: 'a4p-4x4.pdf', mimeType: PDF }])).toBe(true);
        // The file fits by name, page count and sizes only, so it is the person's call.
        await confirmDialog(page).confirm.click();
        await expect.poll(async () => meanDifference(await defineTileColours(page, 0), board), { timeout: 5_000 }).toBeLessThan(3);
    });

    test('is offered the board it finds, and uses it only if told to', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, sourceFilesOf('basic'));
        await expect.poll(async () => (await hook(page, 'getFiles')).backing).not.toBeNull();
        const text = savedText('basic');
        const title = savedJson('basic').songTitle;
        expect(await loadAndWait(page, text, { name: 'basic.json' })).toEqual([openedReport('basic', title)]);

        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('Use this board for the pictures?');
        await expect(ask.body).toContainText('"a4p-4x4.pdf" has the same name, page count and page sizes as the board this project was saved with.');
        await expect(ask.body).toContainText('Using it also makes the project remember this file as its board when it is saved. Nothing changes unless you choose Use it.');
        await expect(ask.cancel).toHaveText('Not now');
        await expect(ask.confirm).toHaveText('Use it');
        await ask.cancel.click();
        await expect(ask.overlay).toHaveCount(0);

        // Declined: the project is exactly as it opened, and says nothing about a board it did not take.
        await settle(page);
        expect((await hook(page, 'getSources')).pages).toEqual([null]);
        await stepButton(page, 'define-symbols-view').click();
        await settle(page);
        const board = await boardTileColours(page, 0);
        expect(spread(board), 'tile 1 of the board has a picture').toBeGreaterThan(100);
        expect(spread(await defineTileColours(page, 0)), 'the page is still grey').toBeLessThan(spread(board) / 3);
        const pdf = fixtureFile('boards/a4p-4x4.pdf');
        const declined = (await saveProject(page)).json;
        expect(declined.pages[0].source, 'no board is named').toBeUndefined();
        expect(declined.assets.map((a: { id: string }) => a.id), 'the songs are, the board is not').not.toContain(assetIdOfFile(pdf));

        // The board can be offered again, by dropping it, and then it is taken.
        expect(await dropFiles(page, '#define-canvas', [{ path: pdf, name: 'a4p-4x4.pdf', mimeType: PDF }])).toBe(true);
        await expect(ask.title).toHaveText('Use this board for the pictures?');
        await ask.confirm.click();
        await expect(ask.overlay).toHaveCount(0);
        await expect.poll(async () => meanDifference(await defineTileColours(page, 0), board), { timeout: 5_000 }).toBeLessThan(3);

        // From now on the board is named by its contents, and the next save says so.
        expect((await hook(page, 'getSources')).pages).toEqual([{ asset: assetIdOfFile(pdf), page: 1 }]);
        const accepted = (await saveProject(page)).json;
        expect(accepted.pages[0].source).toEqual({ asset: assetIdOfFile(pdf), page: 1 });
        expect(accepted.assets.map((a: { id: string }) => a.id)).toContain(assetIdOfFile(pdf));
    });

    test('is offered its board when the app had made a page taller than it, and the board sits at the top of a white page', { tag: ['@KD36', '@C12'] }, async ({ page }) => {
        // The app grows a page downward when tiles are placed below its end, and a project saved then is taller than its board.
        const taller = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.1.0/micro.json'), 'utf8'));
        taller.pages[0].height += 100;
        await openApp(page);
        await uploadCopies(page, [MICRO_BOARD]);
        await heldAfter(page, 1);
        expect(await loadAndWait(page, JSON.stringify(taller), { name: 'taller.json' })).toEqual([reportOf('Micro', {
            missing: [SAID.picturesAsked([MICRO_BOARD.name]), SAID.tracksToAdd(MICRO_SONGS)],
        })]);

        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('Use this board for the pictures?');
        await expect(ask.body).toContainText('"Our board (2).pdf" has the same page count and page widths as the board this project was saved with ("a4p-4x4.pdf"), but not the same name.');
        await expect(ask.body).toContainText("Page 1 of the project is taller than the file's page (the app makes a page taller when tiles are placed below its end), so its picture will sit at the top of a white page.");
        await ask.confirm.click();
        await expect(ask.overlay).toHaveCount(0);

        await stepButton(page, 'define-symbols-view').click();
        await settle(page);
        const board = await boardTileColours(page, 0);
        await expect.poll(async () => meanDifference(await defineTileColours(page, 0), board), { timeout: 10_000 }).toBeLessThan(3);
        const bottom = await page.locator('#define-canvas').evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(Math.floor(c.width / 2), c.height - 3, 1, 1).data]);
        expect(bottom.slice(0, 3), 'the 100 pixels the board does not cover are white').toEqual([255, 255, 255]);
    });

    test('several pictures are offered in page order, and the project is told what using them means', async ({ page }) => {
        const images = boardFiles('image-3page');
        const copy = (file: string) => ({ from: file, name: path.basename(file), mimeType: 'image/png' });
        await openApp(page);
        await uploadCopies(page, images.map(copy));
        await heldAfter(page, 3);
        const legacy = fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.1.0/image-board.json'), 'utf8');
        expect(await loadAndWait(page, legacy, { name: 'image-board.json' })).toEqual([reportOf('Image board', {
            missing: [SAID.picturesAsked(images.map((f) => path.basename(f))), SAID.tracksToAdd({ vocal: 'song30-full-44k.wav' })],
        })]);

        const ask = confirmDialog(page);
        await expect(ask.title).toHaveText('Use this board for the pictures?');
        await expect(ask.body).toContainText('"image-3page-p1.png", "image-3page-p2.png" and "image-3page-p3.png" have the same name, page count and page sizes as the board this project was saved with.');
        await expect(ask.body).toContainText('They would go on the pages in that order, one for each.');
        await expect(ask.body).toContainText('Using it also makes the project remember these files as its board when it is saved.');
        await ask.cancel.click();
        await expect(ask.overlay).toHaveCount(0);
    });

    test('is not offered a board of another shape', async ({ page }) => {
        await openApp(page);
        await loadAndWait(page, savedText('basic'), { name: 'basic.json' });
        await settle(page);
        const said = await acceptDialog(page, () => dropFiles(page, '#result-view', [droppable('boards/two-page.pdf', 'two-page.pdf', PDF)]));
        expect(said).toEqual({ type: 'alert', message: '"two-page.pdf" has 2 pages; this project has 1. Nothing was changed.' });
        await expect(confirmDialog(page).overlay).toHaveCount(0);
        expect((await hook(page, 'getSources')).pages).toEqual([null]);
    });
});

// ---------------------------------------------------------------------------
// A project that carries its own pictures
// ---------------------------------------------------------------------------

test.describe('@C12 a project that carries its own pictures needs no board', () => {
    const warmUp = (): string => fs.readFileSync(path.join(ROOT, 'examples/four-note-warmup/warm-up.json'), 'utf8');

    test('the four-note warm-up reopens with its four cue cards, and saving it again keeps them', async ({ page }) => {
        const text = warmUp();
        const messages = await reopen(page, text, 'warm-up.json');
        // Its cards are in the file, so it asks for no board and repairs nothing. The file is from before songs were
        // named, so the song its cues were timed against is missing without a name.
        expect(messages).toEqual([reportOf('Four-note warm-up', { missing: [SAID.unnamedSong] })]);
        expect((await hook(page, 'getPages')).map((p) => p.tiles.map((t) => t.custom))).toEqual([[true, true, true, true]]);
        expect(await hook(page, 'getTimings')).toHaveLength(8);

        // The video draws the four cards: four different pictures, and none is what a tile with no picture shows.
        const cards = await framesOnResult(page);
        expect(new Set(cards).size, 'four steps, four different cards').toBe(4);
        const bare = JSON.parse(text);
        for (const p of bare.pages) for (const s of p.symbols) delete s.customImageBase64;
        await reopen(page, JSON.stringify(bare), 'warm-up-without-pictures.json');
        await showView(page, 'result-view');
        const empty = await framesDrawn(page);
        cards.forEach((card, i) => expect(card, `step ${i + 1} shows its own card, not an empty tile`).not.toBe(empty[i]));

        // Saved again, it still carries them, and the save shows the same cards when it is reopened.
        await reopen(page, text, 'warm-up.json');
        const saved = await saveAnyway(page);
        expect(saved.pages[0].symbols.map((s: { customImageBase64?: string }) => !!s.customImageBase64)).toEqual([true, true, true, true]);
        await reopen(page, JSON.stringify(saved), 'warm-up-saved.json');
        expect(await framesOnResult(page)).toEqual(cards);
    });
});
