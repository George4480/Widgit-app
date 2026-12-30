// Where each version of the app page is in the site, and the ways out of it that can be seen (src/teach/place.ts,
// showPlace and leaveFor in index.tsx). Until this, the one way out of See Song or of any Create page was a double-click
// on the logo, and it went to the start menu whichever section the page belonged to; every Create page was titled and
// helped as See Song. Now each page has two picture cards at the start of its bar: the way back (See Song: to the start
// menu; a Create page: to its section's page) and, on a Create page, the way across to its section's ready-made
// activities. Each is a link. With work on the page it asks first, as the logo does (KD103, KD104).

import type { Locator, Page } from '@playwright/test';
import { DOOR_PICTURES } from '../../src/hub/doors';
import { hook } from './support/app';
import { contrastRatio, parseColour, type Rgba } from './support/colour';
import { buildProject } from './support/project';
import { expect, test } from './support/test';

interface Version {
    /** The address of this version of the app page. */
    path: string;
    title: string;
    back: { word: string; says: string; to: string; asks: string };
    across: { says: string; to: string; asks: string } | null;
    /** The heading over the board, where the page shows one (the stave has the page to itself). */
    heading: string | null;
    helper: string | null;
    guide: 'seesong' | 'cards' | 'stave';
    guideTitle: string;
}

const PRESS = 'Press a card to put it in the next empty slot, then press Video.';
const HELD = 'Choose how long the next card is held, press a card to put it in the next empty slot, then press Video.';

function createPage(id: string, section: 'rhythm' | 'pitch' | 'notation', name: string, helper: string | null, guide: 'cards' | 'stave'): Version {
    return {
        path: `/resource-creator-${id}/`, title: `${name}: Create — See Song`,
        back: { word: name, says: `Back to ${name}`, to: `/#${section}`, asks: name },
        across: { says: `${name} resources: ready-made activities`, to: `/resources/#${section}`, asks: `${name} resources` },
        heading: guide === 'stave' ? null : `${name}: Create`, helper, guide, guideTitle: `${name}: Create Guide`,
    };
}

const SEE_SONG: Version = {
    path: '/resource-creator/', title: 'See Song — symbol karaoke maker',
    back: { word: 'Menu', says: 'Back to the start menu', to: '/', asks: 'the start menu' },
    across: null, heading: null, helper: null, guide: 'seesong', guideTitle: 'See Song Guide',
};
const VERSIONS: readonly Version[] = [
    SEE_SONG,
    createPage('rhythm', 'rhythm', 'Rhythm', PRESS, 'cards'),
    createPage('syllables', 'rhythm', 'Rhythm', PRESS, 'cards'),
    createPage('pitch', 'pitch', 'Pitch', HELD, 'cards'),
    createPage('handsigns', 'pitch', 'Pitch', HELD, 'cards'),
    createPage('notation', 'notation', 'Notation', null, 'stave'),
    createPage('pitches', 'pitch', 'Pitch', HELD, 'cards'),   // the written note cards: Pitch's since 22 December 2026
];
const RHYTHM = VERSIONS[1];

async function open(page: Page, path: string): Promise<void> {
    await page.goto(path);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
    // What makes a board is a script of its own, and comes after the page has said that it is ready: until then the page
    // shows its first view. (A key pressed for the stave before it was there was pressed on nothing.)
    if (path !== SEE_SONG.path) await expect(page.locator('#define-symbols-view'), 'the board is on the page').toBeVisible();
}

const place = (page: Page) => page.getByRole('navigation', { name: 'Where you are' });
/** What the page takes to be dragged when a thing is dragged by the mouse: the element, and how many files go with it. */
async function dragged(page: Page, from: Locator): Promise<{ what: string; files: number } | null> {
    await page.evaluate(() => {
        const w = window as unknown as { drag: { what: string; files: number } | null };
        w.drag = null;
        document.addEventListener('dragstart', (e) => { w.drag = { what: (e.target as Element).tagName, files: [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file').length }; e.preventDefault(); }, { capture: true, once: true });
    });
    const box = (await from.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(x + i * 12, y + i * 12, { steps: 2 });
    const seen = await page.evaluate(() => (window as unknown as { drag: { what: string; files: number } | null }).drag);
    await page.mouse.up();
    return seen;
}
const back = (page: Page) => page.locator('#place-back');
const across = (page: Page) => page.locator('#place-across');
const dialog = (page: Page) => page.locator('body > .warning-modal-overlay');
const pathAndHash = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.hash; };
const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));

/** Two cards on Rhythm's board: work that leaving would lose. */
async function placeTwo(page: Page): Promise<void> {
    const tray = page.locator('#resource-tray');
    await tray.getByRole('button', { name: /^Place Beet\b/ }).click();
    await tray.getByRole('button', { name: /^Place Cherry\b/ }).click();
    expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(2);
}

test.describe('where a page is, and the ways out of it that can be seen @make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    for (const v of VERSIONS) {
        test(`${v.path}: named as itself, with its way back${v.across ? ' and its way across to Resources' : ''}, and its own guide`, async ({ page }) => {
            await open(page, v.path);
            await expect(page).toHaveTitle(v.title);

            // The way back: a link that can be seen, named for where it goes, with its word under its picture.
            await expect(place(page)).toBeVisible();
            await expect(back(page)).toBeVisible();
            await expect(back(page)).toHaveAccessibleName(v.back.says);
            await expect(back(page)).toHaveAttribute('title', v.back.says);
            await expect(back(page).locator('.ctl-label')).toHaveText(v.back.word);
            await expect(back(page).locator('.ctl-label')).toBeVisible();
            expect(await back(page).evaluate((a: HTMLAnchorElement) => new URL(a.href).pathname + new URL(a.href).hash)).toBe(v.back.to);
            // Its picture: a Create page's way back has its section's own (the start menu's card for it; the owner,
            // 23 December 2026: "why are these not the rhythm logo?"), loaded, and not read out. See Song's own way back,
            // to the menu, has the drawing of a way out.
            const pictured = await back(page).evaluate((a) => {
                const img = a.querySelector<HTMLImageElement>('img.pi'), way = a.querySelector('svg.pi use');
                return { pictures: a.querySelectorAll('.pi').length, file: img ? new URL(img.src).pathname.split('/').pop()!.replace(/-[\w-]+(\.png)$/, '$1') : null, alt: img?.getAttribute('alt') ?? null, loaded: img ? img.complete && img.naturalWidth > 0 : null, wayOut: way?.getAttribute('href') ?? null };
            });
            const section = v.back.to.startsWith('/#') ? v.back.to.slice(2) : null;
            expect(pictured, `${v.path}: the way back's picture`).toEqual(section
                ? { pictures: 1, file: `${section}.png`, alt: '', loaded: true, wayOut: null }
                : { pictures: 1, file: null, alt: null, loaded: null, wayOut: '#pi-out' });
            // Dragged by its picture, the way back is dragged as a link, with no file. (The picture by itself carries
            // its file, and this page's board takes a file dropped on it: it was refused there as a picture of the
            // wrong size, with a warning.)
            if (section) expect(await dragged(page, back(page).locator('img.pi')), `${v.path}: the way back, dragged by its picture`).toEqual({ what: 'A', files: 0 });

            // The way across to the section's activities: on a Create page only.
            if (v.across) {
                await expect(across(page)).toBeVisible();
                await expect(across(page)).toHaveAccessibleName(v.across.says);
                await expect(across(page).locator('.ctl-label')).toHaveText('Resources');
                expect(await across(page).evaluate((a: HTMLAnchorElement) => new URL(a.href).pathname + new URL(a.href).hash)).toBe(v.across.to);
                await expect(place(page).getByRole('link')).toHaveCount(2);
            } else {
                await expect(across(page)).toBeHidden();
                await expect(place(page).getByRole('link')).toHaveCount(1);
            }

            // Its name, in place of See Song's "Refine Grid": in the bar, beside the way back, since a board of cards has
            // no heading row over its stage. How a board is begun is said of the tray, to a reader.
            if (v.heading !== null) {
                const name = page.locator('#make-title');
                await expect(name).toHaveText(v.heading);
                await expect(name).toBeVisible();
                expect(await name.evaluate((h) => h.tagName === 'H2' && !!h.closest('.app-bar')), 'a heading, in the bar').toBe(true);
                await expect(page.locator('#define-symbols-view .stage-head'), 'no heading row over the stage').toBeHidden();
                await expect(page.locator('#resource-tray')).toHaveAccessibleDescription(v.helper!);
                await expect(page.getByText('Refine Grid').filter({ visible: true }), 'See Song\'s step name is not on show').toHaveCount(0);
            }

            // A Create page's name is its heading for a screen reader, once: over the board where one is shown, and out
            // of sight on the stave's page, where the stave has the page to itself (the owner, 22 December 2026: "No
            // visible heading above the stave; retain an accessible page heading").
            if (v.guide !== 'seesong') {
                const name = v.title.replace(' — See Song', '');
                const named = page.getByRole('heading', { level: 2, name, exact: true });
                await expect(named, `one heading names the page ${name}`).toHaveCount(1);
                // Out of sight: its own box is one pixel, clipped to nothing. (Its own box, and not where it is drawn: the
                // page slides 10 px into place as it opens, and a box read in mid-slide came out a hair over one pixel,
                // 1.0000076, by the arithmetic of the slide. That was about one reading in fifty, and once on GitHub.)
                if (v.heading === null) expect(await named.evaluate((h: HTMLElement) => ({ wide: h.offsetWidth, tall: h.offsetHeight, clip: getComputedStyle(h).clip, overflow: getComputedStyle(h).overflow })), 'no heading in sight over the stave').toEqual({ wide: 1, tall: 1, clip: 'rect(0px, 0px, 0px, 0px)', overflow: 'hidden' });
                else await expect(named).toBeVisible();
                await expect(page.getByRole('heading', { level: 1 }), 'and the page has one first heading, the logo').toHaveCount(1);
            }

            // Help opens the guide of what this page makes, and only that one.
            await page.locator('#btn-global-help').click();
            const guides = page.locator('#global-help-panel .guide');
            await expect(guides).toHaveCount(3);
            const shown = guides.filter({ visible: true });
            await expect(shown).toHaveCount(1);
            await expect(shown).toHaveAttribute('data-guide', v.guide);
            await expect(shown.getByRole('heading', { level: 3 })).toHaveText(v.guideTitle);
            // See Song's guide names its steps as the bar does: Upload, Refine Grid, Set Order, Sync, then Export.
            const steps = shown.locator('strong').filter({ hasText: /^\d\. / });
            if (v.guide === 'seesong') await expect(steps).toHaveText(['1. Upload', '2. Refine Grid', '3. Set Order', '4. Sync, then Export']);
            else await expect(shown, 'a Create page\'s guide has none of See Song\'s steps').not.toContainText(/1\. Upload|Refine Grid|Set Order|Sync, then Export/);
        });
    }

    test('with nothing made, each way out goes straight there: the section\'s page, its Resources, the start menu', async ({ page }) => {
        await open(page, RHYTHM.path);
        await back(page).click();
        await page.waitForURL('**/#rhythm');
        expect(pathAndHash(page)).toBe('/#rhythm');
        await expect(page.getByRole('heading', { level: 1, name: 'Rhythm' })).toBeVisible();
        await expect(page).toHaveTitle('Rhythm — See Song');

        await open(page, RHYTHM.path);
        await across(page).click();
        await page.waitForURL('**/resources/#rhythm');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm resources');

        await open(page, SEE_SONG.path);
        await back(page).click();
        await page.waitForURL((u) => u.pathname === '/');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to do?');
        await expect(dialog(page)).toHaveCount(0);
    });

    test('with cards on the board, the way back and the way across each ask first: Stay here keeps the board', async ({ page }) => {
        await open(page, RHYTHM.path);
        await placeTwo(page);

        await back(page).click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm?');
        await expect(dialog(page).locator('.warning-modal-body')).toContainText('Anything you have not saved is lost');
        await expect(dialog(page).getByRole('button', { name: 'Stay here' })).toBeFocused();
        expect(pathAndHash(page), 'still on the board').toBe(RHYTHM.path);
        await dialog(page).getByRole('button', { name: 'Stay here' }).click();
        await expect(dialog(page)).toHaveCount(0);
        expect((await hook(page, 'getPages'))[0].tiles, 'the two cards are still on the board').toHaveLength(2);

        await across(page).click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm resources?');
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toHaveCount(0);
        expect(pathAndHash(page), 'Escape stays').toBe(RHYTHM.path);
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(2);

        await across(page).click();
        await dialog(page).getByRole('button', { name: 'Go to Rhythm resources' }).click();
        await page.waitForURL('**/resources/#rhythm');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm resources');
    });

    test('in See Song, with a project open the way back asks first, in the words the logo uses', async ({ page }) => {
        await buildProject(page, 'micro');
        const at = page.url();
        await back(page).click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to the start menu?');
        await expect(dialog(page).getByRole('button', { name: 'Stay here' })).toBeFocused();
        await dialog(page).getByRole('button', { name: 'Stay here' }).click();
        expect(page.url()).toBe(at);
        expect(await hook(page, 'getView')).toMatchObject({ view: 'result-view', title: 'Micro' });
        await back(page).click();
        await dialog(page).getByRole('button', { name: 'Go to the start menu' }).click();
        await page.waitForURL((u) => u.pathname === '/');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to do?');
    });

    test('by the keyboard: the way back and the way across are reached in order with a ring that shows, and Enter follows them', async ({ page }) => {
        await open(page, RHYTHM.path);
        // In the order they are read: the two place cards come before the tools.
        const order = await page.evaluate(() => {
            const all = [...document.querySelectorAll<HTMLElement>('.app-bar a[href], .app-bar button:not([disabled])')].filter((e) => e.getClientRects().length > 0);
            return all.map((e) => e.id);
        });
        expect(order.indexOf('place-back'), 'the way back is in the bar').toBeGreaterThanOrEqual(0);
        expect(order.indexOf('place-across')).toBe(order.indexOf('place-back') + 1);
        expect(order.indexOf('place-across'), 'before the tools').toBeLessThan(order.indexOf('btn-global-help'));

        await back(page).focus();
        await page.keyboard.press('Tab');
        await expect(across(page)).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(back(page)).toBeFocused();
        // The ring: an outline at least 2 px wide that stands out from the bar behind it.
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        const ring = await back(page).evaluate((a) => {
            const s = getComputedStyle(a);
            return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), colour: s.outlineColor, bar: getComputedStyle(document.querySelector('.app-bar')!).backgroundColor };
        });
        expect(ring.style, 'a ring is drawn').not.toBe('none');
        expect(ring.width).toBeGreaterThanOrEqual(2);
        expect(contrastRatio(parseColour(ring.colour), parseColour(ring.bar) as Rgba), `${ring.colour} on ${ring.bar}`).toBeGreaterThanOrEqual(3);

        await placeTwo(page);
        await back(page).focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm?');
        await page.keyboard.press('Enter');                       // Stay here has the focus
        await expect(dialog(page)).toHaveCount(0);
        expect(pathAndHash(page)).toBe(RHYTHM.path);
        expect((await hook(page, 'getPages'))[0].tiles, 'the board is kept').toHaveLength(2);
    });

    // KD105, fixed: the app's own confirmation took the focus and gave it back to nothing, so a keyboard user's next
    // Tab started again from the top of the page. It now gives the focus back to what asked.
    test('after a question is answered by staying, the focus is back on what asked it: a place card, by Enter and by Escape, and any other button', {
        tag: ['@KD105'],
    }, async ({ page }) => {
        await open(page, RHYTHM.path);
        await placeTwo(page);

        await back(page).focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page).getByRole('button', { name: 'Stay here' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(dialog(page)).toHaveCount(0);
        await expect(back(page), 'Stay here: the focus is back on the way back').toBeFocused();

        await across(page).focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm resources?');
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toHaveCount(0);
        await expect(across(page), 'Escape: the focus is back on the way across').toBeFocused();

        // Not only the place cards: Clear on the board's rail, answered Cancel.
        const clear = page.locator('#btn-clear-page');
        await clear.focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page).locator('.warning-modal-title')).toContainText('Clear all cards on this page?');
        await page.keyboard.press('Enter');                       // Cancel has the focus
        await expect(dialog(page)).toHaveCount(0);
        expect((await hook(page, 'getPages'))[0].tiles, 'nothing was cleared').toHaveLength(2);
        await expect(clear, 'Cancel: the focus is back on Clear').toBeFocused();
    });

    test('See Song\'s own rail keeps its word: Delete selected tile', async ({ page }) => {
        await open(page, SEE_SONG.path);
        await expect(page.locator('#btn-delete-symbol')).toHaveAttribute('title', 'Delete selected tile');
    });

    // The word list, rows h to j (approved 22 December 2026). A Create page asked in See Song's words: Start Over of
    // "your current song" and its "recorded timings", Clear of "tiles" and "their ordering", and the panel for a picture
    // of one's own of "a tile". A board has cards, and neither a song nor an order of its own.
    test('a board\'s page asks in its own words: Clear of its cards, which Undo brings back; a picture of your own, and what it is not; Start Over of the board', async ({ page }) => {
        await open(page, RHYTHM.path);
        await placeTwo(page);

        // The rail's Delete: a card, not a tile. It takes the selected card off, and keeps its word afterwards.
        const del = page.locator('#btn-delete-symbol');
        await expect(del).toHaveAttribute('title', 'Delete selected card');
        await del.click();
        expect((await hook(page, 'getPages'))[0].tiles, 'Delete takes the selected card off').toHaveLength(1);
        await expect(del).toHaveAttribute('title', 'Delete selected card');
        await page.locator('#btn-global-undo').click();
        expect((await hook(page, 'getPages'))[0].tiles, 'Undo brings it back').toHaveLength(2);

        // A picture of one's own: a side tool here, since the heading row and its panel are not shown. It is named as
        // the panel was; pressed, it opens the file chooser, and what the panel said of the picture is told, in sight
        // and to a reader, and stays until the next press. Since 23 December 2026 the chooser is the board's own and
        // takes several pictures at once (own-pictures-many.spec.ts), and what is told says so.
        const ABOUT = 'Add a picture from your device to the board: a photo, a symbol, anything. It stays on your device. It is on the board, but it is not one of the video\'s cards. You can choose several pictures at once.';
        const own = page.locator('#make-own-picture');
        await expect(own).toBeVisible();
        await expect(own).toHaveAccessibleName('Add your own picture');
        await expect(own).toHaveAttribute('title', 'Add your own picture');
        await expect(page.locator('#define-symbols-view .head-details'), 'the heading\'s own panel').toBeHidden();
        const chooser = page.waitForEvent('filechooser');
        await own.click();
        await (await chooser).setFiles([]);
        await expect(page.locator('#resource-live')).toHaveText(ABOUT);
        await expect(page.locator('#make-notice')).toBeVisible();
        await expect(page.locator('#make-notice')).toHaveText(ABOUT);
        expect((await hook(page, 'getPages'))[0].tiles, 'no picture chosen: the board is as it was').toHaveLength(2);

        const clear = page.locator('#btn-clear-page'), body = dialog(page).locator('.warning-modal-body');
        await clear.click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('🗑️ Clear all cards on this page?');
        await expect(body).toHaveText('This takes all 2 cards off this page.');
        await dialog(page).getByRole('button', { name: 'Clear cards' }).click();
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(0);
        // It does not say it cannot be undone, and it can be.
        await page.locator('#btn-global-undo').click();
        expect((await hook(page, 'getPages'))[0].tiles, 'Undo brings the cards back').toHaveLength(2);
        // One card is one card.
        await page.locator('#btn-global-undo').click();
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(1);
        await clear.click();
        await expect(body).toHaveText('This takes the one card off this page.');
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        expect((await hook(page, 'getPages'))[0].tiles, 'Cancel keeps it').toHaveLength(1);

        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const startOver = page.locator('#reset-button');
        await expect(startOver).toHaveAttribute('title', 'Start a new board');
        await startOver.click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('🔄 Start a new board?');
        await expect(body).toHaveText('This clears your board and its video. Save it first to keep it.');
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        expect((await hook(page, 'getPages'))[0].tiles, 'Cancel keeps the board').toHaveLength(1);
    });

    test('the stave\'s page asks about a tune, and See Song about its song as before', async ({ page }) => {
        await open(page, '/resource-creator-notation/');
        await page.locator('#stave-board').focus();
        await page.keyboard.press('c');
        await page.locator('#btn-stave-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 20_000 });
        const body = dialog(page).locator('.warning-modal-body');
        await expect(page.locator('#reset-button')).toHaveAttribute('title', 'Start a new tune');
        await page.locator('#reset-button').click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('🔄 Start a new tune?');
        await expect(body).toHaveText('This clears your tune and its video. Save it first to keep it.');
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();

        await buildProject(page, 'micro');
        await page.locator('#reset-button').click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('🔄 Start a completely new project?');
        await expect(body).toContainText('This discards your current song');
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        await page.locator('#back-to-sync-from-result').click();
        await page.locator('.stepper-step[data-step-view="define-symbols-view"]').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible();
        await expect(page.locator('#define-symbols-view .head-details summary')).toHaveText('Add your own image as a tile');
        await page.locator('#btn-clear-page').click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('🗑️ Clear all tiles on this page?');
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    });

    // The owner, 22 December 2026: "Restore focus to the originating control after 'Stay here'. The next Tab should
    // provide a predictable, accessible route back to the active editor." The focus was back on the card (KD105), but the
    // card is in the bar: the cards of a board were 23 Tab presses from it and the stave 8.
    test('after Stay here the next Tab goes to the work: a board\'s cards, and the page\'s own order from there', async ({ page }) => {
        await open(page, RHYTHM.path);
        await placeTwo(page);
        const tray = page.locator('#resource-tray');
        const first = tray.getByRole('button').first(), second = tray.getByRole('button').nth(1);

        for (const [name, card] of [['the way back', back(page)], ['the way across', across(page)]] as const) {
            await card.focus();
            await page.keyboard.press('Enter');
            await page.keyboard.press('Enter');                   // Stay here has the focus
            await expect(dialog(page)).toHaveCount(0);
            await expect(card, `${name}: the focus is back on it`).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(first, `${name}: Tab goes to the first card of the tray`).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(second, `${name}: and Tab goes on from there in the page's own order`).toBeFocused();
        }
        expect((await hook(page, 'getPages'))[0].tiles, 'the board is as it was').toHaveLength(2);

        // The other way round is the page's own order: Shift+Tab from the card that asked goes to what is before it.
        await across(page).focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
        await expect(across(page)).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(back(page), 'Shift+Tab is the page\'s own order').toBeFocused();
        // And only the next Tab: once the focus has been anywhere else, the card is a card like any other.
        await page.keyboard.press('Tab');
        await expect(across(page)).toBeFocused();
        // The bar's own order: after the ways out come the kinds of card, which stand in the bar on a board of cards.
        await page.keyboard.press('Tab');
        await expect(page.locator('#make-kinds a'), 'the bar\'s own order, once the focus has moved on').toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.locator('#btn-global-undo'), 'and then the bar\'s tools').toBeFocused();

        // Escape and a click beside the question stay too.
        await back(page).focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        await expect(back(page)).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(first, 'after Escape').toBeFocused();

        await back(page).focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm?');
        await dialog(page).click({ position: { x: 4, y: 4 } });       // beside the question, on what dims the page
        await expect(dialog(page)).toHaveCount(0);
        await expect(back(page), 'after a click beside the question').toBeFocused();
        await page.keyboard.press('Tab');
        await expect(first, 'after a click beside the question').toBeFocused();
        expect((await hook(page, 'getPages'))[0].tiles, 'and the board is as it was').toHaveLength(2);
    });

    test('after Stay here on the stave\'s page the next Tab is the stave, and its keys write again', async ({ page }) => {
        await open(page, '/resource-creator-notation/');
        await page.locator('#stave-board').focus();
        await page.keyboard.press('c');
        /** How many notes the tune holds, as the project keeps it. */
        const music = async (): Promise<number> => {
            const board = ((await hook(page, 'getSources')).origin as any).resources?.find((r: { id: string }) => r.id === 'board');
            return board ? board.definition.events.filter((e: { degree: number | null }) => e.degree !== null).length : 0;
        };
        expect(await music(), 'one note written').toBe(1);

        await back(page).focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Notation?');
        await page.keyboard.press('Enter');
        await expect(back(page)).toBeFocused();
        // On the card that asked, a pitch key writes nothing: the card is not the stave.
        await page.keyboard.press('d');
        expect(await music(), 'a key typed on the way back writes nothing').toBe(1);
        await page.keyboard.press('Tab');
        await expect(page.locator('#stave-board'), 'Tab goes to the stave').toBeFocused();
        await page.keyboard.press('d');
        expect(await music(), 'and its keys write').toBe(2);
    });

    // A browser that does not give a link the focus when it is clicked (Safari on a Mac or an iPad) leaves the focus
    // where it was, or nowhere. The link that asked has it after Stay here all the same. A pointer press whose default
    // is prevented stands for that browser here.
    test('after Stay here the focus is on the link that asked, in a browser that does not focus a link it is clicked on', async ({ page }) => {
        await open(page, RHYTHM.path);
        await placeTwo(page);
        await page.evaluate(() => {
            document.addEventListener('mousedown', (e) => { if ((e.target as Element).closest('a')) e.preventDefault(); }, true);
            (document.activeElement as HTMLElement | null)?.blur();
        });
        await back(page).click();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm?');
        await dialog(page).getByRole('button', { name: 'Stay here' }).click();
        await expect(back(page), 'the link that asked has the focus').toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.locator('#resource-tray').getByRole('button').first()).toBeFocused();

        // The logo asks on a double click, and is passed on as the link is.
        const logo = page.locator('.app-bar .brand-home');
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await logo.dblclick();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go back to the start menu?');
        await dialog(page).getByRole('button', { name: 'Stay here' }).click();
        await expect(logo, 'the logo that asked has the focus').toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.locator('#resource-tray').getByRole('button').first(), 'and Tab from the logo is the work').toBeFocused();
    });

    // The Tab is kept only for the control that has the focus back. One that could not take it (here, out of sight
    // while the question closed) has no key kept for it: in sight again and focused later, Tab from it is the page's
    // own order, not a way to the work that nobody asked for.
    test('no Tab is kept for a control that could not take the focus back', async ({ page }) => {
        await open(page, RHYTHM.path);
        await placeTwo(page);
        await back(page).focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm?');
        await back(page).evaluate((el) => { (el as HTMLElement).style.display = 'none'; });
        await page.keyboard.press('Enter');                       // Stay here has the focus
        await expect(dialog(page)).toHaveCount(0);
        await back(page).evaluate((el) => { (el as HTMLElement).style.display = ''; (el as HTMLElement).focus(); });
        await expect(back(page)).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(across(page), 'the page\'s own order').toBeFocused();
    });

    test('what the browser does with a link is left to it: a new tab, a download, a place on this page', async ({ page, context }) => {
        await open(page, RHYTHM.path);
        await placeTwo(page);

        // Ctrl+click is the browser's: it opens the section's page in a new tab. The page's part is to leave the click
        // alone, and that is what is read here. The window hears a click after the page's rule on the document, finds
        // it unanswered, and stops the browser there: the headless browser this suite runs in does not reliably
        // report a tab opened this way (a probe lost 11 of 48, with the tab loading unseen; the full browser opened
        // 96 of 96), so a real tab is opened in the walkthrough, not here.
        await page.evaluate(() => {
            window.addEventListener('click', (e) => {
                (window as unknown as { heard: unknown }).heard = { answered: e.defaultPrevented, withKey: e.ctrlKey || e.metaKey, link: (e.target as Element).closest('a')?.id };
                e.preventDefault();
            }, { once: true });
        });
        await back(page).click({ modifiers: ['ControlOrMeta'] });
        expect(await page.evaluate(() => (window as unknown as { heard: unknown }).heard)).toEqual({ answered: false, withKey: true, link: 'place-back' });
        await expect(dialog(page)).toHaveCount(0);
        expect(pathAndHash(page)).toBe(RHYTHM.path);
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(2);

        // A link that saves a file, one to a place on this page, one that opens elsewhere and one another handler has
        // already answered: none leaves the page, so none asks. Each is clicked with nothing answered before the page's
        // rule hears it (but for the one that says so), so each is let through by its own reason; what the browser
        // would then do is stopped at the window, which hears a click after the page does. A question that is asked
        // is closed, so one link's cannot be counted as the next's.
        const asked = await page.evaluate(async () => {
            const results: Record<string, { asked: boolean; answeredFirst: boolean }> = {};
            const tryLink = async (name: string, set: (a: HTMLAnchorElement) => void, answer = false) => {
                const a = document.createElement('a');
                a.textContent = name;
                set(a);
                let answeredFirst = false;
                const heardByPage = (e: Event) => { answeredFirst = e.defaultPrevented; };
                if (answer) a.addEventListener('click', (e) => e.preventDefault());
                // The root element is the last to hear a click before the page's rule on the document: was it answered
                // by then?
                document.documentElement.addEventListener('click', heardByPage);
                const stop = (e: Event) => e.preventDefault();
                window.addEventListener('click', stop);
                document.querySelector('main')!.append(a);
                a.click();
                await new Promise((r) => setTimeout(r, 60));
                window.removeEventListener('click', stop);
                document.documentElement.removeEventListener('click', heardByPage);
                const question = document.querySelector<HTMLElement>('body > .warning-modal-overlay');
                results[name] = { asked: !!question, answeredFirst };
                question?.querySelector<HTMLButtonElement>('button')?.click();
                await new Promise((r) => setTimeout(r, 30));
                a.remove();
            };
            await tryLink('hash', (a) => { a.href = '#stave-maker'; });
            await tryLink('top of this page', (a) => { a.href = '#'; });
            await tryLink('new tab', (a) => { a.href = '/resources/'; a.target = '_blank'; });
            await tryLink('answered', (a) => { a.href = '/resources/'; }, true);
            // A file to save: an address on this site that would otherwise be another page, so only its being a download
            // lets it through. And two addresses that are not pages at all: a file made in the browser, and a letter.
            await tryLink('download', (a) => { a.href = '/resources/'; a.download = 'x.txt'; });
            await tryLink('made in the browser', (a) => { a.href = URL.createObjectURL(new Blob(['x'])); });
            await tryLink('a letter', (a) => { a.href = 'mailto:nobody@nowhere.invalid'; });
            // This page's own address with no place on it named: the browser would load the page afresh, and the
            // board with it, so that one does ask.
            await tryLink('this page again', (a) => { a.href = location.pathname; });
            await tryLink('this page again, by an empty address', (a) => { a.setAttribute('href', ''); });
            return results;
        });
        expect(asked).toEqual({
            hash: { asked: false, answeredFirst: false }, 'top of this page': { asked: false, answeredFirst: false },
            'new tab': { asked: false, answeredFirst: false },
            answered: { asked: false, answeredFirst: true }, download: { asked: false, answeredFirst: false },
            'made in the browser': { asked: false, answeredFirst: false }, 'a letter': { asked: false, answeredFirst: false },
            'this page again': { asked: true, answeredFirst: false }, 'this page again, by an empty address': { asked: true, answeredFirst: false },
        });
        await expect(dialog(page)).toHaveCount(0);
        expect(pathAndHash(page).replace(/#stave-maker$/, ''), 'none of them left the page').toBe(RHYTHM.path);
        expect(context.pages(), 'and none opened a tab').toHaveLength(1);

        // And a plain link to another page does ask, whoever wrote it: the rule is the page's, not the two cards'.
        const plain = await page.evaluate(async () => {
            const a = document.createElement('a');
            a.href = '/resources/#pitch';
            a.textContent = 'Somewhere  else';
            document.querySelector('main')!.append(a);
            a.click();
            await new Promise((r) => setTimeout(r, 60));
            return document.querySelector('body > .warning-modal-overlay .warning-modal-title')?.textContent ?? null;
        });
        expect(plain, 'named by the link\'s own words').toBe('Go to Somewhere else?');
        await dialog(page).getByRole('button', { name: 'Stay here' }).click();
        expect(pathAndHash(page)).toBe(RHYTHM.path);
    });
});

/** Where the place cards, their words, the logo, the steps and the tools are. */
async function barGeometry(page: Page) {
    return page.evaluate(() => {
        const box = (el: Element | null) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } : null;
        };
        const card = (id: string) => {
            const a = document.getElementById(id);
            if (!a || (a as HTMLElement).hidden) return null;
            const word = a.querySelector('.ctl-label')!;
            const range = document.createRange();
            range.selectNodeContents(word);
            const centre = (r: DOMRect) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2] as const;
            const hit = (r: DOMRect) => { const [x, y] = centre(r); const at = document.elementFromPoint(x, y); return !!at && a.contains(at); };
            return {
                box: box(a)!, word: box(word), ink: box(range as unknown as Element), wordShown: getComputedStyle(word).display !== 'none',
                fits: word.scrollWidth <= word.clientWidth + 1, reached: hit(a.getBoundingClientRect()),
                fg: getComputedStyle(word).color,
            };
        };
        const tools = [...document.querySelectorAll('.global-control-bar .ctl-btn')].map(box).filter(Boolean) as { x: number; y: number; r: number; b: number; w: number; h: number }[];
        const logo = [...document.querySelectorAll('.app-bar .brand-logo')].find((el) => getComputedStyle(el).display !== 'none') ?? null;
        const root = document.documentElement;
        return {
            back: card('place-back'), across: card('place-across'), logo: box(logo), home: box(document.querySelector('.app-bar .brand-home')),
            bar: box(document.querySelector('.app-bar'))!, steps: box(document.getElementById('progress-stepper')), tools,
            barBg: getComputedStyle(document.querySelector('.app-bar')!).backgroundColor,
            sideways: root.scrollWidth - root.clientWidth,
        };
    });
}

const overlap = (a: { x: number; y: number; r: number; b: number }, b: { x: number; y: number; r: number; b: number }) =>
    a.x < b.r - 0.5 && a.r > b.x + 0.5 && a.y < b.b - 0.5 && a.b > b.y + 0.5;

// One row from 1000 px: the place cards lead the bar's left side, before the steps. Under that the logo has a row of
// its own, and the cards stand at its two ends: the way back in the top corner, where a way back is looked for.
// The row is at its tightest from 1000 to 1059 px, and the bar's cards grow with the window's height: the tall windows
// there (a tablet held sideways is 1024 x 768) are where See Song's last step ran into the logo, so they are measured.
const WIDTHS: readonly [number, number, 'row' | 'corners'][] = [
    [1920, 950, 'row'], [1366, 650, 'row'], [1280, 720, 'row'], [1100, 900, 'row'], [1060, 900, 'row'], [1059, 900, 'row'],
    [1024, 1366, 'row'], [1024, 768, 'row'], [1024, 700, 'row'], [1000, 800, 'row'], [1000, 700, 'row'],
    [999, 700, 'corners'], [900, 700, 'corners'], [768, 1000, 'corners'], [600, 800, 'corners'], [390, 800, 'corners'], [320, 640, 'corners'],
];

test.describe('the place cards in the bar, from a desktop to a small phone @make', () => {
    for (const path of [SEE_SONG.path, '/resource-creator-notation/', '/resource-creator-handsigns/']) {
        test(`${path}: big enough to press, their words shown whole, clear of the logo, the steps and the tools`, async ({ page }) => {
            await open(page, path);
            for (const [width, height, where] of WIDTHS) {
                await page.setViewportSize({ width, height });
                await settle(page);
                const at = `at ${width} x ${height}`;
                const m = await barGeometry(page);
                expect(m.sideways, `the page does not scroll sideways ${at}`).toBeLessThanOrEqual(0);
                const cards = [['the way back', m.back], ['the way across', m.across]] as const;
                expect(m.back, `the way back is there ${at}`).not.toBeNull();
                expect(m.across === null, `the way across is ${path === SEE_SONG.path ? 'not ' : ''}there ${at}`).toBe(path === SEE_SONG.path);
                for (const [name, c] of cards) {
                    if (!c) continue;
                    expect(Math.min(c.box.w, c.box.h), `${name} is a target of 44 px or more ${at}`).toBeGreaterThanOrEqual(44);
                    expect(c.reached, `${name} is not under anything ${at}`).toBe(true);
                    expect(c.wordShown && !!c.word, `${name} shows its word ${at}`).toBe(true);
                    expect(c.fits, `${name}'s word is not cut short ${at}`).toBe(true);
                    expect(c.ink!.x, `${name}'s word is inside the bar ${at}`).toBeGreaterThanOrEqual(m.bar.x);
                    expect(c.ink!.r, `${name}'s word is inside the bar ${at}`).toBeLessThanOrEqual(m.bar.r);
                    expect(c.ink!.y, `${name}'s word is under its picture ${at}`).toBeGreaterThanOrEqual(c.box.b - 1);
                    expect(Math.abs((c.ink!.x + c.ink!.r) / 2 - (c.box.x + c.box.r) / 2), `${name}'s word is centred under it ${at}`).toBeLessThanOrEqual(1.5);
                    expect(contrastRatio(parseColour(c.fg), parseColour(m.barBg) as Rgba), `${name}'s word can be read on the bar ${at}`).toBeGreaterThanOrEqual(4.5);
                    // Clear of everything else in the bar, word and all.
                    for (const part of [c.box, c.ink!]) {
                        expect(overlap(part, m.home!), `${name} is clear of the logo ${at}`).toBe(false);
                        if (m.steps) expect(overlap(part, m.steps), `${name} is clear of the steps ${at}`).toBe(false);
                        for (const t of m.tools) expect(overlap(part, t), `${name} is clear of the tools ${at}`).toBe(false);
                    }
                }
                if (m.back && m.across) {
                    expect(overlap(m.back.ink!, m.across.ink!), `the two words do not run together ${at}`).toBe(false);
                    expect(m.across.ink!.x - m.back.ink!.r, `a gap between the two words ${at}`).toBeGreaterThanOrEqual(4);
                    expect(m.back.box.w, `the two cards are one size ${at}`).toBeCloseTo(m.across.box.w, 0);
                }
                if (where === 'row') {
                    // They lead the left side: the bar's edge, the way back, the way across, then the steps, then the logo.
                    expect(m.back!.box.x - m.bar.x, `the way back starts the bar ${at}`).toBeLessThanOrEqual(20);
                    if (m.across) expect(m.across.box.x, `then the way across ${at}`).toBeGreaterThan(m.back!.box.r);
                    const last = m.across ?? m.back!;
                    if (m.steps) expect(m.steps.x, `then the steps ${at}`).toBeGreaterThanOrEqual(Math.max(last.box.r, last.ink!.r) + 4);
                    expect(Math.max(last.box.r, last.ink!.r) + 8, `room before the logo ${at}`).toBeLessThanOrEqual(m.logo!.x);
                    // The cards take room from the steps' side, so the steps are measured too: they end before the logo,
                    // which is in the middle of the bar, the tools after it.
                    if (m.steps) expect(m.steps.r + 8, `the steps end before the logo ${at}`).toBeLessThanOrEqual(m.logo!.x);
                    expect(Math.abs((m.logo!.x + m.logo!.r) / 2 - (m.bar.x + m.bar.r) / 2), `the logo is in the middle of the bar ${at}`).toBeLessThanOrEqual(1.5);
                    for (const t of m.tools) expect(m.logo!.r + 8, `the tools start after the logo ${at}`).toBeLessThanOrEqual(t.x);
                    expect(m.back!.box.b, `the cards stand on the tools' line ${at}`).toBeCloseTo(m.tools[0].b, 0);
                } else {
                    // The logo's row: the way back in its top left corner, the way across in its top right, the logo between.
                    expect(m.back!.box.x - m.bar.x, `the way back is in the left corner ${at}`).toBeLessThanOrEqual(20);
                    expect(m.back!.box.y - m.bar.y, `at the top ${at}`).toBeLessThanOrEqual(20);
                    expect(Math.max(m.back!.box.r, m.back!.ink!.r) + 8, `room before the logo ${at}`).toBeLessThanOrEqual(m.logo!.x);
                    if (m.across) {
                        expect(m.bar.r - m.across.box.r, `the way across is in the right corner ${at}`).toBeLessThanOrEqual(20);
                        expect(m.across.box.y, `level with the way back ${at}`).toBeCloseTo(m.back!.box.y, 0);
                        expect(m.logo!.r + 8, `room after the logo ${at}`).toBeLessThanOrEqual(Math.min(m.across.box.x, m.across.ink!.x));
                    }
                    for (const t of m.tools) expect(t.y, `the tools are below the cards ${at}`).toBeGreaterThanOrEqual(Math.max(m.back!.box.b, m.back!.ink!.b) - 1);
                }
            }
        });
    }
});

test.describe('the place cards on a phone, by touch @make', () => {
    test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });

    test('the way back is pressed with a finger and asks where there is work; the way across leaves when told to @smoke', async ({ page }) => {
        await open(page, RHYTHM.path);
        await page.locator('#resource-tray').getByRole('button', { name: /^Place Beet\b/ }).tap();
        await back(page).tap();
        await expect(dialog(page).locator('.warning-modal-title')).toHaveText('Go to Rhythm?');
        await dialog(page).getByRole('button', { name: 'Stay here' }).tap();
        await expect(dialog(page)).toHaveCount(0);
        expect((await hook(page, 'getPages'))[0].tiles).toHaveLength(1);
        await across(page).tap();
        await dialog(page).getByRole('button', { name: 'Go to Rhythm resources' }).tap();
        await page.waitForURL('**/resources/#rhythm');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhythm resources');
    });
});

// The other way: an area's ready-made activities have the way across to that area's Create, beside the way back.
const AREAS = [['rhythm', 'Rhythm'], ['pitch', 'Pitch'], ['notation', 'Notation']] as const;

async function openResources(page: Page, hash: string): Promise<void> {
    await page.goto(`/resources/${hash}`);
    await expect(page.locator('main .bar h1')).toBeVisible();
}

test.describe('across from an area\'s Resources to its Create, and back @make', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    for (const [area, name] of AREAS) {
        test(`${name} resources: Create is beside the way back, goes to ${name}'s Create, and that page's Resources comes back @smoke`, async ({ page }) => {
            await openResources(page, `#${area}`);
            const create = page.getByRole('link', { name: `${name}: Create`, exact: true });
            await expect(create).toBeVisible();
            await expect(create).toHaveText('Create');
            await expect(create).toHaveAttribute('title', area === 'notation'
                ? 'Write a tune of your own on the stave and turn it into a video'
                : 'Make a board of your own and turn it into a video');
            expect(await create.evaluate((a: HTMLAnchorElement) => new URL(a.href).pathname)).toBe(`/resource-creator-${area}/`);
            // The two ways out, as they read: the section's name and "Create". A screen reader is told what each does.
            await expect(page.locator('main .bar').getByRole('link')).toHaveText([name, 'Create']);
            const wayBack = page.locator('main .bar').getByRole('link', { name: `Back to ${name}`, exact: true });
            await expect(wayBack).toHaveAttribute('title', `Back to ${name}`);
            expect(await wayBack.evaluate((a: HTMLAnchorElement) => new URL(a.href).pathname + new URL(a.href).hash)).toBe(`/#${area}`);
            // The way back carries its section's own picture, before its name: the one on the section's card on the
            // start menu (the owner, 23 December 2026, of the words "Back to Rhythm": "why are these not the rhythm
            // logo?"). It has loaded, is 34 px, and is not read out.
            const sectionPicture = await wayBack.locator('img').evaluateAll((all) => all.map((img) => {
                const b = img.getBoundingClientRect(), word = img.parentElement!.querySelector('span')!.getBoundingClientRect();
                return { src: (img as HTMLImageElement).src, alt: img.getAttribute('alt'), loaded: (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0, size: [b.width, b.height], beforeItsName: b.right <= word.left };
            }));
            expect(sectionPicture.map((p) => ({ ...p, src: '' })), 'one picture on the way back').toEqual([{ src: '', alt: '', loaded: true, size: [34, 34], beforeItsName: true }]);
            // Dragged by its picture, it is dragged as a link, with no file: the picture is not to be dragged by itself.
            expect(await dragged(page, wayBack.locator('img')), 'the way back, dragged by its picture').toEqual({ what: 'A', files: 0 });
            const backBox = (await wayBack.boundingBox())!;
            expect(backBox.height, 'the way back: a target 44 px tall').toBeGreaterThanOrEqual(44);
            const backColours = await wayBack.evaluate((a) => ({ fg: getComputedStyle(a).color, bg: getComputedStyle(a).backgroundColor }));
            expect(contrastRatio(parseColour(backColours.fg), parseColour(backColours.bg) as Rgba), `the way back's name, ${backColours.fg} on ${backColours.bg}`).toBeGreaterThanOrEqual(4.5);
            // It carries the picture of where it leads: the one on the start menu's Create door, the door beside the one
            // that was pressed to come here (the owner, 23 December 2026: "the icons need to be the same"). Before its
            // word, 28 px, and not read out: the link's name is as it was.
            const drawn = await create.locator('svg').evaluateAll((all, held) => all.map((svg) => {
                // The drawing the code holds, as the browser writes a drawing out.
                const asRead = document.createElement('template');
                asRead.innerHTML = held;
                const b = svg.getBoundingClientRect(), word = svg.parentElement!.querySelector('span')!.getBoundingClientRect();
                return { markup: svg.outerHTML, asHeld: svg.outerHTML === asRead.innerHTML, unread: svg.getAttribute('aria-hidden'), size: [b.width, b.height], beforeItsWord: b.right <= word.left, colour: getComputedStyle(svg).color === getComputedStyle(svg.parentElement!).color };
            }), DOOR_PICTURES.create);
            expect(drawn, 'one picture').toHaveLength(1);
            expect({ ...drawn[0], markup: '' }).toEqual({ markup: '', asHeld: true, unread: 'true', size: [28, 28], beforeItsWord: true, colour: true });

            const box = (await create.boundingBox())!;
            expect(box.height, 'a target 44 px tall').toBeGreaterThanOrEqual(44);
            const colours = await create.evaluate((a) => ({ fg: getComputedStyle(a).color, bg: getComputedStyle(a).backgroundColor }));
            expect(contrastRatio(parseColour(colours.fg), parseColour(colours.bg) as Rgba), `${colours.fg} on ${colours.bg}`).toBeGreaterThanOrEqual(4.5);

            await create.click();
            await page.waitForURL(`**/resource-creator-${area}/`);
            await expect(page).toHaveTitle(`${name}: Create — See Song`);
            await page.waitForFunction(() => !!(window as any).__seesongTest);
            await page.evaluate(() => (window as any).__seesongTest.ready);
            // That page's way across has Resources' own picture, the headphones and tick, as a pictogram of the app page.
            await expect(across(page).locator('use')).toHaveAttribute('href', '#pi-resources');
            // And its way back has the section's picture, the same file as the Resources page's way back.
            expect(await back(page).locator('img.pi').evaluate((img: HTMLImageElement) => img.src), 'a Create page\'s way back: the same picture').toBe(sectionPicture[0].src);
            await across(page).click();
            await page.waitForURL(`**/resources/#${area}`);
            await expect(page.locator('main .bar h1')).toHaveText(`${name} resources`);
            await page.locator('main .bar').getByRole('link', { name: `Back to ${name}` }).click();
            await page.waitForURL(`**/#${area}`);
            await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
            // Here is the start menu, whose card for the section has the picture the ways back carry, and no other card has.
            const cards = await page.locator('#view-menu a.door').evaluateAll((as) => Object.fromEntries(as.map((a) => [a.getAttribute('href')!, a.querySelector('img')!.src])));
            expect(cards[`#${area}`], 'the section\'s card on the start menu: the same picture as on the ways back to it').toBe(sectionPicture[0].src);
            expect(Object.values(cards).filter((src) => src === sectionPicture[0].src), 'and it is on that card alone').toHaveLength(1);
            // And here are the two doors themselves, with the drawings the ways across carry.
            const doors = await page.locator(`#view-${area} a.door`).evaluateAll((as) => Object.fromEntries(as.map((a) => [a.getAttribute('href')!, a.querySelector('svg')!.outerHTML])));
            expect(Object.keys(doors).sort(), 'the start menu\'s two doors').toEqual([`/resource-creator-${area}/`, `/resources/#${area}`]);
            expect(doors[`/resource-creator-${area}/`], 'Create: the same drawing on its door and on the way across to it').toBe(drawn[0].markup);
            expect(doors[`/resources/#${area}`], 'and Resources\' door has another').not.toBe(drawn[0].markup);
        });
    }

    test('only an area\'s activities have it: an activity\'s levels and a level being played keep to their own way back', async ({ page }) => {
        await openResources(page, '#pitch/perception/bells');
        await expect(page.locator('main .bar').getByRole('link')).toHaveCount(1);
        await expect(page.locator('.to-create')).toHaveCount(0);
        await openResources(page, '#pitch/perception/bells/1');
        await expect(page.locator('.to-create')).toHaveCount(0);
    });

    test('in the bar at every width: beside the way back on a computer or a tablet, at the end of the title\'s row on a phone, clear of the title and the settings', async ({ page }) => {
        for (const [area, name] of AREAS) {
            await openResources(page, `#${area}`);
            for (const [width, height] of [[1920, 950], [1366, 650], [1280, 720], [1024, 700], [768, 1024], [721, 800], [720, 800], [701, 800], [700, 800], [390, 800], [360, 640], [320, 640]]) {
                await page.setViewportSize({ width, height });
                await settle(page);
                const at = `${name} at ${width} x ${height}`;
                const m = await page.evaluate(() => {
                    const r = (e: Element | Range | null) => { const q = e!.getBoundingClientRect(); return { x: q.left, y: q.top, r: q.right, b: q.bottom }; };
                    const title = document.createRange();
                    title.selectNodeContents(document.querySelector('.bar h1')!);
                    const create = document.querySelector<HTMLElement>('.to-create')!;
                    const bar = document.querySelector<HTMLElement>('.bar')!;
                    const tall = (sel: string) => bar.querySelector(sel)!.getBoundingClientRect().height;
                    return {
                        back: r(document.querySelector('.to-section')), create: r(create), title: r(title), settings: r(document.querySelector('.open-settings')), bar: r(bar),
                        // The way back's picture, against its name.
                        backPicture: (() => {
                            const way = document.querySelector<HTMLElement>('.to-section')!, b = way.querySelector('img')!.getBoundingClientRect(), w = way.querySelector('span')!.getBoundingClientRect(), box = way.getBoundingClientRect();
                            return { size: b.width, inside: b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom, beforeItsName: b.right <= w.left + 0.5, nameInside: w.left >= box.left && w.right <= box.right - 4 && w.top >= box.top && w.bottom <= box.bottom, tall: Math.round(box.height),
                                nearItsEdge: b.left - box.left <= 10 && b.left - box.left < box.right - w.right };
                        })(),
                        // Create's picture, against its word; and the settings' picture.
                        picture: (() => {
                            const svg = create.querySelector('svg')!, b = svg.getBoundingClientRect(), w = create.querySelector('span')!.getBoundingClientRect();
                            return { size: b.width, inside: b.left >= create.getBoundingClientRect().left && b.right <= create.getBoundingClientRect().right && b.top >= create.getBoundingClientRect().top && b.bottom <= create.getBoundingClientRect().bottom,
                                wordInside: w.top >= create.getBoundingClientRect().top && w.bottom <= create.getBoundingClientRect().bottom,
                                where: b.right <= w.left + 0.5 ? 'before its word' : b.bottom <= w.top + 0.5 ? 'over its word' : 'on its word' };
                        })(),
                        settingsPicture: document.querySelector('.open-settings svg')!.getBoundingClientRect().width,
                        oneLine: create.getClientRects().length === 1 && create.scrollWidth <= create.clientWidth + 1,
                        sideways: document.documentElement.scrollWidth - innerWidth,
                        firstActivity: Math.min(...[...document.querySelectorAll('main a, main button')].filter((e) => !e.closest('.bar')).map((e) => e.getBoundingClientRect().top)),
                        // The bar's rows as the browser laid them out, and how tall each of the other parts is.
                        rows: getComputedStyle(bar).gridTemplateRows.split(' ').map(parseFloat),
                        heights: { back: tall('.to-section'), settings: tall('.open-settings'), title: tall('h1') },
                    };
                });
                expect(m.sideways, `no sideways scroll, ${at}`).toBeLessThanOrEqual(0);
                expect(m.oneLine, `"Create" on one line, ${at}`).toBe(true);
                // Its picture: before its word where the bar is one row; over its word on a phone, where the button is
                // then no wider than its word alone was, so the title has the room it had. The settings' picture is on
                // their button at every width: with the one word "Settings" beside it the button is narrower than the
                // words "Teaching settings" alone, which had room for no picture in a window up to 720 px wide.
                expect(m.picture, `Create's picture, ${at}`).toEqual(width > 700 ? { size: 28, inside: true, wordInside: true, where: 'before its word' } : { size: 20, inside: true, wordInside: true, where: 'over its word' });
                expect(m.settingsPicture, `the settings' picture, ${at}`).toBe(28);
                // Where the bar is one row, each of its buttons is one line: 44 px, none on two lines.
                if (width > 700) expect([m.heights.back, m.heights.settings], `the way back and the settings, each on one line, ${at}`).toEqual([44, 44]);
                // The way back: its section's picture before its name, the name inside the link with room after it, and
                // the link a target 44 px tall; the picture a little smaller on a phone, where it and the settings share
                // the first row. (A check that the link was "on one line" could not fail: a link laid out this way is
                // always one box, and its name is one word.)
                expect(m.backPicture, `the way back's picture, ${at}`).toEqual({ size: width > 700 ? 34 : 30, inside: true, beforeItsName: true, nameInside: true, tall: 44, nearItsEdge: true });
                // On the narrowest phone too the way back and the settings are one row of one line each, Notation's as well,
                // whose name is the longest (the words "Teaching settings" took two lines beside it, and 54 px).
                if (width === 320) expect(m.heights.settings, `the settings' button, ${at}`).toBe(44);
                expect(m.back.b - m.back.y, `the way back: a target 44 px tall, ${at}`).toBeGreaterThanOrEqual(44);
                expect(m.back.x, `the way back is inside the bar, ${at}`).toBeGreaterThanOrEqual(m.bar.x - 0.5);
                expect(m.create.b - m.create.y, `a target 44 px tall, ${at}`).toBeGreaterThanOrEqual(44);
                expect(m.create.x, `inside the bar, ${at}`).toBeGreaterThanOrEqual(m.bar.x - 0.5);
                expect(m.create.r, `inside the bar, ${at}`).toBeLessThanOrEqual(m.bar.r + 0.5);
                for (const [what, part] of [['the way back', m.back], ['the title', m.title], ['the settings', m.settings]] as const) {
                    expect(overlap(m.create, part), `clear of ${what}, ${at}`).toBe(false);
                    if (what !== 'the way back') expect(overlap(m.back, part), `the way back is clear of ${what}, ${at}`).toBe(false);
                }
                expect(overlap(m.title, m.settings), `the title is clear of the settings, ${at}`).toBe(false);
                // It takes no height: each row of the bar is as tall as the tallest of its other parts, so the bar is the
                // height it was without Create and a screen that fitted still fits. On a phone that is the title's row,
                // which is shorter than a button: Create reaches a little above and below it.
                const others = width > 700 ? [Math.max(m.heights.back, m.heights.settings, m.heights.title)] : [Math.max(m.heights.back, m.heights.settings), m.heights.title];
                expect(m.rows.length, `the bar's rows, ${at}`).toBe(others.length);
                m.rows.forEach((row, i) => expect(row, `row ${i + 1} of the bar is as tall as its other parts, ${at}`).toBeCloseTo(others[i], 0));
                expect(m.firstActivity - m.create.b, `clear of the first activity, ${at}`).toBeGreaterThanOrEqual(8);
                if (width > 700) {
                    // One row: the way back, Create, the title, the settings.
                    expect(m.create.x, `after the way back, ${at}`).toBeGreaterThanOrEqual(m.back.r);
                    expect(m.create.r, `before the title, ${at}`).toBeLessThanOrEqual(m.title.x);
                    expect(Math.abs((m.create.y + m.create.b) / 2 - (m.back.y + m.back.b) / 2), `level with the way back, ${at}`).toBeLessThanOrEqual(2);
                } else {
                    // Two rows: the way back and the settings, then the title with Create at its end.
                    expect(m.create.y, `under the first row, ${at}`).toBeGreaterThanOrEqual(Math.max(m.back.b, m.settings.b) - 0.5);
                    expect(m.create.y - m.settings.b, `a gap under the settings, ${at}`).toBeGreaterThanOrEqual(5.5);
                    expect(m.create.x, `after the title, ${at}`).toBeGreaterThanOrEqual(m.title.r);
                    expect(m.bar.r - m.create.r, `at the row's end, ${at}`).toBeLessThanOrEqual(1);
                    expect(m.title.y, `the title is level with it, ${at}`).toBeLessThan(m.create.b);
                    expect(m.title.b, `the title is level with it, ${at}`).toBeGreaterThan(m.create.y);
                }
            }
            // Pointed at, the way back is shown as Create beside it is: the same ground, which is not its ground at rest.
            await page.setViewportSize({ width: 1280, height: 720 });
            await settle(page);
            const ground = (sel: string) => page.locator(sel).evaluate((el) => getComputedStyle(el).backgroundColor);
            await page.mouse.move(640, 600);
            const atRest = await ground('.to-section');
            await page.locator('.to-section').hover();
            const pointedAt = await ground('.to-section');
            await page.locator('.to-create').hover();
            expect([pointedAt === atRest, pointedAt], `${name}: the way back, pointed at`).toEqual([false, await ground('.to-create')]);
        }
    });
});

