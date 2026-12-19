// Opening a project (slice A, review follow-ups): what a load replaces, what it
// refuses, and which of two loads wins. Everything goes through the real Load
// button and the alerts a person sees; what the app holds is read through the test
// hook. The committed 0.2.0 files under test/fixtures/formats are the projects
// opened, so what is checked is the loader and the host, not a fixture builder.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { hook, loadProject, openApp, reportOf, undoInfo, untilOpened } from './support/app';
import { ROOT, boardFiles, createProject, defineCanvasReady, fixtureFile } from './support/fixtures';
import { acceptAllDialogs, holdFileRead } from './support/hold';
import { revealSettings } from './support/settings';
import { ACCESSORS, loadAndWait, readState, SAID, settle } from './migration/helpers';
import { chooseFiles, clickCanvas, clickTile, deleteButton, gradedBoard, startKaraoke } from './characterisation/upload-define-helpers';
import { stepButton } from './characterisation/c12-16-helpers';

const committed = (name: string): string => fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.0', `${name}.json`), 'utf8');

/** The committed file with an edit made to it, as text for the Load button. */
const edited = (name: string, edit: (file: any) => void): string => {
    const file = JSON.parse(committed(name));
    edit(file);
    return JSON.stringify(file);
};

/**
 * Everything a refused load must leave as it was: each state accessor, the ids, what
 * is held and what the project says it was made from, the undo and redo history, the
 * title, and the song in each player.
 */
async function openProject(page: Page) {
    return {
        state: await readState(page, ACCESSORS),
        ids: await hook(page, 'getIds'),
        sources: await hook(page, 'getSources'),
        undo: await undoInfo(page),
        title: await page.locator('#input-song-title').inputValue(),
        songs: await page.evaluate(() => ['sync-audio-player', 'order-audio-player']
            .map((id) => (document.getElementById(id) as HTMLAudioElement).getAttribute('src'))),
    };
}

const REFUSED = "Failed to parse project file. Make sure it's a valid See Song project JSON.";

/** Micro opened with nothing held: its board and songs are missing, with how to bring them back. */
const MICRO_MISSING = [
    SAID.picturesToDrop(['a4p-4x4.pdf']), SAID.tracksToAdd({ vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav' }),
];

test.describe('@C12 opening a project leaves nothing of the last one selected', () => {
    test('the tiles selected in the open project are not selected in the one that opens', { tag: ['@KD57'] }, async ({ page }) => {
        await startKaraoke(page, { board: [gradedBoard()] });
        await clickTile(page, 8);
        expect((await hook(page, 'getUi')).selected).toEqual([8]);
        await expect(deleteButton(page)).toHaveText('Delete Selected (1)');

        // micro has four tiles, so a selected tile 9 means something that is not there.
        await loadAndWait(page, committed('micro'), { name: 'micro.json' });
        await settle(page);
        expect((await hook(page, 'getUi')).selected, 'tiles selected after the load').toEqual([]);

        // On the Define view of the project that opened, the tool bar and a press on the board are as for any new project.
        await stepButton(page, 'define-symbols-view').click();
        await settle(page);
        await expect(deleteButton(page)).toHaveText('Delete Selected');
        await clickCanvas(page, { x: 20, y: 20 });
        expect((await hook(page, 'getUi')).selected).toEqual([]);
    });

    test('the step selected on the Sync view is not selected in the project that opens', { tag: ['@KD57'] }, async ({ page }) => {
        await openApp(page);
        await loadAndWait(page, committed('micro'), { name: 'micro.json' });
        await settle(page);
        await stepButton(page, 'sync-view').click();
        await settle(page);
        await page.keyboard.press('ArrowDown');
        await expect.poll(async () => (await hook(page, 'getUi')).selectedSyncIndex, 'step selected on the Sync view').toBeGreaterThanOrEqual(0);

        await loadAndWait(page, committed('micro'), { name: 'micro.json' });
        await settle(page);
        expect((await hook(page, 'getUi')).selectedSyncIndex, 'step selected after the load').toBe(-1);
    });
});

test.describe('@C12 a page that cannot be drawn does not hang the load', () => {
    // A canvas is whole pixels, so a page less than one pixel across has nothing in it.
    for (const [side, other] of [['width', 'height'], ['height', 'width']] as const) {
        test(`a page with a ${side} under one pixel takes the usual size for it, and the project opens`, { tag: ['@KD58'] }, async ({ page }) => {
            await openApp(page);
            const text = edited('micro', (f) => { f.pages[0][side] = 0.4; });
            const messages = await loadAndWait(page, text, { name: 'thin.json', timeout: 10_000 });
            expect(messages).toEqual([reportOf('Micro', {
                repaired: [`Page 1 has a ${side} that is not usable, so ${side === 'width' ? 800 : 1100} was used.`],
                missing: MICRO_MISSING,
            })]);
            const [first] = await hook(page, 'getPages');
            expect(first[side], `the ${side} of page 1`).toBe(side === 'width' ? 800 : 1100);
            expect(first[other], `the ${other} of page 1`).toBe(other === 'width' ? 1190 : 1683);
        });
    }

    test('a page this browser cannot draw is refused with the reason, and the open project is as it was', { tag: ['@KD58'] }, async ({ page }) => {
        // A project with its song in both players and an edit in its history: what a refused load could lose.
        await openApp(page);
        await chooseFiles(page, [fixtureFile('audio/song8-full-44k.wav')]);
        await loadAndWait(page, committed('micro'), { name: 'micro.json' });
        await settle(page);
        await revealSettings(page);   // the Result view starts with its settings shut
        const stagesOnResult = page.locator('#scaffold-result-enabled');
        await stagesOnResult.setChecked(!(await stagesOnResult.isChecked()));
        const before = await openProject(page);
        expect(before.undo.depth, 'steps of history to lose').toBe(2);
        expect(before.songs.every((s) => !!s), 'a song in both players').toBe(true);

        // Within the limits a file may state, and beyond what any browser's canvas can hold.
        const text = edited('micro', (f) => { f.pages[0].width = 32767; f.pages[0].height = 32767; });
        const messages = await loadAndWait(page, text, { name: 'too-big.json', timeout: 10_000 });
        expect(messages).toEqual([`${REFUSED}\n\nThe project could not be built from the file: page 1 is 32767 × 32767 pixels, which this browser cannot draw`]);
        expect(await openProject(page), 'the open project after the refusal').toEqual(before);
    });
});

test.describe('@C12 a project file chosen earlier does not open over one chosen later', () => {
    // A project file is read, checked and built before it opens, which takes longer for a big one,
    // so two files chosen one after the other can be ready in the other order. The page says in its
    // console when it drops a file for that reason; a person sees the project they chose last.
    const fileTitled = (title: string) => edited('micro', (f) => { f.songTitle = title; });
    const titleOpen = (page: Page) => page.locator('#input-song-title').inputValue();

    /** Held at its read: chosen, but not yet read. Everything else goes on. */
    async function chooseSlowly(page: Page, title: string) {
        const slow = await holdFileRead(page, 'first.json', 0, 'text');
        await loadProject(page, fileTitled(title), 'first.json');
        await slow.reached();
        return slow;
    }

    /** Wait for what became of the file that was held: it opened (its report says so) or it was dropped (the console says so). */
    async function becameOfIt(page: Page, title: string): Promise<'opened' | 'dropped'> {
        const logs: string[] = [];
        page.on('console', (m) => logs.push(m.text()));
        const report = page.locator('#load-report-title').filter({ hasText: `Project "${title}" is open.` });
        await expect.poll(async () => (await report.count()) > 0 || logs.some((l) => l.includes('first.json was not opened')),
            { timeout: 10_000, message: `waiting for what became of "${title}"` }).toBe(true);
        return (await report.count()) > 0 ? 'opened' : 'dropped';
    }

    test('the file chosen last is the one that stays open, whichever is read first', { tag: ['@KD59'] }, async ({ page }) => {
        await openApp(page);
        const said = acceptAllDialogs(page);
        const slow = await chooseSlowly(page, 'First');
        await loadAndWait(page, fileTitled('Second'), { name: 'second.json' });
        await settle(page);
        expect(await titleOpen(page)).toBe('Second');

        await slow.release();
        expect(await becameOfIt(page, 'First'), 'what became of the file chosen first').toBe('dropped');
        expect(await titleOpen(page), 'the project open at the end').toBe('Second');
        expect(said.filter((m) => m.includes('"First"')), 'alerts about the file chosen first').toEqual([]);
    });

    test('if the file chosen later cannot be opened, the one chosen before still opens', { tag: ['@KD59'] }, async ({ page }) => {
        await openApp(page);
        acceptAllDialogs(page);
        const slow = await chooseSlowly(page, 'First');
        const [refused, ...more] = await loadAndWait(page, '{"app":"See Song"}', { name: 'second.json' });
        expect(more).toEqual([]);
        expect(refused.startsWith(REFUSED), refused).toBe(true);

        await slow.release();
        expect(await becameOfIt(page, 'First'), 'what became of the file chosen first').toBe('opened');
        expect(await titleOpen(page)).toBe('First');
    });

    test('a project made with Create while a file is still being read is not replaced by the file', { tag: ['@KD59'] }, async ({ page }) => {
        await openApp(page);
        acceptAllDialogs(page);
        const slow = await chooseSlowly(page, 'First');
        await page.locator('#input-song-title').fill('Made');
        await chooseFiles(page, [...boardFiles('a4p-4x4'), fixtureFile('audio/song8-full-44k.wav')]);
        await createProject(page);
        await defineCanvasReady(page);
        expect(await titleOpen(page)).toBe('Made');

        await slow.release();
        expect(await becameOfIt(page, 'First'), 'what became of the file chosen first').toBe('dropped');
        expect(await titleOpen(page), 'the project open at the end').toBe('Made');
        expect((await hook(page, 'getView')).view).toBe('define-symbols-view');
    });
});

/** A black RGB PNG whose pixel data is stored, not compressed, so its size follows from its dimensions. */
function storedPng(w: number, h: number): Buffer {
    const chunk = (type: string, data: Buffer) => {
        const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(zlib.crc32(body) >>> 0);
        return Buffer.concat([length, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;   // bit depth
    ihdr[9] = 2;   // RGB
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.alloc((w * 3 + 1) * h), { level: 0 })), chunk('IEND', Buffer.alloc(0)),
    ]);
}

test.describe('@C12 a big picture in a project is not left out for its size', () => {
    // What Save writes for a picture the teacher added is the picture as a PNG, whatever size it came in: a
    // 12 megapixel photo is tens of megabytes of text. The Release 0 build read any such picture back.
    test('a picture of more than 48 million characters opens on its tile', async ({ page }) => {
        const png = storedPng(4400, 3000);
        const picture = `data:image/png;base64,${png.toString('base64')}`;
        expect(picture.length, 'characters in the picture').toBeGreaterThan(48 * 1024 * 1024);

        await openApp(page);
        const said = acceptAllDialogs(page);
        // Over the 50 MB the browser driver takes from memory: the file goes by its path.
        const file = test.info().outputPath('big-picture.json');
        fs.writeFileSync(file, edited('micro', (f) => { f.pages[0].symbols[0].customImageBase64 = picture; }));
        await page.locator('#input-global-load').setInputFiles(file);
        await untilOpened(page, said, 60_000);
        expect(said).toEqual([reportOf('Micro', { missing: MICRO_MISSING })]);
        const [first] = await hook(page, 'getPages');
        expect(first.tiles.map((t) => t.custom), 'which tiles have a picture of their own').toEqual(first.tiles.map((_, i) => i === 0));
    });
});
