import type { Dialog, FileChooser, Page } from '@playwright/test';
import { stepsLine } from '../../../src/project';
import type { SeeSongTestApi } from '../../../src/testing/hooks';

type Api = SeeSongTestApi;
type Method = { [K in keyof Api]: Api[K] extends (...args: any[]) => any ? K : never }[keyof Api];

/**
 * Where the app is served: /resource-creator/ (it was /seesong/ until 2026-12-15, which now forwards). A build from before the app moved is at /, so the scripts
 * that run older builds (npm run compat-check, npm run bench) set SEESONG_APP_PATH for each one.
 * A test that loads the app itself, not through openApp, uses this and never writes the address.
 */
export const APP_PATH = process.env.SEESONG_APP_PATH || '/resource-creator/';

/** Load the app and wait until init() has finished and the test hook is installed. */
export async function openApp(page: Page, path = APP_PATH): Promise<void> {
    await page.goto(path);
    await page.waitForFunction(() => !!(window as any).__seesongTest);
    await page.evaluate(() => (window as any).__seesongTest.ready);
}

/** Call one method of window.__seesongTest in the page and return its (JSON) result. */
export function hook<K extends Method>(
    page: Page, name: K, ...args: Parameters<Extract<Api[K], (...a: any[]) => any>>
): Promise<Awaited<ReturnType<Extract<Api[K], (...a: any[]) => any>>>> {
    return page.evaluate(
        ({ name, args }) => (window as any).__seesongTest[name](...args),
        { name, args: args as unknown[] },
    );
}

/** The undo and redo history, read through the hook. */
export function undoInfo(page: Page): Promise<{ depth: number; redoDepth: number; sizes: number[] }> {
    return page.evaluate(() => {
        const u = (window as any).__seesongTest.undo;
        return { depth: u.depth(), redoDepth: u.redoDepth(), sizes: u.sizes() };
    });
}

/** Decode a PNG data URL in the page and return its size. */
export function pngSize(page: Page, dataUrl: string): Promise<{ w: number; h: number }> {
    return page.evaluate(async (src) => {
        const im = new Image();
        im.src = src;
        await im.decode();
        return { w: im.naturalWidth, h: im.naturalHeight };
    }, dataUrl);
}

/** A data URL's bytes. */
export function dataUrlBytes(dataUrl: string): Buffer {
    return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

/** A file the app offered for download (an <a download> click), read into memory. */
export interface Downloaded { name: string; buffer: Buffer }

/** Run an action that makes the app download one file, and return that file. */
export async function captureDownload(page: Page, action: () => Promise<unknown>, timeout = 60_000): Promise<Downloaded> {
    const pending = page.waitForEvent('download', { timeout });
    try {
        await action();
    } catch (e) {
        pending.catch(() => {}); // nothing will be downloaded now
        throw e;
    }
    const d = await pending;
    const path = await d.path();
    const fs = await import('node:fs');
    return { name: d.suggestedFilename(), buffer: fs.readFileSync(path!) };
}

/**
 * The app's own confirmation dialog (showConfirm), which it appends to <body>.
 * The video-import pickers share its class but sit inside <main>, hidden.
 * Native alert()s are separate.
 */
export function confirmDialog(page: Page) {
    const overlay = page.locator('body > .warning-modal-overlay');
    return {
        overlay,
        title: overlay.locator('.warning-modal-title'),
        body: overlay.locator('.warning-modal-body'),
        /** The first button: Cancel (or the dialog's own cancel text). It has focus when the dialog opens. */
        cancel: overlay.locator('.warning-modal-buttons button').first(),
        /** The second button: the action itself. */
        confirm: overlay.locator('.warning-modal-buttons button').nth(1),
    };
}

/** Save the open project with the Save button and return the file and its parsed JSON. */
export async function saveProject(page: Page): Promise<Downloaded & { json: any }> {
    const file = await captureDownload(page, () => page.locator('#btn-global-save').click());
    return { ...file, json: JSON.parse(file.buffer.toString('utf8')) };
}

/**
 * Drop files on an element as the browser delivers a file drop: dragenter,
 * dragover, then drop, the files in the events' dataTransfer. Resolves to whether
 * the app took the drop (cancelled the event), as opposed to leaving it to the browser.
 */
export async function dropFiles(
    page: Page, selector: string, files: { path?: string; buffer?: Buffer; name: string; mimeType: string }[],
): Promise<boolean> {
    const fs = await import('node:fs');
    const payload = files.map((f) => ({ name: f.name, type: f.mimeType, base64: (f.buffer ?? fs.readFileSync(f.path!)).toString('base64') }));
    return page.evaluate(({ selector, payload }) => {
        const target = document.querySelector(selector);
        if (!target) throw new Error(`nothing matches ${selector}`);
        const data = new DataTransfer();
        for (const f of payload) data.items.add(new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
        let taken = false;
        for (const type of ['dragenter', 'dragover', 'drop']) {
            const event = new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true });
            target.dispatchEvent(event);
            if (type === 'drop') taken = event.defaultPrevented;
        }
        return taken;
    }, { selector, payload });
}

/**
 * Drag something over an element and drop it there, and report whether the page cancelled
 * the dragover and the drop. A browser opens a file dropped where the page does not cancel
 * both, leaving the app (and the open project) for the file. `files` are dragged as files;
 * `text` is dragged as the page's own elements are (text, no files).
 */
export async function dragOutcome(
    page: Page, selector: string, what: { files: { name: string; mimeType: string }[] } | { text: string },
): Promise<{ over: boolean; drop: boolean }> {
    return page.evaluate(({ selector, what }) => {
        const target = document.querySelector(selector);
        if (!target) throw new Error(`nothing matches ${selector}`);
        const data = new DataTransfer();
        if ('files' in what) for (const f of what.files) data.items.add(new File(['x'], f.name, { type: f.mimeType }));
        else data.setData('text/plain', what.text);
        const out = { over: false, drop: false };
        for (const type of ['dragenter', 'dragover', 'drop']) {
            const event = new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true });
            target.dispatchEvent(event);
            if (type === 'dragover') out.over = event.defaultPrevented;
            if (type === 'drop') out.drop = event.defaultPrevented;
        }
        return out;
    }, { selector, what });
}

/** Load a project file through the Load button's file input, as a teacher would. */
export async function loadProject(page: Page, json: unknown, name = 'project.json'): Promise<void> {
    const buffer = Buffer.from(typeof json === 'string' ? json : JSON.stringify(json));
    await page.locator('#input-global-load').setInputFiles({ name, mimeType: 'application/json', buffer });
}

/** Press Save all (the package, slice A+) and take the `.seesong` file it downloads. */
export async function saveAll(page: Page): Promise<Downloaded> {
    return captureDownload(page, async () => {
        await page.locator('#btn-global-save-package').click();
        // confirmExport appends its warning synchronously in the click handler.
        const proceed = page.locator('.warning-modal-overlay .warning-modal-buttons button', { hasText: 'Export Anyway' });
        if (await proceed.isVisible()) await proceed.click();
    });
}

/** A load that did not open the project ends with one of these alerts. */
const NOT_OPENED = /was not opened|^Failed to parse project file|^Invalid project file/;
/**
 * A build from before the load report (an older build, run by npm run compat-check or npm run bench) ended a load that
 * opened with an alert saying so.
 */
const OPENED_BEFORE_REPORT = /loaded successfully!/;
/** What a build says when a project has opened: the report's title (readReport), or an older build's alert. */
export const OPENED = /loaded successfully!|^(Project ".*"|The project) is open\.$/m;

/** The report's parts, in the order the dialog shows them, with their headings. */
const REPORT_PARTS = [['restored', 'Restored'], ['repaired', 'Repaired'], ['missing', 'Missing'], ['notes', 'Notes']] as const;
export type ReportPart = (typeof REPORT_PARTS)[number][0];

/**
 * The report on a project that opened, as the tests compare it: its title, then one line for each part with anything
 * in it, its items joined by " | " ("Missing: a | b"). Restored's first item, which counts the steps, is left out:
 * readReport checks it against the project that opened before it gives the rest.
 */
export function reportOf(title: string, parts: Partial<Record<ReportPart, readonly string[]>> = {}): string {
    const lines = [title ? `Project "${title}" is open.` : 'The project is open.'];
    for (const [part, heading] of REPORT_PARTS) {
        const items = parts[part] ?? [];
        if (items.length > 0) lines.push(`${heading}: ${items.join(' | ')}`);
    }
    return lines.join('\n');
}

/**
 * Read the report on the project that has just opened, as reportOf writes it, then close it with OK, as a teacher
 * would. Its first line must count the steps the project opened with (the tiles, for a printable board), as the app
 * holds them now.
 */
export async function readReport(page: Page): Promise<string> {
    const dialog = page.locator('#load-report');
    const read = await dialog.evaluate((el) => ({
        title: el.querySelector('#load-report-title')?.textContent ?? '',
        parts: [...el.querySelectorAll<HTMLElement>('section[data-part]')].map((s) => ({
            heading: s.querySelector('h4')?.textContent ?? '',
            items: [...s.querySelectorAll('li')].map((li) => li.textContent ?? ''),
        })),
    }));
    const [view, pages, timings] = await Promise.all([hook(page, 'getView'), hook(page, 'getPages'), hook(page, 'getTimings')]);
    const counted = stepsLine({
        mode: view.mode, pages: pages.length, tiles: pages.reduce((n, p) => n + p.tiles.length, 0),
        steps: timings.length, timed: timings.filter((t) => t.start > 0 || t.end > 0).length,
    });
    const restored = read.parts[0];
    if (restored?.heading !== 'Restored' || restored.items[0] !== counted) {
        throw new Error(`The report should begin "Restored: ${counted}" (the project as it opened), not ${JSON.stringify(read.parts[0])}`);
    }
    restored.items.shift();
    const text = [read.title, ...read.parts.filter((p) => p.items.length > 0).map((p) => `${p.heading}: ${p.items.join(' | ')}`)].join('\n');
    await dialog.getByRole('button', { name: 'OK' }).click();
    await dialog.waitFor({ state: 'detached' });
    return text;
}

/**
 * Wait, at most `timeout` ms, for a load to end, with `said` collecting the page's alerts (the caller accepts them):
 * the report on a project that opened is read into `said` (readReport) and closed; an alert that the file was not
 * opened, or an older build's alert that it was, ends it too. `onEnded` is called as soon as the end is seen, before the
 * report is read. Polled, so neither ending is waited for in a way that is left running once the other has come.
 */
export async function untilOpened(page: Page, said: string[], timeout: number, onEnded?: () => void): Promise<void> {
    const until = Date.now() + timeout;
    const report = page.locator('#load-report');
    for (;;) {
        if (said.some((m) => NOT_OPENED.test(m) || OPENED_BEFORE_REPORT.test(m))) {
            onEnded?.();
            return;
        }
        if (await report.isVisible()) {
            onEnded?.();
            said.push(await readReport(page));
            return;
        }
        if (Date.now() > until) throw new Error(`the load did not finish within ${timeout / 1000} s: ${JSON.stringify(said)}`);
        await page.waitForTimeout(20);
    }
}

/**
 * Choose a file with Load, as a teacher would, and collect what the page says until it says the file opened or was
 * not opened (untilOpened): a project file or a package, whatever its name. `onChosen` is called once the page has
 * the file, and `onEnded` once it has said how the open ended.
 */
export async function openFile(
    page: Page, file: ChosenFile, timeout = 60_000, onChosen?: () => void, onEnded?: () => void,
): Promise<string[]> {
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-global-load').click();
    return openChosen(page, await chooser, file, timeout, onChosen, onEnded);
}

/** A file to choose: its path, or its name, type and bytes. */
type ChosenFile = { name: string; mimeType: string; buffer: Buffer } | string;

/** Give `file` to the Load button's chooser, already open, and collect what the page says, as openFile does. */
export async function openChosen(
    page: Page, chooser: FileChooser, file: ChosenFile, timeout = 60_000, onChosen?: () => void, onEnded?: () => void,
): Promise<string[]> {
    const messages: string[] = [];
    const onDialog = async (d: Dialog) => {
        messages.push(d.message());
        await d.accept().catch(() => undefined);
    };
    page.on('dialog', onDialog);
    try {
        await chooser.setFiles(file);
        // The file is in the page now (a large one takes a while to get there from the test); the page has it from here.
        onChosen?.();
        await untilOpened(page, messages, timeout, onEnded);
    } finally {
        page.off('dialog', onDialog);
    }
    return messages;
}
