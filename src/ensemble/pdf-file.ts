// A PDF whose every page is one picture of a whole sheet of paper: what a piece's printed pages are (make-paper.ts).
//
// It is written here, and not by the library that the boards' PDFs are made with. That one takes a picture apart and
// packs it again before it puts it in, which for pages as fine as these was most of the wait (a second for each, and
// several on a slow tablet), and it has to be fetched first. Here a picture is packed once, by the browser, and put in as
// it is. What there is to write round it is little: the pages, where each picture goes, and where everything is.

import type { PrintedPage } from '../runtime/paper';

/** A page of the file: its paper, and where its picture goes on it (src/runtime/paper.ts); the picture's size in pixels; and the picture. */
export interface SheetPage {
    readonly paper: PrintedPage;
    readonly width: number;
    readonly height: number;
    /** Three bytes a pixel, red, green and blue, a row after a row from the top, packed by deflate; or a whole JPEG. */
    readonly data: Blob;
    readonly packed: 'deflate' | 'jpeg';
}

const FILTER = { deflate: 'FlateDecode', jpeg: 'DCTDecode' } as const satisfies Record<SheetPage['packed'], string>;

/** Words as a PDF has them, whatever letters they are of: their UTF-16 numbers. */
const words = (text: string): string => `<FEFF${Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;

/** The file. `title` is what a reader of it is told that it is, and what its window is called. */
export function pdfOf(title: string, pages: readonly SheetPage[]): Blob {
    const file: Blob[] = [], starts: number[] = [];
    let length = 0;
    const put = (part: string | Blob): void => { const bytes = new Blob([part]); file.push(bytes); length += bytes.size; };
    /** The next of the file's objects: they are numbered from 1 as they come. */
    const object = (entries: string, stream?: Blob): void => {
        starts.push(length);
        put(`${starts.length} 0 obj\n<< ${entries}${stream ? ` /Length ${stream.size}` : ''} >>\n`);
        if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
        put('endobj\n');
    };
    /** A page is three objects, after the file's own three: the page, what is painted on it, and its picture. */
    const pageAt = (i: number): number => 4 + 3 * i;

    // (The second line says, to whatever carries the file, that it is not all plain letters.)
    put('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
    object('/Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >>');
    object(`/Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageAt(i)} 0 R`).join(' ')}]`);
    object(`/Title ${words(title)}`);
    pages.forEach(({ paper, width, height, data, packed }, i) => {
        const { x, y, width: w, height: h } = paper.picture, n = pageAt(i);
        const at = (points: number): string => points.toFixed(2);
        object(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${at(paper.width)} ${at(paper.height)}] /Contents ${n + 1} 0 R /Resources << /XObject << /Sheet ${n + 2} 0 R >> >>`);
        // A picture is one by one until it is made as large as it is to be. A PDF measures up from the foot of the page.
        object('', new Blob([`q ${at(w)} 0 0 ${at(h)} ${at(x)} ${at(paper.height - y - h)} cm /Sheet Do Q`]));
        object(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${FILTER[packed]}`, data);
    });
    // Where each object begins, which a reader goes by. Each line is 20 bytes, as it must be.
    const table = length;
    put(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`);
    put(`trailer\n<< /Size ${starts.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
    return new Blob(file, { type: 'application/pdf' });
}
