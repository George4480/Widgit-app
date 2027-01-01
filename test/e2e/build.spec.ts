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
        expect(fs.existsSync(path.join(outDir, 'resource-creator', 'index.html')), 'the app page').toBe(true);
        expect(fs.existsSync(path.join(outDir, 'seesong', 'index.html')), 'the old address, which only forwards').toBe(true);
        expect(fs.readFileSync(path.join(outDir, 'seesong', 'index.html'), 'utf8'), 'the old address carries no app code').not.toMatch(/<script[^>]*\bsrc=/);
    });

    test('the Rhythm version is the same page and the same script as the app, not a second copy', () => {
        const app = fs.readFileSync(path.join(outDir, 'resource-creator', 'index.html'), 'utf8');
        const rhythm = fs.readFileSync(path.join(outDir, 'resource-creator-rhythm', 'index.html'), 'utf8');
        // The same page but for its own name and address in its head (the next test): four lines, and nothing else.
        const differing = (a: string, b: string) => { const x = a.split('\n'), y = b.split('\n'); return x.length === y.length ? x.flatMap((line, i) => (line === y[i] ? [] : [y[i].trim()])) : null; };
        expect(differing(app, rhythm), 'the version page is the app page, named as itself').toEqual([
            '<title>Rhythm: Create — See Song</title>',
            '<meta property="og:title" content="Rhythm: Create — See Song">',
            '<meta property="og:url" content="https://www.seesong.co.uk/resource-creator-rhythm/">',
            '<meta name="twitter:title" content="Rhythm: Create — See Song">',
        ]);
        const chunks = filesUnder(path.join(outDir, 'assets')).filter((f) => /resource-creator-[\w-]+\.js$/.test(f));
        expect(chunks, 'one app script, not two').toHaveLength(1);
        expect(app).not.toContain('__seesongTest');
        expect(fs.readFileSync(chunks[0], 'utf8')).not.toContain('__seesongTest');
        expect(fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')).toMatch(/<link rel="stylesheet"[^>]*href="\/assets\/[\w.-]+\.css"/);
    });

    test('every version\'s page is named as itself before any script runs: its section\'s Create in the tab and in a link\'s preview, at its own address', () => {
        const head = (file: string) => {
            const html = fs.readFileSync(path.join(outDir, file, 'index.html'), 'utf8');
            const one = (re: RegExp) => { const all = [...html.matchAll(re)]; expect(all, `${file}: ${re}`).toHaveLength(1); return all[0][1]; };
            return {
                title: one(/<title>([^<]*)<\/title>/g), og: one(/<meta property="og:title" content="([^"]*)">/g),
                twitter: one(/<meta name="twitter:title" content="([^"]*)">/g), url: one(/<meta property="og:url" content="([^"]*)">/g),
            };
        };
        const named = (title: string, file: string) => ({ title, og: title, twitter: title, url: `https://www.seesong.co.uk/${file}/` });
        expect(head('resource-creator')).toEqual(named('See Song — symbol karaoke maker', 'resource-creator'));
        for (const [id, section] of [['rhythm', 'Rhythm'], ['syllables', 'Rhythm'], ['pitch', 'Pitch'], ['handsigns', 'Pitch'], ['notation', 'Notation'], ['pitches', 'Pitch']]) {
            expect(head(`resource-creator-${id}`), id).toEqual(named(`${section}: Create — See Song`, `resource-creator-${id}`));
        }
    });

    test('the start menu is light: none of the app\'s code, and under 30 KB of script in all', () => {
        const root = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
        // Every script the root page runs: its inline scripts, the module it loads, and what that module preloads.
        const inline = [...root.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => Buffer.byteLength(m[1]));
        const files = [...root.matchAll(/<(?:script[^>]*\bsrc|link[^>]*rel="modulepreload"[^>]*\bhref)="([^"]+)"/g)].map((m) => m[1]);
        expect(files.length, 'the start menu loads its own script').toBeGreaterThan(0);
        for (const file of files) {
            expect(file, 'the app\'s code on the start menu').not.toMatch(/seesong|pdf|jspdf|jszip|html2canvas|purify|index\.es/i);
        }
        const bytes = [...inline, ...files.map((f) => fs.statSync(path.join(outDir, f)).size)].reduce((a, b) => a + b, 0);
        expect(bytes, 'bytes of script on the start menu').toBeLessThan(30_000);
        // And the app page is the heavy one, so the check above means something.
        const appBytes = filesUnder(path.join(outDir, 'assets')).filter((f) => /resource-creator-[\w-]+\.js$/.test(f)).reduce((n, f) => n + fs.statSync(f).size, 0);
        expect(appBytes, 'the app\'s own script').toBeGreaterThan(100_000);
    });

    test('the board maker is a file of its own, fetched only on a version of the app (Rhythm, Pitch): none of it in the app\'s entry or its page, and the cards are files too', () => {
        const assets = filesUnder(path.join(outDir, 'assets'));
        const maker = assets.filter((f) => /make-board-[\w-]+\.js$/.test(f));
        expect(maker, 'the board maker is a chunk of its own').toHaveLength(1);
        const entries = assets.filter((f) => /resource-creator-[\w-]+\.js$/.test(f));
        expect(entries.length, 'the app\'s entry').toBeGreaterThan(0);
        // Every script the app's page loads at once: its entry, and each file one of them imports by a plain import,
        // followed through. A file fetched by import() is not among them.
        const atOnce = new Set<string>();
        const follow = [...entries];
        while (follow.length > 0) {
            const file = follow.shift()!;
            if (atOnce.has(file)) continue;
            atOnce.add(file);
            for (const m of fs.readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*"\.\/([\w.-]+\.js)"/g)) follow.push(path.join(path.dirname(file), m[1]));
        }
        const read = (files: Iterable<string>) => [...files].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
        const firstText = read(atOnce), laterText = read(assets.filter((f) => /\.js$/.test(f) && !atOnce.has(f)));
        // What makes a board (the instruments, the tracks' names) is fetched only for it, with the maker.
        for (const marker of ['Wood block', 'my-board-full']) {
            expect(laterText.includes(marker), `${marker} in a file fetched later`).toBe(true);
            expect(firstText.includes(marker), `${marker} in a file the page loads at once`).toBe(false);
        }
        // The cards' own table is loaded at once, and has been since the lanes (#113): the app draws a tune's cards
        // in its video, on any page. This test said it was fetched only for the maker, and passed because it looked
        // in the entry's own file and not in the files the entry imports.
        for (const marker of ['ta ka di mi', 'Written note cards']) expect(firstText.includes(marker), `${marker} in a file the page loads at once`).toBe(true);
        for (const file of entries) {
            const text = fs.readFileSync(file, 'utf8');
            expect(text, 'the entry imports the board maker only dynamically').not.toMatch(/(?:from|import)\s*["']\.\/make-board/);
            expect(text, 'and it does import it').toMatch(/import\(\s*["']\.\/make-board-/);
        }
        for (const page of ['resource-creator/index.html', 'index.html']) expect(fs.readFileSync(path.join(outDir, page), 'utf8'), `${page} does not preload it`).not.toMatch(/(?:modulepreload|<script)[^>]*make-board/);
        // (The four fruits twice: the card, and the small copy of its earlier picture that a board saved with it is known by.)
        const cards = assets.filter((f) => /\.jpe?g$/.test(f)).map((f) => path.basename(f).replace(/-[\w-]{8}\.jpe?g$/, ''));
        expect(cards.sort(), 'each card is its own file, never copied into a script').toEqual(['avocado', 'avocado', 'avocado-bare', 'beet', 'beet', 'beet-bare', 'cherry', 'cherry', 'cherry-bare', 'do', 'do-high', 'fa', 'hand-do', 'hand-do-bare', 'hand-do-high', 'hand-do-high-bare', 'hand-fa', 'hand-fa-bare', 'hand-la', 'hand-la-bare', 'hand-mi', 'hand-mi-bare', 'hand-re', 'hand-re-bare', 'hand-sol', 'hand-sol-bare', 'hand-ti', 'hand-ti-bare', 'la', 'mi', 'pineapple', 'pineapple', 'pineapple-bare', 'pitch-a4', 'pitch-b4', 'pitch-c4', 'pitch-c5', 'pitch-d4', 'pitch-e4', 'pitch-f4', 'pitch-g4', 're', 'shh', 'shh-bare', 'sol', 'staff-a4', 'staff-a4-bare', 'staff-b4', 'staff-b4-bare', 'staff-c4', 'staff-c4-bare', 'staff-c5', 'staff-c5-bare', 'staff-d4', 'staff-d4-bare', 'staff-e4', 'staff-e4-bare', 'staff-f4', 'staff-f4-bare', 'staff-g4', 'staff-g4-bare', 'ta', 'ta-a', 'ta-a-a-a', 'ta-di', 'ta-di-mi', 'ta-ka-di', 'ta-ka-di-mi', 'ta-mi', 'ti']);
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

    test('the Ensemble page is a page of its own: none of the app\'s script, no test hook and no piece of the tests\', and it opens its example, the song', async ({ browser }) => {
        expect(fs.existsSync(path.join(outDir, 'ensemble', 'index.html')), 'the Ensemble page').toBe(true);
        const html = fs.readFileSync(path.join(outDir, 'ensemble', 'index.html'), 'utf8');
        // Every script the page runs: the module it loads and what that module preloads.
        const files = [...html.matchAll(/<(?:script[^>]*\bsrc|link[^>]*rel="modulepreload"[^>]*\bhref)="([^"]+)"/g)].map((m) => m[1]);
        expect(files.length, 'the Ensemble page loads its own script').toBeGreaterThan(0);
        // It reads a saved board and draws lanes: it has no use for the app's own script, a PDF reader or the board maker.
        for (const file of files) expect(file, 'the app\'s code on the Ensemble page').not.toMatch(/resource-creator|pdf|jspdf|jszip|html2canvas|purify|make-board/i);
        const bytes = files.map((f) => fs.statSync(path.join(outDir, f)).size).reduce((a, b) => a + b, 0);
        // What reads a saved board, with the project's readers, is fetched once the page stands, and is not among them. Nor is
        // what makes a file of a piece: the Export sheet, what writes a PDF, and what paints a video's frames one after another
        // and writes that file.
        expect(bytes, 'bytes of script on the Ensemble page').toBeLessThan(280_000);
        // Each is known by words of its own that the build keeps. A script's name would not do: the bundler gives one that two
        // pages share the name of any module in it (what paints a video was "render", and with the printed pages is "paper").
        const scripts = fs.readdirSync(path.join(outDir, 'assets')).filter((f) => f.endsWith('.js'));
        for (const [what, words] of [['the Export sheet', 'ens-export-who'], ['what writes a PDF of a piece', '%PDF-1.4'], ['what makes a video', 'FastRenderCancelled']]) {
            const its = scripts.filter((f) => fs.readFileSync(path.join(outDir, 'assets', f), 'utf8').includes(words));
            expect(its, `${what}, in one script`).toHaveLength(1);
            expect(files.filter((f) => f.endsWith(`/${its[0]}`)), `${what}, among what the page starts with`).toEqual([]);
        }
        expect(fs.readdirSync(path.join(outDir, 'assets')).filter((f) => /^read-board-.*\.js$/.test(f)), 'the reader of saved boards, a script of its own').toHaveLength(1);
        // The piece the tests are run on is put under the Example tile by the test hook alone: with the hook gone, so is the piece.
        const script = files.map((f) => fs.readFileSync(path.join(outDir, f), 'utf8')).join('\n');
        expect(script, 'the song is in the page').toContain('Mama don\'t allow');
        for (const of of ['a drum that repeats', 'Drum pattern', 'Two bells']) expect(script.includes(of), `the tests\' piece ("${of}") in the built page`).toBe(false);

        const { context, external } = await servedContext(browser);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.goto(`${ORIGIN}/ensemble/`);
        await expect(page.getByRole('heading', { level: 1, name: 'Ensemble' })).toBeVisible();
        await page.getByRole('button', { name: 'Example: see a song for several groups' }).click();
        await expect(page.locator('.ens-head-name')).toHaveText(['Melody', 'Notes', 'Chords', 'Claps', 'Stamps']);
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Mama don\'t allow');
        await page.getByRole('button', { name: 'Next beat' }).click();
        await expect(page.locator('#ens-beat')).toHaveText('Beat 1 of 64');
        expect(await page.evaluate(() => typeof (window as any).__seesongTest)).toBe('undefined');
        expect(errors).toEqual([]);
        expect(external).toEqual([]);
        await context.close();
    });

    test('the site root is the start menu, and its See Song choice leads to the app', async ({ browser }) => {
        const { context, external } = await servedContext(browser);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.goto(`${ORIGIN}/?x=1#where`);
        await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Rhythm', exact: true })).toBeVisible();
        expect(new URL(page.url()).pathname).toBe('/');
        await page.getByRole('link', { name: 'See Song', exact: true }).click();
        await page.waitForURL(`${ORIGIN}${APP_PATH}`, { timeout: 5_000 });
        await expect(page.locator('#upload-view')).toBeVisible();
        expect(errors).toEqual([]);
        expect(external).toEqual([]);
        await context.close();
    });
});
