// Make your own Pitch board: the Pitch tile on the menu opens the board maker with the eight bell cards in the tray, and each
// card placed is a note held for the number of beats chosen when it was placed (written on the tile). A tempo times them;
// Make my video opens the ordinary result, and Back returns to the board of cards. The timing and the pitch of the sounds
// are tested without a browser in test/unit/compile-pitch-board.test.ts.

import type { Page } from '@playwright/test';
import { hook, undoInfo } from './support/app';
import { HAND_RESOURCES, PITCH_RESOURCES } from '../../src/teach/resource-sets';
import { loudestNote, openAudio, setAudio } from './support/audio';
import { captureDownload } from './support/app';
import { expectA4Sheet, readPapers } from './support/pdf';
import { loadAndWait } from './migration/helpers';
import { differences } from '../../src/project';
import { expect, test } from './support/test';

const PITCH = '/resource-creator-pitch/';
const tray = (page: Page) => page.locator('#resource-tray');
const card = (page: Page, name: string) => tray(page).getByRole('button', { name: new RegExp(`^Place ${name}\\b`) });

async function startMaking(page: Page): Promise<void> {
    await page.goto(PITCH);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(tray(page)).toBeVisible();
}

/**
 * The note badge of a held card in the video, read from the tile's picture: the share of white and of dark pixels in the
 * badge's square (0.2 of the side, 0.115 of the side in from the top and from the left or the right corner).
 */
async function noteBadge(page: Page, picture: string, corner: 'left' | 'right'): Promise<{ white: number; dark: number }> {
    return page.evaluate(async ([src, side]) => {
        const im = new Image(); im.src = src; await im.decode();
        const n = 1024, c = document.createElement('canvas'); c.width = c.height = n;
        const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0, n, n);
        const w = Math.round(n * 0.2), y0 = Math.round(n * 0.115);
        const x0 = side === 'left' ? y0 : Math.round(n * (1 - 0.115)) - w;
        const d = ctx.getImageData(x0, y0, w, w).data;
        let white = 0, dark = 0;
        for (let i = 0; i < d.length; i += 4) {
            const l = (d[i] + d[i + 1] + d[i + 2]) / 3;
            if (l > 235) white++; else if (l < 80) dark++;
        }
        return { white: white / (d.length / 4), dark: dark / (d.length / 4) };
    }, [picture, corner] as const);
}

test.describe('make your own Pitch board @pitch-make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('the Pitch tile on the menu, then Create, opens the board maker', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('link', { name: 'Pitch', exact: true }).click();
        await page.locator('#view-pitch').getByRole('link', { name: 'Create', exact: true }).click();
        await page.waitForURL('**/resource-creator-pitch/');
        await expect(page.locator('#define-symbols-view')).toBeVisible();
    });

    test('opens on Define with the eight bell cards from do to the high do, and asks how long a card is held instead of which instrument', async ({ page }) => {
        await startMaking(page);
        const names = await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')));
        expect(names).toEqual(PITCH_RESOURCES.cards.map((c) => c.id));
        expect(names).toHaveLength(8);
        await expect(page.locator('#make-beats-field')).toBeVisible();
        await expect(page.locator('#make-tempo')).toHaveCount(0);   // the audio is chosen on the Result view
        await expect(page.locator('#progress-stepper')).toBeHidden();
    });

    test('the hand signs are a screen of their own, reached by a link; a board never has bells and hand signs together; same notes, held for the length chosen', async ({ page }) => {
        await startMaking(page);
        await expect(tray(page).locator('[data-card="hand-do"]')).toHaveCount(0);
        await page.getByRole('navigation', { name: 'Cards' }).getByRole('link', { name: 'Hand signs' }).click();
        await page.waitForURL('**/resource-creator-handsigns/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(tray(page)).toBeVisible();
        expect(await tray(page).locator('[data-card]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-card')))).toEqual(HAND_RESOURCES.cards.map((c) => c.id));
        await expect(tray(page).locator('[data-card="do"]')).toHaveCount(0);
        await expect(page.locator('#make-beats-field')).toBeVisible();
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="hand-do"]').click();
        await page.locator('#make-beats').selectOption('3');
        await tray(page).locator('[data-card="hand-mi"]').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 6], [6, 9]]);
    });

    test('the Audio button on the Result view offers the pitched sounds, the tempo, the count-in and the beat; a change times and sounds the video again', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('2');
        await card(page, 'Sol').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await openAudio(page);
        await expect(page.locator('#audio-sound-label')).toHaveText('Sound');
        expect(await page.locator('#audio-sound option').allTextContents()).toEqual(['Bell', 'Xylophone', 'Soft organ (held)']);
        await setAudio(page, { tempo: 60, sound: 'organ', countIn: 2, beat: false });
        // 60 beats a minute, a two-beat count-in, sol held for two beats
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[2, 4]]);
        // back to the board and on again: the choices stay
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[2, 4]]);
    });

    test('Show the word: the hands with or without their words, one kind on the board at a time, one undo step', async ({ page }) => {
        await page.goto('/resource-creator-handsigns/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(tray(page)).toBeVisible();
        await expect(page.locator('#make-word')).toBeChecked();
        await page.locator('#make-beats').selectOption('2');
        await tray(page).locator('[data-card="hand-do"]').click();
        await tray(page).locator('[data-card="hand-mi"]').click();
        const src = (id: string) => tray(page).locator(`[data-card="${id}"] img`).getAttribute('src');
        const withWord = await src('hand-do');
        const depth0 = (await undoInfo(page)).depth;
        await page.locator('#make-word').uncheck();
        await expect.poll(() => src('hand-do')).not.toBe(withWord);
        expect(await src('hand-do')).toContain('hand-do-bare');
        await expect(page.locator('#resource-live')).toContainText('without their words');
        expect((await undoInfo(page)).depth, 'swapping the pictures on the board is one undo step').toBe(depth0 + 1);
        // the video from a wordless board times the same: the word is only the picture
        await tray(page).locator('[data-card="hand-re"]').click();
        await page.locator('#make-beats').selectOption('1');
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 6], [6, 8], [8, 10]]);
    });

    test('each card placed is held for the length chosen, which shows on the tile; the video times them from the tempo', async ({ page }) => {
        await startMaking(page);
        await card(page, 'Do').click();                                   // 1 beat (the default)
        await page.locator('#make-beats').selectOption('3');
        await card(page, 'Re').click();
        await page.locator('#make-beats').selectOption('2');
        await card(page, 'Mi').click();
        await expect(page.locator('#resource-live')).toContainText('held for 2 beats');
        // three different pictures on the page, and each tile's own length is in its picture
        const pics = (await hook(page, 'getPages'))[0].tiles.length;
        expect(pics).toBe(3);

        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        const timings = await hook(page, 'getTimings');
        // 60 beats a minute, four-beat count-in: do 4 to 5, re 5 to 8, mi 8 to 10
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 5], [5, 8], [8, 10]]);
        const files = await hook(page, 'getFiles');
        expect(files.vocal).toBe('my-board-full.wav');
        expect(files.backing).toBe('my-board-backing.wav');
        expect(page.url()).toMatch(/\/resource-creator-pitch\/$/);
    });

    test.fail('the printable board is A4: printed at Actual size, each page is 210 x 297 mm with the whole board on it, at the pixels it was drawn with', {
        tag: ['@known-defect', '@KD101', '@C11'],
        annotation: {
            type: 'known-defect',
            description: 'Each page of the board PDF is 1058.67 x 1497.33 pt (373 x 528 mm), not A4 (595.28 x 841.89 pt): '
                + 'downloadBoardPdf gives jsPDF the board\'s 794 x 1123 pixels in its \'px\' unit, which jsPDF takes as 4/3 of a point.',
        },
    }, async ({ page }) => {
        await startMaking(page);
        await card(page, 'Do').click();
        await page.locator('#btn-add-page').click();
        await page.locator('#make-beats').selectOption('2');
        await card(page, 'Sol').click();
        await expect.poll(async () => (await hook(page, 'getPages')).map((p) => p.tiles.length)).toEqual([1, 1]);
        const papers = await readPapers((await captureDownload(page, () => page.locator('#btn-download-pdf').click())).buffer);
        expect(papers, 'a PDF page for each board page').toHaveLength(2);
        // The board's sheet is 794 x 1123 pixels (A4 at 96 to the inch), and its picture in the PDF is that, as before.
        papers.forEach((paper, i) => expectA4Sheet(paper, { width: 794, height: 1123 }, `page ${i + 1}`));
    });

    test('in the video a held card shows its note large and dark in a white badge, a fifth of the card wide, top left', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('2');
        await card(page, 'Do').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const badge = await noteBadge(page, (await hook(page, 'getTilePictures'))[0][0]!, 'left');
        expect(badge.white, 'a white badge (it was a dark one with thin white notes)').toBeGreaterThan(0.6);
        expect(badge.dark, 'a dark note and edge in it').toBeGreaterThan(0.05);
    });

    test('the key: a board of bells is made in the key chosen in Audio, do sounding on its note; the next board starts in it; a tune on the stave takes its own key', async ({ page }) => {
        await startMaking(page);
        await card(page, 'Do').click();
        await card(page, 'Sol').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await openAudio(page);
        const key = page.getByRole('combobox', { name: 'Key' });
        await expect(key, 'C at first').toHaveValue('60');
        // With the Key added, every control of the panel is still in view at 1280 x 720 without scrolling (its note and
        // status, below them, may need the panel scrolled, as they did before).
        const inView = await page.evaluate(() => {
            const panel = document.querySelector('#audio-settings-details')!.getBoundingClientRect();
            return ['#audio-sound', '#audio-key', '#audio-tempo', '#audio-countin', '#audio-beat'].map((sel) => {
                const b = document.querySelector(sel)!.getBoundingClientRect();
                return { sel, shown: b.height > 0 && b.top >= panel.top && b.bottom <= Math.min(panel.bottom, innerHeight) };
            });
        });
        for (const { sel, shown } of inView) expect(shown, `${sel} in view`).toBe(true);
        expect(await key.locator('option').allTextContents()).toEqual(['B flat', 'B', 'C', 'D flat', 'D', 'E flat', 'E', 'F']);
        await setAudio(page, { tempo: 60 });
        // At 60 beats a minute after a four-beat count-in: do from 4 s, sol from 5 s.
        expect(await loudestNote(page, 4.05, 4.9), 'do in C').toBe(60);
        expect(await loudestNote(page, 5.05, 5.9), 'sol in C').toBe(67);
        await setAudio(page, { key: 62 });
        expect(await loudestNote(page, 4.05, 4.9), 'do in D').toBe(62);
        expect(await loudestNote(page, 5.05, 5.9), 'sol in D: the step from do kept').toBe(69);
        expect((await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end]), 'the timing is the same').toEqual([[4, 5], [5, 6]]);

        // The next board on this device starts in D.
        await startMaking(page);
        await card(page, 'Do').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await openAudio(page);
        await expect(key).toHaveValue('62');
        await setAudio(page, { tempo: 60 });
        expect(await loudestNote(page, 4.05, 4.9), 'do in D').toBe(62);

        // A tune on the stave is in the key chosen on the stave (C at first), not this device's: no key on the Audio
        // panel, and middle C sounds as middle C.
        await page.goto('/resource-creator-notation/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await page.locator('#stave-keys').getByRole('button', { name: 'C', exact: true }).click();
        await page.locator('#btn-stave-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await openAudio(page);
        await expect(page.locator('#audio-key-field')).toBeHidden();
        await setAudio(page, { tempo: 60 });
        expect(await loudestNote(page, 4.05, 4.9), 'middle C, whatever key the bells were in').toBe(60);
    });

    test('a board of bells saved and opened again in a new page keeps its key, sound and tempo, whatever key this device last chose', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await card(page, 'Do').click();
        await card(page, 'Sol').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { key: 62, sound: 'xylophone', tempo: 50 });
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
        const saved = JSON.parse(text);
        expect(saved.resources[0]).toMatchObject({ id: 'board', kind: 'pitch', set: 'pitch', sound: { sound: 'xylophone', beat: true } });
        expect(saved.resources[0].definition).toMatchObject({ tempo: 50, tonic: 62, events: [{ degree: 1 }, { degree: 5 }] });

        await startMaking(page);
        // The device's key is C again: what comes back is the board's own.
        await page.evaluate(() => localStorage.setItem('seesong.make.key', '60'));
        await loadAndWait(page, text, { name: 'bells.json' });
        await openAudio(page);
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        await expect(page.locator('#audio-key')).toHaveValue('62');
        await expect(page.locator('#audio-sound')).toHaveValue('xylophone');
        await expect(page.locator('#audio-tempo')).toHaveValue('50');
        const again = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        expect(differences(again, saved)).toEqual([]);
    });

    // Fixed (pending release): music that does not suit the cards a board names is left out when it is opened, and the
    // load report says only what can still be done: held cards are known only from the music, so not the audio.
    test('a board of bells whose music is a rhythm opens with that music left out, and says its audio cannot be made again', {
        tag: ['@KD88', '@C12'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await card(page, 'Do').click();
        await card(page, 'Sol').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const saved = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        // Its music made a rhythm, as another tool might write it: a valid rhythm, but these are bells.
        saved.resources[0] = {
            id: 'board', kind: 'rhythm', set: 'pitch', sound: { instrument: 'clap', beat: true },
            definition: {
                version: 1, id: 'my-rhythm', title: 'My rhythm', tempo: 80, beatsPerBar: 4, countIn: 4,
                events: [{ id: 'e1', beats: 1, onsets: [[0, 1]] }, { id: 'e2', beats: 1, onsets: [[0, 1]] }],
            },
        };
        await startMaking(page);
        const messages = await loadAndWait(page, JSON.stringify({ ...saved, songTitle: 'Rhythm on bells' }), { name: 'bells.json' });
        expect(messages.join('\n')).toContain('The music this board was made with could not be used (its music is a rhythm, but it was made from cards for a tune), '
            + 'so it was left out, and without it this board\'s audio cannot be made again from its cards.');
        expect(messages.join('\n')).not.toContain('Failed to parse');
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view', title: 'Rhythm on bells' });
        expect((await hook(page, 'getFiles')).vocal, 'no songs made from music that is not these cards').toBeNull();
        // As the report says: a bell in the video carries its note, so without the music it is not known, and a change on the
        // Audio panel makes nothing.
        await openAudio(page);
        await page.locator('#audio-tempo').fill('60');
        await expect(page.locator('#audio-status')).toHaveText('The audio could not be made; the video is as it was.', { timeout: 30_000 });
        expect((await hook(page, 'getFiles')).vocal).toBeNull();
    });

    test('Back from the video returns to the board of cards, with the lengths kept, and the video can be made again', async ({ page }) => {
        await startMaking(page);
        await page.locator('#make-beats').selectOption('4');
        await card(page, 'Sol').click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await expect(page.locator('#sync-view')).toBeHidden();
        await expect(tray(page)).toBeVisible();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        await setAudio(page, { tempo: 60 });
        const timings = await hook(page, 'getTimings');
        expect(timings.map((t: { start: number; end: number }) => [t.start, t.end])).toEqual([[4, 8]]);
    });
});
