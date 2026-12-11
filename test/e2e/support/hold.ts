// Hold one step of what the app does with a file, so a test can do something else at a
// chosen moment of it.
//
// A board dropped on an open project is handled in steps: the file is identified by
// its contents, its pages are measured to see what it can restore, and then the pages
// are drawn and swapped in. Each of those reads the file's bytes (Blob.arrayBuffer), in
// that order, so holding the Nth read of a file holds the app at the start of the Nth
// step. This is how a test makes "another project was opened meanwhile" or "a recording
// started meanwhile" happen at a known place instead of by luck.

import type { Page } from '@playwright/test';

export interface FileHold {
    /** Resolves once the app has reached the held read. */
    reached(): Promise<void>;
    /** Let it go on (and every later read of the file). */
    release(): Promise<void>;
}

/**
 * Hold the read of the file called `name` that comes after `skip` others. The reads
 * before it, and after the release, are not touched.
 *
 * For a board PDF dropped on a project: read 0 identifies it, read 1 is the matcher
 * measuring its pages (only for a file that could be the board), and read 2 draws the
 * pages to swap in. A project file is read as text, once: hold it with `method` 'text'.
 */
export async function holdFileRead(page: Page, name: string, skip: number, method: 'arrayBuffer' | 'text' = 'arrayBuffer'): Promise<FileHold> {
    await page.evaluate(({ name, skip, method }) => {
        const w = window as unknown as { __hold?: { reached: boolean; release: () => void } };
        const proto = Blob.prototype as unknown as Record<string, (this: Blob) => Promise<unknown>>;
        const original = proto[method];
        let seen = 0;
        let released = false;
        let resume: (() => void) | null = null;
        w.__hold = { reached: false, release: () => { released = true; resume?.(); } };
        proto[method] = function (this: Blob) {
            if (!released && (this as File).name === name && seen++ === skip) {
                w.__hold!.reached = true;
                return new Promise<unknown>((resolve) => { resume = () => resolve(original.call(this)); });
            }
            return original.call(this);
        };
    }, { name, skip, method });
    return {
        reached: async () => { await page.waitForFunction(() => (window as any).__hold?.reached === true, null, { timeout: 15_000 }); },
        release: async () => { await page.evaluate(() => (window as any).__hold.release()); },
    };
}

/** Accept every alert and confirm the page raises from now on, and keep what each said, in order. */
export function acceptAllDialogs(page: Page): string[] {
    const said: string[] = [];
    page.on('dialog', (d) => {
        said.push(d.message());
        void d.accept().catch(() => undefined);
    });
    return said;
}
