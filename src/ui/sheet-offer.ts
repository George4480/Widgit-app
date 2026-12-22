// The Upload view's offer of a PDF's wider sheet (KD55).
//
// When a PDF is chosen as the board, each of its pages is looked round for artwork the file keeps outside the page
// it shows (src/runtime/pdf-sheet.ts). What that comes to is said on the Songboard card, every time: that nothing is
// cut off, or that part is. It is said in a few words on the card's own line, after "PDF Loaded", so that nothing on
// the view moves to make room. Where part is cut off, the whole of it is said when the teacher starts the project.
// If the page can be read wider they are asked which to use, with both pages drawn side by side: the page as the
// PDF shows it, or the whole sheet. If it cannot (the sheet would be too large to draw), they are told so, and the
// page as the PDF shows it is the one way on. That is the moment the choice is made, because a project's tiles are
// placed on the page it was made from, and asking then takes the keys from nobody who is typing a name. The answer
// is for the project being started and is not kept here: a start that comes to nothing is asked again.
//
// The looking is done in the background and stops nothing: a project started before it has an answer is made from
// the pages as the PDF shows them, without the question.

import type { PageBox } from '../project/model';
import type { PdfReader } from '../runtime/pdf';
import {
    SHEET_KEPT, cardNote, findSheet, pageBoxWords, sheetNote, sheetTitle, summarise,
    type PixelBox, type SheetFound, type SheetPhase, type SheetSummary,
} from '../runtime/pdf-sheet';

/** What the teacher answers: the page as the PDF shows it, or the whole sheet. */
type SheetAnswer = 'page' | 'whole';

/** How long the looking may go on before the card says that it is looking. */
const SAY_LOOKING_AFTER_MS = 500;
/** The longer side of each of the two pictures in the question, in CSS pixels. */
const PREVIEW_SIDE = 260;

/** What the offer is doing and what it holds, for whoever asks (the page's test hooks). */
export interface SheetOfferState {
    phase: SheetPhase;
    /** The name of the PDF looked at. */
    name: string | null;
    /** What was found on each page, once every page has been looked at. */
    pages: SheetFound[];
    /** The page (from 1) the two pictures are of, or null when there are none. */
    previewOf: number | null;
    /** Whether the question is open. */
    asking: boolean;
    /** How many PDFs have been looked round since the page was opened: a PDF still held is not looked at again. */
    looks: number;
    /** What the Songboard card says of the PDF, after "PDF Loaded". */
    said: string;
}

export interface SheetOfferHost {
    /** The PDF the Upload view holds as the board, or null. */
    pdf(): File | null;
    /** Open it for reading its pages. */
    open(file: File): Promise<PdfReader>;
    /** A canvas a page can be drawn on. */
    canvas(width: number, height: number): HTMLCanvasElement;
}

export interface SheetOffer {
    /** The files in the Upload view may have changed: look at the PDF now held, unless it is the one already looked at. */
    refresh(): void;
    /**
     * Before a project is made from `file`. Where it keeps artwork outside its pages the teacher is asked which to
     * use (or told that only the page as the PDF shows it can be used), and `go` is called once they answer; never,
     * if they shut the question without answering. Where there is nothing to say, `go` is called at once, before
     * this returns. `go` is given the page box to read each page to (null for a page that stays as the PDF shows
     * it), or null altogether for the pages as the PDF shows them.
     */
    beforeStart(file: File, go: (pageBoxes: (PageBox | null)[] | null) => void): void;
    state(): SheetOfferState;
}

export function setupSheetOffer(host: SheetOfferHost, root: Document): SheetOffer {
    const el = <T extends HTMLElement>(id: string): T => {
        const found = root.getElementById(id);
        if (!found) throw new Error(`The page has no #${id}.`);
        return found as T;
    };
    // The card's own line. The page writes "PDF Loaded" into it afresh whenever the files change (index.tsx), which
    // takes out whatever else was in it: so what is said here is an element of this module's own, put back after it.
    const status = el('status-songboard');
    const said = root.createElement('span');
    said.id = 'sheet-said';
    said.setAttribute('role', 'status');
    const dialog = el<HTMLDialogElement>('sheet-panel');
    const panelTitle = el('sheet-panel-title');
    const panelFound = el('sheet-panel-found');
    const panelKept = el('sheet-panel-kept');
    const btnPage = el<HTMLButtonElement>('btn-sheet-page');
    const btnWhole = el<HTMLButtonElement>('btn-sheet-whole');
    const btnCancel = el<HTMLButtonElement>('btn-sheet-cancel');
    const wholeWords = el('sheet-whole-words');
    const pageWords = el('sheet-page-words');
    const previewPage = el<HTMLCanvasElement>('sheet-preview-page');
    const previewWhole = el<HTMLCanvasElement>('sheet-preview-whole');

    let file: File | null = null;
    let phase: SheetPhase = 'none';
    let pages: SheetFound[] = [];
    let summary: SheetSummary | null = null;
    let previewOf: number | null = null;
    let looking = 0;      // moves on whenever what is being looked at changes: an answer for an older look is dropped
    let looks = 0;
    /** Whoever is waiting on the open question: told the answer, or null where it was shut without one. */
    let answered: ((given: SheetAnswer | null) => void) | null = null;

    /** What the card says of the PDF it holds: nothing while there is nothing to say. */
    const words = (): string => (file ? cardNote(phase) : '');
    /** What was found, where there is something to say of it when the project is started. */
    const toTell = (): SheetSummary | null => (summary && (phase === 'found' || phase === 'too-large') ? summary : null);

    function show() {
        const text = words();
        if (text === '') said.remove();
        else {
            if (said.parentElement !== status) status.append('. ', said);   // "PDF Loaded. Nothing is cut off."
            if (said.textContent !== text) said.textContent = text;
        }
        const tell = toTell();
        if (tell) panelTitle.textContent = sheetTitle(tell);        // shut, the panel keeps a heading, as the page was written
        panelFound.textContent = tell ? sheetNote(tell, pages.length) : '';
        // Where no page can be read wider there is one way on, and the whole sheet is not on offer.
        const choice = !!tell && tell.wider.length > 0;
        btnWhole.hidden = !choice;
        dialog.classList.toggle('sheet-notice', !choice);
        panelKept.textContent = SHEET_KEPT;
        panelKept.hidden = !choice;
        const first = summary && previewOf !== null ? summary.boxes[previewOf - 1] : null;
        wholeWords.textContent = first ? `${pageBoxWords(first)}${pages.length > 1 ? ` (page ${previewOf})` : ''}` : '';
        pageWords.textContent = tell && pages.length > 1 && previewOf !== null ? `(page ${previewOf})` : '';
    }

    /** One of the two pictures: `part` of what was drawn to look, with the page area outlined where the picture is of more than it. */
    function drawPreview(target: HTMLCanvasElement, drawn: HTMLCanvasElement, part: PixelBox, outline: PixelBox | null) {
        const fit = PREVIEW_SIDE / Math.max(part.width, part.height);
        const density = Math.min(2, Math.max(1, Math.round(root.defaultView?.devicePixelRatio ?? 1)));
        const width = Math.max(1, Math.round(part.width * fit)), height = Math.max(1, Math.round(part.height * fit));
        target.width = width * density;
        target.height = height * density;
        target.style.width = `${width}px`;
        target.style.aspectRatio = `${width} / ${height}`;
        const ctx = target.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(drawn, part.x, part.y, part.width, part.height, 0, 0, target.width, target.height);
        if (!outline) return;
        // The page's own area, as a broken line just inside its edge, on whole pixels so that it is drawn sharp.
        const k = fit * density;
        const left = Math.round((outline.x - part.x) * k) + density / 2, top = Math.round((outline.y - part.y) * k) + density / 2;
        const right = Math.round((outline.x - part.x + outline.width) * k) - density / 2, bottom = Math.round((outline.y - part.y + outline.height) * k) - density / 2;
        ctx.strokeStyle = '#1a1a2e';
        ctx.lineWidth = density;
        ctx.setLineDash([5 * density, 4 * density]);
        ctx.strokeRect(left, top, right - left, bottom - top);
    }

    async function look(of: File, mine: number) {
        const sayLooking = setTimeout(() => {
            if (mine !== looking) return;
            phase = 'looking';
            show();
        }, SAY_LOOKING_AFTER_MS);
        let reader: PdfReader | null = null;
        try {
            reader = await host.open(of);
            const found: SheetFound[] = [];
            let pictured: number | null = null;        // the first page that can be read wider: both pictures are of it
            let shown: number | null = null;           // failing one, the first whose sheet is too large: the page's picture alone
            for (let n = 1; n <= reader.pageCount; n++) {
                if (mine !== looking) return;
                const search = await findSheet(reader, n, host.canvas);
                if (mine !== looking) {
                    search.canvas.width = search.canvas.height = 0;
                    return;
                }
                found.push(search.found);
                if (search.found.kind === 'sheet' && pictured === null) {
                    // The two pictures are made now, from what was drawn to look, and that drawing is then let go.
                    const { area, scale } = search, box = search.found.pageBox;
                    const wider: PixelBox = {
                        x: area.x - Math.round(box.left * scale), y: area.y - Math.round(box.top * scale),
                        width: area.width + Math.round((box.left + box.right) * scale), height: area.height + Math.round((box.top + box.bottom) * scale),
                    };
                    drawPreview(previewPage, search.canvas, area, null);
                    drawPreview(previewWhole, search.canvas, wider, area);
                    pictured = n;
                } else if (search.found.kind === 'too-large' && pictured === null && shown === null) {
                    // No page can be read wider so far: the page as the PDF shows it is pictured, as the one way on.
                    drawPreview(previewPage, search.canvas, search.area, null);
                    shown = n;
                }
                search.canvas.width = search.canvas.height = 0;
            }
            pages = found;
            summary = summarise(found);
            previewOf = pictured ?? shown;
            phase = summary.wider.length > 0 ? 'found' : summary.tooLarge.length > 0 ? 'too-large' : 'nothing';
        } catch (error) {
            if (mine !== looking) return;
            console.error(error);
            pages = [];
            summary = null;
            previewOf = null;
            phase = 'failed';
        } finally {
            clearTimeout(sayLooking);
            if (reader) await reader.destroy().catch(() => undefined);
        }
        if (mine === looking) show();
    }

    /** Shut the question, telling whoever waits on it what was answered. */
    function settle(given: SheetAnswer | null) {
        const waiting = answered;
        answered = null;
        if (dialog.open) dialog.close();
        waiting?.(given);
    }

    /** Open the question; the promise is the answer, or null where it was shut without one. */
    function ask(): Promise<SheetAnswer | null> {
        if (answered) settle(null);                // one question at a time: an older one is shut unanswered
        show();
        return new Promise((resolve) => {
            answered = resolve;
            dialog.showModal();
        });
    }

    function refresh() {
        const held = host.pdf();
        if (held === file) { show(); return; }            // the card's line was written afresh: what is said goes back on it
        if (answered) settle(null);                // the PDF the question was about is no longer the one held
        file = held;
        looking++;
        phase = 'none';
        pages = [];
        summary = null;
        previewOf = null;
        show();
        if (!held) return;
        looks++;
        void look(held, looking);
    }

    btnPage.addEventListener('click', () => settle('page'));
    btnWhole.addEventListener('click', () => settle('whole'));
    btnCancel.addEventListener('click', () => settle(null));
    // Escape, and anything else that shuts the dialog without a press of one of its buttons, is no answer.
    dialog.addEventListener('close', () => { if (answered) settle(null); });
    show();
    return {
        refresh,
        beforeStart: (of, go) => {
            const found = of === file ? toTell() : null;
            if (!found) { go(null); return; }
            void ask().then((given) => {
                if (given === 'whole' && found.wider.length > 0) go(found.boxes.map((b) => (b ? { ...b } : null)));
                else if (given === 'page') go(null);
            });
        },
        state: () => ({
            phase, name: file ? file.name : null, pages: pages.map((p) => JSON.parse(JSON.stringify(p))), previewOf, asking: answered !== null, looks, said: words(),
        }),
    };
}
