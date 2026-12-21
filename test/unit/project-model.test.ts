// The canonical project model (src/project/): reading every file there has been,
// the rules for repairing the ones that are damaged, and the format it writes.
// Pure: it reads the committed fixtures and nothing else, so it runs without a
// browser and without the app.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    buildModel, canonical, canonicalString, compareVersions, differences, effectiveOrder, FORMAT_VERSION, idNumber,
    isOccurrenceId, isTileId, LEGACY_STYLE_DEFAULTS, makeId, MAX_ID_NUMBER, migrate, normalizeScaffold, normalizeStyle, parseSave,
    PRESENTATION_MODES, PRESENTATION_NAMES, readCounters, resolveIds, sameProject, serialize, sheetModeOf, toDraft, upgrade, VOLATILE,
    type MigrateResult, type ProjectModel, type SaveFile,
} from '../../src/project';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HISTORICAL = path.join(ROOT, 'test/fixtures/historical');
const FORMATS = path.join(ROOT, 'test/fixtures/formats/0.1.0');
const DATE = '2026-01-01T00:00:00.000Z';

const readJson = (file: string): any => JSON.parse(fs.readFileSync(file, 'utf8'));
const historical = (name: string): any => readJson(path.join(HISTORICAL, `${name}.json`));
const format = (name: string): any => readJson(path.join(FORMATS, `${name}.json`));
const names = (dir: string) => fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.expected.json')).map((f) => f.slice(0, -5)).sort();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

const FORMAT_NAMES = names(FORMATS);
const HISTORICAL_NAMES = names(HISTORICAL);
/** The files that cannot be projects. */
const REFUSED = new Set(['m1-no-pages', 'm4-wrong-app']);

function ok(raw: unknown): Extract<MigrateResult, { ok: true }> {
    const r = migrate(raw);
    if (!r.ok) throw new Error('refused: ' + r.issues.map((i) => i.code).join(', '));
    return r;
}
const modelOf = (raw: unknown): ProjectModel => ok(raw).model;
const fileOf = (raw: unknown): SaveFile => serialize(modelOf(raw), { date: DATE });
const codes = (raw: unknown): string[] => {
    const r = migrate(raw);
    return r.issues.map((i) => i.code);
};
/** Steps of the reading order as [page, tile] pairs. */
const positions = (m: ProjectModel): [number, number][] => toDraft(m).steps.map((s) => [s.page, s.sym]);

describe('the files there are', () => {
    it('finds the fixtures it is about to test', () => {
        expect(FORMAT_NAMES).toHaveLength(7);
        expect(HISTORICAL_NAMES.length).toBeGreaterThanOrEqual(17);
    });

    it.each(HISTORICAL_NAMES.filter((n) => !REFUSED.has(n)))('reads %s', (name) => {
        const r = migrate(historical(name));
        expect(r.ok).toBe(true);
        // Every old file comes out as a project of the current format with sound ids.
        const model = (r as Extract<MigrateResult, { ok: true }>).model;
        const tileIds = model.pages.flatMap((p) => p.tiles.map((t) => t.id));
        expect(new Set(tileIds).size).toBe(tileIds.length);
        expect(tileIds).toEqual(tileIds.map((_, i) => `t${i + 1}`));
        expect(model.sequence.map((o) => o.id)).toEqual(model.sequence.map((_, i) => `o${i + 1}`));
        for (const o of model.sequence) expect(tileIds).toContain(o.tile);
    });

    it('refuses the two files that cannot be projects, and says why', () => {
        const noPages = migrate(historical('m1-no-pages'));
        expect(noPages.ok).toBe(false);
        expect(noPages.issues.map((i) => i.code)).toEqual(['pages.missing']);
        const wrongApp = migrate(historical('m4-wrong-app'));
        expect(wrongApp.ok).toBe(false);
        expect(wrongApp.issues[0]).toMatchObject({ level: 'error', code: 'file.wrong-app', message: 'Invalid project file. Must be a See Song project.' });
    });
});

describe('the format it writes (0.2.0) keeps every field the last build reads', () => {
    // The reference formats were written by the app. Reading one and writing it again
    // must give back every field, as it was, apart from the date, the version and the
    // fields this format adds.
    const additions = (f: any) => {
        const g = clone(f);
        delete g.version; delete g.date; delete g.ids; delete g.assets; delete g.audio;
        for (const s of g.globalSequence) delete s.id;
        for (const t of g.timings) delete t.id;
        for (const p of g.pages) { delete p.source; for (const s of p.symbols) delete s.id; }
        g.scaffold.selectedAssignmentLevel = 0;
        return g;
    };
    it.each(FORMAT_NAMES)('%s is written back as it was read', (name) => {
        const original = format(name);
        const expected = clone(original);
        delete expected.version; delete expected.date;
        expected.scaffold.selectedAssignmentLevel = 0;
        const written = additions(fileOf(original));
        expect(written).toEqual(expected);
    });

    it('writes the version, the ids and the counters', () => {
        const f = fileOf(format('basic'));
        expect(f.version).toBe(FORMAT_VERSION);
        expect(f.app).toBe('See Song');
        expect(f.date).toBe(DATE);
        expect(f.ids).toEqual({ tile: 17, occurrence: 17 });
        expect(f.pages[0].symbols.map((s) => s.id)).toEqual(Array.from({ length: 16 }, (_, i) => `t${i + 1}`));
        expect(f.globalSequence.map((s) => s.id)).toEqual(Array.from({ length: 16 }, (_, i) => `o${i + 1}`));
        expect(f.timings.map((t) => t.id)).toEqual(f.globalSequence.map((s) => s.id));
    });

    it.each([...FORMAT_NAMES, ...HISTORICAL_NAMES.filter((n) => !REFUSED.has(n))])('%s reads the same after writing and reading again', (name) => {
        const raw = FORMAT_NAMES.includes(name) ? format(name) : historical(name);
        const once = fileOf(raw);
        const twice = fileOf(once);
        expect(differences(twice, once)).toEqual([]);
        expect(canonicalString(twice)).toBe(canonicalString(once));
    });

    it('gives the same ids to the same project, every time', () => {
        const a = fileOf(format('multipage-repeats'));
        const b = fileOf(clone(format('multipage-repeats')));
        expect(canonicalString(a)).toBe(canonicalString(b));
    });

    it('upgrade() is read-then-write, and refuses what migrate() refuses', () => {
        expect(upgrade(format('micro'), { date: DATE })).toEqual(fileOf(format('micro')));
        expect(upgrade(historical('m1-no-pages'), { date: DATE })).toBeNull();
    });
});

describe('what stays with which occurrence', () => {
    it('keeps a recorded timing, direction and scaffold stage on its own occurrence', () => {
        const m = modelOf(historical('f13-current'));
        expect(m.sequence).toHaveLength(8);
        expect(m.sequence.map((o) => o.removalLevel)).toEqual([1, undefined, 2, undefined, 3, undefined, 4, 1]);
        expect(m.sequence.map((o) => o.timing && [o.timing.start, o.timing.end, o.timing.direction])).toEqual([
            [2, 2.8, ''], [2.8, 3.6, 'clap'], [3.6, 4.4, ''], [4.4, 5.2, ''],
            [5.2, 6, 'louder'], [6, 6.8, ''], [6.8, 7.6, ''], [7.6, 8.8, 'hold'],
        ]);
        // The first and the last step are the same tile, and each has its own timing.
        expect(m.sequence[1].tile).toBe(m.sequence[7].tile);
        expect(m.sequence[1].id).not.toBe(m.sequence[7].id);
    });

    it('names the round loop by occurrence, and writes it back as positions', () => {
        const m = modelOf(historical('f13-current'));
        expect(m.round).toEqual({ start: m.sequence[1].id, end: m.sequence[4].id });
        expect(fileOf(historical('f13-current')).round).toEqual({ start: 1, end: 4 });
    });

    it('keeps the round loop on its occurrences when the reading order is rearranged', () => {
        const m = modelOf(historical('f13-current'));
        const moved: ProjectModel = clone(m);
        moved.sequence.unshift(moved.sequence.pop()!);        // the last step now comes first
        const written = serialize(moved, { date: DATE });
        expect(written.round).toEqual({ start: 2, end: 5 });  // both boundaries moved with their occurrences
        expect(written.timings[0]).toMatchObject({ st: 7.6, et: 8.8, dir: 'hold' });
    });

    it('pairs a timing with its occurrence by id, whatever order the file lists them in', () => {
        const f = fileOf(historical('f13-current'));
        const shuffled = clone(f);
        shuffled.timings.reverse();
        const m = modelOf(shuffled);
        expect(m.sequence.map((o) => o.timing?.start)).toEqual(f.timings.map((t) => t.st));
    });

    it('falls back to position when the ids do not line up', () => {
        const f = fileOf(historical('f13-current'));
        const broken = clone(f);
        broken.timings[3].id = 'o999';
        const m = modelOf(broken);
        expect(m.sequence.map((o) => o.timing?.start)).toEqual(f.timings.map((t) => t.st));
    });

    it('gives an occurrence nothing was recorded for no timing at all', () => {
        const none = modelOf(historical('f03-global'));
        expect(none.sequence).toHaveLength(8);
        expect(none.sequence.every((o) => o.timing === undefined)).toBe(true);
        // A recording that was started and not finished leaves the rest untimed.
        const raw = fileOf(format('micro'));
        raw.timings[2] = { id: raw.timings[2].id, st: 0, et: 0, dir: '' };
        raw.timings[3] = { id: raw.timings[3].id, st: 0, et: 0, dir: '' };
        const part = modelOf(raw);
        expect(part.sequence.map((o) => o.timing !== undefined)).toEqual([true, true, false, false]);
        // A direction typed for an occurrence nothing was recorded for is still a mark worth keeping.
        raw.timings[3].dir = 'clap';
        expect(modelOf(raw).sequence[3].timing).toEqual({ start: 0, end: 0, direction: 'clap' });
    });
});

describe('repairs, each of which the loader needs', () => {
    it('drops a step that points at no tile together with its own timing, and no other (KD34)', () => {
        const raw = historical('m3-bad-steps');
        const m = modelOf(raw);
        expect(positions(m)).toEqual([[0, 0], [0, 1], [0, 2], [0, 3]]);
        expect(m.sequence.map((o) => o.timing && [o.timing.start, o.timing.end])).toEqual([[1, 2], [2, 3], [4, 5], [6, 7]]);
        expect(m.sequence.some((o) => o.timing?.direction === 'gone')).toBe(false);
        expect(codes(raw)).toContain('sequence.invalid-steps');
    });

    it('pairs the timings of a file written from the playable list with the playable steps', () => {
        const raw = historical('m3-bad-steps');
        raw.timings = [raw.timings[0], raw.timings[1], raw.timings[3], raw.timings[5]];   // as the app wrote it after loading the file
        const m = modelOf(raw);
        expect(m.sequence.map((o) => o.timing && [o.timing.start, o.timing.end])).toEqual([[1, 2], [2, 3], [4, 5], [6, 7]]);
    });

    it('keeps a page nobody ordered, in page order, when an older per-page order is brought up to date (KD53)', () => {
        const raw = historical('f01-base');
        const m = modelOf(raw);
        expect(positions(m)).toEqual([[0, 0], [0, 1], [0, 2], [0, 1], [0, 3], [1, 0], [1, 1], [1, 2]]);
        expect(m.pages.map((p) => p.legacySequence)).toEqual([[0, 1, 2, 1, 3], []]);   // the old per-page order is kept as it was
        expect(codes(raw)).toContain('sequence.legacy');
    });

    it('leaves an order nobody set unset, and writes one empty timing per tile', () => {
        const raw = historical('f02-all-empty');
        const m = modelOf(raw);
        expect(m.sequence).toEqual([]);
        expect(m.round).toEqual({ start: null, end: null });
        const f = serialize(m, { date: DATE });
        expect(f.globalSequence).toEqual([]);
        expect(f.timings).toEqual(Array.from({ length: 7 }, () => ({ st: 0, et: 0, dir: '' })));
        expect(effectiveOrder(m.pages)).toHaveLength(7);
    });

    it('gives an unset order steps when something recorded needs somewhere to live', () => {
        const withTimings = historical('f02-all-empty');
        withTimings.timings = Array.from({ length: 7 }, (_, i) => ({ st: i + 1, et: i + 2, dir: i === 2 ? 'clap' : '' }));
        const m = modelOf(withTimings);
        expect(m.sequence).toHaveLength(7);
        expect(m.sequence.map((o) => o.timing?.start)).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(m.sequence[2].timing?.direction).toBe('clap');

        const withRound = historical('f02-all-empty');
        withRound.round = { start: 1, end: 3 };
        const r = modelOf(withRound);
        expect(r.sequence).toHaveLength(7);
        expect(r.round).toEqual({ start: r.sequence[1].id, end: r.sequence[3].id });
    });

    it('does not make steps for timings that are all empty', () => {
        const raw = historical('f02-all-empty');
        raw.timings = Array.from({ length: 7 }, () => ({ st: 0, et: 0, dir: '' }));
        expect(modelOf(raw).sequence).toEqual([]);
    });

    it('gives a file the defaults for the settings it lacks, not another project\'s values (KD35)', () => {
        const m = modelOf(historical('f01-base'));
        const s = m.settings;
        expect(s.style.canonEntries).toEqual([2, 4, 6]);          // the file has none
        expect(s.style.canonVoices).toBe(LEGACY_STYLE_DEFAULTS.canonVoices);
        expect(s.style.backgroundColor).toBe('#fdf6e3');          // what it does have is kept
        expect(s.style.activeScale).toBe(1.2);
        expect(s.latencyOffset).toBe(0.05);
        const bare = historical('f01-base');
        delete bare.styleConfig; delete bare.gridConfig; delete bare.scaffold; delete bare.latencyOffset;
        const b = modelOf(bare);
        expect(b.settings.style).toEqual(LEGACY_STYLE_DEFAULTS);
        expect(b.settings.grid).toEqual({ contentThreshold: 245 });
        expect(b.settings.scaffold.enabled).toBe(false);
        expect(b.settings.latencyOffset).toBe(0);
    });

    it('keeps the settings keys an older file has that this version does not use', () => {
        const m = modelOf(historical('f01-base'));
        expect(m.settings.grid).toMatchObject({ rowBreakThreshold: 50, colBreakThreshold: 10, minSymbolWidth: 20, minSymbolHeight: 20, contentThreshold: 240 });
    });

    it('infers what older files did not say', () => {
        // Phrases were opt-in only after a file could already have them set up.
        expect(modelOf(historical('f12-phrases-inferred')).settings.style.canonPhrasesEnabled).toBe(true);
        expect(modelOf(historical('f05-canon-legacy')).settings.style.canonPhrasesEnabled).toBe(false);
        // A mode this version does not know falls back to the plain conveyor.
        expect(modelOf(historical('f11-presentation-unknown')).settings.style.presentationMode).toBe('conveyor');
        expect(modelOf(historical('f11-presentation')).settings.style.presentationMode).not.toBe('conveyor');
        // The old sheet flag becomes the sheet mode.
        const old = historical('f02-all-empty');
        delete old.styleConfig.presentationMode;
        old.styleConfig.sheetMode = true;
        expect(modelOf(old).settings.style).toMatchObject({ presentationMode: 'sheet', sheetMode: true });
    });

    it('resets what must never carry across a load', () => {
        const m = modelOf(historical('f13-current'));
        expect(m.settings.scaffold.selectedAssignmentLevel).toBe(0);
    });

    it('reads a project saved before mask modes existed as blanking every stage', () => {
        const s = normalizeScaffold({ enabled: true, levelCount: 2 });
        expect(s.levelModes).toEqual(['blank', 'blank', 'blank', 'blank', 'blank', 'blank']);
        expect(normalizeScaffold(undefined).levelModes).toEqual(['symbol', 'word', 'blank', 'blank', 'blank', 'blank']);
    });

    it('keeps the lanes, and saves them with the sheet flag, so a build without them shows the tune as its sheet', () => {
        for (const mode of ['lanes', 'lanesGrid'] as const) {
            const issues: NonNullable<Parameters<typeof normalizeStyle>[1]> = [];
            expect(normalizeStyle({ presentationMode: mode, sheetMode: false }, issues)).toMatchObject({ presentationMode: mode, sheetMode: true });
            expect(issues, mode).toEqual([]);
            expect(sheetModeOf(mode)).toBe(true);
        }
        for (const mode of PRESENTATION_MODES) expect(sheetModeOf(mode), mode).toBe(mode === 'sheet' || mode === 'lanes' || mode === 'lanesGrid');
        expect(Object.keys(PRESENTATION_NAMES)).toEqual([...PRESENTATION_MODES]);
        expect([PRESENTATION_NAMES.lanes, PRESENTATION_NAMES.lanesGrid]).toEqual(['Lanes', 'Lanes grid']);
        // What an older build does with a mode it does not have: the sheet where the file says sheetMode, as it says for the lanes.
        expect(normalizeStyle({ presentationMode: 'hologram', sheetMode: true }).presentationMode).toBe('sheet');
        expect(normalizeStyle({ presentationMode: 'conveyor', sheetMode: true }).sheetMode).toBe(false);
    });

    it('clamps what the loader clamped', () => {
        const s = normalizeStyle({ roundVoices: 9, canonVoices: 1 });
        expect(s.roundVoices).toBe(3);
        expect(s.canonVoices).toBe(2);
        expect(normalizeStyle({ roundVoices: 0 }).roundVoices).toBe(2);
    });

    it('uses the fallback page size when a file gives none (as the loader always has)', () => {
        const m = modelOf(historical('f13-current'));
        expect(m.pages.map((p) => [p.width, p.height])).toEqual([[800, 1100], [800, 1100]]);
    });
});

describe('a file that is not sound is repaired where it can be, and refused where it cannot', () => {
    const base = () => clone(format('micro'));
    type Case = { name: string; edit: (f: any) => any; error?: string; warning?: string; check?: (m: ProjectModel) => void };
    const cases: Case[] = [
        { name: 'is not an object', edit: () => [1, 2], error: 'file.not-object' },
        { name: 'is null', edit: () => null, error: 'file.not-object' },
        { name: 'is another application\'s file', edit: (f) => ({ ...f, app: 'Something Else' }), error: 'file.wrong-app' },
        { name: 'has no pages', edit: (f) => { delete f.pages; return f; }, error: 'pages.missing' },
        { name: 'has an empty list of pages', edit: (f) => { f.pages = []; return f; }, error: 'pages.missing' },
        { name: 'has pages that are not a list', edit: (f) => { f.pages = { 0: f.pages[0] }; return f; }, error: 'pages.missing' },
        { name: 'has a page with no list of tiles', edit: (f) => { delete f.pages[0].symbols; return f; }, error: 'page.invalid' },
        { name: 'has a page that is null', edit: (f) => { f.pages[0] = null; return f; }, error: 'page.invalid' },
        { name: 'has a tile that is null', edit: (f) => { f.pages[0].symbols[2] = null; return f; }, error: 'tile.invalid' },
        { name: 'has far too many pages', edit: (f) => { f.pages = Array.from({ length: 1001 }, () => ({ symbols: [] })); return f; }, error: 'pages.too-many' },
        { name: 'has a step that points past the last tile', edit: (f) => { f.globalSequence.push({ page: 0, sym: 99 }); return f; }, warning: 'sequence.invalid-steps', check: (m) => expect(m.sequence).toHaveLength(4) },
        { name: 'has a step on a page that does not exist', edit: (f) => { f.globalSequence[1] = { page: 7, sym: 0 }; return f; }, warning: 'sequence.invalid-steps', check: (m) => expect(m.sequence).toHaveLength(3) },
        { name: 'has a step that is not a pair of whole numbers', edit: (f) => { f.globalSequence[0] = { page: '0', sym: 1.5 }; return f; }, warning: 'sequence.invalid-steps' },
        { name: 'has a reading order that is not a list', edit: (f) => { f.globalSequence = 'x'; return f; }, warning: 'sequence.not-list', check: (m) => expect(m.sequence).toEqual([]) },
        { name: 'has timings that are not a list', edit: (f) => { f.timings = 3; return f; }, warning: 'timings.not-list', check: (m) => expect(m.sequence.every((o) => !o.timing)).toBe(true) },
        { name: 'has more timings than steps', edit: (f) => { f.timings.push({ st: 9, et: 10, dir: '' }); return f; }, warning: 'timings.extra', check: (m) => expect(m.sequence).toHaveLength(4) },
        { name: 'has timings that are not numbers', edit: (f) => { f.timings[0] = { st: 'x', et: null, dir: 5 }; return f; }, check: (m) => expect(m.sequence[0].timing).toBeUndefined() },
        { name: 'has a round loop past the last step', edit: (f) => { f.round = { start: 1, end: 40 }; return f; }, warning: 'round.range', check: (m) => expect(m.round).toEqual({ start: m.sequence[1].id, end: null }) },
        { name: 'has a round loop that is not numbers', edit: (f) => { f.round = { start: 'a', end: 'b' }; return f; }, check: (m) => expect(m.round).toEqual({ start: null, end: null }) },
        { name: 'has a picture that is a web address', edit: (f) => { f.pages[0].symbols[0].customImageBase64 = 'https://example.invalid/x.png'; return f; }, warning: 'tile.picture', check: (m) => expect(m.pages[0].tiles[0].picture).toBeUndefined() },
        { name: 'has a picture that is not text', edit: (f) => { f.pages[0].symbols[0].customImageBase64 = 12; return f; }, warning: 'tile.picture' },
        { name: 'has a picture that is an embedded image', edit: (f) => { f.pages[0].symbols[0].customImageBase64 = 'data:image/png;base64,AAAA'; return f; }, check: (m) => expect(m.pages[0].tiles[0].picture).toBe('data:image/png;base64,AAAA') },
        { name: 'has a tile with no usable position', edit: (f) => { f.pages[0].symbols[0].x = null; delete f.pages[0].symbols[0].height; return f; }, warning: 'tile.geometry', check: (m) => expect(m.pages[0].tiles[0]).toMatchObject({ x: 0, height: 0 }) },
        { name: 'has a page of an impossible size', edit: (f) => { f.pages[0].width = -5; f.pages[0].height = 1e9; return f; }, warning: 'page.size', check: (m) => expect([m.pages[0].width, m.pages[0].height]).toEqual([800, 1100]) },
        // A canvas is whole pixels: one narrower than a pixel has nothing in it, and cannot be drawn on or read back.
        { name: 'has a page narrower than one pixel', edit: (f) => { f.pages[0].width = 0.4; return f; }, warning: 'page.size', check: (m) => expect([m.pages[0].width, m.pages[0].height]).toEqual([800, 1683]) },
        { name: 'has a page shorter than one pixel', edit: (f) => { f.pages[0].height = 0.9; return f; }, warning: 'page.size', check: (m) => expect([m.pages[0].width, m.pages[0].height]).toEqual([1190, 1100]) },
        { name: 'has a page one pixel wide (the least a canvas can be)', edit: (f) => { f.pages[0].width = 1; return f; }, check: (m) => expect(m.pages[0].width).toBe(1) },
        { name: 'has style settings that are not an object', edit: (f) => { f.styleConfig = 'x'; return f; }, warning: 'settings.style', check: (m) => expect(m.settings.style).toEqual(LEGACY_STYLE_DEFAULTS) },
        { name: 'has grid settings that are not an object', edit: (f) => { f.gridConfig = 7; return f; }, warning: 'settings.grid', check: (m) => expect(m.settings.grid).toEqual({ contentThreshold: 245 }) },
        { name: 'has a latency that is not a number', edit: (f) => { f.latencyOffset = null; return f; }, warning: 'settings.latency', check: (m) => expect(m.settings.latencyOffset).toBe(0) },
        { name: 'has a section this version does not know', edit: (f) => { f.marks = [1]; return f; }, warning: 'key.unknown' },
        { name: 'is from a newer version', edit: (f) => { f.version = '0.9.0'; return f; }, warning: 'version.newer' },
        { name: 'has the same tile id twice', edit: (f) => { f = fileOf(f); f.pages[0].symbols[1].id = f.pages[0].symbols[0].id; return f; }, warning: 'ids.tiles', check: (m) => expect(m.pages[0].tiles[1].id).toBe('t2') },
        { name: 'has ids that are not ids', edit: (f) => { f = fileOf(f); f.globalSequence[0].id = 'banana'; return f; }, warning: 'ids.occurrences', check: (m) => expect(m.sequence.map((o) => o.id)).toEqual(['o1', 'o2', 'o3', 'o4']) },
        { name: 'has asset records that are not valid', edit: (f) => { f = fileOf(f); f.assets = [{ id: 'nope', kind: 'pdf', bytes: 1 }]; return f; }, warning: 'assets.record' },
        { name: 'has a page that names an asset the file does not list', edit: (f) => { f = fileOf(f); f.pages[0].source = { asset: 'sha256:' + 'a'.repeat(64), page: 1 }; return f; }, warning: 'source.unknown-asset', check: (m) => expect(m.pages[0].source).toBeUndefined() },
    ];

    it.each(cases)('$name', ({ edit, error, warning, check }) => {
        const raw = edit(base());
        const r = migrate(raw);
        if (error) {
            expect(r.ok).toBe(false);
            expect(r.issues.filter((i) => i.level === 'error').map((i) => i.code)).toContain(error);
            return;
        }
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        if (warning) expect(r.issues.map((i) => i.code)).toContain(warning);
        check?.(r.model);
        // Whatever was repaired, what comes out is a sound project that reads the same when written and read again.
        const once = serialize(r.model, { date: DATE });
        expect(differences(fileOf(once), once)).toEqual([]);
        const tileIds = new Set(r.model.pages.flatMap((p) => p.tiles.map((t) => t.id)));
        for (const o of r.model.sequence) expect(tileIds.has(o.tile)).toBe(true);
    });

    it('keeps a picture of any size: Save writes one as it came in, and the file\'s own size bounds it', () => {
        const picture = `data:image/png;base64,${'A'.repeat(50 * 1024 * 1024)}`;
        const f = base();
        f.pages[0].symbols[0].customImageBase64 = picture;
        const r = migrate(f);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.issues.filter((i) => i.code === 'tile.picture')).toEqual([]);
        expect(r.model.pages[0].tiles[0].picture === picture).toBe(true);
    });

    it('names where a problem is', () => {
        const f = base();
        f.pages[0].symbols[2] = null;
        const r = migrate(f);
        expect(r.issues[0].path).toBe('pages[0].symbols[2]');
        expect(r.issues[0].message).toMatch(/Tile 3 on page 1/);
    });

    it('never throws, whatever it is given', () => {
        const junk: unknown[] = [undefined, null, 0, 1, '', 'x', true, [], {}, [{}], { app: 'See Song' }, { app: 'See Song', pages: [{}] },
            { app: 'See Song', pages: [{ symbols: [{}] }], globalSequence: [null, 1, 'a', [], {}], timings: [null, 1], round: [], ids: 7 },
            { app: 'See Song', pages: [{ symbols: [] }], assets: [null], audio: [] }];
        for (const j of junk) expect(() => migrate(j)).not.toThrow();
    });
});

describe('ids', () => {
    it('keeps ids that are sound, gives the missing ones the next numbers, and never reuses one', () => {
        expect(resolveIds('tile', ['t1', undefined, 't5', undefined], 1)).toEqual({ ids: ['t1', 't6', 't5', 't7'], reset: false, next: 8 });
        expect(resolveIds('tile', [undefined, undefined], 9)).toEqual({ ids: ['t9', 't10'], reset: false, next: 11 });
        // A counter that is behind the ids in use is brought past them.
        expect(resolveIds('occurrence', ['o4'], 1).next).toBe(5);
    });

    it('reassigns every id when any one cannot be trusted', () => {
        expect(resolveIds('tile', ['t1', 't1'], 1)).toEqual({ ids: ['t1', 't2'], reset: true, next: 3 });
        expect(resolveIds('tile', ['t1', 'o2', undefined], 1)).toEqual({ ids: ['t1', 't2', 't3'], reset: true, next: 4 });
        expect(resolveIds('tile', ['t01'], 1).reset).toBe(true);
    });

    it('never hands out an id it could not read back, whatever counter a file claims', () => {
        // An id is at most nine digits (a later read of "t1000000000000" finds no id, and the app
        // would give the tile another on every snapshot), so a counter past that is not one.
        expect(idNumber('tile', makeId('tile', MAX_ID_NUMBER))).toBe(MAX_ID_NUMBER);
        expect(idNumber('tile', makeId('tile', MAX_ID_NUMBER + 1))).toBeNull();
        expect(readCounters({ tile: 1e12, occurrence: MAX_ID_NUMBER + 1 })).toEqual({ tile: 1, occurrence: 1 });
        expect(readCounters({ tile: MAX_ID_NUMBER, occurrence: 7 })).toEqual({ tile: MAX_ID_NUMBER, occurrence: 7 });
        // Numbers that run out partway through a list start the list again from 1.
        expect(resolveIds('tile', [undefined, undefined], MAX_ID_NUMBER)).toEqual({ ids: ['t1', 't2'], reset: true, next: 3 });
        expect(resolveIds('tile', [undefined], MAX_ID_NUMBER)).toEqual({ ids: ['t999999999'], reset: false, next: MAX_ID_NUMBER + 1 });

        const f = format('micro');                                  // 0.1.0: no ids of its own, so every one is given
        f.ids = { tile: 1e12, occurrence: 4e9 };
        const m = modelOf(f);
        expect(m.pages.flatMap((p) => p.tiles.map((t) => t.id)).every((id) => isTileId(id))).toBe(true);
        expect(m.sequence.every((o) => isOccurrenceId(o.id))).toBe(true);
        expect(m.ids).toEqual({ tile: 17, occurrence: 5 });
    });

    it('carries the counters through a save, so an id is not reused after a deletion', () => {
        const f = fileOf(format('micro'));
        const dropped = clone(f);
        dropped.globalSequence.pop();                               // the last occurrence is deleted
        dropped.timings.pop();
        const m = modelOf(dropped);
        expect(m.ids.occurrence).toBe(5);                           // 4 was used; the next is 5, not 4
        const draft = toDraft(m);
        draft.steps.push({ page: 0, sym: 0 });                      // a new occurrence arrives with no id
        const built = buildModel(draft).model;
        expect(built.sequence.map((o) => o.id)).toEqual(['o1', 'o2', 'o3', 'o5']);
    });

    it('compares versions', () => {
        expect(compareVersions('0.1.0', '0.2.0')).toBe(-1);
        expect(compareVersions('0.2.0', '0.2.0')).toBe(0);
        expect(compareVersions('0.10.0', '0.9.0')).toBe(1);
        expect(compareVersions('1.0', '0.9.9')).toBe(1);
        expect(compareVersions('junk', '0.0.0')).toBe(0);
    });
});

describe('assets', () => {
    const sha = (c: string) => 'sha256:' + c.repeat(64);

    it('keeps the records, and what refers to them, and writes them in id order', () => {
        const f = fileOf(format('micro'));
        f.assets = [
            { id: sha('b'), kind: 'audio', bytes: 200, name: 'full.wav' },
            { id: sha('a'), kind: 'pdf', bytes: 100, name: 'board.pdf' },
        ];
        f.audio = { full: sha('b') };
        f.pages[0].source = { asset: sha('a'), page: 1 };
        const m = modelOf(f);
        expect(m.assets.map((a) => a.id)).toEqual([sha('a'), sha('b')]);
        expect(m.audio).toEqual({ full: sha('b') });
        expect(m.pages[0].source).toEqual({ asset: sha('a'), page: 1 });
        const out = serialize(m, { date: DATE });
        expect(out.assets).toEqual(m.assets);
        expect(out.audio).toEqual({ full: sha('b') });
        expect(out.pages[0].source).toEqual({ asset: sha('a'), page: 1 });
    });

    it('writes none of them for a project that has none', () => {
        const f = fileOf(format('micro'));
        expect('assets' in f).toBe(false);
        expect('audio' in f).toBe(false);
        expect('source' in f.pages[0]).toBe(false);
    });

    it('drops an audio track that names an asset the file does not list', () => {
        const f = fileOf(format('micro'));
        f.audio = { full: sha('c') };
        const r = ok(f);
        expect(r.model.audio).toEqual({});
        expect(r.issues.map((i) => i.code)).toContain('audio.unknown-asset');
    });
});

describe('the same project, defined once (canonical)', () => {
    it('removes the date and the names of the source files, and nothing else', () => {
        expect(VOLATILE).toEqual(['date', 'sourceFiles', 'assets.*.name']);
        const a = fileOf(format('multipage-repeats'));
        const b = clone(a);
        b.date = '1999-01-01T00:00:00.000Z';
        b.sourceFiles = { pdfName: 'renamed.pdf', imageNames: ['x.png'], audioVocalName: 'y.wav', audioBackingName: 'z.wav' };
        expect(sameProject(a, b)).toBe(true);
        b.songTitle += '!';
        expect(sameProject(a, b)).toBe(false);
    });

    it('puts keys in order, writes numbers as JSON does, and leaves out undefined', () => {
        expect(canonicalString({ b: 1, a: [2, { d: undefined, c: -0 }], e: NaN })).toBe('{"a":[2,{"c":0}],"b":1,"e":null}');
        expect(() => canonical({ f() { /* a function is not project data */ } })).toThrow(TypeError);
        const evil = JSON.parse('{"__proto__": {"x": 1}, "b": 1}');
        expect(canonicalString(evil)).toBe('{"__proto__":{"x":1},"b":1}');
        expect(({} as any).x).toBeUndefined();
    });

    // A.8: change any one field and canonical() must notice, unless the field is volatile.
    it('notices a change to every field that is not volatile, and to no other', () => {
        const base = fileOf(format('multipage-repeats'));
        base.assets = [{ id: 'sha256:' + 'a'.repeat(64), kind: 'pdf', bytes: 5, name: 'a.pdf' }];
        base.audio = { full: 'sha256:' + 'a'.repeat(64) };
        base.pages[0].source = { asset: 'sha256:' + 'a'.repeat(64), page: 1 };

        const leaves: (string | number)[][] = [];
        const collect = (v: unknown, p: (string | number)[]) => {
            if (Array.isArray(v)) v.forEach((x, i) => collect(x, [...p, i]));
            else if (v && typeof v === 'object') for (const k of Object.keys(v)) collect((v as any)[k], [...p, k]);
            else leaves.push(p);
        };
        collect(base, []);
        expect(leaves.length).toBeGreaterThan(400);

        const isVolatile = (p: (string | number)[]) => VOLATILE.some((pattern) => {
            const parts = pattern.split('.');
            return parts.length <= p.length && parts.every((part, i) => part === '*' || part === String(p[i]));
        });
        const at = (root: any, p: (string | number)[]) => p.slice(0, -1).reduce((o, k) => o[k], root);
        const wrong: string[] = [];
        for (const p of leaves) {
            const m = clone(base);
            const holder = at(m, p);
            const key = p[p.length - 1];
            const v = holder[key];
            holder[key] = typeof v === 'number' ? v + 1 : typeof v === 'boolean' ? !v : typeof v === 'string' ? v + 'x' : 'changed';
            if (sameProject(base, m) !== isVolatile(p)) wrong.push(p.join('.'));
            // Taking the field away is a change too.
            if (!Array.isArray(holder)) {
                const g = clone(base);
                delete at(g, p)[key];
                if (sameProject(base, g) !== isVolatile(p)) wrong.push(p.join('.') + ' (removed)');
            }
        }
        expect(wrong).toEqual([]);
    });

    it('says where two projects differ', () => {
        const a = fileOf(format('micro'));
        const b = clone(a);
        b.pages[0].symbols[1].x += 5;
        b.timings[2].dir = 'clap';
        expect(differences(a, b)).toEqual(['pages[0].symbols[1].x: 338 vs 343', 'timings[2].dir: "" vs "clap"']);
        expect(differences(a, clone(a))).toEqual([]);
    });

    it('says so for a field that is null in one and missing in the other, which sameProject counts as different', () => {
        // A test that expects no differences must not pass for two projects sameProject tells apart.
        const pairs: [unknown, unknown][] = [
            [{ a: null }, {}],
            [{ x: { a: null, b: 1 } }, { x: { b: 1 } }],
            [{ list: [{ a: null }] }, { list: [{}] }],
            [{ a: 1 }, { a: 1, b: null }],
        ];
        for (const [x, y] of pairs) {
            expect(sameProject(x, y), JSON.stringify([x, y])).toBe(false);
            expect(differences(x, y).length, JSON.stringify([x, y])).toBeGreaterThan(0);
            expect(differences(y, x).length, JSON.stringify([y, x])).toBeGreaterThan(0);
        }
        expect(differences({ a: null }, {})).toEqual(['a: null vs (missing)']);
        expect(differences({}, { x: { a: null } })).toEqual(['x: (missing) vs {"a":null}']);
        // Whatever sameProject says, differences agrees: nothing to report exactly when they are the same.
        const same: [unknown, unknown][] = [[{ a: undefined }, {}], [{ b: 1, a: 2 }, { a: 2, b: 1 }], [{ date: 'x' }, { date: 'y' }], [[null], [null]]];
        for (const [x, y] of same) {
            expect(sameProject(x, y), JSON.stringify([x, y])).toBe(true);
            expect(differences(x, y), JSON.stringify([x, y])).toEqual([]);
        }
    });
});

describe('parseSave and buildModel are one path', () => {
    it('migrate() is parseSave() then buildModel()', () => {
        const raw = historical('f13-current');
        const parsed = parseSave(raw);
        expect(parsed.draft).not.toBeNull();
        expect(parsed.from).toBe('0.1.0');
        const built = buildModel(parsed.draft!);
        expect(built.model).toEqual(modelOf(raw));
    });

    it('turns a model into a draft and back without losing anything', () => {
        for (const name of FORMAT_NAMES) {
            const m = modelOf(format(name));
            expect(buildModel(toDraft(m)).model).toEqual(m);
        }
    });
});
