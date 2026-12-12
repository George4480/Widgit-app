// A WAV file from samples: 16-bit mono PCM, written the same way in the browser
// (a Rhythm set's two tracks) and in Node (the fixture generator's songs).
//
// Plain JavaScript on purpose: scripts under test/ run as Node modules with no build
// step, and the app imports the same file, so there is one writer and no second copy
// that could drift. Types are in wav.d.mts.

/** The size of the header in front of the samples. */
export const WAV_HEADER_BYTES = 44;

/**
 * @param {ArrayLike<number>} samples Levels from -1 to 1. A level outside that is clamped.
 * @param {number} rate Samples a second.
 * @returns {Uint8Array} The whole file: a 44-byte header, then one little-endian
 *   16-bit sample for each level (the level times 32767, rounded).
 */
export function encodeWav(samples, rate) {
    const frames = samples.length;
    const bytes = new Uint8Array(WAV_HEADER_BYTES + frames * 2);
    const view = new DataView(bytes.buffer);
    const text = (at, s) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
    text(0, 'RIFF');
    view.setUint32(4, 36 + frames * 2, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);          // PCM
    view.setUint16(22, 1, true);          // mono
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);   // bytes per second
    view.setUint16(32, 2, true);          // bytes per frame
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, frames * 2, true);
    for (let i = 0; i < frames; i++) {
        view.setInt16(WAV_HEADER_BYTES + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
    }
    return bytes;
}
