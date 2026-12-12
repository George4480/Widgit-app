// The check that a picture which ships carries only its picture (scripts/lib/media-metadata.mjs).

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { jpegMetadata, mediaMetadataProblems, pngMetadata, SUPPLIED_ORIGINALS } from '../../scripts/lib/media-metadata.mjs';

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const png = (...chunks: [string, number[]][]) => Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunks.flatMap(([name, body]) => [...be32(body.length), ...ascii(name), ...body, 0, 0, 0, 0]),   // the checksum is not read
]);
const jpeg = (...segments: [number, number[]][]) => Uint8Array.from([
    0xff, 0xd8,
    ...segments.flatMap(([marker, body]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]),
    0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9,
]);

const HEADER: [string, number[]] = ['IHDR', Array(13).fill(0)];
const SCAN: [string, number[]] = ['IDAT', [1, 2, 3]];
const END: [string, number[]] = ['IEND', []];

describe('a PNG', () => {
    it('with only its picture carries nothing else', () => {
        expect(pngMetadata(png(HEADER, ['PLTE', [0, 0, 0]], ['tRNS', [0]], SCAN, END))).toEqual([]);
    });

    it('lists the chunks that are metadata, in order, whatever they are called', () => {
        expect(pngMetadata(png(HEADER, ['tEXt', ascii('Comment\0hello')], SCAN, ['eXIf', [0]], END))).toEqual(['tEXt', 'eXIf']);
        expect(pngMetadata(png(HEADER, ['iTXt', [0]], ['pHYs', [0]], ['gAMA', [0]], ['iCCP', [0]], SCAN, END))).toEqual(['iTXt', 'pHYs', 'gAMA', 'iCCP']);
    });

    it('is not a PNG if it does not start like one, and anything after the end is not read', () => {
        expect(pngMetadata(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]))).toEqual(['(not a PNG)']);
        expect(pngMetadata(new Uint8Array(0))).toEqual(['(not a PNG)']);
        expect(pngMetadata(png(HEADER, SCAN, END, ['tEXt', [0]]))).toEqual([]);
    });
});

describe('a JPEG', () => {
    it('with only its picture (the JFIF header, tables, frame) carries nothing else', () => {
        expect(jpegMetadata(jpeg([0xe0, ascii('JFIF\0')], [0xdb, [0, 1, 2]], [0xc0, [8, 0, 1]], [0xc4, [0, 1]]))).toEqual([]);
    });

    it('lists EXIF, XMP, credentials, a profile and a comment by their segment, in order', () => {
        const found = jpegMetadata(jpeg([0xe0, ascii('JFIF\0')], [0xe1, ascii('Exif\0\0')], [0xe1, ascii('http://ns.adobe.com/xap/1.0/\0')], [0xeb, ascii('JP')], [0xe2, ascii('ICC_PROFILE\0')], [0xfe, ascii('hi')], [0xdb, [0]]));
        expect(found).toEqual(['APP1', 'APP1', 'APP11', 'APP2', 'COM']);
    });

    it('is not a JPEG if it does not start like one, and is reported if a segment is damaged', () => {
        expect(jpegMetadata(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toEqual(['(not a JPEG)']);
        expect(jpegMetadata(Uint8Array.from([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00]))).toEqual(['(damaged)']);
    });
});

describe('the check over files', () => {
    const files: Record<string, Uint8Array> = {
        'src/a.png': png(HEADER, SCAN, END),
        'src/b.png': png(HEADER, ['tEXt', [0]], SCAN, END),
        'src/teach/cards/c.jpg': jpeg([0xe0, ascii('JFIF\0')], [0xdb, [0]]),
        'src/teach/cards/d.jpg': jpeg([0xe0, ascii('JFIF\0')], [0xeb, [0]], [0xdb, [0]]),
        'docs/brand/rhythm-cards/e.jpg': jpeg([0xe1, ascii('Exif\0\0')], [0xeb, [0]]),
        'docs/brand/start-menu-pictures/f.jpg': jpeg([0xeb, [0]]),
        'docs/brand/other/g.jpg': jpeg([0xeb, [0]]),
        'test/fixtures/h.png': png(HEADER, ['tEXt', [0]], SCAN, END),
        'src/notes.txt': Uint8Array.from([1, 2, 3]),
    };
    const read = (f: string) => files[f];

    it('names each picture that carries more than its picture and what it carries', () => {
        const problems = mediaMetadataProblems(Object.keys(files), read);
        expect(problems.map((p) => p.split(' ')[0])).toEqual(['src/b.png', 'src/teach/cards/d.jpg', 'docs/brand/other/g.jpg']);
        expect(problems[0]).toContain('tEXt');
        expect(problems[1]).toContain('APP11');
        expect(problems[1]).toContain(SUPPLIED_ORIGINALS[0]);
    });

    it('leaves the owner\'s supplied originals alone, and pictures a provenance record is not needed for', () => {
        const problems = mediaMetadataProblems(['docs/brand/rhythm-cards/e.jpg', 'docs/brand/start-menu-pictures/f.jpg', 'test/fixtures/h.png', 'src/notes.txt'], read);
        expect(problems).toEqual([]);
    });
});

describe('the pictures in this repository', () => {
    it('carry only their picture, except the supplied originals, which still carry their credentials', () => {
        const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
        const pictures = ['src', 'docs'].flatMap(walk).filter((f) => /\.(png|jpe?g)$/i.test(f));
        expect(pictures.length).toBeGreaterThan(10);
        expect(mediaMetadataProblems(pictures, (f) => fs.readFileSync(f))).toEqual([]);
        // The originals are kept as supplied, so they DO carry metadata: if the check stopped seeing it, it would be blind.
        const originals = pictures.filter((f) => SUPPLIED_ORIGINALS.some((d) => f.startsWith(d)));
        expect(originals.length).toBeGreaterThanOrEqual(8);
        for (const f of originals) expect(jpegMetadata(fs.readFileSync(f)), f).toContain('APP11');
    });
});
