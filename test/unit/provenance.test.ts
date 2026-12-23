import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
    awaitingOwner, isCovered, LICENCES, provenanceProblems, RECORDS, sha256, UNVERIFIED, unverifiedRights,
    type ProvenanceRecord, type ProvenanceRecords, type ProvenanceSet,
} from '../../scripts/lib/provenance.mjs';

const bytes = new Map<string, string>([
    ['src/hub/a.png', 'picture a'],
    ['src/hub/b.svg', '<svg/>'],
    ['docs/brand/master.png', 'master'],
]);
const read = (p: string) => {
    if (!bytes.has(p)) throw new Error(`no ${p}`);
    return bytes.get(p)!;
};
const record = (path: string, extra: Partial<ProvenanceRecord> = {}): ProvenanceRecord => ({
    path, sha256: sha256(bytes.get(path) ?? ''), creator: 'Someone', date: '2026-12-12',
    method: 'drawn by hand', licence: 'MIT', copyright: 'Someone', permission: 'the MIT licence, as LICENSE says',
    thirdParty: false, ...extra,
});
const all = () => ({ files: [record('src/hub/a.png'), record('src/hub/b.svg'), record('docs/brand/master.png')] });
const files = [
    ...bytes.keys(), 'src/hub/views.ts', 'src/art/PROVENANCE.json',
    'test/e2e/__goldens__/a/frame-1.png', 'test/e2e/__goldens__/a/frame-2.png', 'examples/song/song.wav',
];
const problems = (records: unknown) => provenanceProblems(records as ProvenanceRecords, files, read);
const AT = 'src/art/PROVENANCE.json';

describe('which files need a record', () => {
    it('is every picture, sound, video and font under src/, docs/, public/ and seesong/, and at the root', () => {
        for (const f of [
            'src/hub/a.png', 'src/x/y/z.SVG', 'docs/brand/m.png', 'src/assets/fonts/a.woff2', 'src/audio/click.wav', 'docs/d/e.jpeg',
            'public/a.png', 'public/sounds/click.m4a', 'seesong/x.webp', 'logo.png', 'src/a/b.svgz', 'src/a/clip.webm', 'src/a/take.opus',
            'src/a/take.flac', 'src/a/take.aac', 'src/a/film.mov', 'src/a/icon.bmp', 'src/a/photo.tif', 'src/a/photo.tiff', 'src/a/f.eot',
        ]) {
            expect(isCovered(f), f).toBe(true);
        }
    });
    it('is nothing else', () => {
        for (const f of [
            'src/hub/views.ts', 'src/art/PROVENANCE.json', 'test/e2e/__goldens__/x.png', 'test/fonts/DejaVuSans.ttf',
            'examples/a/warm-up.wav', 'index.html', 'README.md', 'docs/x.md', 'bench/results/a.png', 'scripts/a.png',
        ]) {
            expect(isCovered(f), f).toBe(false);
        }
    });
});

describe('provenanceProblems', () => {
    it('finds nothing wrong when every covered file has a current record', () => {
        expect(problems(all())).toEqual([]);
    });

    it('fails a covered file with no record', () => {
        const records = { files: all().files.filter((r) => r.path !== 'src/hub/b.svg') };
        expect(problems(records)).toEqual(['src/hub/b.svg has no provenance record in src/art/PROVENANCE.json.']);
    });

    it('fails a record for a file that is not there', () => {
        const records = { files: [...all().files, record('src/hub/gone.png', { sha256: 'a'.repeat(64) })] };
        expect(problems(records)).toEqual(['src/art/PROVENANCE.json: src/hub/gone.png is recorded, but there is no such file.']);
    });

    it('fails a file that has changed since it was recorded', () => {
        bytes.set('src/hub/a.png', 'picture a, retouched');
        try {
            expect(problems(all())).toEqual([]);                    // recorded from the new bytes: fine
            const stale = { files: [record('src/hub/a.png', { sha256: sha256('picture a') }), record('src/hub/b.svg'), record('docs/brand/master.png')] };
            expect(problems(stale)).toEqual(['src/hub/a.png has changed since it was recorded: update its record (who made this version, and how) in src/art/PROVENANCE.json.']);
        } finally {
            bytes.set('src/hub/a.png', 'picture a');
        }
    });

    it('fails a record with a field missing, malformed or unknown', () => {
        const bad = (extra: Record<string, unknown>) => problems({ files: [{ ...record('src/hub/a.png'), ...extra }, record('src/hub/b.svg'), record('docs/brand/master.png')] });
        expect(bad({ creator: '' })).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: "creator" is missing.']);
        expect(bad({ method: undefined })).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: "method" is missing.']);
        expect(bad({ date: '12 December' })).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: "date" must be YYYY-MM-DD.']);
        expect(bad({ sha256: 'abc' })).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: "sha256" must be 64 hex digits.']);
        expect(bad({ thirdParty: 'no' })).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: "thirdParty" must be true or false.']);
        expect(bad({ licence: 'whatever' })).toEqual([`src/art/PROVENANCE.json: src/hub/a.png: "licence" must be one of ${LICENCES.join(', ')}.`]);
        expect(bad({ license: 'MIT' })).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: unknown field "license".']);
    });

    it('fails a file recorded twice', () => {
        expect(problems({ files: [...all().files, record('src/hub/a.png')] })).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: recorded twice.']);
    });

    it("needs someone else's work to say where it is from, and under a licence that is not the owner's to state", () => {
        const third = (extra: Partial<ProvenanceRecord>) => problems({ files: [record('src/hub/a.png', { thirdParty: true, ...extra }), record('src/hub/b.svg'), record('docs/brand/master.png')] });
        expect(third({ licence: 'owner to state', permission: UNVERIFIED, source: 'https://example.org', attribution: 'Example' }))
            .toEqual(["src/art/PROVENANCE.json: src/hub/a.png: someone else's work needs a licence of its own, not \"owner to state\"."]);
        // Nor may its copyright holder be left unknown: someone else's work arrives with its holder named.
        expect(third({ copyright: UNVERIFIED, source: 'https://example.org', attribution: 'Example' }))
            .toEqual([`${AT}: src/hub/a.png: someone else's work needs its copyright holder named, not "unverified".`]);
        expect(third({ source: 'https://example.org' })).toEqual(["src/art/PROVENANCE.json: src/hub/a.png: someone else's work needs an \"attribution\"."]);
        expect(third({ attribution: 'Example' })).toEqual(["src/art/PROVENANCE.json: src/hub/a.png: someone else's work needs a \"source\"."]);
        expect(third({ source: 'https://example.org', attribution: 'Example' })).toEqual([]);
    });

    it('needs what a file was derived from to be recorded too', () => {
        const derived = (from: string) => problems({ files: [record('src/hub/a.png', { derivedFrom: from }), record('src/hub/b.svg'), record('docs/brand/master.png')] });
        expect(derived('docs/brand/master.png')).toEqual([]);
        expect(derived('docs/brand/nothing.png')).toEqual(['src/art/PROVENANCE.json: src/hub/a.png: "derivedFrom" names docs/brand/nothing.png, which has no record.']);
    });

    it('fails a records file with no list', () => {
        expect(problems({})[0]).toBe('src/art/PROVENANCE.json has no "files" list.');
    });
});

describe('the rights in a file, recorded apart from how it was made', () => {
    const one = (extra: Record<string, unknown>) => problems({ files: [{ ...record('src/hub/a.png'), ...extra }, record('src/hub/b.svg'), record('docs/brand/master.png')] });

    it('needs every record to say who holds the copyright and what lets the file be published, or that nobody has yet', () => {
        expect(one({ copyright: undefined })).toEqual([`${AT}: src/hub/a.png: "copyright" is missing: who holds it, or "unverified".`]);
        expect(one({ permission: '' })).toEqual([`${AT}: src/hub/a.png: "permission" is missing: what lets the file be published here, or "unverified".`]);
        expect(one({ copyright: UNVERIFIED, permission: UNVERIFIED, licence: 'owner to state' })).toEqual([]);
    });

    it('lets no file claim a permission while its licence waits for the owner', () => {
        expect(one({ licence: 'owner to state' }))
            .toEqual([`${AT}: src/hub/a.png: with the licence "owner to state", "permission" can only be "unverified".`]);
        // The holder may be known before the licence is: that is two different questions.
        expect(one({ licence: 'owner to state', permission: UNVERIFIED, copyright: 'the owner, as they state' })).toEqual([]);
    });

    it('lets no file carry a licence that its permission does not stand behind', () => {
        expect(one({ licence: 'MIT', permission: UNVERIFIED }))
            .toEqual([`${AT}: src/hub/a.png: "permission" is "unverified", but the licence is MIT: say what the licence allows, or make the licence "owner to state".`]);
    });

    it('lists the files and sets in which a right is still unverified', () => {
        const records = {
            files: [record('src/hub/a.png', { licence: 'owner to state', copyright: UNVERIFIED, permission: UNVERIFIED }), record('src/hub/b.svg', { copyright: UNVERIFIED })],
            sets: [{ where: 'test/e2e/__goldens__/', copyright: UNVERIFIED, permission: UNVERIFIED }, { where: 'examples/song/', copyright: 'Someone', permission: 'MIT' }],
        };
        expect(unverifiedRights(records as unknown as ProvenanceRecords)).toEqual(['src/hub/a.png', 'src/hub/b.svg', 'test/e2e/__goldens__/']);
        expect(unverifiedRights(undefined)).toEqual([]);
    });
});

describe('sets: the folders whose files have no records of their own', () => {
    const set = (extra: Partial<ProvenanceSet> = {}): ProvenanceSet => ({
        where: 'test/e2e/__goldens__/', what: 'pictures of the output', creator: 'made by the tests', copyright: UNVERIFIED,
        permission: UNVERIFIED, licence: 'owner to state', ...extra,
    });
    const SONG = set({ where: 'examples/song/', copyright: 'Someone', permission: 'MIT, as its README says', licence: 'MIT' });
    // Each case's record names the example's folder too, so that what a case reports is its own fault and no other:
    // a folder of such files that no set names is a fault itself, and has its own cases below.
    const withSets = (...sets: unknown[]) => problems({ ...all(), sets: [...sets, SONG] });

    it('finds nothing wrong with a set that says what its files are and what is known of the rights in them', () => {
        expect(withSets(set())).toEqual([]);
        expect(withSets(set({ shows: ['src/hub/a.png', 'src/hub/'], note: 'a frame that shows a card is a copy of it' }))).toEqual([]);
    });

    it('fails a set that is not a folder, is there twice, or has a field missing or unknown', () => {
        expect(withSets(set(), set({ where: 'test/e2e/__goldens__' }))).toEqual([`${AT}: the set test/e2e/__goldens__: "where" must be a folder, ending in "/".`]);
        expect(withSets(set(), set())).toEqual([`${AT}: the set test/e2e/__goldens__/: recorded twice.`]);
        expect(withSets(set({ what: '' }))).toEqual([`${AT}: the set test/e2e/__goldens__/: "what" is missing.`]);
        expect(withSets({ ...set(), copyright: undefined, permission: undefined })).toEqual([
            `${AT}: the set test/e2e/__goldens__/: "copyright" is missing.`, `${AT}: the set test/e2e/__goldens__/: "permission" is missing.`,
        ]);
        expect(withSets({ ...set(), count: 316 })).toEqual([`${AT}: the set test/e2e/__goldens__/: unknown field "count".`]);
        expect(problems({ ...all(), sets: 'the tests' })).toEqual([`${AT}: "sets" must be a list.`]);
    });

    it('fails a set for a folder with no files, so that a set cannot outlive what it describes', () => {
        expect(withSets(set(), set({ where: 'test/gone/' }))).toEqual([`${AT}: the set test/gone/: there are no files in that folder.`]);
    });

    it('leaves nothing out: a picture, sound or font with no record of its own must be in a folder a set names', () => {
        const NO_SET = 'add a set for the folder, saying what the files are, who made them and what is known of the rights in them.';
        // One line for each folder, with how many of its files and the first of them.
        expect(problems({ ...all(), sets: [set()] })).toEqual([`${AT}: examples/song/song.wav in examples/song/ is in no set: ${NO_SET}`]);
        expect(problems({ ...all(), sets: [SONG] })).toEqual([`${AT}: test/e2e/__goldens__/a/frame-1.png and 1 more in test/e2e/__goldens__/a/ are in no set: ${NO_SET}`]);
        expect(problems({ ...all(), sets: [] })).toHaveLength(2);
        // A set that is not a folder names none, so what it meant to cover is still left out.
        expect(problems({ ...all(), sets: [set({ where: 'test/e2e/__goldens__' }), SONG] })).toEqual([
            `${AT}: the set test/e2e/__goldens__: "where" must be a folder, ending in "/".`,
            `${AT}: test/e2e/__goldens__/a/frame-1.png and 1 more in test/e2e/__goldens__/a/ are in no set: ${NO_SET}`,
        ]);
        // A set for a folder covers the folders inside it; a file that is none of these, or has its own record, is not asked.
        expect(provenanceProblems({ ...all(), sets: [set(), SONG] } as ProvenanceRecords, [...files, 'test/e2e/__goldens__/a/b/c/deep.png', 'examples/song/notes.md', 'test/unit/a.test.ts'], read)).toEqual([]);
        // A record that has no sets at all is one from before there were any: it is not asked.
        expect(problems(all())).toEqual([]);
    });

    it('is not a way round a record: a folder with a file that needs its own cannot be a set', () => {
        expect(withSets(set(), set({ where: 'src/hub/' }))).toEqual([`${AT}: the set src/hub/: src/hub/a.png needs a record of its own, so its folder cannot be a set.`]);
    });

    it('needs what a set shows to be recorded', () => {
        expect(withSets(set({ shows: ['src/teach/cards/'] }))).toEqual([`${AT}: the set test/e2e/__goldens__/: "shows" names src/teach/cards/, which has no record.`]);
        expect(withSets(set({ shows: ['src/hub/gone.png'] }))).toEqual([`${AT}: the set test/e2e/__goldens__/: "shows" names src/hub/gone.png, which has no record.`]);
        expect(withSets({ ...set(), shows: 'the cards' })).toEqual([`${AT}: the set test/e2e/__goldens__/: "shows" must be a list of recorded files or their folders.`]);
    });
});

describe('audit: the last reading of the whole record', () => {
    const audit = (extra: Record<string, unknown> = {}) => problems({ ...all(), audit: { date: '2026-12-22', checked: ['every file was counted'], notChecked: ['who holds the copyright'], ...extra } });

    it('finds nothing wrong with a day, what was checked and what was not', () => {
        expect(audit()).toEqual([]);
    });

    it('is not believed if it names nothing it left out', () => {
        expect(audit({ notChecked: [] })).toEqual([`${AT}: "audit": "notChecked" must list what was not: an audit that names nothing it left out is not believed.`]);
        expect(audit({ notChecked: undefined })).toHaveLength(1);
    });

    it('fails a day that is not one, nothing checked, an unknown field, and anything but an object', () => {
        expect(audit({ date: '22 December' })).toEqual([`${AT}: "audit": "date" must be YYYY-MM-DD.`]);
        expect(audit({ checked: ['ok'] })).toEqual([`${AT}: "audit": "checked" must list what was checked.`]);
        expect(audit({ by: 'someone' })).toEqual([`${AT}: "audit": unknown field "by".`]);
        expect(problems({ ...all(), audit: 'done' })).toEqual([`${AT}: "audit" must be an object.`]);
    });
});

describe("the repository's own record", () => {
    const own = JSON.parse(fs.readFileSync(RECORDS, 'utf8')) as ProvenanceRecords;

    it("claims the code's licence for no picture, sound or font: the owner has not said that it covers them", () => {
        // The owner, 22 December 2026: "Do not expand the published licence to cover media without verification."
        // When they state a licence for a file, change its record and this test together, with their words.
        expect((own.files ?? []).filter((r) => r.licence === 'MIT').map((r) => r.path)).toEqual([]);
    });

    it('has a set for the golden frames, the fixtures, the test fonts and the two examples, and an audit that says what it did not check', () => {
        expect((own.sets ?? []).map((s) => s.where)).toEqual(['test/e2e/__goldens__/', 'test/fixtures/', 'test/fonts/', 'examples/four-note-warmup/', 'examples/evaluation-song/']);
        expect(own.audit?.notChecked.length).toBeGreaterThan(0);
    });
});

describe('awaitingOwner', () => {
    it('lists the files whose licence is still to be stated', () => {
        const records = { files: [record('src/hub/a.png', { licence: 'owner to state' }), record('src/hub/b.svg')] };
        expect(awaitingOwner(records)).toEqual(['src/hub/a.png']);
    });
});
