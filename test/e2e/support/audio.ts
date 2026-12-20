// The audio settings of a board made from cards live on the Result view: the Audio button below Style opens a panel, and a change
// there makes the audio and the timing again in place. These helpers drive that panel as a person does.

import type { Page } from '@playwright/test';
import { hook } from './app';
import { expect } from './test';

/** Open the Audio panel if it is shut. */
export async function openAudio(page: Page): Promise<void> {
    await expect(page.locator('#btn-toggle-audio')).toBeVisible();
    if (!(await page.locator('#audio-settings-details').evaluate((el: HTMLDetailsElement) => el.open))) await page.locator('#btn-toggle-audio').click();
    await expect(page.locator('#audio-settings-details')).toBeVisible();
}

/**
 * Change the audio and wait until it has been made again. Any of: tempo, sound (an instrument or a pitched sound), countIn
 * (beats), beat (the steady beat on or off), key (bells and hand signs: the MIDI note do sounds on).
 */
export async function setAudio(page: Page, o: { tempo?: number; sound?: string; countIn?: number; beat?: boolean; key?: number }): Promise<void> {
    await openAudio(page);
    await page.locator('#audio-status').evaluate((el) => { el.textContent = ''; });
    if (o.tempo !== undefined) await page.locator('#audio-tempo').fill(String(o.tempo));
    if (o.sound !== undefined) await page.locator('#audio-sound').selectOption(o.sound);
    if (o.countIn !== undefined) await page.locator('#audio-countin').selectOption(String(o.countIn));
    if (o.beat !== undefined) await page.locator('#audio-beat').setChecked(o.beat);
    if (o.key !== undefined) await page.locator('#audio-key').selectOption(String(o.key));
    await expect(page.locator('#audio-status')).toHaveText('The audio is ready.', { timeout: 30_000 });
}

/**
 * Hold each song the page decodes, from now until `stop`, until it is let go: a project's song is decoded as the project
 * opens, so this holds a project chosen, or a video being made again, part of the way through opening. `held(n)` waits
 * until n songs are held; `release(n)` lets the nth go on; `stop` lets every one go on and holds no more.
 */
export async function holdDecodes(page: Page): Promise<{ held(n: number): Promise<void>; release(n: number): Promise<void>; stop(): Promise<void> }> {
    await page.evaluate(() => {
        const w = window as any;
        w.__decode ??= BaseAudioContext.prototype.decodeAudioData;
        w.__held = [];
        (BaseAudioContext.prototype as any).decodeAudioData = async function (this: BaseAudioContext, ...args: unknown[]) {
            await new Promise<void>((resolve) => { w.__held.push(resolve); });
            return w.__decode.apply(this, args);
        };
    });
    return {
        held: async (n) => { await page.waitForFunction((count) => (window as any).__held.length >= count, n); },
        release: async (n) => { await page.evaluate((nth) => (window as any).__held[nth - 1](), n); },
        stop: async () => {
            await page.evaluate(() => {
                const w = window as any;
                BaseAudioContext.prototype.decodeAudioData = w.__decode;
                for (const go of w.__held) go();
            });
        },
    };
}

/** The MIDI note that sounds strongest in the made board's full song between two times (the Goertzel algorithm, notes 52 to 81). */
export async function loudestNote(page: Page, from: number, to: number): Promise<number> {
    const got = await hook(page, 'fullSongSamples', from, to);
    expect(got, 'the full song').not.toBeNull();
    const { rate, samples } = got!;
    const strength = (hz: number) => {
        const coeff = 2 * Math.cos((2 * Math.PI * hz) / rate);
        let s1 = 0, s2 = 0;
        for (const v of samples) { const s = v + coeff * s1 - s2; s2 = s1; s1 = s; }
        return s1 * s1 + s2 * s2 - coeff * s1 * s2;
    };
    let best = 0, most = -1;
    for (let midi = 52; midi <= 81; midi++) { const v = strength(440 * 2 ** ((midi - 69) / 12)); if (v > most) { most = v; best = midi; } }
    return best;
}
