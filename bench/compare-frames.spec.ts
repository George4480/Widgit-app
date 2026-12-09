// Frame and audio fingerprints of the exports (npm run compare-frames). Run once
// against each of two builds; scripts/compare-frames.mjs then compares them.
//
//   - micro: every frame of the single video, of each stage video and of the
//     progressive video, as exportFrameAt draws them at 1280×720, hashed as
//     RGBA pixels;
//   - long: one frame a second of the single video;
//   - micro and long: the decoded audio (48 kHz) of the fast path's Full and
//     Backing videos.
//
// Written to the file named by SEESONG_BENCH_OUT.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { hook } from '../test/e2e/support/app';
import { analyseVideo, exportFile, frameCount, FPS, songSec } from '../test/e2e/support/exports';
import { buildProject } from '../test/e2e/support/project';
import { test } from '../test/e2e/support/test';

const OUT = process.env.SEESONG_BENCH_OUT!;
const HEIGHT = 720;

function record(group: 'frames' | 'pcm', entries: Record<string, string | null>): void {
    const doc = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    // The file may already hold bench.spec.ts's measures, when the whole bench
    // config is run directly: both specs write to SEESONG_BENCH_OUT.
    doc.frames ??= {};
    doc.pcm ??= {};
    doc.label ??= process.env.SEESONG_BENCH_LABEL || 'working tree';
    Object.assign(doc[group], entries);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, `${JSON.stringify(doc, null, 1)}\n`);
}

async function frames(page: Page, key: string, count: number, step: number,
    draw: (t: number) => Promise<string>): Promise<void> {
    const entries: Record<string, string> = {};
    for (let i = 0; i < count; i += step) entries[`${key}/${String(i).padStart(5, '0')}`] = await draw(i / FPS);
    record('frames', entries);
}

async function audio(page: Page, project: string, timeoutSec: number): Promise<void> {
    for (const [track, button] of [['full', '#download-full-mix'], ['backing', '#download-backing']] as const) {
        const file = await exportFile(page, button, { path: 'fast', timeoutSec });
        const a = await analyseVideo(page, file.buffer, []);
        record('pcm', { [`${project}/${track}`]: a.pcm?.sha256 ?? null });
    }
}

test.describe.configure({ mode: 'serial' });

test('micro: every frame of every export, and the audio', async ({ page }) => {
    test.setTimeout(3_600_000);
    await buildProject(page, 'micro');
    const n = frameCount(await songSec(page));
    await frames(page, 'micro/single', n, 1, (t) => hook(page, 'exportFrameHash', 'single', t, HEIGHT));
    const levels = (await hook(page, 'getStages')).config.levelCount;
    for (let stage = 0; stage <= levels; stage++) {
        await frames(page, `micro/stage${stage}`, n, 1, (t) => hook(page, 'exportFrameHash', 'stage', t, HEIGHT, { stage }));
    }
    const total = frameCount(await hook(page, 'progressiveDurationSec'));
    await frames(page, 'micro/progressive', total, 1, (t) => hook(page, 'exportFrameHash', 'progressive', t, HEIGHT));
    await audio(page, 'micro', 120);
});

test('long: one frame a second, and the audio', async ({ page }) => {
    test.setTimeout(3_600_000);
    await buildProject(page, 'long');
    const n = frameCount(await songSec(page));
    await frames(page, 'long/single', n, FPS, (t) => hook(page, 'exportFrameHash', 'single', t, HEIGHT));
    await audio(page, 'long', 900);
});
