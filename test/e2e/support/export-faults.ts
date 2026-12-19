// Faults an export can meet, made to happen on purpose (slice B3, criterion B3.5).
//
// exportFaults() is an init script: it wraps the browser's own APIs where each fault happens in a real browser, so the
// app meets the fault where it would meet it, and nothing in the app is changed for the test. A fault does nothing
// until a test arms it (armFault), and each goes off once and is then spent, so the export after it is a fair retry,
// except 'unsupported', which holds until it is disarmed: an export asks the encoders and the recorder several times.
//
//  - 'encode':      the frame-by-frame encoder throws as it is given its 10th frame (VideoEncoder.encode).
//  - 'stall':       the frame-by-frame encoder stops making anything from its 10th frame, or the one the test names,
//                   as Safari's H.264 encoder does in some profiles: it holds that frame and each one after it, and
//                   its flush ends only when it is closed.
//  - 'recorder':    a recording stops partway as a failing encoder stops it: an error, then its last data and stop.
//  - 'unsupported': no encoder or recorder takes the video (isConfigSupported says no; a recorder will not start).
//  - 'decode':      the song cannot be decoded (decodeAudioData rejects, as it does for a damaged file).
//  - 'handover':    the browser does not take the finished file (URL.createObjectURL throws for it).
//  - 'storage':     a recorded video cannot be read back (FileReader fails, as when the disk is full).
//  - 'held-read':   a recorded video is read back only when the test lets it (letRead): then it is read, or it fails
//                   as 'storage' does. The practice videos are packed into one file while it waits.
//
// The page being hidden during a recording is not a fault of an API: hidePage() hides it.

import type { Page } from '@playwright/test';

export type ExportFault = 'encode' | 'stall' | 'recorder' | 'unsupported' | 'decode' | 'handover' | 'storage' | 'held-read';

export function exportFaults(): string {
    return `(() => {
        const faults = { armed: null, fired: [], encodes: 0, at: 10, letRead: null };
        Object.defineProperty(window, '__exportFaults', { value: faults });
        const fire = (name) => { faults.fired.push(name); if (name !== 'unsupported') faults.armed = null; };
        const armed = (name) => faults.armed === name;

        if (window.VideoEncoder) {
            const encode = VideoEncoder.prototype.encode;
            const flush = VideoEncoder.prototype.flush;
            const close = VideoEncoder.prototype.close;
            const queue = Object.getOwnPropertyDescriptor(VideoEncoder.prototype, 'encodeQueueSize');
            // Each encoder that has stopped: the frames it holds, and its flushes, which end only when it is closed.
            const stopped = new WeakMap();
            VideoEncoder.prototype.encode = function (...args) {
                const held = stopped.get(this);
                if (held) { held.frames++; return; }
                if ((armed('encode') || armed('stall')) && ++faults.encodes === faults.at) {
                    if (armed('stall')) {
                        fire('stall');
                        stopped.set(this, { frames: 1, flushes: [] });
                        return;
                    }
                    fire('encode');
                    throw new DOMException('test: the encoder failed at frame 10', 'EncodingError');
                }
                return encode.apply(this, args);
            };
            Object.defineProperty(VideoEncoder.prototype, 'encodeQueueSize', {
                ...queue,
                get() { return queue.get.call(this) + (stopped.get(this)?.frames ?? 0); },
            });
            VideoEncoder.prototype.flush = function () {
                const held = stopped.get(this);
                if (held) return new Promise((_, fail) => held.flushes.push(fail));
                return flush.call(this);
            };
            VideoEncoder.prototype.close = function () {
                const held = stopped.get(this);
                if (held) for (const fail of held.flushes.splice(0)) fail(new DOMException('test: closed while it flushed', 'AbortError'));
                return close.call(this);
            };
            const supported = VideoEncoder.isConfigSupported.bind(VideoEncoder);
            VideoEncoder.isConfigSupported = (config) => {
                if (armed('unsupported')) { fire('unsupported'); return Promise.resolve({ supported: false, config }); }
                return supported(config);
            };
        }
        if (window.AudioEncoder) {
            const supported = AudioEncoder.isConfigSupported.bind(AudioEncoder);
            AudioEncoder.isConfigSupported = (config) => {
                if (armed('unsupported')) { fire('unsupported'); return Promise.resolve({ supported: false, config }); }
                return supported(config);
            };
        }
        if (window.MediaRecorder) {
            const start = MediaRecorder.prototype.start;
            MediaRecorder.prototype.start = function (...args) {
                if (armed('unsupported')) {
                    fire('unsupported');
                    throw new DOMException('test: no recorder will start', 'NotSupportedError');
                }
                const out = start.apply(this, args);
                if (armed('recorder')) {
                    fire('recorder');
                    // About ten frames in, as an encoder that stops partway does: the error, then the recorder stops
                    // with what it had (MediaStream Recording, "fatal error").
                    setTimeout(() => {
                        if (this.state === 'inactive') return;
                        const e = new Event('error');
                        Object.defineProperty(e, 'error', { value: new DOMException('test: the encoder stopped', 'EncodingError') });
                        this.dispatchEvent(e);
                        if (this.state !== 'inactive') this.stop();
                    }, 350);
                }
                return out;
            };
        }
        const decode = BaseAudioContext.prototype.decodeAudioData;
        BaseAudioContext.prototype.decodeAudioData = function (...args) {
            if (armed('decode')) {
                fire('decode');
                return Promise.reject(new DOMException('Unable to decode audio data', 'EncodingError'));
            }
            return decode.apply(this, args);
        };
        const objectUrl = URL.createObjectURL;
        URL.createObjectURL = function (blob) {
            if (armed('handover') && blob instanceof Blob && /^(video\\/|application\\/zip)/.test(blob.type)) {
                fire('handover');
                throw new DOMException('test: the browser did not take the file', 'SecurityError');
            }
            return objectUrl.call(URL, blob);
        };
        const read = FileReader.prototype.readAsArrayBuffer;
        FileReader.prototype.readAsArrayBuffer = function (blob) {
            const failRead = () => {
                Object.defineProperty(this, 'error', { value: new DOMException('test: the file could not be read', 'NotReadableError') });
                this.dispatchEvent(new ProgressEvent('error'));
            };
            if (armed('storage') && blob instanceof Blob && /^video\\//.test(blob.type)) {
                fire('storage');
                setTimeout(failRead, 0);
                return;
            }
            if (armed('held-read') && blob instanceof Blob && /^video\\//.test(blob.type)) {
                fire('held-read');
                faults.letRead = (ok) => {
                    faults.letRead = null;
                    if (ok) read.call(this, blob);
                    else failRead();
                };
                return;
            }
            return read.call(this, blob);
        };
    })();`;
}

/**
 * Arm a fault: it goes off at the next point it names (exportFaults). An encoder's fault goes off at the 10th frame
 * given to an encoder from now, or at `atFrame`. null disarms.
 */
export async function armFault(page: Page, fault: ExportFault | null, atFrame = 10): Promise<void> {
    await page.evaluate(([f, at]) => {
        const faults = (window as any).__exportFaults;
        faults.armed = f;
        faults.encodes = 0;
        faults.at = at;
    }, [fault, atFrame] as const);
}

/** Let the video read back held by 'held-read' be read (ok), or fail as 'storage' does. */
export async function letRead(page: Page, ok: boolean): Promise<void> {
    await page.evaluate((read) => { (window as any).__exportFaults.letRead(read); }, ok);
}

/** The faults that have gone off, in order. */
export function faultsFired(page: Page): Promise<string[]> {
    return page.evaluate(() => [...(window as any).__exportFaults.fired]);
}

/**
 * Hide the page for `ms`, as a tab put behind another or a window covered does: document.hidden and visibilityState
 * say so, visibilitychange fires both ways, and no animation frame runs while it is hidden (a hidden page's are held
 * back, so its canvas stops changing). Resolves once it is shown again.
 */
export async function hidePage(page: Page, ms: number): Promise<void> {
    await page.evaluate(async (ms) => {
        const held: FrameRequestCallback[] = [];
        const raf = window.requestAnimationFrame;
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        window.requestAnimationFrame = (cb: FrameRequestCallback) => { held.push(cb); return 0; };
        document.dispatchEvent(new Event('visibilitychange'));
        await new Promise((r) => setTimeout(r, ms));
        delete (document as any).visibilityState;
        delete (document as any).hidden;
        window.requestAnimationFrame = raf;
        document.dispatchEvent(new Event('visibilitychange'));
        for (const cb of held.splice(0)) raf(cb);
    }, ms);
}
