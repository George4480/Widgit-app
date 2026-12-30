// Notation's Create: the board is written on the stave (the owner's third mock-up, approved on 20 December 2026).
//
// The Define view of /resource-creator-notation/ shows a page of treble stave instead of a grid of cards. Each beat is a
// small dashed box, a little wider than its note, and the blue box is where the next note goes. Beside the board (under
// it on a phone) are the eight pitch keys, ◀ ▶ and Rest, how long a new note is held, the time, the key, the bell colours
// and "Show the pitch". What each does to the tune is src/notation/stave-editor.ts, and the page is drawn by
// src/notation/stave-page.ts. Make my video cuts the board's pictures from that drawing, times them
// (src/teach/compile-stave.ts) and opens the project through the door the other makers use; the Audio panel on the Result
// view (make-board.ts) has it made again with the audio chosen. This file is the part that is about the page: the
// controls, the board's canvas, the pointer and the keys, and what is said.
//
// It is fetched only on Notation's Create (make-board.ts imports it there).

import { toRhythm, type PitchDefinition } from '../music/pitch';
import {
    BELL_COLOURS, HIGHEST_STEP, NOTE_NAMES, STAVE_KEYS, STAVE_PAGE, STEPS, TIMES, bellColourOf, boxOf, countInFor, eventsOf, headKindOf, hitOf,
    isBeatsPerBar, keyLabelOf, keyOfTune, layoutOf, lengthOf, lineBandOf, pagesOf, pitchNameOf, tuneOf, type StaveTune,
} from '../notation/stave-board';
import {
    act, canRedo, canUndo, describeBox, newEditor, redo, spokenNoteOf, stepOfKey, undo, type Editor, type EditorAction,
} from '../notation/stave-editor';
import { REST_PATH, paintScene, staveScene, type SceneMarks } from '../notation/stave-page';
import type { BoardResource } from '../project/resources';
import { BoardError, type BoardMarks, type BoardInput } from '../teach/compile-board';
import { PICTURE_SCALE, compileStave, stavePlaces, staveMusicOf, type StavePlace } from '../teach/compile-stave';
import { noteTheKeyboard } from '../exercises/keyboard-ring';
import type { ResourceSet } from '../teach/resource-sets';
import { printedPage } from '../runtime/paper';
import type { MakeDoor, MakeResult, MakerShared, OwnMaker } from './make-door';
import { noteSvg } from './note-svg';
import { openMade, type SetDoor } from './open-made';
import { pitchPractice } from './pitch-practice';
import { rhythmPractice, type PractiseShown } from './rhythm-practice';
import { sendToEnsemble } from './send-board';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const beatsText = (beats: number) => `${beats} ${beats === 1 ? 'beat' : 'beats'}`;
/** The board's tune as it is compared: what it sounds like and how it is shown. */
const tuneKey = (t: StaveTune) => JSON.stringify([t.time, t.tonic, t.colours, t.names, eventsOf(t)]);
/** What is said to a press on a tile that has no tune to work on. */
const NOTHING_YET = 'Write a note on the stave first.';
/** The largest the board is drawn on screen, page pixels to screen pixels. */
const MOST = 1.25;

/** Open Notation's Create on the stave: a blank board, the panel beside it, and the Audio panel for the video. */
export async function prepareStave(door: MakeDoor, set: ResourceSet, shared: MakerShared): Promise<MakeResult> {
    const view = byId('define-symbols-view'), root = byId('stave-maker');
    const frame = byId('stave-board'), canvas = byId<HTMLCanvasElement>('stave-canvas'), tip = byId('stave-tip');
    const pagesRow = byId('stave-pages'), pageLabel = byId('stave-page-label');
    const pageBack = byId<HTMLButtonElement>('stave-page-back'), pageOn = byId<HTMLButtonElement>('stave-page-on');
    const said = byId('stave-said'), refused = byId('stave-refused'), keys = byId('stave-keys');
    const back = byId<HTMLButtonElement>('stave-back'), on = byId<HTMLButtonElement>('stave-on'), rest = byId<HTMLButtonElement>('stave-rest');
    const lengths = byId('stave-lengths'), time = byId<HTMLSelectElement>('stave-time'), key = byId<HTMLSelectElement>('stave-key');
    const colours = byId<HTMLInputElement>('stave-colours'), names = byId<HTMLInputElement>('stave-names');
    const go = byId<HTMLButtonElement>('btn-stave-video'), pdf = byId<HTMLButtonElement>('btn-stave-pdf');
    const ctx = canvas?.getContext('2d');
    if (!view || !root || !frame || !canvas || !ctx || !tip || !pagesRow || !pageLabel || !pageBack || !pageOn || !said || !refused || !keys
        || !back || !on || !rest || !lengths || !time || !key || !colours || !names || !go || !pdf) {
        return { ok: false, message: 'This page cannot make a board.' };
    }

    let editor: Editor = newEditor();
    /** A note not yet written, where a click would write it (a mouse or pen over the board). */
    let ghost: SceneMarks['ghost'];
    /** The tune of the video on show, which the Audio panel has made again; null where none was made from the stave. */
    let shown: StaveTune | null = null;
    /** The tune being made into a video, while its project opens. */
    let making: StaveTune | null = null;
    /** Page pixels to the screen's (CSS) pixels. */
    let scale = 0;

    const say = (text: string) => {
        if (!text) return;
        door.say(text);
        said.textContent = text;
        refused.hidden = true;
    };
    /**
     * Say why a press on one of the tiles under the panel came to nothing: beside the tiles, where whoever pressed is
     * looking. (The stave's own line is far above them on a phone. To bring it into sight would put the stave's keys under
     * the finger, and the second of two quick taps would write a note.)
     */
    const refuse = (text: string) => {
        door.say(text);
        refused.textContent = text;
        refused.hidden = false;
        refused.scrollIntoView({ block: 'nearest' });
    };
    // The time signature and the pitches are Andika, bold: drawn once it is loaded (until then in the page's other fonts).
    const fonts = document.fonts?.load(`700 ${Math.round(STAVE_PAGE.name.size * STAVE_PAGE.space)}px Andika`).catch(() => undefined) ?? Promise.resolve();

    /**
     * The tune as the board's music, kept with the project: none until a note is written. A tune the stave writes is
     * music at every tempo and count-in (MAX_TUNE_BEATS), so no tune written is let go.
     */
    const music = (tune: StaveTune): BoardResource | null => (tune.notes.some((n) => n.step !== null)
        ? staveMusicOf(tune, { title: set.boardTitle, tempo: shared.audio.tempo, sound: shared.audio.sound, beat: shared.audio.beat, countIn: shared.audio.countIn })
        : null);

    // Practise: the tune in one of two views, over the stave. Its rhythm, beat by beat, without its pitches; or its
    // pitches in order, without its rhythm, in the sound its video is made with. The panel's one tile opens the rhythm;
    // each view has the way to the other, which shows the same tune (the first is shut before the second opens, so there
    // is one view on show and one history entry: practice-view.ts).
    const rhythmDialog = byId<HTMLDialogElement>('rhythm-practice'), pitchDialog = byId<HTMLDialogElement>('pitch-practice');
    const practice = rhythmDialog && rhythmPractice(rhythmDialog), pitches = pitchDialog && pitchPractice(pitchDialog);
    const closeViews = () => {
        if (rhythmDialog?.open) practice?.close();
        if (pitchDialog?.open) pitches?.close();
    };
    /** Show the tune as `open` shows it, or say why it cannot be. */
    const practise = (open: (tune: PitchDefinition) => PractiseShown, cannot: string) => {
        try {
            const board = music(editor.state.tune);
            if (!board) { refuse(NOTHING_YET); return; }
            const shown = open(board.definition as PitchDefinition);
            if (shown.ok === false) refuse(shown.message);
        } catch (error) {
            refuse(error instanceof BoardError ? error.message : cannot);
        }
    };
    const trigger = byId<HTMLButtonElement>('btn-stave-practise');
    if (trigger && practice && pitches) {
        const steady = rhythmDialog!.querySelector<HTMLInputElement>('#rhythm-practice-beat');
        const asRhythm = (beat: boolean) => practise((tune) => practice.open(toRhythm(tune), beat), 'This tune cannot be shown as a rhythm here.');
        const asPitch = () => practise((tune) => pitches.open(tune, shared.audio.sound), 'This tune\'s pitches cannot be shown here.');
        // Opened from the panel, the steady beat is as the tune's Audio setting is; come back to from the pitches, it is as
        // it was left.
        let beatLeft = shared.audio.beat;
        trigger.onclick = () => asRhythm(shared.audio.beat);
        const toPitch = byId<HTMLButtonElement>('rhythm-practice-as-pitch'), toRhythmView = byId<HTMLButtonElement>('pitch-practice-as-rhythm');
        if (toPitch) toPitch.onclick = () => { beatLeft = steady?.checked ?? shared.audio.beat; practice.close(); asPitch(); };
        if (toRhythmView) toRhythmView.onclick = () => { pitches.close(); asRhythm(beatLeft); };
        // The stave taken off the page takes the view over it with it. (A video whose sound was changed is made again, and
        // opens when it is ready: by then the teacher may be back at the stave, and practising.)
        new MutationObserver(() => { if (view.style.display === 'none') closeViews(); }).observe(view, { attributes: true, attributeFilter: ['style'] });
    }

    // Use in Ensemble: the tune's music, sent to the Ensemble page as a part (send-board.ts), in the press itself.
    const send = byId<HTMLButtonElement>('btn-stave-ensemble');
    if (send) {
        send.onclick = (e) => {
            if (e.detail > 1) return;                                                           // the rest of a double click sends nothing more
            try {
                const board = music(editor.state.tune);
                if (!board) { refuse(NOTHING_YET); return; }
                const sent = sendToEnsemble(board, 0);
                (sent.ok ? say : refuse)(sent.says);
            } catch (error) {
                refuse(error instanceof BoardError ? error.message : 'This tune cannot be used in a piece as it is.');
            }
        };
    }

    // ---- Drawing the board ----

    const layoutNow = () => { const { tune } = editor.state; return layoutOf(tune.time, keyOfTune(tune)); };
    const pageNow = () => Math.floor(editor.state.cursor / layoutNow().perPage);

    /** The board drawn as large as its frame is wide (up to MOST); false where the frame is not showing. */
    const fit = (): boolean => {
        const style = getComputedStyle(frame);
        const room = frame.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        if (room <= 0) return false;
        const next = Math.min(MOST, room / STAVE_PAGE.width);
        if (Math.abs(next - scale) < 0.001) return false;
        scale = next;
        return true;
    };

    const paint = () => {
        if (scale <= 0) return;
        const { tune, cursor } = editor.state;
        const page = pageNow();
        const dpr = window.devicePixelRatio || 1;
        const cssW = Math.round(STAVE_PAGE.width * scale), cssH = Math.round(STAVE_PAGE.height * scale);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;
        const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        ctx.setTransform(w / STAVE_PAGE.width, 0, 0, h / STAVE_PAGE.height, 0, 0);
        const onPage = ghost && Math.floor(ghost.index / layoutNow().perPage) === page ? { ghost } : {};
        paintScene(ctx, staveScene(tune, page, { next: cursor, ...onPage }));
    };

    let painting = 0;
    const paintSoon = () => {
        if (painting) return;
        painting = requestAnimationFrame(() => { painting = 0; paint(); });
    };

    /** Scroll the board so the blue box's line is in view. */
    const follow = () => {
        if (scale <= 0) return;
        const band = lineBandOf(boxOf(layoutNow(), editor.state.cursor).line);
        const top = canvas.offsetTop + band.y * scale, bottom = top + band.height * scale;
        if (top < frame.scrollTop) frame.scrollTop = top;
        else if (bottom > frame.scrollTop + frame.clientHeight) frame.scrollTop = Math.min(top, bottom - frame.clientHeight);
    };

    /** The pitch keys, the menus and the switches as the board is (Undo can change any of them), and the board drawn. */
    const show = (scroll: boolean) => {
        const { tune, cursor } = editor.state;
        const k = keyOfTune(tune);
        keys.classList.toggle('is-coloured', tune.colours);
        for (const b of keys.querySelectorAll<HTMLButtonElement>('button[data-step]')) {
            const step = Number(b.dataset.step);
            const name = pitchNameOf(step, k);
            b.replaceChildren(...(step === HIGHEST_STEP ? [Object.assign(document.createElement('small'), { textContent: 'High' }), name] : [name]));
            b.setAttribute('aria-label', capital(spokenNoteOf(step, k)));
            b.style.setProperty('--bell', bellColourOf(step, k));
        }
        for (const choice of lengths.querySelectorAll<HTMLInputElement>('input[name="stave-length"]')) choice.checked = Number(choice.value) === editor.state.hold;
        time.value = String(tune.time);
        key.value = String(tune.tonic);
        colours.checked = tune.colours;
        names.checked = tune.names;
        const layout = layoutNow();
        const pages = pagesOf(tune, layout, cursor), page = pageNow();
        pagesRow.hidden = pages <= 1;
        pageLabel.textContent = `Page ${page + 1} of ${pages}`;
        pageBack.disabled = page === 0;
        pageOn.disabled = page + 1 >= pages;
        const where = describeBox(tune, cursor);
        frame.setAttribute('aria-label', `Stave. The blue box: ${where.charAt(0).toLowerCase()}${where.slice(1)}`);
        paint();
        if (scroll) follow();
    };

    // ---- Changing the tune ----

    let refreshHistory = () => {};
    /** The Audio panel shown as `shared.audio` is, after the stave changes it (set when the panel is wired, below). */
    let showAudio = () => {};
    /** After a change, an undo or a redo: what was said, the tune kept with the project, the buttons and the board. */
    const after = (before: StaveTune, text: string) => {
        say(text);
        const { tune } = editor.state;
        // A new time (Undo and Redo too): a count-in in whole bars of it (a bar of 3/4 is three beats), unless none was
        // chosen. The Audio panel says so, or the next change made there would put the old one back.
        if (tune.time !== before.time) {
            shared.audio.countIn = countInFor(tune.time, shared.audio.countIn);
            showAudio();
        }
        if (tune !== before) door.keepMusic(music(tune));
        refreshHistory();
        show(true);
    };
    const change = (action: EditorAction) => {
        const before = editor.state.tune;
        const r = act(editor, action);
        editor = r.editor;
        after(before, r.say);
    };

    refreshHistory = door.ownHistory({
        canUndo: () => canUndo(editor),
        canRedo: () => canRedo(editor),
        undo: () => { const before = editor.state.tune; const r = undo(editor); editor = r.editor; after(before, r.say); },
        redo: () => { const before = editor.state.tune; const r = redo(editor); editor = r.editor; after(before, r.say); },
    });

    // ---- Making the video ----

    /** The pictures of the video: each place cut from the board drawn PICTURE_SCALE times its size, page by page. */
    const picturesOf = (tune: StaveTune): Map<string, string> => {
        const out = new Map<string, string>();
        const k = PICTURE_SCALE;
        const page = document.createElement('canvas');
        page.width = STAVE_PAGE.width * k;
        page.height = STAVE_PAGE.height * k;
        const pctx = page.getContext('2d');
        const cut = document.createElement('canvas');
        const cctx = cut.getContext('2d');
        if (!pctx || !cctx) throw new Error('The board could not be drawn.');
        stavePlaces(tune).forEach((places, n) => {
            pctx.setTransform(k, 0, 0, k, 0, 0);
            paintScene(pctx, staveScene(tune, n));
            for (const p of places) {
                // On the grid of the pictures (onPictureGrid): whole pixels of the drawing, cut as they are.
                const x = Math.round(p.rect.x * k), y = Math.round(p.rect.y * k), w = Math.round(p.rect.width * k), h = Math.round(p.rect.height * k);
                cut.width = w;
                cut.height = h;
                cctx.drawImage(page, x, y, w, h, 0, 0, w, h);
                out.set(placeKey(p), cut.toDataURL('image/png'));
            }
        });
        return out;
    };
    const placeKey = (p: StavePlace) => `${p.kind}:${p.page}:${p.n}`;

    /**
     * Make the tune into a video and open it: the first time from the board (Make my video), and again, in place, each
     * time the audio is changed on the Result view (`again`, through the door taken as that began), which keeps what the
     * person chose for the video's look.
     */
    const make = async (tune: StaveTune, again?: { openDoor: SetDoor; settings?: BoardInput['settings']; marks?: BoardMarks }): Promise<boolean> => {
        // What is wrong with the tune (no note yet, too long) is said beside the button, before anything else happens. (Made
        // again from the Result view, there is no button of the stave's on show to say it beside.)
        const cannot = again ? say : refuse;
        try {
            staveMusicOf(tune, { title: set.boardTitle, tempo: shared.audio.tempo });
        } catch (e) {
            cannot(e instanceof BoardError ? e.message : 'The board could not be made into a video.');
            return false;
        }
        const openDoor = again?.openDoor ?? door.openDoor();
        if (!again) {
            openDoor.busy('Making your video...');
            await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        let made;
        try {
            await fonts;
            const pictures = picturesOf(tune);
            made = compileStave({
                title: set.boardTitle, tune, tempo: shared.audio.tempo, sound: shared.audio.sound, beat: shared.audio.beat, countIn: shared.audio.countIn,
                picture: (p) => pictures.get(placeKey(p)) ?? '',
                ...(again?.settings ? { settings: again.settings } : {}), ...(again?.settings && again.marks ? { marks: again.marks } : {}),
            });
        } catch (e) {
            if (!again) openDoor.busy(null);
            cannot(e instanceof BoardError ? e.message : 'The board could not be made into a video.');
            if (!(e instanceof BoardError)) console.error(e);
            return false;
        }
        const wav = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'audio/wav' });
        making = tune;
        let result;
        try {
            result = await openMade(openDoor, made.project, { full: wav(made.full, made.fileNames.full), backing: wav(made.backing, made.fileNames.backing) });
        } finally {
            making = null;
        }
        if (result.ok === false) {
            openDoor.busy(null);
            if (result.message) cannot(result.message);
            return false;
        }
        shown = tune;
        if (made.cleared.length) door.marksCleared(made.cleared);
        return true;
    };

    const own: OwnMaker = {
        async again() {
            const tune = shown;
            if (!tune) return false;
            // The door is taken as the making begins, so the video made again opens only while this board is still the
            // one open: a project that opens meanwhile is not replaced by it.
            const openDoor = door.openDoor(true);
            // The marks on the video now, taken with the board whose boxes they name, go with their boxes into the one made again.
            const marks = door.marks();
            const settings = await door.settings();
            return make(tune, { openDoor, ...(settings ? { settings } : {}), marks });
        },
        opened(opened) {
            // A project that opens (one chosen before the view was, and only now read) takes the view over the stave with
            // it, and what the last press on a tile came to is over.
            closeViews();
            refused.hidden = true;
            const tune = opened ? tuneOf(opened.definition as PitchDefinition, opened.stave ?? {}) : null;
            // The video this page has just made: the board is as it was.
            if (making && tune && tuneKey(tune) === tuneKey(making)) return true;
            if (!tune) {
                // A project with no tune of this stave: the stave starts again, empty, in the key and time it had, with
                // nothing to undo, so the tune written before goes into neither this board nor the next video made.
                editor = newEditor({ ...editor.state.tune, notes: [] }, editor.state.hold);
                ghost = undefined;
                shown = null;
                refreshHistory();
                show(true);
                if (opened) say('This board\'s tune cannot be written on the stave here, so the board is as it was.');
                else said.textContent = '';
                return false;
            }
            // A board opened from a file: its tune on the stave, to change and make again. A board made from the stave
            // cards (before the stave) opens as it was made, and its audio is made again from its cards.
            editor = newEditor(tune, editor.state.hold);
            ghost = undefined;
            shown = opened.stave ? tune : null;
            refreshHistory();
            show(true);
            return opened.stave !== undefined;
        },
    };

    // ---- The panel ----

    keys.replaceChildren(...STEPS.map((step) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'stave-key';
        b.dataset.step = String(step);
        b.addEventListener('click', () => change({ type: 'pitch', step }));
        return b;
    }));
    const restIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    restIcon.setAttribute('viewBox', '-0.6 -1.7 1.2 3.4');
    restIcon.setAttribute('aria-hidden', 'true');
    restIcon.setAttribute('focusable', 'false');
    const restPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    restPath.setAttribute('d', REST_PATH);
    restIcon.append(restPath);
    rest.replaceChildren(restIcon, 'Rest');
    rest.onclick = () => change({ type: 'rest' });
    back.onclick = () => change({ type: 'move', by: -1 });
    on.onclick = () => change({ type: 'move', by: 1 });
    pageBack.onclick = () => change({ type: 'page', by: -1 });
    pageOn.onclick = () => change({ type: 'page', by: 1 });
    // The note lengths: each note the stave writes, drawn as it is written, its beats under it. One is chosen at a time,
    // before its pitch: a pitch key then writes that note. The radio button is see-through over the whole tile.
    // The one an arrow key reaches is ringed in every browser (src/exercises/keyboard-ring.ts).
    noteTheKeyboard();
    lengths.replaceChildren(...[1, 2, 3, 4].map((beats) => {
        const choice = Object.assign(document.createElement('input'), { type: 'radio', name: 'stave-length', value: String(beats) });
        choice.onchange = () => { if (choice.checked) change({ type: 'hold', beats }); };
        const face = Object.assign(document.createElement('span'), { className: 'stave-length-face' });
        const name = Object.assign(document.createElement('span'), { className: 'vh', textContent: `${capital(NOTE_NAMES[headKindOf(beats)])}, ` });
        face.append(noteSvg(beats), name, beatsText(beats));
        const tile = Object.assign(document.createElement('label'), { className: 'stave-length' });
        tile.append(choice, face);
        return tile;
    }));
    time.replaceChildren(...TIMES.map((t) => Object.assign(document.createElement('option'), { value: String(t), textContent: `${t}/4` })));
    time.onchange = () => { const t = Number(time.value); if (isBeatsPerBar(t)) change({ type: 'time', time: t }); };
    key.replaceChildren(...STAVE_KEYS.map((k) => Object.assign(document.createElement('option'), { value: String(k.tonic), textContent: k.name })));
    key.onchange = () => change({ type: 'key', tonic: Number(key.value) });
    colours.onchange = () => change({ type: 'colours', on: colours.checked });
    // What it does, beside its words: do, mi and sol as the stave writes them, each in its bell's colour.
    byId('stave-bells')?.replaceChildren(...[1, 3, 5].map((degree) => {
        const note = noteSvg(1);
        note.style.setProperty('--bell', BELL_COLOURS[degree - 1]);
        return note;
    }));
    names.onchange = () => change({ type: 'names', on: names.checked });
    /**
     * Do what a tile is for, once at a time. It is off while that is done, and keeps the keyboard's focus: were it
     * disabled, the focus would fall to the page, and the next letter typed would write a note.
     */
    const once = (tile: HTMLButtonElement, work: () => Promise<unknown>) => {
        tile.onclick = async () => {
            if (tile.getAttribute('aria-disabled') === 'true') return;
            tile.setAttribute('aria-disabled', 'true');
            try { await work(); } finally { tile.removeAttribute('aria-disabled'); }
        };
    };
    once(go, () => make(editor.state.tune));
    once(pdf, async () => {
        try { await downloadPdf(editor.state.tune); } catch (e) { console.error(e); refuse('The PDF could not be made.'); }
    });
    // The tiles together: what the last press on one came to is over when one is pressed again (the rest of a double press
    // is the same press); and a held Enter presses one once. (Held on a practice view's Close, which gives the focus back to
    // Practise, it opened the view again.)
    const tiles = go.closest<HTMLElement>('.stave-uses');
    tiles?.addEventListener('click', (e) => { if (e.detail < 2) refused.hidden = true; }, true);
    tiles?.addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); });

    /**
     * The board as a PDF, a page of A4 for each page the tune reaches, without the blue box. The sheet is drawn at
     * twice its 794 x 1123 pixels and placed on A4 paper (src/runtime/paper.ts), so it prints at its size at Actual size.
     */
    const downloadPdf = async (tune: StaveTune) => {
        const layout = layoutOf(tune.time, keyOfTune(tune));
        const pages = Math.max(1, Math.ceil(lengthOf(tune) / layout.perPage));
        await fonts;
        const { jsPDF } = await import('jspdf');
        const k = PICTURE_SCALE;
        const page = document.createElement('canvas');
        page.width = STAVE_PAGE.width * k;
        page.height = STAVE_PAGE.height * k;
        const pctx = page.getContext('2d');
        if (!pctx) throw new Error('The board could not be drawn.');
        const paper = printedPage(STAVE_PAGE.width, STAVE_PAGE.height, 'made');
        const { x, y, width, height } = paper.picture;
        const doc = new jsPDF({ orientation: paper.orientation, unit: 'pt', format: [paper.width, paper.height] });
        for (let n = 0; n < pages; n++) {
            if (n > 0) doc.addPage([paper.width, paper.height], paper.orientation);
            pctx.setTransform(k, 0, 0, k, 0, 0);
            paintScene(pctx, staveScene(tune, n));
            // Deflated, as a PNG's pixels are: left as they are, an A4 page at twice its size is 10.7 MB of raw pixels.
            doc.addImage(page.toDataURL('image/png'), 'PNG', x, y, width, height, undefined, 'FAST');
        }
        doc.save('my-tune.pdf');
        say(pages === 1 ? 'The board is saved as a PDF.' : `The board is saved as a PDF of ${pages} pages.`);
    };

    // ---- The board: a pointer and the keys ----

    const hitAt = (e: MouseEvent) => {
        const r = canvas.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return null;
        const x = ((e.clientX - r.left) / r.width) * STAVE_PAGE.width, y = ((e.clientY - r.top) / r.height) * STAVE_PAGE.height;
        return hitOf(layoutNow(), pageNow(), x, y);
    };
    let pointer = 'mouse';
    canvas.addEventListener('pointerdown', (e) => { pointer = e.pointerType; });
    canvas.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const hit = hitAt(e);
        const next = hit ? { index: hit.index, step: hit.step, beats: editor.state.hold } : undefined;
        if (next?.index !== ghost?.index || next?.step !== ghost?.step || next?.beats !== ghost?.beats) {
            ghost = next;
            paintSoon();
        }
        // Which pitch a click would write, beside the pointer, as the mock-up shows ("C: click").
        if (hit) {
            const frameBox = frame.getBoundingClientRect();
            tip.textContent = `${keyLabelOf(hit.step, keyOfTune(editor.state.tune))}: click`;
            tip.style.left = `${e.clientX - frameBox.left + frame.scrollLeft + 14}px`;
            tip.style.top = `${e.clientY - frameBox.top + frame.scrollTop - 30}px`;
            tip.hidden = false;
        } else {
            tip.hidden = true;
        }
    });
    canvas.addEventListener('pointerleave', () => {
        tip.hidden = true;
        if (ghost) { ghost = undefined; paintSoon(); }
    });
    canvas.addEventListener('click', (e) => {
        const hit = hitAt(e);
        if (!hit) return;
        // A tap moves the blue box there (a finger is too broad to choose a line or space); a click writes the note.
        if (pointer === 'touch') change({ type: 'go', index: hit.index });
        else change({ type: 'place', index: hit.index, step: hit.step });
    });

    // The editing surface: the stave, and the controls that write on it or move about it. A key reaches the tune only
    // from there, or from nowhere (no control has the focus). Every other control keeps its keys to itself, in the
    // maker as outside it: with the focus on Make my video, Make a PDF or Practise, a letter wrote a note
    // and Delete took one away. (The owner, 22 December 2026: "Scope destructive editing shortcuts to the editing
    // surface; unrelated controls must never alter the tune.")
    const surface: readonly HTMLElement[] = [frame, pagesRow, lengths, keys, back, on, rest];
    const onSurface = (el: EventTarget | null): boolean => el instanceof Element && surface.some((part) => part.contains(el));

    // Whether the last thing pressed or typed was on the surface. With the focus nowhere, Delete and Backspace take a
    // note out only then: a tune just opened, or a page pressed somewhere else, loses nothing to a stray key. It is
    // the press that is remembered and not the focus that is moved, because a browser that does not focus a button it
    // is pressed on (Safari, on a Mac or an iPad) leaves the focus nowhere after a pitch key, and moving it to the
    // stave would take a screen reader's place from the key just pressed.
    let lastOnSurface = false;
    const remember = (e: Event) => { lastOnSurface = onSurface(e.target); };
    document.addEventListener('pointerdown', remember, true);
    document.addEventListener('click', remember, true);
    document.addEventListener('focusin', (e) => { if (!onSurface(e.target)) lastOnSurface = false; });

    /** A key typed on the editing surface, or with the focus nowhere. */
    window.addEventListener('keydown', (e) => {
        if (root.hidden || view.style.display === 'none' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
        const target = e.target instanceof Element ? e.target : null;
        const nowhere = target === document.body || target === document.documentElement;
        if (!onSurface(target) && !nowhere) return;
        // Delete and Backspace take a note out, so from nowhere they act only where the stave was the last thing used.
        if ((e.key === 'Delete' || e.key === 'Backspace') && nowhere && !lastOnSurface) return;
        // A note-length tile keeps the arrows and Space, which choose between the tiles; the board takes its other keys,
        // so a length clicked and then a pitch typed writes the note.
        const onLength = target !== null && lengths.contains(target);
        if (onLength ? e.key === ' ' || e.key.startsWith('Arrow') : target?.closest('select, input, textarea, [contenteditable="true"]')) return;
        if (door.keysTaken()) return;
        const step = stepOfKey(e.key, e.shiftKey);
        let action: EditorAction | null = step === undefined ? null : { type: 'pitch', step };
        if (!action) {
            switch (e.key) {
                case 'r': case 'R': action = { type: 'rest' }; break;
                case '1': case '2': case '3': case '4': action = { type: 'hold', beats: Number(e.key) }; break;
                case 'ArrowLeft': action = { type: 'move', by: -1 }; break;
                case 'ArrowRight': action = { type: 'move', by: 1 }; break;
                case 'ArrowUp': action = { type: 'shift', by: 1 }; break;
                case 'ArrowDown': action = { type: 'shift', by: -1 }; break;
                case 'Delete': action = { type: 'clear' }; break;
                case 'Backspace': action = { type: 'back' }; break;
                case 'Home': action = { type: 'go', index: 0 }; break;
                case 'End': action = { type: 'go', index: lengthOf(editor.state.tune) }; break;
                case 'PageUp': action = { type: 'page', by: -1 }; break;
                case 'PageDown': action = { type: 'page', by: 1 }; break;
            }
        }
        if (!action) return;
        e.preventDefault();
        change(action);
        // A length chosen by its number from the tiles: the focus goes with it, as it would with an arrow.
        if (onLength && action.type === 'hold') lengths.querySelector<HTMLInputElement>('input:checked')?.focus();
        lastOnSurface = true;   // a key the stave took: Delete and Backspace follow it, wherever the focus is
    });

    // ---- Open ----

    await door.start();
    view.classList.add('is-stave');
    root.hidden = false;
    showAudio = shared.wireAudio(own);
    new ResizeObserver(() => { if (fit()) show(false); }).observe(frame);
    fit();
    show(false);
    void fonts.then(() => paint());
    return { ok: true };
}
