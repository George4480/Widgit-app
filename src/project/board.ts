// Which pages of a project a board file can put its pictures back on.
//
// A saved project keeps where its tiles are, not the artwork behind them. The
// artwork comes back from the board the project was made from, which the person
// offers again: held in the Upload view before the project was opened, or dropped
// on the app afterwards. This module decides what a file offered that way may
// restore. It reads no file and draws nothing (the app does both); it is given a
// description of each offered file and answers with a plan, or a reason.
//
// Two kinds of project, two kinds of answer.
//
//   IDENTIFIED. A project saved from format 0.2.0 names each page's board by the
//   SHA-256 of its bytes. A file with that hash is the board, whatever it is
//   called, and its pages are used without asking. A file with another hash is
//   refused, with the reason, and nothing changes: a board that was edited or
//   saved again since is a different board, and its pictures might not sit where
//   the tiles are.
//
//   PROVISIONAL. An older project says only what its board was called and how big
//   its pages were. A file that fits (the page count, every page's size) may be
//   the board, and only the person can say. The answer carries what to show them;
//   nothing is applied until they agree. When they do, the app records the hash,
//   so the next save names the board by content and this question is never asked
//   again.
//
//   A page the app made taller (tiles were placed below its end) is a page its
//   board is shorter than. That is the same board, and the picture goes at the top
//   of a white page; but a size is all a provisional match has to go on, so a file
//   is only taken for a page's board while the page is at most twice as tall.

import type { AssetId, AssetRecord, ModelAudio, PageSource, SourceNames } from './model';

export interface BoardSize {
    width: number;
    height: number;
}

/**
 * What the matcher needs to know about a project. A saved project's model has all
 * of it; so does the open project (the app builds this from its own state, without
 * building the whole model, so a dropped file is judged at once).
 */
export interface BoardNeeds {
    /** 'board' is a project made on a blank page: it has no board behind it. */
    mode: string;
    pages: readonly { width: number; height: number; source?: PageSource }[];
    /** The records the project holds, for the names its boards had. */
    assets: readonly AssetRecord[];
    names: SourceNames;
}

/** A file the person offered as the board, described for the matcher. */
export interface BoardFile {
    /** What the file contains: its SHA-256 as an asset id. */
    asset: AssetId;
    kind: 'pdf' | 'image';
    /** The file's name, for messages. Never used to identify it. */
    name: string;
    /**
     * The pages the file gives, in order, in pixels, as the project would hold them
     * (a PDF page at the size the app draws it, a picture at its own size). Looking
     * inside a file costs time (a PDF is opened), so this is asked only of a file
     * that could be the board, and at most once.
     */
    pages(): Promise<readonly BoardSize[]>;
}

/** One page to restore: page `page` of the project (from 0) takes page `sourcePage` (from 1) of `asset`. */
export interface BoardPagePlan {
    page: number;
    asset: AssetId;
    sourcePage: number;
}

export type BoardMatch =
    /** The file is, by content, the board the project names. Apply it without asking. */
    | {
        kind: 'identified';
        pages: BoardPagePlan[];
        /** Pages of the project (from 0) nothing offered could restore. */
        left: number[];
        /** The names those pages' boards had when the project was made (those it knows). */
        missing: string[];
    }
    /** The project only recorded names and sizes. The file fits; the person decides. */
    | {
        kind: 'provisional';
        pages: BoardPagePlan[];
        /** The offered files the plan uses, in page order. */
        names: string[];
        /** True if they have the name the project was saved with. */
        sameName: boolean;
        /** The name (or names) the project was saved with; empty if it did not say. */
        saved: string;
        /** Pages of the project (from 0) that are taller than their board's page: the picture goes at the top of a white page. */
        grown: number[];
    }
    | { kind: 'refused'; reason: string };

/**
 * Two page sizes in pixels are the same if each side is within this many pixels.
 * pdf.js sizes a page in fractions of a pixel and the canvas keeps the whole
 * number, so a page can come out a pixel different between two builds of it.
 */
export const SIZE_TOLERANCE = 1;

/**
 * Whether a page of a board can be the picture of a page of a project: the same
 * width, and the page's height or less. The app makes a page taller when tiles are
 * placed past its end (ensurePageCanvasFits), so the board a project was made from
 * can be shorter than its page, and its picture then goes at the top of a white
 * page. A board taller than the page would be cut off, so it does not fit. The
 * drawing of a board's page and the matcher both ask this, so they cannot disagree.
 */
export function boardFitsPage(board: BoardSize, page: BoardSize): boolean {
    return Math.abs(board.width - page.width) <= SIZE_TOLERANCE && board.height <= page.height + SIZE_TOLERANCE;
}

/**
 * Whether a size alone is enough to take a file for a page's board. A project saved
 * before boards were named by content has nothing else to go on, so the rule is the
 * stricter one: the board fits, and the page is at most twice as tall as it. A page
 * that grew by a little is still its board's page; one that is more than twice the
 * height of a file's page is not a page that grew, it is a page of something else.
 */
export function sizeSuggestsBoard(board: BoardSize, page: BoardSize): boolean {
    return boardFitsPage(board, page) && board.height * 2 >= page.height;
}

/** The pages (from 0) taller than their board's page by more than a pixel or so: the app made them taller. */
function grownPages(model: BoardNeeds, sizes: readonly BoardSize[]): number[] {
    return sizes.flatMap((s, i) => (model.pages[i].height - s.height > SIZE_TOLERANCE ? [i] : []));
}

const refused = (reason: string): BoardMatch => ({ kind: 'refused', reason });

// --- Words. Plain text only: it goes into alerts, and (escaped) into a dialog.

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const px = (s: BoardSize): string => `${s.width} × ${s.height}`;

/** "a", "a and b", "a, b and c"; more than three: the first three and a count. */
export function nameList(names: readonly string[]): string {
    const q = names.map((n) => `"${n}"`);
    if (q.length > 3) return `${q.slice(0, 3).join(', ')} and ${q.length - 3} more`;
    if (q.length <= 1) return q.join('');
    return `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}`;
}

/** "page 4", "pages 1, 2 and 4" (pages given from 0, shown from 1); a long run is only counted. */
export function pageList(pages: readonly number[]): string {
    const shown = pages.map((p) => p + 1);
    if (shown.length === 1) return `page ${shown[0]}`;
    if (shown.length > 6) return `${shown.length} pages`;
    return `pages ${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/** The names the project's boards had when it was made, in page order, each once. */
function boardNamesOf(model: BoardNeeds, pages: readonly number[] = model.pages.map((_, i) => i)): string[] {
    const named = new Map(model.assets.map((a) => [a.id, a.name]));
    const out: string[] = [];
    for (const i of pages) {
        const source = model.pages[i]?.source;
        const name = source ? named.get(source.asset) : undefined;
        if (name && !out.includes(name)) out.push(name);
    }
    return out;
}

// --- The matcher

/**
 * What may be restored on `model` from the files offered. Never touches anything:
 * the answer is a plan, a plan that needs a person's yes, or a reason.
 *
 * `pages()` is awaited only on files that could be the board; a file that cannot
 * be read rejects as the caller's reader says.
 */
export async function matchBoard(model: BoardNeeds, offered: readonly BoardFile[]): Promise<BoardMatch> {
    if (offered.length === 0) return refused('No board was offered.');
    if (model.pages.length === 0) return refused('This project has no pages to put pictures on.');
    return model.pages.some((p) => p.source) ? matchIdentified(model, offered) : matchProvisional(model, offered);
}

async function matchIdentified(model: BoardNeeds, offered: readonly BoardFile[]): Promise<BoardMatch> {
    const byAsset = new Map<AssetId, BoardFile>();
    for (const file of offered) if (!byAsset.has(file.asset)) byAsset.set(file.asset, file);

    const counts = new Map<AssetId, number>();
    const pages: BoardPagePlan[] = [];
    const left: number[] = [];
    for (let i = 0; i < model.pages.length; i++) {
        const source = model.pages[i].source;
        const file = source ? byAsset.get(source.asset) : undefined;
        if (!source || !file) { left.push(i); continue; }
        let count = counts.get(file.asset);
        if (count === undefined) {
            count = (await file.pages()).length;
            counts.set(file.asset, count);
        }
        // The same bytes always have the same pages, so this only fails for a file
        // that names a page its board does not have.
        if (source.page > count) { left.push(i); continue; }
        pages.push({ page: i, asset: source.asset, sourcePage: source.page });
    }
    if (pages.length === 0) return refused(notTheBoard(model, offered));
    return { kind: 'identified', pages, left, missing: boardNamesOf(model, left) };
}

/** Why none of the files offered is the board an identified project names. */
function notTheBoard(model: BoardNeeds, offered: readonly BoardFile[]): string {
    const used = boardNamesOf(model);
    const lookalikes = offered.filter((f) => used.includes(f.name));
    if (lookalikes.length > 0) {
        return `${nameList(lookalikes.map((f) => f.name))} ${lookalikes.length === 1 ? 'has' : 'have'} the name of the board this project was made from, `
            + 'but not the same contents: it may have been edited or saved again since. Nothing was changed.';
    }
    const names = nameList(offered.map((f) => f.name));
    const lead = offered.length === 1
        ? `${names} is not the board this project was made from.`
        : `None of ${names} is a board this project was made from.`;
    return `${lead}${used.length > 0 ? ` It used ${nameList(used)}.` : ''} Nothing was changed.`;
}

async function matchProvisional(model: BoardNeeds, offered: readonly BoardFile[]): Promise<BoardMatch> {
    if (model.mode === 'board') {
        return refused('This project was made on a blank page, so it has no board to put back.');
    }

    interface Fit { files: BoardFile[]; plan: BoardPagePlan[]; sameName: boolean; saved: string; grown: number[] }
    const fits: Fit[] = [];
    const reasons: string[] = [];

    for (const file of offered.filter((f) => f.kind === 'pdf')) {
        const sizes = await file.pages();
        const why = whyNotPdf(model, file, sizes);
        if (why) { reasons.push(why); continue; }
        fits.push({
            files: [file],
            plan: model.pages.map((_, i) => ({ page: i, asset: file.asset, sourcePage: i + 1 })),
            sameName: model.names.pdfName !== '' && file.name === model.names.pdfName,
            saved: model.names.pdfName,
            grown: grownPages(model, sizes),
        });
    }

    const images = offered.filter((f) => f.kind === 'image');
    if (images.length > 0) {
        const sizes = await Promise.all(images.map(async (f) => (await f.pages())[0]));
        const why = whyNotImages(model, images, sizes);
        if (why) {
            reasons.push(why);
        } else {
            const saved = model.names.imageNames;
            fits.push({
                files: images,
                plan: model.pages.map((_, i) => ({ page: i, asset: images[i].asset, sourcePage: 1 })),
                sameName: saved.length === images.length && images.every((f, i) => f.name === saved[i]),
                saved: saved.join(', '),
                grown: grownPages(model, sizes),
            });
        }
    }

    if (fits.length === 0) return refused(`${reasons.join(' ')} Nothing was changed.`);
    // Two files fit: the one with the saved name is the likelier board; the person
    // is shown which one is used either way.
    const best = fits.find((f) => f.sameName) ?? fits[0];
    return { kind: 'provisional', pages: best.plan, names: best.files.map((f) => f.name), sameName: best.sameName, saved: best.saved, grown: best.grown };
}

function whyNotPdf(model: BoardNeeds, file: BoardFile, sizes: readonly BoardSize[]): string | null {
    if (sizes.length !== model.pages.length) {
        return `"${file.name}" has ${plural(sizes.length, 'page')}; this project has ${model.pages.length}.`;
    }
    const wrong = sizes.findIndex((s, i) => !sizeSuggestsBoard(s, model.pages[i]));
    if (wrong >= 0) {
        return `Page ${wrong + 1} of "${file.name}" would be ${px(sizes[wrong])} pixels, but this project's page ${wrong + 1} is ${px(model.pages[wrong])}.`;
    }
    return null;
}

function whyNotImages(model: BoardNeeds, files: readonly BoardFile[], sizes: readonly BoardSize[]): string | null {
    if (files.length !== model.pages.length) {
        return `${plural(files.length, 'picture')} ${files.length === 1 ? 'was' : 'were'} offered, but this project has ${plural(model.pages.length, 'page')}.`;
    }
    const wrong = sizes.findIndex((s, i) => !sizeSuggestsBoard(s, model.pages[i]));
    if (wrong >= 0) {
        return `Picture ${wrong + 1} ("${files[wrong].name}") is ${px(sizes[wrong])} pixels, but this project's page ${wrong + 1} is ${px(model.pages[wrong])}.`;
    }
    return null;
}

// --- The song

/** The recording a project was timed against: its Full track if it names one, else its Backing. */
export function timedAgainst(model: { audio: ModelAudio; assets: readonly AssetRecord[] }): { asset: AssetId; name?: string } | null {
    const asset = model.audio.full ?? model.audio.backing;
    if (!asset) return null;
    const name = model.assets.find((a) => a.id === asset)?.name;
    return name ? { asset, name } : { asset };
}

/**
 * What to tell the person when the song the app holds is not the one the project's
 * timings were recorded against; null when it is, or when either is not known. It
 * is a report, not a refusal: a project can be worked on with another copy of the
 * song (one saved again as an mp3, say), and nothing later in the flow would let
 * them add the right one.
 */
export function songNotice(model: { audio: ModelAudio; assets: readonly AssetRecord[] }, held: AssetId | null | undefined): string | null {
    const timed = timedAgainst(model);
    if (!timed || !held || held === timed.asset) return null;
    return `The song loaded now is not the recording this project was timed against${timed.name ? ` ("${timed.name}")` : ''}, so its cues may not line up with it.`;
}
