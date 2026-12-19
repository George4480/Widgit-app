// The package (`.seesong`, docs/project-format.md section 7; slice A+): the ZIP the app writes and reads itself
// (src/project/zip.ts), and the package inside it (src/project/package.ts): what it holds, every check that refuses
// it, the limits at and one byte past each, and the reserved entries it keeps unchanged (criteria A+.2, A+.3, A+.5,
// A+.6 and A+.8).
import JSZip from 'jszip';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    PACKAGE_FORMAT, PACKAGE_LIMITS, PackageTooLarge, fileSizeProblem, readPackage, sniffProjectFile, writePackage,
    type PackageContents, type PackageLimits,
} from '../../src/project';
import { crc32, readZip, writeZip, zipSize, type ZipInput } from '../../src/project/zip';

const enc = new TextEncoder();
const dec = new TextDecoder();
const hex = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const bytes = (s: string) => enc.encode(s);

/** Some bytes that stand for a board or a song: what they are does not matter here, only that they are kept. */
function blob(seed: number, size: number): Uint8Array {
    const out = new Uint8Array(size);
    let x = seed * 2654435761 >>> 0;
    for (let i = 0; i < size; i++) { x = (x * 1664525 + 1013904223) >>> 0; out[i] = x >>> 24; }
    return out;
}

const PDF = blob(1, 7883);
const FULL = blob(2, 20_000);
const BACKING = blob(3, 19_000);

function projectJson(assets: { data: Uint8Array; kind: string; name?: string }[], version = '0.2.1'): Uint8Array {
    return bytes(JSON.stringify({
        app: 'See Song', version, date: '2026-12-18T10:00:00.000Z', songTitle: 'Song',
        assets: assets.map((a) => ({ id: `sha256:${hex(a.data)}`, kind: a.kind, bytes: a.data.length, ...(a.name ? { name: a.name } : {}) })),
    }, null, 2));
}

function contents(): PackageContents {
    const assets = [
        { data: PDF, kind: 'pdf' as const, name: 'a4p-4x4.pdf' },
        { data: FULL, kind: 'audio' as const, name: 'song-full.wav' },
        { data: BACKING, kind: 'audio' as const, name: 'song-backing.wav' },
    ];
    return {
        project: projectJson(assets),
        assets: assets.map((a) => ({ id: `sha256:${hex(a.data)}`, kind: a.kind, data: a.data, name: a.name })),
        extras: [],
    };
}

const CREATED = '2026-12-18T10:00:00.000Z';

/** The files of a package, to be put together again with one changed. */
async function filesOf(pkg: Uint8Array): Promise<ZipInput[]> {
    const read = readZip(pkg, { entries: 10_000 });
    if (read.ok === false) throw new Error(read.problem.message);
    return read.entries.map((e) => ({ path: e.path, data: new Uint8Array(e.data) }));
}

function manifestOf(files: ZipInput[]): any {
    return JSON.parse(dec.decode(files.find((f) => f.path === 'manifest.json')!.data));
}

function withManifest(files: ZipInput[], edit: (m: any) => void): ZipInput[] {
    const m = manifestOf(files);
    edit(m);
    return files.map((f) => (f.path === 'manifest.json' ? { path: f.path, data: bytes(JSON.stringify(m, null, 2)) } : f));
}

/** Rename an entry in a written ZIP, in both its records, leaving everything else (its CRC-32 too) as it was. */
function renameInZip(zip: Uint8Array, from: string, to: string): Uint8Array {
    expect(to.length).toBe(from.length);
    const out = new Uint8Array(zip);
    const v = new DataView(out.buffer);
    const end = out.length - 22;
    let at = v.getUint32(end + 16, true);
    let renamed = 0;
    for (let i = 0; i < v.getUint16(end + 10, true); i++) {
        const len = v.getUint16(at + 28, true);
        if (dec.decode(out.subarray(at + 46, at + 46 + len)) === from) {
            out.set(bytes(to), at + 46);
            out.set(bytes(to), v.getUint32(at + 42, true) + 30);
            renamed++;
        }
        at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    expect(renamed).toBe(1);
    return out;
}

async function refusal(pkg: Uint8Array, limits?: Partial<PackageLimits>) {
    const r = await readPackage(pkg, { limits });
    expect(r.ok, 'the package should be refused').toBe(false);
    return r.ok === false ? r.problem : null!;
}

describe('the ZIP container', () => {
    it('computes the ZIP CRC-32', () => {
        expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
        expect(crc32(new Uint8Array(0))).toBe(0);
    });

    it('writes files JSZip reads back byte for byte, stored, in path order', async () => {
        const zip = writeZip([{ path: 'b.txt', data: bytes('bee') }, { path: 'a/c.bin', data: PDF }]);
        const z = await JSZip.loadAsync(zip);
        expect(Object.keys(z.files)).toEqual(['a/c.bin', 'b.txt']);
        expect(await z.file('a/c.bin')!.async('uint8array')).toEqual(PDF);
        expect(await z.file('b.txt')!.async('string')).toBe('bee');
    });

    it('gives the same bytes for the same files, in whatever order they come', () => {
        const a = writeZip([{ path: 'x', data: FULL }, { path: 'y', data: PDF }]);
        const b = writeZip([{ path: 'y', data: PDF }, { path: 'x', data: FULL }]);
        expect(hex(a)).toBe(hex(b));
    });

    it('reads a stored ZIP that JSZip wrote, and leaves out its directory entries', async () => {
        const z = new JSZip();
        z.file('assets/one', PDF);
        z.folder('definitions');
        z.file('note.txt', 'hello');
        const zip = await z.generateAsync({ type: 'uint8array', compression: 'STORE' });
        const read = readZip(zip, { entries: 10 });
        expect(read.ok).toBe(true);
        if (read.ok === false) return;
        expect(read.entries.map((e) => e.path).sort()).toEqual(['assets/one', 'note.txt']);
        expect(read.entries.find((e) => e.path === 'assets/one')!.data).toEqual(PDF);
    });

    it('refuses a compressed entry, naming it', async () => {
        const z = new JSZip();
        z.file('assets/one', bytes('a'.repeat(5000)));
        const zip = await z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
        const read = readZip(zip, { entries: 10 });
        expect(read.ok === false && read.problem).toMatchObject({ code: 'zip.not-stored', entry: 'assets/one' });
    });

    it('refuses two entries with one name, ignoring case', () => {
        const zip = renameInZip(writeZip([{ path: 'a.txt', data: bytes('1') }, { path: 'b.txt', data: bytes('2') }]), 'b.txt', 'A.TXT');
        const read = readZip(zip, { entries: 10 });
        expect(read.ok === false && read.problem).toMatchObject({ code: 'zip.duplicate', entry: 'A.TXT' });
    });

    it('refuses a changed byte (CRC-32), a cut-short file, an encrypted entry, a data descriptor and too many entries', () => {
        const zip = writeZip([{ path: 'a.txt', data: bytes('hello') }, { path: 'b.txt', data: bytes('world') }]);
        const changed = new Uint8Array(zip);
        changed[30 + 'a.txt'.length] ^= 1;   // the first byte of a.txt's data
        expect(readZip(changed, { entries: 10 })).toMatchObject({ ok: false, problem: { code: 'zip.damaged', entry: 'a.txt' } });
        expect(readZip(zip.subarray(0, zip.length - 1), { entries: 10 })).toMatchObject({ ok: false, problem: { code: 'zip.not-zip' } });
        for (const [flag, code] of [[0x0001, 'zip.unsupported'], [0x0008, 'zip.unsupported']] as const) {
            const z = new Uint8Array(zip);
            const v = new DataView(z.buffer);
            v.setUint16(6, flag, true);   // a.txt's local record
            const central = z.length - 22 - 2 * 46 - 'a.txt'.length - 'b.txt'.length;
            v.setUint16(central + 8, flag, true);
            expect(readZip(z, { entries: 10 })).toMatchObject({ ok: false, problem: { code, entry: 'a.txt' } });
        }
        expect(readZip(zip, { entries: 1 })).toMatchObject({ ok: false, problem: { code: 'zip.too-many' } });
        expect(readZip(zip, { entries: 2 }).ok).toBe(true);
    });

    it('refuses an entry that is not where the central directory says', () => {
        const zip = writeZip([{ path: 'a.txt', data: bytes('hello') }, { path: 'b.txt', data: bytes('world') }]);
        const z = new Uint8Array(zip);
        const v = new DataView(z.buffer);
        const secondCentral = z.length - 22 - 46 - 'b.txt'.length;
        v.setUint32(secondCentral + 42, 0, true);   // b.txt's record now points at a.txt's
        expect(readZip(z, { entries: 10 })).toMatchObject({ ok: false, problem: { code: 'zip.damaged', entry: 'b.txt' } });
    });
});

describe('a package', () => {
    it('holds the project and every original exactly, named by its SHA-256, with a manifest (A+.2)', async () => {
        const c = contents();
        const pkg = await writePackage(c, { created: CREATED });
        const files = await filesOf(pkg);
        expect(files.map((f) => f.path).sort()).toEqual([
            ...c.assets.map((a) => `assets/${a.id.slice(7)}`).sort(), 'manifest.json', 'project.json',
        ].sort());
        for (const a of c.assets) expect(hex(files.find((f) => f.path === `assets/${a.id.slice(7)}`)!.data)).toBe(a.id.slice(7));
        expect(files.find((f) => f.path === 'project.json')!.data).toEqual(c.project);
        const m = manifestOf(files);
        expect(m).toMatchObject({ package: { format: PACKAGE_FORMAT, created: CREATED }, app: 'See Song', projectFormat: '0.2.1' });
        expect(m.entries.map((e: any) => e.path)).toEqual([...m.entries.map((e: any) => e.path)].sort());
        expect(m.entries.find((e: any) => e.path === 'project.json')).toMatchObject({ kind: 'project', size: c.project.length, sha256: hex(c.project) });
        expect(m.entries.find((e: any) => e.kind === 'pdf')).toMatchObject({ size: PDF.length, sha256: hex(PDF), name: 'a4p-4x4.pdf' });
    });

    it('opens again to what was put in, and writes again to the same bytes', async () => {
        const c = contents();
        const pkg = await writePackage(c, { created: CREATED });
        const r = await readPackage(pkg);
        expect(r.ok).toBe(true);
        if (r.ok === false) return;
        expect(r.contents.project).toEqual(c.project);
        expect(r.contents.assets.map((a) => [a.id, a.kind, a.name, hex(a.data)]).sort())
            .toEqual(c.assets.map((a) => [a.id, a.kind, a.name, hex(a.data)]).sort());
        expect(r.notes).toEqual({ missing: [], unused: [] });
        const again = await writePackage({ project: r.contents.project, assets: r.contents.assets, extras: r.contents.extras }, { created: CREATED });
        expect(hex(again)).toBe(hex(pkg));
    });

    it('keeps entries under definitions/ and teaching/ unchanged, written back as they came (A+.8)', async () => {
        const extras = [
            { path: 'definitions/rhythm/warm-up.json', kind: 'definition' as const, data: bytes('{"anything": [1, 2, 3]}') },
            { path: 'teaching/marks.v9', kind: 'teaching' as const, data: blob(9, 333) },
        ];
        const pkg = await writePackage({ ...contents(), extras }, { created: CREATED });
        const r = await readPackage(pkg);
        expect(r.ok).toBe(true);
        if (r.ok === false) return;
        expect(r.contents.extras.map((x) => [x.path, x.kind, hex(x.data)])).toEqual(extras.map((x) => [x.path, x.kind, hex(x.data)]));
        const again = await writePackage(r.contents, { created: CREATED });
        expect(hex(again)).toBe(hex(pkg));
    });

    it('is never written with bytes that do not match their name', async () => {
        const c = contents();
        c.assets[1] = { ...c.assets[1], data: blob(99, 20_000) };
        await expect(writePackage(c, { created: CREATED })).rejects.toThrow(/do not match their name/);
    });

    it('writes an asset given twice once', async () => {
        const c = contents();
        c.assets.push({ ...c.assets[0] });
        const files = await filesOf(await writePackage(c, { created: CREATED }));
        expect(files.filter((f) => f.path.startsWith('assets/'))).toHaveLength(3);
    });

    it('reports an asset its project lists but it does not hold, and leaves out one the project does not use', async () => {
        const c = contents();
        const stray = blob(7, 100);
        const pkg = await writePackage({ ...c, assets: [c.assets[0], c.assets[1], { id: `sha256:${hex(stray)}`, kind: 'image', data: stray }] }, { created: CREATED });
        const r = await readPackage(pkg);
        expect(r.ok).toBe(true);
        if (r.ok === false) return;
        expect(r.notes.missing).toEqual([{ id: c.assets[2].id, kind: 'audio', name: 'song-backing.wav' }]);
        expect(r.notes.unused.map((e) => e.sha256)).toEqual([hex(stray)]);
        expect(r.contents.assets.map((a) => a.id).sort()).toEqual([c.assets[0].id, c.assets[1].id].sort());
    });

    it('tells how far its checks have got, and stops when asked', async () => {
        const pkg = await writePackage(contents(), { created: CREATED });
        const seen: string[] = [];
        expect((await readPackage(pkg, { onProgress: (d, t) => seen.push(`${d}/${t}`) })).ok).toBe(true);
        expect(seen).toEqual(['1/4', '2/4', '3/4', '4/4']);
        const stop = new AbortController();
        stop.abort();
        const r = await readPackage(pkg, { signal: stop.signal });
        expect(r.ok === false && r.problem.code).toBe('package.cancelled');
    });

    it('with a pause, lets the page answer after each entry and within a long hash, and a Cancel stops the checks there (KD89)', async () => {
        const extras = [{ path: 'definitions/big.bin', kind: 'definition' as const, data: blob(5, 3 * 1_048_576) }];
        const pkg = await writePackage({ ...contents(), extras }, { created: CREATED });
        const told: string[] = [];
        let pauses = 0;
        const plain = { subtle: null };
        const r = await readPackage(pkg, { hashing: plain, pause: async () => { pauses++; }, onProgress: (d, t) => told.push(`${d}/${t}`) });
        expect(r.ok).toBe(true);
        expect(told).toEqual(['1/5', '2/5', '3/5', '4/5', '5/5']);
        expect(pauses, 'after each of the five entries, and twice within the 3 MiB one').toBe(5 + 2);
        // Entries in path order: three assets, then definitions/big.bin. Cancel is pressed at the first pause within
        // its hash, and the checks stop there: it is never told as checked.
        const stop = new AbortController();
        told.length = 0;
        let n = 0;
        const stopped = await readPackage(pkg, {
            hashing: plain, signal: stop.signal, onProgress: (d, t) => told.push(`${d}/${t}`),
            pause: async () => { if (++n === 4) stop.abort(); },
        });
        expect(stopped.ok === false && stopped.problem.code).toBe('package.cancelled');
        expect(told).toEqual(['1/5', '2/5', '3/5']);
        expect(n, 'stopped at the pause where Cancel was pressed').toBe(4);
    });
});

describe('a package is refused, whole, naming the entry at fault (A+.3)', () => {
    it('when an asset has been changed: its SHA-256 no longer matches', async () => {
        const c = contents();
        const files = await filesOf(await writePackage(c, { created: CREATED }));
        const path = `assets/${c.assets[1].id.slice(7)}`;
        const changed = files.map((f) => (f.path === path ? { path, data: (() => { const d = new Uint8Array(f.data); d[100] ^= 0xff; return d; })() } : f));
        const p = await refusal(writeZip(changed));
        expect(p).toMatchObject({ code: 'package.changed', entry: path });
        expect(p.message, 'named as a person knows it, then by a short path').toBe(`"song-full.wav" (${path.slice(0, 15)}…) has been changed or damaged: its contents do not match the manifest.`);
    });

    it('when a byte of the ZIP has been changed: its CRC-32 no longer matches', async () => {
        const pkg = new Uint8Array(await writePackage(contents(), { created: CREATED }));
        pkg[200] ^= 0xff;
        const p = await refusal(pkg);
        expect(p.code).toBe('package.changed');
        expect(p.entry).toMatch(/^assets\//);
        expect(p.message, 'the file it was, from the manifest').toMatch(/^"(a4p-4x4\.pdf|song-full\.wav|song-backing\.wav)" \(assets\/[0-9a-f]{8}…\) has been changed or damaged/);
    });

    it('when a file the manifest lists is missing', async () => {
        const c = contents();
        const path = `assets/${c.assets[0].id.slice(7)}`;
        const files = (await filesOf(await writePackage(c, { created: CREATED }))).filter((f) => f.path !== path);
        expect(await refusal(writeZip(files))).toMatchObject({ code: 'package.missing', entry: path });
    });

    it('when it holds a file the manifest does not list', async () => {
        const files = await filesOf(await writePackage(contents(), { created: CREATED }));
        const extra = blob(5, 64);
        expect(await refusal(writeZip([...files, { path: `assets/${hex(extra)}`, data: extra }])))
            .toMatchObject({ code: 'package.unlisted', entry: `assets/${hex(extra)}` });
    });

    it('when a path is outside the allowed places: a stray file, a way out, an absolute path, a backslash, a bad asset name', async () => {
        const files = await filesOf(await writePackage(contents(), { created: CREATED }));
        for (const path of ['readme.txt', 'definitions/../project.json', 'definitions/./x', '/etc/passwd', 'definitions\\x', 'assets/ABC', 'teaching/', 'definitions//x']) {
            const entry = { path, data: bytes('x') };
            const p = await refusal(writeZip([...files, entry]));
            expect(p, path).toMatchObject({ code: 'package.bad-path', entry: path });
        }
    });

    it('when two entries share a name, ignoring case', async () => {
        const extras = [
            { path: 'teaching/a.json', kind: 'teaching' as const, data: bytes('1') },
            { path: 'teaching/b.json', kind: 'teaching' as const, data: bytes('2') },
        ];
        const pkg = renameInZip(await writePackage({ ...contents(), extras }, { created: CREATED }), 'teaching/b.json', 'teaching/A.json');
        expect(await refusal(pkg)).toMatchObject({ code: 'package.duplicate', entry: 'teaching/A.json' });
    });

    it('when the manifest lists an entry twice', async () => {
        const files = await filesOf(await writePackage(contents(), { created: CREATED }));
        const twice = withManifest(files, (m) => { m.entries.splice(1, 0, { ...m.entries[1] }); });
        expect(await refusal(writeZip(twice))).toMatchObject({ code: 'package.duplicate' });
    });

    it('when its manifest is missing, not JSON, or breaks its rules', async () => {
        const files = await filesOf(await writePackage(contents(), { created: CREATED }));
        expect(await refusal(writeZip(files.filter((f) => f.path !== 'manifest.json')))).toMatchObject({ code: 'package.bad-manifest', entry: 'manifest.json' });
        const notJson = files.map((f) => (f.path === 'manifest.json' ? { path: f.path, data: bytes('{ not json') } : f));
        expect(await refusal(writeZip(notJson))).toMatchObject({ code: 'package.bad-manifest', entry: 'manifest.json' });
        for (const edit of [
            (m: any) => { delete m.package; },
            (m: any) => { m.app = 'Something Else'; },
            (m: any) => { m.entries[0].sha256 = 'nothex'; },
            (m: any) => { m.entries[0].kind = 'video'; },
            (m: any) => { m.entries.reverse(); },
            (m: any) => { m.entries.push({ path: 'manifest.json', kind: 'project', size: 1, sha256: '0'.repeat(64) }); },
            (m: any) => { m.projectFormat = '0.2.0'; },
            (m: any) => { const e = m.entries.find((x: any) => x.kind === 'pdf'); e.kind = 'project'; },
        ]) {
            expect((await refusal(writeZip(withManifest(files, edit)))).code).toBe('package.bad-manifest');
        }
    });

    it('when it was made by a newer See Song', async () => {
        const files = await filesOf(await writePackage(contents(), { created: CREATED }));
        const p = await refusal(writeZip(withManifest(files, (m) => { m.package.format = PACKAGE_FORMAT + 1; })));
        expect(p).toMatchObject({ code: 'package.newer', entry: 'manifest.json' });
        expect(p.message).toMatch(/newer version of See Song/);
    });

    it('when an asset is not what the project says it is: another kind, or another size', async () => {
        const c = contents();
        const files = await filesOf(await writePackage(c, { created: CREATED }));
        const pdf = `assets/${c.assets[0].id.slice(7)}`;
        expect(await refusal(writeZip(withManifest(files, (m) => { m.entries.find((e: any) => e.path === pdf).kind = 'image'; }))))
            .toMatchObject({ code: 'package.mismatch', entry: pdf });
        const raw = JSON.parse(dec.decode(c.project));
        raw.assets[0].bytes += 1;   // the project says the board is a byte longer than the package holds
        const pkg = await writePackage({ ...c, project: bytes(JSON.stringify(raw)) }, { created: CREATED });
        expect(await refusal(pkg)).toMatchObject({ code: 'package.mismatch' });
    });

    it('when it is not a ZIP at all, or a compressed one', async () => {
        expect((await refusal(bytes('{"app": "See Song"}'))).code).toBe('package.not-zip');
        const z = new JSZip();
        z.file('manifest.json', '{}');
        expect(await refusal(await z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }))).toMatchObject({ code: 'package.not-zip', entry: 'manifest.json' });
    });
});

describe('the limits are explicit: at the limit it opens, one byte over it is refused (A+.5)', () => {
    it('the file', async () => {
        const pkg = await writePackage(contents(), { created: CREATED });
        expect((await readPackage(pkg, { limits: { fileBytes: pkg.length } })).ok).toBe(true);
        const p = await refusal(pkg, { fileBytes: pkg.length - 1 });
        expect(p.code).toBe('package.too-large');
        expect(PACKAGE_LIMITS.fileBytes).toBe(256 * 1024 * 1024);
    });

    it('the number of entries', async () => {
        const pkg = await writePackage(contents(), { created: CREATED });   // three assets, the project and the manifest
        expect((await readPackage(pkg, { limits: { entries: 5 } })).ok).toBe(true);
        expect((await refusal(pkg, { entries: 4 })).code).toBe('package.too-large');
        expect(PACKAGE_LIMITS.entries).toBe(4096);
    });

    it('the manifest', async () => {
        const pkg = await writePackage(contents(), { created: CREATED });
        const size = (await filesOf(pkg)).find((f) => f.path === 'manifest.json')!.data.length;
        expect((await readPackage(pkg, { limits: { manifestBytes: size } })).ok).toBe(true);
        expect(await refusal(pkg, { manifestBytes: size - 1 })).toMatchObject({ code: 'package.bad-manifest', entry: 'manifest.json' });
        expect(PACKAGE_LIMITS.manifestBytes).toBe(1024 * 1024);
        // Its size said to a tenth of a megabyte, rounded up, and the limit rounded down (KD84): one over is never said as no more.
        const big = (await filesOf(pkg)).map((f) => (f.path === 'manifest.json' ? { path: f.path, data: bytes(`{"padding":"${'a'.repeat(1_048_576)}"}`) } : f));
        expect((await refusal(writeZip(big))).message).toBe('Its manifest is 1.1 MB; it may be at most 1 MB.');
    });

    it('a path', async () => {
        const path = `teaching/${'a'.repeat(95)}/${'b'.repeat(95)}`;   // 200 bytes
        expect(path.length).toBe(PACKAGE_LIMITS.pathBytes);
        const pkg = await writePackage({ ...contents(), extras: [{ path, kind: 'teaching', data: bytes('x') }] }, { created: CREATED });
        expect((await readPackage(pkg)).ok).toBe(true);
        expect(await refusal(pkg, { pathBytes: 199 })).toMatchObject({ code: 'package.bad-path', entry: path });
    });
});

describe('a package its readers would refuse is not written: it could not be opened again (KD84)', () => {
    /** What writePackage threw, or what it gave when it threw nothing. */
    const outcome = (c: PackageContents, limits: Partial<PackageLimits>) => writePackage(c, { created: CREATED, limits }).catch((e: unknown) => e);

    it('the size of a ZIP is known before it is made', () => {
        const sets: ZipInput[][] = [
            [],
            [{ path: 'a', data: new Uint8Array(0) }],
            [{ path: 'project.json', data: bytes('{"version":"0.2.1"}') }, { path: `assets/${'f'.repeat(64)}`, data: blob(4, 12_345) }, { path: 'manifest.json', data: bytes('{}') }],
        ];
        for (const files of sets) expect(zipSize(files)).toBe(writeZip(files).length);
    });

    it('the file: at the limit it is written; one byte over, PackageTooLarge says how large it would be', async () => {
        const pkg = await writePackage(contents(), { created: CREATED });
        expect(await outcome(contents(), { fileBytes: pkg.length })).toEqual(pkg);
        const err = await outcome(contents(), { fileBytes: pkg.length - 1 });
        expect(err).toBeInstanceOf(PackageTooLarge);
        expect(err).toMatchObject({ limit: 'fileBytes', size: pkg.length, most: pkg.length - 1 });
    });

    it('the number of files, the manifest and a path, each as a reader would refuse it', async () => {
        const pkg = await writePackage(contents(), { created: CREATED });   // three assets, the project and the manifest
        expect(await outcome(contents(), { entries: 5 })).toEqual(pkg);
        expect(await outcome(contents(), { entries: 4 })).toMatchObject({ limit: 'entries', size: 5, most: 4 });
        const manifest = (await filesOf(pkg)).find((f) => f.path === 'manifest.json')!.data.length;
        expect(await outcome(contents(), { manifestBytes: manifest })).toEqual(pkg);
        expect(await outcome(contents(), { manifestBytes: manifest - 1 })).toMatchObject({ limit: 'manifestBytes', size: manifest, most: manifest - 1 });
        const path = `teaching/${'a'.repeat(95)}/${'b'.repeat(95)}`;   // 200 bytes
        const extras = [{ path, kind: 'teaching' as const, data: bytes('x') }];
        expect(await outcome({ ...contents(), extras }, { pathBytes: 200 })).toBeInstanceOf(Uint8Array);
        await expect(writePackage({ ...contents(), extras }, { created: CREATED, limits: { pathBytes: 199 } }))
            .rejects.toThrow(`${path} cannot go in a package: its path is longer than 199 bytes.`);
    });

    it('is refused before any asset is hashed', async () => {
        // Bytes that do not match their name are found only by hashing them: a package too large is refused first.
        const c = contents();
        const wrong = { ...c, assets: [{ ...c.assets[0], data: blob(9, PDF.length) }, ...c.assets.slice(1)] };
        await expect(writePackage(wrong, { created: CREATED })).rejects.toThrow(/do not match their name/);
        expect(await outcome(wrong, { fileBytes: 1000 })).toBeInstanceOf(PackageTooLarge);
    });

    it('sizes are said to a tenth of a megabyte, a size rounded up and a limit down, so one over is never said as no more', async () => {
        expect(new PackageTooLarge('fileBytes', 1_048_577, 1_048_576).phrase).toBe('would make a file of 1.1 MB, more than the 1 MB a package may be');
        expect(new PackageTooLarge('fileBytes', 1_048_577, 1_048_576).message)
            .toBe('The project with its board and songs would make a file of 1.1 MB, more than the 1 MB a package may be, so See Song could not open it again.');
        expect(new PackageTooLarge('fileBytes', 300 * 1_048_576 + 1, PACKAGE_LIMITS.fileBytes).phrase)
            .toBe('would make a file of 300.1 MB, more than the 256 MB a package may be');
        expect(new PackageTooLarge('entries', 4097, 4096).phrase).toBe('would make a package of 4097 files, more than the 4096 a package may hold');
        expect(new PackageTooLarge('manifestBytes', 1_048_577, 1_048_576).phrase)
            .toBe('would make a package whose manifest is 1.1 MB, more than the 1 MB a manifest may be');
        expect(fileSizeProblem(PACKAGE_LIMITS.fileBytes)).toBeNull();
        expect(fileSizeProblem(PACKAGE_LIMITS.fileBytes + 1)).toBe('It is 256.1 MB; a package may be at most 256 MB.');
        expect(fileSizeProblem(1_572_864, { fileBytes: 1_100_000 })).toBe('It is 1.5 MB; a package may be at most 1 MB.');
        // Reading says the same.
        const pkg = await writePackage(contents(), { created: CREATED });
        expect((await refusal(pkg, { fileBytes: pkg.length - 1 })).message).toBe(fileSizeProblem(pkg.length, { fileBytes: pkg.length - 1 }));
    });
});

describe('a chosen file is known by what it holds, not its name (A+.6)', () => {
    it('a package, a JSON project (with a byte order mark or white space first), or neither', async () => {
        expect(sniffProjectFile(await writePackage(contents(), { created: CREATED }))).toBe('package');
        expect(sniffProjectFile(bytes('{"app":"See Song"}'))).toBe('json');
        expect(sniffProjectFile(new Uint8Array([0xef, 0xbb, 0xbf, 0x20, 0x0a, 0x7b]))).toBe('json');
        expect(sniffProjectFile(bytes('\r\n\t {'))).toBe('json');
        expect(sniffProjectFile(bytes('%PDF-1.7'))).toBe('unknown');
        expect(sniffProjectFile(bytes('[1, 2]'))).toBe('unknown');
        expect(sniffProjectFile(new Uint8Array(0))).toBe('unknown');
    });
});
