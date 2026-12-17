// Rows 3, 11 and 14: a full-screen overlay holds the page behind it still.
//
// On a phone the app is one long page, and the layers that cover it (the video
// import's "Analysing video…" screen and its two pickers, a render's progress screen,
// and the app's own confirmations) used to let a swipe through: the page scrolled
// underneath, and a pull-down at the top could reload it, taking an import with it.
//
// Headless Chromium has no pull-to-refresh to watch, so these tests check what causes
// it, on a 390 x 800 window with a finger (touch events sent through the DevTools
// protocol, as a phone sends them):
//  - while an overlay is up, nothing at the backdrop moves the page: not a wheel, not
//    a finger, in either direction, and not a finger that runs on past the end of a dialog;
//  - a dialog still scrolls its own contents;
//  - the page is let go again, where it was, once the overlay closes.
// The page is first put 300 px down (a script can still do that), so that a move in
// either direction would show.

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook, openApp } from '../support/app';
import { confirmModal } from './c06-09-helpers';
import { renderUnderWay, resultReady } from './c10-11-helpers';
import { openSaved } from './c12-16-helpers';
import { importVideo, sheetVideo } from './upload-define-helpers';

/** A phone-sized window with a finger: the layout that scrolls as one long page. */
async function phone(page: Page) {
    await page.setViewportSize({ width: 390, height: 800 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    return {
        /** A finger down at (x, y) and dragged dy px (up is negative, which would scroll the page down), then lifted. */
        async swipe(x: number, y: number, dy: number) {
            const steps = 14;
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
            for (let i = 1; i <= steps; i++) {
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / steps }] });
                await page.waitForTimeout(16);
            }
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await page.waitForTimeout(450); // a fling carries on for a moment after the finger lifts
        },
    };
}
type Finger = Awaited<ReturnType<typeof phone>>;

const pageTop = (page: Page) => page.evaluate(() => Math.round(document.scrollingElement!.scrollTop));
const locked = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('overlay-open'));

/** Put the page 300 px down, from a script (which an overlay doesn't stop). */
async function pageAt300(page: Page) {
    const spare = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(spare, 'the page must be longer than the window, or holding it still proves nothing').toBeGreaterThan(600);
    await page.evaluate(() => window.scrollTo(0, 300));
    expect(await pageTop(page)).toBe(300);
}

/** Every way to move the page: a wheel or a finger at (x, y), up or down, or the keys that scroll it. None may. */
async function expectHeld(page: Page, finger: Finger, x: number, y: number) {
    await pageAt300(page);
    await page.mouse.move(x, y);
    const moves: [string, () => Promise<unknown>][] = [
        ['wheel down', () => page.mouse.wheel(0, 400)],
        ['wheel up', () => page.mouse.wheel(0, -400)],
        ['a finger moving up', () => finger.swipe(x, y, -300)],
        // At the top of a page this is the pull that reloads it; down the page it scrolls it back.
        ['a finger moving down', () => finger.swipe(x, y, 300)],
        ['the End key', () => page.keyboard.press('End')],
        ['the Page Down key', () => page.keyboard.press('PageDown')],
    ];
    for (const [what, move] of moves) {
        await move();
        await page.waitForTimeout(250);
        expect(await pageTop(page), `${what} moved the page`).toBe(300);
    }
}

/** The same moves with nothing up: the page goes where it is sent. This is what makes "held" mean something. */
async function expectFree(page: Page) {
    expect(await locked(page)).toBe(false);
    await pageAt300(page);
    await page.mouse.move(195, 400);
    // A wheel and the End key both scroll smoothly. Wait for the page to arrive, not for it to look still: on a busy
    // machine a smooth scroll can pause for a frame on its way, and two equal readings then are not the end. The End
    // key's scroll ends at the bottom, so arriving there is also the end of all movement before the next step.
    await page.mouse.wheel(0, 400);
    await expect.poll(() => pageTop(page), { message: 'a wheel scrolls the page' }).toBeGreaterThan(300);
    await page.keyboard.press('End');
    await expect.poll(() => fromBottom(page), { message: 'the End key scrolls it to the bottom' }).toBeLessThanOrEqual(1);
    expect(await pageTop(page)).toBeGreaterThan(700);
}
/** How far the page is from its bottom, in pixels. */
const fromBottom = (page: Page) => page.evaluate(() => {
    const e = document.scrollingElement!;
    return Math.round(e.scrollHeight - e.clientHeight - e.scrollTop);
});

/** A cancelable touchmove on the element, as a finger sends it: was its default cancelled? */
const dragIsCancelled = (page: Page, selector: string) => page.evaluate((sel) => {
    const target = document.querySelector(sel)!;
    const touch = new Touch({ identifier: 1, target, clientX: 100, clientY: 100 });
    const event = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [touch], targetTouches: [touch], changedTouches: [touch] });
    target.dispatchEvent(event);
    return event.defaultPrevented;
}, selector);

const show = (page: Page, id: string) => page.evaluate((i) => { document.getElementById(i)!.style.display = 'flex'; }, id);
const hide = (page: Page, id: string) => page.evaluate((i) => { document.getElementById(i)!.style.display = 'none'; }, id);

test.describe('@C03 overlays hold the page still: video import', () => {
    test('a real import: held while it analyses and while the picker is open, free once the picker is closed', async ({ page }) => {
        const video = await sheetVideo(page, 'micro'); // made on the usual desktop window
        const finger = await phone(page);
        await openApp(page);
        // Each time "Analysing video…" is shown or hidden, was the page held? (This watcher is made
        // after the app's own, so it runs after the lock has been brought up to date.)
        await page.evaluate(() => {
            const log: [string, boolean][] = ((window as any).__lockLog = []);
            const overlay = document.getElementById('video-processing-overlay')!;
            new MutationObserver(() => log.push([overlay.style.display, document.documentElement.classList.contains('overlay-open')]))
                .observe(overlay, { attributes: true, attributeFilter: ['style'] });
        });
        expect(await locked(page)).toBe(false);

        if ((await importVideo(page, video)) === 'fullpage') await page.locator('#btn-fullpage-manual').click();
        const picker = page.locator('#video-picker-overlay');
        await expect(picker).toBeVisible();

        const log: [string, boolean][] = await page.evaluate(() => (window as any).__lockLog);
        expect(log.map(([display]) => display), 'shown, then hidden').toEqual(['flex', 'none']);
        // Held the whole time, including the moment "Analysing video…" hands over to the picker.
        expect(log.map(([, held]) => held)).toEqual([true, true]);
        expect(await locked(page)).toBe(true);

        // The dim strip above the dialog.
        const dialog = picker.locator('.warning-modal-content');
        const box = (await dialog.boundingBox())!;
        expect(box.y, 'there is a backdrop strip above the dialog to touch').toBeGreaterThan(20);
        await expectHeld(page, finger, 195, Math.floor(box.y / 2));

        // The dialog is taller than the screen here, so it scrolls. A finger inside it moves it, not the page ...
        // (The fingers go down the dialog's side padding: the crop area in the middle takes touches for
        // dragging its box, by design.)
        const dialogTop = () => dialog.evaluate((d) => Math.round(d.scrollTop));
        expect(await dialog.evaluate((d) => d.scrollHeight - d.clientHeight), 'the picker is taller than its window').toBeGreaterThan(100);
        const side = Math.round(box.x + 10), middle = Math.round(box.y + box.height / 2);
        await finger.swipe(side, middle, -250);
        expect(await dialogTop(), 'a finger inside the dialog scrolls it').toBeGreaterThan(100);
        expect(await pageTop(page), 'and leaves the page').toBe(300);
        // ... a finger that runs on past its end stops there ...
        await dialog.evaluate((d) => { d.scrollTop = d.scrollHeight; });
        await finger.swipe(side, middle, -300);
        await page.mouse.move(195, middle);
        await page.mouse.wheel(0, 400);
        await page.waitForTimeout(250);
        expect(await pageTop(page), 'past the dialog\'s end').toBe(300);
        // ... and so does one pulling down at its top, which is where a reload starts.
        await dialog.evaluate((d) => { d.scrollTop = 0; });
        await finger.swipe(side, middle, 300);
        await page.mouse.wheel(0, -400);
        await page.waitForTimeout(250);
        expect(await dialogTop()).toBe(0);
        expect(await pageTop(page), 'past the dialog\'s top').toBe(300);

        await page.locator('#btn-video-cancel').click();
        await expect(picker).toBeHidden();
        await expectFree(page);
    });

    test('the full-board picker and "Analysing video…" hold the page too, and the page keeps its place', async ({ page }) => {
        const finger = await phone(page);
        await openApp(page);
        await expectFree(page);
        for (const id of ['video-processing-overlay', 'fullpage-picker-overlay']) {
            await pageAt300(page);
            await show(page, id); // as handleVideoImport and openVideoPicker do
            expect(await locked(page), id).toBe(true);
            await expectHeld(page, finger, 195, 20);
            await hide(page, id);
            // Let go again, and the page is where it was left.
            expect(await locked(page), id).toBe(false);
            expect(await pageTop(page), id).toBe(300);
        }
        await expectFree(page);
    });

    test('the pull-to-refresh switch is on the page itself, not only on <body>, and the overlays contain their drags', async ({ page }) => {
        await openApp(page);
        const read = () => page.evaluate(() => {
            const css = (el: Element) => getComputedStyle(el);
            const overlay = (id: string) => css(document.getElementById(id)!);
            return {
                html: css(document.documentElement).overscrollBehaviorY,
                body: css(document.body).overscrollBehaviorY,
                overlays: ['video-processing-overlay', 'rendering-overlay', 'fullpage-picker-overlay', 'video-picker-overlay']
                    .map((id) => `${overlay(id).overscrollBehaviorY}/${overlay(id).touchAction}`),
                dialog: css(document.querySelector('#video-picker-overlay .warning-modal-content')!).overscrollBehaviorY,
            };
        });
        const held = { html: 'none', body: 'none', overlays: Array(4).fill('contain/none'), dialog: 'contain' };
        expect(await read()).toEqual(held);
        // Still so while one is open: the page scrolls through <html> then, and <body>'s value would no longer count.
        await show(page, 'video-picker-overlay');
        expect(await read()).toEqual(held);
    });

    test('a drag that starts on a backdrop is cancelled; one inside a dialog, or with nothing open, is not', async ({ page }) => {
        await phone(page);
        await openApp(page);
        // Nothing open: the page's own touches are left to the browser.
        expect(await dragIsCancelled(page, '#upload-view')).toBe(false);
        await show(page, 'fullpage-picker-overlay');
        expect(await dragIsCancelled(page, '#fullpage-picker-overlay'), 'on the backdrop').toBe(true);
        expect(await dragIsCancelled(page, '#fullpage-picker-overlay .warning-modal-content'), 'inside the dialog').toBe(false);
        expect(await dragIsCancelled(page, '#fullpage-picker-overlay .warning-modal-title'), 'on text in the dialog').toBe(false);
        await hide(page, 'fullpage-picker-overlay');
        await show(page, 'video-processing-overlay');
        expect(await dragIsCancelled(page, '#video-processing-overlay .loader'), 'on the progress screen').toBe(true);
        await hide(page, 'video-processing-overlay');
        expect(await dragIsCancelled(page, '#upload-view'), 'closed again').toBe(false);
    });
});

test.describe('@C11 overlays hold the page still: a render in progress', () => {
    test('the render screen holds the page while the video is made, and lets go when it is cancelled', async ({ page }) => {
        await openSaved(page, 'micro');
        await resultReady(page);
        await hook(page, 'forceExportPath', 'realtime'); // 8 s of wall-clock time to probe in
        const finger = await phone(page);
        await page.locator('#download-full-mix').click();
        await renderUnderWay(page, 10);
        expect(await locked(page)).toBe(true);
        await expectHeld(page, finger, 195, 400);

        await page.locator('#btn-cancel-render').click();
        await expect(page.locator('#rendering-overlay')).toBeHidden();
        await expectFree(page);
    });
});

test.describe('@C14 overlays hold the page still: the app\'s own confirmations', () => {
    test('a confirmation holds the page, and Cancel lets it go', async ({ page }) => {
        await openSaved(page, 'micro');
        const finger = await phone(page);
        await page.locator('#reset-button').click();
        const modal = confirmModal(page);
        await expect(modal.overlay).toBeVisible();
        expect(await locked(page)).toBe(true);
        await expectHeld(page, finger, 195, 30);

        await modal.button('Cancel').click();
        await expect(modal.overlay).toHaveCount(0);
        await expectFree(page);
    });
});
