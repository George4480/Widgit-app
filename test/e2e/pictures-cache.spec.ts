// Slice B1: the steps' pictures are derivatives in a bounded cache, under image keys (src/images; index.tsx, "Tile
// pictures"). Nothing on screen changes (the golden frames are byte-identical: golden.spec.ts with GOLDEN_EXACT=1);
// these tests check what does:
// - B1.3, no picture is made twice: `long`'s 60 steps show 40 tiles cut from 3 pages, and each is made once, however
//   many steps show it and however many frames an export draws;
// - B1.4, memory is let go of: an export holds its pictures only while it runs, the Sync and Result views only while
//   they are open, and nothing of a project is held once another opens;
// - B1.5, undo is small: 50 snapshots of `long` within 5 MB (Release 0 measured 27 MB);
// - B1.6, originals are never altered, and a picture made again is the same picture;
// - KD62, a photo on a tile no longer fills every undo snapshot (about 38 MB each), and Undo gives the very picture back.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { hook, undoInfo } from './support/app';
import { fixtureFile, ROOT } from './support/fixtures';
import { buildProject } from './support/project';
import { exportFile } from './support/exports';
import { loadAndWait, settle } from './migration/helpers';
import { backToDefine, defineClick, freshProject, openOrder, orderReady, tapTiles } from './characterisation/c06-09-helpers';
import { undoButton } from './characterisation/c12-16-helpers';
import { expect, test } from './support/test';

const sourceOf = (key: string) => key.slice(0, key.indexOf('|'));
const distinct = <T>(list: T[]) => [...new Set(list)];

test.describe('the steps\' pictures @pictures-cache', () => {
    test('B1.3: long\'s 60 steps show 40 tiles cut from 3 pages, each made once, and an export makes none again', async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'long');
        const cache = await hook(page, 'getTileCache');
        const keys = cache.keys as string[];
        expect({ steps: keys.length, pictures: distinct(keys).length, pages: distinct(keys.map(sourceOf)).length })
            .toEqual({ steps: 60, pictures: 40, pages: 3 });
        expect(cache.stats.builds, 'each picture made once, through the Sync and Result views').toBe(40);

        // Three seconds of the fast export at 720p: 90 frames drawn from the pictures already made.
        const drawn = await hook(page, 'benchFastExport', 3, 720);
        expect(drawn.frames).toBe(90);
        const after = await hook(page, 'getTileCache');
        expect(after.stats.builds, 'none made again').toBe(40);
        expect(after.stats.entries).toBe(40);
    });

    test('B1.4: an export holds its pictures only while it runs, the views only while open, and another project none', async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'micro');
        const shown = await hook(page, 'getTileCache');
        expect(shown.shown, 'the Result view holds each step\'s picture').toEqual(shown.keys);
        expect(shown.stats.pins).toBe(shown.keys.length);

        await exportFile(page, '#download-full-mix', { timeoutSec: 200 });
        const exported = await hook(page, 'getTileCache');
        expect({ exporting: exported.exporting, pins: exported.stats.pins }, 'after the export').toEqual({ exporting: [], pins: shown.stats.pins });

        // Out of the Sync and Result views, nothing is held (the pictures stay cached while the budget allows).
        await page.locator('#back-to-sync-from-result').click();
        await expect.poll(async () => (await hook(page, 'getView')).view).toBe('sync-view');
        await page.locator('#back-to-order-from-sync').click();
        await orderReady(page);
        const ordering = await hook(page, 'getTileCache');
        expect({ pins: ordering.stats.pins, shown: ordering.shown }).toEqual({ pins: 0, shown: [] });
        expect(ordering.stats.entries).toBeGreaterThan(0);

        // Another project opens: nothing made from the last one's pictures is held.
        const old = new Set((ordering.held as string[]).map(sourceOf));
        await loadAndWait(page, fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.0/basic.json'), 'utf8'), { name: 'basic.json' });
        await settle(page);
        const next = await hook(page, 'getTileCache');
        expect((next.held as string[]).filter((k) => old.has(sourceOf(k))), 'pictures of the last project').toEqual([]);
    });

    test('B1.5: 50 undo snapshots of long hold no pictures, within 5 MB', async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'long');
        // Each step of the word-band slider takes a snapshot; stepping back and forth makes each differ from the last.
        const band = page.locator('#scaffold-result-word-band');
        await expect(band).toBeVisible();
        await band.focus();
        const atMax = (await band.inputValue()) === (await band.getAttribute('max'));
        const keys = atMax ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
        for (let i = 0; i < 50; i++) await page.keyboard.press(keys[i % 2]);
        const undo = await undoInfo(page);
        expect(undo.depth, 'the undo history is full').toBe(50);
        const total = undo.sizes.reduce((a, b) => a + b, 0);
        expect(total, `${(total / 1e6).toFixed(2)} million characters in 50 snapshots`).toBeLessThanOrEqual(5 * 1024 * 1024);
        const top = await page.evaluate(() => (window as any).__seesongTest.undo.top());
        expect(JSON.stringify(top), 'no picture data in a snapshot').not.toMatch(/data:image|base64/);
    });

    test('B1.6: originals are never altered, and a picture made again is the same picture', async ({ page }) => {
        test.setTimeout(300_000);
        await buildProject(page, 'image-board');
        const originals = await hook(page, 'verifyAssets');
        expect(originals.length, 'the board\'s pictures are held as originals').toBeGreaterThan(0);
        const first = await hook(page, 'tileHashes');
        expect(Object.keys(first).length).toBeGreaterThan(0);

        // A seeded run of what happens to pictures: frames drawn, exports, Undo and Redo, everything let go of.
        let x = 20261218;
        const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 0x100000000; };
        const undo = undoButton(page), redo = page.locator('#btn-global-redo');
        let undone = 0;
        for (let step = 0; step < 60; step++) {
            const r = next();
            if (r < 0.35) await hook(page, 'exportFrameAt', 'single', next() * 10, 360);
            else if (r < 0.5) await hook(page, 'benchFastExport', 0.5, 720);
            else if (r < 0.7 && (await undo.isEnabled())) { await undo.click(); undone++; }
            else if (r < 0.9 && undone > 0) { await redo.click(); undone--; }
            else await hook(page, 'forgetTileCache');
        }
        while (undone > 0) { await redo.click(); undone--; }
        await settle(page);

        expect((await hook(page, 'verifyAssets')).filter((a) => !a.ok), 'originals whose bytes changed').toEqual([]);
        await hook(page, 'forgetTileCache');
        expect(await hook(page, 'tileHashes'), 'every picture, made again from its original').toEqual(first);
    });
});

/**
 * Give tile `tile` of the shown page a picture with Upload Image, as replacePicture does, choosing the tile a quarter of
 * the way in: once a tile has a picture of its own, the Keep picture shape toggle sits over its middle.
 */
async function uploadPicture(page: Page, tile: number, file: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
    const upload = page.locator('#btn-upload-symbol');
    if (!(await upload.isVisible())) {
        await page.locator('#define-symbols-view summary').filter({ hasText: 'Add your own image as a tile' }).click();
    }
    const { page: shown } = await hook(page, 'getView');
    const t = (await hook(page, 'getPages'))[shown].tiles[tile];
    await defineClick(page, t.x + t.width / 4, t.y + t.height / 4);
    const chooser = page.waitForEvent('filechooser');
    await upload.click();
    await (await chooser).setFiles(file);
    await expect.poll(async () => (await hook(page, 'getPages'))[shown].tiles[tile].custom).toBe(true);
}

/** A phone-sized photo: a 4000 × 3000 JPEG of gradients and noise, made in the page (about 7 MB). */
async function phonePhoto(page: Page): Promise<Buffer> {
    const b64 = await page.evaluate(async () => {
        const c = document.createElement('canvas');
        c.width = 4000; c.height = 3000;
        const g = c.getContext('2d')!;
        const im = g.createImageData(c.width, c.height);
        let s = 7;
        for (let i = 0; i < im.data.length; i += 4) {
            s = (s * 1103515245 + 12345) >>> 0;
            const n = (s >>> 24) & 63, x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width);
            im.data[i] = (x / 16 + n) & 255; im.data[i + 1] = (y / 12 + n) & 255; im.data[i + 2] = ((x + y) / 28 + n) & 255; im.data[i + 3] = 255;
        }
        g.putImageData(im, 0, 0);
        const blob: Blob = await new Promise((resolve) => c.toBlob((b) => resolve(b!), 'image/jpeg', 0.9));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let text = '';
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(text);
    });
    return Buffer.from(b64, 'base64');
}

test('a photo on a tile is held once, not in every undo snapshot, and Undo gives the same photo back', { tag: ['@KD62', '@C13'] }, async ({ page }) => {
    test.setTimeout(240_000);
    await freshProject(page);
    const photo = await phonePhoto(page);
    expect(photo.length, 'a phone-sized photo').toBeGreaterThan(3_000_000);
    await uploadPicture(page, 0, { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: photo });
    const photoSrc = (await hook(page, 'getTilePictures'))[0][0];

    // Four steps tapped: four snapshots, each with the photo on tile 1 (they held about 38 MB each).
    await openOrder(page);
    await tapTiles(page, [0, 1, 2, 3]);
    const sizes = (await undoInfo(page)).sizes.slice(-4);
    expect(sizes.every((n) => n < 100_000), `snapshot sizes ${sizes.join(', ')}`).toBe(true);

    // Another picture on tile 1, then a fifth step: two Undos (the step, then the picture, each its own step since KD38's
    // fix) put the photo back, the very one.
    await backToDefine(page);
    await uploadPicture(page, 0, fixtureFile('pictures/custom-1.png'));
    await openOrder(page);
    await tapTiles(page, [4]);
    expect((await hook(page, 'getTilePictures'))[0][0]).not.toBe(photoSrc);
    await undoButton(page).click();
    await expect.poll(async () => (await hook(page, 'getOrder')).steps.length, { timeout: 10_000 }).toBe(4);
    expect((await hook(page, 'getTilePictures'))[0][0], 'one Undo takes back the step alone').not.toBe(photoSrc);
    await undoButton(page).click();
    await expect.poll(async () => (await hook(page, 'getTilePictures'))[0][0], { timeout: 10_000 }).toBe(photoSrc);
    expect((await hook(page, 'getTileCache')).undoPictures, 'the photo and the other picture, once each').toBe(2);
});
