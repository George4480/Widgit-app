// A piece as a PDF to print, made in the browser: the pages that src/ensemble/paper.ts sets out and draws, each a picture
// of a whole sheet of A4, one after another in a file (pdf-file.ts).

import { cardPicture, lanePicture, loadLanePictures } from '../lanes/pictures';
import type { Picture } from '../lanes/draw';
import type { Arrangement } from '../music/arrangement';
import { FastRenderCancelled } from '../render';
import { printedPage } from '../runtime/paper';
import { LOOK, fetched } from './elements';
import { NotMade, make, noPictures, unlessStopped, type Making } from './making';
import { cardsOfPaper, drawSheet, sheetsOf, type PaperLook, type Sheet } from './paper';
import { pdfOf, type SheetPage } from './pdf-file';
import everyone from './pictures/everyone.png?url';
import tempo from './pictures/tempo.png?url';

/** The pixels of a sheet's picture to one of the page's: 288 to the inch, so that the small notes of a score have clean edges on paper. */
export const FINE = 3;
/** The rows of a picture that are packed at a time. Between one time and the next the page is drawn, and Stop is answered. */
const ROWS = 256;
/** How good a JPEG is, where a sheet has to be one: at this, and this fine, no eye tells it from the sheet, and the file is half what the best would make it. */
const JPEG = 0.95;

/** Let the page draw, and hear a press. (By a message to itself: a page out of sight is given a timer only once a second.) */
const breathe = (): Promise<void> => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); resolve(); };
    port2.postMessage(null);
});

const logos = new Map<string, Promise<Picture>>();
/** One of the page's own pictures, by its address, as a canvas draws it. One that did not come is asked for again when it is next wanted. */
function logo(address: string): Promise<Picture> {
    let coming = logos.get(address);
    if (!coming) {
        const image = new Image();
        image.src = address;
        coming = image.decode().then(() => ({ image, width: image.naturalWidth, height: image.naturalHeight }));
        coming.catch(() => { logos.delete(address); });
        logos.set(address, coming);
    }
    return coming;
}

/**
 * A canvas for the sheets, and what draws a page on it. Every picture they show is there before the first is drawn: one
 * that could not be fetched would be left out without a word.
 */
export async function printerOf(arr: Arrangement, sheets: readonly Sheet[], signal: AbortSignal): Promise<{ readonly canvas: HTMLCanvasElement; readonly print: (sheet: Sheet) => void }> {
    const cards = cardsOfPaper(arr, sheets);
    const [people, metronome] = await unlessStopped(signal, Promise.all([fetched(logo(everyone)), fetched(logo(tempo)), fetched(loadLanePictures(cards))]));
    if (!people || !metronome || cards.some((id) => !cardPicture(id)) || (['rhythm', 'notation', 'pitch'] as const).some((lane) => !lanePicture(lane))) throw new NotMade(noPictures('PDF'));
    const look: PaperLook = { ...LOOK, everyone: people, tempo: metronome };
    const canvas = document.createElement('canvas');
    // (What is drawn is read back, all of it: a browser that is told so keeps it where it can be read at once.)
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
    return {
        canvas,
        print(sheet) {
            // (To give a canvas a size is to clear it, and to undo whatever was set of it.)
            canvas.width = sheet.width * FINE;
            canvas.height = sheet.height * FINE;
            ctx.scale(FINE, FINE);
            drawSheet(ctx, arr, sheet, look);
        },
    };
}

/** What is on the canvas, packed for the file. Nothing of it is lost; but a browser from before May 2023 may have nothing to pack it with, and there it is a JPEG. */
async function packed(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Pick<SheetPage, 'data' | 'packed'>> {
    if (typeof CompressionStream !== 'function') {
        const data = await new Promise<Blob | null>((give) => { canvas.toBlob(give, 'image/jpeg', JPEG); });
        if (data === null) throw new Error('The sheet could not be read.');
        return { data, packed: 'jpeg' };
    }
    const { width, height } = canvas, ctx = canvas.getContext('2d')!;
    const { readable, writable } = new CompressionStream('deflate'), data = new Response(readable).blob(), into = writable.getWriter();
    // (What comes of it is asked for at the end. Were it to go wrong before that, it is the writing that says so.)
    data.catch(() => {});
    for (let y = 0; y < height; y += ROWS) {
        if (signal.aborted) { await into.abort(); throw new FastRenderCancelled(); }
        const seen = ctx.getImageData(0, y, width, Math.min(ROWS, height - y)).data, colours = new Uint8Array((seen.length / 4) * 3);
        for (let i = 0, j = 0; i < seen.length; i += 4) { colours[j++] = seen[i]; colours[j++] = seen[i + 1]; colours[j++] = seen[i + 2]; }
        await into.write(colours);
        await breathe();
    }
    await into.close();
    return { data: await data, packed: 'deflate' };
}

/**
 * A PDF of one part's own pages, by the part's id; or, for null, of the whole piece: the score, and then every part's
 * (sheetsOf). `called` is what whoever opens it is told that it is, and `pages` how many it has. It ends as every making
 * does (making.ts).
 */
export const makePaper = (arr: Arrangement, part: string | null, called: string, { signal, onProgress }: Making): Promise<{ readonly file: Blob; readonly pages: number }> => make('PDF', signal, async () => {
    const sheets = sheetsOf(arr, part), { canvas, print } = await printerOf(arr, sheets, signal), pages: SheetPage[] = [];
    try {
        for (const sheet of sheets) {
            print(sheet);
            pages.push({ paper: printedPage(sheet.width, sheet.height, 'made'), width: canvas.width, height: canvas.height, ...await unlessStopped(signal, packed(canvas, signal)) });
            onProgress(pages.length / sheets.length);
        }
    } finally {
        // (A tablet has little room for canvases, and gives this one's back only when it is told to.)
        canvas.width = canvas.height = 0;
    }
    return { file: pdfOf(called, pages), pages: pages.length };
});
