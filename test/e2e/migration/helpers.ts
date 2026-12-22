// Helpers for the save-format migration suite (test/e2e/migration.spec.ts).
//
// Fixtures live in test/fixtures/historical/ (fifteen files for the thirteen loader
// branches, plus four malformed files) with their expected state in
// expected/<name>.json. An expected file groups keys by test-hook accessor; only
// the keys it lists are compared, and keys starting with "_" are notes. Arrays are
// compared element by element with the same rule, so [{}, {}] checks a length of
// two. Its "report" key is not an accessor: it is the load report the file opens
// with, part by part ({ restored, repaired, missing, notes }) and without its first
// line of Restored (the steps and how many are timed), which the report's reader
// checks against the accessors themselves.

import fs from 'node:fs';
import path from 'node:path';
import type { Dialog, Page } from '@playwright/test';
import { expect } from '../support/test';
import { captureDownload, hook, loadProject, openApp, reportOf, untilOpened } from '../support/app';
import { ROOT, defineCanvasReady } from '../support/fixtures';
import { differences, FORMAT_VERSION, upgrade, VOLATILE } from '../../../src/project';

export const HISTORICAL_DIR = path.join(ROOT, 'test/fixtures/historical');
export const EXPECTED_DIR = path.join(HISTORICAL_DIR, 'expected');
export const FORMATS_DIR = path.join(ROOT, 'test/fixtures/formats');

/** SEESONG_WRITE_FORMATS=1: the round trips write test/fixtures/formats/<version>/ instead of comparing. */
export const WRITE_FORMATS = process.env.SEESONG_WRITE_FORMATS === '1';

export const readJson = (file: string): any => JSON.parse(fs.readFileSync(file, 'utf8'));

/** A historical fixture's file text, exactly as committed. */
export const fixtureText = (name: string): string => fs.readFileSync(path.join(HISTORICAL_DIR, `${name}.json`), 'utf8');
export const expectedFor = (name: string): any => readJson(path.join(EXPECTED_DIR, `${name}.json`));

/** Historical fixtures (f01...) by name, in order. */
export function historicalNames(): string[] {
    return fs.readdirSync(HISTORICAL_DIR).filter((f) => /^f\d\d-.*\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();
}

/** Every committed save file under test/fixtures/formats/<version>/, with its expected state. */
export function formatFiles(): { version: string; name: string; file: string; expected: string }[] {
    if (!fs.existsSync(FORMATS_DIR)) return [];
    return fs.readdirSync(FORMATS_DIR).sort().flatMap((version) => {
        const dir = path.join(FORMATS_DIR, version);
        if (!fs.statSync(dir).isDirectory()) return [];
        return fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.expected.json')).sort().map((f) => ({
            version, name: f.slice(0, -5), file: path.join(dir, f), expected: path.join(dir, `${f.slice(0, -5)}.expected.json`),
        }));
    });
}

/** The state accessors an expected file may name. All take no arguments. */
export const ACCESSORS = ['getView', 'getOrder', 'getTimings', 'getPages', 'getStyle', 'getStages', 'getRound', 'getCanon', 'getTiming', 'getSongVersions', 'getPageBoxes'] as const;
export type Accessor = (typeof ACCESSORS)[number];
const isAccessor = (k: string): k is Accessor => (ACCESSORS as readonly string[]).includes(k);

export function accessor(page: Page, name: Accessor): Promise<unknown> {
    return hook(page, name as 'getView');
}

export async function readState(page: Page, names: readonly Accessor[] = ACCESSORS): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    for (const name of names) out[name] = await accessor(page, name);
    return out;
}

/** File names as the app's messages list them: "a", "a and b", "a, b and c"; more than three, three and a count. */
export function quotedNames(names: string[]): string {
    const q = names.map((n) => `"${n}"`);
    if (q.length > 3) return `${q.slice(0, 3).join(', ')} and ${q.length - 3} more`;
    return q.length <= 1 ? q.join('') : `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}`;
}

/**
 * What the load report says of a project's board and songs, by the names of their files (reportOf puts each in its
 * part). Written out here, not taken from the app, so a test compares the app's words with words it states itself.
 */
export const SAID = {
    /** Restored: a board held put every page's picture back. */
    picturesFrom: (board: string[]) => `The pictures, from ${quotedNames(board)}.`,
    /** Missing: no board was held, so the report names the one to drop on the page. */
    picturesToDrop: (board: string[]) => `The pictures. Drop ${quotedNames(board)} on the page to put them back.`,
    /** Missing: a board held may be the one a project from before boards were named by content was made from. */
    picturesAsked: (board: string[]) => `The pictures. You will be asked next whether to use ${quotedNames(board)} for them.`,
    /** Restored: a track held, by its name. */
    track: (which: 'vocal' | 'backing', name: string) => `The ${which} track, "${name}".`,
    /** Missing: the tracks the project names and nothing is held for, with how to add them. */
    tracksToAdd: ({ vocal, backing }: { vocal?: string; backing?: string }) => {
        const named = [vocal && `the vocal track, "${vocal}"`, backing && `the backing track, "${backing}"`].filter(Boolean);
        const it = named.length === 1 ? 'it' : 'them';
        const which = named.join(', and ');
        return `${which.charAt(0).toUpperCase()}${which.slice(1)}. To add ${it}, reload See Song, add ${it} at the Upload step, then open this project again.`;
    },
    /** Missing: a project timed against a song its file does not name (one from before songs were named). */
    unnamedSong: 'The song this project was timed against. To add it, reload See Song, add it at the Upload step, then open this project again.',
    /** Missing: the song held for the players is another recording than the one the cues were timed against, which is named. */
    otherRecording: (timedAgainst: string) =>
        `The song loaded now is not the recording this project was timed against ("${timedAgainst}"), so its cues may not line up with it.`,
    /** Missing: a board made from cards has no song file to add; its audio is made in Create. */
    madeInCreate: 'This board was made from cards in Create. Open it there, from the same cards, to make its audio again.',
};

/**
 * What the report says of a saved project opened with nothing held, from what the file says it was made from: the board
 * to drop on the page and the tracks to add. A printable board has neither, and a board made from cards in Create has
 * its audio made there.
 */
export function reportWithNothingHeld(text: string): string {
    const file = JSON.parse(text);
    if (file.mode === 'board') return reportOf(file.songTitle);
    if (file.resources?.length > 0) return reportOf(file.songTitle, { missing: [SAID.madeInCreate] });
    const s = file.sourceFiles;
    const board: string[] = s.pdfName ? [s.pdfName] : s.imageNames;
    return reportOf(file.songTitle, { missing: [SAID.picturesToDrop(board), SAID.tracksToAdd({ vocal: s.audioVocalName || undefined, backing: s.audioBackingName || undefined })] });
}

/**
 * Load a project file with the Load button's file input and wait, at most `timeout` ms, for the load to end
 * (untilOpened): the report on the project, read and closed with OK, or the alert that said it was not opened. Accepts
 * every alert on the way and returns their messages, with the report last, as reportOf writes it.
 */
export async function loadAndWait(page: Page, text: string, opts: { name?: string; timeout?: number } = {}): Promise<string[]> {
    const messages: string[] = [];
    const onDialog = async (d: Dialog) => {
        messages.push(d.message());
        await d.accept().catch(() => undefined);
    };
    page.on('dialog', onDialog);
    try {
        await loadProject(page, text, opts.name ?? 'project.json');
        await untilOpened(page, messages, opts.timeout ?? 15_000);
    } finally {
        page.off('dialog', onDialog);
    }
    return messages;
}

/** Wait for the delayed set-up of the view a load opened on, so nothing runs after the checks. */
export async function settle(page: Page): Promise<void> {
    const { view } = await hook(page, 'getView');
    if (view === 'define-symbols-view') {
        await defineCanvasReady(page);                     // resizeCanvas, 50 ms after switchView
    } else if (view === 'order-view') {
        await page.waitForFunction(() => {                 // setupOrderView, 50 ms after switchView
            const c = document.getElementById('order-canvas') as HTMLCanvasElement | null;
            const box = document.getElementById('order-canvas-container');
            return !!c && !!box && box.clientWidth > 0 && Math.abs(c.width - box.clientWidth) <= 1;
        });
    } else if (view === 'result-view') {
        // setupResultView builds the trigger strips once every tile image has decoded.
        const { count } = await hook(page, 'getOrder');
        await expect(page.locator('#canon-loop-strip .trigger-tile')).toHaveCount(count);
    }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** `actual` cut down to the keys `shape` lists (recursively); "_" keys are skipped. */
export function pickLike(actual: unknown, shape: unknown): unknown {
    if (Array.isArray(shape)) {
        return Array.isArray(actual) ? actual.map((a, i) => (i < shape.length ? pickLike(a, shape[i]) : a)) : actual;
    }
    if (isObject(shape)) {
        if (!isObject(actual)) return actual;
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(shape)) if (!k.startsWith('_')) out[k] = pickLike(actual[k], shape[k]);
        return out;
    }
    return actual;
}

/** `shape` without its "_" notes. */
export function withoutNotes(shape: unknown): unknown {
    if (Array.isArray(shape)) return shape.map(withoutNotes);
    if (isObject(shape)) {
        return Object.fromEntries(Object.entries(shape).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [k, withoutNotes(v)]));
    }
    return shape;
}

/** Compare every accessor group an expected file lists (soft, so all differences show). */
export async function expectState(page: Page, expected: Record<string, unknown>, label: string): Promise<void> {
    for (const [group, shape] of Object.entries(expected)) {
        if (!isAccessor(group)) continue;
        expect.soft(pickLike(await accessor(page, group), shape), `${label}: ${group}`).toEqual(withoutNotes(shape));
    }
}

/**
 * Save with the Save button. An untimed project raises the sync-issues warning
 * first (confirmExport); "Export Anyway" goes on to save, as a teacher would.
 */
export async function saveAnyway(page: Page): Promise<any> {
    const file = await captureDownload(page, async () => {
        await page.locator('#btn-global-save').click();
        // confirmExport appends the warning synchronously in the click handler.
        const proceed = page.locator('.warning-modal-overlay .warning-modal-buttons button', { hasText: 'Export Anyway' });
        if (await proceed.isVisible()) await proceed.click();
    });
    return JSON.parse(file.buffer.toString('utf8'));
}

/**
 * Differences between two JSON values, as "path: a != b" lines. `ignore` names
 * paths to skip (e.g. "date", "scaffold.selectedAssignmentLevel"); `tolerance`
 * gives the allowed numeric difference at a path.
 */
export function jsonDiff(
    a: unknown, b: unknown,
    opts: { ignore?: string[]; tolerance?: (path: string) => number } = {},
    at = '',
): string[] {
    const show = (v: unknown) => { const s = JSON.stringify(v) ?? 'undefined'; return s.length > 60 ? `${s.slice(0, 57)}...` : s; };
    if (typeof a === 'number' && typeof b === 'number') {
        return Math.abs(a - b) <= (opts.tolerance?.(at) ?? 0) ? [] : [`${at}: ${a} != ${b}`];
    }
    if (Array.isArray(a) && Array.isArray(b)) {
        const out = a.length === b.length ? [] : [`${at}: ${a.length} items != ${b.length} items`];
        for (let i = 0; i < Math.min(a.length, b.length); i++) out.push(...jsonDiff(a[i], b[i], opts, `${at}[${i}]`));
        return out;
    }
    if (isObject(a) && isObject(b)) {
        const out: string[] = [];
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
            const p = at ? `${at}.${k}` : k;
            if (opts.ignore?.includes(p)) continue;
            if (!(k in a)) out.push(`${p}: only in the second (${show(b[k])})`);
            else if (!(k in b)) out.push(`${p}: only in the first (${show(a[k])})`);
            else out.push(...jsonDiff(a[k], b[k], opts, p));
        }
        return out;
    }
    return Object.is(a, b) ? [] : [`${at}: ${show(a)} != ${show(b)}`];
}

/**
 * Chromium keeps media time in whole microseconds, so each build's recorded tap
 * time is within 1 us of its target, and two builds of a project can differ by up
 * to 2 us. Used only against the committed files: a round trip within one build
 * compares exactly.
 */
export const timingTolerance = (p: string) => (/^timings\[\d+\]\.(st|et)$|^getTimings\[\d+\]\.(start|end)$/.test(p) ? 2e-6 : 0);

/**
 * The canonical round trip, in the app. What the app saves after opening `text` is
 * the project the file says it is, and opening that save and saving again changes
 * nothing. "The same" is `canonical` (src/project/canonical.ts): only the volatile
 * fields (the date, the names files had) are left out.
 *
 * What the file says is the file itself when it is already in the current format
 * (so nothing the app's own writer does can hide a difference), and otherwise
 * src/project's `upgrade`, the loader's own reading of it run on its own. The
 * committed 0.1.0 files are also held to what they were written as by the unit
 * tests (test/unit/project-model.test.ts).
 *
 * `ignore` names paths (dotted, `*` for any key, an array position written as its
 * number) where the app settles a value itself when it opens the file, so the save
 * says something else than the file did. Each is explained in the expected file's
 * `roundTrip`. Keep it to those: anything else the app changes is a difference.
 */
export async function expectRoundTrip(page: Page, text: string, opts: { label: string; ignore?: string[] }): Promise<void> {
    const { label } = opts;
    const volatile = [...VOLATILE, ...(opts.ignore ?? [])];
    const file = JSON.parse(text);
    const expected = file.version === FORMAT_VERSION ? file : upgrade(file, { date: '2026-01-01T00:00:00.000Z' });
    expect(expected, `${label} is a project`).not.toBeNull();

    await openApp(page);
    await loadAndWait(page, text, { name: `${label.replace(/\W+/g, '-')}.json` });
    await settle(page);
    const once = await saveAnyway(page);
    expect(differences(once, expected, volatile), `${label}: what the app saves after opening it, against what the file says`).toEqual([]);

    await openApp(page);
    await loadAndWait(page, JSON.stringify(once), { name: `${label.replace(/\W+/g, '-')}-saved.json` });
    await settle(page);
    const twice = await saveAnyway(page);
    expect(differences(twice, once, volatile), `${label}: opening that save and saving again`).toEqual([]);
}

