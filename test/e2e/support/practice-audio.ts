// The sound a practice view gives the browser to play, read back by its tests: Practise the rhythm
// (rhythm-practice.spec.ts) and Practise the pitch (pitch-practice.spec.ts). The page's own audio runs as it does for a
// person; what is watched is the samples handed to the audio node and when it starts and stops.

import type { Page } from '@playwright/test';
import { expect, test } from './test';

// Observe the sample data submitted to the actual audio node and its lifecycle.
// The native start/stop still run; no clock, scheduler or audio is stubbed.
export async function observeAudio(page: Page) {
    await page.addInitScript(() => {
        const proto = AudioBufferSourceNode.prototype;
        const start = proto.start;
        const stop = proto.stop;
        const live = new Set<AudioBufferSourceNode>();
        const tape = { active: 0, max: 0, starts: [] as { rate: number; samples: Float32Array; heardAt: number }[], stops: 0 };
        Object.assign(window, { practiceAudio: tape });
        const remove = (node: AudioBufferSourceNode) => { live.delete(node); tape.active = live.size; };
        proto.start = function (...args) {
            start.apply(this, args);
            if (!this.buffer) return;
            // When its first sample is heard, on the page's clock: the time it starts at, from the audio clock's time now,
            // after the delay the browser reports for its output.
            const context = this.context as AudioContext;
            const wait = Math.max(0, (args[0] ?? 0) - context.currentTime) + (context.outputLatency || 0) + (context.baseLatency || 0);
            tape.starts.push({ rate: this.buffer.sampleRate, samples: this.buffer.getChannelData(0).slice(), heardAt: performance.now() + wait * 1000 });
            live.add(this);
            tape.active = live.size;
            tape.max = Math.max(tape.max, tape.active);
            this.addEventListener('ended', () => remove(this), { once: true });
        };
        proto.stop = function (...args) { stop.apply(this, args); remove(this); tape.stops++; };
    });
}
export const tape = (page: Page) => page.evaluate(() => {
    const state = (window as any).practiceAudio;
    return { active: state.active, max: state.max, starts: state.starts.length, stops: state.stops };
});

/**
 * Whether the practice's sound plays, read once its first beat is lit: by then the Player, which waits up to a second
 * for the browser's sound to wake, has started it or gone on without it. In Chromium it must play. Firefox on CI keeps
 * every AudioContext suspended (the export tests found it on 18 December 2026, KD65), and the Player then lights the
 * beats in time without sound, as it does for Rhythm. That is taken only outside Chromium, and only where an
 * AudioContext of the test's own, asked to run, stays suspended too, so a page that failed to start a sound the browser
 * could play is not taken for a browser that cannot play one. The report then says the sound went unchecked.
 */
export async function soundPlays(page: Page, browserName: string): Promise<boolean> {
    const { active, starts } = await tape(page);
    if (starts > 0) {
        expect(active, 'one sound at a time').toBe(1);
        return true;
    }
    expect(browserName, 'Chromium plays the sound').not.toBe('chromium');
    const own = await page.evaluate(async () => {
        const context = new AudioContext();
        await Promise.race([context.resume().catch(() => {}), new Promise((done) => setTimeout(done, 2000))]);
        const state = context.state;
        void context.close().catch(() => {});
        return state;
    });
    expect(own, "this browser's own sound will not start here either").toBe('suspended');
    test.info().annotations.push({ type: 'no sound', description: `${browserName}: an AudioContext stays suspended here, so the practice was checked without its sound` });
    return false;
}

/** The samples given to the audio node for its `index`th sound, exactly (sent across as their bytes). */
export async function heard(page: Page, index: number): Promise<{ rate: number; samples: Float32Array }> {
    const { rate, data } = await page.evaluate((i) => {
        const { rate, samples } = (window as any).practiceAudio.starts[i] as { rate: number; samples: Float32Array };
        const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
        let text = '';
        for (let k = 0; k < bytes.length; k += 0x8000) text += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
        return { rate, data: btoa(text) };
    }, index);
    return { rate, samples: new Float32Array(new Uint8Array(Buffer.from(data, 'base64')).buffer) };
}
