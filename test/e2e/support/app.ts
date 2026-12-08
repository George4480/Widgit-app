import type { Page } from '@playwright/test';
import type { SeeSongTestApi } from '../../../src/testing/hooks';

type Api = SeeSongTestApi;
type Method = { [K in keyof Api]: Api[K] extends (...args: any[]) => any ? K : never }[keyof Api];

/** Load the app and wait until init() has finished and the test hook is installed. */
export async function openApp(page: Page, path = '/'): Promise<void> {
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
