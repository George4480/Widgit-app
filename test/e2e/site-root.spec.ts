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
    test('/ opens the app @smoke', async ({ page }) => {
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
        await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'See Song', exact: true })).toHaveAttribute('href', '/seesong/');
        expect(new URL(page.url()).pathname).toBe('/');
        await expect(page.locator('#upload-view')).toHaveCount(0);
    });

    test('the redirect cannot loop where a host answers every address with the root page', async ({ page }) => {
        // A catch-all rewrite (the usual single-page-app setting) serves the root page at /x/y/ and at anything below it.
        // A relative target would go from /x/y/ to /x/y/seesong/, which is answered the same way, and on for ever.
        const rootPage = await (await page.request.get('/')).text();
        await page.route('**/x/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: rootPage }));
        await page.goto('/x/y/', { timeout: 10_000 });   // a loop never finishes loading: fail in seconds, not at the test's limit
        await page.waitForURL('**/seesong/', REDIRECT);
        expect(new URL(page.url()).pathname).toBe('/seesong/');
        await expect(page.locator('#upload-view')).toBeVisible();
    });

    test('the menu flag is the query parameter menu, however it is written, and nothing else', async ({ page }) => {
        const stays = ['?menu', '?menu=1', '?menu=', '?a=1&menu', '?menu&a=1', '?&menu'];
        const goesOn = ['?menumania=1', '?nomenu', '?MENU', '?x=menu', '?a=b?menu', '?a=1&menus=1'];
        for (const search of stays) {
            await page.goto(`/${search}`);
            await expect(page.locator('h1:visible'), search).toBeVisible();
            expect(new URL(page.url()).pathname, search).toBe('/');
        }
        for (const search of goesOn) {
            await page.goto(`/${search}`);
            await page.waitForURL(`**/seesong/${search}`, REDIRECT);
        }
    });

    // A redirect that leaves an entry in the history makes Back return to the root page, which sends the visitor
    // straight on again: they could never go back. (A redirect started while the page is still loading is made a
    // replacement by the browser however it is written; one started after it has loaded is not.)
    test('Back leaves the app for where the visitor came from, not for the redirect @smoke', async ({ page }) => {
        await page.goto('about:blank');
        await page.goto('/');
        await page.waitForURL('**/seesong/', REDIRECT);
        await page.goBack();
        expect(page.url()).toBe('about:blank');
    });

    test('with no script, the root page says what See Song is and offers a link to the app', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        await page.goto('/');
        await expect(page.getByRole('link', { name: 'Open See Song' })).toHaveAttribute('href', '/seesong/');
        // (Playwright's text lookups skip <noscript>, so the words are read from the page's text.)
        expect(await page.evaluate(() => document.body.innerText)).toContain('turns symbol songboards into audio-synced karaoke videos');
        expect(new URL(page.url()).pathname).toBe('/');
        await context.close();
    });

    test('the root page carries every tag a search result or a link preview reads, the app\'s own, and the ownership tag', async ({ request }) => {
        const html = await (await request.get('/')).text();
        const app = await (await request.get(APP_PATH)).text();
        const metas = (doc: string) => new Map(
            [...doc.matchAll(/<meta\s+(name|property)="([^"]+)"\s+content="([^"]*)"\s*\/?>/g)].map((m) => [m[2], m[3]] as const));
        const root = metas(html);
        const theirs = metas(app);
        // Two differ on purpose: each page names itself, and the app disables zoom where the root page must not.
        for (const own of ['og:url', 'viewport']) { root.delete(own); theirs.delete(own); }
        // The ownership tag the site was verified with: only the root page's HTML is read for it, with no script run.
        const ownership = 'business-profile-verification';
        expect(root.get(ownership), 'the ownership tag').toBeTruthy();
        expect(root.get(ownership), 'is the one the app page carries').toBe(theirs.get(ownership));
        // Everything else the app page says about itself, the root page says too, word for word.
        expect(Object.fromEntries(root)).toEqual(Object.fromEntries(theirs));
        for (const needed of ['description', 'theme-color', 'og:type', 'og:site_name', 'og:title', 'og:description', 'twitter:card', 'twitter:title', 'twitter:description']) {
            expect(root.get(needed), needed).toBeTruthy();
        }
        expect(html).toContain('<title>See Song — symbol karaoke maker</title>');
        const url = (doc: string) => doc.match(/<meta property="og:url" content="([^"]*)"/)?.[1];
        expect(url(html)).toBe('https://www.seesong.co.uk/');
        expect(url(app)).toBe('https://www.seesong.co.uk/seesong/');
        // The root page must stay zoomable.
        expect(html).toMatch(/<meta name="viewport" content="[^"]*">/);
        expect(html).not.toMatch(/user-scalable=no|maximum-scale/);
    });
});
