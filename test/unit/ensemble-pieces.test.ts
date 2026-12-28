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
const NOTHING: NotKept = { refused: [], over: [] };

type Refuses = (name: string, text: string, held: ReadonlyMap<string, string>) => boolean;
class Fake {
    readonly held = new Map<string, string>();
    /** What was asked of it since this was last read: a name, `off` before one taken off, `no` before one refused. */
    wrote: string[] = [];
    constructor(public refuses: Refuses = () => false) {}
    read = (name: string): string | null => this.held.get(name) ?? null;
    write = (name: string, text: string | null): boolean => {
        const no = text !== null && this.refuses(name, text, this.held);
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
const room = (most: number): Refuses => (name, text, held) => [...held].reduce((n, [k, t]) => n + (k === name ? 0 : t.length), text.length) > most;

/** The page's own doings, each followed by what the page then does: it is shown, and keeps what it has. */
const pageOn = (device: Fake) => {
    const pieces = new Pieces(device, (arr) => (arr.parts.length > 8 ? 'It has too many parts.' : null));
    const why = pieces.find();
    const then = (act: () => void): NotKept => { act(); return pieces.keep(); };
    return {
        pieces, why,
        make: (title: string) => then(() => pieces.put(named(title))),
        fresh: () => then(() => pieces.put(null)),
        open: (title: string) => then(() => { const arr = named(title, 'piece-from-a-file'); pieces.opening(arr); pieces.put(arr); }),
        undo: (n = 1) => { let last = NOTHING; for (let i = 0; i < n; i++) last = then(() => { pieces.go(-1); }); return last; },
        redo: (n = 1) => { let last = NOTHING; for (let i = 0; i < n; i++) last = then(() => { pieces.go(1); }); return last; },
        save: () => pieces.filed(pieces.now!),
        /** Every step there is, by name, from the first: what Undo and Redo go through. */
        all: () => { const back = pieces.undo; while (pieces.undo > 0) pieces.go(-1); const names = [pieces.now?.title ?? null]; while (pieces.redo > 0) { pieces.go(1); names.push(pieces.now?.title ?? null); } while (pieces.undo > back) pieces.go(-1); return names; },
    };
};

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
        expect(page.pieces.keep()).toEqual(NOTHING);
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
        // Room for the two pieces there are, but not for one of them in both places at once: it stays where it is until
        // another is on show there, and is put away then.
        device.refuses = room([...device.held.values()].reduce((n, t) => n + t.length, 0) + 60);
        again.fresh();
        expect([wrote(), device.shown, device.away]).toEqual([['no away'], 'Winter', ['Autumn']]);
        expect(again.pieces.losing()).toBeNull();
        device.refuses = room([...device.held.values()].reduce((n, t) => n + t.length, 0) * 1.6);
        expect(again.make('Spring')).toEqual(NOTHING);
        expect([wrote(), device.shown, device.away]).toEqual([['away', 'on show'], 'Spring', ['Autumn', 'Winter']]);
        // And where it is only once its place has been taken that there is room for it, it is put away after that.
        const long = `Summer ${'x'.repeat(4000)}`, little = new Fake(), last = pageOn(little);
        last.make(long);
        little.refuses = room(little.held.get(KEPT)!.length * 1.8);
        expect(last.fresh()).toEqual(NOTHING);
        little.wrote.splice(0);
        expect(last.make('Easter')).toEqual(NOTHING);
        expect([little.wrote, little.shown, little.away]).toEqual([['no away', 'on show', 'away'], 'Easter', [long]]);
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
        // Gone back through, it is asked for as it was left, and not as it was first begun.
        expect(page.undo(3)).toEqual({ refused: ['Winter 3'], over: [] });
        expect(page.pieces.losing(), 'of two, the last that was on show').toEqual({ title: 'Winter 3', saved: false, by: 'Redo' });
        expect(page.undo()).toEqual(NOTHING);
        page.save();
        expect(page.pieces.losing()).toEqual({ title: 'Winter 3', saved: false, by: 'Redo' });
        page.redo(4);
        expect(page.pieces.now!.title).toBe('Winter 3');
        page.save();
        expect(page.pieces.losing()).toBeNull();
    });

    it('where only the last could not be put away, what was put away before it is on the device still, and is not said to be lost', () => {
        const device = new Fake(), page = pageOn(device);
        for (const name of ['Autumn', 'Winter']) { page.make(name); page.fresh(); }
        page.make('Spring');
        page.save();
        device.refuses = (name) => name === ASIDE;
        expect(page.fresh(), 'a file has the one that is not kept').toEqual(NOTHING);
        expect(device.away).toEqual(['Autumn', 'Winter']);
        expect(page.pieces.losing()).toBeNull();
        page.make('Summer');
        expect(page.fresh()).toEqual(NOTHING);
        expect([device.shown, device.away], 'it stays where it was, on a page with nothing on it').toEqual(['Summer', ['Autumn', 'Winter']]);
        expect(page.pieces.losing()).toBeNull();
        // Something is wanted in its place: now it is on the device no longer, and is told.
        expect(page.make('Easter')).toEqual({ refused: ['Summer'], over: [] });
        expect([device.shown, device.away]).toEqual(['Easter', ['Autumn', 'Winter']]);
        expect(page.pieces.losing()).toEqual({ title: 'Summer', saved: false, by: 'Undo' });
        // Room again: it is put away with the rest.
        device.refuses = () => false;
        expect(page.make('Easter, faster')).toEqual(NOTHING);
        expect([device.shown, device.away], 'and so is the one a file has').toEqual(['Easter, faster', ['Autumn', 'Winter', 'Spring', 'Summer']]);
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

    it('longer than there is room for among those put away, it is there still; and where it cannot be put away, it keeps its place and the piece on show has none', () => {
        const long = later(ASIDE_ROOM + 1), device = new Fake();
        device.held.set(KEPT, long);
        pageOn(device).make('Autumn');
        expect([device.shown, JSON.parse(device.held.get(ASIDE)!)]).toEqual(['Autumn', [long]]);
        for (const refuses of [(name: string) => name === ASIDE, (_: string, text: string) => text.length > ASIDE_ROOM + 200] as Refuses[]) {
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
    const devices: Record<string, (random: () => number, moves: () => number) => Refuses> = {
        'keeps everything': () => () => false,
        'keeps nothing': () => () => true,
        'has room for three pieces and a little more': () => room(LENGTH * 3.6),
        'will not keep the ones put away': () => (name) => name === ASIDE,
        'will not keep the one on show': () => (name) => name === KEPT,
        'is full for a while': (_, moves) => () => moves() > 25 && moves() < 55,
        'refuses now and then': (random) => () => random() < 0.3,
    };
    for (const [what, refusal] of Object.entries(devices)) {
        it(`one that ${what}: Undo and Redo bring back what was there; every piece is on the device as it was left, or as it was saved, or is told of; and what is asked is so`, () => {
            const seen = { told: 0, asked: 0, brought: 0, over: 0, later: 0 };
            for (let seed = 1; seed <= 30; seed++) {
                const random = numbers(seed);
                let move = 0;
                const device = new Fake(refusal(numbers(seed + 1000), () => move));
                // One walk in three begins with a piece on the device that this page cannot show.
                if (seed % 3 === 0) device.held.set(KEPT, LATER);
                // What there should be, worked out by itself: each piece by a letter, each state of it by a number.
                interface Made { newest: string; file: string | null; told: 'refused' | 'over' | null }
                let steps: ({ of: Made; title: string } | null)[] = [null], at = 0, made: Made[] = [], letter = 0, count = 0;
                const files: string[] = [];
                let page = pageOn(device);
                const now = () => steps[at];
                const put = (step: { of: Made; title: string } | null) => { steps = [...steps.slice(0, at + 1), step]; at = steps.length - 1; };
                for (move = 1; move <= 80; move++) {
                    const r = random(), was = now();
                    let told = NOTHING, did = '';
                    if (r < 0.42) {
                        const of = was?.of ?? { newest: '', file: null, told: null };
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
                        const of: Made = { newest: title, file: title, told: null };
                        made.push(of); put({ of, title });
                        told = page.open(title); did = `open ${title}`;
                    } else if (r < 0.78) { if (at === 0) continue; at--; told = page.undo(); did = 'Undo'; seen.brought++;
                    } else if (r < 0.88) { if (at === steps.length - 1) continue; at++; told = page.redo(); did = 'Redo'; seen.brought++;
                    } else if (r < 0.93) { if (!was) continue; was.of.file = was.title; files.push(was.title); page.save(); did = 'Save';
                    } else {
                        // The page loaded again: what was put away is before the piece on show.
                        const names = [...device.away, device.shown === LATER ? null : device.shown].filter((n) => n !== LATER);
                        page = pageOn(device); did = 'loaded again';
                        expect(page.all(), `seed ${seed}, move ${move}: ${did}`).toEqual(names);
                        made = [];
                        steps = names.map((title) => { if (title === null) return null; const of: Made = { newest: title, file: null, told: null }; made.push(of); return { of, title }; });
                        at = steps.length - 1;
                        letter++;
                    }
                    const where = `seed ${seed}, move ${move}, ${did}`;
                    const on = now(), there = new Set([...device.away, device.shown]);
                    expect([page.pieces.now?.title ?? null, page.pieces.undo, page.pieces.redo], where).toEqual([on?.title ?? null, at, steps.length - 1 - at]);
                    for (const step of steps) if (step) step.of.newest = step.title;
                    if (on) on.of.newest = on.title;
                    // What the device has is what the page says it has.
                    expect(page.pieces.kept, `${where}: whether the piece on show is kept`).toBe(on === null || there.has(on.title));
                    expect(page.pieces.stale, where).toBe(false);
                    expect(there.has(LATER), `${where}: the piece that this page cannot show`).toBe(seed % 3 === 0);
                    if (seed % 3 === 0 && device.away.length === ASIDE_MOST) seen.later++;
                    // What is told is so: that piece is not on show, not on the device, and in no file.
                    for (const [kind, names] of Object.entries(told) as ['refused' | 'over', readonly string[]][]) for (const name of names) {
                        const of = made.filter((m) => m !== on?.of && m.newest === name);
                        expect(of.length, `${where}: ${name}, told as ${kind}, is one put away`).toBeGreaterThan(0);
                        expect(there.has(name), `${where}: ${name}, told as ${kind}, is not on the device`).toBe(false);
                        expect(of.some((m) => m.file !== name), `${where}: ${name}, told as ${kind}, is in no file`).toBe(true);
                        if (kind === 'over') { expect(device.away.length, `${where}: there is no more room`).toBe(ASIDE_MOST); seen.over++; }
                        for (const m of of) m.told = kind;
                        seen.told++;
                    }
                    const safe = (m: Made) => there.has(m.newest) || m.file === m.newest;
                    const twin = (m: Made) => made.some((o) => o !== m && o.newest === m.newest && (o === on?.of || o.told !== null || safe(o)));
                    for (const m of made) if (safe(m) || m === on?.of) m.told = null;
                    // Nothing goes without a word.
                    for (const m of made) if (m !== on?.of && !safe(m) && m.told === null) expect(twin(m), `${where}: ${m.newest} is not on the device (${[...there].join(', ')}), and nothing was told`).toBe(true);
                    // And what leaving asks about is just that: one that is lost, with the way to it.
                    const asked = page.pieces.losing();
                    const reach = (m: Made) => steps.some((s) => s?.of === m);
                    if (asked) {
                        seen.asked++;
                        expect(there.has(asked.title), `${where}: ${asked.title}, asked about, is not on the device`).toBe(false);
                        const places = steps.map((s, i) => (s?.title === asked.title ? i : -1)).filter((i) => i >= 0);
                        if (asked.by === null) expect(asked.title, where).toBe(on!.title);
                        else expect(places.some((i) => (asked.by === 'Undo' ? i < at : i > at)), `${where}: ${asked.by} comes to ${asked.title}`).toBe(true);
                    } else {
                        if (on) expect(safe(on.of), `${where}: the piece on show`).toBe(true);
                        for (const m of made) if (m !== on?.of && reach(m) && !safe(m)) expect(m.told === 'over' || twin(m), `${where}: ${m.newest} would be lost, and nothing is asked`).toBe(true);
                    }
                }
            }
            // The walks came to what they are for.
            expect(seen.brought).toBeGreaterThan(300);
            if (what === 'keeps everything') expect([seen.asked, seen.over > 0, seen.later > 0], 'nothing to ask; some past the eighth, and past the one that this page cannot show').toEqual([0, true, true]);
            else expect(seen.asked, 'something was asked about').toBeGreaterThan(20);
        });
    }
});

describe('what is told of pieces that are not kept', () => {
    it('is by their names, of one or of two, with what can be done; and nothing where there is nothing to tell', () => {
        expect(notKeptWords(NOTHING)).toBe('');
        expect(notKeptWords({ refused: ['Autumn'], over: [] })).toBe('This device could not keep "Autumn": save it before you leave.');
        expect(notKeptWords({ refused: ['Autumn', 'Winter'], over: [] })).toBe('This device could not keep "Autumn" and "Winter": save them before you leave.');
        expect(notKeptWords({ refused: [], over: ['Lesson 1'] })).toBe('"Lesson 1" is no longer kept: there was no room for it.');
        expect(notKeptWords({ refused: ['Autumn'], over: ['Lesson 1', 'Lesson 2'] }))
            .toBe('This device could not keep "Autumn": save it before you leave. "Lesson 1" and "Lesson 2" are no longer kept: there was no room for them.');
    });
});
