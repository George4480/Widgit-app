import { describe, expect, it } from 'vitest';
import {
    awaitingOwner, isCovered, LICENCES, provenanceProblems, sha256, type ProvenanceRecord,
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
    method: 'drawn by hand', licence: 'MIT', thirdParty: false, ...extra,
});
const all = () => ({ files: [record('src/hub/a.png'), record('src/hub/b.svg'), record('docs/brand/master.png')] });
const files = [...bytes.keys(), 'src/hub/views.ts', 'src/art/PROVENANCE.json'];
const problems = (records: unknown) => provenanceProblems(records as { files: ProvenanceRecord[] }, files, read);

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
        expect(third({ licence: 'owner to state', source: 'https://example.org', attribution: 'Example' }))
            .toEqual(["src/art/PROVENANCE.json: src/hub/a.png: someone else's work needs a licence of its own, not \"owner to state\"."]);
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

describe('awaitingOwner', () => {
    it('lists the files whose licence is still to be stated', () => {
        const records = { files: [record('src/hub/a.png', { licence: 'owner to state' }), record('src/hub/b.svg')] };
        expect(awaitingOwner(records)).toEqual(['src/hub/a.png']);
    });
});
