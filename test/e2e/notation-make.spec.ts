// Notation's Create: the tune is written on the stave (src/workspace/stave-maker.ts, the owner's third mock-up, approved on
// 20 December 2026). Each beat is a small dashed box; the blue box is where the next note goes. The pitch keys write,
// Rest writes a rest, ◀ ▶ move the blue box. A note's length is chosen before its pitch, from the four notes over the
// pitch keys (crotchet, minim, dotted minim, semibreve); it, Time, Key, Bell colours and "Show the pitch" are on the
// panel, and each change to the tune is one step of Undo. Make my video lights the box of each beat in turn, on the sheet,
// and the tune is kept with the project as it is written, so it opens on the stave again.
//
// What each key, button and click does to the tune is tested without a browser in test/unit/stave-editor.test.ts, the
// drawing in test/unit/stave-page.test.ts, and the timing in test/unit/compile-stave.test.ts. These tests are the page:
// the controls, the board's canvas, the pointer and the keys, the video made, and what is said.

import fs from 'node:fs';
import path from 'node:path';
import type { Dialog, Locator, Page } from '@playwright/test';
import { captureDownload, hook, openApp, openFile, pngSize, saveAll, undoInfo, untilOpened } from './support/app';
import { ROOT } from './support/fixtures';
import { holdDecodes, loudestNote, openAudio, setAudio } from './support/audio';
import { contrastRatio, parseColour, type Rgba } from './support/colour';
import { revealSettings } from './support/settings';
import { setMode } from './characterisation/c10-11-helpers';
import { setExportSize } from './support/exports';
import { expectA4Sheet, readPapers } from './support/pdf';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { differences } from '../../src/project';
import { BELL_COLOURS, STAVE_KEYS, STAVE_PAGE, bellColourOf, boxOf, layoutOf, staveTop, stepY, type Rect, type StaveLayout, type StaveTune } from '../../src/notation/stave-board';
import { NOTE } from '../../src/notation/stave-page';
import { stavePlaces } from '../../src/teach/compile-stave';
import { compileBoard } from '../../src/teach/compile-board';
import { chooseSheet } from './support/stave';
import { expect, test } from './support/test';

const NOTATION = '/resource-creator-notation/';
const C_MAJOR = STAVE_KEYS[0], G_MAJOR = STAVE_KEYS[1];
/** The lines and spaces of the stave, in half-spaces up from the bottom line (E): middle C to the C above. */
const C4 = -2, F4 = 1, G4 = 2, A4 = 3, C5 = 5;
const IN_C = layoutOf(4, C_MAJOR);

const keys = (page: Page) => page.locator('#stave-keys');
/** A pitch key by the name it is read out by: "C" to "B", "High C", "F sharp" in G. */
const pitchKey = (page: Page, name: string) => keys(page).getByRole('button', { name, exact: true });
/** The notes over the pitch keys, one for each length a note can be, by the name each is given. */
const NOTE_LENGTHS = ['Crotchet, 1 beat', 'Minim, 2 beats', 'Dotted minim, 3 beats', 'Semibreve, 4 beats'] as const;
const lengths = (page: Page) => page.getByRole('radiogroup', { name: 'Note length' });
/** The note of `beats` beats (1 to 4), chosen before its pitch. */
const noteLength = (page: Page, beats: number) => lengths(page).getByRole('radio', { name: NOTE_LENGTHS[beats - 1], exact: true });
const said = (page: Page) => page.locator('#stave-said');
/** Why a press on one of the tiles came to nothing: under the tiles, beside the one that was pressed. */
const refused = (page: Page) => page.locator('#stave-refused');
const stave = (page: Page) => page.locator('#stave-board');
const back = (page: Page) => page.getByRole('button', { name: 'Move the blue box back a beat' });
const on = (page: Page) => page.getByRole('button', { name: 'Move the blue box on a beat' });
/** The board as a screen reader hears it: where the blue box is and what it holds. */
const blueBox = (page: Page, where: string) => expect(stave(page)).toHaveAttribute('aria-label', `Stave. The blue box: ${where}`);

async function startMaking(page: Page): Promise<void> {
    await page.goto(NOTATION);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(page.locator('#stave-maker')).toBeVisible();
    await expect(keys(page).getByRole('button')).toHaveCount(8);
}

async function makeVideo(page: Page): Promise<void> {
    await page.locator('#btn-stave-video').click();
    await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
}

/** Back from the video to the stave. */
async function backToStave(page: Page): Promise<void> {
    await page.locator('#back-to-sync-from-result').click();
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    await expect(page.locator('#stave-maker')).toBeVisible();
}

const timings = async (page: Page) => (await hook(page, 'getTimings')).map((t: { start: number; end: number }) => [t.start, t.end]);

/** The board's music as the project keeps it now, or undefined for none. */
async function boardMusic(page: Page): Promise<any> {
    return ((await hook(page, 'getSources')).origin as any).resources?.find((r: { id: string }) => r.id === 'board');
}
const eventsOf = (music: any): (number | null)[][] => music.definition.events.map((e: { degree: number | null; beats: number }) => [e.degree, e.beats]);
/** A crotchet rest as the board's music keeps it: a rest left in a bar, or one that fills the last bar. */
const REST = { degree: null, octave: 0, beats: 1 };

/** The middle of the head of a note in box `index`, on line or space `step`, in the page's pixels. */
function headAt(index: number, step: number, layout: StaveLayout = IN_C): { x: number; y: number } {
    const b = boxOf(layout, index);
    return { x: b.rect.x + b.rect.width / 2, y: stepY(staveTop(b.line), step) };
}

/** Where the pitch under the note in box `index` is written, in the page's pixels: below the box, above the next line. */
function nameArea(index: number, layout: StaveLayout = IN_C): Rect {
    const b = boxOf(layout, index), s = STAVE_PAGE.space;
    return { x: b.rect.x, y: staveTop(b.line) + 6.2 * s, width: b.rect.width, height: 1.5 * s };
}

/** Where a point of the board's page is on the screen, read once the board has stopped moving. The view slides up
 *  10 px as it is shown (fadeIn, 0.3 s); a point read during the slide is off by up to that much by the time the
 *  pointer arrives, and half a step of the stave is 4.5 px on screen, so a click meant for A wrote G. */
async function onScreen(page: Page, p: { x: number; y: number }): Promise<{ x: number; y: number }> {
    await page.locator('#stave-canvas').evaluate((c) => {
        const running: Animation[] = [];
        for (let el: Element | null = c; el; el = el.parentElement) running.push(...el.getAnimations());
        return Promise.all(running.filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => undefined)));
    });
    const r = (await page.locator('#stave-canvas').boundingBox())!;
    return { x: r.x + (p.x / STAVE_PAGE.width) * r.width, y: r.y + (p.y / STAVE_PAGE.height) * r.height };
}

/** The mean colour of the board as drawn on screen around a point of its page, `r` page pixels either side. */
function boardColour(page: Page, p: { x: number; y: number }, r = 1.5): Promise<number[]> {
    return page.evaluate(([x, y, r, w]) => {
        const c = document.getElementById('stave-canvas') as HTMLCanvasElement;
        const k = c.width / w;
        const n = Math.max(1, Math.round(2 * r * k));
        const d = c.getContext('2d')!.getImageData(Math.round((x - r) * k), Math.round((y - r) * k), n, n).data;
        const sum = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) sum[j] += d[i + j];
        return sum.map((v) => v / (d.length / 4));
    }, [p.x, p.y, r, STAVE_PAGE.width] as const);
}

/** The share of dark pixels in a part of the board as drawn on screen (page pixels). */
function boardInk(page: Page, rect: Rect): Promise<number> {
    return page.evaluate(([x, y, width, height, w]) => {
        const c = document.getElementById('stave-canvas') as HTMLCanvasElement;
        const k = c.width / w;
        const d = c.getContext('2d')!.getImageData(Math.round(x * k), Math.round(y * k), Math.round(width * k), Math.round(height * k)).data;
        let dark = 0;
        for (let i = 0; i < d.length; i += 4) if ((d[i] + d[i + 1] + d[i + 2]) / 3 < 110) dark++;
        return dark / (d.length / 4);
    }, [rect.x, rect.y, rect.width, rect.height, STAVE_PAGE.width] as const);
}

/** The share of dark pixels in a part of a picture (its own pixels). */
function pictureInk(page: Page, src: string, rect: Rect): Promise<number> {
    return page.evaluate(async ([src, x, y, width, height]) => {
        const im = new Image(); im.src = src; await im.decode();
        const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
        const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0);
        const d = ctx.getImageData(x, y, Math.min(width, im.naturalWidth - x), height).data;
        let dark = 0;
        for (let i = 0; i < d.length; i += 4) if ((d[i] + d[i + 1] + d[i + 2]) / 3 < 110) dark++;
        return dark / (d.length / 4);
    }, [src, rect.x, rect.y, rect.width, rect.height] as const);
}

/**
 * The pixels of one colour in the video's frame at time t (the preview's size): how many, and their middle. The lit box
 * is its colour multiplied onto the white page, so its pixels are that colour exactly.
 */
async function litAt(page: Page, t: number, colour: readonly number[]): Promise<{ n: number; x: number }> {
    const png = await hook(page, 'frameAtSize', t, 360);
    return page.evaluate(async ([src, colour]) => {
        const im = new Image(); im.src = src; await im.decode();
        const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
        const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let n = 0, sx = 0;
        for (let i = 0; i < d.length; i += 4) {
            if (Math.abs(d[i] - colour[0]) <= 4 && Math.abs(d[i + 1] - colour[1]) <= 4 && Math.abs(d[i + 2] - colour[2]) <= 4) { n++; sx += (i / 4) % c.width; }
        }
        return { n, x: n ? sx / n : -1 };
    }, [png, colour] as const);
}

/** A colour on the board, within a little of `hex` in each channel (the head's middle is its fill, whatever the edge). */
function expectColour(actual: number[], hex: string, what: string): void {
    const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (let j = 0; j < 3; j++) expect(Math.abs(actual[j] - want[j]), `${what}: ${actual.map(Math.round).join(',')} is ${hex}`).toBeLessThanOrEqual(14);
}
const light = (c: number[]) => Math.min(...c);
const darkest = (c: number[]) => Math.max(...c);

/** Whether the page's own handling of a key typed now stopped the browser's (an arrow scrolling, say). */
async function prevented(page: Page, key: string): Promise<boolean> {
    await page.evaluate(() => {
        (window as any).__prevented = undefined;
        window.addEventListener('keydown', (e) => { (window as any).__prevented = e.defaultPrevented; }, { once: true });
    });
    await page.keyboard.press(key);
    return page.evaluate(() => (window as any).__prevented);
}

/** Whether box `index` is in sight in the board's frame, which scrolls when the page is taller than it. */
async function inView(page: Page, index: number): Promise<boolean> {
    const b = boxOf(IN_C, index);
    const top = await onScreen(page, { x: b.rect.x, y: b.rect.y });
    const bottom = await onScreen(page, { x: b.rect.x, y: b.rect.y + b.rect.height });
    const frame = (await stave(page).boundingBox())!;
    return top.y >= frame.y - 1 && bottom.y <= frame.y + frame.height + 1;
}

/** A PDF's pages (each is a /Type /Page object; the one /Type /Pages lists them). */
const pdfPages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-z])/g) ?? []).length;

/** An element's text colour, and the first background behind it that is not see-through. */
function colours(el: Locator): Promise<{ fg: string; bg: string }> {
    return el.evaluate((e) => {
        let n: Element | null = e;
        let bg = 'rgba(0, 0, 0, 0)';
        while (n && /rgba\(.*,\s*0\)$|transparent/.test(bg)) { bg = getComputedStyle(n).backgroundColor; n = n.parentElement; }
        return { fg: getComputedStyle(e).color, bg };
    });
}

test.describe('Notation Create: the tune written on the stave @notation-make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('opens on the stave: the eight pitch keys from C to high C, Rest, the arrows and the settings; no cards and no switch to other cards', async ({ page }) => {
        await startMaking(page);
        for (const gone of ['#resource-tray', '#define-canvas-container', '#make-controls']) await expect(page.locator(gone), `${gone} is not shown`).toBeHidden();
        await expect(page.getByRole('navigation', { name: 'Cards' })).toHaveCount(0);
        expect(await keys(page).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'High C']);
        expect(await keys(page).getByRole('button').allTextContents()).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'HighC']);
        // The four notes a note can be, over the pitch keys, each drawn with its beats under it: a crotchet chosen.
        await expect(lengths(page).getByRole('radio')).toHaveCount(4);
        for (const [i, name] of NOTE_LENGTHS.entries()) await expect(lengths(page).getByRole('radio').nth(i)).toHaveAccessibleName(name);
        await expect(lengths(page).getByRole('img'), 'each drawing is hidden from a screen reader').toHaveCount(0);
        expect(await lengths(page).locator('svg').evaluateAll((svgs) => svgs.map((s) => s.getAttribute('data-kind')))).toEqual(['crotchet', 'minim', 'dotted', 'semibreve']);
        expect(await lengths(page).locator('.stave-length-face').evaluateAll((fs) => fs.map((f) => [...f.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''))))
            .toEqual(['1 beat', '2 beats', '3 beats', '4 beats']);
        await expect(noteLength(page, 1)).toBeChecked();
        const over = (await lengths(page).boundingBox())!, under = (await keys(page).boundingBox())!;
        expect(over.y + over.height, 'the notes are over the pitch keys').toBeLessThanOrEqual(under.y);
        await expect(page.locator('#stave-time')).toHaveValue('4');
        expect(await page.locator('#stave-time option').allTextContents()).toEqual(['4/4', '3/4', '2/4']);
        await expect(page.locator('#stave-key')).toHaveValue('60');
        expect(await page.locator('#stave-key option').allTextContents()).toEqual(['C', 'G', 'D', 'F', 'B♭']);
        await expect(page.getByRole('switch', { name: 'Bell colours' })).not.toBeChecked();
        await expect(page.getByRole('checkbox', { name: 'Show the pitch' })).toBeChecked();
        // Time has the picture the Ensemble page has for the beats in a bar, and Bell colours shows what it does: do, mi
        // and sol, each head in its bell's colour. Both are decoration: the names are the words'.
        await expect(page.getByRole('combobox', { name: 'Time', exact: true })).toBeVisible();
        const time = page.locator('label[for="stave-time"] img');
        await expect(time).toHaveAttribute('src', /beats[^/]*\.png$/);
        await expect(time).toHaveAttribute('alt', '');
        expect(await time.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), 'it is there').toBe(true);
        const bells = page.locator('label[for="stave-colours"] #stave-bells');
        await expect(bells).toBeVisible();
        await expect(bells).toHaveAttribute('aria-hidden', 'true');
        const meant = await page.evaluate((cs) => cs.map((c) => { const s = document.createElement('span'); s.style.color = c; document.body.append(s); const read = getComputedStyle(s).color; s.remove(); return ['crotchet', read]; }), [0, 2, 4].map((i) => BELL_COLOURS[i]));
        expect(await bells.locator('svg').evaluateAll((ns) => ns.map((n) => [(n as SVGElement).dataset.kind, getComputedStyle(n.querySelector('path')!).fill]))).toEqual(meant);
        await blueBox(page, 'bar 1, beat 1: empty.');
        // Nothing on it names a note by a solfa syllable: a note on the stave is a pitch.
        expect(await page.locator('#stave-maker').innerText()).not.toMatch(/\b(do|re|mi|fa|sol|so|la|ti)\b/i);
        // An empty board makes no video: it says why, and stays.
        await page.locator('#btn-stave-video').click();
        await expect(refused(page)).toHaveText('Write a note on the stave first.');
        await expect(page.locator('#resource-live')).toContainText('Write a note on the stave first.');
        expect((await hook(page, 'getView')).view).toBe('define-symbols-view');
    });

    test('each of the four notes is drawn as the stave draws it: a crotchet\'s head filled, the others\' hollow, a stem on all but the semibreve, the dotted minim\'s dot', async ({ page }) => {
        await startMaking(page);
        // Each note's picture drawn by itself (ink where it is drawn), and looked at where its parts are, in stave spaces
        // from the middle of its head: the middle, the rim (along the head's length), halfway up the stem, and the dot.
        const at = (rx: number, tilt: number) => [0.85 * rx * Math.cos(tilt), 0.85 * rx * Math.sin(tilt)];
        const stemX = NOTE.head.rx * NOTE.stem.inset;
        const points = {
            middle: [0, 0], rim: at(NOTE.head.rx, NOTE.head.tilt), wideRim: at(NOTE.wide.rx, NOTE.wide.tilt),
            stem: [stemX, -NOTE.stem.length / 2], dot: [NOTE.head.rx + NOTE.dot.gap, 0],
        };
        const inked = await lengths(page).locator('svg').evaluateAll(async (svgs, pts) => {
            const out: Record<string, boolean>[] = [];
            for (const svg of svgs) {
                const [x0, y0, w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
                const k = 40;
                const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
                const img = new Image();
                img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
                await img.decode();
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                const ink = ([x, y]: number[]) => ctx.getImageData(Math.round((x - x0) * k), Math.round((y - y0) * k), 1, 1).data[3] > 128;
                out.push(Object.fromEntries(Object.entries(pts).map(([name, p]) => [name, ink(p)])));
            }
            return out;
        }, points);
        expect(inked.map((n) => n.middle), 'filled: the crotchet only').toEqual([true, false, false, false]);
        expect(inked.slice(0, 3).map((n) => n.rim), 'the rim of each head').toEqual([true, true, true]);
        expect(inked[3].wideRim, 'the rim of the semibreve\'s wider head').toBe(true);
        expect(inked.map((n) => n.stem), 'a stem on all but the semibreve').toEqual([true, true, true, false]);
        expect(inked.map((n) => n.dot), 'a dot on the dotted minim only').toEqual([false, false, true, false]);
    });

    test('a pitch key writes its note in the blue box and moves the box on; Rest writes a rest; ◀ ▶ move the box, so a note is changed by writing over it @smoke', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await expect(said(page)).toHaveText('C in bar 1, beat 1.');
        await blueBox(page, 'bar 1, beat 2: a rest.');
        await page.getByRole('button', { name: 'Rest' }).click();
        await expect(said(page)).toHaveText('Rest in bar 1, beat 2.');
        await pitchKey(page, 'High C').click();
        await expect(said(page)).toHaveText('High C in bar 1, beat 3.');
        expect(darkest(await boardColour(page, headAt(2, C5))), 'high C written in the third space').toBeLessThan(70);
        await back(page).click();
        await expect(said(page)).toHaveText('Bar 1, beat 3: high C.');
        await blueBox(page, 'bar 1, beat 3: high C.');
        await pitchKey(page, 'G').click();
        await expect(said(page)).toHaveText('G in bar 1, beat 3.');
        expect(light(await boardColour(page, headAt(2, C5))), 'high C written over').toBeGreaterThan(200);
        expect(darkest(await boardColour(page, headAt(2, G4))), 'G on the second line').toBeLessThan(70);
        await on(page).click();
        await expect(said(page)).toHaveText('Bar 2, beat 1: empty.');
        await on(page).click();
        await expect(said(page)).toHaveText('Bar 2, beat 2: empty.');
        await pitchKey(page, 'E').click();
        await expect(said(page)).toHaveText('E in bar 2, beat 2.');
        // The tune is kept with the project as it is written: the boxes left empty before a note are rests, and so are the
        // beats after the last note to the end of its bar.
        const music = await boardMusic(page);
        expect(music).toMatchObject({ id: 'board', kind: 'pitch', set: 'notation', stave: { colours: false, names: true } });
        expect(music.definition).toMatchObject({ tonic: 60, beatsPerBar: 4 });
        expect(eventsOf(music)).toEqual([[1, 1], [null, 1], [5, 1], [null, 1], [null, 1], [3, 1], [null, 1], [null, 1]]);
        expect(music.definition.events.map((e: { octave: number }) => e.octave).filter((o: number) => o !== 0), 'all in the octave from middle C').toEqual([]);
    });

    test('a bar is filled with rests once a note is written in it, grouped by its strong beats and fewer as notes fill it, and the bars after it stay empty', async ({ page }) => {
        await startMaking(page);
        /**
         * The rests drawn in bars 1 and 2, read from the board's pixels: a bar's whole-bar rest ("bar"), its block hung under
         * the fourth line in the middle of the bar, where nothing else is drawn; or else for each beat a crotchet rest
         * ("crotchet"), its tail in the space under the middle line of its box, a minim rest ("minim"), its block on that
         * line with nothing under it, or no rest (""). A note's head, stem and hold are not drawn there for C, D or E.
         */
        const restsDrawn = async () => {
            const s = STAVE_PAGE.space, top = staveTop(0), out: string[] = [];
            for (let bar = 0; bar < 2; bar++) {
                const first = boxOf(IN_C, 4 * bar).rect, last = boxOf(IN_C, 4 * bar + 3).rect, middle = (first.x + last.x + last.width) / 2;
                if (await boardInk(page, { x: middle - 0.4 * s, y: top + 1.15 * s, width: 0.8 * s, height: 0.25 * s }) > 0.5) {
                    out.push('bar');
                    continue;
                }
                for (let b = 0; b < 4; b++) {
                    const r = boxOf(IN_C, 4 * bar + b).rect, x = r.x + r.width / 2 - 0.5 * s;
                    const under = await boardInk(page, { x, y: top + 2.15 * s, width: s, height: 0.7 * s });
                    const on = await boardInk(page, { x, y: top + 1.6 * s, width: s, height: 0.25 * s });
                    out.push(under > 0.05 ? 'crotchet' : on > 0.5 ? 'minim' : '');
                }
            }
            return out;
        };
        const NONE = ['', '', '', ''];
        expect(await restsDrawn(), 'nothing written: no rests').toEqual([...NONE, ...NONE]);
        await pitchKey(page, 'C').click();
        await expect(said(page)).toHaveText('C in bar 1, beat 1.');
        expect(await restsDrawn(), 'a crotchet: a crotchet rest on beat 2 and a minim rest on beats 3 and 4, and bar 2 is empty').toEqual(['', 'crotchet', 'minim', '', ...NONE]);
        await blueBox(page, 'bar 1, beat 2: a rest.');
        await noteLength(page, 2).click();
        await pitchKey(page, 'D').click();
        await expect(said(page)).toHaveText('D, held 2 beats, in bar 1, beat 2.');
        expect(await restsDrawn(), 'a minim more: one crotchet rest left').toEqual(['', '', '', 'crotchet', ...NONE]);
        await noteLength(page, 1).click();
        await pitchKey(page, 'E').click();
        expect(await restsDrawn(), 'the bar full: no rests').toEqual([...NONE, ...NONE]);
        await blueBox(page, 'bar 2, beat 1: empty.');
        // A rest written first in a bar fills it as a note does: a whole-bar rest. Taking it back empties the bar again.
        await page.getByRole('button', { name: 'Rest' }).click();
        await expect(said(page)).toHaveText('Rest in bar 2, beat 1.');
        expect(await restsDrawn()).toEqual([...NONE, 'bar']);
        await blueBox(page, 'bar 2, beat 2: a rest.');
        await stave(page).focus();
        await page.keyboard.press('Delete');
        await expect(said(page)).toHaveText('Bar 2, beat 2 is a rest already.');
        await page.keyboard.press('Control+z');
        await expect(said(page)).toHaveText('Undone: Rest in bar 2, beat 1.');
        expect(await restsDrawn()).toEqual([...NONE, ...NONE]);
        await blueBox(page, 'bar 2, beat 1: empty.');
    });

    test('a note\'s length is chosen before its pitch, one of the four notes at a time: a held note fills its boxes; the video lights each of them for a beat and sounds the note for as long', async ({ page }) => {
        await startMaking(page);
        const chosen = () => lengths(page).getByRole('radio').evaluateAll((rs) => rs.map((r) => (r as HTMLInputElement).checked));
        // The note chosen is yellow and edged in ink, so it is not told by its colour alone; the others are lilac.
        const looks = () => lengths(page).locator('.stave-length-face').evaluateAll((fs) => fs.map((f) => {
            const c = getComputedStyle(f);
            return [c.backgroundColor, c.boxShadow !== 'none'];
        }));
        const LILAC = ['rgb(201, 196, 251)', false], YELLOW = ['rgb(255, 228, 94)', true];
        expect(await looks()).toEqual([YELLOW, LILAC, LILAC, LILAC]);
        await noteLength(page, 2).click();
        await expect(said(page)).toHaveText('Minim: each new note lasts 2 beats.');
        expect(await chosen(), 'one chosen at a time').toEqual([false, true, false, false]);
        expect(await looks()).toEqual([LILAC, YELLOW, LILAC, LILAC]);
        await pitchKey(page, 'E').click();
        await expect(said(page)).toHaveText('E, held 2 beats, in bar 1, beat 1.');
        await blueBox(page, 'bar 1, beat 3: a rest.');
        expect(await chosen(), 'the minim stays chosen for the next note').toEqual([false, true, false, false]);
        await noteLength(page, 1).click();
        await expect(said(page)).toHaveText('Crotchet: each new note lasts 1 beat.');
        await pitchKey(page, 'G').click();
        await expect(said(page)).toHaveText('G in bar 1, beat 3.');
        await noteLength(page, 3).click();
        await expect(said(page)).toHaveText('Dotted minim: each new note lasts 3 beats.');
        await pitchKey(page, 'High C').click();
        await expect(said(page)).toHaveText('High C, held 3 beats, in bar 1, beat 4.');
        // Choosing a length is not a change to the tune: Undo takes back the high C, and the dotted minim stays chosen.
        await page.locator('#btn-global-undo').click();
        await expect(said(page)).toHaveText('Undone: High C, held 3 beats, in bar 1, beat 4.');
        expect(eventsOf(await boardMusic(page))).toEqual([[3, 2], [5, 1], [null, 1]]);
        expect(await chosen()).toEqual([false, false, true, false]);
        await page.locator('#btn-global-redo').click();
        await expect(said(page)).toHaveText('Redone: High C, held 3 beats, in bar 1, beat 4.');
        await noteLength(page, 4).click();
        await expect(said(page)).toHaveText('Semibreve: each new note lasts 4 beats.');
        expect(await chosen()).toEqual([false, false, false, true]);
        await back(page).click();
        await expect(said(page)).toHaveText('Bar 2, beat 2: high C, held on.');
        const music = await boardMusic(page);
        expect(eventsOf(music)).toEqual([[3, 2], [5, 1], [1, 3], [null, 1], [null, 1]]);
        expect(music.definition.events[2].octave, 'high C is do an octave up').toBe(1);
        await makeVideo(page);
        await setAudio(page, { tempo: 60 });
        // 60 beats a minute after a four-beat count-in: a box a beat from 4 s, the notes' six and the two rests that fill bar 2.
        expect(await timings(page)).toEqual([[4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12]]);
        expect((await hook(page, 'getFiles')).vocal).toBe('my-board-full.wav');
        expect(await loudestNote(page, 4.05, 4.9), 'E from 4 s').toBe(64);
        expect(await loudestNote(page, 6.05, 6.9), 'G from 6 s').toBe(67);
        expect(await loudestNote(page, 7.05, 7.9), 'high C from 7 s').toBe(72);
    });

    test('the keys: C to B and Shift+C write, R a rest, ← → move the blue box, ↑ ↓ a note, Delete and Backspace take out, Home and End; not while a menu or a dialog has them', async ({ page }) => {
        await startMaking(page);
        await stave(page).focus();
        const type = async (key: string, text: string) => { await page.keyboard.press(key); await expect(said(page)).toHaveText(text); };
        await type('c', 'C in bar 1, beat 1.');
        await type('d', 'D in bar 1, beat 2.');
        await type('Shift+C', 'High C in bar 1, beat 3.');
        await type('r', 'Rest in bar 1, beat 4.');
        await type('ArrowLeft', 'Bar 1, beat 4: a rest.');
        await type('ArrowLeft', 'Bar 1, beat 3: high C.');
        await type('ArrowDown', 'High C moved down to B in bar 1, beat 3.');
        await type('ArrowUp', 'B moved up to high C in bar 1, beat 3.');
        await type('ArrowUp', 'High C is the highest note on the board.');
        await type('Delete', 'High C in bar 1, beat 3 taken out.');
        await type('End', 'Bar 2, beat 1: empty.');
        await type('Backspace', 'The rest in bar 1, beat 4 taken out.');
        await type('Home', 'Bar 1, beat 1: C.');
        await type('ArrowRight', 'Bar 1, beat 2: D.');
        // Ctrl, Cmd and Alt keys are the browser's: Ctrl+C copies, and writes no C.
        await page.keyboard.press('Control+c');
        // A key the board uses is its own (an arrow moves the blue box and does not scroll as well); one it does not use is left to the page.
        expect(await prevented(page, 'ArrowRight'), 'an arrow moves the blue box, and only that').toBe(true);
        await type('ArrowLeft', 'Bar 1, beat 2: D.');
        expect(await prevented(page, 'x'), 'x is not a pitch').toBe(false);
        // A control outside the stave keeps the keys typed on it.
        await page.locator('#btn-global-save').focus();
        await page.keyboard.press('e');
        const cd = [[1, 1], [2, 1], [null, 1], [null, 1]];
        expect(eventsOf(await boardMusic(page))).toEqual(cd);

        // A menu keeps its keys.
        await page.locator('#stave-time').focus();
        await page.keyboard.press('e');
        await page.keyboard.press('Delete');
        await expect(said(page)).toHaveText('Bar 1, beat 2: D.');
        expect(eventsOf(await boardMusic(page))).toEqual(cd);
        // A dialog over the page has the keys: nothing is written behind it.
        await page.evaluate(() => {
            const d = Object.assign(document.createElement('div'), { id: 'a-dialog', className: 'load-report-overlay' });
            d.style.display = 'block';
            document.body.append(d);
        });
        await stave(page).focus();
        await page.keyboard.press('e');
        expect(eventsOf(await boardMusic(page))).toEqual(cd);
        await page.evaluate(() => document.getElementById('a-dialog')!.remove());
        await type('e', 'E in bar 1, beat 2.');
        // With nothing focused, the keys still write.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await type('f', 'F in bar 1, beat 3.');
        expect(eventsOf(await boardMusic(page))).toEqual([[1, 1], [3, 1], [4, 1], [null, 1]]);
    });

    // The owner, 22 December 2026: "Scope destructive editing shortcuts to the editing surface; unrelated controls must
    // never alter the tune." The maker took its keys from anywhere inside it, so with the focus on Make my video,
    // Make a PDF or Practise a pitch key wrote a note and Delete took one out.
    test('the keys reach the tune only from the stave and its own controls: not from Make my video, Make a PDF, Practise, Use in Ensemble or a setting, and Delete and Backspace not from nowhere', async ({ page }) => {
        await startMaking(page);
        await stave(page).focus();
        for (const key of ['c', 'd', 'e']) await page.keyboard.press(key);
        const cde = [[1, 1], [2, 1], [3, 1], [null, 1]];
        expect(eventsOf(await boardMusic(page))).toEqual(cde);
        await expect(said(page)).toHaveText('E in bar 1, beat 3.');
        const unchanged = async (after: string) => {
            expect(eventsOf(await boardMusic(page)), `the tune ${after}`).toEqual(cde);
            await expect(said(page), `nothing said ${after}`).toHaveText('E in bar 1, beat 3.');
            await expect(noteLength(page, 1), `the note length ${after}`).toBeChecked();
        };

        // Every key the stave knows, typed on each control of the maker that is not the stave's: none is taken, and
        // nothing changes. (Enter and Space press the button itself, so they are not among them.)
        const KEYS = ['c', 'r', '2', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete', 'Backspace', 'Home', 'End', 'PageUp', 'PageDown'];
        for (const id of ['btn-stave-video', 'btn-stave-pdf', 'btn-stave-practise', 'btn-stave-ensemble']) {
            await page.locator(`#${id}`).focus();
            for (const key of KEYS) expect(await prevented(page, key), `${key} on #${id} is left to the page`).toBe(false);
            await page.keyboard.press('Shift+C');
            await unchanged(`after the keys on #${id}`);
        }

        // With the focus nowhere after a control that is not the stave's, Delete and Backspace take nothing out.
        const nowhere = () => page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); return document.activeElement === document.body; });
        expect(await nowhere()).toBe(true);
        for (const key of ['Delete', 'Backspace']) expect(await prevented(page, key), `${key} with the focus nowhere`).toBe(false);
        await unchanged('after Delete and Backspace with the focus nowhere');
        // A key that writes still writes from there, and the keys that take out follow it: the stave was the last thing used.
        await page.keyboard.press('f');
        await expect(said(page)).toHaveText('F in bar 1, beat 4.');
        expect(await page.evaluate(() => document.activeElement === document.body), 'the focus is not moved').toBe(true);
        await page.keyboard.press('Backspace');
        await expect(said(page)).toHaveText('F in bar 1, beat 4 taken out.');
        expect(eventsOf(await boardMusic(page))).toEqual(cde);
        // So do they after a key that only moves the blue box.
        await page.locator('#btn-stave-pdf').focus();
        expect(await nowhere()).toBe(true);
        expect(await prevented(page, 'Delete'), 'Delete after another control had the focus').toBe(false);
        await page.keyboard.press('ArrowLeft');
        await expect(said(page)).toHaveText('Bar 1, beat 3: E.');
        await page.keyboard.press('Delete');
        await expect(said(page)).toHaveText('E in bar 1, beat 3 taken out.');
        const cd = [[1, 1], [2, 1], [null, 1], [null, 1]];
        expect(eventsOf(await boardMusic(page))).toEqual(cd);
        // A press on the page that is not on the stave ends it: a stray Delete after that takes nothing.
        await page.mouse.click(4, 4);
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
        for (const key of ['Delete', 'Backspace']) expect(await prevented(page, key), `${key} after a press elsewhere`).toBe(false);
        expect(eventsOf(await boardMusic(page))).toEqual(cd);

        // A browser that does not give a button the focus when it is pressed (Safari on a Mac or an iPad) leaves it
        // nowhere. After one of the stave's own controls is pressed there, Backspace still takes out the note just
        // written, and the focus is not moved to do it; after a setting is pressed, it takes nothing. A pointer press
        // whose default is prevented stands for that browser.
        await page.evaluate(() => document.addEventListener('mousedown', (e) => { if ((e.target as Element).closest('button, input, label')) e.preventDefault(); }, true));
        await pitchKey(page, 'G').click();
        await expect(said(page)).toHaveText('G in bar 1, beat 3.');
        expect(await page.evaluate(() => document.activeElement === document.body), 'a pitch key pressed: the focus is nowhere, and is left there').toBe(true);
        await page.keyboard.press('Backspace');
        await expect(said(page)).toHaveText('G in bar 1, beat 3 taken out.');
        expect(eventsOf(await boardMusic(page))).toEqual(cd);
        await page.locator('#stave-names').click();
        await expect(page.locator('#stave-names')).not.toBeChecked();
        expect(await page.evaluate(() => document.activeElement === document.body), 'a setting pressed: the focus is nowhere').toBe(true);
        for (const key of ['Delete', 'Backspace']) expect(await prevented(page, key), `${key} after a setting was pressed`).toBe(false);
        expect(eventsOf(await boardMusic(page))).toEqual(cd);
    });

    test('a note\'s length by the keys: 1 2 3 4 choose it; Tab reaches the notes, the arrows move between them and the focus shows; a pitch typed there writes it @smoke', async ({ page, browserName }) => {
        await startMaking(page);
        const chosen = () => lengths(page).getByRole('radio').evaluateAll((rs) => rs.map((r) => (r as HTMLInputElement).checked));
        await stave(page).focus();
        const type = async (key: string, text: string) => { await page.keyboard.press(key); await expect(said(page)).toHaveText(text); };
        await type('2', 'Minim: each new note lasts 2 beats.');
        expect(await chosen()).toEqual([false, true, false, false]);
        await type('e', 'E, held 2 beats, in bar 1, beat 1.');
        await type('4', 'Semibreve: each new note lasts 4 beats.');
        await type('3', 'Dotted minim: each new note lasts 3 beats.');
        await type('1', 'Crotchet: each new note lasts 1 beat.');
        expect(await chosen()).toEqual([true, false, false, false]);
        await expect(stave(page), 'the board keeps the focus').toBeFocused();
        expect(await prevented(page, '3'), 'a length is the board\'s key').toBe(true);
        expect(await prevented(page, '5'), 'no note is 5 beats long: 5 is left to the page').toBe(false);
        expect(await prevented(page, '0')).toBe(false);
        expect(await chosen(), '5 and 0 choose nothing').toEqual([false, false, true, false]);
        // Tab from the board reaches the notes, at the one chosen, and its tile shows the focus. Firefox stops first on a
        // box that scrolls, so that the keyboard can scroll it: here the panel that holds the notes, where it is taller
        // than its room. The next Tab is then the notes. No other stop comes between the board and the notes.
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(() => { const at = document.activeElement as HTMLElement; return at.className || at.tagName; });
        expect(['stave-panel', 'INPUT'], `the first stop after the board (${stop})`).toContain(stop);
        if (stop === 'stave-panel') await page.keyboard.press('Tab');
        await expect(noteLength(page, 3)).toBeFocused();
        const ring = await lengths(page).locator('.stave-length-face').nth(2).evaluate((f) => {
            const c = getComputedStyle(f);
            return [c.outlineStyle, c.outlineWidth];
        });
        expect(ring, 'the focus is seen on the tile').toEqual(['solid', '3px']);
        expect(await lengths(page).locator('.stave-length-face').nth(1).evaluate((f) => getComputedStyle(f).outlineStyle), 'and not on the others').toBe('none');
        // The arrows choose between the notes, and do not move the blue box.
        await type('ArrowRight', 'Semibreve: each new note lasts 4 beats.');
        await expect(noteLength(page, 4)).toBeFocused();
        // The note the arrow reached shows the focus, and the one it left does not. (WebKit says a ring is due on the
        // note Tab reached and not on the next: the page's own note of the keyboard rings it there.)
        expect(await lengths(page).locator('.stave-length-face').evaluateAll((fs) => fs.map((f) => getComputedStyle(f).outlineStyle)), 'the focus is seen on the note the arrow reached').toEqual(['none', 'none', 'none', 'solid']);
        await type('ArrowLeft', 'Dotted minim: each new note lasts 3 beats.');
        await type('ArrowLeft', 'Minim: each new note lasts 2 beats.');
        await blueBox(page, 'bar 1, beat 3: a rest.');
        // A pitch typed on the notes writes it, at the length chosen; a number moves the choice, and the focus with it.
        await type('g', 'G, held 2 beats, in bar 1, beat 3.');
        await type('1', 'Crotchet: each new note lasts 1 beat.');
        await expect(noteLength(page, 1)).toBeFocused();
        await type('r', 'Rest in bar 2, beat 1.');
        await type('Home', 'Bar 1, beat 1: E, held 2 beats.');
        // Space only chooses the note it is on.
        await noteLength(page, 3).focus();
        await page.keyboard.press(' ');
        await expect(said(page)).toHaveText('Dotted minim: each new note lasts 3 beats.');
        // The rest written in bar 2 begins it, and three more fill it.
        expect(eventsOf(await boardMusic(page))).toEqual([[3, 2], [5, 2], [null, 1], [null, 1], [null, 1], [null, 1]]);
        // The page's own note of the keyboard, by which the arrow's note is ringed in WebKit, tried alone in the browser
        // that can be made to say no ring is due (resources.spec.ts says how): a note pressed with the pointer has the
        // focus, no ring and no note of the keyboard; a key the page hears and the browser does not brings both.
        if (browserName === 'chromium') {
            await noteLength(page, 2).check();
            const ringed = () => noteLength(page, 2).evaluate((el) => [document.documentElement.hasAttribute('data-keys'), el === document.activeElement, el.matches(':focus-visible'), getComputedStyle(el.nextElementSibling!).outlineStyle]);
            expect(await ringed(), 'pressed with the pointer').toEqual([false, true, false, 'none']);
            await page.evaluate(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); });
            expect(await ringed(), 'a key: the note, and the ring by it alone').toEqual([true, true, false, 'solid']);
            // In forced colours that ring is in the text colour, as the ring the browser asks for is.
            await page.emulateMedia({ forcedColors: 'active' });
            expect(await noteLength(page, 2).evaluate((el) => {
                const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'color: CanvasText' }));
                const text = getComputedStyle(probe).color;
                probe.remove();
                return getComputedStyle(el.nextElementSibling!).outlineColor === text;
            }), 'the ring in the text colour').toBe(true);
            await page.emulateMedia({ forcedColors: 'none' });
        }
    });

    // Windows' high-contrast themes come both ways round: dark words on a light page and light words on a dark one.
    for (const scheme of ['light', 'dark'] as const) {
        test(`forced colours (Windows' high contrast, the ${scheme} page): each note is edged in the text colour and the note chosen is filled with the highlight colour, its words seen on it`, async ({ page }) => {
            await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
            await startMaking(page);
            const system = (name: string) => page.evaluate((n) => {
                const probe = document.createElement('i');
                probe.style.color = n;
                document.body.append(probe);
                const colour = getComputedStyle(probe).color;
                probe.remove();
                return colour;
            }, name);
            const canvas = await system('Canvas');
            const text = await system('CanvasText');
            const highlight = await system('Highlight');
            const onHighlight = await system('HighlightText');
            expect(new Set([text, highlight, onHighlight]).size, 'the text, the highlight and its text are three colours').toBe(3);
            expect(text, 'and the text is not the page\'s colour').not.toBe(canvas);
            // Each tile: its edge, its ground, its words, the ink of its note and any shadow.
            const looks = () => lengths(page).locator('.stave-length-face').evaluateAll((faces) => faces.map((face) => {
                const c = getComputedStyle(face);
                return [`${c.borderTopWidth} ${c.borderTopStyle} ${c.borderTopColor}`, c.backgroundColor, c.color, getComputedStyle(face.querySelector('svg')!).fill, c.boxShadow];
            }));
            const plain = (await looks())[1];
            expect(plain[0], 'a note not chosen is edged in the text colour').toBe(`3px solid ${text}`);
            expect([plain[2], plain[3]], 'and its words and note are in the text colour').toEqual([text, text]);
            expect(plain[1], 'on the page\'s ground, not the highlight').not.toBe(highlight);
            const chosen = [`3px solid ${highlight}`, highlight, onHighlight, onHighlight, 'none'];
            expect(await looks(), 'the crotchet, chosen at first, with no colour but the system\'s').toEqual([chosen, plain, plain, plain]);
            await noteLength(page, 3).click();
            expect(await looks(), 'the dotted minim').toEqual([plain, plain, chosen, plain]);
            // What is seen, not only what is asked for: in forced colours the browser may paint a ground of its own (the
            // page's colour) behind words, and words in the highlight's text colour would be lost on it. So each tile's words
            // ("3 beats") are read from the screen: the colour most of their box is (the ground they are on) and how much of
            // it is in their own colour.
            const seen = async (n: number, words: string) => {
                const box = await lengths(page).locator('.stave-length-face').nth(n).evaluate((face) => {
                    const label = [...face.childNodes].find((c) => c.nodeType === Node.TEXT_NODE)!;
                    const range = document.createRange();
                    range.selectNodeContents(label);
                    const r = range.getBoundingClientRect();
                    return { x: r.x, y: r.y, width: r.width, height: r.height };
                });
                const png = (await page.screenshot({ clip: box, animations: 'disabled' })).toString('base64');
                return page.evaluate(async ([src, ink]) => {
                    const im = new Image(); im.src = src; await im.decode();
                    const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight);
                    const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0);
                    const d = ctx.getImageData(0, 0, c.width, c.height).data;
                    const [r, g, b] = ink.match(/\d+/g)!.map(Number);
                    const counts = new Map<string, number>();
                    let inked = 0;
                    for (let i = 0; i < d.length; i += 4) {
                        const key = `rgb(${d[i]}, ${d[i + 1]}, ${d[i + 2]})`;
                        counts.set(key, (counts.get(key) ?? 0) + 1);
                        if (Math.abs(d[i] - r) <= 24 && Math.abs(d[i + 1] - g) <= 24 && Math.abs(d[i + 2] - b) <= 24) inked++;
                    }
                    return { ground: [...counts].sort((x, y) => y[1] - x[1])[0][0], ink: inked / (d.length / 4) };
                }, [`data:image/png;base64,${png}`, words] as const);
            };
            // A ground the page shows is its colour laid over the page's own (Chromium's highlight is a little see-through).
            const laid = (css: string): Rgba => {
                const top = parseColour(css), under = parseColour(canvas);
                const mix = (a: number, z: number) => a * top.a + z * (1 - top.a);
                return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
            };
            const apart = (a: Rgba, z: Rgba) => Math.max(Math.abs(a.r - z.r), Math.abs(a.g - z.g), Math.abs(a.b - z.b));
            for (const [n, words, ground, what] of [[2, onHighlight, highlight, 'the note chosen'], [1, text, plain[1], 'a note not chosen']] as const) {
                const { ground: under, ink } = await seen(n, words);
                expect(apart(parseColour(under), laid(ground)), `the words of ${what} are on its own ground (${under} seen), not one the browser paints behind them`).toBeLessThanOrEqual(6);
                expect(ink, `and drawn in their colour (${words})`).toBeGreaterThan(0.03);
                expect(contrastRatio(parseColour(words), parseColour(under)), 'which stands out from it').toBeGreaterThanOrEqual(4.5);
            }
            // The focus ring, in the text colour.
            await stave(page).focus();
            await page.keyboard.press('Tab');
            await expect(noteLength(page, 3)).toBeFocused();
            const ring = await lengths(page).locator('.stave-length-face').nth(2).evaluate((face) => {
                const c = getComputedStyle(face);
                return `${c.outlineWidth} ${c.outlineStyle} ${c.outlineColor}`;
            });
            expect(ring, 'the focus is seen in forced colours').toBe(`3px solid ${text}`);
        });
    }

    test('a click on a line or space of a box writes that pitch there; before it, a see-through note and the pitch beside the pointer show what it would write', async ({ page }) => {
        await startMaking(page);
        const a = headAt(5, A4);  // bar 2, beat 2, in the second space
        expect(light(await boardColour(page, a)), 'an empty box').toBeGreaterThan(235);
        const at = await onScreen(page, a);
        await page.mouse.move(at.x, at.y);
        await expect(page.locator('#stave-tip')).toBeVisible();
        await expect(page.locator('#stave-tip')).toHaveText('A: click');
        await expect.poll(async () => darkest(await boardColour(page, a)), { message: 'a note is shown there' }).toBeLessThan(215);
        expect(light(await boardColour(page, a)), 'see-through: grey, not black').toBeGreaterThan(90);
        expect(await boardMusic(page), 'nothing written yet').toBeUndefined();
        await page.mouse.click(at.x, at.y);
        await expect(said(page)).toHaveText('A in bar 2, beat 2.');
        await blueBox(page, 'bar 2, beat 3: a rest.');
        expect(darkest(await boardColour(page, a)), 'written: black').toBeLessThan(70);
        expect(eventsOf(await boardMusic(page))).toEqual([[null, 1], [null, 1], [null, 1], [null, 1], [null, 1], [6, 1], [null, 1], [null, 1]]);
        // Off the board, the pitch beside the pointer goes.
        const panel = (await page.locator('.stave-panel').boundingBox())!;
        await page.mouse.move(panel.x + 10, panel.y + panel.height - 10);
        await expect(page.locator('#stave-tip')).toBeHidden();
    });

    test('Undo and Redo, on the app bar and as Ctrl+Z and Ctrl+Y, take back the stave\'s changes one at a time, its settings too, and leave the project\'s own history alone', async ({ page }) => {
        await startMaking(page);
        const depth = (await undoInfo(page)).depth;
        const undo = page.locator('#btn-global-undo'), redo = page.locator('#btn-global-redo');
        await expect(undo).toBeDisabled();
        await pitchKey(page, 'C').click();
        await pitchKey(page, 'D').click();
        await expect(undo).toBeEnabled();
        await expect(redo).toBeDisabled();
        await undo.click();
        await expect(said(page)).toHaveText('Undone: D in bar 1, beat 2.');
        await blueBox(page, 'bar 1, beat 2: a rest.');
        await stave(page).focus();
        await page.keyboard.press('Control+z');
        await expect(said(page)).toHaveText('Undone: C in bar 1, beat 1.');
        await expect(undo).toBeDisabled();
        await expect(redo).toBeEnabled();
        expect(await boardMusic(page), 'no note, no music').toBeUndefined();
        await page.keyboard.press('Control+y');
        await expect(said(page)).toHaveText('Redone: C in bar 1, beat 1.');
        await redo.click();
        await expect(said(page)).toHaveText('Redone: D in bar 1, beat 2.');
        await expect(redo).toBeDisabled();
        expect(eventsOf(await boardMusic(page))).toEqual([[1, 1], [2, 1], [null, 1], [null, 1]]);
        // A setting is a change too.
        await page.locator('#stave-key').selectOption('55');
        await expect(said(page)).toHaveText('Key of G: F sharp.');
        await undo.click();
        await expect(said(page)).toHaveText('Undone: Key of G: F sharp.');
        await expect(page.locator('#stave-key')).toHaveValue('60');
        await expect(pitchKey(page, 'F')).toHaveText('F');
        expect((await undoInfo(page)).depth, 'the project\'s own history is untouched').toBe(depth);
    });

    test('Key: the key signature\'s pitches are on the keys and in the sound (F sharp in G; B flat and E flat in B flat), and each note stays on its line or space', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await pitchKey(page, 'F').click();
        await page.locator('#stave-key').selectOption('55');
        await expect(said(page)).toHaveText('Key of G: F sharp.');
        expect(await keys(page).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['C', 'D', 'E', 'F sharp', 'G', 'A', 'B', 'High C']);
        await expect(pitchKey(page, 'F sharp')).toHaveText('F♯');
        await back(page).click();
        await expect(said(page)).toHaveText('Bar 1, beat 1: F sharp.');
        // Still in the first space, where it was written: so F sharp now, ti in G.
        expect(darkest(await boardColour(page, headAt(0, F4, layoutOf(4, G_MAJOR))))).toBeLessThan(70);
        expect((await boardMusic(page)).definition).toMatchObject({ tonic: 55, events: [{ degree: 7, octave: 0, beats: 1 }, REST, REST, REST] });
        await makeVideo(page);
        await openAudio(page);
        await expect(page.locator('#audio-key-field'), 'the key is the stave\'s').toBeHidden();
        await setAudio(page, { tempo: 60 });
        expect(await loudestNote(page, 4.05, 4.9), 'F sharp').toBe(66);

        await backToStave(page);
        await page.locator('#stave-key').selectOption('58');
        await expect(said(page)).toHaveText('Key of B flat: B flat and E flat.');
        await expect(pitchKey(page, 'B flat')).toHaveText('B♭');
        await expect(pitchKey(page, 'E flat')).toHaveText('E♭');
        await expect(pitchKey(page, 'F')).toHaveText('F');
        expect((await boardMusic(page)).definition).toMatchObject({ tonic: 58, events: [{ degree: 5, octave: 0, beats: 1 }, REST, REST, REST] });
        await makeVideo(page);
        expect(await loudestNote(page, 4.05, 4.9), 'F in B flat').toBe(65);
    });

    test('Bell colours: off at first; on, each note head and pitch key is its scale point\'s bell in the board\'s key (G red in G, teal in C), and the board keeps it', async ({ page }) => {
        await startMaking(page);
        await page.locator('#stave-key').selectOption('55');
        await pitchKey(page, 'G').click();
        const g = headAt(0, G4, layoutOf(4, G_MAJOR));
        expect(darkest(await boardColour(page, g)), 'black at first').toBeLessThan(70);
        await expect(keys(page)).not.toHaveClass(/is-coloured/);
        await page.getByRole('switch', { name: 'Bell colours' }).check();
        await expect(said(page)).toHaveText('Bell colours on: each note in its scale point\'s colour.');
        await expect(keys(page)).toHaveClass(/is-coloured/);
        const bells = await keys(page).getByRole('button').evaluateAll((bs) => bs.map((b) => (b as HTMLElement).style.getPropertyValue('--bell')));
        expect(bells).toEqual([-2, -1, 0, 1, 2, 3, 4, 5].map((step) => bellColourOf(step, G_MAJOR)));
        expect(bells[4], 'G is do in G: red').toBe('#f04e5d');
        expectColour(await boardColour(page, g), '#f04e5d', 'G in G');
        // The same note in C is sol: teal. A colour is a scale point, never a pitch.
        await page.locator('#stave-key').selectOption('60');
        expectColour(await boardColour(page, headAt(0, G4)), '#26b0a4', 'G in C');
        expect(bells[0], 'and the keys follow the key').not.toBe(await pitchKey(page, 'C').evaluate((b) => (b as HTMLElement).style.getPropertyValue('--bell')));
        const saved = await saveAnyway(page);
        expect(saved.resources[0]).toMatchObject({ set: 'notation', stave: { colours: true, names: true } });
        await page.getByRole('switch', { name: 'Bell colours' }).uncheck();
        await expect(said(page)).toHaveText('Bell colours off.');
        expect(darkest(await boardColour(page, headAt(0, G4))), 'black again').toBeLessThan(70);
        await expect(keys(page)).not.toHaveClass(/is-coloured/);
        await page.locator('#btn-global-undo').click();
        await expect(said(page)).toHaveText('Undone: Bell colours off.');
        await expect(page.getByRole('switch', { name: 'Bell colours' }), 'undone with it').toBeChecked();
        // The board saved with them opens with them.
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(saved), { name: 'colours.json' });
        await expect(page.getByRole('switch', { name: 'Bell colours' })).toBeChecked();
        await expect(keys(page)).toHaveClass(/is-coloured/);
        expectColour(await boardColour(page, headAt(0, G4)), '#26b0a4', 'G in C, opened again');
    });

    test('Time: 3/4 and 2/4 count their bars, and the count-in becomes whole bars of it on the Audio panel, which keeps it', async ({ page }) => {
        await startMaking(page);
        await page.locator('#stave-time').selectOption('3');
        await expect(said(page)).toHaveText('Time: 3 beats a bar.');
        await stave(page).focus();
        for (const text of ['C in bar 1, beat 1.', 'C in bar 1, beat 2.', 'C in bar 1, beat 3.', 'C in bar 2, beat 1.']) {
            await page.keyboard.press('c');
            await expect(said(page)).toHaveText(text);
        }
        expect((await boardMusic(page)).definition).toMatchObject({ beatsPerBar: 3, countIn: 3 });
        await makeVideo(page);
        await openAudio(page);
        await expect(page.locator('#audio-countin'), 'a bar of 3/4').toHaveValue('3');
        await setAudio(page, { tempo: 60 });
        await expect(page.locator('#audio-countin'), 'kept after a change on the panel').toHaveValue('3');
        // The fourth crotchet begins bar 2, and two rests fill it.
        expect(await timings(page)).toEqual([[3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9]]);

        await backToStave(page);
        await page.locator('#stave-time').selectOption('2');
        await expect(said(page)).toHaveText('Time: 2 beats a bar.');
        await blueBox(page, 'bar 3, beat 1: empty.');
        await expect(page.locator('#audio-countin'), 'two bars of 2/4').toHaveValue('4');
        await page.locator('#btn-global-undo').click();
        await expect(said(page)).toHaveText('Undone: Time: 2 beats a bar.');
        await expect(page.locator('#audio-countin'), 'undone with it').toHaveValue('3');
        expect((await boardMusic(page)).definition).toMatchObject({ beatsPerBar: 3, countIn: 3 });
    });

    test('Show the pitch: off hides the pitch under each note, on the stave and in the video, and the board keeps it', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await pitchKey(page, 'G').click();
        expect(await boardInk(page, nameArea(0)), 'C under its note').toBeGreaterThan(0.02);
        await page.getByRole('checkbox', { name: 'Show the pitch' }).uncheck();
        await expect(said(page)).toHaveText('The pitches are hidden.');
        await page.locator('#btn-global-undo').click();
        await expect(page.getByRole('checkbox', { name: 'Show the pitch' }), 'undone').toBeChecked();
        await page.locator('#btn-global-redo').click();
        await expect(said(page)).toHaveText('Redone: The pitches are hidden.');
        await expect(page.getByRole('checkbox', { name: 'Show the pitch' })).not.toBeChecked();
        expect(await boardInk(page, nameArea(0))).toBe(0);
        expect(await boardInk(page, nameArea(1))).toBe(0);
        await makeVideo(page);
        // The picture of the line, twice the page's size, from 2.35 spaces above its top line: the pitches are below its boxes.
        const band = stavePlaces({ time: 4, tonic: 60, colours: false, names: false, notes: [{ at: 0, beats: 1, step: C4 }] })[0][0].rect;
        const names = { x: 0, y: Math.round((staveTop(0) + 6.2 * STAVE_PAGE.space - band.y) * 2), width: Math.round(band.width * 2), height: Math.round(1.5 * STAVE_PAGE.space * 2) };
        expect(await pictureInk(page, (await hook(page, 'getTilePictures'))[0][0]!, names), 'no pitches in the video').toBe(0);
        const saved = await saveAnyway(page);
        expect(saved.resources[0].stave).toEqual({ colours: false, names: false });
        await backToStave(page);
        await page.getByRole('checkbox', { name: 'Show the pitch' }).check();
        await expect(said(page)).toHaveText('The pitches are shown under the notes.');
        expect(await boardInk(page, nameArea(1)), 'G under its note').toBeGreaterThan(0.02);
        await makeVideo(page);
        expect(await pictureInk(page, (await hook(page, 'getTilePictures'))[0][0]!, names), 'the pitches in the video').toBeGreaterThan(0.005);
    });

    test('the video: on the sheet, a picture of each line and of each box over it, one box lit a beat; with Bell colours, a pale box in a gold frame', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await page.getByRole('button', { name: 'Rest' }).click();
        await noteLength(page, 2).click();
        await pitchKey(page, 'G').click();
        await makeVideo(page);
        // A new video opens in the three lanes (as its sheet, until 23 December 2026). This test is of the sheet, which is
        // one pick away; the lanes have their own (notation-lanes.spec.ts).
        expect(await hook(page, 'getStyle')).toMatchObject({ presentationMode: 'lanes', sheetMode: true });
        await chooseSheet(page);
        expect(await hook(page, 'getStyle')).toMatchObject({ presentationMode: 'sheet', sheetMode: true });
        const tune: StaveTune = { time: 4, tonic: 60, colours: false, names: true, notes: [{ at: 0, beats: 1, step: C4 }, { at: 1, beats: 1, step: null }, { at: 2, beats: 2, step: G4 }] };
        const places = stavePlaces(tune);
        const pages = await hook(page, 'getPages');
        expect(pages.map((p) => p.tiles.map(({ x, y, width, height }) => ({ x, y, width, height }))), 'the line, then its four boxes').toEqual(places.map((ps) => ps.map((p) => p.rect)));
        expect((await hook(page, 'getOrder')).steps, 'each box a cue, the line none').toEqual([1, 2, 3, 4].map((sym) => ({ page: 0, sym })));
        const pictures = (await hook(page, 'getTilePictures'))[0];
        for (const [i, p] of places[0].entries()) expect(await pngSize(page, pictures[i]!), `picture ${i}: its place, twice the size`).toEqual({ w: Math.round(p.rect.width * 2), h: Math.round(p.rect.height * 2) });
        // 80 beats a minute after a four-beat count-in (3 s): a box every three quarters of a second.
        expect(await timings(page)).toEqual([[3, 3.75], [3.75, 4.5], [4.5, 5.25], [5.25, 6]]);
        const PLAIN = [255, 228, 94];
        expect((await litAt(page, 1.5, PLAIN)).n, 'nothing lit in the count-in').toBeLessThan(20);
        const first = await litAt(page, 3.3, PLAIN), second = await litAt(page, 4.1, PLAIN), last = await litAt(page, 5.6, PLAIN);
        for (const l of [first, second, last]) expect(l.n, 'a box lit').toBeGreaterThan(300);
        expect(second.x, 'the next box').toBeGreaterThan(first.x);
        expect(last.x, 'the last box').toBeGreaterThan(second.x);

        await backToStave(page);
        await page.getByRole('switch', { name: 'Bell colours' }).check();
        await makeVideo(page);
        // Made afresh from the stave, a video starts where every new one does, whatever the one before was shown in: in
        // the lanes now, as it was the sheet before. (Only a change of the audio, on the video's own screen, keeps the look.)
        expect((await hook(page, 'getStyle')).presentationMode, 'a video made afresh starts in the lanes').toBe('lanes');
        await chooseSheet(page);
        expect((await litAt(page, 3.3, [255, 247, 214])).n, 'a pale box').toBeGreaterThan(300);
        expect((await litAt(page, 3.3, PLAIN)).n, 'not yellow, which would hide mi').toBeLessThan(20);
        expect((await litAt(page, 3.3, [224, 168, 0])).n, 'in a gold frame').toBeGreaterThan(30);
    });

    test('Back from the video returns to the stave as it was, and the video is made again from the tune as it is changed', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'D').click();
        await pitchKey(page, 'E').click();
        await makeVideo(page);
        // Two crotchets, and the two rests that fill their bar.
        expect(eventsOf(await boardMusic(page))).toEqual([[2, 1], [3, 1], [null, 1], [null, 1]]);
        expect(await timings(page)).toHaveLength(4);
        await backToStave(page);
        await expect(page.locator('#sync-view')).toBeHidden();
        await blueBox(page, 'bar 1, beat 3: a rest.');
        // Making the video keeps the stave's history: Undo takes back the last note written.
        await page.locator('#btn-global-undo').click();
        await expect(said(page)).toHaveText('Undone: E in bar 1, beat 2.');
        await page.locator('#btn-global-redo').click();
        await expect(said(page)).toHaveText('Redone: E in bar 1, beat 2.');
        await pitchKey(page, 'F').click();
        await expect(said(page)).toHaveText('F in bar 1, beat 3.');
        await makeVideo(page);
        // F where a rest was: the bar as long, and one rest left in it.
        expect(eventsOf(await boardMusic(page))).toEqual([[2, 1], [3, 1], [4, 1], [null, 1]]);
        expect(await timings(page)).toEqual([[3, 3.75], [3.75, 4.5], [4.5, 5.25], [5.25, 6]]);
        expect(await loudestNote(page, 4.55, 5.2), 'F, heard in the third box').toBe(65);
    });

    test('a board saved with its video, or on the stave before it, opens again on the stave as it was written', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await page.locator('#stave-key').selectOption('50');
        await page.locator('#stave-time').selectOption('3');
        await noteLength(page, 2).click();
        await pitchKey(page, 'D').click();
        await noteLength(page, 1).click();
        await pitchKey(page, 'F sharp').click();
        await page.getByRole('button', { name: 'Rest' }).click();
        await pitchKey(page, 'A').click();
        await makeVideo(page);
        await setAudio(page, { tempo: 50, sound: 'xylophone' });
        const text = (await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8');
        const saved = JSON.parse(text);
        expect(saved.resources[0]).toMatchObject({ id: 'board', kind: 'pitch', set: 'notation', sound: { sound: 'xylophone', beat: true }, stave: { colours: false, names: true } });
        expect(saved.resources[0].definition).toMatchObject({ tempo: 50, tonic: 50, beatsPerBar: 3, countIn: 3 });

        await startMaking(page);
        await noteLength(page, 3).click();
        await loadAndWait(page, text, { name: 'tune.json' });
        await openAudio(page);
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        await expect(page.locator('#audio-sound')).toHaveValue('xylophone');
        await expect(page.locator('#audio-tempo')).toHaveValue('50');
        await expect(page.locator('#audio-countin')).toHaveValue('3');
        const again = JSON.parse((await captureDownload(page, () => page.locator('#btn-global-save').click())).buffer.toString('utf8'));
        expect(differences(again, saved), 'the same board, made again from the stave').toEqual([]);
        await backToStave(page);
        await expect(noteLength(page, 3), 'a board opened keeps the note chosen before it').toBeChecked();
        await expect(page.locator('#stave-key')).toHaveValue('50');
        await expect(page.locator('#stave-time')).toHaveValue('3');
        await blueBox(page, 'bar 2, beat 3: a rest.');
        await stave(page).focus();
        await page.keyboard.press('Home');
        await expect(said(page)).toHaveText('Bar 1, beat 1: D, held 2 beats.');

        // Saved on the stave, before its video: the tune is kept all the same.
        await startMaking(page);
        await pitchKey(page, 'G').click();
        await pitchKey(page, 'E').click();
        const early = await saveAnyway(page);
        expect(early.resources[0]).toMatchObject({ set: 'notation', stave: { colours: false, names: true } });
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(early), { name: 'early.json' });
        expect((await hook(page, 'getView')).view).toBe('define-symbols-view');
        await blueBox(page, 'bar 1, beat 3: a rest.');
        await makeVideo(page);
        expect(await timings(page)).toEqual([[3, 3.75], [3.75, 4.5], [4.5, 5.25], [5.25, 6]]);

        // Saved before boards filled the last bar with rests, its music ends on its last note: it opens the same, and its
        // video made again has them.
        expect(eventsOf(early.resources[0]), 'G and E, and the two rests that fill their bar').toEqual([[5, 1], [3, 1], [null, 1], [null, 1]]);
        const before = { ...early, resources: [{ ...early.resources[0], definition: { ...early.resources[0].definition, events: early.resources[0].definition.events.slice(0, 2) } }] };
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(before), { name: 'before.json' });
        await blueBox(page, 'bar 1, beat 3: a rest.');
        await stave(page).focus();
        await page.keyboard.press('Home');
        await expect(said(page)).toHaveText('Bar 1, beat 1: G.');
        await makeVideo(page);
        expect(eventsOf(await boardMusic(page))).toEqual([[5, 1], [3, 1], [null, 1], [null, 1]]);
        expect(await timings(page)).toHaveLength(4);
    });

    // KD117, found by a reading of the practice views (28 December 2026) and See Song's part to mend. It is on the site as
    // it stands, and is older than what was being read. The tune opens whole; what is said of it is not so.
    for (const after of [false, true]) {
        test.fail(`a tune saved on the stave ${after ? 'after' : 'before'} its video was made: opened again, it is not said to miss anything, nor that its audio is being made`, {
            tag: ['@known-defect', '@KD117', '@C12'],
            annotation: {
                type: 'known-defect',
                description: 'pictureFacts (index.tsx) takes every page with no tile of its own for one whose picture is on a board that was dropped, and the stave\'s own page has neither. madeAudio takes every board this page can make for one whose audio is being made now, which is so only where the project opens on its video.',
            },
        }, async ({ page }) => {
            test.setTimeout(150_000);
            await startMaking(page);
            await pitchKey(page, 'G').click();
            await pitchKey(page, 'E').click();
            if (after) {
                await makeVideo(page);
                await backToStave(page);
            }
            const buffer = Buffer.from(JSON.stringify(await saveAnyway(page)));
            await startMaking(page);
            const report = (await openFile(page, { name: 'tune.json', mimeType: 'application/json', buffer })).join('\n');
            await blueBox(page, 'bar 1, beat 3: a rest.');
            expect(report, 'the tune is on the stave, whole, and no audio is made until Make my video is pressed').not.toMatch(/Missing|audio/);
        });
    }

    test('a project that opens without a tune the stave can write empties the stave, with nothing to undo, so the tune written before does not go into it', async ({ page }) => {
        test.setTimeout(150_000);
        await startMaking(page);
        await pitchKey(page, 'G').click();
        await pitchKey(page, 'E').click();
        const saved = await saveAnyway(page);
        const board = saved.resources[0];
        // The stave in G and 3/4 now: a project that opens without a tune leaves it in them.
        await page.locator('#stave-key').selectOption('55');
        await page.locator('#stave-time').selectOption('3');
        /**
         * A note more on the stave, then the project opened over it: the stave is empty, nothing is said of the tune before
         * (`saying` is what is said instead), and Undo has nothing to take back.
         */
        const opens = async (project: unknown, name: string, saying: string) => {
            await pitchKey(page, 'C').click();
            await expect(said(page)).toHaveText(/^C in bar /);
            await loadAndWait(page, JSON.stringify(project), { name });
            expect((await hook(page, 'getView')).view).toBe('define-symbols-view');
            await blueBox(page, 'bar 1, beat 1: empty.');
            await expect(page.locator('#stave-key'), 'the key kept').toHaveValue('55');
            await expect(page.locator('#stave-time'), 'the time kept').toHaveValue('3');
            await expect(said(page)).toHaveText(saying);
            await expect(page.locator('#btn-global-undo'), 'nothing to undo').toBeDisabled();
            await stave(page).focus();
            await page.keyboard.press('Control+z');
            await expect(said(page)).toHaveText('There is nothing to undo.');
            await blueBox(page, 'bar 1, beat 1: empty.');
        };

        // No music: a project made in See Song, or a board from before boards kept their tune. None is written into it.
        const { resources: _none, ...none } = saved;
        await opens(none, 'no-tune.json', '');
        expect(await boardMusic(page), 'no music written into it').toBeUndefined();
        await page.locator('#btn-stave-video').click();
        await expect(refused(page)).toHaveText('Write a note on the stave first.');
        expect(await boardMusic(page)).toBeUndefined();

        // Music from other cards: the Audio panel says where to open it; its music is as it was.
        await opens({ ...saved, resources: [{ ...board, set: 'pitch' }] }, 'bells.json', '');
        await expect(page.locator('#audio-status')).toHaveText('This board was made in Pitch: Create, with Bells. Open it there to change its audio.');
        // The panel is shut on this page, so the link is read as it is written: where it goes, and how it is named.
        const there = page.locator('#audio-status a');
        await expect(there).toHaveAttribute('href', '/resource-creator-pitch/');
        await expect(there).toHaveAttribute('aria-label', 'Open Pitch: Create');
        expect(await boardMusic(page), 'its music as it was').toEqual({ ...board, set: 'pitch' });
        // The written note cards are Pitch's too, and are named apart from the bells (both sets were "Pitch cards").
        await opens({ ...saved, resources: [{ ...board, set: 'pitches' }] }, 'pitch-cards.json', '');
        await expect(page.locator('#audio-status')).toHaveText('This board was made in Pitch: Create, with Written note cards. Open it there to change its audio.');
        await expect(there).toHaveAttribute('href', '/resource-creator-pitches/');
        await expect(there).toHaveAttribute('aria-label', 'Open Pitch: Create');

        // A tune the stave cannot write (in D an octave up, a key the menu does not offer): said, and its music as it was.
        const high = { ...board, definition: { ...board.definition, tonic: 62 } };
        await opens({ ...saved, resources: [high] }, 'high-d.json', 'This board\'s tune cannot be written on the stave here, so the board is as it was.');
        expect(await boardMusic(page), 'its music as it was').toEqual(high);
        await pitchKey(page, 'A').click();
        await expect(said(page)).toHaveText('A in bar 1, beat 1.');
        const now = await boardMusic(page);
        expect(now.definition, 'in the key and time the stave kept').toMatchObject({ tonic: 55, beatsPerBar: 3 });
        expect(eventsOf(now), 'a tune written now is the board\'s: A is re in G, and two rests fill its bar of 3/4').toEqual([[2, 1], [null, 1], [null, 1]]);
    });

    test('a board made from the stave cards before the stave opens as it was made, its audio made again from the music in its file, with its tune on the stave', async ({ page }) => {
        test.setTimeout(120_000);
        const card = (id: string) => `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, `src/teach/cards/${id}.jpg`)).toString('base64')}`;
        const made = compileBoard({
            // As the stave-card maker made it: its title is the set's.
            title: 'My Notation board', area: 'pitch', set: 'notation', tempo: 60,
            pages: [{ width: 794, height: 1123, tiles: [
                { x: 40, y: 40, width: 150, height: 150, picture: card('staff-c4'), card: 'staff-c4', beats: 1 },
                { x: 220, y: 40, width: 150, height: 150, picture: card('staff-g4'), card: 'staff-g4', beats: 2 },
            ] }],
        });
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(made.project), { name: 'stave-cards.json' });
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view', title: 'My Notation board' });
        await openAudio(page);
        await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
        // As it was made: its two cards, timed from its music (60 beats a minute after a four-beat count-in).
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(2);
        expect(await timings(page)).toEqual([[4, 5], [5, 7]]);
        expect(await loudestNote(page, 4.05, 4.9), 'middle C').toBe(60);
        expect(await loudestNote(page, 5.05, 5.9), 'G').toBe(67);
        await backToStave(page);
        await blueBox(page, 'bar 1, beat 4: a rest.');
        await back(page).click();
        await expect(said(page)).toHaveText('Bar 1, beat 3: G, held on.');

        // Its first step taken out in See Song, and its tempo changed here: what is heard is its music, all of it, and the
        // step that is left is still on its beat. (There are no cards here to make it from, nor another page to open it on.)
        const { project } = made;
        await startMaking(page);
        await loadAndWait(page, JSON.stringify({ ...project, globalSequence: project.globalSequence.slice(1), timings: project.timings.slice(1) }), { name: 'stave-cards.json' });
        await setAudio(page, { tempo: 120 });
        expect(await timings(page)).toEqual([[2.5, 3.5]]);
        expect(await loudestNote(page, 2.05, 2.45), 'middle C').toBe(60);
        expect(await loudestNote(page, 2.55, 3.45), 'G').toBe(67);
    });

    test('a change on the Audio panel makes the video again from the stave, keeping the style chosen', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await pitchKey(page, 'E').click();
        await makeVideo(page);
        // The style chosen is its quality here: a tune written on the stave is shown as its sheet only.
        await setExportSize(page, 1080);
        // On the video, Undo and Redo are the video's (its style here), not the stave's notes.
        await page.locator('#btn-global-undo').click();
        await expect.poll(async () => (await hook(page, 'getStyle')).exportRes).toBe('720');
        await page.locator('#btn-global-redo').click();
        await expect.poll(async () => (await hook(page, 'getStyle')).exportRes).toBe('1080');
        await setAudio(page, { tempo: 120 });
        // 120 beats a minute: half a second a beat after a four-beat count-in (2 s), the two notes and the rests that fill their bar.
        expect(await timings(page)).toEqual([[2, 2.5], [2.5, 3], [3, 3.5], [3.5, 4]]);
        expect((await hook(page, 'getStyle')).exportRes, 'the style chosen is kept').toBe('1080');
        expect((await boardMusic(page)).definition.tempo).toBe(120);
        await setAudio(page, { countIn: 0 });
        expect((await timings(page))[0]).toEqual([0, 0.5]);
    });

    test('a project opened while the Audio panel makes the video again is the one open, whichever began first and whichever is ready first: the stave and the panel hold its tune and audio, and the video made again neither opens over it nor keeps it from opening', async ({ page }) => {
        test.setTimeout(240_000);
        /**
         * Two crotchets written on the stave, made into their video and saved from it with Save all, at 80 beats a minute.
         * It is chosen as its package, which brings its tracks: they are decoded as it opens, so it can be held part of the
         * way through opening, as a video made again can. (A project file opened on a maker page brings no song, and
         * decodes none of the tune before's, KD100: it opens before a video made again can be held.)
         */
        const tuneOf = async (first: string, second: string) => {
            await startMaking(page);
            await pitchKey(page, first).click();
            await pitchKey(page, second).click();
            await makeVideo(page);
            return (await saveAll(page)).buffer;
        };
        const ag = await tuneOf('A', 'G');
        const ce = await tuneOf('C', 'E');
        const AG = [[6, 1], [5, 1], [null, 1], [null, 1]], CE = [[1, 1], [3, 1], [null, 1], [null, 1]];
        const status = page.locator('#audio-status');
        /** The video open is of the tune `events` (scale point and beats) at `tempo`, and the Audio panel says its tempo. */
        const showing = async (events: number[][], tempo: number) => {
            expect((await hook(page, 'getView')).view).toBe('result-view');
            await expect.poll(async () => { const music = await boardMusic(page); return [eventsOf(music), music.definition.tempo]; }, 'its tune, at its tempo')
                .toEqual([events, tempo]);
            await openAudio(page);
            await expect(page.locator('#audio-tempo'), 'the panel says its tempo').toHaveValue(String(tempo));
        };
        /** Back on the stave, the same tune of two crotchets, `first` first; then its video again. */
        const onTheStave = async (first: string) => {
            await backToStave(page);
            await blueBox(page, 'bar 1, beat 3: a rest.');
            await stave(page).focus();
            await page.keyboard.press('Home');
            await expect(said(page)).toHaveText(`Bar 1, beat 1: ${first}.`);
            await makeVideo(page);
        };
        // What the page says as a project chosen opens: any alert, then its load report.
        let messages: string[] = [];
        page.on('dialog', (d: Dialog) => { messages.push(d.message()); void d.accept().catch(() => undefined); });
        /** Choose the package `pkg` with Load, as a teacher does. */
        const choose = async (pkg: Buffer, name: string) => {
            messages = [];
            await page.locator('#input-global-load').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: pkg });
        };
        /** Make the video on show again at `tempo`, from the Audio panel. */
        const remake = async (tempo: number) => {
            await openAudio(page);
            await status.evaluate((el) => { el.textContent = ''; });
            await page.locator('#audio-tempo').fill(String(tempo));
        };
        /** Save, as a teacher does; a save waits for a video being made again, so this is what is open once it has ended. */
        const saveOpen = async () => {
            const file = await captureDownload(page, async () => {
                await page.locator('#btn-global-save').click();
                await expect(page.locator('#rendering-overlay')).toBeHidden({ timeout: 30_000 });
                const proceed = page.locator('.warning-modal-overlay .warning-modal-buttons button', { hasText: 'Export Anyway' });
                if (await proceed.isVisible()) await proceed.click();
            });
            const music = JSON.parse(file.buffer.toString('utf8')).resources.find((r: { id: string }) => r.id === 'board');
            return [eventsOf(music), music.definition.tempo];
        };

        // The video of C and E made again at 120, and A and G chosen meanwhile and ready first: A and G open, and the
        // video made again, ready after them, does not open over them.
        let songs = await holdDecodes(page);
        await remake(120);
        await songs.held(1);
        await choose(ag, 'ag.seesong');
        await songs.held(2);
        await songs.release(2);
        await untilOpened(page, messages, 15_000);
        await showing(AG, 80);
        await expect(status, 'nothing said of the video made again').toHaveText('');
        await songs.stop();
        expect(await saveOpen(), 'A and G saved once the video made again has ended').toEqual([AG, 80]);
        await expect(status, 'nothing said of the video made again once it has ended').toHaveText('');
        // A change now makes A and G again, not C and E.
        await setAudio(page, { tempo: 100 });
        await showing(AG, 100);
        await onTheStave('A');

        // C and E chosen, and the video of A and G made again at 60 meanwhile and ready first: it opens, and C and E open
        // after it all the same.
        songs = await holdDecodes(page);
        await choose(ce, 'ce.seesong');
        await songs.held(1);
        await remake(60);
        await songs.held(2);
        await songs.release(2);
        await expect(status).toHaveText('The audio is ready.', { timeout: 30_000 });
        expect((await boardMusic(page)).definition.tempo, 'A and G made again at 60').toBe(60);
        await songs.release(1);
        await untilOpened(page, messages, 15_000);
        await songs.stop();
        await showing(CE, 80);
        await onTheStave('C');

        // A and G chosen, and the video of C and E made again at 60 meanwhile, A and G ready first: A and G open, and the
        // video made again, ready after them, does not open over them.
        songs = await holdDecodes(page);
        await choose(ag, 'ag.seesong');
        await songs.held(1);
        await remake(60);
        await songs.held(2);
        await songs.release(1);
        await untilOpened(page, messages, 15_000);
        await showing(AG, 80);
        await expect(status, 'nothing said of the video made again').toHaveText('');
        await songs.stop();
        expect(await saveOpen(), 'A and G saved once the video made again has ended').toEqual([AG, 80]);
        await expect(status, 'nothing said of the video made again once it has ended').toHaveText('');
        await setAudio(page, { tempo: 100 });
        await showing(AG, 100);
        await onTheStave('A');
    });

    test('a tune written on the stave is shown in lanes, where it starts, or as its sheet: the other styles are not offered and a note says why; saved in another, it opens as its sheet; a board of stave cards keeps every style but the lanes, which it is not shown @smoke', async ({ page }) => {
        test.setTimeout(150_000);
        const styles = page.locator('.seg-group[data-style="displayMode"] button');
        const note = page.locator('#stave-sheet-only');
        /** Each presentation style's name, whether it is offered, and whether it is shown at all. */
        const offered = () => styles.evaluateAll((bs) => bs.map((b) => [b.querySelector('.tile-label')?.textContent, !(b as HTMLButtonElement).disabled, !(b as HTMLButtonElement).hidden]));
        // The styles as the page has them, and as a tune written on the stave has them: its two lanes first, since they
        // are the style its video starts in (the owner, 23 December 2026).
        const NAMES = ['Conveyor', 'Follow the sheet', 'Spotlight', 'Phrase line', 'Now / Next', 'Vertical', 'Lanes', 'Lanes grid'];
        const lanes = (name: string) => name.startsWith('Lanes');
        const LANES_FIRST = [...NAMES.filter(lanes), ...NAMES.filter((name) => !lanes(name))];
        const SHEET_OR_LANES = LANES_FIRST.map((name) => [name, name === 'Follow the sheet' || lanes(name), true]);
        /** A style's button, by its name: where it stands is not the same for every board. */
        const style = (name: string) => styles.filter({ has: page.locator('.tile-label', { hasText: new RegExp(`^${name}$`) }) });
        /** How a style's button looks: its shadow, its picture's opacity and the pointer over it. */
        const look = (name: string) => style(name).evaluate((b) => ({
            shadow: getComputedStyle(b).boxShadow === 'none' ? 'none' : 'a shadow',
            picture: getComputedStyle(b.querySelector('svg')!).opacity,
            pointer: getComputedStyle(b).cursor,
        }));
        const sheetOrLanes = async (what: string, shown: 'lanes' | 'sheet') => {
            await revealSettings(page);
            expect((await hook(page, 'getStyle')).presentationMode, what).toBe(shown);
            expect(await offered(), what).toEqual(SHEET_OR_LANES);
            await expect(style(shown === 'lanes' ? 'Lanes' : 'Follow the sheet'), what).toHaveClass(/\bactive\b/);
            expect(await look('Spotlight'), 'a style not offered looks it: flat, its picture faded').toEqual({ shadow: 'none', picture: '0.4', pointer: 'not-allowed' });
            expect(await look('Follow the sheet'), 'the sheet as ever').toEqual({ shadow: 'a shadow', picture: '1', pointer: 'pointer' });
            await expect(note, what).toBeVisible();
            await expect(note).toHaveText('A tune written on the stave is shown in lanes, its rhythm cards, its stave and its bells together, or as its sheet, with each beat\'s box lit in turn. The other styles show one box at a time, and a box on its own has no clef, so its note could not be read.');
            await expect(page.locator('#lanes-not-now'), 'its cues as Notation made them: the lanes are offered').toBeHidden();
        };

        await startMaking(page);
        await pitchKey(page, 'C').click();
        await pitchKey(page, 'E').click();
        await makeVideo(page);
        await sheetOrLanes('made from the stave', 'lanes');
        // A click that reaches the picture or name inside a style not offered is no pick either: no change, no undo step.
        await style('Spotlight').locator('.tile-label').dispatchEvent('click');
        await style('Spotlight').locator('svg').dispatchEvent('click');
        expect((await hook(page, 'getStyle')).presentationMode, 'still in the lanes').toBe('lanes');
        await expect(style('Spotlight')).not.toHaveClass(/\bactive\b/);
        await expect(page.locator('#btn-global-undo'), 'no undo step').toBeDisabled();

        // Saved in Spotlight (as a build before this could save it): it opens as its sheet, and is saved so again.
        const saved = await saveAnyway(page);
        const spotlight = { ...saved, styleConfig: { ...saved.styleConfig, presentationMode: 'spotlight', sheetMode: false } };
        await startMaking(page);
        await loadAndWait(page, JSON.stringify(spotlight), { name: 'spotlight.json' });
        expect((await hook(page, 'getView')).view).toBe('result-view');
        await sheetOrLanes('saved in Spotlight', 'sheet');
        await expect(page.locator('#btn-global-undo'), 'opened as its sheet, not changed to it').toBeDisabled();
        expect((await saveAnyway(page)).styleConfig, 'saved as its sheet').toMatchObject({ presentationMode: 'sheet', sheetMode: true });

        // A board of stave cards: each card is a whole stave, so every style is offered and nothing is said.
        const card = (id: string) => `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, `src/teach/cards/${id}.jpg`)).toString('base64')}`;
        const cards = compileBoard({
            title: 'My Notation board', area: 'pitch', set: 'notation', tempo: 60,
            pages: [{ width: 794, height: 1123, tiles: [
                { x: 40, y: 40, width: 150, height: 150, picture: card('staff-c4'), card: 'staff-c4', beats: 1 },
                { x: 220, y: 40, width: 150, height: 150, picture: card('staff-g4'), card: 'staff-g4', beats: 2 },
            ] }],
        });
        await loadAndWait(page, JSON.stringify(cards.project), { name: 'stave-cards.json' });
        expect((await hook(page, 'getView')).view).toBe('result-view');
        expect((await hook(page, 'getStyle')).presentationMode, 'in the style it was made with').toBe('conveyor');
        await revealSettings(page);
        // The lanes are not for this board: they are back where the page has them, after the six, and not shown.
        expect(await offered(), 'every style offered but the lanes, which are not shown').toEqual(NAMES.map((name) => [name, true, !lanes(name)]));
        expect(await look('Spotlight'), 'and looks it').toEqual({ shadow: 'a shadow', picture: '1', pointer: 'pointer' });
        await expect(note).toBeHidden();
        await expect(page.locator('#lanes-not-now')).toBeHidden();
        await setMode(page, 'spotlight');

        // And the board written on the stave, opened again over it: the sheet only once more.
        await loadAndWait(page, JSON.stringify(spotlight), { name: 'spotlight.json' });
        await sheetOrLanes('opened over a board of stave cards', 'sheet');
    });

    for (const kept of ['lanes', 'sheet'] as const) {
        test(`a tune written on the stave stays ${kept === 'lanes' ? 'in the lanes' : 'a sheet'} when a stage of the scaffold is chosen on the Sync view: opened there in See Song, a pick does not take the style from the Result view\'s buttons`, async ({ page }) => {
            test.setTimeout(120_000);
            await startMaking(page);
            for (const pitch of ['C', 'D', 'E', 'F']) await pitchKey(page, pitch).click();
            await makeVideo(page);
            // In the lanes, where a new video starts, or as its sheet, picked.
            if (kept === 'sheet') await chooseSheet(page);
            const saved = await saveAnyway(page);
            expect(saved.styleConfig).toMatchObject({ presentationMode: kept, sheetMode: true });
            // Opened in See Song on the Sync view: the Result view's style buttons have not been shown since See Song opened,
            // so they still say Conveyor, the first style.
            await openApp(page);
            await loadAndWait(page, JSON.stringify({ ...saved, currentView: 'sync-view' }), { name: 'on-sync.json' });
            expect((await hook(page, 'getView')).view).toBe('sync-view');
            expect((await hook(page, 'getStyle')).presentationMode, 'opened as it was saved').toBe(kept);
            await page.locator('#scaffold-enabled').check();
            await page.locator('#scaffold-level-buttons').getByRole('button', { name: 'Assign stage 1', exact: true }).click();
            await expect(page.locator('#btn-global-undo'), 'the pick is an edit').toBeEnabled();
            expect((await hook(page, 'getStyle')).presentationMode, 'still as it was').toBe(kept);
            expect((await saveAnyway(page)).styleConfig, 'and saved so').toMatchObject({ presentationMode: kept, sheetMode: true });
        });
    }

    test('a tune lasts at most 192 beats, so it is music at every tempo: at 40 beats a minute with a count-in of 8, 48 notes of 4 beats are kept and made into 300 seconds of video, and a 49th is refused and said', async ({ page }) => {
        test.setTimeout(180_000);
        await startMaking(page);
        await pitchKey(page, 'C').click();
        await makeVideo(page);
        await setAudio(page, { tempo: 40, countIn: 8 });
        await backToStave(page);
        // Over the C, 48 notes of 4 beats: 192 beats, and 8 of count-in, at a beat and a half each, is 300 seconds.
        await noteLength(page, 4).click();
        await stave(page).focus();
        await page.keyboard.press('Home');
        for (let i = 0; i < 48; i++) await page.keyboard.press('e');
        await expect(said(page)).toHaveText('E, held 4 beats, in bar 48, beat 1.');
        const kept = await boardMusic(page);
        expect(kept.definition, 'kept at the tempo and count-in on the Audio panel').toMatchObject({ tempo: 40, countIn: 8 });
        expect(eventsOf(kept)).toEqual(Array.from({ length: 48 }, () => [3, 4]));
        // A 49th would be 306 seconds of music, more than a board's music can be: refused, and the tune kept as it was.
        await page.keyboard.press('e');
        await expect(said(page)).toHaveText('A tune can last up to 192 beats, so it plays at any tempo, and this would make 196. Take some out, or make a second board.');
        expect(eventsOf(await boardMusic(page)), 'the board keeps its tune').toHaveLength(48);
        await makeVideo(page);
        const t = await timings(page);
        expect(t, 'a box a beat').toHaveLength(192);
        expect(t[0], 'after the count-in of 8 beats').toEqual([12, 13.5]);
        expect(t[191][1], 'the last box ends at 300 seconds').toBe(300);
    });

    test('Make a PDF: a page of A4 for each page the tune reaches; a tune longer than a page turns over with Previous and Next page', async ({ page }) => {
        test.setTimeout(120_000);
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const one = await captureDownload(page, () => page.getByRole('button', { name: 'Make a PDF' }).click());
        expect(one.name).toBe('my-tune.pdf');
        expect(pdfPages(one.buffer)).toBe(1);
        // Its picture is deflated: left raw, a page of A4 at twice its size is 10.7 MB.
        expect(one.buffer.length, 'a page is not megabytes of raw pixels').toBeLessThan(1_000_000);
        await expect(said(page)).toHaveText('The board is saved as a PDF.');
        await expect(page.locator('#stave-pages')).toBeHidden();
        // Then 24 notes of 4 beats: 97 beats, past the 96 of a page of 4/4.
        await noteLength(page, 4).click();
        await stave(page).focus();
        for (let i = 0; i < 20; i++) await page.keyboard.press('e');
        await expect(said(page)).toHaveText('E, held 4 beats, in bar 20, beat 2.');
        // The board is taller than its frame: it scrolls to keep the blue box, on the sixth line now, in sight.
        expect(await inView(page, 81), 'the blue box in sight').toBe(true);
        for (let i = 0; i < 4; i++) await page.keyboard.press('e');
        await expect(said(page)).toHaveText('E, held 4 beats, in bar 24, beat 2.');
        await expect(page.locator('#stave-pages')).toBeVisible();
        await expect(page.locator('#stave-page-label')).toHaveText('Page 2 of 2');
        await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
        await page.getByRole('button', { name: 'Previous page' }).click();
        await expect(said(page)).toHaveText('Page 1 of 2. Bar 1, beat 2: E, held 4 beats.');
        await expect(page.locator('#stave-page-label')).toHaveText('Page 1 of 2');
        await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
        const two = await captureDownload(page, () => page.getByRole('button', { name: 'Make a PDF' }).click());
        expect(pdfPages(two.buffer)).toBe(2);
        expect(two.buffer.length, 'two pages are not megabytes of raw pixels').toBeLessThan(2_000_000);
        await expect(said(page)).toHaveText('The board is saved as a PDF of 2 pages.');
        await page.getByRole('button', { name: 'Next page' }).click();
        await expect(said(page)).toHaveText('Page 2 of 2. Bar 25, beat 2: a rest.');
        await stave(page).focus();
        await page.keyboard.press('PageUp');
        await expect(said(page)).toHaveText('Page 1 of 2. Bar 1, beat 2: E, held 4 beats.');
        expect(await inView(page, 1), 'back at the top').toBe(true);
        await page.keyboard.press('PageDown');
        await expect(said(page)).toHaveText('Page 2 of 2. Bar 25, beat 2: a rest.');
    });

    test('Make a PDF is A4: printed at Actual size, each page of a score is 210 x 297 mm, both pages of a two-page score, with the whole page of music on it', {
        tag: ['@KD101', '@C11'],
    }, async ({ page }) => {
        test.setTimeout(120_000);
        // The page is drawn at twice the sheet's 794 x 1123 pixels, as before: 1588 x 2246.
        const drawn = { width: 1588, height: 2246 };
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const one = await readPapers((await captureDownload(page, () => page.getByRole('button', { name: 'Make a PDF' }).click())).buffer);
        expect(one, 'a score of one page').toHaveLength(1);
        expectA4Sheet(one[0], drawn, 'a one-page score');
        // Then 24 notes of 4 beats: 97 beats with the C, past the 96 of a page of 4/4.
        await noteLength(page, 4).click();
        await stave(page).focus();
        for (let i = 0; i < 24; i++) await page.keyboard.press('e');
        await expect(page.locator('#stave-page-label')).toHaveText('Page 2 of 2');
        const two = await readPapers((await captureDownload(page, () => page.getByRole('button', { name: 'Make a PDF' }).click())).buffer);
        expect(two, 'a score of two pages').toHaveLength(2);
        two.forEach((paper, i) => expectA4Sheet(paper, drawn, `page ${i + 1} of a two-page score`));
    });

    test('every control is named, a target at least 24 px each way, its text can be read, and all of it is in the window at 1280 x 720', async ({ page }) => {
        await startMaking(page);
        const maker = page.locator('#stave-maker');
        expect(await maker.getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())))
            .toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'High C', 'Move the blue box back a beat', 'Move the blue box on a beat', 'Rest', 'Practise the tune', 'Make my video', 'Make a PDF', 'Use in Ensemble']);
        for (const name of ['Time', 'Key']) await expect(maker.getByRole('combobox', { name })).toBeVisible();
        await expect(maker.getByRole('combobox')).toHaveCount(2);
        for (const name of NOTE_LENGTHS) await expect(lengths(page).getByRole('radio', { name, exact: true })).toBeVisible();
        await expect(maker.getByRole('switch', { name: 'Bell colours' })).toBeVisible();
        await expect(maker.getByRole('checkbox', { name: 'Show the pitch' })).toBeVisible();
        await expect(maker.getByRole('application')).toHaveAccessibleDescription(/^Choose a note's length, then a pitch\. ◀ ▶ move the blue box\. Keys: /);
        // A switch or a box is pressed by its whole row, its label too.
        const targets = maker.locator('button:visible, select:visible, label:has(input):visible');
        // The panel scrolls inside its own frame where it is too tall for it: a control under the frame's foot, or past a
        // side of it, is cut off there, though it is still inside the window.
        const frame = (await maker.locator('.stave-panel').boundingBox())!;
        for (const t of await targets.all()) {
            const box = (await t.boundingBox())!;
            const what = (await t.getAttribute('aria-label')) ?? (await t.textContent())?.trim();
            expect(Math.min(box.width, box.height), `${what}: at least 24 px each way`).toBeGreaterThanOrEqual(24);
            expect(box.y + box.height, `${what}: in the window`).toBeLessThanOrEqual(720);
            if (await t.evaluate((el) => !!el.closest('.stave-panel'))) {
                expect(box.y + box.height, `${what}: not cut off by the foot of the panel's frame`).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
                expect(box.x, `${what}: not cut off by the left of the panel's frame`).toBeGreaterThanOrEqual(frame.x - 0.5);
                expect(box.x + box.width, `${what}: not cut off by the right of the panel's frame`).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
            }
            expect(box.x + box.width, `${what}: in the window`).toBeLessThanOrEqual(1280);
            expect(box.y, `${what}: below the top`).toBeGreaterThanOrEqual(0);
        }
        // What the tune is for is one row of tiles (the test after this one): a second row of buttons would push the last
        // of them under the foot of the panel's frame.
        expect(await page.evaluate(() => document.scrollingElement!.scrollHeight), 'the page does not scroll').toBeLessThanOrEqual(720);
        // The board is drawn as wide as its frame: none of the stave is off to the side.
        expect(await stave(page).evaluate((f) => f.scrollWidth - f.clientWidth), 'no sideways scrolling').toBeLessThanOrEqual(0);
        // (Bell colours' three notes stand in a span of their own beside its words: a picture, with nothing in it to read.)
        for (const t of [...await maker.locator('.stave-key, .stave-nav:visible, .stave-rest, .stave-panel label > span').filter({ hasText: /\S/ }).all(), page.locator('#stave-hint')]) {
            const { fg, bg } = await colours(t);
            const ratio = contrastRatio(parseColour(fg), parseColour(bg) as Rgba);
            expect(ratio, `${(await t.textContent())?.trim()}: its text can be read (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
        }
    });
});

// What the tune is for (the owner, 28 December 2026: ordered and laid out by what each does and where it comes in the
// app; pictures before words; and of "the rhythm", "the pitch": no). Four picture tiles under a line, in the order the
// work goes and in three groups: practise it; make it (its video, its printed page); use it in a piece. Each is a
// picture and one word, as the page's other tools are, and three carry the owner's own logos for them.
test.describe('Notation Create: what the tune is for @notation-make', () => {
    // A group is named where it has more than one tile: round one alone, the name would say the tile's over again.
    const TILES = [
        { id: 'btn-stave-practise', name: 'Practise the tune', word: 'Practise', group: null, picture: /\/practise[^/]*\.png$/ },
        { id: 'btn-stave-video', name: 'Make my video', word: 'Video', group: 'Make', picture: /\/video[^/]*\.png$/ },
        { id: 'btn-stave-pdf', name: 'Make a PDF', word: 'PDF', group: 'Make', picture: /^#pi-pdf$/ },
        { id: 'btn-stave-ensemble', name: 'Use in Ensemble', word: 'Ensemble', group: null, picture: /\/ensemble[^/]*\.png$/ },
    ] as const;

    test('the tiles are the last thing on the panel; the keys that write on the stave are in Help, every one of them, and a reader is told them at the stave', async ({ page }) => {
        await startMaking(page);
        const panel = page.locator('.stave-panel');
        const under = await panel.evaluate((p) => { const uses = p.querySelector('.stave-uses')!.getBoundingClientRect(); return p.getBoundingClientRect().bottom - uses.bottom; });
        expect(under, 'under the tiles, the panel\'s own edge and no more').toBeLessThanOrEqual(16);
        const words = await panel.evaluate((p) => (p as HTMLElement).innerText.split(/\s+/).filter((w) => /[a-z]{2}/i.test(w)).length);
        expect(words, 'a panel of pictures: how many words are on it').toBeLessThanOrEqual(24);
        await expect(page.locator('#stave-maker').getByRole('application')).toHaveAccessibleDescription(/Keys: 1 2 3 4 choose a note's length in beats\. .*Ctrl\+Z undoes\.$/);
        await page.locator('#btn-global-help').click();
        const guide = page.locator('.guide[data-guide="stave"]');
        await expect(guide).toBeVisible();
        const keys = guide.locator('code');
        await expect(keys).toHaveText(['1', '2', '3', '4', 'C', 'D', 'E', 'F', 'G', 'A', 'B', 'Shift+C', 'R', '←', '→', '↑', '↓', 'Delete', 'Ctrl+Z', 'Ctrl+Y']);
    });

    for (const [width, height] of [[1280, 720], [1024, 768], [390, 800], [360, 740], [320, 640]] as const) {
        test(`at ${width} x ${height}: four picture tiles on one line, in the order the work goes, in three groups with a line between; each a picture and one word, a full touch target, with its whole name for a reader and under the pointer`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await startMaking(page);
            const uses = page.locator('.stave-uses');
            await expect(uses).toHaveRole('group');
            await expect(uses).toHaveAccessibleName('What to do with the tune');
            await uses.scrollIntoViewIfNeeded();
            const seen = await uses.evaluate(async (root) => {
                const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
                await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => undefined)));
                const panel = root.closest('.stave-panel')!;
                return {
                    line: getComputedStyle(root).borderTopWidth, panel: box(panel), ground: getComputedStyle(panel).backgroundColor, root: box(root),
                    tiles: [...root.querySelectorAll('button')].map((b) => {
                        const pic = b.querySelector('.pi')!, word = b.querySelector('.rail-lbl')!, use = pic.querySelector('use')?.getAttribute('href');
                        return {
                            id: b.id, name: b.getAttribute('aria-label'), title: b.title, word: word.textContent, group: b.parentElement!.getAttribute('aria-label'), groupRole: b.parentElement!.getAttribute('role'),
                            use: [...root.children].indexOf(b.parentElement!),
                            box: box(b), pic: box(pic), wordBox: box(word), tile: getComputedStyle(b).backgroundColor, ink: getComputedStyle(word).color,
                            picture: pic instanceof HTMLImageElement ? new URL(pic.src).pathname : use!,
                            drawn: pic instanceof HTMLImageElement ? pic.complete && pic.naturalWidth > 0 : !!document.querySelector(use!),
                        };
                    }),
                };
            });
            expect(seen.tiles.map(({ id, name, title, word, group, groupRole }) => ({ id, name, title, word, group, groupRole })))
                .toEqual(TILES.map(({ id, name, word, group }) => ({ id, name, title: name, word, group, groupRole: group === null ? null : 'group' })));
            expect(seen.tiles.map((t) => t.use), 'the groups they are in').toEqual([0, 1, 1, 2]);
            expect(seen.line, 'a line parts them from the writing of the tune').toBe('2px');
            seen.tiles.forEach((t, i) => {
                expect(t.picture, `${t.word}: its picture`).toMatch(TILES[i].picture);
                expect(t.drawn, `${t.word}: the picture is there to be drawn`).toBe(true);
                expect(Math.round(Math.min(t.box.width, t.box.height) * 10) / 10, `${t.word}: a full touch target`).toBeGreaterThanOrEqual(44);
                expect(Math.min(t.pic.width, t.pic.height), `${t.word}: a picture large enough to read`).toBeGreaterThanOrEqual(38);
                expect(t.pic.left >= t.box.left && t.pic.right <= t.box.right && t.pic.top >= t.box.top && t.pic.bottom <= t.box.bottom, `${t.word}: the picture inside its tile`).toBe(true);
                expect(t.wordBox.top, `${t.word}: its word under its tile`).toBeGreaterThanOrEqual(t.box.bottom);
                expect(Math.abs((t.wordBox.left + t.wordBox.right) / 2 - (t.box.left + t.box.right) / 2), `${t.word}: its word under its middle`).toBeLessThanOrEqual(1);
                expect(t.wordBox.left >= seen.panel.left && t.wordBox.right <= seen.panel.right, `${t.word}: its word inside the panel`).toBe(true);
                expect(t.wordBox.bottom, `${t.word}: its word inside the row`).toBeLessThanOrEqual(seen.root.bottom + 0.5);
                expect(contrastRatio(parseColour(t.ink), parseColour(seen.ground) as Rgba), `${t.word}: its word can be read on the panel`).toBeGreaterThanOrEqual(4.5);
                // The video's tile is yellow, as the way on is everywhere; the others are the page's lavender.
                expect(t.tile, `${t.word}: its tile's colour`).toBe(t.id === 'btn-stave-video' ? 'rgb(255, 228, 92)' : 'rgb(199, 195, 255)');
            });
            // In reading order they are in the page's order, and no word runs into the next on its line.
            const rows = [...new Set(seen.tiles.map((t) => Math.round(t.box.top)))];
            expect(rows, 'the lines they take').toHaveLength(1);
            const read = [...seen.tiles].sort((a, b) => Math.round(a.box.top) - Math.round(b.box.top) || a.box.left - b.box.left);
            expect(read.map((t) => t.id), 'read across and down, the order the work goes').toEqual(TILES.map((t) => t.id));
            for (let i = 1; i < read.length; i++) {
                expect(read[i].wordBox.left, `${read[i].word}: its word clear of ${read[i - 1].word}'s`).toBeGreaterThanOrEqual(read[i - 1].wordBox.right + 2);
                // A group is parted from the one before it by more than its own tiles are from each other: a line stands between.
                const gap = read[i].box.left - read[i - 1].box.right;
                if (read[i].use === read[i - 1].use) expect(gap, `${read[i - 1].word} and ${read[i].word}: side by side`).toBeLessThanOrEqual(8);
                else expect(gap, `${read[i - 1].word} | ${read[i].word}: a line between the groups`).toBeGreaterThanOrEqual(14);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing wider than the window').toBeLessThanOrEqual(0);
        });
    }

    // Where the words are is half of what they say. The stave's own line is a phone's length above the tiles; and to bring
    // that line into sight would put the stave's keys under the finger, where the second of two quick taps writes a note.
    test.describe('with nothing on the stave', () => {
        test.use({ hasTouch: true });
        for (const [by, width, height] of [['finger', 390, 844], ['finger', 375, 667], ['mouse', 1280, 720]] as const) {
            test(`a tile that needs a note says so under the tiles, in sight, and stays under the ${by}: the second of two quick presses writes nothing and leaves the words there; the next note takes them away (${width} x ${height})`, async ({ page }) => {
                await page.setViewportSize({ width, height });
                await startMaking(page);
                const before = await stave(page).getAttribute('aria-label');
                for (const { id, word } of TILES.filter((t) => t.id !== 'btn-stave-pdf')) {
                    const tile = page.locator(`#${id}`);
                    await tile.scrollIntoViewIfNeeded();
                    const box = (await tile.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
                    const press = (nth: number) => (by === 'finger' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y, { clickCount: nth }));
                    for (const nth of [1, 2]) {
                        await press(nth);
                        await expect(refused(page), `${word}, press ${nth}`).toHaveText('Write a note on the stave first.');
                        const seen = await refused(page).evaluate((p, [x, y, id]) => {
                            const r = p.getBoundingClientRect();
                            return {
                                inWindow: r.top >= 0 && r.bottom <= innerHeight,
                                uncovered: p.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)),
                                underTiles: r.top - document.querySelector('.stave-uses')!.getBoundingClientRect().bottom,
                                tile: !!document.elementFromPoint(x, y)?.closest(`#${id}`),
                            };
                        }, [x, y, id] as const);
                        expect(seen, `${word}, press ${nth}`).toMatchObject({ inWindow: true, uncovered: true, tile: true });
                        expect(seen.underTiles, `${word}: right under the tiles`).toBeGreaterThanOrEqual(0);
                        expect(seen.underTiles, `${word}: right under the tiles`).toBeLessThanOrEqual(16);
                    }
                    expect(await stave(page).getAttribute('aria-label'), `${word}: nothing written, nothing moved`).toBe(before);
                    await expect(page.locator('dialog[open]')).toHaveCount(0);
                    expect(new URL(page.url()).pathname, `${word}: still here`).toBe(NOTATION);
                }
                // A reader is told by the page's own voice, once; and what is told is over when a note is written.
                await expect(refused(page)).toHaveAttribute('aria-hidden', 'true');
                await expect(page.locator('#resource-live')).toContainText('Write a note on the stave first.');
                await pitchKey(page, 'C').click();
                await expect(refused(page)).toBeHidden();
            });
        }
        for (const [width, height] of [[390, 844], [320, 640], [844, 390]] as const) {
            test(`pressed at the very foot of the window, a tile that needs a note still says so in sight, and the second of two quick taps writes nothing (${width} x ${height})`, async ({ page }) => {
                await page.setViewportSize({ width, height });
                await startMaking(page);
                const before = await stave(page).getAttribute('aria-label');
                for (const { id, word } of TILES.filter((t) => t.id !== 'btn-stave-pdf')) {
                    await expect(refused(page)).toBeHidden();
                    // Scrolled only as far as whoever presses it needs: the tile is the last thing in the window, and what is under it is not.
                    // (Asked until it is so: the view slides up a little as it is first shown.)
                    const tile = page.locator(`#${id}`);
                    let box = (await tile.boundingBox())!;
                    await expect.poll(async () => {
                        await tile.evaluate((e) => e.scrollIntoView({ block: 'end', behavior: 'instant' }));
                        box = (await tile.boundingBox())!;
                        return Math.abs(height - box.y - box.height);
                    }, { message: `${word}: at the window's foot` }).toBeLessThan(1);
                    const x = box.x + box.width / 2, y = box.y + box.height / 2;
                    for (const nth of [1, 2]) {
                        await page.touchscreen.tap(x, y);
                        await expect(refused(page), `${word}, tap ${nth}`).toHaveText('Write a note on the stave first.');
                        // (A page scrolls by whole pixels: a part of one can be left under the window's edge.)
                        await expect(refused(page), `${word}, tap ${nth}: the whole of it in sight`).toBeInViewport({ ratio: 0.95 });
                    }
                    expect(await stave(page).getAttribute('aria-label'), `${word}: nothing written, nothing moved`).toBe(before);
                    await expect(page.locator('dialog[open]')).toHaveCount(0);
                    expect(new URL(page.url()).pathname, `${word}: still here`).toBe(NOTATION);
                    // The next is tried afresh: the blue box moved on and back, each said on the stave's own line, takes the words away.
                    await page.locator('#stave-on').click();
                    await page.locator('#stave-back').click();
                }
            });
        }
    });

    test('a tile is off while it works, and keeps the keyboard: two presses make one PDF, and a letter typed while it is made writes no note', async ({ page }) => {
        // What makes a PDF is fetched the first time it is wanted: held here, so that there is a while in which it is being made.
        let fetched!: () => void, go!: () => void;
        const asked = new Promise<void>((resolve) => { fetched = resolve; }), held = new Promise<void>((resolve) => { go = resolve; });
        await page.route(/jspdf[^/]*\.js$/, async (route) => { fetched(); await held; await route.continue(); });
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const before = eventsOf(await boardMusic(page));
        const made: string[] = [];
        page.on('download', (file) => made.push(file.suggestedFilename()));
        // Each PDF made is counted as it is handed over, which is before the tile is on again: a download is told of later.
        await page.evaluate(() => {
            const seen = window as unknown as { pdfs: number }, address = URL.createObjectURL.bind(URL);
            seen.pdfs = 0;
            URL.createObjectURL = (thing: Blob) => { if (thing.type === 'application/pdf') seen.pdfs++; return address(thing); };
        });
        const pdfs = () => page.evaluate(() => (window as unknown as { pdfs: number }).pdfs);
        const pdf = page.locator('#btn-stave-pdf');
        await pdf.focus();
        await page.keyboard.press('Enter');
        await asked;
        await expect(pdf).toHaveAttribute('aria-disabled', 'true');
        await expect(pdf, 'the focus is where it was').toBeFocused();
        expect(await pdf.evaluate((tile) => getComputedStyle(tile).opacity), 'and it is seen to be off').toBe('0.5');
        await page.keyboard.press('Enter');
        await page.keyboard.press('e');
        go();
        await expect(said(page)).toHaveText('The board is saved as a PDF.');
        await expect(pdf).not.toHaveAttribute('aria-disabled');
        await expect(pdf).toBeFocused();
        expect(eventsOf(await boardMusic(page)), 'the tune as it was').toEqual(before);
        // It is on again, and only the first press was taken while it was off: the next PDF is the second.
        await page.keyboard.press('Enter');
        await expect(pdf).not.toHaveAttribute('aria-disabled');
        expect(await pdfs(), 'PDFs made').toBe(2);
        await expect.poll(() => made).toEqual(['my-tune.pdf', 'my-tune.pdf']);
        expect(await pdf.evaluate((tile) => getComputedStyle(tile).opacity), 'on again').toBe('1');
    });

    test('Make my video makes one video, however many times its tile is pressed by the keyboard before the page has gone on', async ({ page }) => {
        await startMaking(page);
        for (const name of ['C', 'E', 'G']) await pitchKey(page, name).click();
        await page.evaluate(() => {
            const seen = window as unknown as { songs: number }, decode = BaseAudioContext.prototype.decodeAudioData;
            seen.songs = 0;
            BaseAudioContext.prototype.decodeAudioData = function (...song: Parameters<typeof decode>) { seen.songs++; return decode.apply(this, song); };
        });
        await page.locator('#btn-stave-video').focus();
        for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
        await expect(page.locator('#result-view')).toBeVisible();
        await expect.poll(() => page.evaluate(() => (window as unknown as { songs: number }).songs)).toBe(1);
        // A second one would be made by now: it is asked for in the same moment as the first.
        await page.waitForTimeout(1500);
        expect(await page.evaluate(() => (window as unknown as { songs: number }).songs), 'songs made').toBe(1);
    });

    test('a PDF that cannot be made says so, on the page and to a reader; and what the last press came to is over when a tile is pressed again', async ({ page }) => {
        // What makes a PDF is fetched the first time it is wanted: here it does not come.
        await page.route(/jspdf[^/]*\.js$/, (route) => route.abort());
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const refused = page.locator('#stave-refused');
        await expect(refused).toBeHidden();
        await page.locator('#btn-stave-pdf').click();
        await expect(refused).toBeVisible();
        await expect(refused).toHaveText('The PDF could not be made.');
        await expect(refused).toBeInViewport({ ratio: 1 });
        await expect(page.locator('#btn-stave-pdf'), 'it may be tried again').not.toHaveAttribute('aria-disabled');
        await page.locator('#btn-stave-practise').click();
        await expect(page.locator('#rhythm-practice')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#rhythm-practice')).toBeHidden();
        await expect(refused).toBeHidden();
    });

    test('a reader has the name of each picture button once, and nothing after it: the same words are under the pointer only', async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'C').click();
        const once = async (buttons: Locator, least: number, where: string) => {
            const all = await buttons.all();
            expect(all.length, where).toBeGreaterThanOrEqual(least);
            for (const button of all) {
                const name = (await button.getAttribute('aria-label'))!;
                await expect(button, where).toHaveAccessibleName(name);
                await expect(button, `${where}: "${name}"`).toHaveAttribute('title', name);
                await expect(button, `${where}: "${name}" is said once`).toHaveAccessibleDescription('');
            }
        };
        await once(page.locator('.stave-uses button'), 4, 'under the stave');
        await page.locator('#btn-stave-practise').click();
        await once(page.locator('#rhythm-practice button[aria-label]'), 2, 'the rhythm');
        await page.locator('#rhythm-practice').getByRole('button', { name: 'Pitch', exact: true }).click();
        await once(page.locator('#pitch-practice button[aria-label]'), 3, 'the pitch');
    });

    for (const [width, height] of [[1280, 720], [1024, 768]] as const) {
        test(`in text twice as large the panel scrolls: nothing on it is squashed under anything else (${width} x ${height})`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await startMaking(page);
            await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
            const { over, scrolls, reached } = await page.locator('.stave-panel').evaluate((panel) => {
                const all = [...panel.querySelectorAll<HTMLElement>('button, select, input, .stave-field > span, .stave-switch > span, .stave-check > span, .rail-lbl')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0);
                const over: string[] = [];
                // One control's own picture, words and box are one thing; so are the four notes', which are laid on their radios.
                const one = (a: Element, b: Element) => a.contains(b) || b.contains(a) || ['label', '.stave-length', '.stave-uses'].some((s) => a.closest(s) && a.closest(s) === b.closest(s));
                all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
                    if (one(a, b)) return;
                    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
                    const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
                    if (w > 2 && h > 3) over.push(`${a.id || a.textContent!.trim()} over ${b.id || b.textContent!.trim()} by ${Math.round(h)} px`);
                }));
                const scrolls = panel.scrollHeight - panel.clientHeight;
                panel.scrollTop = panel.scrollHeight;
                return { over, scrolls, reached: panel.querySelector('.stave-uses')!.getBoundingClientRect().bottom <= panel.getBoundingClientRect().bottom + 1 };
            });
            expect(over).toEqual([]);
            expect(scrolls, 'it is taller than its place').toBeGreaterThan(0);
            expect(reached, 'and its last row can be scrolled to').toBe(true);
        });
    }

    test('forced colours: whether Bell colours is on can be seen, on the screen and not only asked for', async ({ page }) => {
        // The switch is drawn by its ground and its knob, and forced colours paint both out: the browser's own box is drawn there.
        await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
        await startMaking(page);
        const colours = page.getByRole('switch', { name: 'Bell colours' });
        await colours.scrollIntoViewIfNeeded();
        // The three notes beside its words keep their own white ground: their stems are ink, which a dark page would hide.
        expect(await page.locator('#stave-bells').evaluate((s) => getComputedStyle(s).backgroundColor)).toBe('rgb(255, 255, 255)');
        /** The switch as it is seen: how much of it is not the colour most of it is, and the picture itself. */
        const seen = async () => {
            const png = (await colours.screenshot({ animations: 'disabled' })).toString('base64');
            const drawn = await page.evaluate(async (src) => {
                const im = new Image(); im.src = src; await im.decode();
                const c = new OffscreenCanvas(im.naturalWidth, im.naturalHeight), ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0);
                const d = ctx.getImageData(0, 0, c.width, c.height).data, counts = new Map<string, number>();
                for (let i = 0; i < d.length; i += 4) { const key = `${d[i]},${d[i + 1]},${d[i + 2]}`; counts.set(key, (counts.get(key) ?? 0) + 1); }
                return 1 - Math.max(...counts.values()) / (d.length / 4);
            }, `data:image/png;base64,${png}`);
            return { png, drawn };
        };
        const off = await seen();
        await colours.check();
        await page.mouse.move(2, 2);
        const lit = await seen();
        expect(off.drawn, 'off, it is drawn').toBeGreaterThan(0.05);
        expect(lit.drawn, 'on, it is drawn').toBeGreaterThan(0.05);
        expect(lit.png, 'and the two are not one picture').not.toBe(off.png);
        // The knob the page draws for itself elsewhere is not laid over the corner of the browser's box.
        expect(await colours.evaluate((box) => getComputedStyle(box, '::before').display)).toBe('none');
        // The keys, the arrows and Rest are told from the page by their ground alone: here each has an edge that can be seen.
        const edges = await page.locator('.stave-key, .stave-nav, .stave-rest').evaluateAll((all) => all.map((key) => {
            const s = getComputedStyle(key);
            return { key: key.getAttribute('aria-label') ?? key.textContent!.trim(), edge: `${s.borderTopStyle} ${s.borderTopWidth}`, line: s.borderTopColor, ground: s.backgroundColor };
        }));
        expect(edges, 'the two pages\' arrows, the box\'s two, eight pitches and Rest').toHaveLength(13);
        for (const { key, edge, line, ground } of edges) {
            expect(edge, key).toBe('solid 2px');
            expect(contrastRatio(parseColour(line), parseColour(ground)), `${key}: its edge can be seen`).toBeGreaterThanOrEqual(3);
        }
    });

    test('forced colours: "High" on the High C key is whole: the ground the system puts behind the letter under it is not laid over it', async ({ page }) => {
        for (const colorScheme of ['light', 'dark'] as const) {
            await page.emulateMedia({ forcedColors: 'active', colorScheme });
            await startMaking(page);
            const high = page.locator('.stave-key small');
            await expect(high).toHaveText('High');
            await high.scrollIntoViewIfNeeded();
            const clip = (await high.boundingBox())!, drawn = () => page.screenshot({ clip, animations: 'disabled' });
            const asItIs = await drawn();
            // Drawn over everything round it, it is no different; and there is a word there to see.
            await high.evaluate((e) => { e.style.position = 'relative'; e.style.zIndex = '1'; });
            expect((await drawn()).equals(asItIs), `${colorScheme}: nothing is over it`).toBe(true);
            await high.evaluate((e) => { e.style.visibility = 'hidden'; });
            expect((await drawn()).equals(asItIs), `${colorScheme}: it is seen`).toBe(false);
        }
    });

    test('on the narrowest phones Time and Key are on one line, and Bell colours is beside its switch: there the picture stands for the word Time, which is its name still', async ({ page }) => {
        await startMaking(page);
        for (const width of [320, 344, 354, 355, 390]) {
            await page.setViewportSize({ width, height: 740 });
            const seen = await page.locator('.stave-panel').evaluate((panel) => {
                const middle = (e: Element) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
                const [time, key, colours] = ['stave-time', 'stave-key', 'stave-colours'].map((id) => panel.querySelector(`#${id}`)!);
                const words = panel.querySelector('label[for="stave-colours"]')!.lastElementChild!, all = document.createRange();
                all.selectNodeContents(words);
                return { timeAndKey: Math.abs(middle(time) - middle(key)) < 2, linesOfBellColours: new Set([...all.getClientRects()].map((r) => Math.round(r.top))).size, besideItsSwitch: Math.abs(middle(words) - middle(colours)) < 2,
                    theWordTime: panel.querySelector('label[for="stave-time"] > span')!.getBoundingClientRect().width > 1, wide: document.documentElement.scrollWidth - innerWidth };
            });
            expect(seen, `at ${width} px`).toEqual({ timeAndKey: true, linesOfBellColours: 1, besideItsSwitch: true, theWordTime: width > 354, wide: 0 });
            await expect(page.locator('label[for="stave-time"] img'), `at ${width} px: the picture`).toBeVisible();
            await expect(page.getByRole('combobox', { name: 'Time', exact: true })).toBeVisible();
        }
    });

    test('each tile does what its name says: the tune is practised here, the PDF is made, and the video opens', async ({ page }) => {
        await startMaking(page);
        for (const name of ['C', 'E', 'G']) await pitchKey(page, name).click();
        await page.getByRole('button', { name: 'Practise the tune', exact: true }).click();
        await expect(page.locator('#rhythm-practice')).toBeVisible();
        await page.keyboard.press('Escape');
        const pdf = await captureDownload(page, () => page.getByRole('button', { name: 'Make a PDF', exact: true }).click());
        expect(pdf.name).toMatch(/\.pdf$/);
        await page.getByRole('button', { name: 'Make my video', exact: true }).click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
    });
});

test.describe('Notation Create on a phone @notation-make', () => {
    test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });

    test('a tap moves the blue box there without writing (a finger is too broad to choose a line or space); the pitch keys write in it', async ({ page }) => {
        await startMaking(page);
        const at = await onScreen(page, headAt(2, A4));
        await page.touchscreen.tap(at.x, at.y);
        await expect(said(page)).toHaveText('Bar 1, beat 3: empty.');
        await blueBox(page, 'bar 1, beat 3: empty.');
        expect(await boardMusic(page), 'nothing written').toBeUndefined();
        await pitchKey(page, 'C').tap();
        await expect(said(page)).toHaveText('C in bar 1, beat 3.');
        expect(eventsOf(await boardMusic(page))).toEqual([[null, 1], [null, 1], [1, 1], [null, 1]]);
        expect(await stave(page).evaluate((f) => f.scrollWidth - f.clientWidth), 'the board as wide as the phone allows').toBeLessThanOrEqual(0);
        for (const b of await keys(page).getByRole('button').all()) {
            const box = (await b.boundingBox())!;
            expect(Math.min(box.width, box.height), `${await b.getAttribute('aria-label')}: at least 24 px each way`).toBeGreaterThanOrEqual(24);
        }
    });

    test('a note is tapped, then a pitch: it is written at that length; each note is at least 44 px each way, all four in a row over the keys @smoke', async ({ page }) => {
        await startMaking(page);
        await noteLength(page, 2).tap();
        await expect(said(page)).toHaveText('Minim: each new note lasts 2 beats.');
        await pitchKey(page, 'G').tap();
        await expect(said(page)).toHaveText('G, held 2 beats, in bar 1, beat 1.');
        await noteLength(page, 3).tap();
        await pitchKey(page, 'A').tap();
        await expect(said(page)).toHaveText('A, held 3 beats, in bar 1, beat 3.');
        expect(eventsOf(await boardMusic(page)), 'G, scale point 5, a minim; A, scale point 6, a dotted minim; three rests fill bar 2').toEqual([[5, 2], [6, 3], [null, 1], [null, 1], [null, 1]]);
        const tiles = await lengths(page).locator('.stave-length').evaluateAll((ts) => ts.map((t) => {
            const r = t.getBoundingClientRect(), drawn = [...t.querySelectorAll('svg > *')].map((e) => e.getBoundingClientRect()), head = drawn[0];
            return {
                x: r.x, y: r.y, w: r.width, h: r.height, head: head.y + head.height / 2 - r.y,
                before: Math.min(...drawn.map((d) => d.left)) - r.left, after: r.right - Math.max(...drawn.map((d) => d.right)),
            };
        }));
        const under = (await keys(page).boundingBox())!;
        for (const [i, t] of tiles.entries()) {
            expect(Math.min(t.w, t.h), `${NOTE_LENGTHS[i]}: at least 44 px each way`).toBeGreaterThanOrEqual(44);
            // To a hundredth of a pixel. The two are measured by two routes (the page's own, and the test tool's). The first
            // tap brings the tiles into view while the page is still settling, and leaves it at one of two places (the
            // tiles 372 px down the window in two runs of eight here, 100 px in the other six); at one of them Firefox's
            // two routes came 7.6 millionths of a pixel apart, in one run of five. Asked to be equal to the last digit,
            // the test failed on arithmetic, not on the tile.
            const radio = (await noteLength(page, i + 1).boundingBox())!;
            const apart = Math.max(Math.abs(radio.x - t.x), Math.abs(radio.y - t.y), Math.abs(radio.width - t.w), Math.abs(radio.height - t.h));
            expect(apart, `${NOTE_LENGTHS[i]}: the radio button is the whole tile (${JSON.stringify(radio)} against ${JSON.stringify(t)})`).toBeLessThan(0.01);
            expect(t.y, `${NOTE_LENGTHS[i]}: in one row`).toBe(tiles[0].y);
            // The note, its stem and its dot with it, is in the middle of its tile, and the four heads are level.
            expect(Math.abs(t.before - t.after), `${NOTE_LENGTHS[i]}: ${t.before} px before the note and ${t.after} after it`).toBeLessThanOrEqual(1);
            expect(Math.abs(t.head - tiles[0].head), `${NOTE_LENGTHS[i]}: its head level with the first's`).toBeLessThanOrEqual(0.6);
            expect(t.y + t.h, `${NOTE_LENGTHS[i]}: over the keys`).toBeLessThanOrEqual(under.y);
            expect(t.x + t.w, `${NOTE_LENGTHS[i]}: on the screen`).toBeLessThanOrEqual(390);
        }
        // A tap anywhere on a tile chooses it: its picture or its words, not only the middle.
        const minim = tiles[1];
        await page.touchscreen.tap(minim.x + 6, minim.y + minim.h - 6);
        await expect(noteLength(page, 2)).toBeChecked();
        expect(await page.evaluate(() => document.scrollingElement!.scrollWidth), 'no sideways scrolling').toBeLessThanOrEqual(390);
    });
});
