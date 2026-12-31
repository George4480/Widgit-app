// The pictures of a board's cards (src/workspace/card-pictures.ts).
//
// A fruit card is its note, its character and its rhythm syllables: the fruit's own word is not drawn on it (since 29
// December 2026). The box beside the cards, which shows the word it is for ("ta di"), takes the syllables off too, as Hand
// signs' box ("do") takes off its words.
//
// A tile of a board is a picture and no more, so a board opened from a file can be carried on only where the page knows
// which card each picture is. It knows the ones it has drawn itself. These it has not: a board saved before the fruit cards
// were what they are now; one saved in another browser, whose copy of the same picture is another file; and a board of held
// cards saved before its video was made, whose lengths ("2 beats") were drawn on the page that saved it. They are known by
// how they look. (Before, "Make my video" said of such a board, with its cards in plain sight, that it had none.)

import fs from 'node:fs';
import type { Page } from '@playwright/test';
import type { PitchEvent } from '../../src/music/pitch';
import type { RhythmEvent } from '../../src/music/rhythm';
import { captureDownload, hook, loadProject, openApp, openFile, saveAll, undoInfo, untilOpened } from './support/app';
import { holdDecodes, openAudio, setAudio } from './support/audio';
import { fixtureFile } from './support/fixtures';
import { byHand, counting, seconds } from './support/seconds';
import { SENT_KEY } from '../../src/teach/board-sent';
import { chooseFiles, makePng } from './characterisation/upload-define-helpers';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { expect, test } from './support/test';

const box = (page: Page) => page.locator('#make-word');
const label = (page: Page) => page.locator('#make-word-field');
const said = (page: Page) => page.locator('#resource-live');
const notice = (page: Page) => page.locator('#make-notice');
const audioStatus = (page: Page) => page.locator('#audio-status');
const card = (page: Page, name: string) => page.locator('#resource-tray').getByRole('button', { name: new RegExp(`^Place ${name} \\(`) });

async function startMaking(page: Page, kind: 'rhythm' | 'syllables' | 'pitch' | 'handsigns' | 'pitches' = 'rhythm'): Promise<void> {
    await page.goto(`/resource-creator-${kind}/`);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#resource-tray .tray-card').first()).toBeVisible();
}

/** Place cards, each held for its beats where that is given; waits until each is on the board. */
async function put(page: Page, cards: readonly (string | readonly [string, number])[]): Promise<void> {
    for (const one of cards) {
        const [name, beats] = typeof one === 'string' ? [one, 0] : one;
        const before = (await tiles(page)).length;
        if (beats > 0) await page.locator('#make-beats').selectOption(String(beats));
        await card(page, name).click();
        await expect.poll(async () => (await tiles(page)).length, `${name} is on the board`).toBe(before + 1);
    }
}

/** The pictures on the board, tile by tile, each a data URL. */
const tiles = async (page: Page): Promise<string[]> => (await hook(page, 'getTilePictures')).flat().map((src) => src ?? '');

const FILES = ['beet', 'cherry', 'pineapple', 'avocado', 'shh'].flatMap((id) => [id, `${id}-bare`]);
const jpeg = (path: string) => `data:image/jpeg;base64,${fs.readFileSync(path).toString('base64')}`;
/** The board's pictures by the names of the app's own files, byte for byte; '?' for one that is none of them. */
const onBoard = async (page: Page): Promise<string[]> => (await tiles(page)).map((src) => FILES.find((name) => jpeg(`src/teach/cards/${name}.jpg`) === src) ?? '?');
/** The pictures of the cards beside the board, by the same names. */
const inTray = (page: Page): Promise<string[]> => page.locator('#resource-tray .tray-card img').evaluateAll((all) => all.map((img) => new URL((img as HTMLImageElement).src).pathname.replace(/^.*\//, '').replace(/-[\w-]{8}\.jpg$/, '')));
const WITH = ['beet', 'cherry', 'pineapple', 'avocado', 'shh'], WITHOUT = WITH.map((id) => `${id}-bare`);

/** Each card's sounds (how many) or its step and length, from a board's music. */
const eventsOf = (events: readonly (RhythmEvent | PitchEvent)[]) => events.map((e) => ('onsets' in e ? e.onsets.length : `${e.degree}${e.octave ? '\'' : ''}:${e.beats}`));
/** What the video on show is made from, card by card. */
const heard = async (page: Page): Promise<(number | string)[]> => eventsOf((await saveAnyway(page)).resources[0].definition.events);
/** Make the video, and read what it was made from. */
async function video(page: Page): Promise<(number | string)[]> {
    await page.locator('#btn-make-video').click();
    await expect(page.locator('#result-view'), 'the video is made').toBeVisible({ timeout: 20_000 });
    return heard(page);
}
/** Which tile each sound of the video on show is on: its page, and its place there. */
const cues = async (page: Page): Promise<string[]> => (await saveAnyway(page)).globalSequence.map((step: { page: number; sym: number }) => `${step.page}/${step.sym}`);
/** Another tempo for the video on show, and what it is made from once it is made again. */
async function atTempo(page: Page, tempo: number): Promise<(number | string)[]> {
    const slider = page.locator('#audio-tempo');
    if (!(await slider.isVisible())) await page.locator('#btn-toggle-audio').click();
    await slider.fill(String(tempo));
    const { definition } = (await saveAnyway(page)).resources[0];
    expect(definition.tempo, 'its tempo').toBe(tempo);
    return eventsOf(definition.events);
}
async function backToBoard(page: Page): Promise<void> {
    await page.locator('#back-to-sync-from-result').click();
    await expect(page.locator('#define-symbols-view')).toBeVisible();
}
const undo = (page: Page) => page.locator('#btn-global-undo').click();
const redo = (page: Page) => page.locator('#btn-global-redo').click();

/** A saved project with each of its pictures changed for the one `other` gives for it, at every place it stands in. */
async function repictured(project: any, other: (src: string) => Promise<string>): Promise<string> {
    let text = JSON.stringify(project);
    for (const src of new Set(text.match(/data:image\/jpeg;base64,[A-Za-z0-9+/=]+/g))) text = text.replaceAll(src, await other(src));
    return text;
}
/** A picture drawn out and written again by a browser, at another quality: the same picture, and another file. */
const writtenAgain = (page: Page, src: string, side?: number): Promise<string> => page.evaluate(async ([from, side]) => {
    const picture = new Image();
    picture.src = from as string;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = (side as number | undefined) ?? picture.naturalWidth;
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
}, [src, side] as const);

/** Give the page pictures of the teacher's own, and wait until they are on the board. */
async function addOwn(page: Page, ...pictures: Buffer[]): Promise<void> {
    const before = (await tiles(page)).length;
    const jpg = (buffer: Buffer) => buffer[0] === 0xff;
    await page.locator('#make-own-picture-files').setInputFiles(pictures.map((buffer, i) => ({ name: `own-${i + 1}.${jpg(buffer) ? 'jpg' : 'png'}`, mimeType: jpg(buffer) ? 'image/jpeg' : 'image/png', buffer })));
    await expect.poll(async () => (await tiles(page)).length, 'the teacher\'s own are on the board').toBe(before + pictures.length);
}
/** What the page asks for at these addresses is kept from it until it is let go. */
async function heldBack(page: Page, what: RegExp | ((url: URL) => boolean)): Promise<{ letGo: () => void; asked: string[] }> {
    let letGo = () => {};
    const held = new Promise<void>((resolve) => { letGo = resolve; }), asked: string[] = [];
    await page.route(what, async (route) => { asked.push(route.request().url()); await held; await route.continue(); });
    return { letGo, asked };
}
/** They are kept from it for good, from the next page on, and it does not give them up either: what waits for one of them waits until the test has failed. */
async function neverLetGo(page: Page, what: RegExp): Promise<void> {
    await page.addInitScript(() => { AbortController.prototype.abort = () => undefined; });
    await page.route(what, () => undefined);
}
/** The pictures of the cards without their words or syllables. A page that shows them with asks for these once it is there; an opened board with a picture that is none of its cards is not all read until they have come. */
const BARE = /-bare-[\w-]{8}\.jpg$/;
/** The small copies of the fruit cards as boards had them before. Each has its card's name, as the picture beside the board has, and that one is asked for first. */
const smallCopies = () => {
    const beside = new Map<string, string>();
    return ({ pathname }: URL): boolean => {
        const name = /\/(beet|cherry|pineapple|avocado)-[\w-]{8}\.jpg$/.exec(pathname)?.[1];
        if (name === undefined) return false;
        if (!beside.has(name)) beside.set(name, pathname);
        return beside.get(name) !== pathname;
    };
};

/** Pictures as they are drawn, point for point: a picture has one address on the page it was chosen on and another in a saved file. */
const drawn = (page: Page, srcs: readonly string[]): Promise<string[]> => page.evaluate((all) => Promise.all(all.map(async (src) => {
    const picture = new Image();
    picture.src = src;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = picture.naturalWidth; canvas.height = picture.naturalHeight;
    canvas.getContext('2d')!.drawImage(picture, 0, 0);
    return canvas.toDataURL('image/png');
})), srcs);

/** The Ensemble page's tab is not opened: what was sent waits where it was put. */
const OPENS_A_TAB = () => { window.open = () => ({ focus: () => undefined }) as unknown as Window; };
const toEnsemble = (page: Page) => page.locator('#btn-make-ensemble');
/** The board that waits for the Ensemble page, card by card; null while there is none. */
const sent = async (page: Page): Promise<(number | string)[] | null> => {
    const waits = await page.evaluate((key) => localStorage.getItem(key), SENT_KEY);
    return waits === null ? null : eventsOf(JSON.parse(waits).resource.definition.events);
};
/** From now on, keep all that the page tells, where it is seen or (`resource-live`) where a reader hears it, or beside the audio; `told` gives it. */
const keepTold = (page: Page, where: 'make-notice' | 'resource-live' | 'audio-status' = 'make-notice') => page.evaluate((id) => {
    const told: string[] = (window as any).told = [], line = document.getElementById(id)!;
    new MutationObserver(() => { if (line.textContent) told.push(line.textContent); }).observe(line, { childList: true, characterData: true, subtree: true });
}, where);
const told = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).told);
const NOT_READY = 'The board is not ready yet. Press Ensemble again in a moment.';
const NO_CARD = 'None of the pictures on this board is a card this page can play. Add a card first, or open the board on the page it was made on.';
const UNSURE = 'Some of the cards could not be checked, so they may not sound as they should. Check the connection and open the board again.';
const NOT_FETCHED = 'The pictures could not be fetched, so the cards were not changed. Check the connection and try again.';
const ANOTHERS = 'One of the cards is not this page\'s, so it will not sound.';
/** A picture as a teacher's photo is: like no card, and as large as one unless it is said. */
const photo = (width = 1024, height = 1024) => makePng(width, height, (x, y) => [x % 256, y % 256, 128]);

test.describe('the pictures of a board\'s cards @card-pictures', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('the fruit\'s own word is a card\'s name and is on no picture of it: under the card beside the board, and what a reader is told, with the syllables or without', async ({ page }) => {
        await startMaking(page);
        const names = () => page.locator('#resource-tray .tray-card').evaluateAll((all) => all.map((b) => [(b as HTMLElement).innerText.trim(), b.getAttribute('aria-label')!.replace(/ \(.*$/, ''), b.querySelector('img')!.alt]));
        const NAMES = ['Beet', 'Cherry', 'Pineapple', 'Avocado', 'Shh'].map((name) => [name, `Place ${name}`, '']);
        expect(await names()).toEqual(NAMES);
        await label(page).click();
        await expect.poll(() => inTray(page)).toEqual(WITHOUT);
        expect(await names(), 'without the syllables').toEqual(NAMES);
    });

    test('in the activities the teacher\'s switch for words takes the syllables off the fruit too: where a level is chosen and where a card is; each card is called what it was', async ({ page }) => {
        const pictures = (inside: string) => page.locator(`${inside} img`).evaluateAll((all) => all.map((img) => new URL((img as HTMLImageElement).src).pathname.replace(/^.*\//, '').replace(/-[\w-]{8}\.jpg$/, '')));
        const choices = () => page.locator('.choice').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
        const ofAll = '.levels [data-level="3"]';
        await page.goto('/resources/#rhythm/perception/characters');
        await expect(page.locator(ofAll)).toBeVisible();
        expect((await pictures(ofAll)).sort(), 'a level of all five').toEqual([...WITH].sort());
        expect((await pictures('.looks'))[0], 'the fruit characters, to choose').toBe('beet');
        await page.locator(ofAll).click();
        await expect(page.locator('.choice')).toHaveCount(5);
        expect((await pictures('.choices')).sort(), 'the cards to answer with').toEqual([...WITH].sort());
        const called = await choices();

        await page.getByRole('link', { name: 'Back' }).click();
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        const settings = page.getByRole('dialog', { name: 'Teaching settings' });
        const words = page.getByRole('checkbox', { name: /^Show the words on these cards/ }), these = settings.locator('label', { has: words }).locator('img');
        // The switch has a card of each kind it works on beside it, each as the switch has it.
        await expect(words, 'which they are, for a reader').toHaveAccessibleName('Show the words on these cards: the fruit characters, the hand signs and the stave notes');
        const shown = () => these.evaluateAll((all) => all.map((img) => [(img as HTMLImageElement).alt, new URL((img as HTMLImageElement).src).protocol === 'data:' ? 'drawn' : new URL((img as HTMLImageElement).src).pathname.replace(/^.*\//, '').replace(/-[\w-]{8}\.jpg$/, '')]));
        expect(await shown()).toEqual([['', 'cherry'], ['', 'hand-mi'], ['', 'drawn']]);
        const drawnWith = await these.nth(2).getAttribute('src');
        await words.uncheck();
        expect(await shown()).toEqual([['', 'cherry-bare'], ['', 'hand-mi-bare'], ['', 'drawn']]);
        expect(await these.nth(2).getAttribute('src'), 'the note on the stave, without its pitch').not.toBe(drawnWith);
        await words.check();
        expect(await shown()).toEqual([['', 'cherry'], ['', 'hand-mi'], ['', 'drawn']]);
        expect(await these.nth(2).getAttribute('src')).toBe(drawnWith);
        await words.uncheck();
        await settings.getByRole('button', { name: 'Done' }).click();
        await expect.poll(async () => (await pictures(ofAll)).sort(), 'the level, with the switch off').toEqual([...WITHOUT].sort());
        expect((await pictures('.looks'))[0]).toBe('beet-bare');
        await page.locator(ofAll).click();
        await expect(page.locator('.choice')).toHaveCount(5);
        expect((await pictures('.choices')).sort()).toEqual([...WITHOUT].sort());
        expect((await choices()).sort(), 'what a reader is told of each').toEqual([...called].sort());
        expect(called.every((name) => !!name)).toBe(true);
    });

    test('"ta di": the fruit cards with their syllables or without, beside the board and on it, in one step of Undo, and the next card; Undo and Redo take the box with them @smoke', async ({ page }) => {
        await startMaking(page);
        await expect(box(page)).toBeChecked();
        await expect(box(page), 'what it does, for a reader').toHaveAccessibleName('Show the syllables: ta di');
        await expect(label(page), 'and under the pointer').toHaveAttribute('title', 'Show the syllables');
        await expect(label(page), 'what is seen of it').toHaveText('ta di');
        expect(await inTray(page)).toEqual(WITH);
        await put(page, ['Beet', 'Cherry']);
        expect(await onBoard(page)).toEqual(['beet', 'cherry']);

        const depth = (await undoInfo(page)).depth;
        await label(page).click();
        await expect(box(page), 'pressed on its word').not.toBeChecked();
        await expect.poll(() => onBoard(page), 'the cards on the board').toEqual(['beet-bare', 'cherry-bare']);
        expect(await inTray(page), 'the cards beside it').toEqual(WITHOUT);
        await expect(said(page)).toHaveText('Showing the cards without their syllables.');
        expect((await undoInfo(page)).depth, 'one step of Undo').toBe(depth + 1);
        await put(page, ['Shh']);
        expect(await onBoard(page), 'the next card').toEqual(['beet-bare', 'cherry-bare', 'shh-bare']);

        await undo(page);
        await expect.poll(() => onBoard(page)).toEqual(['beet-bare', 'cherry-bare']);
        await expect(box(page), 'a card taken back changes nothing of the box').not.toBeChecked();
        await undo(page);
        await expect.poll(() => onBoard(page), 'the syllables are back').toEqual(['beet', 'cherry']);
        await expect(box(page), 'and the box says so').toBeChecked();
        await expect.poll(() => inTray(page)).toEqual(WITH);
        await redo(page);
        await expect(box(page)).not.toBeChecked();
        await undo(page);
        await expect(box(page)).toBeChecked();
        await put(page, ['Avocado']);
        expect(await onBoard(page), 'the next card is as the board is').toEqual(['beet', 'cherry', 'avocado']);

        await label(page).click();
        await label(page).click();
        await expect(said(page)).toHaveText('Showing the cards with their syllables.');
        expect(await onBoard(page), 'off and on again').toEqual(['beet', 'cherry', 'avocado']);
    });

    test('the box is kept on the device for each page of cards by itself, as it was last left or put back', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet']);
        await label(page).click();
        await expect.poll(() => onBoard(page)).toEqual(['beet-bare']);

        await startMaking(page);
        await expect(box(page), 'off when the page is opened again').not.toBeChecked();
        expect(await inTray(page)).toEqual(WITHOUT);
        await put(page, ['Cherry']);
        expect(await onBoard(page)).toEqual(['cherry-bare']);

        await startMaking(page, 'handsigns');
        await expect(box(page), 'the hands have a box of their own').toBeChecked();
        await expect(box(page)).toHaveAccessibleName('Show the word: do');
        await expect(label(page)).toHaveText('do');
        await label(page).click();
        await startMaking(page);
        await label(page).click();
        await expect(box(page)).toBeChecked();
        await startMaking(page, 'handsigns');
        await expect(box(page), 'and it is kept by itself').not.toBeChecked();

        // Undo of the press is a change of mind: the next time the page is opened, it is as it was put back.
        await startMaking(page);
        await expect(box(page)).toBeChecked();
        await put(page, ['Beet']);
        await label(page).click();
        await expect.poll(() => onBoard(page)).toEqual(['beet-bare']);
        await undo(page);
        await expect(box(page)).toBeChecked();
        await startMaking(page);
        await expect(box(page)).toBeChecked();
    });

    test('a board without its syllables makes the same music, and opened again it is carried on as it is, whatever the device keeps', async ({ page }) => {
        await startMaking(page);
        await label(page).click();
        await put(page, ['Beet', 'Cherry', 'Pineapple', 'Avocado', 'Shh']);
        expect(await video(page)).toEqual([1, 2, 3, 4, 0]);
        expect(await onBoard(page), 'the video\'s cards').toEqual(WITHOUT);
        const file = JSON.stringify(await saveAnyway(page));

        // On a device that shows the syllables.
        await page.evaluate(() => localStorage.clear());
        await startMaking(page);
        await expect(box(page)).toBeChecked();
        await loadAndWait(page, file, { name: 'board.json' });
        await backToBoard(page);
        await expect(box(page), 'the box is as the board is').not.toBeChecked();
        expect(await inTray(page)).toEqual(WITHOUT);
        await put(page, ['Cherry']);
        expect(await onBoard(page)).toEqual([...WITHOUT, 'cherry-bare']);
        expect(await video(page)).toEqual([1, 2, 3, 4, 0, 2]);

        // A board that was opened is not the teacher's own choice: the next one begins as the device has it.
        await startMaking(page);
        await expect(box(page)).toBeChecked();
    });

    /** The fruit cards as boards had them until 29 December 2026: the supplied card, with the fruit's word at its head. */
    const earlier = async (page: Page): Promise<Record<string, string>> => Object.fromEntries(await Promise.all(['beet', 'cherry', 'pineapple', 'avocado'].map(async (id) => (
        [jpeg(`src/teach/cards/${id}.jpg`), await writtenAgain(page, jpeg(`docs/brand/rhythm-cards/${id}.jpg`), 1024)]))));

    for (const made of [false, true]) {
        test(`a board saved with the fruit's words on its cards, ${made ? 'its video made' : 'before its video'}: it opens with the pictures it has, each known for its card, and the box changes them for the cards of now${made ? '' : ' @smoke'}`, async ({ page }) => {
            await startMaking(page);
            await put(page, ['Beet', 'Cherry', 'Shh', 'Avocado', 'Pineapple']);
            if (made) await video(page);
            const before = await earlier(page);
            const file = await repictured(await saveAnyway(page), async (src) => before[src] ?? src);

            await startMaking(page);
            await loadAndWait(page, file, { name: 'board.json' });
            if (made) await backToBoard(page);
            expect(await onBoard(page), 'its own pictures, but for Shh, which never had a word').toEqual(['?', '?', 'shh', '?', '?']);
            await put(page, ['Cherry']);
            expect(await video(page), 'every card counts, the one added too').toEqual([1, 2, 0, 4, 3, 2]);

            await backToBoard(page);
            await label(page).click();
            await expect.poll(() => onBoard(page)).toEqual(['beet-bare', 'cherry-bare', 'shh-bare', 'avocado-bare', 'pineapple-bare', 'cherry-bare']);
            await label(page).click();
            await expect.poll(() => onBoard(page)).toEqual(['beet', 'cherry', 'shh', 'avocado', 'pineapple', 'cherry']);
        });
    }

    for (const [kind, what, cards, music] of [
        ['pitch', 'bells', [['Do', 1], ['Sol', 2], ['High do', 3], ['Ti', 4]], ['1:1', '5:2', '1\':3', '7:4']],
        ['pitches', 'written note cards', [['C', 2], ['G', 1], ['High C', 4]], ['1:2', '5:1', '1\':4']],
    ] as const) {
        test(`a board of ${what} saved before its video, opened again: its video is made, each note the length it was given @smoke`, async ({ page }) => {
            await startMaking(page, kind);
            await put(page, cards);
            const saved = await saveAnyway(page);
            for (const [where, file] of [['here', JSON.stringify(saved)], ['and written again as another file', await repictured(saved, (src) => writtenAgain(page, src))]] as const) {
                await startMaking(page, kind);
                await loadAndWait(page, file, { name: 'board.json' });
                expect(await video(page), `saved ${where}`).toEqual(music);
            }
        });
    }

    test('where a browser draws a picture small by leaving most of it out, as Firefox does, a board saved before its video is known all the same: earlier fruit cards, and held bells', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Pineapple', 'Avocado']);
        const before = await earlier(page), fruit = await repictured(await saveAnyway(page), async (src) => before[src] ?? src);
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1], ['Sol', 2], ['High do', 3], ['Ti', 4]]);
        const bells = JSON.stringify(await saveAnyway(page));

        // Firefox has no imageSmoothingQuality, and reads four points of a picture for each it draws, however small it
        // draws it. Chromium does so too where no quality is asked for, but reads a JPEG small in the first place: so it
        // is given each picture on a canvas of its whole size.
        await page.addInitScript(() => {
            const proto = CanvasRenderingContext2D.prototype, draw = proto.drawImage as (this: CanvasRenderingContext2D, from: CanvasImageSource, ...at: number[]) => void;
            delete (proto as Partial<CanvasRenderingContext2D>).imageSmoothingQuality;
            (proto as any).drawImage = function (this: CanvasRenderingContext2D, from: CanvasImageSource, ...at: number[]) {
                if (!(from instanceof HTMLImageElement) || !from.naturalWidth) return draw.call(this, from, ...at);
                const whole = document.createElement('canvas');
                whole.width = from.naturalWidth; whole.height = from.naturalHeight;
                draw.call(whole.getContext('2d', { willReadFrequently: true })!, from, 0, 0);
                (window as any).drawnWhole = true;
                return draw.call(this, whole, ...at);
            };
        });
        for (const [kind, file, music] of [['rhythm', fruit, [1, 2, 3, 4]], ['pitch', bells, ['1:1', '5:2', '1\':3', '7:4']]] as const) {
            await startMaking(page, kind);
            await loadAndWait(page, file, { name: 'board.json' });
            expect(await video(page), kind).toEqual(music);
            expect(await page.evaluate(() => (window as any).drawnWhole), 'drawn so').toBe(true);
        }
    });

    test('a board of hand signs without their words saved in another browser before its video, opened again: the box is as the board is, pressed and pressed back it changes nothing, and its video is made', async ({ page }) => {
        await startMaking(page, 'handsigns');
        await label(page).click();
        await put(page, [['Do', 2], ['Mi', 1]]);
        const file = await repictured(await saveAnyway(page), (src) => writtenAgain(page, src));
        await page.evaluate(() => localStorage.clear());
        await startMaking(page, 'handsigns');
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(box(page)).not.toBeChecked();
        const came = await tiles(page), { depth } = await undoInfo(page);
        await box(page).evaluate((it: HTMLInputElement) => { it.click(); it.click(); });
        await expect(said(page)).toHaveText('Showing the hands without their words.');
        expect(await tiles(page), 'the pictures it came with').toEqual(came);
        expect((await undoInfo(page)).depth, 'nothing to undo').toBe(depth);
        expect(await video(page)).toEqual(['1:2', '3:1']);
    });

    /** The app's own bold letters, in which a card's length is written on it: some networks let no font through. */
    const LETTERS = /\/andika-latin-700-normal[^/]*\.woff2/;
    const [TWO, THREE, FOUR] = [['Do', 2], ['Do', 3], ['Mi', 4]] as const;
    /** A board of three held bells (or hand signs), saved before its video, and its pictures in the order they were placed. */
    async function threeHeld(page: Page, kind: 'pitch' | 'handsigns' = 'pitch'): Promise<{ saved: any; pictures: string[] }> {
        await startMaking(page, kind);
        await put(page, [TWO, THREE, FOUR]);
        return { saved: await saveAnyway(page), pictures: await tiles(page) };
    }
    /** The same board from where those letters do not come: each length is in the browser's own. */
    async function threeHeldElsewhere(page: Page, kind: 'pitch' | 'handsigns' = 'pitch'): Promise<string[]> {
        await page.route(LETTERS, (route) => route.abort());
        const { saved, pictures } = await threeHeld(page, kind);
        // Where it was made it is read as well as any: the lengths it is put beside are in the same letters.
        await startMaking(page, kind);
        await loadAndWait(page, await repictured(saved, (src) => writtenAgain(page, src)), { name: 'board.json' });
        expect(await video(page), 'opened where it was made').toEqual(['1:2', '1:3', '3:4']);
        await page.unroute(LETTERS);
        return pictures;
    }

    test('a length that cannot be read is said and not guessed: a card with its length in letters that are not the app\'s, on a board saved before its video', async ({ page }) => {
        const theirs = await threeHeldElsewhere(page), { saved, pictures: ours } = await threeHeld(page), notice = page.locator('#make-notice');
        expect(new Set([...ours, ...theirs]).size, 'six different pictures').toBe(6);
        const opened = async (strange: readonly number[]) => {
            await startMaking(page, 'pitch');
            await loadAndWait(page, await repictured(saved, async (src) => (strange.includes(ours.indexOf(src)) ? theirs[ours.indexOf(src)] : src)), { name: 'board.json' });
        };

        await opened([1]);
        const ONE = 'How long one of the cards is held could not be read, so it will not sound. Take it off and place it again.';
        await expect(notice, 'in sight once the report is shut').toHaveText(ONE);
        await expect(notice).toBeInViewport();
        await expect(said(page)).toHaveText(ONE);
        expect(await video(page), 'the others, as they are').toEqual(['1:2', '3:4']);

        await opened([0, 1, 2]);
        await expect(notice).toHaveText('How long 3 of the cards are held could not be read, so they will not sound. Take them off and place them again.');
        await put(page, [['Sol', 1]]);
        await expect(notice, 'the next press takes it away').toBeHidden();
        expect(await video(page), 'a card placed on it sounds').toEqual(['5:1']);

        await opened([]);
        expect(await video(page), 'with nothing strange on it').toEqual(['1:2', '1:3', '3:4']);
        await expect(notice).toBeHidden();
    });

    test('what is told while the report of the opening is still over the page is read out again once that is shut, when a reader is back on the page', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1]]);
        const bells = JSON.stringify(await saveAnyway(page));
        await startMaking(page);
        await page.evaluate(() => {
            const told: string[] = (window as any).told = [], line = document.getElementById('resource-live')!;
            new MutationObserver(() => {
                if (line.textContent) told.push(`${document.documentElement.classList.contains('overlay-open') ? 'under it' : 'on the page'}: ${line.textContent}`);
            }).observe(line, { childList: true, characterData: true, subtree: true });
        });
        await loadProject(page, bells, 'bells.json');
        await expect(notice(page)).toHaveText(NO_CARD);
        await page.locator('#load-report').getByRole('button', { name: 'OK' }).click();
        await expect.poll(async () => (await told(page)).filter((words) => words.endsWith(NO_CARD))).toEqual([`under it: ${NO_CARD}`, `on the page: ${NO_CARD}`]);
        await expect(notice(page)).toBeInViewport();
    });

    test('that is said as soon as every card is known, with nothing waited for: a hand sign, before the pictures without their words have come', async ({ page }) => {
        const theirs = await threeHeldElsewhere(page, 'handsigns'), { saved, pictures: ours } = await threeHeld(page, 'handsigns');
        const file = await repictured(saved, async (src) => (src === ours[1] ? theirs[1] : src));
        await neverLetGo(page, BARE);
        await startMaking(page, 'handsigns');
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page)).toHaveText('How long one of the cards is held could not be read, so it will not sound. Take it off and place it again.');
        expect(await video(page)).toEqual(['1:2', '3:4']);
    });

    test('a length that no card here has is not taken for one near it: that it could not be read is said, and the others sound', async ({ page, context }) => {
        // As a later SeeSong might save it: the same letters, and five beats to nine.
        const later = await context.newPage();
        await later.addInitScript(() => {
            const proto = CanvasRenderingContext2D.prototype, write = proto.fillText, measure = proto.measureText;
            const said = (words: string) => words.replace(/^3 beats$/, `${(window as any).beats ?? 3} beats`);
            proto.fillText = function (this: CanvasRenderingContext2D, words: string, ...at: [number, number]) { write.call(this, said(words), ...at); };
            proto.measureText = function (this: CanvasRenderingContext2D, words: string) { return measure.call(this, said(words)); };
        });
        await startMaking(later, 'pitch');
        await put(later, [['Do', 2]]);
        for (const [i, name] of ['Do', 'Re', 'Mi', 'Fa', 'Sol'].entries()) {
            await later.evaluate((beats) => { (window as any).beats = beats; }, i + 5);
            await put(later, [[name, 3]]);
        }
        const file = JSON.stringify(await saveAnyway(later));
        await later.close();
        await startMaking(page, 'pitch');
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page)).toHaveText('How long 5 of the cards are held could not be read, so they will not sound. Take them off and place them again.');
        expect(await video(page)).toEqual(['1:2']);
    });

    test('where the board\'s music says how long a card is held, that is how long, however it is written on it', async ({ page }) => {
        const theirs = await threeHeldElsewhere(page);
        await threeHeld(page);
        expect(await video(page)).toEqual(['1:2', '1:3', '3:4']);
        const ours = await tiles(page), file = await repictured(await saveAnyway(page), async (src) => theirs[ours.indexOf(src)] ?? src);
        await startMaking(page, 'pitch');
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(page.locator('#make-notice')).toBeHidden();
        await backToBoard(page);
        expect(await tiles(page), 'the board has them').toEqual(theirs);
        await put(page, [['Sol', 1]]);
        expect(await video(page)).toEqual(['1:2', '1:3', '3:4', '5:1']);
    });

    test('a card added to a board of bells opened with its tracks: the video has the board\'s cards and the one added', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1], ['Mi', 2]]);
        expect(await video(page)).toEqual(['1:1', '3:2']);
        const all = await saveAll(page);
        await startMaking(page, 'pitch');
        await openFile(page, { name: all.name, mimeType: 'application/zip', buffer: all.buffer });
        await backToBoard(page);
        await put(page, [['Sol', 3]]);
        expect(await video(page)).toEqual(['1:1', '3:2', '5:3']);
    });

    test('a video of bells saved in another browser and carried on: its cards keep the pictures they came with, and the one added has its note', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1], ['Mi', 2]]);
        await video(page);
        const file = await repictured(await saveAnyway(page), (src) => writtenAgain(page, src));
        const inIt = (project: any): string[] => project.pages[0].symbols.map((s: { customImageBase64: string }) => s.customImageBase64);
        await startMaking(page, 'pitch');
        await loadAndWait(page, file, { name: 'board.json' });
        await backToBoard(page);
        await put(page, [['Sol', 3]]);
        const [, , inWords] = await tiles(page);
        expect(await video(page)).toEqual(['1:1', '3:2', '5:3']);
        const [first, second, added] = inIt(await saveAnyway(page));
        expect([first, second]).toEqual(inIt(JSON.parse(file)));
        expect(added, 'on the board its length is in words').not.toBe(inWords);
    });

    test('a picture of the teacher\'s own is taken for no card, on a board opened again too: it stays as it is, and makes no sound', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet']);
        // One of plain colour, and one laid out as a card is: lilac, with a white middle.
        const own = [makePng(200, 200, () => [230, 90, 40]), makePng(200, 200, (x, y) => (x > 20 && x < 180 && y > 20 && y < 180 ? [255, 255, 255] : [207, 196, 255]))];
        await page.locator('#make-own-picture-files').setInputFiles(own.map((buffer, i) => ({ name: `own-${i + 1}.png`, mimeType: 'image/png', buffer })));
        await expect.poll(async () => (await tiles(page)).length).toBe(3);
        await put(page, ['Cherry']);
        const pictures = await drawn(page, await tiles(page)), file = JSON.stringify(await saveAnyway(page));
        expect(new Set(pictures).size, 'four different pictures').toBe(4);

        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        expect(await drawn(page, await tiles(page)), 'the board as it was saved').toEqual(pictures);
        await label(page).click();
        await expect.poll(() => onBoard(page), 'the box is for the cards alone').toEqual(['beet-bare', '?', '?', 'cherry-bare']);
        expect((await drawn(page, await tiles(page))).slice(1, 3), 'the teacher\'s own are as they were').toEqual(pictures.slice(1, 3));
        expect(await video(page), 'only the cards sound').toEqual([1, 2]);
    });

    test('nor is a card\'s picture at another size than every card is written at: on a board opened from a file it makes no sound, and the box leaves it', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Pineapple']);
        const half = await writtenAgain(page, cardFile('cherry'), 512);
        const file = await repictured(await saveAnyway(page), async (src) => (src === cardFile('cherry') ? half : src));
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await label(page).click();
        await expect.poll(() => onBoard(page)).toEqual(['beet-bare', '?', 'pineapple-bare']);
        expect((await tiles(page))[1], 'as it came').toBe(half);
        expect(await video(page)).toEqual([1, 3]);
    });

    /** A picture a teacher could make from a card's: the picture, with something written on it at a place (0 to 1 across and down) in letters of a size; or, with nothing written, the very picture. */
    const madeFrom = async (page: Page, from: string, words = '', across = 0, down = 0, size = 0, colour = 'black'): Promise<Buffer> => {
        const src = await page.evaluate(async ([from, words, across, down, size, colour]) => {
            const picture = new Image(), side = 1024, canvas = document.createElement('canvas');   // a card's own size
            picture.src = from as string;
            await picture.decode();
            canvas.width = canvas.height = side;
            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(picture, 0, 0, side, side);
            ctx.font = `700 ${(size as number) * side}px sans-serif`;
            ctx.fillStyle = colour as string;
            ctx.textAlign = 'center';
            ctx.fillText(words as string, (across as number) * side, (down as number) * side);
            return canvas.toDataURL('image/png');
        }, [from, words, across, down, size, colour] as const);
        return Buffer.from(src.slice(src.indexOf(',') + 1), 'base64');
    };
    const cardFile = (id: string) => jpeg(`src/teach/cards/${id}.jpg`);
    /** A saved project with a card of another page's, the syllable card Ta, in place of its avocado. */
    const withAnothers = (project: any): Promise<string> => repictured(project, async (src) => (src === cardFile('avocado') ? cardFile('ta') : src));

    for (const [what, kind, cards, own, music] of [
        ['a fruit card with a child\'s name on it, small and in pencil', 'rhythm', ['Beet', 'Cherry'], ['beet', 'Amelia', 0.3, 0.2, 0.025, '#888'], [1, 2]],
        ['a syllable card with more written beside its word', 'syllables', ['Ta', 'Ta di'], ['ta', 'a a', 0.74, 0.8, 0.12, 'black'], [1, 2]],
        ['a note card with a small sharp put in', 'pitches', [['F', 1], ['G', 2]], ['pitch-f4', '#', 0.2, 0.45, 0.05, 'black'], ['4:1', '5:2']],
    ] as const) {
        test(`a picture of the teacher's own made from a card is still their own, ${what}: it makes no sound and is not changed, in the video, at another tempo, with the box, and saved and opened again${kind === 'rhythm' ? ' @smoke' : ''}`, async ({ page }) => {
            await startMaking(page, kind);
            const [first, second] = cards, [id, words, across, down, size, colour] = own;
            await put(page, [first]);
            await addOwn(page, await madeFrom(page, cardFile(id), words, across, down, size, colour));
            await put(page, [second]);
            const theirs = async () => (await drawn(page, [(await tiles(page))[1]]))[0], as = await theirs();
            expect(await video(page), 'its video').toEqual(music);
            expect(await atTempo(page, 100), 'made again at another tempo').toEqual(music);
            const after = JSON.stringify(await saveAnyway(page));
            await backToBoard(page);
            if (kind === 'rhythm') {
                await label(page).click();
                await expect.poll(() => onBoard(page)).toEqual(['beet-bare', '?', 'cherry-bare']);
                expect(await theirs(), 'the box is for the cards').toBe(as);
                await label(page).click();
                await expect.poll(() => onBoard(page)).toEqual(['beet', '?', 'cherry']);
            }
            const before = JSON.stringify(await saveAnyway(page));
            await startMaking(page, kind);
            await loadAndWait(page, before, { name: 'board.json' });
            await expect(notice(page), 'nothing is said of it').toBeHidden();
            expect(await theirs()).toBe(as);
            expect(await video(page), 'saved from the board, and opened again').toEqual(music);
            await startMaking(page, kind);
            await loadAndWait(page, after, { name: 'board.json' });
            await expect(audioStatus(page)).toHaveText('The audio is ready.');
            expect(await atTempo(page, 120), 'saved with its video, opened again, and at another tempo').toEqual(music);
        });
    }

    for (const [how, file] of [['drawn out', (page: Page, id: string) => madeFrom(page, cardFile(id))], ['the app\'s own file', async (_: Page, id: string) => fs.readFileSync(`src/teach/cards/${id}.jpg`)]] as const) {
        test(`a card's very picture (${how}), brought in as one of the teacher's own, makes no sound in the video, nor in one made from it again: at another tempo, opened from its file, or from the board saved before it; and the box leaves it as it is`, async ({ page }) => {
            await startMaking(page);
            await addOwn(page, await file(page, 'beet'));
            await put(page, ['Beet']);
            const board = JSON.stringify(await saveAnyway(page));
            expect(await video(page)).toEqual([1]);
            expect(await cues(page), 'the card\'s').toEqual(['0/1']);
            expect(await atTempo(page, 100)).toEqual([1]);
            const made = JSON.stringify(await saveAnyway(page));

            await startMaking(page);
            await loadAndWait(page, made, { name: 'board.json' });
            await expect(audioStatus(page)).toHaveText('The audio is ready.');
            expect(await atTempo(page, 120)).toEqual([1]);
            await startMaking(page);
            await loadAndWait(page, board, { name: 'board.json' });
            const theirs = async () => (await tiles(page))[0], as = await theirs();
            await label(page).click();
            await expect.poll(async () => (await onBoard(page))[1]).toBe('beet-bare');
            expect(await theirs()).toBe(as);
            await expect(notice(page), 'nothing is said of it').toBeHidden();
            expect(await video(page)).toEqual([1]);
            expect(await cues(page)).toEqual(['0/1']);
        });
    }

    test('something written on a held card, beside its length too, or on a fruit card as it was before, is seen as well: the picture is the teacher\'s own', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 2]]);
        const [held] = await tiles(page), before = await earlier(page);
        for (const [what, kind, card, music, from, words, across, down, size, colour] of [
            ['a sharp beside the length', 'pitch', ['Re', 1], ['2:1'], held, '#', 0.58, 0.22, 0.06, 'black'],
            ['a red sharp on the end of its label', 'pitch', ['Re', 1], ['2:1'], held, '#', 0.47, 0.22, 0.06, '#d11'],
            ['a large black sharp over its label', 'pitch', ['Re', 1], ['2:1'], held, '#', 0.5, 0.27, 0.2, 'black'],
            ['a name in blue under it', 'pitch', ['Re', 1], ['2:1'], held, 'Amelia', 0.3, 0.33, 0.025, '#2a4bd0'],
            ['a gold star on a card as it was', 'rhythm', 'Cherry', [2], before[cardFile('beet')], '★', 0.8, 0.22, 0.05, '#ffc800'],
        ] as const) {
            await startMaking(page, kind);
            await addOwn(page, await madeFrom(page, from, words, across, down, size, colour));
            await put(page, [card]);
            const file = JSON.stringify(await saveAnyway(page));
            await startMaking(page, kind);
            await loadAndWait(page, file, { name: 'board.json' });
            await expect(notice(page), `${what}: nothing is said of it`).toBeHidden();
            expect(await video(page), what).toEqual(music);
        }
    });

    test('where a picture of the teacher\'s own that is like a card, or is the card\'s very picture, stands before the card, an opened video still says which of the two sounds: its audio is made again, each sound on the tile it was on', async ({ page }) => {
        for (const [what, own] of [
            ['the very picture', () => madeFrom(page, cardFile('beet'))],
            ['one with a name on it', () => madeFrom(page, cardFile('beet'), 'Amelia', 0.3, 0.2, 0.06, '#2a4bd0')],
            ['a photo', async () => makePng(300, 200, (x, y) => [x % 256, y, 128])],
        ] as const) {
            await startMaking(page);
            await addOwn(page, await own());
            await put(page, ['Beet', 'Cherry']);
            expect(await video(page), what).toEqual([1, 2]);
            expect(await cues(page), what).toEqual(['0/1', '0/2']);
            const file = JSON.stringify(await saveAnyway(page));
            await startMaking(page);
            await loadAndWait(page, file, { name: 'board.json' });
            await expect(audioStatus(page), what).toHaveText('The audio is ready.');
            expect(await cues(page), `${what}, opened again`).toEqual(['0/1', '0/2']);
            expect(await atTempo(page, 100), `${what}, at another tempo`).toEqual([1, 2]);
            expect(await cues(page), `${what}, at another tempo`).toEqual(['0/1', '0/2']);
        }
    });

    test('a card whose length could not be read, silent in the video, is silent in it opened again: its sound is not given to it, nor taken from the card that has it', async ({ page }) => {
        const theirs = await threeHeldElsewhere(page);
        await startMaking(page, 'pitch');
        await put(page, [['Do', 3], ['Do', 2]]);
        const [three] = await tiles(page), file = await repictured(await saveAnyway(page), async (src) => (src === three ? theirs[1] : src));
        await startMaking(page, 'pitch');
        await loadAndWait(page, file, { name: 'board.json' });
        expect(await video(page)).toEqual(['1:2']);
        expect(await cues(page)).toEqual(['0/1']);
        const made = JSON.stringify(await saveAnyway(page));
        await startMaking(page, 'pitch');
        await loadAndWait(page, made, { name: 'board.json' });
        await expect(audioStatus(page)).toHaveText('The audio is ready.');
        expect(await atTempo(page, 100)).toEqual(['1:2']);
        expect(await cues(page)).toEqual(['0/1']);
    });

    test('a bell\'s very picture among the teacher\'s own has no length on it: nothing is said of it as the board is opened again, and it makes no sound', async ({ page }) => {
        await startMaking(page, 'pitch');
        await addOwn(page, await madeFrom(page, cardFile('do')));
        await put(page, [['Mi', 2]]);
        const file = JSON.stringify(await saveAnyway(page));
        await startMaking(page, 'pitch');
        await keepTold(page);
        await loadAndWait(page, file, { name: 'board.json' });
        expect(await video(page), 'made once the board is read').toEqual(['3:2']);
        expect(await told(page)).toEqual([]);
    });

    test('a board with a picture of the teacher\'s own among its cards, saved with its video and opened again: its audio is made again with every card in it and the picture silent, and nothing waits for a card\'s picture that is not needed', async ({ page }) => {
        // As large as a card is, so that only its look tells it from one.
        const own = photo();
        for (const [kind, cards, music] of [['rhythm', ['Beet', 'Cherry'], [1, 2]], ['pitch', [['Do', 2], ['Mi', 3]], ['1:2', '3:3']]] as const) {
            await startMaking(page, kind);
            const [first, second] = cards;
            await put(page, [first]);
            await addOwn(page, own);
            await put(page, [second]);
            expect(await video(page)).toEqual(music);
            const file = JSON.stringify(await saveAnyway(page));
            if (kind === 'rhythm') await neverLetGo(page, BARE);
            await startMaking(page, kind);
            await loadAndWait(page, file, { name: 'board.json' });
            expect(await heard(page), 'saved at once').toEqual(music);
            await expect(audioStatus(page)).toHaveText('The audio is ready.');
            expect(await atTempo(page, 100), 'at another tempo').toEqual(music);
            await backToBoard(page);
            expect((await saveAnyway(page)).pages[0].symbols, 'and saved from the board').toHaveLength(3);
            await page.unroute(BARE);
        }
    });

    test('such a board opened, and opened while the audio of the one before is still being made again: that ends, and saving waits until the new board has its own', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        await addOwn(page, makePng(300, 200, (x, y) => [x % 256, y, 128]));
        await video(page);
        const file = JSON.stringify(await saveAnyway(page));
        await page.addInitScript(() => {
            // While `held` is set, no sound is made out: a video being made again waits for its own.
            const decode = BaseAudioContext.prototype.decodeAudioData;
            BaseAudioContext.prototype.decodeAudioData = async function (this: BaseAudioContext, ...from: Parameters<typeof decode>) {
                (window as any).asked = true;
                await (window as any).held;
                return decode.apply(this, from);
            };
        });
        for (const stillMaking of [false, true]) {
            await startMaking(page);
            await put(page, ['Avocado']);
            await video(page);
            await page.evaluate(() => { (window as any).held = new Promise<void>((resolve) => { (window as any).letGo = resolve; }); (window as any).asked = false; });
            if (stillMaking) {
                await page.locator('#btn-toggle-audio').click();
                await page.locator('#audio-tempo').fill('100');
                await expect.poll(() => page.evaluate(() => (window as any).asked), 'the first is being made again').toBe(true);
            }
            await loadAndWait(page, file, { name: 'board.json' });
            let saved = false;
            const saving = captureDownload(page, () => page.locator('#btn-global-save').click()).then((download) => { saved = true; return download; });
            await page.waitForTimeout(600);
            expect(saved, 'the new board has no audio yet').toBe(false);
            await page.evaluate(() => (window as any).letGo());
            const { resources, audio } = JSON.parse((await saving).buffer.toString('utf8'));
            expect(eventsOf(resources[0].definition.events)).toEqual([1, 2]);
            expect(resources[0].definition.tempo, 'at its own tempo').toBe(80);
            expect(audio.full, 'with its audio').toBeTruthy();
            await expect(audioStatus(page)).toHaveText('The audio is ready.');
        }
    });

    for (const [kind, what, cards, music] of [
        ['handsigns', 'hand signs, with their words and without,', [['Do', 2], ['Mi', 1], ['High do', 4]], ['1:2', '3:1', '1\':4']],
        ['pitches', 'written note cards', [['C', 3], ['G', 1], ['High C', 2]], ['1:3', '5:1', '1\':2']],
    ] as const) {
        test(`a video of ${what} whose music cannot be used is opened: its audio is made again from the cards in it, each its length`, async ({ page }) => {
            for (const bare of kind === 'handsigns' ? [false, true] : [false]) {
                await startMaking(page, kind);
                if (bare) await label(page).click();
                await put(page, cards);
                await video(page);
                const saved = await saveAnyway(page);
                delete saved.resources[0].sound;
                await startMaking(page, kind);
                await loadAndWait(page, JSON.stringify(saved), { name: 'board.json' });
                const at = `${bare ? 'without' : 'with'} their words`;
                expect((await saveAnyway(page)).resources ?? [], `${at}: its music was left out`).toEqual([]);
                await page.locator('#btn-toggle-audio').click();
                await page.locator('#audio-tempo').fill('100');
                await expect(audioStatus(page), at).toHaveText('The audio is ready.');
                expect(await heard(page), at).toEqual(music);
            }
        });
    }

    test('an opened video is played as its music says, whatever has become of it in See Song, and nothing waits for a card\'s picture; its board is what is on it: a card is the card it looks like, and another picture the card the video played there', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado']);
        await video(page);
        const made = await saveAnyway(page), other = `data:image/png;base64,${makePng(90, 90, () => [20, 160, 60]).toString('base64')}`;
        const changed = (change: (project: any) => void) => { const project = structuredClone(made); change(project); return JSON.stringify(project); };
        const swapped = (list: any[], a: number, b: number) => { [list[a], list[b]] = [list[b], list[a]]; };
        await neverLetGo(page, BARE);
        for (const [what, file, on, starts, board] of [
            ['a card has another picture', await repictured(made, async (src) => (src === cardFile('cherry') ? other : src)), ['0/0', '0/1', '0/2'], [2.4, 3, 3.6], [1, 2, 4]],
            ['a card is gone', changed(({ pages, globalSequence, timings }) => { pages[0].symbols.pop(); globalSequence.pop(); timings.pop(); }), ['0/0', '0/1'], [2.4, 3], [1, 2]],
            ['its order is another', changed(({ globalSequence, timings }) => { swapped(globalSequence, 0, 1); swapped(timings, 0, 1); }), ['0/1', '0/0', '0/2'], [3, 2.4, 3.6], [1, 2, 4]],
            // See Song has every step tapped again by hand where a tile has been moved.
            ['two cards have changed places, and it is timed by hand', changed(({ pages: [{ symbols }], timings }) => {
                [symbols[0].x, symbols[2].x] = [symbols[2].x, symbols[0].x];
                [[3.17, 4.04], [4.04, 4.9], [4.9, 5.7]].forEach(([st, et], i) => Object.assign(timings[i], { st, et }));
            }), ['0/0', '0/1', '0/2'], [2.536, 3.232, 3.92], [4, 2, 1]],
        ] as const) {
            await startMaking(page);
            await loadAndWait(page, file, { name: 'board.json' });
            expect(await heard(page), `${what}: saved at once`).toEqual([1, 2, 4]);
            await expect(audioStatus(page), what).toHaveText('The audio is ready.');
            // At another tempo: the same music, each cue where its beat is now.
            await setAudio(page, { tempo: 100 });
            expect(await heard(page), `${what}, at another tempo`).toEqual([1, 2, 4]);
            expect(await cues(page), what).toEqual(on);
            const times = (await hook(page, 'getTimings')).map(({ start }: { start: number }) => start);
            expect(times.map((t: number) => Math.round(t * 1000) / 1000), `${what}, its cues`).toEqual(starts);
            await backToBoard(page);
            expect(await video(page), `${what}: the next video of its board`).toEqual(board);
        }
    });

    test('a video that was timed to another recording in See Song keeps its cues and the music it has, and why is in sight as it opens, in the Audio panel; it is saved at once, and its board makes a video of its own', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        await video(page);
        const project = await saveAnyway(page), WHY = 'This video was timed to another recording, "assembly.mp3", so its audio was not made again.';
        project.sourceFiles.audioVocalName = 'assembly.mp3';
        [[1.2, 2.9], [2.9, 4.4]].forEach(([st, et], i) => Object.assign(project.timings[i], { st, et }));
        const kept = async () => { const now = await saveAnyway(page); return { timings: now.timings, music: now.resources }; }, as = { timings: project.timings, music: project.resources };
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(project), { name: 'board.json' });
        await expect(audioStatus(page)).toHaveText(WHY);
        await expect(audioStatus(page)).toBeInViewport();
        await expect(page.locator('#btn-toggle-audio')).toHaveAttribute('aria-expanded', 'true');
        expect(await kept()).toEqual(as);
        await keepTold(page, 'audio-status');
        await page.locator('#audio-tempo').fill('100');
        await expect.poll(() => told(page), 'a tempo chosen changes nothing of it').toEqual(['Making the audio again...', WHY]);
        expect(await kept()).toEqual(as);
        await loadAndWait(page, JSON.stringify(project), { name: 'board.json' });
        await expect(audioStatus(page), 'opened with the panel open already').toHaveText(WHY);
        await expect(audioStatus(page)).toBeInViewport();
        const before = (await told(page)).length;
        await page.locator('#audio-tempo').fill('100');
        await expect.poll(async () => (await told(page)).length).toBe(before + 2);
        await backToBoard(page);
        expect(await video(page)).toEqual([1, 2]);
        expect((await saveAnyway(page)).resources[0].definition.tempo, 'at the tempo chosen').toBe(100);
    });

    test('a picture of the teacher\'s own put in a card\'s place in See Song, the same on two of them as for a guessing game, sounds as each card did, and the box leaves it as it is; on the next file opened it is their silent picture', async ({ page }) => {
        const own = photo(), mark = `data:image/png;base64,${own.toString('base64')}`;
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado']);
        await video(page);
        const game = await repictured(await saveAnyway(page), async (src) => ([cardFile('beet'), cardFile('avocado')].includes(src) ? mark : src));
        const next = JSON.stringify({ ...JSON.parse(game), currentView: 'define-symbols-view', resources: undefined, globalSequence: [], timings: [] });

        await startMaking(page);
        await loadAndWait(page, game, { name: 'game.json' });
        await expect(audioStatus(page)).toHaveText('The audio is ready.');
        expect(await atTempo(page, 100)).toEqual([1, 2, 4]);
        await backToBoard(page);
        await label(page).click();
        await expect.poll(async () => (await onBoard(page))[1]).toBe('cherry-bare');
        expect([(await tiles(page))[0], (await tiles(page))[2]], 'theirs, as they were').toEqual([mark, mark]);
        expect(await video(page)).toEqual([1, 2, 4]);

        await loadAndWait(page, next, { name: 'next.json' });
        expect((await tiles(page))[0], 'the same picture').toBe(mark);
        expect(await video(page), 'nothing says that it is a card').toEqual([2]);
    });

    test('such a picture is the card whose note its first step has: it is not one that comes by there again, nor one that is not timed, though the first note starts with the video', async ({ page }) => {
        const mark = `data:image/png;base64,${photo().toString('base64')}`;
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado', 'Pineapple']);
        await video(page);
        await setAudio(page, { tempo: 60, countIn: 0 });
        const project = JSON.parse(await repictured(await saveAnyway(page), async () => mark)), [beet, , avocado, pineapple] = project.globalSequence;
        expect(project.timings.map((t: { st: number }) => t.st), 'a note a second, from the start').toEqual([0, 1, 2, 3]);
        // The third step goes by the first tile again, the fourth is late by a third of a second, and the third tile has a step with no time.
        project.globalSequence = [...project.globalSequence.slice(0, 2), { ...beet, id: avocado.id }, pineapple, { ...avocado, id: 'late-1' }];
        project.timings[3].st = 3.3;
        project.timings.push({ id: 'late-1', st: 0, et: 0, dir: '' });
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(project), { name: 'game.json' });
        await backToBoard(page);
        expect(await video(page)).toEqual([1, 2, 3]);
    });

    test('it is that card still where the cues have been moved in See Song: one nudged, or each tapped again by hand; and where two have changed places, the card whose note is heard on it now', async ({ page }) => {
        const mark = `data:image/png;base64,${photo().toString('base64')}`;
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado', 'Pineapple']);
        await video(page);
        const file = await repictured(await saveAnyway(page), async (src) => ([cardFile('cherry'), cardFile('avocado')].includes(src) ? mark : src));
        for (const [how, move, plays] of [
            ['one nudged', ([beet, cherry]: any[]) => { beet.et += 0.04; cherry.st += 0.04; }, [1, 2, 4, 3]],
            ['each tapped by hand', (all: any[]) => all.forEach((cue, i) => Object.assign(cue, { st: 2.9 + 0.81 * i, et: 2.9 + 0.81 * (i + 1) })), [1, 2, 4, 3]],
            ['two changed round', ([, cherry, avocado]: any[]) => { [cherry.st, cherry.et, avocado.st, avocado.et] = [avocado.st, avocado.et, cherry.st, cherry.et]; }, [1, 4, 2, 3]],
        ] as const) {
            const project = JSON.parse(file);
            move(project.timings);
            await startMaking(page);
            await loadAndWait(page, JSON.stringify(project), { name: 'game.json' });
            await expect(audioStatus(page), how).toHaveText('The audio is ready.');
            await backToBoard(page);
            expect(await video(page), how).toEqual(plays);
        }
    });

    test('where nothing says which card it was, a cue being gone as well, that is said on the board before its next video is made', async ({ page }) => {
        const mark = `data:image/png;base64,${photo().toString('base64')}`;
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado', 'Pineapple']);
        await video(page);
        const made = await saveAnyway(page);
        for (const [theirs, says, left] of [
            [['cherry'], 'Which card one of the pictures stands for could not be told, so it will not sound.', [1, 4, 3]],
            [['cherry', 'avocado'], 'Which cards 2 of the pictures stand for could not be told, so they will not sound.', [1, 3]],
        ] as const) {
            const project = JSON.parse(await repictured(made, async (src) => (theirs.some((id) => cardFile(id) === src) ? mark : src)));
            project.globalSequence.pop();
            project.timings.pop();
            project.timings.forEach((cue: any, i: number) => Object.assign(cue, { st: 2.9 + 0.81 * i, et: 2.9 + 0.81 * (i + 1) }));
            await startMaking(page);
            await loadAndWait(page, JSON.stringify(project), { name: 'game.json' });
            await expect(audioStatus(page), 'the video itself is whole').toHaveText('The audio is ready.');
            await backToBoard(page);
            await page.locator('#btn-make-video').click();
            await expect(notice(page)).toHaveText(says);
            await expect(notice(page)).toBeInViewport();
            expect(await video(page), 'and the next press makes it').toEqual(left);
        }
    });

    for (const [kind, what, cards, music] of [
        ['rhythm', 'fruit', ['Beet', 'Cherry', 'Avocado'], [1, 2, 4]],
        ['pitch', 'bells', [['Do', 1], ['Mi', 2]], ['1:1', '3:2']],
    ] as const) {
        test(`a song of the teacher's own that a board of ${what} was given in See Song stays the video's: a tempo chosen under Audio changes neither it nor the cues timed to it, and why is said; the board makes a video of its own`, async ({ page }) => {
            // The board is saved before its video. In See Song it has their song, and its cards are timed to it by hand.
            await startMaking(page, kind);
            await put(page, cards);
            const project = await saveAnyway(page);
            project.globalSequence = project.pages[0].symbols.map((_: unknown, sym: number) => ({ id: `o${sym + 1}`, page: 0, sym }));
            project.timings = project.globalSequence.map(({ id }: { id: string }, i: number) => ({ id, st: 1.2 + 0.9 * i, et: 2.1 + 0.9 * i, dir: '' }));
            project.currentView = 'result-view';
            await openApp(page);
            await chooseFiles(page, [fixtureFile('audio/song8-full-44k.wav')]);
            await loadAndWait(page, JSON.stringify(project), { name: 'class.json' });
            const { buffer } = await saveAll(page);

            await startMaking(page, kind);
            await openFile(page, { name: 'class.seesong', mimeType: 'application/octet-stream', buffer });
            const its = async () => {
                const { timings, audio, sourceFiles, resources = [] } = await saveAnyway(page);
                return { timings, audio, sourceFiles, resources, plays: await page.locator('#sync-audio-player').getAttribute('src') };
            };
            const before = await its();
            expect([before.sourceFiles.audioVocalName, before.plays !== null, before.timings]).toEqual(['song8-full-44k.wav', true, project.timings]);
            await openAudio(page);
            await page.locator('#audio-tempo').fill('100');
            await expect(audioStatus(page)).toHaveText('This video has its own song, "song8-full-44k.wav", so its audio was not changed.');
            await expect(audioStatus(page)).toBeInViewport();
            expect(await its()).toEqual(before);
            await backToBoard(page);
            expect(await video(page)).toEqual(music);
            expect((await saveAnyway(page)).resources[0].definition.tempo, 'at the tempo chosen').toBe(100);
        });
    }

    test('a video saved with another song\'s name, its cues still on the board\'s beat, has the board\'s own sounds as it opens; that it had another is said, in sight, and said once', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        await video(page);
        const project = await saveAnyway(page);
        project.sourceFiles.audioVocalName = 'assembly.mp3';
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(project), { name: 'board.json' });
        await expect(audioStatus(page)).toHaveText('The audio is ready. This video was saved with another song, "assembly.mp3". These are the board\'s own sounds.');
        await expect(audioStatus(page)).toBeInViewport();
        await expect(page.locator('#btn-toggle-audio')).toHaveAttribute('aria-expanded', 'true');
        await setAudio(page, { tempo: 100 });
        expect(await heard(page)).toEqual([1, 2]);
    });

    test('a video saved in See Song while its order or its cues were on show has its audio made again as it opens; one in which nothing is timed yet, which is the teacher\'s to time, has none made', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        await video(page);
        const made = await saveAnyway(page), untimed = made.timings.map((cue: any) => ({ ...cue, st: 0, et: 0 }));
        for (const currentView of ['order-view', 'sync-view']) {
            for (const timings of [made.timings, untimed]) {
                const when = `${currentView}, ${timings === untimed ? 'nothing timed' : 'timed'}`;
                await startMaking(page);
                await loadAndWait(page, JSON.stringify({ ...made, currentView, timings }), { name: 'board.json' });
                if (timings === untimed) await page.waitForTimeout(700);
                else await expect(audioStatus(page), when).toHaveText('The audio is ready.');
                expect((await hook(page, 'getView')).view, when).toBe(currentView);
                expect((await hook(page, 'getFiles')).vocal, when).toBe(timings === untimed ? null : 'my-board-full.wav');
                expect((await saveAnyway(page)).timings, when).toEqual(timings);
            }
        }
    });

    test('a card shown in the count-in has no time with no count-in, and the video does not stand still on it: its own time comes back when a count-in is chosen again', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        await video(page);
        const project = await saveAnyway(page);
        project.globalSequence.unshift({ ...project.globalSequence[0], id: 'o99' });
        project.timings.unshift({ id: 'o99', st: 2.2, et: 3, dir: '' });
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(project), { name: 'board.json' });
        await expect(audioStatus(page)).toHaveText('The audio is ready.');
        const times = async () => (await hook(page, 'getTimings')).map(({ start, end }: { start: number; end: number }) => [start, end]);
        /** The video as each of the two notes sounds, which are two cards. */
        const asTheySound = async () => Promise.all((await times()).slice(1).map(([start, end]: number[]) => hook(page, 'exportFrameAt', 'single', (start + end) / 2, 360)));
        const [beet, cherry] = await asTheySound();
        expect(cherry).not.toBe(beet);
        await setAudio(page, { countIn: 0 });
        expect(await times()).toEqual([[0.001, 0.001], [0, 0.75], [0.75, 1.5]]);
        expect(await asTheySound(), 'each card is shown as its note sounds').toEqual([beet, cherry]);
        await setAudio(page, { countIn: 4 });
        expect(await times()).toEqual([[2.2, 3], [3, 3.75], [3.75, 4.5]]);
        expect(await asTheySound()).toEqual([beet, cherry]);
    });

    test('where the pictures an opened video\'s cards are known by cannot be fetched, that is said on the board before its next video, though each of them would sound: a card moved in See Song would have the sound of another', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado']);
        await video(page);
        const project = await saveAnyway(page), [beet, cherry, avocado] = project.globalSequence;
        project.globalSequence = [cherry, beet, avocado];
        project.timings.forEach((cue: any, i: number) => { cue.id = project.globalSequence[i].id; });
        // The page shows its cards without their syllables, and has not drawn the ones the video has.
        await startMaking(page);
        await label(page).click();
        await expect(box(page)).not.toBeChecked();
        await page.route(/\/(beet|cherry|avocado|pineapple|shh)-[\w-]{8}\.jpg$/, (route) => route.abort());
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(project), { name: 'board.json' });
        await expect(audioStatus(page), 'the video plays its own music').toHaveText('The audio is ready.');
        expect(await heard(page)).toEqual([1, 2, 4]);
        await backToBoard(page);
        await page.locator('#btn-make-video').click();
        await expect(notice(page)).toHaveText(UNSURE);
        await expect(notice(page)).toBeInViewport();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view'), 'the next press makes it').toBeVisible({ timeout: 20_000 });
    });

    test('a video of another page\'s cards: the Audio panel says where its audio is changed, with the way there, and goes on saying it once the making of the video before has ended, and at a change of tempo, which changes nothing', async ({ page }) => {
        await startMaking(page, 'syllables');
        await put(page, ['Ta', 'Ta di']);
        await video(page);
        const others = JSON.stringify(await saveAnyway(page));
        await startMaking(page);
        await put(page, ['Beet']);
        await video(page);
        const songs = await holdDecodes(page);
        await page.locator('#btn-toggle-audio').click();
        await page.locator('#audio-tempo').fill('120');
        await songs.held(1);
        await loadAndWait(page, others, { name: 'others.json' });
        const says = async (when: string) => {
            await expect(audioStatus(page), when).toHaveText('This board was made in Rhythm: Create, with Syllables. Open it there to change its audio.');
            await expect(audioStatus(page).getByRole('link'), when).toBeVisible();
        };
        await says('as it opens');
        await songs.stop();
        await page.waitForTimeout(700);
        await says('once the making of the one before has ended');
        await page.locator('#audio-tempo').fill('100');
        await page.waitForTimeout(700);
        await says('at a change of tempo');
        const { definition, set } = (await saveAnyway(page)).resources[0];
        expect([set, definition.tempo, eventsOf(definition.events)]).toEqual(['syllables', 80, [1, 2]]);
    });

    test('a board of this page\'s own cards in a file that still has the music of another page\'s is read like any other: the box and the next card are as it is, and its video has its cards', async ({ page }) => {
        await startMaking(page, 'syllables');
        await put(page, ['Ta', 'Ta di']);
        await video(page);
        const others = JSON.stringify(await saveAnyway(page));
        // Its cards taken off on the fruit page, and fruit put in their place, without its syllables.
        await startMaking(page);
        await loadAndWait(page, others, { name: 'others.json' });
        await expect(audioStatus(page)).toHaveText('This board was made in Rhythm: Create, with Syllables. Open it there to change its audio.');
        await backToBoard(page);
        await page.locator('#btn-clear-page').click();
        await page.getByRole('button', { name: 'Clear cards' }).click();
        await expect.poll(() => tiles(page)).toEqual([]);
        await label(page).click();
        await put(page, ['Beet', 'Cherry']);
        const saved = await saveAnyway(page), file = await repictured(saved, (src) => writtenAgain(page, src));
        expect(saved.resources[0].set, 'the music it still has').toBe('syllables');

        await page.evaluate(() => localStorage.clear());
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(box(page), 'as the board is').not.toBeChecked();
        await put(page, ['Avocado']);
        expect((await onBoard(page))[2]).toBe('avocado-bare');
        expect(await video(page)).toEqual([1, 2, 4]);
    });

    test('cards of another page\'s on a board are told of where the board is seen: as it opens, and before a video is made of it where that is not told yet; the next press makes it, of the others', async ({ page }) => {
        // Three bells opened on the fruit page, and two fruit cards put beside them.
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1], ['Mi', 1], ['Sol', 2]]);
        const bells = JSON.stringify(await saveAnyway(page)), THREE = '3 of the cards are not this page\'s, so they will not sound.';
        const press = () => page.locator('#btn-make-video').click();
        await startMaking(page);
        await loadAndWait(page, bells, { name: 'bells.json' });
        await expect(notice(page)).toHaveText(NO_CARD);
        await put(page, ['Beet', 'Cherry']);
        await press();
        await expect(notice(page), 'before the video covers it').toHaveText(THREE);
        await expect(notice(page)).toBeInViewport();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        const board = JSON.stringify(await saveAnyway(page));
        expect(await video(page), 'pressed again').toEqual([1, 2]);
        const made = JSON.stringify(await saveAnyway(page));

        await startMaking(page);
        await loadAndWait(page, board, { name: 'board.json' });
        await expect(notice(page), 'saved before its video: as it opens').toHaveText(THREE);
        expect(await video(page), 'told once is enough').toEqual([1, 2]);
        await loadAndWait(page, board, { name: 'board.json' });
        await expect(notice(page), 'and each time it opens').toHaveText(THREE);

        // With its video nothing is said over that, which is as it was; its board says it before another is made.
        await startMaking(page);
        await keepTold(page, 'resource-live');
        await loadAndWait(page, made, { name: 'board.json' });
        await expect(audioStatus(page)).toHaveText('The audio is ready.');
        expect(await atTempo(page, 100)).toEqual([1, 2]);
        expect(await told(page)).not.toContain(THREE);
        await backToBoard(page);
        await press();
        await expect(notice(page)).toHaveText(THREE);
        expect(await video(page)).toEqual([1, 2]);
    });

    test('a board with nothing on it but a picture of the teacher\'s own says so to Video and to Ensemble, a new one without speaking of another page; opened again it says it at once, and the box stays as it was', async ({ page }) => {
        await page.addInitScript(OPENS_A_TAB);
        await startMaking(page);
        await addOwn(page, photo(300, 200));
        for (const button of ['#btn-make-video', '#btn-make-ensemble']) {
            await page.locator(button).click();
            await expect(notice(page), button).toHaveText('None of the pictures on this board is a card this page can play. Add a card first.');
        }
        expect(await sent(page)).toBeNull();
        // Nor is it another page's once it has been made into a video here, with a card that is then taken off.
        await put(page, ['Beet']);
        expect(await video(page)).toEqual([1]);
        await backToBoard(page);
        const [, beet] = (await hook(page, 'getPages'))[0].tiles, scale = (await page.locator('#define-canvas').boundingBox())!.width / 794;
        await page.locator('#define-canvas').click({ position: { x: (beet.x + beet.width / 2) * scale, y: (beet.y + beet.height / 2) * scale } });
        await page.locator('#btn-delete-symbol').click();
        await expect.poll(async () => (await tiles(page)).length).toBe(1);
        await page.locator('#btn-make-video').click();
        await expect(notice(page)).toHaveText('None of the pictures on this board is a card this page can play. Add a card first.');
        const file = JSON.stringify(await saveAnyway(page));
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page)).toHaveText(NO_CARD);
        await expect(box(page)).toBeChecked();
        await put(page, ['Beet']);
        expect(await onBoard(page)).toEqual(['?', 'beet']);
        expect(await video(page)).toEqual([1]);
    });

    /**
     * A video of Beet, Cherry and a card of another page's, whose music cannot be used: its audio is made again from its
     * cards. That the third is none of this page's is known once the pictures the page does not show have come too.
     */
    async function withoutItsMusic(page: Page): Promise<string> {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado']);
        await video(page);
        const project = await saveAnyway(page);
        delete project.resources[0].sound;
        return withAnothers(project);
    }

    test('a tempo chosen for a video without its music while its cards are still being read: saving waits for the audio made at that tempo, from the cards there are, and what cannot sound is said beside it', async ({ page }) => {
        const file = await withoutItsMusic(page), { letGo } = await heldBack(page, BARE);
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await page.locator('#btn-toggle-audio').click();
        await page.locator('#audio-tempo').fill('120');
        await expect(audioStatus(page)).toHaveText('Making the audio again...');
        let saved = false;
        const saving = captureDownload(page, () => page.locator('#btn-global-save').click()).then((download) => { saved = true; return download; });
        await page.waitForTimeout(600);
        expect(saved).toBe(false);
        letGo();
        const { resources } = JSON.parse((await saving).buffer.toString('utf8'));
        expect([resources[0].definition.tempo, eventsOf(resources[0].definition.events)]).toEqual([120, [1, 2]]);
        await expect(audioStatus(page)).toHaveText(`The audio is ready. ${ANOTHERS}`);
    });

    test('a tempo chosen there, and Back pressed before its cards are read: the board stays on show, and no video is opened over it', async ({ page }) => {
        const file = await withoutItsMusic(page), { letGo, asked } = await heldBack(page, BARE);
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await page.locator('#btn-toggle-audio').click();
        await page.locator('#audio-tempo').fill('120');
        await expect(audioStatus(page)).toHaveText('Making the audio again...');
        await backToBoard(page);
        await page.evaluate(() => {
            const view = document.getElementById('result-view')!;
            new MutationObserver(() => { if (getComputedStyle(view).display !== 'none') (window as any).opened = true; }).observe(view, { attributes: true });
        });
        const come = page.waitForResponse((r) => r.url() === asked[asked.length - 1]);
        letGo();
        await come;
        await page.waitForTimeout(800);
        expect(await page.evaluate(() => (window as any).opened === true)).toBe(false);
        await page.locator('#btn-make-video').click();
        await expect(notice(page), 'told where it is seen').toHaveText(ANOTHERS);
        expect(await video(page), 'its next video has the tempo').toEqual([1, 2]);
        expect((await saveAnyway(page)).resources[0].definition.tempo).toBe(120);
    });

    test('a tempo chosen there, and another file opened before its cards are read: that file is saved at once', async ({ page }) => {
        const file = await withoutItsMusic(page);
        await startMaking(page);
        await put(page, ['Beet']);
        const board = JSON.stringify(await saveAnyway(page));
        await video(page);
        const made = JSON.stringify(await saveAnyway(page));
        await neverLetGo(page, BARE);
        for (const [next, view] of [[board, '#define-symbols-view'], [made, '#result-view']] as const) {
            await startMaking(page);
            await loadAndWait(page, file, { name: 'board.json' });
            await page.locator('#btn-toggle-audio').click();
            await page.locator('#audio-tempo').fill('120');
            await expect(audioStatus(page)).toHaveText('Making the audio again...');
            await loadAndWait(page, next, { name: 'next.json' });
            await expect(page.locator(view)).toBeVisible();
            expect((await saveAnyway(page)).pages[0].symbols).toHaveLength(1);
        }
    });

    test('a tempo chosen for one video, not made yet or waiting for the making before it to end, is not made for the file opened after it: a video without its music waits for a tempo of its own', async ({ page }) => {
        const file = await withoutItsMusic(page);
        for (const making of [false, true]) {
            await startMaking(page);
            await put(page, ['Beet']);
            await video(page);
            // The quarter of a second that a change waits is over only when `quarter` says so.
            await page.evaluate(() => {
                const { setTimeout: set, clearTimeout: clear } = window, waiting = new Map<number, () => void>();
                let n = 1e9;
                window.setTimeout = ((f: () => void, ms?: number, ...rest: unknown[]) => { if (ms !== 250) return set(f, ms, ...rest); waiting.set(++n, f); return n; }) as typeof set;
                window.clearTimeout = ((id?: number) => { if (!waiting.delete(id ?? 0)) clear(id); }) as typeof clear;
                (window as any).quarter = () => { const due = [...waiting.values()]; waiting.clear(); for (const f of due) f(); };
            });
            const quarter = () => page.evaluate(() => (window as any).quarter());
            await page.locator('#btn-toggle-audio').click();
            await page.locator('#audio-tempo').fill('120');
            const songs = await holdDecodes(page);
            if (making) {
                await quarter();
                await songs.held(1);
                await page.locator('#audio-tempo').fill('140');
                await quarter();
            }
            await loadAndWait(page, file, { name: 'board.json' });
            await quarter();
            await songs.stop();
            await page.waitForTimeout(700);
            const which = making ? 'waiting for the making before it' : 'not made yet';
            expect((await saveAnyway(page)).resources ?? [], which).toEqual([]);
            await expect(audioStatus(page), which).toHaveText('');
            await page.locator('#audio-tempo').fill('100');
            await quarter();
            await expect(audioStatus(page), `${which}: its own is made`).toHaveText(`The audio is ready. ${ANOTHERS}`);
        }
    });

    test('a held card\'s length is read on a board saved in Safari before 29 December 2026, which wrote it lower on the card', async ({ page, context }) => {
        const safari = await context.newPage();
        await safari.addInitScript(() => {
            const proto = CanvasRenderingContext2D.prototype, write = proto.fillText;
            proto.fillText = function (this: CanvasRenderingContext2D, words: string, x: number, y: number, ...most: number[]) {
                if (/^\d beats?$/.test(words)) (window as any).wroteLower = true;
                write.call(this, words, x, / beats?$/.test(words) ? y + this.canvas.width * 0.0133 : y, ...(most as []));
            };
        });
        for (const [kind, cards, music] of [
            ['pitch', [['Do', 1], ['Mi', 2], ['Sol', 3], ['High do', 4]], ['1:1', '3:2', '5:3', '1\':4']],
            ['pitches', [['C', 4], ['D', 3], ['E', 2], ['F', 1]], ['1:4', '2:3', '3:2', '4:1']],
        ] as const) {
            await startMaking(safari, kind);
            await put(safari, cards);
            expect(await safari.evaluate(() => (window as any).wroteLower), 'written so').toBe(true);
            const file = JSON.stringify(await saveAnyway(safari));
            await startMaking(page, kind);
            await loadAndWait(page, file, { name: 'board.json' });
            await expect(notice(page)).toBeHidden();
            expect(await video(page), kind).toEqual(music);
        }
        await safari.close();
    });

    test('Undo, Redo and the box write out no picture of the teacher\'s own: a photo on a board held the page still for most of a second each time', async ({ page }) => {
        await page.addInitScript(() => {
            const proto = HTMLCanvasElement.prototype, write = proto.toDataURL;
            (window as any).written = [];
            proto.toDataURL = function (this: HTMLCanvasElement, ...as: []) { (window as any).written.push(this.width); return write.apply(this, as); };
        });
        const written = () => page.evaluate(() => (window as any).written.filter((width: number) => width === 1234).length);
        await startMaking(page);
        await put(page, ['Beet']);
        await addOwn(page, makePng(1234, 700, (x, y) => [x % 256, y % 256, 90]));
        await put(page, ['Cherry']);
        const count = async () => (await tiles(page)).length;
        await undo(page);
        await expect.poll(count).toBe(2);
        await redo(page);
        await expect.poll(count).toBe(3);
        await label(page).click();
        await expect.poll(() => onBoard(page)).toEqual(['beet-bare', '?', 'cherry-bare']);
        await undo(page);
        await expect.poll(() => onBoard(page)).toEqual(['beet', '?', 'cherry']);
        await expect(box(page), 'the box goes with it').toBeChecked();
        expect(await written(), 'times the photo was written out').toBe(0);
        expect(await video(page)).toEqual([1, 2]);
        expect(await written(), 'a file has to have it').toBeGreaterThan(0);
    });

    /** Everything the page fetches to be a page of cards: the cards' pictures, or the script that lays them out. */
    const CARDS = /\/assets\/[^/]*\.jpg$/, MAKER = /\/assets\/make-board-[^/]*\.js$/;
    for (const [when, late, made] of [
        ['before the cards beside it had come', CARDS, false],
        ['before the cards beside it had come, a board saved with its video', CARDS, true],
        ['before the page could lay out cards at all', MAKER, false],
    ] as const) {
        test(`a board opened ${when} stays, and every card on it is known once they have`, async ({ page }) => {
            await startMaking(page, 'pitch');
            await put(page, [['Do', 1], ['Sol', 2]]);
            if (made) expect(await video(page)).toEqual(['1:1', '5:2']);
            const file = JSON.stringify(await saveAnyway(page)), { letGo, asked } = await heldBack(page, late);
            await page.goto('/resource-creator-pitch/');
            await page.waitForFunction(() => !!(window as any).__seesongTest);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            await expect.poll(() => asked.length).toBeGreaterThan(0);
            await loadAndWait(page, file, { name: 'board.json' });
            await expect(page.locator('#resource-tray .tray-card')).toHaveCount(0);
            const pictures = await tiles(page);
            expect(pictures).toHaveLength(2);
            letGo();
            await expect(page.locator('#resource-tray .tray-card')).toHaveCount(8);
            expect(await tiles(page), 'the board is as it was opened').toEqual(pictures);
            if (made) {
                await expect(audioStatus(page), 'its audio is made again').toHaveText('The audio is ready.');
                expect(await atTempo(page, 100)).toEqual(['1:1', '5:2']);
                await backToBoard(page);
            }
            await put(page, [['Mi', 3]]);
            expect(await video(page), 'with a card added').toEqual(['1:1', '5:2', '3:3']);
        });
    }

    test('a file chosen before the page could lay out cards, and read after it could, opens all the same', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1], ['Sol', 2]]);
        const file = JSON.stringify(await saveAnyway(page)), { letGo, asked } = await heldBack(page, MAKER);
        await page.addInitScript(() => {
            const read = Blob.prototype.text, goOn = new Promise<void>((resolve) => { (window as any).readOn = resolve; });
            Blob.prototype.text = async function (this: Blob) { (window as any).reading = true; await goOn; return read.call(this); };
        });
        await page.goto('/resource-creator-pitch/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect.poll(() => asked.length).toBeGreaterThan(0);
        await loadProject(page, file, 'board.json');
        await page.waitForFunction(() => (window as any).reading);
        letGo();
        await expect(page.locator('#resource-tray .tray-card')).toHaveCount(8);
        await expect.poll(async () => (await hook(page, 'getView')).view, 'an empty board meanwhile').toBe('define-symbols-view');
        await page.evaluate(() => (window as any).readOn());
        await untilOpened(page, [], 10_000);
        expect(await tiles(page)).toHaveLength(2);
        expect(await video(page)).toEqual(['1:1', '5:2']);
    });

    test('where one card\'s picture cannot be fetched, the others on an opened board are still known', async ({ page }) => {
        // (And a picture of another size than a card's, as another program might write one into the file, is no card.)
        await startMaking(page);
        await put(page, ['Beet', 'Cherry', 'Avocado']);
        const before = await earlier(page), small = await writtenAgain(page, cardFile('avocado'), 300);
        const file = await repictured(await saveAnyway(page), async (src) => (src === cardFile('avocado') ? small : before[src] ?? src));
        await page.route(/\/(pineapple|shh-bare)-[\w-]{8}\.jpg$/, (route) => route.abort());
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page), 'with every card known there is nothing to say').toBeHidden();
        expect(await video(page)).toEqual([1, 2]);
    });

    test('where it is a card on that board whose picture cannot be fetched, it is said; and opened again with the connection back, the board is whole', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Pineapple']);
        const before = await earlier(page), file = await repictured(await saveAnyway(page), async (src) => before[src] ?? src), missing = /\/pineapple-[\w-]{8}\.jpg$/;
        await page.route(missing, (route) => route.abort());
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page)).toHaveText(UNSURE);
        expect(await video(page), 'the card that is known').toEqual([1]);
        await page.unroute(missing);
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page)).toBeHidden();
        expect(await video(page)).toEqual([1, 3]);
    });

    test('a card whose picture cannot be fetched is what the board\'s music says it is, however often the board is opened: do is not taken for high do, whose picture is nearly the same', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1], ['High do', 2]]);
        await video(page);
        const file = await repictured(await saveAnyway(page), (src) => writtenAgain(page, src));
        await page.route(/\/do-[\w-]{8}\.jpg$/, (route) => route.abort());
        await startMaking(page, 'pitch');
        for (const time of ['opened', 'opened again']) {
            await loadAndWait(page, file, { name: 'board.json' });
            await expect(audioStatus(page), time).toHaveText('The audio is ready.');
            expect(await atTempo(page, 100), time).toEqual(['1:1', '1\':2']);
        }
    });

    test('a board made on another page says so as it opens, and again where a video is asked of it', async ({ page }) => {
        await startMaking(page, 'syllables');
        await put(page, ['Ta', 'Ta di']);
        const file = JSON.stringify(await saveAnyway(page));
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page)).toHaveText(NO_CARD);
        await box(page).focus();
        await page.keyboard.press('Tab');
        await expect(notice(page), 'the next press takes it away').toBeHidden();
        await page.locator('#btn-make-video').click();
        await expect(notice(page)).toHaveText(NO_CARD);
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await page.locator('#make-beats, #make-word').first().press('Tab');
        await expect(notice(page)).toBeHidden();
        await toEnsemble(page).click();
        await expect(notice(page), 'and where it is to go into a piece').toHaveText(NO_CARD);
        expect(await sent(page)).toBeNull();
    });

    test('what is found of a board is not told once another has been opened over it', async ({ page }) => {
        await startMaking(page, 'syllables');
        await put(page, ['Ta', 'Ta di']);
        const others = JSON.stringify(await saveAnyway(page));
        const { letGo } = await heldBack(page, BARE);
        await startMaking(page);
        // Its own pictures are written again as other files, without their syllables: it is still being read, too, as the first has been.
        await put(page, ['Beet', 'Cherry']);
        const mine = await repictured(await saveAnyway(page), async (src) => writtenAgain(page, cardFile(src === cardFile('beet') ? 'beet-bare' : 'cherry-bare')));
        await loadAndWait(page, others, { name: 'others.json' });
        await loadAndWait(page, mine, { name: 'mine.json' });
        await page.evaluate(OPENS_A_TAB);
        await keepTold(page);
        letGo();
        await expect.poll(async () => { await toEnsemble(page).click(); return sent(page); }, 'the board on show is read').toEqual([1, 2]);
        expect((await told(page)).filter((words) => words !== NOT_READY), 'all that was told').toEqual(['Sent to Ensemble, as a part. This board is not changed.']);

        // The other way about: what there is to tell of the second is told once, by its own reading.
        await page.unroute(BARE);
        const again = await heldBack(page, BARE);
        await startMaking(page);
        await loadAndWait(page, mine, { name: 'mine.json' });
        await loadAndWait(page, others, { name: 'others.json' });
        await keepTold(page);
        again.letGo();
        await expect(notice(page)).toHaveText(NO_CARD);
        await page.waitForTimeout(500);
        expect(await told(page), 'the other way about').toEqual([NO_CARD]);
    });

    test('what is told once a board is read is of the board as it is by then: another where a card has been placed on it meanwhile, and nothing where it has been cleared, when its next video waits for nothing', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Avocado']);
        const file = await withAnothers(await saveAnyway(page));
        const clear = async () => { await page.locator('#btn-clear-page').click(); await page.getByRole('button', { name: 'Clear cards' }).click(); await expect.poll(() => tiles(page)).toEqual([]); };
        for (const [what, change, says] of [
            ['as it was opened', async () => {}, [NO_CARD]],
            ['with a card placed on it', () => put(page, ['Beet']), [ANOTHERS]],
            ['cleared', clear, []],
        ] as const) {
            const { letGo, asked } = await heldBack(page, BARE);
            await startMaking(page);
            await loadAndWait(page, file, { name: 'board.json' });
            await change();
            await keepTold(page);
            await expect.poll(() => asked.length, what).toBe(5);
            const come = page.waitForResponse((r) => r.url() === asked[4]);
            letGo();
            await come;
            // What is to be said is waited for, however long the reading takes; then there is time for anything else to be.
            await expect.poll(() => told(page), what).toEqual(says);
            await page.waitForTimeout(500);
            expect(await told(page), `${what}: that, and no more`).toEqual(says);
            await page.unroute(BARE);
        }
        await neverLetGo(page, BARE);
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await clear();
        await put(page, ['Beet']);
        expect(await video(page)).toEqual([1]);
    });

    test('where it cannot be found out whether what is on an opened board is a card, that is what is said, as it opens and at each press of Video while there is no other card; with one, once, and the next press makes the video of it', async ({ page }) => {
        await startMaking(page);
        await label(page).click();
        await put(page, ['Beet', 'Cherry']);
        const file = JSON.stringify(await saveAnyway(page)), press = () => page.locator('#btn-make-video').click();
        await video(page);
        const noMusic = await saveAnyway(page);
        delete noMusic.resources[0].sound;
        await page.evaluate(() => localStorage.clear());
        await page.route(BARE, (route) => route.abort());
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(notice(page)).toHaveText(UNSURE);
        await keepTold(page);
        for (let pressed = 1; pressed <= 2; pressed++) {
            await press();
            await expect.poll(() => told(page), `pressed ${pressed}`).toEqual(Array(pressed).fill(UNSURE));
            await expect(page.locator('#define-symbols-view')).toBeVisible();
        }
        await put(page, ['Avocado']);
        expect(await video(page), 'said already').toEqual([4]);
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(noMusic), { name: 'video.json' });
        await page.locator('#btn-toggle-audio').click();
        await page.locator('#audio-tempo').fill('100');
        await expect(audioStatus(page), 'and beside the audio of a video that has only its cards to be made from').toHaveText(UNSURE);

        await page.unroute(BARE);
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        expect(await video(page), 'opened again with the connection back').toEqual([1, 2]);
    });

    test('a video of bells whose music cannot be used says in its report that its tempo and key went with it, and what they are on the panel is the page\'s own, not those of the file before it', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1], ['Sol', 2]]);
        await video(page);
        const project = await saveAnyway(page), first = structuredClone(project);
        Object.assign(first.resources[0].definition, { tonic: 65, tempo: 140 });
        delete project.resources[0].sound;
        const panel = async () => [await page.locator('#audio-tempo').inputValue(), await page.locator('#audio-key').inputValue()];
        await startMaking(page, 'pitch');
        await loadAndWait(page, JSON.stringify(first), { name: 'first.json' });
        expect(await panel(), 'the one before').toEqual(['140', '65']);
        await loadProject(page, JSON.stringify(project), 'second.json');
        await expect(page.locator('#load-report')).toContainText('its tempo and key with it. Change them under Audio, on the page in Create that has its cards, and its audio is made again.');
        await page.locator('#load-report').getByRole('button', { name: 'OK' }).click();
        expect(await panel()).toEqual(['80', '60']);
        await page.locator('#btn-toggle-audio').click();
        await page.locator('#audio-key').selectOption('62');
        await expect(audioStatus(page)).toHaveText('The audio is ready.');
        expect((await saveAnyway(page)).resources[0].definition).toMatchObject({ tonic: 62, tempo: 80 });
    });

    test('the box pressed and still waiting for its pictures goes back as another board is opened: that board is as it was saved, the cards beside it and the next one placed are as it is, its grid is chosen and its video made, all at once, and the device keeps nothing of the press', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        const file = JSON.stringify(await saveAnyway(page));
        await neverLetGo(page, BARE);
        await startMaking(page);
        await put(page, ['Pineapple']);
        await label(page).click();
        await expect(box(page)).not.toBeChecked();
        await loadAndWait(page, file, { name: 'board.json' });
        await expect(box(page)).toBeChecked();
        expect(await inTray(page)).toEqual(WITH);
        await put(page, ['Avocado']);
        await page.locator('#make-grid').click();
        await page.locator('#grid-squares').getByRole('button', { name: /^3 across, 2 down/ }).click();
        await expect(page.locator('#make-grid')).toHaveAccessibleName(/3 across, 2 down/);
        expect(await onBoard(page)).toEqual(['beet', 'cherry', 'avocado']);
        expect(await video(page)).toEqual([1, 2, 4]);
        expect(await page.evaluate(() => localStorage.getItem('seesong.make.words.rhythm'))).toBeNull();
    });

    test('the page of cards is ready before the pictures it does not show are fetched; with the box pressed before they have come, once or again and again, nothing waits: a card is placed, taken back and the grid chosen at once, Ensemble has them all, and the board goes the box\'s way when they come, in one step', async ({ page }) => {
        await page.addInitScript(OPENS_A_TAB);
        const { letGo, asked } = await heldBack(page, BARE);
        await startMaking(page);
        await put(page, ['Beet']);
        await expect.poll(() => asked.length, 'they are asked for all the same').toBe(5);
        await label(page).click();
        await label(page).click();
        await expect(said(page)).toHaveText('Showing the cards with their syllables.');
        await undo(page);
        await expect.poll(() => onBoard(page), 'pressed and pressed back, there is nothing of it to undo').toEqual([]);
        await redo(page);
        await expect.poll(() => onBoard(page)).toEqual(['beet']);
        for (let pressed = 0; pressed < 3; pressed++) await label(page).click();
        await expect(box(page)).not.toBeChecked();
        await put(page, ['Cherry', 'Avocado']);
        expect(await onBoard(page), 'as they can be until then').toEqual(['beet', 'cherry', 'avocado']);
        await undo(page);
        await expect.poll(() => onBoard(page)).toEqual(['beet', 'cherry']);
        await expect(box(page), 'a card taken back turns nothing').not.toBeChecked();
        await page.locator('#make-grid').click();
        await page.locator('#grid-squares').getByRole('button', { name: /^3 across, 2 down/ }).click();
        await expect(page.locator('#make-grid')).toHaveAccessibleName(/3 across, 2 down/);
        await toEnsemble(page).click();
        expect(await sent(page)).toEqual([1, 2]);
        letGo();
        await expect.poll(() => onBoard(page)).toEqual(['beet-bare', 'cherry-bare']);
        await expect(said(page)).toHaveText('Showing the cards without their syllables.');
        await undo(page);
        await expect.poll(() => onBoard(page), 'one step').toEqual(['beet', 'cherry']);
    });

    test('a video asked for while the box\'s pictures are still coming says that it is being made, and has the cards as the box says; pressed back meanwhile, the box has the last word', async ({ page }) => {
        const { letGo } = await heldBack(page, BARE);
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        const { depth } = await undoInfo(page);
        await label(page).click();
        await label(page).click();
        await expect(box(page), 'off and on again').toBeChecked();
        await expect(said(page)).toHaveText('Showing the cards with their syllables.');
        expect((await undoInfo(page)).depth, 'nothing has changed, so there is nothing more to undo').toBe(depth);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view'), 'it has nothing to wait for').toBeVisible({ timeout: 20_000 });
        expect(await onBoard(page)).toEqual(['beet', 'cherry']);
        await backToBoard(page);
        await label(page).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#loading-view')).toBeVisible();
        await expect(page.locator('#loading-view')).toContainText('Making your video...');
        letGo();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        expect(await onBoard(page)).toEqual(['beet-bare', 'cherry-bare']);
        await backToBoard(page);
        await expect(box(page)).not.toBeChecked();
    });

    test('Ensemble pressed while a card is still being drawn says so, and sends nothing', async ({ page }) => {
        await page.addInitScript(OPENS_A_TAB);
        await startMaking(page, 'pitch');
        await put(page, [['Do', 1]]);
        await page.evaluate(() => {
            const held = new Promise<void>((resolve) => { (window as any).letGo = resolve; });
            window.Image = class extends window.Image {
                get src() { return super.src; }
                set src(from: string) { void held.then(() => { super.src = from; }); }
            };
        });
        await card(page, 'Mi').click();
        await toEnsemble(page).click();
        await expect(notice(page)).toHaveText(NOT_READY);
        expect(await sent(page)).toBeNull();
        await page.evaluate(() => (window as any).letGo());
        await expect.poll(async () => (await tiles(page)).length).toBe(2);
        await toEnsemble(page).click();
        expect(await sent(page)).toEqual(['1:1', '3:1']);
    });

    for (const [what, press] of [
        ['the box', async () => {}],
        ['the box and a card', async (page: Page) => { await card(page, 'Avocado').click(); }],
        ['the box and Video', async (page: Page) => { await page.locator('#btn-make-video').click(); }],
    ] as const) {
        test(`${what}, pressed on a board and still waiting for pictures, is not done to a file opened after it: neither to a board nor to a video, which keeps its look`, async ({ page }) => {
            await startMaking(page);
            await put(page, ['Beet', 'Cherry']);
            const board = JSON.stringify(await saveAnyway(page));
            await video(page);
            const made = await saveAnyway(page), look = { backgroundColor: '#ffcc00', spacing: 100 };
            Object.assign(made.styleConfig, look);
            for (const [file, view] of [[board, '#define-symbols-view'], [JSON.stringify(made), '#result-view']] as const) {
                const { letGo, asked } = await heldBack(page, BARE);
                await page.evaluate(() => localStorage.clear());   // the box as it is on a new device
                await startMaking(page);
                await put(page, ['Pineapple']);
                await expect.poll(() => asked.length).toBe(5);
                await label(page).click();
                await press(page);
                await loadAndWait(page, file, { name: 'board.json' });
                await expect(page.locator(view)).toBeVisible();
                await expect(page.locator('#btn-make-video'), 'Video can be pressed on it').toBeEnabled({ timeout: 3_000 });
                const come = page.waitForResponse((r) => r.url() === asked[4]);
                letGo();
                await come;
                await page.waitForTimeout(600);
                await expect(page.locator(view), 'it is still on show').toBeVisible();
                expect(await onBoard(page)).toEqual(['beet', 'cherry']);
                expect((await saveAnyway(page)).styleConfig).toMatchObject(view === '#result-view' ? look : {});
                await page.unroute(BARE);
            }
        });
    }

    test.describe('a line that goes quiet', () => {
        test.beforeEach(async ({ page }) => {
            // The page's seconds, twenty times as fast.
            await page.addInitScript(() => { const every = window.setInterval; window.setInterval = ((what: TimerHandler, ms?: number, ...rest: unknown[]) => every(what, ms === 1000 ? 50 : ms, ...rest)) as typeof window.setInterval; });
        });

        test('pictures that neither come nor fail are given up, and what waited for them goes on: what could not be checked is said on the board, where it is seen, and the next press makes the video', async ({ page }) => {
            // By hand: on a busy machine they were given up before Video had been pressed, and there was no waiting to see.
            await byHand(page);
            await startMaking(page);
            await put(page, ['Beet', 'Avocado', 'Cherry']);
            const file = await withAnothers(await saveAnyway(page));
            await heldBack(page, BARE);   // and never let go
            await startMaking(page);
            await loadAndWait(page, file, { name: 'board.json' });
            await page.locator('#btn-make-video').click();
            await expect(page.locator('#loading-view')).toBeVisible();
            await seconds(page, 14);
            await expect(page.locator('#loading-view'), 'they are waited for still').toBeVisible();
            await seconds(page, 1);
            await expect(notice(page)).toHaveText(UNSURE);
            await expect(notice(page)).toBeInViewport();
            expect(await video(page)).toEqual([1, 2]);
        });

        test('so are the ones the box asks for: it goes back, and that is said; a card placed meanwhile is as the others are, though its own picture had come', async ({ page }) => {
            const { asked } = await heldBack(page, /\/shh-bare-[\w-]{8}\.jpg$/);
            await startMaking(page);
            await put(page, ['Beet']);
            await expect.poll(() => asked.length).toBe(1);
            await label(page).click();
            await put(page, ['Cherry']);
            await expect(notice(page)).toHaveText(NOT_FETCHED);
            await expect(box(page)).toBeChecked();
            expect(await onBoard(page)).toEqual(['beet', 'cherry']);
        });

        test('one that comes slowly is not: it is waited for as long as something of it comes', async ({ page }) => {
            await page.addInitScript((bare) => {
                const real = window.fetch;
                window.fetch = async (...from) => {
                    const response = await real(...from);
                    if (!new RegExp(bare).test(response.url)) return response;
                    // In thirty parts, a tenth of a second apart: three seconds, where a quiet three quarters of one is given up.
                    const all = new Uint8Array(await response.arrayBuffer()), part = Math.ceil(all.length / 30);
                    let sent = 0;
                    const slow = new ReadableStream({
                        // Given up, it fails, as an answer of the browser's own does.
                        start(to) { from[1]?.signal?.addEventListener('abort', () => to.error(new DOMException('Given up.', 'AbortError'))); },
                        async pull(to) {
                            await new Promise((go) => { setTimeout(go, 100); });
                            if (sent >= all.length) to.close(); else { to.enqueue(all.slice(sent, sent + part)); sent += part; }
                        },
                    });
                    return new Response(slow, { status: 200, headers: response.headers });
                };
            }, BARE.source);
            await startMaking(page);
            await put(page, ['Beet']);
            await label(page).click();
            await expect.poll(() => onBoard(page), { timeout: 15_000 }).toEqual(['beet-bare']);
            await expect(box(page)).not.toBeChecked();
        });

        test('the quiet is counted from the last picture asked for: one asked for again, late, has all of it', async ({ page }) => {
            await byHand(page);
            const cherry = /\/cherry-bare-[\w-]{8}\.jpg$/;
            await page.route(cherry, (route) => route.abort());
            const shh = await heldBack(page, /\/shh-bare-[\w-]{8}\.jpg$/);
            await startMaking(page);
            await put(page, ['Beet']);
            await expect.poll(() => shh.asked.length).toBe(1);
            await page.unroute(cherry);
            const again = await heldBack(page, cherry);
            await seconds(page, 10);
            await label(page).click();
            await expect.poll(() => again.asked.length, 'the one that failed is asked for again, for the board and beside it').toBe(2);
            await seconds(page, 10);
            shh.letGo();
            again.letGo();
            await expect.poll(() => onBoard(page)).toEqual(['beet-bare']);
            await expect(box(page)).not.toBeChecked();
            await expect.poll(() => counting(page), 'with nothing asked for, nothing is counted').toBe(0);
        });

        test('once given up, nothing more is asked for in the five seconds after, and a press then is told so at once; after them it is asked for again', async ({ page }) => {
            await byHand(page);
            const { asked } = await heldBack(page, BARE);   // and never let go
            await startMaking(page);
            await put(page, ['Beet']);
            await label(page).click();
            await expect.poll(() => asked.length).toBeGreaterThan(0);
            await seconds(page, 15);
            await expect(notice(page)).toHaveText(NOT_FETCHED);
            await page.unroute(BARE);
            // (By the script, that is. The tray's own pictures are the browser's to fetch.)
            const again: string[] = [];
            page.on('request', (request) => { if (BARE.test(request.url()) && request.resourceType() === 'fetch') again.push(request.url()); });
            await seconds(page, 4);
            await label(page).click();
            await expect(notice(page)).toHaveText(NOT_FETCHED);
            await expect(box(page)).toBeChecked();
            expect(again, 'nothing is asked for').toEqual([]);
            await seconds(page, 1);
            await label(page).click();
            await expect.poll(() => onBoard(page)).toEqual(['beet-bare']);
            expect(again.length, 'it is asked for again').toBeGreaterThan(0);
            await expect.poll(() => counting(page), 'and nothing is counted').toBe(0);
        });
    });

    test('while the cards of an opened board are still being read, on a slow line: a card is placed at once, and Ensemble sends nothing and says why; read, all of it goes', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        const before = await earlier(page), file = await repictured(await saveAnyway(page), async (src) => before[src] ?? src);
        await page.addInitScript(OPENS_A_TAB);
        const { letGo } = await heldBack(page, smallCopies());
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await toEnsemble(page).click();
        await expect(notice(page)).toHaveText(NOT_READY);
        await put(page, ['Avocado']);
        await toEnsemble(page).click();
        await expect(notice(page), 'with a card placed meanwhile').toHaveText(NOT_READY);
        expect(await sent(page), 'nothing has gone').toBeNull();
        letGo();
        await expect.poll(async () => { await toEnsemble(page).click(); return sent(page); }, 'read, all of it goes').toEqual([1, 2, 4]);
        await expect(notice(page)).toHaveText('Sent to Ensemble, as a part. This board is not changed.');
    });

    test('a board saved with the fruit\'s words on its cards is read before the pictures the page does not show have come', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Pineapple', 'Beet']);
        const before = await earlier(page), file = await repictured(await saveAnyway(page), async (src) => before[src] ?? src);
        await neverLetGo(page, BARE);
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        expect(await video(page)).toEqual([3, 1]);
    });

    test('Video pressed while the cards of an opened board are still being read, on a slow line: it waits, and has every one of them', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        const before = await earlier(page), file = await repictured(await saveAnyway(page), async (src) => before[src] ?? src);
        const { letGo } = await heldBack(page, smallCopies());
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#loading-view')).toBeVisible();
        letGo();
        await expect(page.locator('#result-view'), 'the video is made').toBeVisible({ timeout: 20_000 });
        expect(await heard(page)).toEqual([1, 2]);
    });

    test('Video pressed while an opened board is still being read, with a card on it that cannot sound: that is said on the board, where it is seen, and the next press makes the video', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Avocado', 'Cherry']);
        const file = await withAnothers(await saveAnyway(page)), { letGo } = await heldBack(page, BARE);
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#loading-view')).toBeVisible();
        letGo();
        await expect(notice(page)).toHaveText(ANOTHERS);
        await expect(notice(page)).toBeInViewport();
        expect(await video(page)).toEqual([1, 2]);
    });

    test('the box pressed while an opened board is still being read, with a card on it that cannot sound: what the box did and what cannot sound are said together, where they are seen; so they are where the pictures do not come', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Avocado', 'Cherry']);
        const file = await withAnothers(await saveAnyway(page));
        for (const come of [true, false]) {
            let answer = () => {};
            const held = new Promise<void>((resolve) => { answer = resolve; });
            await page.route(BARE, async (route) => { await held; await (come ? route.continue() : route.abort()); });
            await startMaking(page);
            await loadAndWait(page, file, { name: 'board.json' });
            await keepTold(page);
            await label(page).click();
            answer();
            const both = come ? `Showing the cards without their syllables. ${ANOTHERS}` : `${NOT_FETCHED} ${UNSURE}`;
            await expect(notice(page), come ? 'they come' : 'they do not').toHaveText(both);
            await expect(notice(page)).toBeInViewport();
            await expect.poll(() => onBoard(page)).toEqual(come ? ['beet-bare', '?', 'cherry-bare'] : ['beet', '?', 'cherry']);
            await page.waitForTimeout(400);
            expect((await told(page)).at(-1), 'nothing said since').toBe(both);
            await page.unroute(BARE);
            expect(await video(page), 'told once: the next press makes the video').toEqual([1, 2]);
            await page.evaluate(() => localStorage.clear());
        }
    });

    test('another file opened while a video waits for the board before to be read: the video is let go, and the new board is not covered while one is made of it', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        const before = await earlier(page), first = await repictured(await saveAnyway(page), async (src) => before[src] ?? src);
        await startMaking(page);
        await put(page, ['Avocado']);
        const second = JSON.stringify(await saveAnyway(page));
        const { letGo } = await heldBack(page, smallCopies());
        await startMaking(page);
        await loadAndWait(page, first, { name: 'first.json' });
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#loading-view')).toBeVisible();
        await loadAndWait(page, second, { name: 'second.json' });
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await page.evaluate(() => {
            const view = document.getElementById('loading-view')!;
            new MutationObserver(() => { if (getComputedStyle(view).display !== 'none') (window as any).covered = true; }).observe(view, { attributes: true });
        });
        letGo();
        // A card pressed waits its turn after the video, so once it is on the board the video has ended.
        await put(page, ['Shh']);
        expect(await onBoard(page)).toEqual(['avocado', 'shh']);
        expect(await page.evaluate(() => (window as any).covered === true), 'the new board was covered').toBe(false);
    });

    test('where the browser cannot draw a card for the video (its memory is spent), that is said, and the board is there as it was', async ({ page }) => {
        await startMaking(page, 'pitch');
        await put(page, [['Do', 2], ['Mi', 1]]);
        const before = await tiles(page);
        await page.evaluate(() => { HTMLCanvasElement.prototype.toDataURL = () => 'data:,'; });   // what a browser gives then
        await page.locator('#btn-make-video').click();
        await expect(notice(page)).toHaveText(/could not be read\.$/);
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        expect(await tiles(page)).toEqual(before);
    });

    test('the box pressed while an opened board is still being read has the last word: the board goes its way once it is read, and the box stays so', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        const before = await earlier(page), file = await repictured(await saveAnyway(page), async (src) => before[src] ?? src);
        const { letGo } = await heldBack(page, smallCopies());
        await startMaking(page);
        await loadAndWait(page, file, { name: 'board.json' });
        await label(page).click();
        await label(page).click();
        await put(page, ['Avocado']);
        expect((await onBoard(page))[2], 'a card placed meanwhile is as the others are').toBe('avocado');
        await label(page).click();
        await expect(box(page)).not.toBeChecked();
        letGo();
        await expect.poll(() => onBoard(page)).toEqual(['beet-bare', 'cherry-bare', 'avocado-bare']);
        await expect(box(page)).not.toBeChecked();
        await put(page, ['Shh']);
        expect(await onBoard(page), 'and the next card').toEqual(['beet-bare', 'cherry-bare', 'avocado-bare', 'shh-bare']);
    });

    test('Undo while an opened board is still being read turns the box for no card of it: that has cards of both ways, and one of them is not known yet', async ({ page }) => {
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        const before = await earlier(page), file = await repictured(await saveAnyway(page), async (src) => (src === cardFile('beet') ? cardFile('beet-bare') : before[src] ?? src));
        const { letGo } = await heldBack(page, smallCopies());
        await startMaking(page);
        await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /-bare-/.test(e.name)).length), 'the page has the pictures without').toBe(5);
        await loadAndWait(page, file, { name: 'board.json' });
        await put(page, ['Shh']);
        await undo(page);
        await expect.poll(async () => (await tiles(page)).length).toBe(2);
        await expect(box(page)).toBeChecked();
        letGo();
        await put(page, ['Pineapple']);
        expect(await onBoard(page)).toEqual(['beet-bare', '?', 'pineapple']);
        await expect(box(page)).toBeChecked();
        expect(await video(page)).toEqual([1, 2, 3]);
    });

    test('where the pictures the box asks for do not come, nothing is changed and it is said: the board, the box, the cards beside it and what is kept are as they were', async ({ page }) => {
        await page.route(BARE, (route) => route.abort());
        await startMaking(page);
        await put(page, ['Beet', 'Cherry']);
        await label(page).click();
        await expect(notice(page)).toHaveText(NOT_FETCHED);
        await expect(box(page)).toBeChecked();
        expect(await onBoard(page)).toEqual(['beet', 'cherry']);
        expect(await inTray(page)).toEqual(WITH);
        expect(await page.evaluate(() => localStorage.getItem('seesong.make.words.rhythm'))).toBeNull();
        await page.unroute(BARE);
        await label(page).click();
        await expect.poll(() => onBoard(page), 'with the connection back').toEqual(['beet-bare', 'cherry-bare']);
    });

    for (const [what, notComing, cards] of [
        ['with nothing on the board yet', BARE, []],
        ['where it is the picture of a card that is only beside the board', /shh-bare-[\w-]{8}\.jpg$/, ['Beet']],
    ] as const) {
        test(`the same ${what}: the box goes back, the cards beside the board are whole, and the next one placed is as they are`, async ({ page }) => {
            await page.route(notComing, (route) => route.abort());
            await startMaking(page);
            await put(page, cards);
            await label(page).click();
            await expect(notice(page)).toHaveText(NOT_FETCHED);
            await expect(box(page)).toBeChecked();
            expect(await inTray(page)).toEqual(WITH);
            expect(await page.locator('#resource-tray .tray-card img').evaluateAll((all) => all.filter((img) => (img as HTMLImageElement).naturalWidth === 0).length), 'none is a broken picture').toBe(0);
            await put(page, ['Avocado']);
            expect(await onBoard(page)).toEqual([...cards.map((name) => name.toLowerCase()), 'avocado']);
        });
    }

    test('the syllables stand at a card\'s foot, in their violet, and nothing is written on a card that is without them', async ({ page }) => {
        await page.goto('/ensemble/');
        for (const name of FILES) {
            const violet = await page.evaluate(async (src) => {
                const picture = new Image();
                picture.src = src;
                await picture.decode();
                const side = 512, canvas = document.createElement('canvas');
                canvas.width = canvas.height = side;
                const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
                ctx.drawImage(picture, 0, 0, side, side);
                const { data } = ctx.getImageData(0, 0, side, side);
                // Inside the card's black frame. The syllables are the only thing drawn in this violet.
                const rows: number[] = [];
                for (let y = 70; y < 445; y++) for (let x = 60; x < 452; x++) {
                    const i = (y * side + x) * 4;
                    if (Math.abs(data[i] - 107) + Math.abs(data[i + 1] - 72) + Math.abs(data[i + 2] - 225) < 40) { rows.push(y); break; }
                }
                return rows;
            }, jpeg(`src/teach/cards/${name}.jpg`));
            if (name.endsWith('-bare')) expect(violet, `${name}: nothing written`).toEqual([]);
            else expect([violet.length > 25, violet[0] > 375], `${name}: its syllables, from row ${violet[0]} of 512`).toEqual([true, true]);
        }
    });
});
