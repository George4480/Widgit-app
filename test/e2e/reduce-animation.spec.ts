// Reduce animation (the owner's name for calm motion, 18 December): one setting for this device, shared by Resources and
// See Song, with a choice of its own in each video. With it on, nothing in a video grows, slides, fades or glides: a
// frame changes only at a tile change, a count-in beat or a duration-fill step (plan criterion 1a.8).
//
// How the stillness is proved: every frame of a video, a thirtieth of a second apart, is drawn through the test hook,
// which returns a fingerprint of its pixels and the notes the frame drew (which tiles, which count-in numbers, which
// duration-fill steps, a title card). Under Reduce animation two frames in a row with the same notes must be the same
// picture. With it off the same check finds the beat pulse moving, so the check can see motion.

import type { Page } from '@playwright/test';
import { captureDownload, hook, saveProject } from './support/app';
import { buildProject } from './support/project';
import { expect, test } from './support/test';

const FPS = 30;
const MODES = ['conveyor', 'sheet', 'spotlight', 'phraseLine', 'nowNext', 'vertical'] as const;

/** Frames that changed although nothing they draw did, and how often count-ins and fills changed. */
interface Stillness { frames: number; moved: string[]; fastest: number }

/** Every frame from 0 to `seconds`, drawn and compared with the one before it. */
async function stillness(page: Page, seconds: number, label: string): Promise<Stillness> {
    const times = Array.from({ length: Math.ceil(seconds * FPS) }, (_, i) => i / FPS);
    const frames: { print: string; notes: string }[] = [];
    for (let i = 0; i < times.length; i += 150) frames.push(...await hook(page, 'frameFingerprints', times.slice(i, i + 150)));
    const moved: string[] = [];
    // When each count-in number or fill step first shows, by its voice or tile: they may change at most three times a second.
    const changesAt = new Map<string, number[]>();
    for (let i = 1; i < frames.length; i++) {
        if (frames[i].notes === frames[i - 1].notes && frames[i].print !== frames[i - 1].print) moved.push(`${label} ${times[i].toFixed(3)} s: ${frames[i].notes}`);
        const before = new Set(frames[i - 1].notes.split('|'));
        for (const n of frames[i].notes.split('|')) {
            const m = /^(count \d+|fill \d+) /.exec(n);
            if (m && !before.has(n)) changesAt.set(m[1], [...(changesAt.get(m[1]) ?? []), times[i]]);
        }
    }
    let fastest = 0;
    for (const at of changesAt.values()) for (let i = 0; i < at.length; i++) fastest = Math.max(fastest, at.filter((t) => t >= at[i] && t < at[i] + 1 - 1e-9).length);
    return { frames: frames.length, moved, fastest };
}

/** The project's style, changed in place (the frames are drawn from it; the controls are tested elsewhere). */
const style = (page: Page, change: Record<string, unknown>) => page.evaluate((c) => Object.assign((window as any).__seesong.styleConfig, c), change);
const lastEnd = async (page: Page) => Math.max(...(await hook(page, 'getTimings')).map((t: { end: number }) => t.end));

test.describe('Reduce animation @reduce-animation', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('one setting for this device: Resources\' switch and See Song\'s button are the same, and an old "Calm motion" is carried over', { tag: '@C15' }, async ({ page }) => {
        const motion = page.locator('#btn-toggle-reduced-motion');
        const seeSong = async () => { await page.goto('/resource-creator/'); await page.waitForFunction(() => !!(window as any).__seesongTest); };
        const resourcesSwitch = async () => {
            await page.goto('/resources/#pitch');
            await page.getByRole('button', { name: 'Teaching settings' }).click();
            return page.getByRole('dialog', { name: 'Teaching settings' }).getByRole('checkbox', { name: /^Reduce animation/ });
        };
        // A teacher who chose "Calm motion" in Resources before: See Song, opened first, carries it over.
        await page.goto('/resources/');
        await page.evaluate(() => { localStorage.clear(); localStorage.setItem('seesong.exercise.settings', JSON.stringify({ calm: true, light: false })); });
        await seeSong();
        await expect(motion).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('body')).toHaveClass(/\breduced-motion\b/);
        expect(await page.evaluate(() => localStorage.getItem('seesong.reduceAnimation'))).toBe('on');
        // Turned off in See Song: off in Resources too.
        await motion.click();
        await expect(motion).toHaveAttribute('aria-pressed', 'false');
        const resources = await resourcesSwitch();
        await expect(resources).not.toBeChecked();
        expect(await page.evaluate(() => document.documentElement.hasAttribute('data-calm'))).toBe(false);
        // Turned on in Resources: on in See Song.
        await resources.check();
        await page.getByRole('dialog', { name: 'Teaching settings' }).getByRole('button', { name: 'Done' }).click();
        await seeSong();
        await expect(motion).toHaveAttribute('aria-pressed', 'true');
        // The old record's "calm" is never read again: the choice made here stands.
        await page.evaluate(() => localStorage.setItem('seesong.exercise.settings', JSON.stringify({ calm: false })));
        await seeSong();
        await expect(motion).toHaveAttribute('aria-pressed', 'true');
    });

    test('a video can have its own: reduced or full whatever the device says, or as the device is set; it is saved only when chosen', { tag: '@C10' }, async ({ page }) => {
        await buildProject(page, 'basic');
        // Through its checkbox: a change in the Style panel reads every control again.
        await page.locator('#style-beat-pulse').check();
        await expect.poll(async () => (await hook(page, 'getStyle')).beatPulse).toBe(true);
        const first = (await hook(page, 'getTimings'))[0].start;
        // The beat pulse pops and hops in the first 0.3 s of a tile: two frames in it differ unless animation is reduced.
        const still = async () => (await hook(page, 'frameAtSize', first + 0.02, 360)) === (await hook(page, 'frameAtSize', first + 0.1, 360));
        const choice = page.locator('#style-reduce-animation');
        await expect(choice).toHaveValue('device');
        expect(await choice.locator('option').allTextContents()).toEqual(['As this device is set', 'Reduced', 'Full']);
        expect(await still(), 'the device does not ask for less: it moves').toBe(false);
        await choice.selectOption('on');
        expect((await hook(page, 'getStyle')).reduceAnimation).toBe('on');
        expect(await still(), 'Reduced, on a device that does not ask for it').toBe(true);
        expect((await saveProject(page)).json.styleConfig.reduceAnimation, 'saved with the video').toBe('on');
        await page.locator('#btn-toggle-reduced-motion').click();          // the device: reduce
        await choice.selectOption('off');
        expect(await still(), 'Full, on a device set to reduce').toBe(false);
        await choice.selectOption('device');
        expect(await still(), 'as the device is set (reduce)').toBe(true);
        expect((await hook(page, 'getStyle')), 'not kept when it follows the device').not.toHaveProperty('reduceAnimation');
        expect((await saveProject(page)).json.styleConfig, 'so a project that never chooses saves as it always did').not.toHaveProperty('reduceAnimation');
    });

    test('an export decides once, at its start, and the preview follows the settings again after it', { tag: '@C11' }, async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'micro');
        const ui = () => hook(page, 'getUi');
        expect((await ui()).reduceFixed).toBeNull();
        // A real-time export takes as long as the song: the device's own setting changes while it runs.
        await hook(page, 'forceExportPath', 'realtime');
        const download = captureDownload(page, () => page.locator('#download-full-mix').click(), 120_000);
        await expect.poll(async () => (await ui()).exporting).toBe(true);
        expect((await ui()).reduceFixed, 'decided at the start: this device does not ask for less').toBe(false);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        expect((await ui()).reduceFixed, 'the whole video stays as it began').toBe(false);
        await download;
        await expect(page.locator('#rendering-overlay')).toBeHidden();
        expect((await ui()).reduceFixed, 'after it, the preview follows the settings again').toBeNull();
    });

    test('with it on, in every mode, a frame changes only with a tile, a count-in beat or a fill step (1a.8)', { tag: '@slow' }, async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'basic');
        await page.evaluate(() => { (window as any).__seesong.songTitle = 'Basic'; });
        await style(page, { beatPulse: true, durationFill: true, activeCard: true, reduceAnimation: 'on' });
        const seconds = (await lastEnd(page)) + 1.5;
        for (const mode of MODES) {
            await style(page, { presentationMode: mode, sheetMode: mode === 'sheet' });
            const s = await stillness(page, seconds, mode);
            expect(s.moved, `${mode}: frames that moved with nothing changing`).toEqual([]);
            expect(s.fastest, `${mode}: count-ins and fill steps, at most three changes a second`).toBeLessThanOrEqual(3);
        }
        // The same check sees motion when there is motion: with it off the beat pulse pops and hops, and the fill rises.
        await style(page, { presentationMode: 'conveyor', sheetMode: false, reduceAnimation: 'off' });
        expect((await stillness(page, seconds, 'conveyor, off')).moved.length, 'the check finds the beat pulse moving').toBeGreaterThan(10);
    });

    for (const project of ['round', 'canon'] as const) {
        test(`${project}: with it on, the voices change only with their tiles and the count-in numbers hold still (1a.8)`, { tag: '@slow' }, async ({ page }) => {
            test.setTimeout(240_000);
            await buildProject(page, project);
            await style(page, { reduceAnimation: 'on' });
            const seconds = project === 'canon'
                ? await page.evaluate(() => { const p = (window as any).__canonProbe; return Math.max(p.leadEnd(), ...[1, 2].map((v) => p.voiceEnd(v))) + 1.5; })
                : (await lastEnd(page)) * 3 + 1.5;
            const s = await stillness(page, seconds, project);
            expect(s.moved, 'frames that moved with nothing changing').toEqual([]);
            expect(s.fastest, 'count-in numbers, at most three changes a second').toBeLessThanOrEqual(3);
            await style(page, { reduceAnimation: 'off' });
            expect((await stillness(page, seconds, `${project}, off`)).moved.length, 'with it off the count-in numbers pop and fade').toBeGreaterThan(10);
        });
    }

    test('a count-in faster than three beats a second counts every other beat (1a.8)', { tag: '@slow' }, async ({ page }) => {
        test.setTimeout(240_000);
        await buildProject(page, 'round');
        // No loop marked: the voices come in every 1.5 s, and eight beats are counted in that, more than five a second.
        await page.evaluate(() => { (window as any).__seesong.round = { start: -1, end: -1 }; });
        await style(page, { reduceAnimation: 'on', roundGap: 1.5, roundCountInBeats: 8 });
        const s = await stillness(page, 12, 'fast count-in');
        expect(s.moved).toEqual([]);
        expect(s.fastest, 'every other beat: under three changes a second').toBeLessThanOrEqual(3);
        expect(s.fastest, 'but it still counts').toBeGreaterThanOrEqual(2);
    });
});
