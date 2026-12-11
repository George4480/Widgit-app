// Helpers for the save-format migration suite (test/e2e/migration.spec.ts).
//
// Fixtures live in test/fixtures/historical/ (fifteen files for the thirteen loader
// branches, plus four malformed files) with their expected state in
// expected/<name>.json. An expected file groups keys by test-hook accessor; only
// the keys it lists are compared, and keys starting with "_" are notes. Arrays are
// compared element by element with the same rule, so [{}, {}] checks a length of
// two.

import fs from 'node:fs';
import path from 'node:path';
import type { Dialog, Page } from '@playwright/test';
import { expect } from '../support/test';
import { captureDownload, hook, loadProject, openApp } from '../support/app';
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
export const ACCESSORS = ['getView', 'getOrder', 'getTimings', 'getPages', 'getStyle', 'getStages', 'getRound', 'getCanon', 'getTiming'] as const;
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

/**
 * handleProjectLoadFile always ends with one of these alerts, so seeing one means
 * the load has finished (or failed).
 */
const LOAD_ENDED = /loaded successfully!|^Failed to parse project file|^Invalid project file/;
/**
 * The message a successful load ends with. With `restoredFrom` (the names of the
 * board files, as quotedNames writes them) the board was held and every page took
 * its picture from it, so the message says so instead of asking for the files.
 */
export const loadedMessage = (title: string, restoredFrom?: string) => restoredFrom === undefined
    ? `Project "${title}" loaded successfully! If you'd like to restore the original full-resolution background templates, please drop the corresponding source PDF or image files on the creator area.`
    : `Project "${title}" loaded successfully! The pictures were restored from ${restoredFrom}.`;

/** File names as the app's messages list them: "a", "a and b", "a, b and c"; more than three, three and a count. */
export function quotedNames(names: string[]): string {
    const q = names.map((n) => `"${n}"`);
    if (q.length > 3) return `${q.slice(0, 3).join(', ')} and ${q.length - 3} more`;
    return q.length <= 1 ? q.join('') : `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}`;
}

/**
 * Load a project file with the Load button's file input and wait, at most
 * `timeout` ms, for the alert that ends the load. Accepts every alert on the way
 * and returns their messages.
 */
export async function loadAndWait(page: Page, text: string, opts: { name?: string; timeout?: number } = {}): Promise<string[]> {
    const timeout = opts.timeout ?? 15_000;
    const messages: string[] = [];
    let ended!: () => void;
    const end = new Promise<void>((resolve) => (ended = resolve));
    const onDialog = async (d: Dialog) => {
        messages.push(d.message());
        await d.accept().catch(() => undefined);
        if (LOAD_ENDED.test(d.message())) ended();
    };
    page.on('dialog', onDialog);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        await loadProject(page, text, opts.name ?? 'project.json');
        await Promise.race([end, new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(
                `the load did not finish within ${timeout / 1000} s (alerts so far: ${JSON.stringify(messages)})`)), timeout);
        })]);
    } finally {
        clearTimeout(timer);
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
