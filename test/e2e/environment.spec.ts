import { test, expect } from './support/test';
import { platformFonts } from './support/cdp';
import { APP_PATH } from './support/app';

/**
 * The test environment itself. Golden frames and recorded audio hashes are only
 * comparable if the browser build, the fonts that draw canvas text, the export
 * codecs and the audio sample rate are the same on every machine that runs the
 * suite. These tests run locally and in CI; both must give the values below.
 */

/** The headless shell that Playwright 1.63.0 downloads (revision 1243). */
export const EXPECTED_BROWSER = '153.0.8010.12';

const BUNDLED = ['Liberation Sans', 'Liberation Serif', 'DejaVu Sans'];

test.describe('test environment @env', () => {
    test('runs the headless shell that Playwright 1.63.0 downloads', async ({ browser }, testInfo) => {
        testInfo.annotations.push({ type: 'browser', description: browser.version() });
        expect(browser.version()).toBe(EXPECTED_BROWSER);
    });

    test('draws text only with the bundled fonts', async ({ page }) => {
        await page.goto(APP_PATH);
        await page.evaluate(() => {
            const probe = document.createElement('div');
            probe.id = 'font-probe';
            // The same font strings the canvas uses, plus one that names fonts a
            // machine may have installed but the suite must not use.
            probe.innerHTML = `
                <span id="fp-sans" style="font: 20px sans-serif">Stage 2</span>
                <span id="fp-sans-bold" style="font: bold 20px sans-serif">GET READY</span>
                <span id="fp-sans-italic" style="font: italic 20px sans-serif">coming in</span>
                <span id="fp-note" style="font: italic 20px sans-serif">♪</span>
                <span id="fp-serif" style="font: 20px serif">Title</span>
                <span id="fp-georgia" style="font: italic 20px Georgia, serif">left to right</span>
                <span id="fp-loop" style="font: bold 11px sans-serif">⟲</span>
                <span id="fp-installed" style="font: 20px 'Inter', 'DejaVu Serif', 'Noto Sans', monospace">Installed?</span>`;
            document.body.appendChild(probe);
        });
        const expected: Record<string, string[]> = {
            '#fp-sans': ['Liberation Sans'],
            '#fp-sans-bold': ['Liberation Sans'],
            '#fp-sans-italic': ['Liberation Sans'],
            '#fp-note': ['Liberation Sans'],
            '#fp-serif': ['Liberation Serif'],
            '#fp-georgia': ['Liberation Serif'],
            '#fp-loop': ['DejaVu Sans'],
        };
        for (const [selector, families] of Object.entries(expected)) {
            expect(await platformFonts(page, selector), selector).toEqual(families);
        }
        for (const family of await platformFonts(page, '#fp-installed')) {
            expect(BUNDLED, 'a font outside test/fonts was used').toContain(family);
        }
    });

    // This Chromium encodes H.264 and not AAC: Chromium has no AAC encoder of its own, and on Linux none from the
    // system (Chrome and Edge use Windows' and macOS's). So here a video with sound is a WebM, and a silent one an MP4
    // (src/render.ts, pickExportFormat); the MP4 with sound is tested through a stand-in AAC encoder (support/aac.ts).
    // It decodes both, so it reads every file the app makes.
    test('supports both export paths', async ({ page }, testInfo) => {
        await page.goto(APP_PATH);
        const support = await page.evaluate(async () => {
            const yes = async (asked: () => Promise<{ supported?: boolean }>) => {
                try { return !!(await asked()).supported; } catch { return false; }
            };
            const video: Record<string, boolean> = {};
            for (const codec of ['vp09.00.10.08', 'vp8', 'avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
                for (const [width, height] of [[1280, 720], [1920, 1080]]) {
                    video[`${codec}@${height}`] = await yes(() => VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 4e6, framerate: 30 }));
                }
            }
            const opus = await yes(() => AudioEncoder.isConfigSupported({
                codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000,
            }));
            const aac: Record<string, boolean> = {};
            for (const sampleRate of [44100, 48000]) {
                aac[`encode@${sampleRate}`] = await yes(() => AudioEncoder.isConfigSupported({
                    codec: 'mp4a.40.2', sampleRate, numberOfChannels: 2, bitrate: 128000,
                }));
            }
            aac.decode = await yes(() => AudioDecoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 44100, numberOfChannels: 2 }));
            const h264Decode = await yes(() => VideoDecoder.isConfigSupported({ codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080 }));
            const recorder: Record<string, boolean> = {};
            // The formats the real-time export asks for (src/runtime/recorder.ts), and the two it asked for before KD63.
            for (const t of [
                'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1',
                'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8',
                'video/webm', 'video/mp4',
            ]) {
                recorder[t] = MediaRecorder.isTypeSupported(t);
            }
            const canvas = document.createElement('canvas');
            return {
                secure: window.isSecureContext,
                video, opus, aac, h264Decode, recorder,
                captureStream: typeof canvas.captureStream === 'function',
            };
        });
        testInfo.annotations.push({ type: 'codecs', description: JSON.stringify(support) });
        expect(support).toEqual({
            secure: true,
            video: {
                'vp09.00.10.08@720': true, 'vp09.00.10.08@1080': true,
                'vp8@720': true, 'vp8@1080': true,
                'avc1.640028@720': true, 'avc1.640028@1080': true,
                'avc1.4d0028@720': true, 'avc1.4d0028@1080': true,
                'avc1.42e028@720': true, 'avc1.42e028@1080': true,
            },
            opus: true,
            aac: { 'encode@44100': false, 'encode@48000': false, decode: true },
            h264Decode: true,
            recorder: {
                'video/mp4;codecs=avc1,mp4a.40.2': false, 'video/mp4;codecs=avc1': true,
                'video/webm;codecs=vp9,opus': true, 'video/webm;codecs=vp8,opus': true,
                'video/webm;codecs=vp9': true, 'video/webm;codecs=vp8': true,
                'video/webm': true, 'video/mp4': true,
            },
            captureStream: true,
        });
    });

    test('pins the default AudioContext to 44.1 kHz; OfflineAudioContext renders at 48 kHz', async ({ page }) => {
        await page.goto(APP_PATH);
        const audio = await page.evaluate(async () => {
            const ctx = new AudioContext();
            const rate = ctx.sampleRate;
            const explicit = new AudioContext({ sampleRate: 48000 });
            const explicitRate = explicit.sampleRate;
            await ctx.close();
            await explicit.close();
            const off = new OfflineAudioContext(1, 4800, 48000);
            const osc = off.createOscillator();
            osc.connect(off.destination);
            osc.start(0);
            const buf = await off.startRendering();
            return { rate, explicitRate, offlineRate: buf.sampleRate, offlineLength: buf.length };
        });
        expect(audio).toEqual({ rate: 44100, explicitRate: 48000, offlineRate: 48000, offlineLength: 4800 });
    });
});
