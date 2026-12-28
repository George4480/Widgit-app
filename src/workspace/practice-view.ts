// What Practise the rhythm and Practise the pitch share: a read-only view of the tune, in a dialog over Notation's stave.
//
// The view stands over the stave as a page of its own would, so the browser's Back (a phone's back gesture too) closes
// it and leaves the tune where it was, rather than leaving Notation and the unsaved tune. Opening it adds one history
// entry, at the same address and holding nothing of the tune; Back takes that entry away, and every other way of closing
// steps back over it, so the history is as it was. One view is on show at a time and the entry is that view's: the
// two views keep it here together, so the step back one of them is still waiting for cannot close the other.
//
// While a view is on show the keys are its own. A key pressed in it goes no further than its dialog, and a key pressed
// with the focus nowhere (it can fall to the page under a dialog) goes nowhere: no key reaches the stave, the board or
// the page's shortcuts from a view that only shows the tune. Nor does the second half of a double press on Close, which
// comes when the view has gone, to whatever lies under it: the stave and its keys, where it wrote a note in the tune.

/** The view's history entry is the one the browser is on. */
let entry = false;
/**
 * A step back of a view's own is still to land. A view opened before it lands waits for it before adding its entry, so
 * the late step cannot close the new view.
 */
let stepping = false;
/** The view on show: its dialog, the mark its history entry carries, and how it is shut. */
let shown: { readonly dialog: HTMLDialogElement; readonly mark: string; shut(stepBack: boolean): void } | undefined;
/** Where and when a view was last shut by a press on its Close (not by a key, which is nowhere on the page). */
let closedAt: { readonly x: number; readonly y: number; readonly time: number } | undefined;
/** How long the rest of a double press may take, in milliseconds, and how far from the first it may land, in pixels. */
const DOUBLE = { time: 500, reach: 30 } as const;
let wired = false;

const addEntry = (mark: string) => { history.pushState({ [mark]: true }, ''); entry = true; };

function wire() {
    if (wired) return;
    wired = true;
    window.addEventListener('popstate', () => {
        if (stepping) {
            stepping = false;
            if (shown?.dialog.open && !entry) addEntry(shown.mark);
            return;
        }
        entry = false;
        if (shown?.dialog.open) shown.shut(false);
    });
    // A key pressed outside the view while it is on show is not the page's: it stops here, before any listener for it.
    window.addEventListener('keydown', (event) => {
        if (shown?.dialog.open && !(event.target instanceof Node && shown.dialog.contains(event.target))) event.stopPropagation();
    }, true);
    // The rest of a double press on Close: it is for the view that has gone, and not for what was under it. (Both events
    // of it: the first would take the focus from the tile the view was opened with, the second would press.)
    for (const type of ['mousedown', 'click'] as const) {
        window.addEventListener(type, (event) => {
            if (!closedAt || event.timeStamp - closedAt.time > DOUBLE.time || Math.hypot(event.clientX - closedAt.x, event.clientY - closedAt.y) > DOUBLE.reach) return;
            event.preventDefault();
            event.stopPropagation();
        }, true);
    }
}

/**
 * A view's Play as it stands: its picture and its one word, and its whole name, for a reader and under the pointer.
 * `what` is what it plays ("rhythm").
 */
export function showPlay(play: HTMLButtonElement, sounding: boolean, what: string): void {
    const word = sounding ? 'Stop' : 'Play', name = `${word} ${what}`;
    play.querySelector('use')!.setAttribute('href', sounding ? '#pi-stop' : '#pi-play');
    play.querySelector('span')!.textContent = word;
    play.setAttribute('aria-label', name);
    play.title = name;
}

/**
 * One of the facts at the end of a view's first line, for the eye: `value` beside its picture, with what it is under the
 * pointer; or none of it, where there is nothing to show (`null`). A reader has them in the view's summary.
 */
export function showFact(facts: HTMLElement, fact: 'tempo' | 'count-in', value: number | null, title = ''): void {
    const at = facts.querySelector<HTMLElement>(`[data-fact="${fact}"]`)!;
    at.hidden = value === null;
    at.title = title;
    at.querySelector('b')!.textContent = value === null ? '' : String(value);
}

export interface PracticeView {
    /** Show the view on a history entry of its own, with the focus on its title. */
    show(): void;
    /** Close the view, stop its sound and take its history entry away. */
    close(): void;
}

/**
 * A practice view in `dialog`. `mark` names its history entry (the entry's state is `{ [mark]: true }`). `stop` stops
 * its sound and takes its lit step away; `clear` empties what it shows, once it is closed.
 */
export function practiceView(dialog: HTMLDialogElement, own: {
    readonly mark: string;
    readonly title: HTMLElement;
    readonly back: HTMLButtonElement;
    stop(): void;
    clear(): void;
}): PracticeView {
    wire();
    /** `stepBack`: take the view's history entry away (not when Back already has). */
    const shut = (stepBack: boolean) => {
        own.stop();
        own.clear();
        if (dialog.open) dialog.close();
        // Another view's entry, or none, is not this one's to take away.
        if (shown?.dialog !== dialog) return;
        shown = undefined;
        if (entry && stepBack) { stepping = true; history.back(); }
        entry = false;
    };
    own.back.onclick = (event) => {
        if (event.detail > 0) closedAt = { x: event.clientX, y: event.clientY, time: event.timeStamp };
        shut(true);
    };
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); shut(true); });
    // The view's keys go no further than the view.
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    // Hiding the page, or leaving it, stops the sound and leaves the view open: a page the browser keeps and shows again
    // comes back to the view on its own history entry, so Back still closes it.
    window.addEventListener('pagehide', () => own.stop());
    document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) own.stop(); });
    return {
        show() {
            // A press from here on is this view's: the one that shut the last is over.
            closedAt = undefined;
            dialog.showModal();
            shown = { dialog, mark: own.mark, shut };
            if (!stepping) addEntry(own.mark);
            own.title.focus();
        },
        close: () => shut(true),
    };
}
