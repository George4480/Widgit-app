// Save-format migration suite (Release 0).
//
// Every format the app has ever saved must still load. test/fixtures/historical/
// holds fifteen hand-built files for the thirteen loader branches (each mirrors
// the save code at the commits named in its expected file), plus four malformed
// files; expected/<name>.json is the state each must load as, read through the
// test hook. The round trips save
// every reference project, load it in a fresh page and save it again, and commit
// the first file under test/fixtures/formats/<version>/, so each later release's
// format joins the set that must keep loading.
//
// Save is saveProjectJson (index.tsx:7859); load is handleProjectLoadFile
// (index.tsx:7931), which ends with an alert, so a test waits for that alert.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './support/test';
import { hook, openApp, saveProject } from './support/app';
import { PRIVATE, PRIVATE_DIR, boardFiles, fixtureFile, uploadFiles } from './support/fixtures';
import { buildProject, loadSpec, specNames, type ProjectSpec } from './support/project';
import {
    FORMATS_DIR, WRITE_FORMATS, expectState, expectedFor, fixtureText, formatFiles, historicalNames, jsonDiff,
    loadAndWait, loadedMessage, pickLike, readJson, readState, saveAnyway, settle, timingTolerance, withoutNotes,
    type Accessor,
} from './migration/helpers';

const titleOf = (text: string): string => JSON.parse(text).songTitle;

test.describe('@migration historical fixtures', () => {
    for (const name of historicalNames()) {
        test(`${name} loads as recorded`, async ({ page }) => {
            const text = fixtureText(name);
            const expected = expectedFor(name);
            await openApp(page);
            expect(await loadAndWait(page, text, { name: `${name}.json` })).toEqual([loadedMessage(titleOf(text))]);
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
        expect(await loadAndWait(page, text, { name: 'f02-all-empty.json' })).toEqual([loadedMessage(titleOf(text))]);
        await settle(page);
        // No reading order is migrated, so the flat list falls back to every tile
        // of every page (effectiveSequence); getOrder shows only its length.
        const file = JSON.parse(text) as { pages: { symbols: { x: number; y: number }[] }[] };
        const inPageOrder = file.pages.flatMap((p, pi) => p.symbols.map((s) => ({ page: pi, x: s.x, y: s.y })));
        expect(await hook(page, 'getFlatSources')).toEqual(inPageOrder);
    });

    test.fail('f01-base keeps its unordered page 2 in the song, in page order, as 252ddca played it', {
        tag: ['@known-defect', '@KD53', '@C12'],
        annotation: {
            type: 'known-defect',
            description: 'ensureGlobalSequence (index.tsx 3276-3288) migrates only non-empty legacy page sequences, so a page the old app played in page order is dropped from the song, and the load still reports success. Found in Release 0.',
        },
    }, async ({ page }) => {
        const text = fixtureText('f01-base');
        await openApp(page);
        expect(await loadAndWait(page, text, { name: 'f01-base.json' })).toEqual([loadedMessage(titleOf(text))]);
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
    test.fail('m1-no-pages leaves the open project untouched', {
        tag: ['@known-defect', '@KD32', '@C12'],
        annotation: {
            type: 'known-defect',
            description: 'A file without `pages` is half-applied: the title, mode, style, grid settings, stages and latency are replaced, then `appState.pages = []` (index.tsx 7980) empties the open project and `for (const pageData of data.pages)` throws (index.tsx 7981). The open project is left with no pages, while its tile list and order still refer to them.',
        },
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

    test.fail('m2-bad-image loads with a placeholder', {
        tag: ['@known-defect', '@KD33', '@C12'],
        annotation: {
            type: 'known-defect',
            description: 'An undecodable custom picture hangs the load: the loader awaits its onload with no onerror (index.tsx 8007), and an undecodable picture never fires onload.',
        },
    }, async ({ page }) => {
        const text = fixtureText('m2-bad-image');
        await openApp(page);
        // A bounded wait: a load that has not finished in 3 s counts as the failure.
        expect(await loadAndWait(page, text, { name: 'm2-bad-image.json', timeout: 3_000 })).toContain(loadedMessage(titleOf(text)));
        await settle(page);
        await expectState(page, expectedFor('m2-bad-image'), 'm2-bad-image');
    });

    test.fail('m3-bad-steps keeps each timing with its tile', {
        tag: ['@known-defect', '@KD34', '@C12'],
        annotation: {
            type: 'known-defect',
            description: 'Steps that point at missing tiles shift the timings: they are dropped from the tile list, but the saved timings are still applied by position (index.tsx 8033-8044), so later tiles take earlier tiles\' timings.',
        },
    }, async ({ page }) => {
        const text = fixtureText('m3-bad-steps');
        await openApp(page);
        expect(await loadAndWait(page, text, { name: 'm3-bad-steps.json' })).toContain(loadedMessage(titleOf(text)));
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
    test.fail('f01-base loaded after f13-current gives the keys it lacks their defaults', {
        tag: ['@known-defect', '@KD35', '@C12'],
        annotation: {
            type: 'known-defect',
            description: 'Keys a loaded file lacks keep the previously open project\'s values: the loader spreads the file\'s styleConfig over the open project\'s (index.tsx 7957), round and canon options included, and keeps the open gridConfig and latency when the file has none (7963, 7969; f01-base has both, so this test does not exercise them). The scaffold (normalizeScaffold, index.tsx 61-63) and the round loop (8034) already fall back to the defaults.',
        },
    }, async ({ page }) => {
        await openApp(page);
        await loadAndWait(page, fixtureText('f13-current'));
        await settle(page);
        const text = fixtureText('f01-base');
        expect(await loadAndWait(page, text, { name: 'f01-base.json' })).toEqual([loadedMessage(titleOf(text))]);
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
 * (index.tsx:8035-8038); a board built in the app has none, because only the
 * Order and Sync views build it. So after a load every tile has an untimed entry,
 * and the second save lists their zero timings.
 */
const BOARD_LIST_BUILT_ON_LOAD = { state: ['getOrder.count', 'getTimings', 'getStages.tiles'], save: ['timings'] };

/** A file a spec names, found as buildProject finds it (test/private first in private runs). */
function specFile(rel: string): string {
    if (PRIVATE && fs.existsSync(path.join(PRIVATE_DIR, rel))) return path.join(PRIVATE_DIR, rel);
    return fixtureFile(rel);
}

/** The board and songs a spec was built from, in buildProject's upload order. */
function sourceFiles(spec: ProjectSpec): string[] {
    if (spec.mode === 'board') return [];
    const audio = [spec.audio?.full, spec.audio?.backing].filter((f): f is string => !!f).map(specFile);
    const board = spec.boardFiles ? spec.boardFiles.map(specFile) : boardFiles(spec.board!);
    return [...board, ...audio];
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

    // A fresh page. handleProjectLoadFile never reads the board (pages become
    // placeholders) but wires up the uploaded audio, and Save lists the
    // uploaded names in sourceFiles, so both go in first, as the app expects.
    await openApp(page);
    const upload = sourceFiles(spec);
    if (upload.length) await uploadFiles(page, upload);
    await expect.poll(() => hook(page, 'getFiles')).toEqual(files);
    expect(await loadAndWait(page, first.buffer.toString('utf8'), { name: first.name })).toEqual([loadedMessage(spec.title)]);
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
        test.fail(`${name}: save, load in a fresh page, save again`, {
            tag: ['@known-defect', '@KD01', '@C12'],
            annotation: {
                type: 'known-defect',
                description: 'Save stays disabled in board mode until the first undo snapshot: only updateUndoRedoUI (index.tsx 8203) enables it, and no board-mode action takes a snapshot, so a new board can\'t be saved.',
            },
        }, async ({ page }) => roundTrip(page, name, spec));
    }
});

test.describe('@migration committed formats', () => {
    for (const { version, name, file, expected } of formatFiles()) {
        test(`${version}/${name} loads as recorded`, async ({ page }) => {
            test.skip(WRITE_FORMATS, 'the round trips are rewriting these files');
            const text = fs.readFileSync(file, 'utf8');
            await openApp(page);
            expect(await loadAndWait(page, text, { name: `${name}.json` })).toEqual([loadedMessage(titleOf(text))]);
            await settle(page);
            await expectState(page, readJson(expected), `${version}/${name}`);
        });
    }
});
