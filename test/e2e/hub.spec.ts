import fs from 'node:fs';
import path from 'node:path';
import { appPicture } from '../../src/hub/app-pictures';
import { test, expect } from './support/test';
import { contrastRatio, parseColour } from './support/colour';
import { ROOT } from './support/fixtures';
import { hook } from './support/app';
import { beatMiddle } from './support/bells';
import { NOTATION, makeVideo, presentation, writeTheFixture } from './support/stave';
import type { Page } from '@playwright/test';

/**
 * The start menu (docs/design/start-menu): the site's root page, shown at /?menu until it opens to
 * visitors (docs/delivery-plan.md, slice C). Four equal choices, each one link. Over them, since
 * 23 December 2026, one band for the three lanes: one more link, to Notation's Create.
 */
// In the owner's order ("Rhythm, notation pitch seesong", read literally): the app is last. This list is the
// expectation, written out apart from the page, so a reorder of the page is a failure here until it is meant.
const CARDS = [
    { name: 'Rhythm', description: 'Say, clap and read rhythm patterns', href: '#rhythm', picture: '/src/hub/icons/rhythm.png' },
    { name: 'Notation', description: 'Reading music on the stave', href: '#notation', picture: '/src/hub/icons/notation.png' },
    { name: 'Pitch', description: 'Solfege, pitch names and singing', href: '#pitch', picture: '/src/hub/icons/pitch.png' },
    { name: 'See Song', description: 'Turn symbol songboards into karaoke videos', href: '/resource-creator/', picture: '/src/hub/seesong-mark.png' },
] as const;

/** The cards that lead to a page of this site (Rhythm, Notation, Pitch); See Song's opens the app. */
const AREA_CARDS = CARDS.filter((card) => card.href.startsWith('#'));

/**
 * The three lanes' band, over the four choices: one link to Notation's Create, where a tune is written and its video
 * opens in three lanes. Its name is its heading and its drawn button's words, so each thing a visitor reads on it as a
 * label is in the name a screen reader or a voice command is given; its description is the sentence between them.
 * Written out apart from the page, as the cards are.
 */
const BAND = {
    heading: 'See a tune three ways at once',
    button: 'Make a three-lane video',
    name: 'See a tune three ways at once Make a three-lane video',
    description: 'Write a tune once. Its rhythm, its notation and its pitch play together in one video.',
    href: NOTATION,
    picture: '/src/hub/lanes-frame.png',
} as const;
/** What the band's picture is a copy of: the lanes' own golden frame of the brief's tune, in the middle of its second beat. */
const BAND_FRAME = 'test/e2e/__goldens__/golden.spec.ts/lanes/360-lanes-beat1.png';
const band = (page: Page) => page.getByRole('link', { name: BAND.name, exact: true });
/** Every link of the menu, in the order of the page: the band, then the four cards. */
const LINKS = [BAND, ...CARDS] as const;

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

    test('has four equal choices, each one link named by its word and described by its line, under one band for the three lanes @smoke', async ({ page }) => {
        await openMenu(page);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to do?');
        const menu = page.locator('#view-menu');
        await expect(menu.locator('.menu').getByRole('link'), 'the four choices').toHaveCount(4);
        await expect(menu.getByRole('link'), 'and the band: five links, no more').toHaveCount(5);
        // The band's button is drawn: the band is the link, and nothing on the menu is a button.
        await expect(menu.getByRole('button')).toHaveCount(0);
        for (const { name, description, href } of LINKS) {
            const link = page.getByRole('link', { name, exact: true });
            await expect(link, name).toHaveAccessibleDescription(description);
            await expect(link, name).toHaveAttribute('href', href);
        }
        // The band's name is what is read on it as a label: its heading and its button's words, each of them shown.
        await expect(band(page).locator('.lanes-word')).toHaveText(BAND.heading);
        await expect(band(page).locator('.lanes-go')).toHaveText(BAND.button);
        expect(BAND.name).toBe(`${BAND.heading} ${BAND.button}`);
        // The same as the accessibility tree a screen reader is given: the band first, then the list of four.
        await expect(page.locator('main')).toMatchAriaSnapshot(`
          - main:
            - heading "What would you like to do?" [level=1]
            - link "See a tune three ways at once Make a three-lane video":
              - /url: /resource-creator-notation/
              - text: See a tune three ways at once Write a tune once. Its rhythm, its notation and its pitch play together in one video. Make a three-lane video
            - list:
              - listitem:
                - link "Rhythm":
                  - /url: "#rhythm"
                  - text: Rhythm Say, clap and read rhythm patterns
              - listitem:
                - link "Notation":
                  - /url: "#notation"
                  - text: Notation Reading music on the stave
              - listitem:
                - link "Pitch":
                  - /url: "#pitch"
                  - text: Pitch Solfege, pitch names and singing
              - listitem:
                - link "See Song":
                  - /url: /resource-creator/
                  - text: See Song Turn symbol songboards into karaoke videos
        `);
    });

    test('nothing inside a card or the band is a second control, and the pictures are decorative', async ({ page }) => {
        await openMenu(page);
        for (const { name } of LINKS) {
            const card = page.getByRole('link', { name, exact: true });
            await expect(card.locator('a, button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'), name).toHaveCount(0);
            await expect(card.locator('img'), name).toHaveAttribute('alt', '');
        }
    });

    test('each card and the band shows its own picture, and the picture loads', async ({ page }) => {
        await openMenu(page);
        for (const { name, picture } of LINKS) {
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

    test('the band\'s picture is a frame of a three-lane video as the app draws one now: the same file as the lanes\' own golden frame', () => {
        // The golden frame is compared with what the app draws on every run (golden.spec.ts), so while the two files are
        // the same the menu shows the lanes as they are. When the lanes' look changes and their frames are drawn again,
        // this fails until the menu's picture is copied from the new frame and its record (src/art/PROVENANCE.json) updated.
        const shown = fs.readFileSync(path.join(ROOT, BAND.picture));
        const frame = fs.readFileSync(path.join(ROOT, BAND_FRAME));
        expect(shown.equals(frame), `${BAND.picture} is ${BAND_FRAME}, byte for byte`).toBe(true);
    });

    test('a visitor sent straight to an area downloads none of the menu\'s pictures, the band\'s among them', async ({ page }) => {
        // The menu's pictures are lazy and the menu is not shown, so nothing asks for them: the band's 76 KB among them.
        const files = LINKS.map(({ picture }) => ({ picture, bytes: fs.readFileSync(path.join(ROOT, picture)) }));
        const fetched: string[] = [];
        page.on('response', async (res) => {
            if (res.request().resourceType() !== 'image') return;
            const body = await res.body().catch(() => null);
            const hit = body && files.find((f) => f.bytes.equals(body));
            if (hit) fetched.push(hit.picture);
        });
        await openMenu(page, '#rhythm');
        await page.waitForLoadState('networkidle');
        expect(fetched, 'on Rhythm\'s page').toEqual([]);
        // And they are fetched when the menu is shown: the check above is of pictures that can be recognised.
        await page.getByRole('link', { name: 'Back to the menu' }).click();
        await expect.poll(() => [...new Set(fetched)].sort(), 'back on the menu').toEqual(files.map((f) => f.picture).sort());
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

    // The band's forms. On a computer: its picture, its heading and its sentence, and its button at the right. In a
    // short computer window the sentence goes. On a tablet tall enough for all of it: the picture, the words beside
    // it and the button under them. On a tablet that is not, and on a phone: a row, the picture and the heading.
    const FORMS = [
        { label: 'on a computer', size: COMPUTER, picture: 264, sentence: true, button: 'beside' },
        { label: 'in a short computer window', size: { width: 1280, height: 600 }, picture: 135, sentence: false, button: 'beside' },
        { label: 'on a tall tablet', size: { width: 820, height: 1180 }, picture: 220, sentence: true, button: 'under' },
        { label: 'on a tablet', size: TABLET, picture: 220, sentence: false, button: 'none' },
        { label: 'on a phone', size: PHONE, picture: 118, sentence: false, button: 'none' },
    ] as const;
    for (const { label, size, picture, sentence, button } of FORMS) {
        test(`the band is over the four choices and as wide as they are, ${label}`, async ({ page }) => {
            await page.setViewportSize(size);
            await openMenu(page);
            const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
            const whole = (await band(page).boundingBox())!;
            const pic = await box('.lanes-pic');
            const word = await box('.lanes-word');
            const cards = await box('#view-menu .menu');
            const heading = await box('h1:visible');
            // Under the heading and over the cards, touching neither, and as wide as the row of cards.
            expect(whole.y, 'under the heading').toBeGreaterThanOrEqual(heading.y + heading.height);
            expect(cards.y - (whole.y + whole.height), 'clear of the cards').toBeGreaterThanOrEqual(12);
            expect(Math.abs(whole.x - cards.x), 'its left edge is the cards\'').toBeLessThanOrEqual(1);
            expect(Math.abs(whole.width - cards.width), 'its width is the cards\'').toBeLessThanOrEqual(1);
            // The picture: this wide, 16 by 9 like the frame it is, and whole inside the band.
            expect(Math.abs(pic.width - picture), `the picture's width, ${pic.width}`).toBeLessThanOrEqual(1);
            expect(Math.abs(pic.height - pic.width * 9 / 16), 'the picture is 16 by 9').toBeLessThanOrEqual(1);
            expect(pic.y, 'the picture is inside the band').toBeGreaterThanOrEqual(whole.y);
            expect(pic.y + pic.height, 'the picture is inside the band').toBeLessThanOrEqual(whole.y + whole.height);
            // The heading is beside the picture, and inside the band.
            expect(word.x, 'the heading is beside the picture').toBeGreaterThanOrEqual(pic.x + pic.width);
            expect(word.x + word.width, 'the heading is inside the band').toBeLessThanOrEqual(whole.x + whole.width);
            await expect(band(page).locator('.lanes-desc'), 'its sentence')[sentence ? 'toBeVisible' : 'toBeHidden']();
            await expect(band(page).locator('.lanes-go'), 'its button')[button === 'none' ? 'toBeHidden' : 'toBeVisible']();
            if (button !== 'none') {
                const go = await box('.lanes-go');
                expect(go.height, 'the button is drawn at a button\'s height').toBeGreaterThanOrEqual(44);
                expect(go.x + go.width, 'the button is inside the band').toBeLessThanOrEqual(whole.x + whole.width);
                if (button === 'beside') expect(go.x, 'the button is at the right of the words').toBeGreaterThanOrEqual(word.x + word.width);
                else {
                    expect(go.y, 'the button is under the words').toBeGreaterThanOrEqual(word.y + word.height);
                    expect(go.x, 'and beside the picture').toBeGreaterThanOrEqual(pic.x + pic.width);
                }
            }
            // On a phone the band's heading starts where the rows' words start.
            if (size === PHONE) expect(Math.abs(word.x - (await box('#view-menu .menu .word')).x), 'the heading is in line with the rows\' words').toBeLessThanOrEqual(1);
            expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'nothing needs scrolling').toBe(true);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll').toBe(true);
        });
    }

    test('the band gives up its own height before the four choices lose theirs: its picture is as big as the window leaves, and nothing needs scrolling', async ({ page }) => {
        await openMenu(page);
        const state = () => page.evaluate(() => ({
            fits: document.documentElement.scrollHeight <= innerHeight,
            sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            picture: document.querySelector('.lanes-pic')!.getBoundingClientRect().width,
            tile: document.querySelector('#view-menu .tile')!.getBoundingClientRect().width,
        }));
        // Each window, and the width its picture has there (measured, 23 December 2026). On a computer the picture is
        // whole (264 px) in a window 693 px tall or more and less below it; under 620 px the sentence goes and the
        // picture takes some of its room; 592 px is the shortest window 1280 px wide that needs no scrolling (it was
        // 484 px before the band). A tablet's two rows of cards leave the band a row: 945 px is the shortest at 768 px
        // wide (841 px before). The last is the phone the other tests use.
        const WINDOWS = [
            [1280, 720, 264], [1280, 693, 264], [1280, 660, 209], [1280, 620, 143], [1280, 619, 168], [1280, 592, 128],
            [1366, 657, 204], [1366, 625, 152], [1920, 1080, 264], [1920, 620, 143], [1024, 698, 215], [1000, 600, 135],
            [820, 1180, 220], [820, 1100, 220], [999, 1100, 220], [768, 1024, 220], [768, 954, 126], [768, 945, 118], [999, 966, 118],
            [390, 800, 118],
        ] as const;
        for (const [width, height, picture] of WINDOWS) {
            await page.setViewportSize({ width, height });
            const now = await state();
            const where = `${width} x ${height}`;
            expect(now.fits, `${where}: nothing needs scrolling`).toBe(true);
            expect(now.sideways, `${where}: no sideways scroll`).toBe(false);
            expect(Math.abs(now.picture - picture), `${where}: the picture is ${now.picture} px wide`).toBeLessThanOrEqual(1);
        }
        // The four choices are the size they were without the band: it takes none of their room.
        for (const [width, height, tile] of [[1280, 720, 251], [1280, 592, 251], [768, 945, 268], [390, 800, 128]] as const) {
            await page.setViewportSize({ width, height });
            expect(Math.round((await state()).tile), `${width} x ${height}: a card's picture`).toBe(tile);
        }
        // In a window too short for both, the picture stops at its least and the page scrolls: it is never squeezed away.
        for (const [width, height, least] of [[1280, 480, 128], [768, 800, 118], [390, 568, 118]] as const) {
            await page.setViewportSize({ width, height });
            const now = await state();
            expect(Math.abs(now.picture - least), `${width} x ${height}: the picture at its least`).toBeLessThanOrEqual(1);
            expect(now.sideways, `${width} x ${height}: no sideways scroll`).toBe(false);
        }
    });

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
            // The band is one target too: its picture, its edge, its heading, the space between them, and its sentence
            // and its drawn button where they are shown.
            const at = (x: number, y: number) => linkAt(page, x, y);
            const where = `the band at ${size.width}`;
            const whole = (await band(page).boundingBox())!;
            const pic = (await band(page).locator('.lanes-pic').boundingBox())!;
            const word = (await band(page).locator('.lanes-word').boundingBox())!;
            expect(await at(pic.x + pic.width / 2, pic.y + pic.height / 2), `${where}: the picture`).toBe(BAND.href);
            expect(await at(whole.x + whole.width / 2, whole.y + 1.5), `${where}: the edge`).toBe(BAND.href);
            expect(await at(whole.x + 4, whole.y + whole.height / 2), `${where}: the padding`).toBe(BAND.href);
            expect(await at(word.x + word.width / 2, word.y + word.height / 2), `${where}: the heading`).toBe(BAND.href);
            expect(await at((pic.x + pic.width + word.x) / 2, pic.y + pic.height / 2), `${where}: between the picture and the words`).toBe(BAND.href);
            for (const part of ['.lanes-desc', '.lanes-go']) {
                const shown = await band(page).locator(part).boundingBox();
                if (shown) expect(await at(shown.x + shown.width / 2, shown.y + shown.height / 2), `${where}: ${part}`).toBe(BAND.href);
            }
            expect(await at(whole.x - 6, whole.y + whole.height / 2), `${where}: beside the band`).toBeNull();
            expect(await at(whole.x + whole.width / 2, whole.y + whole.height + 5), `${where}: between the band and the cards`).toBeNull();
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

    test('a click on the band\'s picture, and on its drawn button, and Enter on it, open Notation\'s Create', async ({ page }) => {
        for (const how of ['.lanes-pic', '.lanes-go', 'Enter'] as const) {
            await openMenu(page);
            if (how === 'Enter') {
                await band(page).focus();
                await page.keyboard.press('Enter');
            } else await band(page).locator(how).click();
            await page.waitForURL(`**${NOTATION}`);
            await expect(page.locator('#stave-maker'), `by ${how}: the stave, to write a tune on`).toBeVisible({ timeout: 20_000 });
        }
    });

    test('the band keeps its promise: followed from the menu, a tune written once is a video in three lanes, with nothing else pressed @lanes', async ({ page }) => {
        test.setTimeout(120_000);
        await openMenu(page);
        await band(page).click();
        await page.waitForURL(`**${NOTATION}`);
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        await expect(page.locator('#stave-maker')).toBeVisible();
        // "Write a tune once": the brief's tune, by the page's own keys. "Make a three-lane video": the page's one button.
        await writeTheFixture(page);
        await makeVideo(page);
        expect(await presentation(page), 'the video\'s style').toBe('lanes');
        // And it is drawn so: the frame in the middle of the second beat, the one the band's picture is of, is the lanes'.
        expect((await hook(page, 'frameFingerprints', [beatMiddle(1)]))[0].notes, 'the frame of the second beat').toBe('lanes 1');
    });

    test('one Tab stop for the band and for each card, in order; Enter follows the link; the focus is drawn round the whole of each', async ({ page }) => {
        await openMenu(page);
        const focused = () => page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null;
            const a = el?.closest('a');
            return a ? a.getAttribute('href') : (el ? el.tagName : null);
        });
        const background = parseColour(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
        // The band is first in the page, so it is the first stop; then the four cards.
        for (const { name, href } of LINKS) {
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
        expect(await page.evaluate(() => document.activeElement?.closest('#view-menu a') ?? null), 'a sixth Tab leaves the menu: five stops, no more').toBeNull();
        await page.keyboard.press('Shift+Tab');
        expect(await focused(), 'Shift+Tab comes back to the last card, the app').toBe(CARDS[CARDS.length - 1].href);
        await page.keyboard.press('Shift+Tab');
        expect(await focused(), 'and one more to the card before it (Pitch, which has a page of this site)').toBe(CARDS[CARDS.length - 2].href);
        await page.keyboard.press('Shift+Tab');
        expect(await focused(), 'and one more to Notation, which has a page of this site').toBe('#notation');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('heading', { level: 1 }), 'Enter on Notation').toHaveText('Notation');
    });

    test('a card, and the band, never collapses below 44 px each way', async ({ page }) => {
        for (const size of [COMPUTER, TABLET, PHONE, { width: 1280, height: 480 }, { width: 320, height: 568 }]) {
            await page.setViewportSize(size);
            await openMenu(page);
            for (const { name } of LINKS) {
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
            for (const { name } of LINKS) {
                const box = (await page.getByRole('link', { name, exact: true }).boundingBox())!;
                expect(box.x, `${name}, ${where}`).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width, `${name}, ${where}`).toBeLessThanOrEqual(width);
                expect(box.y, `${name}, ${where}`).toBeGreaterThanOrEqual(0);
            }
            // The band's heading is whole inside the band: beside the picture, or beneath it when the text is too large for that.
            const whole = (await band(page).boundingBox())!;
            const word = (await band(page).locator('.lanes-word').boundingBox())!;
            expect(word.x, `the band's heading, ${where}`).toBeGreaterThanOrEqual(whole.x);
            expect(word.x + word.width, `the band's heading, ${where}`).toBeLessThanOrEqual(whole.x + whole.width + 0.5);
            expect(word.y + word.height, `the band's heading, ${where}`).toBeLessThanOrEqual(whole.y + whole.height + 0.5);
            const pic = (await band(page).locator('.lanes-pic').boundingBox())!;
            if (percent === 100) expect(word.x, `the band's heading is beside its picture, ${where}`).toBeGreaterThanOrEqual(pic.x + pic.width);
            else expect(word.y, `the band's heading has dropped beneath its picture, ${where}`).toBeGreaterThanOrEqual(pic.y + pic.height);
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
            // The band's words are read on the band's own ground, and its button's on the button's. The band is told
            // from the page by its edge (its fill is close to the page's), and the button from the band by its fill.
            const style = (selector: string) => page.locator(selector).first().evaluate((el) => {
                const st = getComputedStyle(el);
                return { colour: st.color, ground: st.backgroundColor, edge: st.borderTopColor };
            });
            const whole = await style('.lanes-door');
            const bandGround = parseColour(whole.ground);
            for (const selector of ['.lanes-word', '.lanes-desc']) {
                expect(contrastRatio(parseColour((await style(selector)).colour), bandGround), `${selector} against the band`).toBeGreaterThanOrEqual(4.5);
            }
            const go = await style('.lanes-go');
            expect(contrastRatio(parseColour(go.colour), parseColour(go.ground)), 'the button\'s words against the button').toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(parseColour(go.ground), bandGround), 'the button against the band').toBeGreaterThanOrEqual(3);
            expect(contrastRatio(parseColour(whole.edge), ground), 'the band\'s edge against the page').toBeGreaterThanOrEqual(3);
            // The band is dressed as the cards are: a card's edge, the page's own colour for its heading and a line's for
            // its sentence, and no underline, though it is a link.
            const tile = await style('#view-menu .tile');
            expect(whole.edge, 'the band\'s edge is a card\'s').toBe(tile.edge);
            expect((await style('.lanes-word')).colour, 'the heading is in the page\'s colour').toBe(await read('h1'));
            expect((await style('.lanes-desc')).colour, 'the sentence is in a line\'s colour').toBe(await read('.desc'));
            expect(await band(page).evaluate((el) => getComputedStyle(el).textDecorationLine), 'the band is not underlined').toBe('none');
            // Asked for more contrast it takes the cards' ground, and its button the words' colour; otherwise it is the
            // softer of the two fills, and its button the page's primary colour.
            const more = look.name === 'the computer asks for more contrast';
            expect(whole.ground === tile.ground, 'the band\'s ground is a card\'s only when more contrast is asked for').toBe(more);
            expect(go.ground === await read('h1'), 'the button is the words\' colour only when more contrast is asked for').toBe(more);
            // The first Tab stop is the band and the second the first card, whichever card the order puts first.
            const rings: string[] = [];
            for (const { name } of [BAND, CARDS[0]]) {
                await page.keyboard.press('Tab');
                const focus = await page.getByRole('link', { name, exact: true }).evaluate((el) => {
                    const st = getComputedStyle(el);
                    return { colour: st.outlineColor, style: st.outlineStyle, width: parseFloat(st.outlineWidth) };
                });
                // An outline that is not drawn still reports a colour (the text's), so its style and width are asserted too.
                expect(focus.style, `${name}: the focus is drawn`).toBe('solid');
                expect(focus.width, `${name}: the focus outline is at least 3 px`).toBeGreaterThanOrEqual(3);
                expect(contrastRatio(parseColour(focus.colour), ground), `${name}: the focus ring against the page`).toBeGreaterThanOrEqual(3);
                rings.push(focus.colour);
            }
            expect(rings[0], 'the band\'s ring is a card\'s').toBe(rings[1]);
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

    test('forced colours: the card and the band are edged in the text colour, 3 px at every width, with a highlight on a hover; the focus is drawn', async ({ page }) => {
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
            // The band has no fill of its own here either: it is its edge, and its drawn button an edge inside it.
            const bandEdge = () => band(page).evaluate((el) => {
                const st = getComputedStyle(el);
                return { width: st.borderTopWidth, style: st.borderTopStyle, colour: st.borderTopColor, shadow: st.boxShadow };
            });
            await page.mouse.move(0, 0);
            expect(await bandEdge(), `the band at ${size.width}`).toEqual({ width: '3px', style: 'solid', colour: canvasText, shadow: 'none' });
            if (size === COMPUTER) {
                expect(await band(page).locator('.lanes-go').evaluate((el) => {
                    const st = getComputedStyle(el);
                    return { width: st.borderTopWidth, style: st.borderTopStyle, colour: st.borderTopColor };
                }), 'the band\'s button').toEqual({ width: '2px', style: 'solid', colour: canvasText });
            }
            await band(page).hover();
            expect((await bandEdge()).colour, `a hover on the band at ${size.width}`).toBe(highlight);
            await page.mouse.move(0, 0);
            for (const { name } of [BAND, CARDS[0]]) {
                await page.keyboard.press('Tab');
                const ring = await card(name).evaluate((el) => {
                    const st = getComputedStyle(el);
                    return { style: st.outlineStyle, width: st.outlineWidth, colour: st.outlineColor };
                });
                expect(ring, `the focus on ${name} at ${size.width}`).toEqual({ style: 'solid', width: '4px', colour: highlight });
            }
        }
    });

    test('forced colours: an area\'s two doors are drawn in the text colour, as their edges are, so that a light page does not hide them', async ({ page }) => {
        for (const colorScheme of ['light', 'dark'] as const) {
            await page.emulateMedia({ forcedColors: 'active', colorScheme });
            for (const area of ['rhythm', 'notation', 'pitch']) {
                await openMenu(page, `#${area}`);
                const doors = await page.locator(`#view-${area} .tile .pic`).evaluateAll((pics) => pics.map((p) => ({ drawn: getComputedStyle(p).color, edge: getComputedStyle(p.parentElement!).borderTopColor, page: getComputedStyle(document.body).backgroundColor })));
                expect(doors, area).toHaveLength(2);
                for (const door of doors) {
                    expect(door.drawn, `${area}, ${colorScheme}`).toBe(door.edge);
                    expect(contrastRatio(parseColour(door.drawn), parseColour(door.page)), `${area}, ${colorScheme}: ${door.drawn} on ${door.page}`).toBeGreaterThanOrEqual(4.5);
                }
            }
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
        // The band answers one the same way, and its sentence is still read on the ground a hover gives it.
        await page.mouse.move(0, 0);
        const ground = () => band(page).evaluate((el) => getComputedStyle(el).backgroundColor);
        const still = await ground();
        const bandBox = await band(page).boundingBox();
        await band(page).hover();
        await expect.poll(ground, 'the band changes on a hover').not.toBe(still);
        expect(await band(page).boundingBox(), 'the band did not move').toEqual(bandBox);
        const sentence = await band(page).locator('.lanes-desc').evaluate((el) => getComputedStyle(el).color);
        await expect.poll(async () => contrastRatio(parseColour(sentence), parseColour(await ground())), 'the sentence against the hovered band').toBeGreaterThanOrEqual(4.5);
    });

    test('nothing moves on a hover when the computer asks for less motion', async ({ page }) => {
        const transition = (selector = '.tile') => page.locator(selector).first().evaluate((el) => getComputedStyle(el).transitionDuration);
        await openMenu(page);
        expect(await transition(), 'with no preference there is a short fade').toMatch(/^0\.15s(?:, 0\.15s)*$/);
        expect(await transition('.lanes-door'), 'and on the band').toMatch(/^0\.15s(?:, 0\.15s)*$/);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect(await transition(), 'asked for less motion').toMatch(/^0s(?:, 0s)*$/);
        expect(await transition('.lanes-door'), 'the band, asked for less motion').toMatch(/^0s(?:, 0s)*$/);
        await band(page).hover();
        expect(await band(page).evaluate((el) => getComputedStyle(el).transform), 'the band is not moved by a hover').toBe('none');
        // Nothing is moved by a hover at any time: no transform.
        const rhythm = page.getByRole('link', { name: 'Rhythm', exact: true });
        await rhythm.hover();
        expect(await rhythm.locator('.tile').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    });
});

/** What each area's page offers: Resources (ready-made activities) and Create (the area's board maker). */
const AREA_PAGES: Record<string, { resources: string; create: string }> = {
    Rhythm: { resources: '/resources/#rhythm', create: '/resource-creator-rhythm/' },
    Notation: { resources: '/resources/#notation', create: '/resource-creator-notation/' },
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
            await expect(view.getByRole('link', { name: 'Resources', exact: true })).toHaveAttribute('href', offers.resources);
            await expect(view.getByRole('link', { name: 'Resources', exact: true })).toHaveAccessibleDescription('Ready-made activities, in levels');
            await expect(view.getByRole('link', { name: 'Create', exact: true })).toHaveAttribute('href', offers.create);
            // Notation's Create is a tune written on the stave, and says so; the other two make a board.
            await expect(view.getByRole('link', { name: 'Create', exact: true })).toHaveAccessibleDescription(name === 'Notation'
                ? 'Write a tune of your own on the stave and turn it into a video' : 'Make a board of your own and turn it into a video');
            const back = page.getByRole('link', { name: 'Back to the menu' });
            expect((await back.boundingBox())!.height, 'a target of 44 px').toBeGreaterThanOrEqual(44);
            // It is the app's picture for the way out to this menu, and one word; the whole name is what is read out.
            await expect(back).toHaveText('Menu');
            await expect(back).toHaveAttribute('title', 'Back to the menu');
            await expect(back, 'said once').toHaveAccessibleDescription('');
            const pic = await back.locator('svg').evaluate((p) => ({ width: p.getBoundingClientRect().width, height: p.getBoundingClientRect().height, ground: getComputedStyle(p).backgroundColor, ink: getComputedStyle(p.querySelector('g')!).stroke }));
            expect([pic.width, pic.height], 'as large as the words are tall').toEqual([32, 32]);
            expect(contrastRatio(parseColour(pic.ink), parseColour(pic.ground)), `${pic.ink} on ${pic.ground}: its outline is seen`).toBeGreaterThanOrEqual(3);
            expect(await back.evaluate((a, markup) => { const t = document.createElement('template'); t.innerHTML = markup; return [...a.querySelectorAll('svg, img')].map((p) => p.outerHTML).join() === t.content.firstElementChild!.outerHTML; }, appPicture('out'))).toBe(true);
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
        // And without a hash, or with one that names no area, the menu itself, with its five links: the band and the four.
        for (const hash of ['', '#bogus']) {
            await page.goto('about:blank');
            await openMenu(page, hash);
            await expect(page.locator('#view-menu').getByRole('link')).toHaveCount(5);
            for (const area of ['rhythm', 'notation', 'pitch']) await expect(page.locator(`#view-${area}`)).toBeHidden();
        }
    });

    test('only one view is in the accessibility tree at a time', async ({ page }) => {
        // The links on each: Resources, Create and the way back.
        for (const [area, links] of [['rhythm', 3], ['notation', 3], ['pitch', 3]] as const) {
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
// With the band (23 December 2026; its picture is the same file in both pages) the same thresholds hold: 1280 x 720:
// 0.27 and 0.52%; 768 x 1024: 0.34 and 0.71%; 390 x 800: 0.32 and 0.72%; and at the two sizes added for the band's
// other forms, 1280 x 600: 0.39 and 0.74%; 820 x 1180: 0.31 and 0.64%.
test.describe('the start menu matches the reference design @hub', () => {
    const MIME: Record<string, string> = { '.html': 'text/html', '.png': 'image/png', '.woff2': 'font/woff2' };

    /** Serve the reference page, its fonts and its pictures from the repository, as if at the same origin. */
    async function serveReference(page: Page): Promise<void> {
        await page.route(/\/(?:docs|src\/assets\/fonts|src\/hub)\//, (route) => {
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

    // The band's parts are in the list at every size: one that is not shown (its sentence and its button, in a row) has
    // an empty box in both pages.
    const RECTS = ['h1', '.lanes-door', '.lanes-pic', '.lanes-word', '.lanes-desc', '.lanes-go', '.menu',
        ...[1, 2, 3, 4].flatMap((n) => ['.tile', '.word', '.desc'].map((part) => `.menu li:nth-child(${n}) ${part}`))];
    const rects = (page: Page) => page.evaluate((selectors) => selectors.map((s) => {
        const r = document.querySelector(s)!.getBoundingClientRect();
        return [s, r.x, r.y, r.width, r.height] as [string, number, number, number, number];
    }), RECTS);

    // The three sizes the menu has always been compared at, and two more for the band's other forms: a short computer
    // window (no sentence) and a tablet tall enough for all of it (the button under the words).
    for (const size of [COMPUTER, TABLET, PHONE, { width: 1280, height: 600 }, { width: 820, height: 1180 }]) {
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
