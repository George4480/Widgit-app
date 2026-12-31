// The sound of the piece on show, worked out before Play asks for it (src/ensemble/ahead.ts). No page and no browser: the
// turns it does its work in are given here one at a time, by a clock of the test's own.
import { describe, expect, it } from 'vitest';
import { Ahead, type Turns } from '../../src/ensemble/ahead';
import type { Arrangement } from '../../src/music/arrangement';
import { mixOf, soundOf, type Mix } from '../../src/teach/arrangement';
import { demoArrangement } from '../../src/teach/arrangement-demo';
import { songArrangement } from '../../src/teach/arrangement-song';

/** A piece of four parts: a drum, a tune and bells on the bell, and a wood block. */
const PIECE = demoArrangement('piece-one');
const DRUM = PIECE.parts[0], TUNE = PIECE.parts[1];
const on = (part: typeof DRUM, voice: string): Arrangement['parts'] => PIECE.parts.map((p) => (p === part ? { ...p, sound: { ...p.sound, voice } } : p));
/** The same piece quicker, and its tune on the organ. What else is heard in it are the sounds they were. */
const CHANGED: Arrangement = { ...PIECE, tempo: 100, parts: on(TUNE, 'organ') };
/** One of its parts is on a sound that this version has not got. */
const ODD: Arrangement = { ...PIECE, parts: on(DRUM, 'kazoo') };
const ONLY = { only: TUNE.id } as const;

/** A page's turns, given by the test. What asks for one waits in `asked`; and each step of the work takes `takes` thousandths of a second. */
class Given {
    readonly asked: { readonly when: 'idle' | 'soon'; readonly run: () => void }[] = [];
    time = 0;
    constructor(private readonly takes = 1) {}
    readonly turns: Turns = {
        idle: (run) => { this.asked.push({ when: 'idle', run }); },
        soon: (run) => { this.asked.push({ when: 'soon', run }); },
        now: () => (this.time += this.takes),
    };
    /** The turn asked for first: what kind it was, and how long it went on. */
    one(): { when: 'idle' | 'soon'; took: number } {
        const { when, run } = this.asked.shift()!, from = this.time;
        run();
        return { when, took: this.time - from };
    }
    /** Turn after turn, until no more is asked for. */
    all(): { when: 'idle' | 'soon'; took: number }[] {
        const turns: ReturnType<Given['one']>[] = [];
        while (this.asked.length > 0) turns.push(this.one());
        return turns;
    }
}
const begun = (takes?: number): { given: Given; ahead: Ahead } => { const given = new Given(takes); return { given, ahead: new Ahead(given.turns) }; };
const same = (a: Mix, b: Mix): boolean => a.samples.length === b.samples.length && a.samples.every((v, i) => v === b.samples[i]) && a.master === b.master && a.held === b.held;

describe('a piece on show is worked out before it is asked for', () => {
    it('in turns, once the page has nothing else to do; and then no more is asked for, and asking for it works nothing out', () => {
        const { given, ahead } = begun();
        expect(given.asked, 'nothing before there is a piece').toHaveLength(0);
        ahead.want(PIECE, null);
        expect([ahead.ready, given.asked.map((a) => a.when)]).toEqual([false, ['idle']]);
        const turns = given.all();
        expect(turns.length, 'not all in one').toBeGreaterThan(1);
        expect(new Set(turns.map((t) => t.when))).toEqual(new Set(['idle']));
        expect(ahead.ready).toBe(true);
        const first = ahead.mix(PIECE, null);
        expect(same(first, mixOf(PIECE)), 'it is the piece\'s mix, to the last bit').toBe(true);
        expect(ahead.mix(PIECE, null), 'the one that was made, and no other').toBe(first);
        expect(ahead.mixer(PIECE)).toBe(ahead.mixer(PIECE));
        // The page asks for it each time that it shows anything: the same piece, heard the same, is no more work.
        ahead.want(PIECE, null);
        expect([given.asked.length, ahead.ready]).toEqual([0, true]);
    });

    it('a turn begins no step once its time is up: soon, while nobody waits; later, once Play does', () => {
        const long = songArrangement(), { given, ahead } = begun(3);
        ahead.want(long, null);
        for (let i = 0; i < 4; i++) expect(given.one()).toEqual({ when: 'idle', took: 12 });
        ahead.whenReady(() => {}, () => {});
        const turns = given.all().filter((t) => t.took > 0);
        expect(turns.length).toBeGreaterThan(2);
        for (const turn of turns.slice(0, -1)) expect(turn).toEqual({ when: 'soon', took: 45 });
        expect(ahead.ready).toBe(true);
    });

    it('a change begins it again, with the sounds there are: only what is new to the piece is worked out', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        given.all();
        const before = ahead.mixer(PIECE).sounds.made;
        ahead.want(CHANGED, null);
        expect(ahead.ready).toBe(false);
        given.all();
        const after = [...ahead.mixer(CHANGED).sounds.made], fresh = after.filter(([voice, own]) => before.get(voice) !== own);
        const organ = new Set(soundOf(CHANGED, ONLY).sounds.map((hit) => hit.voice)).size;
        expect([fresh.length, after.length - fresh.length], 'the organ\'s notes; and the beat\'s two clicks, the drum, the wood block and the two bells').toEqual([organ, 6]);
        expect(same(ahead.mix(CHANGED, null), mixOf(CHANGED))).toBe(true);
    });

    it('a change part of the way through keeps what there is by then; and the turn asked for before it does nothing', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        given.one();
        given.one();
        expect(ahead.ready).toBe(false);
        ahead.want(CHANGED, null);
        expect(given.asked).toHaveLength(2);
        expect(given.one(), 'asked for by the piece as it was').toEqual({ when: 'idle', took: 0 });
        given.all();
        expect(same(ahead.mix(CHANGED, null), mixOf(CHANGED))).toBe(true);
    });

    it('another choice of what is heard is another mix of the same piece, and nothing of the piece is made again', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        given.all();
        const mixer = ahead.mixer(PIECE);
        ahead.want(PIECE, ONLY);
        expect(ahead.ready).toBe(false);
        given.all();
        expect(ahead.ready).toBe(true);
        expect(ahead.mixer(PIECE)).toBe(mixer);
        expect(ahead.ready, 'asking for the mixer loses no mix').toBe(true);
        expect(same(ahead.mix(PIECE, ONLY), mixOf(PIECE, ONLY))).toBe(true);
    });

    it('with no piece on show nothing of the last is kept, and nothing is worked out', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        given.one();
        const before = new Set(ahead.mixer(PIECE).sounds.made.values());
        ahead.want(null, null);
        expect(given.all().every((t) => t.took === 0)).toBe(true);
        ahead.want(PIECE, null);
        given.all();
        expect([...ahead.mixer(PIECE).sounds.made.values()].some((own) => before.has(own))).toBe(false);
    });
});

describe('Play pressed before it is all there', () => {
    /** Play waits: how often it has been let go, and what has been shown meanwhile. */
    function waiting(ahead: Ahead): { gone: () => number; shown: number[] } {
        let gone = 0;
        const shown: number[] = [];
        ahead.whenReady(() => { expect(ahead.ready).toBe(true); gone += 1; }, (share) => shown.push(share));
        return { gone: () => gone, shown };
    }

    it('waits for the rest of it, shown how much is done; and goes once', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        given.one();
        const play = waiting(ahead);
        expect([play.gone(), ahead.ready], 'nothing is worked out in the press itself').toEqual([0, false]);
        while (!ahead.ready) { expect(play.gone()).toBe(0); given.one(); }
        given.all();
        expect(play.gone()).toBe(1);
        expect(play.shown.length).toBeGreaterThan(2);
        play.shown.forEach((share, i) => expect(share).toBeGreaterThanOrEqual(play.shown[i - 1] ?? 0));
        expect(play.shown.at(-1)).toBeLessThanOrEqual(1);
        // It is let go of: a change afterwards is worked out, and nothing begins to play for it.
        ahead.want(CHANGED, null);
        expect(given.all().every((t) => t.when === 'idle')).toBe(true);
        expect(play.gone()).toBe(1);
    });

    it('a change meanwhile is what it waits for from then on', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        const play = waiting(ahead);
        given.one();
        ahead.want(CHANGED, ONLY);
        given.all();
        expect([play.gone(), ahead.ready]).toEqual([1, true]);
        expect(same(ahead.mix(CHANGED, ONLY), mixOf(CHANGED, ONLY))).toBe(true);
    });

    it('taken back, it does not play once it is there; and it is there all the same', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        const play = waiting(ahead);
        given.one();
        ahead.forget();
        given.all();
        expect([play.gone(), ahead.ready]).toEqual([0, true]);
    });

    it('with it all there, it goes at the next turn', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        given.all();
        const play = waiting(ahead);
        expect(given.all().map((t) => t.when)).toEqual(['soon']);
        expect(play.gone()).toBe(1);
    });
});

describe('what cannot wait, and what cannot be made', () => {
    it('what is asked for part of the way through is finished there and then, and the turn that was to come has nothing to do', () => {
        const { given, ahead } = begun();
        ahead.want(PIECE, null);
        given.one();
        expect(ahead.ready).toBe(false);
        expect(same(ahead.mix(PIECE, null), mixOf(PIECE))).toBe(true);
        expect(ahead.ready).toBe(true);
        const mix = ahead.mix(PIECE, null);
        given.all();
        expect(ahead.mix(PIECE, null)).toBe(mix);
        // And a piece that was never asked for before, as one changed while it plays.
        expect(same(ahead.mix(CHANGED, ONLY), mixOf(CHANGED, ONLY))).toBe(true);
        expect(same(ahead.mixer(PIECE).mix(), mixOf(PIECE))).toBe(true);
    });

    it('a part on a sound that this version has not got is said why when it is asked for, and holds nothing up', () => {
        const { given, ahead } = begun();
        ahead.want(ODD, null);
        given.all();
        expect(ahead.ready, 'there is no more to wait for').toBe(true);
        let gone = 0;
        ahead.whenReady(() => { gone += 1; }, () => {});
        given.all();
        expect(gone).toBe(1);
        const why = `There is no instrument called "kazoo" to play "${ODD.parts[0].name}".`;
        for (let i = 0; i < 2; i++) expect(() => ahead.mix(ODD, null)).toThrow(why);
        // The rest of it can be heard without that part.
        const without = { without: ODD.parts[0].id } as const;
        ahead.want(ODD, without);
        expect(ahead.ready).toBe(false);
        given.all();
        expect(same(ahead.mix(ODD, without), mixOf(ODD, without))).toBe(true);
    });
});
