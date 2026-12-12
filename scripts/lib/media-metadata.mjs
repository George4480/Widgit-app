// Pictures that ship carry only their picture.
//
// The repository holds two kinds of picture. The files the owner supplied are kept exactly as
// supplied, so that the content credentials in them (and the EXIF and XMP that came with them) can
// still be verified; they live in the folders listed in SUPPLIED_ORIGINALS. Everything else, the
// scaled copies the app draws and the pictures made by hand or by script, carries no metadata at
// all: no EXIF, no XMP, no credentials, no comment, no colour profile. A copy made from a supplied
// picture has to say what the original's credentials say in its provenance record instead
// (scripts/lib/provenance.mjs), because it can no longer carry them.
//
// Reads bytes only: a PNG's chunks and a JPEG's segments, by name.
import { isCovered } from './provenance.mjs';

/** The folders that hold pictures exactly as the owner supplied them. */
export const SUPPLIED_ORIGINALS = ['docs/brand/start-menu-pictures/', 'docs/brand/rhythm-cards/'];

/** The chunks a PNG needs to be its picture. Any other is metadata. */
const PNG_PICTURE = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The names of the chunks of a PNG that are not its picture, in order (empty for a PNG with only its picture). */
export function pngMetadata(bytes) {
    if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return ['(not a PNG)'];
    const found = [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 8;
    while (at + 8 <= bytes.length) {
        const length = view.getUint32(at);
        const name = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
        if (!PNG_PICTURE.has(name)) found.push(name);
        at += 12 + length;
        if (name === 'IEND') break;
    }
    return found;
}

/** The names of the segments of a JPEG that are not its picture: APP1 to APP15 (EXIF, XMP, credentials, profiles) and comments, in order. */
export function jpegMetadata(bytes) {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return ['(not a JPEG)'];
    const found = [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 2;
    while (at + 4 <= bytes.length) {
        if (bytes[at] !== 0xff) { found.push('(damaged)'); break; }
        const marker = bytes[at + 1];
        if (marker === 0xda || marker === 0xd9) break;            // the scan, then the picture itself: no more headers
        if (marker >= 0xe1 && marker <= 0xef) found.push(`APP${marker - 0xe0}`);
        else if (marker === 0xfe) found.push('COM');
        at += 2 + view.getUint16(at + 2);
    }
    return found;
}

/**
 * What is wrong with the pictures that carry metadata, given the files that exist (their paths) and a
 * way to read one's bytes. Only the pictures a provenance record is needed for are looked at, and not
 * those in SUPPLIED_ORIGINALS. An empty list means every one of them carries only its picture.
 */
export function mediaMetadataProblems(files, read) {
    const problems = [];
    for (const file of files) {
        if (!isCovered(file) || SUPPLIED_ORIGINALS.some((dir) => file.startsWith(dir))) continue;
        const kind = /\.png$/i.test(file) ? 'png' : /\.jpe?g$/i.test(file) ? 'jpeg' : null;
        if (!kind) continue;
        const bytes = read(file);
        const extra = kind === 'png' ? pngMetadata(bytes) : jpegMetadata(bytes);
        if (extra.length > 0) {
            problems.push(`${file} carries more than its picture (${[...new Set(extra)].join(', ')}). A picture that ships carries no metadata: strip it, or, for a file the owner supplied and that is kept as supplied, keep it under ${SUPPLIED_ORIGINALS.join(' or ')}.`);
        }
    }
    return problems;
}
