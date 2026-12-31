// A part of a piece, open on this Create page: the browser's side of src/teach/part-open.ts.
//
// On the Ensemble page a teacher presses Edit on a part, and this tab comes here (/resource-creator-pitch/#part) with
// the part's board waiting in its storage. The maker lays it as a board of its own; this file makes the page the part's:
// its name over the board, the way back to its piece, and the maker's Ensemble button as Update, the one yellow button.
// Update sends the board back to its piece and goes there. Until it is pressed the piece is as it was.
//
// Update is asked of the piece first, as the device keeps it, by the rule the Ensemble page will bring it in by. What
// that rule refuses is told here, beside the board that can put it right, and the teacher has not been taken away from it.
// Where the part is in the piece still but another tab has changed it since, this board takes the other's place only once
// the teacher has said so.
//
// What was changed here and not sent is lost with the page. So leaving asks first: the page's own ways out through the
// page (`losing`, which the page asks with), and the browser's own through the browser. What the piece could not take when
// it was sent (the Ensemble page says so in the tab's note) is unsent still.
//
// It is a separate file on purpose: the makers fetch it only where the address says a part is open, so this is not
// fetched for a teacher who never opens one.

import { KEPT } from '../ensemble/pieces';
import type { Arrangement } from '../music/arrangement';
import { readPiece } from '../music/arrangement-file';
import type { BoardResource } from '../project/resources';
import { digestOf } from '../teach/arrangement';
import { OPEN_KEY, bringBack, inPlaceOf, partChanged, readOpen, sentBack, writeOpen, type PartOpen } from '../teach/part-open';
import { ENSEMBLE } from '../teach/place';
import type { MakeDoor } from './make-door';

/** What a maker lends, once it has the part's board on it. */
export interface PartMaker {
    /** The board as it is now, as music, with how many pictures of the teacher's own are on it; or why it is no music yet. */
    now(): { readonly ok: true; readonly board: BoardResource; readonly pictures: number } | { readonly ok: false; readonly why: string };
    /** Show and say why a press came to nothing. */
    refuse(why: string): void;
    /** Show and say what is being done. */
    say(text: string): void;
    /** Its Ensemble button and its Video button, the class that makes a button yellow, and the one that does not. */
    readonly ensemble: HTMLButtonElement;
    readonly video: HTMLButtonElement;
    readonly yellow: string;
    readonly plain: string;
    /** The page is an ordinary one again: the maker puts back whatever it had put away for the part. */
    ended?(): void;
}

/** The part that is open, for the maker of the page it is open on. */
export interface PartHere {
    /** Its board: as the part had it, or as it last went back. */
    readonly board: BoardResource;
    /**
     * What the board is called. For as long as the part is open, as the part's own board is: one that comes back as it went
     * is the same board. After, where the part has gone from its piece, the part's name: this board may go as a new part, and
     * is that part still to the teacher. Null otherwise: the board is whatever the page calls its boards.
     */
    readonly title: string | null;
    /** Whether the part is open still: the page is the part's, and its Ensemble button is Update. */
    readonly isOpen: boolean;
    /** The board is laid: the page is the part's from now on. */
    on(maker: PartMaker): void;
    /** A project has opened here. `ours`: a video made here from this board. Any other takes the part's place, and the page is an ordinary one again. */
    opened(ours: boolean): void;
}

/** The part the address says is open here, on the page that makes boards of `set`; or none, and what to tell of that. */
export function partHere(door: MakeDoor, set: BoardResource['set']): { readonly part: PartHere | null; readonly says: string } {
    let text: string | null = null;
    try { text = sessionStorage.getItem(OPEN_KEY); } catch { /* storage refused: nothing was opened */ }
    const read = text === null ? null : readOpen(text);
    // Nothing waits in this tab (its address was kept, or sent to someone), or a part of another page's does.
    if (read === null || (read.ok && read.open.board.set !== set)) {
        address();
        return { part: null, says: 'No part is open in this tab, so this is a new board. To open one, press Edit on it in Ensemble.' };
    }
    if (read.ok === false) {
        address();
        return { part: null, says: `The part could not be opened, so this is a new board. ${read.why}` };
    }
    return { part: opened(door, read.open), says: '' };
}

/** The address says no more that a part is open here: the page loaded again is one for a board of its own. */
function address(): void {
    history.replaceState(history.state, '', location.pathname + location.search);
}

function opened(door: MakeDoor, first: PartOpen): PartHere {
    let open: PartOpen = first;
    /** The board the piece was last given, or gave, and how many pictures of the teacher's own it had: what the one here now is told a change from. */
    let given = { music: digestOf(open.board), pictures: 0 };
    let maker: PartMaker | null = null;
    /** Whether a video has been made here: it goes with the page, whatever became of the part. */
    let filmed = false;
    /** Whether the page is an ordinary one again; and, where that is because the part has gone from its piece, the part's name. */
    let ended = false;
    let nameAfter: string | null = null;
    /** Whether what was last sent from here is in no piece: the piece could not take it. */
    let unsent = first.left;
    /** Update has been taken, and the page is on its way to the piece. */
    let going = false;

    const losing = (): string | null => {
        if (going) return null;
        const now = maker?.now();
        if (!maker || !now) return null;
        const changed = unsent || now.ok === false || now.pictures !== given.pictures || digestOf(now.board) !== given.music;
        if (!changed && !filmed) return null;
        // Update is on the board. From the board's video, the way to it is Back.
        const update = maker.ensemble.getClientRects().length > 0 ? 'stay and press Update' : 'stay, press Back, and then Update';
        return [
            changed && `"${open.name}" stays in your piece as it was. To keep what you changed here, ${update}.`,
            filmed && 'The video made here is lost unless you have saved it.',
        ].filter(Boolean).join(' ');
    };
    door.partOpen({ name: open.name, losing });

    /**
     * Update is taken: the page says so and goes to the piece. On a slow line that takes a moment, and a card put on then
     * would be in no piece: until the page has gone it takes no press and no key. If it is here still after a while, or is
     * come back to as the browser kept it, it is a page to work on again.
     */
    const STILL_HERE = 10_000;
    let still: ReturnType<typeof setTimeout> | undefined;
    const arrived = (): void => {
        going = false;
        clearTimeout(still);
    };
    const leave = (): void => {
        going = true;
        maker?.say(`Putting "${open.name}" back in your piece...`);
        clearTimeout(still);
        still = setTimeout(arrived, STILL_HERE);
        location.assign(ENSEMBLE);
    };
    const noPress = (e: Event): void => {
        if (!going) return;
        e.stopImmediatePropagation();
        e.preventDefault();
    };
    // (On the window, before anything on the page hears of the press: what is shown there goes at the next press.)
    for (const press of ['pointerdown', 'mousedown', 'click', 'keydown']) window.addEventListener(press, noPress, true);
    window.addEventListener('pageshow', (e) => {
        if (!e.persisted || ended) return;
        arrived();
        // Whether the piece took what this page last sent is in the tab's note, with what the part is known by from then on.
        let text: string | null = null;
        try { text = sessionStorage.getItem(OPEN_KEY); } catch { /* as it was */ }
        const read = text === null ? null : readOpen(text);
        if (read?.ok && read.open.piece === open.piece && read.open.id === open.id && digestOf(read.open.board) === given.music) {
            open = read.open;
            unsent = open.left;
        }
    });

    /** What the maker's buttons were before the part, to be put back. */
    let before: (() => void) | null = null;
    /** The page is an ordinary one again, and its Ensemble button adds a new part. */
    const end = (): void => {
        if (ended) return;
        ended = true;
        try { sessionStorage.removeItem(OPEN_KEY); } catch { /* it was read from there */ }
        address();
        before?.();
        before = null;
        door.partOpen(null);
        const lent = maker;
        maker = null;
        lent?.ended?.();
    };

    /** The piece as the device keeps it: the one this tab came from, unless another tab has been at work since. */
    const piece = (): Arrangement | null => {
        let kept: string | null = null;
        try { kept = localStorage.getItem(KEPT); } catch { /* refused: there is none to be read */ }
        const read = kept === null ? null : readPiece(kept);
        return read?.ok ? read.piece : null;
    };

    const update = (board: BoardResource, pictures: number): void => {
        if (!maker) return;
        const next = sentBack(open, board, new Date().toISOString());
        const there = piece(), tried = bringBack(there, next);
        if (tried === null) {
            // The part may be in its place still, as another tab has changed it since it came here: it is not gone, and this
            // board takes the other's place only on the teacher's word.
            const other = partChanged(there, open);
            if (other !== null) {
                door.ask({
                    title: `Update "${open.name}" in Ensemble?`, yes: 'Update',
                    message: `"${open.name}" has been changed in your piece since it came here. Update puts this board in its place, and Undo in Ensemble brings the other back.`,
                }, () => { open = inPlaceOf(open, other); update(board, pictures); });
                return;
            }
            const { refuse } = maker;
            nameAfter = open.name;
            end();
            refuse(`"${open.name}" is not in the piece in Ensemble any more. To add this board as a new part, press Ensemble.`);
            return;
        }
        if (tried.ok === false) { maker.refuse(tried.why); return; }
        try {
            sessionStorage.setItem(OPEN_KEY, writeOpen(next));
        } catch {
            maker.refuse('Not updated: this browser has no room to send it. Your piece is as it was.');
            return;
        }
        open = next;
        given = { music: digestOf(board), pictures };
        unsent = false;
        leave();
    };

    const press = (e: MouseEvent): void => {
        if (e.detail > 1 || !maker || going) return;                                            // the rest of a double click sends nothing more
        const now = maker.now();
        if (now.ok === false) { maker.refuse(now.why); return; }
        // What does not go back with it is said first: Update leaves this page.
        const left = [
            now.pictures > 0 && `${now.pictures === 1 ? 'Your own picture does' : `Your ${now.pictures} own pictures do`} not go into the piece: only the cards do.`,
            filmed && 'The video made here is lost unless you have saved it.',
        ].filter(Boolean).join(' ');
        if (left === '') update(now.board, 0);
        else door.ask({ title: `Update "${open.name}" in Ensemble?`, message: left, yes: 'Update' }, () => update(now.board, now.pictures));
    };

    return {
        get board() { return open.board; },
        get title() { return ended ? nameAfter : open.board.definition.title; },
        get isOpen() { return !ended; },
        on(lent) {
            maker = lent;
            const { ensemble, video, yellow, plain } = lent;
            const word = ensemble.querySelector('.tile-label, .rail-lbl');
            const was = { word: word?.textContent ?? '', says: ensemble.getAttribute('aria-label') ?? '', press: ensemble.onclick };
            const say = (text: string, says: string): void => {
                if (word) word.textContent = text;
                ensemble.title = says;
                ensemble.setAttribute('aria-label', says);
            };
            /** One yellow button: what to do next. */
            const next = (button: HTMLButtonElement, is: boolean): void => {
                if (yellow !== '') button.classList.toggle(yellow, is);
                if (plain !== '') button.classList.toggle(plain, !is);
            };
            say('Update', `Update "${open.name}" in Ensemble`);
            next(ensemble, true);
            next(video, false);
            ensemble.onclick = press;
            before = () => {
                say(was.word, was.says);
                next(ensemble, false);
                next(video, true);
                ensemble.onclick = was.press;
            };
            door.say(`"${open.name}", from your piece. Press Update to put it back.`);
        },
        opened(ours) {
            if (ours) { filmed = true; return; }
            // Another project is on the page: its board is not the part's, by any name.
            nameAfter = null;
            end();
        },
    };
}
