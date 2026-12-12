import { test, expect, type Browser } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_PATH } from './support/app';

/**
 * The production build: built here exactly as `npm run build` builds it (into a
 * new temporary folder, so dist/ is left alone and runs side by side don't
 * share one), checked for test code, then served from disk and started. The
 * test hook must not exist in it.
 */
let outDir = '';
const ORIGIN = 'http://localhost:4174';

const TYPES: Record<string, string> = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
};

function filesUnder(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}

test.describe('production build @build', () => {
    test.describe.configure({ mode: 'serial' });

    test.beforeAll(() => {
        outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seesong-production-build-'));
        execFileSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'pipe' });
    });
    test.afterAll(() => fs.rmSync(outDir, { recursive: true, force: true }));

    test('has both pages, the site root and the app', () => {
        expect(fs.existsSync(path.join(outDir, 'index.html')), 'the site root page').toBe(true);
        expect(fs.existsSync(path.join(outDir, 'seesong', 'index.html')), 'the app page').toBe(true);
        // The root page is light: it loads no module of the app, only the shared tokens.
        const root = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
        expect(root).not.toMatch(/<script[^>]*type="module"/);
        expect(root).toMatch(/<link rel="stylesheet"[^>]*href="\/assets\/[\w.-]+\.css"/);
    });

    test('contains no test hook and no src/testing module', () => {
        const files = filesUnder(outDir);
        expect(files.length).toBeGreaterThan(0);
        for (const file of files) {
            const text = fs.readFileSync(file, 'latin1');
            for (const marker of ['__seesongTest', 'installTestHooks', 'forceExportPath', 'testing/hooks']) {
                expect(text.includes(marker), `${marker} in ${path.relative(outDir, file)}`).toBe(false);
            }
        }
        expect(files.some((f) => /hooks-[\w-]+\.js$/.test(f))).toBe(false);
    });

    /** A plain context that serves the build from disk under its own origin, and refuses every other origin. */
    async function servedContext(browser: Browser) {
        const context = await browser.newContext();
        const external: string[] = [];
        await context.route('**/*', async (route) => {
            const url = new URL(route.request().url());
            if (url.origin !== ORIGIN) { external.push(url.href); return route.abort('blockedbyclient'); }
            if (url.pathname.startsWith('/_vercel/')) return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
            // A static host answers a folder's address with its index.html.
            const requested = decodeURIComponent(url.pathname);
            const file = path.join(outDir, requested.endsWith('/') ? `${requested}index.html` : requested);
            if (!file.startsWith(outDir) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
            return route.fulfill({
                status: 200, body: fs.readFileSync(file),
                contentType: TYPES[path.extname(file)] || 'application/octet-stream',
            });
        });
        return { context, external };
    }

    test('starts, without the test hook', async ({ browser }) => {
        const { context, external } = await servedContext(browser);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.goto(`${ORIGIN}${APP_PATH}`);
        await page.waitForFunction(() => document.readyState === 'complete');
        await expect(page.locator('#upload-view')).toBeVisible();
        // init() ran: its DOM wiring makes the help button toggle the help panel.
        await page.locator('#btn-global-help').click();
        await expect(page.locator('#global-help-panel')).toBeVisible();
        expect(await page.evaluate(() => typeof (window as any).__seesong)).toBe('object');
        expect(await page.evaluate(() => typeof (window as any).__seesongTest)).toBe('undefined');
        expect(errors).toEqual([]);
        expect(external).toEqual([]);
        await context.close();
    });

    test('the site root sends visitors on to the app, keeping the query and the hash', async ({ browser }) => {
        const { context, external } = await servedContext(browser);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.goto(`${ORIGIN}/?x=1#where`);
        await page.waitForURL(`${ORIGIN}${APP_PATH}?x=1#where`, { timeout: 5_000 });
        await expect(page.locator('#upload-view')).toBeVisible();
        // /?menu is the one address that stays on the root page.
        await page.goto(`${ORIGIN}/?menu`);
        await expect(page.getByRole('heading', { name: 'See Song' })).toBeVisible();
        expect(errors).toEqual([]);
        expect(external).toEqual([]);
        await context.close();
    });
});
