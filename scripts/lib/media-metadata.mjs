// Pictures that ship carry only their picture.
//
// The repository holds two kinds of picture.
//
// Everything made here, the scaled copies the app draws and the pictures made by hand or by script,
// carries no metadata at all: no EXIF, no XMP, no credentials, no comment, no colour profile, nothing
// before, between or after its picture's own segments. A copy made from a supplied picture has to say what
// the original's credentials say in its provenance record instead (scripts/lib/provenance.mjs), because it
// can no longer carry them.
//
// The files the owner supplied are kept exactly as supplied, so that the content credentials in them can
// still be verified; they live in the folders listed in SUPPLIED_ORIGINALS. They are not exempt: they may
// carry only what the supplied files carry, which is a JFIF header, an EXIF block of a few harmless tags (the
// generator's name, the size, an image id, a small thumbnail of the same picture) and the credentials (C2PA,
// in APP11 segments). Nothing that could say who or where someone is passes: a location, a camera or its
// owner, a date, a comment, an XMP packet, an e-mail address, a picture hidden in the credentials, a
// thumbnail with metadata of its own, or bytes after the end of the picture. A new kind of tag is a decision
// for a person, who adds it to what is allowed below and says why.
//
// Reads bytes only: a PNG's chunks and a JPEG's segments, by name, from the first byte to the last.
import { isCovered } from './provenance.mjs';

/** The folders that hold pictures exactly as the owner supplied them. */
export const SUPPLIED_ORIGINALS = ['docs/brand/start-menu-pictures/', 'docs/brand/rhythm-cards/', 'docs/brand/pitch-cards/'];

/** The chunks a PNG needs to be its picture. Any other is metadata. */
const PNG_PICTURE = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
/** What a supplied PNG may carry besides its picture: the content credentials, and how to show its colours. */
const PNG_SUPPLIED = new Set(['caBX', 'sRGB', 'gAMA', 'cHRM', 'pHYs']);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const NOT_A_PNG = ['(not a PNG)'];
const NOT_A_JPEG = ['(not a JPEG)'];

/**
 * The names of the chunks of a PNG that are not its picture, in order (empty for a PNG with only its
 * picture), then what is wrong with the file itself: '(damaged)', '(no end)' or '(data after the end)'.
 */
export function pngMetadata(bytes) {
    if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return NOT_A_PNG;
    const found = [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 8;
    while (at + 12 <= bytes.length) {          // length, name, checksum: twelve bytes with an empty body
        const length = view.getUint32(at);
        const name = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
        if (at + 12 + length > bytes.length) { found.push('(damaged)'); return found; }
        if (!PNG_PICTURE.has(name)) found.push(name);
        at += 12 + length;
        if (name === 'IEND') {
            if (at < bytes.length) found.push('(data after the end)');
            return found;
        }
    }
    found.push('(no end)');
    return found;
}

/**
 * Walks a JPEG from its second byte to its last and calls segment(marker, start, end) for every marker
 * segment, those between the scans of a progressive picture included (start is the first byte after the
 * length, end the byte after the segment). A scan's own data is skipped, never read. Returns what is wrong
 * with the file's structure, or null: '(damaged)', '(no end)' or '(data after the end)'.
 */
function walkJpeg(bytes, segment) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 2;
    while (at < bytes.length) {
        if (bytes[at] !== 0xff) return '(damaged)';
        while (at + 1 < bytes.length && bytes[at + 1] === 0xff) at++;          // fill bytes before a marker
        const marker = bytes[at + 1];
        if (marker === undefined || marker === 0x00 || marker === 0xd8) return '(damaged)';
        if (marker === 0xd9) return at + 2 < bytes.length ? '(data after the end)' : null;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }   // no length
        if (at + 4 > bytes.length) return '(damaged)';
        const length = view.getUint16(at + 2);
        if (length < 2 || at + 2 + length > bytes.length) return '(damaged)';
        segment(marker, at + 4, at + 2 + length);
        at += 2 + length;
        if (marker === 0xda) {
            // The scan's data runs to the next marker that is not a restart marker or a stuffed 0xFF 0x00.
            while (at + 1 < bytes.length && !(bytes[at] === 0xff && bytes[at + 1] !== 0x00 && !(bytes[at + 1] >= 0xd0 && bytes[at + 1] <= 0xd7))) at++;
            if (at + 1 >= bytes.length) return '(no end)';
        }
    }
    return '(no end)';
}

const isJpeg = (bytes) => bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
// One character per byte. (TextDecoder's 'latin1' is windows-1252, which changes the bytes 0x80 to 0x9F.)
const latin1 = (bytes) => {
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return text;
};
/** A JFIF header and nothing else: the version, the density, and no thumbnail. */
const isPlainJfif = (body) => body.length === 14 && latin1(body.subarray(0, 5)) === 'JFIF\0' && body[12] === 0 && body[13] === 0;

/**
 * The names of the segments of a JPEG that are not its picture, in order, found anywhere in the file:
 * APP1 to APP15 (EXIF, XMP, credentials, profiles), comments, an APP0 that is more than a plain JFIF header
 * (a thumbnail), then what is wrong with the file itself: '(damaged)', '(no end)' or '(data after the end)'.
 */
export function jpegMetadata(bytes) {
    if (!isJpeg(bytes)) return NOT_A_JPEG;
    const found = [];
    const problem = walkJpeg(bytes, (marker, start, end) => {
        if (marker === 0xe0) { if (!isPlainJfif(bytes.subarray(start, end))) found.push('APP0'); }
        else if (marker >= 0xe1 && marker <= 0xef) found.push(`APP${marker - 0xe0}`);
        else if (marker === 0xfe) found.push('COM');
    });
    if (problem) found.push(problem);
    return found;
}

// What a supplied original's EXIF block may hold, by directory and tag. Everything else is named in the problem.
const EXIF_ALLOWED = {
    IFD0: [0x011a, 0x011b, 0x0128, 0x0131, 0x0212, 0x0213, 0x0112, 0x8769],     // resolution, the generator's name, sub-sampling, orientation, the EXIF directory
    EXIF: [0x9000, 0x9101, 0xa000, 0xa001, 0xa002, 0xa003, 0xa005, 0xa420],      // versions, colour space, size, the interoperability directory, an image id
    INTEROP: [0x0001, 0x0002],
    IFD1: [0x0100, 0x0101, 0x0103, 0x011a, 0x011b, 0x0128, 0x0201, 0x0202],      // the thumbnail's size, compression, resolution and where it is
};
/** Tags a person would worry about, named so that the message says what it found. */
const EXIF_NAMES = {
    0x010e: 'ImageDescription', 0x010f: 'Make', 0x0110: 'Model', 0x0132: 'DateTime', 0x013b: 'Artist', 0x013c: 'HostComputer',
    0x8298: 'Copyright', 0x8825: 'GPS location', 0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x927c: 'MakerNote',
    0x9286: 'UserComment', 0xa430: 'CameraOwnerName', 0xa431: 'BodySerialNumber', 0xa435: 'LensSerialNumber',
};
const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const MAIL = /[A-Za-z0-9._%+-]{2,}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;

/** What an APP1 segment holds that a supplied original may not: anything but EXIF, EXIF tags that are not allowed above, a thumbnail with metadata of its own. */
function exifProblems(body) {
    if (latin1(body.subarray(0, 6)) !== 'Exif\0\0') return [latin1(body.subarray(0, 28)) === 'http://ns.adobe.com/xap/1.0/' ? 'APP1 (XMP)' : 'APP1 (not EXIF)'];
    const tiff = body.subarray(6);
    const problems = [];
    try {
        const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
        const order = latin1(tiff.subarray(0, 2));
        const little = order === 'II';
        if ((order !== 'II' && order !== 'MM') || view.getUint16(2, little) !== 42) return ['EXIF (damaged)'];
        const seen = new Set();
        const found = {};
        const walk = (offset, ifd) => {
            if (seen.has(offset) || seen.size >= 8) throw new RangeError('a directory that points back');
            seen.add(offset);
            const count = view.getUint16(offset, little);
            for (let i = 0; i < count; i++) {
                const entry = offset + 2 + i * 12;
                const tag = view.getUint16(entry, little);
                const type = view.getUint16(entry + 2, little);
                const n = view.getUint32(entry + 4, little);
                const size = (TYPE_SIZE[type] ?? 1) * n;
                const at = size <= 4 ? entry + 8 : view.getUint32(entry + 8, little);
                if (!EXIF_ALLOWED[ifd].includes(tag)) {
                    problems.push(`EXIF tag 0x${tag.toString(16)}${EXIF_NAMES[tag] ? ` (${EXIF_NAMES[tag]})` : ''} in ${ifd}`);
                    continue;
                }
                if (at + size > tiff.length) throw new RangeError('a value outside the block');
                if (type === 2 && MAIL.test(latin1(tiff.subarray(at, at + size)))) problems.push(`EXIF tag 0x${tag.toString(16)} holds an e-mail address`);
                if (tag === 0x8769 || tag === 0xa005) walk(view.getUint32(entry + 8, little), tag === 0x8769 ? 'EXIF' : 'INTEROP');
                if (ifd === 'IFD1' && (tag === 0x0201 || tag === 0x0202)) found[tag] = view.getUint32(entry + 8, little);
            }
            return view.getUint32(offset + 2 + count * 12, little);
        };
        const next = walk(view.getUint32(4, little), 'IFD0');
        if (next) {
            if (walk(next, 'IFD1')) problems.push('EXIF (a third directory)');
            if (found[0x0201] !== undefined && found[0x0202] !== undefined) {
                if (found[0x0201] + found[0x0202] > tiff.length) throw new RangeError('a thumbnail outside the block');
                const inside = jpegMetadata(tiff.subarray(found[0x0201], found[0x0201] + found[0x0202]));
                if (inside.length) problems.push(`EXIF thumbnail carries ${inside.join(', ')}`);
            }
        }
    } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        problems.push('EXIF (damaged)');
    }
    return problems;
}

/** What an APP11 segment (the content credentials) holds that a supplied original may not: a picture or an e-mail address. */
function credentialProblems(body) {
    const text = latin1(body);
    const found = [];
    const picture = text.includes('c2pa.thumbnail') || /\xff\xd8\xff[\xe0\xe1\xdb\xee]/.test(text) || text.includes('\x89PNG\r\n\x1a\n');
    if (picture) found.push('APP11 holds a picture');
    if (MAIL.test(text)) found.push('APP11 holds an e-mail address');
    return found;
}

/**
 * What a JPEG that is kept as the owner supplied it carries beyond what the supplied files carry (see the
 * top of this file); empty for one that carries only that.
 */
export function jpegSuppliedMetadata(bytes) {
    if (!isJpeg(bytes)) return NOT_A_JPEG;
    const found = [];
    const problem = walkJpeg(bytes, (marker, start, end) => {
        const body = bytes.subarray(start, end);
        if (marker === 0xe0) { if (!isPlainJfif(body)) found.push('APP0'); }
        else if (marker === 0xe1) found.push(...exifProblems(body));
        else if (marker === 0xeb) found.push(...credentialProblems(body));
        else if (marker >= 0xe2 && marker <= 0xef) found.push(`APP${marker - 0xe0}`);
        else if (marker === 0xfe) found.push('COM');
    });
    if (problem) found.push(problem);
    return found;
}

/** What a PNG that is kept as supplied carries beyond its picture, its colours and its credentials. */
export const pngSuppliedMetadata = (bytes) => pngMetadata(bytes).filter((name) => !PNG_SUPPLIED.has(name));

/**
 * What is wrong with the pictures that carry metadata, given the files that exist (their paths) and a
 * way to read one's bytes. Only the pictures a provenance record is needed for are looked at. An empty
 * list means every one of them carries only its picture, or, in SUPPLIED_ORIGINALS, only what the supplied
 * files carry.
 */
export function mediaMetadataProblems(files, read) {
    const problems = [];
    for (const file of files) {
        if (!isCovered(file)) continue;
        const kind = /\.png$/i.test(file) ? 'png' : /\.jpe?g$/i.test(file) ? 'jpeg' : null;
        if (!kind) continue;
        const bytes = read(file);
        if (SUPPLIED_ORIGINALS.some((dir) => file.startsWith(dir))) {
            const extra = kind === 'png' ? pngSuppliedMetadata(bytes) : jpegSuppliedMetadata(bytes);
            if (extra.length > 0) {
                problems.push(`${file} is kept as the owner supplied it, yet carries more than the supplied pictures carry (${[...new Set(extra)].join(', ')}). A location, a camera, a date, a comment or a hidden picture does not belong in a public repository: remove it (the credentials are what the original is kept for), and if it is wanted, say why in scripts/lib/media-metadata.mjs.`);
            }
            continue;
        }
        const extra = kind === 'png' ? pngMetadata(bytes) : jpegMetadata(bytes);
        if (extra.length > 0) {
            problems.push(`${file} carries more than its picture (${[...new Set(extra)].join(', ')}). A picture that ships carries no metadata: strip it, or, for a file the owner supplied and that is kept as supplied, keep it under ${SUPPLIED_ORIGINALS.join(' or ')}.`);
        }
    }
    return problems;
}
