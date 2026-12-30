// Create: a board of cards laid out as the owner drew it (22 December 2026, after asking "Could these move to above the
// page so then you can show more of the actual size of the paper"). In the drawing the page's name stands over the kinds
// of card in the bar, beside the way back; the note's length stands in the bar after the logo; the side tools are one
// column; under the bar come the tray, then a strip with the page on show between its two ways, Add page and Make my
// video, and then the page, which has the rest of the window. (Since 28 December 2026 the page's grid is at the strip's
// start: board-grid.spec.ts.)
//
// A window does not always have the drawing's room, so each thing has a second place, and these tests say where each
// stands at which size (src/workspace/make-board.ts, layOutControls; the rules are in resource-creator/index.html):
//   - the kinds of card and the note's length go to a row over the tray where the bar has no room for them;
//   - the note's length goes to the start of the strip where only it does not fit in the bar;
//   - a box that the tray's cards leave no room for goes to that row too;
//   - the side tools stand in one column only where nine of them fit at a full touch size, and in two (three in a very
//     short window) below that;
//   - under 900 px the page is one long column, and the page's name has a row at the foot of the bar.
// See Song's own page and the stave's page keep their own layout: the last test.

import type { Page } from '@playwright/test';
import { hook, openApp } from './support/app';
import { contrastRatio, parseColour } from './support/colour';
import { boardFiles, createProject, fixtureFile, uploadFiles } from './support/fixtures';
import { expect, test } from './support/test';

type Place = 'make-bar-head' | 'make-bar-length' | 'make-controls' | 'make-pages-start' | 'resource-tray' | null;
interface Arrangement { title: Place; kinds: Place; length: Place; scale: Place; word: Place }
interface Size { width: number; height: number }

const PATHS = { pitch: '/resource-creator-pitch/', handsigns: '/resource-creator-handsigns/', rhythm: '/resource-creator-rhythm/' } as const;
type Screen = keyof typeof PATHS;

/** Where the drawing puts each thing, and where it goes when a window has no room for that. */
const IN_THE_BAR = { title: 'make-bar-head', kinds: 'make-bar-head', length: 'make-bar-length', scale: 'resource-tray', word: null } as const;
/** Rhythm's fruit cards: neither the note's length nor the scale, and the box for their syllables. */
const FRUIT = { length: null, scale: null, word: 'resource-tray' } as const;

/** Each screen at each size: where its things stand, how many columns the side tools take, and the least the page has. */
const CASES: readonly { screen: Screen; size: Size; at: Arrangement; columns: number | null; paper: number | null }[] = [
    // The drawing's own size: everything in its drawn place. Nine side tools do not fit in one column here at 44 px.
    { screen: 'pitch', size: { width: 1280, height: 720 }, at: { ...IN_THE_BAR }, columns: 2, paper: 380 },
    { screen: 'pitch', size: { width: 1366, height: 768 }, at: { ...IN_THE_BAR }, columns: 1, paper: 428 },
    // A taller window has bigger tools in the bar, and no room beside them for the note's length.
    { screen: 'pitch', size: { width: 1280, height: 800 }, at: { ...IN_THE_BAR, length: 'make-pages-start' }, columns: 1, paper: 460 },
    // A tablet held sideways: Pitch's three kinds do not fit before the logo.
    { screen: 'pitch', size: { width: 1024, height: 768 }, at: { ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls' }, columns: 1, paper: 352 },
    // A short window: the cards fill the tray, so the box goes to the row too; two columns of tools, not See Song's three.
    { screen: 'pitch', size: { width: 1000, height: 600 }, at: { ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls', scale: 'make-controls' }, columns: 2, paper: 184 },
    // Under 1000 px the bar is not one row: the name has its foot, and neither the kinds nor the note's length stands in
    // it, though the tools' row has room at its start.
    { screen: 'pitch', size: { width: 960, height: 768 }, at: { ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls', scale: 'make-controls' }, columns: 2, paper: 170 },
    { screen: 'handsigns', size: { width: 1280, height: 720 }, at: { ...IN_THE_BAR, word: 'resource-tray' }, columns: 2, paper: 380 },
    { screen: 'handsigns', size: { width: 1024, height: 768 }, at: { ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls', word: 'make-controls' }, columns: 1, paper: 352 },
    // Rhythm's cards carry their own lengths, and its two kinds fit in the bar on a tablet too: no row over the tray.
    { screen: 'rhythm', size: { width: 1280, height: 720 }, at: { title: 'make-bar-head', kinds: 'make-bar-head', ...FRUIT }, columns: 2, paper: 380 },
    { screen: 'rhythm', size: { width: 1024, height: 768 }, at: { title: 'make-bar-head', kinds: 'make-bar-head', ...FRUIT }, columns: 1, paper: 428 },
    // One long column, which scrolls: a tablet held upright, and a phone, where the box stands beside the last two cards.
    { screen: 'rhythm', size: { width: 390, height: 800 }, at: { title: 'make-bar-head', kinds: 'make-controls', ...FRUIT }, columns: null, paper: null },
    // Of the two boxes the scale's is the one to leave the tray there: the word's, which is narrower, has room by the last cards.
    { screen: 'handsigns', size: { width: 360, height: 640 }, at: { ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls', scale: 'make-controls', word: 'resource-tray' }, columns: null, paper: null },
    { screen: 'pitch', size: { width: 820, height: 1180 }, at: { ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls', scale: 'make-controls' }, columns: null, paper: null },
    { screen: 'pitch', size: { width: 390, height: 800 }, at: { ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls', scale: 'make-controls' }, columns: null, paper: null },
];

/** A window that fits the whole page without scrolling it (the rules' own test). */
const fitsWindow = (size: Size) => size.width >= 900 && size.height >= 540;

async function open(page: Page, screen: Screen, size: Size): Promise<void> {
    await page.setViewportSize(size);
    await page.goto(PATHS[screen]);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    await expect(page.locator('#resource-tray .tray-card').first()).toBeVisible();
    // Each thing is put in its place in the frame that first draws the cards: on a busy machine the page was read before it.
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

/** Where each of the five things stands now: the id of what holds it, or null where this screen does not offer it. */
function arrangement(page: Page): Promise<Arrangement> {
    return page.evaluate(() => {
        const where = (id: string) => { const e = document.getElementById(id)!; return e.hidden ? null : e.parentElement!.id; };
        return { title: where('make-title'), kinds: where('make-kinds'), length: where('make-beats-field'), scale: where('make-scale-field'), word: where('make-word-field') };
    }) as Promise<Arrangement>;
}

/** The things that stand in `place`, of the four that can move, in the order the page has them. */
function standingIn(page: Page, place: string): Promise<string[]> {
    return page.evaluate((id) => [...document.getElementById(id)!.children].filter((c) => !(c as HTMLElement).hidden && ['make-kinds', 'make-beats-field', 'make-scale-field', 'make-word-field'].includes(c.id)).map((c) => c.id), place);
}

/** What the page measures of itself, in one reading. */
function measured(page: Page) {
    return page.evaluate(() => {
        const el = (sel: string) => document.querySelector<HTMLElement>(sel)!;
        const box = (sel: string) => { const b = el(sel).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
        const shown = (sel: string) => { const e = el(sel); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        const rail = el('#define-symbols-view .stage-rail'), railBox = rail.getBoundingClientRect();
        const tools = [...rail.querySelectorAll<HTMLElement>('.rail-btn')].filter((b) => b.getClientRects().length > 0);
        const main = el('#define-symbols-view .stage-main');
        return {
            shown: Object.fromEntries(['#make-title', '#make-controls', '#resource-tray', '#make-pages', '#define-canvas-container', '#define-symbols-view .stage-head',
                '#define-symbols-view .page-caption', '#define-symbols-view .stage-bottom', '#btn-prev-page', '#btn-next-page', '#btn-add-page', '#make-own-picture'].map((s) => [s, shown(s)])),
            bar: box('.app-bar'), logo: box('.app-bar .header'), barTools: box('.global-control-bar'), across: box('#place-across'), title: box('#make-title'), head: box('#make-bar-head'), length: box('#make-beats-field'),
            row: box('#make-controls'), tray: box('#resource-tray'), strip: box('#make-pages'), paper: box('#define-canvas-container'), canvas: box('#define-canvas'), frame: box('#define-symbols-view .stage-frame'),
            pager: ['#make-prev', '#make-page-count', '#make-next'].map(box), stripButtons: ['#make-prev', '#make-next', '#make-add-page', '#btn-make-video', '#btn-make-ensemble', '#make-grid'].map(box),
            turn: box('.make-pages-turn'), go: box('.make-pages-go'),
            rail: {
                columns: new Set(tools.map((t) => Math.round(t.getBoundingClientRect().left))).size,
                tools: tools.map((t) => ({ id: t.id, width: t.getBoundingClientRect().width, height: t.getBoundingClientRect().height })),
                // A word cut off at its own edge, or hanging out of the rail.
                cut: tools.filter((t) => {
                    // A tool with no word at all counts too: since KD110 was mended, every tool beside a board of cards keeps
                    // its word whatever is selected.
                    const word = t.querySelector<HTMLElement>('.rail-lbl');
                    if (!word) return true;
                    const b = word.getBoundingClientRect();
                    return word.scrollWidth > word.clientWidth + 0.5 || b.bottom > railBox.bottom + 0.5 || b.left < railBox.left - 0.5 || b.right > railBox.right + 0.5;
                }).map((t) => t.id),
                scrolls: rail.scrollHeight - rail.clientHeight,
            },
            columnScrolls: main.scrollHeight - main.clientHeight,
            pageScrolls: { down: document.documentElement.scrollHeight - innerHeight, across: document.documentElement.scrollWidth - innerWidth },
            oneRowBar: getComputedStyle(el('.app-left')).display !== 'contents',
        };
    });
}

/** The browser's complaint when sizes are changed while it is still reporting them: collected from the page's start. */
async function listenForSizeLoops(page: Page): Promise<() => Promise<string[]>> {
    await page.addInitScript(() => {
        (window as any).__sizeLoops = [];
        window.addEventListener('error', (e) => { if (/ResizeObserver/.test(String(e.message))) (window as any).__sizeLoops.push(e.message); });
    });
    return () => page.evaluate(() => (window as any).__sizeLoops as string[]);
}

test.describe('Create: a board of cards laid out as drawn @make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    for (const { screen, size, at, columns, paper } of CASES) {
        test(`${screen} at ${size.width} x ${size.height}: each thing in its place, nothing cut off or run into another, the page ${paper === null ? 'in the long column' : `at least ${paper} px tall`}`, async ({ page }) => {
            const sizeLoops = await listenForSizeLoops(page);
            await open(page, screen, size);
            await expect.poll(() => arrangement(page), 'where each thing stands').toEqual(at);
            // The page is drawn again to its frame a frame after the frame takes its size (index.tsx): it is waited for,
            // and without that redraw it would stay as wide as the frame was before the layout came on.
            if (fitsWindow(size)) {
                await expect.poll(async () => { const now = await measured(page); return Math.abs(now.canvas.width - now.paper.width); }, 'the page drawn as wide as its frame').toBeLessThanOrEqual(8);
            }
            const m = await measured(page);

            // What a board of cards shows, and what of See Song's own it does not: the heading row (the name is in the
            // bar), the page's own caption and its three page buttons (the strip has them), the bar under the stage
            // (it holds See Song's next step, and nothing here).
            const row = Object.values(at).includes('make-controls');
            expect(m.shown).toEqual({
                '#make-title': true, '#make-controls': row, '#resource-tray': true, '#make-pages': true, '#define-canvas-container': true,
                '#define-symbols-view .stage-head': false, '#define-symbols-view .page-caption': false, '#define-symbols-view .stage-bottom': false,
                '#btn-prev-page': false, '#btn-next-page': false, '#btn-add-page': false, '#make-own-picture': true,
            });
            await expect(page.locator('#make-title')).toHaveText(screen === 'rhythm' ? 'Rhythm: Create' : 'Pitch: Create');

            // Where several stand in one place they keep one order: the kinds of card, the note's length, then the
            // Pentatonic box before Show the word. It is the order they are read and reached in.
            const ORDER = ['make-kinds', 'make-beats-field', 'make-scale-field', 'make-word-field'];
            for (const place of ['make-controls', 'resource-tray']) {
                const there = await standingIn(page, place);
                expect(there, `in ${place}, in order`).toEqual(ORDER.filter((id) => there.includes(id)));
            }

            // Down the page in the order drawn: the row (where there is one), the tray, the strip, the page.
            const down = [...(row ? [m.row] : []), m.tray, m.strip, m.paper];
            down.forEach((b, i) => { if (i > 0) expect(b.top, `number ${i + 1} down the page starts under number ${i}`).toBeGreaterThanOrEqual(down[i - 1].bottom - 0.5); });
            expect(m.pageScrolls.across, 'nothing wider than the window').toBeLessThanOrEqual(0);

            // The bar. In one row the name stands after the ways out and clear of the logo, which keeps the bar's middle;
            // the note's length stands after the logo and clear of the tools. Under 1000 px the name has the bar's foot.
            if (m.oneRowBar) {
                expect(m.head.left, 'the name after the way across').toBeGreaterThanOrEqual(m.across.right);
                expect(m.logo.left - m.head.right, 'the name and the kinds clear of the logo').toBeGreaterThanOrEqual(10);
                expect(Math.abs((m.logo.left + m.logo.right) / 2 - (m.bar.left + m.bar.right) / 2), 'the logo in the bar\'s middle').toBeLessThanOrEqual(1);
                if (at.length === 'make-bar-length') {
                    expect(m.length.left, 'the note\'s length after the logo').toBeGreaterThanOrEqual(m.logo.right);
                    expect(m.barTools.left - m.length.right, 'and clear of the tools').toBeGreaterThanOrEqual(6);
                }
            } else {
                expect(m.title.top, 'the name at the bar\'s foot').toBeGreaterThanOrEqual(m.barTools.bottom);
                expect(m.title.bottom, 'inside the bar').toBeLessThanOrEqual(m.bar.bottom);
                expect(Math.abs((m.title.left + m.title.right) / 2 - (m.bar.left + m.bar.right) / 2), 'in its middle').toBeLessThanOrEqual(1);
            }
            for (const b of [m.title, m.logo, m.barTools]) expect(b.top >= m.bar.top && b.bottom <= m.bar.bottom + 0.5, 'inside the bar').toBe(true);

            // The side tools: every one a full touch target with its word whole, and none out of reach in the rail.
            for (const tool of m.rail.tools) {
                expect(Math.round(tool.width * 10) / 10, `${tool.id}: 44 px wide at least`).toBeGreaterThanOrEqual(44);
                expect(Math.round(tool.height * 10) / 10, `${tool.id}: 44 px tall at least`).toBeGreaterThanOrEqual(44);
            }
            expect(m.rail.tools.map((t) => t.id), 'the nine side tools of a board of cards').toEqual(
                ['btn-pan-up', 'btn-pan-down', 'btn-zoom-out', 'btn-zoom-in', 'make-own-picture', 'btn-delete-symbol', 'btn-clear-page', 'btn-download-pdf', 'btn-download-zip']);
            expect(m.rail.cut, 'no side tool\'s word cut off').toEqual([]);

            // The strip: each button a full touch target; the page on show between its two ways, the three on one line.
            for (const b of m.stripButtons) expect(Math.round(b.height * 10) / 10, 'a strip button 44 px tall at least').toBeGreaterThanOrEqual(44);
            expect(Math.max(...m.pager.map((b) => b.top + b.height / 2)) - Math.min(...m.pager.map((b) => b.top + b.height / 2)), 'Prev pg, the count and Next pg on one line').toBeLessThanOrEqual(2);
            expect(m.pager[0].right, 'the count after Prev pg').toBeLessThanOrEqual(m.pager[1].left + 0.5);
            expect(m.pager[1].right, 'Next pg after the count').toBeLessThanOrEqual(m.pager[2].left + 0.5);
            for (const b of [...m.stripButtons, m.pager[1]]) expect(b.left >= m.strip.left && b.right <= m.strip.right + 0.5 && b.top >= m.strip.top && b.bottom <= m.strip.bottom + 0.5, 'inside the strip').toBe(true);

            if (fitsWindow(size)) {
                // The window holds the whole page: nothing scrolls, the side tools are in as many columns as fit, and the
                // page has the rest of the stage down to its foot, drawn to its frame's width.
                expect(m.pageScrolls.down, 'the page does not scroll').toBeLessThanOrEqual(0);
                expect(m.columnScrolls, 'nor the column').toBeLessThanOrEqual(0);
                expect(m.rail.scrolls, 'nor the side tools').toBeLessThanOrEqual(0);
                expect(m.rail.columns, 'columns of side tools').toBe(columns);
                expect(m.frame.bottom - m.paper.bottom, 'the page runs to the foot of the stage').toBeLessThan(4);
                expect(m.paper.height, 'the page\'s height').toBeGreaterThanOrEqual(paper!);
                expect(m.tray.left, 'the tray, the strip and the page share their left edge').toBe(m.strip.left);
                expect(m.strip.left).toBe(m.paper.left);
            }
            expect(await sizeLoops(), 'no size changed while the browser was reporting sizes').toEqual([]);
        });
    }

    // The ways between pages stand in the strip's middle, under the tray's cards, as drawn, where the strip's end
    // leaves them the room; in a narrower window they stand as near it as the end leaves, against it. At the end is
    // what the board is for, in the order the work goes, as on Notation's page (the owner, 28 December 2026: ordered
    // and laid out by what each does and where it comes in the app): Make my video, then Use in Ensemble. At its start is
    // the page's grid, and before it the note's length where that stands here: the strip is still one line.
    test('the strip: the ways between pages in its middle where its end leaves the room, and against the end where it does not; at the end what the board is for, its video and then a part of a piece; at its start the page\'s grid, after the note\'s length where that stands there', async ({ page }) => {
        type Measured = Awaited<ReturnType<typeof measured>>;
        const offMiddle = (m: Measured) => (m.strip.left + m.strip.right) / 2 - (m.turn.left + m.turn.right) / 2;
        const atTheEnd = (m: Measured, size: string) => {
            const [, , , video, ensemble] = m.stripButtons;
            expect(m.strip.right - ensemble.right, `${size}: Use in Ensemble at the strip's end`).toBeLessThan(20);
            expect(ensemble.left - video.right, `${size}: Make my video before it, a gap between them`).toBeGreaterThanOrEqual(6);
            expect(ensemble.left - video.right, `${size}: the two together`).toBeLessThanOrEqual(14);
            expect(video.left, `${size}: after the ways between pages`).toBeGreaterThanOrEqual(m.turn.right);
            const grid = m.stripButtons[5];
            if (!size.includes('note\'s length')) expect(grid.left - m.strip.left, `${size}: the grid at the strip's start`).toBeLessThan(20);
            expect(grid.right, `${size}: before the ways between pages`).toBeLessThanOrEqual(m.turn.left);
            expect(Math.abs(video.top - ensemble.top), `${size}: on one line`).toBeLessThanOrEqual(1);
            expect(m.strip.height, `${size}: the strip is one line`).toBeLessThanOrEqual(56);
        };
        await open(page, 'pitch', { width: 1440, height: 900 });
        let m = await measured(page);
        expect(Math.abs(offMiddle(m)), '1440 px: in the strip\'s middle').toBeLessThanOrEqual(1);
        atTheEnd(m, '1440 px');

        await open(page, 'pitch', { width: 1280, height: 720 });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR });
        m = await measured(page);
        expect(Math.abs(offMiddle(m)), '1280 px: in the strip\'s middle').toBeLessThanOrEqual(1);
        atTheEnd(m, '1280 px');
        await expect(page.locator('.make-pages-go')).toHaveRole('group');
        await expect(page.locator('.make-pages-go')).toHaveAccessibleName('What to do with the board');

        await page.setViewportSize({ width: 1280, height: 800 });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR, length: 'make-pages-start' });
        m = await measured(page);
        expect(m.length.left - m.strip.left, 'the note\'s length at the strip\'s start').toBeLessThan(20);
        expect(m.length.right, 'before the grid').toBeLessThanOrEqual(m.stripButtons[5].left);
        atTheEnd(m, '1280 x 800, with the note\'s length in the strip');
        // The two are before them in the page too, in that order, so Tab and a reader meet them where they are seen.
        expect(await page.evaluate(() => document.getElementById('make-pages')!.firstElementChild!.id)).toBe('make-pages-start');
        expect(await page.evaluate(() => [...document.getElementById('make-pages-start')!.children].map((e) => e.id))).toEqual(['make-beats-field', 'make-grid']);
        // And there, where the two ends have the room to be as wide as each other, the ways keep the middle.
        expect(Math.abs(offMiddle(m)), '1280 x 800, with the note\'s length in the strip: the ways keep the middle').toBeLessThanOrEqual(1);

        // A narrower window: the end needs more than a third of the strip, and the ways stand against it.
        await open(page, 'rhythm', { width: 1120, height: 720 });
        m = await measured(page);
        expect(offMiddle(m), '1120 px: left of the middle').toBeGreaterThan(1);
        expect(offMiddle(m), '1120 px: by less than half of what stands at the end').toBeLessThan(m.go.width / 2);
        expect(m.go.left - m.turn.right, '1120 px: against the end').toBeLessThanOrEqual(16);
        atTheEnd(m, '1120 px');
    });

    test('a reader has the name of each picture button once, and nothing after it: the way back and the way across, the grid, the ways between pages, the video and the piece', async ({ page }) => {
        for (const screen of ['rhythm', 'pitch'] as const) {
            await open(page, screen, { width: 1280, height: 720 });
            for (const id of ['place-back', 'place-across', 'make-grid', 'make-prev', 'make-next', 'btn-make-video', 'btn-make-ensemble']) {
                const button = page.locator(`#${id}`), name = (await button.getAttribute('aria-label'))!;
                await expect(button, `${screen}, ${id}`).toBeVisible();
                await expect(button, `${screen}, ${id}`).toHaveAccessibleName(name);
                await expect(button, `${screen}, "${name}" is under the pointer`).toHaveAttribute('title', name);
                await expect(button, `${screen}, "${name}" is said once`).toHaveAccessibleDescription('');
            }
        }
    });

    // The strip holds six buttons, and the page is not to be shorter for them: where the strip has not the room for
    // every word on one line, words give way: first the two ways' between pages (1), then Add page's (2), then Grid's
    // (3), and no more of them than the line needs (it is measured, so it holds for any letters: layOutControls,
    // src/workspace/make-board.ts). A button without its word is its picture, a full touch target, with the same name
    // for a reader and under the pointer. The sizes: computers, with the side tools in one column and in two or three (a
    // short window), where the strip is at its narrowest for its window; tablets on their side, and held upright down to
    // the narrowest there is; and those where the note's length stands in the strip as well. (Before there was such a
    // rule the strip took two lines on an upright tablet, and the page was 48 px shorter.)
    test('where the strip has not the room for every word, words give way before the page is made shorter, and no more than it needs: each button keeps its picture and its name, and the strip stays one line', async ({ page }) => {
        const word = (id: string) => page.locator(`#${id} .make-pages-word`);
        for (const [section, width, height, away, length] of [
            ['rhythm', 1280, 720, 0], ['pitch', 1110, 800, 0], ['pitch', 1110, 540, 1], ['rhythm', 1024, 768, 1], ['pitch', 1000, 600, 1], ['pitch', 960, 768, 2], ['rhythm', 960, 640, 2],
            ['pitch', 959, 900, 1], ['rhythm', 900, 700, 2], ['pitch', 900, 640, 3], ['pitch', 899, 700, 1], ['pitch', 834, 1112, 2], ['rhythm', 820, 1180, 2], ['pitch', 768, 1024, 2], ['rhythm', 768, 600, 2],
            ['pitch', 1180, 561, 1, 'make-pages-start'], ['pitch', 1200, 720, 1, 'make-pages-start'], ['pitch', 1260, 758, 0, 'make-pages-start'], ['pitch', 1210, 760, 0, 'make-pages-start'],
        ] as readonly (readonly ['rhythm' | 'pitch', number, number, number, string?])[]) {
            const size = `${section} at ${width} x ${height}`;
            await open(page, section, { width, height });
            if (length) await expect.poll(async () => (await arrangement(page)).length, `${size}: the note's length stands in the strip`).toBe(length);
            for (const [id, goesAt] of [['make-prev', 1], ['make-next', 1], ['make-add-page', 2], ['make-grid', 3]] as const) await expect(word(id), `${size}: the word of ${id}`).toBeVisible({ visible: away < goesAt });
            for (const [id, name, title] of [
                ['make-prev', 'Previous page', 'Previous page'], ['make-next', 'Next page', 'Next page'], ['make-add-page', 'Add page', 'Add a blank page'], ['make-grid', 'Grid: 4 across, 6 down', 'Grid: 4 across, 6 down'],
            ] as const) {
                await expect(page.locator(`#${id}`), `${size}: ${id} keeps its name`).toHaveAccessibleName(name);
                await expect(page.locator(`#${id}`), `${size}: and its name under the pointer`).toHaveAttribute('title', title);
                await expect(page.locator(`#${id} .make-pages-ico`), `${size}: and its picture`).toBeVisible();
            }
            for (const id of ['btn-make-video', 'btn-make-ensemble']) await expect(page.locator(`#${id} .tile-label`), `${size}: ${id} keeps its words`).toBeVisible();
            const m = await measured(page);
            expect(m.strip.height, `${size}: the strip is one line`).toBeLessThanOrEqual(56);
            const inOrder = [...(length ? [m.length] : []), m.stripButtons[5], m.pager[0], m.pager[1], m.pager[2], m.stripButtons[2], m.stripButtons[3], m.stripButtons[4]];
            for (let i = 1; i < inOrder.length; i++) expect(inOrder[i].left, `${size}: nothing run into the one before it (${i})`).toBeGreaterThanOrEqual(inOrder[i - 1].right - 0.5);
            for (const b of m.stripButtons) {
                expect(Math.round(b.width * 10) / 10, `${size}: 44 px wide at least`).toBeGreaterThanOrEqual(44);
                expect(Math.round(b.height * 10) / 10, `${size}: 44 px tall at least`).toBeGreaterThanOrEqual(44);
            }
            expect(m.strip.right - m.stripButtons[4].right, `${size}: nothing past the strip's end`).toBeGreaterThanOrEqual(0);
            expect(m.pageScrolls.across, `${size}: nothing wider than the window`).toBeLessThanOrEqual(0);
            // No more than it needs: with the word that went last back in its place, the strip is two lines.
            if (away > 0) {
                const tall = await page.evaluate((one) => { const strip = document.getElementById('make-pages')!; strip.dataset.away = String(one); return strip.getBoundingClientRect().height; }, away - 1);
                expect(tall, `${size}: one word more is a line more`).toBeGreaterThan(90);
            }
        }
        // Under 768 px the two at the end have a line of their own, and no word gives way for them.
        await open(page, 'pitch', { width: 767, height: 900 });
        for (const id of ['make-prev', 'make-next', 'make-add-page', 'make-grid']) await expect(word(id), `767 px: the word of ${id}`).toBeVisible();
        const { stripButtons: [, , add, video] } = await measured(page);
        expect(video.top, '767 px: Make my video under Add page').toBeGreaterThanOrEqual(add.bottom - 0.5);
    });

    // Where the side tools change their columns. One column needs a stage 605 px tall (nine cards of 44 px, each with
    // 4 px and a line of word under it, 4 px between them, the rail's own 8 px): a window of 759 px. Two columns need
    // 406 px (five rows of 54 px cards): a window of 560 px; below that See Song's three columns stand.
    // (At 940 px the bar is two rows, so a window 700 px tall has a stage of 428 px: two columns, of cards that take
    // their size from the stage and not from the window.)
    for (const [width, height, columns] of [[1280, 1080, 1], [1280, 760, 1], [1280, 758, 2], [1280, 561, 2], [1280, 559, 3], [940, 700, 2]] as const) {
        test(`the side tools in a window ${width} x ${height}: ${columns} column${columns === 1 ? '' : 's'}, every card 44 px at least, no word cut off, nothing to scroll`, async ({ page }) => {
            await open(page, 'pitch', { width, height });
            await expect.poll(async () => (await measured(page)).rail.columns).toBe(columns);
            const m = await measured(page);
            expect(m.rail.tools).toHaveLength(9);
            for (const tool of m.rail.tools) {
                expect(Math.round(Math.min(tool.width, tool.height) * 10) / 10, `${tool.id}: 44 px at least`).toBeGreaterThanOrEqual(44);
                expect(Math.round(Math.max(tool.width, tool.height) * 10) / 10, `${tool.id}: 66 px at most`).toBeLessThanOrEqual(66);
                expect(Math.abs(tool.width - tool.height), `${tool.id}: square`).toBeLessThanOrEqual(0.5);
            }
            expect(m.rail.cut, 'no word cut off').toEqual([]);
            expect(m.rail.scrolls, 'nothing to scroll in the rail').toBeLessThanOrEqual(0);
        });
    }

    // Each thing is tried in its first place again whenever the window changes, so a window dragged to another size ends
    // as one opened at that size does. What had the focus keeps it through its move.
    test('a window resized ends as one opened at that size, the focus stays on what had it, and no size is changed while the browser reports sizes', async ({ page }) => {
        test.setTimeout(120_000);
        const sizeLoops = await listenForSizeLoops(page);
        await open(page, 'pitch', { width: 1280, height: 720 });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR });
        const length = page.locator('#make-beats');
        await length.focus();
        for (const { size, at } of [...CASES.filter((c) => c.screen === 'pitch').slice(1), CASES[0]]) {
            await page.setViewportSize(size);
            await expect.poll(() => arrangement(page), `${size.width} x ${size.height}`).toEqual(at);
            await expect(length, `${size.width} x ${size.height}: the note's length keeps the focus through its move`).toBeFocused();
            await expect(length).toBeVisible();
        }
        // The page's grid moves too, onto a phone's second line of the strip, and back.
        const grid = page.locator('#make-grid');
        await grid.focus();
        for (const [width, stands] of [[390, 'make-pages-turn'], [820, 'make-pages-start'], [1280, 'make-pages-start']] as const) {
            await page.setViewportSize({ width, height: 720 });
            await expect.poll(() => grid.evaluate((g) => g.parentElement!.className), `${width} px`).toBe(stands);
            await expect(grid, `${width} px: the grid keeps the focus through its move`).toBeFocused();
        }
        // The note's length still works where it ended: back in the bar.
        await length.selectOption('2');
        await page.locator('#resource-tray').getByRole('button').first().click();
        expect((await hook(page, 'getPages'))[0].tiles, 'a card placed').toHaveLength(1);
        expect(await sizeLoops(), 'no size changed while the browser was reporting sizes').toEqual([]);
    });

    test('the note\'s length: the note, the words and the arrow stand clear of each other in its list, which is drawn here and not by the browser; the note is in the middle of its room', async ({ page }) => {
        // One the browser draws may have the browser's own room before its words, and the note would stand on them.
        await open(page, 'pitch', { width: 1280, height: 720 });
        for (const beats of ['1', '2', '3', '4']) {
            await page.locator('#make-beats').selectOption(beats);
            const at = await page.locator('#make-beats').evaluate((el) => {
                const list = el as HTMLSelectElement, field = list.closest('label')!, s = getComputedStyle(list), a = getComputedStyle(field, '::after');
                const pen = document.createElement('canvas').getContext('2d')!;
                pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
                const box = list.getBoundingClientRect(), from = box.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
                const wide = parseFloat(a.width) + (a.boxSizing === 'border-box' ? 0 : parseFloat(a.borderRightWidth));
                const words = pen.measureText(list.selectedOptions[0].text), edge = parseFloat(s.borderLeftWidth);
                // The note as it is drawn: its head, its stem and its dot.
                const drawn = [...document.querySelectorAll('#make-beats-note svg > *')].map((e) => e.getBoundingClientRect());
                const note = { left: Math.min(...drawn.map((d) => d.left)), right: Math.max(...drawn.map((d) => d.right)), top: Math.min(...drawn.map((d) => d.top)), bottom: Math.max(...drawn.map((d) => d.bottom)) };
                return {
                    drawnBy: s.appearance, note: note.right,
                    room: { before: note.left - box.left - edge, after: from - words.actualBoundingBoxLeft - note.right, above: note.top - box.top - edge, under: box.bottom - edge - note.bottom },
                    from, to: from + words.width,
                    // The arrow is a square's corner, turned to point down.
                    arrow: field.getBoundingClientRect().right - parseFloat(a.right) - wide / 2 - wide * Math.SQRT1_2, line: [a.borderRightStyle, a.borderBottomStyle], edge: box.right,
                    arrowEnd: field.getBoundingClientRect().right - parseFloat(a.right) - wide / 2 + wide * Math.SQRT1_2, inner: box.right - edge,
                    drawn: a.content, ink: a.borderBottomColor, ground: s.backgroundColor,
                };
            });
            expect(at.drawnBy, 'drawn here').toBe('none');
            expect(at.note, `${beats}: the note is before the words`).toBeLessThanOrEqual(at.from + 0.5);
            // (The owner saw it on 29 December 2026: the note was 6 px from the list's edge and 12 from its words. A semibreve
            // stood at the room's foot as well.)
            expect(Math.abs(at.room.before - at.room.after), `${beats}: as far from the list's edge as from the words (${JSON.stringify(at.room)})`).toBeLessThanOrEqual(1);
            expect(Math.abs(at.room.above - at.room.under), `${beats}: as far from its top as from its foot (${JSON.stringify(at.room)})`).toBeLessThanOrEqual(1);
            expect(at.arrow - at.to, `${beats}: the words are before the arrow`).toBeGreaterThanOrEqual(4);
            // The arrow too, after the longest words. ("1 beat" is shorter, and leaves more room before it.)
            if (beats !== '1') expect(Math.abs((at.arrow - at.to) - (at.inner - at.arrowEnd)), `${beats}: as far from the words (${at.arrow - at.to} px) as from the list's edge (${at.inner - at.arrowEnd} px)`).toBeLessThanOrEqual(1);
            expect([at.drawn, ...at.line], 'the arrow is there').toEqual(['""', 'solid', 'solid']);
            expect(contrastRatio(parseColour(at.ink), parseColour(at.ground)), `${at.ink} on ${at.ground}: the arrow is seen`).toBeGreaterThanOrEqual(3);
            expect(at.arrow).toBeLessThan(at.edge);
        }
    });

    test('each thing is placed again when the tray alone changes its size, a frame later, and when the window does though the tray does not', async ({ page }) => {
        const sizeLoops = await listenForSizeLoops(page);
        await open(page, 'pitch', { width: 1280, height: 720 });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR });
        const tray = page.locator('#resource-tray');
        // The tray narrower, as when a scrollbar comes beside it: its cards fill it, and the box leaves for the row. Its
        // leaving makes the tray shorter, and the tray is what told of the change: done at once, that is a size changed
        // while the browser reports sizes, and the browser says so. A frame later it is not.
        await tray.evaluate((t) => { t.style.maxWidth = '720px'; });
        await expect.poll(() => arrangement(page), 'the tray made narrower').toEqual({ ...IN_THE_BAR, scale: 'make-controls' });
        await tray.evaluate((t) => { t.style.maxWidth = ''; });
        await expect.poll(() => arrangement(page), 'and as wide as it was').toEqual({ ...IN_THE_BAR });
        expect(await sizeLoops(), 'no size changed while the browser was reporting sizes').toEqual([]);
        // The tray held at one size while the window narrows: Pitch's kinds no longer fit before the logo. The bar's room
        // is the window's, so it is looked at again though the tray has not changed.
        await tray.evaluate((t) => { t.style.width = '900px'; t.style.alignSelf = 'flex-start'; });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR });
        const held = await tray.evaluate((t: HTMLElement) => [t.offsetWidth, t.offsetHeight]);
        await page.setViewportSize({ width: 1100, height: 720 });
        await expect.poll(() => arrangement(page), 'the window narrower, the tray as it was').toEqual({ ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls' });
        expect(await tray.evaluate((t: HTMLElement) => [t.offsetWidth, t.offsetHeight]), 'the tray did not change size').toEqual(held);
    });

    // The cards' pictures come a moment after the page, and the layout comes on with them. Each thing is put in its place
    // in the frame that first draws the tray: the kinds of card are never seen in the row over the tray on their way to
    // the bar.
    test('the first frame that shows the tray has each thing in its place', async ({ page }) => {
        // What each frame holds as it is drawn is read when the browser reports sizes: after the frame's own callbacks
        // and its layout, just before it is painted. A mark that changes size in every frame has its size reported in
        // every frame. (Read at any other moment, the page can be between two frames, with nothing of it drawn yet.)
        await page.addInitScript(() => {
            const frames: { kinds: string; row: boolean }[] = [];
            (window as any).__frames = frames;
            document.addEventListener('DOMContentLoaded', () => {
                const mark = document.createElement('div');
                mark.style.cssText = 'position: fixed; left: -9px; top: 0; width: 1px; height: 1px; pointer-events: none;';
                document.body.append(mark);
                new ResizeObserver(() => {
                    const tray = document.getElementById('resource-tray'), kinds = document.getElementById('make-kinds'), row = document.getElementById('make-controls');
                    if (tray && kinds && row && tray.getClientRects().length > 0) frames.push({ kinds: kinds.parentElement!.id, row: row.getClientRects().length > 0 });
                }).observe(mark);
                let wide = false;
                const each = () => { wide = !wide; mark.style.width = wide ? '2px' : '1px'; requestAnimationFrame(each); };
                requestAnimationFrame(each);
            });
        });
        await open(page, 'pitch', { width: 1280, height: 720 });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR });
        await expect.poll(() => page.evaluate(() => (window as any).__frames.length), 'frames drawn with the tray on show').toBeGreaterThan(3);
        const frames: { kinds: string; row: boolean }[] = await page.evaluate(() => (window as any).__frames);
        expect(frames.filter((f) => f.kinds !== 'make-bar-head' || f.row), 'frames drawn with the kinds out of the bar, or with a row over the tray').toEqual([]);
    });

    test('the strip turns the pages: the count is the page on show of how many, a way that leads nowhere is marked so and does nothing, Add page adds one and goes to it', async ({ page }) => {
        await open(page, 'pitch', { width: 1280, height: 720 });
        const prev = page.locator('#make-prev'), next = page.locator('#make-next'), add = page.locator('#make-add-page'), count = page.locator('#make-page-count');
        const onPage = async () => (await hook(page, 'getView')).page;
        // The three page buttons and the count are a group named for what they are; Make my video is not one of them.
        const group = page.getByRole('group', { name: 'Pages', exact: true });
        await expect(group).toHaveCount(1);
        await expect(group.getByRole('button')).toHaveCount(3);
        await expect(group.locator('#make-page-count')).toHaveCount(1);
        const said = page.locator('#resource-live');
        await expect(prev).toHaveAccessibleName('Previous page');
        await expect(next).toHaveAccessibleName('Next page');
        await expect(add).toHaveAccessibleName('Add page');
        await expect(prev.locator('.make-pages-word')).toHaveText('Prev pg');
        await expect(next.locator('.make-pages-word')).toHaveText('Next pg');

        // One page: neither way leads anywhere. Each is marked so, stays in reach of Tab, and does nothing.
        await expect(count).toHaveText('Page 1 / 1');
        await expect(prev).toHaveAttribute('aria-disabled', 'true');
        await expect(next).toHaveAttribute('aria-disabled', 'true');
        // (A person can press it. Playwright waits for a button marked so to come into use, so the press is forced.)
        await said.evaluate((live) => { live.textContent = ''; });
        await prev.click({ force: true });
        await next.click({ force: true });
        expect(await onPage()).toBe(0);
        expect(await hook(page, 'getPages')).toHaveLength(1);
        await expect(said, 'a way that leads nowhere says nothing').toHaveText('');
        await prev.focus();
        await expect(prev).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(next, 'Tab goes on down the strip').toBeFocused();
        await page.keyboard.press('Tab');
        await expect(add).toBeFocused();

        // Add page, by the keyboard: a second page, and the board is on it.
        await page.keyboard.press('Enter');
        await expect(count).toHaveText('Page 2 / 2');
        await expect(said).toHaveText('Page 2 added.');
        expect(await hook(page, 'getPages')).toHaveLength(2);
        expect(await onPage()).toBe(1);
        await expect(prev).toHaveAttribute('aria-disabled', 'false');
        await expect(next).toHaveAttribute('aria-disabled', 'true');
        await page.locator('#resource-tray').getByRole('button').first().click();
        expect((await hook(page, 'getPages')).map((p) => p.tiles.length), 'a card goes on the page on show').toEqual([0, 1]);

        // Back to the first page and on to the second again.
        // A page turned is said, since nothing else tells a reader of it: the count changes in sight only.
        await prev.click();
        await expect(count).toHaveText('Page 1 / 2');
        await expect(said).toHaveText('Page 1 of 2.');
        expect(await onPage()).toBe(0);
        await expect(prev).toHaveAttribute('aria-disabled', 'true');
        await expect(next).toHaveAttribute('aria-disabled', 'false');
        await said.evaluate((live) => { live.textContent = ''; });
        await prev.click({ force: true });
        expect(await onPage(), 'Prev pg on the first page does nothing').toBe(0);
        await expect(said, 'and says nothing').toHaveText('');
        await next.click();
        await expect(count).toHaveText('Page 2 / 2');
        await expect(said).toHaveText('Page 2 of 2.');
        expect(await onPage()).toBe(1);
        // The count is the page's own, which is not shown beside it.
        await expect(page.locator('#page-indicator')).toBeHidden();
        expect(await page.locator('#page-indicator').textContent()).toBe('Page 2 / 2');

        // Undo takes the card back, and then the page: the strip follows.
        await page.locator('#btn-global-undo').click();
        await page.locator('#btn-global-undo').click();
        await expect(count).toHaveText('Page 1 / 1');
        await expect(prev).toHaveAttribute('aria-disabled', 'true');
        await expect(next).toHaveAttribute('aria-disabled', 'true');
        expect(await hook(page, 'getPages')).toHaveLength(1);
    });

    test('Tab goes through the bar in the order seen: the ways out, the kinds of card, the note\'s length, the tools', async ({ page }) => {
        await open(page, 'pitch', { width: 1280, height: 720 });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR });
        await page.locator('#resource-tray').getByRole('button').first().click();      // so that Undo can be reached
        await page.locator('#place-back').focus();
        const stops: string[] = [];
        for (let i = 0; i < 5; i++) {
            await page.keyboard.press('Tab');
            stops.push(await page.evaluate(() => { const a = document.activeElement as HTMLElement; return a.id || a.textContent!.trim(); }));
        }
        expect(stops).toEqual(['place-across', 'Hand signs', 'Written note cards', 'make-beats', 'btn-global-undo']);
        // Left to right as seen.
        const lefts = await page.evaluate(() => ['#place-back', '#place-across', '#make-kinds', '.app-bar .header', '#make-beats', '#btn-global-undo'].map((s) => document.querySelector(s)!.getBoundingClientRect().left));
        expect([...lefts].sort((a, b) => a - b)).toEqual(lefts);
    });

    // The video has its own page, with its own heading: the bar's two places are a board of cards' only, and come back
    // with it, as does the page's drawing at the width of its frame.
    // (Rhythm too: it has no box that moves, so nothing but the view's going tells the page that the board has gone.)
    for (const [screen, at] of [['pitch', { ...IN_THE_BAR }], ['rhythm', { title: 'make-bar-head', kinds: 'make-bar-head', ...FRUIT }]] as const) {
      test(`${screen}: on the video's page the bar holds neither the name nor the note's length; back at the board they stand where they did, and the page is drawn to its frame`, async ({ page }) => {
        await open(page, screen, { width: 1280, height: 720 });
        await expect.poll(() => arrangement(page)).toEqual(at);
        const before = await measured(page);
        const cards = page.locator('#resource-tray').getByRole('button');
        await cards.nth(0).click();
        await cards.nth(2).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        expect(await page.evaluate(() => document.body.classList.contains('make-cards')), 'the board\'s layout is off').toBe(false);
        for (const own of ['#make-title', '#make-kinds', '#make-beats-field', '#make-bar-head', '#make-bar-length']) await expect(page.locator(own), `${own} on the video's page`).toBeHidden();
        const logo = (await page.locator('.app-bar .header').boundingBox())!, bar = (await page.locator('.app-bar').boundingBox())!;
        expect(Math.abs(logo.x + logo.width / 2 - (bar.x + bar.width / 2)), 'the logo in the bar\'s middle').toBeLessThanOrEqual(1);

        await page.locator('#back-to-sync-from-result').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await expect.poll(() => arrangement(page)).toEqual(at);
        expect(await page.evaluate(() => document.body.classList.contains('make-cards')), 'the board\'s layout is on again').toBe(true);
        await expect(page.locator('#make-title')).toBeVisible();
        await expect.poll(async () => { const m = await measured(page); return Math.abs(m.canvas.width - m.paper.width); }, 'the page drawn as wide as its frame').toBeLessThanOrEqual(8);
        const after = await measured(page);
        for (const part of ['head', 'length', 'tray', 'strip', 'paper'] as const) {
            expect({ left: Math.round(after[part].left), width: Math.round(after[part].width), height: Math.round(after[part].height) }, `${part} as it was`)
                .toEqual({ left: Math.round(before[part].left), width: Math.round(before[part].width), height: Math.round(before[part].height) });
        }
        expect((await hook(page, 'getPages'))[0].tiles, 'the two cards are on the board').toHaveLength(2);
      });
    }

    // KD111. A window too short for the tray, the strip and the page together. The stage hid what did not fit (See Song's
    // rule for its own page, which has only the board in this column), and with the cards under the page that was the
    // cards' row of controls: at 900 x 600 Make my video could not be reached at all. Here the column scrolls.
    test('in a window too short for it all nothing is out of reach: the column scrolls to the page and back to the cards, and Make my video answers', { tag: ['@KD111'] }, async ({ page }) => {
        await open(page, 'pitch', { width: 900, height: 600 });
        await expect.poll(() => arrangement(page)).toEqual({ ...IN_THE_BAR, kinds: 'make-controls', length: 'make-controls' });
        const m = await measured(page);
        expect(m.pageScrolls.down, 'the window itself does not scroll').toBeLessThanOrEqual(0);
        expect(m.columnScrolls, 'the column has more than it can show').toBeGreaterThan(0);
        /** How much of a thing's height is in sight inside the column. */
        const inSight = (selector: string) => page.evaluate((sel) => {
            const main = document.querySelector('#define-symbols-view .stage-main')!.getBoundingClientRect(), b = document.querySelector(sel)!.getBoundingClientRect();
            return Math.round(Math.max(0, Math.min(b.bottom, main.bottom, innerHeight) - Math.max(b.top, main.top, 0)));
        }, selector);
        const main = page.locator('#define-symbols-view .stage-main');
        expect(await main.evaluate((el) => getComputedStyle(el).overflowY), 'the column scrolls').toBe('auto');
        // The page: scrolled to, all of what it has here is in sight.
        await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        expect(await inSight('#define-canvas-container'), 'the page in sight at the column\'s foot').toBeGreaterThanOrEqual(118);
        expect(await inSight('#btn-make-video'), 'Make my video in sight over it').toBeGreaterThanOrEqual(44);
        // Make my video answers, and what it says is in sight.
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#resource-live')).toHaveText('Put at least one card on the board first.');
        await expect(page.locator('#make-notice')).toBeVisible();
        // Back at the top: the cards.
        await main.evaluate((el) => el.scrollTo(0, 0));
        expect(await inSight('#resource-tray .tray-card'), 'a card in sight at the column\'s head').toBeGreaterThanOrEqual(44);
        await page.locator('#resource-tray').getByRole('button').first().click();
        expect((await hook(page, 'getPages'))[0].tiles, 'and it can be placed').toHaveLength(1);
    });

    // The two took a line each on a phone until the owner asked for them on one, 29 December 2026.
    /** Make my video, then Use in Ensemble, on the strip's last line from its start to its end: half each where the words let them. */
    const sideBySide = (m: Awaited<ReturnType<typeof measured>>, width: number) => {
        const [, , , video, ensemble] = m.stripButtons;
        expect(Math.abs(video.top - ensemble.top), `${width} px: the two on one line`).toBeLessThanOrEqual(1);
        expect(Math.abs(video.left - m.go.left), `${width} px: from the strip's start`).toBeLessThanOrEqual(1);
        expect(Math.abs(ensemble.right - m.go.right), `${width} px: to its end`).toBeLessThanOrEqual(1);
        expect(m.go.width, `${width} px: which is the whole line`).toBeGreaterThan(m.strip.width - 34);
        expect(ensemble.left - video.right, `${width} px: a gap between the two`).toBeGreaterThanOrEqual(4);
        expect(ensemble.left - video.right, `${width} px: and no more`).toBeLessThanOrEqual(10);
        if (width >= 390) expect(Math.abs(video.width - ensemble.width), `${width} px: half each`).toBeLessThanOrEqual(1);
        for (const b of [video, ensemble]) expect(Math.round(b.height * 10) / 10, `${width} px: a full touch target`).toBeGreaterThanOrEqual(44);
        expect(m.strip.bottom - ensemble.bottom, `${width} px: it is the strip's last line`).toBeLessThanOrEqual(12);
        expect(m.strip.bottom - ensemble.bottom, `${width} px: which does not touch its edge`).toBeGreaterThanOrEqual(6);
    };

    test('on a phone the strip is three lines: the two ways between pages, their pictures alone, each a full touch target that keeps its name, with the count between them; the grid and Add page; and what the board is for, its video and a part of a piece side by side', async ({ page }) => {
        for (const width of [320, 360, 390, 414]) {
            await open(page, 'pitch', { width, height: 800 });
            const prev = page.locator('#make-prev'), next = page.locator('#make-next');
            await expect(prev.locator('.make-pages-word'), `${width} px: no word on Prev pg`).toBeHidden();
            await expect(next.locator('.make-pages-word'), `${width} px: no word on Next pg`).toBeHidden();
            await expect(prev).toHaveAccessibleName('Previous page');
            await expect(next).toHaveAccessibleName('Next page');
            await expect(prev).toHaveAttribute('title', 'Previous page');
            await expect(next).toHaveAttribute('title', 'Next page');
            const m = await measured(page);
            for (const b of [m.pager[0], m.pager[2]]) {
                expect(Math.round(b.width * 10) / 10, `${width} px: 44 px wide at least`).toBeGreaterThanOrEqual(44);
                expect(Math.round(b.height * 10) / 10, `${width} px: 44 px tall at least`).toBeGreaterThanOrEqual(44);
            }
            expect(Math.max(...m.pager.map((b) => b.top + b.height / 2)) - Math.min(...m.pager.map((b) => b.top + b.height / 2)), `${width} px: the three on one line`).toBeLessThanOrEqual(2);
            expect(m.pager[0].right <= m.pager[1].left + 0.5 && m.pager[1].right <= m.pager[2].left + 0.5, `${width} px: the count between its two ways`).toBe(true);
            expect(m.pageScrolls.across, `${width} px: nothing wider than the window`).toBeLessThanOrEqual(0);
            // Add page keeps its word, and so does the page's grid, which stands before it on the line under the ways: at
            // the strip's start, as in a wider window, it would take a line to itself.
            await expect(page.locator('#make-add-page .make-pages-ico + span')).toBeVisible();
            await expect(page.locator('#make-grid .make-pages-ico + span')).toBeVisible();
            const [, , add, video, ensemble, grid] = m.stripButtons;
            expect(Math.abs(grid.top - add.top), `${width} px: the grid and Add page on one line`).toBeLessThanOrEqual(1);
            expect(grid.top, `${width} px: under the ways`).toBeGreaterThanOrEqual(m.pager[0].bottom - 0.5);
            expect(add.left - grid.right, `${width} px: the grid before it, and a gap between them`).toBeGreaterThanOrEqual(4);
            expect(Math.round(m.strip.height), `${width} px: three lines, and no more room taken from the page`).toBeLessThanOrEqual(156);
            expect(video.top, `${width} px: Make my video under Add page`).toBeGreaterThanOrEqual(add.bottom - 0.5);
            sideBySide(m, width);
        }
        // So do they where the first line holds all the rest, to the widest window that is a phone's to the page. From
        // 601 px they stand at the strip's end, as wide as their words.
        await open(page, 'pitch', { width: 600, height: 900 });
        sideBySide(await measured(page), 600);
        await open(page, 'pitch', { width: 601, height: 900 });
        const wider = await measured(page);
        expect(wider.stripButtons[3].left - wider.strip.left, '601 px: Make my video is not at the strip\'s start').toBeGreaterThan(200);
        expect(Math.abs(wider.stripButtons[3].top - wider.stripButtons[4].top), '601 px: on one line').toBeLessThanOrEqual(1);
        // From 480 px the words are back.
        await open(page, 'pitch', { width: 480, height: 800 });
        await expect(page.locator('#make-prev .make-pages-word')).toBeVisible();
        await expect(page.locator('#make-next .make-pages-word')).toBeVisible();
    });

    test('the box for the syllables of Rhythm\'s cards takes no room from the page: it stands beside the last cards, or beside the two kinds where the five cards fill their line', async ({ page }) => {
        for (const [width, height, where] of [
            [320, 568, 'resource-tray'], [360, 640, 'resource-tray'], [375, 667, 'resource-tray'], [390, 844, 'resource-tray'], [480, 800, 'resource-tray'],
            [540, 800, 'make-controls'], [600, 800, 'make-controls'], [667, 375, 'make-controls'], [700, 900, 'resource-tray'], [820, 1180, 'resource-tray'], [1280, 800, 'resource-tray'],
        ] as const) {
            await open(page, 'rhythm', { width, height });
            const at = `${width} x ${height}`;
            expect((await arrangement(page)).word, `${at}: where the box stands`).toBe(where);
            // The sheet starts where it would with no box at all: both read in one go, so that nothing else changes between.
            const boxed = await page.evaluate(() => {
                const all = [...document.querySelectorAll<HTMLElement>('#resource-tray .tray-card, #make-kinds > *')].map((e) => e.getBoundingClientRect());
                const field = document.getElementById('make-word-field')!, b = field.getBoundingClientRect(), sheet = () => document.getElementById('define-canvas-container')!.getBoundingClientRect().top;
                const from = sheet();
                field.hidden = true;
                return { tall: b.height, over: all.filter((a) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5).length, right: b.right, takes: from - sheet() };
            });
            expect(boxed.tall, `${at}: a full touch target`).toBeGreaterThanOrEqual(43.5);
            expect(boxed.over, `${at}: over no card and no kind`).toBe(0);
            expect(boxed.right, `${at}: inside the window`).toBeLessThanOrEqual(width);
            expect(Math.abs(boxed.takes), `${at}: what the box takes from the page`).toBeLessThanOrEqual(0.5);
        }
    });

    test('the two boxes after the hand signs: each stands nearer its own word than the other\'s', async ({ page }) => {
        for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900], [768, 1024]] as const) {
            await open(page, 'handsigns', { width, height });
            const at = `${width} x ${height}`;
            const now = await arrangement(page);
            expect([now.scale, now.word], `${at}: both in the tray`).toEqual(['resource-tray', 'resource-tray']);
            const { oneLine, others, own } = await page.evaluate(() => {
                const words = (of: Element) => { const range = document.createRange(); range.selectNodeContents(of); return range.getBoundingClientRect(); };
                const scale = words(document.querySelector('#make-scale-field span')!), box = document.getElementById('make-word')!.getBoundingClientRect(), word = words(document.getElementById('make-word-says')!);
                return { oneLine: scale.top < box.bottom && box.top < scale.bottom, others: box.left - scale.right, own: word.left - box.right };
            });
            expect(oneLine, `${at}: side by side`).toBe(true);
            expect(others, `${at}: from "Pentatonic" to the box, and from the box to "do"`).toBeGreaterThan(own);
        }
    });

    test('in larger text the strip holds all that is in it, and where the grid stands beside the ways between pages words give way before it takes a line more', async ({ page }) => {
        const strip = (text: string) => page.evaluate((size) => {
            document.documentElement.style.fontSize = size;
            const s = document.getElementById('make-pages')!, box = s.getBoundingClientRect(), tops = (all: string[]) => all.map((q) => document.querySelector(q)!.getBoundingClientRect());
            const line = tops(['#make-grid', '#make-prev', '#make-page-count', '#make-next', '#make-add-page']);
            return {
                outside: [...s.querySelectorAll<HTMLElement>('button, .make-page-count')].filter((e) => e.checkVisibility()).filter((e) => { const b = e.getBoundingClientRect(); return b.left < box.left - 0.5 || b.right > box.right + 0.5; }).map((e) => e.id),
                cut: [...s.querySelectorAll<HTMLElement>('button')].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth).map((e) => e.id),   // words wider than their button
                oneLine: Math.max(...line.map((b) => b.top)) < Math.min(...line.map((b) => b.bottom)),
            };
        }, text);
        for (const [width, sizes, oneLine] of [[320, ['150%', '200%'], false], [390, ['150%', '200%'], false], [600, ['125%', '150%', '200%'], true], [700, ['150%', '200%'], true]] as const) {
            await open(page, 'pitch', { width, height: 800 });
            for (const text of sizes) await expect.poll(() => strip(text), `${width} px, text at ${text}`).toEqual({ outside: [], cut: [], oneLine });
        }
    });

    test('in larger text what a board is for stays on one line on a phone, and from 768 px has a line of its own under the ways, with nothing over anything', async ({ page }) => {
        const text = (size: string) => page.evaluate((size) => { document.documentElement.style.fontSize = size; return new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))); }, size);
        for (const [width, sizes] of [[339, ['110%', '120%']], [360, ['110%', '125%']], [390, ['110%', '125%', '150%']], [430, ['125%', '150%']]] as const) {
            await open(page, 'pitch', { width, height: 800 });
            for (const size of sizes) {
                await text(size);
                const { go, strip, stripButtons: [, , , video, ensemble] } = await measured(page), at = `${width} px, text at ${size}`;
                expect(Math.abs(video.top - ensemble.top), `${at}: the two on one line`).toBeLessThanOrEqual(1);
                expect(ensemble.left - video.right, `${at}: a gap between them`).toBeGreaterThanOrEqual(4);
                expect(Math.abs(video.left - go.left) + Math.abs(ensemble.right - go.right), `${at}: from the strip's start to its end`).toBeLessThanOrEqual(2);
                expect(ensemble.right, `${at}: inside the strip`).toBeLessThanOrEqual(strip.right);
            }
        }
        const places = async () => { const { strip, stripButtons } = await measured(page); return stripButtons.map((b) => [Math.round(b.left), Math.round(b.top - strip.top)]); };
        // On the narrowest phone the grid and Add page keep to one line with the text a step larger than the usual 16 px.
        await open(page, 'pitch', { width: 320, height: 800 });
        await text('18px');
        const { stripButtons: narrowest } = await measured(page);
        expect(Math.abs(narrowest[5].top - narrowest[2].top), '320 px, text at 18 px: the grid and Add page on one line').toBeLessThanOrEqual(1);

        for (const width of [768, 820, 900, 1024]) {
            await open(page, 'pitch', { width, height: 900 });
            await text('100%');
            const before = await places();
            for (const size of ['100%', '125%', '150%', '175%', '200%']) {
                await text(size);
                const { strip, stripButtons: all, pager } = await measured(page), at = `${width} px, text at ${size}`;
                const things = [pager[1], ...all];
                for (const [i, a] of things.entries()) {
                    expect(a.left >= strip.left - 0.5 && a.right <= strip.right + 0.5, `${at}: ${i} is in the strip`).toBe(true);
                    for (const b of things.slice(i + 1)) expect(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, `${at}: ${i} is over nothing`).toBe(true);
                }
                const [prev, next, add, video, ensemble, grid] = all, first = [prev, next, add, grid], middle = (b: { top: number; bottom: number }) => (b.top + b.bottom) / 2;
                expect(Math.max(...first.map(middle)) - Math.min(...first.map(middle)), `${at}: the grid, the ways and Add page on one line`).toBeLessThanOrEqual(2);
                expect(Math.abs(video.top - ensemble.top), `${at}: and what the board is for`).toBeLessThanOrEqual(1);
                const under = video.top >= add.bottom - 0.5;
                if (size === '100%') expect(under, `${at}: all on one line`).toBe(false);
                // At most two lines, whatever is in them; and on either of them the two are at the strip's end.
                expect(strip.height, `${at}: the strip`).toBeLessThanOrEqual(under ? 112 : 64);
                expect(strip.right - ensemble.right, `${at}: Use in Ensemble at the strip's end`).toBeLessThan(20);
            }
            await text('100%');
            expect(await places(), `${width} px: each where it was, once the text is what it was`).toEqual(before);
        }
    });

    // KD110: the Delete tool is a picture card with its word under it, and stays one. Until it was mended,
    // updateToolbarUI (index.tsx) wrote "Delete Selected (1)" as the button's whole content the first time anything was
    // selected: the bin and the word went, and the words did not fit in the card. A card placed from the tray is
    // selected, so on a board of cards the first card placed did it. The count is now said in the tool's name, out of
    // sight, in an element of its own.
    test('the Delete tool stays a picture card with its word under it once a card is on the board', { tag: ['@KD110', '@C17'] }, async ({ page }) => {
        await open(page, 'pitch', { width: 1366, height: 768 });
        const del = page.locator('#btn-delete-symbol');
        await expect(del.locator('.rail-ico svg'), 'at the start: its picture').toBeVisible();
        await expect(del.locator('.rail-lbl'), 'at the start: its word').toHaveText('Delete');
        await page.locator('#resource-tray').getByRole('button').first().click();
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(1);
        await expect(del.locator('.rail-ico svg'), 'with a card on the board: its picture').toBeVisible();
        await expect(del.locator('.rail-lbl'), 'with a card on the board: its word').toHaveText('Delete');
        expect(await del.evaluate((b) => b.scrollWidth <= b.clientWidth + 1), 'nothing in the card wider than the card').toBe(true);
    });

    // This layout is a board of cards' own. See Song's page, which has an uploaded sheet on it, keeps its heading row, its
    // page buttons on the rail, its caption and the bar under its stage; the stave's page has none of the strip.
    test('See Song\'s own page and the stave\'s page keep their layout: no strip, no name in the bar, the page buttons on the rail', async ({ page }) => {
        test.setTimeout(120_000);
        await openApp(page);
        await uploadFiles(page, [...boardFiles('two-page'), fixtureFile('audio/song8-full-44k.wav')]);
        await createProject(page);
        expect(await page.evaluate(() => document.body.classList.contains('make-cards')), 'See Song: not a board of cards').toBe(false);
        for (const own of ['#make-pages', '#make-own-picture', '#make-title', '#make-bar-head', '#make-bar-length', '#make-controls', '#resource-tray']) await expect(page.locator(own), `See Song: ${own}`).toBeHidden();
        for (const its of ['#define-symbols-view .stage-head', '#define-symbols-view .stage-head h2', '#define-symbols-view .page-caption', '#define-symbols-view .stage-bottom', '#btn-prev-page', '#btn-next-page', '#page-indicator']) {
            await expect(page.locator(its), `See Song: ${its}`).toBeVisible();
        }
        await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
        await page.locator('#btn-next-page').click();
        await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
        expect(await page.evaluate(() => getComputedStyle(document.querySelector('#define-symbols-view .stage-main')!).overflowY), 'See Song: its column is as it was').toBe('hidden');
        const rail = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#define-symbols-view .stage-rail .rail-btn')].filter((b) => b.getClientRects().length > 0).map((b) => b.id));
        expect(rail.slice(0, 2), 'See Song: the page buttons lead its rail').toEqual(['btn-prev-page', 'btn-next-page']);
        expect(rail).not.toContain('make-own-picture');

        await page.goto('/resource-creator-notation/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        expect(await page.evaluate(() => document.body.classList.contains('make-cards')), 'the stave: not a board of cards').toBe(false);
        for (const own of ['#make-pages', '#make-own-picture', '#make-title', '#make-bar-head', '#make-bar-length']) await expect(page.locator(own), `the stave: ${own}`).toBeHidden();
    });
});
