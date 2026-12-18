// The asset store: the originals a project was made from, held exactly as they
// were imported and found again by what they contain.
//
// Nothing here ever changes a byte. A board, a picture or a track goes in once
// and is kept as it came; anything resized, cropped or re-encoded is a
// derivative, built from the original on demand and kept somewhere else (the
// bounded image cache, slice B1). The store is also the only place a file's name
// is kept, and only as a hint: two files with different names and the same bytes
// are one asset.

import type { AssetId, AssetKind, AssetRecord } from '../project/model';
import { assetIdOf, type HashOptions } from './sha256';

export interface AssetMeta {
    kind: AssetKind;
    /** The file's name when it was imported. A hint for people; never used to identify it. */
    name?: string;
    /** What the bytes are, as the platform reported it ("image/png"). */
    mime?: string;
}

export interface StoredAsset extends AssetMeta {
    id: AssetId;
    /** Size in bytes. */
    size: number;
    /** The original bytes, untouched. A Blob is immutable and the browser keeps it out of the page's own memory. */
    data: Blob;
}

type Source = Blob | Uint8Array | ArrayBuffer;

export class AssetStore {
    private readonly items = new Map<AssetId, StoredAsset>();

    constructor(private readonly hashing: HashOptions = {}) {}

    /**
     * Keep an asset and return it. The same bytes added again return the asset
     * already held (with the name it first had), so a picture used on a dozen tiles
     * is stored once. The same bytes under another kind are a mistake in the caller.
     */
    async add(source: Source, meta: AssetMeta): Promise<StoredAsset> {
        const data = source instanceof Blob ? source : new Blob([source as BlobPart]);
        const id = await assetIdOf(new Uint8Array(await data.arrayBuffer()), this.hashing);
        const held = this.items.get(id);
        if (held) {
            if (held.kind !== meta.kind) throw new Error(`Asset ${id} is already held as ${held.kind}, not ${meta.kind}.`);
            return held;
        }
        const asset: StoredAsset = { id, kind: meta.kind, size: data.size, data };
        if (meta.name !== undefined) asset.name = meta.name;
        const mime = meta.mime ?? (data.type || undefined);
        if (mime !== undefined) asset.mime = mime;
        this.items.set(id, asset);
        return asset;
    }

    /**
     * Keep an asset another store has already identified: a package's originals are checked in a store of their own
     * before the project they belong to opens, then moved here as it opens. Synchronous, so it can happen inside a
     * load's commit, which cannot wait. An id already held keeps the asset held.
     */
    adopt(asset: StoredAsset): StoredAsset {
        const held = this.items.get(asset.id);
        if (held) return held;
        this.items.set(asset.id, asset);
        return asset;
    }

    has(id: AssetId): boolean {
        return this.items.has(id);
    }

    get(id: AssetId): StoredAsset | undefined {
        return this.items.get(id);
    }

    /** The original bytes of an asset, or null if it is not held. */
    async bytes(id: AssetId): Promise<Uint8Array | null> {
        const a = this.items.get(id);
        return a ? new Uint8Array(await a.data.arrayBuffer()) : null;
    }

    /** True if what is held under this id still hashes to it. Cheap insurance for tests and for packages. */
    async verify(id: AssetId): Promise<boolean> {
        const bytes = await this.bytes(id);
        return bytes !== null && (await assetIdOf(bytes, this.hashing)) === id;
    }

    list(kind?: AssetKind): StoredAsset[] {
        return [...this.items.values()].filter((a) => kind === undefined || a.kind === kind);
    }

    /** The record a project file keeps for an asset. */
    record(id: AssetId): AssetRecord | undefined {
        const a = this.items.get(id);
        if (!a) return undefined;
        const rec: AssetRecord = { id: a.id, kind: a.kind, bytes: a.size };
        if (a.name !== undefined) rec.name = a.name;
        return rec;
    }

    /** Records for these ids, in id order, leaving out any not held. */
    recordsFor(ids: Iterable<AssetId>): AssetRecord[] {
        const out: AssetRecord[] = [];
        for (const id of new Set(ids)) {
            const rec = this.record(id);
            if (rec) out.push(rec);
        }
        return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }

    remove(id: AssetId): boolean {
        return this.items.delete(id);
    }

    clear(): void {
        this.items.clear();
    }

    get count(): number {
        return this.items.size;
    }

    get totalBytes(): number {
        let n = 0;
        for (const a of this.items.values()) n += a.size;
        return n;
    }
}
