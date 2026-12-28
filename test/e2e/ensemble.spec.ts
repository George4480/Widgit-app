import type { Locator, Page } from '@playwright/test';
import { test, expect } from './support/test';
import { captureDownload, dragOutcome, saveAll } from './support/app';
import { RELEASE_TUNE, cardBoard, savedName, staveBoard, tuneOfSteps, type SavedBoard } from './support/boards';

/**
 * The Ensemble page (ensemble/, src/ensemble/page.ts): one piece of several parts, each part a board saved from Rhythm,
 * Pitch or Notation. This is its first stage, the layout and the lanes: a toolbar, the piece's lanes across the page
 * under one ruler of beats, a head at the left of each lane, and one inspector for the part chosen (a sheet over the
 * foot of a narrow window).
 *
 * Most tests are run on the example piece the empty page offers (src/teach/arrangement-demo.ts), which is the piece
 * the owner set as the page's fixture (28 December 2026): a drum of four beats that repeats once, a tune on the stave
 * with a note held over the bar line, bells that wait until beat five, and fruit that have finished after beat four.
 * What the parts are doing on each beat is tested on the model (test/unit/arrangement-demo.test.ts) and what is drawn
 * for it on a recording canvas (test/unit/lanes-parts.test.ts); here, that the page shows it, says it, and keeps every
 * lane's beats under the same numbers whatever the window, the zoom and the order of the lanes.
 *
 * The later groups drive the page as a teacher does and not as a test finds easiest: a box is left with Tab or by a
 * press on something else, not always with Enter; a board's file has the name the app's own Save gives it; the phone's
 * menu is pressed; a file is dropped on the page. An independent reading of this stage found faults in each of these
 * that the tests above it had passed over (28 December 2026).
 */
const ENSEMBLE = '/ensemble/';
const COMPUTER = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 800 };

interface Cell { x: number; width: number; top: number; height: number; card: { x: number; y: number; side: number }; ruler: number }
interface Shown { parts: { id: string; name: string; entry: { at: number; whenShorter: string }; shown: { as: string; set?: string } }[]; time: number | null; tempo: number; title: string }

async function open(page: Page): Promise<void> {
    await page.goto(ENSEMBLE);
    await page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);
}
const api = <T>(page: Page, name: string, ...args: unknown[]): Promise<T> =>
    page.evaluate(([n, a]) => (window as any).__seesongTest.ensemble[n as string](...(a as unknown[])), [name, args] as const);
const piece = (page: Page) => api<Shown | null>(page, 'piece');
const cell = (page: Page, lane: number, beat: number) => api<Cell>(page, 'cell', lane, beat);
const zoomOf = (page: Page) => api<{ column: number; fitted: boolean }>(page, 'zoom');
/** Two frames on: a scroll or a change of size is drawn on the next one. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

async function example(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'See an example piece' }).click();
    await expect(page.locator('.ens-head')).toHaveCount(4);
    await api(page, 'ready');
}
/** Bring saved boards in through the page's file chooser, as a teacher picks them. */
async function bring(page: Page, ...boards: readonly SavedBoard[]): Promise<void> {
    await page.locator('#ens input[type=file]').setInputFiles(boards.map((b) => ({ name: b.name, mimeType: 'application/json', buffer: Buffer.from(b.text) })));
}

const heads = (page: Page) => page.locator('.ens-head');
const headOf = (page: Page, name: string) => page.locator('.ens-head-pick').filter({ has: page.locator('.ens-head-name', { hasText: new RegExp(`^${name}$`) }) });
const names = (page: Page) => page.locator('.ens-head-name').allTextContents();
const said = (page: Page) => page.locator('#ens-said');
const beatLabel = (page: Page) => page.locator('#ens-beat');
const nextBeat = (page: Page) => page.getByRole('button', { name: 'Next beat' });
const inspector = (page: Page) => page.locator('.ens-inspector');
const field = (page: Page, name: string) => inspector(page).getByLabel(name, { exact: true });
const told = (page: Page) => page.locator('.ens-told:visible');
const step = async (page: Page, times: number) => { for (let i = 0; i < times; i++) await nextBeat(page).click(); };
/** How many steps Undo can take back, and Redo do again. */
const steps = (page: Page) => api<{ undo: number; redo: number }>(page, 'steps');
/** Type over all that a box holds, without leaving it. */
const retype = async (page: Page, text: string) => { await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(text); };
/** One press of the mouse on the middle of something, as it is on the page at this moment: down and up, nothing waited for between. */
async function pressAt(page: Page, target: Locator): Promise<void> {
    const box = (await target.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
/** What has the focus, in a few words. */
const focused = (page: Page) => page.evaluate(() => {
    const a = document.activeElement;
    return a === null || a === document.body ? 'nothing' : `${a.tagName.toLowerCase()} "${(a.getAttribute('aria-label') ?? (a as HTMLInputElement).labels?.[0]?.textContent ?? a.textContent ?? '').trim()}"`;
});

/** The colour drawn at a place on the page that is on the lanes' canvas. */
function pixel(page: Page, x: number, y: number): Promise<[number, number, number]> {
    return page.evaluate(([px, py]) => {
        const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!;
        const box = canvas.getBoundingClientRect();
        const dpr = canvas.width / box.width;
        const d = canvas.getContext('2d')!.getImageData(Math.round((px - box.left) * dpr), Math.round((py - box.top) * dpr), 1, 1).data;
        return [d[0], d[1], d[2]] as [number, number, number];
    }, [x, y] as const);
}
/** The playhead is yellow over whatever is under it: far less blue than red. No ground of a lane is. */
const lit = ([r, , b]: [number, number, number]) => r - b > 50;

/** Where along a row of the lanes' drawing the playhead's yellow is: its first and last pixel between two places across the page, and how many there are; null for none. */
function litAlong(page: Page, y: number, from: number, to: number): Promise<{ first: number; last: number; count: number } | null> {
    return page.evaluate(([py, x0, x1]) => {
        const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!;
        const box = canvas.getBoundingClientRect();
        const dpr = canvas.width / box.width;
        const left = Math.max(0, Math.round((x0 - box.left) * dpr)), right = Math.min(canvas.width, Math.round((x1 - box.left) * dpr));
        if (right <= left) return null;
        const row = canvas.getContext('2d')!.getImageData(left, Math.round((py - box.top) * dpr), right - left, 1).data;
        let first = -1, last = -1, count = 0;
        for (let i = 0; i < right - left; i++) {
            if (row[i * 4] - row[i * 4 + 2] <= 50) continue;
            if (first < 0) first = i;
            last = i;
            count++;
        }
        return first < 0 ? null : { first: (left + first) / dpr + box.left, last: (left + last + 1) / dpr + box.left, count };
    }, [y, from, to] as const);
}

/**
 * Every lane's beats are the same columns, under the ruler's numbers; the lanes are level with their heads; and the
 * playhead is drawn in the column the page says the beat now is in. `now` is the beat on show (0 the first).
 *
 * Where a beat is comes from the page's own reckoning (cell), which is one number for every lane, so it is also held
 * against the drawing: in every lane the playhead's yellow is looked for in the picture itself, and is where the page
 * says that lane's beat is and nowhere beside it.
 */
async function expectAligned(page: Page, lanes: number, beats: number, now: number): Promise<void> {
    const first = await Promise.all(Array.from({ length: beats }, (_, b) => cell(page, 0, b)));
    for (let lane = 1; lane < lanes; lane++) {
        for (let b = 0; b < beats; b++) {
            const c = await cell(page, lane, b);
            expect(c.x, `lane ${lane}, beat ${b + 1}`).toBe(first[b].x);
            expect(c.width).toBe(first[b].width);
        }
    }
    // Columns run left to right without overlapping.
    for (let b = 1; b < beats; b++) expect(first[b].x).toBeGreaterThanOrEqual(first[b - 1].x + first[b - 1].width);
    // Each head is level with its lane.
    for (let lane = 0; lane < lanes; lane++) {
        const box = (await heads(page).nth(lane).boundingBox())!;
        const c = await cell(page, lane, 0);
        expect(Math.abs(box.y - c.top), `lane ${lane}'s head and its lane`).toBeLessThanOrEqual(1);
        expect(Math.abs(box.height - c.height)).toBeLessThanOrEqual(1);
    }
    const scroll = (await page.locator('.ens-scroll').boundingBox())!;
    // The playhead, in the drawing of every lane: along a row just inside the lane's top, where only its ground is
    // drawn, the yellow is one run, the column of the beat now wide (and half the gap to the next column each side).
    if (now >= 0 && now < beats) {
        for (let lane = 0; lane < lanes; lane++) {
            const c = await cell(page, lane, now);
            if (c.x < scroll.x + 2 || c.x + c.width > scroll.x + scroll.width - 2) continue;
            const run = await litAlong(page, c.top + 3, c.x - c.width, c.x + 2 * c.width);
            expect(run, `the playhead in lane ${lane}'s drawing`).not.toBeNull();
            expect(Math.abs(run!.first - c.x), `lane ${lane}: where the playhead starts`).toBeLessThanOrEqual(6);
            expect(Math.abs(run!.last - (c.x + c.width)), `lane ${lane}: where the playhead ends`).toBeLessThanOrEqual(6);
            // One unbroken run: every pixel between its ends is lit.
            expect(Math.abs(run!.count - (run!.last - run!.first) * (await page.evaluate(() => window.devicePixelRatio))), `lane ${lane}: one run`).toBeLessThanOrEqual(2);
        }
    }
    // And in the last lane (the fruit, which have finished by beat five, so nothing else is drawn there) the column of
    // the beat now is lit at its middle, and the columns either side are not.
    const last = lanes - 1;
    for (const b of [now - 1, now, now + 1]) {
        if (b < 4 || b >= beats) continue;
        const c = await cell(page, last, b);
        const x = c.x + c.width / 2, y = c.top + c.height / 2;
        if (x < scroll.x + 1 || x > scroll.x + scroll.width - 1) continue;
        expect(lit(await pixel(page, x, y)), `beat ${b + 1} lit in the last lane`).toBe(b === now);
    }
}

test.describe('Ensemble: the empty page', () => {
    test('says what a piece is made of, links to where boards are made, and offers an example @smoke', async ({ page }) => {
        await open(page);
        await expect(page.getByRole('heading', { level: 1, name: 'Ensemble' })).toBeVisible();
        await expect(page.getByRole('heading', { level: 2, name: 'Start with a saved board' })).toBeVisible();
        // What a board becomes, and that a piece is not one of each kind: said before anything is pressed.
        await expect(page.locator('.ens-start-says')).toHaveText('Each board you add is one group\'s part, in a lane of its own. Add up to 8, of any kind, and as many of one kind as you like: three rhythms and two tunes, say. The boards themselves are not changed.');
        const makers = page.locator('.ens-makers a');
        await expect(makers).toHaveText(['Rhythm: Create', 'Pitch: Create', 'Notation: Create']);
        for (const href of await makers.evaluateAll((all) => all.map((a) => a.getAttribute('href')))) expect(href).toMatch(/^\/resource-creator-[a-z]+\/$/);
        await expect(page.getByRole('button', { name: 'Add a board' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'See an example piece' })).toBeVisible();
        // The links to where boards are made come last, under words that say what they are: they are not what goes in
        // the lanes, and stood where they were read as that.
        await expect(page.locator('.ens-makers-says')).toHaveText('No saved board yet? Make one, save it, and come back:');
        const add = (await page.getByRole('button', { name: 'Add a board' }).boundingBox())!;
        const says = (await page.locator('.ens-makers-says').boundingBox())!;
        expect(add.y + add.height).toBeLessThanOrEqual(says.y);
        for (const link of await makers.all()) {
            const box = (await link.boundingBox())!;
            expect(box.y).toBeGreaterThanOrEqual(says.y + says.height);
            expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        }
        // Nothing of a piece is on the page yet: no lanes, no toolbar for one.
        await expect(page.locator('.ens-work')).toBeHidden();
        await expect(page.getByLabel('Name of the piece')).toBeHidden();
        expect(await piece(page)).toBe(null);
        // With no piece there is nothing to lose: the way back is a plain link.
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await page.waitForURL((url) => url.pathname === '/');
    });
});

test.describe('Ensemble: the example piece', () => {
    test.use({ viewport: COMPUTER });

    test('opens as four lanes under one toolbar: each lane headed by its part\'s name and the picture of how it is shown @smoke', async ({ page }) => {
        await open(page);
        await example(page);
        // What has opened is said, for whoever cannot see it.
        await expect(said(page)).toHaveText('An example piece of four parts is open: a drum that repeats, a tune, bells that come in on beat five, and fruit that finish after beat four.');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        // How each is shown: a card of the cards it is shown with, or Notation's picture for the stave. The drum's
        // syllables and the fruit's characters are both Rhythm's, and are told apart.
        expect(await headPictures(page)).toEqual(['ta.jpg', 'notation.png', 'do.jpg', 'beet.jpg']);
        // A card is shown whole, with a card's corners; the stave's picture is cut to a circle, as the lanes' own labels cut it.
        expect(await page.locator('.ens-head-icon').evaluateAll((all) => all.map((i) => getComputedStyle(i).clipPath === 'none'))).toEqual([true, false, true, true]);
        expect(await page.locator('.ens-head-pick').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual([
            'Drum: Syllables, 4 beats. Settings', 'Tune: Tune on the stave, 8 beats. Settings', 'Bells: Bells, 4 beats. Settings', 'Fruit: Fruit characters, 4 beats. Settings',
        ]);
        expect(await page.locator('.ens-head-pick').evaluateAll((all) => all.map((b) => b.getAttribute('aria-expanded')))).toEqual(['false', 'false', 'false', 'false']);
        // Each says what it opens, and that a lane is moved from it with Alt and an arrow.
        for (const head of await page.locator('.ens-head-pick').all()) {
            await expect(head).toHaveAttribute('aria-controls', 'ens-inspector');
            await expect(head).toHaveAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
        }
        // The toolbar: the piece's name, its tempo and its bars, which are the tune's and say so.
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Example piece');
        await expect(page.getByLabel('Tempo')).toHaveValue('80');
        await expect(page.locator('.ens-metre')).toHaveText('4 beats in a bar as "Tune" is written');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        // Before the first beat there is nowhere to go back to, and a beat to go on to.
        await expect(page.getByRole('button', { name: 'To the start: before the first beat' })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Back a beat' })).toBeDisabled();
        await expect(nextBeat(page)).toBeEnabled();
        // No settings form is on the page until a part is chosen.
        await expect(inspector(page)).toBeHidden();
        // The lanes are one drawing, described beat by beat for whoever cannot see it.
        const canvas = page.locator('canvas.ens-canvas');
        await expect(canvas).toHaveAttribute('role', 'img');
        await expect(canvas).toHaveAttribute('aria-describedby', 'ens-now');
        await expect(page.locator('#ens-now li')).toHaveText(['Drum: starts on beat 1', 'Tune: starts on beat 1', 'Bells: comes in on beat 5', 'Fruit: starts on beat 1']);
        // What is worth knowing of the piece is under it: its two tunes are in two keys, and nothing was moved.
        await expect(page.locator('.ens-notes li')).toHaveText(['The tunes of this piece are not in one key: "Tune" is in G major; "Bells" has do on C. Nothing has been moved: each sounds where its own music puts it.']);
        // The cards are drawn with their pictures, once those are in: the bells' do, on beat five, is a red bell on a
        // white card, and the fruit's Shh, on beat three, has no red in it.
        const redIn = (card: Cell['card']) => page.evaluate(([x, y, side]) => {
            const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!;
            const box = canvas.getBoundingClientRect();
            const dpr = canvas.width / box.width;
            const d = canvas.getContext('2d')!.getImageData(Math.round((x - box.left) * dpr), Math.round((y - box.top) * dpr), Math.round(side * dpr), Math.round(side * dpr)).data;
            let red = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 110 && d[i + 2] < 110) red++;
            return red / (d.length / 4);
        }, [card.x, card.y, card.side] as const);
        expect(await redIn((await cell(page, 2, 4)).card)).toBeGreaterThan(0.02);
        expect(await redIn((await cell(page, 3, 2)).card)).toBe(0);
        // The lanes take the page's width: the timeline is as wide as the page's content, and four lanes are in the window.
        const timeline = (await page.locator('.ens-timeline').boundingBox())!;
        expect(timeline.width).toBeGreaterThan(COMPUTER.width - 60);
        expect(timeline.y + timeline.height).toBeLessThanOrEqual(COMPUTER.height);
    });

    test('beat five and beat six, as the page says them: the tied note goes on as the bells come in; then the drum plays, the tune rests, the bell sounds on and the fruit have finished', async ({ page }) => {
        await open(page);
        await example(page);
        await step(page, 5);
        await expect(beatLabel(page)).toHaveText('Beat 5 of 8');
        await expect(said(page)).toHaveText('Beat 5 of 8. Drum: Ta. Tune: F♯, held 2 beats (beat 2 of 2). Bells: Do, held 2 beats (beat 1 of 2). Fruit: has finished.');
        await step(page, 1);
        await expect(said(page)).toHaveText('Beat 6 of 8. Drum: Ta di. Tune: a rest. Bells: Do, held 2 beats (beat 2 of 2). Fruit: has finished.');
        await expect(page.locator('#ens-now li')).toHaveText(['Drum: Ta di', 'Tune: a rest', 'Bells: Do, held 2 beats (beat 2 of 2)', 'Fruit: has finished']);
        // The focus stays on the button pressed, so a beat is a press and not a hunt.
        await expect(nextBeat(page)).toBeFocused();
        // Back, to the start, and to the end, where there is no beat to go on to.
        await page.getByRole('button', { name: 'Back a beat' }).click();
        await expect(beatLabel(page)).toHaveText('Beat 5 of 8');
        const toStart = page.getByRole('button', { name: 'To the start: before the first beat' });
        await expect(toStart).toHaveText('To the start');
        await expect(toStart).toBeEnabled();
        await toStart.click();
        await expect(toStart).toBeDisabled();
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        await expect(page.getByRole('button', { name: 'Back a beat' })).toBeDisabled();
        await expect(said(page)).toHaveText('Before beat 1 of 8. Drum: starts on beat 1. Tune: starts on beat 1. Bells: comes in on beat 5. Fruit: starts on beat 1.');
        await step(page, 8);
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        await expect(nextBeat(page)).toBeDisabled();
        expect(await api(page, 'beat')).toBe(7);
    });

    test('every lane\'s beats are the same columns, level with their heads, and the playhead is in the beat\'s column: fitted, zoomed in and scrolled, and in a smaller window', async ({ page }) => {
        await open(page);
        await example(page);
        await step(page, 6);
        // As it opens the whole piece is in the window.
        expect(await zoomOf(page)).toMatchObject({ fitted: true });
        const fitted = (await zoomOf(page)).column;
        await expectAligned(page, 4, 8, 5);
        const scroller = page.locator('.ens-scroll');
        expect(await scroller.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        // The waiting bells, the bells playing and the finished fruit are three grounds, and none is the page's white.
        const at = async (lane: number, beat: number) => { const c = await cell(page, lane, beat); return pixel(page, c.x + 3, c.top + 6); };
        const [waiting, playing, finished] = [await at(2, 1), await at(2, 6), await at(3, 6)];
        expect(new Set([waiting, playing, finished].map((p) => p.join())).size).toBe(3);
        for (const p of [waiting, playing, finished]) expect(p.join()).not.toBe('255,255,255');

        // Larger: the columns are wider by the step each time, the piece is longer than the window, and it scrolls.
        const larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
        await larger.click();
        await larger.click();
        const zoomed = await zoomOf(page);
        expect(zoomed.fitted).toBe(false);
        await expect(page.getByRole('button', { name: 'Fit the whole piece in the window' })).toHaveAttribute('aria-pressed', 'false');
        expect(zoomed.column).toBeCloseTo(Math.min(160, fitted * 1.25 * 1.25), 6);
        expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
        await expectAligned(page, 4, 8, 5);
        // Scrolled to its end, the lanes move under their heads, which stay; the columns are still the columns.
        const headBefore = (await heads(page).first().boundingBox())!;
        const before = await cell(page, 0, 7), scrollBefore = await scroller.evaluate((el) => el.scrollLeft);
        await scroller.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
        await settled(page);
        const scrolled = await scroller.evaluate((el) => el.scrollLeft);
        expect(scrolled).toBeGreaterThan(scrollBefore);
        expect((await cell(page, 0, 7)).x).toBeCloseTo(before.x - (scrolled - scrollBefore), 3);
        expect((await heads(page).first().boundingBox())!.x).toBe(headBefore.x);
        await expectAligned(page, 4, 8, 5);
        // Going on a beat keeps the beat now in the window.
        await step(page, 2);
        const lastBeat = await cell(page, 0, 7);
        const box = (await scroller.boundingBox())!;
        expect(lastBeat.x).toBeGreaterThanOrEqual(box.x);
        expect(lastBeat.x + lastBeat.width).toBeLessThanOrEqual(box.x + box.width);
        await expectAligned(page, 4, 8, 7);
        // The first beat is off the left of the window now. Gone back to, it is brought into it; and the last, off the
        // right by then, is brought back as it is gone on to.
        const inWindow = async (beat: number) => {
            const c = await cell(page, 0, beat);
            expect(c.x, `beat ${beat + 1}'s left`).toBeGreaterThanOrEqual(box.x);
            expect(c.x + c.width, `beat ${beat + 1}'s right`).toBeLessThanOrEqual(box.x + box.width);
        };
        expect((await cell(page, 0, 0)).x).toBeLessThan(box.x);
        for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Back a beat' }).click();
        await expect(beatLabel(page)).toHaveText('Beat 1 of 8');
        await inWindow(0);
        expect(await scroller.evaluate((el) => el.scrollLeft)).toBeLessThan(scrolled);
        const offRight = await cell(page, 0, 7);
        expect(offRight.x + offRight.width).toBeGreaterThan(box.x + box.width);
        // A press on the ruler of lanes that are scrolled shows the beat under the press, not the one that was there before.
        await scroller.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
        await settled(page);
        const sixth = await cell(page, 0, 5);
        await page.mouse.click(sixth.x + sixth.width / 2, sixth.top - sixth.ruler / 2);
        await expect(beatLabel(page)).toHaveText('Beat 6 of 8');
        await scroller.evaluate((el) => { el.scrollLeft = 0; });
        await settled(page);
        await step(page, 2);
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        await inWindow(7);
        await expectAligned(page, 4, 8, 7);

        // Smaller, down to the least, where the button has nothing more to do.
        const smaller = page.getByRole('button', { name: 'Smaller: more of the piece in the window' });
        for (let i = 0; i < 12 && await smaller.isEnabled(); i++) await smaller.click();
        await expect(smaller).toBeDisabled();
        expect((await zoomOf(page)).column).toBe(36);
        await expectAligned(page, 4, 8, 7);

        // Fit: the whole piece in the window again, and it stays fitted as the window changes size.
        const fit = page.getByRole('button', { name: 'Fit the whole piece in the window' });
        await fit.click();
        await expect(fit).toHaveAttribute('aria-pressed', 'true');
        expect((await zoomOf(page)).column).toBeCloseTo(fitted, 3);
        await expect(said(page)).toHaveText('The whole piece is in the window.');
        await page.setViewportSize({ width: 900, height: 700 });
        await settled(page);
        const narrower = await zoomOf(page);
        expect(narrower.fitted).toBe(true);
        expect(narrower.column).toBeLessThan(fitted);
        expect(await scroller.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await expectAligned(page, 4, 8, 7);
    });

    test('a press on a lane\'s head opens that part\'s settings and no other\'s; the lane chosen is ringed, which is not the playhead', async ({ page }) => {
        await open(page);
        await example(page);
        await step(page, 6);
        const bells = headOf(page, 'Bells');
        await bells.click();
        await expect(bells).toHaveAttribute('aria-expanded', 'true');
        await expect(bells).toHaveAccessibleName('Bells: Bells, 4 beats. Settings');
        await expect(inspector(page)).toBeVisible();
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Bells');
        await expect(inspector(page).locator('.ens-kind')).toHaveText('Bells, 4 beats');
        await expect(said(page)).toHaveText('The settings of "Bells" are open.');
        // Four settings, in a teacher's words.
        await expect(field(page, 'Name')).toHaveValue('Bells');
        await expect(field(page, 'Comes in on beat')).toHaveValue('5');
        await expect(field(page, 'When its music ends').locator('option')).toHaveText(['Play once', 'Repeat', 'Play once, then show rests']);
        await expect(field(page, 'When its music ends').locator('option:checked')).toHaveText('Play once');
        await expect(field(page, 'Shown as').locator('option')).toHaveText(['The stave', 'Syllables', 'Bells', 'Hand signs', 'Written note cards', 'Stave cards']);
        await expect(field(page, 'Shown as').locator('option:checked')).toHaveText('Bells');
        await expect(inspector(page).locator('input, select')).toHaveCount(4);
        // The ring is round the bells' lane, the whole length of it; the playhead is still in beat six's column.
        const ring = (await page.locator('.ens-lane-ring').boundingBox())!;
        const lane = await cell(page, 2, 0);
        expect(Math.abs(ring.y - lane.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(ring.height - lane.height)).toBeLessThanOrEqual(1);
        await expectAligned(page, 4, 8, 5);
        // Another head: that part's settings, and only one inspector.
        await headOf(page, 'Drum').click();
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Drum');
        await expect(bells).toHaveAttribute('aria-expanded', 'false');
        await expect(field(page, 'When its music ends').locator('option:checked')).toHaveText('Repeat');
        await expect(page.locator('.ens-inspector')).toHaveCount(1);
        // The same head again puts them away; so does Close, and so does Escape, which hands the focus back to the head.
        await headOf(page, 'Drum').click();
        await expect(inspector(page)).toBeHidden();
        await expect(page.locator('.ens-lane-ring')).toBeHidden();
        await headOf(page, 'Tune').click();
        await inspector(page).getByRole('button', { name: 'Close the settings of Tune' }).click();
        await expect(inspector(page)).toBeHidden();
        await expect(headOf(page, 'Tune')).toBeFocused();
        await headOf(page, 'Fruit').click();
        await field(page, 'Name').focus();
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        await expect(headOf(page, 'Fruit')).toBeFocused();
    });

    test('a press on a lane in the drawing chooses its part, and a press on the ruler shows that beat', async ({ page }) => {
        await open(page);
        await example(page);
        const lane = await cell(page, 2, 6);
        await page.mouse.click(lane.x + lane.width / 2, lane.top + lane.height / 2);
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Bells');
        const third = await cell(page, 0, 2);
        await page.mouse.click(third.x + third.width / 2, third.top - third.ruler / 2);
        await expect(beatLabel(page)).toHaveText('Beat 3 of 8');
        // The ruler changed the beat and not the part chosen.
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Bells');
        // The ring round the lane chosen is not in the way of a press on it: pressed again, the lane is let go.
        await expect(page.locator('.ens-lane-ring')).toBeVisible();
        await page.mouse.click(lane.x + lane.width / 2, lane.top + lane.height / 2);
        await expect(inspector(page)).toBeHidden();
        await expect(page.locator('.ens-lane-ring')).toBeHidden();
    });

    test('a part\'s settings change the piece, say what they did, and can be undone; a setting that cannot be made says why beside it and changes nothing', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        // When it comes in.
        await field(page, 'Comes in on beat').fill('1');
        await field(page, 'Comes in on beat').press('Enter');
        await expect(said(page)).toHaveText('"Bells" comes in on the first beat.');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        await field(page, 'Comes in on beat').fill('9');
        await field(page, 'Comes in on beat').press('Enter');
        await expect(said(page)).toHaveText('"Bells" comes in on beat 9.');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 12');
        // What it does when its music ends: the owner's three choices.
        await field(page, 'When its music ends').selectOption({ label: 'Play once, then show rests' });
        await expect(said(page)).toHaveText('"Bells": play once, then show rests.');
        expect((await piece(page))!.parts[2].entry.whenShorter).toBe('silent');
        // How it is shown.
        await field(page, 'Shown as').selectOption({ label: 'Hand signs' });
        await expect(said(page)).toHaveText('"Bells" is shown as hand signs.');
        expect((await piece(page))!.parts[2].shown).toEqual({ as: 'cards', set: 'handsigns' });
        expect((await headPictures(page))[2]).toBe('hand-do.jpg');
        // Its name, on its head at once.
        await field(page, 'Name').fill('Chime bars');
        await field(page, 'Name').press('Enter');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Chime bars', 'Fruit']);
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Chime bars');
        // A name another part has is refused, beside the box, and the box holds the name the part still has.
        await field(page, 'Name').fill('drum');
        await field(page, 'Name').press('Enter');
        await expect(told(page)).toHaveText('Another part is called "drum". Each part needs a name of its own.');
        await expect(told(page)).toHaveClass(/refused/);
        expect(await told(page).evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        await expect(field(page, 'Name')).toHaveValue('Chime bars');
        await expect(said(page)).toHaveText('Another part is called "drum". Each part needs a name of its own.');
        // A tune written in bars comes in on the first beat of a bar.
        await headOf(page, 'Tune').click();
        await expect(told(page)).toHaveCount(0);
        await field(page, 'Comes in on beat').fill('3');
        await field(page, 'Comes in on beat').press('Enter');
        await expect(told(page)).toHaveText('"Tune" is written in bars, so it comes in on the first beat of a bar: beat 1, 5, 9 and so on.');
        expect(await told(page).evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        await expect(field(page, 'Comes in on beat')).toHaveValue('1');
        expect((await piece(page))!.parts[1].entry.at).toBe(0);
        // Undo goes back through each change, and Redo forward: with the buttons, and with the keys.
        const undo = page.getByRole('button', { name: 'Undo' }), redo = page.getByRole('button', { name: 'Redo' });
        // A name typed again as it is, with a space after it, is no change: there is nothing more to undo for it.
        await headOf(page, 'Chime bars').click();
        const asItWas = (await piece(page))!;
        await field(page, 'Name').fill('Chime bars ');
        await field(page, 'Name').press('Enter');
        expect(await piece(page)).toEqual(asItWas);
        // In a box being typed in, Ctrl+Z is the box's own: it undoes the typing and not the piece.
        await field(page, 'Name').fill('Glock');
        await page.keyboard.press('Control+z');
        expect(await piece(page)).toEqual(asItWas);
        await field(page, 'Name').fill('Chime bars');
        await page.locator('.ens-scroll').focus();
        expect(await piece(page)).toEqual(asItWas);
        await undo.click();
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        await expect(said(page)).toHaveText('Undone.');
        await undo.click();
        expect((await piece(page))!.parts[2].shown).toEqual({ as: 'cards', set: 'pitch' });
        await page.locator('.ens-scroll').focus();
        await page.keyboard.press('Control+z');
        expect((await piece(page))!.parts[2].entry.whenShorter).toBe('once');
        await page.keyboard.press('Control+Shift+z');
        expect((await piece(page))!.parts[2].entry.whenShorter).toBe('silent');
        await redo.click();
        await redo.click();
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Chime bars', 'Fruit']);
        await expect(redo).toBeDisabled();
        // A new step after an Undo forgets what was undone: there is nothing to do again, and Undo goes back to the piece
        // the step was made on.
        await undo.click();
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        await page.getByLabel('Tempo').fill('100');
        await page.getByLabel('Tempo').press('Enter');
        await expect(said(page)).toHaveText('The tempo is 100 beats a minute.');
        await expect(redo).toBeDisabled();
        await page.locator('.ens-scroll').focus();
        await undo.click();
        expect((await piece(page))!.tempo).toBe(80);
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
    });

    test('a piece needs a part that does not repeat: the last one cannot be set to repeat, and says so', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Tune').click();
        await field(page, 'When its music ends').selectOption({ label: 'Repeat' });
        await expect(said(page)).toHaveText('"Tune": repeat.');
        // The bells come in on beat five. Were they to repeat as well, only the fruit's four beats would say where the
        // piece ends, and the bells would never be heard: refused, in the piece's own beats.
        await headOf(page, 'Bells').click();
        await field(page, 'When its music ends').selectOption({ label: 'Repeat' });
        await expect(told(page)).toHaveText('"Bells" comes in on beat 5. If it repeated, the piece would end after beat 4, where the parts that do not repeat end, and "Bells" would never be heard. Bring it in earlier, or leave it to play once.');
        // Told in the bells' settings, where the choice was made, and the choice is put back.
        expect(await told(page).evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        await expect(told(page)).toHaveClass(/refused/);
        await expect(field(page, 'When its music ends').locator('option:checked')).toHaveText('Play once');
        // The fruit may repeat: the bells then say where the piece ends. And then the bells may not.
        await headOf(page, 'Fruit').click();
        await field(page, 'When its music ends').selectOption({ label: 'Repeat' });
        await expect(said(page)).toHaveText('"Fruit": repeat.');
        await headOf(page, 'Bells').click();
        await field(page, 'When its music ends').selectOption({ label: 'Repeat' });
        await expect(told(page)).toHaveText('A piece needs a part that does not repeat, to say where it ends. Every other part repeats already.');
        await expect(told(page)).toHaveClass(/refused/);
        await expect(field(page, 'When its music ends').locator('option:checked')).toHaveText('Play once');
        expect((await piece(page))!.parts.map((p) => p.entry.whenShorter)).toEqual(['ostinato', 'ostinato', 'once', 'ostinato']);
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        // The bells are now the only part that says where the piece ends. Taken out, the first of the others plays once
        // in their place, which is told beside the toolbar, and not as a refusal: the part is gone as asked.
        await step(page, 8);
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Fruit']);
        await expect(told(page)).toHaveText('"Drum" now plays once: a piece needs a part that does not repeat, to say where it ends.');
        await expect(told(page)).not.toHaveClass(/refused/);
        expect(await told(page).evaluate((el) => !el.closest('.ens-inspector'))).toBe(true);
        await expect(said(page)).toHaveText('"Bells" is taken out. Its board is as it was. "Drum" now plays once: a piece needs a part that does not repeat, to say where it ends.');
        expect((await piece(page))!.parts.map((p) => p.entry.whenShorter)).toEqual(['once', 'ostinato', 'ostinato']);
        // The piece is four beats long now. The beat shown was its eighth: it is the last beat there is.
        await expect(beatLabel(page)).toHaveText('Beat 4 of 4');
        expect(await api(page, 'beat')).toBe(3);
        await expect(nextBeat(page)).toBeDisabled();
        await expectAligned(page, 3, 4, -9);
    });

    test('a part is moved, copied and removed from one small menu, and moved from its head with Alt and an arrow; moving changes the order shown and nothing else', async ({ page }) => {
        await open(page);
        await example(page);
        const before = (await piece(page))!;
        await headOf(page, 'Bells').click();
        const menuButton = inspector(page).getByRole('button', { name: 'Move, copy or remove' });
        await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
        await menuButton.click();
        await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
        const menu = page.getByRole('menu', { name: 'For Bells' });
        await expect(menu.getByRole('menuitem')).toHaveText(['Move up', 'Move down', 'Make a copy', 'Remove']);
        // The arrows go from one choice to the next and round; Escape puts the menu away and hands the focus back.
        await expect(menu.getByRole('menuitem', { name: 'Move up' })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(menu.getByRole('menuitem', { name: 'Move down' })).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await expect(menu.getByRole('menuitem', { name: 'Move up' })).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await expect(menu.getByRole('menuitem', { name: 'Remove' })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(menu.getByRole('menuitem', { name: 'Move up' })).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(menuButton).toBeFocused();
        await expect(inspector(page)).toBeVisible();
        // Move up: the bells are the second lane, and are still the part chosen.
        await menuButton.click();
        await menu.getByRole('menuitem', { name: 'Move up' }).click();
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Tune', 'Fruit']);
        await expect(said(page)).toHaveText('"Bells" is lane 2 of 4.');
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Bells');
        const moved = (await piece(page))!;
        expect(moved.parts.map((p) => p.id)).toEqual(['part-1', 'part-3', 'part-2', 'part-4']);
        // Each part is as it was: only their order has changed.
        for (const p of moved.parts) expect(p).toEqual(before.parts.find((q) => q.id === p.id));
        await step(page, 6);
        await expectAligned(page, 4, 8, 5);
        // From the head, with the keyboard: Alt and an arrow. The focus stays on the head moved, which is the head it
        // was, moved, and not another made in its place: it is marked here, and the mark is looked for after the move.
        await headOf(page, 'Bells').focus();
        await headOf(page, 'Bells').evaluate((el) => { (el as HTMLElement & { marked?: boolean }).marked = true; });
        await page.keyboard.press('Alt+ArrowUp');
        expect(await names(page)).toEqual(['Bells', 'Drum', 'Tune', 'Fruit']);
        await expect(headOf(page, 'Bells')).toBeFocused();
        expect(await headOf(page, 'Bells').evaluate((el) => (el as HTMLElement & { marked?: boolean }).marked === true), 'the head moved is the element it was').toBe(true);
        await page.keyboard.press('Alt+ArrowUp');
        await expect(said(page)).toHaveText('"Bells" is the top lane already.');
        expect(await names(page)).toEqual(['Bells', 'Drum', 'Tune', 'Fruit']);
        await page.keyboard.press('Alt+ArrowDown');
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Tune', 'Fruit']);
        // An arrow without Alt moves nothing: it is the page's to scroll with.
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Tune', 'Fruit']);
        // The top lane cannot move up, nor the bottom one down.
        await headOf(page, 'Drum').click();
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled();
        await expect(page.getByRole('menuitem', { name: 'Move down' })).toBeEnabled();
        await headOf(page, 'Fruit').click();
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeEnabled();
        await expect(page.getByRole('menuitem', { name: 'Move down' })).toBeDisabled();
        await headOf(page, 'Drum').click();
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        // A copy is the lane under its original, with a name of its own.
        await page.getByRole('menuitem', { name: 'Make a copy' }).click();
        expect(await names(page)).toEqual(['Drum', 'Drum 2', 'Bells', 'Tune', 'Fruit']);
        await expect(said(page)).toHaveText('"Drum" is copied as "Drum 2", in the lane under it.');
        // Removed: the part is gone, its settings are put away, and the board it came from is not touched.
        await headOf(page, 'Drum 2').click();
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Tune', 'Fruit']);
        await expect(inspector(page)).toBeHidden();
        await expect(said(page)).toHaveText('"Drum 2" is taken out. Its board is as it was.');
        // A press elsewhere puts an open menu away.
        await headOf(page, 'Tune').click();
        const tuneMenu = inspector(page).getByRole('button', { name: 'Move, copy or remove' });
        await tuneMenu.click();
        await expect(page.getByRole('menu')).toBeVisible();
        await page.getByLabel('Name of the piece').click();
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(tuneMenu).toHaveAttribute('aria-expanded', 'false');
        // The button opens it again at one press.
        await tuneMenu.click();
        await expect(page.getByRole('menu', { name: 'For Tune' })).toBeVisible();
        // And the press that puts it away still does what it was for: a press on another lane's head chooses that lane,
        // and a press on Close closes.
        await headOf(page, 'Fruit').click();
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Fruit');
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await expect(page.getByRole('menu', { name: 'For Fruit' })).toBeVisible();
        await inspector(page).getByRole('button', { name: 'Close the settings of Fruit' }).click();
        await expect(inspector(page)).toBeHidden();
    });

    test('the piece\'s own name and tempo are set in the toolbar; a tempo that is not one is refused there and the box put back', async ({ page }) => {
        await open(page);
        await example(page);
        const title = page.getByLabel('Name of the piece'), tempo = page.getByLabel('Tempo');
        await title.fill('  Spring   concert ');
        await title.press('Enter');
        await expect(said(page)).toHaveText('The piece is called "Spring concert".');
        await title.blur();
        await expect(title).toHaveValue('Spring concert');
        await tempo.fill('96');
        await tempo.press('Enter');
        await expect(said(page)).toHaveText('The tempo is 96 beats a minute.');
        expect((await piece(page))!.tempo).toBe(96);
        await tempo.fill('500');
        await tempo.press('Enter');
        await expect(told(page)).toHaveText('The tempo is a whole number of beats a minute, from 40 to 160.');
        expect(await told(page).evaluate((el) => !el.closest('.ens-inspector'))).toBe(true);
        await tempo.blur();
        await expect(tempo).toHaveValue('96');
        expect((await piece(page))!.tempo).toBe(96);
        // Its bars are the tune's while the tune is in it: said, and not a control.
        await expect(page.locator('.ens-metre select')).toHaveCount(0);
    });

    test('a part set to be shown in a way its music cannot be keeps its lane, empty; its settings say why, and a way it can be shown mends it', async ({ page }) => {
        await open(page);
        await example(page);
        // No step on the page makes such a piece: a file from another version could. The drum, a rhythm, set to be shown as bells.
        const odd = (await piece(page))!;
        odd.parts[0].shown = { as: 'cards', set: 'pitch' };
        await api(page, 'put', odd);
        await api(page, 'ready');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        // The other lanes are where they were, under the same ruler.
        await step(page, 6);
        await expectAligned(page, 4, 8, 5);
        await headOf(page, 'Drum').click();
        await expect(inspector(page).locator('.ens-why')).toHaveText('"Drum" is a rhythm, and these cards are not rhythm cards.');
        const shown = field(page, 'Shown as');
        await expect(shown.locator('option:checked')).toHaveText('Cannot be shown as it is set');
        await expect(shown.locator('option:checked')).toBeDisabled();
        await expect(shown.locator('option:enabled')).toHaveText(['Syllables']);
        await shown.selectOption({ label: 'Syllables' });
        await expect(said(page)).toHaveText('"Drum" is shown as syllables.');
        await expect(inspector(page).locator('.ens-why')).toHaveCount(0);
        await expect(shown.locator('option')).toHaveText(['Syllables']);
        expect((await piece(page))!.parts[0].shown).toEqual({ as: 'cards', set: 'syllables' });
    });

    test('leaving with a piece on the page asks first; staying keeps the piece', async ({ page }) => {
        await open(page);
        await example(page);
        const back = page.getByRole('link', { name: 'Back to the start menu' });
        await back.click();
        const ask = page.getByRole('dialog', { name: 'Leave this piece?' });
        await expect(ask).toBeVisible();
        await ask.getByRole('button', { name: 'Stay here' }).click();
        await expect(ask).toBeHidden();
        await expect(back).toBeFocused();
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        await back.click();
        await ask.getByRole('button', { name: 'Leave' }).click();
        await page.waitForURL((url) => url.pathname === '/');
    });
});

test.describe('Ensemble: bringing saved boards in', () => {
    test.use({ viewport: COMPUTER });
    const DRUM = cardBoard('Year 3 claves.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', tempo: 72, instrument: 'drum' });
    const BELLS = cardBoard('My Pitch board.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' });
    const TUNE = staveBoard('My Notation board.json', RELEASE_TUNE);
    const WALTZ = staveBoard('waltz.json', tuneOfSteps([[-2, 1], [0, 1], [2, 1]], { time: 3 }));

    test('the first board starts the piece at its own tempo; each one after is the last lane, playing once from the first beat @smoke', async ({ page }) => {
        await open(page);
        await bring(page, DRUM);
        await expect(heads(page)).toHaveCount(1);
        // Named from its file where that is a name of its own, and from what it is where it is not.
        expect(await names(page)).toEqual(['Year 3 claves']);
        await expect(said(page)).toHaveText('"Year 3 claves" is added.');
        await expect(page.getByLabel('Tempo')).toHaveValue('72');
        await expect(page.getByLabel('Name of the piece')).toHaveValue('My piece');
        // A piece of cards has no bars until a teacher chooses some.
        const bars = page.getByLabel('Beats in a bar');
        await expect(bars.locator('option')).toHaveText(['No bars', '2', '3', '4']);
        await expect(bars.locator('option:checked')).toHaveText('No bars');
        await bars.selectOption({ label: '3' });
        await expect(said(page)).toHaveText('The piece has 3 beats in a bar.');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 6');
        await bars.selectOption({ label: 'No bars' });
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 4');
        // Two more at once, in the order chosen. The tune brings its bars, which is told beside the toolbar.
        await bring(page, BELLS, TUNE);
        await expect(heads(page)).toHaveCount(3);
        expect(await names(page)).toEqual(['Year 3 claves', 'Bells', 'Tune']);
        await expect(told(page)).toHaveText('The piece is now in 4 beats in a bar, as "Tune" is written.');
        await expect(told(page)).not.toHaveClass(/refused/);
        await expect(page.locator('.ens-metre')).toHaveText('4 beats in a bar as "Tune" is written');
        const shown = (await piece(page))!;
        expect(shown.parts.map((p) => [p.entry.at, p.entry.whenShorter])).toEqual([[0, 'once'], [0, 'once'], [0, 'once']]);
        expect(shown.tempo).toBe(72);
        // The same board again is another part: a round is one board against itself.
        await bring(page, BELLS);
        await expect(heads(page)).toHaveCount(4);
        expect(await names(page)).toEqual(['Year 3 claves', 'Bells', 'Tune', 'Bells 2']);
        // The part chosen, undone away: its settings go with it, and nothing is left chosen (Escape has nothing to put
        // away, and says nothing). Done again, the part is back and its settings stay put away.
        await headOf(page, 'Bells 2').click();
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Bells 2');
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(heads(page)).toHaveCount(3);
        await expect(inspector(page)).toBeHidden();
        await expect(page.locator('.ens-lane-ring')).toBeHidden();
        await expect(said(page)).toHaveText('Undone.');
        await page.keyboard.press('Escape');
        await expect(said(page)).toHaveText('Undone.');
        await page.getByRole('button', { name: 'Redo' }).click();
        expect(await names(page)).toEqual(['Year 3 claves', 'Bells', 'Tune', 'Bells 2']);
        await expect(inspector(page)).toBeHidden();
        // A board brought in after an Undo is a new step, and what was undone is forgotten as any new step forgets it:
        // there is nothing to do again, and Undo goes back to the piece the board was brought into.
        await page.getByRole('button', { name: 'Undo' }).click();
        await bring(page, DRUM);
        await expect(heads(page)).toHaveCount(4);
        expect(await names(page)).toEqual(['Year 3 claves', 'Bells', 'Tune', 'Year 3 claves 2']);
        await expect(page.getByRole('button', { name: 'Redo' })).toBeDisabled();
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(await names(page)).toEqual(['Year 3 claves', 'Bells', 'Tune']);
        await page.getByRole('button', { name: 'Redo' }).click();
        expect(await names(page)).toEqual(['Year 3 claves', 'Bells', 'Tune', 'Year 3 claves 2']);
        // Adding a fifth part needs no scrolling past anyone's settings: the button is in the window, in the toolbar.
        const add = page.getByRole('button', { name: 'Add a board' });
        await expect(add).toBeInViewport({ ratio: 1 });
        expect((await add.boundingBox())!.y).toBeLessThan((await page.locator('.ens-timeline').boundingBox())!.y);
    });

    test('a board that cannot join, and a file that is not a board, are refused in words and change nothing', async ({ page }) => {
        await open(page);
        await bring(page, TUNE);
        // A tune in three cannot join a tune in four.
        await expect(heads(page)).toHaveCount(1);
        await bring(page, WALTZ);
        await expect(told(page)).toHaveText('"waltz.json" was not added. This tune is written in 3 beats in a bar, and "Tune" in 4 beats in a bar. The parts of a piece share its time, so the two cannot be in one piece. Neither has been changed.');
        await expect(told(page)).toHaveClass(/refused/);
        expect(await names(page)).toEqual(['Tune']);
        // Of three files chosen together, the two that are boards are added and the one that is not is said.
        await page.locator('#ens input[type=file]').setInputFiles([
            { name: DRUM.name, mimeType: 'application/json', buffer: Buffer.from(DRUM.text) },
            { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Remember the claves on Tuesday.') },
            { name: BELLS.name, mimeType: 'application/json', buffer: Buffer.from(BELLS.text) },
        ]);
        await expect(heads(page)).toHaveCount(3);
        expect(await names(page)).toEqual(['Tune', 'Year 3 claves', 'Bells']);
        await expect(told(page)).toHaveText('"notes.txt" is not a See Song file. A part is a board saved from Create in Rhythm, Pitch or Notation.');
        await expect(said(page)).toHaveText('"Year 3 claves" is added. "Bells" is added. "notes.txt" is not a See Song file. A part is a board saved from Create in Rhythm, Pitch or Notation.');
        // What was told goes when the next thing is done.
        await nextBeat(page).click();
        await expect(told(page)).toHaveCount(0);
    });

    test('on the empty page, a file that is not a board is told where the page is, and there is still no piece', async ({ page }) => {
        await open(page);
        await page.locator('#ens input[type=file]').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a board.') }]);
        await expect(told(page)).toHaveText('"notes.txt" is not a See Song file. A part is a board saved from Create in Rhythm, Pitch or Notation.');
        expect(await told(page).evaluate((el) => !!el.closest('.ens-start'))).toBe(true);
        expect(await piece(page)).toBe(null);
        await expect(page.getByRole('button', { name: 'See an example piece' })).toBeVisible();
    });

    test('the page takes eight parts, and says so at the ninth; a piece undone to nothing can be done again', async ({ page }) => {
        await open(page);
        await bring(page, ...Array.from({ length: 9 }, () => BELLS));
        await expect(heads(page)).toHaveCount(8);
        await expect(told(page)).toHaveText('"My Pitch board.json" was not added: this page takes up to 8 parts in a piece.');
        const add = page.getByRole('button', { name: 'Add a board' });
        // Off, and still there to be reached: pressed, it says why in sight, and no file is asked for.
        await expect(add).toBeDisabled();
        await add.focus();
        await page.keyboard.press('Enter');
        await expect(told(page)).toHaveText('This page takes up to 8 parts in a piece. Take one out to add another.');
        await expect(add).toBeFocused();
        expect((await piece(page))!.parts).toHaveLength(8);
        // Eight lanes are still under the same ruler, each level with its head.
        await expectAligned(page, 8, 4, -9);
        // The lanes' names are beside them and not drawn in them: with no stave among them the first beat's column starts
        // at the lanes' own left edge.
        const lanesBox = (await page.locator('.ens-scroll').boundingBox())!;
        expect((await cell(page, 0, 0)).x - lanesBox.x).toBeLessThan(16);
        // A ninth cannot be made by copying either. Eight lanes are taller than the window; the settings of the part
        // chosen are in it all the same, at its foot, with nothing scrolled.
        await heads(page).first().locator('.ens-head-pick').click();
        await expect(inspector(page)).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        expect((await page.locator('.ens-timeline').boundingBox())!.height).toBeGreaterThan(COMPUTER.height);
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await expect(page.getByRole('menuitem', { name: 'Make a copy' })).toBeDisabled();
        await expect(page.getByRole('menuitem', { name: 'Remove' })).toBeEnabled();
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        const undo = page.getByRole('button', { name: 'Undo' });
        for (let i = 0; i < 8; i++) await undo.click();
        await expect(heads(page)).toHaveCount(0);
        await expect(page.getByRole('heading', { level: 2, name: 'Start with a saved board' })).toBeVisible();
        await expect(undo).toBeDisabled();
        await page.getByRole('button', { name: 'Redo' }).click();
        await expect(heads(page)).toHaveCount(1);
    });
});

test.describe('Ensemble: a narrow window', () => {
    test.use({ viewport: PHONE });

    test('the lanes come first, over the controls; a part\'s settings are a sheet over the foot of the window, which can be put away @smoke', async ({ page }) => {
        await open(page);
        await example(page);
        const timeline = (await page.locator('.ens-timeline').boundingBox())!;
        const transport = (await page.locator('.ens-transport').boundingBox())!;
        const settings = (await page.locator('.ens-settings').boundingBox())!;
        expect(timeline.y + timeline.height).toBeLessThanOrEqual(transport.y);
        expect(transport.y + transport.height).toBeLessThanOrEqual(settings.y);
        // Nothing spills off the side of the window.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        // Adding a part is in the window without scrolling, above the lanes.
        await expect(page.getByRole('button', { name: 'Add a board' })).toBeInViewport({ ratio: 1 });
        // The piece is longer than a phone is wide at the least a beat is drawn: Fit says so, and the lanes scroll.
        await page.getByRole('button', { name: 'Fit the whole piece in the window' }).scrollIntoViewIfNeeded();
        await page.getByRole('button', { name: 'Larger: less of the piece in the window' }).click();
        await page.getByRole('button', { name: 'Fit the whole piece in the window' }).click();
        await expect(said(page)).toHaveText('The piece is as small as it is drawn, and is longer than the window: scroll to see the rest.');
        expect((await zoomOf(page)).column).toBe(36);
        await step(page, 6);
        await expectAligned(page, 4, 8, 5);

        // The window made wide, as a phone turned on its side is: the lanes are a computer's height, and their heads with
        // them; and narrow again.
        await page.setViewportSize(COMPUTER);
        await settled(page);
        expect((await cell(page, 0, 0)).height).toBe(112);
        await expectAligned(page, 4, 8, 5);
        await page.setViewportSize(PHONE);
        await settled(page);
        expect((await cell(page, 0, 0)).height).toBe(96);
        await expectAligned(page, 4, 8, 5);

        // The last lane's settings: a sheet fixed to the foot of the window, as wide as it, with its lane in sight over it.
        await headOf(page, 'Fruit').click();
        const sheet = inspector(page);
        await expect(sheet).toBeVisible();
        const box = (await sheet.boundingBox())!;
        expect(await sheet.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
        expect(box.x).toBe(0);
        expect(box.width).toBe(PHONE.width);
        expect(Math.round(box.y + box.height)).toBe(PHONE.height);
        expect(box.height).toBeLessThanOrEqual(PHONE.height * 0.64 + 1);
        const head = (await headOf(page, 'Fruit').boundingBox())!;
        expect(head.y).toBeGreaterThanOrEqual(0);
        expect(head.y + head.height).toBeLessThanOrEqual(box.y + 1);
        // Its four settings are all in the window.
        for (const name of ['Name', 'Comes in on beat', 'When its music ends', 'Shown as']) await expect(field(page, name)).toBeInViewport({ ratio: 1 });
        // What the sheet covers can be scrolled up clear of it: the tempo, under the lanes, is reached with the sheet open.
        const tempoBox = page.getByLabel('Tempo');
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        expect((await tempoBox.boundingBox())!.y + (await tempoBox.boundingBox())!.height).toBeLessThanOrEqual((await sheet.boundingBox())!.y);
        expect((await tempoBox.boundingBox())!.y).toBeGreaterThanOrEqual(0);
        await page.evaluate(() => window.scrollTo(0, 0));
        // Changed from the sheet, as on a computer: the fruit rest to the end, then come in on beat three, and each is said.
        await field(page, 'When its music ends').selectOption({ label: 'Play once, then show rests' });
        await expect(said(page)).toHaveText('"Fruit": play once, then show rests.');
        await field(page, 'Comes in on beat').fill('3');
        await field(page, 'Comes in on beat').press('Enter');
        await expect(said(page)).toHaveText('"Fruit" comes in on beat 3.');
        expect((await piece(page))!.parts[3].entry).toEqual({ at: 2, whenShorter: 'silent' });
        await expect(sheet).toBeVisible();
        // A step that is refused is told in the sheet, where the control is.
        await field(page, 'Name').fill('Tune');
        await field(page, 'Name').press('Enter');
        await expect(told(page)).toHaveText('Another part is called "Tune". Each part needs a name of its own.');
        expect(await told(page).evaluate((el) => !!el.closest('.ens-inspector'))).toBe(true);
        await expect(told(page)).toBeInViewport({ ratio: 1 });
        // Put away: by its Close, and the lanes are whole again.
        await sheet.getByRole('button', { name: 'Close the settings of Fruit' }).click();
        await expect(sheet).toBeHidden();
        await expect(headOf(page, 'Fruit')).toBeFocused();
    });
});

for (const [name, viewport] of [['a computer', COMPUTER], ['a phone', PHONE]] as const) {
    test(`Ensemble on ${name}: everything pressed or typed in is at least 44 pixels each way, and named`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await open(page);
        const sized = async (where: string) => {
            const all = page.locator('#ens :is(button, a, select, input:not([type=file])):visible');
            const n = await all.count();
            expect(n, where).toBeGreaterThan(2);
            for (let i = 0; i < n; i++) {
                const el = all.nth(i);
                const box = (await el.boundingBox())!;
                const what = `${where}: ${await el.evaluate((e) => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30)}"`)}`;
                expect(box.width, what).toBeGreaterThanOrEqual(44);
                expect(box.height, what).toBeGreaterThanOrEqual(44);
                expect(await accessibleName(el), what).not.toBe('');
            }
        };
        await sized('the empty page');
        await example(page);
        await sized('the example');
        await headOf(page, 'Bells').click();
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await sized('a part chosen, its menu open');
    });
}

/** The picture on each lane's head, by its file's name without what a build adds to it. */
function headPictures(page: Page): Promise<string[]> {
    return page.locator('.ens-head-icon').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src.split('/').pop()!.replace(/-[\w-]{8}\.(png|jpg)$/, '.$1')));
}

/** What a control is called: its label, its aria-label, or its words. */
function accessibleName(el: Locator): Promise<string> {
    return el.evaluate((e) => {
        const labelled = e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.closest('label')?.textContent ?? e.textContent ?? '';
        return labelled.trim();
    });
}

test.describe('Ensemble: what a teacher is doing is not lost when the piece changes', () => {
    test.use({ viewport: COMPUTER });
    const DRUM = cardBoard('drum.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', instrument: 'drum' });
    const BELLS = cardBoard('bells.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' });

    test('Tab out of a box that was changed takes the change and goes on to the next control, forwards and back, in the settings and in the toolbar @smoke', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        await field(page, 'Name').focus();
        await retype(page, 'Chimes');
        await page.keyboard.press('Tab');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Chimes', 'Fruit']);
        await expect(field(page, 'Comes in on beat')).toBeFocused();
        await retype(page, '3');
        await page.keyboard.press('Tab');
        expect((await piece(page))!.parts[2].entry.at).toBe(2);
        await expect(field(page, 'When its music ends')).toBeFocused();
        // Backwards: from the name to the button before it.
        await field(page, 'Name').focus();
        await retype(page, 'Bars');
        await page.keyboard.press('Shift+Tab');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bars', 'Fruit']);
        await expect(inspector(page).getByRole('button', { name: 'Close the settings of Bars' })).toBeFocused();
        // A box that was not changed tabs on as any does.
        await field(page, 'Name').focus();
        await page.keyboard.press('Tab');
        await expect(field(page, 'Comes in on beat')).toBeFocused();
        // The toolbar, in a piece of cards, where the bars are a list to choose from.
        await open(page);
        await bring(page, DRUM, BELLS);
        await expect(heads(page)).toHaveCount(2);
        await page.getByLabel('Tempo').focus();
        await retype(page, '90');
        await page.keyboard.press('Tab');
        expect((await piece(page))!.tempo).toBe(90);
        await expect(page.getByLabel('Beats in a bar')).toBeFocused();
    });

    test('one press does what it is on, straight after typing in a box and with the menu open', async ({ page }) => {
        await open(page);
        await example(page);
        const heading = inspector(page).getByRole('heading', { level: 2 });
        // Typed in the name, then a press on another lane's head: the name is taken and that lane's settings open.
        await headOf(page, 'Bells').click();
        await field(page, 'Name').focus();
        await retype(page, 'Chimes');
        await pressAt(page, headOf(page, 'Tune'));
        await expect(heading).toHaveText('Tune');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Chimes', 'Fruit']);
        // Typed in the beat it comes in on, then a press on Close: the beat is taken and the settings are put away.
        await headOf(page, 'Chimes').click();
        await field(page, 'Comes in on beat').focus();
        await retype(page, '3');
        await pressAt(page, inspector(page).getByRole('button', { name: 'Close the settings of Chimes' }));
        await expect(inspector(page)).toBeHidden();
        expect((await piece(page))!.parts[2].entry.at).toBe(2);
        // Typed in the name, then a press on the lanes' drawing: the name is taken and the lane pressed is chosen.
        await headOf(page, 'Chimes').click();
        await field(page, 'Name').focus();
        await retype(page, 'Bells');
        const fruit = await cell(page, 3, 2);
        await page.mouse.click(fruit.x + fruit.width / 2, fruit.top + fruit.height / 2);
        await expect(heading).toHaveText('Fruit');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        // With the menu open, a press on another head puts the menu away and opens that lane's settings; on Close, closes.
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await expect(page.getByRole('menu')).toBeVisible();
        await pressAt(page, headOf(page, 'Drum'));
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(heading).toHaveText('Drum');
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await pressAt(page, inspector(page).getByRole('button', { name: 'Close the settings of Drum' }));
        await expect(inspector(page)).toBeHidden();
    });

    test('Undo by the keyboard takes back a change that was typed, with the focus still in its box; while something is being typed the keys are the box\'s own', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        const comes = field(page, 'Comes in on beat');
        await comes.fill('1');
        await comes.press('Enter');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        await expect(comes).toBeFocused();
        await page.keyboard.press('ControlOrMeta+z');
        expect((await piece(page))!.parts[2].entry.at).toBe(4);
        await expect(comes).toHaveValue('5');
        await expect(comes).toBeFocused();
        await expect(said(page)).toHaveText('Undone.');
        await page.keyboard.press('ControlOrMeta+y');
        expect((await piece(page))!.parts[2].entry.at).toBe(0);
        await expect(comes).toHaveValue('1');
        // A name, the same.
        await field(page, 'Name').fill('Chimes');
        await field(page, 'Name').press('Enter');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Chimes', 'Fruit']);
        await page.keyboard.press('ControlOrMeta+z');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        await expect(field(page, 'Name')).toHaveValue('Bells');
        // The tempo: the piece's tempo goes back with the box, and leaving the box then is no new step.
        const tempo = page.getByLabel('Tempo');
        await tempo.fill('100');
        await tempo.press('Enter');
        expect((await piece(page))!.tempo).toBe(100);
        const before = await steps(page);
        await page.keyboard.press('ControlOrMeta+z');
        expect((await piece(page))!.tempo).toBe(80);
        await expect(tempo).toHaveValue('80');
        await page.getByLabel('Name of the piece').focus();
        expect(await steps(page)).toEqual({ undo: before.undo - 1, redo: before.redo + 1 });
        // While something is typed and not yet taken, the keys do not reach the piece.
        await tempo.focus();
        await retype(page, '12');
        const typing = await steps(page);
        await page.keyboard.press('ControlOrMeta+z');
        expect(await steps(page)).toEqual(typing);
        expect((await piece(page))!.tempo).toBe(80);
    });

    test('Escape takes back what is being typed and nothing else; then it puts the settings away, and moves the focus only from inside them', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        const title = page.getByLabel('Name of the piece');
        await title.focus();
        await page.keyboard.press('End');
        await page.keyboard.type(' for Friday');
        await page.keyboard.press('Escape');
        // Not taken as the piece's name, the settings still open, the focus where it was.
        await expect(title).toHaveValue('Example piece');
        expect((await piece(page))!.title).toBe('Example piece');
        await expect(inspector(page)).toBeVisible();
        await expect(title).toBeFocused();
        expect((await steps(page)).undo).toBe(1);
        // Again, with nothing typed: the settings are put away, and the focus stays in the box it was in.
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        await expect(title).toBeFocused();
        // From a button of the toolbar, the same.
        await headOf(page, 'Bells').click();
        await nextBeat(page).focus();
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        await expect(nextBeat(page)).toBeFocused();
        // From inside the settings, the focus goes to their lane's head: where it was is gone.
        await headOf(page, 'Bells').click();
        await field(page, 'Name').focus();
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        await expect(headOf(page, 'Bells')).toBeFocused();
        // In a box of the settings with something typed: taken back first, the settings still open.
        await headOf(page, 'Bells').click();
        await field(page, 'Name').focus();
        await retype(page, 'Chimes');
        await page.keyboard.press('Escape');
        await expect(field(page, 'Name')).toHaveValue('Bells');
        await expect(field(page, 'Name')).toBeFocused();
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
    });

    test('settings opened from a lane\'s head with the keyboard take the focus, and Escape gives it back to the head; a press of the mouse leaves it on the head', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Drum').focus();
        await page.keyboard.press('Enter');
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Drum');
        // The first of the four lanes: its settings are not four heads, the lanes and a toolbar away by Tab.
        await expect(inspector(page).getByRole('button', { name: 'Move, copy or remove' })).toBeFocused();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expect(field(page, 'Name')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(inspector(page)).toBeHidden();
        await expect(headOf(page, 'Drum')).toBeFocused();
        // Space, the same; and the head pressed again by the keyboard puts them away with the focus still on it.
        await page.keyboard.press('Space');
        await expect(inspector(page).getByRole('button', { name: 'Move, copy or remove' })).toBeFocused();
        await headOf(page, 'Drum').focus();
        await page.keyboard.press('Enter');
        await expect(inspector(page)).toBeHidden();
        await expect(headOf(page, 'Drum')).toBeFocused();
        // By the mouse the focus stays on the head that was pressed.
        await headOf(page, 'Tune').click();
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Tune');
        await expect(headOf(page, 'Tune')).toBeFocused();
    });

    test('a button that switches itself off keeps the focus, and pressed again says why it does nothing', async ({ page }) => {
        await open(page);
        await example(page);
        await nextBeat(page).focus();
        for (let i = 0; i < 8; i++) await page.keyboard.press('Enter');
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        await expect(nextBeat(page)).toBeDisabled();
        await expect(nextBeat(page)).toBeFocused();
        // It looks off, as well as being said to be; a button that has something to do does not.
        const strength = (button: Locator) => button.evaluate((b) => Number(getComputedStyle(b).opacity));
        expect(await strength(nextBeat(page))).toBeLessThan(1);
        expect(await strength(page.getByRole('button', { name: 'Back a beat' }))).toBe(1);
        await page.keyboard.press('Enter');
        await expect(said(page)).toHaveText('This is the last beat of the piece.');
        await expect(beatLabel(page)).toHaveText('Beat 8 of 8');
        const toStart = page.getByRole('button', { name: 'To the start: before the first beat' });
        await toStart.focus();
        await page.keyboard.press('Enter');
        await expect(beatLabel(page)).toHaveText('Before beat 1 of 8');
        await expect(toStart).toBeDisabled();
        await expect(toStart).toBeFocused();
        // Larger, to the largest it is drawn.
        const larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
        await larger.focus();
        for (let i = 0; i < 8; i++) await page.keyboard.press('Enter');
        await expect(larger).toBeDisabled();
        await expect(larger).toBeFocused();
        await expect(said(page)).toHaveText('The piece is as large as it is drawn.');
        // Redo at the last step, and Undo back to no piece.
        await page.getByRole('button', { name: 'Fit the whole piece in the window' }).click();
        const undo = page.getByRole('button', { name: 'Undo' }), redo = page.getByRole('button', { name: 'Redo' });
        await undo.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('heading', { level: 2, name: 'Start with a saved board' })).toBeVisible();
        await expect(undo).toBeDisabled();
        await expect(undo).toBeFocused();
        await redo.focus();
        await page.keyboard.press('Enter');
        await expect(heads(page)).toHaveCount(4);
        await expect(redo).toBeDisabled();
        await expect(redo).toBeFocused();
        // The toolbar's "Add a board" has the focus when the piece is undone to nothing by the keyboard: it goes out of
        // sight, and the focus goes to the one on the empty page.
        await page.getByRole('button', { name: 'Add a board' }).focus();
        await page.keyboard.press('ControlOrMeta+z');
        await expect(page.locator('.ens-start').getByRole('button', { name: 'Add a board' })).toBeFocused();
    });

    test('a piece of one part: its menu takes the focus when it is opened; Escape, or Tab out of it, puts it away', async ({ page }) => {
        await open(page);
        await bring(page, BELLS);
        await expect(heads(page)).toHaveCount(1);
        await heads(page).first().locator('.ens-head-pick').click();
        const menu = inspector(page).getByRole('button', { name: 'Move, copy or remove' });
        await menu.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menu')).toBeVisible();
        // Neither move can be made in a piece of one lane: the focus is on the first choice that can.
        await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled();
        await expect(page.getByRole('menuitem', { name: 'Move down' })).toBeDisabled();
        await expect(page.getByRole('menuitem', { name: 'Make a copy' })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('menuitem', { name: 'Remove' })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('menuitem', { name: 'Make a copy' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(menu).toBeFocused();
        await expect(inspector(page)).toBeVisible();
        // Tab out of it puts it away, and the focus goes on to what is next.
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menuitem', { name: 'Make a copy' })).toBeFocused();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(inspector(page).getByRole('button', { name: 'Close the settings of Bells' })).toBeFocused();
        // Open, with the focus taken elsewhere by a press: Escape puts the menu away first, then the settings.
        await menu.click();
        await expect(page.getByRole('menu')).toBeVisible();
        await menu.focus();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(inspector(page)).toBeVisible();
        await expect(menu).toBeFocused();
    });

    test('a part that cannot be taken out says which part is in the way, in its settings, which stay open', async ({ page }) => {
        await open(page);
        await example(page);
        // The bells repeat from beat five. Without the tune, the fruit's four beats would be all the piece.
        await headOf(page, 'Bells').click();
        await field(page, 'When its music ends').selectOption({ label: 'Repeat' });
        expect((await piece(page))!.parts[2].entry.whenShorter).toBe('ostinato');
        await headOf(page, 'Tune').click();
        await inspector(page).getByRole('button', { name: 'Move, copy or remove' }).click();
        await page.getByRole('menuitem', { name: 'Remove' }).click();
        await expect(told(page)).toHaveText('"Bells" repeats and comes in on beat 5, and the piece would then end after beat 4: "Bells" would never be heard. Bring "Bells" in earlier, or let it play once, first.');
        await expect(told(page)).toHaveClass(/refused/);
        expect(await told(page).evaluate((el) => el.closest('.ens-inspector') !== null)).toBe(true);
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('Tune');
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit']);
        await expect(page.getByRole('menu')).toBeHidden();
        await expect(inspector(page).getByRole('button', { name: 'Move, copy or remove' })).toBeFocused();
    });

    test('a change that changes nothing is not a step: nothing is said to have been done, and Undo has nothing more to take', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        const before = await steps(page);
        await field(page, 'Name').focus();
        await page.keyboard.press('End');
        await page.keyboard.type(' ');
        await page.keyboard.press('Enter');
        await expect(field(page, 'Name')).toHaveValue('Bells');
        await expect(said(page)).toHaveText('');
        const tempo = page.getByLabel('Tempo');
        await tempo.fill('080');
        await tempo.press('Enter');
        await expect(tempo).toHaveValue('80');
        await field(page, 'Comes in on beat').fill('05');
        await field(page, 'Comes in on beat').press('Enter');
        await expect(field(page, 'Comes in on beat')).toHaveValue('5');
        await page.getByLabel('Name of the piece').fill(' Example  piece ');
        await page.getByLabel('Name of the piece').press('Enter');
        await expect(page.getByLabel('Name of the piece')).toHaveValue('Example piece');
        expect(await steps(page)).toEqual(before);
        // One Undo is the example itself.
        await page.getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByRole('heading', { level: 2, name: 'Start with a saved board' })).toBeVisible();
    });
});

test.describe('Ensemble: the timeline in the window', () => {
    test.use({ viewport: COMPUTER });

    test('"To the start" brings the start of the piece into the window', async ({ page }) => {
        await open(page);
        await example(page);
        const larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
        await larger.click();
        await larger.click();
        await step(page, 8);
        await settled(page);
        const lanes = (await page.locator('.ens-scroll').boundingBox())!;
        expect((await cell(page, 0, 0)).x, 'scrolled to the last beat, the first is out of the window').toBeLessThan(lanes.x);
        await page.getByRole('button', { name: 'To the start: before the first beat' }).click();
        await settled(page);
        expect(await page.locator('.ens-scroll').evaluate((el) => el.scrollLeft)).toBe(0);
        expect((await cell(page, 0, 0)).x).toBeGreaterThanOrEqual(lanes.x);
    });

    test('Fit is the window\'s width and no wider: the lanes have nothing to scroll, at every width', async ({ page }) => {
        await open(page);
        await example(page);
        for (const width of [1280, 1203, 1100, 1024, 1001, 900, 833, 760]) {
            await page.setViewportSize({ width, height: 800 });
            await settled(page);
            expect((await zoomOf(page)).fitted).toBe(true);
            expect(await page.locator('.ens-scroll').evaluate((el) => el.scrollWidth - el.clientWidth), `at ${width} wide`).toBe(0);
        }
        await page.getByRole('button', { name: 'Fit the whole piece in the window' }).click();
        await expect(said(page)).toHaveText('The whole piece is in the window.');
    });

    test('the playhead is seen down a stave too, while its part waits and once it has finished part-way through a bar', async ({ page }) => {
        await open(page);
        await example(page);
        /** How many of nine places down a lane, in a beat's column, are the playhead's yellow. */
        const litDown = async (lane: number, beat: number) => {
            const c = await cell(page, lane, beat);
            let n = 0;
            for (let i = 1; i <= 9; i++) if (lit(await pixel(page, c.x + 4, c.top + (c.height * i) / 10))) n++;
            return n;
        };
        // The tune comes in on beat five: on beat two it waits, and its white paper lies over the lane.
        await headOf(page, 'Tune').click();
        await field(page, 'Comes in on beat').fill('5');
        await field(page, 'Comes in on beat').press('Enter');
        await inspector(page).getByRole('button', { name: 'Close the settings of Tune' }).click();
        await step(page, 2);
        await api(page, 'ready');
        await settled(page);
        expect(await litDown(1, 1), 'down the tune\'s lane on beat two').toBeGreaterThanOrEqual(8);
        expect(await litDown(1, 2), 'the beat after is not lit').toBe(0);
        // (In a lane of cards the playhead is round the beat's card, which is drawn over it: above and below.)
        expect(await litDown(0, 1), 'down the drum\'s lane on beat two').toBeGreaterThanOrEqual(2);
        // The bells on the stave from beat two have finished after beat five: on beat seven nothing is written, and the
        // playhead is down their paper.
        await page.getByRole('button', { name: 'Undo' }).click();
        await headOf(page, 'Bells').click();
        await field(page, 'Shown as').selectOption({ label: 'The stave' });
        await field(page, 'Comes in on beat').fill('2');
        await field(page, 'Comes in on beat').press('Enter');
        await inspector(page).getByRole('button', { name: 'Close the settings of Bells' }).click();
        await page.getByRole('button', { name: 'To the start: before the first beat' }).click();
        await step(page, 7);
        await api(page, 'ready');
        await settled(page);
        await expect(page.locator('#ens-now li').nth(2)).toHaveText('Bells: has finished');
        expect(await litDown(2, 6), 'down the bells\' lane on beat seven').toBeGreaterThanOrEqual(8);
    });

    test('a window a little wider than a phone: the settings of a part stay inside it, and the page does not scroll sideways', async ({ page }) => {
        for (const width of [701, 712, 744, 820]) {
            await page.setViewportSize({ width, height: 800 });
            await open(page);
            await example(page);
            await headOf(page, 'Bells').click();
            const sheet = (await inspector(page).boundingBox())!;
            for (const name of ['Name', 'Comes in on beat', 'When its music ends', 'Shown as']) {
                const box = (await field(page, name).boundingBox())!;
                expect(box.x + box.width, `${name} at ${width} wide`).toBeLessThanOrEqual(sheet.x + sheet.width);
                expect(box.width, `${name} at ${width} wide`).toBeGreaterThanOrEqual(120);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `at ${width} wide`).toBe(0);
        }
    });

    test('eight lanes on a laptop: the beat buttons stay in the window while the lanes are scrolled under them', async ({ page }) => {
        const BELLS = cardBoard('bells.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' });
        await page.setViewportSize({ width: 1366, height: 768 });
        await open(page);
        await bring(page, ...Array.from({ length: 8 }, () => BELLS));
        await expect(heads(page)).toHaveCount(8);
        await heads(page).last().locator('.ens-head-pick').click();
        await settled(page);
        expect(await page.evaluate(() => window.scrollY), 'the page has scrolled to the last lane').toBeGreaterThan(100);
        await expect(nextBeat(page)).toBeInViewport({ ratio: 1 });
        await expect(heads(page).last()).toBeInViewport({ ratio: 1 });
        // The lane chosen is clear of the toolbar's line above it and of its settings below it.
        const bar = (await page.locator('.ens-controls').boundingBox())!, head = (await heads(page).last().boundingBox())!, sheet = (await inspector(page).boundingBox())!;
        expect(head.y).toBeGreaterThanOrEqual(bar.y + bar.height);
        expect(head.y + head.height).toBeLessThanOrEqual(sheet.y);
        // The first lane, with the page scrolled so that its top is behind the toolbar's line and its foot is in sight,
        // pressed where it can be seen: it is brought down clear of the line, which stays over the lanes.
        await page.evaluate(() => window.scrollBy(0, document.querySelector('.ens-head')!.getBoundingClientRect().top - 20));
        await settled(page);
        const behind = (await heads(page).first().boundingBox())!;
        expect(Math.round(behind.y)).toBe(20);
        expect(behind.y).toBeLessThan(bar.y + bar.height);
        await page.mouse.click(behind.x + behind.width / 2, behind.y + behind.height - 12);
        await expect(inspector(page).getByRole('heading', { level: 2 })).toHaveText('bells');
        await settled(page);
        const top = (await heads(page).first().boundingBox())!, line = (await page.locator('.ens-controls').boundingBox())!;
        expect(top.y, 'the first lane is under the toolbar\'s line, not behind it').toBeGreaterThanOrEqual(line.y + line.height);
        await nextBeat(page).click();
        await expect(beatLabel(page)).toHaveText('Beat 1 of 4');
    });
});

test.describe('Ensemble: files as a teacher has them', () => {
    test.use({ viewport: COMPUTER });
    const BELLS = cardBoard(savedName('My Pitch board'), 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' });

    test('boards under the names Save gives their files: one still under its kind\'s usual title is called what it is, and one a teacher named is called that, as it was typed', async ({ page }) => {
        await open(page);
        const claves = cardBoard(savedName('Year 3 claves'), 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'Year 3 claves', instrument: 'claves' });
        const samba = cardBoard(savedName('Class 4\'s samba!', 'save-all'), 'rhythm', [['beet'], ['cherry']], { title: 'Class 4\'s samba!' });
        expect([BELLS.name, claves.name, samba.name]).toEqual(['My_Pitch_board_project.json', 'Year_3_claves_project.json', 'Class_4_s_samba.seesong']);
        await bring(page, BELLS, claves, samba);
        await expect(heads(page)).toHaveCount(3);
        expect(await names(page)).toEqual(['Bells', 'Year 3 claves', 'Class 4\'s samba!']);
        // A second copy the browser numbered is the same board again, and is told from the first by a number of the page's own.
        await bring(page, { ...claves, name: 'Year_3_claves_project (1).json' });
        await expect(heads(page)).toHaveCount(4);
        expect(await names(page)).toEqual(['Bells', 'Year 3 claves', 'Class 4\'s samba!', 'Year 3 claves 2']);
    });

    test('a board made in Create and saved there with Save, and with Save all: each file, as the app wrote and named it, is a part called what it is', async ({ page }) => {
        test.setTimeout(180_000);
        await page.goto('/resource-creator-rhythm/');
        await page.waitForFunction(() => !!(window as any).__seesongTest);
        await page.evaluate(() => (window as any).__seesongTest.ready);
        for (const name of ['Beet', 'Cherry', 'Shh']) await page.locator('#resource-tray').getByRole('button', { name: new RegExp(`^Place ${name}\\b`) }).click();
        await page.locator('#btn-make-video').click();
        await expect(page.locator('#result-view')).toBeVisible({ timeout: 30_000 });
        const json = await captureDownload(page, () => page.locator('#btn-global-save').click());
        const pkg = await saveAll(page);
        // The names the app gives: nothing here chose them, and they are the ones the other tests take Save to give.
        expect(json.name).toBe('My_Rhythm_board_project.json');
        expect(pkg.name).toBe('My_Rhythm_board.seesong');
        expect([savedName('My Rhythm board'), savedName('My Rhythm board', 'save-all')]).toEqual([json.name, pkg.name]);

        await open(page);
        await page.locator('#ens input[type=file]').setInputFiles([
            { name: json.name, mimeType: 'application/json', buffer: json.buffer },
            { name: pkg.name, mimeType: 'application/octet-stream', buffer: pkg.buffer },
        ]);
        await expect(heads(page)).toHaveCount(2);
        expect(await names(page)).toEqual(['Fruit', 'Fruit 2']);
        await expect(said(page)).toHaveText('"Fruit" is added. "Fruit 2" is added.');
        expect((await piece(page))!.parts.map((p) => p.shown)).toEqual([{ as: 'cards', set: 'rhythm' }, { as: 'cards', set: 'rhythm' }]);
        await headOf(page, 'Fruit').click();
        await expect(inspector(page).locator('.ens-kind')).toHaveText('Fruit characters, 3 beats. From the file "My_Rhythm_board_project.json".');
    });

    test('a file dropped on the page is taken as a board to add, wherever it is dropped, and is never left for the browser to open in the tab', async ({ page }) => {
        await open(page);
        const file = { files: [{ name: BELLS.name, mimeType: 'application/json' }] };
        // On the empty page, and on every part of the page with a piece on it: both the drag over and the drop are taken.
        expect(await dragOutcome(page, 'body', file)).toEqual({ over: true, drop: true });
        expect(await dragOutcome(page, '.ens-start', file)).toEqual({ over: true, drop: true });
        await example(page);
        for (const where of ['body', 'canvas.ens-canvas', '.ens-head', '.ens-bar', '.ens-controls']) expect(await dragOutcome(page, where, file), where).toEqual({ over: true, drop: true });
        // What was dropped so far was not a board (a file of one letter): each was refused in words, and the piece is as it was.
        await api(page, 'brought');
        await expect(told(page)).toContainText('is not a See Song file');
        await expect(heads(page)).toHaveCount(4);
        // A real board, dropped on the lanes, is the fifth part.
        await page.evaluate(({ name, text }) => {
            const data = new DataTransfer();
            data.items.add(new File([text], name, { type: 'application/json' }));
            const lanes = document.querySelector('canvas.ens-canvas')!;
            for (const type of ['dragenter', 'dragover', 'drop']) lanes.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
        }, { name: BELLS.name, text: BELLS.text });
        await expect(heads(page)).toHaveCount(5);
        expect(await names(page)).toEqual(['Drum', 'Tune', 'Bells', 'Fruit', 'Bells 2']);
        // Something dragged that is not a file (words from another page) is none of the page's business.
        expect(await dragOutcome(page, 'body', { text: 'some words' })).toEqual({ over: false, drop: false });
    });

    test('two sets of boards given one straight after the other are read one set at a time: the piece takes eight, and each of the others is told', async ({ page }) => {
        await open(page);
        const five = Array.from({ length: 5 }, (_, i) => ({ name: savedName(`Group ${i + 1}`), text: BELLS.text }));
        // Both sets in the same moment, as two drops one on top of the other: the second is given before any file of
        // the first has been read. (Two choosings one after the other leave time for the first to be read whole.)
        await page.evaluate((files) => {
            for (let set = 0; set < 2; set++) {
                const data = new DataTransfer();
                for (const f of files) data.items.add(new File([f.text], f.name, { type: 'application/json' }));
                document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
            }
        }, five);
        await api(page, 'brought');
        await expect(heads(page)).toHaveCount(8);
        expect((await piece(page))!.parts).toHaveLength(8);
        await expect(told(page)).toHaveText('"Group_4_project.json" was not added: this page takes up to 8 parts in a piece. "Group_5_project.json" was not added: this page takes up to 8 parts in a piece.');
        expect(await names(page)).toEqual(['Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Group 1 2', 'Group 2 2', 'Group 3 2']);
    });

    test('with a piece on the page the browser is asked to check before the page is left any other way; with none, and after "Leave", it is not', async ({ page }) => {
        await open(page);
        const asks = () => page.evaluate(() => {
            const leaving = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(leaving);
            return leaving.defaultPrevented;
        });
        expect(await asks(), 'with no piece').toBe(false);
        await example(page);
        expect(await asks(), 'with the example on the page').toBe(true);
        // The real thing: the page told to load again, the browser asks, and staying keeps the piece. (The first time it
        // asks, the answer here is to stay; were it to ask again, to go, so that a second asking is seen and not waited on.)
        const asked: string[] = [];
        page.on('dialog', (dialog) => { asked.push(dialog.type()); void (asked.length === 1 ? dialog.dismiss() : dialog.accept()); });
        await page.evaluate(() => { setTimeout(() => location.reload(), 0); });
        await expect.poll(() => asked).toEqual(['beforeunload']);
        await expect(heads(page)).toHaveCount(4);
        // Undone back to nothing, there is nothing on show to lose.
        await page.getByRole('button', { name: 'Undo' }).click();
        expect(await asks(), 'undone to no piece').toBe(false);
        await page.getByRole('button', { name: 'Redo' }).click();
        // The page's own way out asks in its own words, and "Leave" is not asked twice.
        await page.getByRole('link', { name: 'Back to the start menu' }).click();
        await page.getByRole('button', { name: 'Leave' }).click();
        await page.waitForURL((url) => url.pathname === '/');
        expect(asked, 'the browser asked once, at the reload, and not again at "Leave"').toEqual(['beforeunload']);
    });

    test('a note that is about hearing the piece is not shown on a page where nothing is heard yet', async ({ page }) => {
        // A drum counted in for two beats, then a tune in four: the piece's count-in is not a whole bar, which the model
        // notes for whoever plays it (test/unit/arrangement.test.ts). Nothing is counted in here.
        const drum = cardBoard('drum.json', 'syllables', [['ta'], ['ta-di'], ['ta-a']], { title: 'My Syllable board', instrument: 'drum', countIn: 2 });
        await open(page);
        await bring(page, drum, staveBoard('tune.json', RELEASE_TUNE));
        await expect(heads(page)).toHaveCount(2);
        const shown = (await piece(page)) as unknown as { countIn: number; time: number };
        expect([shown.countIn, shown.time]).toEqual([2, 4]);
        await expect(page.locator('.ens-notes li')).toHaveCount(0);
        // A note about what is seen is shown: bells with do on C beside the tune in G.
        await bring(page, BELLS);
        await expect(page.locator('.ens-notes li')).toHaveText(['The tunes of this piece are not in one key: "tune" is in G major; "Bells" has do on C. Nothing has been moved: each sounds where its own music puts it.']);
    });
});

test.describe('Ensemble: a narrow window, used', () => {
    test.use({ viewport: PHONE });

    test('every choice of a part\'s menu can be seen and pressed: it is laid in the sheet, which scrolls what does not fit', async ({ page }) => {
        await open(page);
        await example(page);
        await headOf(page, 'Bells').click();
        const sheet = inspector(page);
        await sheet.getByRole('button', { name: 'Move, copy or remove' }).click();
        await expect(page.getByRole('menu')).toBeVisible();
        const reached = () => page.locator('.ens-menu-item').evaluateAll((all) => all.map((b) => {
            const r = b.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return `${b.textContent}: ${top === b ? 'reached' : 'cut off'}`;
        }));
        expect(await reached()).toEqual(['Move up: reached', 'Move down: reached', 'Make a copy: reached', 'Remove: reached']);
        // Each is inside the sheet and inside the window.
        const box = (await sheet.boundingBox())!;
        for (const item of await page.locator('.ens-menu-item').all()) {
            const r = (await item.boundingBox())!;
            expect(r.y).toBeGreaterThanOrEqual(box.y);
            expect(r.y + r.height).toBeLessThanOrEqual(PHONE.height);
            expect(r.x + r.width).toBeLessThanOrEqual(PHONE.width);
        }
        // Pressed with a finger's press, each does what it says.
        await pressAt(page, page.getByRole('menuitem', { name: 'Move up' }));
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Tune', 'Fruit']);
        await sheet.getByRole('button', { name: 'Move, copy or remove' }).click();
        await pressAt(page, page.getByRole('menuitem', { name: 'Make a copy' }));
        expect(await names(page)).toEqual(['Drum', 'Bells', 'Bells 2', 'Tune', 'Fruit']);
        await sheet.getByRole('button', { name: 'Move, copy or remove' }).click();
        await pressAt(page, page.getByRole('menuitem', { name: 'Move down' }));
        expect(await names(page)).toEqual(['Drum', 'Bells 2', 'Bells', 'Tune', 'Fruit']);
        await sheet.getByRole('button', { name: 'Move, copy or remove' }).click();
        await pressAt(page, page.getByRole('menuitem', { name: 'Remove' }));
        expect(await names(page)).toEqual(['Drum', 'Bells 2', 'Tune', 'Fruit']);
        await expect(sheet).toBeHidden();
    });

    test('the page is read and tabbed through in the order it is seen: the lanes, then the beat shown, then the piece\'s settings; and back again on a wide window, the focus kept', async ({ page }) => {
        await open(page);
        await example(page);
        const order = () => page.evaluate(() => {
            const tops = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top;
            const inPage = [...document.querySelectorAll('.ens-timeline, .ens-transport, .ens-settings')].map((e) => e.className.replace('ens-', ''));
            const onScreen = ['timeline', 'transport', 'settings'].sort((a, b) => tops(`.ens-${a}`) - tops(`.ens-${b}`));
            return { inPage, onScreen };
        });
        expect(await order()).toEqual({ inPage: ['timeline', 'transport', 'settings'], onScreen: ['timeline', 'transport', 'settings'] });
        // Tab from the last lane's head goes down the page: the lanes' drawing, then the beat buttons.
        await headOf(page, 'Fruit').focus();
        await page.keyboard.press('Tab');
        expect(await focused(page)).toBe('div "The beats of the piece. Scroll to see more of it."');
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name: 'To the start: before the first beat' })).toBeFocused();
        // A window made wide: the toolbar's line is over the lanes again, in the page as on the screen, and what had the focus has it.
        await page.getByLabel('Tempo').focus();
        await page.setViewportSize(COMPUTER);
        await settled(page);
        expect(await order()).toEqual({ inPage: ['transport', 'settings', 'timeline'], onScreen: ['transport', 'settings', 'timeline'] });
        await expect(page.getByLabel('Tempo')).toBeFocused();
        await page.setViewportSize(PHONE);
        await settled(page);
        expect((await order()).inPage).toEqual(['timeline', 'transport', 'settings']);
        await expect(page.getByLabel('Tempo')).toBeFocused();
    });
});
