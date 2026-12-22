// What the app asks of the network, traced on the production build: every page of the site walked, a board of cards
// made into a video, and a whole See Song job with a board and two recordings brought in from disk and carried through
// to its videos, its project file and its package. Every request any of it makes is recorded and judged.
//
// The build is made here as `npm run build` makes it and served from disk, as build.spec.ts serves it; nothing is
// driven through the test hook, which the build does not have. A request to any other address is refused and counted.
// The files brought in are the generated fixtures (test/fixtures/generate.mjs) under names made for this test, so a
// name or a run of bytes that turned up in a request could have come from nowhere else.
//
// What this does not show is in docs/network-trace.md: one browser, these paths, and a build served from this machine,
// where the host's own page-view script is answered with nothing. What the live site sends to its host is not seen here.

import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { captureDownload } from './support/app';
import { FIXTURES_OUT } from './support/fixtures';

const ORIGIN = 'http://localhost:4175';
let outDir = '';

const TYPES: Record<string, string> = {
    '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

/** One request as it left a page. */
interface Asked { readonly url: string; readonly method: string; readonly kind: string; readonly body: Buffer | null; readonly from: string }
interface Trace {
    readonly context: BrowserContext;
    /** Every request, in order. */
    readonly asked: Asked[];
    /** Sockets opened, and errors thrown in a page. */
    readonly sockets: string[];
    readonly errors: string[];
    page(): Promise<Page>;
}

/** A context that serves the build from disk under its own address, records every request, and refuses every other address. */
async function traced(browser: Browser): Promise<Trace> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const asked: Asked[] = [], sockets: string[] = [], errors: string[] = [];
    await context.route('**/*', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        asked.push({ url: url.href, method: request.method(), kind: request.resourceType(), body: request.postDataBuffer(), from: request.frame()?.url() ?? '' });
        if (url.origin !== ORIGIN) return route.abort('blockedbyclient');
        // The host's page-view script lives at the site's own address on the live site. There is none on this machine:
        // it is answered with an empty script, so nothing here can be said about what that script sends.
        if (url.pathname.startsWith('/_vercel/')) return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
        const requested = decodeURIComponent(url.pathname);
        const file = path.join(outDir, requested.endsWith('/') ? `${requested}index.html` : requested);
        if (!file.startsWith(outDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    });
    return {
        context, asked, sockets, errors,
        async page() {
            const page = await context.newPage();
            page.on('websocket', (ws) => sockets.push(ws.url()));
            page.on('pageerror', (e) => errors.push(String(e)));
            return page;
        },
    };
}

/** Requests that went, or tried to go, anywhere but the build's own address. `blob:` and `data:` addresses never leave the browser. */
const elsewhere = (t: Trace) => t.asked.filter((r) => /^https?:/.test(r.url) && new URL(r.url).origin !== ORIGIN).map((r) => r.url);
/** Requests that carried something: a body, or a method that sends one. */
const carrying = (t: Trace) => t.asked.filter((r) => /^https?:/.test(r.url) && (r.method !== 'GET' || (r.body?.length ?? 0) > 0)).map((r) => `${r.method} ${r.url} ${r.body?.length ?? 0} bytes`);
/** The paths asked of the host's own corner of the site (the page-view script). */
const ofTheHost = (t: Trace) => [...new Set(t.asked.filter((r) => /^https?:/.test(r.url) && new URL(r.url).pathname.startsWith('/_vercel/')).map((r) => new URL(r.url).pathname))].sort();
/** The hosts asked for anything. */
const hosts = (t: Trace) => [...new Set(t.asked.filter((r) => /^https?:/.test(r.url)).map((r) => new URL(r.url).host))].sort();

/** Whether any request names `word`, in its address, its query or its body, as written or as an address would write it. */
function naming(t: Trace, word: string): string[] {
    const forms = [...new Set([word, encodeURIComponent(word), word.replace(/ /g, '+'), word.replace(/ /g, '_')])].map((w) => w.toLowerCase());
    return t.asked.filter((r) => {
        const text = `${r.url}\n${r.body ? r.body.toString('latin1') : ''}`.toLowerCase();
        return forms.some((f) => text.includes(f));
    }).map((r) => `${r.method} ${r.url}`);
}
/** Whether any request's body holds a run of a file's own bytes: sixty-four of them, from three places in the file. */
function holding(t: Trace, file: Buffer): string[] {
    const needles = [0.25, 0.5, 0.75].map((at) => file.subarray(Math.floor(file.length * at), Math.floor(file.length * at) + 64));
    return t.asked.filter((r) => r.body && needles.some((n) => r.body!.includes(n))).map((r) => `${r.method} ${r.url}`);
}

/** What the whole trace must be: the site asked for its own files, nothing carried, nothing opened, nothing thrown. */
function expectOnlyTheSite(t: Trace, what: string): void {
    expect(elsewhere(t), `${what}: a request to another address`).toEqual([]);
    expect(carrying(t), `${what}: a request that carries something`).toEqual([]);
    expect(t.sockets, `${what}: a socket`).toEqual([]);
    expect(t.context.serviceWorkers().map((w) => w.url()), `${what}: a service worker`).toEqual([]);
    expect(hosts(t), `${what}: the hosts asked`).toEqual([new URL(ORIGIN).host]);
    // The one thing asked of the host: its page-view script, at the site's own address.
    for (const p of ofTheHost(t)) expect(p, `${what}: asked of the host`).toBe('/_vercel/insights/script.js');
    expect(t.errors, `${what}: an error in a page`).toEqual([]);
}

/**
 * A trace for the test's report: how many requests, of which kinds and to where, and then every request, with its host,
 * its path, its method and the bytes it carried. With TRACE_OUT set to a folder, the same is written there as a file.
 */
function record(t: Trace, name: string) {
    const web = t.asked.filter((r) => /^https?:/.test(r.url));
    const kinds: Record<string, number> = {};
    for (const r of web) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
    const every = web.map((r) => { const u = new URL(r.url); return { host: u.host, path: u.pathname + u.search, method: r.method, kind: r.kind, bytes: r.body?.length ?? 0 }; });
    const body = JSON.stringify({ requests: web.length, hosts: hosts(t), kinds, ofTheHost: ofTheHost(t), carrying: carrying(t), elsewhere: elsewhere(t), sockets: t.sockets, every }, null, 1);
    if (process.env.TRACE_OUT) fs.writeFileSync(path.join(process.env.TRACE_OUT, `${name}.json`), body);
    return { body, contentType: 'application/json' };
}

const fixture = (rel: string) => fs.readFileSync(path.join(FIXTURES_OUT, rel));
/** The mark every made-up name here carries, and the song's made-up title. */
const MARK = 'zq7f3a';
const TITLE = `${MARK} Harvest Song`;
/** The package the See Song job saves, for the test after it to open again. */
let savedPackage: Buffer | null = null;

test.describe('what the app asks of the network, on the production build @build @trace', () => {
    test.describe.configure({ mode: 'serial' });

    test.beforeAll(() => {
        outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seesong-network-trace-'));
        execFileSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'pipe' });
    });
    test.afterAll(() => fs.rmSync(outDir, { recursive: true, force: true }));

    test('a walk through every page: the start menu, each section, Resources, each Create page and See Song ask the site for its own files and nothing else', async ({ browser }, testInfo) => {
        test.setTimeout(180_000);
        const t = await traced(browser);
        const page = await t.page();
        // The start menu, reached as a person reaches it from a section's Resources: by the page's own links. (A test
        // does not load the root page by hand: scripts/lib/root-load-check.mjs.) Then each section of the menu, and back.
        await page.goto(`${ORIGIN}/resources/#rhythm`);
        await page.getByRole('link', { name: 'Back to Rhythm' }).click();
        await expect(page.locator('#view-rhythm')).toBeVisible();
        expect(new URL(page.url()).pathname, 'the start menu\'s page').toBe('/');
        await page.locator('#view-rhythm').getByRole('link', { name: 'Back to the menu' }).click();
        await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
        for (const section of ['Rhythm', 'Pitch', 'Notation']) {
            await page.getByRole('link', { name: section, exact: true }).click();
            const view = page.locator(`#view-${section.toLowerCase()}`);
            await expect(view.getByRole('link', { name: 'Resources', exact: true })).toBeVisible();
            await view.getByRole('link', { name: 'Back to the menu' }).click();
            await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
        }
        // Resources: each section's list, then a ready-made activity of each at its first level, begun where it has a
        // button to begin it. Each address is loaded afresh, not reached by a change of hash inside the page.
        for (const hash of ['#rhythm', '#pitch', '#notation', '#rhythm/pulse', '#rhythm/tap/syllables/1', '#rhythm/perception/syllables/1', '#rhythm/dictation/syllables/1',
            '#pitch/perception/bells/1', '#pitch/dictation', '#notation/reading/pitches/1', '#notation/dictation']) {
            await page.goto('about:blank');
            await page.goto(`${ORIGIN}/resources/${hash}`);
            await page.waitForLoadState('networkidle');
            // A list has its way back, a round its way out.
            await expect(page.getByRole('link', { name: /^(Back|Stop|Choose a level)/ }).first(), `${hash}: the page is there`).toBeVisible();
            const begin = page.locator('button.play');
            if (await begin.count() > 0 && await begin.first().isVisible() && await begin.first().isEnabled()) {
                await begin.first().click();
                await page.waitForTimeout(600);
            }
        }
        for (const id of ['rhythm', 'syllables', 'pitch', 'handsigns', 'pitches', 'notation']) {
            await page.goto(`${ORIGIN}/resource-creator-${id}/`);
            await page.waitForLoadState('networkidle');
            await expect(page.locator('#define-symbols-view'), `${id}: its Create page opens on the board`).toBeVisible();
        }
        await page.goto(`${ORIGIN}/resource-creator/`);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('#upload-view')).toBeVisible();
        await page.locator('#btn-global-help').click();
        await expect(page.locator('#global-help-panel')).toBeVisible();

        await testInfo.attach('trace-walk.json', record(t, 'trace-walk'));
        expect(t.asked.length, 'the walk asked for something').toBeGreaterThan(20);
        expectOnlyTheSite(t, 'the walk');
        // Every page asks for the host's page-view script, and that is all it asks of the host.
        expect(ofTheHost(t)).toEqual(['/_vercel/insights/script.js']);
        await t.context.close();
    });

    test('a board made from cards, its video and its file: made in the browser, and nothing is sent', async ({ browser }, testInfo) => {
        test.setTimeout(240_000);
        const t = await traced(browser);
        const page = await t.page();
        await page.goto(`${ORIGIN}/resource-creator-pitch/`);
        const tray = page.locator('#resource-tray');
        await expect(tray.getByRole('button').first()).toBeVisible();
        for (const i of [0, 1, 2, 4]) await tray.getByRole('button').nth(i).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        const video = await captureDownload(page, () => page.locator('#download-full-mix').click(), 120_000);
        expect(video.buffer.length, 'a video was made').toBeGreaterThan(10_000);
        await expect(page.locator('#rendering-overlay')).toBeHidden();
        const project = await captureDownload(page, () => page.locator('#btn-global-save').click(), 60_000);
        expect(project.buffer.length, 'a project file was saved').toBeGreaterThan(1_000);

        await testInfo.attach('trace-cards.json', record(t, 'trace-cards'));
        expectOnlyTheSite(t, 'a board of cards');
        // Neither file went anywhere: no request holds a run of either's bytes.
        for (const [name, file] of [['the video', video.buffer], ['the project file', project.buffer]] as const) expect(holding(t, file), `${name} in a request`).toEqual([]);
        await t.context.close();
    });

    test('a whole See Song job: a board and two recordings brought in, ordered, timed and made into its videos, its project file and its package, and no request carries a file\'s bytes, a file\'s name or the song\'s title', async ({ browser }, testInfo) => {
        test.setTimeout(420_000);
        // The generated fixtures, under names nothing else has.
        const files = [
            { name: `${MARK}-songboard.pdf`, mimeType: 'application/pdf', buffer: fixture('boards/a4p-4x4.pdf') },
            { name: `${MARK}-full-recording.wav`, mimeType: 'audio/wav', buffer: fixture('audio/song8-full-44k.wav') },
            { name: `${MARK}-backing-recording.wav`, mimeType: 'audio/wav', buffer: fixture('audio/song8-backing-44k.wav') },
        ];
        const t = await traced(browser);
        const page = await t.page();
        await page.goto(`${ORIGIN}/resource-creator/`);
        await expect(page.locator('#upload-view')).toBeVisible();
        await page.locator('#input-song-title').fill(TITLE);
        const chooser = page.waitForEvent('filechooser');
        await page.locator('#upload-view .browse-btn').click();
        await (await chooser).setFiles(files);
        for (const f of files) await expect(page.locator('#upload-view').getByText(f.name).first(), `${f.name} is listed`).toBeVisible();

        // Create: the board's pages are read and its tiles found.
        await page.locator('#generate-button').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible({ timeout: 60_000 });
        await page.waitForFunction(() => { const c = document.getElementById('define-canvas') as HTMLCanvasElement | null; return !!c && c.width > 100 && c.height > 100; });

        // Set Order: the page's own reading order.
        await page.locator('#btn-goto-order').click();
        await expect(page.locator('#order-view')).toBeVisible();
        await page.waitForFunction(() => {
            const c = document.getElementById('order-canvas') as HTMLCanvasElement | null, box = document.getElementById('order-canvas-container');
            return !!c && !!box && box.clientWidth > 0 && Math.abs(c.width - box.clientWidth) <= 1;
        });
        await page.locator('#btn-auto-order').click();
        await page.locator('#btn-finish-order').click();
        await expect(page.locator('#sync-view')).toBeVisible();

        // Sync: a tap for each of the board's sixteen tiles and one to end the last, the recording's clock put where each tap falls.
        const tap = page.locator('#record-tap-button');
        await tap.click();
        await page.waitForFunction(() => { const a = document.getElementById('sync-audio-player') as HTMLAudioElement; return !a.paused && a.readyState >= 3 && a.currentTime > 0; });
        for (let i = 0; i <= 16; i++) {
            await page.evaluate((clock) => { const a = document.getElementById('sync-audio-player') as HTMLAudioElement; a.pause(); a.currentTime = clock; }, 0.6 + i * 0.42);
            await tap.click();
        }
        await page.locator('#btn-finish-sync').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(1500);

        // The videos, the project file, the package and the manifest: each made and saved in the browser.
        const made: [string, Buffer][] = [];
        for (const [what, button] of [['the Full video', '#download-full-mix'], ['the Backing video', '#download-backing']] as const) {
            const file = await captureDownload(page, () => page.locator(button).click(), 180_000);
            await expect(page.locator('#rendering-overlay')).toBeHidden({ timeout: 30_000 });
            expect(file.buffer.length, `${what} was made`).toBeGreaterThan(20_000);
            made.push([what, file.buffer]);
        }
        for (const [what, button] of [['the project file', '#btn-global-save'], ['the package', '#btn-global-save-package'], ['the manifest', '#btn-export-manifest']] as const) {
            const file = await captureDownload(page, () => page.locator(button).click(), 60_000);
            expect(file.buffer.length, `${what} was saved`).toBeGreaterThan(200);
            made.push([what, file.buffer]);
        }
        // The title is in what was saved, so the search for it below is a search for something that exists.
        expect(made.find(([w]) => w === 'the project file')![1].toString('utf8')).toContain(TITLE);
        savedPackage = made.find(([w]) => w === 'the package')![1];

        await testInfo.attach('trace-see-song.json', record(t, 'trace-see-song'));
        expect(t.asked.length, 'the job asked for something').toBeGreaterThan(10);
        expectOnlyTheSite(t, 'a See Song job');
        // No request names a file, the mark all three names share, or the song's title.
        for (const word of [MARK, TITLE, 'Harvest Song', ...files.map((f) => f.name)]) expect(naming(t, word), `"${word}" in a request`).toEqual([]);
        // No request holds a run of bytes of a file brought in, or of a file made.
        for (const f of files) expect(holding(t, f.buffer), `${f.name}'s bytes in a request`).toEqual([]);
        for (const [what, file] of made) expect(holding(t, file), `${what}'s bytes in a request`).toEqual([]);
        await t.context.close();
    });

    test('pictures brought in as a board\'s pages, and a saved package opened again: read in the browser, and nothing is sent', async ({ browser }, testInfo) => {
        test.setTimeout(240_000);
        const pages = [1, 2, 3].map((n) => ({ name: `${MARK}-page-${n}.png`, mimeType: 'image/png', buffer: fixture(`boards/image-3page-p${n}.png`) }));
        const song = { name: `${MARK}-song.wav`, mimeType: 'audio/wav', buffer: fixture('audio/song8-full-44k.wav') };
        const t = await traced(browser);
        const page = await t.page();
        await page.goto(`${ORIGIN}/resource-creator/`);
        await expect(page.locator('#upload-view')).toBeVisible();
        const chooser = page.waitForEvent('filechooser');
        await page.locator('#upload-view .browse-btn').click();
        await (await chooser).setFiles([...pages, song]);
        for (const f of [...pages, song]) await expect(page.locator('#upload-view').getByText(f.name).first(), `${f.name} is listed`).toBeVisible();
        await page.locator('#generate-button').click();
        await expect(page.locator('#define-symbols-view')).toBeVisible({ timeout: 60_000 });
        await page.waitForFunction(() => { const c = document.getElementById('define-canvas') as HTMLCanvasElement | null; return !!c && c.width > 100 && c.height > 100; });

        // The package the job before this saved, opened in a page of its own with Load: the page says what came back.
        expect(savedPackage, 'the package saved by the test before this one').not.toBeNull();
        const second = await t.page();
        await second.goto(`${ORIGIN}/resource-creator/`);
        await expect(second.locator('#upload-view')).toBeVisible();
        const load = second.waitForEvent('filechooser');
        await second.locator('#btn-global-load').click();
        await (await load).setFiles({ name: `${MARK}-kept.seesong`, mimeType: 'application/octet-stream', buffer: savedPackage! });
        const report = second.locator('#load-report');
        await expect(report).toBeVisible({ timeout: 60_000 });
        await expect(report.locator('#load-report-title')).toContainText(TITLE);
        await report.getByRole('button', { name: 'OK' }).click();
        await expect(second.locator('#upload-view'), 'the project is open, past the upload view').toBeHidden();

        await testInfo.attach('trace-pictures-and-package.json', record(t, 'trace-pictures-and-package'));
        expectOnlyTheSite(t, 'pictures and a package');
        for (const word of [MARK, TITLE, 'Harvest Song', ...pages.map((f) => f.name), song.name]) expect(naming(t, word), `"${word}" in a request`).toEqual([]);
        for (const f of [...pages, song]) expect(holding(t, f.buffer), `${f.name}'s bytes in a request`).toEqual([]);
        expect(holding(t, savedPackage!), 'the package\'s bytes in a request').toEqual([]);
        await t.context.close();
    });

    test('the watch itself works: a request that carries a file\'s name and bytes, and one to another address, are each caught', async ({ browser }) => {
        // The checks above pass when nothing is seen, so they are tried here on requests that should be seen.
        const t = await traced(browser);
        const page = await t.page();
        await page.goto(`${ORIGIN}/resources/`);
        const secret = Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37 + 11) % 251));
        await page.evaluate(async ({ origin, bytes }) => {
            await fetch(`${origin}/collect?file=zq7f3a-songboard.pdf`, { method: 'POST', body: new Uint8Array(bytes) }).catch(() => undefined);
            await fetch('https://example.invalid/pixel.gif?title=Harvest+Song').catch(() => undefined);
            navigator.sendBeacon(`${origin}/beacon`, 'zq7f3a Harvest Song');
        }, { origin: ORIGIN, bytes: [...secret] });
        await expect.poll(() => t.asked.filter((r) => /collect|pixel|beacon/.test(r.url)).length).toBe(3);
        expect(elsewhere(t)).toEqual(['https://example.invalid/pixel.gif?title=Harvest+Song']);
        expect(carrying(t).map((c) => c.replace(ORIGIN, ''))).toEqual(['POST /collect?file=zq7f3a-songboard.pdf 4096 bytes', 'POST /beacon 19 bytes']);
        expect(naming(t, 'zq7f3a-songboard.pdf').length).toBe(1);
        expect(naming(t, 'zq7f3a Harvest Song').length).toBe(1);
        expect(naming(t, 'Harvest Song').length, 'in the pixel\'s address, as an address writes it, and in the beacon').toBe(2);
        expect(holding(t, secret).map((c) => c.replace(ORIGIN, ''))).toEqual(['POST /collect?file=zq7f3a-songboard.pdf']);
        expect(hosts(t)).toEqual(['example.invalid', new URL(ORIGIN).host].sort());
        await t.context.close();
    });
});
