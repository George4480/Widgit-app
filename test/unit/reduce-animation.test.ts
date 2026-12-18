import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeStyle } from '../../src/project/defaults';
import {
    REDUCE_ANIMATION_KEY, carryOverCalm, deviceAsks, forgetReduceCache, isVideoReduce, keepReduce, keptReduce, reduceOnDevice, resolveReduce,
} from '../../src/ui/reduce-animation';

/** A browser's storage and its reduced-motion setting, stood in for. */
const g = globalThis as unknown as { localStorage?: Storage; matchMedia?: (q: string) => { matches: boolean } };
let stored: Map<string, string>;
let deviceReduces = false;
beforeEach(() => {
    stored = new Map();
    g.localStorage = {
        getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { stored.set(k, String(v)); },
        removeItem: (k: string) => { stored.delete(k); }, clear: () => stored.clear(), key: () => null, length: 0,
    } as Storage;
    deviceReduces = false;
    g.matchMedia = (q: string) => ({ get matches() { return q.includes('prefers-reduced-motion: reduce') && deviceReduces; } });
    forgetReduceCache();
});
afterEach(() => { delete g.localStorage; delete g.matchMedia; forgetReduceCache(); });

describe('Reduce animation: one setting for this device', () => {
    it('follows the device\'s own setting until it is chosen here, live', () => {
        expect(keptReduce()).toBeNull();
        expect(reduceOnDevice()).toBe(false);
        deviceReduces = true;
        expect(deviceAsks()).toBe(true);
        expect(reduceOnDevice()).toBe(true);
    });

    it('once chosen, is kept in this browser, on or off, whatever the device says', () => {
        deviceReduces = true;
        keepReduce(false);
        expect(stored.get(REDUCE_ANIMATION_KEY)).toBe('off');
        expect(reduceOnDevice()).toBe(false);
        keepReduce(true);
        deviceReduces = false;
        expect(reduceOnDevice()).toBe(true);
        // Read again as a new page would.
        forgetReduceCache();
        expect(keptReduce()).toBe(true);
        stored.set(REDUCE_ANIMATION_KEY, 'something else');
        forgetReduceCache();
        expect(keptReduce(), 'an unreadable choice is no choice').toBeNull();
    });

    it('carries over Resources\' old "Calm motion" once, and never over a choice made here', () => {
        carryOverCalm(JSON.stringify({ light: false, calm: true }));
        expect(keptReduce()).toBe(true);
        carryOverCalm(JSON.stringify({ calm: false }));
        expect(keptReduce(), 'once only').toBe(true);
        forgetReduceCache(); stored.clear();
        for (const record of [null, 'not json', '[1]', JSON.stringify({ light: false }), JSON.stringify({ calm: 'yes' })]) {
            carryOverCalm(record);
            expect(keptReduce(), String(record)).toBeNull();
        }
    });

    it('a video\'s own choice wins; "device", none or anything else follows the device', () => {
        expect(resolveReduce('on', false)).toBe(true);
        expect(resolveReduce('off', true)).toBe(false);
        for (const v of ['device', undefined, null, 'yes', 1]) {
            expect(resolveReduce(v, true), String(v)).toBe(true);
            expect(resolveReduce(v, false), String(v)).toBe(false);
        }
        expect(['device', 'on', 'off'].every(isVideoReduce)).toBe(true);
        expect([undefined, 'calm', true].some(isVideoReduce)).toBe(false);
    });

    it('a saved video keeps its choice if it is one of the three, and drops anything else (the device then decides)', () => {
        for (const v of ['device', 'on', 'off'] as const) expect(normalizeStyle({ reduceAnimation: v }).reduceAnimation).toBe(v);
        for (const v of ['calm', true, 1, null]) expect(normalizeStyle({ reduceAnimation: v })).not.toHaveProperty('reduceAnimation');
        expect(normalizeStyle({}), 'a file from before it existed').not.toHaveProperty('reduceAnimation');
    });
});
