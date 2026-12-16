import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './support/test';
import { contrastRatio, parseColour } from './support/colour';
import { ROOT } from './support/fixtures';
import type { Page } from '@playwright/test';

/**
 * The start menu (docs/design/start-menu): the site's root page, shown at /?menu until it opens to
 * visitors (docs/delivery-plan.md, slice C). Four equal choices, each one link.
 */
// In the owner's order ("Rhythm, notation pitch seesong", read literally): the app is last. This list is the
// expectation, written out apart from the page, so a reorder of the page is a failure here until it is meant.
const CARDS = [
    { name: 'Rhythm', description: 'Say, clap and read rhythm patterns', href: '#rhythm', picture: '/src/hub/icons/rhythm.png' },
    { name: 'Notation', description: 'Reading music on the staff', href: '#notation', picture: '/src/hub/icons/notation.png' },
    { name: 'Pitch', description: 'Solfege, letter names and singing', href: '#pitch', picture: '/src/hub/icons/pitch.png' },
    { name: 'See Song', description: 'Turn symbol songboards into karaoke videos', href: '/resource-creator/', picture: '/src/hub/seesong-mark.png' },
] as const;

/** The cards that lead to a page of this site (Rhythm, Notation, Pitch); See Song's opens the app. */
const AREA_CARDS = CARDS.filter((card) => card.href.startsWith('#'));

const PHONE = { width: 390, height: 800 };
const TABLET = { width: 768, height: 1024 };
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

    test('has four equal choices, each one link named by its word and described by its line @smoke', async ({ page }) => {
        await openMenu(page);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to do?');
        const menu = page.locator('#view-menu');
        await expect(menu.getByRole('link')).toHaveCount(4);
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
                - link "Rhythm":
                  - /url: "#rhythm"
                  - text: Rhythm Say, clap and read rhythm patterns
              - listitem:
                - link "Notation":
                  - /url: "#notation"
                  - text: Notation Reading music on the staff
              - listitem:
                - link "Pitch":
                  - /url: "#pitch"
                  - text: Pitch Solfege, letter names and singing
              - listitem:
                - link "See Song":
                  - /url: /resource-creator/
                  - text: See Song Turn symbol songboards into karaoke videos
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

    test('each card shows its own picture, and the picture loads', async ({ page }) => {
        await openMenu(page);
        for (const { name, picture } of CARDS) {
            const image = page.getByRole('link', { name, exact: true }).locator('img');
            // The build may rename a picture with its hash or put a small one inline in the page, so the card's
            // picture is identified by its bytes: what the card really shows is fetched and compared with the file
            // it is meant to show. decode() rejects for a picture that cannot be fetched or drawn.
            const shown = await image.evaluate(async (im: HTMLImageElement) => {
                await im.decode();
                const bytes = new Uint8Array(await (await fetch(im.currentSrc)).arrayBuffer());
                let binary = '';
                for (const b of bytes) binary += String.fromCharCode(b);
                return btoa(binary);
            });
            expect(Buffer.from(shown, 'base64').equals(fs.readFileSync(path.join(ROOT, picture))), `${name} shows ${picture}`).toBe(true);
        }
    });

    // The picture's side is what the reference page's rules give: (1120 - 3 gaps of 38.4) / 4 on a computer,
    // (560 - 1 gap of 23.04) / 2 on a tablet, and the fixed 128 px on a phone.
    const LAYOUTS = [
        { label: 'on a computer', size: COMPUTER, columns: 4, picture: 251 },
        { label: 'on a tablet', size: TABLET, columns: 2, picture: 268 },
        { label: 'on a phone', size: PHONE, columns: 1, picture: 128 },
    ] as const;
    for (const { label, size, columns, picture } of LAYOUTS) {
        test(`the cards are equal in size and laid out as the reference has them, ${label}`, async ({ page }) => {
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
            expect(Math.round(boxes[0].width), 'the picture\'s side').toBe(picture);
            // Reading order is the order in the page: along a row, then down to the next.
            const lefts = [...new Set(boxes.map((b) => Math.round(b.x)))].sort((p, q) => p - q);
            const tops = [...new Set(boxes.map((b) => Math.round(b.y)))].sort((p, q) => p - q);
            expect(lefts.length, 'columns').toBe(columns);
            expect(tops.length, 'rows').toBe(CARDS.length / columns);
            boxes.forEach((b, i) => {
                expect(Math.round(b.x), `card ${i + 1}: its column`).toBe(lefts[i % columns]);
                expect(Math.round(b.y), `card ${i + 1}: its row`).toBe(tops[Math.floor(i / columns)]);
            });
            // Above one column the cards are centred under the heading, as in the reference.
            if (columns > 1) {
                const heading = (await page.locator('h1:visible').boundingBox())!;
                const left = Math.min(...boxes.map((b) => b.x));
                const right = Math.max(...boxes.map((b) => b.x + b.width));
                expect(Math.abs((left + right) / 2 - (heading.x + heading.width / 2)), 'centred under the heading').toBeLessThanOrEqual(1);
            }
            // Nothing needs scrolling at these sizes.
            expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
        });
    }

    test('the layout changes at 1000 px and at 700 px, and nowhere between', async ({ page }) => {
        await openMenu(page);
        // How many different left edges the four pictures have: the number of columns.
        const columns = () => page.evaluate(() => new Set([...document.querySelectorAll('#view-menu .tile')].map((t) => Math.round(t.getBoundingClientRect().x))).size);
        for (const [width, expected] of [[1440, 4], [1280, 4], [1001, 4], [1000, 4], [999, 2], [768, 2], [701, 2], [700, 1], [390, 1], [320, 1]] as const) {
            await page.setViewportSize({ width, height: 900 });
            expect(await columns(), `${width} px wide`).toBe(expected);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width} px wide: no sideways scroll`).toBe(true);
        }
    });

    test('the whole card is the target: its picture, its edge, its word, its line and the space between @smoke', async ({ page }) => {
        for (const size of [COMPUTER, TABLET, PHONE]) {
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
            for (const area of ['Rhythm', 'Notation', 'Pitch']) {
                await openMenu(page);
                await page.getByRole('link', { name: area, exact: true }).locator(part).click();
                await expect(page.getByRole('heading', { level: 1 })).toHaveText(area);
            }
            await openMenu(page);
            await page.getByRole('link', { name: 'See Song', exact: true }).locator(part).click();
            await page.waitForURL('**/resource-creator/');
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
        expect(await page.evaluate(() => document.activeElement?.closest('a.door') ?? null), 'a fifth Tab leaves the cards: four stops, no more').toBeNull();
        await page.keyboard.press('Shift+Tab');
        expect(await focused(), 'Shift+Tab comes back to the last card, the app').toBe(CARDS[CARDS.length - 1].href);
        await page.keyboard.press('Shift+Tab');
        expect(await focused(), 'and one more to the card before it (Pitch, which has a page of this site)').toBe(CARDS[CARDS.length - 2].href);
        await page.keyboard.press('Shift+Tab');
        expect(await focused(), 'and one more to Notation, which has a page of this site').toBe('#notation');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('heading', { level: 1 }), 'Enter on Notation').toHaveText('Notation');
    });

    test('a card never collapses below 44 px each way', async ({ page }) => {
        for (const size of [COMPUTER, TABLET, PHONE]) {
            await page.setViewportSize(size);
            await openMenu(page);
            for (const { name } of CARDS) {
                const box = (await page.getByRole('link', { name, exact: true }).boundingBox())!;
                expect(box.width, `${name} at ${size.width}`).toBeGreaterThanOrEqual(44);
                expect(box.height, `${name} at ${size.width}`).toBeGreaterThanOrEqual(44);
            }
        }
    });

    test('it does not scroll sideways at 320 px, every card is reachable and the heading is not cut off, however large the text is made', async ({ page }) => {
        // Text enlarged by the device (the root font size, as Android and iOS do) must drop the words beneath the
        // picture, not push the page wider than the screen.
        for (const [width, height, percent] of [[320, 568, 100], [320, 568, 150], [320, 568, 200], [320, 568, 300], [390, 800, 300]] as const) {
            await page.setViewportSize({ width, height });
            await openMenu(page);
            await page.addStyleTag({ content: `html { font-size: ${percent}% }` });
            const where = `${width} px wide, text at ${percent}%`;
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), where).toBe(true);
            // Four rows are taller than a short phone: the page grows and scrolls, and its heading is not pushed out of reach above it.
            expect((await page.locator('h1:visible').boundingBox())!.y, `the heading, ${where}`).toBeGreaterThanOrEqual(0);
            for (const { name } of CARDS) {
                const box = (await page.getByRole('link', { name, exact: true }).boundingBox())!;
                expect(box.x, `${name}, ${where}`).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width, `${name}, ${where}`).toBeLessThanOrEqual(width);
                expect(box.y, `${name}, ${where}`).toBeGreaterThanOrEqual(0);
            }
            // Reachable by a visitor's own scrolling (a wheel, not a script): if the page is taller than the screen it
            // scrolls, the last card's bottom comes on screen, and back at the top the heading is on screen. If it is not
            // taller, every card is already wholly on screen.
            const last = page.getByRole('link', { name: CARDS[CARDS.length - 1].name, exact: true });
            const bottomOf = async () => { const b = (await last.boundingBox())!; return b.y + b.height; };
            if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)) {
                await page.mouse.move(width / 2, height / 2);
                await page.mouse.wheel(0, 6000);
                await expect.poll(() => page.evaluate(() => scrollY), `the page scrolls, ${where}`).toBeGreaterThan(0);
                await expect.poll(bottomOf, `the last card's bottom, ${where}`).toBeLessThanOrEqual(height + 1);
                await page.mouse.wheel(0, -6000);
                await expect.poll(() => page.evaluate(() => scrollY), `back at the top, ${where}`).toBe(0);
                expect((await page.locator('h1:visible').boundingBox())!.y, `the heading, ${where}`).toBeGreaterThanOrEqual(0);
            } else {
                expect(await bottomOf(), `the last card fits on screen, ${where}`).toBeLessThanOrEqual(height);
            }
        }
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

test.describe('the start menu is one dark theme whatever is asked, and reads well in it @hub', () => {
    test.use({ viewport: COMPUTER });

    const LOOKS: { name: string; setUp: (page: Page) => Promise<unknown> }[] = [
        { name: 'by default', setUp: async () => {} },
        { name: 'the computer asks for light', setUp: (page) => page.emulateMedia({ colorScheme: 'light' }) },
        { name: 'the computer asks for dark', setUp: (page) => page.emulateMedia({ colorScheme: 'dark' }) },
        { name: 'light was saved by an earlier version', setUp: (page) => page.addInitScript(() => localStorage.setItem('wm-theme', 'light')) },
        { name: 'the computer asks for more contrast', setUp: (page) => page.emulateMedia({ contrast: 'more' }) },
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
            // The first Tab stop is the first card, whichever card the order puts first.
            const focus = await page.getByRole('link', { name: CARDS[0].name, exact: true }).evaluate((el) => {
                const st = getComputedStyle(el);
                return { colour: st.outlineColor, style: st.outlineStyle, width: parseFloat(st.outlineWidth) };
            });
            // An outline that is not drawn still reports a colour (the text's), so its style and width are asserted too.
            expect(focus.style, 'the focus is drawn').toBe('solid');
            expect(focus.width, 'the focus outline is at least 3 px').toBeGreaterThanOrEqual(3);
            expect(contrastRatio(parseColour(focus.colour), ground), 'the focus ring against the page').toBeGreaterThanOrEqual(3);
            // An area's page is read in the same look: its sentence, its two cards and its way back.
            for (const [area, selectors] of [['rhythm', ['.lead', '.word', '.desc', '.back']], ['notation', ['.lead', '.word', '.desc', '.back']], ['pitch', ['.lead', '.word', '.desc', '.back']]] as const) {
                await page.evaluate((a) => { location.hash = `#${a}`; }, area);
                await expect(page.locator(`#view-${area}`)).toBeVisible();
                for (const selector of selectors) {
                    const ratio = contrastRatio(parseColour(await read(selector)), ground);
                    expect(ratio, `${selector} on ${area}'s page against the page`).toBeGreaterThanOrEqual(4.5);
                }
            }
            await page.evaluate(() => { location.hash = ''; });
            // The one theme: dark, whatever was asked.
            const dark = await page.evaluate(() => {
                const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
                return (r + g + b) / 3 < 128;
            });
            expect(dark, 'the page is dark').toBe(true);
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
            const ring = await card(CARDS[0].name).evaluate((el) => {
                const st = getComputedStyle(el);
                return { style: st.outlineStyle, width: st.outlineWidth, colour: st.outlineColor };
            });
            expect(ring, `the focus at ${size.width}`).toEqual({ style: 'solid', width: '4px', colour: highlight });
        }
    });

    test('a card answers a hover: its plate changes colour, and nothing moves', async ({ page }) => {
        await openMenu(page);
        const card = page.getByRole('link', { name: 'Rhythm', exact: true });
        const plate = () => card.locator('.tile').evaluate((el) => getComputedStyle(el).backgroundColor);
        const before = await plate();
        const box = await card.boundingBox();
        await card.hover();
        await expect.poll(plate, 'the plate changes on a hover').not.toBe(before);
        expect(await card.boundingBox(), 'the card did not move').toEqual(box);
    });

    test('nothing moves on a hover when the computer asks for less motion', async ({ page }) => {
        const transition = () => page.locator('.tile').first().evaluate((el) => getComputedStyle(el).transitionDuration);
        await openMenu(page);
        expect(await transition(), 'with no preference there is a short fade').toMatch(/^0\.15s(?:, 0\.15s)*$/);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect(await transition(), 'asked for less motion').toMatch(/^0s(?:, 0s)*$/);
        // Nothing is moved by a hover at any time: no transform.
        const rhythm = page.getByRole('link', { name: 'Rhythm', exact: true });
        await rhythm.hover();
        expect(await rhythm.locator('.tile').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    });
});

/** What each area's page offers: Resources (ready-made activities) and Create (the area's board maker). Notation's are still being made. */
const AREA_PAGES: Record<string, { resources: string; create: string } | null> = {
    Rhythm: { resources: '/resources/#rhythm', create: '/resource-creator-rhythm/' },
    Notation: null,
    Pitch: { resources: '/resources/#pitch', create: '/resource-creator-pitch/' },
};

test.describe('the areas\' pages @hub', () => {
    test.use({ viewport: COMPUTER });

    for (const { name, href, description } of AREA_CARDS) {
        const hash = href;
        test(`${name}: a card opens its page, with the focus on its heading; the way back is a link @smoke`, async ({ page }) => {
            await openMenu(page);
            await page.getByRole('link', { name, exact: true }).click();
            await expect(page).toHaveURL(new RegExp(`\\?menu${hash}$`));
            await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
            await expect(page.locator('#view-menu')).toBeHidden();
            await expect(page).toHaveTitle(`${name} — See Song`);
            expect(await page.evaluate(() => document.activeElement?.tagName + ':' + document.activeElement?.textContent), 'focus').toBe(`H1:${name}`);
            await expect(page.locator('.view:not([hidden]) .lead')).toHaveText(`${description}.`);
            const view = page.locator('.view:not([hidden])');
            const offers = AREA_PAGES[name];
            if (offers) {
                await expect(view.getByRole('link', { name: 'Resources', exact: true })).toHaveAttribute('href', offers.resources);
                await expect(view.getByRole('link', { name: 'Resources', exact: true })).toHaveAccessibleDescription('Ready-made listening activities, in levels');
                await expect(view.getByRole('link', { name: 'Create', exact: true })).toHaveAttribute('href', offers.create);
                await expect(view.getByRole('link', { name: 'Create', exact: true })).toHaveAccessibleDescription('Make a board of your own and turn it into a video');
            } else {
                await expect(view.locator('.door.soon')).toHaveCount(2);
                await expect(view.locator('.door.soon .desc')).toHaveText(['Coming next', 'Coming next']);
            }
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
        for (const hash of ['#bogus', '#', '#pitches', '#rhythms', '#%E0%A4%A']) {
            await page.goto('about:blank');          // a fresh load each time, not a change of hash inside the page
            await openMenu(page, hash);
            await expect(page.getByRole('heading', { level: 1 }), hash).toHaveText('What would you like to do?');
        }
    });

    test('the right view is drawn from the first paint, before any script has run', async ({ page }) => {
        // With every script request refused, only the page's own inline script and its CSS decide what is shown.
        await page.route('**/*', (route) => route.request().resourceType() === 'script' ? route.abort() : route.fallback());
        // The names may be written in any case and with escapes, as the views script reads them (viewFor).
        for (const [hash, area] of [['#rhythm', 'rhythm'], ['#notation', 'notation'], ['#NOTATION', 'notation'], ['#Pitch', 'pitch']] as const) {
            await page.goto('about:blank');
            await openMenu(page, hash);
            await expect(page.locator(`#view-${area}`), hash).toBeVisible();
            await expect(page.locator('#view-menu'), hash).toBeHidden();
        }
        // And without a hash, or with one that names no area, the menu itself, with its four links.
        for (const hash of ['', '#bogus']) {
            await page.goto('about:blank');
            await openMenu(page, hash);
            await expect(page.locator('#view-menu').getByRole('link')).toHaveCount(4);
            for (const area of ['rhythm', 'notation', 'pitch']) await expect(page.locator(`#view-${area}`)).toBeHidden();
        }
    });

    test('only one view is in the accessibility tree at a time', async ({ page }) => {
        // The links on each: Resources, Create and the way back (Notation: only the way back, its two cards are still being made).
        for (const [area, links] of [['rhythm', 3], ['notation', 1], ['pitch', 3]] as const) {
            await page.goto('about:blank');
            await openMenu(page, `#${area}`);
            await expect(page.getByRole('heading'), area).toHaveCount(1);
            await expect(page.getByRole('link'), area).toHaveCount(links);
        }
    });
});

// The page is built from the reference render (docs/design/start-menu): the same layout, rectangle for rectangle,
// and nearly the same pixels. The three area pictures are the same files in both pages; the See Song picture is
// cut from the logo master by CSS in the reference and is its own file in the page, and the text is drawn twice,
// so the pixels are not identical. The thresholds are about twice what the first run measured (mean error per
// channel, share of pixels more than 16 levels out: 1280 x 720: 0.28 and 0.55%; 768 x 1024: 0.34 and 0.69%;
// 390 x 800: 0.35 and 0.72%), then frozen. Which picture is in which card is checked by a test of its own.
test.describe('the start menu matches the reference design @hub', () => {
    const MIME: Record<string, string> = { '.html': 'text/html', '.png': 'image/png', '.woff2': 'font/woff2' };

    /** Serve the reference page, its fonts and its pictures from the repository, as if at the same origin. */
    async function serveReference(page: Page): Promise<void> {
        await page.route(/\/(?:docs|src\/assets\/fonts|src\/hub\/icons)\//, (route) => {
            const url = new URL(route.request().url());
            const file = path.join(ROOT, decodeURIComponent(url.pathname));
            if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
            return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: MIME[path.extname(file)] ?? 'application/octet-stream' });
        });
    }

    /** The fonts loaded and every picture decoded, so a screenshot cannot catch a tile before its picture. True if every picture loaded. */
    const settled = (page: Page) => page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((im) => im.decode().catch(() => {})));
        return [...document.images].every((im) => im.naturalWidth > 0);
    });

    const RECTS = ['h1', '.menu', ...[1, 2, 3, 4].flatMap((n) => ['.tile', '.word', '.desc'].map((part) => `.menu li:nth-child(${n}) ${part}`))];
    const rects = (page: Page) => page.evaluate((selectors) => selectors.map((s) => {
        const r = document.querySelector(s)!.getBoundingClientRect();
        return [s, r.x, r.y, r.width, r.height] as [string, number, number, number, number];
    }), RECTS);

    for (const size of [COMPUTER, TABLET, PHONE]) {
        test(`at ${size.width} x ${size.height}`, async ({ page }) => {
            await page.setViewportSize(size);
            await serveReference(page);
            await page.goto('/docs/design/start-menu/index.html');
            expect(await settled(page), 'the reference page\'s pictures loaded').toBe(true);
            const reference = { rects: await rects(page), image: await page.screenshot({ animations: 'disabled' }) };
            await openMenu(page);
            expect(await settled(page), 'the start menu\'s pictures loaded').toBe(true);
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
            expect((diff as { mean: number }).mean, 'mean error per colour channel').toBeLessThanOrEqual(0.7);
            expect((diff as { over: number }).over, 'share of pixels more than 16 levels out').toBeLessThanOrEqual(0.015);
        });
    }
});
