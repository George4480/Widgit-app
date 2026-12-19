// The package (`.seesong`; slice A+, docs/project-format.md section 7), in the browser. Save all writes one file that
// opens in a fresh browser with nothing else and makes the same video and sound (A+.1, the governing criterion); it
// holds the originals byte for byte and saves again to the same package (A+.2); one changed byte refuses it whole and
// changes nothing (A+.3); the project file stays as it was and is what the package holds (A+.4); and a file is known
// by what it holds, not its name (A+.6). The pure checks are unit-tested in test/unit/project-package.test.ts.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { readZip } from '../../src/project/zip';
import { canonicalString, readPackage, writePackage } from '../../src/project';
import { captureDownload, hook, openApp, openFile, reportOf, saveAll, saveProject } from './support/app';
import { analyseVideo, exportFile, fileBase } from './support/exports';
import { ROOT, boardFiles, fixtureFile, uploadFiles } from './support/fixtures';
import { buildProject, loadSpec, type ProjectSpec } from './support/project';
import { syncPlayer } from './characterisation/c12-16-helpers';
import { reportWithNothingHeld, SAID } from './migration/helpers';
import { contrastRatio, parseColour } from './support/colour';
import { expect, test } from './support/test';

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** The report on a project opened from its package: its pictures and songs are back, from the files the package holds. */
function fromPackage(spec: ProjectSpec): string {
    const name = (file: string) => path.basename(file);
    return reportOf(spec.title, {
        restored: [
            ...(spec.board ? [SAID.picturesFrom(boardFiles(spec.board).map(name))] : []),
            ...(spec.audio?.full ? [SAID.track('vocal', name(spec.audio.full))] : []),
            ...(spec.audio?.backing ? [SAID.track('backing', name(spec.audio.backing))] : []),
        ],
    });
}

/** The four-note warm-up's report, with its song: its cards are in the project, so there is no board to ask for. */
const WARM_UP_WITH_SONG = reportOf('Four-note warm-up', { restored: [SAID.track('vocal', 'warm-up.wav')] });

/** Go to the Result view, as a person does (the stepper), and wait for its pictures. */
async function showResult(page: Page): Promise<void> {
    if ((await hook(page, 'getView')).view !== 'result-view') await page.locator('.stepper-step[data-step-view="result-view"]').click();
    await picturesReady(page);
}

/** The Result view has drawn every tile's picture (it loads them after it opens). */
async function picturesReady(page: Page): Promise<void> {
    await expect.poll(async () => {
        const p = await hook(page, 'getPreview');
        return p.tiles > 0 && p.loadedImages === p.tiles;
    }, { timeout: 30_000 }).toBe(true);
}

/** What the open project is, as the tests can see it: its view, title, pages, timings and where its pictures came from. */
async function projectState(page: Page) {
    return {
        view: await hook(page, 'getView'),
        pages: await hook(page, 'getPages'),
        timings: await hook(page, 'getTimings'),
        sources: await hook(page, 'getSources'),
    };
}

/** The middle of a few steps, and of the last: moments that show different tiles. */
async function moments(page: Page): Promise<number[]> {
    const t: { start: number; end: number }[] = await hook(page, 'getTimings');
    const picks = [0, 1, Math.floor(t.length / 2), t.length - 1].filter((i, n, all) => i < t.length && all.indexOf(i) === n);
    return picks.map((i) => (t[i].start + t[i].end) / 2);
}

/** What an export of the open project is: the pixels it draws at those moments, and the sound and frames of its videos. */
async function exported(page: Page, times: number[], tracks: readonly ('full' | 'backing')[]) {
    const frames: string[] = [];
    for (const t of times) frames.push(await hook(page, 'exportFrameHash', 'single', t, 720));
    const videos: Record<string, { frames: number; pcm: string | null }> = {};
    for (const track of tracks) {
        const file = await exportFile(page, track === 'full' ? '#download-full-mix' : '#download-backing', { path: 'fast', timeoutSec: 300 });
        const a = await analyseVideo(page, file.buffer, [], {});
        videos[track] = { frames: a.video.frames, pcm: a.pcm?.sha256 ?? null };
    }
    return { frames, videos };
}

/** A browser context as the tests' own: the same window, language and settings, and nothing carried over. */
async function freshPage(browser: Browser, from: Page): Promise<{ page: Page; close: () => Promise<void> }> {
    const context = await browser.newContext({
        baseURL: new URL(from.url()).origin, viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light',
        locale: 'en-GB', timezoneId: 'UTC', serviceWorkers: 'block', acceptDownloads: true,
    });
    const page = await context.newPage();
    await openApp(page);
    return { page, close: () => context.close() };
}

/** The entries of a package, by path. */
function entriesOf(pkg: Buffer): Map<string, Buffer> {
    const read = readZip(new Uint8Array(pkg), { entries: 10_000 });
    if (read.ok === false) throw new Error(read.problem.message);
    return new Map(read.entries.map((e) => [e.path, Buffer.from(e.data)]));
}

/** Two packages are the same (section 7.11): the project canonically, every other entry byte for byte, the manifests apart from their volatile fields. */
function samePackage(a: Buffer, b: Buffer): string[] {
    const ea = entriesOf(a), eb = entriesOf(b);
    const out: string[] = [];
    if ([...ea.keys()].sort().join() !== [...eb.keys()].sort().join()) out.push(`entries: ${[...ea.keys()]} != ${[...eb.keys()]}`);
    for (const [p, data] of ea) {
        if (p === 'manifest.json' || p === 'project.json' || !eb.has(p)) continue;
        if (sha(data) !== sha(eb.get(p)!)) out.push(`${p} differs`);
    }
    const pa = canonicalString(JSON.parse(ea.get('project.json')!.toString('utf8')));
    const pb = canonicalString(JSON.parse(eb.get('project.json')!.toString('utf8')));
    if (pa !== pb) out.push('project.json differs canonically');
    const steady = (m: any) => JSON.stringify({ ...m, package: { ...m.package, created: undefined },
        entries: m.entries.map((e: any) => (e.path === 'project.json' ? { path: e.path, kind: e.kind } : { ...e, name: undefined })) });
    if (steady(JSON.parse(ea.get('manifest.json')!.toString('utf8'))) !== steady(JSON.parse(eb.get('manifest.json')!.toString('utf8')))) {
        out.push('the manifests differ beyond their volatile fields');
    }
    return out;
}

test.describe('@C12 Save all: the project with its board and songs, in one file', () => {
    // The governing criterion (A+.1): made here, opened in a fresh browser from the package alone, the project makes
    // the same video and sound. And nothing in it is changed on the way (A+.2).
    for (const project of ['multipage-repeats', 'image-board'] as const) {
        test(`${project}: opened from its package alone in a fresh browser, it draws the same frames and makes the same sound; its originals are byte for byte; saved again, it is the same package`, {
            tag: ['@export', '@slow'],
        }, async ({ page, browser }) => {
            test.setTimeout(900_000);
            const spec = await buildProject(page, project);
            const tracks = (['full', 'backing'] as const).filter((t) => spec.audio?.[t]);
            const times = await moments(page);
            const made = await exported(page, times, tracks);

            const pkg = await saveAll(page);
            expect(pkg.name).toBe(`${fileBase(spec.title)}.seesong`);
            const entries = entriesOf(pkg.buffer);
            const originals = [...boardFiles(spec.board!), ...tracks.map((t) => fixtureFile(spec.audio![t]!))].map((f) => sha(fs.readFileSync(f)));
            const held = [...entries.keys()].filter((p) => p.startsWith('assets/'));
            expect(held.map((p) => p.slice(7)).sort(), 'the board and the songs, named by their SHA-256').toEqual([...new Set(originals)].sort());
            for (const p of held) expect(sha(entries.get(p)!), `${p} is byte for byte what was added`).toBe(p.slice(7));

            const fresh = await freshPage(browser, page);
            try {
                const messages = await openFile(fresh.page, { name: pkg.name, mimeType: 'application/octet-stream', buffer: pkg.buffer });
                expect(messages, 'it opens, with its board and songs').toEqual([fromPackage(spec)]);
                await picturesReady(fresh.page);
                expect((await hook(fresh.page, 'getPages')).length).toBe((await hook(page, 'getPages')).length);
                expect(await exported(fresh.page, times, tracks), 'the same frames, and the same sound and frame count in each video').toEqual(made);

                const again = await saveAll(fresh.page);
                expect(samePackage(again.buffer, pkg.buffer), 'saved again, the same package').toEqual([]);
            } finally {
                await fresh.close();
            }
        });
    }

    test('the four-note warm-up, whose cards are in the project, opens from its package with its song and makes the same video', {
        tag: ['@export', '@slow'],
    }, async ({ page, browser }) => {
        test.setTimeout(600_000);
        const dir = path.join(ROOT, 'examples/four-note-warmup');
        await openApp(page);
        await uploadFiles(page, [path.join(dir, 'warm-up.wav')]);
        const messages = await openFile(page, { name: 'warm-up.json', mimeType: 'application/json', buffer: fs.readFileSync(path.join(dir, 'warm-up.json')) });
        expect(messages).toEqual([WARM_UP_WITH_SONG]);
        await showResult(page);
        const times = await moments(page);
        const made = await exported(page, times, ['full']);

        const pkg = await saveAll(page);
        const entries = entriesOf(pkg.buffer);
        expect([...entries.keys()].filter((p) => p.startsWith('assets/')), 'only the song: the cards are in the project')
            .toEqual([`assets/${sha(fs.readFileSync(path.join(dir, 'warm-up.wav')))}`]);

        const fresh = await freshPage(browser, page);
        try {
            const opened = await openFile(fresh.page, { name: pkg.name, mimeType: 'application/octet-stream', buffer: pkg.buffer });
            expect(opened, 'its song is back, from the package').toEqual([WARM_UP_WITH_SONG]);
            await showResult(fresh.page);
            expect(await exported(fresh.page, times, ['full'])).toEqual(made);
        } finally {
            await fresh.close();
        }
    });

    test('Save all is there once a project exists, beside Save, and says what it saves', async ({ page }) => {
        await openApp(page);
        const button = page.locator('#btn-global-save-package');
        await expect(button).toBeDisabled();
        await expect(button).toHaveAccessibleName('Save all: the project with its board and songs, in one .seesong file');
        await expect(button).toHaveText('Save all');
        await expect(page.locator('#input-global-load')).toHaveAttribute('accept', '.json,.seesong');
        await buildProject(page, 'micro');
        await expect(button).toBeEnabled();
    });

    test('a project whose board is not open here is not packaged with a gap: Save all offers Save project instead', async ({ page }) => {
        await buildProject(page, 'micro');
        const { json } = await saveProject(page);
        await openApp(page);
        const messages = await openFile(page, { name: 'micro.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
        expect(messages).toEqual([reportWithNothingHeld(JSON.stringify(json))]);
        await page.locator('#btn-global-save-package').click();
        const dialog = page.locator('.warning-modal-overlay:visible');
        await expect(dialog.locator('.warning-modal-title')).toHaveText('Not everything is here to save in one file');
        // Its title can be read on the dialog (the neutral confirmation's dark blue was 1.4:1).
        const [fg, bg] = await dialog.evaluate((o) => [
            getComputedStyle(o.querySelector('.warning-modal-title')!).color,
            getComputedStyle(o.querySelector('.warning-modal-content')!).backgroundColor,
        ]);
        expect(contrastRatio(parseColour(fg), parseColour(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        await expect(dialog.locator('.warning-modal-body')).toContainText('a4p-4x4.pdf');
        const file = await captureDownload(page, () => dialog.getByRole('button', { name: 'Save project only' }).click());
        expect(file.name).toBe(`${fileBase(loadSpec('micro').title)}_project.json`);
        expect(JSON.parse(file.buffer.toString('utf8')).songTitle).toBe(json.songTitle);
    });

    test('the project inside a package is the project file, and Save project writes it as it always has (A+.4)', async ({ page }) => {
        await buildProject(page, 'micro');
        const { json } = await saveProject(page);
        const pkg = await saveAll(page);
        const inside = JSON.parse(entriesOf(pkg.buffer).get('project.json')!.toString('utf8'));
        expect(canonicalString(inside)).toBe(canonicalString(json));
        // Once a page, Save project says what its file does not hold, under the Save buttons and clear of the view's own
        // buttons; OK puts it away.
        const note = page.locator('#save-note');
        await expect(note).toContainText('This file holds the project, not its board or songs');
        await expect(note).toContainText('Save all');
        const box = (await note.boundingBox())!;
        const bar = (await page.locator('.app-bar').boundingBox())!;
        expect(box.y, 'below the app bar, its buttons and their labels').toBeGreaterThanOrEqual(bar.y + bar.height);
        for (const id of ['#download-full-mix', '#download-backing', '#btn-export-manifest', '#reset-button']) {
            const b = (await page.locator(id).boundingBox())!;
            const apart = b.x >= box.x + box.width || b.x + b.width <= box.x || b.y >= box.y + box.height || b.y + b.height <= box.y;
            expect(apart, `the note leaves ${id} clear`).toBe(true);
        }
        await note.getByRole('button', { name: 'OK' }).click();
        await expect(note).toBeHidden();
        // And only once a page.
        await saveProject(page);
        await expect(note).toBeHidden();
    });

    test('one changed byte refuses the package whole, naming the entry, and the open project is as it was (A+.3)', async ({ page }) => {
        await buildProject(page, 'micro');
        const pkg = await saveAll(page);
        const before = await projectState(page);
        // A byte in the middle of the board PDF's entry: its CRC-32 and its SHA-256 no longer match.
        const entries = entriesOf(pkg.buffer);
        const board = [...entries.keys()].find((p) => p.startsWith('assets/') && entries.get(p)!.subarray(0, 4).toString() === '%PDF')!;
        const at = pkg.buffer.indexOf(entries.get(board)!) + 100;
        const changed = Buffer.from(pkg.buffer);
        changed[at] ^= 0xff;
        const messages = await openFile(page, { name: 'changed.seesong', mimeType: 'application/octet-stream', buffer: changed });
        expect(messages).toEqual([`The package changed.seesong was not opened. "a4p-4x4.pdf" (${board.slice(0, 15)}…) has been changed or damaged: its contents do not match the check stored with them. Nothing in your open project changed.`]);
        expect(await projectState(page)).toEqual(before);
    });

    test('entries a later See Song adds under definitions/ and teaching/ come back unchanged when the package is saved again (A+.8)', async ({ page }) => {
        const spec = await buildProject(page, 'micro');
        const pkg = await saveAll(page);
        const read = await readPackage(new Uint8Array(pkg.buffer));
        if (read.ok === false) throw new Error(read.problem.message);
        // Two entries this build does not understand, as a later build might write them.
        const extras = [
            { path: 'definitions/tune.v2', kind: 'definition' as const, data: new Uint8Array(Array.from({ length: 257 }, (_, i) => (i * 37) % 256)) },
            { path: 'teaching/marks.json', kind: 'teaching' as const, data: new TextEncoder().encode('{"later": true}') },
        ];
        const withExtras = await writePackage({ ...read.contents, extras }, { created: read.manifest.package.created });
        await openApp(page);
        expect(await openFile(page, { name: 'with-extras.seesong', mimeType: 'application/octet-stream', buffer: Buffer.from(withExtras) }))
            .toEqual([fromPackage(spec)]);
        const entries = entriesOf((await saveAll(page)).buffer);
        for (const x of extras) expect(entries.has(x.path) && sha(entries.get(x.path)!), `${x.path}, saved again`).toBe(sha(x.data));
    });

    test('a file is known by what it holds: a package renamed .json opens, a project file renamed .seesong opens, and a ZIP that is not a package is refused (A+.6)', async ({ page }) => {
        const spec = await buildProject(page, 'micro');
        const { json } = await saveProject(page);
        const pkg = await saveAll(page);
        await openApp(page);
        expect(await openFile(page, { name: 'renamed.json', mimeType: 'application/json', buffer: pkg.buffer })).toEqual([fromPackage(spec)]);
        // Its board and songs are held as if they had been dropped on the Upload view, and the full song is in the
        // players, as for a project file opened with them.
        expect(await hook(page, 'getFiles')).toEqual({ pdf: 'a4p-4x4.pdf', images: [], vocal: 'song8-full-44k.wav', backing: 'song8-backing-44k.wav' });
        await expect.poll(async () => (await syncPlayer(page)).duration).toBe(8);
        const src = (await syncPlayer(page)).src;
        expect(src).toMatch(/^blob:/);
        expect(await page.locator('#order-audio-player').getAttribute('src')).toBe(src);
        await openApp(page);
        // A fresh page holds nothing, so the project file names the board and songs it needs.
        expect(await openFile(page, { name: 'renamed.seesong', mimeType: 'application/octet-stream', buffer: Buffer.from(JSON.stringify(json)) }))
            .toEqual([reportWithNothingHeld(JSON.stringify(json))]);
        const notPackage = readZipFree();
        expect(await openFile(page, { name: 'videos.zip', mimeType: 'application/zip', buffer: notPackage }))
            .toEqual(['The package videos.zip was not opened. It has no manifest.json, so it is not a See Song package. Nothing in your open project changed.']);
    });
});

/** A small ZIP that is not a package: one stored text file, the way another program would write it. */
function readZipFree(): Buffer {
    const name = Buffer.from('notes.txt');
    const data = Buffer.from('not a package');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(10, 4); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(10, 4); central.writeUInt16LE(10, 6); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
    const cdStart = 30 + name.length + data.length;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
    end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(cdStart, 16);
    return Buffer.concat([local, name, data, central, name, end]);
}

function crc32(data: Buffer): number {
    let c = 0xffffffff;
    for (const b of data) {
        c ^= b;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return (c ^ 0xffffffff) >>> 0;
}
