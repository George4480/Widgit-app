// Row 12: saving and loading through the global bar. The save format itself
// (every old format, malformed files, round trips of the reference projects)
// is covered by ../migration.spec.ts; this file covers the buttons, the file
// chooser, the messages, what a loaded project shows and plays, and the view it
// opens on. Save is saveProjectJson, behind confirmExport; Load is
// handleProjectLoadFile (both in index.tsx).

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { captureDownload, hook, openApp, openChosen, reportOf, saveProject, undoInfo } from '../support/app';
import fs from 'node:fs';
import { assetIdOfFile, fixtureFile, uploadFiles } from '../support/fixtures';
import { loadAndWait, settle } from '../migration/helpers';
import { confirmModal, freshProject, openOrder, tapTiles, untimedSync } from './c06-09-helpers';
import { acceptDialog } from './upload-define-helpers';
import {
    editableState, openedReport, openSaved, redoButton, saveButton, savedJson, shownViews, sourceFilesOf, stepperState,
    syncPlayer, undoButton,
} from './c12-16-helpers';

const KEYS = [
    'app', 'version', 'date', 'songTitle', 'mode', 'sourceFiles', 'styleConfig', 'gridConfig', 'scaffold',
    'latencyOffset', 'currentView', 'globalSequence', 'timings', 'round', 'pages', 'ids', 'assets', 'audio',
];
const MICRO_SOURCES = {
    pdfName: 'a4p-4x4.pdf', imageNames: [], audioVocalName: 'song8-full-44k.wav', audioBackingName: 'song8-backing-44k.wav',
};
const json = (v: unknown) => ({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v)) });

/** Press Load and return the file chooser it opens. */
async function loadChooser(page: Page) {
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-global-load').click();
    return chooser;
}

test.describe('@C12 the Save button', () => {
    test('Save is disabled until a project exists; Load is always enabled', async ({ page }) => {
        await openApp(page);
        await expect(saveButton(page)).toBeDisabled();
        await expect(saveButton(page)).toHaveAttribute('title', 'Save current project to file');
        await expect(saveButton(page)).toHaveAccessibleName('Save current project to a JSON file');
        const load = page.locator('#btn-global-load');
        await expect(load).toBeEnabled();
        // Since the package (slice A+) Load opens a project file or a package, and its picker lists both.
        await expect(load).toHaveAttribute('title', 'Load a project file (.json) or a package (.seesong)');
        await expect(load).toHaveAccessibleName('Load a project file or a package');
        await expect(page.locator('#input-global-load')).toBeHidden();
        await expect(page.locator('#input-global-load')).toHaveAttribute('accept', '.json,.seesong');

        // A new project: Save is enabled once the first edit has taken an undo snapshot.
        // Known defect: see known-defects/project-undo-settings.spec.ts (disabled right after Start Project).
        await freshProject(page);
        await openOrder(page);
        await tapTiles(page, [0]);
        await expect(saveButton(page)).toBeEnabled();
    });

    test('Save downloads <title>_project.json with the whole project; currentView is the view Save was pressed in', async ({ page }) => {
        await openSaved(page, 'micro');
        const saved = await saveProject(page);
        expect(saved.name).toBe('Micro_project.json');
        expect(Object.keys(saved.json)).toEqual(KEYS);
        expect(saved.json).toMatchObject({
            app: 'See Song', version: '0.2.1', songTitle: 'Micro', mode: 'karaoke', sourceFiles: MICRO_SOURCES,
            latencyOffset: 0, currentView: 'result-view', round: { start: -1, end: -1 },
        });
        expect(Date.now() - Date.parse(saved.json.date)).toBeLessThan(120_000);
        // 0.2.0 gives every step an id (its occurrence); the rest is as 0.1.0 wrote it.
        expect(saved.json.globalSequence.map(({ id, ...step }: { id: string }) => step)).toEqual(savedJson('micro').globalSequence);
        expect(saved.json.globalSequence.map((s: { id: string }) => s.id)).toEqual(['o1', 'o2', 'o3', 'o4']);
        expect(saved.json.ids).toEqual({ tile: 17, occurrence: 5 });
        // ...and names the songs it is made with by their content. A file saved before
        // 0.2.0 said nothing about the board, so the pages name none (see reopen.spec.ts).
        const full = fixtureFile('audio/song8-full-44k.wav');
        const backing = fixtureFile('audio/song8-backing-44k.wav');
        expect(saved.json.audio).toEqual({ full: assetIdOfFile(full), backing: assetIdOfFile(backing) });
        expect(saved.json.assets).toEqual([
            { id: assetIdOfFile(full), kind: 'audio', bytes: fs.statSync(full).size, name: 'song8-full-44k.wav' },
            { id: assetIdOfFile(backing), kind: 'audio', bytes: fs.statSync(backing).size, name: 'song8-backing-44k.wav' },
        ].sort((a, b) => (a.id < b.id ? -1 : 1)));
        expect(saved.json.timings.map((t: any) => [t.st, t.et])).toEqual([[1, 2.5], [2.5, 4], [4, 5.5], [5.5, 7]].map(([s, e]) => [
            expect.closeTo(s, 6), expect.closeTo(e, 6)]));
        expect(Object.keys(saved.json.pages[0])).toEqual(['pageIndex', 'width', 'height', 'symbols', 'sequence']);
        expect(Object.keys(saved.json.pages[0].symbols[0]))
            .toEqual(['id', 'x', 'y', 'width', 'height', 'direction', 'startTime', 'endTime', 'customImageBase64']);

        // The same project saved from the Sync view says so.
        await page.locator('#progress-stepper .stepper-step[data-step-view="sync-view"]').click();
        await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
        expect((await saveProject(page)).json.currentView).toBe('sync-view');
    });

    test('with untimed tiles, Save warns first: Go Back & Fix opens Sync, the backdrop closes it, Export Anyway saves', async ({ page }) => {
        await untimedSync(page);
        await page.locator('#btn-finish-sync').click();
        await expect.poll(async () => (await hook(page, 'getView')).view).toBe('result-view');
        const modal = confirmModal(page);

        await saveButton(page).click();
        await expect(modal.title).toHaveText('⚠️ Export Warning: Sync Issues Detected');
        await expect(modal.body.locator('.warning-issue-item')).toHaveText([1, 2, 3, 4].map((n) => new RegExp(`^⚠️ Tile ${n} \\(Un-synced Timing\\):`)));
        expect(await modal.buttons.allTextContents()).toEqual(['Go Back & Fix', 'Export Anyway']);
        await modal.button('Go Back & Fix').click();
        await expect(modal.overlay).toHaveCount(0);
        expect(await hook(page, 'getView')).toMatchObject({ view: 'sync-view' });
        expect((await hook(page, 'getUi')).selectedSyncIndex).toBe(0);

        // A click on the backdrop closes the warning and does nothing else.
        await saveButton(page).click();
        await expect(modal.overlay).toHaveCount(1);
        await modal.overlay.click({ position: { x: 5, y: 5 } });
        await expect(modal.overlay).toHaveCount(0);
        expect((await hook(page, 'getView')).view).toBe('sync-view');
        await expect(saveButton(page)).toBeFocused();

        const file = await captureDownload(page, async () => {
            await saveButton(page).click();
            await modal.button('Export Anyway').click();
        });
        await expect(modal.overlay).toHaveCount(0);
        // The focus is back on Save, where it was asked from (KD51).
        await expect(saveButton(page)).toBeFocused();
        // No title: projectFileBase gives "see-song".
        expect(file.name).toBe('see-song_project.json');
        const saved = JSON.parse(file.buffer.toString('utf8'));
        expect(saved).toMatchObject({ songTitle: '', currentView: 'sync-view' });
        expect(saved.timings.map((t: any) => [t.st, t.et])).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    });
});

test.describe('@C12 the Load button', () => {
    test('Load opens a chooser for one .json file; See Song and "Widget Machine" files load, other files are refused', async ({ page }) => {
        await openApp(page);
        await uploadFiles(page, sourceFilesOf('micro'));
        let chooser = await loadChooser(page);
        expect(chooser.isMultiple()).toBe(false);
        expect(await chooser.element().evaluate((el) => (el as HTMLElement).id)).toBe('input-global-load');
        // The app's earlier name is accepted: the project opens, with its report.
        expect(await openChosen(page, chooser, json({ ...savedJson('micro'), app: 'Widget Machine' }), 15_000))
            .toEqual([openedReport('micro', 'Micro')]);
        // The file is from before boards were named by content, so the board uploaded first is offered, once the
        // report is closed.
        await confirmModal(page).button('Not now').click();
        await settle(page);
        const loaded = await editableState(page);
        expect(loaded).toMatchObject({ title: 'Micro', count: 4 });
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view' });

        // Another app's file is refused and the open project stays as it was.
        chooser = await loadChooser(page);
        expect(await acceptDialog(page, () => chooser.setFiles(json({ ...savedJson('micro'), app: 'Another App', songTitle: 'Other' }))))
            .toEqual({ type: 'alert', message: 'Invalid project file. Must be a See Song project.' });
        expect(await editableState(page)).toEqual(loaded);

        // So is a file that is not JSON. The long-standing sentence comes first;
        // since the project loader (0.2.0) it is followed by the reason.
        chooser = await loadChooser(page);
        expect(await acceptDialog(page, () => chooser.setFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('not a project') })))
            .toEqual({
                type: 'alert',
                message: 'Failed to parse project file. Make sure it\'s a valid See Song project JSON.\n\n'
                    + 'The file is not valid JSON, so it is not a project file (it may be cut short or damaged).',
            });
        expect(await editableState(page)).toEqual(loaded);
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view', title: 'Micro' });
        expect((await undoInfo(page)).depth).toBe(1);
    });

    test('with the board and songs uploaded first, the project opens on its view with the song wired to the players', async ({ page }) => {
        await openSaved(page, 'micro');
        expect(await shownViews(page)).toEqual(['result-view']);
        expect(await hook(page, 'getView')).toEqual({ view: 'result-view', mode: 'karaoke', page: 0, title: 'Micro' });
        await expect(page.locator('#input-song-title')).toHaveValue('Micro');
        expect(await stepperState(page)).toEqual(['✓ done', '✓ done enabled', '✓ done enabled', '✓ done enabled', '5 active']);
        expect(await hook(page, 'getFiles')).toEqual({
            pdf: 'a4p-4x4.pdf', images: [], vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav',
        });

        // The load starts a fresh undo history with one snapshot.
        expect(await undoInfo(page)).toMatchObject({ depth: 1, redoDepth: 0 });
        await expect(undoButton(page)).toBeDisabled();
        await expect(redoButton(page)).toBeDisabled();
        await expect(saveButton(page)).toBeEnabled();

        // The full song goes to the Sync player (the preview's clock) and the Order player.
        await expect.poll(async () => (await syncPlayer(page)).duration).toBe(8);
        const src = (await syncPlayer(page)).src;
        expect(src).toMatch(/^blob:/);
        expect(await page.locator('#order-audio-player').getAttribute('src')).toBe(src);
        await expect(page.locator('#preview-time')).toHaveText('0:00 / 0:08');

        // Play plays it and the preview follows; Pause stops both.
        await page.locator('#btn-play-preview').click();
        await expect.poll(async () => (await hook(page, 'getPreview')).time).toBeGreaterThan(0);
        expect((await hook(page, 'getPreview')).playing).toBe(true);
        await page.locator('#btn-pause-preview').click();
        expect((await hook(page, 'getPreview')).playing).toBe(false);
        expect((await syncPlayer(page)).paused).toBe(true);
        // The board's pictures come back with the project (KD36): see reopen.spec.ts.
    });

    test('with nothing uploaded, the project opens the same way but the players have no song', async ({ page }) => {
        await openSaved(page, 'micro', { uploads: false });
        expect(await shownViews(page)).toEqual(['result-view']);
        expect(await hook(page, 'getView')).toEqual({ view: 'result-view', mode: 'karaoke', page: 0, title: 'Micro' });
        expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: null, backing: null });
        expect(await hook(page, 'getTimings')).toHaveLength(4);
        const player = await syncPlayer(page);
        expect(player.src).toBe('');
        expect(player.duration).toBeNaN();
        await expect(page.locator('#preview-time')).toHaveText('0:00 / 0:00');
        // There is nothing to play, so Play is not offered (KD37, below).
        await expect(page.locator('#btn-play-preview')).toBeDisabled();
        await expect(page.locator('#btn-play-preview')).toHaveAttribute('title', 'No song was chosen before this project was opened, so there is nothing to play.');

        // Saving it again keeps what the file said it was made from (until 0.2.0
        // the names in the file that was loaded were lost, and written empty).
        const saved = await saveProject(page);
        expect(saved.json.sourceFiles).toEqual(MICRO_SOURCES);
        expect(Object.keys(saved.json)).toEqual(KEYS.filter((k) => k !== 'assets' && k !== 'audio'));
        expect(saved.json.globalSequence.map(({ id, ...step }: { id: string }) => step)).toEqual(savedJson('micro').globalSequence);
    });

    test('Play is not offered without a song, and Pause raises no error', { tag: ['@KD37', '@C12'] }, async ({ page }) => {
        // Play used to start the preview on a player with no song (it said it was playing and nothing
        // moved), and Pause then rejected that play() with an uncaught AbortError. A page error fails
        // a test, so this also checks that nothing is thrown.
        await openSaved(page, 'micro', { uploads: false });
        await expect(page.locator('#btn-play-preview')).toBeDisabled();
        await page.locator('#btn-pause-preview').click();
        await page.locator('#btn-rewind-preview').click();
        // The rejection would be reported from a later task; let one go by.
        await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
        expect((await hook(page, 'getPreview')).playing).toBe(false);
    });

    test('a song the browser cannot play leaves the preview stopped, not "playing"', async ({ page }) => {
        await openSaved(page, 'micro');
        await expect(page.locator('#btn-play-preview')).toBeEnabled();
        // play() rejects for a song the browser cannot decode (and for a start it blocks).
        await page.evaluate(() => {
            HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('No decoder for this song.', 'NotSupportedError'));
        });
        await page.locator('#btn-play-preview').click();
        await expect.poll(async () => (await hook(page, 'getPreview')).playing).toBe(false);
        // And it can be tried again.
        await page.locator('#btn-play-preview').click();
        await expect.poll(async () => (await hook(page, 'getPreview')).playing).toBe(false);
    });

    test('a loaded project opens on the view it was saved on; Upload and board mode open the Define view', async ({ page }) => {
        const cases: [string, Record<string, unknown>, string, string[] | null][] = [
            ['Order', { currentView: 'order-view' }, 'order-view', ['✓ done', '✓ done enabled', '3 active', '4', '5']],
            ['Sync', { currentView: 'sync-view' }, 'sync-view', ['✓ done', '✓ done enabled', '✓ done enabled', '4 active', '5']],
            ['Upload', { currentView: 'upload-view' }, 'define-symbols-view', ['✓ done', '2 active', '3', '4', '5']],
            ['board mode', { mode: 'board' }, 'define-symbols-view', null],
        ];
        for (const [label, change, view, stepper] of cases) {
            await openApp(page);
            const text = JSON.stringify({ ...savedJson('micro'), ...change });
            // Nothing is uploaded: the board and songs are missing, except from a printable board, which has neither.
            expect(await loadAndWait(page, text), label).toEqual([change.mode === 'board' ? reportOf('Micro') : openedReport('micro', 'Micro', false)]);
            await settle(page);
            expect((await hook(page, 'getView')).view, label).toBe(view);
            expect(await shownViews(page), label).toEqual([view]);
            if (stepper) {
                await expect(page.locator('#progress-stepper'), label).toBeVisible();
                expect(await stepperState(page), label).toEqual(stepper);
            } else {
                await expect(page.locator('#progress-stepper'), label).toBeHidden();
                await expect(page.locator('#board-tools'), label).toBeVisible();
            }
        }
    });
});
