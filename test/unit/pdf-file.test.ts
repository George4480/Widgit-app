// The PDF a piece's printed pages are saved as (src/ensemble/pdf-file.ts): one picture to a page, written whole and by
// hand. It is read back twice. By another program, pdf.js, as a reader would open it: the papers, where each picture lies
// and which way up, what is in it, dot by dot, and what the file is called. And byte by byte, for what a forgiving reader
// mends without a word: where each object is said to begin, how long each picture is said to be, and the table's own lines.
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { pdfOf, type SheetPage } from '../../src/ensemble/pdf-file';

const A4 = { long: 841.89, short: 595.28 } as const;
/** Dots with no two rows, and no two columns, the same: turned or mirrored, or a byte out, they are other dots. */
const dots = (width: number, height: number): Uint8Array => Uint8Array.from({ length: 3 * width * height }, (_, i) => {
    const at = Math.floor(i / 3), x = at % width, y = Math.floor(at / width);
    return [x * 7 + 1, y * 11 + 2, (x * y) % 251][i % 3] % 256;
});
const packedPage = (width: number, height: number, paper: SheetPage['paper']): SheetPage => ({ paper, width, height, data: new Blob([deflateSync(dots(width, height))]), packed: 'deflate' });
const wide: SheetPage['paper'] = { width: A4.long, height: A4.short, orientation: 'landscape', picture: { x: 0, y: 0, width: A4.long, height: A4.short } };
const tall: SheetPage['paper'] = { width: A4.short, height: A4.long, orientation: 'portrait', picture: { x: 0, y: 0, width: A4.short, height: A4.long } };

/** The file as another program reads it: each page's paper and its one picture, with its dots, and what the file is called. */
async function read(file: Blob) {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), stopAtErrors: true });
    try {
        const doc = await task.promise, { info } = await doc.getMetadata(), pages: { view: number[]; at: number[]; width: number; height: number; dots: number[] }[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n), { fnArray, argsArray } = await page.getOperatorList();
            const of = (fn: number) => argsArray.filter((_: unknown, i: number) => fnArray[i] === fn);
            const [[name]] = of(pdfjs.OPS.paintImageXObject), [at] = of(pdfjs.OPS.transform);
            const picture: any = await new Promise((give) => { page.objs.get(name, give); });
            expect([of(pdfjs.OPS.paintImageXObject).length, of(pdfjs.OPS.transform).length, picture.kind]).toEqual([1, 1, pdfjs.ImageKind.RGB_24BPP]);
            pages.push({ view: page.view, at: [...at], width: picture.width, height: picture.height, dots: [...picture.data] });
        }
        return { title: info.Title, version: info.PDFFormatVersion, pages, shown: await doc.getViewerPreferences() };
    } finally {
        await task.destroy();
    }
}
/** The file's bytes as letters, one for each. */
const lettersOf = async (file: Blob): Promise<string> => Buffer.from(await file.arrayBuffer()).toString('latin1');

describe('a file of whole pages, each one picture', () => {
    it('is a PDF, and opens in another program with each page\'s paper and every dot of its picture where it was', async () => {
        const file = pdfOf('Example piece', [packedPage(31, 22, wide), packedPage(22, 31, tall), packedPage(5, 9, tall)]);
        expect(file.type).toBe('application/pdf');
        const { title, version, pages, shown } = await read(file);
        expect([title, version, pages.length]).toEqual(['Example piece', '1.4', 3]);
        // A reader's window is called what the piece is, and not what the file happens to be named.
        expect([...shown]).toEqual([['DisplayDocTitle', true]]);
        expect(pages.map((p) => p.view)).toEqual([[0, 0, A4.long, A4.short], [0, 0, A4.short, A4.long], [0, 0, A4.short, A4.long]]);
        // As large as the paper, from its bottom left corner; and neither turned nor mirrored.
        expect(pages.map((p) => p.at)).toEqual([[A4.long, 0, 0, A4.short, 0, 0], [A4.short, 0, 0, A4.long, 0, 0], [A4.short, 0, 0, A4.long, 0, 0]]);
        expect(pages.map((p) => [p.width, p.height])).toEqual([[31, 22], [22, 31], [5, 9]]);
        for (const [i, [w, h]] of [[31, 22], [22, 31], [5, 9]].entries()) expect(pages[i].dots).toEqual([...dots(w, h)]);
    });
    it('a picture that does not fill its paper is as far from the top as is said, though a PDF measures from the foot', async () => {
        const { pages } = await read(pdfOf('One', [packedPage(4, 3, { width: 600, height: 800, orientation: 'portrait', picture: { x: 100, y: 50, width: 200, height: 150 } })]));
        expect(pages[0].at).toEqual([200, 0, 0, 150, 100, 800 - 50 - 150]);
    });
    it('is called what the piece is, whatever letters that is in, and whatever a PDF would take for the end of a word', async () => {
        for (const title of ["Mama don't allow", 'Fête (été) \\ 2 >> <<', 'Пісня', '春の歌', 'Sing! 🎵🥁', '(', ')', 'a\nb']) expect((await read(pdfOf(title, [packedPage(2, 2, tall)]))).title).toBe(title);
    });
    it('a photograph\'s file goes in as it is, every byte, whatever is in it', async () => {
        // Bytes that say, among them, that they are over: how long they are is what counts.
        const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from('\nendstream\nendobj\n7 0 obj\n%%EOF\n'), Buffer.from([0, 13, 10, 255, 0xff, 0xd9])]);
        const letters = await lettersOf(pdfOf('Photograph', [{ paper: tall, width: 40, height: 30, data: new Blob([bytes]), packed: 'jpeg' }]));
        const head = '/Type /XObject /Subtype /Image /Width 40 /Height 30 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', at = letters.indexOf(head);
        expect(at).toBeGreaterThan(0);
        const start = letters.indexOf('stream\n', at) + 7;
        expect(letters.slice(at, start)).toBe(`${head} /Length ${bytes.length} >>\nstream\n`);
        expect(letters.slice(start, start + bytes.length)).toBe(bytes.toString('latin1'));
        expect(letters.slice(start + bytes.length)).toMatch(/^\nendstream\nendobj\nxref\n/);
    });
});

describe('its own table of where everything is', () => {
    for (const count of [1, 2, 40]) {
        it(`${count} ${count === 1 ? 'page' : 'pages'}: every object begins where the table says, and the table where the file's end says; each line of it is twenty bytes`, async () => {
            const letters = await lettersOf(pdfOf('Table', Array.from({ length: count }, (_, i) => packedPage(3 + i, 5, i % 2 === 0 ? wide : tall))));
            expect(letters.startsWith('%PDF-1.4\n%')).toBe(true);
            // Something that carries files must see that this one is not letters alone.
            expect([...letters.slice(10, 14)].every((c) => c.charCodeAt(0) > 127)).toBe(true);
            const [, table] = /startxref\n(\d+)\n%%EOF\n$/.exec(letters)!, from = Number(table), objects = 3 + 3 * count;
            const head = `xref\n0 ${objects + 1}\n`;
            expect(letters.slice(from, from + head.length)).toBe(head);
            const lines = Array.from({ length: objects + 1 }, (_, i) => letters.slice(from + head.length + 20 * i, from + head.length + 20 * (i + 1)));
            expect(lines[0]).toBe('0000000000 65535 f \n');
            for (const [i, line] of lines.slice(1).entries()) {
                expect(line).toMatch(/^\d{10} 00000 n \n$/);
                const at = Number(line.slice(0, 10)), name = `${i + 1} 0 obj\n`;
                expect(letters.slice(at, at + name.length)).toBe(name);
            }
            expect(letters.slice(from + head.length + 20 * (objects + 1))).toBe(`trailer\n<< /Size ${objects + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${from}\n%%EOF\n`);
            // Each stream is as long as it says it is.
            const said = [...letters.matchAll(/\/Length (\d+) >>\nstream\n/g)];
            expect(said).toHaveLength(2 * count);
            for (const m of said) expect(letters.slice(m.index + m[0].length + Number(m[1])).startsWith('\nendstream\nendobj\n')).toBe(true);
        });
    }
});
