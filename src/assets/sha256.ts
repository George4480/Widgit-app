// SHA-256, so an asset can be named by what it contains.
//
// The browser's own implementation (crypto.subtle) is used whenever it exists. It
// only exists on a secure page (https, or localhost), and a classroom may well
// serve the app from a plain-http address on a local network, so there is also a
// plain implementation here, checked against published test vectors and against
// Node's own SHA-256 in the unit tests. Both give the same answer for every input.

const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** An incremental SHA-256. Feed it bytes in any pieces; the digest is the same as for the whole at once. */
export class Sha256 {
    private readonly h = new Uint32Array([
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ]);
    private readonly w = new Uint32Array(64);
    private readonly pending = new Uint8Array(64);
    private pendingLength = 0;
    private length = 0;
    private done = false;

    update(data: Uint8Array): this {
        if (this.done) throw new Error('Sha256: update after digest');
        this.length += data.length;
        let i = 0;
        if (this.pendingLength > 0) {
            const take = Math.min(64 - this.pendingLength, data.length);
            this.pending.set(data.subarray(0, take), this.pendingLength);
            this.pendingLength += take;
            i = take;
            if (this.pendingLength < 64) return this;
            this.block(this.pending, 0);
            this.pendingLength = 0;
        }
        for (; i + 64 <= data.length; i += 64) this.block(data, i);
        if (i < data.length) {
            this.pending.set(data.subarray(i), 0);
            this.pendingLength = data.length - i;
        }
        return this;
    }

    digest(): Uint8Array {
        if (this.done) throw new Error('Sha256: digest taken twice');
        this.done = true;
        // Padding: a 1 bit, zeros, then the length in bits as a 64-bit big-endian number.
        const bits = this.length * 8;
        const padded = new Uint8Array(this.pendingLength + 1 + ((119 - this.pendingLength) % 64) + 8);
        padded.set(this.pending.subarray(0, this.pendingLength), 0);
        padded[this.pendingLength] = 0x80;
        const view = new DataView(padded.buffer);
        view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000), false);
        view.setUint32(padded.length - 4, bits >>> 0, false);
        for (let i = 0; i < padded.length; i += 64) this.block(padded, i);
        const out = new Uint8Array(32);
        const outView = new DataView(out.buffer);
        for (let i = 0; i < 8; i++) outView.setUint32(i * 4, this.h[i], false);
        return out;
    }

    private block(p: Uint8Array, offset: number): void {
        const w = this.w;
        for (let i = 0; i < 16; i++) {
            const j = offset + i * 4;
            w[i] = (p[j] << 24) | (p[j + 1] << 16) | (p[j + 2] << 8) | p[j + 3];
        }
        for (let i = 16; i < 64; i++) {
            const a = w[i - 15];
            const b = w[i - 2];
            const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
            const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let a = this.h[0], b = this.h[1], c = this.h[2], d = this.h[3];
        let e = this.h[4], f = this.h[5], g = this.h[6], h = this.h[7];
        for (let i = 0; i < 64; i++) {
            const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + s1 + ch + K[i] + w[i]) | 0;
            const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (s0 + maj) | 0;
            h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        this.h[0] += a; this.h[1] += b; this.h[2] += c; this.h[3] += d;
        this.h[4] += e; this.h[5] += f; this.h[6] += g; this.h[7] += h;
    }
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
    return new Sha256().update(data).digest();
}

export function toHex(bytes: Uint8Array): string {
    let out = '';
    for (const b of bytes) out += b.toString(16).padStart(2, '0');
    return out;
}

export interface HashOptions {
    /** The SubtleCrypto to use; null forces the plain implementation. Default: the platform's, if it has one. */
    subtle?: SubtleCrypto | null;
    /**
     * Awaited between the pieces of a long plain hash, a mebibyte each, so the page can answer while it runs; it may
     * throw to stop the hash. The browser's own hash needs none: it does not run on the page's thread.
     */
    pause?: () => Promise<void>;
}

/** The bytes the plain hash takes between pauses. */
const PIECE = 1_048_576;

/** The SHA-256 of the bytes as 64 lowercase hex digits. */
export async function sha256Hex(data: Uint8Array | ArrayBuffer, opts: HashOptions = {}): Promise<string> {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const subtle = opts.subtle !== undefined ? opts.subtle : (globalThis.crypto?.subtle ?? null);
    if (subtle) {
        try {
            return toHex(new Uint8Array(await subtle.digest('SHA-256', bytes)));
        } catch {
            // A platform that has the API but refuses the call: use the plain one.
        }
    }
    if (!opts.pause) return toHex(sha256Bytes(bytes));
    const hash = new Sha256();
    for (let at = 0; at < bytes.length; at += PIECE) {
        hash.update(bytes.subarray(at, at + PIECE));
        if (at + PIECE < bytes.length) await opts.pause();
    }
    return toHex(hash.digest());
}

/** The asset id of some bytes: `sha256:` and the digest. */
export async function assetIdOf(data: Uint8Array | ArrayBuffer, opts: HashOptions = {}): Promise<string> {
    return `sha256:${await sha256Hex(data, opts)}`;
}
