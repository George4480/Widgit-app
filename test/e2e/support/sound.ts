// The sound of an exported video, read back as a player would hear it, and the loudness of a generated track by the
// quarter second, by which a test tells which seconds of it a listening loop is playing.

import type { Page } from '@playwright/test';
import { fixture, rms } from '../../unit/align-songs';

/** The loudness of each quarter second of a fixture track from `from` seconds: four seconds of it, unless `quarters` says more. */
export function quarterLevels(name: string, from: number, quarters = 16): number[] {
    const { sampleRate, channels } = fixture(name);
    const block = sampleRate / 4;
    return Array.from({ length: quarters }, (_, i) => rms(channels[0].subarray(Math.round(from * sampleRate + i * block), Math.round(from * sampleRate + (i + 1) * block))));
}

/** How far two runs of levels are apart: the largest difference, as a share of what was wanted. */
export const near = (got: number[], want: number[]): number => Math.max(...want.map((w, i) => Math.abs((got[i] ?? 0) - w) / w));

/**
 * `seconds` of a file's sound from each of `from`, as one channel, decoded by the page at `rate`: an exported video's
 * as a player hears it, or a track's as the app is given it (a browser's own reading of a 16-bit file is not quite a
 * division by 32,768, so a test that works out what a mix should be starts from the browser's samples, not the file's).
 */
export async function soundOf(page: Page, video: Buffer, from: number[], seconds = 3, rate = 48000): Promise<Float32Array[]> {
    const url = `/__sound__/${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await page.route(`**${url}`, (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: video }));
    try {
        const parts = await page.evaluate(async ({ url, from, seconds, rate }) => {
            const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await (await fetch(url)).arrayBuffer());
            return from.map((at) => {
                const start = Math.round(at * audio.sampleRate), count = Math.round(seconds * audio.sampleRate);
                const mix = new Float32Array(count);
                for (let c = 0; c < audio.numberOfChannels; c++) {
                    const d = audio.getChannelData(c);
                    for (let i = 0; i < count; i++) mix[i] += (d[start + i] ?? 0) / audio.numberOfChannels;
                }
                const bytes = new Uint8Array(mix.buffer);
                let text = '';
                for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                return btoa(text);
            });
        }, { url, from, seconds, rate });
        return parts.map((p) => new Float32Array(new Uint8Array(Buffer.from(p, 'base64')).buffer));
    } finally {
        await page.unroute(`**${url}`);
    }
}
