// Row 15: the theme, Contrast and Motion buttons in the global bar
// (index.tsx 604-637) and what each changes on the page. The theme lives on
// <html> (dark-mode / light-mode) and in localStorage 'wm-theme', which a script
// in seesong/index.html's head applies before the first paint (its lines 24-33 when
// this was written); Contrast and Motion are classes on <body> (lines 818-895 then).

import type { Page } from '@playwright/test';
import { test, expect } from '../support/test';
import { hook, openApp } from '../support/app';
import { appReloaded, openSaved } from './c12-16-helpers';

const LIGHT_BG = '#f0f8ff';
const DARK_BG = '#15132f';

const body = (page: Page) => page.locator('body');
const themeButton = (page: Page) => page.locator('#btn-toggle-theme');
const contrastButton = (page: Page) => page.locator('#btn-toggle-high-contrast');
const motionButton = (page: Page) => page.locator('#btn-toggle-reduced-motion');

/** The page background colour the theme's variables give (--bg on <html>). */
const themeBg = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
const savedTheme = (page: Page) => page.evaluate(() => localStorage.getItem('wm-theme'));
/** The theme classes on <html> (it carries others, e.g. pointer-mouse). */
const themeClasses = (page: Page) => page.evaluate(() =>
    ['dark-mode', 'light-mode'].filter((c) => document.documentElement.classList.contains(c)));
/** The Contrast and Motion classes on <body>. */
const bodyClasses = (page: Page) => page.evaluate(() =>
    ['high-contrast', 'reduced-motion'].filter((c) => document.body.classList.contains(c)));
const computed = (page: Page, selector: string, property: string) =>
    page.locator(selector).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

/** Whether the preview frames at two times are pixel for pixel the same. */
async function sameFrames(page: Page, a: number, b: number): Promise<boolean> {
    return (await hook(page, 'frameAtSize', a, 360)) === (await hook(page, 'frameAtSize', b, 360));
}

test.describe('@C15 theme', () => {
    test('the button switches between light and dark, saves the choice, and a reload keeps it', async ({ page }) => {
        await openApp(page);
        // The browser reports a light preference, and nothing is saved yet.
        expect(await themeClasses(page)).toEqual([]);
        expect(await themeBg(page)).toBe(LIGHT_BG);
        expect(await savedTheme(page)).toBeNull();
        await expect(themeButton(page)).toHaveText('Dark');
        await expect(themeButton(page).locator('.ctl-label')).toHaveText('Dark');
        await expect(themeButton(page)).toHaveAttribute('title', 'Switch between light and dark theme');
        await expect(themeButton(page)).toHaveAccessibleName('Toggle dark mode');
        await expect(body(page)).toHaveCSS('color', 'rgb(27, 23, 64)');
        // Known defect: see known-defects/project-undo-settings.spec.ts (no state for screen readers).

        await themeButton(page).click();
        expect(await themeClasses(page)).toEqual(['dark-mode']);
        expect(await themeBg(page)).toBe(DARK_BG);
        expect(await savedTheme(page)).toBe('dark');
        // The label names the theme a click switches to.
        await expect(themeButton(page)).toHaveText('Light');
        await expect(themeButton(page).locator('.ctl-label')).toHaveText('Light');
        await expect(body(page)).toHaveCSS('color', 'rgb(239, 238, 255)');

        await page.reload();
        await appReloaded(page);
        expect(await themeClasses(page)).toEqual(['dark-mode']);
        expect(await themeBg(page)).toBe(DARK_BG);
        await expect(themeButton(page)).toHaveText('Light');

        await themeButton(page).click();
        expect(await themeClasses(page)).toEqual(['light-mode']);
        expect(await themeBg(page)).toBe(LIGHT_BG);
        expect(await savedTheme(page)).toBe('light');
        await expect(themeButton(page)).toHaveText('Dark');
        await page.reload();
        await appReloaded(page);
        expect(await themeClasses(page)).toEqual(['light-mode']);
        await expect(themeButton(page)).toHaveText('Dark');
    });

    test('with nothing saved, the computer\'s dark preference applies, and the button switches to light', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await openApp(page);
        expect(await themeClasses(page)).toEqual([]);
        expect(await themeBg(page)).toBe(DARK_BG);
        await expect(themeButton(page)).toHaveText('Light');

        await themeButton(page).click();
        expect(await themeClasses(page)).toEqual(['light-mode']);
        expect(await themeBg(page)).toBe(LIGHT_BG);
        expect(await savedTheme(page)).toBe('light');
        await expect(themeButton(page)).toHaveText('Dark');
    });
});

test.describe('@C15 high contrast', () => {
    test('the button turns body.high-contrast on and off: black page, white text, yellow and cyan buttons', async ({ page }) => {
        await openApp(page);
        await expect(contrastButton(page)).toHaveText('Contrast');
        await expect(contrastButton(page)).toHaveAttribute('title', 'Toggle high contrast colors');
        await expect(contrastButton(page)).toHaveAccessibleName('Toggle High Contrast Mode');
        const plainButton = await computed(page, '#btn-global-load', 'background-color');

        await contrastButton(page).click();
        expect(await bodyClasses(page)).toEqual(['high-contrast']);
        await expect(body(page)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        await expect(body(page)).toHaveCSS('background-image', 'none');
        await expect(body(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
        await expect(page.locator('#upload-view')).toHaveCSS('background-color', 'rgb(18, 18, 18)');
        await expect(page.locator('#progress-stepper')).toHaveCSS('background-color', 'rgb(18, 18, 18)');
        await expect(page.locator('#generate-button')).toHaveCSS('background-color', 'rgb(255, 255, 0)');
        await expect(page.locator('#btn-global-load')).toHaveCSS('background-color', 'rgb(0, 255, 255)');
        await expect(page.locator('#input-song-title')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        // The current step's dot turns yellow.
        await expect(page.locator('#progress-stepper .stepper-step.active .step-dot')).toHaveCSS('background-color', 'rgb(255, 255, 0)');
        // The label names what a click switches back to.
        await expect(contrastButton(page)).toHaveText('Normal');
        // Known defect: see known-defects/project-undo-settings.spec.ts (after a
        // click the words no longer hide at phone width).

        await contrastButton(page).click();
        expect(await bodyClasses(page)).toEqual([]);
        await expect(contrastButton(page)).toHaveText('Contrast');
        await expect(body(page)).toHaveCSS('background-color', 'rgb(240, 248, 255)');
        // The page ground is flat (no gradient) since the UI overhaul, so there is no
        // image to bring back here; the black page above has none either.
        await expect(body(page)).toHaveCSS('background-image', 'none');
        await expect(page.locator('#btn-global-load')).toHaveCSS('background-color', plainButton);
        // Known defect: see known-defects/project-undo-settings.spec.ts (not kept
        // after a reload; no state for screen readers).
    });

    test('Contrast, Motion and the theme are independent of each other', async ({ page }) => {
        await openApp(page);
        await themeButton(page).click();
        await contrastButton(page).click();
        await motionButton(page).click();
        expect(await themeClasses(page)).toEqual(['dark-mode']);
        expect(await bodyClasses(page)).toEqual(['high-contrast', 'reduced-motion']);
        // High contrast wins over the dark theme's colours.
        await expect(body(page)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        await contrastButton(page).click();
        expect(await bodyClasses(page)).toEqual(['reduced-motion']);
        expect(await themeClasses(page)).toEqual(['dark-mode']);
        await themeButton(page).click();
        expect(await bodyClasses(page)).toEqual(['reduced-motion']);
        expect(await themeClasses(page)).toEqual(['light-mode']);
    });
});

test.describe('@C15 motion', () => {
    test('the button turns body.reduced-motion on and off: CSS animations and transitions take 0.001 s and CSS smooth scrolling stops', async ({ page }) => {
        await openApp(page);
        await expect(motionButton(page)).toHaveAttribute('title', 'Toggle animations on/off');
        await expect(motionButton(page)).toHaveAccessibleName('Toggle Reduced Motion Mode');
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
        // Known defect: see known-defects/project-undo-settings.spec.ts (the
        // canvas and scripted scrolling still move; the label switches between
        // "Motion" and "Normal" with no state for screen readers; not kept after a reload).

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
