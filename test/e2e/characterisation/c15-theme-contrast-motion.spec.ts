// Row 15: the theme and the Motion button in the global bar. There is one theme (a mid-dark
// indigo, set by src/ui/tokens.css); the Dark/Light and Contrast buttons were removed on 2026-12-14
// at the owner's request, so what is tested is that nothing offers or applies another. Motion is
// a class on <body>.

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook, openApp } from '../support/app';
import { appReloaded, openSaved } from './c12-16-helpers';

const THEME_BG = '#2b2866';

const body = (page: Page) => page.locator('body');
const motionButton = (page: Page) => page.locator('#btn-toggle-reduced-motion');

/** The page background colour the theme's variables give (--bg on <html>). */
const themeBg = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
/** The theme classes on <html> (it carries others, e.g. pointer-mouse). */
const themeClasses = (page: Page) => page.evaluate(() =>
    ['dark-mode', 'light-mode'].filter((c) => document.documentElement.classList.contains(c)));
/** The Contrast and Motion classes on <body>. */
const bodyClasses = (page: Page) => page.evaluate(() =>
    ['reduced-motion'].filter((c) => document.body.classList.contains(c)));
const computed = (page: Page, selector: string, property: string) =>
    page.locator(selector).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

/** Whether the preview frames at two times are pixel for pixel the same. */
async function sameFrames(page: Page, a: number, b: number): Promise<boolean> {
    return (await hook(page, 'frameAtSize', a, 360)) === (await hook(page, 'frameAtSize', b, 360));
}

test.describe('@C15 theme', () => {
    test('there is one theme: a mid-dark indigo whatever the computer prefers or an old save says, and no button to change it', async ({ page }) => {
        for (const scheme of ['light', 'dark'] as const) {
            await page.emulateMedia({ colorScheme: scheme });
            await page.addInitScript(() => localStorage.setItem('wm-theme', 'light'));   // what an earlier version may have saved
            await openApp(page);
            expect(await themeClasses(page), scheme).toEqual([]);
            expect(await themeBg(page), scheme).toBe(THEME_BG);
            expect(await computed(page, 'body', 'background-color'), scheme).not.toBe('rgb(240, 248, 255)');
            await expect(page.locator('#btn-toggle-theme')).toHaveCount(0);
            await expect(page.locator('#btn-toggle-high-contrast')).toHaveCount(0);
        }
    });
});

test.describe('@C15 motion', () => {
    test('the button turns body.reduced-motion on and off: CSS animations and transitions take 0.001 s and CSS smooth scrolling stops', async ({ page }) => {
        await openApp(page);
        // Reduce animation (18 December): one fixed name that says what pressing it does, and its state in aria-pressed.
        await expect(motionButton(page)).toHaveAttribute('title', 'Reduce animation on this device (Resources too)');
        await expect(motionButton(page)).toHaveAccessibleName('Reduce animation');
        await expect(motionButton(page)).toHaveAttribute('aria-pressed', 'false');
        const normal = {
            view: await computed(page, '#upload-view', 'animation-duration'),
            transition: await computed(page, '#btn-global-load', 'transition-duration'),
            nav: await computed(page, '#symbol-nav-strip', 'scroll-behavior'),
            order: await computed(page, '#order-sequence-strip', 'scroll-behavior'),
        };
        expect(normal).toMatchObject({ view: '0.3s', nav: 'smooth', order: 'smooth' });
        expect(normal.transition).not.toBe('0.001s');

        await motionButton(page).click();
        expect(await bodyClasses(page)).toEqual(['reduced-motion']);
        expect({
            view: await computed(page, '#upload-view', 'animation-duration'),
            iterations: await computed(page, '#upload-view', 'animation-iteration-count'),
            transition: await computed(page, '#btn-global-load', 'transition-duration'),
            nav: await computed(page, '#symbol-nav-strip', 'scroll-behavior'),
            order: await computed(page, '#order-sequence-strip', 'scroll-behavior'),
        }).toEqual({ view: '0.001s', iterations: '1', transition: '0.001s', nav: 'auto', order: 'auto' });
        await expect(motionButton(page)).toHaveAttribute('aria-pressed', 'true');
        await expect(motionButton(page)).toHaveAccessibleName('Reduce animation');
        // The canvas, scripted scrolling and the choice kept after a reload: known-defects/project-undo-settings.spec.ts
        // (KD44 to KD46, fixed) and reduce-animation.spec.ts.

        await motionButton(page).click();
        expect(await bodyClasses(page)).toEqual([]);
        expect({
            view: await computed(page, '#upload-view', 'animation-duration'),
            transition: await computed(page, '#btn-global-load', 'transition-duration'),
            nav: await computed(page, '#symbol-nav-strip', 'scroll-behavior'),
            order: await computed(page, '#order-sequence-strip', 'scroll-behavior'),
        }).toEqual(normal);
    });

    test('with the computer asking for reduced motion, the conveyor\'s beat pulse holds still', async ({ page }) => {
        await openSaved(page, 'micro');
        // Tile 1 starts at 1.0 s; the beat pulse runs for its first 0.15 s.
        expect(await sameFrames(page, 1.02, 1.1), 'no pulse').toBe(true);
        await page.locator('#style-beat-pulse').check();
        expect(await sameFrames(page, 1.02, 1.1), 'pulse').toBe(false);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect(await sameFrames(page, 1.02, 1.1), 'pulse, reduced motion').toBe(true);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        expect(await sameFrames(page, 1.02, 1.1), 'pulse again').toBe(false);
    });
});
