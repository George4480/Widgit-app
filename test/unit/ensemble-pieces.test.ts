// The Ensemble page's pieces (src/ensemble/pieces.ts): Undo and Redo, and what of each piece is kept on the device. No
// page and no browser: the device is given, one that keeps everything, or one that refuses or has little room.
import { describe, expect, it } from 'vitest';
import { ASIDE, KEPT, notKeptWords, Pieces, type NotKept } from '../../src/ensemble/pieces';
import type { Arrangement } from '../../src/music/arrangement';
import { ASIDE_MOST, ASIDE_ROOM, writePiece } from '../../src/music/arrangement-file';
import { demoArrangement } from '../../src/teach/arrangement-demo';

/** A piece of one part that is played once: the example's tune. */
const SMALL: Arrangement = (({ parts, ...rest }) => ({ ...rest, parts: parts.slice(1, 2) }))(demoArrangement('piece-small'));
/** A piece told from every other by its name; the same name twice is the same piece in everything but its id. */
const named = (title: string, id = `piece-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`): Arrangement => ({ ...SMALL, title, id });
/** The same, of one part to eight: how many, its name decides, so that a piece takes now more room and now less. */
const sized = (title: string, id?: string): Arrangement => {
    const many = 1 + [...title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1009, 7) % 8;
    return { ...named(title, id), parts: Array.from({ length: many }, (_, i) => ({ ...SMALL.parts[0], id: `part-${i + 1}` })) };
};
/** What is told, by the names of the pieces. */
interface Telling { readonly refused: readonly string[]; readonly over: readonly string[] }
const telling = (gone: readonly NotKept[]): Telling => ({
    refused: gone.filter((g) => g.why === 'refused').map((g) => g.title), over: gone.filter((g) => g.why === 'over').map((g) => g.title),
});
const NOTHING: Telling = { refused: [], over: [] };

/** Whether a device refuses a text under a name, or to take off what is there (null). */
type Refuses = (name: string, text: string | null, held: ReadonlyMap<string, string>) => boolean;
class Fake {
    readonly held = new Map<string, string>();
    /** What was asked of it since this was last read: a name, `off` before one taken off, `no` before one refused. */
    wrote: string[] = [];
    constructor(public refuses: Refuses = () => false) {}
    read = (name: string): string | null => this.held.get(name) ?? null;
    write = (name: string, text: string | null): boolean => {
        const no = this.refuses(name, text, this.held);
        this.wrote.push(`${no ? 'no ' : text === null ? 'off ' : ''}${name === KEPT ? 'on show' : 'away'}`);
        if (no) return false;
        if (text === null) this.held.delete(name); else this.held.set(name, text);
        return true;
    };
    /** The names of the pieces put away on it, and of the one on show; one that is no piece of this version, as its text. */
    get away(): string[] { return (JSON.parse(this.held.get(ASIDE) ?? '[]') as string[]).map(titleOf); }
    get shown(): string | null { const text = this.held.get(KEPT); return text === undefined ? null : titleOf(text); }
}
const titleOf = (text: string): string => { const file = JSON.parse(text); return file.format === 1 ? file.piece.title : text; };
/** The first, and what is done to it until it is longer: a piece that grows as it is written. */
const growing = (title: string, id?: string): Arrangement => (/ in full$/.test(title)
    ? { ...named(title, id), parts: Array.from({ length: 8 }, (_, i) => ({ ...SMALL.parts[0], id: `part-${i + 1}` })) } : named(title, id));
const room = (most: number): Refuses => (name, text, held) => text !== null && [...held].reduce((n, [k, t]) => n + (k === name ? 0 : t.length), text.length) > most;
/** How much is on a device; and how much these pieces are, put away. */
const amount = (device: Fake): number => [...device.held.values()].reduce((n, t) => n + t.length, 0);
const amountAway = (...pieces: Arrangement[]): number => JSON.stringify(pieces.map((p) => writePiece(p, new Date().toISOString()))).length;

/** The page's own doings, each followed by what the page then does: it is shown, and keeps what it has. */
const pageOn = (device: Fake, piece = named) => {
    const pieces = new Pieces(device, (arr) => (arr.parts.length > 8 ? 'It has too many parts.' : null));
    const why = pieces.find();
    /** What was last told of, whole. */
    let gone: readonly NotKept[] = [];
    const then = (act: () => void): Telling => { act(); gone = pieces.keep(); return telling(gone); };
    return {
        pieces, why, get gone() { return gone; },
        make: (title: string) => then(() => pieces.put(piece(title))),
        fresh: () => then(() => pieces.put(null)),
        open: (title: string) => then(() => { const arr = piece(title, 'piece-from-a-file'); pieces.opening(arr); pieces.put(arr); }),
        undo: (n = 1) => { let last = NOTHING; for (let i = 0; i < n; i++) last = then(() => { pieces.go(-1); }); return last; },
        redo: (n = 1) => { let last = NOTHING; for (let i = 0; i < n; i++) last = then(() => { pieces.go(1); }); return last; },
        /** Shown again as it is, for the device to have it on show. */
        again: () => { gone = pieces.keep(true); return telling(gone); },
        save: () => pieces.filed(pieces.now!),
        /** Every step there is, by name, from the first: what Undo and Redo go through. */
        all: () => { const back = pieces.undo; while (pieces.undo > 0) pieces.go(-1); const names = [pieces.now?.title ?? null]; while (pieces.redo > 0) { pieces.go(1); names.push(pieces.now?.title ?? null); } while (pieces.undo > back) pieces.go(-1); return names; },
    };
};

describe('whether a page opened now would show the piece on show', () => {
    it('is not where the device refuses it, nor where all it has of it is the same piece as it was put away before', () => {
        const device = new Fake(), page = pageOn(device);
        expect(page.pieces.comesBack, 'there is no piece').toBe(false);
        page.make('Autumn');
        expect(page.pieces.comesBack).toBe(true);
        page.open('Winter');
        expect([device.shown, device.away, page.pieces.comesBack]).toEqual(['Winter', ['Autumn'], true]);
        device.refuses = () => true;
        // The same as the one that was put away: the device has it, and shows another.
        page.open('Autumn');
        expect([device.shown, device.away, page.pieces.kept, page.pieces.comesBack]).toEqual(['Winter', ['Autumn'], true, false]);
        page.make('Autumn, slower');
        expect([page.pieces.kept, page.pieces.comesBack]).toEqual([false, false]);
        device.refuses = () => false;
        page.make('Autumn, slowest');
        expect([device.shown, page.pieces.comesBack]).toEqual(['Autumn, slowest', true]);
    });
});

describe('a piece put away is kept with all that was done to it', () => {
    it('whichever way it went: by New, by Open, or gone back through with Undo to the one before it', () => {
        const device = new Fake(), page = pageOn(device);
        page.make('Autumn 1');
        page.make('Autumn 2');
        page.fresh();
        expect([device.shown, device.away]).toEqual([null, ['Autumn 2']]);
        for (const n of [1, 2, 3, 4]) page.make(`Winter ${n}`);
        expect([device.shown, device.away]).toEqual(['Winter 4', ['Autumn 2']]);
        // Undo until Autumn is back: every step of Winter is passed on the way, the first of them last.
        page.undo(3);
        expect([device.shown, device.away], 'the piece on show is kept as it is, undone or not').toEqual(['Winter 1', ['Autumn 2']]);
        page.undo();
        expect([device.shown, device.away], 'the empty page').toEqual([null, ['Autumn 2', 'Winter 4']]);
        page.undo();
        expect([device.shown, device.away]).toEqual(['Autumn 2', ['Winter 4']]);
        // Come back to, Undo brings it as it was. And so where a change has been made in between, which forgets Redo.
        expect(pageOn(device).all()).toEqual(['Winter 4', 'Autumn 2']);
        page.make('Autumn 3');
        expect(page.pieces.redo).toBe(0);
        expect(pageOn(device).all()).toEqual(['Winter 4', 'Autumn 3']);
        // One opened over it, gone back from after a change, is kept with the change.
        page.open('Spring 1');
        page.make('Spring 2');
        page.undo(2);
        expect([device.shown, device.away]).toEqual(['Autumn 3', ['Winter 4', 'Spring 2']]);
    });

    it('two that are the same but for their id are kept once where both are put away; and what is put away is there still while the same is on show, to be changed', () => {
        const device = new Fake(), page = pageOn(device);
        page.make('Example');
        page.fresh();
        page.open('Example');
        page.fresh();
        expect([device.shown, device.away]).toEqual([null, ['Example']]);
        page.open('Example');
        expect([device.shown, device.away], 'the same as the one on show').toEqual(['Example', ['Example']]);
        // Changed on this page, or on one loaded again: the one put away is as it was.
        page.make('Example, faster');
        expect([device.shown, device.away]).toEqual(['Example, faster', ['Example']]);
        page.undo();
        const again = pageOn(device);
        expect(again.all()).toEqual(['Example', 'Example']);
        again.make('Example, slower');
        expect([device.shown, device.away]).toEqual(['Example, slower', ['Example']]);
    });

    it('of two that are the same it is the later that stands for both: what was put away longest ago goes first, and not what was put away again', () => {
        const device = new Fake(), page = pageOn(device);
        for (const name of ['Example', ...[2, 3, 4, 5, 6, 7, 8].map((n) => `Lesson ${n}`)]) { page.make(name); page.fresh(); }
        page.make('Example');
        page.fresh();
        expect(device.away).toEqual([...[2, 3, 4, 5, 6, 7, 8].map((n) => `Lesson ${n}`), 'Example']);
        page.make('Lesson 9');
        expect(page.fresh()).toEqual({ refused: [], over: ['Lesson 2'] });
        expect(device.away).toEqual([3, 4, 5, 6, 7, 8].map((n) => `Lesson ${n}`).concat('Example', 'Lesson 9'));
        // Its turn come, it goes as one piece, and is told of once.
        for (const n of [10, 11, 12, 13, 14, 15]) { page.make(`Lesson ${n}`); expect(page.fresh().over, `lesson ${n}`).toEqual([`Lesson ${n - 7}`]); }
        page.make('Lesson 16');
        expect(page.fresh()).toEqual({ refused: [], over: ['Example'] });
    });

    it('they are in the order they were last on show in, and not the one they were begun in', () => {
        const device = new Fake(), page = pageOn(device);
        page.make('Autumn 1');
        page.fresh();
        page.make('Winter');
        page.undo(2);
        page.make('Autumn 2');
        expect(page.fresh()).toEqual(NOTHING);
        expect(device.away).toEqual(['Winter', 'Autumn 2']);
    });

    it('the device is written to once for each change, and not for the page being shown again; a piece on its way out is put away before it is let go', () => {
        const device = new Fake(), page = pageOn(device);
        const wrote = () => device.wrote.splice(0);
        expect(page.pieces.keep()).toEqual([]);
        expect(wrote(), 'an empty page, on a device with nothing on it').toEqual([]);
        page.make('Autumn');
        page.pieces.keep();
        expect(wrote()).toEqual(['on show']);
        page.fresh();
        expect(wrote()).toEqual(['away', 'off on show']);
        page.make('Winter');
        expect(wrote(), 'what is put away is as it was').toEqual(['on show']);
        // Come back to: what is there is read, and not written again for being read.
        const again = pageOn(device);
        again.pieces.keep();
        expect(wrote()).toEqual([]);
        expect(again.pieces.stale).toBe(false);
        // Brought back by Undo, it is on show there before it is off the list.
        again.fresh();
        wrote();
        again.undo();
        expect([wrote(), device.shown, device.away]).toEqual([['on show', 'away'], 'Winter', ['Autumn']]);
    });

    it('Undo and Redo say whether what they put on show is the same piece still', () => {
        const page = pageOn(new Fake()), pieces = page.pieces;
        page.make('Autumn 1');
        page.make('Autumn 2');
        page.open('Winter 1');
        page.fresh();
        const went = (by: -1 | 1) => [pieces.go(by), pieces.now?.title ?? null];
        expect([went(-1), went(-1), went(-1), went(-1)]).toEqual([[false, 'Winter 1'], [false, 'Autumn 2'], [true, 'Autumn 1'], [false, null]]);
        expect([went(1), went(1), went(1), went(1)]).toEqual([[false, 'Autumn 1'], [true, 'Autumn 2'], [false, 'Winter 1'], [false, null]]);
    });

    it('a page brought back by the browser knows that another has been at work since', () => {
        const device = new Fake(), first = pageOn(device);
        first.make('Autumn');
        expect(first.pieces.stale).toBe(false);
        const second = pageOn(device);
        expect(first.pieces.stale, 'one that only looked').toBe(false);
        second.make('Autumn, faster');
        expect(first.pieces.stale, 'the piece on show').toBe(true);
        const third = pageOn(device);
        third.fresh();
        third.make('Autumn, faster');
        const list = new Fake(); list.held.set(KEPT, device.held.get(KEPT)!);
        const alone = pageOn(list);
        list.held.set(ASIDE, JSON.stringify([writePiece(named('Winter'))]));
        expect(alone.pieces.stale, 'the ones put away').toBe(true);
        // A device that keeps nothing holds nothing else.
        const none = pageOn(new Fake(() => true));
        none.make('Autumn');
        expect(none.pieces.stale).toBe(false);
    });
});

describe('a piece that is open on two pages at once', () => {
    /** One piece for as long as its name begins with the same word, as on the page: what it is called can be changed. */
    const one = (title: string, id = `piece-${title.split(' ')[0].toLowerCase()}`): Arrangement => named(title, id);
    const told = (page: ReturnType<typeof pageOn>) => page.gone.map(({ title, why, by }) => [title, why, by]);

    it('changed on both: neither is written over the other; that they are two now is told, once, and Undo takes back what was done here first', () => {
        const device = new Fake(), first = pageOn(device, one);
        first.make('Autumn 1');
        const second = pageOn(device, one);
        second.make('Autumn faster');
        expect(device.shown).toBe('Autumn faster');
        // The first page has not looked since.
        first.make('Autumn 2');
        expect([device.shown, device.away]).toEqual(['Autumn 2', ['Autumn faster']]);
        expect(told(first)).toEqual([['Autumn faster', 'elsewhere', 'Undo']]);
        expect(notKeptWords(first.gone)).toBe('Another tab has changed this piece too. That one, "Autumn faster", is put away: press Undo until it is back.');
        first.make('Autumn 3');
        expect([device.shown, device.away, told(first)]).toEqual(['Autumn 3', ['Autumn faster'], []]);
        expect(first.all()).toEqual([null, 'Autumn faster', 'Autumn 1', 'Autumn 2', 'Autumn 3']);
        first.undo();
        expect(first.pieces.now!.title).toBe('Autumn 2');
        first.undo(2);
        expect([first.pieces.now!.title, device.shown, device.away]).toEqual(['Autumn faster', 'Autumn faster', ['Autumn 3']]);
        // And the second page, behind in its turn: what is there of the first page's is not lost either.
        second.make('Autumn slower');
        expect(device.shown).toBe('Autumn slower');
        expect(device.away).toEqual(['Autumn 3']);
        expect(told(second)).toEqual([['Autumn 3', 'elsewhere', 'Undo']]);
    });

    it('changed to the same on both, there is one of it, and nothing to tell', () => {
        const device = new Fake(), first = pageOn(device, one);
        first.make('Autumn 1');
        const second = pageOn(device, one);
        second.make('Autumn 2');
        device.held.set(KEPT, device.held.get(KEPT)!.replace(/"saved": "[^"]*"/, '"saved": "2026-12-29T10:00:00.000Z"'));
        first.make('Autumn 2');
        expect([device.shown, told(first)]).toEqual(['Autumn 2', []]);
    });

    it('however often each is changed in its turn, there is one more of it and no more: the other page\'s, as it is now', () => {
        const device = new Fake(), first = pageOn(device, one);
        first.make('Winter 1');
        first.fresh();
        first.make('Autumn 0');
        const second = pageOn(device, one);
        for (let n = 1; n <= 12; n++) {
            first.make(`Autumn a${n}`);
            expect([device.shown, device.away]).toEqual([`Autumn a${n}`, n === 1 ? ['Winter 1'] : ['Winter 1', `Autumn b${n - 1}`]]);
            second.make(`Autumn b${n}`);
            expect([device.shown, device.away]).toEqual([`Autumn b${n}`, ['Winter 1', `Autumn a${n}`]]);
        }
    });

    it('one put away here and gone on with there is that piece as it is there now: Undo brings that back', () => {
        const device = new Fake(), first = pageOn(device, one);
        first.make('Autumn 1');
        first.make('Autumn 2');
        first.fresh();
        const second = pageOn(device, one);
        second.undo();
        second.make('Autumn 3');
        first.make('Winter 1');
        expect([device.shown, device.away, told(first)]).toEqual(['Winter 1', ['Autumn 3'], []]);
        expect(first.all()).toEqual([null, 'Autumn 1', 'Autumn 2', 'Autumn 3', null, 'Winter 1']);
        first.undo(2);
        expect([first.pieces.now!.title, device.shown, device.away]).toEqual(['Autumn 3', 'Autumn 3', ['Winter 1']]);
        // So it is with the one that was on show here until now, and that New puts away.
        const third = pageOn(device, one);
        third.make('Autumn 4');
        first.fresh();
        expect([device.shown, device.away.sort(), told(first)]).toEqual([null, ['Autumn 4', 'Winter 1'], []]);
        expect(first.undo()).toEqual(NOTHING);
        expect(first.pieces.now!.title).toBe('Autumn 4');
    });

    it('another piece made there is kept as it is, and is no step here: it is on the device for whoever opens the page next', () => {
        const device = new Fake(), first = pageOn(device, one);
        first.make('Autumn 1');
        const second = pageOn(device, one);
        second.fresh();
        second.make('Winter 1');
        expect([device.shown, device.away]).toEqual(['Winter 1', ['Autumn 1']]);
        first.make('Autumn 2');
        expect([device.shown, device.away, told(first)]).toEqual(['Autumn 2', ['Winter 1'], []]);
        expect(first.all()).toEqual([null, 'Autumn 1', 'Autumn 2']);
        expect(pageOn(device, one).all()).toEqual(['Winter 1', 'Autumn 2']);
    });

    it('a page that is behind is known for it, unless its piece is nowhere but on it: that is put back with its next change', () => {
        const device = new Fake(), first = pageOn(device, one);
        const empty = pageOn(device, one);
        first.make('Winter 1');
        expect(empty.pieces.behind, 'an empty page, and a piece there now').toBe(true);
        first.fresh();
        first.make('Autumn 1');
        expect(first.pieces.behind).toBe(false);
        const second = pageOn(device, one);
        expect(first.pieces.behind, 'one that only looked').toBe(false);
        second.make('Autumn 2');
        expect(first.pieces.behind, 'gone on with').toBe(true);
        second.fresh();
        expect(first.pieces.behind, 'put away').toBe(true);
        const third = pageOn(device, one);
        third.undo();
        expect(third.pieces.behind).toBe(false);
        // What the device had is cleared: loaded again, this page would have nothing.
        device.held.clear();
        expect([third.pieces.stale, third.pieces.behind]).toEqual([true, false]);
        third.make('Autumn 3');
        expect([device.shown, device.away]).toEqual(['Autumn 3', ['Winter 1']]);
    });

    it('it is come back to as it is there now; where another is in its place there, only once it has been put there again', () => {
        const device = new Fake(), first = pageOn(device, one);
        first.make('Autumn 1');
        const second = pageOn(device, one);
        second.make('Autumn 2');
        expect(first.pieces.comesBack, 'the same piece, gone on with').toBe(true);
        second.fresh();
        second.make('Winter 1');
        expect([device.shown, device.away, first.pieces.comesBack]).toEqual(['Winter 1', ['Autumn 2'], false]);
        expect(first.pieces.keep(), 'the page is only shown again').toEqual([]);
        expect(device.shown).toBe('Winter 1');
        first.pieces.keep(true);
        expect([device.shown, device.away.sort(), first.pieces.comesBack]).toEqual(['Autumn 1', ['Autumn 2', 'Winter 1'], true]);
        // Refused by the device, it is not come back to; what is there stays.
        second.pieces.keep(true);
        expect(device.shown).toBe('Winter 1');
        device.refuses = () => true;
        first.pieces.keep(true);
        expect([device.shown, first.pieces.comesBack]).toEqual(['Winter 1', false]);
    });

    it('on a device with no room for both, what is there stays, and the piece on show here is the one that is not kept', () => {
        const device = new Fake(), first = pageOn(device, one);
        first.make('Autumn 1');
        const second = pageOn(device, one);
        second.make('Autumn 2');
        device.refuses = room(amount(device) + 200);
        first.make('Autumn 3');
        expect([device.shown, device.away].flat()).toContain('Autumn 2');
        expect([first.pieces.kept, first.pieces.losing()]).toEqual([false, { title: 'Autumn 3', saved: false, by: null }]);
        expect(first.pieces.comesBack).toBe(false);
    });

    it('one that this page cannot show, put there since, is kept as it is', () => {
        const device = new Fake(), first = pageOn(device, one), later = '{"file":"seesong-piece","format":7}';
        first.make('Autumn 1');
        device.held.set(KEPT, later);
        expect([first.pieces.stale, first.pieces.behind]).toEqual([true, false]);
        first.make('Autumn 2');
        expect([device.shown, JSON.parse(device.held.get(ASIDE)!)]).toEqual(['Autumn 2', [later]]);
        expect(first.all()).toEqual([null, 'Autumn 1', 'Autumn 2']);
    });
});

describe('a piece that is not kept is told of, by its name, and no other', () => {
    it('the ninth put away: the first of them is told as it goes, unless a file has it; brought back, there is room for both', () => {
        const device = new Fake(), page = pageOn(device);
        for (let n = 1; n <= ASIDE_MOST; n++) { page.make(`Lesson ${n}`); expect(page.fresh(), `lesson ${n}`).toEqual(NOTHING); }
        page.make('Lesson 9');
        expect(page.fresh()).toEqual({ refused: [], over: ['Lesson 1'] });
        expect(device.away).toEqual([2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Lesson ${n}`));
        expect(page.pieces.losing(), 'it was told, and is not asked about').toBeNull();
        expect(page.undo()).toEqual(NOTHING);
        expect(device.away).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Lesson ${n}`));
        // Saved, the next to go is not told: a file has it.
        page.undo(16);
        expect(page.pieces.now!.title).toBe('Lesson 1');
        page.save();
        page.redo(17);
        expect(device.away).not.toContain('Lesson 1');
        expect(page.make('Lesson 10')).toEqual(NOTHING);
        expect(page.fresh()).toEqual({ refused: [], over: ['Lesson 2'] });
        // One that is the same as the one on show takes no other's place: the one that had gone is back. Another opened,
        // it is put away once, and that is the one to go again.
        expect(page.open('Lesson 10')).toEqual(NOTHING);
        expect(device.away).toEqual([2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Lesson ${n}`));
        expect(page.open('Lesson 11')).toEqual({ refused: [], over: ['Lesson 2'] });
        expect(device.away).toEqual([3, 4, 5, 6, 7, 8, 9, 10].map((n) => `Lesson ${n}`));
    });

    it('one that goes for want of room is there for Undo until the page is left, also where a new step had forgotten it', () => {
        const page = pageOn(new Fake());
        page.make('Lesson 1');
        page.make('Lesson 1, named');
        // Gone back past, and another begun: no step has it, and the device does.
        page.undo(2);
        for (let n = 2; n <= ASIDE_MOST; n++) { page.make(`Lesson ${n}`); expect(page.fresh(), `lesson ${n}`).toEqual(NOTHING); }
        expect(page.all()).not.toContain('Lesson 1, named');
        page.make('Lesson 9');
        expect(page.fresh()).toEqual({ refused: [], over: ['Lesson 1, named'] });
        expect(page.gone).toEqual([{ title: 'Lesson 1, named', why: 'over', by: 'Undo' }]);
        // What has just been put away is what Undo brings back first, as it is told.
        expect(page.all().slice(-4)).toEqual([null, 'Lesson 1, named', 'Lesson 9', null]);
        expect(page.pieces.losing(), 'it was told, and is not asked about').toBeNull();
        page.undo(2);
        expect(page.pieces.now!.title).toBe('Lesson 1, named');
        page.save();
        expect(page.redo()).toEqual(NOTHING);
        expect(page.pieces.losing()).toBeNull();
    });

    it('on a device that keeps nothing: each as it is put away, once; and leaving asks for the last of them that can still be brought back', () => {
        const page = pageOn(new Fake(() => true));
        expect(page.make('Autumn 1')).toEqual(NOTHING);
        expect(page.pieces.kept).toBe(false);
        expect(page.pieces.losing()).toEqual({ title: 'Autumn 1', saved: false, by: null });
        page.save();
        expect([page.pieces.kept, page.pieces.onFile, page.pieces.losing()]).toEqual([false, true, null]);
        page.make('Autumn 2');
        expect(page.pieces.losing()).toEqual({ title: 'Autumn 2', saved: true, by: null });
        expect(page.fresh()).toEqual({ refused: ['Autumn 2'], over: [] });
        expect(page.pieces.losing()).toEqual({ title: 'Autumn 2', saved: true, by: 'Undo' });
        for (const n of [1, 2, 3]) expect(page.make(`Winter ${n}`), 'told once').toEqual(NOTHING);
        // Gone back through, it is told by the name it had on show last; and asked for as it was left, not as it was first begun.
        expect(page.undo(3)).toEqual({ refused: ['Winter 1'], over: [] });
        expect(page.pieces.losing(), 'of two, the last that was on show').toEqual({ title: 'Winter 3', saved: false, by: 'Redo' });
        expect(page.undo()).toEqual(NOTHING);
        page.save();
        expect(page.pieces.losing()).toEqual({ title: 'Winter 3', saved: false, by: 'Redo' });
        page.redo(4);
        expect(page.pieces.now!.title).toBe('Winter 3');
        page.save();
        expect(page.pieces.losing()).toBeNull();
    });

    it('told to be saved, it can be: the next step does not forget it, and Undo takes back that step first', () => {
        const page = pageOn(new Fake(() => true));
        page.open('Winter');
        page.open('Spring');
        page.make('Spring concert');
        expect(page.undo()).toEqual(NOTHING);
        // By the name it had on show, which is the name it is told to be put away by; and by its newest where leaving asks.
        expect(page.undo()).toEqual({ refused: ['Spring'], over: [] });
        expect(page.pieces.losing()).toEqual({ title: 'Spring concert', saved: true, by: 'Redo' });
        expect(page.make('Winter, faster')).toEqual(NOTHING);
        expect(page.all()).toEqual([null, 'Spring concert', 'Winter', 'Winter, faster']);
        page.save();
        expect(page.pieces.losing()).toEqual({ title: 'Spring concert', saved: true, by: 'Undo' });
        // Another begun on an empty page: that page is what Undo comes to first, and the pieces are before it.
        const other = pageOn(new Fake(() => true));
        other.make('Autumn 1');
        other.make('Autumn 2');
        expect(other.undo(2)).toEqual({ refused: ['Autumn 1'], over: [] });
        expect(other.gone[0].by).toBe('Redo');
        other.make('Easter');
        expect(other.all()).toEqual(['Autumn 2', null, 'Easter']);
        expect(other.fresh()).toEqual({ refused: ['Easter'], over: [] });
        expect(other.all()).toEqual(['Autumn 2', null, 'Easter', null]);
        // It is before the whole of the piece it was gone back to, and not between two steps of that.
        const whole = pageOn(new Fake(() => true));
        whole.make('Winter 1');
        whole.make('Winter 2');
        whole.open('Spring');
        whole.make('Spring concert');
        whole.undo(2);
        whole.make('Winter 3');
        expect(whole.all()).toEqual([null, 'Spring concert', 'Winter 1', 'Winter 2', 'Winter 3']);
        // With nothing before the step that forgets it, it is before that.
        const first = new Fake(), last = pageOn(first);
        last.make('Autumn');
        first.refuses = () => true;
        const loaded = pageOn(first);
        loaded.make('Autumn, faster');
        loaded.open('Easter');
        expect(loaded.undo(2)).toEqual(NOTHING);
        loaded.make('Autumn, slower');
        expect(loaded.all()).toEqual(['Autumn', 'Autumn, slower']);
    });
});

describe('nothing comes off a device before what is to stand in its place is on it', () => {
    it('no room to put away the piece there is: it keeps its place, and the one on show is the one that is not kept, for as long as there is no room', () => {
        const device = new Fake(), page = pageOn(device);
        for (const name of ['Autumn', 'Winter']) { page.make(name); page.fresh(); }
        page.make('Spring');
        device.refuses = (name) => name === ASIDE;
        expect(page.fresh()).toEqual(NOTHING);
        expect([device.shown, device.away], 'it stays where it was, on a page with nothing on it').toEqual(['Spring', ['Autumn', 'Winter']]);
        for (const name of ['Summer', 'Summer, faster']) {
            device.wrote = [];
            expect(page.make(name)).toEqual(NOTHING);
            expect([device.shown, device.away, page.pieces.kept]).toEqual(['Spring', ['Autumn', 'Winter'], false]);
            // (A long piece takes time to write: what has been refused is tried once, before and after the other is out of its way.)
            expect(device.wrote, `${name}: tried once, and put back as it was`).toEqual(['no away', 'on show', 'no away', 'on show']);
            expect(page.pieces.losing()).toEqual({ title: name, saved: false, by: null });
        }
        // Loaded again, it is what is on show.
        expect(pageOn(device).all()).toEqual(['Autumn', 'Winter', 'Spring']);
        // Room again: all of them are kept.
        device.refuses = () => false;
        expect(page.make('Summer, slower')).toEqual(NOTHING);
        expect([device.shown, device.away, page.pieces.kept]).toEqual(['Summer, slower', ['Autumn', 'Winter', 'Spring'], true]);
        expect(page.pieces.losing()).toBeNull();
    });

    it('gone back past with Undo, a piece is not given up for the one begun after it', () => {
        const device = new Fake(), page = pageOn(device, growing);
        page.make('Concert');
        page.make('Concert in full');
        // There is room for it as it is, and not for it as one put away (that is longer: a list of texts), nor for another.
        device.refuses = room(amount(device) + 20);
        page.undo(2);
        expect([device.shown, device.away]).toEqual(['Concert in full', []]);
        expect(page.make('Easter')).toEqual(NOTHING);
        expect([device.shown, device.away, page.pieces.kept]).toEqual(['Concert in full', [], false]);
        expect(page.pieces.losing()).toEqual({ title: 'Easter', saved: false, by: null });
        expect(pageOn(device).all()).toEqual(['Concert in full']);
    });

    it('a piece that has outgrown the room is there as it was before, whatever is put on show after it', () => {
        const device = new Fake(), page = pageOn(device, growing);
        page.make('Concert');
        device.refuses = room(amount(device) + 300);
        expect(page.make('Concert in full')).toEqual(NOTHING);
        expect([device.shown, page.pieces.kept]).toEqual(['Concert', false]);
        expect(page.fresh()).toEqual({ refused: ['Concert in full'], over: [] });
        expect([device.shown, device.away], 'New').toEqual(['Concert', []]);
        expect(page.pieces.losing()).toEqual({ title: 'Concert in full', saved: false, by: 'Undo' });
        expect(page.make('Easter')).toEqual(NOTHING);
        expect([device.shown, device.away, page.pieces.kept], 'another begun').toEqual(['Concert', [], false]);
        // Room for the two of them, but not for the one that is longer: the other is kept, and this one is as it was before.
        device.refuses = room(amount(device) + amountAway(named('Concert')) + 100);
        expect(page.make('Easter, faster')).toEqual(NOTHING);
        expect([device.shown, device.away, page.pieces.kept]).toEqual(['Easter, faster', ['Concert'], true]);
        expect(page.pieces.losing(), 'and it is asked about still').toEqual({ title: 'Concert in full', saved: false, by: 'Undo' });
        // Come back to, there is no more of it there than there was; and the other keeps its place.
        expect(page.undo(3)).toEqual(NOTHING);
        expect([page.pieces.now!.title, device.shown, device.away, page.pieces.kept]).toEqual(['Concert in full', 'Easter, faster', ['Concert'], false]);
        device.refuses = () => false;
        page.redo(3);
        expect([device.shown, device.away, page.pieces.losing()]).toEqual(['Easter, faster', ['Concert in full'], null]);
    });

    it('where one piece has outgrown the room, what is there of the others stays, also what a file has', () => {
        const device = new Fake(), page = pageOn(device, growing);
        page.open('Song');
        page.fresh();
        page.make('Concert');
        // Room for one piece more, and not for one of eight parts.
        device.refuses = room(amount(device) + amountAway(named('Easter')) * 1.5);
        page.make('Concert in full');
        expect(page.fresh()).toEqual({ refused: ['Concert in full'], over: [] });
        expect(page.make('Easter')).toEqual(NOTHING);
        expect([device.shown, device.away, page.pieces.kept]).toEqual(['Easter', ['Song', 'Concert'], true]);
    });

    it('there is room for each of two pieces once, and not for one of them twice: each is moved, and none is let go', () => {
        const device = new Fake(), page = pageOn(device);
        page.make('Autumn');
        page.fresh();
        page.make('Winter');
        device.refuses = room(amountAway(named('Autumn'), named('Winter')) + 20);
        for (const [act, shown, away] of [['fresh', null, ['Autumn', 'Winter']], ['undo', 'Winter', ['Autumn']], ['undo', null, ['Autumn', 'Winter']], ['undo', 'Autumn', ['Winter']], ['redo', null, ['Winter', 'Autumn']], ['redo', 'Winter', ['Autumn']]] as const) {
            expect(page[act](), act).toEqual(NOTHING);
            expect([device.shown, device.away, page.pieces.kept], act).toEqual([shown, away, true]);
        }
        // Where what was made room for is refused all the same, what made the room is put back.
        device.refuses = (name, text) => name === ASIDE && text !== null && text.includes('Winter');
        device.wrote = [];
        expect(page.fresh()).toEqual(NOTHING);
        expect([device.wrote, device.shown, device.away]).toEqual([['no away', 'off on show', 'no away', 'on show'], 'Winter', ['Autumn']]);
        // One that may not be on show there is kept among those put away.
        const other = new Fake(), back = pageOn(other);
        for (const name of ['Autumn', 'Winter']) { back.make(name); back.fresh(); }
        other.refuses = (name, text) => name === KEPT && text !== null;
        expect(back.undo()).toEqual(NOTHING);
        expect([back.pieces.now!.title, other.shown, other.away, back.pieces.kept]).toEqual(['Winter', null, ['Autumn', 'Winter'], true]);
        // Changed, it is not; and it is there as it was before.
        expect(back.make('Winter, faster')).toEqual(NOTHING);
        expect([other.shown, other.away, back.pieces.kept]).toEqual([null, ['Autumn', 'Winter'], false]);
        expect(back.fresh()).toEqual({ refused: [], over: [] });
        expect(other.away).toEqual(['Autumn', 'Winter, faster']);
    });

    it('a piece that a file has gives way to one that is nowhere else; and one from a file does not take the place of one that is safe here', () => {
        const device = new Fake(), page = pageOn(device);
        page.open('Song');
        device.refuses = room(amount(device) + 20);
        expect(page.fresh()).toEqual(NOTHING);
        expect(device.shown, 'nothing wants its place').toBe('Song');
        expect(page.make('Bell')).toEqual(NOTHING);
        expect([device.shown, device.away, page.pieces.kept]).toEqual(['Bell', [], true]);
        // Put away, with another opened over it that there is no room for: gone back to, it is there still.
        const other = new Fake(), back = pageOn(other);
        back.make('Concert');
        back.fresh();
        other.refuses = room(amount(other) + 300);
        back.open('Song');
        expect([other.shown, other.away, back.pieces.kept, back.pieces.onFile, back.pieces.losing()]).toEqual([null, ['Concert'], false, true, null]);
        back.undo(2);
        expect([other.shown, other.away, back.pieces.kept, back.pieces.losing()]).toEqual(['Concert', [], true, null]);
    });

    it('a device that will not take off what is there: the piece is there twice, and is not said to be gone', () => {
        const device = new Fake(), page = pageOn(device);
        page.make('Autumn');
        device.refuses = (_, text) => text === null;
        expect(page.fresh()).toEqual(NOTHING);
        expect([device.shown, device.away, page.pieces.stale]).toEqual(['Autumn', ['Autumn'], false]);
        device.refuses = () => false;
        page.make('Winter');
        expect([device.shown, device.away]).toEqual(['Winter', ['Autumn']]);
        device.refuses = (_, text) => text === null;
        page.undo(2);
        expect([page.pieces.now!.title, page.pieces.kept, page.pieces.stale]).toEqual(['Autumn', true, false]);
        expect([device.shown, device.away].flat()).toEqual(expect.arrayContaining(['Autumn', 'Winter']));
    });
});

describe('Redo into a piece', () => {
    it('shows it as it was first begun: as it was left, it is on the device until Redo has come to that, or it is changed', () => {
        const device = new Fake(), page = pageOn(device);
        page.make('Winter');
        page.fresh();
        for (const n of [1, 2, 3]) page.make(`Spring ${n}`);
        page.undo(4);
        expect([device.shown, device.away]).toEqual(['Winter', ['Spring 3']]);
        page.redo(2);
        expect([page.pieces.now!.title, device.shown, device.away]).toEqual(['Spring 1', 'Spring 1', ['Winter', 'Spring 3']]);
        expect(pageOn(device).all(), 'left now, it is before the one on show when it is come back to').toEqual(['Winter', 'Spring 3', 'Spring 1']);
        page.redo();
        expect([device.shown, device.away]).toEqual(['Spring 2', ['Winter', 'Spring 3']]);
        page.redo();
        expect([device.shown, device.away], 'come to').toEqual(['Spring 3', ['Winter']]);
        // Undone on this page, a piece is kept as it is undone to: that was asked for.
        page.undo(2);
        expect([device.shown, device.away]).toEqual(['Spring 1', ['Winter']]);
        // Come into again, and changed: what was undone is forgotten, as a new step forgets it.
        page.undo();
        page.redo();
        expect([device.shown, device.away]).toEqual(['Spring 1', ['Winter', 'Spring 3']]);
        device.wrote = [];
        page.make('Spring 4');
        expect([device.shown, device.away]).toEqual(['Spring 4', ['Winter']]);
        expect(device.wrote, 'as it was left, it is there until the change is').toEqual(['on show', 'away']);
        // Come into, and left again: it is kept once, as it was left.
        page.undo(3);
        page.redo(2);
        expect([device.shown, device.away]).toEqual(['Spring 1', ['Winter', 'Spring 4']]);
        page.undo();
        expect([device.shown, device.away]).toEqual([null, ['Winter', 'Spring 4']]);
    });

    it('that is put away before Redo has come to where it was left: it is put away as it was left, and Undo comes to that first', () => {
        for (const [how, by, on] of [
            ['New', (page: ReturnType<typeof pageOn>) => page.fresh(), null],
            ['a file opened', (page: ReturnType<typeof pageOn>) => page.open('Easter'), 'Easter'],
        ] as const) {
            const device = new Fake(), page = pageOn(device);
            page.make('Winter');
            page.open('Spring 1');
            for (const n of [2, 3, 4]) page.make(`Spring ${n}`);
            page.undo(4);
            page.redo();
            expect([device.shown, device.away], how).toEqual(['Spring 1', ['Winter', 'Spring 4']]);
            expect(by(page), `${how}: nothing is lost, and nothing is told`).toEqual(NOTHING);
            expect([device.shown, device.away], how).toEqual([on, ['Winter', 'Spring 4']]);
            expect(page.pieces.before!.title, how).toBe('Spring 4');
            expect(page.all(), `${how}: what was undone between the two is forgotten`).toEqual([null, 'Winter', 'Spring 1', 'Spring 4', on]);
            page.undo();
            expect([device.shown, device.away], `${how}, undone`).toEqual(['Spring 4', on === null ? ['Winter'] : ['Winter', on]]);
        }
        // And where it was as it was left when it was put away, it is there once.
        const page = pageOn(new Fake());
        for (const n of [1, 2]) page.make(`Spring ${n}`);
        page.undo(2);
        page.redo(2);
        page.fresh();
        expect(page.all()).toEqual([null, 'Spring 1', 'Spring 2', null]);
        // On a device that keeps nothing it is told of, and leaving asks for it: Undo has it.
        const none = pageOn(new Fake(() => true));
        for (const n of [1, 2, 3]) none.make(`Spring ${n}`);
        none.undo(3);
        none.redo();
        expect(none.fresh()).toEqual({ refused: ['Spring 1'], over: [] });
        expect(none.pieces.losing()).toEqual({ title: 'Spring 3', saved: false, by: 'Undo' });
        none.undo();
        expect(none.pieces.now!.title).toBe('Spring 3');
    });

    it('that is on the device only as it was before: it is so still, beside the step on show, and is not the step that Redo goes through', () => {
        // Eight parts, then one, and then eight again with more to them: for the last there is no more room, nor for the
        // first as Undo passes it.
        const device = new Fake(), page = pageOn(device, growing), last = `Song ${'once more '.repeat(200)}in full`;
        for (const name of ['Song in full', 'Song', last]) {
            page.make(name);
            if (name === 'Song') device.refuses = room(amount(device) + 300);
        }
        page.undo(3);
        expect([page.pieces.now, device.shown, device.away]).toEqual([null, 'Song', []]);
        // Room for the first beside the second, and none for the last, even by itself.
        device.refuses = room(writePiece(growing('Song in full'), new Date().toISOString()).length + amountAway(named('Song')) + 100);
        page.redo();
        expect([page.pieces.now!.title, device.shown, device.away]).toEqual(['Song in full', 'Song in full', ['Song']]);
        page.redo();
        expect([page.pieces.now!.title, device.shown, device.away]).toEqual(['Song', 'Song', ['Song']]);
        // Gone back past again, and another begun: it is there as it was before still.
        page.undo(2);
        page.make('Easter');
        expect([device.shown, device.away]).toEqual(['Easter', ['Song']]);
    });

    it('that the device had nothing of: of the steps Redo goes through, it has the one on show', () => {
        const device = new Fake(() => true), page = pageOn(device, growing);
        for (const name of ['Song 1', 'Song 2', 'Song 3 in full']) page.make(name);
        page.undo(3);
        // Room for the first two, and not for the last.
        device.refuses = room(writePiece(growing('Song 3 in full'), new Date().toISOString()).length - 100);
        page.redo();
        expect([device.shown, device.away]).toEqual(['Song 1', []]);
        page.redo();
        expect([device.shown, device.away]).toEqual(['Song 2', []]);
    });

    it('and out of it again, on a device that puts no more away: it is on show there as it was left, in the place of the step gone through', () => {
        const device = new Fake(), page = pageOn(device, growing);
        page.make('Winter');
        page.fresh();
        page.make('Song 1');
        page.make('Song 2');
        device.refuses = room(amount(device) + amountAway(named('Song 1')) + 100);
        page.make('Song 3 in full');
        page.undo(3);
        page.redo(2);
        expect([device.shown, device.away]).toEqual(['Song 2', ['Winter', 'Song 1']]);
        device.refuses = (name) => name === ASIDE;
        expect(page.undo(2)).toEqual(NOTHING);
        expect([device.shown, device.away]).toEqual(['Song 3 in full', ['Winter', 'Song 1']]);
    });

    it('on a device that keeps nothing: leaving asks for the one on show, and then for it as it was left', () => {
        const page = pageOn(new Fake(() => true));
        page.make('Winter');
        page.make('Winter, faster');
        page.undo(2);
        expect(page.redo()).toEqual(NOTHING);
        expect(page.pieces.losing()).toEqual({ title: 'Winter', saved: false, by: null });
        page.save();
        expect(page.pieces.losing()).toEqual({ title: 'Winter, faster', saved: false, by: 'Redo' });
        page.redo();
        page.save();
        expect(page.pieces.losing()).toBeNull();
    });
});

describe('a piece on the device that this page cannot show is never written over', () => {
    const later = (length = 0): string => JSON.stringify({ file: 'seesong-piece', format: 7, piece: 'x'.repeat(length) });
    it('it is told why, and is put away as it is once a piece is made; it is no step, and is neither told of nor asked about', () => {
        for (const text of [later(), writePiece({ ...SMALL, parts: Array.from({ length: 9 }, (_, i) => ({ ...SMALL.parts[0], id: `part-${i + 1}` })) }), 'no piece at all']) {
            const device = new Fake();
            device.held.set(KEPT, text);
            const page = pageOn(device);
            expect(page.why).toEqual(expect.any(String));
            expect([page.pieces.now, page.pieces.undo, page.pieces.stale]).toEqual([null, 0, false]);
            page.pieces.keep();
            expect(device.held.get(KEPT), 'left where it is').toBe(text);
            expect(page.make('Autumn')).toEqual(NOTHING);
            expect(JSON.parse(device.held.get(ASIDE)!)).toEqual([text]);
            const again = pageOn(device);
            expect([again.why, again.pieces.now!.title, again.pieces.undo]).toEqual([null, 'Autumn', 0]);
            again.fresh();
            for (let n = 1; n <= ASIDE_MOST; n++) { again.make(`Lesson ${n}`); again.fresh(); }
            expect(JSON.parse(device.held.get(ASIDE)!), 'however many are put away after it').toHaveLength(ASIDE_MOST);
            expect(JSON.parse(device.held.get(ASIDE)!)).toContain(text);
        }
    });

    it('two of them are two: neither is taken for the other', () => {
        const device = new Fake(), two = [later(3), later(5)];
        device.held.set(ASIDE, JSON.stringify([two[0]]));
        device.held.set(KEPT, two[1]);
        pageOn(device).make('Autumn');
        expect([device.shown, JSON.parse(device.held.get(ASIDE)!)]).toEqual(['Autumn', two]);
    });

    it('nine of them, or two that are longer than there is room for: none goes for a piece made here, which is the one that is not kept', () => {
        for (const all of [Array.from({ length: ASIDE_MOST + 1 }, (_, i) => later(i + 1)), [later(ASIDE_ROOM - 100), later(ASIDE_ROOM - 90)]]) {
            const device = new Fake();
            device.held.set(ASIDE, JSON.stringify(all.slice(0, -1)));
            device.held.set(KEPT, all.at(-1)!);
            const page = pageOn(device);
            for (const name of ['Autumn 1', 'Autumn 2']) {
                expect(page.make(name), name).toEqual(NOTHING);
                expect([...JSON.parse(device.held.get(ASIDE)!), device.held.get(KEPT)], name).toEqual(all);
                expect([page.pieces.kept, page.pieces.losing()], name).toEqual([false, { title: name, saved: false, by: null }]);
            }
            expect(page.fresh()).toEqual({ refused: ['Autumn 2'], over: [] });
        }
    });

    it('gone from a device that will not put back what it held a moment ago (as none is known to do), it stops nothing: it has no name to tell', () => {
        const device = new Fake((name, text) => name === ASIDE || text === later());
        device.held.set(KEPT, later());
        const page = pageOn(device);
        expect(page.make('Autumn')).toEqual(NOTHING);
        expect([device.shown, page.pieces.kept, page.pieces.losing()]).toEqual(['Autumn', true, null]);
        expect(page.make('Autumn, faster')).toEqual(NOTHING);
    });

    it('longer than there is room for among those put away, it is there still; and where it cannot be put away, it keeps its place and the piece on show has none', () => {
        const long = later(ASIDE_ROOM + 1), device = new Fake();
        device.held.set(KEPT, long);
        pageOn(device).make('Autumn');
        expect([device.shown, JSON.parse(device.held.get(ASIDE)!)]).toEqual(['Autumn', [long]]);
        for (const refuses of [(name) => name === ASIDE, (_, text) => text !== null && text.length > ASIDE_ROOM + 200] as Refuses[]) {
            const other = new Fake(refuses);
            other.held.set(KEPT, long);
            const page = pageOn(other);
            for (const name of ['Autumn 1', 'Autumn 2']) {
                page.make(name);
                expect(other.held.get(KEPT) === long || JSON.parse(other.held.get(ASIDE) ?? '[]').includes(long), `${name}: the one that cannot be shown is there`).toBe(true);
                if (other.held.get(KEPT) === long) expect([page.pieces.kept, page.pieces.losing()!.title]).toEqual([false, name]);
            }
        }
    });
});

/** A number from 0 up to 1, the next each time: the same ones for the same seed. */
const numbers = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('whatever is pressed, in whatever order, on whatever device', () => {
    const LATER = '{"file":"seesong-piece","format":7}';
    const LENGTH = writePiece(named('A 1'), new Date().toISOString()).length;
    interface Kind {
        readonly refuses: (random: () => number, moves: () => number) => Refuses;
        readonly piece?: typeof named;
        /** It has never room for them all. */
        readonly full?: boolean;
        /** It may refuse to put back what was there a moment ago, as no device is known to. */
        readonly fickle?: boolean;
    }
    const devices: Record<string, Kind> = {
        'keeps everything': { refuses: () => () => false },
        'keeps nothing': { refuses: () => () => true, full: true },
        'has room for one piece and a little more': { refuses: () => room(LENGTH * 1.4), full: true },
        'has room for three pieces and a little more': { refuses: () => room(LENGTH * 3.6), full: true },
        'has room for a few, some of them eight times as long as others': { refuses: () => room(LENGTH * 14), piece: sized, full: true },
        'has room for one of the longest and a little more': { refuses: () => room(LENGTH * 9), piece: sized, full: true },
        'will not keep the ones put away': { refuses: () => (name) => name === ASIDE, full: true },
        'will not keep the one on show': { refuses: () => (name) => name === KEPT, full: true },
        'will not take off what is there': { refuses: () => (_, text) => text === null },
        'is full for a while': { refuses: (_, moves) => () => moves() > 25 && moves() < 55 },
        'refuses now and then': { refuses: (random) => () => random() < 0.3, fickle: true },
    };
    for (const [what, { refuses, piece = named, full = false, fickle = false }] of Object.entries(devices)) {
        it(`one that ${what}: Undo and Redo bring back what was there; what was safe is safe still; and what is not is told of, asked about, and there until the page is left`, () => {
            const seen = { told: 0, asked: 0, brought: 0, over: 0, later: 0, again: 0, left: 0, rest: 0, safe: 0, older: 0 };
            for (let seed = 1; seed <= 30; seed++) {
                const random = numbers(seed);
                let move = 0;
                const device = new Fake(refuses(numbers(seed + 1000), () => move));
                // One walk in three begins with a piece on the device that this page cannot show.
                if (seed % 3 === 0) device.held.set(KEPT, LATER);
                // What there should be, worked out by itself: each piece by a letter, each state of it by a number. A piece
                // that Redo has come into has as it was `left` too, until that is come to or the piece is changed.
                // (`before`: what the device had of it then). `states`: every name it has had.
                interface Made { newest: string; file: string | null; told: 'refused' | 'over' | null; left: string | null; before: string[]; states: Set<string | null> }
                const making = (title: string, file: string | null = null): Made => ({ newest: title, file, told: null, left: null, before: [], states: new Set([title]) });
                let steps: ({ of: Made; title: string } | null)[] = [null], at = 0, made: Made[] = [], letter = 0, count = 0;
                const files: string[] = [];
                let page = pageOn(device, piece);
                const now = () => steps[at];
                // A new step forgets what was undone. But a piece that Redo has come into, and that another takes the place of,
                // is there still as it was left: that is what Undo comes to first.
                const put = (step: { of: Made; title: string } | null) => {
                    const on = steps[at], left = on && on.of !== step?.of && on.of.left !== null ? [{ of: on.of, title: on.of.left }] : [];
                    seen.rest += left.length;
                    steps = [...steps.slice(0, at + 1), ...left, step];
                    at = steps.length - 1;
                };
                const onDevice = () => new Set([...device.away, device.shown]);
                /** Whether a name is this piece's and no other's: a file that is opened twice makes two of one name. */
                const its = (m: Made, title: string | null): title is string => m.states.has(title) && !made.some((o) => o !== m && o.states.has(title));
                /** How many times it is another piece, or an empty page, from one step to the next. */
                const turns = (all: typeof steps) => all.filter((s, i) => i === 0 || s === null || all[i - 1]?.of !== s.of).length;
                let did = '';
                for (move = 1; move <= 80; move++) {
                    // Undo is pressed a few times on end, as it is by hand, and often Redo after it; and where Redo has come
                    // into a piece, New or Open now and then.
                    const into = did === 'Redo' && (now()?.of.left ?? null) !== null && random() < 0.35;
                    const r = into ? 0.42 + random() * 0.16 : did === 'Undo' && random() < 0.65 ? 0.6 : (did === 'Undo' || did === 'Redo') && random() < 0.6 ? 0.8 : random();
                    const was = now(), before = onDevice(), from = steps;
                    const had = new Map(made.map((m) => [m, [...before].filter((title) => its(m, title))]));
                    let told = NOTHING;
                    if (r < 0.42) {
                        const of = was?.of ?? making('');
                        if (!was) { made.push(of); letter++; count = 0; }
                        const title = `${was ? was.title.split(' ')[0] : `P${letter}`} ${++count}.${move}`;
                        put({ of, title });
                        told = page.make(title); did = `make ${title}`;
                    } else if (r < 0.52) {
                        if (!was) continue;
                        put(null); told = page.fresh(); did = 'New';
                    } else if (r < 0.58) {
                        // A file: one of those saved so far (it may be opened twice), or one from elsewhere.
                        const title = files.length > 0 && random() < 0.7 ? files[Math.floor(random() * files.length)] : `F${++letter} 1.${move}`;
                        if (title === was?.title) continue;
                        const of = making(title, title);
                        made.push(of); put({ of, title });
                        told = page.open(title); did = `open ${title}`;
                    } else if (r < 0.75) { if (at === 0) continue; at--; told = page.undo(); did = 'Undo'; seen.brought++;
                    } else if (r < 0.88) { if (at === steps.length - 1) continue; at++; told = page.redo(); did = 'Redo'; seen.brought++;
                    } else if (r < 0.93) { if (!was) continue; was.of.file = was.title; files.push(was.title); page.save(); did = 'Save';
                    } else {
                        // The page loaded again: what was put away is before the piece on show.
                        const names = [...device.away, device.shown === LATER ? null : device.shown].filter((n) => n !== LATER);
                        page = pageOn(device, piece); did = 'loaded again';
                        expect(page.all(), `seed ${seed}, move ${move}: ${did}`).toEqual(names);
                        made = [];
                        steps = names.map((title) => { if (title === null) return null; const of = making(title); made.push(of); return { of, title }; });
                        at = steps.length - 1;
                        letter++;
                    }
                    const where = `seed ${seed}, move ${move}, ${did}`;
                    const on = now(), there = onDevice();
                    for (const m of made) if (m !== on?.of || steps !== from || on.title === m.left) m.left = null;
                    if (did === 'Redo' && on && was?.of !== on.of && on.of.newest !== on.title) { on.of.left = on.of.newest; on.of.before = had.get(on.of)!; seen.left++; }
                    for (const step of steps) if (step) { step.of.newest = step.title; step.of.states.add(step.title); }
                    if (on) on.of.newest = on.title;
                    const wants = (m: Made): string[] => (m.left === null ? [m.newest] : [m.newest, m.left]);
                    const safe = (m: Made, title = m.newest) => there.has(title) || m.file === title;

                    // Undo and Redo go through what was there. A new step forgets what it always has; but a piece that no step
                    // has any more and that is not safe is a step again, and what Undo would come to first is so still.
                    if (page.pieces.undo + page.pieces.redo + 1 !== steps.length) {
                        const names = page.all(), there_ = steps, first = steps[at - 1];
                        let next = 0, to = -1;
                        steps = names.map((name, i) => {
                            if (next < there_.length && (there_[next]?.title ?? null) === name) { if (next === at) to = i; return there_[next++]; }
                            const of = made.find((m) => m !== on?.of && m.newest === name && !safe(m) && !there_.some((s) => s?.of === m));
                            expect(of, `${where}: ${name}, a step again, is one that no step had and that is not safe`).toBeDefined();
                            seen.again++;
                            return { of: of!, title: name! };
                        });
                        expect(next, `${where}: every step there was is there still`).toBe(there_.length);
                        expect(turns(steps), `${where}: none is between two steps of one piece`).toBe(turns(there_) + steps.length - there_.length);
                        at = to;
                        expect(steps[at - 1], `${where}: what Undo comes to first`).toBe(first);
                    }
                    expect([page.pieces.now?.title ?? null, page.pieces.undo, page.pieces.redo], where).toEqual([on?.title ?? null, at, steps.length - 1 - at]);

                    // What the device has is what the page says it has.
                    expect(page.pieces.kept, `${where}: whether the piece on show is kept`).toBe(on === null || there.has(on.title));
                    expect(page.pieces.stale, where).toBe(false);
                    if (!fickle) expect(there.has(LATER), `${where}: the piece that this page cannot show`).toBe(seed % 3 === 0);
                    expect(device.away.length).toBeLessThanOrEqual(ASIDE_MOST);
                    if (seed % 3 === 0 && device.away.length === ASIDE_MOST) seen.later++;

                    // What is told is so: that piece is not on show, not on the device, and in no file. It has the name it had on show.
                    const over = new Set<string>();
                    for (const [kind, names] of Object.entries(told) as ['refused' | 'over', readonly string[]][]) for (const name of names) {
                        const of = made.filter((m) => m !== on?.of && (m === was?.of ? was.title : m.newest) === name);
                        expect(of.length, `${where}: ${name}, told as ${kind}, is one put away`).toBeGreaterThan(0);
                        expect(of.some((m) => !safe(m)), `${where}: ${name}, told as ${kind}, is not on the device, and in no file`).toBe(true);
                        if (kind === 'over') { expect(device.away.length, `${where}: there is no more room`).toBe(ASIDE_MOST); seen.over++; }
                        for (const m of of) { m.told = kind; if (kind === 'over') over.add(m.newest); }
                        seen.told++;
                    }
                    const twin = (m: Made) => made.some((o) => o !== m && o.newest === m.newest && (o === on?.of || o.told !== null || safe(o)));
                    // Nothing goes without a word, and all of it can be come to.
                    for (const m of made) if (m !== on?.of && !safe(m)) {
                        expect(m.told !== null || twin(m), `${where}: ${m.newest} is not on the device (${[...there].join(', ')}), and nothing was told`).toBe(true);
                        expect(steps.some((s) => s?.title === m.newest), `${where}: ${m.newest} is not on the device, and neither Undo nor Redo has it`).toBe(true);
                    }
                    // Whatever the device refuses, nothing that was safe goes for it.
                    if (!fickle) for (const m of made) for (const title of wants(m)) if (title !== on?.title && before.has(title)) {
                        expect(safe(m, title) || over.has(title) || twin(m), `${where}: ${title} was on the device (${[...before].join(', ')}), and is not (${[...there].join(', ')})`).toBe(true);
                        seen.safe++;
                    }
                    // Nor does what is there of a piece from before, where it cannot be there as it is to be. And beside the
                    // piece on show there is nothing of it but that: no step that Redo has only gone through.
                    if (!fickle) for (const m of made) {
                        const wanted = m === on?.of ? m.left : m.newest, was_ = m === on?.of ? m.before : had.get(m) ?? [];
                        if (wanted === null) continue;
                        if (was_.some((title) => its(m, title)) && m.file !== wanted && !over.has(wanted) && !twin(m)) {
                            expect(there.has(wanted) || [...there].some((title) => (m === on?.of ? was_ : [...m.states]).includes(title!)), `${where}: of ${wanted} there was ${was_.join(', ')} on the device (${[...before].join(', ')}), and there is nothing (${[...there].join(', ')})`).toBe(true);
                            if (!there.has(wanted)) seen.older++;
                        }
                        if (m === on?.of) for (const title of device.away) if (its(m, title)) expect([wanted, ...was_], `${where}: ${title}, put away beside ${on.title}`).toContain(title);
                    }
                    for (const m of made) if (safe(m) || m === on?.of) m.told = null;

                    // And what leaving asks about is just that: one that is lost, with the way to it.
                    const asked = page.pieces.losing();
                    if (asked) {
                        seen.asked++;
                        expect(there.has(asked.title), `${where}: ${asked.title}, asked about, is not on the device`).toBe(false);
                        const places = steps.map((s, i) => (s?.title === asked.title ? i : -1)).filter((i) => i >= 0);
                        if (asked.by === null) expect(asked.title, where).toBe(on!.title);
                        else expect(places.some((i) => (asked.by === 'Undo' ? i < at : i > at)), `${where}: ${asked.by} comes to ${asked.title}`).toBe(true);
                    } else {
                        if (on) expect(safe(on.of), `${where}: the piece on show`).toBe(true);
                        for (const m of made) if (m !== on?.of && !safe(m)) expect(m.told === 'over' || twin(m), `${where}: ${m.newest} would be lost, and nothing is asked`).toBe(true);
                    }
                }
            }
            // The walks came to what they are for.
            expect(seen.brought).toBeGreaterThan(500);
            expect(seen.left, 'Redo came into a piece, as it was first begun').toBeGreaterThan(20);
            expect(seen.rest, 'and was put away then, as it was left').toBeGreaterThan(8);
            if (what === 'keeps everything') expect([seen.asked, seen.over > 0, seen.later > 0], 'nothing to ask; some past the eighth, and past the one that this page cannot show').toEqual([0, true, true]);
            else expect(seen.asked, 'something was asked about').toBeGreaterThan(10);
            if (full) expect(seen.again, 'something would have been forgotten').toBeGreaterThan(20);
            if (what !== 'keeps nothing' && !fickle) expect(seen.safe, 'something was safe').toBeGreaterThan(300);
        });
    }
});

describe('whatever is pressed on three pages at once, in whatever order', () => {
    const LENGTH = writePiece(named('A 1'), new Date().toISOString()).length;
    const devices: Record<string, Refuses> = {
        'keeps everything': () => false,
        'has room for three pieces and a little more': room(LENGTH * 3.6),
        'will not keep the ones put away': (name) => name === ASIDE,
        'will not keep the one on show': (name) => name === KEPT,
    };
    for (const [what, refuses] of Object.entries(devices)) {
        it(`on a device that ${what}: what one page has put there no other writes over, unless it is what that page had itself, and has gone on with`, () => {
            const seen = { went: 0, unseen: 0, two: 0, over: 0 };
            for (let seed = 1; seed <= 60; seed++) {
                const random = numbers(seed), device = new Fake(refuses);
                const there = () => new Set([...device.away, ...(device.shown === null ? [] : [device.shown])]);
                // What each state was made from; the piece is the first word of its name, and every state has a name of its own.
                const from = new Map<string, string | null>();
                const line = (title: string): string[] => { const all = [title]; for (let t = from.get(title) ?? null; t !== null; t = from.get(t) ?? null) all.push(t); return all; };
                const open = () => ({ page: pageOn(device, (title: string) => named(title, `piece-${title.split(' ')[0].toLowerCase()}`)), knows: there(), past: new Set<string>() });
                const pages = [open(), open(), open()];
                for (let move = 1, letter = 0; move <= 80; move++) {
                    const i = Math.floor(random() * pages.length), r = random();
                    if (r > 0.95) { pages[i] = open(); continue; }
                    const { page, knows, past } = pages[i], before = there(), now = page.pieces.now?.title ?? null;
                    // What Redo would bring back of the piece on show: a new step forgets that, and it is there no more then.
                    if (now !== null && r < 0.5) for (const t of page.all().slice(page.pieces.undo + 1)) if (t !== null && line(t).includes(now)) past.add(t);
                    if (r < 0.5) {
                        const title = `${now === null ? `P${++letter}` : now.split(' ')[0]} ${move}`;
                        from.set(title, now);
                        page.make(title);
                    } else if (r < 0.62) { if (now === null) continue; page.fresh(); }
                    else if (r < 0.82) { if (page.pieces.undo === 0) continue; page.undo(); }
                    else if (r < 0.92) { if (page.pieces.redo === 0) continue; page.redo(); }
                    else page.again();
                    const after = there(), on = page.pieces.now?.title ?? null, where = `seed ${seed}, move ${move}, page ${i}: ${now} to ${on}`;
                    const over = page.gone.filter((g) => g.why === 'over').map((g) => g.title);
                    seen.over += over.length;
                    // One that there was no room for has been told of by this page, and is not again.
                    for (const t of over) past.add(t);
                    for (const title of before) {
                        if (!knows.has(title) && title !== on) seen.unseen++;
                        if (after.has(title) || past.has(title)) continue;
                        // Gone, it was one that this page had, and there is what has been made of it, or what it was made from.
                        expect(knows.has(title), `${where}: ${title}, written there since by another page, is not there (${[...after].join(', ')})`).toBe(true);
                        expect([...after].some((t) => line(t).includes(title) || line(title).includes(t)), `${where}: ${title} was there, and nothing of it is (${[...after].join(', ')})`).toBe(true);
                        seen.went++;
                    }
                    for (const g of page.gone) if (g.why === 'elsewhere') { seen.two++; expect([after.has(g.title), page.all().includes(g.title)], `${where}: ${g.title}, told of as put away`).toEqual([true, true]); }
                    expect(page.pieces.kept, where).toBe(on === null || after.has(on));
                    expect(page.pieces.comesBack, where).toBe(on !== null && device.shown === on);
                    expect(page.pieces.stale, where).toBe(false);
                    pages[i].knows = new Set([...knows, ...after]);
                }
            }
            expect(seen.unseen, 'a page wrote where another had since').toBeGreaterThan(what === 'will not keep the ones put away' ? 20 : 200);
            if (what === 'keeps everything') expect([seen.two > 50, seen.over > 0, seen.went > 200], 'one piece was two; some there was no room for; and some were gone on with').toEqual([true, true, true]);
        });
    }
});

describe('what is told of pieces that are not kept', () => {
    it('is by their names, with what can be done, one after the other; and nothing where there is nothing to tell', () => {
        expect(notKeptWords([])).toBe('');
        expect(notKeptWords([{ title: 'Autumn', why: 'refused', by: 'Undo' }])).toBe('This device could not keep "Autumn": save it before you leave.');
        expect(notKeptWords([{ title: 'My piece', why: 'over', by: 'Undo' }])).toBe('There is no more room for the oldest, "My piece": Undo has it until you leave.');
        expect(notKeptWords([{ title: 'Lesson 1', why: 'over', by: 'Redo' }, { title: 'Autumn', why: 'refused', by: 'Undo' }]))
            .toBe('There is no more room for the oldest, "Lesson 1": Redo has it until you leave. This device could not keep "Autumn": save it before you leave.');
    });
});
