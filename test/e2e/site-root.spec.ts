import { test, expect } from './support/test';
import { APP_PATH } from './support/app';

/**
 * The site's address and the app's (docs/delivery-plan.md, slices C and F). The site opens on the start menu: the root
 * page shows four choices and sends nobody anywhere. The app is at /resource-creator/, one choice away. The address /?menu is the
 * name the menu had while it was hidden, and still shows the same page. The root page also carries what a search result
 * or a link preview of the site's address reads, because it is what that address returns.
 */
const FOUR = ['Rhythm', 'Notation', 'Pitch', 'See Song'];

test.describe('the site root and the app @routes', () => {
    test('/ opens the start menu: four choices, in the owner\'s order, and the app is not loaded @smoke', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
        const names = await page.locator('#view-menu a.door').evaluateAll((links) => links.map((a) => document.getElementById(a.getAttribute('aria-labelledby') ?? '')?.textContent?.trim()));
        expect(names).toEqual(FOUR);
        expect(new URL(page.url()).pathname).toBe('/');
        await expect(page.locator('#upload-view')).toHaveCount(0);
    });

    test('/ keeps its query and its hash, and a hash that names an area shows that area', async ({ page }) => {
        await page.goto('/?title=a%20song&x=1#notation');
        await expect(page.locator('#view-notation h1')).toBeVisible();
        expect(new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash).toBe('/?title=a%20song&x=1#notation');
    });

    test('/index.html is the root page too', async ({ page }) => {
        await page.goto('/index.html?x=1');
        await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
    });

    test('the app is at /resource-creator/ and stays there', async ({ page }) => {
        await page.goto(APP_PATH);
        await expect(page.locator('#upload-view')).toBeVisible();
        expect(new URL(page.url()).pathname).toBe('/resource-creator/');
    });

    test('/?menu, the menu\'s old address, shows the same page, and so does every other query', async ({ page }) => {
        for (const search of ['?menu', '?menu=1', '?a=1&menu', '?menumania=1', '?nomenu', '?MENU', '?x=menu']) {
            await page.goto(`/${search}`);
            await expect(page.getByRole('heading', { name: 'What would you like to do?' }), search).toBeVisible();
            expect(new URL(page.url()).pathname, search).toBe('/');
            await expect(page.locator('#upload-view'), search).toHaveCount(0);
        }
    });

    test('See Song is one choice away, and Back from the app returns to the menu @smoke', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('link', { name: 'See Song', exact: true }).click();
        await page.waitForURL('**/resource-creator/');
        await expect(page.locator('#upload-view')).toBeVisible();
        await page.goBack();
        await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
        expect(new URL(page.url()).pathname).toBe('/');
    });

    test('nothing on the root page sends a visitor anywhere, even where a host answers every address with it', async ({ page }) => {
        // A catch-all rewrite (the usual single-page-app setting) serves the root page at /x/y/. With no redirect there is nothing to loop.
        const rootPage = await (await page.request.get('/')).text();
        await page.route('**/x/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: rootPage }));
        await page.goto('/x/y/', { timeout: 10_000 });
        await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
        expect(new URL(page.url()).pathname).toBe('/x/y/');
    });

    test('with no script, the root page says what See Song is and offers a link to the app', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        await page.goto('/');
        await expect(page.getByRole('link', { name: 'Open See Song' })).toHaveAttribute('href', '/resource-creator/');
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
        expect(url(app)).toBe('https://www.seesong.co.uk/resource-creator/');
        // The root page must stay zoomable.
        expect(html).toMatch(/<meta name="viewport" content="[^"]*">/);
        expect(html).not.toMatch(/user-scalable=no|maximum-scale/);
    });
});
