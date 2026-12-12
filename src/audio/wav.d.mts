// Types for wav.mjs, for the TypeScript files that import it.
export const WAV_HEADER_BYTES: number;
/** A mono 16-bit PCM WAV file: a 44-byte header, then one sample for each level (-1 to 1, clamped). */
export function encodeWav(samples: ArrayLike<number>, rate: number): Uint8Array;
