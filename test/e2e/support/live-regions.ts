// What a page says to screen readers through its live regions (slice B3, criterion B3.9).
//
// A live region is an element with role "status" or "alert", or with aria-live: a screen reader reads out a change to
// its words. It reads a change only to a region it already knows, though: a region added with its words already in it,
// or shown with them (from display: none or `hidden`), is often not read at all, and a region in inert content (behind
// an export's overlay) is not read. So each change is recorded with whether its region was on the page and readable
// before it: `known`. A change that is not known may never be heard.
//
// liveRegionLog() is an init script; saidOnPage() reads what it recorded. A region is readable when it is on the page,
// rendered (not display: none or visibility: hidden, though it may be visually hidden, as .vh is), and neither inert
// nor aria-hidden. The regions readable at the end of each batch of changes are the ones known to the next.

import type { Page } from '@playwright/test';

/** One change to a live region's words: its id, the words it says now, and whether it was readable before. */
export interface Said {
    id: string | null;
    text: string;
    known: boolean;
}

export function liveRegionLog(): string {
    return `(() => {
        const LIVE = '[role="status"], [role="alert"], [aria-live="polite"], [aria-live="assertive"]';
        const said = [];
        Object.defineProperty(window, '__liveSaid', { value: said });
        const readable = (el) => el.isConnected
            && !el.closest('[inert], [aria-hidden="true"]')
            && el.checkVisibility({ visibilityProperty: true });
        const words = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim();
        const regions = () => new Set([...document.querySelectorAll(LIVE)].filter(readable));
        let known = new Set();
        const last = new Map();
        new MutationObserver((records) => {
            const changed = new Set();
            for (const r of records) {
                const node = r.target.nodeType === 1 ? r.target : r.target.parentElement;
                const region = node && node.closest(LIVE);
                if (region) changed.add(region);
            }
            for (const region of changed) {
                const text = words(region);
                if (text && text !== last.get(region)) {
                    said.push({ id: region.id || null, text, known: known.has(region) && readable(region) });
                }
                last.set(region, text);
            }
            known = regions();
        }).observe(document, {
            subtree: true, childList: true, characterData: true, attributes: true,
            attributeFilter: ['inert', 'hidden', 'style', 'class', 'aria-hidden', 'role', 'aria-live'],
        });
    })();`;
}

/** Every change recorded so far, in order. */
export function saidOnPage(page: Page): Promise<Said[]> {
    return page.evaluate(() => [...((window as any).__liveSaid ?? [])]);
}
