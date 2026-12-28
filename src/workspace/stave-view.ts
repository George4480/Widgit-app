// See it on the stave: a read-only view of a board of cards as the stave writes it, over the video's page.
//
// Pitch's Create makes a board from bells, hand signs or written note cards; this shows the same notes on a treble
// stave, each as long as its card is held, with its pitch written under it (src/teach/board-stave.ts reads the board's
// music; src/notation/stave-page.ts draws it). A board has no bars, so the stave has no time signature and no bar
// lines, and the view says so. The lines are cut to fit the view (freeLinesOf): as few as it allows at a size that can
// be read, drawn again when its room changes.
//
// It owns no editor, route, project or audio: it reads the music it is given and writes nothing back. How it opens,
// closes, keeps the keys and answers the browser's Back is practice-view.ts.

import { STAVE_PAGE, freeLinesOf, keyOfTune } from '../notation/stave-board';
import { paintScene, sceneUpTo, staveScene } from '../notation/stave-page';
import { boardSummary, noteWords, type BoardOnStave } from '../teach/board-stave';
import { practiceView } from './practice-view';

type Read = Extract<BoardOnStave, { ok: true }>;

export function staveView(dialog: HTMLDialogElement) {
    const title = dialog.querySelector<HTMLElement>('#stave-view-title')!;
    const summary = dialog.querySelector<HTMLElement>('#stave-view-summary')!;
    const back = dialog.querySelector<HTMLButtonElement>('#stave-view-back')!;
    const paper = dialog.querySelector<HTMLElement>('#stave-view-paper')!;
    const canvas = dialog.querySelector<HTMLCanvasElement>('#stave-view-canvas')!;
    const list = dialog.querySelector<HTMLElement>('#stave-view-notes')!;
    const ctx = canvas.getContext('2d');
    let read: Read | undefined;

    const paint = () => {
        if (!read || !ctx || !dialog.open) return;
        const style = getComputedStyle(paper);
        const room = paper.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        if (room <= 0) return;
        const { layout, frame, scale } = freeLinesOf(keyOfTune(read.tune), read.beats, room);
        const dpr = window.devicePixelRatio || 1;
        const cssW = Math.round(frame.width * scale), cssH = Math.round(frame.height * scale);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;
        const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        // What the view shows of the page, for anything that measures it: the beats a line holds, and its lines.
        canvas.dataset.perLine = String(layout.perLine);
        canvas.dataset.lines = String(layout.lines);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        // The frame's corner at the canvas's, a page pixel `scale` of the view's: the scene is in the page's pixels.
        const k = (scale * w) / cssW, ky = (scale * h) / cssH;
        ctx.setTransform(k, 0, 0, ky, -frame.x * k, -frame.y * ky);
        paintScene(ctx, sceneUpTo(staveScene(read.tune, 0, {}, layout), read.beats));
    };
    let painting = 0;
    const paintSoon = () => {
        if (painting) return;
        painting = requestAnimationFrame(() => { painting = 0; paint(); });
    };
    // The pitches are Andika, bold: drawn again once it has loaded (until then in the page's other fonts).
    const fonts = document.fonts?.load(`700 ${Math.round(STAVE_PAGE.name.size * STAVE_PAGE.space)}px Andika`).catch(() => undefined) ?? Promise.resolve();
    new ResizeObserver(paintSoon).observe(paper);

    // The view on its own history entry, closed by the browser's Back, with the keys its own (practice-view.ts).
    const view = practiceView(dialog, { mark: 'staveView', from: title, back, stop: () => {}, clear: () => { read = undefined; list.replaceChildren(); } });

    return {
        close: () => view.close(),
        /** Show a board as the stave writes it (boardOnStave's reading of its music). */
        open(board: Read): void {
            read = board;
            summary.textContent = boardSummary(board);
            list.replaceChildren(...board.notes.map((n) => Object.assign(document.createElement('li'), { textContent: noteWords(n) })));
            view.show();
            paint();
            void fonts.then(paintSoon);
        },
    };
}
