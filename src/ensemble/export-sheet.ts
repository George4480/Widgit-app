// The Export sheet, over the page: a row for all the parts of a piece and a row for each of them, and in each the files
// that can be made of it (src/teach/arrangement-resources.ts). One press makes a file of the piece as it stands and gives
// it to the device. Nothing is asked: how it goes, how it looks and what each group plays are the piece's own. Several may
// be pressed one after another; they are made one at a time, in the order they were pressed.
//
// It is fetched when Export is first pressed, with what makes the files, so a page that only plays a piece has none of it.
// What it needs of the page it is given.

import { partHue } from '../lanes/draw';
import type { Arrangement } from '../music/arrangement';
import { FastRenderCancelled, savedVideoNote } from '../render';
import type { mixerOf } from '../teach/arrangement';
import { resourcesOf, type Offer, type Row } from '../teach/arrangement-resources';
import { drawing, el, handOver, tile } from './elements';
import { FAILED, NO_WAY, NotMade, formatHere, makeVideo } from './make-video';
import { pictureMarkup, type Picture } from './pictures';

/** What the sheet is given by the page. */
export interface ExportOf {
    /** The piece, as it stood when Export was pressed. */
    readonly arr: Arrangement;
    /** Its sound: the one Play has, so that it is worked out once. */
    readonly mixer: () => ReturnType<typeof mixerOf>;
    /** A part's picture, as it is at the head of its lane. */
    readonly pictureOf: (part: string) => Element;
    /** Whether a press is the second of a double one, which was meant as one. */
    readonly secondPress: (e: MouseEvent) => boolean;
    /** What was pressed, where the focus goes back to. */
    readonly from: HTMLElement;
    /** The sheet is shut, and the page is in use again. */
    readonly closed: () => void;
}

const PICTURES = { Video: 'video', Alone: 'alone', Without: 'without' } as const satisfies Record<Offer['word'], Picture>;
/** How long a file that is made is kept for the device to take, in seconds. A tablet may ask first, and whoever pressed may have turned to a class. */
const KEPT = 600;

/** Open the sheet for a piece. It is shut by its own Close or by Escape; where a file is being made, those stop that first. */
export function openExport({ arr, mixer, pictureOf, secondPress, from, closed }: ExportOf): void {
    const tiles = new Map<Offer, HTMLButtonElement>();
    /** What has been pressed and is not begun, in the order it was pressed; what is being made; and what has been saved. */
    const waiting: Offer[] = [];
    let making: { readonly offer: Offer; readonly stop: AbortController } | null = null;
    const saved = new Set<Offer>();
    /** Why no video can be made here at all, once that is known. */
    let none: string | null = null;
    /** Whether it has been said what a WebM is, which is said once. */
    let webmSaid = false;

    const heading = el('h2', { id: 'ens-export-h', tabindex: -1, text: 'Export' });
    const close = tile('close', 'Close', 'Close');
    const told = el('p', { class: 'ens-told', hidden: true });
    const name = el('span', { class: 'ens-export-name' });
    const bar = el('progress', { max: 1 });
    const halt = tile('stop', 'Stop', 'Stop: make no more');
    const doing = el('div', { class: 'ens-export-doing', hidden: true }, name, bar, halt);
    const foot = el('div', { class: 'ens-export-foot', hidden: true }, told, doing);
    /** For a reader. The page's own is out of reach under the sheet, as all of the page is. */
    const said = el('p', { class: 'ens-visually-hidden', role: 'status', 'aria-live': 'polite' });
    const sheet = el('dialog', { class: 'ens-export', 'aria-labelledby': heading.id },
        el('div', { class: 'ens-export-head' }, heading, close), el('div', { class: 'ens-export-rows' }, ...resourcesOf(arr).map(rowOf)), foot, said);

    function rowOf({ part, offers }: Row): HTMLElement {
        // The one row of a piece of one part is that part's.
        const of = arr.parts.length === 1 ? arr.parts[0] : arr.parts.find((p) => p.id === part);
        const whose = of ? of.name : 'All the parts';
        const row = el('div', { class: 'ens-export-row', role: 'group', 'aria-label': whose },
            el('span', { class: 'ens-export-who' }, of ? pictureOf(of.id) : drawing(pictureMarkup('everyone')), el('b', { text: whose })),
            el('span', { class: 'ens-export-do' }, ...offers.map(tileOf)));
        if (of) row.style.setProperty('--lane', partHue(arr.parts.indexOf(of)));
        return row;
    }
    function tileOf(offer: Offer): HTMLButtonElement {
        const button = tile(PICTURES[offer.word], offer.word, offer.name, { 'data-file': offer.file });
        button.querySelector('.ens-card')!.append(el('span', { class: 'ens-tick' }, drawing(pictureMarkup('saved'))));
        button.addEventListener('click', (e) => {
            if (secondPress(e)) return;
            // What is being made is stopped by Stop, and not by another press on what asked for it.
            if (making?.offer === offer) { say(`"${offer.file}" is being made.`); return; }
            const why = none ?? offer.why;
            if (why !== null) { tell(why, true); return; }
            const at = waiting.indexOf(offer);
            if (at >= 0) waiting.splice(at, 1); else waiting.push(offer);
            if (making === null) tell(''); else say(at >= 0 ? `"${offer.file}" is taken out.` : `"${offer.file}" waits its turn.`);
            show();
            void work();
        });
        tiles.set(offer, button);
        return button;
    }

    /** Say something to a reader. The same words again are said again. */
    const say = (text: string): void => { said.textContent = text !== '' && text === said.textContent ? `${text}\u00a0` : text; };
    /** Show what is told at the foot, and say it. */
    function tell(text: string, refused = false): void {
        told.textContent = text;
        told.classList.toggle('refused', refused);
        told.hidden = text === '';
        foot.hidden = told.hidden && doing.hidden;
        if (text !== '') say(text);
    }
    /** Every tile as it is now, and what is being made at the foot. `was` is what was being made until now, where that is over. */
    function show(was?: Offer): void {
        for (const [offer, button] of tiles) {
            const now = making?.offer === offer, waits = waiting.includes(offer);
            button.classList.toggle('waiting', now || waits);
            button.classList.toggle('saved', saved.has(offer) && !now && !waits);
            button.setAttribute('aria-disabled', none !== null || offer.why !== null ? 'true' : 'false');
            button.setAttribute('aria-description', now ? 'Being made' : waits ? 'Waiting. Pressed again, it is taken out.' : saved.has(offer) ? 'Saved' : '');
        }
        // Stop goes as what it stops does. Had it the focus, that goes to the tile that was pressed for it.
        if (making === null && was && doing.contains(document.activeElement)) tiles.get(was)!.focus();
        doing.hidden = making === null;
        if (making !== null) {
            name.textContent = making.offer.file;
            bar.setAttribute('aria-label', `Making "${making.offer.file}"`);
        }
        foot.hidden = told.hidden && doing.hidden;
    }

    /** Make what has been pressed, one at a time, until none is left. */
    async function work(): Promise<void> {
        if (making !== null) return;
        const awake = keepAwake();
        window.addEventListener('beforeunload', asked);
        try { while (waiting.length > 0) await next(waiting.shift()!); } finally {
            window.removeEventListener('beforeunload', asked);
            awake.end();
        }
    }
    /** Make one file, and give it to the device. */
    async function next(offer: Offer): Promise<void> {
        const stop = new AbortController();
        making = { offer, stop };
        bar.removeAttribute('value');
        show();
        if (told.hidden) say(`Making "${offer.file}".`);
        try {
            const { file, kind } = await makeVideo(arr, offer.make.hear, mixer(), { signal: stop.signal, onProgress: (done) => { bar.value = done; } });
            const called = `${offer.file}.${kind}`;
            handOver(file, called, KEPT);
            saved.add(offer);
            tell(`Saved in this device's downloads as "${called}".${kind === 'webm' && !webmSaid ? ` ${savedVideoNote([kind])}` : ''}`);
            webmSaid ||= kind === 'webm';
        } catch (e) {
            // What stopped this one would stop the rest; or whoever stopped it has done with them.
            waiting.length = 0;
            if (e instanceof FastRenderCancelled) tell(`Stopped: "${offer.file}" was not saved.`);
            else if (e instanceof NotMade) tell(e.message, true);
            // Whatever else went wrong (the device would not take the file, say) is told as well: nothing ends without a word.
            else { console.warn('[ensemble] a video was not saved:', e); tell(FAILED, true); }
        } finally {
            making = null;
            if (waiting.length === 0) show(offer);
        }
    }
    /** Stop what is being made, and begin nothing that waits. */
    function halted(): void {
        waiting.length = 0;
        making?.stop.abort();
    }
    /**
     * The browser asks, in its own words, before the page is left with a file half made. Not once the sheet is shut: a sheet
     * that the browser shuts is told of ("close", below) with the next picture it draws, which is late where drawing is slow.
     */
    const asked = (e: BeforeUnloadEvent): void => { if (sheet.open) { e.preventDefault(); e.returnValue = ''; } };

    halt.addEventListener('click', halted);
    close.addEventListener('click', (e) => {
        if (secondPress(e)) return;
        if (making !== null) halted(); else sheet.close();
    });
    sheet.addEventListener('cancel', (e) => { if (making !== null) { e.preventDefault(); halted(); } });
    // Shut in whatever way (a browser may shut it at a second Escape without asking), nothing goes on being made unseen.
    sheet.addEventListener('close', () => {
        halted();
        sheet.remove();
        from.focus();
        closed();
    });

    show();
    document.querySelector('main')!.append(sheet);
    sheet.showModal();
    // On its name, and not on the first of its buttons: the key that opened it may still be down. (A browser of today puts
    // the focus there by itself, the name being the first thing in the sheet that can have it. An older one chose Close.)
    heading.focus();
    // Known before anything is pressed, where it can be: whether a video can be made here at all.
    void formatHere().then((format) => {
        if (format !== null) return;
        none = NO_WAY;
        show();
        tell(NO_WAY, true);
    });
}

/** Keep the screen from going dark while something is made, where the device can: a phone that has gone to sleep makes nothing. */
function keepAwake(): { end(): void } {
    let lock: WakeLockSentinel | null = null, over = false;
    const ask = async (): Promise<void> => {
        if (over || document.hidden) return;
        try { lock = await navigator.wakeLock?.request('screen') ?? null; } catch { lock = null; }
        if (over) void lock?.release();
    };
    // It is let go of whenever the page is out of sight, and is asked for again when it is back.
    const back = (): void => { void ask(); };
    document.addEventListener('visibilitychange', back);
    void ask();
    return {
        end() {
            over = true;
            document.removeEventListener('visibilitychange', back);
            void lock?.release();
        },
    };
}
