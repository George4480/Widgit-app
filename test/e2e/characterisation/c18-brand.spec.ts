// Row 18: the logo. The eyes-and-quavers mark is the picture in the app bar and
// the browser's tab and touch icons (index.html's head and app bar), and the
// master picture of the mark over "SeeSong" is docs/brand/seesong-logo.png. The
// artwork is the owner's own: ".co.uk" was taken out of the picture, "SeeSong" was
// centred under the mark, and the off-white background was made transparent.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { openApp } from '../support/app';
import { ROOT } from '../support/fixtures';

const MARK = '.app-bar .brand-mark';
const TITLE = '.app-bar h1';

/**
 * The share of the mark's box that differs from the app bar behind it by more
 * than 48 levels in some colour channel. A mark that did not load, or that was
 * hidden, or that was one colour with the bar, would score about 0.
 */
async function markShare(page: Page): Promise<number> {
    const png = await page.locator(MARK).screenshot();
    const bar = await page.locator('.app-bar').evaluate((el) => getComputedStyle(el).backgroundColor);
    return page.evaluate(async ({ b64, bar }) => {
        const im = new Image();
        im.src = 'data:image/png;base64,' + b64;
        await im.decode();
        const c = document.createElement('canvas');
        c.width = im.naturalWidth;
        c.height = im.naturalHeight;
        const g = c.getContext('2d')!;
        g.drawImage(im, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const [r, gr, b] = bar.match(/[\d.]+/g)!.map(Number);
        let differing = 0;
        for (let i = 0; i < d.length; i += 4) {
            if (Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - gr), Math.abs(d[i + 2] - b)) > 48) differing++;
        }
        return differing / (d.length / 4);
    }, { b64: png.toString('base64'), bar });
}

test.describe('@C18 the logo in the app bar', () => {
    test('the mark is the logo\'s picture at 40 px, from this site, and the title still names the app', async ({ page }) => {
        await openApp(page);
        await expect(page.locator(MARK)).toBeVisible();
        const mark = await page.locator(MARK).evaluate((el) => {
            const img = el as HTMLImageElement;
            const box = img.getBoundingClientRect();
            return {
                tag: img.tagName, alt: img.getAttribute('alt'), w: box.width, h: box.height,
                loaded: img.complete, naturalW: img.naturalWidth, naturalH: img.naturalHeight, src: img.currentSrc,
            };
        });
        expect(mark.tag).toBe('IMG');
        // Decorative: the title beside it names the app, and a name here would be read twice.
        expect(mark.alt).toBe('');
        expect({ w: mark.w, h: mark.h }).toEqual({ w: 40, h: 40 });
        // Decoded, square, and at least twice its size, so a 2x screen is sharp.
        expect(mark.loaded).toBe(true);
        expect(mark.naturalW).toBe(mark.naturalH);
        expect(mark.naturalW).toBeGreaterThanOrEqual(80);
        expect(new URL(mark.src).origin).toBe(new URL(page.url()).origin);
        // The title is the app's name as it was: "See Song", two words (the logo's picture reads SeeSong).
        await expect(page.locator(TITLE)).toHaveText('See Song');
    });

    test('below 1100 px the title is dropped and the mark stays, down to a phone', async ({ page }) => {
        await openApp(page);
        for (const [width, titleShown] of [[1100, true], [1099, false], [768, false], [390, false]] as const) {
            await page.setViewportSize({ width, height: 900 });
            const where = `at ${width} px`;
            if (titleShown) await expect(page.locator(TITLE), `the title ${where}`).toBeVisible();
            else await expect(page.locator(TITLE), `the title ${where}`).toBeHidden();
            await expect(page.locator(MARK), `the mark ${where}`).toBeVisible();
            const box = await page.locator(MARK).boundingBox();
            expect({ w: box!.width, h: box!.height }, `the mark's size ${where}`).toEqual({ w: 40, h: 40 });
        }
    });

    for (const [theme, buttons] of [
        ['light', []],
        ['dark', ['#btn-toggle-theme']],
        ['high contrast', ['#btn-toggle-high-contrast']],
    ] as const) {
        test(`the mark stands out from the bar in ${theme}`, async ({ page }) => {
            await openApp(page);
            for (const button of buttons) await page.locator(button).click();
            // Measured at 0.59 (light), 0.81 (dark) and 0.85 (high contrast).
            expect(await markShare(page), `the share of the mark that differs from the bar in ${theme}`).toBeGreaterThan(0.45);
        });
    }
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

test.describe('@C18 the logo file', () => {
    test('docs/brand/seesong-logo.png is the mark over "SeeSong", transparent, with no domain, and centred', async ({ page }) => {
        await openApp(page);
        const b64 = fs.readFileSync(path.join(ROOT, 'docs/brand/seesong-logo.png')).toString('base64');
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
        }, b64);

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
});
