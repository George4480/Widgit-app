// src/assets: SHA-256 (the plain implementation against published test vectors and
// against Node's own, in every size around a block boundary and in any chunking)
// and the asset store (originals held as they came, found by content).

import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { assetIdOf, AssetStore, Sha256, sha256Bytes, sha256Hex, toHex } from '../../src/assets';
import { isAssetId } from '../../src/project';

const enc = (s: string) => new TextEncoder().encode(s);
const node = (bytes: Uint8Array) => crypto.createHash('sha256').update(bytes).digest('hex');
const plain = (bytes: Uint8Array) => toHex(sha256Bytes(bytes));

/** A reproducible stream of bytes (xorshift), so a failure can be run again. */
function bytesOf(length: number, seed = 1): Uint8Array {
    const out = new Uint8Array(length);
    let x = seed >>> 0 || 1;
    for (let i = 0; i < length; i++) {
        x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
        out[i] = x & 0xff;
    }
    return out;
}

describe('SHA-256, the plain implementation', () => {
    // FIPS 180-4 / NIST CAVP examples.
    const vectors: [string, string, string][] = [
        ['the empty message', '', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
        ['abc', 'abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
        ['the two-block message', 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
        ['the 112-character message', 'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu', 'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1'],
        ['the quick brown fox', 'The quick brown fox jumps over the lazy dog', 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592'],
    ];
    it.each(vectors)('gives the published digest for %s', (_name, message, digest) => {
        expect(plain(enc(message))).toBe(digest);
    });

    it('gives the published digest for a million letters a', () => {
        const hasher = new Sha256();
        const chunk = enc('a'.repeat(1000));
        for (let i = 0; i < 1000; i++) hasher.update(chunk);
        expect(toHex(hasher.digest())).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
    });

    it('agrees with the platform for every length from 0 to 300, which covers each padding case', () => {
        const bad: number[] = [];
        for (let n = 0; n <= 300; n++) {
            const data = bytesOf(n, n + 7);
            if (plain(data) !== node(data)) bad.push(n);
        }
        expect(bad).toEqual([]);
    });

    it('agrees with the platform for larger and awkward sizes', () => {
        for (const n of [1023, 1024, 1025, 4095, 4096, 65535, 65536, 1_000_003]) {
            const data = bytesOf(n, n);
            expect(plain(data), `length ${n}`).toBe(node(data));
        }
    });

    it('gives the same digest however the bytes are cut into pieces', () => {
        const data = bytesOf(5000, 99);
        const whole = plain(data);
        for (const cut of [1, 3, 55, 56, 57, 63, 64, 65, 127, 128, 129, 1000]) {
            const h = new Sha256();
            for (let i = 0; i < data.length; i += cut) h.update(data.subarray(i, i + cut));
            expect(toHex(h.digest()), `pieces of ${cut}`).toBe(whole);
        }
        // Uneven pieces.
        const h = new Sha256();
        let at = 0;
        let step = 1;
        while (at < data.length) { h.update(data.subarray(at, at + step)); at += step; step = (step * 7 + 3) % 211 + 1; }
        expect(toHex(h.digest())).toBe(whole);
    });

    it('does not read past the bytes it is given when they are part of a larger buffer', () => {
        const big = bytesOf(200, 5);
        const view = big.subarray(40, 90);
        expect(plain(view)).toBe(node(Uint8Array.from(view)));
    });

    it('refuses to be used after the digest is taken', () => {
        const h = new Sha256().update(enc('x'));
        h.digest();
        expect(() => h.update(enc('y'))).toThrow();
        expect(() => h.digest()).toThrow();
    });

    it('treats every byte value alike', () => {
        const all = Uint8Array.from({ length: 256 }, (_, i) => i);
        expect(plain(all)).toBe(node(all));
    });
});

describe('sha256Hex and assetIdOf', () => {
    const data = bytesOf(10_000, 3);
    const expected = node(data);

    it('uses the platform and gives the same answer as the plain implementation', async () => {
        expect(await sha256Hex(data)).toBe(expected);
        expect(await sha256Hex(data, { subtle: null })).toBe(expected);
        expect(await sha256Hex(data.buffer.slice(0) as ArrayBuffer)).toBe(expected);
    });

    it('falls back to the plain implementation when the platform has no SubtleCrypto or refuses the call', async () => {
        const refusing = { digest: () => Promise.reject(new Error('not allowed')) } as unknown as SubtleCrypto;
        expect(await sha256Hex(data, { subtle: refusing })).toBe(expected);
        let calls = 0;
        const counting = { digest: (...a: Parameters<SubtleCrypto['digest']>) => { calls++; return crypto.webcrypto.subtle.digest(...a); } } as SubtleCrypto;
        expect(await sha256Hex(data, { subtle: counting })).toBe(expected);
        expect(calls).toBe(1);
    });

    it('pauses between the pieces of a long plain hash, a mebibyte each, and a pause that throws stops it (KD89)', async () => {
        const MiB = 1_048_576;
        const long = bytesOf(3 * MiB + 5, 7);
        let pauses = 0;
        const pause = async () => { pauses++; };
        expect(await sha256Hex(long, { subtle: null, pause })).toBe(node(long));
        expect(pauses, 'four pieces, three pauses').toBe(3);
        pauses = 0;
        const one = bytesOf(MiB, 8);
        expect(await sha256Hex(one, { subtle: null, pause })).toBe(node(one));
        expect(await sha256Hex(new Uint8Array(0), { subtle: null, pause })).toBe(node(new Uint8Array(0)));
        expect(pauses, 'one piece or none: no pause').toBe(0);
        // The browser's own hash does not run on the page's thread, so it needs none.
        expect(await sha256Hex(long, { pause })).toBe(node(long));
        expect(pauses).toBe(0);
        await expect(sha256Hex(long, { subtle: null, pause: async () => { throw new Error('stopped'); } })).rejects.toThrow('stopped');
    });

    it('names an asset sha256: and the digest, which the project model accepts as an id', async () => {
        const id = await assetIdOf(data);
        expect(id).toBe(`sha256:${expected}`);
        expect(isAssetId(id)).toBe(true);
        expect(isAssetId(id.toUpperCase())).toBe(false);
        expect(isAssetId(`sha256:${expected.slice(1)}`)).toBe(false);
    });

    it('gives a different id when one byte is different', async () => {
        const other = Uint8Array.from(data);
        other[4321] ^= 1;
        expect(await assetIdOf(other)).not.toBe(await assetIdOf(data));
    });
});

describe('the asset store', () => {
    const png = bytesOf(2048, 11);

    it('keeps an original exactly as it came, and finds it by what it contains', async () => {
        const store = new AssetStore();
        const a = await store.add(new Blob([png], { type: 'image/png' }), { kind: 'image', name: 'one.png' });
        expect(a.id).toBe(`sha256:${node(png)}`);
        expect(a).toMatchObject({ kind: 'image', size: 2048, name: 'one.png', mime: 'image/png' });
        expect(store.has(a.id)).toBe(true);
        expect(Array.from((await store.bytes(a.id))!)).toEqual(Array.from(png));
        expect(await store.verify(a.id)).toBe(true);
        expect(store.count).toBe(1);
        expect(store.totalBytes).toBe(2048);
    });

    it('holds the same bytes once, whatever they are called', async () => {
        const store = new AssetStore();
        const a = await store.add(png, { kind: 'image', name: 'first.png' });
        const b = await store.add(Uint8Array.from(png), { kind: 'image', name: 'renamed.png' });
        expect(b).toBe(a);
        expect(a.name).toBe('first.png');
        expect(store.count).toBe(1);
    });

    it('tells one changed byte from the original', async () => {
        const store = new AssetStore();
        const a = await store.add(png, { kind: 'image' });
        const changed = Uint8Array.from(png);
        changed[1000] ^= 0x80;
        const b = await store.add(changed, { kind: 'image' });
        expect(b.id).not.toBe(a.id);
        expect(store.count).toBe(2);
    });

    it('does not let a caller change what is held', async () => {
        const store = new AssetStore();
        const source = Uint8Array.from(png);
        const a = await store.add(source, { kind: 'audio' });
        source.fill(0);                                  // the caller reuses its buffer
        const got = await store.bytes(a.id);
        got![0] ^= 0xff;                                 // and changes a copy it was given
        expect(await store.verify(a.id)).toBe(true);
        expect(Array.from((await store.bytes(a.id))!)).toEqual(Array.from(png));
    });

    it('refuses the same bytes under another kind', async () => {
        const store = new AssetStore();
        await store.add(png, { kind: 'image' });
        await expect(store.add(png, { kind: 'audio' })).rejects.toThrow(/already held as image/);
    });

    it('gives the record a project file keeps, and only for what it holds', async () => {
        const store = new AssetStore();
        const a = await store.add(bytesOf(10, 1), { kind: 'pdf', name: 'board.pdf' });
        const b = await store.add(bytesOf(20, 2), { kind: 'audio' });
        expect(store.record(a.id)).toEqual({ id: a.id, kind: 'pdf', bytes: 10, name: 'board.pdf' });
        expect(store.record(b.id)).toEqual({ id: b.id, kind: 'audio', bytes: 20 });
        expect(store.record('sha256:' + '0'.repeat(64))).toBeUndefined();
        const records = store.recordsFor([b.id, a.id, a.id, 'sha256:' + '0'.repeat(64)]);
        expect(records.map((r) => r.id)).toEqual([a.id, b.id].sort());
    });

    it('lists, removes and clears', async () => {
        const store = new AssetStore();
        const a = await store.add(bytesOf(10, 1), { kind: 'pdf' });
        await store.add(bytesOf(20, 2), { kind: 'audio' });
        expect(store.list('audio')).toHaveLength(1);
        expect(store.list()).toHaveLength(2);
        expect(store.remove(a.id)).toBe(true);
        expect(store.remove(a.id)).toBe(false);
        expect(await store.bytes(a.id)).toBeNull();
        expect(await store.verify(a.id)).toBe(false);
        store.clear();
        expect(store.count).toBe(0);
    });

    it('hashes with the plain implementation when told the platform has none', async () => {
        const store = new AssetStore({ subtle: null });
        const a = await store.add(png, { kind: 'image' });
        expect(a.id).toBe(`sha256:${node(png)}`);
    });
});
