// A rhythm written on one line in Ensemble, with the untuned percussion it is played on under it (src/notation/
// rhythm-line.ts for the line itself, src/lanes/draw.ts for its lane, src/teach/arrangement.ts for which parts have one).
//
// (Asked for by the owner on 29 December 2026: until then a rhythm in Ensemble was a row of cards, and nothing in its lane
// said what it was played on.)
//
// Where each note, beam and rest is on the line is tested on the scene (test/unit/rhythm-line.test.ts), and what the lane
// draws, on a recording canvas (test/unit/lanes-parts.test.ts). Here: that the page shows it, in the picture the browser
// has drawn; that a teacher can put a rhythm's cards back and take them away again; and that a piece kept or saved before
// there was a line opens as it was left.
import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { captureDownload } from './support/app';
import { cardBoard, type SavedBoard } from './support/boards';

const KEPT = 'seesong.ensemble.piece';
const COMPUTER = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };

interface Cell { x: number; width: number; top: number; height: number }
interface Piece { version: number; title: string; tempo: number; parts: { name: string; shown: unknown; sound: { voice: string } }[] }
interface Box { left: number; right: number; top: number; bottom: number }

const api = <T>(page: Page, name: string, ...args: unknown[]): Promise<T> =>
    page.evaluate(([n, a]) => (window as any).__seesongTest.ensemble[n as string](...(a as unknown[])), [name, args] as const);
const piece = (page: Page) => api<Piece>(page, 'piece');
const cell = (page: Page, lane: number, beat: number) => api<Cell>(page, 'cell', lane, beat);
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
/** The lanes as they are drawn now, as a picture. */
const drawing = async (page: Page) => { await api(page, 'ready'); await settled(page); return api<string>(page, 'shown'); };
/** The piece as this device keeps it. */
const kept = (page: Page): Promise<Piece> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).piece, KEPT);
const ready = (page: Page) => page.waitForFunction(() => !!(window as any).__seesongTest?.ensemble);

const heads = (page: Page) => page.locator('.ens-head');
const headOf = (page: Page, name: string) => page.locator('.ens-head-pick').filter({ has: page.locator('.ens-head-name', { hasText: new RegExp(`^${name}$`) }) });
const said = (page: Page) => page.locator('#ens-said');
const field = (page: Page, name: string) => page.locator('.ens-inspector').getByLabel(name, { exact: true });
/** The picture on a lane's head, by the name of its file. */
const pictureOf = (page: Page, name: string) => headOf(page, name).locator('.ens-head-icon').evaluate((img) => (img as HTMLImageElement).src.split('/').pop()!.replace(/-[\w-]{8}\.(png|jpg)$/, '.$1'));

async function open(page: Page): Promise<void> {
    await page.goto('/ensemble/');
    await ready(page);
}
/** The piece the tests are run on, opened by the Example tile (the page is told first that the tile opens it, not the song). */
async function example(page: Page): Promise<void> {
    await open(page);
    await page.evaluate(() => (window as any).__seesongTest.ensemble.fixture());
    await page.getByRole('button', { name: 'Example: see a song for several groups' }).click();
    await expect(heads(page)).toHaveCount(4);
}
async function bring(page: Page, ...boards: readonly SavedBoard[]): Promise<void> {
    const before = await heads(page).count();
    await page.locator('#ens input[type=file][multiple]').setInputFiles(boards.map((b) => ({ name: b.name, mimeType: 'application/json', buffer: Buffer.from(b.text) })));
    await expect(heads(page)).toHaveCount(before + boards.length);
}
/** A part's settings, with its name, look and sound open. */
async function settingsOf(page: Page, name: string): Promise<void> {
    const pick = headOf(page, name), more = page.locator('.ens-inspector').getByRole('button', { name: 'Settings: name, look and sound' });
    if ((await pick.getAttribute('aria-expanded')) !== 'true') await pick.click();
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    await expect(field(page, 'Shown as')).toBeVisible();
}

/** The dark strokes met going down the drawing of a lane in the middle of one of its beats, inside the lane's edges: where each begins, from the lane's top. */
async function strokesDown(page: Page, lane: number, beat: number): Promise<number[]> {
    const c = await cell(page, lane, beat);
    return page.evaluate(([x, from, to]) => {
        const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!, box = canvas.getBoundingClientRect(), k = canvas.width / box.width;
        const top = Math.round((from - box.top) * k), n = Math.round((to - from) * k);
        const d = canvas.getContext('2d')!.getImageData(Math.round((x - box.left) * k), top, 1, n).data, starts: number[] = [];
        for (let i = 0, dark = false; i < n; i++) {
            const now = d[i * 4] < 160;
            if (now && !dark) starts.push(i / k);
            dark = now;
        }
        return starts;
    }, [c.x + c.width / 2, c.top + 8, c.top + c.height - 8] as const);
}

/**
 * Where two pictures of the lanes differ, as one box on the page; null where they are the same. A dot counts where one of its
 * colours differs by more than `by` (of 255).
 */
function between(page: Page, one: string, other: string, by = 0): Promise<Box | null> {
    return page.evaluate(async ([a, b, by]) => {
        const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!, box = canvas.getBoundingClientRect(), k = canvas.width / box.width;
        const read = async (src: string) => {
            const image = new Image();
            image.src = src;
            await image.decode();
            const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, image.width, image.height);
        };
        const [p, q] = [await read(a), await read(b)];
        if (p.width !== q.width || p.height !== q.height) throw new Error('two pictures of different sizes');
        let left = Infinity, top = Infinity, right = -1, bottom = -1;
        for (let i = 0; i < p.data.length; i += 4) {
            if ([0, 1, 2].every((c) => Math.abs(p.data[i + c] - q.data[i + c]) <= by)) continue;
            const x = (i / 4) % p.width, y = Math.floor(i / 4 / p.width);
            [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x + 1), Math.min(top, y), Math.max(bottom, y + 1)];
        }
        return right < 0 ? null : { left: box.left + left / k, right: box.left + right / k, top: box.top + top / k, bottom: box.top + bottom / k };
    }, [one, other, by] as const);
}

for (const [where, size] of [['a computer', COMPUTER], ['a phone', PHONE]] as const) {
    test.describe(`a rhythm on one line, on ${where} @rhythm-line`, () => {
        test.use({ viewport: size, deviceScaleFactor: 2 });

        test('its lane has one line where a tune\'s has a stave\'s five, and under it, at its start, the name of what it is played on: another Sound changes that and nothing else that is drawn @smoke', async ({ page, browserName }) => {
            // WebKit does not draw the lanes twice the same to the last dot: on GitHub, dots of other lanes, where nothing had
            // changed, were not quite as they had been. There, only what differs as plainly as a letter does is counted.
            const by = browserName === 'chromium' ? 0 : 96;
            await example(page);
            // Where a note is held and nothing else is drawn: the drum's fourth beat, and the tune's third.
            expect(await strokesDown(page, 0, 3), 'one line').toHaveLength(1);
            expect(await strokesDown(page, 1, 2), 'a stave').toHaveLength(5);
            await settingsOf(page, 'Drum');
            const drum = await drawing(page);
            await field(page, 'Sound').selectOption({ label: 'Wood block' });
            await expect(said(page)).toContainText('Wood block');
            const block = await between(page, drum, await drawing(page), by);
            expect(block, 'the name has changed').not.toBeNull();
            // Its place: in the drum's own lane, lower than the line, and at the start of it, before the second beat.
            const [first, line] = [await cell(page, 0, 0), (await strokesDown(page, 0, 3))[0]];
            expect(block!.top, 'under the line').toBeGreaterThan(first.top + 8 + line + 10);
            expect(block!.bottom, 'in its own lane').toBeLessThanOrEqual(first.top + first.height);
            expect(block!.left).toBeLessThan(first.x);
            expect(block!.right).toBeLessThan(first.x + 2 * first.width);
            expect(block!.bottom - block!.top, 'and large enough to read').toBeGreaterThanOrEqual(8);
            // Put back, the lanes are as they were, to the last dot.
            await field(page, 'Sound').selectOption({ label: 'Hand drum' });
            expect(await between(page, drum, await drawing(page), by)).toBeNull();
        });

        // A piece of one rhythm and no bars has its first beat, and the handle there, nearest the names: Use in Ensemble makes one.
        for (const [what, name] of [['a rhythm alone', 'Claps'], ['the example\'s drum', 'Drum']] as const) {
            test(`${what} chosen: its handle covers no letter of what it is played on, and is pressed over the whole of its lane`, async ({ page }) => {
                if (name === 'Drum') await example(page);
                else { await open(page); await bring(page, cardBoard('Claps.json', 'syllables', [['ta'], ['ta-di'], ['ta'], ['ta']], { instrument: 'clap' })); }
                const box = (selector: string) => page.locator(selector).evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
                await settingsOf(page, name);
                const sound = field(page, 'Sound'), pictures: string[] = [], sounds = await sound.locator('option').allTextContents();
                expect(sounds).toEqual(['Clap', 'Wood block', 'Claves', 'Hand drum', 'Shaker']);
                for (const label of sounds) {
                    await sound.selectOption({ label });
                    await expect(headOf(page, name)).toHaveAccessibleName(new RegExp(`Sound: ${label}\\.`));
                    pictures.push(await drawing(page));
                }
                const c = await cell(page, 0, 0), whole = await box('.ens-handle'), grip = await box('.ens-handle-grip');
                for (let i = 1; i < pictures.length; i++) {
                    // Where one name differs from the one before it is where the two are written.
                    const names = (await between(page, pictures[i - 1], pictures[i]))!;
                    expect(names.top - grip.bottom, `over ${sounds[i - 1]} and ${sounds[i]}`).toBeGreaterThan(3);
                    // As tall as the lane, it would lie on them.
                    expect(names.left).toBeLessThan(grip.right);
                }
                expect([whole.top, whole.bottom].map(Math.round), 'what is pressed').toEqual([c.top, c.top + c.height].map(Math.round));
                expect(grip.bottom - grip.top, 'what is seen of it').toBeGreaterThan(c.height * 0.4);
                // In its cards nothing is written there, and the handle is as tall as the lane but for 6 px at each end.
                const foot = async () => Math.round(c.top + c.height - (await box('.ens-handle-grip')).bottom), onLine = await foot();
                await field(page, 'Shown as').selectOption({ label: 'Syllables' });
                await expect.poll(foot).toBe(6);
                await page.getByRole('button', { name: 'Undo' }).click();
                await expect.poll(foot).toBe(onLine);
            });
        }

        test('nor any part of a note, whatever its first beat is and however small the lanes are made', async ({ page }) => {
            await open(page);
            const handle = page.locator('.ens-handle'), smaller = page.getByRole('button', { name: 'Smaller: more of the piece in the window' });
            /** How much of what is under the grip, as tall as it is or as tall as the whole handle, is the ink of the notes: in px of the page. */
            const inkUnder = (selector: string) => page.evaluate((what) => {
                const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!, on = canvas.getBoundingClientRect(), k = canvas.width / on.width;
                const grip = document.querySelector('.ens-handle-grip')!.getBoundingClientRect(), tall = document.querySelector(what)!.getBoundingClientRect();
                const at = (from: number, to: number) => [Math.round(from * k), Math.round((to - from) * k)] as const, [x, w] = at(grip.left - on.left, grip.right - on.left), [y, h] = at(tall.top - on.top, tall.bottom - on.top);
                const d = canvas.getContext('2d')!.getImageData(x, y, w, h).data;
                let dark = 0;
                for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 1] < 90 && d[i + 2] < 110) dark++;
                return dark / k / k;
            }, selector);
            for (const first of ['ta-ka-di-mi', 'ta-ka-di', 'ta-di', 'ta', 'ta-a'] as const) {
                await bring(page, cardBoard(`${first}.json`, 'syllables', [[first], ['ta'], ['ta']], { instrument: 'clap' }));
                await headOf(page, first).click();
                await expect(handle).toBeVisible();
                await drawing(page);
                expect(await inkUnder('.ens-handle-grip'), first).toBe(0);
                // As tall as the lane, it lay on a group's first note.
                if (first === 'ta-ka-di-mi') expect(await inkUnder('.ens-handle'), 'what is there to be covered').toBeGreaterThan(4);
            }
            for (let i = 0; i < 8 && (await smaller.getAttribute('aria-disabled')) !== 'true' && !(await smaller.isDisabled()); i++) await smaller.click();
            for (const first of ['ta-ka-di-mi', 'ta-ka-di', 'ta-di']) {
                await headOf(page, first).click();
                await drawing(page);
                expect(await inkUnder('.ens-handle-grip'), `${first}, as small as it goes`).toBe(0);
            }
        });

        test('however far the lanes are scrolled, what the rhythm is played on is in sight, at the left of them', async ({ page }) => {
            await example(page);
            await settingsOf(page, 'Drum');
            const larger = page.getByRole('button', { name: 'Larger: less of the piece in the window' });
            for (let i = 0; i < 8 && !(await larger.isDisabled()); i++) await larger.click();
            const lanes = page.locator('.ens-scroll'), window_ = (await lanes.boundingBox())!;
            const most = await lanes.evaluate((el) => el.scrollWidth - el.clientWidth);
            expect(most, 'there is something to scroll').toBeGreaterThan(100);
            for (const [share, to] of [0, 0.5, 1].map((s) => [s, Math.round(most * s)] as const)) {
                await lanes.evaluate((el, x) => { el.scrollLeft = x; }, to);
                const drum = await drawing(page);
                await field(page, 'Sound').selectOption({ label: 'Claves' });
                await expect(said(page)).toContainText('Claves');
                expect(await lanes.evaluate((el) => el.scrollLeft), 'a new sound scrolls nothing').toBe(to);
                const name = await between(page, drum, await drawing(page));
                expect(name, `scrolled by ${share} of the way`).not.toBeNull();
                expect(name!.left).toBeGreaterThanOrEqual(window_.x);
                expect(name!.right, 'at the left of what is in sight').toBeLessThan(window_.x + window_.width / 2);
                await field(page, 'Sound').selectOption({ label: 'Hand drum' });
                await expect(said(page)).toContainText('Hand drum');
            }
        });
    });
}

// A line about a pixel and a half thick that falls between two rows of a screen's dots is two rows of grey (164 and 128),
// and looks soft beside the stave under it. Where it is in its lane (LINE.y) was chosen for that; a phone's dots are finer.
test.describe('the line on an ordinary screen, one dot to a pixel @rhythm-line', () => {
    test.use({ viewport: COMPUTER, deviceScaleFactor: 1 });

    for (const size of [{ width: 1280, height: 800 }, { width: 1366, height: 768 }, { width: 1024, height: 768 }, { width: 820, height: 1180 }]) {
        test(`at ${size.width} x ${size.height} it is one dark row, with next to nothing over it and under it`, async ({ page }) => {
            await page.setViewportSize(size);
            await example(page);
            const c = await cell(page, 0, 3);
            // The rows going down the middle of the drum's fourth beat, where its minim is held: how light each is, from the line's own upwards and downwards.
            const rows = await page.evaluate(([x, from, to]) => {
                const canvas = document.querySelector<HTMLCanvasElement>('canvas.ens-canvas')!, box = canvas.getBoundingClientRect(), k = canvas.width / box.width;
                const d = canvas.getContext('2d')!.getImageData(Math.round((x - box.left) * k), Math.round((from - box.top) * k), 1, Math.round((to - from) * k)).data;
                return Array.from({ length: d.length / 4 }, (_, i) => Math.round((d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3));
            }, [c.x + c.width / 2, c.top + 8, c.top + c.height - 8] as const);
            const at = rows.indexOf(Math.min(...rows));
            expect(rows[at], 'dark').toBeLessThan(90);
            expect(Math.min(rows[at - 1], rows[at + 1]), `over and under it: ${rows.slice(at - 3, at + 4).join(' ')}`).toBeGreaterThan(185);
        });
    }
});

test.describe('a rhythm on one line, or in its cards @rhythm-line', () => {
    test.use({ viewport: COMPUTER });

    test('"Shown as" puts a rhythm in its cards and back on its line, each a step that Undo takes back; its head has the picture of what it is shown as', async ({ page }) => {
        await example(page);
        const line = await drawing(page);
        // One crotchet, whatever plays it: Rhythm's own picture is a drum, which most of the five are not.
        expect(await pictureOf(page, 'Drum')).toBe('ta.jpg');
        await settingsOf(page, 'Drum');
        const shown = field(page, 'Shown as');
        await expect(shown.locator('option')).toHaveText(['Notes on a line', 'Syllables']);
        await expect(shown.locator('option:checked')).toHaveText('Notes on a line');
        await shown.selectOption({ label: 'Syllables' });
        await expect(said(page)).toHaveText('"Drum" is shown as syllables.');
        expect((await piece(page)).parts[0].shown).toEqual({ as: 'cards', set: 'syllables' });
        expect(await pictureOf(page, 'Drum')).toBe('ta.jpg');
        // Only its own lane is another picture: the others are drawn as they were.
        const cards = await between(page, line, await drawing(page)), lane = await cell(page, 0, 0);
        expect(cards!.top).toBeGreaterThanOrEqual(lane.top - 1);
        expect(cards!.bottom).toBeLessThanOrEqual(lane.top + lane.height + 1);
        await shown.selectOption({ label: 'Notes on a line' });
        await expect(said(page)).toHaveText('"Drum" is shown as notes on a line.');
        expect((await piece(page)).parts[0].shown).toEqual({ as: 'line' });
        expect(await between(page, line, await drawing(page)), 'the line again, as it was').toBeNull();
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page)).parts[0].shown).toEqual({ as: 'cards', set: 'syllables' });
        await expect(shown.locator('option:checked')).toHaveText('Syllables');
        await page.getByRole('button', { name: 'Undo' }).click();
        expect((await piece(page)).parts[0].shown).toEqual({ as: 'line' });
        for (const sound of ['Clap', 'Wood block', 'Claves', 'Shaker', 'Hand drum']) {
            await field(page, 'Sound').selectOption({ label: sound });
            await expect(headOf(page, 'Drum')).toHaveAccessibleName(`Drum: Rhythm, 4 beats. Sound: ${sound}. Repeats. Settings`);
            expect(await pictureOf(page, 'Drum'), sound).toBe('ta.jpg');
        }
    });

    test('a board of syllables comes in on a line, under the name of what it is; a board of fruit keeps its characters, and can be put on a line; a tune is not offered one', async ({ page }) => {
        await open(page);
        await bring(page,
            cardBoard('My_Syllable_board_project.json', 'syllables', [['ta'], ['ta-di'], ['ta-ka-di-mi'], ['shh']], { title: 'My Syllable board', instrument: 'claves' }),
            cardBoard('My_Rhythm_board_project.json', 'rhythm', [['beet'], ['cherry'], ['pineapple'], ['shh']], { title: 'My Rhythm board', instrument: 'shaker' }),
            cardBoard('My_Pitch_board_project.json', 'pitch', [['do', 2], ['sol', 2]], { title: 'My Pitch board' }));
        expect((await piece(page)).parts.map((p) => [p.name, p.shown])).toEqual([
            ['Rhythm', { as: 'line' }], ['Fruit', { as: 'cards', set: 'rhythm' }], ['Bells', { as: 'cards', set: 'pitch' }],
        ]);
        expect([await pictureOf(page, 'Rhythm'), await pictureOf(page, 'Fruit'), await pictureOf(page, 'Bells')]).toEqual(['ta.jpg', 'beet.jpg', 'do.jpg']);
        await page.getByRole('button', { name: 'Next beat' }).click();
        await expect(said(page)).toHaveText('Beat 1 of 4. Rhythm: a crotchet. Fruit: Beet. Bells: Do, held 2 beats (beat 1 of 2).');
        // (The three even sounds of a pineapple have no card among the syllables, so those are not offered.)
        await settingsOf(page, 'Fruit');
        await expect(field(page, 'Shown as').locator('option')).toHaveText(['Notes on a line', 'Fruit characters']);
        await field(page, 'Shown as').selectOption({ label: 'Notes on a line' });
        for (const [beat, fruit] of [[2, 'two quavers'], [3, 'a triplet'], [4, 'a rest']] as const) {
            await page.getByRole('button', { name: 'Next beat' }).click();
            await expect(said(page)).toContainText(`Beat ${beat} of 4.`);
            await expect(said(page)).toContainText(`Fruit: ${fruit}.`);
        }
        await settingsOf(page, 'Bells');
        await expect(field(page, 'Shown as').locator('option', { hasText: 'line' })).toHaveCount(0);
    });

    test('a piece kept on this device before a rhythm could be on a line opens as it was left, its drum in its cards; it stays a piece an older copy of the app can read until a rhythm is put on a line, and is one again once none is', async ({ page }) => {
        await example(page);
        // As a copy of the app without the line keeps the example: the first version of a piece, its drum in syllables.
        const file = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEPT);
        const { version, parts, ...rest } = file.piece;
        expect(version, 'with a line in it, a piece is of the second version').toBe(2);
        const older = { ...file, piece: { version: 1, ...rest, parts: parts.map((p: { shown: { as: string } }) => (p.shown.as === 'line' ? { ...p, shown: { as: 'cards', set: 'syllables' } } : p)) } };
        const text = JSON.stringify(older);
        await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEPT, text] as const);
        await open(page);
        await expect(heads(page)).toHaveCount(4);
        await expect(page.locator('.ens-told:visible'), 'nothing is wrong with it').toHaveCount(0);
        expect(await piece(page)).toEqual(older.piece);
        expect(await pictureOf(page, 'Drum')).toBe('ta.jpg');
        expect(await page.evaluate((key) => localStorage.getItem(key), KEPT), 'read, and not written again').toBe(text);

        // Changed, and saved as a file: still the first version.
        await page.getByLabel('Tempo').fill('96');
        await page.getByLabel('Tempo').press('Enter');
        expect(await kept(page)).toMatchObject({ version: 1, tempo: 96 });
        const save = async () => JSON.parse((await captureDownload(page, () => page.getByRole('button', { name: 'Save the piece as a file' }).click())).buffer.toString('utf8')).piece;
        expect(await save()).toMatchObject({ version: 1, tempo: 96 });
        // On a line, the second, which an older copy says it cannot read, and does not open in part; and back.
        await settingsOf(page, 'Drum');
        await field(page, 'Shown as').selectOption({ label: 'Notes on a line' });
        expect(await kept(page)).toMatchObject({ version: 2 });
        expect(await save()).toMatchObject({ version: 2 });
        await field(page, 'Shown as').selectOption({ label: 'Syllables' });
        expect(await kept(page)).toMatchObject({ version: 1 });
        expect(await save()).toMatchObject({ version: 1 });
    });
});
