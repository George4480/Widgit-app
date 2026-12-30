// How many cards go across a board's page and how many down, chosen on the page by whoever makes the board: the Grid
// button in the strip over the page, the eight by eight squares it opens (src/workspace/grid-chooser.ts), and the board
// laid again with its cards in their order (chooseBoardGrid, index.tsx).
//
// The owner, 28 December 2026: the grid is not to be settled before you start; you are to be able to change it.
//
// Where the cells of a grid are, and how a board is laid again on another, are tested without a browser in
// test/unit/board-grid.test.ts. Here: a real browser on a built copy of the app. No tablet or phone is used: a finger is
// one the browser is told of.

import { createHash } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import type { BoardGrid } from '../../src/geometry/board-grid';
import { boardCells } from '../../src/geometry/grid-slots';
import type { Box } from '../../src/geometry/keep-shape';
import { captureDownload, hook, openApp, saveProject, undoInfo } from './support/app';
import { createProject, fixtureFile, uploadFiles } from './support/fixtures';
import { expectA4Sheet, readPapers } from './support/pdf';
import { holdFileRead } from './support/hold';
import { revealSettings } from './support/settings';
import { setMode } from './characterisation/c10-11-helpers';
import { makePng } from './characterisation/upload-define-helpers';
import { loadAndWait, saveAnyway } from './migration/helpers';
import { expect, test } from './support/test';

const COMPUTER = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const FIRST: BoardGrid = { across: 4, down: 6 };
const g = (across: number, down: number): BoardGrid => ({ across, down });

/** The Create page of a set of cards, by the id in its address. */
async function start(page: Page, set: 'rhythm' | 'syllables' | 'pitch' | 'handsigns' | 'pitches' | 'notation'): Promise<void> {
    await openApp(page, `/resource-creator-${set}/`);
    await expect(page.locator('#define-symbols-view')).toBeVisible();
    if (set !== 'notation') await expect(gridButton(page)).toBeVisible();
}

const gridButton = (page: Page) => page.locator('#make-grid');
const chooser = (page: Page) => page.locator('#grid-chooser');
const square = (page: Page, { across, down }: BoardGrid): Locator => chooser(page).getByRole('button', { name: `${across} across, ${down} down`, exact: true });
const named = ({ across, down }: BoardGrid) => `Grid: ${across} across, ${down} down`;
const notice = (page: Page) => page.locator('#make-notice');
const said = (page: Page) => page.locator('#resource-live');
const count = (page: Page) => page.locator('#make-page-count');
const undo = (page: Page) => page.locator('#btn-global-undo').click();
const redo = (page: Page) => page.locator('#btn-global-redo').click();

/** Open the squares and press one. The board is on that grid once the button says so. */
async function choose(page: Page, to: BoardGrid): Promise<void> {
    await gridButton(page).click();
    await square(page, to).click();
    await expect(chooser(page)).toBeHidden();
    await onGrid(page, to);
}
const onGrid = (page: Page, to: BoardGrid) => expect(gridButton(page)).toHaveAccessibleName(named(to));

/** Every card's box, page by page. */
const boxes = async (page: Page): Promise<Box[][]> => (await hook(page, 'getPages')).map((p) => p.tiles.map(({ x, y, width, height }) => ({ x, y, width, height })));
/** What is on each card, page by page: the same picture gives the same few letters. */
const pictures = async (page: Page): Promise<string[][]> => (await hook(page, 'getTilePictures')).map((p) => p.map((url) => createHash('sha256').update(url ?? '').digest('hex').slice(0, 8)));

/** `n` more cards from the tray, one after another in its order. */
async function put(page: Page, n: number): Promise<void> {
    const tray = page.locator('#resource-tray .tray-card'), before = (await boxes(page)).flat().length, kinds = await tray.count();
    for (let i = before; i < before + n; i++) await tray.nth(i % kinds).click();
    await expect.poll(async () => (await boxes(page)).flat().length).toBe(before + n);
}

/** `cards` square cards one after another on a grid: each page's cells as far as they go. */
function laid(cards: number, on: BoardGrid): Box[][] {
    const cells = boardCells(on), pages: Box[][] = [];
    for (let i = 0; i < cards; i += cells.length) pages.push(cells.slice(0, cards - i));
    return pages.length > 0 ? pages : [[]];
}
const onPages = (order: readonly string[], on: BoardGrid): string[][] => laid(order.length, on).map((p, i) => order.slice(i * on.across * on.down, i * on.across * on.down + p.length));

/** The board: `order`'s cards one after another in the cells of `on`, on as many pages as they need, and the strip says so. */
async function holds(page: Page, order: readonly string[], on: BoardGrid): Promise<void> {
    await onGrid(page, on);
    await expect.poll(() => boxes(page), `on ${on.across} x ${on.down}`).toEqual(laid(order.length, on));
    expect(await pictures(page), 'every card, in its order').toEqual(onPages(order, on));
    await expect(count(page)).toHaveText(new RegExp(` / ${laid(order.length, on).length}$`));
}

/**
 * The next picture that the page draws for itself, or reads from a file that was chosen, held until what is returned is
 * called; `held` waits for the page to ask for it.
 */
async function holdPicture(page: Page, from: 'drawn' | 'file'): Promise<{ held(): Promise<unknown>; release(): Promise<void> }> {
    await page.evaluate((scheme) => {
        const proto = HTMLImageElement.prototype, own = Object.getOwnPropertyDescriptor(proto, 'src')!;
        Object.defineProperty(proto, 'src', {
            ...own,
            set(this: HTMLImageElement, value: string) {
                if (!value.startsWith(scheme)) { own.set!.call(this, value); return; }
                Object.defineProperty(proto, 'src', own);
                (window as any).goOn = () => own.set!.call(this, value);
            },
        });
    }, from === 'drawn' ? 'data:' : 'blob:');
    return { held: () => page.waitForFunction(() => !!(window as any).goOn), release: () => page.evaluate(() => (window as any).goOn()) };
}

/** The card in a place taken off the board. */
async function takeOff(page: Page, place: Box): Promise<void> {
    const before = (await boxes(page)).flat().length, scale = (await page.locator('#define-canvas').boundingBox())!.width / 794;
    await page.locator('#define-canvas').click({ position: { x: (place.x + place.width / 2) * scale, y: (place.y + place.height / 2) * scale } });
    await page.locator('#btn-delete-symbol').click();
    await expect.poll(async () => (await boxes(page)).flat().length).toBe(before - 1);
}
/** A page of the board turned to, by the ways between pages. */
async function turnTo(page: Page, n: number): Promise<void> {
    for (;;) {
        const at = Number(/^Page (\d+)/.exec((await count(page).textContent())!)![1]);
        if (at === n) return;
        await page.locator(at < n ? '#make-next' : '#make-prev').click();
        await expect(count(page)).toHaveText(new RegExp(`^Page ${at < n ? at + 1 : at - 1} `));
    }
}
/** The middle of a card's box, where it is on the screen. */
async function middleOf(page: Page, box: Box): Promise<{ x: number; y: number }> {
    const canvas = (await page.locator('#define-canvas').boundingBox())!, scale = canvas.width / 794;
    return { x: canvas.x + (box.x + box.width / 2) * scale, y: canvas.y + (box.y + box.height / 2) * scale };
}

/** A finger put down on the first point and drawn over the rest, as the browser is told of one. What is returned lifts it. */
async function fingerDown(page: Page, ...points: { x: number; y: number }[]): Promise<() => Promise<void>> {
    const cdp = await page.context().newCDPSession(page);
    const at = (p: { x: number; y: number }) => [{ x: p.x, y: p.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(points[0]) });
    for (const p of points.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) });
    return async () => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach();
    };
}
/** ... and lifted. */
const finger = async (page: Page, ...points: { x: number; y: number }[]) => (await fingerDown(page, ...points))();
/**
 * Two taps, or two presses of the mouse, at one place: the second within the time in which a browser counts two as one
 * double press, by the times they are given, however slow the machine is, and a little beside the first, as no hand finds
 * the same point twice; and that time over. (Or as many as there are `times`, in seconds from the first.)
 */
async function pressTwice(page: Page, by: 'finger' | 'mouse', at: { x: number; y: number }, times: readonly number[] = [0, 0.15]): Promise<void> {
    const browser = await page.context().newCDPSession(page), from = Date.now() / 1000, off = by === 'finger' ? { x: 9, y: 7 } : { x: 2, y: 1 };
    for (const [nth, time] of times.map((after) => from + after).entries()) {
        const here = nth % 2 === 0 ? at : { x: at.x + off.x, y: at.y + off.y };
        if (by === 'finger') {
            await browser.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [here], timestamp: time });
            await browser.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: time + 0.04 });
        } else {
            const press = { ...here, button: 'left', clickCount: nth + 1 } as const;
            await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...press, timestamp: time });
            await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...press, timestamp: time + 0.04 });
        }
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
    await browser.detach();
    await expect.poll(() => Date.now() / 1000, { message: 'they are over', intervals: [50] }).toBeGreaterThan(from + times[times.length - 1] + 0.55);
}
/** From now on: the presses that fall on the page behind the squares, and not on them or on the button that opens them. */
async function listenBehind(page: Page): Promise<() => Promise<string[]>> {
    await page.evaluate(() => {
        const heard: string[] = (window as any).heardBehind = [];
        for (const press of ['touchstart', 'mousedown', 'click']) document.addEventListener(press, (e) => {
            const on = e.target as Element;
            if (!on.closest('#grid-chooser, #make-grid')) heard.push(`${press}: ${on.id || on.className || on.tagName}`);
        }, true);
    });
    return () => page.evaluate(() => (window as any).heardBehind.splice(0));
}
/** A square that stands over one of the board's first cards as its own grid lays them: what is behind it once it is taken. */
async function overACard(page: Page, cards: number): Promise<BoardGrid> {
    const sheet = (await page.locator('#define-canvas').boundingBox())!, scale = sheet.width / 794;
    const middles = await page.locator('#grid-squares > button').evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
    return middles.map((at, i) => ({ to: g(i % 8 + 1, Math.floor(i / 8) + 1), x: (at.x - sheet.x) / scale, y: (at.y - sheet.y) / scale }))
        .find(({ to, x, y }) => boardCells(to).slice(0, cards).some((c) => x > c.x + 9 && x < c.x + c.width - 9 && y > c.y + 9 && y < c.y + c.height - 9))!.to;
}
/**
 * What is on each sheet of a board's PDF, read off its picture: whether anything is in each of the grid's places; and of
 * its paper between them the darkest that it is, and the shade that most of it is (255 is white).
 */
async function printed(page: Page, on: BoardGrid): Promise<{ places: boolean[]; paper: number; shade: number }[]> {
    const pdf = await captureDownload(page, () => page.locator('#btn-download-pdf').click());
    const sheets = [...pdf.buffer.toString('latin1').matchAll(/\xff\xd8\xff[\s\S]*?\xff\xd9(?=\s*endstream)/g)].map((m) => Buffer.from(m[0], 'latin1').toString('base64'));
    return page.evaluate(({ sheets, cells }) => Promise.all(sheets.map(async (jpeg) => {
        const img = new Image();
        img.src = `data:image/jpeg;base64,${jpeg}`;
        await img.decode();
        const pen = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d', { willReadFrequently: true })!;
        pen.drawImage(img, 0, 0);
        const places = cells.map(({ x, y, width, height }) => pen.getImageData(x, y, width, height).data.some((v) => v < 100));
        // (A place that is empty is paper too.)
        const cards = cells.filter((_, i) => places[i]), { data } = pen.getImageData(0, 0, img.width, img.height);
        const shades = Array.from({ length: 256 }, () => 0);
        let paper = 255;
        for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
            // (A JPEG's edges ripple as far as the squares of 16 pixels that it is made of.)
            if (cards.some((c) => x > c.x - 17 && x < c.x + c.width + 17 && y > c.y - 17 && y < c.y + c.height + 17)) continue;
            const here = Math.min(...data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));
            paper = Math.min(paper, here);
            shades[here]++;
        }
        return { places, paper, shade: shades.indexOf(Math.max(...shades)) };
    })), { sheets, cells: boardCells(on) });
}
const centre = async (of: Locator) => { await of.scrollIntoViewIfNeeded(); const b = (await of.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/** How far the block that is lit goes across and down, and the two numbers over the squares. */
const lit = (page: Page) => page.evaluate(() => {
    const all = [...document.querySelectorAll('#grid-squares > button')], on = all.flatMap((b, i) => (b.classList.contains('is-in') ? [i] : []));
    const across = Math.max(...on.map((i) => i % 8)) + 1, down = Math.max(...on.map((i) => Math.floor(i / 8))) + 1;
    return { across, down, whole: on.length === across * down, numbers: [...document.querySelectorAll('#grid-shown b')].map((b) => Number(b.textContent)), page: document.querySelectorAll('#grid-shown > svg g rect').length };
});
const block = ({ across, down }: BoardGrid) => ({ across, down, whole: true, numbers: [across, down], page: across * down });

test.describe('The grid of a board of cards @board-grid', () => {
    test.use({ viewport: COMPUTER });

    test('before the first card: the page has the places chosen, the cards go into them, and a full page says a bigger grid is a way on @smoke', async ({ page }) => {
        await start(page, 'syllables');
        await onGrid(page, FIRST);
        await choose(page, g(3, 2));
        await expect(said(page)).toHaveText('Grid: 3 across, 2 down.');
        await put(page, 6);
        const six = (await pictures(page)).flat();
        await holds(page, six, g(3, 2));

        await page.locator('#resource-tray .tray-card').first().click();
        await expect(notice(page)).toHaveText('Every slot is full. Add a page, or choose a bigger grid, to keep going.');
        expect((await boxes(page)).flat(), 'nothing is placed').toHaveLength(6);
        // The bigger grid has room for it at once.
        await choose(page, g(3, 3));
        await expect(notice(page), 'the words are gone with the press').toBeHidden();
        await put(page, 1);
        await holds(page, [...six, six[6 % 8] ?? (await pictures(page)).flat()[6]], g(3, 3));
        await expect(said(page)).toHaveText(/ placed in slot 7 of 9\.$/);
    });

    test('the places nothing is in yet are drawn on the page, as many as the grid has', async ({ page }) => {
        await start(page, 'rhythm');
        /** Whether a cell's dashed edge is drawn: its colour along a third of the cell's top. (Another grid's upright
            lines cross that line too, a pixel or two of it each.) */
        const drawn = (cells: readonly Box[]) => page.evaluate((boxes) => {
            const canvas = document.querySelector<HTMLCanvasElement>('#define-canvas')!, ctx = canvas.getContext('2d')!, scale = canvas.width / 794;
            return boxes.map((b) => {
                const row = ctx.getImageData(Math.round(b.x * scale), Math.round(b.y * scale), Math.round(b.width * scale), 1).data;
                let dashes = 0;
                for (let i = 0; i < row.length; i += 4) if (Math.abs(row[i] - 185) + Math.abs(row[i + 1] - 182) + Math.abs(row[i + 2] - 214) < 40) dashes++;
                return dashes > row.length / 4 / 3;
            });
        }, cells);
        for (const to of [FIRST, g(2, 3), g(7, 5)]) {
            if (to !== FIRST) await choose(page, to);
            await expect.poll(async () => (await drawn(boardCells(to))).every(Boolean), `${to.across} x ${to.down}: each place is drawn`).toBe(true);
        }
        // And nowhere else: of the first grid's rows, only those the new grid has a line at.
        const now = new Set(boardCells(g(7, 5)).map((c) => c.y));
        const gone = boardCells(FIRST).filter((c) => ![...now].some((y) => Math.abs(y - c.y) < 6));
        expect(gone.length, 'some of the first grid\'s places are not the new one\'s').toBeGreaterThan(8);
        expect(await drawn(gone), 'the first grid\'s are gone').toEqual(gone.map(() => false));
        await put(page, 2);
        expect(await drawn(boardCells(g(7, 5)).slice(0, 3)), 'a card takes its place\'s line with it').toEqual([false, false, true]);
    });

    test('with cards on the board: each keeps its place in the order, none is lost, and pages come and go as they need them', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 10);
        const order = (await pictures(page)).flat();
        expect(new Set(order.slice(0, 8)).size, 'eight cards that can be told apart').toBe(8);
        await holds(page, order, FIRST);
        for (const [to, words] of [
            [g(5, 3), '10 cards on 1 page.'], [g(8, 8), '10 cards on 1 page.'], [g(2, 2), '10 cards on 3 pages.'], [g(1, 8), '10 cards on 2 pages.'],
            [g(1, 1), '10 cards on 10 pages.'], [g(7, 1), '10 cards on 2 pages.'], [FIRST, '10 cards on 1 page.'],
        ] as const) {
            await choose(page, to);
            await holds(page, order, to);
            await expect(said(page)).toHaveText(`${named(to)}. ${words}`);
        }
        // The next card goes on from the last, and is one more card on the grid after.
        await put(page, 1);
        await choose(page, g(3, 4));
        await holds(page, (await pictures(page)).flat(), g(3, 4));
        expect((await pictures(page)).flat().slice(0, 10)).toEqual(order);
    });

    test('one press of Undo takes back the grid with all that it moved, pages and all, and Redo does it again', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 9);
        const order = (await pictures(page)).flat(), before = (await undoInfo(page)).depth;
        await choose(page, g(2, 2));
        expect((await undoInfo(page)).depth, 'one step').toBe(before + 1);
        await choose(page, g(6, 1));
        await undo(page);
        await holds(page, order, g(2, 2));
        await undo(page);
        await holds(page, order, FIRST);
        await redo(page);
        await holds(page, order, g(2, 2));
        await redo(page);
        await holds(page, order, g(6, 1));
        // After Undo a grid can be chosen as at any time.
        await undo(page);
        await choose(page, g(5, 5));
        await holds(page, order, g(5, 5));
        await undo(page);
        await holds(page, order, g(2, 2));

        // On a board with nothing on it too. It begins on the grid the last one was left on: not the one Undo took back.
        await start(page, 'syllables');
        await holds(page, [], g(2, 2));
        await choose(page, g(5, 5));
        await undo(page);
        await holds(page, [], g(2, 2));
        await redo(page);
        await holds(page, [], g(5, 5));
        await start(page, 'syllables');
        await holds(page, [], g(5, 5));
    });

    // A page's paper was a picture made anew for each: with a page for every card, Undo of a grid put them back one after
    // another, in a second or more on a slow computer. What was pressed in that time was done to the part that was back.
    test('Undo and Redo put a board of many pages back in one go: there is nothing in between to press on, and Save pressed at once has every card', async ({ page }) => {
        test.setTimeout(90_000);
        await start(page, 'syllables');
        await put(page, 24);
        const order = (await pictures(page)).flat();
        /** Pressed, and then Save as soon as any other press can come: the file, and how the board stood at each moment since. */
        const saveAfter = async (button: 'undo' | 'redo') => {
            const { buffer } = await captureDownload(page, () => page.evaluate((id) => {
                const press = (what: string) => document.querySelector<HTMLElement>(what)!.click();
                const stood: string[] = (window as any).stood = [], turn = new MessageChannel();
                const pages = () => (window as any).__seesongTest.getPages() as { tiles: unknown[] }[];
                let until = Infinity;
                turn.port1.onmessage = () => {
                    const now = pages(), as = `${now.length} pages, ${now.reduce((n, p) => n + p.tiles.length, 0)} cards`;
                    if (stood[stood.length - 1] !== as) stood.push(as);
                    if (until === Infinity) {
                        until = performance.now() + 1000;
                        press('#btn-global-save');
                        // A board that came from a file has no times yet, and is asked about first.
                        [...document.querySelectorAll<HTMLElement>('.warning-modal-overlay .warning-modal-buttons button')].find((b) => b.textContent!.includes('Export Anyway'))?.click();
                    }
                    if (performance.now() < until) turn.port2.postMessage(null);
                };
                press(id);
                turn.port2.postMessage(null);
            }, `#btn-global-${button}`));
            const file = JSON.parse(buffer.toString('utf8'));
            return { file: `${file.pages.length} pages, ${file.pages.reduce((n: number, p: any) => n + p.symbols.length, 0)} cards`, stood: await page.evaluate(() => (window as any).stood) };
        };
        const many = '24 pages, 24 cards', one = '1 pages, 24 cards';
        await choose(page, g(1, 1));
        expect(await saveAfter('undo')).toEqual({ file: one, stood: [one] });
        expect(await saveAfter('redo')).toEqual({ file: many, stood: [many] });
        await holds(page, order, g(1, 1));
        await choose(page, g(5, 5));
        expect(await saveAfter('undo')).toEqual({ file: many, stood: [many] });
        await holds(page, order, g(1, 1));

        // So it is where the last blank page made was another board's, of another size: this one's is ready before Undo asks for it.
        await choose(page, g(5, 5));
        const file = await saveAnyway(page);
        await loadAndWait(page, JSON.stringify({ ...file, pages: file.pages.map((p: any) => ({ ...p, width: 980 })) }), { name: 'wider.json' });
        await page.locator('#make-add-page').click();
        await expect(count(page)).toHaveText('Page 2 / 2');
        await loadAndWait(page, JSON.stringify(file), { name: 'many.json' });
        await choose(page, g(1, 1));
        await choose(page, g(5, 5));
        await holds(page, order, g(5, 5));
        expect(await saveAfter('undo')).toEqual({ file: many, stood: [many] });
        await holds(page, order, g(1, 1));
    });

    test('a page that a grid began goes on from the one before it, whatever is taken off either of them; one that a teacher began does not, however full the one before it gets', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 10);
        const order = (await pictures(page)).flat(), four = boardCells(g(2, 2));
        await choose(page, g(2, 2));
        // The last card of the first page, and both of the third's.
        await takeOff(page, four[3]);
        await turnTo(page, 3);
        await takeOff(page, four[1]);
        await takeOff(page, four[0]);
        expect((await boxes(page)).map((p) => p.length)).toEqual([3, 4, 0]);
        await choose(page, FIRST);
        const seven = order.slice(0, 8).filter((_, i) => i !== 3);
        await holds(page, seven, FIRST);
        await expect(said(page)).toHaveText(`${named(FIRST)}. 7 cards on 1 page.`);

        // Add page, with room on the page before; and that page filled since.
        await page.locator('#make-add-page').click();
        await put(page, 2);
        await choose(page, g(2, 4));
        expect((await boxes(page)).map((p) => p.length)).toEqual([7, 2]);
        await turnTo(page, 1);
        await put(page, 1);
        expect((await boxes(page)).map((p) => p.length)).toEqual([8, 2]);
        await choose(page, FIRST);
        expect((await boxes(page)).map((p) => p.length), 'it is a page of its own still').toEqual([8, 2]);
        // (On the first grid the file says nothing of the grid itself but what its pages are.)
        expect((await saveAnyway(page)).gridConfig.board).toEqual({ ...FIRST, runsOn: [false] });
    });

    test('grids tried one after another: the one it had puts every card back, with the place left empty between two; a card put down since goes on from there', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 6);
        await takeOff(page, boardCells(FIRST)[2]);
        const board = await boxes(page), five = await pictures(page);
        expect(board[0], 'the third place is empty').toEqual(boardCells(FIRST).slice(0, 6).filter((_, i) => i !== 2));

        for (const to of [g(5, 3), g(2, 2), g(3, 8)]) { await choose(page, to); await holds(page, five.flat(), to); }
        await choose(page, FIRST);
        await expect.poll(() => boxes(page), 'the board it was').toEqual(board);
        expect(await pictures(page)).toEqual(five);
        // The same grid again changes nothing on the board.
        await choose(page, FIRST);
        expect(await boxes(page)).toEqual(board);
        // So it does where Undo was pressed among them.
        for (const to of [g(3, 4), g(2, 2)]) await choose(page, to);
        await undo(page);
        await holds(page, five.flat(), g(3, 4));
        await choose(page, FIRST);
        await expect.poll(() => boxes(page), 'the board it was, after Undo too').toEqual(board);

        // With a card put down since, the board is a new one: its cards follow one another on the grids after.
        await put(page, 1);
        expect((await boxes(page))[0][5], 'it goes into the empty place').toEqual(boardCells(FIRST)[2]);
        await choose(page, g(3, 2));
        const now = (await pictures(page)).flat();
        await holds(page, now, g(3, 2));
        expect(now, 'read as it stands on the page').toEqual([five[0][0], five[0][1], now[2], ...five[0].slice(2)]);
    });

    test('a board that is opened is not taken for the one a grid was just tried on, however alike the two are', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 6);
        await takeOff(page, boardCells(FIRST)[2]);
        await choose(page, g(5, 3));
        const order = (await pictures(page)).flat(), file = await saveAnyway(page);
        await loadAndWait(page, JSON.stringify(file), { name: 'the-same.json' });
        await holds(page, order, g(5, 3));
        // The empty place was the other board's: this one never had it.
        await choose(page, FIRST);
        await holds(page, order, FIRST);
    });

    test('a card held by the mouse while a grid is chosen by the keyboard goes where the grid puts it, and stays there', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 3);
        const order = (await pictures(page)).flat(), at = await middleOf(page, boardCells(FIRST)[1]);
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move(at.x + 24, at.y + 16, { steps: 3 });
        const held = await boxes(page);
        expect(held[0][1], 'it is being moved').not.toEqual(boardCells(FIRST)[1]);
        await gridButton(page).focus();
        for (const key of ['Enter', 'ArrowRight', 'Enter']) await page.keyboard.press(key);
        await holds(page, order, g(5, 6));
        await page.mouse.move(at.x + 90, at.y + 70, { steps: 3 });
        await page.mouse.up();
        await holds(page, order, g(5, 6));
        // Letting go is no change of its own. One Undo is the grid's, and gives the card where the hand had it; the next is
        // the hand's.
        await undo(page);
        await onGrid(page, FIRST);
        await expect.poll(() => boxes(page)).toEqual(held);
        await undo(page);
        await holds(page, order, FIRST);
    });

    test('a grid chosen while pictures of the teacher\'s own are being read: they go into its places, after the cards', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 3);
        const three = (await pictures(page)).flat();
        // They are read too quickly to step in between, so the first of them is held.
        const reading = await holdPicture(page, 'file');
        const even = (colour: number) => makePng(60, 60, () => [colour, 40, 40]);
        await page.locator('#make-own-picture-files').setInputFiles([200, 100].map((c) => ({ name: `${c}.png`, mimeType: 'image/png', buffer: even(c) })));
        await reading.held();
        await choose(page, g(2, 2));
        expect((await boxes(page)).map((p) => p.length), 'they are not on the board yet').toEqual([3]);
        await reading.release();
        await expect.poll(async () => (await boxes(page)).map((p) => p.length)).toEqual([4, 1]);
        const order = (await pictures(page)).flat();
        expect(order.slice(0, 3)).toEqual(three);
        await holds(page, order, g(2, 2));
    });

    test('the page looked at is the one its cards are on now, and none is left selected', async ({ page }) => {
        await start(page, 'syllables');
        await choose(page, g(2, 2));
        await put(page, 4);
        for (let i = 0; i < 2; i++) { await page.locator('#make-add-page').click(); await put(page, 4); }
        await expect(count(page)).toHaveText('Page 3 / 3');
        const at = await middleOf(page, boardCells(g(2, 2))[0]);
        await page.mouse.click(at.x, at.y);
        await expect.poll(async () => (await hook(page, 'getUi')).selected).toEqual([0]);
        await choose(page, g(2, 4));
        await expect(count(page), 'the ninth card is on the second page').toHaveText('Page 2 / 2');
        expect((await hook(page, 'getUi')).selected, 'nothing is selected').toEqual([]);
        await page.locator('#btn-delete-symbol').click();
        expect((await boxes(page)).flat(), 'so Delete takes nothing').toHaveLength(12);
        await choose(page, g(2, 2));
        await expect(count(page)).toHaveText('Page 3 / 3');
        // Looked at from its foot, which smaller cards leave bare: it is seen from its head again.
        const paper = page.locator('#define-canvas-container');
        await paper.evaluate((p) => p.scrollTo(0, p.scrollHeight));
        expect(await paper.evaluate((p) => p.scrollTop)).toBeGreaterThan(100);
        await choose(page, g(4, 4));
        expect(await paper.evaluate((p) => p.scrollTop)).toBe(0);
        await expect(count(page)).toHaveText('Page 1 / 1');
        await expect(page.locator('#make-prev')).toHaveAttribute('aria-disabled', 'true');
        await expect(page.locator('#make-next')).toHaveAttribute('aria-disabled', 'true');
    });

    test('a page turned to between two grids is where the next one is looked at, and where Undo and Redo go back to', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 24);
        const at = (page_: number, of: number) => expect(count(page)).toHaveText(`Page ${page_} / ${of}`);
        await choose(page, g(2, 2));
        await at(1, 6);
        await turnTo(page, 4);
        await choose(page, g(4, 2));
        await at(2, 3);     // the 13th card, the first of the fourth page, is on its second
        // The same cards are looked at while no page is turned: not the first of the page they are on now, the 9th.
        await choose(page, g(2, 2));
        await at(4, 6);
        await choose(page, g(4, 2));
        await turnTo(page, 3);
        await choose(page, g(2, 2));
        await at(5, 6);     // the 17th
        await choose(page, FIRST);
        await at(1, 1);
        await undo(page);
        await at(5, 6);
        await undo(page);
        await at(3, 3);
        await redo(page);
        await at(5, 6);
    });
});

test.describe('The squares that Grid opens @board-grid', () => {
    test.use({ viewport: COMPUTER });

    test('by the keyboard: Enter opens them on the board\'s own grid, the arrows and Home, End, Page Up and Page Down move, Enter takes one, Escape none; and no key of theirs reaches the board behind', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 3);
        const order = (await pictures(page)).flat(), { depth } = await undoInfo(page);
        await gridButton(page).focus();
        await page.keyboard.press('Enter');
        await expect(chooser(page)).toBeVisible();
        await expect(square(page, FIRST)).toBeFocused();
        await expect(square(page, FIRST)).toHaveAttribute('aria-current', 'true');
        expect(await chooser(page).locator('#grid-squares > button[aria-current]').count(), 'and no other').toBe(1);
        expect(await lit(page)).toEqual(block(FIRST));
        for (const [key, to] of [
            ['ArrowRight', g(5, 6)], ['ArrowUp', g(5, 5)], ['Home', g(1, 5)], ['ArrowLeft', g(1, 5)], ['End', g(8, 5)], ['ArrowRight', g(8, 5)],
            ['PageDown', g(8, 8)], ['ArrowDown', g(8, 8)], ['PageUp', g(8, 1)], ['ArrowUp', g(8, 1)], ['ArrowLeft', g(7, 1)], ['ArrowDown', g(7, 2)],
        ] as const) {
            await page.keyboard.press(key);
            await expect(square(page, to), key).toBeFocused();
            expect(await lit(page), `${key}: the block goes with it`).toEqual(block(to));
        }
        // One stop for Tab among the squares, and Close the other: Tab goes to it and back.
        await page.keyboard.press('Shift+Tab');
        await expect(page.locator('#grid-close')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(square(page, g(7, 2))).toBeFocused();
        // Undo, Redo, Delete and Backspace are the page's keys for the board, which is behind. (Each is looked at by
        // itself: a Redo would put back what an Undo had taken.)
        for (const key of ['Control+z', 'Control+y', 'Delete', 'Backspace']) {
            await page.keyboard.press(key);
            expect((await undoInfo(page)).depth, `${key}: nothing was done`).toBe(depth);
            expect((await pictures(page)).flat(), key).toEqual(order);
        }
        await page.keyboard.press('Escape');
        await expect(chooser(page)).toBeHidden();
        await expect(gridButton(page), 'the focus is back on Grid').toBeFocused();
        await holds(page, order, FIRST);

        // It opens on the board's own grid again, not where it was left; and Enter takes the square it is on.
        await page.keyboard.press('Enter');
        await expect(square(page, FIRST)).toBeFocused();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await expect(chooser(page)).toBeHidden();
        await holds(page, order, g(5, 6));
        await expect(gridButton(page)).toBeFocused();
        await page.keyboard.press('Space');
        await expect(square(page, g(5, 6))).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('Space');
        await holds(page, order, g(5, 5));
    });

    test('with a mouse: the block follows it, a press may be moved before it is let go, and Close and a press beside them change nothing', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 3);
        const order = (await pictures(page)).flat();
        await gridButton(page).click();
        await square(page, g(6, 2)).hover();
        expect(await lit(page)).toEqual(block(g(6, 2)));
        await page.locator('#grid-close').hover();
        expect(await lit(page), 'off the squares: the board\'s own again').toEqual(block(FIRST));
        // Pressed on one, moved to another, let go there.
        const from = await centre(square(page, g(2, 2))), to = await centre(square(page, g(3, 1)));
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 3 });
        expect(await lit(page)).toEqual(block(g(3, 1)));
        await page.mouse.up();
        await expect(chooser(page)).toBeHidden();
        await holds(page, order, g(3, 1));

        await gridButton(page).click();
        await square(page, g(8, 8)).hover();
        await page.locator('#grid-close').click();
        await expect(chooser(page)).toBeHidden();
        await holds(page, order, g(3, 1));
        // A press beside them, over a card in the tray: they close, and the card is not placed.
        await gridButton(page).click();
        const card = await centre(page.locator('#resource-tray .tray-card').last());
        await page.mouse.click(card.x, card.y);
        await expect(chooser(page)).toBeHidden();
        await holds(page, order, g(3, 1));
        // What was pointed at last is not there the next time.
        await gridButton(page).click();
        await page.mouse.move(5, 5);
        expect(await lit(page)).toEqual(block(g(3, 1)));
    });

    // They come and go under the press that opens them or takes one, so the second of a double press falls on what is there
    // then: a square nobody chose, or whatever stood behind them.
    test('a mouse\'s double press does what one does: on Grid it opens them, on a square it takes that one, on Close and beside them it puts them away, and the page behind hears nothing of it; the next press is one of its own', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 3);
        const order = (await pictures(page)).flat(), behind = await listenBehind(page), button = await centre(gridButton(page));
        await pressTwice(page, 'mouse', button);
        await expect(chooser(page), 'Grid').toBeVisible();
        const to = await overACard(page, 3), at = await centre(square(page, to));
        await pressTwice(page, 'mouse', at);
        await expect(chooser(page), 'a square').toBeHidden();
        await holds(page, order, to);
        expect((await hook(page, 'getUi')).selected, 'the card behind it is not pressed').toEqual([]);
        await expect(gridButton(page), 'and the focus stays on Grid').toBeFocused();
        for (const [what, place] of [['Close', () => centre(page.locator('#grid-close'))], ['beside them', () => centre(page.locator('#resource-tray .tray-card').first())]] as const) {
            await page.mouse.click(button.x, button.y);
            await expect(chooser(page)).toBeVisible();
            await pressTwice(page, 'mouse', await place());
            await expect(chooser(page), what).toBeHidden();
            await holds(page, order, to);
        }
        expect(await behind()).toEqual([]);
        // A press right after, at the same place, that the computer does not count with it.
        await page.mouse.click(button.x, button.y);
        await square(page, to).click();
        await page.mouse.click(at.x, at.y);
        await expect.poll(async () => (await hook(page, 'getUi')).selected, 'the card there is pressed now').toHaveLength(1);
        expect((await behind()).length).toBeGreaterThan(0);
        // And two quick presses on a card of the tray, where the squares were last put away, are two cards.
        await choose(page, FIRST);
        const card = await centre(page.locator('#resource-tray .tray-card').first());
        await page.mouse.click(button.x, button.y);
        await expect(chooser(page)).toBeVisible();
        await page.mouse.click(card.x, card.y);
        await expect(chooser(page)).toBeHidden();
        await holds(page, order, FIRST);
        await pressTwice(page, 'mouse', card);
        await expect.poll(async () => (await boxes(page)).flat().length).toBe(5);
    });

    test('Enter held down opens them once, and takes a square once', async ({ page }) => {
        await start(page, 'syllables');
        await gridButton(page).focus();
        const hold = async () => { for (let i = 0; i < 6; i++) await page.keyboard.down('Enter'); };   // the first, and what a held key sends after it
        const { depth } = await undoInfo(page);
        await hold();
        await expect(chooser(page)).toBeVisible();
        await onGrid(page, FIRST);
        await page.keyboard.up('Enter');
        expect((await undoInfo(page)).depth, 'no grid was taken').toBe(depth);
        await page.keyboard.press('ArrowLeft');
        await hold();
        await onGrid(page, g(3, 6));
        await expect(chooser(page)).toBeHidden();
        await page.keyboard.up('Enter');
        await expect(chooser(page)).toBeHidden();
        expect((await undoInfo(page)).depth).toBe(depth + 1);
        // Another key held down is no press of theirs: Tab goes on past Grid.
        await page.keyboard.press('Shift+Tab');
        for (let i = 0; i < 2; i++) await page.keyboard.down('Tab');
        await page.keyboard.up('Tab');
        await expect(page.locator('#make-prev')).toBeFocused();
    });

    test('they are for the board on show: they go when its video comes, or when another board is opened; and the grid that came with that one is not taken for a choice made here', async ({ page }) => {
        await start(page, 'pitch');
        await choose(page, g(3, 2));
        await put(page, 4);
        const other = await saveAnyway(page);
        await start(page, 'pitch');
        await choose(page, g(6, 2));
        await put(page, 2);
        // Video, and Grid before it is made.
        const opened = await page.evaluate(async () => {
            document.getElementById('btn-make-video')!.click();
            await new Promise((done) => setTimeout(done));
            document.getElementById('make-grid')!.click();
            return (document.getElementById('grid-chooser') as HTMLDialogElement).open && (window as any).__seesongTest.getView().view;
        });
        expect(opened, 'they are open while it is being made').toBe('define-symbols-view');
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await expect(chooser(page)).toBeHidden();
        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await onGrid(page, g(6, 2));
        // A square pressed then comes too late: the board stays as its video was made from it, and nothing is said.
        const made = await boxes(page);
        await page.evaluate(async () => {
            document.getElementById('btn-make-video')!.click();
            await new Promise((done) => setTimeout(done));
            document.getElementById('make-grid')!.click();
            document.querySelector<HTMLElement>('#grid-squares > button')!.click();
        });
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await expect(page.locator('#btn-make-video')).toBeEnabled();
        await expect(said(page)).not.toHaveText(/^Grid/);
        await page.locator('#back-to-sync-from-result').click();
        await onGrid(page, g(6, 2));
        expect(await boxes(page)).toEqual(made);

        const read = await holdFileRead(page, 'other.json', 0, 'text');
        const opens = loadAndWait(page, JSON.stringify(other), { name: 'other.json' });
        await read.reached();
        await gridButton(page).click();
        await expect(chooser(page)).toBeVisible();
        await read.release();
        await opens;
        await onGrid(page, g(3, 2));
        await expect(chooser(page)).toBeHidden();
        await start(page, 'pitch');
        await onGrid(page, g(6, 2));
    });

    test('for a reader: the button says the grid the board has, each square is named by its two numbers, and what was done is said once', async ({ page }) => {
        await start(page, 'pitch');
        await expect(gridButton(page)).toHaveAttribute('aria-haspopup', 'dialog');
        await expect(gridButton(page)).toHaveAccessibleDescription('');
        await gridButton(page).click();
        await expect(chooser(page)).toHaveAccessibleName('Grid: how many cards across, and how many down');
        await expect(chooser(page).getByRole('button', { name: 'Close', exact: true })).toHaveAccessibleDescription('');
        const names = await chooser(page).locator('#grid-squares > button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
        expect(names).toEqual(Array.from({ length: 64 }, (_, i) => `${i % 8 + 1} across, ${Math.floor(i / 8) + 1} down`));
        await square(page, g(4, 1)).click();
        await expect(said(page)).toHaveText('Grid: 4 across, 1 down.');
        await put(page, 1);
        await choose(page, g(2, 1));
        await expect(said(page)).toHaveText('Grid: 2 across, 1 down. 1 card on 1 page.');
        await expect(notice(page), 'nothing is shown over the page for it: the board shows it').toBeHidden();
    });

    test('in high contrast the block is still told from the squares outside it', async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        await start(page, 'syllables');
        await gridButton(page).click();
        await square(page, g(3, 3)).hover();
        const ground = (of: BoardGrid) => square(page, of).evaluate((b) => getComputedStyle(b, '::before').backgroundColor);
        expect(await ground(g(3, 3))).toBe(await ground(g(1, 1)));
        expect(await ground(g(3, 3))).not.toBe(await ground(g(4, 3)));
        expect(await ground(g(4, 3))).toBe(await ground(g(8, 8)));
    });

    test('they are whole in the window at every size, a full touch target wherever eight of them fit, and under the button where there is room', async ({ page }) => {
        await start(page, 'syllables');
        const windows = [
            [1280, 800, 44], [1024, 768, 44], [820, 1180, 44], [390, 844, 44], [360, 640, 42], [320, 640, 37], [320, 454, 37], [844, 390, 44], [667, 375, 43.8], [568, 320, 37], [568, 232, 26], [1280, 320, 37],
        ] as const;
        for (const [text, width, height, least] of ['100%', '150%', '200%'].flatMap((size) => windows.map((one) => [size, ...one] as const))) {
            await page.setViewportSize({ width, height });
            await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, text);
            await gridButton(page).click();
            const seen = await chooser(page).evaluate((d) => {
                const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
                return { all: box(d), parts: [...d.querySelectorAll('button, #grid-shown')].map(box), window: { width: document.documentElement.clientWidth, height: innerHeight }, button: box(document.getElementById('make-grid')!), spills: d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight };
            });
            const at = `${width} x ${height}, text at ${text}`;
            expect(seen.all.left, `${at}: left`).toBeGreaterThanOrEqual(0);
            expect(seen.all.top, `${at}: top`).toBeGreaterThanOrEqual(0);
            expect(seen.all.right, `${at}: right`).toBeLessThanOrEqual(seen.window.width);
            expect(seen.all.bottom, `${at}: bottom`).toBeLessThanOrEqual(seen.window.height);
            expect(seen.spills, `${at}: nothing of it is cut off`).toBe(false);
            for (const part of seen.parts) {
                expect(part.left >= seen.all.left - 0.5 && part.right <= seen.all.right + 0.5 && part.top >= seen.all.top - 0.5 && part.bottom <= seen.all.bottom + 0.5, `${at}: each part is inside it`).toBe(true);
            }
            for (const one of seen.parts.filter((_, i) => i > 1)) {
                expect(one.width, `${at}: a square`).toBeCloseTo(one.height, 1);
                expect(one.width, `${at}: its size`).toBeGreaterThanOrEqual(least - 0.1);
            }
            if (width === 1280 && height === 800 && text === '100%') {
                expect(seen.all.top - seen.button.bottom, 'under the button').toBeCloseTo(4, 0);
                expect(seen.all.left, 'from its left edge').toBeCloseTo(seen.button.left, 0);
            }
            await page.keyboard.press('Escape');
        }
        // A window that changes size with them open takes them with it.
        await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
        await page.setViewportSize(COMPUTER);
        await gridButton(page).click();
        await page.setViewportSize({ width: 390, height: 500 });
        await expect.poll(async () => { const b = (await chooser(page).boundingBox())!; return b.x >= 0 && b.y >= 0 && b.x + b.width <= 390 && b.y + b.height <= 500; }).toBe(true);
    });

    test.describe('by finger, on a phone', () => {
        test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

        test('a tap takes the square; a finger may slide over them and lift where the block is right; one that slides off them, or taps beside them, takes none', async ({ page }) => {
            await start(page, 'syllables');
            await put(page, 3);
            const order = (await pictures(page)).flat();
            await gridButton(page).tap();
            const size = (await square(page, g(1, 1)).boundingBox())!;
            expect(Math.round(size.width * 10) / 10, 'a full touch target').toBeGreaterThanOrEqual(44);
            await square(page, g(5, 2)).tap();
            await expect(chooser(page)).toBeHidden();
            await holds(page, order, g(5, 2));

            // The tap is the square's alone. What stands behind it is not pressed as the squares go: here one of the board's
            // cards, on the grid the square chooses, which would be selected. (The presses before this one have scrolled the page
            // as they needed it: the board is brought behind the squares.)
            await page.locator('#define-canvas').scrollIntoViewIfNeeded();
            await gridButton(page).tap();
            const to = await overACard(page, 3);
            await square(page, to).tap();
            await holds(page, order, to);
            expect((await hook(page, 'getUi')).selected, 'the card behind is not pressed').toEqual([]);
            await expect(gridButton(page)).toBeFocused();

            await gridButton(page).tap();
            const lift = await fingerDown(page, await centre(square(page, g(1, 1))), await centre(square(page, g(2, 2))), await centre(square(page, g(3, 1))));
            // The slide is the squares' own: left to the browser, they would hear no more of the finger until it is lifted.
            await expect.poll(() => lit(page), 'the block goes with the finger while it is down').toEqual(block(g(3, 1)));
            await lift();
            await expect(chooser(page)).toBeHidden();
            await holds(page, order, g(3, 1));

            // A flick, as quick as can be: the browser is not to take it for one, or the next tap would only stop it.
            await gridButton(page).tap();
            const under = await centre(page.locator('#grid-shown'));
            await finger(page, await centre(square(page, g(6, 6))), under);
            await expect(chooser(page)).toBeVisible();
            expect(await lit(page), 'the board\'s own again').toEqual(block(g(3, 1)));
            // Beside them there is a card of the tray, or the page: neither takes the tap.
            const all = (await chooser(page).boundingBox())!;
            await page.touchscreen.tap(all.x + all.width / 2, Math.max(4, all.y - 30));
            await expect(chooser(page)).toBeHidden();
            await holds(page, order, g(3, 1));
        });

        test('a double tap does what one tap does, and the page behind them hears nothing of the second; a tap elsewhere, however soon, and one there a moment later are heard', async ({ page }) => {
            await start(page, 'syllables');
            await put(page, 3);
            const order = (await pictures(page)).flat(), behind = await listenBehind(page);
            // (The presses before this one have scrolled the page as they needed it: the board is brought behind the squares.)
            await page.locator('#define-canvas').scrollIntoViewIfNeeded();
            await pressTwice(page, 'finger', await centre(gridButton(page)));
            await expect(chooser(page), 'Grid').toBeVisible();
            await onGrid(page, FIRST);
            const to = await overACard(page, 3), at = await centre(square(page, to));
            await pressTwice(page, 'finger', at);
            await expect(chooser(page), 'a square').toBeHidden();
            await holds(page, order, to);
            expect((await hook(page, 'getUi')).selected).toEqual([]);
            for (const [what, place] of [['Close', () => centre(page.locator('#grid-close'))], ['beside them', async () => { const all = (await chooser(page).boundingBox())!; return { x: all.x + all.width / 2, y: Math.max(4, all.y - 30) }; }]] as const) {
                await gridButton(page).tap();
                await expect(chooser(page)).toBeVisible();
                await page.waitForTimeout(450);     // so that the tap that opened them is no part of what comes next
                await pressTwice(page, 'finger', await place());
                await expect(chooser(page), what).toBeHidden();
                await holds(page, order, to);
            }
            expect(await behind(), 'the second of each two').toEqual([]);     // (the button's own taps are not listened for)
            // A third as soon after the second as that was after the first is no more meant than the second was, though the
            // first is by then further back than two that go together.
            await gridButton(page).tap();
            await expect(chooser(page)).toBeVisible();
            await pressTwice(page, 'finger', await centre(square(page, to)), [0, 0.3, 0.6]);
            await expect(chooser(page)).toBeHidden();
            await holds(page, order, to);
            expect(await behind(), 'three quick taps on a square').toEqual([]);
            expect((await hook(page, 'getUi')).selected, 'and the card behind it is not pressed').toEqual([]);
            // The next tap there half a second later is one of its own, with nothing else pressed between the two.
            await gridButton(page).tap();
            await expect(chooser(page)).toBeVisible();
            await pressTwice(page, 'finger', await centre(square(page, to)), [0, 0.5]);
            await expect(chooser(page)).toBeHidden();
            expect(await behind(), 'it is heard behind them').toContainEqual(expect.stringMatching(/^touchstart/));

            // A tap on another thing, as soon after a square as can be: the last card of the tray, which goes on the board.
            await gridButton(page).tap();
            await square(page, to).tap();
            await page.locator('#resource-tray .tray-card').first().dispatchEvent('click');
            await expect.poll(async () => (await boxes(page)).flat().length).toBe(4);
            // And one where the square was, once the time for a second is over.
            await page.waitForTimeout(450);
            await page.touchscreen.tap(at.x, at.y);
            await expect.poll(async () => (await behind()).some((heard) => heard.startsWith('touchstart'))).toBe(true);
        });

        test('two fingers on them, to see the page larger, or a palm: none is taken, whichever is lifted first', async ({ page }) => {
            await start(page, 'syllables');
            await put(page, 3);
            const order = (await pictures(page)).flat(), browser = await page.context().newCDPSession(page);
            await gridButton(page).tap();
            const a = { ...await centre(square(page, g(2, 2))), id: 0 }, b = { ...await centre(square(page, g(7, 7))), id: 1 };
            const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: { x: number; y: number; id: number }[]) => browser.send('Input.dispatchTouchEvent', { type, touchPoints });
            for (const [what, left] of [['both at once', []], ['the second first', [a]], ['the first first', [b]]] as const) {
                await touch('touchStart', a);
                await touch('touchStart', a, b);
                if (left.length > 0) await touch('touchEnd', ...left);
                await touch('touchEnd');
                await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
                await expect(chooser(page), what).toBeVisible();
                await holds(page, order, FIRST);
            }
            // One finger, after that, chooses.
            await square(page, g(2, 2)).tap();
            await holds(page, order, g(2, 2));
            // And two that move apart do make the page larger, where the browser lets them: an iPad's does so on any page, and
            // here the page is made not to ask against it.
            await page.evaluate(() => { document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!.content = 'width=device-width, initial-scale=1'; });
            await gridButton(page).tap();
            await expect(chooser(page)).toBeVisible();
            await touch('touchStart', a);
            await touch('touchStart', a, b);
            for (let i = 1; i <= 10; i++) await touch('touchMove', { ...a, x: a.x - 3 * i, y: a.y - 3 * i }, { ...b, x: b.x + 3 * i, y: b.y + 3 * i });
            await touch('touchEnd');
            await expect.poll(() => page.evaluate(() => visualViewport!.scale)).toBeGreaterThan(1.05);
            await expect(chooser(page)).toBeVisible();
        });

        test('where they open over Grid itself, and over the cards of the tray, a double tap on Grid only opens them, also after a square was taken by finger; and one on a square leaves the card behind it as it was', async ({ page }) => {
            await start(page, 'syllables');
            await put(page, 3);
            await page.mouse.move(1, 1);
            const order = (await pictures(page)).flat();
            // The page scrolled down no further than to Grid: there is no room for them under it.
            const toGrid = () => gridButton(page).evaluate((b) => b.scrollIntoView({ block: 'end' }));
            await toGrid();
            await gridButton(page).tap();
            await square(page, g(3, 2)).tap();
            await holds(page, order, g(3, 2));
            await toGrid();
            const at = await centre(gridButton(page));
            await page.waitForTimeout(450);     // so that the tap on the square is no part of what comes next
            await pressTwice(page, 'finger', at);
            await expect(chooser(page)).toBeVisible();
            expect(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)!.closest('#grid-squares > button'), at), 'one of them stands over Grid').toBe(true);
            await holds(page, order, g(3, 2));

            const over = await page.evaluate(() => {
                const cards = [...document.querySelectorAll('#resource-tray .tray-card')].map((c) => c.getBoundingClientRect());
                return [...document.querySelectorAll('#grid-squares > button')].findIndex((b) => {
                    const s = b.getBoundingClientRect(), x = s.x + s.width / 2, y = s.y + s.height / 2;
                    return cards.some((c) => x > c.left + 4 && x < c.right - 13 && y > c.top + 4 && y < c.bottom - 11);
                });
            });
            expect(over, 'one stands over a card of the tray').toBeGreaterThanOrEqual(0);
            const to = g(over % 8 + 1, Math.floor(over / 8) + 1);
            await pressTwice(page, 'finger', await centre(square(page, to)));
            await expect(chooser(page)).toBeHidden();
            await holds(page, order, to);
            await expect(page.locator('#resource-tray .tray-card:hover'), 'no card is left shaded, as one that is pointed at').toHaveCount(0);
        });
    });
});

test.describe('The grid is the board\'s, and is kept with it @board-grid', () => {
    test.use({ viewport: COMPUTER });

    /** The board made into its video, and saved with Save: its file. */
    async function videoAndSave(page: Page): Promise<any> {
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        return (await saveProject(page)).json;
    }
    const back = async (page: Page) => { await page.locator('#back-to-sync-from-result').click(); await expect(page.locator('#define-symbols-view')).toBeVisible(); };

    test('saved and opened again it is on its grid, on that page and on a computer that never had it; a board on the first grid is saved as it always was', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 5);
        const first = await saveAnyway(page);
        expect(first.gridConfig, 'nothing is said of the first grid').toEqual({ contentThreshold: 245 });
        await choose(page, g(3, 1));
        const order = (await pictures(page)).flat();
        const made = await videoAndSave(page);
        expect(made.gridConfig, 'its grid, and that its second page runs on from its first').toEqual({ contentThreshold: 245, board: { across: 3, down: 1, runsOn: [true] } });

        // Another board is on the page, on another grid.
        await page.evaluate(() => localStorage.clear());
        await start(page, 'syllables');
        await choose(page, g(6, 6));
        await loadAndWait(page, JSON.stringify(made), { name: 'three-across.json' });
        if ((await hook(page, 'getView')).view === 'result-view') await back(page);
        await holds(page, order, g(3, 1));
        // The next card goes into the next of its places: the third of the second page.
        await put(page, 1);
        expect((await boxes(page))[1]).toEqual(boardCells(g(3, 1)));

        // A board from before there was a choice says nothing of a grid: it is four across and six down.
        const { board: _none, ...older } = made.gridConfig;
        expect(_none).toBeTruthy();
        await loadAndWait(page, JSON.stringify({ ...first, gridConfig: older }), { name: 'older.json' });
        if ((await hook(page, 'getView')).view === 'result-view') await back(page);
        await holds(page, order, FIRST);
        // A grid that came with a file was not chosen here: the next board begins on the one that was.
        await start(page, 'syllables');
        await onGrid(page, g(6, 6));
        // Nor was that of one with a tile that is no card, which has no grid to choose until that tile has gone: by itself, or
        // with all that is on its page.
        const [begun, ...others] = made.pages, odd = { ...begun, symbols: begun.symbols.map((s: any, i: number) => (i === 0 ? { ...s, customImageBase64: '' } : s)) };
        const clearPage = async () => {
            await page.locator('#btn-clear-page').click();
            await page.getByRole('button', { name: 'Clear cards' }).click();
        };
        for (const [as, takenOff] of [['by itself', () => takeOff(page, boardCells(g(3, 1))[0])], ['with its page cleared', clearPage]] as const) {
            await loadAndWait(page, JSON.stringify({ ...made, pages: [odd, ...others] }), { name: 'a-tile-with-no-picture.json' });
            if ((await hook(page, 'getView')).view === 'result-view') await back(page);
            await expect(gridButton(page)).toBeHidden();
            await takenOff();
            await expect(gridButton(page), as).toBeVisible();
            await onGrid(page, g(3, 1));
        }
        await start(page, 'syllables');
        await onGrid(page, g(6, 6));
        // One chosen for a board that came from a file was.
        await loadAndWait(page, JSON.stringify(first), { name: 'first.json' });
        await onGrid(page, FIRST);
        await choose(page, g(2, 7));
        await start(page, 'syllables');
        await onGrid(page, g(2, 7));
    });

    test('which of its pages run on is kept with the board: on another device they are still one tune, though a card was taken off the end of one; a list that cannot be read is said', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 7);
        await choose(page, g(2, 2));
        await takeOff(page, boardCells(g(2, 2))[3]);
        const order = (await pictures(page)).flat(), was = await boxes(page), file = await saveAnyway(page);
        expect(was.map((p) => p.length)).toEqual([3, 3]);
        expect(file.gridConfig.board).toEqual({ across: 2, down: 2, runsOn: [true] });
        await page.evaluate(() => localStorage.clear());
        await start(page, 'syllables');
        await loadAndWait(page, JSON.stringify(file), { name: 'runs-on.json' });
        await onGrid(page, g(2, 2));
        expect(await boxes(page)).toEqual(was);
        await choose(page, FIRST);
        await holds(page, order, FIRST);

        for (const wrong of ['yes', [1], { 0: true }]) {
            const words = await loadAndWait(page, JSON.stringify({ ...file, gridConfig: { ...file.gridConfig, board: { ...file.gridConfig.board, runsOn: wrong } } }), { name: 'wrong.json' });
            expect(words.join('\n'), JSON.stringify(wrong)).toContain('Which of the board\'s pages run on from the one before could not be read. The cards are where they were.');
            await onGrid(page, g(2, 2));
            expect(await boxes(page)).toEqual(was);
        }
        // It is not known of them then: a page that ends early is taken to have been ended by hand.
        await choose(page, FIRST);
        await expect(count(page)).toHaveText('Page 1 / 2');
    });

    test('a grid in a file that cannot be read is said, and the cards are where they were', async ({ page }) => {
        await start(page, 'syllables');
        await choose(page, g(5, 2));
        await put(page, 7);
        const was = await boxes(page), file = await saveAnyway(page);
        for (const wrong of [{ across: 9, down: 2 }, { across: 5 }, 'five', { across: '5', down: 2 }]) {
            const words = await loadAndWait(page, JSON.stringify({ ...file, gridConfig: { ...file.gridConfig, board: wrong } }), { name: 'wrong.json' });
            expect(words.join('\n'), JSON.stringify(wrong)).toContain('How many cards go across the board and down could not be read, so it is 4 across and 6 down. The cards are where they were.');
            if ((await hook(page, 'getView')).view === 'result-view') await back(page);
            await onGrid(page, FIRST);
            expect(await boxes(page)).toEqual(was);
        }
    });

    test('the next board of its kind begins on the grid chosen last, another kind on its own; a device that keeps nothing begins on the first', async ({ page }) => {
        await start(page, 'syllables');
        await choose(page, g(5, 2));
        await start(page, 'syllables');
        await onGrid(page, g(5, 2));
        await put(page, 6);
        const order = (await pictures(page)).flat();
        await page.locator('#make-add-page').click();
        await put(page, 5);
        expect(await boxes(page), 'a new page has the grid too').toEqual([boardCells(g(5, 2)).slice(0, 6), boardCells(g(5, 2)).slice(0, 5)]);
        expect((await pictures(page)).flat().slice(0, 6)).toEqual(order);
        for (const other of ['rhythm', 'pitch', 'handsigns', 'pitches'] as const) {
            await start(page, other);
            await onGrid(page, FIRST);
        }
        // Back on the first grid nothing is kept.
        await start(page, 'syllables');
        await choose(page, FIRST);
        expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('grid')))).toEqual([]);

        for (const kept of ['{"across":0,"down":3}', 'not a grid', '[]', '{"across":9,"down":9}']) {
            await page.evaluate((text) => localStorage.setItem('seesong.make.grid.syllables', text), kept);
            await start(page, 'syllables');
            await onGrid(page, FIRST);
        }
        await page.addInitScript(() => {
            const refuse = () => { throw new DOMException('refused', 'SecurityError'); };
            Storage.prototype.getItem = refuse; Storage.prototype.setItem = refuse; Storage.prototype.removeItem = refuse;
        });
        await start(page, 'syllables');
        await onGrid(page, FIRST);
        await choose(page, g(2, 5));
        await put(page, 3);
        await holds(page, (await pictures(page)).flat(), g(2, 5));
        await choose(page, FIRST);
    });

    test('its video has the same cards in the same order at the same times from any grid; a grid chosen once it is made keeps it; and made again it is the same', async ({ page }) => {
        const song = async () => ({ times: (await hook(page, 'getTimings')).map((t) => [t.start, t.end]), cards: (await pictures(page)).flat(), order: await hook(page, 'getOrder') });
        /** Which card each entry of the song is, by its place on the board. */
        const sung = async () => {
            const pages = await boxes(page), all = await pictures(page);
            return (await hook(page, 'getFlatSources')).map(({ page: p, x, y }) => all[p!][pages[p!].findIndex((b) => b.x === x && b.y === y)]);
        };
        await start(page, 'syllables');
        await put(page, 10);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        const was = await song();
        expect(was.order.steps).toHaveLength(10);
        expect(await sung()).toEqual(was.cards);

        await back(page);
        await choose(page, g(2, 2));
        const now = await song();
        expect(now.times).toEqual(was.times);
        expect(now.order.steps, 'each step goes with its own card').toEqual(was.order.steps.map((_, i) => ({ page: Math.floor(i / 4), sym: i % 4 })));
        expect(await sung(), 'and so does each entry of the song').toEqual(was.cards);
        await undo(page);
        expect(await song()).toEqual(was);
        await redo(page);
        expect(await song()).toEqual(now);

        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        expect(await song(), 'made again').toEqual(now);
        await back(page);
        await onGrid(page, g(2, 2));
        await expect(count(page)).toHaveText('Page 1 / 3');
    });

    test('what was marked on its video stays on its cards: the voices of a canon', async ({ page }) => {
        await start(page, 'syllables');
        await put(page, 8);
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await revealSettings(page);
        await page.locator('#style-canon-enabled').check();
        await page.locator('#canon-pick-strip .trigger-tile').nth(3).click();
        const canon = await hook(page, 'getCanon');
        expect([canon.enabled, canon.entries[0]], 'the second voice comes in on the fourth card').toEqual([true, 3]);
        await back(page);
        await choose(page, g(3, 2));
        await expect(count(page)).toHaveText('Page 1 / 2');
        expect(await hook(page, 'getCanon')).toEqual(canon);
        // Saved like that, it is the same canon when it is opened.
        await loadAndWait(page, JSON.stringify(await saveAnyway(page)), { name: 'canon.json' });
        expect(await hook(page, 'getCanon')).toEqual(canon);
    });

    test('a board of bells is the same lanes, to the pixel, from any grid', async ({ page }) => {
        const lanes = async () => {
            await page.locator('#btn-make-video').click();
            await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
            expect((await hook(page, 'getStyle')).presentationMode).toBe('lanes');
            const times = await hook(page, 'getTimings'), frames: string[] = [];
            expect(times).toHaveLength(8);
            for (const n of [0, 3, 7]) frames.push(createHash('sha256').update(await hook(page, 'frameAtSize', times[n].start + 0.3, 360)).digest('hex'));
            expect(new Set(frames).size, 'three moments that can be told apart').toBe(3);
            return frames;
        };
        await start(page, 'pitch');
        await put(page, 8);
        const was = await lanes();
        await back(page);
        await choose(page, g(8, 1));
        expect(await lanes()).toEqual(was);
        await back(page);
        await choose(page, g(1, 3));
        expect(await lanes()).toEqual(was);
    });

    test('Phrase line shows a row of five to eight cards whole, the one being sung with its ring, first and last', async ({ page }) => {
        test.setTimeout(120_000);
        for (const across of [5, 6, 7, 8]) {
            await start(page, 'syllables');
            await choose(page, g(across, 2));
            await put(page, across + 1);
            await page.locator('#btn-make-video').click();
            await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
            await revealSettings(page);
            await setMode(page, 'phraseLine');
            const times = await hook(page, 'getTimings');
            for (const n of [0, across - 1]) {
                // After the row has slid in, while the card is sung: how far in from the frame's two edges the first thing drawn is.
                const png: string = await hook(page, 'frameAtSize', times[n].start + 0.55, 360);
                const seen = await page.evaluate(async (src) => {
                    const im = new Image(); im.src = src; await im.decode();
                    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
                    const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0);
                    const { data } = ctx.getImageData(0, 0, c.width, c.height);
                    const inked = (x: number) => { let n = 0; for (let y = 0; y < c.height; y++) { const i = (y * c.width + x) * 4; if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 60) n++; } return n; };
                    const columns = Array.from({ length: c.width }, (_, x) => inked(x));
                    return { width: c.width, first: columns.findIndex((n) => n > 0), last: c.width - 1 - [...columns].reverse().findIndex((n) => n > 0) };
                }, png);
                expect(seen.first, `${across} across, card ${n + 1}: paper past it at the left`).toBeGreaterThanOrEqual(4);
                expect(seen.width - 1 - seen.last, `${across} across, card ${n + 1}: and at the right`).toBeGreaterThanOrEqual(4);
                // As large as the frame holds: the lit card's ring is near the edge it is at.
                expect(n === 0 ? seen.first : seen.width - 1 - seen.last, `${across} across, card ${n + 1}: its ring is near the edge`).toBeLessThanOrEqual(12);
            }
        }
    });

    test('Follow the sheet shows each card whole as it is sung, however large the grid makes it: one across, or alone on the last page', async ({ page }) => {
        test.setTimeout(120_000);
        /** The yellow line round the card that is lit, which is as high as it is wide, at a time of the video: from where to where it is seen. */
        const ring = async (time: number) => page.evaluate(async (src) => {
            const im = new Image(); im.src = src; await im.decode();
            const pen = Object.assign(document.createElement('canvas'), { width: im.naturalWidth, height: im.naturalHeight }).getContext('2d')!;
            pen.drawImage(im, 0, 0);
            const { data, width, height } = pen.getImageData(0, 0, im.naturalWidth, im.naturalHeight);
            let left = width, right = -1, top = height, foot = -1;
            for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;
                if (data[i] < 245 || Math.abs(data[i + 1] - 210) > 14 || data[i + 2] > 60) continue;
                left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); foot = Math.max(foot, y);
            }
            // The least red there is down the picture's own left and right sides: 255 on paper, also where the lit card's
            // yellow glow reaches it, and 240 on the pale blue that is behind the page.
            const edge = (x: number) => Math.min(...Array.from({ length: height }, (_, y) => data[(y * width + x) * 4]));
            return { left, right: width - 1 - right, top, foot: height - 1 - foot, across: right - left + 1, down: foot - top + 1, edges: [edge(0), edge(width - 1)] };
        }, await hook(page, 'frameAtSize', time, 360) as string);
        // (The last is a card alone at the right of its page: the first of two, taken off.)
        for (const [on, placed, gone = 0] of [[g(1, 1), 2], [g(1, 2), 3], [g(1, 8), 5], [g(2, 2), 5], [g(5, 1), 5], [g(2, 2), 2, 1]] as readonly (readonly [BoardGrid, number, number?])[]) {
            await start(page, 'syllables');
            await put(page, placed);
            await choose(page, on);
            for (let i = 0; i < gone; i++) await takeOff(page, boardCells(on)[i]);
            const cards = placed - gone;
            await page.locator('#btn-make-video').click();
            await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
            await revealSettings(page);
            await setMode(page, 'sheet');
            const times = await hook(page, 'getTimings');
            for (let n = 0; n < cards; n++) {
                const seen = await ring(times[n].start + 0.2);
                const card = `${on.across} x ${on.down}, card ${n + 1}${gone > 0 ? ' at the right of its page' : ''}`;
                expect(Math.abs(seen.across - seen.down), `${card}: as high as it is wide (${JSON.stringify(seen)})`).toBeLessThanOrEqual(3);
                for (const edge of ['left', 'right', 'top', 'foot'] as const) expect(seen[edge], `${card}: clear of the picture's edge, ${edge}`).toBeGreaterThanOrEqual(1);
                // As large as the picture holds, where it would have been cut off.
                if (on.across === 1 || (on.across === 2 && (n === 4 || gone > 0))) expect(seen.down, `${card}: and large`).toBeGreaterThanOrEqual(on.down === 8 ? 100 : 330);
                // One across stands in the middle of the picture; and where the page is as wide as the picture shows, there is
                // paper from one side of it to the other, and none of what is behind the page.
                if (on.across === 1) expect(Math.abs(seen.left - seen.right), `${card}: in the middle (${JSON.stringify(seen)})`).toBeLessThanOrEqual(2);
                if (on.across > 1 || on.down === 8) expect(Math.min(...seen.edges), `${card}: paper to both of the picture's sides (${JSON.stringify(seen)})`).toBeGreaterThanOrEqual(250);
            }
            // (The next board would begin on this one's grid.)
            await page.evaluate(() => localStorage.clear());
        }

        // A sheet of the teacher's own is followed as it always was, as wide in the picture as its tiles are: one whose
        // tiles were each given a picture too; and one in a file that does not say which sheet it is, where a tile has none.
        await start(page, 'syllables');
        await put(page, 2);
        await choose(page, g(1, 2));
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await revealSettings(page);
        await setMode(page, 'sheet');
        const cards = (await saveProject(page)).json, id = `sha256:${'a'.repeat(64)}`, at = (await hook(page, 'getTimings'))[0].start + 0.2;
        const sheet = { ...cards, assets: [...cards.assets ?? [], { id, kind: 'image', bytes: 1000, name: 'sheet.png' }], pages: cards.pages.map((p: any) => ({ ...p, source: { asset: id, page: 1 } })) };
        const older = { ...cards, pages: cards.pages.map((p: any) => ({ ...p, symbols: p.symbols.map((s: any, i: number) => (i === 1 ? { ...s, customImageBase64: '' } : s)) })) };
        for (const [name, file, wide] of [['cards', cards, false], ['sheet', sheet, true], ['older', older, true]] as const) {
            await loadAndWait(page, JSON.stringify(file), { name: `${name}.json` });
            expect((await hook(page, 'getStyle')).presentationMode).toBe('sheet');
            const { across } = await ring(at);
            if (wide) expect(across, `${name}: as wide as the picture, but for the room at its sides`).toBeGreaterThan(560);
            else expect(across, `${name}: whole`).toBeLessThan(345);
        }
    });

    test('pictures of the teacher\'s own go into the grid\'s places, each in its own shape, on a new page where the last is full; and stay in their order on the next grid', async ({ page }) => {
        await start(page, 'syllables');
        await choose(page, g(3, 1));
        await put(page, 2);
        const cards = (await pictures(page)).flat();
        const wide = makePng(200, 100, () => [220, 40, 40]), tall = makePng(80, 160, () => [40, 160, 40]), even = makePng(120, 120, () => [40, 40, 220]);
        await page.locator('#make-own-picture-files').setInputFiles([wide, tall, even].map((buffer, i) => ({ name: `own-${i + 1}.png`, mimeType: 'image/png', buffer })));
        await expect.poll(async () => (await boxes(page)).map((p) => p.length)).toEqual([3, 2]);
        const shape = (b: Box) => Math.round((b.width / b.height) * 100) / 100, middle = (b: Box) => [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)];
        const inPlaces = async (on: BoardGrid) => {
            const all = await boxes(page), cells = laid(5, on);
            expect(all.map((p) => p.length)).toEqual(cells.map((p) => p.length));
            all.flat().forEach((b, i) => { const [x, y] = middle(b), [cx, cy] = middle(cells.flat()[i]); expect(Math.abs(x - cx) + Math.abs(y - cy), `picture ${i + 1} in the middle of its place`).toBeLessThanOrEqual(2); });
            expect(all.flat().map(shape)).toEqual([1, 1, 2, 0.5, 1]);
        };
        await inPlaces(g(3, 1));
        const order = (await pictures(page)).flat();
        expect(order.slice(0, 2)).toEqual(cards);
        await choose(page, g(4, 4));
        await inPlaces(g(4, 4));
        expect((await pictures(page)).flat()).toEqual(order);
        // The new page is the app's: with the last picture of the first taken off, the two are still one tune.
        await choose(page, g(3, 1));
        await takeOff(page, (await boxes(page))[0][2]);
        await choose(page, g(4, 4));
        expect((await pictures(page))).toEqual([order.filter((_, i) => i !== 2)]);
    });

    test('pictures that begin a page join it to the one before, and leave a page that a teacher began as it was; where there is room for them they are to the pages what cards are', async ({ page }) => {
        const own = (n: number) => page.locator('#make-own-picture-files').setInputFiles(Array.from({ length: n }, (_, i) => ({ name: `own-${i + 1}.png`, mimeType: 'image/png', buffer: makePng(90, 90, () => [40, 40, 100 + 50 * i]) })));
        const lengths = async () => (await boxes(page)).map((p) => p.length);
        /** Two pages of two places, the second begun with Add page while the first had room: so many cards on it. */
        const begun = async (second: number) => {
            await start(page, 'syllables');
            await choose(page, g(2, 1));
            await put(page, 1);
            await page.locator('#make-add-page').click();
            await put(page, second);
            expect(await lengths()).toEqual([1, second]);
        };
        // The first picture fills the first page, and the second needs a new one, after the teacher's.
        await begun(2);
        await own(2);
        await expect.poll(lengths).toEqual([2, 2, 1]);
        await choose(page, FIRST);
        expect(await lengths(), 'the page begun by hand is one of its own still, and what follows it goes on from it').toEqual([2, 3]);

        const after: number[][] = [];
        for (const more of [() => put(page, 1), () => own(1)]) {
            await begun(1);
            await turnTo(page, 1);
            await more();
            await expect.poll(lengths).toEqual([2, 1]);
            await choose(page, FIRST);
            after.push(await lengths());
        }
        expect(after[1], 'a picture put where a card could be, as after that card').toEqual(after[0]);
    });

    test('at eight across and eight down there is no bigger grid to choose, and a full page says only the page', async ({ page }) => {
        await start(page, 'syllables');
        await choose(page, g(8, 8));
        const small = makePng(8, 8, () => [90, 90, 200]);
        await page.locator('#make-own-picture-files').setInputFiles(Array.from({ length: 64 }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: small })));
        await expect.poll(async () => (await boxes(page)).map((p) => p.length), { timeout: 20_000 }).toEqual([64]);
        await page.locator('#resource-tray .tray-card').first().click();
        await expect(notice(page)).toHaveText('Every slot is full. Add a page to keep going.');
    });

    test('the board on paper: one A4 sheet for each page of the grid, as wide as the page', async ({ page }) => {
        await start(page, 'syllables');
        await choose(page, g(5, 1));
        await put(page, 5);
        await choose(page, g(2, 2));
        await expect(count(page)).toHaveText('Page 1 / 2');
        const pdf = await captureDownload(page, () => page.locator('#btn-download-pdf').click());
        const papers = await readPapers(pdf.buffer);
        expect(papers).toHaveLength(2);
        const [{ width, height }] = await hook(page, 'getPages');
        for (const [i, paper] of papers.entries()) {
            const [picture] = paper.pictures;
            expect(picture.width / picture.height, `sheet ${i + 1}`).toBeCloseTo(width / height, 2);
            expectA4Sheet(paper, picture, `sheet ${i + 1}`);
        }
    });

    test('on every sheet are its own cards, on white paper with nothing behind them: as the board is made, after its video, on the pages that a grid or Add page adds then, and from a file', async ({ page }) => {
        test.setTimeout(90_000);
        /** Sheets with so many of the grid's places filled, on paper that is white all over (but for what a JPEG does to it). */
        const white = async (when: string, on: BoardGrid, ...cards: number[]) => {
            const sheets = await printed(page, on);
            expect(sheets.map((sheet) => sheet.places), when).toEqual(cards.map((n) => Array.from({ length: on.across * on.down }, (_, i) => i < n)));
            for (const [i, { paper }] of sheets.entries()) expect(paper, `${when}: sheet ${i + 1}`).toBeGreaterThanOrEqual(252);
        };
        await start(page, 'syllables');
        await put(page, 9);
        await white('as it is made', FIRST, 9);
        const file = await videoAndSave(page);
        await back(page);
        await white('after its video', FIRST, 9);
        await choose(page, g(2, 2));
        await page.locator('#make-add-page').click();
        await expect(count(page)).toHaveText('Page 4 / 4');
        await white('on another grid then, and a page added', g(2, 2), 4, 4, 1, 0);
        await loadAndWait(page, JSON.stringify(file), { name: 'nine.json' });
        if ((await hook(page, 'getView')).view === 'result-view') await back(page);
        await choose(page, g(3, 1));
        await white('from a file, on another grid', g(3, 1), 3, 3, 3);
    });

    test('a board sent to Ensemble is the same music from any grid', async ({ page, context }) => {
        test.setTimeout(90_000);
        await start(page, 'pitch');
        await put(page, 6);
        const [tab] = await Promise.all([context.waitForEvent('page'), page.locator('#btn-make-ensemble').click()]);
        const parts = () => page.evaluate(() => { const text = localStorage.getItem('seesong.ensemble.piece'); return text === null ? [] : JSON.parse(text).piece.parts.map((p: any) => ({ music: p.music, digest: p.from.digest })); });
        await expect(tab.locator('.ens-head')).toHaveCount(1);
        await choose(page, g(2, 2));
        await expect(count(page)).toHaveText('Page 1 / 2');
        await page.locator('#btn-make-ensemble').click();
        await expect(tab.locator('.ens-head')).toHaveCount(2);
        const [first, second] = await parts();
        expect(first.music.definition?.events ?? first.music.events).toHaveLength(6);
        expect(second.music).toEqual(first.music);
    });

    test('there is no grid to choose where the cards are not on one: Notation\'s stave, See Song, and a sheet that was uploaded, whose tiles stay on their pictures', async ({ page }) => {
        await start(page, 'notation');
        await expect(page.locator('#stave-maker')).toBeVisible();
        await expect(gridButton(page)).toBeHidden();

        await openApp(page);
        await expect(gridButton(page)).toBeHidden();
        await uploadFiles(page, [fixtureFile('boards/image-3page-p1.png'), fixtureFile('audio/song8-full-44k.wav')]);
        await createProject(page);
        await expect(gridButton(page)).toBeHidden();
        const sheet = await saveAnyway(page);

        // The strip has no gap where the button was: the ways between pages begin at its edge. (On a tablet, where they
        // stand against its left end; on a computer they are in its middle.) The window is a tablet's before the sheet is
        // opened: nothing but the button's going tells the strip.
        await start(page, 'rhythm');
        await page.setViewportSize({ width: 820, height: 1180 });
        const before = () => page.locator('#make-pages').evaluate((strip) => Math.round(strip.querySelector('.make-pages-turn')!.getBoundingClientRect().left - strip.getBoundingClientRect().left - strip.clientLeft - parseFloat(getComputedStyle(strip).paddingLeft)));
        await expect.poll(before, 'the grid stands before the ways').toBeGreaterThan(60);
        await loadAndWait(page, JSON.stringify(sheet), { name: 'sheet.json' });
        await expect(page.locator('#make-pages')).toBeVisible();
        await expect(gridButton(page), 'a sheet opened on a Create page').toBeHidden();
        await expect.poll(before, 'and where it goes, so does its room').toBe(0);
        await page.setViewportSize(COMPUTER);
        // A page added to it is as large as it is, and white all over.
        await page.locator('#make-add-page').click();
        await expect(count(page)).toHaveText('Page 2 / 2');
        expect((await printed(page, FIRST))[1].paper).toBeGreaterThanOrEqual(252);
        // Its tiles each given a picture of their own lie over their places on it still: where the file knows its sheet and
        // not its name, and in an older file, which names its sheet once for the whole project. A sheet with no tiles on
        // it is no blank paper either. And where a file says nothing of a sheet, its tiles without a picture say it.
        // (It is of the board's own size here, as a sheet of A4 is at 96 dots to the inch: its size does not say it.)
        const picture = makePng(8, 8, () => [90, 80, 200]).toString('base64'), k = 794 / sheet.pages[0].width;
        const a4 = { ...sheet, pages: sheet.pages.map((p: any) => ({ ...p, width: 794, height: 1123, symbols: p.symbols.map((s: any) => ({ ...s, x: s.x * k, y: s.y * k, width: s.width * k, height: s.height * k })) })) };
        const over = { ...a4, pages: a4.pages.map((p: any) => ({ ...p, symbols: p.symbols.map((s: any) => ({ ...s, customImageBase64: `data:image/png;base64,${picture}` })) })) };
        const noSource = (file: any) => ({ ...file, pages: file.pages.map(({ source: _source, ...p }: any) => p) });
        const noNames = (file: any) => ({ ...file, sourceFiles: { ...file.sourceFiles, pdfName: '', imageNames: [] }, assets: file.assets.map(({ name: _name, ...a }: any) => a) });
        const older = noSource(over), unnamed = noNames(over), silent = noSource(noNames(a4));
        const bare = { ...a4, pages: a4.pages.map((p: any) => ({ ...p, symbols: [], sequence: [] })), globalSequence: [], timings: [], symbols: [] };
        expect(sheet.pages[0].source, 'the file says which sheet its page is').toBeTruthy();
        expect(sheet.assets.length, 'and lists it').toBeGreaterThan(0);
        for (const [name, file] of Object.entries({ over, older, unnamed, silent, bare })) {
            await loadAndWait(page, JSON.stringify(file), { name: `${name}.json` });
            await expect(page.locator('#make-pages')).toBeVisible();
            await expect(gridButton(page), name).toBeHidden();
            // The sheet's own picture is not in the file, so its page is the grey one that says what to do about it, and not
            // the white paper of a board.
            const [{ paper, shade }] = await printed(page, FIRST);
            expect(shade, `${name}: a grey page`).toBeLessThan(250);
            expect(shade, `${name}: a grey page`).toBeGreaterThan(235);
            if (name === 'bare') expect(paper, `${name}: with its words`).toBeLessThan(225);
        }
        // A tune written on the stave, opened on a page of cards: its tiles are its line and that line's beats, each with a
        // picture of its own, and no cards. And a page that is not of the size a board is made on, as one made from a video
        // in See Song is not, whichever way it is another: a place of the grid could be off it, or all of them on a part of it.
        await start(page, 'notation');
        for (const pitch of ['C', 'E', 'G']) await page.locator('#stave-keys').getByRole('button', { name: pitch, exact: true }).click();
        await page.locator('#btn-stave-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        const tune = (await saveProject(page)).json;
        await start(page, 'rhythm');
        await put(page, 2);
        const cards = await saveAnyway(page), of = (size: { width?: number; height?: number }) => ({ ...cards, pages: cards.pages.map((p: any) => ({ ...p, ...size })) });
        for (const [name, file] of [['tune', tune], ['other', of({ width: 980, height: 452 })], ['wider', of({ width: 980 })], ['longer', of({ height: 1400 })]] as const) {
            await start(page, 'rhythm');
            await loadAndWait(page, JSON.stringify(file), { name: `${name}.json` });
            if ((await hook(page, 'getView')).view === 'result-view') await page.locator('#back-to-sync-from-result').click();
            await expect(page.locator('#make-pages')).toBeVisible();
            await expect(gridButton(page), name).toBeHidden();
            expect((await hook(page, 'getPages'))[0].tiles.length, `${name}: it is on the page`).toBeGreaterThan(1);
            if (name !== 'wider' && name !== 'longer') continue;
            await page.locator('#make-add-page').click();
            await expect(count(page)).toHaveText('Page 2 / 2');
            expect((await printed(page, FIRST))[1].paper, `${name}: and a page added to it is white all over`).toBeGreaterThanOrEqual(252);
        }
        await loadAndWait(page, JSON.stringify(cards), { name: 'cards.json' });
        await expect(gridButton(page), 'and the same cards on a page of the board\'s size have it').toBeVisible();
        // The squares opened while such a file is being read are away once it is on show: they were the last board's.
        await start(page, 'rhythm');
        const read = await holdFileRead(page, 'slow.json', 0, 'text');
        const opened = loadAndWait(page, JSON.stringify(sheet), { name: 'slow.json' });
        await read.reached();
        await gridButton(page).click();
        await expect(chooser(page)).toBeVisible();
        await read.release();
        await opened;
        await expect(gridButton(page)).toBeHidden();
        await expect(chooser(page)).toBeHidden();
        // A grid chosen for the last board that has still to wait its turn, here for a card that is being drawn, is not the
        // sheet's: its tiles stay on their pictures. Nor is that card, which was pressed for the last board as well.
        await start(page, 'pitch');
        const card = await holdPicture(page, 'drawn');
        await page.locator('#resource-tray .tray-card').first().click();
        await card.held();
        await gridButton(page).click();
        await square(page, g(2, 2)).click();
        await loadAndWait(page, JSON.stringify(sheet), { name: 'between.json' });
        const [tiles] = await boxes(page);
        await card.release();
        await page.locator('#resource-tray .tray-card').nth(1).click();
        await expect(said(page), 'a card pressed on the sheet is the sheet\'s').toHaveText(/^Re, .* placed in slot /);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const [now] = await boxes(page);
        expect(now.slice(0, tiles.length)).toEqual(tiles);
        expect(now.length, 'and the only one').toBe(tiles.length + 1);
        // And a board of cards has it again.
        await start(page, 'rhythm');
        await put(page, 1);
        await expect(gridButton(page)).toBeVisible();
    });
});

// A board's blank paper is a picture: the page draws it, and the browser hands it back. A tablet with no memory left hands
// back none, or gives nothing to draw it on. No such tablet is used: the browser is made to answer as one does.
test.describe('Where the browser has no memory left to draw a blank page @board-grid', () => {
    test.use({ viewport: COMPUTER });

    /** From here, or no longer: each sheet that is drawn for a blank page fails, by one of the two ways it can; or that one and the one described both do. */
    const fail = (page: Page, how: 'no picture' | 'nothing to draw on' | 'neither' | null) => page.evaluate((how) => {
        const proto = HTMLCanvasElement.prototype, image = HTMLImageElement.prototype;
        const kept = ((window as any).own ??= { toDataURL: proto.toDataURL, getContext: proto.getContext, src: Object.getOwnPropertyDescriptor(image, 'src')! });
        // (A sheet as long as a board's page, and never put on the page. The page of the Create page itself is on it.)
        const sheet = (c: HTMLCanvasElement) => !c.isConnected && c.height === 1123;
        proto.toDataURL = function (...args: any[]) { return (how === 'no picture' || how === 'neither') && sheet(this) ? 'data:,' : kept.toDataURL.apply(this, args); };
        proto.getContext = function (...args: any[]) { return how === 'nothing to draw on' && sheet(this) ? null : kept.getContext.apply(this, args); } as any;
        Object.defineProperty(image, 'src', { ...kept.src, set(value: string) { kept.src.set.call(this, how === 'neither' && value.startsWith('data:image/svg+xml') ? 'data:,' : value); } });
    }, how);
    /** The same board on pages of another size, whose blank page is one that has still to be made. */
    const onPagesOf = (file: any, width: number) => JSON.stringify({ ...file, pages: file.pages.map((p: any) => ({ ...p, width })) });

    for (const how of ['no picture', 'nothing to draw on'] as const) {
        test(`(${how}): Undo puts every card back, and Add page and pictures of the teacher's own have their pages, white all over`, async ({ page }) => {
            await start(page, 'syllables');
            await put(page, 3);
            const order = (await pictures(page)).flat(), file = await saveAnyway(page);
            await loadAndWait(page, onPagesOf(file, 980), { name: 'wider.json' });
            await fail(page, how);
            await page.locator('#make-add-page').click();
            await expect(count(page)).toHaveText('Page 2 / 2');
            await fail(page, null);
            expect((await printed(page, FIRST))[1].paper, 'the page added').toBeGreaterThanOrEqual(252);

            await loadAndWait(page, onPagesOf(file, 960), { name: 'another.json' });
            await fail(page, how);
            await page.locator('#make-own-picture-files').setInputFiles([1, 2].map((n) => ({ name: `own-${n}.png`, mimeType: 'image/png', buffer: makePng(90, 90, () => [40, 40, 100 * n]) })));
            await expect.poll(async () => (await boxes(page)).flat().length, 'two pictures more').toBe(5);

            // Three pages, one page, and the three again: two of them have to be made for it.
            await fail(page, null);
            await loadAndWait(page, JSON.stringify(file), { name: 'cards.json' });
            await fail(page, how);
            await choose(page, g(1, 1));
            await choose(page, FIRST);
            await undo(page);
            await holds(page, order, g(1, 1));
            await fail(page, null);
            expect((await saveAnyway(page)).pages.map((p: any) => p.symbols.length), 'and all three are in the file').toEqual([1, 1, 1]);
            expect((await printed(page, g(1, 1))).map((p) => p.paper >= 252), 'each on white paper').toEqual([true, true, true]);
        });
    }

    test.describe('(neither way)', () => {
        test.use({ allowPageErrors: true });

        test('the next one asked for is tried again; and a grid is chosen without it', async ({ page }) => {
            const errors: string[] = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await start(page, 'syllables');
            await put(page, 3);
            const order = (await pictures(page)).flat(), file = await saveAnyway(page);
            await loadAndWait(page, onPagesOf(file, 980), { name: 'wider.json' });
            await fail(page, 'neither');
            await page.locator('#make-add-page').click();
            await expect.poll(() => errors.length, 'there is none to add').toBe(1);
            await expect(count(page)).toHaveText('Page 1 / 1');
            await fail(page, null);
            await page.locator('#make-add-page').click();
            await expect(count(page)).toHaveText('Page 2 / 2');

            await loadAndWait(page, JSON.stringify(file), { name: 'cards.json' });
            await fail(page, 'neither');
            await choose(page, g(1, 5));
            await holds(page, order, g(1, 5));
            await fail(page, null);
            await undo(page);
            await holds(page, order, FIRST);
            expect(errors.length, 'nothing more has gone wrong').toBe(1);
        });
    });
});
