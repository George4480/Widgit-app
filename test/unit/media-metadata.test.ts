// The check that a picture which ships carries only its picture (scripts/lib/media-metadata.mjs), and that the
// pictures kept exactly as the owner supplied them carry only what the supplied files carry.

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
    jpegMetadata, jpegSuppliedMetadata, mediaMetadataProblems, pngMetadata, pngSuppliedMetadata, SUPPLIED_ORIGINALS,
} from '../../scripts/lib/media-metadata.mjs';

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, (n >> 8) & 255];
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

// ---- PNG ----
const png = (...chunks: [string, number[]][]) => Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunks.flatMap(([name, body]) => [...be32(body.length), ...ascii(name), ...body, 0, 0, 0, 0]),   // the checksum is not read
]);
const HEADER: [string, number[]] = ['IHDR', Array(13).fill(0)];
const IDAT: [string, number[]] = ['IDAT', [1, 2, 3]];
const END: [string, number[]] = ['IEND', []];

// ---- JPEG ----
const segment = (marker: number, body: number[] = []) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const JFIF = segment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);          // version 1.1, density 1:1, no thumbnail
const scan = (data: number[] = [1, 2, 3]) => [...segment(0xda, [1, 1, 0, 0, 63, 0]), ...data];
const jpegOf = (...parts: number[][]) => Uint8Array.from([0xff, 0xd8, ...parts.flat(), 0xff, 0xd9]);
/** A JPEG made of the segments given (marker, body), then its scan. */
const jpeg = (...segments: [number, number[]][]) => jpegOf(...segments.map(([m, b]) => segment(m, b)), scan());
const withoutEnd = (bytes: Uint8Array) => bytes.slice(0, -2);

// ---- EXIF: a little-endian block with the directories given, laid out one after another ----
type Entry = { tag: number; type: number; raw: number[]; pointer?: string };
const short = (tag: number, v: number): Entry => ({ tag, type: 3, raw: le16(v) });
const long = (tag: number, v: number): Entry => ({ tag, type: 4, raw: le32(v) });
const text = (tag: number, s: string): Entry => ({ tag, type: 2, raw: [...ascii(s), 0] });
const blob = (tag: number, n: number): Entry => ({ tag, type: 7, raw: Array(n).fill(7) });
const pointer = (tag: number, to: 'EXIF' | 'INTEROP' | 'GPS' | 'THUMB' | 'THUMBLEN'): Entry => ({ tag, type: 4, raw: [], pointer: to });
type Dirs = { ifd0: Entry[]; exif?: Entry[]; interop?: Entry[]; gps?: Entry[]; ifd1?: Entry[]; thumb?: number[] };
const ORDER = ['ifd0', 'exif', 'interop', 'gps', 'ifd1'] as const;
/** Where a directory starts in the block (they follow the 8-byte header in ORDER, each a count, its entries and a link to the next). */
function dirStart(dirs: Dirs, name: (typeof ORDER)[number]): number {
    let at = 8;
    for (const k of ORDER) {
        if (k === name) return at;
        if (dirs[k]) at += 2 + dirs[k]!.length * 12 + 4;
    }
    return at;
}
/** Where the link from a directory to the next one is written. */
const linkAt = (dirs: Dirs, name: (typeof ORDER)[number]) => dirStart(dirs, name) + 2 + dirs[name]!.length * 12;

function exifBlock(dirs: Dirs): number[] {
    const thumbAt = dirStart(dirs, 'ifd1') + (dirs.ifd1 ? 2 + dirs.ifd1.length * 12 + 4 : 0);
    const named: Record<string, number | undefined> = {
        EXIF: dirs.exif && dirStart(dirs, 'exif'), INTEROP: dirs.interop && dirStart(dirs, 'interop'), GPS: dirs.gps && dirStart(dirs, 'gps'),
        THUMB: thumbAt, THUMBLEN: dirs.thumb?.length,
    };
    let data = thumbAt + (dirs.thumb?.length ?? 0);                 // values too long for their entry go after the thumbnail
    const out: number[] = [0x49, 0x49, 42, 0, ...le32(8)];
    const tail: number[] = [...(dirs.thumb ?? [])];
    for (const k of ORDER) {
        if (!dirs[k]) continue;
        out.push(...le16(dirs[k]!.length));
        for (const e of dirs[k]!) {
            const raw = e.pointer ? le32(named[e.pointer] ?? 0) : e.raw;
            const count = e.pointer ? 1 : e.type === 3 ? raw.length / 2 : e.type === 4 ? raw.length / 4 : raw.length;
            out.push(...le16(e.tag), ...le16(e.type), ...le32(count));
            if (raw.length <= 4) out.push(...raw, ...Array(4 - raw.length).fill(0));
            else { out.push(...le32(data)); tail.push(...raw); data += raw.length; }
        }
        out.push(...le32(k === 'ifd0' && dirs.ifd1 ? dirStart(dirs, 'ifd1') : 0));      // IFD0 links to IFD1, the others to nothing
    }
    return [...out, ...tail];
}

/** What the supplied files carry: the generator's name, sizes, an image id, a thumbnail of the picture, and credentials. */
const GOOD: Dirs = {
    ifd0: [short(0x112, 1), text(0x131, 'Generator'), short(0x212, 2), pointer(0x8769, 'EXIF')],
    exif: [blob(0x9000, 4), short(0xa001, 1), long(0xa002, 2048), long(0xa003, 2048), pointer(0xa005, 'INTEROP'), text(0xa420, 'id-0123456789abcdef')],
    interop: [text(0x1, 'R98'), blob(0x2, 4)],
    ifd1: [short(0x103, 6), short(0x128, 2), pointer(0x201, 'THUMB'), pointer(0x202, 'THUMBLEN')],
    thumb: [...jpegOf(JFIF, segment(0xdb, [0]), scan())],
};
const CREDENTIALS = segment(0xeb, [...ascii('jumbc2pa.signature Google LLC'), 0xff, 0xd8, 0xe0, 7]);   // some bytes that are not a picture
const exifSegment = (dirs: Dirs) => segment(0xe1, [...ascii('Exif\0\0'), ...exifBlock(dirs)]);
/** A picture as the owner would supply it, with the segments given in place of the usual EXIF and credentials. */
const supplied = (...parts: number[][]) => jpegOf(JFIF, ...(parts.length ? parts : [exifSegment(GOOD), CREDENTIALS]), segment(0xdb, [0]), scan());

describe('a PNG', () => {
    it('with only its picture carries nothing else', () => {
        expect(pngMetadata(png(HEADER, ['PLTE', [0, 0, 0]], ['tRNS', [0]], IDAT, END))).toEqual([]);
    });

    it('lists the chunks that are metadata, in order, whatever they are called', () => {
        expect(pngMetadata(png(HEADER, ['tEXt', ascii('Comment\0hello')], IDAT, ['eXIf', [0]], END))).toEqual(['tEXt', 'eXIf']);
        expect(pngMetadata(png(HEADER, ['iTXt', [0]], ['pHYs', [0]], ['gAMA', [0]], ['iCCP', [0]], IDAT, END))).toEqual(['iTXt', 'pHYs', 'gAMA', 'iCCP']);
    });

    it('is not a PNG if it does not start like one', () => {
        expect(pngMetadata(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]))).toEqual(['(not a PNG)']);
        expect(pngMetadata(new Uint8Array(0))).toEqual(['(not a PNG)']);
    });

    it('is reported if anything follows its end, if it has no end, or if a chunk runs past the file', () => {
        expect(pngMetadata(png(HEADER, IDAT, END, ['tEXt', [0]]))).toEqual(['(data after the end)']);
        expect(pngMetadata(Uint8Array.from([...png(HEADER, IDAT, END), 9, 9]))).toEqual(['(data after the end)']);
        expect(pngMetadata(png(HEADER, IDAT))).toEqual(['(no end)']);
        expect(pngMetadata(png(HEADER, IDAT, END).slice(0, -5))).toEqual(['(no end)']);                        // the end itself is cut off
        expect(pngMetadata(png(HEADER, ['IDAT', Array(100).fill(0)], END).slice(0, -50))).toEqual(['(damaged)']);   // a chunk says it is longer than what is left
    });

    it('kept as supplied may carry its credentials and its colours, and nothing else', () => {
        expect(pngSuppliedMetadata(png(HEADER, ['sRGB', [0]], ['gAMA', [0]], ['cHRM', [0]], ['pHYs', [0]], ['caBX', [1]], IDAT, END))).toEqual([]);
        expect(pngSuppliedMetadata(png(HEADER, ['caBX', [1]], ['tEXt', ascii('Author\0someone')], ['tIME', [0]], ['eXIf', [0]], IDAT, END))).toEqual(['tEXt', 'tIME', 'eXIf']);
        expect(pngSuppliedMetadata(png(HEADER, IDAT, END, ['caBX', [1]]))).toEqual(['(data after the end)']);
    });
});

describe('a JPEG', () => {
    it('with only its picture (the JFIF header, tables, frame) carries nothing else', () => {
        expect(jpegMetadata(jpegOf(JFIF, segment(0xdb, [0, 1, 2]), segment(0xc0, [8, 0, 1]), segment(0xc4, [0, 1]), scan()))).toEqual([]);
    });

    it('lists EXIF, XMP, credentials, a profile and a comment by their segment, in order', () => {
        const found = jpegMetadata(jpegOf(JFIF, segment(0xe1, ascii('Exif\0\0')), segment(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0')), segment(0xeb, ascii('JP')), segment(0xe2, ascii('ICC_PROFILE\0')), segment(0xfe, ascii('hi')), segment(0xdb, [0]), scan()));
        expect(found).toEqual(['APP1', 'APP1', 'APP11', 'APP2', 'COM']);
    });

    it('is not a JPEG if it does not start like one, and is reported if a segment is damaged', () => {
        expect(jpegMetadata(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toEqual(['(not a JPEG)']);
        expect(jpegMetadata(Uint8Array.from([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00]))).toEqual(['(damaged)']);
        expect(jpegMetadata(jpegOf(JFIF, [0xff, 0xdb, 0x7f, 0xff, 1, 2]))).toEqual(['(damaged)']);       // a segment longer than the file
    });

    it('is reported if it has no end, or if anything follows it', () => {
        expect(jpegMetadata(withoutEnd(jpeg([0xdb, [0]])))).toEqual(['(no end)']);
        expect(jpegMetadata(Uint8Array.from([...jpeg([0xdb, [0]]), 0xff, 0xe1, 0, 2]))).toEqual(['(data after the end)']);
        expect(jpegMetadata(Uint8Array.from([...jpeg([0xdb, [0]]), 1, 2, 3]))).toEqual(['(data after the end)']);
    });

    it('is read to the end, past its first scan: a progressive picture has several, and what sits between them counts', () => {
        // The first scan holds a stuffed 0xFF 0x00 and a restart marker, which are data, not segments.
        const progressive = (between: number[]) => Uint8Array.from([
            0xff, 0xd8, ...JFIF, ...segment(0xdb, [0]), ...segment(0xc2, [8, 0, 1]),
            ...scan([1, 0xff, 0x00, 2, 0xff, 0xd0, 3]), ...between, ...segment(0xc4, [0, 1]), ...scan(), 0xff, 0xd9,
        ]);
        expect(jpegMetadata(progressive([]))).toEqual([]);
        expect(jpegMetadata(progressive(segment(0xfe, ascii('hidden'))))).toEqual(['COM']);
        expect(jpegMetadata(progressive(segment(0xe1, ascii('Exif\0\0'))))).toEqual(['APP1']);
        expect(jpegMetadata(progressive([0xff, 0xff, ...segment(0xeb, [1])]))).toEqual(['APP11']);   // fill bytes before a marker are allowed
    });

    it('with an APP0 that is more than a plain JFIF header (a thumbnail, an extension) is reported', () => {
        const withThumb = segment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 2, 2, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9]);
        expect(jpegMetadata(jpegOf(withThumb, segment(0xdb, [0]), scan()))).toEqual(['APP0']);
        expect(jpegMetadata(jpegOf(segment(0xe0, ascii('JFXX\0\x10')), segment(0xdb, [0]), scan()))).toEqual(['APP0']);
        expect(jpegMetadata(jpegOf(segment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 2]), segment(0xdb, [0]), scan()))).toEqual(['APP0']);   // bytes tacked on
    });
});

describe('a JPEG kept as the owner supplied it', () => {
    it('may carry what the supplied files carry: JFIF, a few harmless EXIF tags with a plain thumbnail, and credentials', () => {
        expect(jpegSuppliedMetadata(supplied())).toEqual([]);
    });

    it.each([
        ['a GPS location', { ifd0: [...GOOD.ifd0, pointer(0x8825, 'GPS')], gps: [short(0x1, 0)] }, 'GPS location'],
        ['the camera make', { ifd0: [...GOOD.ifd0, text(0x10f, 'Camera Co')] }, 'Make'],
        ['the camera model', { ifd0: [...GOOD.ifd0, text(0x110, 'Model 1')] }, 'Model'],
        ['an artist', { ifd0: [...GOOD.ifd0, text(0x13b, 'Someone')] }, 'Artist'],
        ['a copyright line', { ifd0: [...GOOD.ifd0, text(0x8298, 'Someone 2026')] }, 'Copyright'],
        ['a description', { ifd0: [...GOOD.ifd0, text(0x10e, 'My class')] }, 'ImageDescription'],
        ['a date', { ifd0: [...GOOD.ifd0, text(0x132, '2026:12:12 10:00:00')] }, 'DateTime'],
        ['the host computer', { ifd0: [...GOOD.ifd0, text(0x13c, 'laptop')] }, 'HostComputer'],
        ['the date taken', { exif: [...GOOD.exif!, text(0x9003, '2026:12:12 10:00:00')] }, 'DateTimeOriginal'],
        ['a user comment', { exif: [...GOOD.exif!, blob(0x9286, 8)] }, 'UserComment'],
        ['a maker note', { exif: [...GOOD.exif!, blob(0x927c, 8)] }, 'MakerNote'],
        ['the camera owner', { exif: [...GOOD.exif!, text(0xa430, 'Someone')] }, 'CameraOwnerName'],
        ['a serial number', { exif: [...GOOD.exif!, text(0xa431, '12345')] }, 'BodySerialNumber'],
        ['a tag nobody has listed', { ifd0: [...GOOD.ifd0, short(0x9999, 1)] }, '0x9999'],
        ['an allowed tag in the wrong directory', { ifd0: [...GOOD.ifd0, text(0xa420, 'id')] }, 'in IFD0'],
        ['an e-mail address in the generator\'s name', { ifd0: [short(0x112, 1), text(0x131, 'made by jane.doe@example.org'), pointer(0x8769, 'EXIF')] }, 'e-mail'],
    ] as [string, Partial<Dirs>, string][])('does not pass %s in the EXIF block', (_what, change, named) => {
        const found = jpegSuppliedMetadata(supplied(exifSegment({ ...GOOD, ...change }), CREDENTIALS));
        expect(found.length).toBeGreaterThan(0);
        expect(found.join(' ')).toContain(named);
    });

    it('does not pass a thumbnail that carries metadata of its own, or one that is not a picture', () => {
        const dirty = jpegOf(JFIF, segment(0xe1, [...ascii('Exif\0\0'), 0, 0]), segment(0xdb, [0]), scan());
        expect(jpegSuppliedMetadata(supplied(exifSegment({ ...GOOD, thumb: [...dirty] }), CREDENTIALS))).toEqual(['EXIF thumbnail carries APP1']);
        expect(jpegSuppliedMetadata(supplied(exifSegment({ ...GOOD, thumb: [1, 2, 3, 4, 5, 6] }), CREDENTIALS))).toEqual(['EXIF thumbnail carries (not a JPEG)']);
    });

    it('does not pass a damaged EXIF block, one that points back at itself, or a third directory', () => {
        const block = exifBlock(GOOD);
        const whole = (bytes: number[]) => supplied(segment(0xe1, [...ascii('Exif\0\0'), ...bytes]), CREDENTIALS);
        expect(jpegSuppliedMetadata(whole(block.slice(0, 30)))).toEqual(['EXIF (damaged)']);
        expect(jpegSuppliedMetadata(whole([0x4d, 0x4d, 0, 99, 0, 0, 0, 8]))).toEqual(['EXIF (damaged)']);       // not a TIFF header
        const loop = [...block];
        loop.splice(linkAt(GOOD, 'ifd0'), 4, ...le32(8));                                                             // IFD0's "next" is IFD0
        expect(jpegSuppliedMetadata(whole(loop))).toEqual(['EXIF (damaged)']);
        const third = [...block];
        third.splice(linkAt(GOOD, 'ifd1'), 4, ...le32(8));                                                            // IFD1's "next" is set
        expect(jpegSuppliedMetadata(whole(third))).toEqual(['EXIF (a third directory)']);
    });

    it('does not pass XMP, another APP1, a comment, a profile or any other segment that is not on the list', () => {
        const xmp = segment(0xe1, [...ascii('http://ns.adobe.com/xap/1.0/\0'), ...ascii('<x:xmpmeta/>')]);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), xmp, CREDENTIALS))).toEqual(['APP1 (XMP)']);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), segment(0xe1, ascii('anything')), CREDENTIALS))).toEqual(['APP1 (not EXIF)']);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), segment(0xfe, ascii('a note')), CREDENTIALS))).toEqual(['COM']);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), segment(0xe2, ascii('ICC_PROFILE\0')), CREDENTIALS))).toEqual(['APP2']);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), segment(0xed, ascii('Photoshop 3.0\0')), CREDENTIALS))).toEqual(['APP13']);
        expect(jpegSuppliedMetadata(jpegOf(segment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0]), segment(0xdb, [0]), scan()))).toEqual(['APP0']);
    });

    it('does not pass credentials that hold a picture or an e-mail address', () => {
        const picture = segment(0xeb, [...ascii('jumbc2pa'), 0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
        const named = segment(0xeb, ascii('c2pa.thumbnail.claim.jpeg'));
        const pngIn = segment(0xeb, [0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a]);
        const mail = segment(0xeb, ascii('created by jane.doe@example.org with a tool'));
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), picture))).toEqual(['APP11 holds a picture']);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), named))).toEqual(['APP11 holds a picture']);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), pngIn))).toEqual(['APP11 holds a picture']);
        expect(jpegSuppliedMetadata(supplied(exifSegment(GOOD), mail))).toEqual(['APP11 holds an e-mail address']);
    });

    it('does not pass anything hidden between scans or after the end of the picture', () => {
        const hidden = (between: number[], after: number[] = []) => Uint8Array.from([
            0xff, 0xd8, ...JFIF, ...exifSegment(GOOD), ...CREDENTIALS, ...segment(0xdb, [0]), ...segment(0xc2, [8, 0, 1]), ...scan(), ...between,
            ...segment(0xc4, [0, 1]), ...scan(), 0xff, 0xd9, ...after,
        ]);
        expect(jpegSuppliedMetadata(hidden([]))).toEqual([]);
        expect(jpegSuppliedMetadata(hidden(segment(0xfe, ascii('later'))))).toEqual(['COM']);
        expect(jpegSuppliedMetadata(hidden([], ascii('My address: ...')))).toEqual(['(data after the end)']);
        expect(jpegSuppliedMetadata(withoutEnd(supplied()))).toEqual(['(no end)']);
    });
});

describe('the check over files', () => {
    const files: Record<string, Uint8Array> = {
        'src/a.png': png(HEADER, IDAT, END),
        'src/b.png': png(HEADER, ['tEXt', [0]], IDAT, END),
        'src/teach/cards/c.jpg': jpeg([0xdb, [0]]),
        'src/teach/cards/d.jpg': jpeg([0xeb, [0]], [0xdb, [0]]),
        'src/teach/cards/trailing.jpg': Uint8Array.from([...jpeg([0xdb, [0]]), 1, 2, 3]),
        'docs/brand/rhythm-cards/e.jpg': supplied(),
        'docs/brand/rhythm-cards/with-gps.jpg': supplied(exifSegment({ ...GOOD, ifd0: [...GOOD.ifd0, pointer(0x8825, 'GPS')], gps: [short(0x1, 0)] }), CREDENTIALS),
        'docs/brand/start-menu-pictures/f.jpg': supplied(),
        'docs/brand/start-menu-pictures/with-comment.png': png(HEADER, ['tEXt', ascii('Author\0someone')], IDAT, END),
        'docs/brand/other/g.jpg': jpeg([0xeb, [0]], [0xdb, [0]]),
        'test/fixtures/h.png': png(HEADER, ['tEXt', [0]], IDAT, END),
        'src/notes.txt': Uint8Array.from([1, 2, 3]),
    };
    const read = (f: string) => files[f];
    const named = (problems: string[]) => problems.map((p) => p.split(' ')[0]);

    it('names each picture that carries more than its picture and what it carries', () => {
        const problems = mediaMetadataProblems(Object.keys(files), read);
        expect(named(problems)).toEqual([
            'src/b.png', 'src/teach/cards/d.jpg', 'src/teach/cards/trailing.jpg', 'docs/brand/rhythm-cards/with-gps.jpg',
            'docs/brand/start-menu-pictures/with-comment.png', 'docs/brand/other/g.jpg',
        ]);
        expect(problems[0]).toContain('tEXt');
        expect(problems[1]).toContain('APP11');
        expect(problems[1]).toContain(SUPPLIED_ORIGINALS[0]);
        expect(problems[2]).toContain('(data after the end)');
    });

    it('holds the owner\'s supplied originals to what the supplied files carry, and says so', () => {
        const problems = mediaMetadataProblems(['docs/brand/rhythm-cards/e.jpg', 'docs/brand/rhythm-cards/with-gps.jpg', 'docs/brand/start-menu-pictures/with-comment.png'], read);
        expect(named(problems)).toEqual(['docs/brand/rhythm-cards/with-gps.jpg', 'docs/brand/start-menu-pictures/with-comment.png']);
        expect(problems[0]).toContain('GPS location');
        expect(problems[0]).toContain('kept as the owner supplied it');
        expect(problems[1]).toContain('tEXt');
    });

    it('leaves pictures a provenance record is not needed for alone', () => {
        expect(mediaMetadataProblems(['test/fixtures/h.png', 'src/notes.txt'], read)).toEqual([]);
    });
});

describe('the pictures in this repository', () => {
    const walk = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`])) : []);
    const here = ['src', 'docs', 'public', 'seesong'].flatMap(walk).concat(fs.readdirSync('.').filter((f) => fs.statSync(f).isFile()))
        .filter((f) => /\.(png|jpe?g)$/i.test(f));
    const originals = here.filter((f) => SUPPLIED_ORIGINALS.some((d) => f.startsWith(d)));
    const read = (f: string) => fs.readFileSync(f);

    it('carry only their picture, and the supplied originals only what the supplied files carry', () => {
        expect(here.length).toBeGreaterThan(10);
        expect(mediaMetadataProblems(here, read)).toEqual([]);
    });

    it('include originals that really do carry their credentials, so the check is not blind to them', () => {
        expect(originals.length).toBeGreaterThanOrEqual(8);
        for (const f of originals) {
            expect(jpegMetadata(read(f)), f).toContain('APP11');
            expect(jpegSuppliedMetadata(read(f)), f).toEqual([]);
        }
    });

    it('would notice something added to a real original: a comment, a hidden segment, bytes after the end', () => {
        const real = new Uint8Array(read(originals.find((f) => f.endsWith('.jpg'))!));
        const at = (n: number, extra: number[]) => Uint8Array.from([...real.slice(0, n), ...extra, ...real.slice(n)]);
        expect(jpegSuppliedMetadata(at(2, segment(0xfe, ascii('a note'))))).toEqual(['COM']);
        expect(jpegSuppliedMetadata(at(real.length - 2, segment(0xfe, ascii('late'))))).toEqual(['COM']);        // just before the end of the file
        expect(jpegSuppliedMetadata(Uint8Array.from([...real, 0, 0, 0]))).toEqual(['(data after the end)']);
    });
});
