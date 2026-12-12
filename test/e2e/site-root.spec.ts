import { test, expect } from './support/test';
import { APP_PATH } from './support/app';

/**
 * The site's address and the app's (docs/delivery-plan.md, slice C). The app is served at
 * /seesong/. Until the start menu opens to visitors, the root page sends everyone on to
 * the app, keeping the query and the hash; the address /?menu stays on the root page, where
 * the start menu is built. The root page also still carries what a search result or a link
 * preview of the site's address reads, because it is what that address returns.
 */
/** A redirect on this page happens before it is drawn; a wait for one that never comes should end in seconds. */
const REDIRECT = { timeout: 5_000 };

test.describe('the site root and the app @routes', () => {
    test('/ opens the app', async ({ page }) => {
        await page.goto('/');
        await page.waitForURL('**/seesong/', REDIRECT);
        await expect(page.locator('#upload-view')).toBeVisible();
        expect(await page.evaluate(() => typeof (window as any).__seesong)).toBe('object');
    });

    test('/ keeps the query and the hash on the way to the app', async ({ page }) => {
        await page.goto('/?title=a%20song&x=1#where');
        await page.waitForURL('**/seesong/?title=a%20song&x=1#where', REDIRECT);
        await expect(page.locator('#upload-view')).toBeVisible();
    });

    test('/index.html is the root page too', async ({ page }) => {
        await page.goto('/index.html?x=1');
        await page.waitForURL('**/seesong/?x=1', REDIRECT);
        await expect(page.locator('#upload-view')).toBeVisible();
    });

    test('the app is at /seesong/ and stays there', async ({ page }) => {
        await page.goto(APP_PATH);
        await expect(page.locator('#upload-view')).toBeVisible();
        expect(new URL(page.url()).pathname).toBe('/seesong/');
    });

    test('/?menu stays on the root page and shows it', async ({ page }) => {
        await page.goto('/?menu');
        await expect(page.getByRole('heading', { name: 'See Song' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Open See Song' })).toHaveAttribute('href', 'seesong/');
        expect(new URL(page.url()).pathname).toBe('/');
        await expect(page.locator('#upload-view')).toHaveCount(0);
    });

    test('the menu flag is the parameter menu, not any that starts with it', async ({ page }) => {
        for (const [search, stays] of [['?menu=1', true], ['?a=1&menu', true], ['?menu&a=1', true], ['?menumania=1', false], ['?nomenu', false]] as const) {
            await page.goto(`/${search}`);
            if (stays) {
                await expect(page.getByRole('heading', { name: 'See Song' }), search).toBeVisible();
                expect(new URL(page.url()).pathname, search).toBe('/');
            } else {
                await page.waitForURL(`**/seesong/${search}`, REDIRECT);
            }
        }
    });

    // A redirect that leaves an entry in the history makes Back return to the root page, which sends the visitor
    // straight on again: they could never go back. (A redirect started while the page is still loading is made a
    // replacement by the browser however it is written; one started after it has loaded is not.)
    test('Back leaves the app for where the visitor came from, not for the redirect', async ({ page }) => {
        await page.goto('about:blank');
        await page.goto('/');
        await page.waitForURL('**/seesong/', REDIRECT);
        await page.goBack();
        expect(page.url()).toBe('about:blank');
    });

    test('with no script, the root page offers a link to the app', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        await page.goto('/');
        await expect(page.getByRole('link', { name: 'Open See Song' })).toHaveAttribute('href', 'seesong/');
        expect(new URL(page.url()).pathname).toBe('/');
        await context.close();
    });

    test('the root page still carries the site\'s ownership tag and its link-preview tags', async ({ request }) => {
        const html = await (await request.get('/')).text();
        const app = await (await request.get(APP_PATH)).text();
        const meta = (doc: string, attr: string, name: string) =>
            doc.match(new RegExp(`<meta[^>]*\\b${attr}="${name}"[^>]*\\bcontent="([^"]*)"`))?.[1];
        // The tag the site's owner verified with: only the root page's HTML is read for it, with no script run.
        expect(meta(html, 'name', 'business-profile-verification')).toBe('H0igKztBtbxpUsO3f1LsTsI0WHeQ0bq7xH-sKBMulUU');
        expect(html).toContain('<title>See Song — symbol karaoke maker</title>');
        for (const [attr, name] of [['name', 'description'], ['property', 'og:title'], ['property', 'og:description'], ['name', 'twitter:title']] as const) {
            expect(meta(html, attr, name), name).toBeTruthy();
            expect(meta(html, attr, name), `${name} is the app's`).toBe(meta(app, attr, name));
        }
        expect(meta(html, 'property', 'og:url')).toBe('https://www.seesong.co.uk/');
        expect(meta(app, 'property', 'og:url')).toBe('https://www.seesong.co.uk/seesong/');
    });
});
