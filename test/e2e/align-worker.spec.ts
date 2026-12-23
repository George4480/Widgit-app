// The alignment check in its Worker (src/runtime/align.ts), in the browser: the Worker starts from the built
// app, gives the answer the engine gives in Node (test/unit/align.test.ts), and the page goes on answering
// while it works. The check is not yet offered to a teacher: the test reaches it through the test hook.

import { hook, openApp } from './support/app';
import { fixtureFile, uploadFiles } from './support/fixtures';
import { expect, test } from './support/test';

type Checked = NonNullable<Awaited<ReturnType<typeof alignSongs>>>;
const alignSongs = (page: Parameters<typeof hook>[0], opts: { rate?: number; stereo?: boolean } = {}) => hook(page, 'alignSongs', opts);

/** Opens the app with a full song and a backing track chosen, and checks them. */
async function check(page: Parameters<typeof hook>[0], backing: string, opts: { rate?: number; stereo?: boolean } = {}): Promise<Checked> {
    await openApp(page);
    await uploadFiles(page, [fixtureFile('audio/song30-full-44k.wav'), fixtureFile(`audio/${backing}.wav`)]);
    let got: Checked | null = null;
    // The files are the project's once the page has taken them in; until then there is nothing to check.
    await expect.poll(async () => (got = await alignSongs(page, opts)) !== null, { timeout: 30_000 }).toBe(true);
    return got!;
}

test('a backing track 350 ms late is measured in the Worker, to within a millisecond', async ({ page }) => {
    const got = await check(page, 'song30-backing-late350-44k');
    expect(got.check.status).toBe('offset');
    expect(Math.abs(got.check.offsetSec - 0.35)).toBeLessThan(0.001);
    expect(Math.abs(got.check.driftPpm)).toBeLessThanOrEqual(20);
    expect(got.check.confidence).toBeGreaterThanOrEqual(0.8);
    expect(got.seconds.map((s) => Math.round(s))).toEqual([30, 30]);
    // The browser decoded 44.1 kHz files at 48 kHz, and the answer is the same.
    expect(got.rate).toBe(48000);
});

test('the page goes on answering while the Worker checks', async ({ page }) => {
    // Two channels each, at the rate the files were made at: a 10 ms timer on the page keeps turning throughout.
    const got = await check(page, 'song30-backing-drift300-44k', { rate: 44100, stereo: true });
    expect(got.channels).toBe(2);
    expect(got.check.status).toBe('drift');
    expect(Math.abs(got.check.driftPpm - 300)).toBeLessThan(20);
    expect(got.ticks, `timer turns in ${Math.round(got.ms)} ms`).toBeGreaterThanOrEqual(Math.min(10, Math.floor(got.ms / 40)));
});

test('a different song is refused in the Worker as it is in Node', async ({ page }) => {
    const got = await check(page, 'other30-backing-44k');
    expect([got.check.status, got.check.reason]).toEqual(['incompatible', 'weak']);
    expect(got.check.ranges).toEqual([]);
});
