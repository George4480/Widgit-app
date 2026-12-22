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
//
// Files are looked inside one at a time, and the caller is told which and how many
// (a big PDF takes a moment to open). One that cannot be read is skipped, and named,
// and the others are judged without it: one damaged file must not stop the board
// offered with it being found. The caller can stop a match at any point.

import type { AssetId, AssetRecord, ModelAudio, PageBox, PageSource, SourceNames } from './model';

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

/**
 * One page to restore: page `page` of the project (from 0) takes page `sourcePage` (from 1) of `asset`, read as wide
 * as `pageBox` says where the project's page was (src/project/page-box.ts).
 */
export interface BoardPagePlan {
    page: number;
    asset: AssetId;
    sourcePage: number;
    pageBox?: PageBox;
}

/** How a match is followed, and stopped. */
export interface MatchOptions {
    /** Stops the match: it answers `cancelled` at once, without waiting for the file it is looking inside. */
    signal?: AbortSignal;
    /**
     * Told before each file is looked inside: its name, how many were looked inside before it, and how many will be
     * in all. Only a file that could be the board is looked inside, so the count can be less than the files offered.
     */
    onRead?: (name: string, before: number, total: number) => void;
}

/**
 * The names of the offered files that could not be read, and were skipped while the
 * others were judged. Only there when there are some, so an answer with none is what
 * it always was.
 */
interface Skipped {
    skipped?: string[];
}

export type BoardMatch =
    /** The file is, by content, the board the project names. Apply it without asking. */
    | ({
        kind: 'identified';
        pages: BoardPagePlan[];
        /** Pages of the project (from 0) nothing offered could restore. */
        left: number[];
        /** The names those pages' boards had when the project was made (those it knows). */
        missing: string[];
    } & Skipped)
    /** The project only recorded names and sizes. The file fits; the person decides. */
    | ({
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
    } & Skipped)
    | ({ kind: 'refused'; reason: string } & Skipped)
    /** The match was stopped before it was done. Nothing was decided. */
    | { kind: 'cancelled' };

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

/** What to say of offered files that could not be read, when the others were judged without them. */
export function skippedNote(names: readonly string[]): string {
    return `${nameList(names)} could not be read, so ${names.length === 1 ? 'it was' : 'they were'} skipped.`;
}

/** What to say when no file offered could be read. */
export function noneReadable(names: readonly string[]): string {
    return `${nameList(names)} could not be read, so no pictures were put back.`;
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

/**
 * The names of the files `pages` (from 0; every page if not given) take their pictures from, as the project records
 * them: by content for a project saved from 0.2.0, else the names it was saved with. Empty if it does not say.
 */
export function boardFilesOf(model: BoardNeeds, pages?: readonly number[]): string[] {
    const named = boardNamesOf(model, pages);
    if (named.length > 0) return named;
    if (model.names.pdfName) return [model.names.pdfName];
    const out: string[] = [];
    for (const i of pages ?? model.pages.map((_, n) => n)) {
        const name = model.names.imageNames[i];
        if (name && !out.includes(name)) out.push(name);
    }
    return out;
}

// --- The matcher

const STOPPED = Symbol('stopped');

/**
 * Looks inside files one at a time, for a match that will look inside `total` of them: says which before each, and
 * gives a file's pages, null if it cannot be read, or STOPPED once the match is stopped. A stop does not wait for the
 * file being looked inside: that read is left to finish, and what it gives is not used.
 */
function readerFor(total: number, { signal, onRead }: MatchOptions) {
    let before = 0;
    return async (file: BoardFile): Promise<readonly BoardSize[] | null | typeof STOPPED> => {
        if (signal?.aborted) return STOPPED;
        onRead?.(file.name, before++, total);
        // Stopped by whoever was just told: after this, nothing runs before the stop is listened for.
        if (signal?.aborted) return STOPPED;
        const read = Promise.resolve().then(() => file.pages()).then((pages) => pages, () => null);
        if (!signal) return read;
        let stop = () => {};
        const stopped = new Promise<typeof STOPPED>((resolve) => { stop = () => resolve(STOPPED); });
        signal.addEventListener('abort', stop);
        try {
            return await Promise.race([read, stopped]);
        } finally {
            signal.removeEventListener('abort', stop);
        }
    };
}

/** The names of the offered files that were skipped, in the order offered, for an answer: none, or `skipped`. */
function skippedOf(offered: readonly BoardFile[], unread: ReadonlySet<BoardFile>): Skipped {
    const skipped = offered.filter((f) => unread.has(f)).map((f) => f.name);
    return skipped.length > 0 ? { skipped } : {};
}

/**
 * What may be restored on `model` from the files offered. Never touches anything:
 * the answer is a plan, a plan that needs a person's yes, or a reason.
 *
 * `pages()` is awaited only on files that could be the board, one file at a time.
 * A file whose `pages()` rejects cannot be read: it is skipped, named in the answer,
 * and the others are judged as if it had not been offered.
 */
export async function matchBoard(model: BoardNeeds, offered: readonly BoardFile[], options: MatchOptions = {}): Promise<BoardMatch> {
    if (offered.length === 0) return refused('No board was offered.');
    if (model.pages.length === 0) return refused('This project has no pages to put pictures on.');
    return model.pages.some((p) => p.source) ? matchIdentified(model, offered, options) : matchProvisional(model, offered, options);
}

async function matchIdentified(model: BoardNeeds, offered: readonly BoardFile[], options: MatchOptions): Promise<BoardMatch> {
    const byAsset = new Map<AssetId, BoardFile>();
    for (const file of offered) if (!byAsset.has(file.asset)) byAsset.set(file.asset, file);

    // The files whose contents a page names, each once, in the order the pages need them.
    const wanted: BoardFile[] = [];
    for (const { source } of model.pages) {
        const file = source ? byAsset.get(source.asset) : undefined;
        if (file && !wanted.includes(file)) wanted.push(file);
    }
    const read = readerFor(wanted.length, options);
    const counts = new Map<AssetId, number>();
    const unread = new Set<BoardFile>();
    for (const file of wanted) {
        const sizes = await read(file);
        if (sizes === STOPPED) return { kind: 'cancelled' };
        // Another file with the same contents would fail the same way: it is skipped with it.
        if (sizes === null) offered.filter((f) => f.asset === file.asset).forEach((f) => unread.add(f));
        else counts.set(file.asset, sizes.length);
    }

    const pages: BoardPagePlan[] = [];
    const left: number[] = [];
    for (let i = 0; i < model.pages.length; i++) {
        const source = model.pages[i].source;
        const count = source ? counts.get(source.asset) : undefined;
        // The same bytes always have the same pages, so the last test only fails for a
        // file that names a page its board does not have.
        if (!source || count === undefined || source.page > count) { left.push(i); continue; }
        pages.push({ page: i, asset: source.asset, sourcePage: source.page, ...(source.pageBox ? { pageBox: { ...source.pageBox } } : {}) });
    }
    const skipped = skippedOf(offered, unread);
    if (pages.length === 0) {
        const readable = offered.filter((f) => !unread.has(f));
        return { kind: 'refused', reason: readable.length > 0 ? notTheBoard(model, readable) : noneReadable(skipped.skipped ?? []), ...skipped };
    }
    return { kind: 'identified', pages, left, missing: boardNamesOf(model, left), ...skipped };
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

async function matchProvisional(model: BoardNeeds, offered: readonly BoardFile[], options: MatchOptions): Promise<BoardMatch> {
    if (model.mode === 'board') {
        return refused('This project was made on a blank page, so it has no board to put back.');
    }

    interface Fit { files: BoardFile[]; plan: BoardPagePlan[]; sameName: boolean; saved: string; grown: number[] }
    const fits: Fit[] = [];
    const reasons: string[] = [];
    const pdfs = offered.filter((f) => f.kind === 'pdf');
    const images = offered.filter((f) => f.kind === 'image');
    const read = readerFor(pdfs.length + images.length, options);
    const unread = new Set<BoardFile>();

    for (const file of pdfs) {
        const sizes = await read(file);
        if (sizes === STOPPED) return { kind: 'cancelled' };
        if (sizes === null) { unread.add(file); continue; }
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

    // The pictures that can be read, one per page in the order offered; one that cannot is skipped, and the rest are
    // judged as the set offered.
    const pictures: BoardFile[] = [];
    const sizes: BoardSize[] = [];
    for (const file of images) {
        const got = await read(file);
        if (got === STOPPED) return { kind: 'cancelled' };
        if (got === null || got.length === 0) { unread.add(file); continue; }
        pictures.push(file);
        sizes.push(got[0]);
    }
    if (pictures.length > 0) {
        const why = whyNotImages(model, pictures, sizes);
        if (why) {
            reasons.push(why);
        } else {
            const saved = model.names.imageNames;
            fits.push({
                files: pictures,
                plan: model.pages.map((_, i) => ({ page: i, asset: pictures[i].asset, sourcePage: 1 })),
                sameName: saved.length === pictures.length && pictures.every((f, i) => f.name === saved[i]),
                saved: saved.join(', '),
                grown: grownPages(model, sizes),
            });
        }
    }

    const skipped = skippedOf(offered, unread);
    if (fits.length === 0) {
        // Every file that could be read gave a reason; with none, none could be read.
        return { kind: 'refused', reason: reasons.length > 0 ? `${reasons.join(' ')} Nothing was changed.` : noneReadable(skipped.skipped ?? []), ...skipped };
    }
    // Two files fit: the one with the saved name is the likelier board; the person
    // is shown which one is used either way.
    const best = fits.find((f) => f.sameName) ?? fits[0];
    return {
        kind: 'provisional', pages: best.plan, names: best.files.map((f) => f.name), sameName: best.sameName, saved: best.saved, grown: best.grown,
        ...skipped,
    };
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
    // Either of the project's own tracks is its song: its backing track is the same recording without the voice, so the
    // cues line up with it as well.
    if (!timed || !held || held === model.audio.full || held === model.audio.backing) return null;
    return `The song loaded now is not the recording this project was timed against${timed.name ? ` ("${timed.name}")` : ''}, so its cues may not line up with it.`;
}
