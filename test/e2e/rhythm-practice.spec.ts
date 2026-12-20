import type { Page } from '@playwright/test';
import { click, mixHits, SAMPLE_RATE } from '../../src/audio/synth';
import { hook } from './support/app';
import { setAudio } from './support/audio';
import { expect, test } from './support/test';

const trigger = (page: Page) => page.getByRole('button', { name: 'Practise the rhythm' });
const view = (page: Page) => page.getByRole('dialog', { name: 'Practise the rhythm' });
const key = (page: Page, name: string) => page.locator('#stave-keys').getByRole('button', { name, exact: true });
const source = async (page: Page) => (await hook(page, 'getSources')).origin.resources;

async function open(page: Page) {
    await page.goto('/resource-creator-notation/');
    await expect(trigger(page)).toBeVisible();
}

// Observe the sample data submitted to the actual audio node and its lifecycle.
// The native start/stop still run; no clock, scheduler or audio is stubbed.
async function observeAudio(page: Page) {
    await page.addInitScript(() => {
        const proto = AudioBufferSourceNode.prototype;
        const start = proto.start;
        const stop = proto.stop;
        const live = new Set<AudioBufferSourceNode>();
        const tape = { active: 0, max: 0, starts: [] as { rate: number; samples: Float32Array }[], stops: 0 };
        Object.assign(window, { practiceAudio: tape });
        const remove = (node: AudioBufferSourceNode) => { live.delete(node); tape.active = live.size; };
        proto.start = function (...args) {
            start.apply(this, args);
            if (!this.buffer) return;
            tape.starts.push({ rate: this.buffer.sampleRate, samples: this.buffer.getChannelData(0).slice() });
            live.add(this);
            tape.active = live.size;
            tape.max = Math.max(tape.max, tape.active);
            this.addEventListener('ended', () => remove(this), { once: true });
        };
        proto.stop = function (...args) { stop.apply(this, args); remove(this); tape.stops++; };
    });
}
const tape = (page: Page) => page.evaluate(() => {
    const state = (window as any).practiceAudio;
    return { active: state.active, max: state.max, starts: state.starts.length, stops: state.stops };
});

async function expectTrack(page: Page, index: number, bpm: number, metre: number, countIn: number, phraseBeats: number, attackBeats: number[], pulse: boolean) {
    const beat = 60 / bpm;
    const fullBeats = countIn + phraseBeats;
    const hitStarts = [...Array(fullBeats).keys()].map((b) => Math.round(b * beat * SAMPLE_RATE));
    const clicks = mixHits(hitStarts.slice(0, pulse ? fullBeats : countIn).map((_, b) => {
        const accent = (b - countIn) % metre === 0;
        return { at: b * beat, voice: click(accent), gain: accent ? 0.4 : 0.3 };
    }), fullBeats * beat + 0.6);
    const audio = await page.evaluate(({ index, hitStarts }) => {
        const { rate, samples } = (window as any).practiceAudio.starts[index];
        return { rate, length: samples.length, windows: hitStarts.map((at) => Array.from(samples.slice(at, at + 1800))) as number[][] };
    }, { index, hitStarts });
    expect(audio.rate).toBe(SAMPLE_RATE);
    expect(audio.length / SAMPLE_RATE).toBeCloseTo(fullBeats * beat + 0.6, 4);
    const attacks: number[] = [];
    audio.windows.forEach((window, b) => {
        const deviation = Math.max(...window.map((sample, i) => Math.abs(sample - clicks[hitStarts[b] + i])));
        if (deviation > 0.01) attacks.push(b - countIn);
        if (!attackBeats.includes(b - countIn)) expect(deviation, `pulse/silence alone on beat ${b}`).toBeLessThan(1e-6);
    });
    expect(attacks).toEqual(attackBeats);
}

test('authored G-major phrase keeps its cross-bar hold, silence, cursor, spelling and undo; A cannot play over B', async ({ page }) => {
    await observeAudio(page);
    await open(page);
    await page.locator('#stave-key').selectOption({ label: 'G' });
    await key(page, 'G').click();
    await page.locator('#stave-hold').selectOption('2');
    await key(page, 'A').click();
    await key(page, 'F sharp').click();
    await page.locator('#stave-hold').selectOption('1');
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.locator('#stave-hold').selectOption('2');
    await key(page, 'G').click();
    const stave = page.locator('#stave-board');
    const before = await source(page);
    expect(before[0].definition.events.map((e: { beats: number }) => e.beats)).toEqual([1, 2, 2, 1, 2]);
    const cursor = await stave.getAttribute('aria-label');
    const originalUrl = page.url();
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(view(page).getByRole('heading', { level: 2 })).toBeFocused();
    await expect(view(page).getByRole('list', { name: 'Bar 1' }).locator('strong')).toHaveText(['Strike', 'Strike', 'Hold', 'Strike']);
    await expect(view(page).getByRole('list', { name: 'Bar 2' }).locator('strong')).toHaveText(['Hold', 'Rest', 'Strike', 'Hold']);
    expect(page.url()).toBe(originalUrl);
    expect((await tape(page)).starts).toBe(0);
    await page.keyboard.press('Control+z');
    expect(await source(page)).toEqual(before);
    await page.keyboard.press('Tab');
    await expect(view(page).getByRole('button', { name: 'Play rhythm' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect.poll(async () => (await tape(page)).active).toBe(1);
    await expectTrack(page, 0, 80, 4, 4, 8, [0, 1, 3, 6], true);
    await expect(view(page).getByRole('list', { name: 'Bar 1' }).locator('[aria-current=step]')).toContainText('Beat 1');
    await page.keyboard.press('Escape');
    await expect(view(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    expect(await tape(page)).toMatchObject({ active: 0, starts: 1, stops: 1 });
    expect(await source(page)).toEqual(before);
    await expect(stave).toHaveAttribute('aria-label', cursor!);
    await page.locator('#btn-global-undo').click();
    await expect(page.locator('#stave-said')).toContainText('Undone');
    await page.locator('#btn-global-redo').click();
    expect(await source(page)).toEqual(before);
    await stave.focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(stave).toHaveAttribute('aria-label', /F sharp.*2 beats/i);

    // New draft B: overwrite the first two beats with a rest, choose 3/4,
    // and set tempo/pulse from the existing video audio controls.
    await page.keyboard.press('Home');
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await page.locator('#stave-hold').selectOption('1');
    await key(page, 'G').click();
    await page.locator('#stave-time').selectOption('3');
    await page.locator('#btn-stave-video').click();
    await expect(page.locator('#result-view')).toBeVisible();
    await setAudio(page, { tempo: 100, beat: false });
    await page.locator('#back-to-sync-from-result').click();
    await trigger(page).click();
    await expect(view(page)).toContainText('3/4 · 100 beats per minute · 3-beat count-in · Pulse off after count-in');
    const parts = await view(page).locator('li[data-kind]').evaluateAll((cells) => cells.map((cell) => (cell as HTMLElement).dataset.kind));
    expect(parts).toEqual(['rest', 'rest', 'strike', 'strike', 'hold', 'rest', 'strike', 'hold']);
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(2);
    await expectTrack(page, 1, 100, 3, 3, 8, [2, 3, 6], false);
    await view(page).getByRole('button', { name: 'Back to Notation' }).click();
    expect(await tape(page)).toEqual({ active: 0, max: 1, starts: 2, stops: 2 });
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.');
    expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 3 });
});

test('a completed phrase does not supply the audio for the next handoff', async ({ page }) => {
    await observeAudio(page);
    await open(page);
    await key(page, 'C').click();
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect(view(page).getByRole('status')).toHaveText('Rhythm finished.');
    expect(await tape(page)).toMatchObject({ active: 0, starts: 1 });
    await view(page).getByRole('button', { name: 'Back to Notation' }).click();
    await page.getByRole('button', { name: 'Rest', exact: true }).click();
    await key(page, 'E').click();
    await trigger(page).click();
    await view(page).getByRole('button', { name: 'Play rhythm' }).click();
    await expect.poll(async () => (await tape(page)).starts).toBe(2);
    await expectTrack(page, 1, 80, 4, 4, 3, [0, 2], true);
    await view(page).getByRole('button', { name: 'Back to Notation' }).click();
    expect(await tape(page)).toMatchObject({ active: 0, max: 1, starts: 2 });
});

test.describe('touch and empty input', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });
    test('empty stave is explained, then a short phrase fits and returns without autoplay', async ({ page }) => {
        await observeAudio(page);
        await open(page);
        await trigger(page).tap();
        await expect(page.locator('#stave-said')).toHaveText('Write a note on the stave first.');
        await expect(view(page)).toHaveCount(0);
        await page.getByRole('button', { name: 'Rest', exact: true }).tap();
        await trigger(page).tap();
        await expect(view(page)).toHaveCount(0);
        await key(page, 'G').tap();
        await trigger(page).tap();
        await expect(view(page).locator('strong')).toHaveText(['Rest', 'Strike']);
        expect(await view(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        expect((await tape(page)).starts).toBe(0);
        await view(page).getByRole('button', { name: 'Back to Notation' }).tap();
        await expect(trigger(page)).toBeFocused();
    });
});
