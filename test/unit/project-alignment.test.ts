// The backing track's place against the full track, as a project keeps it (format 0.2.2, `timing.alignment`,
// src/project/alignment.ts): what a file may hold, what is left out and said, that only a project holding one is
// written as 0.2.2, and that it goes from the running app to the file and back.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    ALIGNMENT_FORMAT, ALIGNMENT_LIMITS, FORMAT_VERSION, NEWEST_FORMAT, alignmentHolds, alignmentMoves, alignmentOf, buildModel, differences,
    draftFromSnapshot, formatOf, migrate, parseSave, readAlignment, serialize, type AppSnapshot, type Issue, type ModelAlignment,
} from '../../src/project';

const ROOT = path.resolve(__dirname, '../..');
const DATE = { date: '2026-01-01T00:00:00.000Z' };
/** A committed 0.2.1 file with a full and a backing track: the basic reference project. */
const basic = (): any => JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/formats/0.2.1/basic.json'), 'utf8'));
const FULL = basic().audio.full as string;
const BACKING = basic().audio.backing as string;
const OTHER = `sha256:${'ab'.repeat(32)}`;

const correction = (over: Partial<ModelAlignment> = {}): ModelAlignment => ({
    offsetSec: 0.35, driftPpm: 300, levelDb: -0.4, confidence: 0.93, status: 'drift', method: 'auto', checked: false,
    checkedHashes: { full: FULL, backing: BACKING }, ...over,
});
const withCorrection = (alignment: unknown = correction()): any => ({ ...basic(), version: '0.2.2', timing: { alignment } });
const codes = (issues: Issue[]) => issues.map((i) => i.code);
/** A format this build does not know: the newest it reads, and one more. */
const LATER = NEWEST_FORMAT.replace(/\d+$/, (n) => String(Number(n) + 1));

describe('the format a project is written as', () => {
    it('is 0.2.1 as it was, and 0.2.2 for a project that holds a correction', () => {
        expect([FORMAT_VERSION, ALIGNMENT_FORMAT]).toEqual(['0.2.1', '0.2.2']);
        expect(formatOf({})).toBe('0.2.1');
        expect(formatOf({ alignment: correction() })).toBe('0.2.2');
    });

    it('a project with no correction is written exactly as before: 0.2.1, with no timing section', () => {
        const r = migrate(basic());
        if (!r.ok) throw new Error('basic does not open');
        expect(r.issues).toEqual([]);
        expect(r.model.alignment).toBeUndefined();
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.1');
        expect('timing' in file).toBe(false);
        expect(differences(basic(), file)).toEqual([]);
    });

    it('a project that holds a correction is written as 0.2.2, and reads back as it was written', () => {
        const r = migrate(withCorrection());
        if (!r.ok) throw new Error('the file does not open');
        expect(r.issues).toEqual([]);
        expect(r.from).toBe('0.2.2');
        expect(r.model.alignment).toEqual(correction());
        const file = serialize(r.model, DATE);
        expect(file.version).toBe('0.2.2');
        expect(file.timing).toEqual({ alignment: correction() });
        expect(differences(withCorrection(), file)).toEqual([]);
        // And nothing else of the file differs from the same project without one.
        expect(differences(basic(), file).map((d) => d.split(':')[0]).sort()).toEqual(['timing', 'version']);
        // What is written is a copy: changing the file does not change the model.
        file.timing!.alignment.checkedHashes.full = OTHER;
        expect(r.model.alignment!.checkedHashes.full).toBe(FULL);
    });

    it('a 0.2.2 file is not called newer than this build; a later one is', () => {
        expect(codes(parseSave(withCorrection()).issues)).toEqual([]);
        expect(codes(parseSave({ ...withCorrection(), version: LATER }).issues)).toEqual(['version.newer']);
        expect(codes(parseSave({ ...basic(), version: '0.3.0' }).issues)).toEqual(['version.newer']);
    });

    it('a 0.2.1 file that holds the section keeps it, and is written as 0.2.2', () => {
        const r = migrate({ ...withCorrection(), version: '0.2.1' });
        if (!r.ok) throw new Error('the file does not open');
        expect(r.model.alignment).toEqual(correction());
        expect(serialize(r.model, DATE).version).toBe('0.2.2');
    });
});

describe('reading a correction from a file', () => {
    const read = (timing: unknown) => {
        const issues: Issue[] = [];
        return { alignment: readAlignment(timing, issues), codes: codes(issues), said: issues.map((i) => i.message) };
    };

    it('reads one as it was written, and a file with none says nothing', () => {
        expect(read({ alignment: correction() })).toEqual({ alignment: correction(), codes: [], said: [] });
        for (const none of [undefined, null, {}, { alignment: null }, { alignment: undefined }]) {
            expect(read(none)).toEqual({ alignment: undefined, codes: [], said: [] });
        }
    });

    it('keeps only what it knows, and reads a record with no "checked" as not checked', () => {
        const { checked: _checked, ...rest } = correction();
        expect(read({ alignment: { ...rest, note: 'kept by nobody', checkedHashes: { ...rest.checkedHashes, third: OTHER } }, anticipationSec: 0.1 }).alignment)
            .toEqual(correction({ checked: false }));
        expect(read({ alignment: correction({ checked: true }) }).alignment!.checked).toBe(true);
    });

    it('takes each limit at its value, either way', () => {
        for (const over of [
            { offsetSec: ALIGNMENT_LIMITS.offsetSec }, { offsetSec: -ALIGNMENT_LIMITS.offsetSec }, { driftPpm: ALIGNMENT_LIMITS.driftPpm },
            { driftPpm: -ALIGNMENT_LIMITS.driftPpm }, { confidence: 0 }, { confidence: 1 }, { offsetSec: 0, driftPpm: 0 }, { levelDb: -60 },
        ]) expect(read({ alignment: correction(over) }), JSON.stringify(over)).toEqual({ alignment: correction(over), codes: [], said: [] });
        expect(ALIGNMENT_LIMITS).toEqual({ offsetSec: 600, driftPpm: 5000 });
    });

    const bad: [string, unknown][] = [
        ['the section is not a record', 'late'],
        ['the record is not a record', { alignment: [correction()] }],
        ['an offset that is not a number', { alignment: { ...correction(), offsetSec: '0.35' } }],
        ['an offset past the limit', { alignment: correction({ offsetSec: 600.001 }) }],
        ['an offset past the limit the other way', { alignment: correction({ offsetSec: -600.001 }) }],
        ['no offset', { alignment: { ...correction(), offsetSec: undefined } }],
        ['a drift past half a percent', { alignment: correction({ driftPpm: 5000.5 }) }],
        ['a drift past half a percent the other way', { alignment: correction({ driftPpm: -5001 }) }],
        ['a drift that is not finite', { alignment: correction({ driftPpm: Number.POSITIVE_INFINITY }) }],
        ['no drift', { alignment: { ...correction(), driftPpm: null } }],
        ['a level that is not a number', { alignment: { ...correction(), levelDb: null } }],
        ['a confidence over 1', { alignment: correction({ confidence: 1.01 }) }],
        ['a confidence under 0', { alignment: correction({ confidence: -0.01 }) }],
        ['a status it does not know', { alignment: { ...correction(), status: 'fine' } }],
        ['a method it does not know', { alignment: { ...correction(), method: 'guess' } }],
        ['a "checked" that is not yes or no', { alignment: { ...correction(), checked: 'yes' } }],
        ['no tracks named', { alignment: { ...correction(), checkedHashes: undefined } }],
        ['a track named by something that is not its content', { alignment: correction({ checkedHashes: { full: FULL, backing: 'song30-backing-44k.wav' } }) }],
        ['one track named', { alignment: { ...correction(), checkedHashes: { full: FULL } } }],
        ['the other track named alone', { alignment: { ...correction(), checkedHashes: { backing: BACKING } } }],
        ['the full track named by something that is not its content', { alignment: correction({ checkedHashes: { full: 'song30-full-44k.wav', backing: BACKING } }) }],
    ];
    for (const [what, timing] of bad) {
        it(`leaves out the whole record, and says so: ${what}`, () => {
            const r = read(timing);
            expect(r.alignment).toBeUndefined();
            expect(r.codes).toEqual(['alignment.invalid']);
            expect(r.said[0]).toBe("The backing track's timing correction could not be read, so it was left out: the backing track plays as its file has it.");
        });
    }

    it('a record it cannot read does not stop the project opening, and is not written again', () => {
        const r = migrate(withCorrection({ ...correction(), driftPpm: 'fast' }));
        if (!r.ok) throw new Error('the file does not open');
        expect(codes(r.issues)).toEqual(['alignment.invalid']);
        expect(r.issues[0]).toMatchObject({ level: 'warning', path: 'timing.alignment' });
        expect(r.model.alignment).toBeUndefined();
        const file = serialize(r.model, DATE);
        expect([file.version, 'timing' in file]).toEqual(['0.2.1', false]);
    });

    it('alignmentOf is the same reading, for a record held outside a file', () => {
        expect(alignmentOf(correction())).toEqual(correction());
        expect(alignmentOf({ ...correction(), status: 'fine' })).toBeNull();
        expect(alignmentOf(null)).toBeNull();
    });
});

describe('a correction holds for the two tracks it was made for, and no others', () => {
    it('alignmentHolds: both tracks, by content', () => {
        expect(alignmentHolds(correction(), { full: FULL, backing: BACKING })).toBe(true);
        expect(alignmentHolds(correction(), { full: BACKING, backing: FULL })).toBe(false);   // the two swapped
        expect(alignmentHolds(correction(), { full: FULL, backing: OTHER })).toBe(false);
        expect(alignmentHolds(correction(), { full: OTHER, backing: BACKING })).toBe(false);
        expect(alignmentHolds(correction(), { full: FULL })).toBe(false);
        expect(alignmentHolds(correction(), { backing: BACKING })).toBe(false);
        expect(alignmentHolds(correction(), {})).toBe(false);
        expect(alignmentHolds(correction(), undefined)).toBe(false);
        expect(alignmentHolds(null, { full: FULL, backing: BACKING })).toBe(false);
        expect(alignmentHolds(undefined, { full: FULL, backing: BACKING })).toBe(false);
    });

    it('a file whose correction names other tracks than its own opens without it, and says so', () => {
        for (const hashes of [{ full: BACKING, backing: FULL }, { full: FULL, backing: OTHER }, { full: OTHER, backing: BACKING }]) {
            const r = migrate(withCorrection(correction({ checkedHashes: hashes })));
            if (!r.ok) throw new Error('the file does not open');
            expect(codes(r.issues)).toEqual(['alignment.other-tracks']);
            expect(r.issues[0].message).toBe("The backing track's timing correction was made for other tracks than the project's, so it was left out.");
            expect(r.model.alignment).toBeUndefined();
        }
    });

    it('a file with one track has no correction to keep', () => {
        const one = withCorrection();
        delete one.audio.backing;
        const r = migrate(one);
        if (!r.ok) throw new Error('the file does not open');
        expect(codes(r.issues)).toEqual(['alignment.other-tracks']);
        expect(r.model.alignment).toBeUndefined();
    });

    it('alignmentMoves: a correction of nothing moves nothing', () => {
        expect(alignmentMoves(correction())).toBe(true);
        expect(alignmentMoves(correction({ driftPpm: 0 }))).toBe(true);
        expect(alignmentMoves(correction({ offsetSec: 0 }))).toBe(true);
        expect(alignmentMoves(correction({ offsetSec: 0, driftPpm: 0 }))).toBe(false);
        expect(alignmentMoves(null)).toBe(false);
        expect(alignmentMoves(undefined)).toBe(false);
    });
});

describe('from the running app to the file', () => {
    /** The running app's state for the basic project, as index.tsx hands it over. */
    const snapshot = (over: Partial<AppSnapshot> = {}): AppSnapshot => {
        const r = migrate(basic());
        if (!r.ok) throw new Error('basic does not open');
        const m = r.model;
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

    it('the state alone saves the committed file again', () => {
        expect(differences(basic(), saved(snapshot()))).toEqual([]);
    });

    it('the draft made from the state has a copy of the correction, never the app\'s own object', () => {
        const held = correction();
        const draft = draftFromSnapshot(snapshot({ alignment: held }));
        expect(draft.alignment).toEqual(held);
        expect(draft.alignment).not.toBe(held);
        expect(draft.alignment!.checkedHashes).not.toBe(held.checkedHashes);
        expect('alignment' in draftFromSnapshot(snapshot())).toBe(false);
        expect('alignment' in draftFromSnapshot(snapshot({ alignment: null }))).toBe(false);
    });

    it('a correction accepted for the two tracks held is saved, as a copy', () => {
        const held = correction({ method: 'manual', checked: true, offsetSec: -0.012, driftPpm: 0 });
        const file = saved(snapshot({ alignment: held }));
        expect(file.version).toBe('0.2.2');
        expect(file.timing).toEqual({ alignment: held });
        expect(file.timing!.alignment).not.toBe(held);
        expect(file.timing!.alignment.checkedHashes).not.toBe(held.checkedHashes);
    });

    it('one made for other tracks than those held is not saved, and neither is none', () => {
        for (const alignment of [correction({ checkedHashes: { full: BACKING, backing: FULL } }), correction({ checkedHashes: { full: FULL, backing: OTHER } }), null, undefined]) {
            const file = saved(snapshot({ alignment }));
            expect([file.version, 'timing' in file]).toEqual(['0.2.1', false]);
        }
        const oneTrack = saved(snapshot({ alignment: correction(), audio: { full: FULL } }));
        expect([oneTrack.version, 'timing' in oneTrack]).toEqual(['0.2.1', false]);
    });
});
