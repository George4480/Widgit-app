// Ids for tiles and occurrences. They are short, ordered and assigned from a
// counter, so a project built the same way always gets the same ids: a saved file
// can be compared with a fresh build of the same project, byte for byte.

import type { AssetId, IdCounters, OccurrenceId, TileId } from './model';

export type IdKind = 'tile' | 'occurrence';

const PREFIX: Record<IdKind, string> = { tile: 't', occurrence: 'o' };
const PATTERN: Record<IdKind, RegExp> = { tile: /^t([1-9]\d{0,8})$/, occurrence: /^o([1-9]\d{0,8})$/ };

export const makeId = (kind: IdKind, n: number): string => `${PREFIX[kind]}${n}`;

/** The number inside an id of this kind, or null if the text is not one. */
export function idNumber(kind: IdKind, id: unknown): number | null {
    if (typeof id !== 'string') return null;
    const m = PATTERN[kind].exec(id);
    return m ? Number(m[1]) : null;
}

export const isTileId = (id: unknown): id is TileId => idNumber('tile', id) !== null;
export const isOccurrenceId = (id: unknown): id is OccurrenceId => idNumber('occurrence', id) !== null;

export const newCounters = (): IdCounters => ({ tile: 1, occurrence: 1 });

/** Counters from a file, or fresh ones if the file has none or they are unusable. */
export function readCounters(raw: unknown): IdCounters {
    const c = newCounters();
    if (raw && typeof raw === 'object') {
        const r = raw as Record<string, unknown>;
        if (Number.isInteger(r.tile) && (r.tile as number) >= 1) c.tile = r.tile as number;
        if (Number.isInteger(r.occurrence) && (r.occurrence as number) >= 1) c.occurrence = r.occurrence as number;
    }
    return c;
}

export interface IdResolution {
    /** One id per input, in order. */
    ids: string[];
    /** True if the ids given could not be kept (malformed or repeated) and every one was reassigned. */
    reset: boolean;
    /** The counter to carry on from. */
    next: number;
}

/**
 * Settle a list of ids. Ids that are there and sound are kept; missing ones are
 * given the next numbers from `start`, in order. If any id given is malformed or
 * repeated, none of them can be trusted, so all are reassigned from 1: the
 * project's other fields still say what it contains, and nothing else refers to
 * the old ids except marks stored under them, which the caller then pairs by
 * position instead.
 */
export function resolveIds(kind: IdKind, given: readonly (string | undefined)[], start: number): IdResolution {
    const seen = new Set<string>();
    let max = 0;
    let bad = false;
    for (const id of given) {
        if (id === undefined) continue;
        const n = idNumber(kind, id);
        if (n === null || seen.has(id)) { bad = true; break; }
        seen.add(id);
        if (n > max) max = n;
    }
    if (bad) {
        return { ids: given.map((_, i) => makeId(kind, i + 1)), reset: true, next: given.length + 1 };
    }
    let next = Math.max(start, max + 1);
    const ids = given.map((id) => id ?? makeId(kind, next++));
    return { ids, reset: false, next };
}

/** True if every id is present, well formed and different from the others. */
export function idsUsable(kind: IdKind, given: readonly (string | undefined)[]): boolean {
    const seen = new Set<string>();
    for (const id of given) {
        if (id === undefined || idNumber(kind, id) === null || seen.has(id)) return false;
        seen.add(id);
    }
    return true;
}

const ASSET_PATTERN = /^sha256:[0-9a-f]{64}$/;

/** True for an asset id: `sha256:` and the 64 lowercase hex digits of a SHA-256 digest. */
export const isAssetId = (id: unknown): id is AssetId => typeof id === 'string' && ASSET_PATTERN.test(id);
