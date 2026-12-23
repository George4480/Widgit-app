// Reference fixtures: where the generated boards and songs are, and how a test
// hands them to the app the way a teacher does (the Browse button's file picker).

import crypto from 'node:crypto';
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
/** A PDF whose page is not "a MediaBox at the origin, shown whole" (see generate.mjs, pageAreaSpecs). */
export interface ManifestPageArea {
    kind: 'pdf';
    file: string;
    description: string;
    pages: {
        /** The board's sheet, in PDF points. */
        width: number; height: number;
        /** The file's MediaBox, its CropBox (null if none) and /Rotate, and the page area pdf.js reads (CropBox clipped to MediaBox). */
        media: number[]; crop: number[] | null; rotate: number; view: number[];
        /** The page area in the board's own frame: [x0, y0, x1, y1] from the sheet's top left, y down. */
        area: number[];
        /** A sheet filled with a colour, which runs `bleed` points past the sheet on every side (0: to its edges). */
        paper?: { colour: string; bleed: number };
        /** Each tile in that frame, and how much of it the page area shows. */
        tiles: (ManifestTile & { shown: 'all' | 'some' | 'none' })[];
    }[];
}
export interface ManifestSong {
    seconds: number; bpm: number; intro: number; every: number; words: number; onsets: number[];
}
export interface Manifest {
    generator: string;
    boards: Record<string, ManifestBoard>;
    pageAreas: Record<string, ManifestPageArea>;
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

/**
 * The id the app gives a file's contents: "sha256:" and the SHA-256 of its bytes
 * in lower-case hex. Worked out here with Node's own hash, so a test checks the
 * app's against an independent one.
 */
export function assetIdOfFile(file: string): string {
    return `sha256:${crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')}`;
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

/**
 * Press Create (karaoke) and wait for the Define view, with detection done on every page. `sheet` is the answer to
 * give where the board is a PDF that keeps artwork outside its pages, and the app asks which to use (KD55): the
 * page as the PDF shows it, or the whole sheet. The PDF is looked at first, so that the question is ready to be asked.
 */
export async function createProject(page: Page, sheet?: 'page' | 'whole'): Promise<void> {
    if (sheet) await page.waitForFunction(() => (window as any).__seesongTest.getSheetOffer()?.phase === 'found', null, { timeout: 30_000 });
    await page.locator('#generate-button').click();
    if (sheet) await page.locator(sheet === 'whole' ? '#btn-sheet-whole' : '#btn-sheet-page').click();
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

/** Absolute path of a page-area fixture, e.g. 'crop-hides-art'. */
export function pageAreaFile(name: string): string {
    const a = manifest().pageAreas[name];
    if (!a) throw new Error(`no page-area fixture ${name} in the manifest`);
    return fixtureFile(a.file);
}

/**
 * A page-area page as pdf.js shows it at this scale, in the whole pixels a canvas
 * keeps: the page area's size, with width and height swapped at 90 and 270 degrees.
 */
export function shownSize(page: ManifestPageArea['pages'][number], scale = 2): { width: number; height: number } {
    const w = page.view[2] - page.view[0], h = page.view[3] - page.view[1];
    const turned = page.rotate === 90 || page.rotate === 270;
    return { width: Math.trunc((turned ? h : w) * scale), height: Math.trunc((turned ? w : h) * scale) };
}
