// The bounded cache of derivatives (docs/delivery-plan.md, slice B1).
//
// A derivative is a picture made from an original: a tile cut out of a board's page, a custom picture drawn at its
// tile's size. It is rebuilt on demand from what it was made from, so it is never the only copy of anything, and the
// original is never touched (process rule 4). The cache holds derivatives by key and counts the bytes they hold:
//
// - Over its budget, it closes and drops the least recently used entries that nobody holds.
// - An entry that is pinned is never dropped. The preview pins every picture it draws in a frame, and an export pins
//   what it renders. Pins are counted, so two holders of one entry each let go of their own, and a pin taken before
//   the entry exists holds it from the moment it is made.
// - Asked for the same key twice while it is being made, it makes it once.
// - Cleared (another project opened), it closes everything it holds, and a derivative that finishes being made after
//   that is closed instead of kept.
//
// So, after every call, the bytes held are within the budget, unless every entry held is pinned.
//
// Pure: what a derivative is, and how it lets go of what it holds, is the caller's (`close`).

/** What the cache holds: something that can let go of what it holds (revoke its address, close its bitmap). */
export interface Derivative {
    close(): void;
}

export interface CacheStats {
    /** Entries held. */
    entries: number;
    /** Bytes the entries hold, as `sizeOf` counts them. */
    bytes: number;
    /** Entries with at least one pin. */
    pinnedEntries: number;
    /** Pins held, on entries and on keys not made yet. */
    pins: number;
    /** Derivatives made. */
    builds: number;
    /** Requests answered from what was held. */
    hits: number;
    /** Entries dropped to keep within the budget. */
    evictions: number;
    budget: number;
}

interface Entry<T> {
    value: T;
    bytes: number;
    pins: number;
}

export class DerivativeCache<T extends Derivative> {
    /** In order of use, least recent first: an entry used is moved to the end. */
    private readonly entries = new Map<string, Entry<T>>();
    private readonly making = new Map<string, Promise<T>>();
    /** Pins taken on keys not made yet. */
    private readonly early = new Map<string, number>();
    private held = 0;
    private built = 0;
    private hit = 0;
    private evicted = 0;
    /** Bumped by `clear`: what was being made before it is not kept. */
    private generation = 0;

    constructor(readonly budget: number, private readonly sizeOf: (value: T) => number) {
        if (!(budget >= 0)) throw new Error(`A cache budget must be a number of bytes, not ${budget}.`);
    }

    has(key: string): boolean {
        return this.entries.has(key);
    }

    /** The derivative held under `key`, if it is held; it counts as used. */
    getSync(key: string): T | undefined {
        const entry = this.entries.get(key);
        if (!entry) return undefined;
        this.touch(key, entry);
        this.hit++;
        return entry.value;
    }

    /**
     * The derivative under `key`, made by `make` if it is not held (once, however many ask while it is made). It is
     * kept if the cache can hold it; if not (cleared meanwhile, or bigger than the budget and not pinned), it is
     * closed after it is handed back, and the caller has it for as long as it is using it.
     */
    prepare(key: string, make: () => T | Promise<T>): Promise<T> {
        const entry = this.entries.get(key);
        if (entry) {
            this.touch(key, entry);
            this.hit++;
            return Promise.resolve(entry.value);
        }
        const pending = this.making.get(key);
        if (pending) return pending;
        const generation = this.generation;
        const made = Promise.resolve().then(make).then(
            (value) => {
                if (this.making.get(key) === made) this.making.delete(key);
                this.built++;
                if (generation !== this.generation) {
                    value.close();
                    return value;
                }
                const pins = this.early.get(key) ?? 0;
                this.early.delete(key);
                const bytes = Math.max(0, this.sizeOf(value));
                this.entries.set(key, { value, bytes, pins });
                this.held += bytes;
                this.evict();
                return value;
            },
            (error: unknown) => {
                if (this.making.get(key) === made) this.making.delete(key);
                throw error;
            },
        );
        this.making.set(key, made);
        return made;
    }

    /** Hold `key`: it is not dropped until it is unpinned as many times as it was pinned. */
    pin(key: string): void {
        const entry = this.entries.get(key);
        if (entry) entry.pins++;
        else this.early.set(key, (this.early.get(key) ?? 0) + 1);
    }

    /** Let go of one pin on `key`. More unpins than pins are ignored. */
    unpin(key: string): void {
        const entry = this.entries.get(key);
        if (entry) {
            if (entry.pins > 0) entry.pins--;
            this.evict();
            return;
        }
        const early = this.early.get(key) ?? 0;
        if (early > 1) this.early.set(key, early - 1);
        else this.early.delete(key);
    }

    /** Pins on `key`, held or not yet made. */
    pinsOf(key: string): number {
        return this.entries.get(key)?.pins ?? this.early.get(key) ?? 0;
    }

    /** Close and drop every entry nobody holds whose key passes `test` (the derivatives of a picture that is gone). */
    dropWhere(test: (key: string) => boolean): void {
        for (const [key, entry] of [...this.entries]) {
            if (entry.pins === 0 && test(key)) this.remove(key, entry);
        }
    }

    /** Close and drop everything, pins included; what is being made now is closed when it is done, not kept. */
    clear(): void {
        for (const entry of this.entries.values()) entry.value.close();
        this.entries.clear();
        this.early.clear();
        this.making.clear();
        this.held = 0;
        this.generation++;
    }

    keys(): string[] {
        return [...this.entries.keys()];
    }

    stats(): CacheStats {
        let pinnedEntries = 0, pins = 0;
        for (const entry of this.entries.values()) {
            if (entry.pins > 0) pinnedEntries++;
            pins += entry.pins;
        }
        for (const early of this.early.values()) pins += early;
        return {
            entries: this.entries.size, bytes: this.held, pinnedEntries, pins,
            builds: this.built, hits: this.hit, evictions: this.evicted, budget: this.budget,
        };
    }

    private touch(key: string, entry: Entry<T>): void {
        this.entries.delete(key);
        this.entries.set(key, entry);
    }

    private remove(key: string, entry: Entry<T>): void {
        this.entries.delete(key);
        this.held -= entry.bytes;
        entry.value.close();
    }

    /** Drop the least recently used entries nobody holds until the bytes are within the budget, or none is left to drop. */
    private evict(): void {
        if (this.held <= this.budget) return;
        for (const [key, entry] of [...this.entries]) {
            if (this.held <= this.budget) return;
            if (entry.pins > 0) continue;
            this.remove(key, entry);
            this.evicted++;
        }
    }
}
