// The versions of a song a project keeps (format 0.2.3, `versions`, src/project/versions.ts): what a file may hold,
// what is left out and said, that only a project holding a Reduced vocal is written as 0.2.3, and that it goes from
// the running app to the file and back.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    ALIGNMENT_FORMAT, FORMAT_VERSION, NEWEST_FORMAT, VERSIONS_FORMAT, VOICE_LIMITS, buildModel, differences, draftFromSnapshot, formatOf, isVoice,
    migrate, parseSave, readVersions, serialize, versionsOf, type AppSnapshot, type Issue, type ModelAlignment, type ModelVersions,
} from '../../src/project';

const ROOT = path.resolve(__dirname, '../..');
const DATE = { date: '2026-01-01T00:00:00.000Z' };
const fixture = (name: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.1', `${name}.json`), 'utf8'));
/** A committed 0.2.1 file with a full and a backing track: the basic reference project. */
const basic = (): any => fixture('basic');
const reduced = (voice: unknown = 0.35): any => ({ reducedVocal: { voice } });
const withVersions = (versions: unknown = reduced()): any => ({ ...basic(), version: '0.2.3', versions });
const correction = (): ModelAlignment => ({
    offsetSec: 0.35, driftPpm: 0, levelDb: -0.4, confidence: 0.93, status: 'offset', method: 'auto', checked: false,
    checkedHashes: { full: basic().audio.full, backing: basic().audio.backing },
});
const codes = (issues: Issue[]) => issues.map((i) => i.code);
/** A format this build does not know: the newest it reads, and one more. */
const LATER = NEWEST_FORMAT.replace(/\d+$/, (n) => String(Number(n) + 1));
const opened = (file: unknown) => {
    const r = migrate(file);
    if (!r.ok) throw new Error('the file does not open');
    return r;
};

describe('the format a project is written as', () => {
    it('is the oldest that holds everything in it: 0.2.1, 0.2.2 with a track correction, 0.2.3 with a Reduced vocal', () => {
        expect([FORMAT_VERSION, ALIGNMENT_FORMAT, VERSIONS_FORMAT]).toEqual(['0.2.1', '0.2.2', '0.2.3']);
        expect(formatOf({})).toBe('0.2.1');
        expect(formatOf({ alignment: correction() })).toBe('0.2.2');
        expect(formatOf({ versions: reduced() })).toBe('0.2.3');
        expect(formatOf({ alignment: correction(), versions: reduced() })).toBe('0.2.3');
    });

    it('a project with no Reduced vocal is written exactly as it was', () => {
        const r = opened(basic());
        expect(r.model.versions).toBeUndefined();
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.1');
        expect('versions' in file).toBe(false);
        expect(differences(basic(), file)).toEqual([]);
    });

    it('a project that holds a Reduced vocal is written as 0.2.3, and reads back as it was written', () => {
        const r = opened(withVersions());
        expect(codes(r.issues)).toEqual([]);
        expect(r.from).toBe('0.2.3');
        expect(r.model.versions).toEqual({ reducedVocal: { voice: 0.35 } });
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.3');
        expect(file.versions).toEqual({ reducedVocal: { voice: 0.35 } });
        expect(differences(withVersions(), file)).toEqual([]);
        // Against the same project without one, only the version and the section differ.
        expect(differences(basic(), file).map((d) => d.split(':')[0]).sort()).toEqual(['version', 'versions']);
        // What is written is a copy: changing the file does not change the model.
        file.versions!.reducedVocal.voice = 0.9;
        expect(r.model.versions!.reducedVocal.voice).toBe(0.35);
    });

    it('a project that holds a correction and a Reduced vocal keeps both, as 0.2.3', () => {
        const r = opened({ ...withVersions(), timing: { alignment: correction() } });
        expect(codes(r.issues)).toEqual([]);
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.3');
        expect(file.timing).toEqual({ alignment: correction() });
        expect(file.versions).toEqual(reduced());
    });

    it('a 0.2.3 file is not called newer than this build; a later one is', () => {
        expect(codes(parseSave(withVersions()).issues)).toEqual([]);
        expect(codes(parseSave({ ...withVersions(), version: LATER }).issues)).toEqual(['version.newer']);
    });

    it('an older file that holds the section keeps it, and is written as 0.2.3', () => {
        for (const version of ['0.2.1', '0.2.2']) {
            const r = opened({ ...withVersions(), version });
            expect(codes(r.issues)).toEqual([]);
            expect(r.model.versions).toEqual(reduced());
            expect(serialize(r.model, DATE).version).toBe('0.2.3');
        }
    });
});

describe('what a file may hold', () => {
    it('a level above Backing only and below Full: from 0.01 to 0.99', () => {
        expect(VOICE_LIMITS).toEqual({ min: 0.01, max: 0.99 });
        for (const voice of [0.01, 0.05, 0.333, 0.5, 0.95, 0.99]) {
            expect(isVoice(voice), String(voice)).toBe(true);
            expect(versionsOf(reduced(voice))).toEqual({ reducedVocal: { voice } });
        }
        for (const voice of [0, 0.009, 0.991, 1, 1.2, -0.35, Number.NaN, Number.POSITIVE_INFINITY, '0.35', null, undefined, true, [0.35], { v: 0.35 }]) {
            expect(isVoice(voice), String(voice)).toBe(false);
            expect(versionsOf({ reducedVocal: { voice } }), String(voice)).toBeNull();
        }
    });

    it('the record is its own: what it was read from can change without changing it, and what it does not know is not kept', () => {
        const raw = { reducedVocal: { voice: 0.35, name: 'Quiet', hash: 'x' }, slow: { speed: 0.8 } };
        const read = versionsOf(raw)!;
        expect(read).toEqual({ reducedVocal: { voice: 0.35 } });
        raw.reducedVocal.voice = 0.9;
        expect(read.reducedVocal.voice).toBe(0.35);
    });

    it('anything that is not one whole record is left out and said, and the rest of the project opens', () => {
        const bad: unknown[] = [
            reduced(0), reduced(1), reduced(1.5), reduced('0.35'), reduced(null), { reducedVocal: {} }, { reducedVocal: 0.35 },
            { reducedVocal: [0.35] }, {}, [], 'reduced', 0.35, true, { reduced: { voice: 0.35 } },
        ];
        for (const versions of bad) {
            const r = opened(withVersions(versions));
            expect(codes(r.issues), JSON.stringify(versions)).toEqual(['versions.invalid']);
            expect(r.issues[0]).toMatchObject({
                level: 'warning', path: 'versions',
                message: 'The Reduced vocal version could not be read, so it was left out. The Full and Backing videos are not affected.',
            });
            expect(r.model.versions).toBeUndefined();
            // Without it the project is the basic one, and is written as the basic one.
            expect(differences(basic(), serialize(r.model, DATE))).toEqual([]);
        }
    });

    it('no section, or an empty one, is no Reduced vocal and nothing to say', () => {
        for (const versions of [undefined, null]) {
            const issues: Issue[] = [];
            expect(readVersions(versions, issues)).toBeUndefined();
            expect(issues).toEqual([]);
        }
        const r = opened({ ...basic(), versions: null });
        expect(codes(r.issues)).toEqual([]);
        expect(r.model.versions).toBeUndefined();
    });

    it('a board made from cards has no Reduced vocal: one in its file is left out and said, and the board is written as before', () => {
        const made = fixture('made-rhythm');
        expect(made.resources.length).toBeGreaterThan(0);
        const r = opened({ ...made, versions: reduced() });
        expect(codes(r.issues)).toEqual(['versions.made-board']);
        expect(r.issues[0].message).toBe('A board made from cards has no Reduced vocal version, so the one in this file was left out.');
        expect(r.model.versions).toBeUndefined();
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.1');
        expect(differences(made, file)).toEqual([]);
    });
});

describe('from the running app to the file', () => {
    /** The running app's state for the basic project, as index.tsx hands it over. */
    const snapshot = (over: Partial<AppSnapshot> = {}): AppSnapshot => {
        const m = opened(basic()).model;
        const where = new Map<string, { page: number; sym: number }>();
        m.pages.forEach((p, page) => p.tiles.forEach((t, sym) => where.set(t.id, { page, sym })));
        return {
            title: m.title, mode: m.mode,
            pages: m.pages.map((p) => ({ width: p.width, height: p.height, legacySequence: [...p.legacySequence], ...(p.source ? { source: p.source } : {}), tiles: p.tiles.map((t) => ({ ...t })) })),
            steps: m.sequence.map((o) => ({ id: o.id, ...where.get(o.tile)! })),
            flat: m.sequence.map((o) => ({ startTime: o.timing?.start ?? 0, endTime: o.timing?.end ?? 0, direction: o.timing?.direction ?? '', occurrence: o.id, tile: o.tile })),
            round: { start: -1, end: -1 }, settings: m.settings, names: m.names, ids: m.ids, assets: m.assets, audio: m.audio, ...over,
        };
    };
    const saved = (s: AppSnapshot) => serialize(buildModel(draftFromSnapshot(s)).model, DATE);

    it('with no Reduced vocal, or none any more, the state saves the committed file again', () => {
        expect(differences(basic(), saved(snapshot()))).toEqual([]);
        expect(differences(basic(), saved(snapshot({ versions: null })))).toEqual([]);
    });

    it('with one, the file holds it and says 0.2.3', () => {
        const file = saved(snapshot({ versions: reduced(0.6) }));
        expect(file.version).toBe('0.2.3');
        expect(file.versions).toEqual(reduced(0.6));
    });

    it('the model holds a copy of the draft\'s record, and the file a copy of the model\'s', () => {
        const draft = draftFromSnapshot(snapshot({ versions: reduced(0.6) }));
        const { model } = buildModel(draft);
        expect(model.versions).toEqual(reduced(0.6));
        draft.versions!.reducedVocal.voice = 0.2;
        expect(model.versions!.reducedVocal.voice).toBe(0.6);
        const file = serialize(model, DATE);
        file.versions!.reducedVocal.voice = 0.9;
        expect(model.versions!.reducedVocal.voice).toBe(0.6);
    });

    it('the draft holds a copy, not the app\'s own record', () => {
        const versions: ModelVersions = reduced(0.6);
        const draft = draftFromSnapshot(snapshot({ versions }));
        expect(draft.versions).toEqual(versions);
        expect(draft.versions).not.toBe(versions);
        expect(draft.versions!.reducedVocal).not.toBe(versions.reducedVocal);
    });
});
