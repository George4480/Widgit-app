// How much of a PDF's sheet a page is read from (format 0.2.4, `pages[].source.pageBox`, src/project/page-box.ts):
// what a file may hold, that a record which is not whole takes the page's whole source with it, that only a project
// with such a page is written as 0.2.4, and that the record goes from the running app to the file, back, and into
// the plan that puts a page's picture back.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    ALIGNMENT_FORMAT, FORMAT_VERSION, NEWEST_FORMAT, PAGE_BOX_MAX, VERSIONS_FORMAT, buildModel, copySource, differences, draftFromSnapshot,
    formatOf, matchBoard, migrate, pageBoxOf, parseSave, samePageBox, serialize, sizeWithPageBox, toDraft,
    type AppSnapshot, type BoardFile, type Issue, type PageBox, type PageSource,
} from '../../src/project';

const ROOT = path.resolve(__dirname, '../..');
const DATE = { date: '2026-01-01T00:00:00.000Z' };
/** A committed 0.2.1 file whose one page is page 1 of a PDF: the basic reference project. */
const basic = (): any => JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.1/basic.json'), 'utf8'));
const BOARD = basic().pages[0].source.asset as string;
const SONG = basic().audio.full as string;
const box = (over: Partial<PageBox> = {}): PageBox => ({ left: 44, top: 59, right: 43, bottom: 59, ...over });
/** The basic project with its page read wider: the page is that much bigger, as the app would have made it. */
const wider = (pageBox: unknown = box()): any => {
    const file = basic();
    file.version = '0.2.4';
    file.pages[0].source = { ...file.pages[0].source, pageBox };
    return file;
};
const codes = (issues: Issue[]) => issues.map((i) => i.code);
/** A format this build does not know: the newest it reads, and one more. */
const LATER = NEWEST_FORMAT.replace(/\d+$/, (n) => String(Number(n) + 1));
const opened = (file: unknown) => {
    const r = migrate(file);
    if (!r.ok) throw new Error('the file does not open');
    return r;
};

describe('a page box', () => {
    it('is four whole numbers of points, none below 0, not all 0, none past the largest page a PDF may have', () => {
        expect(pageBoxOf(box())).toEqual(box());
        expect(pageBoxOf({ left: 0, top: 0, right: 0, bottom: 1 })).toEqual({ left: 0, top: 0, right: 0, bottom: 1 });
        expect(pageBoxOf({ left: PAGE_BOX_MAX, top: 0, right: 0, bottom: 0 })).toEqual({ left: PAGE_BOX_MAX, top: 0, right: 0, bottom: 0 });
        expect(PAGE_BOX_MAX).toBe(14400);
        // A page no wider than its own area has no box.
        expect(pageBoxOf({ left: 0, top: 0, right: 0, bottom: 0 })).toBeNull();
        for (const side of ['left', 'top', 'right', 'bottom'] as const) {
            for (const bad of [-1, 0.5, NaN, Infinity, PAGE_BOX_MAX + 1, '44', null, undefined, true]) {
                expect(pageBoxOf({ ...box(), [side]: bad }), `${side}: ${String(bad)}`).toBeNull();
            }
            const missing: any = box();
            delete missing[side];
            expect(pageBoxOf(missing), `no ${side}`).toBeNull();
        }
        for (const bad of [null, undefined, 44, 'wide', [44, 59, 43, 59]]) expect(pageBoxOf(bad), String(bad)).toBeNull();
    });

    it('is kept as its four numbers and nothing else, in an object of its own', () => {
        const given = { ...box(), units: 'mm', more: true };
        const kept = pageBoxOf(given)!;
        expect(kept).toEqual(box());
        expect(Object.keys(kept)).toEqual(['left', 'top', 'right', 'bottom']);
        kept.left = 1;
        expect(given.left).toBe(44);
    });

    it('is the same as another with the same four numbers; none is the same as none, and as nothing else', () => {
        expect(samePageBox(box(), box())).toBe(true);
        for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(samePageBox(box(), box({ [side]: 7 })), side).toBe(false);
        expect(samePageBox(undefined, null)).toBe(true);
        expect(samePageBox(box(), undefined)).toBe(false);
        expect(samePageBox(null, box())).toBe(false);
    });

    it('makes a page that much bigger each way, at the scale pages are drawn at', () => {
        expect(sizeWithPageBox({ width: 950, height: 1203 }, box(), 2)).toEqual({ width: 950 + 87 * 2, height: 1203 + 118 * 2 });
        expect(sizeWithPageBox({ width: 950, height: 1203 }, box(), 1)).toEqual({ width: 950 + 87, height: 1203 + 118 });
        expect(sizeWithPageBox({ width: 950, height: 1203 }, { left: 3, top: 0, right: 0, bottom: 5 }, 2)).toEqual({ width: 956, height: 1213 });
        // No box: the page's own size, in an object of its own.
        const size = { width: 950, height: 1203 };
        for (const none of [undefined, null]) {
            expect(sizeWithPageBox(size, none, 2)).toEqual(size);
            expect(sizeWithPageBox(size, none, 2)).not.toBe(size);
        }
    });

    it('is copied with its page\'s source, sharing nothing', () => {
        const source: PageSource = { asset: BOARD, page: 3, pageBox: box() };
        const copy = copySource(source);
        expect(copy).toEqual(source);
        expect(copy).not.toBe(source);
        expect(copy.pageBox).not.toBe(source.pageBox);
        // A source with no box is copied with none: no key appears.
        expect(copySource({ asset: BOARD, page: 1 })).toEqual({ asset: BOARD, page: 1 });
        expect('pageBox' in copySource({ asset: BOARD, page: 1 })).toBe(false);
    });
});

describe('the format a project is written as', () => {
    it('is 0.2.4 only where a page is read wider than its own area, whatever else the project holds', () => {
        expect([FORMAT_VERSION, ALIGNMENT_FORMAT, VERSIONS_FORMAT, NEWEST_FORMAT]).toEqual(['0.2.1', '0.2.2', '0.2.3', '0.2.4']);
        const pages: { source?: PageSource }[] = [{ source: { asset: BOARD, page: 1 } }, { source: { asset: BOARD, page: 2, pageBox: box() } }];
        expect(formatOf({ pages })).toBe('0.2.4');
        expect(formatOf({ pages, alignment: {}, versions: {} })).toBe('0.2.4');
        // Without one: as before.
        const plain: { source?: PageSource }[] = [{ source: { asset: BOARD, page: 1 } }, {}];
        expect(formatOf({ pages: plain })).toBe('0.2.1');
        expect(formatOf({ pages: plain, alignment: {} })).toBe('0.2.2');
        expect(formatOf({ pages: plain, versions: {} })).toBe('0.2.3');
        expect(formatOf({ pages: [] })).toBe('0.2.1');
        expect(formatOf({})).toBe('0.2.1');
    });

    it('a project whose pages are as their PDF shows them is written exactly as it was', () => {
        const r = opened(basic());
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.1');
        expect(file.pages[0].source).toEqual({ asset: BOARD, page: 1 });
        expect(differences(basic(), file)).toEqual([]);
    });

    it('a project with a page read wider is written as 0.2.4, and reads back as it was written', () => {
        const r = opened(wider());
        expect(codes(r.issues)).toEqual([]);
        expect(r.from).toBe('0.2.4');
        expect(r.model.pages[0].source).toEqual({ asset: BOARD, page: 1, pageBox: box() });
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.4');
        expect(file.pages[0].source).toEqual({ asset: BOARD, page: 1, pageBox: box() });
        expect(differences(wider(), file)).toEqual([]);
        // Against the same project without one, only the version and the page's source differ.
        expect(differences(basic(), file).map((d) => d.split(':')[0]).sort()).toEqual(['pages[0].source.pageBox', 'version']);
        // What is written is a copy: changing the file does not change the model.
        file.pages[0].source!.pageBox!.left = 999;
        expect(r.model.pages[0].source!.pageBox!.left).toBe(44);
    });

    it('a 0.2.4 file is not called newer than this build; a later one is', () => {
        expect(codes(parseSave(wider()).issues)).toEqual([]);
        expect(codes(parseSave({ ...wider(), version: LATER }).issues)).toEqual(['version.newer']);
    });

    it('a page box under another version number is still read: the number says who wrote the file, not what may be in it', () => {
        const r = opened({ ...wider(), version: '0.2.1' });
        expect(r.model.pages[0].source!.pageBox).toEqual(box());
        expect(serialize(r.model, DATE).version).toBe('0.2.4');
    });
});

describe('a page box that is not whole', () => {
    it('takes the page\'s whole source with it, and says so: the tiles are placed on the wider page', () => {
        for (const bad of [{ ...box(), left: -3 }, { ...box(), top: 1.5 }, { left: 0, top: 0, right: 0, bottom: 0 }, { left: 44 }, 'whole', null, 7, []]) {
            const r = opened(wider(bad));
            expect(codes(r.issues), JSON.stringify(bad)).toEqual(['source.invalid']);
            expect(r.issues[0]).toMatchObject({ path: 'pages[0].source', message: 'The record of where this page came from is not valid and was left out.' });
            expect(r.model.pages[0].source, JSON.stringify(bad)).toBeUndefined();
            // The page and its tiles are kept: only the record of where the picture comes from is gone.
            expect(r.model.pages[0].tiles).toHaveLength(16);
            expect(serialize(r.model, DATE).version).toBe('0.2.1');
        }
    });

    it('is refused where the file is read, before the model is asked: a file is whatever was found on a disk', () => {
        const read = parseSave(wider({ ...box(), left: -3 }));
        expect(codes(read.issues)).toEqual(['source.invalid']);
        expect(read.draft!.pages[0].source).toBeUndefined();
        // And what is read of a whole one is its four numbers, in an object that is not the file's.
        const file = wider({ ...box(), found: 'by looking' });
        const kept = parseSave(file).draft!.pages[0].source!;
        expect(kept.pageBox).toEqual(box());
        expect(kept.pageBox).not.toBe(file.pages[0].source.pageBox);
    });

    it('is refused by the model too, where the running app hands it one', () => {
        const draft = toDraft(opened(basic()).model);
        draft.pages[0].source = { asset: BOARD, page: 1, pageBox: { left: 1.5, top: 0, right: 0, bottom: 0 } };
        const built = buildModel(draft);
        expect(codes(built.issues)).toEqual(['source.invalid']);
        expect(built.model.pages[0].source).toBeUndefined();
    });

    it('on a page that is not a PDF\'s is left out with the source, and said: a picture is its own whole', () => {
        const draft = toDraft(opened(basic()).model);
        draft.pages[0].source = { asset: SONG, page: 1, pageBox: box() };   // an asset the file lists, but not a PDF
        const built = buildModel(draft);
        expect(codes(built.issues)).toEqual(['source.page-box.not-pdf']);
        expect(built.issues[0].message).toBe('Page 1 is recorded as read wider than its board\'s page, which only a page of a PDF can be, so the record of where it came from was left out.');
        expect(built.model.pages[0].source).toBeUndefined();
        // Without a box the same source is kept: the rule is about the box.
        draft.pages[0].source = { asset: SONG, page: 1 };
        expect(buildModel(draft).model.pages[0].source).toEqual({ asset: SONG, page: 1 });

        // A board of pictures: each page is a picture, and a picture has no page area to be read wider than.
        const pictures = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.1/image-board.json'), 'utf8'));
        const picture = pictures.pages[1].source;
        pictures.pages[1].source = { ...picture, pageBox: box() };
        const r = opened(pictures);
        expect(codes(r.issues)).toEqual(['source.page-box.not-pdf']);
        expect(r.issues[0]).toMatchObject({ path: 'pages[1].source' });
        expect(r.issues[0].message).toMatch(/^Page 2 is recorded as read wider/);
        expect(r.model.pages.map((p) => p.source)).toEqual([pictures.pages[0].source, undefined, pictures.pages[2].source]);
        expect(serialize(r.model, DATE).version).toBe('0.2.1');
    });

    it('with unknown keys beside its numbers is kept as its numbers', () => {
        const r = opened(wider({ ...box(), found: 'by looking' }));
        expect(codes(r.issues)).toEqual([]);
        expect(r.model.pages[0].source!.pageBox).toEqual(box());
    });
});

describe('from the running app to the file, and back to a page\'s picture', () => {
    it('the app\'s page keeps its box through the model, each copy its own', () => {
        const model = opened(wider()).model;
        const draft = toDraft(model);
        expect(draft.pages[0].source).toEqual({ asset: BOARD, page: 1, pageBox: box() });
        expect(draft.pages[0].source!.pageBox).not.toBe(model.pages[0].source!.pageBox);
        const built = buildModel(draft).model;
        expect(built.pages[0].source!.pageBox).toEqual(box());
        expect(built.pages[0].source!.pageBox).not.toBe(draft.pages[0].source!.pageBox);
    });

    it('a snapshot of the app with a wider page gives a draft that holds it, sharing nothing', () => {
        const source: PageSource = { asset: BOARD, page: 1, pageBox: box() };
        // The running app's state for the basic project, as index.tsx hands it over, with its page read wider.
        const m = opened(basic()).model;
        const where = new Map<string, { page: number; sym: number }>();
        m.pages.forEach((p, page) => p.tiles.forEach((t, sym) => where.set(t.id, { page, sym })));
        const snapshot: AppSnapshot = {
            title: m.title, mode: m.mode,
            pages: m.pages.map((p) => ({ width: p.width, height: p.height, legacySequence: [...p.legacySequence], source, tiles: p.tiles.map((t) => ({ ...t })) })),
            steps: m.sequence.map((o) => ({ id: o.id, ...where.get(o.tile)! })),
            flat: m.sequence.map((o) => ({ startTime: o.timing?.start ?? 0, endTime: o.timing?.end ?? 0, direction: o.timing?.direction ?? '', occurrence: o.id, tile: o.tile })),
            round: { start: -1, end: -1 }, settings: m.settings, names: m.names, ids: m.ids, assets: m.assets, audio: m.audio,
        };
        const draft = draftFromSnapshot(snapshot);
        expect(draft.pages[0].source).toEqual(source);
        expect(draft.pages[0].source).not.toBe(source);
        expect(draft.pages[0].source!.pageBox).not.toBe(source.pageBox);
        const file = serialize(buildModel(draft).model, DATE);
        expect(file.version).toBe('0.2.4');
        expect(file.pages[0].source).toEqual(source);
    });

    it('the plan that puts a page\'s picture back says how wide to read it, and a page as its PDF shows it says nothing', async () => {
        const file: BoardFile = { asset: BOARD, kind: 'pdf', name: 'a4p-4x4.pdf', pages: async () => [{ width: 950, height: 1203 }, { width: 950, height: 1203 }] };
        const needs = (sources: PageSource[]) => ({
            mode: 'karaoke', names: { pdfName: 'a4p-4x4.pdf', imageNames: [], audioVocalName: '', audioBackingName: '' },
            assets: [{ id: BOARD, kind: 'pdf' as const, bytes: 7883, name: 'a4p-4x4.pdf' }],
            pages: sources.map((source) => ({ width: 1124, height: 1439, source })),
        });
        const held = box();
        const match = await matchBoard(needs([{ asset: BOARD, page: 1, pageBox: held }, { asset: BOARD, page: 2 }]), [file]);
        expect(match.kind).toBe('identified');
        if (match.kind !== 'identified') return;
        expect(match.pages).toEqual([
            { page: 0, asset: BOARD, sourcePage: 1, pageBox: box() },
            { page: 1, asset: BOARD, sourcePage: 2 },
        ]);
        expect('pageBox' in match.pages[1]).toBe(false);
        // The plan's box is its own: whoever draws from it cannot change the project's.
        expect(match.pages[0].pageBox).not.toBe(held);
    });
});
