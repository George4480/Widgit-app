// Loading (src/project/load.ts) and the app's state as a draft (src/project/state.ts).
//
// The loader's promise is that a file which cannot be loaded changes nothing, so
// these tests give it a stand-in host that records what it was asked to do, and
// feed it every kind of bad file. Pure: no browser, no app.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    buildModel, draftFromSnapshot, effectiveOrder, issueWarning, LIMITS, loadProject, migrate, sameProject, serialize, toDraft,
    type AppSnapshot, type LoadContext, type LoadOutcome, type ProjectHost, type ProjectModel,
} from '../../src/project';
import { AssetStore } from '../../src/assets';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HISTORICAL = path.join(ROOT, 'test/fixtures/historical');
const FORMATS = path.join(ROOT, 'test/fixtures/formats/0.1.0');
const readJson = (file: string): any => JSON.parse(fs.readFileSync(file, 'utf8'));
const historical = (name: string): any => readJson(path.join(HISTORICAL, `${name}.json`));
const names = (dir: string) => fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.expected.json')).map((f) => f.slice(0, -5)).sort();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// ---------------------------------------------------------------------------
// A stand-in host: holds an "open project", and records every call.
// ---------------------------------------------------------------------------

interface Recorder {
    host: ProjectHost<ProjectModel>;
    calls: string[];
    open: { model: ProjectModel | null };
    contexts: LoadContext[];
}

function recorder(opts: {
    prepare?: (model: ProjectModel, ctx: LoadContext) => Promise<ProjectModel> | ProjectModel;
    commit?: (model: ProjectModel) => void;
} = {}): Recorder {
    const open: Recorder['open'] = { model: null };
    const calls: string[] = [];
    const contexts: LoadContext[] = [];
    const host: ProjectHost<ProjectModel> = {
        async prepare(model, ctx) {
            calls.push('prepare');
            contexts.push(ctx);
            return opts.prepare ? opts.prepare(model, ctx) : model;
        },
        commit(candidate) {
            calls.push('commit');
            if (opts.commit) opts.commit(candidate);
            open.model = candidate;
        },
    };
    return { host, calls, open, contexts };
}

const store = new AssetStore();
const asText = (raw: unknown) => JSON.stringify(raw);

async function load(source: Parameters<typeof loadProject>[0], rec: Recorder): Promise<LoadOutcome> {
    return loadProject(source, store, rec.host);
}

function failed(o: LoadOutcome): Extract<LoadOutcome, { ok: false }> {
    if (o.ok === true) throw new Error('expected the load to be refused');
    return o as Extract<LoadOutcome, { ok: false }>;
}

const FORMAT_NAMES = names(FORMATS);

describe('a good file loads in two steps, in order', () => {
    it('prepares, then commits, once each, with the model it read', async () => {
        const rec = recorder();
        const raw = historical('f13-current');
        const out = await load(asText(raw), rec);
        expect(out.ok).toBe(true);
        expect(rec.calls).toEqual(['prepare', 'commit']);
        expect(rec.open.model).not.toBeNull();
        expect(out.ok && out.model).toBe(rec.open.model);
        expect(out.ok && out.from).toBeTruthy();
    });

    it('does not commit while the host is still preparing', async () => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => (release = resolve));
        const rec = recorder({ prepare: async (m) => { await gate; return m; } });
        const pending = load(asText(historical('f13-current')), rec);
        await new Promise((r) => setTimeout(r, 20));
        expect(rec.calls).toEqual(['prepare']);
        release();
        expect((await pending).ok).toBe(true);
        expect(rec.calls).toEqual(['prepare', 'commit']);
    });

    it('reads the text, the bytes, an array buffer and parsed JSON alike', async () => {
        const raw = historical('f13-current');
        const text = asText(raw);
        const bytes = new TextEncoder().encode(text);
        const models: ProjectModel[] = [];
        for (const source of [text, bytes, bytes.buffer.slice(0) as ArrayBuffer, { json: raw }]) {
            const rec = recorder();
            const out = await load(source, rec);
            expect(out.ok).toBe(true);
            models.push(rec.open.model!);
        }
        for (const m of models.slice(1)) expect(sameProject(models[0], m)).toBe(true);
    });

    it('hands the host the asset store, the format the file said, and what it repaired', async () => {
        const rec = recorder();
        const raw = clone(historical('f13-current'));
        raw.globalSequence.push({ page: 9, sym: 9 });           // a step that points at no tile
        await load(asText(raw), rec);
        const ctx = rec.contexts[0];
        expect(ctx.store).toBe(store);
        expect(ctx.from).toBe(raw.version ?? '0.1.0');
        expect(ctx.issues.map((i) => i.code)).toContain('sequence.invalid-steps');
        expect(ctx.issues.every((i) => i.level === 'warning')).toBe(true);
    });

    it('brings back what the host says it repaired, after what the file itself needed', async () => {
        const rec = recorder({
            prepare: (model, ctx) => {
                ctx.report(issueWarning('tile.picture-unreadable', 'pages[0].symbols[1]', 'The picture on tile 2 of page 1 could not be read.'));
                return model;
            },
        });
        const raw = clone(historical('f13-current'));
        raw.globalSequence.push({ page: 9, sym: 9 });           // a step that points at no tile
        const out = await load(asText(raw), rec);
        expect(out.ok).toBe(true);
        const codes = out.issues.map((i) => i.code);
        expect(codes).toContain('sequence.invalid-steps');
        expect(codes.at(-1)).toBe('tile.picture-unreadable');
        expect(out.issues.at(-1)).toMatchObject({ level: 'warning', path: 'pages[0].symbols[1]' });
        // What the host reports does not leak into what the next load is told.
        const again = await load(asText(clone(historical('f13-current'))), recorder());
        expect(again.issues.map((i) => i.code)).not.toContain('tile.picture-unreadable');
    });

    it.each(FORMAT_NAMES)('opens the committed 0.1.0 file %s', async (name) => {
        const rec = recorder();
        const out = await load(asText(readJson(path.join(FORMATS, `${name}.json`))), rec);
        expect(out.ok).toBe(true);
        expect(rec.calls).toEqual(['prepare', 'commit']);
    });
});

// ---------------------------------------------------------------------------
// Faults: each of these must be refused, with a reason, and the host untouched.
// ---------------------------------------------------------------------------

describe('a file that cannot be loaded changes nothing', () => {
    const good = (): any => clone(historical('f13-current'));
    const text = asText(good());

    const faults: { name: string; source: () => Parameters<typeof loadProject>[0]; stage: string; code: string }[] = [
        { name: 'an empty file', source: () => '', stage: 'parse', code: 'file.not-json' },
        { name: 'a file cut short', source: () => text.slice(0, Math.floor(text.length / 2)), stage: 'parse', code: 'file.not-json' },
        { name: 'text that is not JSON', source: () => 'this is not a project', stage: 'parse', code: 'file.not-json' },
        { name: 'bytes that are not text', source: () => new Uint8Array([0xff, 0xfe, 0x00, 0x80]), stage: 'parse', code: 'file.not-json' },
        { name: 'a list instead of an object', source: () => '[1, 2, 3]', stage: 'validate', code: 'file.not-object' },
        { name: 'null', source: () => 'null', stage: 'validate', code: 'file.not-object' },
        { name: 'another app\'s file', source: () => asText({ ...good(), app: 'Another App' }), stage: 'validate', code: 'file.wrong-app' },
        { name: 'a file with no app name', source: () => asText((() => { const g = good(); delete g.app; return g; })()), stage: 'validate', code: 'file.wrong-app' },
        { name: 'no pages (the historical m1 file)', source: () => asText(historical('m1-no-pages')), stage: 'validate', code: 'pages.missing' },
        { name: 'an empty list of pages', source: () => asText({ ...good(), pages: [] }), stage: 'validate', code: 'pages.missing' },
        { name: 'pages that are not a list', source: () => asText({ ...good(), pages: { a: 1 } }), stage: 'validate', code: 'pages.missing' },
        { name: 'a page with no tile list', source: () => asText((() => { const g = good(); delete g.pages[0].symbols; return g; })()), stage: 'validate', code: 'page.invalid' },
        { name: 'a tile that is a number', source: () => asText((() => { const g = good(); g.pages[0].symbols[0] = 7; return g; })()), stage: 'validate', code: 'tile.invalid' },
        { name: 'more pages than there can be', source: () => asText((() => { const g = good(); g.pages = Array.from({ length: LIMITS.pages + 1 }, () => g.pages[0]); return g; })()), stage: 'validate', code: 'pages.too-many' },
        { name: 'a reading order longer than there can be', source: () => asText((() => { const g = good(); g.globalSequence = Array.from({ length: LIMITS.steps + 1 }, () => ({ page: 0, sym: 0 })); return g; })()), stage: 'validate', code: 'sequence.too-long' },
    ];

    it.each(faults)('refuses $name, says why, and does not call the host', async ({ source, stage, code }) => {
        const rec = recorder();
        const out = failed(await load(source(), rec));
        expect(out.stage).toBe(stage);
        expect(out.issues.some((i) => i.level === 'error' && i.code === code)).toBe(true);
        expect(out.issues.find((i) => i.level === 'error')!.message).toMatch(/\S/);
        expect(rec.calls).toEqual([]);
        expect(rec.open.model).toBeNull();
    });

    it('keeps the existing message for a file from another app', async () => {
        const out = failed(await load(asText({ app: 'Another App' }), recorder()));
        expect(out.issues[0].message).toBe('Invalid project file. Must be a See Song project.');
    });

    it('refuses when the host cannot prepare the project (a picture that will not decode), and never commits', async () => {
        const rec = recorder({ prepare: () => { throw new Error('A picture on page 2 could not be read.'); } });
        const out = failed(await load(text, rec));
        expect(out.stage).toBe('prepare');
        expect(out.issues.at(-1)).toMatchObject({ level: 'error', code: 'load.prepare-failed' });
        expect(out.issues.at(-1)!.message).toContain('A picture on page 2 could not be read.');
        expect(rec.calls).toEqual(['prepare']);
        expect(rec.open.model).toBeNull();
    });

    it('refuses when the host rejects after waiting, and when it rejects with something that is not an Error', async () => {
        const later = recorder({ prepare: async () => { await new Promise((r) => setTimeout(r, 5)); throw new Error('late'); } });
        expect(failed(await load(text, later)).stage).toBe('prepare');
        const odd = recorder({ prepare: () => Promise.reject('just a string') });
        const out = failed(await load(text, odd));
        expect(out.issues.at(-1)!.message).toContain('just a string');
        expect(later.open.model).toBeNull();
        expect(odd.open.model).toBeNull();
    });

    it('says nothing of what the host repaired when the load is refused, because nothing opened', async () => {
        const rec = recorder({
            prepare: (_model, ctx) => {
                ctx.report(issueWarning('tile.picture-unreadable', 'pages[0].symbols[1]', 'The picture on tile 2 of page 1 could not be read.'));
                throw new Error('a later tile failed');
            },
        });
        const out = failed(await load(text, rec));
        expect(out.issues.map((i) => i.code)).not.toContain('tile.picture-unreadable');
        expect(rec.open.model).toBeNull();
    });

    it('reports a commit that throws, without pretending the project loaded', async () => {
        const rec = recorder({ commit: () => { throw new Error('out of memory'); } });
        const out = failed(await load(text, rec));
        expect(out.stage).toBe('commit');
        expect(out.issues.at(-1)).toMatchObject({ code: 'load.commit-failed' });
    });

    it('leaves a project that is already open exactly as it was, across every refusal above', async () => {
        const rec = recorder();
        expect((await load(text, rec)).ok).toBe(true);
        const open = rec.open.model!;
        const before = JSON.stringify(open);
        const calls = rec.calls.length;
        for (const f of faults) {
            const out = await load(f.source(), rec);
            expect(out.ok).toBe(false);
        }
        expect(rec.calls.length).toBe(calls);
        expect(rec.open.model).toBe(open);
        expect(JSON.stringify(rec.open.model)).toBe(before);
    });
});

describe('a file that can be repaired is loaded, and says what was repaired', () => {
    it('drops a step that points at a missing tile together with its own timing, and keeps the other timings with their tiles', async () => {
        const rec = recorder();
        const raw = clone(historical('m3-bad-steps'));
        const out = await load(asText(raw), rec);
        expect(out.ok).toBe(true);
        expect(out.ok && out.issues.map((i) => i.code)).toContain('sequence.invalid-steps');
        const model = rec.open.model!;
        const tileIds = new Set(model.pages.flatMap((p) => p.tiles.map((t) => t.id)));
        for (const o of model.sequence) expect(tileIds.has(o.tile)).toBe(true);
    });

    it('takes a setting the file lacks from the defaults, not from what is open (KD35)', async () => {
        const rec = recorder();
        // A file that does not say anything about round or canon settings.
        const bare = clone(historical('f01-base'));
        delete bare.styleConfig.roundVoices;
        delete bare.styleConfig.roundGap;
        delete bare.styleConfig.canonEntries;
        await load(asText(bare), rec);
        const style = rec.open.model!.settings.style;
        expect(style.roundVoices).toBe(2);
        expect(style.roundGap).toBe(4);
        expect(style.canonEntries).toEqual([2, 4, 6]);
    });
});

// ---------------------------------------------------------------------------
// The app's state as a draft.
// ---------------------------------------------------------------------------

/**
 * What the app would hold for a model: the positional form, with the flat list's timings.
 * With `named`, each flat entry also says which step and tile it was made from, as the app's do.
 */
function snapshotOf(model: ProjectModel, named = false): AppSnapshot {
    const d = toDraft(model);
    return {
        title: d.title,
        mode: d.mode,
        pages: d.pages.map((p) => ({
            width: p.width, height: p.height, legacySequence: [...(p.legacySequence ?? [])],
            ...(p.source ? { source: p.source } : {}),
            tiles: p.tiles.map((t) => ({ ...t })),
        })),
        steps: d.steps.map((s) => ({ id: s.id, page: s.page, sym: s.sym, removalLevel: s.removalLevel })),
        flat: d.steps.map((s) => ({
            startTime: s.timing?.start ?? 0, endTime: s.timing?.end ?? 0, direction: s.timing?.direction ?? '',
            ...(named ? { occurrence: s.id, tile: d.pages[s.page]?.tiles[s.sym]?.id } : {}),
        })),
        round: d.round,
        settings: d.settings,
        names: d.names,
        ids: d.ids!,
        assets: d.assets,
        audio: d.audio,
    };
}

const modelOf = (raw: unknown): ProjectModel => {
    const r = migrate(raw);
    if (!r.ok) throw new Error('refused: ' + r.issues.map((i) => i.code).join(', '));
    return r.model;
};

describe('the app\'s state becomes a draft by the rules the loader reads it with', () => {
    const base = (): AppSnapshot => ({
        title: 'Song',
        mode: 'karaoke',
        pages: [
            { width: 400, height: 300, legacySequence: [], tiles: [{ x: 0, y: 0, width: 100, height: 100 }, { x: 100, y: 0, width: 100, height: 100 }] },
            { width: 400, height: 300, legacySequence: [], tiles: [{ x: 0, y: 0, width: 100, height: 100 }] },
        ],
        steps: [{ page: 0, sym: 1 }, { page: 1, sym: 0 }, { page: 0, sym: 0 }],
        flat: [{ startTime: 1, endTime: 2, direction: '' }, { startTime: 2, endTime: 3, direction: 'clap' }, { startTime: 0, endTime: 0, direction: '' }],
        round: { start: -1, end: -1 },
        settings: modelOf(historical('f13-current')).settings,
        names: { pdfName: '', imageNames: [], audioVocalName: '', audioBackingName: '' },
        ids: { tile: 1, occurrence: 1 },
    });

    it('puts each timing on the step at its own position, and nothing on a step that was never timed', () => {
        const d = draftFromSnapshot(base());
        expect(d.steps.map((s) => s.timing)).toEqual([
            { start: 1, end: 2, direction: '' },
            { start: 2, end: 3, direction: 'clap' },
            undefined,
        ]);
    });

    it('pairs a shorter flat list with the first steps, and ignores timings beyond the steps', () => {
        const short = base();
        short.flat = short.flat.slice(0, 1);
        expect(draftFromSnapshot(short).steps.map((s) => !!s.timing)).toEqual([true, false, false]);
        const long = base();
        long.flat.push({ startTime: 9, endTime: 10, direction: '' });
        expect(draftFromSnapshot(long).steps).toHaveLength(3);
    });

    // A recorded timing belongs to the step it was recorded for. The app edits its flat list alongside
    // the steps only while the list still matches the page, so after a Define edit it can be longer than
    // the steps, or in another order, and pairing by position would move times onto the wrong steps.
    describe('where each flat entry says what it was made from', () => {
        const timed = (n: number, made: { occurrence?: string; tile?: string } = {}) => ({
            startTime: n, endTime: n + 1, direction: '', ...made,
        });
        const drawn = (): AppSnapshot => {
            const s = base();
            s.pages[0].tiles = [0, 1, 2, 3].map((i) => ({ id: `t${i + 1}`, x: i * 100, y: 0, width: 100, height: 100 }));
            s.pages[1].tiles = [];
            s.steps = [0, 1, 2, 3].map((i) => ({ id: `o${i + 1}`, page: 0, sym: i }));
            s.flat = [1, 2, 3, 4].map((n) => timed(n, { occurrence: `o${n}`, tile: `t${n}` }));
            return s;
        };

        it('puts a timing on its own step after a step has gone that the list was not told about', () => {
            const s = drawn();
            s.steps.splice(1, 1);                       // the second step is removed; the list still has its entry
            s.steps.forEach((st, i) => { st.sym = [0, 2, 3][i]; });
            const d = draftFromSnapshot(s);
            expect(d.steps.map((x) => [x.id, x.timing?.start])).toEqual([['o1', 1], ['o3', 3], ['o4', 4]]);
        });

        it('follows the steps when the list is in another order', () => {
            const s = drawn();
            s.flat.reverse();
            expect(draftFromSnapshot(s).steps.map((x) => [x.id, x.timing?.start])).toEqual([['o1', 1], ['o2', 2], ['o3', 3], ['o4', 4]]);
        });

        it('leaves a step with no entry untimed, and drops an entry whose step has gone', () => {
            const s = drawn();
            s.flat = [timed(1, { occurrence: 'o1' }), timed(7, { occurrence: 'o9' }), timed(3, { occurrence: 'o3' })];
            expect(draftFromSnapshot(s).steps.map((x) => x.timing?.start)).toEqual([1, undefined, 3, undefined]);
        });

        it('gives an entry to one step only', () => {
            const s = drawn();
            s.flat = [timed(1, { occurrence: 'o2' }), timed(2, { occurrence: 'o2' })];
            expect(draftFromSnapshot(s).steps.map((x) => x.timing?.start)).toEqual([undefined, 1, undefined, undefined]);
        });

        it('pairs by position the entries that say nothing, the steps that have no id, and a list with neither', () => {
            const plain = drawn();
            plain.flat = plain.flat.map(({ startTime, endTime, direction }) => ({ startTime, endTime, direction }));
            expect(draftFromSnapshot(plain).steps.map((x) => x.timing?.start)).toEqual([1, 2, 3, 4]);
            const unnamedSteps = drawn();
            unnamedSteps.steps.forEach((st) => { delete st.id; });
            expect(draftFromSnapshot(unnamedSteps).steps.map((x) => x.timing?.start)).toEqual([1, 2, 3, 4]);
        });

        it('with no order drawn, pairs each timing with the tile it was recorded for', () => {
            const s = drawn();
            s.steps = [];
            s.pages[0].tiles.splice(1, 1);             // the second tile is deleted; the list still has its entry
            const d = draftFromSnapshot(s);
            expect(d.steps.map((x) => [x.page, x.sym, x.timing?.start])).toEqual([[0, 0, 1], [0, 1, 3], [0, 2, 4]]);
        });

        it('with no order drawn, leaves a tile with no entry untimed', () => {
            const s = drawn();
            s.steps = [];
            s.pages[0].tiles.push({ id: 't9', x: 400, y: 0, width: 100, height: 100 });
            expect(draftFromSnapshot(s).steps.map((x) => x.timing?.start)).toEqual([1, 2, 3, 4, undefined]);
        });

        // The canon's marks, and with no order drawn the round loop, are places in the flat list too (KD74).
        const withMarks = (s: AppSnapshot, marks: { entries: number[]; starts: number[]; ends: number[]; loop: [number, number] }) => {
            s.settings = {
                ...s.settings,
                style: {
                    ...s.settings.style, canonEntries: marks.entries, canonStarts: marks.starts, canonEnds: marks.ends,
                    canonLoopStart: marks.loop[0], canonLoopEnd: marks.loop[1],
                },
            };
            return s;
        };
        const marksOf = (d: { settings: AppSnapshot['settings'] }) => {
            const st = d.settings.style;
            return { entries: st.canonEntries, starts: st.canonStarts, ends: st.canonEnds, loop: [st.canonLoopStart, st.canonLoopEnd] };
        };

        it('with no order drawn, takes the round loop and the canon\'s marks with their tiles, and clears one whose tile was deleted', () => {
            const s = withMarks(drawn(), { entries: [1, 2, 3], starts: [0, 2, 0], ends: [-1, 3, -1], loop: [2, 3] });
            s.steps = [];
            s.round = { start: 2, end: 3 };
            s.pages[0].tiles.splice(1, 1);             // the second tile is deleted; the list still has its entry
            const before = JSON.stringify(s);
            const d = draftFromSnapshot(s);
            expect(d.round).toEqual({ start: 1, end: 2 });
            expect(marksOf(d)).toEqual({ entries: [-1, 1, 2], starts: [0, 1, 0], ends: [-1, 2, -1], loop: [1, 2] });
            expect(JSON.stringify(s), 'the snapshot itself is left as it was').toBe(before);
            const { model } = buildModel(d);
            expect([model.round.start, model.round.end]).toEqual([model.sequence[1].id, model.sequence[2].id]);
        });

        it('with no order drawn and nothing timed, still takes the canon\'s marks to the tiles the file plays', () => {
            const s = withMarks(drawn(), { entries: [2, 3, 3], starts: [0, 0, 0], ends: [-1, -1, -1], loop: [-1, -1] });
            s.steps = [];
            s.flat = s.flat.map((f) => ({ ...f, startTime: 0, endTime: 0 }));
            s.pages[0].tiles.splice(0, 1);             // the first tile is deleted
            const d = draftFromSnapshot(s);
            expect(d.steps, 'the order stays unset').toEqual([]);
            expect(marksOf(d).entries).toEqual([1, 2, 2]);
        });

        it('with an order drawn, takes the canon\'s marks with their steps, and leaves the round loop where the order keeps it', () => {
            const s = withMarks(drawn(), { entries: [2, 3, 3], starts: [0, 0, 0], ends: [-1, -1, -1], loop: [1, 3] });
            s.round = { start: 1, end: 2 };            // places in the order, which the app moves with the steps
            s.steps.splice(1, 1);                       // step o2 is removed; the list still has its entry
            s.steps.forEach((st, i) => { st.sym = [0, 2, 3][i]; });
            const d = draftFromSnapshot(s);
            expect(marksOf(d)).toEqual({ entries: [1, 2, 2], starts: [0, 0, 0], ends: [-1, -1, -1], loop: [-1, -1] });
            expect(d.round).toEqual({ start: 1, end: 2 });
        });

        it('changes nothing where the list matches the order, or its entries say nothing of what they are', () => {
            const marks = { entries: [1, 2, 3], starts: [0, 1, 0], ends: [-1, 2, -1], loop: [2, 3] as [number, number] };
            const same = withMarks(drawn(), marks);
            expect(draftFromSnapshot(same).settings).toBe(same.settings);
            const plain = withMarks(drawn(), marks);
            plain.steps = [];
            plain.flat = plain.flat.map(({ startTime, endTime, direction }) => ({ startTime, endTime, direction }));
            plain.pages[0].tiles.splice(1, 1);
            plain.round = { start: 2, end: 3 };
            const d = draftFromSnapshot(plain);
            expect(d.settings).toBe(plain.settings);
            expect(d.round).toEqual({ start: 2, end: 3 });
        });

        it('with no order drawn, gives each tile of a page its own time across pages', () => {
            const s = drawn();
            s.steps = [];
            s.pages[1].tiles = [{ id: 't5', x: 0, y: 0, width: 100, height: 100 }];
            s.flat.push(timed(5, { tile: 't5' }));
            s.pages[0].tiles = [];                      // the first page is cleared
            expect(draftFromSnapshot(s).steps.map((x) => [x.page, x.timing?.start])).toEqual([[1, 5]]);
        });
    });

    it('leaves an order nobody set unset when nothing was recorded against it', () => {
        const s = base();
        s.steps = [];
        s.flat = [];
        expect(draftFromSnapshot(s).steps).toEqual([]);
    });

    it('writes an unset order out in full when a timing was recorded against it, with the timings on the right tiles', () => {
        const s = base();
        s.steps = [];
        s.flat = [{ startTime: 1, endTime: 2 }, { startTime: 2, endTime: 3 }, { startTime: 3, endTime: 4 }];
        const d = draftFromSnapshot(s);
        expect(d.steps.map((x) => [x.page, x.sym])).toEqual(effectiveOrder(s.pages).map((o) => [o.page, o.sym]));
        expect(d.steps.map((x) => x.timing?.start)).toEqual([1, 2, 3]);
    });

    it('writes an unset order out in full when a round loop was marked on it', () => {
        const s = base();
        s.steps = [];
        s.flat = [];
        s.round = { start: 0, end: 2 };
        const d = draftFromSnapshot(s);
        expect(d.steps).toHaveLength(3);
        const { model } = buildModel(d);
        expect(model.round.start).toBe(model.sequence[0].id);
        expect(model.round.end).toBe(model.sequence[2].id);
    });

    it('keeps the ids it is given and gives the next numbers to steps and tiles that have none', () => {
        const s = base();
        s.pages[0].tiles[0].id = 't7';
        s.steps[1].id = 'o5';
        s.ids = { tile: 8, occurrence: 6 };
        const { model } = buildModel(draftFromSnapshot(s));
        expect(model.pages.flatMap((p) => p.tiles.map((t) => t.id))).toEqual(['t7', 't8', 't9']);
        expect(model.sequence.map((o) => o.id)).toEqual(['o6', 'o5', 'o7']);
        expect(model.ids).toEqual({ tile: 10, occurrence: 8 });
    });

    it('keeps a tile\'s own picture, and drops the field when it has none', () => {
        const s = base();
        s.pages[0].tiles[1].picture = 'data:image/png;base64,AAAA';
        const d = draftFromSnapshot(s);
        expect(d.pages[0].tiles[1].picture).toBe('data:image/png;base64,AAAA');
        expect('picture' in d.pages[0].tiles[0]).toBe(false);
    });

    it('does not hold on to the snapshot it was given', () => {
        const s = base();
        const d = draftFromSnapshot(s);
        s.pages[0].tiles[0].x = 999;
        s.steps[0].page = 1;
        s.names.imageNames.push('late.png');
        expect(d.pages[0].tiles[0].x).toBe(0);
        expect(d.steps[0].page).toBe(0);
        expect(d.names.imageNames).toEqual([]);
    });

    // The strongest check: every project the format has ever been able to hold, taken
    // as the app would hold it and read back, is the same project. Nothing is lost or
    // moved by holding it, and no timing lands on another step.
    const files = [
        ...fs.readdirSync(HISTORICAL).filter((f) => /^f\d\d-.*\.json$/.test(f)).map((f) => ({ label: `historical ${f.slice(0, -5)}`, raw: () => readJson(path.join(HISTORICAL, f)) })),
        ...FORMAT_NAMES.map((n) => ({ label: `0.1.0 ${n}`, raw: () => readJson(path.join(FORMATS, `${n}.json`)) })),
    ];
    it.each(files)('holds $label as the app would, and gives back the same project', ({ raw }) => {
        const model = modelOf(raw());
        const again = buildModel(draftFromSnapshot(snapshotOf(model))).model;
        expect(sameProject(model, again)).toBe(true);
        // And the file written from it is the file written from the original.
        expect(serialize(again, { date: 'x' })).toEqual(serialize(model, { date: 'x' }));
    });

    // The same, with every entry of the list saying what it was made from, as the app's do: a list that
    // matches the steps is read the same by id as by position.
    it.each(files)('holds $label the same when each entry of the list says which step and tile it was made from', ({ raw }) => {
        const model = modelOf(raw());
        const named = buildModel(draftFromSnapshot(snapshotOf(model, true))).model;
        expect(sameProject(model, named)).toBe(true);
        expect(serialize(named, { date: 'x' })).toEqual(serialize(model, { date: 'x' }));
    });
});
