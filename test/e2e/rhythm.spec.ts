// Rhythm sets (slice D of the delivery plan): the Rhythm page of the start menu lists the sets; one opens in
// the See Song player, made in memory and loaded through the same door as a saved file; and once open it is an
// ordinary project: square cards in every presentation mode, a Full and a Backing video that export.
//
// The music itself (where each sound falls, the two tracks sample for sample) is tested without a browser in
// test/unit/rhythm.test.ts and test/unit/teach-compile.test.ts. This file tests what only a page can: that the
// pieces are joined, and what a person sees and hears.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { schedule } from '../../src/music/rhythm';
import { sameProject } from '../../src/project';
import { cardsUsedBy, findSet, RHYTHM_SETS, type RhythmSetInfo } from '../../src/teach/catalogue';
import { compile } from '../../src/teach/compile';
import { MODE_VALUES, resultReady, setMode, type PresentationMode } from './characterisation/c10-11-helpers';
import { loadAndWait } from './migration/helpers';
import { APP_PATH, hook, saveProject } from './support/app';
import { contrastRatio, parseColour } from './support/colour';
import { analyseVideo, exportFile, fileBase, frameCount, FPS, matchPcm, setExportSize, songSec } from './support/exports';
import { ROOT } from './support/fixtures';
import { buildProject } from './support/project';
import { revealSettings } from './support/settings';
import { expect, test } from './support/test';

const COMPUTER = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 800 };

/** A set as compile makes it in Node, from the committed card copies: what the page should end up holding. */
function made(info: RhythmSetInfo) {
    const art = Object.fromEntries(cardsUsedBy(info).map((c) => [c.id, { mime: 'image/jpeg' as const, bytes: new Uint8Array(fs.readFileSync(path.join(ROOT, 'src/teach/cards', `${c.id}.jpg`))) }]));
    return compile({ definition: info.definition, cards: info.cards, art });
}

/** The test hooks are installed after the page's own start-up, so wait for them before asking anything of them. */
async function hooksReady(page: Page): Promise<void> {
    await page.waitForFunction(() => !!(window as any).__seesongTest);
}

async function openSetPage(page: Page, id: string): Promise<void> {
    await page.goto(`${APP_PATH}?set=${id}`);
    await hooksReady(page);
    await resultReady(page);
}

const NO_FILES = { pdf: null, images: [], vocal: null, backing: null };

/** The set's own address when it is opened from the menu: the app, with the set named in the address. */
const setHref = (info: RhythmSetInfo) => `/seesong/?set=${info.id}`;

test.describe('Rhythm sets open in the player @rhythm', () => {
    test.use({ viewport: COMPUTER });

    for (const [n, info] of RHYTHM_SETS.entries()) {
        test(`${info.title}: opens on the Result view, ready to play, with the address cleaned${n === 0 ? ' @smoke' : ''}`, async ({ page }) => {
            const started = Date.now();
            await page.goto(`${APP_PATH}?set=${info.id}`);
            await hooksReady(page);
            await resultReady(page);
            // The aim is 2 seconds on a bench machine (about 0.6 s measured there); a shared CI machine is slower, so this only
            // guards against a hang, and the time is recorded with the result.
            const took = Date.now() - started;
            test.info().annotations.push({ type: 'time to the Result view', description: `${took} ms` });
            expect(took, 'milliseconds to the Result view').toBeLessThan(10_000);
            await expect(page).toHaveURL(/\/seesong\/$/);

            const want = schedule(info.definition).events;
            const got = await hook(page, 'getTimings');
            expect(got).toHaveLength(want.length);
            got.forEach((t, i) => {
                expect(t.start, `${info.id} step ${i + 1} start`).toBeCloseTo(want[i].start, 9);
                expect(t.end, `${info.id} step ${i + 1} end`).toBeCloseTo(want[i].end, 9);
            });

            // Both tracks sit where the Upload view holds a song, as if chosen there.
            expect(await hook(page, 'getFiles')).toEqual({ pdf: null, images: [], vocal: `${info.id}-full.wav`, backing: `${info.id}-backing.wav` });
            await expect(page.locator('#status-vocal')).toHaveText(`${info.id}-full.wav`);
            await expect(page.locator('#status-backing')).toHaveText(`${info.id}-backing.wav`);
            expect((await hook(page, 'getView')).title).toBe(info.title);
            expect((await hook(page, 'getStyle')).presentationMode).toBe('conveyor');
            // The tracks are recorded by their content, so a saved project can say what it was timed against.
            const sources = await hook(page, 'getSources');
            const audio = sources.origin.audio;
            expect(audio.full && audio.backing).toBeTruthy();
            // What the page itself worked out from the two files it holds is what the project names ...
            expect(sources.held.map((h) => h.id).sort()).toEqual([audio.full, audio.backing].sort());
            // ... and, since Node and the test browser both run V8's maths, the same as compile makes in Node (a difference
            // in the last bit of a sample would show here as another id).
            expect(audio).toEqual(made(info).project.audio);
        });
    }

    test('takes only ?set out of the address once the set has opened, and a reload then gives the app as it starts, not the set again', async ({ page }) => {
        await page.goto(`${APP_PATH}?x=1&set=meet-the-fruits#top`);
        await hooksReady(page);
        await resultReady(page);
        await page.waitForURL(/\/seesong\/\?x=1#top$/);
        await page.reload();
        await hooksReady(page);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(page.locator('#upload-view')).toBeVisible();
        expect(await hook(page, 'getFiles')).toEqual(NO_FILES);
        expect((await hook(page, 'getView')).view).toBe('upload-view');
    });

    test('a name it does not know is said on the Upload view, announced, and changes nothing; the address keeps it', async ({ page }) => {
        await page.goto(`${APP_PATH}?set=no-such-set`);
        await hooksReady(page);
        await expect(page.getByRole('alert')).toHaveText('There is no Rhythm set called "no-such-set".');
        await expect(page.locator('#upload-view')).toBeVisible();
        expect(await hook(page, 'getFiles')).toEqual(NO_FILES);
        await expect(page).toHaveURL(/\/seesong\/\?set=no-such-set$/);
    });

    test('a message about a set that did not open goes when a project does', async ({ page }) => {
        await page.goto(`${APP_PATH}?set=no-such-set`);
        await hooksReady(page);
        await expect(page.getByRole('alert')).toBeVisible();
        const info = findSet('meet-the-fruits')!;
        await loadAndWait(page, JSON.stringify(made(info).project), { name: 'a-project.json' });
        await expect(page.locator('#error-box')).toBeHidden();
        expect((await hook(page, 'getView')).title).toBe(info.title);
    });

    test('while a set is fetched the loading view shows; if its pictures cannot be fetched the Upload view comes back, with the address still naming the set so a reload tries again', async ({ page }) => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        await page.route('**/*.jpg', async (route) => { await gate; await route.abort(); });
        await page.goto(`${APP_PATH}?set=meet-the-fruits`);
        await hooksReady(page);
        await expect(page.locator('#loading-view')).toBeVisible();
        await expect(page.locator('#loading-message')).toHaveText('Opening "Meet the fruits"...');
        await expect(page.locator('#upload-view')).toBeHidden();
        release();
        await expect(page.getByRole('alert')).toContainText('"Meet the fruits"');
        await expect(page.getByRole('alert')).toContainText('could not be loaded');
        await expect(page.getByRole('alert')).toContainText('reload the page');
        await expect(page.locator('#upload-view')).toBeVisible();
        await expect(page.locator('#loading-view')).toBeHidden();
        expect(await hook(page, 'getFiles')).toEqual(NO_FILES);
        await expect(page.locator('#status-vocal')).toHaveText('No audio loaded');
        await expect(page).toHaveURL(/\/seesong\/\?set=meet-the-fruits$/);

        // The pictures are reachable now: a reload tries again, and the set opens.
        await page.unroute('**/*.jpg');
        await page.reload();
        await hooksReady(page);
        await resultReady(page);
        expect((await hook(page, 'getView')).title).toBe('Meet the fruits');
        await expect(page).toHaveURL(/\/seesong\/$/);
    });

    test('a project the person starts while a set is being made is the one that opens, and the set says nothing', async ({ page }) => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        await page.route('**/*.jpg', async (route) => { await gate; await route.continue(); });
        await page.goto(`${APP_PATH}?set=meet-the-fruits`);
        await hooksReady(page);
        await expect(page.locator('#loading-view')).toBeVisible();
        // The loading view covers the buttons, so this is what a shortcut or a quick hand would do.
        await page.evaluate(() => (document.getElementById('btn-create-board') as HTMLElement).click());
        await expect.poll(async () => (await hook(page, 'getView')).mode).toBe('board');
        release();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(1500);         // the set is made and refused its place, which takes about a tenth of a second
        const view = await hook(page, 'getView');
        expect(view.mode, 'the blank board the person asked for later is open').toBe('board');
        expect(view.title).not.toBe('Meet the fruits');
        expect(await hook(page, 'getFiles'), 'the set left no track behind').toEqual(NO_FILES);
        await expect(page.locator('#error-box')).toBeHidden();
    });

    test('a set the loader refuses puts the open project, its files and the Upload view back exactly as they were', async ({ page }) => {
        await buildProject(page, 'micro');
        const before = { files: await hook(page, 'getFiles'), timings: await hook(page, 'getTimings'), pages: await hook(page, 'getPages'), view: await hook(page, 'getView') };
        const vocal = await page.locator('#status-vocal').textContent();
        const backing = await page.locator('#status-backing').textContent();
        expect(before.files.vocal).not.toBeNull();

        const result = await hook(page, 'openBuiltInSet', { app: 'See Song', songTitle: 'not a project' }, { full: 'x-full.wav', backing: 'x-backing.wav' });
        expect(result.ok).toBe(false);
        expect((result as { message: string }).message).toMatch(/could not be opened/);
        expect(await hook(page, 'getFiles')).toEqual(before.files);
        expect(await hook(page, 'getTimings')).toEqual(before.timings);
        expect(await hook(page, 'getPages')).toEqual(before.pages);
        expect(await hook(page, 'getView')).toEqual(before.view);
        expect(await page.locator('#status-vocal').textContent()).toBe(vocal);
        expect(await page.locator('#status-backing').textContent()).toBe(backing);
    });
});

test.describe('a Rhythm set is an ordinary project @rhythm', () => {
    test.use({ viewport: COMPUTER });

    test('saved, it is what compile made, and loading that file and saving again changes nothing', async ({ page }) => {
        const info = findSet('meet-the-fruits')!;
        await openSetPage(page, info.id);
        const first = await saveProject(page);
        expect(sameProject(first.json, made(info).project), 'what Save writes is the project the set was made as').toBe(true);

        const messages = await loadAndWait(page, first.buffer.toString('utf8'), { name: 'meet-the-fruits.json' });
        expect(messages.at(-1)).toContain('loaded successfully');
        const second = await saveProject(page);
        expect(sameProject(second.json, first.json), 'save, load, save').toBe(true);
    });

    for (const info of RHYTHM_SETS) {
        test(`${info.title}: Full and Backing videos export, each with its own track in step with the pictures`, async ({ page }) => {
            test.setTimeout(300_000);
            await openSetPage(page, info.id);
            await setExportSize(page, 720);
            const sched = schedule(info.definition);
            const song = await songSec(page);
            expect(song, 'the video runs a second and a half past the last card, or as long as the tracks').toBeCloseTo(Math.max(made(info).seconds, sched.endsAt + 1.5), 6);

            const third = sched.events[2], fourth = sched.events[3];
            const mid = Math.round(((third.start + third.end) / 2) * FPS);
            const change = Math.round(fourth.start * FPS);
            const png = await hook(page, 'exportFrameAt', 'single', mid / FPS, 720);
            const before = await hook(page, 'exportFrameAt', 'single', (change - 1) / FPS, 720);
            const after = await hook(page, 'exportFrameAt', 'single', (change + 1) / FPS, 720);
            expect(before, 'the frames either side of a change differ').not.toBe(after);

            const sets = made(info);
            for (const track of ['full', 'backing'] as const) {
                const what = `${info.id} ${track}`;
                const file = await exportFile(page, track === 'full' ? '#download-full-mix' : '#download-backing', { path: 'fast', timeoutSec: 180 });
                expect(file.name).toBe(`${fileBase(info.title)}_${track}.webm`);
                const a = await analyseVideo(page, file.buffer, [
                    { frame: mid, png }, { frame: change - 1, png: before }, { frame: change - 1, png: after },
                    { frame: change + 1, png: after }, { frame: change + 1, png: before },
                ], { source: Buffer.from(sets[track]) });
                expect(a.video).toMatchObject({ codec: 'V_VP9', width: 1280, height: 720 });
                expect(Math.abs(a.video.frames - frameCount(song)), `${what}: frames`).toBeLessThanOrEqual(1);
                expect(a.firstFrame.lumaStd, `${what}: first frame is not blank`).toBeGreaterThan(2);
                expect(a.lastFrame.lumaStd, `${what}: last frame is not blank`).toBeGreaterThan(2);
                expect(a.psnr[0], `${what}: the middle of card 3 is what exportFrameAt draws`).toBeGreaterThanOrEqual(30);
                expect(a.psnr[1] - a.psnr[2], `${what}: card 3 shows until the change`).toBeGreaterThan(3);
                expect(a.psnr[3] - a.psnr[4], `${what}: card 4 shows from the change`).toBeGreaterThan(3);
                expect(a.audio?.codec, `${what}: audio track`).toBe('A_OPUS');
                const lag = a.sourceLag!;
                test.info().annotations.push({ type: 'audio lag', description: `${what}: ${lag.sec * 1000} ms, correlation ${lag.corr}, next best ${lag.runnerUp}` });
                // Measured here: +1 ms, a correlation of 0.98, and 0.85 to 0.87 at the best lag 2 ms or more away. A click is short,
                // so its loudness peak is narrow and a lag 2 ms off still matches well: the peak is clear, but by less (0.12 to 0.13)
                // than for the songs in export.spec.ts (0.15 and more), which is why the bound here is lower.
                expect(lag.corr, `${what}: the audio follows its track`).toBeGreaterThan(0.9);
                expect(lag.corr - lag.runnerUp, `${what}: a clear peak (${lag.corr} against ${lag.runnerUp})`).toBeGreaterThan(0.08);
                expect(Math.abs(lag.sec), `${what}: audio lag against its track, ${lag.sec * 1000} ms`).toBeLessThanOrEqual(0.005);
                expect(Math.abs(a.pcm!.duration - song), `${what}: audio length`).toBeLessThanOrEqual(1 / FPS);
                expect(a.pcm!.peak, `${what}: audio is not silent`).toBeGreaterThan(0.05);
                matchPcm(`rhythm:${info.id}`, track, a.pcm);
            }
        });
    }
});

const MODES = Object.keys(MODE_VALUES) as PresentationMode[];

/**
 * How wide and how tall the white inside of the biggest card's frame is in a picture, in its pixels. The card is a white
 * rounded frame on a lavender plate; the page and the plate are never as white as the inside of a frame (the page is
 * #f0f8ff, the plate lavender), so the biggest white region is the inside of the biggest card, whichever mode drew it.
 * Its bounding box is as wide and as tall as the drawn card is.
 */
async function biggestCard(page: Page, dataUrl: string): Promise<{ w: number; h: number }> {
    return page.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const g = canvas.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const { data, width, height } = g.getImageData(0, 0, canvas.width, canvas.height);
        const white = new Uint8Array(width * height);
        for (let i = 0; i < width * height; i++) white[i] = data[i * 4] >= 246 && data[i * 4 + 1] >= 246 && data[i * 4 + 2] >= 246 ? 1 : 0;
        const seen = new Uint8Array(width * height);
        const stack: number[] = [];
        let best = { area: 0, w: 0, h: 0 };
        for (let start = 0; start < width * height; start++) {
            if (!white[start] || seen[start]) continue;
            let area = 0, x0 = width, x1 = 0, y0 = height, y1 = 0;
            stack.push(start);
            seen[start] = 1;
            while (stack.length) {
                const p = stack.pop()!;
                const x = p % width, y = (p / width) | 0;
                area++;
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
                const next = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1];
                for (const q of next) if (q >= 0 && white[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
            }
            if (area > best.area) best = { area, w: x1 - x0 + 1, h: y1 - y0 + 1 };
        }
        return { w: best.w, h: best.h };
    }, dataUrl);
}

/** Within 1% of square, or one pixel (a small card is a hundred pixels, where one pixel is 1%). */
const isSquare = ({ w, h }: { w: number; h: number }) => w > 20 && Math.abs(w - h) <= Math.max(1, 0.01 * Math.max(w, h));

test.describe('the cards are never stretched @rhythm', () => {
    test.use({ viewport: COMPUTER });

    test('in every one of the six presentation modes the biggest card is drawn square', async ({ page }) => {
        const info = findSet('meet-the-fruits')!;
        await openSetPage(page, info.id);
        // The settings start shut, as a person finds them, and the mode buttons are inside them.
        await revealSettings(page);
        const fourth = schedule(info.definition).events[3];
        const t = (fourth.start + fourth.end) / 2;
        const seen: Record<string, { w: number; h: number }> = {};
        for (const mode of MODES) {
            await setMode(page, mode);
            seen[mode] = await biggestCard(page, await hook(page, 'exportFrameAt', 'single', t, 720));
        }
        for (const mode of MODES) expect(isSquare(seen[mode]), `${mode}: the card is ${seen[mode].w} x ${seen[mode].h}`).toBe(true);
        // The cards are drawn at quite different sizes from mode to mode, so the measure is not just reading the frame.
        expect(seen.spotlight.w).toBeGreaterThan(seen.phraseLine.w * 2);
    });

    test('the measure does see a stretched card: the same set with its tiles made wider than tall', async ({ page }) => {
        const info = findSet('meet-the-fruits')!;
        const stretched = JSON.parse(JSON.stringify(made(info).project));
        for (const symbol of stretched.pages[0].symbols) symbol.height = Math.round(symbol.width / 1.5);
        stretched.pages[0].height = stretched.pages[0].symbols[0].height + 80;
        await page.goto(APP_PATH);
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await loadAndWait(page, JSON.stringify(stretched), { name: 'stretched.json' });
        await resultReady(page);
        const fourth = schedule(info.definition).events[3];
        const shape = await biggestCard(page, await hook(page, 'exportFrameAt', 'single', (fourth.start + fourth.end) / 2, 720));
        expect(isSquare(shape), `a 3:2 tile draws its card ${shape.w} x ${shape.h}: not square`).toBe(false);
        expect(shape.w / shape.h).toBeGreaterThan(1.3);
    });
});

/** After a click or a key that leaves the menu for the app: wait for the app's page, and for the set to open in it. */
async function setOpenedFromMenu(page: Page): Promise<void> {
    await page.waitForURL(/\/seesong\/$/);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await resultReady(page);
}

async function openMenu(page: Page, hash = ''): Promise<void> {
    await page.goto(`/?menu${hash}`);
    await expect(page.locator('h1:visible')).toBeVisible();
}

test.describe('the Rhythm page lists the sets @rhythm', () => {
    test.use({ viewport: COMPUTER });

    test('a labelled list of links, each named by its set and described by its line and its length', async ({ page }) => {
        await openMenu(page, '#rhythm');
        const list = page.getByRole('list', { name: 'Rhythm sets' });
        await expect(list.getByRole('link')).toHaveCount(RHYTHM_SETS.length);
        for (const info of RHYTHM_SETS) {
            const link = list.getByRole('link', { name: info.title, exact: true });
            await expect(link, info.title).toHaveAttribute('href', setHref(info));
            await expect(link, info.title).toHaveAccessibleDescription(`${info.about} ${info.version} · ${Math.round(schedule(info.definition).endsAt)} seconds`);
        }
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm');
        await expect(page.locator('.view:not([hidden]) .how')).toContainText('Full video');
        await expect(page.locator('.view:not([hidden]) .how')).toContainText('Backing video');
    });

    test('each link opens its set in the app, and the browser\'s Back returns to the list', async ({ page }) => {
        const info = RHYTHM_SETS[1];
        await openMenu(page, '#rhythm');
        await page.getByRole('link', { name: info.title, exact: true }).click();
        await setOpenedFromMenu(page);
        await expect(page).toHaveURL(/\/seesong\/$/);
        expect((await hook(page, 'getView')).title).toBe(info.title);
        await page.goBack();
        await expect(page).toHaveURL(/\?menu#rhythm$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm');
    });

    test('is reached and used with the keyboard alone, with a visible focus', async ({ page }) => {
        await openMenu(page, '#rhythm');
        await page.keyboard.press('Tab');
        const names: string[] = [];
        for (let i = 0; i < RHYTHM_SETS.length + 2; i++) {
            names.push(await page.evaluate(() => (document.activeElement as HTMLElement).textContent!.trim().split('\n')[0].trim()));
            if (i < RHYTHM_SETS.length + 1) await page.keyboard.press('Tab');
        }
        expect(names.slice(0, RHYTHM_SETS.length)).toEqual(RHYTHM_SETS.map((s) => s.title));
        expect(names[RHYTHM_SETS.length]).toBe('Make your own board');
        expect(names[RHYTHM_SETS.length + 1]).toBe('Back to the menu');

        await page.getByRole('link', { name: RHYTHM_SETS[0].title, exact: true }).focus();
        const ring = await page.getByRole('link', { name: RHYTHM_SETS[0].title, exact: true }).evaluate((el) => {
            const s = getComputedStyle(el);
            return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), colour: s.outlineColor };
        });
        expect(ring.style).toBe('solid');
        expect(ring.width).toBeGreaterThanOrEqual(3);
        await page.keyboard.press('Enter');
        await setOpenedFromMenu(page);
        expect((await hook(page, 'getView')).title).toBe(RHYTHM_SETS[0].title);
    });

    for (const [name, setUp] of [
        ['by default', async (_page: Page) => undefined],
        ['the computer asks for light', (page: Page) => page.emulateMedia({ colorScheme: 'light' })],
        ['the computer asks for more contrast', (page: Page) => page.emulateMedia({ contrast: 'more' })],
    ] as const) {
        test(`${name}: every word on a set card, at rest and under the pointer, and the lines above them, read at 4.5:1`, async ({ page }) => {
            await setUp(page);
            // No fade, so the plate under the pointer is its hovered colour when it is read, not part way there.
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await openMenu(page, '#rhythm');
            const read = (selector: string, property: 'color' | 'backgroundColor') =>
                page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p as 'color'], property);
            const ground = parseColour(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
            for (const selector of ['.how', '.lead']) expect(contrastRatio(parseColour(await read(`.view:not([hidden]) ${selector}`, 'color')), ground), `${selector} against the page`).toBeGreaterThanOrEqual(4.5);
            const first = page.getByRole('link', { name: RHYTHM_SETS[0].title, exact: true });
            for (const state of ['at rest', 'under the pointer']) {
                if (state !== 'at rest') await first.hover();
                const plate = parseColour(await first.evaluate((el) => getComputedStyle(el).backgroundColor));
                for (const part of ['.set-title', '.set-about', '.set-meta']) {
                    const ratio = contrastRatio(parseColour(await first.locator(part).evaluate((el) => getComputedStyle(el).color)), plate);
                    expect(ratio, `${name}, ${state}: ${part} against its card`).toBeGreaterThanOrEqual(4.5);
                }
            }
        });
    }

    test('forced colours: a set card is edged in the text colour, 3 px at every width, with the highlight colour under the pointer', async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
        await openMenu(page, '#rhythm');
        const first = page.getByRole('link', { name: RHYTHM_SETS[0].title, exact: true });
        const edge = () => first.evaluate((el) => { const st = getComputedStyle(el); return { width: parseFloat(st.borderTopWidth), style: st.borderTopStyle, colour: st.borderTopColor }; });
        const system = (name: string) => page.evaluate((n) => {
            const probe = document.createElement('i');
            probe.style.color = n;
            document.body.append(probe);
            const colour = getComputedStyle(probe).color;
            probe.remove();
            return colour;
        }, name);
        for (const size of [COMPUTER, PHONE]) {
            await page.setViewportSize(size);
            await first.scrollIntoViewIfNeeded();
            const rest = await edge();
            expect(rest, `${size.width} px: edged`).toEqual({ width: 3, style: 'solid', colour: await system('CanvasText') });
            await first.hover();
            expect((await edge()).colour, `${size.width} px: the highlight colour under the pointer`).toBe(await system('Highlight'));
            await page.mouse.move(0, 0);
        }
    });

    test('reduced motion: a set card fades on a hover, and does not when the computer asks for less motion', async ({ page }) => {
        const duration = () => page.getByRole('link', { name: RHYTHM_SETS[0].title, exact: true }).evaluate((el) => getComputedStyle(el).transitionDuration);
        await openMenu(page, '#rhythm');
        expect(await duration(), 'with no preference there is a short fade').toMatch(/^0\.15s(?:, 0\.15s)*$/);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect(await duration(), 'asked for less motion').toMatch(/^0s(?:, 0s)*$/);
    });

    test('a set card is a target of at least 44 px, and the list does not scroll sideways at 320 px', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await openMenu(page, '#rhythm');
        for (const info of RHYTHM_SETS) {
            const box = (await page.getByRole('link', { name: info.title, exact: true }).boundingBox())!;
            expect(box.height, `${info.title}: height`).toBeGreaterThanOrEqual(44);
            expect(box.x, `${info.title}: inside the page on the left`).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width, `${info.title}: inside the page on the right`).toBeLessThanOrEqual(320);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll').toBe(true);
    });

    test('on a phone the cards are one column and every set can be reached by scrolling', async ({ page }) => {
        await page.setViewportSize(PHONE);
        await openMenu(page, '#rhythm');
        const last = page.getByRole('link', { name: RHYTHM_SETS[RHYTHM_SETS.length - 1].title, exact: true });
        await last.scrollIntoViewIfNeeded();
        await expect(last).toBeInViewport();
        const first = (await page.getByRole('link', { name: RHYTHM_SETS[0].title, exact: true }).boundingBox())!;
        const lastBox = (await last.boundingBox())!;
        expect(Math.abs(first.x - lastBox.x), 'one column').toBeLessThan(1);
    });
});
