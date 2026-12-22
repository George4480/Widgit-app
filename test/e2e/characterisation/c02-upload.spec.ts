// Row 2: the upload step. How chosen files are sorted into the songboard, vocal
// and backing slots (handleFiles), the slot lists and their × buttons, Clear All,
// what enables Start Project, swapping the two audio cards, and the project name,
// which gives every output file its name (projectFileBase).

import { test, expect } from '../support/test';
import { hook, openApp, saveProject } from '../support/app';
import { createProject, manifest, pageAreaFile, shownSize } from '../support/fixtures';
import { chooseFiles, fixtureFile, renamed, startKaraoke, type Payload } from './upload-define-helpers';

const WAV = 'audio/song8-full-44k.wav';
const wav = (name: string): Payload => renamed(WAV, name);
const png = (name: string): Payload => renamed('pictures/custom-1.png', name, 'image/png');
const pdf = (name: string): Payload => renamed('boards/a4p-4x4.pdf', name, 'application/pdf');
const files = (page: import('@playwright/test').Page) => hook(page, 'getFiles');

/** Duration of the song the project plays (the Sync view's audio element). */
async function songSeconds(page: import('@playwright/test').Page): Promise<number> {
    await page.waitForFunction(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).readyState >= 1);
    return page.evaluate(() => (document.getElementById('sync-audio-player') as HTMLAudioElement).duration);
}

test.describe('@C02 upload: sorting files into slots', () => {
    test('audio goes to the backing slot for backing/inst/karaoke names, else to vocal for vocal/full/mix/demo', async ({ page }) => {
        await openApp(page);
        await chooseFiles(page, [wav('Song (Backing).wav'), wav('Song - Vocal.wav')]);
        expect(await files(page)).toEqual({ pdf: null, images: [], vocal: 'Song - Vocal.wav', backing: 'Song (Backing).wav' });
        await expect(page.locator('#status-vocal')).toHaveText('Song - Vocal.wav');
        await expect(page.locator('#status-backing')).toHaveText('Song (Backing).wav');
        await expect(page.locator('#card-vocal')).toHaveClass(/\bfilled\b/);
        await expect(page.locator('#card-backing')).toHaveClass(/\bfilled\b/);

        // The backing keywords are checked first: "inst" beats "full", "karaoke" beats "mix".
        await chooseFiles(page, [wav('full_instrumental.wav')]);
        expect((await files(page)).backing).toBe('full_instrumental.wav');
        await chooseFiles(page, [wav('karaoke mix.wav')]);
        expect((await files(page)).backing).toBe('karaoke mix.wav');
        // Recorded as it is: plain substrings, so "Instructions" counts as backing
        // and "remix" as vocal.
        await chooseFiles(page, [renamed(WAV, 'Instructions.mp3', 'audio/mpeg')]);
        expect((await files(page)).backing).toBe('Instructions.mp3');
        await chooseFiles(page, [wav('remix.wav')]);
        expect((await files(page)).vocal).toBe('remix.wav');
        await chooseFiles(page, [wav('demo take.wav')]);
        expect(await files(page)).toEqual({ pdf: null, images: [], vocal: 'demo take.wav', backing: 'Instructions.mp3' });
    });

    test('audio with no keyword fills the empty slot, vocal first, then replaces the vocal', async ({ page }) => {
        await openApp(page);
        await chooseFiles(page, [wav('one.wav')]);
        expect(await files(page)).toMatchObject({ vocal: 'one.wav', backing: null });
        await chooseFiles(page, [wav('two.wav')]);
        expect(await files(page)).toMatchObject({ vocal: 'one.wav', backing: 'two.wav' });
        await chooseFiles(page, [wav('three.wav')]);
        expect(await files(page)).toMatchObject({ vocal: 'three.wav', backing: 'two.wav' });
        // Audio is recognised by its MIME type as well as by .mp3/.wav.
        await chooseFiles(page, [{ ...wav('track'), mimeType: 'audio/ogg' }]);
        expect(await files(page)).toMatchObject({ vocal: 'track', backing: 'two.wav' });
    });

    test('files that are not audio, PDF or images are ignored without a message', async ({ page }) => {
        await openApp(page);
        const junk = Buffer.from('not a song');
        await chooseFiles(page, [
            { name: 'clip.webm', mimeType: 'video/webm', buffer: junk },
            { name: 'notes.txt', mimeType: 'text/plain', buffer: junk },
            { name: 'noext', mimeType: '', buffer: junk },
        ]);
        expect(await files(page)).toEqual({ pdf: null, images: [], vocal: null, backing: null });
        await expect(page.locator('#error-box')).toBeHidden();
        await expect(page.locator('#status-songboard')).toHaveText('No images loaded');
        await expect(page.locator('#status-vocal')).toHaveText('No audio loaded');
        await expect(page.locator('#status-backing')).toHaveText('No audio loaded');
    });

    test('board files: images sort by number, a PDF replaces images, images replace a PDF', async ({ page }) => {
        await openApp(page);
        await chooseFiles(page, [png('page10.png'), png('page2.png'), png('page1.png')]);
        expect((await files(page)).images).toEqual(['page1.png', 'page2.png', 'page10.png']);
        await expect(page.locator('#status-songboard')).toHaveText('3 images loaded');
        await expect(page.locator('#list-songboard .card-file-item span'))
            .toHaveText(['1. page1.png', '2. page2.png', '3. page10.png']);

        await chooseFiles(page, [pdf('board.pdf')]);
        expect(await files(page)).toMatchObject({ pdf: 'board.pdf', images: [] });
        // A PDF is looked round for artwork outside its pages, and the card says what that found (KD55; whole-sheet.spec.ts).
        await expect(page.locator('#status-songboard')).toHaveText('PDF Loaded. Nothing is cut off.');
        await expect(page.locator('#list-songboard .card-file-item span')).toHaveText(['board.pdf']);

        await chooseFiles(page, [png('extra.png')]);
        expect(await files(page)).toMatchObject({ pdf: null, images: ['extra.png'] });
        // Recorded as it is: the same picture chosen again is listed twice.
        await chooseFiles(page, [png('extra.png')]);
        expect((await files(page)).images).toEqual(['extra.png', 'extra.png']);
        await expect(page.locator('#status-songboard')).toHaveText('2 images loaded');

        // In one choice, the last board file decides.
        await chooseFiles(page, [png('b.png'), pdf('a.pdf')]);
        expect(await files(page)).toMatchObject({ pdf: 'a.pdf', images: [] });
        await chooseFiles(page, [pdf('a.pdf'), png('b.png')]);
        expect(await files(page)).toMatchObject({ pdf: null, images: ['b.png'] });
    });

    test('Start Project opens image pages in that numeric order, each at its own size', async ({ page }) => {
        await openApp(page);
        await chooseFiles(page, [
            renamed('boards/image-3page-p1.png', 'page10.png', 'image/png'), png('page2.png'), fixtureFile(WAV),
        ]);
        await createProject(page);
        const pages = await hook(page, 'getPages');
        expect(pages.map((p) => [p.width, p.height])).toEqual([[240, 240], [1000, 1414]]);
    });

    test('a PDF page is the file\'s own page area at two pixels a point: a CropBox cuts it, a turn swaps its sides, an origin changes nothing', async ({ page }) => {
        // Recorded as it is. pdf.js draws the page area (the CropBox clipped to the
        // MediaBox) and nothing outside it, so artwork the file keeps outside it is
        // not read (KD55).
        for (const name of ['crop-hides-art', 'rot90', 'origin-offset', 'crop-offset-rot270']) {
            await openApp(page);
            await chooseFiles(page, [pageAreaFile(name), fixtureFile(WAV)]);
            await createProject(page);
            const [pg] = await hook(page, 'getPages');
            const want = shownSize(manifest().pageAreas[name].pages[0]);
            expect({ name, width: pg.width, height: pg.height }, name).toEqual({ name, ...want });
        }
        // The cropped page is smaller than the sheet it was cut from.
        const sheet = manifest().pageAreas['crop-hides-art'].pages[0];
        const cut = shownSize(sheet);
        expect(cut.width).toBeLessThan(Math.trunc(sheet.width * 2));
        expect(cut.height).toBeLessThan(Math.trunc(sheet.height * 2));
    });
});

test.describe('@C02 upload: lists, × buttons, Clear All and Start Project', () => {
    test('Start Project needs a board and a song; Create Symbol Board never does', async ({ page }) => {
        await openApp(page);
        const start = page.locator('#generate-button');
        await expect(start).toBeDisabled();
        await expect(page.locator('#btn-create-board')).toBeEnabled();

        await chooseFiles(page, [pdf('board.pdf')]);
        await expect(start).toBeDisabled();
        await chooseFiles(page, [wav('song vocal.wav')]);
        await expect(start).toBeEnabled();

        await page.getByTitle('Remove PDF').click();
        expect((await files(page)).pdf).toBeNull();
        await expect(page.locator('#status-songboard')).toHaveText('No images loaded');
        await expect(page.locator('#card-songboard')).not.toHaveClass(/\bfilled\b/);
        await expect(start).toBeDisabled();

        await chooseFiles(page, [png('p1.png'), png('p2.png')]);
        await expect(start).toBeEnabled();
        await page.getByTitle('Remove image p1.png').click();
        expect((await files(page)).images).toEqual(['p2.png']);
        await expect(page.locator('#list-songboard .card-file-item span')).toHaveText(['1. p2.png']);
        // Recorded as it is: the count is not made singular.
        await expect(page.locator('#status-songboard')).toHaveText('1 images loaded');

        // A × removes its file without selecting the card underneath.
        await page.getByTitle('Remove vocal').click();
        expect((await files(page)).vocal).toBeNull();
        await expect(page.locator('#status-vocal')).toHaveText('No audio loaded');
        await expect(page.locator('#card-vocal')).not.toHaveClass(/\b(filled|selected)\b/);
        await expect(start).toBeDisabled();

        // A backing track alone is enough to start.
        await chooseFiles(page, [wav('song backing.wav')]);
        await expect(start).toBeEnabled();
        await page.getByTitle('Remove backing').click();
        expect(await files(page)).toEqual({ pdf: null, images: ['p2.png'], vocal: null, backing: null });
        await expect(start).toBeDisabled();
    });

    test('Clear All asks first when files are loaded, then empties every slot but keeps the name', async ({ page }) => {
        await openApp(page);
        const modal = page.locator('.warning-modal-overlay:not([id])');
        await page.locator('#input-song-title').fill('Kept name');

        // Nothing loaded: no question, nothing changes.
        await page.locator('#btn-clear-uploads').click();
        await expect(modal).toHaveCount(0);

        await chooseFiles(page, [pdf('board.pdf'), wav('a vocal.wav'), wav('a backing.wav')]);
        await expect(page.locator('#generate-button')).toBeEnabled();
        await page.locator('#btn-clear-uploads').click();
        await expect(modal.locator('.warning-modal-title')).toHaveText('🗑️ Clear all uploads?');
        await expect(modal.locator('.warning-modal-body')).toHaveText(
            "This removes every image, PDF and audio file you've added so far. You'll need to upload them again.");
        await expect(modal.locator('button')).toHaveText(['Cancel', 'Clear uploads']);
        await expect(modal.getByRole('button', { name: 'Cancel' })).toBeFocused();

        // Cancel, Escape and the backdrop all keep the files.
        await modal.getByRole('button', { name: 'Cancel' }).click();
        await expect(modal).toHaveCount(0);
        await page.locator('#btn-clear-uploads').click();
        await page.keyboard.press('Escape');
        await expect(modal).toHaveCount(0);
        await page.locator('#btn-clear-uploads').click();
        await modal.click({ position: { x: 5, y: 5 } });
        await expect(modal).toHaveCount(0);
        expect(await files(page)).toEqual({ pdf: 'board.pdf', images: [], vocal: 'a vocal.wav', backing: 'a backing.wav' });

        await page.locator('#btn-clear-uploads').click();
        await modal.getByRole('button', { name: 'Clear uploads' }).click();
        await expect(modal).toHaveCount(0);
        expect(await files(page)).toEqual({ pdf: null, images: [], vocal: null, backing: null });
        await expect(page.locator('#status-songboard')).toHaveText('No images loaded');
        await expect(page.locator('#status-vocal')).toHaveText('No audio loaded');
        await expect(page.locator('#status-backing')).toHaveText('No audio loaded');
        await expect(page.locator('.card-file-item')).toHaveCount(0);
        await expect(page.locator('#generate-button')).toBeDisabled();
        await expect(page.locator('#input-song-title')).toHaveValue('Kept name');
        expect((await hook(page, 'getView')).title).toBe('Kept name');
    });
});

test.describe('@C02 upload: swapping the audio cards', () => {
    test('selecting one card and then the other swaps the vocal and backing files', async ({ page }) => {
        await openApp(page);
        await chooseFiles(page, [fixtureFile('boards/a4p-4x4.pdf'), fixtureFile(WAV), fixtureFile('audio/song30-backing-44k.wav')]);
        expect(await files(page)).toMatchObject({ vocal: 'song8-full-44k.wav', backing: 'song30-backing-44k.wav' });
        const vocal = page.locator('#card-vocal'), backing = page.locator('#card-backing');

        // A second click on the selected card deselects it.
        await vocal.click();
        await expect(vocal).toHaveClass(/\bselected\b/);
        await vocal.click();
        await expect(vocal).not.toHaveClass(/\bselected\b/);

        await vocal.click();
        await backing.click();
        expect(await files(page)).toMatchObject({ vocal: 'song30-backing-44k.wav', backing: 'song8-full-44k.wav' });
        await expect(page.locator('#status-vocal')).toHaveText('song30-backing-44k.wav');
        await expect(page.locator('#status-backing')).toHaveText('song8-full-44k.wav');
        await expect(page.locator('.assignment-card.selected')).toHaveCount(0);
        await expect(vocal).toHaveClass(/\bfilled\b/);
        await expect(backing).toHaveClass(/\bfilled\b/);
        // Known defect: see known-defects/upload-define.spec.ts, "after the audio cards are swapped, the file lists follow the files, and the × beside a name removes that file".

        // The other way round swaps them back.
        await backing.click();
        await vocal.click();
        expect(await files(page)).toMatchObject({ vocal: 'song8-full-44k.wav', backing: 'song30-backing-44k.wav' });

        // The song the project plays is whichever file is in the vocal slot.
        await vocal.click();
        await backing.click();
        await createProject(page);
        expect(await files(page)).toMatchObject({ vocal: 'song30-backing-44k.wav', backing: 'song8-full-44k.wav' });
        expect(await songSeconds(page)).toBe(30);
    });

    test('a swap with one empty card moves the file across', async ({ page }) => {
        await openApp(page);
        await chooseFiles(page, [fixtureFile('boards/a4p-4x4.pdf'), fixtureFile(WAV)]);
        await page.locator('#card-vocal').click();
        await page.locator('#card-backing').click();
        expect(await files(page)).toMatchObject({ vocal: null, backing: 'song8-full-44k.wav' });
        await expect(page.locator('#status-vocal')).toHaveText('No audio loaded');
        await expect(page.locator('#status-backing')).toHaveText('song8-full-44k.wav');
        await expect(page.locator('#card-vocal')).not.toHaveClass(/\bfilled\b/);
        await expect(page.locator('#card-backing')).toHaveClass(/\bfilled\b/);
        // With only a backing track, the project plays the backing track.
        await expect(page.locator('#generate-button')).toBeEnabled();
        await createProject(page);
        expect(await songSeconds(page)).toBe(8);
    });
});

test.describe('@C02 upload: the project name and output file names', () => {
    test('the name is kept exactly as typed', async ({ page }) => {
        await openApp(page);
        await page.locator('#input-song-title').fill('  Twinkle, twinkle!  ');
        expect((await hook(page, 'getView')).title).toBe('  Twinkle, twinkle!  ');
        await page.locator('#input-song-title').fill('');
        expect((await hook(page, 'getView')).title).toBe('');
    });

    // projectFileBase: runs of characters other than letters, digits, - and _
    // become "_", leading and trailing "_" go, and an empty result is "see-song".
    const NAMES: [string, string][] = [
        ['My Song', 'My_Song'],
        ['', 'see-song'],
        ["Mama Don't Allow!", 'Mama_Don_t_Allow'],
        ['  Twinkle, twinkle... (v2)  ', 'Twinkle_twinkle_v2'],
        ['***', 'see-song'],
        ['Café-Song_2', 'Caf_-Song_2'],
    ];
    for (const [title, stem] of NAMES) {
        test(`Save names the file ${stem}_project.json for the name ${JSON.stringify(title)}`, async ({ page }) => {
            await startKaraoke(page, { title, board: [fixtureFile('pictures/custom-1.png')] });
            // Fill takes an undo snapshot, which is what enables Save.
            await page.locator('#btn-autocomplete-grid').click();
            const saved = await saveProject(page);
            expect(saved.name).toBe(`${stem}_project.json`);
            expect(saved.json.songTitle).toBe(title);
        });
    }
});

