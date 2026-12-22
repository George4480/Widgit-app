// Criterion 0.14: the fixture generator is reproducible. Two runs into separate
// folders give byte-identical files, and the files are well formed.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generate } from '../fixtures/generate.mjs';

type Manifest = {
    generator: string;
    files: Record<string, string>;
    boards: Record<string, { kind: string; pages: { tiles: unknown[] }[] }>;
    pageAreas: Record<string, {
        kind: string; file: string;
        pages: { media: number[]; crop: number[] | null; rotate: number; view: number[]; tiles: unknown[] }[];
    }>;
    songs: Record<string, { seconds: number; onsets: number[] }>;
    audio: Record<string, { seconds: number; rate: number }>;
};

const sha256 = (buf: Buffer) => crypto.createHash('sha256').update(buf).digest('hex');

let dirA: string, dirB: string, a: Manifest, b: Manifest;

beforeAll(() => {
    dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'seesong-fixtures-a-'));
    dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'seesong-fixtures-b-'));
    a = generate(dirA) as Manifest;
    b = generate(dirB) as Manifest;
}, 60_000);

afterAll(() => {
    fs.rmSync(dirA, { recursive: true, force: true });
    fs.rmSync(dirB, { recursive: true, force: true });
});

describe('fixture generator', () => {
    it('gives byte-identical files on two runs', () => {
        expect(Object.keys(a.files).length).toBeGreaterThan(0);
        expect(b.files).toEqual(a.files);
        for (const [rel, hash] of Object.entries(a.files)) {
            expect(sha256(fs.readFileSync(path.join(dirA, rel))), rel).toBe(hash);
            expect(sha256(fs.readFileSync(path.join(dirB, rel))), rel).toBe(hash);
        }
        expect(fs.readFileSync(path.join(dirA, 'manifest.json'))).toEqual(fs.readFileSync(path.join(dirB, 'manifest.json')));
    });

    it('lists every file it writes, and nothing else', () => {
        const walk = (d: string, base = ''): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
            e.isDirectory() ? walk(path.join(d, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]);
        expect(walk(dirA).filter((f) => f !== 'manifest.json').sort()).toEqual(Object.keys(a.files).sort());
    });

    it('writes valid WAV files of the stated length and rate', () => {
        for (const [rel, info] of Object.entries(a.audio)) {
            const buf = fs.readFileSync(path.join(dirA, rel));
            expect(buf.toString('latin1', 0, 4)).toBe('RIFF');
            expect(buf.toString('latin1', 8, 16)).toBe('WAVEfmt ');
            expect(buf.readUInt16LE(20)).toBe(1);            // PCM
            expect(buf.readUInt16LE(22)).toBe(1);            // mono
            expect(buf.readUInt32LE(24)).toBe(info.rate);
            expect(buf.readUInt16LE(34)).toBe(16);
            expect(buf.readUInt32LE(40)).toBe(Math.round(info.seconds * info.rate) * 2);
            expect(buf.readUInt32LE(4)).toBe(buf.length - 8);
        }
    });

    it('writes valid PNG files (signature, chunk CRCs, inflatable data)', () => {
        const crcTable = Array.from({ length: 256 }, (_, n) => {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            return c >>> 0;
        });
        const crc32 = (buf: Buffer) => {
            let c = 0xffffffff;
            for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
            return (c ^ 0xffffffff) >>> 0;
        };
        const pngs = Object.keys(a.files).filter((f) => f.endsWith('.png'));
        expect(pngs.length).toBe(5);
        for (const rel of pngs) {
            const buf = fs.readFileSync(path.join(dirA, rel));
            expect(buf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
            let off = 8, width = 0, height = 0;
            const idat: Buffer[] = [];
            while (off < buf.length) {
                const len = buf.readUInt32BE(off);
                const type = buf.toString('latin1', off + 4, off + 8);
                const body = buf.subarray(off + 8, off + 8 + len);
                expect(buf.readUInt32BE(off + 8 + len), `${rel} ${type} CRC`).toBe(crc32(buf.subarray(off + 4, off + 8 + len)));
                if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); }
                if (type === 'IDAT') idat.push(body);
                off += 12 + len;
            }
            expect(zlib.inflateSync(Buffer.concat(idat)).length).toBe((width + 1) * height);
        }
    });

    it('writes PDFs with a consistent cross-reference table', () => {
        const pdfs = Object.keys(a.files).filter((f) => f.endsWith('.pdf'));
        // The board PDFs and the page-area PDFs, and no other.
        const boardPdfs = Object.values(a.boards).filter((b) => b.kind === 'pdf').length;
        expect(boardPdfs).toBe(6);
        expect(Object.keys(a.pageAreas).length).toBe(16);
        expect(pdfs.length).toBe(boardPdfs + Object.keys(a.pageAreas).length);
        for (const rel of pdfs) {
            const text = fs.readFileSync(path.join(dirA, rel)).toString('latin1');
            expect(text.startsWith('%PDF-1.4')).toBe(true);
            const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
            expect(text.slice(startxref, startxref + 4)).toBe('xref');
            const offsets = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
            offsets.forEach((o, i) => expect(text.slice(o, o + 12), `${rel} object ${i + 1}`).toMatch(new RegExp(`^${i + 1} 0 obj\\n`)));
        }
    });

    it('writes the boxes and rotation the manifest states for each page-area PDF', () => {
        const boxOf = (text: string, key: string) => {
            const m = new RegExp(`/${key} \\[([^\\]]+)\\]`).exec(text);
            return m ? m[1].split(' ').map(Number) : null;
        };
        for (const [name, area] of Object.entries(a.pageAreas)) {
            // Each page's own object, in page order (the one that lists them is /Type /Pages).
            const written = fs.readFileSync(path.join(dirA, area.file)).toString('latin1').match(/<< \/Type \/Page \/Parent [^\n]*/g) ?? [];
            expect(written, `${name}: pages written`).toHaveLength(area.pages.length);
            for (const [i, page] of area.pages.entries()) {
                const text = written[i], label = `${name} page ${i + 1}`;
                expect(boxOf(text, 'MediaBox'), `${label} MediaBox`).toEqual(page.media);
                expect(boxOf(text, 'CropBox'), `${label} CropBox`).toEqual(page.crop);
                expect(Number(/\/Rotate (\d+)/.exec(text)?.[1] ?? 0), `${label} Rotate`).toBe(page.rotate);
                // The page area is the CropBox clipped to the MediaBox.
                const [m, c] = [page.media, page.crop ?? page.media];
                expect(page.view, `${label} view`).toEqual([Math.max(m[0], c[0]), Math.max(m[1], c[1]), Math.min(m[2], c[2]), Math.min(m[3], c[3])]);
            }
        }
        // One fixture has two pages, of which only the second has a page area of its own.
        expect(a.pageAreas['crop-second-page'].pages.map((p) => p.crop !== null)).toEqual([false, true]);
        // Every plain board still says exactly what it did before the boxes existed.
        for (const board of Object.values(a.boards)) {
            if (board.kind !== 'pdf') continue;
            const text = fs.readFileSync(path.join(dirA, (board as any).file)).toString('latin1');
            expect(text).not.toMatch(/\/CropBox|\/Rotate/);
            expect(boxOf(text, 'MediaBox')![0]).toBe(0);
        }
    });

    it('records each song\'s word onsets inside the song', () => {
        for (const [name, song] of Object.entries(a.songs)) {
            expect(song.onsets.length, name).toBeGreaterThan(0);
            expect(song.onsets[song.onsets.length - 1], name).toBeLessThan(song.seconds - 1);
            song.onsets.forEach((t, i) => i && expect(t).toBeGreaterThan(song.onsets[i - 1]));
        }
    });
});
