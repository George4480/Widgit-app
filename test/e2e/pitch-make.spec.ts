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

    test('Note length shows the note of the length chosen, as the stave writes it, in the list before its words; it changes with the list and stays in step with it after a reload @smoke', async ({ page }) => {
        await startMaking(page);
        const length = page.getByRole('combobox', { name: 'Note length', exact: true });
        await expect(length).toBeVisible();
        const drawn = page.locator('#make-beats-field svg');
        const KINDS = ['crotchet', 'minim', 'dotted', 'semibreve'];
        await expect(drawn).toHaveCount(1);
        // What it is called is its name to a reader and under the pointer: the picture and the list's words say the rest.
        await expect(page.locator('#make-beats-field')).toHaveAttribute('title', 'Note length');
        for (const beats of [2, 3, 4, 1, 3]) {
            await length.selectOption(String(beats));
            await expect(drawn, `${beats} beats`).toHaveAttribute('data-kind', KINDS[beats - 1]);
            // It stands in the list's own box, clear of the words after it, and a press on it is a press on the list.
            expect(await page.evaluate(() => {
                const list = document.querySelector<HTMLSelectElement>('#make-beats')!, box = list.getBoundingClientRect(), note = document.querySelector('#make-beats-field svg')!.getBoundingClientRect();
                const words = box.left + parseFloat(getComputedStyle(list).borderLeftWidth) + parseFloat(getComputedStyle(list).paddingLeft);
                return { inside: note.width > 5 && note.left > box.left && note.top > box.top && note.bottom < box.bottom, clear: note.right <= words + 0.5,
                    pressed: document.elementFromPoint(note.left + note.width / 2, note.top + note.height / 2) === list };
            }), `${beats} beats, where the note stands`).toEqual({ inside: true, clear: true, pressed: true });
        }
        // A browser may bring the list's choice back after a reload, or not: either way the note is the choice's.
        await page.reload();
        await expect(length).toBeVisible();
        await expect(drawn).toHaveCount(1);
        await expect.poll(async () => await drawn.getAttribute('data-kind') === KINDS[Number(await length.inputValue()) - 1]).toBe(true);
    });

    test('where the browser has brought the list\'s choice back before the page has run, the note shown first is that length\'s', async ({ page }) => {
        await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.querySelector<HTMLSelectElement>('#make-beats')!.value = '3'; }, { once: true }));
        await startMaking(page);
        await expect(page.getByRole('combobox', { name: 'Note length', exact: true })).toHaveValue('3');
        await expect(page.locator('#make-beats-field svg')).toHaveAttribute('data-kind', 'dotted');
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

    test('the printable board is A4: printed at Actual size, each page is 210 x 297 mm with the whole board on it, at the pixels it was drawn with', {
        tag: ['@KD101', '@C11'],
    }, async ({ page }) => {
        await startMaking(page);
        await card(page, 'Do').click();
        await page.locator('#make-add-page').click();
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
        // With the Key added, and See it on the stave beside it in Key's own row, every control of the panel is still in
        // view at 1280 x 720 without scrolling (its note and status, below them, may need the panel scrolled, as they
        // did before).
        const inView = await page.evaluate(() => {
            const panel = document.querySelector('#audio-settings-details')!.getBoundingClientRect();
            return ['#audio-sound', '#audio-key', '#stave-view-open', '#audio-tempo', '#audio-countin', '#audio-beat'].map((sel) => {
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
    // load report says what can still be done. Held cards were known only from the music, so not the audio; since 29
    // December 2026 they are known by how they look, so the audio too, as a rhythm's.
    test('a board of bells whose music is a rhythm opens with that music left out, and its audio can be made again from its cards, each bell the length the video shows', {
        tag: ['@KD88', '@C12'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await card(page, 'Do').click();
        await page.locator('#make-beats').selectOption('3');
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
            + 'so it was left out, its tempo and key with it. Change them under Audio, on the page in Create that has its cards, and its audio is made again.');
        expect(messages.join('\n')).not.toContain('Failed to parse');
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view', title: 'Rhythm on bells' });
        expect((await hook(page, 'getFiles')).vocal, 'no songs made from music that is not these cards').toBeNull();
        // As the report says: a tempo or a key chosen on the Audio panel makes it. A bell in the video carries its note, drawn.
        await openAudio(page);
        await page.locator('#audio-tempo').fill('60');
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        expect((await hook(page, 'getFiles')).vocal, 'its songs').not.toBeNull();
        const again = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8')).resources[0];
        expect([again.kind, again.set, again.definition.tempo]).toEqual(['pitch', 'pitch', 60]);
        expect(again.definition.events.map((e: { degree: number; beats: number }) => [e.degree, e.beats]), 'the bells of the board').toEqual([[1, 1], [5, 3]]);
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

    // The pentatonic scale (the owner, 22 December 2026): a box at the tray's end puts away the two cards the scale
    // leaves out. Which cards those are is tested without a browser in test/unit/pentatonic-cards.test.ts.
    // Each place in the tray, measured from the tray's own corner: the view slides up a few pixels as the page opens,
    // and a place measured from the window would move with it.
    const places = (page: Page) => tray(page).locator('.tray-card, .tray-gap').evaluateAll((els) => els.map((e) => {
        const b = e.getBoundingClientRect(), t = e.parentElement!.getBoundingClientRect();
        return { id: (e as HTMLElement).dataset.card ?? null, away: (e as HTMLElement).dataset.away ?? null, x: Math.round(b.left - t.left), y: Math.round(b.top - t.top), w: Math.round(b.width), h: Math.round(b.height) };
    }));
    const pentatonic = (page: Page) => page.getByRole('checkbox', { name: 'Pentatonic' });

    test('the pentatonic scale: a box at the tray\'s end puts fa and ti away, each leaving its place empty; kept, for the hand signs and the written notes too; Rhythm has none', async ({ page }) => {
        await startMaking(page);
        const box = pentatonic(page);
        await expect(box).toBeVisible();
        await expect(box).not.toBeChecked();
        expect(await box.evaluate((b) => !!b.closest('#resource-tray')), 'at the end of the tray it changes').toBe(true);
        expect((await page.locator('#make-scale-field').boundingBox())!.height, 'the box and its word: one touch target').toBeGreaterThanOrEqual(44);
        const before = await places(page);
        expect(before.map((p) => p.id)).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'ti', 'do-high']);
        const rowUnder = () => page.evaluate(() => { const c = document.getElementById('make-pages')!.getBoundingClientRect(), t = document.getElementById('resource-tray')!.getBoundingClientRect(); return { below: Math.round(c.top - t.bottom), width: Math.round(c.width), height: Math.round(c.height), tray: Math.round(t.height) }; });
        const controls = await rowUnder();

        // By the keyboard: the box takes Space, and keeps the focus though the tray is filled again around it.
        await box.focus();
        await page.keyboard.press('Space');
        await expect(box).toBeChecked();
        await expect(box).toBeFocused();
        await expect(page.locator('#resource-live')).toHaveText('Pentatonic: Fa and Ti are put away.');
        await expect(tray(page)).toHaveAccessibleName('Bell cards, pentatonic: press one to put it in the next empty slot');
        expect(await tray(page).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')!.replace(/ \(.*$/, '')))).toEqual(['Do', 'Re', 'Mi', 'Sol', 'La', 'High do'].map((name) => `Place ${name}`));
        const after = await places(page);
        expect(after.map((p) => p.id ?? `(${p.away})`)).toEqual(['do', 're', 'mi', '(fa)', 'sol', 'la', '(ti)', 'do-high']);
        // Every place is where it was and as big: the cards left have not moved, and each gap is a card's size.
        expect(after.map(({ x, y, w, h }) => ({ x, y, w, h }))).toEqual(before.map(({ x, y, w, h }) => ({ x, y, w, h })));
        // A gap is not a control and is not read out.
        expect(await tray(page).locator('.tray-gap').evaluateAll((gaps) => gaps.map((g) => [g.getAttribute('aria-hidden'), g.tagName, (g as HTMLElement).tabIndex]))).toEqual([['true', 'SPAN', -1], ['true', 'SPAN', -1]]);
        expect(controls.height, 'the strip of pages is in sight under the tray').toBeGreaterThanOrEqual(44);
        expect(await rowUnder(), 'the tray is as tall, and the strip under it is where it was and as big').toEqual(controls);
        expect(await page.evaluate(() => document.scrollingElement!.scrollHeight), 'the page does not scroll').toBeLessThanOrEqual(720);

        // Kept on the device, for each of Pitch's kinds: the hand signs open on it, with or without their words.
        await page.getByRole('navigation', { name: 'Cards' }).getByRole('link', { name: 'Hand signs', exact: true }).click();
        await page.waitForURL('**/resource-creator-handsigns/');
        await expect(tray(page)).toBeVisible();
        await expect(pentatonic(page)).toBeChecked();
        await expect(tray(page)).toHaveAccessibleName('Hand sign cards, pentatonic: press one to put it in the next empty slot');
        expect((await places(page)).map((p) => p.id ?? `(${p.away})`)).toEqual(['hand-do', 'hand-re', 'hand-mi', '(hand-fa)', 'hand-sol', 'hand-la', '(hand-ti)', 'hand-do-high']);
        await page.getByRole('checkbox', { name: 'Show the word' }).uncheck();
        await expect(page.locator('#resource-live')).toHaveText('Showing the hands without their words.');
        expect((await places(page)).map((p) => p.id ?? `(${p.away})`), 'the word box leaves the scale alone').toEqual(['hand-do', 'hand-re', 'hand-mi', '(hand-fa)', 'hand-sol', 'hand-la', '(hand-ti)', 'hand-do-high']);
        await expect(tray(page).locator('img').first()).toHaveAttribute('src', /hand-do-bare/);

        // The written notes are a scale on C, so theirs are F and B. Taken off, every card is back where it was.
        await page.getByRole('navigation', { name: 'Cards' }).getByRole('link', { name: 'Written note cards', exact: true }).click();
        await page.waitForURL('**/resource-creator-pitches/');
        await expect(tray(page)).toBeVisible();
        await expect(pentatonic(page)).toBeChecked();
        const written = await places(page);
        expect(written.map((p) => p.id ?? `(${p.away})`)).toEqual(['pitch-c4', 'pitch-d4', 'pitch-e4', '(pitch-f4)', 'pitch-g4', 'pitch-a4', '(pitch-b4)', 'pitch-c5']);
        await pentatonic(page).uncheck();
        await expect(page.locator('#resource-live')).toHaveText('Whole scale: F and B are back.');
        await expect(tray(page)).toHaveAccessibleName('Written note cards: press one to put it in the next empty slot');
        const back = await places(page);
        expect(back.map((p) => p.id)).toEqual(['pitch-c4', 'pitch-d4', 'pitch-e4', 'pitch-f4', 'pitch-g4', 'pitch-a4', 'pitch-b4', 'pitch-c5']);
        expect(back.map(({ x, y }) => ({ x, y }))).toEqual(written.map(({ x, y }) => ({ x, y })));
        await pentatonic(page).check();
        await expect(page.locator('#resource-live')).toHaveText('Pentatonic: F and B are put away.');
        await pentatonic(page).uncheck();
        // Not kept once it is taken off: the bells open on the whole scale again.
        await startMaking(page);
        await expect(pentatonic(page)).not.toBeChecked();
        await expect(tray(page).getByRole('button')).toHaveCount(8);
        expect(await page.evaluate(() => localStorage.getItem('seesong.make.scale'))).toBeNull();

        // Rhythm's cards are not notes: no box, on either of its kinds, and the tray as it was.
        for (const [kind, count] of [['rhythm', 5], ['syllables', 8]] as const) {
            await page.goto(`/resource-creator-${kind}/`);
            await page.waitForFunction(() => !!(window as any).__seesongTest);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            await expect(tray(page)).toBeVisible();
            await expect(tray(page).getByRole('button'), kind).toHaveCount(count);
            await expect(page.getByRole('checkbox', { name: 'Pentatonic' }), kind).toHaveCount(0);
            await expect(page.locator('#make-scale-field'), kind).toBeHidden();
            await expect(tray(page).locator('.tray-gap'), kind).toHaveCount(0);
        }
    });

    test('the tray, the strip under it and the page\'s name in the bar come together, once the cards are in the tray: not while their pictures are still on the way', async ({ page }) => {
        // The Pentatonic box is in the tray from the start and is not a card, so the tray is filled once it holds a card,
        // not once it holds anything: a slow device would have shown an empty tray, and what goes with it, at once.
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let asked = 0;
        await page.route(/\/(do|re|mi|fa|sol|la|ti|do-high)[.-][^/]*$/, async (route) => { asked++; await held; await route.continue(); });
        await page.goto(PITCH);
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await expect.poll(() => asked, 'the cards\' pictures are asked for').toBeGreaterThan(0);
        await page.waitForTimeout(300);
        await expect(tray(page), 'no tray yet').toBeHidden();
        for (const with_ of ['#make-pages', '#make-controls', '#make-title', '#make-own-picture']) await expect(page.locator(with_), `nor ${with_}`).toBeHidden();
        expect(await page.evaluate(() => document.body.classList.contains('make-cards')), 'nor the layout of a board of cards').toBe(false);
        release();
        await expect(tray(page)).toBeVisible();
        for (const with_ of ['#make-pages', '#make-title', '#make-own-picture']) await expect(page.locator(with_), with_).toBeVisible();
        await expect(tray(page).getByRole('button')).toHaveCount(8);
        await expect(pentatonic(page)).toBeVisible();
    });

    /** Where the Pentatonic box stands, and how the tray and the row over it are laid out, as measured on the page. */
    const boxPlace = (page: Page) => page.evaluate(() => {
        const trayEl = document.getElementById('resource-tray')!, field = document.getElementById('make-scale-field')!;
        const cards = [...trayEl.querySelectorAll<HTMLElement>(':scope > .tray-card, :scope > .tray-gap')].map((c) => c.getBoundingClientRect());
        const f = field.getBoundingClientRect(), middle = f.top + f.height / 2;
        return {
            parent: field.parentElement!.id,
            /** The rows of cards in the tray, and whether the box is level with a card of one of them. */
            cardRows: new Set(cards.map((c) => Math.round(c.top))).size,
            besideACard: cards.some((c) => middle > c.top && middle < c.bottom),
            /** How far the tray reaches below its lowest card: its own padding, and no row more. */
            under: Math.round(trayEl.getBoundingClientRect().bottom - Math.max(...cards.map((c) => c.bottom))),
            height: Math.round(f.height),
        };
    });

    // The box never has a row of the tray to itself. Where the cards just fill a row, the box dropped under them, and
    // the row it made came off the board: 54 px. A row over the tray has room for it at those widths, so it stands
    // there. With the side tools in one column the tray is wider, and a tablet held sideways (1024 px) has room for
    // the box at the tray's end; a tablet held upright (820 px) has not.
    test('the Pentatonic box never has a row of the tray to itself: on a tablet held upright it stands in the row over the tray, works there, and goes back to the tray\'s end when there is room', async ({ page }) => {
        // The browser says so on the window when sizes are changed while it is still reporting them (a "ResizeObserver
        // loop"): the box is moved a frame later, so it never does.
        await page.addInitScript(() => {
            (window as any).__sizeLoops = [];
            window.addEventListener('error', (e) => { if (/ResizeObserver/.test(String(e.message))) (window as any).__sizeLoops.push(e.message); });
        });
        // A tablet held upright (820 px wide): the eight cards just fill a row of the tray.
        const UPRIGHT = { width: 820, height: 1180 };
        await page.setViewportSize(UPRIGHT);
        await startMaking(page);
        const box = pentatonic(page), field = page.locator('#make-scale-field');
        await expect(box).toBeVisible();
        await expect.poll(async () => (await boxPlace(page)).parent, 'in the row over the tray').toBe('make-controls');
        let place = await boxPlace(page);
        expect(place.cardRows, 'the eight cards in one row').toBe(1);
        expect(place.under, 'the tray ends under its cards: no row for the box').toBeLessThan(20);
        expect(place.height, 'the box and its word: one touch target').toBeGreaterThanOrEqual(44);
        // It is inside the row, after the kinds of card and the note's length, and the row is over the tray.
        expect(await page.evaluate(() => {
            const f = document.getElementById('make-scale-field')!, length = document.getElementById('make-beats-field')!;
            const row = document.getElementById('make-controls')!.getBoundingClientRect(), b = f.getBoundingClientRect(), t = document.getElementById('resource-tray')!.getBoundingClientRect();
            return !!(length.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) && b.left >= row.left && b.right <= row.right && b.top >= row.top && b.bottom <= row.bottom && row.bottom <= t.top;
        }), 'after the note\'s length, inside the row, over the tray').toBe(true);

        // It works there as it does at the tray's end, and keeps the focus.
        await box.focus();
        await page.keyboard.press('Space');
        await expect(box).toBeChecked();
        await expect(page.locator('#resource-live')).toHaveText('Pentatonic: Fa and Ti are put away.');
        await expect(card(page, 'Fa')).toHaveCount(0);
        await expect(tray(page).locator('.tray-gap')).toHaveCount(2);
        await expect(box).toBeFocused();
        expect((await boxPlace(page)).parent, 'the tray filled again leaves it where it is').toBe('make-controls');

        // With room for it, it is at the tray's end again, after the last card: still ticked, still with the focus.
        await page.setViewportSize({ width: 1280, height: 720 });
        await expect.poll(async () => (await boxPlace(page)).parent).toBe('resource-tray');
        place = await boxPlace(page);
        expect(place.besideACard, 'level with the cards').toBe(true);
        expect(await field.evaluate((f) => f.previousElementSibling?.classList.contains('tray-card')), 'after the last card').toBe(true);
        await expect(box).toBeChecked();
        await expect(box).toBeFocused();
        await expect(card(page, 'Fa')).toHaveCount(0);

        // And back in the row over the tray when the window is narrow again.
        await page.setViewportSize(UPRIGHT);
        await expect.poll(async () => (await boxPlace(page)).parent).toBe('make-controls');
        await expect(box).toBeChecked();
        await expect(box).toBeFocused();
        await box.uncheck();
        await expect(card(page, 'Fa')).toBeVisible();
        expect(await page.evaluate(() => (window as any).__sizeLoops), 'no sizes changed while they were being reported').toEqual([]);
    });

    for (const [kind, path] of [['bells', PITCH], ['hand signs', '/resource-creator-handsigns/'], ['written note cards', '/resource-creator-pitches/']] as const) {
        test(`the Pentatonic box is in sight at every width and never alone on a row of the tray: the ${kind}`, async ({ page }) => {
            for (const width of [390, 700, 820, 899, 900, 999, 1000, 1024, 1046, 1080, 1280]) {
                await page.setViewportSize({ width, height: 768 });
                await page.goto(path);
                await page.waitForFunction(() => !!(window as any).__seesongTest);
                await page.evaluate(() => (window as any).__seesongTest.ready);
                await expect(tray(page).locator('.tray-card').first(), `${width}`).toBeVisible();
                await expect(pentatonic(page), `${width}`).toBeVisible();
                // In the tray it is level with a card; where it would not be, it is in the row of controls instead.
                await expect.poll(async () => { const p = await boxPlace(page); return p.parent === 'make-controls' || p.besideACard; }, `${width}: level with a card, or in the row of controls`).toBe(true);
                const place = await boxPlace(page);
                expect(place.under, `${width}: the tray ends under its cards`).toBeLessThan(20);
                expect(place.height, `${width}: a touch target`).toBeGreaterThanOrEqual(44);
            }
        });
    }

    test('the pentatonic box changes the tray and never the board: a fa already placed stays, is said, and is in the video\'s music; a kept choice opens the next board on it', async ({ page }) => {
        test.setTimeout(90_000);
        await startMaking(page);
        await card(page, 'Do').click();
        await card(page, 'Fa').click();
        await card(page, 'Ti').click();
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(3);
        const undo = await undoInfo(page);

        await pentatonic(page).check();
        await expect(page.locator('#resource-live')).toHaveText('Pentatonic: Fa and Ti are put away. The board keeps the 2 it already has.');
        // In sight as well as said (KD109): that the board keeps a card is not something the tray shows.
        await expect(page.locator('#make-notice')).toBeVisible();
        await expect(page.locator('#make-notice')).toHaveText('Pentatonic: Fa and Ti are put away. The board keeps the 2 it already has.');
        expect((await hook(page, 'getPages'))[0].tiles, 'the three cards are still on the board').toHaveLength(3);
        expect(await undoInfo(page), 'the box is no step to undo: it changed nothing on the board').toEqual(undo);
        await expect(card(page, 'Fa')).toHaveCount(0);
        await expect(card(page, 'Ti')).toHaveCount(0);
        // One left on the board is said as one.
        await pentatonic(page).uncheck();
        await page.locator('#btn-global-undo').click();
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(2);
        await pentatonic(page).check();
        await expect(page.locator('#resource-live')).toHaveText('Pentatonic: Fa and Ti are put away. The board keeps the one it already has.');

        // The cards left place as they did, after the ones already there.
        await card(page, 'La').click();
        await expect(page.locator('#resource-live')).toContainText('La, held for 1 beat, placed in slot 3 of');
        await expect(page.locator('#make-notice'), 'the next press takes the notice away').toBeHidden();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const saved = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        expect(saved.resources[0].definition.events.map((e: { degree: number }) => e.degree), 'do, fa and la: the fa is in the tune').toEqual([1, 4, 6]);
        expect(JSON.stringify(saved), 'the scale is the tray\'s, not the board\'s: nothing of it is saved').not.toMatch(/pentatonic/i);

        // Kept: the next board of bells opens on it, with an empty board and nothing said about it.
        expect(await page.evaluate(() => localStorage.getItem('seesong.make.scale'))).toBe('pentatonic');
        await startMaking(page);
        await expect(pentatonic(page)).toBeChecked();
        await expect(tray(page).getByRole('button')).toHaveCount(6);
        await expect(tray(page).locator('.tray-gap')).toHaveCount(2);
        await expect(tray(page)).toHaveAccessibleName('Bell cards, pentatonic: press one to put it in the next empty slot');
    });
});
