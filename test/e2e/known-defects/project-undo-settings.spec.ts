// Known defects in rows 12-16 (save and load, undo and redo, the stepper, the
// settings buttons and the keyboard), as expected-fail tests. Each drives the app through
// the UI and then asserts the correct behaviour, so it fails today because of the
// defect and passes once the defect is fixed. The steps before each final
// assertion are covered by normal tests in ../characterisation/c12-c16.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { captureDownload, confirmDialog, dropFiles, hook, loadProject, openApp, openFile, reportOf, saveProject, undoInfo } from '../support/app';
import { ROOT, fixtureFile } from '../support/fixtures';
import { acceptAllDialogs, holdFileRead } from '../support/hold';
import { writePackage } from '../../../src/project';
import {
    SONG8_TIMINGS, UNTIMED4, confirmModal, finishOrder, freshProject, openOrder, settleSync, startRecording, stagesSwitch,
    syncAudio, syncState, tapAt, tapTiles, timedProject, timelineDrag, timings, untimedSync,
} from '../characterisation/c06-09-helpers';
import { collectDownloads, segButton, toResult } from '../characterisation/c10-11-helpers';
import {
    clickTile, deleteButton, dragCanvas, gradedBoard, startBoard, startKaraoke, tileCentre,
} from '../characterisation/upload-define-helpers';
import { appReloaded, openSaved, redoButton, saveButton, savedText, undoButton } from '../characterisation/c12-16-helpers';
import { loadAndWait, SAID, settle } from '../migration/helpers';
import { buildProject } from '../support/project';

const SONG30 = 'audio/song30-full-44k.wav';

// ---- Row 12: save and load ---------------------------------------------------

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('Save is enabled as soon as a karaoke project has been created', {
    tag: ['@KD01', '@C12'],
}, async ({ page }) => {
    await freshProject(page);
    expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(16);
    await expect(saveButton(page)).toBeEnabled({ timeout: 2_000 });
});

// Fixed (pending release): a double click saves once (B3.6). Its second click is not a second file in Downloads.
test('a double click on Save, Save all or Export Manifest makes one file', {
    tag: ['@KD94', '@C12', '@C11'],
}, async ({ page }) => {
    await buildProject(page, 'micro');
    const downloads = collectDownloads(page);
    for (const [button, file] of [
        ['#btn-global-save', 'Micro_project.json'], ['#btn-global-save-package', 'Micro.seesong'], ['#btn-export-manifest', 'Micro_manifest.json'],
    ]) {
        downloads.length = 0;
        await page.locator(button).dblclick();
        await expect.poll(() => downloads.length, { message: `${button}: its file` }).toBeGreaterThanOrEqual(1);
        await page.waitForTimeout(1_000);   // a second file would be here by now
        expect(downloads.map((d) => d.name), `${button}, clicked twice`).toEqual([file]);
    }
});

// Fixed (pending release): where a project has sync issues, an export or save asks first. The second click of a double
// click on its button used to land beside the warning the first had opened, and close it: nothing was made, and nothing
// said why. It now leaves the warning open, with the focus on it.
test('a double click on an export or save button leaves the sync-issues warning it opened in view', {
    tag: ['@KD94', '@C11', '@C16'],
}, async ({ page }) => {
    await untimedSync(page);
    await toResult(page);
    const downloads = collectDownloads(page);
    const modal = confirmModal(page);
    for (const button of ['#btn-global-save', '#btn-global-save-package', '#btn-export-manifest', '#download-full-mix', '#download-backing']) {
        await page.locator(button).dblclick();
        await expect(modal.overlay, `${button}: the warning, still open`).toHaveCount(1);
        await expect(modal.button('Go Back & Fix'), button).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(modal.overlay).toHaveCount(0);
        await expect(page.locator(button), button).toBeFocused();
    }
    // And Export Anyway then makes the one file.
    await page.locator('#btn-global-save').dblclick();
    await modal.button('Export Anyway').click();
    await expect.poll(() => downloads.map((d) => d.name)).toEqual(['see-song_project.json']);
    await page.waitForTimeout(1_000);
    expect(downloads.map((d) => d.name), 'one file').toEqual(['see-song_project.json']);
});

// Fixed (pending release): Save all asks first when the project's board is not open here, after a moment's work. A
// person's double click is slower than a script's: its second click can come once that dialog is up, and land beside
// it, which closed it, so nothing was saved and nothing said. Its second click now leaves the dialog open.
test('the second click of a double click, landing beside the dialog Save all opened, leaves it open', {
    tag: ['@KD94', '@C12'],
}, async ({ page }) => {
    await buildProject(page, 'micro');
    const { json } = await saveProject(page);
    await openApp(page);
    await openFile(page, { name: 'micro.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
    const downloads = collectDownloads(page);
    const box = (await page.locator('#btn-global-save-package').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.click(x, y);
    const dialog = page.locator('body > .warning-modal-overlay');
    await expect(dialog.locator('.warning-modal-title')).toHaveText('Not everything is here to save in one file');
    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
    await expect(cancel).toBeFocused();
    expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.className, [x, y]), 'the second click lands beside it')
        .toBe('warning-modal-overlay');
    // The second click of the double click: the same press again, counted as the second.
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await page.waitForTimeout(500);
    await expect(dialog, 'still open').toHaveCount(1);
    await expect(cancel, 'with the focus where it was').toBeFocused();
    expect(downloads, 'nothing saved yet').toEqual([]);
    // A click beside it closes it, as it always has.
    await page.mouse.click(x, y);
    await expect(dialog).toHaveCount(0);
    expect(downloads).toEqual([]);
});

// Opening a project says exactly what survived (the owner's review of 18 December). Each of these was found checking
// that review against the code: what a file had and the open project does not, or has changed, with nothing said.

/** A 0.2.1 project file from the committed format fixtures, as text. */
const fixture021 = (name: string): string => fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.1', `${name}.json`), 'utf8');

/** The committed micro project's songs, as its file names them. */
const MICRO_SONGS = { vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav' };

// Fixed (pending release) by the load report the owner asked for (review of 18 December): the canon's marks are checked against the song as a file opens, and a mark that cannot be placed is cleared and said.
test('a canon voice whose entry comes after the song\'s last tile is left out and said, not moved onto the last tile', {
    tag: ['@KD76', '@C12'],
}, async ({ page }) => {
    // The canon project has 16 tiles; its Voice 3 comes in on tile 21. A file like this was saved by a build from before
    // the marks followed their tiles (KD71), after steps were deleted.
    const file = JSON.parse(fixture021('canon'));
    file.styleConfig.canonEntries = [4, 20, 9];
    await openApp(page);
    const messages = await loadAndWait(page, JSON.stringify(file), { name: 'canon.json' });
    await settle(page);
    const voice3 = await page.evaluate(() => {
        const probe = (window as any).__canonProbe;
        return { entry: (window as any).__seesong.styleConfig.canonEntries[1], comesIn: probe.hasEntry(2) };
    });
    expect(voice3, 'Voice 3 has no entry, and the canon leaves it out').toEqual({ entry: -1, comesIn: false });
    const canon = JSON.parse(fixture021('canon'));
    expect(messages).toEqual([reportOf('Canon', {
        repaired: ["Voice 3's entry was on cue 21, but the song has 16 cues, so it was cleared. Voice 3 is left out of the canon until you pick its entry again."],
        missing: [
            SAID.picturesToDrop([canon.sourceFiles.pdfName]),
            SAID.tracksToAdd({ vocal: canon.sourceFiles.audioVocalName, backing: canon.sourceFiles.audioBackingName }),
        ],
    })]);
});

// Fixed (pending release) by the load report the owner asked for (review of 18 December): the songs a project names and that are not here are listed by name, with how to add them.
test('a project opened without the song it was timed against names the song', {
    tag: ['@KD77', '@C12'],
}, async ({ page }) => {
    await openApp(page);
    const messages = await loadAndWait(page, fixture021('micro'), { name: 'micro.json' });
    expect(messages).toEqual([reportOf('Micro', { missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS)] })]);
});

// Fixed (pending release) by the load report the owner asked for (review of 18 December): a package's missing songs are added at the Upload step, as the report says; only a board is dropped on the page.
test('a package without the project\'s songs says how to bring them back, and not to drop them on the page', {
    tag: ['@KD77', '@C12'],
}, async ({ page }) => {
    // Micro's package with its board and neither of its songs.
    const project = new TextEncoder().encode(fixture021('micro'));
    const pdf = fs.readFileSync(fixtureFile('boards/a4p-4x4.pdf'));
    const id = JSON.parse(fixture021('micro')).pages[0].source.asset;
    const pkg = await writePackage({ project, assets: [{ id, kind: 'pdf', name: 'a4p-4x4.pdf', data: new Uint8Array(pdf) }], extras: [] },
        { created: '2026-12-19T00:00:00.000Z' });
    await openApp(page);
    const said = await openFile(page, { name: 'micro.seesong', mimeType: 'application/octet-stream', buffer: Buffer.from(pkg) });
    // The board came in the package; the songs did not, and are to be added at the Upload step.
    expect(said).toEqual([reportOf('Micro', { restored: [SAID.picturesFrom(['a4p-4x4.pdf'])], missing: [SAID.tracksToAdd(MICRO_SONGS)] })]);
    // A song cannot be dropped on a project: only a board's PDF or pictures can.
    expect(said.join('\n')).not.toMatch(/Drop (it|them) on the page/);
});

// Fixed (pending release) by the load report the owner asked for (review of 18 December): a held song that cannot be read is said, and the project's own tracks are listed to add.
test('a song held when a project is opened that cannot be read is said, not left as a silent player', {
    tag: ['@KD78', '@C12'],
}, async ({ page }) => {
    await openApp(page);
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#upload-view .browse-btn').click();
    await (await chooser).setFiles({ name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('RIFF this is not a song') });
    await expect.poll(async () => (await hook(page, 'getFiles')).vocal).toBe('broken.wav');
    const messages = await loadAndWait(page, fixture021('micro'), { name: 'micro.json' });
    // What happened to the song held, then what to do: it is no song for this project, so its own are both to add.
    // (It is not the recording the cues were timed against either, but a song that cannot be played cannot be out of
    // step with them, so that is not said as well.)
    expect(messages).toEqual([reportOf('Micro', {
        missing: [
            SAID.picturesToDrop(['a4p-4x4.pdf']),
            '"broken.wav" could not be read as a song, so the project opens without sound.',
            SAID.tracksToAdd(MICRO_SONGS),
        ],
    })]);
});

// Fixed (pending release) by the load report the owner asked for (review of 18 December): a file that cannot be read is skipped, and said.
test('a board file that cannot be read is skipped, and the pictures come from the others offered with it', {
    tag: ['@KD75', '@C12'],
}, async ({ page }) => {
    // A project saved before boards were named by content (0.1.0), opened with no board, and then given two PDFs at
    // once: one that will not open, and its own board.
    await openApp(page);
    await loadAndWait(page, savedText('micro'), { name: 'micro.json' });
    await settle(page);
    const said = acceptAllDialogs(page);
    const ask = confirmDialog(page);
    expect(await dropFiles(page, '#result-view', [
        { buffer: Buffer.from('%PDF-1.4 this file is damaged'), name: 'damaged.pdf', mimeType: 'application/pdf' },
        { path: fixtureFile('boards/a4p-4x4.pdf'), name: 'a4p-4x4.pdf', mimeType: 'application/pdf' },
    ]), 'the app takes the drop').toBe(true);
    // The page answers with a note or the question. It once refused both files: "... could not be read as a board".
    await expect.poll(async () => said.length + await ask.overlay.count(), { timeout: 15_000 }).toBeGreaterThan(0);
    expect(said.join('\n'), 'the board is not refused with the damaged file').not.toContain('could not be read as a board');
    // The board is offered, and used once the person says so; the damaged file is named as skipped.
    await expect(ask.title).toHaveText('Use this board for the pictures?');
    await ask.confirm.click();
    await expect.poll(async () => (await hook(page, 'getSources')).pages.every((p: unknown) => p !== null), { timeout: 15_000 }).toBe(true);
    expect(said.join('\n')).toMatch(/"damaged\.pdf"[^\n]*skipped/);
});

// Fixed (pending release) by the load report the owner asked for (review of 18 December): every repair a file needs as it opens is named, under Repaired.
test('a recorded timing that cannot be read is said, not dropped without a word', {
    tag: ['@KD79', '@C12'],
}, async ({ page }) => {
    // One of the repairs that drop data with nothing said: cue 2's times written as text, as another tool might.
    const file = JSON.parse(fixture021('micro'));
    file.timings[1] = { id: 'o2', st: '2.5', et: '4', dir: '' };
    await openApp(page);
    const messages = await loadAndWait(page, JSON.stringify(file), { name: 'micro.json' });
    await settle(page);
    // The cue opens untimed (its times cannot be known), and the report says so in the owner's words. (Its first line
    // of Restored, "4 cues, 3 of them timed.", is checked against the timings by the report's reader.)
    const timed = (await hook(page, 'getTimings')).map((t: { start: number; end: number }) => t.end > t.start);
    expect(timed).toEqual([true, false, true, true]);
    expect(messages).toEqual([reportOf('Micro', {
        repaired: ['Cue 2 is now untimed: its recorded timing could not be read.'],
        missing: [SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd(MICRO_SONGS)],
    })]);
});

// Fixed (pending release) by the load report the owner asked for (review of 18 December): a note says which file is being read, with a Cancel.
test('matching a board says which file it is reading, and Cancel stops it with nothing changed', {
    tag: ['@KD80', '@C12'],
}, async ({ page }) => {
    await openApp(page);
    await loadAndWait(page, savedText('micro'), { name: 'micro.json' });
    await settle(page);
    const said = acceptAllDialogs(page);
    const board = () => [{ path: fixtureFile('boards/a4p-4x4.pdf'), name: 'a4p-4x4.pdf', mimeType: 'application/pdf' }];
    // Held while the matcher measures it (read 0 names the file by its contents, read 1 measures its pages).
    const hold = await holdFileRead(page, 'a4p-4x4.pdf', 1);
    expect(await dropFiles(page, '#result-view', board()), 'the app takes the drop').toBe(true);
    await hold.reached();
    const progress = page.getByRole('status').filter({ hasText: '"a4p-4x4.pdf"' });
    await expect(progress, 'the page says which file it is reading').toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Cancel' }).click();
    // Stopped at once: the note goes while the file is still being read, not once the read is done. (Its words change
    // when Cancel is chosen, so the note itself is checked too: gone, not left saying "Stopping…".)
    await expect(progress).toBeHidden();
    await expect(page.locator('#board-progress')).toHaveCount(0);
    await hold.release();
    // Stopped: nothing is put back or asked, and the same board can be offered again.
    await settle(page);
    expect((await hook(page, 'getSources')).pages).toEqual([null]);
    expect(await dropFiles(page, '#result-view', board())).toBe(true);
    const ask = confirmDialog(page);
    await expect(ask.title).toHaveText('Use this board for the pictures?');
    await expect(ask.overlay, 'asked once, for the second offer only').toHaveCount(1);
    expect(said).toEqual([]);
});

/** How many of the Sync timeline's pixels are the waveform's grey (#555), drawn from the song held for the project. */
const waveformPixels = (page: Page) => page.locator('#sync-timeline-canvas').evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] === 0x55 && data[i + 1] === 0x55 && data[i + 2] === 0x55) n++;
    return n;
});

// Fixed (pending release): the waveform is drawn from this project's song or none, never the last project's, and the
// Sync view's timeline is drawn empty without one.
test('a project whose song cannot be read shows no waveform, not the last project\'s', {
    tag: ['@KD82', '@C12'],
}, async ({ page }) => {
    // Micro, opened with its songs: the Sync view draws its full song's waveform.
    await openSaved(page, 'micro');
    await page.locator('.stepper-step[data-step-view="sync-view"]').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
    await expect.poll(() => waveformPixels(page), { message: 'micro\'s waveform is drawn' }).toBeGreaterThan(100);

    // Then a package of micro whose full song is not a song: it cannot be read, so the project opens without sound.
    const broken = new TextEncoder().encode('RIFF this is not a song');
    const brokenId = `sha256:${createHash('sha256').update(broken).digest('hex')}`;
    const file = JSON.parse(fixture021('micro'));
    file.audio = { full: brokenId };
    file.assets = [file.assets.find((a: { kind: string }) => a.kind === 'pdf'), { id: brokenId, kind: 'audio', bytes: broken.length, name: 'broken.wav' }];
    file.sourceFiles = { ...file.sourceFiles, audioVocalName: 'broken.wav', audioBackingName: '' };
    const pdf = fs.readFileSync(fixtureFile('boards/a4p-4x4.pdf'));
    const pkg = await writePackage({
        project: new TextEncoder().encode(JSON.stringify(file)),
        assets: [
            { id: file.pages[0].source.asset, kind: 'pdf', name: 'a4p-4x4.pdf', data: new Uint8Array(pdf) },
            { id: brokenId, kind: 'audio', name: 'broken.wav', data: broken },
        ],
        extras: [],
    }, { created: '2026-12-19T00:00:00.000Z' });
    const said = await openFile(page, { name: 'micro.seesong', mimeType: 'application/octet-stream', buffer: Buffer.from(pkg) });
    expect(said.join('\n')).toContain('"broken.wav" could not be read as a song, so the project opens without sound.');
    await settle(page);
    await page.locator('.stepper-step[data-step-view="sync-view"]').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
    expect(await page.evaluate(() => (window as any).__seesong.audioBuffer), 'no song is held for the waveform').toBeNull();
    expect(await waveformPixels(page), 'no waveform drawn: micro\'s song is not this project\'s').toBe(0);
});

/** Whether a button is the thing a press at its middle reaches: no note lies over it. */
const onTop = async (button: ReturnType<Page['locator']>): Promise<boolean> => button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!hit && (hit === el || el.contains(hit));
});

// Fixed (pending release): the notes under the app bar are stacked one under the other whenever one shows or goes, so a
// save note that comes up while the board is being put back does not cover the board note or its Cancel.
test('a save note shown while the board is being put back leaves the board note and its Cancel in view', {
    tag: ['@KD87', '@C12'],
}, async ({ page }) => {
    // A project file that names its board and songs (format 0.2.1), opened without them.
    await openApp(page);
    await loadAndWait(page, fixture021('micro'), { name: 'micro.json' });
    await settle(page);
    const said = acceptAllDialogs(page);
    // The board is offered, and held while it is read, so its note stays up.
    const hold = await holdFileRead(page, 'a4p-4x4.pdf', 0);
    expect(await dropFiles(page, '#result-view', [{ path: fixtureFile('boards/a4p-4x4.pdf'), name: 'a4p-4x4.pdf', mimeType: 'application/pdf' }])).toBe(true);
    await hold.reached();
    const board = page.locator('#board-progress');
    await expect(board).toBeVisible({ timeout: 5_000 });
    // The project is saved meanwhile: its file does not hold the board or the songs, and a note says so.
    await captureDownload(page, () => saveButton(page).click());
    const note = page.locator('#save-note');
    await expect(note).toContainText('This file holds the project, not its board or songs');
    // Neither note covers the other: the board note's Cancel and the save note's OK can both be pressed.
    const [a, b] = [(await board.boundingBox())!, (await note.boundingBox())!];
    const apart = a.y >= b.y + b.height || b.y >= a.y + a.height || a.x >= b.x + b.width || b.x >= a.x + a.width;
    expect(apart, `board note ${JSON.stringify(a)}, save note ${JSON.stringify(b)}`).toBe(true);
    expect(await onTop(board.getByRole('button', { name: 'Cancel' })), 'the board note\'s Cancel is on top').toBe(true);
    expect(await onTop(note.getByRole('button', { name: 'OK' })), 'the save note\'s OK is on top').toBe(true);
    // The save note's OK takes it away, and the board note moves up into its place.
    await note.getByRole('button', { name: 'OK' }).click();
    await expect(note).toBeHidden();
    await expect.poll(async () => (await board.boundingBox())!.y, 'the board note, moved up').toBe(b.y);
    await board.getByRole('button', { name: 'Cancel' }).click();
    await expect(board).toHaveCount(0);
    await hold.release();
    expect(said).toEqual([]);
});

// Fixed (pending release): the other way round. A board note that comes up while the save note is showing goes under
// it, rather than just under the app bar, where it covered the save note and its OK.
test('a board note shown while a save note is up goes under it, and both its Cancel and the save note\'s OK stay in view', {
    tag: ['@KD87', '@C12'],
}, async ({ page }) => {
    await openApp(page);
    await loadAndWait(page, fixture021('micro'), { name: 'micro.json' });
    await settle(page);
    const said = acceptAllDialogs(page);
    // The project is saved first: its file does not hold the board or the songs, and a note says so.
    await captureDownload(page, () => saveButton(page).click());
    const note = page.locator('#save-note');
    await expect(note).toContainText('This file holds the project, not its board or songs');
    const before = (await note.boundingBox())!;
    // Then the board is offered, and held while it is read, so its note stays up.
    const hold = await holdFileRead(page, 'a4p-4x4.pdf', 0);
    expect(await dropFiles(page, '#result-view', [{ path: fixtureFile('boards/a4p-4x4.pdf'), name: 'a4p-4x4.pdf', mimeType: 'application/pdf' }])).toBe(true);
    await hold.reached();
    const board = page.locator('#board-progress');
    await expect(board).toBeVisible({ timeout: 5_000 });
    // The save note stays where it was, and the board note goes under it.
    const [a, b] = [(await board.boundingBox())!, (await note.boundingBox())!];
    expect(b, 'the save note, where it was').toEqual(before);
    expect(a.y, `board note ${JSON.stringify(a)}, save note ${JSON.stringify(b)}`).toBeGreaterThanOrEqual(b.y + b.height);
    expect(await onTop(note.getByRole('button', { name: 'OK' })), 'the save note\'s OK is on top').toBe(true);
    expect(await onTop(board.getByRole('button', { name: 'Cancel' })), 'the board note\'s Cancel is on top').toBe(true);
    await board.getByRole('button', { name: 'Cancel' }).click();
    await expect(board).toHaveCount(0);
    await hold.release();
    await expect(note, 'the save note is still up, where it was').toBeVisible();
    expect((await note.boundingBox())!).toEqual(before);
    expect(said).toEqual([]);
});

// ---- Row 13: undo and redo ---------------------------------------------------

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('one Undo after recording puts back the timings from before the recording, and Redo brings the recording back', {
    tag: ['@KD38', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    expect(await syncState(page)).toEqual({ recording: false, timings: SONG8_TIMINGS });
    await expect(redoButton(page)).toBeDisabled();
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    const afterUndo = { steps: (await hook(page, 'getOrder')).steps.length, timings: await timings(page) };
    await redoButton(page).click();
    await expect(redoButton(page)).toBeDisabled();
    const afterRedo = { steps: (await hook(page, 'getOrder')).steps.length, timings: await timings(page) };
    expect({ afterUndo, afterRedo }).toEqual({
        afterUndo: { steps: 4, timings: UNTIMED4 },
        afterRedo: { steps: 4, timings: SONG8_TIMINGS },
    });
});

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('after Finish, one Undo in the Sync view keeps the tile list', {
    tag: ['@KD38', '@C13'],
}, async ({ page }) => {
    await untimedSync(page);
    expect(await hook(page, 'getTimings')).toHaveLength(4);
    await stagesSwitch(page).check();
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    expect({ stages: (await hook(page, 'getStages')).config.enabled, tiles: (await hook(page, 'getTimings')).length })
        .toEqual({ stages: false, tiles: 4 });
});

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('one Undo after a Define-view edit puts back the tiles from before it, and Redo brings the edit back', {
    tag: ['@KD38', '@C05'],
}, async ({ page }) => {
    const tiles = async () => (await hook(page, 'getPages'))[0].tiles;
    const count = async () => (await tiles()).length;
    const got: Record<string, { afterUndo: unknown; afterRedo: unknown }> = {};
    const want: typeof got = {};
    /**
     * Make one edit, then press Undo and then Redo, each if it is enabled, and read the page after
     * each press. A working history gives the reading from before the edit after Undo, and the
     * reading from after it after Redo. A press has finished when the Redo button changes state
     * (updateUndoRedoUI runs after the snapshot is applied).
     */
    async function undoRedo(name: string, read: () => Promise<unknown>, edit: () => Promise<unknown>): Promise<void> {
        const before = await read();
        await edit();
        const edited = await read();
        if (await undoButton(page).isEnabled()) {
            await undoButton(page).click();
            await expect(redoButton(page)).toBeEnabled();
        }
        const afterUndo = await read();
        if (await redoButton(page).isEnabled()) {
            await redoButton(page).click();
            await expect(redoButton(page)).toBeDisabled();
        }
        got[name] = { afterUndo, afterRedo: await read() };
        want[name] = { afterUndo: before, afterRedo: edited };
    }

    // Rows of dark, mid and pale tiles: 3 found at 200, 6 at 230; each slider change takes a snapshot.
    await startKaraoke(page, { board: [gradedBoard()] });
    await page.locator('#grid-sensitivity').fill('200');
    await page.locator('#grid-sensitivity').fill('230');
    expect(await count()).toBe(6);

    await undoRedo('delete', count, async () => {
        await clickTile(page, 5);
        await deleteButton(page).click();
    });
    await undoRedo('move', async () => { const t = (await tiles())[0]; return [t.x, t.y]; }, async () => {
        await clickTile(page, 0);
        const c = await tileCentre(page, 0);
        await dragCanvas(page, c, { x: c.x + 60, y: c.y + 40 });
    });
    await undoRedo('resize', async () => { const t = (await tiles())[0]; return [t.width, t.height]; }, async () => {
        await clickTile(page, 0);
        const t = (await tiles())[0];
        const corner = { x: t.x + t.width, y: t.y + t.height };
        await dragCanvas(page, corner, { x: corner.x - 50, y: corner.y - 30 });
    });
    // Tile 0 is still the only tile selected, so the upload replaces its picture.
    await undoRedo('custom picture', async () => (await tiles())[0].custom, async () => {
        await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
        await expect.poll(async () => (await tiles())[0].custom).toBe(true);
    });
    await undoRedo('clear page', count, async () => {
        await page.locator('#btn-clear-page').click();
        await confirmModal(page).button('Clear tiles').click();
    });

    // Board mode: the first Add Tile is set-up, the second the edit under test.
    await startBoard(page);
    await page.locator('#btn-add-tile').click();
    await undoRedo('board-mode Add Tile', count, () => page.locator('#btn-add-tile').click());

    expect(got, 'after Undo, each reading from before the edit; after Redo, from after it').toEqual(want);
});

// KD39, fixed (pending release) in B3: Undo restored the threshold and the tiles found with it, but not the slider and
// its label. They follow the restored threshold now (syncSensitivitySlider).
test('Undo moves the sensitivity slider and its label back with the tiles it restores', {
    tag: ['@KD39', '@C13'],
}, async ({ page }) => {
    // Rows of dark, mid and pale tiles: 3 found at 200 ("Low"), 6 at 230 ("Medium").
    await startKaraoke(page, { board: [gradedBoard()] });
    const slider = page.locator('#grid-sensitivity');
    const label = page.locator('#grid-sensitivity-val');
    await slider.fill('200');
    await slider.fill('230');
    await expect(label).toHaveText('Medium');
    await undoButton(page).click();
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles.length).toBe(3);
    expect({ slider: await slider.inputValue(), label: await label.textContent() }).toEqual({ slider: '200', label: 'Low' });
});

// The owner's live check (18 December): a box the detection found, deleted before the reading order was set, as the first
// edit of an imported board. Undo stayed disabled.
test('deleting a detected box as the first edit of a new project can be undone, and redone', {
    tag: ['@KD38', '@KD40', '@C05'],
}, async ({ page }) => {
    await freshProject(page);
    const count = async () => (await hook(page, 'getPages'))[0].tiles.length;
    expect(await count()).toBe(16);
    await clickTile(page, 5);
    await deleteButton(page).click();
    expect(await count()).toBe(15);
    await expect(undoButton(page), 'Undo is there for the first edit').toBeEnabled();
    await undoButton(page).click();
    await expect.poll(count).toBe(16);
    await expect(undoButton(page), 'and nothing before the project began').toBeDisabled();
    await redoButton(page).click();
    await expect.poll(count).toBe(15);
});

// Fixed (pending release) by the undo coverage the owner asked for after the live check: a new project's history begins with the project, and every edit takes its own snapshot.
test('the first edit after creating a project can be undone', {
    tag: ['@KD40', '@C13'],
}, async ({ page }) => {
    await freshProject(page);
    await openOrder(page);
    await tapTiles(page, [0]);
    const undoEnabled = await undoButton(page).isEnabled();
    await page.keyboard.press('Control+z');
    await expect.poll(async () => ({ undoEnabled, steps: (await hook(page, 'getOrder')).steps.length }), { timeout: 2_000 })
        .toEqual({ undoEnabled: true, steps: 0 });
});

// KD41, fixed (pending release) in B3: the word-strip slider took a snapshot on every input event. It takes one when
// the drag ends (the change event).
test('one drag of the word-strip slider adds one undo snapshot', {
    tag: ['@KD41', '@C13'],
}, async ({ page }) => {
    await untimedSync(page);
    await stagesSwitch(page).check();
    const band = page.locator('#scaffold-word-band');
    await expect(band).toBeVisible();
    await band.scrollIntoViewIfNeeded();
    const box = (await band.boundingBox())!;
    // The thumb's centre runs from 8 px inside one end of the track to 8 px inside the other.
    const xAt = (v: number) => box.x + 8 + ((box.width - 16) * (v - 15)) / 35;
    const y = box.y + box.height / 2;
    const before = (await undoInfo(page)).depth;
    await page.mouse.move(xAt(30), y);
    await page.mouse.down();
    await page.mouse.move(xAt(50), y, { steps: 10 });
    await page.mouse.move(xAt(15), y, { steps: 20 });
    await page.mouse.move(xAt(40), y, { steps: 10 });
    await page.mouse.up();
    expect((await hook(page, 'getStages')).config.wordBand, 'the drag moved the slider').toBeGreaterThan(0.35);
    expect((await undoInfo(page)).depth - before).toBe(1);
});

// KD70, found and fixed (pending release) in B3: an edit made in the Sync or Result view took no undo snapshot, so one
// Undo after it went back past it and past the edit before it, and Redo brought back only the earlier edit. A run of
// nudges is one step now, a timeline drag or a slider one step as it is let go, and every other control one per change.
test('one Undo after a Sync or Result edit puts back the state from before it, and Redo brings the edit back', {
    tag: ['@KD70', '@C13'],
}, async ({ page }) => {
    test.setTimeout(90_000);
    const got: Record<string, { afterUndo: unknown; afterRedo: unknown }> = {};
    const want: typeof got = {};
    /** One edit, then Undo and Redo, each if enabled; as in 'one Undo after a Define-view edit …'. */
    async function undoRedo(name: string, read: () => Promise<unknown>, edit: () => Promise<unknown>): Promise<void> {
        const before = await read();
        await edit();
        const edited = await read();
        expect(edited, `${name} changed something`).not.toEqual(before);
        if (await undoButton(page).isEnabled()) {
            await undoButton(page).click();
            await expect(redoButton(page)).toBeEnabled();
        }
        const afterUndo = await read();
        if (await redoButton(page).isEnabled()) {
            await redoButton(page).click();
            await expect(redoButton(page)).toBeDisabled();
        }
        got[name] = { afterUndo, afterRedo: await read() };
        want[name] = { afterUndo: before, afterRedo: edited };
    }

    // The Sync view, with tile 1 selected.
    await timedProject(page);
    const tile = async (i: number) => (await hook(page, 'getTimings'))[i];
    const loop = async () => { const r = await hook(page, 'getRound'); return [r.start, r.end]; };
    await undoRedo('five nudges in a row', () => tile(0), async () => {
        for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    });
    expect((await hook(page, 'getUi')).selectedSyncIndex, 'Undo and Redo keep the selected tile').toBe(0);
    await undoRedo('a direction', async () => (await tile(0)).direction, async () => {
        await page.locator('#input-sync-direction').fill('Softly');
        await page.locator('#input-sync-direction').press('Enter');
    });
    await undoRedo('a timeline drag', () => tile(2), () => timelineDrag(page, 4.05, 4.6));
    await undoRedo('a loop start', loop, () => page.locator('#btn-round-set-start').click());
    await undoRedo('a loop end', loop, async () => {
        await page.keyboard.press('ArrowDown');
        await page.locator('#btn-round-set-end').click();
    });
    await undoRedo('Clear loop', loop, () => page.locator('#btn-round-clear').click());

    // The Result view: a switch, a picker and a slider.
    await toResult(page);
    const style = () => hook(page, 'getStyle');
    await undoRedo('a switch', async () => (await style()).durationFill, () => page.locator('#style-duration-fill').check());
    await undoRedo('a picker', async () => (await style()).nextCount, () => segButton(page, 'nextCount', 4).click());
    await undoRedo('a slider', async () => (await style()).spacing, () => page.locator('#style-spacing').fill('300'));
    // A pick in the canon picker, which takes its snapshot as the round picker's do (afterTriggerPointChange).
    await page.locator('#style-canon-enabled').check();
    await undoRedo('a canon entry', async () => (await hook(page, 'getCanon')).entries,
        () => page.locator('#canon-pick-strip .trigger-tile').nth(2).click());
    expect(got).toEqual(want);
});

/**
 * Keys pressed at once, in one task of the page's: no timer can run between them, as one could between page.keyboard's
 * presses, which each wait on a round trip. So a step that waits for a pause of 0.4 s is sure not to be taken between.
 */
async function pressAtOnce(page: Page, keys: string[]): Promise<void> {
    await page.evaluate((ks) => {
        for (const key of ks) {
            const target = document.activeElement ?? document.body;
            target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
        }
    }, keys);
}

/** Tile n's start, and the round loop, after each Undo of `undos`. */
async function afterUndos(page: Page, undos: number): Promise<{ starts: number[]; loop: number[]; directions: string[] }[]> {
    const read = async () => {
        const t = await hook(page, 'getTimings');
        const r = await hook(page, 'getRound');
        return { starts: t.map((x) => x.start), loop: [r.start, r.end], directions: t.map((x) => x.direction) };
    };
    const out = [];
    for (let i = 0; i < undos; i++) {
        await expect(undoButton(page)).toBeEnabled();
        await undoButton(page).click();
        await expect(redoButton(page)).toBeEnabled();
        out.push(await read());
    }
    return out;
}

// KD72, found reviewing B3's first part (#92) and fixed (pending release): a run of nudges takes its undo step once the
// nudges pause for 0.4 s, and an edit made before then went into the same step, so one Undo took back the edit and the
// nudges with it. The nudges' step is now kept before any other edit takes one.
test('an edit made within 0.4 s of a nudge is an undo step of its own: one Undo takes back the edit, not the nudges', {
    tag: ['@KD72', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    expect((await hook(page, 'getUi')).selectedSyncIndex, 'tile 1 is selected').toBe(0);
    const before = (await hook(page, 'getTimings')).map((t) => t.start);
    const loop = await hook(page, 'getRound');
    // Two nudges to tile 1, then [ marks the round loop's start on it: as quickly as a held key and the next can come.
    await pressAtOnce(page, ['ArrowRight', 'ArrowRight', '[']);
    const nudged = [before[0] + 0.02, ...before.slice(1)];
    expect((await hook(page, 'getTimings'))[0].start).toBeCloseTo(nudged[0], 5);
    expect((await hook(page, 'getRound')).start, 'the loop starts on tile 1').toBe(0);
    const undone = await afterUndos(page, 2);
    expect(undone.map((u) => ({ starts: u.starts.map((s) => Math.round(s * 1000)), loop: u.loop }))).toEqual([
        { starts: nudged.map((s) => Math.round(s * 1000)), loop: [loop.start, loop.end] },   // the mark, and only the mark
        { starts: before.map((s) => Math.round(s * 1000)), loop: [loop.start, loop.end] },   // then the nudges
    ]);
});

// KD72, fixed (pending release): the step was taken when the pause came, from the project as it was then, so an edit
// under way at that moment went into the nudges' step half done: here a direction being typed, whose first letter came
// within the 0.4 s. The step is now the project as the last nudge left it.
test('an edit under way when the nudges pause stays out of their undo step', {
    tag: ['@KD72', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    expect((await hook(page, 'getUi')).selectedSyncIndex, 'tile 1 is selected').toBe(0);
    const before = (await hook(page, 'getTimings')).map((t) => t.start);
    const typed = (value: string, commit: boolean) => page.evaluate(([v, c]) => {
        const field = document.querySelector<HTMLInputElement>('#input-sync-direction')!;
        field.value = v as string;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        if (c) field.dispatchEvent(new Event('change', { bubbles: true }));
    }, [value, commit] as const);
    // A nudge, and the direction's first letter at once; the rest after the nudges' pause, and then the field is left.
    await pressAtOnce(page, ['ArrowRight']);
    await typed('S', false);
    await page.waitForTimeout(700);
    await typed('Softly', true);
    expect((await hook(page, 'getTimings'))[0].direction).toBe('Softly');
    const undone = await afterUndos(page, 2);
    expect(undone.map((u) => ({ start: Math.round(u.starts[0] * 1000), direction: u.directions[0] }))).toEqual([
        { start: Math.round((before[0] + 0.01) * 1000), direction: '' },   // the direction, all of it; the nudge stays
        { start: Math.round(before[0] * 1000), direction: '' },            // then the nudge
    ]);
});

// KD72, fixed (pending release): nudges to two tiles, one run straight after the other, were one undo step. A nudge to
// another tile now keeps the step of the run before it.
test('nudges to another tile, made within 0.4 s, are an undo step of their own', {
    tag: ['@KD72', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    expect((await hook(page, 'getUi')).selectedSyncIndex, 'tile 1 is selected').toBe(0);
    const before = (await hook(page, 'getTimings')).map((t) => Math.round(t.start * 1000));
    // Tile 1 later by 0.01 s, then the next tile selected and moved later by 0.01 s.
    await pressAtOnce(page, ['ArrowRight', 'ArrowDown', 'ArrowRight']);
    expect((await hook(page, 'getUi')).selectedSyncIndex, 'tile 2 is selected').toBe(1);
    const undone = await afterUndos(page, 2);
    expect(undone.map((u) => u.starts.map((s) => Math.round(s * 1000)))).toEqual([
        [before[0] + 10, ...before.slice(1)],   // tile 2's nudge alone
        before,                                  // then tile 1's
    ]);
});

// With KD72's fix a nudge's step is kept before any later step, so opening another project must drop it instead: kept,
// it would be the first step of the opened project's history, and Undo would bring back the project before.
test('a project opened while a nudge waits for its undo step starts a history of its own', {
    tag: ['@KD72', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    expect((await hook(page, 'getUi')).selectedSyncIndex, 'tile 1 is selected').toBe(0);
    // The nudge's step waits for a pause of 0.4 s. The test holds that wait, so the project opens while it runs, however
    // long opening takes here. A timer the page never made has the id 0, so clearing it clears nothing else.
    const waiting = await page.evaluate(() => {
        const w = window as any;
        const real = window.setTimeout;
        w.__heldWaits = [];
        w.setTimeout = (fn: () => void, ms?: number, ...rest: unknown[]) => (ms === 400 ? (w.__heldWaits.push(fn), 0) : real(fn, ms, ...rest));
        try {
            (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        } finally {
            w.setTimeout = real;
        }
        return w.__heldWaits.length;
    });
    expect(waiting, 'the nudge waits for its step').toBe(1);
    // The open project's board and vocal track are held: the vocal track is back, the board is offered next (the file is
    // from before boards were named by content), and the backing track is missing.
    expect(await loadAndWait(page, savedText('micro'), { name: 'micro.json' })).toEqual([reportOf('Micro', {
        restored: [SAID.track('vocal', 'song8-full-44k.wav')],
        missing: [SAID.picturesAsked(['a4p-4x4.pdf']), SAID.tracksToAdd({ backing: 'song8-backing-44k.wav' })],
    })]);
    await settle(page);
    const history = async () => ({
        steps: (await undoInfo(page)).depth,
        newest: (await page.evaluate(() => (window as any).__seesongTest.undo.top()))?.songTitle,
    });
    const opened = await history();
    // The held wait ends, as it would have; the step it was for went with the project before.
    await page.evaluate(() => { for (const fn of (window as any).__heldWaits) fn(); });
    expect({ opened, later: await history() }).toEqual({ opened: { steps: 1, newest: 'Micro' }, later: { steps: 1, newest: 'Micro' } });
    await expect(undoButton(page)).toBeDisabled();
});

// KD73, found reviewing B3's first part (#92) and fixed (pending release): Undo and Redo put back the timing correction,
// but the Result view's slider and its number went on showing the value they had, so the preview and the slider
// disagreed. Undo and Redo now set both, as opening a project does.
test('Undo and Redo move the timing correction slider and its number with the correction they put back', {
    tag: ['@KD73', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    await toResult(page);
    const shown = async () => ({
        correction: (await hook(page, 'getTiming')).latencyOffset,
        slider: await page.locator('#latency-slider').inputValue(),
        number: ((await page.locator('#latency-val').textContent()) ?? '').trim(),
    });
    const before = await shown();
    expect(before).toEqual({ correction: 0, slider: '0', number: '0.00' });
    await page.locator('#latency-slider').fill('200');
    const moved = await shown();
    expect(moved).toEqual({ correction: 0.2, slider: '200', number: '0.20' });
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    const undone = await shown();
    await redoButton(page).click();
    await expect(redoButton(page)).toBeDisabled();
    expect({ undone, redone: await shown() }).toEqual({ undone: before, redone: moved });
});

// B3, with KD42's fix: a recording left for another view ends there with what was tapped, as one undo step, so Undo,
// which is off while a recording runs, comes back on, and one Undo brings back the timings from before it.
test('a recording left for another view is one undo step, and Undo brings the old timings back', {
    tag: ['@KD42', '@C13'],
}, async ({ page }) => {
    await timedProject(page);
    await page.locator('#record-tap-button').click();
    await confirmModal(page).button('Record again').click();
    await expect.poll(async () => (await hook(page, 'getUi')).isRecordingSync).toBe(true);
    await expect(undoButton(page), 'Undo while the new recording runs').toBeDisabled();
    await tapAt(page, 1.15);
    await tapAt(page, 2.15);
    await page.locator('#back-to-order-from-sync').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('order-view');
    expect((await hook(page, 'getUi')).isRecordingSync, 'the recording ended on leaving').toBe(false);
    const left = await timings(page);
    expect(left.slice(0, 2).map(([s]) => s), 'the taps made before leaving').toEqual([1, 2]);
    await expect(undoButton(page)).toBeEnabled();
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    expect(await timings(page), 'one Undo: the timings from before the new recording').toEqual(SONG8_TIMINGS);
    await redoButton(page).click();
    await expect(redoButton(page)).toBeDisabled();
    expect(await timings(page), 'Redo: what was tapped before leaving').toEqual(left);
});

// KD42, fixed (pending release) in B3: Undo stayed enabled while a recording ran, and pressing it ended the recording
// with the song still playing. Undo and Redo are unavailable while a recording runs; a recording ended by leaving the
// view takes its own snapshot.
test('Undo during a recording is unavailable, or stops the song', {
    tag: ['@KD42', '@C13'],
}, async ({ page }) => {
    await freshProject(page, 'a4p-4x4', SONG30);
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    await finishOrder(page);
    await expect(undoButton(page), 'Undo before the recording').toBeEnabled();
    await startRecording(page);
    await expect(undoButton(page), 'Undo while the recording runs').toBeDisabled();
    await expect(redoButton(page), 'Redo while the recording runs').toBeDisabled();
    await page.keyboard.press('Control+z');
    // The 30 s song is still far from its end, so a song that plays here has not been stopped.
    const after = { recording: (await hook(page, 'getUi')).isRecordingSync, playing: !(await syncAudio(page)).paused };
    expect(after, 'the recording runs on after Ctrl+Z').toEqual({ recording: true, playing: true });
});

/** The colour of a page's own picture at a point, as the Define view draws it behind the tiles. */
const pagePixel = (page: Page, index: number, x: number, y: number) => page.evaluate(([i, px, py]) => {
    const image = (window as any).__seesong.pages[i]?.image as HTMLImageElement | undefined;
    if (!image) return null;
    const c = document.createElement('canvas');
    c.width = image.naturalWidth;
    c.height = image.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return Array.from(ctx.getImageData(px, py, 1, 1).data);
}, [index, x, y] as const);

// Fixed (pending release): Undo and Redo leave the board pointing at what is there. The page shown is one that is there,
// and its label says so; a tile stays selected only while it is there; a page Redo brings back is blank and white.
test('Undo of an added tile or page leaves the board usable: nothing selected that is gone, the page shown one that is there', {
    tag: ['@KD81', '@C13'],
}, async ({ page }) => {
    await startBoard(page);
    const add = page.locator('#btn-add-tile');
    await add.click();
    await add.click();
    expect((await hook(page, 'getUi')).selected, 'the tile just added is selected').toEqual([1]);
    await undoButton(page).click();
    await expect(redoButton(page)).toBeEnabled();
    expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(1);
    expect((await hook(page, 'getUi')).selected, 'the tile Undo took away is not selected').toEqual([]);
    // The board still works: a press selects the tile that is there, and a picture chosen goes onto it.
    await clickTile(page, 0);
    expect((await hook(page, 'getUi')).selected).toEqual([0]);
    await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles[0].custom).toBe(true);

    // A page added and taken back: the view goes back to a page that is there, and says so.
    await page.locator('#btn-add-page').click();
    await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
    await undoButton(page).click();
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 1');
    expect((await hook(page, 'getView')).page).toBe(0);
    // Redo brings the page back blank, white like the first, not as a grey stand-in.
    await redoButton(page).click();
    await expect.poll(async () => (await hook(page, 'getPages')).length).toBe(2);
    expect(await pagePixel(page, 1, 5, 5), 'the page Redo brings back').toEqual(await pagePixel(page, 0, 5, 5));
    const shown = (await hook(page, 'getView')).page;
    await expect(page.locator('#page-indicator')).toHaveText(`Page ${shown + 1} / 2`);
    // And once more back to one page, which a press on its tile still reaches.
    await undoButton(page).click();
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 1');
    await clickTile(page, 0);
    expect((await hook(page, 'getUi')).selected).toEqual([0]);
});

// Fixed (pending release) with the test above: a tile stays selected by who it is, not by its place in the page's list,
// so a tile that Undo puts back in front of it does not take its place.
test('after Undo puts a tile back in front of the selected one, Delete still takes away the tile selected', {
    tag: ['@KD81', '@C13'],
}, async ({ page }) => {
    await startBoard(page);
    const add = page.locator('#btn-add-tile');
    // The first tile goes to one side with a picture on it; the second stays in the middle, plain.
    await add.click();
    const c = await tileCentre(page, 0);
    await dragCanvas(page, c, { x: c.x - 250, y: c.y });
    await page.locator('#input-upload-symbol').setInputFiles(fixtureFile('pictures/custom-1.png'));
    await expect.poll(async () => (await hook(page, 'getPages'))[0].tiles[0].custom).toBe(true);
    await add.click();
    const tiles = async () => (await hook(page, 'getPages'))[0].tiles.map((t: { custom: boolean }) => t.custom);
    expect(await tiles()).toEqual([true, false]);
    // Delete the pictured tile, then choose the plain one, now first in the list.
    await clickTile(page, 0);
    await deleteButton(page).click();
    expect(await tiles()).toEqual([false]);
    await clickTile(page, 0);
    expect((await hook(page, 'getUi')).selected).toEqual([0]);
    // Undo puts the pictured tile back in front of it: the plain one is still the one selected, now second.
    await undoButton(page).click();
    await expect.poll(tiles).toEqual([true, false]);
    expect((await hook(page, 'getUi')).selected, 'the plain tile chosen, now second').toEqual([1]);
    await expect(deleteButton(page)).toHaveText('Delete 1 selected');
    await deleteButton(page).click();
    expect(await tiles(), 'Delete took away the tile chosen, not the one Undo put back').toEqual([true]);
});

// ---- Row 14: the stepper -----------------------------------------------------

test('the stepper tells screen readers which step is the current one', {
    tag: ['@KD43', '@C14'],
}, async ({ page }) => {
    const current = () => page.locator('#progress-stepper [aria-current="step"]')
        .evaluateAll((steps) => steps.map((s) => s.getAttribute('data-step-view')));
    await openApp(page);
    await expect(page.locator('#progress-stepper .stepper-step.active')).toHaveAttribute('data-step-view', 'upload-view');
    const onUpload = await current();
    await openSaved(page, 'micro', { uploads: false });
    await expect(page.locator('#progress-stepper .stepper-step.active')).toHaveAttribute('data-step-view', 'result-view');
    expect({ onUpload, onResult: await current() }).toEqual({ onUpload: ['upload-view'], onResult: ['result-view'] });
});

// ---- Row 15: the settings buttons --------------------------------------------

/** Whether the preview frames at two times are pixel for pixel the same. */
async function sameFrames(page: import('@playwright/test').Page, a: number, b: number): Promise<boolean> {
    return (await hook(page, 'frameAtSize', a, 360)) === (await hook(page, 'frameAtSize', b, 360));
}

test('the Motion button stills the beat pulse on the canvas, as the computer\'s reduced-motion setting does', {
    tag: ['@KD44', '@C15'],
}, async ({ page }) => {
    await openSaved(page, 'micro');
    await page.locator('#style-beat-pulse').check();
    // Tile 1 starts at 1.0 s; the pulse runs for its first 0.15 s.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await sameFrames(page, 1.02, 1.1), 'still with the computer\'s setting').toBe(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('#btn-toggle-reduced-motion').click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    expect(await sameFrames(page, 1.02, 1.1), 'still with the Motion button').toBe(true);
});

test('with the Motion button on, the pan buttons scroll at once', {
    tag: ['@KD44', '@C15'],
}, async ({ page }) => {
    await freshProject(page);
    const container = page.locator('#define-canvas-container');
    expect(await container.evaluate((el) => el.scrollHeight - el.clientHeight), 'room to scroll').toBeGreaterThan(100);
    await page.locator('#btn-toggle-reduced-motion').click();
    const firstScroll = await container.evaluateHandle((el) => ({
        top: new Promise<number>((resolve) => el.addEventListener('scroll', () => resolve(el.scrollTop), { once: true })),
    }));
    await page.locator('#btn-pan-down').click();
    expect(await firstScroll.evaluate((h) => h.top), 'the first scroll step lands on the new position').toBe(100);
});

test('the Motion setting is remembered after a reload', {
    tag: ['@KD45', '@C15'],
}, async ({ page }) => {
    await openApp(page);
    await page.locator('#btn-toggle-reduced-motion').click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    await page.reload();
    await appReloaded(page);
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/, { timeout: 2_000 });
});

test('the Motion button reports its state to screen readers', {
    tag: ['@KD46', '@C15'],
}, async ({ page }) => {
    await openApp(page);
    const button = page.locator('#btn-toggle-reduced-motion');
    const off = await button.getAttribute('aria-pressed');
    await button.click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    const on = await button.getAttribute('aria-pressed');
    expect({ off, on }).toEqual({ off: 'false', on: 'true' });
});

// KD47 (the Contrast choice is not remembered) and KD48 (the Contrast and theme buttons do not report their
// state) are retired: those two buttons were removed on 2026-12-14 (CHANGELOG), so there is nothing left to
// remember or to announce. The Motion button's own defects, KD45 and KD46, are above.

test('at phone width, the Motion button still shows only its icon after a click', {
    tag: ['@KD49', '@C15'],
}, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    const motion = page.locator('#btn-toggle-reduced-motion');
    // The words the button shows (innerText leaves out hidden text).
    const words = async () => (await motion.innerText()).replace(/[^A-Za-z]/g, '');
    expect(await words(), 'icon only before a click').toBe('');
    await motion.click();
    await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
    expect(await words()).toBe('');
});

// ---- Row 16: keyboard --------------------------------------------------------

// KD18, fixed (pending release) in B3: the Sync view's key handler took Enter and Space from a focused button. It
// leaves them to any focused control.
test('Enter and Space on a focused button in the Sync view press that button', {
    tag: ['@KD18', '@C16'],
}, async ({ page }) => {
    await timedProject(page);
    const zoom = async () => (await hook(page, 'getUi')).timelineZoom;
    const z = await zoom();
    await page.locator('#btn-sync-zoom-in').focus();
    await page.keyboard.press('Enter');
    await settleSync(page);
    const enter = { zoom: await zoom(), ...(await syncState(page)) };
    await page.locator('#btn-sync-zoom-out').focus();
    await page.keyboard.press('Space');
    await settleSync(page);
    const space = { zoom: await zoom(), ...(await syncState(page)) };
    expect({ enter, space }).toEqual({
        enter: { zoom: z + 20, recording: false, timings: SONG8_TIMINGS },
        space: { zoom: z, recording: false, timings: SONG8_TIMINGS },
    });
});

// KD50, fixed (pending release) in B3: the key handler skipped every input, not only text fields, so Ctrl+Z did nothing
// while a slider had the focus. It skips only text entry now (isTextEntry).
test('Ctrl+Z undoes a sensitivity change while the slider still has the focus', {
    tag: ['@KD50', '@C16'],
}, async ({ page }) => {
    // Rows of dark, mid and pale tiles: 3 found at 200, 6 at 230.
    await startKaraoke(page, { board: [gradedBoard()] });
    const slider = page.locator('#grid-sensitivity');
    const tiles = async () => (await hook(page, 'getPages'))[0].tiles.length;
    await slider.fill('200');
    await slider.fill('230');
    expect(await tiles()).toBe(6);
    await expect(slider).toBeFocused();
    await page.keyboard.press('Control+z');
    await expect.poll(tiles, { timeout: 2_000 }).toBe(3);
});

// Fixed (pending release): the warning is a dialog like the load report. It opens with the focus on Go Back & Fix, keeps
// Tab among its own buttons, closes on Escape with the focus back on the button that asked, and only one opens at a time.
test('the sync-issues warning takes the focus and closes on Escape, like the other confirmations', {
    tag: ['@KD51', '@C16'],
}, async ({ page }) => {
    await untimedSync(page);
    await page.locator('#btn-finish-sync').click();
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
    const warnings = page.locator('body > .warning-modal-overlay');
    const save = saveButton(page);
    await save.click();
    await expect(warnings).toHaveCount(1);
    const dialog = page.getByRole('dialog', { name: '⚠️ Export Warning: Sync Issues Detected' });
    await expect(dialog).toHaveAccessibleDescription(/^You are about to export this project, but we detected 4 synchronization issue/);
    const fix = dialog.getByRole('button', { name: 'Go Back & Fix' });
    const anyway = dialog.getByRole('button', { name: 'Export Anyway' });
    await expect(fix).toBeFocused();
    // Tab and Shift+Tab go round the warning's own controls, never to the page behind it: its two buttons, and its list
    // of four issues, too long for its box, which the keyboard reaches so as to scroll it.
    const list = dialog.getByRole('region', { name: 'Issues found' });
    await page.keyboard.press('Tab');
    await expect(anyway).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(list).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(fix).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(list).toBeFocused();
    await page.keyboard.press('End');
    await expect.poll(() => list.evaluate((l) => l.scrollTop)).toBeGreaterThan(0);
    // Escape closes it, with the focus back on Save.
    await page.keyboard.press('Escape');
    await expect(warnings).toHaveCount(0);
    await expect(save).toBeFocused();

    // Enter on Save asks again, once: the warning has the focus, so the next Enter presses its Go Back & Fix; and Save
    // clicked some other way while it is open opens no second one.
    await page.keyboard.press('Enter');
    await expect(warnings).toHaveCount(1);
    await expect(fix).toBeFocused();
    await save.evaluate((b: HTMLElement) => b.click());
    await expect(warnings).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(warnings).toHaveCount(0);
    await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
    // Nothing is recorded, so the keyboard lands on the button that starts the recording.
    await expect(page.locator('#record-tap-button')).toBeFocused();
});

// KD135, read from the code by the review of 22 December and seen on 23 December: the report on a project that has
// opened speaks See Song's words on every page.
test.fail('on a page that makes a board of cards, the report on a project that has opened counts its cards as cards', {
    tag: ['@known-defect', '@KD135', '@C12'],
    annotation: {
        type: 'known-defect',
        description: 'The report\'s words are written in src/project/report.ts, which knows nothing of the page it is shown on: its first line counts "cues" (stepsLine), and it names the two tracks a Create page made by itself "The vocal track" and "The backing track" (trackLines). On a page that makes a board of cards the teacher placed cards and uploaded no track. The words wanted there belong to the page: they wait for the module that holds each page\'s own words (src/teach/place.ts, not on main yet), so that a page\'s words are written once.',
    },
}, async ({ page }) => {
    await page.goto('/resource-creator-rhythm/');
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    const tray = page.locator('#resource-tray');
    for (const name of ['Cherry', 'Shh']) await tray.getByRole('button', { name: new RegExp(`^Place ${name}\\b`) }).click();
    expect((await hook(page, 'getPages'))[0].tiles.length, 'two cards on the board').toBe(2);
    const saved = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
    await loadProject(page, saved, 'my-board.json');
    const report = page.locator('#load-report');
    await expect(report).toBeVisible();
    const words = await report.innerText();
    await report.getByRole('button', { name: 'OK' }).click();
    expect(words, 'the report counts what opened').toMatch(/\b2 \w+/);
    expect(words, 'the report on a board of two cards').toMatch(/\b2 cards\b/);
});
