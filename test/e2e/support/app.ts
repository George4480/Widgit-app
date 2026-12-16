import type { Page } from '@playwright/test';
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
