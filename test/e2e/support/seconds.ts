// The seconds a page counts (a timer of one second again and again), counted out by hand: none goes by but where a test
// lets it. On a busy machine a page's own were over before the test had done what was to be done in them.
import type { Page } from '@playwright/test';

/** To be asked before the page is opened. */
export const byHand = async (page: Page): Promise<void> => void await page.addInitScript(() => {
    const every = window.setInterval, clear = window.clearInterval, ticks = new Map<number, () => void>();
    let last = 1e6;
    window.setInterval = ((what: () => void, ms?: number, ...rest: unknown[]) => { if (ms !== 1000) return every(what, ms, ...rest); ticks.set(++last, what); return last; }) as typeof window.setInterval;
    window.clearInterval = ((id?: number) => { if (id === undefined || !ticks.delete(id)) clear(id); }) as typeof window.clearInterval;
    (window as any).seconds = (n: number) => { for (let i = 0; i < n; i++) for (const tick of [...ticks.values()]) tick(); };
    (window as any).counting = () => ticks.size;
});
/** Let some of them go by. */
export const seconds = (page: Page, n: number): Promise<void> => page.evaluate((n) => (window as any).seconds(n), n);
/** How many timers of a second there are: with nothing waited for, none. */
export const counting = (page: Page): Promise<number> => page.evaluate(() => (window as any).counting());
