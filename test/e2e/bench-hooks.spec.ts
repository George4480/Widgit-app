import { createHash } from 'node:crypto';
import { hook } from './support/app';
import { buildProject } from './support/project';
import { expect, test } from './support/test';
import { parseWebm, trackBlocks } from './support/webm';

/**
 * The hooks npm run bench and npm run compare-frames rely on. Later releases
 * show their exports are unchanged with exportFrameHash, so it must give equal
 * hashes exactly when exportFrameAt draws equal pixels.
 */
test.describe('benchmark and comparison hooks @hooks', () => {
    test('exportFrameHash, benchDraw and benchFastExport', async ({ page }) => {
        await buildProject(page, 'micro');
        const steps = await hook(page, 'getTimings');
        const mid = (k: number) => Math.round(((steps[k].start + steps[k].end) / 2) * 30) / 30;
        const times = [mid(0), mid(0), mid(1), mid(2)];

        const hashes = [];
        const pngs = [];
        for (const t of times) {
            hashes.push(await hook(page, 'exportFrameHash', 'single', t, 360));
            pngs.push(createHash('sha256').update(await hook(page, 'exportFrameAt', 'single', t, 360)).digest('hex'));
        }
        for (const h of hashes) expect(h).toMatch(/^[0-9a-f]{64}$/);
        // Equal pixels give equal hashes, different pixels different ones (PNG
        // bytes stand in for pixels: the encoder is deterministic in one build).
        for (let i = 0; i < times.length; i++) {
            for (let j = 0; j < i; j++) expect(hashes[i] === hashes[j], `${i} vs ${j}`).toBe(pngs[i] === pngs[j]);
        }
        expect(new Set(hashes).size).toBe(3);
        expect(await hook(page, 'exportFrameHash', 'stage', times[1], 720, { stage: 0 })).toMatch(/^[0-9a-f]{64}$/);

        // Each leaves the preview canvas and the export size as it found them.
        // Both draw at 1080, which isn't the export size (720), so a missed
        // restore shows.
        const unchanged = async () => {
            expect((await hook(page, 'getPreview')).canvas).toEqual({ w: 640, h: 360 });
            expect((await hook(page, 'getStyle')).exportRes).toBe('720');
        };
        await unchanged();

        const drawn = await hook(page, 'benchDraw', 1080, times);
        expect(drawn).toHaveLength(times.length);
        for (const ms of drawn) expect(ms).toBeGreaterThanOrEqual(0);
        await unchanged();

        // One second at 30 fps: 30 frames drawn, and 30 in the file it made.
        const fast = await hook(page, 'benchFastExport', 1, 1080, { keepFile: true });
        expect(fast.frames, 'frames drawn').toBe(30);
        const file = Buffer.from(fast.file!, 'base64');
        expect(file.length).toBe(fast.bytes);
        expect(trackBlocks(parseWebm(file), 'video'), 'frames in the file').toHaveLength(30);
        expect(fast.bytes).toBeGreaterThan(0);
        expect(fast.ms).toBeGreaterThan(0);
        await unchanged();
    });
});
