// The pieces of the Ensemble page: every step of each, for Undo and Redo, and what of them is kept on the device.
//
// The page asks nothing before New, Open or Undo takes a piece off it, since the piece is kept: the one on show under
// one name on the device, and those put away under another, the one on show last at the end. What is kept of each is
// worked out afresh from the steps at every change, whatever the change was, by one rule:
//
// - the piece on show is kept as it is;
// - every other is kept as its newest step on this page: with all that Redo would bring back of it, and not as Undo
//   passed through it on the way to another. So is one that Redo has come into, beside the step of it that is on show,
//   until Redo has come to its newest or it is changed; put away before that, it is put away as it was left, and that is
//   what Undo comes to first;
// - of two that are the same in everything but their id (the example, or a file, opened twice), one is kept: where one of
//   them is on show, to be changed, the other is kept beside it only while there is room for more.
//
// A device may have no room, or refuse. What is on it gives way to nothing but what is to stand in its place: the whole
// of a change is made there, or none of it, and a piece is there as it was before until it can be there as it is. So where
// there is no room it is the piece on show that is not kept, which the page says for as long as it is so, and not one that
// was safe. A piece put away that is not on the device, nor as it was last saved as a file, never goes without its name
// being told; and Undo or Redo has it until the page is left, for it to be saved.
//
// The same holds of what another page has put there: a piece may be open in two tabs. Before anything is written, what
// is there that this page did not put there is taken in (takeIn), and has its place among the pieces put away. Where it is
// the piece on show here, gone on with there, they are two pieces from then on, and that is told: neither is written over
// the other. So that it need not come to that, a page that is come back to looks whether it is behind, and is loaded again.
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
/** A copy that is on the device, or is to be, and the piece it is of: as that is to be kept now, or as it was before. */
interface Held { readonly of: Life; readonly copy: Copy }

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

/** A piece to be told of, once: one that is not kept, or the piece on show as another page has it. */
export interface NotKept {
    /** Its name: where it is the one that was on show until now, as it was then. */
    readonly title: string;
    /**
     * The device would not keep it (leaving asks about it), or there was no more room for it among the ones put away. Or it
     * is kept, and is the piece on show here as another page has gone on with it: the two are two pieces now.
     */
    readonly why: 'refused' | 'over' | 'elsewhere';
    /** What comes to it, until the page is left. */
    readonly by: 'Undo' | 'Redo';
}

/** That, in words, with what to do. Empty for nothing. (Two pieces may have one name: the one there is no more room for is said to be the oldest.) */
export const notKeptWords = (gone: readonly NotKept[]): string => gone.map(({ title, why, by }) => ({
    refused: `This device could not keep "${title}": save it before you leave.`,
    over: `There is no more room for the oldest, "${title}": ${by} has it until you leave.`,
    elsewhere: `Another tab has changed this piece too. That one, "${title}", is put away: press ${by} until it is back.`,
})[why]).join(' ');

/** Whether two arrangements are the same piece in everything: the steps build them alike, so their text is the same. */
export const sameAs = (a: Arrangement | null, b: Arrangement | null): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

const begun = (onFile: Arrangement | null = null): Life => ({
    id: `piece-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`, arr: null, copy: { text: '', same: '' }, onFile, told: null,
});
const copyOf = (arr: Arrangement, text = writePiece(arr, new Date().toISOString())): Copy => ({ text, same: JSON.stringify({ ...arr, id: '' }) });
/** What names the piece that a text is of; null where it is none that can be read. */
const idIn = (text: string | null): string | null => { const read = text === null ? null : readPiece(text); return read?.ok ? read.piece.id : null; };

/** These, but for one that is the same as a later one: the later stands for both. */
const once = (lives: readonly Life[]): Life[] => lives.filter((l, i) => !lives.slice(i + 1).some((m) => m.copy.same === l.copy.same));
const held = (of: Life): Held => ({ of, copy: of.copy });
const alike = (a: readonly Held[], b: readonly Held[]): boolean => a.length === b.length && a.every((h, i) => h.copy === b[i].copy);
/** The last of these, as many as there is room for among the ones put away. */
const roomed = (list: readonly Held[]): readonly Held[] => list.slice(list.length - roomAside(list.map((h) => h.copy.text)));
/** Whether a piece is on a file, as it is to be kept. */
const inFile = (life: Life): boolean => life.arr !== null && sameAs(life.arr, life.onFile);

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
    /** The piece on show as it was left, where Redo has come into it and has not come to that yet. */
    private left: Life | null = null;
    /** What is on the device, as far as this page knows: what it found there, or was last able to put there. */
    private shown: Held | null = null;
    private away: readonly Held[] = [];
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
     * Whether a page opened now would show the piece on show: as it is, or as another page has gone on with it since. One that
     * is kept only as it was put away before is not come back to; nor is one that another page has put another in the place of.
     */
    get comesBack(): boolean {
        const now = this.now, there = this.device.read(KEPT);
        if (now === null || !this.kept || there === null) return false;
        return there === this.shown?.copy.text ? this.shown.copy.same === this.life.copy.same : idIn(there) === now.id;
    }

    /**
     * What was on this page when it was last left is on it again: the piece on show, and before it the pieces put away,
     * for Undo to bring back. One that cannot be read (kept by a newer version, or changed by hand), or shown, is not
     * opened in part and is left as it is: it is put away with the others once a piece is made here (keep). Gives why
     * the piece that was on show is not; null where it is, or there was none.
     */
    find(): string | null {
        const there = this.there;
        const come = (text: string): { readonly life: Life; readonly why: string | null } => {
            const read = this.read(text);
            this.lives.push(read.life);
            return read;
        };
        this.away = there.away.map((text) => held(come(text).life));
        const last = there.shown === null ? null : come(there.shown);
        this.shown = last === null ? null : held(last.life);
        this.steps = [...this.lives.filter((l) => l.arr !== null && l !== last?.life).map((l) => l.arr), last?.life.arr ?? null];
        this.at = this.steps.length - 1;
        this.given = this.now;
        if (this.now !== null) this.life = last!.life;
        return last?.why ?? null;
    }

    /**
     * Another step on show: what was undone before it is forgotten, as a new step forgets it. But where another piece, or
     * the empty page, takes the place of one that Redo has come into, that one as it was left is not: it is a step still,
     * the last before this.
     */
    put(next: Arrangement | null): void {
        const on = this.now, left = this.left?.arr ?? null;
        if (next !== null) this.lifeOf.set(next, this.life);
        this.steps.splice(this.at + 1);
        if (left !== null && (next === null || this.lifeOf.get(on) !== this.life)) this.steps.push(left);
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
     * shown, so no change can be made without it. Gives what there is to tell of pieces that are not kept. `again`: though
     * the page has the piece it had, for that to be the one on show there, whatever another page has put in its place.
     */
    keep(again = false): readonly NotKept[] {
        const now = this.now, was = this.given;
        if (now === was && !again) return [];
        this.given = now;
        // Whatever is made on the empty page is another piece.
        this.life = now === null ? begun() : this.lifeOf.get(now)!;
        const on = now === null ? null : this.life, from = was === null ? null : this.lifeOf.get(was)!;
        const taken = this.takeIn(on);
        if (on !== from) this.leave(on);
        if (this.left !== null && (this.left.arr === now || !this.steps.includes(this.left.arr))) this.left = null;
        if (on !== null) {
            if (this.lives.includes(on)) this.lives.splice(this.lives.indexOf(on), 1);
            this.lives.push(on);
        }
        // Each piece as it is to be kept.
        const newest = new Map<Life, Arrangement>();
        for (const step of this.steps) if (step !== null) newest.set(this.lifeOf.get(step)!, step);
        if (on !== null) newest.set(on, now!);
        for (const [life, arr] of newest) if (life.arr !== arr) { life.arr = arr; life.copy = copyOf(arr); }

        // Where there is no room for them all it is the first that go. Those that this page cannot show are put last, and
        // none of them goes: it could not be brought back to be saved, as any other can. One that is the same as the piece on
        // show is put first: it is wanted only once that piece is changed.
        const place = (l: Life): number => (l.arr === null ? 2 : l.copy.same === on?.copy.same ? 0 : 1);
        const others = once(this.others).sort((a, b) => place(a) - place(b));
        // Beside the one on show, in this order, what the device will have: all of them, as they are to be kept; what is
        // there of them, as they are to be or as they were before; and of that, what no file has.
        const there = (lives: readonly Life[]): Held[] => [...new Set(lives.flatMap((l) => this.standing(l) ?? []))];
        const wanted = [others.map(held), ...(on === null ? [] : [there(others), there(others.filter((l) => !inFile(l)))])], lists = wanted.map(roomed);
        const last = others.filter((l) => l.arr === null).length;
        const got = lists.findIndex((list, i) => list.length >= last && !lists.slice(0, i).some((l) => alike(l, list)) && this.hold(on === null ? null : held(on), list));
        // If none of it, the piece that is on show there is so still, as it is to be kept.
        const under = got >= 0 ? undefined : others.find((l) => l.id === this.shown?.of.id);
        if (under !== undefined) this.hold(held(under), this.away);

        const lost = once(this.others).filter((l) => this.lost(l));
        for (const life of this.others) if (!lost.includes(life)) life.told = null;
        if (on !== null) on.told = null;
        // One that no step has any more could not be brought back to be saved: it is a step again. So is the piece on show as
        // another page has it, where that is another than this: it is told of, and is to be come to.
        const elsewhere = taken.filter((l) => l.copy.same !== on!.copy.same);
        for (const life of [...elsewhere, ...lost]) if (!this.steps.includes(life.arr)) this.stepAgain(life.arr!);
        const by = (l: Life): 'Undo' | 'Redo' => (this.steps.indexOf(l.arr) < this.at ? 'Undo' : 'Redo');
        return [
            ...elsewhere.filter((l) => !lost.includes(l)).map((l): NotKept => ({ title: l.arr!.title, why: 'elsewhere', by: by(l) })),
            ...lost.filter((l) => l.told === null).map((l): NotKept => {
                l.told = wanted[got]?.some((h) => h.copy.same === l.copy.same) ? 'over' : 'refused';
                return { title: l === from ? was!.title : l.arr!.title, why: l.told, by: by(l) };
            }),
        ];
    }

    /**
     * What leaving would lose, and how it is come to: the piece on show (`by` is null), or else the last of those put
     * away; null where there is none. One that went for want of room was told as it did.
     */
    losing(): { readonly title: string; readonly saved: boolean; readonly by: 'Undo' | 'Redo' | null } | null {
        const on = this.now === null ? null : this.life;
        if (on !== null && this.lost(on)) return { title: on.arr!.title, saved: on.onFile !== null, by: null };
        const life = once(this.others).reverse().find((l) => l.told !== 'over' && this.lost(l));
        return life === undefined ? null : { title: life.arr!.title, saved: life.onFile !== null, by: this.steps.indexOf(life.arr) < this.at ? 'Undo' : 'Redo' };
    }

    /** Whether the device holds something else than this page left there: another page has been at work since. */
    get stale(): boolean {
        return this.device.read(KEPT) !== (this.shown?.copy.text ?? null)
            || this.device.read(ASIDE) !== (this.away.length === 0 ? null : writeAside(this.away.map((h) => h.copy.text)));
    }
    /**
     * Whether another page has gone on from what is here, so that this one loaded again would show what there is now. The
     * piece on show has to be there still, as it is or as the other has it: where it is gone (what the device kept was
     * cleared), this page is the only one to have it, and its next change puts it back.
     */
    get behind(): boolean {
        const now = this.now, { shown, away } = this.there;
        return this.stale && (now === null || [shown, ...away].some((text) => text === this.life.copy.text || idIn(text) === now.id));
    }

    /** The texts on the device, as they are now. */
    private get there(): { readonly shown: string | null; readonly away: readonly string[] } {
        const list = this.device.read(ASIDE);
        return { shown: this.device.read(KEPT), away: list === null ? [] : readAside(list) };
    }
    /** The piece that a text on the device is, or why this page cannot show it: such a one is kept as the text it is. */
    private read(text: string): { readonly life: Life; readonly why: string | null } {
        const read = readPiece(text);
        const why = read.ok === false ? read.why : this.notShown(read.piece);
        const arr = read.ok === true && why === null ? read.piece : null;
        const life: Life = { ...begun(), arr, copy: arr === null ? { text, same: text } : copyOf(arr, text) };
        if (arr !== null) this.lifeOf.set(arr, life);
        return { life, why };
    }
    /**
     * What another page has put on the device since is taken in, before anything is written there. What this page has as well
     * is known by what is in it, whichever page wrote it last. A piece that was put away here, and is there no more as it was,
     * is as the other page has it now: that has gone on with it. Any other is one more that is put away. Gives those of them
     * that are the piece on show here (`on`), as the other page has it.
     */
    private takeIn(on: Life | null): readonly Life[] {
        if (!this.stale) return [];
        const { shown, away } = this.there, had = this.held;
        const lives = new Map([...away, ...(shown === null ? [] : [shown])].map((text) => [text, this.read(text).life]));
        const there = [...lives.values()].map((l) => l.copy.same);
        const gone = this.lives.filter((l) => l !== on && l.arr !== null && this.has(l) && !there.includes(l.copy.same));
        const elsewhere: Life[] = [];
        const come = new Map([...lives].map(([text, life]): [string, Held] => {
            const has = this.lives.filter((l) => l.copy.same === life.copy.same);
            const of = had.find((h) => h.copy.same === life.copy.same)?.of ?? has[0];
            if (of !== undefined) {
                for (const l of has) l.copy = life.copy;
                return [text, { of, copy: life.copy }];
            }
            const i = life.arr === null ? -1 : gone.findIndex((l) => l.arr!.id === life.arr!.id);
            if (i < 0) {
                this.lives.push(life);
                if (on !== null && life.arr?.id === this.now!.id) elsewhere.push(life);
                return [text, held(life)];
            }
            const [was] = gone.splice(i, 1), last = this.steps.reduce((n, s, k) => (s !== null && this.lifeOf.get(s) === was ? k : n), -1);
            // Its newest step is what it is there now. (One that no step has here needs none: it is on the device.)
            if (last >= 0) { this.steps.splice(last + 1, 0, life.arr); if (last < this.at) this.at += 1; }
            this.lifeOf.set(life.arr!, was);
            was.arr = life.arr;
            was.copy = life.copy;
            return [text, held(was)];
        }));
        this.away = away.map((text) => come.get(text)!);
        this.shown = shown === null ? null : come.get(shown)!;
        return elsewhere;
    }

    /** Every piece but the one on show; and that one as it was left, where it is to be kept so as well. */
    private get others(): Life[] {
        const on = this.now === null ? null : this.life;
        return [...this.lives.filter((l) => l !== on), ...(this.left === null ? [] : [this.left])];
    }
    /**
     * This piece has come on show: as it was left, it is kept as another would be. What the device has of it is of it as
     * it was left; what is put on show there from here on is not.
     */
    private leave(on: Life | null): void {
        const left = on === null || on.arr === null ? null : { ...on };
        this.left = left;
        if (left === null) return;
        const its = (h: Held): Held => (h.of === on ? { of: left, copy: h.copy } : h);
        if (this.shown !== null) this.shown = its(this.shown);
        this.away = this.away.map(its);
    }
    /** All that is on the device, what is on show there last. */
    private get held(): readonly Held[] { return this.shown === null ? this.away : [...this.away, this.shown]; }
    /**
     * What is on the device of a piece: as it is to be kept, or else as it was before. (A step that Redo or Undo has only
     * gone through is there as the one on show: it is not what is kept of the piece as it was left, and is the last to be
     * taken for the piece once that is put away.)
     */
    private standing(life: Life): Held | undefined {
        return this.held.find((h) => h.copy.same === life.copy.same)
            ?? this.held.find((h) => h.of.id === life.id && (life !== this.left || h.of !== this.life));
    }
    /** Whether a piece is on the device, as it is to be kept: on show there, or put away. */
    private has(life: Life): boolean { return this.held.some((h) => h.copy.same === life.copy.same); }
    /** Whether a piece would go with the page: it is not on the device, nor as it was last saved. */
    private lost(life: Life): boolean { return life.arr !== null && !this.has(life) && !inFile(life); }

    /**
     * A step that was forgotten is one again: before the piece, or the empty page, that the last step was made from. So
     * Undo takes back that step first, and what was told of it is so still.
     */
    private stepAgain(step: Arrangement): void {
        const lifeAt = (i: number): Life | null => { const s = this.steps[i]; return s === null ? null : this.lifeOf.get(s)!; };
        let i = Math.max(0, this.at - 1);
        while (i > 0 && lifeAt(i) !== null && lifeAt(i - 1) === lifeAt(i)) i -= 1;
        this.steps.splice(i, 0, step);
        this.at += 1;
    }

    /**
     * Have the device hold this as the piece on show and these as the ones put away: both, or what it held before. They
     * are written one after the other, first the one that puts a piece in two places for a moment and not in none (of two
     * that change places, one is in none). Where the second is refused the first is put back as it was; and where the first
     * is, the other is tried before it, for it may make the room.
     */
    private hold(shown: Held | null, away: readonly Held[]): boolean {
        const was = { shown: this.shown, away: this.away };
        const show = (to: Held | null) => (): boolean => {
            if (this.shown?.copy !== to?.copy && this.device.write(KEPT, to?.copy.text ?? null)) this.shown = to;
            return this.shown?.copy === to?.copy;
        };
        const list = (to: readonly Held[]) => (): boolean => {
            if (!alike(to, this.away) && this.device.write(ASIDE, to.length === 0 ? null : writeAside(to.map((h) => h.copy.text)))) this.away = to;
            return alike(to, this.away);
        };
        const both = [{ go: list(away), back: list(was.away) }, { go: show(shown), back: show(was.shown) }];
        // One brought back is on show there before it is off the list.
        if (shown !== null && was.away.some((h) => h.of.id === shown.of.id)) both.reverse();
        const [one, other] = both;
        if (one.go()) return other.go() || (one.back(), false);
        return other.go() && (one.go() || (other.back(), false));
    }
}
