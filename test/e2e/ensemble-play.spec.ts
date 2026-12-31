// The sound of the piece on show, worked out before Play asks for it (src/ensemble/ahead.ts), and what Play does where it is
// pressed sooner (src/ensemble/page.ts, begin).
//
// How long that work takes is the device's. So that nothing here hangs on it, each turn the page asks for to do some of it
// waits in the page until the test lets it go, and does as many steps of it on any computer.
//
// Done in a real browser on a built copy of the app. Nothing here is heard by a person, and no tablet or phone is used.
import type { Page } from '@playwright/test';
import { expect, test } from './support/test';

const COMPUTER = { width: 1280, height: 800 };
/** Longer than the page takes two presses in one place for one. */
const PAUSE = 700;

/** What was last given to be heard (the page's test hook). */
interface Played { nth: number; from: number; hear: { only: string } | null; beats: { beat: number; at: number }[] }

const api = <T>(page: Page, name: string): Promise<T> => page.evaluate((n) => (window as any).__seesongTest.ensemble[n](), name);
const played = (page: Page) => api<Played | null>(page, 'played');
/** Whether the piece plays, or is about to; whether its sound is there; and whether Play waits for it. */
const stateOf = async (page: Page) => ({ playing: (await api<{ playing: boolean }>(page, 'playing')).playing, ...(await api<{ ready: boolean; coming: boolean }>(page, 'sound')) });
const READY = { playing: false, ready: true, coming: false }, NOT_READY = { playing: false, ready: false, coming: false }, COMING = { playing: true, ready: false, coming: true }, PLAYING = { playing: true, ready: true, coming: false };

const playButton = (page: Page) => page.locator('.ens-play');
const said = (page: Page) => page.locator('#ens-said');
const beatLabel = (page: Page) => page.locator('#ens-beat');
const heads = (page: Page) => page.locator('.ens-head');

/** Every turn asked for from here on waits for the test: the page's idle moments, and what it puts off with no time given. */
const holdTurns = (page: Page) => page.addInitScript(() => {
    const w = window as any, turns: (() => void)[] = w.__turns = [], later = w.setTimeout, now = performance.now;
    // In a turn the clock stands still, but goes on by five thousandths of a second each time it is read, as it is before each step.
    const quick = (run: () => void) => turns.push(() => {
        let at = now.call(performance);
        performance.now = () => (at += 5);
        try { run(); } finally { performance.now = now; }
    });
    w.requestIdleCallback = (run: IdleRequestCallback) => quick(() => run({ didTimeout: false, timeRemaining: () => 50 }));
    w.setTimeout = (run: TimerHandler, ms?: number, ...rest: unknown[]) => (ms === undefined && typeof run === 'function' ? quick(() => run(...rest)) : later(run, ms, ...rest));
});
/**
 * Let go what has been asked for until now: one turn of the work, whatever was asked for before it and is wanted no longer.
 * What there is as soon as it is over: whether Play waits still, and whether its card is filling.
 */
const turn = (page: Page): Promise<{ coming: boolean; filling: boolean }> => page.evaluate(() => {
    const w = window as any;
    for (const run of w.__turns.splice(0) as (() => void)[]) run();
    return { coming: w.__seesongTest.ensemble.sound().coming, filling: document.querySelector('.ens-play')!.classList.contains('coming') };
});
/** Let every turn go, and those they ask for, until no more is asked for. */
const everyTurn = (page: Page): Promise<void> => page.evaluate(() => { const turns = (window as any).__turns as (() => void)[]; while (turns.length > 0) turns.shift()!(); });

/** The song an empty page offers, on show: sixteen bars, the longest work the page gives itself without a file. */
async function song(page: Page): Promise<void> {
    await page.setViewportSize(COMPUTER);
    await page.goto('/ensemble/');
    await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
    await page.getByRole('button', { name: 'Example: see a song for several groups' }).click();
    await expect(heads(page)).toHaveCount(5);
    await api(page, 'ready');
}

/**
 * How much of Play's card is its yellow, from the left, as the card is drawn: read off a picture of it, with its own
 * picture out of the way. Not a number where it is anything but that yellow, and lilac after it.
 */
async function filled(page: Page): Promise<number> {
    const clip = (await playButton(page).locator('.ens-card').boundingBox())!;
    const png = (await page.screenshot({ clip, style: '.ens-play svg { visibility: hidden; }' })).toString('base64');
    return page.evaluate(async (text) => {
        const image = new Image();
        image.src = `data:image/png;base64,${text}`;
        await image.decode();
        const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
        [canvas.width, canvas.height] = [image.width, image.height];
        c.drawImage(image, 0, 0);
        const { data } = c.getImageData(0, image.height >> 1, image.width, 1);
        const near = (i: number, name: string) => {
            const want = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
            return [1, 3, 5].every((at, k) => Math.abs(parseInt(want.slice(at, at + 2), 16) - data[4 * i + k]) < 12);
        };
        const along = Array.from({ length: image.width }, (_, i) => (near(i, '--pt-go') ? 'y' : near(i, '--pt-lav') ? 'l' : '?')).join('');
        // Where one gives way to the other, one place of it can be some of each.
        const is = /^(y*)\??(l*)$/.exec(along);
        return is ? is[1].length / along.length : NaN;
    }, png);
}

test.describe('Ensemble: the sound is worked out before Play @ensemble-play', () => {
    test('the piece begins in the press itself, and nothing is left to be worked out in it @smoke', async ({ page }) => {
        await holdTurns(page);
        await song(page);
        expect(await stateOf(page)).toEqual(NOT_READY);
        await everyTurn(page);
        expect(await stateOf(page)).toEqual(READY);
        // What there is as soon as the press has been answered.
        const after = await playButton(page).evaluate((play: HTMLElement) => {
            play.click();
            const { ensemble } = (window as any).__seesongTest;
            return { nth: ensemble.played()?.nth, says: play.textContent, filling: play.classList.contains('coming'), turns: (window as any).__turns.length };
        });
        expect(after).toEqual({ nth: 1, says: 'Pause', filling: false, turns: 0 });
        expect(await stateOf(page)).toEqual(PLAYING);
        await expect(said(page)).toHaveText('Counting in: 4.');
    });

    test('it is worked out without being asked for, once the piece is on show and again after a change; what is only looked at changes nothing', async ({ page }) => {
        await song(page);
        await expect.poll(() => stateOf(page)).toEqual(READY);
        const tempo = page.getByLabel('Tempo', { exact: true });
        await tempo.fill('90');
        await tempo.press('Enter');
        await expect.poll(() => stateOf(page)).toEqual(READY);
        // (From here on a turn that is asked for would stay asked for.)
        await page.evaluate(() => { const w = window as any; w.__turns = []; w.requestIdleCallback = (run: () => void) => w.__turns.push(run); });
        await page.getByRole('button', { name: 'Next beat' }).click();
        await heads(page).first().getByRole('button').first().click();
        await page.getByRole('button', { name: /^Larger/ }).click();
        expect([await stateOf(page), await page.evaluate(() => (window as any).__turns.length)]).toEqual([READY, 0]);
        await tempo.fill('100');
        await tempo.press('Enter');
        expect([await stateOf(page), await page.evaluate(() => (window as any).__turns.length)]).toEqual([NOT_READY, 1]);
    });
});

test.describe('Ensemble: Play pressed before the sound is ready @ensemble-play', () => {
    for (const colours of ['as the page has them', 'forced'] as const) {
        test(`it says Pause and fills with its yellow as the sound is made, and then the piece plays (colours ${colours})`, async ({ page }) => {
            if (colours === 'forced') await page.emulateMedia({ forcedColors: 'active' });
            await holdTurns(page);
            await song(page);
            // (The pointer stays where it pressed: it gives the card another yellow, which is not to be taken for this.)
            await playButton(page).click();
            await expect(playButton(page)).toHaveText('Pause');
            expect(await stateOf(page)).toEqual(COMING);
            const shares = [await filled(page)];
            for (let i = 0; i < 40; i++) {
                const { coming, filling } = await turn(page);
                expect(filling, 'it fills for as long as it waits, and no longer').toBe(coming);
                if (!coming) break;
                shares.push(await filled(page));
                expect(await played(page), 'nothing is played yet').toBe(null);
                await expect(beatLabel(page)).toHaveText('Before beat 1 of 64');
            }
            expect(shares.length, `the shares: ${shares}`).toBeGreaterThan(4);
            expect(shares[0]).toBe(0);
            for (const [i, share] of shares.entries()) expect(share, `the shares: ${shares}`).toBeGreaterThanOrEqual(shares[i - 1] ?? 0);
            expect(shares.at(-1)!, `the shares: ${shares}`).toBeGreaterThan(0.6);
            expect(await stateOf(page)).toEqual(PLAYING);
            expect(await played(page)).toMatchObject({ nth: 1, from: -1, hear: null });
            await expect(playButton(page)).toHaveText('Pause');
            await expect(playButton(page)).not.toHaveClass(/\bcoming\b/);
            await expect(said(page)).toHaveText('Counting in: 4.');
            await expect(beatLabel(page)).toHaveText(/^Count-in: \d of 4$/);
        });
    }

    test('whoever cannot see it fill is told, where it takes long enough to be wondered at', async ({ page }) => {
        await holdTurns(page);
        await song(page);
        // (Pressed, and a turn done, in one go: how slow the computer is makes no wait of it.)
        const soon = await playButton(page).evaluate((play: HTMLElement) => {
            play.click();
            for (const run of (window as any).__turns.splice(0) as (() => void)[]) run();
            return { filled: Number(play.style.getPropertyValue('--made')), said: document.getElementById('ens-said')!.textContent };
        });
        expect(soon.filled, 'some of it is done').toBeGreaterThan(0);
        expect(soon.said).not.toBe('Getting the sound ready...');
        await page.waitForTimeout(800);
        await turn(page);
        await expect(said(page)).toHaveText('Getting the sound ready...');
        await everyTurn(page);
        await expect(said(page)).toHaveText('Counting in: 4.');
    });

    test('the page\'s audio is asked for in the press, and not once the sound is ready: a browser may give it only to a press', async ({ page }) => {
        await page.addInitScript(() => {
            const w = window as any, Real = w.AudioContext;
            w.__audio = [];
            w.AudioContext = class extends Real { constructor(...args: unknown[]) { super(...args); w.__audio.push({ context: this, press: window.event?.type ?? null }); } };
        });
        await holdTurns(page);
        await song(page);
        const audio = () => page.evaluate(() => ((window as any).__audio as { context: AudioContext; press: string | null }[]).map(({ context, press }) => [context.state, press]));
        expect(await audio()).toEqual([]);
        await playButton(page).click();
        await expect.poll(audio).toEqual([['running', 'click']]);
        expect(await stateOf(page)).toEqual(COMING);
        await everyTurn(page);
        expect(await stateOf(page)).toEqual(PLAYING);
        expect(await audio(), 'and it is the one that the piece is played on').toHaveLength(1);
    });

    test('pressed again, the press is taken back: nothing plays once the sound is ready, and the next press plays at once', async ({ page }) => {
        await holdTurns(page);
        await song(page);
        await playButton(page).click();
        await turn(page);
        await page.waitForTimeout(PAUSE);
        await playButton(page).click();
        await expect(playButton(page)).toHaveText('Play');
        await expect(playButton(page)).not.toHaveClass(/\bcoming\b/);
        await expect(said(page)).toHaveText('Paused: before beat 1 of 64.');
        await everyTurn(page);
        expect(await stateOf(page)).toEqual(READY);
        expect(await played(page)).toBe(null);
        await page.waitForTimeout(PAUSE);
        await playButton(page).click();
        expect(await stateOf(page)).toEqual(PLAYING);
        expect(await played(page)).toMatchObject({ nth: 1 });
    });

    for (const by of ['the mouse', 'a finger'] as const) for (const ready of [true, false]) {
        test(`a double press by ${by} is one press of Play, with the sound ${ready ? 'ready' : 'not ready yet'}`, async ({ browser }) => {
            const context = await browser.newContext({ hasTouch: by === 'a finger' });
            const page = await context.newPage();
            await holdTurns(page);
            await song(page);
            if (ready) await everyTurn(page);
            const box = (await playButton(page).boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
            if (by === 'the mouse') await page.mouse.dblclick(x, y); else { await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); }
            expect(await stateOf(page)).toEqual(ready ? PLAYING : COMING);
            await expect(playButton(page)).toHaveText('Pause');
            await everyTurn(page);
            expect(await stateOf(page)).toEqual(PLAYING);
            expect(await played(page)).toMatchObject({ nth: 1 });
            // Pressed later, it is another press.
            await page.waitForTimeout(PAUSE);
            if (by === 'the mouse') await page.mouse.click(x, y); else await page.touchscreen.tap(x, y);
            await expect(playButton(page)).toHaveText('Play');
            await context.close();
        });
    }

    test('what is changed, chosen or stepped to meanwhile is what is heard: once, from there, at that tempo, that part alone', async ({ page }) => {
        await holdTurns(page);
        await song(page);
        await playButton(page).click();
        await turn(page);
        const tempo = page.getByLabel('Tempo', { exact: true });
        await tempo.fill('120');
        await tempo.press('Enter');
        await turn(page);
        for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next beat' }).click();
        await expect(beatLabel(page)).toHaveText('Beat 5 of 64');
        await heads(page).filter({ hasText: 'Chords' }).getByRole('button').first().click();
        await page.locator('.ens-inspector').getByLabel('Listen to', { exact: true }).selectOption({ label: 'This part alone' });
        await expect(playButton(page)).toHaveText('Pause');
        expect([await stateOf(page), await played(page)]).toEqual([COMING, null]);
        await everyTurn(page);
        expect(await stateOf(page)).toEqual(PLAYING);
        const heard = (await played(page))!;
        expect(heard).toMatchObject({ nth: 1, from: 4, hear: { only: 'part-3' } });
        expect(heard.beats.slice(0, 3).map((b) => [b.beat, b.at])).toEqual([[4, 0], [5, 0.5], [6, 1]]);
        await expect(beatLabel(page)).toHaveText(/^Beat [5-9] of 64$/);
    });

    for (const [what, press] of [
        ['New', async (page: Page) => { await page.getByRole('button', { name: /^New/ }).click(); await expect(heads(page)).toHaveCount(0); }],
        ['Export', async (page: Page) => { await page.getByRole('button', { name: /^Export/ }).click(); await expect(page.getByRole('dialog')).toBeVisible(); }],
        ['Undo to an empty page', async (page: Page) => { await page.getByRole('button', { name: 'Undo', exact: true }).click(); await expect(heads(page)).toHaveCount(0); }],
    ] as const) test(`${what} takes the press back: nothing begins to play afterwards`, async ({ page }) => {
        await holdTurns(page);
        await song(page);
        await playButton(page).click();
        await turn(page);
        expect(await stateOf(page)).toEqual(COMING);
        await press(page);
        expect(await stateOf(page)).toMatchObject({ playing: false, coming: false });
        await everyTurn(page);
        expect(await stateOf(page)).toMatchObject({ playing: false, coming: false });
        expect(await played(page)).toBe(null);
    });

    test('the question asked on leaving takes the press back too', async ({ page }) => {
        // (A device that keeps nothing: the piece would be lost.)
        await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
        await holdTurns(page);
        await song(page);
        await playButton(page).click();
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await expect(page.getByRole('dialog', { name: 'Leave this piece?' })).toBeVisible();
        await everyTurn(page);
        expect(await stateOf(page)).toEqual(READY);
        expect(await played(page)).toBe(null);
    });
});
