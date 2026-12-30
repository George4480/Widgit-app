// Rhythm's tapping activities on the Resources page: Keep the beat, Tap the rhythm and Echo it back, the long notes and
// the rest in the levels, and the tap-timing check. How taps are matched to sounds is tested without a browser in
// test/unit/exercises.test.ts; here the page is driven as a pupil drives it, with taps injected at known times through
// the test hook (real taps are timed by the machine running the test, which a test cannot hold steady), and one test
// with real presses of the pad.

import type { Page } from '@playwright/test';
import { levelsOf } from '../../src/exercises/model';
import { soundsOf } from '../../src/exercises/rhythm-time';
import { expect, test } from './support/test';

type Round = { sequence: string[]; index: number; replays: number; answered: boolean; points: number; results: { right: boolean; replays: number; points: number }[] };
const round = (page: Page) => page.evaluate(() => (window as any).__seesongTest.exercises.round() as Round | null);
const tap = (page: Page, taps: { at: number; up?: number }[]) => page.evaluate((t) => (window as any).__seesongTest.exercises.tap(t), taps);
const take = (page: Page) => page.evaluate(() => (window as any).__seesongTest.exercises.take() as { taps: number; collecting: boolean } | null);

async function open(page: Page, hash: string, seed = 42): Promise<void> {
    await page.goto('about:blank');
    await page.goto(`/resources/${hash}`);
    await page.waitForFunction(() => !!(window as any).__seesongTest?.exercises);
    await page.evaluate((s) => (window as any).__seesongTest.exercises.seed(s), seed);
    await expect(page.locator('h1')).toBeVisible();
}
async function enter(page: Page, kind: string, look: string, level: number, seed = 42): Promise<void> {
    await open(page, `#rhythm/${kind}/${look}`, seed);
    await page.locator(`.levels [data-level="${level}"]`).click();
    await expect(page.locator('.progress .round')).toHaveText('Round 1 of 4');
}
/**
 * Start recording what the status line says, once each in turn: a count-in's number with its colour and its lit dot's,
 * or the line's text; and the line's height each time, which must not change (nothing below may move). Returns a reader
 * of the record.
 */
async function watchStatus(page: Page): Promise<() => Promise<string[]>> {
    // A lit dot takes 0.08 s to change colour; with reduced motion it changes at once, so the colour read is the one it takes.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => {
        const seen: string[] = [];
        const heights = new Set<number>();
        (window as any).__statusSeen = seen;
        (window as any).__statusHeights = heights;
        const status = document.querySelector('.status')!;
        new MutationObserver(() => {
            heights.add(Math.round(status.getBoundingClientRect().height * 100) / 100);
            const n = status.querySelector('.count');
            const dot = document.querySelector('.beats li.lit');
            const said = n ? `${n.textContent} in ${getComputedStyle(n).color}, its dot ${dot ? getComputedStyle(dot).backgroundColor : 'unlit'}` : status.textContent ?? '';
            if (seen[seen.length - 1] !== said) seen.push(said);
        }).observe(status, { childList: true, subtree: true, characterData: true });
    });
    return () => page.evaluate(() => [...(window as any).__statusSeen] as string[]);
}
/** The heights the status line has had since watchStatus began: one, if nothing below it moved. */
const statusHeights = (page: Page) => page.evaluate(() => [...(window as any).__statusHeights] as number[]);
/** The count-in's numbers as watchStatus records them: 1 yellow (--warn), 2 orange (--amber), each with its dot. */
const ONE = '1 in rgb(244, 220, 60), its dot rgb(244, 220, 60)';
const TWO = '2 in rgb(255, 165, 61), its dot rgb(255, 165, 61)';

/** Taps on every sound of a pattern, on time, holding each long note to its end. */
const onTime = (cards: string[]) => soundsOf(cards).sounds.map((s) => ({ at: s.at, ...(s.held ? { up: s.at + s.length - 0.1 } : {}) }));

test.describe('rhythm: tapping activities @resources', () => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('Rhythm offers five activities, keeping the beat first; Keep the beat has no cards to choose and four levels', async ({ page }) => {
        await open(page, '#rhythm');
        await expect(page.locator('.kinds .door .word')).toHaveText(['Keep the beat', 'Tap the rhythm', 'Echo it back', 'Aural perception', 'Rhythmic dictation']);
        await page.locator('.kinds [data-kind="pulse"]').click();
        await expect(page).toHaveURL(/#rhythm\/pulse\/beat$/);
        await expect(page.locator('.looks')).toHaveCount(0);
        await expect(page.locator('.levels .level .desc')).toHaveText(levelsOf('rhythm', 'pulse', 'beat').map((l) => l.about));
    });

    test('Keep the beat: a count-in, then the beats light in time; every beat on time is right; Try again makes it prompted @smoke', async ({ page }) => {
        await enter(page, 'pulse', 'beat', 1);
        await expect(page.locator('.lamp')).toHaveCount(8);
        await page.locator('button.play').click();
        await expect(page.locator('.pad')).toBeFocused();
        await expect(page.locator('.beats li.lit')).toHaveCount(1, { timeout: 5_000 });          // the count-in
        await expect(page.locator('.lamp.lit')).toHaveCount(1, { timeout: 8_000 });             // then each beat lights
        await tap(page, Array.from({ length: 8 }, (_, b) => ({ at: b + 0.05 })));
        await expect(page.locator('.status')).toHaveText('Yes! 8 of 8 on time · +800');
        await expect(page.locator('.lamp.on-time')).toHaveCount(8);
        await expect(page.locator('.lamp').first()).toHaveAttribute('aria-label', 'Beat 1: on time');
        await expect(page.locator('.beats li.lit, .lamp.lit')).toHaveCount(0);                  // the lights are off once it is judged
        await expect(page.locator('button.next')).toBeFocused();

        // Round two starts at once; a poor take, then Try again: right, but prompted.
        await page.locator('button.next').click();
        await expect.poll(async () => (await take(page))?.collecting).toBe(true);
        await tap(page, [{ at: 0 }, { at: 1 }, { at: 2 }]);
        await expect(page.locator('.status')).toContainText('5 missed');
        await page.locator('button.again').click();
        await tap(page, Array.from({ length: 8 }, (_, b) => ({ at: b })));
        const r = (await round(page))!;
        expect(r.results.map((x) => [x.right, x.replays])).toEqual([[true, 0], [true, 1]]);
    });

    test('Keep the beat: a level that gives a light gives it with "Light each card as it sounds" turned off too: that setting is for cards, and the light is the help the level is named for', async ({ page }) => {
        await page.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('seesong.exercise.settings', JSON.stringify({ light: false })); });
        await enter(page, 'pulse', 'beat', 2);                                                  // with the light only
        await page.locator('button.play').click();
        await expect(page.locator('.lamp.lit')).toHaveCount(1, { timeout: 8_000 });
        // Cards are left as they are: heard to the end, none was lit.
        await enter(page, 'tap', 'characters', 1);
        await page.evaluate(() => {
            const lit: string[] = [];
            Object.assign(window, { cardsLit: lit });
            new MutationObserver((all) => { for (const { target } of all) if ((target as Element).matches('.slot.lit')) lit.push((target as Element).getAttribute('aria-label')!); }).observe(document.querySelector('.slots')!, { subtree: true, attributes: true, attributeFilter: ['class'] });
        });
        await page.locator('button.play').click();
        await expect(page.locator('.status')).toHaveText('Your turn: tap it', { timeout: 15_000 });
        expect(await page.evaluate(() => (window as any).cardsLit)).toEqual([]);
    });

    test('Keep the beat: within a tenth of a beat is green and full points; further off is amber, early or late, for half; extra taps cost', async ({ page }) => {
        await enter(page, 'pulse', 'beat', 4);
        await page.locator('button.play').click();
        await tap(page, [{ at: -0.25 }, { at: 1.08 }, { at: 2.2 }, { at: 3 }, { at: 3.5 }, { at: 4 }, { at: 5 }, { at: 6 }, { at: 7 }]);
        await expect(page.locator('.lamp').nth(0)).toHaveClass(/\bearly\b/);
        await expect(page.locator('.lamp').nth(1)).toHaveClass(/\bon-time\b/);                  // 92% accurate: still on the beat
        await expect(page.locator('.lamp').nth(2)).toHaveClass(/\blate\b/);
        await expect(page.locator('.lamp').nth(1)).toHaveCSS('background-color', 'rgb(95, 224, 180)');   // green
        await expect(page.locator('.lamp').nth(2)).toHaveCSS('background-color', 'rgb(255, 165, 61)');   // amber
        await expect(page.locator('.status')).toHaveText('Yes! 6 of 8 on time · some early, some late · 1 extra tap · +675');
    });

    test('Tap the rhythm: the cards are shown; the rhythm is heard first, then the pupil taps it; a silent beat is not tapped; each card is marked @smoke', async ({ page }) => {
        await enter(page, 'tap', 'characters', 1);
        const r = (await round(page))!;
        await expect(page.locator('.slot img')).toHaveCount(r.sequence.length);
        await expect(page.locator('button.demo')).toHaveCount(0);                               // hearing it is part of every round
        await expect(page.locator('button.play')).toHaveText('Start');
        // What to do, on the start, in two sentences.
        await expect(page.locator('.intro .how')).toHaveText('See the cards and hear the rhythm, then tap it. Hold the long notes.');
        await page.locator('button.play').click();
        await expect(page.locator('.slots')).toBeVisible();                                     // the cards are on the page from the round's first moment
        await expect(page.locator('.status')).toHaveText('Listen…');
        await expect(page.locator('.slot.lit')).toHaveCount(1, { timeout: 8_000 });             // each card lights as it is heard
        await expect(page.locator('.slot img')).toHaveCount(r.sequence.length);                 // and the cards stay shown
        await expect(page.locator('.status')).toHaveText('Your turn: tap it', { timeout: 15_000 });
        const rest = r.sequence.indexOf('shh');
        await tap(page, [...onTime(r.sequence), { at: rest + 0.02 }]);                          // a tap in the silent beat: extra
        await expect(page.locator('.status')).toContainText('1 extra tap');
        await expect(page.locator('.slot').nth(rest).locator('.m')).toHaveCount(0);
        await expect(page.locator('.slot .m.on-time')).toHaveCount(onTime(r.sequence).length);
        // Hearing it first is the activity, not help: right without help.
        const result = (await round(page))!.results[0];
        expect(result).toEqual({ right: true, replays: 0, points: 100 * onTime(r.sequence).length - 25 });
    });

    test('long notes: ta-a is pressed and held; let go too soon and it is marked short', async ({ page }) => {
        await enter(page, 'tap', 'syllables', 1);
        const r = (await round(page))!;
        expect(r.sequence).toContain('ta-a');
        await page.locator('button.play').click();
        const short = soundsOf(r.sequence).sounds.map((s) => ({ at: s.at, ...(s.held ? { up: s.at + 0.3 } : {}) }));
        await tap(page, short);
        await expect(page.locator('.slot .m.short')).toHaveCount(r.sequence.filter((c) => c === 'ta-a').length);
        await expect(page.locator('.status')).toContainText(/hold the long notes? longer/);
        await expect(page.locator('.status')).not.toContainText('Yes!');                          // not held: not right yet
        expect((await round(page))!.results[0].right).toBe(false);
        await page.locator('button.again').click();
        await tap(page, onTime(r.sequence));
        await expect(page.locator('.slot .m.short')).toHaveCount(0);
        await expect(page.locator('.status')).toHaveText(/^Yes! (\d+) of \1 on time/);
    });

    // The owner, 18 December 2026: where the count-in is longer than the pattern played after it, it is "knock, knock,
    // 1, 2", the 1 yellow and the 2 orange, then the pattern; a pattern as long as the count-in keeps the clicks. The
    // sounds themselves are test/unit/exercises.test.ts (a woodblock, or the click, on the first beat).
    test('Echo it back, Level 1: a two-beat pattern is counted in with 1 (yellow) and 2 (orange) on the last two beats, then Listen… again', async ({ page }) => {
        await enter(page, 'echo', 'characters', 1);
        expect(soundsOf((await round(page))!.sequence).beats).toBe(2);
        expect(await page.locator('.beats li').evaluateAll((ls) => ls.map((l) => l.className))).toEqual(['', '', 'count-1', 'count-2']);
        const said = await watchStatus(page);
        await page.locator('button.play').click();
        // Each number is seen: a box of its own, not a zero-width one its digit spills out of.
        await expect(page.locator('.status .count-1'), 'the 1 is seen').toBeVisible({ timeout: 5_000 });
        await expect(page.locator('.status .count-2'), 'the 2 is seen').toBeVisible({ timeout: 5_000 });
        await expect(page.locator('.status')).toHaveText('Your turn: tap it back', { timeout: 15_000 });
        expect((await said()).slice(0, 5)).toEqual(['Listen…', ONE, TWO, 'Listen…', 'Your turn: tap it back']);
        expect(await statusHeights(page), 'the status line keeps its height: nothing below it moves').toHaveLength(1);
    });

    test('Echo it back, Level 2: a four-beat pattern keeps its count-in as it was, with no numbers', async ({ page }) => {
        await enter(page, 'echo', 'characters', 2);
        expect(soundsOf((await round(page))!.sequence).beats).toBe(4);
        expect(await page.locator('.beats li').evaluateAll((ls) => ls.map((l) => l.className))).toEqual(['', '', '', '']);
        const said = await watchStatus(page);
        await page.locator('button.play').click();
        await expect(page.locator('.status')).toHaveText('Your turn: tap it back', { timeout: 15_000 });
        expect((await said()).slice(0, 2)).toEqual(['Listen…', 'Your turn: tap it back']);
    });

    test('a rhythm listening round plays two cards: counted in with 1 and 2; heard again after a wrong answer, its message comes back after the count', async ({ page }) => {
        await open(page, '#rhythm/perception/characters');
        await page.locator('.levels [data-level="1"]').click();
        await expect(page.locator('.progress .round')).toHaveText(/^Round 1 of \d+$/);
        const r = (await round(page))!;
        expect(soundsOf(r.sequence).beats).toBe(2);
        const said = await watchStatus(page);
        await page.locator('button.play').click();
        await expect(page.locator('.status')).toHaveText('Which card was the second one?', { timeout: 15_000 });
        expect(await said()).toEqual(['Listen…', ONE, TWO, 'Listen…', 'Which card was the second one?']);
        // A wrong card: the answer is played again, counted in the same way, and the message is put back as it was.
        const wrong = (await page.locator('.choice').evaluateAll((cs) => cs.map((c) => c.getAttribute('data-card')))).find((id) => id !== r.sequence[1])!;
        await page.locator(`.choice[data-card="${wrong}"]`).click();
        await expect(page.locator('.status')).toContainText('Listen to how it goes.');
        const message = (await page.locator('.status').textContent())!;
        await expect.poll(async () => (await said()).slice(-3), { timeout: 15_000 }).toEqual([ONE, TWO, message]);
    });

    test('Echo it back: the rhythm is heard with its cards hidden; the cards are shown once it is tapped back @smoke', async ({ page }) => {
        await enter(page, 'echo', 'characters', 2);
        await expect(page.locator('button.play')).toHaveText('Start');
        await expect(page.locator('.slot img')).toHaveCount(0);
        await page.locator('button.play').click();
        await expect(page.locator('.status')).toHaveText('Your turn: tap it back', { timeout: 15_000 });
        const r = (await round(page))!;
        await tap(page, onTime(r.sequence));
        await expect(page.locator('.slot img')).toHaveCount(r.sequence.length);
        await expect(page.locator('.status')).toHaveText(/^Yes!/);
    });

    test('real presses of the pad are taps: a pointer, and the space bar, each counted once however long it is held @smoke', async ({ page }) => {
        await enter(page, 'pulse', 'beat', 1);
        await page.locator('button.play').click();
        await expect.poll(async () => (await take(page))?.collecting).toBe(true);
        const pad = page.locator('.pad');
        const box = (await pad.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.up();
        await pad.focus();
        await page.keyboard.down('Space');
        await page.keyboard.down('Space');                                                   // a key held down repeats: one tap
        await page.keyboard.up('Space');
        expect((await take(page))!.taps).toBe(2);
    });

    test('the tap-timing check measures the device delay, keeps it, and every tap is timed allowing for it @smoke', async ({ page }) => {
        await open(page, '#rhythm');
        await page.getByRole('button', { name: 'Teaching settings' }).click();
        await expect(page.locator('.tap-check .delay')).toHaveText('Tap delay: not checked');
        // How near is near enough is the owner's rule, said in the settings, not a choice.
        await expect(page.locator('.tap-rule')).toHaveText('Tapping: within a tenth of a beat is on the beat (green, full points); further off is amber, half points.');
        await expect(page.getByRole('radio', { name: /Generous|Standard/ })).toHaveCount(0);
        await page.getByRole('button', { name: 'Check the tap timing' }).click();
        const check = page.getByRole('dialog', { name: 'Check the tap timing' });
        await expect(check).toBeVisible();
        await page.evaluate(() => (window as any).__seesongTest.exercises.checkTiming(120));
        await expect(check.locator('.status')).toHaveText('Taps reach this device 120 ms after the click: that is now allowed for.');
        await check.getByRole('button', { name: 'Done' }).click();
        await expect(page.locator('.tap-check .delay')).toHaveText('Tap delay: 120 ms, allowed for');
        expect(await page.evaluate(() => (window as any).__seesongTest.exercises.settings().tapDelay)).toBe(120);
        await page.getByRole('button', { name: 'Done' }).click();

        // Taps that reach the page 120 ms after each beat are on time; without the check they would be late.
        await page.locator('.kinds [data-kind="pulse"]').click();
        await page.locator('.levels [data-level="1"]').click();
        await page.locator('button.play').click();
        const beatMs = 750;                                                                    // steady: 80 beats a minute
        await page.evaluate((ms) => (window as any).__seesongTest.exercises.tapOnClock(ms), Array.from({ length: 8 }, (_, b) => b * beatMs + 120));
        await expect(page.locator('.lamp.on-time')).toHaveCount(8);
    });

    test('long notes and the rest reach the listening activities: syllables with ta-a and ta-a-a-a, characters with Shh', async ({ page }) => {
        await open(page, '#rhythm/perception/syllables');
        await expect(page.locator('.levels [data-level="4"] .cards img')).toHaveCount(8);
        await expect(page.locator('.levels [data-level="4"] .cards img').last()).toHaveAttribute('src', /ta-a-a-a/);
        await open(page, '#rhythm/dictation/syllables', 9);
        await page.locator('.levels [data-level="4"]').click();
        await page.locator('button.play').click();
        await expect.poll(async () => (await page.evaluate(() => (window as any).__seesongTest.exercises.round()))?.clock, { timeout: 30_000 }).toBe(true);
        const r = (await round(page))!;
        expect(soundsOf(r.sequence).beats).toBe(8);
        for (const id of r.sequence.slice(1)) await page.locator(`.choice[data-card="${id}"]`).click();
        await expect(page.locator('.status')).toHaveText(/^Yes!/);
    });

    for (const size of [{ width: 1280, height: 720 }, { width: 768, height: 1024 }, { width: 390, height: 800 }]) {
        test(`every tapping screen fits without scrolling, ${size.width} x ${size.height}`, async ({ page }) => {
            await page.setViewportSize(size);
            const fits = async (label: string) => {
                const out = await page.evaluate(() => {
                    const w = innerWidth, h = innerHeight;
                    const controls = [...document.querySelectorAll<HTMLElement>('main a, main button, dialog[open] button')].filter((e) => e.checkVisibility());   // not inside a closed drawer, nor hidden
                    return { scrollW: document.documentElement.scrollWidth, w, out: controls.map((e) => { const b = e.getBoundingClientRect(); return { t: e.textContent?.trim().slice(0, 20) || e.className, right: b.right, bottom: b.bottom }; }).filter((b) => b.right > w + 1 || b.bottom > h + 1) };
                });
                expect(out.scrollW, `${label}: no sideways scroll`).toBeLessThanOrEqual(out.w);
                expect(out.out, `${label}: every control in view`).toEqual([]);
            };
            await open(page, '#rhythm'); await fits('rhythm activities');
            for (const [kind, look, level] of [['pulse', 'beat', 4], ['tap', 'syllables', 4], ['tap', 'characters', 4], ['echo', 'characters', 4]] as const) {
                await enter(page, kind, look, level);
                await fits(`${kind} level ${level}`);
                await page.locator('button.play').click();
                const r = (await round(page))!;
                await tap(page, kind === 'pulse' ? [{ at: 0 }] : onTime(r.sequence));
                await fits(`${kind} level ${level}, marked`);
            }
            await open(page, '#rhythm'); await page.getByRole('button', { name: 'Teaching settings' }).click(); await fits('settings');
            // On a phone each group is a drawer, one open at a time: open Tempo to reach the check.
            if (size.width <= 700) {
                await page.locator('details.group summary', { hasText: 'Tempo' }).click();
                await expect(page.locator('details.group[open]')).toHaveCount(1);
                await fits('settings, Tempo open');
            }
            await page.getByRole('button', { name: 'Check the tap timing' }).click(); await fits('tap-timing check');
        });
    }
});
