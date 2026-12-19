// A package (`.seesong`, docs/project-format.md section 7): one file holding a project and everything it was made
// from, so a finished project moves to another computer and opens with nothing else.
//
// Inside a ZIP of stored entries (./zip.ts):
//   manifest.json       what the package holds: every other entry's path, kind, size and SHA-256
//   project.json        the project, byte for byte what Save project writes
//   assets/<64 hex>     the original bytes of one board PDF, board image or song, named by their SHA-256
//   definitions/…       reserved; kept as they came and written back unchanged, never interpreted
//   teaching/…          reserved, likewise
//
// Reading refuses the whole package, naming the entry at fault, if anything is out of place: a path outside those
// patterns, two entries with one name, a file the manifest does not list or one it lists that is missing, a size or
// SHA-256 that does not match, an asset whose kind or size differs from the project's own record of it, a newer
// package format. Nothing is loaded until every entry has passed. The project itself is then loaded as any project
// file is (./load.ts), and it is checked there.
//
// Pure: bytes in, bytes out. Nothing here touches the page, a file or the network.

import { sha256Hex, type HashOptions } from '../assets/sha256';
import { ACCEPTED_APP_NAMES, APP_NAME, type AssetId, type AssetKind } from './model';
import { looksLikeZip, readZip, writeZip, zipSize, type ZipInput } from './zip';

/** The package format this build reads and writes. A larger one is refused: it needs a newer See Song. */
export const PACKAGE_FORMAT = 1;
export const PACKAGE_EXTENSION = '.seesong';

export interface PackageLimits {
    /** The package file, in bytes, checked before anything in it is read. */
    fileBytes: number;
    /** Files in the ZIP, `manifest.json` included. */
    entries: number;
    /** `manifest.json`, in bytes. */
    manifestBytes: number;
    /** A path, in bytes. */
    pathBytes: number;
}

/** docs/project-format.md section 7.6. One byte over a limit is refused; at the limit is accepted. */
export const PACKAGE_LIMITS: Readonly<PackageLimits> = {
    fileBytes: 268_435_456,     // 256 MiB
    entries: 4096,
    manifestBytes: 1_048_576,   // 1 MiB
    pathBytes: 200,
};

/** The longest segment of a path under `definitions/` or `teaching/`, in bytes. */
const SEGMENT_BYTES = 100;

export type EntryKind = 'project' | AssetKind | 'definition' | 'teaching';
export type ExtraKind = 'definition' | 'teaching';

export interface ManifestEntry {
    path: string;
    kind: EntryKind;
    size: number;
    /** 64 lowercase hex digits. */
    sha256: string;
    /** The file's name when it was added: a hint for anyone who unzips the package. */
    name?: string;
}

export interface Manifest {
    package: { format: number; created: string };
    app: string;
    /** A copy of `project.json`'s `version`. */
    projectFormat: string;
    /** Every entry but `manifest.json`, sorted by path. */
    entries: ManifestEntry[];
}

/** One original: a board PDF, a board image or a song, exactly as it was added. */
export interface PackageAsset {
    id: AssetId;
    kind: AssetKind;
    data: Uint8Array;
    name?: string;
}

/** An entry under `definitions/` or `teaching/`: kept as it came and written back unchanged, never interpreted. */
export interface PackageExtra {
    path: string;
    kind: ExtraKind;
    data: Uint8Array;
}

export interface PackageContents {
    /** `project.json`'s bytes: what Save project writes. */
    project: Uint8Array;
    assets: PackageAsset[];
    extras: PackageExtra[];
}

export type PackageProblemCode =
    | 'package.too-large'      // over the file limit
    | 'package.not-zip'        // not a ZIP, or not one a package can be
    | 'package.newer'          // made by a newer See Song
    | 'package.bad-manifest'   // no manifest, or one that breaks its rules
    | 'package.bad-path'       // a path outside the allowed patterns
    | 'package.duplicate'      // two entries with one name
    | 'package.unlisted'       // a file the manifest does not list
    | 'package.missing'        // a file the manifest lists that is not there
    | 'package.changed'        // an entry whose size or SHA-256 does not match the manifest
    | 'package.mismatch'       // an asset whose kind or size differs from the project's record of it
    | 'package.cancelled';     // stopped while it was being checked

export interface PackageProblem {
    code: PackageProblemCode;
    /** The entry at fault, when there is one. */
    entry?: string;
    /** What is wrong, as a sentence for the person opening it. */
    message: string;
}

export interface PackageNotes {
    /** Assets the project lists that the package does not hold: the project still opens, as a JSON file would. */
    missing: { id: AssetId; kind: string; name?: string }[];
    /** Package assets the project does not use: left out. */
    unused: ManifestEntry[];
}

export type PackageRead =
    | { ok: true; manifest: Manifest; contents: PackageContents; notes: PackageNotes }
    | { ok: false; problem: PackageProblem };

export interface ReadOptions {
    limits?: Partial<PackageLimits>;
    hashing?: HashOptions;
    /** Told after each entry's SHA-256 has been checked. */
    onProgress?: (done: number, total: number) => void;
    /** Stops the checks: between entries, and between the pieces of a long hash when there is a `pause`. */
    signal?: AbortSignal;
    /**
     * Awaited after each entry is checked, and between the pieces of a long plain hash, so the page can draw the
     * progress and answer a Cancel while a package is checked. The app passes a yield to the page; with none, the
     * checks run without a break.
     */
    pause?: () => Promise<void>;
}

// --- Telling what a file is ---

export type ProjectFileKind = 'package' | 'json' | 'unknown';

/**
 * What a chosen file is, from its first bytes: a package (a ZIP), a JSON project (optional byte order mark and white
 * space, then `{`), or neither. The name and extension are never consulted, so a package renamed `.json` still opens.
 */
export function sniffProjectFile(head: Uint8Array): ProjectFileKind {
    if (looksLikeZip(head)) return 'package';
    let i = head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
    while (i < head.length && (head[i] === 0x20 || head[i] === 0x09 || head[i] === 0x0a || head[i] === 0x0d)) i++;
    return i < head.length && head[i] === 0x7b ? 'json' : 'unknown';
}

// --- Paths ---

const HEX64 = /^[0-9a-f]{64}$/;
const SEGMENT = /^[A-Za-z0-9._-]+$/;

/** The kind an entry at this path must be, or a reason the path is not allowed. */
function kindOfPath(path: string, limits: PackageLimits): { kinds: readonly EntryKind[] } | { bad: string } {
    if (path.length > limits.pathBytes) return { bad: `its path is longer than ${limits.pathBytes} bytes` };
    if (path === 'project.json') return { kinds: ['project'] };
    if (path.startsWith('assets/')) {
        return HEX64.test(path.slice(7)) ? { kinds: ['pdf', 'image', 'audio'] } : { bad: 'an asset must be named by its SHA-256' };
    }
    for (const [top, kind] of [['definitions/', 'definition'], ['teaching/', 'teaching']] as const) {
        if (!path.startsWith(top)) continue;
        const segments = path.slice(top.length).split('/');
        for (const s of segments) {
            if (s === '' || s === '.' || s === '..' || !SEGMENT.test(s)) return { bad: 'its path has a part that is empty, a dot, or holds other than letters, digits, dots, underscores and hyphens' };
            if (s.length > SEGMENT_BYTES) return { bad: `a part of its path is longer than ${SEGMENT_BYTES} bytes` };
        }
        return { kinds: [kind] };
    }
    return { bad: 'a package holds only manifest.json, project.json, assets/, definitions/ and teaching/' };
}

/** True when a path may hold an entry of this extra kind (for writing). */
export function extraPathProblem(path: string, kind: ExtraKind, limits: PackageLimits = PACKAGE_LIMITS): string | null {
    const k = kindOfPath(path, limits);
    if ('bad' in k) return k.bad;
    return k.kinds.includes(kind) ? null : `it is not a ${kind} path`;
}

// --- Sizes ---

/**
 * A size in megabytes (MiB), to one decimal place. A size is rounded up and a limit down, so a size over a limit never
 * reads as no more than it ("It is 1.1 MB; a package may be at most 1 MB", never "1 MB ... at most 1 MB").
 */
function megabytes(n: number, round: 'up' | 'down'): string {
    const tenths = (n * 10) / 1_048_576;   // exact: a power of two divides
    return `${(round === 'up' ? Math.ceil(tenths) : Math.floor(tenths)) / 10} MB`;
}

/** Why a package of this many bytes is refused before anything in it is read, or null when its size is allowed. */
export function fileSizeProblem(bytes: number, limits: Partial<PackageLimits> = {}): string | null {
    const most = limits.fileBytes ?? PACKAGE_LIMITS.fileBytes;
    return bytes > most ? `It is ${megabytes(bytes, 'up')}; a package may be at most ${megabytes(most, 'down')}.` : null;
}

/**
 * Thrown by `writePackage` for a package that would break a limit every reader holds a package to (section 7.6): See
 * Song could not open it again, so it is not written.
 */
export class PackageTooLarge extends Error {
    /** The limit it would break. */
    readonly limit: 'fileBytes' | 'entries' | 'manifestBytes';
    /** What the package would be: bytes, or for `entries` files. */
    readonly size: number;
    /** The most a package may be. */
    readonly most: number;
    /** What the package would be, as words that follow "The project with its board and songs". */
    readonly phrase: string;

    constructor(limit: PackageTooLarge['limit'], size: number, most: number) {
        const phrase = limit === 'entries'
            ? `would make a package of ${size} files, more than the ${most} a package may hold`
            : limit === 'manifestBytes'
                ? `would make a package whose manifest is ${megabytes(size, 'up')}, more than the ${megabytes(most, 'down')} a manifest may be`
                : `would make a file of ${megabytes(size, 'up')}, more than the ${megabytes(most, 'down')} a package may be`;
        super(`The project with its board and songs ${phrase}, so See Song could not open it again.`);
        this.name = 'PackageTooLarge';
        this.limit = limit;
        this.size = size;
        this.most = most;
        this.phrase = phrase;
    }
}

// --- Writing ---

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8');

function projectVersionOf(project: Uint8Array): string | null {
    try {
        const raw = JSON.parse(decoder.decode(project)) as { version?: unknown };
        return typeof raw?.version === 'string' ? raw.version : null;
    } catch {
        return null;
    }
}

function compareText(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A package of these contents. Each asset is hashed again, so a package can never carry bytes that do not match their
 * name; an asset given twice is written once. Entries are sorted by path and dated alike, so the same contents written
 * at the same `created` give the same bytes. A package that would break one of `limits` (by default the format's,
 * section 7.6) is not written: `PackageTooLarge` says which, and its size is known before any asset is hashed.
 */
export async function writePackage(
    contents: PackageContents,
    opts: { created: string; hashing?: HashOptions; limits?: Partial<PackageLimits> },
): Promise<Uint8Array> {
    const limits: PackageLimits = { ...PACKAGE_LIMITS, ...opts.limits };
    const projectFormat = projectVersionOf(contents.project);
    if (projectFormat === null) throw new Error('project.json is not a project file: it has no version.');

    const files: ZipInput[] = [{ path: 'project.json', data: contents.project }];
    const entries: ManifestEntry[] = [
        { path: 'project.json', kind: 'project', size: contents.project.length, sha256: await sha256Hex(contents.project, opts.hashing) },
    ];
    // An asset is listed under the SHA-256 its id gives, and its bytes are checked against it once the package is
    // known to be within the limits.
    const held = new Map<string, PackageAsset>();
    for (const a of contents.assets) {
        const hex = a.id.startsWith('sha256:') ? a.id.slice(7) : '';
        if (!HEX64.test(hex)) throw new Error(`${a.id} is not an asset id.`);
        if (held.has(hex)) continue;
        held.set(hex, a);
        const path = `assets/${hex}`;
        files.push({ path, data: a.data });
        entries.push({ path, kind: a.kind, size: a.data.length, sha256: hex, ...(a.name !== undefined ? { name: a.name } : {}) });
    }
    const paths = new Set(files.map((f) => f.path.toLowerCase()));
    for (const x of contents.extras) {
        const bad = extraPathProblem(x.path, x.kind, limits);
        if (bad) throw new Error(`${x.path} cannot go in a package: ${bad}.`);
        if (paths.has(x.path.toLowerCase())) throw new Error(`Two entries are called ${x.path}.`);
        paths.add(x.path.toLowerCase());
        files.push({ path: x.path, data: x.data });
        entries.push({ path: x.path, kind: x.kind, size: x.data.length, sha256: await sha256Hex(x.data, opts.hashing) });
    }
    entries.sort((a, b) => compareText(a.path, b.path));

    const manifest: Manifest = {
        package: { format: PACKAGE_FORMAT, created: opts.created },
        app: APP_NAME,
        projectFormat,
        entries,
    };
    const manifestData = encoder.encode(JSON.stringify(manifest, null, 2) + '\n');
    files.push({ path: 'manifest.json', data: manifestData });

    // A package its readers would refuse is not written (a path too long was refused above).
    if (files.length > limits.entries) throw new PackageTooLarge('entries', files.length, limits.entries);
    if (manifestData.length > limits.manifestBytes) throw new PackageTooLarge('manifestBytes', manifestData.length, limits.manifestBytes);
    const size = zipSize(files);
    if (size > limits.fileBytes) throw new PackageTooLarge('fileBytes', size, limits.fileBytes);

    for (const [hex, a] of held) {
        if ((await sha256Hex(a.data, opts.hashing)) !== hex) {
            throw new Error(`The bytes held for ${a.name ?? a.id} do not match their name, so they were not packaged.`);
        }
    }
    return writeZip(files);
}

// --- Reading ---

const refuse = (code: PackageProblemCode, message: string, entry?: string): PackageRead =>
    ({ ok: false, problem: entry === undefined ? { code, message } : { code, entry, message } });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const KINDS: readonly EntryKind[] = ['project', 'pdf', 'image', 'audio', 'definition', 'teaching'];

/** An entry as a person can tell it: the name its file had when it was added, if the manifest gives one, and a short path. */
function shown(path: string, name?: string): string {
    const short = path.startsWith('assets/') ? `${path.slice(0, 15)}…` : path;
    return name ? `"${name}" (${short})` : short;
}

/** The name the manifest gives an entry, read loosely: for a message about a package already refused. */
function nameInManifest(bytes: Uint8Array, path: string, limits: PackageLimits): string | undefined {
    try {
        const zip = readZip(bytes, { entries: limits.entries }, { checkCrc: false });
        if (zip.ok === false) return undefined;
        const manifest = zip.entries.find((e) => e.path === 'manifest.json');
        if (!manifest || manifest.data.length > limits.manifestBytes) return undefined;
        const raw = JSON.parse(decoder.decode(manifest.data)) as { entries?: { path?: unknown; name?: unknown }[] };
        const entry = Array.isArray(raw.entries) ? raw.entries.find((e) => e?.path === path) : undefined;
        return typeof entry?.name === 'string' ? entry.name : undefined;
    } catch {
        return undefined;
    }
}

/** The manifest, or what is wrong with it. Its entries' paths are checked against the ZIP later. */
function readManifest(raw: unknown, limits: PackageLimits): { manifest: Manifest } | { problem: PackageProblem } {
    const bad = (message: string) => ({ problem: { code: 'package.bad-manifest' as const, entry: 'manifest.json', message } });
    if (!isObject(raw)) return bad('Its manifest is not a JSON object.');
    const pkg = raw.package;
    if (!isObject(pkg) || typeof pkg.format !== 'number' || !Number.isInteger(pkg.format) || pkg.format < 1) {
        return bad('Its manifest does not give a package format.');
    }
    if (pkg.format > PACKAGE_FORMAT) {
        return { problem: { code: 'package.newer', entry: 'manifest.json', message: `It was made by a newer version of See Song (package format ${pkg.format}; this version reads format ${PACKAGE_FORMAT}). Open it in the latest See Song.` } };
    }
    if (typeof pkg.created !== 'string') return bad('Its manifest does not say when it was made.');
    if (typeof raw.app !== 'string' || !ACCEPTED_APP_NAMES.includes(raw.app)) return bad('Its manifest does not name See Song as the app that made it.');
    if (typeof raw.projectFormat !== 'string') return bad('Its manifest does not give the project\'s format.');
    if (!Array.isArray(raw.entries)) return bad('Its manifest does not list the entries.');
    if (raw.entries.length > limits.entries) return bad(`Its manifest lists ${raw.entries.length} entries; a package may hold at most ${limits.entries}.`);

    const entries: ManifestEntry[] = [];
    let previous = '';
    for (const e of raw.entries) {
        if (!isObject(e) || typeof e.path !== 'string') return bad('An entry in its manifest has no path.');
        const at = (m: string) => ({ problem: { code: 'package.bad-manifest' as const, entry: e.path as string, message: `${e.path} ${m}` } });
        if (typeof e.kind !== 'string' || !KINDS.includes(e.kind as EntryKind)) return at('has a kind the manifest does not allow.');
        if (typeof e.size !== 'number' || !Number.isSafeInteger(e.size) || e.size < 0) return at('has no size in the manifest.');
        if (typeof e.sha256 !== 'string' || !HEX64.test(e.sha256)) return at('has no SHA-256 in the manifest.');
        if (e.name !== undefined && (typeof e.name !== 'string' || e.name.length > 1000)) return at('has a name the manifest does not allow.');
        if (e.path === 'manifest.json') return at('is listed in itself.');
        if (entries.length > 0 && compareText(e.path, previous) <= 0) {
            return e.path.toLowerCase() === previous.toLowerCase()
                ? { problem: { code: 'package.duplicate' as const, entry: e.path, message: `The manifest lists ${e.path} twice.` } }
                : bad('Its manifest does not list the entries in order.');
        }
        previous = e.path;
        entries.push({ path: e.path, kind: e.kind as EntryKind, size: e.size, sha256: e.sha256, ...(typeof e.name === 'string' ? { name: e.name } : {}) });
    }
    return { manifest: { package: { format: pkg.format, created: pkg.created }, app: raw.app, projectFormat: raw.projectFormat, entries } };
}

/** The project's own records of its assets, read loosely: the loader checks the project properly afterwards. */
function projectRecords(raw: unknown): Map<string, { kind: string; bytes: number; name?: string }> {
    const out = new Map<string, { kind: string; bytes: number; name?: string }>();
    if (!isObject(raw) || !Array.isArray(raw.assets)) return out;
    for (const r of raw.assets) {
        if (!isObject(r) || typeof r.id !== 'string' || !r.id.startsWith('sha256:')) continue;
        out.set(r.id.slice(7), {
            kind: String(r.kind),
            bytes: typeof r.bytes === 'number' ? r.bytes : -1,
            ...(typeof r.name === 'string' ? { name: r.name } : {}),
        });
    }
    return out;
}

/**
 * The contents of a package, after every check in docs/project-format.md sections 7.5 and 7.7 (steps 1 to 4, and the
 * cross-check of step 6). Loading `project.json` is the caller's next step.
 */
export async function readPackage(bytes: Uint8Array, opts: ReadOptions = {}): Promise<PackageRead> {
    const limits: PackageLimits = { ...PACKAGE_LIMITS, ...opts.limits };

    // 1. The file's size, before anything in it is read.
    const tooLarge = fileSizeProblem(bytes.length, limits);
    if (tooLarge !== null) return refuse('package.too-large', tooLarge);

    // 2. The ZIP's own structure: stored entries, one name each, every record in place, every CRC-32 right.
    const zip = readZip(bytes, { entries: limits.entries });
    if (zip.ok === false) {
        const p = zip.problem;
        const code: PackageProblemCode = p.code === 'zip.duplicate' ? 'package.duplicate'
            : p.code === 'zip.too-many' ? 'package.too-large'
                : p.code === 'zip.damaged' && p.entry !== undefined ? 'package.changed'
                    : 'package.not-zip';
        if (code === 'package.changed' && p.entry !== undefined) {
            const name = nameInManifest(bytes, p.entry, limits);
            return refuse(code, `${shown(p.entry, name)} has been changed or damaged: its contents do not match the check stored with them.`, p.entry);
        }
        return refuse(code, p.message, p.entry);
    }
    const files = new Map(zip.entries.map((e) => [e.path, e.data]));

    // 3. The manifest.
    const manifestBytes = files.get('manifest.json');
    if (!manifestBytes) return refuse('package.bad-manifest', 'It has no manifest.json, so it is not a See Song package.', 'manifest.json');
    if (manifestBytes.length > limits.manifestBytes) {
        return refuse('package.bad-manifest', `Its manifest is ${megabytes(manifestBytes.length, 'up')}; it may be at most ${megabytes(limits.manifestBytes, 'down')}.`, 'manifest.json');
    }
    let rawManifest: unknown;
    try {
        rawManifest = JSON.parse(decoder.decode(manifestBytes));
    } catch {
        return refuse('package.bad-manifest', 'Its manifest is not valid JSON.', 'manifest.json');
    }
    const read = readManifest(rawManifest, limits);
    if ('problem' in read) return { ok: false, problem: read.problem };
    const manifest = read.manifest;

    // Every file in the ZIP is in an allowed place; the files are exactly the manifest's entries.
    for (const e of zip.entries) {
        if (e.path === 'manifest.json') continue;
        const k = kindOfPath(e.path, limits);
        if ('bad' in k) return refuse('package.bad-path', `${e.path} cannot be in a package: ${k.bad}.`, e.path);
    }
    const listed = new Set(manifest.entries.map((e) => e.path));
    for (const e of zip.entries) {
        if (e.path !== 'manifest.json' && !listed.has(e.path)) return refuse('package.unlisted', `${e.path} is in the package but not in its manifest.`, e.path);
    }
    for (const e of manifest.entries) {
        const k = kindOfPath(e.path, limits);
        if ('bad' in k) return refuse('package.bad-path', `${e.path} cannot be in a package: ${k.bad}.`, e.path);
        if (!k.kinds.includes(e.kind)) return refuse('package.bad-manifest', `${e.path} is listed as ${e.kind}, which it cannot be.`, e.path);
        if (e.path.startsWith('assets/') && e.path.slice(7) !== e.sha256) return refuse('package.bad-manifest', `${e.path} is not named by its SHA-256 in the manifest.`, e.path);
        if (!files.has(e.path)) return refuse('package.missing', `${e.path} is listed in its manifest but is not in the package.`, e.path);
    }
    if (!listed.has('project.json')) return refuse('package.missing', 'It has no project.json, so there is no project in it.', 'project.json');

    // 4. Every entry is intact: its size, then its SHA-256. With a pause, the page answers after each entry and within
    //    a long hash, and a Cancel stops the checks there.
    const cancelled = () => refuse('package.cancelled', 'It was stopped while it was being checked.');
    const pause = opts.pause;
    const hashing: HashOptions = pause === undefined ? { ...opts.hashing } : {
        ...opts.hashing,
        pause: async () => {
            await pause();
            if (opts.signal?.aborted) throw new Error('The checks were stopped.');
        },
    };
    const total = manifest.entries.length;
    let done = 0;
    for (const e of manifest.entries) {
        if (opts.signal?.aborted) return cancelled();
        const data = files.get(e.path)!;
        let intact: boolean;
        try {
            intact = data.length === e.size && (await sha256Hex(data, hashing)) === e.sha256;
        } catch (err) {
            if (opts.signal?.aborted) return cancelled();
            throw err;
        }
        if (!intact) {
            return refuse('package.changed', `${shown(e.path, e.name)} has been changed or damaged: its contents do not match the manifest.`, e.path);
        }
        opts.onProgress?.(++done, total);
        await pause?.();
    }
    if (opts.signal?.aborted) return cancelled();

    // The project inside says it is the format the manifest says.
    const project = files.get('project.json')!;
    let rawProject: unknown;
    try {
        rawProject = JSON.parse(decoder.decode(project));
    } catch {
        return refuse('package.changed', 'project.json is not valid JSON, so there is no project in it.', 'project.json');
    }
    if (!isObject(rawProject) || rawProject.version !== manifest.projectFormat) {
        return refuse('package.bad-manifest', 'The manifest and project.json disagree about the project\'s format.', 'project.json');
    }

    // 6. Cross-check against the project's own records of its assets.
    const records = projectRecords(rawProject);
    const assets: PackageAsset[] = [];
    const unused: ManifestEntry[] = [];
    const extras: PackageExtra[] = [];
    for (const e of manifest.entries) {
        if (e.kind === 'definition' || e.kind === 'teaching') {
            extras.push({ path: e.path, kind: e.kind, data: files.get(e.path)! });
            continue;
        }
        if (e.kind === 'project') continue;
        const rec = records.get(e.sha256);
        if (!rec) { unused.push(e); continue; }
        if (rec.kind !== e.kind || rec.bytes !== e.size) {
            return refuse('package.mismatch', `${e.path} does not match the project's own record of it (the project says a ${rec.kind} of ${rec.bytes} bytes; the package holds a ${e.kind} of ${e.size}).`, e.path);
        }
        const name = e.name ?? rec.name;
        assets.push({ id: `sha256:${e.sha256}`, kind: e.kind, data: files.get(e.path)!, ...(name !== undefined ? { name } : {}) });
    }
    const missing: PackageNotes['missing'] = [];
    for (const [hex, rec] of records) {
        if (!assets.some((a) => a.id === `sha256:${hex}`)) missing.push({ id: `sha256:${hex}`, kind: rec.kind, ...(rec.name !== undefined ? { name: rec.name } : {}) });
    }
    return { ok: true, manifest, contents: { project, assets, extras }, notes: { missing, unused } };
}
