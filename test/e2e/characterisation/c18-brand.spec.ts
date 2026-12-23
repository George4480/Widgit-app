// Row 18: the logo. The eyes-and-quavers mark over "SeeSong" is the picture at the top
// of the app: in the middle of the app bar's one row on a desktop, with the five steps
// on its left and the tools on its right, and in the middle of a row above everything on a
// tablet or a phone. The only other things in that row are the two place cards at its ends
// (the way back, and on a Create page the way across to Resources), which place.spec.ts
// measures clear of it. It is also the browser's tab and touch icon (seesong/index.html's head).
// The master picture is docs/brand/seesong-logo.png; the app shows two copies of it at
// app size, one for the light bar and one for the dark and high-contrast bars, whose
// "SeeSong" is in the app's own text colours. The artwork is the owner's own: ".co.uk"
// was taken out of the picture, "SeeSong" was centred under the mark, and the off-white
// background was made transparent.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook, openApp } from '../support/app';
import { buildProject } from '../support/project';
import { contrastRatio, parseColour } from '../support/colour';
import { ROOT } from '../support/fixtures';
import { NOTATION, pitchKey, startMaking } from '../support/stave';

const LOGOS = '.app-bar .brand-logo';
const shown = (page: Page) => page.locator(LOGOS).filter({ visible: true });
const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));

interface Box { x: number; y: number; w: number; h: number; r: number; b: number }

/** Where the logo, the bar, the steps and the tools are, and whether the page scrolls sideways. */
async function geometry(page: Page) {
    return page.evaluate(() => {
        const box = (el: Element | null): Box | null => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
        };
        const logos = [...document.querySelectorAll('.app-bar .brand-logo')].filter((el) => getComputedStyle(el).display !== 'none');
        const root = document.documentElement;
        return {
            logos: logos.length,
            alt: logos[0]?.getAttribute('alt') ?? null,
            logo: box(logos[0] ?? null),
            bar: box(document.querySelector('.app-bar')),
            steps: box(document.getElementById('progress-stepper')),
            tools: box(document.querySelector('.global-control-bar')),
            sideways: root.scrollWidth - root.clientWidth,
        };
    });
}

/**
 * What the picture that is showing looks like on the bar behind it, read from the picture's own pixels laid over the
 * bar's colour: the contrast (WCAG) of the middle of the navy-or-white "See" and of the purple "Song" against the bar,
 * and the share of the mark's box that differs from the bar by more than 48 levels in some channel. A picture that did
 * not load, or one whose "See" was the bar's own colour, would score about 1 : 1 and about 0.
 */
async function lookOnBar(page: Page) {
    return page.evaluate(async () => {
        const img = [...document.querySelectorAll<HTMLImageElement>('.app-bar .brand-logo')].find((el) => getComputedStyle(el).display !== 'none')!;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const bar = getComputedStyle(document.querySelector('.app-bar')!).backgroundColor.match(/[\d.]+/g)!.map(Number);
        const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        const lum = (r: number, gr: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(gr) + 0.0722 * lin(b);
        const contrast = (a: number[]) => {
            const x = lum(a[0], a[1], a[2]);
            const y = lum(bar[0], bar[1], bar[2]);
            return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        };
        // The wordmark is the bottom fifth. The solid middle of each letter (not its soft edge) is told apart by hue:
        // "Song" is the purple one, in both pictures.
        const sum = { see: [0, 0, 0, 0], song: [0, 0, 0, 0] };
        for (let y = Math.floor(c.height * 0.8); y < c.height; y++) {
            for (let x = 0; x < c.width; x++) {
                const i = (y * c.width + x) * 4;
                if (d[i + 3] < 250) continue;
                const s = d[i + 2] - d[i] > 60 ? sum.song : sum.see;
                s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; s[3]++;
            }
        }
        const mean = (s: number[]) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
        // The mark is the top three quarters.
        let differing = 0;
        let counted = 0;
        for (let y = 0; y < Math.floor(c.height * 0.74); y++) {
            for (let x = 0; x < c.width; x++) {
                const i = (y * c.width + x) * 4;
                const a = d[i + 3] / 255;
                const over = [0, 1, 2].map((k) => a * d[i + k] + (1 - a) * bar[k]);
                if (Math.max(Math.abs(over[0] - bar[0]), Math.abs(over[1] - bar[1]), Math.abs(over[2] - bar[2])) > 48) differing++;
                counted++;
            }
        }
        return {
            src: img.currentSrc,
            see: sum.see[3] ? contrast(mean(sum.see)) : 0,
            song: sum.song[3] ? contrast(mean(sum.song)) : 0,
            share: differing / counted,
        };
    });
}

test.describe('@C18 the logo in the app bar', () => {
    test('it is the one picture of the app\'s name, from this site, and the words are not written out beside it', async ({ page }) => {
        await openApp(page);
        await expect(shown(page)).toHaveCount(1);
        const logo = await shown(page).evaluate((el) => {
            const img = el as HTMLImageElement;
            const box = img.getBoundingClientRect();
            return { tag: img.tagName, alt: img.getAttribute('alt'), h: box.height, loaded: img.complete, naturalW: img.naturalWidth, naturalH: img.naturalHeight, src: img.currentSrc };
        });
        expect(logo.tag).toBe('IMG');
        // Its name is "See Song", the app's name as it was (the picture reads SeeSong): the page's one level-one heading.
        expect(logo.alt).toBe('See Song');
        await expect(page.getByRole('heading', { level: 1, name: 'See Song' })).toHaveCount(1);
        // Decoded, and at least twice the size it is drawn at, so a 2x screen is sharp.
        expect(logo.loaded).toBe(true);
        expect(logo.naturalH).toBeGreaterThanOrEqual(logo.h * 2);
        expect(logo.naturalW / logo.naturalH).toBeCloseTo(320 / 420, 2);
        expect(new URL(logo.src).origin).toBe(new URL(page.url()).origin);
        // No "See Song" in words: not in the heading, and not anywhere else the bar shows.
        expect((await page.locator('.app-bar h1').innerText()).trim()).toBe('');
        expect(await page.locator('.app-bar').innerText()).not.toMatch(/see\s*song/i);
    });

    // [width, height, where it goes, how tall it is drawn]
    const LAYOUTS: [number, number, 'row' | 'above' | 'column', number][] = [
        [1920, 950, 'row', 76], [1366, 650, 'row', 76], [1280, 720, 'row', 76], [1134, 700, 'row', 76], [1100, 700, 'row', 76],
        [1024, 700, 'row', 76], [1000, 700, 'row', 76],
        // The same widths in a tall window, where the bar's cards are at their largest and the row at its tightest.
        [1100, 900, 'row', 76], [1060, 900, 'row', 76], [1059, 900, 'row', 76], [1024, 1366, 'row', 76], [1024, 768, 'row', 76],
        [1000, 800, 'row', 76],
        [999, 700, 'above', 84], [900, 700, 'above', 84],
        [899, 800, 'column', 120], [768, 1000, 'column', 120], [601, 800, 'column', 120], [600, 800, 'column', 120],
        [390, 800, 'column', 120], [320, 640, 'column', 120],
    ];
    // The logo is exactly in the middle of a one-row bar at every width. Each side has half of what the logo leaves; with
    // the way back beside them the steps need 470 px at their full size, which half is only from 1054 px, so from 1000 to
    // 1059 px the bar's cards are held to the size they have in a window 700 px tall. Before that rule the tools pushed
    // the logo 17 px off the middle in a tall window at 1000 px, and with the way back added the last step ran into it.
    // Measured, so a change to the controls' widths shows up here.

    test('it is in the middle at the top, at every width from a desktop to a small phone', async ({ page }) => {
        await openApp(page);
        for (const [width, height, where, drawnAt] of LAYOUTS) {
            await page.setViewportSize({ width, height });
            await settle(page);
            const at = `at ${width} x ${height}`;
            const m = await geometry(page);
            const { logo, bar, steps, tools } = m;
            expect(logo && bar && steps && tools, `every part is there ${at}`).toBeTruthy();
            expect(m.logos, `one picture shows ${at}`).toBe(1);
            expect(m.alt, `its name ${at}`).toBe('See Song');
            expect(m.sideways, `the page does not scroll sideways ${at}`).toBeLessThanOrEqual(0);
            expect(logo!.h, `how tall it is drawn ${at}`).toBeCloseTo(drawnAt, 0);
            // Inside the bar, and the first thing in it: the top of the bar is no more than its padding and border above it.
            expect(logo!.x, `inside the bar's left edge ${at}`).toBeGreaterThanOrEqual(bar!.x);
            expect(logo!.r, `inside the bar's right edge ${at}`).toBeLessThanOrEqual(bar!.r);
            const offset = (logo!.x + logo!.r) / 2 - (bar!.x + bar!.r) / 2;
            if (where === 'row') {
                // One row: the steps, then the logo, then the tools, with room between them.
                expect(steps!.r + 8, `room between the steps and the logo ${at}`).toBeLessThanOrEqual(logo!.x);
                expect(logo!.r + 8, `room between the logo and the tools ${at}`).toBeLessThanOrEqual(tools!.x);
                // The logo adds no height: the bar is the steps plus its own padding and border (16 px, measured at every size here).
                expect(bar!.h - steps!.h, `the bar is no taller than the steps need ${at}`).toBeLessThanOrEqual(17);
                expect(Math.abs((logo!.y + logo!.b) / 2 - (bar!.y + bar!.b) / 2), `centred in the bar's height ${at}`).toBeLessThanOrEqual(3);
                expect(Math.abs(offset), `how far from the middle ${at}`).toBeLessThanOrEqual(1.5);
            } else {
                // The top row: in the middle to a pixel and a half, and the steps and the tools are all below it.
                expect(Math.abs(offset), `how far from the middle ${at}`).toBeLessThanOrEqual(1.5);
                expect(logo!.y - bar!.y, `how far down from the top of the bar ${at}`).toBeLessThanOrEqual(12);
                expect(steps!.y, `the steps are below it ${at}`).toBeGreaterThanOrEqual(logo!.b);
                expect(tools!.y, `the tools are below it ${at}`).toBeGreaterThanOrEqual(logo!.b);
                if (where === 'above') {
                    // The steps and the tools share the row under it.
                    expect(Math.abs(steps!.y - tools!.y), `the steps and the tools share a row ${at}`).toBeLessThan(40);
                } else {
                    // A column: the tools, then the steps.
                    expect(steps!.y, `the steps are under the tools ${at}`).toBeGreaterThanOrEqual(tools!.b);
                }
            }
        }
    });

    // There is one bar, a dark one, and one picture: the one made for dark bars. Whatever the computer asks for, and whatever an
    // earlier version saved, it is the one that shows, "SeeSong" can be read on it and the mark stands out from it.
    const LOOKS: [string, { scheme?: 'light' | 'dark'; saved?: 'light' | 'dark' }][] = [
        ['by default', {}],
        ['the computer asks for light', { scheme: 'light' }],
        ['the computer asks for dark', { scheme: 'dark' }],
        ['light was saved by an earlier version', { saved: 'light' }],
    ];
    for (const [look, how] of LOOKS) {
        test(`${look}: the dark-bar picture shows, "SeeSong" can be read on the bar and the mark stands out from it`, async ({ page }) => {
            if (how.scheme) await page.emulateMedia({ colorScheme: how.scheme });
            if (how.saved) await page.addInitScript((t) => localStorage.setItem('wm-theme', t), how.saved);
            await openApp(page);
            await settle(page);
            await expect(shown(page)).toHaveCount(1);
            const seen = await lookOnBar(page);
            expect(new URL(seen.src).pathname, 'the picture that shows').toContain('seesong-logo-dark');
            // WCAG AA for text is 4.5 : 1. Measured on the earlier, darker bar: "See" 14.1 and "Song" 6.8.
            expect(seen.see, '"See" against the bar').toBeGreaterThanOrEqual(4.5);
            expect(seen.song, '"Song" against the bar').toBeGreaterThanOrEqual(4.5);
            expect(seen.share, 'the share of the mark that differs from the bar').toBeGreaterThan(0.45);
        });
    }
});

// The logo is the way back to the start menu, on a double-click (asked for on 18 December: from See Song or Create there
// was no way back but the browser's own; then "double click on the logo", so that a stray click never leaves the work).
// Leaving the page closes the project, so with work open it asks first, as Start Over does.
test.describe('@C18 a double-click on the logo goes back to the start menu', () => {
    const MENU_HEADING = 'What would you like to do?';
    const logoLink = (page: Page) => page.locator('.app-bar a.brand-home');
    const dialog = (page: Page) => page.locator('.warning-modal-overlay:visible');

    test('it is a link to the start menu, named for where it goes, and says it takes a double-click', async ({ page }) => {
        await openApp(page);
        const link = logoLink(page);
        await expect(link).toHaveAccessibleName('See Song: back to the start menu');
        await expect(link).toHaveAttribute('title', 'Double-click to go back to the start menu');
        expect(await link.evaluate((a) => (a as HTMLAnchorElement).href)).toBe(new URL('/', page.url()).href);
        await expect(page.getByRole('heading', { level: 1, name: 'See Song: back to the start menu' })).toHaveCount(1);
        const style = await link.evaluate((a) => ({ cursor: getComputedStyle(a).cursor, touch: getComputedStyle(a).touchAction, select: getComputedStyle(a).userSelect }));
        // A pointer that says it is a link; a double tap that is not a zoom; a double-click that selects nothing.
        expect(style).toEqual({ cursor: 'pointer', touch: 'manipulation', select: 'none' });
    });

    test('a single click does nothing; a double-click, with nothing open, goes straight to the start menu', async ({ page }) => {
        await openApp(page);
        const at = page.url();
        await logoLink(page).click();
        await page.waitForTimeout(500);
        expect(page.url(), 'one click stays').toBe(at);
        await expect(dialog(page)).toHaveCount(0);
        await logoLink(page).dblclick();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(MENU_HEADING);
        expect(new URL(page.url()).pathname).toBe('/');
    });

    test('with a project open, a double-click asks first: Stay here keeps the project, Go to the start menu leaves', async ({ page }) => {
        await buildProject(page, 'micro');
        const at = page.url();
        await logoLink(page).click();
        await page.waitForTimeout(500);
        await expect(dialog(page), 'one click asks nothing').toHaveCount(0);
        await logoLink(page).dblclick();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go back to the start menu?');
        await expect(dialog(page).locator('.warning-modal-body')).toContainText('Anything you have not saved is lost');
        await expect(dialog(page)).toHaveCount(1);
        await expect(dialog(page).getByRole('button', { name: 'Stay here' })).toBeFocused();
        // Its title can be read on the dialog: the neutral dialog's, not the destructive one's red (KD69).
        const [fg, bg] = await dialog(page).evaluate((o) => [
            getComputedStyle(o.querySelector('.warning-modal-title')!).color,
            getComputedStyle(o.querySelector('.warning-modal-content')!).backgroundColor,
        ]);
        expect(contrastRatio(parseColour(fg), parseColour(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        await dialog(page).getByRole('button', { name: 'Stay here' }).click();
        await expect(dialog(page)).toHaveCount(0);
        expect(page.url()).toBe(at);
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view', title: 'Micro' });

        // By the keyboard, which has no double-click: Enter on the logo.
        await logoLink(page).focus();
        await page.keyboard.press('Enter');
        await dialog(page).getByRole('button', { name: 'Go to the start menu' }).click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(MENU_HEADING);
        expect(new URL(page.url()).pathname).toBe('/');
    });

    test('in Create, with nothing made yet a double-click goes straight back; with a card on the board it asks first', async ({ page }) => {
        const MAKE = '/resource-creator-rhythm/';
        const open = async () => {
            await page.goto(MAKE);
            await page.waitForFunction(() => !!(window as any).__seesongTest);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            await expect(page.locator('#resource-tray')).toBeVisible();
        };
        await open();
        await logoLink(page).dblclick();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(MENU_HEADING);

        await open();
        await page.locator('#resource-tray').getByRole('button', { name: /^Place Beet\b/ }).click();
        await logoLink(page).dblclick();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go back to the start menu?');
        await dialog(page).getByRole('button', { name: 'Go to the start menu' }).click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(MENU_HEADING);
    });

    // KD103, fixed with the ways back that can be seen: what counted as work was a board with tiles on it or files chosen on
    // the Upload view, and a tune on the stave is neither until its video is made, so the logo left it without a word.
    test('in Notation\'s Create, with a tune being written on the stave a double-click asks first, and Stay here keeps the tune', {
        tag: ['@KD103'],
    }, async ({ page }) => {
        await startMaking(page);
        await pitchKey(page, 'G').click();
        await pitchKey(page, 'A').click();
        await logoLink(page).dblclick();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go back to the start menu?');
        expect(new URL(page.url()).pathname, 'still on Notation\'s Create').toBe(NOTATION);
        await dialog(page).getByRole('button', { name: 'Stay here' }).click();
        await expect(dialog(page)).toHaveCount(0);
        // The tune is as it was written: the box before the blue one holds the A.
        const back = page.getByRole('button', { name: 'Move the blue box back a beat' });
        await back.click();
        await expect(page.locator('#stave-board')).toHaveAttribute('aria-label', 'Stave. The blue box: bar 1, beat 2: A.');
        // With its notes taken out again there is nothing to lose, and the logo goes straight back, as it does from an empty stave.
        await page.locator('#stave-board').focus();
        await page.keyboard.press('Delete');
        await back.click();
        await page.keyboard.press('Delete');
        await expect(page.locator('#stave-board')).toHaveAttribute('aria-label', 'Stave. The blue box: bar 1, beat 1: empty.');
        await logoLink(page).dblclick();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(MENU_HEADING);
    });
});

test.describe('@C18 the logo as the tab icon and the touch icon', () => {
    test('both are the logo\'s PNG at their stated sizes, from this site, and the emoji icon is gone', async ({ page }) => {
        await openApp(page);
        const links = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"], link[rel="apple-touch-icon"]')]
                .map((l) => ({ rel: l.rel, sizes: l.getAttribute('sizes'), href: l.href })));
        // One of each. A data: icon would be the old emoji.
        expect(links.map((l) => l.rel).sort()).toEqual(['apple-touch-icon', 'icon']);
        const origin = new URL(page.url()).origin;
        const side: Record<string, number> = { icon: 32, 'apple-touch-icon': 180 };
        for (const link of links) {
            expect(link.href.startsWith(origin + '/'), `${link.rel} is served from this site`).toBe(true);
            const res = await page.request.get(link.href);
            expect(res.status(), `${link.rel} is found`).toBe(200);
            expect(res.headers()['content-type'], `${link.rel}'s type`).toContain('image/png');
            const png = await res.body();
            expect(png.subarray(1, 4).toString('latin1'), `${link.rel} is a PNG`).toBe('PNG');
            // IHDR: width and height, big-endian, at bytes 16 and 20.
            expect({ w: png.readUInt32BE(16), h: png.readUInt32BE(20) }, `${link.rel}'s size`).toEqual({ w: side[link.rel], h: side[link.rel] });
        }
        expect(links.find((l) => l.rel === 'icon')!.sizes).toBe('32x32');
    });
});

const MASTER = 'docs/brand/seesong-logo.png';
const LIGHT = 'src/assets/brand/seesong-logo-light.png';
const DARK = 'src/assets/brand/seesong-logo-dark.png';
const b64 = (file: string) => fs.readFileSync(path.join(ROOT, file)).toString('base64');

test.describe('@C18 the logo file', () => {
    test('docs/brand/seesong-logo.png is the mark over "SeeSong", transparent, with no domain, and centred', async ({ page }) => {
        await openApp(page);
        const logo = await page.evaluate(async (b64) => {
            const im = new Image();
            im.src = 'data:image/png;base64,' + b64;
            await im.decode();
            const w = im.naturalWidth, h = im.naturalHeight;
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const g = c.getContext('2d')!;
            g.drawImage(im, 0, 0);
            const d = g.getImageData(0, 0, w, h).data;
            const alpha = (x: number, y: number) => d[(y * w + x) * 4 + 3];
            const solid = (x: number, y: number) => alpha(x, y) > 128;
            // The rows that hold any solid pixel, grouped into bands: the mark, then the wordmark.
            const bands: [number, number][] = [];
            for (let y = 0, start = -1; y <= h; y++) {
                let any = false;
                if (y < h) for (let x = 0; x < w && !any; x++) any = solid(x, y);
                if (any && start < 0) start = y;
                if (!any && start >= 0) { bands.push([start, y - 1]); start = -1; }
            }
            // For a band: the columns that hold any solid pixel, as runs (a letter is one run).
            const columns = ([y0, y1]: [number, number]) => {
                const runs: [number, number][] = [];
                for (let x = 0, start = -1; x <= w; x++) {
                    let any = false;
                    if (x < w) for (let y = y0; y <= y1 && !any; y++) any = solid(x, y);
                    if (any && start < 0) start = x;
                    if (!any && start >= 0) { runs.push([start, x - 1]); start = -1; }
                }
                return runs;
            };
            const markColumns = bands[0] ? columns(bands[0]) : [];
            const textColumns = bands[1] ? columns(bands[1]) : [];
            return {
                w, h,
                corners: [alpha(0, 0), alpha(w - 1, 0), alpha(0, h - 1), alpha(w - 1, h - 1)],
                bands,
                mark: markColumns.length ? [markColumns[0][0], markColumns[markColumns.length - 1][1]] : null,
                text: textColumns.length ? [textColumns[0][0], textColumns[textColumns.length - 1][1]] : null,
                letters: textColumns.length,
            };
        }, b64(MASTER));

        // Transparent where the picture's off-white background was.
        expect(logo.corners).toEqual([0, 0, 0, 0]);
        // The mark, then the wordmark: two bands, nothing else.
        expect(logo.bands).toHaveLength(2);
        const [markX, textX] = [logo.mark!, logo.text!];
        const markWidth = markX[1] - markX[0] + 1;
        const markHeight = logo.bands[0][1] - logo.bands[0][0] + 1;
        expect(Math.abs(markWidth - markHeight), 'the mark is square').toBeLessThanOrEqual(2);
        // "SeeSong" is seven letters. With ".co.uk" it would be thirteen marks, and wider than the mark.
        expect(logo.letters, 'letters in the wordmark').toBe(7);
        expect(textX[1] - textX[0] + 1, 'the wordmark is narrower than the mark').toBeLessThan(markWidth);
        // Centred under the mark, within a pixel and a half of a 1056 px picture.
        const offset = (textX[0] + textX[1]) / 2 - (markX[0] + markX[1]) / 2;
        expect(Math.abs(offset), `the wordmark's centre is ${offset} px from the mark's`).toBeLessThanOrEqual(1.5);
    });

    test('the two app-size pictures are that logo made smaller, and they differ only in the wordmark\'s colours', async ({ page }) => {
        await openApp(page);
        // The files are PNGs of one size, 320 x 420.
        for (const file of [LIGHT, DARK]) {
            const png = fs.readFileSync(path.join(ROOT, file));
            expect(png.subarray(1, 4).toString('latin1'), `${file} is a PNG`).toBe('PNG');
            expect({ w: png.readUInt32BE(16), h: png.readUInt32BE(20) }, `${file}'s size`).toEqual({ w: 320, h: 420 });
        }
        const r = await page.evaluate(async ({ master, light, dark }) => {
            const load = async (b64: string) => {
                const im = new Image();
                im.src = 'data:image/png;base64,' + b64;
                await im.decode();
                return im;
            };
            const pixels = (im: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, w: number, h: number) => {
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                const g = c.getContext('2d')!;
                g.drawImage(im, sx, sy, sw, sh, 0, 0, w, h);
                return g.getImageData(0, 0, w, h).data;
            };
            const [m, l, d] = await Promise.all([load(master), load(light), load(dark)]);
            // The master's content: the rows and columns that hold any ink. The app-size pictures are that, with 6 px of
            // clear space on every side, made 320 x 420.
            const mc = pixels(m, 0, 0, m.naturalWidth, m.naturalHeight, m.naturalWidth, m.naturalHeight);
            let x0 = m.naturalWidth, y0 = m.naturalHeight, x1 = 0, y1 = 0;
            for (let y = 0; y < m.naturalHeight; y++) {
                for (let x = 0; x < m.naturalWidth; x++) {
                    if (mc[(y * m.naturalWidth + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
                }
            }
            const S = 6;
            const crop = [x0 - S, y0 - S, (x1 - x0 + 1) + 2 * S, (y1 - y0 + 1) + 2 * S];
            // Both through the same scaler, to a coarse grid, laid over mid-grey so that the clear parts count as well.
            const W = 160, H = 210;
            const flat = (data: Uint8ClampedArray) => {
                const out: number[] = [];
                for (let i = 0; i < data.length; i += 4) {
                    const a = data[i + 3] / 255;
                    out.push(a * data[i] + (1 - a) * 128, a * data[i + 1] + (1 - a) * 128, a * data[i + 2] + (1 - a) * 128);
                }
                return out;
            };
            const fromMaster = flat(pixels(m, crop[0], crop[1], crop[2], crop[3], W, H));
            const light64 = flat(pixels(l, 0, 0, l.naturalWidth, l.naturalHeight, W, H));
            const dark64 = flat(pixels(d, 0, 0, d.naturalWidth, d.naturalHeight, W, H));
            const meanAbs = (a: number[], b: number[], from = 0, to = a.length) => {
                let s = 0;
                for (let i = from; i < to; i++) s += Math.abs(a[i] - b[i]);
                return s / (to - from);
            };
            // Rows of the coarse grid: the mark is the top three quarters, the wordmark the bottom fifth.
            const markTo = Math.floor(H * 0.74) * W * 3;
            const wordFrom = Math.floor(H * 0.82) * W * 3;
            // The wordmark's own pixels on the full-size pictures: the mean brightness of the solid ones.
            const bright = (im: HTMLImageElement) => {
                const p = pixels(im, 0, 0, im.naturalWidth, im.naturalHeight, im.naturalWidth, im.naturalHeight);
                let s = 0, n = 0;
                for (let y = Math.floor(im.naturalHeight * 0.82); y < im.naturalHeight; y++) {
                    for (let x = 0; x < im.naturalWidth; x++) {
                        const i = (y * im.naturalWidth + x) * 4;
                        if (p[i + 3] >= 250) { s += (p[i] + p[i + 1] + p[i + 2]) / 3; n++; }
                    }
                }
                return { mean: s / n, n };
            };
            const corners = (im: HTMLImageElement) => {
                const p = pixels(im, 0, 0, im.naturalWidth, im.naturalHeight, im.naturalWidth, im.naturalHeight);
                const w = im.naturalWidth, h = im.naturalHeight;
                return [3, (w - 1) * 4 + 3, (h - 1) * w * 4 + 3, ((h - 1) * w + w - 1) * 4 + 3].map((i) => p[i]);
            };
            return {
                lightFromMaster: meanAbs(fromMaster, light64),
                markBand: meanAbs(light64, dark64, 0, markTo),
                wordBand: meanAbs(light64, dark64, wordFrom),
                lightWord: bright(l).mean,
                darkWord: bright(d).mean,
                wordPixels: [bright(l).n, bright(d).n],
                corners: [corners(l), corners(d)],
            };
        }, { master: b64(MASTER), light: b64(LIGHT), dark: b64(DARK) });

        // The light picture is the master made smaller: 1.8 levels of 255 apart on a 160 x 210 grid, with the picture held to
        // 256 colours. The same picture 2/64 of its width out of place would be 18 apart.
        expect(r.lightFromMaster, 'the light picture against the master').toBeLessThan(4);
        // The dark one has the same mark (0.3 apart), and a wordmark that is nothing like the light one's (45 apart).
        expect(r.markBand, 'the mark in the dark picture against the light one').toBeLessThan(2);
        expect(r.wordBand, 'the wordmark in the dark picture against the light one').toBeGreaterThan(25);
        // Dark letters in the light picture (mean brightness 88: "See" is (27, 29, 43), "Song" (94, 78, 206)), light ones in
        // the dark picture (214: (240, 239, 252) and (169, 156, 255)).
        expect(r.lightWord, 'the light picture\'s letters').toBeLessThan(120);
        expect(r.darkWord, 'the dark picture\'s letters').toBeGreaterThan(170);
        expect(r.wordPixels.every((n) => n > 1000), 'solid letter pixels to measure').toBe(true);
        // Transparent where the background was, in both.
        expect(r.corners).toEqual([[0, 0, 0, 0], [0, 0, 0, 0]]);
    });
});
