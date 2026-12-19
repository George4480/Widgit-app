// Telling WebKit apart, for the two faults of its encoders that the export works around as mediabunny's code does:
//   - Its H.264 encoder stalls in the High and Main profiles once a few frames wait for it: Safari 27.0 on macOS and
//     Safari 26.2 on the iOS simulator (mediabunny issues 541 and 587; WebKit pull request 74602, September 2026, fixed
//     one cause and names no Safari version). Constrained Baseline works in both reports, so it is all WebKit is asked
//     for (src/render.ts, pickExportFormat).
//   - Its AAC encoder turns the first 1024 samples it is given into silence (WebKit bug 328491, Safari 27 on macOS), so
//     it is given a frame of silence first (src/runtime/aac.ts).
// A browser cannot be asked about either, and Safari does not say its version, so the test is by name.

/** Whether this is WebKit, by mediabunny's test: Safari, and every browser on an iPad or iPhone. */
export function isWebKit(): boolean {
    if (typeof navigator === 'undefined') return false;
    const agent = navigator.userAgent ?? '';
    return /apple/i.test(navigator.vendor ?? '')
        || (/AppleWebKit/.test(agent) && !/Chrome/.test(agent))
        || /\b(iPad|iPhone|iPod)\b/.test(agent);
}
