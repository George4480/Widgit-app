// Save-format migration suite (Release 0).
//
// Every format the app has ever saved must still load. test/fixtures/historical/
// holds fifteen hand-built files for the thirteen loader branches (each mirrors
// the save code at the commits named in its expected file), plus four malformed
// files; expected/<name>.json is the state each must load as, read through the
// test hook, and the report the load ends with (its `report`: reportOf's parts,
// without the line that counts the steps, which every load checks against the
// project as it opened). The round trips save
// every reference project, load it in a fresh page and save it again, and commit
// the first file under test/fixtures/formats/<version>/, so each later release's
// format joins the set that must keep loading.
//
// Save is saveProjectJson; load is handleProjectLoadFile (both in index.tsx),
// which ends with the load report, so a test waits for the report and closes it.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { hook, openApp, reportOf, saveProject } from './support/app';
import { PRIVATE, PRIVATE_DIR, boardFiles, fixtureFile, uploadFiles } from './support/fixtures';
import { buildProject, loadSpec, specNames, type ProjectSpec } from './support/project';
import {
    FORMATS_DIR, WRITE_FORMATS, expectRoundTrip, expectState, expectedFor, fixtureText, formatFiles, historicalNames, jsonDiff,
    loadAndWait, pickLike, readJson, readState, reportWithNothingHeld, SAID, saveAnyway, settle, timingTolerance, withoutNotes,
    type Accessor,
} from './migration/helpers';

const titleOf = (text: string): string => JSON.parse(text).songTitle;

test.describe('@migration historical fixtures', () => {
    for (const name of historicalNames()) {
        test(`${name} loads as recorded`, async ({ page }) => {
            const text = fixtureText(name);
            const expected = expectedFor(name);
            await openApp(page);
            expect(await loadAndWait(page, text, { name: `${name}.json` })).toEqual([reportOf(titleOf(text), expected.report)]);
            await settle(page);
            await expectState(page, expected, name);
            if (expected.save) {
                // Saving again writes today's format; some keys are only visible there (gridConfig).
                const saved = await saveAnyway(page);
                expect.soft(pickLike(saved, expected.save), `${name}: saved again`).toEqual(withoutNotes(expected.save));
            }
        });
    }

    test('f02-all-empty plays every tile, page by page, each page in its own order', { tag: ['@C12'] }, async ({ page }) => {
        const text = fixtureText('f02-all-empty');
        await openApp(page);
        expect(await loadAndWait(page, text, { name: 'f02-all-empty.json' })).toEqual([reportOf(titleOf(text), expectedFor('f02-all-empty').report)]);
        await settle(page);
        // No reading order is migrated, so the flat list falls back to every tile
        // of every page (effectiveSequence); getOrder shows only its length.
        const file = JSON.parse(text) as { pages: { symbols: { x: number; y: number }[] }[] };
        const inPageOrder = file.pages.flatMap((p, pi) => p.symbols.map((s) => ({ page: pi, x: s.x, y: s.y })));
        expect(await hook(page, 'getFlatSources')).toEqual(inPageOrder);
    });

    test('f01-base keeps its unordered page 2 in the song, in page order, as 252ddca played it', {
        tag: ['@KD53', '@C12'],
    }, async ({ page }) => {
        const text = fixtureText('f01-base');
        await openApp(page);
        expect(await loadAndWait(page, text, { name: 'f01-base.json' })).toEqual([reportOf(titleOf(text), expectedFor('f01-base').report)]);
        await settle(page);
        // 252ddca played page 1's sequence, then page 2 (sequence empty) in page order.
        const steps = [
            ...[0, 1, 2, 1, 3].map((sym) => ({ page: 0, sym })),
            ...[0, 1, 2].map((sym) => ({ page: 1, sym })),
        ];
        expect(await hook(page, 'getOrder'), 'the song after loading f01-base').toEqual({ steps, count: 8 });
    });
});

test.describe('@migration malformed files', () => {
    test('m1-no-pages leaves the open project untouched', {
        tag: ['@KD32', '@C12'],
    }, async ({ page }) => {
        const expected = expectedFor('m1-no-pages');
        const unchanged = expected.unchanged as Accessor[];
        await openApp(page);
        await loadAndWait(page, fixtureText(expected.openProject));
        await settle(page);
        const before = await readState(page, unchanged);
        await loadAndWait(page, fixtureText('m1-no-pages'), { name: 'm1-no-pages.json' });
        const after = await readState(page, unchanged);
        for (const group of unchanged) expect.soft(after[group], `m1-no-pages: ${group}`).toEqual(before[group]);
    });

    // The one tile whose picture no browser can decode: it keeps its place and its timing, a placeholder
    // shows where its picture was, and the load says so, once, with what to do about it.
    const UNREADABLE = 'The picture on tile 2 of page 1 could not be read, so a placeholder was put there. '
        + 'To put the picture back, select the tile in the Define view and use "Add your own image as a tile".';
    // m2 and m3 are 4-tile songs with the canon of f13-current, an 8-step song: its marks past tile 4 are cleared, and said.
    const CANON_CLEARED = [
        "Voice 3's entry was on tile 5, but the song has 4 tiles, so it was cleared. Voice 3 is left out of the canon until you pick its entry again.",
        "Voice 2's phrase reached past the song's last tile (tile 4), so it was cleared, and Voice 2 sings the whole line.",
        "The canon's ending loop reached past the song's last tile (tile 4), so it was cleared.",
    ];
    const missingSongs = (fixture: string) => SAID.tracksToAdd({ vocal: `fixture-${fixture}-full.wav`, backing: `fixture-${fixture}-backing.wav` });

    test('m2-bad-image loads with a placeholder where the picture was, and says so', {
        tag: ['@KD33', '@C12'],
    }, async ({ page }) => {
        const text = fixtureText('m2-bad-image');
        await openApp(page);
        // A bounded wait: a load that has not finished in 3 s counts as a failure (it once hung).
        expect(await loadAndWait(page, text, { name: 'm2-bad-image.json', timeout: 3_000 })).toEqual([reportOf(titleOf(text), {
            repaired: CANON_CLEARED,
            missing: [SAID.picturesToDrop(['fixture-m2.pdf']), UNREADABLE, missingSongs('m2')],
        })]);
        await settle(page);
        await expectState(page, expectedFor('m2-bad-image'), 'm2-bad-image');
    });

    test('m2-bad-image: the placeholder is saved as a picture, so the next load does not say it again', {
        tag: ['@KD33', '@C12'],
    }, async ({ page }) => {
        const text = fixtureText('m2-bad-image');
        await openApp(page);
        await loadAndWait(page, text, { name: 'm2-bad-image.json' });
        await settle(page);
        const saved = await saveAnyway(page);
        const [unreadable, readable] = [saved.pages[0].symbols[1], saved.pages[0].symbols[2]];
        // What was written is a picture a browser decodes, the size of its tile, not the bytes that failed.
        expect(unreadable.customImageBase64).toMatch(/^data:image\/png;base64,/);
        expect(unreadable.customImageBase64).not.toBe(JSON.parse(text).pages[0].symbols[1].customImageBase64);
        const size = await page.evaluate((src) => new Promise<{ width: number; height: number } | null>((resolve) => {
            const img = new Image();
            img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
            img.onerror = () => resolve(null);
            img.src = src;
        }), unreadable.customImageBase64 as string);
        expect(size, 'the saved placeholder decodes').toEqual({ width: 160, height: 160 });
        // The tile that could be read is still its own picture.
        expect(readable.customImageBase64).toMatch(/^data:image\/png;base64,/);

        // Opened again, nothing is unreadable and the canon marks were cleared when it was saved, so only the board and
        // the songs are missing, and the tile is still a custom picture.
        await openApp(page);
        expect(await loadAndWait(page, JSON.stringify(saved), { name: 'again.json' })).toEqual([reportOf(titleOf(text), {
            missing: [SAID.picturesToDrop(['fixture-m2.pdf']), missingSongs('m2')],
        })]);
        await settle(page);
        await expectState(page, expectedFor('m2-bad-image'), 'm2-bad-image reopened');
    });

    test('m3-bad-steps keeps each timing with its tile', {
        tag: ['@KD34', '@C12'],
    }, async ({ page }) => {
        const text = fixtureText('m3-bad-steps');
        await openApp(page);
        expect(await loadAndWait(page, text, { name: 'm3-bad-steps.json' })).toEqual([reportOf(titleOf(text), {
            repaired: ['2 steps of the reading order pointed at a tile that does not exist and were left out, with their recorded timing.', ...CANON_CLEARED],
            missing: [SAID.picturesToDrop(['fixture-m3.pdf']), missingSongs('m3')],
        })]);
        await settle(page);
        await expectState(page, expectedFor('m3-bad-steps'), 'm3-bad-steps');
    });

    test('m4-wrong-app is rejected with the existing message', async ({ page }) => {
        const expected = expectedFor('m4-wrong-app');
        await openApp(page);
        expect(await loadAndWait(page, fixtureText('m4-wrong-app'), { name: 'm4-wrong-app.json' })).toEqual([expected.alert]);
        await expectState(page, expected, 'm4-wrong-app');
    });
});

test.describe('@migration two projects in one page', () => {
    test('f01-base loaded after f13-current gives the keys it lacks their defaults', {
        tag: ['@KD35', '@C12'],
    }, async ({ page }) => {
        await openApp(page);
        await loadAndWait(page, fixtureText('f13-current'));
        await settle(page);
        const text = fixtureText('f01-base');
        // What is said is f01-base's own: nothing of the project that was open before carries over.
        expect(await loadAndWait(page, text, { name: 'f01-base.json' })).toEqual([reportOf(titleOf(text), expectedFor('f01-base').report)]);
        await settle(page);
        await expectState(page, expectedFor('f01-base'), 'f01-base after f13-current');
    });
});

/**
 * Not compared between the two saves:
 * - date: written by each save;
 * - scaffold.selectedAssignmentLevel: always reset to 0 by normalizeScaffold.
 * The loader also rewrites, but leaves a file the app wrote itself as it was, so
 * these are compared: currentView (define-symbols-view in board mode or for a view
 * it does not resume), round ({-1, -1} when missing), the rest of the scaffold
 * (normalizeScaffold clamps levelCount and previewLevel, fills levelModes and
 * wordBand, keeps exportMode only if 'progressive'), roundVoices and canonVoices
 * (clamped), canonPhrasesEnabled and canonUnisonFinish (inferred or false when
 * missing), presentationMode and sheetMode (normalizePresentationMode), and on the
 * Result view the canon entries, phrases and loop (normalizeCanonEntries). Not in
 * the file: currentPageIndex (0), the undo history and the page pictures.
 */
const NOT_COMPARED = ['date', 'scaffold.selectedAssignmentLevel'];

/**
 * Board mode only. The loader builds the flat tile list from the pages
 * (seeSongHost.prepare in index.tsx); a board built in the app has none, because only the
 * Order and Sync views build it. So after a load every tile has an untimed entry,
 * and the second save lists their zero timings.
 */
const BOARD_LIST_BUILT_ON_LOAD = { state: ['getOrder.count', 'getTimings', 'getStages.tiles'], save: ['timings'] };

/** A file a spec names, found as buildProject finds it (test/private first in private runs). */
function specFile(rel: string): string {
    if (PRIVATE && fs.existsSync(path.join(PRIVATE_DIR, rel))) return path.join(PRIVATE_DIR, rel);
    return fixtureFile(rel);
}

/** The board a spec was built from (none for a project made on a blank page). */
function boardOf(spec: ProjectSpec): string[] {
    if (spec.mode === 'board') return [];
    return spec.boardFiles ? spec.boardFiles.map(specFile) : boardFiles(spec.board!);
}

/** The board and songs a spec was built from, in buildProject's upload order. */
function sourceFiles(spec: ProjectSpec): string[] {
    if (spec.mode === 'board') return [];
    const audio = [spec.audio?.full, spec.audio?.backing].filter((f): f is string => !!f).map(specFile);
    return [...boardOf(spec), ...audio];
}

/** JSON with short arrays and objects on one line. */
function prettyJson(v: unknown, indent = ''): string {
    const flat = JSON.stringify(v);
    if (v === null || typeof v !== 'object' || indent.length + flat.length <= 110) return flat;
    const next = indent + '  ';
    if (Array.isArray(v)) return `[\n${v.map((x) => next + prettyJson(x, next)).join(',\n')}\n${indent}]`;
    return `{\n${Object.entries(v).map(([k, x]) => `${next}${JSON.stringify(k)}: ${prettyJson(x, next)}`).join(',\n')}\n${indent}}`;
}

/** Save a built project, load it in a fresh page, save again; compare with the committed format. */
async function roundTrip(page: Page, name: string, spec: ProjectSpec): Promise<void> {
    const board = spec.mode === 'board';
    await buildProject(page, spec);
    const built = await readState(page);
    const files = await hook(page, 'getFiles');
    // Fails here, quickly, while Save is disabled (instead of waiting for a download).
    await expect(page.locator('#btn-global-save'), 'Save is enabled once the project is built').toBeEnabled({ timeout: 2_000 });
    const first = await saveProject(page);

    // A fresh page, with the board and songs uploaded first: the loader wires up
    // the song, Save lists the uploaded names in sourceFiles, and a board that is
    // the one the file names (by content) puts every page's picture back.
    await openApp(page);
    const upload = sourceFiles(spec);
    if (upload.length) await uploadFiles(page, upload);
    await expect.poll(() => hook(page, 'getFiles')).toEqual(files);
    // The board held puts every page's picture back, and the songs held are the project's own.
    const boardNames = boardOf(spec).map((f) => path.basename(f));
    const audio = spec.audio ?? {};
    const tracks = [
        ...(audio.full ? [SAID.track('vocal', path.basename(audio.full))] : []),
        ...(audio.backing ? [SAID.track('backing', path.basename(audio.backing))] : []),
    ];
    expect(await loadAndWait(page, first.buffer.toString('utf8'), { name: first.name }))
        .toEqual([reportOf(spec.title, { restored: [...(boardNames.length > 0 ? [SAID.picturesFrom(boardNames)] : []), ...tracks] })]);
    await settle(page);
    const loaded = await readState(page);
    // The loader shows page 1 (currentPageIndex = 0); everything else comes back as built.
    const rebuilt = board ? BOARD_LIST_BUILT_ON_LOAD : { state: [], save: [] };
    expect(jsonDiff(loaded, { ...built, getView: { ...(built.getView as object), page: 0 } }, { ignore: rebuilt.state })).toEqual([]);

    const second = await saveProject(page);
    expect(jsonDiff(first.json, second.json, { ignore: [...NOT_COMPARED, ...rebuilt.save] })).toEqual([]);

    // Private projects are neither written to nor compared with the committed files.
    if (PRIVATE) return;
    const dir = path.join(FORMATS_DIR, first.json.version);
    const committed = path.join(dir, `${name}.json`);
    const committedState = path.join(dir, `${name}.expected.json`);
    if (WRITE_FORMATS) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(committed, first.buffer);
        fs.writeFileSync(committedState, prettyJson(loaded) + '\n');
        return;
    }
    // No board-mode file could be written while Save was disabled. While the test is
    // expected to fail, ending here lets it pass once Save works, so its expected
    // failure (below) reports the fix. Once it is no longer expected to fail, a
    // missing board-mode file fails at the next line, so the [fix] commit must write
    // it with SEESONG_WRITE_FORMATS=1.
    if (board && !fs.existsSync(committed) && test.info().expectedStatus === 'failed') return;
    expect(fs.existsSync(committed), `${path.relative(FORMATS_DIR, committed)} is committed (SEESONG_WRITE_FORMATS=1 writes it)`).toBe(true);
    expect(jsonDiff(readJson(committed), first.json, { ignore: ['date'], tolerance: timingTolerance })).toEqual([]);
    // On the keys the recorded state lists, as the committed-formats test reads
    // it, so a hook that later reads more doesn't force the files to be rewritten.
    const recorded = readJson(committedState);
    expect(jsonDiff(recorded, pickLike(loaded, recorded), { tolerance: timingTolerance })).toEqual([]);
}

test.describe('@migration round trips', () => {
    for (const name of specNames()) {
        const spec = loadSpec(name);
        if (spec.mode !== 'board') {
            test(`${name}: save, load in a fresh page, save again`, async ({ page }) => roundTrip(page, name, spec));
            continue;
        }
        // KD01, fixed (pending release): a board's history now begins with the board, so Save is there from the start.
        test(`${name}: save, load in a fresh page, save again`, {
            tag: ['@KD01', '@C12'],
        }, async ({ page }) => roundTrip(page, name, spec));
    }
});

test.describe('@migration canonical round trip', () => {
    // Open a file, save, and the saved project is the one the file said (src/project's `upgrade` is the pure
    // reading of the same file); open that save and save again and nothing changes. Every file there is.
    // The few values the app settles itself on opening (the view it lands on, canon entries kept within the
    // song) are listed, with the reason, under `roundTrip` in the file's expected state.
    for (const name of historicalNames()) {
        test(`${name}: what the app saves is the project the file says`, async ({ page }) => {
            const expected = expectedFor(name);
            await expectRoundTrip(page, fixtureText(name), { label: name, ignore: expected.roundTrip?.ignore });
        });
    }
    for (const { version, name, file } of formatFiles()) {
        test(`${version}/${name}: what the app saves is the project the file says`, async ({ page }) => {
            await expectRoundTrip(page, fs.readFileSync(file, 'utf8'), { label: `${version}/${name}` });
        });
    }
});

test.describe('@migration committed formats', () => {
    for (const { version, name, file, expected } of formatFiles()) {
        test(`${version}/${name} loads as recorded`, async ({ page }) => {
            test.skip(WRITE_FORMATS, 'the round trips are rewriting these files');
            const text = fs.readFileSync(file, 'utf8');
            await openApp(page);
            // Nothing is held, so what the file names is missing, with how to bring it back. A board made from cards
            // (format 0.2.1) has no song to add: the report says where its audio is made again.
            expect(await loadAndWait(page, text, { name: `${name}.json` })).toEqual([reportWithNothingHeld(text)]);
            await settle(page);
            await expectState(page, readJson(expected), `${version}/${name}`);
        });
    }
});
