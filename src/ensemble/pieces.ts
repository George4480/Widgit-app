// The pieces of the Ensemble page: every step of each, for Undo and Redo, and what of them is kept on the device.
//
// The page asks nothing before New, Open or Undo takes a piece off it, since the piece is kept: the one on show under
// one name on the device, and those put away under another, the one on show last at the end. What is kept of each is
// worked out afresh from the steps at every change, whatever the change was, by one rule:
//
// - the piece on show is kept as it is;
// - every other is kept as its newest step on this page: with all that Redo would bring back of it, and not as Undo
//   passed through it on the way to another;
// - of two that are the same in everything but their id (the example, or a file, opened twice), one is kept: where one of
//   them is on show, to be changed, the other is kept beside it only while there is room for more.
//
// A device may have no room, or refuse. What was on it is then there still, and which pieces are on it and which are
// not is known one by one, so what is told is told of the right ones: a piece that is not on the device, nor as it was
// last saved as a file, never goes without its name being told or asked about.
//
// Nothing here reaches for a page: the device is two functions, given (test/unit/ensemble-pieces.test.ts gives some
// that refuse, and some with little room).

import type { Arrangement } from '../music/arrangement';
import { readAside, readPiece, roomAside, writeAside, writePiece } from '../music/arrangement-file';

/** Where the piece on show is kept on the device, for a page loaded again; and the pieces put away, for Undo to bring back. */
export const KEPT = 'seesong.ensemble.piece', ASIDE = 'seesong.ensemble.aside';

/** What a page may ask of a device: neither throws. */
export interface Device {
    /** The text under a name; null where there is none, or it may not be read. */
    read(name: string): string | null;
    /** Put a text under a name, or take off what is there (null). Whether that was done: where not, what was there still is. */
    write(name: string, text: string | null): boolean;
}

/** What a piece is kept as: its text; and what the piece is but for its id, which tells two that are the same. */
interface Copy { readonly text: string; readonly same: string }

/**
 * One piece, for as long as it is on this page or put away: every step of it is the same piece still. One opened is
 * another piece, and so is whatever is made on an empty page.
 */
interface Life {
    /** Names it for good, where it is begun here. */
    readonly id: string;
    /** The piece as it is to be kept; null for one on this device that this page cannot show. */
    arr: Arrangement | null;
    copy: Copy;
    /** The piece as it was last saved as a file, or opened from one; null where it has been neither. */
    onFile: Arrangement | null;
    /** What the page has told of it, where it is not kept: that the device would not, or that there was no more room. */
    told: 'refused' | 'over' | null;
}

/** What is to be told of the pieces that are not kept, by their names: each is told once. */
export interface NotKept {
    /** The device would not keep these. Leaving asks about them, while they can be brought back. */
    readonly refused: readonly string[];
    /** There was no more room for these among the ones put away. */
    readonly over: readonly string[];
}

/** That, in words: what the device would not keep, and what to do; then what there was no more room for. Empty for nothing. */
export function notKeptWords({ refused, over }: NotKept): string {
    const names = (of: readonly string[]): string => of.map((name) => `"${name}"`).join(' and ');
    const it = (of: readonly string[]): string => (of.length === 1 ? 'it' : 'them');
    return [
        refused.length > 0 && `This device could not keep ${names(refused)}: save ${it(refused)} before you leave.`,
        over.length > 0 && `${names(over)} ${over.length === 1 ? 'is' : 'are'} no longer kept: there was no room for ${it(over)}.`,
    ].filter(Boolean).join(' ');
}

/** Whether two arrangements are the same piece in everything: the steps build them alike, so their text is the same. */
export const sameAs = (a: Arrangement | null, b: Arrangement | null): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

const begun = (onFile: Arrangement | null = null): Life => ({
    id: `piece-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`, arr: null, copy: { text: '', same: '' }, onFile, told: null,
});
const copyOf = (arr: Arrangement, text = writePiece(arr, new Date().toISOString())): Copy => ({ text, same: JSON.stringify({ ...arr, id: '' }) });

/** These, but for one that is the same as a later one: the later stands for both. */
const once = (lives: readonly Life[]): Life[] => lives.filter((l, i) => !lives.slice(i + 1).some((m) => m.copy.same === l.copy.same));

export class Pieces {
    /** Every step, a piece or the empty page (null), and which of them is on show. */
    private steps: (Arrangement | null)[] = [null];
    private at = 0;
    /** Which piece each step is a step of. */
    private readonly lifeOf = new WeakMap<Arrangement, Life>();
    /** Every piece there has been, the one that was on show last at the end. */
    private readonly lives: Life[] = [];
    /** The piece on show; with none on show, the one that would be begun. */
    private life = begun();
    /** What is on the device, as far as this page knows: what it found there, or was last able to put there. */
    private shown: Copy | null = null;
    private away: readonly Copy[] = [];
    /** The step the device was last given, or was found with: it is written to once for each change, and for nothing else. */
    private given: Arrangement | null = null;

    /** `notShown` says why a piece that can be read is not one the page shows, or null. */
    constructor(private readonly device: Device, private readonly notShown: (arr: Arrangement) => string | null) {}

    /** The piece on show, or null: the empty page. */
    get now(): Arrangement | null { return this.steps[this.at]; }
    /** What names the piece on show; with none on show, the one that would be begun. */
    get id(): string { return this.life.id; }
    /** How many steps Undo can take back, and how many Redo can do again. */
    get undo(): number { return this.at; }
    get redo(): number { return this.steps.length - 1 - this.at; }
    /** What Undo would put on show: null for the empty page, and where there is nothing to undo. */
    get before(): Arrangement | null { return this.at > 0 ? this.steps[this.at - 1] : null; }
    /** Whether the piece on show is as it was last saved as a file, or opened from one. */
    get onFile(): boolean { return this.now !== null && sameAs(this.now, this.life.onFile); }
    /** Whether the piece on show is kept on this device, as it is. */
    get kept(): boolean { return this.now === null || this.has(this.life); }

    /**
     * What was on this page when it was last left is on it again: the piece on show, and before it the pieces put away,
     * for Undo to bring back. One that cannot be read (kept by a newer version, or changed by hand), or shown, is not
     * opened in part and is left as it is: it is put away with the others once a piece is made here (keep). Gives why
     * the piece that was on show is not; null where it is, or there was none.
     */
    find(): string | null {
        const list = this.device.read(ASIDE), kept = this.device.read(KEPT);
        const come = (text: string): { readonly life: Life; readonly why: string | null } => {
            const read = readPiece(text);
            const why = read.ok === false ? read.why : this.notShown(read.piece);
            const arr = read.ok === true && why === null ? read.piece : null;
            const life: Life = { ...begun(), arr, copy: arr === null ? { text, same: text } : copyOf(arr, text) };
            if (arr !== null) this.lifeOf.set(arr, life);
            this.lives.push(life);
            return { life, why };
        };
        this.away = (list === null ? [] : readAside(list)).map((text) => come(text).life.copy);
        const last = kept === null ? null : come(kept);
        this.shown = last?.life.copy ?? null;
        this.steps = [...this.lives.filter((l) => l.arr !== null && l !== last?.life).map((l) => l.arr), last?.life.arr ?? null];
        this.at = this.steps.length - 1;
        this.given = this.now;
        if (this.now !== null) this.life = last!.life;
        return last?.why ?? null;
    }

    /** Another step on show: what was undone before it is forgotten, as a new step forgets it. */
    put(next: Arrangement | null): void {
        if (next !== null) this.lifeOf.set(next, this.life);
        this.steps.splice(this.at + 1);
        this.steps.push(next);
        this.at = this.steps.length - 1;
    }

    /** What is put on show next is another piece, opened from a file as this. */
    opening(piece: Arrangement): void { this.life = begun(piece); }

    /** The piece on show is on a file, as this. */
    filed(piece: Arrangement): void { this.life.onFile = piece; }

    /** Undo (-1) or Redo (1). Whether what is on show is the same piece still: not another, and not the empty page. */
    go(by: -1 | 1): boolean {
        const was = this.now;
        this.at += by;
        return was !== null && this.now !== null && this.lifeOf.get(was) === this.lifeOf.get(this.now);
    }

    /**
     * Keep what the page has on this device, where it is not what is kept already. The page calls this each time it is
     * shown, so no change can be made without it. Gives what there is to tell of pieces that are not kept.
     */
    keep(): NotKept {
        const now = this.now;
        if (now === this.given) return { refused: [], over: [] };
        this.given = now;
        // Whatever is made on the empty page is another piece.
        this.life = now === null ? begun() : this.lifeOf.get(now)!;
        const on = now === null ? null : this.life;
        if (on !== null) {
            if (this.lives.includes(on)) this.lives.splice(this.lives.indexOf(on), 1);
            this.lives.push(on);
        }
        // The piece whose place on the device the one on show takes, where that is another; and each piece as it is to be kept.
        const under = this.lives.find((l) => l !== on && l.copy === this.shown) ?? null;
        const newest = new Map<Life, Arrangement>();
        for (const step of this.steps) if (step !== null) newest.set(this.lifeOf.get(step)!, step);
        if (on !== null) newest.set(on, now!);
        for (const [life, arr] of newest) if (life.arr !== arr) { life.arr = arr; life.copy = copyOf(arr); }

        // Where there is no room for them all it is the first that go. One that this page cannot show is put last: it could
        // not be brought back to be saved, as any other can. One that is the same as the piece on show is put first: it is
        // wanted only once that piece is changed.
        const place = (l: Life): number => (l.arr === null ? 2 : l.copy.same === on?.copy.same ? 0 : 1);
        const away = once(this.lives.filter((l) => l !== on)).sort((a, b) => place(a) - place(b));
        const room = roomAside(away.map((l) => l.copy.text));
        const list = away.slice(away.length - room);
        // The ones put away first, and then the one on show in the place of what was there: a piece on its way from the
        // one place to the other is never in neither. One that could not be put away stays where it is, as it is to be
        // kept, where nothing is on show to want the place; and one that this page cannot show stays whatever is.
        let listed = this.list(list);
        const before = this.shown, left = under !== null && !this.away.some((c) => c.same === under.copy.same);
        this.show(left && (on === null || under.arr === null) ? under : on);
        // Where there was no room for a piece in both places at once, there may be now.
        if (!listed && this.shown !== before) listed = this.list(list);

        const lost = once(this.lives).filter((l) => l !== on && this.lost(l));
        for (const life of this.lives) if (!lost.includes(life)) life.told = null;
        const names = lost.filter((l) => l.told === null).map((l) => { l.told = listed ? 'over' : 'refused'; return l.arr!.title; });
        return listed ? { refused: [], over: names } : { refused: names, over: [] };
    }

    /**
     * What leaving would lose, and how it is come to: the piece on show (`by` is null), or else the last of those put
     * away that can still be brought back; null where there is none. One that went for want of room was told as it did.
     */
    losing(): { readonly title: string; readonly saved: boolean; readonly by: 'Undo' | 'Redo' | null } | null {
        const on = this.now === null ? null : this.life;
        if (on !== null && this.lost(on)) return { title: on.arr!.title, saved: on.onFile !== null, by: null };
        for (const life of once(this.lives).reverse()) {
            const step = this.steps.findIndex((s) => s !== null && this.lifeOf.get(s) === life);
            if (life !== on && life.told !== 'over' && step >= 0 && this.lost(life)) return { title: life.arr!.title, saved: life.onFile !== null, by: step < this.at ? 'Undo' : 'Redo' };
        }
        return null;
    }

    /** Whether the device holds something else than this page left there: another page has been at work since. */
    get stale(): boolean {
        return this.device.read(KEPT) !== (this.shown?.text ?? null)
            || this.device.read(ASIDE) !== (this.away.length === 0 ? null : writeAside(this.away.map((c) => c.text)));
    }

    /** Whether a piece is on the device, as it is to be kept: on show there, or put away. */
    private has(life: Life): boolean { return [this.shown, ...this.away].some((c) => c !== null && c.same === life.copy.same); }
    /** Whether a piece would go with the page: it is not on the device, nor as it was last saved. */
    private lost(life: Life): boolean { return life.arr !== null && !this.has(life) && !sameAs(life.arr, life.onFile); }

    /** Put a piece on the device as the one on show, or take off what is there (null). */
    private show(life: Life | null): void {
        const copy = life?.copy ?? null;
        if (copy !== this.shown && this.device.write(KEPT, copy?.text ?? null)) this.shown = copy;
    }
    /** Put these on the device as the ones put away. Whether that is what is there. */
    private list(lives: readonly Life[]): boolean {
        const there = (): boolean => lives.length === this.away.length && lives.every((l, i) => l.copy === this.away[i]);
        if (!there() && this.device.write(ASIDE, lives.length === 0 ? null : writeAside(lives.map((l) => l.copy.text)))) this.away = lives.map((l) => l.copy);
        return there();
    }
}
