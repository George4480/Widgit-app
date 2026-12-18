// src/images (slice B1): the bounded cache of derivatives (criterion B1.2: within its budget after every step of
// 10,000 seeded requests; what it drops is closed), image keys, and the pictures undo keeps (KD62).

import { describe, expect, it } from 'vitest';
import { DerivativeCache, derivativeKey, PictureNames, PictureRegistry, refsIn, sourceOfKey } from '../../src/images';

/** A derivative that counts how often it is closed. */
class Thing {
    closed = 0;
    constructor(readonly name: string, readonly size: number) {}
    close(): void { this.closed++; }
}

const cacheOf = (budget: number) => new DerivativeCache<Thing>(budget, (t) => t.size);

/** A reproducible stream of numbers in [0, 1) (xorshift), so a failure can be run again. */
function random(seed: number): () => number {
    let x = seed >>> 0 || 1;
    return () => {
        x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
        return x / 0x100000000;
    };
}

describe('the derivative cache', () => {
    it('makes a derivative once, and answers from what it holds after that', async () => {
        const cache = cacheOf(1000);
        let made = 0;
        const make = () => { made++; return new Thing('a', 10); };
        const first = await cache.prepare('a', make);
        expect(await cache.prepare('a', make)).toBe(first);
        expect(cache.getSync('a')).toBe(first);
        expect(made).toBe(1);
        expect(cache.stats()).toMatchObject({ entries: 1, bytes: 10, builds: 1, hits: 2 });
        expect(cache.getSync('b')).toBeUndefined();
    });

    it('asked for one key twice while making it, makes it once', async () => {
        const cache = cacheOf(1000);
        let made = 0;
        let finish!: (t: Thing) => void;
        const make = () => { made++; return new Promise<Thing>((resolve) => { finish = resolve; }); };
        const one = cache.prepare('a', make), two = cache.prepare('a', make);
        await Promise.resolve();   // let the first ask start making it
        finish(new Thing('a', 10));
        expect(await one).toBe(await two);
        expect(made).toBe(1);
    });

    it('over its budget, drops and closes the least recently used', async () => {
        const cache = cacheOf(100);
        const a = await cache.prepare('a', () => new Thing('a', 40));
        const b = await cache.prepare('b', () => new Thing('b', 40));
        cache.getSync('a');   // a is now used more recently than b
        const c = await cache.prepare('c', () => new Thing('c', 40));
        expect(cache.keys()).toEqual(['a', 'c']);
        expect([a.closed, b.closed, c.closed]).toEqual([0, 1, 0]);
        expect(cache.stats()).toMatchObject({ bytes: 80, evictions: 1 });
    });

    it('never drops a pinned entry, and drops down to the budget once it is unpinned', async () => {
        const cache = cacheOf(100);
        const a = await cache.prepare('a', () => new Thing('a', 60));
        cache.pin('a');
        const b = await cache.prepare('b', () => new Thing('b', 60));
        // b is dropped, not a: a is pinned.
        expect(cache.keys()).toEqual(['a']);
        expect([a.closed, b.closed]).toEqual([0, 1]);
        cache.pin('b');
        const b2 = await cache.prepare('b', () => new Thing('b2', 60));
        // Both pinned: over the budget, and nothing is dropped.
        expect(cache.stats()).toMatchObject({ entries: 2, bytes: 120, pinnedEntries: 2 });
        cache.unpin('a');
        expect(cache.keys()).toEqual(['b']);
        expect([a.closed, b2.closed]).toEqual([1, 0]);
    });

    it('counts pins: an entry pinned twice is held until it is unpinned twice; extra unpins are ignored', async () => {
        const cache = cacheOf(50);
        await cache.prepare('a', () => new Thing('a', 40));
        cache.pin('a'); cache.pin('a');
        cache.unpin('a');
        await cache.prepare('b', () => new Thing('b', 40));
        expect(cache.has('a')).toBe(true);
        cache.unpin('a'); cache.unpin('a'); cache.unpin('a');
        expect(cache.pinsOf('a')).toBe(0);
        await cache.prepare('c', () => new Thing('c', 40));
        expect(cache.has('a')).toBe(false);
    });

    it('a pin taken before the entry is made holds it from the moment it is made', async () => {
        const cache = cacheOf(50);
        cache.pin('a');
        expect(cache.stats().pins).toBe(1);
        await cache.prepare('a', () => new Thing('a', 40));
        await cache.prepare('b', () => new Thing('b', 40));
        expect(cache.keys()).toEqual(['a']);
        expect(cache.pinsOf('a')).toBe(1);
        // A pin let go of before anything was made leaves nothing behind.
        cache.pin('x'); cache.unpin('x');
        expect(cache.pinsOf('x')).toBe(0);
    });

    it('hands back a derivative bigger than its whole budget, closed and not kept, unless it is pinned', async () => {
        const cache = cacheOf(50);
        const big = await cache.prepare('big', () => new Thing('big', 80));
        expect(big.closed).toBe(1);
        expect(cache.has('big')).toBe(false);
        cache.pin('pinned');
        const kept = await cache.prepare('pinned', () => new Thing('pinned', 80));
        expect(kept.closed).toBe(0);
        expect(cache.has('pinned')).toBe(true);
    });

    it('cleared, closes everything; what was being made is closed when it is done, not kept', async () => {
        const cache = cacheOf(1000);
        const a = await cache.prepare('a', () => new Thing('a', 10));
        cache.pin('a');
        let finish!: (t: Thing) => void;
        const late = cache.prepare('b', () => new Promise<Thing>((resolve) => { finish = resolve; }));
        await Promise.resolve();
        cache.clear();
        expect(a.closed).toBe(1);
        expect(cache.stats()).toMatchObject({ entries: 0, bytes: 0, pins: 0 });
        const b = new Thing('b', 10);
        finish(b);
        expect(await late).toBe(b);
        expect(b.closed).toBe(1);
        expect(cache.has('b')).toBe(false);
        // Asked again after the clear, it is made again.
        const b2 = await cache.prepare('b', () => new Thing('b2', 10));
        expect(b2.closed).toBe(0);
        expect(cache.getSync('b')).toBe(b2);
    });

    it('a derivative that could not be made is not kept, and the next ask tries again', async () => {
        const cache = cacheOf(1000);
        await expect(cache.prepare('a', () => { throw new Error('no picture'); })).rejects.toThrow('no picture');
        expect(cache.has('a')).toBe(false);
        expect(await cache.prepare('a', () => new Thing('a', 10))).toBeInstanceOf(Thing);
    });

    it('drops what nobody holds of one picture', async () => {
        const cache = cacheOf(1000);
        const a1 = await cache.prepare('s1|*|10x10', () => new Thing('a1', 10));
        const a2 = await cache.prepare('s1|0,0,5,5|5x5', () => new Thing('a2', 10));
        const b = await cache.prepare('s2|*|10x10', () => new Thing('b', 10));
        cache.pin('s1|0,0,5,5|5x5');
        cache.dropWhere((key) => sourceOfKey(key) === 's1');
        expect(cache.keys()).toEqual(['s1|0,0,5,5|5x5', 's2|*|10x10']);
        expect([a1.closed, a2.closed, b.closed]).toEqual([1, 0, 0]);
    });

    it('B1.2: within its budget after every step of 10,000 seeded requests, and every derivative it drops is closed exactly once', async () => {
        const budget = 1000;
        const cache = cacheOf(budget);
        const next = random(20261218);
        const made: Thing[] = [];
        const keyFor = (n: number) => `s${n % 7}|${n}|${10 + (n % 5)}x10`;
        for (let step = 0; step < 10_000; step++) {
            const r = next();
            const key = keyFor(Math.floor(next() * 60));
            if (r < 0.55) {
                const size = 20 + Math.floor(next() * 200);
                await cache.prepare(key, () => { const t = new Thing(key, size); made.push(t); return t; });
            } else if (r < 0.75) {
                cache.getSync(key);
            } else if (r < 0.85) {
                cache.pin(key);
            } else if (r < 0.95) {
                cache.unpin(key);
            } else if (r < 0.999) {
                const source = `s${Math.floor(next() * 7)}`;
                cache.dropWhere((k) => sourceOfKey(k) === source);
            } else {
                cache.clear();
            }
            const stats = cache.stats();
            const held = cache.keys().map((k) => cache.getSync(k)!);
            expect(stats.bytes, `step ${step}: bytes are the sum of what is held`).toBe(held.reduce((n, t) => n + t.size, 0));
            expect(stats.bytes <= budget || stats.pinnedEntries === stats.entries, `step ${step}: ${stats.bytes} bytes held`).toBe(true);
            expect(held.every((t) => t.closed === 0), `step ${step}: nothing held is closed`).toBe(true);
        }
        expect(made.length).toBeGreaterThan(1000);
        cache.clear();
        expect(made.filter((t) => t.closed !== 1).map((t) => t.closed), 'each closed once').toEqual([]);
    });
});

describe('image keys', () => {
    it('name the picture, the part of it and the size', () => {
        expect(derivativeKey('s3', { x: 10, y: 20.5, width: 30, height: 40 }, 30, 40)).toBe('s3|10,20.5,30,40|30x40');
        expect(derivativeKey('s4', null, 120, 90)).toBe('s4|*|120x90');
        expect(sourceOfKey('s3|10,20.5,30,40|30x40')).toBe('s3');
    });

    it('give each picture a name of its own, the same for as long as it lives', () => {
        const names = new PictureNames();
        const a = {}, b = {};
        expect(names.peek(a)).toBeUndefined();
        const na = names.nameOf(a);
        expect(names.nameOf(a)).toBe(na);
        expect(names.nameOf(b)).not.toBe(na);
        expect(names.peek(a)).toBe(na);
    });
});

describe('the pictures undo keeps (KD62)', () => {
    it('gives a picture the same reference every time, and the reference gives the picture back', () => {
        const pictures = new PictureRegistry<object>();
        const photo = {}, other = {};
        const ref = pictures.refOf(photo);
        expect(pictures.refOf(photo)).toBe(ref);
        expect(pictures.refOf(other)).not.toBe(ref);
        expect(pictures.get(ref)).toBe(photo);
        expect(pictures.size).toBe(2);
    });

    it('lets go of the pictures no snapshot refers to, and takes one back under its old reference', () => {
        const pictures = new PictureRegistry<object>();
        const kept = {}, gone = {};
        const keptRef = pictures.refOf(kept), goneRef = pictures.refOf(gone);
        pictures.retain(new Set([keptRef]));
        expect(pictures.get(keptRef)).toBe(kept);
        expect(pictures.get(goneRef)).toBeUndefined();
        expect(pictures.refOf(gone)).toBe(goneRef);
        expect(pictures.get(goneRef)).toBe(gone);
    });

    it('finds every reference in a snapshot', () => {
        const snapshot = JSON.stringify({ pages: [{ symbols: [{ customImageRef: 'p1' }, { customImageRef: '' }] }], symbols: [{ customImageRef: 'p7' }, { other: 'p9' }] });
        expect([...refsIn(snapshot, 'customImageRef')]).toEqual(['p1', 'p7']);
    });
});
