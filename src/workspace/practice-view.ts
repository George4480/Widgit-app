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
// comes when the view has gone, to whatever lies under it: the stave and its keys, where it wrote a note in the tune. And
// a key held down in a view is one press, as Space is by itself: Enter held on Play began and stopped the tune over and
// over.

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
/** Whether the press under way is the rest of a double press on Close. */
let rest = false;
/** How soon the rest of a double press begins, in milliseconds, and how far from the first it may land, in pixels. */
const DOUBLE = { time: 500, reach: 30 } as const;
/** What stands between the view's edges and what it has been moved to show, in pixels. */
const CLEAR = 8;
let wired = false;

const nearClose = (at: MouseEvent): boolean => closedAt !== undefined && Math.hypot(at.clientX - closedAt.x, at.clientY - closedAt.y) <= DOUBLE.reach;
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
    // of it: the first would take the focus from the tile the view was opened with, the second would press.) It is told by
    // when it begins, however long it is held: a finger's mousedown and click both come as it lifts.
    window.addEventListener('pointerdown', (event) => { rest = nearClose(event) && event.timeStamp - closedAt!.time <= DOUBLE.time; }, true);
    for (const type of ['mousedown', 'click'] as const) {
        window.addEventListener(type, (event) => {
            if (!rest || !nearClose(event)) return;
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

/** From where to where something stands in the window, in pixels from its top. */
export interface Band { readonly top: number; readonly bottom: number }

export interface PracticeView {
    /** Show the view on a history entry of its own, with the focus where it starts. */
    show(): void;
    /**
     * Move the view so that what is heard is in sight, and what comes after it too: down as far as what comes after needs,
     * and never so far that what is heard goes under the view's head. A view the teacher has moved since is left where
     * they put it: until what is heard goes out of sight there, or, where it is out of sight, until it is in sight again.
     * `start`: it is played from its start, and is followed from there wherever it was left.
     */
    follow(heard: Band, after: Band, start: boolean): void;
    /** Close the view, stop its sound and take its history entry away. */
    close(): void;
}

/**
 * A practice view in `dialog`. `mark` names its history entry (the entry's state is `{ [mark]: true }`). `from` is what
 * has the focus as it opens: the first thing in it, and in sight, so that whoever came by the keyboard sees where they
 * are and Tab goes on from there through the whole of it. `stop` stops its sound and takes its lit step away; `clear`
 * empties what it shows, once it is closed.
 */
export function practiceView(dialog: HTMLDialogElement, own: {
    readonly mark: string;
    readonly from: HTMLElement;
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
    // The view's head stays at its top as it scrolls, so Stop and Close are always in reach. Where the whole of it would take
    // more than half the view (larger text on a phone, a low window), only the row they are in stays. Where that would take
    // as much, nothing does, and the view is not moved as it plays: whoever went back up to stop it would be taken away from
    // Stop on the next beat.
    const head = dialog.querySelector<HTMLElement>('.practice-head'), tools = dialog.querySelector<HTMLElement>('.practice-tools');
    let staying: HTMLElement | null = null;
    if (head && tools) new ResizeObserver(() => {
        staying = null;
        for (const [stays, part] of [['all', head], ['tools', tools]] as const) {
            head.dataset.stays = stays;
            // (A view that holds all of it moves nowhere: it is left as it is drawn.)
            if (part.offsetHeight * 2 > dialog.clientHeight && dialog.scrollHeight > dialog.clientHeight) continue;
            staying = part;
            return;
        }
        delete head.dataset.stays;
    }).observe(dialog);
    own.back.onclick = (event) => {
        if (event.detail > 0) closedAt = { x: event.clientX, y: event.clientY, time: event.timeStamp };
        shut(true);
    };
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); shut(true); });
    // The view's keys go no further than the view, and one held down presses once.
    dialog.addEventListener('keydown', (event) => {
        event.stopPropagation();
        if (event.repeat && event.key === 'Enter') event.preventDefault();
    });
    /** At the last beat: how large the view was, how far it was scrolled, and how far down all it holds what was heard is. */
    let last = { size: '', at: 0, heard: 0 };
    /** The teacher has moved the view since it last followed; and what is heard is one they can see, or could when they did. */
    let theirs = false, watching = true;
    // A finger is down on the view, resting or moving, or the mouse's button is: on a bar it reads, or on the view's
    // scrollbar. (A browser may not say that a scrollbar has been let go: the mouse moving with no button down does.)
    let held = false;
    dialog.addEventListener('touchstart', () => { held = true; }, { passive: true });
    dialog.addEventListener('mousedown', () => { held = true; });
    for (const kind of ['touchend', 'touchcancel'] as const) window.addEventListener(kind, (event) => { held = event.touches.length > 0; }, { capture: true, passive: true });
    for (const kind of ['mouseup', 'mousemove'] as const) window.addEventListener(kind, (event) => { if (event.buttons === 0) held = false; }, { capture: true, passive: true });
    // Hiding the page, or leaving it, stops the sound and leaves the view open: a page the browser keeps and shows again
    // comes back to the view on its own history entry, so Back still closes it.
    window.addEventListener('pagehide', () => own.stop());
    document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open) own.stop(); });
    return {
        show() {
            // A press from here on is this view's: the one that shut the last is over.
            closedAt = undefined;
            dialog.showModal();
            // At its top, and not where the last tune was left: a dialog keeps how far it was scrolled.
            dialog.scrollTop = 0;
            shown = { dialog, mark: own.mark, shut };
            if (!stepping) addEntry(own.mark);
            own.from.focus();
        },
        follow(heard, after, start) {
            // Whoever has just pressed Play is not holding the view, whatever was last heard of their hand.
            if (start) held = false;
            if (staying === null) return;
            // Under what stays, where it stays: until the view is moved, that may be further down.
            const view = dialog.getBoundingClientRect(), top = view.top + dialog.clientTop + staying.offsetHeight + CLEAR, foot = view.bottom - CLEAR;
            // What is heard is in sight where the middle of it is.
            const inSight = (y: number) => y - dialog.scrollTop > top && y - dialog.scrollTop < foot;
            const now = { size: `${dialog.clientWidth} x ${dialog.clientHeight}`, at: dialog.scrollTop, heard: (heard.top + heard.bottom) / 2 + dialog.scrollTop };
            // (A view of another size, a phone turned on its side, was not moved by anyone.)
            const moved = now.size === last.size && Math.abs(now.at - last.at) > 1;
            if (moved) { theirs = true; watching = inSight(last.heard); }
            watching ||= inSight(now.heard);
            // It is not taken from a hand that holds it; nor, moved since the last beat, from one that may be on its way to the wheel again.
            if (start || (!held && (!theirs || (!moved && watching && !inSight(now.heard))))) {
                theirs = false;
                const by = heard.top < top ? heard.top - top : Math.max(0, Math.min(after.bottom - foot, heard.top - top));
                if (by !== 0) dialog.scrollTop += by;
            }
            last = { ...now, at: dialog.scrollTop };
        },
        close: () => shut(true),
    };
}
