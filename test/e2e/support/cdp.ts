import type { Page } from '@playwright/test';

/**
 * The fonts Chromium actually used to draw an element's text, as family names,
 * read through the DevTools protocol. fc-match does not predict Chromium's
 * choice, so this is the only reliable way to check which files draw text.
 */
export async function platformFonts(page: Page, selector: string): Promise<string[]> {
    const cdp = await page.context().newCDPSession(page);
    try {
        await cdp.send('DOM.enable');
        await cdp.send('CSS.enable');
        const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
        if (!nodeId) throw new Error(`No element matches ${selector}`);
        const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
        return fonts.map((f) => f.familyName);
    } finally {
        await cdp.detach();
    }
}
