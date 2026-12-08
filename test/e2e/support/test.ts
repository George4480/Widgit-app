import { test as base, expect } from '@playwright/test';

/**
 * Makes the app's default AudioContext run at 44.1 kHz in every test, without
 * touching app code. decodeAudioData resamples to the context's rate, so a pinned
 * rate keeps decoded audio, and the PCM hashes recorded from it, the same on
 * every machine. An explicit sampleRate passed by the app still wins.
 */
const PIN_AUDIO_RATE = `(() => {
    const Native = window.AudioContext;
    if (!Native || Native.__seesongPinned) return;
    class PinnedAudioContext extends Native {
        constructor(options) { super(Object.assign({ sampleRate: 44100 }, options || {})); }
    }
    PinnedAudioContext.__seesongPinned = true;
    Object.defineProperty(window, 'AudioContext', { value: PinnedAudioContext, configurable: true, writable: true });
})();`;

export interface SeeSongFixtures {
    /** Set to true in a test that expects the app to throw (a known defect). */
    allowPageErrors: boolean;
    /** Every request this test made to another origin. Must stay empty. */
    externalRequests: string[];
}

export const test = base.extend<SeeSongFixtures>({
    allowPageErrors: [false, { option: true }],

    externalRequests: async ({}, use) => {
        await use([]);
    },

    context: async ({ context, baseURL, externalRequests }, use) => {
        const origin = new URL(baseURL!).origin;
        await context.addInitScript(PIN_AUDIO_RATE);
        await context.route('**/*', (route) => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) {
                externalRequests.push(url.href);
                return route.abort('blockedbyclient');
            }
            // The analytics script is requested from this origin when the app
            // module loads; a static preview server has nothing at that path.
            if (url.pathname.startsWith('/_vercel/')) {
                return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
            }
            return route.continue();
        });
        await use(context);
    },

    page: async ({ page, externalRequests, allowPageErrors }, use) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.stack || String(e)));
        await use(page);
        expect(externalRequests, 'requests to other origins').toEqual([]);
        if (!allowPageErrors) expect(errors, 'uncaught errors in the page').toEqual([]);
    },
});

export { expect };
