// Which pages an offered board file may restore (src/project/board.ts).
//
// Pure: the matcher is given a description of each file (its content id, its
// pages' sizes) and answers with a plan or a reason. The models are real: the
// committed saved projects, read through migrate().

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    boardFitsPage, matchBoard, migrate, noneReadable, pageList, sizeSuggestsBoard, skippedNote, songNotice, timedAgainst,
    type AssetId, type BoardFile, type BoardMatch, type BoardSize, type ProjectModel,
} from '../../src/project';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const saved = (version: string, name: string): ProjectModel => {
    const r = migrate(JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/formats', version, `${name}.json`), 'utf8')));
    if (!r.ok) throw new Error(`${version}/${name} did not load`);
    return r.model;
};

const id = (n: number): AssetId => `sha256:${n.toString(16).padStart(64, '0')}`;

/** A PDF as the app would draw it: these page sizes. Counts how often it is looked inside. */
function pdf(name: string, asset: AssetId, sizes: BoardSize[]): BoardFile & { looked: number } {
    const file = { asset, kind: 'pdf' as const, name, looked: 0, pages: async () => { file.looked++; return sizes; } };
    return file;
}
function picture(name: string, asset: AssetId, size: BoardSize): BoardFile & { looked: number } {
    const file = { asset, kind: 'image' as const, name, looked: 0, pages: async () => { file.looked++; return [size]; } };
    return file;
}
const A4: BoardSize = { width: 1190, height: 1683 };
const pagesOf = (m: BoardMatch) => ('pages' in m ? m.pages : []);

describe('whether a page of a board can be the picture of a page of a project', () => {
    const page: BoardSize = { width: 1190, height: 1683 };

    it('agrees within a pixel, which is how far a PDF page differs between two builds of pdf.js', () => {
        expect(boardFitsPage({ width: 1190, height: 1683 }, page)).toBe(true);
        expect(boardFitsPage({ width: 1191, height: 1682 }, page)).toBe(true);
        expect(boardFitsPage({ width: 1189, height: 1684 }, page)).toBe(true);
        expect(boardFitsPage({ width: 1192, height: 1683 }, page)).toBe(false);
        expect(boardFitsPage({ width: 1683, height: 1190 }, page)).toBe(false);
    });

    it('allows a board shorter than the page, because the app makes a page taller when tiles are placed below it', () => {
        expect(boardFitsPage({ width: 1190, height: 1583 }, page)).toBe(true);
        expect(boardFitsPage({ width: 1190, height: 1 }, page)).toBe(true);
    });

    it('does not allow a board taller than the page, which would be cut off', () => {
        expect(boardFitsPage({ width: 1190, height: 1685 }, page)).toBe(false);
        expect(boardFitsPage({ width: 1190, height: 2000 }, page)).toBe(false);
    });

    it('lets a size alone point to a board only while the page is at most twice as tall as it', () => {
        expect(sizeSuggestsBoard({ width: 1190, height: 1683 }, page)).toBe(true);
        expect(sizeSuggestsBoard({ width: 1190, height: 1583 }, page)).toBe(true);
        expect(sizeSuggestsBoard({ width: 1190, height: 842 }, page)).toBe(true);     // exactly half, rounded up
        expect(sizeSuggestsBoard({ width: 1190, height: 800 }, page)).toBe(false);
        expect(sizeSuggestsBoard({ width: 1190, height: 1685 }, page)).toBe(false);   // taller than the page: not a fit at all
    });
});

describe('a project that names its board by content', () => {
    const model = saved('0.2.0', 'multipage-repeats');
    const board = model.pages[0].source!.asset;

    it('takes its pages from the file whose contents are the board, whatever the file is called', () => {
        const file = pdf('copy of boards (1).pdf', board, [A4, A4]);
        return expect(matchBoard(model, [file])).resolves.toEqual({
            kind: 'identified',
            pages: [{ page: 0, asset: board, sourcePage: 1 }, { page: 1, asset: board, sourcePage: 2 }],
            left: [],
            missing: [],
        });
    });

    it('refuses a file with other contents, names what the project used, and changes nothing', async () => {
        const result = await matchBoard(model, [pdf('other.pdf', id(7), [A4, A4])]);
        expect(result).toEqual({
            kind: 'refused',
            reason: '"other.pdf" is not the board this project was made from. It used "two-page.pdf". Nothing was changed.',
        });
    });

    it('does not trust a name: a file called what the board was called, with other contents, is refused and says why', async () => {
        const result = await matchBoard(model, [pdf('two-page.pdf', id(7), [A4, A4])]);
        expect(result).toEqual({
            kind: 'refused',
            reason: '"two-page.pdf" has the name of the board this project was made from, but not the same contents: '
                + 'it may have been edited or saved again since. Nothing was changed.',
        });
    });

    it('does not trust page sizes either: one changed byte is a different board even if every page is the same size', async () => {
        const result = await matchBoard(model, [pdf('two-page.pdf', id(8), [A4, A4])]);
        expect(result.kind).toBe('refused');
    });

    it('is not fooled by a file that has the right contents among wrong ones: the right one is used', async () => {
        const result = await matchBoard(model, [pdf('other.pdf', id(7), [A4, A4]), pdf('mine.pdf', board, [A4, A4])]);
        expect(result.kind).toBe('identified');
    });

    it('never looks inside a file that is not the board', async () => {
        const stranger = pdf('other.pdf', id(7), [A4, A4]);
        await matchBoard(model, [stranger, pdf('mine.pdf', board, [A4, A4])]);
        expect(stranger.looked).toBe(0);
    });

    it('looks inside the board once, however many pages use it', async () => {
        const mine = pdf('mine.pdf', board, [A4, A4]);
        await matchBoard(model, [mine]);
        expect(mine.looked).toBe(1);
    });

    it('leaves a page whose number the board does not have, and still restores the others', async () => {
        const result = await matchBoard(model, [pdf('mine.pdf', board, [A4])]);
        expect(result).toEqual({
            kind: 'identified',
            pages: [{ page: 0, asset: board, sourcePage: 1 }],
            left: [1],
            missing: ['two-page.pdf'],
        });
    });

    it('asks for nothing when nothing was offered', async () => {
        expect(await matchBoard(model, [])).toEqual({ kind: 'refused', reason: 'No board was offered.' });
    });
});

describe('a project whose board is a set of pictures', () => {
    const model = saved('0.2.0', 'image-board');
    const [p1, , p3] = model.pages.map((p) => p.source!.asset);
    const size: BoardSize = { width: 1000, height: 1414 };

    it('restores the pages whose pictures were offered and says which board the others need', async () => {
        const result = await matchBoard(model, [picture('image-3page-p3.png', p3, size), picture('renamed.png', p1, size)]);
        expect(result).toEqual({
            kind: 'identified',
            pages: [{ page: 0, asset: p1, sourcePage: 1 }, { page: 2, asset: p3, sourcePage: 1 }],
            left: [1],
            missing: ['image-3page-p2.png'],
        });
        expect(pagesOf(result).map((p) => p.page)).toEqual([0, 2]);
    });

    it('lists the names of the boards still needed once each, and only those it knows', async () => {
        const result = await matchBoard(model, [picture('image-3page-p1.png', p1, size)]);
        expect(result).toMatchObject({ kind: 'identified', left: [1, 2], missing: ['image-3page-p2.png', 'image-3page-p3.png'] });
    });

    it('refuses pictures that are none of them the project\'s, naming up to three and counting the rest', async () => {
        const stray = [1, 2, 3, 4, 5].map((n) => picture(`x${n}.png`, id(n), size));
        const result = await matchBoard(model, stray);
        expect(result).toEqual({
            kind: 'refused',
            reason: 'None of "x1.png", "x2.png", "x3.png" and 2 more is a board this project was made from. '
                + 'It used "image-3page-p1.png", "image-3page-p2.png" and "image-3page-p3.png". Nothing was changed.',
        });
    });
});

describe('a project saved before boards were named by content', () => {
    const model = saved('0.1.0', 'multipage-repeats');

    it('offers a file that fits, with the name it was saved under, and applies nothing', async () => {
        const result = await matchBoard(model, [pdf('two-page.pdf', id(1), [A4, A4])]);
        expect(result).toEqual({
            kind: 'provisional',
            pages: [{ page: 0, asset: id(1), sourcePage: 1 }, { page: 1, asset: id(1), sourcePage: 2 }],
            names: ['two-page.pdf'],
            sameName: true,
            saved: 'two-page.pdf',
            grown: [],
        });
    });

    it('still offers a file with another name that fits, and says it is another name', async () => {
        const result = await matchBoard(model, [pdf('boards v2.pdf', id(1), [A4, A4])]);
        expect(result).toMatchObject({ kind: 'provisional', names: ['boards v2.pdf'], sameName: false, saved: 'two-page.pdf' });
    });

    it('accepts a size a pixel out, as a different pdf.js would draw it', async () => {
        const result = await matchBoard(model, [pdf('two-page.pdf', id(1), [{ width: 1191, height: 1683 }, A4])]);
        expect(result.kind).toBe('provisional');
    });

    describe('a page the app made taller than its board (tiles were placed below the end of the page)', () => {
        const taller = (pages: number[]): ProjectModel => ({
            ...model, pages: model.pages.map((p, i) => (pages.includes(i) ? { ...p, height: p.height + 100 } : p)),
        });

        it('is offered its own board, with the pages that are taller than it named', async () => {
            const result = await matchBoard(taller([1]), [pdf('two-page.pdf', id(1), [A4, A4])]);
            expect(result).toEqual({
                kind: 'provisional',
                pages: [{ page: 0, asset: id(1), sourcePage: 1 }, { page: 1, asset: id(1), sourcePage: 2 }],
                names: ['two-page.pdf'],
                sameName: true,
                saved: 'two-page.pdf',
                grown: [1],
            });
        });

        it('names every page that is taller, and none that is only a pixel out', async () => {
            const pixelOut: BoardSize = { width: 1190, height: 1682 };
            expect(await matchBoard(taller([1]), [pdf('two-page.pdf', id(1), [pixelOut, A4])])).toMatchObject({ kind: 'provisional', grown: [1] });
            expect(await matchBoard(taller([0, 1]), [pdf('two-page.pdf', id(1), [A4, A4])])).toMatchObject({ kind: 'provisional', grown: [0, 1] });
        });

        it('is not offered a file that is less than half as tall as the page: a size alone does not make it the board', async () => {
            const short: BoardSize = { width: 1190, height: 800 };
            expect(await matchBoard(model, [pdf('x.pdf', id(1), [A4, short])])).toEqual({
                kind: 'refused',
                reason: 'Page 2 of "x.pdf" would be 1190 × 800 pixels, but this project\'s page 2 is 1190 × 1683. Nothing was changed.',
            });
        });

        it('is not offered a file whose page is taller than the project\'s, which the page could not hold', async () => {
            const tall: BoardSize = { width: 1190, height: 1783 };
            expect(await matchBoard(model, [pdf('x.pdf', id(1), [A4, tall])])).toMatchObject({
                kind: 'refused',
                reason: 'Page 2 of "x.pdf" would be 1190 × 1783 pixels, but this project\'s page 2 is 1190 × 1683. Nothing was changed.',
            });
        });

        it('is the same for a set of pictures', async () => {
            const images = saved('0.1.0', 'image-board');
            const size: BoardSize = { width: 1000, height: 1414 };
            const grownImages: ProjectModel = {
                ...images, pages: images.pages.map((p, i) => (i === 2 ? { ...p, height: p.height + 100 } : p)),
            };
            const three = ['image-3page-p1.png', 'image-3page-p2.png', 'image-3page-p3.png'].map((n, i) => picture(n, id(10 + i), size));
            expect(await matchBoard(grownImages, three)).toMatchObject({ kind: 'provisional', grown: [2] });
            const small = [three[0], three[1], picture('c.png', id(20), { width: 1000, height: 600 })];
            expect(await matchBoard(grownImages, small)).toEqual({
                kind: 'refused',
                reason: 'Picture 3 ("c.png") is 1000 × 600 pixels, but this project\'s page 3 is 1000 × 1514. Nothing was changed.',
            });
        });
    });

    it('refuses a file with the wrong number of pages, giving both numbers', async () => {
        expect(await matchBoard(model, [pdf('x.pdf', id(1), [A4])])).toEqual({
            kind: 'refused',
            reason: '"x.pdf" has 1 page; this project has 2. Nothing was changed.',
        });
        expect(await matchBoard(model, [pdf('x.pdf', id(1), [A4, A4, A4])])).toMatchObject({
            reason: '"x.pdf" has 3 pages; this project has 2. Nothing was changed.',
        });
    });

    it('refuses a file whose pages are another size, naming the first page that differs', async () => {
        const wide: BoardSize = { width: 1683, height: 1190 };
        expect(await matchBoard(model, [pdf('x.pdf', id(1), [A4, wide])])).toEqual({
            kind: 'refused',
            reason: 'Page 2 of "x.pdf" would be 1683 × 1190 pixels, but this project\'s page 2 is 1190 × 1683. Nothing was changed.',
        });
    });

    it('prefers the file with the saved name when two would fit', async () => {
        const result = await matchBoard(model, [pdf('aaa.pdf', id(1), [A4, A4]), pdf('two-page.pdf', id(2), [A4, A4])]);
        expect(result).toMatchObject({ kind: 'provisional', names: ['two-page.pdf'], sameName: true });
        expect(pagesOf(result)[0].asset).toBe(id(2));
    });

    it('refuses a printable board, which was made on a blank page and has nothing behind it to restore', async () => {
        const blank: ProjectModel = { ...model, mode: 'board' };
        expect(await matchBoard(blank, [pdf('two-page.pdf', id(1), [A4, A4])])).toEqual({
            kind: 'refused',
            reason: 'This project was made on a blank page, so it has no board to put back.',
        });
    });

    describe('with a set of pictures', () => {
        const images = saved('0.1.0', 'image-board');
        const size: BoardSize = { width: 1000, height: 1414 };
        const three = ['image-3page-p1.png', 'image-3page-p2.png', 'image-3page-p3.png'].map((n, i) => picture(n, id(10 + i), size));

        it('takes the pictures in the order given, one per page', async () => {
            const result = await matchBoard(images, three);
            expect(result).toEqual({
                kind: 'provisional',
                pages: [0, 1, 2].map((page) => ({ page, asset: id(10 + page), sourcePage: 1 })),
                names: three.map((f) => f.name),
                sameName: true,
                saved: three.map((f) => f.name).join(', '),
                grown: [],
            });
        });

        it('refuses too few pictures, saying how many there should be', async () => {
            expect(await matchBoard(images, three.slice(0, 2))).toEqual({
                kind: 'refused',
                reason: '2 pictures were offered, but this project has 3 pages. Nothing was changed.',
            });
            expect(await matchBoard(images, three.slice(0, 1))).toMatchObject({
                reason: '1 picture was offered, but this project has 3 pages. Nothing was changed.',
            });
        });

        it('refuses a picture of another size, naming it', async () => {
            const odd = [three[0], picture('b.png', id(20), { width: 800, height: 600 }), three[2]];
            expect(await matchBoard(images, odd)).toEqual({
                kind: 'refused',
                reason: 'Picture 2 ("b.png") is 800 × 600 pixels, but this project\'s page 2 is 1000 × 1414. Nothing was changed.',
            });
        });

        it('says when the pictures have other names than the project was saved with', async () => {
            const renamed = three.map((f, i) => picture(`scan-${i}.png`, id(30 + i), size));
            expect(await matchBoard(images, renamed)).toMatchObject({ kind: 'provisional', sameName: false });
        });
    });

    it('gives every reason when several files are offered and none fits', async () => {
        const result = await matchBoard(model, [pdf('a.pdf', id(1), [A4]), pdf('b.pdf', id(2), [A4, A4, A4])]);
        expect(result).toEqual({
            kind: 'refused',
            reason: '"a.pdf" has 1 page; this project has 2. "b.pdf" has 3 pages; this project has 2. Nothing was changed.',
        });
    });
});

describe('a file that cannot be read, and a match that is stopped', () => {
    const legacy = saved('0.1.0', 'multipage-repeats');
    const identified = saved('0.2.0', 'multipage-repeats');
    const board = identified.pages[0].source!.asset;
    const pictures = saved('0.2.0', 'image-board');
    const size: BoardSize = { width: 1000, height: 1414 };

    /** A file whose pages cannot be read: looking inside it fails, as pdf.js does with a damaged PDF. */
    function damaged(name: string, asset: AssetId, kind: 'pdf' | 'image' = 'pdf'): BoardFile & { looked: number } {
        const file = { asset, kind, name, looked: 0, pages: async (): Promise<BoardSize[]> => { file.looked++; throw new Error('Invalid PDF structure.'); } };
        return file;
    }

    it('skips a damaged PDF offered with the board, names it, and still offers the board (KD75)', async () => {
        // The damaged file comes first: the matcher does not give up at the first file it cannot read.
        const result = await matchBoard(legacy, [damaged('damaged.pdf', id(9)), pdf('two-page.pdf', id(1), [A4, A4])]);
        expect(result).toEqual({
            kind: 'provisional',
            pages: [{ page: 0, asset: id(1), sourcePage: 1 }, { page: 1, asset: id(1), sourcePage: 2 }],
            names: ['two-page.pdf'],
            sameName: true,
            saved: 'two-page.pdf',
            grown: [],
            skipped: ['damaged.pdf'],
        });
    });

    it('gives the reasons for the files it could read, and names the ones it could not', async () => {
        const result = await matchBoard(legacy, [pdf('a.pdf', id(1), [A4]), damaged('b.pdf', id(2))]);
        expect(result).toEqual({
            kind: 'refused',
            reason: '"a.pdf" has 1 page; this project has 2. Nothing was changed.',
            skipped: ['b.pdf'],
        });
    });

    it('says so when no file offered can be read', async () => {
        const result = await matchBoard(legacy, [damaged('a.pdf', id(1)), damaged('b.png', id(2), 'image')]);
        expect(result).toEqual({
            kind: 'refused',
            reason: '"a.pdf" and "b.png" could not be read, so no pictures were put back.',
            skipped: ['a.pdf', 'b.png'],
        });
    });

    it('names the files it skipped in the order they were offered, though it looks inside the PDFs first', async () => {
        const result = await matchBoard(legacy, [damaged('first.png', id(1), 'image'), damaged('second.pdf', id(2))]);
        expect(result).toEqual({
            kind: 'refused',
            reason: '"first.png" and "second.pdf" could not be read, so no pictures were put back.',
            skipped: ['first.png', 'second.pdf'],
        });
    });

    it('judges the pictures that can be read as the set offered, without the one that cannot', async () => {
        const images = saved('0.1.0', 'image-board');
        const files = [picture('p1.png', id(10), size), damaged('p2.png', id(11), 'image'), picture('p3.png', id(12), size)];
        expect(await matchBoard(images, files)).toEqual({
            kind: 'refused',
            reason: '2 pictures were offered, but this project has 3 pages. Nothing was changed.',
            skipped: ['p2.png'],
        });
    });

    it('skips a picture that reads as having no page at all, and takes the pages from the pictures it kept', async () => {
        const images = saved('0.1.0', 'image-board');
        const empty: BoardFile = { asset: id(13), kind: 'image', name: 'empty.png', pages: async () => [] };
        const three = ['image-3page-p1.png', 'image-3page-p2.png', 'image-3page-p3.png'].map((n, i) => picture(n, id(10 + i), size));
        // Offered first, so a plan made from the pictures offered rather than those kept would be a page out.
        expect(await matchBoard(images, [empty, ...three])).toEqual({
            kind: 'provisional',
            pages: [0, 1, 2].map((page) => ({ page, asset: id(10 + page), sourcePage: 1 })),
            names: three.map((f) => f.name),
            sameName: true,
            saved: three.map((f) => f.name).join(', '),
            grown: [],
            skipped: ['empty.png'],
        });
    });

    it('skips a file whose reader fails before it starts, as it does one that fails later', async () => {
        const throws: BoardFile = { asset: id(9), kind: 'pdf', name: 'throws.pdf', pages: () => { throw new Error('no reader'); } };
        expect(await matchBoard(legacy, [throws, pdf('two-page.pdf', id(1), [A4, A4])])).toMatchObject({ kind: 'provisional', skipped: ['throws.pdf'] });
    });

    it('skips the board of a project that names it, when the board itself cannot be read, and judges the rest', async () => {
        expect(await matchBoard(identified, [damaged('mine.pdf', board), pdf('other.pdf', id(7), [A4, A4])])).toEqual({
            kind: 'refused',
            reason: '"other.pdf" is not the board this project was made from. It used "two-page.pdf". Nothing was changed.',
            skipped: ['mine.pdf'],
        });
    });

    it('skips every file with the contents of one that cannot be read, without looking inside the others', async () => {
        const copy = pdf('copy.pdf', board, [A4, A4]);
        expect(await matchBoard(identified, [damaged('mine.pdf', board), copy])).toEqual({
            kind: 'refused',
            reason: '"mine.pdf" and "copy.pdf" could not be read, so no pictures were put back.',
            skipped: ['mine.pdf', 'copy.pdf'],
        });
        expect(copy.looked).toBe(0);
    });

    it('restores what the files it can read restore, and says which board the rest still need', async () => {
        const [p1, p2, p3] = pictures.pages.map((p) => p.source!.asset);
        const result = await matchBoard(pictures, [picture('p1.png', p1, size), damaged('p2.png', p2, 'image'), picture('p3.png', p3, size)]);
        expect(result).toEqual({
            kind: 'identified',
            pages: [{ page: 0, asset: p1, sourcePage: 1 }, { page: 2, asset: p3, sourcePage: 1 }],
            left: [1],
            missing: ['image-3page-p2.png'],
            skipped: ['p2.png'],
        });
    });

    /** Files that count how many are being looked inside at once, and remember the most. */
    function oneAtATime(): { most: number; file: (name: string, asset: AssetId, kind: 'pdf' | 'image', sizes: BoardSize[]) => BoardFile } {
        const state = { now: 0, most: 0 };
        return {
            get most() { return state.most; },
            file: (name, asset, kind, sizes) => ({
                asset, kind, name,
                pages: async () => {
                    state.most = Math.max(state.most, ++state.now);
                    await new Promise((r) => setTimeout(r, 5));
                    state.now--;
                    return sizes;
                },
            }),
        };
    }

    it('looks inside one file at a time, pictures as well as PDFs', async () => {
        const images = saved('0.1.0', 'image-board');
        const watch = oneAtATime();
        const files = ['p1.png', 'p2.png', 'p3.png'].map((n, i) => watch.file(n, id(10 + i), 'image', [size]));
        expect(await matchBoard(images, files)).toMatchObject({ kind: 'provisional' });
        expect(watch.most).toBe(1);
        const pdfs = oneAtATime();
        await matchBoard(legacy, [pdfs.file('a.pdf', id(1), 'pdf', [A4]), pdfs.file('b.pdf', id(2), 'pdf', [A4, A4])]);
        expect(pdfs.most).toBe(1);
    });

    it('says which file it is about to look inside, and how many it will look inside in all', async () => {
        const told: [string, number, number][] = [];
        const onRead = (name: string, before: number, total: number) => { told.push([name, before, total]); };
        await matchBoard(legacy, [pdf('a.pdf', id(1), [A4]), picture('b.png', id(2), size), pdf('c.pdf', id(3), [A4, A4])], { onRead });
        // PDFs first, then pictures, as they are judged.
        expect(told).toEqual([['a.pdf', 0, 3], ['c.pdf', 1, 3], ['b.png', 2, 3]]);
        told.length = 0;
        // A project that names its board looks inside only the files that are its board: one here, of the three offered.
        await matchBoard(identified, [pdf('x.pdf', id(7), [A4, A4]), pdf('mine.pdf', board, [A4, A4]), pdf('y.pdf', id(8), [A4])], { onRead });
        expect(told).toEqual([['mine.pdf', 0, 1]]);
    });

    it('answers cancelled at once when stopped while a file is being looked inside, and looks inside no more', async () => {
        const stop = new AbortController();
        const slow: BoardFile & { looked: number } = { asset: id(1), kind: 'pdf', name: 'slow.pdf', looked: 0, pages: () => { slow.looked++; return new Promise<BoardSize[]>(() => {}); } };
        const next = pdf('two-page.pdf', id(2), [A4, A4]);
        const answer = matchBoard(legacy, [slow, next], { signal: stop.signal, onRead: () => { queueMicrotask(() => stop.abort()); } });
        // The first file never finishes: only the stop can end the match.
        expect(await answer).toEqual({ kind: 'cancelled' });
        expect(slow.looked).toBe(1);
        expect(next.looked).toBe(0);
    });

    it('answers cancelled without looking inside or naming anything when stopped before it starts, for either kind of project', async () => {
        const stop = new AbortController();
        stop.abort();
        const told: string[] = [];
        const options = { signal: stop.signal, onRead: (name: string) => { told.push(name); } };
        const mine = pdf('mine.pdf', board, [A4, A4]);
        const legacyFile = pdf('two-page.pdf', id(1), [A4, A4]);
        expect(await matchBoard(identified, [mine], options)).toEqual({ kind: 'cancelled' });
        expect(await matchBoard(legacy, [legacyFile], options)).toEqual({ kind: 'cancelled' });
        expect(await matchBoard(pictures, [picture('p1.png', pictures.pages[0].source!.asset, size)], options)).toEqual({ kind: 'cancelled' });
        expect(await matchBoard(saved('0.1.0', 'image-board'), [picture('p1.png', id(10), size)], options)).toEqual({ kind: 'cancelled' });
        expect(mine.looked + legacyFile.looked).toBe(0);
        expect(told).toEqual([]);
    });

    it('answers cancelled when stopped as the next file is named, and does not look inside it', async () => {
        const stop = new AbortController();
        const first = pdf('a.pdf', id(1), [A4]);
        // Never finishes: were it looked inside, only a stop it missed could end the match, and the test would time out.
        const second: BoardFile & { looked: number } = { asset: id(2), kind: 'pdf', name: 'b.pdf', looked: 0, pages: () => { second.looked++; return new Promise<BoardSize[]>(() => {}); } };
        const onRead = (name: string) => { if (name === 'b.pdf') stop.abort(); };
        expect(await matchBoard(legacy, [first, second], { signal: stop.signal, onRead })).toEqual({ kind: 'cancelled' });
        expect([first.looked, second.looked]).toEqual([1, 0]);
    });

    it('stops listening for the stop once each file has been looked inside', async () => {
        let listening = 0;
        const signal = {
            aborted: false,
            addEventListener: () => { listening++; },
            removeEventListener: () => { listening--; },
        } as unknown as AbortSignal;
        await matchBoard(legacy, [pdf('a.pdf', id(1), [A4]), damaged('b.pdf', id(2)), pdf('two-page.pdf', id(3), [A4, A4])], { signal });
        expect(listening).toBe(0);
    });

    it('is what it always was when no file is skipped: no `skipped` in the answer', async () => {
        const result = await matchBoard(legacy, [pdf('two-page.pdf', id(1), [A4, A4])]);
        expect(result).not.toHaveProperty('skipped');
        expect(await matchBoard(identified, [pdf('other.pdf', id(7), [A4, A4])])).not.toHaveProperty('skipped');
    });
});

describe('what is said of files that cannot be read', () => {
    it('names them, and says they were skipped when others were judged', () => {
        expect(skippedNote(['damaged.pdf'])).toBe('"damaged.pdf" could not be read, so it was skipped.');
        expect(skippedNote(['a.pdf', 'b.png'])).toBe('"a.pdf" and "b.png" could not be read, so they were skipped.');
        expect(skippedNote(['a', 'b', 'c', 'd'])).toBe('"a", "b", "c" and 1 more could not be read, so they were skipped.');
    });

    it('says no pictures were put back when none could be read', () => {
        expect(noneReadable(['a.pdf'])).toBe('"a.pdf" could not be read, so no pictures were put back.');
        expect(noneReadable(['a.pdf', 'b.pdf'])).toBe('"a.pdf" and "b.pdf" could not be read, so no pictures were put back.');
    });
});

describe('a project with no pages', () => {
    it('has nothing to put pictures on', async () => {
        const empty: ProjectModel = { ...saved('0.2.0', 'micro'), pages: [] };
        expect(await matchBoard(empty, [pdf('x.pdf', id(1), [A4])])).toEqual({
            kind: 'refused', reason: 'This project has no pages to put pictures on.',
        });
    });
});

describe('the song a project was timed against', () => {
    const model = saved('0.2.0', 'micro');
    const { full, backing } = model.audio;

    it('is its Full track, by content, with the name it had', () => {
        expect(timedAgainst(model)).toEqual({ asset: full, name: 'song8-full-44k.wav' });
    });

    it('is its Backing track when that is the only one it names', () => {
        const only: ProjectModel = { ...model, audio: { backing } };
        expect(timedAgainst(only)).toEqual({ asset: backing, name: 'song8-backing-44k.wav' });
    });

    it('is nothing for a project saved before songs were named by content', () => {
        expect(timedAgainst(saved('0.1.0', 'micro'))).toBeNull();
    });

    it('is not mentioned when the song held is the same recording, under any name', () => {
        expect(songNotice(model, full)).toBeNull();
    });

    it('is not mentioned when the song held is the project\'s own backing track: the same song without the voice', () => {
        expect(songNotice(model, backing)).toBeNull();
        // A project that names only its backing track was timed against it, and a full mix it never named is another recording.
        expect(songNotice({ ...model, audio: { backing } }, full)).not.toBeNull();
    });

    it('is mentioned, with its name, when the song held is another recording', () => {
        expect(songNotice(model, id(5))).toBe(
            'The song loaded now is not the recording this project was timed against ("song8-full-44k.wav"), so its cues may not line up with it.');
    });

    it('is not mentioned when there is nothing to compare', () => {
        expect(songNotice(model, null)).toBeNull();
        expect(songNotice(model, undefined)).toBeNull();
        expect(songNotice(saved('0.1.0', 'micro'), id(5))).toBeNull();
    });
});

describe('listing pages for a message', () => {
    it('counts from 1 and reads as a sentence', () => {
        expect(pageList([0])).toBe('page 1');
        expect(pageList([0, 2])).toBe('pages 1 and 3');
        expect(pageList([0, 1, 3])).toBe('pages 1, 2 and 4');
        expect(pageList([0, 1, 2, 3, 4, 5, 6])).toBe('7 pages');
    });
});
