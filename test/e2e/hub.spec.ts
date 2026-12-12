import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './support/test';
import { contrastRatio, parseColour } from './support/colour';
import { ROOT } from './support/fixtures';
import type { Page } from '@playwright/test';

/**
 * The start menu (docs/design/start-menu): the site's root page, shown at /?menu until it opens to
 * visitors (docs/delivery-plan.md, slice C). Three equal choices, each one link.
 */
const CARDS = [
    { name: 'See Song', description: 'Turn a songboard into a song video', href: '/seesong/' },
    { name: 'Rhythm', description: 'Say, clap and read rhythm patterns', href: '#rhythm' },
    { name: 'Notation', description: 'Solfege, letter names and the staff', href: '#notation' },
] as const;

const PHONE = { width: 390, height: 800 };
const COMPUTER = { width: 1280, height: 720 };

async function openMenu(page: Page, hash = ''): Promise<void> {
    await page.goto(`/?menu${hash}`);
    await expect(page.locator('h1:visible')).toBeVisible();
}

/** What a click or a touch at a point would land on: the link it is inside, if any. */
const linkAt = (page: Page, x: number, y: number) =>
    page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('a')?.getAttribute('href') ?? null, [x, y]);

test.describe('the start menu @hub', () => {
    test.use({ viewport: COMPUTER });

    test('has three equal choices, each one link named by its word and described by its line @smoke', async ({ page }) => {
        await openMenu(page);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to do?');
        const menu = page.locator('#view-menu');
        await expect(menu.getByRole('link')).toHaveCount(3);
        await expect(menu.getByRole('button')).toHaveCount(0);
        for (const { name, description, href } of CARDS) {
            const link = page.getByRole('link', { name, exact: true });
            await expect(link, name).toHaveAccessibleDescription(description);
            await expect(link, name).toHaveAttribute('href', href);
        }
        // The same as the accessibility tree a screen reader is given.
        await expect(page.locator('main')).toMatchAriaSnapshot(`
          - main:
            - heading "What would you like to do?" [level=1]
            - list:
              - listitem:
                - link "See Song":
                  - /url: /seesong/
                  - text: See Song Turn a songboard into a song video
              - listitem:
                - link "Rhythm":
                  - /url: "#rhythm"
                  - text: Rhythm Say, clap and read rhythm patterns
              - listitem:
                - link "Notation":
                  - /url: "#notation"
                  - text: Notation Solfege, letter names and the staff
        `);
    });

    test('nothing inside a card is a second control, and the pictures are decorative', async ({ page }) => {
        await openMenu(page);
        for (const { name } of CARDS) {
            const card = page.getByRole('link', { name, exact: true });
            await expect(card.locator('a, button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'), name).toHaveCount(0);
            await expect(card.locator('img'), name).toHaveAttribute('alt', '');
        }
    });

    for (const [label, size] of [['on a computer', COMPUTER], ['on a phone', PHONE]] as const) {
        test(`the cards are equal in size and laid out as the mock-up has them, ${label}`, async ({ page }) => {
            await page.setViewportSize(size);
            await openMenu(page);
            const boxes = await Promise.all(CARDS.map(async ({ name }) => {
                const tile = page.getByRole('link', { name, exact: true }).locator('.tile');
                return (await tile.boundingBox())!;
            }));
            for (const b of boxes) {
                expect(Math.abs(b.width - boxes[0].width), 'equal widths').toBeLessThanOrEqual(1);
                expect(Math.abs(b.height - boxes[0].height), 'equal heights').toBeLessThanOrEqual(1);
                expect(Math.abs(b.width - b.height), 'square').toBeLessThanOrEqual(1);
            }
            if (size === COMPUTER) {
                // Three columns: one row, left to right, 288 px each.
                expect(boxes.map((b) => Math.round(b.y))).toEqual([boxes[0].y, boxes[0].y, boxes[0].y].map(Math.round));
                expect(boxes[0].x).toBeLessThan(boxes[1].x);
                expect(boxes[1].x).toBeLessThan(boxes[2].x);
                expect(Math.round(boxes[0].width)).toBe(288);
            } else {
                // Rows: one column, top to bottom, with the 128 px picture at the left.
                expect(boxes.map((b) => Math.round(b.x))).toEqual([boxes[0].x, boxes[0].x, boxes[0].x].map(Math.round));
                expect(boxes[0].y).toBeLessThan(boxes[1].y);
                expect(boxes[1].y).toBeLessThan(boxes[2].y);
                expect(Math.round(boxes[0].width)).toBe(128);
            }
            // The cards are centred under the heading, as in the mock-up.
            const heading = (await page.locator('h1:visible').boundingBox())!;
            const left = Math.min(...boxes.map((b) => b.x));
            const right = Math.max(...boxes.map((b) => b.x + b.width));
            if (size === COMPUTER) expect(Math.abs((left + right) / 2 - (heading.x + heading.width / 2))).toBeLessThanOrEqual(1);
            // Nothing needs scrolling at these sizes.
            expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
        });
    }

    test('the whole card is the target: its picture, its edge, its word, its line and the space between @smoke', async ({ page }) => {
        for (const size of [COMPUTER, PHONE]) {
            await page.setViewportSize(size);
            await openMenu(page);
            for (const { name, href } of CARDS) {
                const card = page.getByRole('link', { name, exact: true });
                const tile = (await card.locator('.tile').boundingBox())!;
                const word = (await card.locator('.word').boundingBox())!;
                const desc = (await card.locator('.desc').boundingBox())!;
                const at = (x: number, y: number) => linkAt(page, x, y);
                const where = `${name} at ${size.width}`;
                expect(await at(tile.x + tile.width / 2, tile.y + tile.height / 2), `${where}: the picture`).toBe(href);
                expect(await at(tile.x + tile.width * 0.04, tile.y + tile.height / 2), `${where}: the tile's padding`).toBe(href);
                expect(await at(tile.x + tile.width / 2, tile.y + 1.5), `${where}: the tile's edge`).toBe(href);
                expect(await at(word.x + word.width / 2, word.y + word.height / 2), `${where}: the word`).toBe(href);
                expect(await at(desc.x + desc.width / 2, desc.y + desc.height / 2), `${where}: the line`).toBe(href);
                // And just outside the card is the page, not a link.
                expect(await at(tile.x - 6, tile.y + tile.height / 2), `${where}: beside the card`).toBeNull();
            }
        }
    });

    test('a click on the picture, and on the line, takes each card to where it goes', async ({ page }) => {
        for (const part of ['.tile', '.desc'] as const) {
            await openMenu(page);
            await page.getByRole('link', { name: 'Rhythm', exact: true }).locator(part).click();
            await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm');
            await openMenu(page);
            await page.getByRole('link', { name: 'Notation', exact: true }).locator(part).click();
            await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notation');
            await openMenu(page);
            await page.getByRole('link', { name: 'See Song', exact: true }).locator(part).click();
            await page.waitForURL('**/seesong/');
            await expect(page.locator('#upload-view')).toBeVisible();
        }
    });

    test('one Tab stop for each card, in order; Enter follows the link; the focus is drawn round the whole card', async ({ page }) => {
        await openMenu(page);
        const focused = () => page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null;
            const a = el?.closest('a');
            return a ? a.getAttribute('href') : (el ? el.tagName : null);
        });
        const background = parseColour(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
        for (const { name, href } of CARDS) {
            await page.keyboard.press('Tab');
            expect(await focused(), `Tab to ${name}`).toBe(href);
            const ring = await page.getByRole('link', { name, exact: true }).evaluate((el) => {
                const s = getComputedStyle(el);
                return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), colour: s.outlineColor, offset: parseFloat(s.outlineOffset) };
            });
            expect(ring.style, `${name}: outline`).toBe('solid');
            expect(ring.width, `${name}: outline width`).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(parseColour(ring.colour), background), `${name}: the ring against the page`).toBeGreaterThanOrEqual(3);
        }
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.activeElement?.closest('a.door') ?? null), 'a fourth Tab leaves the cards: three stops, no more').toBeNull();
        await page.keyboard.press('Shift+Tab');
        expect(await focused(), 'Shift+Tab comes back to the last card').toBe('#notation');
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm');
    });

    test('a card is at least 44 px each way', async ({ page }) => {
        for (const size of [COMPUTER, PHONE]) {
            await page.setViewportSize(size);
            await openMenu(page);
            for (const { name } of CARDS) {
                const box = (await page.getByRole('link', { name, exact: true }).boundingBox())!;
                expect(box.width, `${name} at ${size.width}`).toBeGreaterThanOrEqual(44);
                expect(box.height, `${name} at ${size.width}`).toBeGreaterThanOrEqual(44);
            }
        }
    });

    test('it does not scroll sideways at 320 px, and every card is wholly on screen, however large the text is made', async ({ page }) => {
        // Text enlarged by the device (the root font size, as Android and iOS do) must drop the words beneath the
        // picture, not push the page wider than the screen.
        for (const [width, height, percent] of [[320, 568, 100], [320, 568, 150], [320, 568, 200], [320, 568, 300], [390, 800, 300]] as const) {
            await page.setViewportSize({ width, height });
            await openMenu(page);
            await page.addStyleTag({ content: `html { font-size: ${percent}% }` });
            const where = `${width} px wide, text at ${percent}%`;
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), where).toBe(true);
            for (const { name } of CARDS) {
                const box = (await page.getByRole('link', { name, exact: true }).boundingBox())!;
                expect(box.x, `${name}, ${where}`).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width, `${name}, ${where}`).toBeLessThanOrEqual(width);
            }
        }
    });

    test('a visitor who is sent on to the app does not download the menu\'s pictures', async ({ page }) => {
        const requested: string[] = [];
        page.on('request', (r) => requested.push(r.url()));
        // Keep the visitor on the root page while the move to the app is still under way, and see what it fetched.
        await page.route('**/seesong/**', () => new Promise(() => {}));
        await page.goto('/', { waitUntil: 'commit' });
        await page.waitForTimeout(800);
        expect(requested.some((u) => /\/seesong\//.test(u)), 'the move to the app began').toBe(true);
        expect(requested.filter((u) => /seesong-mark|\.(?:png|svg|jpe?g|webp)(?:\?|$)/.test(u)), 'pictures fetched for a page nobody is shown').toEqual([]);
    });

    test('nothing of the app is loaded, and the script it does load is small', async ({ page }) => {
        const scripts: { url: string; bytes: number }[] = [];
        page.on('response', async (res) => {
            if (res.request().resourceType() === 'script') scripts.push({ url: res.url(), bytes: (await res.body()).length });
        });
        await openMenu(page);
        await page.waitForLoadState('networkidle');
        expect(scripts.length, 'the start menu has a script').toBeGreaterThan(0);
        expect(scripts.filter((s) => /seesong|pdf|jspdf|jszip|html2canvas|purify|index\.tsx/i.test(s.url)).map((s) => s.url), 'app code on the start menu').toEqual([]);
        expect(scripts.reduce((n, s) => n + s.bytes, 0), 'bytes of script').toBeLessThan(30_000);
    });
});

test.describe('the start menu looks right in each theme @hub', () => {
    test.use({ viewport: COMPUTER });

    const LOOKS: { name: string; setUp: (page: Page) => Promise<unknown> }[] = [
        { name: 'light', setUp: async () => {} },
        { name: 'dark, chosen in the app', setUp: (page) => page.addInitScript(() => localStorage.setItem('wm-theme', 'dark')) },
        { name: 'dark, asked for by the computer', setUp: (page) => page.emulateMedia({ colorScheme: 'dark' }) },
        { name: 'light chosen in the app, the computer asking for dark', setUp: async (page) => {
            await page.addInitScript(() => localStorage.setItem('wm-theme', 'light'));
            await page.emulateMedia({ colorScheme: 'dark' });
        } },
        { name: 'high contrast, asked for by the computer', setUp: (page) => page.emulateMedia({ contrast: 'more' }) },
    ];

    for (const look of LOOKS) {
        test(`every word is readable and the focus ring is seen: ${look.name}`, async ({ page }) => {
            await look.setUp(page);
            await openMenu(page);
            const read = (selector: string) => page.locator(`${selector}:visible`).first().evaluate((el) => getComputedStyle(el).color);
            const ground = parseColour(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
            for (const selector of ['h1', '.word', '.desc']) {
                const ratio = contrastRatio(parseColour(await read(selector)), ground);
                expect(ratio, `${selector} against the page`).toBeGreaterThanOrEqual(4.5);
            }
            await page.keyboard.press('Tab');
            const ring = parseColour(await page.getByRole('link', { name: 'See Song', exact: true }).evaluate((el) => getComputedStyle(el).outlineColor));
            expect(contrastRatio(ring, ground), 'the focus ring against the page').toBeGreaterThanOrEqual(3);
            // The theme really is the one asked for.
            const dark = await page.evaluate(() => {
                const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
                return (r + g + b) / 3 < 128;
            });
            expect(dark, 'the page is dark').toBe(/^(dark|high)/.test(look.name));
        });
    }

    test('forced colours: the card is edged in the text colour, 3 px at every width, with a highlight on a hover; the focus is drawn', async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        const system = (name: string) => page.evaluate((n) => {
            const probe = document.createElement('i');
            probe.style.color = n;
            document.body.append(probe);
            const colour = getComputedStyle(probe).color;
            probe.remove();
            return colour;
        }, name);
        const card = (name: string) => page.getByRole('link', { name, exact: true });
        const edge = (name: string) => card(name).locator('.tile').evaluate((el) => {
            const st = getComputedStyle(el);
            return { width: st.borderTopWidth, style: st.borderTopStyle, colour: st.borderTopColor, shadow: st.boxShadow };
        });
        for (const size of [COMPUTER, PHONE]) {
            await page.setViewportSize(size);
            await openMenu(page);
            const canvasText = await system('CanvasText');
            const highlight = await system('Highlight');
            expect(canvasText).not.toBe(highlight);
            for (const { name } of CARDS) {
                expect(await edge(name), `${name} at ${size.width}`).toEqual({ width: '3px', style: 'solid', colour: canvasText, shadow: 'none' });
            }
            await card('Rhythm').hover();
            expect((await edge('Rhythm')).colour, `a hover at ${size.width}`).toBe(highlight);
            await page.mouse.move(0, 0);
            await page.keyboard.press('Tab');
            const ring = await card('See Song').evaluate((el) => {
                const st = getComputedStyle(el);
                return { style: st.outlineStyle, width: st.outlineWidth, colour: st.outlineColor };
            });
            expect(ring, `the focus at ${size.width}`).toEqual({ style: 'solid', width: '4px', colour: highlight });
        }
    });

    test('nothing moves on a hover when the computer asks for less motion', async ({ page }) => {
        const transition = () => page.locator('.tile').first().evaluate((el) => getComputedStyle(el).transitionDuration);
        await openMenu(page);
        expect(await transition(), 'with no preference there is a short fade').toMatch(/^0\.15s(?:, 0\.15s)*$/);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect(await transition(), 'asked for less motion').toMatch(/^0s(?:, 0s)*$/);
        // Nothing is moved by a hover at any time: no transform.
        await page.getByRole('link', { name: 'Rhythm', exact: true }).hover();
        expect(await page.locator('.tile').nth(1).evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    });
});

test.describe('the two areas\' pages @hub', () => {
    test.use({ viewport: COMPUTER });

    for (const { name, href } of CARDS.slice(1)) {
        const hash = href;
        test(`${name}: a card opens its page, with the focus on its heading; the way back is a link @smoke`, async ({ page }) => {
            await openMenu(page);
            await page.getByRole('link', { name, exact: true }).click();
            await expect(page).toHaveURL(new RegExp(`\\?menu${hash}$`));
            await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
            await expect(page.locator('#view-menu')).toBeHidden();
            await expect(page).toHaveTitle(`${name} — See Song`);
            expect(await page.evaluate(() => document.activeElement?.tagName + ':' + document.activeElement?.textContent), 'focus').toBe(`H1:${name}`);
            await expect(page.locator('.view:not([hidden]) .note')).toHaveText('The first sets are being made.');
            const back = page.getByRole('link', { name: 'Back to the menu' });
            expect((await back.boundingBox())!.height, 'a target of 44 px').toBeGreaterThanOrEqual(44);
            await back.click();
            await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to do?');
            await expect(page).toHaveTitle('See Song — symbol karaoke maker');
            expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('What would you like to do?');
        });

        test(`${name}: its address opens its page directly; the way back, then the browser's Back and Forward, step through the views`, async ({ page }) => {
            const heading = () => page.getByRole('heading', { level: 1 });
            await openMenu(page, hash);
            await expect(heading()).toHaveText(name);
            await page.getByRole('link', { name: 'Back to the menu' }).click();
            await expect(heading()).toHaveText('What would you like to do?');
            await page.goBack();
            await expect(heading()).toHaveText(name);
            await page.goForward();
            await expect(heading()).toHaveText('What would you like to do?');
            // The card leads on from the menu again, and one Back undoes it.
            await page.getByRole('link', { name, exact: true }).click();
            await expect(heading()).toHaveText(name);
            await page.goBack();
            await expect(heading()).toHaveText('What would you like to do?');
        });
    }

    test('an address that names no area shows the menu', async ({ page }) => {
        for (const hash of ['#bogus', '#', '#rhythms', '#%E0%A4%A']) {
            await page.goto('about:blank');          // a fresh load each time, not a change of hash inside the page
            await openMenu(page, hash);
            await expect(page.getByRole('heading', { level: 1 }), hash).toHaveText('What would you like to do?');
        }
    });

    test('the right view is drawn from the first paint, before any script has run', async ({ page }) => {
        // With every script request refused, only the page's own inline script and its CSS decide what is shown.
        await page.route('**/*', (route) => route.request().resourceType() === 'script' ? route.abort() : route.fallback());
        await openMenu(page, '#rhythm');
        await expect(page.locator('#view-rhythm')).toBeVisible();
        await expect(page.locator('#view-menu')).toBeHidden();
        await page.goto('about:blank');
        await openMenu(page, '#notation');
        await expect(page.locator('#view-notation')).toBeVisible();
        await expect(page.locator('#view-menu')).toBeHidden();
        // And without a hash, or with one that names no area, the menu itself, with its three links.
        for (const hash of ['', '#bogus']) {
            await page.goto('about:blank');
            await openMenu(page, hash);
            await expect(page.locator('#view-menu').getByRole('link')).toHaveCount(3);
            await expect(page.locator('#view-rhythm')).toBeHidden();
        }
    });

    test('only one view is in the accessibility tree at a time', async ({ page }) => {
        await openMenu(page, '#notation');
        await expect(page.getByRole('heading')).toHaveCount(1);
        await expect(page.getByRole('link')).toHaveCount(1);
    });
});

// The page is built from the reference render (docs/design/start-menu): the same layout, rectangle for rectangle,
// and nearly the same pixels. The pictures are drawn from their own files, so they are not the same pixels
// exactly; every threshold below is about twice what the first run measured (1280 x 720: 0.46 mean error,
// 1.0% of pixels over 16 levels; 390 x 800: 0.35 and 0.72%), then frozen.
test.describe('the start menu matches the approved design @hub', () => {
    const MIME: Record<string, string> = { '.html': 'text/html', '.png': 'image/png', '.woff2': 'font/woff2' };

    /** Serve the reference page, its fonts and its picture from the repository, as if at the same origin. */
    async function serveReference(page: Page): Promise<void> {
        await page.route(/\/(?:docs|src\/assets\/fonts)\//, (route) => {
            const url = new URL(route.request().url());
            const file = path.join(ROOT, decodeURIComponent(url.pathname));
            if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
            return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: MIME[path.extname(file)] ?? 'application/octet-stream' });
        });
    }

    /** The fonts loaded and every picture decoded, so a screenshot cannot catch a tile before its picture. */
    const settled = (page: Page) => page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((im) => im.decode().catch(() => {})));
    });

    const RECTS = ['h1', '.menu', '.menu li:nth-child(1) .tile', '.menu li:nth-child(2) .tile', '.menu li:nth-child(3) .tile',
        '.menu li:nth-child(1) .word', '.menu li:nth-child(2) .word', '.menu li:nth-child(3) .word',
        '.menu li:nth-child(1) .desc', '.menu li:nth-child(2) .desc', '.menu li:nth-child(3) .desc'];
    const rects = (page: Page) => page.evaluate((selectors) => selectors.map((s) => {
        const r = document.querySelector(s)!.getBoundingClientRect();
        return [s, r.x, r.y, r.width, r.height] as [string, number, number, number, number];
    }), RECTS);

    for (const size of [COMPUTER, PHONE]) {
        test(`at ${size.width} x ${size.height}`, async ({ page }) => {
            await page.setViewportSize(size);
            await serveReference(page);
            await page.goto('/docs/design/start-menu/index.html');
            await settled(page);
            const reference = { rects: await rects(page), image: await page.screenshot({ animations: 'disabled' }) };
            await openMenu(page);
            await settled(page);
            const hub = { rects: await rects(page), image: await page.screenshot({ animations: 'disabled' }) };

            // The layout is the same, box for box.
            for (const [i, [selector, x, y, w, h]] of hub.rects.entries()) {
                const [, rx, ry, rw, rh] = reference.rects[i];
                for (const [what, a, b] of [['x', x, rx], ['y', y, ry], ['width', w, rw], ['height', h, rh]] as const) {
                    expect(Math.abs(a - b), `${selector} ${what}: ${a} against the reference's ${b}`).toBeLessThanOrEqual(0.5);
                }
            }
            // And nearly the same pixels.
            const diff = await page.evaluate(async ([a, b]) => {
                const load = async (data: string) => {
                    const im = new Image(); im.src = `data:image/png;base64,${data}`; await im.decode();
                    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
                    const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0);
                    return ctx.getImageData(0, 0, c.width, c.height);
                };
                const [ia, ib] = await Promise.all([load(a), load(b)]);
                if (ia.width !== ib.width || ia.height !== ib.height) return { error: 'sizes differ' };
                let sum = 0, over = 0;
                for (let i = 0; i < ia.data.length; i += 4) {
                    let worst = 0;
                    for (let k = 0; k < 3; k++) { const d = Math.abs(ia.data[i + k] - ib.data[i + k]); sum += d; if (d > worst) worst = d; }
                    if (worst > 16) over++;
                }
                const pixels = ia.width * ia.height;
                return { mean: sum / (pixels * 3), over: over / pixels };
            }, [reference.image.toString('base64'), hub.image.toString('base64')]);
            expect(diff, 'same size').not.toHaveProperty('error');
            expect((diff as { mean: number }).mean, 'mean error per colour channel').toBeLessThanOrEqual(1);
            expect((diff as { over: number }).over, 'share of pixels more than 16 levels out').toBeLessThanOrEqual(0.02);
        });
    }
});
