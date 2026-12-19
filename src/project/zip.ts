// The ZIP container of a package (`.seesong`, docs/project-format.md section 7.2): files held exactly as they are,
// never compressed, written and read by the app itself.
//
// Why not JSZip, which the app already has? Reading a package has to refuse anything it cannot vouch for, and JSZip
// cannot say how an entry was compressed, and quietly keeps the later of two entries with one name. So the reader
// here walks the central directory itself, and accepts only what this writer makes: stored entries (method 0), no
// encryption, no data descriptors, no ZIP64, one disk. In such a file every size is a real size, so a package can
// never be a compression bomb, and each entry's bytes are a slice of the file. The writer is the reader's other half:
// entries sorted by path, one fixed date, no comments or extra fields, so one set of files always gives the same
// bytes. Unit tests check both against JSZip and against each other.
//
// Pure: bytes in, bytes out. Nothing here touches the page, a file or the network.

/** One file to put in a ZIP. */
export interface ZipInput {
    path: string;
    data: Uint8Array;
}

/** One file read from a ZIP: its name and its bytes (a view into the ZIP's own bytes, not a copy). */
export interface ZipEntry {
    path: string;
    data: Uint8Array;
}

export type ZipProblemCode =
    | 'zip.not-zip'       // no end-of-archive record: not a ZIP, or cut short
    | 'zip.damaged'       // a record is malformed, out of place or overlaps another, or its CRC-32 does not match
    | 'zip.unsupported'   // ZIP64, several disks, encryption or a data descriptor
    | 'zip.not-stored'    // an entry is compressed
    | 'zip.duplicate'     // two entries with one name, ignoring case
    | 'zip.too-many';     // more entries than the limit

export interface ZipProblem {
    code: ZipProblemCode;
    /** The entry at fault, when there is one. */
    entry?: string;
    message: string;
}

export type ZipRead = { ok: true; entries: ZipEntry[] } | { ok: false; problem: ZipProblem };

// --- CRC-32 (the ZIP polynomial, 0xEDB88320) ---

const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();

export function crc32(data: Uint8Array): number {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

// --- Records ---

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const END_SIG = 0x06054b50;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
/** 1 January 1980, 00:00:00, the earliest date a ZIP can hold: every entry carries it, so the bytes never depend on when they were written. */
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const DOS_TIME = 0;
/** What this writer says it needs to read an entry: version 1.0, stored. */
const VERSION = 10;

/** A name as the ZIP holds it: one byte per character. Only ASCII is ever written; the package's own rules refuse the rest. */
function nameBytes(path: string): Uint8Array {
    const out = new Uint8Array(path.length);
    for (let i = 0; i < path.length; i++) {
        const c = path.charCodeAt(i);
        if (c < 0x20 || c > 0x7e) throw new Error(`A ZIP name must be printable ASCII: ${JSON.stringify(path)}`);
        out[i] = c;
    }
    return out;
}

/** The bytes of a name, one character per byte (Latin-1), so nothing in it is lost or invented on the way to the checks. */
function nameOf(bytes: Uint8Array): string {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
}

/**
 * The size in bytes of the ZIP `writeZip` makes of these files, worked out without making it: for each file a local
 * record and a central one, each with its name, then the file's bytes, and one end record. A name is one byte a
 * character, as `nameBytes` writes it.
 */
export function zipSize(files: readonly ZipInput[]): number {
    return files.reduce((n, f) => n + LOCAL_SIZE + CENTRAL_SIZE + 2 * f.path.length + f.data.length, END_SIZE);
}

/**
 * A ZIP of these files, each stored as it is, in path order, with one fixed date. The same files always give the
 * same bytes. Paths must be unique, printable ASCII, and each file under 4 GiB (no ZIP64), as must the whole.
 */
export function writeZip(files: readonly ZipInput[]): Uint8Array {
    const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const seen = new Set<string>();
    const items = sorted.map((f) => {
        const key = f.path.toLowerCase();
        if (seen.has(key)) throw new Error(`Two files have the name ${JSON.stringify(f.path)}.`);
        seen.add(key);
        if (f.path.length > 0xffff) throw new Error('A ZIP name is at most 65,535 bytes.');
        if (f.data.length > 0xfffffffe) throw new Error(`${f.path} is too large for a ZIP without ZIP64.`);
        return { name: nameBytes(f.path), data: f.data, crc: crc32(f.data) };
    });
    if (items.length > 0xfffe) throw new Error('A ZIP without ZIP64 holds at most 65,534 files.');

    const total = zipSize(files);
    if (total > 0xfffffffe) throw new Error('The ZIP would be too large without ZIP64.');

    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    let at = 0;
    const offsets: number[] = [];
    for (const it of items) {
        offsets.push(at);
        view.setUint32(at, LOCAL_SIG, true);
        view.setUint16(at + 4, VERSION, true);
        view.setUint16(at + 6, 0, true);                // flags: none
        view.setUint16(at + 8, 0, true);                // method: stored
        view.setUint16(at + 10, DOS_TIME, true);
        view.setUint16(at + 12, DOS_DATE, true);
        view.setUint32(at + 14, it.crc, true);
        view.setUint32(at + 18, it.data.length, true);  // compressed size
        view.setUint32(at + 22, it.data.length, true);  // uncompressed size
        view.setUint16(at + 26, it.name.length, true);
        view.setUint16(at + 28, 0, true);               // extra field length
        out.set(it.name, at + LOCAL_SIZE);
        out.set(it.data, at + LOCAL_SIZE + it.name.length);
        at += LOCAL_SIZE + it.name.length + it.data.length;
    }
    const centralStart = at;
    items.forEach((it, i) => {
        view.setUint32(at, CENTRAL_SIG, true);
        view.setUint16(at + 4, VERSION, true);          // made by: MS-DOS, 1.0
        view.setUint16(at + 6, VERSION, true);          // needed to extract
        view.setUint16(at + 8, 0, true);
        view.setUint16(at + 10, 0, true);
        view.setUint16(at + 12, DOS_TIME, true);
        view.setUint16(at + 14, DOS_DATE, true);
        view.setUint32(at + 16, it.crc, true);
        view.setUint32(at + 20, it.data.length, true);
        view.setUint32(at + 24, it.data.length, true);
        view.setUint16(at + 28, it.name.length, true);
        view.setUint16(at + 30, 0, true);               // extra
        view.setUint16(at + 32, 0, true);               // comment
        view.setUint16(at + 34, 0, true);               // disk
        view.setUint16(at + 36, 0, true);               // internal attributes
        view.setUint32(at + 38, 0, true);               // external attributes
        view.setUint32(at + 42, offsets[i], true);
        out.set(it.name, at + CENTRAL_SIZE);
        at += CENTRAL_SIZE + it.name.length;
    });
    view.setUint32(at, END_SIG, true);
    view.setUint16(at + 4, 0, true);
    view.setUint16(at + 6, 0, true);
    view.setUint16(at + 8, items.length, true);
    view.setUint16(at + 10, items.length, true);
    view.setUint32(at + 12, at - centralStart, true);
    view.setUint32(at + 16, centralStart, true);
    view.setUint16(at + 20, 0, true);
    return out;
}

/** True when the bytes begin as a ZIP does (a local file header, or the end record of an empty ZIP). */
export function looksLikeZip(bytes: Uint8Array): boolean {
    if (bytes.length < 4) return false;
    const sig = (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 0;
    return sig === LOCAL_SIG || sig === END_SIG;
}

const problem = (code: ZipProblemCode, message: string, entry?: string): ZipRead =>
    ({ ok: false, problem: entry === undefined ? { code, message } : { code, entry, message } });

/**
 * The files in a ZIP, read strictly. Only what `writeZip` makes is accepted: one disk, no ZIP64, every entry stored,
 * unencrypted and without a data descriptor; every record where the central directory says, inside the file, not
 * overlapping another; every name once (ignoring case); every entry's CRC-32 right (unless `checkCrc` is false, for a
 * second look at a ZIP already refused, to say which file is damaged). Entries whose name ends in `/`
 * and that hold nothing are directories, and are left out. Anything else is refused with the entry at fault.
 */
export function readZip(bytes: Uint8Array, limits: { entries: number }, opts: { checkCrc?: boolean } = {}): ZipRead {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const n = bytes.length;
    if (n < END_SIZE) return problem('zip.not-zip', 'The file is too short to be a ZIP.');

    // The end record: the last one whose comment runs exactly to the end of the file.
    let end = -1;
    for (let at = n - END_SIZE; at >= Math.max(0, n - END_SIZE - 0xffff); at--) {
        if (view.getUint32(at, true) === END_SIG && at + END_SIZE + view.getUint16(at + 20, true) === n) { end = at; break; }
    }
    if (end < 0) return problem('zip.not-zip', 'The file has no end-of-archive record: it is not a ZIP, or it was cut short.');
    const disk = view.getUint16(end + 4, true), cdDisk = view.getUint16(end + 6, true);
    const onDisk = view.getUint16(end + 8, true), count = view.getUint16(end + 10, true);
    const cdSize = view.getUint32(end + 12, true), cdStart = view.getUint32(end + 16, true);
    if (count === 0xffff || cdSize === 0xffffffff || cdStart === 0xffffffff) {
        return problem('zip.unsupported', 'The ZIP uses ZIP64, which a package never does.');
    }
    if (disk !== 0 || cdDisk !== 0 || onDisk !== count) return problem('zip.unsupported', 'The ZIP is split over several disks.');
    if (count > limits.entries) return problem('zip.too-many', `The ZIP holds ${count} files; a package may hold at most ${limits.entries}.`);
    if (cdStart + cdSize !== end) return problem('zip.damaged', 'The ZIP\'s central directory is not where its end record says.');

    const entries: ZipEntry[] = [];
    const names = new Set<string>();
    const spans: [number, number, string][] = [];
    let at = cdStart;
    for (let i = 0; i < count; i++) {
        if (at + CENTRAL_SIZE > end || view.getUint32(at, true) !== CENTRAL_SIG) {
            return problem('zip.damaged', `The ZIP's central directory is damaged at its record ${i + 1}.`);
        }
        const flags = view.getUint16(at + 8, true);
        const method = view.getUint16(at + 10, true);
        const crc = view.getUint32(at + 16, true);
        const packed = view.getUint32(at + 20, true), size = view.getUint32(at + 24, true);
        const nameLen = view.getUint16(at + 28, true), extraLen = view.getUint16(at + 30, true), commentLen = view.getUint16(at + 32, true);
        const startDisk = view.getUint16(at + 34, true);
        const local = view.getUint32(at + 42, true);
        const recordEnd = at + CENTRAL_SIZE + nameLen + extraLen + commentLen;
        if (recordEnd > end) return problem('zip.damaged', `The ZIP's central directory is damaged at its record ${i + 1}.`);
        const path = nameOf(bytes.subarray(at + CENTRAL_SIZE, at + CENTRAL_SIZE + nameLen));
        at = recordEnd;

        if (packed === 0xffffffff || size === 0xffffffff || local === 0xffffffff) return problem('zip.unsupported', `${path} uses ZIP64, which a package never does.`, path);
        if (startDisk !== 0) return problem('zip.unsupported', `${path} is on another disk.`, path);
        if (flags & 0x0041) return problem('zip.unsupported', `${path} is encrypted.`, path);
        if (flags & 0x0008) return problem('zip.unsupported', `${path} has a data descriptor, which a package never uses.`, path);
        if (method !== 0) return problem('zip.not-stored', `${path} is compressed; every file in a package is stored as it is.`, path);
        if (packed !== size) return problem('zip.damaged', `${path} says it is stored but gives two sizes.`, path);

        const key = path.toLowerCase();
        if (names.has(key)) return problem('zip.duplicate', `The ZIP holds two files called ${path}.`, path);
        names.add(key);

        // The local record must agree with the central one, and the data must lie inside the files' part of the ZIP.
        if (local + LOCAL_SIZE > cdStart || view.getUint32(local, true) !== LOCAL_SIG) {
            return problem('zip.damaged', `${path} is not where the central directory says.`, path);
        }
        const lFlags = view.getUint16(local + 6, true), lMethod = view.getUint16(local + 8, true);
        const lCrc = view.getUint32(local + 14, true);
        const lPacked = view.getUint32(local + 18, true), lSize = view.getUint32(local + 22, true);
        const lNameLen = view.getUint16(local + 26, true), lExtraLen = view.getUint16(local + 28, true);
        const dataStart = local + LOCAL_SIZE + lNameLen + lExtraLen;
        const dataEnd = dataStart + size;
        if (dataEnd > cdStart) return problem('zip.damaged', `${path} runs past the end of the files.`, path);
        if (lFlags !== flags || lMethod !== method || lCrc !== crc || lPacked !== packed || lSize !== size
            || nameOf(bytes.subarray(local + LOCAL_SIZE, local + LOCAL_SIZE + lNameLen)) !== path) {
            return problem('zip.damaged', `${path}'s two records in the ZIP disagree.`, path);
        }
        spans.push([local, dataEnd, path]);

        const data = bytes.subarray(dataStart, dataEnd);
        if (opts.checkCrc !== false && crc32(data) !== crc) return problem('zip.damaged', `${path} has been changed or damaged: its contents do not match the check stored with them.`, path);
        if (path.endsWith('/') && size === 0) continue;   // a directory
        entries.push({ path, data });
    }
    if (at !== end) return problem('zip.damaged', 'The ZIP\'s central directory has bytes after its last record.');

    // No two entries may share bytes.
    spans.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < spans.length; i++) {
        if (spans[i][0] < spans[i - 1][1]) return problem('zip.damaged', `${spans[i][2]} overlaps ${spans[i - 1][2]} in the ZIP.`, spans[i][2]);
    }
    return { ok: true, entries };
}
