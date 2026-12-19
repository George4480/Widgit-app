// Faults an export can meet, made to happen on purpose (slice B3, criterion B3.5).
//
// exportFaults() is an init script: it wraps the browser's own APIs where each fault happens in a real browser, so the
// app meets the fault where it would meet it, and nothing in the app is changed for the test. A fault does nothing
// until a test arms it (armFault), and each goes off once and is then spent, so the export after it is a fair retry,
// except 'unsupported', which holds until it is disarmed: an export asks the encoders and the recorder several times.
//
//  - 'encode':      the frame-by-frame encoder throws as it is given its 10th frame (VideoEncoder.encode).
//  - 'recorder':    a recording stops partway as a failing encoder stops it: an error, then its last data and stop.
//  - 'unsupported': no encoder or recorder takes the video (isConfigSupported says no; a recorder will not start).
//  - 'decode':      the song cannot be decoded (decodeAudioData rejects, as it does for a damaged file).
//  - 'handover':    the browser does not take the finished file (URL.createObjectURL throws for it).
//  - 'storage':     a recorded video cannot be read back (FileReader fails, as when the disk is full).
//
// The page being hidden during a recording is not a fault of an API: hidePage() hides it.

import type { Page } from '@playwright/test';

export type ExportFault = 'encode' | 'recorder' | 'unsupported' | 'decode' | 'handover' | 'storage';

export function exportFaults(): string {
    return `(() => {
        const faults = { armed: null, fired: [], encodes: 0 };
        Object.defineProperty(window, '__exportFaults', { value: faults });
        const fire = (name) => { faults.fired.push(name); if (name !== 'unsupported') faults.armed = null; };
        const armed = (name) => faults.armed === name;

        if (window.VideoEncoder) {
            const encode = VideoEncoder.prototype.encode;
            VideoEncoder.prototype.encode = function (...args) {
                if (armed('encode') && ++faults.encodes === 10) {
                    fire('encode');
                    throw new DOMException('test: the encoder failed at frame 10', 'EncodingError');
                }
                return encode.apply(this, args);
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
            if (armed('storage') && blob instanceof Blob && /^video\\//.test(blob.type)) {
                fire('storage');
                Object.defineProperty(this, 'error', { value: new DOMException('test: the file could not be read', 'NotReadableError') });
                setTimeout(() => this.dispatchEvent(new ProgressEvent('error')), 0);
                return;
            }
            return read.call(this, blob);
        };
    })();`;
}

/** Arm a fault: it goes off at the next point it names (exportFaults). null disarms. */
export async function armFault(page: Page, fault: ExportFault | null): Promise<void> {
    await page.evaluate((f) => { (window as any).__exportFaults.armed = f; }, fault);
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
