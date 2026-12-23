// Older builds open this build's files (npm run compat-check). Run against one older
// build, already served; scripts/compat-check.mjs builds each ref listed in
// test/compat-refs.json, serves it and runs this against it.
//
// For every committed save file (every format) and the four-note warm-up, the older
// build must
//   1. open it: no uncaught error, and its message that it opened (its report, or an older build's "loaded successfully");
//   2. show what the file says: its title, tiles, reading order and timings, read from
//      the file's own fields (every format keeps them), not from either build's loader;
//   3. save it again as a file of its own format, changing only what
//      test/compat-refs.json lists (for a file newer than the build; for one the build
//      wrote itself, only what every build changes). A hand-written file (the warm-up)
//      has fewer fields than a build writes, so the fields the build fills in for it
//      are not changes to check; what it drops or alters still is.
// What it saw is written to SEESONG_BENCH_OUT, which the script reads to check that
// everything the list names was seen.
//
// And offered a package (`.seesong`, slice A+), which it does not know, the older build must read it as a project
// file, say it could not parse it, and change nothing in the project it has open (criterion A+.7). A build from after
// the package (`packages: true` in test/compat-refs.json) must open it, and show the project inside.

import fs from 'node:fs';
import path from 'node:path';
import { OPENED, openApp, untilOpened } from '../test/e2e/support/app';
import { ROOT } from '../test/e2e/support/fixtures';
import { expect, test } from '../test/e2e/support/test';
import { formatFiles, jsonDiff, loadAndWait, pickLike, readState, saveAnyway, settle } from '../test/e2e/migration/helpers';
import { compareVersions, writePackage } from '../src/project';
import type { Dialog, Page } from '@playwright/test';

const OUT = process.env.SEESONG_BENCH_OUT!;
const refs = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/compat-refs.json'), 'utf8'));
const ref = refs.refs.find((r: { name: string }) => r.name === process.env.SEESONG_COMPAT_REF);
const EVERY_BUILD: string[] = refs.resaveChanges.everyBuild;
const NEWER_FILE: string[] = refs.resaveChanges.newerFile;

interface Subject { name: string; version: string; text: string; handWritten?: boolean }
const warmup = path.join(ROOT, 'examples/four-note-warmup/warm-up.json');
const subjects: Subject[] = [
    ...formatFiles().map((f) => ({ name: `${f.version}/${f.name}`, version: f.version, text: fs.readFileSync(f.file, 'utf8') })),
    { name: 'examples/four-note-warmup', version: JSON.parse(fs.readFileSync(warmup, 'utf8')).version, text: fs.readFileSync(warmup, 'utf8'), handWritten: true },
];

/** What a file says, in the shape the test hook reads it back: every format keeps these fields. */
function stateOf(file: any): Record<string, unknown> {
    const tiles = file.pages.reduce((n: number, p: any) => n + p.symbols.length, 0);
    const steps = (file.globalSequence ?? []).map((s: any) => ({ page: s.page, sym: s.sym }));
    return {
        getView: { title: file.songTitle },
        getOrder: { steps, count: steps.length > 0 ? steps.length : tiles },
        getTimings: file.timings.map((t: any) => ({ start: t.st ?? 0, end: t.et ?? 0, direction: t.dir ?? '' })),
        getPages: file.pages.map((p: any) => ({
            width: p.width, height: p.height,
            tiles: p.symbols.map((s: any) => ({
                x: s.x, y: s.y, width: s.width, height: s.height, direction: s.direction || '', custom: !!s.customImageBase64,
            })),
        })),
    };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const generic = (p: string) => p.replace(/\[\d+\]/g, '[]');

/** How `b` differs from `a`: `- field` dropped, `+ field` added, `~ field` changed (the date is not counted). */
function changes(a: unknown, b: unknown, at = '', out = new Set<string>()): Set<string> {
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) out.add(`~ ${generic(at)}.length`);
        for (let i = 0; i < Math.min(a.length, b.length); i++) changes(a[i], b[i], `${at}[${i}]`, out);
    } else if (isObject(a) && isObject(b)) {
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
            const p = at ? `${at}.${k}` : k;
            if (p === 'date') continue;
            if (!(k in b)) out.add(`- ${generic(p)}`);
            else if (!(k in a)) out.add(`+ ${generic(p)}`);
            else changes(a[k], b[k], p, out);
        }
    } else if (!Object.is(a, b)) {
        out.add(`~ ${generic(at)}`);
    }
    return out;
}

function record(entry: Record<string, unknown>): void {
    const doc = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { ref: ref.name, label: process.env.SEESONG_BENCH_LABEL, files: [] };
    doc.files.push(entry);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, `${JSON.stringify(doc, null, 1)}\n`);
}

// Started by hand without a build to check (npx playwright test -c playwright.bench.config.ts),
// there is nothing to open the files in: say so, rather than fail every other benchmark file's run.
if (!ref) {
    test('compat-check needs a build to open the files in', () => {
        test.skip(true, `SEESONG_COMPAT_REF names no build in test/compat-refs.json (${process.env.SEESONG_COMPAT_REF}); run npm run compat-check`);
    });
}

for (const s of ref ? subjects : []) {
    // A file the build wrote itself is a control: if it fails, the driver is wrong, not the file.
    const newer = compareVersions(s.version, ref.writes) > 0;
    // A file older than the build's format is brought up to it: what the build adds, and its version, are its own format's.
    const older = compareVersions(s.version, ref.writes) < 0;
    const about = newer ? `format ${s.version}, newer than it` : older ? `format ${s.version}, older than it` : `its own format ${s.version}`;
    test(`${ref.name} opens ${s.name} (${about})`, async ({ page }) => {
        const file = JSON.parse(s.text);
        await openApp(page);
        const messages = await loadAndWait(page, s.text, { name: 'project.json' });
        expect(messages.join('\n'), 'the build said it loaded the project').toMatch(OPENED);
        await settle(page);

        const want = stateOf(file);
        const state = await readState(page, ['getView', 'getOrder', 'getTimings', 'getPages']);
        expect(jsonDiff(want, pickLike(state, want)), 'what the build shows, against what the file says').toEqual([]);

        const saved = await saveAnyway(page);
        expect(saved.app).toBe('See Song');
        expect(saved.version, 'saved as a file of its own format').toBe(ref.writes);
        const seen = [...changes(file, saved)].sort();
        const allowed = new Set([...EVERY_BUILD, ...(newer ? NEWER_FILE : [])]);
        const unlisted = seen.filter((c) => !allowed.has(c) && !((s.handWritten || older) && c.startsWith('+ ')) && !(older && c === '~ version'));
        expect(unlisted, 'what the build changed that test/compat-refs.json does not list').toEqual([]);
        record({ file: s.name, version: s.version, newer, older, changes: seen });
    });
}

/** Choose a file of these bytes with Load, and collect what the build says until it says the file opened or did not. */
async function offer(page: Page, buffer: Buffer, name: string): Promise<string[]> {
    const messages: string[] = [];
    const onDialog = async (d: Dialog) => {
        messages.push(d.message());
        await d.accept().catch(() => undefined);
    };
    page.on('dialog', onDialog);
    try {
        await page.locator('#input-global-load').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
        await untilOpened(page, messages, 15_000);
    } finally {
        page.off('dialog', onDialog);
    }
    return messages;
}

if (ref && ref.packages) {
    test(`${ref.name}, offered a package, opens it and shows the project inside`, async ({ page }) => {
        const text = fs.readFileSync(warmup, 'utf8');
        const pkg = await writePackage({ project: new TextEncoder().encode(text), assets: [], extras: [] }, { created: '2026-12-18T00:00:00.000Z' });
        await openApp(page);
        expect((await offer(page, Buffer.from(pkg), 'warm-up.seesong')).join('\n'), 'the build said it opened the project').toMatch(OPENED);
        await settle(page);
        const want = stateOf(JSON.parse(text));
        const state = await readState(page, ['getView', 'getOrder', 'getTimings', 'getPages']);
        expect(jsonDiff(want, pickLike(state, want)), 'what the build shows, against what the project in the package says').toEqual([]);
    });
}

if (ref && !ref.packages) {
    test(`${ref.name}, offered a package, says it is not a project file it can read and changes nothing`, async ({ page }) => {
        const text = fs.readFileSync(warmup, 'utf8');
        const pkg = await writePackage({ project: new TextEncoder().encode(text), assets: [], extras: [] }, { created: '2026-12-18T00:00:00.000Z' });
        await openApp(page);
        expect((await loadAndWait(page, text, { name: 'warm-up.json' })).join('\n')).toMatch(OPENED);
        await settle(page);
        const before = await readState(page, ['getView', 'getOrder', 'getTimings', 'getPages']);
        const messages = await offer(page, Buffer.from(pkg), 'warm-up.seesong');
        expect(messages, 'the build says it could not read it').toEqual([expect.stringMatching(/^Failed to parse project file/)]);
        expect(await readState(page, ['getView', 'getOrder', 'getTimings', 'getPages']), 'and the open project is as it was').toEqual(before);
    });
}
