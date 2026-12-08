// Reference fixtures: where the generated boards and songs are, and how a test
// hands them to the app the way a teacher does (the Browse button's file picker).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { hook } from './app';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const FIXTURES_OUT = path.join(ROOT, 'test/fixtures/out');

/** A private run (npm run test:private) reads its boards, songs and specs from test/private/. */
export const PRIVATE = process.env.SEESONG_PRIVATE === '1';
export const PRIVATE_DIR = path.join(ROOT, 'test/private');

export interface ManifestTile {
    x: number; y: number; w: number; h: number;
    /** null for an empty frame. */
    word: string | null;
    picture: string | null;
}
export interface ManifestBoard {
    kind: 'pdf' | 'images';
    file?: string;
    files?: string[];
    description: string;
    pages: { width: number; height: number; tiles: ManifestTile[] }[];
}
export interface ManifestSong {
    seconds: number; bpm: number; intro: number; every: number; words: number; onsets: number[];
}
export interface Manifest {
    generator: string;
    boards: Record<string, ManifestBoard>;
    songs: Record<string, ManifestSong>;
    audio: Record<string, { seconds: number; rate: number; about: string }>;
    files: Record<string, string>;
}

let cached: Manifest | null = null;
/** The generator's manifest (global setup makes sure it is current). */
export function manifest(): Manifest {
    if (!cached) cached = JSON.parse(fs.readFileSync(path.join(FIXTURES_OUT, 'manifest.json'), 'utf8'));
    return cached!;
}

/** Absolute path of a generated file, e.g. 'boards/a4p-4x4.pdf'. */
export function fixtureFile(rel: string): string {
    const p = path.join(FIXTURES_OUT, rel);
    if (!fs.existsSync(p)) throw new Error(`fixture ${rel} is missing; run node test/fixtures/generate.mjs`);
    return p;
}

/** The files that make up a board, in upload order. */
export function boardFiles(name: string): string[] {
    const b = manifest().boards[name];
    if (!b) throw new Error(`no board ${name} in the fixture manifest`);
    return (b.kind === 'pdf' ? [b.file!] : b.files!).map(fixtureFile);
}

/** Number of tiles with a picture and word on each page of a board. */
export function tileCounts(name: string): number[] {
    return manifest().boards[name].pages.map((p) => p.tiles.filter((t) => t.word !== null).length);
}

/** Number of framed cells on each page, empty frames included. */
export function cellCounts(name: string): number[] {
    return manifest().boards[name].pages.map((p) => p.tiles.length);
}

/** Choose files with the upload view's Browse button, as a teacher would. */
export async function uploadFiles(page: Page, files: string[]): Promise<void> {
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#upload-view .browse-btn').click();
    await (await chooser).setFiles(files);
}

/** Press Create (karaoke) and wait for the Define view, with detection done on every page. */
export async function createProject(page: Page): Promise<void> {
    await page.locator('#generate-button').click();
    await page.waitForFunction(() => (window as any).__seesongTest.getView().view === 'define-symbols-view', null, { timeout: 60_000 });
    // startProject redraws the Define canvas 100 ms after switching view.
    await page.evaluate(() => new Promise((r) => setTimeout(r, 150)));
    await defineCanvasReady(page);
}

/**
 * Wait until the Define canvas is sized for the current page. switchView sizes it
 * 50 ms after the view opens (resizeCanvas); a click before that lands on a
 * canvas of another size, so tile positions worked out from its box are wrong.
 */
export async function defineCanvasReady(page: Page): Promise<void> {
    await page.waitForFunction(() => {
        const T = (window as any).__seesongTest;
        const p = T.getPages()[T.getView().page];
        const s = T.getUi().defineScale;
        const c = document.getElementById('define-canvas') as HTMLCanvasElement | null;
        return !!p && !!c && c.width === Math.floor(p.width * s) && c.height === Math.floor(p.height * s);
    });
}

/** Detected tile counts per page, read through the hook. */
export async function detectedCounts(page: Page): Promise<number[]> {
    return (await hook(page, 'getPages')).map((p) => p.tiles.length);
}
